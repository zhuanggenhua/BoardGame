import type { FxCellCoord, FxContext, FxParams } from '../../../engine/fx';
import type { EventStreamEntry, PlayerId } from '../../../engine/types';
import type { MageWarsCore, MageWarsEvent } from '../domain';
import { MAGE_WARS_EVENTS } from '../domain/events';
import type { ArenaZoneId } from '../domain/ids';
import {
    getMageWarsObjectAttackProfile,
    resolveMageWarsSpellAttackRangeKind,
} from '../domain/spellRules';
import { MW_FX, type MageWarsFxCue } from './fxCues';

export interface MageWarsFxInstruction {
    sourceEventId: number;
    cue: MageWarsFxCue;
    ctx: FxContext;
    params?: FxParams;
}

function resolveZoneCell(core: MageWarsCore, zoneId?: ArenaZoneId): FxCellCoord | null {
    if (!zoneId) return null;
    const zone = core.arena.find((candidate) => candidate.id === zoneId);
    return zone ? { row: zone.row, col: zone.col } : null;
}

export function resolvePlayerCell(core: MageWarsCore, playerId?: PlayerId): FxCellCoord | null {
    if (!playerId) return null;
    return resolveZoneCell(core, core.players[playerId]?.mageZoneId);
}

function resolveObjectCell(core: MageWarsCore, objectId?: string): FxCellCoord | null {
    if (!objectId) return null;
    return resolveZoneCell(core, core.objects[objectId]?.zoneId);
}

function measureCellDistance(source: FxCellCoord, target: FxCellCoord): number {
    return Math.abs(source.row - target.row) + Math.abs(source.col - target.col);
}

function resolveIntensity(amount: number | undefined): FxContext['intensity'] {
    return amount !== undefined && amount >= 6 ? 'strong' : 'normal';
}

