import { beforeAll, expect, it } from 'vitest';
import { initAllAbilities, resetAbilityInit } from '../../abilities';
import { replayMatchStateEvents } from '../../../../engine/pipeline';
import { SmashUpDomain } from '../../domain';
import { SU_COMMANDS } from '../../domain/types';
import { getFirstPrompt, getPromptSourceId, getPromptsBySourceId, makeBase, makeCard, makeMatchState, makeMinion, makePlayer, makeState, respondToPromptOption } from '../helpers';
import { runCommand } from '../testRunner';

beforeAll(() => { resetAbilityInit(); initAllAbilities(); });

it('非无限循环的回手选择先于梵高的场上触发', () => {
    const state = makeMatchState(makeState({ players: {
        '0': makePlayer('0', { factions: ['geeks', 'geckos'], hand: [
            makeCard('loop', 'geeks_non_infinite_loop', 'action', '0'),
            makeCard('banned', 'geeks_banned_list', 'action', '0'),
        ] }),
        '1': makePlayer('1', { factions: ['wizards', 'aliens'], hand: [makeCard('target', 'wizard_neophyte', 'minion', '1')] }),
    }, bases: [makeBase('base_a', [makeMinion('van-gogh', 'geckos_van_gogh', '0', 4)])] }));
    const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'loop' } });
    expect(played.success, played.error).toBe(true);
    expect(getPromptSourceId(getFirstPrompt(played.finalState))).toBe('geeks_non_infinite_loop_action');
    const child = respondToPromptOption(played.finalState, option => option.value?.cardUid === 'banned', '选择额外行动', '0');
    expect(child.success, child.error).toBe(true);
    expect(getPromptSourceId(getFirstPrompt(child.finalState))).toBe('geeks_banned_list');
    const named = respondToPromptOption(JSON.parse(JSON.stringify(child.finalState)), option => option.value?.defId === 'wizard_neophyte', '完成子行动正文', '0');
    expect(named.success, named.error).toBe(true);
    expect(getPromptSourceId(getFirstPrompt(named.finalState))).toBe('geeks_non_infinite_loop_return');
});

it.each(['geeks_non_infinite_loop', 'all_stars_non_infinite_loop'])(
    '%s 的子行动让过反制后，先完成正文选择，再决定回手', loopDefId => {
    const state = makeMatchState(makeState({ players: {
        '0': makePlayer('0', { factions: ['geeks', 'dragons'], hand: [
            makeCard('loop', loopDefId, 'action', '0'), makeCard('banned', 'geeks_banned_list', 'action', '0'),
        ] }),
        '1': makePlayer('1', { factions: ['wizards', 'aliens'], hand: [
            makeCard('counter', 'geeks_force_of_wil', 'action', '1'), makeCard('target', 'wizard_neophyte', 'minion', '1'),
        ] }),
    }, bases: [makeBase('base_a')] }));
    const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'loop' } });
    expect(played.success, played.error).toBe(true);
    const parentPass = respondToPromptOption(played.finalState, option => option.value?.pass, '让过外层行动', '1');
    expect(parentPass.success, parentPass.error).toBe(true);
    const child = respondToPromptOption(parentPass.finalState, option => option.value?.cardUid === 'banned', '选择额外行动', '0');
    expect(child.success, child.error).toBe(true);
    expect(getPromptSourceId(getFirstPrompt(child.finalState))).toBe('smashup_action_counter_choose');
    const countered = respondToPromptOption(JSON.parse(JSON.stringify(child.finalState)), option => option.value?.cardUid === 'counter', '反制子行动', '1');
    expect(countered.success, countered.error).toBe(true);
    expect(getPromptsBySourceId(countered.finalState, 'geeks_non_infinite_loop_return')).toHaveLength(0);
    expect(countered.finalState.core.players['0'].discard.filter(card => card.uid === 'banned')).toHaveLength(1);
    const childPass = respondToPromptOption(JSON.parse(JSON.stringify(child.finalState)), option => option.value?.pass, '让过子行动', '1');
    expect(childPass.success, childPass.error).toBe(true);
    expect(getPromptSourceId(getFirstPrompt(childPass.finalState))).toBe('geeks_banned_list');
    expect(getPromptsBySourceId(childPass.finalState, 'geeks_non_infinite_loop_return')).toHaveLength(0);
    const snapshot = JSON.parse(JSON.stringify(childPass.finalState));
    const named = respondToPromptOption(snapshot, option => option.value?.defId === 'wizard_neophyte', '完成禁卡表正文', '0');
    expect(named.success, named.error).toBe(true);
    expect(getPromptSourceId(getFirstPrompt(named.finalState))).toBe('geeks_non_infinite_loop_return');
    const replayed = replayMatchStateEvents(SmashUpDomain, snapshot, named.events);
    expect(getPromptSourceId(getFirstPrompt(replayed))).toBe('geeks_non_infinite_loop_return');
    const returned = respondToPromptOption(JSON.parse(JSON.stringify(named.finalState)), option => option.value?.returnToHand, '收回子行动', '0');
    expect(returned.success, returned.error).toBe(true);
    expect(returned.finalState.core.players['0'].hand.filter(card => card.uid === 'banned')).toHaveLength(1);
    expect(returned.finalState.core.players['0'].discard.filter(card => card.uid === 'loop')).toHaveLength(1);
    expect(returned.finalState.core.resolvingActions ?? []).toHaveLength(0);
});
