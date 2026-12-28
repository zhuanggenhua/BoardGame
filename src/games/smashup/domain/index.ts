/**
 * 大杀四方 (Smash Up) - 领域内核组装
 *

 */

import { GameSetupError, type DomainCore, type GameEvent, type GameOverResult, type PlayerId, type RandomFn, type MatchState, type PostProcessSystemEventsOptions } from '../../../engine/types';
import { createEntityId } from '../../../engine/primitives';
import { createInitialSystemState } from '../../../engine/pipeline';
import { createSimpleChoice, queueInteraction, type PromptOption } from '../../../engine/systems/InteractionSystem';
import {
    processDestroyMoveCycle,
    processAffectTriggers,
    processDeckInspectionTriggers,
    processReturnToHandTriggers,
    processClydeDetachChoices,
    filterProtectedAffectEvents,
    buildDestroyEventKey,
    buildAffectEventKeys,
} from './reducer';
import type { FlowHooks, PhaseEnterResult } from '../../../engine/systems/FlowSystem';
import type {
    SmashUpCommand,
    SmashUpCore,
    SmashUpEvent,
    AbilityFeedbackEvent,
    GamePhase,
    PlayerState,
    CardInstance,
    StoredCardInstance,
    BaseInPlay,
    TurnStartedEvent,
    TurnEndedEvent,
    CardsDrawnEvent,
    BaseScoredEvent,
    BaseClearedEvent,
    BaseReplacedEvent,
    SmashUpReactionSession,
    BaseDeckShuffledEvent,
    DeckReshuffledEvent,
    LimitModifiedEvent,
    ActionPlayedEvent,
    MinionPlayedEvent,
    MinionDestroyedEvent,
    MinionPowerBreakdown,
    MinionOnBase,
    TalentUsedEvent,
    VpAwardedEvent,
    ActionReturnToHandOptionArmedEvent,
    SpecialAfterScoringConsumedEvent,
    MunchkinTreasureRewardRevealedEvent,
    MunchkinTreasureRewardDistributedEvent,
    MunchkinMonsterPlayedEvent,
    MunchkinMonsterDefeatedEvent,
    TriggerQueuedEvent,
} from './types';
import {
    PHASE_ORDER,
    SU_EVENTS,
    SU_EVENT_TYPES,
    SU_COMMANDS,
    DRAW_PER_TURN,
    HAND_LIMIT,
    getCurrentPlayerId,
} from './types';
import { getEffectivePower, getTotalEffectivePowerOnBase, getEffectiveBreakpoint, getEffectivePowerBreakdown, getPlayerEffectivePowerOnBase, getRealtimeScoringEligibleBaseIndices, getScoringEligibleBaseIndices } from './ongoingModifiers';
import { collectTriggers, fireTriggerForSource, getDrawPhaseBonus, getModifiedBaseVp, hasRegisteredTrigger, interceptEvent as ongoingInterceptEvent, isBaseScoringSuppressed } from './ongoingEffects';
import { maybeResolveReactionQueue } from './reactionQueue';
import { applyTriggerQueueFactEvent } from './triggerQueueFacts';
import {
    hasSmashUpResponderDrivenReactionOptions,
    getSmashUpReactionSession,
    registerSmashUpReactionPostProcessor,
    startSmashUpReactionSession,
} from './reactionSession';
import { discoverSmashUpTimingOpportunities } from './timingOpportunities';
import { projectPublicCardNames } from './cardNameTraits';
import { getSmashUpReactionWindowContext } from './reactionWindowState';
import {
    readSmashUpPregameDraftSetupConfig,
    readSmashUpRuntimeSetupConfig,
} from '../roomSetup';
import { normalizeSmashUpMatchStateForUi } from '../ui/normalizeRuntimeState';
import { validate } from './commands';
import { nextActionBodyContinuation, nextActionHandDestroyFacts, nextActionResolutionCompletionEvent, reduceSmashUpMatchState } from './actionResolutionFrame';
import { createDestroyBatchBodyEvent, nextDestroyBatchCompletionEvent, nextStaleDestroyBatchReplacementEvents } from './destroyBatchFrame';
import { captureActionCounterWindowOpened } from './actionCounter';
import { queueActionReturnToHandPrompt } from './actionReturnToHandPrompt';
import { isActionTriggerWaitingForBody } from './actionTriggerTiming';
import { execute } from './reducer';
import {
    reduce,
    reduceBaseClearedEvent,
    reduceBaseReplacedEvent,
    reduceCardsDrawnEvent,
    reduceMinionPlayedEvent,
    reduceMunchkinMonsterDefeatedEvent,
    reduceMunchkinMonsterPlayedEvent,
    reduceTurnStartedEvent,
} from './reduce';
import { applyPostProcessPrefixEvent } from './postProcessPrefixEvent';
import { getAllBaseDefIds, getBaseDef, getCardDef, isBaseDefAvailableForRuntimeBasePool } from '../data/cards';
import { getMunchkinSpecialCardDescriptor, isMunchkinUndeadMonster } from '../data/factions/munchkin';
 import {
    buildSmashUpPlayerCandidatePools,
    buildSmashUpSharedCandidatePool,
    getSmashUpImplementedFactionIds,
    getSmashUpInitialFactionSelectionPhase,
    getSmashUpSelectableFactionIds,
    resolveSmashUpSupportedBanPolicy,
 } from './pregameDraft';
import { buildFactionSelectionIdentitySet } from './ids';
import { drawCards, resolveLiveBaseIndex } from './utils';
import {
    countMadnessCardsForPlayer,
    grantExtraAction,
    grantExtraMinion,
    madnessVpPenalty,
    fireMinionPlayedTriggers,
    getTitanByUid,
    getTitansOnBase,
    removeTitanFromPlay,
} from './abilityHelpers';
import {
    getSmashUpRawTeamVpTotals,
    getSmashUpTeamMembers,
    getSmashUpTeamScores,
    getSmashUpVictoryTarget,
    isSmashUpTwoVsTwoMode,
} from './teamMode';
import { collectBaseAbilityTriggers, collectExtendedBaseAbilityTriggers } from './baseAbilityQueue';
import { collectDerivedBoardFacts } from './derivedBoardFacts';
import { actionInteractionIds, markActionResolutionResult, markActionTriggerQueue, readActionEffectOrigin, readActionResolutionOrigin } from './actionEffectProvenance';
import { buildBaseTargetOptions } from './abilityHelpers';
import type { PhaseExitResult } from '../../../engine/systems/FlowSystem';
import { createAbilityRuntimeContinuation, createAbilityRuntimeSimpleChoice, createEffectProgram, registerAbilityRuntimePrompt } from './abilityRuntime';
import { queueImmediateExtraPlayInteractions } from './extraPlay';
import { buildBorrowedActionReturnEvents } from './borrowedActions';
import {
    SMASHUP_SCORE_BASES_FRAME_ID,
    appendScoringFrameDeferredPayload,
    clearScoringSession,
    createScoringBaseRef,
    createScoringSession,
    getDeferredPostScoringEvents,
    getRemainingScoringBaseRefs,
    getScoringSession,
    isSameScoringBaseRef,
    markScoringBaseCompleted,
    resolveScoringBaseRefSlotIndex,
    serializePostScoringEvents,
    setScoringSession,
    updateScoringSession,
    type SmashUpScoringBaseRef,
} from './scoringSession';
import {
    EARLY_SCORING_CLEANUP_DISCARD_TRIGGER_UIDS_KEY,
    collectScoringBaseDiscardTriggerEvents,
    finalizeCurrentScoringBase,
    isEarlyScoringCleanupSelfRecoveryTrigger,
} from './scoringFinalization';
import { getActiveResolutionFrame } from '../../../engine/systems/resolutionStack';

type SmashUpRuntimeSystemState = MatchState<SmashUpCore>['sys'] & {
    _smashupStartTurnWindowActive?: boolean;
    _ppseImmediateStartTurnProcessedMinionUids?: string[];
    _processedPlayedEvents?: Set<string>;
    _processedDestroyEvents?: Set<string>;
    _processedAffectEvents?: Set<string>;
    _processedTitanPositionEvents?: Set<string>;
    _processedTitanRemovedEvents?: Set<string>;
    _processedMunchkinMonsterPlayedEvents?: Set<string>;
    _processedMunchkinMonsterDefeatedEvents?: Set<string>;
    _processedImmediateExtraEvents?: Set<string>;
    _processedActionReturnToHandPromptEvents?: Set<string>;
    [key: string]: unknown;
};

function getSmashUpRuntimeSys(state: MatchState<SmashUpCore>): SmashUpRuntimeSystemState {
    return state.sys as SmashUpRuntimeSystemState;
}

function createReactionQueueFallbackState(core: SmashUpCore): MatchState<SmashUpCore> {
    return {
        core,
        sys: createInitialSystemState([], []),
    };
}

function createUnreducedPostProcessEventPredicate(
    alreadyReducedInputEvents: readonly SmashUpEvent[],
    inputEventsAlreadyReduced: boolean,
): (event: SmashUpEvent) => boolean {
    if (!inputEventsAlreadyReduced) {
        return () => true;
    }

    const remainingAlreadyReducedInputs = new Map<SmashUpEvent, number>();
    for (const event of alreadyReducedInputEvents) {
        remainingAlreadyReducedInputs.set(event, (remainingAlreadyReducedInputs.get(event) ?? 0) + 1);
    }

    return (event: SmashUpEvent): boolean => {
        const remaining = remainingAlreadyReducedInputs.get(event) ?? 0;
        if (remaining <= 0) {
            return true;
        }
        if (remaining === 1) {
            remainingAlreadyReducedInputs.delete(event);
        } else {
            remainingAlreadyReducedInputs.set(event, remaining - 1);
        }
        return false;
    };
}

function materializeReturnedPostProcessEvents(
    matchState: MatchState<SmashUpCore>,
    baseCore: SmashUpCore,
    returnedEvents: readonly SmashUpEvent[],
    alreadyReducedInputEvents: readonly SmashUpEvent[],
    inputEventsAlreadyReduced: boolean,
): MatchState<SmashUpCore> {
    const shouldApplyEvent = createUnreducedPostProcessEventPredicate(
        alreadyReducedInputEvents,
        inputEventsAlreadyReduced,
    );
    let materializedCore = baseCore;

    for (const event of returnedEvents) {
        if (!shouldApplyEvent(event)) continue;
        materializedCore = applyPostProcessPrefixEvent(materializedCore, event);
    }

    if (materializedCore === matchState.core) {
        return matchState;
    }

    return {
        ...matchState,
        core: materializedCore,
    };
}

function buildActionReturnToHandPromptKey(event: ActionReturnToHandOptionArmedEvent): string {
    return [
        event.type,
        event.payload.playerId,
        event.payload.ownerId,
        event.payload.cardUid,
        event.payload.reason,
        event.timestamp ?? 0,
    ].join(':');
}

function queueActionReturnToHandPrompts(
    state: MatchState<SmashUpCore>,
    events: SmashUpEvent[],
    now: number,
): MatchState<SmashUpCore> {
    const runtimeSys = getSmashUpRuntimeSys(state);
    let processedKeys = runtimeSys._processedActionReturnToHandPromptEvents;
    if (!processedKeys) {
        processedKeys = new Set<string>();
        runtimeSys._processedActionReturnToHandPromptEvents = processedKeys;
    }

    let nextState = state;
    for (const rawEvent of events) {
        if (rawEvent.type !== SU_EVENTS.ACTION_RETURN_TO_HAND_OPTION_ARMED) continue;
        const event = rawEvent as ActionReturnToHandOptionArmedEvent;
        const promptKey = buildActionReturnToHandPromptKey(event);
        if (processedKeys.has(promptKey)) continue;
        processedKeys.add(promptKey);

        nextState = queueActionReturnToHandPrompt(nextState, event);
    }

    return nextState;
}

// ============================================================================

// ============================================================================

function collectPhaseTwoOngoingExtraEvents(
    core: SmashUpCore,
    playerId: PlayerId,
    now: number,
): SmashUpEvent[] {
    const events: SmashUpEvent[] = [];

    for (let baseIndex = 0; baseIndex < core.bases.length; baseIndex += 1) {
        const base = core.bases[baseIndex];

        for (const minion of base.minions) {
            if (minion.defId === 'wizard_archmage' && minion.controller === playerId) {
                events.push(grantExtraAction(playerId, 'wizard_archmage', now, { playTiming: 'banked' }));
            }
        }

        for (const ongoing of base.ongoingActions) {
            const ongoingControllerId = (ongoing.metadata?.sourceControllerId as PlayerId | undefined) ?? ongoing.ownerId;
            if (ongoing.defId === 'trickster_enshrouding_mist' && ongoingControllerId === playerId) {
                events.push(grantExtraMinion(playerId, 'trickster_enshrouding_mist', now, baseIndex, { playTiming: 'banked' }));
            }
        }

    }

    return events;
}

function collectQualifiedPlayerPowers(
    core: SmashUpCore,
    base: BaseInPlay,
    baseIndex: number,
): Map<PlayerId, number> {
    const playersWithMinions = new Set<PlayerId>(
        base.minions.map(minion => minion.controller),
    );
    const playerPowers = new Map<PlayerId, number>();

    for (const playerId of Object.keys(core.players) as PlayerId[]) {
        const power = getPlayerEffectivePowerOnBase(core, base, baseIndex, playerId);
        if (power > 0 || playersWithMinions.has(playerId)) {
            playerPowers.set(playerId, power);
        }
    }

    return playerPowers;
}

function getPlayersWithPlayableAfterScoringResponses(
    state: MatchState<SmashUpCore>,
    sourceBaseIndex: number,
    now: number,
): PlayerId[] {
    const playablePlayers: PlayerId[] = [];

    for (const playerId of Object.keys(state.core.players) as PlayerId[]) {
        const player = state.core.players[playerId];
        if (!player) continue;

        const probeSession: SmashUpReactionSession = {
            frameId: `afterScoring_probe_${playerId}_${now}`,
            frameKind: 'score-after',
            phase: 'optional',
            activePlayerId: playerId,
            currentPlayerId: playerId,
            consecutivePasses: 0,
            passedPlayerIds: [],
            sourceBaseIndex,
            responseWindowType: 'afterScoring',
        };

        if (hasSmashUpResponderDrivenReactionOptions(state, probeSession, now)) {
            playablePlayers.push(playerId);
        }
    }

    return playablePlayers;
}

function getEarlyScoringCleanupDiscardTriggerUids(state: MatchState<SmashUpCore>): Set<string> {
    const raw = getSmashUpRuntimeSys(state)[EARLY_SCORING_CLEANUP_DISCARD_TRIGGER_UIDS_KEY];
    return new Set(Array.isArray(raw) ? raw.filter((uid): uid is string => typeof uid === 'string') : []);
}

function markEarlyScoringCleanupDiscardTriggerUids(
    state: MatchState<SmashUpCore>,
    triggerUids: string[],
): MatchState<SmashUpCore> {
    if (triggerUids.length === 0) return state;
    const existing = getEarlyScoringCleanupDiscardTriggerUids(state);
    for (const uid of triggerUids) {
        existing.add(uid);
    }
    return {
        ...state,
        sys: {
            ...state.sys,
            [EARLY_SCORING_CLEANUP_DISCARD_TRIGGER_UIDS_KEY]: [...existing],
        } as typeof state.sys,
    };
}

function getQueuedTriggerMinionUids(eventsToInspect: SmashUpEvent[]): string[] {
    return eventsToInspect.flatMap((event) => {
        if (event.type !== SU_EVENTS.TRIGGER_QUEUED) return [];
        const triggers = (event as TriggerQueuedEvent).payload.triggers;
        if (!Array.isArray(triggers)) return [];
        return triggers
            .map((trigger) => trigger.triggerMinionUid)
            .filter((uid: unknown): uid is string => typeof uid === 'string');
    });
}

type TurnEndAdvancePayload = Omit<TurnEndedEvent['payload'], 'playerId'>;

function buildTurnEndAdvancePayload(core: SmashUpCore): TurnEndAdvancePayload {
    const currentPlayerId = getCurrentPlayerId(core);
    const activeExtraTurn = core.activeExtraTurn;
    if (activeExtraTurn && activeExtraTurn.playerId === currentPlayerId) {
        return {
            nextPlayerIndex: activeExtraTurn.returnToPlayerIndex,
            completedExtraTurn: true,
        };
    }

    const queuedExtraTurn = core.pendingExtraTurns?.[0];
    if (queuedExtraTurn) {
        const queuedPlayerIndex = core.turnOrder.indexOf(queuedExtraTurn.playerId);
        if (queuedPlayerIndex >= 0) {
            return {
                nextPlayerIndex: queuedPlayerIndex,
                extraTurnPlayerId: queuedExtraTurn.playerId,
                extraTurnReturnToPlayerIndex: queuedExtraTurn.returnToPlayerIndex,
                extraTurnReason: queuedExtraTurn.reason,
            };
        }
    }

    return {
        nextPlayerIndex: (core.currentPlayerIndex + 1) % core.turnOrder.length,
    };
}

function buildBaseRankings(
    core: SmashUpCore,
    baseIndex: number,
    baseDef: { vpAwards: number[] },
    playerPowers: Map<PlayerId, number>,
): { playerId: PlayerId; power: number; vp: number }[] {
    const sorted = Array.from(playerPowers.entries())
        .sort((a, b) => b[1] - a[1]);
    const rankings: { playerId: PlayerId; power: number; vp: number }[] = [];
    let index = 0;

    while (index < sorted.length) {
        const [, power] = sorted[index];
        let groupEnd = index;
        while (groupEnd + 1 < sorted.length && sorted[groupEnd + 1][1] === power) {
            groupEnd += 1;
        }

        const awardSlot = index;
        const printedVp = awardSlot < 3 ? (baseDef.vpAwards[awardSlot] ?? 0) : 0;

        for (let i = index; i <= groupEnd; i += 1) {
            const playerId = sorted[i][0];
            rankings.push({
                playerId,
                power,
                vp: getModifiedBaseVp(core, baseIndex, playerId, printedVp),
            });
        }

        index = groupEnd + 1;
    }

    return rankings;
}

function getLockedScoringBaseIndices(core: SmashUpCore): number[] {
    return getRealtimeScoringEligibleBaseIndices(core);
}

function ensureScoreBasesSession(state: MatchState<SmashUpCore>): MatchState<SmashUpCore> {
    if (getScoringSession(state)) {
        return state;
    }
    const lockedIndices = getLockedScoringBaseIndices(state.core);
    if (lockedIndices.length === 0) {
        return state;
    }
    return setScoringSession(state, createScoringSession(state.core, lockedIndices));
}

function refreshPendingScoringBaseRefs(state: MatchState<SmashUpCore>): MatchState<SmashUpCore> {
    const session = getScoringSession(state);
    if (!session || session.currentBaseRef) {
        return state;
    }
    const liveRefs = getRealtimeScoringEligibleBaseIndices(state.core)
        .map((baseIndex) => createScoringBaseRef(state.core, baseIndex))
        .filter((baseRef): baseRef is SmashUpScoringBaseRef => !!baseRef)
        .filter((baseRef) => !session.completedBaseRefs.some((completedRef) => isSameScoringBaseRef(completedRef, baseRef)));

    return updateScoringSession(state, (currentSession) => currentSession
        ? {
            ...currentSession,
            lockedBaseRefs: liveRefs,
        }
        : currentSession);
}

function buildMultiBaseScoringInteraction(
    state: MatchState<SmashUpCore>,
    playerId: PlayerId,
    now: number,
    baseRefs: SmashUpScoringBaseRef[],
) {
    const candidates = baseRefs
        .map((ref) => {
            const baseIndex = resolveScoringBaseRefSlotIndex(state, ref);
            if (baseIndex === undefined) return null;
            const base = state.core.bases[baseIndex];
            if (!base) return null;
            const baseDef = getBaseDef(base.defId);
            const totalPower = getTotalEffectivePowerOnBase(state.core, base, baseIndex);
            const ownPower = getPlayerEffectivePowerOnBase(state.core, base, baseIndex, playerId);
            const bestOpponentPower = Object.keys(state.core.players)
                .filter(candidatePlayerId => candidatePlayerId !== playerId)
                .reduce((best, candidatePlayerId) => {
                    const power = getPlayerEffectivePowerOnBase(state.core, base, baseIndex, candidatePlayerId as PlayerId);
                    return Math.max(best, power);
                }, 0);
            return {
                baseIndex,
                label: `${baseDef?.name ?? `基地 ${baseIndex + 1}`} (力量 ${totalPower}/${baseDef?.breakpoint ?? '?'})`,
                estimatedSwing: ownPower - bestOpponentPower,
            };
        })
        .filter(Boolean) as Array<{ baseIndex: number; label: string; estimatedSwing: number }>;

    if (candidates.length === 0) {
        return undefined;
    }

    const hintByBaseIndex = new Map(candidates.map(candidate => [candidate.baseIndex, candidate.estimatedSwing]));

    const options: PromptOption<{ baseIndex: number; baseDefId?: string }>[] = buildBaseTargetOptions(candidates, state.core).map((option) => ({
        ...option,
        _ai: {
            targetKind: 'base',
            relationToActor: 'self',
            derivedFrom: 'explicit',
            estimatedSwing: hintByBaseIndex.get(option.value?.baseIndex ?? -1),
        },
    }));

    return createAbilityRuntimeSimpleChoice(
        `multi_base_scoring_${now}`,
        playerId,
        candidates.length === 1 ? '计分最后一个基地' : '选择先计分的基地',
        options,
        { sourceId: 'multi_base_scoring', targetType: 'base' },
    );
}

function countDiscardedCardUid(cards: readonly CardInstance[], uid: string): number {
    return cards.filter(card => card.uid === uid).length;
}

function queueBaseClearedMinionDiscardTriggers(input: {
    preClearCore: SmashUpCore;
    postClearCore: SmashUpCore;
    clearEvent: BaseClearedEvent;
    random: RandomFn;
    matchState?: MatchState<SmashUpCore>;
}): { events: SmashUpEvent[]; core: SmashUpCore; matchState?: MatchState<SmashUpCore> } {
    const { preClearCore, postClearCore, clearEvent, random } = input;
    const baseIndex = clearEvent.payload.baseIndex;
    const clearedBase = preClearCore.bases[baseIndex];
    if (!clearedBase) {
        return { events: [], core: postClearCore, matchState: input.matchState };
    }

    const events: SmashUpEvent[] = [];
    let core = postClearCore;
    let matchState = input.matchState ? { ...input.matchState, core } : undefined;
    const baseKey = clearEvent.payload.baseInstanceId ?? `${baseIndex}:${clearEvent.payload.baseDefId}`;
    const frameId = `base-cleared-minion-discarded-frame:${baseKey}:${clearEvent.timestamp}`;
    const triggers: TriggerQueuedEvent['payload']['triggers'] = [];
    for (const minion of clearedBase.minions) {
        const ownerDiscardBefore = preClearCore.players[minion.owner]?.discard ?? [];
        const ownerDiscardAfter = postClearCore.players[minion.owner]?.discard ?? [];
        if (countDiscardedCardUid(ownerDiscardAfter, minion.uid) <= countDiscardedCardUid(ownerDiscardBefore, minion.uid)) {
            continue;
        }

        const sourceEventId = `base-cleared-minion-discarded:${baseKey}:minion:${minion.uid}:${clearEvent.timestamp}`;
        const queued = collectTriggers(preClearCore, 'onMinionDiscardedFromBase', {
            state: preClearCore,
            matchState,
            playerId: minion.controller,
            baseIndex,
            triggerMinionUid: minion.uid,
            triggerMinionDefId: minion.defId,
            triggerMinionPower: getEffectivePower(preClearCore, minion, baseIndex),
            triggerMinion: minion,
            controllerId: minion.controller,
            reason: 'base_cleared',
            frameId,
            sourceEventId,
            random,
            now: clearEvent.timestamp,
        });
        if (!queued) continue;
        triggers.push(...queued.payload.triggers);
    }

    if (triggers.length > 0) {
        const queued: TriggerQueuedEvent = {
            type: SU_EVENTS.TRIGGER_QUEUED,
            payload: { triggers },
            timestamp: clearEvent.timestamp,
        };
        events.push(queued);
        core = applyTriggerQueueFactEvent(core, queued);
        if (matchState) {
            matchState = { ...matchState, core };
        }
    }

    return { events, core, matchState };
}

