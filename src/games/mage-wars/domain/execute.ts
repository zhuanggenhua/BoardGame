import type { MatchState, PlayerId, RandomFn } from '../../../engine/types';
import { createDamageCalculation } from '../../../engine/primitives/damageCalculation';
import {
    getMageWarsMageAbilityFromConfig,
    getMageWarsSpellCardFromConfig,
} from '../data/configPackage';
import { MAGE_WARS_COMMANDS } from './commands';
import { MAGE_WARS_EVENTS } from './events';
import { createMageWarsRevealWindowEvent } from './enchantmentRevealWindow';
import { rollMageWarsAttackDice, summarizeMageWarsAttackDice } from './attackDice';
import type { MageWarsArenaObjectState, MageWarsCommand, MageWarsCore, MageWarsEvent, MageWarsPhase } from './types';
import {
    createMageWarsMageEquipmentArmorDamageModifiers,
    resolveMageWarsTargetTraitAttackBonus,
    createMageWarsObjectArmorDamageModifiers,
    resolveMageWarsMageEquipmentAttackDiceModifier,
    resolveMageWarsMageEquipmentTraitText,
} from './damageRules';
import { executeMageWarsSpellAbility } from './spellAbilityExecutors';
import { executeMageWarsObjectAbility } from './objectAbilityRuntime';
import type { MageWarsObjectAttackProfile } from './spellRules';
import {
    canMageWarsStatusTokenAffectArenaObject,
    getMageWarsHiddenResponseKind,
    getMageWarsObjectAttackProfile,
    getMageWarsObjectDefenseProfile,
    hasMageWarsObjectBloodstrikeVampiricNextMelee,
    hasMageWarsObjectVampiricEnchantment,
    hasMageWarsObjectVampiricTrait,
    hasMageWarsDazeStatus,
    hasMageWarsStunStatus,
    isMageWarsDefenseDisabledByStatus,
    isMageWarsDazeAttackMiss,
    isMageWarsFlyingArenaObject,
    isMageWarsHiddenResponseEnchantmentSpell,
    isMageWarsLivingArenaObject,
    isMageWarsNonlivingArenaObject,
    isMageWarsObjectDefenseProfileReady,
    isMageWarsObjectDefenseProfileAutomatic,
    isMageWarsObjectAttackUnavoidable,
    isMageWarsObjectAttackTargetAllowed,
    isMageWarsObjectAttackTargetInRange,
    isMageWarsQuickSpell,
    isMageWarsForcePushSpell,
    isMageWarsStatusHealingSpell,
    isMageWarsToxinPurificationSpell,
    isMageWarsEnchantmentRelocationSpell,
    canMageWarsArenaObjectUseSwiftFreeMove,
    canMageWarsObjectUsePostMoveQuickAction,
    getMageWarsObjectDefenseProfiles,
    getMageWarsPlayerDefenseProfiles,
    getMageWarsPlayerDefenseProfile,
    isMageWarsPlayerDefenseProfileReady,
    resolveMageWarsObjectDefenseSourceObjectIds,
    resolveMageWarsObjectCounterstrikeEligibility,
    resolveMageWarsDamageTypeAdjustment,
    resolveMageWarsDamageTypeImmunity,
    resolveMageWarsDefenseDieModifier,
    resolveMageWarsModifiedAttackDiceCount,
    resolveMageWarsObjectBloodstrikePierceModifier,
    resolveMageWarsObjectBloodthirstDiceModifier,
    resolveMageWarsObjectChargeDiceModifier,
    resolveMageWarsObjectMeleePierceModifier,
    resolveMageWarsObjectEffectiveArmor,
    resolveMageWarsObjectEffectiveLife,
    resolveMageWarsObjectMeleeDiceModifier,
    resolveMageWarsObjectRangedDiceModifier,
    hasMageWarsObjectAttackEffectDie,
    resolveMageWarsObjectAttackStatusTokenEffects,
    resolveMageWarsObjectAttackManaDrain,
    resolveMageWarsPentagramForObjectAttack,
    resolveMageWarsObjectAegisAttackDiceModifier,
    resolveMageWarsObjectAttackDiceModifier,
    resolveMageWarsObjectDeathMarkAttackDiceModifier,
    resolveMageWarsObjectMentalCalmSources,
    resolveMageWarsObjectMeleeAttackManaTaxSources,
    isMageWarsFearHelmetAttackBlocked,
    isMageWarsFearHelmetImmuneAttacker,
    resolveMageWarsFearHelmetForMage,
    resolveMageWarsHiddenResponseEnchantmentsAttachedToObject,
    resolveMageWarsHiddenResponseEnchantmentsAttachedToPlayer,
    resolveMageWarsDamageBarrierSource,
    resolveMageWarsSpellCost,
    resolveMageWarsEnchantmentRevealManaCost,
    resolveMageWarsEquipmentSpellCostReductionSource,
    isMageWarsUncontainableArenaObject,
    resolveMageWarsWeakAttackDiceModifier,
    isMageWarsTargetSpellCounterTriggerSpell,
    resolveMageWarsAttackReversalResponseCardId,
    resolveMageWarsSpellCounterResponseCardId,
    resolveMageWarsSpellRedirectResponseCardId,
    resolveMageWarsBoundSpellSource,
} from './spellRules';
import { MAGE_WARS_OBJECT_ABILITY_IDS, STATUS_TOKEN_IDS } from './ids';
import { getArenaObject, getOpponentId, isSpellPrepared } from './utils';
import { createMageWarsWallPassageDamageAvailableEvents, requiresMageWarsStandardWallPassage } from './wallPassage';
import { resolveMageWarsObjectManaContribution, resolveMageWarsSpellCasterRef, resolveMageWarsSpellCastMode } from './spellCasting';
import { getStatusTokenAmount } from './statusTokens';
import {
    hasTemporaryNextMeleeUnavoidable,
    hasTemporaryTeleportMovement,
} from './temporaryTraits';
import {
    createMageWarsArenaObjectSourceConsumeAvailableEvent,
    createMageWarsCounterstrikeSourceConsumeAvailableEvent,
} from './sourceConsumeEvents';

const BLOODSTRIKE_SPELL_CARD_ID = 3404;
const BLOODSTRIKE_SPELL_SOURCE_ID = 'mw.spell.3404';
const VAMPIRIC_ENCHANTMENT_SPELL_CARD_ID = 1910;
const VAMPIRIC_ENCHANTMENT_SOURCE_ID = 'mw.spell.1910';

function resolveTimestamp(command: MageWarsCommand): number {
    return command.timestamp ?? 0;
}

export function createMageWarsDirectDamageResolutionEvents(
    state: MatchState<MageWarsCore>,
    target: {
        targetPlayerId?: PlayerId;
        targetObjectId?: string;
        sourcePlayerId: PlayerId;
        sourceAbilityId: string;
        amount: number;
    },
    sourceCommandType: string,
    timestamp: number,
): MageWarsEvent[] {
    const targetId = target.targetPlayerId ?? target.targetObjectId;
    if (!targetId || target.amount <= 0) return [];

    const targetPlayer = target.targetPlayerId ? state.core.players[target.targetPlayerId] : undefined;
    const targetObject = target.targetObjectId ? state.core.objects[target.targetObjectId] : undefined;
    if (!targetPlayer && !targetObject) return [];
    if (targetObject && !isMageWarsLivingArenaObject(targetObject)) return [];

    const damageEvents = createDamageCalculation({
        state,
        source: { playerId: target.sourcePlayerId, abilityId: target.sourceAbilityId },
        target: { playerId: targetId },
        baseDamage: target.amount,
        autoCollectTokens: false,
        autoCollectStatus: false,
        autoCollectBonusDamage: false,
        damageScope: 'direct',
        timestamp: timestamp ?? 0,
    }).toEvents() as MageWarsEvent[];
    const damageAmount = damageEvents.reduce((total, event) => (
        event.type === 'DAMAGE_DEALT'
            ? total + (event.payload.actualDamage ?? event.payload.amount)
            : total
    ), 0);
    if (damageAmount <= 0) return damageEvents;

    if (targetObject && targetObject.damage + damageAmount >= resolveMageWarsObjectEffectiveLife(state.core, targetObject)) {
        return [
            ...damageEvents,
            {
                type: MAGE_WARS_EVENTS.ARENA_OBJECT_DEFEATED,
                payload: {
                    objectId: targetObject.id,
                    ownerId: targetObject.ownerId,
                    sourceAbilityId: target.sourceAbilityId,
                },
                sourceCommandType,
                timestamp,
            },
        ];
    }

    if (targetPlayer && targetPlayer.damage + damageAmount >= targetPlayer.life) {
        return [
            ...damageEvents,
            {
                type: MAGE_WARS_EVENTS.MAGE_DEFEATED,
                payload: {
                    defeatedPlayerId: targetPlayer.id,
                    winnerId: getOpponentId(state.core, targetPlayer.id),
                },
                sourceCommandType,
                timestamp,
            },
        ];
    }

    return damageEvents;
}

function resolveAttachedHiddenResponseEnchantment(
    core: MageWarsCore,
    target: { objectId?: string; playerId?: PlayerId },
    responseKind: 'quick-spell-counter' | 'target-spell-counter' | 'target-spell-redirect' | 'attack-reversal',
): MageWarsArenaObjectState | undefined {
    const candidates = target.objectId
        ? resolveMageWarsHiddenResponseEnchantmentsAttachedToObject(core, target.objectId)
        : target.playerId
            ? resolveMageWarsHiddenResponseEnchantmentsAttachedToPlayer(core, target.playerId)
            : [];
    return candidates
        .filter((object) => {
            if (responseKind === 'target-spell-counter' && object.sourceSpellCardId === 1812) return false;
            const spell = getMageWarsSpellCardFromConfig(object.sourceSpellCardId);
            return Boolean(
                spell
                && isMageWarsHiddenResponseEnchantmentSpell(spell)
                && getMageWarsHiddenResponseKind(spell) === responseKind,
            );
        })
        .sort((left, right) => left.id.localeCompare(right.id))[0];
}

function attackerProfileOrOverride(
    attacker: MageWarsArenaObjectState | undefined,
    attackProfileId: string,
    override: MageWarsObjectAttackProfile | undefined,
): MageWarsObjectAttackProfile | undefined {
    return override ?? (attacker ? getMageWarsObjectAttackProfile(attacker, attackProfileId) : undefined);
}

function resolveMageAbilityActionTrack(phase: MageWarsPhase): 'quickcast' | 'action' {
    if (phase === 'initiativeQuickcast' || phase === 'finalQuickcast') return 'quickcast';
    return 'action';
}

interface MageWarsObjectAttackTarget {
    targetId: string;
    ownerId: PlayerId;
    targetPlayerId?: PlayerId;
    targetObjectId?: string;
    zoneId: MageWarsArenaObjectState['zoneId'];
    life: number;
    damage: number;
    armor?: number;
    kind?: MageWarsArenaObjectState['kind'];
    flying?: boolean;
    nonliving?: boolean;
    typeLine?: string;
    schoolLine?: string;
    attackOrTraitLine?: string;
    rulesText?: string;
}

function createMageWarsDamageBarrierEvents(
    state: MatchState<MageWarsCore>,
    sourceCommandType: string,
    timestamp: number,
    random: RandomFn,
    targetPlayerId: PlayerId,
    attackerId?: PlayerId,
    attackerObjectId?: string,
    targetObjectId?: string,
): MageWarsEvent[] {
    const attackerKey = attackerObjectId ?? attackerId;
    if (!attackerKey) return [];

    const source = resolveMageWarsDamageBarrierSource(state.core, targetPlayerId, attackerKey, targetObjectId);
    if (!source) return [];

    const attackerObject = attackerObjectId ? getArenaObject(state.core, attackerObjectId) : undefined;
    const attackerPlayer = attackerId ? state.core.players[attackerId] : undefined;
    if ((attackerObjectId && !attackerObject) || (attackerId && !attackerPlayer)) return [];

    const aegisDiceModifier = attackerObject
        ? resolveMageWarsObjectAegisAttackDiceModifier(state.core, attackerObject)
        : 0;
    const diceCount = resolveMageWarsModifiedAttackDiceCount(
        source.diceCount,
        { attackDiceModifier: aegisDiceModifier },
    );
    const roll = summarizeMageWarsAttackDice(rollMageWarsAttackDice(random, diceCount));
    const diceResults = roll.values;
    const baseDamage = roll.total;

    return [{
        type: MAGE_WARS_EVENTS.DAMAGE_BARRIER_AVAILABLE,
        payload: {
            sourceObjectId: source.objectId,
            sourceSpellCardId: source.sourceSpellCardId,
            targetPlayerId,
            ...(attackerId ? { attackerId } : {}),
            ...(attackerObjectId ? { attackerObjectId } : {}),
            roundNumber: state.core.turnNumber,
            diceResults,
            diceCritical: roll.critical,
            baseDamage,
            damageTypes: [...source.damageTypes],
            unavoidable: source.unavoidable,
            lethal: source.lethal,
        },
        sourceCommandType,
        timestamp,
    }];
}

