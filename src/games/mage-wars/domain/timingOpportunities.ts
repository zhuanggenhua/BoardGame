import { attackDamage } from './damageRules';
import { attackTarget } from './wallTargets';
import { combatObjects } from './wallTargets';
import { canFollowUpAttack } from './validate';
import { MAGE_WARS_COMMANDS } from './commands';
import { mageMeleeProfile } from './melee';
import type { ChoiceRequestCandidate } from '../../../engine/ChoiceRequest';
import { createDamageCalculation } from '../../../engine/primitives/damageCalculation';
import { queueInteraction } from '../../../engine/systems/InteractionSystem';
import type { CreateSimpleChoiceFromChoiceRequestOptions } from '../../../engine/systems/ChoiceRequestSimpleChoiceAdapter';
import { RESPONSE_WINDOW_EVENTS } from '../../../engine/systems/ResponseWindowSystem';
import {
    getActiveResolutionFrame,
    upsertActiveResolutionFrame,
} from '../../../engine/systems/resolutionStack';
import type { TimingOpportunitySystemConfig } from '../../../engine/systems/TimingOpportunitySystem';
import type {
    Opportunity,
    TimingOpportunityDiscoveryArgs,
    TimingOpportunityDiscoveryResult,
} from '../../../engine/TimingOpportunity';
import type { GameEvent, MatchState } from '../../../engine/types';
import { getMageWarsSpellCardFromConfig } from '../data/configPackage';
import { rollMageWarsAttackDice, summarizeMageWarsAttackDice } from './attackDice';
import {
    MAGE_WARS_INTERACTION_SOURCE_IDS,
    type MageWarsCounterstrikeChoiceValue,
    type MageWarsBattleFuryChoiceValue,
    type MageWarsFearHelmetChoiceValue,
    type MageWarsDefenseChoiceValue,
    type MageWarsEnchantmentResponseChoiceValue,
    type MageWarsRevealWindowChoiceValue,
    type MageWarsTeleportTrapChoiceValue,
    type MageWarsInfernoTrapChoiceValue,
    type MageWarsUpkeepCostChoiceValue,
    type MageWarsUpkeepEquipmentDirectDamageChoiceValue,
    type MageWarsUpkeepHealTransferChoiceValue,
} from './systems';
import {
    createMageWarsMageEquipmentArmorDamageModifiers,
    createMageWarsObjectArmorDamageModifiers,
    resolveMageWarsMageEquipmentTraitText,
} from './damageRules';
import {
    MAGE_WARS_EVENTS,
    type MageWarsArenaObjectAttackGuardRemovalAvailableEvent,
    type MageWarsFearHelmetAvailableEvent,
    type MageWarsArenaObjectAttackManaCostAvailableEvent,
    type MageWarsArenaObjectAttackManaDrainAvailableEvent,
    type MageWarsArenaObjectAttackDefeatAvailableEvent,
    type MageWarsArenaObjectAttackStatusEffectAvailableEvent,
    type MageWarsArenaObjectAttackTemporaryTraitsClearAvailableEvent,
    type MageWarsArenaObjectAttackVampiricHealingAvailableEvent,
    type MageWarsBattleFuryAvailableEvent,
    type MageWarsArenaObjectSourceConsumeAvailableEvent,
    type MageWarsArenaObjectTemporaryTraitsClearAvailableEvent,
    type MageWarsBasicAttackDefeatAvailableEvent,
    type MageWarsCounterstrikeAvailableEvent,
    type MageWarsDamageDealtEvent,
    type MageWarsDamageBarrierAvailableEvent,
    type MageWarsDefenseAvailableEvent,
    type MageWarsEnchantmentResponseRequiredEvent,
    type MageWarsEnchantmentRevealWindowEvent,
    type MageWarsSpellCastResolvedEvent,
    type MageWarsSpellAttackDefeatAvailableEvent,
    type MageWarsSpellAttackPushAvailableEvent,
    type MageWarsSpellAttackStatusEffectAvailableEvent,
    type MageWarsSpellDirectDamageDefeatAvailableEvent,
    type MageWarsSpellDirectDamageHealingAvailableEvent,
    type MageWarsSpellObjectDestructionAvailableEvent,
    type MageWarsStatusTokenRemovalAvailableEvent,
    type MageWarsUpkeepBurnRollAvailableEvent,
    type MageWarsUpkeepCostAvailableEvent,
    type MageWarsUpkeepAreaConjurationDirectDamageAvailableEvent,
    type MageWarsUpkeepEquipmentDirectDamageAvailableEvent,
    type MageWarsUpkeepEnchantmentDirectDamageAvailableEvent,
    type MageWarsUpkeepHealTransferAvailableEvent,
    type MageWarsUpkeepHealTransferDamageAvailableEvent,
    type MageWarsUpkeepRotDamageAvailableEvent,
    type MageWarsWallPassageDamageAvailableEvent,
} from './events';
import {
    resolveMageWarsExplodeAttackAfterDestruction,
} from './spellAbilityExecutors';
import { STATUS_TOKEN_IDS } from './ids';
import type { MageWarsCommand, MageWarsCore, MageWarsEvent } from './types';
import {
    createMageWarsResponseFrame,
    readMageWarsResponseContext,
    type MageWarsResponseContext,
} from './responseResolution';
import { getStatusTokenAmount } from './statusTokens';
import {
    isMageWarsLivingArenaObject,
    actualMageWarsHealing,
    isMageWarsLimitedLifeArenaObject,
    isMageWarsBanishedArenaObject,
    getMageWarsObjectAttackProfiles,
    isMageWarsObjectAttackTargetInRange,
    isMageWarsFearHelmetAttackBlocked,
    resolveMageWarsAttachedVisibleEnchantmentMovementDirectDamage,
    resolveMageWarsDamageTypeImmunity,
    resolveMageWarsDamageTypeAdjustment,
    resolveMageWarsModifiedAttackDiceCount,
    resolveMageWarsObjectAegisAttackDiceModifier,
    canMageWarsStatusTokenAffectArenaObject,
    resolveMageWarsMagebaneCurseDamageSource,
    resolveMageWarsObjectEffectiveLife,
    resolveMageWarsObjectEffectiveArmor,
    getMageWarsZoneDistance,
    isMageWarsPayableSpellCounterResponseCardId,
    isMageWarsTargetSpellTeleportResponseCardId,
    resolveMageWarsEnchantmentRevealManaCost,
} from './spellRules';
import { getArenaZone, getOpponentId } from './utils';
import { redirectDestination, redirectsEquipment, resolveMageWarsRedirectCosts } from './redirectCost';
import { resolveMageWarsAttackManaCost } from './attackManaCost';

export type MageWarsTimingOpportunityChoiceValue =
    | { action: 'pay' | 'cancel'; event: MageWarsArenaObjectAttackManaCostAvailableEvent }
    | MageWarsBattleFuryChoiceValue
    | MageWarsFearHelmetChoiceValue
    | MageWarsCounterstrikeChoiceValue
    | MageWarsDefenseChoiceValue
    | MageWarsEnchantmentResponseChoiceValue
    | MageWarsRevealWindowChoiceValue
    | MageWarsTeleportTrapChoiceValue
    | MageWarsInfernoTrapChoiceValue
    | MageWarsUpkeepCostChoiceValue
    | MageWarsUpkeepEquipmentDirectDamageChoiceValue
    | MageWarsUpkeepHealTransferChoiceValue;

const MAGE_WARS_TIMING_OPPORTUNITY_KINDS = {
    COUNTERSTRIKE: 'mage-wars.counterstrike',
    BATTLE_FURY: 'mage-wars.battle-fury',
    FEAR_HELMET: 'mage-wars.fear-helmet',
    DEFENSE: 'mage-wars.defense',
    ENCHANTMENT_RESPONSE: 'mage-wars.enchantment-response',
    ENCHANTMENT_REVEAL_WINDOW: 'mage-wars.enchantment-reveal-window',
    MAGEBANE_CURSE_DAMAGE: 'mage-wars.magebane-curse-damage',
    SLEEP_DAMAGE_REPLACEMENT: 'mage-wars.sleep-damage-replacement',
    UPKEEP_COST: 'mage-wars.upkeep-cost',
    UPKEEP_HEAL_TRANSFER: 'mage-wars.upkeep-heal-transfer',
    UPKEEP_HEAL_TRANSFER_DAMAGE: 'mage-wars.upkeep-heal-transfer-damage',
    UPKEEP_ROT_DAMAGE: 'mage-wars.upkeep-rot-damage',
    UPKEEP_BURN_ROLL: 'mage-wars.upkeep-burn-roll',
    UPKEEP_ENCHANTMENT_DIRECT_DAMAGE: 'mage-wars.upkeep-enchantment-direct-damage',
    UPKEEP_AREA_CONJURATION_DIRECT_DAMAGE: 'mage-wars.upkeep-area-conjuration-direct-damage',
    UPKEEP_EQUIPMENT_DIRECT_DAMAGE: 'mage-wars.upkeep-equipment-direct-damage',
    ARENA_OBJECT_ATTACK_MANA_COST: 'mage-wars.arena-object-attack-mana-cost',
    ARENA_OBJECT_ATTACK_MANA_DRAIN: 'mage-wars.arena-object-attack-mana-drain',
    ARENA_OBJECT_ATTACK_STATUS_EFFECT: 'mage-wars.arena-object-attack-status-effect',
    SPELL_ATTACK_STATUS_EFFECT: 'mage-wars.spell-attack-status-effect',
    SPELL_ATTACK_PUSH: 'mage-wars.spell-attack-push',
    ARENA_OBJECT_ATTACK_DEFEAT: 'mage-wars.arena-object-attack-defeat',
    SPELL_ATTACK_DEFEAT: 'mage-wars.spell-attack-defeat',
    MAGE_BASIC_ATTACK_DEFEAT: 'mage-wars.mage-basic-attack-defeat',
    SPELL_DIRECT_DAMAGE_HEALING: 'mage-wars.spell-direct-damage-healing',
    SPELL_DIRECT_DAMAGE_DEFEAT: 'mage-wars.spell-direct-damage-defeat',
    SPELL_OBJECT_DESTRUCTION: 'mage-wars.spell-object-destruction',
    ARENA_OBJECT_ATTACK_VAMPIRIC_HEALING: 'mage-wars.arena-object-attack-vampiric-healing',
    ARENA_OBJECT_ATTACK_GUARD_REMOVAL: 'mage-wars.arena-object-attack-guard-removal',
    ARENA_OBJECT_ATTACK_TEMPORARY_TRAITS_CLEAR: 'mage-wars.arena-object-attack-temporary-traits-clear',
    ARENA_OBJECT_TEMPORARY_TRAITS_CLEAR: 'mage-wars.arena-object-temporary-traits-clear',
    ARENA_OBJECT_SOURCE_CONSUME: 'mage-wars.arena-object-source-consume',
    STATUS_TOKEN_REMOVAL: 'mage-wars.status-token-removal',
    WALL_PASSAGE_DAMAGE: 'mage-wars.wall-passage-damage',
    ARENA_OBJECT_MOVEMENT_ENCHANTMENT_DIRECT_DAMAGE: 'mage-wars.arena-object-movement-enchantment-direct-damage',
    DAMAGE_BARRIER: 'mage-wars.damage-barrier',
    TELEPORT_TRAP: 'mage-wars.teleport-trap',
    INFERNO_TRAP: 'mage-wars.inferno-trap',
} as const;

function isCounterstrikeAvailableEvent(event: GameEvent): event is MageWarsCounterstrikeAvailableEvent {
    return event.type === MAGE_WARS_EVENTS.COUNTERSTRIKE_AVAILABLE;
}

function isDefenseAvailableEvent(event: GameEvent): event is MageWarsDefenseAvailableEvent {
    return event.type === MAGE_WARS_EVENTS.DEFENSE_AVAILABLE;
}

function isDamageBarrierAvailableEvent(event: GameEvent): event is MageWarsDamageBarrierAvailableEvent {
    return event.type === MAGE_WARS_EVENTS.DAMAGE_BARRIER_AVAILABLE;
}

function isArenaObjectAttackManaCostAvailableEvent(
    event: GameEvent,
): event is MageWarsArenaObjectAttackManaCostAvailableEvent {
    return event.type === MAGE_WARS_EVENTS.ARENA_OBJECT_ATTACK_MANA_COST_AVAILABLE;
}

function isArenaObjectAttackManaDrainAvailableEvent(
    event: GameEvent,
): event is MageWarsArenaObjectAttackManaDrainAvailableEvent {
    return event.type === MAGE_WARS_EVENTS.ARENA_OBJECT_ATTACK_MANA_DRAIN_AVAILABLE;
}

function isArenaObjectAttackStatusEffectAvailableEvent(
    event: GameEvent,
): event is MageWarsArenaObjectAttackStatusEffectAvailableEvent {
    return event.type === MAGE_WARS_EVENTS.ARENA_OBJECT_ATTACK_STATUS_EFFECT_AVAILABLE;
}

function isSpellAttackStatusEffectAvailableEvent(
    event: GameEvent,
): event is MageWarsSpellAttackStatusEffectAvailableEvent {
    return event.type === MAGE_WARS_EVENTS.SPELL_ATTACK_STATUS_EFFECT_AVAILABLE;
}

function isSpellAttackPushAvailableEvent(
    event: GameEvent,
): event is MageWarsSpellAttackPushAvailableEvent {
    return event.type === MAGE_WARS_EVENTS.SPELL_ATTACK_PUSH_AVAILABLE;
}

function isArenaObjectAttackDefeatAvailableEvent(
    event: GameEvent,
): event is MageWarsArenaObjectAttackDefeatAvailableEvent {
    return event.type === MAGE_WARS_EVENTS.ARENA_OBJECT_ATTACK_DEFEAT_AVAILABLE;
}

function isSpellAttackDefeatAvailableEvent(
    event: GameEvent,
): event is MageWarsSpellAttackDefeatAvailableEvent {
    return event.type === MAGE_WARS_EVENTS.SPELL_ATTACK_DEFEAT_AVAILABLE;
}

function isBasicAttackDefeatAvailableEvent(event: GameEvent): event is MageWarsBasicAttackDefeatAvailableEvent {
    return event.type === MAGE_WARS_EVENTS.MAGE_BASIC_ATTACK_DEFEAT_AVAILABLE;
}

function isSpellDirectDamageHealingAvailableEvent(
    event: GameEvent,
): event is MageWarsSpellDirectDamageHealingAvailableEvent {
    return event.type === MAGE_WARS_EVENTS.SPELL_DIRECT_DAMAGE_HEALING_AVAILABLE;
}

function isSpellDirectDamageDefeatAvailableEvent(
    event: GameEvent,
): event is MageWarsSpellDirectDamageDefeatAvailableEvent {
    return event.type === MAGE_WARS_EVENTS.SPELL_DIRECT_DAMAGE_DEFEAT_AVAILABLE;
}

function isSpellObjectDestructionAvailableEvent(
    event: GameEvent,
): event is MageWarsSpellObjectDestructionAvailableEvent {
    return event.type === MAGE_WARS_EVENTS.SPELL_OBJECT_DESTRUCTION_AVAILABLE;
}

function isArenaObjectAttackVampiricHealingAvailableEvent(
    event: GameEvent,
): event is MageWarsArenaObjectAttackVampiricHealingAvailableEvent {
    return event.type === MAGE_WARS_EVENTS.ARENA_OBJECT_ATTACK_VAMPIRIC_HEALING_AVAILABLE;
}

function isArenaObjectAttackGuardRemovalAvailableEvent(
    event: GameEvent,
): event is MageWarsArenaObjectAttackGuardRemovalAvailableEvent {
    return event.type === MAGE_WARS_EVENTS.ARENA_OBJECT_ATTACK_GUARD_REMOVAL_AVAILABLE;
}

function isArenaObjectAttackTemporaryTraitsClearAvailableEvent(
    event: GameEvent,
): event is MageWarsArenaObjectAttackTemporaryTraitsClearAvailableEvent {
    return event.type === MAGE_WARS_EVENTS.ARENA_OBJECT_ATTACK_TEMPORARY_TRAITS_CLEAR_AVAILABLE;
}

function isArenaObjectTemporaryTraitsClearAvailableEvent(
    event: GameEvent,
): event is MageWarsArenaObjectTemporaryTraitsClearAvailableEvent {
    return event.type === MAGE_WARS_EVENTS.ARENA_OBJECT_TEMPORARY_TRAITS_CLEAR_AVAILABLE;
}

function isArenaObjectSourceConsumeAvailableEvent(
    event: GameEvent,
): event is MageWarsArenaObjectSourceConsumeAvailableEvent {
    return event.type === MAGE_WARS_EVENTS.ARENA_OBJECT_SOURCE_CONSUME_AVAILABLE;
}

function isStatusTokenRemovalAvailableEvent(event: GameEvent): event is MageWarsStatusTokenRemovalAvailableEvent {
    return event.type === MAGE_WARS_EVENTS.STATUS_TOKEN_REMOVAL_AVAILABLE;
}

function isWallPassageDamageAvailableEvent(event: GameEvent): event is MageWarsWallPassageDamageAvailableEvent {
    return event.type === MAGE_WARS_EVENTS.WALL_PASSAGE_DAMAGE_AVAILABLE;
}

function isUpkeepCostAvailableEvent(event: GameEvent): event is MageWarsUpkeepCostAvailableEvent {
    return event.type === MAGE_WARS_EVENTS.UPKEEP_COST_AVAILABLE;
}

function isUpkeepEquipmentDirectDamageAvailableEvent(
    event: GameEvent,
): event is MageWarsUpkeepEquipmentDirectDamageAvailableEvent {
    return event.type === MAGE_WARS_EVENTS.UPKEEP_EQUIPMENT_DIRECT_DAMAGE_AVAILABLE;
}

function isUpkeepHealTransferAvailableEvent(event: GameEvent): event is MageWarsUpkeepHealTransferAvailableEvent {
    return event.type === MAGE_WARS_EVENTS.UPKEEP_HEAL_TRANSFER_AVAILABLE;
}

function isUpkeepHealTransferDamageAvailableEvent(
    event: GameEvent,
): event is MageWarsUpkeepHealTransferDamageAvailableEvent {
    return event.type === MAGE_WARS_EVENTS.UPKEEP_HEAL_TRANSFER_DAMAGE_AVAILABLE;
}

function isUpkeepRotDamageAvailableEvent(event: GameEvent): event is MageWarsUpkeepRotDamageAvailableEvent {
    return event.type === MAGE_WARS_EVENTS.UPKEEP_ROT_DAMAGE_AVAILABLE;
}

function isUpkeepBurnRollAvailableEvent(event: GameEvent): event is MageWarsUpkeepBurnRollAvailableEvent {
    return event.type === MAGE_WARS_EVENTS.UPKEEP_BURN_ROLL_AVAILABLE;
}

function isUpkeepEnchantmentDirectDamageAvailableEvent(
    event: GameEvent,
): event is MageWarsUpkeepEnchantmentDirectDamageAvailableEvent {
    return event.type === MAGE_WARS_EVENTS.UPKEEP_ENCHANTMENT_DIRECT_DAMAGE_AVAILABLE;
}

function isUpkeepAreaConjurationDirectDamageAvailableEvent(
    event: GameEvent,
): event is MageWarsUpkeepAreaConjurationDirectDamageAvailableEvent {
    return event.type === MAGE_WARS_EVENTS.UPKEEP_AREA_CONJURATION_DIRECT_DAMAGE_AVAILABLE;
}

function isEnchantmentResponseRequiredEvent(event: GameEvent): event is MageWarsEnchantmentResponseRequiredEvent {
    return event.type === MAGE_WARS_EVENTS.ENCHANTMENT_RESPONSE_REQUIRED;
}

function isDamageDealtEvent(event: GameEvent): event is MageWarsDamageDealtEvent {
    return event.type === 'DAMAGE_DEALT';
}

// 陷阱关心是否进入区域，剧痛锁链则只关心是否执行了移动行动。
type ZoneEntry = Pick<MageWarsEvent, 'timestamp' | 'sourceCommandType'> & {
    payload: import('./events').TrapOrder['entry'];
};

function zoneEntry(event: MageWarsEvent): ZoneEntry | undefined {
    switch (event.type) {
        case MAGE_WARS_EVENTS.ARENA_OBJECT_MOVED:
            return { ...event, payload: { ...event.payload, movementMode: event.payload.movementMode ?? 'normal' } };
        case MAGE_WARS_EVENTS.MAGE_MOVED:
            return { ...event, payload: { ...event.payload, movementMode: 'normal' } };
        case MAGE_WARS_EVENTS.SPELL_TELEPORT_RESOLVED:
        case MAGE_WARS_EVENTS.SPELL_PUSH_RESOLVED:
            return { ...event, payload: {
                objectId: event.payload.targetObjectId, playerId: event.payload.targetPlayerId,
                fromZoneId: event.payload.fromZoneId, toZoneId: event.payload.toZoneId,
                movementMode: event.type === MAGE_WARS_EVENTS.SPELL_PUSH_RESOLVED ? 'push' : 'teleport',
            } };
    }
}

function entrant(core: MageWarsCore, event: ZoneEntry) {
    const { objectId, playerId } = event.payload;
    if (playerId) return core.players[playerId];
    const object = objectId ? core.objects[objectId] : undefined;
    return object?.kind === 'creature' ? object : undefined;
}

function isSpellCastResolvedEvent(event: GameEvent): event is MageWarsSpellCastResolvedEvent {
    return event.type === MAGE_WARS_EVENTS.SPELL_CAST_RESOLVED;
}

function counterstrikeInteractionId(event: MageWarsCounterstrikeAvailableEvent): string {
    return [
        'mw-counterstrike',
        event.payload.defenderObjectId ?? event.payload.defenderId,
        event.payload.attackerObjectId ?? event.payload.attackerId,
        event.payload.counterstrikeAttackProfileId,
        event.timestamp ?? 0,
    ].join('-');
}

