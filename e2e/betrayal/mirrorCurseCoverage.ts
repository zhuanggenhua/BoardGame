import { expect, type Page } from '@playwright/test';
import type { BetrayalCore, BetrayalTraitKey } from '../../src/games/betrayal/game';
import { resolveInventoryEffectId } from '../../src/games/betrayal/possessionEffects';
import { groupRoomDiscoveryDeckByFloor } from '../../src/games/betrayal/roomDiscoveryModel';
import { BETRAYAL_DISCOVERY_POOLS } from '../../src/games/betrayal/scenarioConfig';
import { BETRAYAL_COMMANDS } from '../../src/games/betrayal/commands';
import { acknowledgePendingCardResolutions, applyBetrayalCommand, createBetrayalScriptedRandom } from '../../src/games/betrayal/testing/firstScenarioTestUtils';
import { createRuntimeCore, saveScreenshot, setHarnessRandomQueue, waitForPhysicalDiceSettled } from './betrayalTestHelpers';

/** 正式领域命令构造事件已触发的代表态；不声称覆盖自然抽牌来源。 */
export function createMirrorCurseRepresentativeCore(): BetrayalCore {
  let core = createRuntimeCore();
  const mirror = BETRAYAL_DISCOVERY_POOLS.events.find((card) => card.name === '怪异的镜子')!;
  const hint = BETRAYAL_DISCOVERY_POOLS.events.find((card) => card.name === '断手')!;
  const room = BETRAYAL_DISCOVERY_POOLS.roomDiscoveryByFloor.ground.find((item) => item.visualId === 'kitchen')!;
  core.drawOrder = ['event'];
  core.eventOrder = [mirror, hint];
  core.deckCounts.event = 2;
  core.roomDiscoveryDeck = [{ floor: 'ground', room: { ...room, tags: [...room.tags], doorways: [...room.doorways] } },
    ...core.roomDiscoveryDeck.filter((entry) => entry.room.visualId !== room.visualId)];
  core.roomDiscoveryOrderByFloor = groupRoomDiscoveryDeckByFloor(core.roomDiscoveryDeck);
  core.currentExplorer.inventory = BETRAYAL_DISCOVERY_POOLS.possessions.omen.slice(0, 4).map((card) => ({ ...card }));
  core.currentExplorerInventory = [...core.currentExplorer.inventory];
  core = applyBetrayalCommand(core, BETRAYAL_COMMANDS.MOVE_TO_ROOM, '0', { roomId: 'hallway' });
  core = applyBetrayalCommand(core, BETRAYAL_COMMANDS.EXPLORE_ROOM, '0', { roomId: 'ground-north' });
  core = applyBetrayalCommand(core, BETRAYAL_COMMANDS.RESOLVE_EVENT_CHOICE, '0', { accept: true }, 100, createBetrayalScriptedRandom(3, 3, 2, 2));
  return acknowledgePendingCardResolutions(core);
}

/** 将正式房间和预兆用于构造破咒前态。 */
export function prepareMirrorCurseState(source: BetrayalCore, correct: boolean) {
  const core = structuredClone(source);
  const secret = core.scenarioRuntime.uponReflection?.secretCombination;
  expect(secret).toBeTruthy();
  const entryIndex = core.roomDiscoveryDeck.findIndex((entry) => entry.room.visualId === secret!.roomVisualId);
  expect(entryIndex, '秘密房间应来自正式待发现房间堆').toBeGreaterThanOrEqual(0);
  const entry = core.roomDiscoveryDeck[entryIndex]!;
  const slot = core.rooms.find((room) => room.floor === entry.floor && room.state === 'unexplored');
  expect(slot, '秘密房间所在楼层应有可构造的合法房间位置').toBeDefined();
  core.rooms = core.rooms.map((room) => room.id === slot!.id ? {
    ...room, name: entry.room.name, hint: entry.room.hint, tags: entry.room.tags,
    visualId: entry.room.visualId,
    doorways: entry.room.doorways.map((edge) => room.doorways.find((doorway) => doorway.edge === edge) ?? { edge }),
    discoveryEffect: entry.room.discoveryEffect,
    endTurnEffect: entry.room.endTurnEffect, enterEffect: entry.room.enterEffect,
    discoveryReward: !entry.room.discoverySymbol || entry.room.discoverySymbol === 'none' ? null : entry.room.discoverySymbol,
    state: 'discovered',
  } : room);
  core.roomDiscoveryDeck.splice(entryIndex, 1);
  core.roomDiscoveryOrderByFloor = groupRoomDiscoveryDeckByFloor(core.roomDiscoveryDeck);
  const explorers = [core.currentExplorer, ...core.otherExplorers];
  const hero = explorers.find((explorer) => explorer.playerId === '1')!;
  const omen = BETRAYAL_DISCOVERY_POOLS.possessions.omen.find((card) => resolveInventoryEffectId(card.id) === secret!.omenId);
  expect(omen, '秘密预兆应来自正式预兆池').toBeDefined();
  for (const explorer of explorers) explorer.inventory = explorer.inventory.filter((card) => resolveInventoryEffectId(card.id) !== secret!.omenId);
  hero.inventory.push({ ...omen! });
  hero.roomId = slot!.id;
  const trait = correct ? secret!.trait : (['might', 'speed', 'sanity', 'knowledge'] as BetrayalTraitKey[]).find((item) => item !== secret!.trait)!;
  const track = hero.traitTracks[trait];
  const position = track.values.findIndex((value) => value >= 3);
  expect(position, '用于检定的正式属性轨须有至少三个骰子').toBeGreaterThanOrEqual(0);
  track.position = position;
  hero.traits[trait] = track.values[position]!;
  core.currentPlayer = '1';
  core.activePlayerId = '1';
  core.currentExplorer = hero;
  core.otherExplorers = explorers.filter((explorer) => explorer.playerId !== '1');
  core.activeRoomId = hero.roomId;
  core.currentExplorerTraits = { ...hero.traits };
  core.currentExplorerInventory = [...hero.inventory];
  core.turnStartInventoryCardIds = hero.inventory.map((card) => card.id);
  core.seatControllers = Object.fromEntries(core.playerIds.map((id) => [id,
    id === '1' ? { type: 'human' as const } : { type: 'local-ai' as const, minimumActionDelayMs: 0 },
  ]));
  core.usedCardIdsThisTurn = [];
  core.turnEndedByDiscovery = false;
  return { core, secret: secret!, trait, omen: omen! };
}

