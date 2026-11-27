import type { MatchState, PlayerId, RandomFn } from '../../../engine/types';
import {
    type AbilityContext,
    requireAbilityDefinition,
    resolveAbilityDefinition,
    type RegisteredAbility,
} from './abilityRegistry';
import {
    createAbilityRuntimeContinuation,
    createEffectProgram,
    createSequenceProgram,
    executeAbilityProgram,
    type AbilityProgram,
} from './abilityRuntime';
import { getCardDef } from '../data/cards';
import { SU_EVENTS, type ActionCardDef, type ActiveDuel, type FusionCardDef, type SmashUpCore, type SmashUpEvent } from './types';
import { actionInteractionIds, markActionEffectResult } from './actionEffectProvenance';
import { reduce } from './reduce';

function getPlayedActionDefinition(
    defId: string,
    requirementContext = 'externalActionPlay.appendResolvedActionAbility',
): RegisteredAbility | null {
    const def = getCardDef(defId) as ActionCardDef | FusionCardDef | undefined;
    if (!def) {
        return requireAbilityDefinition(defId, 'onPlay', requirementContext);
    }

    const subtype = def.type === 'fusion' ? def.actionSubtype : def.subtype;

    if (subtype === 'ongoing') {
        return resolveAbilityDefinition(defId, 'onPlay') ?? null;
    }

    if (subtype === 'special') {
        return resolveAbilityDefinition(defId, 'special')
            ?? requireAbilityDefinition(defId, 'onPlay', requirementContext);
    }

    return requireAbilityDefinition(defId, 'onPlay', requirementContext);
}

export interface ExternalActionAbilityContinuationContext {
    matchState?: MatchState<SmashUpCore>;
    random?: RandomFn;
    playerId: PlayerId;
    cardUid: string;
    defId: string;
    actionPlayOrdinal?: number;
    timestamp: number;
    baseIndex?: number;
    targetBaseIndex?: number;
    targetMinionUid?: string;
    handSizeAfterPlay?: number;
    fromDiscard?: boolean;
    fromBuried?: boolean;
    duel?: ActiveDuel;
    afterActionContext?: Record<string, unknown>;
    abilityRequirementContext?: string;
}

interface ExternalActionEmitThenResolveContext extends ExternalActionAbilityContinuationContext {
    actionEvents: SmashUpEvent[];
    nextProgram?: AbilityProgram<ExternalActionAbilityContinuationContext, SmashUpCore, SmashUpEvent>;
}

/** 外部打出的行动正文结束后、外层续接之前，记录该行动实例的完成事实。 */
const completeExternalActionBodyProgram = createEffectProgram<
    ExternalActionAbilityContinuationContext, SmashUpCore, SmashUpEvent
>((context) => {
    if (context.actionPlayOrdinal === undefined || !context.matchState) throw new Error('外部行动完成续接缺少牌局状态或出牌序号');
    const instanceId = `${context.cardUid}:${context.playerId}:${context.timestamp}:${context.actionPlayOrdinal}`;
    const frame = context.matchState.sys.resolution?.frames.find(item => item.id === instanceId);
    if (!frame) return { events: [] };
    if (!Array.isArray(frame.metadata?.actionWork) || !frame.metadata.actionWork.some(item => item.id === 'body')) {
        throw new Error(`外部行动正文未处于待完成状态: ${instanceId}`);
    }
    return { events: [{
        type: SU_EVENTS.ACTION_RESOLUTION_WORK_UPDATED,
        payload: { instanceId,
            opened: [], completed: ['body'] },
        timestamp: context.timestamp,
    }] };
}, { stableId: 'smashup:external-ongoing-body-completed:v1' });

const resolveExternalActionAbilityAfterEventsProgram = createEffectProgram<
    ExternalActionAbilityContinuationContext,
    SmashUpCore,
    SmashUpEvent
