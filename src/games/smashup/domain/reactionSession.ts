import type { MatchState, PlayerId, RandomFn } from '../../../engine/types';
import { isActionTriggerWaitingForBody } from './actionTriggerTiming';
import { queueInteraction, resolveInteraction } from '../../../engine/systems/InteractionSystem';
import {
    completeResolutionFrame,
    getActiveResolutionFrame,
    getResolutionFrameById,
    pushResolutionFrame,
    upsertResolutionFrame,
} from '../../../engine/systems/resolutionStack';
import { getCardDef, getBaseDef } from '../data/cards';
import { validate, getManualSpecialScoringBaseIndices } from './commands';
import { execute } from './reducer';
import { isAbilityRuntimeContinuationEvent, registerAbilityRuntimePrompt, resumeAbilityRuntimeContinuationEvent } from './abilityRuntime';
import {
    buildFieldSourceActionOptions,
} from './fieldInteractionOptions';
import {
    createSmashUpReactionChoiceInteraction,
} from './reactionTimingOpportunity';
import { executeTriggerProgramExecutor } from './triggerExecutors';
import { canResolveQueuedTrigger } from './ongoingEffects';
import { partitionMandatoryReactionOrderingComponents } from './reactionOrdering';
import {
    getDeferredReplacementBaseDefIdFromBaseDeckReorderEvents,
    replaceDeferredPostScoringReplacementBase,
} from './scoringSession';
import { isEarlyScoringCleanupSelfRecoveryTrigger } from './scoringFinalization';
import type {
    ActionCardDef,
    FusionCardDef,
    SmashUpCore,
    SmashUpEvent,
    SmashUpReactionPhase,
    SmashUpReactionSession,
    TriggerConsumedEvent,
    TriggerInstance,
    TriggerQueuedEvent,
} from './types';
import { SU_COMMANDS, SU_EVENTS, getCurrentPlayerId } from './types';
import { getActionPlayTargetMode } from './playLegality';
import { actionInteractionIds, markActionResolutionResult } from './actionEffectProvenance';

export type ReactionChoiceValue =
    | { kind: 'trigger'; triggerId: string }
    | { kind: 'play_action'; playerId: PlayerId; cardUid: string; targetBaseIndex?: number; targetMinionUid?: string }
    | { kind: 'play_minion'; playerId: PlayerId; cardUid: string; baseIndex: number }
    | { kind: 'activate_special'; playerId: PlayerId; baseIndex: number; ongoingCardUid?: string; minionUid?: string; titanUid?: string; handCardUid?: string }
    | { kind: 'pass' };

export interface ReactionOption {
    id: string;
    label: string;
    labelKey?: string;
    labelParams?: Record<string, string | number>;
    value: ReactionChoiceValue;
    displayMode: 'button' | 'card';
}

export interface ResolvedSmashUpReactionChoice {
    session: SmashUpReactionSession;
    options: ReactionOption[];
    value: ReactionChoiceValue;
    wasStale: boolean;
}

export interface AdvanceSmashUpReactionOptions {
    stopAfterExplicitPass?: boolean;
    materializeDomainEvents?: boolean;
    /** 在新产生强制触发时，先挂起当前的后续交互，避免它抢在强制反应前显示。 */
    suspendCurrentInteraction?: boolean;
}

type ReactionPostProcessor = (
    state: SmashUpCore,
    events: SmashUpEvent[],
    random: RandomFn,
    matchState?: MatchState<SmashUpCore>,
    options?: {
        skipImmediateStartTurnMinionTriggers?: boolean;
        recordImmediateStartTurnProcessedMinionUids?: boolean;
        skipReactionQueueResolution?: boolean;
    },
) => { events: SmashUpEvent[]; matchState?: MatchState<SmashUpCore> };

interface ReactionPostProcessingOptions {
    skipImmediateStartTurnMinionTriggers?: boolean;
    recordImmediateStartTurnProcessedMinionUids?: boolean;
    skipReactionQueueResolution?: boolean;
    materializeDomainEvents?: boolean;
}

let reactionPostProcessor: ReactionPostProcessor | undefined;
const queuedTriggerRuntimeSharedState = new Map<string, Record<string, unknown>>();

function hasDomainEvents(events: readonly SmashUpEvent[]): boolean {
    return events.some(event => typeof event.type === 'string' && !event.type.startsWith('SYS_'));
}

function getInteractionSourceId(interaction: unknown): string | undefined {
    const sourceId = (interaction as { data?: { sourceId?: unknown } } | undefined)?.data?.sourceId;
    return typeof sourceId === 'string' ? sourceId : undefined;
}

function promoteQueuedFollowupAfterReactionChoice(
    state: MatchState<SmashUpCore>,
): MatchState<SmashUpCore> {
    const currentSourceId = getInteractionSourceId(state.sys.interaction?.current);
    if (currentSourceId !== 'smashup_reaction_choose') return state;

    const queuedFollowup = state.sys.interaction?.queue?.[0];
    const queuedFollowupSourceId = getInteractionSourceId(queuedFollowup);
    if (!queuedFollowup || !queuedFollowupSourceId || queuedFollowupSourceId === 'smashup_reaction_choose') {
        return state;
    }

    return resolveInteraction(state);
}

function getQueuedTriggerRuntimeSharedState(frameId: string | undefined, triggerId: string): Record<string, unknown> {
    const key = frameId ?? triggerId;
    const existing = queuedTriggerRuntimeSharedState.get(key);
    if (existing) {
        return existing;
    }
    const created: Record<string, unknown> = {};
    queuedTriggerRuntimeSharedState.set(key, created);
    return created;
}

function clearQueuedTriggerRuntimeSharedState(frameId: string | undefined, triggerId: string): void {
    queuedTriggerRuntimeSharedState.delete(frameId ?? triggerId);
}

function getClockwiseOrder(turnOrder: PlayerId[], startingPlayerId: PlayerId): PlayerId[] {
    const idx = turnOrder.indexOf(startingPlayerId);
    if (idx < 0) return [...turnOrder];
    return [...turnOrder.slice(idx), ...turnOrder.slice(0, idx)];
}

function getValidReactionPlayerId(
    turnOrder: PlayerId[],
    preferredPlayerId: PlayerId | undefined,
    fallbackPlayerId: PlayerId | undefined,
): PlayerId | undefined {
    if (preferredPlayerId && turnOrder.includes(preferredPlayerId)) return preferredPlayerId;
    if (fallbackPlayerId && turnOrder.includes(fallbackPlayerId)) return fallbackPlayerId;
    return turnOrder[0];
}

function normalizeReactionSessionPlayers(
    state: MatchState<SmashUpCore>,
    session: SmashUpReactionSession,
): SmashUpReactionSession {
    const turnOrder = state.core.turnOrder ?? [];
    if (turnOrder.length === 0) return session;

    const currentPlayerId = getValidReactionPlayerId(
        turnOrder,
        session.currentPlayerId,
        getCurrentPlayerId(state.core),
    );
    const activePlayerId = getValidReactionPlayerId(
        turnOrder,
        session.activePlayerId,
        currentPlayerId,
    );

    if (currentPlayerId === session.currentPlayerId && activePlayerId === session.activePlayerId) {
        return session;
    }

    return {
        ...session,
        currentPlayerId: currentPlayerId ?? session.currentPlayerId,
        activePlayerId: activePlayerId ?? session.activePlayerId,
    };
}

function getReactionSessionFromFrameId(
    state: MatchState<SmashUpCore>,
    frameId?: string,
): SmashUpReactionSession | undefined {
    const frame = frameId ? getResolutionFrameById(state, frameId) : getActiveResolutionFrame(state);
    const session = frame?.metadata?.smashupReactionSession as SmashUpReactionSession | undefined;
    if (!session) {
        return undefined;
    }
    return {
        ...session,
        phase: (frame?.step as SmashUpReactionPhase | undefined) ?? session.phase,
    };
}

function getReactionSessionFromFrame(state: MatchState<SmashUpCore>): SmashUpReactionSession | undefined {
    const activeFrameId = getActiveResolutionFrame(state)?.id;
    return getReactionSessionFromFrameId(state, activeFrameId)
        ?? [...(state.sys.resolution?.frames ?? [])]
            .reverse()
            .map((frame) => getReactionSessionFromFrameId(state, frame.id))
            .find((session): session is SmashUpReactionSession => !!session);
}

function buildReactionResolutionFrame(
    state: MatchState<SmashUpCore>,
    session: SmashUpReactionSession,
) {
    const existingFrame = getResolutionFrameById(state, session.frameId);
    return {
        ...(existingFrame ?? {}),
        id: session.frameId,
        kind: `smashup:reaction:${session.frameKind}`,
        ownerGame: 'smashup',
        ownerSystem: 'smashup-reaction',
        ownerToken: `smashup:reaction:${session.frameId}`,
        ordering: session.phase === 'optional' ? 'responder-round' as const : 'nested-body' as const,
        status: existingFrame?.status === 'suspended' ? 'suspended' as const : 'running' as const,
        step: session.phase,
        phase: state.sys.phase,
        phaseGate: 'block-advance-when-blocked' as const,
        blockedBy: existingFrame?.blockedBy,
        suspendedByFrameId: existingFrame?.suspendedByFrameId,
        deferredEvents: existingFrame?.deferredEvents,
        deferredActions: existingFrame?.deferredActions,
        metadata: {
            ...(existingFrame?.metadata ?? {}),
            smashupReactionSession: session,
        },
    };
}

export function registerSmashUpReactionPostProcessor(postProcessor: ReactionPostProcessor): void {
    reactionPostProcessor = postProcessor;
}

export function getSmashUpReactionSession(state: MatchState<SmashUpCore>): SmashUpReactionSession | undefined {
    return getReactionSessionFromFrame(state);
}

