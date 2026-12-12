import { describe, expect, it } from 'vitest';
import { injectRawBlockingInteraction } from '../../../engine/testing/interactionTestFacade';
import { buildDiceThroneAiLegalActions, diceThroneAiRuntime } from '../ai';
import { createHeroMatchup, fixedRandom } from './test-utils';

describe('嵌套奖励骰的 AI 行动者', () => {
    it('子骰等待真人时，不得让父骰的 AI 取消交互', () => {
        const state = createHeroMatchup('samurai', 'gunslinger')(['0', '1'], fixedRandom);
        state.sys.phase = 'defensiveRoll';
        state.core.activePlayerId = '0';
        state.core.pendingBonusDiceSettlement = {
            id: 'child', sourceAbilityId: 'masamune-2-large-straight', attackerId: '0', targetId: '1',
            dice: [{ index: 0, value: 3, face: 'katana' }], displayOnly: true,
            rerollCostTokenId: '', rerollCostAmount: 0, rerollCount: 0, maxRerollCount: 0, readyToSettle: false,
        } as any;
        state.core.currentRollContext = {
            id: 'bonus:child', kind: 'bonus', ownerPlayerId: '0', targetPlayerId: '1',
            dice: [{ id: 0, value: 3, ownerId: '0', displayOnly: true }], status: 'open',
            policy: { blocksPhaseFlow: true }, display: { replayOnly: false },
        } as any;
        injectRawBlockingInteraction(state, { id: 'dt-bonus-dice-parent', kind: 'dt:bonus-dice', playerId: '1', data: {} });
        expect(diceThroneAiRuntime.resolveCurrentDecisionPlayerId!({ state, fallbackPlayerId: '0' })).toBe('0');
        expect(buildDiceThroneAiLegalActions({ state, playerId: '1' })).toEqual([]);
        expect(buildDiceThroneAiLegalActions({ state, playerId: '0' }).some(action => action.commands.some(command => command.type === 'CONFIRM_ROLL'))).toBe(true);
    });
});
