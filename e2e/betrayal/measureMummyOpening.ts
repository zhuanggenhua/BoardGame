import { expect, type Page } from '@playwright/test';

export async function measureMummyOpening(page: Page) {
    const film = page.locator('.waking video');
    await expect(film).toBeVisible();
    const profile = film.evaluate(async (video: HTMLVideoElement) => {
        const initial = performance.now() - video.currentTime * 1000;
        const tasks: number[][] = [];
        const observer = new PerformanceObserver(list => {
            for (const task of list.getEntries()) tasks.push([Math.round(task.startTime - initial), Math.round(task.duration)]);
        });
        observer.observe({ type: 'longtask' });
        const drops: number[][] = [];
        let last = 0, mounted = -1, loaded = -1;
        const sample = () => {
            const count = video.getVideoPlaybackQuality().droppedVideoFrames;
            const t = Math.round(video.currentTime * 1000);
            if (count !== last) drops.push([t, count - last]);
            last = count;
            if (mounted < 0 && document.querySelector('[data-preparing-table]')) mounted = t;
            if (loaded < 0 && document.querySelector('[data-visible-explorer-models="3"]')) loaded = t;
        };
        const timer = window.setInterval(sample, 50);
        while (!video.ended && video.isConnected && performance.now() - initial < 60000) {
            await new Promise(resolve => setTimeout(resolve, 100));
        }
        sample();
        observer.disconnect();
        clearInterval(timer);
        return {ended:video.ended, mounted, loaded, drops, tasks, total:video.getVideoPlaybackQuality().totalVideoFrames};
    });
    await expect.poll(() => film.evaluate((v: HTMLVideoElement) => v.ended), { timeout: 60000 }).toBe(true);
    const playback = await profile;
    console.log('PROLOGUE_PROFILE', JSON.stringify(playback));
    expect(playback.ended, '序章应在同一播放器中连续播完').toBe(true);
    return playback;
}
