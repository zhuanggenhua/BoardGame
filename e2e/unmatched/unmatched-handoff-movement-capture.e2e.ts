import { expect, test, type Page } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { getGameServerBaseURL, joinMatchViaAPI, seedMatchCredentials } from '../helpers/common';
import { getMatchState } from '../helpers/state-injection';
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
    console.log('CAPTURE_CONTRACT_SHA256', createHash('sha256').update(readFileSync('temp/unmatched-handoff-v3-capture-contract.json')).digest('hex'));
    test.setTimeout(240000);
    const baseURL = testInfo.project.use.baseURL;
    const viewWidth = Number(process.env.CLOSEOUT_VIEW_WIDTH || 1920);
    const viewHeight = Number(process.env.CLOSEOUT_VIEW_HEIGHT || 1080);
    const videoWidth = Math.min(viewWidth, 1280);
    const videoHeight = Math.round(viewHeight * videoWidth / viewWidth);
    const video = process.env.PW_RECORD_VIDEO === 'true'
        ? { recordVideo: { dir: testInfo.outputPath('battle-video'), size: { width: videoWidth, height: videoHeight } } }
        : {};
    const contexts = await Promise.all([browser.newContext({ baseURL, ...video }), browser.newContext({ baseURL, ...video })]);
    const [p1, p2] = await Promise.all(contexts.map(context => context.newPage()));
    for (const page of [p1, p2]) {
        await page.addInitScript(() => {
            let last = '';
            const inspect = () => {
                const node = document.querySelector('#combat-clash:not(.hidden)');
                const timing = node?.getAttribute('data-timing') || '';
                if (timing && timing !== last) {
                    last = timing;
                    const rect = (selector: string) => { const r = document.querySelector(selector)?.getBoundingClientRect(); return r && {left:Math.round(r.left),top:Math.round(r.top),right:Math.round(r.right),bottom:Math.round(r.bottom)}; };
                    console.log('CLOSEOUT_TIMING ' + timing + ' ' + performance.now().toFixed(0));
                    console.log('CLOSEOUT_GEOM ' + JSON.stringify({timing,view:[innerWidth,innerHeight],bar:rect('.combat-timing-bar'),leftCard:rect('.combat-side-wing.left .combat-card-slot'),rightCard:rect('.combat-side-wing.right .combat-card-slot'),score:rect('#combat-results-banner')}));
                }
            };
            new MutationObserver(inspect).observe(document, {subtree:true,childList:true,attributes:true,attributeFilter:['data-timing','class']});
        });
        page.on('console', message => { if (message.text().startsWith('CLOSEOUT_TIMING')) console.log(message.text()); });
    }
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
        await page.setViewportSize({ width: viewWidth, height: viewHeight });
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
        await mkdir(path.resolve('temp/unmatched-handoff-normalized-e2e'), { recursive: true });
        await Promise.all([
            p1.screenshot({ path: path.resolve('temp/unmatched-handoff-normalized-e2e/06-online-p1.png') }),
            p2.screenshot({ path: path.resolve('temp/unmatched-handoff-normalized-e2e/07-online-p2.png') }),
        ]);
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
        await expect(p1.locator('#turn-stinger')).toBeHidden({ timeout: 30000 });
        await expect(p1.locator('.authoritative-draw-card')).toHaveCount(0, { timeout: 30000 });
        await p1.locator('#board-svg .space-node.movable-fighter[data-space-index="8"]').click();
        const positions = (page: Page) => page.locator('#board-svg .space-node[data-fighter-owner]:not([data-fighter-owner=""])')
            .evaluateAll(nodes => nodes.map(node => `${node.getAttribute('data-space-index')}:${node.getAttribute('data-fighter-owner')}`).sort());
        const beforeMove = await positions(p1);
        expect(beforeMove.length).toBeGreaterThan(0);
        const movementOut = path.resolve(process.env.CLOSEOUT_HAND_OUT || 'temp/unmatched-same-hand-current');
        await mkdir(movementOut, { recursive: true });
        await p1.screenshot({ path: path.join(movementOut, 'movement-before.png') });
        const movementBeforeState = await getMatchState(matchId, p1, { playerId: '0', credentials: p1Credential });
        await p1.locator('#board-svg .space-node.selectable').first().click();
        await expect.poll(() => positions(p1), { timeout: 30000 }).not.toEqual(beforeMove);
        await expect.poll(async () => JSON.stringify(await positions(p2)) === JSON.stringify(await positions(p1)), { timeout: 30000 }).toBe(true);
        await p1.waitForTimeout(1500);
        await p1.screenshot({ path: path.join(movementOut, 'movement-after.png') });
        await writeFile(path.join(movementOut, 'movement-state.json'), JSON.stringify({ matchId, url: p1.url(), before: { visible: beforeMove, authoritative: movementBeforeState }, after: { visible: await positions(p1), authoritative: await getMatchState(matchId, p1, { playerId: '0', credentials: p1Credential }) } }));
        if (process.env.CLOSEOUT_MOVEMENT_ONLY === 'true') return;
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
                    await p1.waitForTimeout(5000);
                    const handBefore = await p1.locator('#hand-list .u-card').evaluateAll(nodes => nodes.map(node => node.getAttribute('data-instance-id')));
                    const attackIds = await p1.locator('#hand-list .u-card.clickable').filter({ has: p1.locator('.u-card-corner.Attack, .u-card-corner.Versatile') }).evaluateAll(nodes => nodes.map(node => node.getAttribute('data-instance-id')).filter(Boolean) as string[]);
                    console.log('SAME_HAND_START', JSON.stringify({ handBefore, attackIds }));
                    const schemeIds = await p1.locator('#hand-list .u-card.clickable').filter({ has: p1.locator('.u-card-corner.Scheme') }).evaluateAll(nodes => nodes.map(node => node.getAttribute('data-instance-id')).filter(Boolean) as string[]);
                    if (attackIds.length < 5 || !schemeIds.length) throw new Error('随机手牌不满足五攻一计策，保留为诊断');
                    const handOut = path.resolve(process.env.CLOSEOUT_HAND_OUT || 'temp/unmatched-same-hand-current'); await mkdir(handOut, { recursive: true });
                    async function recordState(label: string) {
                        const authoritative = await getMatchState(matchId, p1, { playerId: '0', credentials: p1Credential });
                        const visible = { url: p1.url(), hand: await p1.locator('#hand-list .u-card').evaluateAll(nodes => nodes.map(node => node.getAttribute('data-instance-id'))), prompt: await p1.locator('#action-title').innerText() };
                        await writeFile(path.join(handOut, `state-${label}.json`), JSON.stringify({ matchId, at: new Date().toISOString(), visible, authoritative }));
                    }
                    await recordState('initial');
                    async function restoreSameHand() {
                        for (let attempt = 0; attempt < 8; attempt++) {
                            const hand = await p1.locator('#hand-list .u-card').evaluateAll(nodes => nodes.map(node => node.getAttribute('data-instance-id')));
                            if (JSON.stringify(hand) === JSON.stringify(handBefore)) return;
                            const request = p1.locator('.game-undo-only-hud [data-fab-id="undo-request"]');
                            await expect(request).toBeVisible({timeout:30000});
                            const submit = p1.locator('button:not([data-fab-id])').filter({hasText:/^申请撤回$/}).last();
                            if (!(await submit.isVisible())) await request.click();
                            await submit.click();
                            const review = p2.locator('.game-undo-only-hud [data-fab-id="undo-review"]');
                            await expect(review).toBeVisible({timeout:30000});
                            const approve = p2.locator('button:not([data-fab-id])').filter({hasText:/同意|批准/}).last();
                            if (!(await approve.isVisible())) await review.click();
                            await approve.click(); await p1.waitForTimeout(1000);
                            console.log('SAME_HAND_UNDO_STEP', attempt + 1);
                        }
                        throw new Error('多步撤回后未恢复相同手牌');
                    }
                    for (let i = 0; i < attackIds.length; i++) {
                        const card = p1.locator(`#hand-list .u-card.clickable[data-instance-id="${attackIds[i]}"]`);
                        await card.click();
                        await expect(p1.locator(`#hand-list .u-card.selected[data-instance-id="${attackIds[i]}"]`)).toBeVisible();
                        for (const [label,width,height] of [['desktop',1920,1080],['mobile',844,390],['wide',1194,540]] as const) {
                            await p1.setViewportSize({width,height}); await p1.waitForTimeout(400);
                            await p1.screenshot({path:path.join(handOut, `attack-${i+1}-${label}.png`)});
                        }
                        await p1.setViewportSize({width:viewWidth,height:viewHeight});
                        const handAfter = await p1.locator('#hand-list .u-card').evaluateAll(nodes => nodes.map(node => node.getAttribute('data-instance-id')));
                        expect(handAfter).toEqual(handBefore);
                        console.log('SAME_HAND_SELECTED', JSON.stringify({ card:attackIds[i], handAfter }));
                        await recordState(`selected-${i + 1}`);
                    }
                    console.log('SAME_HAND_SCHEMES', JSON.stringify(schemeIds));
                    for (const id of schemeIds) {
                        await p1.locator(`#hand-list .u-card.clickable[data-instance-id="${id}"]`).click();
                        for (let n = 0; n < 18; n++) {
                            await p1.waitForTimeout(500);
                            const dialog = p1.locator('.selection-prefab[open]:visible').last();
                            if (await dialog.isVisible()) {
                                const option = dialog.locator('.selection-prefab-grid button').first();
                                if (await option.isVisible()) await option.click();
                                const confirm = dialog.locator('footer button:not(:disabled)').first();
                                if (await confirm.isVisible()) await confirm.click();
                            } else {
                                const finish = p1.locator('#primary-hex-btn');
                                const target = p1.locator('#board-svg .space-node.selectable').first();
                                if (await finish.isVisible() && await finish.isEnabled()) await finish.click();
                                else if (await target.isVisible()) await target.click();
                                else if (!(await p1.locator('#hand-list .u-card').evaluateAll((nodes, value) => nodes.some(node => node.getAttribute('data-instance-id') === value), id))) break;
                            }
                        }
                        const played = await p1.locator('#hand-list .u-card').evaluateAll((nodes, value) => nodes.some(node => node.getAttribute('data-instance-id') === value), id);
                        if (played) throw new Error(`计策未真实打出: ${id}`);
                        await p1.screenshot({path:path.join(handOut, `scheme-played-${id}.png`)});
                        await recordState(`scheme-${id}`);
                        console.log('SAME_HAND_SCHEME_PLAYED', id);
                        await restoreSameHand();
                        console.log('SAME_HAND_SCHEME_UNDONE', id);
                    }
                    for (const id of attackIds) {
                        await p1.locator(`#hand-list .u-card.clickable[data-instance-id="${id}"]`).click();
                        if (!(await p1.locator('#board-svg .space-node.attackable').count())) await p1.locator('#board-svg .space-node.selectable').first().click();
                        await p1.locator('#board-svg .space-node.attackable').first().click();
                        await expect(p2.locator('#combat-clash')).toBeVisible({timeout:30000});
                        await p1.screenshot({path:path.join(handOut, `attack-played-${id}.png`)});
                        await recordState(`played-${id}`);
                        console.log('SAME_HAND_ATTACK_PLAYED', id);
                        await restoreSameHand();
                        console.log('SAME_HAND_ATTACK_UNDONE', id);
                    }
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

                    const battleOut = path.resolve(process.env.CLOSEOUT_BATTLE_OUT || 'temp/unmatched-hand-branch-current');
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
                    for (let i = 0; i < 24; i++) {
                        await p1.waitForTimeout(700);
                        if (!(await p1.locator('#combat-clash').isVisible())) break;
                        for (const actor of [p1, p2]) {
                            const dialog = actor.locator('.selection-prefab[open]:visible').last();
                            if (await dialog.isVisible()) {
                                const skip = dialog.getByRole('button', { name: /跳过|跳過|skip/i }).first();
                                if (await skip.isVisible()) await skip.click();
                                else { const option = dialog.locator('button').first(); if (await option.isVisible()) await option.click(); }
                            } else {
                                const finish = actor.locator('#primary-hex-btn');
                                if (await finish.isVisible() && await finish.isEnabled()) await finish.click();
                                else {
                                    const fighter = actor.locator('#board-svg .space-node.movable-fighter').first();
                                    const target = actor.locator('#board-svg .space-node.selectable').first();
                                    if (await fighter.isVisible()) await fighter.click();
                                    else if (await target.isVisible()) await target.click();
                                }
                            }
                        }
                    }
                    await expect(p1.locator('#combat-clash')).toBeHidden({ timeout: 30000 });
                    await battleCapture(p1, 'resolved-desktop');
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
