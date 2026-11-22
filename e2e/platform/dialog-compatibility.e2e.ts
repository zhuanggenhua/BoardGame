import { test, expect } from '../framework';

test('旧浏览器缺少原生 showModal 时移动菜单仍可打开和关闭', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 414, height: 829 });
    await page.addInitScript(() => {
        Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value: undefined });
    });
    await page.goto('/?homeStyle=modern');
    const trigger = page.locator('.platform-menu-trigger');
    await expect(trigger).toBeVisible();
    await trigger.click();
    const dialog = page.locator('.platform-menu-dialog');
    await expect(dialog).toBeVisible();
    await expect(page.locator('.platform-menu-dialog + .backdrop')).toBeVisible();
    await expect(dialog.locator('.platform-menu-close')).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('dialog-compatibility.png'), animations: 'disabled' });
    await dialog.locator('.platform-menu-close').click();
    await expect(dialog).not.toBeVisible();
    await trigger.click();
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).not.toBeVisible();
    await trigger.click();
    await page.locator('.platform-menu-dialog + .backdrop').click({ position: { x: 5, y: 100 } });
    await expect(dialog).not.toBeVisible();
    await trigger.click();
    await expect(dialog).toBeVisible();
    await page.setViewportSize({ width: 1280, height: 829 });
    await expect(dialog).toHaveCount(0);
    await expect(page.locator('._dialog_overlay')).toHaveCount(0);
    await expect(page.locator('.backdrop')).toHaveCount(0);
});

test('旧浏览器打开创建房间弹窗并可返回游戏详情', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 414, height: 829 });
    await page.addInitScript(() => {
        Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value: undefined });
    });
    await page.goto('/?homeStyle=modern');
    await page.locator('[data-game-id="tictactoe"] .platform-game-open').click();
    const details = page.getByTestId('game-details-modal-root');
    await expect(details).toBeVisible();
    await details.getByRole('button', { name: '创建房间', exact: true }).click();
    const dialog = page.locator('.platform-room-dialog');
    await expect(dialog).toBeVisible();
    await page.getByTestId('create-room-name-input').fill('兼容性测试');
    await page.screenshot({ path: testInfo.outputPath('dialog-room-compatibility.png'), animations: 'disabled' });
    await page.getByTestId('create-room-cancel-button').click();
    await expect(dialog).not.toBeVisible();
    await expect(details).toBeVisible();
});
