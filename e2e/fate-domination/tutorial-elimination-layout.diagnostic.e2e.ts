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
        const track = page.locator('[data-tutorial-id="fate-victory-track"]');
        const ring = page.getByTestId('tutorial-highlight-ring');
        const arrow = page.getByTestId('tutorial-anchor-arrow');
        await expect(overlay).toContainText('第 10 天');
        await expect(track).toBeVisible();
        await expect(ring).toBeVisible();
        await expect(arrow).toBeVisible();
        await expect(page.locator('[data-fate-card-loading]')).toHaveCount(0, { timeout: 30000 });
        const inspectGeometry = () => page.evaluate(() => {
            const tooltip = document.querySelector('[data-testid="tutorial-overlay-card"]')!.getBoundingClientRect();
            const target = document.querySelector('[data-tutorial-id="fate-victory-track"]')!.getBoundingClientRect();
            const ringRect = document.querySelector('[data-testid="tutorial-highlight-ring"]')?.getBoundingClientRect();
            const arrowVisible = Boolean(document.querySelector('[data-testid="tutorial-anchor-arrow"] polygon'));
            const dx = Math.max(0, tooltip.left - target.right, target.left - tooltip.right);
            const dy = Math.max(0, tooltip.top - target.bottom, target.top - tooltip.bottom);
            const distance = Math.hypot(dx, dy);
            const ringAligned = Boolean(ringRect
                && Math.abs(ringRect.left - target.left) <= 2
                && Math.abs(ringRect.top - target.top) <= 2
                && Math.abs(ringRect.width - target.width) <= 2
                && Math.abs(ringRect.height - target.height) <= 2);
            return { distance, ringAligned, arrowVisible };
        });
        for (const viewport of [{ width: 1920, height: 1080 }, { width: 1366, height: 768 }, { width: 1169, height: 719 }]) {
            await page.setViewportSize(viewport);
            // 避免读取到缩放前的 React 定位；截图后也检查一次，不能用旧几何证明新画面。
            await page.waitForTimeout(1000);
            console.log(`[elimination-diag ${viewport.width}x${viewport.height}]`, JSON.stringify(await inspectGeometry()));
            await expect.poll(async () => (await inspectGeometry()).ringAligned, { timeout: 10000 }).toBe(true);
            const result = await inspectGeometry();
            expect(result.ringAligned, `${viewport.width}×${viewport.height} 高亮蓝框应贴合战果轨`).toBe(true);
            expect(result.arrowVisible, `${viewport.width}×${viewport.height} 应显示指向目标的箭头`).toBe(true);
            expect(result.distance, `${viewport.width}×${viewport.height} 提示框应紧贴讲解对象而非飞离`).toBeLessThanOrEqual(48);
            await page.screenshot({ path: `temp/fate-tutorial-elimination-${viewport.width}.png`, animations: 'disabled' });
            const afterResult = await inspectGeometry();
            expect(afterResult.distance, `${viewport.width}×${viewport.height} 截图后距离`).toBeLessThanOrEqual(48);
        }
        await captureEvidenceSourceIdentity(page, 'fate-domination');
    } finally {
        await releaseSourceSession(context);
    }
});