export function setSmashUpReactionSession(
    state: MatchState<SmashUpCore>,
    session: SmashUpReactionSession | undefined,
): MatchState<SmashUpCore> {
    if (session) {
        const normalizedSession = normalizeReactionSessionPlayers(state, session);
        const existingFrame = getResolutionFrameById(state, normalizedSession.frameId);
        const activeFrame = getActiveResolutionFrame(state);
        const frame = buildReactionResolutionFrame(state, normalizedSession);
        let ancestor = activeFrame;
        const visited = new Set<string>();
        while (ancestor?.parentFrameId && !visited.has(ancestor.id)) {
            visited.add(ancestor.id);
            if (ancestor.parentFrameId === normalizedSession.frameId) break;
            ancestor = getResolutionFrameById(state, ancestor.parentFrameId);
        }
        const hasActiveDescendant = ancestor?.parentFrameId === normalizedSession.frameId;
        return !existingFrame && activeFrame && activeFrame.id !== normalizedSession.frameId
            ? pushResolutionFrame(state, frame)
            : upsertResolutionFrame(state, frame, { setActive: !hasActiveDescendant });
    }

    return state;
}

export function startSmashUpReactionSession(
    state: MatchState<SmashUpCore>,
    session: Omit<SmashUpReactionSession, 'phase' | 'activePlayerId' | 'consecutivePasses' | 'currentPlayerId'> & {
        currentPlayerId?: PlayerId;
        phase?: SmashUpReactionPhase;
        activePlayerId?: PlayerId;
        consecutivePasses?: number;
    },
): MatchState<SmashUpCore> {
    const currentPlayerId = session.currentPlayerId ?? getCurrentPlayerId(state.core);
    return setSmashUpReactionSession(state, {
        frameId: session.frameId,
        frameKind: session.frameKind,
        phase: session.phase ?? 'mandatory',
        activePlayerId: session.activePlayerId ?? currentPlayerId,
        currentPlayerId,
        consecutivePasses: session.consecutivePasses ?? 0,
        passedPlayerIds: session.passedPlayerIds ?? [],
        sourceBaseIndex: session.sourceBaseIndex,
        responseWindowType: session.responseWindowType,
    });
}

function clearSmashUpReactionSession(state: MatchState<SmashUpCore>): MatchState<SmashUpCore> {
    return setSmashUpReactionSession(state, undefined);
}

function buildReactionSourceNameLabel(defId: string): string {
    const source = getCardDef(defId) ?? getBaseDef(defId);
    return source ? `cards.${defId}.name` : defId;
}

function getReactionBaseDisplayName(state: SmashUpCore, baseIndex: number): string {
    const baseDefId = state.bases[baseIndex]?.defId;
    const baseDef = baseDefId ? getBaseDef(baseDefId) : undefined;
    return baseDef?.name ?? baseDefId ?? `基地 ${baseIndex + 1}`;
}

function getReactionBaseNameLabel(state: SmashUpCore, baseIndex: number): string {
    const baseDefId = state.bases[baseIndex]?.defId;
    return baseDefId && getBaseDef(baseDefId)
        ? buildReactionSourceNameLabel(baseDefId)
        : getReactionBaseDisplayName(state, baseIndex);
}

function isActionLikeCardDef(def: unknown): def is ActionCardDef | FusionCardDef {
    return !!def
        && typeof def === 'object'
        && (((def as { type?: string }).type === 'action') || ((def as { type?: string }).type === 'fusion'));
}

function buildTriggerLabel(trigger: TriggerInstance): string {
    const source = getCardDef(trigger.sourceDefId) ?? getBaseDef(trigger.sourceDefId);
    return source ? buildReactionSourceNameLabel(trigger.sourceDefId) : trigger.sourceDefId;
}

function isTriggerSourceStillPresentDuringScoring(
    state: MatchState<SmashUpCore>,
    trigger: TriggerInstance,
): boolean {
    if (trigger.timing !== 'beforeScoring' && trigger.timing !== 'whenScoring' && trigger.timing !== 'afterScoring') {
        return true;
    }
    if (
        trigger.timing === 'afterScoring'
        && (trigger.sourceDefId === 'pirate_first_mate' || trigger.sourceDefId === 'pirate_first_mate_pod')
    ) {
        return true;
    }
    if (!trigger.sourceCardUid) {
        return true;
    }

    for (const special of state.core.pendingAfterScoringSpecials ?? []) {
        if (special.cardUid === trigger.sourceCardUid) {
            return true;
        }
    }

    for (const base of state.core.bases) {
        if (base.ongoingActions.some(action => action.uid === trigger.sourceCardUid)) {
            return true;
        }
        if (base.minions.some(minion => minion.uid === trigger.sourceCardUid)) {
            return true;
        }
        if (base.minions.some(minion => minion.attachedActions?.some(action => action.uid === trigger.sourceCardUid))) {
            return true;
        }
    }

    return (state.core.titans ?? []).some(titan => (
        titan.uid === trigger.sourceCardUid
        && (titan.location.zone === 'base' || titan.location.zone === 'setaside')
    ));
}

function shouldKeepQueuedScoringTriggerFromSnapshot(trigger: TriggerInstance): boolean {
    return Boolean(
        trigger.lkiMinion
        || trigger.lkiBase,
    );
}

function pruneUnavailableScoringFrameTriggers(
    state: MatchState<SmashUpCore>,
    session: SmashUpReactionSession,
    now: number,
): { state: MatchState<SmashUpCore>; events: SmashUpEvent[] } {
    const staleTriggers = getSessionFrameTriggers(state, session.frameId).filter(
        (trigger) => (
            !(trigger.witnessRequirement === 'inPlayAtTriggerTime' && trigger.witnessed)
            &&
            !isTriggerSourceStillPresentDuringScoring(state, trigger)
            && !shouldKeepQueuedScoringTriggerFromSnapshot(trigger)
        ),
    );
    if (staleTriggers.length === 0) {
        return { state, events: [] };
    }

    const events: SmashUpEvent[] = [];
    for (const trigger of staleTriggers) {
        const consumed: TriggerConsumedEvent = {
            type: SU_EVENTS.TRIGGER_CONSUMED,
            payload: { triggerId: trigger.id },
            timestamp: now,
        };
        events.push(consumed);
    }

    return {
        state: markConsumedTriggersInSession(state, state, session.frameId, events),
        events,
    };
}

function getSessionFrameTriggers(
    state: MatchState<SmashUpCore>,
    frameId: string,
    consumedTriggerIds?: readonly string[],
): TriggerInstance[] {
    const consumedIds = new Set(consumedTriggerIds ?? getReactionSessionFromFrameId(state, frameId)?.consumedTriggerIds ?? []);
    return (state.core.triggerQueue ?? []).filter(trigger => (
        (trigger.frameId ?? trigger.id) === frameId
        && !consumedIds.has(trigger.id)
        && !isActionTriggerWaitingForBody(state, trigger)
    ));
}

function buildConsumedTriggerIdsAfterEvents(
    state: MatchState<SmashUpCore>,
    events: readonly SmashUpEvent[],
): Set<string> {
    const consumedIds = new Set<string>();
    const queuedTriggers = state.core.triggerQueue ?? [];
    for (const event of events) {
        if (event.type !== SU_EVENTS.TRIGGER_CONSUMED) continue;
        const triggerId = (event as TriggerConsumedEvent).payload.triggerId;
        consumedIds.add(triggerId);

        const consumed = queuedTriggers.find(trigger => trigger.id === triggerId);
        if (
            consumed?.sourceDefId === 'explorers_very_large_boulder'
            && consumed.timing === 'onMinionMoved'
            && consumed.sourceControllerId
        ) {
            for (const trigger of queuedTriggers) {
                if (
                    trigger.sourceDefId === consumed.sourceDefId
                    && trigger.timing === consumed.timing
                    && trigger.sourceControllerId === consumed.sourceControllerId
                ) {
                    consumedIds.add(trigger.id);
                }
            }
        }
    }
    return consumedIds;
}

function hasRemainingFrameTriggersAfterEvents(
    state: MatchState<SmashUpCore>,
    frameId: string,
    events: readonly SmashUpEvent[],
): boolean {
    const consumedIds = buildConsumedTriggerIdsAfterEvents(state, events);
    if (getSessionFrameTriggers(state, frameId).some(trigger => !consumedIds.has(trigger.id))) {
        return true;
    }
    return events.some((event) => (
        event.type === SU_EVENTS.TRIGGER_QUEUED
        && (event as TriggerQueuedEvent).payload.triggers.some(
            trigger => (trigger.frameId ?? trigger.id) === frameId && !consumedIds.has(trigger.id),
        )
    ));
}

function markConsumedTriggersInSession(
    state: MatchState<SmashUpCore>,
    referenceState: MatchState<SmashUpCore>,
    frameId: string,
    events: readonly SmashUpEvent[],
): MatchState<SmashUpCore> {
    const consumedIds = buildConsumedTriggerIdsAfterEvents(referenceState, events);
    if (consumedIds.size === 0) {
        return state;
    }

    const session = getReactionSessionFromFrameId(state, frameId);
    if (!session) {
        return state;
    }

    const mergedIds = new Set(session.consumedTriggerIds ?? []);
    for (const triggerId of consumedIds) {
        mergedIds.add(triggerId);
    }
    if (mergedIds.size === (session.consumedTriggerIds?.length ?? 0)) {
        return state;
    }

    return setSmashUpReactionSession(state, {
        ...session,
        consumedTriggerIds: [...mergedIds],
    });
}

function preserveConsumedTriggersFromState(
    session: SmashUpReactionSession,
    state: MatchState<SmashUpCore>,
): SmashUpReactionSession {
    const latestSession = getReactionSessionFromFrameId(state, session.frameId);
    const latestConsumedIds = latestSession?.consumedTriggerIds ?? [];
    if (latestConsumedIds.length === 0) {
        return session;
    }

    const mergedIds = new Set(session.consumedTriggerIds ?? []);
    for (const triggerId of latestConsumedIds) {
        mergedIds.add(triggerId);
    }
    if (mergedIds.size === (session.consumedTriggerIds?.length ?? 0)) {
        return session;
    }

    return {
        ...session,
        consumedTriggerIds: [...mergedIds],
    };
}

