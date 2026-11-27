import { isRulesStandardAction } from '../domain/standardAction';
import type { MatchState, PlayerId } from '../../../engine/types';
import { createSimpleChoice, queueInteraction } from '../../../engine/systems/InteractionSystem';
import { getBaseDef, getCardDef, getMinionLikePower } from '../data/cards';
import { buildActionPlayedEvent } from '../domain/actionPlayEvent';
import { createPendingActionResolution, maybeQueueActionCounterWindow } from '../domain/actionCounter';
import { registerInteractionHandler } from '../domain/abilityInteractionHandlers';
import { registerAbility, registerSimpleAbility, requireAbility } from '../domain/abilityRegistry';
import type { AbilityContext, AbilityResult } from '../domain/abilityRegistry';
import {
    addPowerCounter,
    addTempPower,
    buildAbilityFeedback,
    buildMinionTargetOptions,
    buildStandardDrawEvents,
    buildValidatedCardToDeckBottomEvents,
    buildValidatedDestroyEvents,
    buildValidatedMoveEvents,
    createSkipOption,
    findMinionOnBases,
    getMinionPower,
    grantContextualExtraAction,
    grantContextualExtraMinion,
    inspectDeck,
    recoverCardsFromDiscard,
    revealDeckTop,
} from '../domain/abilityHelpers';
import {
    createAbilityRuntimeSimpleChoice,
    createEffectProgram,
    createPromptProgram,
    executeAbilityProgram,
} from '../domain/abilityRuntime';
import { registerBaseAbility, registerExtended as registerExtendedBase, type BaseAbilityContext } from '../domain/baseAbilities';
import { appendResolvedActionAbility, getExternalActionEffectiveHandSize, type ExternalActionAbilityContinuationContext } from '../domain/externalActionPlay';
import { registerTrigger, type TriggerContext } from '../domain/ongoingEffects';
import { registerOngoingPowerModifier, registerPowerModifier, type PowerModifierContext } from '../domain/ongoingModifiers';
import { collectLegalActionPlayTargets, validateActionPlaySemantics } from '../domain/playLegality';
import type {
    ActionCardDef,
    CardInstance,
    CardToDeckTopEvent,
    CardsDiscardedEvent,
    DeckReorderedEvent,
    MinionOnBase,
    MinionPlayedEvent,
    SmashUpCore,
    SmashUpEvent,
} from '../domain/types';
import { SU_EVENTS } from '../domain/types';
import { resolveItsAstoundingAction } from './yuanhou';

type MinionChoice = { minionUid?: string; defId?: string; baseIndex?: number; skip?: boolean };
type ActionChoice = { cardUid?: string; defId?: string; ownerId?: PlayerId; targetBaseIndex?: number; targetMinionUid?: string; skip?: boolean };
type CardChoice = { cardUid?: string; defId?: string; skip?: boolean };
type ModeChoice = { mode?: 'draw' | 'action'; skip?: boolean };

type RuntimeResult = { events: SmashUpEvent[]; matchState?: MatchState<SmashUpCore> };
type PromptContext<T extends Record<string, unknown> = Record<string, never>> = {
    matchState: MatchState<SmashUpCore>;
    playerId: PlayerId;
    now: number;
} & T;
type EnsignRedirectChoice = { redirect?: boolean; skip?: boolean };

const ALL_STARS_POD_ABILITY_ALIASES = [
    ['all_stars_seeing_stars_pod', 'onPlay', 'ninja_seeing_stars'],
    ['all_stars_begin_the_summoning_pod', 'onPlay', 'elder_thing_begin_the_summoning_pod'],
    ['all_stars_non_infinite_loop_pod', 'onPlay', 'geeks_non_infinite_loop'],
    ['all_stars_ghostly_arrival_pod', 'onPlay', 'ghost_ghostly_arrival'],
    ['all_stars_favor_of_dionysus_pod', 'onPlay', 'mythic_greeks_favor_of_dionysus'],
    ['all_stars_servitor_of_cthulhu_pod', 'talent', 'cthulhu_servitor'],
    ['all_stars_fan_pod', 'special', 'geeks_fan'],
    ['all_stars_puck_pod', 'onPlay', 'fairies_puck'],
    ['all_stars_lab_assistant_pod', 'onPlay', 'frankenstein_lab_assistant'],
] as const;

function registerAbilityAlias(
    targetDefId: string,
    tag: Parameters<typeof requireAbility>[1],
    sourceDefId: string,
): void {
    registerAbility(targetDefId, tag, requireAbility(sourceDefId, tag, `All-Stars POD reprint ${targetDefId}`));
}

function runtimeToAbilityResult(result: RuntimeResult): AbilityResult {
    return {
        events: result.events,
        ...(result.matchState ? { matchState: result.matchState } : {}),
    };
}

type EnsignRedirectAffectEvent = Extract<SmashUpEvent, {
    type:
        | typeof SU_EVENTS.MINION_DESTROYED
        | typeof SU_EVENTS.MINION_RETURNED
        | typeof SU_EVENTS.MINION_MOVED
        | typeof SU_EVENTS.POWER_COUNTER_ADDED
        | typeof SU_EVENTS.POWER_COUNTER_REMOVED
        | typeof SU_EVENTS.TEMP_POWER_ADDED
        | typeof SU_EVENTS.PERMANENT_POWER_ADDED
        | typeof SU_EVENTS.ONGOING_ATTACHED;
}>;

function withEnsignRedirectSkip(event: EnsignRedirectAffectEvent): EnsignRedirectAffectEvent {
    switch (event.type) {
        case SU_EVENTS.MINION_DESTROYED:
            return { ...event, payload: { ...event.payload, skipEnsignRedirect: true } };
        case SU_EVENTS.MINION_RETURNED:
            return { ...event, payload: { ...event.payload, skipEnsignRedirect: true } };
        case SU_EVENTS.MINION_MOVED:
            return { ...event, payload: { ...event.payload, skipEnsignRedirect: true } };
        case SU_EVENTS.POWER_COUNTER_ADDED:
            return { ...event, payload: { ...event.payload, skipEnsignRedirect: true } };
        case SU_EVENTS.POWER_COUNTER_REMOVED:
            return { ...event, payload: { ...event.payload, skipEnsignRedirect: true } };
        case SU_EVENTS.TEMP_POWER_ADDED:
            return { ...event, payload: { ...event.payload, skipEnsignRedirect: true } };
        case SU_EVENTS.PERMANENT_POWER_ADDED:
            return { ...event, payload: { ...event.payload, skipEnsignRedirect: true } };
        case SU_EVENTS.ONGOING_ATTACHED:
            return { ...event, payload: { ...event.payload, skipEnsignRedirect: true } };
    }
}

