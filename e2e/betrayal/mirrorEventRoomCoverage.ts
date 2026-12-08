import { expect, type Page } from '@playwright/test';
import { BETRAYAL_COMMANDS } from '../../src/games/betrayal/commands';
import { BetrayalDomain, type BetrayalCore } from '../../src/games/betrayal/game';
import { groupRoomDiscoveryDeckByFloor, resolveExplorableRoomSlots } from '../../src/games/betrayal/roomDiscoveryModel';
import { BETRAYAL_DISCOVERY_POOLS } from '../../src/games/betrayal/scenarioConfig';
import { saveScreenshot } from './betrayalTestHelpers';

export function prepareMirrorEventRoomState(source: BetrayalCore) {
  const core = structuredClone(source);
  const explorers = [core.currentExplorer, ...core.otherExplorers];
  const hero = explorers.find((item) => item.playerId === '1')!;
  hero.roomId = 'hallway';
  core.currentPlayer = '1';
  core.activePlayerId = '1';
  core.currentExplorer = hero;
  core.otherExplorers = explorers.filter((item) => item.playerId !== '1');
  core.activeRoomId = hero.roomId;
  core.currentExplorerTraits = { ...hero.traits };
  core.currentExplorerInventory = [...hero.inventory];
  core.movesRemaining = 3;
  core.turnEndedByDiscovery = false;
  core.seatControllers = Object.fromEntries(core.playerIds.map((id) => [id,
    id === '1' ? { type: 'human' as const } : { type: 'local-ai' as const, minimumActionDelayMs: 0 },
  ]));
  const deck = core.roomDiscoveryDeck;
  for (const slot of resolveExplorableRoomSlots(core).filter((item) => item.floor === 'ground')) {
    for (const template of BETRAYAL_DISCOVERY_POOLS.roomDiscoveryByFloor.ground.filter((item) => item.discoverySymbol === 'event')) {
      if (core.rooms.some((room) => room.state === 'discovered' && room.visualId === template.visualId)) continue;
      core.roomDiscoveryDeck = [{ floor: 'ground', room: { ...template, tags: [...template.tags], doorways: [...template.doorways] } },
        ...deck.filter((entry) => entry.room.visualId !== template.visualId)];
      core.roomDiscoveryOrderByFloor = groupRoomDiscoveryDeckByFloor(core.roomDiscoveryDeck);
      const command = { type: BETRAYAL_COMMANDS.EXPLORE_ROOM, playerId: '1', payload: { roomId: slot.id }, timestamp: 0 } as const;
      if (BetrayalDomain.validate({ core, sys: {} as never }, command).valid) return { core, slotId: slot.id };
    }
  }
  throw new Error('镜中事件房代表态找不到可合法放置的正式事件房间。');
}

/** 验证事件符号房间在 7 号作祟中不抽事件牌，也不因此结束回合。 */
export async function verifyMirrorEventRoom(
  page: Page, source: BetrayalCore,
  inject: (page: Page, core: BetrayalCore, label: string) => Promise<void>,
  read: (page: Page) => Promise<BetrayalCore>,
  options?: { online?: boolean },
) {
  const { core, slotId } = prepareMirrorEventRoomState(source);
  await inject(page, core, '镜中作祟发现事件房间代表态');
  const reader = page.getByTestId('betrayal-scenario-reader-close');
  if (options?.online) {
    if (await reader.isVisible()) await reader.click();
  } else {
    await expect(reader).toBeVisible({ timeout: 15000 });
    await reader.click();
  }
  const before = await read(page);
  const beforeCount = before.deckCounts.event;
  const beforeOrder = before.eventOrder.map((card) => card.name);
  const ground = page.getByTestId('betrayal-room-floor-ground');
  for (let attempt = 0; attempt < 4 && !(await ground.isVisible().catch(() => false)); attempt += 1) {
    const up = page.getByTestId('betrayal-room-floor-up');
    const down = page.getByTestId('betrayal-room-floor-down');
    if (await up.isEnabled().catch(() => false)) await up.click();
    else if (await down.isEnabled().catch(() => false)) await down.click();
    else break;
  }
  await expect(ground).toBeVisible();
  await page.getByTestId(`betrayal-room-${slotId}`).click();
  const placement = page.getByTestId('betrayal-room-placement-panel');
  await expect(placement).toBeVisible();
  const confirm = page.getByTestId('betrayal-room-placement-confirm');
  await expect(confirm).toBeEnabled();
  await confirm.click();
  await expect.poll(async () => (await read(page)).rooms.find((room) => room.id === slotId)?.state).toBe('discovered');
  const after = await read(page);
  expect(after.deckCounts.event).toBe(beforeCount);
  expect(after.eventOrder.map((card) => card.name)).toEqual(beforeOrder);
  expect(after.turnEndedByDiscovery).toBe(false);
  expect(after.pendingEventChoice).toBeNull();
  await saveScreenshot(page, `temp/betrayal-p3-mirror-event-room${options?.online ? '-online' : ''}.jpg`);
}
