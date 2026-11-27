import { beforeAll, expect, it } from 'vitest';
import { replayMatchStateEvents } from '../../../../engine/pipeline';
import { initAllAbilities, resetAbilityInit } from '../../abilities';
import { SmashUpDomain } from '../../domain';
import { SU_COMMANDS, SU_EVENTS } from '../../domain/types';
import { getFirstPrompt, getPromptSourceId, makeBase, makeCard, makeMatchState, makeMinion, makePlayer, makeState, respondToPromptOption } from '../helpers';
import { runCommand } from '../testRunner';

beforeAll(() => { resetAbilityInit(); initAllAbilities(); });

it('二娃先打出选中的行动，正文抽牌不能抽走尚未放回的展示牌', () => {
    const state = makeMatchState(makeState({ players: {
        '0': makePlayer('0', { deck: [makeCard('action', 'huluwawa_pop', 'action', '0'),
            makeCard('revealed-1', 'wizard_neophyte', 'minion', '0'), makeCard('revealed-2', 'wizard_neophyte', 'minion', '0'),
            makeCard('unrevealed', 'wizard_neophyte', 'minion', '0')] }),
        '1': makePlayer('1'),
    }, bases: [makeBase('base_stadium', [makeMinion('erwa', 'huluwawa_er_wa', '0', 4)])] }));
    const talent = runCommand(state, { type: SU_COMMANDS.USE_TALENT, playerId: '0', payload: { minionUid: 'erwa', baseIndex: 0 } });
    const chosen = respondToPromptOption(talent.finalState, option => option.value?.cardUid === 'action', '选择行动', '0');
    expect(chosen.success, chosen.error).toBe(true);
    expect(chosen.finalState.core.players['0'].hand.map(card => card.uid)).toEqual(['unrevealed']);
    expect(chosen.finalState.core.players['0'].deck).toHaveLength(0);
    expect(chosen.finalState.core.heldDeckReveals?.flatMap(entry => entry.cards.map(card => card.uid))).toEqual(['revealed-1', 'revealed-2']);
    expect(getPromptSourceId(getFirstPrompt(chosen.finalState))).toBe('huluwawa_er_wa_reorder');
});

it('二娃打出随从后才安排剩余展示牌，并支持中途恢复', () => {
    const state = makeMatchState(makeState({ players: {
        '0': makePlayer('0', { deck: [makeCard('minion', 'dino_laseratops', 'minion', '0'),
            makeCard('rest', 'wizard_neophyte', 'minion', '0')] }),
        '1': makePlayer('1'),
    }, bases: [makeBase('base_stadium', [makeMinion('erwa', 'huluwawa_er_wa', '0', 4)])] }));
    const talent = runCommand(state, { type: SU_COMMANDS.USE_TALENT, playerId: '0', payload: { minionUid: 'erwa', baseIndex: 0 } });
    const chosen = respondToPromptOption(talent.finalState, option => option.value?.cardUid === 'minion', '选择随从', '0');
    const target = respondToPromptOption(JSON.parse(JSON.stringify(chosen.finalState)), option => option.value?.baseIndex === 0, '选择基地', '0');
    expect(target.success, target.error).toBe(true);
    expect(target.finalState.core.bases[0].minions.some(minion => minion.uid === 'minion')).toBe(true);
    expect(target.finalState.core.players['0'].deck).toHaveLength(0);
    expect(target.finalState.core.heldDeckReveals?.flatMap(entry => entry.cards.map(card => card.uid))).toEqual(['rest']);
    expect(getPromptSourceId(getFirstPrompt(target.finalState))).toBe('huluwawa_er_wa_reorder');
    const replayed = replayMatchStateEvents(SmashUpDomain, chosen.finalState, target.events);
    expect(replayed.core.heldDeckReveals?.flatMap(entry => entry.cards.map(card => card.uid))).toEqual(['rest']);
    expect(replayed.core.bases[0].minions.some(minion => minion.uid === 'minion')).toBe(true);
    expect(getPromptSourceId(getFirstPrompt(replayed))).toBe('huluwawa_er_wa_reorder');
    const returned = respondToPromptOption(JSON.parse(JSON.stringify(target.finalState)), option => option.value?.bottomUids?.includes('rest'), '放回牌库底', '0');
    expect(returned.success, returned.error).toBe(true);
    expect(returned.finalState.core.players['0'].deck.map(card => card.uid)).toEqual(['rest']);
    expect(returned.finalState.core.heldDeckReveals ?? []).toHaveLength(0);
    const replayedReturn = replayMatchStateEvents(SmashUpDomain, replayed, returned.events);
    expect(replayedReturn.core.players['0'].deck.map(card => card.uid)).toEqual(['rest']);
    expect(replayedReturn.core.heldDeckReveals ?? []).toHaveLength(0);
    expect(getFirstPrompt(replayedReturn)).toBeFalsy();
});

