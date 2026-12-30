import type { GameEvent, PlayerId } from '../../../engine/types';
import type { ArenaZoneId, MageWarsMageAbilityId, MageWarsObjectAbilityId, MageWarsWallEdgeId, StatusTokenId } from './ids';
import type { MageWarsArenaObjectState, MageWarsPhase, MageWarsSpellCasterRef, MageWarsWallState } from './core-types';
import type { MageWarsResponseContext } from './responseResolution';
import type { MageWarsCastSpellCommand } from './commands';
import type { MageWarsRevealWindowContext } from './enchantmentRevealWindow';
import type {
    MageWarsDamageType,
    MageWarsSpellCounterResponseCardId,
    MageWarsTargetSpellRedirectResponseCardId,
} from './spellRules';
import type { MageWarsTemporaryTraitGrantId, MageWarsTemporaryTraitId } from './temporaryTraits';

export const MAGE_WARS_EVENTS = {
    FOUNDATION_READY: 'MW_FOUNDATION_READY',
    SPELLS_PLANNED: 'MW_SPELLS_PLANNED',
    OBJECT_SPELL_PLANNED: 'MW_OBJECT_SPELL_PLANNED',
    OBJECT_MANA_CHANNELED: 'MW_OBJECT_MANA_CHANNELED',
    OBJECT_SPELL_RETURNED: 'MW_OBJECT_SPELL_RETURNED',
    MANA_CHANNELED: 'MW_MANA_CHANNELED',
    MANA_SPENT: 'MW_MANA_SPENT',
    ENCHANTMENT_REVEAL_WINDOW: 'MW_ENCHANTMENT_REVEAL_WINDOW',
    COUNTER_ORDER: 'MW_COUNTER_ORDER',
    TRAP_ORDER: 'MW_TRAP_ORDER',
    TRAP_SELECTED: 'MW_TRAP_SELECTED',
    UPKEEP_REMAINING: 'MW_UPKEEP_REMAINING',
    UPKEEP_COST_AVAILABLE: 'MW_UPKEEP_COST_AVAILABLE',
    UPKEEP_HEAL_TRANSFER_AVAILABLE: 'MW_UPKEEP_HEAL_TRANSFER_AVAILABLE',
    UPKEEP_HEAL_TRANSFER_DAMAGE_AVAILABLE: 'MW_UPKEEP_HEAL_TRANSFER_DAMAGE_AVAILABLE',
    UPKEEP_ROT_DAMAGE_AVAILABLE: 'MW_UPKEEP_ROT_DAMAGE_AVAILABLE',
    UPKEEP_BURN_ROLL_AVAILABLE: 'MW_UPKEEP_BURN_ROLL_AVAILABLE',
    UPKEEP_ENCHANTMENT_DIRECT_DAMAGE_AVAILABLE: 'MW_UPKEEP_ENCHANTMENT_DIRECT_DAMAGE_AVAILABLE',
    UPKEEP_AREA_CONJURATION_DIRECT_DAMAGE_AVAILABLE: 'MW_UPKEEP_AREA_CONJURATION_DIRECT_DAMAGE_AVAILABLE',
    UPKEEP_EQUIPMENT_DIRECT_DAMAGE_AVAILABLE: 'MW_UPKEEP_EQUIPMENT_DIRECT_DAMAGE_AVAILABLE',
    MANA_DRAINED: 'MW_MANA_DRAINED',
    MANA_TRANSFERRED: 'MW_MANA_TRANSFERRED',
    STRIKE_PROGRESS: 'MW_STRIKE_PROGRESS',
    SWEEP_AVAILABLE: 'MW_SWEEP_AVAILABLE',
    SWEEP_RETARGETED: 'MW_SWEEP_RETARGETED',
    SHIELD_SPENT: 'MW_SHIELD_SPENT',
    TAUNTED: 'MW_TAUNTED',
    MAGE_GIFT_AVAILABLE: 'MW_MAGE_GIFT_AVAILABLE',
    MAGE_GIFT_CHOSEN: 'MW_MAGE_GIFT_CHOSEN',
    ATTACK_MARKER_GAINED: 'MW_ATTACK_MARKER_GAINED',
    AREA_CONJURATION_MANA_GAINED: 'MW_AREA_CONJURATION_MANA_GAINED',
    ARENA_OBJECT_ATTACK_MANA_DRAIN_AVAILABLE: 'MW_ARENA_OBJECT_ATTACK_MANA_DRAIN_AVAILABLE',
    ARENA_OBJECT_ATTACK_STATUS_EFFECT_AVAILABLE: 'MW_ARENA_OBJECT_ATTACK_STATUS_EFFECT_AVAILABLE',
    SPELL_ATTACK_STATUS_EFFECT_AVAILABLE: 'MW_SPELL_ATTACK_STATUS_EFFECT_AVAILABLE',
    SPELL_ATTACK_PUSH_AVAILABLE: 'MW_SPELL_ATTACK_PUSH_AVAILABLE',
    ARENA_OBJECT_ATTACK_DEFEAT_AVAILABLE: 'MW_ARENA_OBJECT_ATTACK_DEFEAT_AVAILABLE',
    SPELL_ATTACK_DEFEAT_AVAILABLE: 'MW_SPELL_ATTACK_DEFEAT_AVAILABLE',
    MAGE_BASIC_ATTACK_DEFEAT_AVAILABLE: 'MW_MAGE_BASIC_ATTACK_DEFEAT_AVAILABLE',
    SPELL_DIRECT_DAMAGE_HEALING_AVAILABLE: 'MW_SPELL_DIRECT_DAMAGE_HEALING_AVAILABLE',
    SPELL_DIRECT_DAMAGE_DEFEAT_AVAILABLE: 'MW_SPELL_DIRECT_DAMAGE_DEFEAT_AVAILABLE',
    SPELL_OBJECT_DESTRUCTION_AVAILABLE: 'MW_SPELL_OBJECT_DESTRUCTION_AVAILABLE',
    ARENA_OBJECT_ATTACK_VAMPIRIC_HEALING_AVAILABLE: 'MW_ARENA_OBJECT_ATTACK_VAMPIRIC_HEALING_AVAILABLE',
    ARENA_OBJECT_ATTACK_TEMPORARY_TRAITS_CLEAR_AVAILABLE: 'MW_ARENA_OBJECT_ATTACK_TEMPORARY_TRAITS_CLEAR_AVAILABLE',
    ARENA_OBJECT_TEMPORARY_TRAITS_CLEAR_AVAILABLE: 'MW_ARENA_OBJECT_TEMPORARY_TRAITS_CLEAR_AVAILABLE',
    ARENA_OBJECT_SOURCE_CONSUME_AVAILABLE: 'MW_ARENA_OBJECT_SOURCE_CONSUME_AVAILABLE',
    STATUS_TOKEN_REMOVAL_AVAILABLE: 'MW_STATUS_TOKEN_REMOVAL_AVAILABLE',
    SPELL_CAST_STARTED: 'MW_SPELL_CAST_STARTED',
    SPELL_CAST_RESOLVED: 'MW_SPELL_CAST_RESOLVED',
    SPELL_COST_REDUCTION_USED: 'MW_SPELL_COST_REDUCTION_USED',
    SPELL_DISCARDED: 'MW_SPELL_DISCARDED',
    WALL_SUMMONED: 'MW_WALL_SUMMONED',
    WALL_PASSAGE_DAMAGE_AVAILABLE: 'MW_WALL_PASSAGE_DAMAGE_AVAILABLE',
    WALL_PASSAGE_DAMAGE_TRIGGERED: 'MW_WALL_PASSAGE_DAMAGE_TRIGGERED',
    MAGE_ABILITY_RESOLVED: 'MW_MAGE_ABILITY_RESOLVED',
    ARENA_OBJECT_ABILITY_RESOLVED: 'MW_ARENA_OBJECT_ABILITY_RESOLVED',
    ARENA_OBJECT_TEMPORARY_TRAITS_GAINED: 'MW_ARENA_OBJECT_TEMPORARY_TRAITS_GAINED',
    ARENA_OBJECT_TEMPORARY_TRAITS_CLEARED: 'MW_ARENA_OBJECT_TEMPORARY_TRAITS_CLEARED',
    ARENA_OBJECT_SUMMONED: 'MW_ARENA_OBJECT_SUMMONED',
    DEFEATED_CREATURE_CARD_CONSUMED: 'MW_DEFEATED_CREATURE_CARD_CONSUMED',
    ARENA_OBJECT_ROUSED: 'MW_ARENA_OBJECT_ROUSED',
    ARENA_OBJECT_RESTRAINED: 'MW_ARENA_OBJECT_RESTRAINED',
    CHAIN_JUMP_AVAILABLE: 'MW_CHAIN_JUMP_AVAILABLE',
    SPELL_ATTACK_ROLLED: 'MW_SPELL_ATTACK_ROLLED',
    SPELL_DIRECT_DAMAGE_ROLLED: 'MW_SPELL_DIRECT_DAMAGE_ROLLED',
    SPELL_HEALING_ROLLED: 'MW_SPELL_HEALING_ROLLED',
    ARENA_OBJECT_REGENERATED: 'MW_ARENA_OBJECT_REGENERATED',
    MAGE_REGENERATED: 'MW_MAGE_REGENERATED',
    SPELL_PUSH_RESOLVED: 'MW_SPELL_PUSH_RESOLVED',
    SPELL_TELEPORT_RESOLVED: 'MW_SPELL_TELEPORT_RESOLVED',
    ENCHANTMENT_STOLEN: 'MW_ENCHANTMENT_STOLEN',
    ENCHANTMENT_REATTACHED: 'MW_ENCHANTMENT_REATTACHED',
    STATUS_TOKEN_PLACED: 'MW_STATUS_TOKEN_PLACED',
    STATUS_TOKEN_REMOVED: 'MW_STATUS_TOKEN_REMOVED',
    ARENA_OBJECT_DEFEATED: 'MW_ARENA_OBJECT_DEFEATED',
    MOVE_COMPLETED: 'MW_MOVE_COMPLETED',
    MAGE_MOVED: 'MW_MAGE_MOVED',
    CREATURE_ACTION_STARTED: 'MW_CREATURE_ACTION_STARTED',
    CREATURE_ACTION_ENDED: 'MW_CREATURE_ACTION_ENDED',
    CREATURE_NO_ACTION: 'MW_CREATURE_NO_ACTION',
    ARENA_OBJECT_MOVED: 'MW_ARENA_OBJECT_MOVED',
    GUARD_GAINED: 'MW_GUARD_GAINED',
    GUARD_REMOVED: 'MW_GUARD_REMOVED',
    ARENA_OBJECT_ATTACK_GUARD_REMOVAL_AVAILABLE: 'MW_ARENA_OBJECT_ATTACK_GUARD_REMOVAL_AVAILABLE',
    FEAR_HELMET_TRIGGERED: 'MW_FEAR_HELMET_TRIGGERED',
    FEAR_HELMET_AVAILABLE: 'MW_FEAR_HELMET_AVAILABLE',
    COUNTERSTRIKE_AVAILABLE: 'MW_COUNTERSTRIKE_AVAILABLE',
    DEFENSE_AVAILABLE: 'MW_DEFENSE_AVAILABLE',
    ATTACK_DECLARED: 'MW_ATTACK_DECLARED',
    ARENA_OBJECT_ATTACK_MANA_COST_AVAILABLE: 'MW_ARENA_OBJECT_ATTACK_MANA_COST_AVAILABLE',
    MENTAL_CALM_TRIGGERED: 'MW_MENTAL_CALM_TRIGGERED',
    MELEE_ATTACK_MANA_TAX_TRIGGERED: 'MW_MELEE_ATTACK_MANA_TAX_TRIGGERED',
    ARENA_OBJECT_ATTACK_DECLARED: 'MW_ARENA_OBJECT_ATTACK_DECLARED',
    BATTLE_FURY_PENDING: 'MW_BATTLE_FURY_PENDING',
    BATTLE_FURY_AVAILABLE: 'MW_BATTLE_FURY_AVAILABLE',
    BATTLE_FURY_CONSUMED: 'MW_BATTLE_FURY_CONSUMED',
    ARENA_OBJECT_BANISHED: 'MW_ARENA_OBJECT_BANISHED',
    ARENA_OBJECT_BANISH_TICKED: 'MW_ARENA_OBJECT_BANISH_TICKED',
    ARENA_OBJECT_DEFENSE_ROLLED: 'MW_ARENA_OBJECT_DEFENSE_ROLLED',
    MAGE_DEFENSE_ROLLED: 'MW_MAGE_DEFENSE_ROLLED',
    ENCHANTMENT_RESPONSE_REQUIRED: 'MW_ENCHANTMENT_RESPONSE_REQUIRED',
    RESPONSE_INTERACTION_REQUESTED: 'MW_RESPONSE_INTERACTION_REQUESTED',
    ENCHANTMENT_REVEALED: 'MW_ENCHANTMENT_REVEALED',
    SPELL_COUNTERED: 'MW_SPELL_COUNTERED',
    SPELL_REDIRECTED: 'MW_SPELL_REDIRECTED',
    ATTACK_REVERSED: 'MW_ATTACK_REVERSED',
    ATTACK_MISSED: 'MW_ATTACK_MISSED',
    DAMAGE_BARRIER_AVAILABLE: 'MW_DAMAGE_BARRIER_AVAILABLE',
    DAMAGE_BARRIER_TRIGGERED: 'MW_DAMAGE_BARRIER_TRIGGERED',
    MAGE_DEFEATED: 'MW_MAGE_DEFEATED',
    MATCH_FINISHED: 'MW_MATCH_FINISHED',
    PHASE_WINDOW_COMPLETED: 'MW_PHASE_WINDOW_COMPLETED',
    TURN_ADVANCED: 'MW_TURN_ADVANCED',
    ACTION_READINESS_RESET: 'MW_ACTION_READINESS_RESET',
} as const;

