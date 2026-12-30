import { attackDamage } from './damageRules';
import { attackTarget, combatObjects, attackSightBlocked } from './wallTargets';
import { appendCreatureAttackTriggers } from './attackTriggers';
import { resolveEquipmentPlacement } from './equipment';
import {
    createAbilityExecutorRegistry,
    type AbilityContext,
    type AbilityResult,
} from '../../../engine/primitives/ability';
import { createDamageCalculation } from '../../../engine/primitives/damageCalculation';
import type { MatchState, PlayerId, RandomFn } from '../../../engine/types';
import { getMageWarsSpellCardFromConfig, type MageWarsConfigSpellCard } from '../data/configPackage';
import { getMageWarsSpellAbilityId, mageWarsAbilityRegistry } from './abilityCatalog';
import { MAGE_WARS_COMMANDS, type MageWarsCastSpellCommand } from './commands';
import {
    createMageWarsMageEquipmentArmorDamageModifiers,
    resolveMageWarsTargetTraitAttackBonus,
    createMageWarsObjectArmorDamageModifiers,
    resolveMageWarsMageEquipmentAttackDiceModifier,
    resolveMageWarsMageEquipmentTraitText,
} from './damageRules';
import { MAGE_WARS_EVENTS } from './events';
import { evasionOrder, createMageWarsRevealWindowEvent } from './enchantmentRevealWindow';
import { rollMageWarsAttackDice, summarizeMageWarsAttackDice } from './attackDice';
import { STATUS_TOKEN_IDS, type ArenaZoneId, type StatusTokenId } from './ids';
import type { MageWarsArenaObjectKind, MageWarsArenaObjectState, MageWarsCore, MageWarsEvent, MageWarsWallState } from './types';
import { getStatusTokenAmount } from './statusTokens';
import {
    canMageWarsStatusTokenAffectArenaObject,
    isMageWarsSpellBindingStaffSpell,
    isMageWarsAreaTargetSpell,
    isMageWarsDirectAttackTargetObject,
    resolveMageWarsEnchantmentRevealManaCost,
    isMageWarsChainLightningSpell,
    isMageWarsChainLightningTargetObject,
    getMageWarsZoneDistance,
    isMageWarsHiddenEnchantmentArenaObject,
    isMageWarsAnimalArenaObject,
    isMageWarsBanishedArenaObject,
    isMageWarsIntermittentJetSpell,
    isMageWarsFlyingArenaObject,
    actualMageWarsHealing,
    isMageWarsLivingArenaObject,
    isMageWarsNonlivingArenaObject,
    isMageWarsIncorporealObject,
    isMageWarsRouseTheBeastTarget,
    isMageWarsSleepSpellTarget,
    isMageWarsTeleportSpellTarget,
    isMageWarsEquipmentArenaObject,
    isMageWarsVisibleEnchantmentArenaObject,
    isMageWarsManaSiphonSpell,
    isMageWarsVisibleAttachedEnchantmentArenaObject,
    isMageWarsToxinEnchantmentArenaObject,
    isMageWarsToxinStatusToken,
    isMageWarsUnmovableArenaObject,
    parseMageWarsDirectDamageDiceCount,
    parseMageWarsHealingDiceCount,
    parseMageWarsManaDrainDiceCount,
    parseMageWarsSpellAttackProfile,
    getMageWarsPlayerDefenseProfiles,
    getMageWarsObjectDefenseProfiles,
    isMageWarsObjectDefenseProfileReady,
    isMageWarsDefenseDisabledByStatus,
    hasMageWarsDazeStatus, isMageWarsDazeAttackMiss,
    isMageWarsPlayerDefenseProfileReady,
    isMageWarsObjectDefenseProfileAutomatic,
    resolveMageWarsDamageTypeAdjustment, resolveMageWarsObjectRangedDiceModifier, resolveMageWarsObjectDeathMarkAttackDiceModifier,
    resolveMageWarsDamageTypeImmunity,
    resolveMageWarsModifiedAttackDiceCount,
    resolveMageWarsObjectAegisAttackDiceModifier,
    resolveMageWarsObjectEffectiveArmor,
    resolveMageWarsObjectEffectiveLife,
    resolveMageWarsChainLightningEffectDieResult,
    resolveMageWarsAttackPushEffect,
    resolveMageWarsSpellCastChoiceFamily,
    resolveMageWarsTeleportSpellManaCostForTargetZone,
    resolveMageWarsStealEnchantmentNewTargetZoneId,
    resolveMageWarsSpellTargetZoneId,
    resolveMageWarsEnchantmentsAttachedToObject,
    resolveMageWarsEnchantmentZoneId,
    resolveMageWarsVisibleEnchantmentZoneId,
    resolveMageWarsToxinEnchantmentsAttachedToObject,
    resolveMageWarsAttackStatusTokenEffects,
    resolveMageWarsWallPassageDamage,
    type MageWarsSpellCastChoiceFamily,
} from './spellRules';
import { doesMageWarsWallBlockLineOfSight, getArenaObject, getArenaZone, removeArenaObject, resolveMageWarsWallEdgeZones } from './utils';
import { createMageWarsWallPassageDamageAvailableEvents } from './wallPassage';

export interface MageWarsSpellAbilityContext extends AbilityContext {
    cardOwnerId?: string;
    state: MatchState<MageWarsCore>;
    command: MageWarsCastSpellCommand;
    random: RandomFn;
    spell: MageWarsConfigSpellCard;
    manaCost: number;
    chainPath?: import('./events').ChainPath;
    rolled?: import('./enchantmentRevealWindow').MageWarsPendingRoll;
    skipDefense?: boolean;
    dazeChecked?: boolean;
    selectedDefense?: string;
    skipEnchantmentRevealWindow?: boolean;
}

export interface MageWarsSpellAbilityInput {
    ownerId: string;
    cardOwnerId?: string;
    timestamp: number;
    state: MatchState<MageWarsCore>;
    command: MageWarsCastSpellCommand;
    random: RandomFn;
    spell: MageWarsConfigSpellCard;
    manaCost: number;
    chainPath?: import('./events').ChainPath;
    rolled?: import('./enchantmentRevealWindow').MageWarsPendingRoll;
    skipDefense?: boolean;
    dazeChecked?: boolean;
    selectedDefense?: string;
    skipEnchantmentRevealWindow?: boolean;
}

export const mageWarsSpellAbilityExecutorRegistry = createAbilityExecutorRegistry<
    MageWarsSpellAbilityContext,
    MageWarsEvent
>('mage-wars-spell-ability-executors');

export const MAGE_WARS_SPELL_ABILITY_EXECUTION_TAG = 'spell-cast' as const;

type MageWarsSpellCastFamilyExecutor = (
    ctx: MageWarsSpellAbilityContext,
) => AbilityResult<MageWarsEvent>;

interface MageWarsResolvedAttackTarget {
    targetId: string;
    ownerId: PlayerId;
    targetPlayerId?: PlayerId;
    targetObjectId?: string;
    zoneId: MageWarsArenaObjectState['zoneId'];
    life: number;
    damage: number;
    armor?: number;
    flying?: boolean;
    nonliving?: boolean;
    incorporeal?: boolean;
    typeLine?: string;
    schoolLine?: string;
    attackOrTraitLine?: string;
    rulesText?: string;
    statusTokens: Partial<Record<StatusTokenId, number>>;
}

interface MageWarsResolvedHealingTarget {
    targetPlayerId?: PlayerId;
    targetObjectId?: string;
    targetZoneId?: MageWarsArenaObjectState['zoneId'];
    damage: number;
}

interface MageWarsResolvedDirectDamageTarget {
    targetId: string;
    ownerId: PlayerId;
    targetPlayerId?: PlayerId;
    targetObjectId?: string;
    targetZoneId: MageWarsArenaObjectState['zoneId'];
    life: number;
    damage: number;
}

function rollAttackDice(random: RandomFn, diceCount: number): number[] {
    return Array.from({ length: diceCount }, () => random.d(3) - 1);
}

function resolveAttackTargetFromArenaObject(
    core: MageWarsCore,
    object: MageWarsArenaObjectState,
): MageWarsResolvedAttackTarget {
    return {
        targetId: object.id,
        ownerId: object.ownerId,
        targetObjectId: object.id,
        zoneId: object.zoneId,
        life: resolveMageWarsObjectEffectiveLife(core, object),
        damage: object.damage,
        armor: resolveMageWarsObjectEffectiveArmor(core, object),
        flying: isMageWarsFlyingArenaObject(object, core),
        nonliving: isMageWarsNonlivingArenaObject(object),
        incorporeal: isMageWarsIncorporealObject(object),
        typeLine: object.typeLine,
        schoolLine: object.schoolLine,
        attackOrTraitLine: object.attackOrTraitLine,
        rulesText: object.rulesText,
        statusTokens: object.statusTokens,
    };
}

function canStatusTokenAffectResolvedAttackTarget(
    statusTokenId: StatusTokenId,
    target: MageWarsResolvedAttackTarget,
    core: MageWarsCore,
): boolean {
    if (!target.targetObjectId) return true;
    const object = attackTarget(core, target.targetObjectId);
    return object ? canMageWarsStatusTokenAffectArenaObject(statusTokenId, object) : false;
}

function createSpellAttackStatusEffectAvailableEvent(
    ctx: MageWarsSpellAbilityContext,
    target: MageWarsResolvedAttackTarget,
    sourceAbilityId: string,
    statusTokenId: StatusTokenId,
    amount: number,
    effectDieResult: number,
): MageWarsEvent {
    return {
        type: MAGE_WARS_EVENTS.SPELL_ATTACK_STATUS_EFFECT_AVAILABLE,
        payload: {
            sourcePlayerId: ctx.ownerId,
            targetPlayerId: target.targetPlayerId,
            targetObjectId: target.targetObjectId,
            statusTokenId,
            amount,
            sourceAbilityId,
            spellCardId: ctx.spell.spellCardId,
            effectDieResult,
        },
        sourceCommandType: ctx.command.type,
        timestamp: ctx.timestamp,
    };
}

function createSpellAttackPushAvailableEvent(
    ctx: MageWarsSpellAbilityContext,
    target: MageWarsResolvedAttackTarget,
    sourceAbilityId: string,
    toZoneId: ArenaZoneId,
    effectDieResult: number,
): MageWarsEvent {
    return {
        type: MAGE_WARS_EVENTS.SPELL_ATTACK_PUSH_AVAILABLE,
        payload: {
            sourcePlayerId: ctx.ownerId,
            spellCardId: ctx.spell.spellCardId,
            sourceAbilityId,
            targetPlayerId: target.targetPlayerId,
            targetObjectId: target.targetObjectId,
            fromZoneId: target.zoneId,
            toZoneId,
            effectDieResult,
        },
        sourceCommandType: ctx.command.type,
        timestamp: ctx.timestamp,
    };
}

