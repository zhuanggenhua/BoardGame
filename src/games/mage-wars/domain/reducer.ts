import { applyMageGift } from './standardMageChoices';
import { findWall, updateCombatTarget } from './wallTargets';
import type { MageWarsArenaObjectState, MageWarsCore, MageWarsEvent, MageWarsPlayerState } from './types';
import { ARCANE_ZAP, getMageWarsSpellCardFromConfig } from '../data/configPackage';
import { MAGE_IDS, MAGE_WARS_OBJECT_ABILITY_IDS } from './ids';
import { MAGE_WARS_EVENTS } from './events';
import {
    addArenaObject,
    moveArenaOccupant,
    moveArenaObject,
    removeArenaObject,
    updateArenaObject,
    updatePlayer,
} from './utils';
import {
    isMageWarsArenaObjectHinderedInZone,
    getMageWarsObjectAttackProfile,
    isMageWarsLimitedLifeArenaObject,
    isMageWarsLivingArenaObject,
    isMageWarsSlowArenaObject,
    isMageWarsSwiftArenaObject,
    isMageWarsQuickSpellCounterResponseCardId,
    resolveMageWarsObjectEffectiveLife,
    resolveMageWarsZoneMaxMovementActionsPerTurn,
} from './spellRules';
import {
    applyMovementTemporaryTraits,
    applyObjectAbilityTemporaryGrants,
    applyTemporaryTraitGain,
    clearPostMoveAttackTraits,
    clearTemporaryTraits,
    hasExpiredRoundScopedTemporaryTraits,
    hasTemporaryQuickActionAfterMove,
    hasTemporarySwift,
} from './temporaryTraits';
import { recordObjectAbilityUseInRound } from './objectAbilityUsage';
import { applyStatusTokenPlacement, applyStatusTokenRemoval } from './statusTokens';

function removePreparedSpell(preparedSpellCardIds: number[], spellCardId: number): number[] {
    let removed = false;
    return preparedSpellCardIds.filter((candidate) => {
        if (!removed && candidate === spellCardId) {
            removed = true;
            return false;
        }
        return true;
    });
}

function removeOneCard(cardIds: readonly number[], spellCardId: number): number[] {
    let removed = false;
    return cardIds.filter((candidate) => {
        if (!removed && candidate === spellCardId) {
            removed = true;
            return false;
        }
        return true;
    });
}

function clearDefenseUsesThisRound(object: MageWarsArenaObjectState): MageWarsArenaObjectState {
    if (!object.defenseUsesThisRound) return object;
    const { defenseUsesThisRound: _defenseUsesThisRound, ...readyObject } = object;
    return readyObject;
}

function applyMovementTurnFacts<T extends MageWarsArenaObjectState | MageWarsPlayerState>(
    object: T,
    movementLimits: readonly number[],
    countsAsMovementAction: boolean,
): T {
    const movementLimit = movementLimits.length > 0
        ? Math.min(...movementLimits)
        : object.movementActionsLimitThisTurn;
    return {
        ...object,
        ...(countsAsMovementAction
            ? { movementActionsUsedThisTurn: (object.movementActionsUsedThisTurn ?? 0) + 1 }
            : {}),
        ...(movementLimit === undefined ? {} : {
            movementActionsLimitThisTurn: object.movementActionsLimitThisTurn === undefined
                ? movementLimit
                : Math.min(object.movementActionsLimitThisTurn, movementLimit),
        }),
    };
}

function clearPlayerDefenseUsesThisRound(player: MageWarsPlayerState): MageWarsPlayerState {
    if (!player.defenseUsesThisRound) return player;
    const { defenseUsesThisRound: _defenseUsesThisRound, ...readyPlayer } = player;
    return readyPlayer;
}

function healArenaObject(object: MageWarsArenaObjectState, amount: number): MageWarsArenaObjectState {
    const damage = Math.max(0, object.damage - amount);
    if (!object.rageMarkers || amount <= 0) return { ...object, damage };
    return { ...object, damage, rageMarkers: damage ? object.rageMarkers - 1 : 0 };
}

function markPhaseReady(core: MageWarsCore, playerId: string): MageWarsCore {
    const ready = core.phaseReadyPlayerIds ?? [];
    return ready.includes(playerId)
        ? core
        : { ...core, phaseReadyPlayerIds: [...ready, playerId] };
}

function collectAttachedArenaObjectIds(core: MageWarsCore, rootObjectId: string): Set<string> {
    const objectIds = new Set<string>([rootObjectId]);
    let changed = true;
    while (changed) {
        changed = false;
        for (const object of Object.values(core.objects)) {
            if (object.anchoredToObjectId && objectIds.has(object.anchoredToObjectId) && !objectIds.has(object.id)) {
                objectIds.add(object.id);
                changed = true;
            }
        }
    }
    return objectIds;
}

function removeArenaObjectPlacement(core: MageWarsCore, rootObjectId: string): MageWarsCore {
    const objectIds = collectAttachedArenaObjectIds(core, rootObjectId);
    return {
        ...core,
        arena: core.arena.map((zone) => ({
            ...zone,
            objectIds: zone.objectIds.filter((objectId) => !objectIds.has(objectId)),
            conjurationIds: zone.conjurationIds.filter((objectId) => !objectIds.has(objectId)),
        })),
    };
}

function recordDeathMarkAttackUse(
    core: MageWarsCore,
    sourceObjectIds: string[] | undefined,
    attackerObjectId: string,
    roundNumber: number | undefined,
): MageWarsCore {
    if (!sourceObjectIds?.length || roundNumber === undefined) return core;

    return sourceObjectIds.reduce((nextCore, sourceObjectId) => updateArenaObject(
        nextCore,
        sourceObjectId,
        (source) => {
            const attackerObjectIds = source.deathMarkRoundNumber === roundNumber
                ? (source.deathMarkAttackerObjectIdsThisRound ?? [])
                : [];
            if (attackerObjectIds.includes(attackerObjectId)) return source;
            return {
                ...source,
                deathMarkRoundNumber: roundNumber,
                deathMarkAttackerObjectIdsThisRound: [...attackerObjectIds, attackerObjectId],
            };
        },
    ), core);
}

function recordMentalCalmTrigger(
    core: MageWarsCore,
    sourceObjectIds: string[],
    attackerObjectId: string,
    roundNumber: number,
): MageWarsCore {
    return sourceObjectIds.reduce((nextCore, sourceObjectId) => updateArenaObject(
        nextCore,
        sourceObjectId,
        (source) => {
            const attackerObjectIds = source.mentalCalmRoundNumber === roundNumber
                ? (source.mentalCalmAttackerObjectIdsThisRound ?? [])
                : [];
            if (attackerObjectIds.includes(attackerObjectId)) return source;
            return {
                ...source,
                mentalCalmRoundNumber: roundNumber,
                mentalCalmAttackerObjectIdsThisRound: [...attackerObjectIds, attackerObjectId],
            };
        },
    ), core);
}

function recordMeleeAttackManaTaxTrigger(
    core: MageWarsCore,
    sourceObjectIds: string[],
    attackerObjectId: string,
    roundNumber: number,
): MageWarsCore {
    return sourceObjectIds.reduce((nextCore, sourceObjectId) => updateArenaObject(
        nextCore,
        sourceObjectId,
        (source) => {
            const attackerObjectIds = source.meleeAttackManaTaxRoundNumber === roundNumber
                ? (source.meleeAttackManaTaxAttackerObjectIdsThisRound ?? [])
                : [];
            if (attackerObjectIds.includes(attackerObjectId)) return source;
            return {
                ...source,
                meleeAttackManaTaxRoundNumber: roundNumber,
                meleeAttackManaTaxAttackerObjectIdsThisRound: [...attackerObjectIds, attackerObjectId],
            };
        },
    ), core);
}

