import { combatObjects, attackSightBlocked, attackTarget, findWall } from './wallTargets';
import { resolveEquipmentPlacement, conflictsWithBarrier } from './equipment';
import type { MatchState, ValidationResult } from '../../../engine/types';
import { INTERACTION_COMMANDS } from '../../../engine/systems/InteractionSystem';
import {
    ARCANE_ZAP,
    getMageWarsSpellCardFromConfig,
    type MageWarsConfigSpellCard,
} from '../data/configPackage';
import { MAGE_WARS_COMMANDS } from './commands';
import { MAGE_WARS_MAX_PREPARED_SPELLS } from './constants';
import { requiresMageWarsStandardWallPassage } from './wallPassage';
import type { MageWarsArenaObjectState, MageWarsCommand, MageWarsCore, MageWarsPhase, MageWarsPlayerState } from './types';
import {
    areAdjacentZones,
    areMageWarsWallEdgesConnected,
    doesMageWarsWallBlockLineOfSight,
    getArenaObject,
    getArenaZone,
    getMageWarsWallForEdge,
    isArenaZoneId,
    isSpellPrepared,
    resolveMageWarsWallEdgeZones,
} from './utils';
import {
    getMageWarsSpellcastingSourceKind,
    isMageWarsConfiguredSpellcastingSource,
    isMageWarsSpellcastingObject,
    canUseArcaneZap,
    resolveMageWarsCastSpeed,
    resolveMageWarsMageSpellCastMode,
    resolveMageWarsObjectManaContribution,
} from './spellCasting';
import { getMageWarsSpellbookCardCost } from './spellbookBuilder';
import {
    getMageWarsAvailableSpellbookCopyCount,
    hasMageWarsPlayerSpellbookCard,
} from './spellbook';
import { validateMageWarsArenaObjectAbility } from './objectAbilityRuntime';
import {
    resolveMageWarsStatusRemovalCost,
    validateMageWarsMageAbilityStatusRemoval,
} from './mageAbilityRuntime';
import {
    isMageWarsAreaTargetSpell,
    isMageWarsDirectAttackTargetObject,
    isMageWarsZoneExclusive,
    isMageWarsAttackSpell,
    isMageWarsConjurationSpell,
    isMageWarsArenaObjectRestrained,
    resolveMageWarsAttachedVisibleEnchantmentTraitSources,
    getMageWarsObjectAttackProfile,
    getMageWarsObjectAttackProfiles,
    bloodthirstValue,
    resolveMageWarsObjectMentalCalmSources,
    resolveMageWarsObjectMeleeAttackManaTaxSources,
    type MageWarsObjectAttackRangeKind,
    getMageWarsObjectDefenseProfile,
    isMageWarsObjectDefenseProfileAutomatic,
    getMageWarsZoneDistance,
    hasMageWarsStunStatus,
    hasMageWarsSleepStatus,
    isMageWarsCreatureSpell,
    isMageWarsDefenseDisabledByStatus,
    isMageWarsElusiveArenaObject,
    isMageWarsGuardingArenaObjectCanProtect,
    isMageWarsFlyingArenaObject,
    isMageWarsLegendarySpellObjectInPlay,
    resolveMageWarsBoundSpellSource,
    canMageWarsObjectUsePostMoveQuickAction,
    isMageWarsEquipmentArenaObject,
    isMageWarsSpellBindingBindableSpell,
    isMageWarsSpellBindingStaffSpell,
    isMageWarsImplementedWeaponAttackEquipmentSpell,
    isMageWarsLegalHiddenEnchantmentTarget,
    isMageWarsLegalHiddenResponseEnchantmentTarget,
    isMageWarsLegalVisibleAreaEnchantmentTarget,
    isMageWarsLegalVisibleEnchantmentTarget,
    isMageWarsLegalStealEnchantmentNewTarget,
    isMageWarsObjectAttackTargetAllowed,
    isMageWarsLivingArenaObject,
    isMageWarsObjectMovementLimitReached,
    isMageWarsImplementedManaSiphonSpell,
    isMageWarsImplementedResurrectionSpell,
    isMageWarsLivingCreatureSpellCard,
    isMageWarsPentagramArenaObject,
    isMageWarsBanishedArenaObject,
    isMageWarsCorporealCreatureArenaObject,
    isMageWarsObjectDefenseProfileReady,
    isMageWarsObjectAttackTargetInRange,
    isMageWarsFearHelmetAttackBlocked,
    isMageWarsRangedObjectAttackForbiddenTarget,
    isMageWarsQuickSpell,
    isMageWarsSameEnchantmentAnchor,
    hasMageWarsKnownEnchantment,
    isMageWarsSleepSpellTarget,
    isMageWarsToxinEnchantmentArenaObject,
    isMageWarsToxinStatusToken,
    isMageWarsStandardSpell,
    isMageWarsTargetInSpellRange,
    isMageWarsTanglevineTarget, isMageWarsTanglevineArenaObject,
    isMageWarsHiddenEnchantmentArenaObject,
    isMageWarsTeleportSpellTarget,
    isMageWarsUnmovableArenaObject,
    isMageWarsVisibleAttachedEnchantmentArenaObject,
    isMageWarsWallEdgeTargetInRange,
    isMageWarsWallSpell,
    countMageWarsStealEnchantmentNewTargets,
    parseMageWarsSpellAttackProfile,
    resolveMageWarsAttachedEquipmentZoneId,
    resolveMageWarsDamageTypeImmunity,
    resolveMageWarsEnchantmentZoneId,
    resolveMageWarsEnchantmentTotalManaCost,
    resolveMageWarsEquipmentManaCost,
    resolveMageWarsExplodeManaCostForTarget,
    resolveMageWarsRouseTheBeastManaCostForTarget,
    resolveMageWarsResurrectionManaCostForTarget,
    resolveMageWarsSpellCastChoiceFamily,
    resolveMageWarsSleepSpellManaCostForTarget,
    resolveMageWarsSpellCost,
    resolveMageWarsEnchantmentRevealManaCost,
    isMageWarsMandatoryTriggerOnlyEnchantmentCardId,
    resolveMageWarsSpellRawCostTotal,
    resolveMageWarsSpellTargetZoneId,
    resolveMageWarsForcePushExtraManaCost,
    resolveMageWarsStealEnchantmentManaCost,
    resolveMageWarsStealEnchantmentNewTargetZoneId,
    resolveMageWarsEnchantmentRelocationManaCost,
    resolveMageWarsToxinEnchantmentsAttachedToObject,
    resolveMageWarsTeleportSpellManaCostForTargetZone,
    resolveMageWarsVisibleEnchantmentZoneId,
    resolveMageWarsObjectEffectiveLife,
    isMageWarsStableArenaObject,
    type MageWarsSpellCastChoiceFamily,
    type MageWarsSpellCostResolution,
} from './spellRules';
import { hasTemporaryHinderedThisAction, hasTemporaryQuickActionAfterMove, hasTemporaryTeleportMovement } from './temporaryTraits';

const QUICKCAST_PHASES: MageWarsPhase[] = ['initiativeQuickcast', 'finalQuickcast'];
const CAST_PHASES: MageWarsPhase[] = ['deployment', 'initiativeQuickcast', 'creatureAction', 'finalQuickcast'];

function invalid(error: string): ValidationResult {
    return { valid: false, error };
}

// 计划和实际施放必须使用相同的来源限制，包含已经准备好法术的旧对局。
function validateSourceSpell(object: MageWarsArenaObjectState, spell?: MageWarsConfigSpellCard): ValidationResult {
    const source = object.spellcastingSource;
    if (!source) return invalid('objectCannotCastSpells');
    if (!spell || !source.allowedSpellTypes?.includes(spell.spellType)) return invalid('spellTypeNotAllowed');
    if (source.maxSpellLevel !== undefined && (spell.level === undefined || spell.level > source.maxSpellLevel)) {
        return invalid('spellLevelNotAllowed');
    }
    if (source.allowedTypeLineIncludes?.some((term) => !spell.typeLine?.includes(term))) {
        return invalid('spellTypeLineNotAllowed');
    }
    if (source.allowedSchoolLineIncludes?.some((term) => !spell.schoolLine?.includes(term))) {
        return invalid('spellSchoolLineNotAllowed');
    }
    if (isMageWarsPentagramArenaObject(object) && !isMageWarsLivingCreatureSpellCard(spell)) {
        return invalid('sourceRequiresLivingCreature');
    }
    return { valid: true };
}

type MageWarsCastSpellCommand = Extract<MageWarsCommand, { type: typeof MAGE_WARS_COMMANDS.CAST_SPELL }>;
type MageWarsCastSpellPayload = MageWarsCastSpellCommand['payload'];

const MAGE_WARS_TARGET_DEPENDENT_MANA_FAMILIES = new Set<MageWarsSpellCastChoiceFamily>([
    'sleep',
    'teleport',
    'dissolve',
    'explode',
    'dispel',
    'steal-enchantment',
    'move-enchantment',
    'status-healing',
    'toxin-purification',
    'resurrection',
    'force-push',
]);

const MAGE_WARS_PUSH_ZONE_TARGET_FAMILIES = new Set<MageWarsSpellCastChoiceFamily>([
    'jet-stream',
    'force-push',
]);

function hasSpellbookCard(player: MageWarsPlayerState, spellCardId: number): boolean {
    return hasMageWarsPlayerSpellbookCard(player, spellCardId);
}

function exceedsSpellbookCopyCount(core: MageWarsCore, playerId: string, spellCardIds: readonly number[]): boolean {
    const selectedCounts = new Map<number, number>();
    for (const spellCardId of spellCardIds) {
        const selectedCount = (selectedCounts.get(spellCardId) ?? 0) + 1;
        selectedCounts.set(spellCardId, selectedCount);
        if (selectedCount > getMageWarsAvailableSpellbookCopyCount(core, playerId, spellCardId, { replaceMagePlan: true })) {
            return true;
        }
    }
    return false;
}

function resolveMageWarsElementalStaffBoundSpell(
    player: MageWarsPlayerState,
    staffSpellCardId: number,
    spellCardId: number | undefined,
): MageWarsConfigSpellCard | undefined {
    if (spellCardId === undefined || !Number.isInteger(spellCardId)) return undefined;
    const spell = getMageWarsSpellCardFromConfig(spellCardId);
    return spell
        && hasSpellbookCard(player, spellCardId)
        && isMageWarsSpellBindingBindableSpell(staffSpellCardId, spell)
        ? spell
        : undefined;
}

function validateActor(state: MatchState<MageWarsCore>, command: MageWarsCommand) {
    const player = state.core.players[command.playerId];
    if (!player) return { result: invalid('unknownPlayer') };
    if (state.core.gameResult || state.sys.gameover) return { result: invalid('gameOver') };
    const simultaneousPlanningCommand = state.sys.phase === 'planning'
        && (command.type === MAGE_WARS_COMMANDS.PLAN_SPELLS
            || command.type === MAGE_WARS_COMMANDS.PLAN_OBJECT_SPELL
            || command.type === MAGE_WARS_COMMANDS.CANCEL_OBJECT_SPELL);
    if (simultaneousPlanningCommand && state.core.phaseReadyPlayerIds?.includes(player.id)) {
        return { result: invalid('planningAlreadySubmitted') };
    }
    const phaseActorId = state.core.phaseActorId ?? state.core.currentPlayerId;
    if (!simultaneousPlanningCommand && command.type !== MAGE_WARS_COMMANDS.REVEAL_ENCHANTMENT && phaseActorId !== command.playerId) {
        return { result: invalid('notCurrentPlayer') };
    }
    const active = state.sys.phase === 'creatureAction' ? state.core.activeCreatureAction : undefined;
    if (active) {
        let actingObjectId: string | undefined;
        let consumesCreatureAction = true;
        switch (command.type) {
            case MAGE_WARS_COMMANDS.MOVE_ARENA_OBJECT:
            case MAGE_WARS_COMMANDS.GUARD:
                actingObjectId = command.payload.objectId;
                break;
            case MAGE_WARS_COMMANDS.DECLARE_OBJECT_ATTACK:
                actingObjectId = command.payload.attackerObjectId;
                break;
            case MAGE_WARS_COMMANDS.MOVE_MAGE:
            case MAGE_WARS_COMMANDS.DECLARE_ATTACK:
            case MAGE_WARS_COMMANDS.DECLARE_EQUIPMENT_ATTACK:
            case MAGE_WARS_COMMANDS.USE_MAGE_ABILITY:
                break;
            case MAGE_WARS_COMMANDS.USE_ARENA_OBJECT_ABILITY:
                if (state.core.objects[command.payload.objectId]?.kind === 'creature') {
                    actingObjectId = command.payload.objectId;
                } else {
                    consumesCreatureAction = false;
                }
                break;
            case MAGE_WARS_COMMANDS.CAST_SPELL: {
                const spell = getMageWarsSpellCardFromConfig(command.payload.spellCardId);
                if (command.payload.casterObjectId) actingObjectId = command.payload.casterObjectId;
                else consumesCreatureAction = !!spell && resolveMageWarsMageSpellCastMode('creatureAction', resolveMageWarsCastSpeed(state.core, { kind: 'mage', playerId: player.id }, spell, 'creatureAction', command.payload.useQuickSummon), {
                    stunned: hasMageWarsStunStatus(player), quickcastReady: !command.payload.useMageAction && player.quickcastReady && !hasTemporaryQuickActionAfterMove(player),
                }) === 'action';
                break;
            }
            default:
                consumesCreatureAction = false;
        }
        if (consumesCreatureAction
            && (active.playerId !== command.playerId || active.objectId !== actingObjectId)) {
            return { result: invalid('anotherCreatureActive') };
        }
    }
    return { player };
}

