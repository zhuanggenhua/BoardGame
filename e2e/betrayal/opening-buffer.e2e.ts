import { test, expect } from '@playwright/test';
import { openBetrayalOnlineRoom } from './betrayalOnlineEntry';
import { initBetrayalContext, saveScreenshot, warmBetrayalFrontend, waitForBetrayalPageReady } from './betrayalTestHelpers';

test.use({ viewport: { width: 1024, height: 576 }, launchOptions: { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } });

for (const [id, film] of [['mummy-rampage', 'waking'], ['blood-from-a-stone', 'stone-awakens'], ['upon-reflection', 'mirror-awakens']]) {
    test('开场缓冲与重试 ' + id, async ({ page, context }, info) => {
        test.setTimeout(160000);
        await initBetrayalContext(context, { enableAudio: true });
        if (film === 'waking') await page.emulateMedia({ reducedMotion: 'reduce' });
        if (film === 'mirror-awakens') {
            await page.addInitScript(() => {
                const play = HTMLMediaElement.prototype.play;
                let blocked = false;
                HTMLMediaElement.prototype.play = function () {
                    if (!blocked && this instanceof HTMLVideoElement && this.closest('[data-film]')) {
                        blocked = true;
                        return Promise.reject(new DOMException('User gesture required', 'NotAllowedError'));
                    }
                    return play.call(this);
                };
            });
        }
        await warmBetrayalFrontend(context);
        await openBetrayalOnlineRoom(page, context, true);
        await waitForBetrayalPageReady(page);
        let release!: () => void;
        const offline = new Promise<void>(resolve => { release = resolve; });
        let fail = true;
        await page.route('**/films/narrated/' + film + '.mp4*', async route => {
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
        await expect(stage.getByRole('status')).toHaveText('开场动画加载中…');
        await expect(stage.getByRole('button', { name: '跳过，直接游玩' })).toBeEnabled();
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
        if (film === 'mirror-awakens') {
            const start = stage.getByTestId('betrayal-film-start');
            await expect(start).toBeVisible({ timeout: 30000 });
            await expect(video).toHaveJSProperty('currentTime', 0);
            await expect(video).toHaveJSProperty('muted', false);
            await expect(stage.locator('.crypt-lines')).toHaveCount(0);
            await page.evaluate(() => window.dispatchEvent(new Event('focus')));
            await expect(start).toHaveCount(0);
        }
        await expect(stage.locator('.crypt-lines p')).toBeVisible({ timeout: 30000 });
        await expect.poll(() => video.evaluate((v: HTMLVideoElement) =>
            v.videoWidth > 0 && v.currentTime > 0.25 && v.getVideoPlaybackQuality().totalVideoFrames > 0)).toBe(true);
        await expect.poll(() => video.evaluate((v: HTMLVideoElement) =>
            !v.muted && v.volume > 0 && (v as HTMLVideoElement & { webkitAudioDecodedByteCount: number }).webkitAudioDecodedByteCount > 0)).toBe(true);
        await expect(stage.locator('.waking-poster')).toHaveCount(0);
        if (film === 'waking') {
            const before = await video.evaluate((v: HTMLVideoElement) => {
                Object.defineProperty(document, 'hidden', { configurable: true, value: true });
                document.dispatchEvent(new Event('visibilitychange'));
                return v.currentTime;
            });
            await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(before + 0.3);
            await video.evaluate((v: HTMLVideoElement) => {
                v.pause(); // Simulate the OS suspending media, without clicking pause.
                Reflect.deleteProperty(document, 'hidden');
                document.dispatchEvent(new Event('visibilitychange'));
            });
            await expect(video).toHaveJSProperty('paused', false);
            const pause = stage.getByTestId('betrayal-prologue-play');
            await stage.hover();
            await pause.click();
            await page.evaluate(() => window.dispatchEvent(new Event('focus')));
            await expect(video).toHaveJSProperty('paused', true);
            await pause.click();
        }
        await stage.getByTestId('betrayal-prologue-transcript').click();
        await page.evaluate(() => window.dispatchEvent(new Event('focus')));
        await expect(video).toHaveJSProperty('paused', true);
        await stage.getByTestId('betrayal-prologue-transcript').click();
        await expect(video).toHaveJSProperty('paused', false);
        const output = process.env.CODEX_ARTIFACT_DIR ?? info.outputDir;
        await expect(video).toHaveJSProperty('videoHeight', 600);
        if (film === 'waking') await saveScreenshot(page, output + '/vision.jpg', {waitMs: 800, prepare: false});
        await expect(stage.locator('.crypt-lines')).toHaveCSS('overflow-y', 'visible');
        await expect(page.getByTestId('betrayal-film-arrival')).toBeVisible({ timeout: 65000 });
        await expect(stage.locator('.crypt-lines')).toHaveCount(0);
        if (film === 'waking') await saveScreenshot(page, output + '/arrival.jpg', {waitMs: 550, prepare: false});
        await expect(stage).toHaveCount(0, { timeout: 10000 });
        await expect(page.getByTestId('betrayal-three-map-canvas')).toBeVisible({ timeout: 30000 });
    });
}

test('开场缓冲期间直接游玩，跳过不等待下载', async ({ page, context }) => {
    test.setTimeout(120000);
    await initBetrayalContext(context, { enableAudio: true });
    await warmBetrayalFrontend(context);
    await openBetrayalOnlineRoom(page, context, true);
    await waitForBetrayalPageReady(page);
    let release!: () => void;
    const waiting = new Promise<void>(resolve => { release = resolve; });
    await page.route('**/films/narrated/waking.mp4*', async route => {
        await waiting;
        await route.abort();
    });
    try {
        await page.getByTestId('betrayal-character-confirm').click();
        await page.getByTestId('betrayal-character-scenario-button').click();
        await page.getByTestId('betrayal-scenario-option-mummy-rampage').click();
        await page.getByTestId('betrayal-scenario-select-current').click();
        const stage = page.getByTestId('betrayal-start-scenario-opening-cinematic');
        await expect(stage.getByRole('status')).toBeVisible({ timeout: 45000 });
        await stage.getByRole('button', { name: '跳过，直接游玩' }).click();
        await expect(stage).toHaveCount(0);
        await expect(page.getByTestId('betrayal-action-endTurn')).toBeEnabled({ timeout: 30000 });
        await expect(page.locator('video')).toHaveCount(0);
    } finally {
        release();
    }
});
