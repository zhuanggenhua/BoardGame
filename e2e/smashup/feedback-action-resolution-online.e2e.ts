import { test, expect } from '../framework';
import { selectFaction, waitForFactionDraft } from '../helpers/smashup';
import { getMatchState, injectMatchState } from '../helpers/state-injection';
import type { MatchState } from '../../src/engine/types';
import type { SmashUpCore } from '../../src/games/smashup/domain/types';
import { cleanupTwoPlayerMatch, setupTwoPlayerMatch, waitForHandArea } from './smashup-helpers';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { getEvidenceScreenshotPath, withJpegEvidenceScreenshotOptions } from '../framework/evidenceScreenshots';
import { captureEvidenceSourceIdentity, releaseSourceSession, startSourceSession } from '../framework/sourceIdentity';

for (const scenario of [
    { name: '达达尼昂', base: 'base_the_factory', minion: 'musketeers_dartagnan', action: 'musketeers_biding_time', power: 4, powerDelta: 2 },
    { name: '摇摆仙境', base: 'base_boogie_wonderland', minion: 'disco_dancers_ul_disco_lou', action: 'musketeers_en_garde', power: 4, powerDelta: 1 },
]) {
    test(`联机${scenario.name}在空牌库时不会抽回结算中的行动`, async ({ browser }, testInfo) => {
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
            await hostPage.getByTestId('faction-search-input').fill('musketeers');
            await selectFaction(hostPage, 'musketeers');
            await selectFaction(guestPage, 'wizards');
            await selectFaction(guestPage, 'ninjas');
            await hostPage.getByTestId('faction-search-input').fill('disco_dancers');
            await selectFaction(hostPage, 'disco_dancers');
            await Promise.all([waitForHandArea(hostPage), waitForHandArea(guestPage)]);
            await captureEvidenceSourceIdentity(hostPage, 'smashup');
            const state = structuredClone(await getMatchState(matchId, hostPage)) as MatchState<SmashUpCore>;
            Object.assign(state.core, { currentPlayerIndex: 0, turnOrder: ['0', '1'], activePlayerId: '0', phase: 'playCards' });
            Object.assign(state.sys, { currentPlayerIndex: 0, turnOrder: ['0', '1'], phase: 'playCards' });
            Object.assign(state.core.players['0'], {
                hand: [{ uid: 'feedback-action', defId: scenario.action, type: 'action', owner: '0' }],
                deck: [], discard: [], actionsPlayed: 0, actionLimit: 1,
            });
            state.core.bases = [{ defId: scenario.base, ongoingActions: [], minions: [{
                uid: 'feedback-target', defId: scenario.minion, controller: '0', owner: '0', basePower: scenario.power,
                powerCounters: 0, powerModifier: 0, tempPowerModifier: 0, talentUsed: false, attachedActions: [],
            }] }];
            state.sys.interaction = { current: null, queue: [], isBlocked: false };
            await injectMatchState(matchId, state, hostPage);
            const card = hostPage.getByTestId('su-hand-area').locator('[data-card-uid="feedback-action"]').first();
            await expect(card).toBeVisible();
            await card.hover();
            const beforePath = getEvidenceScreenshotPath(testInfo, `${scenario.name}-预置场景出牌前`);
            await mkdir(dirname(beforePath), { recursive: true });
            await hostPage.screenshot(withJpegEvidenceScreenshotOptions({ path: beforePath }));
            await card.click();
            const target = hostPage.locator('[data-minion-uid="feedback-target"]').first();
            await expect(target).toHaveAttribute('data-highlighted', 'true');
            const duringPath = getEvidenceScreenshotPath(testInfo, `${scenario.name}-预置场景选择目标`);
            await hostPage.screenshot(withJpegEvidenceScreenshotOptions({ path: duringPath }));
            await target.click();
            await expect.poll(async () => {
                const current = await getMatchState(matchId, hostPage) as MatchState<SmashUpCore>;
                const player = current.core.players['0'];
                return {
                    hand: player.hand.map(entry => entry.uid),
                    deck: player.deck.map(entry => entry.uid),
                    discard: player.discard.map(entry => entry.uid),
                    resolving: current.core.resolvingActions?.map(entry => entry.card.uid) ?? [],
                    targetPower: current.core.bases[0].minions.find(minion => minion.uid === 'feedback-target')?.tempPowerModifier,
                };
            }, { timeout: 15000 }).toEqual({ hand: [], deck: [], discard: ['feedback-action'], resolving: [], targetPower: scenario.powerDelta });
            const spotlight = hostPage.getByTestId('card-spotlight-queue');
            if (await spotlight.isVisible({ timeout: 300 }).catch(() => false)) {
                await spotlight.getByRole('button', { name: /^(关闭特写|Close spotlight)$/i }).click();
            }
            const afterPath = getEvidenceScreenshotPath(testInfo, `${scenario.name}-预置场景结算后`);
            await hostPage.screenshot(withJpegEvidenceScreenshotOptions({ path: afterPath }));
            const sourceAfter = await captureEvidenceSourceIdentity(hostPage, 'smashup');
            await writeFile(join(dirname(afterPath), '源码身份.json'), JSON.stringify(sourceAfter, null, 2), 'utf8');
            await testInfo.attach('source-identity', { body: JSON.stringify(sourceAfter, null, 2), contentType: 'application/json' });
        } finally {
            await Promise.all([releaseSourceSession(hostPage.context()), releaseSourceSession(guestPage.context())]);
            await cleanupTwoPlayerMatch(match);
        }
    });
}
