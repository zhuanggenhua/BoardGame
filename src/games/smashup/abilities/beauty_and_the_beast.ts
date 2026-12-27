import type { MatchState, PlayerId, RandomFn } from '../../../engine/types';
import { createSimpleChoice, queueInteraction, type PromptOption } from '../../../engine/systems/InteractionSystem';
import { registerAbilityProgram } from '../domain/abilityRegistry';
import type { AbilityContext, AbilityResult } from '../domain/abilityRegistry';
import {
    addPowerCounter,
    addTempPower,
    buildAbilityFeedback,
    buildMinionTargetOptions,
    buildStandardDrawEvents,
    buildStandardDrawEventsFromRuntimeContext,
    createSkipOption,
    grantContextualExtraAction,
    grantContextualExtraMinion,
    getMinionEffectiveNames,
    queueMinionPlayEffect,
} from '../domain/abilityHelpers';
import {
    createAbilityRuntimeContinuation,
    createAbilityRuntimeSimpleChoice,
    createEffectProgram,
    createPromptProgram,
    executeAbilityProgram,
} from '../domain/abilityRuntime';
import { registerAbilityRuntimePrompt } from '../domain/abilityRuntime';
import { registerActiveBaseAbility } from '../domain/baseAbilities';
import type { BaseAbilityContext } from '../domain/baseAbilities';
import { buildValidatedOngoingDetachEvents } from '../domain/ongoingDetach';
import { registerTrigger } from '../domain/ongoingEffects';
import type { TriggerContext, TriggerResult } from '../domain/ongoingEffects';
import { blessingHasMinionName } from '../domain/cardNameTraits';
import type { BaseMetadataUpdatedEvent, CardsDiscardedEvent, DeckInspectedEvent, DeckReorderedEvent, SmashUpCore, SmashUpEvent } from '../domain/types';
import { SU_EVENTS } from '../domain/types';
import { getCardDef } from '../data/cards';
import { isSameNameDefId } from '../domain/utils';
import {
    isMinionCard,
    ownMinionsAtBase,
    wasHandDiscard,
} from './disney_shared';

const BELLE = 'beauty_and_the_beast_belle';
const BEAST = 'beauty_and_the_beast_beast';
const ENCHANTED_OBJECTS = 'beauty_and_the_beast_enchanted_objects';
const ENCHANTED_OBJECTS_USAGE = 'beauty_and_the_beast_enchanted_objects';
const BREAK_THE_CURSE = 'beauty_and_the_beast_break_the_curse';
const DISCOVER_THE_LIBRARY = 'beauty_and_the_beast_discover_the_library';
const EVER_A_SURPRISE = 'beauty_and_the_beast_ever_a_surprise';
const PETALS_OF_THE_ROSE = 'beauty_and_the_beast_petals_of_the_rose';
const GASTON = 'beauty_and_the_beast_gaston';
const BASE_ENCHANTED_CASTLE = 'base_enchanted_castle';
const BASE_GASTONS_TAVERN = 'base_gastons_tavern';
const DISCARDED_ACTION_SPECIALS = [BREAK_THE_CURSE, DISCOVER_THE_LIBRARY, EVER_A_SURPRISE] as const;

type BelleTalentChoice =
    | { mode: 'draw' }
    | { mode: 'discard'; cardUid: string; defId: string };

type BelleTalentContext = {
    matchState: MatchState<SmashUpCore>;
    playerId: PlayerId;
    now: number;
};

type BelleOnPlayContext = BelleTalentContext;
type BelleOnPlayChoice = { count: number };

type PetalsChoice = { mode: 'keep' } | { mode: 'swap' };

type PetalsContext = {
    matchState: MatchState<SmashUpCore>;
    playerId: PlayerId;
    now: number;
};

type BeautyDiscardEffect =
    | 'beast'
    | 'cogsworth'
    | 'lumiere'
    | 'mrs_potts'
    | 'gaston'
    | 'provincial_town'
    | 'gaston_tavern'
    | 'none';

type BeautyDiscardPromptContext = {
    matchState: MatchState<SmashUpCore>;
    playerId: PlayerId;
    now: number;
    baseIndex: number;
    cardUid?: string;
    defId?: string;
    discardCount: number;
    optional: boolean;
    excludeCardUid?: string;
    effect: BeautyDiscardEffect;
};

type BeautyDiscardChoice = {
    cardUid?: string;
    defId?: string;
    skip?: boolean;
};

type BeautyDiscardAfterCommittedContext = BeautyDiscardPromptContext & {
    random: RandomFn;
};

type DiscoverTheLibraryContext = BeautyDiscardPromptContext & {
    random: RandomFn;
};

type EnchantedCastleChoice = {
    minionUid?: string;
    baseIndex?: number;
    skip?: boolean;
};

type EnchantedCastleEligibilityContext = {
    state: SmashUpCore;
    playerId: PlayerId;
    sourceBaseIndex?: number;
    turnNumber: number;
    handDiscarded: boolean;
    requireFirstHandDiscard: boolean;
    discardedCardUids?: string[];
};

type EnchantedCastleEligibilityMode = 'trigger-window' | 'resolve';

type EverASurpriseChoice = {
    cardUid?: string;
    defId?: string;
    skip?: boolean;
};

