import {
    createAbilityRegistry,
    type AbilityDef,
} from '../../../engine/primitives/ability';
import type {
    GameConfigAbilityDefinition,
    GameConfigObject,
} from '../../../game-config';
import { materializeMageWarsConfigPackage } from '../data/configPackage';
import { MAGE_WARS_OBJECT_ABILITY_IDS, type MageWarsObjectAbilityId } from './ids';

export const MAGE_WARS_SPELL_ABILITY_PREFIX = 'mw.spell';

export type MageWarsAbilityImplementationStatus = 'implemented' | 'needs-code';

export type MageWarsAbilityTrigger = 'spell-cast';

export type MageWarsObjectAbilityTrigger = 'arena-object-ability';
export type MageWarsObjectAbilitySourceKind = 'creature' | 'attached-equipment' | 'area-conjuration' | 'hidden-enchantment';
export type MageWarsObjectAbilityActionSpeed = 'quick' | 'normal' | 'source-trait';
export type MageWarsObjectAbilityActionCost = 'normal' | 'none';
export type MageWarsObjectAbilityTargetMode =
    | 'self'
    | 'hidden-enchantment'
    | 'living-nonmage'
    | 'living-object'
    | 'friendly-living-animal'
    | 'friendly-living-priest'
    | 'bound-spell';
export type MageWarsObjectAbilityManaCostRule =
    | { type: 'fixed'; amount: number }
    | { type: 'source-trait' };
export type MageWarsObjectAbilityStateDebt =
    | 'temporaryTraits'
    | 'abilityUseRoundNumbers'
    | 'statusTokens';

export type MageWarsSpellAbilityEffect = {
    type: 'requires-code-support';
    objectId: string;
    cardId: number;
    spellType: string;
    summary: string;
};

export interface MageWarsSpellAbilityMeta extends Record<string, unknown> {
    objectId: string;
    cardId: number;
    spellType: string;
    implementationStatus: MageWarsAbilityImplementationStatus;
    typeLine?: string;
    range?: string;
    targetRule?: string;
    printCode?: string;
    sourceContract?: string;
}

export interface MageWarsSpellAbilityDef extends AbilityDef<MageWarsSpellAbilityEffect, MageWarsAbilityTrigger> {
    meta: MageWarsSpellAbilityMeta;
}

export type MageWarsObjectAbilityEffect = {
    type: 'object-ability-runtime';
    summary: string;
};

export interface MageWarsObjectAbilityMeta extends Record<string, unknown> {
    abilityId: MageWarsObjectAbilityId;
    sourceKind: MageWarsObjectAbilitySourceKind;
    sourceSpellCardId: number;
    actionSpeed: MageWarsObjectAbilityActionSpeed;
    actionCost: MageWarsObjectAbilityActionCost;
    manaCost: MageWarsObjectAbilityManaCostRule;
    targetMode: MageWarsObjectAbilityTargetMode;
    implementationStatus: MageWarsAbilityImplementationStatus;
    stateDebt?: MageWarsObjectAbilityStateDebt[];
}

export interface MageWarsObjectAbilityDef extends AbilityDef<MageWarsObjectAbilityEffect, MageWarsObjectAbilityTrigger> {
    id: MageWarsObjectAbilityId;
    meta: MageWarsObjectAbilityMeta;
}

export interface MageWarsAbilityGapSummary {
    total: number;
    implemented: number;
    needsCode: number;
    bySpellType: Record<string, {
        total: number;
        implemented: number;
        needsCode: number;
    }>;
}

function isStandardStartingSpellObject(object: GameConfigObject): boolean {
    return object.tags?.includes('standard-starting-spell') === true;
}

function readNumber(value: unknown, context: string): number {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
        throw new Error(`invalid Mage Wars spell ability number at ${context}`);
    }
    return value;
}

function readString(value: unknown, fallback: string): string {
    return typeof value === 'string' && value.length > 0 ? value : fallback;
}

function readOptionalString(value: unknown): string | undefined {
    return typeof value === 'string' && value.length > 0 ? value : undefined;
}

export function getMageWarsSpellAbilityId(cardId: number): string {
    return `${MAGE_WARS_SPELL_ABILITY_PREFIX}.${cardId}`;
}

