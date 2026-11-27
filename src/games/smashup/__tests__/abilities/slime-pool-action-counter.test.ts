import { beforeAll, expect, it } from 'vitest';
import { replayMatchStateEvents } from '../../../../engine/pipeline';
import { initAllAbilities, resetAbilityInit } from '../../abilities';
import { SmashUpDomain } from '../../domain';
import { SU_COMMANDS } from '../../domain/types';
import { getFirstPrompt, getPromptSourceId, makeBase, makeCard, makeMatchState, makeMinion, makePlayer, makeState, respondToPromptOption } from '../helpers';
import { runCommand } from '../testRunner';

beforeAll(() => { resetAbilityInit(); initAllAbilities(); });

it('粘液池从牌库打出的行动先接受反制，恢复后原牌只存在一处', () => {
    const state = makeMatchState(makeState({ players: {
        '0': makePlayer('0', { deck: [makeCard('weapon', 'rulers_cosmos_magic_weapon', 'action', '0')] }),
        '1': makePlayer('1', { hand: [makeCard('counter', 'geeks_force_of_wil', 'action', '1')] }),
    }, bases: [makeBase('base_slime_pool', [makeMinion('host', 'pirate_first_mate', '0', 2)])] }));
    const opened = runCommand(state, { type: SU_COMMANDS.USE_BASE_ABILITY, playerId: '0', payload: { baseIndex: 0 } });
    expect(opened.success, opened.error).toBe(true);
    const selected = respondToPromptOption(opened.finalState, option => option.value?.minionUid === 'host', '选择宿主', '0');
    expect(selected.success, selected.error).toBe(true);
    expect(getPromptSourceId(getFirstPrompt(selected.finalState))).toBe('smashup_action_counter_choose');
    expect(selected.finalState.core.players['0'].deck).toHaveLength(0);
    expect(selected.finalState.core.resolvingActions?.filter(item => item.card.uid === 'weapon')).toHaveLength(1);
    expect(selected.finalState.core.bases[0].minions[0].attachedActions).toHaveLength(0);
    const replayedSelection = replayMatchStateEvents(SmashUpDomain, opened.finalState, selected.events);
    expect(replayedSelection.core.resolvingActions?.filter(item => item.card.uid === 'weapon')).toHaveLength(1);
    expect(getPromptSourceId(getFirstPrompt(replayedSelection))).toBe('smashup_action_counter_choose');
    const snapshot = JSON.parse(JSON.stringify(selected.finalState));
    const countered = respondToPromptOption(snapshot, option => option.value?.cardUid === 'counter', '反制', '1');
    expect(countered.success, countered.error).toBe(true);
    expect(countered.finalState.core.players['0'].discard.filter(card => card.uid === 'weapon')).toHaveLength(1);
    expect(countered.finalState.core.bases[0].minions[0].attachedActions).toHaveLength(0);
    const replayed = replayMatchStateEvents(SmashUpDomain, snapshot, countered.events);
    expect(replayed.core.players['0'].discard.filter(card => card.uid === 'weapon')).toHaveLength(1);
    const allowed = respondToPromptOption(JSON.parse(JSON.stringify(selected.finalState)), option => option.value?.pass, '让过', '1');
    expect(allowed.success, allowed.error).toBe(true);
    expect(allowed.finalState.core.bases[0].minions[0].attachedActions.filter(card => card.uid === 'weapon')).toHaveLength(1);
    expect(allowed.finalState.core.resolvingActions?.some(item => item.card.uid === 'weapon') ?? false).toBe(false);
    expect(allowed.finalState.core.players['0'].discard.some(card => card.uid === 'weapon')).toBe(false);
});
