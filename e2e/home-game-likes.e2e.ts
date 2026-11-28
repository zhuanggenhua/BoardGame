import { test, expect, initHome, login } from './helpers/homeAcceptance';

test('点赞需要登录，登录后数量和状态在刷新后保留', async ({ page, accounts }) => {
    await initHome(page);
    const card = page.locator('[data-game-id="tictactoe"]');
    await card.hover();
    await card.getByRole('button', { name: '点赞：井字棋' }).click();
    await expect(page.getByTestId('auth-login-account-input')).toBeVisible();
    await page.getByRole('button', { name: '关闭登录窗口' }).click();
    await login(page, accounts.alice);
    await card.hover();
    await card.getByRole('button', { name: '点赞：井字棋' }).click();
    await expect(card.getByRole('button', { name: '取消点赞：井字棋' })).toHaveAttribute('aria-pressed', 'true');
    await expect(card.locator('.platform-game-like-count')).toHaveText('1');
    await page.reload();
    await card.hover();
    await expect(card.getByRole('button', { name: '取消点赞：井字棋' })).toBeVisible();
    await expect(card.locator('.platform-game-like-count')).toHaveText('1');
    await card.getByRole('button', { name: '取消点赞：井字棋' }).click();
    await expect(card.locator('.platform-game-like-count')).toHaveText('0');
});

test('手机端两列卡片的点赞按钮均可见且不会超出屏幕', async ({ browser }, info) => {
    const context = await browser.newContext({ baseURL: info.project.use.baseURL, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    try {
        const page = await context.newPage();
        await initHome(page);
        const buttons = page.locator('.platform-game-grid .platform-game-like');
        for (let index = 0; index < 2; index++) {
            const button = buttons.nth(index);
            await expect(button).toBeVisible();
            const bounds = await button.boundingBox();
            expect(bounds).not.toBeNull();
            expect(bounds!.x).toBeGreaterThanOrEqual(0);
            expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(390);
            const group = await page.locator('.platform-game-grid .platform-game-like-wrap').nth(index).boundingBox();
            expect(group!.x + group!.width).toBeLessThanOrEqual(390);
        }
        await buttons.nth(1).tap();
        await expect(page.getByTestId('auth-login-account-input')).toBeVisible();
    } finally { await context.close(); }
});
