import type { DomainCore, GameEvent, MatchState } from '../../../engine/types';
import { loadGameData } from '../data/gameDataLoader';
import { UNMATCHED_DEFAULT_BOARD, UNMATCHED_DEFAULT_DECKS } from '../data/setupDefaults';
import { replay } from './replay';
import { challengeConfig, verifiedRuleScenarios } from './engine/engine/challenges.mjs';
import type { JsonValue, UnmatchedCommand, UnmatchedCore, UnmatchedSeatId } from './core-types';

export const UNMATCHED_COMMANDS = ['UNMATCHED_SELECT_HERO', 'UNMATCHED_UPDATE_CONFIG', 'UNMATCHED_START_MATCH', 'UNMATCHED_SUBMIT_CHOICE', 'UNMATCHED_RESIGN'] as const;
type UnmatchedEvent = GameEvent<string, {
    nextCore: Omit<UnmatchedCore, 'views' | 'activeSeatId' | 'winnerSeatId' | 'winnerSeatIds' | 'winnerTeamId' | 'turn'>;
    nextViews: UnmatchedCore['views'];
    activeSeatId: UnmatchedCore['activeSeatId'];
    winnerSeatId: UnmatchedCore['winnerSeatId'];
    winnerSeatIds: UnmatchedCore['winnerSeatIds'];
    winnerTeamId: UnmatchedCore['winnerTeamId'];
    turn: number;
    actionSummary?: string;
}>;
const EVENT_TYPES: Record<UnmatchedCommand['type'], string> = {
    UNMATCHED_SELECT_HERO: 'UNMATCHED_HERO_SELECTED', UNMATCHED_UPDATE_CONFIG: 'UNMATCHED_CONFIG_UPDATED',
    UNMATCHED_START_MATCH: 'UNMATCHED_MATCH_STARTED', UNMATCHED_SUBMIT_CHOICE: 'UNMATCHED_CHOICE_APPLIED',
    UNMATCHED_RESIGN: 'UNMATCHED_PLAYER_RESIGNED',
};

function applyProjection(core: UnmatchedCore, projection: ReturnType<typeof replay>): UnmatchedCore {
    const { gameOver, ...visible } = projection;
    return { ...core, ...visible, phase: gameOver ? 'gameover' : 'playing' };
}

