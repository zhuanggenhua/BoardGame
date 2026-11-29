import { test, expect, initHome, capture, record } from './helpers/homeAcceptance';

const REMOVED_PORTALS = [
    'external-link-ihaf',
    'external-link-bghall',
    'external-link-boardgogo',
    'external-link-skfriends',
    'external-link-boardverse',
    'external-link-boardol',
];

async function settleSlowExternalImages(page: import('@playwright/test').Page, maxWaitMs = 5_000) {
    const deadline = Date.now() + maxWaitMs;
    while (Date.now() < deadline) {
        const allComplete = await page.evaluate(() =>
            Array.from(document.querySelectorAll<HTMLImageElement>('.platform-game-card img, .platform-details-cover img'))
                .every(img => img.complete),
        );
        if (allComplete) return;
        await page.waitForTimeout(250);
    }
    await page.evaluate(() => {
        for (const img of document.querySelectorAll<HTMLImageElement>('.platform-game-card img, .platform-details-cover img')) {
            if (!img.complete) {
                img.dispatchEvent(new Event('error'));
            }
        }
    });
}

for (const mobile of [false, true]) {
    const tag = mobile ? '手机' : '桌面';
    test(`${tag}外部游戏弹窗、独立快速跳转与防误内嵌验收`, async ({ browser }, info) => {
        info.setTimeout(150_000);
        const context = await browser.newContext({
            baseURL: info.project.use.baseURL,
            viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
            hasTouch: mobile,
            isMobile: mobile,
        });
        try {
            const page = await context.newPage();
            await initHome(page);

            // 1. 第三方大厅/网页合集不再出现在首页目录中，卡片外层不挂评价图标，且平台自有游戏优先排在外部游戏之前；截取完整首页目录
            for (const portalId of REMOVED_PORTALS) {
                await expect(page.locator(`[data-game-id="${portalId}"]`)).toHaveCount(0);
            }
            await expect(page.locator('.platform-game-reviews')).toHaveCount(0);
            const orderedIds = await page.locator('.platform-game-card').evaluateAll(nodes => nodes.map(node => node.getAttribute('data-game-id') ?? ''));
            const firstExternalIndex = orderedIds.findIndex(id => id.startsWith('external-'));
            const lastBuiltinIndex = orderedIds.reduce((last, id, idx) => (!id.startsWith('external-') ? idx : last), -1);
            expect(lastBuiltinIndex).toBeGreaterThanOrEqual(0);
            expect(firstExternalIndex).toBeGreaterThan(lastBuiltinIndex);
            await settleSlowExternalImages(page);
            await capture(page, `${tag}-首页目录与卡片常态`);

            // 2. 筛选外部游戏「天合小队」，检查 PC 悬浮显露 / 手机常驻显露与无遮挡几何
            const search = page.getByRole('searchbox', { name: '搜索游戏' }).filter({ visible: true });
            await search.fill('天合小队');
            const card = page.locator('[data-game-id="external-link-sky-team"]');
            await expect(card).toBeVisible();

            const quickJump = card.getByTestId('quick-jump-external-link-sky-team');
            await expect(quickJump).toHaveAttribute('href', 'https://ihaf.ai/games/sky-team');
            await expect(quickJump).toHaveAttribute('target', '_blank');

            let geometry: Record<string, number | boolean>;
            if (!mobile) {
                // PC 未悬浮时，快速跳转按钮保持隐藏，卡片整洁
                await expect(quickJump).toBeHidden();
                await card.locator('.platform-game-open').hover();
                await expect.poll(() => card.locator('.platform-game-veil').evaluate(node => getComputedStyle(node).opacity)).toBe('1');
                await expect(quickJump).toBeVisible();
                await expect(quickJump).toHaveText(/快速跳转/);
                geometry = await card.evaluate(node => {
                    const veilP = node.querySelector('.platform-game-veil p')?.getBoundingClientRect();
                    const jump = node.querySelector('.platform-game-quick-jump')!.getBoundingClientRect();
                    return {
                        jumpHeight: jump.height,
                        veilBottom: veilP?.bottom ?? 0,
                        jumpTop: jump.top,
                        gapOk: !veilP || veilP.bottom <= jump.top + 1,
                    };
                });
                expect(geometry.jumpHeight).toBeGreaterThanOrEqual(38);
                expect(geometry.gapOk).toBe(true);
                await settleSlowExternalImages(page, 3_500);
                await capture(page, `${tag}-悬浮卡片显露快速跳转按钮`);
            } else {
                await expect(quickJump).toBeVisible();
                await expect(quickJump).toHaveText(/快速跳转/);
                geometry = await card.evaluate(node => {
                    const copy = node.querySelector('.platform-game-copy')!.getBoundingClientRect();
                    const jump = node.querySelector('.platform-game-quick-jump')!.getBoundingClientRect();
                    return {
                        jumpHeight: jump.height,
                        copyBottom: copy.bottom,
                        jumpTop: jump.top,
                        gapOk: copy.bottom <= jump.top + 1,
                    };
                });
                expect(geometry.jumpHeight).toBeGreaterThanOrEqual(44);
                expect(geometry.gapOk).toBe(true);
            }

            // 3. 点击独立「快速跳转」打开新标签页，同时截图跳转后的目标页与仍停留在首页的原标签页
            await context.route('https://ihaf.ai/**', route => route.fulfill({
                status: 200,
                contentType: 'text/html; charset=utf-8',
                body: '<!doctype html><html lang="zh"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>天合小队 · 原站</title></head><body style="margin:0;min-height:100vh;background:#111827;color:#f9fafb;font-family:sans-serif;display:grid;place-items:center;padding:24px"><main style="max-width:480px;text-align:center;border:2px solid #d5ff00;padding:28px;background:#1f2937"><p style="margin:0 0 8px;color:#d5ff00;font-weight:700">第三方网站独立标签页</p><h1 style="margin:0 0 12px">天合小队（原站测试页）</h1><p style="margin:0;color:#d1d5db">原网站登录、注册与路由在新标签页独立运行；关闭或切回即可回到易桌游首页。</p></main></body></html>',
            }));
            const popupPromise = page.waitForEvent('popup');
            if (mobile) {
                await quickJump.tap();
            } else {
                await quickJump.click();
            }
            const popup = await popupPromise;
            await popup.waitForLoadState('domcontentloaded');
            expect(popup.url()).toBe('https://ihaf.ai/games/sky-team');
            await expect(popup.getByRole('heading', { name: '天合小队（原站测试页）' })).toBeVisible();
            await capture(popup, `${tag}-点击快速跳转打开新标签页`);
            await popup.close();

            if (!mobile) {
                await page.mouse.move(1, 1);
            }
            expect(new URL(page.url()).pathname).toBe('/');
            await expect(page.getByTestId('game-details-modal-root')).toHaveCount(0);
            await capture(page, `${tag}-跳转后原首页仍保留可回退`);

            // 4. 点击卡片主区域弹出详情弹窗（不自动走 iframe 内嵌）
            const openBtn = card.locator('.platform-game-open');
            if (mobile) await openBtn.tap(); else await openBtn.click();
            const modal = page.getByTestId('game-details-modal-root');
            await expect(modal).toBeVisible();
            await expect(modal.getByRole('heading', { name: '天合小队' })).toBeVisible();
            await expect(modal.locator('iframe')).toHaveCount(0);
            await expect(modal.getByTestId('game-details-tab-about')).toHaveCount(0);
            await expect(modal.getByTestId('game-details-tab-changelog')).toBeVisible();
            await expect(modal.getByTestId('game-details-tab-reviews')).toBeVisible();
            await expect(modal.locator('.platform-details-notice')).toContainText('第三方网站独立托管');
            await expect(modal.getByTestId('external-game-open-site')).toHaveAttribute('href', 'https://ihaf.ai/games/sky-team');
            await expect(modal.getByTestId('external-game-open-site')).toHaveAttribute('target', '_blank');
            const modalFavBox = await modal.locator('.platform-details-favorite').boundingBox();
            const modalLikeBox = await modal.locator('.platform-details-like').boundingBox();
            const modalCloseBox = await modal.getByTestId('game-details-close-button').boundingBox();
            const modalDescBox = await modal.getByTestId('game-details-description').boundingBox();
            const modalAuthorInHeading = modal.locator('.platform-details-heading .platform-details-author');
            await expect(modalAuthorInHeading).toBeVisible();
            expect(modalFavBox).not.toBeNull();
            expect(modalLikeBox).not.toBeNull();
            expect(modalCloseBox).not.toBeNull();
            expect(modalDescBox).not.toBeNull();
            expect(Math.abs(modalFavBox!.x - modalCloseBox!.x)).toBeLessThanOrEqual(2);
            expect(modalFavBox!.y).toBeGreaterThanOrEqual(modalCloseBox!.y + modalCloseBox!.height);
            expect(Math.abs(modalLikeBox!.x - modalFavBox!.x)).toBeLessThanOrEqual(2);
            expect(modalLikeBox!.y).toBeGreaterThanOrEqual(modalFavBox!.y + modalFavBox!.height);
            expect(modalDescBox!.x + modalDescBox!.width).toBeLessThanOrEqual(modalFavBox!.x + 1);
            await settleSlowExternalImages(page, 3_500);
            await capture(page, `${tag}-点击卡片弹出详情弹窗`);

            // 弹窗内评价 Tab 正常对接展示
            await modal.getByTestId('game-details-tab-reviews').click();
            await expect(modal.locator('.platform-review-summary')).toBeVisible();

            await page.getByTestId('game-details-close-button').click();
            await expect(modal).toHaveCount(0);

            // 5. 直接访问 /external/:gameId?direct=1 不会跳出本站造成回退死循环，而是安全回到详情弹窗
            await page.goto('/external/external-link-sky-team?direct=1');
            await expect(page).toHaveURL(/\/\?game=external-link-sky-team/);
            await expect(page.getByTestId('game-details-modal-root')).toHaveCount(1);
            await expect(page.getByRole('dialog', { name: '天合小队' })).toBeVisible();
            await expect(page.locator('iframe')).toHaveCount(0);

            // 6. 对照自有游戏「王权骰铸」弹窗：仅推荐 2 人高亮、作者紧接在人数右侧、点赞位于收藏正下方
            await page.getByTestId('game-details-close-button').click();
            await expect(page.getByTestId('game-details-modal-root')).toHaveCount(0);
            await search.fill('');
            const dicethroneBtn = page.locator('[data-game-id="dicethrone"] .platform-game-open');
            if (mobile) await dicethroneBtn.tap(); else await dicethroneBtn.click();
            const builtinModal = page.getByRole('dialog', { name: '王权骰铸' });
            await expect(builtinModal).toBeVisible();
            const bestTexts = await builtinModal.locator('.platform-details-players .is-best').allInnerTexts();
            expect(bestTexts).toEqual(['2']);
            const bClose = await builtinModal.getByTestId('game-details-close-button').boundingBox();
            const bFav = await builtinModal.locator('.platform-details-favorite').boundingBox();
            const bLike = await builtinModal.locator('.platform-details-like').boundingBox();
            const bPrimary = await builtinModal.locator('.platform-details-primary').boundingBox();
            expect(Math.abs(bFav!.x - bClose!.x)).toBeLessThanOrEqual(2);
            expect(bFav!.y).toBeGreaterThanOrEqual(bClose!.y + bClose!.height);
            expect(Math.abs(bLike!.x - bFav!.x)).toBeLessThanOrEqual(2);
            expect(bLike!.y).toBeGreaterThanOrEqual(bFav!.y + bFav!.height);
            if (!mobile) {
                const playersBox = await builtinModal.locator('.platform-details-players').boundingBox();
                const authorBox = await builtinModal.locator('.platform-details-heading .platform-details-author').boundingBox();
                expect(authorBox!.x).toBeGreaterThanOrEqual(playersBox!.x + playersBox!.width);
            } else {
                const primaryBtnBox = await builtinModal.locator('.platform-details-primary button').first().boundingBox();
                expect(primaryBtnBox!.x + primaryBtnBox!.width).toBeLessThanOrEqual(bLike!.x + 1);
                expect(bPrimary!.y).toBeGreaterThanOrEqual(0);
            }
            await settleSlowExternalImages(page, 3_500);
            await capture(page, `${tag}-自有游戏弹窗收藏点赞与作者位置`);

            await record(`${tag}-外部游戏交互收口`, { geometry, popupVerified: true, modalVerified: true, noEmbedRedirectTrap: true });
        } finally {
            await context.close();
        }
    });
}