function validateTargetedAttackSpellDamageTypeImmunity(
    state: MatchState<MageWarsCore>,
    spell: MageWarsConfigSpellCard,
    payload: MageWarsCastSpellPayload,
): string | undefined {
    if (isMageWarsAreaTargetSpell(spell)) return undefined;

    const attackProfile = parseMageWarsSpellAttackProfile(spell);
    if (!attackProfile || attackProfile.damageTypes.length === 0) return undefined;

    const targetObjectIds = [
        payload.targetObjectId,
    ].filter((targetObjectId): targetObjectId is string => Boolean(targetObjectId));

    for (const targetObjectId of targetObjectIds) {
        const targetObject = attackTarget(state.core, targetObjectId);
        if (targetObject && resolveMageWarsDamageTypeImmunity(attackProfile.damageTypes, targetObject).immune) {
            return 'targetImmuneToDamageType';
        }
    }
    return undefined;
}

function validateArenaObjectAbility(
    state: MatchState<MageWarsCore>,
    player: MageWarsPlayerState,
    command: Extract<MageWarsCommand, { type: typeof MAGE_WARS_COMMANDS.USE_ARENA_OBJECT_ABILITY }>,
    phase: MageWarsPhase,
): ValidationResult {
    return validateMageWarsArenaObjectAbility(state, player, command, phase);
}

function validateArenaObjectDefense(
    state: MatchState<MageWarsCore>,
    command: Extract<MageWarsCommand, { type: typeof MAGE_WARS_COMMANDS.ROLL_ARENA_OBJECT_DEFENSE }>,
    phase: MageWarsPhase,
): ValidationResult {
    if (state.core.gameResult || state.sys.gameover) return invalid('gameOver');
    if (phase !== 'creatureAction') return invalid('wrongPhase');

    const player = state.core.players[command.playerId];
    if (!player) return invalid('unknownPlayer');

    const defender = getArenaObject(state.core, command.payload.defenderObjectId);
    if (!defender) return invalid('invalidDefenseObject');
    if (defender.ownerId !== player.id) return invalid('notYourObject');
    const defenseProfile = getMageWarsObjectDefenseProfile(
        defender,
        command.payload.defenseProfileId,
        state.core,
    );
    if (!defenseProfile) return invalid('invalidDefenseProfile');
    if (isMageWarsObjectDefenseProfileAutomatic(defenseProfile)) {
        return invalid('automaticDefenseRequiresAttackResponse');
    }
    if (isMageWarsDefenseDisabledByStatus(defender) && defenseProfile.ignoresStatus !== true) {
        return invalid('objectParalyzedCannotDefend');
    }
    if (!isMageWarsObjectDefenseProfileReady(defender, defenseProfile)) return invalid('defenseSpent');

    return { valid: true };
}

function isMageWarsGuardInterceptionRequired(
    core: MageWarsCore,
    attacker: MageWarsArenaObjectState | MageWarsPlayerState,
    rangeKind: MageWarsObjectAttackRangeKind,
    target: MageWarsArenaObjectState | MageWarsPlayerState,
): boolean {
    if (rangeKind !== 'melee' || target.guarding) return false;
    const actorId = 'kind' in attacker && attacker.kind === 'equipment' ? attacker.anchoredToPlayerId : attacker.id;
    if (target.id === actorId || ('kind' in target && target.anchoredToObjectId === actorId)
        || ('kind' in target && target.anchoredToPlayerId === actorId)) return false;
    if (isMageWarsElusiveArenaObject(attacker, core)) return false;
    if ('kind' in target && isMageWarsFlyingArenaObject(target, core)) return false;
    const ownerId = 'kind' in attacker ? attacker.ownerId : attacker.id;
    const zoneId = 'kind' in attacker ? attacker.zoneId : attacker.mageZoneId;
    return Object.values(core.players).some(player => (
        player.id !== ownerId && player.mageZoneId === zoneId && player.guarding
        && player.damage < resolveMageWarsObjectEffectiveLife(core, player) && !hasMageWarsStunStatus(player) && !isMageWarsArenaObjectRestrained(player)
    )) || Object.values(core.objects).some((object) => (
        object.ownerId !== ownerId
        && object.zoneId === zoneId
        && isMageWarsGuardingArenaObjectCanProtect(core, object)
    ));
}

function hasSameNamedConjurationAttachedToTarget(
    core: MageWarsCore,
    spell: MageWarsConfigSpellCard,
    targetObjectId: string,
): boolean {
    return Object.values(core.objects).some((object) => (
        object.kind === 'conjuration'
        && object.sourceSpellCardId === spell.spellCardId
        && (object.anchoredToObjectId === targetObjectId || object.anchoredToPlayerId === targetObjectId)
    ));
}

interface MageWarsSpellCastValidationContext {
    state: MatchState<MageWarsCore>;
    player: MageWarsPlayerState;
    command: MageWarsCastSpellCommand;
    casterObject?: MageWarsArenaObjectState;
    costResolution: MageWarsSpellCostResolution;
    rangePlayer: MageWarsPlayerState;
}

function canPayMageWarsEnchantmentCost(ctx: MageWarsSpellCastValidationContext, total: number): boolean {
    const contribution = ctx.casterObject
        ? resolveMageWarsObjectManaContribution(ctx.casterObject, ctx.costResolution.spell, total)
        : 0;
    return ctx.player.mana + contribution >= total;
}

type MageWarsSpellCastFamilyValidator = (ctx: MageWarsSpellCastValidationContext) => ValidationResult;

function validateMageWarsWallSpellCast(ctx: MageWarsSpellCastValidationContext): ValidationResult {
    const { state, player, command, costResolution, rangePlayer } = ctx;

    if (!command.payload.targetWallEdgeId) return invalid('missingWallEdgeTarget');
    if (
        command.payload.targetPlayerId
        || command.payload.targetObjectId
        || command.payload.targetZoneId
        || command.payload.pushToZoneId
        || command.payload.chainLightningTargets
        || command.payload.newTargetPlayerId
        || command.payload.newTargetObjectId
        || command.payload.newTargetZoneId
        || command.payload.boundSpellCardId !== undefined
    ) {
        return invalid('invalidTargetMode');
    }
    const wallZoneIds = resolveMageWarsWallEdgeZones(state.core, command.payload.targetWallEdgeId);
    if (!wallZoneIds) return invalid('invalidWallEdge');
    if (getMageWarsWallForEdge(state.core, command.payload.targetWallEdgeId)) {
        return invalid('wallEdgeOccupied');
    }
    if (!isMageWarsWallEdgeTargetInRange(state.core, rangePlayer, costResolution.spell, command.payload.targetWallEdgeId)) {
        return invalid('targetOutOfRange');
    }
    const canSeeEdge = (edgeId: string) => resolveMageWarsWallEdgeZones(state.core, edgeId)?.some((zoneId) => (
        !doesMageWarsWallBlockLineOfSight(state.core, rangePlayer.mageZoneId, zoneId)
    )) === true;
    if (!canSeeEdge(command.payload.targetWallEdgeId)) return invalid('targetOutOfSight');
    const extension = command.payload.extensionWallEdgeId;
    if (extension) {
        if (!costResolution.spell.wallExtendable) return invalid('wallNotExtendable');
        if (getMageWarsAvailableSpellbookCopyCount(state.core, player.id, command.payload.spellCardId) < 1) return invalid('wallExtensionNeedsCopy');
        if (!resolveMageWarsWallEdgeZones(state.core, extension) || !areMageWarsWallEdgesConnected(state.core, command.payload.targetWallEdgeId, extension)) return invalid('invalidWallExtension');
        if (getMageWarsWallForEdge(state.core, extension)) return invalid('wallEdgeOccupied');
        if (!canSeeEdge(extension)) return invalid('targetOutOfSight');
    }
    return { valid: true };
}

function validateMageWarsHealingSpellCast(
    ctx: MageWarsSpellCastValidationContext,
    options: { cannotTargetSelf: boolean },
): ValidationResult {
    const { state, player, command, costResolution, rangePlayer } = ctx;

    if (!command.payload.targetPlayerId && !command.payload.targetObjectId) return invalid('missingTarget');
    if (command.payload.targetPlayerId && command.payload.targetObjectId) return invalid('invalidTargetMode');
    if (command.payload.targetZoneId) return invalid('invalidTargetMode');
    if (options.cannotTargetSelf && command.payload.targetPlayerId === player.id) return invalid('cannotTargetSelf');
    if (command.payload.targetObjectId) {
        const targetObject = getArenaObject(state.core, command.payload.targetObjectId);
        if (!targetObject || !isMageWarsLivingArenaObject(targetObject)) {
            return invalid('invalidHealingTarget');
        }
    }
    const targetZoneId = resolveMageWarsSpellTargetZoneId(state.core, command.payload);
    if (!targetZoneId) return invalid('invalidSpellTarget');
    if (!isMageWarsTargetInSpellRange(state.core, rangePlayer, costResolution.spell, targetZoneId)) {
        return invalid('targetOutOfRange');
    }
    return { valid: true };
}

function validateMageWarsStatusHealingSpellCast(ctx: MageWarsSpellCastValidationContext): ValidationResult {
    const { state, command, player, costResolution, rangePlayer } = ctx;

    if (
        command.payload.targetPlayerId
        || command.payload.targetZoneId
        || command.payload.pushToZoneId
        || command.payload.chainLightningTargets
        || command.payload.newTargetPlayerId
        || command.payload.newTargetObjectId
        || command.payload.newTargetZoneId
    ) {
        return invalid('invalidTargetMode');
    }
    if (!command.payload.targetObjectId) return invalid('missingTarget');
    const targetObject = getArenaObject(state.core, command.payload.targetObjectId);
    if (!targetObject || !isMageWarsLivingArenaObject(targetObject)) {
        return invalid('invalidHealingTarget');
    }
    const targetZoneId = resolveMageWarsSpellTargetZoneId(state.core, command.payload);
    if (!targetZoneId) return invalid('invalidSpellTarget');
    if (!isMageWarsTargetInSpellRange(state.core, rangePlayer, costResolution.spell, targetZoneId)) {
        return invalid('targetOutOfRange');
    }

    const statusTokenIds = command.payload.statusTokenIds ?? [];
    const statusTokenAmounts = command.payload.statusTokenAmounts ?? {};
    if (new Set(statusTokenIds).size !== statusTokenIds.length) return invalid('duplicateStatusToken');
    if (Object.keys(statusTokenAmounts).some((statusTokenId) => !statusTokenIds.includes(statusTokenId as typeof statusTokenIds[number]))) {
        return invalid('invalidStatusTokenAmount');
    }
    const statusCost = resolveMageWarsStatusRemovalCost(targetObject, statusTokenIds, statusTokenAmounts);
    if ('error' in statusCost) return invalid(statusCost.error);
    const totalManaCost = (costResolution.spell.manaCost ?? 0) + statusCost.manaCost;
    if (command.payload.manaCost !== totalManaCost) return invalid('manaCostMismatch');
    if (player.mana < totalManaCost) return invalid('insufficientMana');
    return { valid: true };
}

function validateMageWarsToxinPurificationSpellCast(ctx: MageWarsSpellCastValidationContext): ValidationResult {
    const { state, command, player, costResolution, rangePlayer } = ctx;

    if (
        (command.payload.targetPlayerId && command.payload.targetObjectId)
        || command.payload.targetZoneId
        || command.payload.targetWallEdgeId
        || command.payload.pushToZoneId
        || command.payload.chainLightningTargets
        || command.payload.newTargetPlayerId
        || command.payload.newTargetObjectId
        || command.payload.newTargetZoneId
    ) {
        return invalid('invalidTargetMode');
    }
    if (!command.payload.targetObjectId && !command.payload.targetPlayerId) return invalid('missingTarget');

    const targetObject = command.payload.targetPlayerId ? state.core.players[command.payload.targetPlayerId]
        : getArenaObject(state.core, command.payload.targetObjectId!);
    if (!targetObject || ('kind' in targetObject && !isMageWarsLivingArenaObject(targetObject))) {
        return invalid('invalidHealingTarget');
    }

    const targetZoneId = resolveMageWarsSpellTargetZoneId(state.core, command.payload);
    if (!targetZoneId) return invalid('invalidSpellTarget');
    if (!isMageWarsTargetInSpellRange(state.core, rangePlayer, costResolution.spell, targetZoneId)) {
        return invalid('targetOutOfRange');
    }

    const statusTokenIds = command.payload.statusTokenIds ?? [];
    const statusTokenAmounts = command.payload.statusTokenAmounts ?? {};
    if (new Set(statusTokenIds).size !== statusTokenIds.length) return invalid('duplicateStatusToken');
    if (statusTokenIds.some((statusTokenId) => !isMageWarsToxinStatusToken(statusTokenId))) {
        return invalid('invalidStatusToken');
    }
    if (Object.keys(statusTokenAmounts).some((statusTokenId) => !statusTokenIds.includes(statusTokenId as typeof statusTokenIds[number]))) {
        return invalid('invalidStatusTokenAmount');
    }
    const statusCost = resolveMageWarsStatusRemovalCost(targetObject, statusTokenIds, statusTokenAmounts);
    if ('error' in statusCost) return invalid(statusCost.error);

    const selectedEnchantmentObjectIds = command.payload.selectedEnchantmentObjectIds ?? [];
    if (new Set(selectedEnchantmentObjectIds).size !== selectedEnchantmentObjectIds.length) {
        return invalid('duplicateEnchantment');
    }
    const toxinEnchantments = resolveMageWarsToxinEnchantmentsAttachedToObject(state.core, targetObject);
    const toxinEnchantmentById = new Map(toxinEnchantments.map((enchantment) => [enchantment.id, enchantment]));
    let enchantmentManaCost = 0;
    for (const enchantmentObjectId of selectedEnchantmentObjectIds) {
        const enchantment = toxinEnchantmentById.get(enchantmentObjectId);
        if (!enchantment || !isMageWarsToxinEnchantmentArenaObject(enchantment)) {
            return invalid('invalidToxinEnchantment');
        }
        const cost = resolveMageWarsEnchantmentTotalManaCost(enchantment);
        if (cost === undefined) return invalid('missingEnchantmentManaCost');
        enchantmentManaCost += cost;
    }

    const totalManaCost = (costResolution.spell.manaCost ?? 0) + statusCost.manaCost + enchantmentManaCost;
    if (command.payload.manaCost !== totalManaCost) return invalid('manaCostMismatch');
    if (player.mana < totalManaCost) return invalid('insufficientMana');
    return { valid: true };
}

