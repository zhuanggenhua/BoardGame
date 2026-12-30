import { createMageWarsRevealWindowEvent } from './enchantmentRevealWindow';
import { combatObjects } from './wallTargets';
import type { FlowHooks } from '../../../engine/systems/FlowSystem';
import type { RandomFn } from '../../../engine/types';
import { resolveMageWarsMageEquipmentRegeneration } from './damageRules';
import { MAGE_WARS_EVENTS } from './events';
import { MAGE_IDS, MAGE_WARS_OBJECT_ABILITY_IDS, STATUS_TOKEN_IDS, type StatusTokenId } from './ids';
import type { MageWarsCore, MageWarsEvent, MageWarsPhase } from './types';
import {
    actualMageWarsHealing,
    isMageWarsLivingArenaObject,
    isMageWarsBanishedArenaObject,
    resolveMageWarsAreaConjurationUpkeepDirectDamage,
    resolveMageWarsAttachedVisibleEnchantmentUpkeepDirectDamage,
    resolveMageWarsAttachedVisibleEnchantmentUpkeepHealTransfers,
    resolveMageWarsAttachedVisibleEnchantmentUpkeepManaCosts,
    resolveMageWarsEquipmentUpkeepDirectDamage,
    resolveMageWarsObjectChanneling,
    resolveMageWarsObjectRegeneration,
    resolveMageWarsPlayerChanneling,
} from './spellRules';
import { MAGE_WARS_PHASE_ORDER } from './types';
import { getCreatureObjectIdsForOwner, getOpponentId } from './utils';
import { canMageWarsAdvanceCreatureAction, countMageWarsActiveCreatures } from './creatureAction';
import { getStatusTokenAmount } from './statusTokens';
import {
    getTemporaryChargeDiceModifier,
    getTemporaryMeleeDiceModifier,
    getTemporaryNextMeleePierceModifier,
    getTemporaryTraitIdsForTurnCleanup,
    hasTemporarySwift,
    hasTemporarySwiftFreeMoveUsed,
    hasTemporaryTeleportMovement,
    hasTemporaryVampiricNextMelee,
} from './temporaryTraits';

const PRINTED_SWIFT_TRAIT_SOURCE_ID = 'mw.trait.swift.printed';
const POST_MOVE_QUICK_ACTION_SOURCE_ID = 'mw.move.quick-action-window';
const CHARGE_ON_SPELL_SOURCE_ID = 'mw.spell.3407';
const BLOODSTRIKE_SPELL_SOURCE_ID = 'mw.spell.3404';
const CALL_OF_THE_WILD_SPELL_SOURCE_ID = 'mw.spell.3417';

const SIMULTANEOUS_PREPARATION_PHASES = new Set<MageWarsPhase>([
    'reset',
    'channel',
    'upkeep',
    'planning',
]);

const SEQUENTIAL_PHASES = new Set<MageWarsPhase>([
    'deployment',
    'initiativeQuickcast',
    'creatureAction',
    'finalQuickcast',
]);

function resolveNextPhase(from: string): MageWarsPhase {
    const currentIndex = MAGE_WARS_PHASE_ORDER.indexOf(from as MageWarsPhase);
    if (currentIndex < 0) return MAGE_WARS_PHASE_ORDER[0];
    return MAGE_WARS_PHASE_ORDER[(currentIndex + 1) % MAGE_WARS_PHASE_ORDER.length];
}

function resolveNextPlayer(core: MageWarsCore): { playerId: string; turnNumber: number } {
    const currentIndex = core.playerOrder.indexOf(core.currentPlayerId);
    const nextIndex = currentIndex < 0 ? 0 : (currentIndex + 1) % core.playerOrder.length;
    return {
        playerId: core.playerOrder[nextIndex] ?? core.currentPlayerId,
        turnNumber: core.turnNumber + 1,
    };
}

function resolvePhaseActorId(core: MageWarsCore): string {
    return core.phaseActorId ?? core.currentPlayerId;
}

function resolveEnteredPhaseActorId(
    core: MageWarsCore,
    exitEvents?: readonly { type: string; payload?: unknown }[],
): string {
    const turnAdvanced = exitEvents?.find((event): event is {
        type: typeof MAGE_WARS_EVENTS.TURN_ADVANCED;
        payload: { toPlayerId: string };
    } => {
        const payload = event.payload as { toPlayerId?: unknown } | undefined;
        return event.type === MAGE_WARS_EVENTS.TURN_ADVANCED && typeof payload?.toPlayerId === 'string';
    });

    return turnAdvanced?.payload.toPlayerId ?? core.phaseActorId ?? core.currentPlayerId;
}

function resolveReadyPlayerIds(core: MageWarsCore, playerId: string): string[] {
    const ready = core.phaseReadyPlayerIds ?? [];
    return ready.includes(playerId) ? ready : [...ready, playerId];
}

function allPlayersReady(core: MageWarsCore, readyPlayerIds: string[]): boolean {
    return core.playerOrder.every((playerId) => readyPlayerIds.includes(playerId));
}