function recordDamageBarrierTrigger(
    core: MageWarsCore,
    sourceObjectId: string,
    attackerId: string,
    roundNumber: number,
): MageWarsCore {
    return updateArenaObject(core, sourceObjectId, (source) => {
        const attackerIds = source.damageBarrierRoundNumber === roundNumber
            ? (source.damageBarrierAttackerIdsThisRound ?? [])
            : [];
        if (attackerIds.includes(attackerId)) return source;
        return {
            ...source,
            damageBarrierRoundNumber: roundNumber,
            damageBarrierAttackerIdsThisRound: [...attackerIds, attackerId],
        };
    });
}

function applyArenaObjectAttackActionCost(
    core: MageWarsCore,
    attackerObjectId: string,
    actionCost?: 'normal' | 'none',
): MageWarsCore {
    if (actionCost === 'none') return core;

    const attacker = core.objects[attackerObjectId];
    if (!attacker) return core;
    if (attacker.kind === 'equipment' && attacker.anchoredToPlayerId) {
        return updatePlayer(core, attacker.anchoredToPlayerId, (player) => ({
            ...clearPostMoveAttackTraits(player),
            actionReady: false,
            guarding: false,
        }));
    }

    return updateArenaObject(core, attackerObjectId, (object) => (
        clearPostMoveAttackTraits({
            ...object,
            actionReady: false,
            guarding: false,
        })
    ));
}

function clearRousedTurnFact(object: MageWarsArenaObjectState): MageWarsArenaObjectState {
    if (object.rousedBySpellTurnNumber === undefined) return object;
    const { rousedBySpellTurnNumber: _rousedBySpellTurnNumber, ...nextObject } = object;
    return nextObject;
}

function clearRousedTurnFacts(core: MageWarsCore): MageWarsCore {
    return Object.values(core.objects).reduce((nextCore, object) => (
        object.rousedBySpellTurnNumber === undefined
            ? nextCore
            : updateArenaObject(nextCore, object.id, clearRousedTurnFact)
    ), core);
}

function clearExpiredRoundScopedTemporaryTraits(
    core: MageWarsCore,
    roundNumber: number,
): MageWarsCore {
    return Object.values(core.objects).reduce((nextCore, object) => (
        hasExpiredRoundScopedTemporaryTraits(object, roundNumber)
            ? updateArenaObject(nextCore, object.id, (current) => clearTemporaryTraits(current, ['meleeDice']))
            : nextCore
    ), core);
}

function recordBoundSpellCast(core: MageWarsCore, sourceId?: string): MageWarsCore {
    if (!sourceId) return core;
    return updateArenaObject(core, sourceId, object => ({ ...object, boundSpellLastCastRound: core.turnNumber }));
}

function applyDivineReward(core: MageWarsCore, playerId: string, spellCardId: number): MageWarsCore {
    const player = core.players[playerId];
    if (player?.mageId !== MAGE_IDS.PRIESTESS_APPRENTICE || player.divineRewardRound === core.turnNumber) return core;
    const spell = getMageWarsSpellCardFromConfig(spellCardId);
    if (!spell?.schoolLine?.includes('圣光') || isMageWarsLimitedLifeArenaObject(core, player)) return core;
    return updatePlayer(core, playerId, mage => ({
        ...mage, life: mage.life + 1, divineRewardRound: core.turnNumber,
    }));
}

function spendNextMelee(mage: MageWarsPlayerState): MageWarsPlayerState {
    return clearTemporaryTraits(mage, ['pierce', 'unavoidable', 'vampiric']);
}

function defeatArenaObject(core: MageWarsCore, objectId: string): MageWarsCore {
    const wall = findWall(core,objectId);
    if (wall) {
        const walls = { ...core.walls };
        delete walls[wall.edgeId];
        return updatePlayer({ ...core, walls }, wall.ownerId, player => ({
            ...player, discardSpellCardIds: [wall.sourceSpellCardId, ...player.discardSpellCardIds],
        }));
    }
    if (!core.objects[objectId]) return core;
    const defeatedIds = collectAttachedArenaObjectIds(core, objectId);
    let next = removeArenaObject(core, objectId);
    for (const id of defeatedIds) {
        const defeated = core.objects[id];
        const ownerId = defeated.cardOwnerId ?? defeated.ownerId;
        const bound = defeated.boundSpellCardId;
        if (bound !== undefined) {
            next = updatePlayer(next, defeated.ownerId, player => ({
                ...player, discardSpellCardIds: [bound, ...player.discardSpellCardIds],
            }));
        }
        next = updatePlayer(next, ownerId, (player) => ({
            ...player,
            discardSpellCardIds: [defeated.sourceSpellCardId, ...player.discardSpellCardIds],
            ...(isMageWarsLivingArenaObject(defeated) ? {
                defeatedLivingCreatureCardIds: [...(player.defeatedLivingCreatureCardIds ?? []), defeated.sourceSpellCardId],
            } : {}),
        }));
        if (defeated.sourceSpellCardId === 1811) {
            next = updatePlayer(next, defeated.ownerId, (player) => ({ ...player, mana: player.mana + 2 }));
        }
    }
    return next;
}

// 规则书第 12 页。传送即使距离为零也会摧毁附属魔物，其余附属物随宿主移动。
function detachTeleportConjurations(core: MageWarsCore, host: { targetPlayerId?: string; targetObjectId?: string }): MageWarsCore {
    return Object.values(core.objects)
        .filter(object => object.kind === 'conjuration' && (
            (host.targetPlayerId && object.anchoredToPlayerId === host.targetPlayerId)
            || (host.targetObjectId && object.anchoredToObjectId === host.targetObjectId)
        ))
        .reduce((state, object) => defeatArenaObject(state, object.id), core);
}

