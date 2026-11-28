import type { MatchState, PlayerId, RandomFn } from '../../../engine/types';
import { createSimpleChoice, queueInteraction, type PromptOption, type SimpleChoiceConfig, type SimpleChoiceTargetType } from '../../../engine/systems/InteractionSystem';
import { registerAbilityProgram } from '../domain/abilityRegistry';
import type { AbilityContext, AbilityResult } from '../domain/abilityRegistry';
import {
    buildAbilityFeedback,
    buildPlayerTargetOptions,
    createSkipOption,
    inspectDeck,
    revealDeckTop,
    buildStandardDrawEvents,
    buildValidatedCardToDeckBottomEvents,
    buildValidatedReturnEvents,
    grantContextualExtraAction,
    grantContextualExtraMinion,
    recoverCardsFromDiscard,
    revealHand,
} from '../domain/abilityHelpers';
import { createEffectProgram } from '../domain/abilityRuntime';
import { registerInteractionHandler } from '../domain/abilityInteractionHandlers';
import { registerBaseAbility } from '../domain/baseAbilities';
import type { BaseAbilityContext } from '../domain/baseAbilities';
import { getCardDef } from '../data/cards';
import { buildValidatedOngoingDetachEvents } from '../domain/ongoingDetach';
import { getEffectivePower } from '../domain/ongoingModifiers';
import {
    registerBaseVpModifier,
    registerCardAbilitySuppression,
    registerDrawPhaseBonus,
    registerRestriction,
    registerTrigger,
    isPlayerHandAdditionRestricted,
} from '../domain/ongoingEffects';
import type { RestrictionCheckContext, TriggerContext, TriggerResult } from '../domain/ongoingEffects';
import type { CardInstance, CardToDeckBottomEvent, CardsDrawnEvent, DeckReorderedEvent, OngoingDetachedEvent, OngoingAttachedEvent, SmashUpCore, SmashUpEvent } from '../domain/types';
import { SU_EVENTS } from '../domain/types';
import {
    collectCharacterModifiers,
    getActionControllerId,
    getActionOwnerId,
    isCharacterModifier,
} from './disney_shared';

const JACK = 'nightmare_before_christmas_jack_skellington';
const DR_FINKELSTEIN = 'nightmare_before_christmas_dr_finkelstein';
const SALLY = 'nightmare_before_christmas_sally';
const LOCK_SHOCK_BARREL = 'nightmare_before_christmas_lock_shock_and_barrel';
const ZERO = 'nightmare_before_christmas_zero';
const HALLOWEEN_TOWN_FOLKS = 'nightmare_before_christmas_halloween_town_folks';
const CHRISTMAS_WILL_BE_OURS = 'nightmare_before_christmas_christmas_will_be_ours';
const GHOSTLY_PRESENTS = 'nightmare_before_christmas_ghostly_presents';
const OOGIE_BOOGIE = 'nightmare_before_christmas_oogie_boogie';
const SANDY_CLAWS_COSTUME = 'nightmare_before_christmas_sandy_claws_costume';
const WINTER_SURPRISE = 'nightmare_before_christmas_winter_surprise';
const ZOMBIE_DUCK_TOY = 'nightmare_before_christmas_zombie_duck_toy';
const JACK_O_LANTERN = 'nightmare_before_christmas_jack_o_lantern_in_the_box';

function jackOTheBoxHandRestriction({ state, playerId }: { state: SmashUpCore; playerId: PlayerId }): boolean {
    if (state.turnOrder[state.currentPlayerIndex] !== playerId) return false;
    return collectCharacterModifiers(state).some(({ action, host }) =>
        action.defId === JACK_O_LANTERN
        && host.controller === playerId
        && getActionControllerId(action) !== playerId);
}

function jackOTheBoxDrawBonus(state: SmashUpCore, playerId: PlayerId): number {
    if (isPlayerHandAdditionRestricted(state, playerId)) return 0;
    return collectCharacterModifiers(state).filter(({ action, host }) =>
        action.defId === JACK_O_LANTERN
        && host.controller === playerId
        && getActionControllerId(action) === playerId).length;
}

function ghostlyPresentsPlayMinionRestriction(ctx: RestrictionCheckContext): boolean {
    const basePower = ctx.extra?.basePower as number | undefined;
    if (basePower === undefined || basePower > 3) return false;
    return ctx.state.bases[ctx.baseIndex]?.minions.some(minion =>
        minion.controller === ctx.playerId
        && minion.attachedActions.some(action => action.defId === GHOSTLY_PRESENTS),
    ) ?? false;
}

const BASE_HALLOWEEN_TOWN = 'base_halloween_town';
const BASE_SPIRAL_HILL = 'base_spiral_hill';

type NightmareCardChoice = {
    cardUid?: string;
    defId?: string;
    ownerId?: PlayerId;
    zone?: 'hand' | 'discard';
    skip?: boolean;
};

type NightmareDeckCardChoice = { cardUid?: string; defId?: string };

type NightmareModifierChoice = {
    cardUid?: string;
    defId?: string;
    ownerId?: PlayerId;
    baseIndex?: number;
    hostUid?: string;
    hostDefId?: string;
    targetBaseIndex?: number;
    targetBaseDefId?: string;
    targetMinionUid?: string;
    targetMinionDefId?: string;
    mode?: 'counter' | 'draw';
    skip?: boolean;
};

function cardLabel(defId: string): string {
    return getCardDef(defId)?.name ?? defId;
}

function queueNightmarePrompt<T>(
    ctx: Pick<AbilityContext, 'matchState' | 'playerId' | 'now'>,
    sourceId: string,
    title: string,
    titleKey: string,
    options: PromptOption<T>[],
    targetType: SimpleChoiceTargetType = 'generic',
    continuationContext?: Record<string, unknown>,
    config: Partial<Pick<SimpleChoiceConfig, 'autoRefresh' | 'genericIntent' | 'multi' | 'responseValidationMode'>> = {},
): AbilityResult {
    const interaction = createSimpleChoice(
        `${sourceId}_${ctx.now}`,
        ctx.playerId,
        title,
        options,
        {
            ...config,
            titleKey,
            sourceId,
            targetType,
            autoResolveIfSingle: false,
            responseValidationMode: config.responseValidationMode ?? 'live',
            ...(targetType === 'generic' ? { genericIntent: 'card-pool' as const } : {}),
        },
    );
    if (continuationContext) {
        (interaction.data as { continuationContext?: Record<string, unknown> }).continuationContext = continuationContext;
    }
    return { events: [], matchState: queueInteraction(ctx.matchState, interaction) };
}

function playersInTurnOrderFrom(state: SmashUpCore, firstPlayerId: PlayerId): PlayerId[] {
    const players = state.turnOrder.filter(playerId => Boolean(state.players[playerId]));
    const firstIndex = players.indexOf(firstPlayerId);
    if (firstIndex <= 0) return players;
    return [...players.slice(firstIndex), ...players.slice(0, firstIndex)];
}

function queueBasePlayerPrompt<T>(params: {
    state: MatchState<SmashUpCore>;
    playerId: PlayerId;
    now: number;
    sourceId: string;
    title: string;
    titleKey: string;
    options: PromptOption<T>[];
    continuationContext: Record<string, unknown>;
    config?: Partial<Pick<SimpleChoiceConfig, 'multi' | 'responseValidationMode' | 'genericIntent'>>;
}): MatchState<SmashUpCore> {
    const interaction = createSimpleChoice(
        `${params.sourceId}_${params.playerId}_${params.now}`,
        params.playerId,
        params.title,
        params.options,
        {
            ...params.config,
            titleKey: params.titleKey,
            sourceId: params.sourceId,
            targetType: 'generic',
            autoResolveIfSingle: false,
            responseValidationMode: params.config?.responseValidationMode ?? 'live',
            genericIntent: params.config?.genericIntent ?? 'card-pool',
        },
    );
    (interaction.data as { continuationContext?: Record<string, unknown> }).continuationContext = params.continuationContext;
    return queueInteraction(params.state, interaction);
}

