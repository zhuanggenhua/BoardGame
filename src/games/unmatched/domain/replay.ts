import { loadGameData } from '../data/gameDataLoader';
import { createMatch, advanceMatch, submitChoice, getMatchSnapshot, resignMatch } from './engine/engine/match.mjs';
import { challengeConfig } from './engine/engine/challenges.mjs';
import type { Snapshot, UnmatchedCore, UnmatchedSeatId } from './core-types';

type Runtime = ReturnType<typeof createMatch>;
const cache = new Map<string, Projection>();
const CACHE_SIZE = 32;
export interface Projection {
    views: UnmatchedCore['views'];
    activeSeatId: UnmatchedSeatId | null;
    winnerSeatId: UnmatchedSeatId | null;
    turn: number;
    gameOver: boolean;
}

export function projectMatch(match: Runtime, viewer: 'P1' | 'P2' | null): Snapshot {
    const snapshot = JSON.parse(JSON.stringify(getMatchSnapshot(match, viewer)));
    if (snapshot.tutorial) {
        delete snapshot.tutorial.nextHumanCard;
        // 教程输入步骤可能包含对手尚未打出的指定牌。
        if (snapshot.tutorial.step?.type === 'input' && match.pendingSelection?.playerId !== viewer) {
            snapshot.tutorial.step = null;
        }
    }
    // 在选防御牌前，源快照和待选项均包含攻击牌实体 ID。
    const hiddenCombat = match.currentCombat && (match.phase === 'CombatPreDefense' || match.phase === 'CombatPreDefenseWait');
    if (hiddenCombat) snapshot.combat.defenseRevealed = false;
    if (hiddenCombat && viewer !== match.currentCombat.attackingPlayerId) {
        snapshot.combat.attackCardId = null;
        snapshot.combat.attackCard = null;
        if (snapshot.pendingSelection) delete snapshot.pendingSelection.attackCardId;
    }
    if (hiddenCombat && viewer !== match.currentCombat.defendingPlayerId) {
        snapshot.combat.defenseCardId = null;
        snapshot.combat.defenseCard = null;
    }
    // 日志只保留当前视角已公开或自身持有的牌，避免实体 ID 反推暗牌。
    const visibleCardIds = new Set<string>();
    for (const player of snapshot.players) {
        for (const card of [...player.hand, ...player.discard, ...player.knownHand]) visibleCardIds.add(card.id);
    }
    for (const card of snapshot.lastPeek?.cards ?? []) visibleCardIds.add(card.id);
    for (const card of [snapshot.combat?.attackCard, snapshot.combat?.defenseCard]) if (card?.id) visibleCardIds.add(card.id);
    snapshot.presentationEvents = snapshot.presentationEvents.map((entry: Record<string, unknown>) => {
        const safe = { ...entry };
        if (safe.combat && hiddenCombat) {
            const combat = { ...(safe.combat as Record<string, unknown>) };
            if (viewer !== match.currentCombat.attackingPlayerId) { combat.attackCardId = null; combat.attackCard = null; }
            if (viewer !== match.currentCombat.defendingPlayerId) { combat.defenseCardId = null; combat.defenseCard = null; }
            safe.combat = combat;
        }
        if (typeof safe.cardId === 'string' && !visibleCardIds.has(safe.cardId)) delete safe.cardId;
        if (Array.isArray(safe.cardIds)) safe.cardIds = safe.cardIds.filter(id => typeof id === 'string' && visibleCardIds.has(id));
        return safe;
    });
    snapshot.logs = snapshot.logs.map((entry: Record<string, unknown>) => {
        const safe = { ...entry };
        for (const key of Object.keys(safe)) if (/cardids?$/i.test(key)) {
            const value = safe[key];
            if (typeof value === 'string' && !visibleCardIds.has(value)) delete safe[key];
            else if (Array.isArray(value)) safe[key] = value.filter(id => typeof id === 'string' && visibleCardIds.has(id));
        }
        return safe;
    });
    return snapshot as Snapshot;
}

export function replay(core: UnmatchedCore, extra?: { seatId: UnmatchedSeatId; type: 'UNMATCHED_SUBMIT_CHOICE' | 'UNMATCHED_RESIGN'; payload: Record<string, unknown> }): Projection {
    const key = JSON.stringify([core.seed, core.boardId, core.seats, core.tutorial, core.firstTimeHints, core.challengeId, core.challengeDifficulty, core.startingPlayer, core.commandHistory, extra]);
    const cached = cache.get(key);
    if (cached) { cache.delete(key); cache.set(key, cached); return structuredClone(cached); }
    const challenge = core.challengeId ? challengeConfig(core.challengeId, core.challengeDifficulty ?? 'normal', core.seats[0].hero).challenge : null;
    const match = createMatch({ gameData: loadGameData(), boardId: core.boardId, tutorial: core.tutorial, firstTimeHints: core.firstTimeHints,
        challenge, seed: core.seed, players: core.seats.map(seat => ({ id: seat.playerId, deckId: seat.hero, startPlayerNumber: seat.playerId === core.startingPlayer ? 1 : 2 })) });
    advanceMatch(match);
    for (const item of [...core.commandHistory, ...(extra ? [extra] : [])]) {
        const playerId = core.seats[Number(item.seatId)].playerId;
        if (item.type === 'UNMATCHED_SUBMIT_CHOICE') {
            if (match.pendingSelection?.playerId !== playerId) throw new Error('notYourChoice');
            const choice = (item.payload as { choice: Record<string, unknown> }).choice;
            submitChoice(match, { ...choice, playerId });
        } else if (item.type === 'UNMATCHED_RESIGN') resignMatch(match, playerId);
    }
    const result: Projection = { views: { '0': projectMatch(match, 'P1'), '1': projectMatch(match, 'P2'), spectator: projectMatch(match, null) },
        activeSeatId: match.pendingSelection?.playerId === 'P1' ? '0' : match.pendingSelection?.playerId === 'P2' ? '1' : null,
        winnerSeatId: match.winnerPlayerIds?.[0] === 'P1' ? '0' : match.winnerPlayerIds?.[0] === 'P2' ? '1' : null,
        turn: match.turnNumber, gameOver: !!match.gameOver };
    cache.set(key, structuredClone(result));
    if (cache.size > CACHE_SIZE) cache.delete(cache.keys().next().value!);
    return result;
}
