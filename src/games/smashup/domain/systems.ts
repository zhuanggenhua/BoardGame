/**
 * 大杀四方 - 专用事件处理系统
 * 
 * 处理领域事件到系统状态的映射：
 * - 监听 SYS_INTERACTION_RESOLVED 事件 → 从 sourceId 查找处理函数 → 生成后续领域事件
 * - 对交互解决产生的事件应用保护过滤和触发链（与 execute() 后处理对齐）
 */

import type { GameEvent, MatchState, RandomFn } from '../../../engine/types';
import type { EngineSystem, HookResult } from '../../../engine/systems/types';
import { INTERACTION_EVENTS, queueInteraction, resolveInteraction } from '../../../engine/systems/InteractionSystem';
import { getActiveResolutionFrame } from '../../../engine/systems/resolutionStack';
import type {
    SmashUpCore,
    SmashUpEvent,
    MinionDestroyedEvent,
    MinionMovedEvent,
    MinionReturnedEvent,
    CardToDeckBottomEvent,
    CardToDeckTopEvent,
} from './types';
import { getInteractionHandler } from './abilityInteractionHandlers';
import {
    isAbilityRuntimeContinuationEvent,
    resolveAbilityRuntimePrompt,
    resumeAbilityRuntimeContinuationEvent,
} from './abilityRuntime';
import { resumePendingBranchingChoiceFrames } from './branchingChoice';
import { SU_EVENT_TYPES } from './events';
import { maybeResolveReactionQueue } from './reactionQueue';
import {
    buildReactionOptions,
    getSmashUpReactionSession,
    resolveSmashUpReactionPassRequest,
} from './reactionSession';
import {
    getDeferredReplacementBaseDefIdFromBaseDeckReorderEvents,
    replaceDeferredPostScoringReplacementBase,
} from './scoringSession';
import { getCardDef } from '../data/cards';
import { createFrankensteinBodyShopDistributionInteraction } from '../abilities/frankenstein';
import { actionInteractionIds, markActionBodyResult, markActionEffectResult, markActionResolutionResult, readActionBodyOrigin, readActionEffectOrigin, readActionResolutionOrigin } from './actionEffectProvenance';
import { ACTION_COUNTER_FRAME_KIND } from './actionCounter';
import { createActionInteractionCompletionEvent } from './actionInteractionCompletion';
import { createMinionOnPlayFollowupEvent } from './abilityHelpers';
import { markNewMinionOnPlayInteraction, readMinionOnPlayContinuation } from './minionOnPlayContinuation';

const BODY_SHOP_PENDING_DISTRIBUTIONS_KEY = '_pendingBodyShopDistributions';

interface BodyShopPendingDistribution {
    playerId: string;
    targetMinionUid: string;
    totalCounters: number;
}

const isMinionDestroyedEvent = (event: GameEvent): event is MinionDestroyedEvent => (
    event.type === SU_EVENT_TYPES.MINION_DESTROYED
);

const isMinionMovedEvent = (event: GameEvent): event is MinionMovedEvent => (
    event.type === SU_EVENT_TYPES.MINION_MOVED
);

const isMinionReturnedEvent = (event: GameEvent): event is MinionReturnedEvent => (
    event.type === SU_EVENT_TYPES.MINION_RETURNED
);

const isCardToDeckBottomEvent = (event: GameEvent): event is CardToDeckBottomEvent => (
    event.type === SU_EVENT_TYPES.CARD_TO_DECK_BOTTOM
);

const isCardToDeckTopEvent = (event: GameEvent): event is CardToDeckTopEvent => (
    event.type === SU_EVENT_TYPES.CARD_TO_DECK_TOP
);

function getInteractionSourceId(interaction: unknown): string | undefined {
    const sourceId = (interaction as { data?: { sourceId?: unknown } } | undefined)?.data?.sourceId;
    return typeof sourceId === 'string' ? sourceId : undefined;
}

function promoteQueuedSourceContinuationBeforeReactionChoice(
    state: MatchState<SmashUpCore>,
    resolvedSourceId: string | undefined,
    queuedInteractionIdsBefore: ReadonlySet<string>,
): MatchState<SmashUpCore> {
    if (!resolvedSourceId || resolvedSourceId === 'smashup_reaction_choose') return state;
    if (getInteractionSourceId(state.sys.interaction?.current) !== 'smashup_reaction_choose') return state;

    const queuedFollowup = state.sys.interaction?.queue?.[0];
    const queuedFollowupSourceId = getInteractionSourceId(queuedFollowup);
    if (!queuedFollowupSourceId || queuedFollowupSourceId === 'smashup_reaction_choose') return state;
    if (queuedFollowup?.id && queuedInteractionIdsBefore.has(queuedFollowup.id)) return state;

    return resolveInteraction(state);
}

