import { test, expect } from '../framework';
import { completeFactionSelection } from '../helpers/smashup';
import { getMatchState, injectMatchState } from '../helpers/state-injection';
import type { MatchState } from '../../src/engine/types';
import type { SmashUpCore } from '../../src/games/smashup/domain/types';
import { cleanupTwoPlayerMatch, setupTwoPlayerMatch, waitForHandArea } from './smashup-helpers';

test('联机第一张行动后可从手牌打出嗯并选择是否返回手牌', async ({ browser }, testInfo) => {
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
        Object.assign(state.core.players['0'], { actionsPlayed: 0, actionCardsPlayedThisTurn: 0, actionLimit: 1,
            hand: [{ uid: 'feedback-first', defId: 'world_champs_kaiju_conflict', type: 'action', owner: '0' }, { uid: 'feedback-eh', defId: 'world_champs_eh', type: 'action', owner: '0' }] });
        state.core.bases[0].minions = [{ uid: 'feedback-own', defId: 'alien_invader', controller: '0', owner: '0', basePower: 3, powerCounters: 0, powerModifier: 0, tempPowerModifier: 0, talentUsed: false, attachedActions: [] }];
        await injectMatchState(matchId, state, hostPage);
        const card = hostPage.getByTestId('su-hand-area').locator('[data-card-uid="feedback-first"]').first();
        await expect(card).toBeVisible();
        await card.click(); await card.click();
        await expect.poll(async () => (await getMatchState(matchId, hostPage) as MatchState<SmashUpCore>).sys.interaction?.current?.data?.sourceId).toBe('smashup_reaction_choose');
        const reaction = hostPage.getByTestId('su-hand-area').locator('[data-card-uid="feedback-eh"]').first();
        await expect(reaction).toBeVisible();
        await reaction.click();
        const target = hostPage.locator('[data-minion-uid="feedback-own"]').first();
        await expect(target).toBeVisible();
        await target.click();
        const returnOption = hostPage.locator('[data-option-id="return"]');
        await expect(returnOption).toBeVisible();
        await returnOption.click();
        await expect.poll(async () => {
            const current = await getMatchState(matchId, hostPage) as MatchState<SmashUpCore>;
            return { power: current.core.bases[0].minions.find(m => m.uid === 'feedback-own')?.tempPowerModifier, returned: current.core.players['0'].hand.some(c => c.uid === 'feedback-eh') };
        }).toEqual({ power: 1, returned: true });
        await hostPage.screenshot({ path: testInfo.outputPath('eh-returned.png'), animations: 'disabled' });
    } finally { await cleanupTwoPlayerMatch(match); }
});
