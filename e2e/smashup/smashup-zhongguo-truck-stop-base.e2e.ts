import { test, expect } from '../framework';

test.describe('SmashUp - zhongguo 卡车服务站回合开始', () => {
    test('卡车服务站回合开始可将其他基地上的行动转入', async ({ page, game }, testInfo) => {
        test.setTimeout(90000);

        await game.openTestGame('smashup');

        await game.setupScene({
            gameId: 'smashup',
            player0: {
                hand: [],
                deck: [],
                discard: [],
                factions: ['truckers', 'vigilantes'],
            },
            player1: {
                hand: [],
                deck: [],
                discard: [],
                factions: ['disco_dancers', 'kung_fu_fighters'],
            },
            bases: [
                {
                    defId: 'base_truck_stop',
                    minions: [],
                },
                {
                    defId: 'base_central_brain',
                    minions: [],
                },
            ],
            currentPlayer: '1',
            phase: 'playCards',
            extra: {
                core: {
                    baseDeck: ['base_the_factory', 'base_the_homeworld', 'base_the_jungle'],
                    bases: [
                        {
                            defId: 'base_truck_stop',
                            minions: [],
                            ongoingActions: [],
                        },
                        {
                            defId: 'base_central_brain',
                            minions: [],
                            ongoingActions: [{ uid: 'road', defId: 'truckers_convoy', ownerId: '1' }],
                        },
                    ],
                },
            },
        });

        await game.waitForPhase('playCards');
        await game.waitForCurrentPlayer('1');
        await game.screenshot('zhongguo-truck-stop-before-start', testInfo);

        const finishButton = page.getByTestId('su-end-turn-action-button');
        await expect(finishButton).toBeVisible();
        await finishButton.click();

        await game.waitForInteraction('base_truck_stop', 15000);
        await game.screenshot('zhongguo-truck-stop-choice', testInfo);
        await game.clickRenderedInteractionOptionBy(
            (option: { value?: { actionUid?: string } }) => option.value?.actionUid === 'road',
            '转移另一基地的战术到卡车服务站',
        );
        await game.waitForNoInteraction(10000);
        await expect.poll(async () => {
            const state = await game.getState();
            return state.core.bases.slice(0, 2).map((b: any) =>
                b.ongoingActions.map((a: any) => [a.uid, a.ownerId]));
        }).toEqual([[['road', '1']], []]);
        await game.screenshot('zhongguo-truck-stop-transferred', testInfo);
    });
});
