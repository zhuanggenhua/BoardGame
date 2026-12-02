import { describe, expect, it } from 'vitest';
import { getGamesByCategory } from '../../config/games.config';
import { GAME_CATEGORIES, GAME_MODES } from '../../shared/gameCategories';
import { EXTERNAL_GAME_SEEDS } from '../../../apps/api/src/modules/ugc/external-game-seeds';

describe('平台 7 大分类与玩法模式覆盖', () => {
    it('发现页全部 7 个分类下都至少有 1 款自有游戏，且所有自有游戏都具备玩法模式标签', () => {
        const allGames = getGamesByCategory('All');
        expect(allGames.length).toBeGreaterThan(0);

        for (const [categoryId] of GAME_CATEGORIES) {
            const matched = getGamesByCategory(categoryId);
            expect(matched.length, `分类 ${categoryId} 缺少对应自有游戏`).toBeGreaterThan(0);
        }

        const modeTags = new Set(GAME_MODES.map(([modeId]) => `mode-${modeId}`));
        for (const game of allGames) {
            const hasMode = game.tags?.some((tag) => modeTags.has(tag));
            expect(hasMode, `游戏 ${game.id} 缺少 mode-* 标签`).toBe(true);
        }
    });

    it('外部游戏种子全部分配了有效的发现页分类、玩法模式与人数区间', () => {
        const validCategories = new Set<string>(GAME_CATEGORIES.map(([id]) => id));
        const validModes = new Set<string>(GAME_MODES.map(([id]) => id));

        for (const seed of EXTERNAL_GAME_SEEDS) {
            expect(validCategories.has(seed.category), `${seed.gameId} 分类无效: ${seed.category}`).toBe(true);
            expect(validModes.has(seed.gameMode), `${seed.gameId} 模式无效: ${seed.gameMode}`).toBe(true);
            expect(seed.minPlayers).toBeGreaterThanOrEqual(1);
            expect(seed.maxPlayers).toBeGreaterThanOrEqual(seed.minPlayers);
            expect(seed.bestPlayers.length, `${seed.gameId} 缺少推荐人数`).toBeGreaterThan(0);
            for (const count of seed.bestPlayers) {
                expect(count).toBeGreaterThanOrEqual(seed.minPlayers);
                expect(count).toBeLessThanOrEqual(seed.maxPlayers);
            }
            expect(seed.durationMinutes, `${seed.gameId} 缺少游玩时长`).toBeGreaterThan(0);
        }

        for (const categoryId of validCategories) {
            expect(
                EXTERNAL_GAME_SEEDS.some((seed) => seed.category === categoryId),
                `外部游戏种子缺少 ${categoryId} 分类条目`,
            ).toBe(true);
        }
    });
});
