import { describe, expect, it } from 'vitest';
import { executePipeline } from '../../../engine/pipeline';
import { DiceThroneDomain } from '../domain';
import { buildDiceThroneAiLegalActions } from '../ai';
import { createInitializedState, createQueuedRandom, getCardById, testSystems } from './test-utils';

describe('组队局中修改队友骰子', () => {
    it.each(['card-surprise', 'card-unexpected'])(
        '队友打出 %s 后，AI 可完成改骰且交互关闭', (cardId) => {
            const playerIds = ['0', '1', '2', '3'];
            const random = createQueuedRandom([1, 6, 1, 3, 2]);
            let state = createInitializedState(playerIds, random);
            state.sys.phase = 'offensiveRoll';
            state.core.activePlayerId = '0';
            state.core.players['2'].hand = [getCardById(cardId)];
            state.core.players['2'].resources.cp = 10;
            const dispatch = (type: string, playerId: string, payload: Record<string, unknown> = {}) => {
                const result = executePipeline({ domain: DiceThroneDomain, systems: testSystems }, state, { type, playerId, payload, timestamp: 1 } as never, random, playerIds);
                expect(result.success, `${type}: ${JSON.stringify(result.error)}`).toBe(true);
                state = result.state;
            };
            dispatch('ROLL_DICE', '0');
            state.core.players['2'].hand = [getCardById('card-play-six')];
            expect(DiceThroneDomain.validate(state, {
                type: 'PLAY_CARD', playerId: '2', payload: { cardId: 'card-play-six' }, timestamp: 1,
            }).valid).toBe(false);
            state.core.players['2'].hand = [getCardById(cardId)];
            dispatch('PLAY_CARD', '2', { cardId });
            const actions = buildDiceThroneAiLegalActions({ playerId: '2', state });
            const action = actions.find(candidate => candidate.kind === 'interaction-multistep');
            expect(action).toBeDefined();
            const before = state.core.dice.map(die => die.value);
            for (const command of action!.commands) dispatch(command.type, '2', command.payload as Record<string, unknown>);
            expect(state.sys.interaction?.current).toBeUndefined();
            expect(state.core.dice.map(die => die.value)).not.toEqual(before);
        },
    );
});
