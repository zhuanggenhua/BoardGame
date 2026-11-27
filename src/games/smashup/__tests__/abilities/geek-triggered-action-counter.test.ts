import { beforeAll, expect, it } from 'vitest';
import { replayMatchStateEvents } from '../../../../engine/pipeline';
import { initAllAbilities, resetAbilityInit } from '../../abilities';
import { postProcessSystemEvents, SmashUpDomain } from '../../domain';
import { reduce } from '../../domain/reduce';
import { SU_COMMANDS, SU_EVENTS } from '../../domain/types';
import { getFirstPrompt, getPromptSourceId, getReactionPrompt, getReactionPromptOptionBySourceDefId, makeBase, makeCard, makeMatchState, makePlayer, makeState, respondToPrompt, respondToPromptOption } from '../helpers';
import { defaultTestRandom, runCommand } from '../testRunner';

beforeAll(() => { resetAbilityInit(); initAllAbilities(); });

it('侵略者出场获得 VP 后，同一事实能触发手牌角色扮演', () => {
    const state = makeMatchState(makeState({ players: {
        '0': makePlayer('0', { hand: [makeCard('invader', 'alien_invader', 'minion', '0'), makeCard('cosplay', 'geeks_cosplay', 'action', '0')] }),
        '1': makePlayer('1'),
    }, bases: [makeBase('base_stadium')] }));
    const played = runCommand(state, { type: SU_COMMANDS.PLAY_MINION, playerId: '0', payload: { cardUid: 'invader', baseIndex: 0 } });
    expect(played.success, played.error).toBe(true);
    expect(played.finalState.core.players['0'].vp).toBe(1);
    expect(played.finalState.core.triggerQueue?.filter(trigger => trigger.sourceDefId === 'geeks_cosplay')).toHaveLength(1);
    const prompt = getReactionPrompt(played.finalState);
    expect(getReactionPromptOptionBySourceDefId(played.finalState, prompt, 'geeks_cosplay')).toBeDefined();
});

it('角色扮演从手牌触发打出后先反制，额外 VP 不提前生效', () => {
    const state = makeMatchState(makeState({ players: {
        '0': makePlayer('0', { vp: 0, hand: [makeCard('cosplay', 'geeks_cosplay', 'action', '0')] }),
        '1': makePlayer('1', { hand: [makeCard('counter', 'geeks_force_of_wil', 'action', '1')] }),
    }, bases: [makeBase('base_stadium')] }));
    const played = postProcessSystemEvents(state.core, [{ type: SU_EVENTS.VP_AWARDED,
        payload: { playerId: '0', amount: 1, reason: 'test_vp' }, timestamp: 1 }], defaultTestRandom, state);
    const prompt = getReactionPrompt(played.matchState!);
    const selected = respondToPrompt(played.matchState!, getReactionPromptOptionBySourceDefId(played.matchState!, prompt, 'geeks_cosplay').id, '0');
    const chosen = respondToPromptOption(selected.finalState, option => option.value?.cardUid === 'cosplay', '打出角色扮演', '0');
    expect(chosen.success, chosen.error).toBe(true);
    expect(getPromptSourceId(getFirstPrompt(chosen.finalState))).toBe('smashup_action_counter_choose');
    expect(chosen.finalState.core.players['0'].vp).toBe(1);
    const snapshot = JSON.parse(JSON.stringify(chosen.finalState));
    const countered = respondToPromptOption(snapshot, option => option.value?.cardUid === 'counter', '反制', '1');
    expect(countered.success, countered.error).toBe(true);
    expect(countered.finalState.core.players['0'].vp).toBe(1);
    expect(countered.finalState.core.players['0'].discard.filter(card => card.uid === 'cosplay')).toHaveLength(1);
    const replayed = replayMatchStateEvents(SmashUpDomain, snapshot, countered.events);
    expect(replayed.core.players['0'].vp).toBe(1);
    expect(replayed.core.players['0'].discard.filter(card => card.uid === 'cosplay')).toHaveLength(1);
    const allowed = respondToPromptOption(JSON.parse(JSON.stringify(chosen.finalState)), option => option.value?.pass, '让过', '1');
    expect(allowed.success, allowed.error).toBe(true);
    expect(allowed.finalState.core.players['0'].vp).toBe(2);
});

it('控制仆从触发打出时先反制，让过后控制权在当前回合结束归还', () => {
    const state = makeMatchState(makeState({ currentPlayerIndex: 1, players: {
        '0': makePlayer('0', { hand: [makeCard('control', 'geeks_control_minion', 'action', '0')] }),
        '1': makePlayer('1', { hand: [makeCard('fan', 'geeks_fan', 'minion', '1'), makeCard('counter', 'geeks_force_of_wil', 'action', '1')] }),
    }, bases: [makeBase('base_stadium')] }));
    const played = runCommand(state, { type: SU_COMMANDS.PLAY_MINION, playerId: '1', payload: { cardUid: 'fan', baseIndex: 0 } });
    expect(played.success, played.error).toBe(true);
    const prompt = getReactionPrompt(played.finalState);
    const selected = respondToPrompt(played.finalState, getReactionPromptOptionBySourceDefId(played.finalState, prompt, 'geeks_control_minion').id, '0');
    const chosen = respondToPromptOption(selected.finalState, option => option.value?.play === true, '打出控制仆从', '0');
    expect(chosen.success, chosen.error).toBe(true);
    expect(getPromptSourceId(getFirstPrompt(chosen.finalState))).toBe('smashup_action_counter_choose');
    expect(chosen.finalState.core.bases[0].minions.find(minion => minion.uid === 'fan')?.controller).toBe('1');
    const countered = respondToPromptOption(JSON.parse(JSON.stringify(chosen.finalState)), option => option.value?.cardUid === 'counter', '反制', '1');
    expect(countered.success, countered.error).toBe(true);
    expect(countered.finalState.core.bases[0].minions.find(minion => minion.uid === 'fan')?.controller).toBe('1');
    const allowed = respondToPromptOption(JSON.parse(JSON.stringify(chosen.finalState)), option => option.value?.pass, '让过', '1');
    expect(allowed.success, allowed.error).toBe(true);
    expect(allowed.finalState.core.bases[0].minions.find(minion => minion.uid === 'fan')?.controller).toBe('0');
    const ended = reduce(allowed.finalState.core, { type: SU_EVENTS.TURN_ENDED,
        payload: { playerId: '1', nextPlayerIndex: 0 }, timestamp: 10 } as any);
    expect(ended.bases[0].minions.find(minion => minion.uid === 'fan')?.controller).toBe('1');
});
