import { openBetrayalOnlineRoom } from './betrayalOnlineEntry';
import { test, expect } from '@playwright/test';
import { initBetrayalContext, warmBetrayalFrontend, waitForBetrayalPageReady } from './betrayalTestHelpers';

test.use({ viewport: { width: 1024, height: 576 }, launchOptions: { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } });

test('AI 结算阅读与交回真人', async ({ page, context }) => {
    test.setTimeout(270000);
    await initBetrayalContext(context);
    await warmBetrayalFrontend(context);
    await openBetrayalOnlineRoom(page, context, true);
    await waitForBetrayalPageReady(page);
    const confirm = page.getByTestId('betrayal-character-confirm');
    await confirm.click();
    await page.getByTestId('betrayal-character-scenario-button').click();
    await page.getByTestId('betrayal-scenario-option-mummy-rampage').click();
    await page.getByTestId('betrayal-scenario-select-current').click();
    // An AI can be the last seat to start the scenario after the human confirms.
    const opening = page.getByTestId('betrayal-start-scenario-opening-stage');
    await expect(opening).toBeVisible({ timeout: 30000 });
    await expect.poll(() => opening.locator('video').evaluate((v: HTMLVideoElement) => v.currentTime),
        { timeout: 30000 }).toBeGreaterThan(0.25);
    await page.getByTestId('betrayal-start-scenario-opening-continue').click();
    const end = page.getByTestId('betrayal-action-endTurn');
    await expect(end).toBeEnabled({ timeout: 30000 });
    await page.getByTestId('betrayal-turn-intro-skip').waitFor({ state: 'hidden' });
    // Capture short-lived announcements even when click waits for a busy 3D frame.
    const announcements: string[] = [];
    page.on('console', message => {
        if (message.text().startsWith('AI playback:')) {
            console.log(message.text());
            announcements.push(message.text());
        }
    });
    await page.evaluate(() => {
        let previous = '';
        new MutationObserver(() => {
            const intro = document.querySelector('[data-testid="betrayal-turn-intro-skip"][data-opponent="true"]');
            const button = document.querySelector('[data-testid="betrayal-discovery-continue"],[data-testid="betrayal-roll-continue"]');
            const value = [intro?.textContent,button?.textContent,document.querySelector('[data-testid="betrayal-action-endTurn"]')?.textContent].join('/');
            if (value !== previous) console.info('AI playback:', Math.round(performance.now()), previous = value);
        }).observe(document.body, {childList:true,subtree:true,characterData:true});
    });
    await end.click();
    const result = page.getByRole('button', { name: '跳过结算', exact: true });
    await expect(result).toBeVisible({ timeout: 60000 });
    expect(announcements.some(text => /轮到/.test(text.split('/')[0]))).toBe(true);
    const start = Date.now();
    await page.waitForTimeout(2000);
    await expect(result).toBeEnabled();
    await result.click();
    expect(Date.now() - start).toBeLessThan(7900);
    await expect(result).toHaveCount(0, { timeout: 2000 });
    console.log('AI result visible until skip (ms)', Date.now() - start);
    await expect(end).toBeEnabled({ timeout: 150000 });
    await expect(result).toHaveCount(0);
});
