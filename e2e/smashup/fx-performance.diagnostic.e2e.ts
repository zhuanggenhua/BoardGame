import { test, expect } from '../framework';
import { mkdir, writeFile } from 'node:fs/promises';
import { getMatchState, injectMatchState } from '../helpers/state-injection';
import { cleanupTwoPlayerMatch, completeFactionSelection, setupTwoPlayerMatch, waitForHandArea } from './smashup-helpers';

test('真实出牌触发特效帧采样', async ({ browser }, testInfo) => {
    test.setTimeout(150000);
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
            factions: ['pirates', 'ninjas'],
            hand: [{ uid: 'weak-hand-1', defId: 'pirate_first_mate', type: 'minion', owner: '0' }],
            minionsPlayed: 0,
            minionLimit: 1,
        });
        Object.assign(state.core.players['1'], { factions: ['tricksters', 'aliens'], hand: [] });
        state.core.bases = [{
            defId: 'base_tortuga',
            ongoingActions: [],
            minions: [{ uid: 'lep-1', defId: 'trickster_leprechaun', owner: '1', controller: '1', basePower: 5, powerCounters: 0, powerModifier: 0, tempPowerModifier: 0, talentUsed: false, attachedActions: [] }],
        }];
        await injectMatchState(matchId, state, page);
        await mkdir('temp/smashup-performance', { recursive: true });
        await writeFile('temp/smashup-performance/fx-synthetic-state.json', JSON.stringify(state));
        if (process.env.SMASHUP_FX_SETUP_ONLY === '1') return;
        await page.waitForTimeout(3000);
        const client = await page.context().newCDPSession(page);
        await client.send('Emulation.setCPUThrottlingRate', { rate: 4 });
        await client.send('Tracing.start', { categories: 'devtools.timeline,v8', transferMode: 'ReturnAsStream' });
        await page.evaluate(() => {
            const f: Array<{ t: number; gap: number }> = [];
            (window as any).__fxFrames = f;
            (window as any).__fxSeen = false;
            (window as any).__fxStart = 0;
            new MutationObserver(records => {
                for (const record of records) {
                    for (const n of record.addedNodes) {
                        if (n instanceof Element && (n.matches('[data-testid^="smashup-triggered-fx-"]') || n.querySelector('[data-testid^="smashup-triggered-fx-"]'))) {
                            if (!(window as any).__fxSeen) (window as any).__fxStart = performance.now();
                            (window as any).__fxSeen = true;
                        }
                    }
                }
            }).observe(document.body, { childList: true, subtree: true });
            let last = 0;
            const tick = (t: number) => { if (last) f.push({ t, gap: t - last }); last = t; requestAnimationFrame(tick); };
            requestAnimationFrame(tick);
        });
        await page.locator('[data-card-uid="weak-hand-1"]').click();
        await page.getByTestId('base-zone-0').click();
        await page.waitForTimeout(2500);
        expect(await page.evaluate(() => (window as any).__fxSeen)).toBe(true);
        const done = new Promise<any>(resolve => client.once('Tracing.tracingComplete', resolve));
        await client.send('Tracing.end');
        const { stream } = await done;
        let trace = '';
        for (;;) {
            const chunk = await client.send('IO.read', { handle: stream });
            trace += chunk.data;
            if (chunk.eof) break;
        }
        await client.send('IO.close', { handle: stream });
        const { frames, start } = await page.evaluate(() => ({ frames: (window as any).__fxFrames as Array<{ t: number; gap: number }>, start: (window as any).__fxStart as number }));
        await writeFile('temp/smashup-performance/fx-trace.json', trace);
        await writeFile('temp/smashup-performance/fx-frames.json', JSON.stringify({ frames, start }));
    } finally {
        await cleanupTwoPlayerMatch(match);
    }
});
