import { syncQidahenMapTokensFromRegions } from '../domain/mapTokens';
import type { QidahenBattleRolls, QidahenCore, QidahenMapToken, QidahenPublicBattleReport } from '../domain/types';

type BattleMap = Pick<QidahenCore, 'regions' | 'pieces' | 'mapTokens'>;

function disclosedCityDefenders(
    regions: BattleMap['regions'],
    report: QidahenPublicBattleReport | undefined,
    defenders: ReadonlySet<string>,
): QidahenMapToken[] {
    if (!report?.battlefield) return [];
    const { pieces, mapTokens } = report.battlefield;
    // 围城时地图收起守军。只还原战报明确公开且实际参战的城内兵，已有背面也不翻开。
    const present = new Set(mapTokens.map(token => token.pieceId));
    const missing = pieces.filter(piece => piece.location === 'city' && piece.regionId === report.targetRuntimeRegionId
        && defenders.has(piece.id) && !present.has(piece.id));
    if (!missing.length) return [];
    const city = regions.find(region => !region.isLogicalRegion && region.id === report.targetRuntimeRegionId);
    if (!city) return [];
    // 城池可能已易手。只借用它的地图坐标，沿用原版兵牌贴图和城内布点规则。
    return syncQidahenMapTokensFromRegions([{
        ...city, controller: report.defenderFactionId, troops: 0, specialTroops: [], siegeState: null,
        cityState: { troops: missing.length, population: 0, specialTroops: [] },
    }], missing).filter(token => token.type === 'army' && token.location === 'city');
}

export function buildBattleRoster(
    display: BattleMap,
    rolls: QidahenBattleRolls | null,
    committedPieceIds: readonly string[],
    report?: QidahenPublicBattleReport,
) {
    const attacker: QidahenMapToken[] = [];
    const defender: QidahenMapToken[] = [];
    const levels = new Map<string, number>();
    if (!rolls) return { attacker, defender, levels };
    const field = report?.battlefield ?? display;
    const attackers = new Set([...(report?.selectedPieceIds ?? committedPieceIds), ...Object.keys(rolls.attackerMorale?.remainingLevels ?? {})]);
    const defenders = new Set(Object.keys(rolls.defenderMorale?.remainingLevels ?? {}));
    const guards = disclosedCityDefenders(display.regions, report, defenders);
    const shown = new Set<string>();
    for (const token of [...field.mapTokens, ...guards]) {
        const id = token.pieceId;
        if (token.type !== 'army' || !id || !token.imageSrc || shown.has(id)) continue;
        if (attackers.has(id)) attacker.push(token);
        else if (defenders.has(id)) defender.push(token);
        else continue;
        shown.add(id);
    }
    for (const piece of field.pieces) {
        if (shown.has(piece.id)) levels.set(piece.id, piece.level);
    }
    return { attacker, defender, levels };
}