function buildDeferredPostScoringEvents(input: {
    updatedCore: SmashUpCore;
    scoringBase: BaseInPlay;
    base: BaseInPlay;
    baseIndex: number;
    newBaseDeck: string[];
    now: number;
    random?: RandomFn;
}): { postScoringEvents: SmashUpEvent[]; newBaseDeck: string[] } {
    const {
        updatedCore,
        scoringBase,
        base,
        baseIndex,
        now,
        random,
    } = input;
    let newBaseDeck = [...(updatedCore.baseDeck ?? input.newBaseDeck)];
    const postScoringEvents: SmashUpEvent[] = [];

    if (updatedCore.pendingMunchkinTreasureReward) {
        const distributeTreasureRewardEvt: MunchkinTreasureRewardDistributedEvent = {
            type: SU_EVENTS.MUNCHKIN_TREASURE_REWARD_DISTRIBUTED,
            payload: {
                baseIndex,
                ...(scoringBase.instanceId ? { baseInstanceId: scoringBase.instanceId } : {}),
                reason: 'munchkin_scoring_treasure_reward',
            },
            timestamp: now,
        };
        postScoringEvents.push(distributeTreasureRewardEvt);
    }

    const clearEvt: BaseClearedEvent = {
        type: SU_EVENTS.BASE_CLEARED,
        payload: { baseIndex, baseDefId: scoringBase.defId, baseInstanceId: scoringBase.instanceId },
        timestamp: now,
    };
    postScoringEvents.push(clearEvt);

    if (newBaseDeck.length === 0) {
        const pool = [...(updatedCore.baseDiscard ?? []), base.defId];
        const rebuiltDeck = (random?.shuffle ? random.shuffle(pool) : [...pool]);
        const shuffleEvt: BaseDeckShuffledEvent = {
            type: SU_EVENTS.BASE_DECK_SHUFFLED,
            payload: {
                newBaseDeckDefIds: rebuiltDeck,
                reason: 'base_deck_empty_reshuffle_discard',
                clearBaseDiscard: true,
            },
            timestamp: now,
        };
        postScoringEvents.push(shuffleEvt);
        newBaseDeck = rebuiltDeck;
    }

    if (newBaseDeck.length > 0) {
        const newBaseDefId = newBaseDeck[0];
        const replaceEvt: BaseReplacedEvent = {
            type: SU_EVENTS.BASE_REPLACED,
            payload: {
                baseIndex,
                oldBaseDefId: scoringBase.defId,
                newBaseDefId,
                oldBaseInstanceId: scoringBase.instanceId,
            },
            timestamp: now,
        };
        postScoringEvents.push(replaceEvt);
        newBaseDeck = newBaseDeck.slice(1);
    }

    return { postScoringEvents, newBaseDeck };
}

function ensureScoringFramePostScoringEventsRegistered(input: {
    matchState: MatchState<SmashUpCore> | undefined;
    currentBaseRef: SmashUpScoringBaseRef | undefined;
    updatedCore: SmashUpCore;
    scoringBase: BaseInPlay;
    base: BaseInPlay;
    baseIndex: number;
    newBaseDeck: string[];
    now: number;
    random?: RandomFn;
}): { matchState: MatchState<SmashUpCore> | undefined; newBaseDeck: string[]; registered: boolean } {
    const { matchState, currentBaseRef } = input;
    if (!matchState || !currentBaseRef) {
        return { matchState, newBaseDeck: input.newBaseDeck, registered: false };
    }
    if ((getDeferredPostScoringEvents(matchState) ?? []).length > 0) {
        return { matchState, newBaseDeck: input.newBaseDeck, registered: true };
    }

    const built = buildDeferredPostScoringEvents(input);
    return {
        matchState: appendScoringFrameDeferredPayload(matchState, {
            deferredEvents: serializePostScoringEvents(built.postScoringEvents),
        }),
        newBaseDeck: built.newBaseDeck,
        registered: true,
    };
}

function continueScoringAfterAwardCommitted(input: {
    events: SmashUpEvent[];
    updatedCore: SmashUpCore;
    scoringBase: BaseInPlay;
    base: BaseInPlay;
    baseDef: NonNullable<ReturnType<typeof getBaseDef>>;
    baseIndex: number;
    baseDeck: string[];
    newBaseDeck: string[];
    pid: PlayerId;
    now: number;
    rng: RandomFn;
    random?: RandomFn;
    matchState?: MatchState<SmashUpCore>;
    currentBaseRef?: SmashUpScoringBaseRef;
    rankings: BaseScoredEvent['payload']['rankings'];
}): { events: SmashUpEvent[]; newBaseDeck: string[]; matchState?: MatchState<SmashUpCore> } {
    const {
        events,
        base,
        baseIndex,
        pid,
        now,
        rng,
        random,
        currentBaseRef,
        rankings,
    } = input;
    const { scoringBase } = input;
    let { updatedCore, newBaseDeck } = input;
    const initialMatchState = input.matchState;
    if (!initialMatchState || !currentBaseRef || !getScoringSession(initialMatchState)) {
        throw new Error('SmashUp scoreBases after-award continuation requires an active scoring session/baseRef');
    }
    let ms: MatchState<SmashUpCore> = initialMatchState;
    const resolveScoringReactionQueue = (state: MatchState<SmashUpCore>) =>
        maybeResolveReactionQueue(state, rng, now);

    const scoringSessionAtEntry = getScoringSession(ms);
    const afterScoringCore = updatedCore;
    const interactionBeforeAfterScoring = ms?.sys?.interaction?.current?.id ?? null;
    const queueLenBeforeAfterScoring = ms?.sys?.interaction?.queue?.length ?? 0;

    const alreadyTriggeredAfterScoring = updatedCore.afterScoringTriggeredBases?.includes(baseIndex) ?? false;
    const afterScoringFrameId = `score-after:${baseIndex}:${now}`;

    if (
        ms
        && currentBaseRef
        && (
            scoringSessionAtEntry?.currentStep === 'awaiting-after-scoring-reduce'
            || scoringSessionAtEntry?.currentStep === 'awaiting-after-reaction-reduce'
        )
    ) {
        ms = updateScoringSession({ ...ms, core: updatedCore }, (session) => session
            ? {
                ...session,
                currentBaseRef,
                currentStep: 'resolving-base',
            }
            : session,
        );
        const registeredPostScoring = ensureScoringFramePostScoringEventsRegistered({
            matchState: ms,
            currentBaseRef,
            updatedCore,
            scoringBase,
            base,
            baseIndex,
            newBaseDeck,
            now,
            random,
        });
        ms = registeredPostScoring.matchState ?? ms;
        newBaseDeck = registeredPostScoring.newBaseDeck;
        if (!getSmashUpReactionSession(ms)) {
            ms = startSmashUpReactionSession(ms, {
                frameId: afterScoringFrameId,
                frameKind: 'score-after',
                responseWindowType: 'afterScoring',
                sourceBaseIndex: baseIndex,
            });
        }
        const resumedAfterScoring = resolveScoringReactionQueue(ms);
        if (resumedAfterScoring) {
            events.push(...resumedAfterScoring.events);
            ms = resumedAfterScoring.state;
            updatedCore = resumedAfterScoring.state.core;

            if (resumedAfterScoring.events.length > 0) {
                ms = updateScoringSession(ms, (session) => session
                    ? {
                        ...session,
                        currentBaseRef,
                        currentStep: 'awaiting-after-reaction-reduce',
                    }
                    : session,
                );
                return { events, newBaseDeck, matchState: ms };
            }
        }
        if (ms.sys.interaction?.current || getSmashUpReactionSession(ms)) {
            ms = updateScoringSession(ms, (session) => session
                ? {
                    ...session,
                    currentBaseRef,
                    currentStep: getSmashUpReactionSession(ms!)
                        ? 'awaiting-response-window'
                        : 'awaiting-interactions',
                }
                : session,
            );
            // 不能在这里直接返回：清场 / 换基地的 deferred payload 也必须由
            // scoring frame 在打开 After Scoring 反应窗口的这一轮登记。否则窗口
            // 结束后虽然不会重复 BASE_SCORED，但也没有可执行的 BASE_CLEARED /
            // BASE_REPLACED。
        }
    }

    if (!alreadyTriggeredAfterScoring) {
        const armedSpecials = (updatedCore.pendingAfterScoringSpecials ?? []).filter(
            s => s.baseIndex === baseIndex
        );

        for (const armed of armedSpecials) {
            if (hasRegisteredTrigger(armed.sourceDefId, 'afterScoring')) {
                continue;
            }
            const feedbackEvt: AbilityFeedbackEvent = {
                type: SU_EVENT_TYPES.ABILITY_FEEDBACK,
                payload: {
                    playerId: armed.playerId,
                    messageKey: 'actionLog.ability_not_implemented',
                },
                timestamp: now,
            };
            events.push(feedbackEvt);

            const consumedEvt: SpecialAfterScoringConsumedEvent = {
                type: SU_EVENT_TYPES.SPECIAL_AFTER_SCORING_CONSUMED,
                payload: {
                    sourceDefId: armed.sourceDefId,
                    playerId: armed.playerId,
                    baseIndex,
                    cardUid: armed.cardUid,
                },
                timestamp: now,
            };
            events.push(consumedEvt);
        }

        const queuedAfterBase = collectBaseAbilityTriggers({
            core: updatedCore,
            timing: 'afterScoring',
            ownerPlayerId: pid,
            baseIndex,
            rankings,
            frameId: afterScoringFrameId,
            sourceEventId: afterScoringFrameId,
            now,
        });
        if (queuedAfterBase) {
            events.push(queuedAfterBase as unknown as SmashUpEvent);
        }

        const queuedAfterOngoing = collectTriggers(updatedCore, 'afterScoring', {
            state: updatedCore,
            playerId: pid,
            baseIndex,
            rankings,
            matchState: ms,
            frameId: afterScoringFrameId,
            sourceEventId: afterScoringFrameId,
            random: rng,
            now,
        });
        if (queuedAfterOngoing) {
            events.push(queuedAfterOngoing);
        }
        const hasAfterScoringTriggerWork = armedSpecials.length > 0 || !!queuedAfterBase || !!queuedAfterOngoing;

        const markEvent = {
            type: SU_EVENT_TYPES.AFTER_SCORING_TRIGGERED,
            payload: { baseIndex },
            timestamp: now,
        };
        events.push(markEvent as unknown as SmashUpEvent);
        const hasAfterScoringResponseCards =
            getPlayersWithPlayableAfterScoringResponses({ ...ms, core: afterScoringCore }, baseIndex, now).length > 0;
        if (hasAfterScoringTriggerWork || hasAfterScoringResponseCards) {
            ms = updateScoringSession(ms, (session) => session
                ? {
                    ...session,
                    currentBaseRef,
                    currentStep: 'awaiting-after-scoring-reduce',
                }
                : session,
            );
            const registeredPostScoring = ensureScoringFramePostScoringEventsRegistered({
                matchState: ms,
                currentBaseRef,
                updatedCore,
                scoringBase,
                base,
                baseIndex,
                newBaseDeck,
                now,
                random,
            });
            ms = registeredPostScoring.matchState ?? ms;
            newBaseDeck = registeredPostScoring.newBaseDeck;
            return { events, newBaseDeck, matchState: ms };
        }
    }

    const interactionAfter = ms?.sys?.interaction?.current?.id ?? null;
    const queueLenAfter = ms?.sys?.interaction?.queue?.length ?? 0;
    const afterScoringCreatedInteraction =
        (interactionAfter !== null && interactionAfter !== interactionBeforeAfterScoring) ||
        (queueLenAfter > queueLenBeforeAfterScoring) ||
        !!(ms && getSmashUpReactionSession(ms));

    const playersWithAfterScoringCards = ms
        ? getPlayersWithPlayableAfterScoringResponses({ ...ms, core: afterScoringCore }, baseIndex, now)
        : [];

    const postScoringPayloadAlreadyRegistered = Boolean(ms && (getDeferredPostScoringEvents(ms) ?? []).length > 0);
    const builtPostScoring = postScoringPayloadAlreadyRegistered
        ? { postScoringEvents: [] as SmashUpEvent[], newBaseDeck }
        : buildDeferredPostScoringEvents({
            updatedCore,
            scoringBase,
            base,
            baseIndex,
            newBaseDeck,
            now,
            random,
        });
    const postScoringEvents = builtPostScoring.postScoringEvents;
    newBaseDeck = builtPostScoring.newBaseDeck;

    const serializedDeferredEvents = serializePostScoringEvents(postScoringEvents);
    const waitingStep = afterScoringCreatedInteraction || playersWithAfterScoringCards.length > 0
        ? getSmashUpReactionSession(ms)
            ? 'awaiting-response-window'
            : 'awaiting-interactions'
        : 'awaiting-post-scoring-finalize';
    ms = updateScoringSession(ms, (session) => session
        ? {
            ...session,
            currentBaseRef,
            currentStep: waitingStep,
        }
        : session,
    );
    ms = appendScoringFrameDeferredPayload(ms, {
        deferredEvents: serializedDeferredEvents,
    });
    return { events, newBaseDeck, matchState: ms };
}

function scoreCurrentBaseInSession(
    core: SmashUpCore,
    baseIndex: number,
    baseDeck: string[],
    pid: PlayerId,
    now: number,
    random?: RandomFn,
    matchState?: MatchState<SmashUpCore>,
): { events: SmashUpEvent[]; newBaseDeck: string[]; matchState?: MatchState<SmashUpCore> } {
    // 响应窗口/交互在 matchState.core 上推进时，调用方传入的 core 可能还是旧快照。
    // 计分必须以最新 core 为准，否则会把计分前已销毁/移动的随从继续算进排名。
    if (matchState?.core) {
        core = matchState.core;
    }
    if (!matchState || !getScoringSession(matchState)) {
        throw new Error('SmashUp scoring executor requires an active scoring session');
    }

    // 默认 random（确定性回放，计分中大多数 trigger 不需要随机）
    const rng: RandomFn = random ?? {
        random: () => 0.5,
        d: () => 1,
        range: (min: number) => min,
        shuffle: <T>(arr: T[]) => [...arr],
    };
    const events: SmashUpEvent[] = [];
    let ms = matchState;
    const resolveScoringReactionQueue = (state: MatchState<SmashUpCore>) =>
        maybeResolveReactionQueue(state, rng, now);
    let shouldOpenBeforeScoringWindow = false;
    const base = core.bases[baseIndex];
    if (!base) {
        throw new Error(`SmashUp scoring executor missing scoring base at slot ${baseIndex}`);
    }
    const baseDef = getBaseDef(base.defId)!;
    const currentBaseRef = createScoringBaseRef(core, baseIndex);
    if (!currentBaseRef) {
        throw new Error(`SmashUp scoring executor missing current scoring base ref at slot ${baseIndex}`);
    }
    const scoringSessionAtEntry = getScoringSession(ms);
    const beforeScoringFrameId = `score-before:${baseIndex}:${now}`;
    const whenScoringFrameId = `score-when:${baseIndex}:${now}`;

    if (scoringSessionAtEntry?.currentStep === 'awaiting-score-award-reduce') {
        const scoringBase = core.bases[baseIndex] ?? base;
        const result = scoringSessionAtEntry.currentResult;
        if (!result || !isSameScoringBaseRef(result.baseRef, currentBaseRef)) {
            throw new Error('SmashUp scoring executor missing locked scoring result');
        }
        const rankings = result.rankings;
        const resumedState = currentBaseRef
            ? updateScoringSession(ms!, (session) => session
                ? {
                    ...session,
                    currentBaseRef,
                    currentStep: 'resolving-base',
                }
                : session)
            : ms;
        return continueScoringAfterAwardCommitted({
            events,
            updatedCore: core,
            scoringBase,
            base,
            baseDef,
            baseIndex,
            baseDeck,
            newBaseDeck: baseDeck,
            pid,
            now,
            rng,
            random,
            matchState: resumedState,
            currentBaseRef,
            rankings,
        });
    }

    if (
        scoringSessionAtEntry?.currentStep === 'awaiting-after-scoring-reduce'
        || scoringSessionAtEntry?.currentStep === 'awaiting-after-reaction-reduce'
    ) {
        const scoringBase = core.bases[baseIndex] ?? base;
        const result = scoringSessionAtEntry.currentResult;
        if (!result || !isSameScoringBaseRef(result.baseRef, currentBaseRef)) {
            throw new Error('SmashUp scoring executor missing locked scoring result');
        }
        const rankings = result.rankings;
        return continueScoringAfterAwardCommitted({
            events,
            updatedCore: core,
            scoringBase,
            base,
            baseDef,
            baseIndex,
            baseDeck,
            newBaseDeck: baseDeck,
            pid,
            now,
            rng,
            random,
            matchState: ms,
            currentBaseRef,
            rankings,
        });
    }

    if (
        ms
        && currentBaseRef
        && (
            scoringSessionAtEntry?.currentStep === 'awaiting-before-scoring-reduce'
            || scoringSessionAtEntry?.currentStep === 'awaiting-before-reaction-reduce'
            || scoringSessionAtEntry?.currentStep === 'awaiting-before-response-window'
        )
    ) {
        ms = updateScoringSession({ ...ms, core }, (session) => session
            ? {
                ...session,
                currentBaseRef,
                currentStep: 'awaiting-before-response-window',
            }
            : session,
        );

        const resumedBeforeScoring = resolveScoringReactionQueue(ms);
        if (resumedBeforeScoring) {
            events.push(...resumedBeforeScoring.events);
            ms = resumedBeforeScoring.state;
            core = resumedBeforeScoring.state.core;

            if (resumedBeforeScoring.events.length > 0) {
                ms = updateScoringSession(ms, (session) => session
                    ? {
                        ...session,
                        currentBaseRef,
                        currentStep: 'awaiting-before-reaction-reduce',
                    }
                    : session,
                );
                return { events, newBaseDeck: baseDeck, matchState: ms };
            }

            if (ms.sys.interaction?.current || getSmashUpReactionSession(ms)) {
                return { events, newBaseDeck: baseDeck, matchState: ms };
            }
        }

        ms = updateScoringSession(ms, (session) => session
            ? {
                ...session,
                currentBaseRef,
                currentStep: 'resolving-base',
            }
            : session,
        );
        shouldOpenBeforeScoringWindow = true;
    }

    if (
        ms
        && currentBaseRef
        && (
            scoringSessionAtEntry?.currentStep === 'awaiting-when-scoring-reduce'
            || scoringSessionAtEntry?.currentStep === 'awaiting-when-reaction-reduce'
        )
    ) {
        ms = updateScoringSession({ ...ms, core }, (session) => session
            ? {
                ...session,
                currentBaseRef,
                currentStep: 'resolving-base',
            }
            : session,
        );

        const resumedWhenScoring = resolveScoringReactionQueue(ms);
        if (resumedWhenScoring) {
            events.push(...resumedWhenScoring.events);
            ms = resumedWhenScoring.state;
            core = resumedWhenScoring.state.core;

            if (resumedWhenScoring.events.length > 0) {
                ms = updateScoringSession(ms, (session) => session
                    ? {
                        ...session,
                        currentBaseRef,
                        currentStep: 'awaiting-when-reaction-reduce',
                    }
                    : session,
                );
                return { events, newBaseDeck: baseDeck, matchState: ms };
            }

            if (ms.sys.interaction?.current || getSmashUpReactionSession(ms)) {
                return { events, newBaseDeck: baseDeck, matchState: ms };
            }
        }
    }

    if (ms && currentBaseRef) {
        ms = updateScoringSession(ms, (session) => session
            ? {
                ...session,
                currentBaseRef,
                currentStep: 'resolving-base',
            }
            : session,
        );
    }
    const currentBaseSelectedForScoring = !!(
        ms
        && currentBaseRef
        && isSameScoringBaseRef(getScoringSession(ms)?.currentBaseRef, currentBaseRef)
    );
    if (
        currentBaseSelectedForScoring
        && (
            !Array.isArray(core.scoringEligibleBaseIndices)
            || core.scoringEligibleBaseIndices.length !== 1
            || core.scoringEligibleBaseIndices[0] !== baseIndex
        )
    ) {
        const currentBaseLockEvent = {
            type: SU_EVENTS.SCORING_ELIGIBLE_BASES_LOCKED,
            payload: { baseIndices: [baseIndex] },
            timestamp: now,
        } as unknown as SmashUpEvent;
        events.push(currentBaseLockEvent);
    }
    const newBaseDeck = baseDeck;

    const alreadyTriggeredBeforeScoring = core.beforeScoringTriggeredBases?.includes(baseIndex) ?? false;

    if (!alreadyTriggeredBeforeScoring) {
        const queuedBefore = collectTriggers(core, 'beforeScoring', {
            state: core,
            matchState: ms,
            playerId: pid,
            baseIndex,
            frameId: beforeScoringFrameId,
            sourceEventId: beforeScoringFrameId,
            random: rng,
            now,
        });
        if (queuedBefore) {
            events.push(queuedBefore);
        }

        const queuedBeforeBase = collectBaseAbilityTriggers({
            core,
            timing: 'beforeScoring',
            ownerPlayerId: pid,
            baseIndex,
            frameId: beforeScoringFrameId,
            sourceEventId: beforeScoringFrameId,
            now,
        });
        if (queuedBeforeBase) {
            events.push(queuedBeforeBase as unknown as SmashUpEvent);
        }
        const hasBeforeScoringTriggerWork = !!queuedBefore || !!queuedBeforeBase;

        // 发送事件标记该基地已触发 beforeScoring
        const markEvent = {
            type: SU_EVENT_TYPES.BEFORE_SCORING_TRIGGERED,
            payload: { baseIndex },
            timestamp: now,
        };
        events.push(markEvent as unknown as SmashUpEvent);

        if (hasBeforeScoringTriggerWork) {
            ms = updateScoringSession(ms, (session) => session
                ? {
                    ...session,
                    currentBaseRef,
                    currentStep: 'awaiting-before-scoring-reduce',
                }
                : session,
            );
            return { events, newBaseDeck: baseDeck, matchState: ms };
        }

        if (ms?.sys?.interaction?.current) {
            return { events, newBaseDeck: baseDeck, matchState: ms };
        }
    }

    let updatedCore = core;

    // 计分前响应窗口：允许 beforeScoring 交互与响应窗口优先完成
    if ((!alreadyTriggeredBeforeScoring || shouldOpenBeforeScoringWindow) && ms) {
        ms = { ...ms, core: updatedCore };
        if (shouldOpenBeforeScoringWindow && currentBaseRef) {
            ms = updateScoringSession(ms, (session) => session
                ? {
                    ...session,
                    currentBaseRef,
                    currentStep: 'resolving-base',
                }
                : session,
            );
        }
        ms = startSmashUpReactionSession(ms, {
            frameId: beforeScoringFrameId,
            frameKind: 'score-before',
            responseWindowType: 'meFirst',
            sourceBaseIndex: baseIndex,
        });
        const beforeSession = resolveScoringReactionQueue(ms);
        if (beforeSession) {
            events.push(...beforeSession.events);
            ms = beforeSession.state;
            updatedCore = beforeSession.state.core;
            if (beforeSession.events.length > 0) {
                ms = updateScoringSession(ms, (session) => session
                    ? {
                        ...session,
                        currentBaseRef,
                        currentStep: 'awaiting-before-reaction-reduce',
                    }
                    : session,
                );
                return { events, newBaseDeck: baseDeck, matchState: ms };
            }
        }
        if (ms.sys.interaction?.current || getSmashUpReactionSession(ms)) {
            return { events, newBaseDeck: baseDeck, matchState: ms };
        }
    }

    const updatedBaseAfterBefore = updatedCore.bases[baseIndex];
    // beforeScoring 处理后，如果该基地已不再达标，则本次计分直接跳过
    // （例如 pirate_king 移走随从导致基地力量降到 breakpoint 以下）
    if (!updatedBaseAfterBefore) {
        if (ms) ms = { ...ms, core: updatedCore };
        return { events, newBaseDeck: baseDeck, matchState: ms };
    }
    if (isBaseScoringSuppressed(updatedCore, baseIndex)) {
        if (ms) ms = { ...ms, core: updatedCore };
        return { events, newBaseDeck: baseDeck, matchState: ms };
    }
    const effectiveBreakpointAfterBefore = getEffectiveBreakpoint(updatedCore, baseIndex);
    const totalPowerAfterBefore = getTotalEffectivePowerOnBase(updatedCore, updatedBaseAfterBefore, baseIndex);
    const selectedBaseLocked = currentBaseSelectedForScoring
        || (updatedCore.scoringEligibleBaseIndices?.includes(baseIndex) ?? false);
    // 规则：只有已经被选择并开始结算的当前基地，即使 beforeScoring 链路中力量
    // 被压到 breakpoint 以下，也会继续完成本次计分。
    if (!selectedBaseLocked && totalPowerAfterBefore < effectiveBreakpointAfterBefore) {
        if (ms) ms = { ...ms, core: updatedCore };
        return { events, newBaseDeck: baseDeck, matchState: ms };
    }

    const updatedBase = updatedCore.bases[baseIndex];
    const playerPowers = collectQualifiedPlayerPowers(updatedCore, updatedBase, baseIndex);
    const preliminaryRankings = buildBaseRankings(updatedCore, baseIndex, baseDef, playerPowers);

    const alreadyTriggeredWhenScoring = updatedCore.whenScoringTriggeredBases?.includes(baseIndex) ?? false;
    if (!alreadyTriggeredWhenScoring) {
        const queuedWhenScoringBase = collectBaseAbilityTriggers({
            core: updatedCore,
            timing: 'whenScoring',
            ownerPlayerId: pid,
            baseIndex,
            rankings: preliminaryRankings,
            frameId: whenScoringFrameId,
            sourceEventId: whenScoringFrameId,
            now,
        });
        if (queuedWhenScoringBase) {
            events.push(queuedWhenScoringBase as unknown as SmashUpEvent);
        }
        const hasWhenScoringTriggerWork = !!queuedWhenScoringBase;

        const whenScoringTriggeredEvent = {
            type: SU_EVENT_TYPES.WHEN_SCORING_TRIGGERED,
            payload: { baseIndex },
            timestamp: now,
        };
        events.push(whenScoringTriggeredEvent as unknown as SmashUpEvent);
        if (hasWhenScoringTriggerWork) {
            ms = updateScoringSession(ms, (session) => session
                ? {
                    ...session,
                    currentBaseRef,
                    currentStep: 'awaiting-when-scoring-reduce',
                }
                : session,
            );
            return { events, newBaseDeck: baseDeck, matchState: ms };
        }
    }

    const scoringBase = updatedCore.bases[baseIndex] ?? updatedBase;
    const totalPower = getTotalEffectivePowerOnBase(updatedCore, scoringBase, baseIndex);
    const effectiveBreakpoint = getEffectiveBreakpoint(updatedCore, baseIndex);
    const scoredByLockedEligibility = totalPower < effectiveBreakpoint;
    const finalPlayerPowers = collectQualifiedPlayerPowers(updatedCore, scoringBase, baseIndex);
    const rankings = buildBaseRankings(updatedCore, baseIndex, baseDef, finalPlayerPowers);

    const minionBreakdowns: Record<PlayerId, MinionPowerBreakdown[]> = {};
    for (const m of scoringBase.minions) {
        const bd = getEffectivePowerBreakdown(updatedCore, m, baseIndex);
        if (!minionBreakdowns[m.controller]) minionBreakdowns[m.controller] = [];
        minionBreakdowns[m.controller].push({
            defId: m.defId,
            basePower: bd.basePower,
            finalPower: bd.finalPower,
            modifiers: [
                ...(bd.permanentModifier !== 0 ? [{ sourceDefId: m.defId, sourceName: 'actionLog.powerModifier.permanent', value: bd.permanentModifier }] : []),
                ...(bd.tempModifier !== 0 ? [{ sourceDefId: m.defId, sourceName: 'actionLog.powerModifier.temp', value: bd.tempModifier }] : []),
                ...bd.ongoingDetails.map(d => ({ sourceDefId: d.sourceDefId, sourceName: d.sourceName, value: d.value })),
            ],
        });
    }

    const scoreEvt: BaseScoredEvent = {
        type: SU_EVENTS.BASE_SCORED,
        payload: {
            baseIndex,
            baseDefId: scoringBase.defId,
            rankings,
            minionBreakdowns,
            totalPower,
            baseBreakpoint: baseDef.breakpoint,
            effectiveBreakpoint,
            scoredByLockedEligibility,
        },
        timestamp: now,
    };
    events.push(scoreEvt);

    const monsterTreasureRewardCount = (scoringBase.monsters ?? []).reduce((sum, monster) => (
        sum + (getMunchkinSpecialCardDescriptor(monster.defId)?.treasureReward ?? 0)
    ), 0);
    const munchkinTreasureRewardCount = Math.min(
        monsterTreasureRewardCount,
        updatedCore.treasureDeck?.length ?? 0,
    );
    const eligibleMunchkinRewardPlayerIds = rankings.map(ranking => ranking.playerId);
    if (
        munchkinTreasureRewardCount > 0
        && eligibleMunchkinRewardPlayerIds.length > 0
        && (updatedCore.treasureDeck?.length ?? 0) > 0
    ) {
        const revealEvent: MunchkinTreasureRewardRevealedEvent = {
            type: SU_EVENTS.MUNCHKIN_TREASURE_REWARD_REVEALED,
            payload: {
                baseIndex,
                baseDefId: scoringBase.defId,
                ...(scoringBase.instanceId ? { baseInstanceId: scoringBase.instanceId } : {}),
                count: munchkinTreasureRewardCount,
                eligiblePlayerIds: eligibleMunchkinRewardPlayerIds,
                nextRecipientIndex: 0,
                reason: 'munchkin_scoring_treasure_reward',
            },
            timestamp: now,
        };
        events.push(revealEvent);
    }

    ms = updateScoringSession(ms, (session) => session
        ? {
            ...session,
            currentBaseRef,
            currentResult: { baseRef: currentBaseRef, rankings: structuredClone(rankings) },
            currentStep: 'awaiting-score-award-reduce',
        }
        : session,
    );
    return { events, newBaseDeck, matchState: ms };
}

