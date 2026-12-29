import type { MageWarsArenaObjectState } from './core-types';

export type MageWarsTemporaryTraitGrantId = 'swift' | 'teleportMovement' | 'elusive' | 'flyingThisAction';

export type MageWarsTemporaryTraitId =
    | MageWarsTemporaryTraitGrantId
    | 'swiftFreeMove'
    | 'movedThisAction'
    | 'hinderedThisAction'
    | 'quickActionAfterMove'
    | 'charge'
    | 'meleeDice'
    | 'armor'
    | 'vampiric'
    | 'pierce'
    | 'unavoidable'
    | 'knockedDown'
    | 'battleFury'
    | 'elusive';

export interface MageWarsTemporaryTraitGain {
    grants?: readonly MageWarsTemporaryTraitGrantId[];
    chargeDiceModifier?: number;
    meleeDiceModifier?: number;
    meleeDiceModifierUntilRoundNumber?: number;
    armorModifier?: number;
    armorModifierUntilRoundNumber?: number;
    vampiricNextMelee?: boolean;
    nextMeleePierceModifier?: number;
    nextMeleeUnavoidable?: boolean;
    knockedDown?: boolean;
    battleFuryRoundNumber?: number;
}

export interface MageWarsTemporaryTraitReader {
    temporaryTraits?: MageWarsArenaObjectState['temporaryTraits'];
}

export function hasTemporarySwift(reader: MageWarsTemporaryTraitReader): boolean {
    return reader.temporaryTraits?.swift === true;
}

export function hasTemporaryTeleportMovement(reader: MageWarsTemporaryTraitReader): boolean {
    return reader.temporaryTraits?.teleportMovement === true;
}

export function hasTemporaryElusive(reader: MageWarsTemporaryTraitReader): boolean {
    return reader.temporaryTraits?.elusive === true;
}

export function hasTemporarySwiftFreeMoveUsed(reader: MageWarsTemporaryTraitReader): boolean {
    return reader.temporaryTraits?.freeMoveUsedThisAction === true;
}

export function hasTemporaryMovedThisAction(reader: MageWarsTemporaryTraitReader): boolean {
    return reader.temporaryTraits?.movedThisAction === true;
}

export function hasTemporaryQuickActionAfterMove(reader: MageWarsTemporaryTraitReader): boolean {
    return reader.temporaryTraits?.quickActionAfterMoveAvailable === true;
}

export function hasTemporaryHinderedThisAction(reader: MageWarsTemporaryTraitReader): boolean {
    return reader.temporaryTraits?.hinderedThisAction === true;
}

export function getTemporaryChargeDiceModifier(reader: MageWarsTemporaryTraitReader): number {
    return reader.temporaryTraits?.chargeDiceModifier ?? 0;
}

export function getTemporaryMeleeDiceModifier(reader: MageWarsTemporaryTraitReader): number {
    return reader.temporaryTraits?.meleeDiceModifier ?? 0;
}

export function getTemporaryArmorModifier(reader: MageWarsTemporaryTraitReader): number {
    return reader.temporaryTraits?.armorModifier ?? 0;
}

export function getTemporaryNextMeleePierceModifier(reader: MageWarsTemporaryTraitReader): number {
    return reader.temporaryTraits?.nextMeleePierceModifier ?? 0;
}

export function hasTemporaryNextMeleeUnavoidable(reader: MageWarsTemporaryTraitReader): boolean {
    return reader.temporaryTraits?.nextMeleeUnavoidable === true;
}

export function hasTemporaryVampiricNextMelee(reader: MageWarsTemporaryTraitReader): boolean {
    return reader.temporaryTraits?.vampiricNextMelee === true;
}

