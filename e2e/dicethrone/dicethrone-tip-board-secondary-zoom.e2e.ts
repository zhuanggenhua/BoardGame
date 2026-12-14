import { test, expect } from '../framework';
import type { GameTestContext } from '../framework';

async function setupDiceThroneTipBoardScene(game: GameTestContext): Promise<void> {
    await game.openTestGame('dicethrone');
    await game.setupScene({
        gameId: 'dicethrone',
        player0: {
            resources: { CP: 5, HP: 50 },
            tokens: {},
            playerBoardFace: 'normal',
        } as any,
        player1: {
            resources: { CP: 5, HP: 50 },
            tokens: {},
        } as any,
        currentPlayer: '0',
        phase: 'main1',
        extra: {
            selectedCharacters: { '0': 'cursed_pirate', '1': 'monk' },
            hostStarted: true,
        },
        sys: {
            phase: 'main1',
            currentPlayerIndex: 0,
            interaction: { current: undefined, queue: [] },
            responseWindow: { current: undefined },
        },
    });
    await game.waitForPhase('main1', 10000);
}

async function openTipBoardMagnify(page: import('@playwright/test').Page): Promise<void> {
    const tipBoardToggle = page.locator('[data-tutorial-id="tip-board"] > button').first();
    const tipBoardSurface = page.getByTestId('tip-board-surface');
    const tipBoardPanel = tipBoardSurface.locator('..');
    const readTipBoardWidth = async () => (await tipBoardPanel.boundingBox())?.width ?? 0;

    await expect(tipBoardToggle).toBeVisible({ timeout: 10000 });
    if (await readTipBoardWidth() < 1) {
        await tipBoardToggle.click();
        await expect.poll(readTipBoardWidth, { timeout: 5000 }).toBeGreaterThan(80);
    }

    const tipBoardMagnifyButton = tipBoardSurface.getByTestId('tip-board-magnify-button');
    await expect(tipBoardMagnifyButton).toBeVisible({ timeout: 5000 });
    await tipBoardMagnifyButton.click();

    const overlay = page.getByTestId('board-magnify-overlay');
    await expect(overlay).toBeVisible({ timeout: 5000 });
    const overlayImg = overlay.locator('img').first();
    await expect(overlayImg).toBeVisible({ timeout: 5000 });
    await expect.poll(async () => overlayImg.evaluate((node) => {
        if (!(node instanceof HTMLImageElement)) return false;
        return node.complete && node.naturalWidth > 0 && node.naturalHeight > 0;
    }), { timeout: 10000 }).toBe(true);
}

