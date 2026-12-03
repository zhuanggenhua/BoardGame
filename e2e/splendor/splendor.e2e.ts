import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Browser, Page } from '@playwright/test';
import { io } from 'socket.io-client';
import * as msgpackParser from 'socket.io-msgpack-parser';
import { test, expect } from '../framework';
import { clearEvidenceScreenshotsForTest, getEvidenceScreenshotPath as getSharedEvidenceScreenshotPath } from '../framework/evidenceScreenshots';
import { getMatchState, injectMatchState } from '../helpers/state-injection';
import type { SplendorCore } from '../../src/games/splendor/domain/types';
import {
    ensureGameServerAvailable,
    getGameServerBaseURL,
    initContext,
    joinMatchViaAPI,
    seedMatchCredentials,
    waitForMatchAvailable,
} from '../helpers/common';

const SPLENDOR_GAME_NAME = 'splendor';
const SPLENDOR_EVIDENCE_DIR = join(process.cwd(), 'test-results', 'evidence-screenshots');

function getEvidenceScreenshotPath(filename: string) {
    mkdirSync(SPLENDOR_EVIDENCE_DIR, { recursive: true });
    return join(SPLENDOR_EVIDENCE_DIR, filename);
}

async function readSplendorViewportMetrics(page: Page) {
    return page.evaluate(() => {
        const panel = document.querySelector<HTMLElement>('[data-testid="splendor-pregame-panel"]');
        const market = document.querySelector<HTMLElement>('[data-tutorial-id="sp-market"]');
        const bank = document.querySelector<HTMLElement>('[data-tutorial-id="sp-bank"]');
        const playerStatus = document.querySelector<HTMLElement>('[data-tutorial-id="sp-player-status"]');
        const shell = document.querySelector<HTMLElement>('.mobile-board-shell');
        const startButton = document.querySelector<HTMLElement>('[data-testid="splendor-start-game"]');
        const fabMenu = document.querySelector<HTMLElement>('[data-testid="fab-menu"]');

        const toRect = (node: HTMLElement | null) => {
            if (!node) return null;
            const rect = node.getBoundingClientRect();
            return {
                left: rect.left,
                right: rect.right,
                top: rect.top,
                bottom: rect.bottom,
                width: rect.width,
                height: rect.height,
            };
        };

        return {
            viewportWidth: window.innerWidth,
            viewportHeight: window.innerHeight,
            pageOverflowX: document.documentElement.scrollWidth - window.innerWidth,
            shellRect: toRect(shell),
            pregameRect: toRect(panel),
            startButtonRect: toRect(startButton),
            fabMenuRect: toRect(fabMenu),
            marketRect: toRect(market),
            bankRect: toRect(bank),
            playerStatusRect: toRect(playerStatus),
        };
    });
}

async function readSplendorSpriteDiagnostics(page: Page) {
    return page.evaluate(async () => {
        const inspect = async (selector: string) => {
            const element = document.querySelector<HTMLElement>(selector);
            if (!element) return null;
            const image = element.querySelector<HTMLImageElement>('img');
            const rect = element.getBoundingClientRect();
            const imageRect = image?.getBoundingClientRect() ?? null;
            const loadResult = image
                ? await new Promise<{ ok: boolean; naturalWidth: number; naturalHeight: number }>((resolve) => {
                    if (image.complete) {
                        resolve({
                            ok: image.naturalWidth > 0,
                            naturalWidth: image.naturalWidth,
                            naturalHeight: image.naturalHeight,
                        });
                        return;
                    }

                    const handleLoad = () => {
                        cleanup();
                        resolve({
                            ok: image.naturalWidth > 0,
                            naturalWidth: image.naturalWidth,
                            naturalHeight: image.naturalHeight,
                        });
                    };
                    const handleError = () => {
                        cleanup();
                        resolve({ ok: false, naturalWidth: 0, naturalHeight: 0 });
                    };
                    const cleanup = () => {
                        image.removeEventListener('load', handleLoad);
                        image.removeEventListener('error', handleError);
                    };

                    image.addEventListener('load', handleLoad, { once: true });
                    image.addEventListener('error', handleError, { once: true });
                })
                : { ok: false, naturalWidth: 0, naturalHeight: 0 };

            return {
                selector,
                sourceImagePath: element.getAttribute('data-splendor-sprite-url'),
                width: rect.width,
                height: rect.height,
                imgCurrentSrc: image?.currentSrc ?? null,
                imgRect: imageRect
                    ? {
                        width: imageRect.width,
                        height: imageRect.height,
                        left: imageRect.left,
                        top: imageRect.top,
                    }
                    : null,
                loadResult,
                outerHTML: element.outerHTML.slice(0, 600),
            };
        };

        return {
            marketCard: await inspect('[data-testid^="splendor-card-"] [data-splendor-sprite-preview="card"]'),
            nobleCard: await inspect('[data-splendor-sprite-preview="noble"]'),
        };
    });
}

async function waitForSplendorSpriteReady(page: Page) {
    await expect.poll(async () => {
        const diagnostics = await readSplendorSpriteDiagnostics(page);
        return Boolean(
            diagnostics.marketCard?.loadResult.ok
            && (diagnostics.marketCard?.loadResult.naturalWidth ?? 0) > 0
            && diagnostics.nobleCard?.loadResult.ok
            && (diagnostics.nobleCard?.loadResult.naturalWidth ?? 0) > 0,
        );
    }, {
        timeout: 10000,
        message: '等待 Splendor 卡图 sprite 真正加载完成',
    }).toBe(true);

    const diagnostics = await readSplendorSpriteDiagnostics(page);
    expect(diagnostics.marketCard).not.toBeNull();
    expect(diagnostics.marketCard!.loadResult.ok).toBe(true);
    expect(diagnostics.marketCard!.loadResult.naturalWidth).toBeGreaterThan(0);
    expect(diagnostics.nobleCard).not.toBeNull();
    expect(diagnostics.nobleCard!.loadResult.ok).toBe(true);
    expect(diagnostics.nobleCard!.loadResult.naturalWidth).toBeGreaterThan(0);
}

