import { describe, expect, it } from 'vitest';
import { loadGameData } from '../data/gameDataLoader';
import { advanceMatch, createMatch, getMatchSnapshot } from '../domain/engine/engine/match.mjs';

describe('Unmatched 原始数据与引擎', () => {
    it('同步复用静态数据，并包含普通和教程地图', () => {
        const data = loadGameData();
        expect(loadGameData()).toBe(data);
        expect(data.getBoard('Marmoreal')).toBeTruthy();
        expect(data.getBoard('Sarpedon')).toBeTruthy();
        expect(data.getDeck('AliceDeck')).toBeTruthy();
        expect(data.getDeck('MedusaDeck')).toBeTruthy();
    });

    it('按源规则在 Sarpedon 初始化 Alice 对 Medusa 教程', () => {
        const match = createMatch({
            gameData: loadGameData(), boardId: 'Sarpedon', tutorial: true, seed: 1,
            players: [{ id: 'P1', deckId: 'AliceDeck' }, { id: 'P2', deckId: 'MedusaDeck' }],
        });
        advanceMatch(match);
        const snapshot = getMatchSnapshot(match, 'P1');
        expect(snapshot.boardId).toBe('Sarpedon');
        expect(snapshot.players.map((player: { deckId: string }) => player.deckId)).toEqual(['AliceDeck', 'MedusaDeck']);
        expect(snapshot.pendingSelection.type).toBe('TutorialMessage');
    });
});
