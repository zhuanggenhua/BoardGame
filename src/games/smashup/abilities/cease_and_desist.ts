import { readActionEffectOrigin } from '../domain/actionEffectProvenance';
import type {
 MatchState, PlayerId, RandomFn } from '../../../engine/types';
import { registerSimpleAbility } from '../domain/abilityRegistry';
import type { AbilityContext, AbilityResult } from '../domain/abilityRegistry';
import {
    addPowerCounter,
    changeMinionController,
    addPermanentPower,
    addTempPower,
    applySemanticMinionEffectBatch,
    buildAbilityFeedback,
    buildBaseTargetOptions,
    buildMinionTargetOptions,
    buildStandardDrawEvents,
    buildValidatedDestroyEvents,
    buildValidatedMoveEvents,
    buildValidatedReturnEvents,
    createSkipOption,
    findMinionByAttachedCard,
    findMinionOnBases,
    getMinionPower,
    grantContextualExtraAction,
    grantContextualExtraMinion,
    grantExtraAction,
    inspectDeck,
    revealDeckTop,
} from '../domain/abilityHelpers';
import {
    createAbilityRuntimeContinuation,
    type AbilityProgram,
    createAbilityRuntimeSimpleChoice,
    createEffectProgram,
    createPromptProgram,
    executeAbilityProgram,
} from '../domain/abilityRuntime';
import { buildOngoingDetachedEvent, buildValidatedOngoingDetachEvents } from '../domain/ongoingDetach';
import {
    getActionControllerId,
    registerCustomPowerModifiers,
    registerOngoingPowerModifier,
    registerPowerModifier,
    getPlayerEffectivePowerOnBase,
} from '../domain/ongoingModifiers';
import { registerBaseAbility, type BaseAbilityContext } from '../domain/baseAbilities';
import { registerProtection, registerTrigger } from '../domain/ongoingEffects';
import type { TriggerContext, TriggerResult } from '../domain/ongoingEffects';
import { getSmashUpReactionWindowContext } from '../domain/reactionWindowState';
import { getCardDef, getMinionDef } from '../data/cards';
import { isCardActionLike, isCardMinionLike } from '../domain/utils';
import { matchesDefId } from '../domain/utils';
import type {
    CardInstance,
    CardsDrawnEvent,
    DeckReshuffledEvent,
    DeckReorderedEvent,
    MinionMetadataUpdatedEvent,
    MinionControlChangedEvent,
    MinionOnBase,
    SmashUpCore,
    SmashUpEvent,
    BaseReplacedEvent,
} from '../domain/types';
import { SU_EVENTS } from '../domain/types';

type RuntimeResult = ReturnType<typeof executeAbilityProgram<any, SmashUpCore, SmashUpEvent>>;
type MinionChoice = { minionUid: string; minionDefId?: string; defId?: string; baseIndex: number; toBaseIndex?: number };
type BaseChoice = { baseIndex: number; baseDefId?: string };
type ActionChoice = { cardUid: string; defId: string; ownerId?: PlayerId; baseIndex?: number; hostMinionUid?: string };
type ReturnReplacementChoice = { replace?: boolean; targetBaseIndex?: number; skip?: boolean };
type PlayerChoice = { playerId?: PlayerId; skip?: boolean };
type GiveControlAfterGiveMode = 'draw2_extra_minion' | 'draw1_extra_action' | 'extra_minion' | 'none';
type BaseAbilityPromptContext<T extends object = object> = PromptContext<T & { sourceId: string; baseIndex: number }>;

type PromptContext<T extends object = object> = {
    matchState: MatchState<SmashUpCore>;
    playerId: PlayerId;
    now: number;
} & T;
type OwnedControlCandidate = { uid: string; defId: string; baseIndex: number; label: string };
type TakeControlAfterMode = 'extra_action' | 'none';
type TakeControlOwnedContext = PromptContext<{
    sourceId: string;
    candidates: OwnedControlCandidate[];
    afterTake?: TakeControlAfterMode;
}>;
type EachOwnerMinionEffectMode = 'destroy' | 'return';
type EachOwnerMinionSelectionScope = 'owner' | 'controller';
type EachOwnerMinionContext = PromptContext<{
    sourceId: 'ignobles_fate_of_the_favorites' | 'ignobles_out_of_sight' | 'star_roamers_mass_teleport';
    sourcePlayerId: PlayerId;
    mode: EachOwnerMinionEffectMode;
    selectionScope: EachOwnerMinionSelectionScope;
    remainingPlayerIds: PlayerId[];
}>;

type AfterGiveControlContext = PromptContext<{
    sourceId: string;
    afterGive: GiveControlAfterGiveMode;
    random: RandomFn;
}>;

type DrawAfterCommittedEventsContext = PromptContext<{
    drawCount: number;
    random: RandomFn;
}>;
type RecycleTheTrashChoice = { cardUid: string; defId: string };
type RecycleTheTrashContext = PromptContext;
type ShipsCaptainChoice = { cardUid: string; defId: string };
type ShipsCaptainContext = PromptContext<{ baseIndex?: number }>;
type StarReturnSourceId = 'star_roamers_port_me_up' | 'star_roamers_teleport_overflow';
type StarReturnMinionContext = SourceMinionPromptContext<{
    sourceId: StarReturnSourceId;
    sourceCardUid: string;
    sourceBaseIndex: number;
    extraMinionAfterReturn?: boolean;
    restrictToBaseIndex?: number;
}>;
type SourceMinionPromptContext<T extends object = object> = PromptContext<T & {
    sourceId: string;
    candidates: ReturnType<typeof getAllMinionCandidates>;
}>;

function runtimeToAbilityResult(result: RuntimeResult): AbilityResult {
    return {
        events: result.events,
        ...(result.matchState ? { matchState: result.matchState } : {}),
    };
}

function isSkip(value: unknown): boolean {
    return !!value && typeof value === 'object' && (value as { skip?: unknown }).skip === true;
}

