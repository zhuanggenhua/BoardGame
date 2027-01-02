import { getPassReserve } from './passDefense';
import { hasQidahenHorseSymbol } from './populationRules';
import { getQidahenArtilleryTechnologyCount } from './armamentStateAccessors';
import type { RandomFn } from '../../../engine/types';
import { consumeQidahenBattleRollTotal } from './battleMorale';
import { getNonSiegedCityActionSourceSnapshot } from './actionSourceRegionState';
import { getQidahenTroopDieSides } from './attackRules';
import { getArmamentLevel } from './armamentStateAccessors';
import { hasArmamentSourceCard } from './armamentStateAccessors';
import { getQidahenBattleForceCommitments } from './battleForceCommitments';
import { hasActiveCharacter } from './characterPresenceAccessors';
import {
    getEffectivePendingDefenderTroops,
    getPendingActionDefenderForceSnapshot,
    getPendingActionSourceForceSnapshot,
    getRegionSiegeAttackerForceSnapshot,
    resolvePendingBattleMode,
} from './battleState';
import {
    collapseCompatPiecesToSpecialTroopStacks,
    expandSpecialTroopStacksToCompatPieces,
    getSpecialTroopCount,
} from './troopCompat';
import {
    takeCommittedSpecialTroopStacks,
} from './movementProfileTroopSelection';
import {
    clampTroopLevel,
    getQidahenTroopKindLabel,
} from './troopStacks';
import type {
    QidahenBattleTacticModifier,
    QidahenBattleRoll,
    QidahenBattleRollPhase,
    QidahenDamageChoice,
    QidahenBattleRolls,
    QidahenCore,
    QidahenFactionId,
    QidahenPendingTargetAction,
    QidahenSpecialTroopStack,
    QidahenTroopClass,
    QidahenTroopKind,
} from './types';

type QidahenCombatUnit = {
    level: number;
    count: number;
    troopKind: QidahenTroopKind;
    troopClass: QidahenTroopClass;
    factionId: QidahenFactionId | null;
    structured: boolean;
    pieceIds: string[];
    appliedTacticModifierIds?: string[];
};

type QidahenBattleUnitSide = 'attacker' | 'defender';

type QidahenStructuredBattleRollOptions = {
    casualtyPieceId?: string;
    defenderSortieBattle: boolean;
    defenderHoldCity: boolean;
    defenderCavalryEvasion: boolean;
    attackerCavalryPlunder: boolean;
};

const RED_COAT_CANNON_CARD_DEF_ID = 'qidahen-atlas05-1634-red-coat-cannon';
const FINE_STEEL_SABER_CARD_DEF_ID = 'qidahen-atlas05-1616-fine-steel-saber';
const CAVALRY_FIREARM_CARD_DEF_ID = 'qidahen-atlas05-1639-cavalry-firearm';
const LINKED_MUSKETS_CARD_DEF_ID = 'qidahen-atlas05-1646-linked-muskets';

const isTacticModifierActive = (
    pendingTargetAction: QidahenPendingTargetAction,
    modifier: QidahenBattleTacticModifier,
): boolean => {
    const sourceCardDefId = modifier.sourceCardDefId;
    if (sourceCardDefId === 'qidahen-atlas05-1636-cheval-de-frise'
        && pendingTargetAction.tacticModifiers?.some(m => m.sourceCardDefId === 'qidahen-atlas05-1615-arrows-like-rain')) return false;
    if (!sourceCardDefId) {
        return true;
    }

    return !(pendingTargetAction.tacticModifiers ?? []).some((cancellingModifier) => {
        if (
            cancellingModifier.side === modifier.side
            || !cancellingModifier.cancelEnemyTacticSourceCardDefIds?.includes(sourceCardDefId)
        ) {
            return false;
        }

        const cancellingSourceCardDefId = cancellingModifier.sourceCardDefId;
        const mutuallyCancel = !!cancellingSourceCardDefId
            && modifier.cancelEnemyTacticSourceCardDefIds?.includes(cancellingSourceCardDefId) === true;
        if (!mutuallyCancel) {
            return true;
        }
        if (modifier.playedAt == null || cancellingModifier.playedAt == null) {
            return true;
        }
        return cancellingModifier.playedAt > modifier.playedAt;
    });
};

const controlsOrdosRegion = (state: QidahenCore, factionId: QidahenFactionId): boolean => (
    state.regions.some((region) => (
        !region.isLogicalRegion
        && region.id === 'city-region-26'
        && region.controller === factionId
    ))
);

const getBattleRollArmamentBonus = (
    state: QidahenCore,
    unit: QidahenCombatUnit,
    cityBattle: boolean,
    side: QidahenBattleUnitSide,
): number => {
    if (!unit.structured || !unit.factionId) return 0;
    if (unit.troopKind === 'artillery') {
        const sources = state.factions[unit.factionId].armaments.flatMap(armament => armament.sourceCardDefIds ?? []);
        const artilleryTech = getQidahenArtilleryTechnologyCount(state, unit.factionId);
        const redCoat = unit.factionId === 'ming' ? sources.filter(id => id === RED_COAT_CANNON_CARD_DEF_ID).length : 0;
        return artilleryTech + redCoat * (cityBattle && side === 'attacker' ? 2 : !cityBattle && side === 'defender' ? 1 : 0);
    }
    if (unit.troopKind === 'cavalry') {
        const armaments = state.factions[unit.factionId].armaments;
        const saber = controlsOrdosRegion(state, unit.factionId)
            ? armaments.flatMap(armament => armament.sourceCardDefIds ?? []).filter(id => id === FINE_STEEL_SABER_CARD_DEF_ID).length : 0;
        const firearmSources = armaments.find(armament => armament.id === 'cavalry-firearm')?.sourceCardDefIds ?? [];
        const firearm = unit.factionId === 'ming' && getArmamentLevel(state, unit.factionId, 'cavalry-firearm') > 0
            && (firearmSources.includes(CAVALRY_FIREARM_CARD_DEF_ID) || !firearmSources.includes(FINE_STEEL_SABER_CARD_DEF_ID)) ? 1 : 0;
        return saber + firearm;
    }
    if (unit.troopKind === 'infantry' && unit.factionId === 'ming'
        && getArmamentLevel(state, unit.factionId, 'long-barreled-musket') > 0) return 1;
    return 0;
};

const getBattleRollCharacterBonus = (
    state: QidahenCore,
    unit: QidahenCombatUnit,
): number => {
    if (
        unit.structured
        && unit.factionId === 'ming'
        && unit.troopKind === 'artillery'
        && hasActiveCharacter(state, 'ming', 'ming-sun-yuanhua')
    ) {
        return 2;
    }
    return 0;
};

