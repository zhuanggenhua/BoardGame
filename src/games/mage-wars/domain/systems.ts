import type { GameEvent, MatchState, RandomFn } from '../../../engine/types';
import { createSimpleChoice, INTERACTION_EVENTS, queueInteraction } from '../../../engine/systems/InteractionSystem';
import type { EngineSystem } from '../../../engine/systems/types';
import {
    completeResolutionFrame,
    getActiveResolutionFrame,
    upsertActiveResolutionFrame,
} from '../../../engine/systems/resolutionStack';
import {
    MAGE_WARS_EVENTS,
    type MageWarsArenaObjectDefenseRolledEvent,
    type MageWarsEvent,
} from './events';
import {
    createMageWarsDirectDamageResolutionEvents,
    executeCommand,
    resolveMageWarsBasicAttackEvents,
    resolveMageWarsMageDefenseEvents,
    resolveMageWarsArenaObjectDefenseEvents,
    resolveMageWarsObjectAttackEvents,
} from './execute';
import { executeMageWarsSpellAbility } from './spellAbilityExecutors';
import { getMageWarsSpellCardFromConfig } from '../data/configPackage';
import { MAGE_WARS_COMMANDS, type MageWarsCastSpellCommand } from './commands';
import { reduceEvent } from './reducer';
import {
    createMageWarsArenaObjectSourceConsumeAvailableEvent,
    createMageWarsCounterstrikeSourceConsumeAvailableEvent,
} from './sourceConsumeEvents';
import { resolveMageWarsSpellAttackAfterDefense } from './spellAbilityExecutors';
import { resolveMageWarsRedirectCosts } from './redirectCost';
import { resolveMageWarsAttackManaCost } from './attackManaCost';
import type { MageWarsArenaObjectAttackManaCostAvailableEvent } from './events';
import { createMageWarsRevealWindowEvent, type MageWarsRevealWindowContext } from './enchantmentRevealWindow';
import { resolveMageWarsCreatureActionActor } from './creatureAction';
import {
    getMageWarsPlayerDefenseProfile,
    getMageWarsObjectDefenseProfile,
    getMageWarsObjectAttackProfile,
    isMageWarsObjectDefenseProfileAutomatic,
    isMageWarsLivingArenaObject,
    resolveMageWarsEquipmentUpkeepDirectDamage,
    isMageWarsFearHelmetAttackBlocked,
    isMageWarsFearHelmetArenaObject,
    isMageWarsHiddenResponseCardId,
    isMageWarsTargetSpellRedirectResponseCardId,
    isMageWarsTargetSpellCounterResponseCardId,
    isMageWarsPayableSpellCounterResponseCardId,
    isMageWarsTargetSpellTeleportResponseCardId,
    getMageWarsZoneDistance,
    isMageWarsTargetInSpellRange,
    resolveMageWarsSpellTargetZoneId,
    resolveMageWarsEnchantmentRevealManaCost,
    resolveMageWarsEquipmentSpellCostReductionSource,
    resolveMageWarsModifiedAttackDiceCount,
    resolveMageWarsWeakAttackDiceModifier,
    type MageWarsHiddenResponseCardId,
} from './spellRules';
import type { ArenaZoneId } from './ids';
import type { MageWarsArenaObjectState, MageWarsCore } from './types';
import {
    readMageWarsResponseContext,
    type MageWarsResponseContext,
} from './responseResolution';
import { getArenaObject } from './utils';

export const MAGE_WARS_INTERACTION_SOURCE_IDS = {
    MENTAL_CALM_CHOICE: 'mw.mental-calm.choice',
    COUNTERSTRIKE_CHOICE: 'mw.counterstrike.choice',
    BATTLE_FURY_CHOICE: 'mw.battle-fury.choice',
    FEAR_HELMET_CHOICE: 'mw.fear-helmet.choice',
    DEFENSE_CHOICE: 'mw.defense.choice',
    UPKEEP_COST_CHOICE: 'mw.upkeep-cost.choice',
    UPKEEP_EQUIPMENT_DIRECT_DAMAGE_CHOICE: 'mw.upkeep-equipment-direct-damage.choice',
    UPKEEP_HEAL_TRANSFER_CHOICE: 'mw.upkeep-heal-transfer.choice',
    ENCHANTMENT_RESPONSE_REVEAL: 'mw.enchantment-response.reveal',
    ENCHANTMENT_REVEAL_WINDOW: 'mw.enchantment-reveal-window',
    DIVINE_INTERVENTION: 'mw.divine-intervention',
    TELEPORT_TRAP_CHOICE: 'mw.teleport-trap.choice',
} as const;

function queueDivineIntervention(state: MatchState<MageWarsCore>, object: MageWarsArenaObjectState, context?: MageWarsRevealWindowContext): MatchState<MageWarsCore> {
    const id = `mw-divine-intervention-${object.id}`;
    const frameState = upsertActiveResolutionFrame(state, {
        id, kind: 'mage-wars.divine-intervention', ownerGame: 'mage-wars', ownerSystem: 'mage-wars-interactions',
        ownerToken: id, ordering: 'explicit', status: 'running', phaseGate: 'block-advance-when-blocked',
        metadata: { objectId: object.id, context },
    });
    const options = [
        ...state.core.arena.map((zone) => ({ id: `teleport:${zone.id}`, label: 'interaction.divineIntervention.zone',
            labelKey: 'interaction.divineIntervention.zone', labelParams: { zone: zone.id },
            value: { action: 'teleport' as const, objectId: object.id, zoneId: zone.id } })),
        { id: 'skip', label: 'interaction.divineIntervention.skip', labelKey: 'interaction.divineIntervention.skip',
            value: { action: 'skip' as const, objectId: object.id, zoneId: undefined } },
    ];
    return queueInteraction(frameState, createSimpleChoice<{ action: 'teleport' | 'skip'; objectId: string; zoneId?: ArenaZoneId }>(id, object.ownerId, 'interaction.divineIntervention.title', options, {
        sourceId: MAGE_WARS_INTERACTION_SOURCE_IDS.DIVINE_INTERVENTION,
        titleKey: 'interaction.divineIntervention.title', targetType: 'button', autoResolveIfSingle: false,
    }));
}

export type MageWarsBattleFuryChoiceValue =
    | {
        action: 'attack';
        attackerObjectId: string;
        attackProfileId: string;
        targetPlayerId?: string;
        targetObjectId?: string;
    }
    | {
        action: 'pass';
        attackerObjectId: string;
    };

export type MageWarsFearHelmetChoiceValue =
    | {
        action: 'retarget';
        attackerObjectId?: string;
        attackerId?: string;
        helmetObjectId: string;
        originalTargetPlayerId: string;
        attackProfileId: string;
        targetPlayerId?: string;
        targetObjectId?: string;
        allowCounterstrikeOpportunity: boolean;
        removeGuardAfterMelee: boolean;
        counterstrikeSourceObjectId?: string;
        effectDieResult: number;
    }
    | {
        action: 'guard' | 'cancel';
        attackerObjectId?: string;
        attackerId?: string;
        helmetObjectId: string;
        originalTargetPlayerId: string;
        effectDieResult: number;
    };

export type MageWarsRevealWindowChoiceValue = { action: 'reveal' | 'pass'; objectId: string };

export type MageWarsEnchantmentResponseChoiceValue =
    | {
        action: 'reveal' | 'decline-payment';
        responseId: string;
        responseObjectId: string;
        responseCardId: MageWarsHiddenResponseCardId;
    }
    | {
        action: 'teleport';
        responseId: string;
        responseObjectId: string;
        responseCardId: MageWarsHiddenResponseCardId;
        targetZoneId: ArenaZoneId;
    }
    | {
        action: 'redirect';
        responseId: string;
        responseObjectId: string;
        responseCardId: MageWarsHiddenResponseCardId;
    };

export type MageWarsTeleportTrapChoiceValue = {
    action: 'teleport';
    sourceObjectId: string;
    sourceSpellCardId: number;
    targetObjectId: string;
    fromZoneId: string;
    toZoneId: string;
    distance: number;
} | { action: 'decline-payment'; sourceObjectId: string; sourceSpellCardId: 1907 };

export type MageWarsUpkeepCostChoiceValue = {
    action: 'pay' | 'destroy';
    playerId: string;
    sourceObjectId: string;
    sourceSpellCardId: number;
    targetObjectId: string;
    amount: number;
};

export type MageWarsUpkeepEquipmentDirectDamageChoiceValue = {
    action: 'pay' | 'skip';
    playerId: string;
    sourceObjectId: string;
    sourceSpellCardId: number;
    targetObjectId: string;
    amount: number;
};

export type MageWarsUpkeepHealTransferChoiceValue =
    | {
        action: 'heal';
        playerId: string;
        sourceObjectId: string;
        sourceSpellCardId: number;
        targetObjectId: string;
        maxHealing: number;
        amount: number;
    }
    | {
        action: 'skip';
        playerId: string;
        sourceObjectId: string;
        sourceSpellCardId: number;
        targetObjectId: string;
        maxHealing: number;
        amount: 0;
    };

export type MageWarsCounterstrikeChoiceValue =
    | {
        action: 'counterstrike';
        attackerObjectId: string;
        defenderObjectId: string;
        incomingAttackProfileId: string;
        counterstrikeAttackProfileId: string;
        counterstrikeSourceObjectId?: string;
    }
    | {
        action: 'pass';
        attackerObjectId: string;
        defenderObjectId: string;
        incomingAttackProfileId: string;
        counterstrikeAttackProfileId: string;
    };