type EverASurpriseContext = {
    matchState: MatchState<SmashUpCore>;
    playerId: PlayerId;
    now: number;
};

function abilityFromRuntime(result: { events: SmashUpEvent[]; matchState?: MatchState<SmashUpCore> }): AbilityResult {
    return result.matchState ? { events: result.events, matchState: result.matchState } : { events: result.events };
}

function source(ctx: AbilityContext) {
    return {
        sourcePlayerId: ctx.playerId,
        sourceCardUid: ctx.cardUid,
        sourceDefId: ctx.defId,
        sourceControllerId: ctx.playerId,
        sourceBaseIndex: ctx.baseIndex,
    };
}

function hasDiscardedFromHandThisTurn(ctx: AbilityContext | BaseAbilityContext): boolean {
    return ((ctx.state.cardsDiscardedFromHandThisTurn ?? {})[ctx.playerId] ?? 0) > 0;
}

function enchantedCastleTargets(core: SmashUpCore, playerId: PlayerId, baseIndex: number) {
    return ownMinionsAtBase(core, playerId, baseIndex).map(minion => ({
        uid: minion.uid,
        defId: minion.defId,
        baseIndex,
        label: getCardDef(minion.defId)?.name ?? minion.defId,
    }));
}

function isEnchantedCastleEligibleContext(ctx: EnchantedCastleEligibilityContext): boolean {
    if (!ctx.handDiscarded) return false;
    if (ctx.turnNumber !== ctx.state.turnNumber) return false;
    if (ctx.state.turnOrder[ctx.state.currentPlayerIndex] !== ctx.playerId) return false;
    if (ctx.sourceBaseIndex === undefined) return false;

    const base = ctx.state.bases[ctx.sourceBaseIndex];
    if (!base || base.metadata?.enchantedCastleDiscardTurn === ctx.turnNumber) return false;
    if (enchantedCastleTargets(ctx.state, ctx.playerId, ctx.sourceBaseIndex).length === 0) return false;

    if (ctx.requireFirstHandDiscard) {
        const currentDiscardCount = (ctx.state.cardsDiscardedFromHandThisTurn ?? {})[ctx.playerId] ?? 0;
        const discardedUids = ctx.discardedCardUids ?? [];
        if (discardedUids.length === 0) return currentDiscardCount === 0;
        const discardedUidSet = new Set(discardedUids);
        const stateStillBeforeDiscard = ctx.state.players[ctx.playerId]?.hand.some(card =>
            discardedUidSet.has(card.uid),
        ) ?? false;
        return stateStillBeforeDiscard
            ? currentDiscardCount === 0
            : currentDiscardCount - discardedUids.length === 0;
    }

    return true;
}

function buildEnchantedCastleEligibilityContextFromTrigger(
    ctx: TriggerContext,
    mode: EnchantedCastleEligibilityMode,
): EnchantedCastleEligibilityContext {
    return {
        state: ctx.state,
        playerId: ctx.playerId,
        sourceBaseIndex: ctx.sourceBaseIndex,
        turnNumber: ctx.state.turnNumber,
        handDiscarded: wasHandDiscard(ctx),
        requireFirstHandDiscard: mode === 'trigger-window',
        discardedCardUids: ctx.discardedCards?.map(card => card.uid) ?? [],
    };
}

function isEnchantedCastleEligibleFromTrigger(
    ctx: TriggerContext,
    mode: EnchantedCastleEligibilityMode,
): boolean {
    return isEnchantedCastleEligibleContext(buildEnchantedCastleEligibilityContextFromTrigger(ctx, mode));
}

function isEnchantedCastleTargetResolutionEligible(
    state: SmashUpCore,
    playerId: PlayerId,
    baseIndex: number,
    turnNumber: number,
): boolean {
    return isEnchantedCastleEligibleContext({
        state,
        playerId,
        sourceBaseIndex: baseIndex,
        turnNumber,
        handDiscarded: true,
        requireFirstHandDiscard: false,
    });
}

function buildEnchantedCastleUsedEvent(
    baseIndex: number,
    turnNumber: number,
    now: number,
): BaseMetadataUpdatedEvent {
    return {
        type: SU_EVENTS.BASE_METADATA_UPDATED,
        payload: {
            baseIndex,
            metadataUpdate: { enchantedCastleDiscardTurn: turnNumber },
            reason: BASE_ENCHANTED_CASTLE,
        },
        timestamp: now,
    };
}

function buildBeautyDiscardOptions(context: BeautyDiscardPromptContext): PromptOption<BeautyDiscardChoice>[] {
    const hand = context.matchState.core.players[context.playerId]?.hand ?? [];
    const options = hand
        .filter(card => card.uid !== context.excludeCardUid)
        .map(card => ({
            id: `discard:${card.uid}`,
            label: getCardDef(card.defId)?.name ?? card.defId,
            value: { cardUid: card.uid, defId: card.defId },
            displayMode: 'card' as const,
        }));
    return context.optional
        ? [createSkipOption('不弃牌', 'ui.beauty_and_the_beast_skip_discard_option'), ...options]
        : options;
}