const getEffectiveCombatUnitLevel = (
    state: QidahenCore,
    pendingTargetAction: QidahenPendingTargetAction,
    unit: QidahenCombatUnit,
    side: QidahenBattleUnitSide,
): number => {
    let nextLevel = clampTroopLevel(unit.level);
    let levelOverride: number | null = null;
    if (
        unit.structured
        && unit.factionId === 'jin'
        && unit.troopKind === 'infantry'
        && unit.troopClass === 'regular'
        && hasActiveCharacter(state, 'jin', 'jin-nurhaci')
    ) {
        nextLevel = clampTroopLevel(nextLevel + 1);
    }
    if (
        side === 'attacker'
        && unit.factionId === 'mongol'
        && unit.troopKind === 'cavalry'
        && hasActiveCharacter(state, 'mongol', 'mongol-qisai-noyan')
    ) {
        nextLevel = clampTroopLevel(nextLevel + 1);
    }
    for (const modifier of pendingTargetAction.tacticModifiers ?? []) {
        if (!isTacticModifierActive(pendingTargetAction, modifier)) {
            continue;
        }
        const targetsUnit = modifier.targetPieceId
            ? unit.pieceIds.includes(modifier.targetPieceId)
            : modifier.targetTokenId
                ? unit.appliedTacticModifierIds?.includes(modifier.id) === true
                : true;
        if (modifier.side === side && modifier.troopKind === unit.troopKind && targetsUnit) {
            if (modifier.levelOverride !== undefined) {
                levelOverride = modifier.levelOverride;
            }
            nextLevel = clampTroopLevel(nextLevel + modifier.levelBonus);
        }
    }
    return levelOverride === null
        ? nextLevel
        : clampTroopLevel(levelOverride);
};

const getBattleRollTacticDiceCountBonus = (
    pendingTargetAction: QidahenPendingTargetAction,
    unit: QidahenCombatUnit,
    side: QidahenBattleUnitSide,
): number => (
    (pendingTargetAction.tacticModifiers ?? [])
        .filter((modifier) => (
            isTacticModifierActive(pendingTargetAction, modifier)
            && modifier.side === side
            && modifier.troopKind === unit.troopKind
            && (
                modifier.targetPieceId
                    ? unit.pieceIds.includes(modifier.targetPieceId)
                    : modifier.targetTokenId
                        ? unit.appliedTacticModifierIds?.includes(modifier.id) === true
                        : true
            )
        ))
        .reduce((total, modifier) => total + (modifier.diceCountBonus ?? 0), 0)
);

const getBattleRollTacticValueDivisor = (
    pendingTargetAction: QidahenPendingTargetAction,
    unit: QidahenCombatUnit,
    side: QidahenBattleUnitSide,
): number => (
    (pendingTargetAction.tacticModifiers ?? [])
        .filter((modifier) => (
            isTacticModifierActive(pendingTargetAction, modifier)
            && modifier.side === side
            && modifier.troopKind === unit.troopKind
            && (
                modifier.targetPieceId
                    ? unit.pieceIds.includes(modifier.targetPieceId)
                    : modifier.targetTokenId
                        ? unit.appliedTacticModifierIds?.includes(modifier.id) === true
                        : true
            )
        ))
        .reduce((maxDivisor, modifier) => Math.max(maxDivisor, modifier.rollValueDivisor ?? 1), 1)
);

const getBattleRollArmamentDiceCountBonus = (
    state: QidahenCore,
    unit: QidahenCombatUnit,
    phase: QidahenBattleRollPhase,
    cityBattle: boolean,
    side: QidahenBattleUnitSide,
): number => {
    if (!unit.structured || !unit.factionId) {
        return 0;
    }
    if (cityBattle && side === 'defender' && unit.factionId === 'ming' && getArmamentLevel(state, unit.factionId, 'western-bastion') > 0) {
        return 1;
    }
    return 0;
};

const buildStructuredCombatUnitsFromStacks = (
    stacks: readonly QidahenSpecialTroopStack[],
): QidahenCombatUnit[] => {
    const grouped = new Map<string, QidahenCombatUnit>();
    for (const piece of expandSpecialTroopStacksToCompatPieces([...stacks])) {
        const level = Math.max(1, piece.level);
        const key = [
            piece.faction,
            piece.troopKind,
            piece.troopClass,
            level.toString(),
        ].join('\u0000');
        const previous = grouped.get(key);
        if (previous) {
            previous.count += 1;
            previous.pieceIds.push(piece.id);
            continue;
        }
        grouped.set(key, {
            level,
            count: 1,
            troopKind: piece.troopKind,
            troopClass: piece.troopClass,
            factionId: piece.faction,
            structured: true,
            pieceIds: [piece.id],
        });
    }
    return Array.from(grouped.values()).filter((unit) => unit.count > 0);
};

const buildCombatUnits = (
    region: Pick<QidahenCore['regions'][number], 'controller' | 'troops' | 'specialTroops'>,
): QidahenCombatUnit[] => {
    const specialUnits = buildStructuredCombatUnitsFromStacks(region.specialTroops);
    const genericTroops = Math.max(0, region.troops - getSpecialTroopCount(region));
    return [
        ...specialUnits,
        ...(genericTroops > 0
            ? [{
                level: 2,
                count: genericTroops,
                troopKind: 'infantry' as const,
                troopClass: 'regular' as const,
                factionId: region.controller === 'neutral' ? null : region.controller,
                structured: false,
                pieceIds: [],
            }]
            : []),
    ].filter((unit) => unit.count > 0);
};

const takeBattleUnits = (
    units: QidahenCombatUnit[],
    maxNonArtilleryTroops: number,
): QidahenCombatUnit[] => {
    const artilleryUnits = units
        .filter((unit) => unit.troopKind === 'artillery')
        .map((unit) => ({ ...unit, level: clampTroopLevel(unit.level) }));
    let remainingNonArtillery = Math.max(0, maxNonArtilleryTroops);
    const nonArtilleryUnits: QidahenCombatUnit[] = [];

    for (const unit of units
        .filter((item) => item.troopKind !== 'artillery')
        .sort((left, right) => right.level - left.level)) {
        if (remainingNonArtillery <= 0) {
            break;
        }
        const used = Math.min(unit.count, remainingNonArtillery);
        if (used > 0) {
            nonArtilleryUnits.push({
                ...unit,
                count: used,
                level: clampTroopLevel(unit.level),
            });
            remainingNonArtillery -= used;
        }
    }

    return [...artilleryUnits, ...nonArtilleryUnits].filter((unit) => unit.count > 0);
};