export type MageWarsDefenseChoiceValue =
    | {
        action: 'defend';
        attackerObjectId?: string;
        attackerId?: string;
        defenderObjectId?: string;
        defenderId?: string;
        incomingAttackProfileId: string;
        defenseProfileId: string;
        allowCounterstrikeOpportunity: boolean;
        removeGuardAfterMelee: boolean;
        isCounterstrike?: boolean;
        counterstrikeSourceObjectId?: string;
        spellCardId?: number;
        spellPayload?: MageWarsCastSpellCommand['payload'];
    }
    | {
        action: 'pass';
        attackerObjectId?: string;
        attackerId?: string;
        defenderObjectId?: string;
        defenderId?: string;
        incomingAttackProfileId: string;
        allowCounterstrikeOpportunity: boolean;
        removeGuardAfterMelee: boolean;
        isCounterstrike?: boolean;
        counterstrikeSourceObjectId?: string;
        spellCardId?: number;
        spellPayload?: MageWarsCastSpellCommand['payload'];
    };

function isInteractionResolvedEvent(event: GameEvent): event is GameEvent<typeof INTERACTION_EVENTS.RESOLVED, {
    sourceId?: string;
    value?: unknown;
}> {
    return event.type === INTERACTION_EVENTS.RESOLVED;
}

function isCounterstrikeChoiceValue(value: unknown): value is MageWarsCounterstrikeChoiceValue {
    if (!value || typeof value !== 'object') return false;
    const candidate = value as Partial<MageWarsCounterstrikeChoiceValue>;
    if (candidate.action !== 'counterstrike' && candidate.action !== 'pass') return false;
    return typeof candidate.attackerObjectId === 'string'
        && typeof candidate.defenderObjectId === 'string'
        && typeof candidate.incomingAttackProfileId === 'string'
        && typeof candidate.counterstrikeAttackProfileId === 'string';
}

function isBattleFuryChoiceValue(value: unknown): value is MageWarsBattleFuryChoiceValue {
    if (!value || typeof value !== 'object') return false;
    const candidate = value as Partial<MageWarsBattleFuryChoiceValue>;
    if (candidate.action === 'pass') return typeof candidate.attackerObjectId === 'string';
    return candidate.action === 'attack'
        && typeof candidate.attackerObjectId === 'string'
        && typeof candidate.attackProfileId === 'string'
        && (typeof candidate.targetPlayerId === 'string' || typeof candidate.targetObjectId === 'string');
}

function isFearHelmetChoiceValue(value: unknown): value is MageWarsFearHelmetChoiceValue {
    if (!value || typeof value !== 'object') return false;
    const candidate = value as Partial<MageWarsFearHelmetChoiceValue>;
    const hasAttackerReference = typeof candidate.attackerObjectId === 'string'
        || typeof candidate.attackerId === 'string';
    if (candidate.action === 'guard' || candidate.action === 'cancel') {
        return hasAttackerReference
            && typeof candidate.helmetObjectId === 'string'
            && typeof candidate.originalTargetPlayerId === 'string'
            && typeof candidate.effectDieResult === 'number';
    }
    return candidate.action === 'retarget'
        && hasAttackerReference
        && typeof candidate.helmetObjectId === 'string'
        && typeof candidate.originalTargetPlayerId === 'string'
        && typeof candidate.attackProfileId === 'string'
        && (typeof candidate.targetPlayerId === 'string' || typeof candidate.targetObjectId === 'string')
        && typeof candidate.allowCounterstrikeOpportunity === 'boolean'
        && typeof candidate.removeGuardAfterMelee === 'boolean'
        && typeof candidate.effectDieResult === 'number';
}

function isDefenseChoiceValue(value: unknown): value is MageWarsDefenseChoiceValue {
    if (!value || typeof value !== 'object') return false;
    const candidate = value as Partial<MageWarsDefenseChoiceValue>;
    const defenseCandidate = candidate as { defenseProfileId?: unknown };
    if (candidate.action !== 'defend' && candidate.action !== 'pass') return false;
    if (
        (typeof candidate.attackerObjectId !== 'string' && typeof candidate.attackerId !== 'string')
        || (typeof candidate.defenderObjectId !== 'string' && typeof candidate.defenderId !== 'string')
        || typeof candidate.incomingAttackProfileId !== 'string'
        || typeof candidate.allowCounterstrikeOpportunity !== 'boolean'
        || typeof candidate.removeGuardAfterMelee !== 'boolean'
    ) {
        return false;
    }
    return candidate.action === 'pass' || typeof defenseCandidate.defenseProfileId === 'string';
}

function isUpkeepCostChoiceValue(value: unknown): value is MageWarsUpkeepCostChoiceValue {
    if (!value || typeof value !== 'object') return false;
    const candidate = value as Partial<MageWarsUpkeepCostChoiceValue>;
    return (candidate.action === 'pay' || candidate.action === 'destroy')
        && typeof candidate.playerId === 'string'
        && typeof candidate.sourceObjectId === 'string'
        && typeof candidate.sourceSpellCardId === 'number'
        && typeof candidate.targetObjectId === 'string'
        && typeof candidate.amount === 'number'
        && Number.isInteger(candidate.amount)
        && candidate.amount > 0;
}

function isUpkeepEquipmentDirectDamageChoiceValue(
    value: unknown,
): value is MageWarsUpkeepEquipmentDirectDamageChoiceValue {
    if (!value || typeof value !== 'object') return false;
    const candidate = value as Partial<MageWarsUpkeepEquipmentDirectDamageChoiceValue>;
    return (candidate.action === 'pay' || candidate.action === 'skip')
        && typeof candidate.playerId === 'string'
        && typeof candidate.sourceObjectId === 'string'
        && typeof candidate.sourceSpellCardId === 'number'
        && typeof candidate.targetObjectId === 'string'
        && typeof candidate.amount === 'number'
        && Number.isInteger(candidate.amount)
        && candidate.amount > 0;
}

function isUpkeepHealTransferChoiceValue(value: unknown): value is MageWarsUpkeepHealTransferChoiceValue {
    if (!value || typeof value !== 'object') return false;
    const candidate = value as Partial<MageWarsUpkeepHealTransferChoiceValue>;
    if (candidate.action !== 'heal' && candidate.action !== 'skip') return false;
    if (
        typeof candidate.playerId !== 'string'
        || typeof candidate.sourceObjectId !== 'string'
        || typeof candidate.sourceSpellCardId !== 'number'
        || typeof candidate.targetObjectId !== 'string'
        || typeof candidate.maxHealing !== 'number'
        || !Number.isInteger(candidate.maxHealing)
        || candidate.maxHealing <= 0
        || typeof candidate.amount !== 'number'
        || !Number.isInteger(candidate.amount)
    ) {
        return false;
    }
    return candidate.action === 'skip'
        ? candidate.amount === 0
        : candidate.amount > 0;
}

function isEnchantmentResponseChoiceValue(value: unknown): value is MageWarsEnchantmentResponseChoiceValue {
    if (!value || typeof value !== 'object') return false;
    const candidate = value as Partial<MageWarsEnchantmentResponseChoiceValue>;
    if (
        typeof candidate.responseId !== 'string'
        || typeof candidate.responseObjectId !== 'string'
        || !isMageWarsHiddenResponseCardId(candidate.responseCardId)
    ) return false;
    if (candidate.action === 'reveal') return !isMageWarsTargetSpellRedirectResponseCardId(candidate.responseCardId);
    if (candidate.action === 'decline-payment') return isMageWarsPayableSpellCounterResponseCardId(candidate.responseCardId)
        || isMageWarsTargetSpellRedirectResponseCardId(candidate.responseCardId)
        || candidate.responseCardId === 1904;
    if (candidate.action === 'redirect') return isMageWarsTargetSpellRedirectResponseCardId(candidate.responseCardId);
    return candidate.action === 'teleport'
        && typeof candidate.targetZoneId === 'string';
}

function isTeleportTrapChoiceValue(value: unknown): value is MageWarsTeleportTrapChoiceValue {
    if (!value || typeof value !== 'object') return false;
    const candidate = value as Partial<Extract<MageWarsTeleportTrapChoiceValue, { action: 'teleport' }>>;
    if ((value as { action?: unknown }).action === 'decline-payment') return typeof candidate.sourceObjectId === 'string' && candidate.sourceSpellCardId === 1907;
    return candidate.action === 'teleport'
        && typeof candidate.sourceObjectId === 'string'
        && candidate.sourceSpellCardId === 1907
        && typeof candidate.targetObjectId === 'string'
        && typeof candidate.fromZoneId === 'string'
        && typeof candidate.toZoneId === 'string'
        && typeof candidate.distance === 'number'
        && Number.isInteger(candidate.distance)
        && candidate.distance > 0;
}

