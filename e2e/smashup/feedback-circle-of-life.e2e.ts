import { expect, test } from '../framework';
import { setChineseLocale } from '../helpers/common';

test('生命的循环只提供一次其他角色的额外打出机会', async ({ page, game }, testInfo) => {
  test.setTimeout(120000);
  await setChineseLocale(page.context());
  await game.openTestGame('smashup', {
    p0: 'lion_king,frozen', p1: 'pirates,ninjas', skipFactionSelect: true, seed: 20261125,
  }, 45000);
  await game.setupScene({
    gameId: 'smashup', currentPlayer: '0', phase: 'playCards',
    player0: {
      hand: [{ uid: 'hyenas', defId: 'lion_king_the_hyenas', type: 'action', owner: '0' }],
      deck: [], discard: [{ uid: 'other', defId: 'lion_king_lion_cub', type: 'minion', owner: '0' }],
      factions: ['lion_king', 'frozen'], minionsPlayed: 0, minionLimit: 1, actionsPlayed: 0, actionLimit: 1, vp: 0,
    },
    player1: { hand: [], deck: [], discard: [], factions: ['pirates', 'ninjas'], vp: 0 },
    bases: [{ defId: 'base_the_jungle', minions: [{
      uid: 'host', defId: 'lion_king_zazu', owner: '0', controller: '0', power: 3,
      attachedActions: [{ uid: 'circle', defId: 'lion_king_circle_of_life', ownerId: '0', metadata: { sourceControllerId: '0' } }],
    }] }, { defId: 'base_woodland_cottage', minions: [] }],
  });
  await game.waitForPhase('playCards');
  await game.playCard('lion_king_the_hyenas');
  await game.waitForInteraction('disney_four_factions_prompt', 10000);
  await game.selectInteractionOptionBy(option => (option.value as { minionUid?: string })?.minionUid === 'host', '选择附着生命的循环的角色');
  await game.waitForInteraction('smashup_reaction_choose', 10000);
  await game.selectInteractionOptionBy(option => (option.value as { kind?: string })?.kind === 'trigger', '触发生命的循环');
  await game.waitForInteraction('smashup_immediate_extra_minion', 10000);
  const options = await game.getInteractionOptions();
  expect(options.some(option => (option.value as { cardUid?: string })?.cardUid === 'other')).toBe(true);
  expect(options.some(option => (option.value as { cardUid?: string })?.cardUid === 'host')).toBe(false);
  await game.screenshot('生命的循环-只可选择其他角色', testInfo);
  await game.selectInteractionOptionBy(option => (option.value as { cardUid?: string })?.cardUid === 'other', '选择另一张幼狮');
  await game.waitForInteraction('smashup_immediate_extra_minion_base', 10000);
  await game.selectInteractionOptionBy(option => (option.value as { baseIndex?: number })?.baseIndex === 0, '选择基地');
  await game.waitForNoInteraction(10000);
  const state = await game.getState();
  expect(state.core.bases[0].minions.map((minion: { uid: string }) => minion.uid)).toEqual(['other']);
  await game.screenshot('生命的循环-额外角色打出后', testInfo);
});
