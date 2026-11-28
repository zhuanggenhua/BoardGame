import { test, expect, initHome, login } from './helpers/homeAcceptance';

for (const mobile of [false, true]) {
    for (const authenticated of [false, true]) {
        const label = `${mobile ? '手机' : '桌面'}-${authenticated ? '账户' : '访客'}`;
        test(`${label}仅显示现代首页，旧偏好和旧链接不能切换`, async ({ browser, accounts }, info) => {
            const context = await browser.newContext({ baseURL: info.project.use.baseURL, viewport: mobile ? { width: 375, height: 812 } : { width: 1920, height: 1080 }, isMobile: mobile, hasTouch: mobile });
            try {
                await context.addInitScript(() => localStorage.setItem('bg_home_entry_style', 'classic'));
                const page = await context.newPage();
                await initHome(page);
                if (authenticated) await login(page, accounts.alice);
                await page.locator('[data-fab-id="settings"]').click();
                await expect(page.getByTestId('fab-panel-settings').getByRole('slider')).toHaveCount(2);
                await expect(page.getByTestId('home-style-classic')).toHaveCount(0);
                await page.goto('/?homeStyle=classic');
                await expect(page.locator('html')).toHaveAttribute('data-home-entry-style', 'modern');
                await expect(page.getByTestId('classic-home-surface')).toHaveCount(0);
                await page.reload();
                await expect(page.locator('html')).toHaveAttribute('data-home-entry-style', 'modern');
            } finally { await context.close(); }
        });
    }
}