export function getTemporaryTraitIdsForTurnCleanup(
    reader: MageWarsTemporaryTraitReader,
    turnNumber: number,
): MageWarsTemporaryTraitId[] {
    const traitIds: MageWarsTemporaryTraitId[] = [];
    if (hasTemporarySwift(reader)) traitIds.push('swift');
    if (hasTemporaryTeleportMovement(reader)) traitIds.push('teleportMovement');
    if (hasTemporaryElusive(reader)) traitIds.push('elusive');
    if (hasTemporarySwiftFreeMoveUsed(reader)) traitIds.push('swiftFreeMove');
    if (hasTemporaryMovedThisAction(reader)) traitIds.push('movedThisAction');
    if (hasTemporaryHinderedThisAction(reader)) traitIds.push('hinderedThisAction');
    if (hasTemporaryQuickActionAfterMove(reader)) traitIds.push('quickActionAfterMove');
    if (getTemporaryChargeDiceModifier(reader) > 0) traitIds.push('charge');
    if (
        getTemporaryMeleeDiceModifier(reader) > 0
        && reader.temporaryTraits?.meleeDiceModifierUntilRoundNumber !== turnNumber
    ) {
        traitIds.push('meleeDice');
    }
    if (
        getTemporaryArmorModifier(reader) > 0
        && reader.temporaryTraits?.armorModifierUntilRoundNumber !== turnNumber
    ) {
        traitIds.push('armor');
    }
    if (hasTemporaryVampiricNextMelee(reader)) traitIds.push('vampiric');
    if (getTemporaryNextMeleePierceModifier(reader) > 0) traitIds.push('pierce');
    if (hasTemporaryNextMeleeUnavoidable(reader)) traitIds.push('unavoidable');
    if (
        reader.temporaryTraits?.battleFuryRoundNumber !== undefined
        && reader.temporaryTraits.battleFuryRoundNumber !== turnNumber
    ) traitIds.push('battleFury');
    return traitIds;
}

function hasTemporaryTraits(temporaryTraits: NonNullable<MageWarsArenaObjectState['temporaryTraits']>): boolean {
    return Object.keys(temporaryTraits).length > 0;
}

function withTemporaryTraits<T extends MageWarsTemporaryTraitReader>(
    object: T,
    temporaryTraits: MageWarsArenaObjectState['temporaryTraits'],
): T {
    return {
        ...object,
        temporaryTraits: temporaryTraits && hasTemporaryTraits(temporaryTraits)
            ? temporaryTraits
            : undefined,
    };
}

export function applyTemporaryTraitGain<T extends MageWarsTemporaryTraitReader>(
    object: T,
    gain: MageWarsTemporaryTraitGain,
): T {
    const temporaryTraits = { ...object.temporaryTraits };
    if (gain.grants?.includes('flyingThisAction')) temporaryTraits.flyingThisAction = true;
    if (gain.grants?.includes('swift')) {
        temporaryTraits.swift = true;
    }
    if (gain.grants?.includes('teleportMovement')) {
        temporaryTraits.teleportMovement = true;
    }
    if (gain.grants?.includes('elusive')) {
        temporaryTraits.elusive = true;
    }
    if ((gain.chargeDiceModifier ?? 0) > 0) {
        temporaryTraits.chargeDiceModifier = Math.max(
            object.temporaryTraits?.chargeDiceModifier ?? 0,
            gain.chargeDiceModifier ?? 0,
        );
    }
    if ((gain.meleeDiceModifier ?? 0) > 0) {
        temporaryTraits.meleeDiceModifier = Math.max(
            object.temporaryTraits?.meleeDiceModifier ?? 0,
            gain.meleeDiceModifier ?? 0,
        );
        if (gain.meleeDiceModifierUntilRoundNumber !== undefined) {
            temporaryTraits.meleeDiceModifierUntilRoundNumber = Math.max(
                object.temporaryTraits?.meleeDiceModifierUntilRoundNumber ?? 0,
                gain.meleeDiceModifierUntilRoundNumber,
            );
        }
    }
    if ((gain.armorModifier ?? 0) > 0) {
        temporaryTraits.armorModifier = Math.max(
            object.temporaryTraits?.armorModifier ?? 0,
            gain.armorModifier ?? 0,
        );
        if (gain.armorModifierUntilRoundNumber !== undefined) {
            temporaryTraits.armorModifierUntilRoundNumber = Math.max(
                object.temporaryTraits?.armorModifierUntilRoundNumber ?? 0,
                gain.armorModifierUntilRoundNumber,
            );
        }
    }
    if (gain.vampiricNextMelee === true) {
        temporaryTraits.vampiricNextMelee = true;
    }
    if ((gain.nextMeleePierceModifier ?? 0) > 0) {
        temporaryTraits.nextMeleePierceModifier = Math.max(
            object.temporaryTraits?.nextMeleePierceModifier ?? 0,
            gain.nextMeleePierceModifier ?? 0,
        );
    }
    if (gain.nextMeleeUnavoidable === true) {
        temporaryTraits.nextMeleeUnavoidable = true;
    }
    if (gain.knockedDown) temporaryTraits.knockedDown = true;
    if (gain.battleFuryRoundNumber !== undefined) {
        delete temporaryTraits.battleFuryConsumed;
        temporaryTraits.battleFuryRoundNumber = gain.battleFuryRoundNumber;
        temporaryTraits.battleFuryExtraAttackAvailable = false;
    }

    return withTemporaryTraits(object, temporaryTraits);
}

