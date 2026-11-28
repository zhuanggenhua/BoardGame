import { expect, test } from '@playwright/test';
import { initContext } from '../helpers/common';
import { getMatchState, patchMatchState } from '../helpers/state-injection';
import { chooseFateIdentity } from './identitySelection';
import type { FateDominationCore } from '../../src/games/fate-domination/domain';
import type { MatchState } from '../../src/engine/types';

test.use({ viewport: { width: 1169, height: 719 } });
test('在线代表态：对手多张公开牌可由头像展开和检视', async ({ page, context }) => {
    test.setTimeout(120000);
    await initContext(context);
    await page.goto('/');
    await page.locator('[data-game-id="fate-domination"] .platform-game-open').first().click();
    await page.getByTestId('game-details-open-create-room').first().click();
    const room = page.getByTestId('create-room-modal').last();
    await room.getByRole('button', { name: '3人', exact: true }).click();
    await room.getByRole('button', { name: /^加入 AI/ }).click();
    await room.getByTestId('create-room-confirm-button').click();
    await page.waitForURL(/\/play\/fate-domination\/match\/[^/?]+\?playerID=0/);
    const matchId = decodeURIComponent(new URL(page.url()).pathname.split('/').at(-1)!);
    await chooseFateIdentity(page, 'master', 'm_waver');
    await chooseFateIdentity(page, 'servant', 'servant-rider');
    await page.getByTestId('fate-domination-primary-action').click();
    const read = async () => await getMatchState(matchId, page) as MatchState<FateDominationCore>;
    await expect.poll(async () => (await read()).core.phase).toBe('outpost');
    const state = await read();
    const peer = state.core.players['1'];
    const pool = [...peer.hand, ...peer.deck];
    expect(pool.length).toBeGreaterThanOrEqual(11);
    const hand = pool.slice(0, 8);
    await patchMatchState(matchId, { core: { players: { '1': { ...peer, hand, deck: pool.slice(8), activeAttackIds: hand.map(card => card.id), faceDownAttackIds: [] } } },
        sys: { ...state.sys, turnOrder: state.core.turnOrder, currentPlayerIndex: state.core.turnOrder.indexOf(state.core.currentPlayerId) } }, page);
    await expect.poll(async () => (await read()).core.players['1'].activeAttackIds.length).toBe(8);
    const seat = page.locator('[data-tutorial-id="fate-player-1"]');
    await seat.locator('.fd-runtime-avatar').hover();
    const row = page.locator('.fd-runtime-opponent-cards');
    await expect(row).toBeVisible();
    await expect(row.locator('.fd-runtime-public-cards > button')).toHaveCount(8);
    await page.screenshot({ path: 'temp/fate-opponent-eight-cards-diagnostic.png', animations: 'disabled' });
    const overflow = await row.evaluate(element => ({ client: element.clientWidth, scroll: element.scrollWidth }));
    expect(overflow.scroll, '公开牌应完整呈现在头像旁的一排，不依赖横向滚动').toBeLessThanOrEqual(overflow.client + 1);
    for (const index of [0, 3, 7]) {
        await seat.locator('.fd-runtime-avatar').hover();
        const card = row.locator('.fd-runtime-public-cards > button').nth(index);
        await card.hover({ position: { x: 8, y: 70 } });
        await card.click({ position: { x: 8, y: 70 } });
        const inspection = page.getByTestId('fate-runtime-inspection');
        await expect(inspection).toBeVisible();
        await inspection.hover();
        await page.getByTestId('fate-inspection-close').click();
    }
    const revealed=pool.slice(8,11);
    await patchMatchState(matchId, { core: { players: { '1': { ...peer, hand:[...hand,...revealed], deck:pool.slice(11), activeAttackIds:hand.map(card=>card.id), faceDownAttackIds:[],forcedRevealedHand:revealed } } },
        sys: { ...state.sys, turnOrder:state.core.turnOrder, currentPlayerIndex:state.core.turnOrder.indexOf(state.core.currentPlayerId) } }, page);
    await expect.poll(async () => (await read()).core.players['1'].forcedRevealedHand.length).toBe(3);
    await seat.locator('.fd-runtime-avatar').hover();
    const revealedCards=row.locator('section .fd-runtime-public-cards > button');
    await expect(revealedCards).toHaveCount(3);
    const oldHeight=await page.addStyleTag({content:'.fd-runtime-opponent-cards { max-height:180px !important; }'});
    expect(await row.evaluate(element=>element.scrollHeight>element.clientHeight)).toBe(true);
    await oldHeight.evaluate(element=>element.remove());
    await expect.poll(()=>row.evaluate(element=>element.scrollHeight-element.clientHeight)).toBeLessThanOrEqual(1);
    const rowBox=await row.boundingBox(),lastBox=await revealedCards.last().boundingBox();
    expect(lastBox!.y+lastBox!.height).toBeLessThanOrEqual(rowBox!.y+rowBox!.height+1);
    await page.screenshot({path:'temp/fate-opponent-played-and-revealed-diagnostic.png',animations:'disabled'});
    for(const index of [0,1,2]) {
        await seat.locator('.fd-runtime-avatar').hover();
        await revealedCards.nth(index).click({position:{x:8,y:70}});
        const inspection=page.getByTestId('fate-runtime-inspection');
        await expect(inspection).toBeVisible();
        await inspection.hover();
        await page.getByTestId('fate-inspection-close').click();
    }
});
