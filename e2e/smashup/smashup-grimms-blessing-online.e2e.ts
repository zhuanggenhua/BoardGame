import { test, expect } from '../framework';
import { completeFactionSelection } from '../helpers/smashup';
import { getMatchState, injectMatchState } from '../helpers/state-injection';
import { cleanupTwoPlayerMatch, setupTwoPlayerMatch, waitForHandArea } from './smashup-helpers';
import { getEvidenceScreenshotPath } from '../framework/evidenceScreenshots';
import { mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';

test('在线对手祝福的公开搭档名与隐藏牌库同时正确', async ({ browser }, testInfo) => {
  test.setTimeout(180000);
  const setup = await setupTwoPlayerMatch(browser, testInfo.project.use.baseURL as string | undefined, { skipImageGate: true });
  expect(setup, '在线房间应可用').not.toBeNull();
  if (!setup) return;
  const { hostPage, guestPage, matchId } = setup;
  try {
    await completeFactionSelection(hostPage, guestPage, ['pirates', 'aliens'], ['ninjas', 'dinosaurs']);
    await Promise.all([waitForHandArea(hostPage, 45000), waitForHandArea(guestPage, 45000)]);
    const state = structuredClone(await getMatchState(matchId, hostPage)) as any;
    state.core.turnOrder = ['0', '1'];
    state.core.currentPlayerIndex = 0;
    state.core.activePlayerId = '0';
    state.core.phase = 'playCards';
    state.sys.turnOrder = ['0', '1'];
    state.sys.currentPlayerIndex = 0;
    state.sys.phase = 'playCards';
    state.core.players['0'].hand = [];
    state.core.players['1'].deck = [{ uid: 'hidden-gretel', defId: 'grimms_fairy_tales_gretel', type: 'minion', owner: '1' }];
    const minion = (uid: string, defId: string, owner: string, power: number) => ({
      uid, defId, owner, controller: owner, basePower: power, powerCounters: 0,
      powerModifier: 0, tempPowerModifier: 0, talentUsed: false, attachedActions: [],
    });
    state.core.bases[0] = {
      ...state.core.bases[0], defId: 'base_gingerbread_house',
      minions: [
        minion('online-hansel', 'grimms_fairy_tales_hansel', '0', 2),
        minion('online-enemy-a', 'pirate_first_mate', '1', 2),
        minion('online-enemy-b', 'ninja_acolyte', '1', 2),
      ],
      ongoingActions: [{ uid: 'online-blessing', defId: 'grimms_fairy_tales_grimms_blessing', ownerId: '1' }],
    };
    state.sys.interaction = { current: null, queue: [], isBlocked: false };
    await injectMatchState(matchId, state, hostPage);
    await expect.poll(async () => hostPage.evaluate(() => {
      const core = (window as any).__BG_TEST_HARNESS__?.state?.get?.()?.core;
      return {
        deckDef: core?.players?.['1']?.deck?.[0]?.defId,
        names: core?.bases?.[0]?.ongoingActions?.find((card: any) => card.uid === 'online-blessing')?.metadata?.publicEffectiveMinionNames,
      };
    }), { timeout: 15000 }).toEqual({ deckDef: 'hidden_private_card', names: expect.arrayContaining(['grimms_fairy_tales_gretel']) });
    await expect(hostPage.getByTestId('su-minion-power-badge-online-hansel')).toHaveText('+2', { timeout: 15000 });
    await expect(guestPage.getByTestId('su-minion-power-badge-online-hansel')).toHaveText('+2', { timeout: 15000 });
    for (const [page, name] of [[hostPage, '房主视角'], [guestPage, '客人视角']] as const) {
      const path = getEvidenceScreenshotPath(testInfo, name, { filename: `${name}.jpg` });
      await mkdir(dirname(path), { recursive: true });
      await page.screenshot({ path, type: 'jpeg', quality: 85 });
    }

    state.core.bases[0].minions = [
      minion('online-raptor', 'dino_war_raptor', '1', 2),
      minion('online-ally', 'pirate_first_mate', '1', 2),
    ];
    await injectMatchState(matchId, state, hostPage);
    await expect(hostPage.getByTestId('su-minion-power-badge-online-raptor')).toHaveText('+2', { timeout: 15000 });
    await expect(guestPage.getByTestId('su-minion-power-badge-online-raptor')).toHaveText('+2', { timeout: 15000 });
    const raptorScreenshot = getEvidenceScreenshotPath(testInfo, '战斗猛禽', { filename: '战斗猛禽.jpg' });
    await mkdir(dirname(raptorScreenshot), { recursive: true });
    await hostPage.screenshot({ path: raptorScreenshot, type: 'jpeg', quality: 85 });
  } finally {
    await cleanupTwoPlayerMatch(setup);
  }
});
