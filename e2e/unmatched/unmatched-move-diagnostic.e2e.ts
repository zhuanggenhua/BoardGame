import { getMatchState } from '../helpers/state-injection';
import { expect, test, type Page } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { getGameServerBaseURL, joinMatchViaAPI, seedMatchCredentials } from '../helpers/common';
const boardGraphs: Array<{ id: string; lines: number[][] }> = JSON.parse(readFileSync(path.resolve('src/games/unmatched/data/board-graphs.json'), 'utf8'));
boardGraphs.push(JSON.parse(readFileSync(path.resolve('src/games/unmatched/data/marmoreal.json'), 'utf8')));

function isExternalCatalogResourceError(text: string, locationUrl: string): boolean {
    if (!text.startsWith('Failed to load resource:')) return false;
    const match = text.match(/https?:\/\/[^\s]+/);
    const url = match?.[0] ?? locationUrl;
    return Boolean(url && !url.startsWith('http://127.0.0.1') && !url.startsWith('http://localhost'));
}

async function checkImages(page: Page, stage: string) {
    await expect.poll(() => page.locator('.unmatched-board-root img').evaluateAll(images =>
        images.filter(image => !!image.getAttribute('src') && !(image as HTMLImageElement).complete).length,
    ), { timeout: 45000 }).toBe(0);
    const metrics = await page.locator('.unmatched-board-root img').evaluateAll(images => {
        const loaded = images.filter(image => (image as HTMLImageElement).complete && (image as HTMLImageElement).naturalWidth > 0);
        const broken = images.filter(image => (image as HTMLImageElement).complete && !!(image as HTMLImageElement).currentSrc && (image as HTMLImageElement).naturalWidth === 0);
        return { total: images.length, loaded: loaded.length, broken: broken.map(image => (image as HTMLImageElement).currentSrc) };
    });
    expect(metrics.broken).toEqual([]);
    console.log(JSON.stringify({ stage, images: metrics.total, loaded: metrics.loaded, broken: metrics.broken.length }));
}

async function nearestSpace(page: Page, selector: string, opponent: string) {
    const nodes = page.locator(selector);
    const board = await page.locator('.unmatched-board-root').getAttribute('data-board');
    const graph = boardGraphs.find(item => item.id === board);
    if (!graph) throw new Error(`缺少棋盘连线: ${board}`);
    const index = await nodes.evaluateAll((spaces, { enemy, lines }) => {
        const targets = Array.from(document.querySelectorAll(`#board-svg .space-node[data-fighter-owner="${enemy}"]`)).map(node => Number(node.getAttribute('data-space-index')));
        const distances = new Map<number, number>(targets.map(target => [target, 0]));
        const queue = [...targets];
        while (queue.length) {
            const current = queue.shift()!;
            for (const [a, b] of lines) {
                const next = a === current ? b : b === current ? a : undefined;
                if (next !== undefined && !distances.has(next)) { distances.set(next, distances.get(current)! + 1); queue.push(next); }
            }
        }
        let best = -1, distance = Infinity, point = { x: 0, y: 0 }, spaceIndex = '';
        spaces.forEach((space, i) => {
            const circle = space.querySelector('circle');
            if (!circle) return;
            const rect = circle.getBoundingClientRect();
            const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
            if (!hit || !space.contains(hit)) return;
            const d = distances.get(Number(space.getAttribute('data-space-index'))) ?? Infinity;
            if (d < distance) {
                const box = space.getBoundingClientRect();
                distance = d; best = i;
                spaceIndex = space.getAttribute('data-space-index') ?? '';
                point = { x: rect.x + rect.width / 2 - box.x, y: rect.y + rect.height / 2 - box.y };
            }
        });
        return { best, point, spaceIndex };
    }, { enemy: opponent, lines: graph.lines });
    if (index.best < 0) return null;
    return { target: page.locator(`${selector}[data-space-index="${index.spaceIndex}"]`), position: index.point };
}

