import { readFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { disableAudio, setChineseLocale } from '../helpers/common';
import { waitForQidahenVisualReady } from './visualReady';

test('诊断军屯局面的地图缩放', async ({ page }) => {
    test.setTimeout(180_000);
    const state = JSON.parse(readFileSync(resolve('test-results/evidence-screenshots/_shared/qidahen-连续年度教程/20261116-region-state/desktop/farm-target-layout-state.json'), 'utf8'));
    const output = resolve('test-results/evidence-screenshots/_shared/qidahen-farm-layout-diagnostic', process.env.QIDAHEN_DIAGNOSTIC_RUN_ID ?? '20261116-zoom');
    mkdirSync(output, { recursive: true });
    await setChineseLocale(page); await disableAudio(page);
    await page.addInitScript(() => { (window as any).__E2E_TEST_MODE__ = true; });
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto('/play/qidahen/tutorial/basic-opening', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('[data-tutorial-step="frontier-goal"]')).toBeVisible({ timeout: 120_000 });
    await page.evaluate(value => (window as any).__BG_TEST_HARNESS__.state.set(value), state);
    await expect.poll(() => page.evaluate(() => (window as any).__BG_TEST_HARNESS__.state.get().sys.tutorial.step?.content)).toContain('farm-target');
    for (let index = 0; index < 3; index++) {
        if (index) await page.getByTestId('qidahen-map-zoom-out').click();
        await waitForQidahenVisualReady(page);
        await page.screenshot({ path: resolve(output, `zoom-${index}.png`) });
    }
});