function resolveBeautyDiscardEffect(
    context: BeautyDiscardPromptContext,
    state: MatchState<SmashUpCore>,
    random: RandomFn,
    timestamp: number,
): SmashUpEvent[] {
    const sourceContext = {
        state: state.core,
        matchState: state,
        playerId: context.playerId,
        cardUid: context.cardUid ?? '',
        defId: context.defId ?? '',
        baseIndex: context.baseIndex,
        random,
        now: timestamp,
    } satisfies AbilityContext;

    switch (context.effect) {
        case 'beast': {
            const self = state.core.bases[context.baseIndex]?.minions.find(minion =>
                minion.uid === context.cardUid && minion.controller === context.playerId,
            );
            return self ? [addPowerCounter(self.uid, context.baseIndex, 1, BEAST, timestamp, source(sourceContext))] : [];
        }
        case 'cogsworth':
            return [grantContextualExtraAction(sourceContext, 'beauty_and_the_beast_cogsworth')];
        case 'lumiere':
            return [grantContextualExtraMinion(sourceContext, 'beauty_and_the_beast_lumiere', context.baseIndex, { powerMax: 3 })];
        case 'mrs_potts':
            return buildStandardDrawEvents(state.core, context.playerId, 1, random, timestamp);
        case 'gaston':
            return buildValidatedOngoingDetachEvents(state.core, {
                cardUid: context.cardUid ?? '',
                defId: context.defId ?? '',
                ownerId: context.playerId,
                reason: GASTON,
                now: timestamp,
                expectedLocation: 'base',
                sourcePlayerId: context.playerId,
                sourceCardUid: context.cardUid,
                sourceDefId: context.defId,
                sourceControllerId: context.playerId,
                sourceBaseIndex: context.baseIndex,
            });
        case 'provincial_town':
            return [queueMinionPlayEffect(context.playerId, 'addPowerCounter', 1, timestamp, 'beauty_and_the_beast_this_provincial_town')];
        case 'gaston_tavern':
            return [grantContextualExtraMinion(sourceContext, BASE_GASTONS_TAVERN, context.baseIndex, { powerMax: 3 })];
        case 'none':
            return [];
    }
}

const beautyDiscardAfterCommittedProgram = createEffectProgram<BeautyDiscardAfterCommittedContext, SmashUpCore, SmashUpEvent>(
    (context) => ({
        events: resolveBeautyDiscardEffect(context, context.matchState, context.random, context.now),
    }),
);

const beautyDiscardPromptProgram = createPromptProgram<BeautyDiscardPromptContext>({
    sourceId: 'beauty_and_the_beast_discard_hand',
    buildInteraction: context => {
        const options = buildBeautyDiscardOptions(context);
        const availableCount = options.filter(option => !option.value.skip).length;
        const requiredCount = Math.min(context.discardCount, availableCount);
        return createAbilityRuntimeSimpleChoice(
            `beauty_and_the_beast_discard_hand_${context.playerId}_${context.now}`,
            context.playerId,
            context.optional
                ? `选择至多 ${context.discardCount} 张手牌弃掉，或跳过`
                : `选择 ${context.discardCount} 张手牌弃掉`,
            options,
            {
                sourceId: 'beauty_and_the_beast_discard_hand',
                targetType: 'hand',
                multi: context.discardCount > 1 ? { min: context.optional ? 0 : requiredCount, max: requiredCount } : undefined,
                autoResolveIfSingle: false,
                responseValidationMode: 'live',
                autoRefresh: 'hand',
            },
        );
    },
    onResolve: ({ context, state, random, value, timestamp }) => {
        const choices = (Array.isArray(value) ? value : [value]) as BeautyDiscardChoice[];
        if (choices.some(choice => choice?.skip)) return { events: [] };

        const liveHand = state.core.players[context.playerId]?.hand ?? [];
        const selectedUids = Array.from(new Set(
            choices
                .map(choice => choice?.cardUid)
                .filter((uid): uid is string => !!uid)
                .filter(uid => uid !== context.excludeCardUid && liveHand.some(card => card.uid === uid)),
        )).slice(0, context.discardCount);
        if (selectedUids.length !== context.discardCount) return { events: [] };

        const discardEvent = {
            type: SU_EVENTS.CARDS_DISCARDED,
            payload: { playerId: context.playerId, cardUids: selectedUids },
            timestamp,
        } as CardsDiscardedEvent;
        if (context.effect === 'none') return { events: [discardEvent] };
        return {
            events: [discardEvent],
            continuation: createAbilityRuntimeContinuation({
                ...context,
                matchState: state,
                now: timestamp,
                random,
            } satisfies BeautyDiscardAfterCommittedContext, beautyDiscardAfterCommittedProgram),
        };
    },
});

function runBeautyDiscardPrompt(
    context: Omit<BeautyDiscardPromptContext, 'matchState'> & { matchState?: MatchState<SmashUpCore> },
): AbilityResult {
    if (!context.matchState) return { events: [] };
    const availableCount = (context.matchState.core.players[context.playerId]?.hand ?? [])
        .filter(card => card.uid !== context.excludeCardUid).length;
    if (availableCount < context.discardCount) {
        return context.optional
            ? { events: [] }
            : { events: [buildAbilityFeedback(context.playerId, 'feedback.no_valid_target', context.now)] };
    }
    return abilityFromRuntime(executeAbilityProgram(beautyDiscardPromptProgram, {
        ...context,
        matchState: context.matchState,
    }));
}

