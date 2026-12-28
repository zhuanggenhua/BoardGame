import { withPreparedDeckSearch } from '../domain/deckSearch';
import { inspectDeck } from '../domain/abilityHelpers';
import { createSimpleChoice, queueInteraction } from '../../../engine/systems/InteractionSystem';
import type { MatchState } from '../../../engine/types';
import { registerAbilityRuntimePrompt } from '../domain/abilityRuntime';
import { completeSimultaneousPowerObservation } from '../domain/derivedBoardFacts';
import { buildValidatedReturnEvents, createSkipOption } from '../domain/abilityHelpers';
import { buildActionPlayedEvent } from '../domain/actionPlayEvent';
import { createPendingActionResolution, maybeQueueActionCounterWindow, resolvePendingActionExecution } from '../domain/actionCounter';
import { beginActionResolutionFrame } from '../domain/actionResolutionFrame';
import { grantContextualExtraAction } from '../domain/abilityHelpers';
import { registerBaseAbility, registerExtended, type BaseAbilityContext } from '../domain/baseAbilities';
import { buildStandardDrawEvents, grantContextualExtraMinion } from '../domain/abilityHelpers';
import { buildValidatedMoveEvents, buildSemanticOngoingAttachEvents } from '../domain/abilityHelpers';
import { createAbilityRuntimeContinuation } from '../domain/abilityRuntime';
import { getActionControllerId } from '../domain/ongoingModifiers';
import { registerTrigger, type TriggerContext } from '../domain/ongoingEffects';

import { registerAbilityProgram, registerSimpleAbility, type AbilityContext } from '../domain/abilityRegistry';
import { createBranchProgram, createEffectProgram, createPromptProgram, createAbilityRuntimeSimpleChoice } from '../domain/abilityRuntime';
import { addPowerCounter, addTempPower, buildMinionTargetOptions, buildValidatedDestroyEvents, getMinionEffectiveNames } from '../domain/abilityHelpers';
import { getEffectivePower } from '../domain/ongoingModifiers';
import { getCardDef, getMinionLikePower } from '../data/cards';
import { isSameNameDefId } from '../domain/utils';
import { SU_EVENTS, type SmashUpCore, type SmashUpEvent } from '../domain/types';

import { registerOngoingPowerModifier, registerBreakpointModifier } from '../domain/ongoingModifiers';
import { registerBaseAbilitySuppression, registerCardAbilitySuppression } from '../domain/ongoingEffects';

import { registerKonohaCopyAndDuel } from './konohaCopyAndDuel';

const HOUNDS = 'diy_konoha_ninken';
const GRAFFITI = 'diy_konoha_graffiti';

export function registerDiyKonohaAbilities(): void {
    registerKonohaPlayAbilities();
    registerKonohaRelocation();
    registerKonohaBoardTriggers();
    registerNinjaWay();
    registerValley();
    registerKonohaCopyAndDuel();
    registerOngoingPowerModifier(HOUNDS, 'minion', 'self', -3);
    registerOngoingPowerModifier('diy_konoha_kunai', 'minion', 'self', -2);
    registerOngoingPowerModifier('diy_konoha_explosive_tag', 'minion', 'self', -2);
    registerCardAbilitySuppression(HOUNDS, (state, suppressed) => state.bases.flatMap(base =>
        base.minions.filter(minion => minion.attachedActions.some(action =>
            action.defId === HOUNDS && !suppressed.has(action.uid),
        )).map(minion => minion.uid),
    ));
    registerBaseAbilitySuppression(GRAFFITI, (state, baseIndex) =>
        state.bases[baseIndex]?.ongoingActions.some(action => action.defId === GRAFFITI) ?? false,
    );
    registerBreakpointModifier(GRAFFITI, ctx =>
        -3 * ctx.base.ongoingActions.filter(action => action.defId === GRAFFITI).length,
        { variantPolicy: 'baseOnly' },
    );
}

