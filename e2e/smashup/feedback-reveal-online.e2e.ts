import { test, expect } from '../framework';
import { completeFactionSelection } from '../helpers/smashup';
import { getMatchState, injectMatchState } from '../helpers/state-injection';
import type { MatchState } from '../../src/engine/types';
import type { SmashUpCore } from '../../src/games/smashup/domain/types';
import { cleanupTwoPlayerMatch, setupTwoPlayerMatch, waitForHandArea } from './smashup-helpers';

test('联机打出调度时，出牌者能在选择前看到牌库顶的五张牌', async ({ browser }, testInfo) => {
    test.setTimeout(150_000);
    const match = await setupTwoPlayerMatch(browser, testInfo.project.use.baseURL as string, { skipImageGate: true });
    if (!match) throw new Error('双人房间未建立');
    const { hostPage, guestPage, matchId } = match;
    try {
        await completeFactionSelection(hostPage, guestPage, ['aliens', 'dinosaurs'], ['wizards', 'ninjas']);
        await Promise.all([waitForHandArea(hostPage), waitForHandArea(guestPage)]);
        const state = structuredClone(await getMatchState(matchId, hostPage)) as MatchState<SmashUpCore>;
        Object.assign(state.core, { currentPlayerIndex: 0, turnOrder: ['0', '1'], activePlayerId: '0', phase: 'playCards' });
        Object.assign(state.sys, { currentPlayerIndex: 0, turnOrder: ['0', '1'], phase: 'playCards' });
        state.core.players['0'].actionsPlayed = 0;
        state.core.players['0'].hand = [{ uid: 'mulligan', defId: 'geeks_mulligan', type: 'action', owner: '0' }];
        state.core.players['0'].deck = [
            { uid: 'top-1', defId: 'geeks_fan', type: 'minion', owner: '0' },
            { uid: 'top-2', defId: 'wizard_neophyte', type: 'minion', owner: '0' },
            { uid: 'top-3', defId: 'dragons_hatchling', type: 'minion', owner: '0' },
            { uid: 'top-4', defId: 'geeks_game_guru', type: 'minion', owner: '0' },
            { uid: 'top-5', defId: 'wizard_mystic_studies', type: 'action', owner: '0' },
        ];
        await injectMatchState(matchId, state, hostPage);

        const card = hostPage.getByTestId('su-hand-area').locator('[data-card-uid="mulligan"]').first();
        await expect(card).toBeVisible();
        await card.click();
        await card.click();
        await expect.poll(async () => {
            const current = await getMatchState(matchId, hostPage) as MatchState<SmashUpCore>;
            return current.sys.eventStream?.entries.some(entry => entry.event.type === 'su:reveal_deck_top') ?? false;
        }).toBe(true);
        const reveal = hostPage.getByTestId('reveal-overlay');
        await expect(reveal).toBeVisible();
        await expect(reveal.getByTestId('reveal-card')).toHaveCount(5);
        await expect(reveal.getByTestId('reveal-card').first()).toBeVisible();
        await hostPage.screenshot({ path: testInfo.outputPath('deck-reveal.png') });
        await expect(guestPage.getByTestId('reveal-overlay')).toHaveCount(0);
    } finally {
        await cleanupTwoPlayerMatch(match);
    }
});

