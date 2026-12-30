import { getCurrentPrompt as readCurrentMageWarsPrompt } from './helpers/domainFlowHarness';
import { describe, expect, it } from 'vitest';
import { FLOW_COMMANDS } from '../../../engine/systems/FlowSystem';
import { INTERACTION_COMMANDS } from '../../../engine/systems/InteractionSystem';
import { isMageEvent } from './helpers/domainFlowHarness';
import { MAGE_WARS_EVENTS as EVT } from '../domain/events';
import { reduceEvent } from '../domain/reducer';
import { MageWarsDomain, MAGE_WARS_COMMANDS as CMD } from '../domain';
import { ARENA_ZONE_IDS as Z } from '../domain/ids';
import { resolveMageWarsMageEquipmentArmor, resolveMageWarsMageEquipmentRegeneration } from '../domain/damageRules';
import { isMageWarsFlyingArenaObject, resolveMageWarsObjectEffectiveLife, resolveMageWarsPlayerChanneling } from '../domain/spellRules';
import { setupState, runCommand, makeArenaObject, makeVisibleEnchantmentObject, withPlayerInZone, withArenaObject } from './helpers/domainFlowHarness';

function attached(...cards: number[]) {
    const state = setupState('creatureAction');
    state.core = withPlayerInZone(withPlayerInZone(state.core, '0', Z.A1), '1', Z.A1);
    for (const card of cards) {
        state.core = withArenaObject(state.core, makeVisibleEnchantmentObject('e' + card, '1', Z.A1, {
            sourceSpellCardId: card, anchoredToPlayerId: '0',
        }));
    }
    return state;
}