const NARUTO = 'diy_konoha_naruto';
const FIREBALL = 'diy_konoha_fireball';
const RESOLVE = 'diy_konoha_sakura_resolve';
const NINE_TAILS = 'diy_konoha_nine_tails';

function narutoClone(ctx: AbilityContext) {
    const deck = ctx.state.players[ctx.playerId]?.deck ?? [];
    const source = ctx.state.bases[ctx.baseIndex]?.minions.find(m => m.uid === ctx.cardUid);
    if (!source) return { events: [] };
    const names = getMinionEffectiveNames(ctx.state, source);
    const clone = deck.find(card => names.some(name => isSameNameDefId(card.defId, name)) && getMinionLikePower(card.defId) !== undefined);
    const events: SmashUpEvent[] = deck.length ? [inspectDeck(ctx.playerId, ctx.playerId, deck.length, NARUTO, ctx.now)] : [];
    if (clone) events.push({
        type: SU_EVENTS.MINION_PLAYED,
        payload: { playerId: ctx.playerId, cardUid: clone.uid, defId: clone.defId, baseIndex: ctx.baseIndex,
            baseDefId: ctx.state.bases[ctx.baseIndex].defId, power: getMinionLikePower(clone.defId)!,
            fromDeck: true, consumesNormalLimit: false, skipOnPlayAbility: true }, timestamp: ctx.now,
    });
    events.push({ type: SU_EVENTS.DECK_REORDERED, payload: { playerId: ctx.playerId,
        deckUids: ctx.random.shuffle(deck.filter(card => card.uid !== clone?.uid)).map(card => card.uid) }, timestamp: ctx.now });
    return { events };
}

type TargetAction = typeof FIREBALL | typeof RESOLVE | typeof NINE_TAILS;
function targetOptions(core: SmashUpCore, playerId: string, sourceId: TargetAction) {
    const ownCount = core.bases.reduce((total, base) => total + base.minions.filter(m => m.controller === playerId).length, 0);
    const candidates = core.bases.flatMap((base, baseIndex) => base.minions
        .filter(m => sourceId !== FIREBALL || getEffectivePower(core, m, baseIndex) <= ownCount)
        .map(m => ({ uid: m.uid, defId: m.defId, baseIndex })));
    return buildMinionTargetOptions(candidates, { state: core, sourcePlayerId: playerId, sourceDefId: sourceId,
        sourceKind: 'action', semanticRole: sourceId === RESOLVE ? 'reference' : 'target',
        effectType: sourceId === FIREBALL ? 'destroy' : 'power_change', respectActionProtection: true });
}

