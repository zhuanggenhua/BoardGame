import type { PlayerId } from '../../../engine/types';
import type {
    MageWarsConfigAttackProfile,
    MageWarsConfigAttackStatusEffect,
    MageWarsConfigBeastStaffTrait,
    MageWarsConfigBloodthirstTrait,
    MageWarsConfigDamageType,
    MageWarsConfigDamageBarrierTrait,
    MageWarsConfigEquipmentUpkeepEffect,
    MageWarsConfigEquipmentSpellCostReduction,
    MageWarsConfigDefenseResolution,
    MageWarsConfigDefenseProfile,
    MageWarsConfigSpellCard,
    MageWarsConfigSpellResponseKind,
    MageWarsConfigSpellContinuousModifierStat,
    MageWarsConfigSpellGrantedTraitId,
    MageWarsConfigSpellSemantics,
    MageWarsConfigSpellMovementEffect,
    MageWarsConfigSpellUpkeepEffect,
} from '../data/configPackage';
import {
    getMageWarsCombatTraitsFromConfig,
    getMageWarsEquipmentTraitsFromConfig,
    getMageWarsSpellCardFromConfig,
    requireMageWarsStatusTokenFromConfig,
} from '../data/configPackage';
import { MAGE_IDS, MAGE_WARS_OBJECT_ABILITY_IDS, STATUS_TOKEN_IDS, type ArenaZoneId, type MageWarsWallEdgeId, type StatusTokenId } from './ids';
import type { MageWarsArenaObjectState, MageWarsCore, MageWarsPhase, MageWarsPlayerState, MageWarsWallPassageDamage } from './types';
import { getArenaZone, getMageWarsWallBetweenZones, resolveMageWarsWallEdgeZones, resolveTargetZoneForObjectOrPlayer } from './utils';
import { getStatusTokenAmount, hasStatusToken } from './statusTokens';
import {
    getTemporaryArmorModifier,
    getTemporaryChargeDiceModifier,
    getTemporaryMeleeDiceModifier,
    getTemporaryNextMeleePierceModifier,
    hasTemporaryElusive,
    hasTemporaryHinderedThisAction,
    hasTemporaryMovedThisAction,
    hasTemporaryQuickActionAfterMove,
    hasTemporarySwift,
    hasTemporarySwiftFreeMoveUsed,
    hasTemporaryVampiricNextMelee,
} from './temporaryTraits';
import { hasObjectAbilityUseInRound } from './objectAbilityUsage';

export interface MageWarsSpellCostResolution {
    spell: MageWarsConfigSpellCard;
    manaCost: number;
    fixedCost: boolean;
    costReductionSourceObjectId?: string;
    costReductionSourceAbilityId?: string;
    costReductionAmount?: number;
}

export interface MageWarsEquipmentSpellCostReductionSource {
    objectId: string;
    sourceSpellCardId: number;
    abilityId: string;
    amount: number;
}

export interface MageWarsStealEnchantmentTargetPayload {
    newTargetPlayerId?: PlayerId;
    newTargetObjectId?: string;
    newTargetZoneId?: ArenaZoneId;
}

export interface MageWarsSpellTargetPayload {
    targetPlayerId?: PlayerId;
    targetObjectId?: string;
    targetZoneId?: ArenaZoneId;
}

export interface MageWarsSpellAttackProfile {
    diceCount: number;
    pierce: number;
    damageTypes: MageWarsDamageType[];
}

export type MageWarsObjectAttackActionKind = 'quick' | 'full';
export type MageWarsObjectAttackRangeKind = 'melee' | 'ranged';
export type MageWarsDamageType = MageWarsConfigDamageType;

const MAGE_WARS_DAMAGE_TYPES: readonly MageWarsDamageType[] = [
    '火焰',
    '水流',
    '圣光',
    '闪电',
    '毒素',
    '精神',
    '风力',
    '霜冻',
];
const IMPLEMENTED_WALL_SPELL_CARD_IDS = new Set([2500, 25700]);
const WALL_PASSAGE_DAMAGE_BY_SPELL_CARD_ID: Record<number, MageWarsWallPassageDamage> = {
    2500: { amount: 5, damageTypes: ['火焰'], kind: 'fire-attack' },
    25700: { amount: 2, damageTypes: ['穿越墙体'], kind: 'level-based-attack' },
};
const MAGE_WARS_MAGEBANE_CURSE_SPELL_CARD_ID = 1804;
const MAGE_WARS_MAGEBANE_CURSE_DIRECT_DAMAGE = 1;

export interface MageWarsObjectAttackProfile {
    id: string;
    index: number;
    diceCount: number;
    pierce: number;
    strikeCount: number;
    damageTypes: MageWarsDamageType[];
    attackName?: string;
    actionKind: MageWarsObjectAttackActionKind;
    rangeKind: MageWarsObjectAttackRangeKind;
    range?: { min: number; max: number };
    reach?: boolean;
    statusEffects?: MageWarsConfigAttackStatusEffect[];
    sweeping?: boolean;
    tauntMinEffectDie?: number;
    manaDrain?: number;
    line: string;
}

export interface MageWarsObjectUpkeepManaCost {
    sourceObjectId: string;
    sourceSpellCardId: number;
    amount: number;
}

export interface MageWarsBeastStaffSource {
    object: MageWarsArenaObjectState;
    trait: MageWarsConfigBeastStaffTrait;
}

export interface MageWarsElementalStaffSource {
    object: MageWarsArenaObjectState;
}

export interface MageWarsSpellBindingStaffSource {
    object: MageWarsArenaObjectState;
}

export interface MageWarsMagebaneCurseDamageSource {
    sourceObjectId: string;
    sourceSpellCardId: number;
    ownerId: PlayerId;
    sourceAbilityId: string;
    amount: number;
}

export type MageWarsObjectCombatSource = Pick<
    MageWarsArenaObjectState,
    'sourceSpellCardId' | 'attackOrTraitLine' | 'combatProfilesSource' | 'combatTraitsSource'
> & Partial<Pick<MageWarsArenaObjectState, 'id'>>;

export interface MageWarsObjectDefenseProfile {
    id: string;
    index: number;
    minRoll: number;
    usesPerRound: number | null;
    rangeKind?: 'melee' | 'ranged';
    ignoresStatus?: boolean;
    resolution?: MageWarsConfigDefenseResolution;
    consumesSource?: boolean;
    sourceObjectId?: string;
    line: string;
}

export interface MageWarsAttackStatusTokenEffect {
    statusTokenId: StatusTokenId;
    amount: number;
}

export interface MageWarsObjectRegeneration {
    value: number;
    sourceObjectIds: string[];
}

export interface MageWarsObjectUpkeepDirectDamage {
    sourceObjectId: string;
    sourceSpellCardId: number;
    ownerId: PlayerId;
    effect: Extract<MageWarsConfigSpellUpkeepEffect, { kind: 'direct-damage' }>;
}

export interface MageWarsAreaConjurationUpkeepDirectDamage {
    sourceObjectId: string;
    sourceSpellCardId: number;
    ownerId: PlayerId;
    effect: Extract<MageWarsConfigSpellUpkeepEffect, { kind: 'direct-damage' }>;
}

export interface MageWarsObjectMovementRestrictionSource {
    objectId: string;
    sourceSpellCardId: number;
    maxActions: number;
    createdAtSequence?: number;
    createdAtTimestamp?: number;
}

export interface MageWarsObjectMovementDirectDamage {
    sourceObjectId: string;
    sourceSpellCardId: number;
    ownerId: PlayerId;
    effect: Extract<MageWarsConfigSpellMovementEffect, { kind: 'direct-damage' }>;
}

export interface MageWarsObjectUpkeepHealTransfer {
    sourceObjectId: string;
    sourceSpellCardId: number;
    playerId: PlayerId;
    maxHealing: number;
}

export interface MageWarsMentalCalmSource {
    objectId: string;
    value: number;
}

export interface MageWarsMeleeAttackManaTaxSource {
    objectId: string;
    sourceSpellCardId: number;
    value: number;
}

export interface MageWarsDamageBarrierSource extends MageWarsConfigDamageBarrierTrait {
    objectId: string;
    sourceSpellCardId: number;
}

export interface MageWarsDeathMarkAttackModifier {
    value: number;
    sourceObjectIds: string[];
}

export interface MageWarsAttackDiceModifier {
    value: number;
    sourceObjectIds: string[];
}

export interface MageWarsObjectCounterstrikeEligibility {
    counterstrikeAttackProfile: MageWarsObjectAttackProfile;
    sourceAbilityId: 'mw.guard.counterstrike' | 'mw.trait.counterstrike';
    counterstrikeSourceObjectId?: string;
}

export interface MageWarsWeakStatusCarrier {
    statusTokens: Partial<Record<StatusTokenId, number>>;
}

export interface MageWarsBloodthirstTargetCarrier {
    targetPlayerId?: PlayerId;
    targetObjectId?: string;
    kind?: MageWarsArenaObjectState['kind'];
    damage: number;
    typeLine?: string;
    attackOrTraitLine?: string;
    rulesText?: string;
}

export interface MageWarsDazeStatusCarrier {
    temporaryTraits?: MageWarsArenaObjectState['temporaryTraits'];
    statusTokens: Partial<Record<StatusTokenId, number>>;
    restrainedByObjectId?: string;
}

export interface MageWarsDamageTypeAdjustmentCarrier {
    typeLine?: string;
    schoolLine?: string;
    attackOrTraitLine?: string;
    rulesText?: string;
}

export interface MageWarsDamageTypeAdjustment {
    attackDiceModifier: number;
    effectDieModifier: number;
    matchedTypes: MageWarsDamageType[];
}

export interface MageWarsDamageTypeImmunity {
    immune: boolean;
    matchedTypes: MageWarsDamageType[];
}

export function resolveMageWarsSpellCost(
    spellCardId: number,
    payloadManaCost: number,
    context?: {
        core?: MageWarsCore;
        playerId?: PlayerId;
        allowEquipmentReduction?: boolean;
        timing?: 'cast' | 'reveal';
    },
): MageWarsSpellCostResolution | undefined {
    const spell = getMageWarsSpellCardFromConfig(spellCardId);
    if (!spell) return undefined;

    const splitCost = resolveMageWarsEnchantmentCosts(spell);
    const baseManaCost = splitCost
        ? context?.timing === 'reveal' ? splitCost.reveal : splitCost.cast
        : typeof spell.manaCost === 'number' ? spell.manaCost : payloadManaCost;
    const costReductionSource = context?.core && context.playerId !== undefined
        && context.allowEquipmentReduction !== false
        ? resolveMageWarsEquipmentSpellCostReductionSource(
            context.core,
            context.playerId,
            spell,
            context.timing ?? 'cast',
        )
        : undefined;
    const costReductionAmount = costReductionSource?.amount ?? 0;

    return {
        spell,
        manaCost: Math.max(0, baseManaCost - costReductionAmount),
        fixedCost: typeof spell.manaCost === 'number',
        ...(costReductionSource === undefined ? {} : {
            costReductionSourceObjectId: costReductionSource.objectId,
            costReductionSourceAbilityId: costReductionSource.abilityId,
            costReductionAmount,
        }),
    };
}

export interface MageWarsEquipmentUpkeepDirectDamage {
    sourceObjectId: string;
    sourceSpellCardId: number;
    ownerId: PlayerId;
    effect: Extract<MageWarsConfigEquipmentUpkeepEffect, { kind: 'direct-damage' }>;
}

function matchesMageWarsEquipmentSpellCostReduction(
    reduction: MageWarsConfigEquipmentSpellCostReduction,
    spell: MageWarsConfigSpellCard,
    timing: 'cast' | 'reveal',
): boolean {
    if (reduction.spellType !== undefined && reduction.spellType !== spell.spellType) return false;
    if (reduction.allowedSpellTypes && !reduction.allowedSpellTypes.includes(spell.spellType)) return false;
    if (reduction.typeLineIncludes?.length && !reduction.typeLineIncludes.some(term => spell.typeLine?.includes(term))) return false;
    if (reduction.schoolLineIncludes?.length && !reduction.schoolLineIncludes.some(term => spell.schoolLine?.includes(term))) return false;
    if (
        reduction.revealOnlyForEnchantments
        && spell.spellType === '结界'
        && timing === 'cast'
    ) return false;
    return true;
}

export function resolveMageWarsEquipmentSpellCostReductionSource(
    core: MageWarsCore,
    playerId: PlayerId,
    spell: MageWarsConfigSpellCard,
    timing: 'cast' | 'reveal' = 'cast',
): MageWarsEquipmentSpellCostReductionSource | undefined {
    const candidates = Object.values(core.objects)
        .filter((object) => (
            object.kind === 'equipment'
            && object.anchoredToPlayerId === playerId
            && isMageWarsEquipmentAttachedToMage(core, object)
        ))
        .flatMap((object) => {
            const reduction = getMageWarsEquipmentTraitsFromConfig(object.sourceSpellCardId)?.spellCostReduction;
            if (!reduction || !matchesMageWarsEquipmentSpellCostReduction(reduction, spell, timing)) return [];
            const abilityId = `mw.equipment.${object.sourceSpellCardId}.spell-cost-reduction`;
            if (reduction.oncePerRound && hasObjectAbilityUseInRound(object, abilityId, core.turnNumber)) return [];
            return [{
                objectId: object.id,
                sourceSpellCardId: object.sourceSpellCardId,
                abilityId,
                amount: reduction.amount,
                createdAtSequence: object.createdAtSequence ?? Number.MAX_SAFE_INTEGER,
                createdAtTimestamp: object.createdAtTimestamp ?? Number.MAX_SAFE_INTEGER,
            }];
        })
        .sort((left, right) => (
            left.createdAtSequence - right.createdAtSequence
            || left.createdAtTimestamp - right.createdAtTimestamp
            || left.objectId.localeCompare(right.objectId)
        ));

    return candidates[0]
        ? {
            objectId: candidates[0].objectId,
            sourceSpellCardId: candidates[0].sourceSpellCardId,
            abilityId: candidates[0].abilityId,
            amount: candidates[0].amount,
        }
        : undefined;
}

export function resolveMageWarsSpellRawCostTotal(spell: Pick<MageWarsConfigSpellCard, 'rawCost'>): number | undefined {
    const rawCost = spell.rawCost;
    if (!rawCost) return undefined;
    const parts = [...rawCost.matchAll(/\d+/g)].map((match) => Number(match[0]));
    if (parts.length === 0 || parts.some((part) => !Number.isInteger(part) || part < 0)) return undefined;
    return parts.reduce((total, part) => total + part, 0);
}

export function parseMageWarsRange(range: string | undefined): { min: number; max: number } | undefined {
    if (!range) return undefined;
    const match = /(\d+)\s*-\s*(\d+)/.exec(range.trim());
    if (!match) return undefined;
    return {
        min: Number(match[1]),
        max: Number(match[2]),
    };
}

export function resolveMageWarsSpellRange(spell: MageWarsConfigSpellCard): { min: number; max: number } | undefined {
    return parseMageWarsRange(spell.range) ?? parseMageWarsRange(spell.targetRule);
}

export function getMageWarsZoneDistance(
    core: MageWarsCore,
    fromZoneId: ArenaZoneId,
    toZoneId: ArenaZoneId,
): number | undefined {
    const from = getArenaZone(core, fromZoneId);
    const to = getArenaZone(core, toZoneId);
    if (!from || !to) return undefined;
    return Math.abs(from.row - to.row) + Math.abs(from.col - to.col);
}

export function isMageWarsTargetInSpellRange(
    core: MageWarsCore,
    caster: MageWarsPlayerState,
    spell: MageWarsConfigSpellCard,
    targetZoneId: ArenaZoneId,
): boolean {
    const range = resolveMageWarsSpellRange(spell);
    const distance = getMageWarsZoneDistance(core, caster.mageZoneId, targetZoneId);
    if (!range || distance === undefined) return false;
    return distance >= range.min && distance <= range.max;
}

export function resolveMageWarsSpellTargetZoneId(
    core: MageWarsCore,
    payload: { targetObjectId?: string; targetPlayerId?: PlayerId; targetZoneId?: ArenaZoneId },
): ArenaZoneId | undefined {
    return resolveTargetZoneForObjectOrPlayer(core, payload);
}

export function isMageWarsDirectAttackTargetObject(object: MageWarsArenaObjectState): boolean {
    return object.kind === 'creature' || object.kind === 'conjuration';
}

export function isMageWarsZoneExclusive(spell: Pick<MageWarsConfigSpellCard, 'spellType' | 'attackOrTraitLine'>): boolean {
    return spell.spellType === '魔物' && spell.attackOrTraitLine?.includes('区域独占') === true;
}

export function isMageWarsAreaTargetSpell(spell: MageWarsConfigSpellCard): boolean {
    return spell.targetRule === '区域';
}

export function isMageWarsAttackSpell(spell: MageWarsConfigSpellCard): boolean {
    return spell.spellType === '攻击';
}

export function resolveMageWarsSpellAttackRangeKind(
    spellCardId: number,
): MageWarsObjectAttackRangeKind | undefined {
    const spell = getMageWarsSpellCardFromConfig(spellCardId);
    if (!spell || !isMageWarsAttackSpell(spell)) return undefined;
    return resolveMageWarsSpellRange(spell) ? 'ranged' : 'melee';
}

export function isMageWarsQuickSpell(spell: MageWarsConfigSpellCard): boolean {
    return spell.spellActionSpeed === 'quick';
}

export function isMageWarsStandardSpell(spell: MageWarsConfigSpellCard): boolean {
    return spell.spellActionSpeed === 'standard';
}

export function isMageWarsCreatureSpell(spell: MageWarsConfigSpellCard): boolean {
    return spell.spellType === '生物';
}

export function isMageWarsLivingCreatureSpellCard(spell: MageWarsConfigSpellCard): boolean {
    if (!isMageWarsCreatureSpell(spell)) return false;
    return ![spell.typeLine, spell.attackOrTraitLine, spell.rulesText]
        .filter(Boolean)
        .join('；')
        .includes('非活体');
}

export function isMageWarsConjurationSpell(spell: MageWarsConfigSpellCard): boolean {
    return spell.spellType === '魔物';
}

export function isMageWarsWallSpell(spell: MageWarsConfigSpellCard): boolean {
    return IMPLEMENTED_WALL_SPELL_CARD_IDS.has(spell.spellCardId)
        || spell.tags?.includes('墙体') === true
        || spell.typeLine?.includes('墙体') === true;
}

export function isMageWarsImplementedWallSpell(spell: MageWarsConfigSpellCard): boolean {
    return IMPLEMENTED_WALL_SPELL_CARD_IDS.has(spell.spellCardId);
}

export function resolveMageWarsWallPassageDamage(spell: MageWarsConfigSpellCard): MageWarsWallPassageDamage | undefined {
    const damage = WALL_PASSAGE_DAMAGE_BY_SPELL_CARD_ID[spell.spellCardId];
    return damage ? { ...damage, damageTypes: [...damage.damageTypes] } : undefined;
}

export function isMageWarsWallEdgeTargetInRange(
    core: MageWarsCore,
    caster: MageWarsPlayerState,
    spell: MageWarsConfigSpellCard,
    edgeId: MageWarsWallEdgeId,
): boolean {
    const zoneIds = resolveMageWarsWallEdgeZones(core, edgeId);
    if (!zoneIds) return false;

    const range = resolveMageWarsSpellRange(spell);
    if (!range) {
        return zoneIds.includes(caster.mageZoneId);
    }

    return zoneIds.some((zoneId) => {
        const distance = getMageWarsZoneDistance(core, caster.mageZoneId, zoneId);
        return distance !== undefined && distance >= range.min && distance <= range.max;
    });
}