function buildCharacterModifierCardOptions(
    cards: CardInstance[],
    zone: 'hand' | 'discard',
): PromptOption<NightmareCardChoice>[] {
    return cards
        .filter(card => isCharacterModifier(card.defId))
        .map(card => ({
            id: `${zone}-${card.uid}`,
            label: cardLabel(card.defId),
            value: { cardUid: card.uid, defId: card.defId, ownerId: card.owner, zone },
            displayMode: 'card' as const,
            displayCard: { defId: card.defId, cardUid: card.uid },
        }));
}

function buildAttachedModifierOptions(
    state: SmashUpCore,
    baseIndex: number | undefined,
    playerId?: PlayerId,
    ownership: 'owner' | 'controller' = 'owner',
): PromptOption<NightmareModifierChoice>[] {
    return collectCharacterModifiers(state, baseIndex)
        .filter(entry => playerId === undefined || (ownership === 'controller'
            ? getActionControllerId(entry.action) === playerId
            : getActionOwnerId(entry.action) === playerId))
        .map(entry => ({
            id: `modifier-${entry.action.uid}`,
            label: `${cardLabel(entry.action.defId)} @ ${cardLabel(entry.host.defId)}`,
            value: {
                cardUid: entry.action.uid,
                defId: entry.action.defId,
                ownerId: getActionOwnerId(entry.action),
                baseIndex: entry.baseIndex,
                hostUid: entry.host.uid,
                hostDefId: entry.host.defId,
            },
            displayMode: 'card' as const,
            displayCard: { defId: entry.action.defId, cardUid: entry.action.uid },
        }));
}

function queueNextHalloweenTownPlayerPrompt(
    matchState: MatchState<SmashUpCore>,
    baseIndex: number,
    playerIds: PlayerId[],
    startIndex: number,
    now: number,
): MatchState<SmashUpCore> | undefined {
    for (let index = startIndex; index < playerIds.length; index += 1) {
        const playerId = playerIds[index];
        const options = buildAttachedModifierOptions(matchState.core, baseIndex, playerId, 'controller');
        if (options.length === 0) continue;
        return queueBasePlayerPrompt({
            state: matchState,
            playerId,
            now,
            sourceId: `${BASE_HALLOWEEN_TOWN}_modifiers`,
            title: 'Halloween Town：选择要洗入牌库的角色修正牌',
            titleKey: 'ui.base_halloween_town_modifiers_title',
            options,
            continuationContext: { baseIndex, playerIds, nextPlayerIndex: index + 1 },
            config: { multi: { min: 0, max: options.length } },
        });
    }
    return undefined;
}

function buildNightmareDeckCardOptions(
    state: SmashUpCore,
    playerId: PlayerId,
    cardUids: string[],
): PromptOption<NightmareDeckCardChoice>[] {
    const deck = state.players[playerId]?.deck ?? [];
    return cardUids.flatMap(cardUid => {
        const card = deck.find(candidate => candidate.uid === cardUid);
        return card ? [{
            id: `deck-${card.uid}`,
            label: cardLabel(card.defId),
            value: { cardUid: card.uid, defId: card.defId },
            displayMode: 'card' as const,
            displayCard: { defId: card.defId, cardUid: card.uid },
        }] : [];
    });
}

function queueHalloweenTownFolksPlacementPrompt(
    matchState: MatchState<SmashUpCore>,
    playerId: PlayerId,
    revealedCardUids: string[],
    drawnCardUid: string | undefined,
    now: number,
): MatchState<SmashUpCore> | undefined {
    const remainingCardUids = revealedCardUids.filter(cardUid => cardUid !== drawnCardUid);
    const options = buildNightmareDeckCardOptions(matchState.core, playerId, remainingCardUids);
    if (options.length === 0) return undefined;
    const interaction = createSimpleChoice(
        `${HALLOWEEN_TOWN_FOLKS}_place_${playerId}_${now}`,
        playerId,
        'Halloween Town Folks：选择放回牌库顶的牌',
        options,
        {
            sourceId: `${HALLOWEEN_TOWN_FOLKS}_place`,
            titleKey: 'ui.nightmare_before_christmas_halloween_town_folks_place_title',
            targetType: 'generic',
            genericIntent: 'card-pool',
            multi: { min: 0, max: options.length },
            autoResolveIfSingle: false,
            responseValidationMode: 'live',
        },
    );
    (interaction.data as { continuationContext?: Record<string, unknown> }).continuationContext = {
        revealedCardUids,
        drawnCardUid,
    };
    return queueInteraction(matchState, interaction);
}

function queueHalloweenTownFolksOrderPrompt(params: {
    state: MatchState<SmashUpCore>;
    playerId: PlayerId;
    cardUids: string[];
    drawnCardUid?: string;
    topCardUids: string[];
    bottomCardUids: string[];
    side: 'top' | 'bottom';
    now: number;
}): MatchState<SmashUpCore> | undefined {
    if (params.cardUids.length <= 1) return undefined;
    const options = buildNightmareDeckCardOptions(params.state.core, params.playerId, params.cardUids);
    if (options.length <= 1) return undefined;
    const sourceId = `${HALLOWEEN_TOWN_FOLKS}_order_${params.side}`;
    const interaction = createSimpleChoice(
        `${sourceId}_${params.playerId}_${params.now}`,
        params.playerId,
        `Halloween Town Folks：选择放在牌库${params.side === 'top' ? '顶' : '底'}的顺序`,
        options,
        {
            sourceId,
            titleKey: `ui.nightmare_before_christmas_halloween_town_folks_order_${params.side}_title`,
            targetType: 'generic',
            genericIntent: 'card-pool',
            multi: { min: options.length, max: options.length, ordered: true },
            autoResolveIfSingle: false,
            responseValidationMode: 'live',
        },
    );
    (interaction.data as { continuationContext?: Record<string, unknown> }).continuationContext = {
        drawnCardUid: params.drawnCardUid,
        topCardUids: params.topCardUids,
        bottomCardUids: params.bottomCardUids,
    };
    return queueInteraction(params.state, interaction);
}

function buildHalloweenTownFolksDeckReorderEvent(
    state: SmashUpCore,
    playerId: PlayerId,
    topCardUids: string[],
    bottomCardUids: string[],
    drawnCardUid: string | undefined,
    now: number,
): DeckReorderedEvent[] {
    const player = state.players[playerId];
    if (!player) return [];
    const placedUids = new Set([...topCardUids, ...bottomCardUids]);
    return [{
        type: SU_EVENTS.DECK_REORDERED,
        payload: {
            playerId,
            deckUids: [
                ...topCardUids,
                ...player.deck
                    .filter(card => card.uid !== drawnCardUid && !placedUids.has(card.uid))
                    .map(card => card.uid),
                ...bottomCardUids,
            ],
        },
        timestamp: now,
    } as DeckReorderedEvent];
}

function buildShuffleCardIntoDeckEvents(
    state: SmashUpCore,
    playerId: PlayerId,
    cardUid: string,
    random: RandomFn,
    now: number,
): SmashUpEvent[] {
    const player = state.players[playerId];
    if (!player) return [];
    const resolving = state.resolvingActions?.find(entry => entry.card.uid === cardUid);
    if (resolving) return [{
        type: SU_EVENTS.ACTION_RESOLUTION_DESTINATION_CHANGED,
        payload: { instanceId: resolving.instanceId, destination: 'shuffleDeck', destinationPlayerId: playerId },
        timestamp: now,
    }];
    const source = Object.entries(state.players).map(([sourcePlayerId, candidate]) => ({
        sourcePlayerId: sourcePlayerId as PlayerId,
        card: [...candidate.hand, ...candidate.deck, ...candidate.discard].find(candidateCard => candidateCard.uid === cardUid),
    })).find(candidate => candidate.card);
    if (!source?.card) return [];

    const moveToDeckEvents = buildValidatedCardToDeckBottomEvents(state, {
        cardUid,
        defId: source.card.defId,
        ownerId: playerId,
        sourcePlayerId: source.sourcePlayerId,
        sourceCardUid: cardUid,
        sourceDefId: WINTER_SURPRISE,
        sourceControllerId: playerId,
        reason: WINTER_SURPRISE,
        now,
        expectedLocation: 'any',
    });
    if (moveToDeckEvents.length === 0) return [];

    return [
        ...moveToDeckEvents,
        {
            type: SU_EVENTS.DECK_REORDERED,
            payload: {
                playerId,
                deckUids: random.shuffle([
                    ...player.deck.filter(card => card.uid !== cardUid).map(card => card.uid),
                    cardUid,
                ]),
            },
            timestamp: now,
        } as DeckReorderedEvent,
    ];
}

