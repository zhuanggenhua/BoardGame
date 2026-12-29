import { describe, expect, it } from 'vitest';
import { MAGE_WARS_COMMANDS as CMD } from '../domain';
import { isMageWarsFlyingArenaObject, isMageWarsSwiftArenaObject, resolveMageWarsObjectRegeneration } from '../domain/spellRules';
import { getMageWarsSpellCardFromConfig } from '../data/configPackage';
import { setupState, runCommand, makeArenaObject, withArenaObject, PLAYER_ZERO_START_ZONE as zone } from './helpers/domainFlowHarness';

function prepare(card: number) {
    const state = setupState('creatureAction');
    const mage = state.core.players['0'];
    mage.mana = 50;
    mage.preparedSpellSlots = 1;
    mage.preparedSpellCardIds = [card];
    mage.spellbookEntries = [{ spellCardId: card, count: 1 }];
    return state;
}

describe('法术候选和权威目标', () => {
    it.each([zone, 'a2'] as const)('传送法师至 %s 保留装备和唯一区域占位', targetZoneId => {
        const state = prepare(3410);
        state.core = withArenaObject(state.core, makeArenaObject('staff', '0', zone, {
            kind: 'equipment', anchoredToPlayerId: '0',
        }));
        const cast = runCommand(state, { type: CMD.CAST_SPELL, playerId: '0',
            payload: { spellCardId: 3410, manaCost: 3, targetPlayerId: '0', targetZoneId } });
        expect(cast.success, cast.error).toBe(true);
        expect(cast.state.core.players['0']).toMatchObject({ mageZoneId: targetZoneId, mana: 47 });
        expect(cast.state.core.objects.staff.zoneId).toBe(targetZoneId);
        expect(cast.state.core.arena.filter(z => z.occupantIds.includes('0')).map(z => z.id)).toEqual([targetZoneId]);
    });

    it.each([zone, 'a2'] as const)('传送至 %s 摧毁附属魔物、解除藤蔓且保留结界', targetZoneId => {
        const state = prepare(3410);
        for (const object of [
            makeArenaObject('bound', '1', zone, { restrainedByObjectId: 'vine' }),
            makeArenaObject('vine', '0', zone, { kind: 'conjuration', sourceSpellCardId: 2224, anchoredToObjectId: 'bound' }),
            makeArenaObject('ward', '1', zone, { kind: 'enchantment', sourceSpellCardId: 1813, revealed: true, anchoredToObjectId: 'bound' }),
        ]) state.core = withArenaObject(state.core, object);
        const payload = { spellCardId: 3410, manaCost: 3, targetObjectId: 'bound', targetZoneId };
        const underpaid = runCommand(state, { type: CMD.CAST_SPELL, playerId: '0', payload: { ...payload, manaCost: 0 } });
        expect(underpaid.error).toBe('manaCostMismatch');
        const cast = runCommand(state, { type: CMD.CAST_SPELL, playerId: '0', payload });
        expect(cast.success, cast.error).toBe(true);
        const { objects, players } = cast.state.core;
        expect(objects.vine, JSON.stringify(cast.events.map(e => e.type))).toBeUndefined();
        expect(objects.bound.restrainedByObjectId).toBeUndefined();
        expect(objects.bound.zoneId).toBe(targetZoneId);
        expect(objects.ward.zoneId).toBe(targetZoneId);
        expect(players['0'].discardSpellCardIds).toContain(2224);
        expect(players['0'].mana).toBe(47);
    });

    it.each([1901, 1904, 1905])('%i 可实际施放到法师身上并暗置', spellCardId => {
        const result = runCommand(prepare(spellCardId), {
            type: CMD.CAST_SPELL, playerId: '0', payload: { spellCardId, manaCost: 2, targetPlayerId: '0' },
        });
        expect(result.success, result.error).toBe(true);
        expect(Object.values(result.state.core.objects)).toContainEqual(expect.objectContaining({
            sourceSpellCardId: spellCardId, anchoredToPlayerId: '0', revealed: false,
        }));
    });

    it('区域独占跨名称和控制者检查，拒绝不扣费', () => {
        const state = prepare(2221);
        state.core = withArenaObject(state.core, makeArenaObject('forge', '1', zone, {
            sourceSpellCardId: 2212, kind: 'conjuration', attackOrTraitLine: '区域独占',
        }));
        const cast = runCommand(state, { type: CMD.CAST_SPELL, playerId: '0',
            payload: { spellCardId: 2221, manaCost: 5, targetZoneId: zone } });
        expect(cast.error).toBe('zoneExclusiveOccupied');
        expect(cast.state.core.players['0'].mana).toBe(50);
    });

    it.each([[1701, 11, true], [1704, 9, false], [1707, 9, false], [1709, 7, false]] as const)(
        '%i 区域攻击遵循施法者例外且不伤装备和结界', (spellCardId, manaCost, hitsCaster) => {
            const state = prepare(spellCardId);
            for (const kind of ['equipment', 'enchantment', 'creature'] as const) {
                state.core = withArenaObject(state.core, makeArenaObject(kind, '0', zone, { kind, life: 40 }));
            }
            const result = runCommand(state, { type: CMD.CAST_SPELL, playerId: '0', payload: { spellCardId, manaCost, targetZoneId: zone } });
            expect(result.success, result.error).toBe(true);
            expect(result.state.core.players['0'].damage > 0).toBe(hitsCaster);
            expect(result.state.core.objects.creature.damage).toBeGreaterThan(0);
            expect(result.state.core.objects.equipment.damage).toBe(0);
            expect(result.state.core.objects.enchantment.damage).toBe(0);
        },
    );

    it('火球术不能以装备为目标', () => {
        const state = prepare(1700);
        state.core = withArenaObject(state.core, makeArenaObject('wand', '1', zone, { kind: 'equipment' }));
        const result = runCommand(state, { type: CMD.CAST_SPELL, playerId: '0',
            payload: { spellCardId: 1700, manaCost: 8, targetObjectId: 'wand' } });
        expect(result.error).toBe('invalidTargetObject');
    });

    it.each([2902, 2822])('%i 未支付激活费用时不获得临时特性', sourceSpellCardId => {
        const spell = getMageWarsSpellCardFromConfig(sourceSpellCardId)!;
        const object = makeArenaObject('actor', '0', zone, {
            sourceSpellCardId, rulesText: spell.rulesText, attackOrTraitLine: spell.attackOrTraitLine,
        });
        expect(isMageWarsFlyingArenaObject(object)).toBe(false);
        expect(isMageWarsSwiftArenaObject(object)).toBe(false);
    });

    it.each([2222, 2303])('%i 活体魔物可使用自身重生', sourceSpellCardId => {
        const core = setupState().core;
        const object = makeArenaObject('tree', '0', zone, {
            sourceSpellCardId, kind: 'conjuration', attackOrTraitLine: '重生2·活体', damage: 3,
        });
        expect(resolveMageWarsObjectRegeneration(withArenaObject(core, object), object).value).toBe(2);
    });
});
