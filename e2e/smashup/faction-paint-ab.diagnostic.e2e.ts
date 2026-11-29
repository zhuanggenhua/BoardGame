import { test, expect } from '../framework';
import { mkdir, writeFile } from 'node:fs/promises';

test('派系详情绘制开销对照', async ({ page }) => {
    test.setTimeout(120000);
    await page.goto('http://localhost:7474/play/smashup');
    const option = page.getByTestId('faction-option-pirates');
    await expect(option).toBeVisible({ timeout: 30000 });
    await page.waitForTimeout(5000);
    const client = await page.context().newCDPSession(page);
    await client.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await page.evaluate(() => { const frames: number[] = []; (window as any).__frames = frames; let last = 0; const tick = (t: number) => { if (last) frames.push(t-last); last=t; requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
    const results: Record<string, number[]> = {};
    for (const [name, css] of [
        ['warm', ''], ['baseline', ''],
        ['backdrop', '[data-testid="faction-detail-backdrop"] { backdrop-filter:none !important; }'],
        ['panel', '.smashup-faction-detail-panel { backdrop-filter:none !important; }'],
        ['blur', '* { backdrop-filter:none !important; }'],
        ['static-blur', '[data-testid="faction-detail-backdrop"], .smashup-faction-detail-panel { backdrop-filter:none !important; } [data-testid="faction-selection-main-stage"] { filter:blur(2px); }'],
        ['baseline2', ''],
    ]) {
        await page.evaluate(css => { document.querySelector('#test-style')?.remove(); const s = document.createElement('style'); s.id='test-style'; s.textContent=css; document.head.append(s); (window as any).__frames.length=0; }, css);
        await option.click();
        await expect(page.getByTestId('faction-detail-backdrop')).toBeVisible();
        await page.waitForTimeout(1000);
        if (name === 'baseline') {
            const inventory = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('*')].filter(e => getComputedStyle(e).backdropFilter !== 'none').map(e => ({ tag:e.tagName, cls:e.className, id:e.dataset.testid, filter:getComputedStyle(e).backdropFilter, rect:e.getBoundingClientRect().toJSON() })));
            await mkdir('temp/smashup-performance', { recursive: true });
            await writeFile('temp/smashup-performance/faction-blur-inventory.json', JSON.stringify(inventory));
        }
        results[name] = await page.evaluate(() => [...(window as any).__frames]);
        await page.getByTestId('faction-detail-backdrop').click({ position: { x: 5, y: 5 }, force: true });
        await expect(page.getByTestId('faction-detail-backdrop')).toHaveCount(0);
        await page.waitForTimeout(600);
    }
    await mkdir('temp/smashup-performance', { recursive: true });
    await writeFile('temp/smashup-performance/faction-paint-ab.json', JSON.stringify(results));
    console.log('AB', JSON.stringify(Object.fromEntries(Object.entries(results).map(([k,v])=>[k,{n:v.length, max:Math.max(...v), over33:v.filter(x=>x>33).length}]))));
});
