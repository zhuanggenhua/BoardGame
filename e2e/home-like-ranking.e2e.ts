import { test, expect, initHome, login } from './helpers/homeAcceptance';

test('点赞后无时长游戏排在没有时长和点赞的游戏之前', async ({ page, accounts }) => {
    test.setTimeout(90_000);
    await initHome(page);
    await login(page, accounts.alice);
    const cards = page.locator('.platform-game-card');
    const liked = cards.filter({ has: page.getByRole('button', { name: '矩阵潜袭', exact: true }) });
    const unliked = cards.filter({ has: page.getByRole('button', { name: '世界秩序', exact: true }) });
    await expect(liked).toBeVisible();
    await expect(unliked).toBeVisible();
    const initialIds = await cards.evaluateAll(nodes => nodes.map(node => node.getAttribute('data-game-id')));
    expect(initialIds.indexOf('external-link-netrunner')).toBeGreaterThan(initialIds.indexOf('external-link-world-order'));
    await liked.hover();
    const likeButton = liked.getByRole('button', { name: '点赞：矩阵潜袭' });
    await expect(likeButton).toBeVisible();
    await likeButton.click();
    await expect(liked.getByRole('button', { name: '取消点赞：矩阵潜袭' })).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(async () => cards.evaluateAll(nodes => nodes.map(node => node.getAttribute('data-game-id'))))
        .toEqual(expect.arrayContaining(['external-link-netrunner', 'external-link-world-order']));
    await expect.poll(async () => cards.evaluateAll(nodes => {
        const ids = nodes.map(node => node.getAttribute('data-game-id'));
        return ids.indexOf('external-link-netrunner') < ids.indexOf('external-link-world-order');
    })).toBe(true);
});
