import { test, expect } from '../framework';
import { completeFactionSelection } from '../helpers/smashup';
import { getMatchState, injectMatchState } from '../helpers/state-injection';
import { cleanupTwoPlayerMatch, setupTwoPlayerMatch, waitForHandArea } from './smashup-helpers';

test('联机打出女友时可选择将她置入停滞', async ({ browser }, testInfo) => {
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
        Object.assign(state.core.players['0'], { minionsPlayed: 0, minionLimit: 1,
            hand: [{ uid: 'girlfriend', defId: 'backtimers_sidelined_girlfriend', type: 'minion', owner: '0' }] });
        state.sys.interaction = { current: null, queue: [], isBlocked: false };
        await injectMatchState(matchId, state, hostPage);
        await hostPage.getByTestId('su-hand-area').locator('[data-card-uid="girlfriend"]').first().click();
        await hostPage.locator('[data-base-index="0"]').first().click();
        const store = hostPage.getByRole('button', { name: '置入停滞', exact: true });
        await expect(store).toBeVisible();
        await hostPage.screenshot({ path: 'temp/feedback-closeout/20261121-round/girlfriend-prompt.png', animations: 'disabled' });
        await store.click();
        await expect.poll(async () => {
            const current = await getMatchState(matchId, hostPage) as any;
            return current.core.players['0'].storedCards?.find((card: any) => card.uid === 'girlfriend')?.counters;
        }).toBe(1);
    } finally {
        await cleanupTwoPlayerMatch(match);
    }
});