export interface MageWarsFoundationReadyEvent extends GameEvent<typeof MAGE_WARS_EVENTS.FOUNDATION_READY> {
    payload: {
        scope: 'foundation';
    };
}

export interface StrikeProgress {
    attackerObjectId: string;
    attackProfileId: string;
    targetObjectId?: string;
    targetPlayerId?: PlayerId;
    index: number;
    hit: boolean;
    barrierResolved?: boolean;
}

export interface SweepContinuation {
    attackerObjectId: string;
    attackProfileId: string;
    firstTargetId: string;
}

export interface MageWarsCreatureActionStartedEvent extends GameEvent<typeof MAGE_WARS_EVENTS.CREATURE_ACTION_STARTED> {
    payload: {
        playerId: PlayerId;
        objectId?: string;
        sweep?: SweepContinuation;
        deferredStatusTokenCounts: Partial<Record<StatusTokenId, number>>;
    };
}

export interface MageWarsCreatureNoActionEvent extends GameEvent<typeof MAGE_WARS_EVENTS.CREATURE_NO_ACTION> {
    payload: { playerId: PlayerId; objectId?: string };
}

export interface MageWarsCreatureActionEndedEvent extends GameEvent<typeof MAGE_WARS_EVENTS.CREATURE_ACTION_ENDED> {
    payload: { playerId: PlayerId; objectId?: string };
}

export interface MageWarsSpellsPlannedEvent extends GameEvent<typeof MAGE_WARS_EVENTS.SPELLS_PLANNED> {
    payload: {
        playerId: PlayerId;
        spellCardIds: number[];
    };
}

export interface MageWarsObjectSpellPlannedEvent extends GameEvent<typeof MAGE_WARS_EVENTS.OBJECT_SPELL_PLANNED> {
    payload: {
        ownerId: PlayerId;
        objectId: string;
        spellCardId: number;
    };
}

export interface MageWarsObjectManaChanneledEvent extends GameEvent<typeof MAGE_WARS_EVENTS.OBJECT_MANA_CHANNELED> {
    payload: {
        ownerId: PlayerId;
        objectId: string;
        amount: number;
    };
}

export interface MageWarsObjectSpellReturnedEvent extends GameEvent<typeof MAGE_WARS_EVENTS.OBJECT_SPELL_RETURNED> {
    payload: {
        ownerId: PlayerId;
        objectId: string;
        spellCardId: number;
        reason: 'turn-expired' | 'cast-countered' | 'plan-cancelled';
    };
}

