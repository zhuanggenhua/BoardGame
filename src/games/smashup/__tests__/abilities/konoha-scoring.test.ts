import { beforeEach, describe, expect, it } from 'vitest';
import { initAllAbilities, resetAbilityInit } from '../../abilities';
import { SU_COMMANDS, SU_EVENTS } from '../../domain/types';
import { createScoringBaseRef, createScoringSession, setScoringSession } from '../../domain/scoringSession';
import { startSmashUpReactionSession } from '../../domain/reactionSession';
import { isCardActionLike, isCardMinionLike } from '../../domain/utils';
import { runCommand } from '../testRunner';
import { getOptionalSimpleChoicePrompt, getSimpleChoicePrompt, makeBase, makeCard, makeMatchState, makeMinion, makePlayer, makeState, respondToPromptOption, scoreBaseViaFlow } from '../helpers';

const random = { random: () => 0, d: () => 1, range: (min: number) => min, shuffle: <T>(items: T[]) => [...items] };
const VALLEY = 'base_diy_konoha_final_valley';

describe('Konoha scoring windows', () => {
    beforeEach(() => { resetAbilityInit(); initAllAbilities(); });

    it('Substitution is playable by the current scoring responder without spending their normal action', () => {
        const core = makeState({ bases: [
            makeBase(VALLEY, [makeMinion('large', 'diy_konoha_sasuke', '1', 15), makeMinion('opponent', 'diy_konoha_naruto', '0', 5)]),
            makeBase(VALLEY, [makeMinion('small', 'diy_konoha_naruto', '1', 2)]),
        ], players: { '0': makePlayer('0'), '1': makePlayer('1', {
            hand: [makeCard('swap', 'diy_konoha_substitution', 'action', '1')], actionsPlayed: 1,
        }) }, scoringEligibleBaseIndices: [0] });
        const match = makeMatchState(core);
        match.sys.phase = 'scoreBases';
        const baseRef = createScoringBaseRef(core, 0)!;
        const scoring = setScoringSession(match, { ...createScoringSession(core, [0]), currentBaseRef: baseRef, currentStep: 'awaiting-response-window' });
        const window = startSmashUpReactionSession(scoring, {
            frameId: 'konoha-before-scoring', frameKind: 'score-before', phase: 'optional',
            activePlayerId: '1', currentPlayerId: '0', consecutivePasses: 0, sourceBaseIndex: 0, responseWindowType: 'meFirst',
        });
        const played = runCommand(window, { type: SU_COMMANDS.PLAY_ACTION, playerId: '1', payload: { cardUid: 'swap' } }, random);
        expect(played.success, played.error).toBe(true);
        expect(played.finalState.core.players['1'].actionsPlayed).toBe(1);
        const first = respondToPromptOption(played.finalState, o => o.value?.minionUid === 'large', 'large', '1', random);
        expect(first.success, first.error).toBe(true);
        const second = respondToPromptOption(first.finalState, o => o.value?.minionUid === 'small', 'small', '1', random);
        expect(second.success, second.error).toBe(true);
        expect(second.finalState.core.bases[0].minions.map(m => m.uid).sort()).toEqual(['opponent', 'small']);
        expect(second.finalState.core.bases[1].minions.map(m => m.uid)).toEqual(['large']);
        // Completion can advance the turn and reset action counts; check payment
        // above while the scoring response is still suspended for target selection.
        expect(second.finalState.core.players['1'].hand.some(c => c.uid === 'swap')).toBe(false);
    });

    it('终末谷回手和清场都保留混合牌的两种打出方式', () => {
        const core = makeState({ players: {
            '0': makePlayer('0', { deck: ['a', 'b', 'c'].map(uid => makeCard(uid, 'diy_konoha_naruto', 'minion', '0')) }),
            '1': makePlayer('1'),
        }, bases: [makeBase(VALLEY, [
            makeMinion('winner', 'gi_gerald_mowat', '0', 21, { attachedActions: [
                { uid: 'attached', defId: 'diy_konoha_ninken', ownerId: '0' },
            ] }),
            makeMinion('loser', 'diy_konoha_ninken', '1', 3),
        ])] });
        const scored = scoreBaseViaFlow(core, 0, ['base_diy_konoha_village'], '0', 100, random).matchState!;
        const returned = respondToPromptOption(scored, o => o.value?.minionUid === 'loser', '八忍犬回手', '1', random);
        expect(returned.success, returned.error).toBe(true);
        const players = returned.finalState.core.players;
        const cards = [
            players['1'].hand.find(c => c.uid === 'loser'),
            players['0'].discard.find(c => c.uid === 'winner'),
            players['0'].discard.find(c => c.uid === 'attached'),
        ];
        expect(cards.map(c => c?.type)).toEqual(['fusion', 'fusion', 'fusion']);
        for (const card of cards) {
            expect(isCardMinionLike(card!)).toBe(true);
            expect(isCardActionLike(card!)).toBe(true);
        }
        expect(players['1'].discard.some(c => c.uid === 'loser')).toBe(false);
    });

    it('Final Valley permits a losing player to skip returning a minion', () => {
        const core = makeState({ bases: [makeBase(VALLEY, [
            makeMinion('winner', 'diy_konoha_naruto', '0', 15), makeMinion('loser', 'diy_konoha_sasuke', '1', 5),
        ])] });
        const scored = scoreBaseViaFlow(core, 0, ['base_diy_konoha_village'], '0', 100, random).matchState!;
        expect(getSimpleChoicePrompt(scored, VALLEY)).toBeTruthy();
        const skipped = respondToPromptOption(scored, o => o.value?.skip === true, 'skip', '1', random);
        expect(skipped.success, skipped.error).toBe(true);
        // The next turn may draw the scored minions back from reshuffled discard.
        // Only a return event sourced from this base would violate the skip.
        expect(skipped.events.some(e => e.type === SU_EVENTS.MINION_RETURNED && e.payload.reason === VALLEY)).toBe(false);
        expect(getOptionalSimpleChoicePrompt(skipped.finalState, VALLEY)).toBeFalsy();
    });

    it('Final Valley excludes both players tied for first place', () => {
        const core = makeState({ bases: [makeBase(VALLEY, [
            makeMinion('first', 'diy_konoha_naruto', '0', 10), makeMinion('second', 'diy_konoha_sasuke', '1', 10),
        ])] });
        const scored = scoreBaseViaFlow(core, 0, ['base_diy_konoha_village'], '0', 100, random).matchState!;
        expect(getOptionalSimpleChoicePrompt(scored, VALLEY)).toBeFalsy();
        expect(scored.core.players['0'].vp).toBe(3);
        expect(scored.core.players['1'].vp).toBe(3);
    });
});