export function mapMageWarsEventToFx(
    entry: EventStreamEntry,
    core: MageWarsCore,
): MageWarsFxInstruction | null {
    const event = entry.event as MageWarsEvent;

    if (event.type === MAGE_WARS_EVENTS.ARENA_OBJECT_DEFENSE_ROLLED || event.type === MAGE_WARS_EVENTS.MAGE_DEFENSE_ROLLED) {
        const defender = event.type === MAGE_WARS_EVENTS.ARENA_OBJECT_DEFENSE_ROLLED
            ? { cell: resolveObjectCell(core, event.payload.defenderObjectId), ref: { defenderObjectId: event.payload.defenderObjectId } }
            : { cell: resolvePlayerCell(core, event.payload.defenderId), ref: { defenderId: event.payload.defenderId } };
        if (!defender.cell) return null;
        return {
            sourceEventId: entry.id,
            cue: MW_FX.DEFENSE_ROLL,
            ctx: { cell: defender.cell, intensity: event.payload.success ? 'strong' : 'normal' },
            params: {
                rawEffectDieResult: event.payload.rawEffectDieResult,
                effectDieResult: event.payload.modifiedEffectDieResult,
                defenseMinRoll: event.payload.defenseMinRoll,
                defenseSuccess: event.payload.success,
                ...defender.ref,
            },
        };
    }

    if (event.type === MAGE_WARS_EVENTS.SPELL_COUNTERED) {
        const cell = resolvePlayerCell(core, event.payload.spellOwnerId);
        if (!cell) return null;
        return {
            sourceEventId: entry.id,
            cue: MW_FX.SPELL_COUNTERED,
            ctx: { cell },
            params: {
                responseCardId: event.payload.responseCardId,
                spellCardId: event.payload.spellCardId,
            },
        };
    }

    if (event.type === MAGE_WARS_EVENTS.SPELL_CAST_RESOLVED) {
        return null;
    }

    if (event.type === MAGE_WARS_EVENTS.ARENA_OBJECT_SUMMONED) {
        const { object } = event.payload;
        if (object.kind !== 'creature' && object.kind !== 'conjuration') return null;

        const target = resolveZoneCell(core, object.zoneId);
        if (!target) return null;

        return {
            sourceEventId: entry.id,
            cue: MW_FX.SUMMON,
            ctx: {
                cell: target,
                intensity: object.life >= 6 ? 'strong' : 'normal',
            },
            params: {
                objectId: object.id,
                objectKind: object.kind,
                ownerId: object.ownerId,
                sourceSpellCardId: object.sourceSpellCardId,
            },
        };
    }

    if (event.type === MAGE_WARS_EVENTS.ATTACK_DECLARED) {
        const payload = event.payload;
        const source = resolvePlayerCell(core, payload.attackerId);
        const target = resolvePlayerCell(core, payload.defenderId);
        if (!target) return null;

        return {
            sourceEventId: entry.id,
            cue: MW_FX.ATTACK_IMPACT,
            ctx: {
                cell: target,
                intensity: resolveIntensity(payload.baseDamage),
            },
            params: {
                source,
                attackerId: payload.attackerId,
                defenderId: payload.defenderId,
                targetPlayerId: payload.defenderId,
                diceResults: payload.diceResults,
                diceCritical: payload.diceCritical,
                damageAmount: payload.baseDamage,
                rangeKind: 'melee',
            },
        };
    }

    if (event.type === MAGE_WARS_EVENTS.ARENA_OBJECT_ATTACK_DECLARED) {
        const payload = event.payload;
        const source = payload.attackerObjectId
            ? resolveObjectCell(core, payload.attackerObjectId)
            : resolvePlayerCell(core, payload.ownerId);
        const target = resolveZoneCell(core, payload.targetZoneId)
            ?? resolvePlayerCell(core, payload.targetPlayerId)
            ?? resolveObjectCell(core, payload.targetObjectId);
        if (!target) return null;

        const attackerObject = payload.attackerObjectId ? core.objects[payload.attackerObjectId] : undefined;
        return {
            sourceEventId: entry.id,
            cue: MW_FX.ATTACK_IMPACT,
            ctx: {
                cell: target,
                intensity: resolveIntensity(payload.baseDamage),
            },
            params: {
                source,
                attackerId: payload.attackerObjectId ?? payload.ownerId,
                ...(payload.attackerObjectId ? { sourceObjectId: payload.attackerObjectId } : {}),
                defenderId: payload.targetPlayerId ?? payload.targetObjectId,
                targetPlayerId: payload.targetPlayerId,
                targetObjectId: payload.targetObjectId,
                attackProfileId: payload.attackProfileId,
                strikeIndex: payload.strikeIndex,
                strikeCount: payload.strikeCount,
                rangeKind: attackerObject
                    ? getMageWarsObjectAttackProfile(
                        attackerObject,
                        payload.attackProfileId,
                    )?.rangeKind ?? 'melee'
                    : 'melee',
                targetZoneId: payload.targetZoneId,
                diceResults: payload.diceResults,
                diceCritical: payload.diceCritical,
                effectDieResult: payload.effectDieResult,
                rawEffectDieResult: payload.rawEffectDieResult,
                damageAmount: payload.baseDamage,
            },
        };
    }

    if (event.type === MAGE_WARS_EVENTS.SPELL_ATTACK_ROLLED) {
        const payload = event.payload;
        const source = resolveZoneCell(core, payload.chainSourceZoneId)
            ?? resolvePlayerCell(core, payload.playerId);
        const target = resolvePlayerCell(core, payload.targetPlayerId)
            ?? resolveObjectCell(core, payload.targetObjectId)
            ?? resolveZoneCell(core, payload.targetZoneId);
        if (!target) return null;
        const rangeKind = resolveMageWarsSpellAttackRangeKind(payload.spellCardId);

        return {
            sourceEventId: entry.id,
            cue: MW_FX.ATTACK_IMPACT,
            ctx: {
                cell: target,
                intensity: resolveIntensity(payload.baseDamage),
            },
            params: {
                source,
                attackerId: payload.playerId,
                defenderId: payload.targetPlayerId ?? payload.targetObjectId,
                targetPlayerId: payload.targetPlayerId,
                targetObjectId: payload.targetObjectId,
                targetZoneId: payload.targetZoneId,
                spellCardId: payload.spellCardId,
                sourceAbilityId: payload.sourceAbilityId,
                ...(rangeKind ? { rangeKind } : {}),
                diceResults: payload.diceResults,
                diceCritical: payload.diceCritical,
                effectDieResult: payload.effectDieResult,
                rawEffectDieResult: payload.rawEffectDieResult,
                damageAmount: payload.baseDamage,
            },
        };
    }

    if (event.type === MAGE_WARS_EVENTS.SPELL_PUSH_RESOLVED) {
        const payload = event.payload;
        const source = resolveZoneCell(core, payload.fromZoneId);
        const target = resolveZoneCell(core, payload.toZoneId);
        if (!source || !target) return null;

        return {
            sourceEventId: entry.id,
            cue: MW_FX.SPELL_PUSH,
            ctx: {
                cell: target,
                intensity: 'normal',
            },
            params: {
                source,
                playerId: payload.playerId,
                spellCardId: payload.spellCardId,
                sourceAbilityId: payload.sourceAbilityId,
                targetPlayerId: payload.targetPlayerId,
                targetObjectId: payload.targetObjectId,
                sourceSpellCardId: payload.targetObjectId
                    ? core.objects[payload.targetObjectId]?.sourceSpellCardId
                    : undefined,
                mageId: payload.targetPlayerId
                    ? core.players[payload.targetPlayerId]?.mageId
                    : undefined,
                fromZoneId: payload.fromZoneId,
                toZoneId: payload.toZoneId,
            },
        };
    }

    if (event.type === MAGE_WARS_EVENTS.MAGE_MOVED) {
        const payload = event.payload;
        const source = resolveZoneCell(core, payload.fromZoneId);
        const target = resolveZoneCell(core, payload.toZoneId);
        if (!source || !target || measureCellDistance(source, target) === 0) return null;

        return {
            sourceEventId: entry.id,
            cue: MW_FX.MOVE,
            ctx: { cell: target, intensity: 'normal' },
            params: {
                source,
                playerId: payload.playerId,
                targetPlayerId: payload.playerId,
                objectId: payload.playerId,
                mageId: core.players[payload.playerId]?.mageId,
                fromZoneId: payload.fromZoneId,
                toZoneId: payload.toZoneId,
            },
        };
    }

    if (event.type === MAGE_WARS_EVENTS.ARENA_OBJECT_MOVED) {
        const payload = event.payload;
        const source = resolveZoneCell(core, payload.fromZoneId);
        const target = resolveZoneCell(core, payload.toZoneId);
        if (!source || !target) return null;
        const usesTeleportMovement = payload.movementMode === 'teleport';
        const distance = measureCellDistance(source, target);
        if (usesTeleportMovement) {
            return {
                sourceEventId: entry.id,
                cue: MW_FX.SPELL_TELEPORT,
                ctx: {
                    cell: target,
                    intensity: distance > 1 ? 'strong' : 'normal',
                },
                params: {
                    source,
                    ownerId: payload.ownerId,
                    objectId: payload.objectId,
                    targetObjectId: payload.objectId,
                    fromZoneId: payload.fromZoneId,
                    toZoneId: payload.toZoneId,
                    movementMode: payload.movementMode ?? 'normal',
                    actionCost: payload.actionCost,
                    sourceAbilityId: payload.sourceAbilityId,
                    distance,
                },
            };
        }
        if (distance === 0) return null;

        return {
            sourceEventId: entry.id,
            cue: MW_FX.MOVE,
            ctx: { cell: target, intensity: 'normal' },
            params: {
                source,
                ownerId: payload.ownerId,
                objectId: payload.objectId,
                targetObjectId: payload.objectId,
                sourceSpellCardId: core.objects[payload.objectId]?.sourceSpellCardId,
                fromZoneId: payload.fromZoneId,
                toZoneId: payload.toZoneId,
                movementMode: payload.movementMode ?? 'normal',
            },
        };
    }

    if (event.type === MAGE_WARS_EVENTS.SPELL_HEALING_ROLLED) {
        const payload = event.payload;
        const target = resolveObjectCell(core, payload.targetObjectId)
            ?? resolvePlayerCell(core, payload.targetPlayerId)
            ?? resolveZoneCell(core, payload.targetZoneId);
        if (!target) return null;

        return {
            sourceEventId: entry.id,
            cue: MW_FX.HEALING_IMPACT,
            ctx: {
                cell: target,
                intensity: resolveIntensity(payload.actualHealing),
            },
            params: {
                targetPlayerId: payload.targetPlayerId,
                targetObjectId: payload.targetObjectId,
                targetZoneId: payload.targetZoneId,
                spellCardId: payload.spellCardId,
                sourceAbilityId: payload.sourceAbilityId,
                diceResults: payload.diceResults,
                healingAmount: payload.healing,
                actualHealing: payload.actualHealing,
            },
        };
    }

    if (event.type === MAGE_WARS_EVENTS.SPELL_TELEPORT_RESOLVED) {
        const payload = event.payload;
        const source = resolveZoneCell(core, payload.fromZoneId);
        const target = resolveZoneCell(core, payload.toZoneId);
        if (!source || !target) return null;

        return {
            sourceEventId: entry.id,
            cue: MW_FX.SPELL_TELEPORT,
            ctx: {
                cell: target,
                intensity: payload.distance > 1 ? 'strong' : 'normal',
            },
            params: {
                source,
                playerId: payload.playerId,
                spellCardId: payload.spellCardId,
                sourceAbilityId: payload.sourceAbilityId,
                targetObjectId: payload.targetObjectId,
                fromZoneId: payload.fromZoneId,
                toZoneId: payload.toZoneId,
                distance: payload.distance,
            },
        };
    }

    if (event.type === 'DAMAGE_DEALT') {
        const payload = event.payload;
        const target = resolvePlayerCell(core, payload.targetId)
            ?? resolveObjectCell(core, payload.targetId);
        if (!target) return null;

        const damageAmount = payload.actualDamage ?? payload.amount;
        return {
            sourceEventId: entry.id,
            cue: MW_FX.DAMAGE_IMPACT,
            ctx: {
                cell: target,
                intensity: resolveIntensity(damageAmount),
            },
            params: {
                targetId: payload.targetId,
                damageAmount,
                sourceAbilityId: payload.sourceAbilityId,
            },
        };
    }

    return null;
}
