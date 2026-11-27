import { test, expect } from '../framework';
import { selectFaction, waitForFactionDraft } from '../helpers/smashup';
import { getMatchState, injectMatchState } from '../helpers/state-injection';
import { cleanupTwoPlayerMatch, setupTwoPlayerMatch, waitForHandArea } from './smashup-helpers';
import { getEvidenceScreenshotPath, withJpegEvidenceScreenshotOptions } from '../framework/evidenceScreenshots';
import { captureEvidenceSourceIdentity, releaseSourceSession, startSourceSession } from '../framework/sourceIdentity';
import { mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';

test('哥布林的好运从手牌本体选择，支持跳过和打出', async ({ browser }, testInfo) => {
    test.setTimeout(150_000);
    const baseURL = testInfo.project.use.baseURL as string;
    const trackedBrowser = { newContext: async (options?: Parameters<typeof browser.newContext>[0]) => {
        const context = await browser.newContext(options);
        await startSourceSession(context, baseURL);
        return context;
    } };
    const match = await setupTwoPlayerMatch(trackedBrowser, baseURL, { skipImageGate: true, factionSelectionTimeout: 60_000 });
    if (!match) throw new Error('双人房间未建立');
    const { hostPage, guestPage, matchId } = match;
    try {
        await Promise.all([waitForFactionDraft(hostPage), waitForFactionDraft(guestPage)]);
        await hostPage.getByTestId('faction-search-input').fill('goblins');
        await selectFaction(hostPage, 'goblins');
        await selectFaction(guestPage, 'wizards');
        await selectFaction(guestPage, 'ninjas');
        await hostPage.getByTestId('faction-search-input').fill('musketeers');
        await selectFaction(hostPage, 'musketeers');
        await Promise.all([waitForHandArea(hostPage), waitForHandArea(guestPage)]);
        await captureEvidenceSourceIdentity(hostPage, 'smashup');
        const state = structuredClone(await getMatchState(matchId, hostPage)) as any;
        Object.assign(state.core, { currentPlayerIndex: 0, turnOrder: ['0', '1'], activePlayerId: '0', phase: 'playCards' });
        Object.assign(state.sys, { currentPlayerIndex: 0, turnOrder: ['0', '1'], phase: 'playCards' });
        Object.assign(state.core.players['0'], { hand: [
            { uid: 'ambush', defId: 'goblins_bushwhacking', type: 'action', owner: '0' },
            { uid: 'luck', defId: 'goblins_make_your_own_luck', type: 'action', owner: '0' },
            { uid: 'unrelated', defId: 'wizard_neophyte', type: 'minion', owner: '0' },
        ], deck: [], discard: [], actionsPlayed: 0, actionLimit: 1 });
        Object.assign(state.core.players['1'], { hand: [], deck: [], discard: [] });
        state.core.bases = [
            { defId: 'base_the_factory', ongoingActions: [], minions: [{ uid: 'victim', defId: 'ninja_acolyte', controller: '1', owner: '1', basePower: 2, powerCounters: 0, powerModifier: 0, tempPowerModifier: 0, talentUsed: false, attachedActions: [] }] },
            { defId: 'base_tortuga', ongoingActions: [], minions: [] },
        ];
        state.sys.interaction = { current: null, queue: [], isBlocked: false };
        for (const decision of ['skip', 'play'] as const) {
            await injectMatchState(matchId, structuredClone(state), hostPage);
            await hostPage.getByTestId('su-hand-area').locator('[data-card-uid="ambush"]').first().click();
            await hostPage.locator('[data-minion-uid="victim"]').first().click();
            await expect.poll(async () => {
                const current = (await getMatchState(matchId, hostPage)) as any;
                return current.sys.interaction.current?.sourceId ?? current.sys.interaction.current?.data?.sourceId;
            }, { timeout: 15_000 }).toBe('goblins_make_your_own_luck');
            const hand = hostPage.getByTestId('su-hand-area');
            const luck = hand.locator('[data-card-uid="luck"]').first();
            await expect(luck).toHaveAttribute('data-highlighted', 'true');
            const unrelated = hand.locator('[data-card-uid="unrelated"]').first();
            await expect(unrelated).toBeVisible();
            await expect(unrelated).toHaveAttribute('data-highlighted', 'false');
            await expect(unrelated).toHaveAttribute('data-disabled', 'true');
            await expect(hostPage.getByRole('button', { name: /跳过/ }).first()).toBeVisible();
            if (decision === 'skip') {
                const screenshot = getEvidenceScreenshotPath(testInfo, '哥布林-手牌高亮与跳过');
                await mkdir(dirname(screenshot), { recursive: true });
                await hostPage.screenshot(withJpegEvidenceScreenshotOptions({ path: screenshot }));
                await hostPage.getByRole('button', { name: /跳过/ }).first().click();
            } else {
                await luck.click();
            }
            await expect.poll(async () => {
                const current = (await getMatchState(matchId, hostPage)) as any;
                const source = current.sys.interaction.current?.sourceId ?? current.sys.interaction.current?.data?.sourceId;
                return { stillChoosing: source === 'goblins_make_your_own_luck',
                    inHand: current.core.players['0'].hand.some((card: { uid: string }) => card.uid === 'luck') };
            }).toEqual({ stillChoosing: false, inHand: decision === 'skip' });
        }
        await captureEvidenceSourceIdentity(hostPage, 'smashup');
    } finally {
        await Promise.all([releaseSourceSession(hostPage.context()), releaseSourceSession(guestPage.context())]);
        await cleanupTwoPlayerMatch(match);
    }
});