function validateMageWarsForcePushSpellCast(ctx: MageWarsSpellCastValidationContext): ValidationResult {
    const { state, command, costResolution, rangePlayer, player, casterObject } = ctx;

    if (command.payload.targetZoneId || (command.payload.targetPlayerId && command.payload.targetObjectId)) return invalid('invalidTargetMode');
    if (!command.payload.targetObjectId && !command.payload.targetPlayerId) return invalid('missingTarget');
    if (command.payload.targetPlayerId && state.core.players[command.payload.targetPlayerId]?.restrainedByObjectId) return invalid('targetUnmovable');
    if (command.payload.targetObjectId) {
        const targetObject = getArenaObject(state.core, command.payload.targetObjectId);
        if (!targetObject || targetObject.kind !== 'creature') return invalid('invalidTargetObject');
        if (isMageWarsUnmovableArenaObject(targetObject)) return invalid('targetUnmovable');
    }
    const targetZoneId = resolveMageWarsSpellTargetZoneId(state.core, command.payload);
    if (!targetZoneId) return invalid('invalidSpellTarget');
    if (!isMageWarsTargetInSpellRange(state.core, rangePlayer, costResolution.spell, targetZoneId)) {
        return invalid('targetOutOfRange');
    }
    if (!command.payload.pushToZoneId) return invalid('missingPushTargetZone');
    if (!areAdjacentZones(state.core, targetZoneId, command.payload.pushToZoneId)) {
        return invalid('pushTargetNotAdjacent');
    }
    const total = costResolution.manaCost + resolveMageWarsForcePushExtraManaCost(state.core, targetZoneId, command.payload.pushToZoneId);
    if (command.payload.manaCost !== total) return invalid('manaCostMismatch');
    if (player.mana + (casterObject?.mana ?? 0) < total) return invalid('insufficientMana');
    return { valid: true };
}

function validateMageWarsTeleportSpellCast(ctx: MageWarsSpellCastValidationContext): ValidationResult {
    const { state, player, command, costResolution, rangePlayer } = ctx;

    const { targetObjectId, targetPlayerId, targetZoneId } = command.payload;
    if (targetPlayerId && targetObjectId) return invalid('invalidTargetMode');
    if (!targetObjectId && !targetPlayerId) return invalid('missingTarget');
    if (!targetZoneId) return invalid('missingTargetZone');
    const targetObject = targetObjectId ? getArenaObject(state.core, targetObjectId) : undefined;
    if (targetObjectId && (!targetObject || !isMageWarsTeleportSpellTarget(targetObject))) return invalid('invalidTargetObject');
    const origin = targetPlayerId ? state.core.players[targetPlayerId]?.mageZoneId : targetObject?.zoneId;
    if (!origin) return invalid('invalidSpellTarget');
    if (!isMageWarsTargetInSpellRange(state.core, rangePlayer, costResolution.spell, origin)) {
        return invalid('targetOutOfRange');
    }
    if (!isMageWarsTargetInSpellRange(state.core, rangePlayer, costResolution.spell, targetZoneId)) {
        return invalid('targetOutOfRange');
    }
    const teleportCost = resolveMageWarsTeleportSpellManaCostForTargetZone(
        state.core,
        origin,
        targetZoneId,
    );
    if (!teleportCost) return invalid('invalidTargetZone');
    if (command.payload.manaCost !== teleportCost.manaCost) return invalid('manaCostMismatch');
    if (player.mana < teleportCost.manaCost) return invalid('insufficientMana');
    return { valid: true };
}


function validateMageWarsBanishSpellCast(ctx: MageWarsSpellCastValidationContext): ValidationResult {
    const { state, command, costResolution, rangePlayer } = ctx;
    if (
        command.payload.targetPlayerId
        || command.payload.targetZoneId
        || command.payload.targetWallEdgeId
        || command.payload.pushToZoneId
        || command.payload.chainLightningTargets
        || command.payload.newTargetPlayerId
        || command.payload.newTargetObjectId
        || command.payload.newTargetZoneId
        || command.payload.boundSpellCardId !== undefined
    ) return invalid('invalidTargetMode');
    if (!command.payload.targetObjectId) return invalid('missingTarget');
    const targetObject = getArenaObject(state.core, command.payload.targetObjectId);
    if (!targetObject || targetObject.kind !== 'creature' || isMageWarsBanishedArenaObject(targetObject)) {
        return invalid('invalidTargetObject');
    }
    if (!isMageWarsTargetInSpellRange(state.core, rangePlayer, costResolution.spell, targetObject.zoneId)) {
        return invalid('targetOutOfRange');
    }
    return { valid: true };
}



function validateMageWarsCallOfTheWildSpellCast(ctx: MageWarsSpellCastValidationContext): ValidationResult {
    const { command } = ctx;

    if (
        command.payload.targetPlayerId
        || command.payload.targetObjectId
        || command.payload.targetZoneId
        || command.payload.pushToZoneId
        || command.payload.chainLightningTargets
    ) {
        return invalid('invalidTargetMode');
    }
    return { valid: true };
}

function validateMageWarsResurrectionSpellCast(ctx: MageWarsSpellCastValidationContext): ValidationResult {
    const { player, command } = ctx;
    if (!isMageWarsImplementedResurrectionSpell(ctx.costResolution.spell)) {
        return invalid('spellRequiresCodeSupport');
    }
    if (command.payload.targetSpellCardId === undefined) return invalid('missingTarget');
    if (
        command.payload.targetPlayerId !== undefined
        || command.payload.targetObjectId !== undefined
        || command.payload.targetZoneId !== undefined
        || command.payload.targetWallEdgeId !== undefined
        || command.payload.pushToZoneId !== undefined
        || command.payload.newTargetPlayerId !== undefined
        || command.payload.newTargetObjectId !== undefined
        || command.payload.newTargetZoneId !== undefined
        || command.payload.boundSpellCardId !== undefined
        || command.payload.chainLightningTargets !== undefined
        || command.payload.statusTokenIds !== undefined
        || command.payload.statusTokenAmounts !== undefined
        || command.payload.selectedEnchantmentObjectIds !== undefined
    ) {
        return invalid('invalidTargetMode');
    }

    const targetSpell = getMageWarsSpellCardFromConfig(command.payload.targetSpellCardId);
    if (!targetSpell || !isMageWarsLivingCreatureSpellCard(targetSpell)) {
        return invalid('resurrectionTargetNotLivingCreature');
    }
    if (!hasSpellbookCard(player, targetSpell.spellCardId)) {
        return invalid('resurrectionTargetNotInSpellbook');
    }
    if (!(player.defeatedLivingCreatureCardIds ?? []).includes(targetSpell.spellCardId)) {
        return invalid('resurrectionTargetNotDefeated');
    }
    if (!player.discardSpellCardIds.includes(targetSpell.spellCardId)) {
        return invalid('resurrectionTargetNotDiscarded');
    }
    const resurrectionManaCost = resolveMageWarsResurrectionManaCostForTarget(targetSpell);
    if (resurrectionManaCost === undefined) return invalid('resurrectionTargetMissingCost');
    if (targetSpell.life === undefined || targetSpell.armor === undefined) {
        return invalid('resurrectionTargetMissingStats');
    }
    if (command.payload.manaCost !== resurrectionManaCost) return invalid('manaCostMismatch');
    if (player.mana < resurrectionManaCost) return invalid('insufficientMana');
    return { valid: true };
}

function validateMageWarsRouseTheBeastSpellCast(ctx: MageWarsSpellCastValidationContext): ValidationResult {
    const { state, player, command, costResolution, rangePlayer } = ctx;

    if (
        command.payload.targetPlayerId
        || command.payload.targetZoneId
        || command.payload.pushToZoneId
        || command.payload.chainLightningTargets
    ) {
        return invalid('invalidTargetMode');
    }
    if (!command.payload.targetObjectId) return invalid('missingTarget');
    const targetObject = getArenaObject(state.core, command.payload.targetObjectId);
    if (!targetObject || targetObject.kind !== 'creature' || !isMageWarsLivingArenaObject(targetObject)) {
        return invalid('invalidTargetObject');
    }
    if (targetObject.summonedTurnNumber !== state.core.turnNumber) return invalid('targetNotSummonedThisTurn');
    if (targetObject.rousedBySpellTurnNumber === state.core.turnNumber) return invalid('targetAlreadyRousedThisTurn');
    const rouseManaCost = resolveMageWarsRouseTheBeastManaCostForTarget(targetObject);
    if (rouseManaCost === undefined) return invalid('missingTargetCreatureLevel');
    if (command.payload.manaCost !== rouseManaCost) return invalid('manaCostMismatch');
    if (player.mana < rouseManaCost) return invalid('insufficientMana');
    const targetZoneId = resolveMageWarsSpellTargetZoneId(state.core, command.payload);
    if (!targetZoneId) return invalid('invalidSpellTarget');
    if (!isMageWarsTargetInSpellRange(state.core, rangePlayer, costResolution.spell, targetZoneId)) {
        return invalid('targetOutOfRange');
    }
    return { valid: true };
}

function validateMageWarsDissolveSpellCast(ctx: MageWarsSpellCastValidationContext): ValidationResult {
    const { state, player, command, costResolution, rangePlayer } = ctx;

    if (
        command.payload.targetPlayerId
        || command.payload.targetZoneId
        || command.payload.pushToZoneId
        || command.payload.chainLightningTargets
    ) {
        return invalid('invalidTargetMode');
    }
    if (!command.payload.targetObjectId) return invalid('missingTarget');
    const targetObject = getArenaObject(state.core, command.payload.targetObjectId);
    if (!targetObject) return invalid('invalidTargetObject');
    const targetZoneId = resolveMageWarsAttachedEquipmentZoneId(state.core, targetObject);
    if (!targetZoneId) return invalid('invalidTargetObject');
    const dissolveManaCost = resolveMageWarsEquipmentManaCost(targetObject);
    if (dissolveManaCost === undefined) return invalid('missingEquipmentManaCost');
    if (command.payload.manaCost !== dissolveManaCost) return invalid('manaCostMismatch');
    if (player.mana < dissolveManaCost) return invalid('insufficientMana');
    if (!isMageWarsTargetInSpellRange(state.core, rangePlayer, costResolution.spell, targetZoneId)) {
        return invalid('targetOutOfRange');
    }
    return { valid: true };
}

function validateMageWarsDispelSpellCast(ctx: MageWarsSpellCastValidationContext): ValidationResult {
    const { state, player, command, costResolution, rangePlayer } = ctx;

    if (costResolution.spell.spellCardId === 3420 && command.payload.targetPlayerId) {
        if (command.payload.targetZoneId || command.payload.targetObjectId || command.payload.pushToZoneId) return invalid('invalidTargetMode');
        const target = state.core.players[command.payload.targetPlayerId];
        return isMageWarsTargetInSpellRange(state.core, rangePlayer, costResolution.spell, target.mageZoneId)
            ? { valid: true } : invalid('targetOutOfRange');
    }
    if (
        command.payload.targetPlayerId
        || command.payload.targetZoneId
        || command.payload.pushToZoneId
        || command.payload.chainLightningTargets
    ) {
        return invalid('invalidTargetMode');
    }
    if (!command.payload.targetObjectId) return invalid('missingTarget');
    const targetObject = getArenaObject(state.core, command.payload.targetObjectId);
    if (!targetObject) return invalid('invalidTargetObject');

    if (costResolution.spell.spellCardId === 3414) {
        if (!isMageWarsHiddenEnchantmentArenaObject(targetObject)) return invalid('invalidTargetObject');
        const targetZoneId = resolveMageWarsEnchantmentZoneId(state.core, targetObject);
        if (!targetZoneId) return invalid('invalidTargetObject');
        if (command.payload.manaCost !== 2) return invalid('manaCostMismatch');
        if (player.mana < 2) return invalid('insufficientMana');
        if (!isMageWarsTargetInSpellRange(state.core, rangePlayer, costResolution.spell, targetZoneId)) {
            return invalid('targetOutOfRange');
        }
        return { valid: true };
    }

    if (costResolution.spell.spellCardId === 3420) {
        if (targetObject.kind !== 'creature' && targetObject.kind !== 'conjuration') {
            return invalid('invalidTargetObject');
        }
        if (command.payload.manaCost !== 12) return invalid('manaCostMismatch');
        if (player.mana < 12) return invalid('insufficientMana');
        if (!isMageWarsTargetInSpellRange(state.core, rangePlayer, costResolution.spell, targetObject.zoneId)) {
            return invalid('targetOutOfRange');
        }
        return { valid: true };
    }

    const targetZoneId = resolveMageWarsVisibleEnchantmentZoneId(state.core, targetObject);
    if (!targetZoneId) return invalid('invalidTargetObject');
    const dispelManaCost = resolveMageWarsEnchantmentTotalManaCost(targetObject);
    if (dispelManaCost === undefined) return invalid('missingEnchantmentManaCost');
    if (command.payload.manaCost !== dispelManaCost) return invalid('manaCostMismatch');
    if (player.mana < dispelManaCost) return invalid('insufficientMana');
    if (!isMageWarsTargetInSpellRange(state.core, rangePlayer, costResolution.spell, targetZoneId)) {
        return invalid('targetOutOfRange');
    }
    return { valid: true };
}

