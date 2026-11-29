import { test } from '../framework';
import { mkdir, writeFile } from 'node:fs/promises';
import { getMatchState, injectMatchState } from '../helpers/state-injection';
import { cleanupTwoPlayerMatch, completeFactionSelection, setupTwoPlayerMatch, waitForHandArea } from './smashup-helpers';

test('采样手牌选中动画', async ({ browser }, testInfo) => {
    test.setTimeout(120000);
    const match = await setupTwoPlayerMatch(browser, testInfo.project.use.baseURL as string, {
        skipImageGate: true,
        factionSelectionTimeout: 60_000,
    });
    if (!match) throw new Error('双人房间未建立');
    const { hostPage: page, guestPage, matchId } = match;
    try {
        await completeFactionSelection(page, guestPage);
        await Promise.all([waitForHandArea(page), waitForHandArea(guestPage)]);
        const state = structuredClone(await getMatchState(matchId, page)) as any;
        Object.assign(state.core, { currentPlayerIndex: 0, turnOrder: ['0', '1'], activePlayerId: '0', phase: 'playCards' });
        Object.assign(state.sys, { currentPlayerIndex: 0, turnOrder: ['0', '1'], phase: 'playCards' });
        Object.assign(state.core.players['0'], {
            factions: ['munchkin_mages', 'munchkin_thieves'],
            hand: [{ uid: 'perf-1', defId: 'munchkin_mages_wand_whiz', type: 'minion', owner: '0' }],
            minionsPlayed: 0,
            minionLimit: 1,
        });
        Object.assign(state.core.players['1'], { factions: ['pirates', 'ninjas'] });
        state.core.bases = [
            { defId: 'base_the_mines', minions: [], ongoingActions: [] },
            { defId: 'base_the_homeworld', minions: [], ongoingActions: [] },
            { defId: 'base_tar_pits', minions: [], ongoingActions: [] },
        ];
        await injectMatchState(matchId, state, page);
        await page.waitForTimeout(3000);
        const blurInventory = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('*')].filter(e => getComputedStyle(e).backdropFilter !== 'none').map(e => ({ id: e.dataset.testid, cls: e.className, filter: getComputedStyle(e).backdropFilter, rect: e.getBoundingClientRect().toJSON() })));
        const cdp = await page.context().newCDPSession(page);
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
        await page.evaluate(() => {
            const list: Array<{ t: number; transform: string }> = [];
            (window as any).__motionProbe = list;
            const tick = (t: number) => { const card = document.querySelector<HTMLElement>('[data-card-uid="perf-1"]'); if (card) list.push({ t, transform: card.style.transform }); requestAnimationFrame(tick); }; requestAnimationFrame(tick);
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
    } finally {
        await cleanupTwoPlayerMatch(match);
    }
});