function createPhaseWindowCompletedEvent(
    playerId: string,
    phase: MageWarsPhase,
    readyPlayerIds: string[],
    sourceCommandType: string,
    timestamp: number,
    nextActorId?: string,
): MageWarsEvent {
    return {
        type: MAGE_WARS_EVENTS.PHASE_WINDOW_COMPLETED,
        payload: {
            playerId,
            phase,
            readyPlayerIds,
            ...(nextActorId ? { nextActorId } : {}),
        },
        sourceCommandType,
        timestamp,
    };
}

function updatePhaseControl(
    state: Parameters<NonNullable<FlowHooks<MageWarsCore>['onPhaseExit']>>[0]['state'],
    patch: Partial<MageWarsCore>,
): typeof state {
    return {
        ...state,
        core: {
            ...state.core,
            ...patch,
        },
    };
}

function createUpkeepRegenerationEvents(
    core: MageWarsCore,
    sourceCommandType: string,
    timestamp: number,
): MageWarsEvent[] {
    const objectRegenerationEvents = combatObjects(core).flatMap((object) => {
        const regeneration = resolveMageWarsObjectRegeneration(core, object);
        if (regeneration.value <= 0) return [];

        return [{
            type: MAGE_WARS_EVENTS.ARENA_OBJECT_REGENERATED,
            payload: {
                ownerId: object.ownerId,
                objectId: object.id,
                regeneration: regeneration.value,
                actualHealing: Math.min(object.damage, regeneration.value),
                sourceObjectIds: regeneration.sourceObjectIds,
            },
            sourceCommandType,
            timestamp,
        }];
    });

    const mageRegenerationEvents = Object.values(core.players).flatMap((player) => {
        const regeneration = resolveMageWarsMageEquipmentRegeneration(core, player.id);
        if (regeneration.value <= 0 || player.defeated) return [];

        return [{
            type: MAGE_WARS_EVENTS.MAGE_REGENERATED,
            payload: {
                playerId: player.id,
                regeneration: regeneration.value,
                actualHealing: Math.min(player.damage, regeneration.value),
                sourceObjectIds: regeneration.sourceObjectIds,
            },
            sourceCommandType,
            timestamp,
        }];
    });

    return [
        ...objectRegenerationEvents,
        ...mageRegenerationEvents,
    ];
}

function createUpkeepBanishTickEvents(
    core: MageWarsCore,
    sourceCommandType: string,
    timestamp: number,
): MageWarsEvent[] {
    return Object.values(core.objects)
        .filter((object) => object.banished !== undefined)
        .sort((left, right) => (
            (left.createdAtSequence ?? Number.MAX_SAFE_INTEGER) - (right.createdAtSequence ?? Number.MAX_SAFE_INTEGER)
            || left.id.localeCompare(right.id)
        ))
        .map((object): MageWarsEvent => ({
            type: MAGE_WARS_EVENTS.ARENA_OBJECT_BANISH_TICKED,
            payload: {
                objectId: object.id,
                sourceAbilityId: 'mw.spell.3413.banish-upkeep',
                spellCardId: object.banished!.sourceSpellCardId,
            },
            sourceCommandType,
            timestamp,
        }));
}

function createObjectManaChannelEvents(
    core: MageWarsCore,
    sourceCommandType: string,
    timestamp: number,
): MageWarsEvent[] {
    return Object.values(core.objects)
        .map((object) => ({ object, amount: resolveMageWarsObjectChanneling(core, object) }))
        .filter(({ amount }) => amount > 0)
        .map(({ object, amount }): MageWarsEvent => ({
            type: MAGE_WARS_EVENTS.OBJECT_MANA_CHANNELED,
            payload: {
                ownerId: object.ownerId,
                objectId: object.id,
                amount,
            },
            sourceCommandType,
            timestamp,
        }));
}

function createPlayerManaChannelEvents(
    core: MageWarsCore,
    sourceCommandType: string,
    timestamp: number,
): MageWarsEvent[] {
    return core.playerOrder.flatMap((playerId): MageWarsEvent[] => {
        const player = core.players[playerId];
        const channeling = resolveMageWarsPlayerChanneling(core, playerId);
        if (!player || channeling <= 0) return [];
        return [{
            type: MAGE_WARS_EVENTS.MANA_CHANNELED,
            payload: {
                playerId: player.id,
                amount: channeling,
            },
            sourceCommandType,
            timestamp,
        }];
    });
}

function createObjectSpellReturnEvents(
    core: MageWarsCore,
    sourceCommandType: string,
    timestamp: number,
): MageWarsEvent[] {
    return Object.values(core.objects)
        .filter((object) => object.preparedSpellCardId !== undefined)
        .map((object): MageWarsEvent => ({
            type: MAGE_WARS_EVENTS.OBJECT_SPELL_RETURNED,
            payload: {
                ownerId: object.ownerId,
                objectId: object.id,
                spellCardId: object.preparedSpellCardId!,
                reason: 'turn-expired',
            },
            sourceCommandType,
            timestamp,
        }));
}