/** 验证页面操作产生的破咒结果；准备阶段未覆盖自然探索。 */
export async function verifyMirrorCurse(
  page: Page,
  source: BetrayalCore,
  correct: boolean,
  inject: (page: Page, core: BetrayalCore, label: string) => Promise<void>,
  read: (page: Page) => Promise<BetrayalCore>,
  options?: { online?: boolean },
) {
  const { core, secret, trait, omen } = prepareMirrorCurseState(source, correct);
  await inject(page, core, correct ? '正确组合破咒代表态' : '错误组合破咒代表态');
  const back = page.getByRole('button', { name: '返回牌桌' });
  if (await back.isVisible()) await back.click();
  const reader = page.getByTestId('betrayal-scenario-reader-close');
  const intro = page.getByTestId('betrayal-turn-intro-skip');
  if (await intro.isVisible()) await intro.click();
  if (options?.online) {
    if (await reader.isVisible()) await reader.click();
  } else {
    await expect(reader).toBeVisible({ timeout: 15000 });
    await reader.click();
  }
  await expect(page.getByTestId('betrayal-scenario-reader-dialog')).toHaveCount(0);
  const panel = page.getByTestId('betrayal-mirror-haunt');
  await expect(panel.getByTestId('betrayal-mirror-secret')).toHaveCount(0);
  await panel.getByLabel('破咒属性').selectOption(trait);
  await panel.getByLabel('破咒预兆').selectOption(omen.id);
  if (!options?.online) await setHarnessRandomQueue(page, Array(12).fill(0.99));
  await panel.getByRole('button', { name: '破咒' }).click({ timeout: 15000 });
  const roll = page.getByTestId('betrayal-recent-roll-panel');
  await expect(roll).toBeVisible();
  await waitForPhysicalDiceSettled(roll);
  const result = await read(page);
  expect(result.scenarioRuntime.uponReflection?.breakAttempts.at(-1)).toMatchObject({ successRoll: true, combinationCorrect: correct });
  if (correct) {
    expect(result.endgameResult).toMatchObject({ hauntId: 'upon-reflection', outcome: 'survivors' });
    await expect(roll).toContainText('破咒成功');
  } else {
    expect(result.endgameResult).toBeNull();
    await expect(roll).toContainText('组合不正确');
    await expect(roll).not.toContainText(secret.roomName);
    await expect(roll).not.toContainText(secret.omenName);
  }
  await saveScreenshot(page, `temp/betrayal-p3-mirror-curse-${correct ? 'win-roll' : 'wrong'}${options?.online ? '-online' : ''}.jpg`);
  if (correct) {
    const continueButton = page.getByTestId('betrayal-exorcise-roll-continue');
    await expect(continueButton).toBeVisible();
    await continueButton.click();
    await expect(page.getByTestId('betrayal-endgame-screen')).toBeVisible({ timeout: 30000 });
    await saveScreenshot(page, `temp/betrayal-p3-mirror-curse-win${options?.online ? '-online' : ''}.jpg`);
  }
}
