import { getNonSiegedCityActionSourceSnapshot } from './actionSourceRegionState';
import { getQidahenBattleForceCommitments } from './battleForceCommitments';
import { getPendingActionDefenderForceSnapshot, getRegionSiegeAttackerForceSnapshot, resolvePendingBattleMode } from './battleState';
import { takeCommittedSpecialTroopStacks } from './movementProfileTroopSelection';
import type { QidahenCore, QidahenFactionId, QidahenSpecialTroopStack } from './types';

// 规则第 5 页：先公开交战部队，再宣告避战。出发地留守军不参战。
export function buildRevealedBattlePieces(
    pending: QidahenCore['pendingTargetAction'],
    post: QidahenCore['postBattleSelection'],
    regions: QidahenCore['regions'],
): ReadonlySet<string> {
    const rolls = pending?.resolvedBattleRolls ?? post?.battleRolls;
    if (rolls) return new Set([
        ...Object.keys(rolls.attackerMorale.remainingLevels), ...Object.keys(rolls.defenderMorale.remainingLevels),
    ]);
    const ids = new Set<string>();
    if (!pending || pending.actionId === 'marriage-subjugation' || pending.targetKind === 'siege-reinforce') return ids;
    const target = regions.find(region => region.id === pending.targetRuntimeRegionId);
    if (!target) return ids;
    const mode = resolvePendingBattleMode(pending, target, {
        defenderSortieBattle: !!pending.defenderDeclaration?.defenderSortieBattle,
        defenderHoldCity: !!pending.defenderDeclaration?.defenderHoldCity,
    });
    const add = (stacks: QidahenSpecialTroopStack[]) => {
        for (const stack of stacks) for (const id of stack.pieceIds ?? []) ids.add(id);
    };
    add(getPendingActionDefenderForceSnapshot(target, pending, mode).specialTroops);
    for (const force of getQidahenBattleForceCommitments(pending)) {
        if (force.selectedSpecialPieceIds != null || force.selectedGenericTroops != null) {
            for (const id of force.selectedSpecialPieceIds ?? []) ids.add(id);
            continue;
        }
        const sourceId = pending.forceCommitments?.length ? force.sourceRegionId
            : pending.attackerPositionRegionId ?? force.sourceRegionId;
        const source = regions.find(region => !region.isLogicalRegion && region.id === sourceId);
        if (!source) continue;
        const snapshot = getRegionSiegeAttackerForceSnapshot(source, pending.attackerFactionId)
            ?? getNonSiegedCityActionSourceSnapshot(source);
        add(takeCommittedSpecialTroopStacks(snapshot, force.committedTroops, force.movementProfileId));
    }
    return ids;
}

export function projectArmies(core: QidahenCore, viewer: QidahenFactionId | null) {
    const revealed = buildRevealedBattlePieces(core.pendingTargetAction, core.postBattleSelection, core.regions);
    const visible = (id: string) => revealed.has(id);
    const stacks = (items: QidahenSpecialTroopStack[]) => items.flatMap(stack => {
        if (stack.faction === viewer) return [stack];
        const pieceIds = stack.pieceIds?.filter(visible);
        return pieceIds?.length ? [{ ...stack, count: pieceIds.length, pieceIds }] : [];
    });
    return {
        pieces: core.pieces.filter(piece => piece.faction === viewer || visible(piece.id)),
        mapTokens: core.mapTokens.map((token, index) => {
            if (token.type !== 'army' || token.faction === viewer || (token.pieceId && visible(token.pieceId))) return token;
            // 旧版及新征兵 ID 可含兵种与等级，背面仅标识公开位置。
            const { x, y, type, faction, regionId, location, troopIndex, size } = token;
            return { id: `back-${regionId}-${location}-${troopIndex ?? index}`, x, y, type, faction, regionId, location, troopIndex, size };
        }),
        regions: core.regions.map(region => ({
            ...region,
            note: region.controller === viewer && !region.siegeState ? region.note : '',
            specialTroops: stacks(region.specialTroops),
            cityState: region.cityState && { ...region.cityState, specialTroops: stacks(region.cityState.specialTroops) },
            siegeState: region.siegeState && { ...region.siegeState, attackerSpecialTroops: stacks(region.siegeState.attackerSpecialTroops) },
        })),
    };
}
