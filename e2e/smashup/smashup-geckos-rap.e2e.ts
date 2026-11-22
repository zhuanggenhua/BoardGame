import { test, expect } from '../framework';
import { setChineseLocale } from '../helpers/common';

test('壁虎说唱没有可交换牌时仍允许打额外行动', async ({ page, game }, testInfo) => {
  test.setTimeout(120000);
  await setChineseLocale(page.context());
  await game.openTestGame('smashup', { numPlayers: 2, skipInitialization: true }, 45000);
  await game.setupScene({
    gameId: 'smashup', currentPlayer: '0', phase: 'playCards',
    player0: { hand: [
      { uid: 'rap', defId: 'geckos_gecko_rap', type: 'action', owner: '0' },
      { uid: 'kick', defId: 'geckos_flip_kick', type: 'action', owner: '0' },
    ], deck: [], discard: [], factions: ['adolescent_epic_geckos', 'aliens'] },
    player1: { hand: [], deck: [], discard: [], factions: ['pirates', 'ninjas'] },
    bases: [{ defId: 'base_gingerbread_house', minions: [
      { uid: 'own', defId: 'geckos_hokusai', owner: '0', controller: '0' },
    ] }],
  });
  await game.playCard('geckos_gecko_rap');
  await expect.poll(async () => (await game.getState()).core.players['0'].actionCardsPlayedThisTurn).toBe(1);
  await game.screenshot('壁虎说唱无候选后可打额外行动', testInfo);
  await game.playCard('geckos_flip_kick');
  await expect.poll(async () => (await game.getState()).core.players['0'].actionCardsPlayedThisTurn).toBe(2);
});

test('壁虎说唱有合法交换时必须选择来源和候选', async ({ page, game }, testInfo) => {
  test.setTimeout(120000);
  await setChineseLocale(page.context());
  await game.openTestGame('smashup', { numPlayers: 2, skipInitialization: true }, 45000);
  await game.setupScene({
    gameId: 'smashup', currentPlayer: '0', phase: 'playCards',
    player0: { hand: [
      { uid: 'rap', defId: 'geckos_gecko_rap', type: 'action', owner: '0' },
      { uid: 'incoming', defId: 'geckos_june', type: 'minion', owner: '0' },
    ], deck: [], discard: [], factions: ['adolescent_epic_geckos', 'aliens'] },
    player1: { hand: [], deck: [], discard: [], factions: ['pirates', 'ninjas'] },
    bases: [{ defId: 'base_gingerbread_house', minions: [
      { uid: 'own', defId: 'geckos_hokusai', owner: '0', controller: '0' },
    ] }],
  });
  await game.playCard('geckos_gecko_rap');
  await game.waitForInteraction('geckos_gecko_rap_swap_source', 10000);
  let options = (await game.getState()).sys.interaction.current.data.options;
  expect(options.some((option: { value?: { skip?: boolean } }) => option.value?.skip)).toBe(false);
  await game.screenshot('壁虎说唱必须选择交换来源', testInfo);
  await page.locator('[data-minion-uid="own"]').click();
  await game.waitForInteraction('geckos_gecko_rap_swap_candidate', 10000);
  options = (await game.getState()).sys.interaction.current.data.options;
  expect(options.some((option: { value?: { skip?: boolean } }) => option.value?.skip)).toBe(false);
  const incoming = options.find((option: { value?: { cardUid?: string } }) => option.value?.cardUid === 'incoming');
  await page.locator(`[data-option-id="${incoming.id}"]`).click();
  await expect.poll(async () => (await game.getState()).core.bases[0].minions.some((minion: { uid: string }) => minion.uid === 'incoming')).toBe(true);
});
