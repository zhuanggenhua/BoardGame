import { expect, test, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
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

test('大厅进入本地对局，行动并认输', async ({ page }) => {
    test.setTimeout(240000);
    const output = path.resolve('temp/unmatched-e2e');
    await mkdir(output, { recursive: true });
    const errors: string[] = [];
    const audioResponses = new Set<string>();
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => {
        if (message.type() === 'error' && !isExternalCatalogResourceError(message.text(), message.location().url)) {
            errors.push(`${message.text()} ${message.location().url}`);
        }
    });
    page.on('response', response => {
        if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`);
        if (response.status() < 400 && /common\/audio\/.*Card%20(?:Take|Placing)%20001\.ogg/i.test(response.url())) audioResponses.add(response.url());
    });
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto('/');
    const card = page.locator('[data-game-id="unmatched"]');
    await expect(card).toBeVisible({ timeout: 60000 });
    await expect(card).not.toContainText(/施工中|开发中|under construction/i);
    await expect.poll(() => card.locator('img').first().evaluate(image => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    await page.screenshot({ path: path.join(output, '01-lobby.png') });
    await card.locator('.platform-game-open').click();
    await page.getByRole('button', { name: /同屏本地|本地同屏|Local/i }).click();
    await expect(page.locator('.unmatched-board-root .u-setup-left')).toBeVisible({ timeout: 60000 });
    await checkImages(page, 'configure');
    await page.screenshot({ path: path.join(output, '02-configure.png') });
    await page.locator('#u-game-type').selectOption('single');
    await page.locator('[data-fe-action="edit-hero-1"]').click();
    await expect(page.locator('[data-hero-stage="Alice"]')).toHaveAttribute('data-model-loaded', 'true', { timeout: 60000 });
    await checkImages(page, 'configure-hero');
    await page.screenshot({ path: path.join(output, '02b-configure-hero.png') });
    for (const hero of ['BruceLee', 'MuhammadAli']) {
        await page.locator(`[data-fe-action="choose-hero-${hero}Deck"]`).click();
        const portrait = page.locator(`[data-hero-stage="${hero}"] .u-hero-stage-fallback`);
        await expect(portrait).toBeVisible();
        await expect.poll(() => portrait.evaluate(image => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    }
    await page.locator('[data-fe-action="choose-hero-AliceDeck"]').click();
    await page.locator('[data-fe-action="confirm-hero-pick"]').click();
    await page.locator('[data-fe-action="next-hero-1"]').click();
    await page.locator('[data-fe-action="start-match-now"]').click();
    await expect(page.locator('#playmat-3d-canvas')).toBeVisible({ timeout: 60000 });
    await expect(page.locator('.platform-global-fab')).toHaveCount(0);
    await expect.poll(async () => {
        const stats = await page.locator('#playmat-3d-canvas').getAttribute('data-playmat-stats');
        return stats ? JSON.parse(stats).triangles : 0;
    }, { timeout: 60000 }).toBeGreaterThan(0);
    // 主相机统一后所有棋子共用前景画布。实时模型就绪才会隐藏对应的静态图。
    await expect(page.locator('canvas.world-actors')).toBeVisible({ timeout: 60000 });
    await expect.poll(() => page.locator('#board-svg [data-fighter-id] > image[visibility="hidden"]').count(),
        { timeout: 60000 }).toBeGreaterThan(0);
    const selectable = page.locator('#board-svg .space-node.selectable').first();
    await expect(selectable).toBeVisible({ timeout: 60000 });
    await selectable.click();
    await expect(page.locator('#maneuver-deck')).toBeVisible({ timeout: 90000 });
    await checkImages(page, 'playmat-1080p');
    await page.screenshot({ path: path.join(output, '03-playmat-1080p.png') });
    await page.locator('#maneuver-deck').click();
    const fighter = page.locator('#board-svg .space-node.movable-fighter').first();
    await expect(fighter).toBeVisible({ timeout: 30000 });
    await fighter.click();
    await page.locator('#board-svg .space-node.selectable').first().click();
    await page.setViewportSize({ width: 1024, height: 504 });
    await expect.poll(() => page.locator('.unmatched-board-root').evaluate(element => element.getBoundingClientRect().bottom), { timeout: 15000 }).toBeLessThanOrEqual(504);
    await expect.poll(async () => {
        const stats = await page.locator('#playmat-3d-canvas').getAttribute('data-playmat-stats');
        return stats ? JSON.parse(stats).height : 0;
    }, { timeout: 15000 }).toBe(504);
    const geometry = await page.locator('.unmatched-board-root').evaluate(element => {
        const rect = element.getBoundingClientRect();
        return { x: rect.x, y: rect.y, right: rect.right, bottom: rect.bottom, viewportWidth: innerWidth, viewportHeight: innerHeight };
    });
    expect(geometry.x).toBeGreaterThanOrEqual(0);
    expect(geometry.y).toBeGreaterThanOrEqual(0);
    expect(geometry.right).toBeLessThanOrEqual(geometry.viewportWidth);
    expect(geometry.bottom).toBeLessThanOrEqual(geometry.viewportHeight);
    console.log(JSON.stringify({ stage: 'mobile', ...geometry }));
    await page.screenshot({ path: path.join(output, '04-playmat-1024x504.png') });
    await page.locator('#toggle-drawer-btn').click();
    await page.locator('#open-setup-btn').click();
    await page.locator('[data-fe-action="open-confirm-resign"]').click();
    await page.locator('[data-fe-action="confirm-resign"]').click();
    await expect(page.locator('[data-prefab="prompt_GameResults"]')).toBeVisible({ timeout: 60000 });
    await page.setViewportSize({ width: 1920, height: 1080 });
    await expect(page.locator('.u-result-winner .u-hero-stage-results')).toHaveAttribute('data-loaded', 'true', { timeout: 60000 });
    await checkImages(page, 'results');
    await page.screenshot({ path: path.join(output, '08-results.png') });
    await page.locator('[data-fe-action="platform-rematch"]').click();
    await expect(page.locator('.u-setup-left')).toBeVisible({ timeout: 60000 });
    await page.locator('[data-fe-action="start-match-now"]').click();
    await expect(page.locator('#playmat-3d-canvas')).toBeVisible({ timeout: 60000 });
    await expect(page.locator('.platform-global-fab')).toHaveCount(0);
    await page.locator('#toggle-drawer-btn').click();
    await page.locator('#open-setup-btn').click();
    await page.locator('[data-fe-action="open-confirm-resign"]').click();
    await page.locator('[data-fe-action="confirm-resign"]').click();
    await expect(page.locator('[data-prefab="prompt_GameResults"]')).toBeVisible({ timeout: 60000 });
    await page.locator('[data-fe-action="go-landing-from-results"]').click();
    await expect(page).toHaveURL(/\/play\/unmatched\/home/, { timeout: 60000 });
    await expect(page.locator('[data-prefab="NavigationButtons"]')).toBeVisible({ timeout: 60000 });
    await expect(page.locator('.platform-global-fab')).toHaveCount(0);
    await page.locator('[data-fe-action="open-confirm-exit"]').click();
    await page.locator('[data-fe-action="confirm-exit"]').click();
    await expect(page).toHaveURL(/\/\?game=unmatched/, { timeout: 30000 });
    await expect(page.locator('[data-game-id="unmatched"] .platform-game-open')).toBeVisible({ timeout: 60000 });
    expect(audioResponses.size).toBeGreaterThan(0);
    console.log(JSON.stringify({ stage: 'audio', successfulRequests: audioResponses.size }));
    expect(errors).toEqual([]);
});

test('本地传玩切换时遮住上一位玩家手牌', async ({ page }) => {
    test.setTimeout(120000);
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    page.on('response', response => { if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`); });
    await page.goto('/');
    await page.locator('[data-game-id="unmatched"] .platform-game-open').click({ timeout: 60000 });
    await page.getByRole('button', { name: /同屏本地|本地同屏|Local/i }).click();
    await expect(page.locator('.u-setup-left')).toBeVisible({ timeout: 60000 });
    await page.locator('[data-fe-action="start-match-now"]').click();
    await expect(page.locator('#board-svg .space-node.selectable').first()).toBeVisible({ timeout: 60000 });
    const p1Card = await page.locator('#hand-list .u-card').first().getAttribute('data-card-id');
    await page.locator('#board-svg .space-node.selectable').first().click();
    await page.locator('#action-controls [data-option-id]').first().click();
    const curtain = page.locator('#pass-to-player[open]');
    await expect(curtain).toBeVisible({ timeout: 30000 });
    await expect(page.locator('#hand-list .u-card')).toHaveCount(0);
    await curtain.locator('button').click();
    await expect(page.locator('#board-svg .space-node.selectable').first()).toBeVisible({ timeout: 30000 });
    if (p1Card) expect(await page.locator('#hand-list').innerHTML()).not.toContain(p1Card);
    expect(errors).toEqual([]);
});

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
            p1.screenshot({ timeout: 30000, path: path.resolve('temp/unmatched-e2e/06-online-p1.png') }),
            p2.screenshot({ timeout: 30000, path: path.resolve('temp/unmatched-e2e/07-online-p2.png') }),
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
                const attack = p1.locator('#hand-list .u-card.clickable').filter({ has: p1.locator('.source-hand-type.Attack, .source-hand-type.Versatile') }).first();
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
                // 等两个客户端都收到换手，避免向上一席重复提交结束回合。
                const nextSeat = active === '0' ? '1' : '0';
                await Promise.all([p1, p2].map(client =>
                    expect(client.locator('.unmatched-board-root')).toHaveAttribute('data-active-seat', nextSeat, { timeout: 30000 })));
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

