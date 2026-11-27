import { beforeAll, expect, it } from 'vitest';
import { initAllAbilities, resetAbilityInit } from '../../abilities';
import { replayMatchStateEvents } from '../../../../engine/pipeline';
import { SmashUpDomain } from '../../domain';
import { startDuel } from '../../domain/duel';
import { createSmashUpEventSystem } from '../../domain/systems';
import { SU_COMMANDS } from '../../domain/types';
import { getFirstPrompt, getPromptSourceId, makeBase, makeCard, makeMatchState, makeMinion, makePlayer, makeState, respondToPromptOption } from '../helpers';
import { runCommand } from '../testRunner';

beforeAll(() => { resetAbilityInit(); initAllAbilities(); });

it('决斗打出的持续行动应在附着前开放反制', () => {
    let state = startDuel(makeMatchState(makeState({ players: {
        '0': makePlayer('0', { hand: [makeCard('action', 'cyborg_apes_juiced_up', 'action', '0')] }),
        '1': makePlayer('1', { hand: [makeCard('counter', 'geeks_force_of_wil', 'action', '1')] }),
    }, bases: [makeBase('base_portal_room', [makeMinion('challenger', 'cyborg_apes_cyberback', '0', 3),
        makeMinion('challenged', 'sharks_mako', '1', 2)])] })), {
        sourceId: 'test_duel', sourcePlayerId: '0', challengerMinionUid: 'challenger',
        challengedMinionUid: 'challenged', outcome: 'destroy_loser',
    }, 1);
    if (getPromptSourceId(getFirstPrompt(state)) === 'smashup_duel_pinkerton') {
        const result = respondToPromptOption(state, option => option.value?.amount === 0, '不添加计数物');
        expect(result.success, result.error).toBe(true);
        state = result.finalState;
    }
    const played = respondToPromptOption(state, option => option.value?.cardUid === 'action', '选择决斗行动');
    expect(played.success, played.error).toBe(true);
    const targeted = respondToPromptOption(played.finalState, option => option.value?.minionUid === 'challenger', '选择附着目标');
    expect(targeted.success, targeted.error).toBe(true);
    expect(getPromptSourceId(getFirstPrompt(targeted.finalState))).toBe('smashup_action_counter_choose');
    expect(targeted.finalState.core.bases[0].minions.find(minion => minion.uid === 'challenger')?.attachedActions).toHaveLength(0);
    const playerView = createSmashUpEventSystem().playerView!(targeted.finalState, '1');
    expect(playerView.resolution?.frames.find(frame => frame.metadata?.cardUid === 'action')?.metadata?.bodyContinuation).toBeUndefined();
    const replayedTarget = replayMatchStateEvents(SmashUpDomain, JSON.parse(JSON.stringify(played.finalState)), targeted.events);
    expect(getPromptSourceId(getFirstPrompt(replayedTarget))).toBe('smashup_action_counter_choose');
    expect(replayedTarget.sys.resolution?.frames.find(frame => frame.metadata?.cardUid === 'action')?.metadata?.bodyContinuation).toBeDefined();
    const snapshot = JSON.parse(JSON.stringify(targeted.finalState));
    const countered = respondToPromptOption(snapshot, option => option.value?.cardUid === 'counter', '反制决斗行动', '1');
    expect(countered.success, countered.error).toBe(true);
    expect(countered.finalState.core.bases[0].minions.find(minion => minion.uid === 'challenger')?.attachedActions ?? []).toHaveLength(0);
    expect(countered.finalState.core.players['0'].discard.filter(card => card.uid === 'action')).toHaveLength(1);
    expect(replayMatchStateEvents(SmashUpDomain, snapshot, countered.events).core.players['0'].discard.filter(card => card.uid === 'action')).toHaveLength(1);
});

