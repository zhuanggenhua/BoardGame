import { test, expect } from '../framework';
import { setChineseLocale } from '../helpers/common';

test('格林童话搭档由对手控制时仍生效', async ({ page, game }, testInfo) => {
  test.setTimeout(120000);
  await setChineseLocale(page.context());
  await game.openTestGame('smashup', { numPlayers: 2, skipInitialization: true }, 45000);
  await game.setupScene({
    gameId: 'smashup', currentPlayer: '0', phase: 'playCards',
    player0: {
      hand: [{ uid: 'hansel', defId: 'grimms_fairy_tales_hansel', type: 'minion', owner: '0' }],
      deck: [], discard: [], factions: ['grimms_fairy_tales', 'aliens'], minionsPlayed: 0, minionLimit: 1,
      actionsPlayed: 0, actionLimit: 1,
    },
    player1: { hand: [], deck: [], discard: [], factions: ['pirates', 'ninjas'] },
    bases: [{ defId: 'base_gingerbread_house', minions: [
      { uid: 'gretel', defId: 'grimms_fairy_tales_gretel', owner: '0', controller: '1', power: 2 },
      { uid: 'prince', defId: 'grimms_fairy_tales_prince_charming', owner: '0', controller: '0', power: 4 },
      { uid: 'princess', defId: 'grimms_fairy_tales_charming_princess', owner: '0', controller: '1', power: 4 },
    ] }],
  });
  await game.playCard('grimms_fairy_tales_hansel', { targetBaseIndex: 0 });
  await game.waitForNoInteraction(10000);
  await expect(page.getByTestId('su-minion-power-badge-hansel')).toHaveText('+2');
  await expect(page.getByTestId('su-minion-power-badge-gretel')).toHaveText('+2');
  await game.screenshot('对手控制搭档-持续力量', testInfo);
  const prince = page.locator('[data-minion-uid="prince"]').first();
  await expect(prince).toBeVisible();
  const box = await prince.boundingBox();
  if (!box) throw new Error('无法定位白马王子');
  await prince.click({ position: { x: box.width / 2, y: 5 } });
  await expect.poll(async () => {
    const state = await game.getState();
    return { used: state.core.bases[0].minions.find((minion: { uid: string }) => minion.uid === 'prince')?.talentUsed,
      actionLimit: state.core.players['0'].actionLimit };
  }).toEqual({ used: true, actionLimit: 2 });
  await game.screenshot('对手控制搭档-白马王子天赋', testInfo);
});