function validOrderedCardUids(value: unknown, expectedCardUids: string[], state: SmashUpCore, playerId: PlayerId): string[] | undefined {
    if (!Array.isArray(value)) return undefined;
    const selectedCardUids = (value as NightmareDeckCardChoice[])
        .map(choice => choice.cardUid)
        .filter((cardUid): cardUid is string => Boolean(cardUid));
    const deckCardUids = new Set(state.players[playerId]?.deck.map(card => card.uid) ?? []);
    if (
        selectedCardUids.length !== expectedCardUids.length
        || new Set(selectedCardUids).size !== expectedCardUids.length
        || selectedCardUids.some(cardUid => !expectedCardUids.includes(cardUid) || !deckCardUids.has(cardUid))
    ) return undefined;
    return selectedCardUids;
}

function buildSpiralHillOptions(
    state: SmashUpCore,
    baseIndex: number,
    playerId: PlayerId,
): PromptOption<NightmareCardChoice | NightmareModifierChoice>[] {
    return [
        createSkipOption('不返回角色修正牌', 'ui.skip') as PromptOption<NightmareCardChoice | NightmareModifierChoice>,
        ...buildCharacterModifierCardOptions(state.players[playerId]?.discard ?? [], 'discard'),
        ...buildAttachedModifierOptions(state, baseIndex, playerId),
    ];
}

function queueNextSpiralHillPlayerPrompt(
    matchState: MatchState<SmashUpCore>,
    baseIndex: number,
    playerIds: PlayerId[],
    startIndex: number,
    now: number,
): MatchState<SmashUpCore> | undefined {
    const base = matchState.core.bases[baseIndex];
    if (!base) return undefined;
    for (let index = startIndex; index < playerIds.length; index += 1) {
        const playerId = playerIds[index];
        if (!base.minions.some(minion => minion.controller === playerId)) continue;
        const options = buildSpiralHillOptions(matchState.core, baseIndex, playerId);
        if (options.length <= 1) continue;
        return queueBasePlayerPrompt({
            state: matchState,
            playerId,
            now,
            sourceId: `${BASE_SPIRAL_HILL}_modifier`,
            title: 'Spiral Hill：选择要返回手牌的角色修正牌',
            titleKey: 'ui.base_spiral_hill_modifier_title',
            options,
            continuationContext: { baseIndex, playerIds, nextPlayerIndex: index + 1 },
        });
    }
    return undefined;
}

function buildModifierMoveOptions(state: SmashUpCore): PromptOption<NightmareModifierChoice>[] {
    const modifiers = collectCharacterModifiers(state);
    const minions = state.bases.flatMap((base, baseIndex) =>
        base.minions.map(minion => ({ minion, baseIndex })));
    return modifiers.flatMap(entry =>
        minions
            .filter(destination => destination.minion.uid !== entry.host.uid)
            .map(destination => ({
                id: `move-${entry.action.uid}-${destination.minion.uid}`,
                label: `${cardLabel(entry.action.defId)} -> ${cardLabel(destination.minion.defId)}`,
                value: {
                    cardUid: entry.action.uid,
                    defId: entry.action.defId,
                    ownerId: getActionOwnerId(entry.action),
                    baseIndex: entry.baseIndex,
                    hostUid: entry.host.uid,
                    hostDefId: entry.host.defId,
                    targetBaseIndex: destination.baseIndex,
                    targetMinionUid: destination.minion.uid,
                    targetMinionDefId: destination.minion.defId,
                },
                displayMode: 'card' as const,
                displayCard: { defId: entry.action.defId, cardUid: entry.action.uid },
            })));
}

function findAttachedModifier(
    state: SmashUpCore,
    choice: NightmareModifierChoice,
) {
    if (!choice.cardUid || !choice.defId || choice.baseIndex === undefined || !choice.hostUid) return undefined;
    const host = state.bases[choice.baseIndex]?.minions.find(minion => minion.uid === choice.hostUid);
    const action = host?.attachedActions.find(candidate =>
        candidate.uid === choice.cardUid
        && candidate.defId === choice.defId
        && (choice.ownerId === undefined || getActionOwnerId(candidate) === choice.ownerId));
    return host && action ? { host, action, baseIndex: choice.baseIndex } : undefined;
}

function jackOnPlay(ctx: AbilityContext): AbilityResult {
    const options = buildCharacterModifierCardOptions(ctx.state.players[ctx.playerId]?.discard ?? [], 'discard');
    if (options.length === 0) {
        return { events: [buildAbilityFeedback(ctx.playerId, 'feedback.discard_empty', ctx.now)] };
    }
    if (ctx.matchState) {
        return queueNightmarePrompt(
            ctx,
            `${JACK}_recover`,
            'Jack Skellington：选择弃牌堆中的角色修正牌加入手牌',
            'ui.nightmare_before_christmas_jack_skellington_recover_title',
            options,
            'discard',
        );
    }
    return { events: [] };
}

function jackOnCharacterModifierPlayed(ctx: TriggerContext): SmashUpEvent[] | TriggerResult {
    if (ctx.triggerCardDefId === undefined || !isCharacterModifier(ctx.triggerCardDefId)) return [];
    if (ctx.playerId !== ctx.sourceControllerId || ctx.sourceBaseIndex === undefined || !ctx.sourceCardUid) return [];
    if (ctx.matchState) {
        const minionOptions: PromptOption<NightmareModifierChoice>[] = ctx.state.bases.flatMap((base, baseIndex) =>
            base.minions.map(minion => ({
                id: `counter-${baseIndex}-${minion.uid}`,
                label: `${cardLabel(minion.defId)} @ ${cardLabel(base.defId)}`,
                value: { mode: 'counter' as const, baseIndex, targetMinionUid: minion.uid, targetMinionDefId: minion.defId },
                displayMode: 'card' as const,
            })));
        return queueNightmarePrompt(
            { matchState: ctx.matchState, playerId: ctx.sourceControllerId, now: ctx.now },
            `${JACK}_trigger`,
            'Jack Skellington：选择角色放置 +1 指示物，或抽 1 张牌',
            'ui.nightmare_before_christmas_jack_skellington_trigger_title',
            [
                { id: 'draw', label: '抽 1 张牌', labelKey: 'ui.nightmare_before_christmas_jack_skellington_draw_option', value: { mode: 'draw' }, displayMode: 'button' },
                ...minionOptions,
            ],
            'generic',
            { sourceCardUid: ctx.sourceCardUid, sourceBaseIndex: ctx.sourceBaseIndex },
        ) as TriggerResult;
    }
    const base = ctx.state.bases[ctx.sourceBaseIndex];
    const target = base?.minions.find(minion => minion.controller === ctx.sourceControllerId);
    if (!target) {
        return buildStandardDrawEvents(ctx.state, ctx.sourceControllerId, 1, ctx.random, ctx.now);
    }
    return [{
        type: SU_EVENTS.POWER_COUNTER_ADDED,
        payload: {
            minionUid: target.uid,
            baseIndex: ctx.sourceBaseIndex,
            amount: 1,
            reason: JACK,
            sourcePlayerId: ctx.sourceControllerId,
            sourceCardUid: ctx.sourceCardUid,
            sourceDefId: JACK,
            sourceControllerId: ctx.sourceControllerId,
            sourceBaseIndex: ctx.sourceBaseIndex,
        },
        timestamp: ctx.now,
    } as SmashUpEvent];
}

function drFinkelsteinTalent(ctx: AbilityContext): AbilityResult {
    const options = buildModifierMoveOptions(ctx.state);
    if (options.length === 0) return { events: [buildAbilityFeedback(ctx.playerId, 'feedback.no_valid_target', ctx.now)] };
    if (ctx.matchState) {
        return queueNightmarePrompt(
            ctx,
            `${DR_FINKELSTEIN}_move_modifier`,
            'Dr. Finkelstein：选择要移动的角色修正牌和新角色',
            'ui.nightmare_before_christmas_dr_finkelstein_move_modifier_title',
            options,
        );
    }
    return { events: [] };
}

