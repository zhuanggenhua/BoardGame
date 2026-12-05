// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PlatformDiscoverHero } from '../PlatformDiscoverHero';
import { PlatformGameFilterPanel, PlatformGameFilterTrigger } from '../PlatformGameFilter';
import type { PlatformCatalogGame } from '../PlatformGameCard';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, options?: Record<string, unknown>) => {
            if (typeof options?.defaultValue === 'string') return options.defaultValue;
            if (key === 'platform.gameFilter.playerCountOne' || key === 'platform.gameFilter.playerCountMany') {
                return `${String(options?.count ?? '')}人`;
            }
            return key;
        },
    }),
}));

afterEach(cleanup);

const sampleCards: PlatformCatalogGame[] = [
    { id: 'dicethrone', titleKey: '王权骰铸', descriptionKey: '快节奏英雄骰子构筑对战', thumbnail: <span>DT</span> },
    { id: 'smashup', titleKey: '大杀四方', descriptionKey: '双阵营卡牌混战', thumbnail: <span>SU</span> },
];

describe('Option A 首页发现 Hero 与内联高级筛选', () => {
    it('有最近游玩记录时展示轮播并支持切换与直达大厅', () => {
        const openGame = vi.fn();
        render(
            <PlatformDiscoverHero
                allCards={sampleCards}
                recentGames={[
                    { gameId: 'smashup', mode: 'ai', lastPlayedAt: new Date().toISOString() },
                    { gameId: 'dicethrone', mode: 'online', lastPlayedAt: new Date(Date.now() - 3600_000).toISOString() },
                ]}
                lobbyMatches={[
                    {
                        matchID: 'room-open',
                        gameName: 'dicethrone',
                        players: [{ id: 0, name: '房主', isConnected: true }, { id: 1 }],
                        totalSeats: 2,
                        status: 'waiting',
                        isLocked: false,
                    },
                    {
                        matchID: 'room-locked',
                        gameName: 'smashup',
                        players: [{ id: 0, name: '私密', isConnected: true }],
                        totalSeats: 2,
                        status: 'waiting',
                        isLocked: true,
                    },
                ]}
                externalWaitingRooms={[
                    {
                        roomId: 'ext-1',
                        gameId: 'external-test',
                        title: '外部桌游',
                        hostName: '作者',
                        occupied: 1,
                        capacity: 4,
                    },
                ]}
                onOpenGame={openGame}
            />,
        );

        const carousel = screen.getByTestId('home-recent-carousel');
        expect(carousel.textContent).toContain('大杀四方');
        fireEvent.click(screen.getByRole('button', { name: '下一个游戏' }));
        expect(carousel.textContent).toContain('王权骰铸');
        fireEvent.click(screen.getByRole('button', { name: /进入大厅/ }));
        expect(openGame).toHaveBeenCalledWith('dicethrone');

        const waiting = screen.getByTestId('home-waiting-queue');
        expect(waiting.textContent).toContain('王权骰铸');
        expect(waiting.textContent).toContain('1/2 人');
        expect(waiting.textContent).toContain('外部桌游');
        expect(waiting.textContent).not.toContain('大杀四方');
    });

    it('内联高级筛选仅保留模式与单选人数，不含重复大类', () => {
        const onMode = vi.fn();
        const onCount = vi.fn();
        const onClear = vi.fn();
        const onClose = vi.fn();
        render(
            <>
                <PlatformGameFilterTrigger open mode="competitive" count={2} onToggle={() => {}} />
                <PlatformGameFilterPanel
                    mode="competitive"
                    count={2}
                    matchedCount={5}
                    onModeChange={onMode}
                    onCountChange={onCount}
                    onClear={onClear}
                    onClose={onClose}
                />
            </>,
        );

        expect(screen.getByText('高级筛选 · 2')).toBeTruthy();
        const panel = screen.getByTestId('platform-inline-filter-panel');
        expect(panel.textContent).not.toContain('美式');
        expect(panel.textContent).toContain('匹配 5 款');
        fireEvent.click(screen.getByRole('button', { name: '合作' }));
        expect(onMode).toHaveBeenCalledWith('cooperative');
        fireEvent.click(screen.getByRole('button', { name: '4人' }));
        expect(onCount).toHaveBeenCalledWith(4);
        fireEvent.click(screen.getByRole('button', { name: 'platform.gameFilter.clear' }));
        expect(onClear).toHaveBeenCalledOnce();
        fireEvent.click(screen.getByRole('button', { name: '收起' }));
        expect(onClose).toHaveBeenCalledOnce();
    });

    it('无最近游玩记录时精选推荐优先跳过实施中游戏并按活跃度排序', () => {
        render(
            <PlatformDiscoverHero
                allCards={[
                    { id: 'betrayal', titleKey: '山屋惊魂', descriptionKey: '实施中', statusTag: 'implementing', thumbnail: <span>BT</span> },
                    ...sampleCards,
                ]}
                recentGames={[]}
                lobbyMatches={[]}
                externalWaitingRooms={[]}
                playerCountsByGame={{ dicethrone: { online: 3, waiting: 1 } }}
                onOpenGame={() => {}}
            />,
        );

        const carousel = screen.getByTestId('home-recent-carousel');
        expect(carousel.textContent).toContain('热门游戏');
        expect(carousel.textContent).toContain('王权骰铸');
        expect(carousel.textContent).not.toContain('山屋惊魂');
    });
});