export function isMageWarsEquipmentSpell(spell: MageWarsConfigSpellCard): boolean {
    return spell.spellType === '装备';
}

export function isMageWarsEquipmentTraitSpell(spell: MageWarsConfigSpellCard): boolean {
    return isMageWarsEquipmentSpell(spell) && spell.equipmentTraits !== undefined;
}

export function isMageWarsImplementedEquipmentTraitSpell(spell: MageWarsConfigSpellCard): boolean {
    return isMageWarsEquipmentTraitSpell(spell) && spell.requiresCodeSupport === false;
}

export function isMageWarsElementalStaffSpell(spell: MageWarsConfigSpellCard): boolean {
    return spell.spellCardId === 3716;
}

export function isMageWarsSpellBindingStaffSpell(spell: MageWarsConfigSpellCard): boolean {
    return spell.spellCardId === 3716 || spell.spellCardId === 3725;
}

export function resolveMageWarsBoundSpellSource(
    core: MageWarsCore,
    playerId: PlayerId,
    spellCardId: number,
    sourceId?: string,
): MageWarsArenaObjectState | undefined {
    const player = core.players[playerId];
    if (sourceId === undefined && player.preparedSpellCardIds.includes(spellCardId)) return undefined;
    const sources = sourceId === undefined ? Object.values(core.objects) : [core.objects[sourceId]];
    const matches = sources.filter((object) => (
        object?.kind === 'equipment'
        && object.ownerId === playerId
        && object.anchoredToPlayerId === playerId
        && object.boundSpellCardId === spellCardId
    ));
    return matches.find(object => object.boundSpellLastCastRound !== core.turnNumber) ?? matches[0];
}

export function isMageWarsEpicSpell(spell: Pick<MageWarsConfigSpellCard, 'tags'>): boolean {
    return (spell.tags ?? []).some((tag) => tag === '史诗' || tag.toLowerCase() === 'epic');
}

export function isMageWarsElementalStaffBindableSpell(spell: MageWarsConfigSpellCard): boolean {
    return isMageWarsSpellBindingBindableSpell(3716, spell);
}

export function isMageWarsSpellBindingBindableSpell(
    staffSpellCardId: number,
    spell: MageWarsConfigSpellCard,
): boolean {
    if (isMageWarsEpicSpell(spell)) return false;
    if (staffSpellCardId === 3716) return isMageWarsAttackSpell(spell);
    if (staffSpellCardId === 3725) return spell.spellType === '咒语';
    return false;
}

export function isMageWarsPassiveArmorEquipmentSpell(spell: MageWarsConfigSpellCard): boolean {
    return [3702, 3703, 3707, 3708, 3709, 3711, 3721].includes(spell.spellCardId);
}

export function isMageWarsImplementedPassiveArmorEquipmentSpell(spell: MageWarsConfigSpellCard): boolean {
    return isMageWarsPassiveArmorEquipmentSpell(spell) && spell.requiresCodeSupport === false;
}

export function isMageWarsWeaponAttackEquipmentSpell(spell: MageWarsConfigSpellCard): boolean {
    return isMageWarsEquipmentSpell(spell) && (spell.combatProfiles?.attacks.length ?? 0) > 0;
}

export function isMageWarsDamageTypeAttackBonusEquipmentSpell(spell: MageWarsConfigSpellCard): boolean {
    return [3714, 3719].includes(spell.spellCardId);
}

export function isMageWarsImplementedDamageTypeAttackBonusEquipmentSpell(spell: MageWarsConfigSpellCard): boolean {
    return isMageWarsDamageTypeAttackBonusEquipmentSpell(spell) && spell.requiresCodeSupport === false;
}

export function isMageWarsDefenseEquipmentSpell(spell: MageWarsConfigSpellCard): boolean {
    return spell.spellCardId === 3715;
}

export function isMageWarsMeleeAttackManaTaxEquipmentSpell(spell: MageWarsConfigSpellCard): boolean {
    return isMageWarsEquipmentSpell(spell)
        && spell.combatTraits?.meleeAttackManaTax !== undefined;
}

export function isMageWarsImplementedMeleeAttackManaTaxEquipmentSpell(spell: MageWarsConfigSpellCard): boolean {
    return isMageWarsMeleeAttackManaTaxEquipmentSpell(spell) && spell.requiresCodeSupport === false;
}

export function isMageWarsImplementedWeaponAttackEquipmentSpell(spell: MageWarsConfigSpellCard): boolean {
    return isMageWarsWeaponAttackEquipmentSpell(spell) && spell.requiresCodeSupport === false;
}

export function isMageWarsBeastStaffSpell(spell: MageWarsConfigSpellCard): boolean {
    return spell.combatTraits?.beastStaff?.abilityId === MAGE_WARS_OBJECT_ABILITY_IDS.BEAST_STAFF;
}

export function isMageWarsDamageBarrierEquipmentSpell(spell: MageWarsConfigSpellCard): boolean {
    return isMageWarsEquipmentSpell(spell) && spell.combatTraits?.damageBarrier !== undefined;
}

export function isMageWarsImplementedDamageBarrierEquipmentSpell(spell: MageWarsConfigSpellCard): boolean {
    return isMageWarsDamageBarrierEquipmentSpell(spell) && spell.requiresCodeSupport === false;
}

export function isMageWarsImplementedElementalStaffSpell(spell: MageWarsConfigSpellCard): boolean {
    return isMageWarsElementalStaffSpell(spell) && spell.requiresCodeSupport === false;
}

export function isMageWarsImplementedSpellBindingStaffSpell(spell: MageWarsConfigSpellCard): boolean {
    return isMageWarsSpellBindingStaffSpell(spell) && spell.requiresCodeSupport === false;
}

export function isMageWarsImplementedEquipmentSpell(spell: MageWarsConfigSpellCard): boolean {
    return ([3712, 3720].includes(spell.spellCardId) && spell.spellType === '装备' && !spell.requiresCodeSupport)
        || isMageWarsImplementedEquipmentTraitSpell(spell)
        || isMageWarsImplementedPassiveArmorEquipmentSpell(spell)
        || isMageWarsImplementedWeaponAttackEquipmentSpell(spell)
        || isMageWarsImplementedDamageTypeAttackBonusEquipmentSpell(spell)
        || (isMageWarsDefenseEquipmentSpell(spell) && spell.requiresCodeSupport === false)
        || isMageWarsImplementedMeleeAttackManaTaxEquipmentSpell(spell)
        || (isMageWarsBeastStaffSpell(spell) && spell.requiresCodeSupport === false)
        || isMageWarsImplementedDamageBarrierEquipmentSpell(spell)
        || isMageWarsImplementedSpellBindingStaffSpell(spell);
}

export function isMageWarsHealingSpell(spell: MageWarsConfigSpellCard): boolean {
    return spell.spellType === '咒语'
        && !isMageWarsLifeDrainSpell(spell)
        && (spell.typeLine?.includes('治疗') === true || spell.rulesText?.includes('治疗') === true);
}

export function isMageWarsImplementedHealingSpell(spell: MageWarsConfigSpellCard): boolean {
    return isMageWarsHealingSpell(spell) && spell.requiresCodeSupport === false;
}

export function isMageWarsStatusHealingSpell(spell: MageWarsConfigSpellCard): boolean {
    return spell.spellCardId === 3423;
}

export function isMageWarsImplementedStatusHealingSpell(spell: MageWarsConfigSpellCard): boolean {
    return isMageWarsStatusHealingSpell(spell) && spell.requiresCodeSupport === false;
}

export function isMageWarsToxinPurificationSpell(spell: MageWarsConfigSpellCard): boolean {
    return spell.spellCardId === 3418;
}

export function isMageWarsImplementedToxinPurificationSpell(spell: MageWarsConfigSpellCard): boolean {
    return isMageWarsToxinPurificationSpell(spell) && spell.requiresCodeSupport === false;
}

export function isMageWarsLifeDrainSpell(spell: MageWarsConfigSpellCard): boolean {
    return spell.spellCardId === 3400;
}

export function isMageWarsImplementedLifeDrainSpell(spell: MageWarsConfigSpellCard): boolean {
    return isMageWarsLifeDrainSpell(spell) && spell.requiresCodeSupport === false;
}

export function isMageWarsForcePushSpell(spell: MageWarsConfigSpellCard): boolean {
    return spell.spellCardId === 3425 || spell.spellCardId === 3523;
}

export function isMageWarsImplementedForcePushSpell(spell: MageWarsConfigSpellCard): boolean {
    return isMageWarsForcePushSpell(spell) && spell.requiresCodeSupport === false;
}

export function resolveMageWarsForcePushExtraManaCost(
    core: MageWarsCore,
    fromZoneId: ArenaZoneId,
    toZoneId: ArenaZoneId,
): number {
    return getMageWarsWallBetweenZones(core, fromZoneId, toZoneId)?.passageDamage ? 3 : 0;
}

export function isMageWarsTemporaryTraitSpell(spell: MageWarsConfigSpellCard): boolean {
    return [3421, 3422, 3426].includes(spell.spellCardId);
}

export function isMageWarsImplementedTemporaryTraitSpell(spell: MageWarsConfigSpellCard): boolean {
    return isMageWarsTemporaryTraitSpell(spell) && spell.requiresCodeSupport === false;
}

export function isMageWarsManaDrainSpell(spell: MageWarsConfigSpellCard): boolean {
    return spell.spellCardId === 3500;
}

export function isMageWarsImplementedManaDrainSpell(spell: MageWarsConfigSpellCard): boolean {
    return isMageWarsManaDrainSpell(spell) && spell.requiresCodeSupport === false;
}

export function isMageWarsSleepSpell(spell: MageWarsConfigSpellCard): boolean {
    return spell.spellCardId === 3411;
}

export function isMageWarsBattleFurySpell(spell: MageWarsConfigSpellCard): boolean {
    return spell.spellCardId === 3416;
}

export function isMageWarsImplementedBattleFurySpell(spell: MageWarsConfigSpellCard): boolean {
    return isMageWarsBattleFurySpell(spell) && spell.requiresCodeSupport === false;
}

export function isMageWarsImplementedSleepSpell(spell: MageWarsConfigSpellCard): boolean {
    return isMageWarsSleepSpell(spell) && spell.requiresCodeSupport === false;
}

export function isMageWarsTeleportSpell(spell: MageWarsConfigSpellCard): boolean {
    return spell.spellCardId === 3410;
}

export function isMageWarsBanishSpell(spell: MageWarsConfigSpellCard): boolean {
    return spell.spellCardId === 3413;
}

export function isMageWarsImplementedBanishSpell(spell: MageWarsConfigSpellCard): boolean {
    return isMageWarsBanishSpell(spell) && spell.requiresCodeSupport === false;
}

export function isMageWarsImplementedTeleportSpell(spell: MageWarsConfigSpellCard): boolean {
    return isMageWarsTeleportSpell(spell) && spell.requiresCodeSupport === false;
}

export function isMageWarsKnockdownSpell(spell: MageWarsConfigSpellCard): boolean {
    return spell.spellCardId === 3424;
}

export function isMageWarsImplementedKnockdownSpell(spell: MageWarsConfigSpellCard): boolean {
    return isMageWarsKnockdownSpell(spell) && spell.requiresCodeSupport === false;
}

export function isMageWarsChargeOnSpell(spell: MageWarsConfigSpellCard): boolean {
    return spell.spellCardId === 3407;
}

export function isMageWarsImplementedChargeOnSpell(spell: MageWarsConfigSpellCard): boolean {
    return isMageWarsChargeOnSpell(spell) && spell.requiresCodeSupport === false;
}

export function isMageWarsBloodstrikeSpell(spell: MageWarsConfigSpellCard): boolean {
    return spell.spellCardId === 3404;
}

export function isMageWarsImplementedBloodstrikeSpell(spell: MageWarsConfigSpellCard): boolean {
    return isMageWarsBloodstrikeSpell(spell) && spell.requiresCodeSupport === false;
}

export function isMageWarsCallOfTheWildSpell(spell: MageWarsConfigSpellCard): boolean {
    return spell.spellCardId === 3417;
}

export function isMageWarsImplementedCallOfTheWildSpell(spell: MageWarsConfigSpellCard): boolean {
    return isMageWarsCallOfTheWildSpell(spell) && spell.requiresCodeSupport === false;
}

export function isMageWarsRouseTheBeastSpell(spell: MageWarsConfigSpellCard): boolean {
    return spell.spellCardId === 3403;
}

export function isMageWarsImplementedRouseTheBeastSpell(spell: MageWarsConfigSpellCard): boolean {
    return isMageWarsRouseTheBeastSpell(spell) && spell.requiresCodeSupport === false;
}

export function isMageWarsExplodeSpell(spell: MageWarsConfigSpellCard): boolean {
    return spell.spellCardId === 3401;
}

export function isMageWarsImplementedExplodeSpell(spell: MageWarsConfigSpellCard): boolean {
    return isMageWarsExplodeSpell(spell) && spell.requiresCodeSupport === false;
}

export function isMageWarsDispelSpell(spell: MageWarsConfigSpellCard): boolean {
    return [3414, 3419, 3420, 3606].includes(spell.spellCardId);
}

export function isMageWarsImplementedDispelSpell(spell: MageWarsConfigSpellCard): boolean {
    return isMageWarsDispelSpell(spell) && spell.requiresCodeSupport === false;
}

export function isMageWarsStealEnchantmentSpell(spell: MageWarsConfigSpellCard): boolean {
    return spell.spellCardId === 3409;
}

export function isMageWarsImplementedStealEnchantmentSpell(spell: MageWarsConfigSpellCard): boolean {
    return isMageWarsStealEnchantmentSpell(spell) && spell.requiresCodeSupport === false;
}

export function isMageWarsEnchantmentRelocationSpell(spell: MageWarsConfigSpellCard): boolean {
    return spell.spellCardId === 3412;
}

export function isMageWarsImplementedEnchantmentRelocationSpell(spell: MageWarsConfigSpellCard): boolean {
    return isMageWarsEnchantmentRelocationSpell(spell) && spell.requiresCodeSupport === false;
}

export function isMageWarsImplementedVisibleEnchantmentSpell(spell: MageWarsConfigSpellCard): boolean {
    return spell.spellType === '结界'
        && spell.requiresCodeSupport === false
        && spell.semantics?.abilityKind === 'visible-object-enchantment'
        && spell.semantics.attachment?.visibility === 'revealed'
        && (spell.semantics.attachment.anchor === 'object'
            || spell.semantics.attachment.anchor === 'creature');
}

export function isMageWarsImplementedVisibleAreaEnchantmentSpell(spell: MageWarsConfigSpellCard): boolean {
    return spell.spellType === '结界'
        && spell.requiresCodeSupport === false
        && spell.semantics?.abilityKind === 'visible-area-enchantment'
        && spell.semantics.attachment?.anchor === 'zone';
}

export function isMageWarsManaSiphonSpell(spell: MageWarsConfigSpellCard): boolean {
    return spell.spellCardId === 2223;
}

export function isMageWarsImplementedManaSiphonSpell(spell: MageWarsConfigSpellCard): boolean {
    return isMageWarsManaSiphonSpell(spell) && spell.requiresCodeSupport === false;
}

export function isMageWarsResurrectionSpell(spell: MageWarsConfigSpellCard): boolean {
    return spell.spellCardId === 3415;
}

export function isMageWarsImplementedResurrectionSpell(spell: MageWarsConfigSpellCard): boolean {
    return isMageWarsResurrectionSpell(spell) && spell.requiresCodeSupport === false;
}

export function isMageWarsImplementedVisibleAreaConjurationSpell(spell: MageWarsConfigSpellCard): boolean {
    return spell.spellType === '魔物'
        && spell.requiresCodeSupport === false
        && spell.semantics?.abilityKind === 'visible-area-conjuration'
        && spell.semantics.attachment?.anchor === 'zone';
}

export function isMageWarsHiddenResponseEnchantmentSpell(spell: MageWarsConfigSpellCard): boolean {
    return spell.spellType === '结界'
        && spell.semantics?.abilityKind === 'hidden-response-enchantment'
        && spell.semantics.attachment?.visibility === 'hidden'
        && (spell.semantics.attachment.anchor === 'object'
            || spell.semantics.attachment.anchor === 'creature');
}

export function getMageWarsHiddenResponseKind(
    spell: MageWarsConfigSpellCard,
): MageWarsConfigSpellResponseKind | undefined {
    return isMageWarsHiddenResponseEnchantmentSpell(spell)
        ? spell.semantics?.responseKind
        : undefined;
}

export function isMageWarsTeleportTrapSpell(spell: Pick<MageWarsConfigSpellCard, 'spellCardId'>): boolean {
    return spell.spellCardId === 1907;
}

export const MAGE_WARS_HIDDEN_RESPONSE_CARD_IDS = {
    QUICK_SPELL_COUNTER: 1825,
    TARGET_SPELL_TELEPORT: 1812,
    TARGET_SPELL_COUNTER: 1901,
    ATTACK_REVERSAL: 1904,
    TARGET_SPELL_REDIRECT: 1905,
} as const;

export type MageWarsQuickSpellCounterResponseCardId = typeof MAGE_WARS_HIDDEN_RESPONSE_CARD_IDS.QUICK_SPELL_COUNTER;
export type MageWarsTargetSpellCounterResponseCardId = typeof MAGE_WARS_HIDDEN_RESPONSE_CARD_IDS.TARGET_SPELL_COUNTER;
export type MageWarsTargetSpellTeleportResponseCardId = typeof MAGE_WARS_HIDDEN_RESPONSE_CARD_IDS.TARGET_SPELL_TELEPORT;
export type MageWarsTargetSpellResponseCardId =
    | MageWarsTargetSpellCounterResponseCardId
    | MageWarsTargetSpellTeleportResponseCardId;
export type MageWarsSpellCounterResponseCardId =
    | MageWarsQuickSpellCounterResponseCardId
    | MageWarsTargetSpellResponseCardId;
export type MageWarsAttackReversalResponseCardId = typeof MAGE_WARS_HIDDEN_RESPONSE_CARD_IDS.ATTACK_REVERSAL;
export type MageWarsTargetSpellRedirectResponseCardId = typeof MAGE_WARS_HIDDEN_RESPONSE_CARD_IDS.TARGET_SPELL_REDIRECT;
export type MageWarsHiddenResponseCardId =
    | MageWarsSpellCounterResponseCardId
    | MageWarsAttackReversalResponseCardId
    | MageWarsTargetSpellRedirectResponseCardId;

export function isMageWarsQuickSpellCounterResponseCardId(
    value: unknown,
): value is MageWarsQuickSpellCounterResponseCardId {
    return value === MAGE_WARS_HIDDEN_RESPONSE_CARD_IDS.QUICK_SPELL_COUNTER;
}

export function isMageWarsPayableSpellCounterResponseCardId(value: unknown): boolean {
    return isMageWarsQuickSpellCounterResponseCardId(value) || isMageWarsTargetSpellCounterResponseCardId(value);
}

export function isMageWarsHiddenEnchantmentSpell(spell: MageWarsConfigSpellCard): boolean {
    return spell.spellType === '结界'
        && spell.requiresCodeSupport === false
        && spell.semantics?.abilityKind === 'hidden-enchantment'
        && spell.semantics.attachment?.visibility === 'hidden'
        && spell.semantics.attachment.anchor === 'object-or-zone';
}

