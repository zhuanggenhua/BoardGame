import { beforeEach, expect, it } from 'vitest';
import { initAllAbilities, resetAbilityInit } from '../../abilities';
import { SU_COMMANDS } from '../../domain/types';
import { makeBase, makeCard, makeMatchState, makePlayer, makeState, respondToPromptOption, getSimpleChoicePrompt, getPromptSourceId } from '../helpers';
import { runCommand } from '../testRunner';

beforeEach(() => { resetAbilityInit(); initAllAbilities(); });

it('投入战斗后可用就在今晚直接影响刚打出的随从', () => {
    const core = makeState({
        players: { '0': makePlayer('0', { hand: [
            makeCard('battle', 'musketeers_to_battle', 'action', '0'),
            makeCard('minion', 'lion_king_nala', 'minion', '0'),
            makeCard('getdown', 'disco_dancers_get_down_tonight', 'action', '0'),
        ], deck: [makeCard('draw', 'musketeers_make_way', 'action', '0')] }), '1': makePlayer('1') },
        bases: [makeBase('base_the_jungle')],
    });
    const played = runCommand(makeMatchState(core), { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'battle' } });
    expect(played.success, played.error).toBe(true);
    const chosen = respondToPromptOption(played.finalState, o => o.value?.cardUid === 'minion', '选择额外随从', '0');
    expect(chosen.success, chosen.error).toBe(true);
    const placed = respondToPromptOption(chosen.finalState, o => o.value?.baseIndex === 0, '选择基地', '0');
    expect(placed.success, placed.error).toBe(true);
    const action = respondToPromptOption(placed.finalState, o => o.value?.cardUid === 'getdown', '选择就在今晚', '0');
    expect(action.success, action.error).toBe(true);
    expect(getPromptSourceId(getSimpleChoicePrompt(action.finalState))).toBe('smashup_immediate_extra_action_minion');
    const target = respondToPromptOption(action.finalState, o => o.value?.minionUid === 'minion' && o.value?.baseIndex === 0, '选择刚打出的随从', '0');
    expect(target.success, target.error).toBe(true);
    expect(target.finalState.core.bases[0].minions.find(m => m.uid === 'minion')?.tempPowerModifier).toBe(2);
    expect(target.finalState.core.players['0'].hand.map(c => c.uid)).toContain('draw');
});
