import { expect, type Page } from '@playwright/test';
import { BETRAYAL_COMMANDS } from '../../src/games/betrayal/commands';
import { BetrayalDomain, type BetrayalCore } from '../../src/games/betrayal/game';
import { resolveBetrayalMonsterActionPanel, resolveBetrayalMonsterMoveTargetRooms } from '../../src/games/betrayal/monsterActionReadModel';
import { BETRAYAL_DISCOVERY_POOLS } from '../../src/games/betrayal/scenarioConfig';
import { applyBetrayalCommand, createBetrayalScriptedRandom } from '../../src/games/betrayal/testing/firstScenarioTestUtils';
import { clickBetrayalSceneFigure, saveScreenshot, setHarnessRandomQueue, waitForPhysicalDiceSettled } from './betrayalTestHelpers';

export async function verifyMirrorMonsterTieAndAttack(
  page: Page,
  source: BetrayalCore,
  inject: (page: Page, core: BetrayalCore, label: string) => Promise<void>,
  read: (page: Page) => Promise<BetrayalCore>,
  options?: { online?: boolean },
) {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.stack ?? error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  let core = applyBetrayalCommand(source, BETRAYAL_COMMANDS.GIVE_MIRROR_HINT, '0', { eventName: '断手', targetPlayerId: '1' });
  const monster = core.monsters.find((item) => item.definitionId === 'upon-reflection-mirror-being');
  expect(monster).toBeDefined();
  const original = core.rooms;
  const heroOne = core.otherExplorers.find((explorer) => explorer.playerId === '1')!;
  const heroTwo = core.otherExplorers.find((explorer) => explorer.playerId === '2')!;
  heroOne.roomId = 'hallway';
  heroTwo.roomId = 'ground-east';
  let matched = false;
  for (const template of BETRAYAL_DISCOVERY_POOLS.roomDiscoveryByFloor.ground) {
    core.rooms = original.map((room) => room.id === 'ground-east' ? {
      ...room, name: template.name, hint: template.hint, tags: template.tags, visualId: template.visualId,
      doorways: template.doorways.map((edge) => room.doorways.find((doorway) => doorway.edge === edge) ?? { edge }),
      discoveryEffect: template.discoveryEffect, state: 'discovered',
      discoveryReward: template.discoverySymbol === 'none' ? null : template.discoverySymbol,
    } : room);
    const targets = resolveBetrayalMonsterMoveTargetRooms(core, monster!.id).map((room) => room.id);
    if (targets.includes('hallway') && targets.includes('ground-east')) { matched = true; break; }
  }
  expect(matched, '正式房间模板必须形成两个等距合法目标').toBe(true);
  const mirrorMonsters = core.monsters.filter((item) => item.definitionId === 'upon-reflection-mirror-being');
  for (const [index, item] of mirrorMonsters.entries()) {
    core = applyBetrayalCommand(core, BETRAYAL_COMMANDS.RESOLVE_MONSTER_TURN_START, '0', { monsterId: item.id }, 200 + index);
  }
  const groupId = `${monster!.name}:${monster!.speed}`;
  core = applyBetrayalCommand(core, BETRAYAL_COMMANDS.ROLL_MONSTER_MOVEMENT_GROUP, '0', { groupId }, 300, createBetrayalScriptedRandom(2, 2, 2));
  for (const playerId of core.playerIds) {
    const command = { type: BETRAYAL_COMMANDS.ACKNOWLEDGE_RECENT_ROLL, playerId, payload: {}, timestamp: 0 } as const;
    if (BetrayalDomain.validate({ core, sys: {} as never }, command).valid) {
      core = applyBetrayalCommand(core, BETRAYAL_COMMANDS.ACKNOWLEDGE_RECENT_ROLL, playerId, {}, 400 + Number(playerId));
    }
  }
  expect(core.recentRoll).toBeNull();
  expect(resolveBetrayalMonsterActionPanel(core).slots.find((slot) => slot.kind === 'move' && slot.monsterId === monster!.id)).toMatchObject({ enabled: true });
  expect(BetrayalDomain.validate({ core, sys: {} as never }, {
    type: BETRAYAL_COMMANDS.END_TURN, playerId: '0', payload: {}, timestamp: 0,
  }).valid).toBe(false);
  await inject(page, core, '镜中怪物平手移动与攻击代表态');
  await expect.poll(async () => {
    if (await page.getByText('游戏加载失败').isVisible()) throw new Error(`镜中怪物代表态渲染失败：${errors.slice(-3).join('\n')}`);
    return await page.getByTestId('betrayal-board').isVisible();
  }, { timeout: 10000 }).toBe(true);
  const returnToBoard = page.getByRole('button', { name: '返回牌桌' });
  if (await returnToBoard.isVisible()) await returnToBoard.click();
  const closeReader = page.getByTestId('betrayal-scenario-reader-close');
  const token = page.getByTestId(`betrayal-room-monster-entrance-hall-${monster!.id}`);
  await expect.poll(async () => await closeReader.isVisible() || await token.isVisible(), { timeout: 15000 }).toBe(true);
  if (await closeReader.isVisible()) await closeReader.click();
  const endTurn = page.getByTestId('betrayal-action-endTurn');
  if (await endTurn.isVisible()) await expect(endTurn).toBeDisabled();
  await expect(token).toHaveAttribute('data-direct-target', 'true');
  await clickBetrayalSceneFigure(token);
  await expect(page.getByTestId('betrayal-room-monster-move-target-hallway')).toBeVisible();
  await expect(page.getByTestId('betrayal-room-monster-move-target-ground-east')).toBeVisible();
  await saveScreenshot(page, `temp/betrayal-p3-mirror-monster-tie${options?.online ? '-online' : ''}.jpg`);
  await page.getByTestId('betrayal-room-hallway').click();
  await expect.poll(async () => (await read(page)).monsters.find((item) => item.id === monster!.id)?.roomId).toBe('hallway');
  await expect(page.getByTestId('betrayal-board')).toHaveAttribute('data-betrayal-visual-busy', 'false');
  const attack = page.getByTestId('betrayal-action-monsterAttack');
  await expect(attack).toBeVisible();
  await attack.click();
  await clickBetrayalSceneFigure(page.getByTestId(`betrayal-room-monster-hallway-${monster!.id}`));
  if (!options?.online) await setHarnessRandomQueue(page, [0.99, 0.99, 0.99, 0.99, 0.99, 0.99, 0.01, 0.01, 0.01, 0.01]);
  await clickBetrayalSceneFigure(page.getByTestId('betrayal-room-occupant-hallway-1'));
  const roll = page.getByTestId('betrayal-recent-roll-panel');
  await expect(roll).toBeVisible();
  await waitForPhysicalDiceSettled(roll);
  const result = await read(page);
  expect(result.recentRoll?.attack?.weaponAttackTrait).toBe('sanity');
  expect(result.pendingDamageAllocation?.damageKind).toBe('mental');
  await saveScreenshot(page, `temp/betrayal-p3-mirror-monster-attack${options?.online ? '-online' : ''}.jpg`);
}