function sallyTalent(ctx: AbilityContext): AbilityResult {
    const options = buildCharacterModifierCardOptions(ctx.state.players[ctx.playerId]?.hand ?? [], 'hand');
    if (options.length === 0) return { events: [buildAbilityFeedback(ctx.playerId, 'feedback.no_valid_target', ctx.now)] };
    if (ctx.matchState) {
        return queueNightmarePrompt(
            ctx,
            `${SALLY}_play_modifier`,
            'Sally：选择要作为额外行动打出的角色修正牌',
            'ui.nightmare_before_christmas_sally_play_modifier_title',
            options,
            'hand',
        );
    }
    const card = ctx.state.players[ctx.playerId]?.hand.find(candidate => isCharacterModifier(candidate.defId));
    if (!card) return { events: [buildAbilityFeedback(ctx.playerId, 'feedback.no_valid_target', ctx.now)] };
    return { events: [grantContextualExtraAction(ctx, SALLY, { restrictToCardUid: card.uid })] };
}

function lockShockBarrelSpecial(ctx: AbilityContext): AbilityResult {
    const options = buildCharacterModifierCardOptions(ctx.state.players[ctx.playerId]?.hand ?? [], 'hand');
    if (options.length === 0) return { events: [buildAbilityFeedback(ctx.playerId, 'feedback.no_valid_target', ctx.now)] };
    if (ctx.matchState) {
        return queueNightmarePrompt(
            ctx,
            `${LOCK_SHOCK_BARREL}_play_modifier`,
            'Lock, Shock & Barrel：选择要打到计分基地的角色修正牌',
            'ui.nightmare_before_christmas_lock_shock_and_barrel_play_modifier_title',
            options,
            'hand',
            { baseIndex: ctx.baseIndex },
        );
    }
    const card = ctx.state.players[ctx.playerId]?.hand.find(candidate => isCharacterModifier(candidate.defId));
    if (!card) return { events: [buildAbilityFeedback(ctx.playerId, 'feedback.no_valid_target', ctx.now)] };
    return {
        events: [grantContextualExtraAction(ctx, LOCK_SHOCK_BARREL, {
            playTiming: 'immediate',
            restrictToBase: ctx.baseIndex,
            restrictToCardUid: card.uid,
        })],
    };
}

function zeroAfterScoring(ctx: TriggerContext): SmashUpEvent[] {
    if (!ctx.sourceCardUid || ctx.sourceBaseIndex === undefined || !ctx.sourceControllerId) return [];
    return [
        ...buildValidatedReturnEvents(ctx.state, {
        minionUid: ctx.sourceCardUid,
        minionDefId: ZERO,
        fromBaseIndex: ctx.sourceBaseIndex,
        toPlayerId: ctx.sourceOwnerPlayerId ?? ctx.sourceControllerId,
        reason: ZERO,
        now: ctx.now,
        sourcePlayerId: ctx.sourceControllerId,
        sourceCardUid: ctx.sourceCardUid,
        sourceDefId: ZERO,
        sourceControllerId: ctx.sourceControllerId,
        sourceBaseIndex: ctx.sourceBaseIndex,
        sourceKind: 'nonAction',
        }),
        grantContextualExtraMinion({
            playerId: ctx.sourceOwnerPlayerId ?? ctx.sourceControllerId,
            now: ctx.now,
            matchState: ctx.matchState,
        }, ZERO, undefined, {
            specificCardUid: ctx.sourceCardUid,
            excludedBaseIndex: ctx.sourceBaseIndex,
            playTiming: 'immediate',
        }),
    ];
}

function canTriggerZeroAfterScoring(ctx: TriggerContext): boolean {
    if (!ctx.sourceCardUid || ctx.sourceBaseIndex === undefined || !ctx.sourceControllerId) return false;
    return ctx.state.bases[ctx.sourceBaseIndex]?.minions.some(minion =>
        minion.uid === ctx.sourceCardUid
        && minion.defId === ZERO
        && minion.controller === ctx.sourceControllerId,
    ) ?? false;
}

function halloweenTownFolks(ctx: AbilityContext): AbilityResult {
    const player = ctx.state.players[ctx.playerId];
    const revealed = player?.deck.slice(0, 3) ?? [];
    if (revealed.length === 0) {
        return { events: [buildAbilityFeedback(ctx.playerId, 'feedback.deck_empty', ctx.now)] };
    }
    const revealedCardUids = revealed.map(card => card.uid);
    const matchingModifiers = revealed.filter(card => isCharacterModifier(card.defId));
    const events: SmashUpEvent[] = [
        inspectDeck(ctx.playerId, ctx.playerId, revealed.length, HALLOWEEN_TOWN_FOLKS, ctx.now),
        revealDeckTop(
            ctx.playerId,
            'all',
            revealed.map(card => ({ uid: card.uid, defId: card.defId })),
            revealed.length,
            HALLOWEEN_TOWN_FOLKS,
            ctx.now,
            ctx.playerId,
        ),
    ];

    if (ctx.matchState) {
        if (matchingModifiers.length > 0) {
            const prompt = queueBasePlayerPrompt({
                state: ctx.matchState,
                playerId: ctx.playerId,
                now: ctx.now,
                sourceId: `${HALLOWEEN_TOWN_FOLKS}_draw`,
                title: 'Halloween Town Folks：选择一张角色修正牌摸入手牌',
                titleKey: 'ui.nightmare_before_christmas_halloween_town_folks_draw_title',
                options: buildNightmareDeckCardOptions(ctx.state, ctx.playerId, matchingModifiers.map(card => card.uid)),
                continuationContext: { revealedCardUids },
            });
            return { events, matchState: prompt };
        }
        const prompt = queueHalloweenTownFolksPlacementPrompt(ctx.matchState, ctx.playerId, revealedCardUids, undefined, ctx.now);
        return { events, ...(prompt ? { matchState: prompt } : {}) };
    }

    const picked = matchingModifiers[0];
    const remainingUids = revealedCardUids.filter(cardUid => cardUid !== picked?.uid);
    if (picked) {
        events.push({
            type: SU_EVENTS.CARDS_DRAWN,
            payload: { playerId: ctx.playerId, count: 1, cardUids: [picked.uid] },
            timestamp: ctx.now,
        } as CardsDrawnEvent);
    }
    events.push(...buildHalloweenTownFolksDeckReorderEvent(ctx.state, ctx.playerId, remainingUids, [], picked?.uid, ctx.now));
    return { events };
}

function christmasWillBeOurs(ctx: AbilityContext): AbilityResult {
    if (!ctx.matchState) return { events: [] };
    const otherPlayerIds = Object.keys(ctx.state.players).filter(playerId => playerId !== ctx.playerId);
    if (otherPlayerIds.length === 0) return { events: [] };
    if (otherPlayerIds.length === 1) return { events: revealChristmasHand(ctx.state, ctx.playerId, otherPlayerIds[0], ctx.now) };
    return queueNightmarePrompt(
        ctx,
        `${CHRISTMAS_WILL_BE_OURS}_choose_player`,
        '圣诞节将属于我们！选择要查看哪位玩家的手牌',
        'ui.nightmare_before_christmas_christmas_choose_player_title',
        buildPlayerTargetOptions(otherPlayerIds.map(targetPlayerId => ({ label: `玩家 ${targetPlayerId}`, targetPlayerId })), {
            state: ctx.state, sourcePlayerId: ctx.playerId,
        }),
        'player',
    );
}

function revealChristmasHand(state: SmashUpCore, playerId: PlayerId, targetPlayerId: PlayerId, now: number): SmashUpEvent[] {
    const target = state.players[targetPlayerId];
    if (!target || targetPlayerId === playerId) return [];
    return [
        revealHand(targetPlayerId, playerId, target.hand.map(({ uid, defId }) => ({ uid, defId })), CHRISTMAS_WILL_BE_OURS, now, playerId),
        grantContextualExtraAction({ playerId, now }, CHRISTMAS_WILL_BE_OURS, {
            playTiming: 'immediate', borrowActionFromPlayerId: targetPlayerId,
        }),
    ];
}

