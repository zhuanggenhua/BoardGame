import { expect, type Page } from '@playwright/test';

export async function performWheelStep(page: Page, moveId: 'move-1-free' | 'move-2-one-opponent' | 'move-3-all-opponents'): Promise<void> {
    const target = page.getByTestId(`qidahen-wheel-move-target-${moveId}`);
    await expect(target).toBeVisible({ timeout: 15000 });
    const before = await page.evaluate(() => {
        const core = (window as any).__BG_TEST_HARNESS__.state.get().core;
        return { selected: core.selectedWheelMoveId, marker: document.querySelector('[data-testid="qidahen-wheel-current-marker"]')?.getAttribute('data-wheel-current-position') };
    });
    await target.click({ timeout: 15000 });
    if (moveId === 'move-2-one-opponent') {
        const opponent = page.locator('button[data-testid^="qidahen-wheel-opponent-"]').first();
        await expect(opponent).toBeVisible({ timeout: 10000 });
        await opponent.click();
        return;
    }
    await expect.poll(async () => page.evaluate(({ selected, marker, move }) => {
        const core = (window as any).__BG_TEST_HARNESS__.state.get().core;
        return document.querySelector('[data-testid="qidahen-wheel-current-marker"]')?.getAttribute('data-wheel-current-position') !== marker
            || selected !== move && core.selectedWheelMoveId === move;
    }, { ...before, move: moveId }), { timeout: 15000, message: '等待轮盘执行或选中步数' }).toBe(true);
    const markerAfter = await page.getByTestId('qidahen-wheel-current-marker').getAttribute('data-wheel-current-position');
    if (markerAfter === before.marker) {
        await target.click({ timeout: 15000 });
    }
}

export async function finishTurn(page: Page): Promise<void> {
    const finishSlot = page.getByTestId('qidahen-turn-option-finish-slot');
    await expect(finishSlot).toBeVisible({ timeout: 15000 });
    const currentPlayer = await page.evaluate(() => (window as any).__BG_TEST_HARNESS__.state.get().core.currentPlayer);
    await finishSlot.click();
    const skipHand = page.getByTestId('qidahen-turn-option-skip-hand');
    const declineBonus = page.getByTestId('qidahen-turn-option-decline-bonus');
    await expect.poll(async () => (await skipHand.isVisible()) || (await declineBonus.isVisible()) || await page.evaluate((previous) =>
        (window as any).__BG_TEST_HARNESS__.state.get().core.currentPlayer !== previous, currentPlayer),
    { timeout: 15000, message: '等待奖励选择、手牌阶段或回合交接' }).toBe(true).catch(async error => {
        const snapshot = await page.evaluate(() => ({
            core: (window as any).__BG_TEST_HARNESS__.state.get().core,
            buttons: Array.from(document.querySelectorAll('button')).filter(button => button.offsetWidth && button.offsetHeight)
                .map(button => ({ testId: button.getAttribute('data-testid'), text: button.textContent?.trim(), disabled: button.disabled })),
        }));
        console.log('[QIDAHEN_FINISH_TURN]', JSON.stringify(snapshot));
        throw error;
    });
    if (await declineBonus.isVisible()) {
        await declineBonus.click();
        await expect.poll(async () => (await skipHand.isVisible()) || await page.evaluate((previous) =>
            (window as any).__BG_TEST_HARNESS__.state.get().core.currentPlayer !== previous, currentPlayer),
        { timeout: 15000, message: '等待放弃奖励后的手牌阶段或回合交接' }).toBe(true);
    }
    if (await skipHand.isVisible()) await skipHand.click();
}
