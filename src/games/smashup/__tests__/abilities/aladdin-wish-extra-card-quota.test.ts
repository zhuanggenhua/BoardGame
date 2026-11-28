import { beforeAll, describe, expect, it } from 'vitest';
import { initAllAbilities } from '../../abilities';
import { SU_COMMANDS } from '../../domain/types';
import {
    makeBase,
    makeCard,
    makeMatchState,
    makeMinion,
    makePlayer,
    makeState,
    respondToPromptOption,
} from '../helpers';
import { defaultTestRandom, runCommand } from '../testRunner';

beforeAll(() => {
    initAllAbilities();
});

function makeCore(hand: ReturnType<typeof makeCard>[]) {
    return makeState({
        players: {
            '0': makePlayer('0', { hand }),
            '1': makePlayer('1'),
        },
        bases: [makeBase('test_base', [makeMinion('genie-in-play', 'aladdin_genie', '0', 3)])],
    });
}

function chooseWishExtraCards(hand: ReturnType<typeof makeCard>[]) {
    const playedWish = runCommand(makeMatchState(makeCore(hand)), {
        type: SU_COMMANDS.PLAY_ACTION,
        playerId: '0',
        payload: { cardUid: 'wish-1' },
    }, defaultTestRandom);
    expect(playedWish.success, playedWish.error).toBe(true);

    const selected = respondToPromptOption(
        playedWish.finalState,
        option => option.value?.mode === 'extraCards',
        'Wish extra-card effect',
        '0',
        defaultTestRandom,
    );
    expect(selected.success, selected.error).toBe(true);
    expect(selected.finalState.core.players['0'].removedFromGame?.map(card => card.uid)).toContain('wish-1');
    return selected.finalState;
}