function ghostlyPresents(ctx: AbilityContext): AbilityResult {
    const target = ctx.state.bases[ctx.baseIndex]?.minions.find(minion => minion.uid === ctx.targetMinionUid);
    if (!target || target.controller !== ctx.playerId) return { events: [] };
    return {
        events: [
            {
                type: SU_EVENTS.ONGOING_DETACHED,
                payload: {
                    cardUid: ctx.cardUid,
                    defId: ctx.defId,
                    ownerId: ctx.playerId,
                    reason: GHOSTLY_PRESENTS,
                    sourcePlayerId: ctx.playerId,
                    sourceCardUid: ctx.cardUid,
                    sourceDefId: ctx.defId,
                    sourceControllerId: ctx.playerId,
                    sourceBaseIndex: ctx.baseIndex,
                },
                timestamp: ctx.now,
            } as OngoingDetachedEvent,
            grantContextualExtraMinion(ctx, GHOSTLY_PRESENTS, undefined, { powerMax: 3 }),
        ],
    };
}

function oogieBoogie(ctx: AbilityContext): AbilityResult {
    const base = ctx.state.bases[ctx.baseIndex];
    const target = base?.minions.find(minion => minion.uid === ctx.targetMinionUid);
    if (!target) return { events: [] };
    const options = ctx.state.bases
        .map((candidateBase, targetBaseIndex) => ({
            id: `base-${targetBaseIndex}`,
            label: cardLabel(candidateBase.defId),
            value: {
                baseIndex: ctx.baseIndex,
                hostUid: target.uid,
                hostDefId: target.defId,
                targetBaseIndex,
                targetBaseDefId: candidateBase.defId,
            },
            displayMode: 'button' as const,
        }))
        .filter(option => option.value.targetBaseIndex !== ctx.baseIndex);
    if (options.length === 0) return { events: [] };
    if (ctx.matchState) {
        return queueNightmarePrompt(
            ctx,
            `${OOGIE_BOOGIE}_move_character`,
            'Oogie Boogie：选择是否移动这个角色到另一个基地',
            'ui.nightmare_before_christmas_oogie_boogie_move_character_title',
            [createSkipOption('不移动', 'ui.skip') as PromptOption<NightmareModifierChoice>, ...options],
            'base',
            { sourceCardUid: ctx.cardUid, sourceDefId: ctx.defId },
            { autoRefresh: 'base' },
        );
    }
    return { events: [] };
}

function winterSurprise(ctx: AbilityContext): AbilityResult {
    const options = buildCharacterModifierCardOptions(ctx.state.players[ctx.playerId]?.discard ?? [], 'discard');
    if (ctx.matchState && options.length > 0) {
        return queueNightmarePrompt(
            ctx,
            `${WINTER_SURPRISE}_play_modifier`,
            'Winter Surprise：选择弃牌堆中的角色修正牌作为额外行动打出',
            'ui.nightmare_before_christmas_winter_surprise_play_modifier_title',
            options,
            'discard',
            { sourceCardUid: ctx.cardUid, sourceDefId: ctx.defId, sourceBaseIndex: ctx.baseIndex },
        );
    }
    return {
        events: buildShuffleCardIntoDeckEvents(ctx.state, ctx.playerId, ctx.cardUid, ctx.random, ctx.now),
    };
}

function sandyClawsAfterScoring(ctx: TriggerContext): SmashUpEvent[] {
    if (!ctx.sourceCardUid || ctx.sourceBaseIndex === undefined || !ctx.sourceControllerId) return [];
    const base = ctx.state.bases[ctx.sourceBaseIndex];
    const host = base?.minions.find(minion => minion.attachedActions.some(action => action.uid === ctx.sourceCardUid));
    if (!host) return [];
    return [
        ...buildValidatedReturnEvents(ctx.state, {
            minionUid: host.uid,
            minionDefId: host.defId,
            fromBaseIndex: ctx.sourceBaseIndex,
            toPlayerId: host.owner,
            reason: SANDY_CLAWS_COSTUME,
            now: ctx.now,
            sourcePlayerId: ctx.sourceControllerId,
            sourceCardUid: ctx.sourceCardUid,
            sourceDefId: SANDY_CLAWS_COSTUME,
            sourceControllerId: ctx.sourceControllerId,
            sourceBaseIndex: ctx.sourceBaseIndex,
            sourceKind: 'action',
        }),
        ...buildValidatedCardToDeckBottomEvents(ctx.state, {
            cardUid: ctx.sourceCardUid,
            defId: SANDY_CLAWS_COSTUME,
            ownerId: ctx.sourceControllerId,
            reason: SANDY_CLAWS_COSTUME,
            now: ctx.now,
            sourcePlayerId: ctx.sourceOwnerPlayerId ?? ctx.sourceControllerId,
            sourceCardUid: ctx.sourceCardUid,
            sourceDefId: SANDY_CLAWS_COSTUME,
            sourceControllerId: ctx.sourceControllerId,
            sourceBaseIndex: ctx.sourceBaseIndex,
            expectedLocation: 'bases',
        }).filter((event): event is CardToDeckBottomEvent => event.type === SU_EVENTS.CARD_TO_DECK_BOTTOM),
    ];
}

function canTriggerSandyClawsAfterScoring(ctx: TriggerContext): boolean {
    if (!ctx.sourceCardUid || ctx.sourceBaseIndex === undefined || !ctx.sourceControllerId) return false;
    const base = ctx.state.bases[ctx.sourceBaseIndex];
    return base?.minions.some(minion =>
        minion.attachedActions.some(action =>
            action.uid === ctx.sourceCardUid
            && action.defId === SANDY_CLAWS_COSTUME,
        ),
    ) ?? false;
}

function canDestroyOogieBoogie(ctx: TriggerContext): boolean {
    if (!ctx.sourceCardUid || ctx.sourceBaseIndex === undefined) return false;
    const base = ctx.state.bases[ctx.sourceBaseIndex];
    const host = base?.minions.find(minion => minion.attachedActions.some(action =>
        action.uid === ctx.sourceCardUid && action.defId === OOGIE_BOOGIE));
    return Boolean(host && base?.minions.some(minion =>
        minion.uid !== host.uid && getEffectivePower(ctx.state, minion, ctx.sourceBaseIndex!) >= 5));
}

function destroyOogieBoogie(ctx: TriggerContext): SmashUpEvent[] {
    if (!ctx.sourceCardUid || ctx.sourceBaseIndex === undefined) return [];
    return buildValidatedOngoingDetachEvents(ctx.state, {
        cardUid: ctx.sourceCardUid,
        defId: OOGIE_BOOGIE,
        reason: OOGIE_BOOGIE,
        now: ctx.now,
        expectedLocation: 'minion',
        isDestruction: true,
        destination: 'discard',
        sourcePlayerId: ctx.playerId,
        sourceCardUid: ctx.sourceCardUid,
        sourceDefId: OOGIE_BOOGIE,
        sourceControllerId: ctx.sourceControllerId,
        sourceBaseIndex: ctx.sourceBaseIndex,
    });
}

function halloweenTownAfterScoring(ctx: BaseAbilityContext): AbilityResult {
    const base = ctx.state.bases[ctx.baseIndex];
    if (!base) return { events: [] };
    if (ctx.matchState) {
        const playerIds = playersInTurnOrderFrom(ctx.state, ctx.playerId);
        const matchState = queueNextHalloweenTownPlayerPrompt(ctx.matchState, ctx.baseIndex, playerIds, 0, ctx.now);
        if (matchState) return { events: [], matchState };
    }
    const selected = base.minions.flatMap(minion =>
        minion.attachedActions
            .filter(action => isCharacterModifier(action.defId) && getActionControllerId(action) === ctx.playerId)
            .map(action => ({ action, ownerId: getActionOwnerId(action) })));
    if (selected.length === 0) return { events: [] };

    const events: SmashUpEvent[] = [];
    const selectedByOwner = new Map<PlayerId, string[]>();
    for (const { action, ownerId } of selected) {
        events.push(...buildValidatedOngoingDetachEvents(ctx.state, {
            cardUid: action.uid,
            defId: action.defId,
            ownerId,
            reason: BASE_HALLOWEEN_TOWN,
            now: ctx.now,
            expectedLocation: 'minion',
            sourcePlayerId: ctx.playerId,
            sourceDefId: BASE_HALLOWEEN_TOWN,
            sourceControllerId: ctx.playerId,
            sourceBaseIndex: ctx.baseIndex,
        }));
        selectedByOwner.set(ownerId, [...(selectedByOwner.get(ownerId) ?? []), action.uid]);
    }
    for (const [ownerId, cardUids] of selectedByOwner) {
        const owner = ctx.state.players[ownerId];
        if (!owner) continue;
        const deckUids = [
            ...owner.deck.map(card => card.uid),
            ...cardUids,
        ];
        events.push({
            type: SU_EVENTS.DECK_REORDERED,
            payload: {
                playerId: ownerId,
                deckUids: ctx.random ? ctx.random.shuffle(deckUids) : deckUids,
            },
            timestamp: ctx.now,
        } as DeckReorderedEvent);
    }
    return { events };
}

