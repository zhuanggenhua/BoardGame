import { randomUUID } from 'node:crypto';
import { expect, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { GameTransportClient } from '../../src/engine/transport/client';
import type { MatchState } from '../../src/engine/types';
import type { FateDominationCore } from '../../src/games/fate-domination/domain';
import { getGameServerBaseURL, joinMatchViaAPI, seedMatchCredentials } from '../helpers/common';
import { getMatchState, injectMatchState } from '../helpers/state-injection';

export type FateState = MatchState<FateDominationCore>;

/** 按真实玩家路径点击地图元素；若当前视口被前景手牌/HUD 覆盖，先拖动开放地图显露后再点击。 */
export async function clickMapControl(page: Page, target: Locator) {
    await expect(target).toBeVisible({ timeout: 15000 });
    const findHitOffset = () => target.evaluate(element => {
        const rect = element.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return null;
        for (const ry of [.5, .25, .75, .15, .85]) {
            for (const rx of [.5, .25, .75, .15, .85]) {
                const vx = rect.left + rect.width * rx;
                const vy = rect.top + rect.height * ry;
                if (vx < 2 || vy < 2 || vx > innerWidth - 2 || vy > innerHeight - 2) continue;
                const hit = document.elementFromPoint(vx, vy);
                if (hit === element || Boolean(hit && element.contains(hit))) {
                    return { x: rect.width * rx, y: rect.height * ry };
                }
            }
        }
        return null;
    });
    let offset = await findHitOffset();
    const panMap = async (dx: number, dy: number) => {
        const dragStart = await page.evaluate(() => {
            const map = document.querySelector<HTMLElement>('.fd-runtime-map');
            if (!map) return null;
            const r = map.getBoundingClientRect();
            for (let y = Math.max(80, r.top + 80); y < Math.min(innerHeight - 80, r.bottom - 80); y += 36) {
                for (let x = Math.max(80, r.left + 80); x < Math.min(innerWidth - 80, r.right - 80); x += 36) {
                    const hit = document.elementFromPoint(x, y);
                    if (hit && map.contains(hit) && !hit.closest('button, .fd-runtime-card, .fd-runtime-pawn, .fd-runtime-seat, .fd-self-dock')) {
                        return { x, y, vw: innerWidth, vh: innerHeight };
                    }
                }
            }
            return null;
        });
        if (!dragStart) return false;
        await page.mouse.move(dragStart.x, dragStart.y);
        await page.mouse.down();
        await page.mouse.move(Math.max(24, Math.min(dragStart.vw - 24, dragStart.x + dx)), Math.max(24, Math.min(dragStart.vh - 24, dragStart.y + dy)), { steps: 16 });
        await page.mouse.up();
        return true;
    };
    if (!offset) {
        const box = await target.boundingBox();
        const vp = await page.evaluate(() => ({ vw: innerWidth, vh: innerHeight }));
        const cx = box ? box.x + box.width / 2 : vp.vw / 2;
        const cy = box ? box.y + box.height / 2 : vp.vh / 2;
        const dy = cy < vp.vh / 2 ? 220 : -240;
        const dx = cx < vp.vw * .35 ? 200 : cx > vp.vw * .55 ? -220 : 0;
        await panMap(dx, dy);
        offset = await findHitOffset();
        if (!offset) {
            await panMap(cx > vp.vw * .5 ? -260 : 260, dy);
            offset = await findHitOffset();
        }
        if (!offset) {
            const wheelSpot = await page.evaluate(() => {
                const map = document.querySelector<HTMLElement>('.fd-runtime-map');
                if (!map) return null;
                for (let y = 90; y < innerHeight - 240; y += 36) {
                    for (let x = 90; x < innerWidth - 90; x += 36) {
                        const hit = document.elementFromPoint(x, y);
                        if (hit && map.contains(hit) && !hit.closest('button, .fd-runtime-card, .fd-runtime-pawn, .fd-runtime-seat, .fd-self-dock')) return { x, y };
                    }
                }
                return null;
            });
            if (wheelSpot) {
                await page.mouse.move(wheelSpot.x, wheelSpot.y);
                await page.mouse.wheel(0, -400);
                const updated = await target.boundingBox();
                if (updated) await panMap((vp.vw * .5) - (updated.x + updated.width / 2), (vp.vh * .4) - (updated.y + updated.height / 2));
                offset = await findHitOffset();
            }
        }
    }
    expect(offset, '拖动地图后仍未找到未受阻的地图点击点').not.toBeNull();
    await target.click({ position: offset!, timeout: 8000 });
}

/** 正式联网房间只在入场前设定代表态，入场后的操作和读数走真实页面、游戏服。 */
export async function openFateRepresentativeBoard(page: Page, context: BrowserContext, prepare: (state: FateState) => void, numPlayers = 3, uiLayers?: string) {
    const gameId = 'fate-domination';
    const server = getGameServerBaseURL();
    const guestId = `fate-e2e-${randomUUID()}`;
    const response = await page.request.post(`${server}/games/${gameId}/create`, {
        data: { numPlayers, setupData: { guestId, ownerKey: `guest:${guestId}`, ownerType: 'guest' } },
    });
    expect(response.ok()).toBe(true);
    const created = await response.json();
    const matchId = created.matchID as string;
    const credentials = created.ownerCredentials ?? await joinMatchViaAPI(page, gameId, matchId, '0', '测试员', guestId);
    const peers = new Map<string, string>();
    for (let seat = 1; seat < numPlayers; seat++) {
        const playerID = String(seat);
        peers.set(playerID, await joinMatchViaAPI(page, gameId, matchId, playerID, `对手 ${playerID}`, `${guestId}-${playerID}`));
    }
    const access = { playerId: '0', credentials };
    const read = async () => await getMatchState(matchId, undefined, access) as FateState;
    const initial = await read();
    prepare(initial);
    // 通用注入校验要求顺位字段，Fate 的正式顺位由 core 持有。
    Object.assign(initial.sys, { turnOrder: [...initial.core.turnOrder], currentPlayerIndex: initial.core.currentTurnIndex });
    await injectMatchState(matchId, initial, undefined, access);
    await seedMatchCredentials(context, gameId, matchId, '0', credentials);
    const layerQuery = uiLayers ? `&fateUiLayers=${encodeURIComponent(uiLayers)}` : '';
    await page.goto(`/play/${gameId}/match/${matchId}?playerID=0${layerQuery}`, { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('fate-domination-board')).toBeVisible({ timeout: 45000 });
    return { matchId, read, seedPeerContext: async (peerContext: BrowserContext, playerID: string) => {
        const peerCredentials = peers.get(playerID);
        if (!peerCredentials) throw new Error(`未找到玩家 ${playerID} 的正式房间凭证`);
        await seedMatchCredentials(peerContext, gameId, matchId, playerID, peerCredentials);
        return `/play/${gameId}/match/${matchId}?playerID=${playerID}`;
    }, connectPeer: (playerID: string, onError?: (message: string) => void) => {
        const client = new GameTransportClient({ server, matchID: matchId, playerID, credentials: peers.get(playerID)!, onError });
        client.connect();
        return client;
    } };
}