function buildEnsignRedirectedAffectEvent(
    event: EnsignRedirectAffectEvent,
    ensign: MinionOnBase,
    ensignBaseIndex: number,
): SmashUpEvent | undefined {
    switch (event.type) {
        case SU_EVENTS.MINION_DESTROYED:
            return {
                ...event,
                payload: {
                    ...event.payload,
                    skipEnsignRedirect: true,
                    minionUid: ensign.uid,
                    minionDefId: ensign.defId,
                    fromBaseIndex: ensignBaseIndex,
                    ownerId: ensign.owner,
                    controllerId: ensign.controller,
                },
            };
        case SU_EVENTS.MINION_RETURNED:
            return {
                ...event,
                payload: {
                    ...event.payload,
                    skipEnsignRedirect: true,
                    minionUid: ensign.uid,
                    minionDefId: ensign.defId,
                    fromBaseIndex: ensignBaseIndex,
                    toPlayerId: ensign.owner,
                },
            };
        case SU_EVENTS.MINION_MOVED:
            return {
                ...event,
                payload: {
                    ...event.payload,
                    skipEnsignRedirect: true,
                    minionUid: ensign.uid,
                    minionDefId: ensign.defId,
                    fromBaseIndex: ensignBaseIndex,
                },
            };
        case SU_EVENTS.POWER_COUNTER_ADDED:
        case SU_EVENTS.POWER_COUNTER_REMOVED:
        case SU_EVENTS.TEMP_POWER_ADDED:
        case SU_EVENTS.PERMANENT_POWER_ADDED:
            return {
                ...event,
                payload: {
                    ...event.payload,
                    skipEnsignRedirect: true,
                    minionUid: ensign.uid,
                    baseIndex: ensignBaseIndex,
                },
            };
        case SU_EVENTS.ONGOING_ATTACHED:
            if (event.payload.targetType !== 'minion') return undefined;
            return {
                ...event,
                payload: {
                    ...event.payload,
                    skipEnsignRedirect: true,
                    targetBaseIndex: ensignBaseIndex,
                    targetMinionUid: ensign.uid,
                },
            };
        default:
            return undefined;
    }
}

const ensignRedirectPrompt = createPromptProgram<PromptContext<{
        ensignUid: string;
        originalEvent: EnsignRedirectAffectEvent;
    }>>({
    sourceId: 'all_stars_ensign_redirect',
    interactionSourceIds: ['all_stars_ensign'],
    buildInteraction: context => createAbilityRuntimeSimpleChoice(
        `all_stars_ensign_${context.ensignUid}_${context.now}`,
        context.playerId,
        '少尉：是否改为影响少尉？',
        [
            createSkipOption(),
            {
                id: 'redirect',
                label: '改为影响少尉',
                labelKey: 'ui.all_stars_ensign_redirect_option',
                value: { redirect: true } satisfies EnsignRedirectChoice,
                displayMode: 'button' as const,
            },
        ],
        {
            sourceId: 'all_stars_ensign',
            titleKey: 'ui.all_stars_ensign_redirect_title',
            targetType: 'generic',
            responseValidationMode: 'live',
        },
    ),
    onResolve: ({ context, state, value }) => {
        const choice = value as EnsignRedirectChoice | undefined;
        if (!choice?.redirect || choice.skip) {
            return { events: [withEnsignRedirectSkip(context.originalEvent)] };
        }
        const live = state.core.bases
            .flatMap((base, baseIndex) => base.minions.map(minion => ({ minion, baseIndex })))
            .find(candidate => candidate.minion.uid === context.ensignUid);
        if (!live) return { events: [] };
        const redirected = buildEnsignRedirectedAffectEvent(context.originalEvent, live.minion, live.baseIndex);
        return { events: redirected ? [redirected] : [] };
    },
});

function isActionAffectSource(ctx: TriggerContext): boolean {
    const payload = ((ctx.affectEvent as { payload?: Record<string, unknown> } | undefined)?.payload ?? {}) as Record<string, unknown>;
    if (payload.sourceKind === 'action') return true;
    const sourceDefId = (ctx.sourceDefId as string | undefined) ?? (payload.sourceDefId as string | undefined);
    return !!sourceDefId && getCardDef(sourceDefId)?.type === 'action';
}

function canBuildEnsignRedirect(event: SmashUpEvent | undefined): event is EnsignRedirectAffectEvent {
    if (!event) return false;
    return event.type === SU_EVENTS.MINION_DESTROYED
        || event.type === SU_EVENTS.MINION_RETURNED
        || event.type === SU_EVENTS.MINION_MOVED
        || event.type === SU_EVENTS.POWER_COUNTER_ADDED
        || event.type === SU_EVENTS.POWER_COUNTER_REMOVED
        || event.type === SU_EVENTS.TEMP_POWER_ADDED
        || event.type === SU_EVENTS.PERMANENT_POWER_ADDED
        || event.type === SU_EVENTS.ONGOING_ATTACHED;
}

function ensignRedirectReplacement(ctx: TriggerContext): AbilityResult {
    if (!ctx.matchState || !ctx.sourceCardUid || !ctx.sourceControllerId) return { events: [] };
    if (!canBuildEnsignRedirect(ctx.affectEvent)) return { events: [] };
    return runtimeToAbilityResult(executeAbilityProgram(ensignRedirectPrompt, {
        matchState: ctx.matchState,
        playerId: ctx.sourceControllerId,
        now: ctx.now,
        ensignUid: ctx.sourceCardUid,
        originalEvent: ctx.affectEvent!,
    }));
}

function allMinionCandidates(core: SmashUpCore, predicate: (minion: MinionOnBase, baseIndex: number) => boolean) {
    return core.bases.flatMap((base, baseIndex) =>
        base.minions
            .filter(minion => predicate(minion, baseIndex))
            .map(minion => ({
                uid: minion.uid,
                defId: minion.defId,
                baseIndex,
                label: getCardDef(minion.defId)?.name ?? minion.defId,
            })),
    );
}

function cardToDeckTop(card: CardInstance, ownerId: PlayerId, reason: string, now: number, sourcePlayerId?: PlayerId): CardToDeckTopEvent {
    return {
        type: SU_EVENTS.CARD_TO_DECK_TOP,
        payload: {
            cardUid: card.uid,
            defId: card.defId,
            ownerId,
            reason,
            sourcePlayerId,
            sourceDefId: reason,
            sourceControllerId: sourcePlayerId,
        },
        timestamp: now,
    };
}

function actionSelfToDeckTop(ctx: AbilityContext, reason: string): CardToDeckTopEvent {
    return {
        type: SU_EVENTS.CARD_TO_DECK_TOP,
        payload: {
            cardUid: ctx.cardUid,
            defId: ctx.defId,
            ownerId: ctx.playerId,
            reason,
            sourcePlayerId: ctx.playerId,
            sourceDefId: reason,
            sourceControllerId: ctx.playerId,
        },
        timestamp: ctx.now,
    };
}

function playDeckMinionEvents(
    core: SmashUpCore,
    playerId: PlayerId,
    card: CardInstance,
    baseIndex: number,
    reason: string,
    now: number,
): SmashUpEvent[] {
    const player = core.players[playerId];
    const base = core.bases[baseIndex];
    if (!player || !base) return [];
    const rest = player.deck.filter(candidate => candidate.uid !== card.uid).map(candidate => candidate.uid);
    return [
        {
            type: SU_EVENTS.DECK_REORDERED,
            payload: { playerId, deckUids: [card.uid, ...rest] },
            timestamp: now,
        } as DeckReorderedEvent,
        {
            type: SU_EVENTS.MINION_PLAYED,
            payload: {
                playerId,
                cardUid: card.uid,
                defId: card.defId,
                ownerId: card.owner,
                baseIndex,
                baseDefId: base.defId,
                power: getMinionLikePower(card.defId) ?? 0,
                fromDeck: true,
                consumesNormalLimit: false,
                discardPlaySourceId: reason,
            },
            timestamp: now,
        } as MinionPlayedEvent,
    ];
}

