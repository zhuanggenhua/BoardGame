import { getCurrentPrompt as readCurrentMageWarsPrompt } from './helpers/domainFlowHarness';
import { describe, expect, it } from 'vitest';
import { prepared, place, cast, respond } from './helpers/cardScenario';
import { getMageWarsAvailableSpellbookCopyCount } from '../domain/spellbook';
import { MAGE_IDS } from '../domain/ids';

describe('装备占位与归属 · 规则书第22、23页', () => {
    it('弓占双手，原武器、魔杖与绑定牌返回法术书', () => {
        const state = prepared(3722);
        const player = state.core.players['0'];
        player.spellbookEntries = [...player.spellbookEntries!, ...[3704,3716,1700].map(spellCardId => ({spellCardId, count:1}))];
        place(state, 'staff', 3704);
        place(state, 'wand', 3716, '0', { boundSpellCardId: 1700, equipmentSlot: 'shield' });
        const result = cast(state, {targetPlayerId: '0'});
        expect(result.success, result.error).toBe(true);
        const core = result.state.core;
        expect(Object.keys(core.objects)).toHaveLength(1);
        expect(core.players['0'].discardSpellCardIds).toEqual([]);
        for (const id of [3704, 3716, 1700]) expect(getMageWarsAvailableSpellbookCopyCount(core, '0', id)).toBe(1);
    });

    it('可以给对手的空位穿装备，装备效果归穿戴者，卡归原主', () => {
        const state = prepared(3702);
        const result = cast(state, {targetPlayerId:'1'});
        expect(result.success, result.error).toBe(true);
        expect(Object.values(result.state.core.objects)[0]).toMatchObject({ ownerId: '1', cardOwnerId: '0', anchoredToPlayerId: '1' });
        expect(getMageWarsAvailableSpellbookCopyCount(result.state.core, '0', 3702)).toBe(0);
    });

    it('不可替换对方的装备，非法拒绝不扣费', () => {
        const state = prepared(3702);
        place(state, 'bracers', 3715, '1');
        const result = cast(state, {targetPlayerId:'1'});
        expect(result.error).toBe('equipmentSlotOccupied');
        expect(result.state.core.players['0'].mana).toBe(60);
    });

    it('两戒共存，选择替换第二枚，禁止同名或伪造部位', () => {
        const state = prepared(3719);
        place(state, 'first', 3713, '0', { equipmentSlot:'ring1' });
        place(state, 'second', 3714, '0', { equipmentSlot:'ring2' });
        expect(cast(state, {targetPlayerId:'0', equipmentSlot:'weapon'}).error).toBe('invalidEquipmentSlot');
        const result = cast(state, {targetPlayerId:'0', equipmentSlot:'ring2'});
        expect(result.success, result.error).toBe(true);
        expect(result.state.core.objects.first).toBeDefined();
        expect(result.state.core.objects.second).toBeUndefined();
        const duplicate = prepared(3719);
        place(duplicate,'old',3719);
        expect(cast(duplicate,{targetPlayerId:'0'}).error).toBe('duplicateEquipment');
    });

    it('魔杖可以用盾手，不会挤掉武器', () => {
        const state = prepared(3716, MAGE_IDS.WIZARD_APPRENTICE);
        place(state,'staff',3704);
        const result = cast(state,{targetPlayerId:'0'});
        expect(result.success, result.error).toBe(true);
        expect(result.state.core.objects.staff).toBeDefined();
        expect(Object.values(result.state.core.objects).find(o => o.sourceSpellCardId === 3716)?.equipmentSlot).toBe('shield');
    });
});

describe('以法师为目标的装备破坏 · FAQ 第17页', () => {
    function attack(card: number, response: number, mana = 10) {
        const state = prepared(card);
        state.core.players['1'].mana = mana;
        place(state, 'belt', 3707, '1');
        place(state, 'whip', 3701);
        place(state, 'ward', response, '1', { anchoredToPlayerId: '1', revealed: false });
        const result = cast(state, {targetObjectId: 'belt', manaCost: card === 3401 ? 12 : 6});
        expect(result.success, result.error).toBe(true);
        expect(readCurrentMageWarsPrompt(result.state)?.playerId).toBe('1');
        return result.state;
    }

    it.each([3401,3406,3605])('%i 被穿戴者的法力失效反制，费用仍须支付', card => {
        const result = respond(attack(card,1901), 'reveal');
        expect(result.success, result.error).toBe(true);
        expect(result.state.core.objects.belt).toBeDefined();
        expect(result.state.core.players['0'].discardSpellCardIds).toEqual([card]);
        expect(result.state.core.players['0'].mana).toBe(card === 3401 ? 48 : 54);
        expect(result.state.core.players['1'].mana).toBe(8);
    });

    it('逆转瓦解时重选长鞭，另付两点差价', () => {
        const result = respond(attack(3605,1905), 'redirect:whip');
        expect(result.success, result.error).toBe(true);
        expect(result.state.core.objects.belt).toBeDefined();
        expect(result.state.core.objects.whip).toBeUndefined();
        expect(result.state.core.players['0'].discardSpellCardIds.sort()).toEqual([3605,3701]);
        expect(result.state.core.players['1'].mana).toBe(3);
    });

    it('差价不足时仍能支付展示费取消，双方装备都保留', () => {
        const result = respond(attack(3605,1905,5), 'redirect:cancel');
        expect(result.success, result.error).toBe(true);
        expect(result.state.core.objects.belt).toBeDefined();
        expect(result.state.core.objects.whip).toBeDefined();
        expect(result.state.core.players['1'].mana).toBe(0);
        expect(result.state.core.players['0'].discardSpellCardIds).toEqual([3605]);
    });
});