export function buildMageWarsSpellAbilityDefs(): MageWarsSpellAbilityDef[] {
    return materializeMageWarsConfigPackage().package.objects
        .filter(isStandardStartingSpellObject)
        .map((object) => {
            const data = object.data ?? {};
            const cardId = readNumber(data.cardId, `${object.id}.data.cardId`);
            const spellType = readString(data.spellType, 'unknown');
            const implementationStatus: MageWarsAbilityImplementationStatus = data.requiresCodeSupport === true
                ? 'needs-code'
                : 'implemented';
            const effectSummary = object.text ?? readString(data.attackOrTraitLine, object.name);
            const effects: MageWarsSpellAbilityEffect[] = implementationStatus === 'needs-code'
                ? [{
                    type: 'requires-code-support',
                    objectId: object.id,
                    cardId,
                    spellType,
                    summary: effectSummary,
                }]
                : [];

            return {
                id: getMageWarsSpellAbilityId(cardId),
                name: object.name,
                description: object.text,
                trigger: 'spell-cast',
                effects,
                tags: Array.from(new Set([
                    'mage-wars',
                    'standard-starting-spell',
                    `spell-type:${spellType}`,
                    `implementation:${implementationStatus}`,
                    ...(object.tags ?? []),
                ])),
                meta: {
                    objectId: object.id,
                    cardId,
                    spellType,
                    implementationStatus,
                    typeLine: readOptionalString(data.typeLine),
                    range: readOptionalString(data.range),
                    targetRule: readOptionalString(data.targetRule),
                    printCode: readOptionalString(data.printCode),
                    sourceContract: readOptionalString(data.sourceContract),
                },
            };
        });
}

export const mageWarsAbilityRegistry = createAbilityRegistry<MageWarsSpellAbilityDef>('mage-wars-spell-abilities');
mageWarsAbilityRegistry.registerAll(buildMageWarsSpellAbilityDefs());