function getTriggerResolutionClass(trigger: TriggerInstance): 'mandatory' | 'optional' {
    return trigger.resolutionClass ?? (trigger.mandatory ? 'mandatory' : 'optional');
}

function getMandatoryFrameTriggers(state: MatchState<SmashUpCore>, frameId: string): TriggerInstance[] {
    return getSessionFrameTriggers(state, frameId).filter(
        trigger => getTriggerResolutionClass(trigger) === 'mandatory',
    );
}

function inferSessionFrameContext(
    frameId: string,
): Pick<SmashUpReactionSession, 'frameKind' | 'responseWindowType'> {
    if (frameId.startsWith('score-before:')) {
        return {
            frameKind: 'score-before',
            responseWindowType: 'meFirst',
        };
    }
    if (frameId.startsWith('score-after:')) {
        return {
            frameKind: 'score-after',
            responseWindowType: 'afterScoring',
        };
    }
    if (frameId.startsWith('score-when:')) {
        return {
            frameKind: 'score-when',
            responseWindowType: undefined,
        };
    }
    if (frameId.startsWith('turn-start:')) {
        return {
            frameKind: 'turn-start',
            responseWindowType: undefined,
        };
    }
    if (frameId.startsWith('turn-end:')) {
        return {
            frameKind: 'turn-end',
            responseWindowType: undefined,
        };
    }
    return {
        frameKind: 'generic',
        responseWindowType: undefined,
    };
}

function getReactionSessionForTrigger(
    state: MatchState<SmashUpCore>,
    trigger: TriggerInstance,
): SmashUpReactionSession | undefined {
    const frameId = trigger.frameId ?? trigger.id;
    const existingSession = getReactionSessionFromFrameId(state, frameId);
    if (existingSession) {
        return existingSession;
    }

    const activeSession = getSmashUpReactionSession(state);
    const phase: SmashUpReactionPhase = getMandatoryFrameTriggers(state, frameId).length > 0
        ? 'mandatory'
        : 'optional';
    const inferredContext = inferSessionFrameContext(frameId);
    const currentPlayerId = activeSession?.currentPlayerId ?? getCurrentPlayerId(state.core);
    const activePlayerId = phase === 'mandatory'
        ? currentPlayerId
        : (trigger.ownerPlayerId ?? trigger.sourceControllerId ?? currentPlayerId);

    return normalizeReactionSessionPlayers(state, {
        frameId,
        frameKind: activeSession?.frameKind ?? inferredContext.frameKind,
        phase,
        activePlayerId,
        currentPlayerId,
        consecutivePasses: 0,
        sourceBaseIndex: trigger.baseIndex ?? trigger.sourceBaseIndex ?? activeSession?.sourceBaseIndex,
        responseWindowType: activeSession?.responseWindowType ?? inferredContext.responseWindowType,
    });
}

function consumeRemainingFrameTriggers(
    state: MatchState<SmashUpCore>,
    frameId: string,
    now: number,
    consumedTriggerIds?: readonly string[],
): { state: MatchState<SmashUpCore>; events: SmashUpEvent[] } {
    const triggers = getSessionFrameTriggers(state, frameId, consumedTriggerIds);
    if (triggers.length === 0) {
        return { state, events: [] };
    }

    const events: SmashUpEvent[] = [];
    for (const trigger of triggers) {
        const event: TriggerConsumedEvent = {
            type: SU_EVENTS.TRIGGER_CONSUMED,
            payload: { triggerId: trigger.id },
            timestamp: now,
        };
        events.push(event);
    }

    return {
        state: markConsumedTriggersInSession(state, state, frameId, events),
        events,
    };
}

function buildPreviouslyConsumedFrameTriggerEvents(
    state: MatchState<SmashUpCore>,
    frameId: string,
    consumedTriggerIds: readonly string[] | undefined,
    now: number,
): TriggerConsumedEvent[] {
    if (!consumedTriggerIds?.length) {
        return [];
    }

    const liveFrameTriggerIds = new Set(
        (state.core.triggerQueue ?? [])
            .filter(trigger => (trigger.frameId ?? trigger.id) === frameId)
            .map(trigger => trigger.id),
    );
    if (liveFrameTriggerIds.size === 0) {
        return [];
    }

    const events: TriggerConsumedEvent[] = [];
    const emittedIds = new Set<string>();
    for (const triggerId of consumedTriggerIds) {
        if (emittedIds.has(triggerId) || !liveFrameTriggerIds.has(triggerId)) {
            continue;
        }
        emittedIds.add(triggerId);
        events.push({
            type: SU_EVENTS.TRIGGER_CONSUMED,
            payload: { triggerId },
            timestamp: now,
        });
    }
    return events;
}

function completeReactionFrameAfterPass(
    state: MatchState<SmashUpCore>,
    session: SmashUpReactionSession,
    now: number,
): { state: MatchState<SmashUpCore>; events: SmashUpEvent[] } {
    const previouslyConsumed = buildPreviouslyConsumedFrameTriggerEvents(
        state,
        session.frameId,
        session.consumedTriggerIds,
        now,
    );
    const consumed = consumeRemainingFrameTriggers(state, session.frameId, now, session.consumedTriggerIds);
    if (consumed.state.sys.resolution?.frames.some(frame => frame.parentFrameId === session.frameId)) {
        return {
            state: consumed.state,
            events: [...previouslyConsumed, ...consumed.events],
        };
    }
    const events: SmashUpEvent[] = [...previouslyConsumed, ...consumed.events,
        ...reactionFrameClosedFact(state, session.frameId, now)];
    return {
        state: completeResolutionFrame(clearSmashUpReactionSession(consumed.state), session.frameId),
        events,
    };
}

function reactionFrameClosedFact(state: MatchState<SmashUpCore>, frameId: string, now: number): SmashUpEvent[] {
    const frames = state.sys.resolution?.frames ?? [];
    const frame = frames.find(item => item.id === frameId);
    const parent = frames.find(item => item.id === frame?.parentFrameId);
    const completedActionParent = frame?.kind === 'smashup:reaction:generic' && parent?.kind === 'smashup-action-resolution'
        && Array.isArray(parent.metadata?.actionWork) && parent.metadata.actionWork.length === 0;
    return frame?.metadata?.actionBodyReleased || completedActionParent
        ? [{ type: SU_EVENTS.REACTION_FRAME_CLOSED, payload: { frameId }, timestamp: now }]
        : [];
}

function getOptionalFrameTriggers(
    state: MatchState<SmashUpCore>,
    frameId: string,
    playerId: PlayerId,
): TriggerInstance[] {
    return getSessionFrameTriggers(state, frameId).filter(
        trigger => getTriggerResolutionClass(trigger) === 'optional' && trigger.ownerPlayerId === playerId
            && canResolveQueuedTrigger(state, trigger),
    );
}

function getEarlyCleanupSelfRecoveryTriggersForScoreAfter(
    state: MatchState<SmashUpCore>,
    session: SmashUpReactionSession,
): TriggerInstance[] {
    if (session.frameKind !== 'score-after') {
        return [];
    }
    return (state.core.triggerQueue ?? []).filter((trigger) => {
        const frameId = trigger.frameId ?? trigger.id;
        return frameId !== session.frameId
            && isEarlyScoringCleanupSelfRecoveryTrigger(trigger);
    });
}

function getMandatoryResolutionGroup(
    state: MatchState<SmashUpCore>,
    session: SmashUpReactionSession,
    random?: RandomFn,
    now?: number,
): TriggerInstance[] {
    const triggers = getMandatoryFrameTriggers(state, session.frameId);
    return partitionMandatoryReactionOrderingComponents(triggers, state, random, now)[0] ?? [];
}

function nextClockwisePlayer(core: SmashUpCore, playerId: PlayerId): PlayerId {
    const order = getClockwiseOrder(core.turnOrder ?? [], playerId);
    return order.length > 1 ? order[1] : playerId;
}

function hasExplicitlyPassed(session: SmashUpReactionSession, playerId: PlayerId): boolean {
    return session.passedPlayerIds?.includes(playerId) ?? false;
}

function markPlayerPassed(session: SmashUpReactionSession, playerId: PlayerId): SmashUpReactionSession {
    if (hasExplicitlyPassed(session, playerId)) {
        return session;
    }
    return {
        ...session,
        passedPlayerIds: [...(session.passedPlayerIds ?? []), playerId],
    };
}

function getNextUnpassedResponder(
    core: SmashUpCore,
    session: SmashUpReactionSession,
    fromPlayerId: PlayerId,
): PlayerId | undefined {
    const order = getClockwiseOrder(core.turnOrder ?? [], fromPlayerId);
    for (let index = 1; index < order.length; index += 1) {
        const candidate = order[index];
        if (!hasExplicitlyPassed(session, candidate)) {
            return candidate;
        }
    }
    return hasExplicitlyPassed(session, fromPlayerId) ? undefined : fromPlayerId;
}

function buildProbeState(
    state: MatchState<SmashUpCore>,
    session: SmashUpReactionSession,
    playerId: PlayerId,
    _now: number,
): MatchState<SmashUpCore> {
    const playerIndex = state.core.turnOrder.indexOf(playerId);

    const stateForResponder = {
        ...state,
        core: {
            ...state.core,
            currentPlayerIndex: playerIndex >= 0 ? playerIndex : state.core.currentPlayerIndex,
        },
    };
    return session.responseWindowType
        ? setSmashUpReactionSession(stateForResponder, {
            ...session,
            activePlayerId: playerId,
        })
        : stateForResponder;
}

function withConsumedSpecialCardUid(
    session: SmashUpReactionSession,
    cardUid: string | undefined,
): SmashUpReactionSession {
    if (!cardUid) return session;
    if (session.consumedSpecialCardUids?.includes(cardUid)) return session;
    return {
        ...session,
        consumedSpecialCardUids: [...(session.consumedSpecialCardUids ?? []), cardUid],
    };
}

