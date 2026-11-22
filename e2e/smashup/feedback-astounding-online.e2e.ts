import { test, expect } from '../framework';
import { completeFactionSelection } from '../helpers/smashup';
import { getMatchState, injectMatchState } from '../helpers/state-injection';
import type { MatchState } from '../../src/engine/types';
import type { SmashUpCore } from '../../src/games/smashup/domain/types';
import { cleanupTwoPlayerMatch, setupTwoPlayerMatch, waitForHandArea } from './smashup-helpers';

test('联机使用令人惊叹从弃牌堆打出怪兽冲击后获得两次额外行动', async ({ browser }, testInfo) => {
    test.setTimeout(150_000);
    const match = await setupTwoPlayerMatch(browser, testInfo.project.use.baseURL as string, { skipImageGate: true });
    if (!match) throw new Error('双人房间未建立');
    const { hostPage, guestPage, matchId } = match;
    try {
        await completeFactionSelection(hostPage, guestPage, ['aliens', 'dinosaurs'], ['wizards', 'ninjas']);
        await Promise.all([waitForHandArea(hostPage), waitForHandArea(guestPage)]);
        const state = structuredClone(await getMatchState(matchId, hostPage)) as MatchState<SmashUpCore>;
        Object.assign(state.core, { currentPlayerIndex: 0, turnOrder: ['0', '1'], activePlayerId: '0', phase: 'playCards' });
        Object.assign(state.sys, { currentPlayerIndex: 0, turnOrder: ['0', '1'], phase: 'playCards', interaction: { current: null, queue: [], isBlocked: false } });
        Object.assign(state.core.players['0'], { actionsPlayed: 0, actionLimit: 1,
            hand: [{ uid: 'feedback-astounding', defId: 'all_stars_its_astounding', type: 'action', owner: '0' }],
            discard: [{ uid: 'feedback-conflict', defId: 'world_champs_kaiju_conflict', type: 'action', owner: '0' }] });
        await injectMatchState(matchId, state, hostPage);
        const card = hostPage.getByTestId('su-hand-area').locator('[data-card-uid="feedback-astounding"]').first();
        await expect(card).toBeVisible();
        await card.click(); await card.click();
        const option = hostPage.locator('[data-option-id="feedback-conflict"]');
        await expect(option).toBeVisible();
        await hostPage.screenshot({ path: testInfo.outputPath('choose-conflict.png'), animations: 'disabled' });
        await option.click();
        await expect.poll(async () => {
            const current = await getMatchState(matchId, hostPage) as MatchState<SmashUpCore>;
            const player = current.core.players['0'];
            return player.actionLimit - player.actionsPlayed;
        }).toBe(2);
        await expect(hostPage.getByTestId('su-end-turn-action-quota')).toContainText('2');
        await hostPage.screenshot({ path: testInfo.outputPath('two-actions.png'), animations: 'disabled' });
    } finally { await cleanupTwoPlayerMatch(match); }
});