function buildStandardHandActionOptions(
    core: SmashUpCore,
    playerId: PlayerId,
    cards: CardInstance[],
    effectiveHandSize: number,
    excludedCardUid?: string,
): Array<{ id: string; label: string; value: ActionChoice; displayMode: 'card' }> {
    return cards.flatMap((card) => {
        if (card.uid === excludedCardUid) return [];
        const def = getCardDef(card.defId) as ActionCardDef | undefined;
        if (!isRulesStandardAction(def)) return [];

        const actionName = def.name ?? card.defId;
        const targets = collectLegalActionPlayTargets(core, playerId, {
            defId: card.defId,
            effectiveHandSize,
        });
        const baseValue = {
            cardUid: card.uid,
            defId: card.defId,
            ownerId: card.owner,
        };

        if (targets.mode === 'none') {
            if (targets.firstError) return [];
            return [{
                id: card.uid,
                label: actionName,
                value: baseValue satisfies ActionChoice,
                displayMode: 'card' as const,
            }];
        }

        if (targets.mode === 'base') {
            return targets.baseIndices.map(baseIndex => ({
                id: `${card.uid}_base_${baseIndex}`,
                label: `${actionName} → ${getBaseDef(core.bases[baseIndex]?.defId)?.name ?? `基地 ${baseIndex + 1}`}`,
                value: { ...baseValue, targetBaseIndex: baseIndex } satisfies ActionChoice,
                displayMode: 'card' as const,
            }));
        }

        const legalMinionUids = new Set(targets.minionUids);
        return core.bases.flatMap((base, baseIndex) => {
            const baseName = getBaseDef(base.defId)?.name ?? `基地 ${baseIndex + 1}`;
            return base.minions
                .filter(minion => legalMinionUids.has(minion.uid))
                .map(minion => ({
                    id: `${card.uid}_minion_${minion.uid}`,
                    label: `${actionName} → ${getCardDef(minion.defId)?.name ?? minion.defId} @ ${baseName}`,
                    value: {
                        ...baseValue,
                        targetBaseIndex: baseIndex,
                        targetMinionUid: minion.uid,
                    } satisfies ActionChoice,
                    displayMode: 'card' as const,
                }));
        });
    });
}

const allStarsReturnAfterActionProgram = createEffectProgram<ExternalActionAbilityContinuationContext, SmashUpCore, SmashUpEvent>(context => ({
    events: [{ type: SU_EVENTS.ACTION_RETURN_TO_HAND_OPTION_ARMED, payload: {
        playerId: context.playerId, cardUid: context.cardUid, defId: context.defId,
        ownerId: typeof context.afterActionContext?.ownerId === 'string' ? context.afterActionContext.ownerId : context.playerId,
        reason: 'all_stars_non_infinite_loop',
    }, timestamp: context.timestamp }],
}), { stableId: 'smashup:all-stars-return-after-action:v1' });

function executeNonInfiniteLoopAction(
    state: MatchState<SmashUpCore>,
    playerId: PlayerId,
    card: CardInstance,
    timestamp: number,
    random: AbilityContext['random'],
    targetBaseIndex?: number,
    targetMinionUid?: string,
): { state: MatchState<SmashUpCore>; events: SmashUpEvent[] } {
    const def = getCardDef(card.defId) as ActionCardDef | undefined;
    if (!isRulesStandardAction(def)) {
        return { state, events: [] };
    }

    const effectiveHandSize = getExternalActionEffectiveHandSize(state, playerId, true);
    const validation = validateActionPlaySemantics(state.core, playerId, {
        defId: card.defId,
        targetBaseIndex,
        targetMinionUid,
        effectiveHandSize,
    });
    if (!validation.valid) {
        return { state, events: [] };
    }

    const actionPlayOrdinal = (state.core.players[playerId].actionCardsPlayedThisTurn ?? 0) + 1;
    const returnEvent: SmashUpEvent = { type: SU_EVENTS.ACTION_RETURN_TO_HAND_OPTION_ARMED, payload: {
        playerId, cardUid: card.uid, defId: card.defId, ownerId: card.owner, reason: 'all_stars_non_infinite_loop',
    }, timestamp };
    const events: SmashUpEvent[] = [
        grantContextualExtraAction({ playerId, now: timestamp, matchState: state }, 'all_stars_non_infinite_loop'),
        buildActionPlayedEvent({
            playerId,
            cardUid: card.uid,
            defId: card.defId,
            ownerId: card.owner,
            actionPlayOrdinal,
            isExtraAction: true,
            targetBaseIndex,
            targetMinionUid,
            timestamp,
        }) as SmashUpEvent,
    ];
    const pending = createPendingActionResolution({ playerId, cardUid: card.uid, defId: card.defId, ownerId: card.owner,
        actionPlayOrdinal, targetBaseIndex, targetMinionUid, now: timestamp });
    const counterState = maybeQueueActionCounterWindow(state, pending, timestamp);
    if (counterState) return { state: counterState, events: [...events, {
        type: SU_EVENTS.ACTION_BODY_CONTINUATION_REGISTERED,
        payload: { instanceId: `${pending.actionInstanceId}:${pending.actionPlayOrdinal}`,
            continuation: returnEvent, cancelOnCounter: true }, timestamp,
    }] };
    const appended = appendResolvedActionAbility({
        state,
        events,
        playerId,
        cardUid: card.uid,
        defId: card.defId,
        random,
        timestamp,
        baseIndex: targetBaseIndex ?? 0,
        targetBaseIndex,
        targetMinionUid,
        afterActionContext: { ownerId: card.owner },
        afterActionProgram: allStarsReturnAfterActionProgram,
    });
    return appended;
}

function squareDeal(ctx: AbilityContext): AbilityResult {
    const hand = ctx.state.players[ctx.playerId]?.hand.length ?? 0;
    const otherCounts = Object.entries(ctx.state.players)
        .filter(([playerId]) => playerId !== ctx.playerId)
        .map(([, player]) => player.hand.length);
    if (otherCounts.length === 0) return { events: [] };
    const minimumOtherHand = Math.min(...otherCounts);
    const drawCount = Math.max(0, minimumOtherHand - hand + 1);
    return { events: buildStandardDrawEvents(ctx.state, ctx.playerId, drawCount, ctx.random, ctx.now) };
}

function favorOfDionysus(ctx: AbilityContext): AbilityResult {
    const candidates = allMinionCandidates(ctx.state, minion => minion.controller === ctx.playerId);
    const events: SmashUpEvent[] = [grantContextualExtraAction(ctx, 'all_stars_favor_of_dionysus'), actionSelfToDeckTop(ctx, 'all_stars_favor_of_dionysus')];
    if (candidates.length === 0) return { events };
    const interaction = createSimpleChoice(
        `all_stars_favor_of_dionysus_${ctx.now}`,
        ctx.playerId,
        '狄俄尼索斯的青睐：选择你的一个随从 +1',
        [
            createSkipOption(),
            ...buildMinionTargetOptions(candidates, {
                state: ctx.state,
                sourcePlayerId: ctx.playerId,
                sourceDefId: 'all_stars_favor_of_dionysus',
                sourceKind: 'action',
                effectType: 'power_change',
            }),
        ],
        { sourceId: 'all_stars_favor_of_dionysus', titleKey: 'ui.all_stars_favor_of_dionysus_title', targetType: 'minion', responseValidationMode: 'live' },
    );
    return { events, matchState: queueInteraction(ctx.matchState, interaction) };
}

function gelfTalent(ctx: AbilityContext): AbilityResult {
    const live = findMinionOnBases(ctx.state, ctx.cardUid);
    const player = ctx.state.players[ctx.playerId];
    if (!live || live.minion.controller !== ctx.playerId || !player) return { events: [] };
    const candidates = player.deck.filter(card => {
        if (card.defId === 'all_stars_gelf') return false;
        const power = getMinionLikePower(card.defId);
        return power !== undefined && power <= 4;
    });
    if (candidates.length === 0) return { events: [] };
    const interaction = createSimpleChoice(
        `all_stars_gelf_${ctx.now}`,
        ctx.playerId,
        '基因工程生命体：选择牌库中力量 4 或以下的非 G.E.L.F. 随从',
        [
            createSkipOption(),
            ...candidates.map(card => ({
                id: card.uid,
                label: getCardDef(card.defId)?.name ?? card.defId,
                value: { cardUid: card.uid, defId: card.defId } satisfies CardChoice,
                displayMode: 'card' as const,
            })),
        ],
        { sourceId: 'all_stars_gelf', titleKey: 'ui.all_stars_gelf_title', targetType: 'deck', responseValidationMode: 'live' },
    );
    (interaction.data as { continuationContext?: unknown }).continuationContext = {
        minionUid: live.minion.uid,
        defId: live.minion.defId,
        ownerId: live.minion.owner,
        baseIndex: live.baseIndex,
    };
    return {
        events: [],
        matchState: queueInteraction(ctx.matchState, interaction),
    };
}