function resolveAttackAfterDefenseChoice(
    state: MatchState<MageWarsCore>,
    commandType: string,
    timestamp: number | undefined,
    random: RandomFn,
    value: MageWarsDefenseChoiceValue,
): GameEvent[] {
    if (value.attackerId && value.defenderId && !value.spellCardId) {
        return resolveMageWarsBasicAttackEvents({
            state,
            sourceCommandType: commandType,
            timestamp: timestamp ?? 0,
            random,
            attackerId: value.attackerId,
            defenderId: value.defenderId,
            skipFearHelmet: true,
            skipPreDefenseEffects: true,
            allowDefenseOpportunity: false,
            actionCost: 'none',
        });
    }
    if (value.attackerId && value.defenderObjectId && value.spellCardId) {
        return resolveMageWarsSpellAttackAfterDefense({ state, sourceCommandType: commandType, timestamp: timestamp ?? 0,
            random, attackerId: value.attackerId, defenderObjectId: value.defenderObjectId, spellCardId: value.spellCardId, spellPayload: value.spellPayload });
    }
    if (value.attackerId && value.defenderId && value.spellCardId) {
        return resolveMageWarsSpellAttackAfterDefense({
            state,
            sourceCommandType: commandType,
            timestamp: timestamp ?? 0,
            random,
            attackerId: value.attackerId,
            defenderId: value.defenderId,
            spellCardId: value.spellCardId,
            spellPayload: value.spellPayload,
        });
    }
    if (value.attackerObjectId && value.defenderId) {
        return resolveMageWarsObjectAttackEvents({
            state,
            sourceCommandType: commandType,
            timestamp: timestamp ?? 0,
            random,
            attackerObjectId: value.attackerObjectId,
            attackProfileId: value.incomingAttackProfileId,
            targetPlayerId: value.defenderId,
            actionCost: 'none',
            allowDefenseOpportunity: false,
            allowCounterstrikeOpportunity: value.allowCounterstrikeOpportunity,
            removeGuardAfterMelee: value.removeGuardAfterMelee,
            isCounterstrike: value.isCounterstrike,
            counterstrikeSourceObjectId: value.counterstrikeSourceObjectId,
            skipPreDefenseEffects: true,
        });
    }
    if (!value.attackerObjectId || !value.defenderObjectId) return [];
    return resolveMageWarsObjectAttackEvents({
        state,
        sourceCommandType: commandType,
        timestamp: timestamp ?? 0,
        random,
        attackerObjectId: value.attackerObjectId,
        attackProfileId: value.incomingAttackProfileId,
        targetPlayerId: value.defenderId,
        targetObjectId: value.defenderObjectId,
        actionCost: 'none',
        allowDefenseOpportunity: false,
        allowCounterstrikeOpportunity: value.allowCounterstrikeOpportunity,
        removeGuardAfterMelee: value.removeGuardAfterMelee,
        isCounterstrike: value.isCounterstrike,
        counterstrikeSourceObjectId: value.counterstrikeSourceObjectId,
        skipPreDefenseEffects: true,
    });
}

function createCounterstrikeGuardRemovalAfterDefense(
    state: MatchState<MageWarsCore>,
    value: MageWarsDefenseChoiceValue,
    commandType: string,
    timestamp: number | undefined,
): MageWarsEvent | undefined {
    const guard = value.isCounterstrike && value.attackerObjectId
        ? state.core.objects[value.attackerObjectId]
        : undefined;
    if (!guard?.guarding) return undefined;
    return {
        type: MAGE_WARS_EVENTS.ARENA_OBJECT_ATTACK_GUARD_REMOVAL_AVAILABLE,
        payload: { ownerId: guard.ownerId, targetObjectId: guard.id, sourceAbilityId: 'mw.guard.melee-attack' },
        sourceCommandType: commandType,
        timestamp: timestamp ?? 0,
    };
}

