import type { Command } from '../../../engine/types';

export type UnmatchedPhase = 'configure' | 'playing' | 'gameover';
export type UnmatchedSeatId = '0' | '1';
export interface UnmatchedSeatConfig {
    playerId: 'P1' | 'P2';
    seatId: UnmatchedSeatId;
    hero: string;
    isBot: boolean;
    ready: boolean;
}

export type UnmatchedCommand =
    | Command<'UNMATCHED_SELECT_HERO', { hero: string; seatId?: UnmatchedSeatId }>
    | Command<'UNMATCHED_UPDATE_CONFIG', {
        boardId?: string;
        startingPlayer?: 'P1' | 'P2';
        p2Bot?: boolean;
        challengeId?: string | null;
        challengeDifficulty?: 'normal' | 'heroic';
        firstTimeHints?: boolean;
    }>
    | Command<'UNMATCHED_START_MATCH', Record<string, never>>
    | Command<'UNMATCHED_SUBMIT_CHOICE', { choice: Record<string, unknown> }>
    | Command<'UNMATCHED_RESIGN', Record<string, never>>;

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type Snapshot = { [key: string]: JsonValue };
export interface UnmatchedCore {
    phase: UnmatchedPhase;
    seed: number;
    boardId: string;
    tutorial: boolean;
    localMode: boolean;
    seatControllers: { '0': { type: 'human' }; '1': { type: 'human' | 'local-ai' } };
    firstTimeHints: boolean;
    challengeId: string | null;
    challengeDifficulty?: 'normal' | 'heroic';
    startingPlayer: 'P1' | 'P2';
    seats: [UnmatchedSeatConfig, UnmatchedSeatConfig];
    commandHistory: { seatId: UnmatchedSeatId; type: UnmatchedCommand['type']; payload: JsonValue }[];
    views: { '0': Snapshot | null; '1': Snapshot | null; spectator: Snapshot | null };
    activeSeatId: UnmatchedSeatId | null;
    winnerSeatId: UnmatchedSeatId | null;
    winReason: string | null;
    turn: number;
}