function createUpkeepRotDamageAvailableEvents(
    core: MageWarsCore,
    sourceCommandType: string,
    timestamp: number,
): MageWarsEvent[] {
    const events: MageWarsEvent[] = [];

    for (const player of Object.values(core.players)) {
        const rotAmount = getStatusTokenAmount(player, STATUS_TOKEN_IDS.ROT);
        if (rotAmount <= 0) continue;
        events.push({
            type: MAGE_WARS_EVENTS.UPKEEP_ROT_DAMAGE_AVAILABLE,
            payload: {
                targetPlayerId: player.id,
                sourcePlayerId: player.id,
                amount: rotAmount,
            },
            sourceCommandType,
            timestamp,
        });
    }

    for (const object of Object.values(core.objects)) {
        const rotAmount = getStatusTokenAmount(object, STATUS_TOKEN_IDS.ROT);
        if (rotAmount <= 0 || !isMageWarsLivingArenaObject(object)) continue;
        events.push({
            type: MAGE_WARS_EVENTS.UPKEEP_ROT_DAMAGE_AVAILABLE,
            payload: {
                targetObjectId: object.id,
                sourcePlayerId: object.ownerId,
                amount: rotAmount,
            },
            sourceCommandType,
            timestamp,
        });
    }

    return events;
}

function createUpkeepDirectDamageAvailableEvents(
    core: MageWarsCore,
    sourceCommandType: string,
    timestamp: number,
): MageWarsEvent[] {
    const events: MageWarsEvent[] = [];
    const targets = [
        ...Object.values(core.objects).filter(object => isMageWarsLivingArenaObject(object) && !isMageWarsBanishedArenaObject(object)),
        ...Object.values(core.players),
    ];
    for (const target of targets) {
        const ref = 'mageZoneId' in target ? { targetPlayerId: target.id } : { targetObjectId: target.id };
        for (const [type, sources] of [
            [MAGE_WARS_EVENTS.UPKEEP_ENCHANTMENT_DIRECT_DAMAGE_AVAILABLE, resolveMageWarsAttachedVisibleEnchantmentUpkeepDirectDamage(core, target)],
            [MAGE_WARS_EVENTS.UPKEEP_AREA_CONJURATION_DIRECT_DAMAGE_AVAILABLE, resolveMageWarsAreaConjurationUpkeepDirectDamage(core, target)],
        ] as const) {
            for (const source of sources) {
                events.push({
                    type,
                    payload: {
                        ...ref, sourceObjectId: source.sourceObjectId, sourceSpellCardId: source.sourceSpellCardId,
                        sourcePlayerId: source.ownerId, amount: source.effect.amount, damageType: source.effect.damageType,
                    },
                    sourceCommandType, timestamp,
                });
            }
        }
    }
    return events;
}

function createUpkeepEquipmentDirectDamageAvailableEvents(
    core: MageWarsCore,
    sourceCommandType: string,
    timestamp: number,
): MageWarsEvent[] {
    return [...Object.values(core.players), ...Object.values(core.objects)]
        .flatMap((object) => resolveMageWarsEquipmentUpkeepDirectDamage(core, object)
            .map((source): MageWarsEvent => ({
                type: MAGE_WARS_EVENTS.UPKEEP_EQUIPMENT_DIRECT_DAMAGE_AVAILABLE,
                payload: {
                    playerId: source.ownerId,
                    sourceObjectId: source.sourceObjectId,
                    sourceSpellCardId: source.sourceSpellCardId,
                    targetObjectId: object.id,
                    amount: source.effect.amount,
                    damageType: source.effect.damageType,
                },
                sourceCommandType,
                timestamp,
            })));
}

function createUpkeepEnchantmentCostEvents(
    core: MageWarsCore,
    sourceCommandType: string,
    timestamp: number,
): MageWarsEvent[] {
    return Object.values(core.objects).flatMap((object) => {
        // 维持+3 印在原力之握自身。精华汲取则给予受术生物维持+2。
        if (object.kind === 'enchantment' && object.revealed && object.sourceSpellCardId === 1908) {
            return [{
                type: MAGE_WARS_EVENTS.UPKEEP_COST_AVAILABLE,
                payload: { playerId: object.ownerId, sourceObjectId: object.id, sourceSpellCardId: object.sourceSpellCardId,
                    targetObjectId: object.id, amount: 3 },
                sourceCommandType, timestamp,
            } satisfies MageWarsEvent];
        }
        if (object.kind !== 'creature' || isMageWarsBanishedArenaObject(object)) return [];

        return resolveMageWarsAttachedVisibleEnchantmentUpkeepManaCosts(core, object)
            .map((source): MageWarsEvent => ({
                type: MAGE_WARS_EVENTS.UPKEEP_COST_AVAILABLE,
                payload: {
                    playerId: object.ownerId,
                    sourceObjectId: source.sourceObjectId,
                    sourceSpellCardId: source.sourceSpellCardId,
                    targetObjectId: object.id,
                    amount: source.amount,
                },
                sourceCommandType,
                timestamp,
            }));
    });
}

