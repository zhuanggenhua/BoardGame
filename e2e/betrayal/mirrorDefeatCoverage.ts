import { expect, type Page } from '@playwright/test';
import { BETRAYAL_COMMANDS } from '../../src/games/betrayal/commands';
import { BetrayalDomain, type BetrayalCore } from '../../src/games/betrayal/game';
import { applyBetrayalCommand, createBetrayalScriptedRandom } from '../../src/games/betrayal/testing/firstScenarioTestUtils';
import { clickBetrayalSceneFigure, saveScreenshot, setHarnessRandomQueue, waitForPhysicalDiceSettled } from './betrayalTestHelpers';

export function prepareMirrorDefeatState(source: BetrayalCore) {
  let core = structuredClone(source);
  const explorers = [core.currentExplorer, ...core.otherExplorers];
  const revealer = explorers.find((item) => item.playerId === '0')!;
  const hero = explorers.find((item) => item.playerId === '1')!;
  const monsters = core.monsters.filter((item) => item.definitionId === 'upon-reflection-mirror-being');
  const monster = monsters[0]!;
  core.currentPlayer = '0';
  core.activePlayerId = '0';
  core.currentExplorer = revealer;
  core.otherExplorers = explorers.filter((item) => item.playerId !== '0');
  core.activeRoomId = revealer.roomId;
  core.currentExplorerTraits = { ...revealer.traits };
  core.currentExplorerInventory = [...revealer.inventory];
  core.turnEndedByDiscovery = false;
  core.seatControllers = Object.fromEntries(core.playerIds.map((id) => [id,
    id === '0' ? { type: 'human' as const } : { type: 'local-ai' as const, minimumActionDelayMs: 0 },
  ]));
  core.scenarioRuntime.deadExplorerPlayerIds = core.playerIds.filter((id) => id !== '0' && id !== '1');
  hero.roomId = monster.roomId;
  hero.traitTracks.sanity.position = hero.traitTracks.sanity.criticalPosition;
  hero.traits.sanity = hero.traitTracks.sanity.values[hero.traitTracks.sanity.position]!;
  hero.traitTracks.knowledge.position = hero.traitTracks.knowledge.criticalPosition;
  hero.traits.knowledge = hero.traitTracks.knowledge.values[hero.traitTracks.knowledge.position]!;
  core = applyBetrayalCommand(core, BETRAYAL_COMMANDS.GIVE_MIRROR_HINT, '0', { eventName: '断手', targetPlayerId: '1' });
  for (const [index, item] of monsters.entries()) {
    core = applyBetrayalCommand(core, BETRAYAL_COMMANDS.RESOLVE_MONSTER_TURN_START, '0', { monsterId: item.id }, 200 + index);
  }
  core = applyBetrayalCommand(core, BETRAYAL_COMMANDS.ROLL_MONSTER_MOVEMENT_GROUP, '0', { groupId: `${monster.name}:${monster.speed}` }, 300, createBetrayalScriptedRandom(1, 1, 1));
  for (const playerId of core.playerIds) {
    const command = { type: BETRAYAL_COMMANDS.ACKNOWLEDGE_RECENT_ROLL, playerId, payload: {}, timestamp: 0 } as const;
    if (BetrayalDomain.validate({ core, sys: {} as never }, command).valid) {
      core = applyBetrayalCommand(core, BETRAYAL_COMMANDS.ACKNOWLEDGE_RECENT_ROLL, playerId, {}, 400 + Number(playerId));
    }
  }
  return { core, monster };
}

/** 只预置最后一名存活英雄濒死；攻击、伤害与终局由页面和 AI 执行。 */
export async function verifyMirrorDefeat(
  page: Page,
  source: BetrayalCore,
  inject: (page: Page, core: BetrayalCore, label: string) => Promise<void>,
  read: (page: Page) => Promise<BetrayalCore>,
) {
  const { core, monster } = prepareMirrorDefeatState(source);
  await inject(page, core, '最后英雄濒死的镜中怪物攻击代表态');
  const reader = page.getByTestId('betrayal-scenario-reader-close');
  const attack = page.getByTestId('betrayal-action-monsterAttack');
  await expect.poll(async () => await reader.isVisible() || await attack.isVisible(), { timeout: 15000 }).toBe(true);
  if (await reader.isVisible()) await reader.click();
  await expect(attack).toBeVisible();
  await saveScreenshot(page, 'temp/betrayal-p3-mirror-defeat-before.jpg');
  await attack.click();
  await clickBetrayalSceneFigure(page.getByTestId(`betrayal-room-monster-${monster.roomId}-${monster.id}`));
  await setHarnessRandomQueue(page, [0.5, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01]);
  await clickBetrayalSceneFigure(page.getByTestId(`betrayal-room-occupant-${monster.roomId}-1`));
  const roll = page.getByTestId('betrayal-recent-roll-panel');
  await expect(roll).toBeVisible();
  await waitForPhysicalDiceSettled(roll);
  const confirm = page.getByTestId('betrayal-roll-continue');
  await expect(confirm).toBeVisible();
  await expect(confirm).toBeEnabled();
  await confirm.click();
  await expect.poll(async () => (await read(page)).endgameResult?.outcome ?? null, { timeout: 60000 }).toBe('haunt');
  const result = await read(page);
  expect(result.scenarioRuntime.deadExplorerPlayerIds).toEqual(expect.arrayContaining(['1', '2']));
  await expect(page.getByTestId('betrayal-endgame-screen')).toBeVisible({ timeout: 30000 });
  await saveScreenshot(page, 'temp/betrayal-p3-mirror-defeat.jpg');
}