function resolveReactionSessionPass(args: {
    state: MatchState<SmashUpCore>;
    random: RandomFn;
    timestamp: number;
}): { state: MatchState<SmashUpCore>; events: GameEvent[] } | null {
    const session = getSmashUpReactionSession(args.state);
    if (!session) return null;

    const resolved = resolveSmashUpReactionPassRequest(
        args.state,
        args.random,
        args.timestamp,
    );
    return {
        state: resolved.state,
        events: resolved.events as GameEvent[],
    };
}

function shouldHoldExplicitOptionalPassSession(
    state: MatchState<SmashUpCore>,
    random: RandomFn,
    timestamp: number,
    afterEventsRound: number | undefined,
): boolean {
    if ((afterEventsRound ?? 0) === 0) return false;
    const session = getSmashUpReactionSession(state);
    if (!session || session.phase !== 'optional') return false;
    const frames = state.sys.resolution?.frames ?? [];
    const activeFrame = getActiveResolutionFrame(state);
    const sessionFrame = frames.find((frame) => frame.id === session.frameId);
    if (activeFrame?.id !== session.frameId || sessionFrame?.status === 'suspended'
        || frames.some((frame) => frame.parentFrameId === session.frameId)) {
        return false;
    }
    if ((session.passedPlayerIds?.length ?? 0) === 0) return false;

    const nonPassOptions = buildReactionOptions(state, session, timestamp, random)
        .filter(option => option.id !== 'pass');
    return nonPassOptions.length === 0;
}

function hasDomainEvents(events: readonly GameEvent[]): boolean {
    return events.some((event) => typeof event.type === 'string' && !event.type.startsWith('SYS_'));
}

function assertNoCoreMutationWithDomainEvents(params: {
    sourceId: string;
    coreBeforeHandler: SmashUpCore;
    resultState: MatchState<SmashUpCore>;
    emittedEvents: readonly GameEvent[];
}): void {
    if (!hasDomainEvents(params.emittedEvents)) {
        return;
    }
    if (params.resultState.core === params.coreBeforeHandler) {
        return;
    }
    throw new Error(
        `SmashUp 交互处理器 "${params.sourceId}" 在发出领域事件时同时修改了权威 core；`
        + 'core 改动必须先表达成领域事件，或改成 frame/sys metadata 后再续链。',
    );
}

function getPendingBodyShopDistributions(
    state: Pick<MatchState<SmashUpCore>, 'sys'>,
): BodyShopPendingDistribution[] {
    const raw = Reflect.get(state.sys, BODY_SHOP_PENDING_DISTRIBUTIONS_KEY);
    return Array.isArray(raw) ? raw as BodyShopPendingDistribution[] : [];
}

function setPendingBodyShopDistributions(
    state: MatchState<SmashUpCore>,
    items: BodyShopPendingDistribution[],
): MatchState<SmashUpCore> {
    return {
        ...state,
        sys: {
            ...state.sys,
            [BODY_SHOP_PENDING_DISTRIBUTIONS_KEY]: items.length > 0 ? items : undefined,
        } as typeof state.sys,
    };
}

function materializeBodyShopDistribution(
    state: MatchState<SmashUpCore>,
    pending: BodyShopPendingDistribution,
    timestamp: number,
): { state: MatchState<SmashUpCore>; events: SmashUpEvent[] } {
    const candidates: { uid: string; defId: string; baseIndex: number; label: string }[] = [];
    for (let baseIndex = 0; baseIndex < state.core.bases.length; baseIndex++) {
        for (const minion of state.core.bases[baseIndex].minions) {
            if (minion.controller !== pending.playerId) continue;
            if (minion.uid === pending.targetMinionUid) continue;
            const def = getCardDef(minion.defId);
            candidates.push({
                uid: minion.uid,
                defId: minion.defId,
                baseIndex,
                label: def?.name ?? minion.defId,
            });
        }
    }

    if (candidates.length === 0) {
        return { state, events: [] };
    }

    return {
        state: queueInteraction(
            state,
            createFrankensteinBodyShopDistributionInteraction(state, pending, timestamp),
        ),
        events: [],
    };
}

