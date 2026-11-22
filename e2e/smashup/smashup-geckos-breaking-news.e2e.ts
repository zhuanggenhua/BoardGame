import { test, expect } from '../framework';
import { setChineseLocale } from '../helpers/common';

test('爆炸新闻抓一张并由玩家指定其余牌顺序', async ({ page, game }, testInfo) => {
  test.setTimeout(120000);
  await setChineseLocale(page.context());
  await game.openTestGame('smashup', { numPlayers: 2, skipInitialization: true }, 45000);
  await game.setupScene({
    gameId: 'smashup', currentPlayer: '0', phase: 'playCards',
    player0: { hand: [{ uid: 'news', defId: 'geckos_breaking_news', type: 'action', owner: '0' }],
      deck: [
        { uid: 'one', defId: 'geckos_june', type: 'minion', owner: '0' },
        { uid: 'two', defId: 'geckos_monet', type: 'minion', owner: '0' },
        { uid: 'three', defId: 'geckos_hokusai', type: 'minion', owner: '0' },
        { uid: 'four', defId: 'geckos_van_gogh', type: 'minion', owner: '0' },
        { uid: 'unseen', defId: 'geckos_kandinsky', type: 'minion', owner: '0' },
      ], discard: [], factions: ['adolescent_epic_geckos', 'aliens'] },
    player1: { hand: [], deck: [], discard: [], factions: ['pirates', 'ninjas'] },
    bases: [{ defId: 'base_gingerbread_house', minions: [] }],
  });
  await game.playCard('geckos_breaking_news');
  await game.waitForInteraction('geckos_breaking_news_pick', 10000);
  const pickOptions = (await game.getState()).sys.interaction.current.data.options;
  const pick = pickOptions.find((option: { value?: { cardUid?: string } }) => option.value?.cardUid === 'two');
  await page.locator(`[data-option-id="${pick.id}"]`).click();
  await game.waitForInteraction('geckos_breaking_news_order', 10000);
  const options = (await game.getState()).sys.interaction.current.data.options;
  for (const uid of ['four', 'one', 'three']) {
    const option = options.find((entry: { value?: { cardUid?: string } }) => entry.value?.cardUid === uid);
    await page.locator(`[data-option-id="${option.id}"]`).click();
  }
  await game.screenshot('爆炸新闻排序交互', testInfo);
  await page.getByRole('button', { name: /^确认\s*\(3\)$/ }).click();
  await expect.poll(async () => (await game.getState()).core.players['0'].deck.map((card: { uid: string }) => card.uid))
    .toEqual(['four', 'one', 'three', 'unseen']);
  expect((await game.getState()).core.players['0'].hand.some((card: { uid: string }) => card.uid === 'two')).toBe(true);
});
