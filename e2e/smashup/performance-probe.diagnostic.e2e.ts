import { test } from '../framework';
import { writeFile, mkdir } from 'node:fs/promises';

test('smashup 动画性能诊断', async ({ page, game }) => {
    test.setTimeout(120000);
    await page.goto('http://localhost:7474/play/smashup');
    await page.waitForFunction(() => (window as any).__BG_TEST_HARNESS__?.state?.isRegistered());
    await game.setupScene({ gameId: 'smashup', player0: { hand: [
        { uid: 'perf-1', defId: 'munchkin_mages_wand_whiz', type: 'minion' },
        { uid: 'perf-2', defId: 'wizard_portal', type: 'action' },
        { uid: 'perf-3', defId: 'wizard_portal', type: 'action' },
    ], factions: ['munchkin_mages', 'munchkin_thieves'] }, player1: { factions: ['pirates', 'ninjas'] }, bases: [{ defId: 'base_the_mines', minions: [] }, { defId: 'base_the_homeworld', minions: [] }, { defId: 'base_tar_pits', minions: [] }], currentPlayer: '0', phase: 'playCards' });
    await page.waitForTimeout(3000);
    const client = await page.context().newCDPSession(page);
    await client.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await client.send('Performance.enable');
    await client.send('Profiler.enable');
    await client.send('Profiler.start');
    await client.send('Tracing.start', { categories: 'devtools.timeline,v8,blink.user_timing,disabled-by-default-devtools.timeline.invalidationTracking', transferMode: 'ReturnAsStream' });
    await page.evaluate(() => {
        const counts: Record<string, number> = {};
        (window as any).__mutationCounts = counts;
        new MutationObserver(records => { for (const r of records) { const key = `${(r.target as Element).tagName}:${r.attributeName ?? r.type}`; counts[key] = (counts[key] ?? 0) + 1; } }).observe(document.body, { subtree: true, childList: true, attributes: true });
        const samples: number[] = [];
        (window as any).__perfSamples = samples;
        let last = performance.now();
        const positions: Array<{ at: number; transform: string }> = [];
        (window as any).__positions = positions;
        const frame = (now: number) => { samples.push(now - last); const el = document.querySelector('[data-card-uid="perf-1"]') as HTMLElement | null; if (el) positions.push({ at: now, transform: el.style.transform }); last = now; requestAnimationFrame(frame); };
        requestAnimationFrame(frame);
    });
    const before = await client.send('Performance.getMetrics');
    const cards = page.locator('[data-testid="su-hand-area"] [data-card-uid]');
    console.log('CARD_COUNT', await cards.count());
    for (let i = 0; i < 6; i++) {
        await cards.nth(i % 3).hover();
        await page.waitForTimeout(350);
    }
    await page.mouse.move(0, 0);
    await game.playCard('munchkin_mages_wand_whiz', { targetBaseIndex: 0 });
    await page.waitForTimeout(4000);
    const after = await client.send('Performance.getMetrics');
    const profile = await client.send('Profiler.stop');
    const traceDone = new Promise<any>(resolve => client.once('Tracing.tracingComplete', resolve));
    await client.send('Tracing.end');
    const { stream } = await traceDone;
    let trace = '';
    for (;;) {
        const chunk = await client.send('IO.read', { handle: stream });
        trace += chunk.data;
        if (chunk.eof) break;
    }
    await client.send('IO.close', { handle: stream });
    const { frames, positions } = await page.evaluate(() => ({ frames: (window as any).__perfSamples as number[], positions: (window as any).__positions }));
    await mkdir('temp/smashup-performance', { recursive: true });
    const environment = await page.evaluate(() => { const c = document.createElement('canvas'); const gl = c.getContext('webgl'); const ext = gl?.getExtension('WEBGL_debug_renderer_info'); return { dpr: devicePixelRatio, width: innerWidth, height: innerHeight, renderer: ext && gl?.getParameter(ext.UNMASKED_RENDERER_WEBGL), animations: document.getAnimations().length, elements: document.querySelectorAll('*').length, mutations: (window as any).__mutationCounts }; });
    await writeFile('temp/smashup-performance/production-trace.json', trace);
    await writeFile('temp/smashup-performance/production.cpuprofile', JSON.stringify(profile.profile));
    await writeFile('temp/smashup-performance/production.json', JSON.stringify({ before, after, frames, positions, environment }, null, 2));
    console.log('FRAMES', JSON.stringify({ count: frames.length, over33: frames.filter(x => x > 33.4).length, max: Math.max(...frames), mean: frames.reduce((a,b)=>a+b,0)/frames.length }));
});