test('联机打出深不可测的目的后能看清对手手牌', async ({ browser }, testInfo) => {
    test.setTimeout(150_000);
    const match = await setupTwoPlayerMatch(browser, testInfo.project.use.baseURL as string, { skipImageGate: true });
    if (!match) throw new Error('双人房间未建立');
    const { hostPage, guestPage, matchId } = match;
    try {
        await completeFactionSelection(hostPage, guestPage, ['aliens', 'dinosaurs'], ['wizards', 'ninjas']);
        await Promise.all([waitForHandArea(hostPage), waitForHandArea(guestPage)]);
        const state = structuredClone(await getMatchState(matchId, hostPage)) as MatchState<SmashUpCore>;
        Object.assign(state.core, { currentPlayerIndex: 0, turnOrder: ['0', '1'], activePlayerId: '0', phase: 'playCards' });
        Object.assign(state.sys, { currentPlayerIndex: 0, turnOrder: ['0', '1'], phase: 'playCards' });
        state.core.players['0'].actionsPlayed = 0;
        state.core.players['0'].hand = [{ uid: 'goals', defId: 'elder_thing_unfathomable_goals', type: 'action', owner: '0' }];
        state.core.players['1'].hand = [
            { uid: 'opponent-one', defId: 'wizard_neophyte', type: 'minion', owner: '1' },
            { uid: 'opponent-two', defId: 'wizard_mystic_studies', type: 'action', owner: '1' },
        ];
        await injectMatchState(matchId, state, hostPage);
        const card = hostPage.getByTestId('su-hand-area').locator('[data-card-uid="goals"]').first();
        await expect(card).toBeVisible();
        await card.click();
        await card.click();
        const reveal = hostPage.getByTestId('reveal-overlay');
        await expect(reveal).toBeVisible();
        await expect(reveal.getByTestId('reveal-card')).toHaveCount(2);
        await expect(reveal.getByTestId('reveal-card').first()).toBeVisible();
        await hostPage.screenshot({ path: testInfo.outputPath('hand-reveal.png'), animations: 'disabled' });
        await reveal.getByRole('button', { name: '关闭', exact: true }).click();
        const openPanel = async (page: typeof hostPage, id: string) => {
            const panel = page.getByTestId(`fab-panel-${id}`);
            if (await panel.isVisible()) return panel;
            const button = page.locator(`button[data-fab-id="${id}"]`);
            if (!await button.isVisible()) await page.getByTestId('fab-menu').locator('button').first().click();
            await button.click();
            await expect(panel).toBeVisible();
            return panel;
        };
        const undo = await openPanel(hostPage, 'undo-request');
        await undo.getByRole('button', { name: '申请撤回', exact: true }).click();
        const review = await openPanel(guestPage, 'undo-review');
        await review.getByRole('button', { name: '同意', exact: true }).click();
        await expect.poll(async () => (await getMatchState(matchId, hostPage) as MatchState<SmashUpCore>).sys.undo?.rollbackRevision ?? 0).toBeGreaterThan(0);
        await expect.poll(() => hostPage.evaluate(() => (window as any).__BG_TEST_HARNESS__?.state?.get()?.sys?.undo?.rollbackRevision ?? 0)).toBeGreaterThan(0);
        const replayedCard = hostPage.getByTestId('su-hand-area').locator('[data-card-uid="goals"]').first();
        await expect(replayedCard).toBeVisible();
        await replayedCard.click();
        await replayedCard.click();
        await expect.poll(async () => (await getMatchState(matchId, hostPage) as MatchState<SmashUpCore>).core.players['0'].hand.some(card => card.uid === 'goals')).toBe(false);
        await expect(reveal).toBeVisible();
        await expect(reveal.getByTestId('reveal-card')).toHaveCount(2);
    } finally {
        await cleanupTwoPlayerMatch(match);
    }
});

test('德拉卡尔号选择对手后，揭示的牌保持可见', async ({ browser }, testInfo) => {
    test.setTimeout(150_000);
    const match = await setupTwoPlayerMatch(browser, testInfo.project.use.baseURL as string, { skipImageGate: true });
    if (!match) throw new Error('双人房间未建立');
    const { hostPage, guestPage, matchId } = match;
    try {
        await completeFactionSelection(hostPage, guestPage, ['aliens', 'dinosaurs'], ['wizards', 'ninjas']);
        await Promise.all([waitForHandArea(hostPage), waitForHandArea(guestPage)]);
        const state = structuredClone(await getMatchState(matchId, hostPage)) as MatchState<SmashUpCore>;
        Object.assign(state.core, { currentPlayerIndex: 0, turnOrder: ['0', '1'], activePlayerId: '0', phase: 'playCards' });
        Object.assign(state.sys, { currentPlayerIndex: 0, turnOrder: ['0', '1'], phase: 'playCards' });
        Object.assign(state.core.players['0'], { minionsPlayed: 0, minionLimit: 1,
            hand: [{ uid: 'visitor', defId: 'alien_scout', type: 'minion', owner: '0' }], minionsPlayedPerBase: {} });
        state.core.players['1'].deck = [{ uid: 'revealed-top', defId: 'wizard_mystic_studies', type: 'action', owner: '1' }];
        state.core.bases[0].defId = 'base_drakkar';
        state.core.bases[0].minions = [];
        state.core.bases[0].ongoingActions = [];
        await injectMatchState(matchId, state, hostPage);
        await hostPage.getByTestId('su-hand-area').locator('[data-card-uid="visitor"]').first().click();
        await hostPage.locator('[data-base-index="0"]').first().click();
        await hostPage.getByRole('button', { name: '玩家 1', exact: true }).click();
        const reveal = hostPage.getByTestId('reveal-overlay');
        await expect(reveal).toBeVisible();
        await expect(reveal.getByTestId('reveal-card')).toHaveCount(1);
        await hostPage.screenshot({ path: testInfo.outputPath('drakkar-reveal.png'), animations: 'disabled' });
    } finally {
        await cleanupTwoPlayerMatch(match);
    }
});

