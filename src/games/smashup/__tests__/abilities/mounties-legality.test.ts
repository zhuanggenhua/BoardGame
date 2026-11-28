import { beforeEach, describe, expect, it } from 'vitest';
import { initAllAbilities, resetAbilityInit } from '../../abilities';
import { getDiscardSpecialOptions } from '../../domain/discardSpecialAbilities';
import { SU_COMMANDS } from '../../domain/types';
import { getFirstPrompt, makeBase, makeCard, makeMatchState, makeMinion, makePlayer, makeState, respondToPromptOption } from '../helpers';
import { runCommand } from '../testRunner';

describe('骑警行动的目标合法性', () => {
    beforeEach(() => {
        resetAbilityInit();
        initAllAbilities();
    });

    it.each(['0', '1'])('带进来可以附着到控制者为 %s 的随从', (controller) => {
        const state = makeMatchState(makeState({
            players: {
                '0': makePlayer('0', { hand: [makeCard('bring', 'mounties_bring_em_in', 'action', '0')] }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_a', [makeMinion('target', 'mounties_dudlee', controller, 2)])],
        }));
        const played = runCommand(state, {
            type: SU_COMMANDS.PLAY_ACTION,
            playerId: '0',
            payload: { cardUid: 'bring', targetBaseIndex: 0, targetMinionUid: 'target' },
        });
        expect(played.success, played.error).toBe(true);
        expect(played.finalState.core.bases[0].minions[0].attachedActions.some(action => action.uid === 'bring')).toBe(true);
    });

    it('嗯？在弃牌堆时不能凭自身能力打出', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', { discard: [makeCard('eh-discard', 'mounties_eh', 'action', '0')], actionsPlayed: 1 }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_a', [makeMinion('own', 'mounties_dudlee', '0', 2)])],
        });
        expect(getDiscardSpecialOptions(core, '0').some(option => option.card.uid === 'eh-discard')).toBe(false);
    });

    it('手牌中的嗯？在打出本回合第一张行动后提供可选响应', () => {
        const state = makeMatchState(makeState({
            players: {
                '0': makePlayer('0', { hand: [
                    makeCard('first-action', 'sumo_wrestlers_performance_prize', 'action', '0'),
                    makeCard('eh-hand', 'mounties_eh', 'action', '0'),
                ] }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_a', [makeMinion('own', 'mounties_dudlee', '0', 2)])],
        }));
        const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'first-action' } });
        expect(played.success, played.error).toBe(true);
        expect(getFirstPrompt(played.finalState)).toBeDefined();
    });

    it.each(['world_champs_eh', 'mounties_eh'])('%s 在第一张行动后从手牌触发并允许选择是否回手', (defId) => {
        const state = makeMatchState(makeState({
            players: {
                '0': makePlayer('0', { hand: [makeCard('first-action', 'sumo_wrestlers_performance_prize', 'action', '0'), makeCard('eh-hand', defId, 'action', '0')] }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_a', [makeMinion('own', 'mounties_dudlee', '0', 2)])],
        }));
        const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'first-action' } });
        expect(played.success, played.error).toBe(true);
        expect(JSON.stringify(getFirstPrompt(played.finalState))).toContain(defId);
        const activated = respondToPromptOption(played.finalState, option => option.value?.triggerId?.includes(defId), '发动嗯？', '0');
        expect(activated.success, activated.error).toBe(true);
        const target = respondToPromptOption(activated.finalState, option => option.value?.minionUid === 'own', '选择己方随从', '0');
        expect(target.success, target.error).toBe(true);
        expect(target.finalState.core.bases[0].minions[0].tempPowerModifier).toBe(1);
        const kept = respondToPromptOption(target.finalState, option => option.value?.returnCard === false, '留在弃牌堆', '0');
        expect(kept.success, kept.error).toBe(true);
        expect(kept.finalState.core.players['0'].discard.map(card => card.uid)).toContain('eh-hand');
        const recovered = respondToPromptOption(target.finalState, option => option.value?.returnCard === true, '返回手牌', '0');
        expect(recovered.success, recovered.error).toBe(true);
        expect(recovered.finalState.core.players['0'].hand.map(card => card.uid)).toContain('eh-hand');
        const discardCore = makeState({ players: { '0': makePlayer('0', { discard: [makeCard('eh-discard', defId, 'action', '0')], actionsPlayed: 1 }), '1': makePlayer('1') }, bases: [makeBase('base_a', [makeMinion('own', 'mounties_dudlee', '0', 2)])] });
        expect(getDiscardSpecialOptions(discardCore, '0').some(option => option.card.uid === 'eh-discard')).toBe(false);
    });

    it('全明星嗯？不会在第二张行动后补触发', () => {
        const state = makeMatchState(makeState({
            players: {
                '0': makePlayer('0', { actionCardsPlayedThisTurn: 1, actionLimit: 2, actionsPlayed: 1, hand: [makeCard('second-action', 'sumo_wrestlers_performance_prize', 'action', '0'), makeCard('eh-hand', 'world_champs_eh', 'action', '0')] }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_a', [makeMinion('own', 'mounties_dudlee', '0', 2)])],
        }));
        const result = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'second-action' } });
        expect(result.success, result.error).toBe(true);
        expect(JSON.stringify(getFirstPrompt(result.finalState)) ?? '').not.toContain('world_champs_eh');
    });

    it.each(['world_champs_eh', 'mounties_eh'])('%s 从手牌响应时先开放反制，被反制后不加力量也不回手', (defId) => {
        const state = makeMatchState(makeState({
            players: {
                '0': makePlayer('0', { hand: [makeCard('first-action', 'sumo_wrestlers_performance_prize', 'action', '0'),
                    makeCard('eh-hand', defId, 'action', '0')] }),
                '1': makePlayer('1', { hand: [makeCard('force', 'geeks_force_of_wil', 'action', '1')] }),
            }, bases: [makeBase('base_a', [makeMinion('own', 'mounties_dudlee', '0', 2)])],
        }));
        const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'first-action' } });
        const passed = respondToPromptOption(played.finalState, option => option.value?.pass === true, '让过第一张行动', '1');
        const activated = respondToPromptOption(passed.finalState, option => option.value?.triggerId?.includes(defId), '发动嗯？', '0');
        expect(activated.success, activated.error).toBe(true);
        const allowed = respondToPromptOption(activated.finalState, option => option.value?.pass === true, '让过嗯？', '1');
        const target = respondToPromptOption(allowed.finalState, option => option.value?.minionUid === 'own', '选择己方随从', '0');
        const kept = respondToPromptOption(target.finalState, option => option.value?.returnCard === false, '留在弃牌堆', '0');
        expect(kept.success, kept.error).toBe(true);
        expect(kept.finalState.core.bases[0].minions[0].tempPowerModifier).toBe(1);
        expect(kept.finalState.core.players['0'].discard.some(card => card.uid === 'eh-hand')).toBe(true);
        const countered = respondToPromptOption(activated.finalState, option => option.value?.cardUid === 'force', '反制嗯？', '1');
        expect(countered.success, countered.error).toBe(true);
        expect(countered.finalState.core.bases[0].minions[0].tempPowerModifier ?? 0).toBe(0);
        expect(countered.finalState.core.players['0'].hand.some(card => card.uid === 'eh-hand')).toBe(false);
        expect(countered.finalState.core.players['0'].discard.some(card => card.uid === 'eh-hand')).toBe(true);
    });
});