function grannyTalent(ctx: AbilityContext): AbilityResult {
    const top = ctx.state.players[ctx.playerId]?.deck[0];
    if (!top) return { events: [] };
    const interaction = createSimpleChoice(
        `all_stars_granny_${ctx.now}`,
        ctx.playerId,
        '老奶奶：将牌库顶牌留在牌库顶或置底',
        [
            { id: 'top', label: '留在牌库顶', labelKey: 'ui.all_stars_granny_top_option', value: { mode: 'top' }, displayMode: 'button' as const },
            { id: 'bottom', label: '置于牌库底', labelKey: 'ui.all_stars_granny_bottom_option', value: { mode: 'bottom' }, displayMode: 'button' as const },
        ],
        { sourceId: 'all_stars_granny', titleKey: 'ui.all_stars_granny_title', targetType: 'button', displayCard: { defId: top.defId, cardUid: top.uid } },
    );
    (interaction.data as { continuationContext?: unknown }).continuationContext = { cardUid: top.uid };
    return {
        events: [
            inspectDeck(ctx.playerId, ctx.playerId, 1, 'all_stars_granny', ctx.now),
            revealDeckTop(ctx.playerId, ctx.playerId, [{ uid: top.uid, defId: top.defId }], 1, 'all_stars_granny', ctx.now, ctx.playerId),
        ],
        matchState: queueInteraction(ctx.matchState, interaction),
    };
}

function seeingStars(ctx: AbilityContext): AbilityResult {
    const candidates = allMinionCandidates(ctx.state, (minion, baseIndex) => getMinionPower(ctx.state, minion, baseIndex) <= 3);
    if (candidates.length === 0) return { events: [] };
    const interaction = createSimpleChoice(
        `all_stars_seeing_stars_${ctx.now}`,
        ctx.playerId,
        '看星星：选择力量 3 或以下的随从',
        buildMinionTargetOptions(candidates, {
            state: ctx.state,
            sourcePlayerId: ctx.playerId,
            sourceDefId: 'all_stars_seeing_stars',
            sourceKind: 'action',
            effectType: 'destroy',
        }),
        { sourceId: 'all_stars_seeing_stars', titleKey: 'ui.all_stars_seeing_stars_title', targetType: 'minion', responseValidationMode: 'live' },
    );
    return { events: [], matchState: queueInteraction(ctx.matchState, interaction) };
}

function buildDiscardCardOptions(cards: CardInstance[]) {
    return cards.map(card => ({
        id: card.uid,
        label: getCardDef(card.defId)?.name ?? card.defId,
        value: { cardUid: card.uid, defId: card.defId } satisfies CardChoice,
        displayMode: 'card' as const,
        displayCard: { defId: card.defId, cardUid: card.uid },
        _source: 'discard' as const,
    }));
}

function beginTheSummoning(ctx: AbilityContext): AbilityResult {
    const minions = ctx.state.players[ctx.playerId]?.discard.filter(card => getMinionLikePower(card.defId) !== undefined) ?? [];
    const extraAction = grantContextualExtraAction(ctx, 'all_stars_begin_the_summoning');
    if (ctx.matchState && minions.length > 0) {
        const interaction = createSimpleChoice(
            `all_stars_begin_the_summoning_${ctx.now}`,
            ctx.playerId,
            '开始召唤：选择弃牌堆中的一个随从置于牌库顶',
            buildDiscardCardOptions(minions),
            {
                sourceId: 'all_stars_begin_the_summoning',
                titleKey: 'ui.all_stars_begin_the_summoning_title',
                targetType: 'discard',
                autoResolveIfSingle: false,
                responseValidationMode: 'live',
            },
        );
        return { events: [extraAction], matchState: queueInteraction(ctx.matchState, interaction) };
    }
    if (!ctx.matchState) {
        return { events: [extraAction] };
    }
    return {
        events: [extraAction],
    };
}

function ghostlyArrival(ctx: AbilityContext): AbilityResult {
    return {
        events: [
            grantContextualExtraMinion(ctx, 'all_stars_ghostly_arrival'),
            grantContextualExtraAction(ctx, 'all_stars_ghostly_arrival'),
        ],
    };
}

function friendshipPower(ctx: AbilityContext): AbilityResult {
    const candidates = allMinionCandidates(ctx.state, minion => minion.controller === ctx.playerId);
    if (candidates.length === 0) return { events: [] };
    const interaction = createSimpleChoice(
        `all_stars_friendship_power_${ctx.now}`,
        ctx.playerId,
        '友情的力量：选择要移动的随从',
        [
            createSkipOption(),
            ...buildMinionTargetOptions(candidates, {
                state: ctx.state,
                sourcePlayerId: ctx.playerId,
                sourceDefId: 'all_stars_friendship_power',
                sourceKind: 'action',
                semanticRole: 'reference',
                effectType: 'move',
            }),
        ],
        { sourceId: 'all_stars_friendship_power', titleKey: 'ui.all_stars_friendship_power_title', targetType: 'minion', responseValidationMode: 'live' },
    );
    (interaction.data as { continuationContext?: unknown }).continuationContext = { actionCardUid: ctx.cardUid };
    return { events: [], matchState: queueInteraction(ctx.matchState, interaction) };
}

function nonInfiniteLoop(ctx: AbilityContext): AbilityResult {
    const player = ctx.state.players[ctx.playerId];
    if (!player) return { events: [] };
    const actionOptions = buildStandardHandActionOptions(
        ctx.state,
        ctx.playerId,
        player.hand,
        getExternalActionEffectiveHandSize(ctx.matchState, ctx.playerId, true),
        ctx.cardUid,
    );
    if (actionOptions.length === 0) return { events: [] };
    const interaction = createSimpleChoice(
        `all_stars_non_infinite_loop_${ctx.now}`,
        ctx.playerId,
        '非无穷循环：选择手牌中的一个行动',
        [createSkipOption(), ...actionOptions],
        { sourceId: 'all_stars_non_infinite_loop', titleKey: 'ui.all_stars_non_infinite_loop_title', targetType: 'hand', responseValidationMode: 'live' },
    );
    return { events: [], matchState: queueInteraction(ctx.matchState, interaction) };
}

function itsAstounding(ctx: AbilityContext): AbilityResult {
    const baseAbility = requireAbility('time_travelers_its_astounding', 'onPlay', 'All-Stars reprint');
    return baseAbility(ctx);
}

function puck(ctx: AbilityContext): AbilityResult {
    const interaction = createSimpleChoice(
        `all_stars_puck_${ctx.now}`,
        ctx.playerId,
        '小精灵：选择效果',
        [
            { id: 'action', label: '额外打出一个行动', labelKey: 'ui.all_stars_puck_action_option', value: { mode: 'action' }, displayMode: 'button' as const },
            { id: 'draw', label: '抽 1 张牌', labelKey: 'ui.all_stars_puck_draw_option', value: { mode: 'draw' }, displayMode: 'button' as const },
        ],
        { sourceId: 'all_stars_puck', titleKey: 'ui.all_stars_puck_title', targetType: 'button' },
    );
    return { events: [], matchState: queueInteraction(ctx.matchState, interaction) };
}

