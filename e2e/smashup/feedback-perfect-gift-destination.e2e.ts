import { expect, test } from '../framework';
import { setChineseLocale } from '../helpers/common';
import { captureEvidenceSourceIdentity } from '../framework/sourceIdentity';

test('完美的礼物先结算行动效果并只选择一次最终接收者', async ({ page, game }, testInfo) => {
  test.setTimeout(120000);
  await setChineseLocale(page.context());
  await game.openTestGame('smashup', { p0: 'anansi_tales,aliens', p1: 'pirates,ninjas', skipFactionSelect: true, seed: 20261126 }, 45000);
  await game.setupScene({
    gameId: 'smashup', currentPlayer: '0', phase: 'playCards',
    player0: {
      hand: [{ uid: 'perfect', defId: 'anansi_tales_the_perfect_gift', type: 'action', owner: '0' }],
      deck: [
        { uid: 'selected', defId: 'anansi_tales_let_it_be_full_and_eat', type: 'action', owner: '0' },
        { uid: 'draw-a', defId: 'wizard_neophyte', type: 'minion', owner: '0' },
        { uid: 'draw-b', defId: 'wizard_neophyte', type: 'minion', owner: '0' },
      ],
      discard: [], factions: ['anansi_tales', 'aliens'], minionsPlayed: 0, minionLimit: 1, actionsPlayed: 0, actionLimit: 1, vp: 0,
    },
    player1: { hand: [], deck: [], discard: [], factions: ['pirates', 'ninjas'], vp: 0 },
    bases: [{ defId: 'base_the_jungle', minions: [] }],
  });
  await game.waitForPhase('playCards');
  await captureEvidenceSourceIdentity(page, 'smashup');
  await game.playCard('anansi_tales_the_perfect_gift');
  await game.waitForInteraction('anansi_tales_the_perfect_gift', 10000);
  await game.clickRenderedInteractionOptionBy(option => option.value?.cardUid === 'selected', '选择牌库中的让它吃饱');
  await game.waitForInteraction('anansi_tales_the_perfect_gift_gift', 10000);
  await game.screenshot('完美的礼物-唯一接收者选择', testInfo);
  await game.clickRenderedInteractionOptionBy(option => option.value?.targetPlayerId === '1', '选择最终接收者');
  await game.waitForNoInteraction(10000);
  const state = await game.getState();
  expect(state.core.players['0'].hand.map((card: { uid: string }) => card.uid).sort()).toEqual(['draw-a', 'draw-b']);
  expect(state.core.players['1'].hand.map((card: { uid: string }) => card.uid)).toContain('selected');
  await game.screenshot('完美的礼物-抽牌和赠牌后', testInfo);
  const identity = await captureEvidenceSourceIdentity(page, 'smashup');
  await testInfo.attach('source-identity', { body: JSON.stringify(identity, null, 2), contentType: 'application/json' });
});
