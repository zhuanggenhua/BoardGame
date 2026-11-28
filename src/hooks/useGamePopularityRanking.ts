import React from 'react';
import { fetchAdminStats, type GamePlayTimeStat } from '../api/admin-stats';

export type { GamePlayTimeStat };

export type GamePopularityRankingStatus = 'disabled' | 'loading' | 'success' | 'failed';

export type GamePopularityRankingResult = {
    status: GamePopularityRankingStatus;
    popularityByGameId: Record<string, number>;
    durationByGameId: Record<string, number>;
    error?: string;
};

const HEAT_DURATION_WEIGHT = 0.5;
const HEAT_MATCH_COUNT_WEIGHT = 0.5;

function normalizeHeatMetric(value: number, maxValue: number) {
    if (value <= 0 || maxValue <= 0) {
        return 0;
    }
    return Math.log1p(value) / Math.log1p(maxValue);
}

export function buildBalancedPopularityByGameId(playTimeStats: GamePlayTimeStat[]) {
    const aggregatedStats = new Map<string, { totalDuration: number; count: number; recentCount: number; recentDuration: number }>();
    const hasRecentStats = playTimeStats.some(stat => stat.recentCount != null || stat.recentDuration != null);

    for (const stat of playTimeStats) {
        const gameId = typeof stat.gameName === 'string' ? stat.gameName.trim().toLowerCase() : '';
        if (!gameId) {
            continue;
        }

        const totalDuration = Number.isFinite(Number(stat.totalDuration))
            ? Math.max(0, Number(stat.totalDuration))
            : 0;
        const count = Number.isFinite(Number(stat.count))
            ? Math.max(0, Number(stat.count))
            : 0;

        const current = aggregatedStats.get(gameId) ?? { totalDuration: 0, count: 0, recentCount: 0, recentDuration: 0 };
        current.totalDuration += totalDuration;
        current.count += count;
        current.recentCount += Number.isFinite(Number(stat.recentCount)) ? Math.max(0, Number(stat.recentCount)) : 0;
        current.recentDuration += Number.isFinite(Number(stat.recentDuration)) ? Math.max(0, Number(stat.recentDuration)) : 0;
        aggregatedStats.set(gameId, current);
    }

    const statsEntries = Array.from(aggregatedStats.entries());
    const maxDuration = Math.max(0, ...statsEntries.map(([, stat]) => stat.totalDuration));
    const maxCount = Math.max(0, ...statsEntries.map(([, stat]) => stat.count));
    const maxRecentDuration = Math.max(0, ...statsEntries.map(([, stat]) => stat.recentDuration));
    const maxRecentCount = Math.max(0, ...statsEntries.map(([, stat]) => stat.recentCount));

    return Object.fromEntries(
        statsEntries.map(([gameId, stat]) => {
            const durationHeat = normalizeHeatMetric(stat.totalDuration, maxDuration);
            const matchCountHeat = normalizeHeatMetric(stat.count, maxCount);
            const balancedHeat = (durationHeat * HEAT_DURATION_WEIGHT) + (matchCountHeat * HEAT_MATCH_COUNT_WEIGHT);
            const recentHeat = (normalizeHeatMetric(stat.recentDuration, maxRecentDuration) + normalizeHeatMetric(stat.recentCount, maxRecentCount)) / 2;
            return [gameId, hasRecentStats ? balancedHeat * 0.35 + recentHeat * 0.65 : balancedHeat];
        }),
    );
}

export const useGamePopularityRanking = (enabled = true): GamePopularityRankingResult => {
    const [ranking, setRanking] = React.useState<GamePopularityRankingResult>(() => ({
        status: enabled ? 'loading' : 'disabled',
        popularityByGameId: {},
        durationByGameId: {},
    }));

    React.useEffect(() => {
        if (!enabled) {
            setRanking({ status: 'disabled', popularityByGameId: {}, durationByGameId: {} });
            return undefined;
        }

        const controller = new AbortController();

        setRanking({ status: 'loading', popularityByGameId: {}, durationByGameId: {} });

        void fetchAdminStats({ signal: controller.signal })
            .then((data) => {
                if (controller.signal.aborted) {
                    return;
                }
                setRanking({
                    status: 'success',
                    popularityByGameId: buildBalancedPopularityByGameId(data.playTimeStats),
                    durationByGameId: data.playTimeStats.reduce<Record<string, number>>((totals, stat) => {
                        const id = stat.gameName?.trim().toLowerCase();
                        const duration = Number(stat.totalDuration);
                        if (id && Number.isFinite(duration) && duration > 0) totals[id] = (totals[id] ?? 0) + duration;
                        return totals;
                    }, {}),
                });
            })
            .catch((error) => {
                if (controller.signal.aborted) {
                    return;
                }
                console.warn('[Lobby] 加载游戏热度失败，回退固定排序', error);
                setRanking({
                    status: 'failed',
                    popularityByGameId: {},
                    durationByGameId: {},
                    error: error instanceof Error ? error.message : '加载游戏热度失败',
                });
            });

        return () => controller.abort();
    }, [enabled]);

    return ranking;
};
