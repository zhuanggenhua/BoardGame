import { test, expect } from '../framework';

type AvalancheState = {
    sys?: { interaction?: { current?: { data?: { sourceId?: string } } } };
    core: {
        players: Record<string, {
            hand: Array<{ uid: string; defId: string }>;
            deck: Array<{ uid: string; defId: string }>;
            discard: Array<{ uid: string; defId: string }>;
        }>;
        bases: Array<{ minions: Array<{ uid: string; powerCounters?: number }> }>;
    };
};

test.describe('花木兰雪崩补审', () => {
    test('真实打牌后把力量 3 或更低角色洗入各自拥有者牌库', async ({ page, game }, testInfo) => {
        test.setTimeout(90000);

        await game.openTestGame('smashup', {
            p0: 'mulan,frozen',
            p1: 'lion_king,aladdin',
            skipFactionSelect: true,
            skipInitialization: false,
        }, 45000);

        await game.setupScene({
            gameId: 'smashup',
            currentPlayer: '0',
            phase: 'playCards',
            player0: {
                factions: ['mulan', 'frozen'],
                hand: [
                    { uid: 'avalanche-card', defId: 'mulan_avalanche', type: 'action', owner: '0' },
                    { uid: 'avalanche-cost', defId: 'mulan_group_training', type: 'action', owner: '0' },
                ],
                deck: [{ uid: 'owner-zero-seed', defId: 'frozen_snowgie', type: 'minion', owner: '0' }],
                discard: [],
                minionsPlayed: 0,
                minionLimit: 1,
                actionsPlayed: 0,
                actionLimit: 1,
            },
            player1: {
                factions: ['lion_king', 'aladdin'],
                hand: [],
                deck: [{ uid: 'owner-one-seed', defId: 'lion_king_lion_cub', type: 'minion', owner: '1' }],
                discard: [],
            },
            bases: [
                {
                    defId: 'base_training_camp',
                    minions: [
                        { uid: 'avalanche-own-small', defId: 'mulan_mushu', owner: '0', controller: '0', power: 2 },
                        { uid: 'avalanche-other-owner-small', defId: 'mulan_ling', owner: '1', controller: '0', power: 3 },
                        { uid: 'avalanche-large', defId: 'frozen_elsa', owner: '1', controller: '1', power: 4 },
                    ],
                    ongoingActions: [],
                },
                { defId: 'base_forbidden_city', minions: [], ongoingActions: [] },
            ],
        });

        await expect(page.locator('[data-card-uid="avalanche-card"]')).toBeVisible();
        await game.screenshot('mulan-avalanche-ready', testInfo);

        await game.playCard('mulan_avalanche', { targetBaseIndex: 0 });
        await game.waitForInteraction('disney_four_factions_prompt', 10000);
        await expect(game.page.getByText('雪崩：选择弃掉的手牌')).toBeVisible({ timeout: 10000 });
        const costOptions = await game.getInteractionOptions();
        expect(costOptions.map(option => option.value?.cardUid)).toEqual(['avalanche-cost']);
        await game.screenshot('mulan-avalanche-discard-choice', testInfo);

        await game.selectInteractionOptionBy(
            option => option.value?.cardUid === 'avalanche-cost',
            '雪崩弃掉选择的手牌',
        );
        await game.waitForNoInteraction(10000);

        await expect.poll(async () => {
            const state = await game.getState() as AvalancheState;
            return {
                ownerZeroDeck: state.core.players['0'].deck.map(card => card.uid).sort(),
                ownerOneDeck: state.core.players['1'].deck.map(card => card.uid).sort(),
                baseMinions: state.core.bases[0].minions.map(minion => minion.uid),
                discard: state.core.players['0'].discard.map(card => card.uid).sort(),
                interactionOpen: Boolean(state.sys?.interaction?.current),
            };
        }, { timeout: 10000 }).toEqual({
            ownerZeroDeck: ['avalanche-own-small', 'owner-zero-seed'],
            ownerOneDeck: ['avalanche-other-owner-small', 'owner-one-seed'],
            baseMinions: ['avalanche-large'],
            discard: ['avalanche-card', 'avalanche-cost'],
            interactionOpen: false,
        });

        await game.screenshot('mulan-avalanche-resolved', testInfo);
    });
});
