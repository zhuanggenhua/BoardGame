import { mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { encodeLocalMatchSnapshot } from '../../src/engine/transport/localSessionCodec';
import { disableAudio, setChineseLocale } from '../helpers/common';
import { qidahenTutorialProgressIdentity } from './tutorialPersistence';

test('战斗连线绕开等级标记', async ({ page }) => {
    test.setTimeout(180_000);
    const snapshot = JSON.parse(readFileSync('test-results/qidahen-battle-before-pixel-failure.json', 'utf8'));
    const encoded = encodeLocalMatchSnapshot(snapshot);
    const output = resolve(process.env.QIDAHEN_BATTLE_LEVEL_OUTPUT ?? 'test-results/evidence-screenshots/_shared/qidahen-army-layout-diagnostic/20261117-battle-level-r1');
    mkdirSync(output, { recursive: true });
    await page.setViewportSize({ width: 1920, height: 1080 });
    await setChineseLocale(page); await disableAudio(page);
    await page.addInitScript(({ encoded, seed }) => {
        (window as any).__E2E_TEST_MODE__ = true;
        localStorage.setItem(`local_match_snapshot_v1:qidahen:${seed}`, encoded);
    }, { encoded, seed: qidahenTutorialProgressIdentity.seed });
    await page.goto('/play/qidahen/tutorial/basic-opening', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: '从上次继续', exact: true }).click({ timeout: 90_000 });
    await expect(page.locator('[data-tutorial-step="battle-roll"]')).toBeVisible({ timeout: 60_000 });
    await page.getByTestId('qidahen-resolve-pending-action').click();
    await page.locator('[data-battle-roll-phase="cavalry"][data-battle-roll-state="damage"]').waitFor({ timeout: 60_000 });
    await page.screenshot({ path: resolve(output, '01-cavalry-damage.png') });
});