function createMageWarsArenaObjectAttackManaCostAvailableEvent(
    sourceCommandType: string,
    timestamp: number,
    attacker: MageWarsArenaObjectState,
    attackProfile: MageWarsObjectAttackProfile,
    target: MageWarsObjectAttackTarget,
    actionCost: 'normal' | 'none' | undefined,
    allowDefenseOpportunity: boolean,
    allowCounterstrikeOpportunity: boolean,
    removeGuardAfterMelee: boolean,
    counterstrikeSourceObjectId: string | undefined,
    mentalCalmSources: Array<{ objectId: string; value: number }>,
    meleeAttackManaTaxSources: Array<{ objectId: string; sourceSpellCardId: number; value: number }>,
): MageWarsEvent {
    const requiredMana = [
        ...mentalCalmSources,
        ...meleeAttackManaTaxSources,
    ].reduce((total, source) => total + source.value, 0);

    return {
        type: MAGE_WARS_EVENTS.ARENA_OBJECT_ATTACK_MANA_COST_AVAILABLE,
        payload: {
            ownerId: attacker.ownerId,
            attackerObjectId: attacker.id,
            attackProfileId: attackProfile.id,
            ...(attackProfile.attackName ? { attackName: attackProfile.attackName } : {}),
            targetPlayerId: target.targetPlayerId,
            targetObjectId: target.targetObjectId,
            targetZoneId: target.zoneId,
            strikeCount: attackProfile.strikeCount,
            ...(actionCost ? { actionCost } : {}),
            allowDefenseOpportunity,
            allowCounterstrikeOpportunity,
            removeGuardAfterMelee,
            ...(counterstrikeSourceObjectId ? { counterstrikeSourceObjectId } : {}),
            mentalCalmSources: mentalCalmSources.map((source) => ({ ...source })),
            meleeAttackManaTaxSources: meleeAttackManaTaxSources.map((source) => ({ ...source })),
            requiredMana,
        },
        sourceCommandType,
        timestamp,
    };
}

function createArenaObjectAttackTemporaryTraitsClearAvailableEvent(
    sourceCommandType: string,
    attacker: MageWarsArenaObjectState,
    timestamp: number,
): MageWarsEvent {
    return {
        type: MAGE_WARS_EVENTS.ARENA_OBJECT_ATTACK_TEMPORARY_TRAITS_CLEAR_AVAILABLE,
        payload: {
            ownerId: attacker.ownerId,
            objectId: attacker.id,
            traitIds: ['vampiric', 'pierce', 'unavoidable'],
            sourceAbilityId: BLOODSTRIKE_SPELL_SOURCE_ID,
        },
        sourceCommandType,
        timestamp,
    };
}

function resolveObjectAttackTarget(
    core: MageWarsCore,
    payload: { targetPlayerId?: PlayerId; targetObjectId?: string },
): MageWarsObjectAttackTarget | undefined {
    if (payload.targetPlayerId) {
        const targetPlayer = core.players[payload.targetPlayerId];
        return targetPlayer
            ? {
                targetId: targetPlayer.id,
                ownerId: targetPlayer.id,
                targetPlayerId: targetPlayer.id,
                zoneId: targetPlayer.mageZoneId,
                life: targetPlayer.life,
                damage: targetPlayer.damage,
                attackOrTraitLine: resolveMageWarsMageEquipmentTraitText(core, targetPlayer.id),
            }
            : undefined;
    }

    if (payload.targetObjectId) {
        const targetObject = getArenaObject(core, payload.targetObjectId);
        return targetObject
            ? {
                targetId: targetObject.id,
                ownerId: targetObject.ownerId,
                targetObjectId: targetObject.id,
                kind: targetObject.kind,
                zoneId: targetObject.zoneId,
                life: resolveMageWarsObjectEffectiveLife(core, targetObject),
                damage: targetObject.damage,
                armor: resolveMageWarsObjectEffectiveArmor(core, targetObject),
                flying: isMageWarsFlyingArenaObject(targetObject, core),
                nonliving: isMageWarsNonlivingArenaObject(targetObject),
                typeLine: targetObject.typeLine,
                schoolLine: targetObject.schoolLine,
                attackOrTraitLine: targetObject.attackOrTraitLine,
                rulesText: targetObject.rulesText,
            }
            : undefined;
    }

    return undefined;
}

function createArenaObjectAttackDefeatAvailableEvent(
    sourceCommandType: string,
    attacker: { ownerId: PlayerId; id?: string; sourceSpellCardId?: number },
    sourceAbilityId: string,
    target: MageWarsObjectAttackTarget,
    damageAmount: number,
    timestamp: number,
): MageWarsEvent | undefined {
    if (target.damage + damageAmount < target.life) return undefined;

    if (target.targetPlayerId) {
        return {
            type: MAGE_WARS_EVENTS.ARENA_OBJECT_ATTACK_DEFEAT_AVAILABLE,
            payload: {
                sourcePlayerId: attacker.ownerId,
                ...(attacker.id ? { attackerObjectId: attacker.id } : {}),
                sourceAbilityId,
                ...(attacker.sourceSpellCardId === undefined ? {} : { spellCardId: attacker.sourceSpellCardId }),
                targetPlayerId: target.targetPlayerId,
            },
            sourceCommandType,
            timestamp,
        };
    }

    if (target.targetObjectId) {
        return {
            type: MAGE_WARS_EVENTS.ARENA_OBJECT_ATTACK_DEFEAT_AVAILABLE,
            payload: {
                sourcePlayerId: attacker.ownerId,
                ...(attacker.id ? { attackerObjectId: attacker.id } : {}),
                sourceAbilityId,
                ...(attacker.sourceSpellCardId === undefined ? {} : { spellCardId: attacker.sourceSpellCardId }),
                targetObjectId: target.targetObjectId,
                targetObjectOwnerId: target.ownerId,
            },
            sourceCommandType,
            timestamp,
        };
    }

    return undefined;
}

function createArenaObjectAttackGuardRemovalAvailableEvent(
    core: MageWarsCore,
    sourceCommandType: string,
    target: Pick<MageWarsObjectAttackTarget, 'targetObjectId'>,
    rangeKind: 'melee' | 'ranged',
    timestamp: number,
): MageWarsEvent | undefined {
    if (rangeKind !== 'melee' || !target.targetObjectId) return undefined;

    const targetObject = getArenaObject(core, target.targetObjectId);
    if (!targetObject?.guarding) return undefined;

    return {
        type: MAGE_WARS_EVENTS.ARENA_OBJECT_ATTACK_GUARD_REMOVAL_AVAILABLE,
        payload: {
            ownerId: targetObject.ownerId,
            targetObjectId: targetObject.id,
            sourceAbilityId: 'mw.guard.melee-attack',
        },
        sourceCommandType,
        timestamp,
    };
}

function createCounterstrikeAvailableEvent(
    core: MageWarsCore,
    sourceCommandType: string,
    attacker: MageWarsArenaObjectState,
    target: MageWarsObjectAttackTarget,
    incomingAttackProfile: MageWarsObjectAttackProfile,
    accumulatedDamage: number,
    timestamp: number,
): MageWarsEvent | undefined {
    if (!target.targetObjectId) return undefined;

    const defender = getArenaObject(core, target.targetObjectId);
    if (!defender) return undefined;
    if (defender.damage + accumulatedDamage >= resolveMageWarsObjectEffectiveLife(core, defender)) return undefined;

    const eligibility = resolveMageWarsObjectCounterstrikeEligibility(
        core,
        attacker,
        defender,
        incomingAttackProfile,
    );
    if (!eligibility) return undefined;

    return {
        type: MAGE_WARS_EVENTS.COUNTERSTRIKE_AVAILABLE,
        payload: {
            ownerId: defender.ownerId,
            attackerObjectId: attacker.id,
            defenderObjectId: defender.id,
            incomingAttackProfileId: incomingAttackProfile.id,
            counterstrikeAttackProfileId: eligibility.counterstrikeAttackProfile.id,
            sourceAbilityId: eligibility.sourceAbilityId,
            ...(eligibility.counterstrikeSourceObjectId
                ? { counterstrikeSourceObjectId: eligibility.counterstrikeSourceObjectId }
                : {}),
        },
        sourceCommandType,
        timestamp,
    };
}

function createDefenseAvailableEvent(
    core: MageWarsCore,
    sourceCommandType: string,
    attacker: MageWarsArenaObjectState,
    target: MageWarsObjectAttackTarget,
    incomingAttackProfile: MageWarsObjectAttackProfile,
    actionCost: 'normal' | 'none' | undefined,
    allowCounterstrikeOpportunity: boolean,
    removeGuardAfterMelee: boolean,
    counterstrikeSourceObjectId: string | undefined,
    timestamp: number,
    isCounterstrike: boolean,
    attackUnavoidable = isMageWarsObjectAttackUnavoidable(incomingAttackProfile),
): MageWarsEvent | undefined {
    if (attackUnavoidable) return undefined;

    const defenderObject = target.targetObjectId
        ? getArenaObject(core, target.targetObjectId)
        : undefined;
    const defenderPlayer = target.targetPlayerId
        ? core.players[target.targetPlayerId]
        : undefined;
    if (!defenderObject && !defenderPlayer) return undefined;
    const defenseProfiles = defenderObject
        ? getMageWarsObjectDefenseProfiles(defenderObject, core)
            .filter((profile) => isMageWarsObjectDefenseProfileReady(defenderObject, profile))
            .filter((profile) => !isMageWarsDefenseDisabledByStatus(defenderObject) || profile.ignoresStatus === true)
        : getMageWarsPlayerDefenseProfiles(core, defenderPlayer!)
            .filter((profile) => isMageWarsPlayerDefenseProfileReady(defenderPlayer!, profile))
            .filter((profile) => !isMageWarsDefenseDisabledByStatus(defenderPlayer!) || profile.ignoresStatus === true);
    if (defenseProfiles.length === 0) return undefined;
    const requiredDefenseProfile = defenseProfiles.find(isMageWarsObjectDefenseProfileAutomatic);
    const availableDefenseProfiles = requiredDefenseProfile
        ? [requiredDefenseProfile]
        : defenseProfiles;

    return {
        type: MAGE_WARS_EVENTS.DEFENSE_AVAILABLE,
        payload: {
            ownerId: defenderObject?.ownerId ?? defenderPlayer!.id,
            attackerObjectId: attacker.id,
            ...(defenderObject ? { defenderObjectId: defenderObject.id } : { defenderId: defenderPlayer!.id }),
            incomingAttackProfileId: incomingAttackProfile.id,
            defenseProfileIds: availableDefenseProfiles.map((profile) => profile.id),
            ...(requiredDefenseProfile ? { requiredDefenseProfileId: requiredDefenseProfile.id } : {}),
            sourceAbilityId: 'mw.defense.choice',
            ...(actionCost ? { actionCost } : {}),
            allowCounterstrikeOpportunity,
            removeGuardAfterMelee,
            ...(isCounterstrike ? { isCounterstrike: true } : {}),
            ...(counterstrikeSourceObjectId ? { counterstrikeSourceObjectId } : {}),
        },
        sourceCommandType,
        timestamp,
    };
}

function createMageDefenseAvailableEvent(
    core: MageWarsCore,
    sourceCommandType: string,
    attackerId: PlayerId,
    defenderId: PlayerId,
    incomingAttackProfileId: string,
    actionCost: 'normal' | 'none',
    timestamp: number,
    spellCardId?: number,
): MageWarsEvent | undefined {
    const defender = core.players[defenderId];
    if (!defender) return undefined;
    const defenseProfiles = getMageWarsPlayerDefenseProfiles(core, defender)
        .filter((profile) => isMageWarsPlayerDefenseProfileReady(defender, profile))
        .filter((profile) => !isMageWarsDefenseDisabledByStatus(defender) || profile.ignoresStatus === true);
    if (defenseProfiles.length === 0) return undefined;
    const requiredDefenseProfile = defenseProfiles.find(isMageWarsObjectDefenseProfileAutomatic);
    const availableDefenseProfiles = requiredDefenseProfile
        ? [requiredDefenseProfile]
        : defenseProfiles;

    return {
        type: MAGE_WARS_EVENTS.DEFENSE_AVAILABLE,
        payload: {
            ownerId: defender.id,
            attackerId,
            defenderId: defender.id,
            incomingAttackProfileId,
            defenseProfileIds: availableDefenseProfiles.map((profile) => profile.id),
            ...(requiredDefenseProfile ? { requiredDefenseProfileId: requiredDefenseProfile.id } : {}),
            sourceAbilityId: 'mw.defense.choice',
            actionCost,
            allowCounterstrikeOpportunity: false,
            removeGuardAfterMelee: false,
            ...(spellCardId === undefined ? {} : { spellCardId }),
        },
        sourceCommandType,
        timestamp,
    };
}

