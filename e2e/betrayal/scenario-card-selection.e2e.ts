import { expect, test } from '@playwright/test';
import {
    assertNoFatalFrontendErrors,
    attachPageDiagnostics,
} from '../helpers/common';
import {
    initBetrayalContext,
    saveScreenshot,
    waitForBetrayalPageReady,
    warmBetrayalFrontend,
} from './betrayalTestHelpers';

const EVIDENCE_DIR = 'evidence/betrayal-core-interactions/scenario-card-selection';
const CANDIDATES_SCREENSHOT = `${EVIDENCE_DIR}/01-木乃伊横行.jpg`;
const BOOK_SCREENSHOT = `${EVIDENCE_DIR}/02-阅读剧本.jpg`;
const STARTED_RUNTIME_SCREENSHOT = `${EVIDENCE_DIR}/03-确认木乃伊横行后进入牌桌.jpg`;

test.describe('山屋惊魂剧本卡候选选择', () => {
    test('真实入口必须先确认唯一开放的木乃伊横行', async ({ page, context }) => {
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

        await page.getByTestId('betrayal-character-scenario-button').click();
        await expect(page.getByTestId('betrayal-scenario-select-dialog')).toBeVisible();
        await expect(page.getByTestId('betrayal-scenario-select-dialog')).not.toContainText('翻阅候选剧本卡');
        await expect(page.getByTestId('betrayal-scenario-candidate-count')).toHaveText(/1 张候选/);
        await expect(page.getByTestId('betrayal-scenario-dialog-confirmation-count')).toHaveText(/杰登/);
        await expect(page.getByTestId('betrayal-scenario-candidate-list').locator('button')).toHaveCount(1);
        await expect(page.getByTestId('betrayal-scenario-option-mummy-rampage')).toContainText('木乃伊横行');
        await expect(page.getByTestId('betrayal-scenario-option-mummy-rampage')).toContainText('当前提议');
        await expect(page.getByTestId('betrayal-scenario-option-mummy-rampage')).toHaveAttribute('data-scenario-card-status', 'implemented');
        await saveScreenshot(page, CANDIDATES_SCREENSHOT);
        await page.getByTestId('betrayal-scenario-detail-toggle').click();
        await expect(page.getByTestId('betrayal-scenario-book')).toBeVisible();
        await saveScreenshot(page, BOOK_SCREENSHOT);
        await page.getByTestId('betrayal-scenario-reader-close').click();

        await page.getByTestId('betrayal-scenario-option-mummy-rampage').click();
        await page.getByTestId('betrayal-scenario-select-current').click();
        await expect(page.getByTestId('betrayal-scenario-select-dialog')).toBeHidden();
        const openingStage = page.getByTestId('betrayal-start-scenario-opening-stage');
        await expect(openingStage).toBeVisible({ timeout: 30000 });
        await expect(page.getByTestId('betrayal-start-scenario-opening-cinematic')).toBeVisible();
        await page.getByTestId('betrayal-start-scenario-opening-continue').click();
        await expect(openingStage).toHaveCount(0);

        await expect(page.getByTestId('betrayal-board')).toBeVisible({ timeout: 30000 });
        await expect(page.getByTestId('betrayal-room-grid')).toBeVisible();
        await expect(page.getByTestId('betrayal-runtime-header-grid')).toContainText(/作祟前|Pre-Haunt/i);
        await saveScreenshot(page, STARTED_RUNTIME_SCREENSHOT);

        assertNoFatalFrontendErrors([{ label: 'betrayal-scenario-card-selection', diagnostics }]);
    });
});
