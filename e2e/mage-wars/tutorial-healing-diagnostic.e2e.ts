import { expect, test } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { initContext, waitForFrontendAssets } from '../helpers/common';
import { playTutorialOpening } from './helpers/tutorialOpening';

test('真实教程治疗动效逐帧诊断', async ({ context, page }, info) => {
    test.setTimeout(300_000);
    await page.setViewportSize({ width: 1920, height: 1080 });
    await initContext(context, { storageKey: 'mage-wars-healing-diagnostic', skipTutorial: false, locale: 'zh-CN', skipImageGate: false, blockCdnAssets: false });
    await page.goto('/play/mage-wars/tutorial', { waitUntil: 'domcontentloaded' });
    await waitForFrontendAssets(page, 45_000);
    const entry = page.getByTestId('tutorial-catalog-entry-mage-wars-basic');
    const board = page.getByTestId('mage-wars-board');
    await expect(board.or(entry).first()).toBeVisible({ timeout: 60_000 });
    if (await entry.isVisible()) await entry.click();
    await playTutorialOpening(page);
    const wolf = page.locator('[data-testid="mage-wars-zone-field-card"][data-object-id="mwobj-0-2819-1"]');
    await wolf.click();
    await page.getByTestId('mage-wars-selected-unit-guard').click();
    await expect(page.locator('[data-tutorial-step="heal-wolf"]')).toBeVisible();
    await page.locator('[data-tutorial-id="mw-prepared-card-3402"]').click();
    await page.evaluate(() => {
        const target = window as Window & { __mageHealingFrames?: unknown[] };
        target.__mageHealingFrames = [];
        const started = performance.now();
        const tick = () => {
            if (performance.now() - started > 20_000) return;
            const total = document.querySelector<HTMLElement>('[data-testid="mage-wars-fx-attack-dice-summary"]');
            const healing = document.querySelector<HTMLElement>('[data-testid="mage-wars-fx-healing-number"]');
            const prompt = document.querySelector<HTMLElement>('[data-testid="tutorial-overlay-card"]');
            if (total || healing) {
                const rect = (element: HTMLElement | null) => element?.getBoundingClientRect().toJSON() ?? null;
                target.__mageHealingFrames?.push({
                    time: performance.now() - started,
                    total: total?.textContent, totalOpacity: total ? getComputedStyle(total).opacity : null,
                    healing: healing?.textContent, healingOpacity: healing ? getComputedStyle(healing).opacity : null,
                    diceSettled: document.querySelectorAll('[data-testid="mage-wars-fx-attack-dice-content"] [data-roll-animation="settled"]').length,
                    healingRect: rect(healing), promptRect: rect(prompt),
                });
            }
            requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
    });
    await wolf.click();
    await expect(page.locator('[data-tutorial-step="healing-result"]')).toBeVisible({ timeout: 30_000 });
    const frames = await page.evaluate(() => (window as Window & { __mageHealingFrames?: Array<{
        total?: string; healing?: string; healingOpacity: string | null; diceSettled: number;
        healingRect: { left: number; right: number; top: number; bottom: number } | null;
        promptRect: { left: number; right: number; top: number; bottom: number } | null;
    }> }).__mageHealingFrames ?? []);
    await writeFile(info.outputPath('healing-frame-samples.json'), JSON.stringify(frames, null, 2));
    expect(frames.some((frame) => {
        const number = frame.healingRect;
        const prompt = frame.promptRect;
        return frame.total === '4' && frame.healing === '+3' && Number(frame.healingOpacity) > 0.7
            && frame.diceSettled === 5 && Boolean(number && prompt && (
                number.right <= prompt.left || number.left >= prompt.right
                || number.bottom <= prompt.top || number.top >= prompt.bottom
            ));
    }), '同一帧应可读取骰子合计与实际恢复，且提示不遮住恢复数字').toBe(true);
});