const splitBattleUnitsByTransferredCount = (
    units: QidahenCombatUnit[],
    troopKind: QidahenTroopKind,
    transferCount: number,
    targetTroopClass?: QidahenTroopClass,
    targetPieceId?: string,
): { remainingUnits: QidahenCombatUnit[]; transferredUnits: QidahenCombatUnit[] } => {
    let remainingTransferCount = Math.max(0, transferCount);
    const remainingUnits: QidahenCombatUnit[] = [];
    const transferredUnits: QidahenCombatUnit[] = [];

    for (const unit of units) {
        const matchesPiece = targetPieceId == null || unit.pieceIds.includes(targetPieceId);
        const matchesTroopClass = targetTroopClass == null || unit.troopClass === targetTroopClass;
        if (
            unit.troopKind !== troopKind
            || !matchesTroopClass
            || !matchesPiece
            || remainingTransferCount <= 0
        ) {
            remainingUnits.push(unit);
            continue;
        }
        const transferredCount = targetPieceId == null
            ? Math.min(unit.count, remainingTransferCount)
            : 1;
        remainingTransferCount -= transferredCount;
        if (unit.count > transferredCount) {
            remainingUnits.push({
                ...unit,
                count: unit.count - transferredCount,
                pieceIds: targetPieceId == null
                    ? unit.pieceIds.slice(transferredCount)
                    : unit.pieceIds.filter((pieceId) => pieceId !== targetPieceId),
            });
        }
        transferredUnits.push({
            ...unit,
            count: transferredCount,
            pieceIds: targetPieceId == null
                ? unit.pieceIds.slice(0, transferredCount)
                : [targetPieceId],
        });
    }

    return { remainingUnits, transferredUnits };
};

const applyTacticUnitTransfers = (
    pendingTargetAction: QidahenPendingTargetAction,
    attackerUnits: QidahenCombatUnit[],
    defenderUnits: QidahenCombatUnit[],
): { attackerUnits: QidahenCombatUnit[]; defenderUnits: QidahenCombatUnit[] } => {
    let nextAttackerUnits = attackerUnits;
    let nextDefenderUnits = defenderUnits;
    for (const modifier of pendingTargetAction.tacticModifiers ?? []) {
        if (!isTacticModifierActive(pendingTargetAction, modifier)) {
            continue;
        }
        const transferCount = modifier.convertEnemyTroopCount ?? 0;
        if (transferCount <= 0) {
            continue;
        }
        const transferResult = splitBattleUnitsByTransferredCount(
            modifier.side === 'attacker' ? nextDefenderUnits : nextAttackerUnits,
            modifier.troopKind,
            transferCount,
            modifier.targetTroopClass,
            modifier.targetPieceId,
        );
        if (modifier.side === 'defender' && pendingTargetAction.defenderFactionId !== 'neutral') {
            const factionId = pendingTargetAction.defenderFactionId;
            nextAttackerUnits = transferResult.remainingUnits;
            nextDefenderUnits = [...nextDefenderUnits,...transferResult.transferredUnits.map(unit=>({...unit,factionId}))];
            continue;
        }
        nextDefenderUnits = transferResult.remainingUnits;
        nextAttackerUnits = [
            ...nextAttackerUnits,
            ...transferResult.transferredUnits.map((unit) => ({
                ...unit,
                factionId: pendingTargetAction.attackerFactionId,
            })),
        ];
    }
    return { attackerUnits: nextAttackerUnits, defenderUnits: nextDefenderUnits };
};

const applyTacticUnitKindOverrides = (
    pendingTargetAction: QidahenPendingTargetAction,
    side: QidahenBattleUnitSide,
    units: QidahenCombatUnit[],
): QidahenCombatUnit[] => units.map((unit) => {
    const override = (pendingTargetAction.tacticModifiers ?? []).find((modifier) => (
        isTacticModifierActive(pendingTargetAction, modifier)
        && modifier.side === side
        && (modifier.targetTroopKind != null ? modifier.targetTroopKind === unit.troopKind : modifier.targetTroopClass === unit.troopClass)
        && modifier.treatAsTroopKind != null
    ));
    return override?.treatAsTroopKind
        ? {
            ...unit,
            troopKind: override.treatAsTroopKind,
        }
        : unit;
});

export const buildCommittedBattleUnits = (
    sourceRegion: Pick<QidahenCore['regions'][number], 'controller' | 'troops' | 'specialTroops'>,
    committedTroops: number,
    maxNonArtilleryTroops: number,
    movementProfileId?: string | null,
): QidahenCombatUnit[] => {
    const committedSpecialTroops = takeCommittedSpecialTroopStacks(sourceRegion, committedTroops, movementProfileId);
    const committedSpecialCount = getSpecialTroopCount({ specialTroops: committedSpecialTroops });
    const committedGenericTroops = Math.max(0, committedTroops - committedSpecialCount);
    const units = [
        ...buildStructuredCombatUnitsFromStacks(committedSpecialTroops).map((unit) => ({
            ...unit,
            level: clampTroopLevel(unit.level),
        })),
        ...(committedGenericTroops > 0
            ? [{
                level: 2,
                count: committedGenericTroops,
                troopKind: 'infantry' as const,
                troopClass: 'regular' as const,
                factionId: sourceRegion.controller === 'neutral' ? null : sourceRegion.controller,
                structured: false,
                pieceIds: [],
            }]
            : []),
    ];
    return takeBattleUnits(units, maxNonArtilleryTroops);
};

export const buildCommittedBattleUnitsFromForceCommitments = (
    state: QidahenCore,
    pendingTargetAction: QidahenPendingTargetAction,
    maxNonArtilleryTroops: number,
): QidahenCombatUnit[] => {
    const units = getQidahenBattleForceCommitments(pendingTargetAction)
        .flatMap((commitment): QidahenCombatUnit[] => {
            const sourceRegion = state.regions.find((region) => (
                !region.isLogicalRegion
                && region.id === commitment.sourceRegionId
            )) ?? null;
            const sourceSnapshot = sourceRegion
                ? getRegionSiegeAttackerForceSnapshot(
                    sourceRegion,
                    pendingTargetAction.attackerFactionId,
                ) ?? getNonSiegedCityActionSourceSnapshot(sourceRegion)
                : null;
            if (!sourceSnapshot) {
                return [];
            }
            const hasExactSelection = commitment.selectedSpecialPieceIds != null
                || commitment.selectedGenericTroops != null;
            const committedSpecialTroops = hasExactSelection
                ? collapseCompatPiecesToSpecialTroopStacks(
                    expandSpecialTroopStacksToCompatPieces(sourceSnapshot.specialTroops)
                        .filter((piece) => commitment.selectedSpecialPieceIds?.includes(piece.id)),
                )
                : takeCommittedSpecialTroopStacks(
                    sourceSnapshot,
                    commitment.committedTroops,
                    commitment.movementProfileId,
                );
            const committedSpecialCount = getSpecialTroopCount({
                specialTroops: committedSpecialTroops,
            });
            const committedGenericTroops = hasExactSelection
                ? Math.max(
                    0,
                    commitment.selectedGenericTroops
                        ?? commitment.committedTroops - committedSpecialCount,
                )
                : Math.max(0, commitment.committedTroops - committedSpecialCount);
            return [
                ...buildStructuredCombatUnitsFromStacks(committedSpecialTroops).map((unit) => ({
                    ...unit,
                    level: clampTroopLevel(unit.level),
                })),
                ...(committedGenericTroops > 0
                    ? [{
                        level: 2,
                        count: committedGenericTroops,
                        troopKind: 'infantry' as const,
                        troopClass: 'regular' as const,
                        factionId: pendingTargetAction.attackerFactionId,
                        structured: false,
                        pieceIds: [],
                    }]
                    : []),
            ];
        });
    return takeBattleUnits(units, maxNonArtilleryTroops);
};

