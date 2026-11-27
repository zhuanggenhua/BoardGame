import { beforeAll, expect, it } from 'vitest';
import { replayMatchStateEvents } from '../../../../engine/pipeline';
import { initAllAbilities, resetAbilityInit } from '../../abilities';
import { SmashUpDomain } from '../../domain';
import { SU_COMMANDS } from '../../domain/types';
import { getFirstPrompt, getPromptSourceId, makeBase, makeCard, makeMatchState, makePlayer, makeState, respondToPromptOption, respondToPromptOptions } from '../helpers';
import { runCommand } from '../testRunner';

beforeAll(() => { resetAbilityInit(); initAllAbilities(); });

it('奶油泡芙美人额外打出的弃牌可被反制，并在结算后唯一置底', () => {
    const state = makeMatchState(makeState({ players: {
        '0': makePlayer('0', { hand: [makeCard('cost', 'ghost_ghost', 'minion', '0')],
            discard: [makeCard('portal', 'wizard_portal', 'action', '0')],
            deck: [makeCard('draw', 'wizard_neophyte', 'minion', '0')] }),
        '1': makePlayer('1', { hand: [makeCard('counter', 'geeks_force_of_wil', 'action', '1')] }),
    }, bases: [makeBase('base_stadium')], titans: [{ uid: 'titan', defId: 'ghosts_creampuff_man', faction: 'ghosts',
        ownerId: '0', controllerId: '0', location: { zone: 'base', baseIndex: 0, enteredAt: 1 }, powerCounters: 0, talentUsed: false }] }));
    const activated = runCommand(state, { type: SU_COMMANDS.USE_TALENT, playerId: '0', payload: { titanUid: 'titan', baseIndex: 0 } });
    expect(activated.success, activated.error).toBe(true);
    const cost = respondToPromptOption(activated.finalState, option => option.value?.cardUid === 'cost', '弃牌支付', '0');
    expect(cost.success, cost.error).toBe(true);
    const played = respondToPromptOption(cost.finalState, option => option.value?.cardUid === 'portal', '打出传送门', '0');
    expect(played.success, played.error).toBe(true);
    expect(getPromptSourceId(getFirstPrompt(played.finalState))).toBe('smashup_action_counter_choose');
    expect(played.finalState.core.resolvingActions?.find(entry => entry.card.uid === 'portal')?.finalDestination).toBe('deckBottom');
    expect(played.finalState.core.players['0'].discard.some(card => card.uid === 'portal')).toBe(false);
    const snapshot = JSON.parse(JSON.stringify(played.finalState));
    const countered = respondToPromptOption(snapshot, option => option.value?.cardUid === 'counter', '反制传送门', '1');
    expect(countered.success, countered.error).toBe(true);
    expect(countered.finalState.core.players['0'].deck.filter(card => card.uid === 'portal')).toHaveLength(1);
    expect(replayMatchStateEvents(SmashUpDomain, snapshot, countered.events).core.players['0'].deck.filter(card => card.uid === 'portal')).toHaveLength(1);
    const allowed = respondToPromptOption(JSON.parse(JSON.stringify(played.finalState)), option => option.value?.pass, '让过传送门', '1');
    expect(allowed.success, allowed.error).toBe(true);
    expect(getPromptSourceId(getFirstPrompt(allowed.finalState))).toBe('wizard_portal_pick');
    expect(allowed.finalState.core.players['0'].deck.some(card => card.uid === 'portal')).toBe(false);
    const finished = respondToPromptOptions(allowed.finalState, [], '0');
    expect(finished.success, finished.error).toBe(true);
    expect(finished.finalState.core.players['0'].deck.at(-1)?.uid).toBe('portal');
});