function createSpellAttackDefeatAvailableEvent(
    ctx: MageWarsSpellAbilityContext,
    target: MageWarsResolvedAttackTarget,
    sourceAbilityId: string,
): MageWarsEvent | undefined {
    if (!target.targetPlayerId && !target.targetObjectId) return undefined;
    return {
        type: MAGE_WARS_EVENTS.SPELL_ATTACK_DEFEAT_AVAILABLE,
        payload: {
            sourcePlayerId: ctx.ownerId,
            sourceAbilityId,
            spellCardId: ctx.spell.spellCardId,
            targetPlayerId: target.targetPlayerId,
            targetObjectId: target.targetObjectId,
            targetObjectOwnerId: target.targetObjectId ? target.ownerId : undefined,
        },
        sourceCommandType: ctx.command.type,
        timestamp: ctx.timestamp,
    };
}

function createSpellDirectDamageHealingAvailableEvent(
    ctx: MageWarsSpellAbilityContext,
    target: MageWarsResolvedDirectDamageTarget,
    sourceAbilityId: string,
    diceResults: number[],
    healing: number,
): MageWarsEvent {
    return {
        type: MAGE_WARS_EVENTS.SPELL_DIRECT_DAMAGE_HEALING_AVAILABLE,
        payload: {
            sourcePlayerId: ctx.ownerId,
            sourceAbilityId,
            spellCardId: ctx.spell.spellCardId,
            healingTargetPlayerId: ctx.ownerId,
            damagedTargetPlayerId: target.targetPlayerId,
            damagedTargetObjectId: target.targetObjectId,
            diceResults,
            healing,
        },
        sourceCommandType: ctx.command.type,
        timestamp: ctx.timestamp,
    };
}

function createSpellDirectDamageDefeatAvailableEvent(
    ctx: MageWarsSpellAbilityContext,
    target: MageWarsResolvedDirectDamageTarget,
    sourceAbilityId: string,
): MageWarsEvent | undefined {
    if (!target.targetPlayerId && !target.targetObjectId) return undefined;
    return {
        type: MAGE_WARS_EVENTS.SPELL_DIRECT_DAMAGE_DEFEAT_AVAILABLE,
        payload: {
            sourcePlayerId: ctx.ownerId,
            sourceAbilityId,
            spellCardId: ctx.spell.spellCardId,
            targetPlayerId: target.targetPlayerId,
            targetObjectId: target.targetObjectId,
            targetObjectOwnerId: target.targetObjectId ? target.ownerId : undefined,
        },
        sourceCommandType: ctx.command.type,
        timestamp: ctx.timestamp,
    };
}

function createSpellObjectDestructionAvailableEvent(
    ctx: MageWarsSpellAbilityContext,
    targetObject: MageWarsArenaObjectState,
    destructionKind: 'dissolve' | 'dispel' | 'explode',
): MageWarsEvent {
    return {
        type: MAGE_WARS_EVENTS.SPELL_OBJECT_DESTRUCTION_AVAILABLE,
        payload: {
            sourcePlayerId: ctx.ownerId,
            sourceAbilityId: ctx.sourceId,
            spellCardId: ctx.spell.spellCardId,
            targetObjectId: targetObject.id,
            targetObjectOwnerId: targetObject.ownerId,
            destructionKind,
            explodeTargetPlayerId: destructionKind === 'explode'
                ? targetObject.anchoredToPlayerId
                : undefined,
        },
        sourceCommandType: ctx.command.type,
        timestamp: ctx.timestamp,
    };
}

function normalizeObjectIdPart(value: string): string {
    return value.replace(/[^a-zA-Z0-9_-]/g, '_');
}

function createSpellAttackMissedByImmunityEvent(
    ctx: MageWarsSpellAbilityContext,
    target: MageWarsResolvedAttackTarget,
    immunityDamageTypes: string[],
): MageWarsEvent {
    return {
        type: MAGE_WARS_EVENTS.ATTACK_MISSED,
        payload: {
            targetPlayerId: target.targetPlayerId,
            targetObjectId: target.targetObjectId,
            sourceAbilityId: ctx.sourceId,
            immunityDamageTypes,
        },
        sourceCommandType: ctx.command.type,
        timestamp: ctx.timestamp,
    };
}

function createSpellMageDefenseAvailableEvent(
    ctx: MageWarsSpellAbilityContext,
    target: MageWarsResolvedAttackTarget,
): MageWarsEvent | undefined {
    if (ctx.skipDefense || ctx.spell.attackOrTraitLine?.includes('无法回避')) return undefined;
    const defender = target.targetPlayerId ? ctx.state.core.players[target.targetPlayerId] : undefined;
    const defenderObject = target.targetObjectId ? attackTarget(ctx.state.core, target.targetObjectId) : undefined;
    if (!defender && !defenderObject) return undefined;
    const profiles = (defenderObject
        ? getMageWarsObjectDefenseProfiles(defenderObject, ctx.state.core).filter((profile) => isMageWarsObjectDefenseProfileReady(defenderObject, profile, 'ranged'))
        : getMageWarsPlayerDefenseProfiles(ctx.state.core, defender!).filter((profile) => isMageWarsPlayerDefenseProfileReady(defender!, profile, 'ranged')))
        .filter((profile) => !isMageWarsDefenseDisabledByStatus(defenderObject ?? defender!) || profile.ignoresStatus === true);
    if (profiles.length === 0) return undefined;
    const requiredDefenseProfile = profiles.find(isMageWarsObjectDefenseProfileAutomatic);
    const availableProfiles = requiredDefenseProfile ? [requiredDefenseProfile] : profiles;
    return {
        type: MAGE_WARS_EVENTS.DEFENSE_AVAILABLE,
        payload: {
            ownerId: defenderObject?.ownerId ?? defender!.id,
            attackerId: ctx.ownerId,
            ...(defenderObject ? { defenderObjectId: defenderObject.id } : { defenderId: defender!.id }),
            incomingAttackProfileId: `spell-${ctx.spell.spellCardId}`,
            defenseProfileIds: availableProfiles.map((profile) => profile.id),
            ...(requiredDefenseProfile ? { requiredDefenseProfileId: requiredDefenseProfile.id } : {}),
            sourceAbilityId: ctx.sourceId,
            actionCost: 'none',
            allowCounterstrikeOpportunity: false,
            removeGuardAfterMelee: false,
            spellCardId: ctx.spell.spellCardId,
            spellPayload: ctx.command.payload,
            chainPath: ctx.chainPath,
        },
        sourceCommandType: ctx.command.type,
        timestamp: ctx.timestamp,
    };
}

function createArenaObjectInstanceId(ctx: MageWarsSpellAbilityContext): string {
    return createArenaObjectInstanceIdForSpell(ctx, ctx.spell.spellCardId);
}

function createHiddenEnchantmentInstanceId(ctx: MageWarsSpellAbilityContext): string {
    const prefix = `mwobj-${normalizeObjectIdPart(ctx.ownerId)}-hidden`;
    let sequence = ctx.state.core.nextObjectSequence ?? 1;
    while (ctx.state.core.objects[`${prefix}-${sequence}`]) sequence += 1;
    return `${prefix}-${sequence}`;
}

function createArenaObjectInstanceIdForSpell(
    ctx: MageWarsSpellAbilityContext,
    sourceSpellCardId: number,
): string {
    const existingCount = Object.values(ctx.state.core.objects).filter((object) => (
        object.ownerId === ctx.ownerId
        && object.sourceSpellCardId === sourceSpellCardId
    )).length;
    const prefix = ['mwobj', normalizeObjectIdPart(ctx.ownerId), sourceSpellCardId].join('-');
    let suffix = existingCount + 1;
    while (ctx.state.core.objects[`${prefix}-${suffix}`]) suffix += 1;
    return `${prefix}-${suffix}`;
}

function createWallInstanceId(ctx: MageWarsSpellAbilityContext, edgeId: string): string {
    const existingCount = Object.values(ctx.state.core.walls ?? {}).filter((wall) => (
        wall.ownerId === ctx.ownerId
        && wall.sourceSpellCardId === ctx.spell.spellCardId
    )).length;
    return [
        'mwwall',
        normalizeObjectIdPart(ctx.ownerId),
        edgeId,
        existingCount + 1,
    ].join('-');
}

function buildArenaObject(
    ctx: MageWarsSpellAbilityContext,
    kind: MageWarsArenaObjectKind,
    zoneId: string,
    anchor?: Pick<MageWarsArenaObjectState, 'anchoredToObjectId' | 'anchoredToPlayerId' | 'anchoredToZoneId'>,
): MageWarsArenaObjectState | undefined {
    return buildArenaObjectFromSpell(ctx, ctx.spell, kind, zoneId, anchor);
}

function buildArenaObjectFromSpell(
    ctx: MageWarsSpellAbilityContext,
    sourceSpell: MageWarsConfigSpellCard,
    kind: MageWarsArenaObjectKind,
    zoneId: string,
    anchor?: Pick<MageWarsArenaObjectState, 'anchoredToObjectId' | 'anchoredToPlayerId' | 'anchoredToZoneId'>,
): MageWarsArenaObjectState | undefined {
    if (sourceSpell.life === undefined || sourceSpell.armor === undefined) return undefined;

    return {
        id: createArenaObjectInstanceIdForSpell(ctx, sourceSpell.spellCardId),
        kind,
        ownerId: ctx.ownerId,
        sourceSpellCardId: sourceSpell.spellCardId,
        sourceObjectId: sourceSpell.objectId,
        ...(sourceSpell.spellcastingSource ? { spellcastingSource: sourceSpell.spellcastingSource } : {}),
        ...(sourceSpell.spellcastingSource ? { mana: 0 } : {}),
        ...(sourceSpell.combatProfiles ? { combatProfilesSource: 'config' as const } : {}),
        ...(sourceSpell.combatTraits ? { combatTraitsSource: 'config' as const } : {}),
        name: sourceSpell.name,
        zoneId: zoneId as MageWarsArenaObjectState['zoneId'],
        life: sourceSpell.life,
        damage: 0,
        armor: sourceSpell.armor,
        actionReady: false,
        guarding: false,
        summonedTurnNumber: ctx.state.core.turnNumber,
        statusTokens: {},
        typeLine: sourceSpell.typeLine,
        schoolLine: sourceSpell.schoolLine,
        attackOrTraitLine: sourceSpell.attackOrTraitLine,
        rulesText: sourceSpell.rulesText,
        ...anchor,
    };
}