function createUpkeepEnchantmentHealTransferEvents(
    core: MageWarsCore,
    sourceCommandType: string,
    timestamp: number,
): MageWarsEvent[] {
    return Object.values(core.objects).flatMap((object) => {
        if (!isMageWarsLivingArenaObject(object)) return [];

        return resolveMageWarsAttachedVisibleEnchantmentUpkeepHealTransfers(core, object)
            .flatMap((source): MageWarsEvent[] => {
                const player = core.players[source.playerId];
                const availableHealing = player ? actualMageWarsHealing(core, player, source.maxHealing) : 0;
                if (availableHealing <= 0) return [];
                return [{
                    type: MAGE_WARS_EVENTS.UPKEEP_HEAL_TRANSFER_AVAILABLE,
                    payload: {
                        playerId: source.playerId,
                        sourceObjectId: source.sourceObjectId,
                        sourceSpellCardId: source.sourceSpellCardId,
                        targetObjectId: object.id,
                        maxHealing: source.maxHealing,
                        availableHealing,
                    },
                    sourceCommandType,
                    timestamp,
                }];
            });
    });
}

function createUpkeepBurnRollAvailableEvents(
    core: MageWarsCore,
    sourceCommandType: string,
    timestamp: number,
): MageWarsEvent[] {
    const events: MageWarsEvent[] = [];

    for (const player of Object.values(core.players)) {
        const burnAmount = getStatusTokenAmount(player, STATUS_TOKEN_IDS.BURN);
        if (burnAmount <= 0) continue;
        events.push({
            type: MAGE_WARS_EVENTS.UPKEEP_BURN_ROLL_AVAILABLE,
            payload: {
                targetPlayerId: player.id,
                sourcePlayerId: player.id,
                burnRolls: [],
            },
            sourceCommandType,
            timestamp,
        });
    }

    for (const object of combatObjects(core)) {
        const burnAmount = getStatusTokenAmount(object, STATUS_TOKEN_IDS.BURN);
        if (burnAmount <= 0) continue;
        events.push({
            type: MAGE_WARS_EVENTS.UPKEEP_BURN_ROLL_AVAILABLE,
            payload: {
                targetObjectId: object.id,
                sourcePlayerId: object.ownerId,
                burnRolls: [],
            },
            sourceCommandType,
            timestamp,
        });
    }

    return events;
}

function createCreatureActionStatusRemovalAvailableEvents(
    core: MageWarsCore,
    statusTokenId: StatusTokenId,
    sourceAbilityId: string,
    sourceCommandType: string,
    timestamp: number,
): MageWarsEvent[] {
    const action = core.activeCreatureAction;
    const player = action && !action.objectId ? core.players[action.playerId] : undefined;
    const events: MageWarsEvent[] = [];
    const deferredAmount = action?.deferredStatusTokenCounts[statusTokenId] ?? 0;
    const playerStatusAmount = player ? Math.max(0, getStatusTokenAmount(player, statusTokenId) - deferredAmount) : 0;
    if (player && playerStatusAmount > 0) {
        events.push({
            type: MAGE_WARS_EVENTS.STATUS_TOKEN_REMOVAL_AVAILABLE,
            payload: {
                targetPlayerId: player.id,
                statusTokenId,
                amount: playerStatusAmount,
                sourceAbilityId,
            },
            sourceCommandType,
            timestamp,
        });
    }

    for (const objectId of action?.objectId ? [action.objectId] : []) {
        const object = core.objects[objectId];
        const objectStatusAmount = object ? Math.max(0, getStatusTokenAmount(object, statusTokenId) - deferredAmount) : 0;
        if (!object || objectStatusAmount <= 0) continue;
        events.push({
            type: MAGE_WARS_EVENTS.STATUS_TOKEN_REMOVAL_AVAILABLE,
            payload: {
                targetObjectId: object.id,
                statusTokenId,
                amount: objectStatusAmount,
                sourceAbilityId,
            },
            sourceCommandType,
            timestamp,
        });
    }
    return events;
}

function createCreatureActionCrippleEscapeAvailableEvents(
    core: MageWarsCore,
    sourceCommandType: string,
    timestamp: number,
    random: RandomFn,
): MageWarsEvent[] {
    const action = core.activeCreatureAction;
    if (!action) return [];
    const actor = action.objectId ? core.objects[action.objectId] : core.players[action.playerId];
    if (!actor) return [];
    const statusTokenId = STATUS_TOKEN_IDS.CRIPPLE;
    const count = getStatusTokenAmount(actor, statusTokenId) - (action.deferredStatusTokenCounts[statusTokenId] ?? 0);
    const target = action.objectId ? { targetObjectId: actor.id } : { targetPlayerId: actor.id };
    // 规则书第 42 页及官方补充规则 Cripple。法师也能逃逸，每枚单独掷骰。
    const events: MageWarsEvent[] = [];
    for (let attempt = 0; attempt < count; attempt++) {
        const effectDieResult = random.d(12);
        if (effectDieResult < 7) continue;
        events.push({
            type: MAGE_WARS_EVENTS.STATUS_TOKEN_REMOVAL_AVAILABLE,
            payload: {
                ...target, statusTokenId, amount: 1, attempt,
                sourceAbilityId: 'mw.status.cripple.escape-check', effectDieResult,
            },
            sourceCommandType, timestamp,
        });
    }
    return events;
}

