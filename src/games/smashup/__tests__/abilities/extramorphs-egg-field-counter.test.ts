import { beforeAll, expect, it } from 'vitest';
import { replayMatchStateEvents } from '../../../../engine/pipeline';
import { initAllAbilities, resetAbilityInit } from '../../abilities';
import { SmashUpDomain } from '../../domain';
import { SU_COMMANDS, SU_EVENTS } from '../../domain/types';
import { getFirstPrompt, getPromptSourceId, makeBase, makeCard, makeMatchState, makeMinion, makePlayer, makeState, respondToPromptOption } from '../helpers';
import { defaultTestRandom, runCommand } from '../testRunner';

beforeAll(() => { resetAbilityInit(); initAllAbilities(); });

it.each(['hand', 'deck', 'discard'] as const)('卵场从 %s 打出的抱头虫在附着前接受反制，原牌只归位一次', zone => {
    const grabber = makeCard('grabber', 'extramorphs_head_grabber', 'action', '0');
    const state = makeMatchState(makeState({ players: {
        '0': makePlayer('0', { hand: [makeCard('egg', 'extramorphs_egg_field', 'action', '0'), ...(zone === 'hand' ? [grabber] : [])],
            deck: zone === 'deck' ? [grabber] : [], discard: zone === 'discard' ? [grabber] : [] }),
        '1': makePlayer('1', { hand: [makeCard('counter', 'geeks_force_of_wil', 'action', '1')] }),
    }, bases: [makeBase('base_the_jungle', [makeMinion('host', 'pirate_first_mate', '1', 2)])] }));
    const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'egg', targetBaseIndex: 0 } });
    expect(played.success, played.error).toBe(true);
    const passed = respondToPromptOption(played.finalState, option => option.value?.pass, '让过卵场', '1');
    expect(passed.success, passed.error).toBe(true);
    const selected = respondToPromptOption(passed.finalState, option => option.value?.cardUid === 'grabber' && option.value?.zone === zone, '选择抱头虫', '0');
    expect(selected.success, selected.error).toBe(true);
    const targeted = respondToPromptOption(selected.finalState, option => option.value?.minionUid === 'host', '选择宿主', '0');
    expect(targeted.success, targeted.error).toBe(true);
    expect(getPromptSourceId(getFirstPrompt(targeted.finalState))).toBe('smashup_action_counter_choose');
    expect(targeted.finalState.core.bases[0].minions[0].attachedActions).toHaveLength(0);
    expect(targeted.finalState.core.resolvingActions?.filter(item => item.card.uid === 'grabber')).toHaveLength(1);
    const snapshot = JSON.parse(JSON.stringify(targeted.finalState));
    const countered = respondToPromptOption(snapshot, option => option.value?.cardUid === 'counter', '反制抱头虫', '1');
    expect(countered.success, countered.error).toBe(true);
    expect(countered.finalState.core.players['0'].discard.filter(card => card.uid === 'grabber')).toHaveLength(1);
    expect(countered.finalState.core.players['0'].hand.some(card => card.uid === 'grabber')).toBe(false);
    expect(countered.finalState.core.players['0'].deck.some(card => card.uid === 'grabber')).toBe(false);
    expect(countered.finalState.core.bases[0].minions[0].attachedActions).toHaveLength(0);
    const replayed = replayMatchStateEvents(SmashUpDomain, snapshot, countered.events);
    expect(replayed.core.players['0'].discard.filter(card => card.uid === 'grabber')).toHaveLength(1);
    const allowed = respondToPromptOption(JSON.parse(JSON.stringify(targeted.finalState)), option => option.value?.pass, '让过抱头虫', '1');
    expect(allowed.success, allowed.error).toBe(true);
    expect(allowed.finalState.core.bases[0].minions[0].attachedActions.filter(card => card.uid === 'grabber')).toHaveLength(1);
    expect(allowed.finalState.core.players['0'].hand.some(card => card.uid === 'grabber')).toBe(false);
    expect(allowed.finalState.core.players['0'].deck.some(card => card.uid === 'grabber')).toBe(false);
    expect(allowed.finalState.core.players['0'].discard.some(card => card.uid === 'grabber')).toBe(false);
    expect(allowed.finalState.core.resolvingActions?.some(item => item.card.uid === 'grabber') ?? false).toBe(false);
});

it('查看卵场牌库检索选项后即使跳过，也按规则洗牌', () => {
    const state = makeMatchState(makeState({ players: {
        '0': makePlayer('0', { hand: [makeCard('egg', 'extramorphs_egg_field', 'action', '0')], deck: [
            makeCard('grabber', 'extramorphs_head_grabber', 'action', '0'),
            makeCard('other', 'wizard_neophyte', 'minion', '0'),
        ] }), '1': makePlayer('1'),
    }, bases: [makeBase('base_the_jungle', [makeMinion('host', 'pirate_first_mate', '1', 2)])] }));
    const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'egg', targetBaseIndex: 0 } });
    expect(played.success, played.error).toBe(true);
    const reverseRandom = { ...defaultTestRandom, shuffle: <T>(items: T[]) => [...items].reverse() };
    const skipped = respondToPromptOption(played.finalState, option => option.value?.skip, '跳过检索出牌', '0', reverseRandom);
    expect(skipped.success, skipped.error).toBe(true);
    expect(skipped.events.some(event => event.type === SU_EVENTS.DECK_REORDERED)).toBe(true);
    expect(skipped.finalState.core.players['0'].deck.map(card => card.uid)).toEqual(['other', 'grabber']);
});