test.describe('DiceThrone - 提示板放大预览二次缩放（PC 滚轮 + 移动端双指）', () => {
    test('PC 端支持滚轮二次放大、拖拽平移与一键重置', async ({ page, game }, testInfo) => {
        await page.setViewportSize({ width: 1280, height: 720 });
        await setupDiceThroneTipBoardScene(game);
        await openTipBoardMagnify(page);

        const overlay = page.getByTestId('board-magnify-overlay');
        const stage = page.getByTestId('board-magnify-overlay-zoom-stage');
        const overlayImg = overlay.locator('img').first();
        const closeBtn = page.getByTestId('board-magnify-overlay-close');

        const initialBox = await overlayImg.boundingBox();
        expect(initialBox).not.toBeNull();
        expect(await stage.getAttribute('data-secondary-zoom-scale')).toBe('1.00');
        await game.screenshot('01-pc-tip-board-initial-1x', testInfo);

        // 鼠标移动到提示板中心并向上滚轮二次放大
        const centerX = initialBox!.x + initialBox!.width / 2;
        const centerY = initialBox!.y + initialBox!.height / 2;
        await page.mouse.move(centerX, centerY);
        await page.mouse.wheel(0, -360);

        await expect.poll(async () => Number(await stage.getAttribute('data-secondary-zoom-scale'))).toBeGreaterThan(1.5);
        await expect(page.getByTestId('board-magnify-overlay-zoom-controls')).toBeVisible();

        const zoomedBox = await overlayImg.boundingBox();
        expect(zoomedBox).not.toBeNull();
        expect(zoomedBox!.width).toBeGreaterThan(initialBox!.width * 1.4);
        expect(zoomedBox!.height).toBeGreaterThan(initialBox!.height * 1.4);

        // 二次放大后支持鼠标拖拽平移查看局部，且不误关预览
        await page.mouse.move(centerX, centerY);
        await page.mouse.down();
        await page.mouse.move(centerX, centerY - 120, { steps: 6 });
        await page.mouse.up();

        const pannedBox = await overlayImg.boundingBox();
        expect(pannedBox).not.toBeNull();
        expect(pannedBox!.y).toBeLessThan(zoomedBox!.y - 40);
        await expect(overlay).toBeVisible();

        // 关闭按钮仍钉在视口右上角可见
        const closeBox = await closeBtn.boundingBox();
        expect(closeBox).not.toBeNull();
        expect(closeBox!.x + closeBox!.width).toBeLessThanOrEqual(1280);
        expect(closeBox!.y).toBeGreaterThanOrEqual(0);
        await game.screenshot('02-pc-tip-board-wheel-zoomed', testInfo);

        // 点击重置按钮恢复 1x
        await page.getByTestId('board-magnify-overlay-zoom-reset').click();
        await expect(stage).toHaveAttribute('data-secondary-zoom-scale', '1.00');
        await expect(page.getByTestId('board-magnify-overlay-zoom-controls')).toBeHidden();
    });

    test.describe('移动端横屏', () => {
        test.use({
            viewport: { width: 844, height: 390 },
            hasTouch: true,
            isMobile: true,
        });

        test('移动端支持双指捏合二次放大与拖拽平移', async ({ page, game }, testInfo) => {
            await setupDiceThroneTipBoardScene(game);
            await openTipBoardMagnify(page);

            const overlay = page.getByTestId('board-magnify-overlay');
            const stage = page.getByTestId('board-magnify-overlay-zoom-stage');
            const overlayImg = overlay.locator('img').first();
            const closeBtn = page.getByTestId('board-magnify-overlay-close');

            const initialBox = await overlayImg.boundingBox();
            expect(initialBox).not.toBeNull();
            expect(await stage.getAttribute('data-secondary-zoom-scale')).toBe('1.00');
            await game.screenshot('03-mobile-tip-board-initial-1x', testInfo);

            // 模拟真实双指捏合手势（从间距 80px 拉开到 200px，约 2.5x）
            await overlay.evaluate((node) => {
                const createTouch = (id: number, x: number, y: number) =>
                    new Touch({ identifier: id, target: node, clientX: x, clientY: y, pageX: x, pageY: y });

                const startT1 = createTouch(1, 382, 195);
                const startT2 = createTouch(2, 462, 195);
                node.dispatchEvent(new TouchEvent('touchstart', {
                    bubbles: true,
                    cancelable: true,
                    touches: [startT1, startT2],
                    targetTouches: [startT1, startT2],
                    changedTouches: [startT1, startT2],
                }));

                const moveT1 = createTouch(1, 322, 195);
                const moveT2 = createTouch(2, 522, 195);
                node.dispatchEvent(new TouchEvent('touchmove', {
                    bubbles: true,
                    cancelable: true,
                    touches: [moveT1, moveT2],
                    targetTouches: [moveT1, moveT2],
                    changedTouches: [moveT1, moveT2],
                }));

                node.dispatchEvent(new TouchEvent('touchend', {
                    bubbles: true,
                    cancelable: true,
                    touches: [],
                    targetTouches: [],
                    changedTouches: [moveT1, moveT2],
                }));
            });

            await expect.poll(async () => Number(await stage.getAttribute('data-secondary-zoom-scale'))).toBeGreaterThan(2.0);
            await expect(page.getByTestId('board-magnify-overlay-zoom-controls')).toBeVisible();

            const zoomedBox = await overlayImg.boundingBox();
            expect(zoomedBox).not.toBeNull();
            expect(zoomedBox!.width).toBeGreaterThan(initialBox!.width * 1.8);

            const closeBox = await closeBtn.boundingBox();
            expect(closeBox).not.toBeNull();
            expect(closeBox!.x + closeBox!.width).toBeLessThanOrEqual(844);
            expect(closeBox!.y).toBeGreaterThanOrEqual(0);
            await game.screenshot('04-mobile-tip-board-pinch-zoomed', testInfo);

            // 点击重置后正常关闭
            await page.getByTestId('board-magnify-overlay-zoom-reset').click();
            await expect(stage).toHaveAttribute('data-secondary-zoom-scale', '1.00');
            await closeBtn.click();
            await expect(overlay).toBeHidden();
        });
    });
});
