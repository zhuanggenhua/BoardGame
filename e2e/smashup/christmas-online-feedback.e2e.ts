import { test, expect } from '../framework';
import { completeFactionSelection } from '../helpers/smashup';
import { getMatchState, injectMatchState } from '../helpers/state-injection';
import type { MatchState } from '../../src/engine/types';
import type { SmashUpCore } from '../../src/games/smashup/domain/types';
import { cleanupTwoPlayerMatch, setupTwoPlayerMatch, waitForHandArea } from './smashup-helpers';

test('圣诞节将属于我们只给出牌者看牌，借打后在回合结束时归还', async ({ browser }, testInfo) => {
    test.setTimeout(150_000);
    const match = await setupTwoPlayerMatch(browser, testInfo.project.use.baseURL as string, { skipImageGate: true });
    expect(match).not.toBeNull();
    if (!match) throw new Error('双人房间未建立');
    const { hostPage, guestPage, matchId } = match;
    try {
        await completeFactionSelection(hostPage, guestPage, ['aliens', 'dinosaurs'], ['wizards', 'ninjas']);
        await Promise.all([waitForHandArea(hostPage), waitForHandArea(guestPage)]);
        const state = structuredClone(await getMatchState(matchId, hostPage)) as MatchState<SmashUpCore>;
        Object.assign(state.core, { currentPlayerIndex: 0, turnOrder: ['0', '1'], activePlayerId: '0', phase: 'playCards' });
        Object.assign(state.sys, { currentPlayerIndex: 0, turnOrder: ['0', '1'], phase: 'playCards' });
        state.core.players['0'].actionsPlayed = 0;
        state.core.players['0'].hand = [{ uid: 'christmas', defId: 'nightmare_before_christmas_christmas_will_be_ours', type: 'action', owner: '0' }];
        state.core.players['1'].hand = [
            { uid: 'borrowed', defId: 'wizard_mystic_studies', type: 'action', owner: '1' },
            { uid: 'guest-minion', defId: 'wizard_neophyte', type: 'minion', owner: '1' },
        ];
        await injectMatchState(matchId, state, hostPage);

        const christmas = hostPage.getByTestId('su-hand-area').locator('[data-card-uid="christmas"]').first();
        await expect(christmas).toBeVisible();
        await christmas.click();
        await christmas.click();
        const reveal = hostPage.getByTestId('reveal-overlay');
        await expect(reveal).toHaveCount(0);
        await hostPage.locator('[data-option-id="player-0"]:visible').click();
        await expect(reveal).toBeVisible();
        await expect(reveal.getByTestId('reveal-card')).toHaveCount(2);
        await expect(guestPage.getByTestId('reveal-overlay')).toHaveCount(0);
        await hostPage.getByTestId('reveal-dismiss-btn').click();
        const borrowed = hostPage.getByTestId('prompt-card-grid').locator('[data-card-def-id="wizard_mystic_studies"]');
        await expect(borrowed).toBeVisible();
        await borrowed.click();
        const guestCard = guestPage.getByTestId('su-hand-area').locator('[data-card-uid="borrowed"]').first();
        await expect(guestCard).toHaveCount(0);
        await expect.poll(async () => {
            const actual = await getMatchState(matchId, hostPage) as MatchState<SmashUpCore>;
            return actual.core.players['1'].discard.some(card => card.uid === 'borrowed');
        }).toBe(true);
        await hostPage.getByTestId('su-end-turn-action-button').click();
        await expect(guestCard).toBeVisible();
    } finally {
        await cleanupTwoPlayerMatch(match);
    }
});

for (const base of ['base_halloween_town', 'base_spiral_hill']) {
    test(`${base} 计分后双方分别选择自己的修正牌`, async ({ browser }, testInfo) => {
        test.setTimeout(150_000);
        const match = await setupTwoPlayerMatch(browser, testInfo.project.use.baseURL as string, { skipImageGate: true });
        if (!match) throw new Error('双人房间未建立');
        const { hostPage, guestPage, matchId } = match;
        try {
            await completeFactionSelection(hostPage, guestPage, ['aliens', 'dinosaurs'], ['wizards', 'ninjas']);
            await Promise.all([waitForHandArea(hostPage), waitForHandArea(guestPage)]);
            const read = async () => await getMatchState(matchId, hostPage) as MatchState<SmashUpCore>;
            const state = structuredClone(await read());
            const town = base === 'base_halloween_town';
            const seats = ['0', '1'];
            Object.assign(state.core, { currentPlayerIndex: 0, turnOrder: seats, activePlayerId: '0', phase: 'playCards' });
            Object.assign(state.sys, { currentPlayerIndex: 0, turnOrder: seats, phase: 'playCards' });
            state.core.baseDeck = ['base_the_jungle', 'base_central_brain'];
            state.core.bases = [{
                defId: base, ongoingActions: [],
                minions: seats.map(pid => ({
                    uid: 'host-' + pid, defId: 'dino_king_rex', owner: pid, controller: pid,
                    basePower: 7, powerCounters: 9, powerModifier: 0, tempPowerModifier: 0, talentUsed: false,
                    attachedActions: town ? [{ uid: 'mod-' + pid, defId: 'nightmare_before_christmas_monster_garland', ownerId: pid }] : [],
                })),
            }];
            for (const pid of seats) {
                const player = state.core.players[pid];
                player.hand = [];
                player.discard = town ? [] : [{ uid: 'mod-' + pid, defId: 'nightmare_before_christmas_monster_garland', owner: pid, type: 'action' }];
                player.deck = Array.from({ length: 6 }, (_, index) => ({
                    uid: `deck-${pid}-${index}`, defId: 'dino_king_rex', type: 'minion' as const, owner: pid,
                }));
            }
            await injectMatchState(matchId, state, hostPage);
            await expect(hostPage.locator('[data-minion-uid="host-0"]').first()).toBeVisible();
            await hostPage.getByTestId('su-end-turn-action-button').click();
            const pages = [hostPage, guestPage];
            const modifier = (pid: string) => pages[Number(pid)].getByTestId('prompt-card-grid').locator('[data-card-def-id="nightmare_before_christmas_monster_garland"]').first();
            for (const pid of seats) {
                const page = pages[Number(pid)];
                await expect(modifier(pid)).toBeVisible({ timeout: 15000 });
                await expect(modifier(pid === '0' ? '1' : '0')).toHaveCount(0);
                await modifier(pid).click();
                if (town) await page.getByRole('button', { name: '确认 (1)', exact: true }).click({ timeout: 10000 });
            }
            await expect.poll(async () => {
                const current = await read();
                return current.core.baseDiscard?.includes(base) && seats.every(pid => {
                    const p = current.core.players[pid];
                    const cards = town ? [...p.deck, ...p.hand] : p.hand;
                    return cards.filter(c => c.uid === 'mod-' + pid && c.owner === pid).length === 1;
                });
            }, { timeout: 15000 }).toBe(true);
        } finally {
            await cleanupTwoPlayerMatch(match);
        }
    });
}
