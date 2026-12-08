// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { GameChangelogPreview } from '../GameChangelogPreview';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'zh-CN' } }) }));
vi.mock('../../../config/games.config', () => ({ getAllGames: () => [{ id: 'test', type: 'game' }], getGameById: () => ({ id: 'test' }) }));
vi.mock('../../lobby/gameDetailsContent', () => ({ resolveGameDisplayName: () => '游戏' }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('显示已发布的置顶更新并保留摘要', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ changelogs: [{ id: '1', title: '版本标题', content: '更新摘要', pinned: true, published: true, createdAt: '2026-12-01' }] }) }));
    render(<GameChangelogPreview />);
    expect(await screen.findByText('版本标题')).toBeTruthy();
    expect(screen.getByText('更新摘要')).toBeTruthy();
    expect(screen.getByText('changelog.pinned')).toBeTruthy();
});