function advance(core: UnmatchedCore, command: UnmatchedCommand): UnmatchedCore {
    const seatId = command.playerId as UnmatchedSeatId;
    if (!core.seats.some(seat => seat.seatId === seatId)) throw new Error('invalidSeat');
    if (command.type === 'UNMATCHED_SELECT_HERO') {
        if (core.phase !== 'configure') throw new Error('invalidPhase');
        const targetSeatId = command.payload.seatId ?? seatId;
        if (!core.seats.some(seat => seat.seatId === targetSeatId)) throw new Error('invalidSeat');
        if (targetSeatId !== seatId && !(seatId === '0' && (core.localMode || core.seats.some(seat => seat.isBot)))) throw new Error('notAuthorized');
        if (!loadGameData().getDeck(command.payload.hero)?.roster) throw new Error('invalidHero');
        if (core.challengeId) {
            if (targetSeatId === '1') throw new Error('challengeOpponentFixed');
            const preset = challengeConfig(core.challengeId, core.challengeDifficulty ?? 'normal', command.payload.hero);
            if (preset.decks[0] !== command.payload.hero) throw new Error('challengeHeroFixed');
        }
        if (core.seats.some(s => s.seatId !== targetSeatId && s.ready && s.hero === command.payload.hero)) throw new Error('heroTaken');
        return { ...core, seats: core.seats.map(s => s.seatId === targetSeatId ? { ...s, hero: command.payload.hero, ready: true } : s) as UnmatchedCore['seats'] };
    }
    if (command.type === 'UNMATCHED_UPDATE_CONFIG') {
        if (core.phase !== 'configure' || seatId !== '0') throw new Error('notHost');
        const { boardId, startingPlayer, p2Bot, challengeId, challengeDifficulty, firstTimeHints } = command.payload;
        if (boardId !== undefined && !loadGameData().getBoard(boardId)) throw new Error('invalidBoard');
        if (startingPlayer !== undefined && startingPlayer !== 'P1' && startingPlayer !== 'P2') throw new Error('invalidStartingPlayer');
        if (challengeId !== undefined && challengeId !== null && typeof challengeId !== 'string') throw new Error('invalidChallenge');
        if (p2Bot !== undefined && typeof p2Bot !== 'boolean') throw new Error('invalidBot');
        if (firstTimeHints !== undefined && typeof firstTimeHints !== 'boolean') throw new Error('invalidHints');
        const activeChallenge = challengeId === undefined ? core.challengeId : challengeId;
        if (activeChallenge && core.seats.length !== 2) throw new Error('challengeRequiresDuel');
        if (challengeDifficulty !== undefined && !['normal', 'heroic'].includes(challengeDifficulty)) throw new Error('invalidChallengeDifficulty');
        const activeDifficulty = challengeDifficulty ?? core.challengeDifficulty ?? 'normal';
        const challenge = activeChallenge ? challengeConfig(activeChallenge, activeDifficulty, core.seats[0].hero) : null;
        if (activeChallenge && !verifiedRuleScenarios.has(activeChallenge)) throw new Error('invalidChallenge');
        if (challenge && boardId && boardId !== challenge.boardId) throw new Error('invalidChallengeBoard');
        const bot = challenge ? true : p2Bot ?? core.seats[1].isBot;
        const seatControllers = Object.fromEntries(core.seats.map(seat => [seat.seatId, {
            type: seat.seatId === '0' ? 'human' : seat.seatId === '1' && bot ? 'local-ai' : 'human',
        }])) as UnmatchedCore['seatControllers'];
        return { ...core, seatControllers, boardId: challenge?.boardId ?? boardId ?? core.boardId, startingPlayer: startingPlayer ?? core.startingPlayer,
            challengeId: challengeId === undefined ? core.challengeId : challengeId, challengeDifficulty: activeDifficulty, firstTimeHints: firstTimeHints ?? core.firstTimeHints,
            seats: core.seats.map((seat, index) => challenge && index < 2
                ? { ...seat, hero: challenge.decks[index], isBot: index === 1, ready: index === 1 || seat.ready }
                : { ...seat, isBot: index === 1 ? p2Bot ?? seat.isBot : seat.isBot }) };
    }
    if (command.type === 'UNMATCHED_START_MATCH') {
        if (core.phase !== 'configure' || seatId !== '0') throw new Error('notHost');
        if (core.seats.some(s => !s.ready && !s.isBot) || new Set(core.seats.map(s => s.hero)).size !== core.seats.length) throw new Error('notReady');
        const projection = replay(core);
        return applyProjection(core, projection);
    }
    if (core.phase !== 'playing') throw new Error('invalidPhase');
    if (command.type !== 'UNMATCHED_SUBMIT_CHOICE' && command.type !== 'UNMATCHED_RESIGN') throw new Error('unknownCommand');
    const item = { seatId, type: command.type, payload: command.payload as Record<string, unknown> };
    const projection = replay(core, item);
    return { ...applyProjection(core, projection), winReason: projection.gameOver ? (command.type === 'UNMATCHED_RESIGN' ? 'resign' : 'elimination') : null,
        commandHistory: [...core.commandHistory, { ...item, payload: item.payload as JsonValue }] };
}