function buildEquipmentObject(ctx: MageWarsSpellAbilityContext): MageWarsArenaObjectState | undefined {
    if (!ctx.command.payload.targetPlayerId) return undefined;

    const targetMage = ctx.state.core.players[ctx.command.payload.targetPlayerId];
    if (!targetMage) return undefined;

    return {
        id: createArenaObjectInstanceId(ctx),
        kind: 'equipment',
        ownerId: targetMage.id,
        ...(ctx.ownerId !== targetMage.id ? { cardOwnerId: ctx.ownerId } : {}),
        sourceSpellCardId: ctx.spell.spellCardId,
        sourceObjectId: ctx.spell.objectId,
        createdAtTimestamp: ctx.timestamp,
        ...(ctx.spell.combatProfiles ? { combatProfilesSource: 'config' as const } : {}),
        ...(ctx.spell.combatTraits ? { combatTraitsSource: 'config' as const } : {}),
        name: ctx.spell.name,
        zoneId: targetMage.mageZoneId,
        life: 1,
        damage: 0,
        armor: 0,
        actionReady: false,
        guarding: false,
        statusTokens: {},
        typeLine: ctx.spell.typeLine,
        schoolLine: ctx.spell.schoolLine,
        attackOrTraitLine: ctx.spell.attackOrTraitLine,
        rulesText: ctx.spell.rulesText,
        anchoredToPlayerId: targetMage.id,
        ...(isMageWarsSpellBindingStaffSpell(ctx.spell) && ctx.command.payload.boundSpellCardId !== undefined
            ? { boundSpellCardId: ctx.command.payload.boundSpellCardId }
            : {}),
    };
}

function executeSummonCreatureSpell(ctx: MageWarsSpellAbilityContext): AbilityResult<MageWarsEvent> {
    if (!ctx.command.payload.targetZoneId) return { events: [] };

    const object = buildArenaObject(ctx, 'creature', ctx.command.payload.targetZoneId);
    if (!object) return { events: [] };

    return {
        events: [{
            type: MAGE_WARS_EVENTS.ARENA_OBJECT_SUMMONED,
            payload: { object },
            sourceCommandType: ctx.command.type,
            timestamp: ctx.timestamp,
        }],
    };
}

function executeResurrectionSpell(ctx: MageWarsSpellAbilityContext): AbilityResult<MageWarsEvent> {
    const targetSpellCardId = ctx.command.payload.targetSpellCardId;
    if (targetSpellCardId === undefined) return { events: [] };

    const targetSpell = getMageWarsSpellCardFromConfig(targetSpellCardId);
    const casterZoneId = ctx.command.payload.casterObjectId
        ? getArenaObject(ctx.state.core, ctx.command.payload.casterObjectId)?.zoneId
        : ctx.state.core.players[ctx.ownerId]?.mageZoneId;
    if (!targetSpell || !casterZoneId) return { events: [] };

    const object = buildArenaObjectFromSpell(ctx, targetSpell, 'creature', casterZoneId);
    if (!object) return { events: [] };

    return {
        events: [
            {
                type: MAGE_WARS_EVENTS.ARENA_OBJECT_SUMMONED,
                payload: { object },
                sourceCommandType: ctx.command.type,
                timestamp: ctx.timestamp,
            },
            {
                type: MAGE_WARS_EVENTS.DEFEATED_CREATURE_CARD_CONSUMED,
                payload: {
                    playerId: ctx.ownerId,
                    spellCardId: targetSpellCardId,
                },
                sourceCommandType: ctx.command.type,
                timestamp: ctx.timestamp,
            },
        ],
    };
}

function executeTanglevineSpell(ctx: MageWarsSpellAbilityContext): AbilityResult<MageWarsEvent> {
    const { targetObjectId, targetPlayerId } = ctx.command.payload;
    if (!targetObjectId && !targetPlayerId) return { events: [] };

    const targetZoneId = resolveMageWarsSpellTargetZoneId(ctx.state.core, ctx.command.payload);
    if (!targetZoneId) return { events: [] };

    const object = buildArenaObject(ctx, 'conjuration', targetZoneId, targetPlayerId ? { anchoredToPlayerId: targetPlayerId } : { anchoredToObjectId: targetObjectId });
    if (!object) return { events: [] };

    return {
        events: [
            {
                type: MAGE_WARS_EVENTS.ARENA_OBJECT_SUMMONED,
                payload: { object },
                sourceCommandType: ctx.command.type,
                timestamp: ctx.timestamp,
            },
            {
                type: MAGE_WARS_EVENTS.ARENA_OBJECT_RESTRAINED,
                payload: {
                    objectId: targetObjectId ?? targetPlayerId!,
                    restrainedByObjectId: object.id,
                    sourceAbilityId: ctx.sourceId,
                    spellCardId: ctx.spell.spellCardId,
                },
                sourceCommandType: ctx.command.type,
                timestamp: ctx.timestamp,
            },
        ],
    };
}

function executeSummonWallSpell(ctx: MageWarsSpellAbilityContext): AbilityResult<MageWarsEvent> {
    const edges = [ctx.command.payload.targetWallEdgeId, ctx.command.payload.extensionWallEdgeId];
    const passageDamage = resolveMageWarsWallPassageDamage(ctx.spell);
    const events: MageWarsEvent[] = [];
    for (const edgeId of edges) {
        const zoneIds = resolveMageWarsWallEdgeZones(ctx.state.core, edgeId);
        if (!edgeId || !zoneIds) continue;
        const wall: MageWarsWallState = {
            id: createWallInstanceId(ctx, edgeId),
            ownerId: ctx.ownerId,
            sourceSpellCardId: ctx.spell.spellCardId,
            sourceObjectId: ctx.spell.objectId,
            name: ctx.spell.name,
            edgeId,
            zoneIds,
            life: ctx.spell.life, armor: ctx.spell.armor, damage: 0,
            blocksLineOfSight: true,
            ...(passageDamage ? { passageDamage } : {}),
        };
        events.push({
            type: MAGE_WARS_EVENTS.WALL_SUMMONED,
            payload: { wall },
            sourceCommandType: ctx.command.type,
            timestamp: ctx.timestamp,
        });
    }
    return { events };
}

function executeEquipmentSpell(ctx: MageWarsSpellAbilityContext): AbilityResult<MageWarsEvent> {
    const object = buildEquipmentObject(ctx);
    if (!object) return { events: [] };
    const placement = resolveEquipmentPlacement(ctx.state.core, object.ownerId, object.sourceSpellCardId, ctx.command.payload.equipmentSlot);
    if (!placement || placement.duplicate || (object.ownerId !== ctx.ownerId && placement.replaced.length)) return { events: [] };
    object.equipmentSlot = placement.slot;

    return {
        events: [{
            type: MAGE_WARS_EVENTS.ARENA_OBJECT_SUMMONED,
            payload: { object, ...(placement.replaced.length ? { returnedEquipmentIds: placement.replaced } : {}) },
            sourceCommandType: ctx.command.type,
            timestamp: ctx.timestamp,
        }],
    };
}

function buildHiddenResponseEnchantmentObject(ctx: MageWarsSpellAbilityContext): MageWarsArenaObjectState | undefined {
    const targetObject = ctx.command.payload.targetObjectId
        ? getArenaObject(ctx.state.core, ctx.command.payload.targetObjectId)
        : undefined;
    const targetPlayer = ctx.command.payload.targetPlayerId
        ? ctx.state.core.players[ctx.command.payload.targetPlayerId]
        : undefined;
    if (!targetObject && !targetPlayer) return undefined;
    const targetZoneId = targetObject?.zoneId ?? targetPlayer?.mageZoneId;
    if (!targetZoneId) return undefined;

    return {
        id: createHiddenEnchantmentInstanceId(ctx),
        kind: 'enchantment',
        ownerId: ctx.ownerId,
        sourceSpellCardId: ctx.spell.spellCardId,
        sourceObjectId: ctx.spell.objectId,
        name: ctx.spell.name,
        zoneId: targetZoneId,
        life: 1,
        damage: 0,
        armor: 0,
        actionReady: false,
        guarding: false,
        statusTokens: {},
        typeLine: ctx.spell.typeLine,
        schoolLine: ctx.spell.schoolLine,
        attackOrTraitLine: ctx.spell.attackOrTraitLine,
        rulesText: ctx.spell.rulesText,
        revealed: false,
        ...(targetObject ? { anchoredToObjectId: targetObject.id } : { anchoredToPlayerId: targetPlayer!.id }),
    };
}

function buildHiddenEnchantmentObject(ctx: MageWarsSpellAbilityContext): MageWarsArenaObjectState | undefined {
    const targetObject = ctx.command.payload.targetObjectId
        ? getArenaObject(ctx.state.core, ctx.command.payload.targetObjectId)
        : undefined;
    const targetPlayer = ctx.command.payload.targetPlayerId ? ctx.state.core.players[ctx.command.payload.targetPlayerId] : undefined;
    const targetZoneId = ctx.command.payload.targetZoneId ?? targetObject?.zoneId ?? targetPlayer?.mageZoneId;
    if (!targetZoneId) return undefined;

    return {
        id: createHiddenEnchantmentInstanceId(ctx),
        kind: 'enchantment',
        ownerId: ctx.ownerId,
        sourceSpellCardId: ctx.spell.spellCardId,
        sourceObjectId: ctx.spell.objectId,
        ...(ctx.spell.combatProfiles ? { combatProfilesSource: 'config' as const } : {}),
        ...(ctx.spell.combatTraits ? { combatTraitsSource: 'config' as const } : {}),
        name: ctx.spell.name,
        zoneId: targetZoneId,
        life: 1,
        damage: 0,
        armor: 0,
        actionReady: false,
        guarding: false,
        statusTokens: {},
        typeLine: ctx.spell.typeLine,
        schoolLine: ctx.spell.schoolLine,
        attackOrTraitLine: ctx.spell.attackOrTraitLine,
        rulesText: ctx.spell.rulesText,
        revealed: false,
        ...(targetObject ? { anchoredToObjectId: targetObject.id } : targetPlayer ? { anchoredToPlayerId: targetPlayer.id } : { anchoredToZoneId: targetZoneId }),
    };
}

function executeHiddenResponseEnchantmentSpell(ctx: MageWarsSpellAbilityContext): AbilityResult<MageWarsEvent> {
    const object = buildHiddenResponseEnchantmentObject(ctx);
    if (!object) return { events: [] };

    return {
        events: [{
            type: MAGE_WARS_EVENTS.ARENA_OBJECT_SUMMONED,
            payload: { object },
            sourceCommandType: ctx.command.type,
            timestamp: ctx.timestamp,
        }],
    };
}

function executeHiddenEnchantmentSpell(ctx: MageWarsSpellAbilityContext): AbilityResult<MageWarsEvent> {
    const object = buildHiddenEnchantmentObject(ctx);
    if (!object) return { events: [] };

    return {
        events: [{
            type: MAGE_WARS_EVENTS.ARENA_OBJECT_SUMMONED,
            payload: { object },
            sourceCommandType: ctx.command.type,
            timestamp: ctx.timestamp,
        }],
    };
}

