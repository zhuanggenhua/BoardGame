import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { disableAudio, setChineseLocale } from '../helpers/common';
import { waitForQidahenVisualReady } from './visualReady';

// 压缩阶段诊断：真实画面构成同一输入，不代表整个 html2canvas 过程已优化。
test('反馈截图压缩 worker 与同步编码对照', async ({ page }) => {
    test.setTimeout(180_000);
    await setChineseLocale(page); await disableAudio(page);
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.addInitScript(() => { (window as any).__E2E_TEST_MODE__ = true; });
    await page.goto('/play/qidahen/tutorial/basic-opening', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('qidahen-board')).toBeVisible({ timeout: 90_000 });
    await waitForQidahenVisualReady(page);
    const result = await page.evaluate(async () => {
        const module = await (new Function('url', 'return import(url)'))('/src/lib/feedback/feedbackScreenshot.ts');
        const capture = await module.captureCurrentFeedbackScreenshot({ gameId: 'qidahen', matchId: 'worker-benchmark' });
        if (!capture) throw new Error('正式截图未产生');
        const img = new Image(); img.src = capture; await img.decode();
        const source = document.createElement('canvas'); source.width = 1920; source.height = 1080;
        source.getContext('2d')!.drawImage(img, 0, 0, source.width, source.height);
        const raf: number[] = []; let running = true;
        const tick = (t: number) => { raf.push(t); if (running) requestAnimationFrame(tick); };
        requestAnimationFrame(tick);
        const syncStart = performance.now();
        const sync = module.compressFeedbackCanvas(source);
        const syncEnd = performance.now();
        await new Promise<void>(r => requestAnimationFrame(() => r()));
        const workerStart = performance.now();
        const bitmap = await createImageBitmap(source);
        const worker = new Worker('/src/lib/feedback/feedbackScreenshot.worker.ts?worker_file&type=module', { type: 'module' });
        const data = await new Promise<string>((done, fail) => {
            const id = setTimeout(() => fail(new Error('worker timeout')), 10000);
            worker.onmessage = e => { clearTimeout(id); if (e.data.error) fail(new Error(e.data.error)); else done(e.data.dataUrl); };
            worker.onerror = e => { clearTimeout(id); fail(new Error(e.message)); };
            worker.postMessage({ bitmap, maxWidth: 1280, maxHeight: 960, quality: 0.7 }, [bitmap]);
        });
        const workerEnd = performance.now(); worker.terminate();
        await new Promise<void>(r => requestAnimationFrame(() => r())); running = false;
        const gaps = raf.slice(1).map((t, i) => ({ start: raf[i], end: t, gap: t - raf[i] }));
        const max = (start: number, end: number) => Math.max(0, ...gaps.filter(g => g.start < end && g.end > start).map(g => g.gap));
        return { sync, worker: data, syncMs: syncEnd - syncStart, workerMs: workerEnd - workerStart,
            syncMaxRafMs: max(syncStart, syncEnd), workerMaxRafMs: max(workerStart, workerEnd), source: '真实截图解码后放大至 1920×1080，压缩输入相同' };
    });
    const dir = resolve('test-results/qidahen-feedback-worker-benchmark'); mkdirSync(dir, { recursive: true });
    for (const [name, data] of [['sync', result.sync], ['worker', result.worker]] as const) {
        writeFileSync(resolve(dir, `${name}.jpg`), Buffer.from(data.split(',')[1], 'base64'));
    }
    const metrics = { ...result, sync: !!result.sync, worker: !!result.worker };
    writeFileSync(resolve(dir, 'metrics.json'), JSON.stringify(metrics, null, 2));
    console.log('FEEDBACK_WORKER_BENCHMARK', JSON.stringify(metrics));
});
