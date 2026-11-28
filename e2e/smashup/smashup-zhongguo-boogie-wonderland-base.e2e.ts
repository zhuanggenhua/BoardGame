import { test, expect } from '../framework';
import { setChineseLocale } from '../helpers/common';

test('摇摆仙境：预备姿势影响己方随从后总共抽两张牌', async ({ page, game }, testInfo) => {
    test.setTimeout(120000);
    await setChineseLocale(page.context());
    await game.openTestGame('smashup', {
        p0: 'musketeers,disco_dancers', p1: 'pirates,ninjas',
        skipFactionSelect: true, seed: 20261125,
    }, 45000);
    await game.setupScene({
        gameId: 'smashup', currentPlayer: '0', phase: 'playCards',
        player0: {
            hand: [{ uid: 'en-garde', defId: 'musketeers_en_garde', type: 'action', owner: '0' }],
            deck: [
                { uid: 'draw-action', defId: 'musketeers_biding_time', type: 'action', owner: '0' },
                { uid: 'draw-base', defId: 'musketeers_make_way', type: 'action', owner: '0' },
            ],
            discard: [], factions: ['musketeers', 'disco_dancers'], minionsPlayed: 0, minionLimit: 1, actionsPlayed: 0, actionLimit: 1,
        },
        player1: { factions: ['pirates', 'ninjas'] },
        bases: [{ defId: 'base_boogie_wonderland', minions: [
            { uid: 'own-target', defId: 'musketeers_young_musketeer', owner: '0', controller: '0', power: 3 },
        ] }, { defId: 'base_woodland_cottage', minions: [] }],
    });
    await game.waitForCurrentPlayer('0');
    await game.screenshot('摇摆仙境-出牌前', testInfo);
    await page.locator('[data-card-uid="en-garde"]').click();
    const target = page.locator('[data-minion-uid="own-target"]');
    await expect(target).toHaveAttribute('data-highlighted', 'true');
    await game.screenshot('摇摆仙境-选择己方随从', testInfo);
    await target.click();
    await game.waitForNoInteraction(10000);
    const spotlight = page.getByTestId('card-spotlight-queue');
    if (await spotlight.isVisible({ timeout: 300 }).catch(() => false)) {
        await spotlight.getByRole('button', { name: /^(关闭特写|Close spotlight)$/i }).click();
    }
    await expect.poll(async () => {
        const state = await game.getState();
        return {
            hand: state.core.players['0'].hand.map((card: { uid: string }) => card.uid).sort(),
            deckCount: state.core.players['0'].deck.length,
            targetPower: state.core.bases[0].minions.find((minion: { uid: string }) => minion.uid === 'own-target')?.tempPowerModifier,
        };
    }, { timeout: 10000 }).toEqual({ hand: ['draw-action', 'draw-base'], deckCount: 0, targetPower: 2 });
    await page.waitForTimeout(1000);
    await game.screenshot('摇摆仙境-行动和基地各抽一张', testInfo);
});