test('本地人撤回后再次打出仍展示牌库顶并取得本地人', async ({ browser }, testInfo) => {
    test.setTimeout(150_000);
    const match = await setupTwoPlayerMatch(browser, testInfo.project.use.baseURL as string, { skipImageGate: true });
    if (!match) throw new Error('双人房间未建立');
    const { hostPage, guestPage, matchId } = match;
    try {
        await completeFactionSelection(hostPage, guestPage, ['aliens', 'dinosaurs'], ['wizards', 'ninjas']);
        await Promise.all([waitForHandArea(hostPage), waitForHandArea(guestPage)]);
        const state = structuredClone(await getMatchState(matchId, hostPage)) as MatchState<SmashUpCore>;
        Object.assign(state.core, { currentPlayerIndex: 0, turnOrder: ['0', '1'], activePlayerId: '0', phase: 'playCards' });
        Object.assign(state.sys, { currentPlayerIndex: 0, turnOrder: ['0', '1'], phase: 'playCards' });
        state.core.players['0'].minionsPlayed = 0;
        state.core.players['0'].hand = [{ uid: 'local-play', defId: 'innsmouth_the_locals', type: 'minion', owner: '0' }];
        state.core.players['0'].deck = [
            { uid: 'local-picked', defId: 'innsmouth_the_locals', type: 'minion', owner: '0' },
            { uid: 'other-one', defId: 'wizard_neophyte', type: 'minion', owner: '0' },
            { uid: 'other-two', defId: 'wizard_mystic_studies', type: 'action', owner: '0' },
        ];
        state.sys.interaction = { current: null, queue: [], isBlocked: false };
        await injectMatchState(matchId, state, hostPage);
        const playLocal = async () => {
            await hostPage.getByTestId('su-hand-area').locator('[data-card-uid="local-play"]').first().click();
            await hostPage.locator('[data-base-index="0"]').first().click();
            await expect(hostPage.getByTestId('reveal-overlay')).toBeVisible();
            await expect(hostPage.getByTestId('reveal-overlay').getByTestId('reveal-card')).toHaveCount(3);
            await expect.poll(async () => (await getMatchState(matchId, hostPage) as MatchState<SmashUpCore>).core.players['0'].hand.some(card => card.uid === 'local-picked')).toBe(true);
        };
        await playLocal();
        await hostPage.getByTestId('reveal-overlay').getByRole('button', { name: '关闭', exact: true }).click();
        const openPanel = async (page: typeof hostPage, id: string) => {
            const panel = page.getByTestId(`fab-panel-${id}`);
            if (await panel.isVisible()) return panel;
            const button = page.locator(`button[data-fab-id="${id}"]`);
            if (!await button.isVisible()) await page.getByTestId('fab-menu').locator('button').first().click();
            await button.click();
            await expect(panel).toBeVisible();
            return panel;
        };
        await (await openPanel(hostPage, 'undo-request')).getByRole('button', { name: '申请撤回', exact: true }).click();
        await (await openPanel(guestPage, 'undo-review')).getByRole('button', { name: '同意', exact: true }).click();
        await expect.poll(() => hostPage.evaluate(() => (window as any).__BG_TEST_HARNESS__?.state?.get()?.sys?.undo?.rollbackRevision ?? 0)).toBeGreaterThan(0);
        await playLocal();
    } finally {
        await cleanupTwoPlayerMatch(match);
    }
});