function buildReactionActivateSpecialOption(args: {
    sourceType: 'minion' | 'titan' | 'ongoing';
    sourceUid: string;
    sourceDefId: string;
    playerId: PlayerId;
    baseIndex: number;
}): ReactionOption {
    const [option] = buildFieldSourceActionOptions<Extract<ReactionChoiceValue, { kind: 'activate_special' }>>(
        {
            type: args.sourceType,
            uid: args.sourceUid,
            defId: args.sourceDefId,
            baseIndex: args.baseIndex,
            label: `${getCardDef(args.sourceDefId)?.name ?? args.sourceDefId} 特殊能力`,
            labelKey: 'ui.reaction_choose_activate_special',
        },
        {
            kind: 'activate_special',
            playerId: args.playerId,
            ...(args.sourceType === 'minion' ? { minionUid: args.sourceUid }
                : args.sourceType === 'ongoing' ? { ongoingCardUid: args.sourceUid } : { titanUid: args.sourceUid }),
            baseIndex: args.baseIndex,
        },
    );

    return {
        id: option.id,
        label: option.label,
        labelKey: option.labelKey,
        labelParams: {
            name: buildReactionSourceNameLabel(args.sourceDefId),
        },
        value: option.value,
        displayMode: 'card',
    };
}

function buildReactionActivateHandSpecialOption(args: {
    cardUid: string;
    defId: string;
    playerId: PlayerId;
    baseIndex: number;
}): ReactionOption {
    const cardName = getCardDef(args.defId)?.name ?? args.defId;
    return {
        id: `activate_special:hand:${args.cardUid}:${args.baseIndex}`,
        label: `${cardName} 特殊能力`,
        labelKey: 'ui.reaction_choose_activate_special',
        labelParams: { name: buildReactionSourceNameLabel(args.defId) },
        value: {
            kind: 'activate_special',
            playerId: args.playerId,
            handCardUid: args.cardUid,
            baseIndex: args.baseIndex,
        },
        displayMode: 'button',
    };
}

function buildPlayableCardOptions(
    state: MatchState<SmashUpCore>,
    session: SmashUpReactionSession,
    playerId: PlayerId,
    now: number,
): ReactionOption[] {
    if (!session.responseWindowType) return [];
    const player = state.core.players[playerId];
    if (!player) return [];

    const eligibleBaseIndices = getManualSpecialScoringBaseIndices(state);
    const probeState = buildProbeState(state, session, playerId, now);
    const validationOptions = { actualTurnPlayerId: state.core.turnOrder[state.core.currentPlayerIndex] };
    const options: ReactionOption[] = [];

    for (const card of player.hand) {
        if (session.consumedSpecialCardUids?.includes(card.uid)) continue;
        for (const targetBaseIndex of eligibleBaseIndices) {
            const def = getCardDef(card.defId);
            const targetBaseName = getReactionBaseDisplayName(probeState.core, targetBaseIndex);
            const targetBaseNameLabel = getReactionBaseNameLabel(probeState.core, targetBaseIndex);
            if (card.type === 'action') {
                const handSpecialValidation = validate(probeState, {
                    type: SU_COMMANDS.ACTIVATE_SPECIAL,
                    playerId,
                    payload: {
                        handCardUid: card.uid,
                        baseIndex: targetBaseIndex,
                    },
                    timestamp: now,
                } as any, validationOptions);
                if (handSpecialValidation.valid) {
                    options.push(buildReactionActivateHandSpecialOption({
                        cardUid: card.uid,
                        defId: card.defId,
                        playerId,
                        baseIndex: targetBaseIndex,
                    }));
                }
            }
            const minionValidation = validate(probeState, {
                type: SU_COMMANDS.PLAY_MINION,
                playerId,
                payload: {
                    cardUid: card.uid,
                    baseIndex: targetBaseIndex,
                },
                timestamp: now,
            } as any, validationOptions);
            if (minionValidation.valid) {
                options.push({
                    id: `play_minion:${card.uid}:${targetBaseIndex}`,
                    label: `${def?.name ?? card.defId} -> ${targetBaseName}`,
                    labelKey: 'ui.reaction_choose_play_to_base',
                    labelParams: {
                        name: buildReactionSourceNameLabel(card.defId),
                        baseName: targetBaseNameLabel,
                    },
                    value: {
                        kind: 'play_minion',
                        playerId,
                        cardUid: card.uid,
                        baseIndex: targetBaseIndex,
                    },
                    displayMode: 'card',
                });
            }

            if (isActionLikeCardDef(def) && getActionPlayTargetMode(def) === 'minion') {
                const targetBase = probeState.core.bases[targetBaseIndex];
                for (const targetMinion of targetBase?.minions ?? []) {
                    const actionValidation = validate(probeState, {
                        type: SU_COMMANDS.PLAY_ACTION,
                        playerId,
                        payload: {
                            cardUid: card.uid,
                            targetBaseIndex,
                            targetMinionUid: targetMinion.uid,
                        },
                        timestamp: now,
                    } as any, validationOptions);
                    if (!actionValidation.valid) continue;

                    const targetDef = getCardDef(targetMinion.defId);
                    options.push({
                        id: `play_action:${card.uid}:${targetBaseIndex}:${targetMinion.uid}`,
                        label: `${def.name ?? card.defId} -> ${targetDef?.name ?? targetMinion.defId}（${targetBaseName}）`,
                        value: {
                            kind: 'play_action',
                            playerId,
                            cardUid: card.uid,
                            targetBaseIndex,
                            targetMinionUid: targetMinion.uid,
                        },
                        displayMode: 'card',
                    });
                }
            } else {
                const actionValidation = validate(probeState, {
                    type: SU_COMMANDS.PLAY_ACTION,
                    playerId,
                    payload: {
                        cardUid: card.uid,
                        targetBaseIndex,
                    },
                    timestamp: now,
                } as any, validationOptions);
                if (actionValidation.valid) {
                    options.push({
                        id: `play_action:${card.uid}:${targetBaseIndex}`,
                        label: `${def?.name ?? card.defId} -> ${targetBaseName}`,
                        labelKey: 'ui.reaction_choose_play_to_base',
                        labelParams: {
                            name: buildReactionSourceNameLabel(card.defId),
                            baseName: targetBaseNameLabel,
                        },
                        value: {
                            kind: 'play_action',
                            playerId,
                            cardUid: card.uid,
                            targetBaseIndex,
                        },
                        displayMode: 'card',
                    });
                }
            }
        }

        const actionValidationWithoutBase = validate(probeState, {
            type: SU_COMMANDS.PLAY_ACTION,
            playerId,
            payload: {
                cardUid: card.uid,
            },
            timestamp: now,
        } as any, validationOptions);
        if (actionValidationWithoutBase.valid) {
            options.push({
                id: `play_action:${card.uid}:none`,
                label: buildReactionSourceNameLabel(card.defId),
                value: {
                    kind: 'play_action',
                    playerId,
                    cardUid: card.uid,
                },
                displayMode: 'card',
            });
        }
    }

    for (const baseIndex of eligibleBaseIndices) {
        const base = state.core.bases[baseIndex];
        if (!base) continue;
        for (const action of base.ongoingActions) {
            if (session.consumedSpecialCardUids?.includes(action.uid)) continue;
            const validation = validate(probeState, {
                type: SU_COMMANDS.ACTIVATE_SPECIAL, playerId,
                payload: { ongoingCardUid: action.uid, baseIndex }, timestamp: now,
            }, validationOptions);
            if (validation.valid) options.push(buildReactionActivateSpecialOption({
                sourceType: 'ongoing', sourceUid: action.uid, sourceDefId: action.defId, playerId, baseIndex,
            }));
        }
        for (const minion of base.minions) {
            if (session.consumedSpecialCardUids?.includes(minion.uid)) continue;
            const validation = validate(probeState, {
                type: SU_COMMANDS.ACTIVATE_SPECIAL,
                playerId,
                payload: {
                    minionUid: minion.uid,
                    baseIndex,
                },
                timestamp: now,
            } as any, validationOptions);
            if (!validation.valid) continue;
            options.push(buildReactionActivateSpecialOption({
                sourceType: 'minion',
                sourceUid: minion.uid,
                sourceDefId: minion.defId,
                playerId,
                baseIndex,
            }));
        }

        for (const titan of state.core.titans ?? []) {
            if (session.consumedSpecialCardUids?.includes(titan.uid)) continue;
            const validation = validate(probeState, {
                type: SU_COMMANDS.ACTIVATE_SPECIAL,
                playerId,
                payload: {
                    titanUid: titan.uid,
                    baseIndex,
                },
                timestamp: now,
            } as any, validationOptions);
            if (!validation.valid) continue;
            options.push(buildReactionActivateSpecialOption({
                sourceType: 'titan',
                sourceUid: titan.uid,
                sourceDefId: titan.defId,
                playerId,
                baseIndex,
            }));
        }
    }

    return options;
}

export function buildReactionOptions(
    state: MatchState<SmashUpCore>,
    session: SmashUpReactionSession,
    now: number,
    random?: RandomFn,
): ReactionOption[] {
    if (session.phase === 'mandatory') {
        return getMandatoryResolutionGroup(state, session, random, now).map(trigger => ({
            id: `trigger:${trigger.id}`,
            label: buildTriggerLabel(trigger),
            value: { kind: 'trigger', triggerId: trigger.id },
            displayMode: 'button',
        }));
    }

    // Optional phase 里若仍残留同 frame 的 mandatory trigger，必须继续暴露它们，
    // 否则 live refresh 会把这类 trigger 误判成 stale，进而被 pass 吃掉。
    const mandatoryOptions: ReactionOption[] = getMandatoryFrameTriggers(state, session.frameId).map(trigger => ({
        id: `trigger:${trigger.id}`,
        label: buildTriggerLabel(trigger),
        value: { kind: 'trigger' as const, triggerId: trigger.id },
        displayMode: 'button' as const,
    }));

    const triggerOptions: ReactionOption[] = getOptionalFrameTriggers(state, session.frameId, session.activePlayerId).map(trigger => ({
        id: `trigger:${trigger.id}`,
        label: buildTriggerLabel(trigger),
        value: { kind: 'trigger' as const, triggerId: trigger.id },
        displayMode: 'button' as const,
    }));

    const cardOptions = buildPlayableCardOptions(state, session, session.activePlayerId, now);
    const hasBoardSpecialOption = cardOptions.some(option => option.value.kind === 'activate_special');
    const earlyCleanupOptions: ReactionOption[] = hasBoardSpecialOption
        ? []
        : getEarlyCleanupSelfRecoveryTriggersForScoreAfter(state, session).map(trigger => ({
            id: `trigger:${trigger.id}`,
            label: buildTriggerLabel(trigger),
            value: { kind: 'trigger' as const, triggerId: trigger.id },
            displayMode: 'button' as const,
        }));
    return dedupeReactionOptions([
        ...earlyCleanupOptions,
        ...mandatoryOptions,
        ...triggerOptions,
        ...cardOptions,
        {
            id: 'pass',
            label: 'Pass',
            labelKey: 'ui.me_first_pass',
            value: { kind: 'pass' as const },
            displayMode: 'button',
        },
    ]);
}

