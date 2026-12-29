import type { PlayerId } from '../../../engine/types';
import type { MageWarsArenaObjectState } from '../domain';
import { isMageWarsIncapacitated, isMageWarsBanishedArenaObject } from '../domain/spellRules';
import { hasTemporaryQuickActionAfterMove } from '../domain/temporaryTraits';

export const MAGE_WARS_CAST_PHASES = [
    'deployment',
    'initiativeQuickcast',
    'creatureAction',
    'finalQuickcast',
] as const;

export const MAGE_WARS_MAGE_CAST_PHASES = [
    'initiativeQuickcast',
    'creatureAction',
    'finalQuickcast',
] as const;

export type MageWarsArenaObjectActionableOptions = {
    canAct: boolean;
    turnNumber: number;
    activePlayerId: PlayerId | undefined;
    phase: string;
    objectActionSourceIds?: ReadonlySet<string>;
    targetingBusy?: boolean;
    activeCreatureObjectId?: string | null;
};

export function isCreatureActionPhase(phase: string): boolean {
    return phase === 'creatureAction';
}

export function isMageWarsCastPhase(phase: string): boolean {
    return (MAGE_WARS_CAST_PHASES as readonly string[]).includes(phase);
}

export function isMageWarsMageCastPhase(phase: string): boolean {
    return (MAGE_WARS_MAGE_CAST_PHASES as readonly string[]).includes(phase);
}

export function resolvePreparedSpellClickDenyReason(options: {
    canAct: boolean;
    canCast: boolean;
    phase: string;
    casterObjectId?: string;
}): 'actionUnavailable' | 'tutorialBlocked' | 'magePreparedInDeployment' | 'wrongPhase' {
    if (!options.canAct) return 'actionUnavailable';
    if (!options.canCast) return 'tutorialBlocked';
    if (!options.casterObjectId && options.phase === 'deployment') {
        return 'magePreparedInDeployment';
    }
    const phaseAllowed = options.casterObjectId
        ? isMageWarsCastPhase(options.phase)
        : isMageWarsMageCastPhase(options.phase);
    if (!phaseAllowed) return 'wrongPhase';
    return 'actionUnavailable';
}

export function isMageWarsActionableCreatureObject(
    object: MageWarsArenaObjectState | undefined,
    ownerId: PlayerId | undefined,
): object is MageWarsArenaObjectState {
    return Boolean(
        object
        && ownerId
        && object.ownerId === ownerId
        && object.kind === 'creature'
        && !isMageWarsIncapacitated(object),
    );
}

export function canMageWarsObjectStartAction(
    object: MageWarsArenaObjectState | undefined,
    ownerId: PlayerId | undefined,
): object is MageWarsArenaObjectState {
    if (!isMageWarsActionableCreatureObject(object, ownerId)) return false;
    return object.actionReady || hasTemporaryQuickActionAfterMove(object);
}

export function canMageWarsObjectCastBoundSpell(
    object: MageWarsArenaObjectState | undefined,
    options: Pick<MageWarsArenaObjectActionableOptions, 'canAct' | 'activePlayerId' | 'phase' | 'turnNumber'>,
): object is MageWarsArenaObjectState {
    return Boolean(
        object
        && object.boundSpellCardId != null
        && object.boundSpellLastCastRound !== options.turnNumber
        && options.canAct
        && options.activePlayerId
        && object.ownerId === options.activePlayerId
        && isMageWarsMageCastPhase(options.phase),
    );
}

export function isMageWarsArenaObjectActionable(
    object: MageWarsArenaObjectState | undefined,
    options: MageWarsArenaObjectActionableOptions,
): object is MageWarsArenaObjectState {
    if (!object) return false;
    if (options.targetingBusy) return false;
    if (object.kind === 'creature' && options.activeCreatureObjectId !== undefined
        && options.activeCreatureObjectId !== object.id) return false;
    if (options.objectActionSourceIds?.has(object.id)) return true;
    const canCastBoundSpell = Boolean(canMageWarsObjectCastBoundSpell(object, options));
    if (canCastBoundSpell) return true;
    if (options.activeCreatureObjectId !== undefined && options.activeCreatureObjectId !== object.id) return false;
    return options.canAct
        && isCreatureActionPhase(options.phase)
        && (Boolean(canMageWarsObjectStartAction(object, options.activePlayerId))
            || (object.kind === 'creature' && object.ownerId === options.activePlayerId
                && object.actionReady && !isMageWarsBanishedArenaObject(object)));
}