export interface MageWarsObjectAttackResolutionParams {
    state: MatchState<MageWarsCore>;
    sourceCommandType: string;
    timestamp: number;
    random: RandomFn;
    attackerObjectId?: string;
    attackerPlayerId?: PlayerId;
    effectSourceObjectId?: string;
    attackProfileId: string;
    targetPlayerId?: PlayerId;
    targetObjectId?: string;
    actionCost?: 'normal' | 'none';
    allowDefenseOpportunity?: boolean;
    allowCounterstrikeOpportunity?: boolean;
    removeGuardAfterMelee?: boolean;
    counterstrikeSourceObjectId?: string;
    isCounterstrike?: boolean;
    /** 防御交互或响应 frame 恢复时，攻击前置费用已经在首次声明时处理。 */
    skipPreDefenseEffects?: boolean;
    /** 攻击前费用 Opportunity 结算后继续攻击时，只跳过费用，不跳过隐藏响应和防御窗口。 */
    skipPreAttackManaCosts?: boolean;
    skipEnchantmentRevealWindow?: boolean;
    /** 反转攻击继续结算时，保留原攻击已声明的 profile。 */
    attackProfileOverride?: MageWarsObjectAttackProfile;
    /** 攻击逆转允许原攻击来源成为目标，即使它不是原攻击 profile 的合法目标。 */
    ignoreTargetLegality?: boolean;
    /** 战斗怒火追加攻击本身不能再次触发战斗怒火。 */
    skipBattleFury?: boolean;
}