export function hasSmashUpResponderDrivenReactionOptions(
    state: MatchState<SmashUpCore>,
    session: SmashUpReactionSession,
    now: number,
): boolean {
    if (session.phase !== 'optional') {
        return false;
    }
    return buildPlayableCardOptions(state, session, session.activePlayerId, now).length > 0;
}

function isSameReactionChoiceValue(left: ReactionChoiceValue, right: ReactionChoiceValue): boolean {
    if (left.kind !== right.kind) return false;

    switch (left.kind) {
        case 'trigger':
            return left.triggerId === (right as Extract<ReactionChoiceValue, { kind: 'trigger' }>).triggerId;
        case 'play_action':
            return left.playerId === (right as Extract<ReactionChoiceValue, { kind: 'play_action' }>).playerId
                && left.cardUid === (right as Extract<ReactionChoiceValue, { kind: 'play_action' }>).cardUid
                && left.targetBaseIndex === (right as Extract<ReactionChoiceValue, { kind: 'play_action' }>).targetBaseIndex
                && left.targetMinionUid === (right as Extract<ReactionChoiceValue, { kind: 'play_action' }>).targetMinionUid;
        case 'play_minion':
            return left.playerId === (right as Extract<ReactionChoiceValue, { kind: 'play_minion' }>).playerId
                && left.cardUid === (right as Extract<ReactionChoiceValue, { kind: 'play_minion' }>).cardUid
                && left.baseIndex === (right as Extract<ReactionChoiceValue, { kind: 'play_minion' }>).baseIndex;
        case 'activate_special':
            return left.playerId === (right as Extract<ReactionChoiceValue, { kind: 'activate_special' }>).playerId
                && left.baseIndex === (right as Extract<ReactionChoiceValue, { kind: 'activate_special' }>).baseIndex
                && left.ongoingCardUid === (right as Extract<ReactionChoiceValue, { kind: 'activate_special' }>).ongoingCardUid
                && left.minionUid === (right as Extract<ReactionChoiceValue, { kind: 'activate_special' }>).minionUid
                && left.titanUid === (right as Extract<ReactionChoiceValue, { kind: 'activate_special' }>).titanUid
                && left.handCardUid === (right as Extract<ReactionChoiceValue, { kind: 'activate_special' }>).handCardUid;
        case 'pass':
            return true;
        default:
            return false;
    }
}

function dedupeReactionOptions(options: ReactionOption[]): ReactionOption[] {
    const deduped: ReactionOption[] = [];
    for (const option of options) {
        const hasDuplicate = deduped.some((existing) =>
            existing.id === option.id || isSameReactionChoiceValue(existing.value, option.value),
        );
        if (!hasDuplicate) {
            deduped.push(option);
        }
    }
    return deduped;
}

function getTriggerByReactionChoiceValue(
    state: MatchState<SmashUpCore>,
    value: ReactionChoiceValue,
): TriggerInstance | undefined {
    if (value.kind !== 'trigger') return undefined;
    return (state.core.triggerQueue ?? []).find(candidate => candidate.id === value.triggerId);
}

export function resolveLiveSmashUpReactionChoice(
    state: MatchState<SmashUpCore>,
    value: ReactionChoiceValue,
    now: number,
    random?: RandomFn,
): ResolvedSmashUpReactionChoice | undefined {
    let session = getSmashUpReactionSession(state);
    if (!session) return undefined;

    if (value.kind === 'trigger') {
        const trigger = (state.core.triggerQueue ?? []).find(candidate => candidate.id === value.triggerId);
        const triggerFrameId = trigger?.frameId ?? trigger?.id;
        if (trigger && triggerFrameId && triggerFrameId !== session.frameId) {
            session = getReactionSessionForTrigger(state, trigger) ?? session;
        }
    }

    const options = buildReactionOptions(state, session, now, random);
    const matchedOption = options.find(option => isSameReactionChoiceValue(option.value, value));
    if (matchedOption) {
        return {
            session,
            options,
            value: matchedOption.value,
            wasStale: false,
        };
    }

    const passOption = options.find(option => option.value.kind === 'pass');
    return {
        session,
        options,
        value: session.phase === 'optional' && passOption
            ? passOption.value
            : value,
        wasStale: true,
    };
}

function executeQueuedTrigger(
    state: MatchState<SmashUpCore>,
    trigger: TriggerInstance,
    random: RandomFn,
    now: number,
    options?: AdvanceSmashUpReactionOptions,
): { state: MatchState<SmashUpCore>; events: SmashUpEvent[] } {
    const runtimeSharedState = getQueuedTriggerRuntimeSharedState(trigger.frameId, trigger.id);
    const beforeInteractionIds = trigger.actionEffectOrigin ? actionInteractionIds(state) : undefined;
    // queued trigger 的归属/响应顺序继续看 ownerPlayerId，但 callback 里的 ctx.playerId
    // 必须恢复为原始事件玩家；来源控制者语义通过 sourceControllerId/sourceHostController 另传。
    const runtimePlayerId = trigger.eventPlayerId ?? trigger.ownerPlayerId;
    const consumed: TriggerConsumedEvent = {
        type: SU_EVENTS.TRIGGER_CONSUMED,
        payload: { triggerId: trigger.id },
        timestamp: now,
    };
    const baseState = state;
    const result = executeTriggerProgramExecutor(trigger.timing, trigger.sourceDefId, {
        state: state.core,
        matchState: baseState,
        timing: trigger.timing,
        sourceDefId: trigger.sourceDefId,
        frameId: trigger.frameId,
        sourceEventId: trigger.sourceEventId,
        sourceCardUid: trigger.sourceCardUid,
        sourceBaseIndex: trigger.sourceBaseIndex,
        sourceControllerId: trigger.sourceControllerId,
        triggerBaseControllersAtTrigger: trigger.triggerBaseControllersAtTrigger,
        playerId: runtimePlayerId,
        baseIndex: trigger.baseIndex,
        moveFromBaseIndex: trigger.moveFromBaseIndex,
        moveToBaseIndex: trigger.moveToBaseIndex,
        simultaneousMoveBatchMinionUids: trigger.simultaneousMoveBatchMinionUids
            ? [...trigger.simultaneousMoveBatchMinionUids]
            : undefined,
        destroyBatch: trigger.destroyBatch ? { id: trigger.destroyBatch.id, memberUids: [...trigger.destroyBatch.memberUids] } : undefined,
        duel: trigger.duel ? structuredClone(trigger.duel) : undefined,
        duelSourceId: trigger.duelSourceId,
        duelOutcome: trigger.duelOutcome,
        duelChallenger: trigger.duelChallenger ? structuredClone(trigger.duelChallenger) : undefined,
        duelChallenged: trigger.duelChallenged ? structuredClone(trigger.duelChallenged) : undefined,
        duelWinner: trigger.duelWinner ? structuredClone(trigger.duelWinner) : undefined,
        duelLoser: trigger.duelLoser ? structuredClone(trigger.duelLoser) : undefined,
        duelTie: trigger.duelTie,
        rankings: trigger.rankings ? structuredClone(trigger.rankings) : undefined,
        triggerMinionUid: trigger.triggerMinionUid,
        triggerMinionDefId: trigger.triggerMinionDefId,
        triggerMinionPower: trigger.triggerMinionPower,
        destroyedMonsterUid: trigger.destroyedMonsterUid,
        destroyedMonsterDefId: trigger.destroyedMonsterDefId,
        destroyedMonsterPower: trigger.destroyedMonsterPower,
        triggerMinionFromDeck: trigger.triggerMinionFromDeck,
        triggerCardUid: trigger.triggerCardUid,
        triggerCardDefId: trigger.triggerCardDefId,
        triggerCardOwnerId: trigger.triggerCardOwnerId,
        triggerCardKind: trigger.triggerCardKind,
        transferredCardUid: trigger.transferredCardUid,
        transferredCardDefId: trigger.transferredCardDefId,
        transferredCardOwnerId: trigger.transferredCardOwnerId,
        transferredFromPlayerId: trigger.transferredFromPlayerId,
        transferredToPlayerId: trigger.transferredToPlayerId,
        discardedCards: trigger.discardedCards ? structuredClone(trigger.discardedCards) : undefined,
        discardedFromZone: trigger.discardedFromZone,
        destroyerId: trigger.destroyerId,
        controllerId: trigger.controllerId,
        triggerMinion: trigger.lkiMinion
            ? {
                uid: trigger.lkiMinion.uid,
                defId: trigger.lkiMinion.defId,
                owner: trigger.lkiMinion.owner,
                controller: trigger.lkiMinion.controller,
                basePower: trigger.lkiMinion.basePower,
                powerCounters: trigger.lkiMinion.powerCounters,
                powerModifier: trigger.lkiMinion.powerModifier,
                tempPowerModifier: trigger.lkiMinion.tempPowerModifier,
                talentUsed: false,
                attachedActions: trigger.lkiMinion.attachedActions?.map(action => ({
                    uid: action.uid,
                    defId: action.defId,
                    ownerId: action.ownerId,
                    metadata: action.metadata ? structuredClone(action.metadata) : undefined,
                })) ?? (() => {
                    const matchingSourceDefCount = (trigger.lkiMinion.attachedActionDefIds ?? [])
                        .filter(defId => defId === trigger.sourceDefId)
                        .length;
                    return (trigger.lkiMinion.attachedActionDefIds ?? []).map((defId, index) => ({
                        uid: defId === trigger.sourceDefId && trigger.sourceCardUid && matchingSourceDefCount === 1
                            ? trigger.sourceCardUid
                            : `${defId}:lki:${index}`,
                        defId,
                        ownerId: defId === trigger.sourceDefId && matchingSourceDefCount === 1
                            ? (trigger.sourceOwnerPlayerId ?? trigger.sourceControllerId ?? trigger.ownerPlayerId)
                            : (trigger.sourceControllerId ?? trigger.ownerPlayerId),
                    }));
                })(),
                metadata: trigger.lkiMinion.metadata ? structuredClone(trigger.lkiMinion.metadata) : undefined,
            }
            : undefined,
        reason: trigger.reason,
        affectType: trigger.affectType,
        counterChangeKind: trigger.counterChangeKind,
        counterDelta: trigger.counterDelta,
        affectEvent: trigger.affectEvent ? structuredClone(trigger.affectEvent) : undefined,
        affectBatchTargets: trigger.affectBatchTargets ? structuredClone(trigger.affectBatchTargets) : undefined,
        actionTargetBaseIndex: trigger.actionTargetBaseIndex,
        actionTargetType: trigger.actionTargetType,
        actionTargetMinionUid: trigger.actionTargetMinionUid,
        actionDestinationOverride: trigger.actionDestinationOverride,
        actionPlayOrdinal: trigger.actionPlayOrdinal,
        storedCardUid: trigger.storedCardUid,
        stasisCounterDelta: trigger.stasisCounterDelta,
        buriedCardUid: trigger.buriedCardUid,
        buriedCardDefId: trigger.buriedCardDefId,
        buriedCardControllerId: trigger.buriedCardControllerId,
        buriedFrom: trigger.buriedFrom,
        inspectionCards: trigger.inspectionCards ? structuredClone(trigger.inspectionCards) : undefined,
        inspectionZone: trigger.inspectionZone,
        inspectionTargetPlayerIds: trigger.inspectionTargetPlayerIds ? structuredClone(trigger.inspectionTargetPlayerIds) : undefined,
        inspectionCausePlayerId: trigger.inspectionCausePlayerId,
        triggerSharedState: runtimeSharedState,
        random,
        now,
    } as any);

    const triggerEvents = Array.isArray(result) ? result : result.events;
    const nextState = !Array.isArray(result) && result.matchState
        ? {
            ...result.matchState,
            core: state.core,
        }
        : baseState;
    const marked = trigger.actionEffectOrigin && beforeInteractionIds
        ? markActionResolutionResult(beforeInteractionIds, nextState, triggerEvents, trigger.actionEffectOrigin)
        : { state: nextState, events: triggerEvents };
    const postProcessed = applyReactionPostProcessing(
        {
            ...marked.state,
            core: state.core,
        },
        marked.events,
        random,
        {
            recordImmediateStartTurnProcessedMinionUids: true,
            skipReactionQueueResolution: true,
            materializeDomainEvents: options?.materializeDomainEvents,
        },
    );
    const frameId = trigger.frameId ?? trigger.id;
    const processedEvents = [consumed, ...postProcessed.events];
    const stateAfterConsumedTrigger = markConsumedTriggersInSession(
        postProcessed.state,
        state,
        frameId,
        processedEvents,
    );
    const hasRemainingFrameTriggers = hasRemainingFrameTriggersAfterEvents(
        stateAfterConsumedTrigger,
        frameId,
        processedEvents,
    );
    if (!hasRemainingFrameTriggers) {
        clearQueuedTriggerRuntimeSharedState(trigger.frameId, trigger.id);
    }
    return {
        state: stateAfterConsumedTrigger,
        events: processedEvents,
    };
}

