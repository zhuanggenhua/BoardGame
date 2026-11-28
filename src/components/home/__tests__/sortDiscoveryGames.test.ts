import { describe, expect, it } from 'vitest';
import { sortDiscoveryGames } from '../sortDiscoveryGames';

describe('发现页排序', () => {
    it('时长优先，同等时长按点赞，只有点赞的游戏也排在两项皆无之前', () => {
        const games = ['empty', 'liked', 'tie-low', 'long', 'tie-high', 'empty-2'].map(id => ({ id }));
        const sorted = sortDiscoveryGames(games, { long: 200, 'tie-low': 100, 'tie-high': 100 }, { liked: 5, 'tie-low': 1, 'tie-high': 2 });
        expect(sorted.map(game => game.id)).toEqual(['long', 'tie-high', 'tie-low', 'liked', 'empty', 'empty-2']);
    });
});