function registerTargetAction(sourceId: TargetAction, title: string) {
    const prompt = createPromptProgram<AbilityContext>({
        sourceId,
        buildInteraction: ctx => {
            const interaction = createAbilityRuntimeSimpleChoice(`${sourceId}_${ctx.now}`, ctx.playerId, title,
                targetOptions(ctx.state, ctx.playerId, sourceId), { sourceId, targetType: 'minion', responseValidationMode: 'live', titleKey: `ui.${sourceId}_title` });
            interaction.data.optionsGenerator = state => targetOptions(state.core as SmashUpCore, ctx.playerId, sourceId);
            return interaction;
        },
        onResolve: ({ context, state, playerId, value, timestamp }) => {
            const choice = value as { minionUid?: string };
            const core = state.core;
            const selected = targetOptions(core, playerId, sourceId).find(option => option.value.minionUid === choice.minionUid)?.value;
            if (!selected) return { events: [] };
            const source = { sourcePlayerId: playerId, sourceControllerId: playerId, sourceCardUid: context.cardUid, sourceDefId: sourceId };
            if (sourceId === FIREBALL) return { events: buildValidatedDestroyEvents(state, {
                minionUid: selected.minionUid, minionDefId: selected.defId, fromBaseIndex: selected.baseIndex,
                destroyerId: playerId, reason: sourceId, now: timestamp, sourceKind: 'action',
                sourcePlayerId: source.sourcePlayerId, sourceControllerId: source.sourceControllerId,
                sourceCardUid: source.sourceCardUid, sourceDefId: source.sourceDefId,
            }) };
            if (sourceId === NINE_TAILS) return { events: [addPowerCounter(selected.minionUid, selected.baseIndex, 2, sourceId, timestamp, source)] };
            const reference = core.bases[selected.baseIndex].minions.find(m => m.uid === selected.minionUid)!;
            const names = getMinionEffectiveNames(core, reference);
            const candidates = core.bases.flatMap((base, baseIndex) => base.minions
                .filter(m => getMinionEffectiveNames(core, m).some(name => names.some(ref => isSameNameDefId(name, ref))))
                .map(m => ({ uid: m.uid, defId: m.defId, baseIndex })));
            const affected = buildMinionTargetOptions(candidates, { state: core, sourcePlayerId: playerId, sourceDefId: sourceId,
                sourceKind: 'action', effectType: 'power_change', respectActionProtection: true });
            return { events: affected.map(({ value: m }) => addTempPower(m.minionUid, m.baseIndex, 2, sourceId, timestamp, source)) };
        },
    });
    registerAbilityProgram(sourceId, 'onPlay', { program: createBranchProgram<AbilityContext, SmashUpCore, SmashUpEvent>({
        when: ctx => targetOptions(ctx.state, ctx.playerId, sourceId).length === 0,
        then: createEffectProgram(() => ({ events: [] })), else: prompt,
    }) });
}

function houndsOptions(core: SmashUpCore, playerId: string, sourceUid: string) {
    return (core.players[playerId]?.discard ?? []).filter(card => card.uid !== sourceUid && ['action', 'fusion'].includes(getCardDef(card.defId)?.type ?? ''))
        .map(card => ({ id: card.uid, label: getCardDef(card.defId)?.name ?? card.defId, value: { cardUid: card.uid, defId: card.defId }, _source: 'discard' as const, displayMode: 'card' as const }));
}

const houndsPrompt = createPromptProgram<AbilityContext>({
    sourceId: HOUNDS,
    buildInteraction: ctx => {
        const interaction = createAbilityRuntimeSimpleChoice(`${HOUNDS}_${ctx.now}`, ctx.playerId, '八忍犬：选择弃牌堆的一张行动牌洗入牌库',
            houndsOptions(ctx.state, ctx.playerId, ctx.cardUid), { sourceId: HOUNDS, targetType: 'generic', autoRefresh: 'discard', responseValidationMode: 'live', titleKey: 'ui.diy_konoha_ninken_title' });
        interaction.data.optionsGenerator = state => houndsOptions(state.core as SmashUpCore, ctx.playerId, ctx.cardUid);
        return interaction;
    },
    onResolve: ({ context, state, playerId, value, timestamp, random }) => {
        const choice = value as { cardUid?: string };
        const player = state.core.players[playerId];
        if (!houndsOptions(state.core, playerId, context.cardUid).some(option => option.value.cardUid === choice.cardUid)) return { events: [] };
        return { events: [{ type: SU_EVENTS.DECK_REORDERED, payload: { playerId, deckUids: random.shuffle([...player.deck.map(c => c.uid), choice.cardUid!]) }, timestamp }] };
    },
});

function registerKonohaPlayAbilities() {
    registerSimpleAbility(NARUTO, 'onPlay', withPreparedDeckSearch(NARUTO, narutoClone));
    registerTargetAction(FIREBALL, '豪火球术：选择要消灭的随从');
    registerTargetAction(RESOLVE, '小樱的决心：选择一个随从');
    registerTargetAction(NINE_TAILS, '九尾之力：选择获得力量指示物的随从');
    registerAbilityProgram(HOUNDS, 'onPlay', { program: createBranchProgram<AbilityContext, SmashUpCore, SmashUpEvent>({
        when: ctx => houndsOptions(ctx.state, ctx.playerId, ctx.cardUid).length === 0,
        then: createEffectProgram(() => ({ events: [] })), else: houndsPrompt,
    }) });
}
const SASUKE = 'diy_konoha_sasuke';
const SUBSTITUTION = 'diy_konoha_substitution';
const KUNAI = 'diy_konoha_kunai';
const TAG = 'diy_konoha_explosive_tag';

