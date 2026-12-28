import { withPreparedDeckSearch } from '../domain/deckSearch';
import { isRulesStandardAction } from '../domain/standardAction';
import type { MatchState, PlayerId, RandomFn } from '../../../engine/types';
import type { PromptOption } from '../../../engine/systems/InteractionSystem';
import { createSimpleChoiceFromChoiceRequest } from '../../../engine/systems/ChoiceRequestSimpleChoiceAdapter';
import { registerSimpleAbility } from '../domain/abilityRegistry';
import type { AbilityContext, AbilityResult } from '../domain/abilityRegistry';
import {
    addPowerCounter,
    buildBaseTargetOptions,
    buildMinionTargetOptions,
    buildPlayerTargetOptions,
    buildAbilityFeedback,
    buildStandardDrawEvents,
    buildValidatedMoveEvents,
    createSkipOption,
    grantExtraAction,
    inspectDeck,
    revealHand,
} from '../domain/abilityHelpers';
import {
    createAbilityRuntimeContinuation,
    createAbilityRuntimeSimpleChoice,
    createEffectProgram,
    createPromptProgram,
    executeAbilityProgram,
} from '../domain/abilityRuntime';
import { createPendingActionResolution, maybeQueueActionCounterWindow, resolvePendingActionExecution } from '../domain/actionCounter';
import { buildActionPlayedEvent } from '../domain/actionPlayEvent';
import { registerActiveBaseAbility, registerBaseAbility, type BaseAbilityContext } from '../domain/baseAbilities';
import { getBaseDef, getCardDef } from '../data/cards';
import { collectLegalActionPlayTargets, validateActionPlaySemantics, validateImmediateHandExtraMinionPlaySemantics } from '../domain/playLegality';
import { registerTrigger, type TriggerContext } from '../domain/ongoingEffects';
import { createCardObjectRef, createCardObjectRefFromInstance, createCardTransferEvent } from '../domain/objectProvenance';
import { getEffectiveBreakpoint, registerCustomBreakpointModifiers } from '../domain/ongoingModifiers';
import {
    isCardActionLike,
    isCardMinionLike,
} from '../domain/utils';
import type {
    ActionCardDef,
    ActionDefBlockedThisTurnEvent,
    ActionPlayedEvent,
    BaseMetadataUpdatedEvent,
    CardInstance,
    DeckReorderedEvent,
    MinionPlayedEvent,
    SmashUpCore,
    SmashUpEvent,
} from '../domain/types';
import { SU_EVENTS } from '../domain/types';

type AnansiPromptContext = {
    matchState: MatchState<SmashUpCore>;
    playerId: PlayerId;
    now: number;
};

const ANANSI_POT_OF_BEANS_GIFT_PLAYER_SOURCE_ID = 'anansi_tales_pot_of_beans_gift_player';
const ANANSI_POT_OF_BEANS_COUNTER_SOURCE_ID = 'anansi_tales_pot_of_beans_counter_allocation';

type GiftCardChoice = {
    cardUid?: string;
    defId?: string;
    targetPlayerId?: PlayerId;
    skip?: boolean;
};

type BaseChoice = {
    baseIndex?: number;
    skip?: boolean;
};

type MinionChoice = {
    minionUid?: string;
    minionDefId?: string;
    defId?: string;
    baseIndex?: number;
    skip?: boolean;
};

type GiftCardsContext = AnansiPromptContext & {
    sourceId: string;
    title: string;
    minCards: number;
    maxCards: number;
    drawPerTransferred?: number;
    grantExtraActionAfter?: boolean;
    onePerOtherPlayer?: boolean;
    excludeCardUid?: string;
};

type GiftCardsAfterTransferContext = GiftCardsContext & {
    transferCount: number;
    random: RandomFn;
};

type GiftSelfContext = AnansiPromptContext & {
    sourceId: string;
    effectSourceId?: string;
    cardUid: string;
    defId: string;
    destinationOverride?: 'hand' | 'deckBottom';
    fromPlayerId?: PlayerId;
    drawCardsAfterTransfer?: number;
    baseMetadataAfterTransfer?: {
        baseIndex: number;
        metadataUpdate: Record<string, unknown>;
        reason: string;
    };
};

type GiftSelfAfterTransferContext = GiftSelfContext & {
    random: RandomFn;
};

type DrawThenGiftSelfContext = GiftSelfContext & {
    drawCount: number;
    random: RandomFn;
};

type PotOfWisdomContext = AnansiPromptContext & {
    otherCount: number;
    random: RandomFn;
};

type CounterPromptContext = AnansiPromptContext & {
    sourceId: string;
    effectSourceId?: string;
    counterCount: number;
    ownMinionsOnly?: boolean;
    giftSelf?: { cardUid: string; defId: string; sourceId?: string; effectSourceId?: string; destinationOverride?: 'hand' | 'deckBottom' };
};

type MoveSourceContext = AnansiPromptContext & {
    sourceId: 'anansi_tales_feather_gifts';
    giftSelf: { cardUid: string; defId: string; destinationOverride?: 'hand' | 'deckBottom' };
};

type MoveDestinationContext = MoveSourceContext & {
    minionUid: string;
    minionDefId: string;
    fromBaseIndex: number;
};

type DeckActionSearchContext = AnansiPromptContext & {
    sourceId: 'anansi_tales_the_perfect_gift' | 'anansi_tales_anansi_the_spider';
};

type PendingActionContinuationContext = AnansiPromptContext & {
    random: RandomFn;
    actionPlayOrdinal: number;
    cardUid: string;
    defId: string;
    ownerId: PlayerId;
    targetBaseIndex?: number;
    targetMinionUid?: string;
    openCounterWindow?: boolean;
    postGiftSelf?: {
        sourceId: string;
        cardUid: string;
        defId: string;
        fromPlayerId?: PlayerId;
    };
    lockActionDefAfter?: boolean;
};

type PendingActionAfterEventsContext = PendingActionContinuationContext & {
    leadingEvents: SmashUpEvent[];
};

type CollectingStoriesChoice = {
    cardUid?: string;
    defId?: string;
    fromPlayerId?: PlayerId;
    skip?: boolean;
};

type CollectingStoriesBaseContext = AnansiPromptContext & {
    cardUid: string;
    defId: string;
    fromPlayerId: PlayerId;
    playAs?: 'minion' | 'action';
};

type CollectingStoriesHandContext = AnansiPromptContext & { fromPlayerId: PlayerId };

type DiscardActionRecycleContext = AnansiPromptContext & {
    sourceId: 'anansi_tales_ear_of_corn';
    giftSelf: { cardUid: string; defId: string; destinationOverride?: 'hand' | 'deckBottom' };
};

type HornetBaseContext = AnansiPromptContext & {
    cardUid: string;
    defId: string;
    ownerId: PlayerId;
};

function runtimeToAbilityResult(result: {
    events: SmashUpEvent[];
    matchState?: MatchState<SmashUpCore>;
}): AbilityResult {
    return {
        events: result.events,
        ...(result.matchState ? { matchState: result.matchState } : {}),
    };
}

function getTurnOrderPlayers(state: SmashUpCore): PlayerId[] {
    const ordered = (state.turnOrder?.length ? state.turnOrder : Object.keys(state.players)) as PlayerId[];
    return ordered.filter(playerId => Boolean(state.players[playerId]));
}

function getOtherPlayers(state: SmashUpCore, playerId: PlayerId): PlayerId[] {
    return getTurnOrderPlayers(state).filter(candidate => candidate !== playerId);
}

function getPlayerLabel(state: SmashUpCore, playerId: PlayerId): string {
    return `玩家 ${playerId}`;
}

function getCardLabel(defId: string): string {
    return getCardDef(defId)?.name ?? defId;
}

function getBaseLabel(state: SmashUpCore, baseIndex: number): string {
    const defId = state.bases[baseIndex]?.defId;
    return getBaseDef(defId ?? '')?.name ?? defId ?? `基地 ${baseIndex + 1}`;
}

function buildGiftCardOptions(
    state: SmashUpCore,
    playerId: PlayerId,
    excludeCardUid?: string,
): PromptOption<GiftCardChoice>[] {
    const targets = getOtherPlayers(state, playerId);
    const hand = state.players[playerId]?.hand ?? [];
    const options: PromptOption<GiftCardChoice>[] = [];
    for (const card of hand) {
        if (card.uid === excludeCardUid) continue;
        for (const targetPlayerId of targets) {
            options.push({
                id: `gift-${card.uid}-${targetPlayerId}`,
                label: `${getCardLabel(card.defId)} → ${getPlayerLabel(state, targetPlayerId)}`,
                value: { cardUid: card.uid, defId: card.defId, targetPlayerId },
                displayMode: 'card',
                displayCard: { defId: card.defId, cardUid: card.uid },
            });
        }
    }
    return options;
}

function buildTransferFromCard(
    card: CardInstance,
    fromPlayerId: PlayerId,
    toPlayerId: PlayerId,
    reason: string,
    timestamp: number,
): SmashUpEvent {
    return createCardTransferEvent({
        card: createCardObjectRefFromInstance(card, { sourceControllerId: fromPlayerId }),
        fromPlayerId,
        toPlayerId,
        reason,
        timestamp,
    });
}

