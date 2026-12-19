import { getGameServerBaseURL } from '../helpers/common';
import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { getMatchState } from '../helpers/state-injection';

type UnmatchedE2ECore = {
    phase: string;
    activeSeatId: string | null;
    commandHistory: unknown[];
    views: Record<string, {
        pendingSelection?: {
            id: string;
            type: string;
            actionsRemaining?: number;
            options?: Array<{ id?: string; spaceIndex?: number }>;
            movableFighters?: Array<{ fighterId: string; spaceIndices: number[] }>;
        };
        spaces?: Array<{ index?: number; fighterId?: string | null; fighterOwnerId?: string | null }>;
    }>;
};

async function clickHitTestedTarget(page: Page, target: Locator, label: string) {
    await expect(target).toBeVisible({ timeout: 30000 });
    let hitCheck: {
        point: { x: number; y: number } | null;
        hits: Array<{ x: number; y: number; top: string }>;
        rect: { left: number; top: number; width: number; height: number };
    } | null = null;
    await expect.poll(async () => {
        hitCheck = await target.evaluate(node => {
        const rect = node.getBoundingClientRect();
        const candidates = [[0.5, 0.5], [0.4, 0.5], [0.6, 0.5], [0.5, 0.4], [0.5, 0.6]];
        const hits: Array<{ x: number; y: number; top: string }> = [];
        for (const [xRatio, yRatio] of candidates) {
            const x = rect.left + rect.width * xRatio;
            const y = rect.top + rect.height * yRatio;
            const stack = document.elementsFromPoint(x, y);
            const hit = stack[0];
            hits.push({ x, y, top: stack.slice(0, 3).map(item => `${item.tagName.toLowerCase()}#${item.id}.${String(item.getAttribute('class') ?? '').replace(/\s+/g, '.')}`).join(' > ') });
            if (hit && node.contains(hit)) return { point: { x, y }, hits, rect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height } };
        }
        return { point: null, hits, rect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height } };
        });
        return hitCheck.point;
    }, { timeout: 30000, message: `${label} must expose a real hit point; ${JSON.stringify(hitCheck)}` }).toBeTruthy();
    if (!hitCheck?.point) throw new Error(`${label} lost its hit point after polling`);
    await page.mouse.click(hitCheck.point.x, hitCheck.point.y);
}

async function clickBoardNode(page: Page, selector: string) {
    await clickHitTestedTarget(page, page.locator(selector), `selector ${selector}`);
}

