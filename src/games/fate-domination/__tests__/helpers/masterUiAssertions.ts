import { expect, type Page } from '@playwright/test';

/** 对本批御主控件执行用户指定的跨层去重与可操作对象遮挡校验。 */
export async function assertMasterUiDedup(page: Page) {
    // 采集前移开指针，避免临时悬停预览掩盖常驻对象；正式检视层仍保留。
    await page.mouse.move(0, 0);
    await expect(page.locator('.fd-inspection-hover')).toBeHidden();
    await expect(page.locator('.fd-item-name, .fd-creator-tier')).toHaveCount(0);
    for (const bar of await page.locator('.fd-context-action-bar').all()) {
        await expect(bar.locator('[role="status"]')).toHaveCount(1);
        await expect(bar.locator('[role="status"] strong')).toHaveCount(0);
        await expect(bar.locator('[role="status"]')).not.toContainText(/固有时制御|四倍速|宝石：|水银剑：|战后汲魔/);
    }
    for (const button of await page.locator('.fd-rin-gem-options button').all()) {
        await expect(button).not.toHaveText(/^宝石[：:]/);
    }
    for (const header of await page.locator('.fd-master-choice header').all()) {
        await expect(header).not.toContainText(/当前魔力|魔力\s*(?:\d|∞)|战果\s*\d/);
    }
    const collisions = await page.evaluate(() => {
        const failures: string[] = [];
        const check = (control: string, targets: string) => {
            for (const a of document.querySelectorAll(control)) {
                const box = a.getBoundingClientRect();
                if (!box.width || !box.height) continue;
                if (box.left < 0 || box.top < 0 || box.right > innerWidth || box.bottom > innerHeight) failures.push(`${control}:越界`);
                for (const b of document.querySelectorAll(targets)) {
                    const target = b.getBoundingClientRect();
                    if (target.width && target.height && Math.min(box.right, target.right) > Math.max(box.left, target.left) && Math.min(box.bottom, target.bottom) > Math.max(box.top, target.top)) {
                        failures.push(`${control} × ${targets} (${b.getAttribute('data-card-id') ?? b.className})`);
                    }
                }
            }
        };
        check('.fd-rin-gems > .fd-resource-trigger', '.fd-self-objects, .fd-runtime-hand-grid [data-card-id]');
        check('.fd-tokiomi-list', '.fd-tokiomi-items .fd-resource-trigger');
        check('.fd-first-player-icon', '.fd-runtime-avatar, .fd-seat-name, .fd-seat-power, .fd-self-copy');
        check('.fd-focus-card, .fd-rin-gem-card', '.fd-decisions, .fd-rin-gem-options');
        check('.fd-creator-panel', '.fd-self-objects, .fd-played-cards [data-card-id], .fd-runtime-seat-row');
        check('.fd-context-action-bar', '.fd-played-cards [data-card-id]');
        for (const capsule of document.querySelectorAll('.fd-sakura-status')) {
            const tops = Array.from(capsule.children, child => child.getBoundingClientRect().top);
            if (tops.length > 1 && Math.max(...tops) - Math.min(...tops) > 1) failures.push('樱双状态胶囊换行');
        }
        return failures;
    });
    expect(collisions, '御主控件必须完整可见，且不遮挡牌堆、令咒、手牌与已出牌').toEqual([]);
}
