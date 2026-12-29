import { getNonSiegedCityActionSourceSnapshot, materializeNonSiegedCityActionSourceRegion } from './actionSourceRegionState';
import { isRegionFriendlyToFaction } from './battleState';
import { findQidahenReachableRuntimeRegions, getQidahenDirectedPassageRule } from './movement';
import { getQidahenCharacterCommittedTroopLimit } from './pendingBattleCommittedTroops';
import { collapseCompatPiecesToSpecialTroopStacks, expandSpecialTroopStacksToCompatPieces, mergeSpecialTroopStackGroupsAsPieces } from './troopCompat';
import { refreshRuntimeRegionRules } from './runtimeRegionRules';
import { syncQidahenCorePieceCollections } from './coreDerivedState';
import type { QidahenCore, QidahenFactionId } from './types';

export function getQidahenDispatchSourcePieces(core: QidahenCore, factionId: QidahenFactionId, sourceRegionId: string) {
    const source = core.regions.find(region => !region.isLogicalRegion && region.id === sourceRegionId);
    if (!source) return [];
    if (source.siegeState) return source.siegeState.attackerFactionId === factionId
        ? expandSpecialTroopStacksToCompatPieces(source.siegeState.attackerSpecialTroops).filter(piece => piece.faction === factionId)
        : [];
    if (!isRegionFriendlyToFaction(source, factionId)) return [];
    return expandSpecialTroopStacksToCompatPieces(getNonSiegedCityActionSourceSnapshot(source).specialTroops)
        .filter(piece => piece.faction === factionId);
}

/** 先指定真实部队；每支部队均须能走完整路径，友方非战斗调度才使用双倍移动。 */
export function getQidahenDispatchDraftTargets(core: QidahenCore, factionId: QidahenFactionId, sourceRegionId: string, pieceIds: readonly string[]) {
    const pieces = getQidahenDispatchSourcePieces(core, factionId, sourceRegionId).filter(piece => pieceIds.includes(piece.id));
    const max = getQidahenCharacterCommittedTroopLimit(core, factionId, 'wheel-dispatch') ?? 6;
    if (pieces.length === 0 || pieces.length !== pieceIds.length || new Set(pieceIds).size !== pieceIds.length || pieces.length > max) return [];
    const cavalryOnly = pieces.every(piece => piece.troopKind === 'cavalry');
    const profile = cavalryOnly ? 'cavalry' as const : 'infantry' as const;
    const source = core.regions.find(region => region.id === sourceRegionId)!;
    if (source.siegeState) {
        // 已在城外的围城军可以续攻。原出发地仅用于退回，不会再次从那里抽兵。
        const passage = getQidahenDirectedPassageRule(core, source.siegeState.sourceRegionId, source.id, factionId);
        if (!passage || pieces.filter(piece => piece.troopKind !== 'artillery').length > 1) return [];
        return [{regionId: source.id, regionName: source.name, controller: source.controller, totalTravelCost: 0,
            pathRegionIds: [source.id], finalBoundaryType: passage.boundaryType, usesCoast: false, stopsOnEntry: true,
            friendly: false, movementProfileId: profile, passage: {...passage, battleWidth: 1, unitCap: null, boundaryLabel: '围城续攻'}}];
    }
    const movementBudget = cavalryOnly ? 2 : 1;
    const attacks = findQidahenReachableRuntimeRegions(core, sourceRegionId, factionId, movementBudget, { movementProfileId: profile });
    const dispatches = findQidahenReachableRuntimeRegions(core, sourceRegionId, factionId, movementBudget * 2, {
        movementProfileId: cavalryOnly ? 'dispatch-cavalry' : 'dispatch-infantry', allowEndOnNonFriendly: false,
    });
    const normalTargetIds = new Set(attacks.map(target => target.regionId));
    return [...new Map([...dispatches, ...attacks].map(target => [target.regionId, target])).values()]
        .flatMap(target => {
            const region = core.regions.find(item => item.id === target.regionId && !item.isLogicalRegion)!;
            const friendly = region.siegeState ? region.siegeState.attackerFactionId === factionId : isRegionFriendlyToFaction(region, factionId);
            // 加倍调度的整段必须在己方控制区域；友好中立区仍只适用正常移动。
            if (!normalTargetIds.has(target.regionId) && target.pathRegionIds.some(id => core.regions.find(item => item.id === id)?.controller !== factionId)) return [];
            const previous = target.pathRegionIds.at(-2) ?? sourceRegionId;
            const passage = getQidahenDirectedPassageRule(core, previous, target.regionId, factionId);
            if (!passage || (!friendly && (pieces.filter(piece => piece.troopKind !== 'artillery').length > passage.battleWidth
                || (passage.unitCap != null && pieces.length > passage.unitCap)))) return [];
            return [{ ...target, friendly, movementProfileId: profile, passage }];
        });
}