function battleFuryInteractionId(event: MageWarsBattleFuryAvailableEvent): string {
    return [
        'mw-battle-fury',
        event.payload.attackerObjectId,
        event.payload.roundNumber,
        event.timestamp ?? 0,
    ].join('-');
}

function isBattleFuryAvailableEvent(event: GameEvent): event is MageWarsBattleFuryAvailableEvent {
    return event.type === MAGE_WARS_EVENTS.BATTLE_FURY_AVAILABLE;
}

function isFearHelmetAvailableEvent(event: GameEvent): event is MageWarsFearHelmetAvailableEvent {
    return event.type === MAGE_WARS_EVENTS.FEAR_HELMET_AVAILABLE;
}

function defenseInteractionId(event: MageWarsDefenseAvailableEvent): string {
    return [
        'mw-defense',
        event.payload.defenderObjectId ?? event.payload.defenderId,
        event.payload.attackerObjectId ?? event.payload.attackerId,
        event.payload.incomingAttackProfileId,
        event.timestamp ?? 0,
    ].join('-');
}

function upkeepCostInteractionId(event: MageWarsUpkeepCostAvailableEvent): string {
    return [
        'mw-upkeep-cost',
        event.payload.sourceObjectId,
        event.payload.targetObjectId,
        event.timestamp ?? 0,
    ].join('-');
}

function fearHelmetInteractionId(event: MageWarsFearHelmetAvailableEvent): string {
    return [
        'mw-fear-helmet',
        event.payload.helmetObjectId,
        event.payload.attackerObjectId ?? event.payload.attackerId,
        event.payload.targetPlayerId,
        event.timestamp ?? 0,
    ].join('-');
}

function upkeepEquipmentDirectDamageInteractionId(
    event: MageWarsUpkeepEquipmentDirectDamageAvailableEvent,
): string {
    return [
        'mw-upkeep-equipment-direct-damage',
        event.payload.sourceObjectId,
        event.payload.targetObjectId,
        event.timestamp ?? 0,
    ].join('-');
}

function upkeepHealTransferInteractionId(event: MageWarsUpkeepHealTransferAvailableEvent): string {
    return [
        'mw-upkeep-heal-transfer',
        event.payload.sourceObjectId,
        event.payload.targetObjectId,
        event.timestamp ?? 0,
    ].join('-');
}

interface MageWarsDirectDamageTarget {
    targetPlayerId?: string;
    targetObjectId?: string;
    sourcePlayerId: string;
    sourceAbilityId: string;
    amount: number;
}

interface MageWarsDirectDamageResolution {
    damageEvents: MageWarsEvent[];
    defeatEvents: MageWarsEvent[];
}

function resolveDirectDamageTargetId(target: Pick<MageWarsDirectDamageTarget, 'targetPlayerId' | 'targetObjectId'>):
string | undefined {
    return target.targetPlayerId ?? target.targetObjectId;
}

function buildMageWarsChoiceTitleParams(
    metadata: Record<string, unknown> | undefined,
    keys: readonly string[],
): Record<string, string | number> {
    const params: Record<string, string | number> = {};
    for (const key of keys) {
        const value = metadata?.[key];
        if (typeof value === 'string' || typeof value === 'number') {
            params[key] = value;
        }
    }
    return params;
}

function createDirectDamageResolutionEvents(
    state: MatchState<MageWarsCore>,
    target: MageWarsDirectDamageTarget,
    sourceCommandType: string | undefined,
    timestamp: number | undefined,
): MageWarsDirectDamageResolution | null {
    const targetId = resolveDirectDamageTargetId(target);
    if (!targetId || target.amount <= 0) return null;
    const eventTimestamp = timestamp ?? 0;

    const targetPlayer = target.targetPlayerId ? state.core.players[target.targetPlayerId] : undefined;
    const targetObject = target.targetObjectId ? attackTarget(state.core,target.targetObjectId) : undefined;
    if (!targetPlayer && !targetObject) return null;
    if (targetObject && !isMageWarsLivingArenaObject(targetObject)) return null;

    const damageEvents = createDamageCalculation({
        state,
        source: { playerId: target.sourcePlayerId, abilityId: target.sourceAbilityId },
        target: { playerId: targetId },
        baseDamage: target.amount,
        autoCollectTokens: false,
        autoCollectStatus: false,
        autoCollectBonusDamage: false,
        damageScope: 'direct',
        timestamp: eventTimestamp,
    }).toEvents() as MageWarsEvent[];

    const damageAmount = damageEvents.reduce((total, event) => {
        if (event.type !== 'DAMAGE_DEALT') return total;
        return total + (event.payload.actualDamage ?? event.payload.amount);
    }, 0);
    if (damageAmount <= 0) return { damageEvents, defeatEvents: [] };

    if (targetObject) {
        if (targetObject.damage + damageAmount < resolveMageWarsObjectEffectiveLife(state.core, targetObject)) {
            return { damageEvents, defeatEvents: [] };
        }
        return {
            damageEvents,
            defeatEvents: [{
                type: MAGE_WARS_EVENTS.ARENA_OBJECT_DEFEATED,
                payload: {
                    objectId: targetObject.id,
                    ownerId: targetObject.ownerId,
                    sourceAbilityId: target.sourceAbilityId,
                },
                sourceCommandType,
                timestamp: eventTimestamp,
            }],
        };
    }

    if (!targetPlayer || targetPlayer.damage + damageAmount < resolveMageWarsObjectEffectiveLife(state.core, targetPlayer)) {
        return { damageEvents, defeatEvents: [] };
    }
    return {
        damageEvents,
        defeatEvents: [{
            type: MAGE_WARS_EVENTS.MAGE_DEFEATED,
            payload: {
                defeatedPlayerId: targetPlayer.id,
                winnerId: getOpponentId(state.core, targetPlayer.id),
            },
            sourceCommandType,
            timestamp: eventTimestamp,
        }],
    };
}

function createArenaObjectAttackManaCostOpportunity(
    args: TimingOpportunityDiscoveryArgs<MageWarsCore, MageWarsCommand, MageWarsEvent>,
    event: MageWarsArenaObjectAttackManaCostAvailableEvent,
): Opportunity<MageWarsTimingOpportunityChoiceValue> | null {
    const attacker = args.state.core.objects[event.payload.attackerObjectId];
    const controller = args.state.core.players[event.payload.ownerId];
    const mage = event.payload.attackerObjectId === controller?.id && event.payload.attackProfileId === 'mage-basic-melee';
    if (!controller || (!mage && attacker?.ownerId !== event.payload.ownerId)) return null;
    if (!args.random) {
        throw new Error('Mage Wars attack mana cost opportunity requires the pipeline random source to continue attack resolution');
    }

    const canPay = controller.mana >= event.payload.requiredMana;
    const timestamp = event.timestamp ?? 0;
    const opportunityId = [
        'mw-attack-mana-cost',
        event.payload.attackerObjectId,
        event.payload.targetPlayerId ?? event.payload.targetObjectId,
        timestamp,
    ].join('-');

    if (event.payload.mentalCalmSources.length > 0 && canPay) {
        const candidates: ChoiceRequestCandidate<MageWarsTimingOpportunityChoiceValue>[] = [
            { id: 'pay', label: 'interaction.mentalCalm.pay', labelKey: 'interaction.mentalCalm.pay', labelParams: { cost: event.payload.requiredMana }, value: { action: 'pay', event }, displayMode: 'button' },
            { id: 'cancel', label: 'interaction.mentalCalm.cancel', labelKey: 'interaction.mentalCalm.cancel', value: { action: 'cancel', event }, displayMode: 'button' },
        ];
        return {
            id: opportunityId, timing: args.timing,
            sourceRef: { kind: 'ability', id: MAGE_WARS_INTERACTION_SOURCE_IDS.MENTAL_CALM_CHOICE, ownerId: controller.id, controllerId: controller.id },
            controllerId: controller.id, class: 'mandatory', condition: { satisfied: true },
            targetRequest: { kind: 'choose-option', min: 1, max: 1, description: 'interaction.mentalCalm.title' },
            resolution: { type: 'choice-request' },
            choice: { requestId: opportunityId, playerId: controller.id, kind: 'choose-option', candidates,
                selection: { min: 1, max: 1 }, skipPolicy: 'forbidden',
                resolution: { type: 'interaction-response', interactionId: opportunityId },
                ai: { status: 'shared-policy', policyId: 'mage-wars-button-options' } },
            metadata: { mageWarsTimingOpportunity: MAGE_WARS_TIMING_OPPORTUNITY_KINDS.ARENA_OBJECT_ATTACK_MANA_COST },
        };
    }

    return {
        id: opportunityId,
        timing: args.timing,
        sourceRef: {
            kind: 'ability',
            id: 'mw.attack.additional-mana-cost',
            ownerId: event.payload.ownerId,
            controllerId: event.payload.ownerId,
            metadata: {
                attackerObjectId: event.payload.attackerObjectId,
                attackProfileId: event.payload.attackProfileId,
            },
        },
        controllerId: event.payload.ownerId,
        class: 'mandatory',
        condition: { satisfied: true },
        resolution: {
            type: 'events',
            events: resolveMageWarsAttackManaCost(args.state, event, args.random, canPay),
        },
        metadata: {
            mageWarsTimingOpportunity: MAGE_WARS_TIMING_OPPORTUNITY_KINDS.ARENA_OBJECT_ATTACK_MANA_COST,
            attackerObjectId: event.payload.attackerObjectId,
            attackProfileId: event.payload.attackProfileId,
            targetPlayerId: event.payload.targetPlayerId,
            targetObjectId: event.payload.targetObjectId,
            requiredMana: event.payload.requiredMana,
            canPay,
            mentalCalmSourceObjectIds: event.payload.mentalCalmSources.map((source) => source.objectId),
            meleeAttackManaTaxSourceObjectIds: event.payload.meleeAttackManaTaxSources.map((source) => source.objectId),
        },
    };
}

function createArenaObjectAttackManaDrainOpportunity(
    args: TimingOpportunityDiscoveryArgs<MageWarsCore, MageWarsCommand, MageWarsEvent>,
    event: MageWarsArenaObjectAttackManaDrainAvailableEvent,
): Opportunity<MageWarsTimingOpportunityChoiceValue> | null {
    const targetController = args.state.core.players[event.payload.playerId];
    if (!targetController || event.payload.requestedAmount <= 0) return null;
    const amount = Math.min(targetController.mana, event.payload.requestedAmount);
    if (amount <= 0) return null;
    const opportunityId = [
        'mw-attack-mana-drain',
        event.payload.sourceAbilityId,
        event.payload.targetPlayerId ?? event.payload.targetObjectId ?? event.payload.playerId,
        event.timestamp ?? 0,
    ].join('-');

    return {
        id: opportunityId,
        timing: args.timing,
        sourceRef: {
            kind: 'ability',
            id: event.payload.sourceAbilityId,
            ownerId: event.payload.sourcePlayerId,
            controllerId: event.payload.sourcePlayerId,
            metadata: {
                spellCardId: event.payload.spellCardId,
                targetPlayerId: event.payload.targetPlayerId,
                targetObjectId: event.payload.targetObjectId,
            },
        },
        controllerId: event.payload.sourcePlayerId,
        class: 'mandatory',
        condition: { satisfied: true },
        resolution: {
            type: 'events',
            events: [{
                type: MAGE_WARS_EVENTS.MANA_DRAINED,
                payload: {
                    playerId: event.payload.playerId,
                    amount,
                    requestedAmount: event.payload.requestedAmount,
                    sourceAbilityId: event.payload.sourceAbilityId,
                    spellCardId: event.payload.spellCardId,
                    targetPlayerId: event.payload.targetPlayerId,
                    targetObjectId: event.payload.targetObjectId,
                },
                sourceCommandType: event.sourceCommandType,
                timestamp: event.timestamp,
            }],
        },
        metadata: {
            mageWarsTimingOpportunity: MAGE_WARS_TIMING_OPPORTUNITY_KINDS.ARENA_OBJECT_ATTACK_MANA_DRAIN,
            sourceAbilityId: event.payload.sourceAbilityId,
            spellCardId: event.payload.spellCardId,
            targetPlayerId: event.payload.targetPlayerId,
            targetObjectId: event.payload.targetObjectId,
            requestedAmount: event.payload.requestedAmount,
            amount,
        },
    };
}

type MageWarsAttackStatusEffectAvailableEvent =
    | MageWarsArenaObjectAttackStatusEffectAvailableEvent
    | MageWarsSpellAttackStatusEffectAvailableEvent;

function createAttackStatusEffectOpportunity(
    args: TimingOpportunityDiscoveryArgs<MageWarsCore, MageWarsCommand, MageWarsEvent>,
    event: MageWarsAttackStatusEffectAvailableEvent,
    kind: typeof MAGE_WARS_TIMING_OPPORTUNITY_KINDS.ARENA_OBJECT_ATTACK_STATUS_EFFECT
        | typeof MAGE_WARS_TIMING_OPPORTUNITY_KINDS.SPELL_ATTACK_STATUS_EFFECT,
    idPrefix: string,
): Opportunity<MageWarsTimingOpportunityChoiceValue> | null {
    if (event.payload.amount <= 0) return null;
    if (!event.payload.targetPlayerId && !event.payload.targetObjectId) return null;
    if (event.payload.targetPlayerId && !args.state.core.players[event.payload.targetPlayerId]) return null;

    const targetId = event.payload.targetPlayerId ?? event.payload.targetObjectId;
    const opportunityId = [
        idPrefix,
        event.payload.sourceAbilityId,
        targetId,
        event.payload.statusTokenId,
        event.timestamp ?? 0,
    ].join('-');

    return {
        id: opportunityId,
        timing: args.timing,
        sourceRef: {
            kind: 'ability',
            id: event.payload.sourceAbilityId,
            ownerId: event.payload.sourcePlayerId,
            controllerId: event.payload.sourcePlayerId,
            metadata: {
                spellCardId: event.payload.spellCardId,
                targetPlayerId: event.payload.targetPlayerId,
                targetObjectId: event.payload.targetObjectId,
                statusTokenId: event.payload.statusTokenId,
            },
        },
        controllerId: event.payload.sourcePlayerId,
        class: 'mandatory',
        condition: { satisfied: true },
        resolution: {
            type: 'events',
            events: [{
                type: MAGE_WARS_EVENTS.STATUS_TOKEN_PLACED,
                payload: {
                    targetPlayerId: event.payload.targetPlayerId,
                    targetObjectId: event.payload.targetObjectId,
                    statusTokenId: event.payload.statusTokenId,
                    amount: event.payload.amount,
                    ...('deferActionEndRemoval' in event.payload && event.payload.deferActionEndRemoval
                        ? { deferActionEndRemoval: true }
                        : {}),
                    sourceAbilityId: event.payload.sourceAbilityId,
                    spellCardId: event.payload.spellCardId,
                    effectDieResult: event.payload.effectDieResult,
                },
                sourceCommandType: event.sourceCommandType,
                timestamp: event.timestamp,
            }],
        },
        metadata: {
            mageWarsTimingOpportunity: kind,
            sourceAbilityId: event.payload.sourceAbilityId,
            spellCardId: event.payload.spellCardId,
            targetPlayerId: event.payload.targetPlayerId,
            targetObjectId: event.payload.targetObjectId,
            statusTokenId: event.payload.statusTokenId,
            amount: event.payload.amount,
            effectDieResult: event.payload.effectDieResult,
        },
    };
}

function createSpellAttackPushOpportunity(
    args: TimingOpportunityDiscoveryArgs<MageWarsCore, MageWarsCommand, MageWarsEvent>,
    event: MageWarsSpellAttackPushAvailableEvent,
): Opportunity<MageWarsTimingOpportunityChoiceValue> | null {
    if (!event.payload.targetPlayerId && !event.payload.targetObjectId) return null;
    if (event.payload.targetPlayerId && !args.state.core.players[event.payload.targetPlayerId]) return null;
    if (event.payload.targetObjectId && !attackTarget(args.state.core,event.payload.targetObjectId)) return null;

    const targetId = event.payload.targetPlayerId ?? event.payload.targetObjectId;
    const opportunityId = [
        'mw-spell-attack-push',
        event.payload.sourceAbilityId,
        targetId,
        event.payload.fromZoneId,
        event.payload.toZoneId,
        event.timestamp ?? 0,
    ].join('-');

    return {
        id: opportunityId,
        timing: args.timing,
        sourceRef: {
            kind: 'ability',
            id: event.payload.sourceAbilityId,
            ownerId: event.payload.sourcePlayerId,
            controllerId: event.payload.sourcePlayerId,
            metadata: {
                spellCardId: event.payload.spellCardId,
                targetPlayerId: event.payload.targetPlayerId,
                targetObjectId: event.payload.targetObjectId,
                fromZoneId: event.payload.fromZoneId,
                toZoneId: event.payload.toZoneId,
            },
        },
        controllerId: event.payload.sourcePlayerId,
        class: 'mandatory',
        condition: { satisfied: true },
        resolution: {
            type: 'events',
            events: [{
                type: MAGE_WARS_EVENTS.SPELL_PUSH_RESOLVED,
                payload: {
                    playerId: event.payload.sourcePlayerId,
                    spellCardId: event.payload.spellCardId,
                    sourceAbilityId: event.payload.sourceAbilityId,
                    targetPlayerId: event.payload.targetPlayerId,
                    targetObjectId: event.payload.targetObjectId,
                    fromZoneId: event.payload.fromZoneId,
                    toZoneId: event.payload.toZoneId,
                },
                sourceCommandType: event.sourceCommandType,
                timestamp: event.timestamp,
            }],
        },
        metadata: {
            mageWarsTimingOpportunity: MAGE_WARS_TIMING_OPPORTUNITY_KINDS.SPELL_ATTACK_PUSH,
            sourceAbilityId: event.payload.sourceAbilityId,
            spellCardId: event.payload.spellCardId,
            targetPlayerId: event.payload.targetPlayerId,
            targetObjectId: event.payload.targetObjectId,
            fromZoneId: event.payload.fromZoneId,
            toZoneId: event.payload.toZoneId,
            effectDieResult: event.payload.effectDieResult,
        },
    };
}

function createArenaObjectAttackDefeatOpportunity(
    args: TimingOpportunityDiscoveryArgs<MageWarsCore, MageWarsCommand, MageWarsEvent>,
    event: MageWarsArenaObjectAttackDefeatAvailableEvent,
): Opportunity<MageWarsTimingOpportunityChoiceValue> | null {
    const targetPlayer = event.payload.targetPlayerId
        ? args.state.core.players[event.payload.targetPlayerId]
        : undefined;
    const targetObject = event.payload.targetObjectId
        ? attackTarget(args.state.core,event.payload.targetObjectId)
        : undefined;
    if (!targetPlayer && !targetObject) return null;

    const targetId = event.payload.targetPlayerId ?? event.payload.targetObjectId;
    const opportunityId = [
        'mw-arena-object-attack-defeat',
        event.payload.attackerObjectId,
        targetId,
        event.timestamp ?? 0,
    ].join('-');
    const defeatEvent: MageWarsEvent = targetPlayer
        ? {
            type: MAGE_WARS_EVENTS.MAGE_DEFEATED,
            payload: {
                defeatedPlayerId: targetPlayer.id,
                winnerId: event.payload.sourcePlayerId,
            },
            sourceCommandType: event.sourceCommandType,
            timestamp: event.timestamp,
        }
        : {
            type: MAGE_WARS_EVENTS.ARENA_OBJECT_DEFEATED,
            payload: {
                objectId: targetObject!.id,
                ownerId: event.payload.targetObjectOwnerId ?? targetObject!.ownerId,
                sourceAbilityId: event.payload.sourceAbilityId,
                spellCardId: event.payload.spellCardId,
            },
            sourceCommandType: event.sourceCommandType,
            timestamp: event.timestamp,
        };

    return {
        id: opportunityId,
        timing: args.timing,
        sourceRef: {
            kind: 'ability',
            id: event.payload.sourceAbilityId,
            ownerId: event.payload.sourcePlayerId,
            controllerId: event.payload.sourcePlayerId,
            metadata: {
                attackerObjectId: event.payload.attackerObjectId,
                spellCardId: event.payload.spellCardId,
                targetPlayerId: event.payload.targetPlayerId,
                targetObjectId: event.payload.targetObjectId,
            },
        },
        controllerId: event.payload.sourcePlayerId,
        class: 'mandatory',
        condition: { satisfied: true },
        resolution: {
            type: 'events',
            events: [defeatEvent],
        },
        metadata: {
            mageWarsTimingOpportunity: MAGE_WARS_TIMING_OPPORTUNITY_KINDS.ARENA_OBJECT_ATTACK_DEFEAT,
            sourcePlayerId: event.payload.sourcePlayerId,
            attackerObjectId: event.payload.attackerObjectId,
            sourceAbilityId: event.payload.sourceAbilityId,
            spellCardId: event.payload.spellCardId,
            targetPlayerId: event.payload.targetPlayerId,
            targetObjectId: event.payload.targetObjectId,
        },
    };
}

