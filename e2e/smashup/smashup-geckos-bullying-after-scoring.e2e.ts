import { test, expect } from '../framework';
import { setChineseLocale } from '../helpers/common';

test('校园暴力在未获胜的基地计分后返回该基地自己的随从', async ({ page, game }, testInfo) => {
  test.setTimeout(120000);
  await setChineseLocale(page.context());
  await game.openTestGame('smashup', { numPlayers: 2, skipInitialization: true }, 45000);
  await game.setupScene({
    gameId: 'smashup', currentPlayer: '0', phase: 'playCards',
    player0: { hand: [{ uid: 'bullying', defId: 'geckos_now_you_know_bullying', type: 'action', owner: '0' }], deck: [], discard: [], factions: ['adolescent_epic_geckos', 'aliens'] },
    player1: { hand: [], deck: [], discard: [], factions: ['pirates', 'ninjas'] },
    bases: [
      { defId: 'base_the_homeworld', minions: [{ uid: 'decoy', defId: 'geckos_june', owner: '0', controller: '0' }] },
      { defId: 'base_the_jungle', minions: [
        { uid: 'own', defId: 'geckos_june', owner: '0', controller: '0' },
        { uid: 'opponent', defId: 'geckos_hokusai', owner: '1', controller: '1', powerCounters: 8 },
      ] },
    ],
  });
  await page.getByTestId('su-end-turn-action-button').click();
  await game.waitForInteraction('smashup_reaction_choose', 20000);
  await game.selectInteractionOptionBy((option: { value?: { cardUid?: string } }) => option.value?.cardUid === 'bullying', '打出校园暴力');
  await game.waitForInteraction('geckos_now_you_know_bullying_special', 10000);
  await expect(page.getByTestId('me-first-waiting-shell')).toHaveCount(0);
  await game.screenshot('校园暴力计分后选自己随从', testInfo);
  await page.locator('[data-minion-uid="own"]').click();
  await expect.poll(async () => (await game.getState()).core.players['0'].hand.some((card: { uid: string }) => card.uid === 'own')).toBe(true);
  await expect.poll(async () => (await game.getState()).core.bases[0].minions.some((minion: { uid: string }) => minion.uid === 'decoy')).toBe(true);
});

test('校园暴力不能在自己赢得的基地计分后打出', async ({ page, game }) => {
  test.setTimeout(120000);
  await setChineseLocale(page.context());
  await game.openTestGame('smashup', { numPlayers: 2, skipInitialization: true }, 45000);
  await game.setupScene({
    gameId: 'smashup', currentPlayer: '0', phase: 'playCards',
    player0: { hand: [{ uid: 'bullying', defId: 'geckos_now_you_know_bullying', type: 'action', owner: '0' }], deck: [], discard: [], factions: ['adolescent_epic_geckos', 'aliens'] },
    player1: { hand: [], deck: [], discard: [], factions: ['pirates', 'ninjas'] },
    bases: [{ defId: 'base_the_jungle', minions: [
      { uid: 'winner', defId: 'geckos_hokusai', owner: '0', controller: '0', powerCounters: 8 },
      { uid: 'opponent', defId: 'geckos_june', owner: '1', controller: '1' },
    ] }],
  });
  await page.getByTestId('su-end-turn-action-button').click();
  await page.waitForFunction(() => {
    const state = (window as any).__BG_TEST_HARNESS__?.state?.get?.();
    return state?.core?.players?.['0']?.vp >= 2
      && (state?.sys?.interaction?.current?.data?.sourceId === 'smashup_reaction_choose' || state?.sys?.phase !== 'scoreBases');
  }, { timeout: 30000 });
  const state = await game.getState();
  const options = state.sys.interaction?.current?.data?.options ?? [];
  expect(options.some((option: { value?: { cardUid?: string } }) => option.value?.cardUid === 'bullying')).toBe(false);
});
