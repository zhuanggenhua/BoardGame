import type { BattleOrders, QidahenCore, QidahenFactionId, QidahenPendingTargetAction, TacticCardPlayedEvent, TacticDecision } from './types';
import { getEffectivePendingDefenderTroops } from './battleState';
import { discardQidahenHandCards } from './handCardState';
import { isQidahenTacticCardPlayableForPendingBattle } from './commands';

function sides(p: QidahenPendingTargetAction): QidahenFactionId[] {
    return p.defenderFactionId === 'neutral' ? [p.attackerFactionId] : [p.attackerFactionId, p.defenderFactionId];
}

function hasOption(core: QidahenCore, p: QidahenPendingTargetAction, faction: QidahenFactionId) {
    return core.handCards.some(c => c.faction === faction && c.cardKind === 'tactic' && c.status !== 'disabled'
        && isQidahenTacticCardPlayableForPendingBattle(core, c, p, faction === p.attackerFactionId ? 'attacker' : 'defender'));
}

// 只在开战时收集一次决定。无效果的暗牌保留到战斗真正结束，不能在后续轮次再打。
export function syncTactics(core: QidahenCore): QidahenCore {
    const p = core.pendingTargetAction;
    if (!p || !p.tacticWindow && core.battleOrders) {
        if (!core.battleOrders) return core;
        const hidden = Object.values(core.battleOrders).flatMap(o => o?.cardId && o.reveal === false ? [o.cardId] : []);
        core = { ...core, battleOrders: undefined, ...(hidden.length ? discardQidahenHandCards(core, hidden) : {}) };
    }
    if (!p || p.battleStep !== 'tactics' || p.tacticWindow || p.damageChoice || p.resolvedBattleRolls
        || p.actionId === 'marriage-subjugation' || core.feignedRetreatSelection || core.raidAndAmbushSelection) return core;
    const target = core.regions.find(r => r.id === p.targetRuntimeRegionId);
    if (!target || !getEffectivePendingDefenderTroops(target, p, p.battleMode ?? 'field')) return core;
    const actor = sides(p).find(f => hasOption(core, p, f));
    if (!actor) return core;
    return { ...core, battleOrders: {}, pendingTargetAction: { ...p, tacticWindow: { phase: 'commit', actor } } };
}

export function canOrder(core: QidahenCore, faction: QidahenFactionId, decision?: TacticDecision) {
    const p = core.pendingTargetAction;
    if (!p?.tacticWindow || !sides(p).includes(faction)) return false;
    const order = core.battleOrders?.[faction];
    if (p.tacticWindow.phase === 'commit') {
        return !order && (decision === undefined || decision === 'pass') && hasOption(core, p, faction);
    }
    return p.tacticWindow.phase === 'reveal' && !!order?.cardId && order.reveal == null
        && (decision === 'reveal' || decision === 'conceal');
}

export function submitOrder(core: QidahenCore, event: TacticCardPlayedEvent,
    play: (core: QidahenCore, event: TacticCardPlayedEvent) => QidahenCore): QidahenCore {
    const p = core.pendingTargetAction;
    if (!p?.tacticWindow || core.feignedRetreatSelection || core.raidAndAmbushSelection) return play(core, event);
    const { playerId, cardId, decision } = event.payload;
    const faction = sides(p).find(f => core.factions[f].playerId === playerId);
    if (!faction || !canOrder(core, faction, decision)) return core;
    const orders: BattleOrders = { ...core.battleOrders };
    orders[faction] = decision === 'pass' ? { cardId: null } : decision
        ? { cardId: orders[faction]!.cardId, reveal: decision === 'reveal' } : { cardId };
    const waiting = sides(p).find(f => !orders[f] && hasOption(core, p, f));
    const reveal = sides(p).find(f => orders[f]?.cardId && orders[f]?.reveal == null);
    const actor = waiting ?? reveal ?? p.attackerFactionId;
    let next: QidahenCore = { ...core, battleOrders: orders, pendingTargetAction: {
        ...p, tacticWindow: { actor, phase: waiting ? 'commit' : reveal ? 'reveal' : 'done' },
    } };
    if (waiting || reveal) return next;
    // 同一时间戳揭示。先应用守方的修正，再打开攻方可能需要选兵的后续交互。
    for (const f of sides(p).reverse()) {
        const order = orders[f];
        if (order?.reveal && order.cardId) next = play(next, {
            type: 'TACTIC_CARD_PLAYED', timestamp: event.timestamp,
            payload: { cardId: order.cardId, playerId: core.factions[f].playerId },
        });
    }
    return next;
}
