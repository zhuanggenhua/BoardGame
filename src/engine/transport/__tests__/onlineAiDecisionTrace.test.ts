import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../ai', () => ({
    getGameAiRuntime: vi.fn(),
    resolveOnlineAiDecisionView: vi.fn(),
    resolveNextAiDispatch: vi.fn(),
}));

import { resolveNextAiDispatch } from '../../ai';
import { tryExecuteOnlineAiImmediateAction } from '../onlineAiExecutor';

describe('线上 AI 决策现场', () => {
    const resolve = vi.mocked(resolveNextAiDispatch);
    beforeEach(() => { resolve.mockReset(); });

    it('在决策执行前记录对局与状态，并在完成后记录结束', async () => {
        const emitTrace = vi.fn();
        resolve.mockImplementation(async () => {
            expect(emitTrace).toHaveBeenCalledWith('online-ai-decision-start', expect.objectContaining({
                matchId: 'match-1', gameId: 'fantasyrealms', stateId: 42, phase: 'draw',
            }));
            return { kind: 'blocked', playerId: '1' } as any;
        });
        await tryExecuteOnlineAiImmediateAction({
            match: { matchID: 'match-1', gameId: 'fantasyrealms', stateID: 42, state: { sys: { phase: 'draw' } }, engineConfig: {}, unloaded: false } as any,
            seatControllers: {},
            executor: { emitTrace } as any,
        });
        expect(emitTrace).toHaveBeenLastCalledWith('online-ai-decision-end', expect.objectContaining({ matchId: 'match-1', stateId: 42, decisionMs: expect.any(Number) }));
    });

    it('决策抛错时也记录结束，同时保留原始错误', async () => {
        const emitTrace = vi.fn();
        resolve.mockRejectedValue(new Error('decision failure'));
        const error = await tryExecuteOnlineAiImmediateAction({
            match: { matchID: 'match-2', gameId: 'fantasyrealms', stateID: 2, state: { sys: {} }, engineConfig: {}, unloaded: false } as any,
            seatControllers: {}, executor: { emitTrace } as any,
        }).then(() => undefined, reason => reason);
        expect(error.message).toBe('decision failure');
        expect(emitTrace).toHaveBeenLastCalledWith('online-ai-decision-end', expect.objectContaining({ matchId: 'match-2' }));
    });
});