function applyReactionPostProcessing(
    state: MatchState<SmashUpCore>,
    rawEvents: SmashUpEvent[],
    random: RandomFn,
    options?: ReactionPostProcessingOptions,
): { state: MatchState<SmashUpCore>; events: SmashUpEvent[] } {
    const postProcessorOptions = options
        ? {
            skipImmediateStartTurnMinionTriggers: options.skipImmediateStartTurnMinionTriggers,
            recordImmediateStartTurnProcessedMinionUids: options.recordImmediateStartTurnProcessedMinionUids,
            skipReactionQueueResolution: options.skipReactionQueueResolution,
        }
        : undefined;
    const postProcessed = reactionPostProcessor
        ? reactionPostProcessor(
            state.core,
            rawEvents,
            random,
            state,
            postProcessorOptions,
        )
        : {
            events: rawEvents,
            matchState: state,
        };

    const processedEvents = postProcessed.events;
    const nextState = postProcessed.matchState ?? state;
    const baseCore = options?.materializeDomainEvents === false
        ? state.core
        : nextState.core;
    return {
        state: {
            ...nextState,
            core: baseCore,
        },
        events: processedEvents,
    };
}

function executeReactionCommand(
    state: MatchState<SmashUpCore>,
    session: SmashUpReactionSession,
    value: Extract<ReactionChoiceValue, { kind: 'play_action' | 'play_minion' | 'activate_special' }>,
    random: RandomFn,
    now: number,
    options?: AdvanceSmashUpReactionOptions,
): { state: MatchState<SmashUpCore>; events: SmashUpEvent[] } {
    const originalCurrentPlayerIndex = state.core.currentPlayerIndex;
    const probeState = buildProbeState(state, session, value.playerId, now);

    const command = value.kind === 'play_action'
        ? {
            type: SU_COMMANDS.PLAY_ACTION,
            playerId: value.playerId,
            payload: {
                cardUid: value.cardUid,
                ...(value.targetBaseIndex !== undefined ? { targetBaseIndex: value.targetBaseIndex } : {}),
                ...(value.targetMinionUid ? { targetMinionUid: value.targetMinionUid } : {}),
            },
            timestamp: now,
        }
        : value.kind === 'play_minion'
            ? {
                type: SU_COMMANDS.PLAY_MINION,
                playerId: value.playerId,
                payload: {
                    cardUid: value.cardUid,
                    baseIndex: value.baseIndex,
                },
                timestamp: now,
            }
            : {
                type: SU_COMMANDS.ACTIVATE_SPECIAL,
                playerId: value.playerId,
                payload: {
                    ...(value.ongoingCardUid ? { ongoingCardUid: value.ongoingCardUid } : {}),
                    ...(value.minionUid ? { minionUid: value.minionUid } : {}),
                    ...(value.titanUid ? { titanUid: value.titanUid } : {}),
                    ...(value.handCardUid ? { handCardUid: value.handCardUid } : {}),
                    baseIndex: value.baseIndex,
                },
                timestamp: now,
            };

    const validation = validate(probeState, command as any, {
        actualTurnPlayerId: state.core.turnOrder[originalCurrentPlayerIndex],
    });
    if (!validation.valid) {
        return { state, events: [] };
    }

    const executionState: MatchState<SmashUpCore> = {
        ...probeState,
        sys: {
            ...probeState.sys,
            interaction: probeState.sys.interaction
                ? {
                    ...probeState.sys.interaction,
                    current: undefined,
                }
                : probeState.sys.interaction,
        } as typeof probeState.sys,
    };
    const rawEvents = execute(executionState, command as any, random);
    const postProcessed = applyReactionPostProcessing(executionState, rawEvents, random, {
        skipReactionQueueResolution: true,
        materializeDomainEvents: options?.materializeDomainEvents,
    });
    let cleanedState = postProcessed.state;
    const materializedEvents = [...postProcessed.events];
    if (options?.materializeDomainEvents !== false) {
        for (let index = 0; index < materializedEvents.length; index++) {
            const event = materializedEvents[index];
            if (!isAbilityRuntimeContinuationEvent(event)) continue;
            const resumed = resumeAbilityRuntimeContinuationEvent(cleanedState, event, random);
            if (!resumed) continue;
            const continued = applyReactionPostProcessing(resumed.state, resumed.events, random, {
                skipReactionQueueResolution: true,
            });
            cleanedState = continued.state;
            materializedEvents.push(...continued.events);
        }
    }
    const replacementBaseDefId = getDeferredReplacementBaseDefIdFromBaseDeckReorderEvents(materializedEvents);
    if (replacementBaseDefId) {
        cleanedState = replaceDeferredPostScoringReplacementBase(cleanedState, replacementBaseDefId);
    }

    const resultCore = options?.materializeDomainEvents === false
        ? state.core
        : cleanedState.core.currentPlayerIndex === originalCurrentPlayerIndex
            ? cleanedState.core
            : {
                ...cleanedState.core,
                currentPlayerIndex: originalCurrentPlayerIndex,
            };

    return {
        state: {
            ...cleanedState,
            core: resultCore,
        },
        events: materializedEvents,
    };
}

function buildReactionInteraction(
    state: MatchState<SmashUpCore>,
    session: SmashUpReactionSession,
    now: number,
    random: RandomFn,
) {
    const initialOptions = buildReactionOptions(state, session, now, random);
    const interaction = createSmashUpReactionChoiceInteraction({
        state,
        session,
        now,
        options: initialOptions,
        refresh: (latestState) => {
            const matchState = latestState as MatchState<SmashUpCore>;
            const latestSession = getSmashUpReactionSession(matchState);
            if (!latestSession) return undefined;
            const latestNow = matchState.core.turnNumber ?? now;
            return {
                session: latestSession,
                options: buildReactionOptions(matchState, latestSession, latestNow),
            };
        },
    });
    const leadingTriggerId = initialOptions[0]?.value.kind === 'trigger'
        ? initialOptions[0].value.triggerId
        : undefined;
    const leadingTrigger = leadingTriggerId
        ? (state.core.triggerQueue ?? []).find(trigger => trigger.id === leadingTriggerId)
        : undefined;
    if (
        leadingTrigger
        && isEarlyScoringCleanupSelfRecoveryTrigger(leadingTrigger)
        && leadingTrigger.frameId
        && leadingTrigger.frameId !== session.frameId
    ) {
        interaction.resolutionFrameId = leadingTrigger.frameId;
    }
    return interaction;
}