function createSpellAttackDefeatOpportunity(
    args: TimingOpportunityDiscoveryArgs<MageWarsCore, MageWarsCommand, MageWarsEvent>,
    event: MageWarsSpellAttackDefeatAvailableEvent,
): Opportunity<MageWarsTimingOpportunityChoiceValue> | null {
    const targetPlayer = event.payload.targetPlayerId
        ? args.state.core.players[event.payload.targetPlayerId]
        : undefined;
    const targetObject = event.payload.targetObjectId
        ? attackTarget(args.state.core,event.payload.targetObjectId)
        : undefined;
    if (!targetPlayer && !targetObject) return null;

    const targetId = event.payload.targetPlayerId ?? event.payload.targetObjectId;
    const opportunityId = [
        'mw-spell-attack-defeat',
        event.payload.sourceAbilityId,
        targetId,
        event.timestamp ?? 0,
    ].join('-');
    const defeatEvent: MageWarsEvent = targetPlayer
        ? {
            type: MAGE_WARS_EVENTS.MAGE_DEFEATED,
            payload: {
                defeatedPlayerId: targetPlayer.id,
                winnerId: event.payload.sourcePlayerId,
            },
            sourceCommandType: event.sourceCommandType,
            timestamp: event.timestamp,
        }
        : {
            type: MAGE_WARS_EVENTS.ARENA_OBJECT_DEFEATED,
            payload: {
                objectId: targetObject!.id,
                ownerId: event.payload.targetObjectOwnerId ?? targetObject!.ownerId,
                sourceAbilityId: event.payload.sourceAbilityId,
                spellCardId: event.payload.spellCardId,
            },
            sourceCommandType: event.sourceCommandType,
            timestamp: event.timestamp,
        };

    return {
        id: opportunityId,
        timing: args.timing,
        sourceRef: {
            kind: 'ability',
            id: event.payload.sourceAbilityId,
            ownerId: event.payload.sourcePlayerId,
            controllerId: event.payload.sourcePlayerId,
            metadata: {
                spellCardId: event.payload.spellCardId,
                targetPlayerId: event.payload.targetPlayerId,
                targetObjectId: event.payload.targetObjectId,
            },
        },
        controllerId: event.payload.sourcePlayerId,
        class: 'mandatory',
        condition: { satisfied: true },
        resolution: {
            type: 'events',
            events: [defeatEvent],
        },
        metadata: {
            mageWarsTimingOpportunity: MAGE_WARS_TIMING_OPPORTUNITY_KINDS.SPELL_ATTACK_DEFEAT,
            sourcePlayerId: event.payload.sourcePlayerId,
            sourceAbilityId: event.payload.sourceAbilityId,
            spellCardId: event.payload.spellCardId,
            targetPlayerId: event.payload.targetPlayerId,
            targetObjectId: event.payload.targetObjectId,
        },
    };
}

function createBasicAttackDefeatOpportunity(
    args: TimingOpportunityDiscoveryArgs<MageWarsCore, MageWarsCommand, MageWarsEvent>,
    event: MageWarsBasicAttackDefeatAvailableEvent,
): Opportunity<MageWarsTimingOpportunityChoiceValue> | null {
    const attacker = args.state.core.players[event.payload.sourcePlayerId];
    const defender = args.state.core.players[event.payload.targetPlayerId];
    if (!attacker || !defender) return null;

    const opportunityId = [
        'mw-mage-basic-attack-defeat',
        event.payload.sourcePlayerId,
        event.payload.targetPlayerId,
        event.timestamp ?? 0,
    ].join('-');

    return {
        id: opportunityId,
        timing: args.timing,
        sourceRef: {
            kind: 'ability',
            id: event.payload.sourceAbilityId,
            ownerId: event.payload.sourcePlayerId,
            controllerId: event.payload.sourcePlayerId,
            metadata: {
                targetPlayerId: event.payload.targetPlayerId,
            },
        },
        controllerId: event.payload.sourcePlayerId,
        class: 'mandatory',
        condition: { satisfied: true },
        resolution: {
            type: 'events',
            events: [{
                type: MAGE_WARS_EVENTS.MAGE_DEFEATED,
                payload: {
                    defeatedPlayerId: event.payload.targetPlayerId,
                    winnerId: event.payload.sourcePlayerId,
                },
                sourceCommandType: event.sourceCommandType,
                timestamp: event.timestamp,
            }],
        },
        metadata: {
            mageWarsTimingOpportunity: MAGE_WARS_TIMING_OPPORTUNITY_KINDS.MAGE_BASIC_ATTACK_DEFEAT,
            sourcePlayerId: event.payload.sourcePlayerId,
            sourceAbilityId: event.payload.sourceAbilityId,
            targetPlayerId: event.payload.targetPlayerId,
        },
    };
}

function createSpellDirectDamageHealingOpportunity(
    args: TimingOpportunityDiscoveryArgs<MageWarsCore, MageWarsCommand, MageWarsEvent>,
    event: MageWarsSpellDirectDamageHealingAvailableEvent,
): Opportunity<MageWarsTimingOpportunityChoiceValue> | null {
    const healingTarget = args.state.core.players[event.payload.healingTargetPlayerId];
    if (!healingTarget) return null;

    const actualHealing = actualMageWarsHealing(args.state.core, healingTarget, event.payload.healing);
    const opportunityId = [
        'mw-spell-direct-damage-healing',
        event.payload.sourceAbilityId,
        event.payload.healingTargetPlayerId,
        event.timestamp ?? 0,
    ].join('-');

    return {
        id: opportunityId,
        timing: args.timing,
        sourceRef: {
            kind: 'ability',
            id: event.payload.sourceAbilityId,
            ownerId: event.payload.sourcePlayerId,
            controllerId: event.payload.sourcePlayerId,
            metadata: {
                spellCardId: event.payload.spellCardId,
                healingTargetPlayerId: event.payload.healingTargetPlayerId,
                damagedTargetPlayerId: event.payload.damagedTargetPlayerId,
                damagedTargetObjectId: event.payload.damagedTargetObjectId,
            },
        },
        controllerId: event.payload.sourcePlayerId,
        class: 'mandatory',
        condition: { satisfied: true },
        resolution: {
            type: 'events',
            events: [{
                type: MAGE_WARS_EVENTS.SPELL_HEALING_ROLLED,
                payload: {
                    playerId: event.payload.sourcePlayerId,
                    spellCardId: event.payload.spellCardId,
                    sourceAbilityId: event.payload.sourceAbilityId,
                    targetPlayerId: event.payload.healingTargetPlayerId,
                    diceResults: [...event.payload.diceResults],
                    healing: event.payload.healing,
                    actualHealing,
                },
                sourceCommandType: event.sourceCommandType,
                timestamp: event.timestamp,
            }],
        },
        metadata: {
            mageWarsTimingOpportunity: MAGE_WARS_TIMING_OPPORTUNITY_KINDS.SPELL_DIRECT_DAMAGE_HEALING,
            sourcePlayerId: event.payload.sourcePlayerId,
            sourceAbilityId: event.payload.sourceAbilityId,
            spellCardId: event.payload.spellCardId,
            healingTargetPlayerId: event.payload.healingTargetPlayerId,
            damagedTargetPlayerId: event.payload.damagedTargetPlayerId,
            damagedTargetObjectId: event.payload.damagedTargetObjectId,
            healing: event.payload.healing,
            actualHealing,
        },
    };
}

function createSpellDirectDamageDefeatOpportunity(
    args: TimingOpportunityDiscoveryArgs<MageWarsCore, MageWarsCommand, MageWarsEvent>,
    event: MageWarsSpellDirectDamageDefeatAvailableEvent,
): Opportunity<MageWarsTimingOpportunityChoiceValue> | null {
    const targetPlayer = event.payload.targetPlayerId
        ? args.state.core.players[event.payload.targetPlayerId]
        : undefined;
    const targetObject = event.payload.targetObjectId
        ? args.state.core.objects[event.payload.targetObjectId]
        : undefined;
    if (!targetPlayer && !targetObject) return null;
    if (targetPlayer && targetPlayer.damage < resolveMageWarsObjectEffectiveLife(args.state.core, targetPlayer)) return null;
    if (targetObject && targetObject.damage < resolveMageWarsObjectEffectiveLife(args.state.core, targetObject)) {
        return null;
    }

    const targetId = event.payload.targetPlayerId ?? event.payload.targetObjectId;
    const opportunityId = [
        'mw-spell-direct-damage-defeat',
        event.payload.sourceAbilityId,
        targetId,
        event.timestamp ?? 0,
    ].join('-');
    const defeatEvent: MageWarsEvent = targetPlayer
        ? {
            type: MAGE_WARS_EVENTS.MAGE_DEFEATED,
            payload: {
                defeatedPlayerId: targetPlayer.id,
                winnerId: event.payload.sourcePlayerId,
            },
            sourceCommandType: event.sourceCommandType,
            timestamp: event.timestamp,
        }
        : {
            type: MAGE_WARS_EVENTS.ARENA_OBJECT_DEFEATED,
            payload: {
                objectId: targetObject!.id,
                ownerId: event.payload.targetObjectOwnerId ?? targetObject!.ownerId,
                sourceAbilityId: event.payload.sourceAbilityId,
                spellCardId: event.payload.spellCardId,
            },
            sourceCommandType: event.sourceCommandType,
            timestamp: event.timestamp,
        };

    return {
        id: opportunityId,
        timing: args.timing,
        sourceRef: {
            kind: 'ability',
            id: event.payload.sourceAbilityId,
            ownerId: event.payload.sourcePlayerId,
            controllerId: event.payload.sourcePlayerId,
            metadata: {
                spellCardId: event.payload.spellCardId,
                targetPlayerId: event.payload.targetPlayerId,
                targetObjectId: event.payload.targetObjectId,
            },
        },
        controllerId: event.payload.sourcePlayerId,
        class: 'mandatory',
        condition: { satisfied: true },
        resolution: {
            type: 'events',
            events: [defeatEvent],
        },
        metadata: {
            mageWarsTimingOpportunity: MAGE_WARS_TIMING_OPPORTUNITY_KINDS.SPELL_DIRECT_DAMAGE_DEFEAT,
            sourcePlayerId: event.payload.sourcePlayerId,
            sourceAbilityId: event.payload.sourceAbilityId,
            spellCardId: event.payload.spellCardId,
            targetPlayerId: event.payload.targetPlayerId,
            targetObjectId: event.payload.targetObjectId,
        },
    };
}

function createSpellObjectDestructionOpportunity(
    args: TimingOpportunityDiscoveryArgs<MageWarsCore, MageWarsCommand, MageWarsEvent>,
    event: MageWarsSpellObjectDestructionAvailableEvent,
): Opportunity<MageWarsTimingOpportunityChoiceValue> | null {
    const targetObject = args.state.core.objects[event.payload.targetObjectId];
    if (!targetObject) return null;

    const opportunityId = [
        'mw-spell-object-destruction',
        event.payload.sourceAbilityId,
        event.payload.targetObjectId,
        event.payload.destructionKind,
        event.timestamp ?? 0,
    ].join('-');
    const sourceCommandType = event.sourceCommandType ?? args.command?.type ?? 'mw.timing-opportunity';
    const timestamp = event.timestamp ?? 0;
    const destructionEvent: MageWarsEvent = {
        type: MAGE_WARS_EVENTS.ARENA_OBJECT_DEFEATED,
        payload: {
            objectId: targetObject.id,
            ownerId: event.payload.targetObjectOwnerId,
            sourceAbilityId: event.payload.sourceAbilityId,
            spellCardId: event.payload.spellCardId,
        },
        sourceCommandType,
        timestamp,
    };
    const followUpEvents: MageWarsEvent[] = [];
    if (event.payload.destructionKind === 'explode') {
        if (!event.payload.explodeTargetPlayerId) {
            throw new Error('Mage Wars explode object destruction opportunity requires an anchored target player');
        }
        if (!args.random) {
            throw new Error('Mage Wars explode object destruction opportunity requires the pipeline random source to resolve the follow-up attack');
        }
        followUpEvents.push(...resolveMageWarsExplodeAttackAfterDestruction({
            state: args.state,
            sourceCommandType,
            timestamp,
            random: args.random,
            attackerId: event.payload.sourcePlayerId,
            defenderId: event.payload.explodeTargetPlayerId,
            spellCardId: event.payload.spellCardId,
            destroyedObjectId: event.payload.targetObjectId,
        }));
    }

    return {
        id: opportunityId,
        timing: args.timing,
        sourceRef: {
            kind: 'ability',
            id: event.payload.sourceAbilityId,
            ownerId: event.payload.sourcePlayerId,
            controllerId: event.payload.sourcePlayerId,
            metadata: {
                spellCardId: event.payload.spellCardId,
                targetObjectId: event.payload.targetObjectId,
                destructionKind: event.payload.destructionKind,
            },
        },
        controllerId: event.payload.sourcePlayerId,
        class: 'mandatory',
        condition: { satisfied: true },
        resolution: {
            type: 'events',
            events: [destructionEvent, ...followUpEvents],
        },
        metadata: {
            mageWarsTimingOpportunity: MAGE_WARS_TIMING_OPPORTUNITY_KINDS.SPELL_OBJECT_DESTRUCTION,
            sourcePlayerId: event.payload.sourcePlayerId,
            sourceAbilityId: event.payload.sourceAbilityId,
            spellCardId: event.payload.spellCardId,
            targetObjectId: event.payload.targetObjectId,
            targetObjectOwnerId: event.payload.targetObjectOwnerId,
            destructionKind: event.payload.destructionKind,
        },
    };
}

function createArenaObjectAttackVampiricHealingOpportunity(
    args: TimingOpportunityDiscoveryArgs<MageWarsCore, MageWarsCommand, MageWarsEvent>,
    event: MageWarsArenaObjectAttackVampiricHealingAvailableEvent,
): Opportunity<MageWarsTimingOpportunityChoiceValue> | null {
    const controller = args.state.core.players[event.payload.playerId];
    if (!controller || event.payload.healing <= 0) return null;

    const attacker = event.payload.attackerObjectId ? args.state.core.objects[event.payload.attackerObjectId] : controller;
    if (!attacker || isMageWarsLimitedLifeArenaObject(args.state.core, attacker)
        || attacker.damage >= resolveMageWarsObjectEffectiveLife(args.state.core, attacker)) return null;
    const actualHealing = Math.min(attacker.damage, event.payload.healing);
    const opportunityId = [
        'mw-attack-vampiric-healing',
        event.payload.sourceAbilityId,
        event.payload.attackerObjectId,
        event.timestamp ?? 0,
    ].join('-');

    return {
        id: opportunityId,
        timing: args.timing,
        sourceRef: {
            kind: 'ability',
            id: event.payload.sourceAbilityId,
            ownerId: event.payload.playerId,
            controllerId: event.payload.playerId,
            metadata: {
                attackerObjectId: event.payload.attackerObjectId,
                spellCardId: event.payload.spellCardId,
                damagedTargetPlayerId: event.payload.damagedTargetPlayerId,
                damagedTargetObjectId: event.payload.damagedTargetObjectId,
            },
        },
        controllerId: event.payload.playerId,
        class: 'mandatory',
        condition: { satisfied: true },
        resolution: {
            type: 'events',
            events: [{
                type: MAGE_WARS_EVENTS.SPELL_HEALING_ROLLED,
                payload: {
                    playerId: event.payload.playerId,
                    spellCardId: event.payload.spellCardId,
                    sourceAbilityId: event.payload.sourceAbilityId,
                    ...('mageZoneId' in attacker ? { targetPlayerId: attacker.id } : { targetObjectId: attacker.id }),
                    diceResults: [],
                    healing: event.payload.healing,
                    actualHealing,
                },
                sourceCommandType: event.sourceCommandType,
                timestamp: event.timestamp,
            }],
        },
        metadata: {
            mageWarsTimingOpportunity: MAGE_WARS_TIMING_OPPORTUNITY_KINDS.ARENA_OBJECT_ATTACK_VAMPIRIC_HEALING,
            playerId: event.payload.playerId,
            attackerObjectId: event.payload.attackerObjectId,
            spellCardId: event.payload.spellCardId,
            sourceAbilityId: event.payload.sourceAbilityId,
            damagedTargetPlayerId: event.payload.damagedTargetPlayerId,
            damagedTargetObjectId: event.payload.damagedTargetObjectId,
            healing: event.payload.healing,
            actualHealing,
        },
    };
}

function createArenaObjectAttackGuardRemovalOpportunity(
    args: TimingOpportunityDiscoveryArgs<MageWarsCore, MageWarsCommand, MageWarsEvent>,
    event: MageWarsArenaObjectAttackGuardRemovalAvailableEvent,
): Opportunity<MageWarsTimingOpportunityChoiceValue> | null {
    const targetObject = args.state.core.objects[event.payload.targetObjectId];
    if (!targetObject || !targetObject.guarding) return null;

    const opportunityId = [
        'mw-attack-guard-removal',
        event.payload.targetObjectId,
        event.timestamp ?? 0,
    ].join('-');

    return {
        id: opportunityId,
        timing: args.timing,
        sourceRef: {
            kind: 'rule',
            id: event.payload.sourceAbilityId,
            ownerId: event.payload.ownerId,
            controllerId: event.payload.ownerId,
            metadata: {
                targetObjectId: event.payload.targetObjectId,
            },
        },
        controllerId: event.payload.ownerId,
        class: 'mandatory',
        condition: { satisfied: true },
        resolution: {
            type: 'events',
            events: [{
                type: MAGE_WARS_EVENTS.GUARD_REMOVED,
                payload: {
                    ownerId: event.payload.ownerId,
                    targetObjectId: event.payload.targetObjectId,
                    sourceAbilityId: event.payload.sourceAbilityId,
                },
                sourceCommandType: event.sourceCommandType,
                timestamp: event.timestamp,
            }],
        },
        metadata: {
            mageWarsTimingOpportunity: MAGE_WARS_TIMING_OPPORTUNITY_KINDS.ARENA_OBJECT_ATTACK_GUARD_REMOVAL,
            ownerId: event.payload.ownerId,
            targetObjectId: event.payload.targetObjectId,
            sourceAbilityId: event.payload.sourceAbilityId,
        },
    };
}

type MageWarsTemporaryTraitsClearAvailableEvent =
    | MageWarsArenaObjectAttackTemporaryTraitsClearAvailableEvent
    | MageWarsArenaObjectTemporaryTraitsClearAvailableEvent;

function createArenaObjectTemporaryTraitsClearOpportunity(
    args: TimingOpportunityDiscoveryArgs<MageWarsCore, MageWarsCommand, MageWarsEvent>,
    event: MageWarsTemporaryTraitsClearAvailableEvent,
    kind: typeof MAGE_WARS_TIMING_OPPORTUNITY_KINDS.ARENA_OBJECT_ATTACK_TEMPORARY_TRAITS_CLEAR
        | typeof MAGE_WARS_TIMING_OPPORTUNITY_KINDS.ARENA_OBJECT_TEMPORARY_TRAITS_CLEAR,
    idPrefix: string,
): Opportunity<MageWarsTimingOpportunityChoiceValue> | null {
    const object = args.state.core.objects[event.payload.objectId];
    if (!object || object.ownerId !== event.payload.ownerId || event.payload.traitIds.length === 0) return null;

    const opportunityId = [
        idPrefix,
        event.payload.objectId,
        event.payload.sourceAbilityId,
        event.timestamp ?? 0,
    ].join('-');

    return {
        id: opportunityId,
        timing: args.timing,
        sourceRef: {
            kind: 'ability',
            id: event.payload.sourceAbilityId,
            ownerId: event.payload.ownerId,
            controllerId: event.payload.ownerId,
            metadata: {
                objectId: event.payload.objectId,
                traitIds: [...event.payload.traitIds],
            },
        },
        controllerId: event.payload.ownerId,
        class: 'mandatory',
        condition: { satisfied: true },
        resolution: {
            type: 'events',
            events: [{
                type: MAGE_WARS_EVENTS.ARENA_OBJECT_TEMPORARY_TRAITS_CLEARED,
                payload: {
                    ownerId: event.payload.ownerId,
                    objectId: event.payload.objectId,
                    traitIds: [...event.payload.traitIds],
                    sourceAbilityId: event.payload.sourceAbilityId,
                },
                sourceCommandType: event.sourceCommandType,
                timestamp: event.timestamp,
            }],
        },
        metadata: {
            mageWarsTimingOpportunity: kind,
            ownerId: event.payload.ownerId,
            objectId: event.payload.objectId,
            traitIds: [...event.payload.traitIds],
            sourceAbilityId: event.payload.sourceAbilityId,
        },
    };
}

function createArenaObjectSourceConsumeOpportunity(
    args: TimingOpportunityDiscoveryArgs<MageWarsCore, MageWarsCommand, MageWarsEvent>,
    event: MageWarsArenaObjectSourceConsumeAvailableEvent,
): Opportunity<MageWarsTimingOpportunityChoiceValue> | null {
    const sourceObject = args.state.core.objects[event.payload.sourceObjectId];
    if (!sourceObject) return null;

    const opportunityId = [
        'mw-source-consume',
        event.payload.sourceObjectId,
        event.payload.sourceAbilityId,
        event.timestamp ?? 0,
    ].join('-');

    return {
        id: opportunityId,
        timing: args.timing,
        sourceRef: {
            kind: 'card',
            id: event.payload.sourceAbilityId,
            ownerId: sourceObject.ownerId,
            controllerId: sourceObject.ownerId,
            metadata: {
                sourceObjectId: event.payload.sourceObjectId,
                sourceSpellCardId: sourceObject.sourceSpellCardId,
            },
        },
        controllerId: sourceObject.ownerId,
        class: 'mandatory',
        condition: { satisfied: true },
        resolution: {
            type: 'events',
            events: [{
                type: MAGE_WARS_EVENTS.ARENA_OBJECT_DEFEATED,
                payload: {
                    objectId: sourceObject.id,
                    ownerId: sourceObject.ownerId,
                    sourceAbilityId: event.payload.sourceAbilityId,
                    spellCardId: sourceObject.sourceSpellCardId,
                },
                sourceCommandType: event.sourceCommandType,
                timestamp: event.timestamp,
            }],
        },
        metadata: {
            mageWarsTimingOpportunity: MAGE_WARS_TIMING_OPPORTUNITY_KINDS.ARENA_OBJECT_SOURCE_CONSUME,
            sourceObjectId: event.payload.sourceObjectId,
            sourceAbilityId: event.payload.sourceAbilityId,
            sourceSpellCardId: sourceObject.sourceSpellCardId,
        },
    };
}

