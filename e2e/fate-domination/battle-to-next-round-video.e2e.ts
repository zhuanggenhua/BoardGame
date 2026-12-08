import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { FATE_EVENTS, FATE_MASTER_BY_ID, FATE_SERVANT_BY_ID, FATE_SITUATIONS } from '../../src/games/fate-domination/data';
import type { FateDominationCore } from '../../src/games/fate-domination/domain';
import { createFateAttackDeck } from '../../src/games/fate-domination/domain/setup';
import { initContext } from '../helpers/common';
import { releaseSourceSession, startSourceSession } from '../framework/sourceIdentity';
import { openFateRepresentativeBoard, type FateState } from './onlineRepresentativeBoard';

test.use({ viewport: { width: 1280, height: 720 }, video: 'on' });
test.beforeAll(() => {
    if (process.env.PW_RECORD_VIDEO !== 'true') {
        throw new Error('动效证据必须设置 PW_RECORD_VIDEO=true，才能保留通过用例的录屏');
    }
});

async function waitForBoardArtwork(page: Page) {
    await expect(page.getByTestId('fate-pixi-map-canvas-host')).toHaveAttribute('data-map-resource-status', 'ready', { timeout: 45_000 });
    await expect.poll(() => page.locator('.fd-runtime-avatar img').evaluateAll((images) =>
        images.length > 0 && images.every((img) => (img as HTMLImageElement).complete && (img as HTMLImageElement).naturalWidth > 0),
    ), { timeout: 45_000 }).toBe(true);
}

async function waitForFgoCharacters(page: Page, servantIds: string[]) {
    await expect.poll(() => page.evaluate(async (ids) => {
        const url = '/src/games/fate-domination/fgo-runtime/fgoPreload.ts';
        const assets = await import(/* @vite-ignore */ url);
        return ids.every((id) => Boolean(assets.loadedFgoCharacter(id)));
    }, servantIds), { timeout: 90_000, intervals: [400] }).toBe(true);
}

function setupDualBattlefieldCore(
    core: FateDominationCore,
    mode: 'fgo-clash' | 'unrevealed-clash',
) {
    core.turnOrder = ['0', '1', '2', '3'];
    core.phaseCompletedPlayerIds = ['1', '2', '3'];
    core.currentPlayerId = '0';
    core.currentTurnIndex = 0;
    core.situation = FATE_SITUATIONS.find((item) => item.id === 'sit1') ?? core.situation;
    const miyamaEvent = FATE_EVENTS.find((item) => item.id === 'fuyuki_E3')!;
    const shintoEvent = FATE_EVENTS.find((item) => item.id === 'fuyuki_E4') ?? FATE_EVENTS.find((item) => item.id === 'fuyuki_E2')!;
    core.miyamaEvent = miyamaEvent;
    core.shintoEvent = shintoEvent;
    core.shintoEventFaceDown = false;
    core.currentEvents = { miyama: [miyamaEvent], shinto: [shintoEvent] };
    core.battlefield.miyama = { ...core.battlefield.miyama, playerIds: ['0', '1'], eventCards: [miyamaEvent] };
    core.battlefield.shinto = { ...core.battlefield.shinto, playerIds: ['2', '3'], eventCards: [shintoEvent] };
    core.battlefield.recon = { ...core.battlefield.recon, playerIds: [] };
    core.battlefield.workshop = { ...core.battlefield.workshop, playerIds: [] };
    core.pendingChoice = { kind: null };

    // 严格遵守“只选已实施角色”规定：四席全员仅选用已实装完整 FGO 动作模型的阿尔托莉雅、美杜莎、库·丘林。
    const isRevealed = mode === 'fgo-clash';
    const seats: Array<[string, string, string, 'miyama' | 'shinto', number, boolean]> = [
        ['0', 'm_waver', 'servant-saber', 'miyama', 0, isRevealed],
        ['1', 'm_kirei', 'servant-medusa', 'miyama', 1, isRevealed],
        ['2', 'm_shinji', 'servant-cu-chulainn', 'shinto', 0, isRevealed],
        ['3', 'm_iliya', 'servant-medusa', 'shinto', 1, isRevealed],
    ];
    for (const [seat, masterId, servantId, loc, slot, seatRevealed] of seats) {
        const player = core.players[seat];
        const master = FATE_MASTER_BY_ID[masterId];
        player.masterId = masterId;
        player.servantId = servantId;
        player.mana = master.initMana ?? 4;
        player.commandSpells = master.initialCommandSpells ?? 3;
        player.skills = [...(master.skills ?? []), ...FATE_SERVANT_BY_ID[servantId].skillCards]
            .map((skill, index) => ({ ...skill, id: `${skill.id}:${seat}-${index}` }));
        player.locationId = loc;
        player.deploymentSlot = slot;
        player.isRevealed = seatRevealed;
        player.hand = [];
        player.deck = createFateAttackDeck(seat, servantId);
        player.activeAttackIds = [];
        player.activeSkills = [];
    }

    for (const winnerSeat of ['0', '2']) {
        const winner = core.players[winnerSeat];
        const strongAttack = winner.deck.find((card) => card.definitionId === 'cardB1')!;
        winner.hand = [strongAttack];
        winner.deck = winner.deck.filter((card) => card.id !== strongAttack.id);
        winner.activeAttackIds = [strongAttack.id];
    }

    // 真实规则：战斗阶段最后一位玩家点击「完成战斗操作」后自动按序触发全战场结算，不再预置 locations 手动步骤。
    core.phase = 'battle';
    delete core.battleResolution;
}

