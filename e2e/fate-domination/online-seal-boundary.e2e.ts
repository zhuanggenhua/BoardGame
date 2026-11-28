import { expect, test } from '@playwright/test';
import path from 'node:path';
import { initContext } from '../helpers/common';
import { getMatchState, patchMatchState } from '../helpers/state-injection';
import { chooseFateIdentity } from './identitySelection';
import { FateDominationDomain, type FateDominationCore } from '../../src/games/fate-domination/domain';
import { FATE_SITUATIONS } from '../../src/games/fate-domination/data';
import type { MatchState } from '../../src/engine/types';

const wide = process.env.FATE_PAWN_WIDE === '1';
test.use({ viewport: wide ? { width: 1600, height: 900 } : { width: 1169, height: 719 } });

test('在线代表态中固有结界阻止普通入场，工房无法发动令咒移动', async ({ page, context }) => {
    test.setTimeout(180000);
    await initContext(context, { blockLobbySocket: false });
    await page.goto('/');
    await page.locator('[data-game-id="fate-domination"] .platform-game-open').first().click();
    await page.getByTestId('game-details-open-create-room').first().click();
    const room = page.getByTestId('create-room-modal').last();
    await room.getByRole('button', { name: '3人', exact: true }).click();
    await room.getByRole('button', { name: /^加入 AI/ }).click();
    await room.getByTestId('create-room-confirm-button').click();
    await page.waitForURL(/\/play\/fate-domination\/match\/[^/?]+\?playerID=0/);
    const matchId = decodeURIComponent(new URL(page.url()).pathname.split('/').at(-1)!);
    const read = async () => await getMatchState(matchId, page) as MatchState<FateDominationCore>;
    await chooseFateIdentity(page, 'master', 'm_waver');
    await chooseFateIdentity(page, 'servant', 'servant-rider');
    await page.getByTestId('fate-domination-primary-action').click();
    await expect.poll(async () => (await read()).core.phase, { timeout: 30000 }).toBe('outpost');
    await page.locator('button[data-fate-destination="workshop"]:enabled').first().click();
    await page.getByTestId('fate-domination-primary-action').click();
    await expect.poll(async () => (await read()).core.phase, { timeout: 30000 }).toBe('action');

    // 使用本局实际事件实例交换位置；这是在线代表态，不作为自然发牌证据。
    const start = await read();
    const currentEvents = structuredClone(start.core.currentEvents);
    const eventDeck = [...start.core.eventDeck];
    const battlefield = structuredClone(start.core.battlefield);
    const allEvents = [...currentEvents.miyama, ...currentEvents.shinto, ...eventDeck];
    const barrier = allEvents.find(event => event.name === '固有结界');
    expect(barrier).toBeTruthy();
    const ordinary = allEvents.filter(event => event.id !== barrier!.id);
    expect(ordinary.length).toBeGreaterThanOrEqual(2);
    currentEvents.miyama = [barrier!];
    currentEvents.shinto = [ordinary.shift()!];
    battlefield.miyama.eventCards = currentEvents.miyama;
    battlefield.shinto.eventCards = currentEvents.shinto;
    await patchMatchState(matchId, { core: { currentEvents, eventDeck: ordinary, eventDeckCount: ordinary.length,
        miyamaEvent: currentEvents.miyama[0], battlefield },
        sys: { ...start.sys, turnOrder: start.core.turnOrder, currentPlayerIndex: start.core.currentTurnIndex } }, page);
    await expect.poll(async () => (await read()).core.currentEvents.miyama[0]?.name).toBe('固有结界');
    const state = await read();
    expect(FateDominationDomain.validate(state, { type: 'MOVE_PLAYER', playerId: '0', payload: { locationId: 'miyama' } } as any).valid).toBe(false);
    const spellValidation = FateDominationDomain.validate(state, { type: 'USE_COMMAND_SPELL', playerId: '0', payload: { effect: 'move', targetLocationId: 'shinto' } } as any);
    expect(spellValidation).toMatchObject({ valid: false, error: 'commandSpellMoveOrigin' });
    const spells = state.core.players['0'].commandSpells;
    await page.getByRole('button', { name: '使用令咒', exact: true }).click();
    await expect(page.getByRole('button', { name: /^令咒移动/ })).toBeDisabled();
    expect((await read()).core.players['0'].locationId).toBe('workshop');
    expect((await read()).core.players['0'].commandSpells).toBe(spells);

    // 同房切换到开放战场的代表态，单独检查受限桌面移动及撤销命中。
    await page.getByRole('button', { name: '关闭令咒选择' }).click();
    const ordinaryEvents = allEvents.filter(event => event.name !== '固有结界');
    currentEvents.miyama = [ordinaryEvents.shift()!];
    currentEvents.shinto = [ordinaryEvents.shift()!];
    battlefield.miyama.eventCards = currentEvents.miyama;
    battlefield.shinto.eventCards = currentEvents.shinto;
    const situation = FATE_SITUATIONS.find(card => card.id === 'sit1')!;
    await patchMatchState(matchId, { core: { currentEvents, eventDeck: [...ordinaryEvents, barrier!], eventDeckCount: ordinaryEvents.length + 1,
        miyamaEvent: currentEvents.miyama[0], battlefield, situation,
        situationDeck: state.core.situationDeck?.map(card => card.id === situation.id ? state.core.situation : card) },
        sys: { ...state.sys, turnOrder: state.core.turnOrder, currentPlayerIndex: state.core.currentTurnIndex } }, page);
    await expect.poll(async () => (await read()).core.situation.id).toBe('sit1');
    const openState = await read();
    expect(FateDominationDomain.validate(openState, { type: 'MOVE_PLAYER', playerId: '0', payload: { locationId: 'miyama' } } as any).valid).toBe(true);
    await page.getByRole('button', { name: '从魔术工房开始常规移动' }).click();
    const pawn = page.getByRole('button', { name: '玩家1位于魔术工房', exact: true });
    await expect.poll(() => pawn.evaluate(node => {
        const rect = node.getBoundingClientRect();
        const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
        return rect.left >= 0 && rect.top >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight && Boolean(hit && node.contains(hit));
    }), { timeout: 15000 }).toBe(true);
    await page.screenshot({ path: path.resolve('temp/fate-restricted-movement-origin.png'), animations: 'disabled' });
    await page.locator('button[data-fate-shinto-event]').first().click();
    await expect(page.getByTestId('fate-runtime-inspection')).toBeVisible();
    await page.getByTestId('fate-runtime-inspection').hover();
    await page.getByTestId('fate-inspection-close').click();
    await pawn.click();
    await expect(page.getByRole('button', { name: '从魔术工房开始常规移动' })).toBeVisible();
    expect((await read()).core.players['0'].locationId).toBe('workshop');

    // 实际点击另一战场，检查前景手牌没有让合法目的地无法选择。
    const shintoValidation = FateDominationDomain.validate(await read(), { type: 'MOVE_PLAYER', playerId: '0', payload: { locationId: 'shinto' } } as any);
    expect(shintoValidation, '该代表态必须允许从工房移动到新都').toMatchObject({ valid: true });
    await page.getByRole('button', { name: '从魔术工房开始常规移动' }).click();
    await page.getByTestId('fate-domination-location-shinto').click({ timeout: 15000 });
    await expect.poll(async () => (await read()).core.players['0'].locationId).toBe('shinto');

    // 另一名玩家在新都时，即使本人不在那里，也要能看见该地图棋子。
    const beforeVisibility = await read();
    const positions = structuredClone(beforeVisibility.core.battlefield);
    for (const location of Object.values(positions)) location.playerIds = location.playerIds.filter(id => id !== '0' && id !== '1');
    positions.miyama.playerIds.push('0');
    positions.shinto.playerIds.push('1');
    await patchMatchState(matchId, { core: { battlefield: positions, players: {
        '0': { ...beforeVisibility.core.players['0'], locationId: 'miyama', deploymentSlot: null },
        '1': { ...beforeVisibility.core.players['1'], locationId: 'shinto', deploymentSlot: null },
    } }, sys: { ...beforeVisibility.sys, turnOrder: beforeVisibility.core.turnOrder, currentPlayerIndex: beforeVisibility.core.currentTurnIndex } }, page);
    await expect.poll(async () => (await read()).core.players['1'].locationId).toBe('shinto');
    const opponentPawn = page.getByRole('button', { name: '玩家2位于新都', exact: true });
    await expect.poll(() => opponentPawn.evaluate(node => {
        const rect = node.getBoundingClientRect();
        const blockers = document.querySelectorAll('.fd-runtime-hand-grid .fd-runtime-card-shell, .fd-victory-dock, .fd-runtime-seat-row');
        return rect.left >= 0 && rect.top >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight
            && Array.from(blockers).every(blocker => {
                const other = blocker.getBoundingClientRect();
                return rect.right <= other.left || rect.left >= other.right || rect.bottom <= other.top || rect.top >= other.bottom;
            });
    }), { timeout: 15000 }).toBe(true);
    await page.screenshot({ path: path.resolve(`temp/fate-${wide ? 'wide' : 'restricted'}-opponent-pawn.png`), animations: 'disabled' });
});
