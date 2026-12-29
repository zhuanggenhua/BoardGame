import { createInitialCore } from '../domain/initialCoreSetup';
import { describe, expect, it } from 'vitest';

import {
    addSpecialTroopStackToRegion,
    syncRegionsPieceIds,
    syncPiecesFromRegions,
    cloneSpecialTroopStacksAsPieces,
    collapseCompatPiecesToSpecialTroopStacks,
    expandSpecialTroopStacksToCompatPieces,
} from '../domain/troopCompat';
import {
    buildMercenaryTroopStack,
    buildRegularTroopStack,
    buildSecondaryTroopStack,
} from '../domain/troopStacks';

describe('七大恨部队身份', () => {
    it('正规、次级与附兵由建立入口写入明确身份', () => {
        expect(buildRegularTroopStack('ming', 'regular', 1)).toMatchObject({
            faction: 'ming',
            originalFaction: 'ming',
            troopClass: 'regular',
        });
        expect(buildSecondaryTroopStack('jin', 'secondary', 1)).toMatchObject({
            faction: 'jin',
            originalFaction: 'jin',
            troopClass: 'secondary',
        });
        expect(buildMercenaryTroopStack('mongol', 'auxiliary', 1)).toMatchObject({
            faction: 'mongol',
            originalFaction: 'mongol',
            troopClass: 'auxiliary',
        });
    });

    it('临时转侧后展开、归并与克隆仍保留原始阵营和次级身份', () => {
        const [secondaryStack] = cloneSpecialTroopStacksAsPieces([{
            ...buildSecondaryTroopStack('jin', 'defected', 1),
            faction: 'ming',
        }]);
        expect(secondaryStack).toMatchObject({
            faction: 'ming',
            originalFaction: 'jin',
            troopClass: 'secondary',
        });

        const pieces = expandSpecialTroopStacksToCompatPieces([secondaryStack]);
        expect(pieces).toEqual([
            expect.objectContaining({
                faction: 'ming',
                originalFaction: 'jin',
                troopClass: 'secondary',
            }),
        ]);

        expect(collapseCompatPiecesToSpecialTroopStacks(pieces)).toEqual([
            expect.objectContaining({
                faction: 'ming',
                originalFaction: 'jin',
                troopClass: 'secondary',
            }),
        ]);
    });
});

it('两地同类征兵不能共用编号，重连再同步时身份保持不变', () => {
    const core = createInitialCore(['0', '1', '2']);
    const regions = core.regions.filter(r => !r.isLogicalRegion && r.controller === 'ming').slice(0, 2)
        .map(region => addSpecialTroopStackToRegion({ ...region, troops: 2, specialTroops: [] }, buildRegularTroopStack('ming', 'recruit', 2)));
    const synced = syncRegionsPieceIds(regions, core.nextPieceSerial);
    const pieces = syncPiecesFromRegions(synced.regions).filter(piece => piece.location === 'field');
    expect(pieces).toHaveLength(4);
    expect(new Set(pieces.map(p => p.id)).size).toBe(4);
    expect(syncRegionsPieceIds(synced.regions, synced.nextPieceSerial)).toEqual(synced);
});