>((context) => {
    if (!context.matchState) {
        throw new Error('externalActionPlay continuation 缺少正式 matchState');
    }
    if (!context.random) {
        throw new Error('externalActionPlay continuation 缺少随机源');
    }

    const definition = getPlayedActionDefinition(context.defId, context.abilityRequirementContext);
    if (!definition) return [];

    const baseIndex = context.baseIndex ?? context.targetBaseIndex ?? 0;
    const abilityCtx: AbilityContext = {
        state: context.matchState.core,
        matchState: context.matchState,
        playerId: context.playerId,
        cardUid: context.cardUid,
        defId: context.defId,
        actionPlayOrdinal: context.actionPlayOrdinal,
        baseIndex,
        targetBaseIndex: context.targetBaseIndex,
        targetMinionUid: context.targetMinionUid,
        duel: context.duel,
        random: context.random,
        now: context.timestamp,
        handSizeAfterPlay: context.handSizeAfterPlay
            ?? (context.matchState.core.players[context.playerId]?.hand.length ?? 0),
        fromDiscard: context.fromDiscard === true,
        fromBuried: context.fromBuried === true,
    };
    const beforeIds = actionInteractionIds(context.matchState);
    const result = executeAbilityProgram(definition.program, definition.createContext(abilityCtx));
    const marked = markActionEffectResult(beforeIds, result.matchState ?? context.matchState, result.events as SmashUpEvent[], {
        instanceId: `${context.cardUid}:${context.playerId}:${context.timestamp}:${context.actionPlayOrdinal ?? 0}`,
        playerId: context.playerId,
        cardUid: context.cardUid,
        defId: context.defId,
    }, context.matchState.core);
    return {
        events: marked.events,
        matchState: marked.state,
        ...(result.suspended ? { suspended: true } : {}),
        ...(result.continuationId ? { continuationId: result.continuationId } : {}),
        ...(result.deferredContinuation ? { deferredContinuation: true } : {}),
    };
});

const emitExternalActionEventsThenContinueProgram = createEffectProgram<
    ExternalActionEmitThenResolveContext,
    SmashUpCore,
    SmashUpEvent
>((context) => {
    const nextContext = {
        ...context,
        matchState: context.matchState,
        random: context.random,
        playerId: context.playerId,
        cardUid: context.cardUid,
        defId: context.defId,
        actionPlayOrdinal: context.actionPlayOrdinal,
        timestamp: context.timestamp,
        baseIndex: context.baseIndex,
        targetBaseIndex: context.targetBaseIndex,
        targetMinionUid: context.targetMinionUid,
        handSizeAfterPlay: context.handSizeAfterPlay,
        fromDiscard: context.fromDiscard,
        fromBuried: context.fromBuried,
        duel: context.duel,
        afterActionContext: context.afterActionContext,
        abilityRequirementContext: context.abilityRequirementContext,
    } satisfies ExternalActionAbilityContinuationContext;
    if (!context.nextProgram) {
        return { events: context.actionEvents };
    }
    return {
        events: context.actionEvents,
        continuation: createAbilityRuntimeContinuation(nextContext, context.nextProgram),
    };
});

export function getExternalActionEffectiveHandSize(
    state: MatchState<SmashUpCore>,
    playerId: PlayerId,
    cardAlreadyInHand = false,
): number {
    const handSize = state.core.players[playerId]?.hand.length ?? 0;
    return cardAlreadyInHand ? handSize : handSize + 1;
}

