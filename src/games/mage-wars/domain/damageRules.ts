import { createDamageCalculation, type DamageCalculationConfig } from '../../../engine/primitives/damageCalculation';
import { MAGE_WARS_EVENTS as E, type MageWarsEvent } from './events';
import type { DamageContext } from '../../../engine/primitives/damageCalculation';
import type { ModifierDef } from '../../../engine/primitives/modifier';
import type { PlayerId } from '../../../engine/types';
import type { MageWarsConfigDamageType, MageWarsConfigSpellCard } from '../data/configPackage';
import {
    isMageWarsLimitedLifeArenaObject,
    resolveMageWarsAttachedVisibleEnchantmentModifierValue,
    resolveMageWarsAttachedVisibleEnchantmentTraitSources,
    resolveMageWarsSameZoneFriendlyRegenerationAura,
} from './spellRules';
import type { MageWarsCore } from './types';

export interface MageWarsMageEquipmentRegeneration {
    value: number;
    sourceObjectIds: string[];
}

export interface MageWarsMageEquipmentAttackDiceModifier {
    value: number;
    sourceObjectIds: string[];
}

const MAGE_WARS_ATTACK_DAMAGE_TYPE_LABELS: readonly MageWarsConfigDamageType[] = [
    '火焰',
    '水流',
    '圣光',
    '闪电',
    '毒素',
    '精神',
    '风力',
    '霜冻',
    'aether',
];

function parseMageWarsArmorBonus(text: string | undefined): number {
    if (!text) return 0;

    let armor = 0;
    for (const match of text.matchAll(/护甲\+?(\d+)/g)) {
        armor += Number(match[1]);
    }
    return armor;
}

function parseMageWarsRegenerationBonus(text: string | undefined): number {
    if (!text) return 0;

    let regeneration = 0;
    for (const match of text.matchAll(/重生\s*(\d+)/g)) {
        regeneration = Math.max(regeneration, Number(match[1]));
    }
    return regeneration;
}

function resolveMageWarsEquipmentTraitText(object: { attackOrTraitLine?: string; rulesText?: string }): string | undefined {
    return object.attackOrTraitLine ?? object.rulesText;
}

function parseMageWarsDamageTypeAttackBonus(
    text: string,
    damageType: MageWarsConfigDamageType,
    rangeKind: 'melee' | 'ranged',
): number {
    let activeDamageType: MageWarsConfigDamageType | undefined;
    const rangeLabel = rangeKind === 'melee' ? '近战' : '远程';
    let value = 0;

    for (const segment of text.split(/[；;]/)) {
        const nextDamageType = MAGE_WARS_ATTACK_DAMAGE_TYPE_LABELS.find((candidate) => (
            segment.includes(`${candidate}攻击`)
        ));
        if (nextDamageType) activeDamageType = nextDamageType;
        if (activeDamageType !== damageType) continue;

        for (const match of segment.matchAll(new RegExp(`${rangeLabel}\\s*\\+\\s*(\\d+)`, 'g'))) {
            const parsed = Number(match[1]);
            if (Number.isFinite(parsed) && parsed > 0) value += parsed;
        }
    }

    return value;
}

export function resolveMageWarsMageEquipmentAttackDiceModifier(
    core: MageWarsCore,
    playerId: PlayerId,
    damageTypes: readonly MageWarsConfigDamageType[],
    rangeKind: 'melee' | 'ranged',
): MageWarsMageEquipmentAttackDiceModifier {
    if (damageTypes.length === 0) return { value: 0, sourceObjectIds: [] };

    const matchingSources = Object.values(core.objects)
        .filter((object) => object.kind === 'equipment' && object.anchoredToPlayerId === playerId)
        .map((object) => {
            const text = resolveMageWarsEquipmentTraitText(object) ?? '';
            const value = damageTypes.reduce((total, damageType) => (
                total + parseMageWarsDamageTypeAttackBonus(text, damageType, rangeKind)
            ), 0);
            return { objectId: object.id, value };
        })
        .filter((source) => source.value > 0);

    return {
        value: matchingSources.reduce((total, source) => total + source.value, 0),
        sourceObjectIds: matchingSources.map((source) => source.objectId),
    };
}

export function resolveMageWarsMageEquipmentTraitText(core: MageWarsCore, playerId: PlayerId): string | undefined {
    const traitText = Object.values(core.objects)
        .filter((object) => object.kind === 'equipment' && object.anchoredToPlayerId === playerId)
        .map(resolveMageWarsEquipmentTraitText)
        .filter((text): text is string => Boolean(text))
        .join('；');

    return traitText.length > 0 ? traitText : undefined;
}

export function createMageWarsObjectArmorDamageModifiers(
    target: { targetObjectId?: string; armor?: number },
    options: { pierce?: number; normalDamage?: number } = {},
): ModifierDef<DamageContext>[] {
    if (!target.targetObjectId || !target.armor || target.armor <= 0) return [];

    const effectiveArmor = Math.min(options.normalDamage ?? Infinity, Math.max(0, target.armor - Math.max(0, options.pierce ?? 0)));
    if (effectiveArmor <= 0) return [];

    return [{
        id: `mage-wars-object-armor-${target.targetObjectId}`,
        type: 'flat',
        value: -effectiveArmor,
        priority: 100,
        source: 'mage-wars-object-armor',
        description: '护甲',
    }];
}

