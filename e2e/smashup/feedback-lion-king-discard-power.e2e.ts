import { expect, test } from '../framework';
import { setChineseLocale } from '../helpers/common';

test('幼狮和木法沙在弃牌堆时娜娜与辛巴显示力量加成', async ({ page, game }, testInfo) => {
  test.setTimeout(120000);
  await setChineseLocale(page.context());
  await game.openTestGame('smashup', {
    p0: 'lion_king,frozen', p1: 'pirates,ninjas', skipFactionSelect: true, seed: 20261125,
  }, 45000);
  await game.setupScene({
    gameId: 'smashup', currentPlayer: '0', phase: 'playCards',
    player0: {
      hand: [], deck: [], discard: [
        { uid: 'cub-discard', defId: 'lion_king_lion_cub', type: 'minion', owner: '0' },
        { uid: 'mufasa-discard', defId: 'lion_king_mufasa', type: 'minion', owner: '0' },
      ], factions: ['lion_king', 'frozen'], minionsPlayed: 0, minionLimit: 1, actionsPlayed: 0, actionLimit: 1, vp: 0,
    },
    player1: { hand: [], deck: [], discard: [], factions: ['pirates', 'ninjas'], vp: 0 },
    bases: [{ defId: 'base_halloween_town', minions: [
      { uid: 'nala', defId: 'lion_king_nala', owner: '0', controller: '0', power: 4 },
      { uid: 'simba', defId: 'lion_king_simba', owner: '0', controller: '0', power: 4 },
    ] }, { defId: 'base_woodland_cottage', minions: [] }],
  });
  await game.waitForPhase('playCards');
  await expect(page.locator('[data-minion-uid="nala"]').first()).toBeVisible();
  await expect(page.locator('[data-minion-uid="simba"]').first()).toBeVisible();
  await expect(page.getByTestId('su-minion-power-badge-nala')).toHaveText('+2');
  await expect(page.getByTestId('su-minion-power-badge-simba')).toHaveText('+2');
  await game.screenshot('娜娜和辛巴-弃牌条件生效', testInfo);
});