function attachedHost(core: SmashUpCore, cardUid: string, defId: string) {
    for (const [baseIndex, base] of core.bases.entries()) {
        for (const minion of base.minions) {
            const action = minion.attachedActions.find(a => a.uid === cardUid && a.defId === defId);
            if (action) return { minion, baseIndex, action };
        }
    }
    return undefined;
}

function explosiveHost(ctx: TriggerContext) {
    const host = ctx.sourceCardUid && attachedHost(ctx.state, ctx.sourceCardUid, TAG);
    return host && getEffectivePower(ctx.state, host.minion, host.baseIndex) === 0 ? host : undefined;
}

function explosiveTurnEnd(ctx: TriggerContext): SmashUpEvent[] {
    const host = explosiveHost(ctx);
    if (!host) return [];
    const controller = getActionControllerId(host.action);
    return buildValidatedDestroyEvents(ctx.state, { minionUid: host.minion.uid, minionDefId: host.minion.defId,
        fromBaseIndex: host.baseIndex, destroyerId: controller, reason: TAG, now: ctx.now, sourcePlayerId: controller,
        sourceCardUid: host.action.uid, sourceDefId: TAG, sourceControllerId: controller, sourceBaseIndex: host.baseIndex, sourceKind: 'action' });
}

type SwapContext = AbilityContext & { firstUid?: string };
function swapMoves(core: SmashUpCore, ctx: SwapContext, aUid: string, bUid: string, now: number) {
    const targets = core.bases.flatMap((base, baseIndex) => base.minions.filter(m => m.controller === ctx.playerId).map(minion => ({ minion, baseIndex })));
    const a = targets.find(t => t.minion.uid === aUid), b = targets.find(t => t.minion.uid === bUid);
    if (!a || !b || a.baseIndex === b.baseIndex) return [];
    const move = (from: typeof a, to: typeof b) => buildValidatedMoveEvents(core, {
        minionUid: from.minion.uid, minionDefId: from.minion.defId, fromBaseIndex: from.baseIndex, toBaseIndex: to.baseIndex,
        reason: ctx.defId, now, sourcePlayerId: ctx.playerId, sourceControllerId: ctx.playerId,
        sourceCardUid: ctx.cardUid, sourceDefId: ctx.defId, sourceKind: ctx.defId === SUBSTITUTION ? 'action' : 'nonAction',
        batchId: `${ctx.defId}:${ctx.cardUid}:${now}`,
    });
    const ab = move(a,b), ba = move(b,a);
    return ab.some(e => e.type === SU_EVENTS.MINION_MOVED) && ba.some(e => e.type === SU_EVENTS.MINION_MOVED) ? [...ab, ...ba] : [];
}

function swapEvents(state: MatchState<SmashUpCore>, ctx: SwapContext, aUid: string, bUid: string, now: number) {
    const moves = swapMoves(state.core, ctx, aUid, bUid, now);
    if (moves.length === 0) return [];
    return [...moves.map(event => event.type === SU_EVENTS.MINION_MOVED
        ? { ...event, payload: { ...event.payload, deferPowerObservation: true } } : event),
        completeSimultaneousPowerObservation(state, ctx.random, now)];
}