function validateMageWarsStealEnchantmentSpellCast(ctx: MageWarsSpellCastValidationContext): ValidationResult {
    const { state, player, command, costResolution, rangePlayer } = ctx;

    if (
        command.payload.targetPlayerId
        || command.payload.targetZoneId
        || command.payload.pushToZoneId
        || command.payload.chainLightningTargets
    ) {
        return invalid('invalidTargetMode');
    }
    if (!command.payload.targetObjectId) return invalid('missingTarget');
    const targetObject = getArenaObject(state.core, command.payload.targetObjectId);
    if (!targetObject || !isMageWarsVisibleAttachedEnchantmentArenaObject(targetObject)) {
        return invalid('invalidTargetObject');
    }
    const targetZoneId = resolveMageWarsVisibleEnchantmentZoneId(state.core, targetObject);
    if (!targetZoneId) return invalid('invalidTargetObject');
    const newTargetCount = countMageWarsStealEnchantmentNewTargets(command.payload);
    if (newTargetCount === 0) return invalid('missingNewTarget');
    if (newTargetCount > 1) return invalid('invalidTargetMode');
    // FAQ 第 17 页。窃取允许原宿主不变，但仍有法师限制和完整费用。
    if (getMageWarsSpellbookCardCost(player.mageId, targetObject.sourceSpellCardId)?.restrictionReason) {
        return invalid('invalidMageRestriction');
    }
    if (!isMageWarsLegalStealEnchantmentNewTarget(state.core, targetObject, command.payload, player.id)) {
        return invalid('invalidNewTarget');
    }
    const newTargetZoneId = resolveMageWarsStealEnchantmentNewTargetZoneId(state.core, command.payload);
    if (!newTargetZoneId) return invalid('invalidNewTarget');
    const stealEnchantmentManaCost = resolveMageWarsStealEnchantmentManaCost(targetObject, command.payload.newTargetPlayerId !== undefined);
    if (stealEnchantmentManaCost === undefined) return invalid('missingEnchantmentManaCost');
    if (command.payload.manaCost !== stealEnchantmentManaCost) return invalid('manaCostMismatch');
    if (player.mana < stealEnchantmentManaCost) return invalid('insufficientMana');
    if (!isMageWarsTargetInSpellRange(state.core, rangePlayer, costResolution.spell, targetZoneId)) {
        return invalid('targetOutOfRange');
    }
    if (!isMageWarsTargetInSpellRange(state.core, rangePlayer, costResolution.spell, newTargetZoneId)) {
        return invalid('newTargetOutOfRange');
    }
    const sourceSpell = getMageWarsSpellCardFromConfig(targetObject.sourceSpellCardId);
    if (sourceSpell && hasMageWarsKnownEnchantment(state.core, sourceSpell.name, {
        targetObjectId: command.payload.newTargetObjectId, targetPlayerId: command.payload.newTargetPlayerId,
        targetZoneId: command.payload.newTargetZoneId,
    }, player.id, targetObject.id)) return invalid('duplicateEnchantment');
    return { valid: true };
}

function validateMageWarsMoveEnchantmentSpellCast(ctx: MageWarsSpellCastValidationContext): ValidationResult {
    const { state, player, command, costResolution, rangePlayer } = ctx;

    if (
        command.payload.targetPlayerId
        || command.payload.targetZoneId
        || command.payload.pushToZoneId
        || command.payload.chainLightningTargets
    ) {
        return invalid('invalidTargetMode');
    }
    if (!command.payload.targetObjectId) return invalid('missingTarget');
    const targetObject = getArenaObject(state.core, command.payload.targetObjectId);
    if (
        !targetObject
        || targetObject.kind !== 'enchantment'
        || targetObject.ownerId !== player.id
    ) {
        return invalid('invalidTargetObject');
    }
    const targetZoneId = resolveMageWarsEnchantmentZoneId(state.core, targetObject);
    if (!targetZoneId) return invalid('invalidTargetObject');
    const newTargetCount = countMageWarsStealEnchantmentNewTargets(command.payload);
    if (newTargetCount === 0) return invalid('missingNewTarget');
    if (newTargetCount > 1) return invalid('invalidTargetMode');
    if (isMageWarsSameEnchantmentAnchor(targetObject, command.payload)) {
        return invalid('sameEnchantmentTarget');
    }
    if (!isMageWarsLegalStealEnchantmentNewTarget(state.core, targetObject, command.payload, player.id)) {
        return invalid('invalidNewTarget');
    }
    const newTargetZoneId = resolveMageWarsStealEnchantmentNewTargetZoneId(state.core, command.payload);
    if (!newTargetZoneId) return invalid('invalidNewTarget');
    const manaCost = resolveMageWarsEnchantmentRelocationManaCost(targetObject);
    if (manaCost === undefined) return invalid('missingEnchantmentLevel');
    if (command.payload.manaCost !== manaCost) return invalid('manaCostMismatch');
    if (player.mana < manaCost) return invalid('insufficientMana');
    if (!isMageWarsTargetInSpellRange(state.core, rangePlayer, costResolution.spell, targetZoneId)) {
        return invalid('targetOutOfRange');
    }
    if (!isMageWarsTargetInSpellRange(state.core, rangePlayer, costResolution.spell, newTargetZoneId)) {
        return invalid('newTargetOutOfRange');
    }
    const sourceSpell = getMageWarsSpellCardFromConfig(targetObject.sourceSpellCardId);
    if (sourceSpell && hasMageWarsKnownEnchantment(state.core, sourceSpell.name, {
        targetObjectId: command.payload.newTargetObjectId, targetPlayerId: command.payload.newTargetPlayerId,
        targetZoneId: command.payload.newTargetZoneId,
    }, player.id, targetObject.id)) return invalid('duplicateEnchantment');
    return { valid: true };
}

function validateMageWarsExplodeSpellCast(ctx: MageWarsSpellCastValidationContext): ValidationResult {
    const { state, player, command, costResolution, rangePlayer } = ctx;

    if (
        command.payload.targetPlayerId
        || command.payload.targetZoneId
        || command.payload.pushToZoneId
        || command.payload.chainLightningTargets
    ) {
        return invalid('invalidTargetMode');
    }
    if (!command.payload.targetObjectId) return invalid('missingTarget');
    const targetObject = getArenaObject(state.core, command.payload.targetObjectId);
    if (!targetObject) return invalid('invalidTargetObject');
    const targetZoneId = resolveMageWarsAttachedEquipmentZoneId(state.core, targetObject);
    if (!targetZoneId) return invalid('invalidTargetObject');
    const explodeManaCost = resolveMageWarsExplodeManaCostForTarget(targetObject);
    if (explodeManaCost === undefined) return invalid('missingEquipmentManaCost');
    if (command.payload.manaCost !== explodeManaCost) return invalid('manaCostMismatch');
    if (player.mana < explodeManaCost) return invalid('insufficientMana');
    if (!isMageWarsTargetInSpellRange(state.core, rangePlayer, costResolution.spell, targetZoneId)) {
        return invalid('targetOutOfRange');
    }
    return { valid: true };
}

function validateMageWarsVisibleAreaEnchantmentSpellCast(ctx: MageWarsSpellCastValidationContext): ValidationResult {
    const { state, player, command, costResolution, rangePlayer } = ctx;

    if (
        command.payload.targetPlayerId
        || command.payload.targetObjectId
        || command.payload.pushToZoneId
        || command.payload.chainLightningTargets
        || command.payload.newTargetPlayerId
        || command.payload.newTargetObjectId
        || command.payload.newTargetZoneId
    ) {
        return invalid('invalidTargetMode');
    }
    if (!command.payload.targetZoneId) return invalid('missingTargetZone');
    if (!isMageWarsLegalVisibleAreaEnchantmentTarget(state.core, costResolution.spell, command.payload, player.id)) {
        return invalid('invalidTargetZone');
    }
    if (!isMageWarsTargetInSpellRange(state.core, rangePlayer, costResolution.spell, command.payload.targetZoneId)) {
        return invalid('targetOutOfRange');
    }
    const enchantmentManaCost = costResolution.manaCost;
    if (enchantmentManaCost === undefined) return invalid('missingEnchantmentManaCost');
    if (command.payload.manaCost !== enchantmentManaCost) return invalid('manaCostMismatch');
    if (!canPayMageWarsEnchantmentCost(ctx, enchantmentManaCost)) return invalid('insufficientMana');
    return { valid: true };
}

function validateMageWarsManaSiphonSpellCast(ctx: MageWarsSpellCastValidationContext): ValidationResult {
    const { state, player, command, costResolution, rangePlayer } = ctx;

    if (!isMageWarsImplementedManaSiphonSpell(costResolution.spell)) return invalid('spellRequiresCodeSupport');
    if (!command.payload.targetPlayerId || !command.payload.targetZoneId) return invalid('missingTarget');
    if (
        command.payload.targetObjectId
        || command.payload.pushToZoneId
        || command.payload.targetWallEdgeId
        || command.payload.newTargetPlayerId
        || command.payload.newTargetObjectId
        || command.payload.newTargetZoneId
        || command.payload.chainLightningTargets
    ) {
        return invalid('invalidTargetMode');
    }
    if (!isMageWarsTargetInSpellRange(state.core, rangePlayer, costResolution.spell, command.payload.targetZoneId)) {
        return invalid('targetOutOfRange');
    }
    const targetPlayer = state.core.players[command.payload.targetPlayerId];
    if (!targetPlayer) return invalid('invalidTargetPlayer');
    const distance = getMageWarsZoneDistance(state.core, command.payload.targetZoneId, targetPlayer.mageZoneId);
    if (distance === undefined || distance > 2) return invalid('targetOutOfRange');
    if (doesMageWarsWallBlockLineOfSight(state.core, command.payload.targetZoneId, targetPlayer.mageZoneId)) {
        return invalid('lineOfSightBlockedByWall');
    }
    if (command.payload.manaCost !== costResolution.manaCost) return invalid('manaCostMismatch');
    if (player.mana < costResolution.manaCost) return invalid('insufficientMana');
    return { valid: true };
}

function validateMageWarsVisibleObjectEnchantmentSpellCast(ctx: MageWarsSpellCastValidationContext): ValidationResult {
    const { state, player, command, costResolution, rangePlayer } = ctx;

    if (
        command.payload.targetZoneId
        || command.payload.pushToZoneId
        || command.payload.chainLightningTargets
        || command.payload.newTargetPlayerId
        || command.payload.newTargetObjectId
        || command.payload.newTargetZoneId
    ) {
        return invalid('invalidTargetMode');
    }
    if (!command.payload.targetObjectId && !command.payload.targetPlayerId) return invalid('missingTarget');
    if (!isMageWarsLegalVisibleEnchantmentTarget(state.core, costResolution.spell, command.payload)) {
        return invalid('invalidTargetObject');
    }
    const targetZoneId = resolveMageWarsSpellTargetZoneId(state.core, command.payload);
    if (!targetZoneId) return invalid('invalidSpellTarget');
    if (!isMageWarsTargetInSpellRange(state.core, rangePlayer, costResolution.spell, targetZoneId)) {
        return invalid('targetOutOfRange');
    }
    const enchantmentManaCost = costResolution.manaCost;
    if (enchantmentManaCost === undefined) return invalid('missingEnchantmentManaCost');
    if (command.payload.manaCost !== enchantmentManaCost) return invalid('manaCostMismatch');
    if (!canPayMageWarsEnchantmentCost(ctx, enchantmentManaCost)) return invalid('insufficientMana');
    return { valid: true };
}

function validateMageWarsHiddenResponseEnchantmentSpellCast(ctx: MageWarsSpellCastValidationContext): ValidationResult {
    const { state, player, command, costResolution, rangePlayer } = ctx;

    if (
        command.payload.targetZoneId
        || command.payload.pushToZoneId
        || command.payload.chainLightningTargets
        || command.payload.newTargetPlayerId
        || command.payload.newTargetObjectId
        || command.payload.newTargetZoneId
    ) {
        return invalid('invalidTargetMode');
    }
    if (!command.payload.targetObjectId && !command.payload.targetPlayerId) return invalid('missingTarget');
    if (!isMageWarsLegalHiddenResponseEnchantmentTarget(state.core, costResolution.spell, command.payload)) {
        return invalid('invalidTargetObject');
    }
    const targetZoneId = resolveMageWarsSpellTargetZoneId(state.core, command.payload);
    if (!targetZoneId) return invalid('invalidSpellTarget');
    if (!isMageWarsTargetInSpellRange(state.core, rangePlayer, costResolution.spell, targetZoneId)) {
        return invalid('targetOutOfRange');
    }
    const enchantmentManaCost = costResolution.manaCost;
    if (enchantmentManaCost === undefined) return invalid('missingEnchantmentManaCost');
    if (command.payload.manaCost !== enchantmentManaCost) return invalid('manaCostMismatch');
    if (!canPayMageWarsEnchantmentCost(ctx, enchantmentManaCost)) return invalid('insufficientMana');
    return { valid: true };
}