function findCardInKnownZones(
    state: SmashUpCore,
    playerId: PlayerId,
    cardUid: string,
    defId: string,
): { card: CardInstance; zonePlayerId: PlayerId } {
    const resolving = state.resolvingActions?.find(entry => entry.card.uid === cardUid && entry.card.defId === defId);
    if (resolving) return { card: resolving.card, zonePlayerId: resolving.playerId };
    const candidatePlayers = [
        playerId,
        ...getTurnOrderPlayers(state).filter(candidate => candidate !== playerId),
    ];
    for (const zonePlayerId of candidatePlayers) {
        const player = state.players[zonePlayerId];
        if (!player) continue;
        const card = [...player.hand, ...player.deck, ...player.discard].find(candidate =>
            candidate.uid === cardUid && candidate.defId === defId);
        if (card) return { card, zonePlayerId };
    }
    return {
        card: {
            uid: cardUid,
            defId,
            type: getCardDef(defId)?.type ?? 'action',
            owner: playerId,
            provenance: createCardObjectRef({
                uid: cardUid,
                defId,
                type: getCardDef(defId)?.type ?? 'action',
                ownerId: playerId,
                sourceControllerId: playerId,
            }).provenance,
        },
        zonePlayerId: playerId,
    };
}

function buildGiftSelfEvent(
    state: SmashUpCore,
    playerId: PlayerId,
    cardUid: string,
    defId: string,
    targetPlayerId: PlayerId,
    reason: string,
    timestamp: number,
): SmashUpEvent {
    const { card, zonePlayerId } = findCardInKnownZones(state, playerId, cardUid, defId);
    return buildTransferFromCard(card, zonePlayerId, targetPlayerId, reason, timestamp);
}

function buildExtraActionEvent(
    matchState: MatchState<SmashUpCore>,
    playerId: PlayerId,
    reason: string,
    timestamp: number,
): SmashUpEvent {
    return grantExtraAction(playerId, reason, timestamp, {
        playTiming: matchState.sys.phase === 'playCards' ? 'banked' : 'immediate',
    });
}

function isStandardActionDef(def: ReturnType<typeof getCardDef>): def is ActionCardDef {
    return isRulesStandardAction(def);
}

function buildActionDefBlockedEvent(
    playerId: PlayerId,
    defId: string,
    reason: string,
    timestamp: number,
): ActionDefBlockedThisTurnEvent {
    return {
        type: SU_EVENTS.ACTION_DEF_BLOCKED_THIS_TURN,
        payload: { playerId, defId, reason },
        timestamp,
    };
}

function buildBaseMetadataUpdatedEvent(
    state: SmashUpCore,
    baseIndex: number,
    metadataUpdate: Record<string, unknown>,
    reason: string,
    timestamp: number,
): BaseMetadataUpdatedEvent {
    return {
        type: SU_EVENTS.BASE_METADATA_UPDATED,
        payload: {
            baseIndex,
            baseInstanceId: state.bases[baseIndex]?.instanceId,
            metadataUpdate,
            reason,
        },
        timestamp,
    };
}

function buildExtraActionPlayEventsFromHand(
    playerId: PlayerId,
    fromPlayerId: PlayerId,
    card: CardInstance,
    reason: string,
    timestamp: number,
    targetBaseIndex?: number,
    targetMinionUid?: string,
): SmashUpEvent[] {
    return [
        buildActionPlayedEvent({
            playerId,
            cardUid: card.uid,
            defId: card.defId,
            ownerId: card.owner,
            fromHandOfPlayerId: fromPlayerId,
            timestamp,
            isExtraAction: true,
            ...(targetBaseIndex !== undefined ? { targetBaseIndex } : {}),
            ...(targetMinionUid ? { targetMinionUid } : {}),
            sourceCommandType: reason,
        }),
    ];
}

function buildExtraMinionPlayEventsFromHand(
    state: SmashUpCore,
    playerId: PlayerId,
    fromPlayerId: PlayerId,
    card: CardInstance,
    baseIndex: number,
    timestamp: number,
): SmashUpEvent[] {
    const def = getCardDef(card.defId);
    return [
        {
            type: SU_EVENTS.MINION_PLAYED,
            payload: {
                playerId,
                cardUid: card.uid,
                defId: card.defId,
                ownerId: card.owner,
                fromHandOfPlayerId: fromPlayerId,
                baseIndex,
                baseDefId: state.bases[baseIndex]?.defId,
                power: def?.type === 'fusion' ? def.minionPower : def?.type === 'minion' ? def.power : 0,
                consumesNormalLimit: false,
            },
            timestamp,
        } as MinionPlayedEvent,
    ];
}

function appendActionOnPlayResolution(params: {
    state: MatchState<SmashUpCore>;
    events: SmashUpEvent[];
    playerId: PlayerId;
    card: CardInstance;
    random: Parameters<typeof resolvePendingActionExecution>[2];
    timestamp: number;
    targetBaseIndex?: number;
    targetMinionUid?: string;
    openCounterWindow?: boolean;
    postGiftSelf?: PendingActionContinuationContext['postGiftSelf'];
    lockActionDefAfter?: boolean;
}): {
    events: SmashUpEvent[];
    matchState?: MatchState<SmashUpCore>;
} {
    let actionPlayOrdinal = params.state.core.players[params.playerId]?.actionCardsPlayedThisTurn ?? 0;
    const leadingEvents = params.events.map(event => {
        if (event.type !== SU_EVENTS.ACTION_PLAYED || event.payload.playerId !== params.playerId) return event;
        actionPlayOrdinal += 1;
        return event.payload.cardUid === params.card.uid
            ? { ...event, payload: { ...event.payload, actionPlayOrdinal } }
            : event;
    });
    return executeAbilityProgram(pendingActionAfterEventsProgram, {
        matchState: params.state,
        playerId: params.playerId,
        now: params.timestamp,
        random: params.random,
        actionPlayOrdinal,
        cardUid: params.card.uid,
        defId: params.card.defId,
        ownerId: params.card.owner,
        ...(params.targetBaseIndex !== undefined ? { targetBaseIndex: params.targetBaseIndex } : {}),
        ...(params.targetMinionUid ? { targetMinionUid: params.targetMinionUid } : {}),
        ...(params.openCounterWindow ? { openCounterWindow: true } : {}),
        ...(params.postGiftSelf ? { postGiftSelf: params.postGiftSelf } : {}),
        ...(params.lockActionDefAfter ? { lockActionDefAfter: true } : {}),
        leadingEvents,
    });
}

const pendingActionResolutionProgram = createEffectProgram<PendingActionContinuationContext, SmashUpCore, SmashUpEvent>(
    (context) => {
        const deferredAfterCounter: SmashUpEvent[] = [
            ...(context.lockActionDefAfter
                ? [buildActionDefBlockedEvent(context.playerId, context.defId, 'anansi_tales_anansi_the_spider', context.now)]
                : []),
            ...(context.postGiftSelf ? [createAbilityRuntimeContinuation({
                matchState: context.matchState,
                playerId: context.playerId,
                now: context.now,
                ...context.postGiftSelf,
            } satisfies GiftSelfContext, giftSelfPromptProgram).createEvent(context.now)] : []),
        ];
        const pending = createPendingActionResolution({
            playerId: context.playerId,
            cardUid: context.cardUid,
            defId: context.defId,
            ownerId: context.ownerId,
            actionPlayOrdinal: context.actionPlayOrdinal,
            ...(context.postGiftSelf ? { destinationOverride: 'hand' as const } : {}),
            ...(context.targetBaseIndex !== undefined ? { targetBaseIndex: context.targetBaseIndex } : {}),
            ...(context.targetMinionUid ? { targetMinionUid: context.targetMinionUid } : {}),
            ...(deferredAfterCounter.length ? { afterResolutionEvents: deferredAfterCounter } : {}),
            ...(context.lockActionDefAfter ? { onCounteredEvents: [
                buildActionDefBlockedEvent(context.playerId, context.defId, 'anansi_tales_anansi_the_spider', context.now),
            ] } : {}),
            now: context.now,
        });
        if (context.openCounterWindow) {
            const counterState = maybeQueueActionCounterWindow(context.matchState, pending, context.now);
            if (counterState) return { events: [], matchState: counterState };
        }
        const resolution = resolvePendingActionExecution(
            context.matchState,
            { ...pending, afterResolutionEvents: undefined },
            context.random,
            context.now,
        );
        const events = [
            ...resolution.events,
            ...(context.lockActionDefAfter
                ? [buildActionDefBlockedEvent(context.playerId, context.defId, 'anansi_tales_anansi_the_spider', context.now)]
                : []),
        ];
        if (!context.postGiftSelf) {
            return { events, matchState: resolution.state };
        }
        return {
            events,
            matchState: resolution.state,
            continuation: createAbilityRuntimeContinuation({
                matchState: resolution.state,
                playerId: context.playerId,
                now: context.now,
                ...context.postGiftSelf,
            } satisfies GiftSelfContext, giftSelfPromptProgram),
        };
    },
);

const pendingActionAfterEventsProgram = createEffectProgram<PendingActionAfterEventsContext, SmashUpCore, SmashUpEvent>(
    (context) => {
        const { leadingEvents: _leadingEvents, ...nextContext } = context;
        return {
            events: context.leadingEvents,
            continuation: createAbilityRuntimeContinuation(nextContext, pendingActionResolutionProgram),
        };
    },
);