test('联机机动落点双端诊断', async ({ browser }, testInfo) => {
    test.setTimeout(240000);
    const baseURL = testInfo.project.use.baseURL;
    const video = process.env.PW_RECORD_VIDEO === 'true'
        ? { recordVideo: { dir: testInfo.outputPath('battle-video'), size: { width: 1280, height: 720 } } }
        : {};
    const contexts = await Promise.all([browser.newContext({ baseURL, ...video }), browser.newContext({ baseURL, ...video })]);
    const [p1, p2] = await Promise.all(contexts.map(context => context.newPage()));
    p1.setDefaultTimeout(30000);
    p2.setDefaultTimeout(30000);
    const errors: string[] = [];
    for (const page of [p1, p2]) {
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', message => {
        if (message.type() === 'error' && !isExternalCatalogResourceError(message.text(), message.location().url)) {
            errors.push(`${message.text()} ${message.location().url}`);
        }
    });
        page.on('response', response => { if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`); });
        await page.setViewportSize({ width: 1920, height: 1080 });
        await page.goto('/');
    }
    try {
        const guestId = `unmatched-host-${Date.now()}`;
        const server = getGameServerBaseURL();
        const create = await p1.request.post(`${server}/games/unmatched/create`, { data: { numPlayers: 2, setupData: { guestId, ownerKey: `guest:${guestId}`, ownerType: 'guest' } } });
        expect(create.ok()).toBe(true);
        const matchId: string = (await create.json()).matchID;
        const claim = await p1.request.post(`${server}/games/unmatched/${matchId}/claim-seat`, { data: { playerID: '0', playerName: 'Alice', guestId } });
        expect(claim.ok()).toBe(true);
        const p1Credential: string = (await claim.json()).playerCredentials;
        const p2Credential = await joinMatchViaAPI(p2, 'unmatched', matchId, '1', 'Medusa');
        expect(p2Credential).toBeTruthy();
        await seedMatchCredentials(contexts[0], 'unmatched', matchId, '0', p1Credential);
        await seedMatchCredentials(contexts[1], 'unmatched', matchId, '1', p2Credential!);
        await Promise.all([p1.goto(`/play/unmatched/match/${matchId}?playerID=0`), p2.goto(`/play/unmatched/match/${matchId}?playerID=1`)]);
        await expect(p1.locator('[data-fe-action="confirm-online-ready"]')).toBeVisible({ timeout: 90000 });
        await expect(p2.locator('[data-fe-action="confirm-online-ready"]')).toBeVisible({ timeout: 90000 });
        await p1.locator('[data-fe-action="confirm-online-ready"]').click();
        await p2.locator('[data-fe-action="confirm-online-ready"]').click();
        await p1.locator('[data-fe-action="start-online-match"]').click();
        await expect(p1.locator('#board-svg .space-node.selectable').first()).toBeVisible({ timeout: 90000 });
        await expect(p2.locator('#playmat-3d-canvas')).toBeVisible({ timeout: 90000 });
        await checkImages(p1, 'online-p1');
        await checkImages(p2, 'online-p2');
        const privateCards = await p1.locator('#hand-list .u-card').evaluateAll(cards => cards.map(card => ({ id: card.getAttribute('data-card-id'), name: card.querySelector('.u-card-title')?.textContent?.trim() })));
        expect(privateCards.length).toBeGreaterThan(0);
        const p2Dom = await p2.locator('body').evaluate(body => body.innerText + '\n' + body.outerHTML);
        for (const card of privateCards) {
            expect(card.id).toBeTruthy();
            expect(card.name).toBeTruthy();
            expect(p2Dom).not.toContain(card.id!);
            expect(p2Dom).not.toContain(card.name!);
        }
        await p1.locator('#board-svg .space-node.selectable').first().click();
        await expect(p1.locator('#action-controls [data-option-id]').first()).toBeVisible({ timeout: 30000 });
        await p1.locator('#action-controls [data-option-id]').first().click();
        for (let i = 0; i < 3; i++) {
            await expect(p2.locator('#board-svg .space-node.selectable').first()).toBeVisible({ timeout: 30000 });
            await p2.locator('#board-svg .space-node.selectable').first().click();
        }
        await expect(p1.locator('#maneuver-deck')).toBeVisible({ timeout: 60000 });
        await p1.locator('#maneuver-deck').click();
        await expect(p1.locator('#board-svg .space-node.movable-fighter').first()).toBeVisible({ timeout: 30000 });
        await p1.locator('#board-svg .space-node.movable-fighter').first().click();
        const positions = (page: Page) => page.locator('#board-svg .space-node[data-fighter-owner]:not([data-fighter-owner=""])')
            .evaluateAll(nodes => nodes.map(node => `${node.getAttribute('data-space-index')}:${node.getAttribute('data-fighter-owner')}`).sort());
        const frameTiming = await p1.evaluate(() => new Promise(resolve => {
            const intervals: number[] = [];
            const start = performance.now();
            let previous = start;
            function sample(now: number) {
                intervals.push(now - previous);
                previous = now;
                if (now - start < 1500) requestAnimationFrame(sample);
                else resolve({ frames: intervals.length, elapsedMs: now - start, maxIntervalMs: Math.max(...intervals) });
            }
            requestAnimationFrame(sample);
        }));
        const beforeMove = await positions(p1);
        expect(beforeMove.length).toBeGreaterThan(0);
        const moveStarted = Date.now();
        await p1.locator('#board-svg .space-node.selectable').first().click();
        await expect.poll(() => positions(p1), { timeout: 30000 }).not.toEqual(beforeMove);
        await expect.poll(async () => JSON.stringify(await positions(p2)) === JSON.stringify(await positions(p1)), { timeout: 30000 }).toBe(true);
        const after = await getMatchState(matchId, p1);
        const history = (after.core as { commandHistory: unknown[] }).commandHistory;
        expect(history.at(-1)).toMatchObject({ seatId: '0', payload: { choice: { kind: 'moveFighter' } } });
        console.log(JSON.stringify({ frameTiming, moveAndSyncMs: Date.now() - moveStarted, beforeMove, p1: await positions(p1), p2: await positions(p2), lastCommand: history.at(-1) }));
    } finally {
        await Promise.all(contexts.map(context => context.close()));
    }
});
