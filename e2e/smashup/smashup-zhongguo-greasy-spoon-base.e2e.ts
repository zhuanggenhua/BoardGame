import { test, expect } from '../framework';

test.describe('SmashUp - zhongguo 廉价小饭馆基地清场', () => {
    test('廉价小饭馆清场将行动洗回拥有者牌库，不额外抽牌', async ({ page, game }, testInfo) => {
        test.setTimeout(90000);

        await game.openTestGame('smashup');

        await game.setupScene({
            gameId: 'smashup',
            player0: {
                hand: [],
                deck: [{ uid: 'p0-draw', defId: 'truckers_fixin_to_fix_it', type: 'action', owner: '0' }],
                discard: [],
                factions: ['truckers', 'vigilantes'],
            },
            player1: {
                hand: [],
                deck: [{ uid: 'p1-draw', defId: 'disco_dancers_get_down_tonight', type: 'action', owner: '1' }],
                discard: [],
                factions: ['disco_dancers', 'kung_fu_fighters'],
            },
            bases: [
                {
                    defId: 'base_the_greasy_spoon',
                    minions: [],
                },
            ],
            currentPlayer: '0',
            phase: 'playCards',
            extra: {
                core: {
                    baseDeck: ['base_central_brain', 'base_the_factory', 'base_the_homeworld'],
                    bases: [
                        {
                            defId: 'base_the_greasy_spoon',
                            minions: [
                                {
                                    uid: 'p0-minion',
                                    defId: 'truckers_good_buddy',
                                    owner: '0',
                                    controller: '0',
                                    basePower: 18,
                                    powerModifier: 0,
                                    powerCounters: 0,
                                    tempPowerModifier: 0,
                                    talentUsed: false,
                                    attachedActions: [],
                                },
                                {
                                    uid: 'p1-minion',
                                    defId: 'disco_dancers_diva',
                                    owner: '1',
                                    controller: '1',
                                    basePower: 8,
                                    powerModifier: 0,
                                    powerCounters: 0,
                                    tempPowerModifier: 0,
                                    talentUsed: false,
                                    attachedActions: [],
                                },
                            ],
                            ongoingActions: [{ uid: 'road', defId: 'truckers_convoy', ownerId: '1' }],
                        },
                    ],
                },
            },
        });

        await game.waitForPhase('playCards');
        await game.waitForCurrentPlayer('0');
        await game.screenshot('zhongguo-greasy-spoon-before-scoring', testInfo);

        const finishButton = page.getByTestId('su-end-turn-action-button');
        await expect(finishButton).toBeVisible();
        await finishButton.click();

        await expect.poll(async () => {
            const state = await game.getState();
            return {
                deck: state.core.players['1'].deck.map((c: any) => c.uid).sort(),
                hand: state.core.players['1'].hand.map((c: any) => c.uid),
                discard: state.core.players['1'].discard.map((c: any) => c.uid),
                interactionOpen: Boolean(state.sys.interaction?.current),
                responseWindowOpen: Boolean(state.sys.responseWindow?.current),
                triggerQueueLength: state.core.triggerQueue?.length ?? 0,
            };
        }, { timeout: 20000 }).toEqual({
            deck: ['p1-draw', 'road'],
            hand: [],
            discard: ['p1-minion'],
            interactionOpen: false,
            responseWindowOpen: false,
            triggerQueueLength: 0,
        });

        await game.screenshot('zhongguo-greasy-spoon-final-state', testInfo);
    });
});