function createStatusTokenRemovalOpportunity(
    args: TimingOpportunityDiscoveryArgs<MageWarsCore, MageWarsCommand, MageWarsEvent>,
    event: MageWarsStatusTokenRemovalAvailableEvent,
): Opportunity<MageWarsTimingOpportunityChoiceValue> | null {
    const targetPlayer = event.payload.targetPlayerId
        ? args.state.core.players[event.payload.targetPlayerId]
        : undefined;
    const targetObject = event.payload.targetObjectId
        ? attackTarget(args.state.core,event.payload.targetObjectId)
        : undefined;
    if (event.payload.targetPlayerId && !targetPlayer) return null;
    if (event.payload.targetObjectId && !targetObject) return null;
    if (!targetPlayer && !targetObject) return null;

    const currentAmount = targetPlayer
        ? getStatusTokenAmount(targetPlayer, event.payload.statusTokenId)
        : getStatusTokenAmount(targetObject!, event.payload.statusTokenId);
    const actualAmount = Math.min(currentAmount, event.payload.amount);
    if (actualAmount <= 0) return null;

    const targetId = event.payload.targetPlayerId ?? event.payload.targetObjectId;
    const ownerId = targetPlayer?.id ?? targetObject?.ownerId;
    if (!ownerId) return null;
    const opportunityId = [
        'mw-status-token-removal',
        event.payload.sourceAbilityId,
        targetId,
        event.payload.statusTokenId,
        event.timestamp ?? 0,
        ...(event.payload.attempt === undefined ? [] : [event.payload.attempt]),
    ].join('-');

    return {
        id: opportunityId,
        timing: args.timing,
        sourceRef: {
            kind: 'status',
            id: event.payload.sourceAbilityId,
            ownerId,
            controllerId: ownerId,
            metadata: {
                targetPlayerId: event.payload.targetPlayerId,
                targetObjectId: event.payload.targetObjectId,
                statusTokenId: event.payload.statusTokenId,
            },
        },
        controllerId: ownerId,
        class: 'mandatory',
        condition: { satisfied: true },
        resolution: {
            type: 'events',
            events: [{
                type: MAGE_WARS_EVENTS.STATUS_TOKEN_REMOVED,
                payload: {
                    targetPlayerId: event.payload.targetPlayerId,
                    targetObjectId: event.payload.targetObjectId,
                    statusTokenId: event.payload.statusTokenId,
                    amount: actualAmount,
                    sourceAbilityId: event.payload.sourceAbilityId,
                    effectDieResult: event.payload.effectDieResult,
                },
                sourceCommandType: event.sourceCommandType,
                timestamp: event.timestamp,
            }],
        },
        metadata: {
            mageWarsTimingOpportunity: MAGE_WARS_TIMING_OPPORTUNITY_KINDS.STATUS_TOKEN_REMOVAL,
            targetPlayerId: event.payload.targetPlayerId,
            targetObjectId: event.payload.targetObjectId,
            statusTokenId: event.payload.statusTokenId,
            requestedAmount: event.payload.amount,
            actualAmount,
            sourceAbilityId: event.payload.sourceAbilityId,
            effectDieResult: event.payload.effectDieResult,
        },
    };
}

function createWallPassageDamageOpportunity(
    args: TimingOpportunityDiscoveryArgs<MageWarsCore, MageWarsCommand, MageWarsEvent>,
    event: MageWarsWallPassageDamageAvailableEvent,
): Opportunity<MageWarsTimingOpportunityChoiceValue> | null {
    const wall = Object.values(args.state.core.walls ?? {}).find((candidate) => (
        candidate.id === event.payload.wallId
        && candidate.edgeId === event.payload.edgeId
        && candidate.sourceSpellCardId === event.payload.sourceSpellCardId
    ));
    if (!wall || !wall.passageDamage || event.payload.amount <= 0) return null;

    const targetPlayer = event.payload.playerId
        ? args.state.core.players[event.payload.playerId]
        : undefined;
    const targetObject = event.payload.objectId
        ? args.state.core.objects[event.payload.objectId]
        : undefined;
    if (event.payload.playerId && !targetPlayer) return null;
    if (event.payload.objectId && !targetObject) return null;

    const targetId = event.payload.objectId ?? event.payload.playerId;
    if (!targetId) return null;

    const triggerEvent: MageWarsEvent = {
        type: MAGE_WARS_EVENTS.WALL_PASSAGE_DAMAGE_TRIGGERED,
        payload: {
            wallId: event.payload.wallId,
            edgeId: event.payload.edgeId,
            sourceSpellCardId: event.payload.sourceSpellCardId,
            sourceAbilityId: event.payload.sourceAbilityId,
            fromZoneId: event.payload.fromZoneId,
            toZoneId: event.payload.toZoneId,
            amount: event.payload.amount,
            damageTypes: [...event.payload.damageTypes],
            ...(event.payload.objectId ? { objectId: event.payload.objectId } : {}),
            ...(event.payload.playerId ? { playerId: event.payload.playerId } : {}),
        },
        sourceCommandType: event.sourceCommandType,
        timestamp: event.timestamp,
    };
    const damageEvents: MageWarsEvent[] = [];
    const fire = wall.sourceSpellCardId === 2500;
    const traits = targetObject ?? { attackOrTraitLine: resolveMageWarsMageEquipmentTraitText(args.state.core, targetPlayer!.id) };
    const immune = fire && resolveMageWarsDamageTypeImmunity(['火焰'], traits).immune;
    if (!immune) {
        if (!args.random) throw new Error('Mage Wars wall passage attack requires the pipeline random source');
        const level = targetPlayer ? 6 : getMageWarsSpellCardFromConfig(targetObject!.sourceSpellCardId)?.level;
        if (level === undefined) throw new Error(`Mage Wars wall passage target ${targetId} has no configured level`);
        const adjustment = resolveMageWarsDamageTypeAdjustment(fire ? ['火焰'] : [], traits);
        const aegis = resolveMageWarsObjectAegisAttackDiceModifier(args.state.core, targetObject ?? targetPlayer!);
        const dice = resolveMageWarsModifiedAttackDiceCount((fire ? 5 : 2) + aegis, adjustment);
        const strikes = fire ? 1 : Math.max(0, level - 1);
        let damage = targetPlayer?.damage ?? targetObject!.damage;
        const life = resolveMageWarsObjectEffectiveLife(args.state.core, targetPlayer ?? targetObject!);
        for (let index = 0; index < strikes && damage < life; index += 1) {
            const roll = summarizeMageWarsAttackDice(rollMageWarsAttackDice(args.random, dice));
            const effectDieResult = fire ? args.random.d(12) + adjustment.effectDieModifier : undefined;
            damageEvents.push({
                type: MAGE_WARS_EVENTS.SPELL_ATTACK_ROLLED,
                payload: {
                    playerId: wall.ownerId, spellCardId: wall.sourceSpellCardId,
                    sourceAbilityId: event.payload.sourceAbilityId,
                    wallPassageId: wall.id, effectDieResult,
                    ...(targetPlayer ? { targetPlayerId: targetPlayer.id } : { targetObjectId: targetObject!.id }),
                    targetZoneId: event.payload.toZoneId,
                    diceResults: roll.values, diceCritical: roll.critical, baseDamage: roll.total,
                },
                sourceCommandType: event.sourceCommandType,
                timestamp: event.timestamp,
            });
            const calculation = attackDamage(args.state.core, damageEvents, {
                state: args.state,
                source: { playerId: wall.ownerId, abilityId: event.payload.sourceAbilityId },
                target: { playerId: targetId }, baseDamage: roll.total,
                autoCollectTokens: false, autoCollectStatus: false, autoCollectBonusDamage: false,
                damageScope: 'attack',
                additionalModifiers: [
                    ...createMageWarsObjectArmorDamageModifiers({
                        targetObjectId: targetObject?.id,
                        armor: targetObject ? resolveMageWarsObjectEffectiveArmor(args.state.core, targetObject) : undefined,
                    }, { normalDamage: roll.normal }),
                    ...createMageWarsMageEquipmentArmorDamageModifiers(args.state.core, { targetPlayerId: targetPlayer?.id }, { normalDamage: roll.normal }),
                ],
                timestamp: event.timestamp ?? 0,
            });
            damageEvents.push(...calculation);
            if (effectDieResult !== undefined && effectDieResult >= 5
                && (!targetObject || canMageWarsStatusTokenAffectArenaObject(STATUS_TOKEN_IDS.BURN, targetObject))) {
                damageEvents.push({
                    type: MAGE_WARS_EVENTS.STATUS_TOKEN_PLACED,
                    payload: {
                        ...(targetPlayer ? { targetPlayerId: targetPlayer.id } : { targetObjectId: targetObject!.id }),
                        statusTokenId: STATUS_TOKEN_IDS.BURN, amount: effectDieResult >= 10 ? 2 : 1,
                        spellCardId: wall.sourceSpellCardId, sourceAbilityId: event.payload.sourceAbilityId, effectDieResult,
                    },
                    sourceCommandType: event.sourceCommandType, timestamp: event.timestamp,
                });
            }
            damage += calculation.reduce((total, item) => item.type === 'DAMAGE_DEALT'
                ? total + (item.payload.actualDamage ?? item.payload.amount) : total, 0);
        }
        if (damage >= life) {
            damageEvents.push(targetPlayer ? {
                type: MAGE_WARS_EVENTS.MAGE_DEFEATED,
                payload: { defeatedPlayerId: targetPlayer.id, winnerId: getOpponentId(args.state.core, targetPlayer.id) },
                sourceCommandType: event.sourceCommandType, timestamp: event.timestamp,
            } : {
                type: MAGE_WARS_EVENTS.ARENA_OBJECT_DEFEATED,
                payload: { objectId: targetObject!.id, ownerId: targetObject!.ownerId, sourceAbilityId: event.payload.sourceAbilityId, spellCardId: wall.sourceSpellCardId },
                sourceCommandType: event.sourceCommandType, timestamp: event.timestamp,
            });
        }
    }

    return {
        id: [
            'mw-wall-passage-damage',
            event.payload.wallId,
            targetId,
            event.timestamp ?? 0,
        ].join('-'),
        timing: args.timing,
        sourceRef: {
            kind: 'card',
            id: event.payload.sourceAbilityId,
            ownerId: wall.ownerId,
            controllerId: wall.ownerId,
            metadata: {
                wallId: event.payload.wallId,
                edgeId: event.payload.edgeId,
                sourceSpellCardId: event.payload.sourceSpellCardId,
                targetPlayerId: event.payload.playerId,
                targetObjectId: event.payload.objectId,
            },
        },
        controllerId: wall.ownerId,
        class: 'mandatory',
        condition: { satisfied: true },
        resolution: {
            type: 'events',
            events: [triggerEvent, ...damageEvents],
        },
        metadata: {
            mageWarsTimingOpportunity: MAGE_WARS_TIMING_OPPORTUNITY_KINDS.WALL_PASSAGE_DAMAGE,
            wallId: event.payload.wallId,
            edgeId: event.payload.edgeId,
            sourceSpellCardId: event.payload.sourceSpellCardId,
            sourceAbilityId: event.payload.sourceAbilityId,
            targetPlayerId: event.payload.playerId,
            targetObjectId: event.payload.objectId,
            amount: event.payload.amount,
            damageTypes: [...event.payload.damageTypes],
        },
    };
}

function createDamageBarrierOpportunity(
    args: TimingOpportunityDiscoveryArgs<MageWarsCore, MageWarsCommand, MageWarsEvent>,
    event: MageWarsDamageBarrierAvailableEvent,
): Opportunity<MageWarsTimingOpportunityChoiceValue> | null {
    const sourceObject = args.state.core.objects[event.payload.sourceObjectId];
    if (!sourceObject || sourceObject.sourceSpellCardId !== event.payload.sourceSpellCardId) return null;

    const attackerObject = event.payload.attackerObjectId
        ? args.state.core.objects[event.payload.attackerObjectId]
        : undefined;
    const attackerPlayer = event.payload.attackerId
        ? args.state.core.players[event.payload.attackerId]
        : undefined;
    if ((event.payload.attackerObjectId && !attackerObject) || (event.payload.attackerId && !attackerPlayer)) {
        return null;
    }

    const targetId = event.payload.attackerObjectId ?? event.payload.attackerId;
    if (!targetId) return null;

    const sourceAbilityId = sourceObject.kind === 'enchantment'
        ? `mw.spell.${event.payload.sourceSpellCardId}.damage-barrier`
        : `mw.equipment.${event.payload.sourceSpellCardId}.damage-barrier`;
    // 星形伤害忽略护甲。普通攻击同样可以杀死攻击者。
    const baseDamage = event.payload.baseDamage;
    const normalDamage = event.payload.diceCritical
        ? event.payload.diceResults.reduce((sum, value, index) => sum + (event.payload.diceCritical?.[index] ? 0 : value), 0)
        : undefined;
    const damageEvents = attackDamage(args.state.core, [], {
        state: args.state,
        source: { playerId: event.payload.targetPlayerId, abilityId: sourceAbilityId },
        target: { playerId: targetId },
        baseDamage,
        autoCollectTokens: false,
        autoCollectStatus: false,
        autoCollectBonusDamage: false,
        damageScope: 'attack',
        additionalModifiers: event.payload.lethal
            ? []
            : attackerObject
                ? createMageWarsObjectArmorDamageModifiers({
                    targetObjectId: attackerObject.id, armor: resolveMageWarsObjectEffectiveArmor(args.state.core, attackerObject),
                }, { normalDamage })
                : createMageWarsMageEquipmentArmorDamageModifiers(args.state.core, { targetPlayerId: targetId }, { normalDamage }),
        timestamp: event.timestamp ?? 0,
    });
    const damageAmount = damageEvents.reduce((total, damageEvent) => (
        damageEvent.type === 'DAMAGE_DEALT'
            ? total + (damageEvent.payload.actualDamage ?? damageEvent.payload.amount)
            : total
    ), 0);
    const aftermath: MageWarsEvent[] = [];
    if (damageAmount > 0 && attackerObject) {
        if (attackerObject.damage + damageAmount >= resolveMageWarsObjectEffectiveLife(args.state.core, attackerObject)) {
            aftermath.push({
                type: MAGE_WARS_EVENTS.ARENA_OBJECT_DEFEATED,
                payload: {
                    objectId: attackerObject.id,
                    ownerId: attackerObject.ownerId,
                    sourceAbilityId,
                },
                sourceCommandType: event.sourceCommandType,
                timestamp: event.timestamp,
            });
        }
    } else if (damageAmount > 0 && attackerPlayer && attackerPlayer.damage + damageAmount >= resolveMageWarsObjectEffectiveLife(args.state.core, attackerPlayer)) {
        aftermath.push({
            type: MAGE_WARS_EVENTS.MAGE_DEFEATED,
            payload: {
                defeatedPlayerId: attackerPlayer.id,
                winnerId: event.payload.targetPlayerId,
            },
            sourceCommandType: event.sourceCommandType,
            timestamp: event.timestamp,
        });
    }

    const effectDieResult = event.payload.effectDieResult;
    if (!aftermath.length && effectDieResult !== undefined && effectDieResult >= 7) {
        const statusTokenId = effectDieResult >= 11 ? STATUS_TOKEN_IDS.STUN : STATUS_TOKEN_IDS.DAZE;
        if (!attackerObject || canMageWarsStatusTokenAffectArenaObject(statusTokenId, attackerObject)) {
            aftermath.push({
                type: MAGE_WARS_EVENTS.STATUS_TOKEN_PLACED,
                payload: {
                    ...(attackerPlayer ? { targetPlayerId: targetId } : { targetObjectId: targetId }),
                    statusTokenId, amount: 1, deferActionEndRemoval: true,
                    spellCardId: event.payload.sourceSpellCardId, sourceAbilityId, effectDieResult,
                },
                sourceCommandType: event.sourceCommandType, timestamp: event.timestamp,
            });
        }
    }
    const opportunityId = [
        'mw-damage-barrier',
        event.payload.sourceObjectId,
        targetId,
        event.timestamp ?? 0,
    ].join('-');

    return {
        id: opportunityId,
        timing: args.timing,
        sourceRef: {
            kind: 'equipment',
            id: sourceAbilityId,
            ownerId: sourceObject.ownerId,
            controllerId: sourceObject.ownerId,
            metadata: {
                sourceObjectId: event.payload.sourceObjectId,
                sourceSpellCardId: event.payload.sourceSpellCardId,
                targetId,
            },
        },
        controllerId: sourceObject.ownerId,
        class: 'mandatory',
        condition: { satisfied: true },
        resolution: {
            type: 'events',
            events: [{
                type: MAGE_WARS_EVENTS.DAMAGE_BARRIER_TRIGGERED,
                payload: { ...event.payload },
                sourceCommandType: event.sourceCommandType,
                timestamp: event.timestamp,
            }, ...damageEvents, ...aftermath],
        },
        metadata: {
            mageWarsTimingOpportunity: MAGE_WARS_TIMING_OPPORTUNITY_KINDS.DAMAGE_BARRIER,
            sourceAbilityId,
            sourceObjectId: event.payload.sourceObjectId,
            sourceSpellCardId: event.payload.sourceSpellCardId,
            targetId,
            baseDamage: event.payload.baseDamage,
            diceResults: [...event.payload.diceResults],
        },
    };
}

function createCounterstrikeOpportunity(
    args: TimingOpportunityDiscoveryArgs<MageWarsCore, MageWarsCommand, MageWarsEvent>,
    event: MageWarsCounterstrikeAvailableEvent,
): Opportunity<MageWarsCounterstrikeChoiceValue> {
    const requestId = counterstrikeInteractionId(event);
    const { ownerId: _owner, sourceAbilityId: _source, ...baseValue } = event.payload;
    const candidates: ChoiceRequestCandidate<MageWarsCounterstrikeChoiceValue>[] = [{
        id: 'counterstrike',
        label: 'interaction.counterstrike.options.counterstrike',
        labelKey: 'interaction.counterstrike.options.counterstrike',
        value: {
            action: 'counterstrike',
            ...baseValue,
        },
        displayMode: 'button',
    }, {
        id: 'pass',
        label: 'interaction.counterstrike.options.pass',
        labelKey: 'interaction.counterstrike.options.pass',
        value: {
            action: 'pass',
            ...baseValue,
        },
        displayMode: 'button',
    }];

    return {
        id: requestId,
        timing: args.timing,
        sourceRef: {
            kind: 'ability',
            id: MAGE_WARS_INTERACTION_SOURCE_IDS.COUNTERSTRIKE_CHOICE,
            ownerId: event.payload.ownerId,
            controllerId: event.payload.ownerId,
            metadata: {
                sourceAbilityId: event.payload.sourceAbilityId,
            },
        },
        controllerId: event.payload.ownerId,
        class: 'optional',
        condition: { satisfied: true },
        targetRequest: {
            kind: 'choose-option',
            min: 1,
            max: 1,
            description: 'interaction.counterstrike.title',
        },
        resolution: { type: 'choice-request' },
        choice: {
            requestId,
            playerId: event.payload.ownerId,
            kind: 'choose-option',
            candidates,
            selection: { min: 1, max: 1 },
            skipPolicy: 'forbidden',
            resolution: { type: 'interaction-response', interactionId: requestId },
            ai: { status: 'shared-policy', policyId: 'mage-wars-button-options' },
            metadata: {
                mageWarsTimingOpportunity: MAGE_WARS_TIMING_OPPORTUNITY_KINDS.COUNTERSTRIKE,
            },
        },
        metadata: {
            mageWarsTimingOpportunity: MAGE_WARS_TIMING_OPPORTUNITY_KINDS.COUNTERSTRIKE,
            sourceAbilityId: event.payload.sourceAbilityId,
            attackerObjectId: event.payload.attackerObjectId ?? event.payload.attackerId,
            defenderObjectId: event.payload.defenderObjectId ?? event.payload.defenderId,
        },
    };
}