const rollCombatUnit = (
    random: RandomFn,
    state: QidahenCore,
    pendingTargetAction: QidahenPendingTargetAction,
    unit: QidahenCombatUnit,
    phase: QidahenBattleRollPhase,
    cityBattle: boolean,
    side: QidahenBattleUnitSide,
): QidahenBattleRoll[] => {
    const rolls: QidahenBattleRoll[] = [];
    const effectiveLevel = getEffectiveCombatUnitLevel(state, pendingTargetAction, unit, side);
    const diceCountBonus = getBattleRollTacticDiceCountBonus(pendingTargetAction, unit, side)
        + getBattleRollArmamentDiceCountBonus(state, unit, phase, cityBattle, side);
    const rollCount = unit.count * Math.max(1, 1 + diceCountBonus);
    for (let index = 0; index < rollCount; index += 1) {
        const dieSides = getQidahenTroopDieSides(effectiveLevel);
        const raw = random.d(dieSides);
        const armamentBonus = getBattleRollArmamentBonus(state, unit, cityBattle, side);
        const tacticValueBonus = (pendingTargetAction.tacticModifiers ?? [])
            .filter(modifier => isTacticModifierActive(pendingTargetAction, modifier)
                && modifier.side === side && modifier.troopKind === unit.troopKind
                && (!modifier.targetPieceId || unit.pieceIds.includes(modifier.targetPieceId))
                && (!modifier.targetTokenId || !!modifier.targetPieceId || unit.appliedTacticModifierIds?.includes(modifier.id)))
            .reduce((sum, modifier) => sum + (modifier.rollValueBonus ?? 0), 0);
        const infantryTactic = unit.factionId === 'jin' && unit.troopKind === 'infantry' && hasActiveCharacter(state,'jin','jin-yanguli')
            && pendingTargetAction.tacticModifiers?.some(m=>m.side===side && m.label.includes('步兵') && isTacticModifierActive(pendingTargetAction,m));
        const characterBonus = getBattleRollCharacterBonus(state, unit) + (infantryTactic ? 1 : 0);
        const armoredValue = Math.max(0,raw + armamentBonus + characterBonus + tacticValueBonus);
        const melee = cityBattle && phase === 'melee' && unit.troopKind === 'cavalry' ? -1 : 0;
        const adjustedValue = Math.max(0, armoredValue + melee);
        const tacticValueDivisor = getBattleRollTacticValueDivisor(pendingTargetAction, unit, side);
        const value = tacticValueDivisor > 1
            ? Math.floor(adjustedValue / tacticValueDivisor)
            : adjustedValue;
        rolls.push({
            ...(unit.pieceIds[0] ? { pieceId: unit.pieceIds[0] } : {}),
            troopKind: unit.troopKind,
            level: effectiveLevel,
            ...(unit.level !== effectiveLevel ? { baseLevel: unit.level } : {}),
            ...(armamentBonus || characterBonus || tacticValueBonus || melee || tacticValueDivisor > 1 ? {
                modifiers: { armament: armamentBonus, character: characterBonus, tactic: tacticValueBonus, melee, divisor: tacticValueDivisor },
            } : {}),
            dieSides,
            raw,
            value,
        });
    }
    return rolls;
};

const formatBattleRolls = (rolls: QidahenBattleRoll[]): string => (
    rolls.length > 0
        ? rolls.map((roll) => roll.raw === roll.value ? String(roll.value) : `${roll.raw}->${roll.value}`).join('/')
        : '-'
);

const battlePhaseLabelById: Record<QidahenBattleRollPhase, string> = {
    artillery: '炮兵',
    cavalry: '骑兵',
    infantry: '步兵',
    melee: '骑步',
};

export function eiduKinds(state:QidahenCore,p:QidahenPendingTargetAction) {
    if ((p.attackerFactionId!=='jin' && p.defenderFactionId!=='jin') || !hasActiveCharacter(state,'jin','jin-eidu')) return [];
    const source = getPendingActionSourceForceSnapshot(state,p);
    const target = state.regions.find(r=>r.id===p.targetRuntimeRegionId);
    if(!source || !target)return [];
    const a=p.forceCommitments?.length?buildCommittedBattleUnitsFromForceCommitments(state,p,p.battleWidth)
        :buildCommittedBattleUnits(source,p.committedTroops,p.battleWidth,p.movementProfileId);
    const d=takeBattleUnits(buildCombatUnits(getPendingActionDefenderForceSnapshot(target,p,p.battleMode??'field')),p.battleWidth);
    return (['artillery','cavalry','infantry'] as const).filter(k=>(p.battleMode!=='city'||k==='artillery')
        && a.some(u=>u.troopKind===k) && d.some(u=>u.troopKind===k));
}

