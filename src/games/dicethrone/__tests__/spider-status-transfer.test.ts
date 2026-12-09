import { describe, expect, it } from 'vitest';
import { DiceThroneDomain } from '../domain';
import { TOKEN_IDS } from '../domain/ids';
import { canTransferStatus, isRemovableStatusId } from '../domain/statusRemoval';
import { createHeroMatchup, fixedRandom, injectPendingInteraction } from './test-utils';
import type { RemoveStatusCommand, TransferStatusCommand } from '../domain/types';

describe('蜘蛛侠独有状态的转移和移除', () => {
    it.each([TOKEN_IDS.COMBO, TOKEN_IDS.INVISIBLE])('%s 可移除但不能转移', (tokenId) => {
        const state = createHeroMatchup('zhizhuxia', 'shadow_thief', core => {
            core.players['0'].tokens[tokenId] = 1;
        })(['0', '1'], fixedRandom);
        const transfer: TransferStatusCommand = {
            type: 'TRANSFER_STATUS', playerId: '1', timestamp: 1,
            payload: { fromPlayerId: '0', toPlayerId: '1', statusId: tokenId },
        };
        const remove: RemoveStatusCommand = {
            type: 'REMOVE_STATUS', playerId: '1', timestamp: 1,
            payload: { targetPlayerId: '0', statusId: tokenId },
        };

        injectPendingInteraction(state, {
            id: 'pending-transfer', playerId: '1', sourceCardId: 'card-transfer-status',
            type: 'selectTargetStatus', titleKey: 'interaction.transferStatus',
            selectCount: 1, selected: [], targetPlayerIds: ['0', '1'],
        });

        expect(canTransferStatus(state.core, '1', '0', tokenId)).toBe(false);
        expect(DiceThroneDomain.validate(state, transfer).valid).toBe(false);
        expect(DiceThroneDomain.execute(state, transfer, fixedRandom)).toHaveLength(0);
        expect(isRemovableStatusId(state.core, tokenId)).toBe(true);
        expect(DiceThroneDomain.execute(state, remove, fixedRandom)).toContainEqual(expect.objectContaining({
            type: 'TOKEN_CONSUMED', payload: expect.objectContaining({ playerId: '0', tokenId }),
        }));
    });
});
