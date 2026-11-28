import { mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { disableAudio, setChineseLocale } from '../helpers/common';
import { qidahenTutorialProgressIdentity } from './tutorialPersistence';
import { waitForQidahenVisualReady } from './visualReady';
import { assertTrainingPanelClearsCandidateOutlines } from './mapCandidateRecovery';
import { dragQidahenMap } from './mapPointer';

test.use({ channel: 'chromium', launchOptions: { args: [] } });
test('诊断训练时部队高亮和人口标记', async ({ page }) => {
    test.setTimeout(180_000);
    const encoded = readFileSync(process.env.QIDAHEN_TRAINING_CHECKPOINT ?? 'test-results/evidence-screenshots/_shared/qidahen-army-layout-diagnostic/training-checkpoint.encoded', 'utf8');
    const output = resolve(process.env.QIDAHEN_TRAINING_DIAGNOSTIC_OUTPUT ?? 'test-results/evidence-screenshots/_shared/qidahen-army-layout-diagnostic/20261115-training-r01');
    mkdirSync(output, { recursive: true });
    await setChineseLocale(page); await disableAudio(page);
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.addInitScript(({ encoded, seed }) => {
        (window as any).__E2E_TEST_MODE__ = true;
        localStorage.setItem(`local_match_snapshot_v1:qidahen:${seed}`, encoded);
    }, { encoded, seed: qidahenTutorialProgressIdentity.seed });
    await page.goto('/play/qidahen/tutorial/basic-opening', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: '从上次继续', exact: true }).click({ timeout: 90_000 });
    const progress = () => page.evaluate(() => (window as any).__BG_TEST_HARNESS__?.state.get()?.core.wheelRecruitTrainProgress);
    await expect.poll(async () => (await progress())?.phase, { timeout: 60_000 }).toBe('choose-training-target');
    await waitForQidahenVisualReady(page);
    await page.screenshot({ path: resolve(output, '01-first-target.png') });
    if (process.env.QIDAHEN_TRAINING_TEST_PAN === '1') {
        await assertTrainingPanelClearsCandidateOutlines(page);
        const layer = page.getByTestId('qidahen-map-layer');
        const position = () => layer.evaluate(element => ({
            x: Number(element.getAttribute('data-map-pan-x')),
            y: Number(element.getAttribute('data-map-pan-y')),
        }));
        const initial = await position();
        const before = await progress();
        // r8 原始第 58 帧的真实拖动结果，按同一视口和机位做前后对照。
        const reference = { x: -926, y: -483 };
        await dragQidahenMap(page, reference.x - initial.x, reference.y - initial.y);
        const panned = await position();
        expect(Math.hypot(panned.x - reference.x, panned.y - reference.y)).toBeLessThan(2);
        await waitForQidahenVisualReady(page);
        await page.screenshot({ path: resolve(output, '01a-training-pan.png') });
        await assertTrainingPanelClearsCandidateOutlines(page);
        expect(await progress()).toEqual(before);
        await dragQidahenMap(page, initial.x - panned.x, initial.y - panned.y);
        await expect.poll(async () => {
            const restored = await position();
            return Math.hypot(restored.x - initial.x, restored.y - initial.y);
        }).toBeLessThan(2);
    }
    if (process.env.QIDAHEN_TRAINING_TEST_BACK === '1') {
        await expect(page.getByTestId('tutorial-overlay-card')).toHaveCount(0);
        await page.getByTestId('tutorial-previous-button').click();
        await expect.poll(() => page.evaluate(() => (window as any).__BG_TEST_HARNESS__.state.get().sys.tutorial.step?.id)).toBe('training-payment-confirm');
        await expect(page.getByTestId('qidahen-wheel-recruit-train-payment-confirm')).toBeVisible();
        return;
    }
    await page.locator('[data-pending-committed-selectable="true"][data-qidahen-tutorial-recommended="true"]').first().click();
    await expect.poll(async () => (await progress())?.phase).toBe('choose-action');
    await expect(page.getByTestId('tutorial-overlay-card')).toHaveCount(0);
    await expect(page.getByTestId('tutorial-previous-button')).toBeVisible();
    await waitForQidahenVisualReady(page);
    await page.screenshot({ path: resolve(output, '01b-action-menu.png') });
    await page.getByTestId('qidahen-wheel-recruit-train-choice-action%3Atrain').click();
    await expect.poll(async () => (await progress())?.phase).toBe('choose-training-target');
    await waitForQidahenVisualReady(page);
    await page.screenshot({ path: resolve(output, '02-second-target.png') });
});