const discoverTheLibraryAfterCommittedDrawProgram = createEffectProgram<DiscoverTheLibraryContext, SmashUpCore, SmashUpEvent>(
    (context) => {
        if ((context.matchState.core.players[context.playerId]?.hand.length ?? 0) === 0) return { events: [] };
        const prompt = runBeautyDiscardPrompt({
            ...context,
            matchState: context.matchState,
        });
        return {
            events: prompt.events,
            ...(prompt.matchState ? { matchState: prompt.matchState } : {}),
        };
    },
);

const discoverTheLibraryProgram = createEffectProgram<DiscoverTheLibraryContext, SmashUpCore, SmashUpEvent>(
    (context) => ({
        events: buildStandardDrawEvents(
            context.matchState.core,
            context.playerId,
            2,
            context.random,
            context.now,
        ),
        continuation: createAbilityRuntimeContinuation(context, discoverTheLibraryAfterCommittedDrawProgram),
    }),
);

function minionHasName(core: SmashUpCore, minion: SmashUpCore['bases'][number]['minions'][number], defId: string): boolean {
    return getMinionEffectiveNames(core, minion).some(name => isSameNameDefId(name, defId));
}

function hasNamedMinionAtBase(core: SmashUpCore, baseIndex: number, defId: string): boolean {
    const base = core.bases[baseIndex];
    if (!base) return false;
    return base.minions.some(minion => minionHasName(core, minion, defId))
        || base.ongoingActions.some(action => blessingHasMinionName(core, base, action, defId));
}

const belleOnPlayPromptProgram = createPromptProgram<BelleOnPlayContext>({
    sourceId: 'beauty_and_the_beast_belle_on_play',
    buildInteraction: context => {
        const deckSize = context.matchState.core.players[context.playerId]?.deck.length ?? 0;
        const maxDraw = Math.min(3, deckSize);
        const options: PromptOption<BelleOnPlayChoice>[] = Array.from({ length: maxDraw + 1 }, (_, count) => ({
            id: `draw:${count}`,
            label: count === 0 ? '不摸牌' : `摸 ${count} 张牌`,
            labelKey: `ui.beauty_and_the_beast_belle_on_play_draw_${count}`,
            value: { count },
            displayMode: 'button',
        }));
        return createAbilityRuntimeSimpleChoice(
            `beauty_and_the_beast_belle_on_play_${context.playerId}_${context.now}`,
            context.playerId,
            '贝儿：选择摸至多三张牌',
            options,
            {
                sourceId: 'beauty_and_the_beast_belle_on_play',
                targetType: 'generic',
                titleKey: 'ui.beauty_and_the_beast_belle_on_play_title',
                autoResolveIfSingle: false,
                responseValidationMode: 'live',
            },
        );
    },
    onResolve: args => {
        const choice = args.value as BelleOnPlayChoice | undefined;
        const deckSize = args.state.core.players[args.playerId]?.deck.length ?? 0;
        if (!choice || !Number.isInteger(choice.count) || choice.count < 0 || choice.count > Math.min(3, deckSize)) {
            return { events: [] };
        }
        return { events: buildStandardDrawEventsFromRuntimeContext(args, args.playerId, choice.count) };
    },
});

function belleOnPlay(ctx: AbilityContext): AbilityResult {
    if (!hasNamedMinionAtBase(ctx.state, ctx.baseIndex, BEAST) || !ctx.matchState) return { events: [] };
    if ((ctx.state.players[ctx.playerId]?.deck.length ?? 0) === 0) return { events: [] };
    return abilityFromRuntime(executeAbilityProgram(belleOnPlayPromptProgram, {
        matchState: ctx.matchState,
        playerId: ctx.playerId,
        now: ctx.now,
    }));
}

const belleTalentPromptProgram = createPromptProgram<BelleTalentContext>({
    sourceId: 'beauty_and_the_beast_belle_talent',
    buildInteraction: (context) => {
        const hand = context.matchState.core.players[context.playerId]?.hand ?? [];
        const options: PromptOption<BelleTalentChoice>[] = [
            {
                id: 'draw',
                label: '摸 1 张牌',
                labelKey: 'ui.beauty_and_the_beast_belle_talent_draw',
                value: { mode: 'draw' },
                displayMode: 'button',
            },
            ...hand.map(card => ({
                id: `discard:${card.uid}`,
                label: getCardDef(card.defId)?.name ?? card.defId,
                value: { mode: 'discard' as const, cardUid: card.uid, defId: card.defId },
                displayMode: 'card' as const,
            })),
        ];
        return createAbilityRuntimeSimpleChoice(
            `beauty_and_the_beast_belle_talent_${context.playerId}_${context.now}`,
            context.playerId,
            '贝儿：选择摸 1 张牌或弃 1 张牌',
            options,
            {
                sourceId: 'beauty_and_the_beast_belle_talent',
                targetType: 'card',
                titleKey: 'ui.beauty_and_the_beast_belle_talent_title',
                responseValidationMode: 'live',
            },
        );
    },
    onResolve: (args) => {
        const { state, playerId, value, timestamp } = args;
        const choice = value as BelleTalentChoice | undefined;
        if (choice?.mode === 'discard') {
            const liveCard = state.core.players[playerId]?.hand.find(card => card.uid === choice.cardUid);
            if (!liveCard) return { events: [] };
            return {
                events: [{
                    type: SU_EVENTS.CARDS_DISCARDED,
                    payload: { playerId, cardUids: [liveCard.uid] },
                    timestamp,
                } as CardsDiscardedEvent],
            };
        }
        return { events: buildStandardDrawEventsFromRuntimeContext(args, playerId, 1) };
    },
});