export interface MageWarsManaChanneledEvent extends GameEvent<typeof MAGE_WARS_EVENTS.MANA_CHANNELED> {
    payload: {
        playerId: PlayerId;
        amount: number;
    };
}

export interface MageWarsManaSpentEvent extends GameEvent<typeof MAGE_WARS_EVENTS.MANA_SPENT> {
    payload: {
        playerId: PlayerId;
        amount: number;
        sourceAbilityId: string;
        spellCardId?: number;
        targetObjectId?: string;
    };
}

export interface MageWarsUpkeepCostAvailableEvent extends GameEvent<typeof MAGE_WARS_EVENTS.UPKEEP_COST_AVAILABLE> {
    payload: {
        playerId: PlayerId;
        sourceObjectId: string;
        sourceSpellCardId: number;
        targetObjectId: string;
        amount: number;
    };
}

export interface MageWarsUpkeepHealTransferAvailableEvent extends GameEvent<typeof MAGE_WARS_EVENTS.UPKEEP_HEAL_TRANSFER_AVAILABLE> {
    payload: {
        playerId: PlayerId;
        sourceObjectId: string;
        sourceSpellCardId: number;
        targetObjectId: string;
        maxHealing: number;
        availableHealing: number;
    };
}

export interface MageWarsUpkeepHealTransferDamageAvailableEvent extends GameEvent<typeof MAGE_WARS_EVENTS.UPKEEP_HEAL_TRANSFER_DAMAGE_AVAILABLE> {
    payload: {
        playerId: PlayerId;
        sourceObjectId: string;
        sourceSpellCardId: number;
        targetObjectId: string;
        amount: number;
    };
}

export interface MageWarsUpkeepRotDamageAvailableEvent extends GameEvent<typeof MAGE_WARS_EVENTS.UPKEEP_ROT_DAMAGE_AVAILABLE> {
    payload: {
        targetPlayerId?: PlayerId;
        targetObjectId?: string;
        sourcePlayerId: PlayerId;
        amount: number;
    };
}

export interface MageWarsUpkeepBurnRollAvailableEvent extends GameEvent<typeof MAGE_WARS_EVENTS.UPKEEP_BURN_ROLL_AVAILABLE> {
    payload: {
        targetPlayerId?: PlayerId;
        targetObjectId?: string;
        sourcePlayerId: PlayerId;
        burnRolls: number[];
    };
}

type UpkeepDamagePayload = {
    sourceObjectId: string;
    sourceSpellCardId: number;
    sourcePlayerId: PlayerId;
    amount: number;
    damageType: MageWarsDamageType;
} & ({ targetObjectId: string; targetPlayerId?: never } | { targetPlayerId: PlayerId; targetObjectId?: never });

export interface MageWarsUpkeepEnchantmentDirectDamageAvailableEvent extends GameEvent<typeof MAGE_WARS_EVENTS.UPKEEP_ENCHANTMENT_DIRECT_DAMAGE_AVAILABLE> {
    payload: UpkeepDamagePayload;
}

export interface MageWarsUpkeepAreaConjurationDirectDamageAvailableEvent extends GameEvent<typeof MAGE_WARS_EVENTS.UPKEEP_AREA_CONJURATION_DIRECT_DAMAGE_AVAILABLE> {
    payload: UpkeepDamagePayload;
}

export interface MageWarsUpkeepEquipmentDirectDamageAvailableEvent extends GameEvent<typeof MAGE_WARS_EVENTS.UPKEEP_EQUIPMENT_DIRECT_DAMAGE_AVAILABLE> {
    payload: {
        playerId: PlayerId;
        sourceObjectId: string;
        sourceSpellCardId: number;
        targetObjectId: string;
        amount: number;
        damageType: MageWarsDamageType;
    };
}

export interface MageWarsManaDrainedEvent extends GameEvent<typeof MAGE_WARS_EVENTS.MANA_DRAINED> {
    payload: {
        playerId: PlayerId;
        amount: number;
        requestedAmount: number;
        sourceAbilityId: string;
        spellCardId: number;
        targetPlayerId?: PlayerId;
        targetObjectId?: string;
    };
}

export interface MageWarsManaTransferredEvent extends GameEvent<typeof MAGE_WARS_EVENTS.MANA_TRANSFERRED> {
    payload: {
        fromPlayerId: PlayerId;
        toPlayerId: PlayerId;
        amount: number;
        requestedAmount: number;
        sourceAbilityId: string;
        spellCardId: number;
    };
}

export interface MageWarsAttackMarkerGainedEvent extends GameEvent<typeof MAGE_WARS_EVENTS.ATTACK_MARKER_GAINED> {
    payload: { objectId: string; marker: 'wrath' | 'rage'; roundNumber: number };
}

export interface MageWarsAreaConjurationManaGainedEvent extends GameEvent<typeof MAGE_WARS_EVENTS.AREA_CONJURATION_MANA_GAINED> {
    payload: {
        objectId: string;
        attackerObjectId: string;
        targetObjectId: string;
        amount: number;
        roundNumber: number;
    };
}

export interface MageWarsArenaObjectAttackManaDrainAvailableEvent extends GameEvent<typeof MAGE_WARS_EVENTS.ARENA_OBJECT_ATTACK_MANA_DRAIN_AVAILABLE> {
    payload: {
        playerId: PlayerId;
        sourcePlayerId: PlayerId;
        requestedAmount: number;
        sourceAbilityId: string;
        spellCardId?: number;
        targetPlayerId?: PlayerId;
        targetObjectId?: string;
    };
}

export interface MageWarsArenaObjectAttackStatusEffectAvailableEvent extends GameEvent<typeof MAGE_WARS_EVENTS.ARENA_OBJECT_ATTACK_STATUS_EFFECT_AVAILABLE> {
    payload: {
        sourcePlayerId: PlayerId;
        targetPlayerId?: PlayerId;
        targetObjectId?: string;
        statusTokenId: StatusTokenId;
        amount: number;
        sourceAbilityId: string;
        spellCardId?: number;
        effectDieResult: number;
        deferActionEndRemoval?: boolean;
    };
}

export interface MageWarsSpellAttackStatusEffectAvailableEvent extends GameEvent<typeof MAGE_WARS_EVENTS.SPELL_ATTACK_STATUS_EFFECT_AVAILABLE> {
    payload: {
        sourcePlayerId: PlayerId;
        targetPlayerId?: PlayerId;
        targetObjectId?: string;
        statusTokenId: StatusTokenId;
        amount: number;
        sourceAbilityId: string;
        spellCardId: number;
        effectDieResult: number;
    };
}

export interface MageWarsSpellAttackPushAvailableEvent extends GameEvent<typeof MAGE_WARS_EVENTS.SPELL_ATTACK_PUSH_AVAILABLE> {
    payload: {
        sourcePlayerId: PlayerId;
        targetPlayerId?: PlayerId;
        targetObjectId?: string;
        fromZoneId: ArenaZoneId;
        toZoneId: ArenaZoneId;
        sourceAbilityId: string;
        spellCardId: number;
        effectDieResult: number;
    };
}

export interface MageWarsArenaObjectAttackDefeatAvailableEvent extends GameEvent<typeof MAGE_WARS_EVENTS.ARENA_OBJECT_ATTACK_DEFEAT_AVAILABLE> {
    payload: {
        sourcePlayerId: PlayerId;
        attackerObjectId?: string;
        sourceAbilityId: string;
        spellCardId?: number;
        targetPlayerId?: PlayerId;
        targetObjectId?: string;
        targetObjectOwnerId?: PlayerId;
    };
}

export interface MageWarsSpellAttackDefeatAvailableEvent extends GameEvent<typeof MAGE_WARS_EVENTS.SPELL_ATTACK_DEFEAT_AVAILABLE> {
    payload: {
        sourcePlayerId: PlayerId;
        sourceAbilityId: string;
        spellCardId: number;
        targetPlayerId?: PlayerId;
        targetObjectId?: string;
        targetObjectOwnerId?: PlayerId;
    };
}

