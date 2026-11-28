import { expect, test } from '../framework';
import { setChineseLocale } from '../helpers/common';
import { captureEvidenceSourceIdentity } from '../framework/sourceIdentity';

test('携带对手减力的杏子公主移入美丽城堡后页面正常显示', async ({ page, game }, testInfo) => {
  test.setTimeout(120000);
  await setChineseLocale(page.context());
  await game.openTestGame('smashup', {
    p0: 'princesses,musketeers', p1: 'kitty_cats,pirates', skipFactionSelect: true, seed: 20261125,
  }, 45000);
  await game.setupScene({
    gameId: 'smashup', currentPlayer: '0', phase: 'playCards',
    player0: {
      hand: [{ uid: 'make-way', defId: 'musketeers_make_way', type: 'action', owner: '0' }],
      deck: [], discard: [], factions: ['princesses', 'musketeers'],
      minionsPlayed: 0, minionLimit: 1, actionsPlayed: 0, actionLimit: 1, vp: 0,
    },
    player1: { hand: [], deck: [], discard: [], factions: ['kitty_cats', 'pirates'], vp: 0 },
    bases: [
      { defId: 'base_woodland_cottage', minions: [{
        uid: 'apricot', defId: 'princesses_apricot', owner: '0', controller: '0', power: 5,
        attachedActions: [{ uid: 'grumpiness', defId: 'kitty_cats_grumpiness', ownerId: '1' }],
      }] },
      { defId: 'base_beautiful_castle', minions: [] },
    ],
  });
  await game.waitForPhase('playCards');
  await captureEvidenceSourceIdentity(page, 'smashup');
  await game.screenshot('美丽城堡-移动前', testInfo);
  await game.playCard('musketeers_make_way');
  await game.waitForInteraction('musketeers_make_way', 10000);
  await game.selectInteractionOptionBy(option => (option.value as { minionUid?: string })?.minionUid === 'apricot', '选择杏子公主');
  await game.waitForInteraction('musketeers_make_way_destination', 10000);
  await game.selectInteractionOptionBy(option => (option.value as { baseIndex?: number })?.baseIndex === 1, '移入美丽城堡');
  await game.waitForNoInteraction(10000);
  await expect.poll(async () => (await game.getState()).core.bases[1]?.minions?.some((minion: { uid: string }) => minion.uid === 'apricot')).toBe(true);
  await expect(page.locator('[data-minion-uid="apricot"]').first()).toBeVisible();
  await expect(page.getByTestId('su-minion-power-badge-apricot')).toHaveText('-2');
  await game.screenshot('美丽城堡-携减力移入后', testInfo);
  const identity = await captureEvidenceSourceIdentity(page, 'smashup');
  await testInfo.attach('source-identity', { body: JSON.stringify(identity, null, 2), contentType: 'application/json' });
});