it('行动正文发起的决斗完成子行动反制后继续决斗，不提前结束父行动', () => {
    const state = makeMatchState(makeState({ players: {
        '0': makePlayer('0', { hand: [makeCard('high', 'cowboys_high_noon', 'action', '0'),
            makeCard('action', 'cyborg_apes_juiced_up', 'action', '0')] }),
        '1': makePlayer('1', { hand: [makeCard('counter', 'geeks_force_of_wil', 'action', '1')] }),
    }, bases: [makeBase('base_portal_room', [makeMinion('challenger', 'cyborg_apes_cyberback', '0', 3),
        makeMinion('challenged', 'sharks_mako', '1', 2)])] }));
    const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'high' } });
    expect(played.success, played.error).toBe(true);
    const outerPass = respondToPromptOption(played.finalState, option => option.value?.pass, '让过父行动', '1');
    expect(outerPass.success, outerPass.error).toBe(true);
    const friendly = respondToPromptOption(outerPass.finalState, option => option.value?.minionUid === 'challenger', '选择己方随从');
    expect(friendly.success, friendly.error).toBe(true);
    const enemy = respondToPromptOption(friendly.finalState, option => option.value?.minionUid === 'challenged', '选择决斗对手');
    expect(enemy.success, enemy.error).toBe(true);
    const duelCard = respondToPromptOption(enemy.finalState, option => option.value?.cardUid === 'action', '选择决斗行动');
    expect(duelCard.success, duelCard.error).toBe(true);
    const target = respondToPromptOption(duelCard.finalState, option => option.value?.minionUid === 'challenger', '选择附着目标');
    expect(target.success, target.error).toBe(true);
    expect(getPromptSourceId(getFirstPrompt(target.finalState))).toBe('smashup_action_counter_choose');
    const countered = respondToPromptOption(JSON.parse(JSON.stringify(target.finalState)), option => option.value?.cardUid === 'counter', '反制子行动', '1');
    expect(countered.success, countered.error).toBe(true);
    expect(getPromptSourceId(getFirstPrompt(countered.finalState))).toBe('smashup_duel_card');
    expect(countered.finalState.core.players['0'].discard.some(card => card.uid === 'high')).toBe(false);
    expect(countered.finalState.core.resolvingActions?.some(entry => entry.card.uid === 'high')).toBe(true);
    let final = countered.finalState;
    for (let index = 0; index < 5 && getFirstPrompt(final); index++) {
        const source = getPromptSourceId(getFirstPrompt(final));
        if (source !== 'smashup_duel_card' && source !== 'smashup_duel_deputy_card') break;
        const skipped = respondToPromptOption(final, option => option.value?.skip, '跳过决斗选牌');
        expect(skipped.success, skipped.error).toBe(true);
        final = skipped.finalState;
    }
    expect(final.core.activeDuel).toBeUndefined();
    expect(final.core.players['0'].discard.filter(card => card.uid === 'high')).toHaveLength(1);
    expect(final.core.players['0'].discard.filter(card => card.uid === 'action')).toHaveLength(1);
    expect(final.core.players['1'].discard.filter(card => card.uid === 'counter')).toHaveLength(1);
});

it('决斗行动让过反制后，先完成正文选择再推进决斗，并支持中间态恢复', () => {
    let state = startDuel(makeMatchState(makeState({ players: {
        '0': makePlayer('0', { hand: [makeCard('action', 'bear_cavalry_bear_necessities', 'action', '0')] }),
        '1': makePlayer('1', { hand: [makeCard('counter', 'geeks_force_of_wil', 'action', '1')] }),
    }, bases: [makeBase('base_portal_room', [makeMinion('challenger', 'cyborg_apes_cyberback', '0', 3),
        makeMinion('challenged', 'sharks_mako', '1', 2), makeMinion('victim', 'ninja_acolyte', '1', 2)])] })), {
        sourceId: 'test_duel', sourcePlayerId: '0', challengerMinionUid: 'challenger',
        challengedMinionUid: 'challenged', outcome: 'destroy_loser',
    }, 1);
    if (getPromptSourceId(getFirstPrompt(state)) === 'smashup_duel_pinkerton') {
        const result = respondToPromptOption(state, option => option.value?.amount === 0, '不添加计数物');
        expect(result.success, result.error).toBe(true);
        state = result.finalState;
    }
    const played = respondToPromptOption(state, option => option.value?.cardUid === 'action', '选择决斗行动');
    expect(played.success, played.error).toBe(true);
    expect(getPromptSourceId(getFirstPrompt(played.finalState))).toBe('smashup_action_counter_choose');
    const passed = respondToPromptOption(JSON.parse(JSON.stringify(played.finalState)), option => option.value?.pass, '让过反制', '1');
    expect(passed.success, passed.error).toBe(true);
    expect(getPromptSourceId(getFirstPrompt(passed.finalState))).toBe('bear_cavalry_bear_necessities');
    const finished = respondToPromptOption(JSON.parse(JSON.stringify(passed.finalState)), option => option.value?.uid === 'victim', '完成行动正文');
    expect(finished.success, finished.error).toBe(true);
    expect(finished.finalState.core.bases[0].minions.some(minion => minion.uid === 'victim')).toBe(false);
    expect(getPromptSourceId(getFirstPrompt(finished.finalState))).toBe('smashup_duel_card');
});