function labAssistant(ctx: AbilityContext): AbilityResult {
    const candidates = allMinionCandidates(ctx.state, minion =>
        minion.controller === ctx.playerId && minion.uid !== ctx.cardUid);
    if (candidates.length === 0) return { events: [] };
    const interaction = createSimpleChoice(
        `all_stars_lab_assistant_${ctx.now}`,
        ctx.playerId,
        '实验室助理：选择你的另一个随从',
        buildMinionTargetOptions(candidates, {
            state: ctx.state,
            sourcePlayerId: ctx.playerId,
            sourceDefId: 'all_stars_lab_assistant',
            sourceKind: 'nonAction',
            effectType: 'power_change',
        }),
        { sourceId: 'all_stars_lab_assistant', titleKey: 'ui.all_stars_lab_assistant_title', targetType: 'minion', responseValidationMode: 'live' },
    );
    return { events: [], matchState: queueInteraction(ctx.matchState, interaction) };
}

function prepareForBattle(ctx: AbilityContext): AbilityResult {
    const top = ctx.state.players[ctx.playerId]?.deck.slice(0, 2) ?? [];
    if (top.length === 0) return { events: [] };
    const revealEvents = [
        inspectDeck(ctx.playerId, ctx.playerId, top.length, 'all_stars_prepare_for_battle', ctx.now),
        revealDeckTop(ctx.playerId, 'all', top.map(card => ({ uid: card.uid, defId: card.defId })), top.length, 'all_stars_prepare_for_battle', ctx.now, ctx.playerId),
    ];
    const interaction = createSimpleChoice(
        `all_stars_prepare_for_battle_${ctx.now}`,
        ctx.playerId,
        '准备战斗：选择加入手牌的牌',
        top.map(card => ({
            id: card.uid,
            label: getCardDef(card.defId)?.name ?? card.defId,
            value: { cardUid: card.uid, defId: card.defId } satisfies CardChoice,
            displayMode: 'card' as const,
        })),
        { sourceId: 'all_stars_prepare_for_battle', titleKey: 'ui.all_stars_prepare_for_battle_title', targetType: 'hand', autoResolveIfSingle: false, responseValidationMode: 'live' },
    );
    (interaction.data as { continuationContext?: unknown }).continuationContext = {
        cardUids: top.map(card => card.uid),
    };
    return {
        events: revealEvents,
        matchState: queueInteraction(ctx.matchState, interaction),
    };
}

function canTriggerSproutTurnStart(ctx: TriggerContext): boolean {
    const sourcePlayerId = ctx.sourceControllerId ?? ctx.sourceOwnerPlayerId;
    if (!ctx.sourceCardUid || ctx.sourceBaseIndex === undefined || !sourcePlayerId) return false;
    return ctx.state.bases[ctx.sourceBaseIndex]?.minions.some(minion =>
        minion.uid === ctx.sourceCardUid
        && minion.controller === sourcePlayerId
        && (minion.defId === 'all_stars_sprout' || minion.defId === 'all_stars_sprout_pod'),
    ) ?? false;
}

function sproutTurnStart(ctx: TriggerContext) {
    const sourcePlayerId = ctx.sourceControllerId ?? ctx.sourceOwnerPlayerId;
    if (!ctx.sourceCardUid || ctx.sourceBaseIndex === undefined || !sourcePlayerId) return [];
    const candidates = (ctx.state.players[sourcePlayerId]?.deck ?? []).filter(card => {
        const power = getMinionLikePower(card.defId);
        return power !== undefined && power <= 3;
    });
    const destroyEvents = [
        ...buildValidatedDestroyEvents(ctx.matchState ?? ctx.state, {
            minionUid: ctx.sourceCardUid,
            minionDefId: ctx.sourceDefId ?? 'all_stars_sprout',
            fromBaseIndex: ctx.sourceBaseIndex,
            destroyerId: sourcePlayerId,
            reason: 'all_stars_sprout',
            now: ctx.now,
            sourcePlayerId,
            sourceDefId: 'all_stars_sprout',
            sourceControllerId: sourcePlayerId,
            sourceBaseIndex: ctx.sourceBaseIndex,
            sourceKind: 'nonAction',
        }),
    ];
    if (candidates.length === 0) return destroyEvents;
    if (!ctx.matchState) {
        return destroyEvents;
    }
    const interaction = createSimpleChoice(
        `all_stars_sprout_search_${ctx.sourceCardUid}_${ctx.now}`,
        sourcePlayerId,
        '萌芽：选择是否从牌库打出力量 3 或以下的随从',
        [
            createSkipOption('跳过搜寻', 'ui.all_stars_sprout_skip_search_option'),
            ...candidates.map(card => ({
                id: card.uid,
                label: getCardDef(card.defId)?.name ?? card.defId,
                value: { cardUid: card.uid, defId: card.defId } satisfies CardChoice,
                displayMode: 'card' as const,
            })),
        ],
        { titleKey: 'ui.all_stars_sprout_search_title', sourceId: 'all_stars_sprout_search', targetType: 'deck', autoResolveIfSingle: false, responseValidationMode: 'live' },
    );
    (interaction.data as { continuationContext?: unknown }).continuationContext = {
        sourceBaseIndex: ctx.sourceBaseIndex,
    };
    return { events: destroyEvents, matchState: queueInteraction(ctx.matchState, interaction) };
}

function fanSpecial(ctx: AbilityContext): AbilityResult {
    return {
        events: [
            {
                type: SU_EVENTS.CARDS_DISCARDED,
                payload: { playerId: ctx.playerId, cardUids: [ctx.cardUid] },
                timestamp: ctx.now,
            } as CardsDiscardedEvent,
            ...buildStandardDrawEvents(ctx.state, ctx.playerId, 1, ctx.random, ctx.now),
        ],
    };
}

function servitorTalent(ctx: AbilityContext): AbilityResult {
    const live = findMinionOnBases(ctx.state, ctx.cardUid);
    if (!live || live.minion.controller !== ctx.playerId) return { events: [] };
    if (!ctx.matchState) return { events: [] };
    const destroyEvents = buildValidatedDestroyEvents(ctx.matchState, {
        minionUid: live.minion.uid,
        minionDefId: live.minion.defId,
        fromBaseIndex: live.baseIndex,
        destroyerId: ctx.playerId,
        reason: 'all_stars_servitor_of_cthulhu',
        now: ctx.now,
        sourcePlayerId: ctx.playerId,
        sourceDefId: 'all_stars_servitor_of_cthulhu',
        sourceControllerId: ctx.playerId,
        sourceBaseIndex: live.baseIndex,
        sourceKind: 'nonAction',
    });
    const actions = ctx.state.players[ctx.playerId]?.discard.filter(card => getCardDef(card.defId)?.type === 'action') ?? [];
    if (ctx.matchState && actions.length > 0) {
        const interaction = createSimpleChoice(
            `all_stars_servitor_of_cthulhu_${ctx.now}`,
            ctx.playerId,
            '克苏鲁仆从：选择弃牌堆中的一张行动置于牌库顶',
            buildDiscardCardOptions(actions),
            {
                sourceId: 'all_stars_servitor_of_cthulhu',
                titleKey: 'ui.all_stars_servitor_of_cthulhu_title',
                targetType: 'discard',
                autoResolveIfSingle: false,
                responseValidationMode: 'live',
            },
        );
        return { events: destroyEvents, matchState: queueInteraction(ctx.matchState, interaction) };
    }
    return { events: destroyEvents };
}

