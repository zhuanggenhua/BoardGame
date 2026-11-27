import { beforeAll, expect, it } from 'vitest';
import { replayMatchStateEvents } from '../../../../engine/pipeline';
import { initAllAbilities, resetAbilityInit } from '../../abilities';
import { SmashUpDomain } from '../../domain';
import { SU_COMMANDS, SU_EVENTS } from '../../domain/types';
import { getFirstPrompt, getPromptOptions, getPromptSourceId, makeBase, makeCard, makeMatchState, makeMinion, makePlayer, makeState, respondToPromptOption } from '../helpers';
import { runCommand } from '../testRunner';

beforeAll(() => { resetAbilityInit(); initAllAbilities(); });

it('撕裂消灭随从后抽到灰鲭鲨，本次消灭仍给予其手牌触发机会', () => {
    const state = makeMatchState(makeState({ players: {
        '0': makePlayer('0', { hand: [makeCard('torn', 'sharks_torn_apart', 'action', '0')],
            deck: [makeCard('mako', 'sharks_mako', 'minion', '0')] }), '1': makePlayer('1'),
    }, bases: [makeBase('base_a', [makeMinion('victim', 'ninja_acolyte', '1', 2)])] }));
    const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'torn' } });
    expect(played.success, played.error).toBe(true);
    const snapshot = JSON.parse(JSON.stringify(played.finalState));
    const destroyed = respondToPromptOption(snapshot, option => option.value?.minionUid === 'victim', '选择消灭目标');
    expect(destroyed.success, destroyed.error).toBe(true);
    expect(destroyed.finalState.core.players['0'].hand.some(card => card.uid === 'mako')).toBe(true);
    const prompt = getFirstPrompt(destroyed.finalState);
    expect(getPromptSourceId(prompt)).toBe('smashup_immediate_extra_minion');
    expect(getPromptOptions(prompt).some(option => option.value?.cardUid === 'mako')).toBe(true);
    const replayed = replayMatchStateEvents(SmashUpDomain, snapshot, destroyed.events);
    expect(replayed.core.players['0'].hand.some(card => card.uid === 'mako')).toBe(true);
    expect(replayed.sys.resolution?.frames.find(frame => frame.metadata?.cardUid === 'torn')?.metadata?.handDestroyFacts).toEqual([]);
    const selected = respondToPromptOption(destroyed.finalState, option => option.value?.cardUid === 'mako', '额外打出灰鲭鲨');
    expect(selected.success, selected.error).toBe(true);
    const placed = respondToPromptOption(selected.finalState, option => option.value?.baseIndex === 0, '选择被消灭随从所在基地');
    expect(placed.success, placed.error).toBe(true);
    expect(placed.finalState.core.bases[0].minions.filter(minion => minion.uid === 'mako')).toHaveLength(1);
});

it('场上魔盒先因消灭抽到灰鲭鲨，再发现对应手牌触发', () => {
    const state = makeMatchState(makeState({ players: {
        '0': makePlayer('0', { hand: [makeCard('destroy', 'bear_cavalry_bear_necessities', 'action', '0')],
            deck: [makeCard('mako', 'sharks_mako', 'minion', '0')] }), '1': makePlayer('1'),
    }, bases: [makeBase('base_a', [makeMinion('host', 'diy_killers_jason', '0', 5, {
        attachedActions: [{ uid: 'box', defId: 'diy_killers_hell_puzzle_box', ownerId: '0' }],
    }), makeMinion('victim', 'ninja_acolyte', '1', 2)])] }));
    const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'destroy' } });
    const destroyed = respondToPromptOption(played.finalState, option => option.value?.uid === 'victim', '选择消灭目标');
    expect(destroyed.success, destroyed.error).toBe(true);
    expect(getPromptSourceId(getFirstPrompt(destroyed.finalState))).toBe('smashup_immediate_extra_minion');
    expect(getPromptOptions(getFirstPrompt(destroyed.finalState)).some(option => option.value?.cardUid === 'mako')).toBe(true);
    const draw = destroyed.events.findIndex(event => event.type === SU_EVENTS.CARDS_DRAWN && event.payload.cardUids.includes('mako'));
    const handWindow = destroyed.events.findIndex(event => event.type === SU_EVENTS.ACTION_HAND_DESTROY_FACT_CONSUMED);
    expect(draw).toBeGreaterThanOrEqual(0);
    expect(handWindow).toBeGreaterThan(draw);
});