function reconcilePendingBodyShopDistributions(
    state: MatchState<SmashUpCore>,
    events: readonly GameEvent[],
    fallbackTimestamp: number,
): { state: MatchState<SmashUpCore>; events: SmashUpEvent[] } {
    const pending = getPendingBodyShopDistributions(state);
    if (pending.length === 0) {
        return { state, events: [] };
    }

    let nextState = state;
    const remaining: BodyShopPendingDistribution[] = [];
    const emitted: SmashUpEvent[] = [];

    for (const item of pending) {
        const matchedDestroy = events.find((event) =>
            isMinionDestroyedEvent(event) && event.payload.minionUid === item.targetMinionUid,
        );
        const matchedSave = events.find((event) => {
            if (isMinionReturnedEvent(event) || isMinionMovedEvent(event)) {
                return event.payload.minionUid === item.targetMinionUid;
            }
            if (isCardToDeckBottomEvent(event) || isCardToDeckTopEvent(event)) {
                return event.payload.cardUid === item.targetMinionUid;
            }
            return false;
        });

        if (matchedDestroy || matchedSave) {
            const matchedTimestamp = matchedDestroy?.timestamp ?? matchedSave?.timestamp;
            const timestamp = typeof matchedTimestamp === 'number' ? matchedTimestamp : fallbackTimestamp;
            const result = materializeBodyShopDistribution(nextState, item, timestamp);
            nextState = result.state;
            emitted.push(...result.events);
            continue;
        }

        remaining.push(item);
    }

    if (remaining.length === pending.length) {
        return { state, events: [] };
    }

    return {
        state: setPendingBodyShopDistributions(nextState, remaining),
        events: emitted,
    };
}

// ============================================================================
// SmashUp 事件处理系统
/**
 * 创建 SmashUp 事件处理系统
 * 
 * 职责：
 * - 监听 SYS_INTERACTION_RESOLVED 事件 → 从 sourceId 查找处理函数 → 生成后续事件
 */