function createBattleFuryOpportunity(
    args: TimingOpportunityDiscoveryArgs<MageWarsCore, MageWarsCommand, MageWarsEvent>,
    event: MageWarsBattleFuryAvailableEvent,
): Opportunity<MageWarsBattleFuryChoiceValue> | null {
    const { attackerObjectId, ownerId } = event.payload;
    const attacker = attackerObjectId ? args.state.core.objects[attackerObjectId] : args.state.core.players[ownerId];
    const actorRef = attackerObjectId ? { attackerObjectId } : { attackerId: ownerId };
    if (!attacker || ('defeated' in attacker && attacker.defeated) || attacker.temporaryTraits?.battleFuryExtraAttackAvailable !== true) return null;

    const zone = 'kind' in attacker ? attacker.zoneId : attacker.mageZoneId;
    const profiles = 'kind' in attacker
        ? getMageWarsObjectAttackProfiles(attacker).map(profile => ({ profile, weaponId: undefined as string | undefined }))
        : [{ profile: mageMeleeProfile(attacker), weaponId: undefined as string | undefined },
            ...Object.values(args.state.core.objects)
                .filter(o => o.kind === 'equipment' && o.anchoredToPlayerId === ownerId)
                .flatMap(o => getMageWarsObjectAttackProfiles(o).map(profile => ({ profile, weaponId: o.id })))];
    const candidates: ChoiceRequestCandidate<MageWarsBattleFuryChoiceValue>[] = [{
        id: 'pass',
        label: 'interaction.battleFury.options.pass',
        labelKey: 'interaction.battleFury.options.pass',
        value: { action: 'pass', ...actorRef },
        displayMode: 'button',
    }];

    const targets = [
        ...Object.values(args.state.core.players).map(p => ({ id: p.id, kind: 'player', ref: { targetPlayerId: p.id } })),
        ...combatObjects(args.state.core, zone).map(o => ({ id: o.id, kind: 'object', ref: { targetObjectId: o.id } })),
    ];
    for (const { profile, weaponId } of profiles) {
        if (profile.actionKind !== 'quick' || profile.rangeKind !== 'melee') continue;
        for (const target of targets) {
            const payload = { attackProfileId: profile.id, ...target.ref };
            const legal = canFollowUpAttack(args.state, attackerObjectId
                ? { type: MAGE_WARS_COMMANDS.DECLARE_OBJECT_ATTACK, playerId: ownerId, payload: { attackerObjectId, ...payload } }
                : weaponId ? { type: MAGE_WARS_COMMANDS.DECLARE_EQUIPMENT_ATTACK, playerId: ownerId,
                    payload: { equipmentObjectId: weaponId, ...payload } }
                : { type: MAGE_WARS_COMMANDS.DECLARE_ATTACK, playerId: ownerId, payload: target.ref });
            if (!legal) continue;
            candidates.push({
                id: 'attack:' + (weaponId ? weaponId + ':' : '') + profile.id + ':' + target.kind + ':' + target.id,
                label: 'interaction.battleFury.options.attack',
                labelKey: 'interaction.battleFury.options.attack',
                labelParams: { name: profile.attackName ?? profile.id, target: target.id },
                value: { action: 'attack', ...actorRef, weaponId, ...payload },
                displayMode: 'button',
            });
        }
    }

    return {
        id: battleFuryInteractionId(event),
        timing: args.timing,
        sourceRef: {
            kind: 'ability',
            id: MAGE_WARS_INTERACTION_SOURCE_IDS.BATTLE_FURY_CHOICE,
            ownerId: event.payload.ownerId,
            controllerId: event.payload.ownerId,
            metadata: { sourceAbilityId: event.payload.sourceAbilityId },
        },
        controllerId: event.payload.ownerId,
        class: 'optional',
        condition: { satisfied: true },
        targetRequest: { kind: 'choose-option', min: 1, max: 1, description: 'interaction.battleFury.title' },
        resolution: { type: 'choice-request' },
        choice: {
            requestId: battleFuryInteractionId(event),
            playerId: event.payload.ownerId,
            kind: 'choose-option',
            candidates,
            selection: { min: 1, max: 1 },
            skipPolicy: 'forbidden',
            resolution: { type: 'interaction-response', interactionId: battleFuryInteractionId(event) },
            ai: { status: 'shared-policy', policyId: 'mage-wars-button-options' },
            metadata: { mageWarsTimingOpportunity: MAGE_WARS_TIMING_OPPORTUNITY_KINDS.BATTLE_FURY },
        },
        metadata: {
            mageWarsTimingOpportunity: MAGE_WARS_TIMING_OPPORTUNITY_KINDS.BATTLE_FURY,
            sourceAbilityId: event.payload.sourceAbilityId,
            ...actorRef, attackerObjectId: attacker.id,
        },
    };
}

function createDefenseOpportunity(
    args: TimingOpportunityDiscoveryArgs<MageWarsCore, MageWarsCommand, MageWarsEvent>,
    event: MageWarsDefenseAvailableEvent,
): Opportunity<MageWarsDefenseChoiceValue> {
    const requestId = defenseInteractionId(event);
    const baseValue = {
        ...(event.payload.attackerObjectId ? { attackerObjectId: event.payload.attackerObjectId } : {}),
        ...(event.payload.attackerId ? { attackerId: event.payload.attackerId } : {}),
        ...(event.payload.defenderObjectId ? { defenderObjectId: event.payload.defenderObjectId } : {}),
        ...(event.payload.defenderId ? { defenderId: event.payload.defenderId } : {}),
        incomingAttackProfileId: event.payload.incomingAttackProfileId,
        allowCounterstrikeOpportunity: event.payload.allowCounterstrikeOpportunity,
        removeGuardAfterMelee: event.payload.removeGuardAfterMelee,
        ...(event.payload.isCounterstrike ? { isCounterstrike: true } : {}),
        ...(event.payload.counterstrikeSourceObjectId
            ? { counterstrikeSourceObjectId: event.payload.counterstrikeSourceObjectId }
            : {}),
        ...(event.payload.spellCardId ? { spellCardId: event.payload.spellCardId } : {}),
        ...(event.payload.chainPath ? { chainPath: event.payload.chainPath } : {}),
        ...(event.payload.spellPayload ? { spellPayload: event.payload.spellPayload } : {}),
    };
    const defenseOptions: ChoiceRequestCandidate<MageWarsDefenseChoiceValue>[] = event.payload.defenseProfileIds
        .filter((defenseProfileId) => (
            !event.payload.requiredDefenseProfileId
            || defenseProfileId === event.payload.requiredDefenseProfileId
        ))
        .map((defenseProfileId) => ({
            id: `defend-${defenseProfileId}`,
            label: 'interaction.defense.options.defend',
            labelKey: 'interaction.defense.options.defend',
            value: {
                action: 'defend',
                defenseProfileId,
                ...baseValue,
            },
            displayMode: 'button',
        }));
    const candidates: ChoiceRequestCandidate<MageWarsDefenseChoiceValue>[] = event.payload.requiredDefenseProfileId
        ? defenseOptions
        : [
            ...defenseOptions,
            {
                id: 'pass',
                label: 'interaction.defense.options.pass',
                labelKey: 'interaction.defense.options.pass',
                value: {
                    action: 'pass',
                    ...baseValue,
                },
                displayMode: 'button',
            },
        ];

    return {
        id: requestId,
        timing: args.timing,
        sourceRef: {
            kind: 'ability',
            id: MAGE_WARS_INTERACTION_SOURCE_IDS.DEFENSE_CHOICE,
            ownerId: event.payload.ownerId,
            controllerId: event.payload.ownerId,
            metadata: {
                sourceAbilityId: event.payload.sourceAbilityId,
            },
        },
        controllerId: event.payload.ownerId,
        class: 'optional',
        condition: { satisfied: true },
        targetRequest: {
            kind: 'choose-option',
            min: 1,
            max: 1,
            description: 'interaction.defense.title',
        },
        resolution: { type: 'choice-request' },
        choice: {
            requestId,
            playerId: event.payload.ownerId,
            kind: 'choose-option',
            candidates,
            selection: { min: 1, max: 1 },
            skipPolicy: 'forbidden',
            resolution: { type: 'interaction-response', interactionId: requestId },
            ai: { status: 'shared-policy', policyId: 'mage-wars-button-options' },
            metadata: {
                mageWarsTimingOpportunity: MAGE_WARS_TIMING_OPPORTUNITY_KINDS.DEFENSE,
            },
        },
        metadata: {
            mageWarsTimingOpportunity: MAGE_WARS_TIMING_OPPORTUNITY_KINDS.DEFENSE,
            sourceAbilityId: event.payload.sourceAbilityId,
            ...(event.payload.attackerObjectId ? { attackerObjectId: event.payload.attackerObjectId } : {}),
            ...(event.payload.defenderObjectId ? { defenderObjectId: event.payload.defenderObjectId } : {}),
            ...(event.payload.attackerId ? { attackerId: event.payload.attackerId } : {}),
            ...(event.payload.defenderId ? { defenderId: event.payload.defenderId } : {}),
        },
    };
}

function createUpkeepCostOpportunity(
    args: TimingOpportunityDiscoveryArgs<MageWarsCore, MageWarsCommand, MageWarsEvent>,
    event: MageWarsUpkeepCostAvailableEvent,
): Opportunity<MageWarsUpkeepCostChoiceValue> | null {
    const target = args.state.core.objects[event.payload.targetObjectId];
    if (!target || !args.state.core.objects[event.payload.sourceObjectId]) return null;

    const requestId = upkeepCostInteractionId(event);
    const baseValue = {
        playerId: event.payload.playerId,
        sourceObjectId: event.payload.sourceObjectId,
        sourceSpellCardId: event.payload.sourceSpellCardId,
        targetObjectId: event.payload.targetObjectId,
        amount: event.payload.amount,
    };
    const player = args.state.core.players[event.payload.playerId];
    const canPay = (player?.mana ?? 0) >= event.payload.amount;
    const candidates: ChoiceRequestCandidate<MageWarsUpkeepCostChoiceValue>[] = [
        ...(canPay ? [{
            id: 'pay',
            label: 'interaction.upkeep.options.pay',
            labelKey: 'interaction.upkeep.options.pay',
            value: { action: 'pay' as const, ...baseValue },
            displayMode: 'button' as const,
        }] : []),
        {
            id: 'destroy',
            label: target.kind === 'enchantment' ? 'interaction.upkeep.options.destroyEnchantment' : 'interaction.upkeep.options.destroy',
            labelKey: target.kind === 'enchantment' ? 'interaction.upkeep.options.destroyEnchantment' : 'interaction.upkeep.options.destroy',
            value: { action: 'destroy' as const, ...baseValue },
            displayMode: 'button' as const,
        },
    ];

    return {
        id: requestId,
        timing: args.timing,
        sourceRef: {
            kind: 'ability',
            id: MAGE_WARS_INTERACTION_SOURCE_IDS.UPKEEP_COST_CHOICE,
            ownerId: event.payload.playerId,
            controllerId: event.payload.playerId,
            metadata: {
                sourceAbilityId: `mw.spell.${event.payload.sourceSpellCardId}.upkeep`,
                sourceObjectId: event.payload.sourceObjectId,
            },
        },
        controllerId: event.payload.playerId,
        class: 'mandatory',
        condition: { satisfied: true },
        targetRequest: {
            kind: 'choose-option',
            min: 1,
            max: 1,
            description: 'interaction.upkeep.title',
        },
        resolution: { type: 'choice-request' },
        choice: {
            requestId,
            playerId: event.payload.playerId,
            kind: 'choose-option',
            candidates,
            selection: { min: 1, max: 1 },
            skipPolicy: 'forbidden',
            resolution: { type: 'interaction-response', interactionId: requestId },
            ai: { status: 'shared-policy', policyId: 'mage-wars-button-options' },
            metadata: {
                mageWarsTimingOpportunity: MAGE_WARS_TIMING_OPPORTUNITY_KINDS.UPKEEP_COST,
            },
        },
        metadata: {
            mageWarsTimingOpportunity: MAGE_WARS_TIMING_OPPORTUNITY_KINDS.UPKEEP_COST,
            sourceAbilityId: `mw.spell.${event.payload.sourceSpellCardId}.upkeep`,
            targetObjectId: event.payload.targetObjectId,
            targetName: target.name,
            amount: event.payload.amount,
        },
    };
}

function createFearHelmetOpportunity(
    args: TimingOpportunityDiscoveryArgs<MageWarsCore, MageWarsCommand, MageWarsEvent>,
    event: MageWarsFearHelmetAvailableEvent,
): Opportunity<MageWarsFearHelmetChoiceValue> | null {
    const attacker = event.payload.attackerObjectId
        ? args.state.core.objects[event.payload.attackerObjectId]
        : undefined;
    const attackerMage = event.payload.attackerId
        ? args.state.core.players[event.payload.attackerId]
        : undefined;
    const helmet = args.state.core.objects[event.payload.helmetObjectId];
    if (
        (!attacker && !attackerMage)
        || !helmet
        || helmet.sourceSpellCardId !== 3720
        || helmet.anchoredToPlayerId !== event.payload.targetPlayerId
    ) return null;

    const attackerOwnerId = attacker?.ownerId ?? attackerMage!.id;
    const attackerRefId = attacker?.id ?? attackerMage!.id;
    const requestId = fearHelmetInteractionId(event);
    const baseValue = {
        ...(attacker ? { attackerObjectId: attacker.id } : { attackerId: attackerMage!.id }),
        helmetObjectId: helmet.id,
        originalTargetPlayerId: event.payload.targetPlayerId,
        attackProfileId: event.payload.attackProfileId,
        allowCounterstrikeOpportunity: event.payload.allowCounterstrikeOpportunity,
        removeGuardAfterMelee: event.payload.removeGuardAfterMelee,
        ...(event.payload.counterstrikeSourceObjectId
            ? { counterstrikeSourceObjectId: event.payload.counterstrikeSourceObjectId }
            : {}),
        effectDieResult: event.payload.effectDieResult,
    };
    const candidates: ChoiceRequestCandidate<MageWarsFearHelmetChoiceValue>[] = [{
        id: 'cancel',
        label: 'interaction.fearHelmet.options.cancel',
        labelKey: 'interaction.fearHelmet.options.cancel',
        value: { action: 'cancel', ...baseValue },
        displayMode: 'button',
    }];

    if (event.payload.strikeIndex === 0) {
        candidates.push({
            id: 'guard',
            label: 'interaction.fearHelmet.options.guard',
            labelKey: 'interaction.fearHelmet.options.guard',
            value: { action: 'guard', ...baseValue },
            displayMode: 'button',
        });
    }

    const profile = attacker
        ? getMageWarsObjectAttackProfiles(attacker)
            .find((candidate) => candidate.id === event.payload.attackProfileId)
        : undefined;
    if (attacker && !profile) return null;

    for (const player of Object.values(args.state.core.players)) {
        if (
            player.id === attackerOwnerId
            || player.id === event.payload.targetPlayerId
            || player.damage >= resolveMageWarsObjectEffectiveLife(args.state.core, player)
            || (attacker
                ? !isMageWarsObjectAttackTargetInRange(args.state.core, attacker.zoneId, player.mageZoneId, profile!)
                : player.mageZoneId !== attackerMage!.mageZoneId)
            || isMageWarsFearHelmetAttackBlocked(args.state.core, player.id, attackerRefId)
        ) continue;
        candidates.push({
            id: `retarget:player:${player.id}`,
            label: 'interaction.fearHelmet.options.retarget',
            labelKey: 'interaction.fearHelmet.options.retarget',
            value: { action: 'retarget', ...baseValue, targetPlayerId: player.id },
            displayMode: 'button',
        });
    }
    for (const target of combatObjects(args.state.core, attacker?.zoneId ?? attackerMage!.mageZoneId)) {
        if (target.id === event.payload.sweepFirstTargetId) continue;
        const ref = { targetObjectId: target.id, attackProfileId: event.payload.attackProfileId };
        const legal = canFollowUpAttack(args.state, attacker?.kind === 'creature'
            ? { type: MAGE_WARS_COMMANDS.DECLARE_OBJECT_ATTACK, playerId: attackerOwnerId,
                payload: { attackerObjectId: attacker.id, ...ref } }
            : attacker ? { type: MAGE_WARS_COMMANDS.DECLARE_EQUIPMENT_ATTACK, playerId: attackerOwnerId,
                payload: { equipmentObjectId: attacker.id, ...ref } }
            : { type: MAGE_WARS_COMMANDS.DECLARE_ATTACK, playerId: attackerOwnerId, payload: { targetObjectId: target.id } });
        if (!legal) continue;
        candidates.push({
            id: `retarget:object:${target.id}`,
            label: 'interaction.fearHelmet.options.retarget',
            labelKey: 'interaction.fearHelmet.options.retarget',
            value: { action: 'retarget', ...baseValue, targetObjectId: target.id },
            displayMode: 'button',
        });
    }

    return {
        id: requestId,
        timing: args.timing,
        sourceRef: {
            kind: 'ability',
            id: MAGE_WARS_INTERACTION_SOURCE_IDS.FEAR_HELMET_CHOICE,
            ownerId: attackerOwnerId,
            controllerId: attackerOwnerId,
            metadata: { sourceAbilityId: 'mw.spell.3720.fear-helmet' },
        },
        controllerId: attackerOwnerId,
        class: 'optional',
        condition: { satisfied: true },
        targetRequest: {
            kind: 'choose-option',
            min: 1,
            max: 1,
            description: 'interaction.fearHelmet.title',
        },
        resolution: { type: 'choice-request' },
        choice: {
            requestId,
            playerId: attackerOwnerId,
            kind: 'choose-option',
            candidates,
            selection: { min: 1, max: 1 },
            skipPolicy: 'forbidden',
            resolution: { type: 'interaction-response', interactionId: requestId },
            ai: { status: 'shared-policy', policyId: 'mage-wars-button-options' },
            metadata: { mageWarsTimingOpportunity: MAGE_WARS_TIMING_OPPORTUNITY_KINDS.FEAR_HELMET },
        },
        metadata: {
            mageWarsTimingOpportunity: MAGE_WARS_TIMING_OPPORTUNITY_KINDS.FEAR_HELMET,
            sourceAbilityId: 'mw.spell.3720.fear-helmet',
            ...(attacker ? { attackerObjectId: attacker.id } : { attackerId: attackerMage!.id }),
            helmetObjectId: helmet.id,
            targetPlayerId: event.payload.targetPlayerId,
        },
    };
}

function createUpkeepEquipmentDirectDamageOpportunity(
    args: TimingOpportunityDiscoveryArgs<MageWarsCore, MageWarsCommand, MageWarsEvent>,
    event: MageWarsUpkeepEquipmentDirectDamageAvailableEvent,
): Opportunity<MageWarsUpkeepEquipmentDirectDamageChoiceValue> | null {
    const source = args.state.core.objects[event.payload.sourceObjectId];
    const target = args.state.core.players[event.payload.targetObjectId] || args.state.core.objects[event.payload.targetObjectId];
    const player = args.state.core.players[event.payload.playerId];
    if (
        !source
        || source.kind !== 'equipment'
        || source.sourceSpellCardId !== event.payload.sourceSpellCardId
        || source.ownerId !== event.payload.playerId
        || source.anchoredToPlayerId !== event.payload.playerId
        || !target
        || ('kind' in target && target.kind !== 'creature')
        || !player
        || resolveMageWarsDamageTypeImmunity([event.payload.damageType], args.state.core.objects[event.payload.targetObjectId]
            ?? { attackOrTraitLine: resolveMageWarsMageEquipmentTraitText(args.state.core, event.payload.targetObjectId) }).immune
    ) return null;

    const requestId = upkeepEquipmentDirectDamageInteractionId(event);
    const sourceAbilityId = `mw.spell.${event.payload.sourceSpellCardId}.upkeep`;
    const baseValue = {
        playerId: event.payload.playerId,
        sourceObjectId: event.payload.sourceObjectId,
        sourceSpellCardId: event.payload.sourceSpellCardId,
        targetObjectId: event.payload.targetObjectId,
        amount: event.payload.amount,
    };
    const canPay = player.mana >= event.payload.amount;
    const candidates: ChoiceRequestCandidate<MageWarsUpkeepEquipmentDirectDamageChoiceValue>[] = [
        ...(canPay ? [{
            id: 'pay',
            label: 'interaction.upkeepEquipmentDirectDamage.options.pay',
            labelKey: 'interaction.upkeepEquipmentDirectDamage.options.pay',
            value: { action: 'pay' as const, ...baseValue },
            displayMode: 'button' as const,
        }] : []),
        {
            id: 'skip',
            label: 'interaction.upkeepEquipmentDirectDamage.options.skip',
            labelKey: 'interaction.upkeepEquipmentDirectDamage.options.skip',
            value: { action: 'skip' as const, ...baseValue },
            displayMode: 'button' as const,
        },
    ];

    return {
        id: requestId,
        timing: args.timing,
        sourceRef: {
            kind: 'ability',
            id: MAGE_WARS_INTERACTION_SOURCE_IDS.UPKEEP_EQUIPMENT_DIRECT_DAMAGE_CHOICE,
            ownerId: event.payload.playerId,
            controllerId: event.payload.playerId,
            metadata: {
                sourceAbilityId,
                sourceObjectId: source.id,
                sourceSpellCardId: source.sourceSpellCardId,
                targetObjectId: target.id,
            },
        },
        controllerId: event.payload.playerId,
        class: 'mandatory',
        condition: { satisfied: true },
        targetRequest: {
            kind: 'choose-option',
            min: 1,
            max: 1,
            description: 'interaction.upkeepEquipmentDirectDamage.title',
        },
        resolution: { type: 'choice-request' },
        choice: {
            requestId,
            playerId: event.payload.playerId,
            kind: 'choose-option',
            candidates,
            selection: { min: 1, max: 1 },
            skipPolicy: 'forbidden',
            resolution: { type: 'interaction-response', interactionId: requestId },
            ai: { status: 'shared-policy', policyId: 'mage-wars-button-options' },
            metadata: {
                mageWarsTimingOpportunity: MAGE_WARS_TIMING_OPPORTUNITY_KINDS.UPKEEP_EQUIPMENT_DIRECT_DAMAGE,
            },
        },
        metadata: {
            mageWarsTimingOpportunity: MAGE_WARS_TIMING_OPPORTUNITY_KINDS.UPKEEP_EQUIPMENT_DIRECT_DAMAGE,
            sourceAbilityId,
            sourceObjectId: source.id,
            sourceSpellCardId: source.sourceSpellCardId,
            targetObjectId: target.id,
            amount: event.payload.amount,
        },
    };
}

