import { startOnlineMatch, attackThroughOnlineUi, commandClick } from './helpers/online-actions';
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
        const blocked: Array<{ index: string; hit: string | null; className: string | null; x: number; y: number }> = [];
        spaces.forEach((space, i) => {
            const rect = space.getBoundingClientRect();
            if (!rect.width || !rect.height) return;
            const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
            if (!hit || !space.contains(hit)) {
                if (blocked.length < 8) blocked.push({ index: space.getAttribute('data-space-index') ?? '', hit: hit?.tagName.toLowerCase() ?? null,
                    className: hit instanceof Element ? String(hit.getAttribute('class') ?? '').slice(0, 100) : null,
                    x: Math.round(rect.x + rect.width / 2), y: Math.round(rect.y + rect.height / 2) });
                return;
            }
            const d = distances.get(Number(space.getAttribute('data-space-index'))) ?? Infinity;
            if (d < distance) {
                const box = space.getBoundingClientRect();
                distance = d; best = i;
                spaceIndex = space.getAttribute('data-space-index') ?? '';
                point = { x: rect.x + rect.width / 2 - box.x, y: rect.y + rect.height / 2 - box.y };
            }
        });
        return { best, point, spaceIndex, blocked };
    }, { enemy: opponent, lines: graph.lines });
    if (index.best < 0) {
        console.log(JSON.stringify({ stage: 'unmatched-space-hit', board, selector, enemy: opponent, blocked: index.blocked }));
        return null;
    }
    return { target: page.locator(`${selector}[data-space-index="${index.spaceIndex}"]`), position: index.point };
}

async function pinchBoard(page: Page, opens: boolean) {
    await page.locator('#board-svg').evaluate(async (svg, opensGesture) => {
        const rect = svg.getBoundingClientRect();
        const centerX = rect.left + rect.width / 2, centerY = rect.top + rect.height / 2;
        const initial = opensGesture ? 30 : 60, final = opensGesture ? 60 : 30;
        const send = (type: string, pointerId: number, x: number, buttons: number) => svg.dispatchEvent(new PointerEvent(type, {
            bubbles: true, cancelable: true, pointerId, pointerType: 'touch', isPrimary: pointerId === 8101,
            button: buttons ? 0 : -1, buttons, clientX: x, clientY: centerY,
        }));
        send('pointerdown', 8101, centerX - initial, 1);
        send('pointerdown', 8102, centerX + initial, 1);
        send('pointermove', 8101, centerX - final, 1);
        send('pointermove', 8102, centerX + final, 1);
        await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
        send('pointerup', 8101, centerX - final, 0);
        send('pointerup', 8102, centerX + final, 0);
    }, opens);
}

