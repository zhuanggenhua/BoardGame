import { test, expect } from '../framework';
import { setChineseLocale } from '../helpers/common';

test('连续打出回旋踢时第二张按非首张行动抽三张', async ({ page, game }, testInfo) => {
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
    bases: [{ defId: 'base_gingerbread_house', minions: [] }],
  });
  await game.playCard('geckos_flip_kick');
  await expect.poll(async () => (await game.getState()).core.players['0'].actionCardsPlayedThisTurn).toBe(1);
  await game.playCard('geckos_flip_kick');
  await expect.poll(async () => {
    const player = (await game.getState()).core.players['0'];
    return { played: player.actionCardsPlayedThisTurn, hand: player.hand.map((card: { uid: string }) => card.uid).sort() };
  }).toEqual({ played: 2, hand: ['a', 'b', 'c', 'd'] });
  await game.screenshot('第二张回旋踢抽三张', testInfo);
});
