import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { disableAudio, setChineseLocale } from '../helpers/common';
import { waitForQidahenVisualReady } from './visualReady';
import { dragQidahenMap } from './mapPointer';

test('诊断真实军屯局面的地图遮挡', async ({ page }) => {
    test.setTimeout(180_000);
    const state = JSON.parse(readFileSync(resolve('test-results/evidence-screenshots/_shared/qidahen-连续年度教程/20261116-region-state/desktop/farm-target-layout-state.json'), 'utf8'));
    const output = resolve('test-results/evidence-screenshots/_shared/qidahen-farm-layout-diagnostic', process.env.QIDAHEN_DIAGNOSTIC_RUN_ID ?? '20261116');
    mkdirSync(output, { recursive: true });
    await setChineseLocale(page); await disableAudio(page);
    await page.addInitScript(() => { (window as any).__E2E_TEST_MODE__ = true; });
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto('/play/qidahen/tutorial/basic-opening', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('[data-tutorial-step="frontier-goal"]')).toBeVisible({ timeout: 120_000 });
    await page.evaluate(value => (window as any).__BG_TEST_HARNESS__.state.set(value), state);
    await expect.poll(() => page.evaluate(() => (window as any).__BG_TEST_HARNESS__.state.get().sys.tutorial.step?.content)).toContain('farm-target');
    await waitForQidahenVisualReady(page);
    await page.screenshot({ path: resolve(output, 'farm-target.png') });
    const geometry = await page.evaluate(() => {
        const selectors = ['qidahen-map-content', 'qidahen-map-layer', 'qidahen-player-float', 'qidahen-action-wheel',
            'qidahen-hand-zone', 'qidahen-action-rail', 'qidahen-korea-zone', 'qidahen-chronology-zone',
            'qidahen-draw-anchor', 'qidahen-discard-anchor', 'qidahen-wheel-recruit-train-selection', 'tutorial-overlay-card'];
        const items = [...document.querySelectorAll(selectors.map(id => `[data-testid="${id}"]`).join(', ')),
            ...document.querySelectorAll('[data-testid^="qidahen-hand-card-shell-"]'),
            ...document.querySelectorAll('[data-qidahen-map-protected-token="true"], [data-testid="qidahen-map-tutorial-recommendation"]')];
        return items.map(node => ({ id: node.getAttribute('data-testid'),
            region: node.closest('[data-qidahen-map-token-region]')?.getAttribute('data-qidahen-map-token-region'),
            rect: node.getBoundingClientRect().toJSON() }));
    });
    writeFileSync(resolve(output, 'overlays.json'), JSON.stringify(geometry, null, 2));
    await dragQidahenMap(page, 0, 110);
    await waitForQidahenVisualReady(page);
    await page.screenshot({ path: resolve(output, 'farm-target-panned.png') });
    await dragQidahenMap(page, 0, -110);
    await dragQidahenMap(page, 150, 0);
    await waitForQidahenVisualReady(page);
    await page.screenshot({ path: resolve(output, 'farm-target-right.png') });
    await dragQidahenMap(page, -150, 0);
    await dragQidahenMap(page, -150, 0);
    await waitForQidahenVisualReady(page);
    await page.screenshot({ path: resolve(output, 'farm-target-left.png') });
    await dragQidahenMap(page, 150, 0);
    await dragQidahenMap(page, 0, -110);
    await waitForQidahenVisualReady(page);
    await page.screenshot({ path: resolve(output, 'farm-target-up.png') });
    await dragQidahenMap(page, 0, -50);
    await waitForQidahenVisualReady(page);
    await page.screenshot({ path: resolve(output, 'farm-target-up-more.png') });
    await dragQidahenMap(page, 0, -50);
    await waitForQidahenVisualReady(page);
    await page.screenshot({ path: resolve(output, 'farm-target-up-most.png') });
});
