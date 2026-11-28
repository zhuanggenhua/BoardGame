import { expect, test } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { FATE_EVENTS, FATE_MASTER_BY_ID, FATE_SERVANT_BY_ID, FATE_SITUATIONS } from '../../src/games/fate-domination/data';
import { createFateAttackDeck } from '../../src/games/fate-domination/domain/setup';
import { initContext } from '../helpers/common';
import { patchMatchState } from '../helpers/state-injection';
import { captureEvidenceSourceIdentity, releaseSourceSession, startSourceSession } from '../framework/sourceIdentity';
import { openFateRepresentativeBoard, type FateState } from './onlineRepresentativeBoard';

test('诊断教程规则管线的第十日自然结算边界', async ({ page, context, baseURL }) => {
    test.setTimeout(120_000);
    await initContext(context, { skipImageGate: false });
    await startSourceSession(context, baseURL!);
    try {
        const fixture = JSON.parse(execFileSync(process.execPath, ['--import', 'tsx', resolve('e2e/fate-domination/buildTutorialRoundFixture.ts')], { encoding: 'utf8', maxBuffer: 8_000_000 })) as {
            state: FateState; command: { type: string; payload: unknown; playerId: string };
        };
        const replay = fixture.state;
        const finalCommand = fixture.command;
        expect(finalCommand).toMatchObject({ type: 'RESOLVE_LOCATION', playerId: '2', payload: { locationId: 'recon' } });
        expect(replay.core).toMatchObject({ round: 10, situation: { id: 'sit12' } });
        const board = await openFateRepresentativeBoard(page, context, state => {
            const actualMatchId = state.sys.matchId;
            state.core = structuredClone(replay.core);
            state.sys = structuredClone(replay.sys);
            state.sys.matchId = actualMatchId;
        });
        const peer = board.connectPeer('2');
        try {
            await expect(page.getByTestId('fate-pixi-map-canvas-host')).toHaveAttribute('data-map-resource-status', 'ready', { timeout: 45000 });
            await expect(page.locator('[data-fate-card-loading]')).toHaveCount(0);
            await expect.poll(() => (peer.latestState as FateState | undefined)?.core.currentPlayerId).toBe('2');
            const frames = (async () => {
                const metadata = [];
                for (let frame = 0; frame < 10; frame++) {
                    await page.screenshot({ path: `temp/fate-natural-round-frame-${String(frame).padStart(2, '0')}.png` });
                    metadata.push(await page.evaluate(() => ({
                        round: document.querySelector('.fd-runtime-round')?.textContent ?? '',
                        situation: document.querySelector('[aria-label="检视天之杯"], [aria-label="检视身处地狱之门"]')?.getAttribute('aria-label') ?? null,
                        mapStatus: document.querySelector('[data-testid="fate-pixi-map-canvas-host"]')?.getAttribute('data-map-resource-status') ?? null,
                    })));
                }
                return metadata;
            })();
            expect(peer.sendCommand('RESOLVE_LOCATION', { locationId: 'recon' })).toBe(true);
            await expect.poll(async () => (await board.read()).core.round).toBe(11);
            const result = await board.read();
            expect(result.core.situation.id).toBe('sit13');
            await writeFile('temp/fate-natural-round-frames.json', JSON.stringify(await frames, null, 2));
            await expect(page.getByRole('button', { name: '检视天之杯', exact: true })).toBeVisible();
            await expect(page.locator('[data-fate-card-loading]')).toHaveCount(0, { timeout: 30000 });
            await captureEvidenceSourceIdentity(page, 'fate-domination');
        } finally { peer.disconnect(); }
    } finally { await releaseSourceSession(context); }
});