const giftCardsAfterTransferProgram = createEffectProgram<GiftCardsAfterTransferContext, SmashUpCore, SmashUpEvent>(
    (context) => {
        const events: SmashUpEvent[] = [];
        const drawCount = context.transferCount * (context.drawPerTransferred ?? 0);
        if (drawCount > 0) {
            events.push(...buildStandardDrawEvents(
                context.matchState.core,
                context.playerId,
                drawCount,
                context.random,
                context.now,
            ));
        }
        if (context.grantExtraActionAfter) {
            events.push(buildExtraActionEvent(context.matchState, context.playerId, context.sourceId, context.now));
        }
        return { events };
    },
);

const giftSelfAfterTransferProgram = createEffectProgram<GiftSelfAfterTransferContext, SmashUpCore, SmashUpEvent>(
    (context) => {
        const events: SmashUpEvent[] = [];
        if ((context.drawCardsAfterTransfer ?? 0) > 0) {
            events.push(...buildStandardDrawEvents(
                context.matchState.core,
                context.playerId,
                context.drawCardsAfterTransfer!,
                context.random,
                context.now,
            ));
        }
        if (context.baseMetadataAfterTransfer) {
            events.push(buildBaseMetadataUpdatedEvent(
                context.matchState.core,
                context.baseMetadataAfterTransfer.baseIndex,
                context.baseMetadataAfterTransfer.metadataUpdate,
                context.baseMetadataAfterTransfer.reason,
                context.now,
            ));
        }
        return { events };
    },
);

const giftCardsPromptProgram = createPromptProgram<GiftCardsContext>({
    sourceId: 'anansi_tales_gift_cards',
    interactionSourceIds: [
        'anansi_tales_akye_the_turtle',
        'anansi_tales_trading_stories',
        'anansi_tales_pot_of_wisdom',
    ],
    buildInteraction: (context) => {
        const options = buildGiftCardOptions(context.matchState.core, context.playerId, context.excludeCardUid);
        const cappedMax = Math.min(context.maxCards, new Set(options.map(option => option.value.cardUid)).size);
        const minCards = Math.min(context.minCards, cappedMax);
        const requestId = `${context.sourceId}_${context.now}`;
        const candidates = context.minCards === 0 ? [...options, createSkipOption()] : options;
        const isMulti = context.maxCards > 1;
        return createSimpleChoiceFromChoiceRequest<GiftCardChoice>({
            requestId,
            gameId: 'smashup',
            playerId: context.playerId,
            ownerFrameId: context.matchState.sys.resolution?.activeFrameId,
            kind: 'choose-option',
            sourceId: context.sourceId,
            candidates,
            selection: {
                min: isMulti ? minCards : 1,
                max: isMulti ? cappedMax : 1,
                ...(isMulti ? { distinctValueKeys: context.onePerOtherPlayer ? ['cardUid', 'targetPlayerId'] : ['cardUid'] } : {}),
            },
            skipPolicy: context.minCards === 0 ? 'optional' : 'forbidden',
            ...(context.minCards === 0 ? {
                recoveryAction: {
                    label: '跳过',
                    commands: [{ type: 'SYS_INTERACTION_RESPOND', payload: { interactionId: requestId, optionId: 'skip' } }],
                },
            } : {}),
            resolution: { type: 'interaction-response' },
            ai: { status: 'shared-policy' },
        }, {
            title: context.title,
            targetType: 'hand',
            autoResolveIfSingle: false,
            responseValidationMode: 'live',
        });
    },
    onResolve: (args) => {
        const { context, state, value, timestamp } = args;
        const rawChoices = (Array.isArray(value) ? value : [value]) as GiftCardChoice[];
        if (rawChoices.some(choice => choice?.skip)) {
            return { events: [] };
        }
        const usedCards = new Set<string>();
        const usedTargets = new Set<PlayerId>();
        const events: SmashUpEvent[] = [];
        for (const choice of rawChoices) {
            if (!choice?.cardUid || !choice.targetPlayerId) continue;
            if (usedCards.has(choice.cardUid)) continue;
            if (context.onePerOtherPlayer && usedTargets.has(choice.targetPlayerId)) continue;
            const card = state.core.players[context.playerId]?.hand.find(candidate => candidate.uid === choice.cardUid);
            if (!card) continue;
            if (!state.core.players[choice.targetPlayerId] || choice.targetPlayerId === context.playerId) continue;
            events.push(buildTransferFromCard(card, context.playerId, choice.targetPlayerId, context.sourceId, timestamp));
            usedCards.add(choice.cardUid);
            usedTargets.add(choice.targetPlayerId);
            if (events.length >= context.maxCards) break;
        }
        if (events.length < context.minCards) {
            return { events: [] };
        }
        return {
            events,
            continuation: createAbilityRuntimeContinuation({
                ...context,
                matchState: state,
                now: timestamp,
                transferCount: events.length,
                random: args.random,
            } satisfies GiftCardsAfterTransferContext, giftCardsAfterTransferProgram),
        };
    },
});

const giftSelfPromptProgram = createPromptProgram<GiftSelfContext>({
    sourceId: 'anansi_tales_gift_self',
    interactionSourceIds: [
        'anansi_tales_let_it_be_full_and_eat',
        'anansi_tales_feather_gifts',
        ANANSI_POT_OF_BEANS_GIFT_PLAYER_SOURCE_ID,
        'anansi_tales_ear_of_corn',
        'anansi_tales_the_perfect_gift_gift',
        'anansi_tales_anansi_the_spider_gift',
        'base_anansis_web',
    ],
    buildInteraction: (context) => createAbilityRuntimeSimpleChoice(
        `${context.sourceId}_${context.cardUid}_${context.now}`,
        context.playerId,
        `${getCardLabel(context.defId)}：选择要给牌的玩家`,
        buildPlayerTargetOptions(
            getOtherPlayers(context.matchState.core, context.playerId).map(targetPlayerId => ({
                label: getPlayerLabel(context.matchState.core, targetPlayerId),
                targetPlayerId,
            })),
            {
                state: context.matchState.core,
                sourcePlayerId: context.playerId,
                effectIntent: 'resource',
            },
        ),
        {
            sourceId: context.sourceId,
            targetType: 'player',
            autoResolveIfSingle: false,
            responseValidationMode: 'live',
        },
    ),
    onResolve: (args) => {
        const { context, state, value, timestamp } = args;
        const choice = value as { targetPlayerId?: PlayerId } | undefined;
        if (!choice?.targetPlayerId || choice.targetPlayerId === context.playerId) return { events: [] };
        const effectSourceId = context.effectSourceId ?? context.sourceId;
        const transferEvent = buildGiftSelfEvent(
            state.core,
            context.fromPlayerId ?? context.playerId,
            context.cardUid,
            context.defId,
            choice.targetPlayerId,
            effectSourceId,
            timestamp,
        );
        const events: SmashUpEvent[] = [transferEvent];
        return {
            events,
            continuation: createAbilityRuntimeContinuation({
                ...context,
                matchState: state,
                now: timestamp,
                random: args.random,
            } satisfies GiftSelfAfterTransferContext, giftSelfAfterTransferProgram),
        };
    },
});

/** 外层行动替换最终去向时，保留正文效果但不再为原去向重复选择。 */
const giftSelfDestinationProgram = createEffectProgram<GiftSelfContext, SmashUpCore, SmashUpEvent>(context => (
    context.destinationOverride
        ? { events: [] }
        : { events: [], continuation: createAbilityRuntimeContinuation(context, giftSelfPromptProgram) }
));

const counterPromptProgram = createPromptProgram<CounterPromptContext>({
    sourceId: 'anansi_tales_counter_allocation',
    interactionSourceIds: [
        ANANSI_POT_OF_BEANS_COUNTER_SOURCE_ID,
        'anansi_tales_onini_the_python_counter',
    ],
    buildInteraction: (context) => {
        const candidates = context.matchState.core.bases.flatMap((base, baseIndex) => (
            base.minions
                .filter(minion => !context.ownMinionsOnly || minion.controller === context.playerId)
                .map(minion => ({
                    uid: minion.uid,
                    defId: minion.defId,
                    baseIndex,
                    label: `${getCardLabel(minion.defId)} @ ${getBaseLabel(context.matchState.core, baseIndex)}`,
                }))
        ));
        const options = buildMinionTargetOptions(candidates, {
            state: context.matchState.core,
            sourcePlayerId: context.playerId,
            sourceDefId: context.sourceId,
            sourceKind: 'nonAction',
            effectType: 'buff',
            semanticRole: 'reference',
        });
        const max = Math.min(context.counterCount, options.length);
        return createAbilityRuntimeSimpleChoice(
            `${context.sourceId}_${context.now}`,
            context.playerId,
            context.counterCount === 1
                ? `选择一个${context.ownMinionsOnly ? '你的' : ''}随从放置 +1 力量指示物`
                : `选择至多 ${context.counterCount} 个随从分配 +1 力量指示物`,
            options,
            {
                sourceId: context.sourceId,
                targetType: 'minion',
                multi: context.counterCount > 1 ? { min: Math.min(1, max), max } : undefined,
                autoResolveIfSingle: false,
                responseValidationMode: 'live',
            },
        );
    },
    onResolve: ({ context, state, value, timestamp }) => {
        const choices = (Array.isArray(value) ? value : [value]) as MinionChoice[];
        const effectSourceId = context.effectSourceId ?? context.sourceId;
        const valid = choices.filter(choice =>
            choice?.minionUid
            && choice.baseIndex !== undefined
            && state.core.bases[choice.baseIndex]?.minions.some(minion => minion.uid === choice.minionUid));
        const events: SmashUpEvent[] = [];
        if (valid.length === 1) {
            events.push(addPowerCounter(valid[0].minionUid!, valid[0].baseIndex!, context.counterCount, effectSourceId, timestamp));
        } else {
            for (const choice of valid.slice(0, context.counterCount)) {
                events.push(addPowerCounter(choice.minionUid!, choice.baseIndex!, 1, effectSourceId, timestamp));
            }
        }
        if (context.giftSelf) {
            return {
                events,
                continuation: createAbilityRuntimeContinuation({
                    matchState: state,
                    playerId: context.playerId,
                    now: timestamp,
                    sourceId: context.giftSelf.sourceId ?? context.sourceId,
                    effectSourceId: context.giftSelf.effectSourceId ?? effectSourceId,
                    ...context.giftSelf,
                } satisfies GiftSelfContext, giftSelfDestinationProgram),
            };
        }
        return { events };
    },
});