function belleTalent(ctx: AbilityContext): AbilityResult {
    return abilityFromRuntime(executeAbilityProgram(belleTalentPromptProgram, {
        matchState: ctx.matchState,
        playerId: ctx.playerId,
        now: ctx.now,
    }));
}

function beastOnPlay(ctx: AbilityContext): AbilityResult {
    const base = ctx.state.bases[ctx.baseIndex];
    if (!base) return { events: [] };
    const self = base.minions.find(minion => minion.uid === ctx.cardUid && minion.controller === ctx.playerId);
    if (!self || !hasNamedMinionAtBase(ctx.state, ctx.baseIndex, BELLE)) return { events: [] };
    const belle = base.minions.find(minion => minionHasName(ctx.state, minion, BELLE));
    return {
        events: [
            addPowerCounter(self.uid, ctx.baseIndex, 1, BEAST, ctx.now, source(ctx)),
            ...(belle ? [addPowerCounter(belle.uid, ctx.baseIndex, 1, BEAST, ctx.now, source(ctx))] : []),
        ],
    };
}

function beastTalent(ctx: AbilityContext): AbilityResult {
    const self = ctx.state.bases[ctx.baseIndex]?.minions.find(minion =>
        minion.uid === ctx.cardUid && minion.controller === ctx.playerId,
    );
    if (!self) return { events: [] };
    return runBeautyDiscardPrompt({
        ...ctx,
        discardCount: 1,
        optional: false,
        excludeCardUid: ctx.cardUid,
        effect: 'beast',
    });
}

function cogsworthTalent(ctx: AbilityContext): AbilityResult {
    return runBeautyDiscardPrompt({
        ...ctx,
        discardCount: 1,
        optional: false,
        excludeCardUid: ctx.cardUid,
        effect: 'cogsworth',
    });
}

function lumiereTalent(ctx: AbilityContext): AbilityResult {
    return runBeautyDiscardPrompt({
        ...ctx,
        discardCount: 1,
        optional: false,
        excludeCardUid: ctx.cardUid,
        effect: 'lumiere',
    });
}

function mrsPottsTalent(ctx: AbilityContext): AbilityResult {
    return runBeautyDiscardPrompt({
        ...ctx,
        discardCount: 1,
        optional: false,
        excludeCardUid: ctx.cardUid,
        effect: 'mrs_potts',
    });
}

function beOurGuestTalent(ctx: AbilityContext): AbilityResult {
    if (!hasDiscardedFromHandThisTurn(ctx)) {
        return { events: [buildAbilityFeedback(ctx.playerId, 'feedback.no_valid_target', ctx.now)] };
    }
    return {
        events: buildStandardDrawEvents(ctx.state, ctx.playerId, 1, ctx.random, ctx.now),
    };
}

function gastonTalent(ctx: AbilityContext): AbilityResult {
    return runBeautyDiscardPrompt({
        ...ctx,
        discardCount: 2,
        optional: true,
        excludeCardUid: ctx.cardUid,
        effect: 'gaston',
    });
}

function breakTheCurse(ctx: AbilityContext): AbilityResult {
    const baseIndex = ctx.targetBaseIndex ?? ctx.baseIndex;
    return {
        events: ownMinionsAtBase(ctx.state, ctx.playerId, baseIndex)
            .map(minion => addTempPower(minion.uid, baseIndex, 1, BREAK_THE_CURSE, ctx.now, source(ctx))),
    };
}

function discoverTheLibrary(ctx: AbilityContext): AbilityResult {
    if (!ctx.matchState) {
        return { events: buildStandardDrawEvents(ctx.state, ctx.playerId, 2, ctx.random, ctx.now) };
    }
    return abilityFromRuntime(executeAbilityProgram(discoverTheLibraryProgram, {
        matchState: ctx.matchState,
        playerId: ctx.playerId,
        now: ctx.now,
        baseIndex: ctx.baseIndex,
        cardUid: ctx.cardUid,
        defId: ctx.defId,
        discardCount: 1,
        optional: false,
        excludeCardUid: ctx.cardUid,
        effect: 'none',
        random: ctx.random,
    }));
}

function buildEverASurpriseOptions(context: EverASurpriseContext): PromptOption<EverASurpriseChoice>[] {
    const minions = (context.matchState.core.players[context.playerId]?.discard ?? [])
        .filter(card => isMinionCard(card.defId));
    return [
        createSkipOption('不洗回角色', 'ui.beauty_and_the_beast_ever_a_surprise_skip'),
        ...minions.map((card, index) => ({
            id: `discard-minion-${index}`,
            label: getCardDef(card.defId)?.name ?? card.defId,
            value: { cardUid: card.uid, defId: card.defId } satisfies EverASurpriseChoice,
            displayMode: 'card' as const,
            displayCard: { cardUid: card.uid, defId: card.defId },
        })),
    ];
}

