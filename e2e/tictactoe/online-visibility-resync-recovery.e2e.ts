import { expect, test } from '../framework/fixtures';
import type { BrowserContext, Page, WebSocketRoute } from '@playwright/test';
import { createGuestId, getGameServerBaseURL, joinMatchViaAPI, seedMatchCredentials } from '../helpers/common';
import { getMatchState } from '../helpers/state-injection';

type TicTacToeCore = {
    cells: Array<string | null>;
    currentPlayer: string;
};

async function installSyntheticVisibility(page: Page) {
    await page.evaluate(() => {
        let syntheticVisibility: DocumentVisibilityState = 'visible';
        Object.defineProperty(document, 'visibilityState', {
            configurable: true,
            get: () => syntheticVisibility,
        });
        Object.defineProperty(document, 'hidden', {
            configurable: true,
            get: () => syntheticVisibility === 'hidden',
        });
        (window as Window & { __setSyntheticVisibility?: (state: DocumentVisibilityState) => void }).__setSyntheticVisibility = (state) => {
            syntheticVisibility = state;
            document.dispatchEvent(new Event('visibilitychange'));
        };
    });
}

async function prepareGuestContext(context: BrowserContext, ports: { gameServer: number; apiServer: number }) {
    await context.addInitScript((workerPorts) => {
        (window as Window & { __E2E_TEST_MODE__?: boolean }).__E2E_TEST_MODE__ = true;
        (window as Window & { __E2E_SKIP_IMAGE_GATE__?: boolean }).__E2E_SKIP_IMAGE_GATE__ = true;
        (window as Window & { __FORCE_GAME_SERVER_URL__?: string }).__FORCE_GAME_SERVER_URL__ = `http://127.0.0.1:${workerPorts.gameServer}`;
        (window as Window & { __FORCE_API_SERVER_URL__?: string }).__FORCE_API_SERVER_URL__ = `http://127.0.0.1:${workerPorts.apiServer}`;
        localStorage.setItem('bg_locale_preference', 'zh-CN');
        localStorage.setItem('i18nextLng', 'zh-CN');
        localStorage.setItem('tutorial_skip', '1');
    }, ports);
}

async function readCells(page: Page): Promise<Array<string | null>> {
    return page.evaluate(() => {
        const state = window.__BG_TEST_HARNESS__?.state?.get?.() as { core?: TicTacToeCore } | undefined;
        if (!state?.core) throw new Error('井字棋客户端状态尚未就绪');
        return state.core.cells;
    });
}

async function triggerVisibilityCycle(page: Page, alsoDispatchFocus = false) {
    await page.evaluate((withFocus) => {
        const setVis = (window as Window & { __setSyntheticVisibility?: (state: DocumentVisibilityState) => void }).__setSyntheticVisibility;
        if (!setVis) throw new Error('缺少可见性控制注入');
        setVis('hidden');
        setVis('visible');
        if (withFocus) window.dispatchEvent(new Event('focus'));
    }, alsoDispatchFocus);
}

