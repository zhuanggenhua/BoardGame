import { test, expect } from '../framework';
import { setChineseLocale } from '../helpers/common';

test('太阳神庙在另一个行动打到此基地后自动抽牌', async ({ page, game }, testInfo) => {
  test.setTimeout(120000);
  await setChineseLocale(page.context());
  await game.openTestGame('smashup', { numPlayers: 2, skipInitialization: true }, 45000);
  await game.setupScene({
    gameId: 'smashup', currentPlayer: '0', phase: 'playCards',
    player0: {
      hand: [{ uid: 'armory', defId: 'ancient_incas_armory', type: 'action', owner: '0' }],
      deck: [{ uid: 'draw-card', defId: 'ancient_incas_llama', type: 'minion', owner: '0' }],
      discard: [], factions: ['ancient_incas', 'aliens'], actionsPlayed: 0, actionLimit: 1,
    },
    player1: { hand: [], deck: [], discard: [], factions: ['pirates', 'ninjas'] },
    bases: [{ defId: 'base_gingerbread_house', minions: [],
      ongoingActions: [{ uid: 'temple', defId: 'ancient_incas_temple_of_the_sun', ownerId: '0' }] }],
  });
  await game.playCard('ancient_incas_armory', { targetBaseIndex: 0 });
  await game.waitForNoInteraction(10000);
  await expect.poll(async () => {
    const state = await game.getState();
    return { hand: state.core.players['0'].hand.map((card: { uid: string }) => card.uid),
      hasArmory: state.core.bases[0].ongoingActions.some((card: { uid: string }) => card.uid === 'armory') };
  }).toEqual({ hand: ['draw-card'], hasArmory: true });
  await expect(page.locator('[data-testid="su-hand-area"] [data-card-uid="draw-card"]')).toBeVisible();
  await game.screenshot('太阳神庙-强制抽牌完成', testInfo);
});