const featherGiftDestinationPromptProgram = createPromptProgram<MoveDestinationContext>({
    sourceId: 'anansi_tales_feather_gifts_destination',
    buildInteraction: (context) => createAbilityRuntimeSimpleChoice(
        `anansi_tales_feather_gifts_destination_${context.now}`,
        context.playerId,
        '羽毛礼物：选择移动到的基地',
        buildBaseTargetOptions(
            context.matchState.core.bases
                .map((base, baseIndex) => ({
                    baseIndex,
                    label: getBaseDef(base.defId)?.name ?? base.defId,
                }))
                .filter(candidate => candidate.baseIndex !== context.fromBaseIndex),
            context.matchState.core,
        ),
        {
            sourceId: 'anansi_tales_feather_gifts_destination',
            targetType: 'base',
            responseValidationMode: 'live',
            titleKey: 'ui.anansi_tales_feather_gifts_destination_title',
        },
    ),
    onResolve: ({ context, state, value, timestamp }) => {
        const choice = value as BaseChoice | undefined;
        const events: SmashUpEvent[] = [];
        if (choice?.baseIndex !== undefined && choice.baseIndex !== context.fromBaseIndex) {
            events.push(...buildValidatedMoveEvents(state.core, {
                minionUid: context.minionUid,
                minionDefId: context.minionDefId,
                fromBaseIndex: context.fromBaseIndex,
                toBaseIndex: choice.baseIndex,
                sourcePlayerId: context.playerId,
                sourceControllerId: context.playerId,
                sourceDefId: context.sourceId,
                sourceKind: 'action',
                reason: context.sourceId,
                now: timestamp,
            }));
        }
        return {
            events,
            continuation: createAbilityRuntimeContinuation({
                matchState: state,
                playerId: context.playerId,
                now: timestamp,
                sourceId: context.sourceId,
                ...context.giftSelf,
            } satisfies GiftSelfContext, giftSelfDestinationProgram),
        };
    },
});

const featherGiftSourcePromptProgram = createPromptProgram<MoveSourceContext>({
    sourceId: 'anansi_tales_feather_gifts',
    buildInteraction: (context) => {
        const candidates = context.matchState.core.bases.flatMap((base, baseIndex) => (
            base.minions
                .filter(minion => minion.controller === context.playerId)
                .map(minion => ({
                    uid: minion.uid,
                    defId: minion.defId,
                    baseIndex,
                    label: `${getCardLabel(minion.defId)} @ ${getBaseLabel(context.matchState.core, baseIndex)}`,
                }))
        ));
        return createAbilityRuntimeSimpleChoice(
            `anansi_tales_feather_gifts_${context.now}`,
            context.playerId,
            '羽毛礼物：选择你的一个随从移动到另一个基地',
            buildMinionTargetOptions(candidates, {
                state: context.matchState.core,
                sourcePlayerId: context.playerId,
                sourceDefId: context.sourceId,
                sourceKind: 'action',
                effectType: 'move',
                semanticRole: 'reference',
            }),
            {
                sourceId: context.sourceId,
                targetType: 'minion',
                responseValidationMode: 'live',
                titleKey: 'ui.anansi_tales_feather_gifts_title',
            },
        );
    },
    onResolve: ({ context, state, value, timestamp }) => {
        const choice = value as MinionChoice | undefined;
        if (!choice?.minionUid || choice.baseIndex === undefined) {
            return {
                events: [],
                continuation: createAbilityRuntimeContinuation({
                    matchState: state,
                    playerId: context.playerId,
                    now: timestamp,
                    sourceId: context.sourceId,
                    ...context.giftSelf,
                } satisfies GiftSelfContext, giftSelfDestinationProgram),
            };
        }
        const live = state.core.bases[choice.baseIndex]?.minions.find(minion =>
            minion.uid === choice.minionUid && minion.controller === context.playerId);
        if (!live || state.core.bases.length <= 1) {
            return {
                events: [],
                continuation: createAbilityRuntimeContinuation({
                    matchState: state,
                    playerId: context.playerId,
                    now: timestamp,
                    sourceId: context.sourceId,
                    ...context.giftSelf,
                } satisfies GiftSelfContext, giftSelfDestinationProgram),
            };
        }
        return {
            events: [],
            continuation: createAbilityRuntimeContinuation({
                ...context,
                matchState: state,
                now: timestamp,
                minionUid: live.uid,
                minionDefId: live.defId,
                fromBaseIndex: choice.baseIndex,
            } satisfies MoveDestinationContext, featherGiftDestinationPromptProgram),
        };
    },
});

const deckActionSearchPromptProgram = createPromptProgram<DeckActionSearchContext>({
    sourceId: 'anansi_tales_deck_action_search',
    interactionSourceIds: [
        'anansi_tales_the_perfect_gift',
        'anansi_tales_anansi_the_spider',
    ],
    buildInteraction: (context) => {
        const actions = (context.matchState.core.players[context.playerId]?.deck ?? [])
            .filter(card => {
                return isStandardActionDef(getCardDef(card.defId));
            });
        return createAbilityRuntimeSimpleChoice(
            `${context.sourceId}_${context.now}`,
            context.playerId,
            `${context.sourceId === 'anansi_tales_anansi_the_spider' ? '蜘蛛阿南西' : '完美的礼物'}：选择牌库中的标准行动`,
            actions.map((card, index) => ({
                id: `action-${index}`,
                label: getCardLabel(card.defId),
                value: { cardUid: card.uid, defId: card.defId },
                displayMode: 'card' as const,
                displayCard: { defId: card.defId, cardUid: card.uid },
            })),
            {
                sourceId: context.sourceId,
                targetType: 'generic',
                autoRefresh: 'deck',
                responseValidationMode: 'live',
            },
        );
    },
    onResolve: ({ context, state, value, random, timestamp }) => {
        const choice = value as GiftCardChoice | undefined;
        const card = choice?.cardUid
            ? state.core.players[context.playerId]?.deck.find(candidate => candidate.uid === choice.cardUid)
            : undefined;
        if (!card) return { events: [] };
        const actionPlayed = buildActionPlayedEvent({
            playerId: context.playerId,
            cardUid: card.uid,
            defId: card.defId,
            ownerId: card.owner,
            // 该额外行动结算完会转入另一名玩家手牌，不应被阿南西之网再次接管。
            destinationOverride: 'hand',
            timestamp,
            isExtraAction: true,
            sourceCommandType: context.sourceId,
        }) as ActionPlayedEvent;
        const playEvents: SmashUpEvent[] = [
            inspectDeck(context.playerId, context.playerId, state.core.players[context.playerId]?.deck.length ?? 0, context.sourceId, timestamp),
            {type:SU_EVENTS.DECK_REORDERED,payload:{playerId:context.playerId,deckUids:[card.uid,...random.shuffle(state.core.players[context.playerId].deck.filter(c=>c.uid!==card.uid)).map(c=>c.uid)]},timestamp},
            createCardTransferEvent({
                card: createCardObjectRefFromInstance(card, { sourceControllerId: context.playerId }),
                fromPlayerId: context.playerId,
                toPlayerId: context.playerId,
                reason: context.sourceId,
                timestamp,
            }),
            actionPlayed,
        ];
        const resolvedAction = appendActionOnPlayResolution({
            state,
            events: playEvents,
            playerId: context.playerId,
            card,
            random,
            timestamp,
            openCounterWindow: true,
            postGiftSelf: {
                sourceId: `${context.sourceId}_gift`,
                cardUid: card.uid,
                defId: card.defId,
                fromPlayerId: context.playerId,
            },
            lockActionDefAfter: context.sourceId === 'anansi_tales_anansi_the_spider',
        });
        return { events: resolvedAction.events, matchState: resolvedAction.matchState };
    },
});

function canCollectingStoriesPlayCard(state: SmashUpCore, playerId: PlayerId, fromPlayerId: PlayerId, card: CardInstance): boolean {
    const def = getCardDef(card.defId);
    if (isCardMinionLike(card) || def?.type === 'fusion') {
        const canPlayMinion = state.bases.some((_base, baseIndex) => validateImmediateHandExtraMinionPlaySemantics(state, playerId, {
            cardUid: card.uid, baseIndex, fromHandOfPlayerId: fromPlayerId,
        }).valid);
        if (canPlayMinion) return true;
    }
    if (!isCardActionLike(card) || !def || (def.type !== 'action' && def.type !== 'fusion')) return false;
    const targets = collectLegalActionPlayTargets(state, playerId, { defId: card.defId });
    return targets.mode === 'none' ? targets.firstError === null : targets.baseIndices.length > 0;
}

