import { battleFuryEvent } from './execute';
import { sweepTargets } from './validate';
import type { SweepContinuation } from './events';
import { beginUpkeep, resumeUpkeep } from './flowHooks';
import { MAGE_GIFT_SOURCE, offerMageGift, type MageGift, type MageGiftChoice } from './standardMageChoices';
import { createGuardRemoval, createCounterstrikeAvailableEvent, mageMeleeProfile } from './melee';
import type { MageWarsCounterstrikeAvailableEvent } from './events';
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
import { attackTarget } from './wallTargets';
import { chainJumpTargets, executeMageWarsSpellAbility, resolveMageWarsTrapAttack } from './spellAbilityExecutors';
import { ARCANE_ZAP, getMageWarsSpellCardFromConfig } from '../data/configPackage';
import { MAGE_WARS_COMMANDS, type MageWarsCastSpellCommand } from './commands';
import { reduceEvent } from './reducer';
import {
    createMageWarsArenaObjectSourceConsumeAvailableEvent,
    createMageWarsCounterstrikeSourceConsumeAvailableEvent,
} from './sourceConsumeEvents';
import { resolveMageWarsSpellAttackAfterDefense } from './spellAbilityExecutors';
import { redirectDestination, redirectsEquipment, resolveMageWarsRedirectCosts } from './redirectCost';
import { resolveMageWarsAttackManaCost } from './attackManaCost';
import type { MageWarsArenaObjectAttackManaCostAvailableEvent } from './events';
import { createMageWarsRevealWindowEvent, discardOtherMandatory, type MageWarsRevealWindowContext } from './enchantmentRevealWindow';
import { resolveMageWarsCreatureActionActor } from './creatureAction';
import {
    getMageWarsPlayerDefenseProfile,
    getMageWarsObjectDefenseProfile,
    getMageWarsObjectAttackProfile,
    isMageWarsObjectDefenseProfileAutomatic,
    actualMageWarsHealing,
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
    COUNTER_ORDER: 'mw.counter-order',
    TRAP_ORDER: 'mw.trap-order',
    UPKEEP_ORDER: 'mw.upkeep-order',
    UPKEEP_COST_CHOICE: 'mw.upkeep-cost.choice',
    UPKEEP_EQUIPMENT_DIRECT_DAMAGE_CHOICE: 'mw.upkeep-equipment-direct-damage.choice',
    UPKEEP_HEAL_TRANSFER_CHOICE: 'mw.upkeep-heal-transfer.choice',
    ENCHANTMENT_RESPONSE_REVEAL: 'mw.enchantment-response.reveal',
    ENCHANTMENT_REVEAL_WINDOW: 'mw.enchantment-reveal-window',
    SWEEP: 'mw.sweep',
    CHAIN_JUMP: 'mw.chain-jump',
    DIVINE_INTERVENTION: 'mw.divine-intervention',
    INFERNO_TRAP_CHOICE: 'mw.inferno-trap.choice',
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
        attackerObjectId?: string;
        attackerId?: string;
        attackProfileId: string;
        weaponId?: string;
        targetPlayerId?: string;
        targetObjectId?: string;
    }
    | {
        action: 'pass';
        attackerObjectId?: string;
        attackerId?: string;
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
        equipmentId?: string;
        destination?: ArenaZoneId;
        cancel?: boolean;
        responseId: string;
        responseObjectId: string;
        responseCardId: MageWarsHiddenResponseCardId;
    };

export type MageWarsInfernoTrapChoiceValue = {
    action: 'pay' | 'decline-payment';
    sourceObjectId: string;
    sourceSpellCardId: 1823;
    targetPlayerId?: string;
    targetObjectId?: string;
};

export type MageWarsTeleportTrapChoiceValue = {
    action: 'teleport';
    sourceObjectId: string;
    sourceSpellCardId: number;
    targetObjectId?: string;
    targetPlayerId?: string;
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

export type MageWarsCounterstrikeChoiceValue = Omit<MageWarsCounterstrikeAvailableEvent['payload'], 'ownerId' | 'sourceAbilityId'> & {
    action: 'counterstrike' | 'pass';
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
        chainPath?: import('./events').ChainPath;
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
        chainPath?: import('./events').ChainPath;
        spellPayload?: MageWarsCastSpellCommand['payload'];
    };

function isInteractionResolvedEvent(event: GameEvent): event is GameEvent<typeof INTERACTION_EVENTS.RESOLVED, {
    playerId: string;
    sourceId?: string;
    value?: unknown;
}> {
    return event.type === INTERACTION_EVENTS.RESOLVED;
}

function isCounterstrikeChoiceValue(value: unknown): value is MageWarsCounterstrikeChoiceValue {
    if (!value || typeof value !== 'object') return false;
    const candidate = value as Partial<MageWarsCounterstrikeChoiceValue>;
    if (candidate.action !== 'counterstrike' && candidate.action !== 'pass') return false;
    return (typeof candidate.attackerObjectId === 'string') !== (typeof candidate.attackerId === 'string')
        && (typeof candidate.defenderObjectId === 'string') !== (typeof candidate.defenderId === 'string')
        && typeof candidate.incomingAttackProfileId === 'string'
        && typeof candidate.counterstrikeAttackProfileId === 'string';
}

function isBattleFuryChoiceValue(value: unknown): value is MageWarsBattleFuryChoiceValue {
    if (!value || typeof value !== 'object') return false;
    const candidate = value as Partial<MageWarsBattleFuryChoiceValue>;
    if (candidate.action === 'pass') return (typeof candidate.attackerObjectId === 'string' || typeof candidate.attackerId === 'string');
    return candidate.action === 'attack'
        && (typeof candidate.attackerObjectId === 'string' || typeof candidate.attackerId === 'string')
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
        && (typeof candidate.targetObjectId === 'string' || typeof candidate.targetPlayerId === 'string')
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
    if (value.attackerId && value.defenderId && !value.spellCardId && !value.isCounterstrike) {
        return resolveMageWarsBasicAttackEvents({
            state,
            sourceCommandType: commandType,
            timestamp: timestamp ?? 0,
            random,
            attackerId: value.attackerId,
            defenderId: value.defenderId,
            skipFearHelmet: true,
            afterDefense: true, skipPreDefenseEffects: true,
            allowDefenseOpportunity: false,
            actionCost: 'none',
        });
    }
    if (value.attackerId && value.defenderObjectId && value.spellCardId) {
        return resolveMageWarsSpellAttackAfterDefense({ state, sourceCommandType: commandType, timestamp: timestamp ?? 0,
            random, attackerId: value.attackerId, defenderObjectId: value.defenderObjectId, spellCardId: value.spellCardId, chainPath: value.chainPath, spellPayload: value.spellPayload });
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
            chainPath: value.chainPath, spellPayload: value.spellPayload,
        });
    }
    return resolveMageWarsObjectAttackEvents({
        state,
        sourceCommandType: commandType,
        timestamp: timestamp ?? 0,
        random,
        attackerObjectId: value.attackerObjectId,
        attackerPlayerId: value.attackerId,
        attackProfileId: value.incomingAttackProfileId,
        targetPlayerId: value.defenderId,
        targetObjectId: value.defenderObjectId,
        actionCost: 'none',
        allowDefenseOpportunity: false,
        allowCounterstrikeOpportunity: value.allowCounterstrikeOpportunity,
        removeGuardAfterMelee: value.removeGuardAfterMelee,
        isCounterstrike: value.isCounterstrike,
        counterstrikeSourceObjectId: value.counterstrikeSourceObjectId,
        afterDefense: true, skipPreDefenseEffects: true,
    });
}