export function resolveMageWarsObjectAttackEvents(
    params: MageWarsObjectAttackResolutionParams,
): MageWarsEvent[] {
    const {
        state,
        sourceCommandType,
        timestamp,
        random,
        attackerObjectId,
        attackerPlayerId,
        effectSourceObjectId,
        attackProfileId,
        targetPlayerId,
        targetObjectId,
        actionCost,
        allowDefenseOpportunity = true,
        allowCounterstrikeOpportunity = true,
        removeGuardAfterMelee = true,
        counterstrikeSourceObjectId,
        isCounterstrike = false,
        skipPreDefenseEffects = false,
        skipPreAttackManaCosts = false,
        attackProfileOverride,
        ignoreTargetLegality = false,
        skipBattleFury = false,
    } = params;
    const attacker = attackerObjectId ? getArenaObject(state.core, attackerObjectId) : undefined;
    const attackerPlayer = attackerPlayerId ? state.core.players[attackerPlayerId] : undefined;
    const effectSource = (effectSourceObjectId ? getArenaObject(state.core, effectSourceObjectId) : undefined) ?? attacker;
    const attackerZoneId = attackerPlayer ? attackerPlayer.mageZoneId : attacker?.zoneId;
    const attackerOwnerId = attackerPlayer ? attackerPlayer.id : attacker?.ownerId;
    const attackerSourceSpellCardId = effectSource?.sourceSpellCardId;
    const attackProfile = attackerProfileOrOverride(effectSource, attackProfileId, attackProfileOverride);
    const target = resolveObjectAttackTarget(state.core, { targetPlayerId, targetObjectId });
    if ((!attacker && !attackerPlayer) || !attackerZoneId || attackerOwnerId === undefined || !attackProfile || !target) return [];
    const hasTemporaryUnavoidable = attackProfile.rangeKind === 'melee'
        && (attacker ? hasTemporaryNextMeleeUnavoidable(attacker) : false);
    const attackUnavoidable = isMageWarsObjectAttackUnavoidable(attackProfile) || hasTemporaryUnavoidable;
    const targetObject = target.targetObjectId ? getArenaObject(state.core, target.targetObjectId) : undefined;
    if (targetObject && attacker && !ignoreTargetLegality && !isMageWarsObjectAttackTargetAllowed(attacker, attackProfile, targetObject, state.core)) return [];
    if (!isMageWarsObjectAttackTargetInRange(state.core, attackerZoneId, target.zoneId, attackProfile)) {
        return [];
    }
    if (!params.skipEnchantmentRevealWindow && !skipPreDefenseEffects && !skipPreAttackManaCosts) {
        const { state: _state, random: _random, ...continuation } = params;
        const window = createMageWarsRevealWindowEvent(state, {
            continuation: { kind: 'object-attack', params: continuation },
            objectIds: [...(attacker ? [attacker.id] : []), ...(targetObject ? [targetObject.id] : [])],
            playerIds: [...(attackerPlayer ? [attackerPlayer.id] : []), ...(targetPlayerId ? [targetPlayerId] : [])],
            zoneIds: [attackerZoneId, target.zoneId], passedObjectIds: [],
        });
        if (window) return [window];
    }
    const counterstrikeGuardRemoval = isCounterstrike && attacker
        ? createArenaObjectAttackGuardRemovalAvailableEvent(
            state.core, sourceCommandType, { targetObjectId: attacker.id }, 'melee', timestamp,
        )
        : undefined;
    if (
        attacker
        && target.targetPlayerId
        && !isCounterstrike
        && isMageWarsFearHelmetAttackBlocked(state.core, target.targetPlayerId, attacker.id)
    ) {
        return [];
    }

    const actionCostPayload = actionCost ? { actionCost } : {};
    if (
        attacker
        && target.targetPlayerId
        && attackProfile.rangeKind === 'melee'
        && !isCounterstrike
        && !skipPreDefenseEffects
        && !isMageWarsFearHelmetImmuneAttacker(attacker)
    ) {
        const fearHelmet = resolveMageWarsFearHelmetForMage(state.core, target.targetPlayerId);
        if (fearHelmet) {
            const effectDieResult = random.d(12);
            if (effectDieResult >= 9) {
                return [{
                    type: MAGE_WARS_EVENTS.ARENA_OBJECT_ATTACK_DECLARED,
                    payload: {
                        ownerId: attacker.ownerId,
                        attackerObjectId: attacker.id,
                        attackProfileId: attackProfile.id,
                        attackName: attackProfile.attackName,
                        targetPlayerId: target.targetPlayerId,
                        targetZoneId: target.zoneId,
                        diceResults: [],
                        effectDieResult,
                        rawEffectDieResult: effectDieResult,
                        strikeIndex: 0,
                        strikeCount: attackProfile.strikeCount,
                        baseDamage: 0,
                        ...actionCostPayload,
                    },
                    sourceCommandType,
                    timestamp,
                }, {
                    type: MAGE_WARS_EVENTS.FEAR_HELMET_TRIGGERED,
                    payload: {
                        helmetObjectId: fearHelmet.id,
                        attackerObjectId: attacker.id,
                        roundNumber: state.core.turnNumber,
                    },
                    sourceCommandType,
                    timestamp,
                }, {
                    type: MAGE_WARS_EVENTS.FEAR_HELMET_AVAILABLE,
                    payload: {
                        ownerId: fearHelmet.anchoredToPlayerId ?? fearHelmet.ownerId,
                        helmetObjectId: fearHelmet.id,
                        attackerObjectId: attacker.id,
                        targetPlayerId: target.targetPlayerId,
                        attackProfileId: attackProfile.id,
                        ...actionCostPayload,
                        allowCounterstrikeOpportunity,
                        removeGuardAfterMelee,
                        ...(counterstrikeSourceObjectId ? { counterstrikeSourceObjectId } : {}),
                        strikeIndex: 0,
                        strikeCount: attackProfile.strikeCount,
                        effectDieResult,
                    },
                    sourceCommandType,
                    timestamp,
                }];
            }
        }
    }

    const hiddenAttackReversal = !skipPreDefenseEffects
        ? resolveAttachedHiddenResponseEnchantment(
            state.core,
            targetObject
                ? { objectId: targetObject.id }
                : target.targetPlayerId
                    ? { playerId: target.targetPlayerId }
                    : {},
            'attack-reversal',
        )
        : undefined;
    const hiddenAttackReversalCardId = hiddenAttackReversal
        ? resolveMageWarsAttackReversalResponseCardId(hiddenAttackReversal)
        : undefined;
    if (hiddenAttackReversal && !hiddenAttackReversalCardId) {
        throw new Error(`Mage Wars attack reversal response object ${hiddenAttackReversal.id} has unsupported response card ${hiddenAttackReversal.sourceSpellCardId}`);
    }

    const deathMarkAttackModifier = attacker && targetObject
        ? resolveMageWarsObjectDeathMarkAttackDiceModifier(state.core, attacker, targetObject)
        : { value: 0, sourceObjectIds: [] };
    const aegisAttackDiceModifier = targetObject
        ? resolveMageWarsObjectAegisAttackDiceModifier(state.core, targetObject)
        : 0;
    const deathMarkEventPayload = deathMarkAttackModifier.value > 0
        ? {
            deathMarkDiceModifier: deathMarkAttackModifier.value,
            deathMarkSourceObjectIds: deathMarkAttackModifier.sourceObjectIds,
            deathMarkRoundNumber: state.core.turnNumber,
        }
        : {};

    const sourceAbilityId = effectSource
        ? `mw.object.${effectSource.sourceSpellCardId}.${attackProfile.id}`
        : `mw.mage.${attackProfile.id}`;
    const weakAttackDiceModifier = attackerPlayer
        ? resolveMageWarsWeakAttackDiceModifier(attackerPlayer)
        : attacker
            ? resolveMageWarsWeakAttackDiceModifier(attacker)
            : 0;
    const chargeDiceModifier = attacker ? resolveMageWarsObjectChargeDiceModifier(state.core, attacker, attackProfile) : 0;
    const meleeDiceModifier = attacker ? resolveMageWarsObjectMeleeDiceModifier(state.core, attacker, attackProfile) : 0;
    const attackDiceModifier = attacker ? resolveMageWarsObjectAttackDiceModifier(state.core, attacker) : { value: 0, sourceObjectIds: [] };
    const rangedDiceModifier = attacker && attackProfile.rangeKind === 'ranged'
        ? resolveMageWarsObjectRangedDiceModifier(state.core, attacker)
        : { value: 0, sourceObjectIds: [] };
    const bloodstrikePierceModifier = attacker ? resolveMageWarsObjectBloodstrikePierceModifier(attacker, attackProfile) : 0;
    const meleePierceModifier = attacker ? resolveMageWarsObjectMeleePierceModifier(state.core, attacker, attackProfile) : 0;
    const pierceModifier = bloodstrikePierceModifier + meleePierceModifier;
    const hasBloodstrikeVampiric = attacker ? hasMageWarsObjectBloodstrikeVampiricNextMelee(attacker, attackProfile) : false;
    const hasEnchantmentVampiric = attacker ? hasMageWarsObjectVampiricEnchantment(state.core, attacker, attackProfile) : false;
    const hasObjectVampiric = attacker ? hasMageWarsObjectVampiricTrait(attacker, attackProfile) : false;
    const hasVampiric = hasBloodstrikeVampiric || hasEnchantmentVampiric || hasObjectVampiric;
    const shouldClearBloodstrike = Boolean(attacker) && attackProfile.rangeKind === 'melee'
        && (hasBloodstrikeVampiric || bloodstrikePierceModifier > 0 || hasTemporaryUnavoidable);
    const events: MageWarsEvent[] = [];
    if (targetObject && attackUnavoidable && !hiddenAttackReversalCardId) {
        events.push(...resolveMageWarsObjectDefenseSourceObjectIds(state.core, targetObject)
            .map((sourceObjectId) => createMageWarsArenaObjectSourceConsumeAvailableEvent(
                state.core,
                sourceObjectId,
                sourceCommandType,
                timestamp,
                'mw.enchantment.block.consume',
            ))
            .filter((event): event is MageWarsEvent => Boolean(event)));
    }
    let accumulatedDamage = 0;
    let hasRolledMeleeAttackDice = false;
    let vampiricHealingDamage = 0;
    const pentagram = attacker && targetObject
        ? resolveMageWarsPentagramForObjectAttack(state.core, attacker, targetObject)
        : undefined;
    const pentagramTargetObjectIdsThisRound = new Set(
        pentagram?.pentagramRoundNumber === state.core.turnNumber
            ? pentagram.pentagramTargetObjectIdsThisRound ?? []
            : [],
    );
    const skipPreAttackCosts = skipPreDefenseEffects || skipPreAttackManaCosts;
    const mentalCalmSources = skipPreAttackCosts || isCounterstrike || !attacker
        ? []
        : resolveMageWarsObjectMentalCalmSources(state.core, attacker);
    const meleeAttackManaTaxSources = skipPreAttackCosts || targetPlayerId === undefined || !attacker
        ? []
        : resolveMageWarsObjectMeleeAttackManaTaxSources(
            state.core,
            attacker,
            targetPlayerId,
            attackProfile,
            isCounterstrike,
        );
    if (attacker && (mentalCalmSources.length > 0 || meleeAttackManaTaxSources.length > 0)) {
        return [createMageWarsArenaObjectAttackManaCostAvailableEvent(
            sourceCommandType,
            timestamp,
            attacker,
            attackProfile,
            target,
            actionCost,
            allowDefenseOpportunity,
            allowCounterstrikeOpportunity,
            removeGuardAfterMelee,
            counterstrikeSourceObjectId,
            mentalCalmSources,
            meleeAttackManaTaxSources,
        )];
    }

    if (hiddenAttackReversal && hiddenAttackReversalCardId) {
        const reversalTargetKey = targetObject?.id ?? target.targetPlayerId ?? 'target';
        const responseId = [
            'mw-attack-response',
            hiddenAttackReversal.id,
            attacker?.id ?? attackerOwnerId,
            reversalTargetKey,
            attackProfile.id,
            timestamp,
        ].join('-');
        const interactionId = `${responseId}-reveal`;
        events.push({
            type: MAGE_WARS_EVENTS.ARENA_OBJECT_ATTACK_DECLARED,
            payload: {
                ownerId: attackerOwnerId,
                ...(attacker ? { attackerObjectId: attacker.id } : {}),
                attackProfileId: attackProfile.id,
                attackName: attackProfile.attackName,
                ...(targetObject ? { targetObjectId: targetObject.id } : {}),
                ...(target.targetPlayerId ? { targetPlayerId: target.targetPlayerId } : {}),
                targetZoneId: target.zoneId,
                diceResults: [],
                strikeIndex: 0,
                strikeCount: attackProfile.strikeCount,
                baseDamage: 0,
                ...actionCostPayload,
            },
            sourceCommandType,
            timestamp,
        });
        events.push({
            type: MAGE_WARS_EVENTS.ENCHANTMENT_RESPONSE_REQUIRED,
            payload: {
                context: {
                    kind: 'attack-reversal',
                    responseId,
                    responseCardId: hiddenAttackReversalCardId,
                    responseObjectId: hiddenAttackReversal.id,
                    responseOwnerId: hiddenAttackReversal.ownerId,
                    ...(attacker ? { attackerObjectId: attacker.id } : { attackerPlayerId: attackerOwnerId }),
                    ...(targetObject ? { defenderObjectId: targetObject.id } : { defenderPlayerId: target.targetPlayerId }),
                    attackProfileId: attackProfile.id,
                    unavoidable: attackUnavoidable,
                    ...(actionCost ? { actionCost } : {}),
                    allowCounterstrikeOpportunity,
                    removeGuardAfterMelee,
                    ...(counterstrikeSourceObjectId ? { counterstrikeSourceObjectId } : {}),
                    isCounterstrike,
                    sourceCommandType,
                },
                interactionId,
                windowType: 'attack-evasion',
            },
            sourceCommandType,
            timestamp,
        });
        return events;
    }

    const dazeCarrier = attackerPlayer ?? attacker;
    if (dazeCarrier && hasMageWarsDazeStatus(dazeCarrier)) {
        const effectDieResult = random.d(12);
        if (isMageWarsDazeAttackMiss(effectDieResult)) {
            const missEvents: MageWarsEvent[] = [{
                type: MAGE_WARS_EVENTS.ARENA_OBJECT_ATTACK_DECLARED,
                payload: {
                    ownerId: attackerOwnerId,
                    ...(attacker ? { attackerObjectId: attacker.id } : {}),
                    attackProfileId: attackProfile.id,
                    attackName: attackProfile.attackName,
                    targetPlayerId: target.targetPlayerId,
                    targetObjectId: target.targetObjectId,
                    targetZoneId: target.zoneId,
                    diceResults: [],
                    effectDieResult,
                    strikeIndex: 0,
                    strikeCount: attackProfile.strikeCount,
                    baseDamage: 0,
                    ...(hasBloodstrikeVampiric ? { vampiricNextMelee: true } : {}),
                    ...(hasEnchantmentVampiric || hasObjectVampiric ? { vampiric: true } : {}),
                    ...(pierceModifier > 0 ? { pierceModifier } : {}),
                    ...deathMarkEventPayload,
                    ...actionCostPayload,
                },
                sourceCommandType,
                timestamp,
            }, {
                type: MAGE_WARS_EVENTS.ATTACK_MISSED,
                payload: {
                    ...(attackerPlayer ? { attackerId: attackerPlayer.id } : {}),
                    ...(attacker ? { attackerObjectId: attacker.id } : {}),
                    targetPlayerId: target.targetPlayerId,
                    targetObjectId: target.targetObjectId,
                    sourceAbilityId,
                    statusTokenId: STATUS_TOKEN_IDS.DAZE,
                    effectDieResult,
                },
                sourceCommandType,
                timestamp,
            }];
            const counterstrikeEvent = attacker && allowCounterstrikeOpportunity
                ? createCounterstrikeAvailableEvent(
                    state.core,
                    sourceCommandType,
                    attacker,
                    target,
                    attackProfile,
                    0,
                    timestamp,
                )
                : undefined;
            const guardRemovedEvent = removeGuardAfterMelee
                ? createArenaObjectAttackGuardRemovalAvailableEvent(
                    state.core,
                    sourceCommandType,
                    target,
                    attackProfile.rangeKind,
                    timestamp,
                )
                : undefined;
            return [
                ...missEvents,
                ...(attacker && shouldClearBloodstrike ? [createArenaObjectAttackTemporaryTraitsClearAvailableEvent(
                    sourceCommandType,
                    attacker,
                    timestamp,
                )] : []),
                ...(counterstrikeEvent ? [counterstrikeEvent] : []),
                ...(!counterstrikeEvent && guardRemovedEvent ? [guardRemovedEvent] : []),
                ...(counterstrikeGuardRemoval ? [counterstrikeGuardRemoval] : []),
                ...(counterstrikeSourceObjectId
                    ? [createMageWarsCounterstrikeSourceConsumeAvailableEvent(
                        state.core,
                        counterstrikeSourceObjectId,
                        sourceCommandType,
                        timestamp,
                    )].filter((event): event is MageWarsEvent => Boolean(event))
                    : []),
            ];
        }
    }

    const immunity = resolveMageWarsDamageTypeImmunity(attackProfile.damageTypes, target);
    if (immunity.immune) {
        const immunityEvents: MageWarsEvent[] = [{
            type: MAGE_WARS_EVENTS.ARENA_OBJECT_ATTACK_DECLARED,
            payload: {
                ownerId: attackerOwnerId,
                ...(attacker ? { attackerObjectId: attacker.id } : {}),
                attackProfileId: attackProfile.id,
                attackName: attackProfile.attackName,
                targetPlayerId: target.targetPlayerId,
                targetObjectId: target.targetObjectId,
                targetZoneId: target.zoneId,
                diceResults: [],
                strikeIndex: 0,
                strikeCount: attackProfile.strikeCount,
                baseDamage: 0,
                ...(hasBloodstrikeVampiric ? { vampiricNextMelee: true } : {}),
                ...(hasEnchantmentVampiric || hasObjectVampiric ? { vampiric: true } : {}),
                    ...(pierceModifier > 0 ? { pierceModifier } : {}),
                ...deathMarkEventPayload,
                ...actionCostPayload,
            },
            sourceCommandType,
            timestamp,
        }, {
            type: MAGE_WARS_EVENTS.ATTACK_MISSED,
            payload: {
                ...(attackerPlayer ? { attackerId: attackerPlayer.id } : {}),
                ...(attacker ? { attackerObjectId: attacker.id } : {}),
                targetPlayerId: target.targetPlayerId,
                targetObjectId: target.targetObjectId,
                sourceAbilityId,
                immunityDamageTypes: immunity.matchedTypes,
            },
            sourceCommandType,
            timestamp,
        }];
        const counterstrikeEvent = attacker && allowCounterstrikeOpportunity
            ? createCounterstrikeAvailableEvent(
                state.core,
                sourceCommandType,
                attacker,
                target,
                attackProfile,
                0,
                timestamp,
            )
            : undefined;
        const guardRemovedEvent = removeGuardAfterMelee
            ? createArenaObjectAttackGuardRemovalAvailableEvent(
                state.core,
                sourceCommandType,
                target,
                attackProfile.rangeKind,
                timestamp,
            )
            : undefined;
        return [
            ...immunityEvents,
            ...(attacker && shouldClearBloodstrike ? [createArenaObjectAttackTemporaryTraitsClearAvailableEvent(
                sourceCommandType,
                attacker,
                timestamp,
            )] : []),
            ...(counterstrikeEvent ? [counterstrikeEvent] : []),
            ...(!counterstrikeEvent && guardRemovedEvent ? [guardRemovedEvent] : []),
            ...(counterstrikeGuardRemoval ? [counterstrikeGuardRemoval] : []),
            ...(counterstrikeSourceObjectId
                ? [createMageWarsCounterstrikeSourceConsumeAvailableEvent(
                    state.core,
                    counterstrikeSourceObjectId,
                    sourceCommandType,
                    timestamp,
                )].filter((event): event is MageWarsEvent => Boolean(event))
                : []),
        ];
    }

    const hiddenBlock = Object.values(state.core.objects).find((object) => object.kind === 'enchantment'
        && object.sourceSpellCardId === 1806 && object.revealed !== true
        && (targetObject ? object.anchoredToObjectId === targetObject.id : object.anchoredToPlayerId === targetPlayerId));
    if (allowDefenseOpportunity && hiddenBlock) {
        const cost = resolveMageWarsEnchantmentRevealManaCost(state.core, hiddenBlock);
        const canReveal = !attackUnavoidable && cost !== undefined && (state.core.players[hiddenBlock.ownerId]?.mana ?? 0) >= cost;
        if (canReveal) {
            const { state: _state, random: _random, ...continuation } = params;
            return [{ type: MAGE_WARS_EVENTS.ENCHANTMENT_REVEAL_WINDOW, payload: { objectId: hiddenBlock.id, ownerId: hiddenBlock.ownerId,
                context: { continuation: { kind: 'object-attack', params: { ...continuation, skipPreAttackManaCosts: true, skipEnchantmentRevealWindow: true } },
                    objectIds: [], playerIds: [], zoneIds: [], passedObjectIds: [hiddenBlock.id], mandatoryPayment: true } }, sourceCommandType, timestamp }];
        }
        const blockEvents: MageWarsEvent[] = canReveal ? [
            { type: MAGE_WARS_EVENTS.MANA_SPENT, payload: { playerId: hiddenBlock.ownerId, amount: cost, sourceAbilityId: 'mw.spell.1806.reveal', spellCardId: 1806 }, sourceCommandType, timestamp },
            { type: MAGE_WARS_EVENTS.ENCHANTMENT_REVEALED, payload: { objectId: hiddenBlock.id, sourceSpellCardId: 1806 }, sourceCommandType, timestamp },
        ] : [{ type: MAGE_WARS_EVENTS.ARENA_OBJECT_DEFEATED, payload: { objectId: hiddenBlock.id, ownerId: hiddenBlock.ownerId, sourceAbilityId: 'mw.spell.1806.block', spellCardId: 1806 }, sourceCommandType, timestamp }];
        const objects = { ...state.core.objects };
        if (canReveal) objects[hiddenBlock.id] = { ...hiddenBlock, revealed: true };
        else delete objects[hiddenBlock.id];
        return [...blockEvents, ...resolveMageWarsObjectAttackEvents({ ...params, state: { ...state, core: { ...state.core, objects } }, skipEnchantmentRevealWindow: true, skipPreAttackManaCosts: true })];
    }

    const defenseAvailableEvent = allowDefenseOpportunity && attacker
        ? createDefenseAvailableEvent(
            state.core,
            sourceCommandType,
            attacker,
            target,
            attackProfile,
            actionCost,
            allowCounterstrikeOpportunity,
            removeGuardAfterMelee,
            counterstrikeSourceObjectId,
            timestamp,
            isCounterstrike,
            attackUnavoidable,
        )
        : undefined;
    if (defenseAvailableEvent) return [defenseAvailableEvent];

    for (let strikeIndex = 0; strikeIndex < attackProfile.strikeCount; strikeIndex += 1) {
        const damageTypeAdjustment = resolveMageWarsDamageTypeAdjustment(attackProfile.damageTypes, target);
        const targetTraitBonus = resolveMageWarsTargetTraitAttackBonus({
            spellCardId: attackerSourceSpellCardId ?? 0,
            attackOrTraitLine: attackProfile.line,
        }, target);
        const mageEquipmentAttackDiceModifier = attacker?.kind === 'equipment' && attacker.anchoredToPlayerId
            ? resolveMageWarsMageEquipmentAttackDiceModifier(
                state.core,
                attacker.anchoredToPlayerId,
                attackProfile.damageTypes,
                attackProfile.rangeKind,
            )
            : { value: 0, sourceObjectIds: [] };
        const bloodthirstDiceModifier = attacker
            ? resolveMageWarsObjectBloodthirstDiceModifier(
                state.core,
                attacker,
                attackProfile,
                target,
                strikeIndex,
            )
            : 0;
        const diceCount = resolveMageWarsModifiedAttackDiceCount(
            attackProfile.diceCount + weakAttackDiceModifier + chargeDiceModifier + meleeDiceModifier + bloodthirstDiceModifier
                + attackDiceModifier.value + rangedDiceModifier.value + deathMarkAttackModifier.value + aegisAttackDiceModifier
                + mageEquipmentAttackDiceModifier.value + targetTraitBonus,
            damageTypeAdjustment,
        );
        const roll = summarizeMageWarsAttackDice(rollMageWarsAttackDice(random, diceCount));
        const diceResults = roll.values;
        if (attackProfile.rangeKind === 'melee' && diceResults.length > 0) {
            hasRolledMeleeAttackDice = true;
        }
        const hasEffectDie = effectSource ? hasMageWarsObjectAttackEffectDie(effectSource, attackProfile.id) : false;
        const rawEffectDieResult = hasEffectDie ? random.d(12) : undefined;
        const effectDieResult = rawEffectDieResult === undefined
            ? undefined
            : rawEffectDieResult
                + damageTypeAdjustment.effectDieModifier
                + mageEquipmentAttackDiceModifier.value + targetTraitBonus;
        const baseDamage = roll.total;
        const damageEvents = createDamageCalculation({
            state,
            source: { playerId: attackerOwnerId, abilityId: sourceAbilityId },
            target: { playerId: target.targetId },
            baseDamage,
            autoCollectTokens: false,
            autoCollectStatus: false,
            autoCollectBonusDamage: false,
            damageScope: 'attack',
            additionalModifiers: [
                ...createMageWarsObjectArmorDamageModifiers(target, {
                    pierce: attackProfile.pierce + pierceModifier,
                    normalDamage: roll.normal,
                }),
                ...createMageWarsMageEquipmentArmorDamageModifiers(state.core, target, {
                    pierce: attackProfile.pierce + pierceModifier,
                    normalDamage: roll.normal,
                }),
            ],
            timestamp,
        }).toEvents() as MageWarsEvent[];
        const damageAmount = damageEvents.reduce((total, event) => {
            if (event.type !== 'DAMAGE_DEALT') return total;
            return total + (event.payload.actualDamage ?? event.payload.amount);
        }, 0);

        events.push({
            type: MAGE_WARS_EVENTS.ARENA_OBJECT_ATTACK_DECLARED,
            payload: {
                ownerId: attackerOwnerId,
                ...(attacker ? { attackerObjectId: attacker.id } : {}),
                attackProfileId: attackProfile.id,
                attackName: attackProfile.attackName,
                targetPlayerId: target.targetPlayerId,
                targetObjectId: target.targetObjectId,
                targetZoneId: target.zoneId,
                diceResults,
                diceCritical: roll.critical,
                ...(effectDieResult === undefined ? {} : {
                    effectDieResult,
                    rawEffectDieResult,
                }),
                strikeIndex,
                strikeCount: attackProfile.strikeCount,
                baseDamage,
                ...(attackDiceModifier.value !== 0 ? {
                    attackDiceModifier: attackDiceModifier.value,
                    attackDiceModifierSourceObjectIds: attackDiceModifier.sourceObjectIds,
                } : {}),
                ...(rangedDiceModifier.value !== 0 ? {
                    rangedDiceModifier: rangedDiceModifier.value,
                    rangedDiceModifierSourceObjectIds: rangedDiceModifier.sourceObjectIds,
                } : {}),
                ...(chargeDiceModifier > 0 ? { chargeDiceModifier } : {}),
                ...(meleeDiceModifier > 0 ? { meleeDiceModifier } : {}),
                ...(bloodthirstDiceModifier > 0 ? { bloodthirstDiceModifier } : {}),
                ...(hasBloodstrikeVampiric ? { vampiricNextMelee: true } : {}),
                ...(hasEnchantmentVampiric || hasObjectVampiric ? { vampiric: true } : {}),
                ...(pierceModifier > 0 ? { pierceModifier } : {}),
                ...deathMarkEventPayload,
                ...actionCostPayload,
            },
            sourceCommandType,
            timestamp,
        });
        events.push(...damageEvents);

        if (
            pentagram
            && attacker
            && targetObject
            && damageAmount > 0
            && pentagramTargetObjectIdsThisRound.size < 2
            && !pentagramTargetObjectIdsThisRound.has(targetObject.id)
        ) {
            events.push({
                type: MAGE_WARS_EVENTS.AREA_CONJURATION_MANA_GAINED,
                payload: {
                    objectId: pentagram.id,
                    attackerObjectId: attacker.id,
                    targetObjectId: targetObject.id,
                    amount: 1,
                    roundNumber: state.core.turnNumber,
                },
                sourceCommandType,
                timestamp,
            });
            pentagramTargetObjectIdsThisRound.add(targetObject.id);
        }

        const manaDrain = effectSource && strikeIndex === 0 && damageAmount > 0
            ? resolveMageWarsObjectAttackManaDrain(effectSource, attackProfile.id)
            : 0;
        const targetController = state.core.players[target.ownerId];
        if (targetController && manaDrain > 0) {
            events.push({
                type: MAGE_WARS_EVENTS.ARENA_OBJECT_ATTACK_MANA_DRAIN_AVAILABLE,
                payload: {
                    playerId: targetController.id,
                    sourcePlayerId: attackerOwnerId,
                    requestedAmount: manaDrain,
                    sourceAbilityId,
                    ...(attackerSourceSpellCardId === undefined ? {} : { spellCardId: attackerSourceSpellCardId }),
                    targetPlayerId: target.targetPlayerId,
                    targetObjectId: target.targetObjectId,
                },
                sourceCommandType,
                timestamp,
            });
        }

        const resolvedTargetObject = target.targetObjectId
            ? getArenaObject(state.core, target.targetObjectId)
            : undefined;
        if (effectDieResult !== undefined && effectSource) {
            const statusEffects = resolveMageWarsObjectAttackStatusTokenEffects(
                effectSource,
                attackProfile.id,
                effectDieResult,
            )
            .filter((statusEffect) => (
                !resolvedTargetObject
                || canMageWarsStatusTokenAffectArenaObject(statusEffect.statusTokenId, resolvedTargetObject)
            ));
            for (const statusEffect of statusEffects) {
                events.push({
                    type: MAGE_WARS_EVENTS.ARENA_OBJECT_ATTACK_STATUS_EFFECT_AVAILABLE,
                    payload: {
                        sourcePlayerId: attackerOwnerId,
                        targetPlayerId: target.targetPlayerId,
                        targetObjectId: target.targetObjectId,
                        statusTokenId: statusEffect.statusTokenId,
                        amount: statusEffect.amount,
                        ...(isCounterstrike ? { deferActionEndRemoval: true } : {}),
                        sourceAbilityId,
                        ...(attackerSourceSpellCardId === undefined ? {} : { spellCardId: attackerSourceSpellCardId }),
                        effectDieResult,
                    },
                    sourceCommandType,
                    timestamp,
                });
            }
        }

        accumulatedDamage += damageAmount;
        if (hasVampiric) {
            vampiricHealingDamage += damageAmount;
        }
        const defeatEvent = createArenaObjectAttackDefeatAvailableEvent(
            sourceCommandType,
            {
                ownerId: attackerOwnerId,
                ...(attacker ? { id: attacker.id } : {}),
                ...(attackerSourceSpellCardId === undefined ? {} : { sourceSpellCardId: attackerSourceSpellCardId }),
            },
            sourceAbilityId,
            target,
            accumulatedDamage,
            timestamp,
        );
        if (defeatEvent) {
            events.push(defeatEvent);
            break;
        }
    }

    const barrierTargetPlayerId = target.targetPlayerId ?? target.ownerId;
    if (
        barrierTargetPlayerId
        && attackProfile.rangeKind === 'melee'
        && hasRolledMeleeAttackDice
        && target.damage + accumulatedDamage < target.life
    ) {
        events.push(...createMageWarsDamageBarrierEvents(
            state,
            sourceCommandType,
            timestamp,
            random,
            barrierTargetPlayerId,
            attackerPlayer?.id,
            attacker?.id,
            target.targetObjectId,
        ));
    }

    if (hasVampiric && vampiricHealingDamage > 0 && attacker) {
        const vampiricSpellCardId = hasBloodstrikeVampiric
            ? BLOODSTRIKE_SPELL_CARD_ID
            : hasEnchantmentVampiric
                ? VAMPIRIC_ENCHANTMENT_SPELL_CARD_ID
                : attacker.sourceSpellCardId;
        const vampiricSourceAbilityId = hasBloodstrikeVampiric
            ? BLOODSTRIKE_SPELL_SOURCE_ID
            : hasEnchantmentVampiric
                ? VAMPIRIC_ENCHANTMENT_SOURCE_ID
                : sourceAbilityId;
        events.push({
            type: MAGE_WARS_EVENTS.ARENA_OBJECT_ATTACK_VAMPIRIC_HEALING_AVAILABLE,
            payload: {
                playerId: attacker.ownerId,
                attackerObjectId: attacker.id,
                spellCardId: vampiricSpellCardId,
                sourceAbilityId: vampiricSourceAbilityId,
                damagedTargetPlayerId: target.targetPlayerId,
                damagedTargetObjectId: target.targetObjectId,
                healing: vampiricHealingDamage,
            },
            sourceCommandType,
            timestamp,
        });
    }
    if (attacker && shouldClearBloodstrike) {
        events.push(createArenaObjectAttackTemporaryTraitsClearAvailableEvent(
            sourceCommandType,
            attacker,
            timestamp,
        ));
    }

    const counterstrikeEvent = attacker && allowCounterstrikeOpportunity
        ? createCounterstrikeAvailableEvent(
            state.core,
            sourceCommandType,
            attacker,
            target,
            attackProfile,
            accumulatedDamage,
            timestamp,
        )
        : undefined;
    const guardRemovedEvent = removeGuardAfterMelee
        ? createArenaObjectAttackGuardRemovalAvailableEvent(
            state.core,
            sourceCommandType,
            target,
            attackProfile.rangeKind,
            timestamp,
        )
        : undefined;
    const battleFuryAvailable = !skipBattleFury
        && !isCounterstrike
        && Boolean(attacker)
        && attackProfile.rangeKind === 'melee'
        && attacker!.temporaryTraits?.battleFuryRoundNumber === state.core.turnNumber;
    return [
        ...events,
        ...(attacker && battleFuryAvailable ? [{
            type: MAGE_WARS_EVENTS.BATTLE_FURY_AVAILABLE,
            payload: {
                ownerId: attacker.ownerId,
                attackerObjectId: attacker.id,
                sourceAbilityId: 'mw.spell.3416.battle-fury',
                spellCardId: 3416,
                roundNumber: state.core.turnNumber,
            },
            sourceCommandType,
            timestamp,
        } satisfies MageWarsEvent] : []),
        ...(counterstrikeEvent ? [counterstrikeEvent] : []),
        ...(!counterstrikeEvent && guardRemovedEvent ? [guardRemovedEvent] : []),
        ...(counterstrikeGuardRemoval ? [counterstrikeGuardRemoval] : []),
        ...(counterstrikeSourceObjectId
            ? [createMageWarsCounterstrikeSourceConsumeAvailableEvent(
                state.core,
                counterstrikeSourceObjectId,
                sourceCommandType,
                timestamp,
            )].filter((event): event is MageWarsEvent => Boolean(event))
            : []),
    ];
}