function executeVisibleAreaEnchantmentSpell(ctx: MageWarsSpellAbilityContext): AbilityResult<MageWarsEvent> {
    return executeHiddenEnchantmentSpell(ctx);
}

function executeVisibleObjectEnchantmentSpell(ctx: MageWarsSpellAbilityContext): AbilityResult<MageWarsEvent> {
    return executeHiddenEnchantmentSpell(ctx);
}

function resolveAttackTargets(ctx: MageWarsSpellAbilityContext): MageWarsResolvedAttackTarget[] {
    const { state, command, spell, ownerId } = ctx;
    const { targetObjectId, targetPlayerId, targetZoneId } = command.payload;

    if (targetObjectId) {
        const targetObject = attackTarget(state.core, targetObjectId, ctx.chainPath?.from ?? (command.payload.casterObjectId
            ? state.core.objects[command.payload.casterObjectId]?.zoneId : state.core.players[ownerId]?.mageZoneId));
        return targetObject
            ? [resolveAttackTargetFromArenaObject(state.core, targetObject)]
            : [];
    }

    if (targetPlayerId || !isMageWarsAreaTargetSpell(spell)) {
        const targetPlayer = targetPlayerId ? state.core.players[targetPlayerId] : undefined;
        return targetPlayer
            ? [{
                targetId: targetPlayer.id,
                ownerId: targetPlayer.id,
                targetPlayerId: targetPlayer.id,
                zoneId: targetPlayer.mageZoneId,
                life: resolveMageWarsObjectEffectiveLife(state.core, targetPlayer),
                damage: targetPlayer.damage,
                attackOrTraitLine: resolveMageWarsMageEquipmentTraitText(state.core, targetPlayer.id),
                statusTokens: targetPlayer.statusTokens,
            }]
            : [];
    }

    const zone = getArenaZone(state.core, targetZoneId!);
    if (!zone) return [];

    const excludedCaster = spell.rulesText?.includes('除施法者以外') ? command.payload.casterObjectId ?? ownerId : undefined;
    const playerTargets = zone.occupantIds.flatMap((occupantId): MageWarsResolvedAttackTarget[] => {
        if (occupantId === excludedCaster) return [];
        const player = state.core.players[occupantId];
        if (!player) return [];
        return [{
            targetId: player.id,
            ownerId: player.id,
            targetPlayerId: player.id,
            zoneId: player.mageZoneId,
            life: resolveMageWarsObjectEffectiveLife(state.core, player),
            damage: player.damage,
            attackOrTraitLine: resolveMageWarsMageEquipmentTraitText(state.core, player.id),
            statusTokens: player.statusTokens,
        }];
    });

    const objectTargets = zone.objectIds.flatMap((objectId): MageWarsResolvedAttackTarget[] => {
        const object = state.core.objects[objectId];
        if (!object || object.id === excludedCaster || !isMageWarsDirectAttackTargetObject(object)
            || isMageWarsBanishedArenaObject(object)) return [];
        return [resolveAttackTargetFromArenaObject(state.core, object)];
    });

    return [...playerTargets, ...objectTargets];
}

export function resolveMageWarsHealingTargets(
    { state, spell, ownerId }: Pick<MageWarsSpellAbilityContext, 'state' | 'spell' | 'ownerId'>,
    { targetObjectId, targetPlayerId, targetZoneId }: Pick<MageWarsCastSpellCommand['payload'], 'targetObjectId' | 'targetPlayerId' | 'targetZoneId'>,
): MageWarsResolvedHealingTarget[] {

    if (isMageWarsAreaTargetSpell(spell)) {
        const zone = targetZoneId ? getArenaZone(state.core, targetZoneId) : undefined;
        if (!zone) return [];

        const playerTargets = zone.occupantIds.flatMap((occupantId): MageWarsResolvedHealingTarget[] => {
            if (occupantId !== ownerId) return [];
            const player = state.core.players[occupantId];
            return player
                ? [{
                    targetPlayerId: player.id,
                    targetZoneId: player.mageZoneId,
                    damage: player.damage,
                }]
                : [];
        });

        const objectTargets = zone.objectIds.flatMap((objectId): MageWarsResolvedHealingTarget[] => {
            const object = state.core.objects[objectId];
            if (!object || object.ownerId !== ownerId || !isMageWarsLivingArenaObject(object)) return [];
            return [{
                targetObjectId: object.id,
                targetZoneId: object.zoneId,
                damage: object.damage,
            }];
        });

        return [...playerTargets, ...objectTargets];
    }

    if (targetObjectId) {
        const targetObject = getArenaObject(state.core, targetObjectId);
        return targetObject && isMageWarsLivingArenaObject(targetObject)
            ? [{
                targetObjectId: targetObject.id,
                targetZoneId: targetObject.zoneId,
                damage: targetObject.damage,
            }]
            : [];
    }

    const targetPlayer = targetPlayerId ? state.core.players[targetPlayerId] : undefined;
    return targetPlayer
        ? [{
            targetPlayerId: targetPlayer.id,
            targetZoneId: targetPlayer.mageZoneId,
            damage: targetPlayer.damage,
        }]
        : [];
}

function resolveLifeDrainTarget(ctx: MageWarsSpellAbilityContext): MageWarsResolvedDirectDamageTarget | undefined {
    const { state, command } = ctx;
    const { targetObjectId, targetPlayerId } = command.payload;

    if (targetObjectId) {
        const targetObject = getArenaObject(state.core, targetObjectId);
        if (!targetObject || !isMageWarsLivingArenaObject(targetObject)) return undefined;
        return {
            targetId: targetObject.id,
            ownerId: targetObject.ownerId,
            targetObjectId: targetObject.id,
            targetZoneId: targetObject.zoneId,
            life: resolveMageWarsObjectEffectiveLife(state.core, targetObject),
            damage: targetObject.damage,
        };
    }

    const targetPlayer = targetPlayerId ? state.core.players[targetPlayerId] : undefined;
    return targetPlayer
        ? {
            targetId: targetPlayer.id,
            ownerId: targetPlayer.id,
            targetPlayerId: targetPlayer.id,
            targetZoneId: targetPlayer.mageZoneId,
            life: resolveMageWarsObjectEffectiveLife(state.core, targetPlayer),
            damage: targetPlayer.damage,
        }
        : undefined;
}

function executeHealingSpell(ctx: MageWarsSpellAbilityContext): AbilityResult<MageWarsEvent> {
    const diceCount = parseMageWarsHealingDiceCount(ctx.spell);
    if (!diceCount) return { events: [] };

    const events: MageWarsEvent[] = [];
    const targets = resolveMageWarsHealingTargets(ctx, ctx.command.payload);

    for (const target of targets) {
        const diceResults = rollAttackDice(ctx.random, diceCount);
        const healing = diceResults.reduce((total, result) => total + result, 0);
        const host = target.targetObjectId ? ctx.state.core.objects[target.targetObjectId]
            : ctx.state.core.players[target.targetPlayerId!];
        const actualHealing = actualMageWarsHealing(ctx.state.core, host, healing);
        events.push({
            type: MAGE_WARS_EVENTS.SPELL_HEALING_ROLLED,
            payload: {
                playerId: ctx.ownerId,
                spellCardId: ctx.spell.spellCardId,
                sourceAbilityId: ctx.sourceId,
                targetPlayerId: target.targetPlayerId,
                targetObjectId: target.targetObjectId,
                targetZoneId: target.targetZoneId,
                diceResults,
                healing,
                actualHealing,
            },
            sourceCommandType: ctx.command.type,
            timestamp: ctx.timestamp,
        });
    }

    return { events };
}

function executeLifeDrainSpell(ctx: MageWarsSpellAbilityContext): AbilityResult<MageWarsEvent> {
    const diceCount = parseMageWarsDirectDamageDiceCount(ctx.spell);
    const target = resolveLifeDrainTarget(ctx);
    if (!diceCount || !target) return { events: [] };

    const sourceAbilityId = ctx.sourceId;
    const diceResults = rollAttackDice(ctx.random, diceCount);
    const directDamage = diceResults.reduce((total, result) => total + result, 0);
    const events: MageWarsEvent[] = [{
        type: MAGE_WARS_EVENTS.SPELL_DIRECT_DAMAGE_ROLLED,
        payload: {
            playerId: ctx.ownerId,
            spellCardId: ctx.spell.spellCardId,
            sourceAbilityId,
            targetPlayerId: target.targetPlayerId,
            targetObjectId: target.targetObjectId,
            targetZoneId: target.targetZoneId,
            diceResults,
            directDamage,
        },
        sourceCommandType: ctx.command.type,
        timestamp: ctx.timestamp,
    }];

    const damageEvents = createDamageCalculation({
        state: ctx.state,
        source: { playerId: ctx.ownerId, abilityId: sourceAbilityId },
        target: { playerId: target.targetId },
        baseDamage: directDamage,
        autoCollectTokens: false,
        autoCollectStatus: false,
        autoCollectBonusDamage: false,
        damageScope: 'direct',
        timestamp: ctx.timestamp,
    }).toEvents() as MageWarsEvent[];

    events.push(...damageEvents);

    const damageAmount = damageEvents.reduce((total, event) => {
        if (event.type !== 'DAMAGE_DEALT') return total;
        return total + (event.payload.actualDamage ?? event.payload.amount);
    }, 0);

    events.push(createSpellDirectDamageHealingAvailableEvent(
        ctx,
        target,
        sourceAbilityId,
        diceResults,
        damageAmount,
    ));

    if (target.damage + damageAmount >= target.life) {
        const defeatAvailable = createSpellDirectDamageDefeatAvailableEvent(ctx, target, sourceAbilityId);
        if (defeatAvailable) events.push(defeatAvailable);
    }

    return { events };
}

function executeStatusHealingSpell(ctx: MageWarsSpellAbilityContext): AbilityResult<MageWarsEvent> {
    const healingResult = executeHealingSpell(ctx);
    const targetObjectId = ctx.command.payload.targetObjectId;
    if (!targetObjectId) return healingResult;

    const targetObject = getArenaObject(ctx.state.core, targetObjectId);
    if (!targetObject) return healingResult;

    const statusTokenIds = ctx.command.payload.statusTokenIds ?? [];
    const statusTokenAmounts = ctx.command.payload.statusTokenAmounts ?? {};
    const removalEvents = statusTokenIds.flatMap((statusTokenId): MageWarsEvent[] => {
        const currentAmount = getStatusTokenAmount(targetObject, statusTokenId);
        const amount = Math.min(currentAmount, statusTokenAmounts[statusTokenId] ?? currentAmount);
        if (amount <= 0) return [];
        return [{
            type: MAGE_WARS_EVENTS.STATUS_TOKEN_REMOVAL_AVAILABLE,
            payload: {
                targetObjectId: targetObject.id,
                statusTokenId,
                amount,
                sourceAbilityId: ctx.sourceId,
                effectDieResult: undefined,
            },
            sourceCommandType: ctx.command.type,
            timestamp: ctx.timestamp,
        }];
    });

    return { events: [...healingResult.events, ...removalEvents] };
}