export const mageWarsObjectAbilityDefs: MageWarsObjectAbilityDef[] = [
    {
        id: MAGE_WARS_OBJECT_ABILITY_IDS.ASYRAN_TEMPLE_PLACE_MANA,
        name: '阿希拉神殿放置法力',
        description: '每回合最多两次，令一个友方牧师生物使用标准行动，为阿希拉神殿放置1点法力。',
        trigger: 'arena-object-ability',
        effects: [{ type: 'object-ability-runtime', summary: 'spend a friendly priest creature action to place one mana' }],
        tags: ['mage-wars', 'object-ability', 'source:area-conjuration', 'implementation:implemented'],
        meta: {
            abilityId: MAGE_WARS_OBJECT_ABILITY_IDS.ASYRAN_TEMPLE_PLACE_MANA,
            sourceKind: 'area-conjuration',
            sourceSpellCardId: 2203,
            actionSpeed: 'source-trait',
            actionCost: 'none',
            manaCost: { type: 'fixed', amount: 0 },
            targetMode: 'friendly-living-priest',
            implementationStatus: 'implemented',
            stateDebt: ['abilityUseRoundNumbers'],
        },
    },
    {
        id: MAGE_WARS_OBJECT_ABILITY_IDS.BLUE_GREMLIN_SWIFT_TELEPORT,
        name: '蓝色精怪迅捷传送',
        description: '以迅捷传送临时获得迅捷和传送移动。',
        trigger: 'arena-object-ability',
        effects: [{ type: 'object-ability-runtime', summary: 'grant swift and teleport movement' }],
        tags: ['mage-wars', 'object-ability', 'source:creature', 'implementation:implemented'],
        meta: {
            abilityId: MAGE_WARS_OBJECT_ABILITY_IDS.BLUE_GREMLIN_SWIFT_TELEPORT,
            sourceKind: 'creature',
            sourceSpellCardId: 2822,
            actionSpeed: 'normal',
            actionCost: 'none',
            manaCost: { type: 'fixed', amount: 1 },
            targetMode: 'self',
            implementationStatus: 'implemented',
            stateDebt: ['temporaryTraits'],
        },
    },
    {
        id: MAGE_WARS_OBJECT_ABILITY_IDS.VAMPIRESS_FLIGHT,
        name: '死魂吸血鬼飞行',
        description: '激活时支付 1 法力，获得飞行直到行动阶段结束。',
        trigger: 'arena-object-ability',
        effects: [{ type: 'object-ability-runtime', summary: 'grant flight for this action' }],
        tags: ['mage-wars', 'object-ability', 'source:creature', 'implementation:implemented'],
        meta: {
            abilityId: MAGE_WARS_OBJECT_ABILITY_IDS.VAMPIRESS_FLIGHT,
            sourceKind: 'creature',
            sourceSpellCardId: 2902,
            actionSpeed: 'normal',
            actionCost: 'none',
            manaCost: { type: 'fixed', amount: 1 },
            targetMode: 'self',
            implementationStatus: 'implemented',
            stateDebt: ['temporaryTraits'],
        },
    },
    {
        id: MAGE_WARS_OBJECT_ABILITY_IDS.RAVEN_EYE,
        name: '乌鸦之眼',
        description: '查看距离 0 至 2 格的一个暗置结界，保持其暗置状态。',
        trigger: 'arena-object-ability',
        effects: [{ type: 'object-ability-runtime', summary: 'inspect one hidden enchantment privately' }],
        tags: ['mage-wars', 'object-ability', 'source:creature', 'implementation:implemented'],
        meta: {
            abilityId: MAGE_WARS_OBJECT_ABILITY_IDS.RAVEN_EYE,
            sourceKind: 'creature',
            sourceSpellCardId: 2908,
            actionSpeed: 'quick',
            actionCost: 'normal',
            manaCost: { type: 'fixed', amount: 0 },
            targetMode: 'hidden-enchantment',
            implementationStatus: 'implemented',
            stateDebt: [],
        },
    },
    {
        id: MAGE_WARS_OBJECT_ABILITY_IDS.ASYRAN_CLERIC_HEALING_LIGHT,
        name: '治疗之光',
        description: '治疗距离 1 内的一个活物对象。',
        trigger: 'arena-object-ability',
        effects: [{ type: 'object-ability-runtime', summary: 'roll one healing die for a living object' }],
        tags: ['mage-wars', 'object-ability', 'source:creature', 'implementation:implemented'],
        meta: {
            abilityId: MAGE_WARS_OBJECT_ABILITY_IDS.ASYRAN_CLERIC_HEALING_LIGHT,
            sourceKind: 'creature',
            sourceSpellCardId: 2811,
            actionSpeed: 'normal',
            actionCost: 'normal',
            manaCost: { type: 'fixed', amount: 0 },
            targetMode: 'living-object',
            implementationStatus: 'implemented',
        },
    },
    {
        id: MAGE_WARS_OBJECT_ABILITY_IDS.GREY_ANGEL_REDEMPTION_SACRIFICE,
        name: '救赎献祭',
        description: '献祭灰衣天使并治疗一个活物对象。',
        trigger: 'arena-object-ability',
        effects: [{ type: 'object-ability-runtime', summary: 'roll six healing dice and defeat the source object' }],
        tags: ['mage-wars', 'object-ability', 'source:creature', 'implementation:implemented'],
        meta: {
            abilityId: MAGE_WARS_OBJECT_ABILITY_IDS.GREY_ANGEL_REDEMPTION_SACRIFICE,
            sourceKind: 'creature',
            sourceSpellCardId: 2907,
            actionSpeed: 'normal',
            actionCost: 'normal',
            manaCost: { type: 'fixed', amount: 0 },
            targetMode: 'living-object',
            implementationStatus: 'implemented',
        },
    },
    {
        id: MAGE_WARS_OBJECT_ABILITY_IDS.BINSARA_HAND,
        name: '宾莎拉之手',
        description: '每回合一次，在任意友方生物的行动阶段之前或之后，使一个活体生物获得护甲 +1 或近战 +1 直到本轮结束，或为其治疗 1 点伤害。',
        trigger: 'arena-object-ability',
        effects: [{ type: 'object-ability-runtime', summary: 'grant round-scoped armor or melee, or heal one damage' }],
        tags: ['mage-wars', 'object-ability', 'source:area-conjuration', 'implementation:implemented'],
        meta: {
            abilityId: MAGE_WARS_OBJECT_ABILITY_IDS.BINSARA_HAND,
            sourceKind: 'area-conjuration',
            sourceSpellCardId: 2219,
            actionSpeed: 'source-trait',
            actionCost: 'none',
            manaCost: { type: 'fixed', amount: 0 },
            targetMode: 'living-object',
            implementationStatus: 'implemented',
            stateDebt: ['temporaryTraits', 'abilityUseRoundNumbers'],
        },
    },
    {
        id: MAGE_WARS_OBJECT_ABILITY_IDS.DECOY_REVEAL,
        name: '展示诱饵',
        description: '展示诱饵并立即摧毁它。',
        trigger: 'arena-object-ability',
        effects: [{ type: 'object-ability-runtime', summary: 'reveal and consume decoy' }],
        tags: ['mage-wars', 'object-ability', 'source:hidden-enchantment', 'implementation:implemented'],
        meta: {
            abilityId: MAGE_WARS_OBJECT_ABILITY_IDS.DECOY_REVEAL,
            sourceKind: 'hidden-enchantment',
            sourceSpellCardId: 1811,
            actionSpeed: 'source-trait',
            actionCost: 'none',
            manaCost: { type: 'fixed', amount: 0 },
            targetMode: 'self',
            implementationStatus: 'implemented',
        },
    },
    {
        id: MAGE_WARS_OBJECT_ABILITY_IDS.GUARDIAN_CROWN,
        name: '天护皇冠',
        description: '每轮一次，支付 2 点法力，给距离 0 至 1 格的非法师活体生物放置一枚护甲 +1 记号。',
        trigger: 'arena-object-ability',
        effects: [{ type: 'object-ability-runtime', summary: 'place one permanent armor marker' }],
        tags: ['mage-wars', 'object-ability', 'source:attached-equipment', 'implementation:implemented'],
        meta: {
            abilityId: MAGE_WARS_OBJECT_ABILITY_IDS.GUARDIAN_CROWN,
            sourceKind: 'attached-equipment',
            sourceSpellCardId: 3712,
            actionSpeed: 'quick',
            actionCost: 'normal',
            manaCost: { type: 'fixed', amount: 2 },
            targetMode: 'living-nonmage',
            implementationStatus: 'implemented',
            stateDebt: ['abilityUseRoundNumbers'],
        },
    },
    {
        id: MAGE_WARS_OBJECT_ABILITY_IDS.BEAST_STAFF,
        name: '群兽法杖',
        description: '兽王装备主动能力，给友方动物临时近战加成或治疗。',
        trigger: 'arena-object-ability',
        effects: [{ type: 'object-ability-runtime', summary: 'grant an animal melee bonus or roll healing dice' }],
        tags: ['mage-wars', 'object-ability', 'source:attached-equipment', 'implementation:implemented'],
        meta: {
            abilityId: MAGE_WARS_OBJECT_ABILITY_IDS.BEAST_STAFF,
            sourceKind: 'attached-equipment',
            sourceSpellCardId: 3710,
            actionSpeed: 'source-trait',
            actionCost: 'none',
            manaCost: { type: 'source-trait' },
            targetMode: 'friendly-living-animal',
            implementationStatus: 'implemented',
            stateDebt: ['temporaryTraits', 'abilityUseRoundNumbers'],
        },
    },
    {
        id: MAGE_WARS_OBJECT_ABILITY_IDS.ELEMENTAL_STAFF_BIND,
        name: '元素魔杖',
        description: '元素魔杖重新绑定一个合法元素法术。',
        trigger: 'arena-object-ability',
        effects: [{ type: 'object-ability-runtime', summary: 'rebind an elemental spell card' }],
        tags: ['mage-wars', 'object-ability', 'source:attached-equipment', 'implementation:implemented'],
        meta: {
            abilityId: MAGE_WARS_OBJECT_ABILITY_IDS.ELEMENTAL_STAFF_BIND,
            sourceKind: 'attached-equipment',
            sourceSpellCardId: 3716,
            actionSpeed: 'quick',
            actionCost: 'none',
            manaCost: { type: 'fixed', amount: 3 },
            targetMode: 'bound-spell',
            implementationStatus: 'implemented',
        },
    },
    {
        id: MAGE_WARS_OBJECT_ABILITY_IDS.MAGE_STAFF_BIND,
        name: '法师魔杖',
        description: '法师魔杖重新绑定一个合法咒语类法术。',
        trigger: 'arena-object-ability',
        effects: [{ type: 'object-ability-runtime', summary: 'rebind a non-epic incantation spell card' }],
        tags: ['mage-wars', 'object-ability', 'source:attached-equipment', 'implementation:implemented'],
        meta: {
            abilityId: MAGE_WARS_OBJECT_ABILITY_IDS.MAGE_STAFF_BIND,
            sourceKind: 'attached-equipment',
            sourceSpellCardId: 3725,
            actionSpeed: 'quick',
            actionCost: 'none',
            manaCost: { type: 'fixed', amount: 3 },
            targetMode: 'bound-spell',
            implementationStatus: 'implemented',
        },
    },
];

