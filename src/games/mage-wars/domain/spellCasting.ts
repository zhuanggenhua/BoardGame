import { MAGE_IDS } from './ids';
import type { MageWarsConfigSpellCard } from '../data/configPackage';
import type { MageWarsArenaObjectState, MageWarsCore, MageWarsPhase, MageWarsSpellCasterRef, MageWarsSpellcastingSource } from './core-types';

export function canUseArcaneZap(core: MageWarsCore, playerId: string): boolean {
    const player = core.players[playerId];
    return player?.mageId === MAGE_IDS.WIZARD_APPRENTICE && player.zapRound !== core.turnNumber;
}

export type MageWarsSpellcastingSourceKind = 'familiar' | 'spawn-point';
export type MageWarsSpellCastMode = 'quickcast' | 'action' | 'deployment';

/** 魔宠支付结界施放费；立即展示的展示费由法师支付。 */
export function resolveMageWarsObjectManaContribution(
    object: Pick<MageWarsArenaObjectState, 'mana'>,
    spell: Pick<MageWarsConfigSpellCard, 'spellType' | 'rawCost'>,
    totalCost: number,
): number {
    const castCost = spell.spellType === '结界'
        ? Number(/^(\d+)/.exec(spell.rawCost ?? '')?.[1] ?? 0)
        : totalCost;
    return Math.min(object.mana ?? 0, totalCost, castCost);
}

export function getMageWarsSpellcastingSourceKind(
    source: MageWarsSpellcastingSource | undefined,
): MageWarsSpellcastingSourceKind | undefined {
    if (!source) return undefined;
    return source.kind ?? 'familiar';
}

export function isMageWarsConfiguredSpellcastingSource(
    source: MageWarsSpellcastingSource | undefined,
): boolean {
    const channeling = source?.channeling;
    return Boolean(
        source
        && source.kind
        && source.phase
        && source.allowedSpellTypes?.length
        && Number.isInteger(channeling)
        && channeling !== undefined
        && channeling >= 0,
    );
}

export function isMageWarsSpellcastingObject(object: MageWarsArenaObjectState): boolean {
    const kind = getMageWarsSpellcastingSourceKind(object.spellcastingSource);
    return (kind === 'familiar' && object.kind === 'creature')
        || (kind === 'spawn-point' && object.kind === 'conjuration');
}

export function isMageWarsSpellCasterRef(value: unknown): value is MageWarsSpellCasterRef {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
    const candidate = value as Record<string, unknown>;
    if (candidate.kind === 'mage') {
        return typeof candidate.playerId === 'string';
    }
    return candidate.kind === 'arena-object'
        && typeof candidate.objectId === 'string'
        && typeof candidate.ownerId === 'string';
}

export function resolveMageWarsSpellCasterRef(
    core: MageWarsCore,
    controllerId: string,
    casterObjectId?: string,
): MageWarsSpellCasterRef | undefined {
    if (casterObjectId === undefined) {
        return { kind: 'mage', playerId: controllerId };
    }

    const object = core.objects[casterObjectId];
    if (
        !object
        || object.ownerId !== controllerId
        || !isMageWarsSpellcastingObject(object)
    ) {
        return undefined;
    }

    return {
        kind: 'arena-object',
        objectId: object.id,
        ownerId: object.ownerId,
    };
}

// 兽王的快速召唤只改变本次施法速度，不改变牌面或再生点的施法方式。
export function resolveMageWarsCastSpeed(
    core: MageWarsCore, caster: MageWarsSpellCasterRef, spell: MageWarsConfigSpellCard,
    phase: MageWarsPhase, requestQuickSummon = false,
): MageWarsConfigSpellCard {
    if (caster.kind !== 'mage' || spell.spellType !== '生物' || spell.level !== 1
        || !spell.typeLine?.includes('动物')) return spell;
    const mage = core.players[caster.playerId];
    if (mage?.mageId !== MAGE_IDS.BEASTMASTER_APPRENTICE || mage.quickSummonRound === core.turnNumber) return spell;
    // 第 33 页。移动后剩余的快速行动和独立快速施法标记都能用于快速召唤。
    const afterMove = phase === 'creatureAction' && mage.temporaryTraits?.quickActionAfterMoveAvailable;
    if (!afterMove && !requestQuickSummon && phase === 'creatureAction'
        && mage.actionReady && !core.activeCreatureAction?.objectId) return spell;
    return { ...spell, spellActionSpeed: 'quick' };
}

export function resolveMageWarsMageSpellCastMode(
    phase: MageWarsPhase,
    spell: Pick<MageWarsConfigSpellCard, 'spellActionSpeed'>,
    options: { stunned: boolean; quickcastReady: boolean },
): MageWarsSpellCastMode | undefined {
    if (spell.spellActionSpeed === 'quick') {
        if (phase === 'creatureAction' && (options.stunned || !options.quickcastReady)) return 'action';
        return phase === 'initiativeQuickcast' || phase === 'finalQuickcast' || phase === 'creatureAction'
            ? 'quickcast'
            : undefined;
    }
    if (spell.spellActionSpeed === 'standard') {
        return phase === 'creatureAction' ? 'action' : undefined;
    }
    return undefined;
}

export function resolveMageWarsSpellCastMode(
    phase: MageWarsPhase,
    caster: MageWarsSpellCasterRef,
    spell: Pick<MageWarsConfigSpellCard, 'spellActionSpeed'>,
    options: { stunned: boolean; quickcastReady: boolean },
): MageWarsSpellCastMode | undefined {
    if (caster.kind === 'mage') return resolveMageWarsMageSpellCastMode(phase, spell, options);
    if (phase === 'deployment') return 'deployment';
    if (phase === 'creatureAction') return 'action';
    return undefined;
}
