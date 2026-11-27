import { beforeAll, expect, it } from 'vitest';
import { replayMatchStateEvents } from '../../../../engine/pipeline';
import { initAllAbilities, resetAbilityInit } from '../../abilities';
import { SmashUpDomain } from '../../domain';
import { SU_COMMANDS } from '../../domain/types';
import { getFirstPrompt, getPromptSourceId, getSimpleChoicePrompt, makeBase, makeCard, makeMatchState, makePlayer, makeState, respondToPromptOption, respondToPromptOptions } from '../helpers';
import { runCommand } from '../testRunner';

beforeAll(() => { resetAbilityInit(); initAllAbilities(); });

it('是不是要跟着借来的行动先接受反制，之后才继续自身抽牌', () => {
    const state = makeMatchState(makeState({ players: {
        '0': makePlayer('0', { hand: [makeCard('follow', 'sheep_to_follow_or_not', 'action', '0')],
            deck: [makeCard('draw', 'wizard_neophyte', 'minion', '0'), makeCard('next', 'wizard_mystic_studies', 'action', '0')] }),
        '1': makePlayer('1', { discard: [makeCard('portal', 'wizard_portal', 'action', '1')],
            hand: [makeCard('counter', 'geeks_force_of_wil', 'action', '1')] }),
    }, bases: [makeBase('base_stadium')] }));
    const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'follow' } });
    expect(played.success, played.error).toBe(true);
    const passed = respondToPromptOption(played.finalState, option => option.value?.pass, '让过父行动', '1');
    expect(passed.success, passed.error).toBe(true);
    const owner = respondToPromptOption(passed.finalState, option => option.value?.playerId === '1', '选择弃牌堆', '0');
    expect(owner.success, owner.error).toBe(true);
    const child = respondToPromptOption(owner.finalState, option => option.value?.mode === 'play', '打出借牌', '0');
    expect(child.success, child.error).toBe(true);
    expect(getPromptSourceId(getFirstPrompt(child.finalState))).toBe('smashup_action_counter_choose');
    expect(child.finalState.core.players['0'].deck.map(card => card.uid)).toEqual(['draw', 'next']);
    expect(child.finalState.core.resolvingActions?.filter(item => item.card.uid === 'portal')).toHaveLength(1);
    const snapshot = JSON.parse(JSON.stringify(child.finalState));
    const countered = respondToPromptOption(snapshot, option => option.value?.cardUid === 'counter', '反制借牌', '1');
    expect(countered.success, countered.error).toBe(true);
    expect(countered.finalState.core.players['1'].discard.filter(card => card.uid === 'portal')).toHaveLength(1);
    expect(countered.finalState.core.players['0'].hand.map(card => card.uid)).toContain('draw');
    const replayed = replayMatchStateEvents(SmashUpDomain, snapshot, countered.events);
    expect(replayed.core.players['1'].discard.filter(card => card.uid === 'portal')).toHaveLength(1);
    expect(replayed.core.players['0'].hand.map(card => card.uid)).toContain('draw');
    const allowed = respondToPromptOption(JSON.parse(JSON.stringify(child.finalState)), option => option.value?.pass, '让过借牌', '1');
    expect(allowed.success, allowed.error).toBe(true);
    const portalPrompt = getSimpleChoicePrompt(allowed.finalState, 'wizard_portal_pick');
    expect(allowed.finalState.core.players['0'].deck.map(card => card.uid)).toEqual(['draw', 'next']);
    const drawOption = portalPrompt.options.find(option => option.value?.cardUid === 'draw');
    expect(drawOption).toBeDefined();
    const picked = respondToPromptOptions(allowed.finalState, [drawOption!.id], '0');
    expect(picked.success, picked.error).toBe(true);
    expect(picked.finalState.core.players['0'].hand.map(card => card.uid)).toEqual(['draw', 'next']);
    expect(picked.finalState.core.players['1'].discard.filter(card => card.uid === 'portal')).toHaveLength(1);
});