function createArenaObjectTemporaryTraitsClearAvailableEvents(
    core: MageWarsCore,
    sourceCommandType: string,
    timestamp: number,
): MageWarsEvent[] {
    return (core.activeCreatureAction?.objectId ? [core.activeCreatureAction.objectId] : [])
        .flatMap((objectId): MageWarsEvent[] => {
            const object = core.objects[objectId];
            if (!object) return [];
            const traitIds = getTemporaryTraitIdsForTurnCleanup(object, core.turnNumber);
            if (traitIds.length === 0) return [];

            const hasTemporarySwiftOrTeleport = hasTemporarySwift(object)
                || hasTemporaryTeleportMovement(object);
            const hasChargeOn = getTemporaryChargeDiceModifier(object) > 0;
            const hasCallOfTheWild = getTemporaryMeleeDiceModifier(object) > 0;
            const hasBloodstrike = hasTemporaryVampiricNextMelee(object)
                || getTemporaryNextMeleePierceModifier(object) > 0;
            const hasPrintedSwiftFreeMove = hasTemporarySwiftFreeMoveUsed(object)
                && !hasTemporarySwiftOrTeleport;
            return [{
                type: MAGE_WARS_EVENTS.ARENA_OBJECT_TEMPORARY_TRAITS_CLEAR_AVAILABLE,
                payload: {
                    ownerId: object.ownerId,
                    objectId: object.id,
                    traitIds,
                    sourceAbilityId: hasChargeOn
                        ? CHARGE_ON_SPELL_SOURCE_ID
                        : hasCallOfTheWild
                            ? CALL_OF_THE_WILD_SPELL_SOURCE_ID
                            : hasBloodstrike
                                ? BLOODSTRIKE_SPELL_SOURCE_ID
                                : hasTemporarySwiftOrTeleport
                                    ? MAGE_WARS_OBJECT_ABILITY_IDS.BLUE_GREMLIN_SWIFT_TELEPORT
                                    : hasPrintedSwiftFreeMove
                                        ? PRINTED_SWIFT_TRAIT_SOURCE_ID
                                        : POST_MOVE_QUICK_ACTION_SOURCE_ID,
                },
                sourceCommandType,
                timestamp,
            }];
        });
}

export function beginUpkeep(core: MageWarsCore, sourceCommandType: string, timestamp: number,
    random: RandomFn, remaining = [core.currentPlayerId, ...core.playerOrder.filter(id => id !== core.currentPlayerId)]): MageWarsEvent[] {
    const [playerId, ...rest] = remaining.filter(id => core.players[id].mageId === MAGE_IDS.WIZARD_APPRENTICE && core.players[id].mana >= 2);
    if (playerId) return [{
        type: MAGE_WARS_EVENTS.MAGE_GIFT_AVAILABLE,
        payload: { kind:'shield', playerId, remaining:rest }, sourceCommandType, timestamp,
    }];
    return [
        ...createUpkeepBanishTickEvents(core, sourceCommandType, timestamp),
        ...resumeUpkeep(core, sourceCommandType, timestamp, random),
    ];
}

type UpkeepStep = {
    id: string; hostId: string; playerId: string; name: string;
    label: 'regenerate' | 'rot' | 'burn' | 'damage' | 'cost' | 'transfer';
    event: MageWarsEvent;
};

