import { test, expect } from '../framework';

test('罗兰力量为9且炽天使未登场时，玩家点击天赋会召唤炽天使', async ({ game, page }) => {
    await game.openTestGame('smashup', { skipInitialization: true }, 20000);
    await game.setupScene({ gameId:'smashup', player0:{ factions:['paladins','aliens'] }, player1:{ factions:['pirates','ninjas'] },
        bases:[{ defId:'base_the_homeworld', minions:[{ uid:'feedback-roland', defId:'paladins_roland', owner:'0', controller:'0', power:5 }] },
            { defId:'base_tar_pits', minions:[] }, { defId:'base_the_mines', minions:[] }], currentPlayer:'0', phase:'playCards' });
    await page.evaluate(async () => {
        const h=(window as any).__BG_TEST_HARNESS__; const s=h.state.get();
        s.core.bases[0].minions[0].powerCounters=4;
        s.core.titans=[{ uid:'feedback-seraphim', defId:'paladins_seraphim', faction:'paladins', ownerId:'0', controllerId:'0', powerCounters:0, talentUsed:false, location:{ zone:'setaside' } }];
        await h.state.set(s);
    });
    const roland=page.locator('[data-minion-uid="feedback-roland"]');
    await expect(roland).toBeVisible();
    await roland.click();
    await expect.poll(async()=> (await game.getState()).core.titans.find((t:any)=>t.uid==='feedback-seraphim')?.location.zone).toBe('base');
});
