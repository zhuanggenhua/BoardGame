import { describe, expect, it } from 'vitest';
import { executePipeline } from '../../../engine/pipeline';
import { resolveNextLocalAiAction } from '../../../engine/ai';
import { buildDiceThroneAiLegalActions } from '../ai';
import { DiceThroneDomain } from '../domain';
import { engineConfig } from '../game';
import { createInitializedState, createQueuedRandom, getCardById, testSystems } from './test-utils';

describe('奖励骰与出牌响应并存', () => {
    it('先等待当前响应者，再由骰主继续完成奖励骰', async () => {
        const ids = ['0', '1', '2'];
        const random = createQueuedRandom([2, 2, 2]);
        let state = createInitializedState(ids, random);
        state.sys.phase = 'main1';
        state.core.activePlayerId = '1';
        state.core.players['1'].hand = [getCardById('card-energetic')];
        state.core.players['1'].resources.cp = 10;
        state.core.players['0'].hand = [getCardById('card-boss-generous')];
        state.core.players['0'].resources.cp = 10;
        state.core.players['2'].hand = [];
        const dispatch = (type: string, playerId: string, payload: Record<string, unknown> = {}) => {
            const result = executePipeline({ domain: DiceThroneDomain, systems: testSystems }, state, { type, playerId, payload, timestamp: 1 } as never, random, ids);
            expect(result.success, `${type}: ${JSON.stringify(result.error)}`).toBe(true);
            state = result.state;
        };
        dispatch('PLAY_CARD', '1', { cardId: 'card-energetic' });
        const selection = buildDiceThroneAiLegalActions({ playerId: '1', state }).find(action => action.commands.length > 0);
        expect(selection).toBeDefined();
        for (const command of selection!.commands) dispatch(command.type, '1', command.payload as Record<string, unknown>);
        expect(state.sys.interaction?.current?.kind).toBe('dt:bonus-dice');
        expect(state.sys.responseWindow?.current?.responderQueue[state.sys.responseWindow.current.currentResponderIndex]).toBe('0');
        expect(buildDiceThroneAiLegalActions({ playerId: '1', state })).toEqual([]);
        expect(buildDiceThroneAiLegalActions({ playerId: '0', state }).some(action => action.commands.some(command => command.type === 'RESPONSE_PASS'))).toBe(true);
        const waitForHuman = await resolveNextLocalAiAction({ engineConfig, state, matchId: 'bonus-response-human', seatControllers: { '1': { type: 'local-ai' } } });
        expect(waitForHuman).toBeNull();
        const aiResponder = await resolveNextLocalAiAction({ engineConfig, state, matchId: 'bonus-response-ai', seatControllers: { '0': { type: 'local-ai' }, '1': { type: 'local-ai' } } });
        expect(aiResponder?.playerId).toBe('0');
        expect(aiResponder?.action.commands.length).toBeGreaterThan(0);
        dispatch('RESPONSE_PASS', '0');
        const action = buildDiceThroneAiLegalActions({ playerId: '1', state }).find(candidate => candidate.commands.some(command => command.type === 'CONFIRM_ROLL'));
        expect(action).toBeDefined();
        for (const command of action!.commands) dispatch(command.type, '1', command.payload as Record<string, unknown>);
        expect(state.core.pendingBonusDiceSettlement).toBeUndefined();
        expect(state.sys.interaction?.current).toBeUndefined();
    });
});
