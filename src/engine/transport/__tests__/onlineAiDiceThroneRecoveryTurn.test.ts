import { describe, expect, it } from 'vitest';
import diceThroneEngineConfig from '../../../games/dicethrone/game';
import { resolveForceEndTurnForStalledAi } from '../onlineAiRecovery';
import { OnlineAiRecoveryRuntimeLedger } from '../onlineAiRecoveryRuntimeLedger';
import { createOnlineAiRecoveryState } from './helpers/serverTestHarness';

describe('Dice Throne 在线 AI 恢复回合隔离', () => {
    it('相同防御者在不同回合的恢复不能共享重复次数，同一回合仍受保护', () => {
        const state = createOnlineAiRecoveryState({ activePlayerId: '2', phase: 'defensiveRoll' }).G as any;
        state.core.turnNumber = 20;
        state.core.pendingAttack = { attackerId: '2', defenderId: '1' };
        const args = {
            sharedState: state,
            seatControllers: { '0': { type: 'human' as const }, '1': { type: 'local-ai' as const }, '2': { type: 'local-ai' as const } },
            seatStates: {},
            engineConfig: diceThroneEngineConfig,
            gameId: 'dicethrone',
        };
        const candidate = () => resolveForceEndTurnForStalledAi(args)!;
        const key = () => `${candidate().playerId}:${candidate().reason}:${candidate().fingerprintHint}`;
        const ledger = new OnlineAiRecoveryRuntimeLedger();
        const oldKey = key();
        for (let i = 0; i < 3; i++) ledger.recordRepeatedAttempt('match', oldKey);
        expect(ledger.getRepeatedAttempt(ledger.buildRepeatedAttemptKey('match', key()))?.count).toBe(3);

        state.core.turnNumber = 22;
        expect(ledger.getRepeatedAttempt(ledger.buildRepeatedAttemptKey('match', key()))).toBeUndefined();
        expect(candidate().playerId).toBe('1');
        expect(candidate().legalActionOnly).toBe(true);
    });
});
