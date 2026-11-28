import { test, expect } from '../framework';
import { setChineseLocale } from '../helpers/common';

test('代表态：投入战斗后玩家可选择就在今晚并作用于额外随从', async ({ page, game }, testInfo) => {
  test.setTimeout(120000);
  await setChineseLocale(page.context());
  await game.openTestGame('smashup', { p0: 'musketeers,disco_dancers', p1: 'mounties,luchadors', skipFactionSelect: true, seed: 20260920 }, 45000);
  await game.setupScene({
    gameId: 'smashup', currentPlayer: '0', phase: 'playCards',
    player0: {
      hand: [
        { uid: 'battle', defId: 'musketeers_to_battle', type: 'action', owner: '0' },
        { uid: 'minion', defId: 'musketeers_young_musketeer', type: 'minion', owner: '0' },
        { uid: 'getdown', defId: 'disco_dancers_get_down_tonight', type: 'action', owner: '0' },
      ],
      deck: [{ uid: 'draw', defId: 'musketeers_make_way', type: 'action', owner: '0' }],
      factions: ['musketeers', 'disco_dancers'], minionsPlayed: 0, minionLimit: 1, actionsPlayed: 0, actionLimit: 1,
    },
    player1: { factions: ['mounties', 'luchadors'] },
    bases: [{ defId: 'base_the_jungle', minions: [] }, { defId: 'base_the_homeworld', minions: [] }],
  });
  await game.playCard('musketeers_to_battle');
  await game.waitForInteraction('smashup_immediate_extra_minion', 10000);
  await game.selectInteractionOptionBy(o => o.value?.cardUid === 'minion', '选择额外随从');
  await game.waitForInteraction('smashup_immediate_extra_minion_base', 10000);
  await game.selectInteractionOptionBy(o => o.value?.baseIndex === 0, '选择基地');
  await game.waitForInteraction('smashup_immediate_extra_action', 10000);
  await game.screenshot('投入战斗-选择额外战术', testInfo);
  await expect(page.locator('[data-card-uid="getdown"]')).toBeVisible();
  await page.locator('[data-card-uid="getdown"]').click();
  await game.waitForInteraction('smashup_immediate_extra_action_minion', 10000);
  await game.clickRenderedInteractionOptionBy(o => o.value?.minionUid === 'minion', '选择刚打出的随从');
  await game.waitForNoInteraction(10000);
  await expect.poll(async () => {
    const state = await game.getState();
    return {
      power: state.core.bases[0].minions.find((m: { uid: string }) => m.uid === 'minion')?.tempPowerModifier,
      drawn: state.core.players['0'].hand.some((c: { uid: string }) => c.uid === 'draw'),
    };
  }).toEqual({ power: 3, drawn: true });
  await game.screenshot('就在今晚-结算后', testInfo);
});