function swapOptions(core: SmashUpCore, ctx: SwapContext) {
    const own = core.bases.flatMap((base, baseIndex) => base.minions.filter(m => m.controller === ctx.playerId).map(m => ({ uid: m.uid, defId: m.defId, baseIndex })));
    const firstUid = ctx.firstUid ?? (ctx.defId === SASUKE ? ctx.cardUid : undefined);
    const candidates = own.filter(m => firstUid ? swapMoves(core, ctx, firstUid, m.uid, ctx.now).length > 0 : own.some(other => swapMoves(core, ctx, m.uid, other.uid, ctx.now).length > 0));
    return buildMinionTargetOptions(candidates, { state: core, sourcePlayerId: ctx.playerId, sourceDefId: ctx.defId, sourceKind: ctx.defId === SUBSTITUTION ? 'action' : 'nonAction', effectType: 'move' });
}

function swapPrompt(sourceId: string, second: boolean): ReturnType<typeof createPromptProgram<SwapContext>> {
    return createPromptProgram<SwapContext>({
        sourceId,
        buildInteraction: ctx => {
            const interaction = createAbilityRuntimeSimpleChoice(`${sourceId}_${ctx.now}`, ctx.playerId, second ? '选择要交换位置的另一个随从' : '选择要交换位置的第一个随从',
                swapOptions(ctx.matchState.core, ctx), { sourceId, targetType: 'minion', autoResolveIfSingle: false, responseValidationMode: 'live', titleKey: second ? 'ui.diy_konoha_swap_second_title' : 'ui.diy_konoha_swap_first_title' });
            interaction.data.optionsGenerator = state => swapOptions(state.core as SmashUpCore, ctx);
            return interaction;
        },
        onResolve: ({ context, state, value, timestamp }) => {
            const uid = (value as { minionUid?: string }).minionUid;
            if (!uid || !swapOptions(state.core, context).some(o => o.value.minionUid === uid)) return { events: [] };
            if (!second) return { events: [], continuation: createAbilityRuntimeContinuation({ ...context, state: state.core, matchState: state, now: timestamp, firstUid: uid }, substitutionSecond) };
            return { events: swapEvents(state, context, context.firstUid ?? context.cardUid, uid, timestamp) };
        },
    });
}
const substitutionSecond = swapPrompt('diy_konoha_substitution_second', true);
const substitutionFirst = swapPrompt(SUBSTITUTION, false);
const sasukePrompt = swapPrompt(SASUKE, true);
function swapProgram(prompt: ReturnType<typeof swapPrompt>) {
    return createBranchProgram<SwapContext, SmashUpCore, SmashUpEvent>({ when: ctx => swapOptions(ctx.state, ctx).length === 0,
        then: createEffectProgram(() => ({ events: [] })), else: prompt });
}

function kunaiOptions(core: SmashUpCore, ctx: AbilityContext) {
    const host = attachedHost(core, ctx.cardUid, KUNAI);
    if (!host || getActionControllerId(host.action) !== ctx.playerId) return [];
    return buildMinionTargetOptions(core.bases.flatMap((base, baseIndex) => base.minions.filter(m => m.uid !== host.minion.uid).map(m => ({ uid: m.uid, defId: m.defId, baseIndex }))),
        { state: core, sourcePlayerId: ctx.playerId, sourceDefId: KUNAI, sourceKind: 'action', effectType: 'affect', respectActionProtection: true });
}
const kunaiPrompt = createPromptProgram<AbilityContext>({
    sourceId: KUNAI,
    buildInteraction: ctx => {
        const interaction = createAbilityRuntimeSimpleChoice(`${KUNAI}_${ctx.now}`, ctx.playerId, '苦无：选择另一个随从', kunaiOptions(ctx.state, ctx),
            { sourceId: KUNAI, targetType: 'minion', autoResolveIfSingle: false, responseValidationMode: 'live', titleKey: 'ui.diy_konoha_kunai_title' });
        interaction.data.optionsGenerator = state => kunaiOptions(state.core as SmashUpCore, ctx);
        return interaction;
    },
    onResolve: ({ context, state, value, timestamp }) => {
        const host = attachedHost(state.core, context.cardUid, KUNAI);
        const target = kunaiOptions(state.core, context).find(o => o.value.minionUid === (value as { minionUid?: string }).minionUid)?.value;
        if (!host || !target) return { events: [] };
        return { events: buildSemanticOngoingAttachEvents(state, { cardUid: host.action.uid, defId: host.action.defId, ownerId: host.action.ownerId,
            sourcePlayerId: context.playerId, sourceKind: 'action', targetBaseIndex: target.baseIndex, targetMinionUid: target.minionUid,
            metadata: host.action.metadata, talentUsed: true, now: timestamp }) };
    },
});