function upkeepSteps(core: MageWarsCore, sourceCommandType: string, timestamp: number): UpkeepStep[] {
    const facts = [
        ...createUpkeepRegenerationEvents(core, sourceCommandType, timestamp),
        ...createUpkeepRotDamageAvailableEvents(core, sourceCommandType, timestamp),
        ...createUpkeepDirectDamageAvailableEvents(core, sourceCommandType, timestamp),
        ...createUpkeepEquipmentDirectDamageAvailableEvents(core, sourceCommandType, timestamp),
        ...createUpkeepEnchantmentCostEvents(core, sourceCommandType, timestamp),
        ...createUpkeepEnchantmentHealTransferEvents(core, sourceCommandType, timestamp),
        ...createUpkeepBurnRollAvailableEvents(core, sourceCommandType, timestamp),
    ];
    const hosts = new Map(combatObjects(core).map(object => [object.id, object]));
    const steps: UpkeepStep[] = [];
    for (const event of facts) {
        let label: UpkeepStep['label'];
        let hostId: string;
        let source = '';
        switch (event.type) {
            case MAGE_WARS_EVENTS.MAGE_REGENERATED:
                label='regenerate'; hostId=event.payload.playerId; break;
            case MAGE_WARS_EVENTS.ARENA_OBJECT_REGENERATED:
                label='regenerate'; hostId=event.payload.objectId; break;
            case MAGE_WARS_EVENTS.UPKEEP_ROT_DAMAGE_AVAILABLE:
            case MAGE_WARS_EVENTS.UPKEEP_BURN_ROLL_AVAILABLE:
                label=event.type===MAGE_WARS_EVENTS.UPKEEP_ROT_DAMAGE_AVAILABLE?'rot':'burn';
                hostId=event.payload.targetPlayerId ?? event.payload.targetObjectId!; break;
            case MAGE_WARS_EVENTS.UPKEEP_ENCHANTMENT_DIRECT_DAMAGE_AVAILABLE:
            case MAGE_WARS_EVENTS.UPKEEP_AREA_CONJURATION_DIRECT_DAMAGE_AVAILABLE:
                label='damage'; hostId=event.payload.targetObjectId ?? event.payload.targetPlayerId!;
                source=event.payload.sourceObjectId; break;
            case MAGE_WARS_EVENTS.UPKEEP_EQUIPMENT_DIRECT_DAMAGE_AVAILABLE:
            case MAGE_WARS_EVENTS.UPKEEP_COST_AVAILABLE:
                label=event.type===MAGE_WARS_EVENTS.UPKEEP_COST_AVAILABLE?'cost':'damage';
                hostId=event.payload.targetObjectId; source=event.payload.sourceObjectId; break;
            case MAGE_WARS_EVENTS.UPKEEP_HEAL_TRANSFER_AVAILABLE:
                label='transfer'; hostId=event.payload.playerId; source=event.payload.sourceObjectId; break;
            default: continue;
        }
        const host = hosts.get(hostId);
        const playerId = host?.ownerId ?? hostId;
        if (core.players[hostId]?.defeated || (core.players[playerId]?.defeated && label==='cost')) continue;
        const name = (host?.name ?? core.players[playerId].mageId) + (source ? ' · '+core.objects[source].name : '');
        steps.push({ id:[label,hostId,source].join('/'), label, playerId, hostId, name, event });
    }
    return steps;
}

// 规则书第 9 页。只保存未结算项的标识，每次选择后重新查询数值、存活目标和效果来源。
// 燃烧在选定时才投骰，选择顺序和重连均不会提前暴露骰面或多消耗随机数。
export function resumeUpkeep(core: MageWarsCore, sourceCommandType: string, timestamp: number,
    random: RandomFn, selected?: string): MageWarsEvent[] {
    const pending = core.pendingUpkeep;
    const candidates = upkeepSteps(core,sourceCommandType,timestamp).filter(s=>!pending || pending.includes(s.id));
    const steps = candidates.filter(s=>s.label!=='regenerate'
        || ('actualHealing' in s.event.payload && s.event.payload.actualHealing>0)
        || candidates.some(other=>other.hostId===s.hostId && ['burn','rot','damage'].includes(other.label)));
    function resolve(step: UpkeepStep): MageWarsEvent {
        const event = step.event;
        if (event.type !== MAGE_WARS_EVENTS.UPKEEP_BURN_ROLL_AVAILABLE) return event;
        const host = core.players[step.hostId] ?? combatObjects(core).find(o=>o.id===step.hostId)!;
        const length = getStatusTokenAmount(host, STATUS_TOKEN_IDS.BURN);
        return { ...event, payload:{...event.payload, burnRolls:Array.from({length},()=>random.range(0,2))} };
    }
    const remainder = (rest: UpkeepStep[], choice?: import('./events').UpkeepRemainder['choice']): MageWarsEvent => ({
        type:MAGE_WARS_EVENTS.UPKEEP_REMAINING, sourceCommandType,timestamp,
        payload:{keys:rest.map(s=>s.id),choice},
    });
    if (selected) {
        const chosen = steps.find(s=>s.id===selected);
        if (chosen) return [remainder(steps.filter(s=>s!==chosen)), resolve(chosen)];
    }
    for (const playerId of [core.currentPlayerId,...core.playerOrder.filter(id=>id!==core.currentPlayerId)]) {
        if (core.players[playerId].defeated) continue;
        const owned = steps.filter(s=>s.playerId===playerId);
        const matters = owned.some(s=>owned.some(t=>s!==t && (
            (s.hostId===t.hostId && (s.label==='regenerate' || s.label==='transfer' || s.label==='cost'))
            || (s.label==='cost' && t.label==='cost')
        )));
        if (matters) return [remainder(steps,{playerId,options:owned.map(({id,label,name})=>({id,label,name}))})];
    }
    return [...(pending ? [remainder([])] : []), ...steps.map(resolve)];
}

