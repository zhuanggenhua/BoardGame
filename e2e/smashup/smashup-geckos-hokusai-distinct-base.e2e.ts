import { test, expect } from '../framework';
import { setChineseLocale } from '../helpers/common';

test('北斋天赋每个基地最多选择一个随从', async ({ page, game }, testInfo) => {
  test.setTimeout(120000);
  await setChineseLocale(page.context());
  await game.openTestGame('smashup', { numPlayers: 2, skipInitialization: true }, 45000);
  await game.setupScene({
    gameId: 'smashup', currentPlayer: '0', phase: 'playCards',
    player0: { hand: [], deck: [], discard: [], factions: ['adolescent_epic_geckos', 'aliens'], actionsPlayed: 1, actionLimit: 1, actionCardsPlayedThisTurn: 2 },
    player1: { hand: [], deck: [], discard: [], factions: ['pirates', 'ninjas'] },
    bases: [
      { defId: 'base_gingerbread_house', minions: [
        { uid: 'hokusai', defId: 'geckos_hokusai', owner: '0', controller: '0', talentUsed: false },
        { uid: 'same-base', defId: 'geckos_june', owner: '0', controller: '0' },
      ] },
      { defId: 'base_the_homeworld', minions: [
        { uid: 'other-base', defId: 'geckos_june', owner: '1', controller: '1' },
      ] },
    ],
  });
  await page.locator('[data-minion-uid="hokusai"]').click({ position: { x: 25, y: 15 } });
  await game.waitForInteraction('geckos_hokusai_talent', 10000);
  await page.locator('[data-minion-uid="hokusai"]').click({ position: { x: 25, y: 15 } });
  await page.locator('[data-minion-uid="same-base"]').click();
  const confirm = page.getByRole('button', { name: /^确认/ });
  await expect(confirm).toBeDisabled();
  await game.screenshot('北斋同基地重复选择不可确认', testInfo);
  await page.locator('[data-minion-uid="same-base"]').click();
  await page.locator('[data-minion-uid="other-base"]').click();
  await expect(confirm).toBeEnabled();
  await confirm.click();
  await game.waitForNoInteraction(10000);
  await expect.poll(async () => {
    const state = await game.getState();
    return state.core.bases.map((base: { minions: { uid: string; powerCounters?: number }[] }) => base.minions.map(m => [m.uid, m.powerCounters ?? 0]));
  }).toEqual([[['hokusai', 1], ['same-base', 0]], [['other-base', 1]]]);
  await game.screenshot('北斋跨基地各放置一个标记', testInfo);
});
