import { beforeAll, describe, expect, it } from 'vitest';
import { replayMatchStateEvents } from '../../../../engine/pipeline';
import { initAllAbilities, resetAbilityInit } from '../../abilities';
import { SmashUpDomain } from '../../domain';
import { clearRegistry } from '../../domain/abilityRegistry';
import { clearBaseAbilityRegistry } from '../../domain/baseAbilities';
import { clearInteractionHandlers } from '../../domain/abilityInteractionHandlers';
import { clearOngoingEffectRegistry } from '../../domain/ongoingEffects';
import { MADNESS_CARD_DEF_ID, SU_COMMANDS } from '../../domain/types';
import { expectNoPrompt, getFirstPrompt, getPromptSourceId, makeBase, makeCard, makeMatchState, makePlayer, makeState, respondToPromptOption } from '../helpers';
import { runCommand } from '../testRunner';

beforeAll(() => {
    clearRegistry(); clearBaseAbilityRegistry(); clearOngoingEffectRegistry(); clearInteractionHandlers();
    resetAbilityInit(); initAllAbilities();
});

describe('图书管理员 POD 的额外疯狂行动', () => {
    it.each([true, false])('对手在疯狂行动正文前获得反制机会，使用反制=%s', (counter) => {
        const state = makeMatchState(makeState({ players: {
            '0': makePlayer('0', { hand: [makeCard('librarian', 'miskatonic_librarian_pod', 'minion', '0'),
                makeCard('madness', MADNESS_CARD_DEF_ID, 'action', '0')], deck: [
                makeCard('draw-1', 'wizard_neophyte', 'minion', '0'), makeCard('draw-2', 'wizard_neophyte', 'minion', '0')] }),
            '1': makePlayer('1', { hand: [makeCard('will', 'geeks_force_of_wil', 'action', '1')] }),
        }, bases: [makeBase('base_a')] }));
        const played = runCommand(state, { type: SU_COMMANDS.PLAY_MINION, playerId: '0', payload: { cardUid: 'librarian', baseIndex: 0 } });
        expect(played.success, played.error).toBe(true);
        const talent = runCommand(played.finalState, { type: SU_COMMANDS.USE_TALENT, playerId: '0', payload: { minionUid: 'librarian', baseIndex: 0 } });
        expect(talent.success, talent.error).toBe(true);
        const mode = respondToPromptOption(talent.finalState, option => option.value?.mode === 'extra', '选择额外行动');
        const action = respondToPromptOption(mode.finalState, option => option.value?.cardUid === 'madness', '选择疯狂行动');
        expect(action.success, action.error).toBe(true);
        expect(getPromptSourceId(getFirstPrompt(action.finalState))).toBe('smashup_action_counter_choose');
        expect(action.finalState.core.players['0'].hand.map(card => card.uid)).not.toContain('draw-1');
        expect(action.finalState.core.resolvingActions?.map(entry => entry.card.uid)).toContain('madness');
        const snapshot = JSON.parse(JSON.stringify(action.finalState));
        const response = respondToPromptOption(snapshot, option => counter ? option.value?.cardUid === 'will' : option.value?.pass, '反制或让过', '1');
        expect(response.success, response.error).toBe(true);
        if (counter) {
            expect(response.finalState.core.players['0'].hand.map(card => card.uid)).not.toContain('draw-1');
            expect(response.finalState.core.players['0'].discard.filter(card => card.uid === 'madness')).toHaveLength(1);
            expectNoPrompt(response.finalState);
            const replayed = replayMatchStateEvents(SmashUpDomain, snapshot, response.events);
            expect(replayed.core.players['0'].discard.filter(card => card.uid === 'madness')).toHaveLength(1);
        } else {
            expect(getPromptSourceId(getFirstPrompt(response.finalState))).toBe('special_madness');
            const resolved = respondToPromptOption(JSON.parse(JSON.stringify(response.finalState)), option => option.value?.action === 'draw', '抽两张牌', '0');
            expect(resolved.success, resolved.error).toBe(true);
            expect(resolved.finalState.core.players['0'].hand.map(card => card.uid)).toEqual(['draw-1', 'draw-2']);
            expect(resolved.finalState.core.players['0'].discard.filter(card => card.uid === 'madness')).toHaveLength(1);
            expectNoPrompt(resolved.finalState);
        }
    });
});