test('代表态动效短片 1：双战场已实装英雄实战自动依次结算与摄像头跟随', async ({ page, context, baseURL }, testInfo) => {
    test.setTimeout(240_000);
    const dir = testInfo.outputPath('fgo-clash-recording');
    await mkdir(dir, { recursive: true });
    let clipStartAt = 0;
    let clipEndAt = 0;
    const frames: Record<string, { atMs: number; width: number; height: number }> = {};
    const capture = async (name: string) => {
        frames[name] = { atMs: Date.now() - clipStartAt, width: 1280, height: 720 };
        await page.screenshot({ path: join(dir, name) });
    };
    const video = page.video();
    try {
        await initContext(context, { skipImageGate: false });
        await startSourceSession(context, baseURL!);
        const { read } = await openFateRepresentativeBoard(page, context, (state: FateState) => {
            setupDualBattlefieldCore(state.core, 'fgo-clash');
        }, 4);
        await waitForBoardArtwork(page);
        await waitForFgoCharacters(page, ['servant-saber', 'servant-medusa', 'servant-cu-chulainn']);

        const primary = page.getByTestId('fate-domination-primary-action');
        await expect(primary).toBeEnabled();
        await expect(primary).toHaveAccessibleName(/完成战斗操作|End battle|Finish battle/i);
        await page.waitForTimeout(300);

        clipStartAt = Date.now() - 250;
        await capture('01-开战前全景.png');
        await primary.click();

        const mapHost = page.locator('[data-tutorial-id="fate-map"]');
        const boardHost = page.getByTestId('fate-domination-board');
        const handGrid = page.locator('.fd-runtime-hand-grid');
        const fgoBattle = page.getByTestId('fate-fgo-battle');
        await expect(boardHost).toHaveAttribute('data-battle-presenting', 'true', { timeout: 10_000 });
        await expect(mapHost).toHaveAttribute('data-camera-focus', 'miyama', { timeout: 10_000 });
        await expect(fgoBattle).toBeVisible({ timeout: 60_000 });
        await expect.poll(() => handGrid.evaluate((el) => Number.parseFloat(getComputedStyle(el).opacity)), { timeout: 3_000 }).toBeLessThan(0.05);
        await page.waitForTimeout(550);
        const miyamaAnchorBox = await page.getByTestId('fate-fgo-anchor-miyama').boundingBox();
        expect(miyamaAnchorBox).not.toBeNull();
        await capture('02-深山町英雄对决.png');

        await expect(mapHost).toHaveAttribute('data-camera-focus', 'shinto', { timeout: 20_000 });
        await expect(page.getByTestId('fate-resolving-location-shinto')).toBeVisible({ timeout: 10_000 });
        await expect(fgoBattle).toBeVisible({ timeout: 10_000 });
        await expect.poll(async () => {
            const box = await page.getByTestId('fate-fgo-anchor-shinto').boundingBox();
            return box ? Math.abs(box.y - miyamaAnchorBox!.y) : Infinity;
        }, { timeout: 3_000, intervals: [60] }).toBeLessThan(140);
        await page.waitForTimeout(350);
        await expect(page.getByTestId('fate-resolving-location-shinto')).toBeVisible();
        await expect(fgoBattle).toBeVisible();
        await expect.poll(() => handGrid.evaluate((el) => Number.parseFloat(getComputedStyle(el).opacity)), { timeout: 2_000 }).toBeLessThan(0.05);
        await capture('03-新都英雄跟随对决.png');

        const ribbon = page.getByTestId('fate-round-transition');
        await expect(ribbon).toBeVisible({ timeout: 25_000 });
        await expect(mapHost).toHaveAttribute('data-camera-focus', 'victory-track');
        await expect(page.getByTestId('fate-victory-delta-0')).toBeVisible({ timeout: 5_000 });
        await expect(page.getByTestId('fate-victory-delta-2')).toBeVisible({ timeout: 5_000 });
        await expect(page.getByRole('button', { name: '玩家1位于深山町' })).toBeVisible();
        await expect(page.getByRole('button', { name: '玩家3位于新都' })).toBeVisible();
        await page.waitForTimeout(320);
        await capture('04-战果轨双人滑行.png');

        await expect(ribbon).toBeHidden({ timeout: 15_000 });
        await expect(mapHost).toHaveAttribute('data-camera-focus', 'default');
        await expect(page.getByRole('button', { name: '玩家1位于深山町' })).toHaveCount(0);
        await expect(page.getByRole('button', { name: '玩家3位于新都' })).toHaveCount(0);
        await expect.poll(async () => {
            const { core } = await read();
            return [core.round, core.phase, core.players['0'].victoryPoints > 0, core.players['2'].victoryPoints > 0];
        }, { timeout: 15_000 }).toEqual([2, 'preparation', true, true]);
        await page.waitForTimeout(450);
        await capture('05-第2回合落地.png');
        clipEndAt = Date.now();
    } finally {
        const closedAt = Date.now();
        await writeFile(join(dir, 'clip-meta.json'), JSON.stringify({
            caseId: 'fgo-clash-to-next-round',
            clipDurationMs: Math.max(0, clipEndAt - clipStartAt),
            tailFromCloseSec: Math.max(0, (closedAt - clipStartAt) / 1000),
            endOffsetFromCloseSec: Math.max(0, (closedAt - clipEndAt) / 1000),
            frames,
        }, null, 2));
        await releaseSourceSession(context);
        await page.close();
        if (video) await video.saveAs(join(dir, 'raw-recording.webm'));
    }
});

