import { restorationAmount } from './mageAbilityRuntime';
import { attackDamage } from './damageRules';
import { reduceEvent } from './reducer';
import { attackTarget } from './wallTargets';
import { appendCreatureAttackTriggers } from './attackTriggers';
import type { MatchState, PlayerId, RandomFn } from '../../../engine/types';
import { createDamageCalculation } from '../../../engine/primitives/damageCalculation';
import {
    getMageWarsMageAbilityFromConfig,
    getMageWarsSpellCardFromConfig,
} from '../data/configPackage';
import { createCounterstrikeAvailableEvent, createGuardRemoval, mageMeleeProfile } from './melee';
import { MAGE_WARS_COMMANDS } from './commands';
import { MAGE_WARS_EVENTS } from './events';
import { evasionOrder, discardOtherMandatory, createMageWarsRevealWindowEvent } from './enchantmentRevealWindow';
import { rollMageWarsAttackDice, summarizeMageWarsAttackDice } from './attackDice';
import type { MageWarsArenaObjectState, MageWarsCommand, MageWarsCore, MageWarsEvent, MageWarsPhase, MageWarsPlayerState } from './types';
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
    getMageWarsObjectAttackProfile,
    getMageWarsObjectDefenseProfile,
    hasMageWarsObjectBloodstrikeVampiricNextMelee,
    hasMageWarsObjectVampiricEnchantment,
    hasMageWarsObjectVampiricTrait,
    hasMageWarsDazeStatus,
    hasMageWarsStunStatus,
    isMageWarsDefenseDisabledByStatus,
    isMageWarsAreaTargetSpell,
    isMageWarsDazeAttackMiss,
    isMageWarsFlyingArenaObject,
    hasMageWarsKnownEnchantment,
    isMageWarsLivingArenaObject,
    isMageWarsNonlivingArenaObject,
    isMageWarsMentalImmuneArenaObject,
    isMageWarsIncorporealObject,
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
    resolveMageWarsBasicMeleeDice,
    resolveMageWarsMageMeleeModifier,
    resolveMageWarsObjectRangedDiceModifier,
    hasMageWarsObjectAttackEffectDie,
    resolveMageWarsObjectAttackStatusTokenEffects,
    resolveMageWarsObjectAttackManaDrain,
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
import { getArenaObject, getArenaZone, getOpponentId } from './utils';
import { createMageWarsWallPassageDamageAvailableEvents, requiresMageWarsStandardWallPassage } from './wallPassage';
import { resolveMageWarsCastSpeed, resolveMageWarsObjectManaContribution, resolveMageWarsSpellCasterRef, resolveMageWarsSpellCastMode } from './spellCasting';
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

    if (targetPlayer && targetPlayer.damage + damageAmount >= resolveMageWarsObjectEffectiveLife(state.core, targetPlayer)) {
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
    incorporeal?: boolean;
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
    if (!attackerKey || attackerKey === (targetObjectId ?? targetPlayerId)
        || (!targetObjectId && state.core.objects[attackerKey]?.anchoredToPlayerId === targetPlayerId)) return [];

    const source = resolveMageWarsDamageBarrierSource(state.core, targetPlayerId, attackerKey, targetObjectId);
    if (!source) return [];

    const attackerObject = attackerObjectId ? getArenaObject(state.core, attackerObjectId) : undefined;
    const attackerPlayer = attackerId ? state.core.players[attackerId] : undefined;
    if ((attackerObjectId && !attackerObject) || (attackerId && !attackerPlayer)) return [];

    const target = resolveObjectAttackTarget(state.core, { targetPlayerId: attackerId, targetObjectId: attackerObjectId });
    if (!target || resolveMageWarsDamageTypeImmunity(source.damageTypes, target).immune) return [];
    const adjustment = resolveMageWarsDamageTypeAdjustment(source.damageTypes, target);
    const aegis = resolveMageWarsObjectAegisAttackDiceModifier(state.core, (attackerObject ?? attackerPlayer)!);
    const diceCount = resolveMageWarsModifiedAttackDiceCount(source.diceCount + aegis, adjustment);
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
            ...(source.sourceSpellCardId === 1810 ? { effectDieResult: random.d(12) + adjustment.effectDieModifier } : {}),
        },
        sourceCommandType,
        timestamp,
    }];
}

function createMageWarsArenaObjectAttackManaCostAvailableEvent(
    sourceCommandType: string,
    timestamp: number,
    attacker: MageWarsArenaObjectState | MageWarsPlayerState,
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
            ownerId: 'kind' in attacker ? attacker.ownerId : attacker.id,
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
    from?: MageWarsArenaObjectState['zoneId'], minRange?: number,
): MageWarsObjectAttackTarget | undefined {
    if (payload.targetPlayerId) {
        const targetPlayer = core.players[payload.targetPlayerId];
        return targetPlayer
            ? {
                targetId: targetPlayer.id,
                ownerId: targetPlayer.id,
                targetPlayerId: targetPlayer.id,
                zoneId: targetPlayer.mageZoneId,
                life: resolveMageWarsObjectEffectiveLife(core, targetPlayer),
                damage: targetPlayer.damage,
                attackOrTraitLine: resolveMageWarsMageEquipmentTraitText(core, targetPlayer.id),
            }
            : undefined;
    }

    if (payload.targetObjectId) {
        const targetObject = attackTarget(core, payload.targetObjectId, from, minRange);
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
                incorporeal: isMageWarsIncorporealObject(targetObject),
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

function createDefenseAvailableEvent(
    core: MageWarsCore,
    sourceCommandType: string,
    attacker: MageWarsArenaObjectState | MageWarsPlayerState,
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
            .filter((profile) => isMageWarsObjectDefenseProfileReady(defenderObject, profile, incomingAttackProfile.rangeKind))
            .filter((profile) => !isMageWarsDefenseDisabledByStatus(defenderObject) || profile.ignoresStatus === true)
        : getMageWarsPlayerDefenseProfiles(core, defenderPlayer!)
            .filter((profile) => isMageWarsPlayerDefenseProfileReady(defenderPlayer!, profile, incomingAttackProfile.rangeKind))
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
            ...('kind' in attacker ? { attackerObjectId: attacker.id } : { attackerId: attacker.id }),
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
        .filter((profile) => isMageWarsPlayerDefenseProfileReady(defender, profile, 'melee'))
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
            allowCounterstrikeOpportunity: incomingAttackProfileId === 'mage-basic-melee',
            removeGuardAfterMelee: incomingAttackProfileId === 'mage-basic-melee',
            ...(spellCardId === undefined ? {} : { spellCardId }),
        },
        sourceCommandType,
        timestamp,
    };
}

