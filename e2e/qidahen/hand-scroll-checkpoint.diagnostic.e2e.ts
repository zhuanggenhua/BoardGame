import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { disableAudio, setChineseLocale } from '../helpers/common';
import { qidahenTutorialProgressIdentity } from './tutorialPersistence';

test('复现新年维护中的真实手牌滚动', async ({ page }) => {
    test.setTimeout(180_000);
    const failure = JSON.parse(readFileSync('test-results/evidence-screenshots/_shared/qidahen-连续年度教程/20261116-final-duoyan-retry/desktop/layout-failure.json', 'utf8'));
    const encoded = failure.saved[0].snapshot;
    const output = resolve('test-results/evidence-screenshots/_shared/qidahen-hand-scroll-diagnostic/20261116');
    mkdirSync(output, { recursive: true });
    await setChineseLocale(page); await disableAudio(page);
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.addInitScript(({ encoded, seed }) => {
        (window as any).__E2E_TEST_MODE__ = true;
        localStorage.setItem(`local_match_snapshot_v1:qidahen:${seed}`, encoded);
    }, { encoded, seed: qidahenTutorialProgressIdentity.seed });
    await page.goto('/play/qidahen/tutorial/basic-opening', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: '从上次继续', exact: true }).click({ timeout: 90_000 });
    await expect(page.locator('[data-tutorial-step="season-upkeep-player-1"]')).toBeVisible({ timeout: 60_000 });
    const trace: object[] = [];
    try {
        for (const direction of ['right', 'left'] as const) {
            const button = page.getByTestId(`qidahen-hand-scroll-${direction}`);
            for (let count = 0; count < 16 && await button.isEnabled(); count++) {
                const dock = page.getByTestId('qidahen-hand-zone');
                const before = await dock.evaluate(element => ({ left: element.scrollLeft, max: element.scrollWidth - element.clientWidth }));
                await button.click();
                const after = await dock.evaluate(async (element, previous) => {
                    const deadline = performance.now() + 5000; let last = previous; let stable = 0; let changed = false;
                    while (performance.now() < deadline) {
                        await new Promise<void>(done => requestAnimationFrame(() => done()));
                        const value = element.scrollLeft; changed ||= Math.abs(value - previous) > 1;
                        stable = value === last ? stable + 1 : 0; last = value;
                        if (changed && stable >= 3) return { left: value, changed, stable };
                    }
                    return { left: element.scrollLeft, changed, stable };
                }, before.left);
                trace.push({ direction, before, after, enabled: await button.isEnabled() });
                writeFileSync(resolve(output, 'trace.json'), JSON.stringify(trace, null, 2));
                expect(after.changed, '真实点击必须移动手牌').toBe(true);
            }
            await expect(button).toBeDisabled();
        }
    } finally {
        await page.screenshot({ path: resolve(output, 'final.png') }).catch(() => {});
        await writeFileSync(resolve(output, 'trace.json'), JSON.stringify(trace, null, 2));
    }
});