registerAbilityRuntimePrompt('smashup_reaction_choose', (state, _playerId, value, _interactionData, random, timestamp) => {
    return resolveSmashUpReactionChoice(
        state,
        random,
        timestamp,
        (value ?? { kind: 'pass' }) as ReactionChoiceValue,
        { materializeDomainEvents: false },
    );
});

function continueSuspendedReactionIfNeeded(
    state: MatchState<SmashUpCore>,
    random: RandomFn,
    now: number,
    options?: AdvanceSmashUpReactionOptions,
): { state: MatchState<SmashUpCore>; events: SmashUpEvent[] } | undefined {
    if (getSmashUpReactionSession(state)) return undefined;
    const session = getReactionSessionFromFrame(state);
    if (!session) return undefined;
    const resumedState = setSmashUpReactionSession(state, session);
    return advanceSmashUpReactionSession(resumedState, random, now, options);
}

function autoAdvanceOptionalWithoutChoices(
    state: MatchState<SmashUpCore>,
    session: SmashUpReactionSession,
    now: number,
): { state: MatchState<SmashUpCore>; events: SmashUpEvent[] } {
    let currentState = state;
    let currentSession = session;
    const events: SmashUpEvent[] = [];
    const playerCount = currentState.core.turnOrder.length;

    while (true) {
        if (hasExplicitlyPassed(currentSession, currentSession.activePlayerId)) {
            const nextActivePlayerId = getNextUnpassedResponder(
                currentState.core,
                currentSession,
                currentSession.activePlayerId,
            );
            if (!nextActivePlayerId) {
                const completed = completeReactionFrameAfterPass(currentState, currentSession, now);
                events.push(...completed.events);
                return { state: completed.state, events };
            }
            currentSession = {
                ...currentSession,
                activePlayerId: nextActivePlayerId,
            };
            currentState = setSmashUpReactionSession(currentState, currentSession);
            continue;
        }

        const reactionOptions = buildReactionOptions(currentState, currentSession, now);
        const nonPassOptions = reactionOptions.filter(option => option.id !== 'pass');
        if (nonPassOptions.length > 0) {
            return { state: setSmashUpReactionSession(currentState, currentSession), events };
        }

        const nextPassCount = currentSession.consecutivePasses + 1;
        if (nextPassCount >= playerCount) {
            const completed = completeReactionFrameAfterPass(currentState, currentSession, now);
            events.push(...completed.events);
            return { state: completed.state, events };
        }

        currentSession = {
            ...currentSession,
            activePlayerId: nextClockwisePlayer(currentState.core, currentSession.activePlayerId),
            consecutivePasses: nextPassCount,
        };
        currentState = setSmashUpReactionSession(currentState, currentSession);
    }
}

function createSessionFromPendingFrame(
    state: MatchState<SmashUpCore>,
    actionInstanceId?: string,
): MatchState<SmashUpCore> {
    const pending = (state.core.triggerQueue ?? []).filter(trigger => !isActionTriggerWaitingForBody(state, trigger)
        && (!actionInstanceId || trigger.actionEffectOrigin?.instanceId === actionInstanceId));
    if (pending.length === 0) return state;
    const earliest = pending[0];
    const actionOriginId = actionInstanceId ?? earliest.actionEffectOrigin?.instanceId;
    // 同一行动正文产生的不同触发帧属于同一结算机会：先处理强制触发，再开放可选触发。
    const first = actionOriginId
        ? pending.find(trigger => trigger.actionEffectOrigin?.instanceId === actionOriginId
            && getTriggerResolutionClass(trigger) === 'mandatory') ?? earliest
        : earliest;
    const frameId = first.frameId ?? first.id;
    const frameTriggers = getSessionFrameTriggers(state, frameId);
    if (frameTriggers.length === 0) return state;
    const currentPlayerId = getCurrentPlayerId(state.core);
    const phase: SmashUpReactionPhase = frameTriggers.some(
        trigger => getTriggerResolutionClass(trigger) === 'mandatory',
    )
        ? 'mandatory'
        : 'optional';
    const inferredContext = inferSessionFrameContext(frameId);
    return startSmashUpReactionSession(state, {
        frameId,
        frameKind: inferredContext.frameKind,
        currentPlayerId,
        activePlayerId: currentPlayerId,
        phase,
        sourceBaseIndex: first.baseIndex ?? first.sourceBaseIndex,
        responseWindowType: inferredContext.responseWindowType,
    });
}

export function advanceSmashUpReactionSession(
    state: MatchState<SmashUpCore>,
    random: RandomFn,
    now: number,
    options?: AdvanceSmashUpReactionOptions,
): { state: MatchState<SmashUpCore>; events: SmashUpEvent[] } | undefined {
    if (state.sys.interaction?.current) return undefined;

    let currentState = state;
    const emittedEvents: SmashUpEvent[] = [];
    let session = getSmashUpReactionSession(currentState);

    if (!session) {
        const resumed = continueSuspendedReactionIfNeeded(currentState, random, now, options);
        if (resumed) return resumed;

        currentState = createSessionFromPendingFrame(currentState);
        session = getSmashUpReactionSession(currentState);
        if (!session) return undefined;
    }

    // 响应窗口被子事务挂起时仍可作为规则上下文读取，但不能提前推进或关闭。
    if (currentState.sys.resolution?.frames.some(frame => frame.parentFrameId === session!.frameId)) {
        // 子行动正文结束后，该行动产生的触发必须在子事务内结算，
        // 才能让子行动归位并恢复被挂起的父响应窗口。
        const active = getActiveResolutionFrame(currentState);
        if (active?.kind !== 'smashup-action-resolution') return undefined;
        let ancestorId = active.parentFrameId;
        const visited = new Set<string>();
        while (ancestorId && ancestorId !== session.frameId) {
            if (visited.has(ancestorId)) throw new Error(`响应事务父链存在循环: ${ancestorId}`);
            visited.add(ancestorId);
            ancestorId = getResolutionFrameById(currentState, ancestorId)?.parentFrameId;
        }
        if (ancestorId !== session.frameId) return undefined;
        const nested = createSessionFromPendingFrame(currentState, active.id);
        const nestedSession = getSmashUpReactionSession(nested);
        if (!nestedSession || nestedSession.frameId === session.frameId) return undefined;
        currentState = nested;
        session = nestedSession;
    }

    const normalizedSession = normalizeReactionSessionPlayers(currentState, session);
    if (
        normalizedSession.currentPlayerId !== session.currentPlayerId
        || normalizedSession.activePlayerId !== session.activePlayerId
    ) {
        currentState = setSmashUpReactionSession(currentState, normalizedSession);
        session = getSmashUpReactionSession(currentState) ?? normalizedSession;
    }

    const pruned = pruneUnavailableScoringFrameTriggers(currentState, session, now);
    if (pruned.events.length > 0) {
        currentState = pruned.state;
        emittedEvents.push(...pruned.events);
        session = getSmashUpReactionSession(currentState) ?? session;
        if (hasDomainEvents(emittedEvents)) {
            return {
                state: currentState,
                events: emittedEvents,
            };
        }
    }

    if (session.phase === 'mandatory') {
        const mandatoryTriggers = getMandatoryFrameTriggers(currentState, session.frameId);
        if (mandatoryTriggers.length === 0) {
            currentState = setSmashUpReactionSession(currentState, {
                ...session,
                phase: 'optional',
                activePlayerId: session.currentPlayerId,
                consecutivePasses: 0,
                passedPlayerIds: [],
            });
            session = getSmashUpReactionSession(currentState)!;
        }
    }

    if (session.phase === 'optional') {
        const autoAdvanced = autoAdvanceOptionalWithoutChoices(currentState, session, now);
        currentState = autoAdvanced.state;
        if (autoAdvanced.events.length > 0) {
            emittedEvents.push(...autoAdvanced.events);
            return {
                state: currentState,
                events: emittedEvents,
            };
        }
        session = getSmashUpReactionSession(currentState);
        if (!session) {
            const resumed = continueSuspendedReactionIfNeeded(currentState, random, now, options);
            if (resumed) return resumed;

            // 若刚结束的 session 属于“空 frame”（例如 resumed session 的 frameId 已无匹配 trigger），
            // 但队列里还有其他 frame 的 pending triggers，则在同一次调用里直接启动下一帧。
            const restarted = createSessionFromPendingFrame(currentState);
            const restartedSession = getSmashUpReactionSession(restarted);
            if (!restartedSession) {
                return { state: currentState, events: emittedEvents };
            }
            currentState = restarted;
            session = restartedSession;
        }
    }

    session = getSmashUpReactionSession(currentState);
    if (!session) return undefined;

    const reactionOptions = buildReactionOptions(currentState, session, now, random);
    const nonPassOptions = reactionOptions.filter(option => option.id !== 'pass');
    if (session.phase === 'mandatory' && nonPassOptions.length === 0) {
        const optionalState = setSmashUpReactionSession(currentState, {
            ...session,
            phase: 'optional',
            activePlayerId: session.currentPlayerId,
            consecutivePasses: 0,
            passedPlayerIds: [],
        });
        const continued = advanceSmashUpReactionSession(optionalState, random, now, options);
        const result = continued
            ? {
                state: continued.state,
                events: [...emittedEvents, ...continued.events],
            }
            : {
                state: optionalState,
                events: emittedEvents,
            };
        return result;
    }
    if (session.phase === 'optional' && nonPassOptions.length === 0) {
        const autoAdvanced = autoAdvanceOptionalWithoutChoices(currentState, session, now);
        const autoAdvancedState = autoAdvanced.state;
        if (autoAdvanced.events.length > 0) {
            return {
                state: autoAdvancedState,
                events: [...emittedEvents, ...autoAdvanced.events],
            };
        }
        const autoAdvancedSession = getSmashUpReactionSession(autoAdvancedState);
        if (!autoAdvancedSession) {
            const resumed = continueSuspendedReactionIfNeeded(autoAdvancedState, random, now, options);
            return resumed ?? {
                state: autoAdvancedState,
                events: emittedEvents,
            };
        }
        currentState = autoAdvancedState;
        session = autoAdvancedSession;
    }
    if (session.phase === 'mandatory' && nonPassOptions.length === 1) {
        const resolved = resolveSmashUpReactionChoice(currentState, random, now, nonPassOptions[0].value, options);
        return {
            state: resolved.state,
            events: [...emittedEvents, ...resolved.events],
        };
    }
    const interaction = buildReactionInteraction(currentState, session, now, random);
    return {
        state: queueInteraction(currentState, interaction),
        events: emittedEvents,
    };
}

