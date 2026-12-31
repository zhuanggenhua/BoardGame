import { test, expect } from '@playwright/test';
import { openBetrayalOnlineRoom } from './betrayalOnlineEntry';
import { initBetrayalContext, warmBetrayalFrontend, waitForBetrayalPageReady } from './betrayalTestHelpers';

test.use({ viewport: { width: 1024, height: 576 }, launchOptions: { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } });

for (const [id, film] of [['mummy-rampage', 'waking'], ['blood-from-a-stone', 'stone-awakens'], ['upon-reflection', 'mirror-awakens']]) {
    test('开场缓冲与重试 ' + id, async ({ page, context }) => {
        test.setTimeout(160000);
        await initBetrayalContext(context);
        await warmBetrayalFrontend(context);
        await openBetrayalOnlineRoom(page, context, true);
        await waitForBetrayalPageReady(page);
        let release!: () => void;
        const offline = new Promise<void>(resolve => { release = resolve; });
        let fail = true;
        await page.route('**/films/mix2/' + film + '.mp4*', async route => {
            if (!fail) return route.continue();
            await offline;
            await route.abort('failed');
        });
        await page.getByTestId('betrayal-character-confirm').click();
        await page.getByTestId('betrayal-character-scenario-button').click();
        await page.getByTestId('betrayal-scenario-option-' + id).click();
        await page.getByTestId('betrayal-scenario-select-current').click();
        const stage = page.getByTestId('betrayal-start-scenario-opening-cinematic');
        await expect(stage).toHaveAttribute('data-film', film, { timeout: 45000 });
        const video = stage.locator('video');
        await expect(stage.locator('.waking-poster')).toBeVisible();
        await expect.poll(() => stage.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
        await expect(stage.locator('.crypt-lines')).toHaveCount(0);
        await expect(video).toHaveJSProperty('currentTime', 0);
        release();
        const retry = stage.getByTestId('betrayal-film-retry');
        await expect(retry).toBeVisible({ timeout: 12000 });
        await expect(stage.locator('.crypt-lines')).toHaveCount(0);
        fail = false;
        await retry.click();
        await expect(stage.locator('.crypt-lines p')).toBeVisible({ timeout: 30000 });
        await expect.poll(() => video.evaluate((v: HTMLVideoElement) =>
            v.videoWidth > 0 && v.currentTime > 0.25 && v.getVideoPlaybackQuality().totalVideoFrames > 0)).toBe(true);
        await expect(stage.locator('.waking-poster')).toHaveCount(0);
        await stage.getByTestId('betrayal-prologue-transcript').click();
        await expect(video).toHaveJSProperty('paused', true);
        await stage.getByTestId('betrayal-prologue-transcript').click();
        await expect(video).toHaveJSProperty('paused', false);
        await page.getByTestId('betrayal-start-scenario-opening-continue').click();
        await expect(stage).toHaveCount(0);
    });
}