function resolveMeleeAfterEvasion(
    state: MatchState<MageWarsCore>,
    value: MageWarsDefenseChoiceValue,
    commandType: string,
    timestamp: number | undefined,
): MageWarsEvent | undefined {
    if (value.isCounterstrike) {
        return createGuardRemoval(state.core, commandType,
            { targetObjectId: value.attackerObjectId, targetPlayerId: value.attackerId }, 'melee', timestamp ?? 0);
    }
    if (value.spellCardId !== undefined || state.core.activeCreatureAction?.strike) return undefined;
    const attacker = value.attackerObjectId
        ? state.core.objects[value.attackerObjectId] : state.core.players[value.attackerId!];
    if (!attacker) return undefined;
    const profile = 'kind' in attacker
        ? getMageWarsObjectAttackProfile(attacker, value.incomingAttackProfileId)
        : mageMeleeProfile(attacker);
    if (!profile) return undefined;
    const target = { targetObjectId: value.defenderObjectId, targetPlayerId: value.defenderId };
    if (value.allowCounterstrikeOpportunity) {
        const counter = createCounterstrikeAvailableEvent(
            state.core, commandType, attacker, target, profile, 0, timestamp ?? 0,
        );
        if (counter) return counter;
    }
    return value.removeGuardAfterMelee
        ? createGuardRemoval(state.core, commandType, target, profile.rangeKind, timestamp ?? 0) : undefined;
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

    // 规则书第 21 页。已经触发的强制结界不能继续暗置。原法术已被反制或替换后，
    // 其余结界失去原响应对象，按未付费展示处理，不能重复反制或退回施法费。
    // 无力支付的展示选项同样使用 reveal，必须以实际能否结算为准。
    const cost = resolveMageWarsEnchantmentRevealManaCost(state.core, responseObject);
    const canPay = cost !== undefined && state.core.players[responseObject.ownerId].mana >= cost;
    if (choice.action !== 'decline-payment' && canPay) {
        events.push(...discardOtherMandatory(state.core, context.otherMandatory, context.sourceCommandType, timestamp));
    }
    if (context.kind === 'spell-counter') {
        const boundSource = context.boundSourceObjectId ? { boundSourceObjectId: context.boundSourceObjectId } : {};
        if (isMageWarsPayableSpellCounterResponseCardId(context.responseCardId)) {
            if (choice.action === 'decline-payment' || !canPay) {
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
                if (responseSourceConsumed) events.push(responseSourceConsumed);
                const simulated = { ...state, core: events.reduce(reduceEvent, state.core) };
                events.push(...executeCommand(simulated, command, random, true, {
                    playerId: command.playerId, caster: context.caster, spellCardId: context.spellCardId,
                    manaCost: context.manaCost, castMode: context.castMode, ...boundSource,
                    objectManaCost: context.objectManaCost, playerManaCost: context.playerManaCost,
                }));
                return { state: completeResolutionFrame(state, context.responseId), events };
            }
            const spell = getMageWarsSpellCardFromConfig(responseObject.sourceSpellCardId);
            const reduction = spell && resolveMageWarsEquipmentSpellCostReductionSource(state.core, responseObject.ownerId, spell, 'reveal');
            if (reduction) events.unshift({
                type: MAGE_WARS_EVENTS.SPELL_COST_REDUCTION_USED,
                payload: { sourceObjectId: reduction.objectId, sourceAbilityId: reduction.abilityId, roundNumber: state.core.turnNumber },
                sourceCommandType: context.sourceCommandType, timestamp,
            });
            events.unshift({
                type: MAGE_WARS_EVENTS.MANA_SPENT,
                payload: {
                    playerId: responseObject.ownerId,
                    amount: cost,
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
            events.push(...executeCommand(responseState, command, random, true, {
                playerId: command.playerId, caster: context.originalCaster, spellCardId: context.spellCardId,
                manaCost: context.originalManaCost, castMode: context.originalCastMode,
                objectManaCost: context.originalObjectManaCost, playerManaCost: context.originalPlayerManaCost,
                boundSourceObjectId: context.boundSourceObjectId,
            }));
            return { state: completeResolutionFrame(state, context.responseId), events };
        }
        if (choice.action !== 'redirect') return { state, events: [] };
        const redirectedCaster = { kind: 'mage' as const, playerId: responseObject.ownerId };
        const needsEquipment = redirectsEquipment(context.spellCardId);
        const destinationKey = redirectDestination(context.spellCardId);
        if (choice.cancel ? (!needsEquipment && !destinationKey) || choice.equipmentId || choice.destination
            : needsEquipment !== Boolean(choice.equipmentId) || Boolean(destinationKey) !== Boolean(choice.destination)) {
            return { state, events: [] };
        }
        const redirectedTarget = choice.equipmentId ? { targetObjectId: choice.equipmentId }
            : context.originalCaster.kind === 'mage'
            ? { targetPlayerId: context.originalCaster.playerId }
            : { targetObjectId: context.originalCaster.objectId };
        const costs = resolveMageWarsRedirectCosts(state.core, context, choice.equipmentId, choice.destination);
        if (!costs) return { state, events: [] };
        const { revealCost, redirectedManaCost, manaDifference, revealReduction, castReduction } = costs;
        const responder = state.core.players[responseObject.ownerId];
        if (!responder || responder.mana < revealCost + (choice.cancel ? 0 : manaDifference)) return { state, events: [] };
        if (choice.cancel) {
            events.push({ type: MAGE_WARS_EVENTS.MANA_SPENT, payload: { playerId: responder.id, amount: revealCost,
                sourceAbilityId: 'mw.spell.1905.reveal', spellCardId: context.responseCardId }, sourceCommandType: context.sourceCommandType, timestamp });
            if (revealReduction) events.push({ type: MAGE_WARS_EVENTS.SPELL_COST_REDUCTION_USED, payload: {
                sourceObjectId: revealReduction.objectId, sourceAbilityId: revealReduction.abilityId, roundNumber: state.core.turnNumber,
            }, sourceCommandType: context.sourceCommandType, timestamp });
            events.push({ type: MAGE_WARS_EVENTS.SPELL_COUNTERED, payload: {
                responseCardId: context.responseCardId, responseObjectId: context.responseObjectId, spellCardId: context.spellCardId,
                spellOwnerId: context.originalSpellOwnerId, caster: context.originalCaster, manaCost: context.originalManaCost,
                boundSourceObjectId: context.boundSourceObjectId,
            }, sourceCommandType: context.sourceCommandType, timestamp });
            if (!context.boundSourceObjectId) events.push({ type: MAGE_WARS_EVENTS.SPELL_DISCARDED,
                payload: { playerId: context.originalSpellOwnerId, spellCardId: context.spellCardId, reason: 'cast-countered' },
                sourceCommandType: context.sourceCommandType, timestamp });
            if (responseSourceConsumed) events.push(responseSourceConsumed);
            return { state: completeResolutionFrame(state, context.responseId), events };
        }

        const {
            casterObjectId: _casterObjectId,
            targetPlayerId: _targetPlayerId,
            targetObjectId: _targetObjectId,
            targetZoneId: _targetZoneId,
            targetWallEdgeId: _targetWallEdgeId,
            newTargetPlayerId: _newTargetPlayerId,
            newTargetObjectId: _newTargetObjectId,
            newTargetZoneId: _newTargetZoneId,
            pushToZoneId: _pushToZoneId,
            ...originalEffectPayload
        } = context.originalPayload;
        const command: MageWarsCastSpellCommand = {
            type: MAGE_WARS_COMMANDS.CAST_SPELL,
            playerId: responseObject.ownerId,
            timestamp,
            payload: {
                ...originalEffectPayload,
                ...(destinationKey ? { [destinationKey]: choice.destination } : {}),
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
    const originalAttacker = originalAttackerObject ?? originalAttackerPlayer;
    const originalAttackProfile = originalAttackerObject
        ? getMageWarsObjectAttackProfile(originalAttackerObject, context.attackProfileId)
        : originalAttackerPlayer && context.attackProfileId === 'mage-basic-melee'
            ? mageMeleeProfile(originalAttackerPlayer) : undefined;
    const isBasicMageAttack = originalAttackerPlayer && originalDefenderPlayer && !context.isCounterstrike;
    if (!context.spellAttack && (!originalAttacker || (!originalDefenderObject && !originalDefenderPlayer) || !originalAttackProfile)) {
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

    const paidForReversal = choice.action !== 'decline-payment' && canPay;
    if (paidForReversal && !context.unavoidable) {
        events.unshift({ type: MAGE_WARS_EVENTS.MANA_SPENT, payload: { playerId: responseObject.ownerId, amount: cost, sourceAbilityId: 'mw.spell.1904.reveal', spellCardId: 1904 }, sourceCommandType: context.sourceCommandType, timestamp });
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

    if (context.spellAttack) {
        const { command, chainPath } = context.spellAttack;
        const spell = getMageWarsSpellCardFromConfig(command.payload.spellCardId)!;
        const resumed = completeResolutionFrame(state, context.responseId);
        const simulated = { ...resumed, core: events.reduce((core, ev) => reduceEvent(core, ev), resumed.core) };
        const redirected = reversed ? { ...command, payload: { ...command.payload,
            targetObjectId: context.attackerObjectId, targetPlayerId: context.attackerPlayerId,
        } } : command;
        events.push(...executeMageWarsSpellAbility({
            ownerId: command.playerId, timestamp, state: simulated, command: redirected, spell,
            random, manaCost: command.payload.manaCost, chainPath,
            skipDefense: reversed, dazeChecked: true, skipEnchantmentRevealWindow: true,
        }));
        return { state: resumed, events };
    }

    const declined = !reversed && !context.unavoidable;
    const resumedAttack = { ...state, core: events.reduce(reduceEvent, state.core) };
    const continuation = isBasicMageAttack
        ? resolveMageWarsBasicAttackEvents({
            state: resumedAttack,
            sourceCommandType: context.sourceCommandType,
            timestamp,
            random,
            attackerId: originalAttackerPlayer!.id,
            defenderId: reversed ? originalAttackerPlayer!.id : originalDefenderPlayer!.id,
            skipFearHelmet: true,
            skipPreDefenseEffects: !declined, dazeChecked: true, skipPreAttackManaCosts: true,
            allowDefenseOpportunity: declined,
            actionCost: 'none',
            redirectedStrike: reversed,
        })
        : !reversed
            ? resolveMageWarsObjectAttackEvents({
                state: resumedAttack,
                sourceCommandType: context.sourceCommandType,
                timestamp,
                random,
                attackerObjectId: originalAttackerObject?.id,
                attackerPlayerId: originalAttackerPlayer?.id,
                attackProfileId: context.attackProfileId,
                ...(originalDefenderObject ? { targetObjectId: originalDefenderObject.id } : { targetPlayerId: originalDefenderPlayer!.id }),
                actionCost: 'none',
                allowDefenseOpportunity: declined,
                allowCounterstrikeOpportunity: context.allowCounterstrikeOpportunity,
                removeGuardAfterMelee: context.removeGuardAfterMelee,
                counterstrikeSourceObjectId: context.counterstrikeSourceObjectId,
                isCounterstrike: context.isCounterstrike,
                skipPreDefenseEffects: !declined, dazeChecked: true, skipPreAttackManaCosts: true,
            })
            : resolveMageWarsObjectAttackEvents({
                state: resumedAttack,
                sourceCommandType: context.sourceCommandType,
                timestamp,
                random,
                // FAQ 16。攻击者打自己，原防守者只提供范围起点。
                attackerObjectId: originalAttackerObject?.id,
                attackerPlayerId: originalAttackerPlayer?.id,
                redirectedFrom: originalDefenderObject?.zoneId ?? originalDefenderPlayer?.mageZoneId,
                redirectedStrike: true,
                attackProfileId: context.attackProfileId,
                ...(originalAttackerPlayer ? { targetPlayerId: originalAttackerPlayer.id }
                    : originalAttackerObject?.kind === 'equipment' && originalAttackerObject.anchoredToPlayerId
                        ? { targetPlayerId: originalAttackerObject.anchoredToPlayerId }
                        : { targetObjectId: originalAttackerObject!.id }),
                actionCost: 'none',
                allowDefenseOpportunity: declined,
                allowCounterstrikeOpportunity: false,
                removeGuardAfterMelee: false,
                counterstrikeSourceObjectId: context.counterstrikeSourceObjectId,
                isCounterstrike: context.isCounterstrike,
                skipPreDefenseEffects: !declined, dazeChecked: true, skipPreAttackManaCosts: true,
            });

    events.push(...continuation);
    if (originalAttacker && originalAttackProfile && reversed && !state.core.activeCreatureAction?.strike && !context.isCounterstrike && originalAttackProfile.rangeKind === 'melee') {
        const target = { targetObjectId: originalDefenderObject?.id, targetPlayerId: originalDefenderPlayer?.id };
        const response = createCounterstrikeAvailableEvent(
            state.core, context.sourceCommandType, originalAttacker, target, originalAttackProfile, 0, timestamp,
        ) ?? createGuardRemoval(state.core, context.sourceCommandType, target, 'melee', timestamp);
        if (response) events.push(response);
    }
    return {
        state: completeResolutionFrame(state, context.responseId),
        events,
    };
}

// FAQ 第 3 页。原地传送同样取消当前行动，不重新选择目标，不退费。
function cancelAfterIntervention(state: MatchState<MageWarsCore>, context: MageWarsRevealWindowContext,
    movedId: string, random: RandomFn): MageWarsEvent[] | undefined {
    const c = context.continuation;
    if (c.kind === 'phase-end' || c.kind === 'activation' || c.kind === 'after-move') return undefined;
    if (c.kind === 'cast' || c.kind === 'spell-ability') {
        const { playerId, payload } = c.command;
        // 区域攻击中传送离开的本次受击者失效，即便原地传送。保留其余尚未处理的目标。
        if (c.kind === 'spell-ability' && payload.targetZoneId && context.rolled?.rolledTargetId === movedId
            && context.rolled.remainingTargets && (payload.casterObjectId ?? playerId) !== movedId) {
            const remainingTargets = context.rolled.remainingTargets.filter(id => id !== movedId);
            if (!remainingTargets.length) return [];
            return resumeRevealWindow(state, { ...context, playerIds: [], objectIds: [], zoneIds: [],
                rolled: { ...context.rolled, remainingTargets } }, random);
        }
        const selected = payload.targetObjectId ? state.core.objects[payload.targetObjectId] : undefined;
        if (![payload.casterObjectId ?? playerId, payload.targetPlayerId, payload.targetObjectId,
            selected?.kind === 'equipment' ? selected.anchoredToPlayerId : undefined,
            payload.newTargetPlayerId, payload.newTargetObjectId].includes(movedId)) return undefined;
        if (payload.spellCardId === ARCANE_ZAP || c.kind === 'spell-ability' || c.payment?.boundSourceObjectId) return [];
        return [{ type: MAGE_WARS_EVENTS.SPELL_DISCARDED,
            payload: { playerId, spellCardId: payload.spellCardId, reason: 'cast-cancelled' },
            sourceCommandType: c.command.type, timestamp: c.timestamp }];
    }
    const { timestamp, sourceCommandType, actionCost } = c.params;
    const meta = { sourceCommandType, timestamp };
    const events: MageWarsEvent[] = [];
    const attackerObjectId = c.kind === 'object-attack' ? c.params.attackerObjectId : undefined;
    const actor = attackerObjectId ? state.core.objects[attackerObjectId] : undefined;
    const attackerId = c.kind === 'basic-attack' ? c.params.attackerId : c.params.attackerPlayerId ?? actor?.ownerId;
    const target = c.kind === 'basic-attack' ? { targetPlayerId: c.params.defenderId }
        : { targetObjectId: c.params.targetObjectId, targetPlayerId: c.params.targetPlayerId };
    if (!attackerId || ![actor?.kind === 'creature' ? actor.id : attackerId,
        target.targetPlayerId, target.targetObjectId].includes(movedId)) return undefined;
    const profile = actor && c.kind === 'object-attack'
        ? getMageWarsObjectAttackProfile(actor,c.params.attackProfileId) : mageMeleeProfile(state.core.players[attackerId]);
    if (c.kind === 'basic-attack') {
        events.push({ type: MAGE_WARS_EVENTS.ATTACK_DECLARED, ...meta,
            payload: { attackerId, defenderId: c.params.defenderId, actionCost, diceResults: [], baseDamage: 0 } });
    } else {
        events.push({ type: MAGE_WARS_EVENTS.ARENA_OBJECT_ATTACK_DECLARED, ...meta,
            payload: { ownerId: attackerId, attackerObjectId, attackProfileId: c.params.attackProfileId, ...target,
                diceResults: [], baseDamage: 0, strikeIndex: 0, strikeCount: profile?.strikeCount ?? 1, actionCost } });
    }
    events.push({ type: MAGE_WARS_EVENTS.ATTACK_MISSED, ...meta,
        payload: { ...(actor ? { attackerObjectId } : { attackerId }), ...target, sourceAbilityId: 'mw.spell.1812.reveal' } });
    if (state.core.activeCreatureAction?.strike) {
        events.push({ type: MAGE_WARS_EVENTS.STRIKE_PROGRESS, payload: {}, ...meta });
    }
    const removal = createGuardRemoval(state.core, sourceCommandType, target, profile?.rangeKind ?? 'melee', timestamp);
    if (removal) events.push(removal);
    return events;
}

function resumeRevealWindow(state: MatchState<MageWarsCore>, context: MageWarsRevealWindowContext, random: RandomFn): MageWarsEvent[] {
    const nextWindow = createMageWarsRevealWindowEvent(state, context);
    const continuation = context.continuation;
    if (continuation.kind === 'phase-end' || continuation.kind === 'after-move') return nextWindow ? [nextWindow] : [];
    if (continuation.kind === 'activation') {
        if (nextWindow) return [nextWindow];
        return continuation.command ? executeCommand(state, continuation.command, random) : [];
    }
    if (!nextWindow && continuation.kind === 'cast') {
        const command = continuation.command;
        const spell = getMageWarsSpellCardFromConfig(command.payload.spellCardId);
        const player = state.core.players[command.playerId];
        const object = command.payload.casterObjectId ? state.core.objects[command.payload.casterObjectId] : undefined;
        const targetZone = command.payload.targetObjectId
            ? attackTarget(state.core, command.payload.targetObjectId, object?.zoneId ?? player.mageZoneId)?.zoneId
            : resolveMageWarsSpellTargetZoneId(state.core, command.payload);
        if ((command.payload.targetObjectId || command.payload.targetPlayerId) &&
            (!spell || !player || !targetZone || !isMageWarsTargetInSpellRange(state.core, object ? { ...player, mageZoneId: object.zoneId } : player, spell, targetZone))) return [];
    }
    const events = nextWindow ? [nextWindow]
        : continuation.kind === 'cast' ? executeCommand(state, continuation.command, random, true, continuation.payment)
        : continuation.kind === 'spell-ability' ? executeMageWarsSpellAbility({
            rolled: context.rolled, chainPath: continuation.chainPath, skipDefense: continuation.skipDefense, selectedDefense: continuation.selectedDefense, dazeChecked: continuation.dazeChecked, ownerId: continuation.ownerId, cardOwnerId: continuation.cardOwnerId, state, command: continuation.command, random,
            spell: getMageWarsSpellCardFromConfig(continuation.command.payload.spellCardId)!,
            timestamp: continuation.timestamp, manaCost: continuation.manaCost, skipEnchantmentRevealWindow: true,
        })
        : continuation.kind === 'object-attack' ? resolveMageWarsObjectAttackEvents({ ...continuation.params, state, random, rolled: context.rolled, skipEnchantmentRevealWindow: true })
        : resolveMageWarsBasicAttackEvents({ ...continuation.params, state, random, rolled: context.rolled, skipEnchantmentRevealWindow: true });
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

            const offeredCurses = new Set<string>();
            for (const event of ctx.events) {
                if (event.type === MAGE_WARS_EVENTS.COUNTER_ORDER) {
                    const order = event.payload as import('./events').CounterOrder;
                    const id = 'mw-counter-order-' + event.timestamp;
                    const framed = upsertActiveResolutionFrame(nextState, {
                        id, kind: 'mage-wars.counter-order', ownerGame: 'mage-wars', ownerSystem: 'mage-wars-interactions',
                        ownerToken: id, ordering: 'explicit', status: 'running', phaseGate: 'block-advance-when-blocked',
                        metadata: { order },
                    });
                    nextState = queueInteraction(framed, createSimpleChoice(id, order.ownerId, 'interaction.counterOrder',
                        order.sources.map(selected => ({
                            id: 'first:' + selected, label: nextState.core.objects[selected].name, value: { selected },
                        })), { sourceId: MAGE_WARS_INTERACTION_SOURCE_IDS.COUNTER_ORDER, titleKey: 'interaction.counterOrder',
                            targetType: 'button', autoResolveIfSingle: false }));
                    changed = true;
                    continue;
                }
                if (event.type === MAGE_WARS_EVENTS.TRAP_ORDER) {
                    const order = event.payload as import('./events').TrapOrder;
                    const id = 'mw-traps-'+order.sources.join('-');
                    nextState = queueInteraction(nextState,createSimpleChoice(id,order.ownerId,'interaction.trapOrder',
                        order.sources.map(selected=>({
                            id:'first:'+selected, label:nextState.core.objects[selected].name, value:{...order,selected},
                        })),{sourceId:MAGE_WARS_INTERACTION_SOURCE_IDS.TRAP_ORDER,titleKey:'interaction.trapOrder',
                            targetType:'button',autoResolveIfSingle:false}));
                    changed=true;
                    continue;
                }
                if (event.type === MAGE_WARS_EVENTS.UPKEEP_REMAINING) {
                    const {choice,keys} = event.payload as import('./events').UpkeepRemainder;
                    if (!choice) continue;
                    const id = ['mw-upkeep', nextState.core.turnNumber, choice.playerId, keys.length].join('-');
                    nextState = queueInteraction(nextState,createSimpleChoice(id,choice.playerId,'interaction.upkeepOrder.title',
                        choice.options.map(({id,label,name})=>({
                            id, label:'interaction.upkeepOrder.'+label, labelKey:'interaction.upkeepOrder.'+label,
                            labelParams:{name}, value:{step:id},
                        })),{sourceId:MAGE_WARS_INTERACTION_SOURCE_IDS.UPKEEP_ORDER,titleKey:'interaction.upkeepOrder.title',
                            targetType:'button',autoResolveIfSingle:false}));
                    changed=true;
                    continue;
                }
                if (event.type === MAGE_WARS_EVENTS.MAGE_GIFT_AVAILABLE) {
                    let gift = event.payload as MageGift;
                    if (gift.kind === 'curse') {
                        // 第 35 页。一次结算摧毁多个生物，也只从全部可回收诅咒中选一张。
                        const {playerId} = gift;
                        if (offeredCurses.has(playerId)) continue;
                        offeredCurses.add(playerId);
                        const cards = ctx.events.flatMap(other => {
                            if (other.type !== MAGE_WARS_EVENTS.MAGE_GIFT_AVAILABLE) return [];
                            const offer = other.payload as MageGift;
                            return offer.kind === 'curse' && offer.playerId === playerId ? offer.cards : [];
                        });
                        gift = { ...gift, cards: [...new Set(cards)] };
                    }
                    const offered = offerMageGift(nextState, gift, event.timestamp ?? 0);
                    if (offered !== nextState) changed = true;
                    nextState = offered;
                    continue;
                }
                if (event.type === MAGE_WARS_EVENTS.SWEEP_AVAILABLE) {
                    const sweep = event.payload as SweepContinuation;
                    const targets = sweepTargets(nextState,sweep);
                    if (!targets.length) continue;
                    const ownerId = nextState.core.objects[sweep.attackerObjectId].ownerId;
                    nextState = queueInteraction(nextState,createSimpleChoice<{sweep:SweepContinuation; targetId?:string}>(
                        'mw-sweep-' + sweep.attackerObjectId + '-' + event.timestamp, ownerId,'interaction.sweep.title',[
                            ...targets.map(t=>({id:'sweep:'+t.id, label:'interaction.sweep.target',labelKey:'interaction.sweep.target',
                                labelParams:{name:t.name,id:t.id},value:{sweep,targetId:t.id}})),
                            {id:'stop',label:'interaction.sweep.stop',labelKey:'interaction.sweep.stop',value:{sweep}},
                        ],{sourceId:MAGE_WARS_INTERACTION_SOURCE_IDS.SWEEP,titleKey:'interaction.sweep.title',
                            targetType:'button',autoResolveIfSingle:false}));
                    changed = true;
                    continue;
                }
                if (event.type === MAGE_WARS_EVENTS.CHAIN_JUMP_AVAILABLE) {
                    const { playerId, path } = (event as import('./events').MageWarsChainJumpAvailableEvent).payload;
                    const targets = chainJumpTargets(nextState.core, path);
                    if (!targets.length) continue;
                    const id = `mw-chain-${nextState.core.turnNumber}-${event.timestamp}-${path.visited.length}`;
                    nextState = queueInteraction(nextState, createSimpleChoice<{ path: typeof path; targetId?: string }>(
                        id, playerId, 'interaction.chain.title', [
                            ...targets.map(t => ({ id: 'jump:' + t.id, label: 'interaction.chain.target',
                                labelKey: 'interaction.chain.target', labelParams: { name: t.name, zone: t.zone, id: t.id },
                                value: { path, targetId: t.id } })),
                            { id: 'stop', label: 'interaction.chain.stop', labelKey: 'interaction.chain.stop', value: { path } },
                        ], { sourceId: MAGE_WARS_INTERACTION_SOURCE_IDS.CHAIN_JUMP, titleKey: 'interaction.chain.title',
                            targetType: 'button', autoResolveIfSingle: false }));
                    changed = true;
                    continue;
                }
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
                    if (event.payload.sourceId === MAGE_WARS_INTERACTION_SOURCE_IDS.COUNTER_ORDER) {
                        const frame = getActiveResolutionFrame(nextState);
                        const order = frame?.metadata?.order as import('./events').CounterOrder | undefined;
                        const { selected } = event.payload.value as { selected: string };
                        if (frame?.kind !== 'mage-wars.counter-order' || !order?.sources.includes(selected)) continue;
                        nextState = completeResolutionFrame(nextState, frame.id);
                        changed = true;
                        if ('command' in order) {
                            events.push(...executeCommand(nextState, order.command, ctx.random, true, order.payment, selected));
                        } else {
                            const c = order.continuation;
                            const continuation = c.kind === 'spell-ability' ? { ...c, selectedDefense: selected }
                                : c.kind === 'basic-attack' ? { ...c, params: { ...c.params, selectedDefense: selected } }
                                : { ...c, params: { ...c.params, selectedDefense: selected } };
                            events.push(...resumeRevealWindow(nextState, { continuation, passedObjectIds: [],
                                playerIds: [], objectIds: [], zoneIds: [] }, ctx.random));
                        }
                        continue;
                    }
                    if (event.payload.sourceId === MAGE_WARS_INTERACTION_SOURCE_IDS.TRAP_ORDER) {
                        events.push({type:MAGE_WARS_EVENTS.TRAP_SELECTED,payload:event.payload.value,
                            sourceCommandType:ctx.command.type,timestamp:event.timestamp});
                        continue;
                    }
                    if (event.payload.sourceId === MAGE_WARS_INTERACTION_SOURCE_IDS.UPKEEP_ORDER) {
                        const {step} = event.payload.value as {step:string};
                        events.push(...resumeUpkeep(nextState.core,ctx.command.type,event.timestamp ?? 0,ctx.random,step));
                        continue;
                    }
                    if (event.payload.sourceId === MAGE_GIFT_SOURCE) {
                        const value = event.payload.value as MageGiftChoice;
                        if (value.gift.playerId !== event.payload.playerId) continue;
                        let core = nextState.core;
                        if (value.amount) {
                            const chosen: MageWarsEvent = {type:MAGE_WARS_EVENTS.MAGE_GIFT_CHOSEN, payload:value,
                                sourceCommandType:ctx.command.type, timestamp:event.timestamp};
                            events.push(chosen);
                            core = reduceEvent(core,chosen);
                        }
                        if (value.gift.kind === 'shield') {
                            events.push(...beginUpkeep(core,ctx.command.type,event.timestamp ?? 0,ctx.random,value.gift.remaining));
                        }
                        continue;
                    }
                    if (event.payload.sourceId === MAGE_WARS_INTERACTION_SOURCE_IDS.SWEEP) {
                        const {sweep,targetId}=event.payload.value as {sweep:SweepContinuation;targetId?:string};
                        if (!targetId) continue;
                        const target = sweepTargets(nextState,sweep).find(t=>t.id === targetId);
                        if (!target) continue;
                        events.push(...resolveMageWarsObjectAttackEvents({
                            state:nextState, sourceCommandType:MAGE_WARS_COMMANDS.DECLARE_OBJECT_ATTACK,
                            timestamp:event.timestamp ?? 0, random:ctx.random, attackerObjectId:sweep.attackerObjectId,
                            attackProfileId:sweep.attackProfileId, actionCost:'none', skipBattleFury:true, sweepFirstTargetId:sweep.firstTargetId, ...target.ref,
                        }));
                        continue;
                    }
                    if (event.payload.sourceId === MAGE_WARS_INTERACTION_SOURCE_IDS.CHAIN_JUMP) {
                        const { targetId, path } = event.payload.value as { targetId?: string; path: import('./events').ChainPath };
                        if (!targetId) continue;
                        const next = chainJumpTargets(nextState.core, path).find(t => t.id === targetId);
                        if (!next) continue;
                        const playerId = event.payload.playerId;
                        const spell = getMageWarsSpellCardFromConfig(1703)!;
                        events.push(...executeMageWarsSpellAbility({
                            ownerId: playerId, state: nextState, random: ctx.random, spell, chainPath: path,
                            timestamp: event.timestamp ?? 0, manaCost: 0,
                            command: { type: MAGE_WARS_COMMANDS.CAST_SPELL, playerId, payload: {
                                spellCardId: 1703, manaCost: 0, casterObjectId: path.casterObjectId, ...next.target,
                            } },
                        }));
                        continue;
                    }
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
                        const cancelled = context && value.action === 'teleport'
                            ? cancelAfterIntervention(simulated, context, target?.id ?? targetPlayer!.id, ctx.random) : undefined;
                        events.push(...resolved, ...(cancelled ?? (context ? resumeRevealWindow(simulated, context, ctx.random) : [])));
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
                        if (value.action === 'reveal' && window.context.mandatoryPayment) {
                            revealEvents.push(...discardOtherMandatory(nextState.core, window.context.otherMandatory, ctx.command.type, event.timestamp ?? 0));
                        }
                        const completed = completeResolutionFrame(nextState, frame.id);
                        const simulated = { ...completed, core: revealEvents.reduce((core, nextEvent) => reduceEvent(core, nextEvent), completed.core) };
                        // 有新的结界生效后，双方先前跳过的选择均可重新考虑。
                        const context = {
                            ...window.context,
                            // 激活时场面改变，行动者可重新决定是否移动，保留当前激活者。
                            continuation: value.action === 'reveal' && window.context.continuation.kind === 'activation'
                                ? { ...window.context.continuation, command: undefined } : window.context.continuation,
                            priorityPlayerId: object.ownerId, promptIndex: (window.context.promptIndex ?? 0) + 1,
                            passedObjectIds: value.action === 'reveal' ? [] : [...window.context.passedObjectIds, object.id],
                        };
                        const isInterference = value.action === 'reveal' && object.sourceSpellCardId === 1812;
                        nextState = isInterference ? queueDivineIntervention(completed, object, context) : completed;
                        changed = true;
                        events.push(...revealEvents, ...(isInterference ? [] : resumeRevealWindow(simulated, context, ctx.random)));
                        continue;
                    }
                    if (event.payload.sourceId === MAGE_WARS_INTERACTION_SOURCE_IDS.INFERNO_TRAP_CHOICE) {
                        const value = event.payload.value as MageWarsInfernoTrapChoiceValue;
                        if (value?.sourceSpellCardId !== 1823 || (value.action !== 'pay' && value.action !== 'decline-payment')) continue;
                        const source = nextState.core.objects[value.sourceObjectId];
                        const target = value.targetPlayerId ? nextState.core.players[value.targetPlayerId]
                            : value.targetObjectId ? nextState.core.objects[value.targetObjectId] : undefined;
                        if (source?.kind !== 'enchantment' || source.sourceSpellCardId !== 1823 || !target
                            || ('kind' in target && target.kind !== 'creature')
                            || source.ownerId === ('kind' in target ? target.ownerId : target.id)
                            || source.anchoredToZoneId !== ('kind' in target ? target.zoneId : target.mageZoneId)) continue;
                        const meta = { sourceCommandType: ctx.command.type, timestamp: event.timestamp };
                        const cost = source.revealed ? 0 : resolveMageWarsEnchantmentRevealManaCost(nextState.core, source);
                        if (value.action === 'pay' && cost !== undefined && nextState.core.players[source.ownerId].mana >= cost) {
                            if (!source.revealed) {
                                const spell = getMageWarsSpellCardFromConfig(1823);
                                const reduction = spell && resolveMageWarsEquipmentSpellCostReductionSource(nextState.core, source.ownerId, spell, 'reveal');
                                if (reduction) events.push({ type: MAGE_WARS_EVENTS.SPELL_COST_REDUCTION_USED, payload: {
                                    sourceObjectId: reduction.objectId, sourceAbilityId: reduction.abilityId, roundNumber: nextState.core.turnNumber }, ...meta });
                                events.push({ type: MAGE_WARS_EVENTS.MANA_SPENT, payload: {
                                    playerId: source.ownerId, amount: cost, sourceAbilityId: 'mw.spell.1823.reveal', spellCardId: 1823 }, ...meta });
                                events.push({ type: MAGE_WARS_EVENTS.ENCHANTMENT_REVEALED, payload: { objectId: source.id, sourceSpellCardId: 1823 }, ...meta });
                            }
                            events.push(...resolveMageWarsTrapAttack({ state: nextState, timestamp: event.timestamp, random: ctx.random,
                                attackerId: source.ownerId, targetObjectId: value.targetObjectId, targetPlayerId: value.targetPlayerId, spellCardId: 1823 }));
                        }
                        events.push({ type: MAGE_WARS_EVENTS.ARENA_OBJECT_DEFEATED, payload: { objectId: source.id,
                            ownerId: source.ownerId, sourceAbilityId: 'mw.spell.1823.inferno-trap', spellCardId: 1823 }, ...meta });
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
                        const target = value.targetPlayerId ? nextState.core.players[value.targetPlayerId]
                            : value.targetObjectId ? nextState.core.objects[value.targetObjectId] : undefined;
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
                            || ('kind' in target && target.kind !== 'creature')
                            || source.ownerId === ('kind' in target ? target.ownerId : target.id)
                            || ('kind' in target ? target.zoneId : target.mageZoneId) !== value.fromZoneId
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
                            const spell = getMageWarsSpellCardFromConfig(1907);
                            const discount = spell && resolveMageWarsEquipmentSpellCostReductionSource(nextState.core, source.ownerId, spell, 'reveal');
                            if (discount) events.push({ type: MAGE_WARS_EVENTS.SPELL_COST_REDUCTION_USED, payload: {
                                sourceObjectId:discount.objectId,sourceAbilityId:discount.abilityId,roundNumber:nextState.core.turnNumber
                            },sourceCommandType:ctx.command.type,timestamp:event.timestamp });
                            events.push({ type: MAGE_WARS_EVENTS.MANA_SPENT, payload: { playerId: source.ownerId, amount: cost, sourceAbilityId: 'mw.spell.1907.reveal', spellCardId: 1907 }, sourceCommandType: ctx.command.type, timestamp: event.timestamp });
                            events.push({ type: MAGE_WARS_EVENTS.ENCHANTMENT_REVEALED, payload: { objectId: source.id, sourceSpellCardId: 1907 }, sourceCommandType: ctx.command.type, timestamp: event.timestamp });
                        }

                        events.push({
                            type: MAGE_WARS_EVENTS.SPELL_TELEPORT_RESOLVED,
                            payload: {
                                playerId: source.ownerId,
                                spellCardId: 1907,
                                sourceAbilityId: 'mw.spell.1907.teleport-trap',
                                ...('kind' in target ? { targetObjectId: target.id } : { targetPlayerId: target.id }),
                                fromZoneId: sourceZone.id,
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
                            || (source.sourceSpellCardId === 1908 ? source.id !== target.id : source.anchoredToObjectId !== target.id)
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

                        const maxAllowedHealing = actualMageWarsHealing(nextState.core, player, event.payload.value.maxHealing);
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
                            const removal = createGuardRemoval(nextState.core, ctx.command.type, {
                                targetObjectId: event.payload.value.defenderObjectId, targetPlayerId: event.payload.value.defenderId,
                            }, 'melee', event.timestamp ?? 0);
                            if (removal) events.push(removal);
                            continue;
                        }

                        const counter = event.payload.value.defenderObjectId
                            ? nextState.core.objects[event.payload.value.defenderObjectId]
                            : nextState.core.players[event.payload.value.defenderId!];
                        const fury = counter && battleFuryEvent(nextState.core, counter, true, ctx.command.type, event.timestamp ?? 0);
                        if (fury) events.push(fury);
                        events.push(...resolveMageWarsObjectAttackEvents({
                            state: nextState,
                            sourceCommandType: ctx.command.type,
                            timestamp: event.timestamp,
                            random: ctx.random,
                            attackerObjectId: event.payload.value.defenderObjectId,
                            attackerPlayerId: event.payload.value.defenderId,
                            attackProfileId: event.payload.value.counterstrikeAttackProfileId,
                            targetObjectId: event.payload.value.attackerObjectId,
                            targetPlayerId: event.payload.value.attackerId,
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

                        // FAQ 第 14 页。改守卫取消整个横扫，改目标则以实际第一击排除重复目标。
                        if (nextState.core.activeCreatureAction?.sweep && value.action !== 'cancel') {
                            events.push({
                                type: MAGE_WARS_EVENTS.SWEEP_RETARGETED,
                                payload: value.action === 'retarget' ? { firstTargetId: value.targetObjectId ?? value.targetPlayerId } : {},
                                sourceCommandType: ctx.command.type, timestamp: event.timestamp,
                            });
                        }
                        if (value.action === 'guard') {
                            events.push({
                                type: MAGE_WARS_EVENTS.GUARD_GAINED,
                                payload: {
                                    playerId: attackerOwnerId,
                                    ...(attacker?.kind === 'creature' ? { targetObjectId: attacker.id } : {}),
                                },
                                sourceCommandType: ctx.command.type,
                                timestamp: event.timestamp,
                            });
                            continue;
                        }
                        if (value.action === 'cancel') continue;
                        if (value.action !== 'retarget') continue;

                        if (attacker || value.targetObjectId) {
                            events.push(...resolveMageWarsObjectAttackEvents({
                                state: nextState,
                                sourceCommandType: ctx.command.type,
                                timestamp: event.timestamp ?? 0,
                                random: ctx.random,
                                ...(attacker ? { attackerObjectId: attacker.id } : { attackerPlayerId: attackerMage!.id }),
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
                        const target = getArenaObject(nextState.core, value.targetObjectId) ?? nextState.core.players[value.targetObjectId];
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
                            || ('kind' in target && target.kind !== 'creature')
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
                                ...('kind' in target ? { targetObjectId: target.id } : { targetPlayerId: target.id }),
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
                        const { attackerObjectId, attackerId } = event.payload.value;
                        const attacker = attackerObjectId ? nextState.core.objects[attackerObjectId] : nextState.core.players[attackerId!];
                        if (
                            !attacker
                            || attacker.temporaryTraits?.battleFuryExtraAttackAvailable !== true
                        ) {
                            continue;
                        }
                        events.push({
                            type: MAGE_WARS_EVENTS.BATTLE_FURY_CONSUMED,
                            payload: {
                                ownerId: 'kind' in attacker ? attacker.ownerId : attacker.id,
                                attackerObjectId,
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
                                attackerObjectId: event.payload.value.weaponId ?? attackerObjectId,
                                attackerPlayerId: event.payload.value.weaponId ? undefined : attackerId,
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
                        const guardRemoval = resolveMeleeAfterEvasion(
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
                        const guardRemoval = resolveMeleeAfterEvasion(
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