function scoreCurrentSessionBase(
    state: MatchState<SmashUpCore>,
    baseIndex: number,
    pid: PlayerId,
    now: number,
    random?: RandomFn,
): { events: SmashUpEvent[]; newBaseDeck: string[]; matchState?: MatchState<SmashUpCore> } {
    const session = getScoringSession(state);
    const currentBaseRef = session?.currentBaseRef;
    if (!session || !currentBaseRef) {
        throw new Error('SmashUp scoreBases 生产计分缺少当前 scoring session/baseRef');
    }

    const resolvedBaseIndex = resolveScoringBaseRefSlotIndex(state, currentBaseRef);
    if (resolvedBaseIndex !== baseIndex) {
        throw new Error('SmashUp scoreBases 生产计分 baseIndex 与当前 scoring session/baseRef 不一致');
    }

    const liveBaseRef = createScoringBaseRef(state.core, baseIndex);
    if (!isSameScoringBaseRef(liveBaseRef, currentBaseRef)) {
        throw new Error('SmashUp scoreBases 生产计分当前基地引用已失效');
    }

    return scoreCurrentBaseInSession(
        state.core,
        baseIndex,
        state.core.baseDeck,
        pid,
        now,
        random,
        state,
    );
}

export function registerMultiBaseScoringInteractionHandler(): void {
    // `multi_base_scoring` 已由 ability runtime prompt 接管。
    // 保留该入口作为幂等初始化点，避免旧初始化流程重复注册第二条续链。
}

registerAbilityRuntimePrompt('multi_base_scoring', (state, _playerId, value) => {
    const { baseIndex } = value as { baseIndex?: number };
    if (baseIndex === undefined) {
        return { state, events: [] };
    }

    const baseRef = createScoringBaseRef(state.core, baseIndex);
    if (!baseRef) {
        return { state, events: [] };
    }

    const nextState = ensureScoreBasesSession(state);
    return {
        state: updateScoringSession(nextState, (session) => session
            ? {
                ...session,
                currentBaseRef: baseRef,
                currentStep: 'resolving-base',
            }
            : session,
        ),
        events: [],
    };
});

function updateStartTurnFactPlayer(
    core: SmashUpCore,
    playerId: PlayerId,
    update: (player: PlayerState) => PlayerState,
): SmashUpCore {
    const player = core.players[playerId];
    if (!player) return core;
    return {
        ...core,
        players: {
            ...core.players,
            [playerId]: update(player),
        },
    };
}

function removeCardFromZones<TCard extends CardInstance>(cards: TCard[], cardUid: string): TCard[] {
    return cards.filter(card => card.uid !== cardUid);
}

function findCardInPlayerZones(player: PlayerState, cardUid: string): CardInstance | undefined {
    return player.hand.find(card => card.uid === cardUid)
        ?? player.deck.find(card => card.uid === cardUid)
        ?? player.discard.find(card => card.uid === cardUid)
        ?? player.storedCards?.find(card => card.uid === cardUid);
}

function applyStartTurnFactCardsDrawn(core: SmashUpCore, event: CardsDrawnEvent): SmashUpCore {
    const player = core.players[event.payload.playerId];
    if (!player || !event.payload.cardUids.some(uid => player.deck.some(card => card.uid === uid))) return core;
    return reduceCardsDrawnEvent(core, event);
}

function applyStartTurnFactDeckReshuffled(core: SmashUpCore, event: DeckReshuffledEvent): SmashUpCore {
    return updateStartTurnFactPlayer(core, event.payload.playerId, (player) => {
        const allCards = [...player.deck, ...player.discard];
        const cardMap = new Map(allCards.map(card => [card.uid, card]));
        const deckUidSet = new Set(event.payload.deckUids);
        const referencedCards = event.payload.deckUids
            .map(uid => cardMap.get(uid))
            .filter((card): card is CardInstance => card !== undefined);
        return {
            ...player,
            deck: [
                ...player.deck.filter(card => !deckUidSet.has(card.uid)),
                ...referencedCards,
            ],
            discard: player.discard.filter(card => !deckUidSet.has(card.uid)),
        };
    });
}

function applyStartTurnFactDeckReordered(core: SmashUpCore, event: SmashUpEvent): SmashUpCore {
    const payload = event.payload as {
        playerId: PlayerId;
        sourcePlayerId?: PlayerId;
        deckUids: string[];
    };
    const player = core.players[payload.playerId];
    if (!player) return core;

    const referencedUids = new Set(payload.deckUids);
    const cardLookup = new Map<string, CardInstance>();
    for (const card of [...player.hand, ...player.deck, ...player.discard]) {
        if (referencedUids.has(card.uid) && !cardLookup.has(card.uid)) {
            cardLookup.set(card.uid, card);
        }
    }

    const sourcePlayer = payload.sourcePlayerId && payload.sourcePlayerId !== payload.playerId
        ? core.players[payload.sourcePlayerId]
        : undefined;
    if (sourcePlayer) {
        for (const card of [...sourcePlayer.hand, ...sourcePlayer.deck, ...sourcePlayer.discard]) {
            if (referencedUids.has(card.uid) && !cardLookup.has(card.uid)) {
                cardLookup.set(card.uid, card);
            }
        }
    }

    const reorderedDeck = payload.deckUids
        .map(uid => cardLookup.get(uid))
        .filter((card): card is CardInstance => card !== undefined);
    const stripReferencedCards = (cards: CardInstance[]) => cards.filter(card => !referencedUids.has(card.uid));

    const players = {
        ...core.players,
        [payload.playerId]: {
            ...player,
            hand: sourcePlayer ? stripReferencedCards(player.hand) : player.hand,
            deck: reorderedDeck,
            discard: stripReferencedCards(player.discard),
        },
    };
    if (sourcePlayer && payload.sourcePlayerId) {
        players[payload.sourcePlayerId] = {
            ...sourcePlayer,
            hand: stripReferencedCards(sourcePlayer.hand),
            deck: stripReferencedCards(sourcePlayer.deck),
            discard: stripReferencedCards(sourcePlayer.discard),
        };
    }

    return { ...core, players };
}

function buildStartTurnFactPlayedMinion(event: MinionPlayedEvent): MinionOnBase {
    const {
        cardUid,
        defId,
        playerId,
        ownerId,
        power,
        fromDiscard,
        fromDeck,
        fromBuried,
        fromStored,
    } = event.payload;
    return {
        uid: cardUid,
        defId,
        controller: playerId,
        owner: ownerId ?? playerId,
        basePower: power,
        powerCounters: 0,
        powerModifier: 0,
        tempPowerModifier: 0,
        talentUsed: false,
        playedThisTurn: true,
        attachedActions: [],
        metadata: (fromDiscard || fromDeck || fromBuried || fromStored)
            ? { playedFrom: fromDiscard ? 'discard' : fromDeck ? 'deck' : fromBuried ? 'buried' : 'stored' }
            : undefined,
    };
}

function applyStartTurnFactMinionPlayed(core: SmashUpCore, event: MinionPlayedEvent): SmashUpCore {
    const player = core.players[event.payload.playerId];
    if (!player) return core;
    const resolvedBaseIndex = resolveLiveBaseIndex(core, event.payload.baseIndex, event.payload.baseDefId)
        ?? event.payload.baseIndex;
    if (!core.bases[resolvedBaseIndex]) return core;

    const cardInHand = player.hand.some(card => card.uid === event.payload.cardUid);
    const cardInDeck = player.deck.some(card => card.uid === event.payload.cardUid);
    const shouldRemoveFromHand = !event.payload.fromDiscard
        && !event.payload.fromBuried
        && !event.payload.fromStored
        && (!event.payload.fromDeck || cardInHand);
    const nextPlayer: PlayerState = {
        ...player,
        hand: event.payload.allowImplicitSource || shouldRemoveFromHand
            ? removeCardFromZones(player.hand, event.payload.cardUid)
            : player.hand,
        discard: event.payload.allowImplicitSource || event.payload.fromDiscard
            ? removeCardFromZones(player.discard, event.payload.cardUid)
            : player.discard,
        deck: event.payload.allowImplicitSource || (event.payload.fromDeck && cardInDeck)
            ? removeCardFromZones(player.deck, event.payload.cardUid)
            : player.deck,
        storedCards: event.payload.allowImplicitSource || event.payload.fromStored
            ? removeCardFromZones(player.storedCards ?? [], event.payload.cardUid)
            : player.storedCards,
    };

    return {
        ...core,
        players: {
            ...core.players,
            [event.payload.playerId]: nextPlayer,
        },
        bases: core.bases.map((base, index) => {
            if (index !== resolvedBaseIndex) return base;
            return {
                ...base,
                minions: [...base.minions, buildStartTurnFactPlayedMinion(event)],
                buriedCards: event.payload.fromBuried
                    ? (base.buriedCards ?? []).filter(card => card.uid !== event.payload.cardUid)
                    : base.buriedCards,
            };
        }),
    };
}

function applyStartTurnFactMinionDestroyed(core: SmashUpCore, event: MinionDestroyedEvent): SmashUpCore {
    const { minionUid, minionDefId, fromBaseIndex, ownerId } = event.payload;
    const base = core.bases[fromBaseIndex];
    if (!base) return core;
    const minion = base.minions.find(candidate => candidate.uid === minionUid);
    const owner = core.players[ownerId];
    if (!owner) return core;
    const destroyedCard: CardInstance = {
        uid: minionUid,
        defId: minion?.defId ?? minionDefId,
        type: getCardDef(minion?.defId ?? minionDefId)?.type ?? 'minion',
        owner: ownerId,
    };
    return {
        ...core,
        players: {
            ...core.players,
            [ownerId]: {
                ...owner,
                discard: owner.discard.some(card => card.uid === minionUid)
                    ? owner.discard
                    : [...owner.discard, destroyedCard],
            },
        },
        bases: core.bases.map((entry, index) => index !== fromBaseIndex
            ? entry
            : { ...entry, minions: entry.minions.filter(candidate => candidate.uid !== minionUid) }),
    };
}

function applyStartTurnFactMinionReturned(core: SmashUpCore, event: SmashUpEvent): SmashUpCore {
    const payload = event.payload as {
        minionUid: string;
        minionDefId: string;
        fromBaseIndex: number;
        toPlayerId: PlayerId;
    };
    const base = core.bases[payload.fromBaseIndex];
    const player = core.players[payload.toPlayerId];
    if (!base || !player) return core;
    const minion = base.minions.find(candidate => candidate.uid === payload.minionUid);
    const returnedCard: CardInstance = {
        uid: payload.minionUid,
        defId: minion?.defId ?? payload.minionDefId,
        type: getCardDef(minion?.defId ?? payload.minionDefId)?.type ?? 'minion',
        owner: minion?.owner ?? payload.toPlayerId,
    };
    return {
        ...core,
        players: {
            ...core.players,
            [payload.toPlayerId]: {
                ...player,
                hand: player.hand.some(card => card.uid === payload.minionUid)
                    ? player.hand
                    : [...player.hand, returnedCard],
            },
        },
        bases: core.bases.map((entry, index) => index !== payload.fromBaseIndex
            ? entry
            : { ...entry, minions: entry.minions.filter(candidate => candidate.uid !== payload.minionUid) }),
    };
}

function applyStartTurnFactBuriedReturnedToHand(core: SmashUpCore, event: SmashUpEvent): SmashUpCore {
    const payload = event.payload as {
        playerId: PlayerId;
        cardUid: string;
        defId: string;
        baseIndex: number;
    };
    const player = core.players[payload.playerId];
    const base = core.bases[payload.baseIndex];
    if (!player || !base) return core;
    const buried = (base.buriedCards ?? []).find(card => card.uid === payload.cardUid);
    const def = getCardDef(buried?.defId ?? payload.defId);
    const returnedCard: CardInstance = {
        uid: payload.cardUid,
        defId: buried?.defId ?? payload.defId,
        type: def?.type ?? 'action',
        owner: buried?.trueOwnerId ?? payload.playerId,
    };
    return {
        ...core,
        players: {
            ...core.players,
            [payload.playerId]: {
                ...player,
                hand: player.hand.some(card => card.uid === payload.cardUid)
                    ? player.hand
                    : [...player.hand, returnedCard],
            },
        },
        bases: core.bases.map((entry, index) => index !== payload.baseIndex
            ? entry
            : { ...entry, buriedCards: (entry.buriedCards ?? []).filter(card => card.uid !== payload.cardUid) }),
    };
}

function applyStartTurnFactMinionMoved(core: SmashUpCore, event: SmashUpEvent): SmashUpCore {
    const payload = event.payload as {
        minionUid: string;
        minionDefId: string;
        fromBaseIndex: number;
        toBaseIndex: number;
        toBaseDefId?: string;
    };
    const fromBase = core.bases[payload.fromBaseIndex];
    const resolvedToBaseIndex = resolveLiveBaseIndex(core, payload.toBaseIndex, payload.toBaseDefId)
        ?? payload.toBaseIndex;
    const toBase = core.bases[resolvedToBaseIndex];
    if (!fromBase || !toBase) return core;
    const minion = fromBase.minions.find(candidate => candidate.uid === payload.minionUid);
    if (!minion) return core;
    return {
        ...core,
        bases: core.bases.map((base, index) => {
            if (index === payload.fromBaseIndex) {
                return { ...base, minions: base.minions.filter(candidate => candidate.uid !== payload.minionUid) };
            }
            if (index === resolvedToBaseIndex) {
                return { ...base, minions: [...base.minions, minion] };
            }
            return base;
        }),
    };
}

function applyStartTurnFactCardToDeck(core: SmashUpCore, event: SmashUpEvent, placement: 'top' | 'bottom'): SmashUpCore {
    const payload = event.payload as {
        cardUid: string;
        defId: string;
        ownerId: PlayerId;
    };
    return updateStartTurnFactPlayer(core, payload.ownerId, (player) => {
        const existingCard = findCardInPlayerZones(player, payload.cardUid) ?? {
            uid: payload.cardUid,
            defId: payload.defId,
            type: getCardDef(payload.defId)?.type ?? 'action',
            owner: payload.ownerId,
        } satisfies CardInstance;
        const withoutCard = {
            ...player,
            hand: removeCardFromZones(player.hand, payload.cardUid),
            deck: removeCardFromZones(player.deck, payload.cardUid),
            discard: removeCardFromZones(player.discard, payload.cardUid),
            storedCards: removeCardFromZones(player.storedCards ?? [], payload.cardUid),
        };
        return {
            ...withoutCard,
            deck: placement === 'top'
                ? [existingCard, ...withoutCard.deck]
                : [...withoutCard.deck, existingCard],
        };
    });
}

function applyStartTurnFactEvent(core: SmashUpCore, event: SmashUpEvent): SmashUpCore {
    switch (event.type) {
        case SU_EVENTS.CARDS_DRAWN:
            return applyStartTurnFactCardsDrawn(core, event as CardsDrawnEvent);
        case SU_EVENTS.DECK_RESHUFFLED:
            return applyStartTurnFactDeckReshuffled(core, event as DeckReshuffledEvent);
        case SU_EVENTS.DECK_REORDERED:
            return applyStartTurnFactDeckReordered(core, event);
        case SU_EVENTS.MINION_PLAYED:
            return applyStartTurnFactMinionPlayed(core, event as MinionPlayedEvent);
        case SU_EVENTS.MINION_DESTROYED:
            return applyStartTurnFactMinionDestroyed(core, event as MinionDestroyedEvent);
        case SU_EVENTS.MINION_RETURNED:
            return applyStartTurnFactMinionReturned(core, event);
        case SU_EVENTS.BURIED_CARD_RETURNED_TO_HAND:
            return applyStartTurnFactBuriedReturnedToHand(core, event);
        case SU_EVENTS.MINION_MOVED:
            return applyStartTurnFactMinionMoved(core, event);
        case SU_EVENTS.CARD_TO_DECK_TOP:
            return applyStartTurnFactCardToDeck(core, event, 'top');
        case SU_EVENTS.CARD_TO_DECK_BOTTOM:
            return applyStartTurnFactCardToDeck(core, event, 'bottom');
        default:
            return core;
    }
}

const BACKTIMERS_STASIS_REASON = 'backtimers_stasis';

function isBacktimersStasisCard(card: StoredCardInstance): boolean {
    return card.reason === BACKTIMERS_STASIS_REASON;
}

function buildExpiredStasisDiscardEvents(core: SmashUpCore, now: number): SmashUpEvent[] {
    return Object.entries(core.players).flatMap(([playerId, player]) => {
        const stored = player.storedCards ?? [];
        const expired = new Set(stored.filter(card => isBacktimersStasisCard(card) && (card.counters ?? 0) <= 0).map(card => card.uid));
        return stored.filter(card => expired.has(card.uid) || (card.storedUnderUid && expired.has(card.storedUnderUid)))
            .map(card => ({ type: SU_EVENTS.STORED_CARD_RELEASED,
                payload: { playerId, cardUid: card.uid, reason: 'backtimers_end_turn_stasis', destination: 'discard' as const }, timestamp: now } as SmashUpEvent));
    });
}

function buildTurnEndCardCleanupEvents(core: SmashUpCore, playerId: PlayerId, now: number): SmashUpEvent[] {
    const expired = buildExpiredStasisDiscardEvents(core, now);
    const expiredUids = new Set(expired.map(event => (event.payload as { cardUid: string }).cardUid));
    const borrowed = buildBorrowedActionReturnEvents(core, playerId, now)
        .filter(event => !expiredUids.has((event.payload as { cardUid?: string }).cardUid ?? ''));
    return [...expired, ...borrowed];
}

function buildBacktimersStartTurnStasisEvents(
    core: SmashUpCore,
    playerId: PlayerId,
    now: number,
): SmashUpEvent[] {
    const stasisCards = (core.players[playerId]?.storedCards ?? []).filter(isBacktimersStasisCard);
    return stasisCards.flatMap(card => {
        const counters = card.counters ?? 0;
        if (counters <= 0) return [];
        const counterEvent = {
            type: SU_EVENTS.STORED_CARD_COUNTER_CHANGED,
            payload: {
                playerId,
                cardUid: card.uid,
                delta: -1,
                reason: 'backtimers_start_turn_stasis',
            },
            timestamp: now,
        } as SmashUpEvent;
        return [counterEvent];
    });
}

