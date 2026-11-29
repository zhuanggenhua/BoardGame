import { test } from '../framework';
import { mkdir, writeFile } from 'node:fs/promises';

test('采样手牌选中动画', async ({ page, game }) => {
    test.setTimeout(90000);
    await page.goto('http://localhost:7474/play/smashup');
    await page.waitForFunction(() => (window as any).__BG_TEST_HARNESS__?.state?.isRegistered());
    await game.setupScene({ gameId: 'smashup', player0: { factions: ['munchkin_mages', 'munchkin_thieves'], hand: [{ uid: 'perf-1', defId: 'munchkin_mages_wand_whiz', type: 'minion' }] }, player1: { factions: ['pirates', 'ninjas'] }, bases: [{ defId: 'base_the_mines', minions: [] }, { defId: 'base_the_homeworld', minions: [] }, { defId: 'base_tar_pits', minions: [] }], currentPlayer: '0', phase: 'playCards' });
    await page.waitForTimeout(3000);
    const blurInventory = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('*')].filter(e => getComputedStyle(e).backdropFilter !== 'none').map(e => ({ id:e.dataset.testid, cls:e.className, filter:getComputedStyle(e).backdropFilter, rect:e.getBoundingClientRect().toJSON() })));
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await page.evaluate(() => {
        const list: Array<{t:number; transform:string}> = [];
        (window as any).__motionProbe = list;
        const tick = (t:number) => { const card = document.querySelector<HTMLElement>('[data-card-uid="perf-1"]'); if (card) list.push({ t, transform: card.style.transform }); requestAnimationFrame(tick); }; requestAnimationFrame(tick);
    });
    await page.locator('[data-card-uid="perf-1"]').click();
    await page.waitForTimeout(2000);
    const samples = await page.evaluate(() => (window as any).__motionProbe);
    await mkdir('temp/smashup-performance', { recursive: true });
    await writeFile('temp/smashup-performance/board-blur-inventory.json', JSON.stringify(blurInventory));
    await writeFile('temp/smashup-performance/selection-uninstrumented.json', JSON.stringify(samples));
    for (const prop of ['will-change']) {
        await page.locator('[data-card-uid="perf-1"]').click();
        await page.waitForTimeout(1000);
        await page.evaluate(prop => { document.getElementById('perf-paint-style')?.remove(); const s = document.createElement('style'); s.id = 'perf-paint-style'; s.textContent = `[data-card-uid="perf-1"] { ${prop}: transform !important; }`; document.head.appendChild(s); (window as any).__motionProbe.length = 0; }, prop);
        await page.locator('[data-card-uid="perf-1"]').click();
        await page.waitForTimeout(1500);
        const result = await page.evaluate(() => [...(window as any).__motionProbe]);
        await writeFile(`temp/smashup-performance/selection-${prop}.json`, JSON.stringify(result));
    }
    const changes = samples.filter((s: any, i: number) => i && s.transform !== samples[i - 1].transform);
    console.log('MOTION_SAMPLES', JSON.stringify(changes));
});
