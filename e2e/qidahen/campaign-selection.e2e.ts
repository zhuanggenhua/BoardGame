import { test, expect } from '@playwright/test';
import { join } from 'node:path';
import { boundaryPixels } from './campaignSelectionPixels';
import { setChineseLocale, disableAudio, attachPageDiagnostics, assertNoFatalFrontendErrors } from '../helpers/common';
import { campaignTutorialActions } from './campaignTutorialActions';

test.use({ launchOptions: { args: process.platform === 'win32' ? ['--enable-gpu', '--use-angle=d3d11'] : [] } });

for (const [width, height] of [[1600, 900], [915, 412], [740, 360]]) test.describe(width + 'px', () => {
    const mobile = width < 1000;
    test.use({ viewport: { width, height }, hasTouch: mobile, isMobile: mobile });
    test('军屯地区在势力、山川、撤选间保持可辨', async ({ page }, info) => {
        test.setTimeout(240000);
        await setChineseLocale(page);
        await disableAudio(page);
        const diagnostics = attachPageDiagnostics(page);
        const { step, next, move, option, region, ui, click, press } = campaignTutorialActions(page, mobile);
        await page.goto('/play/qidahen/tutorial/basic-opening', { waitUntil: 'domcontentloaded' });
        await step('frontier-goal');
        await next();
        await step('frontier-target');
        await next();
        await move();
        await option('military-farm');
        const label = page.locator('[data-qh-label="city-region-15"]');
        const verify = async (name: string, selected: boolean) => {
            await expect(label).toHaveAttribute('data-order', selected ? 'selected' : 'candidate');
            if (!mobile) await page.mouse.move(2, 2);
            await expect.poll(async () => {
                const root = process.env.CODEX_ARTIFACT_DIR;
                const path = root ? join(root, 'selection', String(width), name + '.png') : info.outputPath(name + '.png');
                const image = await page.screenshot({ path });
                const green = await boundaryPixels(image, [56, 245, 217]);
                const white = await boundaryPixels(image, [245, 255, 255]);
                return { green: green > 24, white: white > 55 };
            }, { timeout: 20000 }).toEqual({ green: true, white: selected });
        };
        await verify('candidate', false);
        if (!mobile) {
            const b = (await label.boundingBox())!;
            await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
            await expect(ui('campaign-relief')).toHaveAttribute('data-highlight-region', 'city-region-15');
        }
        await region('15');
        await verify('selected', true);
        await expect(label).toHaveText('辽北');
        await expect(ui('turn-choice')).toHaveText(/^\s*撤选\s*军屯\s*$/);
        await expect(page.getByTestId('tutorial-overlay-content')).not.toContainText(/点辽北|确认/);
        await expect.poll(async () => {
            const a = await ui('turn-confirm').boundingBox();
            const b = await page.getByTestId('tutorial-overlay-card').boundingBox();
            return a && b && (a.x + a.width <= b.x || b.x + b.width <= a.x ||
                a.y + a.height <= b.y || b.y + b.height <= a.y);
        }).toBe(true);
        await click('view-terrain');
        await verify('terrain', true);
        await press(page.getByRole('button', { name: '清除选择' }));
        await verify('cleared', false);
        await expect(ui('turn-confirm')).toHaveCount(0);
        await region('15-liaodong');
        await expect(page.locator('[data-qh-label="city-region-15-liaodong"]')).toHaveAttribute('data-order', 'selected');
        await expect(label).toHaveAttribute('data-order', 'candidate');
        await expect(ui('turn-confirm')).toHaveAccessibleName(/军屯.*辽东/);
        const switched = process.env.CODEX_ARTIFACT_DIR;
        await page.screenshot({ path: switched ? join(switched, 'selection', String(width), 'changed.png') : info.outputPath('changed.png') });
        await click('turn-confirm');
        await expect(ui('turn-option-reclaim')).toBeVisible();
        await expect(page.locator('.qh-place[data-order=selected]')).toHaveCount(0);
        await option('reclaim');
        // 辽北已达人口上限，开垦只能选择本次实际可用地区。
        await expect(label).not.toHaveAttribute('data-order', 'candidate');
        await region('15');
        await expect(page.locator('.qh-place[data-order=selected]')).toHaveCount(0);
        await expect(page.locator('[data-qh-label="city-region-19-liaoxi"]')).toHaveAttribute('data-order','candidate');
        await region('19-liaoxi');
        await region('15-liaodong');
        await expect(page.locator('.qh-place[data-order=selected]')).toHaveCount(2);
        await expect(ui('map-selected-region-name')).toHaveCount(0);
        await expect(ui('turn-choice').getByRole('status')).toHaveText('2 / 5');
        await page.screenshot({ path: switched ? join(switched, 'selection', String(width), 'multi.png') : info.outputPath('multi.png') });
        assertNoFatalFrontendErrors([{ label: '地区高亮', diagnostics }]);
    });
});
