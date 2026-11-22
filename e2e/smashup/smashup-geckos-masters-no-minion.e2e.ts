import { test, expect } from '../framework';
import { setChineseLocale } from '../helpers/common';

test('大师的教学没有己方随从时仍给予首张行动的额外行动', async ({ page, game }, testInfo) => {
  test.setTimeout(120000);
  await setChineseLocale(page.context());
  await game.openTestGame('smashup', { numPlayers: 2, skipInitialization: true }, 45000);
  await game.setupScene({
    gameId: 'smashup', currentPlayer: '0', phase: 'playCards',
    player0: {
      hand: [
        { uid: 'teachings', defId: 'geckos_masters_teachings', type: 'action', owner: '0' },
        { uid: 'kick', defId: 'geckos_flip_kick', type: 'action', owner: '0' },
      ],
      deck: [
        { uid: 'draw-a', defId: 'geckos_june', type: 'minion', owner: '0' },
        { uid: 'draw-b', defId: 'geckos_hokusai', type: 'minion', owner: '0' },
        { uid: 'draw-c', defId: 'geckos_monet', type: 'minion', owner: '0' },
      ], discard: [], factions: ['adolescent_epic_geckos', 'aliens'], actionsPlayed: 0, actionLimit: 1,
    },
    player1: { hand: [], deck: [], discard: [], factions: ['pirates', 'ninjas'] },
    bases: [{ defId: 'base_gingerbread_house', minions: [] }],
  });
  await game.playCard('geckos_masters_teachings');
  await game.waitForNoInteraction(10000);
  await expect.poll(async () => {
    const player = (await game.getState()).core.players['0'];
    return { actionsPlayed: player.actionsPlayed, actionLimit: player.actionLimit };
  }).toEqual({ actionsPlayed: 1, actionLimit: 2 });
  await game.screenshot('大师的教学无随从仍可额外出牌', testInfo);
  await game.playCard('geckos_flip_kick');
  await expect.poll(async () => {
    const player = (await game.getState()).core.players['0'];
    return { played: player.actionCardsPlayedThisTurn, kickInDiscard: player.discard.some((card: { uid: string }) => card.uid === 'kick') };
  }).toEqual({ played: 2, kickInDiscard: true });
});