function validateMageWarsHiddenEnchantmentSpellCast(ctx: MageWarsSpellCastValidationContext): ValidationResult {
    const { state, player, command, costResolution, rangePlayer } = ctx;

    if (
        command.payload.pushToZoneId
        || command.payload.chainLightningTargets
        || command.payload.newTargetPlayerId
        || command.payload.newTargetObjectId
        || command.payload.newTargetZoneId
        || (command.payload.targetObjectId !== undefined && command.payload.targetZoneId !== undefined)
    ) {
        return invalid('invalidTargetMode');
    }
    if (!command.payload.targetObjectId && !command.payload.targetZoneId && !command.payload.targetPlayerId) return invalid('missingTarget');
    if (!isMageWarsLegalHiddenEnchantmentTarget(state.core, costResolution.spell, command.payload)) {
        return invalid('invalidTargetObject');
    }
    const targetZoneId = resolveMageWarsSpellTargetZoneId(state.core, command.payload);
    if (!targetZoneId) return invalid('invalidSpellTarget');
    if (!isMageWarsTargetInSpellRange(state.core, rangePlayer, costResolution.spell, targetZoneId)) {
        return invalid('targetOutOfRange');
    }
    const enchantmentManaCost = costResolution.manaCost;
    if (enchantmentManaCost === undefined) return invalid('missingEnchantmentManaCost');
    if (command.payload.manaCost !== enchantmentManaCost) return invalid('manaCostMismatch');
    if (!canPayMageWarsEnchantmentCost(ctx, enchantmentManaCost)) return invalid('insufficientMana');
    return { valid: true };
}

function validateMageWarsSelfEquipmentSpellCast(ctx: MageWarsSpellCastValidationContext): ValidationResult {
    const { state, player, command, costResolution, rangePlayer } = ctx;

    if (
        command.payload.targetObjectId
        || command.payload.targetZoneId
        || command.payload.pushToZoneId
        || command.payload.chainLightningTargets
    ) {
        return invalid('invalidTargetMode');
    }
    if (!command.payload.targetPlayerId) return invalid('missingTarget');
    const wearer = state.core.players[command.payload.targetPlayerId];
    if (!wearer) return invalid('invalidTargetPlayer');
    if (!isMageWarsTargetInSpellRange(state.core, rangePlayer, costResolution.spell, wearer.mageZoneId)) {
        return invalid('targetOutOfRange');
    }
    const placement = resolveEquipmentPlacement(state.core, wearer.id, costResolution.spell.spellCardId, command.payload.equipmentSlot);
    if (!placement && conflictsWithBarrier(state.core, wearer.id, costResolution.spell.spellCardId)) return invalid('damageBarrierOccupied');
    if (!placement) return invalid('invalidEquipmentSlot');
    if (placement.duplicate) return invalid('duplicateEquipment');
    if (wearer.id !== player.id) {
        if (placement.replaced.length) return invalid('equipmentSlotOccupied');
        if (command.payload.boundSpellCardId !== undefined) return invalid('invalidBoundSpell');
    }
    if (!isMageWarsSpellBindingStaffSpell(costResolution.spell) && command.payload.boundSpellCardId !== undefined) {
        return invalid('invalidTargetMode');
    }
    if (
        isMageWarsSpellBindingStaffSpell(costResolution.spell)
        && command.payload.boundSpellCardId !== undefined
        && !resolveMageWarsElementalStaffBoundSpell(
            player,
            costResolution.spell.spellCardId,
            command.payload.boundSpellCardId,
        )
    ) {
        return invalid('invalidBoundSpell');
    }
    if (command.payload.boundSpellCardId !== undefined
        && getMageWarsAvailableSpellbookCopyCount(state.core, player.id, command.payload.boundSpellCardId) === 0) {
        return invalid('tooManyPreparedSpellCopies');
    }
    return { valid: true };
}

function validateMageWarsSleepSpellCast(ctx: MageWarsSpellCastValidationContext): ValidationResult {
    const { state, player, command, costResolution, rangePlayer } = ctx;

    if (command.payload.targetPlayerId || command.payload.targetZoneId) return invalid('invalidTargetMode');
    if (!command.payload.targetObjectId) return invalid('missingTarget');
    const targetObject = getArenaObject(state.core, command.payload.targetObjectId);
    if (!targetObject || targetObject.kind !== 'creature') return invalid('invalidTargetObject');
    if (!isMageWarsSleepSpellTarget(targetObject)) return invalid('invalidSleepTarget');
    const sleepManaCost = resolveMageWarsSleepSpellManaCostForTarget(targetObject);
    if (sleepManaCost === undefined) return invalid('missingTargetCreatureLevel');
    if (command.payload.manaCost !== sleepManaCost) return invalid('manaCostMismatch');
    if (player.mana < sleepManaCost) return invalid('insufficientMana');
    const targetZoneId = resolveMageWarsSpellTargetZoneId(state.core, command.payload);
    if (!targetZoneId) return invalid('invalidSpellTarget');
    if (!isMageWarsTargetInSpellRange(state.core, rangePlayer, costResolution.spell, targetZoneId)) {
        return invalid('targetOutOfRange');
    }
    return { valid: true };
}

function validateMageWarsAttackSpellCast(
    ctx: MageWarsSpellCastValidationContext,
    family: 'direct-attack' | 'jet-stream' | 'chain-lightning',
): ValidationResult {
    const { state, player, command, costResolution, rangePlayer } = ctx;

    const attackTargetObject = command.payload.targetObjectId ? attackTarget(state.core,command.payload.targetObjectId,rangePlayer.mageZoneId) : undefined;
    if (attackTargetObject && isMageWarsTanglevineArenaObject(attackTargetObject)) return invalid('rangedAttackForbiddenTarget');
    if (attackTargetObject && !isMageWarsDirectAttackTargetObject(attackTargetObject)) return invalid('invalidTargetObject');
    if (command.payload.targetZoneId) return invalid('invalidTargetMode');
    if (!command.payload.targetPlayerId && !command.payload.targetObjectId) return invalid('missingTarget');
    if (command.payload.targetPlayerId && command.payload.targetObjectId) return invalid('invalidTargetMode');

    const targetZoneId = attackTargetObject?.zoneId ?? resolveMageWarsSpellTargetZoneId(state.core, command.payload);
    if (!targetZoneId) return invalid('invalidSpellTarget');
    if (!isMageWarsTargetInSpellRange(state.core, rangePlayer, costResolution.spell, targetZoneId)) {
        return invalid('targetOutOfRange');
    }
    const caster = command.payload.casterObjectId ? state.core.objects[command.payload.casterObjectId] : undefined;
    if (!(caster && isMageWarsFlyingArenaObject(caster, state.core))
        && !(attackTargetObject && isMageWarsFlyingArenaObject(attackTargetObject, state.core))
        && attackSightBlocked(state.core, rangePlayer.mageZoneId, attackTargetObject?.id ?? '',
            doesMageWarsWallBlockLineOfSight(state.core, rangePlayer.mageZoneId, targetZoneId))) {
        return invalid('lineOfSightBlockedByWall');
    }
    const immunityError = validateTargetedAttackSpellDamageTypeImmunity(
        state,
        costResolution.spell,
        command.payload,
    );
    if (immunityError) return invalid(immunityError);
    if (family === 'jet-stream' && attackTargetObject?.kind !== 'conjuration') {
        if (!command.payload.pushToZoneId) return invalid('missingPushTargetZone');
        if (!areAdjacentZones(state.core, targetZoneId, command.payload.pushToZoneId)) {
            return invalid('pushTargetNotAdjacent');
        }
    }
    return { valid: true };
}

function validateMageWarsZoneTargetSpellCast(ctx: MageWarsSpellCastValidationContext): ValidationResult {
    const { state, command, costResolution, rangePlayer } = ctx;

    if (!command.payload.targetZoneId) return invalid('missingTargetZone');
    if (
        command.payload.targetPlayerId
        || command.payload.targetObjectId
        || command.payload.targetWallEdgeId
        || command.payload.pushToZoneId
        || command.payload.chainLightningTargets
        || command.payload.newTargetPlayerId
        || command.payload.newTargetObjectId
        || command.payload.newTargetZoneId
        || command.payload.boundSpellCardId !== undefined
    ) {
        return invalid('invalidTargetMode');
    }
    if (!isMageWarsTargetInSpellRange(state.core, rangePlayer, costResolution.spell, command.payload.targetZoneId)) {
        return invalid('targetOutOfRange');
    }
    return { valid: true };
}


function validateMageWarsManaDrainSpellCast(ctx: MageWarsSpellCastValidationContext): ValidationResult {
    const { state, player, command, costResolution, rangePlayer } = ctx;
    if (
        command.payload.targetObjectId
        || command.payload.targetZoneId
        || command.payload.pushToZoneId
        || command.payload.chainLightningTargets
        || command.payload.newTargetPlayerId
        || command.payload.newTargetObjectId
        || command.payload.newTargetZoneId
    ) {
        return invalid('invalidTargetMode');
    }
    if (!command.payload.targetPlayerId) return invalid('missingTarget');
    if (command.payload.targetPlayerId === player.id) return invalid('cannotTargetSelf');
    const targetPlayer = state.core.players[command.payload.targetPlayerId];
    if (!targetPlayer) return invalid('invalidTargetPlayer');
    if (!isMageWarsTargetInSpellRange(state.core, rangePlayer, costResolution.spell, targetPlayer.mageZoneId)) {
        return invalid('targetOutOfRange');
    }
    if (command.payload.manaCost !== costResolution.manaCost) return invalid('manaCostMismatch');
    if (player.mana < costResolution.manaCost) return invalid('insufficientMana');
    return { valid: true };
}

function validateMageWarsTanglevineSpellCast(ctx: MageWarsSpellCastValidationContext): ValidationResult {
    const { state, command, costResolution, rangePlayer } = ctx;

    if ((command.payload.targetPlayerId && command.payload.targetObjectId) || command.payload.targetZoneId) return invalid('invalidTargetMode');
    if (!command.payload.targetObjectId && !command.payload.targetPlayerId) return invalid('missingTarget');
    const targetObject = command.payload.targetPlayerId ? state.core.players[command.payload.targetPlayerId]
        : getArenaObject(state.core, command.payload.targetObjectId!);
    if (!targetObject || ('kind' in targetObject && !isMageWarsTanglevineTarget(targetObject, state.core))) return invalid('invalidTargetObject');
    if (hasSameNamedConjurationAttachedToTarget(state.core, costResolution.spell, targetObject.id)) {
        return invalid('conjurationAlreadyAttached');
    }
    const targetZoneId = resolveMageWarsSpellTargetZoneId(state.core, command.payload);
    if (!targetZoneId) return invalid('invalidSpellTarget');
    if (!isMageWarsTargetInSpellRange(state.core, rangePlayer, costResolution.spell, targetZoneId)) {
        return invalid('targetOutOfRange');
    }
    return { valid: true };
}


function validateMageWarsCombatTraitCast(ctx: MageWarsSpellCastValidationContext): ValidationResult {
    const { state, command, costResolution, rangePlayer } = ctx;
    const { targetPlayerId, targetObjectId, targetZoneId, pushToZoneId, boundSpellCardId } = command.payload;
    if ((targetObjectId && targetPlayerId) || targetZoneId || pushToZoneId || boundSpellCardId !== undefined) return invalid('invalidTargetMode');
    if (!targetPlayerId && !targetObjectId) return invalid('missingTarget');
    const target = targetPlayerId ? state.core.players[targetPlayerId] : state.core.objects[targetObjectId!];
    if (!target || ('kind' in target && target.kind !== 'creature')) return invalid('invalidTargetObject');
    const { spell } = costResolution;
    const id = spell.spellCardId;
    if ('kind' in target && id !== 3424 && !(id === 3404 ? isMageWarsLivingArenaObject(target)
        : isMageWarsCorporealCreatureArenaObject(target))) return invalid('invalidTargetObject');
    if (id === 3424 && (target.restrainedByObjectId || ('kind' in target && isMageWarsStableArenaObject(target))
        || resolveMageWarsAttachedVisibleEnchantmentTraitSources(state.core, target, 'restrained').length)) return invalid('targetStable');
    if (id === 3416 && target.temporaryTraits?.battleFuryRoundNumber === state.core.turnNumber) return invalid('spellAlreadyUsedThisRound');
    const zone = 'kind' in target ? target.zoneId : target.mageZoneId;
    return isMageWarsTargetInSpellRange(state.core, rangePlayer, spell, zone) ? { valid: true } : invalid('targetOutOfRange');
}