function resolveMageWarsEnchantmentResponse(
    state: MatchState<MageWarsCore>,
    context: MageWarsResponseContext,
    choice: MageWarsEnchantmentResponseChoiceValue,
    random: RandomFn,
    timestamp: number,
): { state: MatchState<MageWarsCore>; events: MageWarsEvent[] } {
    const responseObject = getArenaObject(state.core, context.responseObjectId);
    if (
        !responseObject
        || responseObject.kind !== 'enchantment'
        || responseObject.sourceSpellCardId !== context.responseCardId
        || responseObject.revealed === true
    ) {
        return { state, events: [] };
    }

    const events: MageWarsEvent[] = [{
        type: MAGE_WARS_EVENTS.ENCHANTMENT_REVEALED,
        payload: {
            objectId: responseObject.id,
            sourceSpellCardId: responseObject.sourceSpellCardId,
        },
        sourceCommandType: context.sourceCommandType,
        timestamp,
    }];
    const responseSourceConsumed = createMageWarsArenaObjectSourceConsumeAvailableEvent(
        state.core,
        responseObject.id,
        context.sourceCommandType,
        timestamp,
        `mw.spell.${context.responseCardId}.response`,
    );

    if (context.kind === 'spell-counter') {
        const boundSource = context.boundSourceObjectId ? { boundSourceObjectId: context.boundSourceObjectId } : {};
        if (isMageWarsPayableSpellCounterResponseCardId(context.responseCardId)) {
            const revealCost = resolveMageWarsEnchantmentRevealManaCost(state.core, responseObject)!;
            const mana = state.core.players[responseObject.ownerId]?.mana ?? 0;
            if (choice.action === 'decline-payment' || mana < revealCost) {
                const originalPayload = context.originalPayload ?? {
                    spellCardId: context.spellCardId,
                    manaCost: context.manaCost,
                    targetObjectId: context.targetObjectId,
                };
                const command: MageWarsCastSpellCommand = {
                    type: MAGE_WARS_COMMANDS.CAST_SPELL,
                    playerId: context.triggeringPlayerId,
                    payload: originalPayload,
                    timestamp,
                };
                const spell = getMageWarsSpellCardFromConfig(context.spellCardId)!;
                if (responseSourceConsumed) events.push(responseSourceConsumed);
                events.push({
                    type: MAGE_WARS_EVENTS.SPELL_CAST_RESOLVED,
                    payload: {
                        ...originalPayload,
                        playerId: context.triggeringPlayerId,
                        caster: context.caster,
                        manaCost: context.manaCost,
                        castMode: context.castMode,
                        ...boundSource,
                        paymentAlreadyApplied: true,
                    },
                    sourceCommandType: context.sourceCommandType,
                    timestamp,
                }, ...executeMageWarsSpellAbility({
                    ownerId: context.triggeringPlayerId,
                    timestamp,
                    state,
                    command,
                    random,
                    spell,
                    manaCost: context.manaCost,
                }));
                return { state: completeResolutionFrame(state, context.responseId), events };
            }
            events.unshift({
                type: MAGE_WARS_EVENTS.MANA_SPENT,
                payload: {
                    playerId: responseObject.ownerId,
                    amount: revealCost,
                    sourceAbilityId: `mw.spell.${context.responseCardId}.reveal`,
                    spellCardId: context.responseCardId,
                },
                sourceCommandType: context.sourceCommandType,
                timestamp,
            });
        }
        if (isMageWarsTargetSpellTeleportResponseCardId(context.responseCardId)) {
            if (choice.action !== 'teleport') return { state, events: [] };
            const targetObject = context.targetObjectId
                ? getArenaObject(state.core, context.targetObjectId)
                : undefined;
            const targetZone = state.core.arena.find((zone) => zone.id === choice.targetZoneId);
            if (
                !targetObject
                || targetObject.kind !== 'creature'
                || !isMageWarsLivingArenaObject(targetObject)
                || responseObject.anchoredToObjectId !== targetObject.id
                || !targetZone
            ) {
                return { state, events: [] };
            }
            const distance = Math.max(
                0,
                getMageWarsZoneDistance(state.core, targetObject.zoneId, targetZone.id) ?? 0,
            );
            const teleportEvents: MageWarsEvent[] = [{
                type: MAGE_WARS_EVENTS.SPELL_TELEPORT_RESOLVED,
                payload: {
                    playerId: responseObject.ownerId,
                    spellCardId: context.responseCardId,
                    sourceAbilityId: `mw.spell.${context.responseCardId}.response`,
                    targetObjectId: targetObject.id,
                    fromZoneId: targetObject.zoneId,
                    toZoneId: targetZone.id,
                    distance,
                },
                sourceCommandType: context.sourceCommandType,
                timestamp,
            }, {
                type: MAGE_WARS_EVENTS.ARENA_OBJECT_DEFEATED,
                payload: {
                    objectId: responseObject.id,
                    ownerId: responseObject.ownerId,
                    sourceAbilityId: `mw.spell.${context.responseCardId}.response`,
                    spellCardId: context.responseCardId,
                },
                sourceCommandType: context.sourceCommandType,
                timestamp,
            }, ...(responseSourceConsumed ? [responseSourceConsumed] : []), {
                type: MAGE_WARS_EVENTS.SPELL_DISCARDED,
                payload: {
                    playerId: responseObject.ownerId,
                    spellCardId: responseObject.sourceSpellCardId,
                    reason: 'enchantment-destroyed',
                },
                sourceCommandType: context.sourceCommandType,
                timestamp,
            }];
            events.push(...teleportEvents);

            const spell = getMageWarsSpellCardFromConfig(context.spellCardId);
            if (spell) {
                const command: MageWarsCastSpellCommand = {
                    type: MAGE_WARS_COMMANDS.CAST_SPELL,
                    playerId: context.triggeringPlayerId,
                    timestamp,
                    payload: {
                        spellCardId: context.spellCardId,
                        manaCost: context.manaCost,
                        ...(context.caster.kind === 'arena-object' ? { casterObjectId: context.caster.objectId } : {}),
                        ...(context.targetSpellCardId === undefined ? {} : { targetSpellCardId: context.targetSpellCardId }),
                        ...(context.targetPlayerId === undefined ? {} : { targetPlayerId: context.targetPlayerId }),
                        ...(context.targetObjectId === undefined ? {} : { targetObjectId: context.targetObjectId }),
                        ...(context.targetZoneId === undefined ? {} : { targetZoneId: context.targetZoneId }),
                        ...(context.targetWallEdgeId === undefined ? {} : { targetWallEdgeId: context.targetWallEdgeId }),
                        ...(context.extensionWallEdgeId === undefined ? {} : { extensionWallEdgeId: context.extensionWallEdgeId }),
                        ...(context.statusTokenIds === undefined ? {} : { statusTokenIds: [...context.statusTokenIds] }),
                        ...(context.statusTokenAmounts === undefined ? {} : { statusTokenAmounts: { ...context.statusTokenAmounts } }),
                        ...(context.selectedEnchantmentObjectIds === undefined ? {} : { selectedEnchantmentObjectIds: [...context.selectedEnchantmentObjectIds] }),
                    },
                };
                const responseCore = teleportEvents.reduce((core, event) => reduceEvent(core, event), state.core);
                const responseState: MatchState<MageWarsCore> = { ...state, core: responseCore };
                events.push({
                    type: MAGE_WARS_EVENTS.SPELL_CAST_RESOLVED,
                    payload: {
                        playerId: context.triggeringPlayerId,
                        caster: context.caster,
                        spellCardId: context.spellCardId,
                        manaCost: context.manaCost,
                        paymentAlreadyApplied: true,
                        castMode: context.castMode,
                        ...boundSource,
                        ...(context.objectManaCost === undefined ? {} : { objectManaCost: context.objectManaCost }),
                        ...(context.playerManaCost === undefined ? {} : { playerManaCost: context.playerManaCost }),
                        ...(context.targetPlayerId === undefined ? {} : { targetPlayerId: context.targetPlayerId }),
                        ...(context.targetObjectId === undefined ? {} : { targetObjectId: context.targetObjectId }),
                        ...(context.targetZoneId === undefined ? {} : { targetZoneId: context.targetZoneId }),
                        ...(context.targetWallEdgeId === undefined ? {} : { targetWallEdgeId: context.targetWallEdgeId }),
                        ...(context.extensionWallEdgeId === undefined ? {} : { extensionWallEdgeId: context.extensionWallEdgeId }),
                        ...(context.statusTokenIds === undefined ? {} : { statusTokenIds: [...context.statusTokenIds] }),
                        ...(context.statusTokenAmounts === undefined ? {} : { statusTokenAmounts: { ...context.statusTokenAmounts } }),
                        ...(context.selectedEnchantmentObjectIds === undefined ? {} : { selectedEnchantmentObjectIds: [...context.selectedEnchantmentObjectIds] }),
                    },
                    sourceCommandType: context.sourceCommandType,
                    timestamp,
                });
                events.push(...executeMageWarsSpellAbility({
                    ownerId: context.triggeringPlayerId,
                    timestamp,
                    state: responseState,
                    command,
                    random,
                    spell,
                    manaCost: context.manaCost,
                }));
            }
            return {
                state: completeResolutionFrame(state, context.responseId),
                events,
            };
        }
        events.push({
            type: MAGE_WARS_EVENTS.SPELL_COUNTERED,
            payload: {
                responseCardId: context.responseCardId,
                responseObjectId: context.responseObjectId,
                spellCardId: context.spellCardId,
                spellOwnerId: context.triggeringPlayerId,
                manaCost: context.manaCost,
                caster: context.caster,
                ...boundSource,
                ...(context.objectManaCost === undefined ? {} : { objectManaCost: context.objectManaCost }),
                ...(context.playerManaCost === undefined ? {} : { playerManaCost: context.playerManaCost }),
            },
            sourceCommandType: context.sourceCommandType,
            timestamp,
        }, ...(isMageWarsTargetSpellCounterResponseCardId(context.responseCardId) && !context.boundSourceObjectId ? [{
            type: MAGE_WARS_EVENTS.SPELL_DISCARDED,
            payload: {
                playerId: context.triggeringPlayerId,
                spellCardId: context.spellCardId,
                reason: 'cast-countered' as const,
            },
            sourceCommandType: context.sourceCommandType,
            timestamp,
        }] : []), ...(responseSourceConsumed ? [responseSourceConsumed] : []), {
            type: MAGE_WARS_EVENTS.SPELL_DISCARDED,
            payload: {
                playerId: responseObject.ownerId,
                spellCardId: responseObject.sourceSpellCardId,
                reason: 'enchantment-destroyed',
            },
            sourceCommandType: context.sourceCommandType,
            timestamp,
        });

        return {
            state: completeResolutionFrame(state, context.responseId),
            events,
        };
    }

    if (context.kind === 'spell-redirect') {
        const spell = getMageWarsSpellCardFromConfig(context.spellCardId);
        if (!spell) return { state, events: [] };
        if (choice.action === 'decline-payment') {
            if (responseSourceConsumed) events.push(responseSourceConsumed);
            events.push({
                type: MAGE_WARS_EVENTS.SPELL_DISCARDED,
                payload: { playerId: responseObject.ownerId, spellCardId: responseObject.sourceSpellCardId, reason: 'enchantment-destroyed' },
                sourceCommandType: context.sourceCommandType, timestamp,
            });
            const responseState = { ...state, core: events.reduce((core, event) => reduceEvent(core, event), state.core) };
            const command: MageWarsCastSpellCommand = {
                type: MAGE_WARS_COMMANDS.CAST_SPELL, playerId: context.originalSpellOwnerId,
                payload: context.originalPayload, timestamp,
            };
            events.push({
                type: MAGE_WARS_EVENTS.SPELL_CAST_RESOLVED,
                payload: { ...context.originalPayload, playerId: context.originalSpellOwnerId, caster: context.originalCaster,
                    manaCost: context.originalManaCost, castMode: context.originalCastMode, paymentAlreadyApplied: true,
                    ...(context.boundSourceObjectId ? { boundSourceObjectId: context.boundSourceObjectId } : {}) },
                sourceCommandType: context.sourceCommandType, timestamp,
            }, ...executeMageWarsSpellAbility({
                ownerId: context.originalSpellOwnerId, timestamp, state: responseState, command, random, spell, manaCost: context.originalManaCost,
            }));
            return { state: completeResolutionFrame(state, context.responseId), events };
        }
        if (choice.action !== 'redirect') return { state, events: [] };
        const redirectedCaster = { kind: 'mage' as const, playerId: responseObject.ownerId };
        const redirectedTarget = context.originalCaster.kind === 'mage'
            ? { targetPlayerId: context.originalCaster.playerId }
            : { targetObjectId: context.originalCaster.objectId };
        const costs = resolveMageWarsRedirectCosts(state.core, context);
        if (!costs) return { state, events: [] };
        const { revealCost, redirectedManaCost, manaDifference, revealReduction, castReduction } = costs;
        const responder = state.core.players[responseObject.ownerId];
        if (!responder || responder.mana < revealCost + manaDifference) return { state, events: [] };

        const {
            casterObjectId: _casterObjectId,
            targetPlayerId: _targetPlayerId,
            targetObjectId: _targetObjectId,
            targetZoneId: _targetZoneId,
            targetWallEdgeId: _targetWallEdgeId,
            newTargetPlayerId: _newTargetPlayerId,
            newTargetObjectId: _newTargetObjectId,
            newTargetZoneId: _newTargetZoneId,
            ...originalEffectPayload
        } = context.originalPayload;
        const command: MageWarsCastSpellCommand = {
            type: MAGE_WARS_COMMANDS.CAST_SPELL,
            playerId: responseObject.ownerId,
            timestamp,
            payload: {
                ...originalEffectPayload,
                spellCardId: context.spellCardId,
                manaCost: redirectedManaCost,
                ...redirectedTarget,
            },
        };
        const redirectEvents: MageWarsEvent[] = [
            { type: MAGE_WARS_EVENTS.MANA_SPENT, payload: { playerId: responseObject.ownerId, amount: revealCost,
                sourceAbilityId: 'mw.spell.1905.reveal', spellCardId: context.responseCardId }, sourceCommandType: context.sourceCommandType, timestamp },
            ...[revealReduction, castReduction].filter((reduction) => reduction !== undefined).map((reduction) => ({
                type: MAGE_WARS_EVENTS.SPELL_COST_REDUCTION_USED,
                payload: { sourceObjectId: reduction.objectId, sourceAbilityId: reduction.abilityId, roundNumber: state.core.turnNumber },
                sourceCommandType: context.sourceCommandType, timestamp,
            } satisfies MageWarsEvent)),
            ...(manaDifference > 0 ? [{
                type: MAGE_WARS_EVENTS.MANA_SPENT,
                payload: {
                    playerId: responseObject.ownerId,
                    amount: manaDifference,
                    sourceAbilityId: 'mw.spell.1905.redirect',
                    spellCardId: context.spellCardId,
                },
                sourceCommandType: context.sourceCommandType,
                timestamp,
            } satisfies MageWarsEvent] : []),
            {
                type: MAGE_WARS_EVENTS.SPELL_REDIRECTED,
                payload: {
                    responseCardId: context.responseCardId,
                    responseObjectId: context.responseObjectId,
                    spellCardId: context.spellCardId,
                    originalSpellOwnerId: context.originalSpellOwnerId,
                    newSpellOwnerId: responseObject.ownerId,
                    originalCaster: context.originalCaster,
                    redirectedCaster,
                    originalManaCost: context.originalManaCost,
                    newManaCost: redirectedManaCost,
                    manaDifference,
                    ...redirectedTarget,
                },
                sourceCommandType: context.sourceCommandType,
                timestamp,
            },
            {
                type: MAGE_WARS_EVENTS.SPELL_CAST_RESOLVED,
                payload: {
                    playerId: responseObject.ownerId,
                    caster: redirectedCaster,
                    cardOwnerId: context.originalSpellOwnerId,
                    ...(context.boundSourceObjectId ? { boundSourceObjectId: context.boundSourceObjectId } : {}),
                    spellCardId: context.spellCardId,
                    manaCost: redirectedManaCost,
                    paymentAlreadyApplied: true,
                    castMode: context.originalCastMode,
                    playerManaCost: manaDifference,
                    ...redirectedTarget,
                },
                sourceCommandType: context.sourceCommandType,
                timestamp,
            },
            ...(responseSourceConsumed ? [responseSourceConsumed] : []),
            {
                type: MAGE_WARS_EVENTS.SPELL_DISCARDED,
                payload: {
                    playerId: responseObject.ownerId,
                    spellCardId: responseObject.sourceSpellCardId,
                    reason: 'enchantment-destroyed',
                },
                sourceCommandType: context.sourceCommandType,
                timestamp,
            },
        ];
        const responseCore = [
            events[0],
            ...redirectEvents,
        ].reduce((core, event) => reduceEvent(core, event), state.core);
        const responseState: MatchState<MageWarsCore> = { ...state, core: responseCore };
        events.push(...redirectEvents);
        events.push(...executeMageWarsSpellAbility({
            ownerId: responseObject.ownerId,
            cardOwnerId: context.originalSpellOwnerId,
            timestamp,
            state: responseState,
            command,
            random,
            spell,
            manaCost: redirectedManaCost,
        }));

        return {
            state: completeResolutionFrame(state, context.responseId),
            events,
        };
    }

    const originalAttackerObject = context.attackerObjectId
        ? getArenaObject(state.core, context.attackerObjectId)
        : undefined;
    const originalAttackerPlayer = context.attackerPlayerId
        ? state.core.players[context.attackerPlayerId]
        : undefined;
    const originalDefenderObject = context.defenderObjectId
        ? getArenaObject(state.core, context.defenderObjectId)
        : undefined;
    const originalDefenderPlayer = context.defenderPlayerId
        ? state.core.players[context.defenderPlayerId]
        : undefined;
    const originalAttackProfile = originalAttackerObject
        ? getMageWarsObjectAttackProfile(originalAttackerObject, context.attackProfileId)
        : undefined;
    const isBasicMageAttack = !originalAttackerObject
        && Boolean(originalAttackerPlayer)
        && Boolean(originalDefenderPlayer)
        && context.attackProfileId === 'mage-basic-melee';
    if (
        !isBasicMageAttack
        && (!originalAttackerObject || (!originalDefenderObject && !originalDefenderPlayer) || !originalAttackProfile)
    ) {
        events.push(...(responseSourceConsumed ? [responseSourceConsumed] : []), {
            type: MAGE_WARS_EVENTS.SPELL_DISCARDED,
            payload: {
                playerId: responseObject.ownerId,
                spellCardId: responseObject.sourceSpellCardId,
                reason: 'enchantment-destroyed',
            },
            sourceCommandType: context.sourceCommandType,
            timestamp,
        });
        return {
            state: completeResolutionFrame(state, context.responseId),
            events,
        };
    }

    const attackRevealCost = resolveMageWarsEnchantmentRevealManaCost(state.core, responseObject);
    const paidForReversal = choice.action !== 'decline-payment' && attackRevealCost !== undefined
        && (state.core.players[responseObject.ownerId]?.mana ?? 0) >= attackRevealCost;
    if (paidForReversal && !context.unavoidable) {
        events.unshift({ type: MAGE_WARS_EVENTS.MANA_SPENT, payload: { playerId: responseObject.ownerId, amount: attackRevealCost, sourceAbilityId: 'mw.spell.1904.reveal', spellCardId: 1904 }, sourceCommandType: context.sourceCommandType, timestamp });
        const spell = getMageWarsSpellCardFromConfig(responseObject.sourceSpellCardId);
        const reduction = spell && resolveMageWarsEquipmentSpellCostReductionSource(state.core, responseObject.ownerId, spell, 'reveal');
        if (reduction) events.unshift({ type: MAGE_WARS_EVENTS.SPELL_COST_REDUCTION_USED, payload: { sourceObjectId: reduction.objectId, sourceAbilityId: reduction.abilityId, roundNumber: state.core.turnNumber }, sourceCommandType: context.sourceCommandType, timestamp });
    }
    const reversed = paidForReversal && !context.unavoidable;
    events.push({
        type: MAGE_WARS_EVENTS.ATTACK_REVERSED,
        payload: {
            responseObjectId: context.responseObjectId,
            ...(context.attackerObjectId ? { attackerObjectId: context.attackerObjectId } : {}),
            ...(context.attackerPlayerId ? { attackerPlayerId: context.attackerPlayerId } : {}),
            ...(context.defenderObjectId ? { defenderObjectId: context.defenderObjectId } : {}),
            ...(context.defenderPlayerId ? { defenderPlayerId: context.defenderPlayerId } : {}),
            attackProfileId: context.attackProfileId,
            unavoidable: context.unavoidable,
            reversed,
        },
        sourceCommandType: context.sourceCommandType,
        timestamp,
    }, ...(responseSourceConsumed ? [responseSourceConsumed] : []), {
        type: MAGE_WARS_EVENTS.SPELL_DISCARDED,
        payload: {
            playerId: responseObject.ownerId,
            spellCardId: responseObject.sourceSpellCardId,
            reason: 'enchantment-destroyed',
        },
        sourceCommandType: context.sourceCommandType,
        timestamp,
    });

    const continuation = isBasicMageAttack
        ? resolveMageWarsBasicAttackEvents({
            state,
            sourceCommandType: context.sourceCommandType,
            timestamp,
            random,
            attackerId: reversed ? originalDefenderPlayer!.id : originalAttackerPlayer!.id,
            defenderId: reversed ? originalAttackerPlayer!.id : originalDefenderPlayer!.id,
            skipFearHelmet: true,
            skipPreDefenseEffects: true,
            allowDefenseOpportunity: false,
            actionCost: 'none',
            ...(reversed ? {
                attackDiceCountOverride: resolveMageWarsModifiedAttackDiceCount(
                    originalAttackerPlayer!.baseMeleeDice + resolveMageWarsWeakAttackDiceModifier(originalAttackerPlayer!),
                    { attackDiceModifier: 0 },
                ),
            } : {}),
        })
        : !reversed
            ? resolveMageWarsObjectAttackEvents({
                state,
                sourceCommandType: context.sourceCommandType,
                timestamp,
                random,
                attackerObjectId: originalAttackerObject!.id,
                attackProfileId: context.attackProfileId,
                ...(originalDefenderObject ? { targetObjectId: originalDefenderObject.id } : { targetPlayerId: originalDefenderPlayer!.id }),
                actionCost: 'none',
                allowDefenseOpportunity: false,
                allowCounterstrikeOpportunity: context.allowCounterstrikeOpportunity,
                removeGuardAfterMelee: context.removeGuardAfterMelee,
                counterstrikeSourceObjectId: context.counterstrikeSourceObjectId,
                isCounterstrike: context.isCounterstrike,
                skipPreDefenseEffects: true,
            })
            : resolveMageWarsObjectAttackEvents({
                state,
                sourceCommandType: context.sourceCommandType,
                timestamp,
                random,
                ...(originalDefenderObject
                    ? { attackerObjectId: originalDefenderObject.id }
                    : { attackerPlayerId: originalDefenderPlayer!.id }),
                effectSourceObjectId: originalAttackerObject!.id,
                attackProfileId: context.attackProfileId,
                ...(originalAttackerObject!.kind === 'equipment' && originalAttackerObject!.anchoredToPlayerId
                    ? { targetPlayerId: originalAttackerObject!.anchoredToPlayerId }
                    : { targetObjectId: originalAttackerObject!.id }),
                actionCost: 'none',
                allowDefenseOpportunity: false,
                allowCounterstrikeOpportunity: originalDefenderObject ? context.allowCounterstrikeOpportunity : false,
                removeGuardAfterMelee: context.removeGuardAfterMelee,
                counterstrikeSourceObjectId: context.counterstrikeSourceObjectId,
                isCounterstrike: context.isCounterstrike,
                skipPreDefenseEffects: true,
                attackProfileOverride: originalAttackProfile,
                ignoreTargetLegality: true,
            });

    events.push(...continuation);
    return {
        state: completeResolutionFrame(state, context.responseId),
        events,
    };
}