const getEiduPriorityPhase = (
    state: QidahenCore, pending: QidahenPendingTargetAction,
    attackerUnits: QidahenCombatUnit[],
    defenderUnits: QidahenCombatUnit[],
    cityBattle: boolean,
): {
    phase: Extract<QidahenBattleRollPhase, 'artillery' | 'cavalry' | 'infantry'>;
    side: QidahenBattleUnitSide;
    note: string;
} | null => {
    const attackerHasEidu = attackerUnits.some((unit) => unit.factionId === 'jin') && hasActiveCharacter(state, 'jin', 'jin-eidu');
    const defenderHasEidu = defenderUnits.some((unit) => unit.factionId === 'jin') && hasActiveCharacter(state, 'jin', 'jin-eidu');
    if (!attackerHasEidu && !defenderHasEidu) {
        return null;
    }

    const prioritySide: QidahenBattleUnitSide = attackerHasEidu ? 'attacker' : 'defender';
    const ownUnits = prioritySide === 'attacker' ? attackerUnits : defenderUnits;
    const enemyUnits = prioritySide === 'attacker' ? defenderUnits : attackerUnits;
    const candidatePhases: Array<Extract<QidahenBattleRollPhase, 'artillery' | 'cavalry' | 'infantry'>> = cityBattle
        ? ['artillery']
        : ['artillery', 'cavalry', 'infantry'];

    const candidates = candidatePhases.filter(phase=>ownUnits.some(u=>u.troopKind===phase)
        && enemyUnits.some(u=>u.troopKind===phase));
    const phase = pending.eidu ?? (candidates.length===1?candidates[0]:undefined);
    const bestCandidate = phase && candidates.includes(phase) ? {phase} : null;

    if (!bestCandidate) {
        return null;
    }

    return {
        phase: bestCandidate.phase,
        side: prioritySide,
        note: `额亦都指定${getQidahenTroopKindLabel(bestCandidate.phase)}先掷`,
    };
};

const getTacticPriorityPhase = (
    side: QidahenBattleUnitSide,
    pendingTargetAction: QidahenPendingTargetAction,
    attackerUnits: QidahenCombatUnit[],
    defenderUnits: QidahenCombatUnit[],
    cityBattle: boolean,
): {
    phase: Extract<QidahenBattleRollPhase, 'artillery' | 'cavalry' | 'infantry'>;
    side: QidahenBattleUnitSide;
    note: string;
} | null => {
    if (cityBattle) {
        return null;
    }
    const priorityModifier = (pendingTargetAction.tacticModifiers ?? [])
        .find((modifier) => (
            isTacticModifierActive(pendingTargetAction, modifier)
            && modifier.side === side
            && modifier.priorityRoll
            && !(pendingTargetAction.tacticModifiers ?? []).some((cancellingModifier) => (
                isTacticModifierActive(pendingTargetAction, cancellingModifier)
                && cancellingModifier.side !== modifier.side
                && cancellingModifier.cancelEnemyPrioritySourceCardDefIds?.includes(modifier.sourceCardDefId ?? '')
            ))
            && modifier.troopKind !== 'artillery'
            && (modifier.side === 'attacker'
                ? attackerUnits.some((unit) => unit.troopKind === modifier.troopKind)
                    && defenderUnits.some((unit) => unit.troopKind === modifier.troopKind)
                : defenderUnits.some((unit) => unit.troopKind === modifier.troopKind)
                    && attackerUnits.some((unit) => unit.troopKind === modifier.troopKind))
        ));
    if (!priorityModifier) {
        return null;
    }
    return {
        phase: priorityModifier.troopKind,
        side: priorityModifier.side,
        note: `${priorityModifier.label}指定${getQidahenTroopKindLabel(priorityModifier.troopKind)}先掷`,
    };
};

const isPrioritySourceCancelledByEnemyModifier = (
    pendingTargetAction: QidahenPendingTargetAction,
    side: QidahenBattleUnitSide,
    sourceCardDefId: string,
): boolean => (pendingTargetAction.tacticModifiers ?? []).some((modifier) => (
    isTacticModifierActive(pendingTargetAction, modifier)
    && modifier.side !== side
    && modifier.cancelEnemyPrioritySourceCardDefIds?.includes(sourceCardDefId)
));

const isRollAsPhaseSourceCancelledByEnemyModifier = (
    pendingTargetAction: QidahenPendingTargetAction,
    side: QidahenBattleUnitSide,
    sourceCardDefId: string,
): boolean => (pendingTargetAction.tacticModifiers ?? []).some((modifier) => (
    isTacticModifierActive(pendingTargetAction, modifier)
    && modifier.side !== side
    && modifier.cancelEnemyRollAsPhaseSourceCardDefIds?.includes(sourceCardDefId)
));

const hasCavalryFirearmPriority = (
    state: QidahenCore,
    units: QidahenCombatUnit[],
): boolean => units.some((unit) => (
    unit.structured
    && unit.factionId === 'ming'
    && unit.troopKind === 'cavalry'
    && (
        hasArmamentSourceCard(
            state,
            unit.factionId,
            'cavalry-firearm',
            CAVALRY_FIREARM_CARD_DEF_ID,
        )
        || (
            getArmamentLevel(state, unit.factionId, 'cavalry-firearm') > 0
            && !hasArmamentSourceCard(
                state,
                unit.factionId,
                'cavalry-firearm',
                FINE_STEEL_SABER_CARD_DEF_ID,
            )
        )
    )
));

const hasLinkedMusketsPriority = (
    state: QidahenCore,
    units: QidahenCombatUnit[],
): boolean => units.some((unit) => (
    unit.structured
    && unit.factionId === 'ming'
    && unit.troopKind === 'infantry'
    && (
        hasArmamentSourceCard(
            state,
            unit.factionId,
            'long-barreled-musket',
            LINKED_MUSKETS_CARD_DEF_ID,
        )
        || getArmamentLevel(state, unit.factionId, 'long-barreled-musket') > 0
    )
));

const getArmamentPriorityPhase = (
    state: QidahenCore,
    pendingTargetAction: QidahenPendingTargetAction,
    attackerUnits: QidahenCombatUnit[],
    defenderUnits: QidahenCombatUnit[],
    cityBattle: boolean,
): {
    phase: QidahenBattleRollPhase;
    side: QidahenBattleUnitSide;
    note: string;
} | null => {
    if (cityBattle) {
        if (hasLinkedMusketsPriority(state, attackerUnits)) return { phase: 'melee', side: 'attacker', note: '长管火铳指定肉搏先掷' };
        if (hasLinkedMusketsPriority(state, defenderUnits)) return { phase: 'melee', side: 'defender', note: '长管火铳指定肉搏先掷' };
        return null;
    }
    const bothSidesHaveCavalry = attackerUnits.some((unit) => unit.troopKind === 'cavalry')
        && defenderUnits.some((unit) => unit.troopKind === 'cavalry');
    if (
        bothSidesHaveCavalry
        && hasCavalryFirearmPriority(state, attackerUnits)
        && !isPrioritySourceCancelledByEnemyModifier(pendingTargetAction, 'attacker', CAVALRY_FIREARM_CARD_DEF_ID)
    ) {
        return {
            phase: 'cavalry',
            side: 'attacker',
            note: '骑兵火器指定骑兵先掷',
        };
    }
    if (
        bothSidesHaveCavalry
        && hasCavalryFirearmPriority(state, defenderUnits)
        && !isPrioritySourceCancelledByEnemyModifier(pendingTargetAction, 'defender', CAVALRY_FIREARM_CARD_DEF_ID)
    ) {
        return {
            phase: 'cavalry',
            side: 'defender',
            note: '骑兵火器指定骑兵先掷',
        };
    }
    const bothSidesHaveInfantry = attackerUnits.some((unit) => unit.troopKind === 'infantry')
        && defenderUnits.some((unit) => unit.troopKind === 'infantry');
    if (
        bothSidesHaveInfantry
        && hasLinkedMusketsPriority(state, attackerUnits)
    ) {
        return {
            phase: 'infantry',
            side: 'attacker',
            note: '长管火铳指定步兵先掷',
        };
    }
    if (
        bothSidesHaveInfantry
        && hasLinkedMusketsPriority(state, defenderUnits)
    ) {
        return {
            phase: 'infantry',
            side: 'defender',
            note: '长管火铳指定步兵先掷',
        };
    }
    return null;
};

