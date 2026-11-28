import { mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { encodeLocalMatchSnapshot } from '../../src/engine/transport/localSessionCodec';
import { setChineseLocale, disableAudio } from '../helpers/common';
import { qidahenTutorialProgressIdentity } from './tutorialPersistence';
import { waitForQidahenVisualReady } from './visualReady';

test.use({ channel: 'chromium' });
test('战术牌确认不遮挡手牌和战斗阵容', async ({ page }) => {
    test.setTimeout(180_000);
    const checkpoint = process.env.QIDAHEN_TACTIC_CHECKPOINT!;
    const output = process.env.QIDAHEN_TACTIC_EVIDENCE!;
    const snapshot = JSON.parse(readFileSync(checkpoint, 'utf8'));
    expect(snapshot.state.sys.tutorial.step.id).toBe('battle-roll');
    await setChineseLocale(page);
    await disableAudio(page);
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.addInitScript(({ encoded, seed }) => {
        Object.assign(window, { __E2E_TEST_MODE__: true });
        localStorage.setItem(`local_match_snapshot_v1:qidahen:${seed}`, encoded);
    }, { encoded: encodeLocalMatchSnapshot(snapshot), seed: qidahenTutorialProgressIdentity.seed });
    await page.goto('/play/qidahen/tutorial/basic-opening', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: '从上次继续', exact: true }).click({ timeout: 90_000 });
    await expect(page.locator('[data-tutorial-step="battle-roll"]')).toBeVisible();
    const card = page.getByTestId('qidahen-hand-card-hand-2');
    await card.scrollIntoViewIfNeeded();
    await card.hover();
    await card.click();
    const panel = page.getByTestId('qidahen-tactic-card-selection-panel');
    await expect(panel).toBeVisible();
    const overlap = await panel.evaluate(element => {
        const panel = element.getBoundingClientRect();
        return ['qidahen-hand-zone', 'qidahen-battle-preparation'].filter(id => {
            const target = document.querySelector(`[data-testid="${id}"]`)?.getBoundingClientRect();
            return target && panel.left < target.right && panel.right > target.left
                && panel.top < target.bottom && panel.bottom > target.top;
        });
    });
    expect(overlap).toEqual([]);
    await waitForQidahenVisualReady(page);
    mkdirSync(output, { recursive: true });
    await page.screenshot({ path: resolve(output, 'tactic-selected.png') });
    await page.getByTestId('qidahen-confirm-tactic-card').click();
    await expect(panel).toHaveCount(0);
});