function resumeRevealWindow(state: MatchState<MageWarsCore>, context: MageWarsRevealWindowContext, random: RandomFn): MageWarsEvent[] {
    const nextWindow = createMageWarsRevealWindowEvent(state, context);
    const continuation = context.continuation;
    if (!nextWindow && continuation.kind === 'cast') {
        const command = continuation.command;
        const spell = getMageWarsSpellCardFromConfig(command.payload.spellCardId);
        const player = state.core.players[command.playerId];
        const object = command.payload.casterObjectId ? state.core.objects[command.payload.casterObjectId] : undefined;
        const targetZone = resolveMageWarsSpellTargetZoneId(state.core, command.payload);
        if ((command.payload.targetObjectId || command.payload.targetPlayerId) &&
            (!spell || !player || !targetZone || !isMageWarsTargetInSpellRange(state.core, object ? { ...player, mageZoneId: object.zoneId } : player, spell, targetZone))) return [];
    }
    const events = nextWindow ? [nextWindow]
        : continuation.kind === 'cast' ? executeCommand(state, continuation.command, random, true)
        : continuation.kind === 'spell-ability' ? executeMageWarsSpellAbility({
            ownerId: continuation.ownerId, cardOwnerId: continuation.cardOwnerId, state, command: continuation.command, random,
            spell: getMageWarsSpellCardFromConfig(continuation.command.payload.spellCardId)!,
            timestamp: continuation.timestamp, manaCost: continuation.manaCost, skipEnchantmentRevealWindow: true,
        })
        : continuation.kind === 'object-attack' ? resolveMageWarsObjectAttackEvents({ ...continuation.params, state, random, skipEnchantmentRevealWindow: true })
        : resolveMageWarsBasicAttackEvents({ ...continuation.params, state, random, skipEnchantmentRevealWindow: true });
    if (!nextWindow && continuation.kind === 'cast' && state.sys.phase === 'creatureAction' && !state.core.activeCreatureAction) {
        const actor = resolveMageWarsCreatureActionActor(state.core, continuation.command, events);
        if (actor) events.unshift({ type: MAGE_WARS_EVENTS.CREATURE_ACTION_STARTED,
            payload: { ...actor, deferredStatusTokenCounts: {} }, sourceCommandType: continuation.command.type,
            timestamp: continuation.timestamp });
    }
    return events;
}