function keepSysUpdatesOnly(
    baseState: MatchState<SmashUpCore>,
    updatedState: MatchState<SmashUpCore>,
): MatchState<SmashUpCore> {
    if (updatedState.core === baseState.core) return updatedState;
    return {
        ...updatedState,
        core: baseState.core,
    };
}

function hasPendingPhaseReactionFrame(
    core: SmashUpCore,
    phase: GamePhase,
    state: MatchState<SmashUpCore>,
): boolean {
    const activeSession = getSmashUpReactionSession(state);
    if (activeSession) {
        if (phase === 'startTurn' && activeSession.frameId.startsWith('turn-start:')) {
            return true;
        }
        if (phase === 'endTurn' && activeSession.frameId.startsWith('turn-end:')) {
            return true;
        }
    }

    const framePrefix = phase === 'startTurn' ? 'turn-start:' : phase === 'endTurn' ? 'turn-end:' : '';
    if (!framePrefix) return false;

    return (core.triggerQueue ?? []).some(trigger => trigger.frameId?.startsWith(framePrefix));
}

function processImmediateStartTurnMinionTriggers(
    startTurnCore: SmashUpCore,
    events: SmashUpEvent[],
    currentPlayerId: PlayerId,
    random: RandomFn,
    matchState?: MatchState<SmashUpCore>,
    processedPlayedUids: Set<string> = new Set(),
): { events: SmashUpEvent[]; matchState?: MatchState<SmashUpCore> } {
    const finalEvents: SmashUpEvent[] = [];
    let startTurnFactCore = startTurnCore;
    let currentMatchState = matchState ? { ...matchState, core: startTurnCore } : undefined;

    for (const event of events) {
        finalEvents.push(event);
        startTurnFactCore = applyStartTurnFactEvent(startTurnFactCore, event);
        if (currentMatchState) {
            currentMatchState = { ...currentMatchState, core: startTurnFactCore };
        }

        if (event.type === SU_EVENTS.MINION_RETURNED) {
            const returnedEvent = event as SmashUpEvent & { payload: { minionUid: string } };
            processedPlayedUids.delete(returnedEvent.payload.minionUid);
            continue;
        }

        if (event.type === SU_EVENTS.BURIED_CARD_RETURNED_TO_HAND) {
            const returnedEvent = event as SmashUpEvent & { payload: { cardUid: string } };
            processedPlayedUids.delete(returnedEvent.payload.cardUid);
            continue;
        }

        if (event.type !== SU_EVENTS.MINION_PLAYED) continue;

        const playedEvent = event as MinionPlayedEvent;
        if (playedEvent.payload.playerId !== currentPlayerId) continue;
        if (processedPlayedUids.has(playedEvent.payload.cardUid)) continue;
        processedPlayedUids.add(playedEvent.payload.cardUid);

        const resolvedBaseIndex = resolveLiveBaseIndex(
            startTurnFactCore,
            playedEvent.payload.baseIndex,
            playedEvent.payload.baseDefId,
        ) ?? playedEvent.payload.baseIndex;
        const playedMinion = startTurnFactCore.bases[resolvedBaseIndex]?.minions.find(
            candidate => candidate.uid === playedEvent.payload.cardUid,
        );
        if (!playedMinion || playedMinion.controller !== currentPlayerId) continue;

        const immediateResult = fireTriggerForSource(
            startTurnFactCore,
            playedEvent.payload.defId,
            'onTurnStart',
            {
                state: startTurnFactCore,
                matchState: currentMatchState,
                playerId: currentPlayerId,
                baseIndex: resolvedBaseIndex,
                triggerMinion: playedMinion,
                triggerMinionUid: playedMinion.uid,
                triggerMinionDefId: playedMinion.defId,
                random,
                now: event.timestamp,
            },
        );

        if (immediateResult.matchState) {
            currentMatchState = { ...immediateResult.matchState, core: startTurnFactCore };
        }
        if (immediateResult.events.length === 0) continue;

        const processedImmediate = postProcessSystemEvents(
            startTurnFactCore,
            immediateResult.events,
            random,
            currentMatchState,
            {
                skipImmediateStartTurnMinionTriggers: true,
                skipReactionQueueResolution: true,
            },
        );
        const processedImmediateMatchState = processedImmediate.matchState
            ? { ...processedImmediate.matchState, core: startTurnFactCore }
            : currentMatchState;

        const recursiveResult = processImmediateStartTurnMinionTriggers(
            startTurnFactCore,
            processedImmediate.events,
            currentPlayerId,
            random,
            processedImmediateMatchState,
            processedPlayedUids,
        );

        finalEvents.push(...recursiveResult.events);
        for (const recursiveEvent of recursiveResult.events) {
            startTurnFactCore = applyStartTurnFactEvent(startTurnFactCore, recursiveEvent);
        }
        if (recursiveResult.matchState) {
            currentMatchState = { ...recursiveResult.matchState, core: startTurnFactCore };
        } else if (currentMatchState) {
            currentMatchState = { ...currentMatchState, core: startTurnFactCore };
        }
    }

    return currentMatchState
        ? { events: finalEvents, matchState: currentMatchState }
        : { events: finalEvents };
}

function getPlayCardsContextForBuriedPlay(
    matchState: MatchState<SmashUpCore>,
    fromBuried: boolean | undefined,
): MatchState<SmashUpCore> {
    if (!fromBuried) return matchState;
    if (matchState.sys.phase !== 'startTurn' && !getSmashUpRuntimeSys(matchState)._smashupStartTurnWindowActive) {
        return matchState;
    }
    return {
        ...matchState,
        sys: {
            ...matchState.sys,
            phase: 'playCards',
        },
    };
}

// ============================================================================
// Setup
// ============================================================================

function isAiSeatControllerType(type: unknown): boolean {
    return type === 'local-ai' || type === 'remote-ai';
}

function getSetupBaseDefIds(enabledExpansions: readonly string[]): string[] {
    return getAllBaseDefIds().filter((defId) => isBaseDefAvailableForRuntimeBasePool(defId, enabledExpansions));
}

function hasPregameDraftSetupField(setupData: Record<string, unknown> | undefined, fieldKey: string): boolean {
    if (!setupData) return false;
    if (setupData[fieldKey] !== undefined) return true;
    const setupSelections = setupData.setupSelections;
    return Boolean(
        setupSelections
        && typeof setupSelections === 'object'
        && !Array.isArray(setupSelections)
        && (setupSelections as Record<string, unknown>)[fieldKey] !== undefined,
    );
}

function setup(playerIds: PlayerId[], random: RandomFn, setupData?: Record<string, unknown>): SmashUpCore {
    const nextUid = 1;
    const runtimeSetup = readSmashUpRuntimeSetupConfig(setupData, { playerCount: playerIds.length });
    const pregameDraftSetup = readSmashUpPregameDraftSetupConfig(setupData);
    const {
        enabledExpansions,
        deckQueryEnabled,
        victoryTarget,
        teamMode,
    } = runtimeSetup;
    const {
        includedFactionIds,
        factionSelectionMode: configuredFactionSelectionMode,
        factionCandidatePoolSize,
        banPolicy,
        firstPlayerPolicy,
        basePoolPolicy,
    } = pregameDraftSetup;
    const factionSelectionMode = configuredFactionSelectionMode ?? 'snakeDraft';
    const seatOrder = [...playerIds];

    const players: Record<PlayerId, PlayerState> = {};
    const playerSelections: Record<PlayerId, string[]> = {};
    for (const pid of playerIds) {
        players[pid] = {
            id: pid,
            vp: 0,
            hand: [],
            deck: [],
            discard: [],
            minionsPlayed: 0,
            minionLimit: 1,
            actionsPlayed: 0,
            actionCardPlayCountsThisTurn: {},
            actionLimit: 1,
            factions: ['', ''],
        };
        playerSelections[pid] = [];
    }

    let shuffledBaseIds = random.shuffle(getSetupBaseDefIds(enabledExpansions));
    const baseCount = playerIds.length + 1;
    const activeBases: BaseInPlay[] = [];

    while (activeBases.length < baseCount && shuffledBaseIds.length > 0) {
        const defId = shuffledBaseIds.shift()!;
        const def = getBaseDef(defId);
        if (def?.replaceOnSetup) {
            shuffledBaseIds.push(defId);
            shuffledBaseIds = random.shuffle(shuffledBaseIds);
            continue;
        }
        activeBases.push({
            instanceId: createEntityId('smashup:base', activeBases.length + 1),
            defId,
            minions: [],
            ongoingActions: [],
        });
    }
    const baseDeck = shuffledBaseIds;

    let initialTurnOrder = [...playerIds];
    let hasExplicitTurnOrder = false;
    let hasExplicitFirstPlayer = false;
    if (
        Array.isArray(setupData?.turnOrder)
        && setupData.turnOrder.length === playerIds.length
        && setupData.turnOrder.every((id: unknown) => typeof id === 'string' && playerIds.includes(id as PlayerId))
    ) {
        initialTurnOrder = setupData.turnOrder as PlayerId[];
        hasExplicitTurnOrder = true;
    } else if (typeof setupData?.firstPlayerId === 'string' && playerIds.includes(setupData.firstPlayerId)) {
        const first = setupData.firstPlayerId;
        initialTurnOrder = [first, ...playerIds.filter(id => id !== first)];
        hasExplicitFirstPlayer = true;
    }

    if (!hasExplicitTurnOrder && !hasExplicitFirstPlayer) {
        const rawSeatControllers = setupData?.seatControllers;
        if (rawSeatControllers && typeof rawSeatControllers === 'object' && !Array.isArray(rawSeatControllers)) {
            const seatControllers = rawSeatControllers as Record<string, { type?: unknown } | undefined>;
            const hasAiSeat = initialTurnOrder.some((playerId) => isAiSeatControllerType(seatControllers[playerId]?.type));
            const hasHumanSeat = initialTurnOrder.some((playerId) => !isAiSeatControllerType(seatControllers[playerId]?.type));
            if (hasAiSeat && hasHumanSeat) {
                const firstHumanIndex = initialTurnOrder.findIndex(
                    (playerId) => !isAiSeatControllerType(seatControllers[playerId]?.type),
                );
                if (firstHumanIndex > 0) {
                    initialTurnOrder = [
                        ...initialTurnOrder.slice(firstHumanIndex),
                        ...initialTurnOrder.slice(0, firstHumanIndex),
                    ];
                }
            }
        }
    }

    const playTurnOrder = firstPlayerPolicy === 'nextSeatPlaysFirst' && initialTurnOrder.length > 1
        ? [...initialTurnOrder.slice(1), initialTurnOrder[0]]
        : [...initialTurnOrder];
    const usesExplicitSharedDraftPool = (
        hasPregameDraftSetupField(setupData, 'factionSelectionMode')
        || hasPregameDraftSetupField(setupData, 'factionCandidatePoolSize')
        || hasPregameDraftSetupField(setupData, 'banPolicy')
        || hasPregameDraftSetupField(setupData, 'smashupIncludedFactionIds')
    ) && (factionSelectionMode === 'snakeDraft' || factionSelectionMode === 'straightDraft');
    const buildsCandidatePools = factionSelectionMode === 'individualPools' || usesExplicitSharedDraftPool;
    const implementedFactionIds = getSmashUpImplementedFactionIds(enabledExpansions, includedFactionIds);
    const requiredFactionCount = initialTurnOrder.length * 2;
    if (buildsCandidatePools && buildFactionSelectionIdentitySet(implementedFactionIds).size < requiredFactionCount) {
        throw new GameSetupError(`已实施派系不足：当前选秀需要 ${requiredFactionCount} 个不同派系。`);
    }
    const effectiveCandidatePoolSize = factionCandidatePoolSize ?? implementedFactionIds.length;
    const playerCandidatePools = factionSelectionMode === 'individualPools'
        ? buildSmashUpPlayerCandidatePools(
            initialTurnOrder,
            effectiveCandidatePoolSize,
            random,
            enabledExpansions,
            includedFactionIds,
        )
        : {};
    if (Object.values(playerCandidatePools).some(pool => pool.length < 2)) {
        throw new GameSetupError('每个席位至少需要两个不同的已实施派系候选。');
    }
    const sharedCandidatePool = usesExplicitSharedDraftPool
        ? buildSmashUpSharedCandidatePool(
            initialTurnOrder,
            effectiveCandidatePoolSize,
            random,
            enabledExpansions,
            includedFactionIds,
        )
        : [];
    const availableFactionIdsForBanPolicy = usesExplicitSharedDraftPool
        ? sharedCandidatePool : getSmashUpSelectableFactionIds(enabledExpansions, includedFactionIds);
    const resolvedBanPolicy = resolveSmashUpSupportedBanPolicy(
        banPolicy ?? 'none',
        factionSelectionMode,
        initialTurnOrder,
        2,
        availableFactionIdsForBanPolicy,
    );
    const effectiveBanPolicy = resolvedBanPolicy.banPolicy;
    const initialFactionSelectionPhase = getSmashUpInitialFactionSelectionPhase(effectiveBanPolicy);

    return {
        players,
        seatOrder,
        turnOrder: initialTurnOrder,
        currentPlayerIndex: 0,
        teamMode,
        factionSelectionMode,
        factionCandidatePoolSize: effectiveCandidatePoolSize,
        banPolicy: effectiveBanPolicy,
        firstPlayerPolicy,
        basePoolPolicy,
        bases: activeBases,
        titans: [],
        enabledExpansions,
        includedFactionIds,
        deckQueryEnabled,
        victoryTarget,
        baseDeck,
        baseDiscard: [],
        triggerQueue: undefined,
        turnNumber: 1,
        nextUid,
        nextBaseInstanceId: activeBases.length + 1,
        gameResult: undefined,
        factionSelection: {
            mode: factionSelectionMode,
            factionsPerPlayer: 2,
            candidatePoolSize: effectiveCandidatePoolSize,
            banPolicy: effectiveBanPolicy,
            requestedBanPolicy: banPolicy,
            banPolicyDowngradeReason: resolvedBanPolicy.reason,
            phase: initialFactionSelectionPhase.phase,
            banStage: initialFactionSelectionPhase.banStage,
            completedBanStages: [],
            banSelections: {},
            bannedFactions: [],
            sharedCandidatePool,
            playerCandidatePools,
            readyPlayers: [],
            lockedPlayers: [],
            firstPlayerPolicy,
            draftTurnOrder: [...initialTurnOrder],
            playTurnOrder,
            basePoolPolicy,
            takenFactions: [],
            playerSelections,
            completedPlayers: [],
        },
        cardsPlayedThisTurn: 0,
        powerCountersPlacedOnMinionsThisTurn: 0,
    };
}

function normalizeSmashUpRuntimeObjectArray<T extends object>(
    value: T[] | null | undefined,
): T[] | undefined {
    if (value === undefined) return undefined;
    if (!Array.isArray(value)) return [];

    let changed = false;
    const normalized: T[] = [];
    value.forEach((entry) => {
        if (entry && typeof entry === 'object') {
            normalized.push(entry);
            return;
        }
        changed = true;
    });

    return changed ? normalized : value;
}

function normalizeSmashUpRuntimeStringArray(
    value: string[] | null | undefined,
): string[] | undefined {
    if (value === undefined) return undefined;
    if (!Array.isArray(value)) return undefined;

    let changed = false;
    const normalized: string[] = [];
    value.forEach((entry) => {
        if (typeof entry === 'string') {
            normalized.push(entry);
            return;
        }
        changed = true;
    });

    return changed ? normalized : value;
}

function normalizeSmashUpRuntimeMadnessDeck(
    value: SmashUpCore['madnessDeck'],
): SmashUpCore['madnessDeck'] {
    if (value === undefined) return undefined;
    if (!Array.isArray(value)) return [];

    let changed = false;
    const normalized: string[] = [];
    value.forEach((entry) => {
        if (typeof entry === 'string') {
            normalized.push(entry);
            return;
        }
        if (entry && typeof entry === 'object' && typeof (entry as { defId?: unknown }).defId === 'string') {
            normalized.push((entry as { defId: string }).defId);
            changed = true;
            return;
        }
        changed = true;
    });

    return changed ? normalized : value;
}

function normalizeLegacySmashUpMatchState(
    state: MatchState<SmashUpCore>,
): MatchState<SmashUpCore> {
    const core = state.core;
    let changed = false;

    const normalizedPlayers = Object.fromEntries(
        Object.entries(core.players).map(([playerId, player]) => {
            const pendingMinionPlayEffects = normalizeSmashUpRuntimeObjectArray(
                player.pendingMinionPlayEffects,
            );
            const usedDiscardPlayAbilities = normalizeSmashUpRuntimeStringArray(
                player.usedDiscardPlayAbilities,
            );

            if (
                pendingMinionPlayEffects === player.pendingMinionPlayEffects
                && usedDiscardPlayAbilities === player.usedDiscardPlayAbilities
            ) {
                return [playerId, player];
            }

            changed = true;
            return [playerId, {
                ...player,
                pendingMinionPlayEffects,
                usedDiscardPlayAbilities,
            }];
        }),
    ) as SmashUpCore['players'];

    const normalizedBases = core.bases.map((base) => {
        const buriedCards = normalizeSmashUpRuntimeObjectArray(base.buriedCards);
        if (buriedCards === base.buriedCards) {
            return base;
        }
        changed = true;
        return {
            ...base,
            buriedCards,
        };
    });

    const normalizedMadnessDeck = normalizeSmashUpRuntimeMadnessDeck(core.madnessDeck);
    if (normalizedMadnessDeck !== core.madnessDeck) {
        changed = true;
    }

    const normalizedState = changed ? {
        ...state,
        core: {
            ...core,
            players: normalizedPlayers,
            bases: normalizedBases,
            madnessDeck: normalizedMadnessDeck,
        },
    } : state;

    return normalizeSmashUpMatchStateForUi(normalizedState);
}

