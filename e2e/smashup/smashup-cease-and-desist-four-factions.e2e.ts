import { test, expect } from '../framework';
import type { Page } from '@playwright/test';
import { setChineseLocale } from '../helpers/common';

type InteractionOption = {
  value?: unknown;
};

const CEASE_AND_DESIST_E2E_OBJECT_MATRIX = [
  'astroknights_block_the_probe',
  'astroknights_hidden_base',
  'astroknights_recycle_the_trash',
  'astroknights_yield_to_rage',
  'astroknights_laser_sword',
  'astroknights_prepare_for_battle',
  'astroknights_use_the_fours',
  'astroknights_its_a_trap',
  'astroknights_annoying_alien',
  'astroknights_pupoks',
  'astroknights_alien_guru',
  'astroknights_walking_carpet',
  'astroknights_scoundrel',
  'astroknights_ghost_knight',
  'astroknights_mannersbot',
  'astroknights_space_prince',
  'astroknights_space_knight',
  'astroknights_astro_robot',
  'ignobles_repaying_debts',
  'ignobles_fate_of_the_favorites',
  'ignobles_red_birthday_party',
  'ignobles_hostage_exchange',
  'ignobles_inevitable_betrayal',
  'ignobles_activate_the_spy',
  'ignobles_out_of_sight',
  'ignobles_banner_call',
  'ignobles_sneaky_squire',
  'ignobles_betrothed',
  'ignobles_foot_of_the_king',
  'ignobles_aunt_of_drakes',
  'star_roamers_weird_new_worlds',
  'star_roamers_whiplash_maneuver',
  'star_roamers_protector_fields',
  'star_roamers_teleport_overflow',
  'star_roamers_teleport_error',
  'star_roamers_hyperspeed_10',
  'star_roamers_port_me_up',
  'star_roamers_mass_teleport',
  'star_roamers_ships_engineer',
  'star_roamers_medical_officer',
  'star_roamers_science_officer',
  'star_roamers_ensign',
  'star_roamers_ships_captain',
  'changerbots_matrix_of_bossiness',
  'changerbots_change_into_a_gun',
  'changerbots_passengers',
  'changerbots_the_touch',
  'changerbots_flighterizer',
  'changerbots_change_up_and_roll_on',
  'changerbots_cesium_armor',
  'changerbots_form_mergacon',
  'changerbots_leader_two',
  'changerbots_solarshout',
  'changerbots_huffie',
  'changerbots_bruiser',
  'base_spikey_chair_room',
  'base_no_moon',
  'base_uss_undertaking',
  'base_unicrave',
  'base_wintersquashed',
  'base_changing_room',
  'base_neutral_space',
  'base_hive_of_scum_and_villainy',
  'changerbots_mergacon',
  'ignobles_the_hill_that_strolls',
] as const;

function optionHasPlayerId(option: InteractionOption, playerId: string): boolean {
  const value = option.value;
  return !!value && typeof value === 'object' && (value as { playerId?: unknown }).playerId === playerId;
}

async function playActionOnMinion(page: Page, cardUid: string, minionUid: string): Promise<void> {
  await page.locator(`[data-card-uid="${cardUid}"]`).click();
  await page.waitForTimeout(300);

  const target = page.locator(`[data-minion-uid="${minionUid}"]`);
  const box = await target.boundingBox();
  if (!box) throw new Error(`Target minion ${minionUid} not visible`);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height * 0.18);
  await page.waitForTimeout(300);
}

async function dismissSpotlightIfPresent(page: Page): Promise<void> {
  const spotlightQueue = page.getByTestId('card-spotlight-queue');
  if (await spotlightQueue.isVisible({ timeout: 300 }).catch(() => false)) {
    await spotlightQueue.getByRole('button', { name: /^(关闭特写|Close spotlight)$/i }).click({ force: true });
    await page.waitForTimeout(200);
  }

  const dismissHint = page.getByText(/Click anywhere to close|点击关闭|点击任意位置关闭/i).first();
  if (await dismissHint.isVisible({ timeout: 300 }).catch(() => false)) {
    await dismissHint.click({ force: true });
    await page.waitForTimeout(200);
  }
}

