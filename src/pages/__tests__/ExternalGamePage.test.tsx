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
    it('农场主在原站禁止应用嵌入时直接打开原站', async () => {
        const url = 'https://open-agricola.titanxxh.com/';
        mocks.getGame.mockResolvedValueOnce({ gameId: 'external-link-open-agricola', name: '农场主', url, directLink: true, published: true, embedStatus: 'allowed', embedCheckedUrl: url });
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        render(<QueryClientProvider client={client}><MemoryRouter initialEntries={['/external/external-link-open-agricola?direct=1']}><Routes>
            <Route path="/external/:gameId" element={<ExternalGamePage />} /><Route path="/" element={<div>首页</div>} />
        </Routes></MemoryRouter></QueryClientProvider>);
        await waitFor(() => expect(mocks.openBrowser).toHaveBeenCalledWith(url));
        expect(screen.queryByTitle('农场主 游戏')).toBeNull();
    });
    it('星杯传说的原站提示可由玩家自行处理', async () => {
        const url = 'https://ag.ssyy.tech:50000/';
        mocks.getGame.mockResolvedValueOnce({ gameId: 'external-link-asteriated-grail', name: '星杯传说', url, directLink: true, published: true, embedStatus: 'allowed', embedCheckedUrl: url });
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        render(<QueryClientProvider client={client}><MemoryRouter initialEntries={['/external/external-link-asteriated-grail?direct=1']}><Routes>
            <Route path="/external/:gameId" element={<ExternalGamePage />} />
        </Routes></MemoryRouter></QueryClientProvider>);
        const sandbox = (await screen.findByTitle('星杯传说 游戏')).getAttribute('sandbox');
        expect(sandbox).toContain('allow-modals');
        expect(sandbox).toContain('allow-same-origin');
    });
    it('直达入口仅在检测允许时嵌入，禁止时打开原站', async () => {
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        mocks.getGame.mockResolvedValueOnce({ gameId: 'external-test', name: '测试游戏', url: 'https://example.com/game', directLink: true, published: true, embedStatus: 'allowed', embedCheckedUrl: 'https://example.com/game' });
        const router = createMemoryRouter([{ path: '/external/:gameId', element: <ExternalGamePage /> }, { path: '/', element: <div>首页</div> }], { initialEntries: ['/external/external-test?direct=1'] });
        render(<QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider>);
        expect(await screen.findByTitle('测试游戏 游戏')).toBeTruthy();
        mocks.getGame.mockResolvedValue({ gameId: 'external-blocked', name: '禁止嵌入', url: 'https://example.com/blocked', directLink: true, published: true, embedStatus: 'blocked', embedCheckedUrl: 'https://example.com/blocked' });
        await act(async () => { await router.navigate('/external/external-blocked?direct=1'); });
        await waitFor(() => expect(mocks.openBrowser).toHaveBeenCalledWith('https://example.com/blocked'));
        expect(screen.queryByTitle('禁止嵌入 游戏')).toBeNull();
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
    it.each([
        ['external-link-bghall', 'https://bghall.cn/', '桌游大厅'],
        ['external-link-ihaf-keep-the-heroes-out-base', 'https://ihaf.ai/games/keep-the-heroes-out-base', '英雄止步'],
        ['external-link-dune-imperium', 'https://dune.huangjunhao.xyz/', '沙丘'],
        ['external-link-stellar-echo', 'https://bg.ender-wiggin.com:8443/auth', '聆星计划'],
        ['external-link-boardverse', 'https://boardgamesociety.cn/', 'BoardVerse'],
        ['external-link-world-order', 'https://playworldorder.com/', '世界秩序'],
        ['external-link-netrunner', 'https://play.sneakdoorbeta.net/', '矩阵潜袭'],
        ['external-link-iki', 'https://skfriends.asia:666/games/iki/', '江户职人物语'],
        ['external-link-arknights-splendor', 'https://skfriends.asia:666/games/arknights-splendor/game/', '璀璨宝石·明日方舟'],
        ['external-link-camel-race', 'https://skfriends.asia:666/games/camel-race/', '骆驼大赛'],
        ['external-link-royal-port', 'https://skfriends.asia:666/games/royal-port/', '皇家港'],
        ['external-link-skfriends', 'https://skfriends.asia:666/', '朋友们的桌游大厅'],
        ['external-link-detective', 'https://skfriends.asia:666/', '罪案疑云'],
    ])('仅给已核实地址 %s 保留原站来源', async (gameId, url, name) => {
        mocks.getGame.mockResolvedValueOnce({ gameId, name, url, directLink: true, published: true, embedStatus: 'allowed', embedCheckedUrl: url });
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[`/external/${gameId}?direct=1`]}><Routes>
            <Route path="/external/:gameId" element={<ExternalGamePage />} />
        </Routes></MemoryRouter></QueryClientProvider>);
        expect((await screen.findByTitle(`${name} 游戏`)).getAttribute('sandbox')).toContain('allow-same-origin');
    });
    it('朋友们大厅游戏更换网址后不再获得原站权限', async () => {
        const url = 'https://example.com/other';
        mocks.getGame.mockResolvedValueOnce({ gameId: 'external-link-iki', name: '江户', url, directLink: true, published: true, embedStatus: 'allowed', embedCheckedUrl: url });
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        render(<QueryClientProvider client={client}><MemoryRouter initialEntries={['/external/external-link-iki?direct=1']}><Routes>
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
