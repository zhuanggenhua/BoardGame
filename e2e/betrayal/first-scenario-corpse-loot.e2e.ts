import { GameTestContext } from '../framework/GameTestContext';
import { expect, test } from '@playwright/test';
import {
    assertNoFatalFrontendErrors,
    attachPageDiagnostics,
} from '../helpers/common';
import {
    createCorpseLootReadyRuntimeCore, createExchangeReadyRuntimeCore, getBetrayalSceneFigurePoint, clickBetrayalSceneFigure,
    initBetrayalContext,
    injectCore,
    saveScreenshot,
    waitForBetrayalPageReady,
    warmBetrayalFrontend,
} from './betrayalTestHelpers';

const EVIDENCE_DIR = 'evidence/betrayal-first-scenario-corpse-loot';
const READY_SCREENSHOT = `${EVIDENCE_DIR}/01-山屋惊魂-第一剧本-搜尸前.jpg`;
const SELECTED_SCREENSHOT = `${EVIDENCE_DIR}/02-山屋惊魂-第一剧本-选择尸体和预兆.jpg`;
const LOOTED_SCREENSHOT = `${EVIDENCE_DIR}/03-山屋惊魂-第一剧本-搜尸后并限制二次搜刮.jpg`;

type BetrayalHarnessWindow = Window & {
    __BG_TEST_HARNESS__?: {
        state?: {
            get?: () => {
                core?: {
                    currentPlayer?: string;
                    currentExplorer?: { playerId?: string };
                };
            };
        };
    };
};

test.describe('山屋惊魂第一剧本搜尸边界', () => {
    test('同房间尸体可通过正式搜尸动作拿走 1 张牌', async ({ page, context }) => {
        test.setTimeout(120000);
        await initBetrayalContext(context);
        const diagnostics = attachPageDiagnostics(page, 'betrayal-first-scenario-corpse-loot');

        await page.setViewportSize({ width: 1600, height: 900 });
        await warmBetrayalFrontend(context);
        await page.goto('/play/betrayal?players=3&playerID=1&seat0=human&seat1=human&seat2=human', { waitUntil: 'domcontentloaded' });
        await waitForBetrayalPageReady(page);

        await injectCore(page, createCorpseLootReadyRuntimeCore());
        await page.waitForFunction(() => {
            const core = (window as BetrayalHarnessWindow).__BG_TEST_HARNESS__?.state?.get?.().core;
            return core?.currentPlayer === '1' && core?.currentExplorer?.playerId === '1';
        });
        await expect(page.getByTestId('betrayal-board')).toBeVisible({ timeout: 30000 });
        await expect(page.getByTestId('betrayal-runtime-header-grid')).toContainText(/作祟中|Haunt/i);
        await expect(page.getByTestId('betrayal-status-chip')).toContainText('安妮塔·赫南德兹');
        await expect(page.getByTestId('betrayal-action-trade')).toContainText('查看遗物');
        await expect(page.getByTestId('betrayal-trade-status')).toContainText(/可拾取遗物/i);
        await saveScreenshot(page, READY_SCREENSHOT);

        await page.getByTestId('betrayal-action-trade').click();
        await expect(page.getByTestId('betrayal-room-latest-feedback')).not.toContainText(/拿走了/);
        await expect(page.getByTestId('betrayal-room-occupant-target-outline-hallway-0')).toHaveAttribute('data-highlight-shape', 'pentagon');
        await expect(page.getByTestId('betrayal-trade-flow-banner')).toHaveCount(0);
        await expect(page.getByTestId('betrayal-corpse-loot-card-selector')).toBeVisible();
        await page.getByTestId('betrayal-corpse-loot-card-corpse-omen-1').click();
        await expect(page.getByTestId('betrayal-corpse-loot-card-corpse-omen-1')).toHaveAttribute('aria-pressed', 'true');
        await saveScreenshot(page, SELECTED_SCREENSHOT);

        await page.getByTestId('betrayal-action-trade').click();
        await expect(page.getByTestId('betrayal-room-latest-feedback')).toContainText(/尸体|拿走|黑暗预兆/i);
        await expect(page.getByTestId('betrayal-inventory-corpse-omen-1')).toBeVisible();
        await expect(page.getByTestId('betrayal-corpse-loot-card-selector')).toHaveCount(0);
        await expect(page.getByTestId('betrayal-action-trade')).toHaveCount(0);
        await expect(page.getByRole('button', { name: '拿取遗物' })).toHaveCount(0);
        await saveScreenshot(page, LOOTED_SCREENSHOT);

        assertNoFatalFrontendErrors([{ label: 'betrayal-first-scenario-corpse-loot', diagnostics }]);
    });
});

test('同房间交易可从房间拖动、右键旋转并点击棋子或队友栏', async ({ page, context }) => {
    test.setTimeout(150000);
    await initBetrayalContext(context);
    await page.setViewportSize({ width: 1600, height: 900 });
    await warmBetrayalFrontend(context);
    await new GameTestContext(page).openTestGame('betrayal', { players: 3, seat0: 'human', seat1: 'human', seat2: 'human' }, 90000);
    await waitForBetrayalPageReady(page);
    const core = createExchangeReadyRuntimeCore();
    core.recommendedAction = 'move';
    await injectCore(page, core);
    const grid = page.getByTestId('betrayal-room-grid');
    const room = grid.locator('[data-scene-room-id][data-scene-highlight="candidate"][data-three-hit-point]').first();
    const action = page.getByTestId('betrayal-action-trade');
    await expect(action).toBeVisible();
    const rope = page.getByTestId('betrayal-inventory-rope');
    await rope.hover();
    const loupe = page.locator('.manor-loupe');
    await expect(loupe).toBeVisible();
    const card = (await rope.boundingBox())!;
    const enlarged = (await loupe.boundingBox())!;
    expect(enlarged.x).toBeGreaterThanOrEqual(card.x + card.width);
    expect(enlarged.y).toBeGreaterThanOrEqual(0);
    expect(enlarged.y + enlarged.height).toBeLessThanOrEqual(900);
    await saveScreenshot(page, EVIDENCE_DIR + '/04-持有牌右侧预览.jpg', {prepare: false});
    await page.getByTestId('betrayal-bottom-teammate-2').click();
    const back = page.getByTestId('betrayal-observed-reset-self');
    await expect(back).toBeVisible();
    await back.click();
    await expect(back).toHaveCount(0);
    await expect(grid).toHaveAttribute('data-room-focus-pan-target', 'betrayal-explorer-figure-token-0');
    for (const button of ['left', 'right'] as const) {
        const pt = await getBetrayalSceneFigurePoint(room);
        const attribute = button === 'left' ? 'data-pan-x' : 'data-camera-bearing';
        const before = Number(await grid.getAttribute(attribute));
        await page.mouse.move(pt.x, pt.y);
        await page.mouse.down({button});
        await page.mouse.move(pt.x + 52, pt.y, {steps: 8});
        await page.mouse.up({button});
        await expect.poll(async () => Number(await grid.getAttribute(attribute))).toBeGreaterThan(before);
    }
    await action.click();
    await clickBetrayalSceneFigure(page.getByTestId('betrayal-room-occupant-hallway-1'));
    const selector = page.getByTestId('betrayal-trade-return-selector');
    await expect(selector).toBeVisible();
    const teammate = page.getByTestId('betrayal-bottom-teammate-1');
    await teammate.click();
    await expect(selector).toHaveCount(0);
    await action.click();
    await teammate.click();
    await expect(selector).toBeVisible();
    await saveScreenshot(page, EVIDENCE_DIR + '/05-同房交易.jpg');
});