const getTacticRollAsPhaseModifiers = (
    pendingTargetAction: QidahenPendingTargetAction,
    side: QidahenBattleUnitSide,
    troopKind?: QidahenTroopKind,
    phase?: QidahenBattleRollPhase,
) => (
    (pendingTargetAction.tacticModifiers ?? [])
        .filter((modifier) => (
            isTacticModifierActive(pendingTargetAction, modifier)
            && modifier.side === side
            && (!troopKind || modifier.troopKind === troopKind)
            && modifier.rollAsPhase
            && modifier.rollAsPhase !== modifier.troopKind
            && (!phase || modifier.rollAsPhase === phase)
            && !isRollAsPhaseSourceCancelledByEnemyModifier(
                pendingTargetAction,
                side,
                modifier.sourceCardDefId ?? '',
            )
        ))
);

const buildBattleStageUnits = (
    pendingTargetAction: QidahenPendingTargetAction,
    units: QidahenCombatUnit[],
    phase: QidahenBattleRollPhase,
    side: QidahenBattleUnitSide,
    cityBattle: boolean,
): QidahenCombatUnit[] => {
    const acceptsNativePhase = (unit: QidahenCombatUnit) => (
        phase === 'melee'
            ? unit.troopKind === 'cavalry' || unit.troopKind === 'infantry'
            : unit.troopKind === phase
    );
    let nativeUnits = units.filter(acceptsNativePhase);
    if (cityBattle || phase === 'melee') {
        return nativeUnits;
    }

    for (const modifier of getTacticRollAsPhaseModifiers(pendingTargetAction, side, phase)) {
        nativeUnits = splitBattleUnitsByTransferredCount(
            nativeUnits,
            phase,
            Math.max(1, modifier.rollUnitCount ?? 1),
            undefined,
            modifier.targetPieceId,
        ).remainingUnits;
    }

    let availableRollAsUnits = units;
    const rollAsUnits = getTacticRollAsPhaseModifiers(pendingTargetAction, side, undefined, phase)
        .flatMap((modifier) => {
            const split = splitBattleUnitsByTransferredCount(
                availableRollAsUnits,
                modifier.troopKind,
                Math.max(1, modifier.rollUnitCount ?? 1),
                undefined,
                modifier.targetPieceId,
            );
            availableRollAsUnits = split.remainingUnits;
            return split.transferredUnits.map((unit) => ({
                ...unit,
                appliedTacticModifierIds: [
                    ...(unit.appliedTacticModifierIds ?? []),
                    modifier.id,
                ],
            }));
        });

    return [...nativeUnits, ...rollAsUnits];
};

interface DamageCursor {
    choices: Record<string, string>;
    dice: number[];
    next?: QidahenDamageChoice;
}

const resolveHits = (
    state: QidahenCore, pending: QidahenPendingTargetAction, units: QidahenCombatUnit[], total: number, side: QidahenBattleUnitSide,
    phase: QidahenBattleRollPhase, cursor: DamageCursor,
) => {
    const defenseOf = (unit: QidahenCombatUnit) => {
    const armor = unit.troopKind === 'infantry' ? getArmamentLevel(state, unit.factionId, 'infantry-armor')
        : unit.troopKind === 'cavalry' ? getArmamentLevel(state, unit.factionId, 'cavalry-armor') : 0;
    const tacticDefense = (pending.tacticModifiers ?? []).filter(modifier => isTacticModifierActive(pending, modifier)
        && modifier.side === side && modifier.troopKind === unit.troopKind)
        .reduce((sum, modifier) => sum + (modifier.defenseBonus ?? 0), 0);
    return unit.troopKind === 'artillery' ? 4 : Math.max(1, 3 + armor + tacticDefense);
    };
    return consumeQidahenBattleRollTotal(units, total, defenseOf,
        pending.tacticModifiers?.some(modifier => modifier.side === side && modifier.casualtyPriority === 'artillery-first'),
        (tied, remaining, point) => {
            const factionId = side === 'attacker' ? pending.attackerFactionId : pending.defenderFactionId;
            const key = [phase, side, point].join(':');
            const picked = tied.find(unit => unit.pieceIds[0] && unit.pieceIds[0] === cursor.choices[key]);
            if (picked) return picked;
            // 完全等价的同堆兵不打断掷骰。不同兵种、兵源、战术目标必须交还受损者。
            const variants = new Set(tied.map(u => [u.troopKind, u.troopClass, u.factionId, u.appliedTacticModifierIds,
                pending.forceCommitments?.find(f => f.selectedSpecialPieceIds?.includes(u.pieceIds[0]))?.sourceRegionId,
                pending.tacticModifiers?.some(m => m.targetPieceId === u.pieceIds[0])].join('/')));
            if (!cursor.next && pending.battleStep === 'tactics' && factionId !== 'neutral'
                && variants.size > 1 && tied.every(u => u.pieceIds[0])) {
                cursor.next = { key, factionId, phase, remaining, choices: cursor.choices, dice: [...cursor.dice],
                    candidates: tied.map(u => ({pieceId:u.pieceIds[0], troopKind:u.troopKind, level:u.level, defense:defenseOf(u)})) };
            }
            return tied[0];
        });
};