function registerKonohaRelocation() {
    registerTrigger(TAG, 'onTurnEnd', explosiveTurnEnd, { perInstance: true, mandatory: true, canTrigger: ctx => Boolean(explosiveHost(ctx)) });
    registerAbilityProgram(SASUKE, 'talent', { program: swapProgram(sasukePrompt), validateUse: ctx => swapOptions(ctx.state, ctx).length ? null : '没有可交换的随从' });
    registerAbilityProgram(SUBSTITUTION, 'onPlay', { program: swapProgram(substitutionFirst) });
    registerAbilityProgram(SUBSTITUTION, 'special', { program: swapProgram(substitutionFirst) });
    registerAbilityProgram(KUNAI, 'talent', { program: createBranchProgram<AbilityContext, SmashUpCore, SmashUpEvent>({
        when: ctx => kunaiOptions(ctx.state, ctx).length === 0, then: createEffectProgram(() => ({ events: [] })), else: kunaiPrompt,
    }), validateUse: ctx => kunaiOptions(ctx.state, ctx).length ? null : '没有可转移的随从' });
}
const SAKURA = 'diy_konoha_sakura';
const VILLAGE = 'base_diy_konoha_village';
function villageAvailable(ctx: BaseAbilityContext) {
    return !ctx.state.usedBaseAbilitiesThisTurn?.some(entry => entry.playerId === ctx.playerId && entry.baseIndex === ctx.baseIndex && entry.baseDefId === ctx.baseDefId);
}
function registerKonohaBoardTriggers() {
    registerTrigger(SAKURA, 'onMinionPowerChanged', ctx => buildStandardDrawEvents(ctx.state, ctx.sourceControllerId ?? ctx.playerId, 1, ctx.random, ctx.now), {
        mandatory: true, perInstance: true, playerContext: 'sourceController', canTrigger: ctx => ctx.sourceCardUid === ctx.triggerMinionUid,
    });
    registerExtended(VILLAGE, 'onOngoingAttached', ctx => villageAvailable(ctx) ? { events: [
        { type: SU_EVENTS.BASE_ABILITY_USED, payload: { playerId: ctx.playerId, baseIndex: ctx.baseIndex, baseDefId: ctx.baseDefId }, timestamp: ctx.now },
        grantContextualExtraMinion(ctx, VILLAGE),
    ] } : { events: [] }, { canTrigger: villageAvailable });
}

const NINJA_WAY = 'diy_konoha_ninja_way';
function registerNinjaWay() {
    registerSimpleAbility(NINJA_WAY, 'special', ctx => ({ events: [
        grantContextualExtraAction(ctx, NINJA_WAY, { playTiming: 'banked' }),
        grantContextualExtraMinion(ctx, NINJA_WAY, undefined, { playTiming: 'banked' }),
    ] }));
    registerTrigger(NINJA_WAY, 'onHandLimitReached', ctx => {
        const state = ctx.matchState;
        const card = ctx.state.players[ctx.playerId]?.hand.find(c => c.uid === ctx.sourceCardUid && c.defId === NINJA_WAY);
        if (!state || !card || !ctx.random) return [];
        const actionPlayOrdinal = (ctx.state.players[ctx.playerId].actionCardsPlayedThisTurn ?? 0) + 1;
        const played = buildActionPlayedEvent({ playerId: ctx.playerId, cardUid: card.uid, defId: card.defId,
            ownerId: card.owner, actionPlayOrdinal, isExtraAction: true, timestamp: ctx.now });
        const pending = createPendingActionResolution({ playerId: ctx.playerId, cardUid: card.uid, defId: card.defId,
            ownerId: card.owner, actionPlayOrdinal, resolutionKind: 'hand_special', now: ctx.now });
        const actionState = beginActionResolutionFrame(state, pending);
        const counterState = maybeQueueActionCounterWindow(actionState, pending, ctx.now);
        if (counterState) return { events: [played], matchState: counterState };
        const result = resolvePendingActionExecution(actionState, pending, ctx.random, ctx.now);
        return { events: [played, ...result.events], matchState: result.state };
    }, { optional: true, global: true, globalZones: ['hand'], perInstance: true,
        playerContext: 'sourceController', canTrigger: ctx => ctx.sourceControllerId === ctx.playerId });
}

