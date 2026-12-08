import { describe, expect, it } from 'vitest';
import { resolveBetrayalSelectedInventoryUseState } from '../inventoryPresentation';

describe('持有物目标提示', () => {
    it.each([
        ['placeExplorer', 'board.status.cardNeedsDiscoveredRoom'],
        ['moveOthersInRoom', 'board.status.cardNeedsAdjacentRoom'],
    ] as const)('%s 在目标未选时说明房间条件', (mode, expected) => {
        const state = resolveBetrayalSelectedInventoryUseState({
            t: (key) => key,
            selectedInventoryCard: { id: 'map', name: '地图', kind: 'item' },
            selectedInventoryUseEffectMode: mode,
            selectedInventoryHealTarget: null,
            healTargetExplorerCount: 0,
            selectedInventoryTargetRoomId: null,
            selectedInventoryTargetPlayerId: null,
            selectedInventoryReplacementRollTotal: null,
            maskTargetTokenIds: mode === 'moveOthersInRoom' ? ['1'] : [],
            selectedMaskTargetRoomIdsByTokenId: {},
            selectedCardCanUseRecentRollRerollItem: false,
            selectedCardSpecialActionStatus: null,
            lastUsedInventoryCardStillUsed: false,
        });
        expect(state.disabled).toBe(true);
        expect(state.disabledReason).toBe(expected);
    });
});