export const mageWarsFlowHooks: FlowHooks<MageWarsCore> = {
    initialPhase: MAGE_WARS_PHASE_ORDER[0],

    canAdvance: ({ state, from, command }) => {
        if (state.core.gameResult || state.sys.gameover) return { ok: false, error: 'gameOver' };

        const phase = from as MageWarsPhase;
        const ready = state.core.phaseReadyPlayerIds ?? [];
        if (ready.includes(command.playerId) && !allPlayersReady(state.core, ready)) {
            return { ok: false, error: 'phaseAlreadyCompleted' };
        }

        if (SEQUENTIAL_PHASES.has(phase) && command.playerId !== resolvePhaseActorId(state.core)) {
            return { ok: false, error: 'notActivePhasePlayer' };
        }

        if (phase === 'creatureAction' && !canMageWarsAdvanceCreatureAction(state.core, command.playerId)) {
            return { ok: false, error: 'mustActivateCreature' };
        }

        return { ok: true };
    },

    getNextPhase: ({ from }) => resolveNextPhase(from),

    onPhaseExit: ({ state, from, command, random }) => {
        const phase = from as MageWarsPhase;
        if (SIMULTANEOUS_PREPARATION_PHASES.has(phase)) {
            // 第 21 页。重置结束展示法力融合能立即增加聚魔，聚魔结束展示则要等到下一轮。
            // 阶段已完成的标记与普通玩家确认共用。最后一个响应关闭后只做一次阶段切换。
            if (phase !== 'planning' && !allPlayersReady(state.core, state.core.phaseReadyPlayerIds ?? [])
                && (command.payload === undefined || allPlayersReady(state.core, resolveReadyPlayerIds(state.core, command.playerId)))) {
                const window = createMageWarsRevealWindowEvent(state, {
                    continuation: { kind: 'phase-end', phase, sourceCommandType: command.type, timestamp: command.timestamp ?? 0 },
                    passedObjectIds: [], objectIds: [], playerIds: [], zoneIds: [],
                });
                if (window) return {
                    halt: true,
                    updatedState: updatePhaseControl(state, { phaseReadyPlayerIds: [...state.core.playerOrder] }),
                    events: [window],
                };
            }
            // 自动流程命令使用 undefined payload；无决策阶段直接完成，不伪造两名玩家的
            // “准备”点击，也避免在没有新事件时留下半完成的阶段。
            if (command.payload === undefined && (phase === 'reset' || phase === 'channel' || phase === 'upkeep')) {
                return {
                    updatedState: updatePhaseControl(state, {
                        phaseReadyPlayerIds: [],
                        phaseActorId: state.core.currentPlayerId,
                    }),
                };
            }
            const ready = resolveReadyPlayerIds(state.core, command.playerId);
            if (!allPlayersReady(state.core, ready)) {
                return {
                    halt: true,
                    updatedState: updatePhaseControl(state, {
                    phaseReadyPlayerIds: ready,
                    }),
                };
            }

            return {
                updatedState: updatePhaseControl(state, {
                    phaseReadyPlayerIds: [],
                    phaseActorId: state.core.currentPlayerId,
                }),
            };
        }

        if (phase === 'creatureAction') {
            const ready = resolveReadyPlayerIds(state.core, command.playerId);
            const timestamp = command.timestamp ?? 0;
            const actionEndEvents = [
                ...(state.core.activeCreatureAction ? [{
                    type: MAGE_WARS_EVENTS.CREATURE_ACTION_ENDED,
                    payload: state.core.activeCreatureAction,
                    sourceCommandType: command.type,
                    timestamp,
                } as MageWarsEvent] : []),
                ...createCreatureActionStatusRemovalAvailableEvents(
                    state.core,
                    STATUS_TOKEN_IDS.DAZE,
                    'mw.status.daze.end-creature-action',
                    command.type,
                    timestamp,
                ),
                ...createCreatureActionStatusRemovalAvailableEvents(
                    state.core,
                    STATUS_TOKEN_IDS.STUN,
                    'mw.status.stun.end-creature-action',
                    command.type,
                    timestamp,
                ),
                ...createCreatureActionCrippleEscapeAvailableEvents(state.core, command.type, timestamp, random),
                ...createArenaObjectTemporaryTraitsClearAvailableEvents(state.core, command.type, timestamp),
            ];
            const opponentId = getOpponentId(state.core, command.playerId);
            const currentAction = state.core.activeCreatureAction;
            const activeActorStillReady = currentAction?.playerId === command.playerId
                && (currentAction.objectId
                    ? state.core.objects[currentAction.objectId]?.actionReady
                    : state.core.players[currentAction.playerId]?.actionReady);
            const ownRemaining = countMageWarsActiveCreatures(state.core, command.playerId)
                - (activeActorStillReady ? 1 : 0);
            const nextActorId = countMageWarsActiveCreatures(state.core, opponentId) > 0
                ? opponentId
                : ownRemaining > 0
                    ? command.playerId
                    : undefined;
            if (nextActorId) {
                return {
                    halt: true,
                    updatedState: updatePhaseControl(state, {
                        phaseReadyPlayerIds: [],
                        phaseActorId: nextActorId,
                        activeCreatureAction: undefined,
                    }),
                    events: [
                        createPhaseWindowCompletedEvent(
                            command.playerId,
                            phase,
                            ready,
                            command.type,
                            timestamp,
                            nextActorId,
                        ),
                        ...actionEndEvents,
                    ],
                };
            }

            return {
                updatedState: updatePhaseControl(state, {
                    phaseReadyPlayerIds: [],
                    phaseActorId: state.core.currentPlayerId,
                    activeCreatureAction: undefined,
                }),
                events: [
                    createPhaseWindowCompletedEvent(
                        command.playerId,
                        phase,
                        ready,
                        command.type,
                        timestamp,
                    ),
                    ...actionEndEvents,
                ],
            };
        }

        if (phase === 'deployment' || phase === 'initiativeQuickcast') {
            const ready = resolveReadyPlayerIds(state.core, command.playerId);
            const timestamp = command.timestamp ?? 0;
            if (!allPlayersReady(state.core, ready)) {
                const nextPlayerId = getOpponentId(state.core, command.playerId);
                return {
                    halt: true,
                    updatedState: updatePhaseControl(state, {
                        phaseReadyPlayerIds: ready,
                        phaseActorId: nextPlayerId,
                    }),
                    events: [createPhaseWindowCompletedEvent(
                        command.playerId,
                        phase,
                        ready,
                        command.type,
                        timestamp,
                        nextPlayerId,
                    )],
                };
            }

            return {
                updatedState: updatePhaseControl(state, {
                    phaseReadyPlayerIds: [],
                    phaseActorId: state.core.currentPlayerId,
                }),
                events: [createPhaseWindowCompletedEvent(
                    command.playerId,
                    phase,
                    ready,
                    command.type,
                    timestamp,
                )],
            };
        }

        if (from !== 'finalQuickcast') return;
        const nextPlayer = resolveNextPlayer(state.core);
        const actionReadinessResetEvents: MageWarsEvent[] = state.core.playerOrder.map((playerId) => ({
            type: MAGE_WARS_EVENTS.ACTION_READINESS_RESET,
            payload: {
                playerId,
                objectIds: getCreatureObjectIdsForOwner(state.core, playerId),
            },
            sourceCommandType: command.type,
            timestamp: command.timestamp ?? 0,
        }));
        return {
            updatedState: updatePhaseControl(state, {
                phaseReadyPlayerIds: [],
                phaseActorId: nextPlayer.playerId,
            }),
            events: [...createObjectSpellReturnEvents(state.core, command.type, command.timestamp ?? 0), {
                type: MAGE_WARS_EVENTS.TURN_ADVANCED,
                payload: {
                    fromPlayerId: state.core.currentPlayerId,
                    toPlayerId: nextPlayer.playerId,
                    turnNumber: nextPlayer.turnNumber,
                },
                sourceCommandType: command.type,
                timestamp: command.timestamp ?? 0,
            }, ...actionReadinessResetEvents],
        };
    },

    onPhaseEnter: ({ state, to, command, random, exitEvents }) => {
        const timestamp = command.timestamp ?? 0;
        const phaseActorId = resolveEnteredPhaseActorId(state.core, exitEvents);
        if (to === 'upkeep') {
            return {
                updatedState: updatePhaseControl(state, {
                    phaseReadyPlayerIds: [],
                    phaseActorId,
                }),
                events: beginUpkeep(state.core, command.type, timestamp, random),
            };
        }

        if (to !== 'channel') {
            if (MAGE_WARS_PHASE_ORDER.includes(to as MageWarsPhase)) {
                return {
                    updatedState: updatePhaseControl(state, {
                        phaseReadyPlayerIds: [],
                        phaseActorId,
                    }),
                };
            }
            return;
        }
        return {
            updatedState: updatePhaseControl(state, {
                phaseReadyPlayerIds: [],
                phaseActorId,
            }),
            events: [
                ...createPlayerManaChannelEvents(state.core, command.type, timestamp),
                ...createObjectManaChannelEvents(state.core, command.type, timestamp),
            ],
        };
    },

    onAutoContinueCheck: ({ state }) => {
        const phase = state.sys.phase as MageWarsPhase;

        // reset、聚魔和维持阶段没有玩家决策时由正式流程自动完成。
        // 这里返回尚未提交该阶段的玩家，FlowSystem 会逐个执行同一条
        // ADVANCE_PHASE 规则命令；不再要求玩家点击“结束回合”。
        if (phase === 'reset' || phase === 'channel') {
            const ready = state.core.phaseReadyPlayerIds ?? [];
            const nextPlayerId = state.core.playerOrder.find((playerId) => !ready.includes(playerId));
            if (state.sys.interaction?.current || state.sys.interaction?.queue?.length) return;
            return { autoContinue: true, playerId: nextPlayerId ?? state.core.currentPlayerId };
        }

        if (phase === 'upkeep') {
            const hasInteraction = Boolean(
                state.sys.interaction?.current
                || state.sys.interaction?.queue?.length
                || state.sys.responseWindow?.current
                || state.sys.resolution?.frames?.some((frame) => frame.status === 'blocked'),
            );
            if (hasInteraction) return;
            return { autoContinue: true, playerId: state.core.currentPlayerId };
        }

        if (phase !== 'planning') return;
        const ready = state.core.phaseReadyPlayerIds ?? [];
        if (!allPlayersReady(state.core, ready)) return;
        return { autoContinue: true, playerId: state.core.currentPlayerId };
    },

    getActivePlayerId: ({ state, from, to }) => {
        if (from === 'finalQuickcast' && to === 'reset') {
            return resolveNextPlayer(state.core).playerId;
        }
        return resolvePhaseActorId(state.core);
    },
};

export default mageWarsFlowHooks;
