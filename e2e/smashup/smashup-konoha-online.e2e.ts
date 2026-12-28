import type { Locator } from '@playwright/test';
import { test, expect } from '../framework';
import { completeFactionSelection } from '../helpers/smashup';
import { getMatchState, injectMatchState } from '../helpers/state-injection';
import { cleanupTwoPlayerMatch, setupTwoPlayerMatch, waitForHandArea } from './smashup-helpers';
import type { SmashUpCore } from '../../src/games/smashup/domain/types';
import type { MatchState } from '../../src/engine/types';

async function clickBody(card: Locator) {
    await expect(card).toBeVisible();
    await card.scrollIntoViewIfNeeded();
    await expect.poll(() => card.evaluate(el => {
        const rect = el.getBoundingClientRect();
        const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
        return hit && el.contains(hit) && !hit.closest('button[data-testid*="inspect"]');
    })).toBe(true);
    await card.click();
}

test('smashup independent 木叶手选开局，双人代表态复制佐助、交换后决斗回手', async ({ browser }, testInfo) => {
    test.setTimeout(180000);
    const match = await setupTwoPlayerMatch(browser, testInfo.project.use.baseURL as string | undefined, {
        factionSelectionTimeout: 60_000,
    });
    if (!match) throw new Error('双人在线房间未建立');
    const { hostPage: host, guestPage: guest, matchId } = match;
    const read = async () => await getMatchState(matchId, host) as MatchState<SmashUpCore>;
    const hand = (uid: string) => host.getByTestId('su-hand-area').locator(`[data-card-uid="${uid}"]`);
    const unit = (uid: string) => host.locator(`[data-minion-uid="${uid}"]`);
    const source = async () => ((await read()).sys.interaction.current?.data as { sourceId?: string } | undefined)?.sourceId ?? null;
    try {
        await completeFactionSelection(host, guest, ['diy_konoha','dinosaurs'], ['wizards','aliens'], testInfo);
        await Promise.all([waitForHandArea(host), waitForHandArea(guest)]);
        const state = await read();
        expect(state.core.players['0'].factions).toContain('diy_konoha');
        const p = state.core.players['0'];
        expect([...p.hand, ...p.deck].filter(c => c.defId.startsWith('diy_konoha_'))).toHaveLength(20);
        // Only establish the pre-action position. All subsequent choices go through the two seats.
        const take = (pid: string, defId: string) => {
            const player = state.core.players[pid];
            const zone = player.hand.some(c => c.defId === defId) ? player.hand : player.deck;
            const index = zone.findIndex(c => c.defId === defId);
            if (index < 0) throw new Error('正式牌库缺少 ' + defId);
            return zone.splice(index, 1)[0];
        };
        const field = (pid: string, defId: string, basePower: number) => ({
            ...take(pid, defId), controller: pid, basePower, powerCounters: 0, powerModifier: 0,
            tempPowerModifier: 0, talentUsed: false, attachedActions: [],
        });
        const k = field('0', 'diy_konoha_kakashi', 5);
        const s = field('0', 'diy_konoha_sasuke', 3);
        const mage = field('1', 'wizard_chronomage', 3);
        const battle = take('0', 'diy_konoha_final_valley_battle');
        p.deck.push(...p.hand.splice(0));
        p.hand = [battle, take('0', 'diy_konoha_naruto')];
        Object.assign(state.core, { currentPlayerIndex: 0, turnOrder: ['0','1'], turnNumber: 7 });
        state.core.bases = [
            { defId: 'base_the_jungle', minions: [k], ongoingActions: [] },
            { defId: 'base_the_mothership', minions: [s, mage], ongoingActions: [] },
            { defId: 'base_the_homeworld', minions: [], ongoingActions: [] },
        ];
        // 测试 API 要求两层都携带回合信息，按当前代表局面同步，避免重放上一阶段。
        const phase = 'playCards';
        const { turnOrder, currentPlayerIndex } = state.core;
        await injectMatchState(matchId, {
            ...state,
            core: { ...state.core, phase },
            sys: { ...state.sys, phase, turnOrder, currentPlayerIndex },
        }, host);
        await expect(unit(k.uid)).toBeVisible();
        await expect(hand(battle.uid)).toBeVisible();
        await expect(guest.locator(`[data-minion-uid="${mage.uid}"]`)).toBeVisible();
        expect((await read()).core.bases[0].minions[0].uid).toBe(k.uid);
        await clickBody(unit(k.uid));
        await expect.poll(source).toBe('diy_konoha_kakashi');
        await expect(unit(s.uid)).toHaveAttribute('data-highlighted', 'true');
        await clickBody(unit(s.uid));
        await expect.poll(async () => (await read()).core.bases[0].minions[0].metadata?.grantedAbility).toBe(s.defId);
        await clickBody(unit(k.uid));
        await expect.poll(source).toBe('diy_konoha_sasuke');
        await expect(unit(s.uid)).toHaveAttribute('data-highlighted', 'true');
        await clickBody(unit(s.uid));
        await expect.poll(async () => (await read()).core.bases[0].minions[0].uid).toBe(s.uid);
        await expect.poll(async () => (await read()).core.bases[1].minions.some(m => m.uid === k.uid)).toBe(true);
        const destination = host.getByTestId('su-battlefield-zoom-target').locator(':scope > div')
            .filter({ has: host.getByTestId('base-zone-1') });
        await expect(destination.locator(`[data-minion-uid="${k.uid}"]`)).toBeVisible();
        await clickBody(hand(battle.uid));
        expect((await read()).core.players['0'].hand.some(c => c.uid === battle.uid)).toBe(true);
        await clickBody(hand(battle.uid));
        await expect.poll(source).toBe(battle.defId);
        await expect(unit(s.uid)).not.toHaveAttribute('data-highlighted', 'true');
        await expect(unit(k.uid)).toHaveAttribute('data-highlighted', 'true');
        await clickBody(unit(k.uid));
        await expect.poll(source).toBe(battle.defId + '_second');
        await expect(unit(mage.uid)).toHaveAttribute('data-highlighted', 'true');
        await clickBody(unit(mage.uid));
        await expect.poll(source).toBe('smashup_duel_card');
        await host.getByRole('button', { name: /跳过.*决斗牌|Skip.*duel card/i }).click();
        await expect.poll(async () => (await read()).sys.interaction.current?.playerId).toBe('1');
        await guest.getByRole('button', { name: /跳过.*决斗牌|Skip.*duel card/i }).click();
        await expect.poll(source).toBeNull();
        await expect(hand(mage.uid)).toBeVisible();
        await expect(unit(mage.uid)).toHaveCount(0);
        await expect(guest.locator(`[data-minion-uid="${mage.uid}"]`)).toHaveCount(0);
        const end = await read();
        expect(end.core.activeDuel).toBeFalsy();
        expect(end.core.players['0'].hand.find(c => c.uid === mage.uid)?.owner).toBe('1');
        expect(end.core.players['0'].actionsPlayed).toBe(1);
        expect(end.core.players['0'].discard.some(c => c.uid === battle.uid)).toBe(true);
    } finally {
        await cleanupTwoPlayerMatch(match);
    }
});