export interface MageWarsBasicAttackDefeatAvailableEvent extends GameEvent<typeof MAGE_WARS_EVENTS.MAGE_BASIC_ATTACK_DEFEAT_AVAILABLE> {
    payload: {
        sourcePlayerId: PlayerId;
        sourceAbilityId: string;
        targetPlayerId: PlayerId;
    };
}

export interface MageWarsSpellDirectDamageHealingAvailableEvent extends GameEvent<typeof MAGE_WARS_EVENTS.SPELL_DIRECT_DAMAGE_HEALING_AVAILABLE> {
    payload: {
        sourcePlayerId: PlayerId;
        sourceAbilityId: string;
        spellCardId: number;
        healingTargetPlayerId: PlayerId;
        damagedTargetPlayerId?: PlayerId;
        damagedTargetObjectId?: string;
        diceResults: number[];
        healing: number;
    };
}

export interface MageWarsSpellDirectDamageDefeatAvailableEvent extends GameEvent<typeof MAGE_WARS_EVENTS.SPELL_DIRECT_DAMAGE_DEFEAT_AVAILABLE> {
    payload: {
        sourcePlayerId: PlayerId;
        sourceAbilityId: string;
        spellCardId: number;
        targetPlayerId?: PlayerId;
        targetObjectId?: string;
        targetObjectOwnerId?: PlayerId;
    };
}

export interface MageWarsSpellObjectDestructionAvailableEvent extends GameEvent<typeof MAGE_WARS_EVENTS.SPELL_OBJECT_DESTRUCTION_AVAILABLE> {
    payload: {
        sourcePlayerId: PlayerId;
        sourceAbilityId: string;
        spellCardId: number;
        targetObjectId: string;
        targetObjectOwnerId: PlayerId;
        destructionKind: 'dissolve' | 'dispel' | 'explode';
        explodeTargetPlayerId?: PlayerId;
    };
}

export interface MageWarsArenaObjectAttackVampiricHealingAvailableEvent extends GameEvent<typeof MAGE_WARS_EVENTS.ARENA_OBJECT_ATTACK_VAMPIRIC_HEALING_AVAILABLE> {
    payload: {
        playerId: PlayerId;
        attackerObjectId?: string;
        spellCardId: number;
        sourceAbilityId: string;
        damagedTargetPlayerId?: PlayerId;
        damagedTargetObjectId?: string;
        healing: number;
    };
}

export interface MageWarsSpellCastResolvedEvent extends GameEvent<typeof MAGE_WARS_EVENTS.SPELL_CAST_RESOLVED> {
    payload: {
        playerId: PlayerId;
        cardOwnerId?: PlayerId;
        caster: MageWarsSpellCasterRef;
        spellCardId: number;
        manaCost: number;
        castMode: 'quickcast' | 'action' | 'deployment';
        objectManaCost?: number;
        playerManaCost?: number;
        paymentAlreadyApplied?: boolean;
        usedQuickSummon?: boolean;
        boundSourceObjectId?: string;
        targetPlayerId?: PlayerId;
        targetObjectId?: string;
        targetZoneId?: ArenaZoneId;
        targetWallEdgeId?: MageWarsWallEdgeId;
        extensionWallEdgeId?: MageWarsWallEdgeId;
        statusTokenIds?: StatusTokenId[];
        statusTokenAmounts?: Partial<Record<StatusTokenId, number>>;
        selectedEnchantmentObjectIds?: string[];
    };
}

export interface MageWarsSpellCostReductionUsedEvent extends GameEvent<typeof MAGE_WARS_EVENTS.SPELL_COST_REDUCTION_USED> {
    payload: {
        sourceObjectId: string;
        sourceAbilityId: string;
        roundNumber: number;
    };
}

export interface MageWarsSpellCastStartedEvent extends GameEvent<typeof MAGE_WARS_EVENTS.SPELL_CAST_STARTED> {
    payload: {
        playerId: PlayerId;
        caster: MageWarsSpellCasterRef;
        spellCardId: number;
        manaCost: number;
        castMode: 'quickcast' | 'action' | 'deployment';
        usedQuickSummon?: boolean;
        objectManaCost?: number;
        playerManaCost?: number;
        boundSourceObjectId?: string;
    };
}

export interface MageWarsSpellDiscardedEvent extends GameEvent<typeof MAGE_WARS_EVENTS.SPELL_DISCARDED> {
    payload: {
        playerId: PlayerId;
        spellCardId: number;
        reason: 'cast-countered' | 'cast-cancelled' | 'enchantment-destroyed';
    };
}

export interface MageWarsMageAbilityResolvedEvent extends GameEvent<typeof MAGE_WARS_EVENTS.MAGE_ABILITY_RESOLVED> {
    payload: {
        playerId: PlayerId;
        abilityId: MageWarsMageAbilityId;
        abilityName: string;
        manaCost: number;
        actionSpeed: 'quick' | 'standard';
        actionTrack: 'quickcast' | 'action';
        targetPlayerId?: PlayerId;
        targetObjectId?: string;
        statusTokenIds: StatusTokenId[];
    };
}

export interface MageWarsArenaObjectAbilityResolvedEvent extends GameEvent<typeof MAGE_WARS_EVENTS.ARENA_OBJECT_ABILITY_RESOLVED> {
    payload: {
        ownerId: PlayerId;
        objectId: string;
        abilityId: MageWarsObjectAbilityId;
        abilityName: string;
        manaCost: number;
        targetObjectId?: string;
        targetPlayerId?: string;
        mode?: 'melee-bonus' | 'armor-bonus' | 'heal';
        boundSpellCardId?: number;
        actionTrack?: 'quickcast' | 'action';
        roundNumber?: number;
        actionCost?: 'normal' | 'none';
        targetActionCost?: 'normal';
        manaGain?: number;
        grants?: MageWarsTemporaryTraitGrantId[];
    };
}

export interface MageWarsArenaObjectTemporaryTraitsGainedEvent extends GameEvent<typeof MAGE_WARS_EVENTS.ARENA_OBJECT_TEMPORARY_TRAITS_GAINED> {
    payload: {
        ownerId: PlayerId;
        knockedDown?: boolean;
        sourceAbilityId: string;
        spellCardId?: number;
        grants?: MageWarsTemporaryTraitGrantId[];
        chargeDiceModifier?: number;
        meleeDiceModifier?: number;
        meleeDiceModifierUntilRoundNumber?: number;
        armorModifier?: number;
        armorModifierUntilRoundNumber?: number;
        vampiricNextMelee?: boolean;
        nextMeleePierceModifier?: number;
        nextMeleeUnavoidable?: boolean;
        battleFuryRoundNumber?: number;
    } & ({ objectId: string; targetPlayerId?: never } | { targetPlayerId: PlayerId; objectId?: never });
}

export interface MageWarsArenaObjectTemporaryTraitsClearedEvent extends GameEvent<typeof MAGE_WARS_EVENTS.ARENA_OBJECT_TEMPORARY_TRAITS_CLEARED> {
    payload: {
        ownerId: PlayerId;
        objectId: string;
        traitIds: MageWarsTemporaryTraitId[];
        sourceAbilityId: string;
    };
}

export interface MageWarsArenaObjectTemporaryTraitsClearAvailableEvent extends GameEvent<typeof MAGE_WARS_EVENTS.ARENA_OBJECT_TEMPORARY_TRAITS_CLEAR_AVAILABLE> {
    payload: {
        ownerId: PlayerId;
        objectId: string;
        traitIds: MageWarsTemporaryTraitId[];
        sourceAbilityId: string;
    };
}

export interface MageWarsArenaObjectAttackTemporaryTraitsClearAvailableEvent extends GameEvent<typeof MAGE_WARS_EVENTS.ARENA_OBJECT_ATTACK_TEMPORARY_TRAITS_CLEAR_AVAILABLE> {
    payload: {
        ownerId: PlayerId;
        objectId: string;
        traitIds: MageWarsTemporaryTraitId[];
        sourceAbilityId: string;
    };
}

export interface MageWarsArenaObjectSummonedEvent extends GameEvent<typeof MAGE_WARS_EVENTS.ARENA_OBJECT_SUMMONED> {
    payload: {
        object: MageWarsArenaObjectState;
        returnedEquipmentIds?: string[];
    };
}