function executeToxinPurificationSpell(ctx: MageWarsSpellAbilityContext): AbilityResult<MageWarsEvent> {
    const { targetObjectId, targetPlayerId } = ctx.command.payload;
    const targetObject = targetPlayerId ? ctx.state.core.players[targetPlayerId]
        : targetObjectId ? getArenaObject(ctx.state.core, targetObjectId) : undefined;
    if (!targetObject || ('kind' in targetObject && !isMageWarsLivingArenaObject(targetObject))) return { events: [] };

    const statusTokenAmounts = ctx.command.payload.statusTokenAmounts ?? {};
    const statusRemovalEvents = (ctx.command.payload.statusTokenIds ?? [])
        .filter(isMageWarsToxinStatusToken)
        .flatMap((statusTokenId): MageWarsEvent[] => {
            const currentAmount = getStatusTokenAmount(targetObject, statusTokenId);
            const amount = Math.min(currentAmount, statusTokenAmounts[statusTokenId] ?? currentAmount);
            if (amount <= 0) return [];
            return [{
                type: MAGE_WARS_EVENTS.STATUS_TOKEN_REMOVAL_AVAILABLE,
                payload: {
                    ...(targetPlayerId ? { targetPlayerId } : { targetObjectId }),
                    statusTokenId,
                    amount,
                    sourceAbilityId: ctx.sourceId,
                    effectDieResult: undefined,
                },
                sourceCommandType: ctx.command.type,
                timestamp: ctx.timestamp,
            }];
        });

    const toxinEnchantments = new Map(
        resolveMageWarsToxinEnchantmentsAttachedToObject(ctx.state.core, targetObject)
            .filter(isMageWarsToxinEnchantmentArenaObject)
            .map((enchantment) => [enchantment.id, enchantment]),
    );
    const destructionEvents = (ctx.command.payload.selectedEnchantmentObjectIds ?? [])
        .flatMap((enchantmentObjectId): MageWarsEvent[] => {
            const enchantment = toxinEnchantments.get(enchantmentObjectId);
            return enchantment
                ? [createSpellObjectDestructionAvailableEvent(ctx, enchantment, 'dispel')]
                : [];
        });

    return { events: [...statusRemovalEvents, ...destructionEvents] };
}

function executeForcePushSpell(ctx: MageWarsSpellAbilityContext): AbilityResult<MageWarsEvent> {
    const targetObjectId = ctx.command.payload.targetObjectId;
    const targetPlayerId = ctx.command.payload.targetPlayerId;
    const pushToZoneId = ctx.command.payload.pushToZoneId;
    if (!pushToZoneId) return { events: [] };

    const targetObject = targetObjectId ? getArenaObject(ctx.state.core, targetObjectId) : undefined;
    const targetPlayer = targetPlayerId ? ctx.state.core.players[targetPlayerId] : undefined;
    const fromZoneId = targetObject?.zoneId ?? targetPlayer?.mageZoneId;
    if (!fromZoneId || (targetObject && targetObject.kind !== 'creature')) return { events: [] };

    return {
        events: [{
            type: MAGE_WARS_EVENTS.SPELL_PUSH_RESOLVED,
            payload: {
                playerId: ctx.ownerId,
                spellCardId: ctx.spell.spellCardId,
                sourceAbilityId: ctx.sourceId,
                ...(targetObject ? { targetObjectId: targetObject.id } : { targetPlayerId: targetPlayer!.id }),
                fromZoneId,
                toZoneId: pushToZoneId,
            },
            sourceCommandType: ctx.command.type,
            timestamp: ctx.timestamp,
        }, ...createMageWarsWallPassageDamageAvailableEvents(
            ctx.state.core, ctx.command.type, ctx.timestamp,
            targetObject ? { objectId: targetObject.id } : { playerId: targetPlayer!.id },
            fromZoneId, pushToZoneId,
        )],
    };
}

function executeSleepSpell(ctx: MageWarsSpellAbilityContext): AbilityResult<MageWarsEvent> {
    const targetObjectId = ctx.command.payload.targetObjectId;
    if (!targetObjectId) return { events: [] };

    const targetObject = getArenaObject(ctx.state.core, targetObjectId);
    if (!targetObject || !isMageWarsSleepSpellTarget(targetObject)) return { events: [] };

    return {
        events: [{
            type: MAGE_WARS_EVENTS.STATUS_TOKEN_PLACED,
            payload: {
                targetObjectId: targetObject.id,
                statusTokenId: STATUS_TOKEN_IDS.SLEEP,
                amount: 1,
                sourceAbilityId: ctx.sourceId,
                spellCardId: ctx.spell.spellCardId,
            },
            sourceCommandType: ctx.command.type,
            timestamp: ctx.timestamp,
        }],
    };
}

function executeTeleportSpell(ctx: MageWarsSpellAbilityContext): AbilityResult<MageWarsEvent> {
    const { targetObjectId, targetPlayerId, targetZoneId } = ctx.command.payload;
    if (!targetZoneId) return { events: [] };
    const targetObject = targetObjectId ? getArenaObject(ctx.state.core, targetObjectId) : undefined;
    if (targetObject && !isMageWarsTeleportSpellTarget(targetObject)) return { events: [] };
    const fromZoneId = targetPlayerId ? ctx.state.core.players[targetPlayerId]?.mageZoneId : targetObject?.zoneId;
    if (!fromZoneId) return { events: [] };
    const costResolution = resolveMageWarsTeleportSpellManaCostForTargetZone(ctx.state.core, fromZoneId, targetZoneId);
    if (!costResolution) return { events: [] };

    return {
        events: [{
            type: MAGE_WARS_EVENTS.SPELL_TELEPORT_RESOLVED,
            payload: {
                playerId: ctx.ownerId,
                spellCardId: ctx.spell.spellCardId,
                sourceAbilityId: ctx.sourceId,
                ...(targetPlayerId ? { targetPlayerId } : { targetObjectId }),
                fromZoneId,
                toZoneId: targetZoneId,
                distance: costResolution.distance,
            },
            sourceCommandType: ctx.command.type,
            timestamp: ctx.timestamp,
        }],
    };
}

function executeBanishSpell(ctx: MageWarsSpellAbilityContext): AbilityResult<MageWarsEvent> {
    const targetObjectId = ctx.command.payload.targetObjectId;
    if (!targetObjectId) return { events: [] };
    const targetObject = getArenaObject(ctx.state.core, targetObjectId);
    if (!targetObject || targetObject.kind !== 'creature' || isMageWarsBanishedArenaObject(targetObject)) {
        return { events: [] };
    }
    return {
        events: [{
            type: MAGE_WARS_EVENTS.ARENA_OBJECT_BANISHED,
            payload: {
                objectId: targetObject.id,
                ownerId: targetObject.ownerId,
                returnToZoneId: targetObject.zoneId,
                remainingTokens: 3,
                sourceAbilityId: ctx.sourceId,
                spellCardId: ctx.spell.spellCardId,
            },
            sourceCommandType: ctx.command.type,
            timestamp: ctx.timestamp,
        }],
    };
}

function executeVisibleAreaConjurationSpell(ctx: MageWarsSpellAbilityContext): AbilityResult<MageWarsEvent> {
    const targetZoneId = ctx.command.payload.targetZoneId;
    if (!targetZoneId) return { events: [] };

    const object = buildArenaObject(
        ctx,
        'conjuration',
        targetZoneId,
        isMageWarsManaSiphonSpell(ctx.spell)
            ? {
                anchoredToZoneId: targetZoneId,
                anchoredToPlayerId: ctx.command.payload.targetPlayerId,
            }
            : { anchoredToZoneId: targetZoneId },
    );
    if (!object) return { events: [] };

    return {
        events: [{
            type: MAGE_WARS_EVENTS.ARENA_OBJECT_SUMMONED,
            payload: { object },
            sourceCommandType: ctx.command.type,
            timestamp: ctx.timestamp,
        }],
    };
}




function executeCombatTraitSpell(ctx: MageWarsSpellAbilityContext): AbilityResult<MageWarsEvent> {
    const { targetObjectId, targetPlayerId } = ctx.command.payload;
    const target = targetPlayerId ? ctx.state.core.players[targetPlayerId] : targetObjectId ? ctx.state.core.objects[targetObjectId] : undefined;
    if (!target || ('kind' in target && target.kind !== 'creature')) return { events: [] };
    const id = ctx.spell.spellCardId;
    const event: MageWarsEvent = {
        type: MAGE_WARS_EVENTS.ARENA_OBJECT_TEMPORARY_TRAITS_GAINED,
        payload: {
            ...('kind' in target ? { ownerId: target.ownerId, objectId: target.id } : { ownerId: target.id, targetPlayerId: target.id }),
            sourceAbilityId: ctx.sourceId, spellCardId: id,
            ...(id === 3404 ? { vampiricNextMelee: true, nextMeleePierceModifier: 1 } : {}),
            ...(id === 3407 ? { grants: ['swift'], chargeDiceModifier: 1 } : {}),
            ...(id === 3416 ? { battleFuryRoundNumber: ctx.state.core.turnNumber } : {}),
            ...(id === 3421 ? { nextMeleePierceModifier: 3 } : {}),
            ...(id === 3422 ? { nextMeleeUnavoidable: true } : {}),
            ...(id === 3424 ? { knockedDown: true } : {}),
            ...(id === 3426 ? { grants: ['elusive'] } : {}),
        },
        sourceCommandType: ctx.command.type, timestamp: ctx.timestamp,
    };
    return { events: [event] };
}

function executeCallOfTheWildSpell(ctx: MageWarsSpellAbilityContext): AbilityResult<MageWarsEvent> {
    const events = Object.values(ctx.state.core.objects)
        .filter((object) => object.ownerId === ctx.ownerId && isMageWarsAnimalArenaObject(object))
        .map((object): MageWarsEvent => ({
            type: MAGE_WARS_EVENTS.ARENA_OBJECT_TEMPORARY_TRAITS_GAINED,
            payload: {
                ownerId: object.ownerId,
                objectId: object.id,
                sourceAbilityId: ctx.sourceId,
                spellCardId: ctx.spell.spellCardId,
                meleeDiceModifier: 1,
                meleeDiceModifierUntilRoundNumber: ctx.state.core.turnNumber,
            },
            sourceCommandType: ctx.command.type,
            timestamp: ctx.timestamp,
        }));

    return { events };
}

