import { expect, test } from '@playwright/test';
import {
    assertNoFatalFrontendErrors,
    attachPageDiagnostics,
} from '../helpers/common';
import {
    getBetrayalSceneFigurePoint,
    initBetrayalContext,
    saveScreenshot,
    waitForBetrayalPageReady,
    warmBetrayalFrontend,
} from './betrayalTestHelpers';

const EVIDENCE_DIR = 'evidence/manor-branches/current';

test.describe('山屋惊魂剧本卡候选选择', () => {
    for (const [id, title, art, relic] of [
        ['blood-from-a-stone', '顽石之血', 'cherubs', 'bloodFromStone'],
        ['upon-reflection', '镜中回望', 'mirror', 'uponReflection'],
        ['mummy-rampage', '木乃伊横行', 'crypt', 'scarab'],
    ]) test('真实入口选择' + title, async ({ page, context }) => {
        test.setTimeout(120000);
        await initBetrayalContext(context);
        const diagnostics = attachPageDiagnostics(page, 'betrayal-scenario-card-selection');

        await page.setViewportSize({ width: 1600, height: 900 });
        await warmBetrayalFrontend(context);
        await page.goto('/play/betrayal', { waitUntil: 'domcontentloaded' });
        await waitForBetrayalPageReady(page);

        await expect(page.getByTestId('betrayal-character-select-screen')).toBeVisible({ timeout: 30000 });
        await page
            .getByTestId('betrayal-character-selection-grid')
            .getByTestId('betrayal-character-card-jaden-jones')
            .click();
        await expect(page.getByTestId('betrayal-character-scenario-button')).toContainText('木乃伊横行');
        await expect(page.getByTestId('betrayal-scenario-confirmation-count')).toHaveText(/杰登/);

        if (id === 'upon-reflection') await saveScreenshot(page, EVIDENCE_DIR + '/庄园选角.png');
        await page.getByTestId('betrayal-character-scenario-button').click();
        await expect(page.getByTestId('betrayal-scenario-select-dialog')).toBeVisible();
        await expect(page.getByTestId('betrayal-scenario-select-dialog')).not.toContainText('翻阅候选剧本卡');
        await expect(page.getByTestId('betrayal-scenario-candidate-count')).toHaveText(/3 张候选/);
        await expect(page.getByTestId('betrayal-scenario-dialog-confirmation-count')).toHaveText(/杰登/);
        await expect(page.getByTestId('betrayal-scenario-candidate-list').locator('button')).toHaveCount(3);
        await expect(page.getByTestId('betrayal-scenario-option-mummy-rampage')).toContainText('木乃伊横行');
        await expect(page.getByTestId('betrayal-scenario-option-mummy-rampage')).toContainText('当前提议');
        await expect(page.getByTestId('betrayal-scenario-option-mummy-rampage')).toHaveAttribute('data-scenario-card-status', 'implemented');
        await expect(page.getByTestId('betrayal-character-select-screen')).toHaveCSS('background-image', /hall\.webp/);
        await page.getByTestId('betrayal-scenario-option-' + id).click();
        await expect(page.getByTestId('betrayal-scenario-option-' + id)).toHaveAttribute('aria-pressed', 'true');
        await expect(page.locator('.dossier-case')).toHaveCSS('background-image', new RegExp(art + '[.]webp'));
        await saveScreenshot(page, EVIDENCE_DIR + '/' + title + '选本.png');
        await page.getByTestId('betrayal-scenario-detail-toggle').click();
        await expect(page.getByTestId('betrayal-scenario-book')).toBeVisible();
        await saveScreenshot(page, EVIDENCE_DIR + '/' + title + '预览.png');
        await page.getByTestId('betrayal-scenario-reader-close').click();

        await expect(page.getByTestId('betrayal-scenario-option-' + id)).toHaveAttribute('aria-pressed','true');
        await page.getByTestId('betrayal-scenario-select-current').click();
        await expect(page.getByTestId('betrayal-scenario-select-dialog')).toBeHidden();
        const openingStage = page.getByTestId('betrayal-start-scenario-opening-stage');
        await expect(openingStage).toBeVisible({ timeout: 30000 });
        await expect(page.getByTestId('betrayal-start-scenario-opening-cinematic')).toBeVisible();
        await expect(page.getByTestId('betrayal-start-scenario-opening-cinematic')).toHaveAttribute('data-relic', relic);
        if (relic !== 'scarab') {
            const movie = openingStage.locator('video');
            await expect(movie).toHaveAttribute('src', new RegExp((id === 'upon-reflection' ? 'mirror' : 'stone') + '-awakens[.]mp4'));
            await expect.poll(() => movie.evaluate((v: HTMLVideoElement) => v.currentTime), { timeout: 15000 }).toBeGreaterThan(0.4);
            await saveScreenshot(page, EVIDENCE_DIR + '/' + title + '开场.png');
        }
        await page.getByTestId('betrayal-start-scenario-opening-continue').click();
        await expect(openingStage).toHaveCount(0);

        await expect(page.getByTestId('betrayal-board')).toBeVisible({ timeout: 30000 });
        await expect(page.getByTestId('betrayal-room-grid')).toBeVisible();
        await expect(page.getByTestId('betrayal-runtime-header-grid')).toContainText(/作祟前|Pre-Haunt/i);
        await saveScreenshot(page, EVIDENCE_DIR + '/' + title + '入场.png');

        if (id === 'upon-reflection') {
            const skip = page.getByTestId('betrayal-turn-intro-skip');
            if (await skip.isVisible()) await skip.click();
            const token = page.locator('button[data-scene-figure-id="player:0"]');
            await expect(token).toBeVisible({ timeout: 30000 });
            await expect.poll(async () => {
                const a = await getBetrayalSceneFigurePoint(token);
                await page.waitForTimeout(350);
                const b = await getBetrayalSceneFigurePoint(token);
                return Math.hypot(a.x - b.x, a.y - b.y);
            }).toBeLessThan(1);
            const point = await getBetrayalSceneFigurePoint(token);
            await page.mouse.click(point.x, point.y, { button: 'right' });
            await expect(page.getByTestId('betrayal-explorer-detail-close')).toBeVisible();
            await expect.poll(() => page.locator('.field-scene[data-person]').evaluate(el =>
                getComputedStyle(el, '::before').backgroundImage)).toContain('hall.webp');
            await page.evaluate(() => document.fonts.ready);
            await saveScreenshot(page, EVIDENCE_DIR + '/庄园探索者.png');
        }
        assertNoFatalFrontendErrors([{ label: 'betrayal-scenario-card-selection', diagnostics }]);
    });
});