export const UnmatchedDomain: DomainCore<UnmatchedCore, UnmatchedCommand, UnmatchedEvent> = {
    gameId: 'unmatched',
    setup: (players, random, raw, context) => {
        const data = (raw ?? {}) as {
            tutorial?: boolean;
            quickStart?: boolean;
            p2Bot?: boolean;
            boardId?: string;
            hero?: string;
            decks?: unknown;
            challengeId?: string | null;
            difficulty?: string;
            challengeDifficulty?: string;
            seatControllers?: Record<string, { type?: string }>;
        };
        if (players.length !== 2 && players.length !== 4) throw new Error('unsupportedPlayerCount');
        const gameData = loadGameData();
        const tutorial = context?.mode === 'tutorial' || data.tutorial === true;
        const localMode = context?.mode === 'local';
        const quickStart = tutorial || data.quickStart === true;
        const difficulty = data.challengeDifficulty === 'heroic' ? 'heroic' : 'normal';
        const rawDecks = Array.isArray(data.decks) ? data.decks : [];
        const validDeck = (deckId: unknown): deckId is string => (
            typeof deckId === 'string' && Boolean(gameData.getDeck(deckId)?.roster)
        );
        let p1Hero = validDeck(rawDecks[0]) ? rawDecks[0] : (validDeck(data.hero) ? data.hero : UNMATCHED_DEFAULT_DECKS[0]);
        let p2Hero = validDeck(rawDecks[1]) && rawDecks[1] !== p1Hero
            ? rawDecks[1]
            : (p1Hero === UNMATCHED_DEFAULT_DECKS[1] ? UNMATCHED_DEFAULT_DECKS[0] : UNMATCHED_DEFAULT_DECKS[1]);
        let boardId = typeof data.boardId === 'string' && gameData.getBoard(data.boardId)
            ? data.boardId
            : (tutorial ? 'Sarpedon' : UNMATCHED_DEFAULT_BOARD);
        const verifiedChallengeId = players.length === 2 && typeof data.challengeId === 'string' && verifiedRuleScenarios.has(data.challengeId)
            ? data.challengeId
            : null;
        let bot = tutorial || data.p2Bot === true || data.seatControllers?.['1']?.type === 'local-ai';
        if (verifiedChallengeId) {
            const preset = challengeConfig(verifiedChallengeId, difficulty, p1Hero);
            boardId = preset.boardId;
            [p1Hero, p2Hero] = preset.decks;
            bot = true;
        }
        // 游戏注册为 server-only 种子；玩家视图也不暴露派生的牌局种子。
        const seed = Math.floor(random.random() * 4294967295) + 1;
        const usedHeroes = new Set<string>();
        const requestedHeroes = [p1Hero, p2Hero, ...rawDecks.slice(2)];
        const seats = players.map((_, index) => {
            const requested = requestedHeroes[index] ?? UNMATCHED_DEFAULT_DECKS[index];
            const hero = validDeck(requested) && !usedHeroes.has(requested)
                ? requested
                : gameData.listDeckIds().find((candidate: string) => !usedHeroes.has(candidate)) ?? 'AliceDeck';
            usedHeroes.add(hero);
            const seatId = String(index) as UnmatchedSeatId;
            const playerId = `P${index + 1}` as UnmatchedCore['seats'][number]['playerId'];
            const isBot = index === 1 && bot;
            return { seatId, playerId, hero, isBot, ready: quickStart || localMode };
        });
        if (verifiedChallengeId) {
            seats[0] = { ...seats[0], hero: p1Hero };
            seats[1] = { ...seats[1], hero: p2Hero, isBot: true, ready: quickStart || localMode };
        }
        const seatControllers = Object.fromEntries(seats.map(seat => [seat.seatId, {
            type: seat.seatId === '1' && bot ? 'local-ai' : 'human',
        }])) as UnmatchedCore['seatControllers'];
        const initialViews = Object.fromEntries(seats.map(seat => [seat.seatId, null])) as UnmatchedCore['views'];
        const core: UnmatchedCore = { phase: 'configure', seed,
            boardId, tutorial, localMode, seatControllers, firstTimeHints: false, challengeId: verifiedChallengeId, challengeDifficulty: difficulty, startingPlayer: 'P1',
            seats, commandHistory: [], views: { ...initialViews, spectator: null }, activeSeatId: null, winnerSeatId: null, winnerSeatIds: [], winnerTeamId: null, winReason: null, turn: 0 };
        if (!quickStart) return core;
        const projection = replay(core);
        return applyProjection(core, projection);
    },
    validate: (state, command) => { try { advance(state.core, command); return { valid: true }; } catch (error) { return { valid: false, error: error instanceof Error ? error.message : 'invalidCommand' }; } },
    execute: (state: MatchState<UnmatchedCore>, command) => {
        const choice = command.type === 'UNMATCHED_SUBMIT_CHOICE' ? command.payload.choice : undefined;
        const pending = state.core.views[command.playerId as UnmatchedSeatId]?.pendingSelection as { type?: string } | undefined;
        const actionSummary = choice ? String(choice.kind ?? pending?.type ?? 'choice') : undefined;
        const { views: nextViews, activeSeatId, winnerSeatId, winnerSeatIds, winnerTeamId, turn, ...nextCore } = advance(state.core, command);
        return [{ type: EVENT_TYPES[command.type], payload: { nextCore, nextViews, activeSeatId, winnerSeatId, winnerSeatIds, winnerTeamId, turn, actionSummary }, timestamp: command.timestamp ?? 0 }];
    },
    reduce: (core, event) => Object.values(EVENT_TYPES).includes(event.type)
        ? { ...event.payload.nextCore, views: event.payload.nextViews, activeSeatId: event.payload.activeSeatId, winnerSeatId: event.payload.winnerSeatId, winnerSeatIds: event.payload.winnerSeatIds, winnerTeamId: event.payload.winnerTeamId, turn: event.payload.turn }
        : core,
    // 种子可直接重建双方洗牌顺序，不能随玩家视图下发。
    playerView: (core, playerId) => ({ seed: 0, commandHistory: [], views: { [playerId]: core.views[playerId as UnmatchedSeatId] ?? null } as UnmatchedCore['views'] }),
    spectatorView: core => ({ seed: 0, commandHistory: [], views: { spectator: core.views.spectator } as UnmatchedCore['views'] }),
    isGameOver: core => core.phase === 'gameover'
        ? (core.winnerSeatIds?.length === 1 ? { winner: core.winnerSeatIds[0] } : core.winnerSeatIds?.length ? { winners: core.winnerSeatIds } : core.winnerSeatId ? { winner: core.winnerSeatId } : { draw: true })
        : undefined,
};