it('手牌或弃牌均可触发的特殊能力，也能在场上触发抽到后发现', () => {
    const state = makeMatchState(makeState({ players: {
        '0': makePlayer('0', { hand: [makeCard('destroy', 'bear_cavalry_bear_necessities', 'action', '0')],
            deck: [makeCard('fledgling', 'vampire_fledgling_vampire_pod', 'minion', '0')] }), '1': makePlayer('1'),
    }, bases: [makeBase('base_a', [makeMinion('host', 'diy_killers_jason', '0', 5, {
        attachedActions: [{ uid: 'box', defId: 'diy_killers_hell_puzzle_box', ownerId: '0' }],
    }), makeMinion('victim', 'ninja_acolyte', '1', 2)])] }));
    const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'destroy' } });
    const destroyed = respondToPromptOption(played.finalState, option => option.value?.uid === 'victim', '选择消灭目标');
    expect(destroyed.success, destroyed.error).toBe(true);
    expect(destroyed.finalState.core.players['0'].hand.some(card => card.uid === 'fledgling')).toBe(true);
    const prompt = getFirstPrompt(destroyed.finalState);
    expect(getPromptSourceId(prompt)).toBe('smashup_reaction_choose');
    expect(getPromptOptions(prompt).some(option => option.value?.triggerId?.includes('vampire_fledgling_vampire_pod'))).toBe(true);
});

it('原本就在手牌的灰鲭鲨对同一次消灭只获得一次机会', () => {
    const state = makeMatchState(makeState({ players: {
        '0': makePlayer('0', { hand: [makeCard('destroy', 'bear_cavalry_bear_necessities', 'action', '0'),
            makeCard('mako', 'sharks_mako', 'minion', '0')] }), '1': makePlayer('1'),
    }, bases: [makeBase('base_a', [makeMinion('victim', 'ninja_acolyte', '1', 2)])] }));
    const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'destroy' } });
    const destroyed = respondToPromptOption(played.finalState, option => option.value?.uid === 'victim', '选择消灭目标');
    expect(destroyed.success, destroyed.error).toBe(true);
    const queued = destroyed.events.flatMap(event => event.type === SU_EVENTS.TRIGGER_QUEUED ? event.payload.triggers : []);
    expect(queued.filter(trigger => trigger.sourceDefId === 'sharks_mako')).toHaveLength(1);
    const skipped = respondToPromptOption(destroyed.finalState, option => option.value?.skip, '不打出灰鲭鲨');
    expect(skipped.success, skipped.error).toBe(true);
    expect(skipped.finalState.core.players['0'].hand.filter(card => card.uid === 'mako')).toHaveLength(1);
});

it('手牌触发事实跨行动正文选择和 JSON 恢复，场上触发抽牌后才发现机会', () => {
    const state = makeMatchState(makeState({ players: {
        '0': makePlayer('0', { hand: [makeCard('attack', 'diy_killers_savage_attack', 'action', '0')],
            deck: [makeCard('mako', 'sharks_mako', 'minion', '0')] }), '1': makePlayer('1'),
    }, bases: [makeBase('base_a', [makeMinion('host', 'diy_killers_jason', '0', 5, {
        attachedActions: [{ uid: 'box', defId: 'diy_killers_hell_puzzle_box', ownerId: '0' }],
    }), makeMinion('victim', 'ninja_acolyte', '1', 2)])] }));
    const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'attack' } });
    const destroyed = respondToPromptOption(played.finalState, option => option.value?.minionUid === 'victim', '消灭目标');
    expect(destroyed.success, destroyed.error).toBe(true);
    expect(destroyed.finalState.core.players['0'].hand.some(card => card.uid === 'mako')).toBe(false);
    expect(getPromptSourceId(getFirstPrompt(destroyed.finalState))).toBe('diy_killers_savage_attack_boost');
    const snapshot = JSON.parse(JSON.stringify(destroyed.finalState));
    expect(snapshot.sys.resolution.frames.find((frame: any) => frame.metadata?.cardUid === 'attack')?.metadata.handDestroyFacts).toHaveLength(2);
    const completed = respondToPromptOption(snapshot, option => option.value?.skip, '完成行动正文');
    expect(completed.success, completed.error).toBe(true);
    expect(getPromptSourceId(getFirstPrompt(completed.finalState))).toBe('smashup_immediate_extra_minion');
    expect(getPromptOptions(getFirstPrompt(completed.finalState)).some(option => option.value?.cardUid === 'mako')).toBe(true);
    const replayed = replayMatchStateEvents(SmashUpDomain, snapshot, completed.events);
    expect(replayed.core.players['0'].hand.some(card => card.uid === 'mako')).toBe(true);
    expect(replayed.sys.resolution?.frames.find(frame => frame.metadata?.cardUid === 'attack')?.metadata?.handDestroyFacts).toEqual([]);
    const skipped = respondToPromptOption(JSON.parse(JSON.stringify(completed.finalState)), option => option.value?.skip, '不打出灰鲭鲨');
    expect(skipped.success, skipped.error).toBe(true);
    expect(skipped.finalState.core.players['0'].discard.some(card => card.uid === 'attack')).toBe(true);
});