export const smashUpFlowHooks: FlowHooks<SmashUpCore> = {
    initialPhase: 'factionSelect',

    getCurrentPlayerId({ state }): PlayerId {
        return getCurrentPlayerId(state.core);
    },

    getNextPhase({ from }): string {
        const idx = PHASE_ORDER.indexOf(from as GamePhase);
        if (idx === -1 || idx >= PHASE_ORDER.length - 1) {

            return 'startTurn';
        }
        return PHASE_ORDER[idx + 1];
    },

    getActivePlayerId({ state }): PlayerId {
        return getCurrentPlayerId(state.core);
    },

    onPhaseExit({ state, from, command, random }): GameEvent[] | PhaseExitResult {
        const core = state.core;
        const pid = getCurrentPlayerId(core);
        const now = typeof command.timestamp === 'number' ? command.timestamp : 0;

        if (from === 'endTurn') {
            const resumedAfterTurnEndReactionResolution =
                !!state.sys.flowHalted
                && !state.sys.interaction?.current
                && !getSmashUpReactionSession(state)
                && !(state.core.triggerQueue ?? []).some(trigger => trigger.frameId?.startsWith('turn-end:'));

            if (resumedAfterTurnEndReactionResolution) {
                const gameResult = evaluateSmashUpVictory(core);
                if (gameResult) {
                    return {
                        events: [],
                        halt: true,
                        updatedState: {
                            ...state,
                            core: { ...core, gameResult },
                        },
                    } as PhaseExitResult;
                }

                const advance = buildTurnEndAdvancePayload(core);
                return [...buildTurnEndCardCleanupEvents(core, pid, now), {
                    type: SU_EVENTS.TURN_ENDED,
                    payload: { playerId: pid, ...advance },
                    timestamp: now,
                } as TurnEndedEvent];
            }

            const events: SmashUpEvent[] = [];
            let currentMatchState: MatchState<SmashUpCore> = state;
            let hasPendingTurnEndResolution = false;
            let hasQueuedTurnEndResolution = false;
            const turnEndFrameId = `turn-end:${pid}:${core.turnNumber}:${now}`;

            // 触发 onTurnEnd（与 startTurn 统一的入队时序）
            const queuedTurnEnd = collectTriggers(currentMatchState.core, 'onTurnEnd', {
                state: currentMatchState.core,
                matchState: currentMatchState,
                playerId: pid,
                frameId: turnEndFrameId,
                sourceEventId: turnEndFrameId,
                random,
                now,
            });
            for (let baseIndex = 0; baseIndex < currentMatchState.core.bases.length; baseIndex += 1) {
                const queuedBaseTurnEnd = collectBaseAbilityTriggers({
                    core: currentMatchState.core,
                    timing: 'onTurnEnd',
                    ownerPlayerId: pid,
                    baseIndex,
                    frameId: turnEndFrameId,
                    sourceEventId: turnEndFrameId,
                    now,
                });
                if (!queuedBaseTurnEnd) continue;
                hasQueuedTurnEndResolution = true;
                events.push(queuedBaseTurnEnd as unknown as SmashUpEvent);
                currentMatchState = {
                    ...currentMatchState,
                    core: applyTriggerQueueFactEvent(currentMatchState.core, queuedBaseTurnEnd as unknown as SmashUpEvent),
                };
            }
            if (queuedTurnEnd) {
                hasQueuedTurnEndResolution = true;
                events.push(queuedTurnEnd);
                // Seed an explicit turn-end reaction frame so onTurnEnd follows the same Step 3/4 session model as startTurn.
                currentMatchState = {
                    ...currentMatchState,
                    core: applyTriggerQueueFactEvent(currentMatchState.core, queuedTurnEnd as unknown as SmashUpEvent),
                };
            }

            if (hasQueuedTurnEndResolution) {
                currentMatchState = startSmashUpReactionSession(currentMatchState, {
                    frameId: turnEndFrameId,
                    frameKind: 'turn-end',
                });
                const rq = maybeResolveReactionQueue(currentMatchState, random, now);
                if (rq) {
                    // onTurnEnd 触发器可能产生 MINION_DESTROYED 等，需要经过 destroy→move 循环处理
                    const afterDestroyMove = processDestroyMoveCycle(rq.events, rq.state, pid, random, now, {
                        skipReactionQueueResolution: true,
                    });
                    events.push(...afterDestroyMove.events);
                    currentMatchState = afterDestroyMove.matchState ?? rq.state;
                }

                if (currentMatchState.sys.interaction?.current || getSmashUpReactionSession(currentMatchState)) {
                    hasPendingTurnEndResolution = true;
                }
            }

            // 即使 onTurnEnd 触发已自动结算，也先让 pipeline 真正归约这一批事件；
            // 下一轮 endTurn 会走 resumed 分支，再基于最终 core 判胜。
            if (hasPendingTurnEndResolution || hasQueuedTurnEndResolution) {
                return {
                    events,
                    halt: true,
                    updatedState: keepSysUpdatesOnly(state, currentMatchState),
                } as PhaseExitResult;
            }

            const gameResult = evaluateSmashUpVictory(currentMatchState.core);
            if (gameResult) {
                return {
                    events: [],
                    halt: true,
                    updatedState: {
                        ...state,
                        core: { ...core, gameResult },
                    },
                } as PhaseExitResult;
            }

            const advance = buildTurnEndAdvancePayload(core);
            const evt: TurnEndedEvent = {
                type: SU_EVENTS.TURN_ENDED,
                payload: { playerId: pid, ...advance },
                timestamp: now,
            };
            events.push(...buildTurnEndCardCleanupEvents(core, pid, now), evt);
            return events;
        }

        if (from === 'scoreBases') {
            const events: SmashUpEvent[] = [];
            let currentState = ensureScoreBasesSession(state);

            if (currentState.sys.resolution?.frames.some(frame => frame.parentFrameId === SMASHUP_SCORE_BASES_FRAME_ID)) {
                return { events: [], halt: true, updatedState: currentState } as PhaseExitResult;
            }

            if (currentState.sys.flowHalted) {
                if (currentState.sys.interaction.current) {
                    return { events: [], halt: true, updatedState: currentState } as PhaseExitResult;
                }
                const normalizedInteraction = currentState.sys.interaction?.current === null
                    ? { ...currentState.sys.interaction, current: undefined }
                    : currentState.sys.interaction;
                currentState = {
                    ...currentState,
                    sys: {
                        ...currentState.sys,
                        flowHalted: false,
                        interaction: normalizedInteraction ?? currentState.sys.interaction,
                    },
                };
            }

            const currentSession = getScoringSession(currentState);
            if (!currentSession) {
                return events;
            }

            if (getSmashUpReactionSession(currentState) || currentState.sys.interaction?.current) {
                return { events: [], halt: true, updatedState: currentState } as PhaseExitResult;
            }

            if (currentSession.currentStep === 'awaiting-post-scoring-finalize') {
                const finalized = finalizeCurrentScoringBase(currentState, now, random);
                return { events: finalized.events, halt: true, updatedState: finalized.updatedState } as PhaseExitResult;
            }

            if (currentSession.currentBaseRef && (
                currentSession.currentStep === 'awaiting-interactions'
                || currentSession.currentStep === 'awaiting-response-window'
            )) {
                const finalized = finalizeCurrentScoringBase(currentState, now, random);
                return { events: finalized.events, halt: true, updatedState: finalized.updatedState } as PhaseExitResult;
            }

            if (!currentSession.currentBaseRef) {
                currentState = refreshPendingScoringBaseRefs(currentState);
                const remainingBaseRefs = getRemainingScoringBaseRefs(currentState);

                if (remainingBaseRefs.length === 0) {
                    const cleanedState = clearScoringSession(currentState);
                    events.push({
                        type: SU_EVENT_TYPES.BEFORE_SCORING_CLEARED,
                        payload: {},
                        timestamp: now,
                    } as SmashUpEvent);
                    events.push({
                        type: SU_EVENT_TYPES.WHEN_SCORING_CLEARED,
                        payload: {},
                        timestamp: now,
                    } as SmashUpEvent);
                    events.push({
                        type: SU_EVENT_TYPES.AFTER_SCORING_CLEARED,
                        payload: {},
                        timestamp: now,
                    } as SmashUpEvent);
                    return { events, updatedState: cleanedState } as PhaseExitResult;
                }

                if (remainingBaseRefs.length > 1) {
                    const currentIsMultiBaseScoring =
                        (currentState.sys.interaction.current?.data as { sourceId?: string } | undefined)?.sourceId === 'multi_base_scoring';
                    const hasMultiBaseScoringInQueue = currentState.sys.interaction.queue.some(
                        (interaction) => (interaction.data as { sourceId?: string } | undefined)?.sourceId === 'multi_base_scoring',
                    );
                    if (!currentIsMultiBaseScoring && !hasMultiBaseScoringInQueue) {
                        const interaction = buildMultiBaseScoringInteraction(currentState, pid, now, remainingBaseRefs);
                        if (interaction) {
                            return {
                                events: [],
                                halt: true,
                                updatedState: queueInteraction(currentState, interaction),
                            } as PhaseExitResult;
                        }
                    }
                    return { events: [], halt: true, updatedState: currentState } as PhaseExitResult;
                }

                currentState = updateScoringSession(currentState, (session) => session
                    ? {
                        ...session,
                        currentBaseRef: remainingBaseRefs[0],
                        currentStep: 'resolving-base',
                    }
                    : session,
                );
            }

            const activeBaseRef = getScoringSession(currentState)?.currentBaseRef;
            const activeBaseIndex = resolveScoringBaseRefSlotIndex(currentState, activeBaseRef);
            if (!activeBaseRef || activeBaseIndex === undefined) {
                if (activeBaseRef) {
                    const missingBaseState = updateScoringSession(
                        markScoringBaseCompleted(currentState, activeBaseRef),
                        (session) => session ? { ...session, currentStep: 'idle' } : session,
                    );
                    return {
                        events: [],
                        halt: true,
                        updatedState: missingBaseState,
                    } as PhaseExitResult;
                }
                return events;
            }

            const result = scoreCurrentSessionBase(currentState, activeBaseIndex, pid, now, random);
            const pipelineReadyState = result.matchState ?? currentState;

            if (pipelineReadyState.sys.interaction?.current || getSmashUpReactionSession(pipelineReadyState)) {
                return { events: result.events, halt: true, updatedState: pipelineReadyState } as PhaseExitResult;
            }

            if (getScoringSession(pipelineReadyState)?.currentStep === 'awaiting-post-scoring-finalize') {
                return { events: result.events, halt: true, updatedState: pipelineReadyState } as PhaseExitResult;
            }

            if (getScoringSession(pipelineReadyState)?.currentStep === 'awaiting-score-award-reduce') {
                return { events: result.events, halt: true, updatedState: pipelineReadyState } as PhaseExitResult;
            }

            const currentScoringStep = getScoringSession(pipelineReadyState)?.currentStep;
            if (
                currentScoringStep === 'awaiting-before-scoring-reduce'
                || currentScoringStep === 'awaiting-before-reaction-reduce'
                || currentScoringStep === 'awaiting-before-response-window'
                || currentScoringStep === 'awaiting-when-scoring-reduce'
                || currentScoringStep === 'awaiting-when-reaction-reduce'
                || currentScoringStep === 'awaiting-after-scoring-reduce'
                || currentScoringStep === 'awaiting-after-reaction-reduce'
            ) {
                return { events: result.events, halt: true, updatedState: pipelineReadyState } as PhaseExitResult;
            }

            const completedState = updateScoringSession(
                markScoringBaseCompleted(pipelineReadyState, activeBaseRef),
                (session) => session
                    ? { ...session, currentStep: 'idle' }
                    : session,
            );
            return {
                events: result.events,
                halt: true,
                updatedState: completedState,
            } as PhaseExitResult;
        }

        return [];
    },

    onPhaseEnter({ state, from, to, random, command, exitEvents }): GameEvent[] | PhaseEnterResult {
        let core = state.core;
        const pid = getCurrentPlayerId(core);
        const now = typeof command.timestamp === 'number' ? command.timestamp : 0;
        const events: GameEvent[] = [];

        let currentMatchState: MatchState<SmashUpCore> = state;
        let hasSysUpdate = false;

        if (to === 'startTurn') {
            let nextPlayerId = pid;
            let nextTurnNumber = core.turnNumber;
            let nextPlayerIndex = core.currentPlayerIndex;
            if (from === 'endTurn') {
                const turnEndedEvent = exitEvents?.find(event => event.type === SU_EVENTS.TURN_ENDED) as TurnEndedEvent | undefined;
                const nextIndex = turnEndedEvent?.payload.nextPlayerIndex
                    ?? ((core.currentPlayerIndex + 1) % core.turnOrder.length);
                nextPlayerId = core.turnOrder[nextIndex];
                nextPlayerIndex = nextIndex;
                if (nextIndex === 0) {
                    nextTurnNumber = core.turnNumber + 1;
                }
            }
            if (from === 'endTurn' && nextPlayerIndex !== core.currentPlayerIndex) {
                currentMatchState = {
                    ...currentMatchState,
                    core: {
                        ...currentMatchState.core,
                        currentPlayerIndex: nextPlayerIndex,
                    },
                };
                core = currentMatchState.core;
                hasSysUpdate = true;
            }
            currentMatchState = {
                ...currentMatchState,
                sys: {
                    ...currentMatchState.sys,
                    _smashupStartTurnWindowActive: true,
                } as SmashUpRuntimeSystemState,
            };
            hasSysUpdate = true;
            const turnStarted: TurnStartedEvent = {
                type: SU_EVENTS.TURN_STARTED,
                payload: {
                    playerId: nextPlayerId,
                    turnNumber: nextTurnNumber,
                },
                timestamp: now,
            };
            events.push(turnStarted);
            const startTurnCore = reduceTurnStartedEvent(core, turnStarted);
            currentMatchState = { ...currentMatchState, core: startTurnCore };

            const startTurnStasisEvents = buildBacktimersStartTurnStasisEvents(
                currentMatchState.core,
                nextPlayerId,
                now,
            );
            const startTurnStasisImmediateEvents = startTurnStasisEvents.filter((event): event is LimitModifiedEvent =>
                event.type === SU_EVENTS.LIMIT_MODIFIED,
            );
            if (startTurnStasisEvents.length > 0) {
                events.push(...startTurnStasisEvents);
                currentMatchState = {
                    ...currentMatchState,
                    core: startTurnStasisEvents.reduce(
                        (nextCore, event) => reduce(nextCore, event),
                        currentMatchState.core,
                    ),
                };
                hasSysUpdate = true;
            }

            const startTurnTriggeredEvents: SmashUpEvent[] = [];
            const startTurnFrameId = `turn-start:${nextPlayerId}:${nextTurnNumber}:${now}`;

            // 触发基地 onTurnStart 能力（入队，按 Wiki 同时触发顺序处理）
            for (let baseIndex = 0; baseIndex < currentMatchState.core.bases.length; baseIndex++) {
                const queuedBase = collectBaseAbilityTriggers({
                    core: currentMatchState.core,
                    timing: 'onTurnStart',
                    ownerPlayerId: nextPlayerId,
                    baseIndex,
                    frameId: startTurnFrameId,
                    sourceEventId: startTurnFrameId,
                    now,
                });
                if (!queuedBase) continue;
                startTurnTriggeredEvents.push(queuedBase as unknown as SmashUpEvent);
                currentMatchState = {
                    ...currentMatchState,
                    core: applyTriggerQueueFactEvent(currentMatchState.core, queuedBase as unknown as SmashUpEvent),
                };
                hasSysUpdate = true;
            }

            // 触发 ongoing onTurnStart（入队，按 Wiki 同时触发顺序处理）
            const queuedTurnStart = collectTriggers(currentMatchState.core, 'onTurnStart', {
                state: currentMatchState.core,
                matchState: currentMatchState,
                playerId: nextPlayerId,
                frameId: startTurnFrameId,
                sourceEventId: startTurnFrameId,
                random,
                now,
            });
            if (queuedTurnStart) {
                startTurnTriggeredEvents.push(queuedTurnStart);
                currentMatchState = {
                    ...currentMatchState,
                    core: applyTriggerQueueFactEvent(currentMatchState.core, queuedTurnStart as unknown as SmashUpEvent),
                };
                hasSysUpdate = true;
            }

            if (startTurnTriggeredEvents.length > 0) {
                events.push(...startTurnTriggeredEvents);
                currentMatchState = startSmashUpReactionSession(currentMatchState, {
                    frameId: startTurnFrameId,
                    frameKind: 'turn-start',
                });
                const rq = maybeResolveReactionQueue(currentMatchState, random, now);
                if (rq) {
                    hasSysUpdate = hasSysUpdate || rq.state.sys !== currentMatchState.sys;
                    currentMatchState = rq.state;
                    events.push(...rq.events);
                }
            }

            if (startTurnStasisImmediateEvents.length > 0) {
                currentMatchState = queueImmediateExtraPlayInteractions(
                    currentMatchState,
                    startTurnStasisImmediateEvents,
                );
                hasSysUpdate = true;
            }

            const coreForUncover = currentMatchState.core;
            const buriedChoices: { cardUid: string; baseIndex: number; label: string }[] = [];
            for (let bi = 0; bi < coreForUncover.bases.length; bi++) {
                const b = coreForUncover.bases[bi];
                const buried = (b.buriedCards ?? []).filter(c => c.controllerId === nextPlayerId);
                for (const bc of buried) {
                    const def = getCardDef(bc.defId);
                    buriedChoices.push({
                        cardUid: bc.uid,
                        baseIndex: bi,
                        label: `${def?.name ?? bc.defId} @ ${(getBaseDef(b.defId)?.name ?? ('基地 #' + (bi + 1)))}`,
                    });
                }
            }
            if (buriedChoices.length > 0) {
                const options: PromptOption<{ cardUid: string; baseIndex: number } | { skip: true }>[] = buriedChoices.map((c, i) => ({
                    id: `u-${i}`,
                    label: c.label,
                    value: { cardUid: c.cardUid, baseIndex: c.baseIndex },
                    displayMode: 'button' as const,
                }));
                options.push({
                    id: 'skip',
                    label: '跳过（不揭开）',
                    labelKey: 'ui.bury_uncover_start_turn_skip_option',
                    value: { skip: true },
                    displayMode: 'button' as const,
                });
                const interaction = createSimpleChoice(
                    `bury_uncover_start_turn_${now}`,
                    nextPlayerId,
                    '你可以揭开一张你控制的埋葬牌，并立刻作为额外牌打出',
                    options,
                    {
                        sourceId: 'bury_uncover_start_turn',
                        targetType: 'generic',
                        autoRefresh: 'buried',
                        responseValidationMode: 'live',
                        titleKey: 'ui.bury_uncover_start_turn_title',
                    },
                );
                currentMatchState = queueInteraction(currentMatchState, interaction);
                hasSysUpdate = true;
            }

            if (hasSysUpdate) {
                return {
                    events,
                    updatedState: keepSysUpdatesOnly(state, currentMatchState),
                } as PhaseEnterResult;
            }
            return events;
        }

        if (to === 'scoreBases') {
            events.push({
                type: SU_EVENT_TYPES.BEFORE_SCORING_CLEARED,
                payload: {},
                timestamp: now,
            } as GameEvent);
            events.push({
                type: SU_EVENT_TYPES.WHEN_SCORING_CLEARED,
                payload: {},
                timestamp: now,
            } as GameEvent);
            events.push({
                type: SU_EVENT_TYPES.AFTER_SCORING_CLEARED,
                payload: {},
                timestamp: now,
            } as GameEvent);

            const eligibleIndices = getRealtimeScoringEligibleBaseIndices(core);
            currentMatchState = eligibleIndices.length > 0
                ? setScoringSession(currentMatchState, createScoringSession(core, eligibleIndices))
                : clearScoringSession(currentMatchState);
            hasSysUpdate = true;

            return { events, updatedState: currentMatchState } as PhaseEnterResult;
        }

        if (to === 'draw') {
            if (from === 'scoreBases' && exitEvents && exitEvents.length > 0) {
                core = exitEvents.reduce(
                    (currentCore, event) => applyPostProcessPrefixEvent(currentCore, event as SmashUpEvent),
                    core,
                );
            }
            const player = core.players[pid];
            if (player) {
                const drawCount = DRAW_PER_TURN + getDrawPhaseBonus(core, pid);
                const { drawnUids, reshuffledDeckUids } = drawCards(player, drawCount, random);
                if (drawnUids.length > 0) {
                    if (reshuffledDeckUids && reshuffledDeckUids.length > 0) {
                        const reshuffleEvt: DeckReshuffledEvent = {
                            type: SU_EVENTS.DECK_RESHUFFLED,
                            payload: { playerId: pid, deckUids: reshuffledDeckUids },
                            timestamp: now,
                        };
                        events.push(reshuffleEvt);
                    }
                    const drawEvt: CardsDrawnEvent = {
                        type: SU_EVENTS.CARDS_DRAWN,
                        payload: { playerId: pid, count: drawnUids.length, cardUids: drawnUids, drawPhase: 'draw_two_cards' },
                        timestamp: now,
                    };
                    events.push(drawEvt);
                }
            }
        }

        if (to === 'playCards' && from === 'startTurn' && getSmashUpRuntimeSys(state)._smashupStartTurnWindowActive) {
            return {
                events: [
                    ...events,
                    ...collectPhaseTwoOngoingExtraEvents(state.core, getCurrentPlayerId(state.core), now),
                ],
                updatedState: {
                    ...state,
                    sys: {
                        ...state.sys,
                        _smashupStartTurnWindowActive: undefined,
                    } as SmashUpRuntimeSystemState,
                },
            } as PhaseEnterResult;
        }

        if (to === 'playCards') {
            events.push(...collectPhaseTwoOngoingExtraEvents(state.core, getCurrentPlayerId(state.core), now));
        }

        return events;
    },

    onAutoContinueCheck({ state, events }): { autoContinue: boolean; playerId: PlayerId } | void {
        const core = state.core;
        const pid = getCurrentPlayerId(core);
        const phase = state.sys.phase as GamePhase;
        const isFactionDraftReadyToStart = core.turnOrder.length > 0 && core.turnOrder.every((playerId) => {
            const player = core.players[playerId];
            const factions = Array.isArray(player?.factions) ? player.factions : [];
            const hand = Array.isArray(player?.hand) ? player.hand : [];
            const deck = Array.isArray(player?.deck) ? player.deck : [];
            return Boolean(
                player
                && factions.length === 2
                && (hand.length > 0 || deck.length > 0),
            );
        });
        const hasLiveScoringOrReactionFrame = Boolean(
            getSmashUpReactionSession(state)
            || getScoringSession(state)?.currentBaseRef,
        );
        const justResolvedSmashUpReactionChoice = events.some((event) => {
            if (event.type !== 'SYS_INTERACTION_RESOLVED' && event.type !== 'SYS_INTERACTION_CANCELLED') {
                return false;
            }
            const payload = event.payload as { sourceId?: unknown } | undefined;
            return payload?.sourceId === 'smashup_reaction_choose';
        });

        // factionSelect -> startTurn 不应被起手重抽 Prompt 卡住。
        // 选秀完成后先离开选秀阶段，后续再由 startTurn 等待重抽交互收口。
        if (phase === 'factionSelect') {
            if (!core.factionSelection) {
                return isFactionDraftReadyToStart ? { autoContinue: true, playerId: pid } : undefined;
            }
        }

        if (state.sys.interaction?.current) {
            return undefined;
        }

        // startTurn 鑷姩鎺ㄨ繘鍒?playCards
        if (phase === 'startTurn') {
            if (hasLiveScoringOrReactionFrame) {
                return undefined;
            }
            if (hasPendingPhaseReactionFrame(core, phase, state)) {
                return undefined;
            }
            return { autoContinue: true, playerId: pid };
        }

        if (phase === 'scoreBases') {
            if (state.sys.resolution?.frames.some(frame => frame.parentFrameId === SMASHUP_SCORE_BASES_FRAME_ID)) {
                return undefined;
            }
            if (getSmashUpReactionSession(state)) {
                return undefined;
            }
            if (getSmashUpReactionWindowContext(state)) {
                return undefined;
            }

            const scoringSession = getScoringSession(state);

            if (state.sys.flowHalted && !state.sys.interaction.current) {
                return { autoContinue: true, playerId: pid };
            }

            if (scoringSession) {
                const hasRemainingWork = !!scoringSession.currentBaseRef || getRemainingScoringBaseRefs(state).length > 0;
                if (hasRemainingWork) {
                    return { autoContinue: true, playerId: pid };
                }
                return { autoContinue: true, playerId: pid };
            }

            const eligibleIndices = getLockedScoringBaseIndices(core);
            if (eligibleIndices.length === 0) {
                return { autoContinue: true, playerId: pid };
            }

            return { autoContinue: true, playerId: pid };
        }

        if (phase === 'draw') {
            if (hasLiveScoringOrReactionFrame) {
                return undefined;
            }
            const player = core.players[pid];
            if (player && player.hand.length <= HAND_LIMIT) {
                return { autoContinue: true, playerId: pid };
            }
        }

        if (phase === 'endTurn') {
            if (hasLiveScoringOrReactionFrame) {
                return undefined;
            }
            if (justResolvedSmashUpReactionChoice) {
                return undefined;
            }
            if (hasPendingPhaseReactionFrame(core, phase, state)) {
                return undefined;
            }
            return { autoContinue: true, playerId: pid };
        }
    },
};

// ============================================================================

const HIDDEN_PRIVATE_CARD_DEF_ID = 'hidden_private_card';

function maskPrivateCard(ownerId: PlayerId, zone: 'hand' | 'deck' | 'stored', index: number): CardInstance {
    return {
        uid: `hidden_${ownerId}_${zone}_${index}`,
        defId: HIDDEN_PRIVATE_CARD_DEF_ID,
        type: 'action',
        owner: ownerId,
    };
}

function maskStoredCard(ownerId: PlayerId, index: number): StoredCardInstance {
    return {
        ...maskPrivateCard(ownerId, 'stored', index),
        storedByPlayerId: ownerId,
        reason: HIDDEN_PRIVATE_CARD_DEF_ID,
    };
}

function maskPlayerPrivateZones(player: PlayerState, playerId: PlayerId): PlayerState {
    if (player.id === playerId) return player;
    return {
        ...player,
        hand: player.hand.map((_, index) => maskPrivateCard(player.id, 'hand', index)),
        deck: player.deck.map((_, index) => maskPrivateCard(player.id, 'deck', index)),
        storedCards: player.storedCards?.map((card, index) => (
            isBacktimersStasisCard(card)
                ? card
                : maskStoredCard(player.id, index)
        )),
    };
}

// ============================================================================

function playerView(state: SmashUpCore, playerId: PlayerId): Partial<SmashUpCore> {

    const maskedBases = state.bases.map(b => {
        if (!b.buriedCards || b.buriedCards.length === 0) return b;
        return {
            ...b,
            buriedCards: b.buriedCards.map(c => {
                if (c.controllerId === playerId) return c;
                return {
                    uid: c.uid,
                    defId: 'buried_unknown',
                    trueOwnerId: c.trueOwnerId,
                    controllerId: c.controllerId,
                    buriedFrom: c.buriedFrom,
                };
            }),
        };
    });
    const maskedPlayers = Object.fromEntries(
        Object.entries(state.players).map(([id, player]) => [
            id,
            maskPlayerPrivateZones(player, playerId),
        ]),
    ) as SmashUpCore['players'];
    return { bases: projectPublicCardNames(state, maskedBases), players: maskedPlayers };
}

// ============================================================================
// isGameOver
// ============================================================================

function evaluateSmashUpVictory(state: SmashUpCore): GameOverResult | undefined {
    const victoryTarget = getSmashUpVictoryTarget(state);

    if (isSmashUpTwoVsTwoMode(state)) {
        const rawTeamTotals = getSmashUpRawTeamVpTotals(state);
        const candidateTeams = Object.entries(rawTeamTotals)
            .filter(([, total]) => total >= victoryTarget)
            .map(([teamId]) => teamId as import('./types').SmashUpTeamId);
        if (candidateTeams.length === 0) {
            return undefined;
        }

        const scores = getScores(state);
        const teamScores = getSmashUpTeamScores(state, scores);

        if (candidateTeams.length === 1) {
            const winners = getSmashUpTeamMembers(state, candidateTeams[0]);
            return {
                winner: winners[0],
                winners,
                scores,
            };
        }

        const sortedTeams = [...candidateTeams].sort((left, right) => teamScores[right] - teamScores[left]);
        if (teamScores[sortedTeams[0]] > teamScores[sortedTeams[1]]) {
            const winners = getSmashUpTeamMembers(state, sortedTeams[0]);
            return {
                winner: winners[0],
                winners,
                scores,
            };
        }

        return undefined;
    }

    const rawScores = Object.fromEntries(
        state.turnOrder.map((pid) => [pid, state.players[pid]?.vp ?? 0]),
    ) as Record<PlayerId, number>;
    const highestRawScore = Math.max(...Object.values(rawScores));
    if (highestRawScore < victoryTarget) return undefined;
    const rawLeaders = state.turnOrder.filter(pid => rawScores[pid] === highestRawScore);
    if (rawLeaders.length !== 1) return undefined;

    const scores = getScores(state);
    if (state.madnessDeck === undefined) {
        return { winner: rawLeaders[0], scores };
    }

    const highestScore = Math.max(...state.turnOrder.map(pid => scores[pid] ?? 0));
    const finalists = state.turnOrder.filter(pid => scores[pid] === highestScore);
    if (finalists.length === 1) return { winner: finalists[0], scores };

    const minMadness = Math.min(...finalists.map(pid => countMadnessCardsForPlayer(state, pid)));
    const winners = finalists.filter(pid => countMadnessCardsForPlayer(state, pid) === minMadness);
    if (winners.length === 1) return { winner: winners[0], scores };

    return { winner: winners[0], winners, scores };
}

function isGameOver(state: SmashUpCore): GameOverResult | undefined {
    if (state.gameResult) return state.gameResult;

    // 正常运行态只发布 endTurn 收口后锁定的结果，避免 draw/endTurn 能力尚未结算时抢跑。
    // 无 turnPhase 的旧快照/纯规则测试保留直接计算兼容路径。
    if (state.turnPhase !== undefined) return undefined;
    return evaluateSmashUpVictory(state);
}