export function isMageWarsTargetSpellCounterResponseCardId(
    value: unknown,
): value is MageWarsTargetSpellCounterResponseCardId {
    return value === MAGE_WARS_HIDDEN_RESPONSE_CARD_IDS.TARGET_SPELL_COUNTER;
}

/** 结界费用依次表示暗置施放费和揭示费。 */
export function isMageWarsMandatoryTriggerOnlyEnchantmentCardId(cardId: number): boolean {
    return [1806, 1823, 1825, 1901, 1904, 1905, 1907].includes(cardId);
}

export function resolveMageWarsEnchantmentCosts(
    spell: Pick<MageWarsConfigSpellCard, 'spellType' | 'rawCost'>,
): { cast: number; reveal: number } | undefined {
    if (spell.spellType !== '结界') return undefined;
    const costs = /^(\d+)\s*\+\s*(\d+)$/.exec(spell.rawCost ?? '');
    return costs ? { cast: Number(costs[1]), reveal: Number(costs[2]) } : undefined;
}

/** 以当前附着对象计算揭示费，法师绑定只在附着法师时适用。 */
export function resolveMageWarsEnchantmentRevealManaCost(
    core: MageWarsCore,
    object: MageWarsArenaObjectState,
): number | undefined {
    const spell = getMageWarsSpellCardFromConfig(object.sourceSpellCardId);
    if (!spell || object.kind !== 'enchantment') return undefined;
    const split = resolveMageWarsEnchantmentCosts(spell);
    if (!split) return undefined;
    const magebind = object.anchoredToPlayerId !== undefined ? spell.semantics?.magebind ?? 0 : 0;
    const reduction = resolveMageWarsEquipmentSpellCostReductionSource(core, object.ownerId, spell, 'reveal')?.amount ?? 0;
    return Math.max(0, split.reveal + magebind - reduction);
}

export function resolveMageWarsManaFailureCosts(
    spell: Pick<MageWarsConfigSpellCard, 'spellCardId' | 'rawCost'>,
): { cast: number; reveal: number } | undefined {
    if (!isMageWarsTargetSpellCounterResponseCardId(spell.spellCardId)) return undefined;
    const costs = resolveMageWarsEnchantmentCosts({ spellType: '结界', rawCost: spell.rawCost });
    if (!costs) throw new Error('Mage Wars Mana Failure requires a cast and reveal cost');
    return costs;
}

export function isMageWarsTargetSpellTeleportResponseCardId(
    value: unknown,
): value is MageWarsTargetSpellTeleportResponseCardId {
    return value === MAGE_WARS_HIDDEN_RESPONSE_CARD_IDS.TARGET_SPELL_TELEPORT;
}

export function isMageWarsTargetSpellResponseCardId(
    value: unknown,
): value is MageWarsTargetSpellResponseCardId {
    return isMageWarsTargetSpellCounterResponseCardId(value)
        || isMageWarsTargetSpellTeleportResponseCardId(value);
}

export function isMageWarsSpellCounterResponseCardId(
    value: unknown,
): value is MageWarsSpellCounterResponseCardId {
    return isMageWarsQuickSpellCounterResponseCardId(value)
        || isMageWarsTargetSpellResponseCardId(value);
}

export function isMageWarsAttackReversalResponseCardId(
    value: unknown,
): value is MageWarsAttackReversalResponseCardId {
    return value === MAGE_WARS_HIDDEN_RESPONSE_CARD_IDS.ATTACK_REVERSAL;
}

export function isMageWarsTargetSpellRedirectResponseCardId(
    value: unknown,
): value is MageWarsTargetSpellRedirectResponseCardId {
    return value === MAGE_WARS_HIDDEN_RESPONSE_CARD_IDS.TARGET_SPELL_REDIRECT;
}

export function isMageWarsHiddenResponseCardId(
    value: unknown,
): value is MageWarsHiddenResponseCardId {
    return isMageWarsSpellCounterResponseCardId(value)
        || isMageWarsAttackReversalResponseCardId(value)
        || isMageWarsTargetSpellRedirectResponseCardId(value);
}

export function resolveMageWarsSpellCounterResponseCardId(
    responseObject: Pick<MageWarsArenaObjectState, 'sourceSpellCardId'>,
): MageWarsSpellCounterResponseCardId | undefined {
    const spell = getMageWarsSpellCardFromConfig(responseObject.sourceSpellCardId);
    const responseKind = spell ? getMageWarsHiddenResponseKind(spell) : undefined;
    if (
        responseKind === 'quick-spell-counter'
        && isMageWarsQuickSpellCounterResponseCardId(responseObject.sourceSpellCardId)
    ) {
        return responseObject.sourceSpellCardId;
    }
    if (
        responseKind === 'target-spell-counter'
        && isMageWarsTargetSpellResponseCardId(responseObject.sourceSpellCardId)
    ) {
        return responseObject.sourceSpellCardId;
    }
    return undefined;
}

export function resolveMageWarsAttackReversalResponseCardId(
    responseObject: Pick<MageWarsArenaObjectState, 'sourceSpellCardId'>,
): MageWarsAttackReversalResponseCardId | undefined {
    const spell = getMageWarsSpellCardFromConfig(responseObject.sourceSpellCardId);
    return spell
        && getMageWarsHiddenResponseKind(spell) === 'attack-reversal'
        && isMageWarsAttackReversalResponseCardId(responseObject.sourceSpellCardId)
        ? responseObject.sourceSpellCardId
        : undefined;
}

export function resolveMageWarsSpellRedirectResponseCardId(
    responseObject: Pick<MageWarsArenaObjectState, 'sourceSpellCardId'>,
): MageWarsTargetSpellRedirectResponseCardId | undefined {
    const spell = getMageWarsSpellCardFromConfig(responseObject.sourceSpellCardId);
    return spell
        && getMageWarsHiddenResponseKind(spell) === 'target-spell-redirect'
        && isMageWarsTargetSpellRedirectResponseCardId(responseObject.sourceSpellCardId)
        ? responseObject.sourceSpellCardId
        : undefined;
}

export function isMageWarsTargetSpellCounterTriggerSpell(spell: MageWarsConfigSpellCard): boolean {
    return spell.spellType === '咒语' || spell.spellType === '结界';
}

export function isMageWarsMagebaneCurseSpell(spell: MageWarsConfigSpellCard): boolean {
    return spell.spellCardId === MAGE_WARS_MAGEBANE_CURSE_SPELL_CARD_ID;
}

export function resolveMageWarsMagebaneCurseDamageSource(
    source: Pick<MageWarsArenaObjectState, 'id' | 'kind' | 'ownerId' | 'sourceSpellCardId' | 'anchoredToObjectId' | 'anchoredToPlayerId' | 'revealed'>,
    target: EnchantmentHost,
): MageWarsMagebaneCurseDamageSource | undefined {
    if (source.kind !== 'enchantment' || source.revealed !== true || (
        'mageZoneId' in target ? source.anchoredToPlayerId !== target.id : source.anchoredToObjectId !== target.id
    )) return undefined;
    const spell = getMageWarsSpellCardFromConfig(source.sourceSpellCardId);
    if (!spell || !isMageWarsMagebaneCurseSpell(spell)) return undefined;
    return {
        sourceObjectId: source.id,
        sourceSpellCardId: spell.spellCardId,
        ownerId: source.ownerId,
        sourceAbilityId: `mw.spell.${spell.spellCardId}`,
        amount: MAGE_WARS_MAGEBANE_CURSE_DIRECT_DAMAGE,
    };
}

export function isMageWarsForceGripSpell(spell: MageWarsConfigSpellCard): boolean {
    return spell.spellCardId === 1908;
}

export function isMageWarsImplementedForceGripSpell(spell: MageWarsConfigSpellCard): boolean {
    return isMageWarsForceGripSpell(spell) && spell.requiresCodeSupport === false;
}

export function hasMageWarsSpellGrantedTrait(
    spell: MageWarsConfigSpellCard,
    trait: MageWarsConfigSpellGrantedTraitId,
): boolean {
    return spell.semantics?.grants?.some((grant) => grant.trait === trait) === true;
}

export function isMageWarsDissolveSpell(spell: MageWarsConfigSpellCard): boolean {
    return [3406, 3605].includes(spell.spellCardId);
}

export function isMageWarsImplementedDissolveSpell(spell: MageWarsConfigSpellCard): boolean {
    return isMageWarsDissolveSpell(spell) && spell.requiresCodeSupport === false;
}

export function isMageWarsTanglevineSpell(spell: MageWarsConfigSpellCard): boolean {
    return spell.spellCardId === 2224;
}

export function isMageWarsImplementedTanglevineSpell(spell: MageWarsConfigSpellCard): boolean {
    return isMageWarsTanglevineSpell(spell) && spell.requiresCodeSupport === false;
}

export function isMageWarsIntermittentJetSpell(spell: MageWarsConfigSpellCard): boolean {
    return spell.spellCardId === 1710;
}

export function isMageWarsJetStreamSpell(spell: MageWarsConfigSpellCard): boolean {
    return spell.spellCardId === 1711;
}

export function isMageWarsChainLightningSpell(spell: MageWarsConfigSpellCard): boolean {
    return spell.spellCardId === 1703;
}

export function isMageWarsChainLightningTargetObject(object: MageWarsArenaObjectState): boolean {
    return isMageWarsDirectAttackTargetObject(object) && !isMageWarsTanglevineArenaObject(object)
        && !isMageWarsBanishedArenaObject(object);
}

export function resolveMageWarsChainLightningEffectDieResult(
    rawEffectDieResult: number,
    chainIndex: number,
): number {
    return rawEffectDieResult - chainIndex;
}

export type MageWarsSpellCastChoiceFamily =
    | 'battle-fury'
    | 'banish'
    | 'bloodstrike'
    | 'call-of-the-wild'
    | 'charge-on'
    | 'chain-lightning'
    | 'direct-attack'
    | 'dissolve'
    | 'dispel'
    | 'elemental-staff-binding'
    | 'explode'
    | 'force-push'
    | 'temporary-trait'
    | 'mana-drain'
    | 'hidden-enchantment'
    | 'hidden-response-enchantment'
    | 'jet-stream'
    | 'knockdown'
    | 'life-drain'
    | 'mana-siphon'
    | 'move-enchantment'
    | 'self-equipment'
    | 'single-healing'
    | 'status-healing'
    | 'toxin-purification'
    | 'sleep'
    | 'steal-enchantment'
    | 'summon-creature'
    | 'tanglevine'
    | 'teleport'
    | 'zone-attack'
    | 'zone-healing'
    | 'visible-area-conjuration'
    | 'visible-area-enchantment'
    | 'visible-object-enchantment'
    | 'wall'
    | 'rouse-the-beast'
    | 'resurrection';

export function isMageWarsDirectAttackChoiceSpell(spell: MageWarsConfigSpellCard): boolean {
    return isMageWarsAttackSpell(spell)
        && spell.requiresCodeSupport === false
        && !isMageWarsAreaTargetSpell(spell)
        && !isMageWarsChainLightningSpell(spell)
        && !isMageWarsJetStreamSpell(spell);
}

export function isMageWarsJetStreamChoiceSpell(spell: MageWarsConfigSpellCard): boolean {
    return isMageWarsJetStreamSpell(spell) && spell.requiresCodeSupport === false;
}

export function isMageWarsHiddenResponseEnchantmentChoiceSpell(spell: MageWarsConfigSpellCard): boolean {
    return isMageWarsHiddenResponseEnchantmentSpell(spell) && spell.requiresCodeSupport === false;
}

export function isMageWarsHiddenEnchantmentChoiceSpell(spell: MageWarsConfigSpellCard): boolean {
    return isMageWarsHiddenEnchantmentSpell(spell);
}

export function isMageWarsSummonCreatureChoiceSpell(spell: MageWarsConfigSpellCard): boolean {
    return isMageWarsCreatureSpell(spell) && spell.requiresCodeSupport === false;
}

export function isMageWarsZoneAttackChoiceSpell(spell: MageWarsConfigSpellCard): boolean {
    return isMageWarsAttackSpell(spell)
        && isMageWarsAreaTargetSpell(spell)
        && spell.requiresCodeSupport === false;
}

export function isMageWarsZoneHealingChoiceSpell(spell: MageWarsConfigSpellCard): boolean {
    return isMageWarsImplementedHealingSpell(spell) && isMageWarsAreaTargetSpell(spell);
}

export function resolveMageWarsSpellCastChoiceFamily(
    spell: MageWarsConfigSpellCard,
): MageWarsSpellCastChoiceFamily | undefined {
    if (isMageWarsImplementedResurrectionSpell(spell)) return 'resurrection';
    if (isMageWarsImplementedBattleFurySpell(spell)) return 'battle-fury';
    if (isMageWarsImplementedBanishSpell(spell)) return 'banish';
    if (isMageWarsImplementedWallSpell(spell)) return 'wall';
    if (isMageWarsImplementedSpellBindingStaffSpell(spell)) return 'elemental-staff-binding';
    if (isMageWarsImplementedEquipmentSpell(spell) && !isMageWarsSpellBindingStaffSpell(spell)) return 'self-equipment';
    if (isMageWarsImplementedStealEnchantmentSpell(spell)) return 'steal-enchantment';
    if (isMageWarsImplementedEnchantmentRelocationSpell(spell)) return 'move-enchantment';
    if (isMageWarsChainLightningSpell(spell) && spell.requiresCodeSupport === false) return 'chain-lightning';
    if (isMageWarsImplementedManaSiphonSpell(spell)) return 'mana-siphon';
    if (isMageWarsImplementedVisibleAreaConjurationSpell(spell)) return 'visible-area-conjuration';
    if (isMageWarsImplementedVisibleAreaEnchantmentSpell(spell)) return 'visible-area-enchantment';
    if (isMageWarsHiddenEnchantmentChoiceSpell(spell)) return 'hidden-enchantment';
    if (isMageWarsSummonCreatureChoiceSpell(spell)) return 'summon-creature';
    if (isMageWarsZoneAttackChoiceSpell(spell)) return 'zone-attack';
    if (isMageWarsZoneHealingChoiceSpell(spell)) return 'zone-healing';
    if (isMageWarsDirectAttackChoiceSpell(spell)) return 'direct-attack';
    if (isMageWarsJetStreamChoiceSpell(spell)) return 'jet-stream';
    if (isMageWarsHiddenResponseEnchantmentChoiceSpell(spell)) return 'hidden-response-enchantment';
    if (isMageWarsImplementedStatusHealingSpell(spell)) return 'status-healing';
    if (isMageWarsImplementedToxinPurificationSpell(spell)) return 'toxin-purification';
    if (isMageWarsImplementedHealingSpell(spell) && !isMageWarsAreaTargetSpell(spell)) return 'single-healing';
    if (isMageWarsImplementedLifeDrainSpell(spell)) return 'life-drain';
    if (isMageWarsImplementedForcePushSpell(spell)) return 'force-push';
    if (isMageWarsImplementedTemporaryTraitSpell(spell)) return 'temporary-trait';
    if (isMageWarsImplementedManaDrainSpell(spell)) return 'mana-drain';
    if (isMageWarsImplementedTeleportSpell(spell)) return 'teleport';
    if (isMageWarsImplementedKnockdownSpell(spell)) return 'knockdown';
    if (isMageWarsImplementedChargeOnSpell(spell)) return 'charge-on';
    if (isMageWarsImplementedCallOfTheWildSpell(spell)) return 'call-of-the-wild';
    if (isMageWarsImplementedRouseTheBeastSpell(spell)) return 'rouse-the-beast';
    if (isMageWarsImplementedSleepSpell(spell)) return 'sleep';
    if (isMageWarsImplementedBloodstrikeSpell(spell)) return 'bloodstrike';
    if (isMageWarsImplementedDissolveSpell(spell)) return 'dissolve';
    if (isMageWarsImplementedDispelSpell(spell)) return 'dispel';
    if (isMageWarsImplementedExplodeSpell(spell)) return 'explode';
    if (isMageWarsImplementedTanglevineSpell(spell)) return 'tanglevine';
    if (isMageWarsImplementedVisibleEnchantmentSpell(spell)) return 'visible-object-enchantment';
    return undefined;
}

export function parseMageWarsHealingDiceCount(spell: MageWarsConfigSpellCard): number | undefined {
    const healingText = [spell.rulesText, spell.attackOrTraitLine]
        .filter(Boolean)
        .join('；');
    const match = /投掷\s*(\d+)\s*颗?攻击骰/.exec(healingText);
    return match ? Number(match[1]) : undefined;
}

export function parseMageWarsDirectDamageDiceCount(spell: MageWarsConfigSpellCard): number | undefined {
    const text = [spell.rulesText, spell.attackOrTraitLine]
        .filter(Boolean)
        .join('；');
    const match = /受到\s*(\d+)\s*颗?攻击骰子的直接伤害/.exec(text);
    return match ? Number(match[1]) : undefined;
}

function uniqMageWarsDamageTypes(damageTypes: Iterable<MageWarsDamageType>): MageWarsDamageType[] {
    return [...new Set(damageTypes)];
}

export function parseMageWarsDamageTypesFromText(text: string | undefined): MageWarsDamageType[] {
    if (!text) return [];
    const damageTypes = MAGE_WARS_DAMAGE_TYPES.filter((damageType) => text.includes(damageType));
    return text.includes('以太') || text.includes('aether')
        ? uniqMageWarsDamageTypes([...damageTypes, 'aether'])
        : damageTypes;
}

export function resolveMageWarsSpellAttackDamageTypes(spell: MageWarsConfigSpellCard): MageWarsDamageType[] {
    return uniqMageWarsDamageTypes([
        ...parseMageWarsDamageTypesFromText(spell.typeLine),
        ...parseMageWarsDamageTypesFromText(spell.attackOrTraitLine),
    ]);
}

function resolveMageWarsDamageTypeCarrierText(target: MageWarsDamageTypeAdjustmentCarrier): string {
    return [target.typeLine, target.schoolLine, target.attackOrTraitLine, target.rulesText]
        .filter(Boolean)
        .join('；');
}

export function resolveMageWarsDamageTypeImmunity(
    attackDamageTypes: readonly MageWarsDamageType[],
    target: MageWarsDamageTypeAdjustmentCarrier,
): MageWarsDamageTypeImmunity {
    const targetText = resolveMageWarsDamageTypeCarrierText(target);
    if (!targetText || attackDamageTypes.length === 0) {
        return { immune: false, matchedTypes: [] };
    }

    const matchedTypes = attackDamageTypes.filter((damageType) => (
        new RegExp(`${damageType}\\s*免疫`).test(targetText)
    ));
    return {
        immune: matchedTypes.length > 0,
        matchedTypes: uniqMageWarsDamageTypes(matchedTypes),
    };
}

export function resolveMageWarsDamageTypeAdjustment(
    attackDamageTypes: readonly MageWarsDamageType[],
    target: MageWarsDamageTypeAdjustmentCarrier,
): MageWarsDamageTypeAdjustment {
    const targetText = resolveMageWarsDamageTypeCarrierText(target);
    if (!targetText || attackDamageTypes.length === 0) {
        return { attackDiceModifier: 0, effectDieModifier: 0, matchedTypes: [] };
    }

    let modifier = 0;
    const matchedTypes: MageWarsDamageType[] = [];
    for (const damageType of attackDamageTypes) {
        const pattern = new RegExp(`${damageType}\\s*([+-])\\s*(\\d+)`, 'g');
        for (const match of targetText.matchAll(pattern)) {
            const value = Number(match[2]);
            if (!Number.isFinite(value) || value <= 0) continue;
            modifier += match[1] === '-' ? -value : value;
            matchedTypes.push(damageType);
        }
    }

    return {
        attackDiceModifier: modifier,
        effectDieModifier: modifier,
        matchedTypes: uniqMageWarsDamageTypes(matchedTypes),
    };
}

