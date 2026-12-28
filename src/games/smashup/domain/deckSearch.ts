import type { MatchState, PlayerId, RandomFn } from '../../../engine/types';
import type { AbilityResult } from './abilityRegistry';
import { prepareDeckForInspection } from './abilityHelpers';
import { createAbilityRuntimeContinuation, createEffectProgram } from './abilityRuntime';
import { SU_EVENTS, type DeckReorderedEvent, type SmashUpCore, type SmashUpEvent } from './types';
import type { InteractionHandler } from './abilityInteractionHandlers';

interface SearchContext {
    state: SmashUpCore;
    matchState?: MatchState<SmashUpCore>;
    playerId: PlayerId;
    random?: RandomFn;
    now: number;
}

/** 搜索结束的唯一牌序事件；置顶或已移出牌库的卡由调用方明确声明。 */
export function shuffleSearchedDeck(core: SmashUpCore, playerId: PlayerId, random: RandomFn, now: number,
    selection: { keepOnTopUid: string; excludedUids?: never } | { excludedUids?: readonly string[]; keepOnTopUid?: never } = {}): DeckReorderedEvent {
    const deck = core.players[playerId].deck;
    const excluded = new Set(selection.excludedUids ?? []);
    const top = selection.keepOnTopUid;
    const rest = deck.filter(card => card.uid !== top && !excluded.has(card.uid));
    return {type:SU_EVENTS.DECK_REORDERED, payload:{playerId,
        deckUids:[...(top ? [top] : []), ...random.shuffle(rest).map(card=>card.uid)]}, timestamp:now};
}

/** 空库重建先正式提交，再按当前权威状态生成原搜索候选。 */
export function withPreparedDeckSearch<T extends SearchContext>(sourceId: string, execute: (ctx: T) => AbilityResult): (ctx: T) => AbilityResult {
    const resume = createEffectProgram<T, SmashUpCore, SmashUpEvent>(ctx => {
        if (!ctx.matchState) throw new Error('牌库搜索续接缺少正式对局上下文');
        return execute({...ctx, state: ctx.matchState.core});
    }, {stableId: `smashup:prepared-deck-search:${sourceId}`});
    return ctx => {
        const player = ctx.state.players[ctx.playerId];
        if (!player || player.deck.length || !player.discard.length) return execute(ctx);
        if (!ctx.random || !ctx.matchState) throw new Error('空库搜索缺少正式随机源或对局上下文');
        const {events} = prepareDeckForInspection(ctx.state, ctx.random, ctx.playerId, ctx.now);
        return {events:[...events, createAbilityRuntimeContinuation(ctx, resume).createEvent(ctx.now) as SmashUpEvent], deferredContinuation:true};
    };
}

/** 搜索区域由上一步玩家选择确定时，沿用同一准备与正式续接。 */
export function withPreparedDeckSearchHandler(sourceId: string, handler: InteractionHandler,
    shouldPrepare: (value: unknown) => boolean = () => true): InteractionHandler {
    const run = withPreparedDeckSearch(sourceId, (ctx: SearchContext & {
        matchState: MatchState<SmashUpCore>; random: RandomFn;
        value: unknown; data: Record<string, unknown> | undefined;
    }) => {
        const result = handler(ctx.matchState, ctx.playerId, ctx.value, ctx.data, ctx.random, ctx.now);
        return result ? {events: result.events, matchState: result.state} : {events:[]};
    });
    return (state, playerId, value, data, random, now) => {
        if (!shouldPrepare(value)) return handler(state, playerId, value, data, random, now);
        const result = run({state:state.core, matchState:state, playerId, value, data, random, now});
        return {state:result.matchState ?? state, events:result.events};
    };
}