function getAllMinionCandidates(
    state: SmashUpCore,
    predicate: (minion: MinionOnBase, baseIndex: number) => boolean,
): Array<{ uid: string; defId: string; baseIndex: number; label: string }> {
    return state.bases.flatMap((base, baseIndex) =>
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

function getOwnedControlCandidates(
    state: SmashUpCore,
    playerId: PlayerId,
    baseOnly = false,
    sourceBaseIndex?: number,
): OwnedControlCandidate[] {
    return getAllMinionCandidates(state, (minion, baseIndex) =>
        minion.owner === playerId
        && minion.controller !== playerId
        && (!baseOnly || baseIndex === sourceBaseIndex));
}

function minionChoiceOptions<T extends object>(
    context: SourceMinionPromptContext<T>,
    effectType: 'destroy' | 'return' | 'move' | 'affect' | 'action' | 'buff',
    sourceKind: 'action' | 'nonAction' = 'action',
) {
    return buildMinionTargetOptions(context.candidates, {
        state: context.matchState.core,
        sourcePlayerId: context.playerId,
        sourceDefId: context.sourceId,
        sourceKind,
        effectType,
        respectActionProtection: true,
    });
}

function findPromptCandidate<T extends object>(
    state: SmashUpCore,
    context: SourceMinionPromptContext<T>,
    value: unknown,
): { minion: MinionOnBase; baseIndex: number } | undefined {
    const selected = value as MinionChoice | undefined;
    if (!selected?.minionUid || selected.baseIndex === undefined) return undefined;
    if (!context.candidates.some(candidate =>
        candidate.uid === selected.minionUid && candidate.baseIndex === selected.baseIndex)) {
        return undefined;
    }
    const live = state.bases[selected.baseIndex]?.minions.find(minion => minion.uid === selected.minionUid);
    return live ? { minion: live, baseIndex: selected.baseIndex } : undefined;
}

function ownMinionsAtBase(state: SmashUpCore, playerId: PlayerId, baseIndex: number): MinionOnBase[] {
    return state.bases[baseIndex]?.minions.filter(minion => minion.controller === playerId) ?? [];
}

function actionController(action: { ownerId: PlayerId; metadata?: Record<string, unknown> }): PlayerId {
    return getActionControllerId(action);
}

function controlChangeEvent(params: {
    minion: MinionOnBase;
    baseIndex: number;
    toControllerId: PlayerId;
    sourcePlayerId: PlayerId;
    sourceDefId: string;
    reason: string;
    now: number;
}): MinionControlChangedEvent {
    return changeMinionController(
        params.minion.uid, params.minion.defId, params.baseIndex, params.minion.owner,
        params.minion.controller, params.toControllerId, params.sourcePlayerId, params.reason, params.now,
        { sourceControllerId: params.sourcePlayerId, sourceBaseIndex: params.baseIndex, sourceDefId: params.sourceDefId },
    );
}

function buildTakeControlOwnedEvents(
    state: SmashUpCore,
    playerId: PlayerId,
    sourceId: string,
    selected: MinionChoice,
    timestamp: number,
    afterTake: TakeControlAfterMode = 'none',
    matchState?: MatchState<SmashUpCore>,
): SmashUpEvent[] {
    const minion = state.bases[selected.baseIndex]?.minions.find(candidate =>
        candidate.uid === selected.minionUid
        && candidate.owner === playerId
        && candidate.controller !== playerId);
    if (!minion) return [];
    const events: SmashUpEvent[] = [controlChangeEvent({
        minion,
        baseIndex: selected.baseIndex,
        toControllerId: playerId,
        sourcePlayerId: playerId,
        sourceDefId: sourceId,
        reason: sourceId,
        now: timestamp,
    })];
    if (afterTake === 'extra_action') {
        events.push(grantContextualExtraAction({ playerId, now: timestamp, matchState }, sourceId));
    }
    return events;
}

function getPlayerOrder(state: SmashUpCore): PlayerId[] {
    return (state.turnOrder?.length ? state.turnOrder : Object.keys(state.players)) as PlayerId[];
}

function getOwnedMinionChoiceOptions(
    state: SmashUpCore,
    playerId: PlayerId,
    scope: EachOwnerMinionSelectionScope = 'owner',
): OwnedControlCandidate[] {
    return getAllMinionCandidates(state, minion =>
        scope === 'owner'
            ? minion.owner === playerId
            : minion.controller === playerId);
}

function buildEachOwnerMinionEvents(
    state: SmashUpCore,
    sourcePlayerId: PlayerId,
    chooserId: PlayerId,
    sourceId: EachOwnerMinionContext['sourceId'],
    mode: EachOwnerMinionEffectMode,
    selectionScope: EachOwnerMinionSelectionScope,
    selected: MinionChoice,
    timestamp: number,
): SmashUpEvent[] {
    const minion = state.bases[selected.baseIndex]?.minions.find(candidate =>
        candidate.uid === selected.minionUid
        && candidate.defId === (selected.minionDefId ?? selected.defId));
    if (!minion) return [];
    if (selectionScope === 'owner' && minion.owner !== chooserId) return [];
    if (selectionScope === 'controller' && minion.controller !== chooserId) return [];
    if (mode === 'destroy') {
        return buildValidatedDestroyEvents(state, {
            minionUid: minion.uid,
            minionDefId: minion.defId,
            fromBaseIndex: selected.baseIndex,
            destroyerId: sourcePlayerId,
            reason: sourceId,
            now: timestamp,
            sourcePlayerId,
            sourceDefId: sourceId,
            sourceControllerId: sourcePlayerId,
            sourceBaseIndex: selected.baseIndex,
            sourceKind: 'action',
        });
    }
    return buildValidatedReturnEvents(state, {
        minionUid: minion.uid,
        minionDefId: minion.defId,
        fromBaseIndex: selected.baseIndex,
        toPlayerId: minion.owner,
        reason: sourceId,
        now: timestamp,
        sourcePlayerId,
        sourceDefId: sourceId,
        sourceControllerId: sourcePlayerId,
        sourceBaseIndex: selected.baseIndex,
        sourceKind: 'action',
    });
}

function nextEachOwnerMinionContext(
    state: MatchState<SmashUpCore>,
    context: Omit<EachOwnerMinionContext, 'matchState' | 'playerId' | 'now' | 'remainingPlayerIds'>,
    remainingPlayerIds: PlayerId[],
    timestamp: number,
): EachOwnerMinionContext | undefined {
    const nextPlayerId = remainingPlayerIds.find(playerId =>
        getOwnedMinionChoiceOptions(state.core, playerId, context.selectionScope).length > 0);
    if (!nextPlayerId) return undefined;
    return {
        ...context,
        matchState: state,
        playerId: nextPlayerId,
        now: timestamp,
        remainingPlayerIds: remainingPlayerIds.slice(remainingPlayerIds.indexOf(nextPlayerId) + 1),
    };
}

const eachOwnerMinionPrompt: AbilityProgram<EachOwnerMinionContext, SmashUpCore, SmashUpEvent> = createPromptProgram<EachOwnerMinionContext>({
    sourceId: 'ignobles_each_owner_minion',
    interactionSourceIds: ['ignobles_fate_of_the_favorites', 'ignobles_out_of_sight'],
    buildInteraction: context => createAbilityRuntimeSimpleChoice(
        `${context.sourceId}_${context.playerId}_${context.now}`,
        context.playerId,
        context.sourceId === 'star_roamers_mass_teleport'
            ? '大规模传送：选择一个你控制的随从返回手牌'
            : context.mode === 'destroy'
                ? '宠儿的命运：选择一个你拥有的随从并消灭'
                : '视线之外：选择一个你拥有的随从返回手牌',
        buildMinionTargetOptions(
            getOwnedMinionChoiceOptions(context.matchState.core, context.playerId, context.selectionScope),
            {
                state: context.matchState.core,
                sourcePlayerId: context.sourcePlayerId,
                sourceDefId: context.sourceId,
                sourceKind: 'action',
                effectType: context.mode === 'destroy' ? 'destroy' : 'affect',
                respectActionProtection: true,
            },
        ),
        {
            sourceId: context.sourceId,
            targetType: 'minion',
            responseValidationMode: 'live',
            autoResolveIfSingle: false,
        },
    ),
    onResolve: ({ context, state, value, timestamp }) => {
        const selected = value as MinionChoice | undefined;
        const events = selected?.minionUid && selected.baseIndex !== undefined
            ? buildEachOwnerMinionEvents(
                state.core,
                context.sourcePlayerId,
                context.playerId,
                context.sourceId,
                context.mode,
                context.selectionScope,
                selected,
                timestamp,
            )
            : [];
        const nextContext = nextEachOwnerMinionContext(
            state,
            {
                sourceId: context.sourceId,
                sourcePlayerId: context.sourcePlayerId,
                mode: context.mode,
                selectionScope: context.selectionScope,
            },
            context.remainingPlayerIds,
            timestamp,
        );
        if (!nextContext) return { events, matchState: state };
        return {
            events,
            matchState: state,
            continuation: createAbilityRuntimeContinuation(nextContext, eachOwnerMinionPrompt),
        };
    },
});

function eachOwnerMinionChoice(
    ctx: AbilityContext,
    sourceId: EachOwnerMinionContext['sourceId'],
    mode: EachOwnerMinionEffectMode,
    selectionScope: EachOwnerMinionSelectionScope,
): AbilityResult {
    if (!ctx.matchState) return { events: [] };
    const context = nextEachOwnerMinionContext(
        ctx.matchState,
        { sourceId, sourcePlayerId: ctx.playerId, mode, selectionScope },
        getPlayerOrder(ctx.state),
        ctx.now,
    );
    if (!context) return { events: [] };
    return runtimeToAbilityResult(executeAbilityProgram(eachOwnerMinionPrompt, context));
}

function findLiveActionAtBase(
    state: SmashUpCore,
    baseIndex: number,
    cardUid: string,
): ActionChoice | undefined {
    const base = state.bases[baseIndex];
    if (!base) return undefined;
    const baseAction = base.ongoingActions.find(action => action.uid === cardUid);
    if (baseAction) {
        return { cardUid: baseAction.uid, defId: baseAction.defId, ownerId: baseAction.ownerId, baseIndex };
    }
    for (const minion of base.minions) {
        const attached = minion.attachedActions.find(action => action.uid === cardUid);
        if (attached) {
            return {
                cardUid: attached.uid,
                defId: attached.defId,
                ownerId: attached.ownerId,
                baseIndex,
                hostMinionUid: minion.uid,
            };
        }
    }
    return undefined;
}

function detachActionEvent(action: ActionChoice, reason: string, playerId: PlayerId, now: number): SmashUpEvent[] {
    if (!action.ownerId) return [];
    return [buildOngoingDetachedEvent({
        cardUid: action.cardUid,
        defId: action.defId,
        ownerId: action.ownerId,
        reason,
        destination: 'discard',
        sourcePlayerId: playerId,
        sourceControllerId: playerId,
        sourceBaseIndex: action.baseIndex,
        sourceDefId: reason,
        now,
    })];
}

const chooseAnyMinionPowerPrompt = createPromptProgram<PromptContext<{ sourceId: string; amount: number; candidates: ReturnType<typeof getAllMinionCandidates> }>>({
    sourceId: 'cease_and_desist_choose_any_minion_power',
    interactionSourceIds: [
        'astroknights_block_the_probe',
        'astroknights_use_the_fours',
        'astroknights_yield_to_rage',
        'changerbots_leader_two',
    ],
    buildInteraction: context => createAbilityRuntimeSimpleChoice(
        `${context.sourceId}_${context.now}`,
        context.playerId,
        context.sourceId,
        buildMinionTargetOptions(context.candidates, {
            state: context.matchState.core,
            sourcePlayerId: context.playerId,
            sourceDefId: context.sourceId,
            sourceKind: 'action',
            effectType: 'buff',
            respectActionProtection: true,
        }),
        {
            sourceId: context.sourceId,
            targetType: 'minion',
            autoResolveIfSingle: false,
            responseValidationMode: 'live',
        },
    ),
    onResolve: ({ context, state, value, timestamp }) => {
        const selected = value as MinionChoice | undefined;
        const live = selected?.minionUid ? findMinionOnBases(state.core, selected.minionUid) : undefined;
        if (!live) return { events: [] };
        const result = applySemanticMinionEffectBatch(state.core, [{ minion: live.minion, baseIndex: live.baseIndex }], {
            sourcePlayerId: context.playerId,
            sourceDefId: context.sourceId,
            sourceKind: 'action',
            effectType: 'buff',
            respectActionProtection: true,
            now: timestamp,
            feedbackPlayerId: context.playerId,
            buildEvents: candidate => [
                addTempPower(candidate.minion.uid, candidate.baseIndex, context.amount, context.sourceId, timestamp, {
                    sourcePlayerId: context.playerId,
                    sourceDefId: context.sourceId,
                    sourceControllerId: context.playerId,
                    sourceBaseIndex: candidate.baseIndex,
                }),
            ],
        });
        return { events: result.events };
    },
});

function promptForPower(ctx: AbilityContext, sourceId: string, amount: number, selfOnly: boolean): AbilityResult {
    const candidates = getAllMinionCandidates(ctx.state, minion =>
        !selfOnly || minion.controller === ctx.playerId);
    if (candidates.length === 0) {
        return { events: [buildAbilityFeedback(ctx.playerId, 'feedback.no_valid_target', ctx.now)] };
    }
    return runtimeToAbilityResult(executeAbilityProgram(chooseAnyMinionPowerPrompt, {
        matchState: ctx.matchState,
        playerId: ctx.playerId,
        now: ctx.now,
        sourceId,
        amount,
        candidates,
    }));
}

function blockTheProbe(ctx: AbilityContext): AbilityResult {
    return promptForPower(ctx, 'astroknights_block_the_probe', 2, false);
}

function useTheFours(ctx: AbilityContext): AbilityResult {
    return promptForPower(ctx, 'astroknights_use_the_fours', 4, true);
}

function yieldToRage(ctx: AbilityContext): AbilityResult {
    const result = applyTheFoursLike(ctx, 'astroknights_yield_to_rage', 2);
    return {
        events: [
            ...result.events,
            grantContextualExtraAction(ctx, 'astroknights_yield_to_rage'),
        ],
        ...(result.matchState ? { matchState: result.matchState } : {}),
    };
}

function applyTheFoursLike(ctx: AbilityContext, sourceId: string, amount: number): AbilityResult {
    if (ctx.targetMinionUid) {
        const target = findMinionOnBases(ctx.state, ctx.targetMinionUid);
        if (!target || target.minion.controller !== ctx.playerId) return { events: [] };
        return {
            events: [addTempPower(target.minion.uid, target.baseIndex, amount, sourceId, ctx.now, {
                sourcePlayerId: ctx.playerId,
                sourceDefId: sourceId,
                sourceControllerId: ctx.playerId,
                sourceBaseIndex: target.baseIndex,
            })],
        };
    }
    return promptForPower(ctx, sourceId, amount, true);
}

const recycleTheTrashPrompt = createPromptProgram<RecycleTheTrashContext>({
    sourceId: 'astroknights_recycle_the_trash',
    buildInteraction: context => {
        const actions = (context.matchState.core.players[context.playerId]?.discard ?? [])
            .filter(card => card.type === 'action');
        return createAbilityRuntimeSimpleChoice(
            `astroknights_recycle_the_trash_${context.now}`,
            context.playerId,
            '回收垃圾：选择至多两张弃牌堆行动洗回牌库',
            actions.map(card => ({
                id: card.uid,
                label: getCardDef(card.defId)?.name ?? card.defId,
                value: { cardUid: card.uid, defId: card.defId } satisfies RecycleTheTrashChoice,
                displayMode: 'card' as const,
                displayCard: { defId: card.defId, cardUid: card.uid },
            })),
            {
                titleKey: 'ui.astroknights_recycle_the_trash_title',
                sourceId: 'astroknights_recycle_the_trash',
                targetType: 'generic',
                genericIntent: 'card-pool',
                multi: { min: 0, max: Math.min(2, actions.length) },
                autoResolveIfSingle: false,
                responseValidationMode: 'live',
            },
        );
    },
    onResolve: ({ context, state, value, random, timestamp }) => {
        const choices = (Array.isArray(value) ? value : [value]) as RecycleTheTrashChoice[];
        const selectedUids = new Set(choices.map(choice => choice?.cardUid).filter((uid): uid is string => !!uid));
        if (selectedUids.size === 0) return { events: [] };
        const player = state.core.players[context.playerId];
        const selected = (player?.discard ?? [])
            .filter(card => card.type === 'action' && selectedUids.has(card.uid))
            .slice(0, 2);
        if (selected.length === 0) return { events: [] };
        return {
            events: [{
                type: SU_EVENTS.DECK_REORDERED,
                payload: {
                    playerId: context.playerId,
                    deckUids: random.shuffle([...player.deck, ...selected]).map(card => card.uid),
                },
                timestamp,
            } as DeckReorderedEvent],
        };
    },
});

const shipsCaptainPrompt = createPromptProgram<ShipsCaptainContext>({
    sourceId: 'star_roamers_ships_captain',
    buildInteraction: context => {
        const minions = (context.matchState.core.players[context.playerId]?.deck ?? [])
            .filter(card => card.type === 'minion');
        return createAbilityRuntimeSimpleChoice(
            `star_roamers_ships_captain_${context.now}`,
            context.playerId,
            '舰长：选择牌库中的一个随从加入手牌',
            minions.map(card => ({
                id: card.uid,
                label: getCardDef(card.defId)?.name ?? card.defId,
                value: { cardUid: card.uid, defId: card.defId } satisfies ShipsCaptainChoice,
                displayMode: 'card' as const,
                displayCard: { defId: card.defId, cardUid: card.uid },
            })),
            {
                titleKey: 'ui.star_roamers_ships_captain_title',
                sourceId: 'star_roamers_ships_captain',
                targetType: 'generic',
                genericIntent: 'card-pool',
                autoRefresh: 'deck',
                autoResolveIfSingle: false,
                responseValidationMode: 'live',
            },
        );
    },
    onResolve: ({ context, state, value, random, timestamp }) => {
        const selected = value as ShipsCaptainChoice | undefined;
        const player = state.core.players[context.playerId];
        if (!player || !selected?.cardUid || !selected.defId) return { events: [] };
        const minion = player.deck.find(card =>
            card.uid === selected.cardUid
            && card.defId === selected.defId
            && card.type === 'minion',
        );
        if (!minion) return { events: [] };
        const events: SmashUpEvent[] = [
            inspectDeck(context.playerId, context.playerId, player.deck.length, 'star_roamers_ships_captain', timestamp),
            revealDeckTop(context.playerId, 'all', [{ uid: minion.uid, defId: minion.defId }], 1, 'star_roamers_ships_captain', timestamp, context.playerId),
            {
                type: SU_EVENTS.CARDS_DRAWN,
                payload: { playerId: context.playerId, count: 1, cardUids: [minion.uid] },
                timestamp,
            } as CardsDrawnEvent,
            {
                type: SU_EVENTS.DECK_REORDERED,
                payload: {
                    playerId: context.playerId,
                    deckUids: random.shuffle(player.deck.filter(card => card.uid !== minion.uid)).map(card => card.uid),
                },
                timestamp,
            } as DeckReorderedEvent,
        ];
        const power = getMinionDef(minion.defId)?.power ?? 99;
        if (power <= 3) {
            events.push(grantContextualExtraMinion(
                { playerId: context.playerId, now: timestamp, matchState: state },
                'star_roamers_ships_captain',
                context.baseIndex,
                { powerMax: 3 },
            ));
        }
        return { events };
    },
});

const scienceOfficerTargetPrompt = createPromptProgram<SourceMinionPromptContext>({
    sourceId: 'star_roamers_science_officer',
    buildInteraction: context => createAbilityRuntimeSimpleChoice(
        `star_roamers_science_officer_${context.now}`,
        context.playerId,
        '科学指挥官：选择一个力量 4 或以下的己方随从返回手牌',
        minionChoiceOptions(context, 'return', 'nonAction'),
        {
            sourceId: 'star_roamers_science_officer',
            targetType: 'minion',
            titleKey: 'ui.star_roamers_science_officer_title',
            autoResolveIfSingle: false,
            responseValidationMode: 'live',
        },
    ),
    onResolve: ({ context, state, value, timestamp }) => {
        const live = findPromptCandidate(state.core, context, value);
        if (!live || live.minion.controller !== context.playerId || getMinionPower(state.core, live.minion, live.baseIndex) > 4) {
            return { events: [] };
        }
        return { events: scienceOfficerEvents(state.core, context.playerId, live, timestamp, state) };
    },
});

function buildStarReturnEvents(
    state: SmashUpCore,
    playerId: PlayerId,
    selected: { minion: MinionOnBase; baseIndex: number },
    sourceId: StarReturnSourceId,
    sourceCardUid: string,
    now: number,
): SmashUpEvent[] {
    return buildValidatedReturnEvents(state, {
        minionUid: selected.minion.uid,
        minionDefId: selected.minion.defId,
        fromBaseIndex: selected.baseIndex,
        toPlayerId: selected.minion.owner,
        reason: sourceId,
        now,
        sourcePlayerId: playerId,
        sourceCardUid,
        sourceDefId: sourceId,
        sourceControllerId: playerId,
        sourceBaseIndex: selected.baseIndex,
        sourceKind: 'action',
    });
}

const starRoamersReturnMinionPrompt = createPromptProgram<StarReturnMinionContext>({
    sourceId: 'star_roamers_return_minion',
    interactionSourceIds: ['star_roamers_port_me_up', 'star_roamers_teleport_overflow'],
    buildInteraction: context => createAbilityRuntimeSimpleChoice(
        `${context.sourceId}_${context.now}_${context.sourceCardUid}`,
        context.playerId,
        context.sourceId === 'star_roamers_port_me_up'
            ? '传送我上船：选择要返回手牌的己方随从'
            : '传送超额：选择要返回手牌的己方随从',
        minionChoiceOptions(context, 'return'),
        {
            sourceId: context.sourceId,
            targetType: 'minion',
            autoResolveIfSingle: false,
            responseValidationMode: 'live',
        },
    ),
    onResolve: ({ context, state, value, timestamp }) => {
        const live = findPromptCandidate(state.core, context, value);
        if (!live || live.minion.controller !== context.playerId) return { events: [] };
        if (context.restrictToBaseIndex !== undefined && live.baseIndex !== context.restrictToBaseIndex) {
            return { events: [] };
        }
        const events = buildStarReturnEvents(
            state.core,
            context.playerId,
            live,
            context.sourceId,
            context.sourceCardUid,
            timestamp,
        );
        if (context.extraMinionAfterReturn) {
            events.push(grantContextualExtraMinion(
                { playerId: context.playerId, now: timestamp, matchState: state },
                context.sourceId,
            ));
        }
        return { events };
    },
});

const redBirthdayPartyTargetPrompt = createPromptProgram<SourceMinionPromptContext>({
    sourceId: 'ignobles_red_birthday_party',
    buildInteraction: context => createAbilityRuntimeSimpleChoice(
        `ignobles_red_birthday_party_${context.now}`,
        context.playerId,
        '红色生日聚会：选择你拥有的一个随从',
        minionChoiceOptions(context, 'destroy'),
        {
            sourceId: 'ignobles_red_birthday_party',
            targetType: 'minion',
            titleKey: 'ui.ignobles_red_birthday_party_title',
            autoResolveIfSingle: false,
            responseValidationMode: 'live',
        },
    ),
    onResolve: ({ context, state, value, timestamp }) => {
        const live = findPromptCandidate(state.core, context, value);
        if (!live || live.minion.owner !== context.playerId) return { events: [] };
        return { events: redBirthdayPartyEvents(state.core, context.playerId, live, timestamp) };
    },
});

const changeIntoAGunVictimPrompt = createPromptProgram<SourceMinionPromptContext<{ hostUid: string; hostBaseIndex: number }>>({
    sourceId: 'changerbots_change_into_a_gun',
    buildInteraction: context => createAbilityRuntimeSimpleChoice(
        `changerbots_change_into_a_gun_${context.hostUid}_${context.now}`,
        context.playerId,
        '重组形态：选择同基地一个力量 4 或以下的随从消灭',
        minionChoiceOptions(context, 'destroy'),
        {
            sourceId: 'changerbots_change_into_a_gun',
            targetType: 'minion',
            titleKey: 'ui.changerbots_change_into_a_gun_title',
            autoResolveIfSingle: false,
            responseValidationMode: 'live',
        },
    ),
    onResolve: ({ context, state, value, timestamp }) => {
        const live = findPromptCandidate(state.core, context, value);
        if (!live
            || live.baseIndex !== context.hostBaseIndex
            || live.minion.uid === context.hostUid
            || getMinionPower(state.core, live.minion, live.baseIndex) > 4) {
            return { events: [] };
        }
        return {
            events: buildValidatedDestroyEvents(state.core, {
                minionUid: live.minion.uid,
                minionDefId: live.minion.defId,
                fromBaseIndex: live.baseIndex,
                destroyerId: context.playerId,
                reason: 'changerbots_change_into_a_gun',
                now: timestamp,
                sourcePlayerId: context.playerId,
                sourceDefId: 'changerbots_change_into_a_gun',
                sourceControllerId: context.playerId,
                sourceBaseIndex: live.baseIndex,
                sourceKind: 'action',
            }),
        };
    },
});

function recycleTheTrash(ctx: AbilityContext): AbilityResult {
    const actions = (ctx.state.players[ctx.playerId]?.discard ?? []).filter(card => card.type === 'action');
    if (actions.length === 0) return { events: [buildAbilityFeedback(ctx.playerId, 'feedback.discard_empty', ctx.now)] };
    if (ctx.matchState) {
        return runtimeToAbilityResult(executeAbilityProgram(recycleTheTrashPrompt, {
            matchState: ctx.matchState,
            playerId: ctx.playerId,
            now: ctx.now,
        }));
    }
    return { events: [] };
}

function nextPlayerTurnStartExpiration(state: SmashUpCore, playerId: PlayerId): number {
    const currentIndex = state.currentPlayerIndex;
    const playerIndex = state.turnOrder.indexOf(playerId);
    if (currentIndex < 0 || playerIndex < 0 || state.turnOrder.length === 0) return state.turnNumber + 1;
    return state.turnNumber + (playerIndex > currentIndex ? 0 : 1);
}

function buildMinionMetadataUpdatedEvent(
    minionUid: string,
    baseIndex: number,
    metadataUpdate: Record<string, unknown>,
    reason: string,
    timestamp: number,
): MinionMetadataUpdatedEvent {
    return {
        type: SU_EVENTS.MINION_METADATA_UPDATED,
        payload: { minionUid, baseIndex, metadataUpdate, reason },
        timestamp,
    };
}

const prepareForBattlePlacementPrompt = createPromptProgram<PromptContext<{ unselectedCardUid: string }>>({
    sourceId: 'astroknights_prepare_for_battle_placement',
    buildInteraction: context => createAbilityRuntimeSimpleChoice(
        `astroknights_prepare_for_battle_placement_${context.now}`,
        context.playerId,
        '战斗准备：放置未选中的牌',
        [
            { id: 'top', label: '置于牌库顶', labelKey: 'ui.what_were_we_thinking_return_to_deck_top_option', value: { position: 'top' }, _source: 'deck' as const },
            { id: 'bottom', label: '置于牌库底', labelKey: 'ui.what_were_we_thinking_deck_place_bottom_option', value: { position: 'bottom' }, _source: 'deck' as const },
        ],
        {
            sourceId: 'astroknights_prepare_for_battle_placement',
            targetType: 'generic',
            titleKey: 'ui.astroknights_prepare_for_battle_title',
            responseValidationMode: 'live',
        },
    ),
    onResolve: ({ context, state, value, timestamp }) => {
        const position = (value as { position?: string } | undefined)?.position;
        if (position !== 'top' && position !== 'bottom') return { events: [] };
        const liveDeck = state.core.players[context.playerId]?.deck ?? [];
        if (!liveDeck.some(card => card.uid === context.unselectedCardUid)) return { events: [] };
        const others = liveDeck.filter(card => card.uid !== context.unselectedCardUid).map(card => card.uid);
        return {
            events: [{
                type: SU_EVENTS.DECK_REORDERED,
                payload: {
                    playerId: context.playerId,
                    deckUids: position === 'top'
                        ? [context.unselectedCardUid, ...others]
                        : position === 'bottom'
                            ? [...others, context.unselectedCardUid]
                            : liveDeck.map(card => card.uid),
                },
                timestamp,
            } as DeckReorderedEvent],
        };
    },
});

const prepareForBattlePrompt: AbilityProgram<
    PromptContext<{ topCards: Array<{ cardUid: string; defId: string }>; selected: string[] }>
, SmashUpCore, SmashUpEvent> = createPromptProgram<PromptContext<{ topCards: Array<{ cardUid: string; defId: string }>; selected: string[] }>>({
    sourceId: 'astroknights_prepare_for_battle',
    buildInteraction: context => createAbilityRuntimeSimpleChoice(
        `astroknights_prepare_for_battle_${context.now}_${context.selected.length}`,
        context.playerId,
        '战斗准备：选择要加入手牌的牌',
        context.topCards
            .filter(card => !context.selected.includes(card.cardUid))
            .map(card => ({
                id: card.cardUid,
                label: getCardDef(card.defId)?.name ?? card.defId,
                displayMode: 'card' as const,
                value: card,
                _source: 'hand' as const,
            })),
        {
            sourceId: 'astroknights_prepare_for_battle',
            targetType: 'generic',
            titleKey: 'ui.astroknights_prepare_for_battle_title',
            responseValidationMode: 'live',
        },
    ),
    onResolve: ({ context, state, value, timestamp }) => {
        const choice = value as { cardUid?: string } | undefined;
        if (!choice?.cardUid || !context.topCards.some(card => card.cardUid === choice.cardUid)) return { events: [] };
        const selected = [...context.selected, choice.cardUid];
        if (selected.length < Math.min(2, context.topCards.length)) {
            return {
                events: [],
                continuation: createAbilityRuntimeContinuation({ ...context, matchState: state, selected }, prepareForBattlePrompt),
            };
        }
        const selectedSet = new Set(selected);
        const liveDeck = state.core.players[context.playerId]?.deck ?? [];
        const unselected = context.topCards
            .filter(card => !selectedSet.has(card.cardUid))
            .map(card => liveDeck.find(candidate => candidate.uid === card.cardUid))
            .filter((card): card is CardInstance => !!card);
        const drawEvents: SmashUpEvent[] = [{
                type: SU_EVENTS.CARDS_DRAWN,
                payload: { playerId: context.playerId, count: selected.length, cardUids: selected },
                timestamp,
            } as CardsDrawnEvent];
        if (unselected.length === 0) return { events: drawEvents };
        return {
            events: drawEvents,
            continuation: createAbilityRuntimeContinuation({
                ...context,
                matchState: state,
                unselectedCardUid: unselected[0].uid,
            }, prepareForBattlePlacementPrompt),
        };
    },
});

function prepareForBattle(ctx: AbilityContext): AbilityResult {
    const topCards = (ctx.state.players[ctx.playerId]?.deck ?? [])
        .slice(0, 3)
        .map(card => ({ cardUid: card.uid, defId: card.defId }));
    if (topCards.length === 0) return { events: [buildAbilityFeedback(ctx.playerId, 'feedback.deck_empty', ctx.now)] };
    const inspect = inspectDeck(ctx.playerId, ctx.playerId, topCards.length, 'astroknights_prepare_for_battle', ctx.now);
    if (topCards.length <= 2) {
        return {
            events: [
                inspect,
                {
                    type: SU_EVENTS.CARDS_DRAWN,
                    payload: { playerId: ctx.playerId, count: topCards.length, cardUids: topCards.map(card => card.cardUid) },
                    timestamp: ctx.now,
                } as CardsDrawnEvent,
            ],
        };
    }
    const prompt = executeAbilityProgram(prepareForBattlePrompt, {
        matchState: ctx.matchState,
        playerId: ctx.playerId,
        now: ctx.now,
        topCards,
        selected: [],
    });
    return {
        events: [inspect, ...prompt.events],
        ...(prompt.matchState ? { matchState: prompt.matchState } : {}),
    };
}

function mannersbot(ctx: AbilityContext): AbilityResult {
    const top = ctx.state.players[ctx.playerId]?.deck[0];
    if (!top) return { events: [buildAbilityFeedback(ctx.playerId, 'feedback.deck_empty', ctx.now)] };
    const events: SmashUpEvent[] = [
        revealDeckTop(ctx.playerId, ctx.playerId, [{ uid: top.uid, defId: top.defId }], 1, 'astroknights_mannersbot', ctx.now, ctx.playerId),
    ];
    if (top.type === 'action') {
        events.push({
            type: SU_EVENTS.CARDS_DRAWN,
            payload: { playerId: ctx.playerId, count: 1, cardUids: [top.uid] },
            timestamp: ctx.now,
        } as CardsDrawnEvent);
    }
    return { events };
}

type AstroTopCard = { cardUid: string; defId: string };

function finishSpaceKnightDeckOrder(
    state: MatchState<SmashUpCore>,
    context: { playerId: PlayerId; allTopCards: AstroTopCard[]; orderedCardUids: string[]; drawCardUid?: string },
    timestamp: number,
): SmashUpEvent[] {
    const liveDeck = state.core.players[context.playerId]?.deck ?? [];
    const liveUids = new Set(liveDeck.map(card => card.uid));
    const drawCardUid = context.drawCardUid && liveUids.has(context.drawCardUid)
        ? context.drawCardUid
        : undefined;
    const trackedUids = new Set(context.allTopCards.map(card => card.cardUid));
    const orderedTop = [
        ...context.orderedCardUids,
        ...context.allTopCards.map(card => card.cardUid).filter(uid => !context.orderedCardUids.includes(uid)),
    ].filter(uid => uid !== drawCardUid && liveUids.has(uid));
    const deckUids = [
        ...orderedTop,
        ...liveDeck.filter(card => !trackedUids.has(card.uid)).map(card => card.uid),
    ];
    const events: SmashUpEvent[] = [];
    if (drawCardUid) {
        events.push({
            type: SU_EVENTS.CARDS_DRAWN,
            payload: { playerId: context.playerId, count: 1, cardUids: [drawCardUid] },
            timestamp,
        } as CardsDrawnEvent);
    }
    if (context.allTopCards.length > 1 || drawCardUid) {
        events.push({
            type: SU_EVENTS.DECK_REORDERED,
            payload: { playerId: context.playerId, deckUids },
            timestamp,
        } as DeckReorderedEvent);
    }
    return events;
}

type SpaceKnightDeckOrderContext = PromptContext<{
    allTopCards: AstroTopCard[];
    remainingCards: AstroTopCard[];
    orderedCardUids: string[];
    drawCardUid?: string;
}>;
const spaceKnightChooseNextForDeckPrompt: AbilityProgram<SpaceKnightDeckOrderContext, SmashUpCore, SmashUpEvent> = createPromptProgram<SpaceKnightDeckOrderContext>({
    sourceId: 'astroknights_space_knight_deck_order',
    buildInteraction: context => createAbilityRuntimeSimpleChoice(
        `astroknights_space_knight_deck_order_${context.now}_${context.orderedCardUids.length}`,
        context.playerId,
        '太空武士：选择下一张放回牌库顶的牌',
        context.remainingCards.map(card => ({
            id: card.cardUid,
            label: getCardDef(card.defId)?.name ?? card.defId,
            displayMode: 'card' as const,
            value: { defId: card.defId, cardUid: card.cardUid },
            _source: 'deck' as const,
        })),
        {
            sourceId: 'astroknights_space_knight_deck_order',
            targetType: 'generic',
            titleKey: 'ui.astroknights_space_knight_title',
            autoResolveIfSingle: false,
            responseValidationMode: 'live',
        },
    ),
    onResolve: ({ context, state, value, timestamp }) => {
        const cardUid = (value as { cardUid?: string } | undefined)?.cardUid;
        if (!cardUid || !context.remainingCards.some(card => card.cardUid === cardUid)) return { events: [] };
        const remainingCards = context.remainingCards.filter(card => card.cardUid !== cardUid);
        const next = {
            ...context,
            matchState: state,
            remainingCards,
            orderedCardUids: [...context.orderedCardUids, cardUid],
        };
        if (remainingCards.length <= 1) {
            return {
                events: finishSpaceKnightDeckOrder(state, {
                    ...context,
                    orderedCardUids: [...next.orderedCardUids, ...remainingCards.map(card => card.cardUid)],
                }, timestamp),
            };
        }
        return {
            events: [],
            continuation: createAbilityRuntimeContinuation(next, spaceKnightChooseNextForDeckPrompt),
        };
    },
});

function startSpaceKnightDeckOrdering(
    state: MatchState<SmashUpCore>,
    playerId: PlayerId,
    now: number,
    allTopCards: AstroTopCard[],
    drawCardUid?: string,
): ReturnType<typeof executeAbilityProgram<any, SmashUpCore, SmashUpEvent>> {
    const remainingCards = allTopCards.filter(card => card.cardUid !== drawCardUid);
    if (remainingCards.length <= 1) {
        return {
            events: finishSpaceKnightDeckOrder(state, {
                playerId,
                allTopCards,
                orderedCardUids: remainingCards.map(card => card.cardUid),
                drawCardUid,
            }, now),
        };
    }
    return executeAbilityProgram(spaceKnightChooseNextForDeckPrompt, {
        matchState: state,
        playerId,
        now,
        allTopCards,
        remainingCards,
        orderedCardUids: [],
        ...(drawCardUid ? { drawCardUid } : {}),
    });
}

const spaceKnightPickActionPrompt = createPromptProgram<PromptContext<{ topCards: AstroTopCard[]; actionCards: AstroTopCard[] }>>({
    sourceId: 'astroknights_space_knight_pick_action',
    buildInteraction: context => createAbilityRuntimeSimpleChoice(
        `astroknights_space_knight_pick_action_${context.now}`,
        context.playerId,
        '太空武士：可抓一张行动牌',
        [
            createSkipOption(),
            ...context.actionCards.map(card => ({
                id: card.cardUid,
                label: getCardDef(card.defId)?.name ?? card.defId,
                displayMode: 'card' as const,
                value: { defId: card.defId, cardUid: card.cardUid },
                _source: 'deck' as const,
            })),
        ],
        {
            sourceId: 'astroknights_space_knight_pick_action',
            targetType: 'generic',
            titleKey: 'ui.astroknights_space_knight_title',
            autoResolveIfSingle: false,
            responseValidationMode: 'live',
        },
    ),
    onResolve: ({ context, state, value, timestamp }) => {
        const cardUid = isSkip(value) ? undefined : (value as { cardUid?: string } | undefined)?.cardUid;
        if (cardUid && !context.actionCards.some(card => card.cardUid === cardUid)) return { events: [] };
        const liveDeck = state.core.players[context.playerId]?.deck ?? [];
        if (cardUid && !liveDeck.some(card => card.uid === cardUid)) return { events: [] };
        const ordered = startSpaceKnightDeckOrdering(state, context.playerId, timestamp, context.topCards, cardUid);
        return ordered;
    },
});

function spaceKnight(ctx: AbilityContext): AbilityResult {
    const top = (ctx.state.players[ctx.playerId]?.deck ?? []).slice(0, 3);
    const topCards = top.map(card => ({ cardUid: card.uid, defId: card.defId }));
    const actions = top.filter(isCardActionLike).map(card => ({ cardUid: card.uid, defId: card.defId }));
    if (!ctx.matchState) return { events: [] };
    const inspect = inspectDeck(ctx.playerId, ctx.playerId, top.length, 'astroknights_space_knight', ctx.now);
    const prompt = actions.length === 0
        ? startSpaceKnightDeckOrdering(ctx.matchState, ctx.playerId, ctx.now, topCards)
        : executeAbilityProgram(spaceKnightPickActionPrompt, {
            matchState: ctx.matchState,
            playerId: ctx.playerId,
            now: ctx.now,
            topCards,
            actionCards: actions,
        });
    return {
        events: [inspect, ...prompt.events],
        ...(prompt.matchState ? { matchState: prompt.matchState } : {}),
    };
}

const itsATrapChoicePrompt = createPromptProgram<PromptContext<{
    actionCard: AstroTopCard;
    revealedCards: AstroTopCard[];
    random: RandomFn;
}>>({
    sourceId: 'astroknights_its_a_trap_choice',
    buildInteraction: context => createAbilityRuntimeSimpleChoice(
        `astroknights_its_a_trap_choice_${context.now}`,
        context.playerId,
        '这是个陷阱：处理展示出的行动牌',
        [
            { id: 'hand', label: '放入手牌', labelKey: 'ui.astroknights_trap_hand', value: { mode: 'hand' }, _source: 'deck' as const },
            { id: 'play', label: '立即打出', labelKey: 'ui.astroknights_trap_play', value: { mode: 'play' }, _source: 'deck' as const },
            createSkipOption('洗回牌库', 'ui.astroknights_trap_shuffle'),
        ],
        {
            sourceId: 'astroknights_its_a_trap_choice',
            targetType: 'generic',
            titleKey: 'ui.astroknights_trap_title',
            autoResolveIfSingle: false,
            responseValidationMode: 'live',
        },
    ),
    onResolve: ({ context, state, value, timestamp }) => {
        const mode = isSkip(value) ? 'skip' : (value as { mode?: string } | undefined)?.mode;
        const liveDeck = state.core.players[context.playerId]?.deck ?? [];
        const actionIsLive = liveDeck.some(card => card.uid === context.actionCard.cardUid);
        const takeAction = actionIsLive && (mode === 'hand' || mode === 'play');
        const revealedUids = new Set(context.revealedCards.map(card => card.cardUid));
        const unshuffled = liveDeck.filter(card => revealedUids.has(card.uid) && !(takeAction && card.uid === context.actionCard.cardUid));
        const rest = liveDeck.filter(card => !revealedUids.has(card.uid));
        const shuffled = context.random.shuffle([...unshuffled, ...rest]);
        const events: SmashUpEvent[] = [];
        if (takeAction) {
            events.push({
                type: SU_EVENTS.CARDS_DRAWN,
                payload: { playerId: context.playerId, count: 1, cardUids: [context.actionCard.cardUid] },
                timestamp,
            } as CardsDrawnEvent);
        }
        events.push({
            type: SU_EVENTS.DECK_RESHUFFLED,
            payload: { playerId: context.playerId, deckUids: shuffled.map(card => card.uid) },
            timestamp,
        } as DeckReshuffledEvent);
        if (takeAction && mode === 'play') {
            events.push(grantExtraAction(context.playerId, 'astroknights_its_a_trap', timestamp, {
                playTiming: 'immediate',
                restrictToCardUid: context.actionCard.cardUid,
                specialActionWindow: 'meFirst',
            }));
        }
        return { events };
    },
});

function itsATrap(ctx: AbilityContext): AbilityResult {
    const deck = ctx.state.players[ctx.playerId]?.deck ?? [];
    const firstActionIndex = deck.findIndex(isCardActionLike);
    const revealed = deck.slice(0, firstActionIndex >= 0 ? firstActionIndex + 1 : deck.length);
    const action = revealed.find(isCardActionLike);
    const revealedCards = revealed.map(card => ({ cardUid: card.uid, defId: card.defId }));
    const inspect = inspectDeck(ctx.playerId, ctx.playerId, revealed.length, 'astroknights_its_a_trap', ctx.now);
    const reveal = revealDeckTop(ctx.playerId, 'all', revealedCards.map(card => ({ uid: card.cardUid, defId: card.defId })), revealed.length, 'astroknights_its_a_trap', ctx.now, ctx.playerId);
    if (revealed.length === 0) return { events: [inspect] };
    if (!ctx.random) throw new Error("It's a Trap! requires the command random source");
    if (!action) {
        const shuffled = ctx.random.shuffle([...revealed, ...deck.slice(revealed.length)]);
        return {
            events: [inspect, reveal, {
                type: SU_EVENTS.DECK_RESHUFFLED,
                payload: { playerId: ctx.playerId, deckUids: shuffled.map(card => card.uid) },
                timestamp: ctx.now,
            } as DeckReshuffledEvent],
        };
    }
    if (!ctx.matchState) throw new Error("It's a Trap! requires match state to offer the revealed action");
    const prompt = executeAbilityProgram(itsATrapChoicePrompt, {
        matchState: ctx.matchState,
        playerId: ctx.playerId,
        now: ctx.now,
        actionCard: { cardUid: action.uid, defId: action.defId },
        revealedCards,
        random: ctx.random,
    });
    return {
        events: [inspect, reveal, ...prompt.events],
        ...(prompt.matchState ? { matchState: prompt.matchState } : {}),
    };
}

const pupoksChooseExtraCardPrompt = createPromptProgram<PromptContext<{ revealedCards: CardInstance[] }>>({
    sourceId: 'astroknights_pupoks_extra_card',
    buildInteraction: context => createAbilityRuntimeSimpleChoice(
        `astroknights_pupoks_extra_card_${context.now}`,
        context.playerId,
        '帕伯克人：可额外打出一张刚抓的牌',
        [
            createSkipOption(),
            ...context.revealedCards.flatMap(card => {
                const label = getCardDef(card.defId)?.name ?? card.defId;
                return [
                    ...(isCardMinionLike(card) ? [{
                        id: `${card.uid}:minion`,
                        label: `${label}（作为随从）`,
                        displayMode: 'button' as const,
                        value: { defId: card.defId, cardUid: card.uid, playKind: 'minion' },
                        _source: 'hand' as const,
                    }] : []),
                    ...(isCardActionLike(card) ? [{
                        id: `${card.uid}:action`,
                        label: `${label}（作为行动）`,
                        displayMode: 'button' as const,
                        value: { defId: card.defId, cardUid: card.uid, playKind: 'action' },
                        _source: 'hand' as const,
                    }] : []),
                ];
            }),
        ],
        {
            sourceId: 'astroknights_pupoks_extra_card',
            targetType: 'generic',
            titleKey: 'ui.astroknights_pupoks_extra_card_title',
            autoResolveIfSingle: false,
            responseValidationMode: 'live',
        },
    ),
    onResolve: ({ context, state, value, timestamp }) => {
        if (isSkip(value)) return { events: [] };
        const choice = value as { cardUid?: string; playKind?: string } | undefined;
        const selected = context.revealedCards.find(card => card.uid === choice?.cardUid);
        const stillInHand = state.core.players[context.playerId]?.hand.some(card => card.uid === selected?.uid);
        if (!selected || !stillInHand || !['action', 'minion'].includes(choice?.playKind ?? '')) return { events: [] };
        if (choice?.playKind === 'minion' && isCardMinionLike(selected)) {
            return { events: [grantContextualExtraMinion({ playerId: context.playerId, now: timestamp, matchState: state }, 'astroknights_pupoks', undefined, {
                specificCardUid: selected.uid,
            })] };
        }
        if (choice?.playKind === 'action' && isCardActionLike(selected)) {
            return { events: [grantContextualExtraAction({ playerId: context.playerId, now: timestamp, matchState: state }, 'astroknights_pupoks', {
                restrictToCardUid: selected.uid,
            })] };
        }
        return { events: [] };
    },
});

function pupoks(ctx: AbilityContext): AbilityResult {
    const player = ctx.state.players[ctx.playerId];
    if (!player || player.vp <= 0) return { events: [] };
    const top = player.deck.slice(0, 3);
    const events: SmashUpEvent[] = [{
        type: SU_EVENTS.VP_AWARDED,
        payload: { playerId: ctx.playerId, amount: -1, reason: 'astroknights_pupoks' },
        timestamp: ctx.now,
    } as SmashUpEvent];
    events.push(...buildStandardDrawEvents(ctx.state, ctx.playerId, top.length, ctx.random, ctx.now));
    if (!ctx.matchState) return { events };
    const prompt = executeAbilityProgram(pupoksChooseExtraCardPrompt, {
        matchState: ctx.matchState,
        playerId: ctx.playerId,
        now: ctx.now,
        revealedCards: top,
    });
    return {
        events: [...events, ...prompt.events],
        ...(prompt.matchState ? { matchState: prompt.matchState } : {}),
    };
}

const scoundrelChooseBasePrompt = createPromptProgram<PromptContext<{
        sourceBaseIndex: number;
        sourceMinionUid: string;
        sourceMinionDefId: string;
        companionUid?: string;
        companionDefId?: string;
    }>>({
    sourceId: 'astroknights_scoundrel_choose_base',
    buildInteraction: context => createAbilityRuntimeSimpleChoice(
        `astroknights_scoundrel_choose_base_${context.sourceMinionUid}_${context.companionUid ?? 'solo'}_${context.now}`,
        context.playerId,
        '恶棍：选择移动到的基地',
        buildBaseTargetOptions(
            context.matchState.core.bases
                .map((base, baseIndex) => ({
                    baseIndex,
                    label: getCardDef(base.defId)?.name ?? base.defId,
                }))
                .filter(base => base.baseIndex !== context.sourceBaseIndex),
            context.matchState.core,
        ),
        {
            sourceId: 'astroknights_scoundrel_choose_base',
            targetType: 'base',
            titleKey: 'ui.astroknights_scoundrel_choose_base_title',
            responseValidationMode: 'live',
            autoResolveIfSingle: false,
        },
    ),
    onResolve: ({ context, state, value, timestamp }) => {
        const destinationBaseIndex = (value as BaseChoice | undefined)?.baseIndex;
        if (
            destinationBaseIndex === undefined
            || destinationBaseIndex === context.sourceBaseIndex
            || !state.core.bases[destinationBaseIndex]
        ) {
            return { events: [] };
        }

        const sourceBase = state.core.bases[context.sourceBaseIndex];
        const self = sourceBase?.minions.find(minion =>
            minion.uid === context.sourceMinionUid
            && minion.controller === context.playerId);
        const companion = context.companionUid
            ? sourceBase?.minions.find(minion => minion.uid === context.companionUid && minion.controller === context.playerId)
            : undefined;
        if (!self || (context.companionUid && !companion)) return { events: [] };

        return {
            events: [
                ...buildValidatedMoveEvents(state.core, {
                    minionUid: self.uid,
                    minionDefId: self.defId,
                    fromBaseIndex: context.sourceBaseIndex,
                    toBaseIndex: destinationBaseIndex,
                    reason: 'astroknights_scoundrel',
                    now: timestamp,
                    sourcePlayerId: context.playerId,
                    sourceDefId: 'astroknights_scoundrel',
                    sourceControllerId: context.playerId,
                    sourceBaseIndex: context.sourceBaseIndex,
                    sourceKind: 'nonAction',
                }),
                ...(companion ? buildValidatedMoveEvents(state.core, {
                    minionUid: companion.uid,
                    minionDefId: companion.defId,
                    fromBaseIndex: context.sourceBaseIndex,
                    toBaseIndex: destinationBaseIndex,
                    reason: 'astroknights_scoundrel',
                    now: timestamp,
                    sourcePlayerId: context.playerId,
                    sourceDefId: 'astroknights_scoundrel',
                    sourceControllerId: context.playerId,
                    sourceBaseIndex: context.sourceBaseIndex,
                    sourceKind: 'nonAction',
                }) : []),
            ],
        };
    },
});

const scoundrelChooseMinionPrompt = createPromptProgram<PromptContext<{
        sourceBaseIndex: number;
        sourceMinionUid: string;
        sourceMinionDefId: string;
        candidates: Array<{ uid: string; defId: string; baseIndex: number; label: string }>;
    }>>({
    sourceId: 'astroknights_scoundrel_choose_minion',
    buildInteraction: context => createAbilityRuntimeSimpleChoice(
        `astroknights_scoundrel_choose_minion_${context.sourceMinionUid}_${context.now}`,
        context.playerId,
        '恶棍：选择这里你的另一个随从',
        buildMinionTargetOptions(context.candidates, {
            state: context.matchState.core,
            sourcePlayerId: context.playerId,
            sourceDefId: 'astroknights_scoundrel',
            sourceKind: 'nonAction',
            effectType: 'move',
        }),
        {
            sourceId: 'astroknights_scoundrel_choose_minion',
            targetType: 'minion',
            titleKey: 'ui.astroknights_scoundrel_choose_minion_title',
            responseValidationMode: 'live',
            autoResolveIfSingle: false,
        },
    ),
    onResolve: ({ context, state, value }) => {
        const selected = value as MinionChoice | undefined;
        if (!selected?.minionUid || !context.candidates.some(candidate => candidate.uid === selected.minionUid)) {
            return { events: [] };
        }

        const sourceBase = state.core.bases[context.sourceBaseIndex];
        const self = sourceBase?.minions.find(minion =>
            minion.uid === context.sourceMinionUid
            && minion.controller === context.playerId);
        const companion = sourceBase?.minions.find(minion =>
            minion.uid === selected.minionUid
            && minion.uid !== context.sourceMinionUid
            && minion.controller === context.playerId);
        if (!self || !companion) return { events: [] };

        return {
            events: [],
            continuation: createAbilityRuntimeContinuation({
                ...context,
                matchState: state,
                companionUid: companion.uid,
                companionDefId: companion.defId,
            }, scoundrelChooseBasePrompt),
        };
    },
});

function scoundrel(ctx: AbilityContext): AbilityResult {
    const base = ctx.state.bases[ctx.baseIndex];
    if (!base || ctx.state.bases.length <= 1) return { events: [] };
    const self = base.minions.find(minion => minion.uid === ctx.cardUid && minion.controller === ctx.playerId);
    if (!self) return { events: [] };

    const candidates = base.minions
        .filter(minion => minion.controller === ctx.playerId && minion.uid !== ctx.cardUid)
        .map(minion => ({
            uid: minion.uid,
            defId: minion.defId,
            baseIndex: ctx.baseIndex,
            label: getMinionDef(minion.defId)?.name ?? minion.defId,
        }));
    if (candidates.length === 0) {
        return runtimeToAbilityResult(executeAbilityProgram(scoundrelChooseBasePrompt, {
            matchState: ctx.matchState,
            playerId: ctx.playerId,
            now: ctx.now,
            sourceBaseIndex: ctx.baseIndex,
            sourceMinionUid: self.uid,
            sourceMinionDefId: self.defId,
        }));
    }

    return runtimeToAbilityResult(executeAbilityProgram(scoundrelChooseMinionPrompt, {
        matchState: ctx.matchState,
        playerId: ctx.playerId,
        now: ctx.now,
        sourceBaseIndex: ctx.baseIndex,
        sourceMinionUid: self.uid,
        sourceMinionDefId: self.defId,
        candidates,
    }));
}

const astroRobotPrompt = createPromptProgram<PromptContext<{ baseIndex: number; actions: ActionChoice[] }>>({
    sourceId: 'astroknights_astro_robot',
    buildInteraction: context => createAbilityRuntimeSimpleChoice(
        `astroknights_astro_robot_${context.now}`,
        context.playerId,
        '宇航机器人：你可以消灭一个行动',
        [
            createSkipOption(),
            ...context.actions.map(action => ({
                id: action.cardUid,
                label: getCardDef(action.defId)?.name ?? action.defId,
                displayMode: 'card' as const,
                value: action,
                _source: action.hostMinionUid ? 'field' as const : 'base' as const,
            })),
        ],
        {
            sourceId: 'astroknights_astro_robot',
            targetType: 'generic',
            titleKey: 'ui.astroknights_astro_robot_title',
            autoResolveIfSingle: false,
            responseValidationMode: 'live',
        },
    ),
    onResolve: ({ context, state, value, timestamp }) => {
        if (isSkip(value)) return { events: [] };
        const selected = value as ActionChoice | undefined;
        const live = selected?.cardUid ? findLiveActionAtBase(state.core, context.baseIndex, selected.cardUid) : undefined;
        return { events: live ? detachActionEvent(live, 'astroknights_astro_robot', context.playerId, timestamp) : [] };
    },
});

function astroRobot(ctx: AbilityContext): AbilityResult {
    const base = ctx.state.bases[ctx.baseIndex];
    if (!base) return { events: [] };
    const actions: ActionChoice[] = [
        ...base.ongoingActions.map(action => ({
            cardUid: action.uid,
            defId: action.defId,
            ownerId: action.ownerId,
            baseIndex: ctx.baseIndex,
        })),
        ...base.minions.flatMap(minion => minion.attachedActions.map(action => ({
            cardUid: action.uid,
            defId: action.defId,
            ownerId: action.ownerId,
            baseIndex: ctx.baseIndex,
            hostMinionUid: minion.uid,
        }))),
    ];
    if (actions.length === 0) return { events: [buildAbilityFeedback(ctx.playerId, 'feedback.no_valid_target', ctx.now)] };
    return runtimeToAbilityResult(executeAbilityProgram(astroRobotPrompt, {
        matchState: ctx.matchState,
        playerId: ctx.playerId,
        now: ctx.now,
        baseIndex: ctx.baseIndex,
        actions,
    }));
}

function getPrintedMinionNameKey(defId: string): string {
    const def = getCardDef(defId);
    return (def?.nameEn ?? def?.name ?? defId).trim().toLocaleLowerCase();
}

const annoyingAlienChooseNamePrompt = createPromptProgram<PromptContext<{
    baseIndex: number;
    sourceMinionUid: string;
    nameOptions: Array<{ nameKey: string; label: string }>;
}>>({
    sourceId: 'astroknights_annoying_alien_choose_name',
    buildInteraction: context => createAbilityRuntimeSimpleChoice(
        `astroknights_annoying_alien_choose_name_${context.sourceMinionUid}_${context.now}`,
        context.playerId,
        '恼人的外星：选择一个随从名称',
        context.nameOptions.map(option => ({
            id: option.nameKey,
            label: option.label,
            value: { nameKey: option.nameKey },
            _source: 'field' as const,
        })),
        {
            sourceId: 'astroknights_annoying_alien_choose_name',
            targetType: 'generic',
            titleKey: 'ui.astroknights_annoying_alien_name_title',
            autoResolveIfSingle: false,
            responseValidationMode: 'live',
        },
    ),
    onResolve: ({ context, state, value, timestamp }) => {
        const nameKey = (value as { nameKey?: string } | undefined)?.nameKey;
        if (!nameKey || !context.nameOptions.some(option => option.nameKey === nameKey)) return { events: [] };
        const base = state.core.bases[context.baseIndex];
        const source = base?.minions.find(minion => minion.uid === context.sourceMinionUid && minion.controller === context.playerId);
        if (!base || !source) return { events: [] };
        const expiresOnTurnNumber = nextPlayerTurnStartExpiration(state.core, context.playerId);
        return {
            events: base.minions
                .filter(minion => getPrintedMinionNameKey(minion.defId) === nameKey)
                .map(minion => addPermanentPower(minion.uid, context.baseIndex, -2, 'astroknights_annoying_alien', timestamp, {
                    expiresOnTurnNumber,
                    expiresOnPlayerId: context.playerId,
                    sourcePlayerId: context.playerId,
                    sourceDefId: 'astroknights_annoying_alien',
                    sourceControllerId: context.playerId,
                    sourceBaseIndex: context.baseIndex,
                })),
        };
    },
});

function annoyingAlien(ctx: AbilityContext): AbilityResult {
    const base = ctx.state.bases[ctx.baseIndex];
    const source = base?.minions.find(minion => minion.uid === ctx.cardUid && minion.controller === ctx.playerId);
    if (!base || !source || !ctx.matchState) return { events: [] };
    const nameOptions = Array.from(new Set(base.minions.map(minion => getPrintedMinionNameKey(minion.defId))))
        .map(nameKey => ({
            nameKey,
            label: getCardDef(base.minions.find(minion => getPrintedMinionNameKey(minion.defId) === nameKey)?.defId ?? '')?.name ?? nameKey,
        }));
    return runtimeToAbilityResult(executeAbilityProgram(annoyingAlienChooseNamePrompt, {
        matchState: ctx.matchState,
        playerId: ctx.playerId,
        now: ctx.now,
        baseIndex: ctx.baseIndex,
        sourceMinionUid: source.uid,
        nameOptions,
    }));
}

const DIRECT_POWER_ACTIONS = new Set([
    'astroknights_block_the_probe',
    'astroknights_laser_sword',
    'astroknights_use_the_fours',
    'astroknights_yield_to_rage',
    'changerbots_cesium_armor',
    'changerbots_form_mergacon',
    'changerbots_matrix_of_bossiness',
]);

function isDirectPowerAction(defId?: string): boolean {
    return !!defId && Array.from(DIRECT_POWER_ACTIONS).some(candidate => matchesDefId(defId, candidate));
}

type DirectPowerActionCandidate = { cardUid: string; defId: string };
type DirectPowerActionPromptContext = PromptContext<{
    sourceId: 'astroknights_space_prince' | 'astroknights_walking_carpet';
    sourceMinionUid: string;
    baseIndex: number;
    actions: DirectPowerActionCandidate[];
}>;

const directPowerActionPrompt = createPromptProgram<DirectPowerActionPromptContext>({
    sourceId: 'astroknights_choose_direct_power_action',
    interactionSourceIds: ['astroknights_space_prince', 'astroknights_walking_carpet'],
    buildInteraction: context => createAbilityRuntimeSimpleChoice(
        `${context.sourceId}_${context.sourceMinionUid}_${context.now}`,
        context.playerId,
        context.sourceId === 'astroknights_space_prince'
            ? '太空王子：选择要额外打出的行动'
            : '自主地毯：选择要打出的行动',
        [
            createSkipOption(),
            ...context.actions.map(action => ({
                id: action.cardUid,
                label: getCardDef(action.defId)?.name ?? action.defId,
                displayMode: 'card' as const,
                value: { defId: action.defId, cardUid: action.cardUid },
                _source: 'hand' as const,
            })),
        ],
        {
            sourceId: context.sourceId,
            targetType: 'hand',
            autoResolveIfSingle: false,
            responseValidationMode: 'live',
        },
    ),
    onResolve: ({ context, state, value, timestamp }) => {
        if (isSkip(value)) return { events: [] };
        const cardUid = (value as { cardUid?: string } | undefined)?.cardUid;
        const action = context.actions.find(candidate => candidate.cardUid === cardUid);
        const handCard = state.core.players[context.playerId]?.hand.find(card => card.uid === cardUid);
        const source = state.core.bases[context.baseIndex]?.minions.find(minion =>
            minion.uid === context.sourceMinionUid && minion.controller === context.playerId);
        if (!action || !handCard || !source || handCard.defId !== action.defId || !isDirectPowerAction(handCard.defId)) {
            return { events: [] };
        }
        if (context.sourceId === 'astroknights_space_prince') {
            return {
                events: [grantContextualExtraAction({ playerId: context.playerId, now: timestamp, matchState: state }, context.sourceId, {
                    restrictToCardUid: action.cardUid,
                })],
            };
        }
        const base = state.core.bases[context.baseIndex];
        const ownPower = getPlayerEffectivePowerOnBase(state.core, base, context.baseIndex, context.playerId);
        const highestOtherPower = Object.keys(state.core.players)
            .filter(playerId => playerId !== context.playerId)
            .reduce((highest, playerId) => Math.max(highest, getPlayerEffectivePowerOnBase(state.core, base, context.baseIndex, playerId)), Number.NEGATIVE_INFINITY);
        if (ownPower >= highestOtherPower) return { events: [] };
        return {
            events: [grantExtraAction(context.playerId, context.sourceId, timestamp, {
                playTiming: 'immediate',
                restrictToCardUid: action.cardUid,
                restrictToMinionUid: source.uid,
                specialActionWindow: 'meFirst',
            })],
        };
    },
});

function getDirectPowerActionsInHand(state: SmashUpCore, playerId: PlayerId, allowSpecial: boolean): DirectPowerActionCandidate[] {
    return (state.players[playerId]?.hand ?? [])
        .filter(card => isDirectPowerAction(card.defId))
        .filter(card => {
            const def = getCardDef(card.defId);
            return def?.type === 'action' && (allowSpecial || def.subtype !== 'special');
        })
        .map(card => ({ cardUid: card.uid, defId: card.defId }));
}

function spacePrince(ctx: AbilityContext): AbilityResult {
    const source = ctx.state.bases[ctx.baseIndex]?.minions.find(minion => minion.uid === ctx.cardUid && minion.controller === ctx.playerId);
    const actions = getDirectPowerActionsInHand(ctx.state, ctx.playerId, false);
    if (!source || actions.length === 0 || !ctx.matchState) return { events: [] };
    return runtimeToAbilityResult(executeAbilityProgram(directPowerActionPrompt, {
        matchState: ctx.matchState,
        playerId: ctx.playerId,
        now: ctx.now,
        sourceId: 'astroknights_space_prince',
        sourceMinionUid: source.uid,
        baseIndex: ctx.baseIndex,
        actions,
    }));
}

function walkingCarpet(ctx: AbilityContext): AbilityResult {
    const base = ctx.state.bases[ctx.baseIndex];
    const source = base?.minions.find(minion => minion.uid === ctx.cardUid && minion.controller === ctx.playerId);
    const actions = getDirectPowerActionsInHand(ctx.state, ctx.playerId, true);
    if (!base || !source || actions.length === 0 || !ctx.matchState) return { events: [] };
    const ownPower = getPlayerEffectivePowerOnBase(ctx.state, base, ctx.baseIndex, ctx.playerId);
    const highestOtherPower = Object.keys(ctx.state.players)
        .filter(playerId => playerId !== ctx.playerId)
        .reduce((highest, playerId) => Math.max(highest, getPlayerEffectivePowerOnBase(ctx.state, base, ctx.baseIndex, playerId)), Number.NEGATIVE_INFINITY);
    if (ownPower >= highestOtherPower) return { events: [] };
    return runtimeToAbilityResult(executeAbilityProgram(directPowerActionPrompt, {
        matchState: ctx.matchState,
        playerId: ctx.playerId,
        now: ctx.now,
        sourceId: 'astroknights_walking_carpet',
        sourceMinionUid: source.uid,
        baseIndex: ctx.baseIndex,
        actions,
    }));
}

function hiddenBaseOnTurnStart(ctx: any): SmashUpEvent[] {
    const baseIndex = ctx.sourceBaseIndex as number | undefined;
    const playerId = ctx.sourceControllerId as PlayerId | undefined;
    if (baseIndex === undefined || !playerId) return [];
    const base = ctx.state.bases[baseIndex];
    if (!base?.minions.some((minion: MinionOnBase) => minion.controller === playerId)) return [];
    return buildStandardDrawEvents(ctx.state, playerId, 1, ctx.random, ctx.now);
}

const ALIEN_GURU_USED_TURN_META = 'astroknightsAlienGuruUsedTurn';

type AlienGuruContext = PromptContext<{
    sourceBaseIndex: number;
    sourceMinionUid: string;
    candidates: Array<{ uid: string; defId: string; baseIndex: number; label: string }>;
}>;

const alienGuruChooseMinionPrompt = createPromptProgram<AlienGuruContext>({
    sourceId: 'astroknights_alien_guru_choose_minion',
    buildInteraction: context => createAbilityRuntimeSimpleChoice(
        `astroknights_alien_guru_choose_minion_${context.sourceMinionUid}_${context.now}`,
        context.playerId,
        '外星导师：选择放置 +1 力量标记的随从',
        [
            createSkipOption('不放置力量标记', 'ui.astroknights_alien_guru_skip'),
            ...context.candidates.map(minion => ({
                id: minion.uid,
                label: minion.label,
                displayMode: 'card' as const,
                value: { minionDefId: minion.defId, minionUid: minion.uid },
                _source: 'field' as const,
            })),
        ],
        {
            sourceId: 'astroknights_alien_guru_choose_minion',
            targetType: 'minion',
            titleKey: 'ui.astroknights_alien_guru_title',
            autoResolveIfSingle: false,
            responseValidationMode: 'live',
        },
    ),
    onResolve: ({ context, state, value, timestamp }) => {
        if (isSkip(value)) return { events: [] };
        const minionUid = (value as { minionUid?: string } | undefined)?.minionUid;
        const candidate = context.candidates.find(minion => minion.uid === minionUid);
        const source = state.core.bases[context.sourceBaseIndex]?.minions.find(minion => minion.uid === context.sourceMinionUid && minion.controller === context.playerId);
        const target = candidate && state.core.bases[candidate.baseIndex]?.minions.find(minion => minion.uid === candidate.uid);
        if (!source || !target || Number(source.metadata?.[ALIEN_GURU_USED_TURN_META] ?? -1) === state.core.turnNumber) return { events: [] };
        return {
            events: [
                buildMinionMetadataUpdatedEvent(source.uid, context.sourceBaseIndex, {
                    [ALIEN_GURU_USED_TURN_META]: state.core.turnNumber,
                }, 'astroknights_alien_guru_once_per_turn', timestamp),
                addPowerCounter(target.uid, candidate.baseIndex, 1, 'astroknights_alien_guru', timestamp, {
                    sourcePlayerId: context.playerId,
                    sourceDefId: 'astroknights_alien_guru',
                    sourceControllerId: context.playerId,
                    sourceBaseIndex: context.sourceBaseIndex,
                }),
            ],
        };
    },
});

function alienGuruCandidates(ctx: TriggerContext): AlienGuruContext['candidates'] {
    // 其他派系的即时加力按实际行动事件识别，避免用卡名穷举，也避免重复处理已有出牌触发。
    if (ctx.timing === 'onMinionAffected') {
        const event = ctx.affectEvent;
        if (!event || (event.type !== SU_EVENTS.TEMP_POWER_ADDED && event.type !== SU_EVENTS.PERMANENT_POWER_ADDED)
            || event.payload.amount <= 0) return [];
        const origin = readActionEffectOrigin(event);
        if (!origin || origin.playerId !== ctx.sourceControllerId || isDirectPowerAction(origin.defId)) return [];
        if (event.payload.sourceDefId && event.payload.sourceDefId !== origin.defId) return [];
        const target = findMinionOnBases(ctx.state, event.payload.minionUid);
        if (!target) return [];
        const { uid, defId } = target.minion;
        return [{ uid, defId, baseIndex: target.baseIndex, label: getCardDef(defId)?.name ?? defId }];
    }
    const baseIndex = ctx.actionTargetType === 'minion'
        ? ctx.state.bases.findIndex(base => base.minions.some(minion => minion.uid === ctx.actionTargetMinionUid))
        : ctx.actionTargetType === 'base'
            ? ctx.actionTargetBaseIndex
            : undefined;
    if (baseIndex === undefined || baseIndex < 0) return [];
    const base = ctx.state.bases[baseIndex];
    const candidates = ctx.actionTargetType === 'minion'
        ? base?.minions.filter(minion => minion.uid === ctx.actionTargetMinionUid && minion.controller === ctx.playerId) ?? []
        : base?.minions.filter(minion => minion.controller === ctx.playerId) ?? [];
    return candidates.map(minion => ({
        uid: minion.uid,
        defId: minion.defId,
        baseIndex,
        label: getCardDef(minion.defId)?.name ?? minion.defId,
    }));
}

function canTriggerAlienGuru(ctx: TriggerContext): boolean {
    if (!ctx.sourceControllerId || ctx.sourceControllerId !== ctx.playerId || (ctx.timing !== 'onMinionAffected' && !isDirectPowerAction(ctx.triggerCardDefId))) return false;
    if (!ctx.sourceCardUid || ctx.sourceBaseIndex === undefined) return false;
    const source = ctx.state.bases[ctx.sourceBaseIndex]?.minions.find(minion => minion.uid === ctx.sourceCardUid);
    if (!source || Number(source.metadata?.[ALIEN_GURU_USED_TURN_META] ?? -1) === ctx.state.turnNumber) return false;
    return alienGuruCandidates(ctx).length > 0;
}

function alienGuruOnActionPlayed(ctx: TriggerContext): TriggerResult {
    if (!canTriggerAlienGuru(ctx) || !ctx.sourceCardUid || ctx.sourceBaseIndex === undefined) return { events: [] };
    const candidates = alienGuruCandidates(ctx);
    if (candidates.length === 0 || !ctx.matchState) return { events: [] };
    const prompt = executeAbilityProgram(alienGuruChooseMinionPrompt, {
        matchState: ctx.matchState,
        playerId: ctx.playerId,
        now: ctx.now,
        sourceBaseIndex: ctx.sourceBaseIndex,
        sourceMinionUid: ctx.sourceCardUid,
        candidates,
    });
    return { events: prompt.events, matchState: prompt.matchState };
}

const afterGiveControlCommittedProgram = createEffectProgram<AfterGiveControlContext, SmashUpCore, SmashUpEvent>(
    (context) => {
        const events: SmashUpEvent[] = [];
        if (context.afterGive === 'draw2_extra_minion') {
            events.push(...buildStandardDrawEvents(context.matchState.core, context.playerId, 2, context.random, context.now));
            events.push(grantContextualExtraMinion({ playerId: context.playerId, now: context.now, matchState: context.matchState }, context.sourceId));
        }
        if (context.afterGive === 'draw1_extra_action') {
            events.push(...buildStandardDrawEvents(context.matchState.core, context.playerId, 1, context.random, context.now));
            events.push(grantContextualExtraAction({ playerId: context.playerId, now: context.now, matchState: context.matchState }, context.sourceId));
        }
        if (context.afterGive === 'extra_minion') {
            events.push(grantContextualExtraMinion({ playerId: context.playerId, now: context.now, matchState: context.matchState }, context.sourceId));
        }
        return { events };
    },
);

const drawAfterCommittedEventsProgram = createEffectProgram<DrawAfterCommittedEventsContext, SmashUpCore, SmashUpEvent>(
    (context) => ({
        events: buildStandardDrawEvents(
            context.matchState.core,
            context.playerId,
            context.drawCount,
            context.random,
            context.now,
        ),
    }),
);

const giveControlPrompt = createPromptProgram<PromptContext<{ sourceId: string; minionUid: string; baseIndex: number; afterGive: GiveControlAfterGiveMode }>>({
    sourceId: 'ignobles_give_control',
    interactionSourceIds: ['ignobles_repaying_debts', 'ignobles_aunt_of_drakes', 'ignobles_sneaky_squire', 'ignobles_betrothed'],
    buildInteraction: context => {
        const options = Object.keys(context.matchState.core.players)
            .filter(playerId => playerId !== context.playerId)
            .map(playerId => ({
                id: playerId,
                label: playerId,
                value: { playerId },
                _source: 'player' as const,
            }));
        return createAbilityRuntimeSimpleChoice(
            `${context.sourceId}_${context.now}`,
            context.playerId,
            context.sourceId,
            [createSkipOption(), ...options],
            {
                sourceId: context.sourceId,
                targetType: 'player',
                autoResolveIfSingle: false,
                responseValidationMode: 'live',
            },
        );
    },
    onResolve: (args) => {
        const { context, state, value, timestamp } = args;
        if (isSkip(value)) return { events: [] };
        const targetPlayerId = (value as { playerId?: PlayerId } | undefined)?.playerId;
        const minion = state.core.bases[context.baseIndex]?.minions.find(candidate => candidate.uid === context.minionUid);
        if (!targetPlayerId || !minion || minion.controller !== context.playerId) return { events: [] };
        const control = controlChangeEvent({
            minion,
            baseIndex: context.baseIndex,
            toControllerId: targetPlayerId,
            sourcePlayerId: context.playerId,
            sourceDefId: context.sourceId,
            reason: context.sourceId,
            now: timestamp,
        });
        if (context.afterGive === 'none') {
            return { events: [control] };
        }
        return {
            events: [control],
            continuation: createAbilityRuntimeContinuation({
                matchState: state,
                playerId: context.playerId,
                now: timestamp,
                sourceId: context.sourceId,
                afterGive: context.afterGive,
                random: args.random,
            } satisfies AfterGiveControlContext, afterGiveControlCommittedProgram),
        };
    },
});

const takeControlOwnedPrompt = createPromptProgram<TakeControlOwnedContext>({
    sourceId: 'ignobles_take_control_owned',
    interactionSourceIds: ['ignobles_activate_the_spy', 'ignobles_inevitable_betrayal', 'ignobles_foot_of_the_king'],
    buildInteraction: context => createAbilityRuntimeSimpleChoice(
        `${context.sourceId}_${context.now}`,
        context.playerId,
        context.sourceId,
        buildMinionTargetOptions(context.candidates, {
            state: context.matchState.core,
            sourcePlayerId: context.playerId,
            sourceDefId: context.sourceId,
            sourceKind: 'action',
            effectType: 'control',
        }),
        {
            sourceId: context.sourceId,
            targetType: 'minion',
            autoResolveIfSingle: false,
            responseValidationMode: 'live',
        },
    ),
    onResolve: ({ context, state, value, timestamp }) => {
        const selected = value as MinionChoice | undefined;
        if (!selected?.minionUid || selected.baseIndex === undefined) return { events: [] };
        const candidate = context.candidates.find(entry =>
            entry.uid === selected.minionUid
            && entry.baseIndex === selected.baseIndex);
        if (!candidate) return { events: [] };
        return {
            events: buildTakeControlOwnedEvents(
                state.core,
                context.playerId,
                context.sourceId,
                selected,
                timestamp,
                context.afterTake ?? 'none',
                state,
            ),
        };
    },
});

const chooseGiveControlMinion = createPromptProgram<PromptContext<{ sourceId: string; afterGive: GiveControlAfterGiveMode }>>({
    sourceId: 'ignobles_choose_give_minion',
    buildInteraction: context => createAbilityRuntimeSimpleChoice(
        `ignobles_choose_give_minion_${context.now}`, context.playerId, '选择要交出控制权的随从',
        buildMinionTargetOptions(getAllMinionCandidates(context.matchState.core, m => m.controller === context.playerId), {
            state: context.matchState.core, sourcePlayerId: context.playerId, sourceDefId: context.sourceId, effectType: 'control',
        }),
        { sourceId: 'ignobles_choose_give_minion', titleKey: 'ui.ignobles_choose_give_minion', targetType: 'minion',
            autoResolveIfSingle: false, responseValidationMode: 'live' },
    ),
    onResolve: ({ context, state, value, timestamp }) => {
        const uid = (value as MinionChoice | undefined)?.minionUid;
        const target = uid && findMinionOnBases(state.core, uid);
        if (!target || target.minion.controller !== context.playerId) return { events: [] };
        return {
            events: [],
            continuation: createAbilityRuntimeContinuation({
                ...context, matchState: state, now: timestamp, minionUid: target.minion.uid, baseIndex: target.baseIndex,
            }, giveControlPrompt),
        };
    },
});

function giveControlAbility(ctx: AbilityContext, sourceId: string, afterGive: GiveControlAfterGiveMode): AbilityResult {
    const selfOnly = sourceId === 'ignobles_sneaky_squire' || sourceId === 'ignobles_betrothed';
    const uid = selfOnly ? ctx.cardUid : ctx.targetMinionUid;
    if (!uid) {
        if (!ctx.state.bases.some(base => base.minions.some(m => m.controller === ctx.playerId))) return { events: [] };
        return runtimeToAbilityResult(executeAbilityProgram(chooseGiveControlMinion, {
            matchState: ctx.matchState, playerId: ctx.playerId, now: ctx.now, sourceId, afterGive,
        }));
    }
    const selected = findMinionOnBases(ctx.state, uid);
    if (!selected || selected.minion.controller !== ctx.playerId) return { events: [] };
    return runtimeToAbilityResult(executeAbilityProgram(giveControlPrompt, {
        matchState: ctx.matchState,
        playerId: ctx.playerId,
        now: ctx.now,
        sourceId,
        minionUid: selected.minion.uid,
        baseIndex: selected.baseIndex,
        afterGive,
    }));
}

function repayingDebts(ctx: AbilityContext): AbilityResult {
    return giveControlAbility(ctx, 'ignobles_repaying_debts', 'draw2_extra_minion');
}

function auntOfDrakes(ctx: AbilityContext): AbilityResult {
    return giveControlAbility(ctx, 'ignobles_aunt_of_drakes', 'draw1_extra_action');
}

function sneakySquire(ctx: AbilityContext): AbilityResult {
    return giveControlAbility(ctx, 'ignobles_sneaky_squire', 'extra_minion');
}

function betrothed(ctx: AbilityContext): AbilityResult {
    return giveControlAbility(ctx, 'ignobles_betrothed', 'none');
}

function takeControlOwned(
    ctx: AbilityContext,
    sourceId: string,
    baseOnly = false,
    afterTake: TakeControlAfterMode = 'none',
): AbilityResult {
    const candidates = getOwnedControlCandidates(ctx.state, ctx.playerId, baseOnly, ctx.baseIndex);
    if (candidates.length === 0) {
        return {
            events: [
                buildAbilityFeedback(ctx.playerId, 'feedback.no_valid_target', ctx.now),
                ...(afterTake === 'extra_action' ? [grantContextualExtraAction(ctx, sourceId)] : []),
            ],
        };
    }
    if (!ctx.matchState) return { events: [] };
    return runtimeToAbilityResult(executeAbilityProgram(takeControlOwnedPrompt, {
        matchState: ctx.matchState,
        playerId: ctx.playerId,
        now: ctx.now,
        sourceId,
        candidates,
        afterTake,
    }));
}

function activateTheSpy(ctx: AbilityContext): AbilityResult {
    return takeControlOwned(ctx, 'ignobles_activate_the_spy', false, 'extra_action');
}

function bannerCall(ctx: AbilityContext): AbilityResult {
    const events = ctx.state.bases.flatMap((base, baseIndex) =>
        base.minions
            .filter(minion => minion.owner === ctx.playerId && minion.controller !== ctx.playerId)
            .map(minion => controlChangeEvent({
                minion,
                baseIndex,
                toControllerId: ctx.playerId,
                sourcePlayerId: ctx.playerId,
                sourceDefId: 'ignobles_banner_call',
                reason: 'ignobles_banner_call',
                now: ctx.now,
            })),
    );
    return { events };
}

function inevitableBetrayal(ctx: AbilityContext): AbilityResult {
    return takeControlOwned(ctx, 'ignobles_inevitable_betrayal', true);
}

function fateOfTheFavorites(ctx: AbilityContext): AbilityResult {
    return eachOwnerMinionChoice(ctx, 'ignobles_fate_of_the_favorites', 'destroy', 'owner');
}

function outOfSight(ctx: AbilityContext): AbilityResult {
    return eachOwnerMinionChoice(ctx, 'ignobles_out_of_sight', 'return', 'owner');
}

function redBirthdayPartyEvents(
    state: SmashUpCore,
    playerId: PlayerId,
    selected: { minion: MinionOnBase; baseIndex: number },
    now: number,
): SmashUpEvent[] {
    const targetPower = getMinionPower(state, selected.minion, selected.baseIndex);
    return state.bases[selected.baseIndex].minions
        .filter(minion => minion.uid === selected.minion.uid || getMinionPower(state, minion, selected.baseIndex) < targetPower)
        .flatMap(minion => buildValidatedDestroyEvents(state, {
            minionUid: minion.uid,
            minionDefId: minion.defId,
            fromBaseIndex: selected.baseIndex,
            destroyerId: playerId,
            reason: 'ignobles_red_birthday_party',
            now,
            sourcePlayerId: playerId,
            sourceDefId: 'ignobles_red_birthday_party',
            sourceControllerId: playerId,
            sourceBaseIndex: selected.baseIndex,
            sourceKind: 'action',
        }));
}

function redBirthdayParty(ctx: AbilityContext): AbilityResult {
    const target = ctx.targetMinionUid ? findMinionOnBases(ctx.state, ctx.targetMinionUid) : undefined;
    if (target) {
        return target.minion.owner === ctx.playerId
            ? { events: redBirthdayPartyEvents(ctx.state, ctx.playerId, target, ctx.now) }
            : { events: [] };
    }
    const candidates = getAllMinionCandidates(ctx.state, minion => minion.owner === ctx.playerId);
    if (candidates.length === 0) return { events: [] };
    if (ctx.matchState) {
        return runtimeToAbilityResult(executeAbilityProgram(redBirthdayPartyTargetPrompt, {
            matchState: ctx.matchState,
            playerId: ctx.playerId,
            now: ctx.now,
            sourceId: 'ignobles_red_birthday_party',
            candidates,
        }));
    }
    return { events: [] };
}

type ExchangeContext = PromptContext<{ ownUid: string }>;

function exchangeTargets({ matchState: { core }, playerId, ownUid }: ExchangeContext) {
    const own = findMinionOnBases(core, ownUid);
    if (!own || own.minion.controller !== playerId) return [];
    const limit = getMinionPower(core, own.minion, own.baseIndex);
    return buildMinionTargetOptions(
        getAllMinionCandidates(core, m => m.controller !== playerId)
            .filter(candidate => {
                const target = findMinionOnBases(core, candidate.uid);
                return target && getMinionPower(core, target.minion, target.baseIndex) <= limit;
            }),
        { state: core, sourcePlayerId: playerId, sourceDefId: 'ignobles_hostage_exchange', effectType: 'control' },
    );
}

const hostageExchangePrompt = createPromptProgram<ExchangeContext>({
    sourceId: 'ignobles_hostage_exchange',
    buildInteraction: context => createAbilityRuntimeSimpleChoice(
        `ignobles_hostage_exchange_${context.now}`, context.playerId, '选择要交换的对手随从',
        exchangeTargets(context),
        { sourceId: 'ignobles_hostage_exchange', titleKey: 'ui.ignobles_hostage_exchange', targetType: 'minion',
            autoResolveIfSingle: false, responseValidationMode: 'live' },
    ),
    onResolve: ({ context, state, value, timestamp }) => {
        const uid = (value as MinionChoice | undefined)?.minionUid;
        if (!uid || !exchangeTargets({ ...context, matchState: state }).some(option => option.value.minionUid === uid)) return { events: [] };
        const own = findMinionOnBases(state.core, context.ownUid);
        const target = findMinionOnBases(state.core, uid);
        if (!own || !target) return { events: [] };
        const source = { sourcePlayerId: context.playerId, sourceDefId: 'ignobles_hostage_exchange',
            reason: 'ignobles_hostage_exchange', now: timestamp };
        return { events: [
            controlChangeEvent({ ...source, minion: own.minion, baseIndex: own.baseIndex, toControllerId: target.minion.controller }),
            controlChangeEvent({ ...source, minion: target.minion, baseIndex: target.baseIndex, toControllerId: context.playerId }),
        ] };
    },
});

function hostageExchange(ctx: AbilityContext): AbilityResult {
    if (!ctx.targetMinionUid) return { events: [] };
    const context = { matchState: ctx.matchState, playerId: ctx.playerId, now: ctx.now, ownUid: ctx.targetMinionUid };
    if (!exchangeTargets(context).length) return { events: [] };
    return runtimeToAbilityResult(executeAbilityProgram(hostageExchangePrompt, context));
}

function footOfTheKing(ctx: TriggerContext): SmashUpEvent[] | TriggerResult {
    const playerId = ctx.sourceControllerId as PlayerId | undefined;
    if (!playerId) return [];
    const candidates = getOwnedControlCandidates(ctx.state, playerId);
    if (candidates.length === 0) return [];
    if (!ctx.matchState) return [];
    const result = executeAbilityProgram(takeControlOwnedPrompt, {
        matchState: ctx.matchState,
        playerId,
        now: ctx.now,
        sourceId: 'ignobles_foot_of_the_king',
        candidates,
    });
    return { events: result.events, matchState: result.matchState };
}

function canTriggerFootOfTheKing(ctx: TriggerContext): boolean {
    const playerId = ctx.sourceControllerId as PlayerId | undefined;
    return !!ctx.matchState
        && !!playerId
        && getOwnedControlCandidates(ctx.state, playerId).length > 0;
}

function starReturn(ctx: AbilityContext, sourceId: StarReturnSourceId, extraMinionAfterReturn = false): AbilityResult {
    const reactionWindow = ctx.matchState ? getSmashUpReactionWindowContext(ctx.matchState) : undefined;
    const restrictToBaseIndex = sourceId === 'star_roamers_port_me_up' && reactionWindow?.windowType === 'afterScoring'
        ? reactionWindow.sourceBaseIndex ?? ctx.baseIndex
        : undefined;
    const candidates = getAllMinionCandidates(ctx.state, (minion, baseIndex) =>
        minion.controller === ctx.playerId
        && (restrictToBaseIndex === undefined || baseIndex === restrictToBaseIndex));
    const target = ctx.targetMinionUid ? findMinionOnBases(ctx.state, ctx.targetMinionUid) : undefined;
    if (target) {
        if (target.minion.controller !== ctx.playerId) return { events: [] };
        if (restrictToBaseIndex !== undefined && target.baseIndex !== restrictToBaseIndex) return { events: [] };
        const events = buildStarReturnEvents(ctx.state, ctx.playerId, target, sourceId, ctx.cardUid, ctx.now);
        return {
            events: extraMinionAfterReturn
                ? [...events, grantContextualExtraMinion(ctx, sourceId)]
                : events,
        };
    }
    if (ctx.matchState && candidates.length > 0) {
        return runtimeToAbilityResult(executeAbilityProgram(starRoamersReturnMinionPrompt, {
            matchState: ctx.matchState,
            playerId: ctx.playerId,
            now: ctx.now,
            sourceId,
            sourceCardUid: ctx.cardUid,
            sourceBaseIndex: ctx.baseIndex,
            candidates,
            ...(extraMinionAfterReturn ? { extraMinionAfterReturn: true } : {}),
            ...(restrictToBaseIndex !== undefined ? { restrictToBaseIndex } : {}),
        }));
    }
    return { events: [] };
}

function portMeUp(ctx: AbilityContext): AbilityResult {
    return starReturn(ctx, 'star_roamers_port_me_up');
}

function teleportOverflow(ctx: AbilityContext): AbilityResult {
    return starReturn(ctx, 'star_roamers_teleport_overflow', true);
}

function massTeleport(ctx: AbilityContext): AbilityResult {
    return eachOwnerMinionChoice(ctx, 'star_roamers_mass_teleport', 'return', 'controller');
}

function teleportError(ctx: AbilityContext): AbilityResult {
    const target = ctx.targetMinionUid ? findMinionOnBases(ctx.state, ctx.targetMinionUid) : undefined;
    if (!target) return { events: [] };
    const destinations = ctx.state.bases.map((_base, index) => index).filter(index => index !== target.baseIndex);
    if (destinations.length === 0) return { events: [] };
    const toBaseIndex = destinations[ctx.random.range(0, destinations.length - 1)] ?? destinations[0];
    return {
        events: buildValidatedMoveEvents(ctx.state, {
            minionUid: target.minion.uid,
            minionDefId: target.minion.defId,
            fromBaseIndex: target.baseIndex,
            toBaseIndex,
            reason: 'star_roamers_teleport_error',
            now: ctx.now,
            sourcePlayerId: ctx.playerId,
            sourceDefId: 'star_roamers_teleport_error',
            sourceControllerId: ctx.playerId,
            sourceBaseIndex: target.baseIndex,
            sourceKind: 'action',
        }),
    };
}

const chooseDestBasePrompt = createPromptProgram<PromptContext<{ sourceId: string; minions: Array<{ minionUid: string; minionDefId: string; fromBaseIndex: number }> }>>({
    sourceId: 'cease_and_desist_choose_dest_base',
    interactionSourceIds: ['star_roamers_hyperspeed_10', 'changerbots_huffie', 'changerbots_passengers'],
    buildInteraction: context => createAbilityRuntimeSimpleChoice(
        `${context.sourceId}_${context.now}`,
        context.playerId,
        context.sourceId,
        buildBaseTargetOptions(
            context.matchState.core.bases
                .map((_base, baseIndex) => ({ baseIndex, label: getCardDef(context.matchState.core.bases[baseIndex].defId)?.name ?? context.matchState.core.bases[baseIndex].defId }))
                .filter(base => !context.minions.some(minion => minion.fromBaseIndex === base.baseIndex)),
            context.matchState.core,
        ),
        {
            sourceId: context.sourceId,
            targetType: 'base',
            responseValidationMode: 'live',
        },
    ),
    onResolve: ({ context, state, value, timestamp }) => {
        const baseIndex = (value as BaseChoice | undefined)?.baseIndex;
        if (baseIndex === undefined || !state.core.bases[baseIndex]) return { events: [] };
        return {
            events: context.minions.flatMap(minion => {
                if (minion.fromBaseIndex === baseIndex) return [];
                return buildValidatedMoveEvents(state.core, {
                    minionUid: minion.minionUid,
                    minionDefId: minion.minionDefId,
                    fromBaseIndex: minion.fromBaseIndex,
                    toBaseIndex: baseIndex,
                    reason: context.sourceId,
                    now: timestamp,
                    sourcePlayerId: context.playerId,
                    sourceDefId: context.sourceId,
                    sourceControllerId: context.playerId,
                    sourceBaseIndex: minion.fromBaseIndex,
                    sourceKind: 'action',
                });
            }),
        };
    },
});

const starRoamersReturnReplacementPrompt = createPromptProgram<PromptContext<{
        sourceId: 'star_roamers_whiplash_maneuver' | 'star_roamers_ships_engineer';
        sourceBaseIndex: number;
        sourceCardUid?: string;
        returnEvent: SmashUpEvent;
        minionUid: string;
        minionDefId: string;
        fromBaseIndex: number;
        destinationBaseIndex?: number;
    }>>({
    sourceId: 'star_roamers_return_replacement',
    interactionSourceIds: ['star_roamers_whiplash_maneuver', 'star_roamers_ships_engineer'],
    buildInteraction: context => createAbilityRuntimeSimpleChoice(
        `${context.sourceId}_${context.minionUid}_${context.now}`,
        context.playerId,
        context.sourceId,
        [
            createSkipOption(),
            ...(context.sourceId === 'star_roamers_ships_engineer'
                ? buildBaseTargetOptions(
                    context.matchState.core.bases
                        .map((base, baseIndex) => ({
                            baseIndex,
                            baseDefId: base.defId,
                            label: getCardDef(base.defId)?.name ?? base.defId,
                        }))
                        .filter(base => base.baseIndex !== context.fromBaseIndex),
                    context.matchState.core,
                ).map(option => ({
                    ...option,
                    id: `replace-${option.id}`,
                    label: `改为移动到 ${option.label}`,
                    value: {
                        replace: true,
                        targetBaseIndex: option.value.baseIndex,
                    } satisfies ReturnReplacementChoice,
                    displayMode: 'button' as const,
                }))
                : [{
                    id: 'replace',
                    label: '改为移动到这里',
                    labelKey: 'ui.star_roamers_return_replacement_move_option',
                    value: {
                        replace: true,
                        targetBaseIndex: context.destinationBaseIndex,
                    } satisfies ReturnReplacementChoice,
                    displayMode: 'button' as const,
                }]),
        ],
        {
            sourceId: context.sourceId,
            targetType: context.sourceId === 'star_roamers_ships_engineer' ? 'base' : 'generic',
            responseValidationMode: 'live',
        },
    ),
    onResolve: ({ context, state, value, timestamp }) => {
        const choice = value as ReturnReplacementChoice | undefined;
        if (!choice?.replace || choice.skip) {
            return {
                events: [{
                    ...context.returnEvent,
                    payload: {
                        ...(context.returnEvent as any).payload,
                        skipReturnReplacement: true,
                    },
                } as SmashUpEvent],
            };
        }
        const fromBase = state.core.bases[context.fromBaseIndex];
        if (!fromBase?.minions.some(minion => minion.uid === context.minionUid)) {
            return { events: [] };
        }
        const toBaseIndex = choice.targetBaseIndex ?? context.destinationBaseIndex;
        if (toBaseIndex === undefined || toBaseIndex === context.fromBaseIndex) {
            return { events: [] };
        }
        return {
            events: buildValidatedMoveEvents(state.core, {
                minionUid: context.minionUid,
                minionDefId: context.minionDefId,
                fromBaseIndex: context.fromBaseIndex,
                toBaseIndex,
                reason: context.sourceId,
                now: timestamp,
                sourcePlayerId: context.playerId,
                sourceCardUid: context.sourceCardUid,
                sourceDefId: context.sourceId,
                sourceControllerId: context.playerId,
                sourceBaseIndex: context.sourceBaseIndex,
                sourceKind: context.sourceId === 'star_roamers_whiplash_maneuver' ? 'action' : 'nonAction',
            }),
        };
    },
});

function buildStarRoamersReturnReplacement(ctx: TriggerContext, sourceId: 'star_roamers_whiplash_maneuver' | 'star_roamers_ships_engineer'): AbilityResult {
    if (!ctx.matchState || ctx.triggerMinionUid === undefined || ctx.triggerMinionDefId === undefined) return { events: [] };
    if (ctx.baseIndex === undefined) return { events: [] };
    const returnEvent = ctx.affectEvent as SmashUpEvent | undefined;
    if (!returnEvent || returnEvent.type !== SU_EVENTS.MINION_RETURNED) return { events: [] };
    const sourceBaseIndex = ctx.sourceBaseIndex ?? ctx.baseIndex;
    const destinationBaseIndex = sourceId === 'star_roamers_whiplash_maneuver'
        ? ctx.sourceBaseIndex
        : undefined;
    if (sourceId === 'star_roamers_whiplash_maneuver'
        && (destinationBaseIndex === undefined || destinationBaseIndex === ctx.baseIndex)) return { events: [] };
    if (sourceId === 'star_roamers_ships_engineer'
        && !ctx.state.bases.some((_base, baseIndex) => baseIndex !== ctx.baseIndex)) return { events: [] };
    return runtimeToAbilityResult(executeAbilityProgram(starRoamersReturnReplacementPrompt, {
        matchState: ctx.matchState,
        playerId: ctx.sourceControllerId ?? ctx.playerId,
        now: ctx.now,
        sourceId,
        sourceBaseIndex,
        sourceCardUid: ctx.sourceCardUid,
        returnEvent,
        minionUid: ctx.triggerMinionUid,
        minionDefId: ctx.triggerMinionDefId,
        fromBaseIndex: ctx.baseIndex,
        destinationBaseIndex,
    }));
}

function hyperspeed10(ctx: AbilityContext): AbilityResult {
    const baseIndex = ctx.targetBaseIndex ?? ctx.baseIndex;
    const base = ctx.state.bases[baseIndex];
    if (!base || base.minions.length === 0 || ctx.state.bases.length < 2) return { events: [] };
    return runtimeToAbilityResult(executeAbilityProgram(chooseDestBasePrompt, {
        matchState: ctx.matchState,
        playerId: ctx.playerId,
        now: ctx.now,
        sourceId: 'star_roamers_hyperspeed_10',
        minions: base.minions.map(minion => ({
            minionUid: minion.uid,
            minionDefId: minion.defId,
            fromBaseIndex: baseIndex,
        })),
    }));
}

function shipsCaptain(ctx: AbilityContext): AbilityResult {
    const player = ctx.state.players[ctx.playerId];
    if (!player) return { events: [] };
    const minions = player.deck.filter(card => card.type === 'minion');
    if (!ctx.matchState) return { events: [] };
    if (minions.length > 0 && ctx.matchState) {
        return runtimeToAbilityResult(executeAbilityProgram(shipsCaptainPrompt, {
            matchState: ctx.matchState,
            playerId: ctx.playerId,
            now: ctx.now,
            baseIndex: ctx.baseIndex,
        }));
    }
    return { events: [inspectDeck(ctx.playerId, ctx.playerId, player.deck.length, 'star_roamers_ships_captain', ctx.now)] };
}

function scienceOfficerEvents(
    state: SmashUpCore,
    playerId: PlayerId,
    selected: { minion: MinionOnBase; baseIndex: number },
    now: number,
    matchState?: MatchState<SmashUpCore>,
): SmashUpEvent[] {
    return [
        ...buildValidatedReturnEvents(state, {
            minionUid: selected.minion.uid,
            minionDefId: selected.minion.defId,
            fromBaseIndex: selected.baseIndex,
            toPlayerId: selected.minion.owner,
            reason: 'star_roamers_science_officer',
            now,
            sourcePlayerId: playerId,
            sourceDefId: 'star_roamers_science_officer',
            sourceControllerId: playerId,
            sourceBaseIndex: selected.baseIndex,
            sourceKind: 'nonAction',
        }),
        grantContextualExtraMinion({ playerId, now, matchState }, 'star_roamers_science_officer'),
    ];
}

function scienceOfficer(ctx: AbilityContext): AbilityResult {
    const direct = ctx.targetMinionUid ? findMinionOnBases(ctx.state, ctx.targetMinionUid) : undefined;
    if (direct) {
        return direct.minion.controller === ctx.playerId && getMinionPower(ctx.state, direct.minion, direct.baseIndex) <= 4
            ? { events: scienceOfficerEvents(ctx.state, ctx.playerId, direct, ctx.now, ctx.matchState) }
            : { events: [] };
    }
    const candidates = getAllMinionCandidates(ctx.state, (minion, baseIndex) =>
        minion.controller === ctx.playerId && getMinionPower(ctx.state, minion, baseIndex) <= 4);
    if (candidates.length === 0) return { events: [] };
    if (ctx.matchState) {
        return runtimeToAbilityResult(executeAbilityProgram(scienceOfficerTargetPrompt, {
            matchState: ctx.matchState,
            playerId: ctx.playerId,
            now: ctx.now,
            sourceId: 'star_roamers_science_officer',
            candidates,
        }));
    }
    return { events: [] };
}

function weirdNewWorlds(ctx: AbilityContext): AbilityResult {
    const newBaseDefId = ctx.state.baseDeck[0];
    if (!newBaseDefId) return { events: [] };
    return {
        events: [{
            type: SU_EVENTS.BASE_REPLACED,
            payload: {
                baseIndex: ctx.state.bases.length,
                oldBaseDefId: '',
                newBaseDefId,
                allowMissingFromBaseDeck: false,
            },
            timestamp: ctx.now,
        } as BaseReplacedEvent, grantContextualExtraMinion(ctx, 'star_roamers_weird_new_worlds', ctx.state.bases.length)],
    };
}

function medicalOfficerOnReturn(ctx: any): SmashUpEvent[] {
    const controllerId = ctx.sourceControllerId as PlayerId | undefined;
    if (!controllerId || !ctx.triggerMinionUid || ctx.playerId !== controllerId) return [];
    return buildStandardDrawEvents(ctx.state, controllerId, 1, ctx.random, ctx.now);
}

function formMergacon(ctx: AbilityContext): AbilityResult {
    const baseIndex = ctx.targetBaseIndex ?? ctx.baseIndex;
    return {
        events: ownMinionsAtBase(ctx.state, ctx.playerId, baseIndex)
            .map(minion => addTempPower(minion.uid, baseIndex, 1, 'changerbots_form_mergacon', ctx.now, {
                sourcePlayerId: ctx.playerId,
                sourceDefId: 'changerbots_form_mergacon',
                sourceControllerId: ctx.playerId,
                sourceBaseIndex: baseIndex,
            })),
    };
}

function changeIntoAGun(ctx: AbilityContext): AbilityResult {
    const host = ctx.targetMinionUid ? findMinionOnBases(ctx.state, ctx.targetMinionUid) : undefined;
    const selectedHost = host ?? findMinionOnBases(ctx.state, ctx.cardUid);
    if (!selectedHost || selectedHost.minion.controller !== ctx.playerId) return { events: [] };
    const candidates = getAllMinionCandidates(ctx.state, (minion, baseIndex) =>
        baseIndex === selectedHost.baseIndex
        && minion.uid !== selectedHost.minion.uid
        && getMinionPower(ctx.state, minion, baseIndex) <= 4);
    if (ctx.matchState && candidates.length > 0) {
        const result = executeAbilityProgram(changeIntoAGunVictimPrompt, {
            matchState: ctx.matchState,
            playerId: ctx.playerId,
            now: ctx.now,
            sourceId: 'changerbots_change_into_a_gun',
            candidates,
            hostUid: selectedHost.minion.uid,
            hostBaseIndex: selectedHost.baseIndex,
        });
        return {
            events: result.events,
            ...(result.matchState ? { matchState: result.matchState } : {}),
        };
    }
    return { events: [] };
}

function changeIntoAGunTurnStart(ctx: TriggerContext): SmashUpEvent[] {
    if (!ctx.sourceCardUid) return [];
    return buildValidatedOngoingDetachEvents(ctx.state, {
        cardUid: ctx.sourceCardUid,
        defId: 'changerbots_change_into_a_gun',
        reason: 'changerbots_change_into_a_gun_turn_start',
        now: ctx.now,
        expectedLocation: 'minion',
        isDestruction: true,
        sourcePlayerId: ctx.playerId,
        sourceCardUid: ctx.sourceCardUid,
        sourceDefId: 'changerbots_change_into_a_gun',
        sourceControllerId: ctx.sourceControllerId,
        sourceBaseIndex: ctx.sourceBaseIndex,
    });
}

function leaderTwo(ctx: AbilityContext): AbilityResult {
    const candidates = getAllMinionCandidates(ctx.state, minion =>
        minion.controller === ctx.playerId && minion.uid !== ctx.cardUid);
    if (candidates.length === 0) return { events: [] };
    return runtimeToAbilityResult(executeAbilityProgram(chooseAnyMinionPowerPrompt, {
        matchState: ctx.matchState,
        playerId: ctx.playerId,
        now: ctx.now,
        sourceId: 'changerbots_leader_two',
        amount: 2,
        candidates,
    }));
}

function solarshout(ctx: AbilityContext): AbilityResult {
    return {
        events: [
            grantContextualExtraAction(ctx, 'changerbots_solarshout'),
            addTempPower(ctx.cardUid, ctx.baseIndex, -2, 'changerbots_solarshout', ctx.now, {
                sourcePlayerId: ctx.playerId,
                sourceDefId: 'changerbots_solarshout',
                sourceControllerId: ctx.playerId,
                sourceBaseIndex: ctx.baseIndex,
            }),
        ],
    };
}

function huffieLike(ctx: AbilityContext, sourceId: string, minionUid = ctx.cardUid): AbilityResult {
    const located = findMinionOnBases(ctx.state, minionUid);
    if (!located || ctx.state.bases.length <= 1) return { events: [] };
    const prompt = executeAbilityProgram(chooseDestBasePrompt, {
        matchState: ctx.matchState,
        playerId: ctx.playerId,
        now: ctx.now,
        sourceId,
        minions: [{ minionUid: located.minion.uid, minionDefId: located.minion.defId, fromBaseIndex: located.baseIndex }],
    });
    return {
        events: [
            addTempPower(located.minion.uid, located.baseIndex, -1, sourceId, ctx.now, {
                sourcePlayerId: ctx.playerId,
                sourceDefId: sourceId,
                sourceControllerId: ctx.playerId,
                sourceBaseIndex: located.baseIndex,
            }),
            ...prompt.events,
        ],
        ...(prompt.matchState ? { matchState: prompt.matchState } : {}),
    };
}

function huffie(ctx: AbilityContext): AbilityResult {
    return huffieLike(ctx, 'changerbots_huffie');
}

function bruiser(ctx: AbilityContext): AbilityResult {
    const reason = 'changerbots_bruiser';
    const source = { sourcePlayerId: ctx.playerId, sourceDefId: reason, sourceControllerId: ctx.playerId, sourceBaseIndex: ctx.baseIndex };
    return {
        events: [
            addPermanentPower(ctx.cardUid, ctx.baseIndex, 2, reason, ctx.now, {
                ...source, expiresOnTurnNumber: ctx.state.turnNumber + 1, expiresOnPlayerId: ctx.playerId,
            }),
            {
                type: SU_EVENTS.CARD_SUPPRESSED,
                payload: { ...source, cardUid: ctx.cardUid, cardType: 'minion', baseIndex: ctx.baseIndex, suppressorPlayerId: ctx.playerId, reason },
                timestamp: ctx.now,
            },
        ],
    };
}

function theTouch(ctx: AbilityContext): AbilityResult {
    const target = findMinionByAttachedCard(ctx.state, ctx.cardUid);
    if (!target) return { events: [] };
    const reason = 'changerbots_the_touch';
    const source = { sourcePlayerId: ctx.playerId, sourceDefId: reason, sourceControllerId: ctx.playerId, sourceBaseIndex: target.baseIndex };
    return {
        events: [
            addTempPower(target.minion.uid, target.baseIndex, 3, reason, ctx.now, source),
            {
                type: SU_EVENTS.CARDS_SUPPRESSED_UNTIL_TURN_END,
                payload: { ...source, cardUids: [target.minion.uid], baseIndex: target.baseIndex, reason },
                timestamp: ctx.now,
            },
        ],
    };
}

type RollContext = PromptContext<{ destination: number }>;

function rollTargets({ matchState: { core }, playerId, destination }: RollContext) {
    return buildMinionTargetOptions(
        getAllMinionCandidates(core, m => m.controller === playerId).filter(c => c.baseIndex !== destination),
        { state: core, sourcePlayerId: playerId, sourceDefId: 'changerbots_change_up_and_roll_on', effectType: 'move' },
    );
}

const changeUpPrompt = createPromptProgram<RollContext>({
    sourceId: 'changerbots_change_up_and_roll_on',
    buildInteraction: context => {
        const options = rollTargets(context);
        return createAbilityRuntimeSimpleChoice(
            `changerbots_change_up_and_roll_on_${context.now}`, context.playerId, '选择移入计分基地的随从',
            options,
            { sourceId: 'changerbots_change_up_and_roll_on', titleKey: 'ui.changerbots_change_up_and_roll_on', targetType: 'minion',
                multi: { min: 0, max: options.length }, autoResolveIfSingle: false, responseValidationMode: 'live' },
        );
    },
    onResolve: ({ context, state, value, timestamp }) => {
        const choices = (Array.isArray(value) ? value : [value]) as MinionChoice[];
        const selected = new Set(choices.map(c => c?.minionUid));
        const sourceDefId = 'changerbots_change_up_and_roll_on';
        const source = { sourcePlayerId: context.playerId, sourceControllerId: context.playerId, sourceDefId };
        const events: SmashUpEvent[] = [];
        for (const option of rollTargets({ ...context, matchState: state })) {
            const { minionUid, baseIndex } = option.value;
            if (!selected.has(minionUid)) continue;
            const target = findMinionOnBases(state.core, minionUid);
            if (!target) continue;
            const moves = buildValidatedMoveEvents(state.core, {
                sourcePlayerId: source.sourcePlayerId, sourceControllerId: source.sourceControllerId, sourceDefId,
                minionUid, minionDefId: target.minion.defId, fromBaseIndex: baseIndex,
                toBaseIndex: context.destination, reason: sourceDefId, now: timestamp, sourceBaseIndex: baseIndex, sourceKind: 'action',
            });
            events.push(...moves);
            if (moves.some(e => e.type === SU_EVENTS.MINION_MOVED)) {
                events.push(addTempPower(minionUid, context.destination, -1, sourceDefId, timestamp, {
                    ...source, sourceBaseIndex: context.destination,
                }));
            }
        }
        return { events };
    },
});

function changeUpAndRollOn(ctx: AbilityContext): AbilityResult {
    const context = { matchState: ctx.matchState, playerId: ctx.playerId, now: ctx.now, destination: ctx.baseIndex };
    if (!rollTargets(context).length) return { events: [] };
    return runtimeToAbilityResult(executeAbilityProgram(changeUpPrompt, context));
}

function passengers(ctx: AbilityContext): AbilityResult {
    const host = findMinionByAttachedCard(ctx.state, ctx.cardUid);
    if (!host || host.minion.controller !== ctx.playerId) return { events: [] };
    const originalBaseIndex = host.minion.metadata?.passengersOriginalBaseIndex;
    const movedTurnNumber = host.minion.metadata?.passengersMovedTurnNumber;
    if (movedTurnNumber !== ctx.state.turnNumber) {
        return { events: [buildAbilityFeedback(ctx.playerId, 'feedback.no_valid_target', ctx.now)] };
    }
    const fromBaseIndex = typeof originalBaseIndex === 'number' ? originalBaseIndex : undefined;
    if (fromBaseIndex === undefined || fromBaseIndex === host.baseIndex) return { events: [] };
    const sourceBase = ctx.state.bases[fromBaseIndex];
    const passenger = sourceBase?.minions.find(minion =>
        minion.controller === ctx.playerId
        && minion.uid !== host.minion.uid);
    if (!passenger) return { events: [buildAbilityFeedback(ctx.playerId, 'feedback.no_valid_target', ctx.now)] };
    return runtimeToAbilityResult(executeAbilityProgram(chooseDestBasePrompt, {
        matchState: ctx.matchState,
        playerId: ctx.playerId,
        now: ctx.now,
        sourceId: 'changerbots_passengers',
        minions: [{
            minionUid: passenger.uid,
            minionDefId: passenger.defId,
            fromBaseIndex,
        }],
    }));
}

function flighterizer(ctx: AbilityContext): AbilityResult {
    const host = findMinionByAttachedCard(ctx.state, ctx.cardUid);
    return host ? huffieLike(ctx, 'changerbots_flighterizer', host.minion.uid) : { events: [] };
}

function noOpScoped(sourceId: string) {
    return (ctx: AbilityContext): AbilityResult => ({
        events: [buildAbilityFeedback(ctx.playerId, 'feedback.ability_not_implemented', ctx.now, { source: sourceId })],
    });
}


function firstOtherPlayerId(state: SmashUpCore, playerId: PlayerId): PlayerId | undefined {
    return state.turnOrder.find(candidate => candidate !== playerId)
        ?? Object.keys(state.players).find(candidate => candidate !== playerId);
}

function chooseOtherPlayerOptions(state: SmashUpCore, playerId: PlayerId) {
    return Object.keys(state.players)
        .filter(candidate => candidate !== playerId)
        .map(candidate => ({ id: candidate, label: candidate, value: { playerId: candidate }, _source: 'player' as const }));
}

const baseGiveControlPrompt = createPromptProgram<BaseAbilityPromptContext<{ minionUid: string; baseIndex: number }>>({
    sourceId: 'cease_and_desist_base_give_control',
    interactionSourceIds: ['base_wintersquashed'],
    buildInteraction: context => createAbilityRuntimeSimpleChoice(
        `${context.sourceId}_${context.now}`,
        context.playerId,
        context.sourceId,
        [createSkipOption(), ...chooseOtherPlayerOptions(context.matchState.core, context.playerId)],
        {
            sourceId: context.sourceId,
            targetType: 'generic',
            autoResolveIfSingle: false,
            responseValidationMode: 'live',
        },
    ),
    onResolve: ({ context, state, value, timestamp }) => {
        if (isSkip(value)) return { events: [] };
        const playerId = (value as PlayerChoice | undefined)?.playerId;
        const minion = state.core.bases[context.baseIndex]?.minions.find(candidate => candidate.uid === context.minionUid);
        if (!playerId || !minion || minion.controller !== context.playerId) return { events: [] };
        return {
            events: [controlChangeEvent({
                minion,
                baseIndex: context.baseIndex,
                toControllerId: playerId,
                sourcePlayerId: context.playerId,
                sourceDefId: context.sourceId,
                reason: context.sourceId,
                now: timestamp,
            })],
        };
    },
});

const baseMoveMinionPrompt = createPromptProgram<BaseAbilityPromptContext<{ minions: MinionChoice[]; fromBaseIndex?: number; toBaseIndex?: number }>>({
    sourceId: 'cease_and_desist_base_move_minion',
    interactionSourceIds: ['base_uss_undertaking'],
    buildInteraction: context => createAbilityRuntimeSimpleChoice(
        `${context.sourceId}_${context.now}`,
        context.playerId,
        context.sourceId,
        [
            createSkipOption(),
            ...context.minions.flatMap(minion => {
                const fromBaseIndex = context.fromBaseIndex ?? minion.baseIndex;
                const name = getCardDef(minion.minionDefId ?? minion.defId ?? '')?.name ?? minion.minionUid;
                const fixedDestination = context.toBaseIndex ?? (fromBaseIndex === context.baseIndex ? undefined : context.baseIndex);
                if (fixedDestination !== undefined) {
                    const baseDefId = context.matchState.core.bases[fixedDestination]?.defId;
                    return [{
                        id: `${minion.minionUid}-to-${fixedDestination}`,
                        label: `${name} → ${getCardDef(baseDefId ?? '')?.name ?? baseDefId ?? `基地 ${fixedDestination + 1}`}`,
                        displayMode: 'card' as const,
                        value: { ...minion, toBaseIndex: fixedDestination },
                        _source: 'field' as const,
                    }];
                }
                return context.matchState.core.bases
                    .map((base, baseIndex) => ({ base, baseIndex }))
                    .filter(candidate => candidate.baseIndex !== fromBaseIndex)
                    .map(candidate => ({
                        id: `${minion.minionUid}-to-${candidate.baseIndex}`,
                        label: `${name} → ${getCardDef(candidate.base.defId)?.name ?? candidate.base.defId}`,
                        displayMode: 'card' as const,
                        value: { ...minion, toBaseIndex: candidate.baseIndex },
                        _source: 'field' as const,
                    }));
            }),
        ],
        {
            sourceId: context.sourceId,
            targetType: 'generic',
            genericIntent: 'composite-context',
            autoResolveIfSingle: false,
            responseValidationMode: 'live',
        },
    ),
    onResolve: ({ context, state, value, timestamp }) => {
        if (isSkip(value)) return { events: [] };
        const selected = value as MinionChoice | undefined;
        if (!selected) return { events: [] };
        const fromBaseIndex = context.fromBaseIndex ?? selected.baseIndex;
        const toBaseIndex = context.toBaseIndex ?? selected.toBaseIndex ?? (selected.baseIndex === context.baseIndex
            ? undefined
            : context.baseIndex);
        if (toBaseIndex === undefined || fromBaseIndex === toBaseIndex) return { events: [] };
        const live = state.core.bases[fromBaseIndex]?.minions.find(minion => minion.uid === selected.minionUid);
        if (!live || live.controller !== context.playerId) return { events: [] };
        return {
            events: buildValidatedMoveEvents(state.core, {
                minionUid: live.uid,
                minionDefId: live.defId,
                fromBaseIndex,
                toBaseIndex,
                reason: context.sourceId,
                now: timestamp,
                sourcePlayerId: context.playerId,
                sourceDefId: context.sourceId,
                sourceControllerId: context.playerId,
                sourceBaseIndex: context.baseIndex,
                sourceKind: 'nonAction',
            }),
        };
    },
});

const baseDestroyForDrawPrompt = createPromptProgram<BaseAbilityPromptContext<{ minions: MinionChoice[] }>>({
    sourceId: 'cease_and_desist_base_destroy_for_draw',
    interactionSourceIds: ['base_spikey_chair_room'],
    buildInteraction: context => createAbilityRuntimeSimpleChoice(
        `${context.sourceId}_${context.now}`,
        context.playerId,
        context.sourceId,
        [
            createSkipOption(),
            ...context.minions.map(minion => ({
                id: minion.minionUid,
                label: getCardDef(minion.minionDefId ?? minion.defId ?? '')?.name ?? minion.minionUid,
                displayMode: 'card' as const,
                value: minion,
                _source: 'field' as const,
            })),
        ],
        {
            sourceId: context.sourceId,
            targetType: 'minion',
            autoResolveIfSingle: false,
            responseValidationMode: 'live',
        },
    ),
    onResolve: (args) => {
        const { context, state, value, timestamp } = args;
        if (isSkip(value)) return { events: [] };
        const selected = value as MinionChoice | undefined;
        if (!selected) return { events: [] };
        const live = state.core.bases[selected.baseIndex]?.minions.find(minion => minion.uid === selected.minionUid);
        if (!live || live.owner !== context.playerId) return { events: [] };
        const destroyEvents = buildValidatedDestroyEvents(state.core, {
            minionUid: live.uid,
            minionDefId: live.defId,
            fromBaseIndex: selected.baseIndex,
            destroyerId: context.playerId,
            reason: context.sourceId,
            now: timestamp,
            sourcePlayerId: context.playerId,
            sourceDefId: context.sourceId,
            sourceControllerId: context.playerId,
            sourceBaseIndex: context.baseIndex,
            sourceKind: 'nonAction',
        });
        if (destroyEvents.length === 0) return { events: [] };
        return {
            events: destroyEvents,
            continuation: createAbilityRuntimeContinuation({
                matchState: state,
                playerId: context.playerId,
                now: timestamp,
                drawCount: 1,
                random: args.random,
            } satisfies DrawAfterCommittedEventsContext, drawAfterCommittedEventsProgram),
        };
    },
});

function baseWintersquashedOnMinionPlayed(ctx: BaseAbilityContext) {
    if (!ctx.matchState || !ctx.minionUid || ctx.playerId === undefined) return { events: [] };
    const minion = ctx.state.bases[ctx.baseIndex]?.minions.find(candidate => candidate.uid === ctx.minionUid);
    if (!minion || minion.controller !== ctx.playerId) return { events: [] };
    if (!firstOtherPlayerId(ctx.state, ctx.playerId)) return { events: [] };
    return runtimeToAbilityResult(executeAbilityProgram(baseGiveControlPrompt, {
        matchState: ctx.matchState,
        playerId: ctx.playerId,
        now: ctx.now,
        sourceId: 'base_wintersquashed',
        minionUid: ctx.minionUid,
        baseIndex: ctx.baseIndex,
    }));
}

function baseUssUndertakingOnTurnStart(ctx: BaseAbilityContext) {
    if (!ctx.matchState) return { events: [] };
    const candidates: MinionChoice[] = ctx.state.bases.flatMap((base, baseIndex) => base.minions
        .filter(minion => minion.controller === ctx.playerId)
        .filter(_minion => baseIndex === ctx.baseIndex || ctx.state.bases.some((_candidate, index) => index !== baseIndex))
        .map(minion => ({ minionUid: minion.uid, minionDefId: minion.defId, baseIndex })));
    if (candidates.length === 0) return { events: [] };
    return runtimeToAbilityResult(executeAbilityProgram(baseMoveMinionPrompt, {
        matchState: ctx.matchState,
        playerId: ctx.playerId,
        now: ctx.now,
        sourceId: 'base_uss_undertaking',
        baseIndex: ctx.baseIndex,
        minions: candidates,
    }));
}

function baseNoMoonBeforeScoring(ctx: BaseAbilityContext) {
    const candidates = ctx.state.bases
        .map((base, baseIndex) => ({ base, baseIndex }))
        .filter(candidate => candidate.baseIndex !== ctx.baseIndex);
    if (candidates.length === 0 || ctx.state.baseDeck.length === 0) return { events: [] };
    const selected = candidates[Math.floor((ctx.random?.random?.() ?? 0) * candidates.length)] ?? candidates[0];
    const newBaseDefId = ctx.state.baseDeck[0];
    return {
        events: [{
            type: SU_EVENTS.BASE_CLEARED,
            payload: { baseIndex: selected.baseIndex, baseDefId: selected.base.defId, baseInstanceId: selected.base.instanceId },
            timestamp: ctx.now,
        } as SmashUpEvent, {
            type: SU_EVENTS.BASE_REPLACED,
            payload: {
                baseIndex: selected.baseIndex,
                oldBaseDefId: selected.base.defId,
                newBaseDefId,
                keepCards: false,
            },
            timestamp: ctx.now,
        } as BaseReplacedEvent],
    };
}

function baseUnicraveBeforeScoring(ctx: BaseAbilityContext) {
    const newBaseDefId = ctx.state.baseDeck[0];
    if (!newBaseDefId) return { events: [] };
    return {
        events: [{
            type: SU_EVENTS.BASE_REPLACED,
            payload: {
                baseIndex: ctx.baseIndex,
                oldBaseDefId: ctx.baseDefId,
                newBaseDefId,
                keepCards: true,
            },
            timestamp: ctx.now,
        } as BaseReplacedEvent],
    };
}

function baseChangingRoomOnTalentUsed(ctx: BaseAbilityContext): SmashUpEvent[] {
    const baseIndex = ctx.baseIndex;
    const minionUid = ctx.minionUid;
    if (baseIndex === undefined || !minionUid) return [];
    const minion = ctx.state.bases[baseIndex]?.minions.find(candidate => candidate.uid === minionUid);
    if (!minion) return [];
    return [addTempPower(minionUid, baseIndex, 1, 'base_changing_room', ctx.now, {
        sourcePlayerId: ctx.playerId,
        sourceDefId: 'base_changing_room',
        sourceControllerId: ctx.playerId,
        sourceBaseIndex: baseIndex,
    })];
}

function baseHiveOnActionPlayed(ctx: BaseAbilityContext) {
    const targetBaseIndex = ctx.actionTargetBaseIndex;
    if (targetBaseIndex !== ctx.baseIndex) return { events: [] };
    if (!isDirectPowerAction(ctx.triggerCardDefId)) return { events: [] };
    const base = ctx.state.bases[ctx.baseIndex];
    const affectsOwnMinionHere = ctx.actionTargetType === 'minion'
        ? base?.minions.some(minion => minion.uid === ctx.actionTargetMinionUid && minion.controller === ctx.playerId)
        : ctx.actionTargetType === 'base'
            ? base?.minions.some(minion => minion.controller === ctx.playerId)
            : false;
    if (!affectsOwnMinionHere) return { events: [] };
    if ((ctx.state.usedBaseAbilitiesThisTurn ?? []).some(entry =>
        entry.playerId === ctx.playerId
        && entry.baseIndex === ctx.baseIndex
        && entry.baseDefId === 'base_hive_of_scum_and_villainy',
    )) return { events: [] };
    if (!ctx.random) throw new Error('Hive of Scum and Villainy draw trigger requires the command random source');
    return {
        events: [
            {
                type: SU_EVENTS.BASE_ABILITY_USED,
                payload: {
                    playerId: ctx.playerId,
                    baseIndex: ctx.baseIndex,
                    baseDefId: 'base_hive_of_scum_and_villainy',
                },
                timestamp: ctx.now,
            } as SmashUpEvent,
            ...buildStandardDrawEvents(ctx.state, ctx.playerId, 1, ctx.random, ctx.now),
        ],
    };
}

function registerCeaseAndDesistBaseAbilities(): void {
    registerBaseAbility('base_spikey_chair_room', 'onTurnEnd', (ctx) => {
        const playedHere = (ctx.state.players[ctx.playerId]?.minionsPlayedPerBase?.[ctx.baseIndex] ?? 0) > 0;
        if (!playedHere || !ctx.matchState) return { events: [] };
        const minions = ctx.state.bases.flatMap((base, baseIndex) => base.minions
            .filter(minion => minion.owner === ctx.playerId)
            .map(minion => ({ minionUid: minion.uid, minionDefId: minion.defId, baseIndex })));
        if (minions.length === 0) return { events: [] };
        return runtimeToAbilityResult(executeAbilityProgram(baseDestroyForDrawPrompt, {
            matchState: ctx.matchState,
            playerId: ctx.playerId,
            now: ctx.now,
            sourceId: 'base_spikey_chair_room',
            baseIndex: ctx.baseIndex,
            minions,
        }));
    });
    registerBaseAbility('base_no_moon', 'beforeScoring', baseNoMoonBeforeScoring);
    registerBaseAbility('base_uss_undertaking', 'onTurnStart', baseUssUndertakingOnTurnStart);
    registerBaseAbility('base_unicrave', 'beforeScoring', baseUnicraveBeforeScoring);
    registerBaseAbility('base_wintersquashed', 'onMinionPlayed', baseWintersquashedOnMinionPlayed);
    registerBaseAbility('base_changing_room', 'onTalentUsed', ctx => ({ events: baseChangingRoomOnTalentUsed(ctx) }));
    registerProtection('base_neutral_space', 'affect', ctx => {
        const base = ctx.state.bases[ctx.targetBaseIndex];
        if (!base || base.defId !== 'base_neutral_space') return false;
        if (ctx.sourcePlayerId === ctx.targetMinion.controller) return false;
        if (ctx.sourceKind === 'action') return false;
        if (ctx.sourceBaseIndex !== ctx.targetBaseIndex) return false;
        return true;
    });
    registerBaseAbility('base_hive_of_scum_and_villainy', 'onActionPlayed', baseHiveOnActionPlayed);
}
function registerOngoingPieces(): void {
    registerOngoingPowerModifier('astroknights_laser_sword', 'minion', 'self', 2);
    registerOngoingPowerModifier('changerbots_change_into_a_gun', 'minion', 'self', -2);
    registerCustomPowerModifiers([{
        sourceDefId: 'astroknights_ghost_knight',
        compute: (ctx, helpers) => (
            helpers.countMinionsOnBaseMatchingRuntimeDefId(ctx, 'astroknights_ghost_knight', {
                controllerId: ctx.minion.controller,
                excludeSelf: true,
            }) > 0 ? 2 : 0
        ),
    }]);
    registerPowerModifier('changerbots_cesium_armor', (ctx) =>
        ctx.minion.attachedActions.filter(action => matchesDefId(action.defId, 'changerbots_cesium_armor')).length);
    registerPowerModifier('changerbots_matrix_of_bossiness', (ctx) =>
        ctx.minion.attachedActions.some(action => matchesDefId(action.defId, 'changerbots_matrix_of_bossiness'))
            ? 5 - ctx.minion.basePower
            : 0);
    registerProtection('astroknights_ghost_knight', 'destroy', ctx =>
        matchesDefId(ctx.targetMinion.defId, 'astroknights_ghost_knight'));
    registerProtection('changerbots_bruiser', 'destroy', ctx =>
        matchesDefId(ctx.targetMinion.defId, 'changerbots_bruiser'));
    registerProtection('changerbots_cesium_armor', 'destroy', ctx =>
        ctx.targetMinion.attachedActions.some(action => matchesDefId(action.defId, 'changerbots_cesium_armor')));
    registerProtection('astroknights_laser_sword', 'affect', ctx =>
        ctx.sourcePlayerId !== ctx.targetMinion.controller
        && ctx.sourceKind === 'nonAction'
        && ctx.targetMinion.attachedActions.some(action => matchesDefId(action.defId, 'astroknights_laser_sword')));
    registerProtection('star_roamers_protector_fields', 'action', ctx => {
        const base = ctx.state.bases[ctx.targetBaseIndex];
        if (!base || ctx.sourcePlayerId === ctx.targetMinion.controller) return false;
        return base.ongoingActions.some(action =>
            matchesDefId(action.defId, 'star_roamers_protector_fields')
            && actionController(action) === ctx.targetMinion.controller);
    });
}

export function registerCeaseAndDesistAbilities(): void {
    registerSimpleAbility('astroknights_block_the_probe', 'onPlay', blockTheProbe);
    registerSimpleAbility('astroknights_block_the_probe', 'special', blockTheProbe);
    registerSimpleAbility('astroknights_recycle_the_trash', 'onPlay', recycleTheTrash);
    registerSimpleAbility('astroknights_yield_to_rage', 'onPlay', yieldToRage);
    registerSimpleAbility('astroknights_prepare_for_battle', 'onPlay', prepareForBattle);
    registerSimpleAbility('astroknights_use_the_fours', 'onPlay', useTheFours);
    registerSimpleAbility('astroknights_its_a_trap', 'special', itsATrap);
    registerSimpleAbility('astroknights_annoying_alien', 'talent', annoyingAlien);
    registerSimpleAbility('astroknights_pupoks', 'talent', pupoks);
    registerSimpleAbility('astroknights_walking_carpet', 'special', walkingCarpet);
    registerSimpleAbility('astroknights_scoundrel', 'talent', scoundrel);
    registerSimpleAbility('astroknights_mannersbot', 'talent', mannersbot);
    registerSimpleAbility('astroknights_space_prince', 'talent', spacePrince);
    registerSimpleAbility('astroknights_space_knight', 'talent', spaceKnight);
    registerSimpleAbility('astroknights_astro_robot', 'onPlay', astroRobot);

    registerSimpleAbility('ignobles_repaying_debts', 'onPlay', repayingDebts);
    registerSimpleAbility('ignobles_fate_of_the_favorites', 'onPlay', fateOfTheFavorites);
    registerSimpleAbility('ignobles_red_birthday_party', 'onPlay', redBirthdayParty);
    registerSimpleAbility('ignobles_hostage_exchange', 'onPlay', hostageExchange);
    registerSimpleAbility('ignobles_inevitable_betrayal', 'special', inevitableBetrayal);
    registerSimpleAbility('ignobles_activate_the_spy', 'onPlay', activateTheSpy);
    registerSimpleAbility('ignobles_out_of_sight', 'onPlay', outOfSight);
    registerSimpleAbility('ignobles_banner_call', 'onPlay', bannerCall);
    registerSimpleAbility('ignobles_sneaky_squire', 'onPlay', sneakySquire);
    registerSimpleAbility('ignobles_betrothed', 'onPlay', betrothed);
    registerSimpleAbility('ignobles_aunt_of_drakes', 'talent', auntOfDrakes);

    registerSimpleAbility('star_roamers_weird_new_worlds', 'onPlay', weirdNewWorlds);
    registerSimpleAbility('star_roamers_teleport_overflow', 'onPlay', teleportOverflow);
    registerSimpleAbility('star_roamers_teleport_error', 'onPlay', teleportError);
    registerSimpleAbility('star_roamers_hyperspeed_10', 'onPlay', hyperspeed10);
    registerSimpleAbility('star_roamers_port_me_up', 'onPlay', portMeUp);
    registerSimpleAbility('star_roamers_port_me_up', 'special', portMeUp);
    registerSimpleAbility('star_roamers_mass_teleport', 'onPlay', massTeleport);
    registerSimpleAbility('star_roamers_science_officer', 'talent', scienceOfficer);
    registerSimpleAbility('star_roamers_ships_captain', 'onPlay', shipsCaptain);

    registerSimpleAbility('changerbots_change_into_a_gun', 'onPlay', changeIntoAGun);
    registerSimpleAbility('changerbots_passengers', 'talent', passengers);
    registerSimpleAbility('changerbots_the_touch', 'talent', theTouch);
    registerSimpleAbility('changerbots_flighterizer', 'talent', flighterizer);
    registerSimpleAbility('changerbots_change_up_and_roll_on', 'special', changeUpAndRollOn);
    registerSimpleAbility('changerbots_form_mergacon', 'onPlay', formMergacon);
    registerSimpleAbility('changerbots_leader_two', 'talent', leaderTwo);
    registerSimpleAbility('changerbots_solarshout', 'talent', solarshout);
    registerSimpleAbility('changerbots_huffie', 'talent', huffie);
    registerSimpleAbility('changerbots_bruiser', 'talent', bruiser);

    registerSimpleAbility('astroknights_hidden_base', 'ongoing', noOpScoped('astroknights_hidden_base'));
    registerSimpleAbility('astroknights_laser_sword', 'ongoing', noOpScoped('astroknights_laser_sword'));
    registerSimpleAbility('star_roamers_whiplash_maneuver', 'ongoing', noOpScoped('star_roamers_whiplash_maneuver'));
    registerSimpleAbility('star_roamers_protector_fields', 'ongoing', noOpScoped('star_roamers_protector_fields'));
    registerSimpleAbility('changerbots_matrix_of_bossiness', 'ongoing', noOpScoped('changerbots_matrix_of_bossiness'));
    registerSimpleAbility('changerbots_cesium_armor', 'ongoing', noOpScoped('changerbots_cesium_armor'));

    registerTrigger('astroknights_hidden_base', 'onTurnStart', hiddenBaseOnTurnStart, {
        perInstance: true,
        playerContext: 'sourceController',
    });
    registerTrigger('changerbots_change_into_a_gun', 'onTurnStart', changeIntoAGunTurnStart, {
        perInstance: true,
        playerContext: 'sourceController',
    });
    registerTrigger('astroknights_alien_guru', 'onActionPlayed', alienGuruOnActionPlayed, {
        perInstance: true,
        optional: true,
        playerContext: 'sourceController',
        baseScoped: false,
        canTrigger: canTriggerAlienGuru,
    });
    registerTrigger('astroknights_alien_guru', 'onMinionAffected', alienGuruOnActionPlayed, {
        perInstance: true,
        optional: true,
        playerContext: 'sourceController',
        baseScoped: false,
        canTrigger: canTriggerAlienGuru,
    });
    registerTrigger('ignobles_foot_of_the_king', 'onTurnEnd', footOfTheKing, {
        perInstance: true,
        playerContext: 'sourceController',
        canTrigger: canTriggerFootOfTheKing,
    });
    registerTrigger('star_roamers_medical_officer', 'onCardReturnedToHand', medicalOfficerOnReturn, {
        perInstance: true,
        playerContext: 'sourceController',
        baseScoped: false,
    });
    registerTrigger('star_roamers_whiplash_maneuver', 'onCardReturnedToHand', ctx =>
        buildStarRoamersReturnReplacement(ctx, 'star_roamers_whiplash_maneuver'), {
        phase: 'replacement',
        perInstance: true,
        playerContext: 'sourceController',
        baseScoped: true,
    });
    registerTrigger('star_roamers_ships_engineer', 'onCardReturnedToHand', ctx =>
        buildStarRoamersReturnReplacement(ctx, 'star_roamers_ships_engineer'), {
        phase: 'replacement',
        perInstance: true,
        playerContext: 'sourceController',
        baseScoped: false,
    });

    registerOngoingPieces();
    registerCeaseAndDesistBaseAbilities();
}