export interface MageWarsObjectAttackResolutionParams {
    sweepFirstTargetId?: string;
    nextStrike?: import('./events').StrikeProgress;
    dazeChecked?: boolean;
    selectedDefense?: string;
    state: MatchState<MageWarsCore>;
    sourceCommandType: string;
    timestamp: number;
    random: RandomFn;
    attackerObjectId?: string;
    attackerPlayerId?: PlayerId;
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
    rolled?: import('./enchantmentRevealWindow').MageWarsPendingRoll;
    afterDefense?: boolean;
    skipEnchantmentRevealWindow?: boolean;
    /** 攻击逆转允许原攻击来源成为目标，即使它不是原攻击 profile 的合法目标。 */
    redirectedFrom?: MageWarsArenaObjectState['zoneId'];
    redirectedStrike?: boolean;
    /** 战斗怒火追加攻击本身不能再次触发战斗怒火。 */
    skipBattleFury?: boolean;
}

// FAQ 第 12 页。若下一次近战是反击，怒火失效，仍记录本轮已经施放过。
function combatantFuryConsumed(core: MageWarsCore, actor?: MageWarsArenaObjectState | MageWarsPlayerState) {
    return actor?.temporaryTraits?.battleFuryRoundNumber === core.turnNumber && actor.temporaryTraits.battleFuryConsumed;
}