function resolveCollectingStoriesCard(
    context: CollectingStoriesBaseContext,
    state: MatchState<SmashUpCore>,
    card: CardInstance,
    random: RandomFn,
    timestamp: number,
    playAs: 'minion' | 'action',
) {
    const nextContext = { ...context, matchState: state, now: timestamp, playAs };
    if (playAs === 'minion') {
        return { events: [], continuation: createAbilityRuntimeContinuation(nextContext, collectingStoriesBasePromptProgram) };
    }
    const targets = collectLegalActionPlayTargets(state.core, context.playerId, { defId: card.defId });
    if (targets.mode === 'minion') {
        return { events: [], continuation: createAbilityRuntimeContinuation(nextContext, collectingStoriesMinionPromptProgram) };
    }
    if (targets.mode === 'base') {
        return { events: [], continuation: createAbilityRuntimeContinuation(nextContext, collectingStoriesBasePromptProgram) };
    }
    if (targets.firstError) return { events: [] };
    const events = buildExtraActionPlayEventsFromHand(context.playerId, context.fromPlayerId, card,
        'anansi_tales_collecting_stories', timestamp);
    const resolved = appendActionOnPlayResolution({ state, events, playerId: context.playerId, card, random, timestamp, openCounterWindow: true });
    return { events: resolved.events, matchState: resolved.matchState };
}

const collectingStoriesFusionPromptProgram = createPromptProgram<CollectingStoriesBaseContext>({
    sourceId: 'anansi_tales_collecting_stories_fusion',
    buildInteraction: context => {
        const core = context.matchState.core;
        const canPlayMinion = core.bases.some((_base, baseIndex) => validateImmediateHandExtraMinionPlaySemantics(core, context.playerId, {
            cardUid: context.cardUid, baseIndex, fromHandOfPlayerId: context.fromPlayerId,
        }).valid);
        const targets = collectLegalActionPlayTargets(core, context.playerId, { defId: context.defId });
        const canPlayAction = targets.mode === 'none' ? targets.firstError === null : targets.baseIndices.length > 0;
        return createSimpleChoiceFromChoiceRequest({
            requestId: `anansi_tales_collecting_stories_fusion_${context.cardUid}_${context.now}`,
            gameId: 'smashup', playerId: context.playerId, ownerFrameId: context.matchState.sys.resolution?.activeFrameId,
            sourceId: 'anansi_tales_collecting_stories_fusion', kind: 'choose-option',
            candidates: [
                { id: 'minion', label: '作为随从打出', labelKey: 'ui.anansi_collect_fusion_minion', value: { playAs: 'minion' as const }, disabled: !canPlayMinion },
                { id: 'action', label: '作为行动打出', labelKey: 'ui.anansi_collect_fusion_action', value: { playAs: 'action' as const }, disabled: !canPlayAction },
            ],
            selection: { min: 1, max: 1 }, skipPolicy: 'forbidden',
            resolution: { type: 'interaction-response' }, ai: { status: 'shared-policy' },
        }, { title: '收集故事：选择融合牌的打出方式', titleKey: 'ui.anansi_collect_fusion_title', targetType: 'button', buttonIntent: 'mode', autoResolveIfSingle: false, responseValidationMode: 'live' });
    },
    onResolve: ({ context, state, value, random, timestamp }) => {
        const playAs = (value as { playAs?: 'minion' | 'action' } | undefined)?.playAs;
        const card = state.core.players[context.fromPlayerId]?.hand.find(candidate =>
            candidate.uid === context.cardUid && candidate.owner === context.playerId);
        if (!card || !playAs) return { events: [] };
        return resolveCollectingStoriesCard(context, state, card, random, timestamp, playAs);
    },
});

const collectingStoriesPromptProgram = createPromptProgram<CollectingStoriesHandContext>({
    sourceId: 'anansi_tales_collecting_stories',
    buildInteraction: (context) => {
        const hand = context.matchState.core.players[context.fromPlayerId]?.hand ?? [];
        const options: PromptOption<CollectingStoriesChoice>[] = hand.map(card => ({
            id: `collect-${context.fromPlayerId}-${card.uid}`,
            label: getCardLabel(card.defId),
            value: { cardUid: card.uid, defId: card.defId, fromPlayerId: context.fromPlayerId },
            displayMode: 'card',
            displayCard: { defId: card.defId, cardUid: card.uid },
            disabled: card.owner !== context.playerId || !canCollectingStoriesPlayCard(context.matchState.core, context.playerId, context.fromPlayerId, card),
        }));
        const requestId = `anansi_tales_collecting_stories_${context.now}`;
        const interaction = createSimpleChoiceFromChoiceRequest<CollectingStoriesChoice>({
            requestId, gameId: 'smashup', playerId: context.playerId,
            ownerFrameId: context.matchState.sys.resolution?.activeFrameId,
            sourceId: 'anansi_tales_collecting_stories', kind: 'choose-option',
            candidates: [...options, createSkipOption()], selection: { min: 1, max: 1 },
            skipPolicy: 'optional', recoveryAction: { label: '跳过', commands: [{ type: 'SYS_INTERACTION_RESPOND', payload: { interactionId: requestId, optionId: 'skip' } }] },
            resolution: { type: 'interaction-response' }, ai: { status: 'shared-policy' },
        }, { title: '收集故事：查看手牌，可以打出你拥有的一张牌', targetType: 'generic', autoResolveIfSingle: false, responseValidationMode: 'live' });
        interaction.data.inspectedCards = hand.map(card => ({ uid: card.uid, defId: card.defId }));
        return interaction;
    },
    onResolve: ({ context, state, value, random, timestamp }) => {
        const choice = value as CollectingStoriesChoice | undefined;
        if (choice?.skip || !choice?.cardUid || !choice.defId || !choice.fromPlayerId) {
            return { events: [] };
        }
        const card = state.core.players[choice.fromPlayerId]?.hand.find(candidate =>
            candidate.uid === choice.cardUid && candidate.owner === context.playerId);
        if (!card) return { events: [] };
        const def = getCardDef(card.defId);
        const nextContext: CollectingStoriesBaseContext = {
            matchState: state, playerId: context.playerId, now: timestamp,
            cardUid: card.uid, defId: card.defId, fromPlayerId: choice.fromPlayerId,
        };
        if (def?.type === 'fusion') {
            return {
                events: [],
                continuation: createAbilityRuntimeContinuation(nextContext, collectingStoriesFusionPromptProgram),
            };
        }
        if (isCardMinionLike(card)) return resolveCollectingStoriesCard(nextContext, state, card, random, timestamp, 'minion');
        if (isCardActionLike(card) && def?.type === 'action') return resolveCollectingStoriesCard(nextContext, state, card, random, timestamp, 'action');
        return { events: [] };
    },
});

const collectingStoriesPlayerPromptProgram = createPromptProgram<AnansiPromptContext>({
    sourceId: 'anansi_tales_collecting_stories_player',
    buildInteraction: context => {
        const requestId = `anansi_tales_collecting_stories_player_${context.now}`;
        const options = buildPlayerTargetOptions(getOtherPlayers(context.matchState.core, context.playerId).map(targetPlayerId => ({
            id: `player-${targetPlayerId}`, label: getPlayerLabel(context.matchState.core, targetPlayerId), targetPlayerId,
        })), { state: context.matchState.core, sourcePlayerId: context.playerId });
        return createSimpleChoiceFromChoiceRequest({
            requestId, gameId: 'smashup', playerId: context.playerId,
            ownerFrameId: context.matchState.sys.resolution?.activeFrameId,
            sourceId: 'anansi_tales_collecting_stories_player', kind: 'select-player',
            candidates: options, selection: { min: 1, max: 1 }, skipPolicy: 'forbidden',
            resolution: { type: 'interaction-response' }, ai: { status: 'shared-policy' },
        }, { title: '收集故事：选择一位玩家查看手牌', titleKey: 'ui.anansi_collect_player_title', targetType: 'player', autoResolveIfSingle: false, responseValidationMode: 'live' });
    },
    onResolve: ({ context, state, value, timestamp }) => {
        const fromPlayerId = (value as { targetPlayerId?: PlayerId } | undefined)?.targetPlayerId;
        if (!fromPlayerId || fromPlayerId === context.playerId || !state.core.players[fromPlayerId]) return { events: [] };
        const hand = state.core.players[fromPlayerId].hand;
        const events = hand.length > 0
            ? [revealHand(fromPlayerId, context.playerId, hand.map(card => ({ uid: card.uid, defId: card.defId })), 'anansi_tales_collecting_stories', timestamp, context.playerId)]
            : [buildAbilityFeedback(context.playerId, 'feedback.hand_empty', timestamp)];
        return {
            events,
            continuation: createAbilityRuntimeContinuation({ matchState: state, playerId: context.playerId, now: timestamp, fromPlayerId } satisfies CollectingStoriesHandContext, collectingStoriesPromptProgram),
        };
    },
});