test('双人联机真实传输与私有手牌', async ({ browser }, testInfo) => {
    test.setTimeout(240000);
    const baseURL = testInfo.project.use.baseURL;
    const video = process.env.PW_RECORD_VIDEO === 'true'
        ? { recordVideo: { dir: testInfo.outputPath('battle-video'), size: { width: 1280, height: 720 } } }
        : {};
    const contexts = await Promise.all([browser.newContext({ baseURL, ...video }), browser.newContext({ baseURL, ...video })]);
    const [p1, p2] = await Promise.all(contexts.map(context => context.newPage()));
    p1.setDefaultTimeout(15000);
    p2.setDefaultTimeout(15000);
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
        await startOnlineMatch(matchId, [p1, p2]);
        await expect(p1.locator('#board-svg .space-node.selectable').first()).toBeVisible({ timeout: 90000 });
        await expect(p2.locator('#playmat-3d-canvas')).toBeVisible({ timeout: 90000 });
        await checkImages(p1, 'online-p1');
        await checkImages(p2, 'online-p2');
        const privateCards = await p1.locator('#hand-list .u-card').evaluateAll(cards => cards.map(card => ({ id: card.getAttribute('data-card-id'), name: card.querySelector('.u-card-title')?.textContent?.trim() })));
        expect(privateCards.length).toBeGreaterThan(0);
        for (const card of privateCards) {
            expect(card.id).toBeTruthy();
            expect(card.name).toBeTruthy();
        }
        const leakedCards = await p2.locator('body').evaluate((body, cards) => {
            const text = body.textContent ?? '';
            const markup = body.innerHTML;
            return cards.filter(card => text.includes(card.id) || text.includes(card.name)
                || markup.includes(card.id) || markup.includes(card.name)).map(card => card.id);
        }, privateCards.map(card => ({ id: card.id!, name: card.name! })));
        expect(leakedCards).toEqual([]);
        await mkdir(path.resolve('temp/unmatched-e2e'), { recursive: true });
        await Promise.all([
            p1.screenshot({ timeout: 30000, path: path.resolve('temp/unmatched-e2e/06-online-p1.png') }),
            p2.screenshot({ timeout: 30000, path: path.resolve('temp/unmatched-e2e/07-online-p2.png') }),
        ]);
        await p1.locator('#board-svg .space-node.selectable').first().click({ noWaitAfter: true });
        await expect(p1.locator('#action-controls [data-option-id]').first()).toBeVisible({ timeout: 30000 });
        await commandClick(p1, p1.locator('#action-controls [data-option-id]').first(), matchId);
        for (let i = 0; i < 3; i++) {
            await expect(p2.locator('#board-svg .space-node.selectable').first()).toBeVisible({ timeout: 30000 });
            const placement = await nearestSpace(p2, '#board-svg .space-node.selectable', 'P1');
            if (!placement) throw new Error('没有可真实命中的随从部署格');
            const placementIndex = await placement.target.getAttribute('data-space-index');
            const placementBox = await placement.target.boundingBox();
            if (!placementBox || !placementIndex) throw new Error('随从部署目标在点击前消失');
            await p2.mouse.click(placementBox.x + placement.position.x, placementBox.y + placement.position.y);
            await expect(p2.locator(`#board-svg .space-node[data-space-index="${placementIndex}"][data-fighter-owner="P2"]`)).toBeVisible({ timeout: 30000 });
        }
        const positions = (page: Page) => page.locator('#board-svg .space-node[data-fighter-owner]:not([data-fighter-owner=""])')
            .evaluateAll(nodes => nodes.map(node => `${node.getAttribute('data-space-index')}:${node.getAttribute('data-fighter-owner')}`).sort());
        if (await p1.locator('#maneuver-deck').isVisible({ timeout: 10000 }).catch(() => false)) {
        await p1.locator('#maneuver-deck').click({ noWaitAfter: true });
        await expect(p1.locator('#board-svg .space-node.movable-fighter').first()).toBeVisible({ timeout: 30000 });
        await p1.locator('#board-svg .space-node.movable-fighter').first().click({ noWaitAfter: true });
        const beforeMove = await positions(p1);
        expect(beforeMove.length).toBeGreaterThan(0);
        const destination = await nearestSpace(p1, '#board-svg .space-node.selectable', 'P2');
        if (!destination) throw new Error('移动阶段没有可真实命中的目标格');
        const destinationIndex = await destination.target.getAttribute('data-space-index');
        const destinationBox = await destination.target.boundingBox();
        if (!destinationBox || !destinationIndex) throw new Error('移动目标在点击前消失');
        await p1.mouse.click(destinationBox.x + destination.position.x, destinationBox.y + destination.position.y);
        await expect.poll(() => positions(p1), { timeout: 30000 }).not.toEqual(beforeMove);
        await expect.poll(async () => JSON.stringify(await positions(p2)) === JSON.stringify(await positions(p1)), { timeout: 30000 }).toBe(true);
        }
        const attack = await attackThroughOnlineUi(matchId, [p1, p2], nearestSpace);
        const attackId = attack.id, attackName = attack.name;
        await expect(p2.locator('#combat-clash')).toBeVisible({ timeout: 30000 });
        const cameraState = (page: Page) => page.locator('#playmat-3d-canvas').evaluate(canvas =>
            JSON.parse((canvas as HTMLCanvasElement).dataset.playmatStats ?? '{}'));
        await expect.poll(async () => (await cameraState(p2)).combatViewMode, { timeout: 5000 }).toBe('combat');
        const boardBox = await p2.locator('#board-svg').boundingBox();
        if (!boardBox) throw new Error('战斗时棋盘视口不可见');
        await p2.mouse.move(boardBox.x + boardBox.width / 2, boardBox.y + boardBox.height / 2);
        await p2.mouse.wheel(0, 480);
        await expect.poll(async () => (await cameraState(p2)).combatViewMode, { timeout: 5000 }).toBe('normal');
        await p2.mouse.wheel(0, -120);
        await expect.poll(async () => (await cameraState(p2)).combatViewMode, { timeout: 5000 }).toBe('combat');
        await pinchBoard(p2, false);
        await expect.poll(async () => (await cameraState(p2)).combatViewMode, { timeout: 5000 }).toBe('normal');
        await pinchBoard(p2, true);
        await expect.poll(async () => (await cameraState(p2)).combatViewMode, { timeout: 5000 }).toBe('combat');
        expect(attackId).toBeTruthy();
        expect(attackName).toBeTruthy();
        const defenderDom = await p2.locator('body').evaluate(body => body.innerText + '\n' + body.outerHTML);
        expect(defenderDom).not.toContain(attackId!);
        const defenderRevealedText = await p2.locator('#combat-clash, #combat-results-banner, #opponent-hud, #prompt-banner, #action-controls, #log-box')
            .evaluateAll(nodes => nodes.map(node => node.textContent ?? '').join('\n'));
        expect(defenderRevealedText).not.toContain(attackName);

        const battleOut = path.resolve('temp/unmatched-audit/gameplay/battle');
        await mkdir(battleOut, { recursive: true });
        const battleImages: any[] = [];
        async function battleCapture(page: Page, name: string) {
            const metrics = await page.evaluate(() => {
                const broken = [...document.images].filter(i => i.currentSrc && i.complete && !i.naturalWidth).map(i => i.currentSrc);
                const root = document.querySelector('.unmatched-board-root')!.getBoundingClientRect();
                return {brokenImages: broken, overflow: {left:root.left,top:root.top,right:root.right,bottom:root.bottom,width:innerWidth,height:innerHeight}, stingers: document.querySelectorAll('#event-stingers .event-stinger').length, clashVisible: !!document.querySelector('#combat-clash:not(.hidden)'), resultVisible: !!document.querySelector('#combat-results-banner:not(.hidden)')};
            });
            await page.screenshot({timeout:30000,path:path.join(battleOut, name+'.png')});
            battleImages.push({path:name+'.png', ...metrics, combinedErrors:[...errors]});
            await writeFile(path.join(battleOut,'metrics.json'),JSON.stringify({status:'partial',images:battleImages},null,2));
        }
        await battleCapture(p2, 'defense-choice-desktop');
        await p2.setViewportSize({width:844,height:390});
        await battleCapture(p2, 'defense-choice-mobile');
        const defenseCard = p2.locator('#hand-list .u-card.clickable').first();
        await expect(defenseCard).toBeVisible({timeout:30000});
        const defenseInstance = await defenseCard.getAttribute('data-instance-id');
        expect(defenseInstance).toBeTruthy();
        await defenseCard.click();
        await battleCapture(p2, 'after-defense-mobile');
        await battleCapture(p1, 'after-defense-desktop');
        const request = p1.locator('.game-undo-only-hud [data-fab-id="undo-request"]');
        await expect(request).toBeVisible({timeout:30000});
        await request.click();
        await p1.getByRole('button',{name:'申请撤回',exact:true}).last().click();
        const review = p2.locator('.game-undo-only-hud [data-fab-id="undo-review"]');
        await expect(review).toBeVisible({timeout:30000});
        await review.click();
        await p2.getByRole('button',{name:/同意|批准/}).last().click();
        await expect(p2.locator(`#hand-list .u-card.clickable[data-instance-id="${defenseInstance}"]`)).toBeVisible({timeout:30000});
        await battleCapture(p2, 'undo-approved-mobile');
        expect(errors).toEqual([]);
    } catch (error) {
        console.log(JSON.stringify({ errors: errors.slice(0, 10), p1: (await p1.locator('body').innerText().catch(() => '')).slice(0, 300), p2: (await p2.locator('body').innerText().catch(() => '')).slice(0, 300) }));
        throw error;
    } finally {
        await Promise.all(contexts.map(context => context.close()));
    }
});
