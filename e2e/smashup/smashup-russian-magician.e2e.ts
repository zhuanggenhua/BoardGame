import { test, expect } from '../framework';
import { setChineseLocale } from '../helpers/common';

test('愚蠢的魔术师可整理原有手牌并禁止重复选择', async ({ page, game }, testInfo) => {
  test.setTimeout(120000);
  await setChineseLocale(page.context());
  await game.openTestGame('smashup', { numPlayers: 2, skipInitialization: true }, 45000);
  await game.setupScene({
    gameId: 'smashup', currentPlayer: '0', phase: 'playCards',
    player0: {
      hand: [
        { uid: 'magician', defId: 'russian_fairy_tales_foolish_magician', type: 'minion', owner: '0' },
        { uid: 'old-card', defId: 'russian_fairy_tales_the_water_of_life', type: 'action', owner: '0' },
      ],
      deck: [
        { uid: 'draw-a', defId: 'russian_fairy_tales_tsar_eagle', type: 'minion', owner: '0' },
        { uid: 'draw-b', defId: 'russian_fairy_tales_toad', type: 'minion', owner: '0' },
        { uid: 'draw-c', defId: 'russian_fairy_tales_baba_yaga', type: 'minion', owner: '0' },
      ],
      discard: [], factions: ['russian_fairy_tales', 'aliens'], minionsPlayed: 0, minionLimit: 1,
    },
    player1: { hand: [], deck: [], discard: [], factions: ['pirates', 'ninjas'] },
    bases: [{ defId: 'base_gingerbread_house', minions: [] }],
  });
  await game.playCard('russian_fairy_tales_foolish_magician', { targetBaseIndex: 0 });
  await game.waitForInteraction('russian_fairy_tales_foolish_magician', 15000);
  const options = await game.getInteractionOptions();
  const option = (uid: string, placement: 'top' | 'bottom') => {
    const found = options.find(item => item.value?.cardUid === uid && item.value?.placement === placement);
    expect(found).toBeDefined();
    return page.locator(`[data-option-id="${found.id}"]`).first();
  };
  const confirm = page.getByRole('button', { name: /^确认/ });
  await option('old-card', 'top').click();
  await option('old-card', 'bottom').click();
  await option('draw-b', 'bottom').click();
  await expect(confirm).toBeDisabled();
  await game.screenshot('愚蠢魔术师-重复选择不可确认', testInfo);
  await option('old-card', 'top').click();
  await option('draw-c', 'top').click();
  await expect(confirm).toBeEnabled();
  await confirm.click();
  await game.waitForNoInteraction(10000);
  await expect.poll(async () => {
    const player = (await game.getState()).core.players['0'];
    return { hand: player.hand.map((card: { uid: string }) => card.uid), deck: player.deck.map((card: { uid: string }) => card.uid) };
  }).toEqual({ hand: ['draw-a'], deck: ['draw-c', 'old-card', 'draw-b'] });
  for (const uid of ['old-card', 'draw-b', 'draw-c']) {
    await expect(page.locator(`[data-testid="su-hand-area"] [data-card-uid="${uid}"]`)).toHaveCount(0, { timeout: 10000 });
  }
  await game.screenshot('愚蠢魔术师-原手牌整理完成', testInfo);
});
