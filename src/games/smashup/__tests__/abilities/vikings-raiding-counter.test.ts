import { beforeAll, expect, it } from 'vitest';
import { replayMatchStateEvents } from '../../../../engine/pipeline';
import { initAllAbilities, resetAbilityInit } from '../../abilities';
import { SmashUpDomain } from '../../domain';
import { SU_COMMANDS } from '../../domain/types';
import { getFirstPrompt, getPromptSourceId, makeBase, makeCard, makeMatchState, makePlayer, makeState, respondToPromptOption } from '../helpers';
import { runCommand } from '../testRunner';

beforeAll(() => { resetAbilityInit(); initAllAbilities(); });

it('突袭队从对手牌库打出的持续行动，反制前仍持有唯一原牌且未附着', () => {
    const state = makeMatchState(makeState({ players: {
        '0': makePlayer('0', { hand: [makeCard('raid', 'vikings_raiding_party', 'action', '0')] }),
        '1': makePlayer('1', { hand: [makeCard('counter', 'geeks_force_of_wil', 'action', '1')], deck: [
            makeCard('preserve', 'dino_wildlife_preserve', 'action', '1'), makeCard('rest', 'wizard_neophyte', 'minion', '1')] }),
    }, bases: [makeBase('base_a')] }));
    const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'raid' } });
    expect(played.success, played.error).toBe(true);
    const passed = respondToPromptOption(played.finalState, option => option.value?.pass, '让过突袭队', '1');
    const player = respondToPromptOption(passed.finalState, option => option.value?.targetPlayerId === '1', '选择对手', '0');
    const card = respondToPromptOption(player.finalState, option => option.value?.cardUid === 'preserve', '选择持续行动', '0');
    const selected = respondToPromptOption(card.finalState, option => option.value?.baseIndex === 0, '选择基地', '0');
    expect(selected.success, selected.error).toBe(true);
    expect(getPromptSourceId(getFirstPrompt(selected.finalState))).toBe('smashup_action_counter_choose');
    expect(selected.finalState.core.bases[0].ongoingActions.some(action => action.uid === 'preserve')).toBe(false);
    expect(selected.finalState.core.resolvingActions?.filter(entry => entry.card.uid === 'preserve')).toHaveLength(1);
    const snapshot = JSON.parse(JSON.stringify(selected.finalState));
    const countered = respondToPromptOption(snapshot, option => option.value?.cardUid === 'counter', '反制被借用的行动', '1');
    expect(countered.success, countered.error).toBe(true);
    expect(countered.finalState.core.players['1'].discard.filter(card => card.uid === 'preserve')).toHaveLength(1);
    expect(countered.finalState.core.resolvingActions?.some(entry => entry.card.uid === 'preserve') ?? false).toBe(false);
    const replayed = replayMatchStateEvents(SmashUpDomain, snapshot, countered.events);
    expect(replayed.core.players['1'].discard.filter(card => card.uid === 'preserve')).toHaveLength(1);
    const allowed = respondToPromptOption(JSON.parse(JSON.stringify(selected.finalState)), option => option.value?.pass, '让过被借用的行动', '1');
    expect(allowed.success, allowed.error).toBe(true);
    expect(allowed.finalState.core.bases[0].ongoingActions.filter(action => action.uid === 'preserve')).toEqual([
        expect.objectContaining({ uid: 'preserve', ownerId: '1' }),
    ]);
    expect(allowed.finalState.core.resolvingActions?.some(entry => entry.card.uid === 'preserve') ?? false).toBe(false);
});