const collectingStoriesBasePromptProgram = createPromptProgram<CollectingStoriesBaseContext>({
    sourceId: 'anansi_tales_collecting_stories_base',
    buildInteraction: context => {
        const core = context.matchState.core;
        const legalBases = context.playAs === 'minion'
            ? core.bases.flatMap((_base, baseIndex) => validateImmediateHandExtraMinionPlaySemantics(core, context.playerId, {
                cardUid: context.cardUid, baseIndex, fromHandOfPlayerId: context.fromPlayerId,
            }).valid ? [baseIndex] : [])
            : collectLegalActionPlayTargets(core, context.playerId, { defId: context.defId }).baseIndices;
        const options = buildBaseTargetOptions(core.bases.flatMap((base, baseIndex) => legalBases.includes(baseIndex)
            ? [{ baseIndex, label: getBaseDef(base.defId)?.name ?? base.defId }] : []), core);
        const requestId = `anansi_tales_collecting_stories_base_${context.cardUid}_${context.now}`;
        return createSimpleChoiceFromChoiceRequest({
            requestId, gameId: 'smashup', playerId: context.playerId, ownerFrameId: context.matchState.sys.resolution?.activeFrameId,
            sourceId: 'anansi_tales_collecting_stories_base', kind: 'select-zone', candidates: options,
            selection: { min: 1, max: 1 }, skipPolicy: 'forbidden', resolution: { type: 'interaction-response' }, ai: { status: 'shared-policy' },
        }, { title: '收集故事：选择额外打出到的基地', targetType: 'base', responseValidationMode: 'live', titleKey: 'ui.anansi_tales_collecting_stories_base_title' });
    },
    onResolve: ({ context, state, value, random, timestamp }) => {
        const choice = value as BaseChoice | undefined;
        if (choice?.baseIndex === undefined) return { events: [] };
        const card = state.core.players[context.fromPlayerId]?.hand.find(candidate =>
            candidate.uid === context.cardUid && candidate.owner === context.playerId);
        if (!card) return { events: [] };
        const def = getCardDef(card.defId);
        if (context.playAs === 'minion') {
            if (!validateImmediateHandExtraMinionPlaySemantics(state.core, context.playerId, {
                cardUid: card.uid, baseIndex: choice.baseIndex, fromHandOfPlayerId: context.fromPlayerId,
            }).valid) return { events: [] };
            return {
                events: buildExtraMinionPlayEventsFromHand(
                    state.core,
                    context.playerId,
                    context.fromPlayerId,
                    card,
                    choice.baseIndex,
                    timestamp,
                ),
            };
        }
        if (context.playAs === 'action' && (def?.type === 'action' || def?.type === 'fusion')) {
            if (!validateActionPlaySemantics(state.core, context.playerId, { defId: card.defId, targetBaseIndex: choice.baseIndex }).valid) return { events: [] };
            const events = buildExtraActionPlayEventsFromHand(
                context.playerId,
                context.fromPlayerId,
                card,
                'anansi_tales_collecting_stories',
                timestamp,
                choice.baseIndex,
            );
            const resolved = appendActionOnPlayResolution({
                state,
                events,
                playerId: context.playerId,
                card,
                random,
                timestamp,
                targetBaseIndex: choice.baseIndex,
                openCounterWindow: true,
            });
            return { events: resolved.events, matchState: resolved.matchState };
        }
        return { events: [] };
    },
});

const collectingStoriesMinionPromptProgram = createPromptProgram<CollectingStoriesBaseContext>({
    sourceId: 'anansi_tales_collecting_stories_minion',
    buildInteraction: context => {
        const core = context.matchState.core;
        const targets = collectLegalActionPlayTargets(core, context.playerId, { defId: context.defId });
        const candidates = core.bases.flatMap((base, baseIndex) => base.minions
            .filter(minion => targets.minionUids.includes(minion.uid))
            .map(minion => ({ uid: minion.uid, defId: minion.defId, baseIndex, label: getCardLabel(minion.defId) })));
        const options = buildMinionTargetOptions(candidates, {
            state: core, sourcePlayerId: context.playerId, sourceDefId: context.defId, sourceKind: 'action', effectType: 'affect',
        });
        const requestId = `anansi_tales_collecting_stories_minion_${context.cardUid}_${context.now}`;
        return createSimpleChoiceFromChoiceRequest({
            requestId, gameId: 'smashup', playerId: context.playerId, ownerFrameId: context.matchState.sys.resolution?.activeFrameId,
            sourceId: 'anansi_tales_collecting_stories_minion', kind: 'select-object', candidates: options,
            selection: { min: 1, max: 1 }, skipPolicy: 'forbidden', resolution: { type: 'interaction-response' }, ai: { status: 'shared-policy' },
        }, { title: '收集故事：选择行动的目标随从', titleKey: 'ui.anansi_collect_target_title', targetType: 'minion', responseValidationMode: 'live' });
    },
    onResolve: ({ context, state, value, random, timestamp }) => {
        const choice = value as MinionChoice | undefined;
        if (!choice?.minionUid || choice.baseIndex === undefined) return { events: [] };
        const card = state.core.players[context.fromPlayerId]?.hand.find(entry => entry.uid === context.cardUid && entry.owner === context.playerId);
        if (!card || !validateActionPlaySemantics(state.core, context.playerId, {
            defId: card.defId, targetBaseIndex: choice.baseIndex, targetMinionUid: choice.minionUid,
        }).valid) return { events: [] };
        const events = buildExtraActionPlayEventsFromHand(context.playerId, context.fromPlayerId, card,
            'anansi_tales_collecting_stories', timestamp, choice.baseIndex, choice.minionUid);
        const resolved = appendActionOnPlayResolution({ state, events, playerId: context.playerId, card, random, timestamp,
            targetBaseIndex: choice.baseIndex, targetMinionUid: choice.minionUid, openCounterWindow: true });
        return { events: resolved.events, matchState: resolved.matchState };
    },
});

const discardActionRecyclePromptProgram = createPromptProgram<DiscardActionRecycleContext>({
    sourceId: 'anansi_tales_ear_of_corn',
    buildInteraction: (context) => {
        const actions = (context.matchState.core.players[context.playerId]?.discard ?? [])
            .filter(isCardActionLike);
        return createAbilityRuntimeSimpleChoice(
            `anansi_tales_ear_of_corn_${context.now}`,
            context.playerId,
            '玉米穗：选择至多三张弃牌堆行动洗回牌库',
            actions.map((card, index) => ({
                id: `discard-action-${index}`,
                label: getCardLabel(card.defId),
                value: { cardUid: card.uid, defId: card.defId },
                displayMode: 'card' as const,
                displayCard: { defId: card.defId, cardUid: card.uid },
            })),
            {
                sourceId: context.sourceId,
                targetType: 'hand',
                multi: { min: 0, max: Math.min(3, actions.length) },
                autoResolveIfSingle: false,
                responseValidationMode: 'live',
                titleKey: 'ui.anansi_tales_ear_of_corn_title',
            },
        );
    },
    onResolve: ({ context, state, value, random, timestamp }) => {
        const choices = (Array.isArray(value) ? value : [value]) as GiftCardChoice[];
        const selectedUids = new Set(choices.map(choice => choice.cardUid).filter((uid): uid is string => !!uid));
        const player = state.core.players[context.playerId];
        const selected = (player?.discard ?? [])
            .filter(card => isCardActionLike(card) && selectedUids.has(card.uid))
            .slice(0, 3);
        const events: SmashUpEvent[] = [];
        if (player && selected.length > 0) {
            const remainingDeck = player.deck.filter(card => !selected.some(entry => entry.uid === card.uid));
            const deckUids = random.shuffle([...remainingDeck, ...selected]).map(card => card.uid);
            events.push({
                type: SU_EVENTS.DECK_REORDERED,
                payload: { playerId: context.playerId, deckUids },
                timestamp,
            } as DeckReorderedEvent);
        }
        events.push(buildExtraActionEvent(state, context.playerId, context.sourceId, timestamp));
        return {
            events,
            continuation: createAbilityRuntimeContinuation({
                matchState: state,
                playerId: context.playerId,
                now: timestamp,
                sourceId: context.sourceId,
                ...context.giftSelf,
            } satisfies GiftSelfContext, giftSelfDestinationProgram),
        };
    },
});

const hornetBasePromptProgram = createPromptProgram<HornetBaseContext>({
    sourceId: 'anansi_tales_mboro_hornet',
    buildInteraction: (context) => createAbilityRuntimeSimpleChoice(
        `anansi_tales_mboro_hornet_${context.cardUid}_${context.now}`,
        context.playerId,
        '马布罗大黄蜂：选择打出到的基地',
        buildBaseTargetOptions(
            context.matchState.core.bases.map((base, baseIndex) => ({
                baseIndex,
                label: getBaseDef(base.defId)?.name ?? base.defId,
            })),
            context.matchState.core,
        ),
        {
            sourceId: 'anansi_tales_mboro_hornet',
            targetType: 'base',
            responseValidationMode: 'live',
            titleKey: 'ui.anansi_tales_mboro_hornet_title',
        },
    ),
    onResolve: ({ context, state, value, timestamp }) => {
        const choice = value as BaseChoice | undefined;
        if (choice?.baseIndex === undefined) return { events: [] };
        const live = state.core.players[context.playerId]?.hand.find(card =>
            card.uid === context.cardUid && card.defId === context.defId);
        if (!live) return { events: [] };
        return {
            events: [{
                type: SU_EVENTS.MINION_PLAYED,
                payload: {
                    playerId: context.playerId,
                    cardUid: live.uid,
                    defId: live.defId,
                    ownerId: context.ownerId,
                    baseIndex: choice.baseIndex,
                    baseDefId: state.core.bases[choice.baseIndex]?.defId,
                    power: 2,
                    consumesNormalLimit: false,
                },
                timestamp,
            } as MinionPlayedEvent],
        };
    },
});