function executeRouseTheBeastSpell(ctx: MageWarsSpellAbilityContext): AbilityResult<MageWarsEvent> {
    const targetObjectId = ctx.command.payload.targetObjectId;
    if (!targetObjectId) return { events: [] };

    const targetObject = getArenaObject(ctx.state.core, targetObjectId);
    if (!targetObject || !isMageWarsRouseTheBeastTarget(ctx.state.core, targetObject)) return { events: [] };

    return {
        events: [{
            type: MAGE_WARS_EVENTS.ARENA_OBJECT_ROUSED,
            payload: {
                ownerId: targetObject.ownerId,
                objectId: targetObject.id,
                sourceAbilityId: ctx.sourceId,
                spellCardId: ctx.spell.spellCardId,
                turnNumber: ctx.state.core.turnNumber,
            },
            sourceCommandType: ctx.command.type,
            timestamp: ctx.timestamp,
        }],
    };
}

function executeDissolveSpell(ctx: MageWarsSpellAbilityContext): AbilityResult<MageWarsEvent> {
    const targetObjectId = ctx.command.payload.targetObjectId;
    if (!targetObjectId) return { events: [] };

    const targetObject = getArenaObject(ctx.state.core, targetObjectId);
    if (!targetObject || !isMageWarsEquipmentArenaObject(targetObject)) return { events: [] };

    return {
        events: [createSpellObjectDestructionAvailableEvent(ctx, targetObject, 'dissolve')],
    };
}



function executeManaDrainSpell(ctx: MageWarsSpellAbilityContext): AbilityResult<MageWarsEvent> {
    const targetPlayerId = ctx.command.payload.targetPlayerId;
    const targetPlayer = targetPlayerId ? ctx.state.core.players[targetPlayerId] : undefined;
    const diceCount = parseMageWarsManaDrainDiceCount(ctx.spell);
    if (!targetPlayer || !diceCount) return { events: [] };

    const requestedAmount = rollAttackDice(ctx.random, diceCount)
        .reduce((total, result) => total + result, 0);
    const amount = Math.min(targetPlayer.mana, requestedAmount);
    return {
        events: [{
            type: MAGE_WARS_EVENTS.MANA_TRANSFERRED,
            payload: {
                fromPlayerId: targetPlayer.id,
                toPlayerId: ctx.ownerId,
                amount,
                requestedAmount,
                sourceAbilityId: ctx.sourceId,
                spellCardId: ctx.spell.spellCardId,
            },
            sourceCommandType: ctx.command.type,
            timestamp: ctx.timestamp,
        }],
    };
}

function executeDispelSpell(ctx: MageWarsSpellAbilityContext): AbilityResult<MageWarsEvent> {
    const { targetObjectId, targetPlayerId } = ctx.command.payload;
    if (ctx.spell.spellCardId === 3420) {
        const host = targetPlayerId ? ctx.state.core.players[targetPlayerId] : targetObjectId;
        if (!host) return { events: [] };
        return {
            events: resolveMageWarsEnchantmentsAttachedToObject(ctx.state.core, host)
                .map((enchantment) => createSpellObjectDestructionAvailableEvent(ctx, enchantment, 'dispel')),
        };
    }
    if (!targetObjectId) return { events: [] };

    const targetObject = getArenaObject(ctx.state.core, targetObjectId);
    if (!targetObject) return { events: [] };

    if (ctx.spell.spellCardId === 3414) {
        if (!isMageWarsHiddenEnchantmentArenaObject(targetObject)) return { events: [] };
        return {
            events: [createSpellObjectDestructionAvailableEvent(ctx, targetObject, 'dispel')],
        };
    }

    if (!isMageWarsVisibleEnchantmentArenaObject(targetObject)) return { events: [] };

    return {
        events: [createSpellObjectDestructionAvailableEvent(ctx, targetObject, 'dispel')],
    };
}

function executeStealEnchantmentSpell(ctx: MageWarsSpellAbilityContext): AbilityResult<MageWarsEvent> {
    const targetObjectId = ctx.command.payload.targetObjectId;
    if (!targetObjectId) return { events: [] };

    const targetObject = getArenaObject(ctx.state.core, targetObjectId);
    if (!targetObject || !isMageWarsVisibleAttachedEnchantmentArenaObject(targetObject)) return { events: [] };

    const fromZoneId = resolveMageWarsVisibleEnchantmentZoneId(ctx.state.core, targetObject);
    const toZoneId = resolveMageWarsStealEnchantmentNewTargetZoneId(ctx.state.core, ctx.command.payload);
    if (!fromZoneId || !toZoneId) return { events: [] };

    return {
        events: [{
            type: MAGE_WARS_EVENTS.ENCHANTMENT_STOLEN,
            payload: {
                objectId: targetObject.id,
                previousOwnerId: targetObject.ownerId,
                ownerId: ctx.ownerId,
                fromZoneId,
                toZoneId,
                targetPlayerId: ctx.command.payload.newTargetPlayerId,
                targetObjectId: ctx.command.payload.newTargetObjectId,
                targetZoneId: ctx.command.payload.newTargetZoneId,
                sourceAbilityId: ctx.sourceId,
                spellCardId: ctx.spell.spellCardId,
            },
            sourceCommandType: ctx.command.type,
            timestamp: ctx.timestamp,
        }],
    };
}

function executeMoveEnchantmentSpell(ctx: MageWarsSpellAbilityContext): AbilityResult<MageWarsEvent> {
    const targetObjectId = ctx.command.payload.targetObjectId;
    if (!targetObjectId) return { events: [] };

    const targetObject = getArenaObject(ctx.state.core, targetObjectId);
    if (!targetObject || targetObject.kind !== 'enchantment' || targetObject.ownerId !== ctx.ownerId) {
        return { events: [] };
    }

    const fromZoneId = resolveMageWarsEnchantmentZoneId(ctx.state.core, targetObject);
    const toZoneId = resolveMageWarsStealEnchantmentNewTargetZoneId(ctx.state.core, ctx.command.payload);
    if (!fromZoneId || !toZoneId) return { events: [] };

    return {
        events: [{
            type: MAGE_WARS_EVENTS.ENCHANTMENT_REATTACHED,
            payload: {
                objectId: targetObject.id,
                ownerId: targetObject.ownerId,
                fromZoneId,
                toZoneId,
                targetPlayerId: ctx.command.payload.newTargetPlayerId,
                targetObjectId: ctx.command.payload.newTargetObjectId,
                targetZoneId: ctx.command.payload.newTargetZoneId,
                sourceAbilityId: ctx.sourceId,
                spellCardId: ctx.spell.spellCardId,
            },
            sourceCommandType: ctx.command.type,
            timestamp: ctx.timestamp,
        }],
    };
}

function executeExplodeSpell(ctx: MageWarsSpellAbilityContext): AbilityResult<MageWarsEvent> {
    const targetObjectId = ctx.command.payload.targetObjectId;
    if (!targetObjectId) return { events: [] };

    const targetObject = getArenaObject(ctx.state.core, targetObjectId);
    if (!targetObject || !isMageWarsEquipmentArenaObject(targetObject) || !targetObject.anchoredToPlayerId) {
        return { events: [] };
    }

    return {
        events: [createSpellObjectDestructionAvailableEvent(ctx, targetObject, 'explode')],
    };
}

export function chainJumpTargets(core: MageWarsCore, path: import('./events').ChainPath) {
    const candidates = [
        ...combatObjects(core, path.from).filter(isMageWarsChainLightningTargetObject).map(o => ({
            id: o.id, zone: o.zoneId, name: o.name, flying: isMageWarsFlyingArenaObject(o, core),
            traits: o, target: { targetObjectId: o.id },
        })),
        ...Object.values(core.players).filter(p => !p.defeated && p.damage < resolveMageWarsObjectEffectiveLife(core,p)).map(p => ({
            id: p.id, zone: p.mageZoneId, name: p.mageId, flying: false,
            traits: { attackOrTraitLine: resolveMageWarsMageEquipmentTraitText(core, p.id) },
            target: { targetPlayerId: p.id },
        })),
    ];
    return candidates.filter(t => !path.visited.includes(t.id)
        && (getMageWarsZoneDistance(core, path.from, t.zone) ?? Infinity) <= 1
        && (path.flying || t.flying || !attackSightBlocked(core, path.from, t.id,
            doesMageWarsWallBlockLineOfSight(core, path.from, t.zone)))
        && !resolveMageWarsDamageTypeImmunity(['闪电'], t.traits).immune);
}

