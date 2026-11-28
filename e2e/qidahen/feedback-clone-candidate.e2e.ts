import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { disableAudio, setChineseLocale } from '../helpers/common';
import { waitForQidahenVisualReady } from './visualReady';

// 仅比较候选截图方法；终局由正式测试 harness 设置代表态，不代表完成整局。
test('反馈截图候选：真实棋盘与终局 portal 对照', async ({ page }) => {
    test.setTimeout(240_000);
    await setChineseLocale(page);
    await disableAudio(page);
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.addInitScript(() => { (window as any).__E2E_TEST_MODE__ = true; });
    await page.goto('/play/qidahen/tutorial/basic-opening', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('qidahen-board')).toBeVisible({ timeout: 90_000 });
    await waitForQidahenVisualReady(page);
    const dir = resolve('test-results/qidahen-feedback-clone-candidate');
    mkdirSync(dir, { recursive: true });
    const profiler = await page.context().newCDPSession(page);
    await profiler.send('Profiler.enable'); await profiler.send('Profiler.setSamplingInterval', { interval: 1000 });
    let profileState = 'board';
    await page.exposeFunction('__candidateCpuStart', async () => { await profiler.send('Profiler.start'); });
    await page.exposeFunction('__candidateCpuStop', async () => { const { profile } = await profiler.send('Profiler.stop'); writeFileSync(resolve(dir, `${profileState}-candidate.cpuprofile`), JSON.stringify(profile)); });
    const browserReference = async (state: string) => {
        const png = await page.screenshot({ path: resolve(dir, `${state}-browser.png`) });
        const jpg = await page.evaluate(async data => {
            const image = new Image(); image.src = `data:image/png;base64,${data}`; await image.decode();
            const canvas = document.createElement('canvas'); canvas.width = 1280; canvas.height = 720;
            canvas.getContext('2d')!.drawImage(image, 0, 0, 1280, 720); return canvas.toDataURL('image/jpeg', 0.7);
        }, png.toString('base64'));
        writeFileSync(resolve(dir, `${state}-browser-reference.jpg`), Buffer.from(jpg.split(',')[1], 'base64'));
    };

    const layoutDiff = await page.evaluate(async () => {
        const original = [...document.body.querySelectorAll('*')];
        const clone = document.body.cloneNode(true) as HTMLBodyElement;
        const copied = [...clone.querySelectorAll('*')];
        const iframe = document.createElement('iframe');
        Object.assign(iframe.style, { position: 'fixed', left: '-10000px', width: `${innerWidth}px`, height: `${innerHeight}px`, visibility: 'hidden' });
        document.body.appendChild(iframe);
        try {
            const doc = iframe.contentDocument!;
            const css = [...document.styleSheets].flatMap(sheet => { try { return [...sheet.cssRules].map(rule => rule.cssText); } catch { return []; } });
            const style = doc.createElement('style'); style.textContent = css.join('\n');
            doc.head.appendChild(style); doc.documentElement.replaceChild(doc.adoptNode(clone), doc.body);
            await Promise.all([...doc.images].map(img => img.decode().catch(() => {})));
            const diffs = original.map((node, i) => {
                const other = copied[i]; const a = node.getBoundingClientRect(); const b = other.getBoundingClientRect();
                const distance = Math.max(Math.abs(a.left - b.left), Math.abs(a.top - b.top), Math.abs(a.width - b.width), Math.abs(a.height - b.height));
                return { tag: node.tagName, testId: node.getAttribute('data-testid'), cls: node.getAttribute('class')?.slice(0, 120), distance,
                    a: [a.left, a.top, a.width, a.height], b: [b.left, b.top, b.width, b.height],
                    font: getComputedStyle(node).font, cloneFont: iframe.contentWindow!.getComputedStyle(other).font };
            }).filter(x => x.distance > 2).sort((a,b) => b.distance-a.distance);
            const counts: Record<string, number> = {}; for (const d of diffs) counts[d.tag] = (counts[d.tag] ?? 0) + 1;
            return { original: original.length, copied: copied.length, canvases: document.querySelectorAll('canvas').length, differing: diffs.length, counts, largest: diffs.slice(0, 30) };
        } finally { iframe.remove(); }
    });
    writeFileSync(resolve(dir, 'layout-diff.json'), JSON.stringify(layoutDiff, null, 2));
    const diffElements = await page.evaluate(() => [[550, 665], [1200, 70], [400, 408], [1076, 610], [735, 710]].map(([x,y]) => ({ x, y,
        stack: document.elementsFromPoint(x * 1.5, y * 1.5).slice(0, 6).map(el => ({ tag: el.tagName, id: el.getAttribute('data-testid'), cls: el.getAttribute('class')?.slice(0, 120) })) })));
    writeFileSync(resolve(dir, 'difference-elements.json'), JSON.stringify(diffElements, null, 2));

    const compare = async (state: string) => {
        profileState = state;
        const result = await page.evaluate(async () => {
            const frames: number[] = [];
            let active = true;
            const tick = (time: number) => { frames.push(time); if (active) requestAnimationFrame(tick); };
            requestAnimationFrame(tick);
            const now = () => performance.now();
            const module = await (new Function('url', 'return import(url)'))('/src/lib/feedback/feedbackScreenshot.ts');
            const baseStart = now();
            const baseline = await module.captureCurrentFeedbackScreenshot({ gameId: 'qidahen', matchId: 'clone-diagnostic' });
            const baseEnd = now();
            let candidate: string | null = null;
            let error: string | null = null;
            let svg = '';
            const marks: Record<string, number> = {};
            let mutationCount = 0;
            const observer = new MutationObserver(records => { mutationCount += records.length; });
            observer.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
            const originalCanvases = [...document.body.querySelectorAll('canvas')];
            const canvasData = originalCanvases.map(canvas => canvas.toDataURL());
            const activeAnimations = document.getAnimations().filter(animation => animation.playState === 'running').length;
            const focus = document.activeElement?.getAttribute('data-testid') ?? null;
            const controls = [...document.querySelectorAll('input,textarea,select')].map(el => (el as HTMLInputElement).value);
            const scrolls = [...document.querySelectorAll('*')].filter(el => el.scrollTop || el.scrollLeft).map(el => [el.scrollTop, el.scrollLeft]);
            const candidateStart = now();
            try {
                marks.cloneStart = now();
                const body = document.body.cloneNode(true) as HTMLElement;
                marks.cloneEnd = now(); marks.cssStart = now();
                const css: string[] = [];
                let inaccessibleSheets = 0;
                for (const sheet of document.styleSheets) {
                    try { css.push([...sheet.cssRules].map(rule => rule.cssText).join('\n')); }
                    catch { inaccessibleSheets += 1; }
                }
                marks.cssEnd = now(); marks.imagesStart = now();
                const originals = [...document.body.querySelectorAll('img')];
                const copies = [...body.querySelectorAll('img')];
                await Promise.all(copies.map(async (image, i) => {
                    const source = originals[i]?.currentSrc || originals[i]?.src;
                    if (!source || source.startsWith('data:')) return;
                    const response = await fetch(source, { credentials: 'same-origin' });
                    const blob = await response.blob();
                    image.src = await new Promise<string>((done, fail) => {
                        const reader = new FileReader(); reader.onload = () => done(String(reader.result)); reader.onerror = fail; reader.readAsDataURL(blob);
                    });
                    image.removeAttribute('srcset');
                }));
                marks.imagesEnd = now(); marks.canvasStart = now();
                const clonedCanvases = [...body.querySelectorAll('canvas')];
                for (let i = 0; i < originalCanvases.length; i++) {
                    const original = originalCanvases[i]; const replacement = document.createElement('img');
                    replacement.src = canvasData[i];
                    const computed = getComputedStyle(original);
                    for (let j = 0; j < computed.length; j++) {
                        const property = computed.item(j);
                        if (!['all', 'd', 'content'].includes(property)) replacement.style.setProperty(property, computed.getPropertyValue(property));
                    }
                    clonedCanvases[i].replaceWith(replacement);
                }
                marks.canvasEnd = now(); marks.serializeStart = now();
                body.querySelectorAll('[data-feedback-exclude="true"], [data-testid="feedback-modal"]').forEach(x => x.remove());
                const style = document.createElement('style'); style.textContent = css.join('\n'); body.prepend(style);
                body.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml');
                svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${innerWidth}" height="${innerHeight}"><foreignObject width="100%" height="100%">${new XMLSerializer().serializeToString(body)}</foreignObject></svg>`;
                marks.serializeEnd = now(); marks.decodeStart = now();
                const img = new Image(); img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`; await img.decode();
                marks.decodeEnd = now(); marks.drawStart = now();
                const full = document.createElement('canvas'); full.width = innerWidth; full.height = innerHeight;
                full.getContext('2d')!.drawImage(img, 0, 0);
                marks.drawEnd = now(); marks.bitmapStart = now();
                const bitmap = await createImageBitmap(full);
                marks.bitmapEnd = now(); marks.workerStart = now();
                const worker = new Worker('/src/lib/feedback/feedbackScreenshot.worker.ts?worker_file&type=module', { type: 'module' });
                try {
                    candidate = await new Promise<string>((done, fail) => {
                        const id = setTimeout(() => fail(new Error('worker timeout')), 10000);
                        worker.onmessage = e => { clearTimeout(id); if (e.data.error) fail(new Error(e.data.error)); else done(e.data.dataUrl); };
                        worker.onerror = e => { clearTimeout(id); fail(new Error(e.message)); };
                        worker.postMessage({ bitmap, maxWidth: 1280, maxHeight: 960, quality: 0.7 }, [bitmap]);
                    });
                } finally { worker.terminate(); }
                marks.workerEnd = now();
                if (inaccessibleSheets) error = `${inaccessibleSheets} stylesheet(s) inaccessible`;
            } catch (e) { error = String(e); }
            const candidateEnd = now();
            mutationCount += observer.takeRecords().length; observer.disconnect();
            const canvasChanged = originalCanvases.map((canvas, i) => canvas.toDataURL() !== canvasData[i]);
            const controlsChanged = JSON.stringify(controls) !== JSON.stringify([...document.querySelectorAll('input,textarea,select')].map(el => (el as HTMLInputElement).value));
            const scrollsChanged = JSON.stringify(scrolls) !== JSON.stringify([...document.querySelectorAll('*')].filter(el => el.scrollTop || el.scrollLeft).map(el => [el.scrollTop, el.scrollLeft]));
            const focusChanged = focus !== (document.activeElement?.getAttribute('data-testid') ?? null);
            await new Promise<void>(r => requestAnimationFrame(() => r()));
            active = false;
            const gaps = frames.slice(1).map((t, i) => ({ at: frames[i], gap: t - frames[i] }));
            const maxGap = (start: number, end: number) => Math.max(0, ...gaps.filter(g => g.at < end && g.at + g.gap > start).map(g => g.gap));
            const stages = Object.fromEntries(['clone', 'css', 'images', 'canvas', 'serialize', 'decode', 'draw', 'bitmap', 'worker'].map(name => [name, { ms: marks[`${name}End`] - marks[`${name}Start`], maxRafGapMs: maxGap(marks[`${name}Start`], marks[`${name}End`]) }]));
            let workerSvg: string;
            const script = `onmessage = async e => { try { const bitmap = await createImageBitmap(new Blob([e.data], {type:'image/svg+xml'})); const c = new OffscreenCanvas(1280,720); c.getContext('2d').drawImage(bitmap,0,0,1280,720); const blob = await c.convertToBlob({type:'image/jpeg',quality:0.7}); postMessage({size:blob.size}); bitmap.close(); } catch(e) { postMessage({error:String(e)}); } }`;
            const workerUrl = URL.createObjectURL(new Blob([script], { type: 'text/javascript' }));
            const svgWorker = new Worker(workerUrl);
            try { workerSvg = await new Promise<string>(done => { const id = setTimeout(() => done('timeout'),10000); svgWorker.onmessage = e => { clearTimeout(id); done(JSON.stringify(e.data)); }; svgWorker.onerror = e => { clearTimeout(id); done(e.message); }; svgWorker.postMessage(svg); }); }
            finally { svgWorker.terminate(); URL.revokeObjectURL(workerUrl); }
            return { baseline, candidate, error, stages, workerSvg, snapshot: { activeAnimations, mutationCount, canvasChanged, controlsChanged, scrollsChanged, focusChanged }, baseMs: baseEnd - baseStart, candidateMs: candidateEnd - candidateStart,
                baseMaxRafGapMs: maxGap(baseStart, baseEnd), candidateMaxRafGapMs: maxGap(candidateStart, candidateEnd) };
        });
        for (const [name, data] of [['baseline', result.baseline], ['candidate', result.candidate]] as const) {
            if (data) writeFileSync(resolve(dir, `${state}-${name}.jpg`), Buffer.from(data.split(',')[1], 'base64'));
        }
        writeFileSync(resolve(dir, `${state}-metrics.json`), JSON.stringify({ ...result, baseline: !!result.baseline, candidate: !!result.candidate }, null, 2));
        console.log('CLONE_CANDIDATE', state, JSON.stringify({ ...result, baseline: !!result.baseline, candidate: !!result.candidate }));
    };
    await browserReference('board');
    await compare('board');
    await page.waitForFunction(() => (window as any).__BG_TEST_HARNESS__?.state?.isRegistered?.() === true);
    await page.evaluate(async () => {
        const api = (window as any).__BG_TEST_HARNESS__.state;
        const next = structuredClone(api.get());
        next.sys = { ...next.sys, phase: 'end', gameover: { winner: '0' } };
        await api.set(next);
    });
    await expect(page.getByTestId('endgame-overlay')).toBeVisible({ timeout: 10000 });
    // 两种截图取同一稳定终局，不把入场动画阶段差误当作内容缺失。
    await page.waitForTimeout(2500);
    await browserReference('endgame-portal');
    await compare('endgame-portal');
});