const MAGE_WARS_SPELL_CAST_FAMILY_VALIDATORS: Record<MageWarsSpellCastChoiceFamily, MageWarsSpellCastFamilyValidator> = {
    'battle-fury': validateMageWarsCombatTraitCast,
    banish: validateMageWarsBanishSpellCast,
    'bloodstrike': validateMageWarsCombatTraitCast,
    'call-of-the-wild': validateMageWarsCallOfTheWildSpellCast,
    'charge-on': validateMageWarsCombatTraitCast,
    'chain-lightning': (ctx) => validateMageWarsAttackSpellCast(ctx, 'chain-lightning'),
    'direct-attack': (ctx) => validateMageWarsAttackSpellCast(ctx, 'direct-attack'),
    'dissolve': validateMageWarsDissolveSpellCast,
    'dispel': validateMageWarsDispelSpellCast,
    'elemental-staff-binding': validateMageWarsSelfEquipmentSpellCast,
    'explode': validateMageWarsExplodeSpellCast,
    'force-push': validateMageWarsForcePushSpellCast,
    'temporary-trait': validateMageWarsCombatTraitCast,
    'mana-drain': validateMageWarsManaDrainSpellCast,
    'hidden-enchantment': validateMageWarsHiddenEnchantmentSpellCast,
    'hidden-response-enchantment': validateMageWarsHiddenResponseEnchantmentSpellCast,
    'jet-stream': (ctx) => validateMageWarsAttackSpellCast(ctx, 'jet-stream'),
    'knockdown': validateMageWarsCombatTraitCast,
    'life-drain': (ctx) => validateMageWarsHealingSpellCast(ctx, { cannotTargetSelf: true }),
    'mana-siphon': validateMageWarsManaSiphonSpellCast,
    'self-equipment': validateMageWarsSelfEquipmentSpellCast,
    'single-healing': (ctx) => validateMageWarsHealingSpellCast(ctx, { cannotTargetSelf: false }),
    'status-healing': validateMageWarsStatusHealingSpellCast,
    'toxin-purification': validateMageWarsToxinPurificationSpellCast,
    'sleep': validateMageWarsSleepSpellCast,
    'steal-enchantment': validateMageWarsStealEnchantmentSpellCast,
    'move-enchantment': validateMageWarsMoveEnchantmentSpellCast,
    'summon-creature': validateMageWarsZoneTargetSpellCast,
    'tanglevine': validateMageWarsTanglevineSpellCast,
    'teleport': validateMageWarsTeleportSpellCast,
    'zone-attack': validateMageWarsZoneTargetSpellCast,
    'zone-healing': validateMageWarsZoneTargetSpellCast,
    'visible-area-conjuration': validateMageWarsZoneTargetSpellCast,
    'visible-area-enchantment': validateMageWarsVisibleAreaEnchantmentSpellCast,
    'visible-object-enchantment': validateMageWarsVisibleObjectEnchantmentSpellCast,
    'wall': validateMageWarsWallSpellCast,
    'rouse-the-beast': validateMageWarsRouseTheBeastSpellCast,
    resurrection: validateMageWarsResurrectionSpellCast,
};

// FAQ 第 6 页。只把现在实际能宣告、能支付的近战列为强制行动，守卫和飞行照常拦截。
export function compulsoryMeleeTargets(state: MatchState<MageWarsCore>, actor: MageWarsArenaObjectState | MageWarsPlayerState) {
    const {core} = state;
    const creature = 'kind' in actor ? actor : undefined;
    const playerId = creature?.ownerId ?? actor.id;
    const zone = creature?.zoneId ?? core.players[playerId].mageZoneId;
    const hungry = creature && bloodthirstValue(core,creature) > 0;
    const forced = new Set<string>();
    if (!hungry && !actor.tauntedBy) return forced;
    const profiles = creature ? getMageWarsObjectAttackProfiles(creature).filter(p => p.rangeKind === 'melee') : [];
    const cost = creature ? resolveMageWarsObjectMentalCalmSources(core, creature).reduce((n,s) => n+s.value,0) : 0;
    for (const target of [...Object.values(core.players), ...Object.values(core.objects)]) {
        const object = 'kind' in target ? target : undefined;
        if ((object?.zoneId ?? core.players[target.id]?.mageZoneId) !== zone || target.id === actor.id) continue;
        const wounded = hungry && target.damage > 0 && (object?.ownerId ?? target.id) !== playerId
            && (!object || isMageWarsLivingArenaObject(object));
        if (!wounded && target.id !== actor.tauntedBy) continue;
        const dest = object ? {targetObjectId:target.id} : {targetPlayerId:target.id};
        if (!creature) {
            if (validateAction(state,{type:MAGE_WARS_COMMANDS.DECLARE_ATTACK,playerId,payload:dest}).valid) forced.add(target.id);
            continue;
        }
        if (profiles.some(p => cost + resolveMageWarsObjectMeleeAttackManaTaxSources(core,creature,
            object ? undefined : target.id,p).reduce((n,s) => n+s.value,0) <= core.players[playerId].mana
            && validateAction(state,{type:MAGE_WARS_COMMANDS.DECLARE_OBJECT_ATTACK,playerId,
                payload:{attackerObjectId:creature.id,attackProfileId:p.id,...dest}}).valid)) forced.add(target.id);
    }
    return forced;
}

export function validateCommand(state: MatchState<MageWarsCore>, command: MageWarsCommand): ValidationResult {
    const result = validateAction(state,command);
    if (!result.valid || state.sys.phase !== 'creatureAction') return result;
    const player = state.core.players[command.playerId];
    let actor: MageWarsArenaObjectState | MageWarsPlayerState | undefined;
    let target: string | undefined;
    switch (command.type) {
        case MAGE_WARS_COMMANDS.DECLARE_OBJECT_ATTACK:
            actor = state.core.objects[command.payload.attackerObjectId];
            if (getMageWarsObjectAttackProfile(actor,command.payload.attackProfileId)?.rangeKind === 'melee') {
                target = command.payload.targetObjectId ?? command.payload.targetPlayerId;
            }
            break;
        case MAGE_WARS_COMMANDS.DECLARE_EQUIPMENT_ATTACK:
            actor = player;
            if (getMageWarsObjectAttackProfile(state.core.objects[command.payload.equipmentObjectId],command.payload.attackProfileId)?.rangeKind === 'melee') {
                target = command.payload.targetObjectId ?? command.payload.targetPlayerId;
            }
            break;
        case MAGE_WARS_COMMANDS.DECLARE_ATTACK:
            actor = player;
            target = command.payload.targetObjectId ?? command.payload.targetPlayerId;
            break;
        case MAGE_WARS_COMMANDS.GUARD:
        case MAGE_WARS_COMMANDS.MOVE_ARENA_OBJECT:
        case MAGE_WARS_COMMANDS.CREATURE_NO_ACTION:
            actor = command.payload.objectId ? state.core.objects[command.payload.objectId] : player;
            break;
        case MAGE_WARS_COMMANDS.MOVE_MAGE:
            actor = player;
            break;
        case MAGE_WARS_COMMANDS.CAST_SPELL: {
            if (command.payload.casterObjectId) actor = state.core.objects[command.payload.casterObjectId];
            else if (player.tauntedBy) {
                const spell = getMageWarsSpellCardFromConfig(command.payload.spellCardId)!;
                const speed = resolveMageWarsCastSpeed(state.core,{kind:'mage',playerId:player.id},spell,'creatureAction',command.payload.useQuickSummon);
                if (resolveMageWarsMageSpellCastMode('creatureAction',speed,{stunned:hasMageWarsStunStatus(player),
                    quickcastReady:!command.payload.useMageAction && player.quickcastReady && !hasTemporaryQuickActionAfterMove(player)}) === 'action') actor = player;
            }
            break;
        }
    }
    if (!actor) return result;
    const forced = compulsoryMeleeTargets(state,actor);
    return forced.size && (!target || !forced.has(target)) ? invalid(actor.tauntedBy ? 'tauntRequired' : 'bloodthirstRequired') : result;
}

export function canFollowUpAttack(state: MatchState<MageWarsCore>, command: MageWarsCommand) {
    return validateAction(state, command, true).valid;
}

export function sweepTargets(state: MatchState<MageWarsCore>, sweep: import('./events').SweepContinuation) {
    const {core} = state;
    const attacker = core.objects[sweep.attackerObjectId];
    if (!attacker || attacker.damage >= resolveMageWarsObjectEffectiveLife(core,attacker)) return [];
    const candidates = [
        ...Object.values(core.players).map(p=>({id:p.id,name:p.mageId,ref:{targetPlayerId:p.id}})),
        ...combatObjects(core,attacker.zoneId).map(o=>({id:o.id,name:o.name,ref:{targetObjectId:o.id}})),
    ];
    return candidates.filter(t=>t.id !== sweep.firstTargetId && validateAction(state,{
        type:MAGE_WARS_COMMANDS.DECLARE_OBJECT_ATTACK,playerId:attacker.ownerId,
        payload:{attackerObjectId:attacker.id,attackProfileId:sweep.attackProfileId,...t.ref},
    },true).valid);
}