export interface MageWarsArenaObjectDefenseResolutionParams {
    state: MatchState<MageWarsCore>;
    sourceCommandType: string;
    timestamp: number;
    random: RandomFn;
    defenderObjectId: string;
    defenseProfileId: string;
}

export function resolveMageWarsArenaObjectDefenseEvents(
    params: MageWarsArenaObjectDefenseResolutionParams,
): MageWarsEvent[] {
    const {
        state,
        sourceCommandType,
        timestamp,
        random,
        defenderObjectId,
        defenseProfileId,
    } = params;
    const defender = getArenaObject(state.core, defenderObjectId);
    const defenseProfile = defender
        ? getMageWarsObjectDefenseProfile(defender, defenseProfileId, state.core)
        : undefined;
    if (!defender || !defenseProfile) return [];
    if (isMageWarsObjectDefenseProfileAutomatic(defenseProfile)) return [];

    const rawEffectDieResult = random.d(12);
    const defenseDieModifier = resolveMageWarsDefenseDieModifier(defender);
    const modifiedEffectDieResult = rawEffectDieResult + defenseDieModifier;
    return [{
        type: MAGE_WARS_EVENTS.ARENA_OBJECT_DEFENSE_ROLLED,
        payload: {
            ownerId: defender.ownerId,
            defenderObjectId: defender.id,
            defenseProfileId: defenseProfile.id,
            defenseMinRoll: defenseProfile.minRoll,
            usesPerRound: defenseProfile.usesPerRound,
            rawEffectDieResult,
            defenseDieModifier,
            modifiedEffectDieResult,
            success: modifiedEffectDieResult >= defenseProfile.minRoll,
        },
        sourceCommandType,
        timestamp,
    }];
}