function lockerRoom(ctx: BaseAbilityContext) {
    return { events: buildStandardDrawEvents(ctx.state, ctx.playerId, 1, ctx.random, ctx.now) };
}

function stadium(ctx: BaseAbilityContext) {
    const controller = ctx.controllerId ?? ctx.playerId;
    return { events: buildStandardDrawEvents(ctx.state, controller, 1, ctx.random, ctx.now) };
}


function allStarsPodItsAstounding(ctx: AbilityContext): AbilityResult {
    const baseAbility = requireAbility('time_travelers_its_astounding', 'onPlay', 'All-Stars POD reprint');
    return baseAbility({ ...ctx, defId: 'time_travelers_its_astounding' });
}

function allStarsPodFriendshipPower(ctx: AbilityContext): AbilityResult {
    const baseAbility = requireAbility('mythic_horses_friendship_power', 'onPlay', 'All-Stars POD reprint');
    return baseAbility({ ...ctx, defId: 'mythic_horses_friendship_power' });
}

function allStarsPodSquareDeal(ctx: AbilityContext): AbilityResult {
    const player = ctx.state.players[ctx.playerId];
    if (!player) return { events: [] };

    const otherHandSizes = Object.entries(ctx.state.players)
        .filter(([playerId]) => playerId !== ctx.playerId)
        .map(([, otherPlayer]) => otherPlayer.hand.length);
    let drawCount = 0;
    let simulatedHandSize = player.hand.length;
    let simulatedDeckSize = player.deck.length;
    let simulatedDiscardSize = player.discard.length;
    const hasOtherPlayerWithFewerCards = () => otherHandSizes.some(handSize => handSize < simulatedHandSize);

    while (!hasOtherPlayerWithFewerCards() && (simulatedDeckSize > 0 || simulatedDiscardSize > 0)) {
        drawCount += 1;
        simulatedHandSize += 1;
        if (simulatedDeckSize > 0) {
            simulatedDeckSize -= 1;
        } else {
            simulatedDeckSize = Math.max(0, simulatedDiscardSize - 1);
            simulatedDiscardSize = 0;
        }
    }

    if (drawCount === 0) return { events: [] };
    return { events: buildStandardDrawEvents(ctx.state, ctx.playerId, drawCount, ctx.random, ctx.now) };
}

function allStarsPodPrepareForBattle(ctx: AbilityContext): AbilityResult {
    const player = ctx.state.players[ctx.playerId];
    if (!player) return { events: [] };
    const topCards = player.deck.slice(0, 3);
    if (topCards.length === 0) {
        return { events: [buildAbilityFeedback(ctx.playerId, 'feedback.deck_empty', ctx.now)] };
    }

    const drawCount = Math.min(2, topCards.length);
    const events: SmashUpEvent[] = buildStandardDrawEvents(ctx.state, ctx.playerId, drawCount, ctx.random, ctx.now);
    const returnedCard = topCards[drawCount];
    if (returnedCard) {
        events.push(...buildValidatedCardToDeckBottomEvents(ctx.state, {
            cardUid: returnedCard.uid,
            defId: returnedCard.defId,
            ownerId: returnedCard.owner,
            sourcePlayerId: ctx.playerId,
            reason: 'all_stars_prepare_for_battle_pod',
            now: ctx.now,
            expectedLocation: 'deck',
        }));
    }
    return { events };
}

function allStarsPodGelf(ctx: AbilityContext): AbilityResult {
    const baseAbility = requireAbility('shapeshifters_gelf', 'talent', 'All-Stars POD reprint');
    return baseAbility({ ...ctx, defId: 'shapeshifters_gelf' });
}

function allStarsPodGranny(ctx: AbilityContext): AbilityResult {
    const player = ctx.state.players[ctx.playerId];
    const topCard = player?.deck[0];
    if (!topCard) return { events: [buildAbilityFeedback(ctx.playerId, 'feedback.deck_empty', ctx.now)] };
    return {
        events: buildValidatedCardToDeckBottomEvents(ctx.state, {
            cardUid: topCard.uid,
            defId: topCard.defId,
            ownerId: topCard.owner,
            sourcePlayerId: ctx.playerId,
            reason: 'all_stars_granny_pod',
            now: ctx.now,
            expectedLocation: 'deck',
        }),
    };
}

function allStarsPodFullMoonModifier(ctx: PowerModifierContext): number {
    if (ctx.base.ongoingActions.some(action => action.defId === 'all_stars_full_moon_pod' && action.ownerId === ctx.minion.controller)) {
        return 1;
    }
    return 0;
}

function allStarsPodImperialDragonTrigger(ctx: TriggerContext): SmashUpEvent[] {
    if (!ctx.sourceControllerId) return [];
    return buildStandardDrawEvents(ctx.state, ctx.sourceControllerId, 1, ctx.random, ctx.now);
}
function registerAllStarsTriggers(): void {
    registerTrigger('all_stars_imperial_dragon', 'onMinionPlayed', (ctx) => {
        const controller = ctx.sourceControllerId;
        if (!controller) return [];
        return buildStandardDrawEvents(ctx.state, controller, 1, ctx.random, ctx.now);
    }, {
        perInstance: true,
        mandatory: true,
        canTrigger: ctx => ctx.baseIndex === ctx.sourceBaseIndex
            && ctx.playerId !== ctx.sourceControllerId
            && ctx.triggerMinionUid !== ctx.sourceCardUid,
    });

    registerTrigger('all_stars_imperial_dragon', 'onMinionMoved', (ctx) => {
        const controller = ctx.sourceControllerId;
        if (!controller) return [];
        return buildStandardDrawEvents(ctx.state, controller, 1, ctx.random, ctx.now);
    }, {
        perInstance: true,
        mandatory: true,
        canTrigger: ctx => ctx.moveToBaseIndex === ctx.sourceBaseIndex
            && ctx.playerId !== ctx.sourceControllerId
            && ctx.triggerMinionUid !== ctx.sourceCardUid,
    });

    registerTrigger('all_stars_ensign', 'onMinionAffected', ensignRedirectReplacement, {
        phase: 'replacement',
        perInstance: true,
        playerContext: 'sourceController',
        baseScoped: true,
        canTrigger: ctx => !!ctx.sourceControllerId
            && !!ctx.sourceCardUid
            && ctx.playerId !== ctx.sourceControllerId
            && ctx.baseIndex === ctx.sourceBaseIndex
            && ctx.triggerMinionUid !== undefined
            && ctx.triggerMinionUid !== ctx.sourceCardUid
            && ctx.controllerId === ctx.sourceControllerId
            && isActionAffectSource(ctx)
            && canBuildEnsignRedirect(ctx.affectEvent),
    });

    registerTrigger('all_stars_sprout', 'onTurnStart', sproutTurnStart, {
        perInstance: true,
        mandatory: true,
        playerContext: 'sourceController',
        canTrigger: canTriggerSproutTurnStart,
    });
    registerTrigger('all_stars_sprout_pod', 'onTurnStart', sproutTurnStart, {
        perInstance: true,
        mandatory: true,
        playerContext: 'sourceController',
        canTrigger: canTriggerSproutTurnStart,
    });
    registerTrigger('all_stars_imperial_dragon_pod', 'onMinionPlayed', allStarsPodImperialDragonTrigger, {
        perInstance: true,
        playerContext: 'sourceController',
        sourceScope: 'triggerBase',
        canTrigger: ctx => !!ctx.sourceControllerId && ctx.playerId !== ctx.sourceControllerId,
    });
    registerTrigger('all_stars_imperial_dragon_pod', 'onMinionMoved', allStarsPodImperialDragonTrigger, {
        perInstance: true,
        playerContext: 'sourceController',
        sourceScope: 'triggerBase',
        canTrigger: ctx => (
            !!ctx.sourceControllerId
            && ctx.playerId !== ctx.sourceControllerId
            && ctx.baseIndex !== undefined
            && ctx.moveToBaseIndex !== undefined
            && ctx.baseIndex === ctx.moveToBaseIndex
        ),
    });
}