export function reduceEvent(core: MageWarsCore, event: MageWarsEvent): MageWarsCore {
    switch (event.type) {
        case MAGE_WARS_EVENTS.TRAP_SELECTED: {
            const {selected,entry,ownerId,sources} = event.payload;
            const remaining = sources.filter(id=>id!==selected);
            const pending = (core.pendingTraps ?? []).filter(group=>!group.sources.includes(selected));
            if (remaining.length) pending.unshift({entry,ownerId,sources:remaining});
            return { ...core, pendingTraps: pending.length ? pending : undefined };
        }
        case MAGE_WARS_EVENTS.UPKEEP_REMAINING:
            return { ...core, pendingUpkeep: event.payload.keys.length ? event.payload.keys : undefined };
        case MAGE_WARS_EVENTS.SWEEP_RETARGETED: {
            const action = core.activeCreatureAction;
            if (!action?.sweep) return core;
            const { firstTargetId } = event.payload;
            const sweep = firstTargetId ? { ...action.sweep, firstTargetId } : undefined;
            return { ...core, activeCreatureAction: { ...action, sweep } };
        }
        case MAGE_WARS_EVENTS.STRIKE_PROGRESS:
            return core.activeCreatureAction
                ? { ...core, activeCreatureAction: { ...core.activeCreatureAction, strike: event.payload.strike } } : core;
        case MAGE_WARS_EVENTS.SWEEP_AVAILABLE:
            return core.activeCreatureAction ? {...core,activeCreatureAction:{...core.activeCreatureAction,sweep:undefined}} : core;
        case MAGE_WARS_EVENTS.SHIELD_SPENT:
            return updatePlayer(core, event.payload.playerId, mage => ({...mage, shieldRound:undefined}));
        case MAGE_WARS_EVENTS.TAUNTED:
            return core.players[event.payload.targetId]
                ? updatePlayer(core, event.payload.targetId, p => ({ ...p, tauntedBy: event.payload.sourceId }))
                : updateArenaObject(core, event.payload.targetId, o => ({ ...o, tauntedBy: event.payload.sourceId }));
        case MAGE_WARS_EVENTS.CREATURE_ACTION_STARTED: {
            const id = event.payload.objectId;
            if (id) {
                for (const p of Object.values(core.players)) {
                    if (p.tauntedBy === id) core = updatePlayer(core,p.id,m => ({...m,tauntedBy:undefined}));
                }
                for (const o of Object.values(core.objects)) {
                    if (o.tauntedBy === id) core = updateArenaObject(core,o.id,t => ({...t,tauntedBy:undefined}));
                }
            }
            const activated = event.payload.objectId
                ? updateArenaObject(core, event.payload.objectId, (object) => ({ ...clearTemporaryTraits(object, ['knockedDown']), guarding: false }))
                : updatePlayer(core, event.payload.playerId, (player) => ({ ...clearTemporaryTraits(player, ['knockedDown']), guarding: false }));
            return { ...activated, activeCreatureAction: event.payload };
        }
        case MAGE_WARS_EVENTS.CREATURE_ACTION_ENDED:
            return event.payload.objectId
                ? updateArenaObject(core, event.payload.objectId, (object) => ({
                    ...clearPostMoveAttackTraits(clearTemporaryTraits(object, ['flyingThisAction'])), actionReady: false, tauntedBy: undefined,
                }))
                : updatePlayer(core, event.payload.playerId, (player) => ({ ...clearPostMoveAttackTraits(player), actionReady: false, tauntedBy: undefined }));
        case MAGE_WARS_EVENTS.CREATURE_NO_ACTION:
            return event.payload.objectId
                ? updateArenaObject(core, event.payload.objectId, (object) => ({
                    ...object, actionReady: false, guarding: false,
                }))
                : updatePlayer(core, event.payload.playerId, (player) => ({
                    ...clearPostMoveAttackTraits(player), actionReady: false, guarding: false,
                }));
        case MAGE_WARS_EVENTS.SPELLS_PLANNED:
            return markPhaseReady(updatePlayer(core, event.payload.playerId, (player) => ({
                ...player,
                preparedSpellCardIds: [...event.payload.spellCardIds],
                preparedSpellSlots: event.payload.spellCardIds.length,
            })), event.payload.playerId);

        case MAGE_WARS_EVENTS.OBJECT_SPELL_PLANNED:
            return updateArenaObject(core, event.payload.objectId, (object) => ({
                ...object,
                preparedSpellCardId: event.payload.spellCardId,
                preparedSpellCount: 1,
            }));

        case MAGE_WARS_EVENTS.OBJECT_MANA_CHANNELED:
            return updateArenaObject(core, event.payload.objectId, (object) => ({
                ...object,
                mana: (object.mana ?? 0) + event.payload.amount,
            }));

        case MAGE_WARS_EVENTS.OBJECT_SPELL_RETURNED:
            return updateArenaObject(core, event.payload.objectId, (object) => (
                object.preparedSpellCardId !== event.payload.spellCardId
                    ? object
                    : {
                        ...object,
                        preparedSpellCardId: undefined,
                        preparedSpellCount: undefined,
                    }
            ));

        case MAGE_WARS_EVENTS.MANA_CHANNELED:
            return updatePlayer(core, event.payload.playerId, (player) => ({
                ...player,
                mana: player.mana + event.payload.amount,
            }));

        case MAGE_WARS_EVENTS.MANA_SPENT:
            return updatePlayer(core, event.payload.playerId, (player) => ({
                ...player,
                mana: Math.max(0, player.mana - event.payload.amount),
            }));

        case MAGE_WARS_EVENTS.MANA_DRAINED:
            return updatePlayer(core, event.payload.playerId, (player) => ({
                ...player,
                mana: Math.max(0, player.mana - event.payload.amount),
            }));

        case MAGE_WARS_EVENTS.MANA_TRANSFERRED: {
            const afterDrain = updatePlayer(core, event.payload.fromPlayerId, (player) => ({
                ...player,
                mana: Math.max(0, player.mana - event.payload.amount),
            }));
            return updatePlayer(afterDrain, event.payload.toPlayerId, (player) => ({
                ...player,
                mana: player.mana + event.payload.amount,
            }));
        }

        case MAGE_WARS_EVENTS.MAGE_GIFT_AVAILABLE:
            if (event.payload.kind === 'heal') {
                return updateArenaObject(core, event.payload.objectId, o => ({ ...o, reaperStrikeRound: core.turnNumber }));
            }
            return core;
        case MAGE_WARS_EVENTS.MAGE_GIFT_CHOSEN:
            return applyMageGift(core, event.payload);
        case MAGE_WARS_EVENTS.ATTACK_MARKER_GAINED:
            return updateArenaObject(core, event.payload.objectId, object => {
                if (event.payload.marker === 'rage') {
                    return { ...object, rageMarkers: Math.min(3, (object.rageMarkers ?? 0) + 1) };
                }
                if (object.wrathRoundNumber === event.payload.roundNumber) return object;
                return { ...object, wrathRoundNumber: event.payload.roundNumber,
                    wrathMarkers: Math.min(4, (object.wrathMarkers ?? 0) + 1) };
            });

        case MAGE_WARS_EVENTS.AREA_CONJURATION_MANA_GAINED:
            return updateArenaObject(core, event.payload.objectId, (object) => {
                if (object.kind !== 'conjuration' || object.sourceSpellCardId !== 2209) return object;
                const targetObjectIds = object.pentagramRoundNumber === event.payload.roundNumber
                    ? (object.pentagramTargetObjectIdsThisRound ?? [])
                    : [];
                if (targetObjectIds.length >= 2 || targetObjectIds.includes(event.payload.targetObjectId)) {
                    return object;
                }
                return {
                    ...object,
                    mana: (object.mana ?? 0) + event.payload.amount,
                    pentagramRoundNumber: event.payload.roundNumber,
                    pentagramTargetObjectIdsThisRound: [
                        ...targetObjectIds,
                        event.payload.targetObjectId,
                    ],
                };
            });

        case MAGE_WARS_EVENTS.SPELL_CAST_STARTED:
            if (event.payload.spellCardId === ARCANE_ZAP) {
                core = updatePlayer(core,event.payload.playerId,p => ({...p,zapRound:core.turnNumber}));
            }
            if (event.payload.caster.kind === 'mage' && event.payload.castMode === 'action') {
                core = updatePlayer(core, event.payload.playerId, clearPostMoveAttackTraits);
            }
            if (event.payload.usedQuickSummon || (event.payload.caster.kind === 'mage'
                && event.payload.castMode === 'quickcast'
                && getMageWarsSpellCardFromConfig(event.payload.spellCardId)?.spellType === '生物')) {
                core = updatePlayer(core, event.payload.playerId, mage => ({ ...mage, quickSummonRound: core.turnNumber }));
            }
            if (event.payload.caster.kind === 'arena-object') {
                const objectManaCost = event.payload.objectManaCost ?? 0;
                const playerManaCost = event.payload.playerManaCost ?? Math.max(0, event.payload.manaCost - objectManaCost);
                const paidObject = updateArenaObject(core, event.payload.caster.objectId, (object) => ({
                    ...object,
                    mana: Math.max(0, (object.mana ?? 0) - objectManaCost),
                    preparedSpellCardId: undefined,
                    preparedSpellCount: undefined,
                    actionReady: event.payload.castMode === 'action' ? false : object.actionReady,
                    guarding: event.payload.castMode === 'action' ? false : object.guarding,
                }));
                return updatePlayer(paidObject, event.payload.playerId, (player) => ({
                    ...player,
                    mana: Math.max(0, player.mana - playerManaCost),
                }));
            }
            return updatePlayer(recordBoundSpellCast(core, event.payload.boundSourceObjectId), event.payload.playerId, (player) => {
                const preparedSpellCardIds = event.payload.boundSourceObjectId
                    ? player.preparedSpellCardIds
                    : removePreparedSpell(player.preparedSpellCardIds, event.payload.spellCardId);
                return {
                    ...player,
                    mana: Math.max(0, player.mana - (event.payload.playerManaCost ?? event.payload.manaCost)),
                    preparedSpellCardIds,
                    preparedSpellSlots: preparedSpellCardIds.length,
                    quickcastReady: event.payload.castMode === 'quickcast' ? false : player.quickcastReady,
                    actionReady: event.payload.castMode === 'action' ? false : player.actionReady,
                    guarding: event.payload.castMode === 'action' ? false : player.guarding,
                };
            });

        case MAGE_WARS_EVENTS.SPELL_CAST_RESOLVED: {
            if (event.payload.caster.kind === 'mage' && event.payload.castMode === 'action') {
                core = updatePlayer(core, event.payload.playerId, clearPostMoveAttackTraits);
            }
            const spellType = getMageWarsSpellCardFromConfig(event.payload.spellCardId)?.spellType;
            const innate = event.payload.spellCardId === ARCANE_ZAP;
            if (innate) core = updatePlayer(core,event.payload.playerId,p => ({...p,zapRound:core.turnNumber}));
            const discardAfterCast = !innate && (spellType === '攻击' || spellType === '咒语');
            if (event.payload.caster.kind === 'mage') {
                if (spellType === '咒语') core = applyDivineReward(core, event.payload.caster.playerId, event.payload.spellCardId);
                if (!event.payload.paymentAlreadyApplied && (event.payload.usedQuickSummon
                    || (event.payload.castMode === 'quickcast' && spellType === '生物'))) {
                    core = updatePlayer(core, event.payload.playerId, mage => ({ ...mage, quickSummonRound: core.turnNumber }));
                }
            }
            if (event.payload.paymentAlreadyApplied === true) {
                if (!discardAfterCast || event.payload.boundSourceObjectId) return core;
                return updatePlayer(core, event.payload.cardOwnerId ?? event.payload.playerId, (player) => ({
                    ...player,
                    discardSpellCardIds: [event.payload.spellCardId, ...player.discardSpellCardIds],
                }));
            }
            if (event.payload.boundSourceObjectId) {
                return updatePlayer(recordBoundSpellCast(core, event.payload.boundSourceObjectId), event.payload.playerId, (player) => ({
                    ...player,
                    mana: Math.max(0, player.mana - (event.payload.playerManaCost ?? event.payload.manaCost)),
                    quickcastReady: event.payload.castMode === 'quickcast' ? false : player.quickcastReady,
                    actionReady: event.payload.castMode === 'action' ? false : player.actionReady,
                    guarding: event.payload.castMode === 'action' ? false : player.guarding,
                }));
            }
            if (event.payload.caster.kind === 'arena-object') {
                const objectManaCost = event.payload.objectManaCost ?? 0;
                const playerManaCost = event.payload.playerManaCost ?? Math.max(0, event.payload.manaCost - objectManaCost);
                const paidObject = updateArenaObject(core, event.payload.caster.objectId, (object) => ({
                    ...object,
                    mana: Math.max(0, (object.mana ?? 0) - objectManaCost),
                    preparedSpellCardId: undefined,
                    preparedSpellCount: undefined,
                    actionReady: event.payload.castMode === 'action' ? false : object.actionReady,
                    guarding: event.payload.castMode === 'action' ? false : object.guarding,
                }));
                return updatePlayer(paidObject, event.payload.playerId, (player) => ({
                    ...player,
                    mana: Math.max(0, player.mana - playerManaCost),
                    ...(discardAfterCast ? { discardSpellCardIds: [event.payload.spellCardId, ...player.discardSpellCardIds] } : {}),
                }));
            }
            return updatePlayer(core, event.payload.playerId, (player) => {
                const preparedSpellCardIds = removePreparedSpell(
                    player.preparedSpellCardIds,
                    event.payload.spellCardId,
                );
                return {
                    ...player,
                    mana: Math.max(0, player.mana - (event.payload.playerManaCost ?? event.payload.manaCost)),
                    preparedSpellCardIds,
                    preparedSpellSlots: preparedSpellCardIds.length,
                    ...(discardAfterCast ? { discardSpellCardIds: [event.payload.spellCardId, ...player.discardSpellCardIds] } : {}),
                    quickcastReady: event.payload.castMode === 'quickcast' ? false : player.quickcastReady,
                    actionReady: event.payload.castMode === 'action' ? false : player.actionReady,
                    guarding: event.payload.castMode === 'action' ? false : player.guarding,
                };
            });
        }

        case MAGE_WARS_EVENTS.SPELL_COST_REDUCTION_USED:
            return updateArenaObject(core, event.payload.sourceObjectId, (object) => (
                recordObjectAbilityUseInRound(object, event.payload.sourceAbilityId, event.payload.roundNumber)
            ));

        case MAGE_WARS_EVENTS.SPELL_DISCARDED:
            if (event.payload.spellCardId === ARCANE_ZAP || event.payload.reason === 'enchantment-destroyed') return core;
            return updatePlayer(core, event.payload.playerId, (player) => ({
                ...player,
                discardSpellCardIds: [event.payload.spellCardId, ...player.discardSpellCardIds],
            }));

        case MAGE_WARS_EVENTS.DEFEATED_CREATURE_CARD_CONSUMED:
            return updatePlayer(core, event.payload.playerId, (player) => ({
                ...player,
                defeatedLivingCreatureCardIds: removeOneCard(
                    player.defeatedLivingCreatureCardIds ?? [],
                    event.payload.spellCardId,
                ),
                discardSpellCardIds: removeOneCard(
                    player.discardSpellCardIds ?? [],
                    event.payload.spellCardId,
                ),
            }));

        case MAGE_WARS_EVENTS.SPELL_COUNTERED:
            if (!isMageWarsQuickSpellCounterResponseCardId(event.payload.responseCardId)) return core;
            if (event.payload.caster?.kind === 'arena-object') {
                const object = core.objects[event.payload.caster.objectId];
                if (!object) return core;
                const objectManaCost = event.payload.objectManaCost ?? 0;
                const playerManaCost = event.payload.playerManaCost ?? Math.max(0, event.payload.manaCost - objectManaCost);
                const restoredObject = updateArenaObject(core, object.id, (current) => ({
                    ...current,
                    mana: (current.mana ?? 0) + objectManaCost,
                }));
                return updatePlayer(restoredObject, event.payload.spellOwnerId, (player) => ({
                    ...player,
                    mana: player.mana + playerManaCost,
                }));
            }
            // 厄运退回法术书，不能在本轮再次作为已准备法术使用。绑定牌留在原装备。
            return updatePlayer(core, event.payload.spellOwnerId, (player) => ({
                ...player,
                mana: player.mana + event.payload.manaCost,
            }));

        case MAGE_WARS_EVENTS.MAGE_ABILITY_RESOLVED:
            return updatePlayer(core, event.payload.playerId, (player) => ({
                ...(event.payload.actionTrack === 'action' ? clearPostMoveAttackTraits(player) : player),
                mana: Math.max(0, player.mana - event.payload.manaCost),
                quickcastReady: event.payload.actionTrack === 'quickcast' ? false : player.quickcastReady,
                actionReady: event.payload.actionTrack === 'action' ? false : player.actionReady,
                guarding: event.payload.actionTrack === 'action' ? false : player.guarding,
            }));

        case MAGE_WARS_EVENTS.ARENA_OBJECT_ABILITY_RESOLVED: {
            const paid = updatePlayer(core, event.payload.ownerId, (player) => ({
                ...player,
                mana: Math.max(0, player.mana - event.payload.manaCost),
            }));
            const resolved = updateArenaObject(paid, event.payload.objectId, (object) => (
                applyObjectAbilityTemporaryGrants({
                    ...recordObjectAbilityUseInRound(
                        object,
                        event.payload.abilityId,
                        event.payload.roundNumber,
                    ),
                    mana: event.payload.manaGain === undefined
                        ? object.mana
                        : (object.mana ?? 0) + event.payload.manaGain,
                    actionReady: event.payload.actionCost === 'normal' ? false : object.actionReady,
                    ...(event.payload.boundSpellCardId === undefined ? {} : {
                        boundSpellCardId: event.payload.boundSpellCardId,
                        boundSpellLastCastRound: undefined,
                    }),
                }, event.payload.grants)
            ));
            if (event.payload.abilityId === MAGE_WARS_OBJECT_ABILITY_IDS.RAVEN_EYE && event.payload.targetObjectId) {
                return updateArenaObject(resolved, event.payload.targetObjectId, target => ({
                    ...target, inspectedBy: event.payload.ownerId,
                }));
            }
            const marked = event.payload.abilityId === MAGE_WARS_OBJECT_ABILITY_IDS.GUARDIAN_CROWN && event.payload.targetObjectId
                ? updateArenaObject(resolved, event.payload.targetObjectId, target => ({
                    ...target, armorMarkers: (target.armorMarkers ?? 0) + 1,
                })) : resolved;
            const targetSpent = event.payload.targetActionCost === 'normal' && event.payload.targetObjectId
                ? updateArenaObject(resolved, event.payload.targetObjectId, (object) => ({
                    ...object,
                    actionReady: false,
                    guarding: false,
                }))
                : marked;
            if (!event.payload.actionTrack) return targetSpent;
            return updatePlayer(targetSpent, event.payload.ownerId, (player) => ({
                ...(event.payload.actionTrack === 'action' ? clearPostMoveAttackTraits(player) : player),
                quickcastReady: event.payload.actionTrack === 'quickcast' ? false : player.quickcastReady,
                actionReady: event.payload.actionTrack === 'action' ? false : player.actionReady,
                guarding: event.payload.actionTrack === 'action' ? false : player.guarding,
            }));
        }

        case MAGE_WARS_EVENTS.ARENA_OBJECT_TEMPORARY_TRAITS_GAINED: {
            const gain = event.payload;
            const grant = <T extends MageWarsArenaObjectState | MageWarsPlayerState>(host: T): T =>
                applyTemporaryTraitGain(gain.knockedDown ? { ...host, guarding: false } : host, gain);
            return gain.objectId !== undefined ? updateArenaObject(core, gain.objectId, grant)
                : updatePlayer(core, gain.targetPlayerId, grant);
        }

        case MAGE_WARS_EVENTS.BATTLE_FURY_PENDING:
            return core.activeCreatureAction
                ? { ...core, activeCreatureAction: { ...core.activeCreatureAction, pendingFury: event.payload } }
                : core;
        case MAGE_WARS_EVENTS.BATTLE_FURY_AVAILABLE:
        case MAGE_WARS_EVENTS.BATTLE_FURY_CONSUMED: {
            const { attackerObjectId, ownerId } = event.payload;
            const consumed = event.type === MAGE_WARS_EVENTS.BATTLE_FURY_CONSUMED;
            const update = <T extends MageWarsArenaObjectState | MageWarsPlayerState>(host: T): T =>
                host.temporaryTraits?.battleFuryRoundNumber !== core.turnNumber ? host : ({
                    ...host,
                    temporaryTraits: { ...host.temporaryTraits, battleFuryExtraAttackAvailable: !consumed, battleFuryConsumed: consumed },
                });
            const next = !consumed && core.activeCreatureAction
                ? { ...core, activeCreatureAction: { ...core.activeCreatureAction, pendingFury: undefined } } : core;
            return attackerObjectId ? updateArenaObject(next, attackerObjectId, update) : updatePlayer(next, ownerId, update);
        }

        case MAGE_WARS_EVENTS.ARENA_OBJECT_SUMMONED:
            {
                const nextSequence = core.nextObjectSequence
                    ?? Math.max(
                        0,
                        ...Object.values(core.objects).map((object) => object.createdAtSequence ?? 0),
                    ) + 1;
                const object = {
                    ...event.payload.object,
                    createdAtSequence: event.payload.object.createdAtSequence ?? nextSequence,
                    createdAtTimestamp: event.payload.object.createdAtTimestamp ?? event.timestamp,
                };
                return {
                    ...addArenaObject((event.payload.returnedEquipmentIds ?? []).reduce(removeArenaObject, core), object),
                    nextObjectSequence: Math.max(nextSequence + 1, core.nextObjectSequence ?? 0),
                };
            }

        case MAGE_WARS_EVENTS.ARENA_OBJECT_BANISHED: {
            const target = core.objects[event.payload.objectId];
            if (!target || target.kind !== 'creature') return core;
            const detached = removeArenaObjectPlacement(core, target.id);
            return updateArenaObject(detached, target.id, (object) => ({
                ...object,
                banished: {
                    remainingTokens: event.payload.remainingTokens,
                    returnToZoneId: event.payload.returnToZoneId,
                    sourceSpellCardId: event.payload.spellCardId,
                },
            }));
        }

        case MAGE_WARS_EVENTS.ARENA_OBJECT_BANISH_TICKED: {
            const target = core.objects[event.payload.objectId];
            if (!target?.banished) return core;
            if (target.banished.remainingTokens > 1) {
                return updateArenaObject(core, target.id, (object) => ({
                    ...object,
                    banished: {
                        ...object.banished!,
                        remainingTokens: object.banished!.remainingTokens - 1,
                    },
                }));
            }
            const restored = moveArenaObject(
                core,
                target.id,
                target.banished.returnToZoneId,
                target.banished.returnToZoneId,
            );
            return updateArenaObject(restored, target.id, (object) => {
                const { banished: _banished, ...restoredObject } = object;
                return restoredObject;
            });
        }

        case MAGE_WARS_EVENTS.WALL_SUMMONED:
            return {
                ...core,
                walls: {
                    ...(core.walls ?? {}),
                    [event.payload.wall.edgeId]: event.payload.wall,
                },
            };

        case MAGE_WARS_EVENTS.WALL_PASSAGE_DAMAGE_TRIGGERED:
            return core;

        case MAGE_WARS_EVENTS.ENCHANTMENT_REVEALED: {
            const object = core.objects[event.payload.objectId];
            if (!object || object.revealed) return core;
            const sequence = core.nextObjectSequence
                ?? Math.max(0, ...Object.values(core.objects).map(source => source.createdAtSequence ?? 0)) + 1;
            const revealed = {
                ...updateArenaObject(core, object.id, source => ({
                    ...source,
                    revealed: true,
                    createdAtSequence: sequence,
                    createdAtTimestamp: event.timestamp,
                })),
                nextObjectSequence: sequence + 1,
            };
            return applyDivineReward(revealed, object.ownerId, object.sourceSpellCardId);
        }

        case MAGE_WARS_EVENTS.ARENA_OBJECT_ROUSED:
            return updateArenaObject(core, event.payload.objectId, (object) => ({
                ...object,
                actionReady: true,
                rousedBySpellTurnNumber: event.payload.turnNumber,
            }));

        case MAGE_WARS_EVENTS.ARENA_OBJECT_RESTRAINED:
            if (core.players[event.payload.objectId]) return updatePlayer(core,event.payload.objectId, player => ({
                ...player, restrainedByObjectId: event.payload.restrainedByObjectId,
            }));
            return updateArenaObject(core, event.payload.objectId, (object) => ({
                ...object,
                restrainedByObjectId: event.payload.restrainedByObjectId,
            }));

        case MAGE_WARS_EVENTS.MOVE_COMPLETED:
            return core.activeCreatureAction ? { ...core, activeCreatureAction: { ...core.activeCreatureAction, moving: undefined } } : core;
        case MAGE_WARS_EVENTS.MAGE_MOVED: {
            if (core.activeCreatureAction) core = { ...core, activeCreatureAction: { ...core.activeCreatureAction, moving: true } };
            const moved = moveArenaOccupant(
                core,
                event.payload.playerId,
                event.payload.fromZoneId,
                event.payload.toZoneId,
            );
            const movedPlayer = updatePlayer(moved, event.payload.playerId, (player) => {
                const { fromZoneId, toZoneId, actionCost } = event.payload;
                const hindered = isMageWarsArenaObjectHinderedInZone(core, player, fromZoneId)
                    || isMageWarsArenaObjectHinderedInZone(core, player, toZoneId);
                const slow = isMageWarsSlowArenaObject(core, player) && !hasTemporarySwift(player) && !isMageWarsSwiftArenaObject(player, core);
                const movedMage = applyMovementTemporaryTraits({
                    ...player, mageZoneId: toZoneId, guarding: false, actionReady: false,
                    ...(hindered ? { temporaryTraits: { ...player.temporaryTraits, hinderedThisAction: true } } : {}),
                }, { actionCost: 'normal', isTeleportMove: false });
                const canContinue = actionCost !== 'standard' && !slow &&
                    (!hasTemporaryQuickActionAfterMove(player) || player.temporaryTraits?.freeMoveUsedThisAction);
                const result = canContinue ? {
                    ...movedMage,
                    temporaryTraits: { ...movedMage.temporaryTraits, freeMoveUsedThisAction: actionCost === 'none' },
                } : clearPostMoveAttackTraits(movedMage);
                const limits = [fromZoneId, toZoneId].map(zone => resolveMageWarsZoneMaxMovementActionsPerTurn(core, zone))
                    .filter((value): value is number => value !== undefined);
                return applyMovementTurnFacts(result, limits, true);
            });
            return Object.values(movedPlayer.objects)
                .filter((object) => object.anchoredToPlayerId === event.payload.playerId)
                .reduce((nextCore, object) => (
                    object.zoneId === event.payload.toZoneId
                        ? nextCore
                        : moveArenaObject(nextCore, object.id, object.zoneId, event.payload.toZoneId)
                ), movedPlayer);
        }

        case MAGE_WARS_EVENTS.ARENA_OBJECT_MOVED: {
            if (core.activeCreatureAction) core = { ...core, activeCreatureAction: { ...core.activeCreatureAction, moving: true } };
            const movingObject = core.objects[event.payload.objectId];
            const isTeleportMove = event.payload.movementMode === 'teleport';
            if (isTeleportMove) core = detachTeleportConjurations(core, { targetObjectId: event.payload.objectId });
            const isHindered = movingObject && !isTeleportMove && (
                isMageWarsArenaObjectHinderedInZone(core, movingObject, event.payload.fromZoneId)
                || isMageWarsArenaObjectHinderedInZone(core, movingObject, event.payload.toZoneId)
            );
            const movementLimits = movingObject && isMageWarsLivingArenaObject(movingObject)
                ? [
                    resolveMageWarsZoneMaxMovementActionsPerTurn(core, event.payload.fromZoneId),
                    resolveMageWarsZoneMaxMovementActionsPerTurn(core, event.payload.toZoneId),
                ].filter((value): value is number => value !== undefined)
                : [];
            const moved = moveArenaObject(
                core,
                event.payload.objectId,
                event.payload.fromZoneId,
                event.payload.toZoneId,
            );
            return updateArenaObject(moved, event.payload.objectId, (object) => {
                const usedQuickMove = !object.actionReady && hasTemporaryQuickActionAfterMove(object);
                const slow = isMageWarsSlowArenaObject(core, object)
                    && !hasTemporarySwift(object)
                    && !isMageWarsSwiftArenaObject(object, core);
                const movementTraitsApplied = applyMovementTemporaryTraits({
                    ...object,
                    actionReady: event.payload.actionCost === 'none' ? object.actionReady : false,
                    guarding: false,
                    ...(isHindered ? {
                        temporaryTraits: { ...object.temporaryTraits, hinderedThisAction: true },
                    } : {}),
                }, {
                    actionCost: event.payload.actionCost,
                    isTeleportMove,
                });
                const resultingTraits = usedQuickMove || slow || event.payload.actionCost === 'standard'
                    ? clearPostMoveAttackTraits(movementTraitsApplied)
                    : movementTraitsApplied;
                return applyMovementTurnFacts(resultingTraits, movementLimits, !isTeleportMove);
            });
        }

        case MAGE_WARS_EVENTS.ARENA_OBJECT_TEMPORARY_TRAITS_CLEARED:
            return updateArenaObject(core, event.payload.objectId, (object) => (
                clearTemporaryTraits(object, event.payload.traitIds)
            ));

        case MAGE_WARS_EVENTS.SPELL_PUSH_RESOLVED: {
            if (event.payload.targetPlayerId) {
                const moved = moveArenaOccupant(
                    core,
                    event.payload.targetPlayerId,
                    event.payload.fromZoneId,
                    event.payload.toZoneId,
                );
                const movedPlayer = updatePlayer(moved, event.payload.targetPlayerId, (player) => ({
                    ...player,
                    mageZoneId: event.payload.toZoneId,
                }));
                return Object.values(movedPlayer.objects)
                    .filter((object) => object.anchoredToPlayerId === event.payload.targetPlayerId)
                    .reduce((nextCore, object) => (
                        object.zoneId === event.payload.toZoneId
                            ? nextCore
                            : moveArenaObject(nextCore, object.id, object.zoneId, event.payload.toZoneId)
                    ), movedPlayer);
            }
            if (event.payload.targetObjectId) {
                return moveArenaObject(
                    core,
                    event.payload.targetObjectId,
                    event.payload.fromZoneId,
                    event.payload.toZoneId,
                );
            }
            return core;
        }

        case MAGE_WARS_EVENTS.SPELL_TELEPORT_RESOLVED: {
            core = detachTeleportConjurations(core, event.payload);
            if (event.payload.targetPlayerId) {
                const playerId = event.payload.targetPlayerId;
                const moved = moveArenaOccupant(core, playerId, event.payload.fromZoneId, event.payload.toZoneId);
                const movedPlayer = updatePlayer(moved, playerId, (player) => ({ ...player, mageZoneId: event.payload.toZoneId }));
                return Object.values(movedPlayer.objects)
                    .filter((object) => object.anchoredToPlayerId === playerId && object.zoneId !== event.payload.toZoneId)
                    .reduce((nextCore, object) => moveArenaObject(nextCore, object.id, object.zoneId, event.payload.toZoneId), movedPlayer);
            }
            if (!event.payload.targetObjectId) return core;
            const target = core.objects[event.payload.targetObjectId];
            const movementLimits = target && isMageWarsLivingArenaObject(target)
                ? [
                    resolveMageWarsZoneMaxMovementActionsPerTurn(core, event.payload.fromZoneId),
                    resolveMageWarsZoneMaxMovementActionsPerTurn(core, event.payload.toZoneId),
                ].filter((value): value is number => value !== undefined)
                : [];
            const moved = moveArenaObject(
                core,
                event.payload.targetObjectId,
                event.payload.fromZoneId,
                event.payload.toZoneId,
            );
            return updateArenaObject(moved, event.payload.targetObjectId, (object) => (
                applyMovementTurnFacts(object, movementLimits, false)
            ));
        }

        case MAGE_WARS_EVENTS.ENCHANTMENT_STOLEN: {
            const moved = event.payload.fromZoneId === event.payload.toZoneId
                ? core
                : moveArenaObject(
                    core,
                    event.payload.objectId,
                    event.payload.fromZoneId,
                    event.payload.toZoneId,
                );
            const nextSequence = moved.nextObjectSequence
                ?? Math.max(
                    0,
                    ...Object.values(moved.objects).map((object) => object.createdAtSequence ?? 0),
                ) + 1;
            return {
                ...updateArenaObject(moved, event.payload.objectId, (object) => ({
                    ...object,
                    ownerId: event.payload.ownerId,
                    ...(object.ownerId === event.payload.ownerId ? {} : { cardOwnerId: object.cardOwnerId ?? object.ownerId }),
                    zoneId: event.payload.toZoneId,
                    anchoredToPlayerId: event.payload.targetPlayerId,
                    anchoredToObjectId: event.payload.targetObjectId,
                    anchoredToZoneId: event.payload.targetZoneId,
                    createdAtSequence: nextSequence,
                    createdAtTimestamp: event.timestamp,
                })),
                nextObjectSequence: Math.max(nextSequence + 1, moved.nextObjectSequence ?? 0),
            };
        }

        case MAGE_WARS_EVENTS.ENCHANTMENT_REATTACHED: {
            const moved = event.payload.fromZoneId === event.payload.toZoneId
                ? core
                : moveArenaObject(
                    core,
                    event.payload.objectId,
                    event.payload.fromZoneId,
                    event.payload.toZoneId,
                );
            const nextSequence = moved.nextObjectSequence
                ?? Math.max(
                    0,
                    ...Object.values(moved.objects).map((object) => object.createdAtSequence ?? 0),
                ) + 1;
            return {
                ...updateArenaObject(moved, event.payload.objectId, (object) => ({
                    ...object,
                    ownerId: event.payload.ownerId,
                    zoneId: event.payload.toZoneId,
                    anchoredToPlayerId: event.payload.targetPlayerId,
                    anchoredToObjectId: event.payload.targetObjectId,
                    anchoredToZoneId: event.payload.targetZoneId,
                    createdAtSequence: nextSequence,
                    createdAtTimestamp: event.timestamp,
                })),
                nextObjectSequence: Math.max(nextSequence + 1, moved.nextObjectSequence ?? 0),
            };
        }

        case MAGE_WARS_EVENTS.GUARD_GAINED:
            if (event.payload.targetObjectId) {
                return updateArenaObject(core, event.payload.targetObjectId, (object) => clearPostMoveAttackTraits({
                    ...object,
                    actionReady: false,
                    guarding: true,
                }));
            }
            return updatePlayer(core, event.payload.playerId, (player) => ({
                ...clearPostMoveAttackTraits(player),
                actionReady: false,
                guarding: true,
            }));

        case MAGE_WARS_EVENTS.GUARD_REMOVED:
            if (event.payload.targetPlayerId !== undefined) {
                return updatePlayer(core, event.payload.targetPlayerId, player => ({ ...player, guarding: false }));
            }
            return updateArenaObject(core, event.payload.targetObjectId, (object) => (
                object.guarding
                    ? { ...object, guarding: false }
                    : object
            ));

        case MAGE_WARS_EVENTS.FEAR_HELMET_TRIGGERED:
            return updateArenaObject(core, event.payload.helmetObjectId, (object) => {
                const attackerRefId = event.payload.attackerObjectId ?? event.payload.attackerId;
                if (!attackerRefId) {
                    throw new Error('Mage Wars fear helmet trigger requires an attacker reference');
                }
                const attackerObjectIds = object.fearHelmetRoundNumber === event.payload.roundNumber
                    ? (object.fearHelmetAttackerObjectIdsThisRound ?? [])
                    : [];
                if (attackerObjectIds.includes(attackerRefId)) return object;
                return {
                    ...object,
                    fearHelmetRoundNumber: event.payload.roundNumber,
                    fearHelmetAttackerObjectIdsThisRound: [
                        ...attackerObjectIds,
                        attackerRefId,
                    ],
                };
            });

        case MAGE_WARS_EVENTS.DEFENSE_AVAILABLE:
            if (event.payload.attackerObjectId) {
                return applyArenaObjectAttackActionCost(
                    core,
                    event.payload.attackerObjectId,
                    event.payload.actionCost,
                );
            }
            if (event.payload.attackerId && event.payload.actionCost !== 'none') {
                return updatePlayer(core, event.payload.attackerId, (player) => ({
                    ...player,
                    actionReady: false,
                    guarding: false,
                }));
            }
            return core;

        case MAGE_WARS_EVENTS.ARENA_OBJECT_DEFENSE_ROLLED:
            return updateArenaObject(core, event.payload.defenderObjectId, (object) => ({
                ...object,
                defenseUsesThisRound: {
                    ...object.defenseUsesThisRound,
                    [event.payload.defenseProfileId]: (object.defenseUsesThisRound?.[event.payload.defenseProfileId] ?? 0) + 1,
                },
            }));

        case MAGE_WARS_EVENTS.MAGE_DEFENSE_ROLLED:
            return updatePlayer(core, event.payload.defenderId, (player) => ({
                ...player,
                defenseUsesThisRound: {
                    ...player.defenseUsesThisRound,
                    [event.payload.defenseProfileId]: (player.defenseUsesThisRound?.[event.payload.defenseProfileId] ?? 0) + 1,
                },
            }));

        case MAGE_WARS_EVENTS.SPELL_ATTACK_ROLLED:
            return recordDeathMarkAttackUse(core, event.payload.deathMarkSourceObjectIds,
                event.payload.casterObjectId ?? event.payload.playerId, core.turnNumber);
        case MAGE_WARS_EVENTS.ATTACK_DECLARED:
            core = recordDeathMarkAttackUse(core, event.payload.deathMarkSourceObjectIds, event.payload.attackerId, core.turnNumber);
            core = updatePlayer(core, event.payload.attackerId, spendNextMelee);
            if (event.payload.actionCost === 'none') return core;
            return updatePlayer(core, event.payload.attackerId, (player) => ({
                ...clearPostMoveAttackTraits(player),
                actionReady: false,
                guarding: false,
            }));

        case MAGE_WARS_EVENTS.MENTAL_CALM_TRIGGERED:
            return recordMentalCalmTrigger(
                core,
                event.payload.sourceObjectIds,
                event.payload.attackerObjectId,
                event.payload.roundNumber,
            );

        case MAGE_WARS_EVENTS.MELEE_ATTACK_MANA_TAX_TRIGGERED:
            return recordMeleeAttackManaTaxTrigger(
                core,
                event.payload.sourceObjectIds,
                event.payload.attackerObjectId,
                event.payload.roundNumber,
            );

        case MAGE_WARS_EVENTS.DAMAGE_BARRIER_TRIGGERED:
            return recordDamageBarrierTrigger(
                core,
                event.payload.sourceObjectId,
                event.payload.attackerObjectId ?? event.payload.attackerId ?? '',
                event.payload.roundNumber,
            );

        case MAGE_WARS_EVENTS.ARENA_OBJECT_ATTACK_DECLARED: {
            const attackerObjectId = event.payload.attackerObjectId;
            const weapon = attackerObjectId ? core.objects[attackerObjectId] : undefined;
            if (event.payload.attackProfileId === 'mage-basic-melee'
                || (weapon?.kind === 'equipment' && getMageWarsObjectAttackProfile(weapon, event.payload.attackProfileId)?.rangeKind === 'melee')) {
                core = updatePlayer(core, event.payload.ownerId, spendNextMelee);
            }
            if (!attackerObjectId) {
                core = recordDeathMarkAttackUse(core, event.payload.deathMarkSourceObjectIds, event.payload.ownerId, core.turnNumber);
                if (event.payload.actionCost === 'none' || event.payload.attackProfileId !== 'mage-basic-melee') return core;
                return updatePlayer(core, event.payload.ownerId, player => ({ ...clearPostMoveAttackTraits(player), actionReady: false, guarding: false }));
            }
            return recordDeathMarkAttackUse(
                applyArenaObjectAttackActionCost(
                    core,
                    attackerObjectId,
                    event.payload.actionCost,
                ),
                event.payload.deathMarkSourceObjectIds,
                weapon?.kind === 'equipment' ? event.payload.ownerId : attackerObjectId,
                event.payload.deathMarkRoundNumber,
            );
        }

        case 'DAMAGE_DEALT': {
            const damage = event.payload.actualDamage ?? event.payload.amount;
            if (core.players[event.payload.targetId]) {
                return updatePlayer(core, event.payload.targetId, (player) => ({
                    ...player,
                    damage: Math.min(resolveMageWarsObjectEffectiveLife(core, player), player.damage + damage),
                }));
            }
            return updateCombatTarget(core, event.payload.targetId, (object) => ({
                ...object,
                damage: Math.min(resolveMageWarsObjectEffectiveLife(core, object), object.damage + damage),
            }));
        }

        case MAGE_WARS_EVENTS.SPELL_HEALING_ROLLED:
            if (event.payload.targetPlayerId) {
                return updatePlayer(core, event.payload.targetPlayerId, (player) => ({
                    ...player,
                    damage: Math.max(0, player.damage - event.payload.actualHealing),
                }));
            }
            if (event.payload.targetObjectId) {
                return updateArenaObject(core, event.payload.targetObjectId, object => healArenaObject(object, event.payload.actualHealing));
            }
            return core;

        case MAGE_WARS_EVENTS.ARENA_OBJECT_REGENERATED:
            return updateCombatTarget(core, event.payload.objectId, object => healArenaObject(object, event.payload.actualHealing));

        case MAGE_WARS_EVENTS.MAGE_REGENERATED:
            return updatePlayer(core, event.payload.playerId, (player) => ({
                ...player,
                damage: Math.max(0, player.damage - event.payload.actualHealing),
            }));

        case MAGE_WARS_EVENTS.STATUS_TOKEN_PLACED: {
            let next = core;
            if (event.payload.targetPlayerId) {
                next = updatePlayer(core, event.payload.targetPlayerId, (player) => (
                    applyStatusTokenPlacement(player, event.payload.statusTokenId, event.payload.amount)
                ));
            } else if (event.payload.targetObjectId) {
                next = updateCombatTarget(core, event.payload.targetObjectId, (object) => (
                    applyStatusTokenPlacement(object, event.payload.statusTokenId, event.payload.amount)
                ));
            }
            const action = next.activeCreatureAction;
            const appliesToActor = action && (action.objectId
                ? event.payload.targetObjectId === action.objectId
                : event.payload.targetPlayerId === action.playerId);
            if (!event.payload.deferActionEndRemoval || !action || !appliesToActor) return next;
            const statusTokenId = event.payload.statusTokenId;
            return {
                ...next,
                activeCreatureAction: {
                    ...action,
                    deferredStatusTokenCounts: {
                        ...action.deferredStatusTokenCounts,
                        [statusTokenId]: (action.deferredStatusTokenCounts[statusTokenId] ?? 0) + event.payload.amount,
                    },
                },
            };
        }

        case MAGE_WARS_EVENTS.STATUS_TOKEN_REMOVED: {
            let next = core;
            if (event.payload.targetPlayerId) {
                next = updatePlayer(core, event.payload.targetPlayerId, (player) => (
                    applyStatusTokenRemoval(player, event.payload.statusTokenId, event.payload.amount)
                ));
            } else if (event.payload.targetObjectId) {
                next = updateCombatTarget(core, event.payload.targetObjectId, (object) => (
                    applyStatusTokenRemoval(object, event.payload.statusTokenId, event.payload.amount)
                ));
            }
            const action = next.activeCreatureAction;
            const appliesToActor = action && (action.objectId
                ? event.payload.targetObjectId === action.objectId
                : event.payload.targetPlayerId === action.playerId);
            if (!action || !appliesToActor) return next;
            const statusTokenId = event.payload.statusTokenId;
            const holder = action.objectId ? next.objects[action.objectId] : next.players[action.playerId];
            const remaining = holder?.statusTokens[statusTokenId] ?? 0;
            const deferred = action.deferredStatusTokenCounts[statusTokenId] ?? 0;
            if (deferred <= remaining) return next;
            return {
                ...next,
                activeCreatureAction: {
                    ...action,
                    deferredStatusTokenCounts: { ...action.deferredStatusTokenCounts, [statusTokenId]: remaining },
                },
            };
        }

        case MAGE_WARS_EVENTS.ARENA_OBJECT_DEFEATED:
            return defeatArenaObject(core, event.payload.objectId);

        case MAGE_WARS_EVENTS.MAGE_DEFEATED: {
            // FAQ 第 5 页。死亡立即撤下法师的装备与结界，其余对象仍在场。
            const id = event.payload.defeatedPlayerId;
            if (core.players[id].defeated) return core;
            const dead = updatePlayer(core, id, player => ({
                ...player, defeated: true, actionReady: false, quickcastReady: false, guarding: false,
            }));
            return Object.values(core.objects)
                .filter(o => o.anchoredToPlayerId === id && (o.kind === 'equipment' || o.kind === 'enchantment'))
                .reduce((next,o) => defeatArenaObject(next,o.id),dead);
        }
        case MAGE_WARS_EVENTS.MATCH_FINISHED:
            return { ...core, gameResult: event.payload };

        case MAGE_WARS_EVENTS.TURN_ADVANCED:
            return clearRousedTurnFacts({
                ...core,
                currentPlayerId: event.payload.toPlayerId,
                turnNumber: event.payload.turnNumber,
            });

        case MAGE_WARS_EVENTS.ACTION_READINESS_RESET: {
            const roundTraitsCleared = clearExpiredRoundScopedTemporaryTraits(core, core.turnNumber);
            const resetPlayer = updatePlayer(roundTraitsCleared, event.payload.playerId, (player) => ({
                ...clearTemporaryTraits(player), shieldRound: undefined,
                movementActionsUsedThisTurn: undefined, movementActionsLimitThisTurn: undefined,
                actionReady: true,
                quickcastReady: true,
            }));
            const resetActions = (event.payload.objectIds ?? []).reduce((nextCore, objectId) => (
                updateArenaObject(nextCore, objectId, (object) => {
                    const resetObject = object.banished
                        ? object
                        : {
                            ...object,
                            actionReady: true,
                        };
                    const {
                        movementActionsUsedThisTurn: _movementActionsUsedThisTurn,
                        movementActionsLimitThisTurn: _movementActionsLimitThisTurn,
                        ...movementFactsCleared
                    } = resetObject;
                    return clearTemporaryTraits(movementFactsCleared);
                })
                ), resetPlayer);
            const resetPlayerDefense = updatePlayer(resetActions, event.payload.playerId, clearPlayerDefenseUsesThisRound);
            return Object.values(resetPlayerDefense.objects).reduce((nextCore, object) => (
                object.ownerId === event.payload.playerId
                    ? updateArenaObject(nextCore, object.id, clearDefenseUsesThisRound)
                    : nextCore
            ), resetPlayerDefense);
        }

        default:
            return core;
    }
}