export function resolveMageWarsModifiedAttackDiceCount(
    baseDiceCount: number,
    adjustment: Pick<MageWarsDamageTypeAdjustment, 'attackDiceModifier'>,
): number {
    return Math.max(1, baseDiceCount + adjustment.attackDiceModifier);
}

export function isMageWarsLivingArenaObject(object: MageWarsArenaObjectState): boolean {
    if (object.kind !== 'creature') return false;
    return !isMageWarsNonlivingArenaObject(object);
}

export function isMageWarsBanishedArenaObject(object: MageWarsArenaObjectState): boolean {
    return object.banished !== undefined;
}

export function isMageWarsNonlivingArenaObject(object: MageWarsArenaObjectState): boolean {
    if (object.kind !== 'creature') return false;
    const rulesText = [object.typeLine, object.attackOrTraitLine, object.rulesText].filter(Boolean).join('；');
    return isMageWarsIncorporealObject(object) || rulesText.includes('非活体');
}

export function isMageWarsUncontainableArenaObject(object: MageWarsArenaObjectState): boolean {
    if (object.kind !== 'creature') return false;
    const rulesText = [object.typeLine, object.attackOrTraitLine, object.rulesText].filter(Boolean).join('；');
    return isMageWarsIncorporealObject(object) || rulesText.includes('不羁');
}

type EnchantmentHost = MageWarsArenaObjectState | MageWarsPlayerState;

function resolveMageWarsVisibleEnchantmentsAttachedToObject(
    core: MageWarsCore,
    host: EnchantmentHost | string,
): MageWarsArenaObjectState[] {
    return Object.values(core.objects).filter((candidate) => (
        isMageWarsVisibleEnchantmentArenaObject(candidate)
        && (typeof host === 'string' ? candidate.anchoredToObjectId === host
            : 'mageZoneId' in host ? candidate.anchoredToPlayerId === host.id : candidate.anchoredToObjectId === host.id)
    ));
}

export function resolveMageWarsToxinEnchantmentsAttachedToObject(
    core: MageWarsCore,
    host: EnchantmentHost | string,
): MageWarsArenaObjectState[] {
    return resolveMageWarsVisibleEnchantmentsAttachedToObject(core, host)
        .filter(isMageWarsToxinEnchantmentArenaObject);
}

export function resolveMageWarsEnchantmentsAttachedToObject(
    core: MageWarsCore,
    host: EnchantmentHost | string,
): MageWarsArenaObjectState[] {
    return Object.values(core.objects).filter((candidate) => (
        candidate.kind === 'enchantment'
        && (typeof host === 'string' ? candidate.anchoredToObjectId === host
            : 'mageZoneId' in host ? candidate.anchoredToPlayerId === host.id : candidate.anchoredToObjectId === host.id)
    ));
}

export function resolveMageWarsHiddenResponseEnchantmentsAttachedToObject(
    core: MageWarsCore,
    objectId: string,
): MageWarsArenaObjectState[] {
    return Object.values(core.objects).filter((candidate) => (
        candidate.kind === 'enchantment'
        && candidate.revealed !== true
        && candidate.anchoredToObjectId === objectId
        && isMageWarsHiddenResponseEnchantmentSpell(
            getMageWarsSpellCardFromConfig(candidate.sourceSpellCardId) as MageWarsConfigSpellCard,
        )
    ));
}

export function resolveMageWarsHiddenResponseEnchantmentsAttachedToPlayer(
    core: MageWarsCore,
    playerId: PlayerId,
): MageWarsArenaObjectState[] {
    return Object.values(core.objects).filter((candidate) => (
        candidate.kind === 'enchantment'
        && candidate.revealed !== true
        && candidate.anchoredToPlayerId === playerId
        && isMageWarsHiddenResponseEnchantmentSpell(
            getMageWarsSpellCardFromConfig(candidate.sourceSpellCardId) as MageWarsConfigSpellCard,
        )
    ));
}

function resolveMageWarsVisibleEnchantmentsAttachedToZone(
    core: MageWarsCore,
    zoneId: ArenaZoneId,
): MageWarsArenaObjectState[] {
    return Object.values(core.objects).filter((candidate) => (
        isMageWarsVisibleEnchantmentArenaObject(candidate)
        && candidate.anchoredToZoneId === zoneId
    ));
}

function resolveMageWarsVisibleAreaConjurationsAttachedToZone(
    core: MageWarsCore,
    zoneId: ArenaZoneId,
): MageWarsArenaObjectState[] {
    return Object.values(core.objects).filter((candidate) => (
        candidate.kind === 'conjuration'
        && candidate.anchoredToZoneId === zoneId
        && getMageWarsSpellCardFromConfig(candidate.sourceSpellCardId)?.semantics?.abilityKind
            === 'visible-area-conjuration'
    ));
}

export function isMageWarsPentagramArenaObject(object: MageWarsArenaObjectState): boolean {
    return object.kind === 'conjuration' && object.sourceSpellCardId === 2209;
}


function resolveMageWarsVisibleObjectEnchantmentSemantics(
    object: MageWarsArenaObjectState,
): MageWarsConfigSpellSemantics | undefined {
    const semantics = getMageWarsSpellCardFromConfig(object.sourceSpellCardId)?.semantics;
    return semantics?.abilityKind === 'visible-object-enchantment' ? semantics : undefined;
}

function resolveMageWarsVisibleAreaEnchantmentSemantics(
    object: MageWarsArenaObjectState,
): MageWarsConfigSpellSemantics | undefined {
    const semantics = getMageWarsSpellCardFromConfig(object.sourceSpellCardId)?.semantics;
    return semantics?.abilityKind === 'visible-area-enchantment' ? semantics : undefined;
}

export function resolveMageWarsAttachedVisibleEnchantmentUpkeepDirectDamage(
    core: MageWarsCore,
    object: EnchantmentHost,
): MageWarsObjectUpkeepDirectDamage[] {
    return resolveMageWarsVisibleEnchantmentsAttachedToObject(core, object)
        .flatMap((enchantment) => (
            resolveMageWarsVisibleObjectEnchantmentSemantics(enchantment)?.upkeepEffects
                ?.filter((effect) => effect.kind === 'direct-damage')
                .map((effect) => ({
                    sourceObjectId: enchantment.id,
                    sourceSpellCardId: enchantment.sourceSpellCardId,
                    ownerId: enchantment.ownerId,
                    effect,
                }))
            ?? []
        ));
}

export function resolveMageWarsEquipmentUpkeepDirectDamage(
    core: MageWarsCore,
    object: EnchantmentHost,
): MageWarsEquipmentUpkeepDirectDamage[] {
    if ('kind' in object && (object.kind !== 'creature' || isMageWarsBanishedArenaObject(object))) return [];

    const equipmentSources = Object.values(core.objects)
        .filter((equipment) => (
            isMageWarsEquipmentAttachedToMage(core, equipment)
            && equipment.anchoredToPlayerId === equipment.ownerId
        ))
        .sort((left, right) => (
            (left.createdAtSequence ?? Number.MAX_SAFE_INTEGER) - (right.createdAtSequence ?? Number.MAX_SAFE_INTEGER)
            || left.id.localeCompare(right.id)
        ));

    return equipmentSources.flatMap((equipment) => {
        const hasControlledCurse = resolveMageWarsVisibleEnchantmentsAttachedToObject(core, object)
            .some((enchantment) => (
                enchantment.ownerId === equipment.ownerId
                && getMageWarsSpellCardFromConfig(enchantment.sourceSpellCardId)?.typeLine?.includes('诅咒') === true
            ));
        if (!hasControlledCurse) return [];

        return getMageWarsEquipmentTraitsFromConfig(equipment.sourceSpellCardId)?.upkeepEffects
            ?.filter((effect) => (
                effect.kind === 'direct-damage'
                && effect.target === 'creature-with-controlled-curse'
            ))
            .map((effect) => ({
                sourceObjectId: equipment.id,
                sourceSpellCardId: equipment.sourceSpellCardId,
                ownerId: equipment.ownerId,
                effect,
            }))
            ?? [];
    });
}

export function resolveMageWarsAttachedVisibleEnchantmentUpkeepManaCosts(
    core: MageWarsCore,
    object: MageWarsArenaObjectState,
): MageWarsObjectUpkeepManaCost[] {
    return resolveMageWarsVisibleEnchantmentsAttachedToObject(core, object.id)
        .flatMap((enchantment) => (
            resolveMageWarsVisibleObjectEnchantmentSemantics(enchantment)?.upkeepEffects
                ?.filter((effect) => effect.kind === 'mana-cost')
                .map((effect) => ({
                    sourceObjectId: enchantment.id,
                    sourceSpellCardId: enchantment.sourceSpellCardId,
                    amount: effect.amount,
                }))
            ?? []
        ));
}

export function parseMageWarsManaDrainDiceCount(spell: MageWarsConfigSpellCard): number | undefined {
    const text = [spell.rulesText, spell.attackOrTraitLine]
        .filter(Boolean)
        .join('；');
    const match = /投掷\s*(\d+)\s*颗?攻击骰/.exec(text);
    return match ? Number(match[1]) : undefined;
}

export function resolveMageWarsAttachedVisibleEnchantmentMovementDirectDamage(
    core: MageWarsCore,
    object: EnchantmentHost,
): MageWarsObjectMovementDirectDamage[] {
    return resolveMageWarsVisibleEnchantmentsAttachedToObject(core, object)
        .flatMap((enchantment) => (
            resolveMageWarsVisibleObjectEnchantmentSemantics(enchantment)?.movementEffects
                ?.filter((effect) => effect.kind === 'direct-damage')
                .map((effect) => ({
                    sourceObjectId: enchantment.id,
                    sourceSpellCardId: enchantment.sourceSpellCardId,
                    ownerId: enchantment.ownerId,
                    effect,
                }))
            ?? []
        ));
}

export function resolveMageWarsAttachedVisibleEnchantmentUpkeepHealTransfers(
    core: MageWarsCore,
    object: MageWarsArenaObjectState,
): MageWarsObjectUpkeepHealTransfer[] {
    return resolveMageWarsVisibleEnchantmentsAttachedToObject(core, object.id)
        .flatMap((enchantment) => (
            resolveMageWarsVisibleObjectEnchantmentSemantics(enchantment)?.upkeepEffects
                ?.filter((effect) => effect.kind === 'heal-controller-mage-transfer-damage')
                .map((effect) => ({
                    sourceObjectId: enchantment.id,
                    sourceSpellCardId: enchantment.sourceSpellCardId,
                    playerId: enchantment.ownerId,
                    maxHealing: effect.maxHealing,
                }))
            ?? []
        ));
}

export function resolveMageWarsObjectDeathMarkAttackDiceModifier(
    core: MageWarsCore,
    attacker: EnchantmentHost,
    target: EnchantmentHost,
): MageWarsDeathMarkAttackModifier {
    if (('kind' in attacker && attacker.kind !== 'creature') || ('kind' in target && target.kind !== 'creature')) {
        return { value: 0, sourceObjectIds: [] };
    }

    const availableSources = resolveMageWarsAttachedVisibleEnchantmentTraitSources(core, target, 'death-mark')
        .filter((source) => {
            const enchantment = core.objects[source.objectId];
            if (!enchantment) return false;
            if (enchantment.deathMarkRoundNumber !== core.turnNumber) return true;
            return !(enchantment.deathMarkAttackerObjectIdsThisRound ?? []).includes(attacker.id);
        });

    return {
        value: availableSources.reduce((total, source) => total + (source.value ?? 1), 0),
        sourceObjectIds: availableSources.map((source) => source.objectId),
    };
}

export function resolveMageWarsObjectAegisValue(
    core: MageWarsCore,
    target: EnchantmentHost,
): number {
    if ('kind' in target && !isMageWarsLivingArenaObject(target)) return 0;

    const printedAegis = 'kind' in target ? Number(/庇护(\d+)/.exec(target.attackOrTraitLine ?? '')?.[1] ?? 0) : 0;
    const attachedSources = resolveMageWarsAttachedVisibleEnchantmentTraitSources(core, target, 'aegis');
    const areaSources = resolveMageWarsVisibleEnchantmentsAttachedToZone(core, 'mageZoneId' in target ? target.mageZoneId : target.zoneId)
        .filter((enchantment) => enchantment.ownerId === ('mageZoneId' in target ? target.id : target.ownerId))
        .flatMap((enchantment) => (
            resolveMageWarsVisibleAreaEnchantmentSemantics(enchantment)?.grants
                ?.filter((grant) => grant.trait === 'aegis')
                .map((grant) => ({ objectId: enchantment.id, value: grant.value }))
            ?? []
        ));

    return [...attachedSources, ...areaSources]
        .reduce((highest, source) => Math.max(highest, source.value ?? 1), printedAegis);
}

export function resolveMageWarsObjectAegisAttackDiceModifier(
    core: MageWarsCore,
    target: EnchantmentHost,
): number {
    return -resolveMageWarsObjectAegisValue(core, target);
}

function resolveMageWarsAttachedVisibleEnchantmentModifierSources(
    core: MageWarsCore,
    object: EnchantmentHost,
    stat: MageWarsConfigSpellContinuousModifierStat,
): Array<{ objectId: string; value: number }> {
    return resolveMageWarsVisibleEnchantmentsAttachedToObject(core, object)
        .flatMap((enchantment) => (
            resolveMageWarsVisibleObjectEnchantmentSemantics(enchantment)?.continuousModifiers
                ?.filter((modifier) => modifier.stat === stat && modifier.operation === 'add')
                .map((modifier) => ({ objectId: enchantment.id, value: modifier.value }))
            ?? []
        ))
}

export function resolveMageWarsAttachedVisibleEnchantmentModifierValue(
    core: MageWarsCore,
    object: EnchantmentHost,
    stat: MageWarsConfigSpellContinuousModifierStat,
): number {
    return resolveMageWarsAttachedVisibleEnchantmentModifierSources(core, object, stat)
        .reduce((total, source) => total + source.value, 0);
}

export function resolveMageWarsMageMeleeModifier(core: MageWarsCore, mage: MageWarsPlayerState): number {
    const trained = mage.mageId === MAGE_IDS.BEASTMASTER_APPRENTICE || mage.mageId === MAGE_IDS.WARLOCK_APPRENTICE;
    return (trained ? 1 : 0) + getTemporaryMeleeDiceModifier(mage) + resolveMageWarsAttachedVisibleEnchantmentModifierValue(core, mage, 'meleeDice')
        + (hasTemporaryMovedThisAction(mage) ? getTemporaryChargeDiceModifier(mage) : 0);
}

export function resolveMageWarsBasicMeleeDice(
    core: MageWarsCore, attacker: MageWarsPlayerState, defender: EnchantmentHost,
): number {
    return resolveMageWarsModifiedAttackDiceCount(attacker.baseMeleeDice + resolveMageWarsWeakAttackDiceModifier(attacker), {
        attackDiceModifier: resolveMageWarsMageMeleeModifier(core, attacker)
            + resolveMageWarsObjectAttackDiceModifier(core, attacker).value
            + resolveMageWarsObjectDeathMarkAttackDiceModifier(core, attacker, defender).value
            + resolveMageWarsObjectAegisAttackDiceModifier(core, defender),
    });
}

export function resolveMageWarsObjectAttackDiceModifier(
    core: MageWarsCore,
    object: EnchantmentHost,
): MageWarsAttackDiceModifier {
    if ('kind' in object && object.kind !== 'creature') return { value: 0, sourceObjectIds: [] };
    const sources = resolveMageWarsAttachedVisibleEnchantmentModifierSources(core, object, 'attackDice');
    return {
        value: sources.reduce((total, source) => total + source.value, 0),
        sourceObjectIds: sources.map((source) => source.objectId),
    };
}

export function resolveMageWarsObjectRangedDiceModifier(
    core: MageWarsCore,
    object: EnchantmentHost,
): MageWarsAttackDiceModifier {
    if ('kind' in object && object.kind !== 'creature') return { value: 0, sourceObjectIds: [] };
    const sources = resolveMageWarsAttachedVisibleEnchantmentModifierSources(core, object, 'rangedDice');
    return {
        value: sources.reduce((total, source) => total + source.value, 0),
        sourceObjectIds: sources.map((source) => source.objectId),
    };
}

export function resolveMageWarsAttachedVisibleEnchantmentTraitSources(
    core: MageWarsCore,
    object: EnchantmentHost,
    trait: MageWarsConfigSpellGrantedTraitId,
): Array<{
    objectId: string;
    value?: number;
    createdAtSequence?: number;
    createdAtTimestamp?: number;
}> {
    return resolveMageWarsVisibleEnchantmentsAttachedToObject(core, object)
        .flatMap((enchantment) => (
            resolveMageWarsVisibleObjectEnchantmentSemantics(enchantment)?.grants
                ?.filter((grant) => grant.trait === trait)
                .map((grant) => ({
                    objectId: enchantment.id,
                    value: grant.value,
                    createdAtSequence: enchantment.createdAtSequence,
                    createdAtTimestamp: enchantment.createdAtTimestamp,
                }))
            ?? []
        ));
}

export function resolveMageWarsObjectLimitedLifeSources(
    core: MageWarsCore,
    object: EnchantmentHost,
): Array<{ objectId: string; createdAtSequence?: number; createdAtTimestamp?: number }> {
    return resolveMageWarsAttachedVisibleEnchantmentTraitSources(core, object, 'limited-life')
        .map((source) => ({
            objectId: source.objectId,
            createdAtSequence: source.createdAtSequence,
            createdAtTimestamp: source.createdAtTimestamp,
        }));
}

export function isMageWarsLimitedLifeArenaObject(
    core: MageWarsCore,
    object: EnchantmentHost,
): boolean {
    return ('kind' in object && isMageWarsNonlivingArenaObject(object))
        || resolveMageWarsObjectLimitedLifeSources(core, object).length > 0;
}

// 规则书第 46 页。治疗骰结果、可实际移除的伤害量分开，后者驱动伤害转移。
export function actualMageWarsHealing(core: MageWarsCore, host: EnchantmentHost, rolled: number) {
    return ('mageZoneId' in host && host.defeated) || isMageWarsLimitedLifeArenaObject(core, host)
        ? 0 : Math.min(host.damage, rolled);
}

export function resolveMageWarsObjectMentalCalmSources(
    core: MageWarsCore,
    object: MageWarsArenaObjectState,
): MageWarsMentalCalmSource[] {
    if (object.kind !== 'creature') return [];

    return resolveMageWarsAttachedVisibleEnchantmentTraitSources(core, object, 'mental-calm')
        .filter((source) => {
            const enchantment = core.objects[source.objectId];
            if (!enchantment || source.value === undefined || source.value <= 0) return false;
            if (enchantment.mentalCalmRoundNumber !== core.turnNumber) return true;
            return !(enchantment.mentalCalmAttackerObjectIdsThisRound ?? []).includes(object.id);
        })
        .map((source) => ({ objectId: source.objectId, value: source.value ?? 0 }));
}