test('诊断在线局势切换时旧牌是否留在画面', async ({ page, context, baseURL }) => {
    test.setTimeout(120_000);
    await initContext(context, { skipImageGate: false });
    await startSourceSession(context, baseURL!);
    try {
    const oldSituation = FATE_SITUATIONS.find(card => card.id === 'sit12')!;
    const newSituation = FATE_SITUATIONS.find(card => card.id === 'sit13')!;
    const board = await openFateRepresentativeBoard(page, context, ({ core }) => {
        core.phase = 'action'; core.round = 10; core.currentPlayerId = '0';
        core.turnOrder = ['0', '1', '2']; core.currentTurnIndex = 0; core.situation = oldSituation; core.shintoEventFaceDown = true;
        // 暗置牌的正面必须是屏幕其他位置未加载的资源，才能验证翻面时的真实请求。
        const visibleAssets = new Set(core.currentEvents.miyama.map((event: {assetPath: string}) => event.assetPath));
        const hiddenEvent = FATE_EVENTS.find(event => !visibleAssets.has(event.assetPath))!;
        core.currentEvents.shinto = [hiddenEvent];
        core.battlefield.shinto.eventCards = [hiddenEvent];
        const seats = [['0', 'm_rin', 'servant-rider', 'workshop'], ['1', 'm_shinji', 'servant-medusa', 'shinto'], ['2', 'm_shirou_emiya', 'servant-saber', 'miyama']] as const;
        for (const [id, masterId, servantId, locationId] of seats) {
            const deck = createFateAttackDeck(id, servantId);
            const master = FATE_MASTER_BY_ID[masterId], servant = FATE_SERVANT_BY_ID[servantId];
            Object.assign(core.players[id], { masterId, servantId, locationId, deploymentSlot: 0,
                hand: deck.splice(0, 5), deck, skills: [...(master.skills ?? []), ...(servant.skillCards ?? [])].map((skill, index) => ({ ...skill, id: `${skill.id}:${index}` })) });
            core.battlefield[locationId].playerIds = [id];
        }
    });
    await expect(page.getByTestId('fate-pixi-map-canvas-host')).toHaveAttribute('data-map-resource-status', 'ready');
    await expect(page.getByRole('button', { name: '检视身处地狱之门' })).toHaveCount(1);
    await page.screenshot({ path: 'temp/fate-situation-before.png' });
    let release!: () => void;
    let requested!: () => void;
    let finished!: () => void;
    const waiting = new Promise<void>(resolve => { release = resolve; });
    const seenRequest = new Promise<void>(resolve => { requested = resolve; });
    const routeFinished = new Promise<void>(resolve => { finished = resolve; });
    await page.route('**/*heavens-feel*', async route => { requested(); await waiting; await route.continue(); finished(); });
    const matchId = decodeURIComponent(new URL(page.url()).pathname.split('/').at(-1)!);
    const frames: Array<{ frame: number; round: string; situation: string | null; mapStatus: string | null }> = [];
    const recordFrames = (async () => {
        for (let frame = 0; frame < 10; frame++) {
            await page.screenshot({ path: `temp/fate-transition-frame-${String(frame).padStart(2, '0')}.png` });
            const visible = await page.evaluate(() => ({
                round: document.querySelector('.fd-runtime-round')?.textContent ?? '',
                situation: document.querySelector('[aria-label="检视天之杯"], [aria-label="检视身处地狱之门"]')?.getAttribute('aria-label') ?? null,
                mapStatus: document.querySelector('[data-testid="fate-pixi-map-canvas-host"]')?.getAttribute('data-map-resource-status') ?? null,
            }));
            frames.push({ frame, ...visible });
        }
    })();
    await patchMatchState(matchId, { core: { round: 11, situation: newSituation } } as any, page);
    await expect.poll(async () => (await board.read()).core.situation.id).toBe('sit13');
    await expect(page.getByRole('button', { name: '检视天之杯' })).toHaveCount(1);
    console.log('[切换首帧状态]', JSON.stringify({ round: (await board.read()).core.round,
        situation: (await board.read()).core.situation.id,
        mapStatus: await page.getByTestId('fate-pixi-map-canvas-host').getAttribute('data-map-resource-status') }));
    await page.screenshot({ path: 'temp/fate-situation-immediate.png' });
    await recordFrames;
    await writeFile('temp/fate-transition-frames.json', JSON.stringify(frames, null, 2));
    console.log('[切换连续帧]', JSON.stringify(frames));
    const intercepted = await Promise.race([seenRequest.then(() => true), new Promise<boolean>(resolve => setTimeout(() => resolve(false), 5000))]);
    expect(intercepted, '必须实际延迟新局势图，才能检查加载中画面').toBe(true);
    console.log('[局势切换诊断]', JSON.stringify({ intercepted, mapStatus: await page.getByTestId('fate-pixi-map-canvas-host').getAttribute('data-map-resource-status') }));
    // 新素材继续被请求拦截，等待实际渲染帧而不是只检查状态更新后的瞬间。
    await page.waitForTimeout(1000);
    await expect(page.getByRole('status').filter({ hasText: '地图资源加载中' })).toBeVisible();
    console.log('[加载提示样式]', await page.getByRole('status').filter({ hasText: '地图资源加载中' }).evaluate(element => {
        const style = getComputedStyle(element), box = element.getBoundingClientRect();
        const front = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
        return JSON.stringify({ color: style.color, fontSize: style.fontSize, opacity: style.opacity, front: front?.className });
    }));
    await page.screenshot({ path: 'temp/fate-situation-pending.png' });
    release();
    if (intercepted) await routeFinished;
    await expect(page.getByTestId('fate-pixi-map-canvas-host')).toHaveAttribute('data-map-resource-status', 'ready', { timeout: 30000 });
    await expect(page.getByRole('status').filter({ hasText: '地图资源加载中' })).toHaveCount(0);
    await page.screenshot({ path: 'temp/fate-situation-ready.png' });

    // 新都事件由暗置翻面。拦截该牌真实图，观察同一位置是否保留旧牌背。
    const current = await board.read();
    const event = current.core.currentEvents.shinto[0];
    expect(event).toBeTruthy();
    await expect(page.getByRole('button', { name: '检视新都暗置事件' })).toHaveCount(1);
    const imageName = event.assetPath.split('/').at(-1)!;
    let releaseEvent!: () => void;
    let requestedEvent!: () => void;
    let finishedEvent!: () => void;
    const eventWaiting = new Promise<void>(resolve => { releaseEvent = resolve; });
    const eventRequested = new Promise<void>(resolve => { requestedEvent = resolve; });
    const eventFinished = new Promise<void>(resolve => { finishedEvent = resolve; });
    await page.route(`**/*${imageName}*`, async route => { requestedEvent(); await eventWaiting; await route.continue(); finishedEvent(); });
    await patchMatchState(matchId, { core: { shintoEventFaceDown: false } } as any, page);
    await expect.poll(async () => (await board.read()).core.shintoEventFaceDown).toBe(false);
    const eventIntercepted = await Promise.race([eventRequested.then(() => true), new Promise<boolean>(resolve => setTimeout(() => resolve(false), 5000))]);
    expect(eventIntercepted, '必须实际延迟事件正面图，才能检查翻面加载中的画面').toBe(true);
    console.log('[事件翻面诊断]', JSON.stringify({ event: event.name, eventIntercepted }));
    await page.waitForTimeout(1000);
    await expect(page.getByRole('status').filter({ hasText: '地图资源加载中' })).toBeVisible();
    await page.screenshot({ path: 'temp/fate-event-pending.png' });
    releaseEvent();
    if (eventIntercepted) await eventFinished;
    await expect(page.getByTestId('fate-pixi-map-canvas-host')).toHaveAttribute('data-map-resource-status', 'ready', { timeout: 30000 });
    await expect(page.getByRole('status').filter({ hasText: '地图资源加载中' })).toHaveCount(0);
    await page.screenshot({ path: 'temp/fate-event-ready.png' });
    await captureEvidenceSourceIdentity(page, 'fate-domination');
    } finally {
        await releaseSourceSession(context);
    }
});