export interface MageWarsDefeatedCreatureCardConsumedEvent extends GameEvent<typeof MAGE_WARS_EVENTS.DEFEATED_CREATURE_CARD_CONSUMED> {
    payload: {
        playerId: PlayerId;
        spellCardId: number;
    };
}

export interface MageWarsWallSummonedEvent extends GameEvent<typeof MAGE_WARS_EVENTS.WALL_SUMMONED> {
    payload: {
        wall: MageWarsWallState;
    };
}

export interface MageWarsWallPassageDamageAvailableEvent extends GameEvent<typeof MAGE_WARS_EVENTS.WALL_PASSAGE_DAMAGE_AVAILABLE> {
    payload: {
        wallId: string;
        edgeId: MageWarsWallEdgeId;
        sourceSpellCardId: number;
        sourceAbilityId: string;
        fromZoneId: ArenaZoneId;
        toZoneId: ArenaZoneId;
        amount: number;
        damageTypes: string[];
        objectId?: string;
        playerId?: PlayerId;
    };
}

export interface MageWarsWallPassageDamageTriggeredEvent extends GameEvent<typeof MAGE_WARS_EVENTS.WALL_PASSAGE_DAMAGE_TRIGGERED> {
    payload: {
        wallId: string;
        edgeId: MageWarsWallEdgeId;
        sourceSpellCardId: number;
        sourceAbilityId: string;
        fromZoneId: ArenaZoneId;
        toZoneId: ArenaZoneId;
        amount: number;
        damageTypes: string[];
        objectId?: string;
        playerId?: PlayerId;
    };
}

export interface MageWarsArenaObjectRousedEvent extends GameEvent<typeof MAGE_WARS_EVENTS.ARENA_OBJECT_ROUSED> {
    payload: {
        ownerId: PlayerId;
        objectId: string;
        sourceAbilityId: string;
        spellCardId: number;
        turnNumber: number;
    };
}

export interface MageWarsArenaObjectRestrainedEvent extends GameEvent<typeof MAGE_WARS_EVENTS.ARENA_OBJECT_RESTRAINED> {
    payload: {
        objectId: string;
        restrainedByObjectId: string;
        sourceAbilityId: string;
        spellCardId: number;
    };
}

export interface ChainPath {
    visited: string[];
    from: ArenaZoneId;
    flying: boolean;
    casterObjectId?: string;
}

export interface MageWarsChainJumpAvailableEvent extends GameEvent<typeof MAGE_WARS_EVENTS.CHAIN_JUMP_AVAILABLE> {
    payload: { playerId: PlayerId; path: ChainPath };
}

export interface MageWarsSpellAttackRolledEvent extends GameEvent<typeof MAGE_WARS_EVENTS.SPELL_ATTACK_ROLLED> {
    payload: {
        wallPassageId?: string;
        deathMarkSourceObjectIds?: string[];
        casterObjectId?: string;
        playerId: PlayerId;
        spellCardId: number;
        sourceAbilityId: string;
        targetPlayerId?: PlayerId;
        targetObjectId?: string;
        targetZoneId?: ArenaZoneId;
        diceResults: number[];
        diceCritical?: boolean[];
        effectDieResult?: number;
        rawEffectDieResult?: number;
        chainIndex?: number;
        chainSourceObjectId?: string;
        chainSourceZoneId?: ArenaZoneId;
        baseDamage: number;
    };
}

export interface MageWarsSpellDirectDamageRolledEvent extends GameEvent<typeof MAGE_WARS_EVENTS.SPELL_DIRECT_DAMAGE_ROLLED> {
    payload: {
        playerId: PlayerId;
        spellCardId: number;
        sourceAbilityId: string;
        targetPlayerId?: PlayerId;
        targetObjectId?: string;
        targetZoneId?: ArenaZoneId;
        diceResults: number[];
        directDamage: number;
    };
}

export interface MageWarsSpellHealingRolledEvent extends GameEvent<typeof MAGE_WARS_EVENTS.SPELL_HEALING_ROLLED> {
    payload: {
        playerId: PlayerId;
        spellCardId: number;
        sourceAbilityId: string;
        targetPlayerId?: PlayerId;
        targetObjectId?: string;
        targetZoneId?: ArenaZoneId;
        diceResults: number[];
        healing: number;
        actualHealing: number;
    };
}

export interface MageWarsArenaObjectRegeneratedEvent extends GameEvent<typeof MAGE_WARS_EVENTS.ARENA_OBJECT_REGENERATED> {
    payload: {
        ownerId: PlayerId;
        objectId: string;
        regeneration: number;
        actualHealing: number;
        sourceObjectIds: string[];
    };
}

export interface MageWarsMageRegeneratedEvent extends GameEvent<typeof MAGE_WARS_EVENTS.MAGE_REGENERATED> {
    payload: {
        playerId: PlayerId;
        regeneration: number;
        actualHealing: number;
        sourceObjectIds: string[];
    };
}

export interface MageWarsSpellPushResolvedEvent extends GameEvent<typeof MAGE_WARS_EVENTS.SPELL_PUSH_RESOLVED> {
    payload: {
        playerId: PlayerId;
        spellCardId: number;
        sourceAbilityId: string;
        targetPlayerId?: PlayerId;
        targetObjectId?: string;
        fromZoneId: ArenaZoneId;
        toZoneId: ArenaZoneId;
    };
}

export interface MageWarsSpellTeleportResolvedEvent extends GameEvent<typeof MAGE_WARS_EVENTS.SPELL_TELEPORT_RESOLVED> {
    payload: {
        playerId: PlayerId;
        spellCardId: number;
        sourceAbilityId: string;
        targetObjectId?: string;
        targetPlayerId?: PlayerId;
        fromZoneId: ArenaZoneId;
        toZoneId: ArenaZoneId;
        distance: number;
    };
}

export interface MageWarsArenaObjectSourceConsumeAvailableEvent extends GameEvent<typeof MAGE_WARS_EVENTS.ARENA_OBJECT_SOURCE_CONSUME_AVAILABLE> {
    payload: {
        sourceObjectId: string;
        sourceAbilityId: string;
    };
}

export interface MageWarsEnchantmentStolenEvent extends GameEvent<typeof MAGE_WARS_EVENTS.ENCHANTMENT_STOLEN> {
    payload: {
        objectId: string;
        previousOwnerId: PlayerId;
        ownerId: PlayerId;
        fromZoneId: ArenaZoneId;
        toZoneId: ArenaZoneId;
        targetPlayerId?: PlayerId;
        targetObjectId?: string;
        targetZoneId?: ArenaZoneId;
        sourceAbilityId: string;
        spellCardId: number;
    };
}

export interface MageWarsArenaObjectDefeatedEvent extends GameEvent<typeof MAGE_WARS_EVENTS.ARENA_OBJECT_DEFEATED> {
    payload: {
        objectId: string;
        ownerId: PlayerId;
        sourceAbilityId?: string;
        spellCardId?: number;
    };
}

export interface MageWarsStatusTokenPlacedEvent extends GameEvent<typeof MAGE_WARS_EVENTS.STATUS_TOKEN_PLACED> {
    payload: {
        targetPlayerId?: PlayerId;
        targetObjectId?: string;
        statusTokenId: StatusTokenId;
        amount: number;
        sourceAbilityId?: string;
        spellCardId?: number;
        effectDieResult?: number;
        deferActionEndRemoval?: boolean;
    };
}

export interface MageWarsStatusTokenRemovedEvent extends GameEvent<typeof MAGE_WARS_EVENTS.STATUS_TOKEN_REMOVED> {
    payload: {
        targetPlayerId?: PlayerId;
        targetObjectId?: string;
        statusTokenId: StatusTokenId;
        amount: number;
        sourceAbilityId?: string;
        spellCardId?: number;
        effectDieResult?: number;
    };
}

export interface MageWarsEnchantmentReattachedEvent extends GameEvent<typeof MAGE_WARS_EVENTS.ENCHANTMENT_REATTACHED> {
    payload: {
        objectId: string;
        ownerId: PlayerId;
        fromZoneId: ArenaZoneId;
        toZoneId: ArenaZoneId;
        targetPlayerId?: PlayerId;
        targetObjectId?: string;
        targetZoneId?: ArenaZoneId;
        sourceAbilityId: string;
        spellCardId: number;
    };
}

