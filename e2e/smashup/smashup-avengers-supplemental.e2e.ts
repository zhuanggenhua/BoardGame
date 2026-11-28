import { test, expect } from '../framework';
import { setChineseLocale } from '../helpers/common';

test.describe('Avengers 逐对象补审玩家入口验证', () => {
    test('斥力靴可在任意基地计分前把钢铁侠移到另一座非计分基地', async ({ page, game }, testInfo) => {
        test.setTimeout(150000);
        await setChineseLocale(page.context());
        await page.setViewportSize({ width: 1440, height: 900 });
        await game.openTestGame('smashup', { skipInitialization: true }, 45000);
        await game.setupScene({
            gameId: 'smashup',
            currentPlayer: '0',
            phase: 'playCards',
            player0: {
                factions: ['avengers', 'shield'],
                hand: [{ uid: 'repulsor-boots-live', defId: 'avengers_repulsor_boots', type: 'action', owner: '0' }],
                deck: [
                    { uid: 'draw-shield-a', defId: 'shield_agent', type: 'minion', owner: '0' },
                    { uid: 'draw-shield-b', defId: 'shield_agent', type: 'minion', owner: '0' },
                    { uid: 'draw-shield-c', defId: 'shield_agent', type: 'minion', owner: '0' },
                ],
                discard: [],
                minionsPlayed: 1,
                minionLimit: 1,
                actionsPlayed: 0,
                actionLimit: 1,
            },
            player1: {
                factions: ['ninjas', 'aliens'],
                hand: [],
                deck: [],
                discard: [],
                minionsPlayed: 0,
                minionLimit: 1,
                actionsPlayed: 0,
                actionLimit: 1,
            },
            bases: [
                {
                    defId: 'base_the_jungle',
                    minions: [
                        { uid: 'scoring-power-a', defId: 'avengers_black_widow', owner: '0', controller: '0', basePower: 5 },
                        { uid: 'scoring-power-b', defId: 'avengers_hawkeye', owner: '1', controller: '1', basePower: 5 },
                        { uid: 'scoring-power-c', defId: 'avengers_thor', owner: '0', controller: '0', basePower: 5 },
                    ],
                    ongoingActions: [],
                },
                {
                    defId: 'base_moon_dumpster',
                    minions: [{ uid: 'remote-iron-man-live', defId: 'avengers_iron_man', owner: '0', controller: '0', basePower: 5 }],
                    ongoingActions: [],
                },
                { defId: 'base_juice_bar', minions: [], ongoingActions: [] },
            ],
        });

        await expect(page.locator('[data-minion-uid="remote-iron-man-live"]')).toBeVisible({ timeout: 15000 });
        await expect(page.getByTestId('su-base-breakpoint-token-0')).toContainText('/ 12');
        await game.screenshot('斥力靴-非计分基地的钢铁侠与待计分基地', testInfo);
        await game.advancePhase();
        await game.waitForPhase('scoreBases', 10000);
        await game.waitForInteraction('smashup_reaction_choose', 15000);

        await game.screenshot('斥力靴-真实计分前响应窗口', testInfo);
        const responseOptions = await game.getInteractionOptions();
        const specialOption = responseOptions.find((option: any) =>
            option.value?.kind === 'activate_special'
            && option.value?.handCardUid === 'repulsor-boots-live',
        );
        expect(specialOption).toBeDefined();
        await page.locator(`[data-testid="su-reaction-option-button"][data-option-id="${specialOption.id}"]`).click();
        await game.waitForInteraction('avengers_repulsor_boots_source', 15000);
        const sourcePrompt = await game.getState();
        expect(sourcePrompt.sys.interaction.current?.data?.titleKey).toBe('ui.avengers_repulsor_boots_source_special_title');
        expect(sourcePrompt.core.players['0'].hand.some((card: { uid?: string }) => card.uid === 'repulsor-boots-live')).toBe(false);
        expect(sourcePrompt.core.players['0'].discard.some((card: { uid?: string }) => card.uid === 'repulsor-boots-live')).toBe(true);
        await game.selectInteractionOptionBy(
            option => option.value?.minionUid === 'remote-iron-man-live',
            '选择远离计分基地的钢铁侠',
        );
        await game.waitForInteraction('avengers_repulsor_boots_move', 10000);
        await game.screenshot('斥力靴-目标列表包含非计分基地', testInfo);
        await game.selectInteractionOptionBy(
            option => option.value?.baseIndex === 2,
            '将钢铁侠移到另一座非计分基地',
        );
        await game.waitForNoInteraction(15000);

        await expect.poll(async () => {
            const state = await game.getState();
            return {
                originHasIronMan: state.core.bases.some((base: any) => base.defId === 'base_moon_dumpster'
                    && base.minions.some((minion: { uid?: string }) => minion.uid === 'remote-iron-man-live')),
                destinationHasIronMan: state.core.bases.some((base: any) => base.defId === 'base_juice_bar'
                    && base.minions.some((minion: { uid?: string }) => minion.uid === 'remote-iron-man-live')),
                bootsDiscarded: state.core.players['0']?.discard?.some((card: { uid?: string }) => card.uid === 'repulsor-boots-live') ?? false,
            };
        }, { timeout: 15000 }).toEqual({
            originHasIronMan: false,
            destinationHasIronMan: true,
            bootsDiscarded: true,
        });
        await game.screenshot('斥力靴-钢铁侠从非计分基地移至另一非计分基地', testInfo);
    });
});