export function appendResolvedActionAbility(params: {
    state: MatchState<SmashUpCore>;
    events: SmashUpEvent[];
    playerId: PlayerId;
    cardUid: string;
    defId: string;
    random: RandomFn;
    timestamp: number;
    baseIndex?: number;
    targetBaseIndex?: number;
    targetMinionUid?: string;
    handSizeAfterPlay?: number;
    fromDiscard?: boolean;
    fromBuried?: boolean;
    duel?: ActiveDuel;
    afterActionContext?: Record<string, unknown>;
    abilityRequirementContext?: string;
    afterActionProgram?: AbilityProgram<ExternalActionAbilityContinuationContext, SmashUpCore, SmashUpEvent>;
    /** 规则明确要求打出但不执行正文时，仍须完成行动事务。 */
    skipAbility?: boolean;
}): { state: MatchState<SmashUpCore>; events: SmashUpEvent[] } {
    const definition = params.skipAbility ? null : getPlayedActionDefinition(params.defId, params.abilityRequirementContext);
    let actionPlayOrdinal = params.state.core.players[params.playerId]?.actionCardsPlayedThisTurn ?? 0;
    let matchedOrdinal: number | undefined;
    const actionEvents = params.events.map(event => {
        if (event.type !== SU_EVENTS.ACTION_PLAYED || event.payload.playerId !== params.playerId) return event;
        actionPlayOrdinal += 1;
        if (event.payload.cardUid !== params.cardUid) return event;
        matchedOrdinal = event.payload.actionPlayOrdinal ?? actionPlayOrdinal;
        return { ...event, payload: { ...event.payload, actionPlayOrdinal: matchedOrdinal } };
    });

    const cardDefinition = getCardDef(params.defId);
    const ongoing = cardDefinition?.type === 'action' ? cardDefinition.subtype === 'ongoing'
        : cardDefinition?.type === 'fusion' && cardDefinition.actionSubtype === 'ongoing';
    let prefixCore = params.state.core;
    let matchedPlay: Extract<SmashUpEvent, { type: 'su:action_played' }> | undefined;
    for (const event of actionEvents) {
        if (event.type === SU_EVENTS.ACTION_PLAYED && event.payload.playerId === params.playerId && event.payload.cardUid === params.cardUid) {
            matchedPlay = event;
            break;
        }
        if (!event.type.startsWith('SYS_')) prefixCore = reduce(prefixCore, event);
    }
    const source = matchedPlay?.payload;
    const player = prefixCore.players[params.playerId];
    const cardExists = source?.fromBuried
        ? prefixCore.bases.some(base => base.buriedCards?.some(card => card.uid === params.cardUid))
        : source?.fromStored
            ? player?.storedCards?.some(card => card.uid === params.cardUid)
            : source?.fromDiscard
                ? player?.discard.some(card => card.uid === params.cardUid)
                : prefixCore.players[source?.fromHandOfPlayerId ?? params.playerId]?.hand.some(card => card.uid === params.cardUid);
    const bodyProgram = definition
        ? (matchedPlay && cardExists
            ? createSequenceProgram(resolveExternalActionAbilityAfterEventsProgram, completeExternalActionBodyProgram)
            : resolveExternalActionAbilityAfterEventsProgram)
        : (ongoing || params.skipAbility) && matchedPlay && cardExists ? completeExternalActionBodyProgram : undefined;
    const nextProgram = params.afterActionProgram
        ? (bodyProgram ? createSequenceProgram(bodyProgram, params.afterActionProgram) : params.afterActionProgram)
        : bodyProgram;
    if (!nextProgram) return { state: params.state, events: actionEvents };
    const result = executeAbilityProgram(emitExternalActionEventsThenContinueProgram, {
        matchState: params.state,
        random: params.random,
        actionEvents,
        nextProgram,
        playerId: params.playerId,
        cardUid: params.cardUid,
        defId: params.defId,
        actionPlayOrdinal: matchedOrdinal,
        timestamp: matchedPlay?.timestamp ?? params.timestamp,
        baseIndex: params.baseIndex,
        targetBaseIndex: params.targetBaseIndex,
        targetMinionUid: params.targetMinionUid,
        handSizeAfterPlay: params.handSizeAfterPlay,
        fromDiscard: params.fromDiscard === true,
        fromBuried: params.fromBuried === true,
        duel: params.duel,
        afterActionContext: params.afterActionContext,
        abilityRequirementContext: params.abilityRequirementContext,
    });

    return {
        state: result.matchState ?? params.state,
        events: result.events as SmashUpEvent[],
    };
}