export function getScores(state: SmashUpCore): Record<PlayerId, number> {
    const scores: Record<PlayerId, number> = {};
    for (const pid of state.turnOrder) {
        const player = state.players[pid];
        if (!player) continue;
        let vp = player.vp;

        if (state.madnessDeck !== undefined) {
            vp -= madnessVpPenalty(countMadnessCardsForPlayer(state, pid));
        }
        scores[pid] = vp;
    }
    return scores;
}

// ============================================================================

// ============================================================================

function domainInterceptEvent(
    state: SmashUpCore,
    event: SmashUpEvent
): SmashUpEvent | SmashUpEvent[] | null {
    const result = ongoingInterceptEvent(state, event);
    if (result !== undefined) return result;
    return event;
}

function resolveTitanClashEventsOnBase(
    state: SmashUpCore,
    baseIndex: number,
    now: number,
    challengerTitanUid?: string,
    matchState?: MatchState<SmashUpCore>,
    spiritOfForestVisitedBaseIndices: number[] = [],
): { events: SmashUpEvent[]; matchState?: MatchState<SmashUpCore> } {
    const base = state.bases[baseIndex];
    const baseDef = base ? getBaseDef(base.defId) : undefined;
    if (!base || baseDef?.allowMultipleTitans) return { events: [], matchState };

    const titansOnBase = getTitansOnBase(state, baseIndex);
    if (titansOnBase.length <= 1) return { events: [], matchState };

    const challenger = challengerTitanUid
        ? titansOnBase.find(titan => titan.uid === challengerTitanUid)
        : titansOnBase[titansOnBase.length - 1];
    if (!challenger) return { events: [], matchState };

    const defender = titansOnBase.find(titan => titan.uid !== challenger.uid);
    if (!defender) return { events: [], matchState };

    const challengerPower = getPlayerEffectivePowerOnBase(state, base, baseIndex, challenger.controllerId);
    const defenderPower = getPlayerEffectivePowerOnBase(state, base, baseIndex, defender.controllerId);
    const loser = challengerPower > defenderPower ? defender : challenger;

    if (loser.defId === 'huluwawa_little_king_kong' && loser.location.zone === 'base' && matchState) {
        const fromBaseIndex = loser.location.baseIndex;
        const destinations = state.bases.flatMap((candidate, index) => index === fromBaseIndex ? [] : [{
            baseIndex: index, label: getBaseDef(candidate.defId)?.name ?? candidate.defId,
        }]);
        if (destinations.length > 0) {
            const interaction = createSimpleChoice(
                'huluwawa_little_king_kong_clash_' + loser.uid + '_' + now,
                loser.controllerId,
                '葫芦小金刚：选择要移到的另一个基地',
                buildBaseTargetOptions(destinations, state),
                {
                    sourceId: 'huluwawa_little_king_kong_clash',
                    targetType: 'base',
                    autoResolveIfSingle: false,
                    responseValidationMode: 'live',
                    titleKey: 'ui.huluwawa_little_king_kong_clash_title',
                },
            );
            return {
                events: [],
                matchState: queueInteraction(matchState, {
                    ...interaction,
                    data: { ...interaction.data, continuationContext: { titanUid: loser.uid, fromBaseIndex } },
                }),
            };
        }
    }

    if (
        loser.defId === 'fairies_spirit_of_the_forest'
        && loser.location.zone === 'base'
        && matchState
    ) {
        const visitedBaseIndices = new Set(spiritOfForestVisitedBaseIndices);
        const loserBaseIndex = loser.location.baseIndex;
        const otherBases = state.bases
            .map((candidateBase, index) => ({
                baseIndex: index,
                label: getBaseDef(candidateBase.defId)?.name ?? `基地 ${index + 1}`,
            }))
            .filter(candidate => candidate.baseIndex !== loserBaseIndex);
        if (otherBases.length > 0) {
            const baseTargetOptions = buildBaseTargetOptions(otherBases, state).map(option => {
                if (!visitedBaseIndices.has(option.value.baseIndex)) return option;
                return {
                    ...option,
                    _ai: {
                        ...(option._ai ?? {}),
                        tags: [...(option._ai?.tags ?? []), 'spirit-of-forest-clash-chain-visited-base'],
                        effectIntent: 'move' as const,
                        targetKind: 'base' as const,
                        forcedTargetPolicy: 'must-avoid' as const,
                        priorityHint: -120,
                        derivedFrom: 'inferred' as const,
                    },
                };
            });
            const interaction = createSimpleChoice(
                `titan_fairies_spirit_of_the_forest_clash_move_${now}`,
                loser.controllerId,
                '丛林之灵：你可以改为将其移动到另一个基地',
                [
                    {
                        id: 'skip',
                        label: '照常移除',
                        labelKey: 'ui.titan_fairies_spirit_of_the_forest_clash_move_skip_option',
                        value: { skip: true },
                        displayMode: 'button' as const,
                    },
                    ...baseTargetOptions,
                ],
                {
                    sourceId: 'titan_fairies_spirit_of_the_forest_clash_move',
                    targetType: 'base',
                    autoResolveIfSingle: false,
                    titleKey: 'ui.titan_fairies_spirit_of_the_forest_clash_move_title',
                },
            );
            return {
                events: [],
                matchState: queueInteraction(matchState, {
                    ...interaction,
                    data: {
                        ...interaction.data,
                        continuationContext: {
                            titanUid: loser.uid,
                            fromBaseIndex: loser.location.baseIndex,
                            visitedBaseIndices: [...visitedBaseIndices],
                        },
                    },
                }),
            };
        }
    }

    return {
        events: [removeTitanFromPlay(loser, 'titan_clash', now)],
        matchState,
    };
}

function shouldDeferTitanClashForEvent(
    state: SmashUpCore,
    event: SmashUpEvent,
    baseIndex: number,
): boolean {
    if (!state.activeDuel || state.activeDuel.baseIndex !== baseIndex) return false;
    if (event.type !== SU_EVENT_TYPES.TITAN_PLAYED && event.type !== SU_EVENT_TYPES.TITAN_MOVED) return false;

    const titan = getTitanByUid(state, event.payload.titanUid);
    return titan?.defId === 'pecos_bill'
        && titan.location.zone === 'base'
        && titan.location.baseIndex === baseIndex
        && titan.metadata?.deferClashUntilDuelEnds === true;
}

function resolveTitanClashEvents(
    state: SmashUpCore,
    event: SmashUpEvent,
    matchState?: MatchState<SmashUpCore>,
): { events: SmashUpEvent[]; matchState?: MatchState<SmashUpCore> } {
    if (event.type !== SU_EVENT_TYPES.TITAN_PLAYED && event.type !== SU_EVENT_TYPES.TITAN_MOVED) {
        return { events: [], matchState };
    }

    const baseIndex = event.type === SU_EVENT_TYPES.TITAN_PLAYED
        ? event.payload.baseIndex
        : event.payload.toBaseIndex;
    if (shouldDeferTitanClashForEvent(state, event, baseIndex)) {
        return { events: [], matchState };
    }

    const spiritOfForestVisitedBaseIndices = event.type === SU_EVENT_TYPES.TITAN_MOVED
        && Array.isArray(event.payload.metadata?.spiritOfTheForestClashVisitedBaseIndices)
        ? event.payload.metadata.spiritOfTheForestClashVisitedBaseIndices
            .filter((value): value is number => typeof value === 'number')
        : [];

    return resolveTitanClashEventsOnBase(
        state,
        baseIndex,
        event.timestamp ?? 0,
        event.payload.titanUid,
        matchState,
        spiritOfForestVisitedBaseIndices,
    );
}

function resolveDeferredPecosBillClashEvents(
    state: SmashUpCore,
    now: number,
    matchState?: MatchState<SmashUpCore>,
): { events: SmashUpEvent[]; matchState?: MatchState<SmashUpCore> } {
    if (state.activeDuel) return { events: [], matchState };

    const events: SmashUpEvent[] = [];
    let workingState = state;
    let workingMatchState = matchState;
    const processedBases = new Set<number>();
    const deferredTitans = (state.titans ?? []).filter((titan) =>
        titan.defId === 'pecos_bill'
        && titan.location.zone === 'base'
        && titan.metadata?.deferClashUntilDuelEnds === true,
    );

    for (const titan of deferredTitans) {
        if (titan.location.zone !== 'base' || processedBases.has(titan.location.baseIndex)) continue;
        processedBases.add(titan.location.baseIndex);

        const clashResult = resolveTitanClashEventsOnBase(
            workingState,
            titan.location.baseIndex,
            now,
            titan.uid,
            workingMatchState,
        );
        if (clashResult.matchState) {
            workingMatchState = clashResult.matchState;
        }
        if (clashResult.events.length > 0) {
            events.push(...clashResult.events);
            for (const clashEvent of clashResult.events) {
                workingState = applyPostProcessPrefixEvent(workingState, clashEvent);
            }
        }

        const pecosAfterClash = getTitanByUid(workingState, titan.uid);
        if (pecosAfterClash?.location.zone === 'base' && pecosAfterClash.metadata?.deferClashUntilDuelEnds === true) {
            const clearedEvent: SmashUpEvent = {
                type: SU_EVENTS.TITAN_METADATA_UPDATED,
                payload: {
                    titanUid: pecosAfterClash.uid,
                    metadataUpdate: { deferClashUntilDuelEnds: false },
                    reason: 'pecos_bill_duel_end',
                },
                timestamp: now,
            };
            events.push(clearedEvent);
            workingState = applyPostProcessPrefixEvent(workingState, clearedEvent);
        }
    }

    return { events, matchState: workingMatchState };
}

// ============================================================================

// ============================================================================