export interface MageWarsStatusTokenRemovalAvailableEvent extends GameEvent<typeof MAGE_WARS_EVENTS.STATUS_TOKEN_REMOVAL_AVAILABLE> {
    payload: {
        targetPlayerId?: PlayerId;
        targetObjectId?: string;
        statusTokenId: StatusTokenId;
        amount: number;
        sourceAbilityId: string;
        effectDieResult?: number;
        attempt?: number;
    };
}

export interface MageWarsMageMovedEvent extends GameEvent<typeof MAGE_WARS_EVENTS.MAGE_MOVED> {
    payload: {
        playerId: PlayerId;
        actionCost?: 'normal' | 'none' | 'standard';
        fromZoneId: ArenaZoneId;
        toZoneId: ArenaZoneId;
    };
}

export interface MageWarsArenaObjectMovedEvent extends GameEvent<typeof MAGE_WARS_EVENTS.ARENA_OBJECT_MOVED> {
    payload: {
        ownerId: PlayerId;
        objectId: string;
        fromZoneId: ArenaZoneId;
        toZoneId: ArenaZoneId;
        actionCost?: 'normal' | 'none' | 'standard';
        movementMode?: 'normal' | 'teleport';
        sourceAbilityId?: string;
    };
}

export interface MageWarsGuardGainedEvent extends GameEvent<typeof MAGE_WARS_EVENTS.GUARD_GAINED> {
    payload: {
        playerId: PlayerId;
        targetObjectId?: string;
    };
}

export interface MageWarsGuardRemovedEvent extends GameEvent<typeof MAGE_WARS_EVENTS.GUARD_REMOVED> {
    payload: {
        ownerId: PlayerId;
        sourceAbilityId: string;
    } & (
        | { targetObjectId: string; targetPlayerId?: never }
        | { targetPlayerId: PlayerId; targetObjectId?: never }
    );
}

export interface MageWarsArenaObjectAttackGuardRemovalAvailableEvent extends GameEvent<typeof MAGE_WARS_EVENTS.ARENA_OBJECT_ATTACK_GUARD_REMOVAL_AVAILABLE> {
    payload: {
        ownerId: PlayerId;
        targetObjectId: string;
        sourceAbilityId: string;
    };
}

export interface MageWarsFearHelmetTriggeredEvent extends GameEvent<typeof MAGE_WARS_EVENTS.FEAR_HELMET_TRIGGERED> {
    payload: {
        helmetObjectId: string;
        attackerObjectId?: string;
        attackerId?: PlayerId;
        roundNumber: number;
    };
}

export interface MageWarsFearHelmetAvailableEvent extends GameEvent<typeof MAGE_WARS_EVENTS.FEAR_HELMET_AVAILABLE> {
    payload: {
        ownerId: PlayerId;
        helmetObjectId: string;
        attackerObjectId?: string;
        attackerId?: PlayerId;
        targetPlayerId: PlayerId;
        attackProfileId: string;
        actionCost?: 'normal' | 'none';
        allowCounterstrikeOpportunity: boolean;
        removeGuardAfterMelee: boolean;
        counterstrikeSourceObjectId?: string;
        sweepFirstTargetId?: string;
        strikeIndex: number;
        strikeCount: number;
        effectDieResult: number;
    };
}

export interface MageWarsCounterstrikeAvailableEvent extends GameEvent<typeof MAGE_WARS_EVENTS.COUNTERSTRIKE_AVAILABLE> {
    payload: {
        ownerId: PlayerId;
        incomingAttackProfileId: string;
        counterstrikeAttackProfileId: string;
        sourceAbilityId: string;
        counterstrikeSourceObjectId?: string;
    } & (
        | { attackerObjectId: string; attackerId?: never }
        | { attackerId: PlayerId; attackerObjectId?: never }
    ) & (
        | { defenderObjectId: string; defenderId?: never }
        | { defenderId: PlayerId; defenderObjectId?: never }
    );
}

export interface MageWarsDefenseAvailableEvent extends GameEvent<typeof MAGE_WARS_EVENTS.DEFENSE_AVAILABLE> {
    payload: {
        ownerId: PlayerId;
        attackerObjectId?: string;
        attackerId?: PlayerId;
        defenderObjectId?: string;
        defenderId?: PlayerId;
        incomingAttackProfileId: string;
        defenseProfileIds: string[];
        requiredDefenseProfileId?: string;
        sourceAbilityId: string;
        actionCost?: 'normal' | 'none';
        allowCounterstrikeOpportunity: boolean;
        removeGuardAfterMelee: boolean;
        isCounterstrike?: boolean;
        counterstrikeSourceObjectId?: string;
        spellCardId?: number;
        chainPath?: ChainPath;
        spellPayload?: MageWarsCastSpellCommand['payload'];
    };
}

export interface MageWarsAttackDeclaredEvent extends GameEvent<typeof MAGE_WARS_EVENTS.ATTACK_DECLARED> {
    payload: {
        attackerId: PlayerId;
        defenderId: PlayerId;
        deathMarkSourceObjectIds?: string[];
        diceResults: number[];
        diceCritical?: boolean[];
        effectDieResult?: number;
        baseDamage: number;
        actionCost?: 'normal' | 'none';
    };
}

export interface MageWarsArenaObjectAttackManaCostAvailableEvent extends GameEvent<typeof MAGE_WARS_EVENTS.ARENA_OBJECT_ATTACK_MANA_COST_AVAILABLE> {
    payload: {
        ownerId: PlayerId;
        attackerObjectId: string;
        attackProfileId: string;
        attackName?: string;
        targetPlayerId?: PlayerId;
        targetObjectId?: string;
        targetZoneId?: ArenaZoneId;
        strikeCount: number;
        actionCost?: 'normal' | 'none';
        allowDefenseOpportunity: boolean;
        allowCounterstrikeOpportunity: boolean;
        removeGuardAfterMelee: boolean;
        counterstrikeSourceObjectId?: string;
        mentalCalmSources: Array<{
            objectId: string;
            value: number;
        }>;
        meleeAttackManaTaxSources: Array<{
            objectId: string;
            sourceSpellCardId: number;
            value: number;
        }>;
        requiredMana: number;
    };
}

export interface MageWarsMentalCalmTriggeredEvent extends GameEvent<typeof MAGE_WARS_EVENTS.MENTAL_CALM_TRIGGERED> {
    payload: {
        attackerObjectId: string;
        sourceObjectIds: string[];
        roundNumber: number;
        requiredMana: number;
    };
}

export interface MageWarsMeleeAttackManaTaxTriggeredEvent extends GameEvent<typeof MAGE_WARS_EVENTS.MELEE_ATTACK_MANA_TAX_TRIGGERED> {
    payload: {
        attackerObjectId: string;
        targetPlayerId: PlayerId;
        sourceObjectIds: string[];
        roundNumber: number;
        requiredMana: number;
    };
}

export interface MageWarsDamageBarrierPayload {
    sourceObjectId: string;
    sourceSpellCardId: number;
    targetPlayerId: PlayerId;
    attackerId?: PlayerId;
    attackerObjectId?: string;
    roundNumber: number;
    diceResults: number[];
    diceCritical?: boolean[];
    baseDamage: number;
    effectDieResult?: number;
    damageTypes: string[];
    unavoidable: boolean;
    lethal: boolean;
}

export interface MageWarsDamageBarrierAvailableEvent extends GameEvent<typeof MAGE_WARS_EVENTS.DAMAGE_BARRIER_AVAILABLE> {
    payload: MageWarsDamageBarrierPayload;
}

export interface MageWarsDamageBarrierTriggeredEvent extends GameEvent<typeof MAGE_WARS_EVENTS.DAMAGE_BARRIER_TRIGGERED> {
    payload: MageWarsDamageBarrierPayload;
}