test('四席 2v2 在线对局启动、同步并隔离手牌', async ({ browser }) => {
    // Four WebGL views plus per-image authority records and eight full-screen
    // captures; individual interaction deadlines remain 15/30 seconds.
    test.setTimeout(360000);
    const contexts: BrowserContext[] = [];
    const pages: Page[] = [];
    const errors: string[] = [];
    let matchId = '';

    try {
        for (let seat = 0; seat < 4; seat += 1) {
            const context = await browser.newContext();
            contexts.push(context);
            const page = await context.newPage();
            pages.push(page);
            page.setDefaultTimeout(15000);
            page.setDefaultNavigationTimeout(30000);
            page.on('pageerror', error => errors.push(error.message));
            page.on('console', message => {
                if (message.type() === 'error') errors.push(message.text());
            });
            await page.setViewportSize({ width: 1920, height: 1080 });
            await page.goto('/play/unmatched/home');
            await expect(page.locator('[data-fe-action="go-online-play"]')).toBeVisible({ timeout: 90000 });
        }

        await pages[0].locator('[data-fe-action="go-online-play"]').click();
        await expect(pages[0].locator('[data-fe-action="go-create-online"]')).toBeVisible({ timeout: 90000 });
        await pages[0].locator('[data-fe-action="go-create-online"]').click();
        const playerCount = pages[0].locator('#u-player-count');
        await expect(playerCount).toBeVisible();
        await playerCount.selectOption('4');
        await expect(playerCount).toHaveValue('4');
        const hostMatchNavigation = pages[0].waitForURL(/\/play\/unmatched\/match\/[^/?]+/);
        await pages[0].locator('[data-fe-action="confirm-create-online"]').click();
        await hostMatchNavigation;
        matchId = new URL(pages[0].url()).pathname.split('/').at(-1) ?? '';
        expect(matchId).toBeTruthy();

        for (let seat = 1; seat < 4; seat += 1) {
            const page = pages[seat];
            await page.locator('[data-fe-action="go-online-play"]').click();
            const roomRow = page.locator(`[data-fe-action="select-room-${matchId}"]`);
            try { await expect(roomRow).toBeVisible({ timeout: 30000 }); }
            catch (error) {
                console.log(JSON.stringify({stage:'missing-room',seat,matchId,identity:await page.evaluate(()=>localStorage.getItem('guest_id')),hostUrl:pages[0].url(),room:await pages[0].request.get(`${getGameServerBaseURL()}/games/unmatched/${matchId}`).then(r=>r.json()).catch(()=>null)}));
                throw error;
            }
            await expect(roomRow).toContainText(`${seat}/4`);
            await roomRow.click();
            const joinNavigation = page.waitForURL(/\/play\/unmatched\/match\/[^/?]+/);
            await page.locator('[data-fe-action="join-selected-room"]').click();
            await joinNavigation;
            expect(new URL(page.url()).searchParams.get('playerID')).toBe(String(seat));
        }

        for (const page of pages) {
            await expect(page.locator('[data-fe-action="confirm-online-ready"]')).toBeVisible({ timeout: 90000 });
        }

        for (let seat = 0; seat < pages.length; seat += 1) {
            await pages[seat].locator('[data-fe-action="confirm-online-ready"]').click();
            await expect.poll(async () => {
                const state = await getMatchState(matchId, pages[0]);
                return (state.core as { seats?: Array<{ ready: boolean }> } | undefined)?.seats?.[seat]?.ready;
            }, { timeout: 30000, message: `席位 ${seat} 的准备状态必须写入服务端权威对局状态` }).toBe(true);
        }
        await expect(pages[0].locator('[data-fe-action="start-online-match"]')).toBeEnabled({ timeout: 30000 });
        await pages[0].locator('[data-fe-action="start-online-match"]').click();
        await expect.poll(async () => (await getMatchState(matchId, pages[0])).core.phase, {
            timeout: 30000,
            message: '房主开始命令必须推进服务端权威对局阶段',
        }).toBe('playing');

        let setupSteps = 0;
        for (; setupSteps < 40; setupSteps += 1) {
            const authoritative = await getMatchState(matchId, pages[0]);
            const core = authoritative.core as UnmatchedE2ECore;
            const seatId = core.activeSeatId;
            const pending = seatId ? core.views[seatId]?.pendingSelection : undefined;
            if (!seatId || !pending || !['PlaceSidekick', 'ChoicePrompt'].includes(pending.type)) break;

            const activePage = pages[Number(seatId)];
            expect(activePage, `seat ${seatId} must be connected during its setup placement`).toBeTruthy();
            if (pending.type === 'PlaceSidekick') {
                const option = pending.options?.[0];
                expect(option?.spaceIndex, `seat ${seatId} must have a legal sidekick placement`).toBeDefined();
                const selector = `#board-svg .space-node.selectable[data-space-index="${option!.spaceIndex}"]`;
                await clickBoardNode(activePage!, selector);
            } else {
                const optionId = pending.options?.[0]?.id;
                expect(optionId, `seat ${seatId} must have a legal prompt choice`).toBeTruthy();
                const optionButton = activePage!.locator(`#action-controls [data-option-id="${optionId}"]`);
                await clickHitTestedTarget(activePage!, optionButton, `seat ${seatId} option ${optionId}`);
            }

            const previousCommandCount = core.commandHistory.length;
            await expect.poll(async () => {
                const updated = (await getMatchState(matchId, pages[0])).core as UnmatchedE2ECore;
                return updated.commandHistory.length;
            }, { timeout: 30000, message: `seat ${seatId} 的部署选择必须写入权威命令历史` }).toBeGreaterThan(previousCommandCount);
        }
        expect(setupSteps).toBeGreaterThan(0);
        expect(setupSteps).toBeLessThan(40);
        const startedCore = (await getMatchState(matchId, pages[0])).core as UnmatchedE2ECore;
        expect(startedCore.phase).toBe('playing');
        console.log(JSON.stringify({ setupSteps, activeSeatId: startedCore.activeSeatId, pending: startedCore.activeSeatId ? startedCore.views[startedCore.activeSeatId]?.pendingSelection?.type : null,
            ownersByView: Object.fromEntries(Object.entries(startedCore.views).map(([seat, view]) => [seat, [...new Set((view.spaces ?? []).map(space => space.fighterOwnerId).filter(Boolean))].sort()])) }));
        for (let viewSeat = 0; viewSeat < pages.length; viewSeat += 1) {
            const page = pages[viewSeat];
            await expect.poll(() => page.locator('.unmatched-board-root').getAttribute('data-phase'), { timeout: 90000 }).toBe('playing');
            const renderedOwners = await page.locator('#board-svg .space-node[data-fighter-owner]').evaluateAll(nodes => [...new Set(nodes
                .map(node => node.getAttribute('data-fighter-owner')).filter((owner): owner is string => Boolean(owner)))].sort());
            console.log(JSON.stringify({ viewSeat, renderedOwners }));
            for (const owner of ['P1', 'P2', 'P3', 'P4']) {
                await expect(page.locator(`#board-svg .space-node[data-fighter-owner="${owner}"]`).first()).toBeVisible({ timeout: 30000 });
            }
            await expect(page.locator('#team-hud .team-hud-item.ally')).toHaveCount(1);
            await expect(page.locator('#team-hud .team-hud-item.enemy')).toHaveCount(1);
            const teammateId = `P${((viewSeat + 2) % 4) + 1}`;
            const teammate = page.locator(`#team-hud .team-hud-item.ally[data-player-id="${teammateId}"]`);
            await expect(teammate).toHaveCount(1);
            await expect(teammate).toHaveAttribute('aria-label', /队友|Ally/);
        }

        const firstTurn = (await getMatchState(matchId, pages[0])).core as UnmatchedE2ECore;
        const firstTurnChoice = firstTurn.views['0']?.pendingSelection;
        expect(firstTurn.activeSeatId).toBe('0');
        expect(firstTurnChoice?.type).toBe('ChooseAction');
        expect(firstTurnChoice?.actionsRemaining).toBe(2);
        const commandCountBeforeManeuver = firstTurn.commandHistory.length;
        await expect(pages[0].locator('#maneuver-deck')).toBeVisible({ timeout: 30000 });
        await pages[0].locator('#maneuver-deck').click();
        await expect.poll(async () => {
            const core = (await getMatchState(matchId, pages[0])).core as UnmatchedE2ECore;
            return core.views['0']?.pendingSelection?.type;
        }, { timeout: 30000, message: '通过机动牌堆发起的真实行动必须进入机动选择阶段' }).toBe('ManeuverStep');

        const maneuverCore = (await getMatchState(matchId, pages[0])).core as UnmatchedE2ECore;
        const maneuver = maneuverCore.views['0']?.pendingSelection;
        const movingFighter = maneuver?.movableFighters?.[0];
        const destinationIndex = movingFighter?.spaceIndices[0];
        expect(maneuver?.type).toBe('ManeuverStep');
        expect(movingFighter?.fighterId).toBeTruthy();
        expect(destinationIndex).toBeDefined();
        const origin = maneuverCore.views['0']?.spaces?.find(space => space.fighterId === movingFighter!.fighterId);
        expect(origin?.index).toBeDefined();
        expect(destinationIndex).not.toBe(origin?.index);
        await clickBoardNode(pages[0], `#board-svg .space-node[data-space-index="${origin!.index}"]`);
        await clickBoardNode(pages[0], `#board-svg .space-node.selectable[data-space-index="${destinationIndex}"]`);
        await expect.poll(async () => {
            const core = (await getMatchState(matchId, pages[0])).core as UnmatchedE2ECore;
            return core.views['0']?.spaces?.find(space => space.index === destinationIndex)?.fighterId;
        }, { timeout: 30000, message: '机动落点点击必须写入服务端棋盘位置' }).toBe(movingFighter!.fighterId);
        await expect(pages[0].locator('#primary-hex-btn')).toBeVisible({ timeout: 30000 });
        await pages[0].locator('#primary-hex-btn').click();
        await expect.poll(async () => {
            const core = (await getMatchState(matchId, pages[0])).core as UnmatchedE2ECore;
            return core.views['0']?.pendingSelection?.type;
        }, { timeout: 30000, message: '确认机动后应回到当前玩家剩余行动选择' }).toBe('ChooseAction');
        const afterManeuver = (await getMatchState(matchId, pages[0])).core as UnmatchedE2ECore;
        expect(afterManeuver.phase).toBe('playing');
        expect(afterManeuver.activeSeatId).toBe('0');
        expect(afterManeuver.views['0']?.pendingSelection?.actionsRemaining).toBe(1);
        expect(afterManeuver.commandHistory).toHaveLength(commandCountBeforeManeuver + 3);
        for (let viewSeat = 0; viewSeat < pages.length; viewSeat += 1) {
            const page = pages[viewSeat];
            const seatId = String(viewSeat);
            await expect.poll(async () => {
                const core = (await getMatchState(matchId, pages[0])).core as UnmatchedE2ECore;
                return core.views[seatId]?.spaces?.find(space => space.index === destinationIndex)?.fighterId;
            }, {
                timeout: 30000,
                message: `席位 ${seatId} 的服务端视角必须收到机动落点`,
            }).toBe(movingFighter!.fighterId);
            await expect.poll(async () => page.locator(`#board-svg .space-node[data-space-index="${destinationIndex}"] [data-fighter-id="${movingFighter!.fighterId}"]`).count(), {
                timeout: 30000,
                message: `席位 ${seatId} 的真实棋盘画面必须渲染机动后的战士位置`,
            }).toBe(1);
        }

        const privateHands = await Promise.all(pages.map(async page => {
            await expect.poll(() => page.locator('#hand-list .u-card').count(), { timeout: 30000 }).toBeGreaterThan(0);
            return page.locator('#hand-list .u-card').evaluateAll(cards => cards.map(card => card.getAttribute('data-card-id')).filter((id): id is string => Boolean(id)));
        }));
        for (let owner = 0; owner < pages.length; owner += 1) {
            expect(privateHands[owner].length).toBeGreaterThan(0);
            for (let viewer = 0; viewer < pages.length; viewer += 1) {
                if (viewer === owner) continue;
                const otherMarkup = await pages[viewer].locator('body').innerHTML();
                for (const cardId of privateHands[owner]) expect(otherMarkup).not.toContain(cardId);
            }
        }

        const landscapePage = pages[1]!;
        await landscapePage.setViewportSize({ width: 1194, height: 540 });
        await expect.poll(() => landscapePage.locator('.unmatched-board-root').evaluate(node => {
            const bounds = node.getBoundingClientRect();
            return [Math.round(bounds.width), Math.round(bounds.height)];
        }), { timeout: 10000, message: '横屏重排完成后根画布应与浏览器视口同步' }).toEqual([1194, 540]);
        await expect(landscapePage.locator('.unmatched-board-root')).toHaveClass(/phone-prefab/);
        await expect(landscapePage.locator('#team-hud .team-hud-item')).toHaveCount(2);
        const hudGeometry = await landscapePage.evaluate(() => {
            const rect = (node: Element | null) => {
                if (!node) return null;
                const bounds = node.getBoundingClientRect();
                return { left: bounds.left, top: bounds.top, right: bounds.right, bottom: bounds.bottom };
            };
            const components = (selector: string) => [...document.querySelectorAll(selector)].map(node => ({
                className: String(node.getAttribute('class') ?? ''),
                display: getComputedStyle(node).display,
                visibility: getComputedStyle(node).visibility,
                rect: rect(node),
            }));
            return {
                viewport: { width: window.innerWidth, height: window.innerHeight, root: rect(document.querySelector('.unmatched-board-root')) },
                teamCards: components('#team-hud .team-hud-item'),
                opponentPaintedParts: components('#opponent-hud .opponent-source-backer-phone, #opponent-hud .opponent-source-portrait-phone, #opponent-hud .opponent-source-name, #opponent-hud .opponent-source-heart, #opponent-hud .opponent-source-stat'),
                selfPaintedParts: components('#self-hud .self-source-backer-phone, #self-hud .self-portrait-phone, #self-hud .self-name-text, #self-hud .self-heart, #self-hud .hud-stat-chip'),
                hand: rect(document.querySelector('#hand-list')),
            };
        });
        console.log(JSON.stringify({ landscapeSeat: 1, hudGeometry }));
        const overlaps = (a: { left: number; top: number; right: number; bottom: number }, b: { left: number; top: number; right: number; bottom: number }) =>
            Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
        for (const card of hudGeometry.teamCards) {
            expect(card.display).not.toBe('none');
            expect(card.visibility).toBe('visible');
            expect(card.rect?.left).toBeGreaterThanOrEqual(0);
            expect(card.rect?.right).toBeLessThanOrEqual(hudGeometry.viewport.width);
            expect(card.rect?.top).toBeGreaterThanOrEqual(0);
            expect(card.rect?.bottom).toBeLessThanOrEqual(hudGeometry.viewport.height);
            for (const part of hudGeometry.opponentPaintedParts) {
                if (part.display === 'none' || part.visibility !== 'visible' || !card.rect || !part.rect) continue;
                expect(overlaps(card.rect, part.rect), `${card.className} overlaps ${part.className}`).toBe(false);
            }
        }

        const runId = `${Date.now()}-${matchId}`;
        const screenshotDir = path.resolve('temp/unmatched-team-hud', runId);
        await mkdir(screenshotDir, { recursive: true });
        const sourceRevision = createHash('sha256').update(['app.mjs', 'styles.css', 'team-player-hud.mjs', 'team-player-hud.css', 'hud-materials.mjs', 'frontend-screens.mjs'].map(file => readFileSync(path.resolve('src/games/unmatched/ui', file))).map(bytes => bytes.toString('utf8')).join('\n')).digest('hex');
        const trace: any = { gameId:'unmatched', evidenceCategory:'independent', chainId:'team-hud', sourceRun:runId, sourceRevision, matchId, steps:[], uiStates:[] };
        async function captureHud(page: Page, name: string) {
            const read = async () => ({
                visible: { url:page.url(), hudCount:await page.locator('#team-hud .team-hud-item').count(), dialogOpen:await page.locator('#advanced-info').isVisible() },
                authoritative: { matchId, phase:(await getMatchState(matchId,pages[0])).core.phase },
            });
            const before = await read();
            const image = path.join(screenshotDir,name);
            await page.screenshot({ path:image, type:'png', fullPage:false });
            const after = await read();
            expect(after.visible.hudCount).toBe(2);
            expect(after.authoritative.phase).toBe('playing');
            const id = `hud-${trace.steps.length+1}`;
            trace.steps.push({ id, action:`查看${name.replace('.png','')}`, before, after, assertions:[{name:'two-extra-seats',actual:after.visible.hudCount,expected:2},{name:'online-playing',actual:after.authoritative.phase,expected:'playing'}] });
            trace.uiStates.push({ id, stepId:id, change:name.includes('详情')?'panel':'layout', viewport:name.includes('桌面')||name.includes('详情')||name.includes('首个')?'desktop':'mobile', path:name, sha256:createHash('sha256').update(readFileSync(image)).digest('hex') });
        }

        await captureHud(pages[0], '四席首个机动与队伍HUD.png');
        await captureHud(landscapePage, '四席横屏HUD.png');
        for (let seat = 0; seat < pages.length; seat++) {
            await pages[seat].setViewportSize({ width: 1920, height: 1080 });
            await expect.poll(() => pages[seat].locator('#team-hud img').evaluateAll(nodes => nodes.filter(node => !(node as HTMLImageElement).complete || !(node as HTMLImageElement).naturalWidth).length), {timeout:30000}).toBe(0);
            await captureHud(pages[seat], `席位${seat + 1}桌面.png`);
        }
        await clickHitTestedTarget(pages[0], pages[0].locator('#team-hud .ally .hud-advanced-hitbox'), '队友详情');
        await expect(pages[0].locator('#advanced-info')).toBeVisible();
        await captureHud(pages[0], '队友详情.png');
        await pages[0].locator('#advanced-info .prefab-dialog-close').click();
        await pages[0].setViewportSize({ width: 844, height: 390 });
        await pages[0].evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
        await captureHud(pages[0], '手机横屏.png');
        expect(errors).toEqual([]);
        trace.status = 'PASS'; trace.outcome = '四席同步与手牌隔离通过，队友详情可打开并关闭';
        await writeFile(path.join(screenshotDir,'behavior.json'), JSON.stringify(trace,null,2));
        console.log('HUD_EVIDENCE_DIR=' + screenshotDir);
        expect(errors).toEqual([]);
    } finally {
        await Promise.all(contexts.map(context => context.close()));
    }
});