async function createSplendorRoomViaAPI(page: Page, guestId?: string): Promise<string | null> {
    try {
        const actualGuestId = guestId ?? `splendor_e2e_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
        const response = await page.request.post(`/games/${SPLENDOR_GAME_NAME}/create`, {
            data: { numPlayers: 2, setupData: { guestId: actualGuestId } },
        });
        if (!response.ok()) return null;
        const data = (await response.json().catch(() => null)) as { matchID?: string } | null;
        return data?.matchID ?? null;
    } catch {
        return null;
    }
}

async function createSplendorRoomViaUI(page: Page, startingPlayerId: string): Promise<string | null> {
    await page.goto('/', { waitUntil: 'domcontentloaded' }).catch(() => {});
    await page.getByRole('button', { name: /Splendor|璀璨宝石/i }).click();
    await page.getByRole('button', { name: /Create Room|创建房间/i }).click();
    await expect(page.getByRole('heading', { name: /Create Room|创建房间/i })).toBeVisible({ timeout: 10000 });
    await page.getByTestId('setup-option-select-startingPlayerId').selectOption(startingPlayerId);
    await page.getByRole('button', { name: /Confirm|确认/i }).click();

    try {
        await page.waitForURL(/\/play\/splendor\/match\//, { timeout: 15000 });
    } catch {
        return null;
    }

    return new URL(page.url()).pathname.split('/').pop() ?? null;
}

async function setupSplendorOnlineMatch(browser: Browser, baseURL: string | undefined) {
    const hostContext = await browser.newContext({ baseURL });
    await initContext(hostContext, { storageKey: '__splendor_storage_reset_host', skipTutorial: false });
    const hostPage = await hostContext.newPage();
    await hostPage.goto('/', { waitUntil: 'domcontentloaded' }).catch(() => {});

    if (!(await ensureGameServerAvailable(hostPage))) return null;

    const hostGuestId = `splendor_host_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
    const matchId = await createSplendorRoomViaAPI(hostPage, hostGuestId);
    if (!matchId) return null;

    const hostCredentials = await joinMatchViaAPI(hostPage, SPLENDOR_GAME_NAME, matchId, '0', `Host-${Date.now()}`, hostGuestId);
    if (!hostCredentials) return null;

    await seedMatchCredentials(hostContext, SPLENDOR_GAME_NAME, matchId, '0', hostCredentials);
    if (!(await waitForMatchAvailable(hostPage, SPLENDOR_GAME_NAME, matchId, 20000))) return null;
    await hostPage.goto(`/play/${SPLENDOR_GAME_NAME}/match/${matchId}?playerID=0`, { waitUntil: 'domcontentloaded' });

    const guestContext = await browser.newContext({ baseURL });
    await initContext(guestContext, { storageKey: '__splendor_storage_reset_guest', skipTutorial: false });
    const guestPage = await guestContext.newPage();
    await guestPage.goto('/', { waitUntil: 'domcontentloaded' }).catch(() => {});

    const guestGuestId = `splendor_guest_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
    const guestCredentials = await joinMatchViaAPI(guestPage, SPLENDOR_GAME_NAME, matchId, '1', `Guest-${Date.now()}`, guestGuestId);
    if (!guestCredentials) return null;

    await seedMatchCredentials(guestContext, SPLENDOR_GAME_NAME, matchId, '1', guestCredentials);
    await guestPage.goto(`/play/${SPLENDOR_GAME_NAME}/match/${matchId}?playerID=1`, { waitUntil: 'domcontentloaded' });
    await hostPage.reload({ waitUntil: 'domcontentloaded' });
    await guestPage.reload({ waitUntil: 'domcontentloaded' });

    return { hostContext, guestContext, hostPage, guestPage, matchId };
}

async function setupSplendorOnlineMatchViaUI(
    browser: Browser,
    baseURL: string | undefined,
    startingPlayerId: '0' | '1',
) {
    const hostContext = await browser.newContext({ baseURL });
    await initContext(hostContext, { storageKey: '__splendor_storage_reset_host_ui', skipTutorial: false });
    const hostPage = await hostContext.newPage();
    await hostPage.goto('/', { waitUntil: 'domcontentloaded' }).catch(() => {});

    if (!(await ensureGameServerAvailable(hostPage))) return null;

    const matchId = await createSplendorRoomViaUI(hostPage, startingPlayerId);
    if (!matchId) return null;
    if (!(await waitForMatchAvailable(hostPage, SPLENDOR_GAME_NAME, matchId, 20000))) return null;

    const guestContext = await browser.newContext({ baseURL });
    await initContext(guestContext, { storageKey: '__splendor_storage_reset_guest_ui', skipTutorial: false });
    const guestPage = await guestContext.newPage();
    await guestPage.goto('/', { waitUntil: 'domcontentloaded' }).catch(() => {});

    const guestGuestId = `splendor_guest_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
    const guestName = `Guest-${Date.now()}`;
    const guestCredentials = await joinMatchViaAPI(guestPage, SPLENDOR_GAME_NAME, matchId, '1', guestName, guestGuestId);
    if (!guestCredentials) return null;

    await seedMatchCredentials(guestContext, SPLENDOR_GAME_NAME, matchId, '1', guestCredentials);
    await guestPage.goto(`/play/${SPLENDOR_GAME_NAME}/match/${matchId}?playerID=1`, { waitUntil: 'domcontentloaded' });
    await hostPage.reload({ waitUntil: 'domcontentloaded' });
    await guestPage.reload({ waitUntil: 'domcontentloaded' });

    return { hostContext, guestContext, hostPage, guestPage, matchId, guestName };
}

test.describe('Splendor E2E', () => {
    test('Splendor：可通过 setupScene 购买公开牌并推进回合', async ({ page, game }, testInfo) => {
        test.setTimeout(60000);

        await page.goto('/play/splendor');
        await page.waitForFunction(
            () => (window as any).__BG_TEST_HARNESS__?.state?.isRegistered?.() === true,
            { timeout: 20000, polling: 200 },
        );

        const initialState = await game.getState();

        await game.setupScene({
            gameId: 'splendor',
            player0: {
                tokens: {
                    blue: 1,
                    green: 1,
                    red: 1,
                    black: 1,
                },
            },
            player1: {},
            currentPlayer: '0',
            extra: {
                core: {
                    hostStarted: true,
                    market: {
                        ...initialState.core.market,
                        1: ['t1-white-1', 't1-blue-1', 't1-green-1', 't1-red-1'],
                    },
                    decks: {
                        ...initialState.core.decks,
                        1: [],
                    },
                    pendingResolution: undefined,
                    endgame: { triggered: false },
                    gameResult: undefined,
                },
            },
        });

        await expect(page.getByTestId('splendor-buy-t1-white-1')).toBeVisible({ timeout: 5000 });
        await game.screenshot('splendor-buy-open-before', testInfo);

        await page.getByTestId('splendor-buy-t1-white-1').click();

        await expect.poll(async () => {
            const state = await game.getState();
            return {
                currentPlayer: state.core.currentPlayer,
                purchased: state.core.players['0'].purchasedCardIds,
                market: state.core.market[1],
            };
        }, { timeout: 10000 }).toEqual({
            currentPlayer: '1',
            purchased: ['t1-white-1'],
            market: ['t1-blue-1', 't1-green-1', 't1-red-1'],
        });

        const purchaseLog = page.getByTestId('splendor-action-log-row').filter({ hasText: 'I-1' });
        await expect(purchaseLog).toContainText(/Guest 1|游客1/);
        await expect(purchaseLog).toContainText(/spends|支付/);

        await game.screenshot('splendor-buy-open-after', testInfo);
    });

    test('Splendor：可通过前端交互保留公开牌并自动补牌', async ({ page, game }, testInfo) => {
        test.setTimeout(60000);

        await page.goto('/play/splendor');
        await page.waitForFunction(
            () => (window as any).__BG_TEST_HARNESS__?.state?.isRegistered?.() === true,
            { timeout: 20000, polling: 200 },
        );

        const initialState = await game.getState();
        const refillCard = initialState.core.decks[1][0];

        await game.setupScene({
            gameId: 'splendor',
            player0: {},
            player1: {},
            currentPlayer: '0',
            extra: {
                core: {
                    hostStarted: true,
                    market: {
                        ...initialState.core.market,
                        1: ['t1-white-1', 't1-blue-1', 't1-green-1', 't1-red-1'],
                    },
                    decks: {
                        ...initialState.core.decks,
                        1: [refillCard],
                    },
                    pendingResolution: undefined,
                    endgame: { triggered: false },
                    gameResult: undefined,
                },
            },
        });

        await expect(page.getByTestId('splendor-reserve-t1-white-1')).toBeVisible({ timeout: 5000 });
        await game.screenshot('splendor-reserve-open-before', testInfo);

        await page.getByTestId('splendor-reserve-t1-white-1').click();

        await expect.poll(async () => {
            const state = await game.getState();
            return {
                currentPlayer: state.core.currentPlayer,
                reserved: state.core.players['0'].reservedCardIds,
                gold: state.core.players['0'].tokens.gold,
                market: state.core.market[1],
            };
        }, { timeout: 10000 }).toEqual({
            currentPlayer: '1',
            reserved: ['t1-white-1'],
            gold: 1,
            market: ['t1-blue-1', 't1-green-1', 't1-red-1', refillCard],
        });

        await game.screenshot('splendor-reserve-open-after', testInfo);
    });

    test('Splendor：可通过前端交互保留牌库顶牌并获得黄金', async ({ page, game }, testInfo) => {
        test.setTimeout(60000);

        await page.goto('/play/splendor');
        await page.waitForFunction(
            () => (window as any).__BG_TEST_HARNESS__?.state?.isRegistered?.() === true,
            { timeout: 20000, polling: 200 },
        );

        const initialState = await game.getState();
        const topCard = initialState.core.decks[1][0];

        await game.setupScene({
            gameId: 'splendor',
            player0: {},
            player1: {},
            currentPlayer: '0',
            extra: {
                core: {
                    hostStarted: true,
                    decks: {
                        ...initialState.core.decks,
                        1: [topCard],
                    },
                    pendingResolution: undefined,
                    endgame: { triggered: false },
                    gameResult: undefined,
                },
            },
        });

        const tierOneDeck = page.locator('[data-tutorial-id="sp-market-tier-1"]').first();
        await tierOneDeck.hover();
        await expect(page.getByTestId('splendor-reserve-deck-top-1')).toBeVisible({ timeout: 5000 });

        await game.screenshot('splendor-reserve-deck-top-before', testInfo);

        await page.getByTestId('splendor-reserve-deck-top-1').click();

        await expect.poll(async () => {
            const state = await game.getState();
            return {
                currentPlayer: state.core.currentPlayer,
                reserved: state.core.players['0'].reservedCardIds,
                gold: state.core.players['0'].tokens.gold,
                tier1DeckCount: state.core.decks[1].length,
            };
        }, { timeout: 10000 }).toEqual({
            currentPlayer: '1',
            reserved: [topCard],
            gold: 1,
            tier1DeckCount: 0,
        });

        await game.screenshot('splendor-reserve-deck-top-after', testInfo);
    });

    test('Splendor：可通过前端交互购买自己的保留牌', async ({ page, game }, testInfo) => {
        test.setTimeout(60000);

        await page.goto('/play/splendor');
        await page.waitForFunction(
            () => (window as any).__BG_TEST_HARNESS__?.state?.isRegistered?.() === true,
            { timeout: 20000, polling: 200 },
        );

        await game.setupScene({
            gameId: 'splendor',
            player0: {
                tokens: {
                    blue: 1,
                    green: 1,
                    red: 1,
                    black: 1,
                },
                reservedCardIds: ['t1-white-1'],
            },
            player1: {},
            currentPlayer: '0',
            extra: {
                core: {
                    hostStarted: true,
                    pendingResolution: undefined,
                    endgame: { triggered: false },
                    gameResult: undefined,
                },
            },
        });

        await page.locator('button').filter({ hasText: /My Reserved Cards|我的保留牌/i }).click();
        await expect(page.getByTestId('splendor-buy-t1-white-1')).toBeVisible({ timeout: 5000 });

        await game.screenshot('splendor-buy-reserved-before', testInfo);

        await page.getByTestId('splendor-buy-t1-white-1').click();

        await expect.poll(async () => {
            const state = await game.getState();
            return {
                currentPlayer: state.core.currentPlayer,
                reserved: state.core.players['0'].reservedCardIds,
                purchased: state.core.players['0'].purchasedCardIds,
            };
        }, { timeout: 10000 }).toEqual({
            currentPlayer: '1',
            reserved: [],
            purchased: ['t1-white-1'],
        });

        await game.screenshot('splendor-buy-reserved-after', testInfo);
    });

    test('Splendor：可通过前端交互拿两枚同色宝石', async ({ page, game }, testInfo) => {
        test.setTimeout(60000);

        await page.goto('/play/splendor');
        await page.waitForFunction(
            () => (window as any).__BG_TEST_HARNESS__?.state?.isRegistered?.() === true,
            { timeout: 20000, polling: 200 },
        );

        const initialState = await game.getState();

        await game.setupScene({
            gameId: 'splendor',
            player0: {},
            player1: {},
            currentPlayer: '0',
            extra: {
                core: {
                    hostStarted: true,
                    bank: {
                        ...initialState.core.bank,
                        white: 4,
                        blue: 0,
                        green: 0,
                        red: 0,
                        black: 0,
                    },
                    pendingResolution: undefined,
                    endgame: { triggered: false },
                    gameResult: undefined,
                },
            },
        });

        await page.getByTestId('splendor-bank-token-white').click();
        await expect(page.getByTestId('splendor-take-two-white')).toBeVisible({ timeout: 5000 });

        await game.screenshot('splendor-take-two-before', testInfo);

        await page.getByTestId('splendor-take-two-white').click();

        await expect.poll(async () => {
            const state = await game.getState();
            return {
                currentPlayer: state.core.currentPlayer,
                whiteTokens: state.core.players['0'].tokens.white,
                bankWhite: state.core.bank.white,
            };
        }, { timeout: 10000 }).toEqual({
            currentPlayer: '1',
            whiteTokens: 2,
            bankWhite: 2,
        });

        await expect(page.getByTestId('splendor-action-log-row').first()).toContainText(/same color|同色/i);

        await game.screenshot('splendor-take-two-after', testInfo);
    });

    test('Splendor：预置超限弃宝石后 AI 自主行动并交还真人', async ({ page, game }, testInfo) => {
        test.setTimeout(60000);

        await page.goto('/play/splendor?players=2&playerID=0&seat1=local-ai&seat1Delay=1000');
        await page.waitForFunction(
            () => (window as any).__BG_TEST_HARNESS__?.state?.isRegistered?.() === true,
            { timeout: 20000, polling: 200 },
        );

        const initialState = await game.getState();

        await game.setupScene({
            gameId: 'splendor',
            player0: {
                tokens: {
                    white: 2,
                    blue: 2,
                    green: 2,
                    red: 2,
                    black: 2,
                },
            },
            player1: {},
            currentPlayer: '0',
            extra: {
                core: {
                    hostStarted: true,
                    bank: {
                        ...initialState.core.bank,
                        white: 1,
                        blue: 0,
                        green: 0,
                        red: 0,
                        black: 0,
                    },
                    pendingResolution: undefined,
                    endgame: { triggered: false },
                    gameResult: undefined,
                },
            },
        });

        await page.getByTestId('splendor-bank-token-white').click();
        await expect(page.getByTestId('splendor-bank-confirm-different')).toBeEnabled({ timeout: 3000 });
        await page.getByTestId('splendor-bank-confirm-different').click();

        await expect.poll(async () => {
            const state = await game.getState();
            return state.core.pendingResolution?.type ?? null;
        }, { timeout: 10000 }).toBe('discardToLimit');

        await game.screenshot('splendor-discard-pending', testInfo);

        await page.getByTestId('splendor-bank-token-black').click();

        await expect.poll(async () => {
            const state = await game.getState();
            const player0 = state.core.players['0'];
            const tokenTotal = Object.values(player0.tokens).reduce((sum: number, count: any) => sum + Number(count ?? 0), 0);
            return {
                currentPlayer: state.core.currentPlayer,
                pending: state.core.pendingResolution ?? null,
                tokenTotal,
            };
        }, { timeout: 10000 }).toEqual({
            currentPlayer: '1',
            pending: null,
            tokenTotal: 10,
        });

        await game.screenshot('splendor-discard-resolved', testInfo);

        // 弃回上限只是交接前提：AI 自主完成行动后，还必须把页面操作权交回真人。
        await expect.poll(async () => {
            const state = await game.getState();
            const ai = state.core.players['1'];
            return {
                currentPlayer: state.core.currentPlayer,
                aiActed: Object.values(ai.tokens).some((count) => Number(count) > 0)
                    || ai.reservedCardIds.length > 0 || ai.purchasedCardIds.length > 0,
                pending: state.core.pendingResolution ?? null,
            };
        }, { timeout: 30000, message: '超限弃宝石后 AI 应完成行动并交还真人' }).toEqual({
            currentPlayer: '0', aiActed: true, pending: null,
        });
        await expect(page.getByTestId('splendor-board')).toBeVisible();
    });

    test('Splendor：映射工具应保留其他查询参数并在清空草稿后回到默认映射', async ({ page, game }, testInfo) => {
        test.setTimeout(60000);

        await page.goto('/dev/slicer?foo=bar');
        const mappingButton = page.getByRole('button', { name: /Splendor Mapping|Splendor 映射|璀璨宝石映射/ });
        await mappingButton.click();

        await expect.poll(() => page.url(), { timeout: 5000 }).toContain('/dev/slicer?foo=bar&mode=splendor-mapping');

        await expect(page.getByTestId('splendor-mapping-frame-grid')).toBeVisible({ timeout: 10000 });
        await expect(page.getByTestId('splendor-mapping-atlas-tier1')).toBeVisible();
        await expect(page.getByTestId('splendor-mapping-atlas-nobles')).toBeVisible();

        await page.getByTestId('splendor-mapping-atlas-nobles').click();
        await page.getByTestId('splendor-mapping-frame-0').click();
        await page.getByTestId('splendor-mapping-model-select').selectOption('noble-2');
        await expect(page.locator('textarea')).toContainText('export const NOBLE_CARD_ORDER');
        await expect(page.locator('textarea')).toContainText("'noble-2'");
        await expect(page.locator('textarea')).toContainText("'noble-1'");

        await expect.poll(async () => {
            const value = await page.locator('textarea').inputValue();
            return value.includes("export const NOBLE_CARD_ORDER = [\n    'noble-2',\n    'noble-1',");
        }, { timeout: 5000 }).toBe(true);

        await page.getByRole('button', { name: '清空本地草稿' }).click();

        await expect.poll(async () => {
            const value = await page.locator('textarea').inputValue();
            return value.includes("export const NOBLE_CARD_ORDER = [\n    'noble-1',\n    'noble-2',");
        }, { timeout: 5000 }).toBe(true);

        await expect.poll(async () => page.evaluate((key) => window.localStorage.getItem(key), 'splendor-sprite-mapping-draft-v1')).toBeNull();

        await page.getByRole('button', { name: '切回切片模式' }).click();
        await expect.poll(() => page.url(), { timeout: 5000 }).toContain('/dev/slicer?foo=bar');
        await expect.poll(() => page.url(), { timeout: 5000 }).not.toContain('mode=splendor-mapping');

        await mappingButton.click();
        await expect.poll(() => page.url(), { timeout: 5000 }).toContain('/dev/slicer?foo=bar&mode=splendor-mapping');

        await page.screenshot({
            path: getEvidenceScreenshotPath('splendor-mapping-tool-query-preserved.png'),
            fullPage: true,
        });
        await game.screenshot('splendor-mapping-tool', testInfo);
    });

    test('Splendor：从较多席位房间进入教程时能正常打开并推进', async ({ page, game }) => {
        const renderErrors: string[] = [];
        page.on('pageerror', error => renderErrors.push(error.message));
        await page.addInitScript(() => localStorage.setItem('debug_playerID', '2'));
        await page.goto('/play/splendor/tutorial');
        await expect(page.locator('[data-tutorial-step="intro"]')).toBeVisible({ timeout: 40000 });
        await expect(page.locator('[data-tutorial-id="sp-market"]')).toBeVisible();
        const state = await game.getState();
        expect(Object.keys(state.core.players)).toEqual(['0', '1']);
        await page.getByTestId('tutorial-next-button').click();
        await expect(page.locator('[data-tutorial-step="goal"]')).toBeVisible();
        expect(renderErrors.filter(message => message.includes('reservedCardIds'))).toEqual([]);
    });

    test('Splendor：教程应覆盖购买 贵族与终局说明步骤', async ({ page, game }, testInfo) => {
        test.setTimeout(120000);

        await page.goto('/play/splendor/tutorial');

        const waitStep = async (stepId: string, timeout = 30000) => {
            await expect(page.locator(`[data-tutorial-step="${stepId}"]`)).toBeVisible({ timeout });
        };

        const clickNext = async () => {
            await expect(page.getByTestId('tutorial-next-button')).toBeVisible({ timeout: 10000 });
            await page.getByTestId('tutorial-next-button').click();
        };

        await waitStep('intro', 40000);
        for (const stepId of ['intro', 'goal', 'nobles', 'actions', 'market', 'bank', 'bank-confirm']) {
            await waitStep(stepId, 10000);
            await clickNext();
        }

        await waitStep('take-gems-action', 10000);
        await page.getByTestId('splendor-bank-token-white').click();
        await page.getByTestId('splendor-bank-token-blue').click();
        await page.getByTestId('splendor-bank-token-green').click();
        await expect.poll(async () => {
            const state = await game.getState();
            return state.core.players['0'].tokens.white
                + state.core.players['0'].tokens.blue
                + state.core.players['0'].tokens.green;
        }, { timeout: 10000, message: '三个不同宝石的实际玩家操作应结算并触发教程事件' }).toBe(3);

        await waitStep('player-status', 10000);
        await clickNext();

        await waitStep('reserve-action', 10000);
        await clickNext();

        await waitStep('buy-action', 10000);
        await game.screenshot('splendor-tutorial-buy-step', testInfo);
        await clickNext();

        await waitStep('noble-timing', 10000);
        await clickNext();

        await waitStep('token-limit', 10000);
        await clickNext();

        await waitStep('endgame-detail', 10000);
        await game.screenshot('splendor-tutorial-endgame-step', testInfo);
        await clickNext();

        await waitStep('finish', 10000);
    });

    test('Splendor：联机房间在房主开始前不可操作，开始后才可操作', async ({ browser }, testInfo) => {
        test.setTimeout(120000);
        const baseURL = testInfo.project.use.baseURL as string | undefined;

        const setup = await setupSplendorOnlineMatch(browser, baseURL);
        if (!setup) {
            test.skip(true, 'Splendor 联机房间创建失败');
            return;
        }

        const { hostContext, guestContext, hostPage, guestPage } = setup;

        try {
            await expect(hostPage.getByTestId('splendor-start-game')).toBeVisible({ timeout: 15000 });
            await expect(guestPage.getByText(/Waiting for the host to start the game|等待房主开始游戏/, { exact: true })).toBeVisible({ timeout: 15000 });

            const hostWhiteToken = hostPage.getByTestId('splendor-bank-token-white');
            await expect(hostWhiteToken).toBeDisabled();
            await expect(hostPage.getByText(/All seats are ready\. The host can start the game now\.|所有座位都已就绪，请由房主点击开始游戏进入正式对局。/, { exact: true })).toBeVisible();

            await hostPage.screenshot({ path: testInfo.outputPath('splendor-online-before-start.png'), fullPage: true });

            await hostPage.getByTestId('splendor-start-game').click();

            await expect(hostPage.getByTestId('splendor-start-game')).toHaveCount(0, { timeout: 10000 });
            await expect(guestPage.getByText(/Waiting for the host to start the game|所有玩家都已到齐，等待房主点击开始游戏。/, { exact: true })).toHaveCount(0, { timeout: 10000 });
            await expect(hostWhiteToken).toBeEnabled({ timeout: 10000 });

            await hostPage.getByTestId('splendor-bank-token-white').click();
            await hostPage.getByTestId('splendor-bank-token-blue').click();
            await hostPage.getByTestId('splendor-bank-token-green').click();

            await expect(hostPage.getByText(/Waiting for opponent|等待对手操作/i)).toBeVisible({ timeout: 10000 });
            await expect(guestPage.getByText(/Your turn|轮到你行动/i)).toBeVisible({ timeout: 10000 });

            await hostPage.screenshot({ path: testInfo.outputPath('splendor-online-after-start.png'), fullPage: true });
        } finally {
            await guestContext.close();
            await hostContext.close();
        }
    });

    test('Splendor：建房时选择先手后，联机对局应由指定玩家先行动', async ({ browser }, testInfo) => {
        test.setTimeout(120000);
        const baseURL = testInfo.project.use.baseURL as string | undefined;

        const setup = await setupSplendorOnlineMatchViaUI(browser, baseURL, '1');
        if (!setup) {
            test.skip(true, 'Splendor 联机房间创建失败');
            return;
        }

        const { hostContext, guestContext, hostPage, guestPage, guestName } = setup;

        try {
            await expect(hostPage.getByTestId('splendor-starting-player')).toContainText(guestName, { timeout: 15000 });
            await expect(guestPage.getByTestId('splendor-starting-player')).toContainText(guestName, { timeout: 15000 });

            await hostPage.screenshot({
                path: getEvidenceScreenshotPath('splendor-starting-player-before-start.png'),
                fullPage: true,
            });

            await hostPage.getByTestId('splendor-start-game').click();

            await expect(guestPage.getByText(/Your turn|轮到你行动/i)).toBeVisible({ timeout: 10000 });
            await expect(hostPage.getByText(/Waiting for opponent|等待对手操作/i)).toBeVisible({ timeout: 10000 });
            await expect(guestPage.getByTestId('splendor-bank-token-white')).toBeEnabled({ timeout: 10000 });
            await expect(hostPage.getByTestId('splendor-bank-token-white')).toBeDisabled();

            await guestPage.screenshot({
                path: getEvidenceScreenshotPath('splendor-starting-player-after-start.png'),
                fullPage: true,
            });
        } finally {
            await guestContext.close();
            await hostContext.close();
        }
    });

    test('Splendor：多贵族选择应只获得一个贵族并清除待处理状态', async ({ page, game }, testInfo) => {
        test.setTimeout(60000);

        await page.goto('/play/splendor?players=2&playerID=0&seat1=human');
        await page.waitForFunction(
            () => (window as any).__BG_TEST_HARNESS__?.state?.isRegistered?.() === true,
            { timeout: 20000, polling: 200 },
        );

        await game.setupScene({
            gameId: 'splendor',
            player0: {},
            player1: {},
            currentPlayer: '0',
            extra: {
                core: {
                    hostStarted: true,
                    nobleIds: ['noble-1', 'noble-3'],
                    pendingResolution: {
                        type: 'chooseNoble',
                        nobleIds: ['noble-1', 'noble-3'],
                    },
                },
            },
        });

        await expect(page.getByTestId('splendor-choose-noble-noble-1')).toBeVisible({ timeout: 10000 });
        await expect(page.getByTestId('splendor-choose-noble-noble-3')).toBeVisible({ timeout: 10000 });

        await game.screenshot('splendor-choose-noble-pending', testInfo);

        await page.getByTestId('splendor-choose-noble-noble-1').click();

        await expect.poll(async () => {
            const state = await game.getState();
            return {
                pending: state.core.pendingResolution ?? null,
                nobleIds: state.core.players['0'].nobleIds,
                marketNobles: state.core.nobleIds,
                currentPlayer: state.core.currentPlayer,
            };
        }, { timeout: 10000 }).toEqual({
            pending: null,
            nobleIds: ['noble-1'],
            marketNobles: ['noble-3'],
            currentPlayer: '1',
        });

        await game.screenshot('splendor-choose-noble-resolved', testInfo);
    });

    test('Splendor：AI 行动触发多贵族后自主选择一位并交还真人', async ({ page, game }) => {
        test.setTimeout(60000);
        await page.goto('/play/splendor?players=2&playerID=0&seat1=local-ai&seat1Delay=1000');
        await page.waitForFunction(
            () => (window as unknown as { __BG_TEST_HARNESS__?: { state?: { isRegistered?: () => boolean } } })
                .__BG_TEST_HARNESS__?.state?.isRegistered?.() === true,
            { timeout: 20000, polling: 200 },
        );
        const purchased = [
            't1-white-1', 't1-white-2',
            't1-blue-1', 't1-blue-2', 't1-blue-3',
            't1-green-1', 't1-green-2', 't1-green-3',
            't1-black-1', 't1-black-2', 't1-black-3',
        ];
        const humanPurchased = ['t1-red-1', 't1-red-2', 't1-red-3', 't1-red-4'];
        const initial = (await game.getState()).core;
        const market: Record<number, string[]> = {};
        const decks: Record<number, string[]> = {};
        for (const tier of [1, 2, 3]) {
            const available = [...initial.market[tier], ...initial.decks[tier]]
                .filter((id: string) => !purchased.includes(id) && !humanPurchased.includes(id));
            market[tier] = available.slice(0, 4);
            decks[tier] = available.slice(4);
        }
        const desiredTier3 = ['t3-white-4', 't3-black-2', 't3-green-2', 't3-red-2'];
        const tier3Pool = [...market[3], ...decks[3]];
        market[3] = desiredTier3;
        decks[3] = tier3Pool.filter(id => !desiredTier3.includes(id));
        await game.setupScene({
            gameId: 'splendor', player0: { purchasedCardIds: humanPurchased, tokens: { blue: 2, green: 2, red: 2 } },
            player1: { purchasedCardIds: purchased, tokens: { white: 1, black: 4 } }, currentPlayer: '1',
            extra: { core: { hostStarted: true, round: 12, market, decks, bank: { ...initial.bank,
                white: initial.bank.white - 1, black: initial.bank.black - 4,
                blue: initial.bank.blue - 2, green: initial.bank.green - 2, red: initial.bank.red - 2 },
                nobleIds: ['noble-2', 'noble-3', 'noble-4'],
                pendingResolution: undefined } },
        });
        await expect.poll(async () => {
            const core = (await game.getState()).core;
            const gained = core.players['1'].nobleIds as string[];
            return {
                currentPlayer: core.currentPlayer,
                pending: core.pendingResolution ?? null,
                gainedCount: gained.length,
                gainedIsCandidate: gained.length === 1 && ['noble-3', 'noble-4'].includes(gained[0]),
                remainingCount: core.nobleIds.length,
                ineligibleRemains: core.nobleIds.includes('noble-2'),
                distinct: gained.length === 1 && !core.nobleIds.includes(gained[0]),
                boughtWhite: core.players['1'].purchasedCardIds.some((id: string) => !purchased.includes(id) && /^t[123]-white-/.test(id)),
            };
        }, { timeout: 30000 }).toEqual({ currentPlayer: '0', pending: null, gainedCount: 1,
            gainedIsCandidate: true, remainingCount: 2, ineligibleRemains: true, distinct: true, boughtWhite: true });
        await expect(page.getByTestId('splendor-board')).toBeVisible();
        await expect(page.getByTestId('splendor-action-log-row').filter({ hasText: /选择贵族|chose a noble/i })).toBeVisible();
        await expect(page.getByTestId('splendor-bank-token-white')).toBeEnabled();
        await page.getByTestId('splendor-bank-token-white').click();
        await page.getByTestId('splendor-bank-token-blue').click();
        await page.getByTestId('splendor-bank-token-green').click();
        await expect.poll(async () => {
            const tokens = (await game.getState()).core.players['0'].tokens;
            return { white: tokens.white, blue: tokens.blue, green: tokens.green };
        }).toEqual({ white: 1, blue: 3, green: 3 });
    });

    test('Splendor：联机贵族选择限制席位并在刷新后继续', async ({ browser }, testInfo) => {
        test.setTimeout(120000);
        const setup = await setupSplendorOnlineMatch(browser, testInfo.project.use.baseURL as string | undefined);
        expect(setup, '联机房间必须成功创建').not.toBeNull();
        if (!setup) return;
        const { hostContext, guestContext, hostPage, guestPage, matchId } = setup;
        try {
            const state = await getMatchState(matchId, hostPage);
            const core = state.core as SplendorCore;
            const purchased = [
                't1-white-1', 't1-white-2', 't3-white-4',
                't1-blue-1', 't1-blue-2', 't1-blue-3',
                't1-green-1', 't1-green-2', 't1-green-3',
                't1-black-1', 't1-black-2', 't1-black-3',
            ];
            for (const tier of [1, 2, 3] as const) {
                const pool = [...core.market[tier], ...core.decks[tier]].filter(id => !purchased.includes(id));
                core.market[tier] = pool.slice(0, 4);
                core.decks[tier] = pool.slice(4);
            }
            core.hostStarted = true;
            core.currentPlayer = '0';
            core.round = 12;
            core.players['0'].purchasedCardIds = purchased;
            core.players['0'].points = 5;
            core.nobleIds = ['noble-2', 'noble-3', 'noble-4'];
            core.pendingResolution = { type: 'chooseNoble', nobleIds: ['noble-3', 'noble-4'] };
            await injectMatchState(matchId, { ...state, core,
                sys: { ...state.sys, turnOrder: ['0', '1'], currentPlayerIndex: 0 } }, hostPage);
            const firstChoice = hostPage.getByTestId('splendor-choose-noble-noble-3');
            await expect(firstChoice).toBeVisible({ timeout: 30000 });
            await expect(hostPage.getByTestId('splendor-choose-noble-noble-4')).toBeVisible();
            await expect(guestPage.getByTestId('splendor-choose-noble-noble-3')).toHaveCount(0);
            await expect(guestPage.getByTestId('splendor-choose-noble-noble-4')).toHaveCount(0);
            const guestCredentials = await guestPage.evaluate((id) => {
                const stored = localStorage.getItem(`match_creds_${id}`);
                if (!stored) throw new Error('客人席位凭据未保存');
                return (JSON.parse(stored) as { credentials: string }).credentials;
            }, matchId);
            const rejected = await new Promise<{ accepted: boolean; error?: string }>((resolve, reject) => {
                const socket = io(`${getGameServerBaseURL()}/game`, {
                    parser: msgpackParser, transports: ['websocket'], forceNew: true, reconnection: false,
                });
                let error: string | undefined;
                const timeout = setTimeout(() => { socket.disconnect(); reject(new Error('非法选择的服务端应答超时')); }, 10000);
                socket.on('connect_error', failure => { clearTimeout(timeout); socket.disconnect(); reject(failure); });
                socket.on('error', (id: string, reason: string) => { if (id === matchId) error = reason; });
                socket.on('connect', () => socket.emit('sync', matchId, '1', guestCredentials));
                socket.on('state:sync', (id: string) => {
                    if (id !== matchId) return;
                    socket.emit('command', matchId, 'CHOOSE_NOBLE', { nobleId: 'noble-4' }, guestCredentials, {},
                        (result: { accepted: boolean }) => {
                            clearTimeout(timeout);
                            socket.disconnect();
                            resolve({ accepted: result.accepted, error });
                        });
                });
            });
            expect(rejected).toEqual({ accepted: false, error: 'notYourTurn' });
            await expect.poll(async () => {
                const current = (await getMatchState(matchId, hostPage)).core as SplendorCore;
                return { player: current.currentPlayer, pending: current.pendingResolution,
                    hostNobles: current.players['0'].nobleIds, guestNobles: current.players['1'].nobleIds };
            }).toEqual({ player: '0', pending: { type: 'chooseNoble', nobleIds: ['noble-3', 'noble-4'] },
                hostNobles: [], guestNobles: [] });
            await hostPage.reload({ waitUntil: 'domcontentloaded' });
            await expect(firstChoice).toBeVisible({ timeout: 30000 });
            await expect(hostPage.getByTestId('splendor-choose-noble-noble-4')).toBeVisible();
            await expect.poll(async () => {
                const current = (await getMatchState(matchId, hostPage)).core as SplendorCore;
                return { currentPlayer: current.currentPlayer, pending: current.pendingResolution,
                    owner: current.players['0'].nobleIds };
            }).toEqual({ currentPlayer: '0', pending: { type: 'chooseNoble', nobleIds: ['noble-3', 'noble-4'] }, owner: [] });
            await firstChoice.click();
            await expect.poll(async () => {
                const current = (await getMatchState(matchId, hostPage)).core as SplendorCore;
                return { pending: current.pendingResolution ?? null, owner: current.players['0'].nobleIds, points: current.players['0'].points,
                    market: current.nobleIds, currentPlayer: current.currentPlayer };
            }, { timeout: 15000 }).toEqual({ pending: null, owner: ['noble-3'], points: 8,
                market: ['noble-2', 'noble-4'], currentPlayer: '1' });
            await expect(guestPage.getByTestId('splendor-bank-token-white')).toBeEnabled({ timeout: 15000 });
            await expect(hostPage.getByTestId('splendor-bank-token-white')).toBeDisabled();
        } finally {
            await guestContext.close();
            await hostContext.close();
        }
    });

    test('Splendor：手机竖屏联机待开局浮层不应横向溢出', async ({ browser }, testInfo) => {
        test.setTimeout(120000);
        await clearEvidenceScreenshotsForTest(testInfo);
        const baseURL = testInfo.project.use.baseURL as string | undefined;

        const setup = await setupSplendorOnlineMatch(browser, baseURL);
        if (!setup) {
            test.skip(true, 'Splendor 联机房间创建失败');
            return;
        }

        const { hostContext, guestContext, hostPage } = setup;

        try {
            await hostPage.setViewportSize({ width: 390, height: 844 });
            await expect(hostPage.getByTestId('splendor-pregame-panel')).toBeVisible({ timeout: 15000 });
            await expect(hostPage.getByTestId('splendor-starting-player')).toBeVisible({ timeout: 15000 });
            await expect(hostPage.getByTestId('splendor-start-game')).toBeVisible({ timeout: 15000 });

            const metrics = await readSplendorViewportMetrics(hostPage);
            expect(metrics.pageOverflowX).toBeLessThanOrEqual(1);
            expect(metrics.pregameRect).not.toBeNull();
            expect(metrics.pregameRect!.left).toBeGreaterThanOrEqual(-1);
            expect(metrics.pregameRect!.right).toBeLessThanOrEqual(metrics.viewportWidth + 1);
            expect(metrics.pregameRect!.bottom).toBeLessThanOrEqual(metrics.viewportHeight + 1);
            expect(metrics.startButtonRect).not.toBeNull();
            if (metrics.startButtonRect && metrics.fabMenuRect) {
                const overlapsFab = !(
                    metrics.startButtonRect.right <= metrics.fabMenuRect.left
                    || metrics.fabMenuRect.right <= metrics.startButtonRect.left
                    || metrics.startButtonRect.bottom <= metrics.fabMenuRect.top
                    || metrics.fabMenuRect.bottom <= metrics.startButtonRect.top
                );
                expect(overlapsFab).toBeFalsy();
            }

            await hostPage.screenshot({
                path: getSharedEvidenceScreenshotPath(testInfo, 'splendor-mobile-pregame-panel'),
                fullPage: false,
            });
        } finally {
            await guestContext.close();
            await hostContext.close();
        }
    });

    test('Splendor：手机横屏主态不应触发横向溢出，核心区应保持可见', async ({ page, game }, testInfo) => {
        test.setTimeout(60000);
        await clearEvidenceScreenshotsForTest(testInfo);

        await game.openTestGame('splendor');
        const initialState = await game.getState();

        await game.setupScene({
            gameId: 'splendor',
            player0: {
                reservedCardIds: ['t1-white-1'],
                purchasedCardIds: ['t1-blue-1', 't1-green-1'],
                tokens: {
                    white: 2,
                    blue: 2,
                    green: 1,
                    red: 1,
                    black: 1,
                    gold: 1,
                },
            },
            player1: {
                purchasedCardIds: ['t1-red-1'],
            },
            currentPlayer: '0',
            extra: {
                core: {
                    hostStarted: true,
                    market: {
                        ...initialState.core.market,
                        1: ['t1-white-1', 't1-blue-1', 't1-green-1', 't1-red-1'],
                    },
                    pendingResolution: undefined,
                    endgame: { triggered: false },
                    gameResult: undefined,
                },
            },
        });

        await page.setViewportSize({ width: 844, height: 390 });
        await expect(page.locator('[data-tutorial-id="sp-market"]')).toBeVisible({ timeout: 10000 });
        await expect(page.locator('[data-tutorial-id="sp-bank"]')).toBeVisible({ timeout: 10000 });
        await expect(page.locator('[data-tutorial-id="sp-player-status"]')).toBeVisible({ timeout: 10000 });
        await expect(page.getByTestId('splendor-bank-token-white')).toBeVisible({ timeout: 10000 });

        const metrics = await readSplendorViewportMetrics(page);
        expect(metrics.pageOverflowX).toBeLessThanOrEqual(1);
        expect(metrics.marketRect).not.toBeNull();
        expect(metrics.bankRect).not.toBeNull();
        expect(metrics.playerStatusRect).not.toBeNull();
        expect(metrics.marketRect!.left).toBeGreaterThanOrEqual(-1);
        expect(metrics.marketRect!.right).toBeLessThanOrEqual(metrics.viewportWidth + 1);
        expect(metrics.marketRect!.top).toBeLessThan(metrics.viewportHeight - 24);
        expect(metrics.bankRect!.left).toBeGreaterThanOrEqual(-1);
        expect(metrics.bankRect!.right).toBeLessThanOrEqual(metrics.viewportWidth + 1);
        expect(metrics.bankRect!.top).toBeLessThan(metrics.viewportHeight - 24);
        expect(metrics.playerStatusRect!.left).toBeGreaterThanOrEqual(-1);
        expect(metrics.playerStatusRect!.right).toBeLessThanOrEqual(metrics.viewportWidth + 1);
        expect(metrics.playerStatusRect!.top).toBeLessThan(metrics.viewportHeight - 24);
        if (metrics.shellRect) {
            expect(metrics.shellRect.left).toBeGreaterThanOrEqual(-1);
            expect(metrics.shellRect.right).toBeLessThanOrEqual(metrics.viewportWidth + 1);
        }
        const spriteDiagnostics = await readSplendorSpriteDiagnostics(page);
        expect(spriteDiagnostics.marketCard).not.toBeNull();
        expect(spriteDiagnostics.marketCard!.loadResult.ok).toBe(true);
        expect(spriteDiagnostics.marketCard!.loadResult.naturalWidth).toBeGreaterThan(0);
        expect(spriteDiagnostics.nobleCard).not.toBeNull();
        expect(spriteDiagnostics.nobleCard!.loadResult.ok).toBe(true);
        expect(spriteDiagnostics.nobleCard!.loadResult.naturalWidth).toBeGreaterThan(0);

        await page.screenshot({
            path: getSharedEvidenceScreenshotPath(testInfo, 'splendor-mobile-landscape-main-layout'),
            fullPage: false,
        });
    });

    test('Splendor：手机横屏下应可保留公开牌且操作后仍不触发横向溢出', async ({ page, game }, testInfo) => {
        test.setTimeout(60000);
        await clearEvidenceScreenshotsForTest(testInfo);

        await game.openTestGame('splendor');
        const initialState = await game.getState();
        const refillCard = initialState.core.decks[1][0];

        await game.setupScene({
            gameId: 'splendor',
            player0: {},
            player1: {},
            currentPlayer: '0',
            extra: {
                core: {
                    hostStarted: true,
                    market: {
                        ...initialState.core.market,
                        1: ['t1-white-1', 't1-blue-1', 't1-green-1', 't1-red-1'],
                    },
                    decks: {
                        ...initialState.core.decks,
                        1: [refillCard],
                    },
                    pendingResolution: undefined,
                    endgame: { triggered: false },
                    gameResult: undefined,
                },
            },
        });

        await page.setViewportSize({ width: 844, height: 390 });
        await expect(page.getByTestId('splendor-reserve-t1-white-1')).toBeVisible({ timeout: 10000 });
        await expect(page.getByTestId('splendor-bank-token-gold')).toBeVisible({ timeout: 10000 });
        await waitForSplendorSpriteReady(page);

        await page.screenshot({
            path: getSharedEvidenceScreenshotPath(testInfo, 'splendor-mobile-landscape-reserve-before'),
            fullPage: false,
        });

        await page.getByTestId('splendor-reserve-t1-white-1').click();

        await expect.poll(async () => {
            const state = await game.getState();
            return {
                currentPlayer: state.core.currentPlayer,
                reserved: state.core.players['0'].reservedCardIds,
                market: state.core.market[1],
                gold: state.core.players['0'].tokens.gold,
            };
        }, { timeout: 10000 }).toEqual({
            currentPlayer: '1',
            reserved: ['t1-white-1'],
            market: ['t1-blue-1', 't1-green-1', 't1-red-1', refillCard],
            gold: 1,
        });
        await waitForSplendorSpriteReady(page);

        const metrics = await readSplendorViewportMetrics(page);
        expect(metrics.pageOverflowX).toBeLessThanOrEqual(1);
        expect(metrics.marketRect).not.toBeNull();
        expect(metrics.bankRect).not.toBeNull();
        expect(metrics.playerStatusRect).not.toBeNull();
        expect(metrics.marketRect!.right).toBeLessThanOrEqual(metrics.viewportWidth + 1);
        expect(metrics.bankRect!.right).toBeLessThanOrEqual(metrics.viewportWidth + 1);
        expect(metrics.playerStatusRect!.right).toBeLessThanOrEqual(metrics.viewportWidth + 1);

        await page.screenshot({
            path: getSharedEvidenceScreenshotPath(testInfo, 'splendor-mobile-landscape-reserve-after'),
            fullPage: false,
        });
    });
});
