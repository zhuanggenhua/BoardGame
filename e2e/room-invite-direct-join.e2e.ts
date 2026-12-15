import * as fs from 'node:fs';
import * as path from 'node:path';
import type { BrowserContext } from '@playwright/test';
import { expect, test } from './framework/fixtures';
import { createGuestId, getGameServerBaseURL } from './helpers/common';

const EVIDENCE_DIR = path.resolve(process.cwd(), 'evidence', 'room-invite-direct-join');

async function prepareContext(context: BrowserContext, ports: { gameServer: number; apiServer: number }) {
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

test('加密房间顶部悬浮窗一键复制免密链接，好友点击后免密直连入座且满员自动收起', async ({ browser, workerPorts }) => {
    test.setTimeout(120_000);
    fs.mkdirSync(EVIDENCE_DIR, { recursive: true });

    const gameServerUrl = getGameServerBaseURL(workerPorts.gameServer);
    const hostGuestId = createGuestId();

    const createRes = await fetch(`${gameServerUrl}/games/tictactoe/create`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            numPlayers: 2,
            playerName: '房主测试',
            setupData: {
                guestId: hostGuestId,
                ownerKey: `guest:${hostGuestId}`,
                ownerType: 'guest',
                roomName: '加密开黑房',
                password: '8899',
            },
        }),
    });
    expect(createRes.ok).toBe(true);
    const created = await createRes.json() as {
        matchID: string;
        ownerPlayerID?: string;
        ownerCredentials?: string;
        inviteToken?: string;
    };
    expect(created.matchID).toBeTruthy();
    expect(created.ownerCredentials).toBeTruthy();
    expect(created.inviteToken).toBeTruthy();

    const hostContext = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const friendContext = await browser.newContext({ viewport: { width: 1280, height: 720 } });

    try {
        await prepareContext(hostContext, workerPorts);
        await prepareContext(friendContext, workerPorts);

        await hostContext.addInitScript(() => {
            const win = window as Window & { __COPIED_INVITE_URL__?: string };
            Object.defineProperty(navigator, 'clipboard', {
                configurable: true,
                value: {
                    writeText: async (text: string) => {
                        win.__COPIED_INVITE_URL__ = text;
                    },
                },
            });
        });

        const hostPage = await hostContext.newPage();
        await hostPage.goto(`http://127.0.0.1:${workerPorts.frontend}/`, { waitUntil: 'domcontentloaded' });
        await hostPage.evaluate(({ matchID, credentials, inviteToken, guestId }) => {
            localStorage.setItem('guest_id', guestId);
            localStorage.setItem(`match_creds_${matchID}`, JSON.stringify({
                matchID,
                playerID: '0',
                credentials,
                inviteToken,
                gameName: 'tictactoe',
                playerName: '房主测试',
                updatedAt: Date.now(),
            }));
        }, {
            matchID: created.matchID,
            credentials: created.ownerCredentials!,
            inviteToken: created.inviteToken!,
            guestId: hostGuestId,
        });

        await hostPage.goto(
            `http://127.0.0.1:${workerPorts.frontend}/play/tictactoe/match/${created.matchID}?playerID=0`,
            { waitUntil: 'domcontentloaded' },
        );

        const banner = hostPage.getByTestId('room-invite-floating-banner');
        await expect(banner).toBeVisible({ timeout: 25_000 });
        await expect(banner).toContainText('1/2');
        await hostPage.waitForTimeout(400);
        await hostPage.screenshot({
            path: path.join(EVIDENCE_DIR, '01-host-waiting-invite-banner.png'),
            fullPage: false,
        });

        const copyBtn = hostPage.getByTestId('room-invite-copy-button');
        await copyBtn.click();
        await expect(copyBtn).toContainText('已复制', { timeout: 5_000 });
        await hostPage.waitForTimeout(300);
        await hostPage.screenshot({
            path: path.join(EVIDENCE_DIR, '02-host-copied-invite-link.png'),
            fullPage: false,
        });

        const copiedUrl = await hostPage.evaluate(
            () => (window as Window & { __COPIED_INVITE_URL__?: string }).__COPIED_INVITE_URL__ ?? '',
        );
        expect(copiedUrl).toContain(`/play/tictactoe/match/${created.matchID}?join=true&invite=${created.inviteToken}`);

        const friendPage = await friendContext.newPage();
        await friendPage.goto(copiedUrl, { waitUntil: 'domcontentloaded' });

        await expect(friendPage).toHaveURL(
            new RegExp(`/play/tictactoe/match/${created.matchID}\\?playerID=1$`),
            { timeout: 25_000 },
        );
        await expect(friendPage.getByTestId('room-invite-floating-banner')).toBeHidden();
        await friendPage.waitForTimeout(800);
        await friendPage.screenshot({
            path: path.join(EVIDENCE_DIR, '03-friend-direct-joined.png'),
            fullPage: false,
        });

        await expect(banner).toBeHidden({ timeout: 10_000 });
        await hostPage.waitForTimeout(400);
        await hostPage.screenshot({
            path: path.join(EVIDENCE_DIR, '04-host-full-banner-hidden.png'),
            fullPage: false,
        });
    } finally {
        await hostContext.close().catch(() => {});
        await friendContext.close().catch(() => {});
    }
});