const rollBattleStage = (
    random: RandomFn,
    state: QidahenCore,
    pendingTargetAction: QidahenPendingTargetAction,
    phase: QidahenBattleRollPhase,
    attackerUnits: QidahenCombatUnit[],
    defenderUnits: QidahenCombatUnit[],
    cityBattle: boolean,
    cursor: DamageCursor,
    battlePriority: { phase: QidahenBattleRollPhase; side: QidahenBattleUnitSide; note: string } | null,
    plundering: boolean,
) => {
    const stageAttackerUnits = plundering ? [] : buildBattleStageUnits(pendingTargetAction, takeBattleUnits(attackerUnits, pendingTargetAction.battleWidth), phase, 'attacker', cityBattle);
    const stageDefenderUnits = buildBattleStageUnits(pendingTargetAction, takeBattleUnits(defenderUnits, pendingTargetAction.battleWidth), phase, 'defender', cityBattle);
    // 蓟镇火炮只参加炮击，不占关内名额，也不承受关内战损。
    const reserve = cityBattle && phase === 'artillery' ? getPassReserve(state, pendingTargetAction) : null;
    const support = reserve ? buildStructuredCombatUnitsFromStacks(reserve.specialTroops.filter(s => s.troopKind === 'artillery')) : [];
    stageDefenderUnits.push(...support);
    let attackerRolls: QidahenBattleRoll[] = [];
    let defenderRolls: QidahenBattleRoll[] = [];

    if (battlePriority?.phase === phase) {
        if (battlePriority.side === 'attacker') {
            attackerRolls = stageAttackerUnits.flatMap((unit) => rollCombatUnit(random, state, pendingTargetAction, unit, phase, cityBattle, 'attacker'));
            const damagedDefenderUnits = resolveHits(state, pendingTargetAction, defenderUnits,
                attackerRolls.reduce((sum, roll) => sum + roll.value, 0), 'defender', phase, cursor).units.filter((unit) => unit.level > 0);
            const preventedDefenderUnits = buildBattleStageUnits(pendingTargetAction, takeBattleUnits(damagedDefenderUnits, pendingTargetAction.battleWidth), phase, 'defender', cityBattle);
            if (!cursor.next) defenderRolls = [...preventedDefenderUnits, ...support].flatMap((unit) => rollCombatUnit(random, state, pendingTargetAction, unit, phase, cityBattle, 'defender'));
        } else {
            defenderRolls = stageDefenderUnits.flatMap((unit) => rollCombatUnit(random, state, pendingTargetAction, unit, phase, cityBattle, 'defender'));
            const damagedAttackerUnits = resolveHits(state, pendingTargetAction, attackerUnits,
                defenderRolls.reduce((sum, roll) => sum + roll.value, 0), 'attacker', phase, cursor).units.filter((unit) => unit.level > 0);
            const preventedAttackerUnits = buildBattleStageUnits(pendingTargetAction, takeBattleUnits(damagedAttackerUnits, pendingTargetAction.battleWidth), phase, 'attacker', cityBattle);
            if (!cursor.next) attackerRolls = preventedAttackerUnits.flatMap((unit) => rollCombatUnit(random, state, pendingTargetAction, unit, phase, cityBattle, 'attacker'));
        }
    } else {
        attackerRolls = stageAttackerUnits
            .flatMap((unit) => rollCombatUnit(random, state, pendingTargetAction, unit, phase, cityBattle, 'attacker'));
        defenderRolls = stageDefenderUnits
            .flatMap((unit) => rollCombatUnit(random, state, pendingTargetAction, unit, phase, cityBattle, 'defender'));
    }
    const attackerTotal = attackerRolls.reduce((sum, roll) => sum + roll.value, 0);
    const defenderTotal = defenderRolls.reduce((sum, roll) => sum + roll.value, 0);
    const hitDefenders = resolveHits(state, pendingTargetAction, defenderUnits, attackerTotal, 'defender', phase, cursor);
    const hitAttackers = resolveHits(state, pendingTargetAction, attackerUnits, defenderTotal, 'attacker', phase, cursor);

    return {
        phase,
        attackerRolls,
        defenderRolls,
        attackerTotal,
        defenderTotal,
        hitDefenders, hitAttackers,
        blockedBy: { attacker: hitDefenders.blockedBy, defender: hitAttackers.blockedBy },
        defensesPaid: { attacker: hitDefenders.defenses, defender: hitAttackers.defenses },
        attackerDamage: hitDefenders.damage,
        defenderDamage: hitAttackers.damage,
        priorityNote: battlePriority?.phase === phase ? battlePriority.note : null,
    };
};

const buildBattleRollSummary = (stages: QidahenBattleRolls['stages'], cityBattle: boolean): string => {
    const stageTexts = stages.map((stage) => (
        `${battlePhaseLabelById[stage.phase]}${stage.priorityNote ? `(${stage.priorityNote})` : ''} 攻${formatBattleRolls(stage.attackerRolls)}=${stage.attackerTotal}/守${formatBattleRolls(stage.defenderRolls)}=${stage.defenderTotal}`
    ));
    const attackerDamage = stages.reduce((sum, stage) => sum + stage.attackerDamage, 0);
    const defenderDamage = stages.reduce((sum, stage) => sum + stage.defenderDamage, 0);
    return `战斗掷骰（${cityBattle ? '城战' : '野战'}）：${stageTexts.join('；')}。攻方造成 ${attackerDamage} 损伤，守方造成 ${defenderDamage} 损伤。`;
};