function executeAttackSpell(ctx: MageWarsSpellAbilityContext): AbilityResult<MageWarsEvent> {
    const attackProfile = parseMageWarsSpellAttackProfile(ctx.spell);
    if (!attackProfile) return { events: [] };

    const events: MageWarsEvent[] = [];
    const remaining = ctx.rolled?.remainingTargets;
    const targets = resolveAttackTargets(ctx).filter(target => !remaining || remaining.includes(target.targetId));
    const chain = isMageWarsChainLightningSpell(ctx.spell);
    const chainIndex = ctx.chainPath?.visited.length ?? 0;
    if (!ctx.skipEnchantmentRevealWindow) {
        const casterObject = ctx.command.payload.casterObjectId ? ctx.state.core.objects[ctx.command.payload.casterObjectId] : undefined;
        const caster = ctx.state.core.players[ctx.ownerId];
        const window = createMageWarsRevealWindowEvent(ctx.state, {
            continuation: { kind: 'spell-ability', skipDefense: ctx.skipDefense, chainPath: ctx.chainPath, command: ctx.command, ownerId: ctx.ownerId, cardOwnerId: ctx.cardOwnerId, manaCost: ctx.manaCost, timestamp: ctx.timestamp },
            objectIds: [casterObject?.id, ...targets.map((target) => target.targetObjectId)].filter((id): id is string => Boolean(id)),
            playerIds: [casterObject ? undefined : ctx.ownerId, ...targets.map((target) => target.targetPlayerId)].filter((id): id is string => Boolean(id)),
            zoneIds: [casterObject?.zoneId ?? caster?.mageZoneId, ...targets.map((target) => target.zoneId)].filter((id): id is NonNullable<typeof id> => Boolean(id)),
            passedObjectIds: [],
        });
        if (window) return { events: [window] };
    }

    // 规则书第 45 页。以攻击为单位检定，区域攻击只掷一次。防御结算后不得重掷。
    const casterId = ctx.command.payload.casterObjectId ?? ctx.ownerId;
    const caster = ctx.command.payload.casterObjectId ? ctx.state.core.objects[casterId] : ctx.state.core.players[casterId];
    if (!ctx.skipDefense && !ctx.dazeChecked && caster && hasMageWarsDazeStatus(caster)) {
        const effectDieResult = ctx.random.d(12);
        if (isMageWarsDazeAttackMiss(effectDieResult)) {
            return { events: [{
                type: MAGE_WARS_EVENTS.ATTACK_MISSED, sourceCommandType: ctx.command.type, timestamp: ctx.timestamp,
                payload: { ...('kind' in caster ? { attackerObjectId: caster.id } : { attackerId: caster.id }),
                    targetPlayerId: ctx.command.payload.targetPlayerId, targetObjectId: ctx.command.payload.targetObjectId,
                    statusTokenId: STATUS_TOKEN_IDS.DAZE, sourceAbilityId: ctx.sourceId, effectDieResult },
            }] };
        }
    }

    for (const [index, target] of targets.entries()) {
        const saved = ctx.rolled?.rolledTargetId === target.targetId ? ctx.rolled : undefined;
        const sourceAbilityId = ctx.sourceId;
        const immunity = resolveMageWarsDamageTypeImmunity(attackProfile.damageTypes, target);
        if (immunity.immune) {
            events.push(createSpellAttackMissedByImmunityEvent(ctx, target, immunity.matchedTypes));
            continue;
        }
        if (!ctx.skipDefense && !saved) {
            const evasion = evasionOrder(ctx.state.core, target.targetId, ctx.selectedDefense);
            const unavoidable = evasion.disabled.length > 0 || isMageWarsAreaTargetSpell(ctx.spell) || !!ctx.spell.attackOrTraitLine?.includes('无法回避');
            if (!unavoidable && evasion.order) {
                return { events: [...events, {type: MAGE_WARS_EVENTS.COUNTER_ORDER, sourceCommandType: ctx.command.type,
                    timestamp: ctx.timestamp, payload: { ...evasion.order, continuation: {
                        kind: 'spell-ability', dazeChecked: true, command: ctx.command, ownerId: ctx.ownerId,
                        cardOwnerId: ctx.cardOwnerId, chainPath: ctx.chainPath, manaCost: ctx.manaCost, timestamp: ctx.timestamp,
                    } } }] };
            }
            const hidden = evasion.first ? [evasion.first, ...evasion.otherMandatory.map(id => ctx.state.core.objects[id])] : [];
            for (const [position, enchantment] of hidden.entries()) {
                // 前面的强制防御可能因法力不足已移除。只清理尚未处理的牌，保留当前格挡。
                const otherMandatory = hidden.slice(position + 1).map(o => o.id);
                const cost = resolveMageWarsEnchantmentRevealManaCost(ctx.state.core, enchantment);
                if (unavoidable || cost === undefined || ctx.state.core.players[enchantment.ownerId].mana < cost) {
                    events.push({ type: MAGE_WARS_EVENTS.ARENA_OBJECT_DEFEATED, payload: {
                        objectId: enchantment.id, ownerId: enchantment.ownerId, sourceAbilityId,
                        spellCardId: enchantment.sourceSpellCardId,
                    }, sourceCommandType: ctx.command.type, timestamp: ctx.timestamp });
                    continue;
                }
                if (enchantment.sourceSpellCardId === 1904) {
                    const origin = ctx.chainPath?.visited.at(-1) ?? ctx.command.payload.casterObjectId ?? ctx.ownerId;
                    const responseId = `mw-spell-reversal-${enchantment.id}-${ctx.timestamp}`;
                    return { events: [...events, {
                        type: MAGE_WARS_EVENTS.ENCHANTMENT_RESPONSE_REQUIRED,
                        payload: {
                            context: { kind: 'attack-reversal', responseId, responseCardId: 1904,
                                responseObjectId: enchantment.id, responseOwnerId: enchantment.ownerId, otherMandatory,
                                ...(ctx.state.core.players[origin] ? { attackerPlayerId: origin } : { attackerObjectId: origin }),
                                defenderObjectId: target.targetObjectId, defenderPlayerId: target.targetPlayerId,
                                attackProfileId: 'spell-' + ctx.spell.spellCardId, unavoidable: false,
                                allowCounterstrikeOpportunity: false, removeGuardAfterMelee: false, isCounterstrike: false,
                                sourceCommandType: ctx.command.type, spellAttack: { command: ctx.command, chainPath: ctx.chainPath },
                            },
                            interactionId: responseId + '-reveal', windowType: 'attack-evasion',
                        }, sourceCommandType: ctx.command.type, timestamp: ctx.timestamp,
                    }] };
                }
                return { events: [...events, {
                    type: MAGE_WARS_EVENTS.ENCHANTMENT_REVEAL_WINDOW,
                    payload: { objectId: enchantment.id, ownerId: enchantment.ownerId, context: {
                        continuation: { kind: 'spell-ability', dazeChecked: true, command: ctx.command, ownerId: ctx.ownerId,
                            cardOwnerId: ctx.cardOwnerId, chainPath: ctx.chainPath, manaCost: ctx.manaCost, timestamp: ctx.timestamp },
                        objectIds: [], playerIds: [], zoneIds: [], passedObjectIds: [enchantment.id], mandatoryPayment: true, otherMandatory,
                    } }, sourceCommandType: ctx.command.type, timestamp: ctx.timestamp,
                }] };
            }
        }
        const defenseAvailable = saved || isMageWarsAreaTargetSpell(ctx.spell) ? undefined : createSpellMageDefenseAvailableEvent(ctx, target);
        if (defenseAvailable) return { events: [...events, defenseAvailable] };
        // 1710 到投骰步骤才用移除燃烧替代攻击，回避步骤仍须展示强制结界。
        const burnAmount = getStatusTokenAmount(target, STATUS_TOKEN_IDS.BURN);
        if (isMageWarsIntermittentJetSpell(ctx.spell) && burnAmount > 0) {
            events.push({
                type: MAGE_WARS_EVENTS.STATUS_TOKEN_REMOVAL_AVAILABLE,
                payload: {
                    targetPlayerId: target.targetPlayerId,
                    targetObjectId: target.targetObjectId,
                    statusTokenId: STATUS_TOKEN_IDS.BURN,
                    amount: burnAmount,
                    sourceAbilityId,
                },
                sourceCommandType: ctx.command.type,
                timestamp: ctx.timestamp,
            });
            continue;
        }
        const damageTypeAdjustment = resolveMageWarsDamageTypeAdjustment(attackProfile.damageTypes, target);
        const targetTraitBonus = resolveMageWarsTargetTraitAttackBonus(ctx.spell, target);
        // FAQ 第 9、13 页。远程加值不改变效果骰，也不用于区域攻击或继承的连锁攻击。
        const ranged = !chainIndex && ctx.spell.spellType === '攻击' && !isMageWarsAreaTargetSpell(ctx.spell);
        const rangedBonus = ranged && caster ? resolveMageWarsObjectRangedDiceModifier(ctx.state.core, caster).value : 0;
        const mageEquipmentAttackDiceModifier = ranged && ctx.command.payload.casterObjectId === undefined
            ? resolveMageWarsMageEquipmentAttackDiceModifier(
                ctx.state.core,
                ctx.ownerId,
                attackProfile.damageTypes,
                'ranged',
            )
            : { value: 0, sourceObjectIds: [] };
        const targetObject = target.targetObjectId
            ? attackTarget(ctx.state.core, target.targetObjectId)
            : undefined;
        const defenderHost = targetObject ?? (target.targetPlayerId ? ctx.state.core.players[target.targetPlayerId] : undefined);
        const mark = !chainIndex && ctx.spell.spellType === '攻击' && caster && defenderHost
            ? resolveMageWarsObjectDeathMarkAttackDiceModifier(ctx.state.core, caster, defenderHost)
            : undefined;
        const aegisAttackDiceModifier = defenderHost
            ? resolveMageWarsObjectAegisAttackDiceModifier(ctx.state.core, defenderHost)
            : 0;
        const diceCount = resolveMageWarsModifiedAttackDiceCount(
            Math.max(1, attackProfile.diceCount - chainIndex) + (chainIndex ? 0 : aegisAttackDiceModifier)
                + rangedBonus + (mark?.value ?? 0) + mageEquipmentAttackDiceModifier.value + targetTraitBonus,
            damageTypeAdjustment,
        );
        const onesOnly = target.incorporeal === true && !ctx.spell.attackOrTraitLine?.includes('以太')
            && !(targetObject?.sourceSpellCardId === 2500 && attackProfile.damageTypes.includes('水流'));
        const roll = saved?.roll ?? summarizeMageWarsAttackDice(rollMageWarsAttackDice(ctx.random, diceCount), onesOnly);
        const diceResults = roll.values;
        const rawEffectDieResult = saved?.rawEffectDieResult ?? ctx.random.d(12);
        if (!saved) {
            const window = createMageWarsRevealWindowEvent(ctx.state, {
                continuation: { kind: 'spell-ability', skipDefense: ctx.skipDefense, dazeChecked: true,
                    chainPath: ctx.chainPath, command: ctx.command, ownerId: ctx.ownerId,
                    cardOwnerId: ctx.cardOwnerId, manaCost: ctx.manaCost, timestamp: ctx.timestamp },
                rolled: { roll, rawEffectDieResult, rolledTargetId: target.targetId, remainingTargets: targets.slice(index).map(t => t.targetId) },
                passedObjectIds: [], playerIds: target.targetPlayerId ? [target.targetPlayerId] : [],
                objectIds: target.targetObjectId ? [target.targetObjectId] : [], zoneIds: [],
            });
            if (window) return { events: [...events, window] };
        }
        const effectDieResult = resolveMageWarsChainLightningEffectDieResult(rawEffectDieResult, chainIndex)
            + damageTypeAdjustment.effectDieModifier
            + targetTraitBonus;
        const baseDamage = roll.total;
        const targetZoneId = ctx.command.payload.targetZoneId ?? target.zoneId;

        events.push({
            type: MAGE_WARS_EVENTS.SPELL_ATTACK_ROLLED,
            payload: {
                playerId: ctx.ownerId,
                spellCardId: ctx.spell.spellCardId,
                sourceAbilityId,
                targetPlayerId: target.targetPlayerId,
                targetObjectId: target.targetObjectId,
                targetZoneId,
                ...(mark?.value ? { deathMarkSourceObjectIds: mark.sourceObjectIds, casterObjectId: ctx.command.payload.casterObjectId } : {}),
                ...(chain ? { chainIndex, chainSourceObjectId: ctx.chainPath?.visited[chainIndex - 1],
                    chainSourceZoneId: ctx.chainPath?.from } : {}),
                diceResults,
                diceCritical: roll.critical,
                effectDieResult,
                rawEffectDieResult,
                baseDamage,
            },
            sourceCommandType: ctx.command.type,
            timestamp: ctx.timestamp,
        });

        const damageEvents = attackDamage(ctx.state.core, events, {
            state: ctx.state,
            source: { playerId: ctx.ownerId, abilityId: sourceAbilityId },
            target: { playerId: target.targetId },
            baseDamage,
            autoCollectTokens: false,
            autoCollectStatus: false,
            autoCollectBonusDamage: false,
            damageScope: 'attack',
            additionalModifiers: [
                ...createMageWarsObjectArmorDamageModifiers(target, {
                    pierce: attackProfile.pierce,
                    normalDamage: roll.normal,
                }),
                ...createMageWarsMageEquipmentArmorDamageModifiers(ctx.state.core, target, {
                    pierce: attackProfile.pierce,
                    normalDamage: roll.normal,
                }),
            ],
            timestamp: ctx.timestamp,
        });

        events.push(...damageEvents);

        for (const statusEffect of resolveMageWarsAttackStatusTokenEffects(ctx.spell, effectDieResult).filter((effect) => (
            !onesOnly && canStatusTokenAffectResolvedAttackTarget(effect.statusTokenId, target, ctx.state.core)
        ))) {
            events.push(createSpellAttackStatusEffectAvailableEvent(
                ctx,
                target,
                sourceAbilityId,
                statusEffect.statusTokenId,
                statusEffect.amount,
                effectDieResult,
            ));
        }

        const pushTargetObject = target.targetObjectId ? attackTarget(ctx.state.core, target.targetObjectId) : undefined;
        if (
            !onesOnly && resolveMageWarsAttackPushEffect(ctx.spell, effectDieResult)
            && ctx.command.payload.pushToZoneId
            && (!target.targetPlayerId || !ctx.state.core.players[target.targetPlayerId].restrainedByObjectId)
            && (!pushTargetObject || !isMageWarsUnmovableArenaObject(pushTargetObject))
        ) {
            events.push(createSpellAttackPushAvailableEvent(
                ctx,
                target,
                sourceAbilityId,
                ctx.command.payload.pushToZoneId,
                effectDieResult,
            ));
        }

        const damageAmount = damageEvents.reduce((total, event) => {
            if (event.type !== 'DAMAGE_DEALT') return total;
            return total + (event.payload.actualDamage ?? event.payload.amount);
        }, 0);
        if (ctx.spell.spellType === '攻击') {
            appendCreatureAttackTriggers(events, ctx.state.core, ctx.command.payload.casterObjectId ?? ctx.ownerId,
                target.targetId, damageAmount, target.damage + damageAmount >= target.life, ctx.command.type, ctx.timestamp);
        }
        if (chain && damageAmount > 0 && (target.targetObjectId || target.damage + damageAmount < target.life)) {
            events.push({
                type: MAGE_WARS_EVENTS.CHAIN_JUMP_AVAILABLE,
                payload: { playerId: ctx.ownerId, path: {
                    visited: [...(ctx.chainPath?.visited ?? []), target.targetId],
                    from: target.zoneId, flying: !!target.flying, casterObjectId: ctx.command.payload.casterObjectId,
                } },
                sourceCommandType: ctx.command.type,
                timestamp: ctx.timestamp,
            });
        }
        if (target.damage + damageAmount >= target.life) {
            const defeatAvailable = createSpellAttackDefeatAvailableEvent(ctx, target, sourceAbilityId);
            if (defeatAvailable) events.push(defeatAvailable);
        }
    }

    return { events };
}