const giftSelfAfterCommittedDrawProgram = createEffectProgram<GiftSelfContext, SmashUpCore, SmashUpEvent>(
    (context) => ({
        events: [],
        continuation: createAbilityRuntimeContinuation(context, giftSelfDestinationProgram),
    }),
);

const drawThenGiftSelfProgram = createEffectProgram<DrawThenGiftSelfContext, SmashUpCore, SmashUpEvent>(
    (context) => ({
        events: buildStandardDrawEvents(
            context.matchState.core,
            context.playerId,
            context.drawCount,
            context.random,
            context.now,
        ),
        continuation: createAbilityRuntimeContinuation({
            matchState: context.matchState,
            playerId: context.playerId,
            now: context.now,
            sourceId: context.sourceId,
            cardUid: context.cardUid,
            defId: context.defId,
            ...(context.destinationOverride ? { destinationOverride: context.destinationOverride } : {}),
            ...(context.fromPlayerId ? { fromPlayerId: context.fromPlayerId } : {}),
            ...(context.drawCardsAfterTransfer !== undefined ? { drawCardsAfterTransfer: context.drawCardsAfterTransfer } : {}),
            ...(context.baseMetadataAfterTransfer ? { baseMetadataAfterTransfer: context.baseMetadataAfterTransfer } : {}),
        } satisfies GiftSelfContext, giftSelfAfterCommittedDrawProgram),
    }),
);

const potOfWisdomAfterCommittedDrawProgram = createEffectProgram<PotOfWisdomContext, SmashUpCore, SmashUpEvent>(
    (context) => {
        const handCount = context.matchState.core.players[context.playerId]?.hand.length ?? 0;
        if (handCount === 0 || context.otherCount === 0) {
            return {
                events: [buildExtraActionEvent(
                    context.matchState,
                    context.playerId,
                    'anansi_tales_pot_of_wisdom',
                    context.now,
                )],
            };
        }
        return {
            events: [],
            continuation: createAbilityRuntimeContinuation({
                matchState: context.matchState,
                playerId: context.playerId,
                now: context.now,
                sourceId: 'anansi_tales_pot_of_wisdom',
                title: '智慧之锅：给每名其他玩家一张手牌，然后额外打出一个行动',
                minCards: Math.min(context.otherCount, handCount),
                maxCards: context.otherCount,
                onePerOtherPlayer: true,
                grantExtraActionAfter: true,
            } satisfies GiftCardsContext, giftCardsPromptProgram),
        };
    },
);

const potOfWisdomProgram = createEffectProgram<PotOfWisdomContext, SmashUpCore, SmashUpEvent>(
    (context) => ({
        events: buildStandardDrawEvents(
            context.matchState.core,
            context.playerId,
            context.otherCount,
            context.random,
            context.now,
        ),
        continuation: createAbilityRuntimeContinuation(context, potOfWisdomAfterCommittedDrawProgram),
    }),
);

function akyeTheTurtle(ctx: AbilityContext): AbilityResult {
    const hasGift = (ctx.state.players[ctx.playerId]?.hand ?? []).some(card => card.uid !== ctx.cardUid);
    if (!hasGift || getOtherPlayers(ctx.state, ctx.playerId).length === 0) return { events: [] };
    return runtimeToAbilityResult(executeAbilityProgram(giftCardsPromptProgram, {
        matchState: ctx.matchState,
        playerId: ctx.playerId,
        now: ctx.now,
        sourceId: 'anansi_tales_akye_the_turtle',
        title: '阿克耶海龟：可以将一张手牌给另一名玩家来抽两张',
        minCards: 0,
        maxCards: 1,
        drawPerTransferred: 2,
        excludeCardUid: ctx.cardUid,
    }));
}

function tradingStories(ctx: AbilityContext): AbilityResult {
    if ((ctx.state.players[ctx.playerId]?.hand.length ?? 0) === 0 || getOtherPlayers(ctx.state, ctx.playerId).length === 0) {
        return { events: [] };
    }
    return runtimeToAbilityResult(executeAbilityProgram(giftCardsPromptProgram, {
        matchState: ctx.matchState,
        playerId: ctx.playerId,
        now: ctx.now,
        sourceId: 'anansi_tales_trading_stories',
        title: '交易故事：可以将至多三张手牌给其他玩家，每给一张抽一张',
        minCards: 0,
        maxCards: 3,
        drawPerTransferred: 1,
    }));
}

function letItBeFullAndEat(ctx: AbilityContext): AbilityResult {
    return runtimeToAbilityResult(executeAbilityProgram(drawThenGiftSelfProgram, {
        matchState: ctx.matchState,
        playerId: ctx.playerId,
        now: ctx.now,
        sourceId: 'anansi_tales_let_it_be_full_and_eat',
        cardUid: ctx.cardUid,
        defId: ctx.defId,
        drawCount: 2,
        destinationOverride: ctx.destinationOverride,
        random: ctx.random,
    }));
}

function potOfBeans(ctx: AbilityContext): AbilityResult {
    const hasMinion = ctx.state.bases.some(base => base.minions.length > 0);
    if (!hasMinion) {
        return runtimeToAbilityResult(executeAbilityProgram(giftSelfDestinationProgram, {
            matchState: ctx.matchState,
            playerId: ctx.playerId,
            now: ctx.now,
            sourceId: ANANSI_POT_OF_BEANS_GIFT_PLAYER_SOURCE_ID,
            effectSourceId: 'anansi_tales_pot_of_beans',
            cardUid: ctx.cardUid,
            defId: ctx.defId,
            destinationOverride: ctx.destinationOverride,
        }));
    }
    return runtimeToAbilityResult(executeAbilityProgram(counterPromptProgram, {
        matchState: ctx.matchState,
        playerId: ctx.playerId,
        now: ctx.now,
        sourceId: ANANSI_POT_OF_BEANS_COUNTER_SOURCE_ID,
        effectSourceId: 'anansi_tales_pot_of_beans',
        counterCount: 2,
        giftSelf: {
            cardUid: ctx.cardUid,
            defId: ctx.defId,
            sourceId: ANANSI_POT_OF_BEANS_GIFT_PLAYER_SOURCE_ID,
            effectSourceId: 'anansi_tales_pot_of_beans',
            destinationOverride: ctx.destinationOverride,
        },
    }));
}

function featherGifts(ctx: AbilityContext): AbilityResult {
    if (ctx.state.bases.length <= 1 || !ctx.state.bases.some(base => base.minions.some(minion => minion.controller === ctx.playerId))) {
        return runtimeToAbilityResult(executeAbilityProgram(giftSelfDestinationProgram, {
            matchState: ctx.matchState,
            playerId: ctx.playerId,
            now: ctx.now,
            sourceId: 'anansi_tales_feather_gifts',
            cardUid: ctx.cardUid,
            defId: ctx.defId,
            destinationOverride: ctx.destinationOverride,
        }));
    }
    return runtimeToAbilityResult(executeAbilityProgram(featherGiftSourcePromptProgram, {
        matchState: ctx.matchState,
        playerId: ctx.playerId,
        now: ctx.now,
        sourceId: 'anansi_tales_feather_gifts',
        giftSelf: { cardUid: ctx.cardUid, defId: ctx.defId, destinationOverride: ctx.destinationOverride },
    }));
}

function potOfWisdom(ctx: AbilityContext): AbilityResult {
    const otherCount = getOtherPlayers(ctx.state, ctx.playerId).length;
    return runtimeToAbilityResult(executeAbilityProgram(potOfWisdomProgram, {
        matchState: ctx.matchState,
        playerId: ctx.playerId,
        now: ctx.now,
        otherCount,
        random: ctx.random,
    }));
}

function earOfCorn(ctx: AbilityContext): AbilityResult {
    return runtimeToAbilityResult(executeAbilityProgram(discardActionRecyclePromptProgram, {
        matchState: ctx.matchState,
        playerId: ctx.playerId,
        now: ctx.now,
        sourceId: 'anansi_tales_ear_of_corn',
        giftSelf: { cardUid: ctx.cardUid, defId: ctx.defId, destinationOverride: ctx.destinationOverride },
    }));
}

function deckActionGift(ctx: AbilityContext, sourceId: DeckActionSearchContext['sourceId']): AbilityResult {
    return withPreparedDeckSearch(sourceId, (current: AbilityContext) => deckActionGiftPrepared(current, sourceId))(ctx);
}

function deckActionGiftPrepared(ctx: AbilityContext, sourceId: DeckActionSearchContext['sourceId']): AbilityResult {
    const hasAction = (ctx.state.players[ctx.playerId]?.deck ?? []).some(card => {
        const def = getCardDef(card.defId) as ActionCardDef | undefined;
        return isRulesStandardAction(def);
    });
    if (getOtherPlayers(ctx.state, ctx.playerId).length === 0) return { events: [] };
    if (!hasAction) {
        const deck = ctx.state.players[ctx.playerId]?.deck ?? [];
        return {events: deck.length ? [inspectDeck(ctx.playerId, ctx.playerId, deck.length, sourceId, ctx.now),
            {type: SU_EVENTS.DECK_REORDERED, payload:{playerId:ctx.playerId,deckUids:ctx.random.shuffle([...deck]).map(c=>c.uid)},timestamp:ctx.now}] : []};
    }
    return runtimeToAbilityResult(executeAbilityProgram(deckActionSearchPromptProgram, {
        matchState: ctx.matchState,
        playerId: ctx.playerId,
        now: ctx.now,
        sourceId,
    }));
}

