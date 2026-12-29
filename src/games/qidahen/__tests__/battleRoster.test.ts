import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { buildPublicBattleReport } from '../domain/battleVisualEvent';
import { createInitialCore } from '../domain/initialCoreSetup';
import { syncQidahenMapTokensFromRegions } from '../domain/mapTokens';
import { syncPiecesFromRegions } from '../domain/troopCompat';
import type { QidahenCore } from '../domain/types';
import { buildBattleRoster } from '../ui/battleRoster';
import { makeEngagement } from '../ui/campaignBattle';
import { useQidahenBattlePresentation } from '../ui/useQidahenBattlePresentation';

afterEach(cleanup);

function siege() {
    const core = createInitialCore(['0', '1', '2']);
    const target = core.regions.find(region => region.id === 'city-region-25' && !region.isLogicalRegion)!;
    const source = core.regions.find(region => region.id === 'city-region-28-jizhen' && !region.isLogicalRegion)!;
    const city: QidahenCore['regions'][number] = {
        ...target, controller: 'ming', troops: 0, specialTroops: [],
        cityState: { population: 0, troops: 2, specialTroops: [{
            id: 'ming-chuanbing', label: '川兵', faction: 'ming', troopKind: 'infantry',
            count: 2, level: 3, pieceIds: ['guard', 'reserve'],
        }] },
        siegeState: { attackerFactionId: 'jin', attackerTroops: 1, sourceRegionId: source.id,
            attackerSpecialTroops: [{
                id: 'jin-artillery', label: '火炮', faction: 'jin', troopKind: 'artillery',
                count: 1, level: 2, pieceIds: ['cannon'],
            }] },
    };
    core.regions = [city];
    core.pieces = syncPiecesFromRegions(core.regions);
    core.mapTokens = syncQidahenMapTokensFromRegions(core.regions, core.pieces);
    const report = buildPublicBattleReport(core, {
        actionId: 'wheel-dispatch', title: '攻城', attackerFactionId: 'jin',
        sourceRegionId: source.id, sourceRegionName: source.name,
        targetRegionId: city.id, targetRuntimeRegionId: city.id, targetRegionName: city.name,
        defenderFactionId: 'ming', defenderLabel: '大明', restriction: '', battleWidth: 1,
        boundaryUnitCap: null, sourceAvailableTroops: 1, committedTroops: 1,
        attackPressure: 1, attackBoundaryType: 'plain', resolutionHint: '', defenderPayCost: null,
    }, {
        cityBattle: true, summary: '', stages: [], attackerDamage: 1, defenderDamage: 0,
        attackerMorale: { remainingLevels: { cannon: 2 }, survivingCombatTroops: 1, destroyedTroops: 0 },
        defenderMorale: { remainingLevels: { guard: 2 }, survivingCombatTroops: 1, destroyedTroops: 0 },
    }, 'siege');
    return { core, city, source, report };
}

it('围城地图收起守军时，交锋仍使用战报公开的城内参战棋子、原图和战前等级', () => {
    const { core, city, report } = siege();
    expect(report.battlefield!.mapTokens.map(token => token.pieceId)).toEqual(['cannon']);
    const original = syncQidahenMapTokensFromRegions([{ ...city, siegeState: null }], core.pieces)
        .find(token => token.pieceId === 'guard')!;
    const roster = buildBattleRoster(core, report.rolls, report.selectedPieceIds, report);
    expect(roster.defender).toHaveLength(1);
    expect(roster.defender[0]).toMatchObject({ pieceId: 'guard', location: 'city', imageSrc: original.imageSrc });
    expect(roster.levels.has('reserve')).toBe(false);
    expect(makeEngagement(report.rolls, roster, false).units).toEqual([
        expect.objectContaining({ id: 'cannon', side: 'attacker', level: 2 }),
        expect.objectContaining({ id: 'guard', side: 'defender', level: 3 }),
    ]);
    expect(core.mapTokens.some(token => token.pieceId === 'guard')).toBe(false);
    expect(report.battlefield!.mapTokens.map(token => token.pieceId)).toEqual(['cannon']);
});

it('战报未公开棋子、只有旧骰果或已有背面时，不能凭现存驻兵推断兵种和等级', () => {
    const { core, city, report } = siege();
    const field = report.battlefield!;
    const concealed = syncQidahenMapTokensFromRegions([{ ...city, siegeState: null }], core.pieces)
        .find(token => token.pieceId === 'guard')!;
    const redacted = { ...field, pieces: field.pieces.filter(piece => piece.id !== 'guard') };
    const faceDown = { ...field, mapTokens: [...field.mapTokens, { ...concealed, imageSrc: undefined }] };
    for (const battlefield of [undefined, redacted, faceDown]) {
        const roster = buildBattleRoster(core, report.rolls, report.selectedPieceIds, { ...report, battlefield });
        expect(roster.defender).toEqual([]);
        expect(roster.levels.has('guard')).toBe(false);
    }
});

it('教程重连按棋子身份移除战后位置，播放完成后还原权威地图并保留无关棋子', () => {
    const { core, city, source, report } = siege();
    const battlefield = report.battlefield!;
    // 攻方撤回出发地，城内守军解除围城后重新在地图上出现。
    const regions: QidahenCore['regions'] = [
        { ...city, siegeState: null },
        { ...source, controller: 'jin', troops: 1, siegeState: null, cityState: null,
            specialTroops: city.siegeState!.attackerSpecialTroops },
    ];
    const pieces = syncPiecesFromRegions(regions);
    const mapTokens = syncQidahenMapTokensFromRegions(regions, pieces);
    const after: QidahenCore = { ...core, regions, pieces, mapTokens,
        lastSeasonSummary: { id: 'summary', title: '战报', lines: [], battleReport: report } };
    const current = mapTokens.find(token => token.pieceId === 'cannon')!;
    expect(current.id).not.toBe(battlefield.mapTokens[0].id);
    expect(current.regionId).toBe(source.id);
    expect(mapTokens.some(token => token.pieceId === 'guard')).toBe(true);
    const view = renderHook(() => useQidahenBattlePresentation(after, [], true));
    const display = view.result.current.displayCore;
    expect(display.mapTokens.filter(token => token.pieceId === 'cannon')).toEqual(battlefield.mapTokens);
    expect(display.mapTokens.some(token => token.pieceId === 'guard')).toBe(false);
    expect(display.mapTokens).toContain(mapTokens.find(token => token.pieceId === 'reserve'));
    expect(display.handCards).toBe(after.handCards);
    act(() => view.result.current.complete());
    expect(view.result.current.displayCore).toBe(after);
    expect(after.mapTokens).toContain(current);
});
