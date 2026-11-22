import { test, expect } from '../framework';
import { completeFactionSelection } from '../helpers/smashup';
import { getMatchState, injectMatchState } from '../helpers/state-injection';
import { cleanupTwoPlayerMatch, setupTwoPlayerMatch, waitForHandArea } from './smashup-helpers';

test('联机出牌阶段可从零指示物停滞区打出随从和行动', async ({ browser }, testInfo) => {
    test.setTimeout(150_000);
    const match = await setupTwoPlayerMatch(browser, testInfo.project.use.baseURL as string, { skipImageGate: true });
    if (!match) throw new Error('双人房间未建立');
    const { hostPage, guestPage, matchId } = match;
    try {
        await completeFactionSelection(hostPage, guestPage, ['aliens', 'dinosaurs'], ['wizards', 'ninjas']);
        await Promise.all([waitForHandArea(hostPage), waitForHandArea(guestPage)]);
        const state = structuredClone(await getMatchState(matchId, hostPage)) as any;
        Object.assign(state.core, { currentPlayerIndex: 0, turnOrder: ['0', '1'], activePlayerId: '0', phase: 'playCards' });
        Object.assign(state.sys, { currentPlayerIndex: 0, turnOrder: ['0', '1'], phase: 'playCards' });
        Object.assign(state.core.players['0'], { minionsPlayed: 1, minionLimit: 1, actionsPlayed: 1, actionLimit: 1,
            storedCards: [
                { uid: 'ready-minion', defId: 'backtimers_sidelined_girlfriend', type: 'minion', owner: '0', storedByPlayerId: '0', counters: 0, reason: 'backtimers_stasis' },
                { uid: 'ready-action', defId: 'wizard_mystic_studies', type: 'action', owner: '0', storedByPlayerId: '0', counters: 0, reason: 'backtimers_stasis' },
                { uid: 'ready-targeted', defId: 'paladins_holy_light_blessing', type: 'action', owner: '0', storedByPlayerId: '0', counters: 0, reason: 'backtimers_stasis' },
            ] });
        state.sys.interaction = { current: null, queue: [], isBlocked: false };
        await injectMatchState(matchId, state, hostPage);
        await hostPage.getByTestId('su-backtimers-stasis-entry').click();
        await hostPage.waitForTimeout(2000);
        await hostPage.screenshot({ path: testInfo.outputPath('stasis-ready.png'), animations: 'disabled' });
        await hostPage.getByTestId('su-backtimers-stasis-card-ready-minion').click();
        await hostPage.locator('[data-base-index="0"]').first().click();
        await expect.poll(async () => {
            const current = await getMatchState(matchId, hostPage) as any;
            return current.core.bases[0].minions.some((minion: any) => minion.uid === 'ready-minion');
        }).toBe(true);
        await hostPage.getByTestId('su-backtimers-stasis-entry').click();
        await hostPage.getByTestId('su-backtimers-stasis-card-ready-action').click();
        await expect.poll(async () => {
            const current = await getMatchState(matchId, hostPage) as any;
            return current.core.players['0'].storedCards?.some((card: any) => card.uid === 'ready-action') ?? false;
        }).toBe(false);
        await hostPage.getByTestId('su-backtimers-stasis-entry').click();
        await hostPage.getByTestId('su-backtimers-stasis-card-ready-targeted').click();
        await hostPage.locator('[data-minion-uid="ready-minion"]').click();
        await expect.poll(async () => {
            const current = await getMatchState(matchId, hostPage) as any;
            return current.core.bases[0].minions.find((minion: any) => minion.uid === 'ready-minion')?.attachedActions.some((card: any) => card.uid === 'ready-targeted');
        }).toBe(true);
    } finally {
        await cleanupTwoPlayerMatch(match);
    }
});