test('联机切屏、窗口聚焦、半开黑洞连接超时自愈与断网恢复后无需刷新即可继续操作', async ({ browser, page, workerPorts }, testInfo) => {
    test.setTimeout(180_000);
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(`host:pageerror:${err.message}`));

    const hostGuestId = createGuestId('ttt-resync-host');
    const created = await page.request.post(`${getGameServerBaseURL()}/games/tictactoe/create`, {
        data: {
            numPlayers: 2,
            playerName: '房主',
            setupData: { guestId: hostGuestId, ownerKey: `guest:${hostGuestId}`, ownerType: 'guest' },
        },
    });
    expect(created.ok()).toBe(true);
    const room = await created.json() as { matchID: string; ownerCredentials: string };
    await page.addInitScript((id) => {
        localStorage.setItem('guest_id', id);
        sessionStorage.setItem('guest_id', id);
    }, hostGuestId);
    await seedMatchCredentials(page, 'tictactoe', room.matchID, '0', room.ownerCredentials);

    let hostSocket: { client: WebSocketRoute; server: WebSocketRoute } | undefined;
    await page.context().routeWebSocket(
        (url) => url.port === String(workerPorts.gameServer) && url.pathname.includes('socket.io'),
        (client) => {
            hostSocket = { client, server: client.connectToServer() };
        },
    );

    const guestContext = await browser.newContext({ baseURL: testInfo.project.use.baseURL as string | undefined });
    let guestSocketCount = 0;
    let blackholeSocketIndex: number | null = null;

    try {
        await prepareGuestContext(guestContext, workerPorts);
        await guestContext.routeWebSocket(
            (url) => url.port === String(workerPorts.gameServer) && url.pathname.includes('socket.io'),
            (client) => {
                const index = ++guestSocketCount;
                const server = client.connectToServer();
                client.onMessage((message) => {
                    if (blackholeSocketIndex === index) return;
                    server.send(message);
                });
                server.onMessage((message) => {
                    if (blackholeSocketIndex === index) return;
                    client.send(message);
                });
            },
        );

        const guestPage = await guestContext.newPage();
        guestPage.on('pageerror', (err) => errors.push(`guest:pageerror:${err.message}`));

        const guestSeatId = createGuestId('ttt-resync-guest');
        const guestCredentials = await joinMatchViaAPI(guestPage, 'tictactoe', room.matchID, '1', '对手', guestSeatId);
        expect(guestCredentials).toBeTruthy();
        await seedMatchCredentials(guestContext, 'tictactoe', room.matchID, '1', guestCredentials!);

        await page.goto(`/play/tictactoe/match/${room.matchID}?playerID=0`, { waitUntil: 'domcontentloaded' });
        await guestPage.goto(`/play/tictactoe/match/${room.matchID}?playerID=1`, { waitUntil: 'domcontentloaded' });
        await expect(page.locator('[data-tutorial-id="cell-0"]')).toBeVisible({ timeout: 30000 });
        await expect(guestPage.locator('[data-tutorial-id="cell-0"]')).toBeVisible({ timeout: 30000 });
        await expect.poll(() => readCells(page), { timeout: 15000 }).toEqual(Array(9).fill(null));
        await expect.poll(() => readCells(guestPage), { timeout: 15000 }).toEqual(Array(9).fill(null));

        await installSyntheticVisibility(page);
        await installSyntheticVisibility(guestPage);

        // 1. 页面保持 visible 时触发 window.focus 并立即点击，不应吞掉首次点击或弹同步提示。
        await page.evaluate(() => {
            window.dispatchEvent(new Event('focus'));
            const cell = document.querySelector('[data-tutorial-id="cell-0"]') as HTMLElement | null;
            cell?.click();
        });
        await expect.poll(() => readCells(guestPage), { timeout: 15000 }).toMatchObject({ 0: '0' });
        await expect(page.getByText('正在同步上一步操作，请稍等。')).toHaveCount(0);

        // 2. 切屏 hidden 期间对手落子，切回 visible + focus 自动同步后无需刷新直接落子。
        await page.evaluate(() => {
            (window as Window & { __setSyntheticVisibility?: (state: DocumentVisibilityState) => void }).__setSyntheticVisibility?.('hidden');
        });
        await guestPage.locator('[data-tutorial-id="cell-1"]').click();
        await expect.poll(async () => ((await getMatchState(room.matchID, page)).core as TicTacToeCore).cells[1], { timeout: 15000 }).toBe('1');
        await page.evaluate(() => {
            (window as Window & { __setSyntheticVisibility?: (state: DocumentVisibilityState) => void }).__setSyntheticVisibility?.('visible');
            window.dispatchEvent(new Event('focus'));
        });
        await expect.poll(async () => (await readCells(page))[1], { timeout: 15000 }).toBe('1');
        await page.locator('[data-tutorial-id="cell-2"]').click();
        await expect.poll(async () => (await readCells(guestPage))[2], { timeout: 15000 }).toBe('0');

        // 3. 模拟切屏后半开僵尸连接（socket 仍显示 connected 但双向静默黑洞丢包）：
        // 触发切屏恢复后，黑洞期间点击应被阻塞不发脏命令，连续 2 次 sync 超时（~10s）后应自动重建连接并恢复点击。
        const activeGuestSocketIndex = guestSocketCount;
        blackholeSocketIndex = activeGuestSocketIndex;
        await triggerVisibilityCycle(guestPage, true);

        await guestPage.locator('[data-tutorial-id="cell-3"]').click();
        await expect(guestPage.getByText('正在同步上一步操作，请稍等。')).toBeVisible({ timeout: 5000 });
        expect(((await getMatchState(room.matchID, page)).core as TicTacToeCore).cells[3]).toBeNull();

        await expect.poll(() => guestSocketCount, {
            timeout: 25000,
            message: '半开僵尸连接在 2 次 sync 超时后应主动重建新的 WebSocket 连接',
        }).toBeGreaterThan(activeGuestSocketIndex);
        await expect(guestPage.getByText('正在同步上一步操作，请稍等。')).toHaveCount(0, { timeout: 10000 });

        await guestPage.locator('[data-tutorial-id="cell-3"]').click();
        await expect.poll(async () => (await readCells(page))[3], { timeout: 15000 }).toBe('1');

        // 4. 真实断网 + 断 WebSocket 后恢复网络，无需刷新即可继续落子。
        await page.context().setOffline(true);
        await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(false);
        expect(hostSocket).toBeDefined();
        await hostSocket!.server.close();
        await hostSocket!.client.close();
        await page.context().setOffline(false);
        await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(true);
        await triggerVisibilityCycle(page, false);
        await expect.poll(async () => {
            await page.locator('[data-tutorial-id="cell-4"]').click();
            return ((await getMatchState(room.matchID, page)).core as TicTacToeCore).cells[4];
        }, { timeout: 20000 }).toBe('0');
        await expect.poll(async () => (await readCells(guestPage))[4], { timeout: 15000 }).toBe('0');
        expect(errors).toEqual([]);
    } finally {
        await guestContext.close();
    }
});