export function resolveMageWarsObjectMeleeAttackManaTaxSources(
    core: MageWarsCore,
    attacker: EnchantmentHost,
    targetPlayerId: PlayerId | undefined,
    attackProfile: Pick<MageWarsObjectAttackProfile, 'rangeKind'>,
    isCounterstrike = false,
): MageWarsMeleeAttackManaTaxSource[] {
    if (
        !targetPlayerId
        || ('kind' in attacker && attacker.kind !== 'creature' && attacker.kind !== 'equipment')
        || attackProfile.rangeKind !== 'melee'
    ) return [];

    const actorId = 'kind' in attacker && attacker.kind === 'equipment' ? attacker.ownerId : attacker.id;
    return Object.values(core.objects)
        .filter((equipment) => (
            equipment.kind === 'equipment'
            && equipment.anchoredToPlayerId === targetPlayerId
            && equipment.combatTraitsSource === 'config'
            && isMageWarsEquipmentAttachedToMage(core, equipment)
        ))
        .flatMap((equipment) => {
            const tax = getMageWarsCombatTraitsFromConfig(equipment.sourceSpellCardId)?.meleeAttackManaTax;
            if (!tax || (isCounterstrike && tax.excludeCounterstrike)) return [];

            const alreadyTriggered = tax.oncePerAttackerPerRound
                && equipment.meleeAttackManaTaxRoundNumber === core.turnNumber
                && (equipment.meleeAttackManaTaxAttackerObjectIdsThisRound ?? []).includes(actorId);
            if (alreadyTriggered) return [];

            return [{
                objectId: equipment.id,
                sourceSpellCardId: equipment.sourceSpellCardId,
                value: tax.amount,
            }];
        });
}

export function resolveMageWarsDamageBarrierSource(
    core: MageWarsCore,
    targetPlayerId: PlayerId,
    attackerId: string,
    targetObjectId?: string,
): MageWarsDamageBarrierSource | undefined {
    if (targetObjectId) {
        return resolveMageWarsVisibleEnchantmentsAttachedToObject(core, targetObjectId)
            .map((enchantment) => {
                const damageBarrier = getMageWarsCombatTraitsFromConfig(enchantment.sourceSpellCardId)?.damageBarrier;
                if (!damageBarrier) return undefined;

                const alreadyTriggered = damageBarrier.oncePerAttackerPerRound
                    && enchantment.damageBarrierRoundNumber === core.turnNumber
                    && (enchantment.damageBarrierAttackerIdsThisRound ?? []).includes(attackerId);
                if (alreadyTriggered) return undefined;

                return {
                    ...damageBarrier,
                    objectId: enchantment.id,
                    sourceSpellCardId: enchantment.sourceSpellCardId,
                };
            })
            .find((source): source is MageWarsDamageBarrierSource => Boolean(source));
    }

    return Object.values(core.objects)
        .filter((equipment) => (
            equipment.kind === 'equipment'
            && equipment.anchoredToPlayerId === targetPlayerId
            && equipment.combatTraitsSource === 'config'
            && isMageWarsEquipmentAttachedToMage(core, equipment)
        ))
        .map((equipment) => {
            const damageBarrier = getMageWarsCombatTraitsFromConfig(equipment.sourceSpellCardId)?.damageBarrier;
            if (!damageBarrier) return undefined;

            const alreadyTriggered = damageBarrier.oncePerAttackerPerRound
                && equipment.damageBarrierRoundNumber === core.turnNumber
                && (equipment.damageBarrierAttackerIdsThisRound ?? []).includes(attackerId);
            if (alreadyTriggered) return undefined;

            return {
                ...damageBarrier,
                objectId: equipment.id,
                sourceSpellCardId: equipment.sourceSpellCardId,
            };
        })
        .find((source): source is MageWarsDamageBarrierSource => Boolean(source));
}

export function resolveMageWarsArenaObjectActiveTraitText(
    object: MageWarsArenaObjectState,
): string | undefined {
    const text = [
        object.typeLine,
        object.attackOrTraitLine,
        object.rulesText,
    ]
        .filter((part): part is string => Boolean(part))
        .join('；');
    return text.length > 0 ? text : undefined;
}

export function resolveMageWarsObjectEffectiveLife(
    core: MageWarsCore,
    object: EnchantmentHost,
): number {
    const effects = resolveMageWarsVisibleEnchantmentsAttachedToObject(core, object)
        .flatMap((enchantment, index) => {
            const semantics = resolveMageWarsVisibleObjectEnchantmentSemantics(enchantment);
            if (!semantics) return [];
            const limitedLife = semantics.grants?.some((grant) => grant.trait === 'limited-life') === true;
            const lifeModifiers = semantics.continuousModifiers
                ?.filter((modifier) => modifier.stat === 'life' && modifier.operation === 'add')
                .map((modifier) => ({
                    kind: 'life-modifier' as const,
                    value: modifier.value,
                    createdAtSequence: enchantment.createdAtSequence ?? 0,
                    createdAtTimestamp: enchantment.createdAtTimestamp ?? 0,
                    index,
                }))
                ?? [];
            return [
                ...(limitedLife
                    ? [{
                        kind: 'limited-life' as const,
                        value: 0,
                        createdAtSequence: enchantment.createdAtSequence ?? 0,
                        createdAtTimestamp: enchantment.createdAtTimestamp ?? 0,
                        index,
                    }]
                    : []),
                ...lifeModifiers,
            ];
        })
        .sort((left, right) => (
            left.createdAtSequence - right.createdAtSequence
            || left.createdAtTimestamp - right.createdAtTimestamp
            || left.index - right.index
        ));

    let effectiveLife = object.life + ('kind' in object ? object.bond?.bonusLife ?? 0 : 0);
    let limitedLifeActive = false;
    for (const effect of effects) {
        if (effect.kind === 'limited-life') {
            limitedLifeActive = true;
            continue;
        }
        if (!limitedLifeActive) effectiveLife += effect.value;
    }
    return effectiveLife;
}

export function resolveMageWarsObjectChanneling(
    core: MageWarsCore,
    object: MageWarsArenaObjectState,
): number {
    const baseChanneling = object.spellcastingSource?.channeling ?? 0;
    if (baseChanneling <= 0) return 0;

    const grantedChanneling = resolveMageWarsAttachedVisibleEnchantmentTraitSources(
        core,
        object,
        'channeling',
    ).reduce((total, source) => total + (source.value ?? 1), 0);
    return baseChanneling + grantedChanneling;
}

export function resolveMageWarsPlayerChanneling(
    core: MageWarsCore,
    playerId: PlayerId,
): number {
    const player = core.players[playerId];
    if (!player) return 0;

    const grantedChanneling = Object.values(core.objects)
        .filter((object) => (
            object.kind === 'conjuration'
            && (
                object.anchoredToPlayerId === playerId
                || (object.ownerId === playerId && object.anchoredToPlayerId === undefined)
            )
        ))
        .flatMap((object) => {
            const semantics = getMageWarsSpellCardFromConfig(object.sourceSpellCardId)?.semantics;
            return semantics?.abilityKind === 'visible-area-conjuration'
                ? semantics.grants?.filter((grant) => grant.trait === 'channeling') ?? []
                : [];
        })
        .reduce((total, grant) => total + (grant.value ?? 1), 0);

    const equipmentChanneling = Object.values(core.objects)
        .filter((object) => (
            object.kind === 'equipment'
            && object.anchoredToPlayerId === playerId
            && isMageWarsEquipmentAttachedToMage(core, object)
        ))
        .reduce((total, object) => (
            total + (getMageWarsEquipmentTraitsFromConfig(object.sourceSpellCardId)?.channeling ?? 0)
        ), 0);

    const enchantmentChanneling = resolveMageWarsAttachedVisibleEnchantmentTraitSources(core, player, 'channeling')
        .reduce((total, grant) => total + (grant.value ?? 1), 0);
    return player.channeling + grantedChanneling + equipmentChanneling + enchantmentChanneling;
}

function redclawBonus(core: MageWarsCore, target: MageWarsArenaObjectState): number {
    if (target.kind !== 'creature' || !target.typeLine?.includes('犬科')) return 0;
    return Object.values(core.objects).some(source => source.sourceSpellCardId === 2806
        && source.id !== target.id && source.kind === 'creature' && !isMageWarsBanishedArenaObject(source)
        && source.zoneId === target.zoneId && source.ownerId === target.ownerId) ? 1 : 0;
}

export function resolveMageWarsObjectEffectiveArmor(
    core: MageWarsCore,
    object: MageWarsArenaObjectState,
): number {
    if (isMageWarsIncorporealObject(object)) return 0;
    return object.armor + (object.armorMarkers ?? 0) + (object.bond?.kind === 'pet' ? 1 : 0)
        + redclawBonus(core, object)
        + getTemporaryArmorModifier(object)
        + resolveMageWarsAttachedVisibleEnchantmentModifierValue(core, object, 'armor');
}

export function isMageWarsSlowArenaObject(core: MageWarsCore, object: EnchantmentHost): boolean {
    if ('mageZoneId' in object) return !!core && resolveMageWarsAttachedVisibleEnchantmentTraitSources(core, object, 'slow').length > 0;
    if (object.kind !== 'creature') return false;
    const rulesText = resolveMageWarsArenaObjectActiveTraitText(object) ?? '';
    return rulesText.includes('迟缓')
        || resolveMageWarsAttachedVisibleEnchantmentTraitSources(core, object, 'slow').length > 0;
}

export function isMageWarsSwiftArenaObject(
    object: EnchantmentHost,
    core?: MageWarsCore,
): boolean {
    if ('mageZoneId' in object) return !!core && resolveMageWarsAttachedVisibleEnchantmentTraitSources(core, object, 'swift').length > 0;
    if (object.kind !== 'creature') return false;
    const rulesText = object.attackOrTraitLine ?? '';
    return rulesText.includes('迅捷')
        || (core ? resolveMageWarsAttachedVisibleEnchantmentTraitSources(core, object, 'swift').length > 0 : false);
}

export function isMageWarsElusiveArenaObject(
    object: EnchantmentHost,
    core?: MageWarsCore,
): boolean {
    if ('mageZoneId' in object) return hasTemporaryElusive(object) || !!core && resolveMageWarsAttachedVisibleEnchantmentTraitSources(core, object, 'elusive').length > 0;
    if (object.kind !== 'creature') return false;
    const rulesText = [object.typeLine, object.attackOrTraitLine, object.rulesText].filter(Boolean).join('；');
    return rulesText.includes('遁逸')
        || hasTemporaryElusive(object)
        || (core ? resolveMageWarsAttachedVisibleEnchantmentTraitSources(core, object, 'elusive').length > 0 : false);
}

export function isMageWarsLegendarySpell(spell: Pick<MageWarsConfigSpellCard, 'attackOrTraitLine' | 'rulesText'>): boolean {
    const rulesText = [spell.attackOrTraitLine, spell.rulesText].filter(Boolean).join('；');
    return rulesText.includes('传奇');
}

export function isMageWarsLegendarySpellObjectInPlay(
    core: MageWarsCore,
    spell: Pick<MageWarsConfigSpellCard, 'spellCardId' | 'name' | 'attackOrTraitLine' | 'rulesText'>,
): boolean {
    if (!isMageWarsLegendarySpell(spell)) return false;
    return Object.values(core.objects).some((object) => (
        object.sourceSpellCardId === spell.spellCardId || object.name === spell.name
    ));
}

function resolveMageWarsAnimalTotemGrantSources(
    core: MageWarsCore,
    object: MageWarsArenaObjectState,
    trait: MageWarsConfigSpellGrantedTraitId,
): Array<{
    objectId: string;
    value?: number;
    createdAtSequence?: number;
    createdAtTimestamp?: number;
}> {
    if (object.kind !== 'creature') return [];

    return Object.values(core.objects)
        .filter(source => source.kind === 'conjuration' && !isMageWarsBanishedArenaObject(source)
            && (source.sourceSpellCardId === 2206 || source.sourceSpellCardId === 2207))
        .flatMap((source) => (
            getMageWarsSpellCardFromConfig(source.sourceSpellCardId)?.semantics?.grants
                ?.filter((grant) => grant.trait === trait)
                .map((grant) => ({
                    objectId: source.id,
                    value: grant.value,
                    createdAtSequence: source.createdAtSequence,
                    createdAtTimestamp: source.createdAtTimestamp,
                }))
            ?? []
        ));
}

export function resolveMageWarsAreaConjurationUpkeepDirectDamage(
    core: MageWarsCore,
    object: EnchantmentHost,
): MageWarsAreaConjurationUpkeepDirectDamage[] {
    if ('kind' in object && !isMageWarsLivingArenaObject(object)) return [];

    const zoneId = 'mageZoneId' in object ? object.mageZoneId : object.zoneId;
    const auras = Object.values(core.objects).filter(source => source.kind === 'creature'
        && source.zoneId === zoneId && !isMageWarsBanishedArenaObject(source)
        && getMageWarsSpellCardFromConfig(source.sourceSpellCardId)?.semantics?.abilityKind === 'creature-aura');
    return [...auras, ...resolveMageWarsVisibleAreaConjurationsAttachedToZone(core, zoneId)]
        .flatMap((source) => (
            getMageWarsSpellCardFromConfig(source.sourceSpellCardId)?.semantics?.upkeepEffects
                ?.filter((effect) => effect.kind === 'direct-damage')
                .map((effect) => ({
                    sourceObjectId: source.id,
                    sourceSpellCardId: source.sourceSpellCardId,
                    ownerId: source.ownerId,
                    effect,
                }))
            ?? []
        ));
}

export function resolveMageWarsObjectMovementRestrictionSources(
    core: MageWarsCore,
    object: MageWarsArenaObjectState,
): MageWarsObjectMovementRestrictionSource[] {
    if (!isMageWarsLivingArenaObject(object)) return [];

    return resolveMageWarsVisibleAreaConjurationsAttachedToZone(core, object.zoneId)
        .flatMap((source) => (
            getMageWarsSpellCardFromConfig(source.sourceSpellCardId)?.semantics?.movementRestrictions
                ?.filter((restriction) => restriction.kind === 'max-movement-actions-per-turn')
                .map((restriction) => ({
                    objectId: source.id,
                    sourceSpellCardId: source.sourceSpellCardId,
                    maxActions: restriction.maxActions,
                    createdAtSequence: source.createdAtSequence,
                    createdAtTimestamp: source.createdAtTimestamp,
                }))
            ?? []
        ));
}

export function resolveMageWarsZoneMaxMovementActionsPerTurn(
    core: MageWarsCore,
    zoneId: ArenaZoneId,
): number | undefined {
    const maxActions = resolveMageWarsVisibleAreaConjurationsAttachedToZone(core, zoneId)
        .flatMap((source) => (
            getMageWarsSpellCardFromConfig(source.sourceSpellCardId)?.semantics?.movementRestrictions
                ?.filter((restriction) => restriction.kind === 'max-movement-actions-per-turn')
                .map((restriction) => restriction.maxActions)
            ?? []
        ));
    return maxActions.length > 0 ? Math.min(...maxActions) : undefined;
}

export function resolveMageWarsObjectMaxMovementActionsPerTurn(
    core: MageWarsCore,
    object: EnchantmentHost,
): number | undefined {
    if ('kind' in object && !isMageWarsLivingArenaObject(object)) return 2;
    const limits = [
        2, object.movementActionsLimitThisTurn,
        resolveMageWarsZoneMaxMovementActionsPerTurn(core, 'kind' in object ? object.zoneId : object.mageZoneId),
    ].filter((value): value is number => value !== undefined);
    return limits.length > 0 ? Math.min(...limits) : undefined;
}

export function isMageWarsObjectMovementLimitReached(
    core: MageWarsCore,
    object: EnchantmentHost,
): boolean {
    const maxActions = resolveMageWarsObjectMaxMovementActionsPerTurn(core, object);
    return maxActions !== undefined
        && (object.movementActionsUsedThisTurn ?? 0) >= maxActions;
}

export function canMageWarsObjectContinueMovement(core: MageWarsCore, object: MageWarsArenaObjectState): boolean {
    return (object.actionReady || hasTemporaryQuickActionAfterMove(object))
        && !hasTemporaryHinderedThisAction(object)
        && !isMageWarsObjectMovementLimitReached(core, object);
}

export function isMageWarsCorporealCreatureArenaObject(object: MageWarsArenaObjectState): boolean {
    if (object.kind !== 'creature') return false;
    return !isMageWarsIncorporealObject(object);
}

export function isMageWarsIncorporealObject(object: MageWarsArenaObjectState): boolean {
    return /(?:^|[；·、])虚体(?:[；·、]|$)/.test(object.attackOrTraitLine ?? '');
}

export function isMageWarsMentalImmuneArenaObject(object: MageWarsArenaObjectState): boolean {
    const rulesText = [object.typeLine, object.attackOrTraitLine, object.rulesText].filter(Boolean).join('；');
    return rulesText.includes('精神免疫');
}

export function isMageWarsFearHelmetArenaObject(object: MageWarsArenaObjectState): boolean {
    return object.kind === 'equipment' && object.sourceSpellCardId === 3720;
}

export function resolveMageWarsFearHelmetForMage(
    core: MageWarsCore,
    playerId: PlayerId,
): MageWarsArenaObjectState | undefined {
    return Object.values(core.objects)
        .filter((object) => (
            isMageWarsFearHelmetArenaObject(object)
            && object.anchoredToPlayerId === playerId
        ))
        .sort((left, right) => (
            (left.createdAtSequence ?? Number.MAX_SAFE_INTEGER) - (right.createdAtSequence ?? Number.MAX_SAFE_INTEGER)
            || left.id.localeCompare(right.id)
        ))[0];
}

export function isMageWarsFearHelmetAttackBlocked(
    core: MageWarsCore,
    targetPlayerId: PlayerId,
    attackerObjectId: string,
): boolean {
    const helmet = resolveMageWarsFearHelmetForMage(core, targetPlayerId);
    const source = core.objects[attackerObjectId];
    const actorId = source?.kind === 'equipment' ? source.anchoredToPlayerId : attackerObjectId;
    return actorId !== undefined && helmet?.fearHelmetRoundNumber === core.turnNumber
        && helmet.fearHelmetAttackerObjectIdsThisRound?.includes(actorId) === true;
}

export function isMageWarsFearHelmetImmuneAttacker(object: MageWarsArenaObjectState): boolean {
    return isMageWarsNonlivingArenaObject(object) || isMageWarsMentalImmuneArenaObject(object);
}

export function isMageWarsAnimalArenaObject(object: MageWarsArenaObjectState): boolean {
    if (object.kind !== 'creature') return false;
    const rulesText = [object.typeLine, object.attackOrTraitLine, object.rulesText].filter(Boolean).join('；');
    return rulesText.includes('动物');
}

export function isMageWarsSleepSpellTarget(object: MageWarsArenaObjectState): boolean {
    return isMageWarsLivingArenaObject(object) && !isMageWarsMentalImmuneArenaObject(object);
}

export function resolveMageWarsArenaObjectSourceLevel(object: MageWarsArenaObjectState): number | undefined {
    const sourceSpell = getMageWarsSpellCardFromConfig(object.sourceSpellCardId);
    const level = sourceSpell?.level;
    if (!Number.isInteger(level) || level === undefined || level <= 0) return undefined;
    return level;
}

export function resolveMageWarsSleepSpellManaCostForTarget(object: MageWarsArenaObjectState): number | undefined {
    const level = resolveMageWarsArenaObjectSourceLevel(object);
    if (level === undefined) return undefined;
    if (level <= 3) return level + 3;
    return 6 + ((level - 3) * 2);
}

