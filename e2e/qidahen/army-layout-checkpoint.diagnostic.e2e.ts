import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { disableAudio, setChineseLocale } from '../helpers/common';
import { qidahenTutorialProgressIdentity } from './tutorialPersistence';
import { waitForQidahenVisualReady } from './visualReady';

test.use({ channel: 'chromium', launchOptions: { args: [] } });
test('诊断已有出兵检查点的兵牌布局', async ({ page }) => {
    test.setTimeout(180_000);
    const checkpoint = process.env.QIDAHEN_DISPATCH_CHECKPOINT;
    if (!checkpoint) throw new Error('须提供同版本真实对局产生的 dispatch-checkpoint.encoded');
    const encoded = readFileSync(checkpoint, 'utf8');
    const output = resolve('test-results/evidence-screenshots/_shared/qidahen-army-layout-diagnostic', process.env.QIDAHEN_DIAGNOSTIC_RUN_ID ?? '20261114');
    mkdirSync(output, { recursive: true });
    await setChineseLocale(page);
    await disableAudio(page);
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.addInitScript(({ encoded, seed }) => {
        (window as any).__E2E_TEST_MODE__ = true;
        localStorage.setItem(`local_match_snapshot_v1:qidahen:${seed}`, encoded);
    }, { encoded, seed: qidahenTutorialProgressIdentity.seed });
    await page.goto('/play/qidahen/tutorial/basic-opening', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: '从上次继续', exact: true }).click({ timeout: 90_000 });
    await expect.poll(() => page.evaluate(() => (window as any).__BG_TEST_HARNESS__?.state.get()?.sys.tutorial.step?.id), { timeout: 60_000 }).toBe('dispatch-troops');
    const units = page.locator('[data-pending-committed-selectable="true"]');
    await expect(units).toHaveCount(10);
    await waitForQidahenVisualReady(page);
    const boundsBefore = await units.evaluateAll(nodes => nodes.map(node => ({ id: node.getAttribute('data-testid'), rect: node.getBoundingClientRect().toJSON(), style: node.getAttribute('style') })));
    await page.screenshot({ path: resolve(output, '01-before.png') });
    await units.first().hover();
    const firstId = await units.first().getAttribute('data-testid');
    const levelTip = page.getByTestId(`qidahen-unit-level-${firstId!.replace('qidahen-map-token-', '')}`);
    await expect(levelTip).toBeVisible();
    await expect(levelTip).toContainText('级');
    const tipRect = (await levelTip.boundingBox())!;
    const hoveredRect = (await units.first().boundingBox())!;
    const tipDistance = Math.hypot(Math.max(hoveredRect.x - tipRect.x - tipRect.width, tipRect.x - hoveredRect.x - hoveredRect.width, 0),
        Math.max(hoveredRect.y - tipRect.y - tipRect.height, tipRect.y - hoveredRect.y - hoveredRect.height, 0));
    expect(tipDistance, '等级提示必须贴近当前兵牌').toBeLessThanOrEqual(100);
    for (const unit of (await units.all()).slice(1)) {
        const rect = (await unit.boundingBox())!;
        expect(tipRect.x + tipRect.width <= rect.x || tipRect.x >= rect.x + rect.width
            || tipRect.y + tipRect.height <= rect.y || tipRect.y >= rect.y + rect.height).toBe(true);
    }
    const regionLabel = page.getByTestId('qidahen-map-region-focus-name');
    if (await regionLabel.isVisible()) {
        const rect = (await regionLabel.boundingBox())!;
        expect(tipRect.x + tipRect.width <= rect.x || tipRect.x >= rect.x + rect.width
            || tipRect.y + tipRect.height <= rect.y || tipRect.y >= rect.y + rect.height).toBe(true);
    }
    await page.screenshot({ path: resolve(output, '01-hover-level.png') });
    await page.mouse.move(5, 5);
    await units.first().focus();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    await expect(units.first()).toBeFocused();
    await expect(levelTip).toBeVisible();
    await page.screenshot({ path: resolve(output, '01-keyboard-level.png') });
    await page.keyboard.press('Tab');
    await expect(units.nth(1)).toBeFocused();
    const secondId = await units.nth(1).getAttribute('data-testid');
    await expect(page.getByTestId(`qidahen-unit-level-${secondId!.replace('qidahen-map-token-', '')}`)).toBeVisible();
    await page.getByTestId('qidahen-turn-confirm').focus();
    const ids = await page.evaluate(() => {
        const core = (window as any).__BG_TEST_HARNESS__.state.get().core;
        const farm = core.pieces.find((piece: any) => piece.sourceStackId.startsWith('ming-farm-') && piece.regionId === 'city-region-15');
        return [farm.id, 'ming-post-sarhu-1619-liaobei-cavalry-cavalry-lv1__compat__1', 'ming-post-sarhu-1619-liaobei-regular-artillery-lv1__compat__1']
            .map(pieceId => core.mapTokens.find((token: any) => token.pieceId === pieceId).id);
    });
    for (const id of ids) await page.getByTestId(`qidahen-map-token-${id}`).click();
    await expect(page.locator('[data-pending-committed-selected="true"]')).toHaveCount(3);
    await waitForQidahenVisualReady(page);
    const boundsAfter = await units.evaluateAll(nodes => nodes.map(node => ({ id: node.getAttribute('data-testid'), rect: node.getBoundingClientRect().toJSON(), style: node.getAttribute('style') })));
    writeFileSync(resolve(output, 'unit-bounds.json'), JSON.stringify({ before: boundsBefore, after: boundsAfter }, null, 2));
    await page.screenshot({ path: resolve(output, '02-selected.png') });
    await page.getByTestId('qidahen-turn-confirm').click();
    await expect.poll(() => page.evaluate(() => (window as any).__BG_TEST_HARNESS__?.state.get()?.sys.tutorial.step?.id)).toBe('dispatch-target');
    await waitForQidahenVisualReady(page);
    await page.screenshot({ path: resolve(output, '03-target.png') });
    const geometry = await page.evaluate(() => [...document.querySelectorAll('[data-testid^="qidahen-army-callout-"], [data-testid^="qidahen-population-callout-"], [data-qidahen-map-population-region]')].map(node => ({
        id: node.getAttribute('data-testid'), region: node.getAttribute('data-qidahen-map-population-region'),
        placement: node.getAttribute('data-population-placement'), path: node.getAttribute('d'), rect: node.getBoundingClientRect().toJSON(),
    })));
    writeFileSync(resolve(output, '03-target-callouts.json'), JSON.stringify(geometry, null, 2));
    const state = await page.evaluate(() => (window as any).__BG_TEST_HARNESS__.state.get());
    writeFileSync(resolve(output, '03-target-state.json'), JSON.stringify(state));
});