it('二娃打出的随从有出牌选择时，先完成随从正文再安排展示牌', () => {
    const state = makeMatchState(makeState({ players: {
        '0': makePlayer('0', { deck: [makeCard('minion', 'wizard_neophyte', 'minion', '0'),
            makeCard('held-1', 'wizard_neophyte', 'minion', '0'), makeCard('held-2', 'wizard_neophyte', 'minion', '0'),
            makeCard('unrevealed', 'wizard_mystic_studies', 'action', '0')] }),
        '1': makePlayer('1'),
    }, bases: [makeBase('base_stadium', [makeMinion('erwa', 'huluwawa_er_wa', '0', 4)])] }));
    const talent = runCommand(state, { type: SU_COMMANDS.USE_TALENT, playerId: '0', payload: { minionUid: 'erwa', baseIndex: 0 } });
    const chosen = respondToPromptOption(talent.finalState, option => option.value?.cardUid === 'minion', '选择随从', '0');
    const target = respondToPromptOption(JSON.parse(JSON.stringify(chosen.finalState)), option => option.value?.baseIndex === 0, '选择基地', '0');
    expect(target.success, target.error).toBe(true);
    expect(getPromptSourceId(getFirstPrompt(target.finalState))).toBe('wizard_neophyte');
    expect(target.finalState.core.heldDeckReveals?.flatMap(entry => entry.cards.map(card => card.uid))).toEqual(['held-1', 'held-2']);
    const resolved = respondToPromptOption(JSON.parse(JSON.stringify(target.finalState)), option => option.id === 'to_hand', '将行动加入手牌', '0');
    expect(resolved.success, resolved.error).toBe(true);
    expect(resolved.finalState.core.players['0'].hand.map(card => card.uid)).toContain('unrevealed');
    expect(getPromptSourceId(getFirstPrompt(resolved.finalState))).toBe('huluwawa_er_wa_reorder');
});

it('二娃展示牌库后额外打出的行动先接受反制，原牌不会重复', () => {
    const state = makeMatchState(makeState({ players: {
        '0': makePlayer('0', { deck: [makeCard('action', 'huluwawa_pop', 'action', '0'), makeCard('rest', 'wizard_neophyte', 'minion', '0')] }),
        '1': makePlayer('1', { hand: [makeCard('counter', 'geeks_force_of_wil', 'action', '1')] }),
    }, bases: [makeBase('base_stadium', [makeMinion('erwa', 'huluwawa_er_wa', '0', 4)])] }));
    const talent = runCommand(state, { type: SU_COMMANDS.USE_TALENT, playerId: '0', payload: { minionUid: 'erwa', baseIndex: 0 } });
    expect(talent.success, talent.error).toBe(true);
    const chosen = respondToPromptOption(talent.finalState, option => option.value?.cardUid === 'action', '选择行动', '0');
    expect(chosen.success, chosen.error).toBe(true);
    expect(chosen.events.some(event => event.type === SU_EVENTS.CARDS_DRAWN && event.payload.cardUids.includes('action'))).toBe(false);
    expect(chosen.events.some(event => event.type === SU_EVENTS.ACTION_PLAYED && event.payload.cardUid === 'action' && event.payload.fromDeck)).toBe(true);
    expect(getPromptSourceId(getFirstPrompt(chosen.finalState))).toBe('smashup_action_counter_choose');
    expect(chosen.finalState.core.resolvingActions?.filter(entry => entry.card.uid === 'action')).toHaveLength(1);
    expect(chosen.finalState.core.players['0'].deck).toHaveLength(0);
    expect(chosen.finalState.core.heldDeckReveals?.flatMap(entry => entry.cards.map(card => card.uid))).toEqual(['rest']);
    const replayed = replayMatchStateEvents(SmashUpDomain, talent.finalState, chosen.events);
    expect(replayed.core.heldDeckReveals?.flatMap(entry => entry.cards.map(card => card.uid))).toEqual(['rest']);
    expect(replayed.core.resolvingActions?.filter(entry => entry.card.uid === 'action')).toHaveLength(1);
    expect(getPromptSourceId(getFirstPrompt(replayed))).toBe('smashup_action_counter_choose');
    const countered = respondToPromptOption(JSON.parse(JSON.stringify(chosen.finalState)), option => option.value?.cardUid === 'counter', '反制', '1');
    expect(countered.success, countered.error).toBe(true);
    const replayedCounter = replayMatchStateEvents(SmashUpDomain, replayed, countered.events);
    expect(getPromptSourceId(getFirstPrompt(replayedCounter))).toBe('huluwawa_er_wa_reorder');
    const afterCounter = respondToPromptOption(JSON.parse(JSON.stringify(countered.finalState)), option => option.value?.topUids?.includes('rest'), '放回其余牌', '0');
    expect(afterCounter.success, afterCounter.error).toBe(true);
    expect(afterCounter.finalState.core.players['0'].discard.filter(card => card.uid === 'action')).toHaveLength(1);
    expect(afterCounter.finalState.core.players['0'].deck.map(card => card.uid)).toEqual(['rest']);
    const replayedAfterCounter = replayMatchStateEvents(SmashUpDomain, replayedCounter, afterCounter.events);
    expect(replayedAfterCounter.core.players['0'].deck.map(card => card.uid)).toEqual(['rest']);
    expect(getFirstPrompt(replayedAfterCounter)).toBeFalsy();
    const allowed = respondToPromptOption(JSON.parse(JSON.stringify(chosen.finalState)), option => option.value?.pass, '让过', '1');
    expect(allowed.success, allowed.error).toBe(true);
    expect(allowed.finalState.core.players['0'].hand.map(card => card.uid)).not.toContain('rest');
    const afterAllowed = respondToPromptOption(JSON.parse(JSON.stringify(allowed.finalState)), option => option.value?.topUids?.includes('rest'), '放回其余牌', '0');
    expect(afterAllowed.success, afterAllowed.error).toBe(true);
    expect(afterAllowed.finalState.core.players['0'].deck.map(card => card.uid)).toEqual(['rest']);
    expect(afterAllowed.finalState.core.players['0'].discard.filter(card => card.uid === 'action')).toHaveLength(1);
});