function createUpkeepHealTransferOpportunity(
    args: TimingOpportunityDiscoveryArgs<MageWarsCore, MageWarsCommand, MageWarsEvent>,
    event: MageWarsUpkeepHealTransferAvailableEvent,
): Opportunity<MageWarsUpkeepHealTransferChoiceValue> | null {
    if (!args.state.core.objects[event.payload.sourceObjectId]) return null;
    if (event.payload.availableHealing <= 0) return null;

    const requestId = upkeepHealTransferInteractionId(event);
    const baseValue = {
        playerId: event.payload.playerId,
        sourceObjectId: event.payload.sourceObjectId,
        sourceSpellCardId: event.payload.sourceSpellCardId,
        targetObjectId: event.payload.targetObjectId,
        maxHealing: event.payload.maxHealing,
    };
    const healCandidates: ChoiceRequestCandidate<MageWarsUpkeepHealTransferChoiceValue>[] =
        Array.from({ length: event.payload.availableHealing }, (_, index) => {
            const amount = index + 1;
            return {
                id: `heal-${amount}`,
                label: 'interaction.upkeepHealTransfer.options.heal',
                labelKey: 'interaction.upkeepHealTransfer.options.heal',
                labelParams: { amount },
                value: { action: 'heal' as const, ...baseValue, amount },
                displayMode: 'button',
            };
        });
    const candidates: ChoiceRequestCandidate<MageWarsUpkeepHealTransferChoiceValue>[] = [
        ...healCandidates,
        {
            id: 'skip',
            label: 'interaction.upkeepHealTransfer.options.skip',
            labelKey: 'interaction.upkeepHealTransfer.options.skip',
            value: { action: 'skip', ...baseValue, amount: 0 },
            displayMode: 'button',
        },
    ];

    return {
        id: requestId,
        timing: args.timing,
        sourceRef: {
            kind: 'ability',
            id: MAGE_WARS_INTERACTION_SOURCE_IDS.UPKEEP_HEAL_TRANSFER_CHOICE,
            ownerId: event.payload.playerId,
            controllerId: event.payload.playerId,
            metadata: {
                sourceAbilityId: `mw.spell.${event.payload.sourceSpellCardId}.upkeep`,
                sourceObjectId: event.payload.sourceObjectId,
            },
        },
        controllerId: event.payload.playerId,
        class: 'optional',
        condition: { satisfied: true },
        targetRequest: {
            kind: 'choose-option',
            min: 1,
            max: 1,
            description: 'interaction.upkeepHealTransfer.title',
        },
        resolution: { type: 'choice-request' },
        choice: {
            requestId,
            playerId: event.payload.playerId,
            kind: 'choose-option',
            candidates,
            selection: { min: 1, max: 1 },
            skipPolicy: 'forbidden',
            resolution: { type: 'interaction-response', interactionId: requestId },
            ai: { status: 'shared-policy', policyId: 'mage-wars-button-options' },
            metadata: {
                mageWarsTimingOpportunity: MAGE_WARS_TIMING_OPPORTUNITY_KINDS.UPKEEP_HEAL_TRANSFER,
            },
        },
        metadata: {
            mageWarsTimingOpportunity: MAGE_WARS_TIMING_OPPORTUNITY_KINDS.UPKEEP_HEAL_TRANSFER,
            sourceAbilityId: `mw.spell.${event.payload.sourceSpellCardId}.upkeep`,
            sourceObjectId: event.payload.sourceObjectId,
            targetObjectId: event.payload.targetObjectId,
            maxHealing: event.payload.maxHealing,
            availableHealing: event.payload.availableHealing,
        },
    };
}

function createUpkeepHealTransferDamageOpportunity(
    args: TimingOpportunityDiscoveryArgs<MageWarsCore, MageWarsCommand, MageWarsEvent>,
    event: MageWarsUpkeepHealTransferDamageAvailableEvent,
): Opportunity<MageWarsTimingOpportunityChoiceValue> | null {
    const source = args.state.core.objects[event.payload.sourceObjectId];
    const target = args.state.core.objects[event.payload.targetObjectId];
    if (
        !source
        || !target
        || source.kind !== 'enchantment'
        || source.sourceSpellCardId !== event.payload.sourceSpellCardId
        || source.ownerId !== event.payload.playerId
        || source.anchoredToObjectId !== target.id
        || !isMageWarsLivingArenaObject(target)
    ) {
        return null;
    }

    const sourceAbilityId = `mw.spell.${source.sourceSpellCardId}.upkeep`;
    const resolution = createDirectDamageResolutionEvents(args.state, {
        targetObjectId: target.id,
        sourcePlayerId: event.payload.playerId,
        sourceAbilityId,
        amount: event.payload.amount,
    }, event.sourceCommandType, event.timestamp);
    if (!resolution) return null;

    const opportunityId = [
        'mw-upkeep-heal-transfer-damage',
        source.id,
        target.id,
        event.timestamp ?? 0,
    ].join('-');

    return {
        id: opportunityId,
        timing: args.timing,
        sourceRef: {
            kind: 'card',
            id: sourceAbilityId,
            ownerId: source.ownerId,
            controllerId: source.ownerId,
            metadata: {
                sourceObjectId: source.id,
                sourceSpellCardId: source.sourceSpellCardId,
                targetObjectId: target.id,
            },
        },
        controllerId: source.ownerId,
        class: 'mandatory',
        condition: { satisfied: true },
        resolution: {
            type: 'events',
            events: [...resolution.damageEvents, ...resolution.defeatEvents],
        },
        metadata: {
            mageWarsTimingOpportunity: MAGE_WARS_TIMING_OPPORTUNITY_KINDS.UPKEEP_HEAL_TRANSFER_DAMAGE,
            sourceAbilityId,
            sourceObjectId: source.id,
            sourceSpellCardId: source.sourceSpellCardId,
            targetObjectId: target.id,
            amount: event.payload.amount,
        },
    };
}

function createUpkeepRotDamageOpportunity(
    args: TimingOpportunityDiscoveryArgs<MageWarsCore, MageWarsCommand, MageWarsEvent>,
    event: MageWarsUpkeepRotDamageAvailableEvent,
): Opportunity<MageWarsTimingOpportunityChoiceValue> | null {
    const targetId = resolveDirectDamageTargetId(event.payload);
    if (!targetId) return null;
    const sourceAbilityId = 'mw.status.rot.upkeep';
    const resolution = createDirectDamageResolutionEvents(args.state, {
        targetPlayerId: event.payload.targetPlayerId,
        targetObjectId: event.payload.targetObjectId,
        sourcePlayerId: event.payload.sourcePlayerId,
        sourceAbilityId,
        amount: event.payload.amount,
    }, event.sourceCommandType, event.timestamp);
    if (!resolution) return null;
    const opportunityId = [
        'mw-upkeep-rot-damage',
        targetId,
        event.timestamp ?? 0,
    ].join('-');

    return {
        id: opportunityId,
        timing: args.timing,
        sourceRef: {
            kind: 'status',
            id: sourceAbilityId,
            ownerId: event.payload.sourcePlayerId,
            controllerId: event.payload.sourcePlayerId,
            metadata: {
                statusTokenId: STATUS_TOKEN_IDS.ROT,
                targetId,
            },
        },
        controllerId: event.payload.sourcePlayerId,
        class: 'mandatory',
        condition: { satisfied: true },
        resolution: {
            type: 'events',
            events: [...resolution.damageEvents, ...resolution.defeatEvents],
        },
        metadata: {
            mageWarsTimingOpportunity: MAGE_WARS_TIMING_OPPORTUNITY_KINDS.UPKEEP_ROT_DAMAGE,
            sourceAbilityId,
            statusTokenId: STATUS_TOKEN_IDS.ROT,
            targetId,
            amount: event.payload.amount,
        },
    };
}

function createUpkeepBurnRollOpportunity(
    args: TimingOpportunityDiscoveryArgs<MageWarsCore, MageWarsCommand, MageWarsEvent>,
    event: MageWarsUpkeepBurnRollAvailableEvent,
): Opportunity<MageWarsTimingOpportunityChoiceValue> | null {
    const targetId = resolveDirectDamageTargetId(event.payload);
    if (!targetId) return null;
    const sourceAbilityId = 'mw.status.burn.upkeep';
    const blankCount = event.payload.burnRolls.filter((roll) => roll === 0).length;
    const directDamage = event.payload.burnRolls.reduce((total, roll) => total + roll, 0);
    const resolution = directDamage > 0
        ? createDirectDamageResolutionEvents(args.state, {
            targetPlayerId: event.payload.targetPlayerId,
            targetObjectId: event.payload.targetObjectId,
            sourcePlayerId: event.payload.sourcePlayerId,
            sourceAbilityId,
            amount: directDamage,
        }, event.sourceCommandType, event.timestamp)
        : { damageEvents: [], defeatEvents: [] };
    if (!resolution) return null;

    const removalEvents: MageWarsEvent[] = blankCount > 0
        ? [{
            type: MAGE_WARS_EVENTS.STATUS_TOKEN_REMOVED,
            payload: {
                targetPlayerId: event.payload.targetPlayerId,
                targetObjectId: event.payload.targetObjectId,
                statusTokenId: STATUS_TOKEN_IDS.BURN,
                amount: blankCount,
                sourceAbilityId,
            },
            sourceCommandType: event.sourceCommandType,
            timestamp: event.timestamp,
        }]
        : [];
    const opportunityId = [
        'mw-upkeep-burn-roll',
        targetId,
        event.timestamp ?? 0,
    ].join('-');

    return {
        id: opportunityId,
        timing: args.timing,
        sourceRef: {
            kind: 'status',
            id: sourceAbilityId,
            ownerId: event.payload.sourcePlayerId,
            controllerId: event.payload.sourcePlayerId,
            metadata: {
                statusTokenId: STATUS_TOKEN_IDS.BURN,
                targetId,
            },
        },
        controllerId: event.payload.sourcePlayerId,
        class: 'mandatory',
        condition: { satisfied: true },
        resolution: {
            type: 'events',
            events: [
                ...resolution.damageEvents,
                ...removalEvents,
                ...resolution.defeatEvents,
            ],
        },
        metadata: {
            mageWarsTimingOpportunity: MAGE_WARS_TIMING_OPPORTUNITY_KINDS.UPKEEP_BURN_ROLL,
            sourceAbilityId,
            statusTokenId: STATUS_TOKEN_IDS.BURN,
            targetId,
            burnRolls: [...event.payload.burnRolls],
            blankCount,
            directDamage,
        },
    };
}

function createUpkeepEnchantmentDirectDamageOpportunity(
    args: TimingOpportunityDiscoveryArgs<MageWarsCore, MageWarsCommand, MageWarsEvent>,
    event: MageWarsUpkeepEnchantmentDirectDamageAvailableEvent
        | MageWarsUpkeepAreaConjurationDirectDamageAvailableEvent,
): Opportunity<MageWarsTimingOpportunityChoiceValue> | null {
    const sourceObject = args.state.core.objects[event.payload.sourceObjectId];
    const target = event.payload.targetPlayerId !== undefined
        ? { targetPlayerId: event.payload.targetPlayerId } : { targetObjectId: event.payload.targetObjectId };
    if (!sourceObject || sourceObject.sourceSpellCardId !== event.payload.sourceSpellCardId) return null;
    const object = target.targetObjectId ? args.state.core.objects[target.targetObjectId] : undefined;
    if (!target.targetPlayerId && (!object || !isMageWarsLivingArenaObject(object) || isMageWarsBanishedArenaObject(object))) return null;
    const traits = object ?? { attackOrTraitLine: resolveMageWarsMageEquipmentTraitText(args.state.core, target.targetPlayerId!) };
    if (resolveMageWarsDamageTypeImmunity([event.payload.damageType], traits).immune) return null;

    const sourceAbilityId = `mw.spell.${event.payload.sourceSpellCardId}.upkeep`;
    const resolution = createDirectDamageResolutionEvents(args.state, {
        ...target,
        sourcePlayerId: event.payload.sourcePlayerId,
        sourceAbilityId,
        amount: event.payload.amount,
    }, event.sourceCommandType, event.timestamp);
    if (!resolution) return null;
    const opportunityId = [
        'mw-upkeep-enchantment-direct-damage',
        event.payload.sourceObjectId,
        target.targetPlayerId ?? target.targetObjectId,
        event.timestamp ?? 0,
    ].join('-');

    return {
        id: opportunityId,
        timing: args.timing,
        sourceRef: {
            kind: 'card',
            id: sourceAbilityId,
            ownerId: sourceObject.ownerId,
            controllerId: sourceObject.ownerId,
            metadata: {
                sourceObjectId: event.payload.sourceObjectId,
                sourceSpellCardId: event.payload.sourceSpellCardId,
                ...target,
            },
        },
        controllerId: sourceObject.ownerId,
        class: 'mandatory',
        condition: { satisfied: true },
        resolution: {
            type: 'events',
            events: [...resolution.damageEvents, ...resolution.defeatEvents],
        },
        metadata: {
            mageWarsTimingOpportunity: event.type === MAGE_WARS_EVENTS.UPKEEP_AREA_CONJURATION_DIRECT_DAMAGE_AVAILABLE
                ? MAGE_WARS_TIMING_OPPORTUNITY_KINDS.UPKEEP_AREA_CONJURATION_DIRECT_DAMAGE
                : MAGE_WARS_TIMING_OPPORTUNITY_KINDS.UPKEEP_ENCHANTMENT_DIRECT_DAMAGE,
            sourceAbilityId,
            sourceObjectId: event.payload.sourceObjectId,
            sourceSpellCardId: event.payload.sourceSpellCardId,
            ...target,
            amount: event.payload.amount,
            damageType: event.payload.damageType,
        },
    };
}

// 同区强制陷阱由控制者决定先后，前一张处理完才重新计算下一张的费用和目标。
function triggeredTraps(core: MageWarsCore, entry: ZoneEntry) {
    const target = entrant(core,entry);
    if (!target || entry.payload.fromZoneId===entry.payload.toZoneId) return [];
    const owner = 'kind' in target ? target.ownerId : target.id;
    return Object.values(core.objects).filter(o=>o.kind==='enchantment' && o.anchoredToZoneId===entry.payload.toZoneId
        && (o.sourceSpellCardId===1823 || o.sourceSpellCardId===1907) && o.ownerId!==owner);
}

export function trapOrderEvents(core: MageWarsCore, event: MageWarsEvent): MageWarsEvent[] {
    const entry = zoneEntry(event);
    if (!entry) return [];
    const traps = triggeredTraps(core,entry);
    if (traps.length<2) return [];
    const {objectId,playerId,fromZoneId,toZoneId,movementMode} = entry.payload;
    return [{ type:MAGE_WARS_EVENTS.TRAP_ORDER, timestamp:event.timestamp, sourceCommandType:event.sourceCommandType,
        payload:{entry:{objectId,playerId,fromZoneId,toZoneId,movementMode},
            ownerId:traps[0].ownerId,sources:traps.map(o=>o.id)} }];
}

function createTeleportTrapOpportunities(
    args: TimingOpportunityDiscoveryArgs<MageWarsCore, MageWarsCommand, MageWarsEvent>,
    event: ZoneEntry,
    selected?: string,
): Opportunity<MageWarsTimingOpportunityChoiceValue>[] {
    if (event.payload.fromZoneId === event.payload.toZoneId) return [];

    const targetObject = entrant(args.state.core, event);
    if (!targetObject) return [];

    return Object.values(args.state.core.objects).flatMap<Opportunity<MageWarsTimingOpportunityChoiceValue>>((source) => {
        if (
            (selected && source.id !== selected)
            || source.kind !== 'enchantment'
            || source.sourceSpellCardId !== 1907
            || source.anchoredToZoneId !== event.payload.toZoneId
            || source.ownerId === ('kind' in targetObject ? targetObject.ownerId : targetObject.id)
        ) return [];

        const cost = source.revealed === true ? 0 : resolveMageWarsEnchantmentRevealManaCost(args.state.core, source);
        if (cost === undefined || (args.state.core.players[source.ownerId]?.mana ?? 0) < cost) {
            return [{
                id: `mw-teleport-trap-unpaid-${source.id}-${event.timestamp ?? 0}`,
                timing: args.timing,
                sourceRef: { kind: 'card' as const, id: 'mw.spell.1907.teleport-trap', ownerId: source.ownerId, controllerId: source.ownerId },
                controllerId: source.ownerId, class: 'mandatory' as const, condition: { satisfied: true },
                resolution: { type: 'events' as const, events: [{
                    type: MAGE_WARS_EVENTS.ARENA_OBJECT_DEFEATED,
                    payload: { objectId: source.id, ownerId: source.ownerId, sourceAbilityId: 'mw.spell.1907.teleport-trap', spellCardId: 1907 },
                    sourceCommandType: event.sourceCommandType, timestamp: event.timestamp,
                }] },
            } satisfies Opportunity<MageWarsTimingOpportunityChoiceValue>];
        }

        const sourceZone = getArenaZone(args.state.core, source.anchoredToZoneId);
        if (!sourceZone) return [];

        const candidates = args.state.core.arena.flatMap((zone) => {
            const distance = getMageWarsZoneDistance(args.state.core, sourceZone.id, zone.id);
            return distance !== undefined && distance > 0 && distance <= 2
                ? [{ zoneId: zone.id, distance }]
                : [];
        });
        if (candidates.length === 0) return [];

        const requestId = [
            'mw-teleport-trap',
            source.id,
            targetObject.id,
            event.timestamp ?? 0,
        ].join('-');
        const sourceAbilityId = 'mw.spell.1907.teleport-trap';
        const choiceCandidates: ChoiceRequestCandidate<MageWarsTeleportTrapChoiceValue>[] = candidates.map((candidate) => ({
            id: `zone-${candidate.zoneId}`,
            label: candidate.zoneId,
            value: {
                action: 'teleport' as const,
                sourceObjectId: source.id,
                sourceSpellCardId: 1907,
                ...('kind' in targetObject ? { targetObjectId: targetObject.id } : { targetPlayerId: targetObject.id }),
                fromZoneId: event.payload.toZoneId,
                toZoneId: candidate.zoneId,
                distance: candidate.distance,
            },
            displayMode: 'button' as const,
        }));
        if (source.revealed !== true) choiceCandidates.push({
            id: 'decline-payment', label: 'interaction.enchantmentResponse.options.declineAndDestroy',
            labelKey: 'interaction.enchantmentResponse.options.declineAndDestroy',
            value: { action: 'decline-payment', sourceObjectId: source.id, sourceSpellCardId: 1907 },
            displayMode: 'button',
        });

        return [{
            id: requestId,
            timing: args.timing,
            sourceRef: {
                kind: 'card' as const,
                id: MAGE_WARS_INTERACTION_SOURCE_IDS.TELEPORT_TRAP_CHOICE,
                ownerId: source.ownerId,
                controllerId: source.ownerId,
                metadata: {
                    sourceObjectId: source.id,
                    sourceSpellCardId: 1907,
                    ...('kind' in targetObject ? { targetObjectId: targetObject.id } : { targetPlayerId: targetObject.id }),
                    sourceZoneId: sourceZone.id,
                },
            },
            controllerId: source.ownerId,
            class: 'mandatory' as const,
            condition: { satisfied: true },
            targetRequest: {
                kind: 'choose-option' as const,
                min: 1,
                max: 1,
                description: 'interaction.teleportTrap.title',
            },
            resolution: { type: 'choice-request' as const },
            choice: {
                requestId,
                playerId: source.ownerId,
                kind: 'choose-option' as const,
                candidates: choiceCandidates,
                selection: { min: 1, max: 1 },
                skipPolicy: 'forbidden' as const,
                resolution: { type: 'interaction-response' as const, interactionId: requestId },
                ai: { status: 'shared-policy' as const, policyId: 'mage-wars-zone-choice' },
                metadata: {
                    mageWarsTimingOpportunity: MAGE_WARS_TIMING_OPPORTUNITY_KINDS.TELEPORT_TRAP,
                    sourceObjectId: source.id,
                    ...('kind' in targetObject ? { targetObjectId: targetObject.id } : { targetPlayerId: targetObject.id }),
                },
            },
            metadata: {
                mageWarsTimingOpportunity: MAGE_WARS_TIMING_OPPORTUNITY_KINDS.TELEPORT_TRAP,
                sourceAbilityId,
                sourceObjectId: source.id,
                sourceSpellCardId: 1907,
                ...('kind' in targetObject ? { targetObjectId: targetObject.id } : { targetPlayerId: targetObject.id }),
                fromZoneId: event.payload.toZoneId,
            },
        } satisfies Opportunity<MageWarsTimingOpportunityChoiceValue>];
    });
}

function createInfernoTrapOpportunities(
    args: TimingOpportunityDiscoveryArgs<MageWarsCore, MageWarsCommand, MageWarsEvent>,
    event: ZoneEntry,
    selected?: string,
): Opportunity<MageWarsTimingOpportunityChoiceValue>[] {
    if (event.payload.fromZoneId === event.payload.toZoneId) return [];

    const targetObject = entrant(args.state.core, event);
    if (!targetObject) return [];


    return Object.values(args.state.core.objects).flatMap<Opportunity<MageWarsTimingOpportunityChoiceValue>>((source) => {
        if (
            (selected && source.id !== selected)
            || source.kind !== 'enchantment'
            || source.sourceSpellCardId !== 1823
            || source.anchoredToZoneId !== event.payload.toZoneId
            || source.ownerId === ('kind' in targetObject ? targetObject.ownerId : targetObject.id)
        ) return [];

        const cost = source.revealed === true ? 0 : resolveMageWarsEnchantmentRevealManaCost(args.state.core, source);
        const canPay = cost !== undefined && (args.state.core.players[source.ownerId]?.mana ?? 0) >= cost;
        const sourceAbilityId = 'mw.spell.1823.inferno-trap';
        const destroyEvent: MageWarsEvent = {
            type: MAGE_WARS_EVENTS.ARENA_OBJECT_DEFEATED,
            payload: {
                objectId: source.id,
                ownerId: source.ownerId,
                sourceAbilityId,
                spellCardId: 1823,
            },
            sourceCommandType: event.sourceCommandType,
            timestamp: event.timestamp,
        };
        const opportunityId = [
            'mw-inferno-trap',
            source.id,
            targetObject.id,
            event.timestamp ?? 0,
        ].join('-');

        const target = 'kind' in targetObject ? { targetObjectId: targetObject.id } : { targetPlayerId: targetObject.id };
        const metadata = { mageWarsTimingOpportunity: MAGE_WARS_TIMING_OPPORTUNITY_KINDS.INFERNO_TRAP,
            sourceAbilityId, sourceObjectId: source.id, sourceSpellCardId: 1823, ...target,
            fromZoneId: event.payload.fromZoneId, toZoneId: event.payload.toZoneId };
        const base = { id: opportunityId, timing: args.timing, controllerId: source.ownerId,
            sourceRef: { kind: 'card' as const, id: MAGE_WARS_INTERACTION_SOURCE_IDS.INFERNO_TRAP_CHOICE,
                ownerId: source.ownerId, controllerId: source.ownerId, metadata },
            class: 'mandatory' as const, condition: { satisfied: true }, metadata };
        if (!canPay) return [{ ...base, resolution: { type: 'events', events: [destroyEvent] } }];
        return [{ ...base,
            targetRequest: { kind: 'choose-option', min: 1, max: 1, description: 'interaction.infernoTrap.title' },
            resolution: { type: 'choice-request' },
            choice: {
                requestId: opportunityId, playerId: source.ownerId, kind: 'choose-option', metadata,
                candidates: (['pay', 'decline-payment'] as const).map(action => {
                    const label = action === 'pay' ? 'interaction.enchantmentResponse.options.payAndReveal'
                        : 'interaction.enchantmentResponse.options.discardWithoutPaying';
                    return { id: action, label, labelKey: label, labelParams: { amount: cost! }, displayMode: 'button' as const,
                        value: { action, sourceObjectId: source.id, sourceSpellCardId: 1823 as const, ...target } };
                }),
                selection: { min: 1, max: 1 }, skipPolicy: 'forbidden',
                resolution: { type: 'interaction-response', interactionId: opportunityId },
                ai: { status: 'shared-policy', policyId: 'mage-wars-button-options' },
            },
        }];
    });
}

