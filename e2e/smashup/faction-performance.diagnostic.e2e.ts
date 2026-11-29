import { test, expect } from '../framework';
import { mkdir, writeFile } from 'node:fs/promises';

test('派系弹窗性能采样', async ({ page }) => {
    test.setTimeout(90000);
    await page.goto('http://localhost:7474/play/smashup');
    const option = page.getByTestId('faction-option-pirates');
    await expect(option).toBeVisible({ timeout: 30000 });
    await page.waitForTimeout(4000);
    const client = await page.context().newCDPSession(page);
    await client.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await client.send('Tracing.start', { categories: 'devtools.timeline,v8,blink.user_timing', transferMode: 'ReturnAsStream' });
    await page.evaluate(() => {
        const samples: number[] = []; (window as any).__factionFrames = samples;
        let prev = 0;
        const frame = (t: number) => { if (prev) samples.push(t - prev); prev = t; requestAnimationFrame(frame); };
        requestAnimationFrame(frame);
    });
    await option.click();
    await expect(page.getByTestId('faction-detail-backdrop')).toBeVisible();
    await page.waitForTimeout(2500);
    const done = new Promise<any>(resolve => client.once('Tracing.tracingComplete', resolve));
    await client.send('Tracing.end');
    const { stream } = await done; let trace = '';
    for (;;) { const c = await client.send('IO.read', { handle: stream }); trace += c.data; if (c.eof) break; }
    await client.send('IO.close', { handle: stream });
    const data = await page.evaluate(() => ({ frames: (window as any).__factionFrames, nodes: document.querySelectorAll('*').length, images: document.images.length, animations: document.getAnimations().length, blur: [...document.querySelectorAll<HTMLElement>('*')].filter(e => getComputedStyle(e).backdropFilter !== 'none').map(e => ({ tag: e.tagName, cls: e.className, testid:e.dataset.testid, filter:getComputedStyle(e).backdropFilter, rect: e.getBoundingClientRect().toJSON() })) }));
    await mkdir('temp/smashup-performance', { recursive: true });
    await writeFile('temp/smashup-performance/faction-trace.json', trace);
    await writeFile('temp/smashup-performance/faction.json', JSON.stringify(data));
    await page.screenshot({ path: 'temp/smashup-performance/faction-current.png' });
    console.log('FACTION', JSON.stringify({ ...data, frames: { count: data.frames.length, max: Math.max(...data.frames), over33: data.frames.filter((v: number) => v > 33).length } }));
});