function validateAction(
    state: MatchState<MageWarsCore>,
    command: MageWarsCommand,
    followUp = false,
): ValidationResult {
    const phase = state.sys.phase as MageWarsPhase;
    if (Object.values(INTERACTION_COMMANDS).includes(command.type as typeof INTERACTION_COMMANDS[keyof typeof INTERACTION_COMMANDS])) {
        return { valid: true };
    }
    if (command.type === MAGE_WARS_COMMANDS.ROLL_ARENA_OBJECT_DEFENSE) {
        return validateArenaObjectDefense(state, command, phase);
    }

    const actor = validateActor(state, command);
    if (actor.result) return actor.result;
    const player = actor.player;

    switch (command.type) {
        case MAGE_WARS_COMMANDS.REVEAL_ENCHANTMENT: {
            if (!['reset', 'channel', 'upkeep', 'planning', 'deployment', 'initiativeQuickcast', 'creatureAction', 'finalQuickcast'].includes(phase)) return invalid('wrongPhase');
            if (state.sys.interaction?.current) return invalid('interactionPending');
            const object = getArenaObject(state.core, command.payload.objectId);
            if (!object || object.kind !== 'enchantment' || object.revealed === true) return invalid('invalidTargetObject');
            if (object.ownerId !== player.id) return invalid('notYourObject');
            if (isMageWarsMandatoryTriggerOnlyEnchantmentCardId(object.sourceSpellCardId)) return invalid('invalidTargetObject');
            if (conflictsWithBarrier(state.core, object.anchoredToPlayerId ?? object.anchoredToObjectId, object.sourceSpellCardId)) {
                return invalid('damageBarrierOccupied');
            }
            const cost = resolveMageWarsEnchantmentRevealManaCost(state.core, object);
            if (cost === undefined) return invalid('missingEnchantmentManaCost');
            if (player.mana < cost) return invalid('insufficientMana');
            return { valid: true };
        }
        case MAGE_WARS_COMMANDS.PLAN_SPELLS: {
            const spellCardIds = command.payload.spellCardIds;
            if (phase !== 'planning') return invalid('wrongPhase');
            if (spellCardIds.length > MAGE_WARS_MAX_PREPARED_SPELLS) return invalid('tooManyPreparedSpells');
            if (!spellCardIds.every((spellCardId) => hasSpellbookCard(player, spellCardId))) {
                return invalid('spellNotInPresetSpellbook');
            }
            if (exceedsSpellbookCopyCount(state.core, player.id, spellCardIds)) return invalid('tooManyPreparedSpellCopies');
            return { valid: true };
        }

        case MAGE_WARS_COMMANDS.CANCEL_OBJECT_SPELL: {
            if (phase !== 'planning') return invalid('wrongPhase');
            const object = getArenaObject(state.core, command.payload.objectId);
            if (!object) return invalid('invalidSourceObject');
            if (object.ownerId !== player.id) return invalid('notYourObject');
            if (object.preparedSpellCardId === undefined) return invalid('objectSpellNotPrepared');
            return { valid: true };
        }

        case MAGE_WARS_COMMANDS.PLAN_OBJECT_SPELL: {
            if (phase !== 'planning') return invalid('wrongPhase');
            const object = getArenaObject(state.core, command.payload.objectId);
            if (!object) return invalid('invalidSourceObject');
            if (isMageWarsBanishedArenaObject(object)) return invalid('objectBanished');
            if (object.ownerId !== player.id) return invalid('notYourObject');
            if (!isMageWarsSpellcastingObject(object) || !isMageWarsConfiguredSpellcastingSource(object.spellcastingSource)) {
                return invalid('objectCannotCastSpells');
            }
            if (!hasSpellbookCard(player, command.payload.spellCardId)) return invalid('spellNotInPresetSpellbook');
            if (object.preparedSpellCardId !== command.payload.spellCardId
                && getMageWarsAvailableSpellbookCopyCount(state.core, player.id, command.payload.spellCardId) === 0) {
                return invalid('tooManyPreparedSpellCopies');
            }
            const spell = getMageWarsSpellCardFromConfig(command.payload.spellCardId);
            return validateSourceSpell(object, spell);
        }

        case MAGE_WARS_COMMANDS.CAST_SPELL: {
            if (!CAST_PHASES.includes(phase)) return invalid('wrongPhase');
            const innate = command.payload.spellCardId === ARCANE_ZAP;
            if (innate && (!canUseArcaneZap(state.core,player.id) || command.payload.casterObjectId
                || command.payload.boundSourceObjectId !== undefined)) return invalid('arcaneZapUnavailable');
            if (command.payload.useMageAction && (phase !== 'creatureAction' || command.payload.casterObjectId)) return invalid('wrongPhase');
            const casterObject = command.payload.casterObjectId
                ? getArenaObject(state.core, command.payload.casterObjectId)
                : undefined;
            if (command.payload.casterObjectId && !casterObject) return invalid('invalidSourceObject');
            if (casterObject && command.payload.boundSourceObjectId !== undefined) return invalid('invalidSourceObject');
            if (casterObject) {
                if (isMageWarsBanishedArenaObject(casterObject)) return invalid('objectBanished');
                if (casterObject.ownerId !== player.id) return invalid('notYourObject');
                if (!isMageWarsSpellcastingObject(casterObject) || !isMageWarsConfiguredSpellcastingSource(casterObject.spellcastingSource)) {
                    return invalid('objectCannotCastSpells');
                }
                if (casterObject.spellcastingSource?.phase !== phase) return invalid('wrongPhase');
                if (casterObject.preparedSpellCardId !== command.payload.spellCardId) return invalid('objectSpellNotPrepared');
                if (getMageWarsSpellcastingSourceKind(casterObject.spellcastingSource) === 'familiar') {
                    if (!casterObject.actionReady) return invalid('objectActionSpent');
                    if (hasMageWarsSleepStatus(casterObject)) return invalid('objectSleeping');
                    if (hasMageWarsStunStatus(casterObject)) return invalid('objectStunned');
                }
            } else {
                if (command.payload.targetWallEdgeId) {
                    const spell = getMageWarsSpellCardFromConfig(command.payload.spellCardId);
                    if (spell && isMageWarsWallSpell(spell) && getMageWarsWallForEdge(state.core, command.payload.targetWallEdgeId)) {
                        return invalid('wallEdgeOccupied');
                    }
                }
                const { spellCardId, boundSourceObjectId } = command.payload;
                if (!innate && (boundSourceObjectId !== undefined || !isSpellPrepared(player, spellCardId))) {
                    const source = resolveMageWarsBoundSpellSource(state.core, player.id, spellCardId, boundSourceObjectId);
                    if (!source) return invalid(boundSourceObjectId !== undefined ? 'invalidSourceObject' : 'spellNotPrepared');
                    if (source.boundSpellLastCastRound === state.core.turnNumber) return invalid('boundSpellAlreadyCast');
                }
            }
            if (!innate && !hasSpellbookCard(player, command.payload.spellCardId)) return invalid('spellNotInPresetSpellbook');
            if (!Number.isInteger(command.payload.manaCost) || command.payload.manaCost < 0) {
                return invalid('invalidManaCost');
            }
            const costResolution = resolveMageWarsSpellCost(
                command.payload.spellCardId,
                command.payload.manaCost,
                {
                    core: state.core,
                    playerId: command.playerId,
                    allowEquipmentReduction: casterObject === undefined,
                    timing: 'cast',
                },
            );
            if (!costResolution) return invalid('unknownSpellCard');
            if (getMageWarsSpellbookCardCost(player.mageId, command.payload.spellCardId)?.restrictionReason) {
                return invalid('invalidMageRestriction');
            }
            if (costResolution.spell.spellType === '结界' && hasMageWarsKnownEnchantment(
                state.core, costResolution.spell.name, command.payload, player.id,
            )) return invalid('duplicateEnchantment');
            const spellCastChoiceFamily = resolveMageWarsSpellCastChoiceFamily(costResolution.spell);
            if (!spellCastChoiceFamily) return invalid('spellRequiresCodeSupport');
            if (command.payload.extensionWallEdgeId && spellCastChoiceFamily !== 'wall') return invalid('invalidTargetMode');
            const expectedManaCost = costResolution.manaCost + (command.payload.extensionWallEdgeId
                ? (costResolution.spell.manaCost ?? 0) + (costResolution.spell.level ?? 0)
                : 0);
            const rangePlayer = casterObject
                ? { ...player, mageZoneId: casterObject.zoneId }
                : player;
            if (casterObject) {
                const source = casterObject.spellcastingSource!;
                const allowed = validateSourceSpell(casterObject, costResolution.spell);
                if (!allowed.valid) return allowed;
                const objectMana = casterObject.mana ?? 0;
                if (source.minimumMana !== undefined && objectMana < source.minimumMana) {
                    return invalid('insufficientSourceMana');
                }
                if (objectMana + player.mana < costResolution.manaCost) return invalid('insufficientMana');
            }
            if (
                costResolution.fixedCost
                && spellCastChoiceFamily !== 'status-healing'
                && spellCastChoiceFamily !== 'force-push'
                && command.payload.manaCost !== expectedManaCost
            ) {
                return invalid('manaCostMismatch');
            }
            const manaValidatedByTargetFamily = MAGE_WARS_TARGET_DEPENDENT_MANA_FAMILIES.has(spellCastChoiceFamily);
            if (!manaValidatedByTargetFamily && !casterObject && player.mana < expectedManaCost) {
                return invalid('insufficientMana');
            }
            const spellAtCast = casterObject ? costResolution.spell
                : resolveMageWarsCastSpeed(state.core, { kind: 'mage', playerId: player.id }, costResolution.spell, phase, command.payload.useQuickSummon);
            if (command.payload.useQuickSummon && spellAtCast === costResolution.spell) return invalid('spellNotQuick');
            const stunnedMage = !casterObject && hasMageWarsStunStatus(player);
            if (stunnedMage) {
                if (isMageWarsAttackSpell(costResolution.spell)) {
                    return invalid('playerStunnedCannotCastAttackSpell');
                }
                if (isMageWarsStandardSpell(spellAtCast) || !isMageWarsQuickSpell(spellAtCast)) {
                    return invalid('playerStunnedCannotCastStandardSpell');
                }
            }
            if (!casterObject) {
                const mageCastMode = resolveMageWarsMageSpellCastMode(phase, spellAtCast, {
                    stunned: stunnedMage, quickcastReady: !command.payload.useMageAction && player.quickcastReady && !hasTemporaryQuickActionAfterMove(player),
                });
                if (!mageCastMode) {
                    return invalid(QUICKCAST_PHASES.includes(phase) && !isMageWarsQuickSpell(spellAtCast)
                        ? 'spellNotQuick'
                        : 'wrongPhase');
                }
                if (mageCastMode === 'quickcast' && !player.quickcastReady) return invalid('quickcastSpent');
                if (mageCastMode === 'action' && !player.actionReady
                    && !(hasTemporaryQuickActionAfterMove(player) && isMageWarsQuickSpell(spellAtCast))) return invalid('actionSpent');
                if (mageCastMode === 'action' && player.temporaryTraits?.movedThisAction && !isMageWarsQuickSpell(spellAtCast)) return invalid('actionSpent');
            }
            if (
                (isMageWarsCreatureSpell(costResolution.spell) || isMageWarsConjurationSpell(costResolution.spell))
                && isMageWarsLegendarySpellObjectInPlay(state.core, costResolution.spell)
            ) {
                return invalid('legendaryObjectAlreadyInPlay');
            }
            if (command.payload.targetZoneId && !getArenaZone(state.core, command.payload.targetZoneId)) {
                return invalid('invalidTargetZone');
            }
            if (command.payload.pushToZoneId) {
                if (!getArenaZone(state.core, command.payload.pushToZoneId)) {
                    return invalid('invalidPushTargetZone');
                }
                if (!MAGE_WARS_PUSH_ZONE_TARGET_FAMILIES.has(spellCastChoiceFamily)) {
                    return invalid('invalidTargetMode');
                }
            }
            if (
                command.payload.chainLightningTargets !== undefined
            ) {
                return invalid('invalidTargetMode');
            }
            const hasStealEnchantmentNewTarget = command.payload.newTargetPlayerId !== undefined
                || command.payload.newTargetObjectId !== undefined
                || command.payload.newTargetZoneId !== undefined;
            if (
                hasStealEnchantmentNewTarget
                && spellCastChoiceFamily !== 'steal-enchantment'
                && spellCastChoiceFamily !== 'move-enchantment'
            ) {
                return invalid('invalidTargetMode');
            }
            if (
                command.payload.selectedEnchantmentObjectIds !== undefined
                && spellCastChoiceFamily !== 'toxin-purification'
            ) {
                return invalid('invalidTargetMode');
            }
            if (
                command.payload.targetSpellCardId !== undefined
                && spellCastChoiceFamily !== 'resurrection'
            ) {
                return invalid('invalidTargetMode');
            }
            if (command.payload.targetPlayerId && !state.core.players[command.payload.targetPlayerId]) {
                return invalid('invalidTargetPlayer');
            }
            if (command.payload.targetObjectId && !getArenaObject(state.core, command.payload.targetObjectId)
                && !(costResolution.spell.spellType === '攻击' && findWall(state.core, command.payload.targetObjectId))) {
                return invalid('invalidTargetObject');
            }
            if (command.payload.targetObjectId && state.core.objects[command.payload.targetObjectId]?.banished) {
                return invalid('targetObjectBanished');
            }
            if (command.payload.newTargetPlayerId && !state.core.players[command.payload.newTargetPlayerId]) {
                return invalid('invalidTargetPlayer');
            }
            if (command.payload.newTargetObjectId && !getArenaObject(state.core, command.payload.newTargetObjectId)) {
                return invalid('invalidTargetObject');
            }
            if (command.payload.newTargetZoneId && !getArenaZone(state.core, command.payload.newTargetZoneId)) {
                return invalid('invalidTargetZone');
            }
            if (command.payload.targetWallEdgeId !== undefined && spellCastChoiceFamily !== 'wall') {
                return invalid('invalidTargetMode');
            }
            if (command.payload.targetZoneId && isMageWarsZoneExclusive(costResolution.spell)
                && Object.values(state.core.objects).some(object => {
                    if (object.kind !== 'conjuration' || object.zoneId !== command.payload.targetZoneId) return false;
                    const existing = getMageWarsSpellCardFromConfig(object.sourceSpellCardId);
                    return existing !== undefined && isMageWarsZoneExclusive(existing);
                })) return invalid('zoneExclusiveOccupied');
            const validated = MAGE_WARS_SPELL_CAST_FAMILY_VALIDATORS[spellCastChoiceFamily]({
                state,
                player,
                command,
                casterObject,
                costResolution,
                rangePlayer,
            });
            if (!validated.valid || spellCastChoiceFamily === 'wall' || isMageWarsAttackSpell(costResolution.spell) && !isMageWarsAreaTargetSpell(costResolution.spell)
                || (casterObject && isMageWarsFlyingArenaObject(casterObject,state.core))) return validated;
            const from = rangePlayer.mageZoneId;
            const {targetObjectId,targetPlayerId,targetZoneId,newTargetObjectId,newTargetPlayerId,newTargetZoneId} = command.payload;
            for (const id of [targetObjectId,newTargetObjectId]) {
                if (!id) continue;
                const object = state.core.objects[id];
                if (!object) continue;
                const host = object.anchoredToObjectId ? state.core.objects[object.anchoredToObjectId] : object;
                if (host && isMageWarsFlyingArenaObject(host,state.core)) continue;
                if (doesMageWarsWallBlockLineOfSight(state.core,from,object.zoneId)) return invalid('lineOfSightBlockedByWall');
            }
            for (const zone of [targetPlayerId && state.core.players[targetPlayerId]?.mageZoneId,
                newTargetPlayerId && state.core.players[newTargetPlayerId]?.mageZoneId,targetZoneId,newTargetZoneId]) {
                if (zone && doesMageWarsWallBlockLineOfSight(state.core,from,zone)) return invalid('lineOfSightBlockedByWall');
            }
            return validated;
        }

        case MAGE_WARS_COMMANDS.USE_MAGE_ABILITY:
            return validateMageWarsMageAbilityStatusRemoval(state, player, command, phase);

        case MAGE_WARS_COMMANDS.USE_ARENA_OBJECT_ABILITY:
            return validateArenaObjectAbility(state, player, command, phase);

        case MAGE_WARS_COMMANDS.MOVE_MAGE: {
            const { toZoneId } = command.payload;
            if (phase !== 'creatureAction') return invalid('wrongPhase');
            if (!player.actionReady && !hasTemporaryQuickActionAfterMove(player)) return invalid('actionSpent');
            if (hasMageWarsStunStatus(player)) return invalid('playerStunned');
            if (isMageWarsArenaObjectRestrained(player)
                || resolveMageWarsAttachedVisibleEnchantmentTraitSources(state.core, player, 'restrained').length > 0) return invalid('objectCrippled');
            if (!isArenaZoneId(toZoneId) || !getArenaZone(state.core, toZoneId)) return invalid('invalidZone');
            if (!areAdjacentZones(state.core, player.mageZoneId, toZoneId)) return invalid('zoneNotAdjacent');
            if (hasTemporaryHinderedThisAction(player) || isMageWarsObjectMovementLimitReached(state.core, player)) return invalid('movementActionLimitReached');
            if (requiresMageWarsStandardWallPassage(state.core, player, toZoneId) && player.temporaryTraits?.movedThisAction) return invalid('wallRequiresStandardAction');
            return { valid: true };
        }

        case MAGE_WARS_COMMANDS.MOVE_ARENA_OBJECT: {
            const { objectId, toZoneId } = command.payload;
            const object = getArenaObject(state.core, objectId);
            if (phase !== 'creatureAction') return invalid('wrongPhase');
            if (!object) return invalid('invalidSourceObject');
            if (object.ownerId !== player.id) return invalid('notYourObject');
            if (object.kind !== 'creature') return invalid('objectCannotAct');
            if (isMageWarsBanishedArenaObject(object)) return invalid('objectBanished');
            if (!object.actionReady && !hasTemporaryQuickActionAfterMove(object)) return invalid('objectActionSpent');
            if (hasTemporaryHinderedThisAction(object)) return invalid('movementActionLimitReached');
            if (hasMageWarsSleepStatus(object)) return invalid('objectSleeping');
            if (hasMageWarsStunStatus(object)) return invalid('objectStunned');
            if (isMageWarsArenaObjectRestrained(object)) return invalid('objectCrippled');
            if (isMageWarsObjectMovementLimitReached(state.core, object)) {
                return invalid('movementActionLimitReached');
            }
            if (!isArenaZoneId(toZoneId) || !getArenaZone(state.core, toZoneId)) return invalid('invalidZone');
            if (!areAdjacentZones(state.core, object.zoneId, toZoneId)) return invalid('zoneNotAdjacent');
            if (!hasTemporaryTeleportMovement(object)
                && requiresMageWarsStandardWallPassage(state.core, object, toZoneId)
                && !object.actionReady) return invalid('wallRequiresStandardAction');
            return { valid: true };
        }

        case MAGE_WARS_COMMANDS.CREATURE_NO_ACTION: {
            if (phase !== 'creatureAction') return invalid('wrongPhase');
            if (state.core.activeCreatureAction) return invalid('creatureActionAlreadyStarted');
            if (!command.payload.objectId) return player.actionReady ? { valid: true } : invalid('actionSpent');
            const object = getArenaObject(state.core, command.payload.objectId);
            if (!object) return invalid('invalidSourceObject');
            if (object.ownerId !== player.id) return invalid('notYourObject');
            if (object.kind !== 'creature' || isMageWarsBanishedArenaObject(object)) return invalid('objectCannotAct');
            return object.actionReady ? { valid: true } : invalid('objectActionSpent');
        }

        case MAGE_WARS_COMMANDS.GUARD: {
            if (phase !== 'creatureAction') return invalid('wrongPhase');
            if (command.payload.objectId) {
                const object = getArenaObject(state.core, command.payload.objectId);
                if (!object) return invalid('invalidSourceObject');
                if (object.ownerId !== player.id) return invalid('notYourObject');
                if (object.kind !== 'creature') return invalid('objectCannotAct');
                if (isMageWarsBanishedArenaObject(object)) return invalid('objectBanished');
                if (!object.actionReady && !hasTemporaryQuickActionAfterMove(object)) return invalid('objectActionSpent');
                if (hasMageWarsSleepStatus(object)) return invalid('objectSleeping');
                if (hasMageWarsStunStatus(object)) return invalid('objectStunned');
                return { valid: true };
            }
            if (!player.actionReady && !hasTemporaryQuickActionAfterMove(player)) return invalid('actionSpent');
            if (hasMageWarsStunStatus(player)) return invalid('playerStunned');
            return { valid: true };
        }

        case MAGE_WARS_COMMANDS.DECLARE_ATTACK: {
            if (phase !== 'creatureAction') return invalid('wrongPhase');
            if (!followUp && !player.actionReady && !hasTemporaryQuickActionAfterMove(player)) return invalid('actionSpent');
            if (hasMageWarsStunStatus(player)) return invalid('playerStunned');
            const { targetPlayerId, targetObjectId } = command.payload;
            if (targetPlayerId !== undefined && targetObjectId !== undefined) return invalid('invalidTargetMode');
            if (targetObjectId !== undefined) {
                const target = attackTarget(state.core, targetObjectId, player.mageZoneId);
                if (!target || (target.kind !== 'creature' && target.kind !== 'conjuration')) return invalid('invalidTargetObject');
                if (isMageWarsBanishedArenaObject(target)) return invalid('targetObjectBanished');
                if (target.damage >= resolveMageWarsObjectEffectiveLife(state.core, target)) return invalid('targetAlreadyDefeated');
                if (target.zoneId !== player.mageZoneId) return invalid('targetNotInSameZone');
                if (isMageWarsFlyingArenaObject(target, state.core)) return invalid('meleeCannotAttackFlying');
                if (isMageWarsGuardInterceptionRequired(state.core, player, 'melee', target)) return invalid('guardInterceptionRequired');
                return { valid: true };
            }
            const defender = state.core.players[targetPlayerId];
            if (!defender) return invalid('invalidTargetPlayer');
            if (defender.defeated || defender.damage >= resolveMageWarsObjectEffectiveLife(state.core, defender)) return invalid('targetAlreadyDefeated');
            if (defender.mageZoneId !== player.mageZoneId) return invalid('targetNotInSameZone');
            if (isMageWarsFearHelmetAttackBlocked(state.core, defender.id, player.id)) return invalid('fearHelmetBlocksAttacker');
            if (isMageWarsGuardInterceptionRequired(state.core, player, 'melee', defender)) return invalid('guardInterceptionRequired');
            return { valid: true };
        }

        case MAGE_WARS_COMMANDS.DECLARE_OBJECT_ATTACK: {
            const {
                attackerObjectId,
                attackProfileId,
                targetObjectId,
                targetPlayerId,
            } = command.payload;
            const attacker = getArenaObject(state.core, attackerObjectId);
            if (phase !== 'creatureAction') return invalid('wrongPhase');
            if (!attacker) return invalid('invalidSourceObject');
            if (attacker.ownerId !== player.id) return invalid('notYourObject');
            if (attacker.kind !== 'creature') return invalid('objectCannotAct');
            if (isMageWarsBanishedArenaObject(attacker)) return invalid('objectBanished');
            if (hasMageWarsSleepStatus(attacker)) return invalid('objectSleeping');
            if (hasMageWarsStunStatus(attacker)) return invalid('objectStunned');
            const attackProfile = getMageWarsObjectAttackProfile(attacker, attackProfileId);
            if (!attackProfile) {
                return invalid('invalidAttackProfile');
            }
            if (!followUp && (!attacker.actionReady || attacker.temporaryTraits?.movedThisAction) && !canMageWarsObjectUsePostMoveQuickAction(attacker, attackProfile) && !(attacker.actionReady && attackProfile.actionKind === 'quick')) {
                return invalid('objectActionSpent');
            }
            if (!targetPlayerId && !targetObjectId) return invalid('missingTarget');
            if (targetPlayerId && targetObjectId) return invalid('invalidTargetMode');
            if (targetPlayerId) {
                const defender = state.core.players[targetPlayerId];
                if (!defender) return invalid('invalidTargetPlayer');
                if (defender.defeated || defender.damage >= resolveMageWarsObjectEffectiveLife(state.core, defender)) return invalid('targetAlreadyDefeated');
                if (!isMageWarsObjectAttackTargetInRange(state.core, attacker.zoneId, defender.mageZoneId, attackProfile)) {
                    return invalid(attackProfile.rangeKind === 'melee' ? 'targetNotInSameZone' : 'targetOutOfRange');
                }
                if (
                    attackProfile.rangeKind === 'ranged'
                    && !isMageWarsFlyingArenaObject(attacker, state.core)
                    && doesMageWarsWallBlockLineOfSight(state.core, attacker.zoneId, defender.mageZoneId)
                ) {
                    return invalid('lineOfSightBlockedByWall');
                }
                if (isMageWarsGuardInterceptionRequired(state.core, attacker, attackProfile.rangeKind, defender)) {
                    return invalid('guardInterceptionRequired');
                }
                if (attackProfile.rangeKind === 'melee' && isMageWarsFearHelmetAttackBlocked(state.core, defender.id, attacker.id)) {
                    return invalid('fearHelmetBlocksAttacker');
                }
                return { valid: true };
            }
            const targetObject = targetObjectId ? attackTarget(state.core, targetObjectId, attacker.zoneId, attackProfile.range?.min) : undefined;
            if (!targetObject) return invalid('invalidTargetObject');
            if (isMageWarsBanishedArenaObject(targetObject)) return invalid('targetObjectBanished');
            if (!isMageWarsDirectAttackTargetObject(targetObject)) return invalid('invalidTargetObject');
            if (targetObject.damage >= resolveMageWarsObjectEffectiveLife(state.core, targetObject)) return invalid('targetAlreadyDefeated');
            if (!isMageWarsObjectAttackTargetAllowed(attacker, attackProfile, targetObject, state.core)) {
                return invalid('meleeCannotAttackFlying');
            }
            if (isMageWarsRangedObjectAttackForbiddenTarget(attackProfile, targetObject)) {
                return invalid('rangedAttackForbiddenTarget');
            }
            if (!isMageWarsObjectAttackTargetInRange(state.core, attacker.zoneId, targetObject.zoneId, attackProfile, isMageWarsFlyingArenaObject(targetObject, state.core))) {
                return invalid(attackProfile.rangeKind === 'melee' ? 'targetNotInSameZone' : 'targetOutOfRange');
            }
            if (
                attackProfile.rangeKind === 'ranged'
                && !isMageWarsFlyingArenaObject(attacker, state.core) && !isMageWarsFlyingArenaObject(targetObject, state.core)
                && attackSightBlocked(state.core, attacker.zoneId, targetObject.id, doesMageWarsWallBlockLineOfSight(state.core, attacker.zoneId, targetObject.zoneId))
            ) {
                return invalid('lineOfSightBlockedByWall');
            }
            if (isMageWarsGuardInterceptionRequired(state.core, attacker, attackProfile.rangeKind, targetObject)) {
                return invalid('guardInterceptionRequired');
            }
            return { valid: true };
        }

        case MAGE_WARS_COMMANDS.DECLARE_EQUIPMENT_ATTACK: {
            const {
                equipmentObjectId,
                attackProfileId,
                targetObjectId,
                targetPlayerId,
            } = command.payload;
            const equipment = getArenaObject(state.core, equipmentObjectId);
            if (phase !== 'creatureAction') return invalid('wrongPhase');
            if (!equipment) return invalid('invalidSourceObject');
            if (equipment.ownerId !== player.id) return invalid('notYourObject');
            if (!isMageWarsEquipmentArenaObject(equipment)) return invalid('objectCannotAct');
            if (isMageWarsBanishedArenaObject(equipment)) return invalid('objectBanished');
            if (equipment.anchoredToPlayerId !== player.id || equipment.zoneId !== player.mageZoneId) {
                return invalid('equipmentNotAttachedToMage');
            }
            if (!followUp && !player.actionReady && !hasTemporaryQuickActionAfterMove(player)) return invalid('actionSpent');
            if (hasMageWarsStunStatus(player)) return invalid('playerStunned');

            const sourceSpell = getMageWarsSpellCardFromConfig(equipment.sourceSpellCardId);
            if (!sourceSpell || !isMageWarsImplementedWeaponAttackEquipmentSpell(sourceSpell)) {
                return invalid('equipmentCannotAttack');
            }
            const attackProfile = getMageWarsObjectAttackProfile(equipment, attackProfileId);
            if (player.temporaryTraits?.movedThisAction && attackProfile?.actionKind !== 'quick') return invalid('actionSpent');
            if (!attackProfile) return invalid('invalidAttackProfile');

            if (!targetPlayerId && !targetObjectId) return invalid('missingTarget');
            if (targetPlayerId && targetObjectId) return invalid('invalidTargetMode');
            if (targetPlayerId) {
                const defender = state.core.players[targetPlayerId];
                if (!defender) return invalid('invalidTargetPlayer');
                if (defender.defeated || defender.damage >= resolveMageWarsObjectEffectiveLife(state.core, defender)) return invalid('targetAlreadyDefeated');
                if (!isMageWarsObjectAttackTargetInRange(state.core, equipment.zoneId, defender.mageZoneId, attackProfile)) {
                    return invalid(attackProfile.rangeKind === 'melee' ? 'targetNotInSameZone' : 'targetOutOfRange');
                }
                if (
                    attackProfile.rangeKind === 'ranged'
                    && doesMageWarsWallBlockLineOfSight(state.core, equipment.zoneId, defender.mageZoneId)
                ) {
                    return invalid('lineOfSightBlockedByWall');
                }
                if (isMageWarsGuardInterceptionRequired(state.core, equipment, attackProfile.rangeKind, defender)) {
                    return invalid('guardInterceptionRequired');
                }
                if (attackProfile.rangeKind === 'melee' && isMageWarsFearHelmetAttackBlocked(state.core, defender.id, equipment.id)) {
                    return invalid('fearHelmetBlocksAttacker');
                }
                return { valid: true };
            }

            const targetObject = targetObjectId ? attackTarget(state.core, targetObjectId, equipment.zoneId, attackProfile.range?.min) : undefined;
            if (!targetObject) return invalid('invalidTargetObject');
            if (isMageWarsBanishedArenaObject(targetObject)) return invalid('targetObjectBanished');
            if (!isMageWarsDirectAttackTargetObject(targetObject)) return invalid('invalidTargetObject');
            if (targetObject.damage >= resolveMageWarsObjectEffectiveLife(state.core, targetObject)) return invalid('targetAlreadyDefeated');
            if (!isMageWarsObjectAttackTargetAllowed(equipment, attackProfile, targetObject, state.core)) {
                return invalid('meleeCannotAttackFlying');
            }
            if (isMageWarsRangedObjectAttackForbiddenTarget(attackProfile, targetObject)) {
                return invalid('rangedAttackForbiddenTarget');
            }
            if (!isMageWarsObjectAttackTargetInRange(state.core, equipment.zoneId, targetObject.zoneId, attackProfile, isMageWarsFlyingArenaObject(targetObject, state.core))) {
                return invalid(attackProfile.rangeKind === 'melee' ? 'targetNotInSameZone' : 'targetOutOfRange');
            }
            if (
                attackProfile.rangeKind === 'ranged'
                && !isMageWarsFlyingArenaObject(targetObject, state.core)
                && attackSightBlocked(state.core, equipment.zoneId, targetObject.id, doesMageWarsWallBlockLineOfSight(state.core, equipment.zoneId, targetObject.zoneId))
            ) {
                return invalid('lineOfSightBlockedByWall');
            }
            if (isMageWarsGuardInterceptionRequired(state.core, equipment, attackProfile.rangeKind, targetObject)) {
                return invalid('guardInterceptionRequired');
            }
            return { valid: true };
        }

        default:
            return invalid('unsupportedCommand');
    }
}