export function createMageWarsInteractionSystem(): EngineSystem<MageWarsCore> {
    return {
        id: 'mage-wars-interactions',
        name: '法师战争交互系统',
        priority: 30,

        afterEvents: (ctx) => {
            let nextState = ctx.state;
            let changed = false;
            const events: GameEvent[] = [];

            for (const event of ctx.events) {
                if (event.type === MAGE_WARS_EVENTS.ENCHANTMENT_REVEALED) {
                    const payload = event.payload as { objectId: string; sourceSpellCardId: number };
                    const object = nextState.core.objects[payload.objectId];
                    const activeFrame = getActiveResolutionFrame(nextState);
                    if (payload.sourceSpellCardId === 1812 && object && activeFrame?.kind !== 'mage-wars.divine-intervention') {
                        nextState = queueDivineIntervention(nextState, object);
                        changed = true;
                    }
                    continue;
                }
                if (isInteractionResolvedEvent(event)) {
                    if (event.payload.sourceId === MAGE_WARS_INTERACTION_SOURCE_IDS.MENTAL_CALM_CHOICE) {
                        const value = event.payload.value as { action?: string; event?: MageWarsArenaObjectAttackManaCostAvailableEvent } | undefined;
                        if (!value?.event || value.event.type !== MAGE_WARS_EVENTS.ARENA_OBJECT_ATTACK_MANA_COST_AVAILABLE || (value.action !== 'pay' && value.action !== 'cancel')) continue;
                        events.push(...resolveMageWarsAttackManaCost(nextState, value.event, ctx.random, value.action === 'pay'));
                        continue;
                    }
                    if (event.payload.sourceId === MAGE_WARS_INTERACTION_SOURCE_IDS.DIVINE_INTERVENTION) {
                        const value = event.payload.value as { action?: string; objectId?: string; zoneId?: ArenaZoneId } | undefined;
                        const frame = getActiveResolutionFrame(nextState);
                        const objectId = frame?.metadata?.objectId;
                        const context = frame?.metadata?.context as MageWarsRevealWindowContext | undefined;
                        if (!frame || frame.kind !== 'mage-wars.divine-intervention' || !value || value.objectId !== objectId) continue;
                        const object = nextState.core.objects[objectId as string];
                        const target = object?.anchoredToObjectId ? nextState.core.objects[object.anchoredToObjectId] : undefined;
                        const targetPlayer = object?.anchoredToPlayerId ? nextState.core.players[object.anchoredToPlayerId] : undefined;
                        if (!object || (!target && !targetPlayer) || (value.action !== 'skip' && (value.action !== 'teleport' || !nextState.core.arena.some((zone) => zone.id === value.zoneId)))) continue;
                        const resolved: MageWarsEvent[] = [];
                        const fromZoneId = target?.zoneId ?? targetPlayer!.mageZoneId;
                        if (value.action === 'teleport' && value.zoneId) resolved.push({ type: MAGE_WARS_EVENTS.SPELL_TELEPORT_RESOLVED,
                            payload: { playerId: object.ownerId, spellCardId: 1812, sourceAbilityId: 'mw.spell.1812.reveal',
                                ...(target ? { targetObjectId: target.id } : { targetPlayerId: targetPlayer!.id }),
                                fromZoneId, toZoneId: value.zoneId, distance: getMageWarsZoneDistance(nextState.core, fromZoneId, value.zoneId) ?? 0 },
                            sourceCommandType: ctx.command.type, timestamp: event.timestamp });
                        resolved.push({ type: MAGE_WARS_EVENTS.ARENA_OBJECT_DEFEATED,
                            payload: { objectId: object.id, ownerId: object.ownerId, sourceAbilityId: 'mw.spell.1812.reveal', spellCardId: 1812 },
                            sourceCommandType: ctx.command.type, timestamp: event.timestamp });
                        const completed = completeResolutionFrame(nextState, frame.id);
                        const simulated = { ...completed, core: resolved.reduce((core, nextEvent) => reduceEvent(core, nextEvent), completed.core) };
                        nextState = completed;
                        changed = true;
                        events.push(...resolved, ...(context ? resumeRevealWindow(simulated, context, ctx.random) : []));
                        continue;
                    }
                    if (event.payload.sourceId === MAGE_WARS_INTERACTION_SOURCE_IDS.ENCHANTMENT_REVEAL_WINDOW) {
                        const value = event.payload.value as Partial<MageWarsRevealWindowChoiceValue> | undefined;
                        const frame = getActiveResolutionFrame(nextState);
                        const window = frame?.metadata?.revealWindow as { objectId: string; ownerId: string; context: MageWarsRevealWindowContext } | undefined;
                        if (!frame || !window || !value || value.objectId !== window.objectId
                            || (value.action !== 'reveal' && value.action !== 'pass')) continue;
                        const object = nextState.core.objects[window.objectId];
                        if (!object || object.ownerId !== window.ownerId || object.revealed === true) continue;
                        const cost = resolveMageWarsEnchantmentRevealManaCost(nextState.core, object);
                        if (value.action === 'reveal' && (cost === undefined || nextState.core.players[object.ownerId].mana < cost)) continue;
                        const revealEvents: MageWarsEvent[] = value.action === 'reveal' ? executeCommand(nextState, {
                            type: MAGE_WARS_COMMANDS.REVEAL_ENCHANTMENT, playerId: object.ownerId,
                            payload: { objectId: object.id }, timestamp: event.timestamp,
                        }, ctx.random, true) : window.context.mandatoryPayment ? [{ type: MAGE_WARS_EVENTS.ARENA_OBJECT_DEFEATED,
                            payload: { objectId: object.id, ownerId: object.ownerId, sourceAbilityId: 'mw.spell.1806.block', spellCardId: 1806 },
                            sourceCommandType: ctx.command.type, timestamp: event.timestamp }] : [];
                        const completed = completeResolutionFrame(nextState, frame.id);
                        const simulated = { ...completed, core: revealEvents.reduce((core, nextEvent) => reduceEvent(core, nextEvent), completed.core) };
                        const context = { ...window.context, passedObjectIds: [...window.context.passedObjectIds, object.id] };
                        const isInterference = value.action === 'reveal' && object.sourceSpellCardId === 1812;
                        nextState = isInterference ? queueDivineIntervention(completed, object, context) : completed;
                        changed = true;
                        events.push(...revealEvents, ...(isInterference ? [] : resumeRevealWindow(simulated, context, ctx.random)));
                        continue;
                    }
                    if (event.payload.sourceId === MAGE_WARS_INTERACTION_SOURCE_IDS.TELEPORT_TRAP_CHOICE) {
                        const value = event.payload.value;
                        if (!isTeleportTrapChoiceValue(value)) continue;

                        const source = nextState.core.objects[value.sourceObjectId];
                        if (value.action === 'decline-payment') {
                            if (source?.kind === 'enchantment' && source.sourceSpellCardId === 1907 && source.revealed !== true) {
                                events.push({ type: MAGE_WARS_EVENTS.ARENA_OBJECT_DEFEATED, payload: { objectId: source.id, ownerId: source.ownerId, sourceAbilityId: 'mw.spell.1907.teleport-trap', spellCardId: 1907 }, sourceCommandType: ctx.command.type, timestamp: event.timestamp });
                            }
                            continue;
                        }
                        const target = nextState.core.objects[value.targetObjectId];
                        const targetZone = nextState.core.arena.find((zone) => zone.id === value.toZoneId);
                        const sourceZone = source?.anchoredToZoneId
                            ? nextState.core.arena.find((zone) => zone.id === source.anchoredToZoneId)
                            : undefined;
                        const actualDistance = sourceZone && targetZone
                            ? Math.abs(sourceZone.row - targetZone.row) + Math.abs(sourceZone.col - targetZone.col)
                            : undefined;
                        if (
                            !source
                            || source.kind !== 'enchantment'
                            || source.sourceSpellCardId !== 1907
                            || !source.anchoredToZoneId
                            || !target
                            || target.kind !== 'creature'
                            || target.zoneId !== value.fromZoneId
                            || !targetZone
                            || !sourceZone
                            || actualDistance !== value.distance
                            || actualDistance <= 0
                            || actualDistance > 2
                        ) {
                            continue;
                        }

                        if (source.revealed !== true) {
                            const cost = resolveMageWarsEnchantmentRevealManaCost(nextState.core, source);
                            if (cost === undefined || (nextState.core.players[source.ownerId]?.mana ?? 0) < cost) continue;
                            events.push({ type: MAGE_WARS_EVENTS.MANA_SPENT, payload: { playerId: source.ownerId, amount: cost, sourceAbilityId: 'mw.spell.1907.reveal', spellCardId: 1907 }, sourceCommandType: ctx.command.type, timestamp: event.timestamp });
                            events.push({ type: MAGE_WARS_EVENTS.ENCHANTMENT_REVEALED, payload: { objectId: source.id, sourceSpellCardId: 1907 }, sourceCommandType: ctx.command.type, timestamp: event.timestamp });
                        }

                        events.push({
                            type: MAGE_WARS_EVENTS.SPELL_TELEPORT_RESOLVED,
                            payload: {
                                playerId: source.ownerId,
                                spellCardId: 1907,
                                sourceAbilityId: 'mw.spell.1907.teleport-trap',
                                targetObjectId: target.id,
                                fromZoneId: target.zoneId,
                                toZoneId: targetZone.id,
                                distance: actualDistance,
                            },
                            sourceCommandType: ctx.command.type,
                            timestamp: event.timestamp,
                        });
                        events.push({
                            type: MAGE_WARS_EVENTS.ARENA_OBJECT_DEFEATED,
                            payload: {
                                objectId: source.id,
                                ownerId: source.ownerId,
                                sourceAbilityId: 'mw.spell.1907.teleport-trap',
                                spellCardId: 1907,
                            },
                            sourceCommandType: ctx.command.type,
                            timestamp: event.timestamp,
                        });
                        continue;
                    }
                    if (event.payload.sourceId === MAGE_WARS_INTERACTION_SOURCE_IDS.ENCHANTMENT_RESPONSE_REVEAL) {
                        if (!isEnchantmentResponseChoiceValue(event.payload.value)) continue;
                        const frame = getActiveResolutionFrame(nextState);
                        const context = readMageWarsResponseContext(frame);
                        if (
                            !context
                            || context.responseId !== event.payload.value.responseId
                            || context.responseObjectId !== event.payload.value.responseObjectId
                            || context.responseCardId !== event.payload.value.responseCardId
                        ) {
                            continue;
                        }

                        const resolved = resolveMageWarsEnchantmentResponse(
                            nextState,
                            context,
                            event.payload.value,
                            ctx.random,
                            event.timestamp ?? 0,
                        );
                        nextState = resolved.state;
                        changed = true;
                        events.push(...resolved.events);
                        continue;
                    }
                    if (event.payload.sourceId === MAGE_WARS_INTERACTION_SOURCE_IDS.UPKEEP_COST_CHOICE) {
                        if (!isUpkeepCostChoiceValue(event.payload.value)) continue;

                        const source = nextState.core.objects[event.payload.value.sourceObjectId];
                        const target = nextState.core.objects[event.payload.value.targetObjectId];
                        const player = nextState.core.players[event.payload.value.playerId];
                        if (
                            !source
                            || !target
                            || source.kind !== 'enchantment'
                            || source.sourceSpellCardId !== event.payload.value.sourceSpellCardId
                            || source.anchoredToObjectId !== target.id
                            || event.payload.value.playerId !== target.ownerId
                        ) {
                            continue;
                        }

                        if (event.payload.value.action === 'pay' && player && player.mana >= event.payload.value.amount) {
                            events.push({
                                type: MAGE_WARS_EVENTS.MANA_SPENT,
                                payload: {
                                    playerId: player.id,
                                    amount: event.payload.value.amount,
                                    sourceAbilityId: `mw.spell.${source.sourceSpellCardId}.upkeep`,
                                    spellCardId: source.sourceSpellCardId,
                                    targetObjectId: event.payload.value.targetObjectId,
                                },
                                sourceCommandType: ctx.command.type,
                                timestamp: event.timestamp,
                            });
                        } else {
                            events.push({
                                type: MAGE_WARS_EVENTS.ARENA_OBJECT_DEFEATED,
                                payload: {
                                    objectId: target.id,
                                    ownerId: target.ownerId,
                                    sourceAbilityId: `mw.spell.${source.sourceSpellCardId}.upkeep`,
                                    spellCardId: source.sourceSpellCardId,
                                },
                                sourceCommandType: ctx.command.type,
                                timestamp: event.timestamp,
                            });
                        }
                        continue;
                    }
                    if (event.payload.sourceId === MAGE_WARS_INTERACTION_SOURCE_IDS.UPKEEP_HEAL_TRANSFER_CHOICE) {
                        if (!isUpkeepHealTransferChoiceValue(event.payload.value)) continue;
                        if (event.payload.value.action === 'skip') continue;

                        const source = nextState.core.objects[event.payload.value.sourceObjectId];
                        const player = nextState.core.players[event.payload.value.playerId];
                        const target = getArenaObject(nextState.core, event.payload.value.targetObjectId);
                        if (
                            !source
                            || !player
                            || !target
                            || source.kind !== 'enchantment'
                            || source.sourceSpellCardId !== event.payload.value.sourceSpellCardId
                            || source.anchoredToObjectId !== target.id
                            || source.ownerId !== player.id
                            || !isMageWarsLivingArenaObject(target)
                        ) {
                            continue;
                        }

                        const maxAllowedHealing = Math.min(event.payload.value.maxHealing, player.damage);
                        if (event.payload.value.amount > maxAllowedHealing) continue;

                        const actualHealing = event.payload.value.amount;
                        if (actualHealing <= 0) continue;

                        const sourceAbilityId = `mw.spell.${source.sourceSpellCardId}.upkeep`;
                        events.push({
                            type: MAGE_WARS_EVENTS.SPELL_HEALING_ROLLED,
                            payload: {
                                playerId: player.id,
                                spellCardId: source.sourceSpellCardId,
                                sourceAbilityId,
                                targetPlayerId: player.id,
                                diceResults: [],
                                healing: event.payload.value.amount,
                                actualHealing,
                            },
                            sourceCommandType: ctx.command.type,
                            timestamp: event.timestamp,
                        });

                        events.push({
                            type: MAGE_WARS_EVENTS.UPKEEP_HEAL_TRANSFER_DAMAGE_AVAILABLE,
                            payload: {
                                playerId: player.id,
                                sourceObjectId: source.id,
                                sourceSpellCardId: source.sourceSpellCardId,
                                targetObjectId: target.id,
                                amount: actualHealing,
                            },
                            sourceCommandType: ctx.command.type,
                            timestamp: event.timestamp,
                        });
                        continue;
                    }
                    if (event.payload.sourceId === MAGE_WARS_INTERACTION_SOURCE_IDS.COUNTERSTRIKE_CHOICE) {
                        if (!isCounterstrikeChoiceValue(event.payload.value)) continue;
                        if (event.payload.value.action === 'pass') {
                            const defender = nextState.core.objects[event.payload.value.defenderObjectId];
                            if (defender?.guarding) {
                                events.push({
                                    type: MAGE_WARS_EVENTS.ARENA_OBJECT_ATTACK_GUARD_REMOVAL_AVAILABLE,
                                    payload: {
                                        ownerId: defender.ownerId,
                                        targetObjectId: defender.id,
                                        sourceAbilityId: 'mw.guard.melee-attack',
                                    },
                                    sourceCommandType: ctx.command.type,
                                    timestamp: event.timestamp,
                                });
                            }
                            continue;
                        }

                        events.push(...resolveMageWarsObjectAttackEvents({
                            state: nextState,
                            sourceCommandType: ctx.command.type,
                            timestamp: event.timestamp,
                            random: ctx.random,
                            attackerObjectId: event.payload.value.defenderObjectId,
                            attackProfileId: event.payload.value.counterstrikeAttackProfileId,
                            targetObjectId: event.payload.value.attackerObjectId,
                            actionCost: 'none',
                            allowCounterstrikeOpportunity: false,
                            removeGuardAfterMelee: false,
                            counterstrikeSourceObjectId: event.payload.value.counterstrikeSourceObjectId,
                            isCounterstrike: true,
                        }));
                        continue;
                    }
                    if (event.payload.sourceId === MAGE_WARS_INTERACTION_SOURCE_IDS.FEAR_HELMET_CHOICE) {
                        if (!isFearHelmetChoiceValue(event.payload.value)) continue;
                        const value = event.payload.value;
                        const attacker = value.attackerObjectId
                            ? nextState.core.objects[value.attackerObjectId]
                            : undefined;
                        const attackerMage = value.attackerId
                            ? nextState.core.players[value.attackerId]
                            : undefined;
                        const attackerRefId = value.attackerObjectId ?? value.attackerId;
                        const attackerOwnerId = attacker?.ownerId ?? attackerMage?.id;
                        const helmet = nextState.core.objects[value.helmetObjectId];
                        if (
                            (!attacker && !attackerMage)
                            || !attackerRefId
                            || !attackerOwnerId
                            || !helmet
                            || !isMageWarsFearHelmetArenaObject(helmet)
                            || helmet.anchoredToPlayerId !== value.originalTargetPlayerId
                            || !isMageWarsFearHelmetAttackBlocked(
                                nextState.core,
                                value.originalTargetPlayerId,
                                attackerRefId,
                            )
                        ) {
                            continue;
                        }

                        events.push({
                            type: MAGE_WARS_EVENTS.ATTACK_MISSED,
                            payload: {
                                ...(attacker
                                    ? { attackerObjectId: attacker.id }
                                    : { attackerId: attackerMage!.id }),
                                targetPlayerId: value.originalTargetPlayerId,
                                sourceAbilityId: 'mw.spell.3720.fear-helmet',
                                effectDieResult: value.effectDieResult,
                            },
                            sourceCommandType: ctx.command.type,
                            timestamp: event.timestamp,
                        });

                        if (value.action === 'guard') {
                            if (attacker && attacker.kind !== 'creature') continue;
                            events.push({
                                type: MAGE_WARS_EVENTS.GUARD_GAINED,
                                payload: {
                                    playerId: attackerOwnerId,
                                    ...(attacker ? { targetObjectId: attacker.id } : {}),
                                },
                                sourceCommandType: ctx.command.type,
                                timestamp: event.timestamp,
                            });
                            continue;
                        }
                        if (value.action === 'cancel') continue;
                        if (value.action !== 'retarget') continue;

                        if (attacker) {
                            events.push(...resolveMageWarsObjectAttackEvents({
                                state: nextState,
                                sourceCommandType: ctx.command.type,
                                timestamp: event.timestamp ?? 0,
                                random: ctx.random,
                                attackerObjectId: attacker.id,
                                attackProfileId: value.attackProfileId,
                                targetPlayerId: value.targetPlayerId,
                                targetObjectId: value.targetObjectId,
                                actionCost: 'none',
                                allowCounterstrikeOpportunity: value.allowCounterstrikeOpportunity,
                                removeGuardAfterMelee: value.removeGuardAfterMelee,
                                counterstrikeSourceObjectId: value.counterstrikeSourceObjectId,
                            }));
                        } else if (attackerMage && value.targetPlayerId) {
                            events.push(...resolveMageWarsBasicAttackEvents({
                                state: nextState,
                                sourceCommandType: ctx.command.type,
                                timestamp: event.timestamp ?? 0,
                                random: ctx.random,
                                attackerId: attackerMage.id,
                                defenderId: value.targetPlayerId,
                            }));
                        }
                        continue;
                    }
                    if (event.payload.sourceId === MAGE_WARS_INTERACTION_SOURCE_IDS.UPKEEP_EQUIPMENT_DIRECT_DAMAGE_CHOICE) {
                        const value = event.payload.value;
                        if (!isUpkeepEquipmentDirectDamageChoiceValue(value)) continue;
                        if (value.action === 'skip') continue;

                        const source = nextState.core.objects[value.sourceObjectId];
                        const player = nextState.core.players[value.playerId];
                        const target = getArenaObject(nextState.core, value.targetObjectId);
                        const matchingSource = target
                            ? resolveMageWarsEquipmentUpkeepDirectDamage(nextState.core, target)
                                .some((candidate) => (
                                    candidate.sourceObjectId === value.sourceObjectId
                                    && candidate.sourceSpellCardId === value.sourceSpellCardId
                                    && candidate.ownerId === value.playerId
                                    && candidate.effect.amount === value.amount
                                ))
                            : false;
                        if (
                            !source
                            || source.kind !== 'equipment'
                            || source.sourceSpellCardId !== value.sourceSpellCardId
                            || source.ownerId !== value.playerId
                            || source.anchoredToPlayerId !== value.playerId
                            || !player
                            || !target
                            || !isMageWarsLivingArenaObject(target)
                            || !matchingSource
                            || player.mana < value.amount
                        ) {
                            continue;
                        }

                        const sourceAbilityId = `mw.spell.${source.sourceSpellCardId}.upkeep`;
                        events.push({
                            type: MAGE_WARS_EVENTS.MANA_SPENT,
                            payload: {
                                playerId: player.id,
                                amount: value.amount,
                                sourceAbilityId,
                                spellCardId: source.sourceSpellCardId,
                                targetObjectId: target.id,
                            },
                            sourceCommandType: ctx.command.type,
                            timestamp: event.timestamp,
                        });
                        events.push(...createMageWarsDirectDamageResolutionEvents(
                            nextState,
                            {
                                targetObjectId: target.id,
                                sourcePlayerId: player.id,
                                sourceAbilityId,
                                amount: value.amount,
                            },
                            ctx.command.type,
                            event.timestamp,
                        ));
                        continue;
                    }
                    if (event.payload.sourceId === MAGE_WARS_INTERACTION_SOURCE_IDS.BATTLE_FURY_CHOICE) {
                        if (!isBattleFuryChoiceValue(event.payload.value)) continue;
                        const attacker = nextState.core.objects[event.payload.value.attackerObjectId];
                        if (
                            !attacker
                            || attacker.temporaryTraits?.battleFuryExtraAttackAvailable !== true
                        ) {
                            continue;
                        }
                        events.push({
                            type: MAGE_WARS_EVENTS.BATTLE_FURY_CONSUMED,
                            payload: {
                                ownerId: attacker.ownerId,
                                attackerObjectId: attacker.id,
                                sourceAbilityId: 'mw.spell.3416.battle-fury',
                                spellCardId: 3416,
                            },
                            sourceCommandType: ctx.command.type,
                            timestamp: event.timestamp,
                        });
                        if (event.payload.value.action === 'attack') {
                            events.push(...resolveMageWarsObjectAttackEvents({
                                state: nextState,
                                sourceCommandType: ctx.command.type,
                                timestamp: event.timestamp,
                                random: ctx.random,
                                attackerObjectId: attacker.id,
                                attackProfileId: event.payload.value.attackProfileId,
                                targetPlayerId: event.payload.value.targetPlayerId,
                                targetObjectId: event.payload.value.targetObjectId,
                                actionCost: 'none',
                                allowCounterstrikeOpportunity: true,
                                removeGuardAfterMelee: true,
                                skipBattleFury: true,
                            }));
                        }
                        continue;
                    }
                    if (event.payload.sourceId !== MAGE_WARS_INTERACTION_SOURCE_IDS.DEFENSE_CHOICE) continue;
                    if (!isDefenseChoiceValue(event.payload.value)) continue;

                    if (event.payload.value.action === 'pass') {
                        events.push(...resolveAttackAfterDefenseChoice(
                            nextState,
                            ctx.command.type,
                            event.timestamp,
                            ctx.random,
                            event.payload.value,
                        ));
                        continue;
                    }

                    const defenseProfile = event.payload.value.defenderObjectId
                        ? getMageWarsObjectDefenseProfile(
                            nextState.core.objects[event.payload.value.defenderObjectId],
                            event.payload.value.defenseProfileId,
                            nextState.core,
                        )
                        : event.payload.value.defenderId
                            ? getMageWarsPlayerDefenseProfile(
                                nextState.core,
                                nextState.core.players[event.payload.value.defenderId] ?? { id: event.payload.value.defenderId },
                                event.payload.value.defenseProfileId,
                            )
                            : undefined;
                    if (defenseProfile && isMageWarsObjectDefenseProfileAutomatic(defenseProfile)) {
                        events.push({
                            type: MAGE_WARS_EVENTS.ATTACK_MISSED,
                            payload: {
                                attackerObjectId: event.payload.value.attackerObjectId,
                                targetPlayerId: event.payload.value.defenderId,
                                targetObjectId: event.payload.value.defenderObjectId,
                                sourceAbilityId: `mw.defense.${event.payload.value.defenseProfileId}`,
                                defenseProfileId: event.payload.value.defenseProfileId,
                            },
                            sourceCommandType: ctx.command.type,
                            timestamp: event.timestamp,
                        });
                        const consumedSource = defenseProfile.consumesSource && defenseProfile.sourceObjectId
                            ? createMageWarsArenaObjectSourceConsumeAvailableEvent(
                                nextState.core,
                                defenseProfile.sourceObjectId,
                                ctx.command.type,
                                event.timestamp,
                                'mw.enchantment.block.consume',
                            )
                            : undefined;
                        if (consumedSource) events.push(consumedSource);
                        const guardRemoval = createCounterstrikeGuardRemovalAfterDefense(
                            nextState, event.payload.value, ctx.command.type, event.timestamp,
                        );
                        if (guardRemoval) events.push(guardRemoval);
                        continue;
                    }

                    const defenseEvents = event.payload.value.defenderObjectId
                        ? resolveMageWarsArenaObjectDefenseEvents({
                            state: nextState,
                            sourceCommandType: ctx.command.type,
                            timestamp: event.timestamp,
                            random: ctx.random,
                            defenderObjectId: event.payload.value.defenderObjectId,
                            defenseProfileId: event.payload.value.defenseProfileId,
                        })
                        : event.payload.value.defenderId
                            ? resolveMageWarsMageDefenseEvents({
                                state: nextState,
                                sourceCommandType: ctx.command.type,
                                timestamp: event.timestamp,
                                random: ctx.random,
                                defenderId: event.payload.value.defenderId,
                                defenseProfileId: event.payload.value.defenseProfileId,
                            })
                            : [];
                    events.push(...defenseEvents);
                    const defenseRoll = defenseEvents.find((candidate) => (
                        candidate.type === MAGE_WARS_EVENTS.ARENA_OBJECT_DEFENSE_ROLLED
                        || candidate.type === MAGE_WARS_EVENTS.MAGE_DEFENSE_ROLLED
                    )) as MageWarsArenaObjectDefenseRolledEvent | undefined;
                    if (defenseRoll?.payload.success) {
                        events.push({
                            type: MAGE_WARS_EVENTS.ATTACK_MISSED,
                            payload: {
                                attackerObjectId: event.payload.value.attackerObjectId,
                                targetPlayerId: event.payload.value.defenderId,
                                targetObjectId: event.payload.value.defenderObjectId,
                                sourceAbilityId: `mw.defense.${event.payload.value.defenseProfileId}`,
                                defenseProfileId: event.payload.value.defenseProfileId,
                                effectDieResult: defenseRoll.payload.rawEffectDieResult,
                            },
                            sourceCommandType: ctx.command.type,
                            timestamp: event.timestamp,
                        });
                        const consumedSource = event.payload.value.counterstrikeSourceObjectId
                            ? createMageWarsCounterstrikeSourceConsumeAvailableEvent(
                                nextState.core,
                                event.payload.value.counterstrikeSourceObjectId,
                                ctx.command.type,
                                event.timestamp,
                            )
                            : undefined;
                        if (consumedSource) events.push(consumedSource);
                        const guardRemoval = createCounterstrikeGuardRemovalAfterDefense(
                            nextState, event.payload.value, ctx.command.type, event.timestamp,
                        );
                        if (guardRemoval) events.push(guardRemoval);
                    } else {
                        events.push(...resolveAttackAfterDefenseChoice(
                            nextState,
                            ctx.command.type,
                            event.timestamp,
                            ctx.random,
                            event.payload.value,
                        ));
                    }
                    continue;
                }

            }

            if (!changed && events.length === 0) return undefined;
            return {
                ...(changed ? { state: nextState } : {}),
                ...(events.length > 0 ? { events } : {}),
            };
        },
    };
}
