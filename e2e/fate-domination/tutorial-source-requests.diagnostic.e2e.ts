import { expect, test } from '@playwright/test';
import { initContext } from '../helpers/common';

test('教程正式入口记录初始化期间实际后端请求', async ({ page, context, baseURL }) => {
    test.setTimeout(90_000);
    const requests: Array<{ method: string; url: string; resourceType: string }> = [];
    context.on('request', request => {
        const url = new URL(request.url());
        if (['fetch', 'xhr', 'websocket'].includes(request.resourceType())
            && !url.pathname.startsWith('/assets/') && !url.pathname.startsWith('/locales/')) {
            requests.push({ method: request.method(), url: `${url.origin}${url.pathname}`, resourceType: request.resourceType() });
        }
    });
    await initContext(context, { skipImageGate: false, skipTutorial: false });
    await page.goto(`${baseURL}/play/fate-domination/tutorial`, { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('tutorial-overlay-card')).toBeVisible({ timeout: 45_000 });
    await page.waitForFunction(() => (window as any).__BG_TEST_HARNESS__?.state?.isRegistered?.());
    console.log('[Fate 教程入口后端请求诊断]', JSON.stringify(requests));
});