export function resolveMageWarsMageEquipmentRegeneration(
    core: MageWarsCore,
    playerId: PlayerId,
): MageWarsMageEquipmentRegeneration {
    const regenerationSources = Object.values(core.objects)
        .filter((object) => object.kind === 'equipment' && object.anchoredToPlayerId === playerId)
        .map((object) => ({
            objectId: object.id,
            value: Math.max(
                parseMageWarsRegenerationBonus(object.attackOrTraitLine),
                parseMageWarsRegenerationBonus(object.rulesText),
            ),
        }))
        .filter((source) => source.value > 0);

    const mage = core.players[playerId];
    if (mage) {
        if (isMageWarsLimitedLifeArenaObject(core, mage)) return { value: 0, sourceObjectIds: [] };
        for (const grant of resolveMageWarsAttachedVisibleEnchantmentTraitSources(core, mage, 'regeneration')) {
            if (grant.value) regenerationSources.push({ objectId: grant.objectId, value: grant.value });
        }
        for (const source of Object.values(core.objects)) {
            const value = resolveMageWarsSameZoneFriendlyRegenerationAura(source, { ownerId: mage.id, zoneId: mage.mageZoneId });
            if (value > 0) regenerationSources.push({ objectId: source.id, value });
        }
    }
    if (regenerationSources.length === 0) {
        return { value: 0, sourceObjectIds: [] };
    }

    const value = regenerationSources.reduce((best, source) => Math.max(best, source.value), 0);
    return {
        value,
        sourceObjectIds: regenerationSources.map((source) => source.objectId),
    };
}

export function resolveMageWarsMageEquipmentArmor(core: MageWarsCore, playerId: PlayerId): number {
    return Object.values(core.objects).reduce((total, object) => {
        if (object.kind !== 'equipment' || object.anchoredToPlayerId !== playerId || object.sourceSpellCardId === 3712) return total;
        return total + Math.max(
            parseMageWarsArmorBonus(object.attackOrTraitLine),
            parseMageWarsArmorBonus(object.rulesText),
        );
    }, core.players[playerId] ? resolveMageWarsAttachedVisibleEnchantmentModifierValue(core, core.players[playerId], 'armor')
        + (core.players[playerId].temporaryTraits?.armorModifier ?? 0) : 0);
}

export function createMageWarsMageEquipmentArmorDamageModifiers(
    core: MageWarsCore,
    target: { targetPlayerId?: PlayerId },
    options: { pierce?: number; normalDamage?: number } = {},
): ModifierDef<DamageContext>[] {
    if (!target.targetPlayerId) return [];

    const armor = resolveMageWarsMageEquipmentArmor(core, target.targetPlayerId);
    if (armor <= 0) return [];

    const effectiveArmor = Math.min(options.normalDamage ?? Infinity, Math.max(0, armor - Math.max(0, options.pierce ?? 0)));
    if (effectiveArmor <= 0) return [];

    return [{
        id: `mage-wars-mage-equipment-armor-${target.targetPlayerId}`,
        type: 'flat',
        value: -effectiveArmor,
        priority: 100,
        source: 'mage-wars-mage-equipment-armor',
        description: '装备护甲',
    }];
}

export function resolveMageWarsTargetTraitAttackBonus(
    spell: Pick<MageWarsConfigSpellCard, 'spellCardId' | 'attackOrTraitLine'>,
    target: { targetObjectId?: string; nonliving?: boolean; incorporeal?: boolean; flying?: boolean },
): number {
    if (!target.targetObjectId) return 0;
    const line = spell.attackOrTraitLine ?? '';
    const nonliving = target.nonliving ? Number(/对抗非活体(?:生物)?\+?(\d+)/.exec(line)?.[1] ?? 0) : 0;
    const flying = target.flying ? Number(/对抗飞行\+?(\d+)/.exec(line)?.[1] ?? 0) : 0;
    const incorporeal = target.incorporeal ? Number(/对抗虚体\+?(\d+)/.exec(line)?.[1] ?? 0) : 0;
    return nonliving + flying + incorporeal;
}

// 法师战争第 36 页。只处理攻击，先算护甲，第一次仍有伤害时才让护盾耗尽。
// 连击的后续打击可能在同一批事件中产生，须一并检查尚未归约的耗盾记录。
export function attackDamage(core: MageWarsCore, pending: readonly MageWarsEvent[],
    config: DamageCalculationConfig & { damageScope: 'attack' }): MageWarsEvent[] {
    const playerId = config.target.playerId;
    const calculation = createDamageCalculation(config);
    if (core.players[playerId]?.shieldRound !== core.turnNumber
        || pending.some(e => e.type === E.SHIELD_SPENT && e.payload.playerId === playerId)) {
        return calculation.toEvents() as MageWarsEvent[];
    }
    const damage = calculation.resolve().actualDamage;
    if (damage <= 0) return calculation.toEvents() as MageWarsEvent[];
    const absorbed = Math.min(3,damage);
    const reduced = createDamageCalculation({ ...config,
        additionalModifiers: [...(config.additionalModifiers ?? []), {
            id:'voltaric-shield', type:'flat', value:-absorbed, priority:110,
            source:'mw.mage.wizard.voltaric', description:'伏特力盾',
        }],
    });
    return [{ type:E.SHIELD_SPENT, payload:{playerId,absorbed}, timestamp:config.timestamp ?? 0 },
        ...reduced.toEvents() as MageWarsEvent[]];
}