function createArenaObjectMovementEnchantmentDirectDamageOpportunities(
    args: TimingOpportunityDiscoveryArgs<MageWarsCore, MageWarsCommand, MageWarsEvent>,
    event: ZoneEntry,
): Opportunity<MageWarsTimingOpportunityChoiceValue>[] {
    if (event.payload.movementMode !== 'normal') return [];

    const targetObject = entrant(args.state.core, event);
    if (!targetObject || ('kind' in targetObject && !isMageWarsLivingArenaObject(targetObject))) return [];

    return resolveMageWarsAttachedVisibleEnchantmentMovementDirectDamage(args.state.core, targetObject)
        .flatMap((source) => {
            const sourceObject = args.state.core.objects[source.sourceObjectId];
            if (!sourceObject || sourceObject.sourceSpellCardId !== source.sourceSpellCardId) return [];
            if ('kind' in targetObject && resolveMageWarsDamageTypeImmunity([source.effect.damageType], targetObject).immune) return [];

            const sourceAbilityId = `mw.spell.${source.sourceSpellCardId}.movement`;
            const resolution = createDirectDamageResolutionEvents(args.state, {
                ...('kind' in targetObject ? { targetObjectId: targetObject.id } : { targetPlayerId: targetObject.id }),
                sourcePlayerId: source.ownerId,
                sourceAbilityId,
                amount: source.effect.amount,
            }, event.sourceCommandType, event.timestamp);
            if (!resolution) return [];

            return [{
                id: [
                    'mw-arena-object-movement-enchantment-direct-damage',
                    source.sourceObjectId,
                    targetObject.id,
                    event.timestamp ?? 0,
                ].join('-'),
                timing: args.timing,
                sourceRef: {
                    kind: 'card',
                    id: sourceAbilityId,
                    ownerId: sourceObject.ownerId,
                    controllerId: sourceObject.ownerId,
                    metadata: {
                        sourceObjectId: source.sourceObjectId,
                        sourceSpellCardId: source.sourceSpellCardId,
                        ...('kind' in targetObject ? { targetObjectId: targetObject.id } : { targetPlayerId: targetObject.id }),
                        movementMode: event.payload.movementMode,
                    },
                },
                controllerId: sourceObject.ownerId,
                class: 'mandatory' as const,
                condition: { satisfied: true },
                resolution: {
                    type: 'events' as const,
                    events: [...resolution.damageEvents, ...resolution.defeatEvents],
                },
                metadata: {
                    mageWarsTimingOpportunity: MAGE_WARS_TIMING_OPPORTUNITY_KINDS.ARENA_OBJECT_MOVEMENT_ENCHANTMENT_DIRECT_DAMAGE,
                    sourceAbilityId,
                    sourceObjectId: source.sourceObjectId,
                    sourceSpellCardId: source.sourceSpellCardId,
                    ...('kind' in targetObject ? { targetObjectId: targetObject.id } : { targetPlayerId: targetObject.id }),
                    amount: source.effect.amount,
                    damageType: source.effect.damageType,
                    movementMode: event.payload.movementMode,
                },
            }];
        });
}

function createRevealWindowOpportunity(
    args: TimingOpportunityDiscoveryArgs<MageWarsCore, MageWarsCommand, MageWarsEvent>,
    event: MageWarsEnchantmentRevealWindowEvent,
): Opportunity<MageWarsRevealWindowChoiceValue> {
    const { objectId, ownerId } = event.payload;
    const object = args.state.core.objects[objectId];
    const cost = resolveMageWarsEnchantmentRevealManaCost(args.state.core, object) ?? 0;
    const { continuation, promptIndex = 0 } = event.payload.context;
    const { rolled } = event.payload.context;
    const step = rolled ? '-rolled' : continuation.kind === 'phase-end' ? '-' + continuation.phase
        : continuation.kind === 'activation' || continuation.kind === 'after-move' ? '-' + continuation.kind
        : ('params' in continuation ? continuation.params.afterDefense
            : continuation.kind === 'spell-ability' && continuation.skipDefense) ? '-after-defense' : '';
    const id = `mw-reveal-window-${objectId}-${event.timestamp ?? 0}-${promptIndex}${step}`;
    const candidates: ChoiceRequestCandidate<MageWarsRevealWindowChoiceValue>[] = [
        {
            id: 'reveal', label: 'interaction.revealWindow.reveal',
            labelKey: rolled ? 'interaction.revealWindow.afterRoll' : 'interaction.revealWindow.reveal',
            labelParams: { cost, name: object.name, ...(rolled ? {
                normal: rolled.roll.normal, critical: rolled.roll.total - rolled.roll.normal,
                effect: rolled.rawEffectDieResult ?? '—',
            } : {}) },
            value: { action: 'reveal', objectId }, displayMode: 'button',
        },
        { id: 'pass', label: event.payload.context.mandatoryPayment ? 'interaction.revealWindow.decline' : 'interaction.revealWindow.pass', labelKey: event.payload.context.mandatoryPayment ? 'interaction.revealWindow.decline' : 'interaction.revealWindow.pass', value: { action: 'pass', objectId }, displayMode: 'button' },
    ];
    return {
        id, timing: args.timing,
        sourceRef: { kind: 'ability', id: MAGE_WARS_INTERACTION_SOURCE_IDS.ENCHANTMENT_REVEAL_WINDOW, ownerId, controllerId: ownerId },
        controllerId: ownerId, class: 'optional', condition: { satisfied: true },
        targetRequest: { kind: 'choose-option', min: 1, max: 1, description: 'interaction.revealWindow.title' },
        resolution: { type: 'choice-request' },
        choice: { requestId: id, playerId: ownerId, kind: 'choose-option', candidates,
            selection: { min: 1, max: 1 }, skipPolicy: 'forbidden',
            resolution: { type: 'interaction-response', interactionId: id },
            ai: { status: 'shared-policy', policyId: 'mage-wars-button-options' },
            metadata: { mageWarsTimingOpportunity: MAGE_WARS_TIMING_OPPORTUNITY_KINDS.ENCHANTMENT_REVEAL_WINDOW } },
        metadata: { mageWarsTimingOpportunity: MAGE_WARS_TIMING_OPPORTUNITY_KINDS.ENCHANTMENT_REVEAL_WINDOW },
    };
}

function createEnchantmentResponseOpportunity(
    args: TimingOpportunityDiscoveryArgs<MageWarsCore, MageWarsCommand, MageWarsEvent>,
    event: MageWarsEnchantmentResponseRequiredEvent,
): Opportunity<MageWarsEnchantmentResponseChoiceValue> {
    const context = event.payload.context;
    const sourceAbilityId = `mw.spell.${context.responseCardId}.response`;
    const responseCardName = args.state.core.objects[context.responseObjectId]?.name?.trim() || '响应结界';
    const candidates = createEnchantmentResponseCandidates(context, args.state.core);

    return {
        id: event.payload.interactionId,
        timing: args.timing,
        sourceRef: {
            kind: 'ability',
            id: MAGE_WARS_INTERACTION_SOURCE_IDS.ENCHANTMENT_RESPONSE_REVEAL,
            ownerId: context.responseOwnerId,
            controllerId: context.responseOwnerId,
            metadata: {
                sourceAbilityId,
                responseId: context.responseId,
                responseObjectId: context.responseObjectId,
                responseCardId: context.responseCardId,
                responseCardName,
            },
        },
        controllerId: context.responseOwnerId,
        class: 'response',
        condition: { satisfied: true },
        targetRequest: {
            kind: 'choose-option',
            min: 1,
            max: 1,
            description: 'interaction.enchantmentResponse.title',
        },
        resolution: { type: 'choice-request' },
        choice: {
            requestId: event.payload.interactionId,
            ownerFrameId: context.responseId,
            playerId: context.responseOwnerId,
            kind: 'choose-option',
            candidates,
            selection: { min: 1, max: 1 },
            skipPolicy: 'forbidden',
            resolution: { type: 'interaction-response', interactionId: event.payload.interactionId },
            ai: { status: 'shared-policy', policyId: 'mage-wars-button-options' },
            metadata: {
                mageWarsTimingOpportunity: MAGE_WARS_TIMING_OPPORTUNITY_KINDS.ENCHANTMENT_RESPONSE,
                responseId: context.responseId,
                responseObjectId: context.responseObjectId,
                responseCardId: context.responseCardId,
            },
        },
        metadata: {
            mageWarsTimingOpportunity: MAGE_WARS_TIMING_OPPORTUNITY_KINDS.ENCHANTMENT_RESPONSE,
            sourceAbilityId,
            responseId: context.responseId,
            responseObjectId: context.responseObjectId,
            responseCardId: context.responseCardId,
            responseOwnerId: context.responseOwnerId,
            responseCardName,
            windowType: event.payload.windowType,
        },
    };
}

function createMagebaneCurseDamageOpportunities(
    args: TimingOpportunityDiscoveryArgs<MageWarsCore, MageWarsCommand, MageWarsEvent>,
    event: MageWarsSpellCastResolvedEvent,
): Opportunity<MageWarsTimingOpportunityChoiceValue>[] {
    const ref = event.payload.caster;
    const caster = ref.kind === 'mage' ? args.state.core.players[ref.playerId] : args.state.core.objects[ref.objectId];
    if (!caster) return [];
    if (ref.kind === 'arena-object' && (!('kind' in caster) || caster.kind !== 'creature'
        || caster.ownerId !== ref.ownerId || !caster.spellcastingSource)) return [];
    const target = ref.kind === 'mage' ? { targetPlayerId: caster.id } : { targetObjectId: caster.id };

    return Object.values(args.state.core.objects).flatMap((object) => {
        const source = resolveMageWarsMagebaneCurseDamageSource(object, caster);
        if (!source) return [];
        const opportunityId = [
            'mw-magebane-curse-damage',
            source.sourceObjectId,
            caster.id,
            event.payload.spellCardId,
            event.timestamp ?? 0,
        ].join('-');

        return [{
            id: opportunityId,
            timing: args.timing,
            sourceRef: {
                kind: 'card',
                id: source.sourceAbilityId,
                ownerId: source.ownerId,
                controllerId: source.ownerId,
                metadata: {
                    sourceObjectId: source.sourceObjectId,
                    sourceSpellCardId: source.sourceSpellCardId,
                    ...target,
                },
            },
            controllerId: source.ownerId,
            class: 'mandatory',
            condition: { satisfied: true },
            resolution: {
                type: 'events',
                events: createDamageCalculation({
                    state: args.state,
                    source: { playerId: source.ownerId, abilityId: source.sourceAbilityId },
                    target: { playerId: caster.id },
                    baseDamage: source.amount,
                    autoCollectTokens: false,
                    autoCollectStatus: false,
                    autoCollectBonusDamage: false,
                    damageScope: 'direct',
                    timestamp: event.timestamp ?? 0,
                }).toEvents() as MageWarsEvent[],
            },
            metadata: {
                mageWarsTimingOpportunity: MAGE_WARS_TIMING_OPPORTUNITY_KINDS.MAGEBANE_CURSE_DAMAGE,
                sourceAbilityId: source.sourceAbilityId,
                sourceObjectId: source.sourceObjectId,
                sourceSpellCardId: source.sourceSpellCardId,
                ...target,
                amount: source.amount,
            },
        } satisfies Opportunity<MageWarsTimingOpportunityChoiceValue>];
    });
}

function createSleepDamageReplacementOpportunity(
    args: TimingOpportunityDiscoveryArgs<MageWarsCore, MageWarsCommand, MageWarsEvent>,
    event: MageWarsDamageDealtEvent,
): Opportunity<MageWarsTimingOpportunityChoiceValue> | null {
    if (args.timing.position !== 'replace') return null;
    const damage = event.payload.actualDamage ?? event.payload.amount;
    if (damage <= 0) return null;

    const targetPlayer = args.state.core.players[event.payload.targetId];
    const targetObject = args.state.core.objects[event.payload.targetId];
    if (!targetPlayer && !targetObject) return null;

    const sleepAmount = targetPlayer
        ? getStatusTokenAmount(targetPlayer, STATUS_TOKEN_IDS.SLEEP)
        : targetObject
            ? getStatusTokenAmount(targetObject, STATUS_TOKEN_IDS.SLEEP)
            : 0;
    if (sleepAmount <= 0) return null;

    const targetRef = targetPlayer
        ? { targetPlayerId: targetPlayer.id }
        : { targetObjectId: targetObject!.id };
    const controllerId = targetPlayer?.id ?? targetObject!.ownerId;
    const sourceAbilityId = 'mw.status.sleep.damage-replacement';
    const opportunityId = [
        'mw-sleep-damage-replacement',
        event.payload.targetId,
        event.timestamp ?? 0,
    ].join('-');

    return {
        id: opportunityId,
        timing: args.timing,
        sourceRef: {
            kind: 'status',
            id: sourceAbilityId,
            ownerId: controllerId,
            controllerId,
            metadata: {
                statusTokenId: STATUS_TOKEN_IDS.SLEEP,
                targetId: event.payload.targetId,
            },
        },
        controllerId,
        class: 'replacement',
        condition: { satisfied: true },
        resolution: {
            type: 'events',
            events: [event, {
                type: MAGE_WARS_EVENTS.STATUS_TOKEN_REMOVED,
                payload: {
                    ...targetRef,
                    statusTokenId: STATUS_TOKEN_IDS.SLEEP,
                    amount: sleepAmount,
                    sourceAbilityId,
                },
                sourceCommandType: event.sourceCommandType,
                timestamp: event.timestamp,
            }, {
                type: MAGE_WARS_EVENTS.STATUS_TOKEN_PLACED,
                payload: {
                    ...targetRef,
                    statusTokenId: STATUS_TOKEN_IDS.DAZE,
                    amount: sleepAmount,
                    sourceAbilityId,
                },
                sourceCommandType: event.sourceCommandType,
                timestamp: event.timestamp,
            }],
        },
        metadata: {
            mageWarsTimingOpportunity: MAGE_WARS_TIMING_OPPORTUNITY_KINDS.SLEEP_DAMAGE_REPLACEMENT,
            sourceAbilityId,
            targetId: event.payload.targetId,
            sleepAmount,
        },
    };
}

function getMageWarsResponseContextFromOpportunity(
    opportunity: Opportunity<MageWarsTimingOpportunityChoiceValue>,
): MageWarsResponseContext | undefined {
    const event = opportunity.timing.event;
    if (!event || event.type !== MAGE_WARS_EVENTS.ENCHANTMENT_RESPONSE_REQUIRED) return undefined;
    return (event as MageWarsEnchantmentResponseRequiredEvent).payload.context;
}

function createEnchantmentResponseCandidates(
    context: MageWarsResponseContext,
    core: MageWarsCore,
): ChoiceRequestCandidate<MageWarsEnchantmentResponseChoiceValue>[] {
    if (isMageWarsTargetSpellTeleportResponseCardId(context.responseCardId)) return createLiveTeleportOptions(context, core);
    if (context.kind === 'spell-redirect') {
        const costs = resolveMageWarsRedirectCosts(core, context);
        const canPay = costs && core.players[context.responseOwnerId].mana >= costs.revealCost + costs.manaDifference;
        const decline: ChoiceRequestCandidate<MageWarsEnchantmentResponseChoiceValue> = {
            id: 'decline-payment', label: 'interaction.enchantmentResponse.options.discardWithoutPaying',
            labelKey: 'interaction.enchantmentResponse.options.discardWithoutPaying',
            value: { action: 'decline-payment', responseId: context.responseId, responseObjectId: context.responseObjectId, responseCardId: context.responseCardId },
            displayMode: 'button',
        };
        if (redirectsEquipment(context.spellCardId) || redirectDestination(context.spellCardId)) {
            const available = core.players[context.responseOwnerId].mana;
            if (!costs || available < costs.revealCost) return [decline];
            const option = (id: string, label: string, equipmentId?: string, destination?: MageWarsCore['arena'][number]['id']): ChoiceRequestCandidate<MageWarsEnchantmentResponseChoiceValue> => ({
                id, label, displayMode: 'button', value: {
                    action: 'redirect', responseId: context.responseId, responseCardId: context.responseCardId,
                    responseObjectId: context.responseObjectId, equipmentId, destination, cancel: !equipmentId && !destination,
                },
            });
            const choices = redirectDestination(context.spellCardId) ? core.arena.flatMap(zone => {
                const price = resolveMageWarsRedirectCosts(core, context, undefined, zone.id);
                if (!price || price.revealCost + price.manaDifference > available) return [];
                return [option(`redirect:${zone.id}`, `逆转至 ${zone.id.toUpperCase()}（${price.revealCost + price.manaDifference} 法力）`, undefined, zone.id)];
            }) : Object.values(core.objects).flatMap(item => {
                if (item.kind !== 'equipment') return [];
                const price = resolveMageWarsRedirectCosts(core, context, item.id);
                if (!price || price.revealCost + price.manaDifference > available) return [];
                return [option(`redirect:${item.id}`, `逆转至${item.name}（${price.revealCost + price.manaDifference} 法力）`, item.id)];
            });
            return [...choices, option('redirect:cancel', `支付 ${costs.revealCost} 法力取消法术`), decline];
        }
        return canPay ? [createLiveRedirectOption(context), decline] : [decline];
    }
    const responseObject = core.objects[context.responseObjectId];
    const revealCost = (isMageWarsPayableSpellCounterResponseCardId(context.responseCardId) || context.kind === 'attack-reversal') && responseObject
        ? resolveMageWarsEnchantmentRevealManaCost(core, responseObject)
        : undefined;
    const revealLabel = 'interaction.enchantmentResponse.options.reveal';
    const payLabel = 'interaction.enchantmentResponse.options.payAndReveal';
    const discardLabel = 'interaction.enchantmentResponse.options.discardWithoutPaying';
    const option = (
        action: 'reveal' | 'decline-payment',
        label: string,
        amount?: number,
    ): ChoiceRequestCandidate<MageWarsEnchantmentResponseChoiceValue> => ({
        id: action,
        label,
        labelKey: label,
        ...(amount === undefined ? {} : { labelParams: { amount } }),
        ...(amount === undefined ? {} : { aiHints: [{ priorityHint: 10 }] }),
        value: {
            action,
            responseId: context.responseId,
            responseObjectId: context.responseObjectId,
            responseCardId: context.responseCardId,
        },
        displayMode: 'button',
    });
    if (revealCost === undefined) return [option('reveal', revealLabel)];
    if (core.players[context.responseOwnerId].mana < revealCost) return [option('reveal', discardLabel)];
    return [option('reveal', payLabel, revealCost), option('decline-payment', discardLabel)];
}

function createLiveRedirectOption(
    context: MageWarsResponseContext,
): ChoiceRequestCandidate<MageWarsEnchantmentResponseChoiceValue> {
    return {
        id: 'redirect',
        label: 'interaction.enchantmentResponse.options.redirect',
        labelKey: 'interaction.enchantmentResponse.options.redirect',
        value: {
            action: 'redirect',
            responseId: context.responseId,
            responseObjectId: context.responseObjectId,
            responseCardId: context.responseCardId,
        },
        displayMode: 'button',
    };
}

function createLiveTeleportOptions(
    context: MageWarsResponseContext,
    state: MageWarsCore,
): ChoiceRequestCandidate<MageWarsEnchantmentResponseChoiceValue>[] {
    return state.arena.map((zone) => ({
        id: `teleport:${zone.id}`,
        label: 'interaction.enchantmentResponse.options.teleport',
        labelKey: 'interaction.enchantmentResponse.options.teleport',
        value: {
            action: 'teleport' as const,
            responseId: context.responseId,
            responseObjectId: context.responseObjectId,
            responseCardId: context.responseCardId,
            targetZoneId: zone.id,
        },
        displayMode: 'button' as const,
    }));
}

