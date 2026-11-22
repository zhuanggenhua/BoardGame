import { test, expect } from '../framework';

test('本地人翻出的三张牌没有本地人时仍展示并正确重排', async ({ game, page }) => {
    await game.openTestGame('smashup', { skipInitialization: true }, 20000);
    await game.setupScene({ gameId:'smashup',
        player0:{ factions:['innsmouth','shield'], hand:[{uid:'feedback-local',defId:'innsmouth_the_locals',type:'minion'}], deck:[
            {uid:'fixture-deep',defId:'innsmouth_the_deep_ones',type:'action'},
            {uid:'fixture-ground',defId:'shield_proving_ground',type:'action'},
            {uid:'fixture-coulson',defId:'shield_phil_coulson',type:'minion'},
        ] }, player1:{factions:['pirates','ninjas']},
        bases:[{defId:'base_the_homeworld',minions:[]},{defId:'base_tar_pits',minions:[]},{defId:'base_the_mines',minions:[]}], currentPlayer:'0',phase:'playCards' });
    await expect(page.locator('[data-card-uid="feedback-local"]').first()).toBeVisible();
    await page.locator('[data-card-uid="feedback-local"]').first().click();
    await page.locator('[data-base-index="0"]').first().click();
    await expect(page.getByTestId('reveal-overlay')).toBeVisible();
    await expect(page.getByTestId('reveal-overlay').getByTestId('reveal-card')).toHaveCount(3);
    expect((await game.getState()).core.players['0'].hand.some((c:any)=>c.defId==='innsmouth_the_locals')).toBe(false);
});