export function resolveMageWarsRouseTheBeastManaCostForTarget(object: MageWarsArenaObjectState): number | undefined {
    return resolveMageWarsArenaObjectSourceLevel(object);
}

export function resolveMageWarsResurrectionManaCostForTarget(
    spell: Pick<MageWarsConfigSpellCard, 'manaCost' | 'level'>,
): number | undefined {
    if (!Number.isInteger(spell.manaCost) || !Number.isInteger(spell.level)) return undefined;
    if ((spell.manaCost ?? 0) < 0 || (spell.level ?? 0) < 0) return undefined;
    return (spell.manaCost ?? 0) + (spell.level ?? 0);
}

export function isMageWarsRouseTheBeastTarget(
    core: MageWarsCore,
    object: MageWarsArenaObjectState,
): boolean {
    return object.kind === 'creature'
        && isMageWarsLivingArenaObject(object)
        && object.summonedTurnNumber === core.turnNumber
        && object.rousedBySpellTurnNumber !== core.turnNumber;
}

export function isMageWarsEquipmentArenaObject(object: MageWarsArenaObjectState): boolean {
    return object.kind === 'equipment';
}

export function isMageWarsEquipmentAttachedToMage(
    core: MageWarsCore,
    object: MageWarsArenaObjectState,
): boolean {
    return isMageWarsEquipmentArenaObject(object)
        && object.anchoredToPlayerId !== undefined
        && core.players[object.anchoredToPlayerId] !== undefined;
}

export function resolveMageWarsAttachedEquipmentZoneId(
    core: MageWarsCore,
    object: MageWarsArenaObjectState,
): ArenaZoneId | undefined {
    if (!isMageWarsEquipmentAttachedToMage(core, object) || !object.anchoredToPlayerId) return undefined;
    return core.players[object.anchoredToPlayerId]?.mageZoneId;
}

export function resolveMageWarsAttachedBeastStaff(
    core: MageWarsCore,
    playerId: PlayerId,
): MageWarsBeastStaffSource | undefined {
    return Object.values(core.objects)
        .filter((object) => (
            isMageWarsEquipmentArenaObject(object)
            && object.anchoredToPlayerId === playerId
            && object.combatTraitsSource === 'config'
        ))
        .map((object) => {
            const trait = getMageWarsCombatTraitsFromConfig(object.sourceSpellCardId)?.beastStaff;
            return trait?.abilityId === MAGE_WARS_OBJECT_ABILITY_IDS.BEAST_STAFF
                ? { object, trait }
                : undefined;
        })
        .find((source): source is MageWarsBeastStaffSource => source !== undefined);
}

export function resolveMageWarsAttachedElementalStaff(
    core: MageWarsCore,
    playerId: PlayerId,
): MageWarsElementalStaffSource | undefined {
    const source = resolveMageWarsAttachedSpellBindingStaff(core, playerId, 3716);
    return source ? { object: source.object } : undefined;
}

export function resolveMageWarsAttachedSpellBindingStaff(
    core: MageWarsCore,
    playerId: PlayerId,
    sourceSpellCardId: number,
): MageWarsSpellBindingStaffSource | undefined {
    const object = Object.values(core.objects).find((candidate) => (
        isMageWarsEquipmentArenaObject(candidate)
        && candidate.sourceSpellCardId === sourceSpellCardId
        && candidate.anchoredToPlayerId === playerId
        && isMageWarsEquipmentAttachedToMage(core, candidate)
    ));
    return object ? { object } : undefined;
}

export function resolveMageWarsObjectAbilityActionTrack(
    phase: MageWarsPhase,
    actionSpeed: MageWarsConfigSpellCard['spellActionSpeed'],
): 'quickcast' | 'action' | undefined {
    if (phase === 'initiativeQuickcast' || phase === 'finalQuickcast') {
        return actionSpeed === 'quick' ? 'quickcast' : undefined;
    }
    if (phase === 'creatureAction') return 'action';
    return undefined;
}

export function resolveMageWarsEquipmentManaCost(object: MageWarsArenaObjectState): number | undefined {
    if (!isMageWarsEquipmentArenaObject(object)) return undefined;
    const sourceSpell = getMageWarsSpellCardFromConfig(object.sourceSpellCardId);
    const manaCost = sourceSpell?.manaCost;
    return Number.isInteger(manaCost) && manaCost !== undefined && manaCost >= 0 ? manaCost : undefined;
}

export function resolveMageWarsExplodeManaCostForTarget(object: MageWarsArenaObjectState): number | undefined {
    const equipmentManaCost = resolveMageWarsEquipmentManaCost(object);
    return equipmentManaCost === undefined ? undefined : equipmentManaCost + 6;
}

export function isMageWarsVisibleEnchantmentArenaObject(object: MageWarsArenaObjectState): boolean {
    return object.kind === 'enchantment' && object.revealed === true;
}

export function isMageWarsHiddenEnchantmentArenaObject(object: MageWarsArenaObjectState): boolean {
    return object.kind === 'enchantment' && object.revealed !== true;
}

export function isMageWarsVisibleAttachedEnchantmentArenaObject(object: MageWarsArenaObjectState): boolean {
    return isMageWarsVisibleEnchantmentArenaObject(object)
        && (
            object.anchoredToPlayerId !== undefined
            || object.anchoredToObjectId !== undefined
            || object.anchoredToZoneId !== undefined
        );
}

export function isMageWarsToxinEnchantmentArenaObject(object: MageWarsArenaObjectState): boolean {
    if (!isMageWarsVisibleAttachedEnchantmentArenaObject(object)) return false;
    const spell = getMageWarsSpellCardFromConfig(object.sourceSpellCardId);
    return spell?.typeLine?.includes('毒素') === true;
}

export function resolveMageWarsEnchantmentZoneId(
    core: MageWarsCore,
    object: MageWarsArenaObjectState,
): ArenaZoneId | undefined {
    if (object.kind !== 'enchantment') return undefined;
    if (object.anchoredToZoneId) return getArenaZone(core, object.anchoredToZoneId)?.id;
    if (object.anchoredToPlayerId) return core.players[object.anchoredToPlayerId]?.mageZoneId;
    if (object.anchoredToObjectId) return core.objects[object.anchoredToObjectId]?.zoneId;
    return undefined;
}

export function resolveMageWarsVisibleEnchantmentZoneId(
    core: MageWarsCore,
    object: MageWarsArenaObjectState,
): ArenaZoneId | undefined {
    if (!isMageWarsVisibleEnchantmentArenaObject(object)) return undefined;
    return resolveMageWarsEnchantmentZoneId(core, object);
}

export function resolveMageWarsEnchantmentTotalManaCost(object: MageWarsArenaObjectState, onMage = object.anchoredToPlayerId !== undefined): number | undefined {
    if (object.kind !== 'enchantment') return undefined;
    const sourceSpell = getMageWarsSpellCardFromConfig(object.sourceSpellCardId);
    const rawCost = sourceSpell?.rawCost;
    if (!rawCost) return undefined;
    const parts = [...rawCost.matchAll(/\d+/g)].map((match) => Number(match[0]));
    if (parts.length === 0 || parts.some((part) => !Number.isInteger(part) || part < 0)) return undefined;
    return parts.reduce((total, part) => total + part, 0) + (onMage ? sourceSpell?.semantics?.magebind ?? 0 : 0);
}

export function resolveMageWarsStealEnchantmentManaCost(object: MageWarsArenaObjectState, newMage = false): number | undefined {
    const oldCost = resolveMageWarsEnchantmentTotalManaCost(object);
    const newCost = resolveMageWarsEnchantmentTotalManaCost(object, newMage);
    return oldCost === undefined || newCost === undefined ? undefined : oldCost + newCost;
}

export function resolveMageWarsVisibleEnchantmentTargetZoneId(
    core: MageWarsCore,
    payload: MageWarsSpellTargetPayload,
): ArenaZoneId | undefined {
    if (!payload.targetObjectId) return undefined;
    return core.objects[payload.targetObjectId]?.zoneId;
}

export function countMageWarsStealEnchantmentNewTargets(
    payload: MageWarsStealEnchantmentTargetPayload,
): number {
    return [
        payload.newTargetPlayerId,
        payload.newTargetObjectId,
        payload.newTargetZoneId,
    ].filter((target) => target !== undefined).length;
}

export function resolveMageWarsStealEnchantmentNewTargetZoneId(
    core: MageWarsCore,
    payload: MageWarsStealEnchantmentTargetPayload,
): ArenaZoneId | undefined {
    if (payload.newTargetZoneId) return getArenaZone(core, payload.newTargetZoneId)?.id;
    if (payload.newTargetObjectId) return core.objects[payload.newTargetObjectId]?.zoneId;
    if (payload.newTargetPlayerId) return core.players[payload.newTargetPlayerId]?.mageZoneId;
    return undefined;
}

// 暗置牌只在其控制者自己的施法校验中可知，不能通过命令拒绝泄露对方牌名。
export function hasMageWarsKnownEnchantment(
    core: MageWarsCore, spellName: string, target: MageWarsSpellTargetPayload,
    viewerId?: PlayerId, exceptObjectId?: string,
): boolean {
    return Object.values(core.objects).some(source => source.kind === 'enchantment'
        && source.id !== exceptObjectId
        && (source.revealed === true || source.ownerId === viewerId)
        && ((target.targetObjectId !== undefined && source.anchoredToObjectId === target.targetObjectId)
            || (target.targetPlayerId !== undefined && source.anchoredToPlayerId === target.targetPlayerId)
            || (target.targetZoneId !== undefined && source.anchoredToZoneId === target.targetZoneId))
        && getMageWarsSpellCardFromConfig(source.sourceSpellCardId)?.name === spellName);
}

export function isMageWarsSameEnchantmentAnchor(
    object: MageWarsArenaObjectState,
    payload: MageWarsStealEnchantmentTargetPayload,
): boolean {
    return (
        payload.newTargetPlayerId !== undefined
        && object.anchoredToPlayerId === payload.newTargetPlayerId
    ) || (
        payload.newTargetObjectId !== undefined
        && object.anchoredToObjectId === payload.newTargetObjectId
    ) || (
        payload.newTargetZoneId !== undefined
        && object.anchoredToZoneId === payload.newTargetZoneId
    );
}

export function isMageWarsLegalStealEnchantmentNewTarget(
    core: MageWarsCore,
    object: MageWarsArenaObjectState,
    payload: MageWarsStealEnchantmentTargetPayload,
): boolean {
    const sourceSpell = getMageWarsSpellCardFromConfig(object.sourceSpellCardId);
    const sourceTargetRule = sourceSpell?.targetRule ?? '';

    if (payload.newTargetZoneId !== undefined) {
        return sourceTargetRule.includes('区域')
            && getArenaZone(core, payload.newTargetZoneId) !== undefined;
    }

    if (payload.newTargetPlayerId !== undefined) {
        return core.players[payload.newTargetPlayerId] !== undefined
            && sourceTargetRule.includes('生物')
            && !sourceTargetRule.includes('非法师');
    }

    if (payload.newTargetObjectId !== undefined) {
        const targetObject = core.objects[payload.newTargetObjectId];
        if (!targetObject || sourceTargetRule.includes('区域')) return false;
        if (sourceTargetRule.includes('非法师生物')) return targetObject.kind === 'creature';
        if (sourceTargetRule.includes('活体生物')) {
            return targetObject.kind === 'creature' && isMageWarsLivingArenaObject(targetObject);
        }
        if (sourceTargetRule.includes('实体生物')) return isMageWarsCorporealCreatureArenaObject(targetObject);
        if (sourceTargetRule.includes('生物')) return targetObject.kind === 'creature';
        if (sourceTargetRule.includes('魔物')) return targetObject.kind === 'conjuration';
    }

    return false;
}

export function isMageWarsLegalVisibleEnchantmentTarget(
    core: MageWarsCore,
    spell: Pick<MageWarsConfigSpellCard, 'targetRule'>,
    payload: MageWarsSpellTargetPayload,
): boolean {
    const targetRule = spell.targetRule ?? '';
    if (payload.targetPlayerId) {
        return !payload.targetObjectId && !payload.targetZoneId
            && core.players[payload.targetPlayerId] !== undefined
            && !targetRule.includes('非法师')
            && (targetRule.includes('生物') || (targetRule.includes('对象') && core.players[payload.targetPlayerId].channeling > 0));
    }
    if (payload.targetZoneId || !payload.targetObjectId) return false;

    const targetObject = core.objects[payload.targetObjectId];
    if (!targetObject) return false;

    if (targetRule.includes('区域')) return false;
    if (targetRule.includes('活体生物')) {
        return targetObject.kind === 'creature' && isMageWarsLivingArenaObject(targetObject);
    }
    if (targetRule.includes('非法师生物')) return targetObject.kind === 'creature';
    if (targetRule.includes('实体生物')) return isMageWarsCorporealCreatureArenaObject(targetObject);
    if (targetRule.includes('生物')) return targetObject.kind === 'creature';
    if (targetRule.includes('对象')) return (targetObject.spellcastingSource?.channeling ?? 0) > 0;
    return false;
}

export function resolveMageWarsEnchantmentRelocationManaCost(object: MageWarsArenaObjectState): number | undefined {
    if (object.kind !== 'enchantment') return undefined;
    if (object.revealed !== true) return 1;
    const sourceSpell = getMageWarsSpellCardFromConfig(object.sourceSpellCardId);
    const level = sourceSpell?.level;
    return Number.isInteger(level) && level !== undefined && level > 0 ? level : undefined;
}

export function isMageWarsLegalHiddenResponseEnchantmentTarget(
    core: MageWarsCore,
    spell: Pick<MageWarsConfigSpellCard, 'targetRule' | 'semantics'>,
    payload: MageWarsSpellTargetPayload,
): boolean {
    const anchor = spell.semantics?.attachment?.anchor;
    if (anchor === 'creature' && payload.targetPlayerId) {
        return core.players[payload.targetPlayerId] !== undefined
            && payload.targetObjectId === undefined
            && payload.targetZoneId === undefined
            && (spell.targetRule ?? '').includes('生物')
            && !(spell.targetRule ?? '').includes('非法师');
    }
    if (payload.targetPlayerId) return false;
    return isMageWarsLegalVisibleEnchantmentTarget(core, spell, payload);
}

export function isMageWarsLegalVisibleAreaEnchantmentTarget(
    core: MageWarsCore,
    spell: Pick<MageWarsConfigSpellCard, 'spellCardId' | 'targetRule'>,
    payload: MageWarsSpellTargetPayload,
): boolean {
    if (payload.targetPlayerId || payload.targetObjectId || !payload.targetZoneId) return false;
    const zone = getArenaZone(core, payload.targetZoneId);
    if (!zone || spell.targetRule?.includes('区域') !== true) return false;
    if (!isMageWarsTeleportTrapSpell(spell) && spell.spellCardId !== 1823) return true;

    if (Object.values(core.players).some((player) => player.id !== core.currentPlayerId && player.mageZoneId === zone.id)) return false;

    return !zone.objectIds.some((objectId) => {
        const object = core.objects[objectId];
        return object?.kind === 'creature' && object.ownerId !== core.currentPlayerId;
    });
}

export function isMageWarsTeleportSpellTarget(object: MageWarsArenaObjectState): boolean {
    return object.kind === 'creature';
}

export function isMageWarsTanglevineTarget(object: MageWarsArenaObjectState, core?: MageWarsCore): boolean {
    return isMageWarsCorporealCreatureArenaObject(object)
        && !isMageWarsFlyingArenaObject(object, core)
        && !isMageWarsUncontainableArenaObject(object);
}

export function isMageWarsUnmovableArenaObject(object: MageWarsArenaObjectState): boolean {
    const rulesText = [object.typeLine, object.attackOrTraitLine, object.rulesText].filter(Boolean).join('；');
    return object.kind === 'conjuration'
        || Boolean(object.restrainedByObjectId)
        || rulesText.includes('无法移动')
        || rulesText.includes('稳固');
}

export function isMageWarsStableArenaObject(object: MageWarsArenaObjectState): boolean {
    const rulesText = [object.typeLine, object.attackOrTraitLine, object.rulesText].filter(Boolean).join('；');
    return rulesText.includes('稳固');
}

export function resolveMageWarsTeleportSpellManaCostForTargetZone(
    core: MageWarsCore,
    fromZoneId: ArenaZoneId,
    targetZoneId: ArenaZoneId,
): { manaCost: number; distance: number } | undefined {
    const distance = getMageWarsZoneDistance(core, fromZoneId, targetZoneId);
    if (distance === undefined) return undefined;

    return {
        manaCost: Math.max(3, distance * 3),
        distance,
    };
}

export function isMageWarsCannotBurnArenaObject(object: MageWarsArenaObjectState): boolean {
    const rulesText = [object.typeLine, object.attackOrTraitLine, object.rulesText].filter(Boolean).join('；');
    return rulesText.includes('无法燃烧') || isMageWarsIncorporealObject(object);
}

export function isMageWarsToxinStatusToken(statusTokenId: StatusTokenId): boolean {
    return statusTokenId === STATUS_TOKEN_IDS.ROT
        || statusTokenId === STATUS_TOKEN_IDS.WEAK
        || statusTokenId === STATUS_TOKEN_IDS.CRIPPLE;
}

export function canMageWarsStatusTokenAffectArenaObject(
    statusTokenId: StatusTokenId,
    object: MageWarsArenaObjectState,
): boolean {
    if (
        object.kind === 'conjuration'
        && (statusTokenId === STATUS_TOKEN_IDS.DAZE || statusTokenId === STATUS_TOKEN_IDS.STUN)
    ) {
        return false;
    }
    if (statusTokenId === STATUS_TOKEN_IDS.BURN && isMageWarsCannotBurnArenaObject(object)) return false;
    if (!isMageWarsToxinStatusToken(statusTokenId)) return true;
    if (object.kind === 'conjuration') return false;
    if (isMageWarsNonlivingArenaObject(object)) return false;
    if (statusTokenId === STATUS_TOKEN_IDS.CRIPPLE && isMageWarsUncontainableArenaObject(object)) return false;
    return true;
}

export function resolveMageWarsWeakAdjustedAttackDice(
    baseDiceCount: number,
    attacker: MageWarsWeakStatusCarrier,
): number {
    return Math.max(1, baseDiceCount + resolveMageWarsWeakAttackDiceModifier(attacker));
}

export function resolveMageWarsWeakAttackDiceModifier(attacker: MageWarsWeakStatusCarrier): number {
    const weakCount = getStatusTokenAmount(attacker, STATUS_TOKEN_IDS.WEAK);
    return -weakCount;
}

export function hasMageWarsDazeStatus(attacker: MageWarsDazeStatusCarrier): boolean {
    return hasStatusToken(attacker, STATUS_TOKEN_IDS.DAZE);
}

export function hasMageWarsStunStatus(object: MageWarsDazeStatusCarrier): boolean {
    return hasStatusToken(object, STATUS_TOKEN_IDS.STUN);
}

export function hasMageWarsSleepStatus(object: MageWarsDazeStatusCarrier): boolean {
    return hasStatusToken(object, STATUS_TOKEN_IDS.SLEEP);
}

export function isMageWarsIncapacitated(object: MageWarsDazeStatusCarrier): boolean {
    return hasMageWarsStunStatus(object) || hasMageWarsSleepStatus(object) || object.temporaryTraits?.knockedDown === true;
}