export function registerAllStarsAbilities(): void {
    registerSimpleAbility('all_stars_square_deal', 'onPlay', squareDeal);
    registerSimpleAbility('all_stars_favor_of_dionysus', 'onPlay', favorOfDionysus);
    registerSimpleAbility('all_stars_gelf', 'onPlay', gelfTalent);
    registerSimpleAbility('all_stars_gelf', 'talent', gelfTalent);
    registerSimpleAbility('all_stars_granny', 'talent', grannyTalent);
    registerSimpleAbility('all_stars_seeing_stars', 'onPlay', seeingStars);
    registerSimpleAbility('all_stars_begin_the_summoning', 'onPlay', beginTheSummoning);
    registerSimpleAbility('all_stars_ghostly_arrival', 'onPlay', ghostlyArrival);
    registerSimpleAbility('all_stars_friendship_power', 'onPlay', friendshipPower);
    registerSimpleAbility('all_stars_non_infinite_loop', 'onPlay', nonInfiniteLoop);
    registerSimpleAbility('all_stars_its_astounding', 'onPlay', itsAstounding);
    registerSimpleAbility('all_stars_puck', 'onPlay', puck);
    registerSimpleAbility('all_stars_lab_assistant', 'onPlay', labAssistant);
    registerSimpleAbility('all_stars_prepare_for_battle', 'onPlay', prepareForBattle);
    registerSimpleAbility('all_stars_fan', 'special', fanSpecial);
    registerSimpleAbility('all_stars_servitor_of_cthulhu', 'talent', servitorTalent);
    for (const [targetDefId, tag, sourceDefId] of ALL_STARS_POD_ABILITY_ALIASES) {
        registerAbilityAlias(targetDefId, tag, sourceDefId);
    }
    registerAbility('all_stars_its_astounding_pod', 'onPlay', allStarsPodItsAstounding);
    registerAbility('all_stars_friendship_power_pod', 'onPlay', allStarsPodFriendshipPower);
    registerAbility('all_stars_square_deal_pod', 'onPlay', allStarsPodSquareDeal);
    registerAbility('all_stars_prepare_for_battle_pod', 'onPlay', allStarsPodPrepareForBattle);
    registerAbility('all_stars_gelf_pod', 'talent', allStarsPodGelf);
    registerAbility('all_stars_granny_pod', 'talent', allStarsPodGranny);
    registerPowerModifier('all_stars_full_moon_pod', allStarsPodFullMoonModifier, { podStrategy: 'override' });

    registerOngoingPowerModifier('all_stars_full_moon', 'base', 'ownerMinions', 1);
    registerBaseAbility('base_locker_room', 'onTurnStart', lockerRoom, {
        mandatory: false,
        canTrigger: ctx => ctx.state.bases[ctx.baseIndex]?.minions.some(minion => minion.controller === ctx.playerId) ?? false,
    });
    registerExtendedBase('base_stadium', 'onMinionDestroyed', stadium, {
        mandatory: false,
        ownerPlayerId: ctx => ctx.controllerId ?? ctx.playerId,
    });
    registerAllStarsTriggers();
}