export function createSmashUpEventSystem(): EngineSystem<SmashUpCore> {
    return {
        id: 'smashup-event-system',
        name: '大杀四方事件处理',
        priority: 24, // 必须在 FlowSystem(25) 之前执行，确保交互处理器先于 onAutoContinueCheck 运行
        playerView: (state, playerId) => {
            const stream = state.sys.eventStream;
            const entries = stream?.entries.map(entry => {
                if (entry.event.type === SU_EVENT_TYPES.ACTION_COUNTER_WINDOW_OPENED
                    || entry.event.type === SU_EVENT_TYPES.ACTION_COUNTER_MINION_SELECTED
                    || entry.event.type === SU_EVENT_TYPES.DECK_REVEAL_HELD
                    || entry.event.type === SU_EVENT_TYPES.DECK_REVEAL_REORDER_REQUIRED
                    || entry.event.type === SU_EVENT_TYPES.DECK_REVEAL_RETURNED
                    || entry.event.type === SU_EVENT_TYPES.ACTION_RESOLUTION_FINALIZED
                    || entry.event.type === SU_EVENT_TYPES.MUNCHKIN_TREASURE_DECK_SHUFFLED
                    || entry.event.type === SU_EVENT_TYPES.ACTION_BODY_CONTINUATION_REGISTERED
                    || entry.event.type === SU_EVENT_TYPES.ACTION_BODY_CONTINUATION_RELEASED
                    || entry.event.type === 'SYS_SMASHUP_ABILITY_RUNTIME_CONTINUE') {
                    // 完整 pending 仅供权威回放，历史事件不能向任何玩家泄露私有续接。
                    return { ...entry, event: { ...entry.event, payload: {} } };
                }
                if (entry.event.type === SU_EVENT_TYPES.DECK_REORDERED) {
                    const payload = entry.event.payload as { playerId?: string; reason?: string };
                    return { ...entry, event: { ...entry.event, payload: { playerId: payload.playerId, reason: payload.reason } } };
                }
                if (entry.event.type === INTERACTION_EVENTS.RESOLVED) {
                    const payload = entry.event.payload as Record<string, unknown>;
                    if (payload.playerId === playerId) return entry;
                    return { ...entry, event: { ...entry.event, payload: { playerId: payload.playerId } } };
                }
                if (entry.event.type !== SU_EVENT_TYPES.REVEAL_HAND
                    && entry.event.type !== SU_EVENT_TYPES.REVEAL_DECK_TOP) return entry;
                const payload = entry.event.payload as { viewerPlayerId?: string; cards?: unknown[] };
                if (payload.viewerPlayerId === 'all' || payload.viewerPlayerId === playerId) return entry;
                return { ...entry, event: { ...entry.event, payload: { ...payload, cards: [] } } };
            });
            const resolution = state.sys.resolution;
            const visibleCounterFrames = new Set<string>();
            let ownerFrameId = state.sys.interaction?.current?.playerId === playerId
                ? state.sys.interaction.current.resolutionFrameId : undefined;
            while (resolution && ownerFrameId && !visibleCounterFrames.has(ownerFrameId)) {
                visibleCounterFrames.add(ownerFrameId);
                ownerFrameId = resolution.frames.find(frame => frame.id === ownerFrameId)?.parentFrameId;
            }
            return {
                ...(stream && entries ? { eventStream: { ...stream, entries } } : {}),
                ...(resolution ? { resolution: {
                    ...resolution,
                    frames: resolution.frames.map(frame => {
                        if (frame.kind === ACTION_COUNTER_FRAME_KIND && !visibleCounterFrames.has(frame.id)) return { ...frame, metadata: undefined };
                        if (!frame.metadata || !('bodyContinuation' in frame.metadata)) return frame;
                        const { bodyContinuation: _continuation, bodyContinuationOrdinal: _ordinal, bodyContinuationCancelOnCounter: _cancelOnCounter, ...metadata } = frame.metadata;
                        return { ...frame, metadata };
                    }),
                } } : {}),
            };
        },
        beforeCommand: ({ state }) => {
            if (!Reflect.get(state.sys, '_processedDestroyEvents')
                && !Reflect.get(state.sys, '_processedPlayedEvents')
                && !Reflect.get(state.sys, '_processedTitanPositionEvents')
                && !Reflect.get(state.sys, '_processedActionReturnToHandPromptEvents')) {
                return;
            }
            return {
                state: {
                    ...state,
                    sys: {
                        ...state.sys,
                        _processedDestroyEvents: undefined,
                        _processedPlayedEvents: undefined,
                        _processedTitanPositionEvents: undefined,
                        _processedImmediateExtraEvents: undefined,
                        _processedActionReturnToHandPromptEvents: undefined,
                    } as typeof state.sys,
                },
            };
        },

        afterEvents: ({ state, events, random, afterEventsRound }): HookResult<SmashUpCore> | void => {
            let newState = state;
            const nextEvents: GameEvent[] = [];
            let latestTimestamp = 0;
            let reactionChoiceResolved = false;
            const normalizeCancelledValue = (
                raw: unknown,
                reason: unknown,
                interactionData?: Record<string, unknown>,
            ): Record<string, unknown> => {
                const optionSeed = Array.isArray(interactionData?.options)
                    ? interactionData.options.find((option) => {
                        if (!option || typeof option !== 'object') return false;
                        const candidate = option as Record<string, unknown>;
                        return candidate.disabled !== true
                            && candidate.value
                            && typeof candidate.value === 'object'
                            && (
                                (candidate.value as Record<string, unknown>).skip
                                || (candidate.value as Record<string, unknown>).done
                                || (candidate.value as Record<string, unknown>).cancel
                                || (candidate.value as Record<string, unknown>).__cancel__
                                || (candidate.value as Record<string, unknown>).__emergency_skip__
                            );
                    })
                    : undefined;
                const normalized: Record<string, unknown> =
                    raw && typeof raw === 'object'
                        ? { ...(raw as Record<string, unknown>) }
                        : optionSeed && typeof optionSeed === 'object' && (optionSeed as Record<string, unknown>).value && typeof (optionSeed as Record<string, unknown>).value === 'object'
                            ? { ...((optionSeed as { value: Record<string, unknown> }).value) }
                            : {};
                if (typeof reason === 'string' && normalized.__emergency_skip_reason__ === undefined) {
                    normalized.__emergency_skip_reason__ = reason;
                }
                if (normalized.__emergency_skip__ === undefined && typeof reason === 'string') {
                    normalized.__emergency_skip__ = true;
                }
                normalized.__cancel__ = true;
                normalized.skip = true;
                return normalized;
            };

            const scheduledBodyCompletionInstanceIds = new Set<string>();
            const completedBodyInstanceIdsThisRound = new Set<string>();
            const maybeScheduleActionBodyCompletion = (
                actionState: MatchState<SmashUpCore>,
                origin: { instanceId: string; cardUid: string } | undefined,
                emittedEvents: GameEvent[],
                eventTimestamp: number,
                remainingBatchEvents: readonly GameEvent[],
            ) => {
                if (!origin || scheduledBodyCompletionInstanceIds.has(origin.instanceId) || completedBodyInstanceIdsThisRound.has(origin.instanceId)) {
                    return;
                }
                const continuesInEmitted = emittedEvents.some(nextEvent => {
                    if (!isAbilityRuntimeContinuationEvent(nextEvent)) return false;
                    const context = nextEvent.payload.continuation?.context as {
                        cardUid?: string; actionResolutionInstanceId?: string; pending?: { cardUid?: string };
                    } | undefined;
                    const cardUid = context?.cardUid ?? context?.pending?.cardUid;
                    return (!cardUid && !context?.actionResolutionInstanceId)
                        || cardUid === origin.cardUid
                        || context?.actionResolutionInstanceId === origin.instanceId;
                });
                const hasSiblingContinuation = [...remainingBatchEvents, ...nextEvents].some(candidate => {
                    if (!isAbilityRuntimeContinuationEvent(candidate)) return false;
                    const candidateOrigin = readActionBodyOrigin(candidate) ?? readActionEffectOrigin(candidate);
                    return candidateOrigin?.instanceId === origin.instanceId;
                });
                if (continuesInEmitted || hasSiblingContinuation) {
                    return;
                }
                const frame = actionState.sys.resolution?.frames.find(item => item.id === origin.instanceId);
                const work = frame?.metadata?.actionWork;
                if (Array.isArray(work) && work.some(item => item.id === 'body')
                    && work.every(item => item.id === 'body' || item.id === 'runtime:children')) {
                    scheduledBodyCompletionInstanceIds.add(origin.instanceId);
                    emittedEvents.push(createActionInteractionCompletionEvent(actionState, origin.instanceId, eventTimestamp));
                }
            };

            for (let eventIndex = 0; eventIndex < events.length; eventIndex++) {
                const event = events[eventIndex];
                const remainingBatchEvents = events.slice(eventIndex + 1);
                const eventTimestamp = typeof event.timestamp === 'number' ? event.timestamp : 0;
                latestTimestamp = Math.max(latestTimestamp, eventTimestamp);


                if (event.type === SU_EVENT_TYPES.TURN_STARTED && Reflect.get(newState.sys, '_boogieActionTriggers')) {
                    newState = { ...newState, sys: { ...newState.sys, _boogieActionTriggers: undefined } as typeof newState.sys };
                }

                if (isAbilityRuntimeContinuationEvent(event)) {
                    const directActionOrigin = readActionEffectOrigin(event);
                    const bodyActionOrigin = readActionBodyOrigin(event);
                    const actionOrigin = directActionOrigin ?? bodyActionOrigin ?? readActionResolutionOrigin(event);
                    const actionBeforeIds = actionOrigin ? actionInteractionIds(newState as MatchState<SmashUpCore>) : undefined;
                    const result = resumeAbilityRuntimeContinuationEvent(
                        newState as MatchState<SmashUpCore>,
                        event,
                        random,
                    );

                    if (result) {
                        const coreBeforeHandler = newState.core;
                        let emittedEvents = [...result.events] as GameEvent[];
                        assertNoCoreMutationWithDomainEvents({
                            sourceId: 'smashup_ability_runtime_continuation',
                            coreBeforeHandler,
                            resultState: result.state,
                            emittedEvents,
                        });

                        if (actionOrigin && actionBeforeIds) {
                            const marked = directActionOrigin
                                ? markActionEffectResult(actionBeforeIds, result.state as MatchState<SmashUpCore>, emittedEvents, actionOrigin, coreBeforeHandler)
                                : markActionResolutionResult(actionBeforeIds, result.state as MatchState<SmashUpCore>, emittedEvents, actionOrigin);
                            newState = marked.state;
                            emittedEvents = marked.events;
                            if (bodyActionOrigin) {
                                const bodyMarked = markActionBodyResult(actionBeforeIds, newState as MatchState<SmashUpCore>, emittedEvents, bodyActionOrigin);
                                newState = bodyMarked.state;
                                emittedEvents = bodyMarked.events;
                            }
                        } else {
                            newState = result.state;
                        }
                        const filteredEmittedEvents: GameEvent[] = [];
                        for (const item of emittedEvents) {
                            if (item.type === SU_EVENT_TYPES.ACTION_RESOLUTION_WORK_UPDATED) {
                                const payload = item.payload as { instanceId: string; opened: unknown[]; completed: string[] };
                                if (payload.completed.includes('body')) {
                                    if (completedBodyInstanceIdsThisRound.has(payload.instanceId)) {
                                        const remainingCompleted = payload.completed.filter(id => id !== 'body');
                                        if (remainingCompleted.length === 0 && payload.opened.length === 0) {
                                            continue;
                                        }
                                        filteredEmittedEvents.push({
                                            ...item,
                                            payload: { ...payload, completed: remainingCompleted },
                                        });
                                        continue;
                                    }
                                    completedBodyInstanceIdsThisRound.add(payload.instanceId);
                                }
                            }
                            filteredEmittedEvents.push(item);
                        }
                        emittedEvents = filteredEmittedEvents;
                        const completionOrigin = bodyActionOrigin ?? directActionOrigin;
                        maybeScheduleActionBodyCompletion(
                            newState as MatchState<SmashUpCore>,
                            completionOrigin,
                            emittedEvents,
                            eventTimestamp,
                            remainingBatchEvents,
                        );
                        nextEvents.push(...emittedEvents);
                    }

                    continue;
                }

                if (event.type === SU_EVENT_TYPES.REACTION_PASS_REQUESTED) {
                    const payload = event.payload as { playerId?: unknown } | undefined;
                    const session = getSmashUpReactionSession(newState as MatchState<SmashUpCore>);
                    if (!session) {
                        throw new Error('SmashUp reaction pass requested without live ReactionSession');
                    }
                    if (payload?.playerId !== session.activePlayerId) {
                        throw new Error('SmashUp reaction pass requested by non-active responder');
                    }

                    const resolvedPass = resolveReactionSessionPass({
                        state: newState as MatchState<SmashUpCore>,
                        random,
                        timestamp: eventTimestamp,
                    });
                    if (resolvedPass) {
                        reactionChoiceResolved = true;
                        newState = resolvedPass.state;
                        if (resolvedPass.events.length > 0) {
                            nextEvents.push(...resolvedPass.events);
                        }
                    }
                    continue;
                }

                // 监听 SYS_INTERACTION_RESOLVED / SYS_INTERACTION_CANCELLED → 从 sourceId 查找处理函数 → 生成后续事件
                if (event.type === INTERACTION_EVENTS.RESOLVED || event.type === INTERACTION_EVENTS.CANCELLED) {
                    const isCancelled = event.type === INTERACTION_EVENTS.CANCELLED;
                    const payload = event.payload as {
                        interactionId: string;
                        playerId: string;
                        optionId: string | null;
                        value: unknown;
                        sourceId?: string;
                        interactionData?: Record<string, unknown>;
                        reason?: unknown;
                    };
                    const resolvedValue = isCancelled
                        ? payload.sourceId === 'smashup_reaction_choose'
                            ? {
                                kind: 'pass',
                                __cancel__: true,
                                skip: true,
                                ...(typeof payload.reason === 'string'
                                    ? { __emergency_skip_reason__: payload.reason }
                                    : {}),
                            }
                            : normalizeCancelledValue(payload.value, payload.reason, payload.interactionData)
                        : payload.value;
                    if (payload.sourceId === 'smashup_reaction_choose') {
                        reactionChoiceResolved = true;
                    }

                    if (payload.sourceId) {
                        const directActionOrigin = readActionEffectOrigin(payload.interactionData);
                        const bodyActionOrigin = readActionBodyOrigin(payload.interactionData);
                        const actionOrigin = directActionOrigin ?? bodyActionOrigin ?? readActionResolutionOrigin(payload.interactionData);
                        const interactionIdsBeforeHandler = actionInteractionIds(newState as MatchState<SmashUpCore>);
                        const actionBeforeIds = actionOrigin ? interactionIdsBeforeHandler : undefined;
                        const runtimeResult = resolveAbilityRuntimePrompt(
                            newState,
                            payload.playerId,
                            resolvedValue,
                            payload.interactionData,
                            random,
                            eventTimestamp,
                        );
                        const handler = runtimeResult ? undefined : getInteractionHandler(payload.sourceId);
                        if (runtimeResult || handler) {
                            const result = runtimeResult ?? handler!(
                                newState,
                                payload.playerId,
                                resolvedValue,
                                payload.interactionData,
                                random,
                                eventTimestamp,
                            );

                            if (result) {
                                // 记录 handler 前的交互快照，用于判断“当前交互是否需要弹出”
                                const currentInteractionIdBefore = newState.sys.interaction?.current?.id;
                                const queuedInteractionIdsBefore = new Set(
                                    (newState.sys.interaction?.queue ?? []).map(interaction => interaction.id),
                                );
                                const coreBeforeHandler = newState.core;

                                let emittedEvents = [...result.events] as SmashUpEvent[];
                                assertNoCoreMutationWithDomainEvents({
                                    sourceId: payload.sourceId,
                                    coreBeforeHandler,
                                    resultState: result.state,
                                    emittedEvents,
                                });
                                if (actionOrigin || emittedEvents.some(item => item.type === SU_EVENT_TYPES.ACTION_PLAYED
                                    || item.type === SU_EVENT_TYPES.DECK_REVEAL_HELD || item.type === SU_EVENT_TYPES.DECK_REVEAL_RETURNED)
                                    || payload.sourceId === 'geeks_non_infinite_loop_return'
                                    || payload.sourceId.startsWith('smashup_duel_')) {
                                    emittedEvents.unshift({ type: SU_EVENT_TYPES.ACTION_INTERACTION_RESOLVED,
                                        payload: { interactionId: payload.interactionId, sourceId: payload.sourceId }, timestamp: eventTimestamp });
                                }

                                if (actionOrigin && actionBeforeIds) {
                                    const marked = directActionOrigin
                                        ? markActionEffectResult(actionBeforeIds, result.state as MatchState<SmashUpCore>, emittedEvents, actionOrigin, coreBeforeHandler)
                                        : markActionResolutionResult(actionBeforeIds, result.state as MatchState<SmashUpCore>, emittedEvents, actionOrigin);
                                    newState = marked.state;
                                    emittedEvents = marked.events;
                                    if (bodyActionOrigin) {
                                        const bodyMarked = markActionBodyResult(actionBeforeIds, newState as MatchState<SmashUpCore>, emittedEvents, bodyActionOrigin);
                                        newState = bodyMarked.state;
                                        emittedEvents = bodyMarked.events;
                                    }
                                } else {
                                    newState = result.state;
                                }

                                const currentInteractionIdAfter = newState.sys.interaction?.current?.id;
                                const shouldResolveCurrentInteraction = Boolean(currentInteractionIdBefore)
                                    && payload.interactionId === currentInteractionIdBefore
                                    && currentInteractionIdAfter === currentInteractionIdBefore;

                                // 当一次响应已被接收并产出后续链路时，需弹出当前交互，
                                // 否则会出现“新交互入队但界面仍停留在旧交互”的卡死现象。
                                if (shouldResolveCurrentInteraction) {
                                    newState = resolveInteraction(newState);
                                }

                                const minionContinuation = readMinionOnPlayContinuation(payload.interactionData);
                                if (minionContinuation) {
                                    const bridged = markNewMinionOnPlayInteraction(
                                        newState as MatchState<SmashUpCore>, interactionIdsBeforeHandler, minionContinuation,
                                    );
                                    newState = bridged.state;
                                    if (!bridged.marked) {
                                        let followup = [createMinionOnPlayFollowupEvent(
                                            minionContinuation, newState as MatchState<SmashUpCore>, random, eventTimestamp,
                                        )];
                                        if (actionOrigin && actionBeforeIds) {
                                            const marked = directActionOrigin
                                                ? markActionEffectResult(actionBeforeIds, newState as MatchState<SmashUpCore>, followup, actionOrigin, coreBeforeHandler)
                                                : markActionResolutionResult(actionBeforeIds, newState as MatchState<SmashUpCore>, followup, actionOrigin);
                                            newState = marked.state;
                                            followup = marked.events;
                                            if (bodyActionOrigin) {
                                                const bodyMarked = markActionBodyResult(actionBeforeIds, newState as MatchState<SmashUpCore>, followup, bodyActionOrigin);
                                                newState = bodyMarked.state;
                                                followup = bodyMarked.events;
                                            }
                                        }
                                        emittedEvents.push(...followup);
                                    }
                                }

                                newState = promoteQueuedSourceContinuationBeforeReactionChoice(
                                    newState as MatchState<SmashUpCore>,
                                    payload.sourceId,
                                    queuedInteractionIdsBefore,
                                );

                                const directCompletionOrigin = directActionOrigin ?? bodyActionOrigin;
                                const completionOrigin = payload.sourceId.startsWith('smashup_immediate_extra_')
                                    ? actionOrigin : directCompletionOrigin;
                                maybeScheduleActionBodyCompletion(
                                    newState as MatchState<SmashUpCore>,
                                    completionOrigin,
                                    emittedEvents,
                                    eventTimestamp,
                                    remainingBatchEvents,
                                );

                                const replacementBaseDefId = getDeferredReplacementBaseDefIdFromBaseDeckReorderEvents(emittedEvents);
                                if (replacementBaseDefId) {
                                    newState = replaceDeferredPostScoringReplacementBase(newState, replacementBaseDefId);
                                }

                                // 注意：afterEvents 轮产生的领域事件会在 pipeline.runAfterEventsRounds 中
                                // 统一调用 postProcessSystemEvents 处理（包含 trigger/保护/去重逻辑）。
                                // 此处不再手动调用，避免重复触发（D41/D45）。

                                // 交互处理器返回的领域事件需要先经过与 execute() 同步的后处理，
                                // 再统一交给 pipeline.reduceEventsToCore 做一次拦截与 reduce。
                                // 这里不能手动先调用 interceptEvent，否则像 Cthulhu 这类
                                // “交互返回 MADNESS_DRAWN，再由拦截器补标记”的链路会被重复处理。
                                nextEvents.push(...emittedEvents);
                            }
                        }

                        if (payload.sourceId === 'giant_ant_drone_prevent_destroy') {
                            const selected = resolvedValue as { skip?: boolean } | undefined;
                            if (!selected?.skip) {
                                const pendingItems = getPendingBodyShopDistributions(newState);
                                const remaining: BodyShopPendingDistribution[] = [];

                                for (const item of pendingItems) {
                                    const targetStillOnBoard = newState.core.bases.some((base) =>
                                        base.minions.some((minion) => minion.uid === item.targetMinionUid),
                                    );
                                    if (!targetStillOnBoard) {
                                        remaining.push(item);
                                        continue;
                                    }

                                    const result = materializeBodyShopDistribution(
                                        newState as MatchState<SmashUpCore>,
                                        item,
                                        eventTimestamp,
                                    );
                                    newState = result.state;
                                    if (result.events.length > 0) {
                                        nextEvents.push(...result.events as GameEvent[]);
                                    }
                                }

                                newState = setPendingBodyShopDistributions(
                                    newState as MatchState<SmashUpCore>,
                                    remaining,
                                );
                            }
                        }
                    }
                }
            }

            const bodyShopReconcile = reconcilePendingBodyShopDistributions(
                newState as MatchState<SmashUpCore>,
                events,
                latestTimestamp,
            );
            if (bodyShopReconcile.state !== newState) {
                newState = bodyShopReconcile.state;
            }
            if (bodyShopReconcile.events.length > 0) {
                nextEvents.push(...bodyShopReconcile.events as GameEvent[]);
            }

            const hasPendingDomainEvents = nextEvents.length > 0;

            if (
                !hasPendingDomainEvents
                && !reactionChoiceResolved
                && !newState.sys.interaction?.current
                && !shouldHoldExplicitOptionalPassSession(newState as MatchState<SmashUpCore>, random, latestTimestamp, afterEventsRound)
            ) {
                const reactionQueueResult = maybeResolveReactionQueue(
                    newState as MatchState<SmashUpCore>,
                    random,
                    latestTimestamp,
                    { materializeDomainEvents: false },
                );
                if (reactionQueueResult) {
                    newState = reactionQueueResult.state;
                    nextEvents.push(...reactionQueueResult.events as GameEvent[]);
                }
            }

            if (nextEvents.length === 0) {
                const resumedBranchingState = resumePendingBranchingChoiceFrames(
                    newState as MatchState<SmashUpCore>,
                    latestTimestamp,
                );
                if (resumedBranchingState !== newState) {
                    newState = resumedBranchingState;
                }
            }

            if (newState !== state || nextEvents.length > 0) {
                return {
                    state: newState,
                    events: nextEvents.length > 0 ? nextEvents : undefined,
                };
            }
        },
    };
}
