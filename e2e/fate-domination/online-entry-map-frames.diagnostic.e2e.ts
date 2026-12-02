import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { initContext } from '../helpers/common';
import { chooseFateIdentity } from './identitySelection';

test.use({ viewport: { width: 1366, height: 768 }, video: 'on' });

test('真实在线房选角完成后连续记录地图入场', async ({ page, context }, testInfo) => {
    test.setTimeout(120_000);
    await initContext(context, { skipImageGate: false });
    await page.goto('/');
    await page.locator('[data-game-id="fate-domination"] .platform-game-open').first().click();
    await page.getByTestId('game-details-open-create-room').first().click();
    const room = page.getByTestId('create-room-modal').last();
    await room.getByRole('button', { name: '3人', exact: true }).click();
    await room.getByRole('button', { name: /^加入 AI/ }).click();
    await room.getByTestId('create-room-confirm-button').click();
    await page.waitForURL(/\/play\/fate-domination\/match\/[^/?]+\?playerID=0/);
    await chooseFateIdentity(page, 'master', 'm_iliya');
    await chooseFateIdentity(page, 'servant', 'servant-medusa');
    const frames = resolve('temp', 'fate-entry-frame-diagnostic', `${Date.now()}-${testInfo.workerIndex}`);
    await mkdir(frames, { recursive: true });
    await page.getByTestId('fate-domination-primary-action').click();
    const timeline: unknown[] = [];
    for (let index = 0; index < 24; index++) {
        const name = `${String(index + 1).padStart(2, '0')}.png`;
        await page.screenshot({ path: join(frames, name) });
        timeline.push(await page.evaluate((name) => {
            const host = document.querySelector('[data-testid="fate-pixi-map-canvas-host"]');
            const track = document.querySelector('[data-tutorial-id="fate-victory-track"]');
            const rect = (node: Element | null) => {
                const box = node?.getBoundingClientRect();
                return box ? { left: box.left, top: box.top, width: box.width, height: box.height } : null;
            };
            return { name, at: performance.now(), mapStatus: host?.getAttribute('data-map-resource-status'), track: rect(track), identity: Boolean(document.querySelector('.fd-identity-setup')) };
        }, name));
        await page.waitForTimeout(70);
    }
    await expect(page.getByTestId('fate-pixi-map-canvas-host')).toHaveAttribute('data-map-resource-status', 'ready');
    await writeFile(join(frames, 'timeline.json'), JSON.stringify(timeline, null, 2));
    console.log('[Fate 真实入场帧]', frames);
});