test('代表态动效短片 2：未揭示真名时双战场地图棋子突进与摄像头跟随', async ({ page, context, baseURL }, testInfo) => {
    test.setTimeout(180_000);
    const dir = testInfo.outputPath('map-clash-recording');
    await mkdir(dir, { recursive: true });
    let clipStartAt = 0;
    let clipEndAt = 0;
    const frames: Record<string, { atMs: number; width: number; height: number }> = {};
    const capture = async (name: string) => {
        frames[name] = { atMs: Date.now() - clipStartAt, width: 1280, height: 720 };
        await page.screenshot({ path: join(dir, name) });
    };
    const video = page.video();
    try {
        await initContext(context, { skipImageGate: false });
        await startSourceSession(context, baseURL!);
        const { read } = await openFateRepresentativeBoard(page, context, (state: FateState) => {
            setupDualBattlefieldCore(state.core, 'unrevealed-clash');
        }, 4);
        await waitForBoardArtwork(page);

        const primary = page.getByTestId('fate-domination-primary-action');
        await expect(primary).toBeEnabled();
        await expect(primary).toHaveAccessibleName(/完成战斗操作|End battle|Finish battle/i);
        await page.waitForTimeout(350);

        clipStartAt = Date.now() - 250;
        await capture('01-未揭示开战前.png');

        await primary.click();

        const mapHost = page.locator('[data-tutorial-id="fate-map"]');
        const boardHost = page.getByTestId('fate-domination-board');
        await expect(boardHost).toHaveAttribute('data-battle-presenting', 'true', { timeout: 10_000 });
        await expect(page.getByTestId('fate-battle-clash-card')).toBeHidden();
        let miyamaAnchorBox: { x: number; y: number; width: number; height: number } | null = null;
        await expect.poll(async () => page.evaluate(() => {
            const host = document.querySelector('[data-tutorial-id="fate-map"]');
            const room = document.querySelector('[data-testid="fate-resolving-location-miyama"]');
            const burst = document.querySelector('[data-testid="fate-map-vp-burst-0"]');
            const defeated = document.querySelector('[data-testid="fate-map-defeated-1"]');
            const hand = document.querySelector('.fd-runtime-hand-grid');
            const roundEl = document.querySelector('.fd-runtime-round');
            const anchor = document.querySelector('[data-testid="fate-fgo-anchor-miyama"]')?.getBoundingClientRect();
            if (!host || host.getAttribute('data-camera-focus') !== 'miyama' || !room || !burst || !defeated || !hand || !anchor) {
                return false;
            }
            const handOpacity = Number.parseFloat(getComputedStyle(hand).opacity || '1');
            const burstOpacity = Number.parseFloat(getComputedStyle(burst).opacity || '0');
            const defeatedOpacity = Number.parseFloat(getComputedStyle(defeated).opacity || '0');
            if (!(roundEl?.textContent || '').includes('第 1 回合')) return false;
            if (handOpacity > 0.05 || burstOpacity < 0.85 || defeatedOpacity < 0.85) return false;
            return { x: anchor.x, y: anchor.y, width: anchor.width, height: anchor.height };
        }), { timeout: 10_000, intervals: [50] }).toBeTruthy();
        miyamaAnchorBox = await page.getByTestId('fate-fgo-anchor-miyama').boundingBox();
        expect(miyamaAnchorBox).not.toBeNull();
        await capture('02-深山町棋子斩击.png');

        await expect.poll(async () => page.evaluate((prevY) => {
            const host = document.querySelector('[data-tutorial-id="fate-map"]');
            const room = document.querySelector('[data-testid="fate-resolving-location-shinto"]');
            const burst = document.querySelector('[data-testid="fate-map-vp-burst-2"]');
            const defeated = document.querySelector('[data-testid="fate-map-defeated-3"]');
            const hand = document.querySelector('.fd-runtime-hand-grid');
            const roundEl = document.querySelector('.fd-runtime-round');
            const anchor = document.querySelector('[data-testid="fate-fgo-anchor-shinto"]')?.getBoundingClientRect();
            if (!host || host.getAttribute('data-camera-focus') !== 'shinto' || !room || !burst || !defeated || !hand || !anchor) {
                return false;
            }
            if (Math.abs(anchor.y - prevY) >= 140) return false;
            const handOpacity = Number.parseFloat(getComputedStyle(hand).opacity || '1');
            const burstOpacity = Number.parseFloat(getComputedStyle(burst).opacity || '0');
            const defeatedOpacity = Number.parseFloat(getComputedStyle(defeated).opacity || '0');
            if (!(roundEl?.textContent || '').includes('第 1 回合')) return false;
            return handOpacity <= 0.05 && burstOpacity >= 0.85 && defeatedOpacity >= 0.85;
        }, miyamaAnchorBox!.y), { timeout: 10_000, intervals: [50] }).toBe(true);
        await capture('03-新都棋子跟随.png');

        const ribbon = page.getByTestId('fate-round-transition');
        await expect(ribbon).toBeVisible({ timeout: 15_000 });
        await expect(mapHost).toHaveAttribute('data-camera-focus', 'victory-track');
        await expect(page.getByTestId('fate-victory-delta-0')).toBeVisible({ timeout: 5_000 });
        await expect(page.getByTestId('fate-victory-delta-2')).toBeVisible({ timeout: 5_000 });
        await expect(page.getByRole('button', { name: '玩家1位于深山町' })).toBeVisible();
        await expect(page.getByRole('button', { name: '玩家3位于新都' })).toBeVisible();
        await page.waitForTimeout(320);
        await capture('04-战果轨滑行.png');

        await expect(ribbon).toBeHidden({ timeout: 15_000 });
        await expect(mapHost).toHaveAttribute('data-camera-focus', 'default');
        await expect(page.getByRole('button', { name: '玩家1位于深山町' })).toHaveCount(0);
        await expect(page.getByRole('button', { name: '玩家3位于新都' })).toHaveCount(0);
        await expect.poll(async () => {
            const { core } = await read();
            return [core.round, core.phase, core.players['0'].victoryPoints > 0, core.players['2'].victoryPoints > 0];
        }, { timeout: 15_000 }).toEqual([2, 'preparation', true, true]);
        await page.waitForTimeout(480);
        await capture('05-第2回合落地.png');
        clipEndAt = Date.now();
    } finally {
        const closedAt = Date.now();
        await writeFile(join(dir, 'clip-meta.json'), JSON.stringify({
            caseId: 'map-clash-to-next-round',
            clipDurationMs: Math.max(0, clipEndAt - clipStartAt),
            tailFromCloseSec: Math.max(0, (closedAt - clipStartAt) / 1000),
            endOffsetFromCloseSec: Math.max(0, (closedAt - clipEndAt) / 1000),
            frames,
        }, null, 2));
        await releaseSourceSession(context);
        await page.close();
        if (video) await video.saveAs(join(dir, 'raw-recording.webm'));
    }
});
