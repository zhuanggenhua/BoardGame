import { describe, expect, it } from 'vitest';
import type { MatchState, RandomFn } from '../../../engine/types';
import { UnmatchedDomain } from '../domain';
import type { UnmatchedCommand, UnmatchedCore } from '../domain/core-types';
import { replay } from '../domain/replay';
import { createMatch } from '../domain/engine/engine/match.mjs';
import { loadGameData } from '../data/gameDataLoader';
import { opponentPlayers } from '../domain/engine/engine/cards/helpers.mjs';

const random: RandomFn = { random: () => 0.5, d: () => 1, range: min => min, shuffle: array => array };
const state = (core: UnmatchedCore) => ({ core, sys: {} }) as MatchState<UnmatchedCore>;
function applyCommand(core: UnmatchedCore, command: UnmatchedCommand): UnmatchedCore {
    expect(UnmatchedDomain.validate(state(core), command)).toEqual({ valid: true });
    const before = JSON.stringify(core);
    const events = UnmatchedDomain.execute(state(core), command, random);
    expect(JSON.stringify(core)).toBe(before);
    return events.reduce(UnmatchedDomain.reduce, core);
}

describe('Unmatched 2v2', () => {
    it('assigns alternating teams, excludes teammates from opponents, and resolves team victory', () => {
        let core = UnmatchedDomain.setup(['0', '1', '2', '3'], random, {
            boardId: 'Marmoreal',
            decks: ['AliceDeck', 'MedusaDeck', 'KingArthurDeck', 'SinbadDeck'],
            quickStart: true,
        });

        expect(core.phase).toBe('playing');
        expect(core.seats).toHaveLength(4);
        expect(core.seats.map(seat => seat.playerId)).toEqual(['P1', 'P2', 'P3', 'P4']);
        for (let step = 0; step < 40; step += 1) {
            const seatId = core.activeSeatId;
            const pending = seatId ? (core.views[seatId] as { pendingSelection?: { type: string; options?: Array<{ id?: string; spaceId?: string }> } } | null)?.pendingSelection : null;
            if (!seatId || !pending || pending.type === 'ChooseAction') break;
            const option = pending.options?.[0];
            const choice = pending.type === 'PlaceSidekick' ? { spaceId: option?.spaceId } : { optionId: option?.id };
            expect(option, `seat ${seatId} must have a legal setup choice`).toBeTruthy();
            core = applyCommand(core, { type: 'UNMATCHED_SUBMIT_CHOICE', playerId: seatId, payload: { choice } });
        }
        const readyView = core.views[core.activeSeatId ?? '0'] as { pendingSelection?: { type: string } } | null;
        expect(readyView?.pendingSelection?.type).toBe('ChooseAction');
        const players = (core.views['0'] as { players: Array<{ id: string; team: number; eliminated: boolean }> }).players;
        expect(players.map(player => [player.id, player.team])).toEqual([
            ['P1', 1], ['P2', 2], ['P3', 1], ['P4', 2],
        ]);
        expect(replay(core).views['0']).toBeTruthy();
        expect(replay(core).views['3']).toBeTruthy();
        expect((replay(core).views.spectator as { players: unknown[] }).players).toHaveLength(4);

        const match = createMatch({ gameData: loadGameData(), boardId: 'Marmoreal', seed: 7, players: [
            { id: 'P1', deckId: 'AliceDeck', team: 1 }, { id: 'P2', deckId: 'MedusaDeck', team: 2 },
            { id: 'P3', deckId: 'KingArthurDeck', team: 1 }, { id: 'P4', deckId: 'SinbadDeck', team: 2 },
        ] });
        expect(opponentPlayers(match, match.playersById.get('P1'))?.map(player => player.id)).toEqual(['P2', 'P4']);

        const apply = (playerId: '1' | '3') => {
            const command = { type: 'UNMATCHED_RESIGN', playerId, payload: {} } as const satisfies UnmatchedCommand;
            core = applyCommand(core, command);
        };
        apply('1');
        expect(core.phase).toBe('playing');
        expect(UnmatchedDomain.isGameOver!(core)).toBeUndefined();
        apply('3');
        expect(core.phase).toBe('gameover');
        expect(core.winnerTeamId).toBe(1);
        expect(core.winnerSeatIds).toEqual(['0', '2']);
        expect(UnmatchedDomain.isGameOver!(core)).toEqual({ winners: ['0', '2'] });

        const quick = UnmatchedDomain.setup(['0', '1', '2', '3'], random, {
            decks: ['AliceDeck', 'MedusaDeck', 'KingArthurDeck', 'SinbadDeck'],
            quickStart: false,
        });
        expect(quick.seats.map(seat => seat.hero)).toEqual(['AliceDeck', 'MedusaDeck', 'KingArthurDeck', 'SinbadDeck']);
    });
});