export function isMageWarsDefenseDisabledByStatus(defender: MageWarsDazeStatusCarrier): boolean {
    if (hasMageWarsSleepStatus(defender) || defender.temporaryTraits?.knockedDown) return true;
    if (!hasStatusToken(defender, STATUS_TOKEN_IDS.STUN)) return false;

    const stunToken = requireMageWarsStatusTokenFromConfig(STATUS_TOKEN_IDS.STUN);
    return stunToken.paralyzeRule?.includes('defend') === true;
}

export function resolveMageWarsDefenseUsesThisRound(
    defender: Pick<MageWarsArenaObjectState, 'defenseUsesThisRound'>,
    defenseProfileId: string,
): number {
    return defender.defenseUsesThisRound?.[defenseProfileId] ?? 0;
}

export function isMageWarsObjectDefenseProfileReady(
    defender: Pick<MageWarsArenaObjectState, 'defenseUsesThisRound'>,
    defenseProfile: MageWarsObjectDefenseProfile,
    rangeKind?: 'melee' | 'ranged',
): boolean {
    if (rangeKind && defenseProfile.rangeKind && defenseProfile.rangeKind !== rangeKind) return false;
    return defenseProfile.usesPerRound === null || resolveMageWarsDefenseUsesThisRound(defender, defenseProfile.id) < defenseProfile.usesPerRound;
}

export function isMageWarsDazeAttackMiss(effectDieResult: number): boolean {
    return effectDieResult <= 6;
}

export function isMageWarsObjectAttackUnavoidable(profile: MageWarsObjectAttackProfile): boolean {
    return profile.line.includes('无法回避');
}

export function resolveMageWarsDefenseDieModifier(defender: MageWarsDazeStatusCarrier): number {
    const dazeCount = getStatusTokenAmount(defender, STATUS_TOKEN_IDS.DAZE);
    let modifier = 0;

    if (dazeCount > 0) {
        const dazeToken = requireMageWarsStatusTokenFromConfig(STATUS_TOKEN_IDS.DAZE);
        modifier += dazeCount * (dazeToken.defenseDiePenaltyPerToken ?? 0);
    }

    if (isMageWarsArenaObjectRestrained(defender)) {
        const crippleToken = requireMageWarsStatusTokenFromConfig(STATUS_TOKEN_IDS.CRIPPLE);
        modifier += crippleToken.restrainedDefenseDiePenalty ?? 0;
    }

    return modifier;
}

export function isMageWarsArenaObjectCrippled(object: MageWarsArenaObjectState): boolean {
    return hasStatusToken(object, STATUS_TOKEN_IDS.CRIPPLE);
}

export function isMageWarsArenaObjectRestrained(object: MageWarsDazeStatusCarrier): boolean {
    return hasStatusToken(object, STATUS_TOKEN_IDS.CRIPPLE) || Boolean(object.restrainedByObjectId);
}

export function isMageWarsSmallArenaObject(object: MageWarsArenaObjectState): boolean {
    const rulesText = [object.typeLine, object.attackOrTraitLine, object.rulesText].filter(Boolean).join('；');
    return rulesText.includes('小型');
}

export function isMageWarsGuardingArenaObjectCanProtect(core: MageWarsCore, object: MageWarsArenaObjectState): boolean {
    return object.kind === 'creature'
        && object.guarding
        && !isMageWarsBanishedArenaObject(object)
        && object.damage < resolveMageWarsObjectEffectiveLife(core, object)
        && !isMageWarsIncapacitated(object)
        && !isMageWarsArenaObjectRestrained(object)
        && !isMageWarsSmallArenaObject(object);
}

export function isMageWarsFlyingArenaObject(object: MageWarsArenaObjectState, core?: MageWarsCore): boolean {
    if (object.kind !== 'creature' || object.guarding) return false;
    if (isMageWarsIncapacitated(object)) return false;
    if (isMageWarsArenaObjectRestrained(object)) return false;
    const rulesText = [object.typeLine, object.attackOrTraitLine].join('；');
    if (core) {
        // FAQ 第 4 页。展示或转移时才对新宿主生效，最后生效的持续效果决定飞行。
        const grants = resolveMageWarsVisibleEnchantmentsAttachedToObject(core, object)
            .sort((a, b) => (a.createdAtSequence ?? 0) - (b.createdAtSequence ?? 0)
                || (a.createdAtTimestamp ?? 0) - (b.createdAtTimestamp ?? 0))
            .flatMap(source => resolveMageWarsVisibleObjectEnchantmentSemantics(source)?.grants ?? [])
            .filter(grant => grant.trait === 'flying' || grant.trait === 'remove-flying');
        if (grants.length) return grants[grants.length - 1].trait === 'flying';
    }
    return object.temporaryTraits?.flyingThisAction === true || rulesText.includes('飞行');
}

function canMageWarsArenaObjectHinderMovement(
    core: MageWarsCore,
    mover: EnchantmentHost,
    enemy: MageWarsArenaObjectState,
): boolean {
    if (enemy.ownerId === ('kind' in mover ? mover.ownerId : mover.id)) return false;
    if (enemy.kind !== 'creature' || isMageWarsBanishedArenaObject(enemy)) return false;
    if (enemy.damage >= resolveMageWarsObjectEffectiveLife(core, enemy)) return false;
    if (isMageWarsIncapacitated(enemy)) return false;
    if (isMageWarsArenaObjectRestrained(enemy)) return false;
    if (isMageWarsSmallArenaObject(enemy)) return false;

    const moverFlying = 'kind' in mover && isMageWarsFlyingArenaObject(mover, core);
    const enemyFlying = isMageWarsFlyingArenaObject(enemy, core);
    return moverFlying === enemyFlying;
}

export function isMageWarsArenaObjectHinderedInZone(
    core: MageWarsCore,
    object: EnchantmentHost,
    zoneId: ArenaZoneId,
): boolean {
    if (isMageWarsElusiveArenaObject(object, core)) return false;
    const hinderedByMage = (!('kind' in object) || !isMageWarsFlyingArenaObject(object, core))
        && Object.values(core.players).some((player) => (
            player.id !== ('kind' in object ? object.ownerId : object.id)
            && player.mageZoneId === zoneId
            && player.damage < resolveMageWarsObjectEffectiveLife(core, player)
            && !isMageWarsIncapacitated(player)
            && !isMageWarsArenaObjectRestrained(player)
            && !resolveMageWarsAttachedVisibleEnchantmentTraitSources(core, player, 'restrained').length
        ));
    return hinderedByMage || Object.values(core.objects).some((enemy) => (
        enemy.zoneId === zoneId && canMageWarsArenaObjectHinderMovement(core, object, enemy)
    ));
}

export function canMageWarsArenaObjectUseSwiftFreeMove(
    core: MageWarsCore,
    object: EnchantmentHost,
): boolean {
    const hasSwiftMove = hasTemporarySwift(object) || isMageWarsSwiftArenaObject(object, core);
    if (!hasSwiftMove) return false;
    if (isMageWarsSlowArenaObject(core, object)) return false;
    if (hasTemporarySwiftFreeMoveUsed(object)) return false;
    if (isMageWarsArenaObjectHinderedInZone(core, object, 'kind' in object ? object.zoneId : object.mageZoneId)) return false;
    return true;
}

function resolveMageWarsRegenerationValueFromText(text: string | undefined): number {
    if (!text) return 0;

    let regeneration = 0;
    for (const match of text.matchAll(/重生\s*(\d+)/g)) {
        regeneration = Math.max(regeneration, Number(match[1]));
    }
    return regeneration;
}

function resolveMageWarsObjectOwnRegeneration(
    core: MageWarsCore,
    object: MageWarsArenaObjectState,
): MageWarsObjectRegeneration {
    const rulesText = resolveMageWarsArenaObjectActiveTraitText(object);
    const ownRegeneration = resolveMageWarsRegenerationValueFromText(rulesText);
    const attachedRegenerationSources = resolveMageWarsAttachedVisibleEnchantmentTraitSources(
        core,
        object,
        'regeneration',
    ).filter((source) => (source.value ?? 0) > 0);
    const attachedRegeneration = attachedRegenerationSources.reduce((best, source) => (
        Math.max(best, source.value ?? 0)
    ), 0);
    const sourceObjectIds = [
        ...(ownRegeneration > 0 ? [object.id] : []),
        ...attachedRegenerationSources.map((source) => source.objectId),
    ];
    return {
        value: Math.max(ownRegeneration, attachedRegeneration),
        sourceObjectIds,
    };
}

export function resolveMageWarsSameZoneFriendlyRegenerationAura(
    source: MageWarsArenaObjectState,
    target: Pick<MageWarsArenaObjectState, 'ownerId' | 'zoneId'>,
): number {
    if (source.ownerId !== target.ownerId || source.zoneId !== target.zoneId || isMageWarsBanishedArenaObject(source)) return 0;
    if (source.kind === 'enchantment' && source.revealed !== true) return 0;
    const rulesText = source.rulesText ?? '';
    const sameZoneWording = rulesText.includes('同一格区域') || /位于.+所在区域/.test(rulesText);
    if (!sameZoneWording || !rulesText.includes('友方活体生物')) return 0;
    return resolveMageWarsRegenerationValueFromText(source.rulesText);
}

export function isMageWarsLegalHiddenEnchantmentTarget(
    core: MageWarsCore,
    spell: Pick<MageWarsConfigSpellCard, 'targetRule' | 'semantics'>,
    payload: MageWarsSpellTargetPayload,
): boolean {
    const targetRule = spell.targetRule ?? '';
    if (payload.targetPlayerId) {
        return !payload.targetObjectId && !payload.targetZoneId && targetRule.includes('对象')
            && core.players[payload.targetPlayerId] !== undefined;
    }
    if (payload.targetZoneId !== undefined) {
        return targetRule.includes('区域') && getArenaZone(core, payload.targetZoneId) !== undefined;
    }
    if (payload.targetObjectId !== undefined) {
        return targetRule.includes('对象') && core.objects[payload.targetObjectId] !== undefined;
    }
    return false;
}

export function resolveMageWarsObjectRegeneration(
    core: MageWarsCore,
    object: MageWarsArenaObjectState,
): MageWarsObjectRegeneration {
    const livingConjuration = object.kind === 'conjuration' && /(?:^|[；·、])活体(?:[；·、]|$)/.test(object.attackOrTraitLine ?? '');
    if (isMageWarsBanishedArenaObject(object) || isMageWarsLimitedLifeArenaObject(core, object)
        || (!livingConjuration && !isMageWarsLivingArenaObject(object))) {
        return { value: 0, sourceObjectIds: [] };
    }
    if (livingConjuration) return resolveMageWarsObjectOwnRegeneration(core, object);

    const candidates: MageWarsObjectRegeneration[] = [];
    const ownRegeneration = resolveMageWarsObjectOwnRegeneration(core, object);
    if (ownRegeneration.value > 0) {
        candidates.push(ownRegeneration);
    }

    Object.values(core.objects).forEach((source) => {
        if (source.id === object.id) return;
        const auraRegeneration = resolveMageWarsSameZoneFriendlyRegenerationAura(source, object);
        if (auraRegeneration > 0) {
            candidates.push({ value: auraRegeneration, sourceObjectIds: [source.id] });
        }
    });

    return candidates.reduce<MageWarsObjectRegeneration>((best, candidate) => (
        candidate.value > best.value ? candidate : best
    ), { value: 0, sourceObjectIds: [] });
}

export function parseMageWarsSpellAttackProfile(spell: MageWarsConfigSpellCard): MageWarsSpellAttackProfile | undefined {
    const attackLine = spell.attackOrTraitLine;
    if (!attackLine) return undefined;

    const match = /(\d+)\s*颗?(?:[^\s；，。]+)?攻击骰/.exec(attackLine);
    if (!match) return undefined;

    return {
        diceCount: Number(match[1]),
        pierce: resolveMageWarsAttackLinePierce(attackLine),
        damageTypes: resolveMageWarsSpellAttackDamageTypes(spell),
    };
}

export function parseMageWarsObjectQuickMeleeAttackProfile(
    source: MageWarsObjectCombatSource | string | undefined,
): MageWarsObjectAttackProfile | undefined {
    const profiles = typeof source === 'string' || source === undefined
        ? parseMageWarsObjectAttackProfiles(source)
        : getMageWarsObjectAttackProfiles(source);
    return profiles
        .find((profile) => profile.actionKind === 'quick' && profile.rangeKind === 'melee');
}

export function resolveMageWarsObjectCounterstrikeEligibility(
    core: MageWarsCore,
    attacker: MageWarsArenaObjectState | MageWarsPlayerState,
    defender: MageWarsArenaObjectState,
    incomingAttackProfile: MageWarsObjectAttackProfile,
): MageWarsObjectCounterstrikeEligibility | undefined {
    if (incomingAttackProfile.rangeKind !== 'melee') return undefined;
    if (attacker.id === defender.id) return undefined;
    if (('kind' in attacker ? attacker.zoneId : attacker.mageZoneId) !== defender.zoneId) return undefined;
    if (defender.kind !== 'creature') return undefined;
    if (defender.damage >= resolveMageWarsObjectEffectiveLife(core, defender)) return undefined;
    if (isMageWarsIncapacitated(defender)) return undefined;

    const counterstrikeAttackProfile = parseMageWarsObjectQuickMeleeAttackProfile(defender);
    if (!counterstrikeAttackProfile) return undefined;

    const counterstrikeSourceObjectId = resolveMageWarsAttachedVisibleEnchantmentTraitSources(
        core,
        defender,
        'counterstrike',
    )[0]?.objectId;

    if (defender.guarding) {
        return {
            counterstrikeAttackProfile,
            sourceAbilityId: 'mw.guard.counterstrike',
            ...(counterstrikeSourceObjectId ? { counterstrikeSourceObjectId } : {}),
        };
    }

    const rulesText = [defender.typeLine, defender.attackOrTraitLine, defender.rulesText].filter(Boolean).join('；');
    if (rulesText.includes('反击') || counterstrikeSourceObjectId) {
        return {
            counterstrikeAttackProfile,
            sourceAbilityId: 'mw.trait.counterstrike',
            ...(counterstrikeSourceObjectId ? { counterstrikeSourceObjectId } : {}),
        };
    }

    return undefined;
}

function resolveObjectAttackActionKind(segment: string): MageWarsObjectAttackActionKind | undefined {
    if (segment.includes('快速')) return 'quick';
    if (segment.includes('完整行动')) return 'full';
    return undefined;
}

function resolveObjectAttackRangeKind(segment: string): MageWarsObjectAttackRangeKind | undefined {
    if (segment.includes('远程')) return 'ranged';
    if (segment.includes('近战')) return 'melee';
    return undefined;
}

export function resolveMageWarsAttackLinePierce(attackLine: string | undefined): number {
    if (!attackLine) return 0;

    let pierce = 0;
    for (const match of attackLine.matchAll(/穿刺\+?(\d+)/g)) {
        pierce = Math.max(pierce, Number(match[1]));
    }
    return pierce;
}

export function resolveMageWarsObjectAttackStrikeCount(attackLine: string | undefined): number {
    if (!attackLine) return 1;
    if (attackLine.includes('三连击')) return 3;
    if (attackLine.includes('二连击') || attackLine.includes('双连击') || attackLine.includes('两连击')) return 2;
    return 1;
}

export function resolveMageWarsAttackLineManaDrain(attackLine: string | undefined): number {
    if (!attackLine) return 0;

    let manaDrain = 0;
    for (const match of attackLine.matchAll(/法力流失\+?(\d+)/g)) {
        manaDrain = Math.max(manaDrain, Number(match[1]));
    }
    return manaDrain;
}

export function resolveMageWarsObjectChargeDiceModifier(
    core: MageWarsCore,
    object: MageWarsArenaObjectState,
    attackProfile: MageWarsObjectAttackProfile,
): number {
    if (!hasTemporaryMovedThisAction(object)) return 0;
    if (attackProfile.rangeKind !== 'melee') return 0;

    const traitText = [object.attackOrTraitLine, object.rulesText].filter(Boolean).join('；');
    let modifier = getTemporaryChargeDiceModifier(object);
    for (const match of traitText.matchAll(/冲锋\+?(\d+)/g)) {
        modifier += Number(match[1]);
    }
    if (isMageWarsAnimalArenaObject(object)) {
        modifier += resolveMageWarsAnimalTotemGrantSources(core, object, 'charge')
            .reduce((total, source) => total + (source.value ?? 1), 0);
    }
    return modifier;
}

export function resolveMageWarsObjectMeleePierceModifier(
    core: MageWarsCore,
    object: MageWarsArenaObjectState,
    attackProfile: MageWarsObjectAttackProfile,
): number {
    if (attackProfile.rangeKind !== 'melee' || !isMageWarsAnimalArenaObject(object)) return 0;
    return resolveMageWarsAnimalTotemGrantSources(core, object, 'melee-pierce')
        .reduce((total, source) => total + (source.value ?? 1), 0);
}

export function resolveMageWarsObjectMeleeDiceModifier(
    core: MageWarsCore,
    object: MageWarsArenaObjectState,
    attackProfile: MageWarsObjectAttackProfile,
): number {
    if (attackProfile.rangeKind !== 'melee') return 0;
    const traitText = object.attackOrTraitLine ?? '';
    let modifier = getTemporaryMeleeDiceModifier(object) + redclawBonus(core, object)
        + (object.bond?.kind === 'pet' ? core.players[object.bond.playerId].mageZoneId === object.zoneId ? 2 : 1 : 0)
        + (object.rageMarkers ?? 0) + (object.wrathMarkers ?? 0)
        + resolveMageWarsAttachedVisibleEnchantmentModifierValue(core, object, 'meleeDice');
    for (const match of traitText.matchAll(/近战\s*\+\s*(\d+)/g)) {
        modifier += Number(match[1]);
    }
    return modifier;
}

function resolveMageWarsBloodthirstValue(text: string | undefined): number {
    if (!text) return 0;

    let value = 0;
    for (const match of text.matchAll(/嗜血\+?(\d+)/g)) {
        value += Number(match[1]);
    }
    return value;
}

function isMageWarsBloodthirstTarget(target: MageWarsBloodthirstTargetCarrier): boolean {
    if (target.damage <= 0) return false;
    if (target.targetPlayerId) return true;
    if (target.kind !== 'creature') return false;

    const rulesText = [target.typeLine, target.attackOrTraitLine, target.rulesText].filter(Boolean).join('；');
    return !rulesText.includes('非活体');
}

export function resolveMageWarsObjectBloodthirstDiceModifier(
    core: MageWarsCore,
    object: MageWarsArenaObjectState,
    attackProfile: MageWarsObjectAttackProfile,
    target: MageWarsBloodthirstTargetCarrier,
    strikeIndex: number,
): number {
    if (attackProfile.rangeKind !== 'melee' || strikeIndex !== 0) return 0;
    if (!isMageWarsBloodthirstTarget(target)) return 0;
    return bloodthirstValue(core, object);
}

export function bloodthirstValue(core: MageWarsCore, object: MageWarsArenaObjectState): number {
    const reaperBonus = object.bond?.kind === 'reaper' ? 2 : 0;

    if (object.combatProfilesSource === 'config') {
        const bloodthirst = getMageWarsCombatTraitsFromConfig(object.sourceSpellCardId)?.bloodthirst;
        return reaperBonus + (bloodthirst ? resolveMageWarsConfiguredBloodthirstValue(core, object, bloodthirst) : 0);
    }

    let modifier = reaperBonus + resolveMageWarsBloodthirstValue(object.attackOrTraitLine);
    if (
        object.rulesText?.includes('与其控制方法师位于同一格区域')
        && object.rulesText.includes('额外获得嗜血')
        && core.players[object.ownerId]?.mageZoneId === object.zoneId
    ) {
        modifier += resolveMageWarsBloodthirstValue(object.rulesText);
    }
    return modifier;
}

