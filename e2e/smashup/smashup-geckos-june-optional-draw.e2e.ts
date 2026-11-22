import { test, expect } from '../framework';
import { setChineseLocale } from '../helpers/common';

for (const shouldDraw of [false, true]) {
  test(`爱普莉尔可选择${shouldDraw ? '抽牌' : '不抽牌'}`, async ({ page, game }, testInfo) => {
    test.setTimeout(120000);
    await setChineseLocale(page.context());
    await game.openTestGame('smashup', { numPlayers: 2, skipInitialization: true }, 45000);
    await game.setupScene({
      gameId: 'smashup', currentPlayer: '0', phase: 'playCards',
      player0: {
        hand: [{ uid: 'june', defId: 'geckos_june', type: 'minion', owner: '0' }],
        deck: [{ uid: 'top-card', defId: 'geckos_monet', type: 'minion', owner: '0' }],
        discard: [], factions: ['adolescent_epic_geckos', 'aliens'], minionsPlayed: 0, minionLimit: 1,
      },
      player1: { hand: [], deck: [], discard: [], factions: ['pirates', 'ninjas'] },
      bases: [{ defId: 'base_gingerbread_house', minions: [], ongoingActions: [] }],
    });
    await game.playCard('geckos_june', { targetBaseIndex: 0 });
    await game.waitForInteraction('geckos_june_draw', 10000);
    await game.screenshot('爱普莉尔选择是否抽牌', testInfo);
    await game.selectInteractionOptionBy(
      (option: { value?: { choice?: string; skip?: boolean } }) => shouldDraw ? option.value?.choice === 'draw' : option.value?.skip === true,
      shouldDraw ? '抽牌' : '不抽牌',
    );
    await game.waitForNoInteraction(10000);
    await expect.poll(async () => {
      const state = await game.getState();
      return {
        hand: state.core.players['0'].hand.map((card: { uid: string }) => card.uid),
        deck: state.core.players['0'].deck.map((card: { uid: string }) => card.uid),
      };
    }).toEqual(shouldDraw ? { hand: ['top-card'], deck: [] } : { hand: [], deck: ['top-card'] });
  });
}

test('爱普莉尔可交换进入力量为零的不同名随从', async ({ page, game }, testInfo) => {
  test.setTimeout(120000);
  await setChineseLocale(page.context());
  await game.openTestGame('smashup', { numPlayers: 2, skipInitialization: true }, 45000);
  await game.setupScene({
    gameId: 'smashup', currentPlayer: '0', phase: 'playCards',
    player0: {
      hand: [
        { uid: 'june', defId: 'geckos_june', type: 'minion', owner: '0' },
        { uid: 'zero', defId: 'astroknights_ghost_knight', type: 'minion', owner: '0' },
      ],
      deck: [], discard: [], factions: ['adolescent_epic_geckos', 'astroknights'], minionsPlayed: 0, minionLimit: 1,
    },
    player1: { hand: [], deck: [], discard: [], factions: ['pirates', 'ninjas'] },
    bases: [{ defId: 'base_gingerbread_house', minions: [
      { uid: 'four', defId: 'geckos_hokusai', owner: '0', controller: '0' },
    ], ongoingActions: [] }],
  });
  await game.playCard('geckos_june', { targetBaseIndex: 0 });
  await game.waitForInteraction('geckos_june_swap_source', 10000);
  await game.selectInteractionOptionBy((option: { value?: { minionUid?: string } }) => option.value?.minionUid === 'four', '选择四力随从');
  await game.waitForInteraction('geckos_june_swap_candidate', 10000);
  await game.screenshot('爱普莉尔选择零力量随从', testInfo);
  await game.selectInteractionOptionBy((option: { value?: { cardUid?: string } }) => option.value?.cardUid === 'zero', '选择零力量随从');
  await game.waitForNoInteraction(10000);
  await expect.poll(async () => {
    const state = await game.getState();
    return {
      minions: state.core.bases[0].minions.map((card: { uid: string }) => card.uid).sort(),
      hand: state.core.players['0'].hand.map((card: { uid: string }) => card.uid),
    };
  }).toEqual({ minions: ['june', 'zero'], hand: ['four'] });
});