export const createQidahenStructuredBattleRolls = (
    state: QidahenCore,
    pendingTargetAction: QidahenPendingTargetAction,
    random: RandomFn,
    options: QidahenStructuredBattleRollOptions,
): QidahenBattleRolls | null => {
    if (options.defenderCavalryEvasion) {
        return null;
    }
    if (pendingTargetAction.actionId !== 'raid' && pendingTargetAction.actionId !== 'wheel-dispatch' && pendingTargetAction.actionId !== 'drive-tiger') {
        return null;
    }

    const sourceRegion = getPendingActionSourceForceSnapshot(state, pendingTargetAction);
    const targetRegion = state.regions.find((region) => !region.isLogicalRegion && region.id === pendingTargetAction.targetRuntimeRegionId) ?? null;
    if (!sourceRegion || !targetRegion) {
        return null;
    }

    const battleMode = resolvePendingBattleMode(pendingTargetAction, targetRegion, options);
    const targetBattleRegion = getPendingActionDefenderForceSnapshot(targetRegion, pendingTargetAction, battleMode);
    const effectiveDefenderTroops = getEffectivePendingDefenderTroops(targetRegion, pendingTargetAction, battleMode);
    const neutralGarrison = targetBattleRegion.controller === 'neutral' && targetBattleRegion.troops === 0
        ? effectiveDefenderTroops : 0;
    const hasStructuredTroops = neutralGarrison > 0 || sourceRegion.specialTroops.length > 0 || targetBattleRegion.specialTroops.length > 0;
    if (!hasStructuredTroops) {
        return null;
    }

    const baseAttackerUnits = pendingTargetAction.forceCommitments?.length
        ? buildCommittedBattleUnitsFromForceCommitments(
            state,
            pendingTargetAction,
            Number.MAX_SAFE_INTEGER,
        )
        : buildCommittedBattleUnits(
            sourceRegion,
            pendingTargetAction.committedTroops,
            Number.MAX_SAFE_INTEGER,
            pendingTargetAction.movementProfileId,
        );
    const baseDefenderUnits = buildCombatUnits(targetBattleRegion);
    // 侵犯中立时，人口产生的临时守军也要参与阶段投骰、承伤和胜负判定。
    if (neutralGarrison > 0) baseDefenderUnits.push({
        level: 2, count: neutralGarrison,
        troopKind: hasQidahenHorseSymbol(targetRegion.id) ? 'cavalry' : 'infantry',
        troopClass: 'regular', factionId: null, structured: false, pieceIds: [],
    });
    const transferredUnits = applyTacticUnitTransfers(
        pendingTargetAction,
        baseAttackerUnits,
        baseDefenderUnits,
    );
    let attackerUnits = applyTacticUnitKindOverrides(
        pendingTargetAction,
        'attacker',
        transferredUnits.attackerUnits,
    );
    let defenderUnits = applyTacticUnitKindOverrides(
        pendingTargetAction,
        'defender',
        transferredUnits.defenderUnits,
    );
    if (attackerUnits.length === 0 && defenderUnits.length === 0) {
        return null;
    }

    const individualUnits = (units: QidahenCombatUnit[]) => units.flatMap((unit) => (
        Array.from({ length: unit.count }, (_, index) => ({
            ...unit, count: 1, pieceIds: unit.pieceIds[index] ? [unit.pieceIds[index]] : [],
        }))
    ));
    attackerUnits = individualUnits(attackerUnits);
    defenderUnits = individualUnits(defenderUnits);

    const cityBattle = battleMode === 'city';
    // 劫掠骑兵只承受炮击与骑兵反击，未参与的步炮留在出发地。
    const plundering = options.attackerCavalryPlunder && !cityBattle;
    if (plundering) attackerUnits = attackerUnits.filter(unit => unit.troopKind === 'cavalry');
    const protectedRaid = plundering && pendingTargetAction.tacticModifiers?.some(modifier =>
        modifier.side === 'attacker' && modifier.cavalryPlunderCounterDamageDisabled);
    const phases: QidahenBattleRollPhase[] = protectedRaid ? [] : plundering ? ['artillery', 'cavalry'] : cityBattle
        ? ['artillery', 'melee']
        : ['artillery', 'cavalry', 'infantry'];
    const priorities = [
        getTacticPriorityPhase('attacker',pendingTargetAction,attackerUnits,defenderUnits,cityBattle),
        getTacticPriorityPhase('defender',pendingTargetAction,attackerUnits,defenderUnits,cityBattle),
        getArmamentPriorityPhase(state, pendingTargetAction, attackerUnits, defenderUnits, cityBattle),
        getEiduPriorityPhase(state, pendingTargetAction, attackerUnits, defenderUnits, cityBattle),
    ];
    const previousChoice = pendingTargetAction.damageChoice;
    const cursor: DamageCursor = { choices: {...previousChoice?.choices}, dice: [] };
    if (previousChoice && options.casualtyPieceId) cursor.choices[previousChoice.key] = options.casualtyPieceId;
    const replay: RandomFn = { ...random, d: sides => {
        const value = previousChoice?.dice[cursor.dice.length] ?? random.d(sides);
        cursor.dice.push(value);
        return value;
    } };
    const stages: QidahenBattleRolls['stages'] = [];
    for (const phase of phases) {
        const livingAttackers = attackerUnits.filter((unit) => unit.level > 0);
        const livingDefenders = defenderUnits.filter((unit) => unit.level > 0);
        if (!livingAttackers.some((unit) => unit.troopKind !== 'artillery')
            || (!plundering && !livingDefenders.some((unit) => unit.troopKind !== 'artillery'))) break;
        const priority = priorities.find(p=>p?.phase===phase);
        const battlePriority = priority && !priorities.some(p=>p?.phase===phase && p.side!==priority.side)
            ? priority : null;
        const { hitAttackers, hitDefenders, ...stage } = rollBattleStage(replay, state, pendingTargetAction,
            phase, livingAttackers, livingDefenders, cityBattle, cursor, plundering ? null : battlePriority, plundering);
        if (cursor.next) break;
        const previous = [...attackerUnits, ...defenderUnits];
        attackerUnits = attackerUnits.map(u => u.level > 0 ? hitAttackers.units.shift()! : u);
        defenderUnits = defenderUnits.map(u => u.level > 0 ? hitDefenders.units.shift()! : u);
        if (stage.attackerRolls.length || stage.defenderRolls.length) {
            const losses = Object.fromEntries([...attackerUnits, ...defenderUnits].flatMap((unit, i) =>
                unit.pieceIds[0] && unit.level < previous[i].level ? [[unit.pieceIds[0], unit.level]] : []));
            stages.push({ ...stage, losses });
        }
    }
    const attackerDamage = stages.reduce((sum, stage) => sum + stage.attackerDamage, 0);
    const defenderDamage = stages.reduce((sum, stage) => sum + stage.defenderDamage, 0);

    const originalSide = (own: QidahenCombatUnit[], base: QidahenCombatUnit[]) => {
        const ids = new Set(base.flatMap(u=>u.pieceIds));
        return own.filter(u=>!u.pieceIds.length).concat([...attackerUnits,...defenderUnits].filter(u=>ids.has(u.pieceIds[0])));
    };
    const originalAttack = originalSide(attackerUnits,baseAttackerUnits);
    const originalDefense = originalSide(defenderUnits,baseDefenderUnits);
    return {
        ...(cursor.next ? { damageChoice: cursor.next } : {}),
        cityBattle,
        stages,
        attackerDamage,
        defenderDamage,
        attackerMorale: {
            remainingLevels: Object.fromEntries(originalAttack.flatMap((unit) => unit.pieceIds.map((id) => [id, unit.level]))),
            destroyedTroops: originalAttack.filter((unit) => unit.level <= 0).length,
            survivingCombatTroops: attackerUnits.filter((unit) => unit.level > 0 && unit.troopKind !== 'artillery').length,
        },
        defenderMorale: {
            remainingLevels: Object.fromEntries(originalDefense.flatMap((unit) => unit.pieceIds.map((id) => [id, unit.level]))),
            destroyedTroops: originalDefense.filter((unit) => unit.level <= 0).length,
            survivingCombatTroops: defenderUnits.filter((unit) => unit.level > 0 && unit.troopKind !== 'artillery').length,
        },
        summary: buildBattleRollSummary(stages, cityBattle),
    };
};