export function discoverMageWarsTimingOpportunities(
    args: TimingOpportunityDiscoveryArgs<MageWarsCore, MageWarsCommand, MageWarsEvent>,
): TimingOpportunityDiscoveryResult<MageWarsTimingOpportunityChoiceValue> {
    const event = args.timing.event;
    if (!event) return { opportunities: [] };
    if (event.type === MAGE_WARS_EVENTS.ENCHANTMENT_REVEAL_WINDOW) {
        if (args.timing.position === 'replace' || args.timing.position === 'prevent') return { opportunities: [] };
        return { opportunities: [createRevealWindowOpportunity(args, event)] };
    }

    if (isCounterstrikeAvailableEvent(event)) {
        return { opportunities: [createCounterstrikeOpportunity(args, event)] };
    }
    if (isBattleFuryAvailableEvent(event)) {
        const opportunity = createBattleFuryOpportunity(args, event);
        return { opportunities: opportunity ? [opportunity] : [] };
    }
    if (isFearHelmetAvailableEvent(event)) {
        const opportunity = createFearHelmetOpportunity(args, event);
        return { opportunities: opportunity ? [opportunity] : [] };
    }
    if (isDefenseAvailableEvent(event)) {
        return { opportunities: [createDefenseOpportunity(args, event)] };
    }
    if (isArenaObjectAttackManaCostAvailableEvent(event)) {
        if (args.timing.position === 'replace' || args.timing.position === 'prevent') {
            return { opportunities: [] };
        }
        const opportunity = createArenaObjectAttackManaCostOpportunity(args, event);
        return { opportunities: opportunity ? [opportunity] : [] };
    }
    if (isArenaObjectAttackManaDrainAvailableEvent(event)) {
        if (args.timing.position === 'replace' || args.timing.position === 'prevent') {
            return { opportunities: [] };
        }
        const opportunity = createArenaObjectAttackManaDrainOpportunity(args, event);
        return { opportunities: opportunity ? [opportunity] : [] };
    }
    if (isArenaObjectAttackStatusEffectAvailableEvent(event)) {
        if (args.timing.position === 'replace' || args.timing.position === 'prevent') {
            return { opportunities: [] };
        }
        const opportunity = createAttackStatusEffectOpportunity(
            args,
            event,
            MAGE_WARS_TIMING_OPPORTUNITY_KINDS.ARENA_OBJECT_ATTACK_STATUS_EFFECT,
            'mw-attack-status-effect',
        );
        return { opportunities: opportunity ? [opportunity] : [] };
    }
    if (isSpellAttackStatusEffectAvailableEvent(event)) {
        if (args.timing.position === 'replace' || args.timing.position === 'prevent') {
            return { opportunities: [] };
        }
        const opportunity = createAttackStatusEffectOpportunity(
            args,
            event,
            MAGE_WARS_TIMING_OPPORTUNITY_KINDS.SPELL_ATTACK_STATUS_EFFECT,
            'mw-spell-attack-status-effect',
        );
        return { opportunities: opportunity ? [opportunity] : [] };
    }
    if (isSpellAttackPushAvailableEvent(event)) {
        if (args.timing.position === 'replace' || args.timing.position === 'prevent') {
            return { opportunities: [] };
        }
        const opportunity = createSpellAttackPushOpportunity(args, event);
        return { opportunities: opportunity ? [opportunity] : [] };
    }
    if (isArenaObjectAttackDefeatAvailableEvent(event)) {
        if (args.timing.position === 'replace' || args.timing.position === 'prevent') {
            return { opportunities: [] };
        }
        const opportunity = createArenaObjectAttackDefeatOpportunity(args, event);
        return { opportunities: opportunity ? [opportunity] : [] };
    }
    if (isSpellAttackDefeatAvailableEvent(event)) {
        if (args.timing.position === 'replace' || args.timing.position === 'prevent') {
            return { opportunities: [] };
        }
        const opportunity = createSpellAttackDefeatOpportunity(args, event);
        return { opportunities: opportunity ? [opportunity] : [] };
    }
    if (isBasicAttackDefeatAvailableEvent(event)) {
        if (args.timing.position === 'replace' || args.timing.position === 'prevent') {
            return { opportunities: [] };
        }
        const opportunity = createBasicAttackDefeatOpportunity(args, event);
        return { opportunities: opportunity ? [opportunity] : [] };
    }
    if (isSpellDirectDamageHealingAvailableEvent(event)) {
        if (args.timing.position === 'replace' || args.timing.position === 'prevent') {
            return { opportunities: [] };
        }
        const opportunity = createSpellDirectDamageHealingOpportunity(args, event);
        return { opportunities: opportunity ? [opportunity] : [] };
    }
    if (isSpellDirectDamageDefeatAvailableEvent(event)) {
        if (args.timing.position === 'replace' || args.timing.position === 'prevent') {
            return { opportunities: [] };
        }
        const opportunity = createSpellDirectDamageDefeatOpportunity(args, event);
        return { opportunities: opportunity ? [opportunity] : [] };
    }
    if (isSpellObjectDestructionAvailableEvent(event)) {
        if (args.timing.position === 'replace' || args.timing.position === 'prevent') {
            return { opportunities: [] };
        }
        const opportunity = createSpellObjectDestructionOpportunity(args, event);
        return { opportunities: opportunity ? [opportunity] : [] };
    }
    if (isArenaObjectAttackVampiricHealingAvailableEvent(event)) {
        if (args.timing.position === 'replace' || args.timing.position === 'prevent') {
            return { opportunities: [] };
        }
        const opportunity = createArenaObjectAttackVampiricHealingOpportunity(args, event);
        return { opportunities: opportunity ? [opportunity] : [] };
    }
    if (isArenaObjectAttackGuardRemovalAvailableEvent(event)) {
        if (args.timing.position === 'replace' || args.timing.position === 'prevent') {
            return { opportunities: [] };
        }
        const opportunity = createArenaObjectAttackGuardRemovalOpportunity(args, event);
        return { opportunities: opportunity ? [opportunity] : [] };
    }
    if (isArenaObjectAttackTemporaryTraitsClearAvailableEvent(event)) {
        if (args.timing.position === 'replace' || args.timing.position === 'prevent') {
            return { opportunities: [] };
        }
        const opportunity = createArenaObjectTemporaryTraitsClearOpportunity(
            args,
            event,
            MAGE_WARS_TIMING_OPPORTUNITY_KINDS.ARENA_OBJECT_ATTACK_TEMPORARY_TRAITS_CLEAR,
            'mw-attack-temporary-traits-clear',
        );
        return { opportunities: opportunity ? [opportunity] : [] };
    }
    if (isArenaObjectTemporaryTraitsClearAvailableEvent(event)) {
        if (args.timing.position === 'replace' || args.timing.position === 'prevent') {
            return { opportunities: [] };
        }
        const opportunity = createArenaObjectTemporaryTraitsClearOpportunity(
            args,
            event,
            MAGE_WARS_TIMING_OPPORTUNITY_KINDS.ARENA_OBJECT_TEMPORARY_TRAITS_CLEAR,
            'mw-temporary-traits-clear',
        );
        return { opportunities: opportunity ? [opportunity] : [] };
    }
    if (isArenaObjectSourceConsumeAvailableEvent(event)) {
        if (args.timing.position === 'replace' || args.timing.position === 'prevent') {
            return { opportunities: [] };
        }
        const opportunity = createArenaObjectSourceConsumeOpportunity(args, event);
        return { opportunities: opportunity ? [opportunity] : [] };
    }
    if (isStatusTokenRemovalAvailableEvent(event)) {
        if (args.timing.position === 'replace' || args.timing.position === 'prevent') {
            return { opportunities: [] };
        }
        const opportunity = createStatusTokenRemovalOpportunity(args, event);
        return { opportunities: opportunity ? [opportunity] : [] };
    }
    if (isWallPassageDamageAvailableEvent(event)) {
        if (args.timing.position === 'replace' || args.timing.position === 'prevent') {
            return { opportunities: [] };
        }
        const opportunity = createWallPassageDamageOpportunity(args, event);
        return { opportunities: opportunity ? [opportunity] : [] };
    }
    if (isDamageBarrierAvailableEvent(event)) {
        const opportunity = createDamageBarrierOpportunity(args, event);
        return { opportunities: opportunity ? [opportunity] : [] };
    }
    if (isUpkeepCostAvailableEvent(event)) {
        const opportunity = createUpkeepCostOpportunity(args, event);
        return { opportunities: opportunity ? [opportunity] : [] };
    }
    if (isUpkeepEquipmentDirectDamageAvailableEvent(event)) {
        const opportunity = createUpkeepEquipmentDirectDamageOpportunity(args, event);
        return { opportunities: opportunity ? [opportunity] : [] };
    }
    if (isUpkeepHealTransferAvailableEvent(event)) {
        const opportunity = createUpkeepHealTransferOpportunity(args, event);
        return { opportunities: opportunity ? [opportunity] : [] };
    }
    if (isUpkeepHealTransferDamageAvailableEvent(event)) {
        const opportunity = createUpkeepHealTransferDamageOpportunity(args, event);
        return { opportunities: opportunity ? [opportunity] : [] };
    }
    if (isUpkeepRotDamageAvailableEvent(event)) {
        const opportunity = createUpkeepRotDamageOpportunity(args, event);
        return { opportunities: opportunity ? [opportunity] : [] };
    }
    if (isUpkeepBurnRollAvailableEvent(event)) {
        const opportunity = createUpkeepBurnRollOpportunity(args, event);
        return { opportunities: opportunity ? [opportunity] : [] };
    }
    if (isUpkeepEnchantmentDirectDamageAvailableEvent(event)) {
        const opportunity = createUpkeepEnchantmentDirectDamageOpportunity(args, event);
        return { opportunities: opportunity ? [opportunity] : [] };
    }
    if (isUpkeepAreaConjurationDirectDamageAvailableEvent(event)) {
        const opportunity = createUpkeepEnchantmentDirectDamageOpportunity(args, event);
        return { opportunities: opportunity ? [opportunity] : [] };
    }
    if (isEnchantmentResponseRequiredEvent(event)) {
        return { opportunities: [createEnchantmentResponseOpportunity(args, event)] };
    }
    if (isSpellCastResolvedEvent(event)) {
        return { opportunities: createMagebaneCurseDamageOpportunities(args, event) };
    }
    if (event.type === MAGE_WARS_EVENTS.TRAP_SELECTED) {
        if (args.timing.position==='replace' || args.timing.position==='prevent') return { opportunities:[] };
        const {entry,selected} = event.payload;
        const source=args.state.core.objects[selected];
        if (!source) return { opportunities:[] };
        const trigger = { timestamp:event.timestamp, sourceCommandType:event.sourceCommandType, payload:entry };
        const target = entrant(args.state.core,trigger);
        if (!target || ('kind' in target ? target.zoneId : target.mageZoneId)!==entry.toZoneId
            || ('mageZoneId' in target && target.defeated)) {
            return { opportunities:[{
                id:'mw-trap-expired-'+selected, timing:args.timing,
                sourceRef:{kind:'card',id:selected,ownerId:source.ownerId,controllerId:source.ownerId},
                controllerId:source.ownerId,class:'mandatory',condition:{satisfied:true},
                resolution:{type:'events',events:[{type:MAGE_WARS_EVENTS.ARENA_OBJECT_DEFEATED,
                    payload:{objectId:selected,ownerId:source.ownerId,sourceAbilityId:'mw.trap.expired',spellCardId:source.sourceSpellCardId},
                    timestamp:event.timestamp,sourceCommandType:event.sourceCommandType}]}
            }] };
        }
        return {opportunities:[...createTeleportTrapOpportunities(args,trigger,selected),
            ...createInfernoTrapOpportunities(args,trigger,selected)]};
    }
    const entry = zoneEntry(event);
    if (entry) {
        if (args.timing.position === 'replace' || args.timing.position === 'prevent') {
            return { opportunities: [] };
        }
        return {
            opportunities: [
                ...createArenaObjectMovementEnchantmentDirectDamageOpportunities(args, entry),
                ...(triggeredTraps(args.state.core,entry).length>1 ? [] : [
                    ...createTeleportTrapOpportunities(args, entry), ...createInfernoTrapOpportunities(args, entry),
                ]),
            ],
        };
    }
    if (isDamageDealtEvent(event)) {
        const opportunity = createSleepDamageReplacementOpportunity(args, event);
        return { opportunities: opportunity ? [opportunity] : [] };
    }

    return { opportunities: [] };
}

export function createMageWarsTimingOpportunitySystemConfig():
TimingOpportunitySystemConfig<MageWarsTimingOpportunityChoiceValue, MageWarsCore> {
    return {
        choiceRequestOptions: (opportunity): CreateSimpleChoiceFromChoiceRequestOptions<MageWarsTimingOpportunityChoiceValue> | null | undefined => {
            const kind = opportunity.metadata?.mageWarsTimingOpportunity;
            if (kind === MAGE_WARS_TIMING_OPPORTUNITY_KINDS.ARENA_OBJECT_ATTACK_MANA_COST) {
                return { title: 'interaction.mentalCalm.title', titleKey: 'interaction.mentalCalm.title', targetType: 'button', autoResolveIfSingle: false };
            }
            if (kind === MAGE_WARS_TIMING_OPPORTUNITY_KINDS.ENCHANTMENT_REVEAL_WINDOW) {
                return { title: 'interaction.revealWindow.title', titleKey: 'interaction.revealWindow.title', targetType: 'button', autoResolveIfSingle: false };
            }
            if (kind === MAGE_WARS_TIMING_OPPORTUNITY_KINDS.BATTLE_FURY) {
                return {
                    title: 'interaction.battleFury.title',
                    titleKey: 'interaction.battleFury.title',
                    titleParams: buildMageWarsChoiceTitleParams(opportunity.metadata, ['attackerObjectId']),
                    targetType: 'button',
                    autoResolveIfSingle: false,
                };
            }
            if (kind === MAGE_WARS_TIMING_OPPORTUNITY_KINDS.FEAR_HELMET) {
                return {
                    title: 'interaction.fearHelmet.title',
                    titleKey: 'interaction.fearHelmet.title',
                    titleParams: buildMageWarsChoiceTitleParams(opportunity.metadata, ['attackerObjectId', 'targetPlayerId']),
                    targetType: 'button',
                    autoResolveIfSingle: false,
                };
            }
            if (kind === MAGE_WARS_TIMING_OPPORTUNITY_KINDS.COUNTERSTRIKE) {
                return {
                    title: 'interaction.counterstrike.title',
                    titleKey: 'interaction.counterstrike.title',
                    titleParams: buildMageWarsChoiceTitleParams(opportunity.metadata, ['attackerObjectId', 'defenderObjectId']),
                    targetType: 'button',
                    autoResolveIfSingle: false,
                };
            }
            if (kind === MAGE_WARS_TIMING_OPPORTUNITY_KINDS.BATTLE_FURY) {
                return {
                    title: 'interaction.battleFury.title',
                    titleKey: 'interaction.battleFury.title',
                    titleParams: buildMageWarsChoiceTitleParams(opportunity.metadata, ['attackerObjectId']),
                    targetType: 'button',
                    autoResolveIfSingle: false,
                };
            }
            if (kind === MAGE_WARS_TIMING_OPPORTUNITY_KINDS.DEFENSE) {
                return {
                    title: 'interaction.defense.title',
                    titleKey: 'interaction.defense.title',
                    titleParams: buildMageWarsChoiceTitleParams(opportunity.metadata, [
                        'attackerObjectId',
                        'defenderObjectId',
                        'attackerId',
                        'defenderId',
                    ]),
                    targetType: 'button',
                    autoResolveIfSingle: false,
                };
            }
            if (kind === MAGE_WARS_TIMING_OPPORTUNITY_KINDS.ENCHANTMENT_RESPONSE) {
                const context = getMageWarsResponseContextFromOpportunity(opportunity);
                if (!context) return null;
                return {
                    title: 'interaction.enchantmentResponse.title',
                    titleKey: 'interaction.enchantmentResponse.title',
                    titleParams: {
                        responseCardName: typeof opportunity.metadata?.responseCardName === 'string'
                            ? opportunity.metadata.responseCardName
                            : '响应结界',
                        responseCardId: context.responseCardId,
                        ...('spellCardId' in context && getMageWarsSpellCardFromConfig(context.spellCardId)?.spellType !== '结界' ? { spellCardId: context.spellCardId } : {}),
                        ...(context.kind === 'attack-reversal' ? {
                            ...(context.attackerObjectId ? { attackerObjectId: context.attackerObjectId } : {}),
                            ...(context.attackerPlayerId ? { attackerPlayerId: context.attackerPlayerId } : {}),
                            incomingAttackProfileId: context.attackProfileId,
                        } : {}),
                    },
                    targetType: 'button',
                    autoResolveIfSingle: false,
                    responseValidationMode: 'live',
                    optionsGenerator: <TCore>(state: { core: TCore; sys: unknown }) => {
                        const options = createEnchantmentResponseCandidates(context, state.core as unknown as MageWarsCore);
                        const frame = getActiveResolutionFrame(
                            state as unknown as MatchState<MageWarsCore>,
                        );
                        const activeContext = readMageWarsResponseContext(frame);
                        const isCurrentResponse = frame?.id === context.responseId
                            && activeContext?.responseId === context.responseId
                            && activeContext.responseObjectId === context.responseObjectId
                            && activeContext.responseCardId === context.responseCardId;

                        return options.map((option) => isCurrentResponse
                            ? option
                            : {
                                ...option,
                                disabled: true,
                                disabledReason: '响应窗口已过期或响应来源已变化',
                            });
                    },
                };
            }
            if (kind === MAGE_WARS_TIMING_OPPORTUNITY_KINDS.UPKEEP_COST) {
                return {
                    title: 'interaction.upkeep.title',
                    titleKey: 'interaction.upkeep.title',
                    titleParams: buildMageWarsChoiceTitleParams(opportunity.metadata, ['targetName', 'amount']),
                    targetType: 'button',
                    autoResolveIfSingle: true,
                };
            }
            if (kind === MAGE_WARS_TIMING_OPPORTUNITY_KINDS.UPKEEP_EQUIPMENT_DIRECT_DAMAGE) {
                return {
                    title: 'interaction.upkeepEquipmentDirectDamage.title',
                    titleKey: 'interaction.upkeepEquipmentDirectDamage.title',
                    titleParams: buildMageWarsChoiceTitleParams(opportunity.metadata, ['targetObjectId', 'amount']),
                    targetType: 'button',
                    autoResolveIfSingle: true,
                };
            }
            if (kind === MAGE_WARS_TIMING_OPPORTUNITY_KINDS.UPKEEP_HEAL_TRANSFER) {
                return {
                    title: 'interaction.upkeepHealTransfer.title',
                    titleKey: 'interaction.upkeepHealTransfer.title',
                    titleParams: buildMageWarsChoiceTitleParams(opportunity.metadata, [
                        'targetObjectId',
                        'maxHealing',
                        'availableHealing',
                    ]),
                    targetType: 'button',
                    autoResolveIfSingle: false,
                };
            }
            if (kind === MAGE_WARS_TIMING_OPPORTUNITY_KINDS.INFERNO_TRAP) {
                return { title: 'interaction.infernoTrap.title', titleKey: 'interaction.infernoTrap.title', targetType: 'button', autoResolveIfSingle: false };
            }
            if (kind === MAGE_WARS_TIMING_OPPORTUNITY_KINDS.TELEPORT_TRAP) {
                return {
                    title: 'interaction.teleportTrap.title',
                    titleKey: 'interaction.teleportTrap.title',
                    titleParams: buildMageWarsChoiceTitleParams(opportunity.metadata, ['sourceObjectId', 'targetObjectId']),
                    targetType: 'button',
                    autoResolveIfSingle: false,
                };
            }
            return null;
        },
        queueChoiceInteraction: ({ state, opportunity, interaction }) => {
            const revealWindow = opportunity.timing.event?.type === MAGE_WARS_EVENTS.ENCHANTMENT_REVEAL_WINDOW
                ? (opportunity.timing.event as MageWarsEnchantmentRevealWindowEvent).payload : undefined;
            if (revealWindow) {
                const frameState = upsertActiveResolutionFrame(state, {
                    id: opportunity.id, kind: 'mage-wars.enchantment-reveal-window', ownerGame: 'mage-wars',
                    ownerSystem: 'mage-wars-interactions', ownerToken: opportunity.id,
                    ordering: 'explicit', status: 'running', phaseGate: 'block-advance-when-blocked',
                    metadata: { revealWindow },
                });
                return queueInteraction(frameState, interaction);
            }
            const context = getMageWarsResponseContextFromOpportunity(opportunity);
            const frameState = context
                ? upsertActiveResolutionFrame(state, createMageWarsResponseFrame(context))
                : state;
            return queueInteraction(frameState, interaction);
        },
        choiceRequestEvents: ({ opportunity, choiceRequest }) => {
            const context = getMageWarsResponseContextFromOpportunity(opportunity);
            if (!context) return undefined;

            const windowType = opportunity.metadata?.windowType === 'attack-evasion'
                ? 'attack-evasion'
                : opportunity.metadata?.windowType === 'spell-redirect'
                    ? 'spell-redirect'
                    : 'spell-counter';
            const sourceCommandType = opportunity.timing.command?.type ?? context.sourceCommandType;
            const timestamp = opportunity.timing.timestamp ?? 0;
            return [{
                type: RESPONSE_WINDOW_EVENTS.OPENED,
                payload: {
                    windowId: context.responseId,
                    responderQueue: [context.responseOwnerId],
                    windowType,
                    sourceId: context.responseId,
                    resolutionFrameId: context.responseId,
                    requiredInteractionId: choiceRequest.requestId,
                },
                sourceCommandType,
                timestamp,
            }, {
                type: MAGE_WARS_EVENTS.RESPONSE_INTERACTION_REQUESTED,
                payload: {
                    interaction: {
                        id: choiceRequest.requestId,
                        playerId: context.responseOwnerId,
                    },
                },
                sourceCommandType,
                timestamp,
            }];
        },
    };
}
