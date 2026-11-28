import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { encodeLocalMatchSnapshot } from '../../src/engine/transport/localSessionCodec';
import { disableAudio, setChineseLocale } from '../helpers/common';
import { qidahenTutorialProgressIdentity } from './tutorialPersistence';

test('独立视频交叉检查战斗画面', async ({ browser }) => {
    test.setTimeout(180_000);
    const output = resolve('test-results/evidence-screenshots/_shared/qidahen-battle-crosscheck/20261116-native-video');
    mkdirSync(output, { recursive: true });
    const snapshot = JSON.parse(readFileSync('test-results/qidahen-battle-before-pixel-failure.json', 'utf8'));
    const encoded = encodeLocalMatchSnapshot(snapshot);
    const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, recordVideo: { dir: output, size: { width: 1920, height: 1080 } } });
    const page = await context.newPage();
    const started = Date.now();
    await setChineseLocale(page); await disableAudio(page);
    await page.addInitScript(({ encoded, seed }) => {
        (window as any).__E2E_TEST_MODE__ = true;
        localStorage.setItem(`local_match_snapshot_v1:qidahen:${seed}`, encoded);
    }, { encoded, seed: qidahenTutorialProgressIdentity.seed });
    await page.goto('/play/qidahen/tutorial/basic-opening', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: '从上次继续', exact: true }).click({ timeout: 90_000 });
    await expect(page.locator('[data-tutorial-step="battle-roll"]')).toBeVisible({ timeout: 60_000 });
    await page.getByTestId('qidahen-resolve-pending-action').click();
    await page.locator('[data-battle-roll-phase="infantry"][data-battle-roll-state="damage"]').waitFor({ timeout: 60_000 });
    const damageStart = Date.now();
    await expect(page.getByTestId('qidahen-battle-roll-sequence')).toHaveCount(0, { timeout: 60_000 });
    const damageEnd = Date.now();
    const recording = page.video()!;
    await context.close();
    const video = await recording.path();
    writeFileSync(resolve(output, 'timing.json'), JSON.stringify({ started, damageStart, damageEnd, video,
        mode: 'representative-state-diagnostic', note: '恢复局面的视频交叉检查，不代替正式自然流程及视觉验收' }, null, 2));
});