export interface MageWarsArenaObjectAttackDeclaredEvent extends GameEvent<typeof MAGE_WARS_EVENTS.ARENA_OBJECT_ATTACK_DECLARED> {
    payload: {
        ownerId: PlayerId;
        attackerObjectId?: string;
        attackProfileId: string;
        attackName?: string;
        targetPlayerId?: PlayerId;
        targetObjectId?: string;
        /** 攻击发生时的目标区域；目标被击败后仍供 FX 还原结算落点。 */
        targetZoneId?: ArenaZoneId;
        diceResults: number[];
        diceCritical?: boolean[];
        effectDieResult?: number;
        rawEffectDieResult?: number;
        strikeIndex?: number;
        strikeCount?: number;
        baseDamage: number;
        deathMarkDiceModifier?: number;
        deathMarkSourceObjectIds?: string[];
        deathMarkRoundNumber?: number;
        attackDiceModifier?: number;
        attackDiceModifierSourceObjectIds?: string[];
        rangedDiceModifier?: number;
        rangedDiceModifierSourceObjectIds?: string[];
        chargeDiceModifier?: number;
        meleeDiceModifier?: number;
        bloodthirstDiceModifier?: number;
        vampiricNextMelee?: boolean;
        vampiric?: boolean;
        pierceModifier?: number;
        actionCost?: 'normal' | 'none';
    };
}

export interface MageWarsBattleFuryAvailableEvent extends GameEvent<typeof MAGE_WARS_EVENTS.BATTLE_FURY_AVAILABLE> {
    payload: {
        ownerId: PlayerId;
        attackerObjectId?: string;
        sourceAbilityId: string;
        spellCardId: number;
        roundNumber: number;
    };
}

export interface MageWarsBattleFuryConsumedEvent extends GameEvent<typeof MAGE_WARS_EVENTS.BATTLE_FURY_CONSUMED> {
    payload: {
        ownerId: PlayerId;
        attackerObjectId?: string;
        sourceAbilityId: string;
        spellCardId: number;
    };
}

export interface MageWarsArenaObjectBanishedEvent extends GameEvent<typeof MAGE_WARS_EVENTS.ARENA_OBJECT_BANISHED> {
    payload: {
        objectId: string;
        ownerId: PlayerId;
        returnToZoneId: ArenaZoneId;
        remainingTokens: number;
        sourceAbilityId: string;
        spellCardId: number;
    };
}

export interface MageWarsArenaObjectBanishTickedEvent extends GameEvent<typeof MAGE_WARS_EVENTS.ARENA_OBJECT_BANISH_TICKED> {
    payload: {
        objectId: string;
        sourceAbilityId: string;
        spellCardId: number;
    };
}

export interface MageWarsArenaObjectDefenseRolledEvent extends GameEvent<typeof MAGE_WARS_EVENTS.ARENA_OBJECT_DEFENSE_ROLLED> {
    payload: {
        ownerId: PlayerId;
        defenderObjectId: string;
        defenseProfileId: string;
        defenseMinRoll: number;
        usesPerRound: number | null;
        rawEffectDieResult: number;
        defenseDieModifier: number;
        modifiedEffectDieResult: number;
        success: boolean;
    };
}

export interface MageWarsMageDefenseRolledEvent extends GameEvent<typeof MAGE_WARS_EVENTS.MAGE_DEFENSE_ROLLED> {
    payload: {
        ownerId: PlayerId;
        defenderId: PlayerId;
        defenseProfileId: string;
        defenseMinRoll: number;
        usesPerRound: number | null;
        rawEffectDieResult: number;
        defenseDieModifier: number;
        modifiedEffectDieResult: number;
        success: boolean;
    };
}

export interface MageWarsEnchantmentResponseRequiredEvent extends GameEvent<typeof MAGE_WARS_EVENTS.ENCHANTMENT_RESPONSE_REQUIRED> {
    payload: {
        context: MageWarsResponseContext;
        interactionId: string;
        windowType: 'spell-counter' | 'spell-redirect' | 'attack-evasion';
    };
}

export interface MageWarsResponseInteractionRequestedEvent extends GameEvent<typeof MAGE_WARS_EVENTS.RESPONSE_INTERACTION_REQUESTED> {
    payload: {
        interaction: {
            id: string;
            playerId: PlayerId;
        };
    };
}

export interface MageWarsEnchantmentRevealWindowEvent extends GameEvent<typeof MAGE_WARS_EVENTS.ENCHANTMENT_REVEAL_WINDOW> {
    payload: { objectId: string; ownerId: PlayerId; context: MageWarsRevealWindowContext };
}

export interface MageWarsEnchantmentRevealedEvent extends GameEvent<typeof MAGE_WARS_EVENTS.ENCHANTMENT_REVEALED> {
    payload: {
        objectId: string;
        sourceSpellCardId: number;
    };
}

export interface MageWarsSpellCounteredEvent extends GameEvent<typeof MAGE_WARS_EVENTS.SPELL_COUNTERED> {
    payload: {
        responseCardId: MageWarsSpellCounterResponseCardId | MageWarsTargetSpellRedirectResponseCardId;
        responseObjectId: string;
        spellCardId: number;
        spellOwnerId: PlayerId;
        manaCost: number;
        caster?: MageWarsSpellCasterRef;
        objectManaCost?: number;
        playerManaCost?: number;
        boundSourceObjectId?: string;
    };
}

export interface MageWarsSpellRedirectedEvent extends GameEvent<typeof MAGE_WARS_EVENTS.SPELL_REDIRECTED> {
    payload: {
        responseCardId: MageWarsTargetSpellRedirectResponseCardId;
        responseObjectId: string;
        spellCardId: number;
        originalSpellOwnerId: PlayerId;
        newSpellOwnerId: PlayerId;
        originalCaster: MageWarsSpellCasterRef;
        redirectedCaster: MageWarsSpellCasterRef;
        originalManaCost: number;
        newManaCost: number;
        manaDifference: number;
        targetPlayerId?: PlayerId;
        targetObjectId?: string;
    };
}

export interface MageWarsAttackReversedEvent extends GameEvent<typeof MAGE_WARS_EVENTS.ATTACK_REVERSED> {
    payload: {
        responseObjectId: string;
        attackerObjectId?: string;
        attackerPlayerId?: PlayerId;
        defenderObjectId?: string;
        defenderPlayerId?: PlayerId;
        attackProfileId: string;
        unavoidable: boolean;
        reversed: boolean;
    };
}

export interface MageWarsAttackMissedEvent extends GameEvent<typeof MAGE_WARS_EVENTS.ATTACK_MISSED> {
    payload: {
        attackerId?: PlayerId;
        attackerObjectId?: string;
        targetPlayerId?: PlayerId;
        targetObjectId?: string;
        sourceAbilityId: string;
        statusTokenId?: StatusTokenId;
        effectDieResult?: number;
        defenseProfileId?: string;
        immunityDamageTypes?: string[];
    };
}

export interface MageWarsDamageDealtEvent extends GameEvent<'DAMAGE_DEALT'> {
    payload: {
        targetId: string;
        amount: number;
        actualDamage?: number;
        sourceAbilityId?: string;
        breakdown?: unknown;
    };
}

export interface MageWarsMageDefeatedEvent extends GameEvent<typeof MAGE_WARS_EVENTS.MAGE_DEFEATED> {
    payload: {
        defeatedPlayerId: PlayerId;
        winnerId: PlayerId;
    };
}

export interface MageWarsPhaseWindowCompletedEvent extends GameEvent<typeof MAGE_WARS_EVENTS.PHASE_WINDOW_COMPLETED> {
    payload: {
        playerId: PlayerId;
        phase: MageWarsPhase;
        nextActorId?: PlayerId;
        readyPlayerIds: PlayerId[];
    };
}

export interface MageWarsTurnAdvancedEvent extends GameEvent<typeof MAGE_WARS_EVENTS.TURN_ADVANCED> {
    payload: {
        fromPlayerId: PlayerId;
        toPlayerId: PlayerId;
        turnNumber: number;
    };
}

export interface MageWarsActionReadinessResetEvent extends GameEvent<typeof MAGE_WARS_EVENTS.ACTION_READINESS_RESET> {
    payload: {
        playerId: PlayerId;
        objectIds?: string[];
    };
}

export type CounterOrder = { ownerId: PlayerId; sources: string[] } & (
    | { command: import('./commands').MageWarsCastSpellCommand; payment: MageWarsSpellCastStartedEvent['payload'] }
    | { continuation: Exclude<import('./enchantmentRevealWindow').MageWarsRevealContinuation, {kind:'cast'|'phase-end'|'activation'|'after-move'}> }
);

