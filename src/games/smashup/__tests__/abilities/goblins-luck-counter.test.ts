import { beforeAll, expect, it } from 'vitest';
import { replayMatchStateEvents } from '../../../../engine/pipeline';
import { initAllAbilities, resetAbilityInit } from '../../abilities';
import { SmashUpDomain } from '../../domain';
import { SU_COMMANDS } from '../../domain/types';
import { getFirstPrompt, getPromptOptions, getPromptSourceId, makeBase, makeCard, makeMatchState, makeMinion, makePlayer, makeState, respondToPromptOption } from '../helpers';
import { runCommand } from '../testRunner';

beforeAll(() => { resetAbilityInit(); initAllAbilities(); });

it('伏击掷出反面后打出自己制造好运，先给对手反制再决定结果', () => {
    const random = { random: () => 0.1, d: () => 1, range: (min: number) => min, shuffle: <T>(items: T[]) => [...items] };
    const state = makeMatchState(makeState({ players: {
        '0': makePlayer('0', { hand: [makeCard('ambush', 'goblins_bushwhacking', 'action', '0'),
            makeCard('luck', 'goblins_make_your_own_luck', 'action', '0')] }),
        '1': makePlayer('1', { hand: [makeCard('counter', 'geeks_force_of_wil', 'action', '1')] }),
    }, bases: [makeBase('base_a', [makeMinion('victim', 'ninja_acolyte', '1', 2)]), makeBase('base_b')] }));
    const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0',
        payload: { cardUid: 'ambush', targetBaseIndex: 0, targetMinionUid: 'victim' } }, random);
    expect(played.success, played.error).toBe(true);
    const passed = respondToPromptOption(played.finalState, option => option.value?.pass, '让过伏击', '1', random);
    expect(passed.success, passed.error).toBe(true);
    expect(getPromptSourceId(getFirstPrompt(passed.finalState))).toBe('goblins_make_your_own_luck');
    expect(getFirstPrompt(passed.finalState).data.targetType).toBe('hand');
    expect(getPromptOptions(getFirstPrompt(passed.finalState))).toEqual(expect.arrayContaining([
        expect.objectContaining({ value: expect.objectContaining({ cardUid: 'luck', defId: 'goblins_make_your_own_luck' }) }),
        expect.objectContaining({ value: expect.objectContaining({ skip: true }) }),
    ]));
    const skipped = respondToPromptOption(JSON.parse(JSON.stringify(passed.finalState)), option => option.value?.skip, '不使用好运', '0', random);
    expect(skipped.success, skipped.error).toBe(true);
    expect(skipped.finalState.core.players['0'].hand.some(card => card.uid === 'luck')).toBe(true);
    expect(getPromptSourceId(getFirstPrompt(skipped.finalState))).toBe('goblins_bushwhacking');
    const luck = respondToPromptOption(passed.finalState, option => option.value?.play, '使用好运', '0', random);
    expect(luck.success, luck.error).toBe(true);
    expect(getPromptSourceId(getFirstPrompt(luck.finalState))).toBe('smashup_action_counter_choose');
    expect(luck.finalState.core.bases[0].minions.some(minion => minion.uid === 'victim')).toBe(true);
    expect(luck.finalState.core.resolvingActions?.some(entry => entry.card.uid === 'luck')).toBe(true);
    const snapshot = JSON.parse(JSON.stringify(luck.finalState));
    const countered = respondToPromptOption(snapshot, option => option.value?.cardUid === 'counter', '反制好运', '1', random);
    expect(countered.success, countered.error).toBe(true);
    expect(getPromptSourceId(getFirstPrompt(countered.finalState))).toBe('goblins_bushwhacking');
    expect(getPromptOptions(getFirstPrompt(countered.finalState)).some(option => option.value?.skip)).toBe(false);
    expect(countered.finalState.core.bases[0].minions.some(minion => minion.uid === 'victim')).toBe(true);
    const replayedCounter = replayMatchStateEvents(SmashUpDomain, snapshot, countered.events);
    expect(replayedCounter.core.bases[0].minions.some(minion => minion.uid === 'victim')).toBe(true);
    const moved = respondToPromptOption(countered.finalState, option => option.value?.baseIndex === 1, '按原反面移动', '0', random);
    expect(moved.success, moved.error).toBe(true);
    expect(moved.finalState.core.bases[1].minions.some(minion => minion.uid === 'victim')).toBe(true);
    const allowed = respondToPromptOption(JSON.parse(JSON.stringify(luck.finalState)), option => option.value?.pass, '让过好运', '1', random);
    expect(allowed.success, allowed.error).toBe(true);
    expect(allowed.finalState.core.players['1'].discard.some(card => card.uid === 'victim')).toBe(true);
    expect(allowed.finalState.core.players['0'].discard.filter(card => card.uid === 'luck')).toHaveLength(1);
    const replayedAllowed = replayMatchStateEvents(SmashUpDomain, snapshot, allowed.events);
    expect(replayedAllowed.core.players['1'].discard.some(card => card.uid === 'victim')).toBe(true);
    expect(replayedAllowed.core.players['0'].discard.filter(card => card.uid === 'luck')).toHaveLength(1);
});

it('自己制造好运也允许玩家把预期正面改为反面', () => {
    const random = { random: () => 0.9, d: () => 1, range: (min: number) => min, shuffle: <T>(items: T[]) => [...items] };
    const state = makeMatchState(makeState({ players: {
        '0': makePlayer('0', { hand: [makeCard('ambush', 'goblins_bushwhacking', 'action', '0'),
            makeCard('luck', 'goblins_make_your_own_luck', 'action', '0'),
            makeCard('borrowed-luck', 'goblins_make_your_own_luck', 'action', '1')] }), '1': makePlayer('1'),
    }, bases: [makeBase('base_a', [makeMinion('victim', 'ninja_acolyte', '1', 2)]), makeBase('base_b')] }));
    const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0',
        payload: { cardUid: 'ambush', targetBaseIndex: 0, targetMinionUid: 'victim' } }, random);
    expect(played.success, played.error).toBe(true);
    expect(getPromptSourceId(getFirstPrompt(played.finalState))).toBe('goblins_make_your_own_luck');
    const luck = respondToPromptOption(played.finalState, option => option.value?.cardUid === 'borrowed-luck', '打出借来的好运', '0', random);
    expect(luck.success, luck.error).toBe(true);
    expect(getPromptSourceId(getFirstPrompt(luck.finalState))).toBe('goblins_bushwhacking');
    const moved = respondToPromptOption(luck.finalState, option => option.value?.baseIndex === 1, '选择目标基地', '0', random);
    expect(moved.success, moved.error).toBe(true);
    expect(moved.finalState.core.bases[1].minions.some(minion => minion.uid === 'victim')).toBe(true);
    expect(moved.finalState.core.players['0'].hand.some(card => card.uid === 'luck')).toBe(true);
    expect(moved.finalState.core.players['1'].discard.filter(card => card.uid === 'borrowed-luck')).toHaveLength(1);
});