function collectingStories(ctx: AbilityContext): AbilityResult {
    if (getOtherPlayers(ctx.state, ctx.playerId).length === 0) return { events: [] };
    return runtimeToAbilityResult(executeAbilityProgram(collectingStoriesPlayerPromptProgram, {
        matchState: ctx.matchState,
        playerId: ctx.playerId,
        now: ctx.now,
    }));
}

function oseboTrigger(ctx: TriggerContext): SmashUpEvent[] {
    if (!ctx.sourceCardUid || ctx.sourceBaseIndex === undefined || !ctx.sourceControllerId) return [];
    if (ctx.transferredFromPlayerId !== ctx.sourceControllerId) return [];
    if (!ctx.transferredToPlayerId || ctx.transferredToPlayerId === ctx.sourceControllerId) return [];
    return [addPowerCounter(ctx.sourceCardUid, ctx.sourceBaseIndex, 1, 'anansi_tales_osebo_the_leopard', ctx.now, {
        sourcePlayerId: ctx.sourceControllerId,
        sourceCardUid: ctx.sourceCardUid,
        sourceDefId: 'anansi_tales_osebo_the_leopard',
        sourceControllerId: ctx.sourceControllerId,
        sourceBaseIndex: ctx.sourceBaseIndex,
    })];
}

function borrowedCardCondition(ctx: TriggerContext): boolean {
    if (!ctx.sourceControllerId) return false;
    if (ctx.playerId === ctx.sourceControllerId) return false;
    if (ctx.timing === 'onActionPlayed') {
        return !!ctx.triggerCardOwnerId && ctx.triggerCardOwnerId !== ctx.playerId;
    }
    if (ctx.timing === 'onMinionPlayed') {
        const playedFrom = ctx.triggerMinion?.metadata?.playedFrom;
        if (playedFrom === 'discard' || playedFrom === 'buried') return false;
        return !!ctx.triggerMinion && ctx.triggerMinion.owner !== ctx.playerId;
    }
    if (ctx.timing === 'onCardsDiscarded') {
        if (ctx.discardedFromZone !== 'hand' && ctx.discardedFromZone !== 'deck') return false;
        return (ctx.discardedCards ?? []).some(card => card.ownerId !== ctx.playerId);
    }
    return false;
}

function oniniTrigger(ctx: TriggerContext): AbilityResult {
    if (!ctx.matchState || !ctx.sourceControllerId) return { events: [] };
    const candidates = ctx.state.bases.flatMap(base => base.minions)
        .filter(minion => minion.controller === ctx.sourceControllerId);
    if (candidates.length === 0) return { events: [] };
    return executeAbilityProgram(counterPromptProgram, {
        matchState: ctx.matchState,
        playerId: ctx.sourceControllerId,
        now: ctx.now,
        sourceId: 'anansi_tales_onini_the_python_counter',
        counterCount: 1,
        ownMinionsOnly: true,
    });
}

function hornetTrigger(ctx: TriggerContext): AbilityResult {
    if (!ctx.matchState || !ctx.sourceCardUid || !ctx.sourceControllerId) return { events: [] };
    return executeAbilityProgram(hornetBasePromptProgram, {
        matchState: ctx.matchState,
        playerId: ctx.sourceControllerId,
        now: ctx.now,
        cardUid: ctx.sourceCardUid,
        defId: ctx.sourceDefId ?? 'anansi_tales_mboro_hornet',
        ownerId: ctx.sourceOwnerPlayerId ?? ctx.sourceControllerId,
    });
}

function anansisWebOnActionPlayed(ctx: BaseAbilityContext): AbilityResult {
    if (!ctx.matchState || !ctx.triggerCardUid || !ctx.triggerCardDefId || !ctx.triggerCardOwnerId) return { events: [] };
    const base = ctx.state.bases[ctx.baseIndex];
    if (!base?.minions.some(minion => minion.controller === ctx.playerId)) return { events: [] };
    if (!isStandardActionDef(getCardDef(ctx.triggerCardDefId))) return { events: [] };
    const ownerDiscard = ctx.state.players[ctx.triggerCardOwnerId]?.discard ?? [];
    const inResolution = ctx.state.resolvingActions?.some(entry => entry.card.uid === ctx.triggerCardUid
        && entry.card.owner === ctx.triggerCardOwnerId) ?? false;
    if (!inResolution && !ownerDiscard.some(card => card.uid === ctx.triggerCardUid)) return { events: [] };
    const gift = executeAbilityProgram(giftSelfPromptProgram, {
        matchState: ctx.matchState,
        playerId: ctx.playerId,
        now: ctx.now,
        sourceId: 'base_anansis_web',
        cardUid: ctx.triggerCardUid,
        defId: ctx.triggerCardDefId,
        fromPlayerId: ctx.triggerCardOwnerId,
        drawCardsAfterTransfer: 2,
    });
    return {
        events: gift.events,
        ...(gift.matchState ? { matchState: gift.matchState } : {}),
    };
}

function storytellersHut(ctx: BaseAbilityContext): AbilityResult {
    const currentCounters = Number(ctx.state.bases[ctx.baseIndex]?.metadata?.storytellersHutCounters ?? 0);
    return {
        events: [
            grantExtraAction(ctx.playerId, 'base_storytellers_hut', ctx.now, {
                playTiming: ctx.matchState?.sys.phase === 'playCards' ? 'banked' : 'immediate',
            }),
            buildBaseMetadataUpdatedEvent(
                ctx.state,
                ctx.baseIndex,
                { storytellersHutCounters: currentCounters + 1 },
                'base_storytellers_hut',
                ctx.now,
            ),
        ],
    };
}

export function registerAnansiTalesAbilities(): void {
    registerCustomBreakpointModifiers([{
        sourceDefId: 'base_storytellers_hut',
        runtimeIdentity: 'synthetic',
        compute: (ctx) => ctx.base.defId === 'base_storytellers_hut'
            ? -2 * Number(ctx.base.metadata?.storytellersHutCounters ?? 0)
            : 0,
    }]);

    registerSimpleAbility('anansi_tales_anansi_the_spider', 'talent', ctx => deckActionGift(ctx, 'anansi_tales_anansi_the_spider'));
    registerSimpleAbility('anansi_tales_akye_the_turtle', 'onPlay', akyeTheTurtle);
    registerSimpleAbility('anansi_tales_the_perfect_gift', 'onPlay', ctx => deckActionGift(ctx, 'anansi_tales_the_perfect_gift'));
    registerSimpleAbility('anansi_tales_pot_of_beans', 'onPlay', potOfBeans);
    registerSimpleAbility('anansi_tales_collecting_stories', 'onPlay', collectingStories);
    registerSimpleAbility('anansi_tales_ear_of_corn', 'onPlay', earOfCorn);
    registerSimpleAbility('anansi_tales_pot_of_wisdom', 'onPlay', potOfWisdom);
    registerSimpleAbility('anansi_tales_trading_stories', 'onPlay', tradingStories);
    registerSimpleAbility('anansi_tales_let_it_be_full_and_eat', 'onPlay', letItBeFullAndEat);
    registerSimpleAbility('anansi_tales_feather_gifts', 'onPlay', featherGifts);

    registerTrigger('anansi_tales_osebo_the_leopard', 'onCardTransferred', oseboTrigger, {
        perInstance: true,
        playerContext: 'sourceController',
        baseScoped: false,
    });
    for (const timing of ['onActionPlayed', 'onMinionPlayed', 'onCardsDiscarded'] as const) {
        registerTrigger('anansi_tales_onini_the_python', timing, oniniTrigger, {
            perInstance: true,
            optional: true,
            playerContext: 'sourceController',
            baseScoped: false,
            canTrigger: borrowedCardCondition,
        });
        registerTrigger('anansi_tales_mboro_hornet', timing, hornetTrigger, {
            global: true,
            globalZones: ['hand'],
            optional: true,
            playerContext: 'sourceController',
            baseScoped: false,
            canTrigger: borrowedCardCondition,
        });
    }

    registerBaseAbility('base_anansis_web', 'onActionPlayed', anansisWebOnActionPlayed, {
        mandatory: false,
        onActionPlayedScope: 'allBases',
        canTrigger: ctx => {
            const base = ctx.state.bases[ctx.baseIndex];
            const firstAction = ctx.state.players[ctx.playerId]?.firstStandardActionThisTurn;
            const action = getCardDef(ctx.triggerCardDefId ?? '');
            return isStandardActionDef(action)
                && !action.postPlayDestination
                && !ctx.actionDestinationOverride
                && firstAction?.turnNumber === ctx.state.turnNumber
                && firstAction.cardUid === ctx.triggerCardUid
                && firstAction.timestamp === ctx.now
                && firstAction.actionOrdinal === ctx.actionPlayOrdinal
                && base?.minions.some(minion => minion.controller === ctx.playerId) === true;
        },
    });
    registerActiveBaseAbility('base_storytellers_hut', storytellersHut, {
        oncePerTurn: true,
        canUse: ctx => getEffectiveBreakpoint(ctx.state, ctx.baseIndex) > 0,
    });
}