function spiralHillAfterScoring(ctx: BaseAbilityContext): AbilityResult {
    const base = ctx.state.bases[ctx.baseIndex];
    if (!base) return { events: [] };
    if (ctx.matchState) {
        const playerIds = playersInTurnOrderFrom(ctx.state, ctx.playerId);
        const matchState = queueNextSpiralHillPlayerPrompt(ctx.matchState, ctx.baseIndex, playerIds, 0, ctx.now);
        if (matchState) return { events: [], matchState };
    }
    return { events: [] };
}

function zombieDuckToyVp(state: SmashUpCore, baseIndex: number, playerId: PlayerId, currentVp: number): number {
    if (currentVp <= 0) return 0;
    const base = state.bases[baseIndex];
    if (!base) return 0;
    let delta = 0;
    for (const host of base.minions) {
        for (const action of host.attachedActions) {
            if (action.defId !== ZOMBIE_DUCK_TOY) continue;
            const controllerId = getActionControllerId(action);
            if (host.controller === controllerId && playerId === controllerId) delta += 1;
            if (host.controller !== controllerId && playerId === host.controller) delta -= 1;
        }
    }
    return delta;
}

export function registerNightmareBeforeChristmasAbilities(): void {
    registerRestriction(GHOSTLY_PRESENTS, 'play_minion', ghostlyPresentsPlayMinionRestriction);
    registerRestriction(JACK_O_LANTERN, 'hand_add', jackOTheBoxHandRestriction, { global: true });
    registerDrawPhaseBonus(JACK_O_LANTERN, jackOTheBoxDrawBonus);

    registerInteractionHandler(`${CHRISTMAS_WILL_BE_OURS}_choose_player`, (state, playerId, value, _data, _random, timestamp) => {
        const targetPlayerId = (value as { targetPlayerId?: PlayerId } | undefined)?.targetPlayerId;
        return { state, events: targetPlayerId === undefined ? [] : revealChristmasHand(state.core, playerId, targetPlayerId, timestamp) };
    });
    registerInteractionHandler(`${HALLOWEEN_TOWN_FOLKS}_draw`, (state, playerId, value, data, _random, timestamp) => {
        const selected = value as NightmareDeckCardChoice;
        const continuation = data?.continuationContext as { revealedCardUids?: string[] } | undefined;
        const revealedCardUids = continuation?.revealedCardUids ?? [];
        const card = selected.cardUid && selected.defId && revealedCardUids.includes(selected.cardUid)
            ? state.core.players[playerId]?.deck.find(candidate =>
                candidate.uid === selected.cardUid
                && candidate.defId === selected.defId
                && isCharacterModifier(candidate.defId))
            : undefined;
        const placementState = queueHalloweenTownFolksPlacementPrompt(
            state,
            playerId,
            revealedCardUids,
            card?.uid,
            timestamp,
        );
        return {
            state: placementState ?? state,
            events: card ? [{
                type: SU_EVENTS.CARDS_DRAWN,
                payload: { playerId, count: 1, cardUids: [card.uid] },
                timestamp,
            } as CardsDrawnEvent] : [],
        };
    });
    registerInteractionHandler(`${HALLOWEEN_TOWN_FOLKS}_place`, (state, playerId, value, data, _random, timestamp) => {
        const continuation = data?.continuationContext as { revealedCardUids?: string[]; drawnCardUid?: string } | undefined;
        const revealedCardUids = continuation?.revealedCardUids ?? [];
        const remainingCardUids = revealedCardUids.filter(cardUid => cardUid !== continuation?.drawnCardUid);
        const requestedTopUids = (Array.isArray(value) ? value : []) as NightmareDeckCardChoice[];
        const selectedTopUids = requestedTopUids
            .map(choice => choice.cardUid)
            .filter((cardUid): cardUid is string => cardUid !== undefined
                && remainingCardUids.includes(cardUid)
                && Boolean(state.core.players[playerId]?.deck.some(card => card.uid === cardUid)));
        const topCardUids = [...new Set(selectedTopUids)];
        const topOrderState = queueHalloweenTownFolksOrderPrompt({
            state,
            playerId,
            cardUids: topCardUids,
            drawnCardUid: continuation?.drawnCardUid,
            topCardUids,
            bottomCardUids: remainingCardUids.filter(cardUid => !topCardUids.includes(cardUid)),
            side: 'top',
            now: timestamp,
        });
        if (topOrderState) return { state: topOrderState, events: [] };

        const bottomCardUids = remainingCardUids.filter(cardUid => !topCardUids.includes(cardUid));
        const bottomOrderState = queueHalloweenTownFolksOrderPrompt({
            state,
            playerId,
            cardUids: bottomCardUids,
            drawnCardUid: continuation?.drawnCardUid,
            topCardUids,
            bottomCardUids,
            side: 'bottom',
            now: timestamp,
        });
        if (bottomOrderState) return { state: bottomOrderState, events: [] };
        return {
            state,
            events: buildHalloweenTownFolksDeckReorderEvent(state.core, playerId, topCardUids, bottomCardUids, continuation?.drawnCardUid, timestamp),
        };
    });
    registerInteractionHandler(`${HALLOWEEN_TOWN_FOLKS}_order_top`, (state, playerId, value, data, _random, timestamp) => {
        const continuation = data?.continuationContext as { drawnCardUid?: string; topCardUids?: string[]; bottomCardUids?: string[] } | undefined;
        const topCardUids = continuation?.topCardUids ?? [];
        const bottomCardUids = continuation?.bottomCardUids ?? [];
        const orderedTopCardUids = validOrderedCardUids(value, topCardUids, state.core, playerId) ?? topCardUids;
        const bottomOrderState = queueHalloweenTownFolksOrderPrompt({
            state,
            playerId,
            cardUids: bottomCardUids,
            drawnCardUid: continuation?.drawnCardUid,
            topCardUids: orderedTopCardUids,
            bottomCardUids,
            side: 'bottom',
            now: timestamp,
        });
        if (bottomOrderState) return { state: bottomOrderState, events: [] };
        return {
            state,
            events: buildHalloweenTownFolksDeckReorderEvent(state.core, playerId, orderedTopCardUids, bottomCardUids, continuation?.drawnCardUid, timestamp),
        };
    });
    registerInteractionHandler(`${HALLOWEEN_TOWN_FOLKS}_order_bottom`, (state, playerId, value, data, _random, timestamp) => {
        const continuation = data?.continuationContext as { drawnCardUid?: string; topCardUids?: string[]; bottomCardUids?: string[] } | undefined;
        const topCardUids = continuation?.topCardUids ?? [];
        const bottomCardUids = continuation?.bottomCardUids ?? [];
        const orderedBottomCardUids = validOrderedCardUids(value, bottomCardUids, state.core, playerId) ?? bottomCardUids;
        return {
            state,
            events: buildHalloweenTownFolksDeckReorderEvent(state.core, playerId, topCardUids, orderedBottomCardUids, continuation?.drawnCardUid, timestamp),
        };
    });
    registerInteractionHandler(`${JACK}_recover`, (state, playerId, value, _data, _random, timestamp) => {
        const selected = value as NightmareCardChoice;
        const card = selected.cardUid && selected.defId
            ? state.core.players[playerId]?.discard.find(candidate =>
                candidate.uid === selected.cardUid
                && candidate.defId === selected.defId
                && isCharacterModifier(candidate.defId))
            : undefined;
        return {
            state,
            events: card
                ? [recoverCardsFromDiscard(playerId, [card.uid], JACK, timestamp)]
                : [],
        };
    });

    registerInteractionHandler(`${JACK}_trigger`, (state, playerId, value, data, random, timestamp) => {
        const selected = value as NightmareModifierChoice;
        const continuation = data?.continuationContext as { sourceCardUid?: string; sourceBaseIndex?: number } | undefined;
        if (selected.mode === 'draw') {
            return {
                state,
                events: buildStandardDrawEvents(state.core, playerId, 1, random, timestamp),
            };
        }
        const target = selected.baseIndex !== undefined && selected.targetMinionUid
            ? state.core.bases[selected.baseIndex]?.minions.find(minion => minion.uid === selected.targetMinionUid)
            : undefined;
        return {
            state,
            events: target && selected.baseIndex !== undefined
                ? [{
                    type: SU_EVENTS.POWER_COUNTER_ADDED,
                    payload: {
                        minionUid: target.uid,
                        baseIndex: selected.baseIndex,
                        amount: 1,
                        reason: JACK,
                        sourcePlayerId: playerId,
                        sourceCardUid: continuation?.sourceCardUid,
                        sourceDefId: JACK,
                        sourceControllerId: playerId,
                        sourceBaseIndex: continuation?.sourceBaseIndex,
                    },
                    timestamp,
                } as SmashUpEvent]
                : [],
        };
    });

    registerInteractionHandler(`${DR_FINKELSTEIN}_move_modifier`, (state, playerId, value, _data, _random, timestamp) => {
        const selected = value as NightmareModifierChoice;
        const modifier = findAttachedModifier(state.core, selected);
        const destination = selected.targetBaseIndex !== undefined && selected.targetMinionUid
            ? state.core.bases[selected.targetBaseIndex]?.minions.find(minion =>
                minion.uid === selected.targetMinionUid
                && minion.uid !== selected.hostUid)
            : undefined;
        if (modifier?.action.defId === GHOSTLY_PRESENTS && destination?.controller === playerId) {
            const detached = buildValidatedOngoingDetachEvents(state.core, {
                cardUid: modifier.action.uid,
                defId: modifier.action.defId,
                ownerId: getActionOwnerId(modifier.action),
                reason: GHOSTLY_PRESENTS,
                now: timestamp,
                expectedLocation: 'minion',
                sourcePlayerId: playerId,
                sourceDefId: GHOSTLY_PRESENTS,
                sourceControllerId: playerId,
                sourceBaseIndex: modifier.baseIndex,
            });
            return {
                state,
                events: detached.length > 0
                    ? [
                        ...detached,
                        grantContextualExtraMinion(
                            { playerId, now: timestamp, matchState: state },
                            GHOSTLY_PRESENTS,
                            undefined,
                            { powerMax: 3 },
                        ),
                    ]
                    : [],
            };
        }
        return {
            state,
            events: modifier && destination && selected.targetBaseIndex !== undefined
                ? [{
                    type: SU_EVENTS.ONGOING_ATTACHED,
                    payload: {
                        cardUid: modifier.action.uid,
                        defId: modifier.action.defId,
                        ownerId: getActionOwnerId(modifier.action),
                        sourcePlayerId: playerId,
                        targetType: 'minion',
                        targetBaseIndex: selected.targetBaseIndex,
                        targetMinionUid: destination.uid,
                        metadata: modifier.action.metadata,
                        talentUsed: modifier.action.talentUsed,
                    },
                    timestamp,
                } as OngoingAttachedEvent]
                : [],
        };
    });

    registerInteractionHandler(`${SALLY}_play_modifier`, (state, playerId, value, _data, _random, timestamp) => {
        const selected = value as NightmareCardChoice;
        const card = selected.cardUid && selected.defId
            ? state.core.players[playerId]?.hand.find(candidate =>
                candidate.uid === selected.cardUid
                && candidate.defId === selected.defId
                && isCharacterModifier(candidate.defId))
            : undefined;
        return {
            state,
            events: card
                ? [grantContextualExtraAction({ playerId, now: timestamp, matchState: state }, SALLY, { restrictToCardUid: card.uid })]
                : [],
        };
    });

    registerInteractionHandler(`${LOCK_SHOCK_BARREL}_play_modifier`, (state, playerId, value, data, _random, timestamp) => {
        const selected = value as NightmareCardChoice;
        const continuation = data?.continuationContext as { baseIndex?: number } | undefined;
        const card = selected.cardUid && selected.defId
            ? state.core.players[playerId]?.hand.find(candidate =>
                candidate.uid === selected.cardUid
                && candidate.defId === selected.defId
                && isCharacterModifier(candidate.defId))
            : undefined;
        return {
            state,
            events: card && continuation?.baseIndex !== undefined
                ? [grantContextualExtraAction({ playerId, now: timestamp, matchState: state }, LOCK_SHOCK_BARREL, {
                    playTiming: 'immediate',
                    restrictToBase: continuation.baseIndex,
                    restrictToCardUid: card.uid,
                })]
                : [],
        };
    });

    registerInteractionHandler(`${OOGIE_BOOGIE}_move_character`, (state, playerId, value, data, _random, timestamp) => {
        const selected = value as NightmareModifierChoice;
        if (selected.skip) return { state, events: [] };
        const continuation = data?.continuationContext as { sourceCardUid?: string; sourceDefId?: string } | undefined;
        const target = selected.baseIndex !== undefined && selected.hostUid
            ? state.core.bases[selected.baseIndex]?.minions.find(minion => minion.uid === selected.hostUid)
            : undefined;
        const destination = selected.targetBaseIndex !== undefined ? state.core.bases[selected.targetBaseIndex] : undefined;
        return {
            state,
            events: target && destination && selected.baseIndex !== undefined && selected.targetBaseIndex !== undefined && selected.targetBaseIndex !== selected.baseIndex
                ? [{
                    type: SU_EVENTS.MINION_MOVED,
                    payload: {
                        minionUid: target.uid,
                        minionDefId: target.defId,
                        fromBaseIndex: selected.baseIndex,
                        toBaseIndex: selected.targetBaseIndex,
                        sourcePlayerId: playerId,
                        sourceCardUid: continuation?.sourceCardUid,
                        sourceDefId: continuation?.sourceDefId ?? OOGIE_BOOGIE,
                        sourceControllerId: playerId,
                        sourceBaseIndex: selected.baseIndex,
                        reason: OOGIE_BOOGIE,
                    },
                    timestamp,
                } as SmashUpEvent]
                : [],
        };
    });

    registerInteractionHandler(`${WINTER_SURPRISE}_play_modifier`, (state, playerId, value, data, random, timestamp) => {
        const selected = value as NightmareCardChoice;
        const continuation = data?.continuationContext as { sourceCardUid?: string; sourceDefId?: string; sourceBaseIndex?: number } | undefined;
        const card = selected.cardUid && selected.defId
            ? state.core.players[playerId]?.discard.find(candidate =>
                candidate.uid === selected.cardUid
                && candidate.defId === selected.defId
                && isCharacterModifier(candidate.defId))
            : undefined;
        const events: SmashUpEvent[] = [];
        if (card) {
            events.push(
                recoverCardsFromDiscard(playerId, [card.uid], WINTER_SURPRISE, timestamp),
                grantContextualExtraAction({ playerId, now: timestamp, matchState: state }, WINTER_SURPRISE, { restrictToCardUid: card.uid }),
            );
        }
        if (continuation?.sourceCardUid) {
            events.push(...buildShuffleCardIntoDeckEvents(
                state.core,
                playerId,
                continuation.sourceCardUid,
                random,
                timestamp,
            ));
        }
        return { state, events };
    });

    registerInteractionHandler(`${BASE_HALLOWEEN_TOWN}_modifiers`, (state, playerId, value, data, random, timestamp) => {
        const choices = (Array.isArray(value) ? value : value ? [value] : []) as NightmareModifierChoice[];
        const continuation = data?.continuationContext as { baseIndex?: number; playerIds?: PlayerId[]; nextPlayerIndex?: number } | undefined;
        const selected = [...new Set(choices.map(choice => choice.cardUid).filter((cardUid): cardUid is string => Boolean(cardUid)))]
            .map(cardUid => {
                const choice = choices.find(candidate => candidate.cardUid === cardUid);
                return choice
                    ? findAttachedModifier(state.core, {
                        ...choice,
                        baseIndex: continuation?.baseIndex ?? choice.baseIndex,
                    })
                    : undefined;
            })
            .filter((entry): entry is NonNullable<typeof entry> => entry !== undefined
                && getActionControllerId(entry.action) === playerId);
        const events: SmashUpEvent[] = [];
        const selectedByOwner = new Map<PlayerId, string[]>();
        for (const { action, baseIndex } of selected) {
            const ownerId = getActionOwnerId(action);
            events.push(...buildValidatedOngoingDetachEvents(state.core, {
                cardUid: action.uid,
                defId: action.defId,
                ownerId,
                reason: BASE_HALLOWEEN_TOWN,
                now: timestamp,
                expectedLocation: 'minion',
                sourcePlayerId: playerId,
                sourceDefId: BASE_HALLOWEEN_TOWN,
                sourceControllerId: playerId,
                sourceBaseIndex: baseIndex,
            }));
            selectedByOwner.set(ownerId, [...(selectedByOwner.get(ownerId) ?? []), action.uid]);
        }
        for (const [ownerId, cardUids] of selectedByOwner) {
            const owner = state.core.players[ownerId];
            if (!owner) continue;
            events.push({
                type: SU_EVENTS.DECK_REORDERED,
                payload: {
                    playerId: ownerId,
                    deckUids: random.shuffle([...owner.deck.map(card => card.uid), ...cardUids]),
                },
                timestamp,
            } as DeckReorderedEvent);
        }
        const nextState = continuation?.baseIndex !== undefined && continuation.playerIds
            ? queueNextHalloweenTownPlayerPrompt(state, continuation.baseIndex, continuation.playerIds, continuation.nextPlayerIndex ?? 0, timestamp)
            : undefined;
        return { state: nextState ?? state, events };
    });

    registerInteractionHandler(`${BASE_SPIRAL_HILL}_modifier`, (state, playerId, value, data, _random, timestamp) => {
        const selected = value as NightmareCardChoice & NightmareModifierChoice;
        const continuation = data?.continuationContext as { baseIndex?: number; playerIds?: PlayerId[]; nextPlayerIndex?: number } | undefined;
        if (selected.skip) {
            const nextState = continuation?.baseIndex !== undefined && continuation.playerIds
                ? queueNextSpiralHillPlayerPrompt(state, continuation.baseIndex, continuation.playerIds, continuation.nextPlayerIndex ?? 0, timestamp)
                : undefined;
            return { state: nextState ?? state, events: [] };
        }
        let events: SmashUpEvent[] = [];
        if (selected.zone === 'discard' && selected.cardUid && selected.defId) {
            const card = state.core.players[playerId]?.discard.find(candidate =>
                candidate.uid === selected.cardUid
                && candidate.defId === selected.defId
                && isCharacterModifier(candidate.defId));
            events = card ? [recoverCardsFromDiscard(playerId, [card.uid], BASE_SPIRAL_HILL, timestamp)] : [];
        } else {
            const modifier = findAttachedModifier(state.core, { ...selected, baseIndex: continuation?.baseIndex ?? selected.baseIndex, ownerId: playerId });
            events = modifier
                ? buildValidatedOngoingDetachEvents(state.core, {
                    cardUid: modifier.action.uid,
                    defId: modifier.action.defId,
                    ownerId: playerId,
                    reason: BASE_SPIRAL_HILL,
                    now: timestamp,
                    expectedLocation: 'minion',
                    destination: 'hand',
                    sourcePlayerId: playerId,
                    sourceDefId: BASE_SPIRAL_HILL,
                    sourceControllerId: playerId,
                    sourceBaseIndex: modifier.baseIndex,
                })
                : [];
        }
        const nextState = continuation?.baseIndex !== undefined && continuation.playerIds
            ? queueNextSpiralHillPlayerPrompt(state, continuation.baseIndex, continuation.playerIds, continuation.nextPlayerIndex ?? 0, timestamp)
            : undefined;
        return { state: nextState ?? state, events };
    });

    registerAbilityProgram(JACK, 'onPlay', { program: createEffectProgram(jackOnPlay) });
    registerAbilityProgram(DR_FINKELSTEIN, 'talent', { program: createEffectProgram(drFinkelsteinTalent) });
    registerAbilityProgram(SALLY, 'talent', { program: createEffectProgram(sallyTalent) });
    registerAbilityProgram(LOCK_SHOCK_BARREL, 'special', { program: createEffectProgram(lockShockBarrelSpecial) });
    registerAbilityProgram(HALLOWEEN_TOWN_FOLKS, 'onPlay', { program: createEffectProgram(halloweenTownFolks) });
    registerAbilityProgram(CHRISTMAS_WILL_BE_OURS, 'onPlay', { program: createEffectProgram(christmasWillBeOurs) });
    registerAbilityProgram(GHOSTLY_PRESENTS, 'onPlay', { program: createEffectProgram(ghostlyPresents) });
    registerAbilityProgram(OOGIE_BOOGIE, 'onPlay', { program: createEffectProgram(oogieBoogie) });
    registerAbilityProgram(WINTER_SURPRISE, 'onPlay', { program: createEffectProgram(winterSurprise) });

    registerTrigger(JACK, 'onActionPlayed', jackOnCharacterModifierPlayed, {
        perInstance: true,
        optional: true,
        playerContext: 'sourceController',
        baseScoped: false,
        canTrigger: ctx => ctx.playerId === ctx.sourceControllerId
            && !!ctx.triggerCardDefId
            && isCharacterModifier(ctx.triggerCardDefId),
    });
    registerTrigger(ZERO, 'afterScoring', zeroAfterScoring, {
        perInstance: true,
        optional: true,
        playerContext: 'sourceController',
        sourceScope: 'triggerBase',
        canTrigger: canTriggerZeroAfterScoring,
    });
    for (const timing of ['onMinionPlayed', 'onMinionMoved', 'onMinionAffected', 'onActionPlayed'] as const) {
        registerTrigger(OOGIE_BOOGIE, timing, destroyOogieBoogie, {
            perInstance: true,
            optional: false,
            playerContext: 'sourceController',
            sourceScope: 'triggerBase',
            canTrigger: canDestroyOogieBoogie,
        });
    }
    registerTrigger(SANDY_CLAWS_COSTUME, 'afterScoring', sandyClawsAfterScoring, {
        perInstance: true,
        optional: true,
        playerContext: 'sourceController',
        sourceScope: 'triggerBase',
        canTrigger: canTriggerSandyClawsAfterScoring,
    });
    registerCardAbilitySuppression(OOGIE_BOOGIE, (state) => collectCharacterModifiers(state)
        .filter(entry => entry.action.defId === OOGIE_BOOGIE)
        .map(entry => entry.host.uid));
    registerBaseVpModifier(ZOMBIE_DUCK_TOY, zombieDuckToyVp);
    registerBaseAbility(BASE_HALLOWEEN_TOWN, 'afterScoring', halloweenTownAfterScoring, {
        mandatory: false,
        canTrigger: ctx => collectCharacterModifiers(ctx.state, ctx.baseIndex)
            .some(entry => Boolean(ctx.state.players[getActionControllerId(entry.action)])),
    });
    registerBaseAbility(BASE_SPIRAL_HILL, 'afterScoring', spiralHillAfterScoring, {
        mandatory: false,
        canTrigger: ctx => {
            const base = ctx.state.bases[ctx.baseIndex];
            if (!base?.minions.length) return false;
            return playersInTurnOrderFrom(ctx.state, ctx.playerId).some(playerId =>
                base.minions.some(minion => minion.controller === playerId)
                && buildSpiralHillOptions(ctx.state, ctx.baseIndex, playerId).length > 1);
        },
    });
}