export interface MageWarsMageDefenseResolutionParams {
    state: MatchState<MageWarsCore>;
    sourceCommandType: string;
    timestamp: number;
    random: RandomFn;
    defenderId: PlayerId;
    defenseProfileId: string;
}

export function resolveMageWarsMageDefenseEvents(
    params: MageWarsMageDefenseResolutionParams,
): MageWarsEvent[] {
    const {
        state,
        sourceCommandType,
        timestamp,
        random,
        defenderId,
        defenseProfileId,
    } = params;
    const defender = state.core.players[defenderId];
    const defenseProfile = defender
        ? getMageWarsPlayerDefenseProfile(state.core, defender, defenseProfileId)
        : undefined;
    if (!defender || !defenseProfile || !isMageWarsPlayerDefenseProfileReady(defender, defenseProfile)) return [];
    if (isMageWarsObjectDefenseProfileAutomatic(defenseProfile)) return [];

    const rawEffectDieResult = random.d(12);
    const defenseDieModifier = resolveMageWarsDefenseDieModifier(defender);
    const modifiedEffectDieResult = rawEffectDieResult + defenseDieModifier;
    return [{
        type: MAGE_WARS_EVENTS.MAGE_DEFENSE_ROLLED,
        payload: {
            ownerId: defender.id,
            defenderId: defender.id,
            defenseProfileId: defenseProfile.id,
            defenseMinRoll: defenseProfile.minRoll,
            usesPerRound: defenseProfile.usesPerRound,
            rawEffectDieResult,
            defenseDieModifier,
            modifiedEffectDieResult,
            success: modifiedEffectDieResult >= defenseProfile.minRoll,
        },
        sourceCommandType,
        timestamp,
    }];
}

export interface MageWarsBasicAttackResolutionParams {
    state: MatchState<MageWarsCore>;
    sourceCommandType: string;
    timestamp: number;
    random: RandomFn;
    attackerId: PlayerId;
    defenderId: PlayerId;
    skipFearHelmet?: boolean;
    skipEnchantmentRevealWindow?: boolean;
    skipPreDefenseEffects?: boolean;
    allowDefenseOpportunity?: boolean;
    actionCost?: 'normal' | 'none';
    attackDiceCountOverride?: number;
}

function resolveMageWarsBasicAttackFearHelmetEvents(
    params: MageWarsBasicAttackResolutionParams,
): MageWarsEvent[] {
    const { state, sourceCommandType, timestamp, random, attackerId, defenderId } = params;
    const defender = state.core.players[defenderId];
    if (!defender || isMageWarsFearHelmetAttackBlocked(state.core, defenderId, attackerId)) return [];

    const fearHelmet = resolveMageWarsFearHelmetForMage(state.core, defenderId);
    if (!fearHelmet) return [];

    const effectDieResult = random.d(12);
    if (effectDieResult < 9) return [];

    return [{
        type: MAGE_WARS_EVENTS.ATTACK_DECLARED,
        payload: {
            attackerId,
            defenderId,
            diceResults: [],
            effectDieResult,
            baseDamage: 0,
        },
        sourceCommandType,
        timestamp,
    }, {
        type: MAGE_WARS_EVENTS.FEAR_HELMET_TRIGGERED,
        payload: {
            helmetObjectId: fearHelmet.id,
            attackerId,
            roundNumber: state.core.turnNumber,
        },
        sourceCommandType,
        timestamp,
    }, {
        type: MAGE_WARS_EVENTS.FEAR_HELMET_AVAILABLE,
        payload: {
            ownerId: fearHelmet.anchoredToPlayerId ?? fearHelmet.ownerId,
            helmetObjectId: fearHelmet.id,
            attackerId,
            targetPlayerId: defenderId,
            attackProfileId: 'mage-basic-melee',
            allowCounterstrikeOpportunity: false,
            removeGuardAfterMelee: false,
            strikeIndex: 0,
            strikeCount: 1,
            effectDieResult,
        },
        sourceCommandType,
        timestamp,
    }];
}

export function resolveMageWarsBasicAttackEvents(
    params: MageWarsBasicAttackResolutionParams,
): MageWarsEvent[] {
    const {
        state,
        sourceCommandType,
        timestamp,
        random,
        attackerId,
        defenderId,
        skipFearHelmet = false,
    } = params;
    const attacker = state.core.players[attackerId];
    const defender = state.core.players[defenderId];
    if (!attacker || !defender) return [];
    if (!params.skipEnchantmentRevealWindow && !skipFearHelmet) {
        const { state: _state, random: _random, ...continuation } = params;
        const window = createMageWarsRevealWindowEvent(state, {
            continuation: { kind: 'basic-attack', params: continuation },
            objectIds: [], playerIds: [attackerId, defenderId],
            zoneIds: [attacker.mageZoneId, defender.mageZoneId], passedObjectIds: [],
        });
        if (window) return [window];
    }

    if (!skipFearHelmet) {
        const fearHelmetEvents = resolveMageWarsBasicAttackFearHelmetEvents(params);
        if (fearHelmetEvents.length > 0) return fearHelmetEvents;
    }

    const hiddenAttackReversal = !params.skipPreDefenseEffects
        ? resolveAttachedHiddenResponseEnchantment(state.core, { playerId: defenderId }, 'attack-reversal')
        : undefined;
    const hiddenAttackReversalCardId = hiddenAttackReversal
        ? resolveMageWarsAttackReversalResponseCardId(hiddenAttackReversal)
        : undefined;
    if (hiddenAttackReversal && !hiddenAttackReversalCardId) {
        throw new Error(`Mage Wars attack reversal response object ${hiddenAttackReversal.id} has unsupported response card ${hiddenAttackReversal.sourceSpellCardId}`);
    }
    if (hiddenAttackReversal && hiddenAttackReversalCardId) {
        const responseId = [
            'mw-attack-response',
            hiddenAttackReversal.id,
            attacker.id,
            defender.id,
            'mage-basic-melee',
            timestamp,
        ].join('-');
        const interactionId = `${responseId}-reveal`;
        return [{
            type: MAGE_WARS_EVENTS.ATTACK_DECLARED,
            payload: {
                attackerId: attacker.id,
                defenderId: defender.id,
                diceResults: [],
                baseDamage: 0,
            },
            sourceCommandType,
            timestamp,
        }, {
            type: MAGE_WARS_EVENTS.ENCHANTMENT_RESPONSE_REQUIRED,
            payload: {
                context: {
                    kind: 'attack-reversal',
                    responseId,
                    responseCardId: hiddenAttackReversalCardId,
                    responseObjectId: hiddenAttackReversal.id,
                    responseOwnerId: hiddenAttackReversal.ownerId,
                    attackerPlayerId: attacker.id,
                    defenderPlayerId: defender.id,
                    attackProfileId: 'mage-basic-melee',
                    unavoidable: false,
                    allowCounterstrikeOpportunity: false,
                    removeGuardAfterMelee: false,
                    isCounterstrike: false,
                    sourceCommandType,
                },
                interactionId,
                windowType: 'attack-evasion',
            },
            sourceCommandType,
            timestamp,
        }];
    }

    if (!skipFearHelmet && params.allowDefenseOpportunity !== false) {
        const block = Object.values(state.core.objects).find((object) => object.kind === 'enchantment'
            && object.sourceSpellCardId === 1806 && object.revealed !== true && object.anchoredToPlayerId === defenderId);
        if (block) {
            const cost = resolveMageWarsEnchantmentRevealManaCost(state.core, block);
            const canReveal = cost !== undefined && (state.core.players[block.ownerId]?.mana ?? 0) >= cost;
            if (canReveal) {
                const { state: _state, random: _random, ...continuation } = params;
                return [{ type: MAGE_WARS_EVENTS.ENCHANTMENT_REVEAL_WINDOW, payload: { objectId: block.id, ownerId: block.ownerId,
                    context: { continuation: { kind: 'basic-attack', params: { ...continuation, skipEnchantmentRevealWindow: true } },
                        objectIds: [], playerIds: [], zoneIds: [], passedObjectIds: [block.id], mandatoryPayment: true } }, sourceCommandType, timestamp }];
            }
            const blockEvents: MageWarsEvent[] = canReveal ? [
                { type: MAGE_WARS_EVENTS.MANA_SPENT, payload: { playerId: block.ownerId, amount: cost, sourceAbilityId: 'mw.spell.1806.reveal', spellCardId: 1806 }, sourceCommandType, timestamp },
                { type: MAGE_WARS_EVENTS.ENCHANTMENT_REVEALED, payload: { objectId: block.id, sourceSpellCardId: 1806 }, sourceCommandType, timestamp },
            ] : [{ type: MAGE_WARS_EVENTS.ARENA_OBJECT_DEFEATED, payload: { objectId: block.id, ownerId: block.ownerId, sourceAbilityId: 'mw.spell.1806.block', spellCardId: 1806 }, sourceCommandType, timestamp }];
            const objects = { ...state.core.objects };
            if (canReveal) objects[block.id] = { ...block, revealed: true };
            else delete objects[block.id];
            return [...blockEvents, ...resolveMageWarsBasicAttackEvents({ ...params, state: { ...state, core: { ...state.core, objects } }, skipEnchantmentRevealWindow: true })];
        }
        const defenseAvailable = createMageDefenseAvailableEvent(state.core, sourceCommandType, attackerId, defenderId,
            'mage-basic-melee', 'normal', timestamp);
        if (defenseAvailable) return [defenseAvailable];
    }

    const actionCostPayload = params.actionCost ? { actionCost: params.actionCost } : {};
    if (hasMageWarsDazeStatus(attacker)) {
        const effectDieResult = random.d(12);
        if (isMageWarsDazeAttackMiss(effectDieResult)) {
            return [{
                type: MAGE_WARS_EVENTS.ATTACK_DECLARED,
                payload: {
                    attackerId: attacker.id,
                    defenderId: defender.id,
                    diceResults: [],
                    effectDieResult,
                    baseDamage: 0,
                    ...actionCostPayload,
                },
                sourceCommandType,
                timestamp,
            }, {
                type: MAGE_WARS_EVENTS.ATTACK_MISSED,
                payload: {
                    attackerId: attacker.id,
                    targetPlayerId: defender.id,
                    sourceAbilityId: 'mage-basic-melee',
                    statusTokenId: STATUS_TOKEN_IDS.DAZE,
                    effectDieResult,
                },
                sourceCommandType,
                timestamp,
            }];
        }
    }

    const diceCount = params.attackDiceCountOverride ?? resolveMageWarsModifiedAttackDiceCount(
        attacker.baseMeleeDice + resolveMageWarsWeakAttackDiceModifier(attacker),
        { attackDiceModifier: 0 },
    );
    const roll = summarizeMageWarsAttackDice(rollMageWarsAttackDice(random, diceCount));
    const diceResults = roll.values;
    const baseDamage = roll.total;
    const damageEvents = createDamageCalculation({
        state,
        source: { playerId: attacker.id, abilityId: 'mage-basic-melee' },
        target: { playerId: defender.id },
        baseDamage,
        autoCollectTokens: false,
        autoCollectStatus: false,
        autoCollectBonusDamage: false,
        damageScope: 'attack',
        additionalModifiers: createMageWarsMageEquipmentArmorDamageModifiers(state.core, {
            targetPlayerId: defender.id,
        }, { normalDamage: roll.normal }),
        timestamp,
    }).toEvents() as MageWarsEvent[];
    const damageAmount = damageEvents.reduce((total, event) => (
        event.type === 'DAMAGE_DEALT'
            ? total + (event.payload.actualDamage ?? event.payload.amount)
            : total
    ), 0);
    const events: MageWarsEvent[] = [{
        type: MAGE_WARS_EVENTS.ATTACK_DECLARED,
        payload: {
            attackerId: attacker.id,
            defenderId: defender.id,
            diceResults,
            diceCritical: roll.critical,
            baseDamage,
            ...actionCostPayload,
        },
        sourceCommandType,
        timestamp,
    }, ...damageEvents];
    if (diceResults.length > 0 && defender.damage + damageAmount < defender.life) {
        events.push(...createMageWarsDamageBarrierEvents(
            state,
            sourceCommandType,
            timestamp,
            random,
            defender.id,
            attacker.id,
        ));
    }
    if (defender.damage + damageAmount >= defender.life) {
        events.push({
            type: MAGE_WARS_EVENTS.MAGE_BASIC_ATTACK_DEFEAT_AVAILABLE,
            payload: {
                sourcePlayerId: attacker.id,
                sourceAbilityId: 'mage-basic-melee',
                targetPlayerId: defender.id,
            },
            sourceCommandType,
            timestamp,
        });
    }
    return events;
}