export interface MageWarsTrapAttackParams {
    state: MatchState<MageWarsCore>;
    timestamp: number;
    random: RandomFn;
    attackerId: string;
    targetObjectId?: string;
    targetPlayerId?: string;
    spellCardId: number;
}

export function resolveMageWarsTrapAttack(
    params: MageWarsTrapAttackParams,
): MageWarsEvent[] {
    const spell = getMageWarsSpellCardFromConfig(params.spellCardId);
    if (!spell) return [];

    const command: MageWarsCastSpellCommand = {
        type: MAGE_WARS_COMMANDS.CAST_SPELL,
        playerId: params.attackerId,
        timestamp: params.timestamp,
        payload: {
            spellCardId: params.spellCardId,
            manaCost: spell.manaCost ?? 0,
            targetObjectId: params.targetObjectId,
            targetPlayerId: params.targetPlayerId,
        },
    };
    return executeAttackSpell({
        sourceId: getMageWarsSpellAbilityId(params.spellCardId),
        ownerId: params.attackerId,
        timestamp: params.timestamp,
        state: params.state,
        command,
        random: params.random,
        spell,
        manaCost: spell.manaCost ?? 0,
        skipDefense: true, skipEnchantmentRevealWindow: true,
    }).events;
}

export interface MageWarsSpellAttackAfterDefenseParams {
    state: MatchState<MageWarsCore>;
    sourceCommandType: string;
    timestamp: number;
    random: RandomFn;
    attackerId: string;
    defenderId?: string;
    defenderObjectId?: string;
    spellCardId: number;
    chainPath?: import('./events').ChainPath;
    spellPayload?: MageWarsCastSpellCommand['payload'];
}

export function resolveMageWarsSpellAttackAfterDefense(
    params: MageWarsSpellAttackAfterDefenseParams,
): MageWarsEvent[] {
    const spell = getMageWarsSpellCardFromConfig(params.spellCardId);
    if (!spell) return [];
    const command: MageWarsCastSpellCommand = {
        type: MAGE_WARS_COMMANDS.CAST_SPELL,
        playerId: params.attackerId,
        timestamp: params.timestamp,
        payload: params.spellPayload ?? {
            spellCardId: params.spellCardId,
            manaCost: spell.manaCost ?? 0,
            ...(params.defenderObjectId ? { targetObjectId: params.defenderObjectId } : { targetPlayerId: params.defenderId }),
        },
    };
    return executeMageWarsSpellAbility({
        ownerId: params.attackerId,
        timestamp: params.timestamp,
        state: params.state,
        command,
        random: params.random,
        spell,
        manaCost: spell.manaCost ?? 0,
        // 第 21 页。回避步骤已完成，掷攻击骰前仍能展示结界。
        chainPath: params.chainPath,
        skipDefense: true,
    });
}

export interface MageWarsExplodeAttackAfterDestructionParams {
    state: MatchState<MageWarsCore>;
    sourceCommandType: string;
    timestamp: number;
    random: RandomFn;
    attackerId: string;
    defenderId: string;
    spellCardId: number;
    destroyedObjectId: string;
}

export function resolveMageWarsExplodeAttackAfterDestruction(
    params: MageWarsExplodeAttackAfterDestructionParams,
): MageWarsEvent[] {
    const spell = getMageWarsSpellCardFromConfig(params.spellCardId);
    if (!spell) return [];
    const sourceId = getMageWarsSpellAbilityId(params.spellCardId);
    const command: MageWarsCastSpellCommand = {
        type: MAGE_WARS_COMMANDS.CAST_SPELL,
        playerId: params.attackerId,
        timestamp: params.timestamp,
        payload: {
            spellCardId: params.spellCardId,
            manaCost: spell.manaCost ?? 0,
            targetPlayerId: params.defenderId,
        },
    };
    return executeAttackSpell({
        ownerId: params.attackerId,
        timestamp: params.timestamp,
        state: {
            ...params.state,
            core: removeArenaObject(params.state.core, params.destroyedObjectId),
        },
        command,
        sourceId,
        random: params.random,
        spell,
        manaCost: spell.manaCost ?? 0,
    }).events;
}

const MAGE_WARS_SPELL_CAST_FAMILY_EXECUTORS: Readonly<Record<
    MageWarsSpellCastChoiceFamily,
    MageWarsSpellCastFamilyExecutor
>> = {
    'battle-fury': executeCombatTraitSpell,
    banish: executeBanishSpell,
    bloodstrike: executeCombatTraitSpell,
    'call-of-the-wild': executeCallOfTheWildSpell,
    'charge-on': executeCombatTraitSpell,
    'chain-lightning': executeAttackSpell,
    'direct-attack': executeAttackSpell,
    dissolve: executeDissolveSpell,
    dispel: executeDispelSpell,
    'elemental-staff-binding': executeEquipmentSpell,
    explode: executeExplodeSpell,
    'force-push': executeForcePushSpell,
    'temporary-trait': executeCombatTraitSpell,
    'mana-drain': executeManaDrainSpell,
    'hidden-enchantment': executeHiddenEnchantmentSpell,
    'move-enchantment': executeMoveEnchantmentSpell,
    'hidden-response-enchantment': executeHiddenResponseEnchantmentSpell,
    'jet-stream': executeAttackSpell,
    'knockdown': executeCombatTraitSpell,
    'life-drain': executeLifeDrainSpell,
    'mana-siphon': executeVisibleAreaConjurationSpell,
    'self-equipment': executeEquipmentSpell,
    'single-healing': executeHealingSpell,
    'status-healing': executeStatusHealingSpell,
    'toxin-purification': executeToxinPurificationSpell,
    sleep: executeSleepSpell,
    'steal-enchantment': executeStealEnchantmentSpell,
    'summon-creature': executeSummonCreatureSpell,
    tanglevine: executeTanglevineSpell,
    teleport: executeTeleportSpell,
    'visible-area-conjuration': executeVisibleAreaConjurationSpell,
    'visible-area-enchantment': executeVisibleAreaEnchantmentSpell,
    'visible-object-enchantment': executeVisibleObjectEnchantmentSpell,
    wall: executeSummonWallSpell,
    'zone-attack': executeAttackSpell,
    'zone-healing': executeHealingSpell,
    'rouse-the-beast': executeRouseTheBeastSpell,
    resurrection: executeResurrectionSpell,
};

function executeMageWarsSpellAbilityByFamily(
    ctx: MageWarsSpellAbilityContext,
): AbilityResult<MageWarsEvent> {
    const family = resolveMageWarsSpellCastChoiceFamily(ctx.spell);
    if (!family) {
        throw new Error(`Mage Wars spell ${ctx.spell.spellCardId} reached execution without a spell-cast family`);
    }

    return MAGE_WARS_SPELL_CAST_FAMILY_EXECUTORS[family](ctx);
}

for (const def of mageWarsAbilityRegistry.getAll()) {
    mageWarsSpellAbilityExecutorRegistry.register(def.id, executeMageWarsSpellAbilityByFamily, {
        tag: MAGE_WARS_SPELL_ABILITY_EXECUTION_TAG,
    });
}

export function executeMageWarsSpellAbility(ctx: MageWarsSpellAbilityInput): MageWarsEvent[] {
    const abilityId = getMageWarsSpellAbilityId(ctx.spell.spellCardId);
    return executeMageWarsSpellAbilityByFamily({
        ...ctx,
        sourceId: abilityId,
    }).events.map((event) => (
        ctx.cardOwnerId && ctx.cardOwnerId !== ctx.ownerId && event.type === MAGE_WARS_EVENTS.ARENA_OBJECT_SUMMONED
            ? { ...event, payload: { object: { ...event.payload.object, cardOwnerId: ctx.cardOwnerId } } }
            : event
    ));
}