export interface TrapOrder {
    entry: {
        objectId?: string;
        playerId?: PlayerId;
        fromZoneId: ArenaZoneId;
        toZoneId: ArenaZoneId;
        movementMode: 'normal' | 'teleport' | 'push';
    };
    ownerId: PlayerId;
    sources: string[];
}

export interface UpkeepRemainder {
    keys: string[];
    choice?: { playerId: PlayerId; options: { id: string; label: string; name: string }[] };
}

export type MageWarsEvent =
    | (GameEvent<typeof MAGE_WARS_EVENTS.MOVE_COMPLETED> & {payload: {playerId: string; objectId?: string}})
    | (GameEvent<typeof MAGE_WARS_EVENTS.COUNTER_ORDER> & { payload: CounterOrder })
    | (GameEvent<typeof MAGE_WARS_EVENTS.TRAP_ORDER> & { payload: TrapOrder })
    | (GameEvent<typeof MAGE_WARS_EVENTS.TRAP_SELECTED> & { payload: TrapOrder & { selected: string } })
    | (GameEvent<typeof MAGE_WARS_EVENTS.UPKEEP_REMAINING> & { payload: UpkeepRemainder })
    | MageWarsFoundationReadyEvent
    | MageWarsCreatureActionStartedEvent
    | MageWarsCreatureActionEndedEvent
    | MageWarsCreatureNoActionEvent
    | MageWarsSpellsPlannedEvent
    | MageWarsObjectSpellPlannedEvent
    | MageWarsObjectManaChanneledEvent
    | MageWarsObjectSpellReturnedEvent
    | MageWarsManaChanneledEvent
    | MageWarsManaSpentEvent
    | MageWarsUpkeepCostAvailableEvent
    | MageWarsUpkeepHealTransferAvailableEvent
    | MageWarsUpkeepHealTransferDamageAvailableEvent
    | MageWarsUpkeepRotDamageAvailableEvent
    | MageWarsUpkeepBurnRollAvailableEvent
    | MageWarsUpkeepEnchantmentDirectDamageAvailableEvent
    | MageWarsUpkeepAreaConjurationDirectDamageAvailableEvent
    | MageWarsUpkeepEquipmentDirectDamageAvailableEvent
    | MageWarsManaDrainedEvent
    | MageWarsManaTransferredEvent
    | (GameEvent<typeof MAGE_WARS_EVENTS.MAGE_GIFT_AVAILABLE> & { payload: import('./standardMageChoices').MageGift })
    | (GameEvent<typeof MAGE_WARS_EVENTS.MAGE_GIFT_CHOSEN> & { payload: import('./standardMageChoices').MageGiftChoice })
    | (GameEvent<typeof MAGE_WARS_EVENTS.TAUNTED> & { payload: { sourceId: string; targetId: string } })
    | (GameEvent<typeof MAGE_WARS_EVENTS.SHIELD_SPENT> & { payload: { playerId: string; absorbed: number } })
    | (GameEvent<typeof MAGE_WARS_EVENTS.SWEEP_RETARGETED> & { payload: { firstTargetId?: string } })
    | (GameEvent<typeof MAGE_WARS_EVENTS.STRIKE_PROGRESS> & { payload: { strike?: StrikeProgress } })
    | (GameEvent<typeof MAGE_WARS_EVENTS.SWEEP_AVAILABLE> & { payload: SweepContinuation })
    | MageWarsAttackMarkerGainedEvent
    | MageWarsAreaConjurationManaGainedEvent
    | MageWarsArenaObjectAttackManaDrainAvailableEvent
    | MageWarsArenaObjectAttackStatusEffectAvailableEvent
    | MageWarsSpellAttackStatusEffectAvailableEvent
    | MageWarsSpellAttackPushAvailableEvent
    | MageWarsArenaObjectAttackDefeatAvailableEvent
    | MageWarsSpellAttackDefeatAvailableEvent
    | MageWarsBasicAttackDefeatAvailableEvent
    | MageWarsSpellDirectDamageHealingAvailableEvent
    | MageWarsSpellDirectDamageDefeatAvailableEvent
    | MageWarsSpellObjectDestructionAvailableEvent
    | MageWarsArenaObjectAttackVampiricHealingAvailableEvent
    | MageWarsArenaObjectSourceConsumeAvailableEvent
    | MageWarsSpellCastStartedEvent
    | MageWarsSpellCastResolvedEvent
    | MageWarsSpellCostReductionUsedEvent
    | MageWarsSpellDiscardedEvent
    | MageWarsSpellRedirectedEvent
    | MageWarsMageAbilityResolvedEvent
    | MageWarsArenaObjectAbilityResolvedEvent
    | MageWarsArenaObjectTemporaryTraitsGainedEvent
    | MageWarsArenaObjectTemporaryTraitsClearedEvent
    | MageWarsArenaObjectTemporaryTraitsClearAvailableEvent
    | MageWarsArenaObjectAttackTemporaryTraitsClearAvailableEvent
    | MageWarsStatusTokenRemovalAvailableEvent
    | MageWarsArenaObjectSummonedEvent
    | MageWarsDefeatedCreatureCardConsumedEvent
    | MageWarsWallSummonedEvent
    | MageWarsWallPassageDamageAvailableEvent
    | MageWarsWallPassageDamageTriggeredEvent
    | MageWarsArenaObjectRousedEvent
    | MageWarsArenaObjectRestrainedEvent
    | MageWarsChainJumpAvailableEvent
    | MageWarsSpellAttackRolledEvent
    | MageWarsSpellDirectDamageRolledEvent
    | MageWarsSpellHealingRolledEvent
    | MageWarsArenaObjectRegeneratedEvent
    | MageWarsMageRegeneratedEvent
    | MageWarsSpellPushResolvedEvent
    | MageWarsSpellTeleportResolvedEvent
    | MageWarsEnchantmentStolenEvent
    | MageWarsEnchantmentReattachedEvent
    | MageWarsStatusTokenPlacedEvent
    | MageWarsStatusTokenRemovedEvent
    | MageWarsArenaObjectDefeatedEvent
    | MageWarsMageMovedEvent
    | MageWarsArenaObjectMovedEvent
    | MageWarsGuardGainedEvent
    | MageWarsGuardRemovedEvent
    | MageWarsArenaObjectAttackGuardRemovalAvailableEvent
    | MageWarsFearHelmetTriggeredEvent
    | MageWarsFearHelmetAvailableEvent
    | MageWarsCounterstrikeAvailableEvent
    | MageWarsDefenseAvailableEvent
    | MageWarsAttackDeclaredEvent
    | MageWarsArenaObjectAttackManaCostAvailableEvent
    | MageWarsMentalCalmTriggeredEvent
    | MageWarsMeleeAttackManaTaxTriggeredEvent
    | MageWarsDamageBarrierAvailableEvent
    | MageWarsDamageBarrierTriggeredEvent
    | MageWarsArenaObjectAttackDeclaredEvent
    | (GameEvent<typeof MAGE_WARS_EVENTS.BATTLE_FURY_PENDING> & { payload: MageWarsBattleFuryAvailableEvent["payload"] })
    | MageWarsBattleFuryAvailableEvent
    | MageWarsBattleFuryConsumedEvent
    | MageWarsArenaObjectBanishedEvent
    | MageWarsArenaObjectBanishTickedEvent
    | MageWarsArenaObjectDefenseRolledEvent
    | MageWarsMageDefenseRolledEvent
    | MageWarsEnchantmentResponseRequiredEvent
    | MageWarsResponseInteractionRequestedEvent
    | MageWarsEnchantmentRevealWindowEvent
    | MageWarsEnchantmentRevealedEvent
    | MageWarsSpellCounteredEvent
    | MageWarsAttackReversedEvent
    | MageWarsAttackMissedEvent
    | MageWarsDamageDealtEvent
    | MageWarsMageDefeatedEvent
    | (GameEvent<typeof MAGE_WARS_EVENTS.MATCH_FINISHED> & { payload: { draw: true } | { winner: PlayerId } })
    | MageWarsPhaseWindowCompletedEvent
    | MageWarsTurnAdvancedEvent
    | MageWarsActionReadinessResetEvent;