export function battleFuryEvent(core: MageWarsCore, actor: MageWarsArenaObjectState | MageWarsPlayerState,
    counter: boolean, sourceCommandType: string, timestamp: number): MageWarsEvent | undefined {
    const traits = actor.temporaryTraits;
    if (traits?.battleFuryRoundNumber !== core.turnNumber || traits.battleFuryConsumed || traits.battleFuryExtraAttackAvailable) return;
    const payload = {
        ...('kind' in actor ? { attackerObjectId: actor.id, ownerId: actor.ownerId } : { ownerId: actor.id }),
        sourceAbilityId: 'mw.spell.3416.battle-fury', spellCardId: 3416, roundNumber: core.turnNumber,
    };
    return counter ? { type: MAGE_WARS_EVENTS.BATTLE_FURY_CONSUMED, payload, sourceCommandType, timestamp }
        : { type: MAGE_WARS_EVENTS.BATTLE_FURY_PENDING, payload, sourceCommandType, timestamp };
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
        skipBattleFury: extraStrike = false,
    } = params;
    const attacker = attackerObjectId ? getArenaObject(state.core, attackerObjectId) : undefined;
    const attackerPlayer = attackerPlayerId ? state.core.players[attackerPlayerId] : undefined;
    const attackerZoneId = params.redirectedFrom ?? attackerPlayer?.mageZoneId ?? attacker?.zoneId;
    const attackerOwnerId = attackerPlayer ? attackerPlayer.id : attacker?.ownerId;
    const attackerSourceSpellCardId = attacker?.sourceSpellCardId;
    const attackProfile = attacker ? getMageWarsObjectAttackProfile(attacker, attackProfileId)
        : attackerPlayer && attackProfileId === 'mage-basic-melee' ? mageMeleeProfile(attackerPlayer) : undefined;
    const target = resolveObjectAttackTarget(state.core, { targetPlayerId, targetObjectId }, attackerZoneId, attackProfile?.range?.min);
    // 规则书第 17 页：俯冲近战的攻击者直到反击结束都在地面。
    if (target?.flying && isCounterstrike && attacker && !isMageWarsFlyingArenaObject(attacker, state.core)) {
        target.flying = false;
    }
    if ((!attacker && !attackerPlayer) || !attackerZoneId || attackerOwnerId === undefined || !attackProfile || !target) return [];
    const skipBattleFury = extraStrike || (!isCounterstrike && actionCost === 'none' && combatantFuryConsumed(state.core,attackerPlayer ?? attacker)) || (attackProfile.sweeping === true && actionCost === 'none' && !state.core.activeCreatureAction?.sweep);
    const actingMage = attackerPlayer ?? (attacker?.kind === 'equipment' && attacker.anchoredToPlayerId
        ? state.core.players[attacker.anchoredToPlayerId] : undefined);
    const combatant = actingMage ?? attacker;
    const hasTemporaryUnavoidable = attackProfile.rangeKind === 'melee'
        && (combatant ? hasTemporaryNextMeleeUnavoidable(combatant) : false);
    const attackUnavoidable = isMageWarsObjectAttackUnavoidable(attackProfile) || hasTemporaryUnavoidable;
    const targetObject = target.targetObjectId ? attackTarget(state.core, target.targetObjectId, attackerZoneId, attackProfile.range?.min) : undefined;
    if (targetObject && attacker && !params.redirectedStrike && !isMageWarsObjectAttackTargetAllowed(attacker, attackProfile, targetObject, state.core, target.flying)) return [];
    if (!isMageWarsObjectAttackTargetInRange(state.core, attackerZoneId, target.zoneId, attackProfile, target.flying)) {
        return [];
    }
    if (!params.skipEnchantmentRevealWindow && (!skipPreDefenseEffects && !skipPreAttackManaCosts || params.afterDefense)) {
        const { state: _state, random: _random, ...continuation } = params;
        const window = createMageWarsRevealWindowEvent(state, {
            continuation: { kind: 'object-attack', params: continuation },
            objectIds: [...(attacker ? [attacker.id] : []), ...(targetObject ? [targetObject.id] : [])],
            playerIds: [...(attackerPlayer ? [attackerPlayer.id] : []), ...(targetPlayerId ? [targetPlayerId] : [])],
            zoneIds: [attackerZoneId, target.zoneId], passedObjectIds: [],
        });
        if (window) return [window];
    }
    const counterstrikeGuardRemoval = isCounterstrike
        ? createGuardRemoval(
            state.core, sourceCommandType, { targetObjectId: attacker?.id, targetPlayerId: attackerPlayer?.id }, 'melee', timestamp,
        )
        : undefined;
    if (
        attacker
        && target.targetPlayerId
        && !isCounterstrike
        && attackProfile.rangeKind === 'melee'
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
        && !params.nextStrike && !skipPreAttackManaCosts && !skipPreDefenseEffects
        && (actingMage || !isMageWarsFearHelmetImmuneAttacker(attacker))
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
                        ...(actingMage ? { attackerId: actingMage.id } : { attackerObjectId: attacker.id }),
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
                        sweepFirstTargetId: params.sweepFirstTargetId,
                        strikeIndex: params.sweepFirstTargetId ? 1 : 0,
                        strikeCount: attackProfile.strikeCount,
                        effectDieResult,
                    },
                    sourceCommandType,
                    timestamp,
                }];
            }
        }
    }

    const evasion = evasionOrder(state.core, target.targetId, params.selectedDefense);
    const hiddenAttackReversal = !skipPreDefenseEffects && evasion.first?.sourceSpellCardId === 1904
        ? evasion.first : undefined;
    const hiddenAttackReversalCardId = hiddenAttackReversal
        ? resolveMageWarsAttackReversalResponseCardId(hiddenAttackReversal)
        : undefined;
    if (hiddenAttackReversal && !hiddenAttackReversalCardId) {
        throw new Error(`Mage Wars attack reversal response object ${hiddenAttackReversal.id} has unsupported response card ${hiddenAttackReversal.sourceSpellCardId}`);
    }

    const defenderHost = targetObject ?? (target.targetPlayerId ? state.core.players[target.targetPlayerId] : undefined);
    const deathMarkAttackModifier = combatant && defenderHost
        ? resolveMageWarsObjectDeathMarkAttackDiceModifier(state.core, combatant, defenderHost)
        : { value: 0, sourceObjectIds: [] };
    const aegisAttackDiceModifier = defenderHost
        ? resolveMageWarsObjectAegisAttackDiceModifier(state.core, defenderHost)
        : 0;
    const deathMarkEventPayload = deathMarkAttackModifier.value > 0
        ? {
            deathMarkDiceModifier: deathMarkAttackModifier.value,
            deathMarkSourceObjectIds: deathMarkAttackModifier.sourceObjectIds,
            deathMarkRoundNumber: state.core.turnNumber,
        }
        : {};

    const sourceAbilityId = attacker
        ? `mw.object.${attacker.sourceSpellCardId}.${attackProfile.id}`
        : `mw.mage.${attackProfile.id}`;
    const weakAttackDiceModifier = actingMage
        ? resolveMageWarsWeakAttackDiceModifier(actingMage)
        : attacker
            ? resolveMageWarsWeakAttackDiceModifier(attacker)
            : 0;
    const chargeDiceModifier = attacker ? resolveMageWarsObjectChargeDiceModifier(state.core, attacker, attackProfile) : 0;
    const meleeDiceModifier = actingMage && attackProfile.rangeKind === 'melee'
        ? resolveMageWarsMageMeleeModifier(state.core, actingMage)
        : attacker ? resolveMageWarsObjectMeleeDiceModifier(state.core, attacker, attackProfile) : 0;
    const attackDiceModifier = combatant ? resolveMageWarsObjectAttackDiceModifier(state.core, combatant) : { value: 0, sourceObjectIds: [] };
    const rangedDiceModifier = combatant && attackProfile.rangeKind === 'ranged'
        ? resolveMageWarsObjectRangedDiceModifier(state.core, combatant)
        : { value: 0, sourceObjectIds: [] };
    const bloodstrikePierceModifier = combatant ? resolveMageWarsObjectBloodstrikePierceModifier(combatant, attackProfile) : 0;
    const meleePierceModifier = attacker ? resolveMageWarsObjectMeleePierceModifier(state.core, attacker, attackProfile) : 0;
    const pierceModifier = bloodstrikePierceModifier + meleePierceModifier;
    const hasBloodstrikeVampiric = combatant ? hasMageWarsObjectBloodstrikeVampiricNextMelee(combatant, attackProfile) : false;
    const hasEnchantmentVampiric = combatant ? hasMageWarsObjectVampiricEnchantment(state.core, combatant, attackProfile) : false;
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

    function dazeMiss(strikeIndex: number, effectDieResult: number): MageWarsEvent[] {
        return [{
                type: MAGE_WARS_EVENTS.ARENA_OBJECT_ATTACK_DECLARED,
                payload: {
                    ownerId: attackerOwnerId!,
                    ...(attacker ? { attackerObjectId: attacker.id } : {}),
                    attackProfileId: attackProfile!.id,
                    attackName: attackProfile!.attackName,
                    targetPlayerId: target!.targetPlayerId,
                    targetObjectId: target!.targetObjectId,
                    targetZoneId: target!.zoneId,
                    diceResults: [],
                    effectDieResult,
                    strikeIndex,
                    strikeCount: attackProfile!.strikeCount,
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
                    targetPlayerId: target!.targetPlayerId,
                    targetObjectId: target!.targetObjectId,
                    sourceAbilityId,
                    statusTokenId: STATUS_TOKEN_IDS.DAZE,
                    effectDieResult,
                },
                sourceCommandType,
                timestamp,
            }];
    }
    // 规则书第 27 页。打击按顺序逐一结算，防御、攻击逆转和眩晕都只处理当前一击。
    const previous = params.nextStrike ?? state.core.activeCreatureAction?.strike;
    const multi = attackProfile.strikeCount > 1 && !!attacker && !params.redirectedStrike;
    const strikeIndex = multi ? previous?.index ?? 0 : 0;
    const progress = (hit: boolean): MageWarsEvent => ({
        type: MAGE_WARS_EVENTS.STRIKE_PROGRESS,
        payload: { strike: { attackerObjectId: attacker!.id, attackProfileId,
            targetObjectId, targetPlayerId, index: strikeIndex, hit: hit || !!previous?.hit } },
        sourceCommandType, timestamp,
    });
    const dazeCarrier = combatant;
    if (!params.dazeChecked && !skipPreDefenseEffects && dazeCarrier && hasMageWarsDazeStatus(dazeCarrier)) {
        const effectDieResult = random.d(12);
        if (isMageWarsDazeAttackMiss(effectDieResult)) {
            const missEvents = dazeMiss(strikeIndex, effectDieResult);
            if (multi) return [...missEvents, progress(false)];
            const counterstrikeEvent = allowCounterstrikeOpportunity
                ? createCounterstrikeAvailableEvent(
                    state.core,
                    sourceCommandType,
                    (attacker ?? attackerPlayer)!,
                    target,
                    attackProfile,
                    0,
                    timestamp,
                )
                : undefined;
            const guardRemovedEvent = removeGuardAfterMelee
                ? createGuardRemoval(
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

    if (evasion.disabled.length && !skipPreDefenseEffects) {
        const discarded = discardOtherMandatory(state.core, evasion.disabled, sourceCommandType, timestamp);
        const next = { ...state, core: discarded.reduce(reduceEvent, state.core) };
        return [...discarded, ...resolveMageWarsObjectAttackEvents({ ...params, state: next,
            skipPreAttackManaCosts: true, skipEnchantmentRevealWindow: true, dazeChecked: true })];
    }
    if (evasion.order && !skipPreDefenseEffects) {
        const { state: _state, random: _random, ...rest } = params;
        return [{ type: MAGE_WARS_EVENTS.COUNTER_ORDER, sourceCommandType, timestamp,
            payload: { ...evasion.order, continuation: { kind: 'object-attack',
                params: { ...rest, skipPreAttackManaCosts: true, dazeChecked: true } } } }];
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
                strikeIndex,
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
                    responseOwnerId: hiddenAttackReversal.ownerId, otherMandatory: evasion.otherMandatory,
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
        if (multi) events.push(progress(false));
        return events;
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
        const counterstrikeEvent = allowCounterstrikeOpportunity
            ? createCounterstrikeAvailableEvent(
                state.core,
                sourceCommandType,
                (attacker ?? attackerPlayer)!,
                target,
                attackProfile,
                0,
                timestamp,
            )
            : undefined;
        const guardRemovedEvent = removeGuardAfterMelee
            ? createGuardRemoval(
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

    const hiddenBlock = evasion.first?.sourceSpellCardId === 1806 ? evasion.first : undefined;
    if (allowDefenseOpportunity && hiddenBlock) {
        const cost = resolveMageWarsEnchantmentRevealManaCost(state.core, hiddenBlock);
        const canReveal = !attackUnavoidable && cost !== undefined && (state.core.players[hiddenBlock.ownerId]?.mana ?? 0) >= cost;
        if (canReveal) {
            const { state: _state, random: _random, ...continuation } = params;
            return [{ type: MAGE_WARS_EVENTS.ENCHANTMENT_REVEAL_WINDOW, payload: { objectId: hiddenBlock.id, ownerId: hiddenBlock.ownerId,
                context: { continuation: { kind: 'object-attack', params: { ...continuation, dazeChecked: true, skipPreAttackManaCosts: true, skipEnchantmentRevealWindow: true } },
                    objectIds: [], playerIds: [], zoneIds: [], passedObjectIds: [hiddenBlock.id], mandatoryPayment: true, otherMandatory: evasion.otherMandatory } }, sourceCommandType, timestamp }];
        }
        const blockEvents: MageWarsEvent[] = [{ type: MAGE_WARS_EVENTS.ARENA_OBJECT_DEFEATED, payload: { objectId: hiddenBlock.id, ownerId: hiddenBlock.ownerId, sourceAbilityId: 'mw.spell.1806.block', spellCardId: 1806 }, sourceCommandType, timestamp }];
        const objects = { ...state.core.objects };
        delete objects[hiddenBlock.id];
        return [...blockEvents, ...resolveMageWarsObjectAttackEvents({ ...params, state: { ...state, core: { ...state.core, objects } }, dazeChecked:true, skipEnchantmentRevealWindow: true, skipPreAttackManaCosts: true })];
    }

    const defenseAvailableEvent = allowDefenseOpportunity && (attacker || attackerPlayer)
        ? createDefenseAvailableEvent(
            state.core,
            sourceCommandType,
            (attacker ?? attackerPlayer)!,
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
    if (defenseAvailableEvent) return multi ? [progress(false), defenseAvailableEvent] : [defenseAvailableEvent];

    {
        const firstStrike = strikeIndex === 0 && !skipBattleFury;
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
            attackProfile.diceCount + weakAttackDiceModifier + attackDiceModifier.value + aegisAttackDiceModifier + targetTraitBonus
                + (firstStrike ? chargeDiceModifier + meleeDiceModifier + bloodthirstDiceModifier
                    + rangedDiceModifier.value + deathMarkAttackModifier.value + mageEquipmentAttackDiceModifier.value : 0),
            damageTypeAdjustment,
        );
        const onesOnly = target.incorporeal === true && !attackProfile.line.includes('以太')
            && !attacker?.attackOrTraitLine?.includes('以太');
        const roll = params.rolled?.roll ?? summarizeMageWarsAttackDice(rollMageWarsAttackDice(random, diceCount), onesOnly);
        const diceResults = roll.values;
        if (attackProfile.rangeKind === 'melee' && diceResults.length > 0) {
            hasRolledMeleeAttackDice = true;
        }
        const hasEffectDie = attacker ? hasMageWarsObjectAttackEffectDie(attacker, attackProfile.id) : false;
        const rawEffectDieResult = params.rolled ? params.rolled.rawEffectDieResult : hasEffectDie ? random.d(12) : undefined;
        if (!params.rolled) {
            const { state: _state, random: _random, ...attack } = params;
            const window = createMageWarsRevealWindowEvent(state, {
                continuation: { kind: 'object-attack', params: {
                    ...attack, allowDefenseOpportunity: false, skipPreDefenseEffects: true,
                } },
                rolled: { roll, rawEffectDieResult }, passedObjectIds: [],
                playerIds: targetPlayerId ? [targetPlayerId] : [], objectIds: targetObjectId ? [targetObjectId] : [], zoneIds: [],
            });
            if (window) return [window];
        }
        const effectDieResult = rawEffectDieResult === undefined
            ? undefined
            : rawEffectDieResult
                + damageTypeAdjustment.effectDieModifier
                + targetTraitBonus;
        const baseDamage = roll.total;
        const damageEvents = attackDamage(state.core, events, {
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
        });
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
                ...(firstStrike && (rangedDiceModifier.value !== 0) ? {
                    rangedDiceModifier: rangedDiceModifier.value,
                    rangedDiceModifierSourceObjectIds: rangedDiceModifier.sourceObjectIds,
                } : {}),
                ...(firstStrike && (chargeDiceModifier > 0) ? { chargeDiceModifier } : {}),
                ...(firstStrike && (meleeDiceModifier > 0) ? { meleeDiceModifier } : {}),
                ...(bloodthirstDiceModifier > 0 ? { bloodthirstDiceModifier } : {}),
                ...(firstStrike && (hasBloodstrikeVampiric) ? { vampiricNextMelee: true } : {}),
                ...(firstStrike && (hasEnchantmentVampiric || hasObjectVampiric) ? { vampiric: true } : {}),
                ...(pierceModifier > 0 ? { pierceModifier } : {}),
                ...(firstStrike ? deathMarkEventPayload : {}),
                ...actionCostPayload,
            },
            sourceCommandType,
            timestamp,
        });
        events.push(...damageEvents);

        appendCreatureAttackTriggers(events, state.core, combatant!.id, target.targetId,
            damageAmount, target.damage + accumulatedDamage + damageAmount >= target.life, sourceCommandType, timestamp);

        const manaDrain = attacker && strikeIndex === 0 && damageAmount > 0
            ? resolveMageWarsObjectAttackManaDrain(attacker, attackProfile.id)
            : 0;
        const targetController = state.core.players[target.ownerId];
        if (targetController && manaDrain > 0 && targetController.id !== attackerOwnerId
            && (target.targetPlayerId || targetObject?.kind === 'creature')) {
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
            ? attackTarget(state.core, target.targetObjectId, attackerZoneId, attackProfile.range?.min)
            : undefined;
        if (!onesOnly && effectDieResult !== undefined && attacker) {
            if (attackProfile.tauntMinEffectDie && effectDieResult >= attackProfile.tauntMinEffectDie
                && (target.targetPlayerId || (resolvedTargetObject?.kind === 'creature' && !isMageWarsMentalImmuneArenaObject(resolvedTargetObject)))) {
                events.push({ type: MAGE_WARS_EVENTS.TAUNTED,
                    payload: { sourceId: attacker.id, targetId: target.targetId }, sourceCommandType, timestamp });
            }
            const statusEffects = resolveMageWarsObjectAttackStatusTokenEffects(
                attacker,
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
        // 吸血只看第一次打击，超出剩余生命的伤害不能用于治疗。
        if (hasVampiric && strikeIndex === 0 && !skipBattleFury
            && (!targetObject || isMageWarsLivingArenaObject(targetObject))) {
            vampiricHealingDamage = Math.ceil(Math.min(damageAmount, Math.max(0, target.life - target.damage)) / 2);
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
        if (defeatEvent) events.push(defeatEvent);
    }

    const barrierTargetPlayerId = target.targetPlayerId ?? target.ownerId;
    if (
        !multi && barrierTargetPlayerId && !params.redirectedStrike && target.targetId !== (attacker?.id ?? attackerOwnerId)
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
            actingMage?.id,
            actingMage ? undefined : attacker?.id,
            target.targetObjectId,
        ));
    }

    if (hasVampiric && vampiricHealingDamage > 0 && combatant) {
        const vampiricSpellCardId = hasBloodstrikeVampiric
            ? BLOODSTRIKE_SPELL_CARD_ID
            : hasEnchantmentVampiric
                ? VAMPIRIC_ENCHANTMENT_SPELL_CARD_ID
                : attacker!.sourceSpellCardId;
        const vampiricSourceAbilityId = hasBloodstrikeVampiric
            ? BLOODSTRIKE_SPELL_SOURCE_ID
            : hasEnchantmentVampiric
                ? VAMPIRIC_ENCHANTMENT_SOURCE_ID
                : sourceAbilityId;
        events.push({
            type: MAGE_WARS_EVENTS.ARENA_OBJECT_ATTACK_VAMPIRIC_HEALING_AVAILABLE,
            payload: {
                playerId: attackerOwnerId,
                ...('kind' in combatant ? { attackerObjectId: combatant.id } : {}),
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

    if (multi) return [...events, progress(hasRolledMeleeAttackDice)];
    const counterstrikeEvent = allowCounterstrikeOpportunity
        ? createCounterstrikeAvailableEvent(
            state.core,
            sourceCommandType,
            (attacker ?? attackerPlayer)!,
            target,
            attackProfile,
            accumulatedDamage,
            timestamp,
        )
        : undefined;
    const guardRemovedEvent = removeGuardAfterMelee
        ? createGuardRemoval(
            state.core,
            sourceCommandType,
            target,
            attackProfile.rangeKind,
            timestamp,
        )
        : undefined;
    return [
        ...events,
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

// 最后一击全部结算后最多处理一次屏障。等屏障伤害结算后才判断能否反击。
export function resumeStrikes(state: MatchState<MageWarsCore>, strike: import('./events').StrikeProgress,
    sourceCommandType: string, timestamp: number, random: RandomFn): MageWarsEvent[] {
    const { attackerObjectId, attackProfileId, targetPlayerId, targetObjectId } = strike;
    const attacker = state.core.objects[attackerObjectId];
    const target = targetPlayerId ? state.core.players[targetPlayerId] : attackTarget(state.core, targetObjectId!);
    const profile = attacker && getMageWarsObjectAttackProfile(attacker, attackProfileId);
    const clear: MageWarsEvent = { type: MAGE_WARS_EVENTS.STRIKE_PROGRESS, payload: {}, sourceCommandType, timestamp };
    if (!target || ('defeated' in target && target.defeated)
        || target.damage >= resolveMageWarsObjectEffectiveLife(state.core, target)) return [clear];
    const ref = { targetObjectId, targetPlayerId };
    const remove = createGuardRemoval(state.core, sourceCommandType, ref, 'melee', timestamp);
    if (!profile || attacker.damage >= resolveMageWarsObjectEffectiveLife(state.core,attacker)) {
        return remove ? [clear, remove] : [clear];
    }
    if (strike.index + 1 < profile.strikeCount) {
        const nextStrike = { ...strike, index: strike.index + 1 };
        return [clear, ...resolveMageWarsObjectAttackEvents({
            state, sourceCommandType, timestamp, random, attackerObjectId, attackProfileId, ...ref,
            actionCost: 'none', skipPreAttackManaCosts: true, nextStrike,
        })];
    }
    if (strike.hit && !strike.barrierResolved) {
        const barrier = createMageWarsDamageBarrierEvents(state, sourceCommandType, timestamp, random,
            'kind' in target ? target.ownerId : target.id, undefined, attackerObjectId, targetObjectId);
        if (barrier.length) return [{ ...clear, payload: { strike: { ...strike, barrierResolved: true } } }, ...barrier];
    }
    const response = createCounterstrikeAvailableEvent(state.core, sourceCommandType, attacker,
        ref, profile, 0, timestamp) ?? remove;
    return response ? [clear, response] : [clear];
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
    dazeChecked?: boolean;
    selectedDefense?: string;
    state: MatchState<MageWarsCore>;
    sourceCommandType: string;
    timestamp: number;
    random: RandomFn;
    attackerId: PlayerId;
    defenderId: PlayerId;
    skipFearHelmet?: boolean;
    skipPreAttackManaCosts?: boolean;
    rolled?: import('./enchantmentRevealWindow').MageWarsPendingRoll;
    afterDefense?: boolean;
    skipEnchantmentRevealWindow?: boolean;
    skipPreDefenseEffects?: boolean;
    allowDefenseOpportunity?: boolean;
    actionCost?: 'normal' | 'none';
    /** 攻击逆转只重定向打击，响应步骤仍由原防御者执行。 */
    redirectedStrike?: boolean;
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
    if (!params.skipEnchantmentRevealWindow && (!skipFearHelmet || params.afterDefense)) {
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

    if (!params.skipPreAttackManaCosts && !params.skipPreDefenseEffects && !params.redirectedStrike) {
        const profile = mageMeleeProfile(attacker);
        const tax = resolveMageWarsObjectMeleeAttackManaTaxSources(state.core, attacker, defender.id, profile);
        const target = resolveObjectAttackTarget(state.core, { targetPlayerId: defender.id });
        if (tax.length && target) return [createMageWarsArenaObjectAttackManaCostAvailableEvent(
            sourceCommandType, timestamp, attacker, profile, target, params.actionCost,
            params.allowDefenseOpportunity !== false, true, true, undefined, [], tax,
        )];
    }
    const meleeEnd = (damage: number) => params.redirectedStrike ? undefined : createCounterstrikeAvailableEvent(
        state.core, sourceCommandType, attacker, { targetPlayerId: defender.id }, mageMeleeProfile(attacker), damage, timestamp,
    ) ?? createGuardRemoval(state.core, sourceCommandType, { targetPlayerId: defender.id }, 'melee', timestamp);
    const actionCostPayload = params.actionCost ? { actionCost: params.actionCost } : {};
    if (!params.dazeChecked && !params.skipPreDefenseEffects && hasMageWarsDazeStatus(attacker)) {
        const effectDieResult = random.d(12);
        if (isMageWarsDazeAttackMiss(effectDieResult)) {
            const guardRemoval = meleeEnd(0);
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
            }, ...(guardRemoval ? [guardRemoval] : [])];
        }
    }

    const evasion = evasionOrder(state.core, defenderId, params.selectedDefense);
    if (evasion.disabled.length && !params.skipPreDefenseEffects) {
        const discarded = discardOtherMandatory(state.core, evasion.disabled, sourceCommandType, timestamp);
        const next = { ...state, core: discarded.reduce(reduceEvent, state.core) };
        return [...discarded, ...resolveMageWarsBasicAttackEvents({ ...params, state: next, skipFearHelmet: true,
            skipPreAttackManaCosts: true, skipEnchantmentRevealWindow: true, dazeChecked: true })];
    }
    if (evasion.order && !params.skipPreDefenseEffects) {
        const { state: _state, random: _random, ...rest } = params;
        return [{ type: MAGE_WARS_EVENTS.COUNTER_ORDER, sourceCommandType, timestamp,
            payload: { ...evasion.order, continuation: { kind: 'basic-attack',
                params: { ...rest, skipPreAttackManaCosts: true, skipFearHelmet: true, dazeChecked: true } } } }];
    }
    const hiddenAttackReversal = !params.skipPreDefenseEffects && evasion.first?.sourceSpellCardId === 1904
        ? evasion.first : undefined;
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
                    responseOwnerId: hiddenAttackReversal.ownerId, otherMandatory: evasion.otherMandatory,
                    attackerPlayerId: attacker.id,
                    defenderPlayerId: defender.id,
                    attackProfileId: 'mage-basic-melee',
                    unavoidable: hasTemporaryNextMeleeUnavoidable(attacker),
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

    if (params.allowDefenseOpportunity !== false && !params.skipPreDefenseEffects) {
        const block = evasion.first?.sourceSpellCardId === 1806 ? evasion.first : undefined;
        if (block) {
            const cost = resolveMageWarsEnchantmentRevealManaCost(state.core, block);
            const canReveal = !hasTemporaryNextMeleeUnavoidable(attacker) && cost !== undefined && (state.core.players[block.ownerId]?.mana ?? 0) >= cost;
            if (canReveal) {
                const { state: _state, random: _random, ...continuation } = params;
                return [{ type: MAGE_WARS_EVENTS.ENCHANTMENT_REVEAL_WINDOW, payload: { objectId: block.id, ownerId: block.ownerId,
                    context: { continuation: { kind: 'basic-attack', params: { ...continuation, dazeChecked: true, skipFearHelmet: true, skipPreAttackManaCosts: true, skipEnchantmentRevealWindow: true } },
                        objectIds: [], playerIds: [], zoneIds: [], passedObjectIds: [block.id], mandatoryPayment: true, otherMandatory: evasion.otherMandatory } }, sourceCommandType, timestamp }];
            }
            const blockEvents: MageWarsEvent[] = [{ type: MAGE_WARS_EVENTS.ARENA_OBJECT_DEFEATED, payload: { objectId: block.id, ownerId: block.ownerId, sourceAbilityId: 'mw.spell.1806.block', spellCardId: 1806 }, sourceCommandType, timestamp }];
            const objects = { ...state.core.objects };
            delete objects[block.id];
            return [...blockEvents, ...resolveMageWarsBasicAttackEvents({ ...params, state: { ...state, core: { ...state.core, objects } }, dazeChecked:true, skipFearHelmet:true, skipPreAttackManaCosts:true, skipEnchantmentRevealWindow: true })];
        }
        const defenseAvailable = createMageDefenseAvailableEvent(state.core, sourceCommandType, attackerId, defenderId,
            'mage-basic-melee', 'normal', timestamp);
        if (defenseAvailable && !hasTemporaryNextMeleeUnavoidable(attacker)) return [defenseAvailable];
    }

    const mark = resolveMageWarsObjectDeathMarkAttackDiceModifier(state.core, attacker, defender);
    const diceCount = resolveMageWarsBasicMeleeDice(state.core, attacker, defender);
    const roll = params.rolled?.roll ?? summarizeMageWarsAttackDice(rollMageWarsAttackDice(random, diceCount));
    if (!params.rolled) {
        const { state: _state, random: _random, ...attack } = params;
        const window = createMageWarsRevealWindowEvent(state, {
            continuation: { kind: 'basic-attack', params: {
                ...attack, skipFearHelmet: true, allowDefenseOpportunity: false, skipPreDefenseEffects: true,
            } },
            rolled: { roll }, passedObjectIds: [], playerIds: [defenderId], objectIds: [], zoneIds: [],
        });
        if (window) return [window];
    }
    const diceResults = roll.values;
    const baseDamage = roll.total;
    const damageEvents = attackDamage(state.core, [], {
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
        }, { normalDamage: roll.normal, pierce: attacker.temporaryTraits?.nextMeleePierceModifier }),
        timestamp,
    });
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
            ...(mark.value ? { deathMarkSourceObjectIds: mark.sourceObjectIds } : {}),
            ...actionCostPayload,
        },
        sourceCommandType,
        timestamp,
    }, ...damageEvents];
    appendCreatureAttackTriggers(events, state.core, attacker.id, defender.id, damageAmount,
        defender.damage + damageAmount >= resolveMageWarsObjectEffectiveLife(state.core, defender), sourceCommandType, timestamp);
    const bloodstrike = hasMageWarsObjectBloodstrikeVampiricNextMelee(attacker, mageMeleeProfile(attacker));
    if (damageAmount > 0 && (bloodstrike || hasMageWarsObjectVampiricEnchantment(state.core, attacker, mageMeleeProfile(attacker)))) {
        events.push({
            type: MAGE_WARS_EVENTS.ARENA_OBJECT_ATTACK_VAMPIRIC_HEALING_AVAILABLE,
            payload: {
                playerId: attacker.id, damagedTargetPlayerId: defender.id,
                spellCardId: bloodstrike ? BLOODSTRIKE_SPELL_CARD_ID : VAMPIRIC_ENCHANTMENT_SPELL_CARD_ID,
                sourceAbilityId: bloodstrike ? BLOODSTRIKE_SPELL_SOURCE_ID : VAMPIRIC_ENCHANTMENT_SOURCE_ID,
                healing: Math.ceil(Math.min(damageAmount, Math.max(0, resolveMageWarsObjectEffectiveLife(state.core, defender) - defender.damage)) / 2),
            }, sourceCommandType, timestamp,
        });
    }
    if (!params.redirectedStrike && attacker.id !== defender.id && diceResults.length > 0 && defender.damage + damageAmount < resolveMageWarsObjectEffectiveLife(state.core, defender)) {
        events.push(...createMageWarsDamageBarrierEvents(
            state,
            sourceCommandType,
            timestamp,
            random,
            defender.id,
            attacker.id,
        ));
    }
    const guardRemoval = meleeEnd(damageAmount);
    if (guardRemoval) events.push(guardRemoval);
    if (defender.damage + damageAmount >= resolveMageWarsObjectEffectiveLife(state.core, defender)) {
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
    paid?: import('./events').MageWarsSpellCastStartedEvent['payload'],
    selectedResponseId?: string,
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
            if (hasMageWarsKnownEnchantment(state.core, spell.name, {
                targetPlayerId: object.anchoredToPlayerId, targetObjectId: object.anchoredToObjectId,
                targetZoneId: object.anchoredToZoneId,
            }, undefined, object.id)) {
                events.push({ type: MAGE_WARS_EVENTS.ARENA_OBJECT_DEFEATED, payload: {
                    objectId: object.id, ownerId: object.ownerId, sourceAbilityId: 'mw.enchantment.duplicate', spellCardId: spell.spellCardId,
                }, sourceCommandType: command.type, timestamp });
                return events;
            }
            const target = object.anchoredToObjectId ? getArenaObject(state.core, object.anchoredToObjectId) : undefined;
            if (object.sourceSpellCardId === 1908 && object.anchoredToPlayerId) {
                events.push({ type: MAGE_WARS_EVENTS.ARENA_OBJECT_RESTRAINED, payload: {
                    objectId: object.anchoredToPlayerId, restrainedByObjectId: object.id,
                    sourceAbilityId: 'mw.spell.1908.reveal', spellCardId: 1908,
                }, sourceCommandType: command.type, timestamp });
            }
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
            const actualCastManaCost = paid?.manaCost ?? ((
                isMageWarsStatusHealingSpell(costResolution.spell)
                || isMageWarsToxinPurificationSpell(costResolution.spell)
                || isMageWarsEnchantmentRelocationSpell(costResolution.spell)
                || isMageWarsForcePushSpell(costResolution.spell)
                || command.payload.extensionWallEdgeId !== undefined
            )
                ? command.payload.manaCost
                : costResolution.manaCost);
            const spellAtCast = resolveMageWarsCastSpeed(state.core, caster, costResolution.spell, state.sys.phase as MageWarsPhase, command.payload.useQuickSummon);
            const castMode = paid?.castMode ?? resolveMageWarsSpellCastMode(
                state.sys.phase as MageWarsPhase,
                caster,
                spellAtCast,
                {
                    stunned: caster.kind === 'mage' && hasMageWarsStunStatus(player),
                    quickcastReady: !command.payload.useMageAction && player.quickcastReady && !player.temporaryTraits?.quickActionAfterMoveAvailable,
                },
            );
            if (!castMode) return [];
            const objectManaCost = paid ? paid.objectManaCost : caster.kind === 'arena-object'
                ? resolveMageWarsObjectManaContribution(state.core.objects[caster.objectId], costResolution.spell, actualCastManaCost)
                : undefined;
            const playerManaCost = caster.kind === 'arena-object'
                ? actualCastManaCost - (objectManaCost ?? 0)
                : actualCastManaCost;
            const boundSourceObjectId = paid ? paid.boundSourceObjectId : caster.kind === 'mage'
                ? resolveMageWarsBoundSpellSource(state.core, command.playerId, command.payload.spellCardId, command.payload.boundSourceObjectId)?.id
                : undefined;
            const boundSource = boundSourceObjectId ? { boundSourceObjectId } : {};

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

            const payment = paid ?? {
                playerId: command.playerId, caster, spellCardId: command.payload.spellCardId,
                manaCost: actualCastManaCost, castMode, playerManaCost,
                ...(spellAtCast !== costResolution.spell ? { usedQuickSummon: true } : {}),
                ...(objectManaCost === undefined ? {} : { objectManaCost }), ...boundSource,
            };
            const startEvents: MageWarsEvent[] = paid ? [] : [{
                type: MAGE_WARS_EVENTS.SPELL_CAST_STARTED, payload: payment, sourceCommandType: command.type, timestamp,
            }, ...(costReductionEvent ? [costReductionEvent] : [])];
            const targetObject = command.payload.targetObjectId
                ? getArenaObject(state.core, command.payload.targetObjectId)
                : undefined;
            // 瓦解和炎爆在牌面上以法师为目标，装备只是额外选择（FAQ 第 17 页）。
            const wearerId = targetObject?.kind === 'equipment' && costResolution.spell.targetRule === '法师'
                ? targetObject.anchoredToPlayerId : undefined;
            if (!skipEnchantmentRevealWindow) {
                const targetId = command.payload.targetPlayerId ?? wearerId;
                const targetPlayer = targetId ? state.core.players[targetId] : undefined;
                const casterObject = command.payload.casterObjectId ? state.core.objects[command.payload.casterObjectId] : undefined;
                const afterPayment = { ...state, core: startEvents.reduce(reduceEvent, state.core) };
                const area = command.payload.targetZoneId && isMageWarsAreaTargetSpell(costResolution.spell)
                    ? getArenaZone(afterPayment.core, command.payload.targetZoneId) : undefined;
                const window = createMageWarsRevealWindowEvent(afterPayment, {
                    continuation: { kind: 'cast', command, timestamp, payment },
                    objectIds: [casterObject?.id, targetObject?.id, ...(area?.objectIds ?? [])].filter((id): id is string => Boolean(id)),
                    playerIds: [casterObject ? undefined : player.id, targetPlayer?.id, ...(area?.occupantIds ?? [])].filter((id): id is string => Boolean(id)),
                    zoneIds: [casterObject?.zoneId ?? player.mageZoneId, targetObject?.zoneId, targetPlayer?.mageZoneId, command.payload.targetZoneId].filter((id): id is NonNullable<typeof id> => Boolean(id)),
                    passedObjectIds: [],
                });
                if (window) return [...startEvents, window];
            }
            // 法力失效和魔法逆转比较的是施法者与结界控制者，不能以目标的归属代替。
            const redirectTarget = wearerId ? { playerId: wearerId }
                : targetObject ? { objectId: targetObject.id }
                : command.payload.targetPlayerId ? { playerId: command.payload.targetPlayerId } : undefined;
            const targetResponses = redirectTarget && isMageWarsTargetSpellCounterTriggerSpell(costResolution.spell)
                ? (redirectTarget.objectId
                    ? resolveMageWarsHiddenResponseEnchantmentsAttachedToObject(state.core, redirectTarget.objectId)
                    : resolveMageWarsHiddenResponseEnchantmentsAttachedToPlayer(state.core, redirectTarget.playerId!))
                    .filter(o => o.ownerId !== command.playerId && (o.sourceSpellCardId === 1901 || o.sourceSpellCardId === 1905))
                : [];
            const casterResponses = isMageWarsQuickSpell(spellAtCast)
                ? (caster.kind === 'arena-object'
                    ? resolveMageWarsHiddenResponseEnchantmentsAttachedToObject(state.core, caster.objectId)
                    : resolveMageWarsHiddenResponseEnchantmentsAttachedToPlayer(state.core, command.playerId))
                    .filter(o => o.sourceSpellCardId === 1825)
                : [];
            const responses = [...targetResponses, ...casterResponses];
            const priority = responses.find(o => o.ownerId === state.core.currentPlayerId) ?? responses[0];
            const sources = responses.filter(o => o.ownerId === priority.ownerId).map(o => o.id);
            if (sources.length > 1 && !selectedResponseId) {
                return [...startEvents, { type: MAGE_WARS_EVENTS.COUNTER_ORDER,
                    payload: { command, payment, ownerId: priority.ownerId, sources },
                    sourceCommandType: command.type, timestamp }];
            }
            const responseObject = selectedResponseId ? responses.find(o => o.id === selectedResponseId) : priority;
            const otherMandatory = responses.filter(o => o !== responseObject).map(o => o.id);
            if (responseObject) {
                const redirectResponseCardId = resolveMageWarsSpellRedirectResponseCardId(responseObject);
                if (redirectResponseCardId) {
                    const responseId = [
                        'mw-spell-redirect-response',
                        responseObject.id,
                        command.playerId,
                        command.payload.targetObjectId ?? command.playerId,
                        timestamp,
                    ].join('-');
                    return [...startEvents, {
                        type: MAGE_WARS_EVENTS.ENCHANTMENT_RESPONSE_REQUIRED,
                        payload: {
                            context: {
                                kind: 'spell-redirect',
                                responseId,
                                responseCardId: redirectResponseCardId,
                                responseObjectId: responseObject.id,
                                responseOwnerId: responseObject.ownerId, otherMandatory,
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
                const responseId = [
                    'mw-spell-response',
                    responseObject.id,
                    command.playerId,
                    command.payload.targetObjectId ?? command.playerId,
                    timestamp,
                ].join('-');
                return [...startEvents, {
                    type: MAGE_WARS_EVENTS.ENCHANTMENT_RESPONSE_REQUIRED,
                    payload: {
                        context: {
                            kind: 'spell-counter',
                            responseId,
                            responseCardId,
                            responseObjectId: responseObject.id,
                            responseOwnerId: responseObject.ownerId, otherMandatory,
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
                            ...(responseObject.sourceSpellCardId === 1901 && targetObject ? { targetObjectId: targetObject.id } : {}),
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
                    ...(payment.usedQuickSummon ? { usedQuickSummon: true } : {}),
                    ...(paid ? { paymentAlreadyApplied: true } : {}),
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

            return [castEvent, ...(!paid && costReductionEvent ? [costReductionEvent] : []), ...abilityEvents];
        }

        case MAGE_WARS_COMMANDS.USE_MAGE_ABILITY: {
            const ability = getMageWarsMageAbilityFromConfig(player.mageId, command.payload.abilityId);
            const targetObject = command.payload.targetObjectId
                ? getArenaObject(state.core, command.payload.targetObjectId)
                : command.payload.targetPlayerId ? state.core.players[command.payload.targetPlayerId] : undefined;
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
                    const amount = restorationAmount(ability, targetObject, command.payload, statusTokenId);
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
                    ...(requiresMageWarsStandardWallPassage(state.core, player, command.payload.toZoneId) ? { actionCost: 'standard' as const }
                        : canMageWarsArenaObjectUseSwiftFreeMove(state.core, player) ? { actionCost: 'none' as const } : {}),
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
            if (command.payload.targetObjectId !== undefined) {
                return resolveMageWarsObjectAttackEvents({
                    state, sourceCommandType: command.type, timestamp, random,
                    attackerPlayerId: command.playerId, attackProfileId: 'mage-basic-melee',
                    targetObjectId: command.payload.targetObjectId,
                });
            }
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
                allowCounterstrikeOpportunity: true,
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