describe('法师作为结界宿主', () => {
    it('公牛耐力决定法师的致死线，失去结界时立即检查胜负', () => {
        const state = attached(1808);
        const player = state.core.players['0'];
        expect(resolveMageWarsObjectEffectiveLife(state.core, player)).toBe(player.life + 4);
        player.damage = player.life;
        expect(MageWarsDomain.isGameOver!(state.core)).toBeUndefined();
        state.core = reduceEvent(state.core, { type: EVT.ARENA_OBJECT_DEFEATED, timestamp: 1,
            payload: { objectId: 'e1808', ownerId: '1', sourceAbilityId: 'mw.spell.3419', spellCardId: 3419 } });
        expect(MageWarsDomain.isGameOver!(state.core)).toMatchObject({ winner: '1' });
    });
    it.each([[1814, 1824, false], [1824, 1814, true]] as const)('先展示 %i 再展示 %i 时以后生效者为准', (first, second, flying) => {
        const state = attached();
        const host = makeArenaObject('wolf', '0', Z.A1);
        let core = withArenaObject(state.core, host);
        for (const id of [second, first]) {
            core = withArenaObject(core, makeVisibleEnchantmentObject('e' + id, '0', Z.A1, {
                sourceSpellCardId: id, anchoredToObjectId: host.id, revealed: false,
            }));
        }
        for (const id of [first, second]) {
            core = reduceEvent(core, { type: EVT.ENCHANTMENT_REVEALED, timestamp: 1, payload: { objectId: 'e' + id, sourceSpellCardId: id } });
        }
        expect(isMageWarsFlyingArenaObject(host, core)).toBe(flying);
    });
    it.each([['0', false], ['0', true], ['1', true]] as const)('已知同名结界不能叠加，原控制者 %s 展示 %s', (ownerId, revealed) => {
        const state = attached(1911);
        state.core.objects.e1911 = { ...state.core.objects.e1911, ownerId, revealed };
        const mage = state.core.players['0'];
        mage.preparedSpellCardIds = [1813];
        mage.spellbookEntries = [{ spellCardId: 1813, count: 1 }];
        const cast = runCommand(state, { type: CMD.CAST_SPELL, playerId: '0',
            payload: { spellCardId: 1813, manaCost: 2, targetPlayerId: '0' } });
        expect(cast.error).toBe('duplicateEnchantment');
        expect(cast.state.core.players['0'].mana).toBe(mage.mana);
    });
    it('对方暗置同名牌时允许施放，第二张展示后立即摧毁，不能用试探命令窥牌', () => {
        const state = attached(1914);
        state.core.objects.e1914.revealed = false;
        state.core.players['0'].preparedSpellCardIds = [1914];
        const cast = runCommand(state, { type: CMD.CAST_SPELL, playerId: '0',
            payload: { spellCardId: 1914, manaCost: 2, targetPlayerId: '0' } });
        expect(cast.success, cast.error).toBe(true);
        const prompt = readCurrentMageWarsPrompt(cast.state)!;
        expect(prompt.playerId).toBe('1');
        const passed = runCommand(cast.state, { type: INTERACTION_COMMANDS.RESPOND, playerId: '1',
            payload: { interactionId: prompt.id, optionId: 'pass' } });
        expect(passed.success, passed.error).toBe(true);
        const second = Object.values(passed.state.core.objects).find(o => o.ownerId === '0' && o.sourceSpellCardId === 1914);
        expect(second).toBeDefined();
        const reveal = runCommand(passed.state, { type: CMD.REVEAL_ENCHANTMENT, playerId: '0', payload: { objectId: second!.id } });
        expect(reveal.success, reveal.error).toBe(true);
        const conflict = runCommand(reveal.state, { type: CMD.REVEAL_ENCHANTMENT, playerId: '1', payload: { objectId: 'e1914' } });
        expect(conflict.success, conflict.error).toBe(true);
        expect(conflict.state.core.objects.e1914).toBeUndefined();
        expect(conflict.state.core.objects[second!.id].revealed).toBe(true);
        expect(conflict.state.core.players['1'].discardSpellCardIds).toContain(1914);
    });
    it('维持阶段毒气云雾影响同区双方法师，尸鬼腐化只影响宿主', () => {
        const state = attached(1820);
        state.core = withArenaObject(state.core, makeArenaObject('cloud', '1', Z.A1, {
            kind: 'conjuration', sourceSpellCardId: 2208, anchoredToZoneId: Z.A1,
        }));
        const result = runCommand({ ...state, sys: { ...state.sys, phase: 'channel' } },
            { type: FLOW_COMMANDS.ADVANCE_PHASE, playerId: '0', payload: {} });
        expect(result.success, result.error).toBe(true);
        expect(result.state.core.players['0'].damage).toBe(4);
        expect(result.state.core.players['1'].damage).toBe(2);
    });
    it.each(['pay', 'destroy'])('原力之握维持费由控制者选择 %s，拒付只摧毁结界', optionId => {
        const state = attached(1908);
        const result = runCommand({ ...state, sys: { ...state.sys, phase: 'channel' } },
            { type: FLOW_COMMANDS.ADVANCE_PHASE, playerId: '0', payload: {} });
        const prompt = readCurrentMageWarsPrompt(result.state);
        expect(prompt?.playerId).toBe('1');
        const paid = runCommand(result.state, { type: INTERACTION_COMMANDS.RESPOND, playerId: '1',
            payload: { interactionId: prompt!.id, optionId } });
        expect(paid.success, paid.error).toBe(true);
        expect(paid.state.core.players['1'].mana).toBe(state.core.players['1'].mana - (optionId === 'pay' ? 3 : 0));
        expect(Boolean(paid.state.core.objects.e1908)).toBe(optionId === 'pay');
        expect(paid.state.core.players['0'].damage).toBe(0);
    });
    it('犀牛兽皮和法力融合分别修正护甲与聚魔，暗置时不生效', () => {
        const { core } = attached(1917, 1821);
        expect(resolveMageWarsMageEquipmentArmor(core, '0')).toBe(2);
        expect(resolveMageWarsPlayerChanneling(core, '0')).toBe(core.players['0'].channeling + 1);
        core.objects.e1917.revealed = false;
        core.objects.e1821.revealed = false;
        expect(resolveMageWarsMageEquipmentArmor(core, '0')).toBe(0);
        expect(resolveMageWarsPlayerChanneling(core, '0')).toBe(core.players['0'].channeling);
    });

    it('重生取结界和同区友方光环的最高值，有限生命阻止治疗', () => {
        const state = attached(1916, 1902);
        state.core.objects.e1902.revealed = false;
        state.core = withArenaObject(state.core, makeArenaObject('unicorn', '0', Z.A1, {
            sourceSpellCardId: 2814, rulesText: '所有与高地独角兽位于同一格区域的友方活体生物获得重生1特性。',
        }));
        expect(resolveMageWarsMageEquipmentRegeneration(state.core, '0').value).toBe(2);
        state.core.objects.e1916.revealed = false;
        expect(resolveMageWarsMageEquipmentRegeneration(state.core, '0').value).toBe(1);
        state.core.objects.e1902.revealed = true;
        expect(resolveMageWarsMageEquipmentRegeneration(state.core, '0').value).toBe(0);
    });

    it.each([[1914, 2], [1800, -2]])('%i 修正徒手攻击法师和生物的实际掷骰数', (card, delta) => {
        for (const target of [{ targetPlayerId: '1' }, { targetObjectId: 'wolf' }]) {
            const state = attached(card);
            state.core = withArenaObject(state.core, makeArenaObject('wolf', '1', Z.A1, { life: 30 }));
            const hit = runCommand(state, { type: CMD.DECLARE_ATTACK, playerId: '0', payload: target });
            expect(hit.success, hit.error).toBe(true);
            const roll = hit.events.find(event => isMageEvent(event, EVT.ATTACK_DECLARED)
                || isMageEvent(event, EVT.ARENA_OBJECT_ATTACK_DECLARED));
            expect(roll?.payload.diceResults).toHaveLength(Math.max(1, state.core.players['0'].baseMeleeDice + 1 + delta));
        }
    });

    it('被原力之握束缚时不能主动移动，暗置时可移动', () => {
        const state = attached(1908);
        const move = () => runCommand(state, { type: CMD.MOVE_MAGE, playerId: '0', payload: { toZoneId: Z.A2 } });
        expect(move().error).toBe('objectCrippled');
        state.core.objects.e1908.revealed = false;
        expect(move().success).toBe(true);
    });

    it('受法师祸咒者结算一个法术后受到一点直接伤害', () => {
        const state = attached(1804);
        state.core.players['0'].preparedSpellCardIds = [1917];
        const cast = runCommand(state, { type: CMD.CAST_SPELL, playerId: '0',
            payload: { spellCardId: 1917, manaCost: 2, targetPlayerId: '0' } });
        expect(cast.success, cast.error).toBe(true);
        expect(cast.state.core.players['0'].damage).toBe(1);
        expect(cast.state.core.players['1'].damage).toBe(0);
    });
});
