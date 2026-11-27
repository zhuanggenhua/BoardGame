import { beforeAll, expect, it } from 'vitest';
import { replayMatchStateEvents } from '../../../../engine/pipeline';
import { initAllAbilities, resetAbilityInit } from '../../abilities';
import { SmashUpDomain } from '../../domain';
import { reduce } from '../../domain/reduce';
import { SU_COMMANDS, SU_EVENTS } from '../../domain/types';
import { getFirstPrompt, getPromptSourceId, makeBase, makeCard, makeMatchState, makeMinion, makePlayer, makeState, respondToPromptOption } from '../helpers';
import { runCommand } from '../testRunner';

beforeAll(() => { resetAbilityInit(); initAllAbilities(); });

it('希瑞从对手弃牌堆出牌先反制，原牌恢复、附着和置底均保持唯一', () => {
    const state = makeMatchState(makeState({ players: {
        '0': makePlayer('0'),
        '1': makePlayer('1', { discard: [makeCard('weapon', 'rulers_cosmos_magic_weapon', 'action', '1')],
            hand: [makeCard('counter', 'geeks_force_of_wil', 'action', '1')] }),
    }, bases: [makeBase('base_the_jungle', [makeMinion('gal', 'rulers_cosmos_gal_woman', '0', 5),
        makeMinion('host', 'pirate_first_mate', '0', 2)])] }));
    const opened = runCommand(state, { type: SU_COMMANDS.USE_TALENT, playerId: '0', payload: { baseIndex: 0, minionUid: 'gal' } });
    expect(opened.success, opened.error).toBe(true);
    const chosen = respondToPromptOption(opened.finalState, option => option.value?.cardUid === 'weapon', '选择行动', '0');
    expect(chosen.success, chosen.error).toBe(true);
    const targeted = respondToPromptOption(chosen.finalState, option => option.value?.minionUid === 'host', '选择目标', '0');
    expect(targeted.success, targeted.error).toBe(true);
    expect(getPromptSourceId(getFirstPrompt(targeted.finalState))).toBe('smashup_action_counter_choose');
    expect(targeted.finalState.core.players['1'].discard.some(card => card.uid === 'weapon')).toBe(false);
    expect(targeted.finalState.core.resolvingActions?.filter(item => item.card.uid === 'weapon')).toHaveLength(1);
    expect(targeted.finalState.core.bases[0].minions[1].attachedActions).toHaveLength(0);
    const replayedTarget = replayMatchStateEvents(SmashUpDomain, chosen.finalState, targeted.events);
    expect(replayedTarget.core.resolvingActions?.filter(item => item.card.uid === 'weapon')).toHaveLength(1);
    expect(getPromptSourceId(getFirstPrompt(replayedTarget))).toBe('smashup_action_counter_choose');
    const snapshot = JSON.parse(JSON.stringify(targeted.finalState));
    const countered = respondToPromptOption(snapshot, option => option.value?.cardUid === 'counter', '反制', '1');
    expect(countered.success, countered.error).toBe(true);
    expect(countered.finalState.core.players['1'].discard.filter(card => card.uid === 'weapon')).toHaveLength(1);
    expect(countered.finalState.core.bases[0].minions[1].attachedActions).toHaveLength(0);
    const replayed = replayMatchStateEvents(SmashUpDomain, snapshot, countered.events);
    expect(replayed.core.players['1'].discard.filter(card => card.uid === 'weapon')).toHaveLength(1);
    const allowed = respondToPromptOption(JSON.parse(JSON.stringify(targeted.finalState)), option => option.value?.pass, '让过', '1');
    expect(allowed.success, allowed.error).toBe(true);
    expect(allowed.finalState.core.players['1'].discard.some(card => card.uid === 'weapon')).toBe(false);
    expect(allowed.finalState.core.bases[0].minions[1].attachedActions).toEqual([
        expect.objectContaining({ uid: 'weapon', metadata: expect.objectContaining({ halfTheBattleGalWomanTemporary: true }) }),
    ]);
    expect(allowed.finalState.core.resolvingActions?.some(item => item.card.uid === 'weapon') ?? false).toBe(false);
    const ended = reduce(allowed.finalState.core, { type: SU_EVENTS.TURN_ENDED,
        payload: { playerId: '0', nextPlayerIndex: 1 }, timestamp: 10 } as any);
    expect(ended.players['1'].deck.filter(card => card.uid === 'weapon')).toHaveLength(1);
    expect(ended.bases[0].minions[1].attachedActions).toHaveLength(0);
});