describe('Aladdin Wish flexible extra-card quota', () => {
    it('借用的许愿移出到拥有者区域，并消费结算中的原牌', () => {
        const played = runCommand(makeMatchState(makeCore([makeCard('wish-1', 'aladdin_wish', 'action', '1')])), {
            type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'wish-1' },
        }, defaultTestRandom);
        const selected = respondToPromptOption(played.finalState, option => option.value?.mode === 'extraCards', '许愿额外出牌', '0', defaultTestRandom);
        expect(selected.finalState.core.players['1'].removedFromGame?.map(card => card.uid)).toContain('wish-1');
        expect(selected.finalState.core.players['0'].removedFromGame?.map(card => card.uid) ?? []).not.toContain('wish-1');
        expect(selected.finalState.core.resolvingActions?.map(entry => entry.card.uid) ?? []).not.toContain('wish-1');
    });

    it('allows two extra actions, rejects a second Wish and then rejects a third extra action', () => {
        let state = chooseWishExtraCards([
            makeCard('wish-1', 'aladdin_wish', 'action', '0'),
            makeCard('wish-2', 'aladdin_wish', 'action', '0'),
            makeCard('friend-1', 'aladdin_a_friend_like_me', 'action', '0'),
            makeCard('friend-2', 'aladdin_a_friend_like_me', 'action', '0'),
            makeCard('cave-1', 'aladdin_cave_of_wonders', 'action', '0'),
        ]);

        const secondWish = runCommand(state, {
            type: SU_COMMANDS.PLAY_ACTION,
            playerId: '0',
            payload: { cardUid: 'wish-2' },
        }, defaultTestRandom);
        expect(secondWish.success).toBe(false);
        expect(secondWish.finalState.core.players['0'].hand.map(card => card.uid)).toContain('wish-2');

        for (const cardUid of ['friend-1', 'friend-2']) {
            const result = runCommand(state, {
                type: SU_COMMANDS.PLAY_ACTION,
                playerId: '0',
                payload: { cardUid },
            }, defaultTestRandom);
            expect(result.success, result.error).toBe(true);
            state = result.finalState;
        }

        const thirdAction = runCommand(state, {
            type: SU_COMMANDS.PLAY_ACTION,
            playerId: '0',
            payload: { cardUid: 'cave-1' },
        }, defaultTestRandom);
        expect(thirdAction.success).toBe(false);
        expect(state.core.players['0'].actionsPlayed).toBe(3);
        expect(state.core.players['0'].actionLimit).toBe(3);
    });

    it('allows two extra minions and rejects a fourth minion after the normal play plus both extras', () => {
        let state = chooseWishExtraCards([
            makeCard('wish-1', 'aladdin_wish', 'action', '0'),
            makeCard('minion-1', 'aladdin_carpet', 'minion', '0'),
            makeCard('minion-2', 'aladdin_palace_guard', 'minion', '0'),
            makeCard('minion-3', 'aladdin_rajah', 'minion', '0'),
            makeCard('minion-4', 'aladdin_abu', 'minion', '0'),
        ]);

        for (const cardUid of ['minion-1', 'minion-2', 'minion-3']) {
            const result = runCommand(state, {
                type: SU_COMMANDS.PLAY_MINION,
                playerId: '0',
                payload: { cardUid, baseIndex: 0 },
            }, defaultTestRandom);
            expect(result.success, result.error).toBe(true);
            state = result.finalState;
        }

        const fourthMinion = runCommand(state, {
            type: SU_COMMANDS.PLAY_MINION,
            playerId: '0',
            payload: { cardUid: 'minion-4', baseIndex: 0 },
        }, defaultTestRandom);
        expect(fourthMinion.success).toBe(false);
        expect(state.core.players['0'].minionsPlayed).toBe(3);
        expect(state.core.players['0'].minionLimit).toBe(3);
        expect(state.core.players['0'].hand.map(card => card.uid)).toContain('minion-4');
    });

    it('shares the same two-card quota across a minion and an action', () => {
        let state = chooseWishExtraCards([
            makeCard('wish-1', 'aladdin_wish', 'action', '0'),
            makeCard('minion-1', 'aladdin_carpet', 'minion', '0'),
            makeCard('minion-2', 'aladdin_palace_guard', 'minion', '0'),
            makeCard('action-1', 'aladdin_cave_of_wonders', 'action', '0'),
            makeCard('action-2', 'aladdin_a_friend_like_me', 'action', '0'),
        ]);

        const minion = runCommand(state, {
            type: SU_COMMANDS.PLAY_MINION,
            playerId: '0',
            payload: { cardUid: 'minion-1', baseIndex: 0 },
        }, defaultTestRandom);
        expect(minion.success, minion.error).toBe(true);
        state = minion.finalState;

        const extraMinion = runCommand(state, {
            type: SU_COMMANDS.PLAY_MINION,
            playerId: '0',
            payload: { cardUid: 'minion-2', baseIndex: 0 },
        }, defaultTestRandom);
        expect(extraMinion.success, extraMinion.error).toBe(true);
        state = extraMinion.finalState;

        const action = runCommand(state, {
            type: SU_COMMANDS.PLAY_ACTION,
            playerId: '0',
            payload: { cardUid: 'action-1' },
        }, defaultTestRandom);
        expect(action.success, action.error).toBe(true);
        state = action.finalState;

        const secondExtraAction = runCommand(state, {
            type: SU_COMMANDS.PLAY_ACTION,
            playerId: '0',
            payload: { cardUid: 'action-2' },
        }, defaultTestRandom);
        expect(secondExtraAction.success).toBe(false);
        expect(state.core.players['0'].flexibleExtraCardQuotas).toBeUndefined();
    });

    it('resolves Wish power and draw options from its original three effects', () => {
        const powerCore = makeState({
            players: {
                '0': makePlayer('0', { hand: [makeCard('wish-power', 'aladdin_wish', 'action', '0')] }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('test_base', [
                makeMinion('genie', 'aladdin_genie', '0', 3),
                makeMinion('target', 'aladdin_abu', '0', 3),
            ])],
        });
        const powerWish = runCommand(makeMatchState(powerCore), {
            type: SU_COMMANDS.PLAY_ACTION,
            playerId: '0',
            payload: { cardUid: 'wish-power' },
        }, defaultTestRandom);
        expect(powerWish.success, powerWish.error).toBe(true);
        const powerChoice = respondToPromptOption(
            powerWish.finalState,
            option => option.value?.mode === 'power',
            'Wish selects +5 power',
            '0',
            defaultTestRandom,
        );
        const chooseTarget = respondToPromptOption(
            powerChoice.finalState,
            option => option.value?.minionUid === 'target',
            'Wish selects a character for +5 power',
            '0',
            defaultTestRandom,
        );
        expect(chooseTarget.finalState.core.bases[0].minions.find(minion => minion.uid === 'target')?.tempPowerModifier).toBe(5);
        expect(chooseTarget.finalState.core.players['0'].removedFromGame?.map(card => card.uid)).toContain('wish-power');

        const drawCore = makeState({
            players: {
                '0': makePlayer('0', {
                    hand: [makeCard('wish-draw', 'aladdin_wish', 'action', '0')],
                    deck: [
                        makeCard('draw-1', 'aladdin_abu', 'minion', '0'),
                        makeCard('draw-2', 'aladdin_genie', 'minion', '0'),
                        makeCard('draw-3', 'aladdin_cave_of_wonders', 'action', '0'),
                        makeCard('draw-4', 'aladdin_jafar', 'action', '0'),
                        makeCard('draw-5', 'aladdin_carpet', 'minion', '0'),
                    ],
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('test_base', [makeMinion('genie', 'aladdin_genie', '0', 3)])],
        });
        const drawWish = runCommand(makeMatchState(drawCore), {
            type: SU_COMMANDS.PLAY_ACTION,
            playerId: '0',
            payload: { cardUid: 'wish-draw' },
        }, defaultTestRandom);
        expect(drawWish.success, drawWish.error).toBe(true);
        const drawChoice = respondToPromptOption(
            drawWish.finalState,
            option => option.value?.mode === 'draw',
            'Wish selects draw four cards',
            '0',
            defaultTestRandom,
        );
        expect(drawChoice.finalState.core.players['0'].hand.map(card => card.uid)).toEqual(['draw-1', 'draw-2', 'draw-3', 'draw-4']);
        expect(drawChoice.finalState.core.players['0'].deck.map(card => card.uid)).toEqual(['draw-5']);
        expect(drawChoice.finalState.core.players['0'].removedFromGame?.map(card => card.uid)).toContain('wish-draw');
    });
});
