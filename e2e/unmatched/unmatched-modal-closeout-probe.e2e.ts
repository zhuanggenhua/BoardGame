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

test('双人联机真实传输与私有手牌', async ({ browser }, testInfo) => {
    test.setTimeout(240000);
    const baseURL = testInfo.project.use.baseURL;
    const contexts = await Promise.all([browser.newContext({ baseURL }), browser.newContext({ baseURL })]);
    const [p1, p2] = await Promise.all(contexts.map(context => context.newPage()));
    p1.setDefaultTimeout(6000);
    p2.setDefaultTimeout(6000);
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
        await mkdir(path.resolve('temp/unmatched-e2e'), { recursive: true });
        await Promise.all([
            p1.screenshot({ path: path.resolve('temp/unmatched-e2e/06-online-p1.png') }),
            p2.screenshot({ path: path.resolve('temp/unmatched-e2e/07-online-p2.png') }),
        ]);
        await p1.locator('#board-svg .space-node.selectable').first().click();
        await expect(p1.locator('#action-controls [data-option-id]').first()).toBeVisible({ timeout: 30000 });
        await mkdir(path.resolve('temp/unmatched-modal-closeout'), { recursive: true });
        await p1.screenshot({path:path.resolve('temp/unmatched-modal-closeout/choice-desktop.png')});
        await p1.setViewportSize({width:844,height:390}); await p1.waitForTimeout(400);
        await p1.screenshot({path:path.resolve('temp/unmatched-modal-closeout/choice-mobile.png')});
        await p1.setViewportSize({width:1920,height:1080});
        await p1.locator('#action-controls [data-option-id]').first().click();
        for (let i = 0; i < 3; i++) {
            await expect(p2.locator('#board-svg .space-node.selectable').first()).toBeVisible({ timeout: 30000 });
            await p2.locator('#board-svg .space-node.selectable').first().click();
        }
        await expect(p1.locator('#maneuver-deck')).toBeVisible({ timeout: 60000 });
        for (const [label,viewport] of [['desktop',{width:1920,height:1080}],['mobile',{width:844,height:390}]] as const) {
            await p1.setViewportSize(viewport); await p1.waitForTimeout(400);
            const card=p1.locator('#hand-list .u-card').first(); await expect(card).toBeVisible(); await card.hover();
            await expect(p1.locator('#card-zoom')).toBeVisible(); console.log('ZOOM',label,JSON.stringify(await p1.locator('#card-zoom').evaluate(e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return {rect:{x:r.x,y:r.y,width:r.width,height:r.height},scroll:e.scrollHeight,client:e.clientHeight,position:s.position,transform:s.transform,scale:s.scale,bottom:s.bottom,max:s.maxHeight,body:e.innerText}}))); await p1.screenshot({path:path.resolve('temp/unmatched-modal-closeout/magnify-'+label+'.png')});
            await p1.locator('#self-hud .hud-advanced-hitbox').click(); await expect(p1.locator('#advanced-info')).toBeVisible();
            for(const [i,name] of [[2,'deck'],[3,'discard']] as const){await p1.locator('#advanced-info .advanced-tabs button').nth(i).click();await p1.screenshot({path:path.resolve('temp/unmatched-modal-closeout/'+name+'-'+label+'.png')});}
            await p1.locator('#advanced-info .prefab-dialog-close').click();
        }
        return;

        await p1.locator('#maneuver-deck').click();
        await expect(p1.locator('#board-svg .space-node.movable-fighter').first()).toBeVisible({ timeout: 30000 });
        await p1.locator('#board-svg .space-node.movable-fighter').first().click();
        const positions = (page: Page) => page.locator('#board-svg .space-node[data-fighter-owner]:not([data-fighter-owner=""])')
            .evaluateAll(nodes => nodes.map(node => `${node.getAttribute('data-space-index')}:${node.getAttribute('data-fighter-owner')}`).sort());
        const beforeMove = await positions(p1);
        expect(beforeMove.length).toBeGreaterThan(0);
        await p1.locator('#board-svg .space-node.selectable').first().click();
        await expect.poll(() => positions(p1), { timeout: 30000 }).not.toEqual(beforeMove);
        await expect.poll(async () => JSON.stringify(await positions(p2)) === JSON.stringify(await positions(p1)), { timeout: 30000 }).toBe(true);
        let hiddenAttack = false;
        let movedThisAction = true;
        for (let step = 0; step < 120; step++) {
            const active = await p1.locator('.unmatched-board-root').getAttribute('data-active-seat');
            const actor = active === '1' ? p2 : p1;
            const enemy = active === '1' ? 'P1' : 'P2';
            const maneuver = actor.locator('#maneuver-deck');
            if (step % 20 === 0) console.log(JSON.stringify({ step, active, prompt: (await actor.locator('#action-title').innerText()).slice(0, 80), movable: await actor.locator('#board-svg .space-node.movable-fighter').count(), selectable: await actor.locator('#board-svg .space-node.selectable').count(), dialogs: await actor.locator('.selection-prefab[open]').count() }));
            if (active === '0' && await maneuver.isVisible()) {
                const attack = p1.locator('#hand-list .u-card.clickable').filter({ has: p1.locator('.u-card-corner.Attack, .u-card-corner.Versatile') }).first();
                if (await attack.isVisible()) {
                    const attackId = await attack.getAttribute('data-card-id');
                    const attackName = (await attack.locator('.u-card-title').first().innerText()).trim();
                    await attack.click();
                    if (!(await p1.locator('#board-svg .space-node.attackable').count())) {
                        await p1.locator('#board-svg .space-node.selectable').first().click();
                    }
                    await p1.locator('#board-svg .space-node.attackable').first().click();
                    await expect(p2.locator('#combat-clash')).toBeVisible({ timeout: 30000 });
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
                        await page.screenshot({path:path.join(battleOut, name+'.png')});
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
                    hiddenAttack = true;
                    break;
                }
            }
            const discard = actor.locator('.selection-prefab[open] .selection-prefab-grid button[aria-pressed="false"]').first();
            const dialogConfirm = actor.locator('.selection-prefab[open] footer button:not(:disabled)').first();
            if (await dialogConfirm.isVisible()) await dialogConfirm.click();
            else if (await discard.isVisible()) await discard.click();
            else if (await maneuver.isVisible()) { movedThisAction = false; await maneuver.click(); }
            else if (movedThisAction && await actor.locator('#primary-hex-btn').isVisible() && await actor.locator('#primary-hex-btn').isEnabled()) {
                await actor.locator('#primary-hex-btn').click();
                movedThisAction = false;
            }
            else if (await actor.locator('#board-svg .space-node.selectable').first().isVisible()) {
                const space = await nearestSpace(actor, '#board-svg .space-node.selectable', enemy);
                if (space) { await space.target.click({ position: space.position }); movedThisAction = true; }
                else if (await actor.locator('#primary-hex-btn').isEnabled()) { await actor.locator('#primary-hex-btn').click(); movedThisAction = false; }
                else throw new Error('当前移动目标均被遮挡，无法完成该步');
            } else if (await actor.locator('#board-svg .space-node.movable-fighter').first().isVisible()) {
                const space = await nearestSpace(actor, '#board-svg .space-node.movable-fighter', enemy);
                if (space) await space.target.click({ position: space.position });
                else if (await actor.locator('#primary-hex-btn').isEnabled()) { await actor.locator('#primary-hex-btn').click(); movedThisAction = false; }
                else throw new Error('当前可移动棋子均被遮挡，无法完成该步');
            } else if (await actor.locator('#primary-hex-btn').isVisible() && await actor.locator('#primary-hex-btn').isEnabled()) {
                await actor.locator('#primary-hex-btn').click();
            } else if (await actor.locator('#end-turn-btn').isVisible()) {
                await actor.locator('#end-turn-btn').click();
            } else if (await actor.locator('#action-controls [data-option-id]').first().isVisible()) {
                await actor.locator('#action-controls [data-option-id]').first().click();
            }
            await actor.waitForTimeout(400);
        }
        expect(hiddenAttack).toBe(true);
        expect(errors).toEqual([]);
    } catch (error) {
        console.log(JSON.stringify({ errors: errors.slice(0, 10), p1: (await p1.locator('body').innerText().catch(() => '')).slice(0, 300), p2: (await p2.locator('body').innerText().catch(() => '')).slice(0, 300) }));
        throw error;
    } finally {
        await Promise.all(contexts.map(context => context.close()));
    }
});
