import { beforeAll, describe, expect, it } from 'vitest';
import { initAllAbilities, resetAbilityInit } from '../../abilities';
import { SU_COMMANDS } from '../../domain/types';
import { getFirstPrompt, getPromptSourceId, getSimpleChoicePrompt, makeBase, makeCard, makeMatchState, makeMinion, makePlayer, makeState, respondToPromptOption } from '../helpers';
import { runCommand } from '../testRunner';

beforeAll(() => { resetAbilityInit(); initAllAbilities(); });

describe('嵌套行动正文与场上触发', () => {
    it('预备姿势在摇摆仙境只执行一次自身加力', () => {
        const state = makeMatchState(makeState({
            players: {
                '0': makePlayer('0', { hand: [makeCard('guard', 'musketeers_en_garde', 'action', '0')], deck: [], discard: [] }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_boogie_wonderland', [makeMinion('target', 'disco_dancers_ul_disco_lou', '0', 4)])],
        }));
        const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'guard', targetBaseIndex: 0, targetMinionUid: 'target' } });
        expect(played.success, played.error).toBe(true);
        expect(played.finalState.core.bases[0].minions[0].tempPowerModifier).toBe(1);
    });

    it('非无限循环的回手选择先于梵高的场上触发', () => {
        const state = makeMatchState(makeState({
            players: {
                '0': makePlayer('0', {
                    hand: [makeCard('parent', 'geeks_non_infinite_loop', 'action', '0'), makeCard('child', 'wizard_mystic_studies', 'action', '0')],
                    deck: [makeCard('draw', 'wizard_neophyte', 'minion', '0')],
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_a', [makeMinion('van-gogh', 'geckos_van_gogh', '0', 4)])],
        }));
        const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'parent' } });
        expect(played.success, played.error).toBe(true);
        getSimpleChoicePrompt(played.finalState, 'geeks_non_infinite_loop_action');
        const child = respondToPromptOption(played.finalState, option => option.value?.cardUid === 'child', '选择内层行动', '0');
        expect(child.success, child.error).toBe(true);
        expect(child.finalState.core.players['0'].hand.map(card => card.uid)).toContain('draw');
        getSimpleChoicePrompt(child.finalState, 'geeks_non_infinite_loop_return');
        expect(getPromptSourceId(getFirstPrompt(child.finalState))).toBe('geeks_non_infinite_loop_return');
        expect(child.finalState.core.resolvingActions?.map(entry => entry.card.uid)).toEqual(expect.arrayContaining(['parent', 'child']));
        expect(child.finalState.core.players['0'].storedCards ?? []).toEqual([]);
        expect(child.finalState.core.players['0'].discard).toEqual([]);
    });
});
