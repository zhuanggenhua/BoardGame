import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Page } from '@playwright/test';

/** 临时 fork：仅真实流程诊断；跨帧读取活 DOM，不得作为生产截图。 */
export async function startBatchedCloneDiagnostic(page: Page, directory: string) {
    let source = readFileSync('node_modules/html2canvas/dist/html2canvas.esm.js', 'utf8');
    const replace = (before: string, after: string) => {
        if (!source.includes(before)) throw new Error(`html2canvas diagnostic patch missing: ${before.slice(0, 100)}`);
        source = source.replace(before, after);
    };
    replace('this.documentElement = this.cloneNode(element.ownerDocument.documentElement, false);',
        'this._batchStart = performance.now(); this.clonePromise = this.cloneNode(element.ownerDocument.documentElement, false);');
    replace('DocumentCloner.prototype.toIFrame = function (ownerDocument, windowSize) {',
        'DocumentCloner.prototype.initializeAndToIFrame = async function (doc, size) { this.documentElement = await this.clonePromise; return this.toIFrame(doc, size); };\n    DocumentCloner.prototype.toIFrame = function (ownerDocument, windowSize) {');
    replace('DocumentCloner.prototype.appendChildNode = function (clone, child, copyStyles) {', 'DocumentCloner.prototype.appendChildNode = async function (clone, child, copyStyles) {');
    replace('clone.appendChild(this.cloneNode(child, copyStyles));', 'clone.appendChild(await this.cloneNode(child, copyStyles));');
    replace('DocumentCloner.prototype.cloneChildNodes = function (node, clone, copyStyles) {', 'DocumentCloner.prototype.cloneChildNodes = async function (node, clone, copyStyles) {');
    replace('assignedNodes.forEach(function (assignedNode) { return _this.appendChildNode(clone, assignedNode, copyStyles); });',
        'for (var ai = 0; ai < assignedNodes.length; ai++) await _this.appendChildNode(clone, assignedNodes[ai], copyStyles);');
    replace('this.appendChildNode(clone, child, copyStyles);', 'await this.appendChildNode(clone, child, copyStyles);');
    replace('DocumentCloner.prototype.cloneNode = function (node, copyStyles) {',
        `DocumentCloner.prototype.cloneNode = async function (node, copyStyles) {
        if (performance.now() - this._batchStart > 8) { await new Promise(requestAnimationFrame); this._batchStart = performance.now(); }
        if (node instanceof HTMLCanvasElement) {
            const d = node.closest('[data-dice-physics-source]'); let glInfo = null;
            if (d) {
                const gl = node.getContext('webgl2') || node.getContext('webgl');
                if (gl) { const pixels = new Uint8Array(node.width * node.height * 4); gl.readPixels(0,0,node.width,node.height,gl.RGBA,gl.UNSIGNED_BYTE,pixels); let nonzero = 0; for (let i=3;i<pixels.length;i+=4) if (pixels[i]) nonzero++; glInfo = { preserveDrawingBuffer: gl.getContextAttributes()?.preserveDrawingBuffer, nonzeroAlpha: nonzero }; }
            }
            (globalThis.__batchCanvasEvents ||= []).push({ at:performance.now(), id:node.getAttribute('data-testid'), dice:!!d, width:node.width, height:node.height, glInfo, phase:document.querySelector('[data-battle-roll-phase]')?.getAttribute('data-battle-roll-phase'), state:document.querySelector('[data-battle-roll-state]')?.getAttribute('data-battle-roll-state') });
        }`);
    replace('this.cloneChildNodes(node, clone, copyStyles);', 'await this.cloneChildNodes(node, clone, copyStyles);');
    replace('clonedElement = documentCloner.clonedReferenceElement;\n                if (!clonedElement) {\n                    return [2 /*return*/, Promise.reject("Unable to find element in cloned iframe")];\n                }\n                return [4 /*yield*/, documentCloner.toIFrame(ownerDocument, windowBounds)];\n            case 1:\n                container = _u.sent();',
        'return [4 /*yield*/, documentCloner.initializeAndToIFrame(ownerDocument, windowBounds)];\n            case 1:\n                container = _u.sent();\n                clonedElement = documentCloner.clonedReferenceElement;\n                if (!clonedElement) return [2 /*return*/, Promise.reject("Unable to find element in cloned iframe")];');
    const request = page.waitForSelector('[data-battle-roll-phase="artillery"][data-battle-roll-state="rolling"]', { timeout: 60_000 })
        .then(() => page.evaluate(async script => {
            let mutations = 0; const events: Array<{ at: number; type: string; phase: string | null; state: string | null }> = [];
            const observer = new MutationObserver(records => {
                mutations += records.length;
                for (const record of records) if (record.type === 'childList') {
                    const diceCanvases = (nodes: NodeList) => [...nodes].some(n => n instanceof Element && (n.matches('canvas') || !!n.querySelector('canvas')));
                    if (diceCanvases(record.addedNodes) || diceCanvases(record.removedNodes)) events.push({ at: performance.now(), type: 'canvas-child-change', phase: document.querySelector('[data-battle-roll-phase]')?.getAttribute('data-battle-roll-phase') ?? null, state: document.querySelector('[data-battle-roll-state]')?.getAttribute('data-battle-roll-state') ?? null });
                }
            });
            observer.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
            const canvas = [...document.querySelectorAll('canvas')];
            (window as any).__batchCanvasEvents = [];
            const initial = canvas.map(c => { try { return c.toDataURL(); } catch { return 'unreadable'; } });
            const raf: number[] = []; let active = true;
            const tick = (t: number) => { raf.push(t); if (active) requestAnimationFrame(tick); }; requestAnimationFrame(tick);
            const url = URL.createObjectURL(new Blob([script], { type: 'text/javascript' }));
            const start = performance.now(); let dataUrl: string | null = null; let error: string | null = null;
            try {
                const module = await (new Function('url', 'return import(url)'))(url);
                const output = await module.default(document.body, { backgroundColor: null, foreignObjectRendering: true, useCORS: true, logging: false, scale: 1,
                    width: innerWidth, height: innerHeight, windowWidth: innerWidth, windowHeight: innerHeight,
                    onclone: async (doc: Document) => {
                        doc.querySelectorAll('[data-feedback-exclude="true"], [data-testid="feedback-modal"]').forEach(el => el.remove());
                        await Promise.all([...doc.images].map(async image => {
                            const rect = image.getBoundingClientRect();
                            if (!rect.width || !rect.height || rect.right <= 0 || rect.bottom <= 0 || rect.left >= innerWidth || rect.top >= innerHeight) return;
                            const src = image.currentSrc || image.src; if (!src || src.startsWith('data:')) return;
                            const response = await fetch(src, { credentials: 'same-origin' }); if (!response.ok) throw new Error(`HTTP ${response.status}`);
                            const blob = await response.blob();
                            image.src = await new Promise<string>((done, fail) => { const reader = new FileReader(); reader.onload = () => done(String(reader.result)); reader.onerror = fail; reader.readAsDataURL(blob); });
                            image.removeAttribute('srcset'); await image.decode();
                        }));
                    } });
                const scaled = document.createElement('canvas'); scaled.width = 1280; scaled.height = 720;
                scaled.getContext('2d')!.drawImage(output, 0, 0, 1280, 720); dataUrl = scaled.toDataURL('image/jpeg', 0.7);
            } catch (e) { error = e instanceof Error ? e.stack ?? e.message : String(e); }
            const end = performance.now(); await new Promise<void>(r => requestAnimationFrame(() => r())); active = false;
            mutations += observer.takeRecords().length; observer.disconnect(); URL.revokeObjectURL(url);
            const canvasChanged = canvas.map((c,i) => { try { return c.toDataURL() !== initial[i]; } catch { return null; } });
            const gaps = raf.slice(1).map((v,i) => v - raf[i]);
            return { dataUrl, error, start, end, events, initialCanvasIds: canvas.map(c => c.getAttribute('data-testid')), cloneCanvasEvents: (window as any).__batchCanvasEvents, elapsedMs: end-start, maxRafGapMs: Math.max(0,...gaps), mutations, canvasChanged,
                runningAnimationsAtEnd: document.getAnimations().filter(a => a.playState === 'running').length };
        }, source)).catch(error => ({ dataUrl: null, error: String(error), elapsedMs: 0, maxRafGapMs: 0,
            mutations: 0, canvasChanged: [], runningAnimationsAtEnd: 0 }));
    return async () => {
        const result = await request;
        if (result.dataUrl) writeFileSync(resolve(directory, 'batch-clone-rolling-diagnostic.jpg'), Buffer.from(result.dataUrl.split(',')[1], 'base64'));
        writeFileSync(resolve(directory, 'batch-clone-rolling-diagnostic.json'), JSON.stringify({ ...result, dataUrl: !!result.dataUrl, verdict: 'DIAGNOSTIC_ONLY' }, null, 2));
    };
}
