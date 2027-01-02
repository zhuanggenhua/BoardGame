import { recordCampaignAudio, saveCampaignAudio } from './recordCampaignAudio';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { encodeLocalMatchSnapshot } from '../../src/engine/transport/localSessionCodec';
import { disableAudio, setChineseLocale } from '../helpers/common';
import { qidahenTutorialProgressIdentity } from './tutorialPersistence';

test('独立视频交叉检查战斗画面', async ({ browser }) => {
    test.setTimeout(180_000);
    const output = test.info().outputPath('battle-capture');
    mkdirSync(output, { recursive: true });
    const snapshot = JSON.parse(readFileSync('test-results/qidahen-battle-before-pixel-failure.json', 'utf8'));
    const encoded = encodeLocalMatchSnapshot(snapshot);
    const context = await browser.newContext({
        viewport: { width: 1600, height: 900 },
        recordVideo: { dir: output, size: { width: 1600, height: 900 } },
    });
    const page = await context.newPage();
    const started = Date.now();
    await setChineseLocale(page);
    const captureAudio = process.env.PW_QIDAHEN_SOUND === 'true';
    if (captureAudio) await recordCampaignAudio(context);
    else await disableAudio(page);
    await page.addInitScript(
        ({ encoded, seed }) => {
            (window as any).__E2E_TEST_MODE__ = true;
            localStorage.setItem(`local_match_snapshot_v1:qidahen:${seed}`, encoded);
        },
        { encoded, seed: qidahenTutorialProgressIdentity.seed },
    );
    await page.goto('/play/qidahen/tutorial/basic-opening', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: '从上次继续', exact: true }).click({ timeout: 90_000 });
    await expect(page.locator('[data-tutorial-step="battle-roll"]')).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId('qidahen-tactic-order')).toContainText('暗置战术');
    await page.getByTestId('qidahen-resolve-pending-action-tactic-pass').click({timeout:15000});
    const fight = page.getByTestId('qidahen-resolve-pending-action');
    await expect(fight).toBeEnabled({ timeout:15000 });
    await fight.click({ timeout:15000 });
    const map = page.getByTestId('qidahen-campaign-relief');
    await page.getByTestId('qidahen-battle-lesson-artillery').click();
    await expect(map).toHaveAttribute('data-clash', 'cavalry', { timeout: 30000 });
    await expect(map).toHaveAttribute('data-clash-state', 'advance');
    await expect(page.locator('[data-strike="cavalry"][data-rendered="true"]').first()).toBeVisible();
    await expect(map).toHaveAttribute('data-contact', 'true');
    await expect(map).toHaveAttribute('data-clash', 'cavalry');
    await expect(map).toHaveAttribute('data-clash-state', 'impact', { timeout: 15000 });
    await expect(map).toHaveAttribute('data-clash', 'cavalry');
    await page.getByTestId('qidahen-battle-lesson-cavalry').click();
    await page
        .locator('[data-battle-roll-phase="infantry"][data-battle-roll-state="damage"]')
        .waitFor({ timeout: 60_000 });
    const damageStart = Date.now();
    const profiler = process.env.PW_QIDAHEN_PROFILE === 'true' ? await context.newCDPSession(page) : null;
    if (profiler) {
        await profiler.send('Tracing.start', {
            categories: 'devtools.timeline,blink.user_timing',
            transferMode: 'ReportEvents',
        });
        await profiler.send('Profiler.enable');
        await profiler.send('Profiler.setSamplingInterval', { interval: 3000 });
        await profiler.send('Profiler.start');
    }
    await page.getByTestId('qidahen-battle-lesson-infantry').click();
    await expect(page.getByTestId('qidahen-battle-roll-sequence')).toHaveCount(0, { timeout: 60_000 });
    const damageEnd = Date.now();
    const orders = page.getByTestId('qidahen-post-battle-selection');
    await expect(orders).toBeVisible({ timeout: 15000 });
    await page.evaluate(
        () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
    );
    const ordersVisible = Date.now();
    if (profiler) {
        const { profile } = await profiler.send('Profiler.stop');
        writeFileSync(resolve(output, 'orders.cpuprofile'), JSON.stringify(profile));
        const long: Array<{ name: string; dur: number; ts: number }> = [];
        profiler.on('Tracing.dataCollected', (msg) => {
            for (const item of msg.value) {
                const dur = Number(item.dur);
                if (dur > 90_000) long.push({ name: item.name, dur, ts: Number(item.ts) });
            }
        });
        const done = new Promise<void>((resolve) => profiler.once('Tracing.tracingComplete', () => resolve()));
        await profiler.send('Tracing.end');
        await done;
        writeFileSync(resolve(output, 'frames.json'), JSON.stringify(long));
        await profiler.detach();
    }

    await expect(page.getByTestId('qidahen-actions-zone')).toHaveAttribute('data-ui-anchor', 'battle');
    const box = (await orders.boundingBox())!;
    const viewport = page.viewportSize()!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
    expect(box.y).toBeGreaterThanOrEqual(0);
    await expect(page.getByTestId('qidahen-review-battle')).toBeInViewport();
    await page.screenshot({ path: resolve(output, 'after.png') });
    const review = page.getByTestId('qidahen-review-battle');
    await expect(review).toHaveAttribute('aria-expanded', 'false');
    await review.click();
    await expect(page.getByTestId('qidahen-post-battle-dice-summary')).toBeVisible();
    await page.screenshot({ path: resolve(output, 'report.png') });
    await review.click();
    const recording = page.video()!;
    if (captureAudio) await saveCampaignAudio(page, test.info(), 'tutorial');
    await context.close();
    const video = await recording.path();
    writeFileSync(
        resolve(output, 'timing.json'),
        JSON.stringify(
            {
                started,
                damageStart,
                damageEnd,
                ordersVisible,
                video,
                mode: 'representative-state-diagnostic',
                note: '恢复局面的视频交叉检查，不代替正式自然流程及视觉验收',
            },
            null,
            2,
        ),
    );
});