export function registerAllStarsInteractionHandlers(): void {
    registerInteractionHandler('all_stars_favor_of_dionysus', (state, playerId, value, _data, _random, timestamp) => {
        const selected = value as MinionChoice | undefined;
        if (selected?.skip || !selected?.minionUid || selected.baseIndex === undefined) return { state, events: [] };
        return {
            state,
            events: [addTempPower(selected.minionUid, selected.baseIndex, 1, 'all_stars_favor_of_dionysus', timestamp, {
                sourcePlayerId: playerId,
                sourceDefId: 'all_stars_favor_of_dionysus',
                sourceControllerId: playerId,
                sourceBaseIndex: selected.baseIndex,
            })],
        };
    });

    registerInteractionHandler('all_stars_granny', (state, playerId, value, data) => {
        const selected = value as { mode?: 'top' | 'bottom' } | undefined;
        const cardUid = (data as { continuationContext?: { cardUid?: string } } | undefined)?.continuationContext?.cardUid;
        const player = state.core.players[playerId];
        if (selected?.mode !== 'bottom' || !cardUid || !player) return { state, events: [] };
        const rest = player.deck.filter(card => card.uid !== cardUid).map(card => card.uid);
        return {
            state,
            events: [{
                type: SU_EVENTS.DECK_REORDERED,
                payload: { playerId, deckUids: [...rest, cardUid] },
                timestamp: Date.now(),
            } as DeckReorderedEvent],
        };
    });

    registerInteractionHandler('all_stars_gelf', (state, playerId, value, data, random, timestamp) => {
        const selected = value as CardChoice | undefined;
        const context = (data as {
            continuationContext?: { minionUid?: string; defId?: string; ownerId?: PlayerId; baseIndex?: number };
        } | undefined)?.continuationContext;
        if (selected?.skip || !selected?.cardUid || !selected.defId || !context?.minionUid || !context.defId || context.baseIndex === undefined) {
            return { state, events: [] };
        }
        const player = state.core.players[playerId];
        const target = player?.deck.find(card => card.uid === selected.cardUid && card.defId === selected.defId);
        const live = state.core.bases[context.baseIndex]?.minions.find(minion =>
            minion.uid === context.minionUid && minion.controller === playerId);
        if (!player || !target || !live) return { state, events: [] };
        const power = getMinionLikePower(target.defId);
        if (power === undefined || power > 4 || target.defId === 'all_stars_gelf') return { state, events: [] };

        const selfToDeck = buildValidatedCardToDeckBottomEvents(state, {
            cardUid: live.uid,
            defId: live.defId,
            ownerId: live.owner,
            sourcePlayerId: playerId,
            sourceDefId: 'all_stars_gelf',
            sourceControllerId: playerId,
            sourceBaseIndex: context.baseIndex,
            reason: 'all_stars_gelf',
            now: timestamp,
            expectedLocation: 'bases',
        });
        if (!selfToDeck.some(event => event.type === SU_EVENTS.CARD_TO_DECK_BOTTOM)) {
            return { state, events: selfToDeck };
        }

        const deckUidsAfterShuffle = random.shuffle([
            ...player.deck.map(card => card.uid),
            live.uid,
        ]);
        return {
            state,
            events: [
                ...selfToDeck,
                {
                    type: SU_EVENTS.DECK_REORDERED,
                    payload: { playerId, deckUids: deckUidsAfterShuffle },
                    timestamp,
                } as DeckReorderedEvent,
                {
                    type: SU_EVENTS.MINION_PLAYED,
                    payload: {
                        playerId,
                        cardUid: target.uid,
                        defId: target.defId,
                        ownerId: target.owner,
                        baseIndex: context.baseIndex,
                        baseDefId: state.core.bases[context.baseIndex]?.defId,
                        power,
                        fromDeck: true,
                        consumesNormalLimit: false,
                        discardPlaySourceId: 'all_stars_gelf',
                    },
                    timestamp,
                } as MinionPlayedEvent,
            ],
        };
    });

    registerInteractionHandler('all_stars_sprout_search', (state, playerId, value, data, _random, timestamp) => {
        const selected = value as CardChoice | undefined;
        const context = (data as { continuationContext?: { sourceBaseIndex?: number } } | undefined)?.continuationContext;
        if (selected?.skip || !selected?.cardUid || !selected.defId || context?.sourceBaseIndex === undefined) {
            return { state, events: [] };
        }
        const card = state.core.players[playerId]?.deck.find(candidate =>
            candidate.uid === selected.cardUid && candidate.defId === selected.defId);
        const power = card ? getMinionLikePower(card.defId) : undefined;
        if (!card || power === undefined || power > 3) return { state, events: [] };
        return {
            state,
            events: playDeckMinionEvents(state.core, playerId, card, context.sourceBaseIndex, 'all_stars_sprout', timestamp),
        };
    });

    registerInteractionHandler('all_stars_seeing_stars', (state, playerId, value, _data, _random, timestamp) => {
        const selected = value as MinionChoice | undefined;
        if (!selected?.minionUid || !selected.defId || selected.baseIndex === undefined) return { state, events: [] };
        return {
            state,
            events: buildValidatedDestroyEvents(state, {
                minionUid: selected.minionUid,
                minionDefId: selected.defId,
                fromBaseIndex: selected.baseIndex,
                destroyerId: playerId,
                reason: 'all_stars_seeing_stars',
                now: timestamp,
                sourcePlayerId: playerId,
                sourceDefId: 'all_stars_seeing_stars',
                sourceControllerId: playerId,
                sourceBaseIndex: selected.baseIndex,
                sourceKind: 'action',
            }),
        };
    });

    registerInteractionHandler('all_stars_begin_the_summoning', (state, playerId, value, _data, _random, timestamp) => {
        const selected = value as CardChoice | undefined;
        if (!selected?.cardUid || !selected.defId) return { state, events: [] };
        const card = state.core.players[playerId]?.discard.find(candidate =>
            candidate.uid === selected.cardUid
            && candidate.defId === selected.defId
            && getMinionLikePower(candidate.defId) !== undefined);
        if (!card) return { state, events: [] };
        return {
            state,
            events: [cardToDeckTop(card, card.owner, 'all_stars_begin_the_summoning', timestamp, playerId)],
        };
    });

    registerInteractionHandler('all_stars_friendship_power', (state, playerId, value, data, _random, timestamp) => {
        const selected = value as MinionChoice | undefined;
        if (selected?.skip || !selected?.minionUid || !selected.defId || selected.baseIndex === undefined) {
            return { state, events: [] };
        }
        const actionCardUid = (data as { continuationContext?: { actionCardUid?: string } } | undefined)
            ?.continuationContext?.actionCardUid;
        const destination = state.core.bases.findIndex((base, baseIndex) =>
            baseIndex !== selected.baseIndex && base.minions.some(minion => minion.controller === playerId));
        if (destination < 0) return { state, events: [] };
        return {
            state,
            events: [
                ...buildValidatedMoveEvents(state, {
                    minionUid: selected.minionUid,
                    minionDefId: selected.defId,
                    fromBaseIndex: selected.baseIndex,
                    toBaseIndex: destination,
                    reason: 'all_stars_friendship_power',
                    now: timestamp,
                    sourcePlayerId: playerId,
                    sourceDefId: 'all_stars_friendship_power',
                    sourceControllerId: playerId,
                    sourceBaseIndex: selected.baseIndex,
                    sourceKind: 'action',
                }),
                ...(actionCardUid
                    ? [recoverCardsFromDiscard(playerId, [actionCardUid], 'all_stars_friendship_power', timestamp)]
                    : []),
            ],
        };
    });

    registerInteractionHandler('all_stars_non_infinite_loop', (state, playerId, value, _data, _random, timestamp) => {
        const selected = value as ActionChoice | undefined;
        if (selected?.skip || !selected?.cardUid || !selected.defId) return { state, events: [] };
        const player = state.core.players[playerId];
        const card = player?.hand.find(candidate => candidate.uid === selected.cardUid && candidate.defId === selected.defId);
        if (!player || !card) return { state, events: [] };
        const resolved = executeNonInfiniteLoopAction(
            state,
            playerId,
            card,
            timestamp,
            _random,
            selected.targetBaseIndex,
            selected.targetMinionUid,
        );
        return { state: resolved.state, events: resolved.events };
    });

    registerInteractionHandler('all_stars_its_astounding', (state, playerId, value, _data, random, timestamp) => {
        const selected = value as CardChoice | undefined;
        if (!selected?.cardUid || !selected.defId) return { state, events: [] };
        const action = state.core.players[playerId]?.discard.find(card =>
            card.uid === selected.cardUid
            && card.defId === selected.defId
            && getCardDef(card.defId)?.type === 'action');
        if (!action) return { state, events: [] };
        return resolveItsAstoundingAction(state, playerId, action.uid, random, timestamp);
    });

    registerInteractionHandler('all_stars_servitor_of_cthulhu', (state, playerId, value, _data, _random, timestamp) => {
        const selected = value as CardChoice | undefined;
        if (!selected?.cardUid || !selected.defId) return { state, events: [] };
        const action = state.core.players[playerId]?.discard.find(card =>
            card.uid === selected.cardUid
            && card.defId === selected.defId
            && getCardDef(card.defId)?.type === 'action');
        if (!action) return { state, events: [] };
        return {
            state,
            events: [cardToDeckTop(action, action.owner, 'all_stars_servitor_of_cthulhu', timestamp, playerId)],
        };
    });

    registerInteractionHandler('all_stars_puck', (state, playerId, value, _data, random, timestamp) => {
        const selected = value as ModeChoice | undefined;
        return {
            state,
            events: selected?.mode === 'action'
                ? [grantContextualExtraAction({ playerId, now: timestamp, matchState: state }, 'all_stars_puck')]
                : buildStandardDrawEvents(state.core, playerId, 1, random, timestamp),
        };
    });

    registerInteractionHandler('all_stars_lab_assistant', (state, playerId, value, _data, _random, timestamp) => {
        const selected = value as MinionChoice | undefined;
        if (!selected?.minionUid || selected.baseIndex === undefined) return { state, events: [] };
        return {
            state,
            events: [addPowerCounter(selected.minionUid, selected.baseIndex, 1, 'all_stars_lab_assistant', timestamp, {
                sourcePlayerId: playerId,
                sourceDefId: 'all_stars_lab_assistant',
                sourceControllerId: playerId,
                sourceBaseIndex: selected.baseIndex,
            })],
        };
    });

    registerInteractionHandler('all_stars_prepare_for_battle', (state, playerId, value, data, _random, timestamp) => {
        const selected = value as CardChoice | undefined;
        const player = state.core.players[playerId];
        if (!player || !selected?.cardUid) return { state, events: [] };
        const lockedCardUids = (data as { continuationContext?: { cardUids?: string[] } } | undefined)
            ?.continuationContext?.cardUids ?? player.deck.slice(0, 2).map(card => card.uid);
        if (!lockedCardUids.includes(selected.cardUid)) return { state, events: [] };
        const selectedCard = player.deck.find(card => card.uid === selected.cardUid);
        if (!selectedCard) return { state, events: [] };
        const bottomCard = player.deck.find(card =>
            lockedCardUids.includes(card.uid) && card.uid !== selected.cardUid);
        const rest = player.deck
            .filter(card => !lockedCardUids.includes(card.uid))
            .map(card => card.uid);
        return {
            state,
            events: [
                {
                    type: SU_EVENTS.CARDS_DRAWN,
                    payload: { playerId, count: 1, cardUids: [selectedCard.uid] },
                    timestamp,
                } as SmashUpEvent,
                ...(bottomCard ? [{
                    type: SU_EVENTS.DECK_REORDERED,
                    payload: { playerId, deckUids: [...rest, bottomCard.uid] },
                    timestamp,
                } as DeckReorderedEvent] : []),
            ],
        };
    });
}