export function resolveSmashUpReactionChoice(
    state: MatchState<SmashUpCore>,
    random: RandomFn,
    now: number,
    value: ReactionChoiceValue,
    options?: AdvanceSmashUpReactionOptions,
): { state: MatchState<SmashUpCore>; events: SmashUpEvent[] } {
    const resolvedChoice = resolveLiveSmashUpReactionChoice(state, value, now, random);
    if (!resolvedChoice) return { state, events: [] };
    const { session, value: liveValue, wasStale } = resolvedChoice;
    const originInteractionSourceId = state.sys.interaction?.current
        ? ((state.sys.interaction.current.data ?? {}) as { sourceId?: string }).sourceId
        : undefined;
    const stateAfterOriginInteraction = originInteractionSourceId === 'smashup_reaction_choose'
        ? resolveInteraction(state)
        : state;

    if (wasStale) {
        const refreshed = advanceSmashUpReactionSession(stateAfterOriginInteraction, random, now, options);
        return refreshed ?? { state: stateAfterOriginInteraction, events: [] };
    }

    if (liveValue.kind === 'pass') {
        const passedSession = markPlayerPassed(session, session.activePlayerId);
        const nextPassCount = passedSession.consecutivePasses + 1;
        const nextActivePlayerId = getNextUnpassedResponder(stateAfterOriginInteraction.core, passedSession, session.activePlayerId);
        if (!nextActivePlayerId || nextPassCount >= state.core.turnOrder.length) {
            const completed = completeReactionFrameAfterPass(stateAfterOriginInteraction, session, now);
            if (completed.events.length > 0) return completed;
            const resumed = continueSuspendedReactionIfNeeded(completed.state, random, now, options);
            const result = resumed
                ? { state: resumed.state, events: [...completed.events, ...resumed.events] }
                : completed;
            return result;
        }
        const advancedState = setSmashUpReactionSession(stateAfterOriginInteraction, {
            ...passedSession,
            activePlayerId: nextActivePlayerId,
            consecutivePasses: nextPassCount,
        });
        if (options?.stopAfterExplicitPass) {
            return { state: advancedState, events: [] };
        }
        const continued = advanceSmashUpReactionSession(advancedState, random, now, options);
        return continued ?? { state: advancedState, events: [] };
    }

    const baseContinuationSession: SmashUpReactionSession = session.phase === 'mandatory'
        ? session
        : {
            ...session,
            activePlayerId: getNextUnpassedResponder(state.core, session, session.activePlayerId)
                ?? session.activePlayerId,
            consecutivePasses: 0,
            passedPlayerIds: session.responseWindowType ? (session.passedPlayerIds ?? []) : [],
        };
    const continuationSession = liveValue.kind === 'activate_special'
        ? withConsumedSpecialCardUid(baseContinuationSession, liveValue.minionUid ?? liveValue.ongoingCardUid ?? liveValue.titanUid ?? liveValue.handCardUid)
        : baseContinuationSession;

    const workingState = stateAfterOriginInteraction;

    let result: { state: MatchState<SmashUpCore>; events: SmashUpEvent[] };
    if (liveValue.kind === 'trigger') {
        const trigger = (workingState.core.triggerQueue ?? []).find(candidate => candidate.id === liveValue.triggerId);
        if (!trigger) {
            return { state, events: [] };
        }
        result = executeQueuedTrigger(workingState, trigger, random, now, options);
    } else {
        result = executeReactionCommand(workingState, session, liveValue, random, now, options);
    }

    const continuationSessionWithConsumption = preserveConsumedTriggersFromState(continuationSession, result.state);
    const resultSession = getSmashUpReactionSession(result.state);
    if (resultSession && resultSession.frameId !== session.frameId) {
        return result;
    }
    const producedDomainEvents = hasDomainEvents(result.events);
    if (result.state.sys.resolution?.frames.some(frame => frame.parentFrameId === session.frameId)) {
        // 响应打出的行动仍归该响应帧所有；先保存让过/消耗状态，保留活动子帧。
        const parked = upsertResolutionFrame(result.state,
            buildReactionResolutionFrame(result.state, continuationSessionWithConsumption));
        return { state: parked, events: result.events };
    }
    if (producedDomainEvents) {
        let suspendedState = promoteQueuedFollowupAfterReactionChoice(result.state);
        const suspendedInteraction = suspendedState.sys.interaction?.current;
        const suspendedInteractionSourceId = getInteractionSourceId(suspendedInteraction);
        const hasRemainingFrameTriggers = hasRemainingFrameTriggersAfterEvents(state, session.frameId, result.events);

        if (!suspendedInteraction) {
            suspendedState = setSmashUpReactionSession(suspendedState, continuationSessionWithConsumption);
            if (!hasRemainingFrameTriggers) {
                result.events.push(...reactionFrameClosedFact(suspendedState, session.frameId, now));
                suspendedState = completeResolutionFrame(clearSmashUpReactionSession(suspendedState), session.frameId);
            } else if (options?.materializeDomainEvents !== false) {
                const continued = advanceSmashUpReactionSession(suspendedState, random, now, options);
                if (continued) {
                    return {
                        state: continued.state,
                        events: [...result.events, ...continued.events],
                    };
                }
            }
        } else if (suspendedInteractionSourceId !== 'smashup_reaction_choose') {
            const parkedState = continuationSessionWithConsumption === session
                ? suspendedState
                : setSmashUpReactionSession(suspendedState, continuationSessionWithConsumption);
            suspendedState = clearSmashUpReactionSession(parkedState);
        } else if (originInteractionSourceId === 'smashup_reaction_choose') {
            suspendedState = clearSmashUpReactionSession(suspendedState);
            if (!hasRemainingFrameTriggers) {
                result.events.push(...reactionFrameClosedFact(suspendedState, session.frameId, now));
                suspendedState = completeResolutionFrame(suspendedState, session.frameId);
            }
        }

        return {
            state: suspendedState,
            events: result.events,
        };
    }

    const continuationBaseState = originInteractionSourceId === 'smashup_reaction_choose' && producedDomainEvents
        ? clearSmashUpReactionSession(result.state)
        : result.state;

    const currentInteraction = continuationBaseState.sys.interaction?.current;
    const currentInteractionSourceId = getInteractionSourceId(currentInteraction);
    if (currentInteraction) {
        const queuedFollowup = currentInteractionSourceId === 'smashup_reaction_choose'
            ? continuationBaseState.sys.interaction?.queue?.[0]
            : undefined;
        const queuedFollowupSourceId = getInteractionSourceId(queuedFollowup);
        if (queuedFollowup && queuedFollowupSourceId && queuedFollowupSourceId !== 'smashup_reaction_choose') {
            const promotedState = resolveInteraction(continuationBaseState);
            const parkedState = continuationSessionWithConsumption === session
                ? promotedState
                : setSmashUpReactionSession(promotedState, continuationSessionWithConsumption);
            return {
                ...result,
                state: clearSmashUpReactionSession(parkedState),
            };
        }
        if (currentInteractionSourceId === 'smashup_reaction_choose') {
            if (originInteractionSourceId === 'smashup_reaction_choose' && producedDomainEvents) {
                const remainingMandatoryTriggers = getMandatoryFrameTriggers(continuationBaseState, session.frameId);
                const resumed = remainingMandatoryTriggers.length === 1
                    ? resolveSmashUpReactionChoice(continuationBaseState, random, now, {
                        kind: 'trigger',
                        triggerId: remainingMandatoryTriggers[0].id,
                    }, options)
                    : advanceSmashUpReactionSession(continuationBaseState, random, now, options);
                return resumed?.state.sys.interaction?.current
                    ? {
                        state: resumed.state,
                        events: [...result.events, ...resumed.events],
                    }
                    : {
                        ...result,
                        state: continuationBaseState,
                    };
            }
            return {
                ...result,
                state: continuationBaseState,
            };
        }
        const parkedState = continuationSessionWithConsumption === session
            ? continuationBaseState
            : setSmashUpReactionSession(continuationBaseState, continuationSessionWithConsumption);
        return {
            ...result,
            state: clearSmashUpReactionSession(parkedState),
        };
    }

    const continuedBaseState = setSmashUpReactionSession(continuationBaseState, continuationSessionWithConsumption);
    const continued = advanceSmashUpReactionSession(continuedBaseState, random, now, options);
    const finalResult = continued
        ? { state: continued.state, events: [...result.events, ...continued.events] }
        : { ...result, state: continuedBaseState };
    return finalResult;
}

export function resolveSmashUpReactionPassRequest(
    state: MatchState<SmashUpCore>,
    random: RandomFn,
    now: number,
): { state: MatchState<SmashUpCore>; events: SmashUpEvent[] } {
    const currentInteraction = state.sys.interaction?.current;
    const currentInteractionSourceId = currentInteraction
        ? ((currentInteraction.data ?? {}) as { sourceId?: string }).sourceId
        : undefined;
    const stateWithoutCurrentReactionPrompt = currentInteractionSourceId === 'smashup_reaction_choose'
        ? resolveInteraction(state)
        : state;

    return resolveSmashUpReactionChoice(stateWithoutCurrentReactionPrompt, random, now, { kind: 'pass' }, {
        materializeDomainEvents: false,
        stopAfterExplicitPass: true,
    });
}
