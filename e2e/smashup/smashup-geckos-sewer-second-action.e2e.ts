import { test, expect } from '../framework';
import { setChineseLocale } from '../helpers/common';

test('下水道隐蔽处响应第二张无目标标准行动', async ({ page, game }, testInfo) => {
  test.setTimeout(120000);
  await setChineseLocale(page.context());
  await game.openTestGame('smashup', { numPlayers: 2, skipInitialization: true }, 45000);
  await game.setupScene({
    gameId: 'smashup', currentPlayer: '0', phase: 'playCards',
    player0: {
      hand: [
        { uid: 'kick-a', defId: 'geckos_flip_kick', type: 'action', owner: '0' },
        { uid: 'kick-b', defId: 'geckos_flip_kick', type: 'action', owner: '0' },
      ],
      deck: [
        { uid: 'a', defId: 'geckos_june', type: 'minion', owner: '0' },
        { uid: 'b', defId: 'geckos_monet', type: 'minion', owner: '0' },
        { uid: 'c', defId: 'geckos_hokusai', type: 'minion', owner: '0' },
        { uid: 'd', defId: 'geckos_van_gogh', type: 'minion', owner: '0' },
      ],
      discard: [], factions: ['adolescent_epic_geckos', 'aliens'], actionsPlayed: 0, actionLimit: 1,
    },
    player1: { hand: [], deck: [], discard: [], factions: ['pirates', 'ninjas'] },
    bases: [{ defId: 'base_sewer_hideout', minions: [
      { uid: 'target', defId: 'geckos_june', owner: '0', controller: '0' },
    ] }],
  });
  await game.playCard('geckos_flip_kick');
  await game.waitForNoInteraction(10000);
  await game.playCard('geckos_flip_kick');
  await game.waitForInteraction('base_sewer_hideout', 10000);
  await page.waitForTimeout(5000);
  await game.screenshot('下水道隐蔽处选择标记目标', testInfo);
  await page.locator('[data-minion-uid="target"]').click();
  await game.waitForNoInteraction(10000);
  await expect(page.getByRole('button', { name: '跳过' })).toHaveCount(0, { timeout: 10000 });
  await expect.poll(async () => (await game.getState()).core.bases[0].minions[0].powerCounters).toBe(1);
  await game.screenshot('下水道隐蔽处放置标记', testInfo);
});