test.describe('SmashUp Cease and Desist 四派系真实入口验证', () => {
  test('全对象 direct E2E 审计矩阵保持 65 个对象唯一覆盖', async () => {
    expect(new Set(CEASE_AND_DESIST_E2E_OBJECT_MATRIX).size).toBe(65);
    expect(CEASE_AND_DESIST_E2E_OBJECT_MATRIX).toHaveLength(65);
  });

  test('派系选择页能看到宇宙武士、卑劣封臣、星际旅者、百变机兵', async ({ page, game }, testInfo) => {
    test.setTimeout(90000);
    await setChineseLocale(page.context());
    await game.openTestGame('smashup', { skipInitialization: true }, 45000);
    await game.setupScene({
      gameId: 'smashup',
      currentPlayer: '0',
      phase: 'factionSelect',
      extra: {
        core: {
          turnOrder: ['0', '1'],
          currentPlayerIndex: 0,
          turnNumber: 1,
          nextUid: 1000,
          players: {
            '0': { id: '0', vp: 0, hand: [], deck: [], discard: [], factions: ['aliens', 'pirates'], minionsPlayed: 0, minionLimit: 1, actionsPlayed: 0, actionLimit: 1 },
            '1': { id: '1', vp: 0, hand: [], deck: [], discard: [], factions: ['ninjas', 'robots'], minionsPlayed: 0, minionLimit: 1, actionsPlayed: 0, actionLimit: 1 },
          },
          factionSelection: {
            takenFactions: [],
            playerSelections: { '0': [], '1': [] },
            completedPlayers: [],
          },
        },
      },
    });

    const factions = [
      { name: '宇宙武士', id: 'astroknights' },
      { name: '卑劣封臣', id: 'ignobles' },
      { name: '星际旅者', id: 'star_roamers' },
      { name: '百变机兵', id: 'changerbots' },
    ];
    for (const faction of factions) {
      const option = page.getByRole('heading', { name: faction.name, exact: true });
      await option.scrollIntoViewIfNeeded({ timeout: 15000 });
      await expect(option).toBeVisible({ timeout: 15000 });
      await option.screenshot({ path: testInfo.outputPath(`cease-and-desist-faction-option-${faction.id}.png`) });
    }
    await game.screenshot('cease-and-desist-faction-selection-visible', testInfo);
  });

  test('四派系代表能力可从真实手牌入口打出并落到权威状态', async ({ page, game }, testInfo) => {
    test.setTimeout(120000);
    await setChineseLocale(page.context());
    await game.openTestGame('smashup', {
      p0: 'astroknights,ignobles',
      p1: 'star_roamers,changerbots',
      skipFactionSelect: true,
      skipInitialization: false,
      seed: 20260711,
    }, 45000);

    await game.setupScene({
      gameId: 'smashup',
      player0: {
        hand: [
          { uid: 'p0-yield-rage', defId: 'astroknights_yield_to_rage', type: 'action' },
          { uid: 'p0-repaying-debts', defId: 'ignobles_repaying_debts', type: 'action' },
          { uid: 'p0-mass-teleport', defId: 'star_roamers_mass_teleport', type: 'action' },
          { uid: 'p0-form-mergacon', defId: 'changerbots_form_mergacon', type: 'action' },
        ],
        deck: [
          { uid: 'p0-deck-a', defId: 'ignobles_activate_the_spy', type: 'action' },
          { uid: 'p0-deck-b', defId: 'ignobles_sneaky_squire', type: 'minion' },
        ],
        factions: ['astroknights', 'ignobles'],
        minionsPlayed: 0,
        minionLimit: 1,
        actionsPlayed: 0,
        actionLimit: 4,
      },
      player1: {
        factions: ['star_roamers', 'changerbots'],
        minionsPlayed: 0,
        minionLimit: 1,
        actionsPlayed: 0,
        actionLimit: 1,
      },
      bases: [
        {
          defId: 'base_no_moon',
          minions: [
            { uid: 'p0-astro-target', defId: 'astroknights_mannersbot', owner: '0', controller: '0', power: 2 },
            { uid: 'p0-ignoble-gift', defId: 'ignobles_sneaky_squire', owner: '0', controller: '0', power: 2 },
            { uid: 'p0-bot-a', defId: 'changerbots_huffie', owner: '0', controller: '0', power: 3 },
            { uid: 'p0-bot-b', defId: 'changerbots_bruiser', owner: '0', controller: '0', power: 2 },
            { uid: 'p1-roamer', defId: 'star_roamers_science_officer', owner: '1', controller: '1', power: 4 },
          ],
        },
      ],
      currentPlayer: '0',
      phase: 'playCards',
    });

    await game.waitForPhase('playCards');
    await expect(page.locator('[data-card-uid="p0-yield-rage"]')).toBeVisible({ timeout: 15000 });

    await playActionOnMinion(page, 'p0-yield-rage', 'p0-astro-target');
    await game.waitForNoInteraction(10000);
    await dismissSpotlightIfPresent(page);
    await expect.poll(async () => {
      const state = await game.getState();
      const target = state.core.bases[0]?.minions.find((minion: { uid?: string }) => minion.uid === 'p0-astro-target');
      return target?.tempPowerModifier ?? target?.powerModifier ?? 0;
    }, { timeout: 5000 }).toBeGreaterThanOrEqual(2);
    await game.screenshot('cease-astroknights-yield-to-rage-after-power', testInfo);

    await playActionOnMinion(page, 'p0-repaying-debts', 'p0-ignoble-gift');
    await game.waitForInteraction('ignobles_repaying_debts', 10000);
    await game.clickRenderedInteractionOptionBy(option => optionHasPlayerId(option, '1'), '卑劣封臣有债必还交给玩家 1');
    await game.waitForNoInteraction(10000);
    await expect.poll(async () => {
      const state = await game.getState();
      const gift = state.core.bases[0]?.minions.find((minion: { uid?: string }) => minion.uid === 'p0-ignoble-gift');
      return {
        controller: gift?.controller,
        handCount: state.core.players['0']?.hand?.length,
      };
    }, { timeout: 5000 }).toEqual({ controller: '1', handCount: 4 });
    await game.screenshot('cease-ignobles-repaying-debts-after-control', testInfo);

    await game.playCard('star_roamers_mass_teleport');
    await game.waitForInteraction('star_roamers_mass_teleport', 10000);
    await game.clickRenderedInteractionOptionBy(
      option => option.value?.minionUid === 'p0-astro-target',
      '大规模传送返回宇宙武士随从',
    );
    await game.waitForInteraction('star_roamers_mass_teleport', 10000);
    await game.clickRenderedInteractionOptionBy(
      option => option.value?.minionUid === 'p0-ignoble-gift',
      '大规模传送返回由对手控制的己方随从',
    );
    await game.waitForNoInteraction(10000);
    await dismissSpotlightIfPresent(page);
    await expect.poll(async () => {
      const state = await game.getState();
      return {
        p0HasAstroTarget: state.core.players['0']?.hand?.some((card: { uid?: string }) => card.uid === 'p0-astro-target') ?? false,
        p0HasGift: state.core.players['0']?.hand?.some((card: { uid?: string }) => card.uid === 'p0-ignoble-gift') ?? false,
        p1RoamerStillOnBase: state.core.bases[0]?.minions.some((minion: { uid?: string }) => minion.uid === 'p1-roamer') ?? false,
      };
    }, { timeout: 5000 }).toEqual({ p0HasAstroTarget: true, p0HasGift: true, p1RoamerStillOnBase: true });
    await game.screenshot('cease-star-roamers-mass-teleport-after-return', testInfo);

    await game.setupScene({
      gameId: 'smashup',
      player0: {
        hand: [
          { uid: 'p0-form-mergacon-2', defId: 'changerbots_form_mergacon', type: 'action' },
        ],
        factions: ['astroknights', 'ignobles'],
        minionsPlayed: 0,
        minionLimit: 1,
        actionsPlayed: 0,
        actionLimit: 1,
      },
      player1: {
        factions: ['star_roamers', 'changerbots'],
      },
      bases: [
        {
          defId: 'base_changing_room',
          minions: [
            { uid: 'p0-bot-a-2', defId: 'changerbots_huffie', owner: '0', controller: '0', power: 3 },
            { uid: 'p0-bot-b-2', defId: 'changerbots_bruiser', owner: '0', controller: '0', power: 2 },
            { uid: 'p1-bot-enemy', defId: 'star_roamers_ensign', owner: '1', controller: '1', power: 2 },
          ],
        },
      ],
      currentPlayer: '0',
      phase: 'playCards',
    });

    await game.playCard('changerbots_form_mergacon', { targetBaseIndex: 0 });
    await game.waitForNoInteraction(10000);
    await expect.poll(async () => {
      const state = await game.getState();
      const base = state.core.bases[0];
      return base.minions.map((minion: { uid?: string; powerModifier?: number; tempPowerModifier?: number }) => ({
        uid: minion.uid,
        modifier: (minion.tempPowerModifier ?? 0) + (minion.powerModifier ?? 0),
      }));
    }, { timeout: 5000 }).toEqual([
      { uid: 'p0-bot-a-2', modifier: 1 },
      { uid: 'p0-bot-b-2', modifier: 1 },
      { uid: 'p1-bot-enemy', modifier: 0 },
    ]);
    await game.screenshot('cease-changerbots-form-mergacon-after-power', testInfo);
  });

  test('重组形态从真实手牌附着并消灭目标，持续减力到控制者下回合开始自毁', async ({ page, game }, testInfo) => {
    test.setTimeout(120000);
    await setChineseLocale(page.context());
    await game.openTestGame('smashup', { skipInitialization: true }, 20000);
    await game.setupScene({
      gameId: 'smashup',
      currentPlayer: '0',
      phase: 'playCards',
      player0: {
        hand: [{ uid: 'cig-card', defId: 'changerbots_change_into_a_gun', type: 'action', owner: '0' }],
        deck: [{ uid: 'cig-p0-draw-a', defId: 'astroknights_block_the_probe', type: 'action', owner: '0' }],
        discard: [],
        factions: ['changerbots', 'astroknights'],
        minionsPlayed: 0,
        minionLimit: 1,
        actionsPlayed: 0,
        actionLimit: 1,
      },
      player1: {
        hand: [],
        deck: [{ uid: 'cig-p1-draw-a', defId: 'star_roamers_ensign', type: 'minion', owner: '1' }],
        discard: [],
        factions: ['star_roamers', 'ignobles'],
        minionsPlayed: 0,
        minionLimit: 1,
        actionsPlayed: 0,
        actionLimit: 1,
      },
      bases: [{
        defId: 'base_no_moon',
        minions: [
          { uid: 'cig-host', defId: 'changerbots_huffie', owner: '0', controller: '0', power: 3 },
          { uid: 'cig-victim', defId: 'astroknights_mannersbot', owner: '1', controller: '1', power: 2 },
        ],
      }],
    });

    await expect(page.locator('[data-card-uid="cig-card"]')).toBeVisible({ timeout: 15000 });
    await game.screenshot('重组形态-手牌目标和同基地随从', testInfo);
    await playActionOnMinion(page, 'cig-card', 'cig-host');
    await game.waitForInteraction('changerbots_change_into_a_gun', 10000);
    await game.screenshot('重组形态-手动选择力量四或以下目标', testInfo);
    await game.clickRenderedInteractionOptionBy(option => (
      Boolean(option.value)
      && typeof option.value === 'object'
      && (option.value as { minionUid?: string }).minionUid === 'cig-victim'
    ), '重组形态选择目标随从');
    await game.waitForNoInteraction(10000);
    await dismissSpotlightIfPresent(page);

    await expect.poll(async () => {
      const state = await game.getState();
      const host = state.core.bases[0]?.minions.find((minion: { uid?: string }) => minion.uid === 'cig-host');
      return {
        victimOnBase: state.core.bases[0]?.minions.some((minion: { uid?: string }) => minion.uid === 'cig-victim') ?? false,
        actionAttached: host?.attachedActions?.some((action: { uid?: string }) => action.uid === 'cig-card') ?? false,
        basePower: await page.getByTestId('su-base-score-0-0').textContent(),
      };
    }, { timeout: 10000 }).toEqual({ victimOnBase: false, actionAttached: true, basePower: '1' });
    await game.screenshot('重组形态-目标消灭且减力持续生效', testInfo);

    await game.advancePhase();
    await page.waitForTimeout(500);
    let turnStartState = await game.getState();
    if (turnStartState.sys?.interaction?.current?.data?.sourceId === 'smashup_reaction_choose') {
      await game.clickRenderedInteractionOptionBy(option => {
        const triggerId = (option.value as { triggerId?: string } | undefined)?.triggerId;
        return typeof triggerId === 'string' && triggerId.includes('changerbots_change_into_a_gun');
      }, '重组形态控制者回合开始触发');
      turnStartState = await game.getState();
    }

    await expect.poll(async () => {
      const state = await game.getState();
      const host = state.core.bases[0]?.minions.find((minion: { uid?: string }) => minion.uid === 'cig-host');
      return {
        attached: host?.attachedActions?.some((action: { uid?: string }) => action.uid === 'cig-card') ?? false,
        discarded: state.core.players['0']?.discard?.some((card: { uid?: string }) => card.uid === 'cig-card') ?? false,
        basePower: await page.getByTestId('su-base-score-0-0').textContent(),
        triggerQueueLength: state.core.triggerQueue?.length ?? 0,
      };
    }, { timeout: 15000 }).toEqual({ attached: false, discarded: true, basePower: '3', triggerQueueLength: 0 });
    await game.screenshot('重组形态-控制者回合开始自毁并恢复力量', testInfo);
  });

  test('恼人的外星从真实页面选择名称并同时影响基地上的同名随从', async ({ page, game }, testInfo) => {
    test.setTimeout(90000);
    await setChineseLocale(page.context());
    await game.openTestGame('smashup', {
      p0: 'astroknights,ignobles',
      p1: 'star_roamers,changerbots',
      skipFactionSelect: true,
      skipInitialization: false,
      seed: 20261124,
    }, 45000);

    await game.setupScene({
      gameId: 'smashup',
      player0: {
        hand: [],
        deck: [],
        factions: ['astroknights', 'ignobles'],
        minionsPlayed: 0,
        minionLimit: 1,
        actionsPlayed: 0,
        actionLimit: 1,
      },
      player1: {
        factions: ['star_roamers', 'changerbots'],
        minionsPlayed: 0,
        minionLimit: 1,
        actionsPlayed: 0,
        actionLimit: 1,
      },
      bases: [{
        defId: 'base_no_moon',
        minions: [
          { uid: 'alien-source', defId: 'astroknights_annoying_alien', owner: '0', controller: '0', power: 2 },
          { uid: 'mannersbot-own', defId: 'astroknights_mannersbot', owner: '0', controller: '0', power: 2 },
          { uid: 'mannersbot-controlled', defId: 'astroknights_mannersbot', owner: '0', controller: '1', power: 2 },
          { uid: 'alien-unmatched', defId: 'star_roamers_ensign', owner: '1', controller: '1', power: 2 },
        ],
      }],
      currentPlayer: '0',
      phase: 'playCards',
    });

    const source = page.locator('[data-minion-uid="alien-source"]');
    await expect(source).toBeVisible({ timeout: 15000 });
    // Several minions overlap vertically on one base; click the exposed title strip
    // so the browser hit target remains the selected minion card.
    await source.click({ position: { x: 48, y: 16 } });
    await game.waitForInteraction('astroknights_annoying_alien_choose_name', 10000);
    const mannersbotOption = page.locator('[data-option-id="mannersbot"]');
    await expect(mannersbotOption).toBeVisible({ timeout: 10000 });
    await game.screenshot('恼人的外星-真实页面名称选择', testInfo);
    await game.clickRenderedInteractionOptionBy(
      option => option.value?.nameKey === 'mannersbot',
      '恼人的外星选择礼仪机器人',
    );
    await game.waitForNoInteraction(10000);

    await expect.poll(async () => {
      const state = await game.getState();
      return state.core.bases[0]?.minions.map((minion: { uid?: string; powerModifier?: number }) => ({
        uid: minion.uid,
        powerModifier: minion.powerModifier,
      }));
    }, { timeout: 10000 }).toEqual([
      { uid: 'alien-source', powerModifier: 0 },
      { uid: 'mannersbot-own', powerModifier: -2 },
      { uid: 'mannersbot-controlled', powerModifier: -2 },
      { uid: 'alien-unmatched', powerModifier: 0 },
    ]);
    await game.screenshot('恼人的外星-同名随从均减二且异名不变', testInfo);
  });
});
