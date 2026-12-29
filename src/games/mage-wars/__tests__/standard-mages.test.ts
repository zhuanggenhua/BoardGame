import { declineGift } from './helpers/cardScenario';
import { describe, expect, it } from 'vitest';
import { getPresetMageSetupFromConfig, getMageWarsSpellCardFromConfig } from '../data/configPackage';
import { MAGE_IDS as IDS } from '../domain/ids';
import { MAGE_WARS_COMMANDS as CMD } from '../domain';
import { MAGE_WARS_EVENTS as EVT } from '../domain/events';
import { reduceEvent } from '../domain/reducer';
import { resolveMageWarsBasicMeleeDice } from '../domain/spellRules';
import { runCommand, setupState, withPlayerMage, makeVisibleEnchantmentObject, withArenaObject } from './helpers/domainFlowHarness';

describe('标准法师 · 规则书第 33–36 页', () => {
    it.each([
        [IDS.BEASTMASTER_APPRENTICE, 36, 9, 4],
        [IDS.PRIESTESS_APPRENTICE, 32, 10, 3],
        [IDS.WARLOCK_APPRENTICE, 38, 9, 4],
        [IDS.WIZARD_APPRENTICE, 32, 10, 3],
    ] as const)('%s 的基础近战和战斗技巧分别结算', (mageId, startingLife, channeling, dice) => {
        expect(getPresetMageSetupFromConfig(mageId)).toMatchObject({ startingLife, channeling, baseMeleeDice: 3, startingMana: 10 });
        const core = withPlayerMage(setupState().core, '0', mageId);
        expect(resolveMageWarsBasicMeleeDice(core, core.players['0'], core.players['1'])).toBe(dice);
    });

    it('兽王每轮能快速召唤一只一级动物，未花费普通行动', () => {
        const state = setupState('initiativeQuickcast');
        const mage = state.core.players['0'];
        mage.preparedSpellCardIds = [2812, 2820];
        mage.preparedSpellSlots = 2;
        mage.mana = 20;
        const summon = (spellCardId: number) => ({
            type: CMD.CAST_SPELL, playerId: '0', payload: { spellCardId, targetZoneId: mage.mageZoneId,
                manaCost: getMageWarsSpellCardFromConfig(spellCardId)!.manaCost! },
        } as const);
        const first = declineGift(runCommand(state, summon(2812)));
        expect(first.success, first.error).toBe(true);
        expect(first.state.core.players['0']).toMatchObject({ quickcastReady: false, actionReady: true, mana: 15 });
        expect(runCommand(first.state, summon(2820)).success).toBe(false);
        const second = runCommand({ ...first.state, sys: { ...first.state.sys, phase: 'creatureAction' } }, summon(2820));
        expect(second.success, second.error).toBe(true);
        expect(second.state.core.players['0']).toMatchObject({ actionReady: false, mana: 9 });
    });

    it('兽王在行动阶段明确选择快速召唤后，保留普通行动且不能重复使用能力', () => {
        const state = setupState('creatureAction');
        state.core.players['0'].preparedSpellCardIds = [2812, 2906];
        const summon = (spellCardId: number) => ({ type: CMD.CAST_SPELL, playerId: '0',
            payload: { spellCardId, manaCost: 5, targetZoneId: state.core.players['0'].mageZoneId, useQuickSummon: true } } as const);
        const result = runCommand(state, summon(2812));
        expect(result.success, result.error).toBe(true);
        expect(result.state.core.players['0']).toMatchObject({ quickcastReady: false, actionReady: true, quickSummonRound: state.core.turnNumber });
        expect(runCommand(result.state, summon(2906)).success).toBe(false);
    });

    it.each([[IDS.WIZARD_APPRENTICE, 2812], [IDS.BEASTMASTER_APPRENTICE, 2819], [IDS.BEASTMASTER_APPRENTICE, 2811]] as const)(
        '%s 不能快速召唤 %i', (mageId, spellCardId) => {
            const state = setupState('initiativeQuickcast');
            state.core = withPlayerMage(state.core, '0', mageId);
            const mage = state.core.players['0'];
            mage.spellbookEntries = [{ spellCardId, count: 1 }];
            mage.preparedSpellCardIds = [spellCardId];
            mage.preparedSpellSlots = 1;
            const result = runCommand(state, { type: CMD.CAST_SPELL, playerId: '0',
                payload: { spellCardId, targetZoneId: mage.mageZoneId, manaCost: getMageWarsSpellCardFromConfig(spellCardId)!.manaCost! } });
            expect(result.error).toBe('spellNotQuick');
        });

    it('天赐神恩只在神圣系咒语结算或结界展示时触发，每轮一次，增加生命而非治疗', () => {
        let core = setupState().core;
        const priestess = core.players['1'];
        priestess.damage = 2;
        const resolved = (spellCardId: number) => ({
            type: EVT.SPELL_CAST_RESOLVED, timestamp: 0, payload: { playerId: '1', caster: { kind: 'mage', playerId: '1' },
                spellCardId, manaCost: 0, castMode: 'action' },
        } as const);
        for (const card of [1706, 2811, 2219, 3801, 1813, 3419]) core = reduceEvent(core, resolved(card));
        expect(core.players['1'].life).toBe(priestess.life);
        core = reduceEvent(core, resolved(3402));
        core = reduceEvent(core, resolved(3408));
        expect(core.players['1']).toMatchObject({ life: priestess.life + 1, damage: 2 });
        core = withArenaObject({ ...core, turnNumber: core.turnNumber + 1 }, makeVisibleEnchantmentObject('blessing', '1', priestess.mageZoneId, {
            sourceSpellCardId: 1813, revealed: false, anchoredToPlayerId: '1',
        }));
        core = reduceEvent(core, { type: EVT.ENCHANTMENT_REVEALED, timestamp: 0, payload: { objectId: 'blessing', sourceSpellCardId: 1813 } });
        expect(core.players['1']).toMatchObject({ life: priestess.life + 2, damage: 2 });
    });
});
