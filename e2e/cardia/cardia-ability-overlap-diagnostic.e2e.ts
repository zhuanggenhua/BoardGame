import { test, expect } from '../framework';
import { setupCardiaTestScenario } from '../helpers/cardia';

test('能力阶段多手牌遮挡诊断', async ({ browser }, testInfo) => {
    test.setTimeout(120000);
    const setup = await setupCardiaTestScenario(browser, {
        phase: 'play',
        player1: { hand: ['deck_i_card_08', 'deck_i_card_16', 'deck_i_card_15', 'deck_i_card_02', 'deck_i_card_13', 'deck_i_card_03'], deck: ['deck_i_card_04'], playedCards: [{ defId: 'deck_i_card_07', encounterIndex: 0 }, { defId: 'deck_i_card_06', encounterIndex: 1 }] },
        player2: { hand: ['deck_i_card_14', 'deck_i_card_09', 'deck_i_card_11', 'deck_i_card_05'], deck: ['deck_i_card_04'], playedCards: [{ defId: 'deck_i_card_10', encounterIndex: 0 }, { defId: 'deck_i_card_12', encounterIndex: 1 }] },
    });
    try {
        const p1 = setup.player1Page;
        const p2 = setup.player2Page;
        const cdp = await p1.context().newCDPSession(p1);
        await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
        await Promise.all([p1.setViewportSize({ width: 640, height: 288 }), p2.setViewportSize({ width: 640, height: 288 })]);
        await p1.reload();
        const card1 = p1.locator('[data-testid="cardia-hand-area"] [data-testid^="card-"]').first();
        const card2 = p2.locator('[data-testid="cardia-hand-area"] [data-testid^="card-"]').first();
        const box = await card1.boundingBox();
        if (!box) throw new Error('手牌不可见');
        for (let i = 0; i < 2; i++) {
            await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }] });
            await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        }
        await card2.click();
        const ability = p1.getByTestId('cardia-activate-ability-btn');
        await expect(ability).toBeVisible({ timeout: 15000 });
        await p1.screenshot({ path: testInfo.outputPath('ability-mobile.png') });
        for (const [width, height] of [[936, 432], [1920, 1080]] as const) {
            await p1.setViewportSize({ width, height });
            await expect(ability).toBeVisible();
            await p1.screenshot({ path: testInfo.outputPath(`ability-${width}.png`) });
            expect(await ability.evaluate(button => {
                const rect = button.getBoundingClientRect();
                const element = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
                return element === button || button.contains(element);
            })).toBe(true);
        }
        await p1.setViewportSize({ width: 640, height: 288 });
        const remainingCard = p1.locator('[data-testid="cardia-hand-area"] [data-testid^="card-"]').first();
        await expect(remainingCard).toBeVisible({ timeout: 10000 });
        const remainingBox = await remainingCard.boundingBox();
        if (!remainingBox) throw new Error('剩余手牌不可见');
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: remainingBox.x + remainingBox.width / 2, y: remainingBox.y + remainingBox.height / 2 }] });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await p1.screenshot({ path: testInfo.outputPath('ability-focused.png') });
        for (const button of [ability, p1.getByTestId('cardia-skip-ability-btn')]) {
            expect(await button.evaluate(button => {
                const rect = button.getBoundingClientRect();
                const element = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
                return element === button || button.contains(element);
            })).toBe(true);
        }
        await ability.click({ timeout: 5000 });
        await expect(ability).not.toBeVisible({ timeout: 10000 });
    } finally {
        await setup.cleanup();
    }
});