export const mageWarsObjectAbilityRegistry = createAbilityRegistry<MageWarsObjectAbilityDef>('mage-wars-object-abilities');
mageWarsObjectAbilityRegistry.registerAll(mageWarsObjectAbilityDefs);

export function getMageWarsSpellAbilityDef(cardId: number): MageWarsSpellAbilityDef | undefined {
    return mageWarsAbilityRegistry.get(getMageWarsSpellAbilityId(cardId));
}

export function buildMageWarsConfigAbilityCatalog(): Record<string, GameConfigAbilityDefinition> {
    return Object.fromEntries(mageWarsAbilityRegistry.getAll().map((def) => [
        def.id,
        {
            abilityId: def.id,
            implementationStatus: def.meta.implementationStatus,
            allowExtraParams: true,
        },
    ]));
}

export function summarizeMageWarsAbilityGaps(): MageWarsAbilityGapSummary {
    const summary: MageWarsAbilityGapSummary = {
        total: 0,
        implemented: 0,
        needsCode: 0,
        bySpellType: {},
    };

    for (const def of mageWarsAbilityRegistry.getAll()) {
        const bucket = summary.bySpellType[def.meta.spellType] ?? {
            total: 0,
            implemented: 0,
            needsCode: 0,
        };
        summary.total += 1;
        bucket.total += 1;
        if (def.meta.implementationStatus === 'implemented') {
            summary.implemented += 1;
            bucket.implemented += 1;
        } else {
            summary.needsCode += 1;
            bucket.needsCode += 1;
        }
        summary.bySpellType[def.meta.spellType] = bucket;
    }

    return summary;
}