/** 目的地候选来自至少一支真实部队的合法路线；优先采用步炮可用路线。 */
export function getQidahenDispatchTargetCandidatesForSource(core: QidahenCore, factionId: QidahenFactionId, sourceRegionId: string) {
    type Target = ReturnType<typeof getQidahenDispatchDraftTargets>[number];
    const candidates = new Map<string, { target: Target; nonCavalry: boolean }>();
    const infantryAttacks = findQidahenReachableRuntimeRegions(core, sourceRegionId, factionId, 1, { movementProfileId: 'infantry' });
    const infantryDispatches = findQidahenReachableRuntimeRegions(core, sourceRegionId, factionId, 2, {
        movementProfileId: 'dispatch-infantry', allowEndOnNonFriendly: false,
    });
    const infantryReachable = new Set(infantryAttacks.map(target => target.regionId));
    for (const target of infantryDispatches) {
        if (target.pathRegionIds.every(id => core.regions.find(region => region.id === id)?.controller === factionId)) infantryReachable.add(target.regionId);
    }
    for (const piece of getQidahenDispatchSourcePieces(core, factionId, sourceRegionId)) {
        const nonCavalry = piece.troopKind !== 'cavalry';
        for (const target of getQidahenDispatchDraftTargets(core, factionId, sourceRegionId, [piece.id])) {
            const previous = candidates.get(target.regionId);
            if (!previous || (nonCavalry && !previous.nonCavalry)) candidates.set(target.regionId, { target, nonCavalry });
        }
    }
    return [...candidates.values()].map(({ target }) => ({
        ...target,
        cavalryOnly: target.regionId !== sourceRegionId && !infantryReachable.has(target.regionId),
        battleWidth: target.passage.battleWidth,
        unitCap: target.passage.unitCap,
        boundaryLabel: target.passage.boundaryLabel,
    }));
}

export function getQidahenDispatchTroopsConstraint(core: QidahenCore, factionId: QidahenFactionId, sourceRegionId: string, targetRegionId: string) {
    return getQidahenDispatchTargetCandidatesForSource(core, factionId, sourceRegionId)
        .find(target => target.regionId === targetRegionId);
}

export function getQidahenDispatchSourceRegionIds(core: QidahenCore, factionId: QidahenFactionId): string[] {
    return core.regions.filter(region => !region.isLogicalRegion && getQidahenDispatchSourcePieces(core, factionId, region.id)
        .some(piece => getQidahenDispatchDraftTargets(core, factionId, region.id, [piece.id]).length > 0)).map(region => region.id);
}

export function applyQidahenFriendlyDispatch(core: QidahenCore, factionId: QidahenFactionId, sourceRegionId: string, pieceIds: string[], targetRegionId: string): QidahenCore {
    const target = getQidahenDispatchDraftTargets(core, factionId, sourceRegionId, pieceIds).find(item => item.regionId === targetRegionId && item.friendly);
    if (!target) return core;
    const selected = getQidahenDispatchSourcePieces(core, factionId, sourceRegionId).filter(piece => pieceIds.includes(piece.id));
    const movingStacks = collapseCompatPiecesToSpecialTroopStacks(selected);
    const regions = core.regions.filter(region => !region.isLogicalRegion).map(region => {
        if (region.id === sourceRegionId) {
            const source = materializeNonSiegedCityActionSourceRegion(region);
            return { ...source, troops: source.troops - selected.length,
                specialTroops: collapseCompatPiecesToSpecialTroopStacks(expandSpecialTroopStacksToCompatPieces(source.specialTroops).filter(piece => !pieceIds.includes(piece.id))) };
        }
        if (region.id === targetRegionId) {
            if (region.siegeState) {
                const siege = region.siegeState;
                return { ...region, siegeState: { ...siege, attackerTroops: siege.attackerTroops + selected.length,
                    attackerSpecialTroops: mergeSpecialTroopStackGroupsAsPieces(siege.attackerSpecialTroops, movingStacks) } };
            }
            const destination = materializeNonSiegedCityActionSourceRegion(region);
            return { ...destination, troops: destination.troops + selected.length, specialTroops: mergeSpecialTroopStackGroupsAsPieces(destination.specialTroops, movingStacks) };
        }
        return region;
    });
    return syncQidahenCorePieceCollections({ ...core, regions: refreshRuntimeRegionRules(regions, core.fortifications) });
}