function postProcessSystemEvents(
    state: SmashUpCore,
    events: SmashUpEvent[],
    random: RandomFn,
    matchState?: MatchState<SmashUpCore>,
    options?: PostProcessSystemEventsOptions & {
        skipImmediateStartTurnMinionTriggers?: boolean;
        recordImmediateStartTurnProcessedMinionUids?: boolean;
        skipReactionQueueResolution?: boolean;
    },
): { events: SmashUpEvent[]; matchState?: MatchState<SmashUpCore> } {

    if (events.length > 0 && events.every(event => event.type === SU_EVENTS.REACTION_PASS_REQUESTED)) {
        return { events, matchState };
    }

    const now = events.length > 0 && typeof events[0].timestamp === 'number' ? events[0].timestamp : 0;
    // 当前玩家作为 trigger 的 sourcePlayerId
    let pid = getCurrentPlayerId(state);
    const turnStartedEvent = [...events].reverse().find(event => event.type === SU_EVENTS.TURN_STARTED) as TurnStartedEvent | undefined;
    if (turnStartedEvent) {
        pid = turnStartedEvent.payload.playerId;
    }

    let ms = matchState ?? createReactionQueueFallbackState(state);
    const inputEventsAlreadyReduced = !!options?.inputEventsAlreadyReduced;

    const destroySys = getSmashUpRuntimeSys(ms);
    if (!destroySys._processedDestroyEvents || !(destroySys._processedDestroyEvents instanceof Set)) {
        destroySys._processedDestroyEvents = new Set<string>();
    }
    if (!destroySys._processedAffectEvents || !(destroySys._processedAffectEvents instanceof Set)) {
        destroySys._processedAffectEvents = new Set<string>();
    }
    const processedDestroyEventKeys = destroySys._processedDestroyEvents;
    const processedAffectEventKeys = destroySys._processedAffectEvents;
    const destroyEventKeysInBatch = new Set<string>();
    const affectEventKeysInBatch = new Set<string>();
    for (const event of events) {
        if (event.type === SU_EVENTS.MINION_DESTROYED) {
            destroyEventKeysInBatch.add(buildDestroyEventKey(event as MinionDestroyedEvent));
        }
        for (const key of buildAffectEventKeys(ms.core, event as SmashUpEvent, pid)) {
            affectEventKeysInBatch.add(key);
        }
    }
    // 如果输入事件已在 execute 阶段完成 destroy→move→affect 链，
    // 则这些 MINION_DESTROYED / 影响类事件不应在 PPSE 再次触发。
    // 通过提前写入去重集合，让本轮 processDestroyMoveCycle 跳过。
    if (inputEventsAlreadyReduced) {
        for (const key of destroyEventKeysInBatch) {
            processedDestroyEventKeys.add(key);
        }
        for (const key of affectEventKeysInBatch) {
            processedAffectEventKeys.add(key);
        }
    }

    // 渚濇鎵ц淇濇姢杩囨护 + trigger 鍚庡鐞嗭紙閾惧紡浼犻€?matchState锛?
    // destroy 鈫?move 寰幆鐩村埌绋冲畾锛坢ove 瑙﹀彂鍣ㄥ彲鑳戒骇鐢熸柊鐨?MINION_DESTROYED锛?
    const afterDestroyMove = processDestroyMoveCycle(events, ms, pid, random, now, {
        skipDestroyEventKeys: processedDestroyEventKeys,
        skipReactionQueueResolution: options?.skipReactionQueueResolution,
    });
    if (afterDestroyMove.matchState) ms = afterDestroyMove.matchState;
    // 每个扫描器都会重放同批事件前缀。只继承前一轮的系统状态，领域状态从该批起点开始。
    const afterReturnToHand = processReturnToHandTriggers(afterDestroyMove.events, { ...ms, core: state }, pid, random, now);
    if (afterReturnToHand.matchState) ms = afterReturnToHand.matchState;
    const afterClydeChoice = processClydeDetachChoices(afterReturnToHand.events, { ...ms, core: state }, now, random);
    if (afterClydeChoice.matchState) ms = { ...ms, sys: afterClydeChoice.matchState.sys };
    // 杩斿洖鎵嬬墝/鏀剧墝搴撳簳淇濇姢杩囨护锛堜笌 execute() 鍚庡鐞嗗榻愶級
    const afterProtectedAffect = filterProtectedAffectEvents(afterClydeChoice.events, state, pid);
    const afterAffect = processAffectTriggers(afterProtectedAffect, { ...ms, core: state }, pid, random, now, {
        skipAffectEventKeys: processedAffectEventKeys,
    });
    if (afterAffect.matchState) ms = afterAffect.matchState;
    const afterDeckInspection = processDeckInspectionTriggers(afterAffect.events, { ...ms, core: state }, pid, random, now);
    if (afterDeckInspection.matchState) ms = afterDeckInspection.matchState;

    for (const key of destroyEventKeysInBatch) {
        processedDestroyEventKeys.add(key);
    }
    for (const key of affectEventKeysInBatch) {
        processedAffectEventKeys.add(key);
    }

    // 先 reduce 到临时 core 中，让 fireMinionPlayedTriggers 拿到最新的牌库/手牌状态。
    // 必须防止同一 MINION_PLAYED 事件被重复处理。去重策略：

    const derivedEvents: SmashUpEvent[] = [];

    const prePlayEvents: SmashUpEvent[] = [];
    let prePlayCore = state;
    const appendPrePlayEvent = (event: SmashUpEvent) => {
        prePlayEvents.push(event);
        prePlayCore = applyPostProcessPrefixEvent(prePlayCore, event);
    };
    
    // 鍒濆鍖栧凡澶勭悊浜嬩欢闆嗗悎锛堝鏋滀笉瀛樺湪锛?
    // 浣跨敤 any 绫诲瀷鏂█缁曡繃 SystemState 绫诲瀷闄愬埗锛堣繖鏄父鎴忕壒瀹氱殑涓存椂鐘舵€侊級
    // 銆怐45 淇銆戠粺涓€澶勭悊 MINION_PLAYED 鍜?ACTION_PLAYED 鐨勫幓閲?
    const sysState = getSmashUpRuntimeSys(ms);
    if (!sysState._processedPlayedEvents || !(sysState._processedPlayedEvents instanceof Set)) {
        sysState._processedPlayedEvents = new Set<string>();
    }
    const processedSet = sysState._processedPlayedEvents;

    if (!(sysState._processedMunchkinMonsterPlayedEvents instanceof Set)) {
        sysState._processedMunchkinMonsterPlayedEvents = new Set<string>();
    }
    const processedMunchkinMonsterPlayedEvents = sysState._processedMunchkinMonsterPlayedEvents;
    if (!(sysState._processedMunchkinMonsterDefeatedEvents instanceof Set)) {
        sysState._processedMunchkinMonsterDefeatedEvents = new Set<string>();
    }
    const processedMunchkinMonsterDefeatedEvents = sysState._processedMunchkinMonsterDefeatedEvents;
    
    // 【修复】清理返回手牌的随从的去重标记
    // 当随从返回手牌后再次打出时，应该重新触发 onPlay 能力
    for (const event of afterDeckInspection.events) {
        if (event.type === SU_EVENTS.MINION_RETURNED) {
            const returnedEvt = event as { type: string; payload: { minionUid: string; fromBaseIndex: number } };
            const eventKey = `MINION:${returnedEvt.payload.minionUid}@${returnedEvt.payload.fromBaseIndex}`;
            processedSet.delete(eventKey);
        }
        if (event.type === SU_EVENTS.BURIED_CARD_RETURNED_TO_HAND) {
            const returnedEvt = event as { type: string; payload: { cardUid: string; baseIndex: number } };
            const eventKey = `MINION:${returnedEvt.payload.cardUid}@${returnedEvt.payload.baseIndex}`;
            processedSet.delete(eventKey);
        }
    }
    
    for (const [eventIndex, event] of afterDeckInspection.events.entries()) {
        if (event.type === SU_EVENTS.CARD_STORED) {
            const payload = event.payload as { playerId: PlayerId; cardUid: string; reason?: string };
            let tempCore = prePlayCore;
            if (!inputEventsAlreadyReduced) {
                tempCore = applyPostProcessPrefixEvent(tempCore, event as SmashUpEvent);
            }
            const sourceEventId = `stored-card-entered-stasis:${payload.cardUid}:${eventIndex}:${event.timestamp}`;
            const frameId = `stored-card-entered-stasis-frame:${payload.cardUid}:${eventIndex}:${event.timestamp}`;
            const queued = payload.reason === 'backtimers_stasis'
                ? collectTriggers(tempCore, 'onStoredCardEnteredStasis', {
                    state: tempCore,
                    matchState: tempCore === ms.core ? ms : { ...ms, core: tempCore },
                    playerId: payload.playerId,
                    storedCardUid: payload.cardUid,
                    reason: payload.reason,
                    frameId,
                    sourceEventId,
                    random,
                    now: event.timestamp,
                })
                : undefined;
            if (queued) {
                derivedEvents.push(queued);
                tempCore = applyTriggerQueueFactEvent(tempCore, queued);
                ms = { ...ms, core: tempCore };
            }
            prePlayEvents.push(event as SmashUpEvent);
            prePlayCore = tempCore;
        } else if (event.type === SU_EVENTS.STORED_CARD_COUNTER_CHANGED) {
            const payload = event.payload as { playerId: PlayerId; cardUid: string; delta: number; reason?: string };
            let tempCore = prePlayCore;
            if (!inputEventsAlreadyReduced) {
                tempCore = applyPostProcessPrefixEvent(tempCore, event as SmashUpEvent);
            }
            const sourceEventId = `stored-card-counter:${payload.cardUid}:${eventIndex}:${event.timestamp}`;
            const frameId = `stored-card-counter-frame:${payload.cardUid}:${eventIndex}:${event.timestamp}`;
            const queued = payload.delta < 0
                ? collectTriggers(tempCore, 'onStoredCardCounterChanged', {
                    state: tempCore,
                    matchState: tempCore === ms.core ? ms : { ...ms, core: tempCore },
                    playerId: payload.playerId,
                    storedCardUid: payload.cardUid,
                    stasisCounterDelta: payload.delta,
                    reason: payload.reason,
                    frameId,
                    sourceEventId,
                    random,
                    now: event.timestamp,
                })
                : undefined;
            if (queued) {
                derivedEvents.push(queued);
                tempCore = applyTriggerQueueFactEvent(tempCore, queued);
                ms = { ...ms, core: tempCore };
            }
            prePlayEvents.push(event as SmashUpEvent);
            prePlayCore = tempCore;
        } else if (event.type === SU_EVENTS.VP_AWARDED) {
            const vpEvt = event as VpAwardedEvent;
            const tempCore = prePlayCore;
            const sourceEventId = `vp-awarded:${vpEvt.payload.playerId}:${event.timestamp}`;
            const frameId = `vp-awarded-frame:${vpEvt.payload.playerId}:${event.timestamp}`;
            const queued = collectTriggers(tempCore, 'onVpAwarded', {
                state: tempCore,
                matchState: tempCore === ms.core ? ms : { ...ms, core: tempCore },
                playerId: vpEvt.payload.playerId,
                vpAmount: vpEvt.payload.amount,
                reason: vpEvt.payload.reason,
                frameId,
                sourceEventId,
                random,
                now: event.timestamp,
            });
            if (queued) {
                derivedEvents.push(queued);
            }
            appendPrePlayEvent(event);
        } else if (event.type === SU_EVENTS.BASE_SCORED) {
            const scoreEvt = event as BaseScoredEvent;
            let tempCore = prePlayCore;
            for (const ranking of scoreEvt.payload.rankings) {
                if (ranking.vp <= 0) continue;
                const sourceEventId = `base-scored-vp:${scoreEvt.payload.baseIndex}:${ranking.playerId}:${event.timestamp}`;
                const frameId = `base-scored-vp-frame:${scoreEvt.payload.baseIndex}:${ranking.playerId}:${event.timestamp}`;
                const queued = collectTriggers(tempCore, 'onVpAwarded', {
                    state: tempCore,
                    matchState: tempCore === ms.core ? ms : { ...ms, core: tempCore },
                    playerId: ranking.playerId,
                    vpAmount: ranking.vp,
                    reason: 'base_scored',
                    baseIndex: scoreEvt.payload.baseIndex,
                    frameId,
                    sourceEventId,
                    random,
                    now: event.timestamp,
                });
                if (queued) {
                    derivedEvents.push(queued);
                }
            }
            appendPrePlayEvent(event);
        } else if (event.type === SU_EVENTS.BASE_CLEARED) {
            const clearEvt = event as BaseClearedEvent;
            const preClearCore = prePlayCore;
            const postClearCore = inputEventsAlreadyReduced ? state : reduceBaseClearedEvent(preClearCore, clearEvt);
            const queuedClearDiscard = queueBaseClearedMinionDiscardTriggers({
                preClearCore,
                postClearCore,
                clearEvent: clearEvt,
                random,
                matchState: { ...ms, core: postClearCore },
            });
            derivedEvents.push(...queuedClearDiscard.events);
            ms = queuedClearDiscard.matchState ?? ms;
            appendPrePlayEvent(event);
        } else if (event.type === SU_EVENTS.BASE_REPLACED) {
            const replaceEvt = event as BaseReplacedEvent;
            const preReplaceCore = prePlayCore;
            const postReplaceCore = inputEventsAlreadyReduced ? state : reduceBaseReplacedEvent(preReplaceCore, replaceEvt);
            const sourceEventId = `base-replaced:${replaceEvt.payload.baseIndex}:${replaceEvt.payload.newBaseDefId}:${event.timestamp}`;
            const queuedReveal = collectExtendedBaseAbilityTriggers({
                core: postReplaceCore,
                timing: 'onBaseRevealed',
                ownerPlayerId: pid,
                baseIndex: replaceEvt.payload.baseIndex,
                reason: 'base_replaced',
                frameId: sourceEventId,
                sourceEventId,
                now: event.timestamp,
            });
            if (queuedReveal) {
                derivedEvents.push(queuedReveal as unknown as SmashUpEvent);
            }
            appendPrePlayEvent(event);
        } else if (event.type === SU_EVENTS.CARDS_DISCARDED || event.type === SU_EVENTS.CARDS_MILLED) {
            const discardEvt = event as { type: string; payload: { playerId: PlayerId; cardUids: string[] }; timestamp: number };
            const tempCore = prePlayCore;
            const sourceZone = event.type === SU_EVENTS.CARDS_MILLED ? 'deck' : 'hand';
            // 初始命令事件在进入这里前可能已经被管线归约；此时卡牌已经离开手牌/牌库，
            // 只能从归约后的各玩家弃牌堆按 UID 回查，才能为弃牌触发保留完整卡牌快照。
            const sourceCards = inputEventsAlreadyReduced
                ? Object.values(tempCore.players).flatMap(player => player.discard ?? [])
                : sourceZone === 'deck'
                    ? tempCore.players[discardEvt.payload.playerId]?.deck ?? []
                    : tempCore.players[discardEvt.payload.playerId]?.hand ?? [];
            const uidSet = new Set(discardEvt.payload.cardUids);
            const discardedCards = sourceCards
                .filter(card => uidSet.has(card.uid))
                .map(card => ({ uid: card.uid, defId: card.defId, ownerId: card.owner }));
            const queued = collectTriggers(tempCore, 'onCardsDiscarded', {
                state: tempCore,
                matchState: ms,
                playerId: discardEvt.payload.playerId,
                discardedCards,
                discardedFromZone: sourceZone,
                frameId: `cards-discarded-frame:${event.type}:${discardEvt.payload.playerId}:${event.timestamp}`,
                sourceEventId: `cards-discarded:${event.type}:${discardEvt.payload.playerId}:${event.timestamp}`,
                random,
                now: event.timestamp,
            });
            if (queued) {
                derivedEvents.push(markActionTriggerQueue(queued, readActionResolutionOrigin(event)));
            }
            appendPrePlayEvent(event);
        } else if (event.type === SU_EVENTS.MINION_PLAYED) {
            const playedEvt = event as MinionPlayedEvent;
            

            const eventKey = `MINION:${playedEvt.payload.cardUid}@${playedEvt.payload.baseIndex}`;
            

            if (processedSet.has(eventKey)) {
                appendPrePlayEvent(event);
                continue;
            }
            
            // 标记为已处理
            processedSet.add(eventKey);
            
            // 将之前积累的事件 reduce 到临时 core

            let tempCore = prePlayCore;

            const payload = event.payload;
            if (!inputEventsAlreadyReduced) {
                tempCore = reduceMinionPlayedEvent(tempCore, playedEvt);
            } else if (payload.fromDeck || payload.fromDiscard || payload.fromBuried || payload.fromStored) {
                tempCore = reduceMinionPlayedEvent(tempCore, playedEvt);
            }
            
            const actionOrigin = readActionResolutionOrigin(event);
            const beforeInteractionIds = actionOrigin ? actionInteractionIds(ms) : undefined;
            const triggers = fireMinionPlayedTriggers({
                core: tempCore,
                matchState: getPlayCardsContextForBuriedPlay(ms, playedEvt.payload.fromBuried),
                playerId: payload.playerId,
                cardUid: payload.cardUid,
                defId: payload.defId,
                baseIndex: payload.baseIndex,
                power: payload.power,
                random,
                now: event.timestamp,
                playedEvt: event as MinionPlayedEvent,
            });
            if (actionOrigin && beforeInteractionIds) {
                const marked = markActionResolutionResult(beforeInteractionIds, triggers.matchState ?? ms, triggers.events, actionOrigin);
                derivedEvents.push(...marked.events.map(derived => derived.type === SU_EVENTS.TRIGGER_QUEUED
                    ? markActionTriggerQueue(derived, actionOrigin) : derived));
                ms = marked.state;
            } else {
                derivedEvents.push(...triggers.events);
                if (triggers.matchState) ms = triggers.matchState;
            }
        } else if (event.type === SU_EVENTS.ACTION_PLAYED) {
            // ACTION_PLAYED 事件也要去重，防止 action onPlay 被重复触发
            // 典型场景：传送门创建交互后，pipeline 重新进入 postProcessSystemEvents
            const playedEvt = event as ActionPlayedEvent & {
                payload: ActionPlayedEvent['payload'] & {
                    targetBaseIndex?: number;
                    targetType?: 'base' | 'minion';
                    targetMinionUid?: string;
                };
            };
            

            const eventKey = `ACTION:${playedEvt.payload.cardUid}@${playedEvt.payload.playerId}`;
            

            if (processedSet.has(eventKey)) {
                appendPrePlayEvent(event);
                continue;
            }
            
            // 标记为已处理
            processedSet.add(eventKey);
            
            // ACTION_PLAYED 的 onActionPlayed 触发：基底/ongoing 同步入队
            let tempCore = ms.core;
            let tempMatchState = ms;
            const laterActionCount = afterDeckInspection.events.slice(eventIndex + 1).filter(candidate =>
                candidate.type === SU_EVENTS.ACTION_PLAYED && candidate.payload.playerId === playedEvt.payload.playerId).length;
            const actionPlayOrdinal = playedEvt.payload.actionPlayOrdinal ?? (inputEventsAlreadyReduced
                ? (state.players[playedEvt.payload.playerId]?.actionCardsPlayedThisTurn ?? 0) - laterActionCount
                : (prePlayCore.players[playedEvt.payload.playerId]?.actionCardsPlayedThisTurn ?? 0) + 1);
            const actionOrigin = {
                instanceId: `${playedEvt.payload.cardUid}:${playedEvt.payload.playerId}:${event.timestamp}:${actionPlayOrdinal}`,
                playerId: playedEvt.payload.playerId,
                cardUid: playedEvt.payload.cardUid,
                defId: playedEvt.payload.defId,
            };
            const sourceEventId = `action-played:${playedEvt.payload.cardUid}:${event.timestamp}`;
            const frameId = `action-played-frame:${playedEvt.payload.cardUid}:${event.timestamp}`;

            const targetBaseWasReplacedByThisAction = playedEvt.payload.targetBaseIndex !== undefined
                && afterDeckInspection.events.some(candidate => {
                    if (candidate.type !== SU_EVENTS.BASE_REPLACED) return false;
                    const replaced = candidate as BaseReplacedEvent;
                    return replaced.timestamp === event.timestamp
                        && replaced.payload.baseIndex === playedEvt.payload.targetBaseIndex;
                });

            if (playedEvt.payload.targetBaseIndex !== undefined && !targetBaseWasReplacedByThisAction) {
                const queuedBase = collectBaseAbilityTriggers({
                    core: tempCore,
                    timing: 'onActionPlayed',
                    ownerPlayerId: playedEvt.payload.playerId,
                    baseIndex: playedEvt.payload.targetBaseIndex,
                    actionPlayScope: 'targetBase',
                    actionDestinationOverride: playedEvt.payload.destinationOverride,
                    actionTargetBaseIndex: playedEvt.payload.targetBaseIndex,
                    actionTargetType: playedEvt.payload.targetType,
                    actionTargetMinionUid: playedEvt.payload.targetMinionUid,
                    triggerCardUid: playedEvt.payload.cardUid,
                    triggerCardDefId: playedEvt.payload.defId,
                    triggerCardOwnerId: playedEvt.payload.ownerId ?? playedEvt.payload.playerId,
                    frameId,
                    sourceEventId,
                    now: event.timestamp,
                });
                if (queuedBase) {
                    const marked = markActionTriggerQueue(queuedBase, actionOrigin);
                    derivedEvents.push(marked as unknown as SmashUpEvent);
                    tempCore = applyTriggerQueueFactEvent(tempCore, marked as unknown as SmashUpEvent);
                    tempMatchState = { ...tempMatchState, core: tempCore };
                }

                const queuedExtendedBase = collectExtendedBaseAbilityTriggers({
                    core: tempCore,
                    timing: 'onActionPlayed',
                    ownerPlayerId: playedEvt.payload.playerId,
                    baseIndex: playedEvt.payload.targetBaseIndex,
                    reason: 'action-played',
                    actionDestinationOverride: playedEvt.payload.destinationOverride,
                    actionTargetBaseIndex: playedEvt.payload.targetBaseIndex,
                    actionTargetType: playedEvt.payload.targetType,
                    actionTargetMinionUid: playedEvt.payload.targetMinionUid,
                    triggerCardUid: playedEvt.payload.cardUid,
                    triggerCardDefId: playedEvt.payload.defId,
                    triggerCardOwnerId: playedEvt.payload.ownerId ?? playedEvt.payload.playerId,
                    frameId,
                    sourceEventId,
                    now: event.timestamp,
                });
                if (queuedExtendedBase) {
                    const marked = markActionTriggerQueue(queuedExtendedBase, actionOrigin);
                    derivedEvents.push(marked as unknown as SmashUpEvent);
                    tempCore = applyTriggerQueueFactEvent(tempCore, marked as unknown as SmashUpEvent);
                    tempMatchState = { ...tempMatchState, core: tempCore };
                }
            }

            for (let baseIndex = 0; baseIndex < tempCore.bases.length; baseIndex += 1) {
                const queuedGlobalBase = collectBaseAbilityTriggers({
                    core: tempCore,
                    timing: 'onActionPlayed',
                    ownerPlayerId: playedEvt.payload.playerId,
                    baseIndex,
                    actionPlayScope: 'allBases',
                    actionPlayOrdinal,
                    actionDestinationOverride: playedEvt.payload.destinationOverride,
                    actionTargetBaseIndex: playedEvt.payload.targetBaseIndex,
                    actionTargetType: playedEvt.payload.targetType,
                    actionTargetMinionUid: playedEvt.payload.targetMinionUid,
                    triggerCardUid: playedEvt.payload.cardUid,
                    triggerCardDefId: playedEvt.payload.defId,
                    triggerCardOwnerId: playedEvt.payload.ownerId ?? playedEvt.payload.playerId,
                    frameId,
                    sourceEventId,
                    now: event.timestamp,
                });
                if (queuedGlobalBase) {
                    const marked = markActionTriggerQueue(queuedGlobalBase, actionOrigin);
                    derivedEvents.push(marked as unknown as SmashUpEvent);
                    tempCore = applyTriggerQueueFactEvent(tempCore, marked as unknown as SmashUpEvent);
                    tempMatchState = { ...tempMatchState, core: tempCore };
                }
            }

            const queuedActionTriggers = collectTriggers(tempCore, 'onActionPlayed', {
                state: tempCore,
                actionPlayOrdinal,
                matchState: getPlayCardsContextForBuriedPlay(tempMatchState, playedEvt.payload.fromBuried),
                playerId: playedEvt.payload.playerId,
                baseIndex: playedEvt.payload.targetBaseIndex,
                actionTargetBaseIndex: playedEvt.payload.targetBaseIndex,
                actionTargetType: playedEvt.payload.targetType,
                actionTargetMinionUid: playedEvt.payload.targetMinionUid,
                triggerCardUid: playedEvt.payload.cardUid,
                triggerCardDefId: playedEvt.payload.defId,
                triggerCardOwnerId: playedEvt.payload.ownerId ?? playedEvt.payload.playerId,
                frameId,
                sourceEventId,
                random,
                now: event.timestamp,
            });
            if (queuedActionTriggers) {
                const marked = markActionTriggerQueue(queuedActionTriggers, actionOrigin);
                derivedEvents.push(marked);
                tempCore = applyTriggerQueueFactEvent(tempCore, marked);
                tempMatchState = { ...tempMatchState, core: tempCore };
            }

            ms = tempMatchState;
            appendPrePlayEvent(event);
        } else if (event.type === SU_EVENTS.MUNCHKIN_MONSTER_PLAYED) {
            const playedEvt = event as SmashUpEvent & {
                payload: { baseIndex: number; monsterDefId: string; monsterUid: string };
            };
            const eventKey = `MONSTER:${playedEvt.payload.monsterUid}@${playedEvt.payload.baseIndex}`;
            if (processedMunchkinMonsterPlayedEvents.has(eventKey)) {
                appendPrePlayEvent(event);
                continue;
            }
            processedMunchkinMonsterPlayedEvents.add(eventKey);
            let tempCore = prePlayCore;
            if (!inputEventsAlreadyReduced) {
                tempCore = reduceMunchkinMonsterPlayedEvent(tempCore, playedEvt as MunchkinMonsterPlayedEvent);
            }
            const base = tempCore.bases[playedEvt.payload.baseIndex];
            const monster = base?.monsters?.find(candidate => candidate.uid === playedEvt.payload.monsterUid);
            if (
                base?.defId === 'base_whack_a_ghoul'
                && monster
                && isMunchkinUndeadMonster(monster.defId)
            ) {
                derivedEvents.push({
                    type: SU_EVENTS.MUNCHKIN_MONSTER_TO_DECK_BOTTOM,
                    payload: {
                        baseIndex: playedEvt.payload.baseIndex,
                        monsterUid: monster.uid,
                        monsterDefId: monster.defId,
                        reason: 'base_whack_a_ghoul',
                    },
                    timestamp: event.timestamp,
                } as SmashUpEvent);
            }
            appendPrePlayEvent(event);
        } else if (event.type === SU_EVENTS.MUNCHKIN_MONSTER_DEFEATED) {
            const defeatedEvt = event as SmashUpEvent & {
                payload: {
                    playerId: PlayerId;
                    baseIndex: number;
                    monsterDefId?: string;
                    monsterUid: string;
                    treasureUids?: string[];
                    grantTreasureExtraPlay?: boolean;
                    reason: string;
                };
            };
            const eventKey = `MONSTER_DEFEATED:${defeatedEvt.payload.monsterUid}@${defeatedEvt.payload.baseIndex}:${event.timestamp}`;
            if (processedMunchkinMonsterDefeatedEvents.has(eventKey)) {
                appendPrePlayEvent(event);
                continue;
            }
            processedMunchkinMonsterDefeatedEvents.add(eventKey);

            let tempCore = prePlayCore;
            const baseBeforeDefeat = tempCore.bases[defeatedEvt.payload.baseIndex];
            const monsterBeforeDefeat = baseBeforeDefeat?.monsters?.find(
                candidate => candidate.uid === defeatedEvt.payload.monsterUid,
            );
            const monsterDefId = monsterBeforeDefeat?.defId ?? defeatedEvt.payload.monsterDefId;
            const monsterPower = monsterDefId
                ? (getMunchkinSpecialCardDescriptor(monsterDefId)?.power ?? 0)
                : 0;
            if (!inputEventsAlreadyReduced) {
                tempCore = reduceMunchkinMonsterDefeatedEvent(tempCore, defeatedEvt as MunchkinMonsterDefeatedEvent);
            }
            let tempMatchState = { ...ms, core: tempCore };
            const sourceEventId = `monster-destroyed:${defeatedEvt.payload.monsterUid}:${defeatedEvt.payload.baseIndex}:${event.timestamp}`;
            const frameId = `monster-destroyed-frame:${defeatedEvt.payload.monsterUid}:${defeatedEvt.payload.baseIndex}:${event.timestamp}`;

            const queuedMonsterTriggers = collectTriggers(tempCore, 'onMonsterDestroyed', {
                state: tempCore,
                matchState: tempMatchState,
                playerId: defeatedEvt.payload.playerId,
                baseIndex: defeatedEvt.payload.baseIndex,
                destroyedMonsterUid: defeatedEvt.payload.monsterUid,
                destroyedMonsterDefId: monsterDefId,
                destroyedMonsterPower: monsterPower,
                destroyerId: defeatedEvt.payload.playerId,
                reason: defeatedEvt.payload.reason,
                frameId,
                sourceEventId,
                random,
                now: event.timestamp,
            });
            if (queuedMonsterTriggers) {
                derivedEvents.push(queuedMonsterTriggers);
                tempCore = applyTriggerQueueFactEvent(tempCore, queuedMonsterTriggers);
                tempMatchState = { ...tempMatchState, core: tempCore };
            }

            const queuedMonsterBaseTriggers = collectExtendedBaseAbilityTriggers({
                core: tempCore,
                timing: 'onMonsterDestroyed',
                ownerPlayerId: defeatedEvt.payload.playerId,
                baseIndex: defeatedEvt.payload.baseIndex,
                triggerMinionDefId: monsterDefId,
                triggerMinionPower: monsterPower,
                destroyerId: defeatedEvt.payload.playerId,
                reason: defeatedEvt.payload.reason,
                frameId,
                sourceEventId,
                now: event.timestamp,
            });
            if (queuedMonsterBaseTriggers) {
                derivedEvents.push(queuedMonsterBaseTriggers);
                tempCore = applyTriggerQueueFactEvent(tempCore, queuedMonsterBaseTriggers);
                tempMatchState = { ...tempMatchState, core: tempCore };
            }

            if (defeatedEvt.payload.grantTreasureExtraPlay) {
                const awardedUids = defeatedEvt.payload.treasureUids ?? [];
                const hand = tempCore.players[defeatedEvt.payload.playerId]?.hand ?? [];
                for (const treasureUid of awardedUids) {
                    const treasure = hand.find(card => card.uid === treasureUid);
                    if (!treasure) continue;
                    if (getCardDef(treasure.defId)?.type === 'minion') {
                        derivedEvents.push(grantExtraMinion(
                            defeatedEvt.payload.playerId,
                            'munchkin_warriors_cleave',
                            event.timestamp,
                            undefined,
                            { playTiming: 'immediate', specificCardUid: treasure.uid },
                        ));
                    } else {
                        derivedEvents.push(grantExtraAction(
                            defeatedEvt.payload.playerId,
                            'munchkin_warriors_cleave',
                            event.timestamp,
                            { playTiming: 'immediate', restrictToCardUid: treasure.uid },
                        ));
                    }
                }
            }

            ms = tempMatchState;
            appendPrePlayEvent(event);
        } else {
            appendPrePlayEvent(event);
        }
    }

    let finalDerived = derivedEvents;
    if (derivedEvents.length > 0) {
        const derivedCoreBeforeEvents = ms.core;
        const derivedAffectEventKeysInBatch = new Set<string>();
        for (const event of derivedEvents) {
            if (event.type === SU_EVENTS.MINION_DESTROYED) {
                destroyEventKeysInBatch.add(buildDestroyEventKey(event as MinionDestroyedEvent));
            }
            for (const key of buildAffectEventKeys(ms.core, event as SmashUpEvent, pid)) {
                derivedAffectEventKeysInBatch.add(key);
            }
        }
        const afterDerivedDestroyMove = processDestroyMoveCycle(derivedEvents, ms, pid, random, now, {
            skipDestroyEventKeys: processedDestroyEventKeys,
            skipReactionQueueResolution: options?.skipReactionQueueResolution,
        });
        if (afterDerivedDestroyMove.matchState) ms = afterDerivedDestroyMove.matchState;
        const afterDerivedReturnToHand = processReturnToHandTriggers(afterDerivedDestroyMove.events, { ...ms, core: derivedCoreBeforeEvents }, pid, random, now);
        if (afterDerivedReturnToHand.matchState) ms = afterDerivedReturnToHand.matchState;
        const afterDerivedClydeChoice = processClydeDetachChoices(afterDerivedReturnToHand.events, { ...ms, core: derivedCoreBeforeEvents }, now, random);
        if (afterDerivedClydeChoice.matchState) ms = { ...ms, sys: afterDerivedClydeChoice.matchState.sys };
        // 杩斿洖鎵嬬墝/鏀剧墝搴撳簳淇濇姢杩囨护锛堜笌 execute() 鍚庡鐞嗗榻愶級
        const afterDerivedProtectedAffect = filterProtectedAffectEvents(afterDerivedClydeChoice.events, derivedCoreBeforeEvents, pid);
        const afterDerivedAffect = processAffectTriggers(afterDerivedProtectedAffect, { ...ms, core: derivedCoreBeforeEvents }, pid, random, now, {
            skipAffectEventKeys: processedAffectEventKeys,
        });
        if (afterDerivedAffect.matchState) ms = afterDerivedAffect.matchState;
        const afterDerivedDeckInspection = processDeckInspectionTriggers(afterDerivedAffect.events, { ...ms, core: derivedCoreBeforeEvents }, pid, random, now);
        if (afterDerivedDeckInspection.matchState) ms = afterDerivedDeckInspection.matchState;
        finalDerived = afterDerivedDeckInspection.events;
        for (const key of derivedAffectEventKeysInBatch) {
            processedAffectEventKeys.add(key);
        }
    }

    // 随从正文等后处理链也可能产生 VP 事件；这些事件与命令原始事件一样拥有后续触发机会。
    const derivedVpTriggers: SmashUpEvent[] = [];
    let derivedVpCore = ms.core;
    for (let index = 0; index < finalDerived.length; index++) {
        const event = finalDerived[index];
        if (event.type !== SU_EVENTS.VP_AWARDED) continue;
        const sourceEventId = `vp-awarded-derived:${event.payload.playerId}:${event.timestamp}:${index}`;
        const queued = collectTriggers(derivedVpCore, 'onVpAwarded', {
            state: derivedVpCore, matchState: { ...ms, core: derivedVpCore }, playerId: event.payload.playerId,
            vpAmount: event.payload.amount, reason: event.payload.reason, frameId: `${sourceEventId}:frame`,
            sourceEventId, random, now: event.timestamp,
        });
        if (queued) {
            const marked = markActionTriggerQueue(queued, readActionResolutionOrigin(event));
            derivedVpTriggers.push(marked);
            derivedVpCore = applyTriggerQueueFactEvent(derivedVpCore, marked);
        }
    }
    const combined = [...afterDeckInspection.events, ...finalDerived, ...derivedVpTriggers];

    const talentDerived: SmashUpEvent[] = [];
    let talentCore = state;
    const shouldApplyForTalentScan = createUnreducedPostProcessEventPredicate(events, inputEventsAlreadyReduced);
    for (let eventIndex = 0; eventIndex < combined.length; eventIndex++) {
        const event = combined[eventIndex];
        if (shouldApplyForTalentScan(event)) {
            talentCore = applyPostProcessPrefixEvent(talentCore, event);
        }
        if (event.type !== SU_EVENTS.TALENT_USED) continue;
        const talentEvent = event as TalentUsedEvent;
        const { playerId, minionUid, defId, baseIndex } = talentEvent.payload;
        if (!minionUid) continue;
        const triggerMinion = talentCore.bases[baseIndex]?.minions.find(minion => minion.uid === minionUid);
        const sourceEventId = `onTalentUsed:${minionUid}:${event.timestamp}`;
        const queuedTalentTriggers = collectTriggers(talentCore, 'onTalentUsed', {
            state: talentCore,
            matchState: talentCore === ms.core ? ms : { ...ms, core: talentCore },
            playerId,
            baseIndex,
            triggerMinionUid: minionUid,
            triggerMinionDefId: defId,
            triggerMinion,
            frameId: sourceEventId,
            sourceEventId,
            random,
            now: event.timestamp,
        });
        if (queuedTalentTriggers) {
            talentDerived.push(queuedTalentTriggers);
            talentCore = applyTriggerQueueFactEvent(talentCore, queuedTalentTriggers);
        }
        const queuedBaseTalent = collectBaseAbilityTriggers({
            core: talentCore,
            timing: 'onTalentUsed',
            ownerPlayerId: playerId,
            baseIndex,
            triggerMinionUid: minionUid,
            triggerMinionDefId: defId,
            triggerMinionPower: triggerMinion?.basePower,
            frameId: sourceEventId,
            sourceEventId,
            now: event.timestamp,
        });
        if (queuedBaseTalent) {
            talentDerived.push(queuedBaseTalent as unknown as SmashUpEvent);
            talentCore = applyTriggerQueueFactEvent(talentCore, queuedBaseTalent as unknown as SmashUpEvent);
        }
    }
    const combinedWithTalent = [...combined, ...talentDerived];

    // 泰坦位置事件后处理：标准基地双泰坦自动 clash。
    // 使用 sys 上的去重集合，避免 pipeline 多次调用 postProcessSystemEvents 时重复追加同一批 clash 结果。
    const titanSys = getSmashUpRuntimeSys(ms);
    if (!titanSys._processedTitanPositionEvents || !(titanSys._processedTitanPositionEvents instanceof Set)) {
        titanSys._processedTitanPositionEvents = new Set<string>();
    }
    const processedTitanPositionEvents = titanSys._processedTitanPositionEvents;
    if (!titanSys._processedTitanRemovedEvents || !(titanSys._processedTitanRemovedEvents instanceof Set)) {
        titanSys._processedTitanRemovedEvents = new Set<string>();
    }
    const processedTitanRemovedEvents = titanSys._processedTitanRemovedEvents;

    const titanDerived: SmashUpEvent[] = [];
    let titanCore = state;
    const shouldApplyForTitanScan = createUnreducedPostProcessEventPredicate(events, inputEventsAlreadyReduced);
    for (let eventIndex = 0; eventIndex < combinedWithTalent.length; eventIndex++) {
        const event = combinedWithTalent[eventIndex];
        // state 已经包含了本轮原始领域事件（afterDeckInspection.events）的 reduce 结果；
        // 这里只需要把新增的派生事件继续 reduce 进临时 core，避免原始事件被重复结算。
        if (shouldApplyForTitanScan(event)) {
            titanCore = applyPostProcessPrefixEvent(titanCore, event);
        }
        if (
            event.type !== SU_EVENT_TYPES.TITAN_PLAYED
            && event.type !== SU_EVENT_TYPES.TITAN_MOVED
            && event.type !== SU_EVENT_TYPES.TITAN_REMOVED_FROM_PLAY
        ) continue;

        if (event.type === SU_EVENT_TYPES.TITAN_PLAYED || event.type === SU_EVENT_TYPES.TITAN_MOVED) {
            const eventBaseIndex = event.type === SU_EVENT_TYPES.TITAN_PLAYED
                ? event.payload.baseIndex
                : event.payload.toBaseIndex;
            const eventKey = `${event.type}:${event.payload.titanUid}@${eventBaseIndex}`;
            if (processedTitanPositionEvents.has(eventKey)) continue;
            processedTitanPositionEvents.add(eventKey);

            const clashResult = resolveTitanClashEvents(
                titanCore,
                event,
                titanCore === ms.core ? ms : { ...ms, core: titanCore },
            );
            if (clashResult.matchState) {
                ms = clashResult.matchState;
            }
            if (clashResult.events.length > 0) {
                titanDerived.push(...clashResult.events);
                for (const clashEvent of clashResult.events) {
                    titanCore = applyPostProcessPrefixEvent(titanCore, clashEvent);
                }
            }

            if (event.type === SU_EVENT_TYPES.TITAN_PLAYED) {
                const sourceEventId = `titan-played:${event.payload.titanUid}:${eventBaseIndex}:${event.timestamp}`;
                const queuedBase = collectBaseAbilityTriggers({
                    core: titanCore,
                    matchState: titanCore === ms.core ? ms : { ...ms, core: titanCore },
                    timing: 'onTitanPlayed',
                    ownerPlayerId: event.payload.controllerId,
                    baseIndex: eventBaseIndex,
                    triggerCardUid: event.payload.titanUid,
                    triggerCardDefId: event.payload.defId,
                    triggerCardOwnerId: event.payload.ownerId,
                    frameId: `titan-played-frame:${sourceEventId}`,
                    sourceEventId,
                    now: event.timestamp,
                });
                if (queuedBase) {
                    titanDerived.push(queuedBase);
                    titanCore = applyTriggerQueueFactEvent(titanCore, queuedBase);
                }
            }
        }

        if (event.type === SU_EVENT_TYPES.TITAN_MOVED) {
            const movedTitan = getTitanByUid(titanCore, event.payload.titanUid);
            if (movedTitan?.location.zone === 'base' && movedTitan.location.baseIndex === event.payload.toBaseIndex) {
                const queuedTitanMove = collectTriggers(titanCore, 'onTitanMoved', {
                    state: titanCore,
                    matchState: ms,
                    playerId: movedTitan.controllerId,
                    baseIndex: event.payload.toBaseIndex,
                    reason: event.payload.reason,
                    random,
                    now,
                });
                if (queuedTitanMove) {
                    titanDerived.push(queuedTitanMove);
                    titanCore = applyTriggerQueueFactEvent(titanCore, queuedTitanMove);
                }
            }
        }

        if (event.type === SU_EVENT_TYPES.TITAN_REMOVED_FROM_PLAY) {
            const eventKey = `${event.type}:${event.payload.titanUid}:${event.payload.reason}:${event.payload.fromBaseIndex ?? 'none'}`;
            if (processedTitanRemovedEvents.has(eventKey)) continue;
            processedTitanRemovedEvents.add(eventKey);

            const queuedTitanRemoved = collectTriggers(titanCore, 'onTitanRemovedFromPlay', {
                state: titanCore,
                matchState: ms,
                playerId: event.payload.controllerId,
                baseIndex: event.payload.fromBaseIndex,
                sourceEventId: `titan-removed:${event.payload.titanUid}:${eventIndex}:${now}`,
                frameId: `titan-removed-frame:${event.payload.titanUid}:${eventIndex}:${now}`,
                sourceCardUid: event.payload.titanUid,
                sourceDefId: event.payload.defId,
                sourceBaseIndex: event.payload.fromBaseIndex,
                sourceControllerId: event.payload.controllerId,
                sourceOwnerPlayerId: event.payload.ownerId,
                random,
                now,
            }, { sourceDefIds: [event.payload.defId] });
            if (queuedTitanRemoved) {
                titanDerived.push(queuedTitanRemoved);
                titanCore = applyTriggerQueueFactEvent(titanCore, queuedTitanRemoved);
            }
        }
    }

    const deferredClashResult = resolveDeferredPecosBillClashEvents(
        titanCore,
        now,
        titanCore === ms.core ? ms : { ...ms, core: titanCore },
    );
    if (deferredClashResult.matchState) {
        ms = deferredClashResult.matchState;
    }
    if (deferredClashResult.events.length > 0) {
        titanDerived.push(...deferredClashResult.events);
        for (const deferredEvent of deferredClashResult.events) {
            titanCore = applyPostProcessPrefixEvent(titanCore, deferredEvent);
        }
    }

    let finalEvents = [...combinedWithTalent, ...titanDerived];
    const immediateExtraEvents = finalEvents.filter((event): event is LimitModifiedEvent =>
        event.type === SU_EVENTS.LIMIT_MODIFIED && event.payload.playTiming === 'immediate',
    );
    if (immediateExtraEvents.length > 0) {
        const msForImmediateExtra = titanCore === ms.core ? ms : { ...ms, core: titanCore };
        ms = queueImmediateExtraPlayInteractions(msForImmediateExtra, immediateExtraEvents);
    }

    // === Global reaction queue resolution (Wiki simultaneous ordering) ===
    // Important: the resolver must see the latest temporary core, including
    // movement/position events that happened in this post-process pass.
    // Otherwise a queued trigger like onTitanMoved still executes against the
    // old base position and silently fizzles.
    const msForQueue = titanCore === ms.core ? ms : { ...ms, core: titanCore };

    const hasUnreducedTriggerConsumption = !inputEventsAlreadyReduced
        && finalEvents.some(event => event.type === SU_EVENTS.TRIGGER_CONSUMED);
    // 外部出牌的 ACTION_PLAYED 可能仍在本批待提交；其事务帧将在归约时建立。
    // 不能让同批产生的触发在帧建立、行动正文开始之前抢先执行。
    const hasUncommittedActionTrigger = !inputEventsAlreadyReduced && finalEvents.some(event =>
        event.type === SU_EVENTS.TRIGGER_QUEUED && event.payload.triggers.some(trigger => {
            const origin = trigger.actionEffectOrigin;
            if (!origin || msForQueue.sys.resolution?.frames.some(frame => frame.id === origin.instanceId)) return false;
            return finalEvents.some(candidate => candidate.type === SU_EVENTS.ACTION_PLAYED
                && candidate.payload.cardUid === origin.cardUid && candidate.payload.playerId === origin.playerId
                && candidate.timestamp === event.timestamp);
        }),
    );
    const hasNewMandatoryTrigger = finalEvents.some(event => (
        event.type === SU_EVENTS.TRIGGER_QUEUED
        && (event.payload.triggers ?? []).some(trigger => (
            (trigger.resolutionClass === 'mandatory' || trigger.mandatory === true)
            && !isActionTriggerWaitingForBody(msForQueue, trigger)
        ))
    ));
    if (
        !options?.skipReactionQueueResolution
        && !hasUnreducedTriggerConsumption
        && !hasUncommittedActionTrigger
        && (hasNewMandatoryTrigger || !msForQueue.sys.interaction?.current)
    ) {
        const rq = maybeResolveReactionQueue(msForQueue, random, now, {
            materializeDomainEvents: false,
            suspendCurrentInteraction: hasNewMandatoryTrigger || Boolean(msForQueue.sys.interaction?.current),
        });
        if (rq) {
            finalEvents = [...finalEvents, ...rq.events];
            ms = rq.state;
        }
    }

    const startTurnWindowActive = ms.sys.phase === 'startTurn' || Boolean(getSmashUpRuntimeSys(ms)._smashupStartTurnWindowActive);
    const previouslyProcessedStartTurnMinionUids = new Set(
        getSmashUpRuntimeSys(ms)._ppseImmediateStartTurnProcessedMinionUids ?? [],
    );
    if (previouslyProcessedStartTurnMinionUids.size > 0) {
        ms = {
            ...ms,
            sys: {
                ...ms.sys,
                _ppseImmediateStartTurnProcessedMinionUids: undefined,
            } as SmashUpRuntimeSystemState,
        };
    }
    if (!options?.skipImmediateStartTurnMinionTriggers && startTurnWindowActive) {
        const processedPlayedUids = new Set(previouslyProcessedStartTurnMinionUids);
        const immediate = processImmediateStartTurnMinionTriggers(
            state,
            finalEvents,
            pid,
            random,
            ms,
            processedPlayedUids,
        );
        finalEvents = immediate.events;
        if (immediate.matchState) {
            ms = immediate.matchState;
        }
        const newlyProcessedUids = Array.from(processedPlayedUids)
            .filter(uid => !previouslyProcessedStartTurnMinionUids.has(uid));
        if (options?.recordImmediateStartTurnProcessedMinionUids && newlyProcessedUids.length > 0) {
            ms = {
                ...ms,
                sys: {
                    ...ms.sys,
                    _ppseImmediateStartTurnProcessedMinionUids: Array.from(processedPlayedUids),
                } as SmashUpRuntimeSystemState,
            };
        }
    }

    const hasStartTurnInteraction =
        !!ms.sys.interaction?.current
        || (ms.sys.interaction?.queue?.length ?? 0) > 0;

    const activeResolutionFrame = getActiveResolutionFrame(ms);
    const isActualStartTurnWindow = activeResolutionFrame?.kind === 'smashup:reaction:turn-start'
        || (activeResolutionFrame?.metadata as { smashupReactionSession?: { frameKind?: string } } | undefined)?.smashupReactionSession?.frameKind === 'turn-start';
    if (getSmashUpRuntimeSys(ms)._smashupStartTurnWindowActive && hasStartTurnInteraction && ms.sys.phase !== 'startTurn' && isActualStartTurnWindow) {
        ms = {
            ...ms,
            sys: {
                ...ms.sys,
                phase: 'startTurn',
            },
        };
    }

    if (getSmashUpRuntimeSys(ms)._smashupStartTurnWindowActive && !hasStartTurnInteraction) {
        ms = {
            ...ms,
            sys: {
                ...ms.sys,
                _smashupStartTurnWindowActive: undefined,
            } as SmashUpRuntimeSystemState,
        };
    }

    ms = materializeReturnedPostProcessEvents(
        ms,
        state,
        finalEvents,
        events,
        inputEventsAlreadyReduced,
    );

    ms = queueActionReturnToHandPrompts(ms, finalEvents, now);

    return { events: finalEvents, matchState: ms };
}