export function applyObjectAbilityTemporaryGrants(
    object: MageWarsArenaObjectState,
    grants: readonly MageWarsTemporaryTraitGrantId[] | undefined,
): MageWarsArenaObjectState {
    if (!grants?.length) return object;
    const granted = applyTemporaryTraitGain(object, { grants });
    return withTemporaryTraits(granted, {
        ...granted.temporaryTraits,
        freeMoveUsedThisAction: false,
    });
}

export function applyMovementTemporaryTraits<T extends MageWarsTemporaryTraitReader>(
    object: T,
    options: {
        actionCost?: 'normal' | 'none' | 'standard';
        isTeleportMove: boolean;
    },
): T {
    return withTemporaryTraits(object, {
        ...object.temporaryTraits,
        ...(options.actionCost === 'none' ? { freeMoveUsedThisAction: true } : {}),
        ...(!options.isTeleportMove ? { movedThisAction: true } : {}),
        ...(options.actionCost !== 'none' && !options.isTeleportMove
            ? { quickActionAfterMoveAvailable: true }
            : {}),
    });
}

export function clearTemporaryTraits<T extends MageWarsTemporaryTraitReader>(
    object: T,
    traitIds?: readonly MageWarsTemporaryTraitId[],
): T {
    if (!object.temporaryTraits) return object;
    if (!traitIds?.length) {
        const { temporaryTraits: _temporaryTraits, ...nextObject } = object;
        return nextObject as T;
    }

    const nextTraits = { ...object.temporaryTraits };
    for (const traitId of traitIds) {
        switch (traitId) {
            case 'flyingThisAction':
                delete nextTraits.flyingThisAction;
                break;
            case 'swift':
                delete nextTraits.swift;
                break;
            case 'teleportMovement':
                delete nextTraits.teleportMovement;
                break;
            case 'elusive':
                delete nextTraits.elusive;
                break;
            case 'swiftFreeMove':
                delete nextTraits.freeMoveUsedThisAction;
                break;
            case 'movedThisAction':
                delete nextTraits.movedThisAction;
                break;
            case 'hinderedThisAction':
                delete nextTraits.hinderedThisAction;
                break;
            case 'quickActionAfterMove':
                delete nextTraits.quickActionAfterMoveAvailable;
                break;
            case 'charge':
                delete nextTraits.chargeDiceModifier;
                break;
            case 'meleeDice':
                delete nextTraits.meleeDiceModifier;
                delete nextTraits.meleeDiceModifierUntilRoundNumber;
                break;
            case 'armor':
                delete nextTraits.armorModifier;
                delete nextTraits.armorModifierUntilRoundNumber;
                break;
            case 'vampiric':
                delete nextTraits.vampiricNextMelee;
                break;
            case 'pierce':
                delete nextTraits.nextMeleePierceModifier;
                break;
            case 'unavoidable':
                delete nextTraits.nextMeleeUnavoidable;
                break;
            case 'knockedDown':
                delete nextTraits.knockedDown;
                break;
            case 'battleFury':
                delete nextTraits.battleFuryConsumed;
                delete nextTraits.battleFuryRoundNumber;
                delete nextTraits.battleFuryExtraAttackAvailable;
                break;
        }
    }

    return withTemporaryTraits(object, nextTraits);
}

export function clearPostMoveAttackTraits<T extends MageWarsTemporaryTraitReader>(object: T): T {
    if (!object.temporaryTraits?.movedThisAction && !object.temporaryTraits?.quickActionAfterMoveAvailable
        && !object.temporaryTraits?.hinderedThisAction) {
        return object;
    }

    const {
        movedThisAction: _movedThisAction,
        hinderedThisAction: _hinderedThisAction,
        quickActionAfterMoveAvailable: _quickActionAfterMoveAvailable,
        ...remainingTraits
    } = object.temporaryTraits;
    return withTemporaryTraits(object, remainingTraits);
}

export function hasExpiredRoundScopedTemporaryTraits(
    object: MageWarsArenaObjectState,
    roundNumber: number,
): boolean {
    return object.temporaryTraits?.meleeDiceModifierUntilRoundNumber !== undefined
        && object.temporaryTraits.meleeDiceModifierUntilRoundNumber < roundNumber;
}