export function executeCommand(
    state: MatchState<MageWarsCore>,
    command: MageWarsCommand,
    random: RandomFn,
    skipEnchantmentRevealWindow = false,
): MageWarsEvent[] {
    const player = state.core.players[command.playerId];
    const timestamp = resolveTimestamp(command);
    if (!player) return [];

    switch (command.type) {
        case MAGE_WARS_COMMANDS.REVEAL_ENCHANTMENT: {
            const object = getArenaObject(state.core, command.payload.objectId);
            if (!object) return [];
            const spell = getMageWarsSpellCardFromConfig(object.sourceSpellCardId);
            const cost = resolveMageWarsEnchantmentRevealManaCost(state.core, object);
            if (!spell || cost === undefined) return [];
            const reduction = resolveMageWarsEquipmentSpellCostReductionSource(state.core, object.ownerId, spell, 'reveal');
            const events: MageWarsEvent[] = [
                { type: MAGE_WARS_EVENTS.MANA_SPENT, payload: { playerId: object.ownerId, amount: cost, sourceAbilityId: `mw.spell.${object.sourceSpellCardId}.reveal`, spellCardId: object.sourceSpellCardId }, sourceCommandType: command.type, timestamp },
                ...(reduction ? [{ type: MAGE_WARS_EVENTS.SPELL_COST_REDUCTION_USED, payload: { sourceObjectId: reduction.objectId, sourceAbilityId: reduction.abilityId, roundNumber: state.core.turnNumber }, sourceCommandType: command.type, timestamp } satisfies MageWarsEvent] : []),
                { type: MAGE_WARS_EVENTS.ENCHANTMENT_REVEALED, payload: { objectId: object.id, sourceSpellCardId: object.sourceSpellCardId }, sourceCommandType: command.type, timestamp },
            ];
            const target = object.anchoredToObjectId ? getArenaObject(state.core, object.anchoredToObjectId) : undefined;
            if (object.sourceSpellCardId === 1908 && target && !isMageWarsUncontainableArenaObject(target)) {
                events.push({ type: MAGE_WARS_EVENTS.ARENA_OBJECT_RESTRAINED, payload: { objectId: target.id, restrainedByObjectId: object.id, sourceAbilityId: 'mw.spell.1908.reveal', spellCardId: 1908 }, sourceCommandType: command.type, timestamp });
            }
            if (object.sourceSpellCardId === 1811) {
                const consume = createMageWarsArenaObjectSourceConsumeAvailableEvent(state.core, object.id, command.type, timestamp, 'mw.enchantment.1811.reveal');
                if (consume) events.push(consume);
            }
            return events;
        }
        case MAGE_WARS_COMMANDS.PLAN_SPELLS:
            return [{
                type: MAGE_WARS_EVENTS.SPELLS_PLANNED,
                payload: {
                    playerId: command.playerId,
                    spellCardIds: command.payload.spellCardIds,
                },
                sourceCommandType: command.type,
                timestamp,
            }];

        case MAGE_WARS_COMMANDS.CAST_SPELL: {
            const caster = resolveMageWarsSpellCasterRef(
                state.core,
                command.playerId,
                command.payload.casterObjectId,
            );
            if (!caster) return [];
            const costResolution = resolveMageWarsSpellCost(
                command.payload.spellCardId,
                command.payload.manaCost,
                {
                    core: state.core,
                    playerId: command.playerId,
                    allowEquipmentReduction: caster.kind === 'mage',
                    timing: 'cast',
                },
            );
            if (!costResolution) return [];
            const actualCastManaCost = (
                isMageWarsStatusHealingSpell(costResolution.spell)
                || isMageWarsToxinPurificationSpell(costResolution.spell)
                || isMageWarsEnchantmentRelocationSpell(costResolution.spell)
                || isMageWarsForcePushSpell(costResolution.spell)
                || command.payload.extensionWallEdgeId !== undefined
            )
                ? command.payload.manaCost
                : costResolution.manaCost;
            const castMode = resolveMageWarsSpellCastMode(
                state.sys.phase as MageWarsPhase,
                caster,
                costResolution.spell,
                {
                    stunned: caster.kind === 'mage' && hasMageWarsStunStatus(player),
                },
            );
            if (!castMode) return [];
            const objectManaCost = caster.kind === 'arena-object'
                ? resolveMageWarsObjectManaContribution(state.core.objects[caster.objectId], costResolution.spell, actualCastManaCost)
                : undefined;
            const playerManaCost = caster.kind === 'arena-object'
                ? actualCastManaCost - (objectManaCost ?? 0)
                : actualCastManaCost;
            const boundSourceObjectId = caster.kind === 'mage'
                && !isSpellPrepared(player, command.payload.spellCardId)
                ? resolveMageWarsBoundSpellSource(state.core, command.playerId, command.payload.spellCardId)?.id
                : undefined;
            const boundSource = boundSourceObjectId ? { boundSourceObjectId } : {};

            const targetObject = command.payload.targetObjectId
                ? getArenaObject(state.core, command.payload.targetObjectId)
                : undefined;
            if (!skipEnchantmentRevealWindow) {
                const targetPlayer = command.payload.targetPlayerId ? state.core.players[command.payload.targetPlayerId] : undefined;
                const casterObject = command.payload.casterObjectId ? state.core.objects[command.payload.casterObjectId] : undefined;
                const window = createMageWarsRevealWindowEvent(state, {
                    continuation: { kind: 'cast', command, timestamp },
                    objectIds: [casterObject?.id, targetObject?.id].filter((id): id is string => Boolean(id)),
                    playerIds: [casterObject ? undefined : player.id, targetPlayer?.id].filter((id): id is string => Boolean(id)),
                    zoneIds: [casterObject?.zoneId ?? player.mageZoneId, targetObject?.zoneId, targetPlayer?.mageZoneId, command.payload.targetZoneId].filter((id): id is NonNullable<typeof id> => Boolean(id)),
                    passedObjectIds: [],
                });
                if (window) return [window];
            }
            const targetSpellCounter = targetObject
                && targetObject.ownerId !== command.playerId
                && isMageWarsTargetSpellCounterTriggerSpell(costResolution.spell)
                ? resolveAttachedHiddenResponseEnchantment(state.core, { objectId: targetObject.id }, 'target-spell-counter')
                : undefined;
            const redirectTarget = targetObject && targetObject.ownerId !== command.playerId
                ? { objectId: targetObject.id }
                : command.payload.targetPlayerId && command.payload.targetPlayerId !== command.playerId
                    ? { playerId: command.payload.targetPlayerId }
                    : undefined;
            const targetSpellRedirect = redirectTarget && isMageWarsTargetSpellCounterTriggerSpell(costResolution.spell)
                ? resolveAttachedHiddenResponseEnchantment(state.core, redirectTarget, 'target-spell-redirect')
                : undefined;
            const quickSpellCounter = isMageWarsQuickSpell(costResolution.spell)
                ? resolveAttachedHiddenResponseEnchantment(
                    state.core,
                    { playerId: command.playerId },
                    'quick-spell-counter',
                )
                : undefined;
            const responseObject = targetSpellCounter ?? targetSpellRedirect ?? quickSpellCounter;
            if (responseObject) {
                const redirectResponseCardId = resolveMageWarsSpellRedirectResponseCardId(responseObject);
                if (redirectResponseCardId) {
                    const castStartedEvent: MageWarsEvent = {
                        type: MAGE_WARS_EVENTS.SPELL_CAST_STARTED,
                        payload: {
                            playerId: command.playerId,
                            caster,
                            spellCardId: command.payload.spellCardId,
                            manaCost: actualCastManaCost,
                            castMode,
                            ...(objectManaCost === undefined ? {} : { objectManaCost }),
                            playerManaCost,
                            ...boundSource,
                        },
                        sourceCommandType: command.type,
                        timestamp,
                    };
                    const responseId = [
                        'mw-spell-redirect-response',
                        responseObject.id,
                        command.playerId,
                        command.payload.targetObjectId ?? command.playerId,
                        timestamp,
                    ].join('-');
                    return [castStartedEvent, {
                        type: MAGE_WARS_EVENTS.ENCHANTMENT_RESPONSE_REQUIRED,
                        payload: {
                            context: {
                                kind: 'spell-redirect',
                                responseId,
                                responseCardId: redirectResponseCardId,
                                responseObjectId: responseObject.id,
                                responseOwnerId: responseObject.ownerId,
                                originalSpellOwnerId: command.playerId,
                                originalCaster: caster,
                                spellCardId: command.payload.spellCardId,
                                originalManaCost: actualCastManaCost,
                                ...(objectManaCost === undefined ? {} : { originalObjectManaCost: objectManaCost }),
                                originalPlayerManaCost: playerManaCost,
                                originalCastMode: castMode,
                                ...boundSource,
                                originalPayload: {
                                    ...command.payload,
                                    ...(command.payload.statusTokenIds === undefined ? {} : { statusTokenIds: [...command.payload.statusTokenIds] }),
                                    ...(command.payload.statusTokenAmounts === undefined ? {} : { statusTokenAmounts: { ...command.payload.statusTokenAmounts } }),
                                    ...(command.payload.selectedEnchantmentObjectIds === undefined ? {} : { selectedEnchantmentObjectIds: [...command.payload.selectedEnchantmentObjectIds] }),
                                    ...(command.payload.chainLightningTargets === undefined ? {} : { chainLightningTargets: command.payload.chainLightningTargets.map((target) => ({ ...target })) }),
                                },
                                sourceCommandType: command.type,
                            },
                            interactionId: `${responseId}-reveal`,
                            windowType: 'spell-redirect',
                        },
                        sourceCommandType: command.type,
                        timestamp,
                    }];
                }
                const responseCardId = resolveMageWarsSpellCounterResponseCardId(responseObject);
                if (!responseCardId) {
                    throw new Error(`Mage Wars spell counter response object ${responseObject.id} has unsupported response card ${responseObject.sourceSpellCardId}`);
                }
                const castStartedEvent: MageWarsEvent = {
                    type: MAGE_WARS_EVENTS.SPELL_CAST_STARTED,
                    payload: {
                        playerId: command.playerId,
                        caster,
                        spellCardId: command.payload.spellCardId,
                        manaCost: actualCastManaCost,
                        castMode,
                        ...(objectManaCost === undefined ? {} : { objectManaCost }),
                        playerManaCost,
                        ...boundSource,
                    },
                    sourceCommandType: command.type,
                    timestamp,
                };
                const responseId = [
                    'mw-spell-response',
                    responseObject.id,
                    command.playerId,
                    command.payload.targetObjectId ?? command.playerId,
                    timestamp,
                ].join('-');
                return [castStartedEvent, {
                    type: MAGE_WARS_EVENTS.ENCHANTMENT_RESPONSE_REQUIRED,
                    payload: {
                        context: {
                            kind: 'spell-counter',
                            responseId,
                            responseCardId,
                            responseObjectId: responseObject.id,
                            responseOwnerId: responseObject.ownerId,
                            triggeringPlayerId: command.playerId,
                            caster,
                            spellCardId: command.payload.spellCardId,
                            manaCost: actualCastManaCost,
                            ...(objectManaCost === undefined ? {} : { objectManaCost }),
                            playerManaCost,
                            castMode,
                            ...boundSource,
                            originalPayload: command.payload,
                            sourceCommandType: command.type,
                            ...(command.payload.targetSpellCardId === undefined ? {} : { targetSpellCardId: command.payload.targetSpellCardId }),
                            ...(targetSpellCounter && targetObject ? { targetObjectId: targetObject.id } : {}),
                            ...(command.payload.targetPlayerId === undefined ? {} : { targetPlayerId: command.payload.targetPlayerId }),
                            ...(command.payload.targetZoneId === undefined ? {} : { targetZoneId: command.payload.targetZoneId }),
                            ...(command.payload.targetWallEdgeId === undefined ? {} : { targetWallEdgeId: command.payload.targetWallEdgeId }),
                            ...(command.payload.extensionWallEdgeId === undefined ? {} : { extensionWallEdgeId: command.payload.extensionWallEdgeId }),
                            ...(command.payload.statusTokenIds === undefined ? {} : { statusTokenIds: [...command.payload.statusTokenIds] }),
                            ...(command.payload.statusTokenAmounts === undefined ? {} : { statusTokenAmounts: { ...command.payload.statusTokenAmounts } }),
                            ...(command.payload.selectedEnchantmentObjectIds === undefined ? {} : { selectedEnchantmentObjectIds: [...command.payload.selectedEnchantmentObjectIds] }),
                        },
                        interactionId: `${responseId}-reveal`,
                        windowType: 'spell-counter',
                    },
                    sourceCommandType: command.type,
                    timestamp,
                }];
            }

            const castEvent: MageWarsEvent = {
                type: MAGE_WARS_EVENTS.SPELL_CAST_RESOLVED,
                payload: {
                    playerId: command.playerId,
                    caster,
                    spellCardId: command.payload.spellCardId,
                    manaCost: actualCastManaCost,
                    castMode,
                    ...(objectManaCost === undefined ? {} : { objectManaCost }),
                    playerManaCost,
                    ...boundSource,
                    targetPlayerId: command.payload.targetPlayerId,
                    targetObjectId: command.payload.targetObjectId,
                    targetZoneId: command.payload.targetZoneId,
                    targetWallEdgeId: command.payload.targetWallEdgeId,
                    extensionWallEdgeId: command.payload.extensionWallEdgeId,
                    ...(command.payload.statusTokenIds === undefined
                        ? {}
                        : { statusTokenIds: [...command.payload.statusTokenIds] }),
                    ...(command.payload.statusTokenAmounts === undefined
                        ? {}
                        : { statusTokenAmounts: { ...command.payload.statusTokenAmounts } }),
                    ...(command.payload.selectedEnchantmentObjectIds === undefined
                        ? {}
                        : { selectedEnchantmentObjectIds: [...command.payload.selectedEnchantmentObjectIds] }),
                },
                sourceCommandType: command.type,
                timestamp,
            };

            const abilityEvents = executeMageWarsSpellAbility({
                ownerId: command.playerId,
                timestamp,
                state,
                command,
                random,
                spell: costResolution.spell,
                manaCost: actualCastManaCost,
                skipEnchantmentRevealWindow: true,
            });

            const costReductionEvent: MageWarsEvent | undefined = (
                costResolution.costReductionSourceObjectId
                && costResolution.costReductionSourceAbilityId
            )
                ? {
                    type: MAGE_WARS_EVENTS.SPELL_COST_REDUCTION_USED,
                    payload: {
                        sourceObjectId: costResolution.costReductionSourceObjectId,
                        sourceAbilityId: costResolution.costReductionSourceAbilityId,
                        roundNumber: state.core.turnNumber,
                    },
                    sourceCommandType: command.type,
                    timestamp,
                }
                : undefined;

            return [castEvent, ...(costReductionEvent ? [costReductionEvent] : []), ...abilityEvents];
        }

        case MAGE_WARS_COMMANDS.USE_MAGE_ABILITY: {
            const ability = getMageWarsMageAbilityFromConfig(player.mageId, command.payload.abilityId);
            const targetObject = command.payload.targetObjectId
                ? getArenaObject(state.core, command.payload.targetObjectId)
                : undefined;
            if (!ability || !targetObject) return [];

            const abilityEvent: MageWarsEvent = {
                type: MAGE_WARS_EVENTS.MAGE_ABILITY_RESOLVED,
                payload: {
                    playerId: command.playerId,
                    abilityId: ability.abilityId,
                    abilityName: ability.name,
                    manaCost: command.payload.manaCost,
                    actionSpeed: ability.actionSpeed,
                    actionTrack: resolveMageAbilityActionTrack(state.sys.phase as MageWarsPhase),
                    targetPlayerId: command.payload.targetPlayerId,
                    targetObjectId: command.payload.targetObjectId,
                    statusTokenIds: command.payload.statusTokenIds,
                },
                sourceCommandType: command.type,
                timestamp,
            };
            const statusRemovalEvents = command.payload.statusTokenIds
                .map((statusTokenId): MageWarsEvent | undefined => {
                    const amount = getStatusTokenAmount(targetObject, statusTokenId);
                    if (amount <= 0) return undefined;
                    return {
                        type: MAGE_WARS_EVENTS.STATUS_TOKEN_REMOVAL_AVAILABLE,
                        payload: {
                            targetPlayerId: command.payload.targetPlayerId,
                            targetObjectId: command.payload.targetObjectId,
                            statusTokenId,
                            amount,
                            sourceAbilityId: ability.abilityId,
                        },
                        sourceCommandType: command.type,
                        timestamp,
                    };
                })
                .filter((event): event is MageWarsEvent => Boolean(event));

            return [abilityEvent, ...statusRemovalEvents];
        }

        case MAGE_WARS_COMMANDS.USE_ARENA_OBJECT_ABILITY: {
            return executeMageWarsObjectAbility({
                state,
                command,
                random,
                timestamp,
                phase: state.sys.phase as MageWarsPhase,
            });
        }

        case MAGE_WARS_COMMANDS.MOVE_MAGE: {
            const moveEvent: MageWarsEvent = {
                type: MAGE_WARS_EVENTS.MAGE_MOVED,
                payload: {
                    playerId: command.playerId,
                    fromZoneId: player.mageZoneId,
                    toZoneId: command.payload.toZoneId,
                },
                sourceCommandType: command.type,
                timestamp,
            };
            return [
                moveEvent,
                ...createMageWarsWallPassageDamageAvailableEvents(
                    state.core,
                    command.type,
                    timestamp,
                    { playerId: player.id },
                    player.mageZoneId,
                    command.payload.toZoneId,
                ),
            ];
        }

        case MAGE_WARS_COMMANDS.CANCEL_OBJECT_SPELL: {
            const object = getArenaObject(state.core, command.payload.objectId);
            if (object?.preparedSpellCardId === undefined) return [];
            return [{
                type: MAGE_WARS_EVENTS.OBJECT_SPELL_RETURNED,
                payload: { ownerId: command.playerId, objectId: object.id, spellCardId: object.preparedSpellCardId, reason: 'plan-cancelled' },
                sourceCommandType: command.type,
                timestamp,
            }];
        }

        case MAGE_WARS_COMMANDS.PLAN_OBJECT_SPELL:
            return [{
                type: MAGE_WARS_EVENTS.OBJECT_SPELL_PLANNED,
                payload: {
                    ownerId: command.playerId,
                    objectId: command.payload.objectId,
                    spellCardId: command.payload.spellCardId,
                },
                sourceCommandType: command.type,
                timestamp,
            }];

        case MAGE_WARS_COMMANDS.MOVE_ARENA_OBJECT: {
            const object = getArenaObject(state.core, command.payload.objectId);
            if (!object) return [];
            const usesTeleportMovement = hasTemporaryTeleportMovement(object);
            const usesStandardWallPassage = !usesTeleportMovement
                && requiresMageWarsStandardWallPassage(state.core, object, command.payload.toZoneId);
            const usesSwiftFreeMove = canMageWarsArenaObjectUseSwiftFreeMove(
                state.core,
                object,
            );
            const moveEvent: MageWarsEvent = {
                type: MAGE_WARS_EVENTS.ARENA_OBJECT_MOVED,
                payload: {
                    ownerId: command.playerId,
                    objectId: object.id,
                    fromZoneId: object.zoneId,
                    toZoneId: command.payload.toZoneId,
                    ...(usesStandardWallPassage
                        ? { actionCost: 'standard' as const }
                        : usesSwiftFreeMove
                        ? {
                            actionCost: 'none' as const,
                        }
                        : usesTeleportMovement
                            ? {
                                actionCost: 'normal' as const,
                            }
                            : {}),
                    ...(usesTeleportMovement
                        ? {
                            movementMode: 'teleport' as const,
                            sourceAbilityId: MAGE_WARS_OBJECT_ABILITY_IDS.BLUE_GREMLIN_SWIFT_TELEPORT,
                        }
                        : {
                            movementMode: 'normal' as const,
                        }),
                },
                sourceCommandType: command.type,
                timestamp,
            };
            return [
                moveEvent,
                ...(usesTeleportMovement
                    ? []
                    : createMageWarsWallPassageDamageAvailableEvents(
                        state.core,
                        command.type,
                        timestamp,
                        { objectId: object.id },
                        object.zoneId,
                        command.payload.toZoneId,
                    )),
            ];
        }

        case MAGE_WARS_COMMANDS.CREATURE_NO_ACTION:
            return [{
                type: MAGE_WARS_EVENTS.CREATURE_NO_ACTION,
                payload: { playerId: command.playerId, ...(command.payload.objectId ? { objectId: command.payload.objectId } : {}) },
                sourceCommandType: command.type,
                timestamp,
            }];

        case MAGE_WARS_COMMANDS.GUARD:
            return [{
                type: MAGE_WARS_EVENTS.GUARD_GAINED,
                payload: {
                    playerId: command.playerId,
                    targetObjectId: command.payload.objectId,
                },
                sourceCommandType: command.type,
                timestamp,
            }];

        case MAGE_WARS_COMMANDS.DECLARE_ATTACK:
            return resolveMageWarsBasicAttackEvents({
                state, sourceCommandType: command.type, timestamp, random,
                attackerId: command.playerId, defenderId: command.payload.targetPlayerId,
            });

        case MAGE_WARS_COMMANDS.DECLARE_OBJECT_ATTACK: {
            const attacker = getArenaObject(state.core, command.payload.attackerObjectId);
            const attackProfile = attacker
                ? getMageWarsObjectAttackProfile(attacker, command.payload.attackProfileId)
                : undefined;
            const usesPostMoveQuickAttack = attacker && attackProfile
                ? canMageWarsObjectUsePostMoveQuickAction(attacker, attackProfile)
                : false;
            return resolveMageWarsObjectAttackEvents({
                state,
                sourceCommandType: command.type,
                timestamp,
                random,
                attackerObjectId: command.payload.attackerObjectId,
                attackProfileId: command.payload.attackProfileId,
                targetPlayerId: command.payload.targetPlayerId,
                targetObjectId: command.payload.targetObjectId,
                actionCost: usesPostMoveQuickAttack ? 'normal' : undefined,
            });
        }

        case MAGE_WARS_COMMANDS.DECLARE_EQUIPMENT_ATTACK:
            return resolveMageWarsObjectAttackEvents({
                state,
                sourceCommandType: command.type,
                timestamp,
                random,
                attackerObjectId: command.payload.equipmentObjectId,
                attackProfileId: command.payload.attackProfileId,
                targetPlayerId: command.payload.targetPlayerId,
                targetObjectId: command.payload.targetObjectId,
                actionCost: 'normal',
                allowCounterstrikeOpportunity: false,
            });

        case MAGE_WARS_COMMANDS.ROLL_ARENA_OBJECT_DEFENSE: {
            return resolveMageWarsArenaObjectDefenseEvents({
                state,
                sourceCommandType: command.type,
                timestamp,
                random,
                defenderObjectId: command.payload.defenderObjectId,
                defenseProfileId: command.payload.defenseProfileId,
            });
        }

        default:
            return [];
    }
}