registerSmashUpReactionPostProcessor(postProcessSystemEvents);

/** 完成事实提交之后，在下一轮正常后处理外层续接事件。 */
const emitActionBodyContinuationProgram = createEffectProgram<{ continuation: SmashUpEvent }, SmashUpCore, SmashUpEvent>(
    context => ({ events: [context.continuation] }), { stableId: 'smashup:emit-action-body-continuation:v1' },
);

// ============================================================================
// 棰嗗煙鍐呮牳瀵煎嚭
// ============================================================================

export const SmashUpDomain: DomainCore<SmashUpCore, SmashUpCommand, SmashUpEvent> = {
    getAfterEventsProgressKeys: (initialState, events) => events.flatMap(event => {
        if (event.type === SU_EVENTS.DECK_REVEAL_RETURNED) {
            return [`returned-reveal:${(event as Extract<SmashUpEvent, { type: typeof SU_EVENTS.DECK_REVEAL_RETURNED }>).payload.id}`];
        }
        if (event.type === SU_EVENTS.TRIGGER_CONSUMED) {
            return [`consumed-trigger:${(event as Extract<SmashUpEvent, { type: typeof SU_EVENTS.TRIGGER_CONSUMED }>).payload.triggerId}`];
        }
        if (event.type === SU_EVENTS.ACTION_HAND_DESTROY_FACT_CONSUMED) {
            return [`hand-destroy-fact:${(event as Extract<SmashUpEvent, { type: typeof SU_EVENTS.ACTION_HAND_DESTROY_FACT_CONSUMED }>).payload.factId}`];
        }
        if (event.type === SU_EVENTS.ACTION_BODY_CONTINUATION_RELEASED) {
            return [`action-body-continuation:${(event as Extract<SmashUpEvent, { type: typeof SU_EVENTS.ACTION_BODY_CONTINUATION_RELEASED }>).payload.continuationId}`];
        }
        if (event.type === SU_EVENTS.ACTION_RESOLUTION_READY || event.type === SU_EVENTS.ACTION_RESOLUTION_FINALIZED) {
            return [`${event.type}:${(event as Extract<SmashUpEvent, { type: typeof SU_EVENTS.ACTION_RESOLUTION_READY | typeof SU_EVENTS.ACTION_RESOLUTION_FINALIZED }>).payload.instanceId}`];
        }
        if (event.type === SU_EVENTS.DESTROY_BATCH_BODY_STARTED || event.type === SU_EVENTS.DESTROY_BATCH_BODY_FINISHED) {
            const { id, minionUid } = (event as Extract<SmashUpEvent, { type: typeof SU_EVENTS.DESTROY_BATCH_BODY_STARTED | typeof SU_EVENTS.DESTROY_BATCH_BODY_FINISHED }>).payload;
            return [`${event.type}:${id}:${minionUid}`];
        }
        if (event.type === SU_EVENTS.DESTROY_BATCH_COMMITTED || event.type === SU_EVENTS.DESTROY_BATCH_REACTIONS_READY || event.type === SU_EVENTS.DESTROY_BATCH_CLOSED) {
            const { id } = (event as Extract<SmashUpEvent, { type: typeof SU_EVENTS.DESTROY_BATCH_COMMITTED | typeof SU_EVENTS.DESTROY_BATCH_REACTIONS_READY | typeof SU_EVENTS.DESTROY_BATCH_CLOSED }>).payload;
            return [`${event.type}:${id}`];
        }
        if (event.type !== SU_EVENTS.BASE_SCORED) return [];
        const index = (event as BaseScoredEvent).payload.baseIndex;
        return Number.isInteger(index) && index >= 0 && index < initialState.core.bases.length
            ? [`scored-base-slot:${index}`]
            : [];
    }),
    gameId: 'smashup',
    setup,
    normalizeRuntimeState: normalizeLegacySmashUpMatchState,
    validate,
    execute,
    reduce,
    reduceMatchState: reduceSmashUpMatchState,
    afterEventsIdle: (state, command, random) => {
        const continuation = nextActionBodyContinuation(state);
        if (continuation) return [{ type: SU_EVENTS.ACTION_BODY_CONTINUATION_RELEASED,
            payload: { instanceId: continuation.instanceId, continuationId: continuation.continuationId, continuation: continuation.continuation }, timestamp: command.timestamp ?? 0 }];
        const staleReplacement = nextStaleDestroyBatchReplacementEvents(state, command.timestamp ?? 0);
        if (staleReplacement.length) return staleReplacement;
        const handWindow = nextActionHandDestroyFacts(state);
        if (handWindow) {
            const { facts, instanceId } = handWindow;
            return facts.flatMap(fact => {
                const payload = fact.event.payload;
                const queued = collectTriggers(state.core, fact.timing, {
                    state: state.core, matchState: state, playerId: payload.controllerId ?? payload.ownerId,
                    baseIndex: payload.fromBaseIndex, triggerMinionUid: payload.minionUid,
                    triggerMinionDefId: payload.minionDefId, triggerMinion: fact.minion, triggerMinionPower: fact.power,
                    controllerId: payload.controllerId ?? payload.ownerId, destroyerId: payload.destroyerId,
                    reason: payload.reason, destroyBatch: payload.destroyBatch, frameId: `${instanceId}:hand-trigger-window`,
                    sourceEventId: fact.id, random, now: fact.event.timestamp,
                }, { handSource: 'only' });
                const consumed: SmashUpEvent = { type: SU_EVENTS.ACTION_HAND_DESTROY_FACT_CONSUMED,
                    payload: { instanceId, factId: fact.id }, timestamp: command.timestamp ?? 0 };
                return queued ? [consumed, markActionTriggerQueue(queued, fact.origin)] : [consumed];
            });
        }
        const event = nextDestroyBatchCompletionEvent(state, command.timestamp ?? 0)
            ?? nextActionResolutionCompletionEvent(state, command.timestamp ?? 0, random);
        return event ? [event] : [];
    },
    afterEventReduced: (state, event, random, previousState) => {
        const existingEvents = ((): SmashUpEvent[] => {
        if (event.type === SU_EVENTS.ONGOING_ATTACHED && event.payload.targetType === 'base') {
            const origin = readActionEffectOrigin(event);
            const frame = origin && state.sys.resolution?.frames.find(item => item.id === origin.instanceId);
            const played = frame?.metadata?.actionPlayedFact as ActionPlayedEvent | undefined;
            if (origin && played && origin.cardUid === event.payload.cardUid
                && played.payload.targetType === 'base' && played.payload.targetBaseIndex === event.payload.targetBaseIndex) {
                const sourceEventId = `action-played:${played.payload.cardUid}:${played.timestamp}`;
                const frameId = `action-played-frame:${played.payload.cardUid}:${played.timestamp}`;
                const common = {
                    core: state.core, timing: 'onActionPlayed' as const, ownerPlayerId: played.payload.playerId,
                    baseIndex: event.payload.targetBaseIndex, actionDestinationOverride: played.payload.destinationOverride,
                    actionTargetBaseIndex: played.payload.targetBaseIndex, actionTargetType: played.payload.targetType,
                    actionTargetMinionUid: played.payload.targetMinionUid, triggerCardUid: played.payload.cardUid,
                    triggerCardDefId: played.payload.defId, triggerCardOwnerId: played.payload.ownerId ?? played.payload.playerId,
                    frameId, sourceEventId, now: played.timestamp,
                };
                const candidates = [collectBaseAbilityTriggers({ ...common, actionPlayScope: 'targetBase' }),
                    collectExtendedBaseAbilityTriggers({ ...common, reason: 'action-played' }),
                    collectTriggers(state.core, 'onActionPlayed', {
                        state: state.core, matchState: state, playerId: played.payload.playerId,
                        baseIndex: played.payload.targetBaseIndex, actionTargetBaseIndex: played.payload.targetBaseIndex,
                        actionTargetType: played.payload.targetType, actionTargetMinionUid: played.payload.targetMinionUid,
                        actionPlayOrdinal: played.payload.actionPlayOrdinal, triggerCardUid: played.payload.cardUid,
                        triggerCardDefId: played.payload.defId, triggerCardOwnerId: played.payload.ownerId ?? played.payload.playerId,
                        frameId, sourceEventId, random, now: played.timestamp,
                    })];
                const seen = new Set((state.core.triggerQueue ?? []).map(trigger => trigger.id));
                return candidates.flatMap(candidate => {
                    if (!candidate) return [];
                    const triggers = candidate.payload.triggers.filter(trigger => !seen.has(trigger.id));
                    triggers.forEach(trigger => seen.add(trigger.id));
                    return triggers.length ? [markActionTriggerQueue({ ...candidate, payload: { ...candidate.payload, triggers } }, origin)] : [];
                });
            }
        }
        if (event.type === SU_EVENTS.ACTION_BODY_CONTINUATION_RELEASED) return [createAbilityRuntimeContinuation(
            { continuation: event.payload.continuation as SmashUpEvent }, emitActionBodyContinuationProgram,
        ).createEvent(event.timestamp)];
        if (event.type === SU_EVENTS.DESTROY_BATCH_BODY_STARTED) {
            return [createDestroyBatchBodyEvent(state, event.payload.id, event.payload.minionUid, random, event.timestamp)];
        }
        if (event.type === SU_EVENTS.MINION_DESTROYED && event.payload.destroyBatch
            && state.sys.resolution?.frames.some(frame => frame.id === event.payload.destroyBatch!.id && frame.kind === 'smashup-destroy-batch')) {
            return [{ type: SU_EVENTS.DESTROY_BATCH_MEMBER_RESOLVED, payload: {
                id: event.payload.destroyBatch.id, minionUid: event.payload.minionUid, outcome: 'destroy',
            }, timestamp: event.timestamp }];
        }
        if (event.type === SU_EVENTS.ACTION_PLAYED) {
            const ordinal = event.payload.actionPlayOrdinal ?? state.core.players[event.payload.playerId]?.actionCardsPlayedThisTurn;
            if (ordinal === undefined) return [];
            const instanceId = `${event.payload.cardUid}:${event.payload.playerId}:${event.timestamp}:${ordinal}`;
            const opened = captureActionCounterWindowOpened(state, instanceId, event.timestamp);
            return opened ? [opened] : [];
        }
        if (event.type !== SU_EVENTS.CARDS_DRAWN || !event.payload.redirectedDiscardCards?.length) return [];
        const discardedCards = event.payload.redirectedDiscardCards;
        const sourceEventId = `draw-redirect-discard:${event.payload.playerId}:${event.timestamp}:${discardedCards.map(card => card.uid).join(',')}`;
        const queued = collectTriggers(state.core, 'onCardsDiscarded', {
            state: state.core, matchState: state, playerId: event.payload.playerId,
            discardedCards, discardedFromZone: 'deck', frameId: `${sourceEventId}:frame`,
            sourceEventId, random, now: event.timestamp,
        });
        return queued ? [markActionTriggerQueue(queued, readActionResolutionOrigin(event))] : [];
        })();
        const origin = readActionResolutionOrigin(event);
        const facts = collectDerivedBoardFacts(previousState, state, event, random);
        return [...existingEvents, ...facts.map(fact => fact.type === SU_EVENTS.TRIGGER_QUEUED ? markActionTriggerQueue(fact, origin) : fact)];
    },
    interceptEvent: domainInterceptEvent,
    discoverTimingOpportunities: discoverSmashUpTimingOpportunities,
    postProcessSystemEvents,
    playerView,
    isGameOver,
};

export type { SmashUpCommand, SmashUpCore, SmashUpEvent } from './types';
export { SU_COMMANDS, SU_EVENTS } from './types';
export {
    DEFAULT_SMASHUP_TEAM_MODE,
    SMASHUP_TEAM_IDS,
    SMASHUP_TEAM_MODE_OPTIONS,
    getSmashUpSeatOrder,
    getSmashUpTeamIdForPlayer,
    getSmashUpTeamMembers,
    getSmashUpTeamScores,
    getSmashUpVictoryTarget,
    getSmashUpRawTeamVpTotals,
    isSmashUpTwoVsTwoMode,
    readSmashUpTeamMode,
} from './teamMode';
export { registerAbility, resolveAbility, resolveOnPlay, resolveTalent, resolveSpecial, resolveOngoingActivation, resolveOnDestroy, clearRegistry } from './abilityRegistry';
export type { AbilityContext, AbilityResult, AbilityExecutor } from './abilityRegistry';
export {
    registerBaseAbility,
    triggerBaseAbility,
    triggerAllBaseAbilities,
    hasBaseAbility,
    clearBaseAbilityRegistry,
    registerBaseAbilities,
    triggerExtendedBaseAbility,
} from './baseAbilities';
export type { BaseTriggerTiming, BaseAbilityContext, BaseAbilityResult, BaseAbilityExecutor } from './baseAbilities';
export {
    registerPowerModifier,
    clearPowerModifierRegistry,
    getOngoingPowerModifier,
    getEffectivePower,
    getPlayerEffectivePowerOnBase,
    getTotalEffectivePowerOnBase,
} from './ongoingModifiers';
export type { PowerModifierFn, PowerModifierContext } from './ongoingModifiers';

// Export postProcessSystemEvents for tests
export { postProcessSystemEvents };