const VALLEY = 'base_diy_konoha_final_valley';
type ValleyContext = { baseIndex: number; remaining: string[] };
function valleyOptions(core: SmashUpCore, playerId: string, baseIndex: number) {
    const candidates = (core.bases[baseIndex]?.minions ?? []).map(m => ({ uid: m.uid, defId: m.defId, baseIndex }));
    return [...buildMinionTargetOptions(candidates, { state: core, sourcePlayerId: playerId, sourceDefId: VALLEY,
        sourceKind: 'nonAction', effectType: 'return' }), createSkipOption()];
}
function valleyPrompt(state: MatchState<SmashUpCore>, playerId: string, context: ValleyContext, now: number) {
    const interaction = createSimpleChoice(`${VALLEY}_${playerId}_${now}`, playerId,
        '终末谷：你可以将一个此处的随从返回其拥有者手牌', valleyOptions(state.core, playerId, context.baseIndex),
        { sourceId: VALLEY, targetType: 'minion', autoResolveIfSingle: false, responseValidationMode: 'live',
            titleKey: 'ui.diy_konoha_valley_title' });
    interaction.data.optionsGenerator = live => valleyOptions(live.core as SmashUpCore, playerId, context.baseIndex);
    return { ...interaction, data: { ...interaction.data, continuationContext: context } };
}
function registerValley() {
    registerBaseAbility(VALLEY, 'afterScoring', ctx => {
        if (!ctx.matchState || !ctx.rankings?.length) return { events: [] };
        const max = Math.max(...ctx.rankings.map(r => r.power));
        const winners = new Set(ctx.rankings.filter(r => r.power === max).map(r => r.playerId));
        const start = ctx.state.turnOrder.indexOf(ctx.playerId);
        const order = [...ctx.state.turnOrder.slice(start), ...ctx.state.turnOrder.slice(0, start)];
        const [first, ...remaining] = order.filter(id => !winners.has(id));
        return first ? { events: [], matchState: queueInteraction(ctx.matchState, valleyPrompt(ctx.matchState, first, { baseIndex: ctx.baseIndex, remaining }, ctx.now)) } : { events: [] };
    });
    registerAbilityRuntimePrompt(VALLEY, (state, playerId, value, data, _random, timestamp) => {
        const context = data?.continuationContext as ValleyContext | undefined;
        if (!context) return { events: [], state };
        const uid = (value as { minionUid?: string } | undefined)?.minionUid;
        const minion = state.core.bases[context.baseIndex]?.minions.find(m => m.uid === uid);
        const events = minion ? buildValidatedReturnEvents(state, { minionUid: minion.uid, minionDefId: minion.defId, fromBaseIndex: context.baseIndex,
            toPlayerId: minion.owner, reason: VALLEY, sourcePlayerId: playerId, sourceDefId: VALLEY, sourceBaseIndex: context.baseIndex,
            sourceKind: 'nonAction', now: timestamp }) : [];
        const [next, ...remaining] = context.remaining;
        return { events, state: next ? queueInteraction(state, valleyPrompt(state, next, { ...context, remaining }, timestamp), { urgent: true }) : state };
    }, 'faction');
}
