import { beforeAll, expect, it } from 'vitest';
import { replayMatchStateEvents } from '../../../../engine/pipeline';
import { initAllAbilities, resetAbilityInit } from '../../abilities';
import { SmashUpDomain } from '../../domain';
import { SU_COMMANDS } from '../../domain/types';
import { getFirstPrompt, getPromptSourceId, makeBase, makeCard, makeMatchState, makePlayer, makeState, respondToPromptOption } from '../helpers';
import { runCommand } from '../testRunner';

beforeAll(() => { resetAbilityInit(); initAllAbilities(); });

it('你好多莉复制对手行动前可被反制，借用的能力不会提前生效', () => {
    const state = makeMatchState(makeState({ players: {
        '0': makePlayer('0', { hand: [makeCard('square', 'all_stars_square_deal', 'action', '0'),
            makeCard('counter', 'geeks_force_of_wil', 'action', '0')] }),
        '1': makePlayer('1', { hand: [makeCard('dolly', 'sheep_hello_dolly', 'action', '1')],
            deck: [makeCard('draw', 'wizard_neophyte', 'minion', '1')] }),
    }, bases: [makeBase('base_stadium')] }));
    const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'square' } });
    expect(played.success, played.error).toBe(true);
    const copied = respondToPromptOption(played.finalState, option => {
        const id = option.value?.triggerId;
        return !!id && played.finalState.core.triggerQueue?.some(trigger => trigger.id === id && trigger.sourceDefId === 'sheep_hello_dolly');
    }, '打出多莉', '1');
    expect(copied.success, copied.error).toBe(true);
    expect(getPromptSourceId(getFirstPrompt(copied.finalState))).toBe('smashup_action_counter_choose');
    expect(copied.finalState.core.players['1'].deck.map(card => card.uid)).toEqual(['draw']);
    expect(copied.finalState.core.resolvingActions?.filter(entry => entry.card.uid === 'dolly')).toHaveLength(1);
    const snapshot = JSON.parse(JSON.stringify(copied.finalState));
    const countered = respondToPromptOption(snapshot, option => option.value?.cardUid === 'counter', '反制多莉', '0');
    expect(countered.success, countered.error).toBe(true);
    expect(countered.finalState.core.players['1'].discard.filter(card => card.uid === 'dolly')).toHaveLength(1);
    expect(countered.finalState.core.players['1'].deck.map(card => card.uid)).toEqual(['draw']);
    expect(replayMatchStateEvents(SmashUpDomain, snapshot, countered.events).core.players['1'].discard.filter(card => card.uid === 'dolly')).toHaveLength(1);
    const allowed = respondToPromptOption(JSON.parse(JSON.stringify(copied.finalState)), option => option.value?.pass, '让过多莉', '0');
    expect(allowed.success, allowed.error).toBe(true);
    expect(allowed.finalState.core.players['1'].hand.map(card => card.uid)).toEqual(['draw']);
    expect(allowed.finalState.core.players['1'].discard.filter(card => card.uid === 'dolly')).toHaveLength(1);
});