function resolveMageWarsConfiguredBloodthirstValue(
    core: MageWarsCore,
    object: MageWarsArenaObjectState,
    bloodthirst: MageWarsConfigBloodthirstTrait,
): number {
    const sameZoneMageBonus = core.players[object.ownerId]?.mageZoneId === object.zoneId
        ? bloodthirst.sameZoneMageAmount ?? 0
        : 0;
    return bloodthirst.amount + sameZoneMageBonus;
}

export function resolveMageWarsObjectBloodstrikePierceModifier(
    object: EnchantmentHost,
    attackProfile: MageWarsObjectAttackProfile,
): number {
    if (attackProfile.rangeKind !== 'melee') return 0;
    return getTemporaryNextMeleePierceModifier(object);
}

export function hasMageWarsObjectBloodstrikeVampiricNextMelee(
    object: EnchantmentHost,
    attackProfile: MageWarsObjectAttackProfile,
): boolean {
    return attackProfile.rangeKind === 'melee'
        && hasTemporaryVampiricNextMelee(object);
}

export function hasMageWarsObjectVampiricEnchantment(
    core: MageWarsCore,
    object: EnchantmentHost,
    attackProfile: MageWarsObjectAttackProfile,
): boolean {
    return attackProfile.rangeKind === 'melee'
        && resolveMageWarsAttachedVisibleEnchantmentTraitSources(core, object, 'vampiric').length > 0;
}

export function hasMageWarsObjectVampiricTrait(
    object: MageWarsArenaObjectState,
    attackProfile: MageWarsObjectAttackProfile,
): boolean {
    if (object.kind !== 'creature' || attackProfile.rangeKind !== 'melee') return false;
    return [object.attackOrTraitLine, object.rulesText]
        .filter(Boolean)
        .join('；')
        .includes('吸血');
}

export function canMageWarsObjectUsePostMoveQuickAction(
    object: MageWarsArenaObjectState,
    attackProfile: MageWarsObjectAttackProfile,
): boolean {
    return hasTemporaryQuickActionAfterMove(object)
        && attackProfile.actionKind === 'quick';
}

export function parseMageWarsObjectAttackProfiles(
    attackOrTraitLine: string | undefined,
): MageWarsObjectAttackProfile[] {
    if (!attackOrTraitLine) return [];

    const profiles: MageWarsObjectAttackProfile[] = [];
    for (const rawSegment of attackOrTraitLine.split('；')) {
        const segment = rawSegment.trim();
        const diceMatch = /(\d+)\s*骰/.exec(segment);
        const actionKind = resolveObjectAttackActionKind(segment);
        const rangeKind = resolveObjectAttackRangeKind(segment);
        if (!diceMatch || !actionKind || !rangeKind) continue;

        const nameMatch = /^([^：]+)：/.exec(segment);
        const range = rangeKind === 'ranged'
            ? parseMageWarsRange(segment)
            : undefined;

        profiles.push({
            id: `attack-${profiles.length}`,
            index: profiles.length,
            diceCount: Number(diceMatch[1]),
            pierce: resolveMageWarsAttackLinePierce(segment),
            strikeCount: resolveMageWarsObjectAttackStrikeCount(segment),
            damageTypes: parseMageWarsDamageTypesFromText(segment),
            attackName: nameMatch?.[1]?.trim(),
            actionKind,
            rangeKind,
            range,
            ...(segment.includes('远触') ? { reach: true } : {}),
            line: segment,
        });
    }

    return profiles;
}

export function getMageWarsObjectAttackProfile(
    source: MageWarsObjectCombatSource | string | undefined,
    attackProfileId: string,
): MageWarsObjectAttackProfile | undefined {
    if (typeof source === 'string' || source === undefined) {
        return parseMageWarsObjectAttackProfiles(source)
            .find((profile) => profile.id === attackProfileId);
    }

    const configuredProfiles = source.combatProfilesSource === 'config'
        ? getMageWarsSpellCardFromConfig(source.sourceSpellCardId)?.combatProfiles
        : undefined;
    if (configuredProfiles) {
        const configuredProfile = configuredProfiles.attacks.find((profile) => profile.id === attackProfileId);
        if (!configuredProfile) return undefined;
        const displayProfile = parseMageWarsObjectAttackProfiles(source.attackOrTraitLine)
            .find((profile) => profile.id === attackProfileId);
        return materializeMageWarsObjectAttackProfile(
            configuredProfile,
            configuredProfiles.attacks.indexOf(configuredProfile),
            displayProfile?.line,
        );
    }

    return parseMageWarsObjectAttackProfiles(source.attackOrTraitLine)
        .find((profile) => profile.id === attackProfileId);
}

export function getMageWarsObjectAttackProfiles(
    source: MageWarsObjectCombatSource | string | undefined,
): MageWarsObjectAttackProfile[] {
    if (typeof source === 'string' || source === undefined) {
        return parseMageWarsObjectAttackProfiles(source);
    }

    const configuredProfiles = source.combatProfilesSource === 'config'
        ? getMageWarsSpellCardFromConfig(source.sourceSpellCardId)?.combatProfiles
        : undefined;
    if (!configuredProfiles) return parseMageWarsObjectAttackProfiles(source.attackOrTraitLine);

    const displayProfiles = parseMageWarsObjectAttackProfiles(source.attackOrTraitLine);
    return configuredProfiles.attacks.map((profile, index) => materializeMageWarsObjectAttackProfile(
        profile,
        index,
        displayProfiles[index]?.line,
    ));
}

export function parseMageWarsObjectDefenseProfiles(
    attackOrTraitLine: string | undefined,
): MageWarsObjectDefenseProfile[] {
    if (!attackOrTraitLine) return [];

    const profiles: MageWarsObjectDefenseProfile[] = [];
    for (const rawSegment of attackOrTraitLine.split('；')) {
        const segment = rawSegment.trim();
        const match = /防御图标\s*`?(\d+)\+\s*\/\s*(?:(\d+)x|(∞))/i.exec(segment);
        if (!match) continue;

        profiles.push({
            id: `defense-${profiles.length}`,
            index: profiles.length,
            minRoll: Number(match[1]),
            usesPerRound: match[3] ? null : Number(match[2]),
            ...(segment.includes('仅近战') ? { rangeKind: 'melee' as const } : segment.includes('仅远程') ? { rangeKind: 'ranged' as const } : {}),
            line: segment,
        });
    }
    return profiles;
}

export function getMageWarsObjectDefenseProfile(
    source: MageWarsObjectCombatSource | string | undefined,
    defenseProfileId: string,
    core?: MageWarsCore,
): MageWarsObjectDefenseProfile | undefined {
    return getMageWarsObjectDefenseProfiles(source, core)
        .find((profile) => profile.id === defenseProfileId);
}

export function getMageWarsObjectDefenseProfiles(
    source: MageWarsObjectCombatSource | string | undefined,
    core?: MageWarsCore,
): MageWarsObjectDefenseProfile[] {
    const ownProfiles = getMageWarsObjectOwnDefenseProfiles(source);
    if (typeof source === 'string' || source === undefined || !core || !source.id) return ownProfiles;

    const profiles = [...ownProfiles];
    const usedIds = new Set(profiles.map((profile) => profile.id));
    for (const enchantment of resolveMageWarsVisibleEnchantmentsAttachedToObject(core, source.id)) {
        for (const profile of getMageWarsObjectOwnDefenseProfiles(enchantment)) {
            let id = profile.id;
            if (usedIds.has(id)) id = `enchantment-${enchantment.id}-${profile.id}`;
            while (usedIds.has(id)) id = `${id}-attached`;
            usedIds.add(id);
            profiles.push({ ...profile, id, index: profiles.length, sourceObjectId: enchantment.id });
        }
    }
    return profiles;
}

export function getMageWarsPlayerDefenseProfiles(
    core: MageWarsCore,
    player: Pick<MageWarsPlayerState, 'id'>,
): MageWarsObjectDefenseProfile[] {
    const profiles: MageWarsObjectDefenseProfile[] = [];
    const usedIds = new Set<string>();
    for (const equipment of Object.values(core.objects).filter((object) => (
        (object.kind === 'equipment' || (object.kind === 'enchantment' && object.revealed === true))
        && object.anchoredToPlayerId === player.id
    ))) {
        for (const profile of getMageWarsObjectDefenseProfiles(equipment, core)) {
            let id = `equipment-${equipment.id}-${profile.id}`;
            while (usedIds.has(id)) id = `${id}-attached`;
            usedIds.add(id);
            profiles.push({
                ...profile,
                id,
                index: profiles.length,
                sourceObjectId: equipment.id,
            });
        }
    }
    return profiles;
}

export function getMageWarsPlayerDefenseProfile(
    core: MageWarsCore,
    player: Pick<MageWarsPlayerState, 'id'>,
    defenseProfileId: string,
): MageWarsObjectDefenseProfile | undefined {
    return getMageWarsPlayerDefenseProfiles(core, player)
        .find((profile) => profile.id === defenseProfileId);
}

export function resolveMageWarsPlayerDefenseUsesThisRound(
    player: Pick<MageWarsPlayerState, 'defenseUsesThisRound'>,
    defenseProfileId: string,
): number {
    return player.defenseUsesThisRound?.[defenseProfileId] ?? 0;
}

export function isMageWarsPlayerDefenseProfileReady(
    player: Pick<MageWarsPlayerState, 'defenseUsesThisRound'>,
    defenseProfile: MageWarsObjectDefenseProfile,
    rangeKind?: 'melee' | 'ranged',
): boolean {
    return isMageWarsObjectDefenseProfileReady(player, defenseProfile, rangeKind);
}

export function isMageWarsObjectDefenseProfileAutomatic(
    profile: MageWarsObjectDefenseProfile,
): boolean {
    return profile.resolution === 'automatic-evade';
}

export function resolveMageWarsObjectDefenseSourceObjectIds(
    core: MageWarsCore,
    source: MageWarsArenaObjectState,
): string[] {
    return resolveMageWarsVisibleEnchantmentsAttachedToObject(core, source.id)
        .filter((enchantment) => getMageWarsObjectOwnDefenseProfiles(enchantment)
            .some((profile) => isMageWarsObjectDefenseProfileAutomatic(profile) && profile.consumesSource === true))
        .map((enchantment) => enchantment.id);
}

function getMageWarsObjectOwnDefenseProfiles(
    source: MageWarsObjectCombatSource | string | undefined,
): MageWarsObjectDefenseProfile[] {
    if (typeof source === 'string' || source === undefined) {
        return parseMageWarsObjectDefenseProfiles(source);
    }

    const configuredProfiles = source.combatProfilesSource === 'config'
        ? getMageWarsSpellCardFromConfig(source.sourceSpellCardId)?.combatProfiles
        : undefined;
    if (!configuredProfiles) return parseMageWarsObjectDefenseProfiles(source.attackOrTraitLine);

    const displayProfiles = parseMageWarsObjectDefenseProfiles(source.attackOrTraitLine);
    return configuredProfiles.defenses.map((profile, index) => materializeMageWarsObjectDefenseProfile(
        profile,
        index,
        displayProfiles[index]?.line,
    ));
}

function materializeMageWarsObjectAttackProfile(
    profile: MageWarsConfigAttackProfile,
    index: number,
    displayLine?: string,
): MageWarsObjectAttackProfile {
    return {
        id: profile.id,
        index,
        diceCount: profile.diceCount,
        pierce: profile.pierce,
        strikeCount: profile.strikeCount,
        damageTypes: [...profile.damageTypes],
        attackName: profile.name,
        actionKind: profile.action,
        rangeKind: profile.rangeKind,
        range: profile.range,
        ...(profile.reach === undefined ? {} : { reach: profile.reach }),
        statusEffects: profile.statusEffects?.map((effect) => ({ ...effect })),
        sweeping: profile.sweeping,
        tauntMinEffectDie: profile.tauntMinEffectDie,
        manaDrain: profile.manaDrain,
        line: displayLine ?? '',
    };
}

export function isMageWarsObjectAttackTargetAllowed(
    attacker: MageWarsArenaObjectState,
    attackProfile: MageWarsObjectAttackProfile,
    target: MageWarsArenaObjectState,
    core?: MageWarsCore,
    targetFlying = isMageWarsFlyingArenaObject(target, core),
): boolean {
    if (isMageWarsBanishedArenaObject(attacker) || isMageWarsBanishedArenaObject(target)) return false;
    if (attackProfile.rangeKind !== 'melee' || !targetFlying) return true;
    return isMageWarsFlyingArenaObject(attacker, core) || attackProfile.reach === true;
}

function materializeMageWarsObjectDefenseProfile(
    profile: MageWarsConfigDefenseProfile,
    index: number,
    displayLine?: string,
): MageWarsObjectDefenseProfile {
    return {
        id: profile.id,
        index,
        minRoll: profile.minRoll,
        usesPerRound: profile.usesPerRound,
        ...(profile.rangeKind ? { rangeKind: profile.rangeKind } : {}),
        ...(profile.ignoresStatus === undefined ? {} : { ignoresStatus: profile.ignoresStatus }),
        ...(profile.resolution === undefined ? {} : { resolution: profile.resolution }),
        ...(profile.consumesSource === undefined ? {} : { consumesSource: profile.consumesSource }),
        line: displayLine ?? '',
    };
}

export function isMageWarsObjectAttackTargetInRange(
    core: MageWarsCore,
    attackerZoneId: ArenaZoneId,
    targetZoneId: ArenaZoneId,
    profile: MageWarsObjectAttackProfile,
    targetFlying = false,
): boolean {
    if (profile.rangeKind === 'melee') return targetZoneId === attackerZoneId;

    if (!profile.range) return false;
    const distance = getMageWarsZoneDistance(core, attackerZoneId, targetZoneId);
    if (distance === undefined) return false;
    // 规则书第 46 页。只有同区飞行目标可忽略最小射程。
    return (targetFlying && distance === 0) || (distance >= profile.range.min && distance <= profile.range.max);
}

export function isMageWarsTanglevineArenaObject(object: MageWarsArenaObjectState): boolean {
    return object.kind === 'conjuration' && object.sourceSpellCardId === 2224;
}

export function isMageWarsRangedObjectAttackForbiddenTarget(
    profile: MageWarsObjectAttackProfile,
    targetObject: MageWarsArenaObjectState,
): boolean {
    return profile.rangeKind === 'ranged' && isMageWarsTanglevineArenaObject(targetObject);
}

export function resolveMageWarsObjectAttackStatusTokenEffects(
    source: MageWarsObjectCombatSource | string | undefined,
    attackProfileId: string,
    effectDieResult: number,
): MageWarsAttackStatusTokenEffect[] {
    const profile = getMageWarsObjectAttackProfile(source, attackProfileId);
    if (!profile) return [];

    if (typeof source !== 'string' && source !== undefined && source.combatProfilesSource === 'config') {
        return (profile.statusEffects ?? [])
            .filter((effect) => effectDieResult >= effect.minEffectDie)
            .filter((effect) => effect.maxEffectDie === undefined || effectDieResult <= effect.maxEffectDie)
            .map(({ statusTokenId, amount }) => ({ statusTokenId, amount }));
    }

    return resolveMageWarsAttackLineStatusTokenEffects(profile.line, effectDieResult);
}

export function hasMageWarsObjectAttackEffectDie(
    source: MageWarsObjectCombatSource | string | undefined,
    attackProfileId: string,
): boolean {
    const profile = getMageWarsObjectAttackProfile(source, attackProfileId);
    if (!profile) return false;
    if (profile.tauntMinEffectDie || (profile.statusEffects?.length ?? 0) > 0) return true;
    return profile.line.includes('效果骰')
        || /\d+(?:-\d+|\+)=/.test(profile.line);
}

export function resolveMageWarsObjectAttackManaDrain(
    source: MageWarsObjectCombatSource | string | undefined,
    attackProfileId: string,
): number {
    const profile = getMageWarsObjectAttackProfile(source, attackProfileId);
    if (!profile) return 0;
    if (typeof source !== 'string' && source !== undefined && source.combatProfilesSource === 'config') {
        return profile.manaDrain ?? 0;
    }
    return resolveMageWarsAttackLineManaDrain(profile.line);
}

function parseEffectTextStatusToken(effectText: string): MageWarsAttackStatusTokenEffect[] {
    const effects: MageWarsAttackStatusTokenEffect[] = [];
    if (effectText.includes('燃烧x2')) {
        effects.push({ statusTokenId: STATUS_TOKEN_IDS.BURN, amount: 2 });
    } else if (effectText.includes('燃烧')) {
        effects.push({ statusTokenId: STATUS_TOKEN_IDS.BURN, amount: 1 });
    }
    if (effectText.includes('昏迷')) {
        effects.push({ statusTokenId: STATUS_TOKEN_IDS.STUN, amount: 1 });
    } else if (effectText.includes('眩晕')) {
        effects.push({ statusTokenId: STATUS_TOKEN_IDS.DAZE, amount: 1 });
    }
    if (effectText.includes('腐化')) {
        effects.push({ statusTokenId: STATUS_TOKEN_IDS.ROT, amount: 1 });
    }
    if (effectText.includes('虚弱x2')) {
        effects.push({ statusTokenId: STATUS_TOKEN_IDS.WEAK, amount: 2 });
    } else if (effectText.includes('虚弱')) {
        effects.push({ statusTokenId: STATUS_TOKEN_IDS.WEAK, amount: 1 });
    }
    if (effectText.includes('残废')) {
        effects.push({ statusTokenId: STATUS_TOKEN_IDS.CRIPPLE, amount: 1 });
    }
    return effects;
}

export function resolveMageWarsAttackStatusTokenEffects(
    spell: MageWarsConfigSpellCard,
    effectDieResult: number,
): MageWarsAttackStatusTokenEffect[] {
    const attackLine = spell.attackOrTraitLine;
    return resolveMageWarsAttackLineStatusTokenEffects(attackLine, effectDieResult);
}

export function resolveMageWarsAttackPushEffect(
    spell: MageWarsConfigSpellCard,
    effectDieResult: number,
): boolean {
    const attackLine = spell.attackOrTraitLine;
    if (!attackLine) return false;

    const effectPattern = /`?(\d+)(?:-(\d+)|\+)=([^`；;、]+)/g;
    for (const match of attackLine.matchAll(effectPattern)) {
        const min = Number(match[1]);
        const max = match[2] ? Number(match[2]) : Number.POSITIVE_INFINITY;
        if (effectDieResult < min || effectDieResult > max) continue;
        if (match[3].includes('推斥')) return true;
    }
    return false;
}

export function resolveMageWarsAttackLineStatusTokenEffects(
    attackLine: string | undefined,
    effectDieResult: number,
): MageWarsAttackStatusTokenEffect[] {
    if (!attackLine) return [];

    const resolved: MageWarsAttackStatusTokenEffect[] = [];
    const effectPattern = /`?(\d+)(?:-(\d+)|\+)=([^`；;、]+)/g;
    for (const match of attackLine.matchAll(effectPattern)) {
        const min = Number(match[1]);
        const max = match[2] ? Number(match[2]) : Number.POSITIVE_INFINITY;
        if (effectDieResult < min || effectDieResult > max) continue;
        resolved.push(...parseEffectTextStatusToken(match[3]));
    }
    return resolved;
}
