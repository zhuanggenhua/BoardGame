import { test, expect } from '../framework';
import { setChineseLocale } from '../helpers/common';

test('壁虎力量在两张其他行动后才可使用天赋', async ({ page, game }, testInfo) => {
  test.setTimeout(120000);
  page.setDefaultTimeout(15000);
  await setChineseLocale(page.context());
  await game.openTestGame('smashup', { numPlayers: 2, skipInitialization: true }, 45000);
  await game.setupScene({
    gameId: 'smashup', currentPlayer: '0', phase: 'playCards',
    player0: { hand: [
      { uid: 'power', defId: 'geckos_gecko_power', type: 'action', owner: '0' },
      { uid: 'kick-a', defId: 'geckos_flip_kick', type: 'action', owner: '0' },
      { uid: 'kick-b', defId: 'geckos_flip_kick', type: 'action', owner: '0' },
    ], deck: [], discard: [], factions: ['adolescent_epic_geckos', 'aliens'], actionLimit: 3 },
    player1: { hand: [], deck: [], discard: [], factions: ['pirates', 'ninjas'] },
    bases: [{ defId: 'base_gingerbread_house', minions: [
      { uid: 'host', defId: 'geckos_june', owner: '0', controller: '0' },
    ] }],
  });
  await page.locator('[data-card-uid="power"]').click();
  await page.locator('[data-minion-uid="host"]').click();
  await expect.poll(async () => (await game.getState()).core.bases[0].minions[0].attachedActions.some((card: { uid: string }) => card.uid === 'power')).toBe(true);
  await game.playCard('geckos_flip_kick');
  await expect.poll(async () => (await game.getState()).core.players['0'].actionCardsPlayedThisTurn).toBe(2);
  await game.playCard('geckos_flip_kick');
  await expect.poll(async () => (await game.getState()).core.players['0'].actionCardsPlayedThisTurn).toBe(3);
  await page.locator('[data-minion-uid="host"]').hover();
  await expect(page.locator('[data-minion-uid="host"]')).toHaveAttribute('data-attached-overlay-visible', 'true');
  await page.locator('[data-attached-action-uid="power"]').click();
  await game.waitForInteraction('geckos_gecko_power', 10000);
  await game.screenshot('壁虎力量可用天赋选择', testInfo);
  await page.getByRole('button', { name: /放置.*1.*标记/ }).click();
  await expect.poll(async () => (await game.getState()).core.bases[0].minions[0].powerCounters).toBe(1);
});
