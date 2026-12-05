import { useCallback, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AUTH_API_URL } from '../config/server';
import { useAuth } from '../contexts/AuthContext';
import {
    getRecentGames,
    recordRecentGame,
    type RecentGameEntry,
    type RecentGameMode,
} from '../api/user-settings';

const RECENT_GAMES_STORAGE_KEY = 'bg-recent-games-v1';
const MAX_RECENT_GAMES = 12;

interface ActivityFallbackGame {
    gameId: string;
    lastPlayed?: string;
}

function readStoredRecentGames(): RecentGameEntry[] {
    if (typeof window === 'undefined') return [];
    try {
        const raw = window.localStorage.getItem(RECENT_GAMES_STORAGE_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return [];
        return parsed.filter(
            (item): item is RecentGameEntry =>
                Boolean(item)
                && typeof item.gameId === 'string'
                && typeof item.lastPlayedAt === 'string'
                && Number.isFinite(Date.parse(item.lastPlayedAt)),
        );
    } catch {
        return [];
    }
}

function writeStoredRecentGames(entries: RecentGameEntry[]): void {
    if (typeof window === 'undefined') return;
    try {
        window.localStorage.setItem(RECENT_GAMES_STORAGE_KEY, JSON.stringify(entries.slice(0, MAX_RECENT_GAMES)));
    } catch {
        // 浏览器禁用存储或超限时降级为内存态
    }
}

export function mergeRecentGameEntries(...lists: ReadonlyArray<readonly RecentGameEntry[]>): RecentGameEntry[] {
    const merged = lists.flat().filter(
        entry => Boolean(entry.gameId) && Number.isFinite(Date.parse(entry.lastPlayedAt)),
    );
    merged.sort((a, b) => Date.parse(b.lastPlayedAt) - Date.parse(a.lastPlayedAt));
    const seen = new Set<string>();
    const result: RecentGameEntry[] = [];
    for (const entry of merged) {
        if (seen.has(entry.gameId)) continue;
        seen.add(entry.gameId);
        result.push(entry);
        if (result.length >= MAX_RECENT_GAMES) break;
    }
    return result;
}

/** 统一管理「最近游玩」列表：访客落本地缓存，已登录用户同步云端并回退历史对局。 */
export function useRecentGames() {
    const { user, token } = useAuth();
    const queryClient = useQueryClient();
    const [localEntries, setLocalEntries] = useState<RecentGameEntry[]>(readStoredRecentGames);

    const serverRecent = useQuery({
        queryKey: ['recent-games', user?.id ?? null],
        enabled: Boolean(user && token),
        staleTime: 30_000,
        queryFn: () => getRecentGames(token!),
    });

    const activityFallback = useQuery({
        queryKey: ['user-game-activity-recent-fallback', user?.id ?? null],
        enabled: Boolean(user && token && serverRecent.isSuccess && (serverRecent.data?.length ?? 0) === 0),
        staleTime: 60_000,
        queryFn: async (): Promise<RecentGameEntry[]> => {
            const response = await fetch(`${AUTH_API_URL}/profile/activity`, {
                headers: { Authorization: `Bearer ${token}` },
            });
            if (!response.ok) return [];
            const payload = await response.json() as { games?: ActivityFallbackGame[] };
            if (!Array.isArray(payload.games)) return [];
            return payload.games
                .filter(item => typeof item.gameId === 'string' && typeof item.lastPlayed === 'string')
                .map(item => ({ gameId: item.gameId, mode: 'online' as const, lastPlayedAt: item.lastPlayed! }));
        },
    });

    const recentGames = useMemo(
        () => mergeRecentGameEntries(serverRecent.data ?? [], activityFallback.data ?? [], localEntries),
        [activityFallback.data, localEntries, serverRecent.data],
    );

    const recordPlay = useCallback((gameId: string, mode?: RecentGameMode) => {
        if (!gameId) return;
        const entry: RecentGameEntry = {
            gameId,
            ...(mode ? { mode } : {}),
            lastPlayedAt: new Date().toISOString(),
        };
        setLocalEntries(current => {
            const next = mergeRecentGameEntries([entry], current);
            writeStoredRecentGames(next);
            return next;
        });
        if (user && token) {
            void recordRecentGame(token, gameId, mode)
                .then(updated => {
                    queryClient.setQueryData(['recent-games', user.id], updated);
                })
                .catch(() => {
                    // 本地乐观记录已保留，网络异常不阻断启动流程
                });
        }
    }, [queryClient, token, user]);

    return {
        recentGames,
        recordPlay,
        isLoaded: !user || !token || serverRecent.isSuccess || serverRecent.isError,
    };
}
