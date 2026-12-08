import { expect, type Page } from '@playwright/test';
import type { BetrayalCore } from '../../src/games/betrayal/game';
import { clickBetrayalSceneFigure, saveScreenshot, waitForPhysicalDiceSettled } from './betrayalTestHelpers';
import { prepareMirrorDefeatState } from './mirrorDefeatCoverage';

/** 独立在线代表态：两个真人席位完成攻击与最后一点精神伤害。 */
export async function verifyMirrorOnlineDefeat(
  attacker: Page, hero: Page, source: BetrayalCore,
  inject: (page: Page, core: BetrayalCore, label: string) => Promise<void>,
  read: (page: Page) => Promise<BetrayalCore>,
) {
  const { core, monster } = prepareMirrorDefeatState(source);
  await inject(attacker, core, '正式在线最后英雄濒死代表态');
  const heroReader = hero.getByTestId('betrayal-scenario-reader-close');
  if (await heroReader.isVisible()) await heroReader.click();
  const closeReader = attacker.getByTestId('betrayal-scenario-reader-close');
  if (await closeReader.isVisible()) await closeReader.click();
  const attack = attacker.getByTestId('betrayal-action-monsterAttack');
  await expect(attack).toBeVisible({ timeout: 15000 });
  await saveScreenshot(attacker, 'temp/betrayal-p3-mirror-defeat-before-online.jpg');
  await attack.click();
  await clickBetrayalSceneFigure(attacker.getByTestId(`betrayal-room-monster-${monster.roomId}-${monster.id}`));
  await clickBetrayalSceneFigure(attacker.getByTestId(`betrayal-room-occupant-${monster.roomId}-1`));
  const roll = attacker.getByTestId('betrayal-recent-roll-panel');
  await expect(roll).toBeVisible();
  await waitForPhysicalDiceSettled(roll);
  expect((await read(attacker)).pendingDamageAllocation).toMatchObject({ playerId: '1', damageKind: 'mental', amount: 1 });
  const confirm = attacker.getByTestId('betrayal-roll-continue');
  await expect(confirm).toBeEnabled();
  await confirm.click({ timeout: 15000 });
  const allocation = hero.getByTestId('betrayal-damage-allocation-panel');
  await expect(allocation).toBeVisible({ timeout: 30000 });
  await hero.getByTestId('betrayal-damage-allocation-trait-sanity-increase').click({ timeout: 15000 });
  await saveScreenshot(hero, 'temp/betrayal-p3-mirror-defeat-damage-online.jpg');
  await hero.getByTestId('betrayal-damage-allocation-confirm').click({ timeout: 15000 });
  await expect.poll(async () => (await read(attacker)).endgameResult?.outcome ?? null, { timeout: 30000 }).toBe('haunt');
  const result = await read(attacker);
  expect(result.scenarioRuntime.deadExplorerPlayerIds).toEqual(expect.arrayContaining(['1', '2']));
  await expect(attacker.getByTestId('betrayal-endgame-screen')).toBeVisible({ timeout: 30000 });
  await saveScreenshot(attacker, 'temp/betrayal-p3-mirror-defeat-online.jpg');
}
