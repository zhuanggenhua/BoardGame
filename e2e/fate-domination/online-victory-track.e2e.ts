import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { FATE_MASTERS, FATE_SERVANT_BY_ID } from '../../src/games/fate-domination/data';
import { createFateAttackDeck } from '../../src/games/fate-domination/domain/setup';
import { createEvidenceScreenshotRun, getEvidenceScreenshotPathInDirectory } from '../framework/evidenceScreenshots';
import { captureEvidenceSourceIdentity, releaseSourceSession, startSourceSession } from '../framework/sourceIdentity';
import { initContext } from '../helpers/common';
import { openFateRepresentativeBoard } from './onlineRepresentativeBoard';

const scoreScenarios = [
    { name: '七席同分', points: [0, 0, 0, 0, 0, 0, 0], eliminatedSeat: undefined, viewports: [[1366, 768], [1100, 660], [1169, 719], [1280, 720]] },
    { name: '多处分值与淘汰', points: [0, 1, 13, 13, 30, 39, 42], eliminatedSeat: 1, viewports: [[1169, 719], [1280, 720]] },
];

for (const { name, points, eliminatedSeat, viewports } of scoreScenarios) {
test(`在线${name}时在默认视角查看计分轨`, async ({ page, context, baseURL }, testInfo) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: viewports[0][0], height: viewports[0][1] });
    await initContext(context, { skipImageGate: false });
    await startSourceSession(context, baseURL!);
    try {
        const { matchId, read } = await openFateRepresentativeBoard(page, context, ({ core }) => {
            core.phase = 'preparation';
            core.round = eliminatedSeat === undefined ? 2 : 11;
            for (const [index, id] of core.playerIds.entries()) {
                core.players[id].masterId = FATE_MASTERS[index].id;
                core.players[id].victoryPoints = points[index];
                core.players[id].eliminated = index === eliminatedSeat;
            }
            const cu = FATE_SERVANT_BY_ID['servant-cu-chulainn'];
            const deck = createFateAttackDeck('0', cu.id);
            Object.assign(core.players['0'], {
                servantId: cu.id, hand: deck.slice(0, 3), deck: deck.slice(3),
                skills: cu.skillCards!.map((skill, index) => ({ ...skill, id: `${skill.id}:${index}` })),
            });
        }, 7);
        const { stagingDir } = await createEvidenceScreenshotRun(testInfo, { requireChineseName: true });
        await expect(page.getByTestId('fate-pixi-map-canvas-host')).toHaveAttribute('data-map-resource-status', 'ready');
        // 全层正式界面核对常驻对手栏无裁切与截断。
        for (const [width, height] of viewports) {
            await page.setViewportSize({ width, height });
            const clippedSeats = await page.locator('.fd-runtime-seat').evaluateAll(nodes => nodes.filter(node => {
                const list = node.closest('.fd-runtime-seat-list')!.getBoundingClientRect();
                const seat = node.getBoundingClientRect();
                return seat.top < list.top - 1 || seat.bottom > list.bottom + 1;
            }).map(node => node.getAttribute('data-tutorial-id')));
            expect(clippedSeats, `${width}×${height} 所有对手席位应同时可见`).toEqual([]);
            const clippedStats = await page.locator('.fd-runtime-seat-summary > span').evaluateAll(nodes =>
                nodes.filter(node => node.scrollWidth > node.clientWidth + 1).map(node => ({ text: node.textContent, available: node.clientWidth, required: node.scrollWidth })));
            expect(clippedStats, `${width}×${height} 对手的战果、魔力和手牌数均不能截断`).toEqual([]);
        }

        // 测试场景层与地图内 H 区计分轨本体时，临时隐藏非关联 HUD 与手牌层。
        await page.goto(`/play/fate-domination/match/${matchId}?playerID=0&fateUiLayers=scene`, { waitUntil: 'domcontentloaded' });
        await expect(page.getByTestId('fate-domination-board')).toHaveAttribute('data-fate-isolated-layers', 'scene', { timeout: 30_000 });
        await expect(page.getByTestId('fate-pixi-map-canvas-host')).toHaveAttribute('data-map-resource-status', 'ready');
        const track = page.getByRole('group', { name: '棋盘战果表' });
        const markers = track.locator('[data-fate-victory-seat]');
        await expect(markers).toHaveCount(7);
        const state = (await read()).core;
        expect(state.playerIds.map(id => state.players[id].victoryPoints)).toEqual(points);
        await expect.poll(() => markers.evaluateAll(nodes => nodes.every(node => !!node.querySelector('img')?.naturalWidth))).toBe(true);
        if (eliminatedSeat !== undefined) {
            await expect(track.locator(`[data-fate-victory-seat="${eliminatedSeat}"]`)).toHaveAttribute('data-eliminated', 'true');
            await expect(track.getByLabel('玩家 7：42 战果', { exact: true })).toHaveText('42');
        }
        for (const [width, height] of viewports) {
            await page.setViewportSize({ width, height });
            await page.getByRole('button', { name: '复位', exact: true }).click();
            await expect(markers.first()).toBeVisible();
            const hiddenForegroundOverlaps = await markers.evaluateAll(nodes => nodes.some(node => {
                const mark = node.getBoundingClientRect();
                return Array.from(document.querySelectorAll('.fd-runtime-hand-grid .fd-runtime-card-shell, .fd-runtime-seat-row, .fd-phase-control')).some(control => {
                    if (getComputedStyle(control).visibility === 'hidden') return false;
                    const box = control.getBoundingClientRect();
                    return mark.left < box.right && mark.right > box.left && mark.top < box.bottom && mark.bottom > box.top;
                });
            }));
            expect(hiddenForegroundOverlaps, `${width}×${height} 场景层隔离模式下不应保留可见前景遮挡`).toBe(false);
            const inViewport = await markers.evaluateAll(nodes => nodes.every(node => {
                const rect = node.getBoundingClientRect();
                return rect.left >= 0 && rect.top >= 0 && rect.right <= innerWidth + 1 && rect.bottom <= innerHeight + 1;
            }));
            expect(inViewport, `${width}×${height} 场景层默认视图应完整展示 H 区所有计分标记`).toBe(true);
            await page.screenshot({ path: getEvidenceScreenshotPathInDirectory(stagingDir, `${width}×${height}-${name}场景层隔离`, { requireChineseName: true, format: 'png' }) });
        }
        const defaultMarkerPosition = await markers.first().boundingBox();
        const zoomReadout = page.locator('.fd-runtime-camera-controls > span');
        const defaultZoom = await zoomReadout.innerText();
        await page.mouse.move(525, 160);
        await page.mouse.wheel(0, -210);
        await expect(zoomReadout).not.toHaveText(defaultZoom);
        expect(await markers.first().boundingBox()).not.toEqual(defaultMarkerPosition);
        await writeFile(join(stagingDir, 'source-identity.json'), JSON.stringify(await captureEvidenceSourceIdentity(page, 'fate-domination'), null, 2));
    } finally { await releaseSourceSession(context); }
});
}
