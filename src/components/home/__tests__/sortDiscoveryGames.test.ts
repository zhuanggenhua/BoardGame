import { describe, expect, it } from 'vitest';
import { sortDiscoveryGames } from '../sortDiscoveryGames';

describe('发现页排序', () => {
    it('时长优先，同等时长按点赞，只有点赞的游戏也排在两项皆无之前', () => {
        const games = ['empty', 'liked', 'tie-low', 'long', 'tie-high', 'empty-2'].map(id => ({ id }));
        const sorted = sortDiscoveryGames(games, { long: 200, 'tie-low': 100, 'tie-high': 100 }, { liked: 5, 'tie-low': 1, 'tie-high': 2 });
        expect(sorted.map(game => game.id)).toEqual(['long', 'tie-high', 'tie-low', 'liked', 'empty', 'empty-2']);
    });

    it('平台自有游戏始终排在外部游戏之前，再按各自时长与点赞降序', () => {
        const games = [
            { id: 'external-hot' },
            { id: 'builtin-idle' },
            { id: 'external-idle' },
            { id: 'builtin-hot' },
            { id: 'custom-card', external: true },
        ];
        const sorted = sortDiscoveryGames(games, { 'external-hot': 9999, 'builtin-hot': 10 }, { 'external-hot': 50 });
        expect(sorted.map(game => game.id)).toEqual(['builtin-hot', 'builtin-idle', 'external-hot', 'external-idle', 'custom-card']);
    });
});