const everASurprisePromptProgram = createPromptProgram<EverASurpriseContext>({
    sourceId: EVER_A_SURPRISE,
    buildInteraction: (context) => {
        const minionCount = (context.matchState.core.players[context.playerId]?.discard ?? [])
            .filter(card => isMinionCard(card.defId)).length;
        return createAbilityRuntimeSimpleChoice(
            `${EVER_A_SURPRISE}_${context.playerId}_${context.now}`,
            context.playerId,
            '不断的惊喜：选择至多两张弃牌堆中的角色洗入牌库',
            buildEverASurpriseOptions(context),
            {
                titleKey: 'ui.beauty_and_the_beast_ever_a_surprise_title',
                sourceId: EVER_A_SURPRISE,
                targetType: 'discard',
                multi: { min: 0, max: Math.min(2, minionCount) },
                autoResolveIfSingle: false,
                responseValidationMode: 'live',
                autoRefresh: 'discard',
            },
        );
    },
    onResolve: ({ context, state, random, value, timestamp }) => {
        const choices = (Array.isArray(value) ? value : [value]) as EverASurpriseChoice[];
        if (choices.some(choice => choice?.skip)) return { events: [] };
        const player = state.core.players[context.playerId];
        if (!player) return { events: [] };
        const selectedUids = new Set(
            choices
                .map(choice => choice?.cardUid)
                .filter((uid): uid is string => !!uid),
        );
        const selected = player.discard
            .filter(card => selectedUids.has(card.uid) && isMinionCard(card.defId))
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

function everASurprise(ctx: AbilityContext): AbilityResult {
    const hasMinions = (ctx.state.players[ctx.playerId]?.discard ?? []).some(card => isMinionCard(card.defId));
    if (!hasMinions) return { events: [buildAbilityFeedback(ctx.playerId, 'feedback.discard_empty', ctx.now)] };
    if (!ctx.matchState) return { events: [] };
    return abilityFromRuntime(executeAbilityProgram(everASurprisePromptProgram, {
        matchState: ctx.matchState,
        playerId: ctx.playerId,
        now: ctx.now,
    }));
}

function thisProvincialTown(ctx: AbilityContext): AbilityResult {
    const extraMinion = grantContextualExtraMinion(ctx, 'beauty_and_the_beast_this_provincial_town', ctx.baseIndex, { powerMax: 3 });
    if (!ctx.matchState || (ctx.state.players[ctx.playerId]?.hand.length ?? 0) === 0) return { events: [extraMinion] };
    const prompt = runBeautyDiscardPrompt({
        ...ctx,
        discardCount: 1,
        optional: true,
        excludeCardUid: ctx.cardUid,
        effect: 'provincial_town',
    });
    return { events: [extraMinion, ...prompt.events], matchState: prompt.matchState };
}

function canPlayDiscardedEnchantedObject(ctx: TriggerContext): boolean {
    if (!wasHandDiscard(ctx) || !ctx.sourceCardUid || ctx.sourceControllerId !== ctx.playerId) return false;
    if (ctx.state.players[ctx.playerId]?.usedDiscardPlayAbilities?.includes(ENCHANTED_OBJECTS_USAGE)) return false;
    return (ctx.discardedCards ?? []).some(card => card.uid === ctx.sourceCardUid && card.defId === ENCHANTED_OBJECTS);
}

function playDiscardedEnchantedObject(ctx: TriggerContext): SmashUpEvent[] {
    if (!canPlayDiscardedEnchantedObject(ctx)) return [];
    return [
        grantContextualExtraMinion(
            { playerId: ctx.playerId, now: ctx.now, matchState: ctx.matchState },
            ENCHANTED_OBJECTS_USAGE,
            undefined,
            {
                specificCardUid: ctx.sourceCardUid,
                allowFromDiscard: true,
                playTiming: 'immediate',
            },
        ),
    ];
}

function discardedActionSpecial(ctx: AbilityContext): AbilityResult {
    return {
        events: [
            grantContextualExtraAction(ctx, ctx.defId, {
                restrictToCardUid: ctx.cardUid,
                allowFromDiscard: true,
                playTiming: 'immediate',
            }),
        ],
    };
}

function playDiscardedActionSpecial(ctx: TriggerContext): SmashUpEvent[] {
    if (!wasHandDiscard(ctx) || !ctx.sourceCardUid || ctx.sourceControllerId !== ctx.playerId) return [];
    const discarded = ctx.discardedCards?.find(card =>
        card.uid === ctx.sourceCardUid
        && DISCARDED_ACTION_SPECIALS.includes(card.defId as typeof DISCARDED_ACTION_SPECIALS[number]),
    );
    if (!discarded) return [];
    return [
        grantContextualExtraAction(
            { playerId: ctx.playerId, now: ctx.now, matchState: ctx.matchState },
            discarded.defId,
            {
                restrictToCardUid: discarded.uid,
                allowFromDiscard: true,
                playTiming: 'immediate',
            },
        ),
    ];
}

const petalsPromptProgram = createPromptProgram<PetalsContext>({
    sourceId: PETALS_OF_THE_ROSE,
    buildInteraction: (context) => {
        const deck = context.matchState.core.players[context.playerId]?.deck ?? [];
        const options: PromptOption<PetalsChoice>[] = [
            {
                id: 'keep',
                label: '保持当前顺序',
                labelKey: 'ui.beauty_and_the_beast_petals_keep',
                value: { mode: 'keep' },
                displayMode: 'button',
            },
            ...(deck.length >= 2
                ? [{
                    id: 'swap',
                    label: '交换前两张',
                    labelKey: 'ui.beauty_and_the_beast_petals_swap',
                    value: { mode: 'swap' as const },
                    displayMode: 'button' as const,
                }]
                : []),
        ];
        return createAbilityRuntimeSimpleChoice(
            `beauty_and_the_beast_petals_${context.playerId}_${context.now}`,
            context.playerId,
            '玫瑰花瓣：查看并重排牌库顶',
            options,
            {
                sourceId: PETALS_OF_THE_ROSE,
                targetType: 'generic',
                titleKey: 'ui.beauty_and_the_beast_petals_title',
                responseValidationMode: 'live',
            },
        );
    },
    onResolve: ({ state, playerId, value, timestamp }) => {
        const player = state.core.players[playerId];
        if (!player || player.deck.length === 0) return { events: [] };
        const choice = value as PetalsChoice | undefined;
        const top = player.deck.slice(0, 2);
        const rest = player.deck.slice(2);
        const deckUids = choice?.mode === 'swap' && top.length >= 2
            ? [top[1].uid, top[0].uid, ...rest.map(card => card.uid)]
            : player.deck.map(card => card.uid);
        return {
            events: [
                {
                    type: SU_EVENTS.DECK_INSPECTED,
                    payload: {
                        targetPlayerId: playerId,
                        inspectorPlayerId: playerId,
                        count: Math.min(2, player.deck.length),
                        reason: PETALS_OF_THE_ROSE,
                    },
                    timestamp,
                } as DeckInspectedEvent,
                {
                    type: SU_EVENTS.DECK_REORDERED,
                    payload: { playerId, deckUids },
                    timestamp,
                } as DeckReorderedEvent,
            ],
        };
    },
});

function petalsOfTheRose(ctx: TriggerContext): TriggerResult {
    if (!wasHandDiscard(ctx) || ctx.playerId !== ctx.sourceControllerId) return { events: [] };
    const player = ctx.state.players[ctx.playerId];
    if (!player || player.deck.length === 0) return { events: [] };
    if (!ctx.matchState) {
        return { events: [{
        type: SU_EVENTS.DECK_INSPECTED,
        payload: {
            targetPlayerId: ctx.playerId,
            inspectorPlayerId: ctx.playerId,
            count: Math.min(2, player.deck.length),
            reason: PETALS_OF_THE_ROSE,
        },
        timestamp: ctx.now,
        } as DeckInspectedEvent] };
    }
    return executeAbilityProgram(petalsPromptProgram, {
        matchState: ctx.matchState,
        playerId: ctx.playerId,
        now: ctx.now,
    });
}

function enchantedCastle(ctx: TriggerContext): TriggerResult {
    if (!isEnchantedCastleEligibleFromTrigger(ctx, 'resolve')) return { events: [] };
    if (ctx.sourceBaseIndex === undefined || !ctx.matchState) return { events: [] };

    const baseIndex = ctx.sourceBaseIndex;
    const interaction = createSimpleChoice<EnchantedCastleChoice>(
        `${BASE_ENCHANTED_CASTLE}_${ctx.now}_${baseIndex}`,
        ctx.playerId,
        '魔法城堡：选择这里你的一个角色放置 +1 指示物',
        buildMinionTargetOptions(enchantedCastleTargets(ctx.state, ctx.playerId, baseIndex), {
            state: ctx.state,
            sourcePlayerId: ctx.playerId,
            sourceDefId: BASE_ENCHANTED_CASTLE,
            sourceKind: 'nonAction',
            effectType: 'power_change',
        }) as PromptOption<EnchantedCastleChoice>[],
        {
            sourceId: BASE_ENCHANTED_CASTLE,
            targetType: 'minion',
            autoResolveIfSingle: false,
            responseValidationMode: 'live',
        },
    );
    (interaction.data as { continuationContext?: unknown }).continuationContext = {
        baseIndex,
        turnNumber: ctx.state.turnNumber,
    };

    return {
        events: [],
        matchState: queueInteraction(ctx.matchState, interaction),
    };
}

function gastonsTavern(ctx: BaseAbilityContext): AbilityResult {
    return runBeautyDiscardPrompt({
        matchState: ctx.matchState,
        playerId: ctx.playerId,
        now: ctx.now,
        baseIndex: ctx.baseIndex,
        discardCount: 1,
        optional: false,
        effect: 'gaston_tavern',
    });
}

export function registerBeautyAndTheBeastAbilities(): void {
    registerAbilityProgram(BELLE, 'onPlay', { program: createEffectProgram(belleOnPlay) });
    registerAbilityProgram(BELLE, 'talent', { program: createEffectProgram(belleTalent) });
    registerAbilityProgram(BEAST, 'onPlay', { program: createEffectProgram(beastOnPlay) });
    registerAbilityProgram(BEAST, 'talent', { program: createEffectProgram(beastTalent) });
    registerAbilityProgram('beauty_and_the_beast_cogsworth', 'talent', { program: createEffectProgram(cogsworthTalent) });
    registerAbilityProgram('beauty_and_the_beast_lumiere', 'talent', { program: createEffectProgram(lumiereTalent) });
    registerAbilityProgram('beauty_and_the_beast_mrs_potts_and_chip', 'talent', { program: createEffectProgram(mrsPottsTalent) });
    registerAbilityProgram('beauty_and_the_beast_be_our_guest', 'talent', { program: createEffectProgram(beOurGuestTalent) });
    registerAbilityProgram(GASTON, 'talent', { program: createEffectProgram(gastonTalent) });
    registerAbilityProgram(BREAK_THE_CURSE, 'onPlay', { program: createEffectProgram(breakTheCurse) });
    registerAbilityProgram(BREAK_THE_CURSE, 'special', { program: createEffectProgram(discardedActionSpecial) });
    registerAbilityProgram(DISCOVER_THE_LIBRARY, 'onPlay', { program: createEffectProgram(discoverTheLibrary) });
    registerAbilityProgram(DISCOVER_THE_LIBRARY, 'special', { program: createEffectProgram(discardedActionSpecial) });
    registerAbilityProgram(EVER_A_SURPRISE, 'onPlay', { program: createEffectProgram(everASurprise) });
    registerAbilityProgram(EVER_A_SURPRISE, 'special', { program: createEffectProgram(discardedActionSpecial) });
    registerAbilityProgram('beauty_and_the_beast_this_provincial_town', 'onPlay', { program: createEffectProgram(thisProvincialTown) });

    for (const defId of DISCARDED_ACTION_SPECIALS) {
        registerTrigger(defId, 'onCardsDiscarded', playDiscardedActionSpecial, {
            global: true,
            globalZones: ['hand', 'discard'],
            optional: true,
            playerContext: 'sourceController',
            baseScoped: false,
            canTrigger: ctx => wasHandDiscard(ctx)
                && ctx.playerId === ctx.sourceControllerId
                && !!ctx.sourceCardUid
                && (ctx.discardedCards ?? []).some(card => card.uid === ctx.sourceCardUid && card.defId === defId),
        });
    }

    registerAbilityRuntimePrompt(BASE_ENCHANTED_CASTLE, (state, playerId, value, data, _random, timestamp) => {
        const choice = value as EnchantedCastleChoice | undefined;
        if (!choice || choice.skip || !choice.minionUid) return { state, events: [] };

        const continuation = (data as { continuationContext?: { baseIndex?: number; turnNumber?: number } } | undefined)
            ?.continuationContext;
        const baseIndex = typeof continuation?.baseIndex === 'number'
            ? continuation.baseIndex
            : choice.baseIndex;
        const turnNumber = typeof continuation?.turnNumber === 'number'
            ? continuation.turnNumber
            : state.core.turnNumber;
        if (typeof baseIndex !== 'number') return { state, events: [] };
        if (!isEnchantedCastleTargetResolutionEligible(state.core, playerId, baseIndex, turnNumber)) {
            return { state, events: [] };
        }

        const target = state.core.bases[baseIndex]?.minions.find(minion =>
            minion.uid === choice.minionUid && minion.controller === playerId,
        );
        if (!target) return { state, events: [] };

        return {
            state,
            events: [
                addPowerCounter(target.uid, baseIndex, 1, BASE_ENCHANTED_CASTLE, timestamp, {
                    sourcePlayerId: playerId,
                    sourceDefId: BASE_ENCHANTED_CASTLE,
                    sourceControllerId: playerId,
                    sourceBaseIndex: baseIndex,
                }),
                buildEnchantedCastleUsedEvent(baseIndex, turnNumber, timestamp),
            ],
        };
    }, 'faction');

    registerTrigger(ENCHANTED_OBJECTS, 'onCardsDiscarded', playDiscardedEnchantedObject, {
        global: true,
        globalZones: ['hand', 'discard'],
        optional: true,
        playerContext: 'sourceController',
        baseScoped: false,
        canTrigger: canPlayDiscardedEnchantedObject,
    });
    registerTrigger(PETALS_OF_THE_ROSE, 'onCardsDiscarded', petalsOfTheRose, {
        perInstance: true,
        global: true,
        globalZones: ['hand', 'discard'],
        optional: true,
        playerContext: 'sourceController',
        baseScoped: false,
        canTrigger: ctx => wasHandDiscard(ctx)
            && ctx.playerId === ctx.sourceControllerId
            && !!ctx.sourceCardUid
            && (ctx.discardedCards ?? []).some(card => card.uid === ctx.sourceCardUid && card.defId === PETALS_OF_THE_ROSE),
    });
    registerTrigger(BASE_ENCHANTED_CASTLE, 'onCardsDiscarded', enchantedCastle, {
        perInstance: true,
        optional: false,
        playerContext: 'eventPlayer',
        baseScoped: false,
        canTrigger: ctx => isEnchantedCastleEligibleFromTrigger(ctx, 'trigger-window'),
    });
    registerActiveBaseAbility(BASE_GASTONS_TAVERN, gastonsTavern, {
        oncePerTurn: true,
        canUse: ctx => ctx.state.turnOrder[ctx.state.currentPlayerIndex] === ctx.playerId
            && (ctx.state.players[ctx.playerId]?.hand.length ?? 0) > 0,
    });
}