test('教程真实入口的原版提示推进', async ({ page }) => {
    test.setTimeout(180000);
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => {
        if (message.type() === 'error' && !isExternalCatalogResourceError(message.text(), message.location().url)) {
            errors.push(`${message.text()} ${message.location().url}`);
        }
    });
    page.on('response', response => { if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`); });
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto('/play/unmatched/tutorial');
    const guide = page.locator('#tutorial-guide');
    await expect(guide).toBeVisible({ timeout: 90000 });
    const root = page.locator('.unmatched-board-root');
    await expect(root).toHaveAttribute('data-board', 'Sarpedon');
    await expect(root).toHaveAttribute('data-heroes', 'AliceDeck,MedusaDeck');
    await expect(page.getByTestId('tutorial-overlay-card')).toHaveCount(0);
    await expect(page.locator('.platform-global-fab')).toHaveCount(0);
    const first = await guide.getAttribute('data-tutorial-key');
    await guide.locator('button').first().click();
    await expect(guide).not.toHaveAttribute('data-tutorial-key', first ?? '');
    await checkImages(page, 'tutorial');
    await mkdir(path.resolve('temp/unmatched-e2e'), { recursive: true });
    await page.screenshot({ path: path.resolve('temp/unmatched-e2e/05-tutorial.png') });
    let reachedAiTurn = false;
    for (let step = 0; step < 90; step++) {
        if (!(await root.count())) throw new Error(`教程棋盘已卸载: ${(await page.locator('body').innerText()).slice(0, 300)}; errors=${JSON.stringify(errors.slice(0, 5))}`);
        const turn = Number(await root.getAttribute('data-turn'));
        const active = await root.getAttribute('data-active-seat');
        if (turn >= 2 && active === '1') {
            const actions = Number(await root.getAttribute('data-actions'));
            await expect.poll(async () => Number(await root.getAttribute('data-actions')), { timeout: 15000 }).toBeGreaterThan(actions);
            reachedAiTurn = true;
            break;
        }
        if (active === '1') { await page.waitForTimeout(250); continue; }
        const next = guide.locator('button').first();
        if (await next.isVisible()) { await next.click(); }
        else if (await page.locator('#maneuver-deck').isVisible()) { await page.locator('#maneuver-deck').click(); }
        else if (await page.locator('#board-svg .space-node.attackable').first().isVisible()) { await page.locator('#board-svg .space-node.attackable').first().click(); }
        else if (await page.locator('#board-svg .space-node.selectable').first().isVisible()) { await page.locator('#board-svg .space-node.selectable').first().click(); }
        else if (await page.locator('#board-svg .space-node.movable-fighter').first().isVisible()) { await page.locator('#board-svg .space-node.movable-fighter').first().click(); }
        else if (await page.locator('#hand-list .u-card.clickable').first().isVisible()) { await page.locator('#hand-list .u-card.clickable').first().click(); }
        else if (await page.locator('#primary-hex-btn').isVisible()) { await page.locator('#primary-hex-btn').click(); }
        else if (await page.locator('#end-turn-btn').isVisible()) { await page.locator('#end-turn-btn').click(); }
        await page.waitForTimeout(300);
    }
    expect(reachedAiTurn).toBe(true);
    expect(errors).toEqual([]);
});

test('详情页开始游戏进入原版独立主页并打通联机与对局返回链路', async ({ page }) => {
    test.setTimeout(180000);
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => {
        if (message.type() === 'error' && !isExternalCatalogResourceError(message.text(), message.location().url)) {
            errors.push(`${message.text()} ${message.location().url}`);
        }
    });
    page.on('response', response => { if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`); });
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto('/');
    await page.locator('[data-game-id="unmatched"] .platform-game-open').click({ timeout: 60000 });
    await page.getByTestId('game-details-start-standalone').click();
    await expect(page).toHaveURL(/\/play\/unmatched\/home/, { timeout: 60000 });
    await expect(page.locator('[data-prefab="NavigationButtons"]')).toBeVisible({ timeout: 60000 });
    await checkImages(page, 'standalone-landing');
    await mkdir(path.resolve('temp/unmatched-e2e'), { recursive: true });
    await page.screenshot({ path: path.resolve('temp/unmatched-e2e/00-standalone-landing.png') });

    await page.locator('[data-fe-action="go-online-play"]').click();
    await expect(page.locator('[data-prefab="Browser"]')).toBeVisible({ timeout: 30000 });
    await page.locator('[data-fe-action="go-create-online"]').click();
    await expect(page.locator('[data-fe-action="confirm-create-online"]')).toBeVisible({ timeout: 30000 });
    await page.locator('[data-fe-action="confirm-create-online"]').click();
    await expect(page).toHaveURL(/\/play\/unmatched\/match\/.+returnTo=/, { timeout: 60000 });
    await expect(page.locator('[data-fe-action="confirm-online-ready"]')).toBeVisible({ timeout: 60000 });
    await expect(page.locator('.platform-global-fab')).toHaveCount(0);
    await page.screenshot({ path: path.resolve('temp/unmatched-e2e/09-waiting-room.png') });
    await page.locator('[data-prefab="btn_Leave"][data-fe-action="leave-online-room"]').click();
    await expect(page).toHaveURL(/\/play\/unmatched\/home/, { timeout: 30000 });
    await expect(page.locator('[data-prefab="NavigationButtons"]')).toBeVisible({ timeout: 30000 });

    await page.locator('[data-fe-action="go-local-play"]').click();
    await page.locator('[data-fe-action="pick-single"]').click();
    await page.locator('[data-fe-action="start-match-now"]').click();
    await expect(page).toHaveURL(/\/play\/unmatched\/local\?/, { timeout: 30000 });
    await expect(page.locator('#playmat-3d-canvas')).toBeVisible({ timeout: 60000 });
    await expect(page.locator('.platform-global-fab')).toHaveCount(0);
    await page.locator('#toggle-drawer-btn').click();
    await page.locator('#open-setup-btn').click();
    await page.locator('[data-fe-action="return-main-from-playmat"]').click();
    await expect(page).toHaveURL(/\/play\/unmatched\/home/, { timeout: 30000 });
    await expect(page.locator('[data-prefab="NavigationButtons"]')).toBeVisible({ timeout: 30000 });

    await page.locator('[data-fe-action="open-confirm-exit"]').click();
    await page.locator('[data-fe-action="confirm-exit"]').click();
    await expect(page).toHaveURL(/\/\?game=unmatched/, { timeout: 30000 });
    expect(errors).toEqual([]);
});
