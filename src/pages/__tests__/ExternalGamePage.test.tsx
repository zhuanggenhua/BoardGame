// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, MemoryRouter, Route, RouterProvider, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ getGame: vi.fn(), openBrowser: vi.fn(async (_url: string) => {}), play: vi.fn(() => ({ seconds: 0, syncError: false })) }));
vi.mock('../../api/external-games', () => ({ getExternalGame: mocks.getGame, getOwnedGame: mocks.getGame }));
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ token: 'test-token', isLoading: false }) }));
vi.mock('../../lib/mobile/externalBrowser', () => ({ canOpenExternalBrowser: () => true, openExternalBrowser: mocks.openBrowser }));
vi.mock('../../components/external/useExternalPlay', () => ({ useExternalPlay: mocks.play }));
vi.mock('../../components/game/framework/widgets/GameHUD', () => ({ GameHUD: ({ mode }: { mode: string }) => <div data-testid="game-hud" data-mode={mode} /> }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string, options?: { name?: string }) => key === 'platform.externalGamePage.iframeTitle' ? `${options?.name} 游戏` : key }) }));
import ExternalGamePage from '../ExternalGamePage';

beforeEach(() => {
    vi.clearAllMocks();
    mocks.getGame.mockResolvedValue({ gameId: 'external-test', name: '测试游戏', url: 'https://example.com/game',
        category: 'card', author: '作者', authorProfileUrl: '', description: '介绍', rules: '', coverUrl: '', published: true,
        embedStatus: 'allowed', embedReason: '', ownerUserId: null });
});
describe('外链页与计时生命周期', () => {
    it('第三方外链游戏即使被探测为 allowed 或带 direct=1 也不走内嵌，安全回到首页弹窗而不触发同标签页跳转', async () => {
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        const url = 'https://ihaf.ai/games/sky-team';
        mocks.getGame.mockResolvedValueOnce({ gameId: 'external-link-sky-team', name: '天合小队', url, directLink: true, published: true, embedStatus: 'allowed', embedCheckedUrl: url });
        const router = createMemoryRouter([{ path: '/external/:gameId', element: <ExternalGamePage /> }, { path: '/', element: <div data-testid="home-landing">首页</div> }], { initialEntries: ['/external/external-link-sky-team?direct=1'] });
        render(<QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider>);
        await waitFor(() => expect(router.state.location.pathname + router.state.location.search).toBe('/?game=external-link-sky-team'));
        expect(screen.queryByTitle('天合小队 游戏')).toBeNull();
        expect(mocks.openBrowser).not.toHaveBeenCalled();
    });
    it('禁止嵌入的直达外链也安全回到首页弹窗，避免历史回退死循环', async () => {
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        const url = 'https://example.com/blocked';
        mocks.getGame.mockResolvedValueOnce({ gameId: 'external-blocked', name: '禁止嵌入', url, directLink: true, published: true, embedStatus: 'blocked', embedCheckedUrl: url });
        const router = createMemoryRouter([{ path: '/external/:gameId', element: <ExternalGamePage /> }, { path: '/', element: <div>首页</div> }], { initialEntries: ['/external/external-blocked?direct=1'] });
        render(<QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider>);
        await waitFor(() => expect(router.state.location.pathname + router.state.location.search).toBe('/?game=external-blocked'));
        expect(screen.queryByTitle('禁止嵌入 游戏')).toBeNull();
        expect(mocks.openBrowser).not.toHaveBeenCalled();
    });
    it('MK 的已核验地址可保留原站来源', async () => {
        mocks.getGame.mockResolvedValueOnce({ gameId: 'external-mage-knight-web', name: 'MK', url: 'http://e7-auto.7skyun.com:41956/', published: true, embedStatus: 'unknown', embedReason: '' });
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        render(<QueryClientProvider client={client}><MemoryRouter initialEntries={['/external/external-mage-knight-web']}><Routes>
            <Route path="/external/:gameId" element={<ExternalGamePage />} />
        </Routes></MemoryRouter></QueryClientProvider>);
        const frame = await screen.findByTitle('MK 游戏');
        expect(frame.getAttribute('src')).toBe('http://e7-auto.7skyun.com:41956/');
        expect(frame.getAttribute('sandbox')).toContain('allow-same-origin');
    });
    it('未经核验的第三方游戏不会获得原站权限，且非 directLink 允许嵌入时正常渲染', async () => {
        const url = 'https://skfriends.asia:666/games/iki/';
        mocks.getGame.mockResolvedValueOnce({ gameId: 'external-link-iki', name: '江户', url, published: true, embedStatus: 'allowed', embedCheckedUrl: url });
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        render(<QueryClientProvider client={client}><MemoryRouter initialEntries={['/external/external-link-iki']}><Routes>
            <Route path="/external/:gameId" element={<ExternalGamePage />} />
        </Routes></MemoryRouter></QueryClientProvider>);
        expect((await screen.findByTitle('江户 游戏')).getAttribute('sandbox')).not.toContain('allow-same-origin');
    });
    it('仅已核验的爱丽丝地址保留原站来源，其他地址仍使用原沙箱', async () => {
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        const router = createMemoryRouter([{ path: '/external/:gameId', element: <ExternalGamePage /> }], { initialEntries: ['/external/external-queen-alice'] });
        mocks.getGame.mockResolvedValueOnce({ gameId: 'external-queen-alice', name: '爱丽丝', url: 'https://queen-alice.onwardtool.com/', published: true, embedStatus: 'allowed', embedReason: '' });
        render(<QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider>);
        const aliceFrame = await screen.findByTitle('爱丽丝 游戏');
        expect(aliceFrame.getAttribute('sandbox')).toContain('allow-same-origin');
        expect(aliceFrame.getAttribute('src')).toBe('https://onwardtool.com/queen-alice/');
        mocks.getGame.mockResolvedValueOnce({ gameId: 'external-other', name: '其他游戏', url: 'https://example.com/', published: true, embedStatus: 'allowed', embedReason: '' });
        await act(async () => { await router.navigate('/external/external-other'); });
        expect((await screen.findByTitle('其他游戏 游戏')).getAttribute('sandbox')).not.toContain('allow-same-origin');
        mocks.getGame.mockResolvedValue({ gameId: 'external-queen-alice', name: '变更地址', url: 'https://example.com/', published: true, embedStatus: 'allowed', embedReason: '' });
        await act(async () => { await router.navigate('/external/external-queen-alice'); });
        expect((await screen.findByTitle('变更地址 游戏')).getAttribute('sandbox')).not.toContain('allow-same-origin');
    });
    it('内嵌游戏保留返回菜单并在后台计时', async () => {
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        render(<QueryClientProvider client={client}><MemoryRouter initialEntries={['/external/external-test']}><Routes>
            <Route path="/external/:gameId" element={<ExternalGamePage />} />
        </Routes></MemoryRouter></QueryClientProvider>);
        await screen.findByTitle('测试游戏 游戏');
        expect(screen.queryByRole('link', { name: /platform.externalGamePage.openOriginal/ })).toBeNull();
        expect(screen.getByTestId('game-hud').getAttribute('data-mode')).toBe('external');
        expect(mocks.play).toHaveBeenLastCalledWith('external-test', 'test-token', true);
    });
    it('后台下架或详情重取失败时卸载 iframe 并结束计时', async () => {
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        render(<QueryClientProvider client={client}><MemoryRouter initialEntries={['/external/external-test']}><Routes>
            <Route path="/external/:gameId" element={<ExternalGamePage />} />
        </Routes></MemoryRouter></QueryClientProvider>);
        expect(await screen.findByTitle('测试游戏 游戏')).toBeTruthy();
        expect(mocks.play).toHaveBeenLastCalledWith('external-test', 'test-token', true);
        mocks.getGame.mockRejectedValue(new Error('游戏已下架'));
        await client.invalidateQueries({ queryKey: ['external-game', 'external-test'] });
        await screen.findByRole('alert');
        expect(screen.queryByTitle('测试游戏 游戏')).toBeNull();
        await waitFor(() => expect(mocks.play).toHaveBeenLastCalledWith('external-test', 'test-token', false));
    });
    it('从一个外链游戏跳到另一个时对新游戏重新开玩', async () => {
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        const router = createMemoryRouter([{ path: '/external/:gameId', element: <ExternalGamePage /> }], { initialEntries: ['/external/external-test'] });
        render(<QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider>);
        expect(await screen.findByTitle('测试游戏 游戏')).toBeTruthy();
        expect(mocks.play).toHaveBeenLastCalledWith('external-test', 'test-token', true);
        mocks.getGame.mockResolvedValue({ gameId: 'external-other', name: '另一游戏', url: 'https://example.com/other',
            category: 'card', author: '作者', authorProfileUrl: '', description: '介绍', rules: '', coverUrl: '', published: true,
            embedStatus: 'allowed', embedReason: '', ownerUserId: null });
        await act(async () => { await router.navigate('/external/external-other'); });
        await waitFor(() => expect(mocks.play).toHaveBeenLastCalledWith('external-other', 'test-token', true));
        expect(await screen.findByTitle('另一游戏 游戏')).toBeTruthy();
    });
});
