import { openBetrayalOnlineRoom } from './betrayalOnlineEntry';
import { seedMatchCredentials } from '../helpers/common';
import { measureMummyOpening } from './measureMummyOpening';
import { expect, test } from '@playwright/test';
import { initBetrayalContext, waitForBetrayalPageReady, warmBetrayalFrontend } from './betrayalTestHelpers';
import { attachPageDiagnostics, assertNoFatalFrontendErrors } from '../helpers/common';

test.use({ viewport: {width: 1600, height: 900} });
if (process.env.PW_BETRAYAL_D3D11 === '1') test.use({ launchOptions: { args: ['--use-gl=angle', '--use-angle=d3d11'] } });

test('单窗口完整播放序章，三名角色在片尾前就绪', async ({page, context}) => {
    test.setTimeout(150000);
    await initBetrayalContext(context);
    const diagnostics = attachPageDiagnostics(page, 'betrayal-three-map');
    await warmBetrayalFrontend(context);
    const room = await openBetrayalOnlineRoom(page, context);
    await waitForBetrayalPageReady(page);
    const browser = context.browser();
    if (!browser) throw new Error('序章测试需要真实浏览器');
    const peers = [];
    try {
        for (const seat of room.seats.slice(1)) {
            const peerContext = await browser.newContext({ baseURL: new URL(page.url()).origin });
            peers.push(peerContext);
            await initBetrayalContext(peerContext);
            await peerContext.addInitScript(id => {
                localStorage.setItem('guest_id', id); sessionStorage.setItem('guest_id', id);
            }, seat.guestId);
            const peer = await peerContext.newPage();
            await seedMatchCredentials(peer, 'betrayal', room.matchId, seat.playerId, seat.credentials);
            await peer.goto(`/play/betrayal/match/${room.matchId}?playerID=${seat.playerId}`);
            await waitForBetrayalPageReady(peer);
        }
        const pages = [page, ...peers.map(peer => peer.pages()[0])];
        const explorers = ['isa-valencia', 'anita-hernandez', 'father-warren-leung'];
        for (let index = 0; index < pages.length; index++) {
            await pages[index].getByTestId(`betrayal-character-card-${explorers[index]}`).click();
            await pages[index].getByTestId('betrayal-character-confirm').click();
        }
        await page.getByTestId('betrayal-character-scenario-button').click();
        await page.getByTestId('betrayal-scenario-option-mummy-rampage').click();
        await page.getByTestId('betrayal-scenario-select-current').click();
        for (const peer of pages.slice(1)) {
            await expect(peer.getByTestId('betrayal-character-confirm')).toHaveText(/确认此剧本/);
            await peer.getByTestId('betrayal-character-confirm').click();
        }
    } finally {
        for (const peer of peers) await peer.close();
    }
    const opening = page.getByTestId('betrayal-start-scenario-opening-stage');
    await expect(page.getByTestId('betrayal-character-confirm')).toHaveText(/开始剧本/);
    await page.getByTestId('betrayal-character-confirm').click();
    await expect(opening).toBeVisible({ timeout: 30000 });
    const playback = await measureMummyOpening(page);
    expect(playback.loaded).toBeGreaterThan(0);
    // Catch the multi-second shader stall separately from scattered decoding losses.
    expect(Math.max(0, ...playback.drops.map(([, count]) => count)), '不能连续丢失半秒的画面').toBeLessThan(15);
    await page.getByTestId('betrayal-start-scenario-opening-continue').click();
    await expect(page.getByTestId('betrayal-three-map-canvas')).toBeVisible({timeout: 1000});
    for (const [width, height] of [[1600, 900], [844, 390]]) {
        await page.setViewportSize({ width, height });
        await expect.poll(() => page.getByTestId('betrayal-three-map-canvas').evaluate(canvas => {
            const table = document.querySelector('[data-testid="betrayal-room-panel"]')!;
            return Math.round(table.getBoundingClientRect().bottom - canvas.getBoundingClientRect().bottom);
        }), { message: '棋盘应延伸至操作栏下方，不留整排黑底' }).toBeLessThanOrEqual(1);
    }
    assertNoFatalFrontendErrors([{label:'betrayal-three-map', diagnostics}]);
});
