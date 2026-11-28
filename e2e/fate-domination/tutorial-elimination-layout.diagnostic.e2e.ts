import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { initContext } from '../helpers/common';
import { captureEvidenceSourceIdentity, releaseSourceSession, startSourceSession } from '../framework/sourceIdentity';

test('教程淘汰规则提示不遮挡战果轨道及玩家标记（代表态）', async ({ page, context, baseURL }) => {
    test.setTimeout(120_000);
    await initContext(context, { skipImageGate: false, skipTutorial: false });
    await startSourceSession(context, baseURL!);
    try {
        const fixture = JSON.parse(execFileSync(process.execPath, ['--import', 'tsx', resolve('e2e/fate-domination/buildTutorialEliminationFixture.ts')], { encoding: 'utf8', maxBuffer: 8_000_000 }));
        await page.setViewportSize({ width: 1920, height: 1080 });
        await page.goto('/play/fate-domination/tutorial', { waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => (window as any).__BG_TEST_HARNESS__?.state?.isRegistered?.());
        await page.evaluate(async ({ core, step, stepIndex }) => {
            const harness = (window as any).__BG_TEST_HARNESS__;
            const state = harness.state.get();
            await harness.state.set({ ...state, core, sys: { ...state.sys, tutorial: { ...state.sys.tutorial,
                active: true, step, stepIndex, aiActions: [] } } });
        }, fixture);
        const overlay = page.getByTestId('tutorial-overlay-card');
        const track = page.locator('[data-tutorial-map-landmark="battle-track"]');
        await expect(overlay).toContainText('第 10 天');
        await expect(track).toBeVisible();
        await expect(page.locator('[data-fate-card-loading]')).toHaveCount(0, { timeout: 30000 });
        const overlap = () => page.evaluate(() => {
            const tooltip = document.querySelector('[data-testid="tutorial-overlay-card"]')!.getBoundingClientRect();
            const board = document.querySelector('[data-tutorial-map-landmark="battle-track"]')!.getBoundingClientRect();
            return { tooltip: { left: tooltip.left, right: tooltip.right, top: tooltip.top, bottom: tooltip.bottom },
                track: { left: board.left, right: board.right, top: board.top, bottom: board.bottom },
                overlaps: tooltip.left < board.right && tooltip.right > board.left && tooltip.top < board.bottom && tooltip.bottom > board.top };
        });
        for (const viewport of [{ width: 1920, height: 1080 }, { width: 1366, height: 768 }, { width: 1169, height: 719 }]) {
            await page.setViewportSize(viewport);
            // 避免读取到缩放前的 React 定位；截图后也检查一次，不能用旧几何证明新画面。
            await page.waitForTimeout(1000);
            await page.screenshot({ path: `temp/fate-tutorial-elimination-${viewport.width}.png`, animations: 'disabled' });
            await expect.poll(async () => (await overlap()).overlaps, { timeout: 10000,
                message: `${viewport.width}×${viewport.height} 淘汰规则提示不应遮住战果轨` }).toBe(false);
            await page.screenshot({ path: `temp/fate-tutorial-elimination-${viewport.width}.png`, animations: 'disabled' });
            expect((await overlap()).overlaps, `${viewport.width}×${viewport.height} 截图后位置`).toBe(false);
        }
        await captureEvidenceSourceIdentity(page, 'fate-domination');
    } finally {
        await releaseSourceSession(context);
    }
});
