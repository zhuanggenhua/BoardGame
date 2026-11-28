import { test, expect } from '../framework';

type InteractionOption = {
    value?: {
        cardUid?: string;
        minionUid?: string;
        triggerId?: string;
    };
};

async function injectPlayedThisTurn(page: import('@playwright/test').Page, minionUid: string): Promise<void> {
    await page.evaluate(async (targetUid) => {
        const harness = (window as any).__BG_TEST_HARNESS__;
        const state = harness?.state?.get?.();
        const target = state?.core?.bases?.flatMap((base: any) => base.minions ?? [])
            .find((minion: any) => minion.uid === targetUid);
        if (!harness?.state?.set || !target) throw new Error(`缺少可注入的本回合随从: ${targetUid}`);
        target.playedThisTurn = true;
        await harness.state.set(state);
    }, minionUid);
}

test.describe('Smash Up 已审计对象补充端到端核验', () => {
    test('哥布林招募员在真实掷币后按正反面抽牌或洗回弃牌', async ({ page, game }, testInfo) => {
        test.setTimeout(90000);
        await page.setViewportSize({ width: 1440, height: 900 });
        await game.openTestGame('smashup', { skipInitialization: true }, 20000);
        await game.setupScene({
            gameId: 'smashup',
            currentPlayer: '0',
            phase: 'playCards',
            player0: {
                hand: [
                    { uid: 'recruiters-action', defId: 'goblins_recruiters', type: 'action', owner: '0' },
                    { uid: 'little-help-action', defId: 'goblins_a_little_help', type: 'action', owner: '0' },
                ],
                deck: [{ uid: 'recruiters-drawn-card', defId: 'ninja_assassination', type: 'action', owner: '0' }],
                discard: [{ uid: 'recruiters-discard-card', defId: 'ninja_shinobi', type: 'minion', owner: '0' }],
                factions: ['goblins', 'ninjas'],
                minionsPlayed: 0,
                minionLimit: 1,
                actionsPlayed: 0,
                actionLimit: 2,
            },
            player1: {
                hand: [],
                deck: [],
                discard: [],
                factions: ['robots', 'pirates'],
                minionsPlayed: 0,
                minionLimit: 1,
                actionsPlayed: 0,
                actionLimit: 1,
            },
            bases: [{ defId: 'base_goblin_town', minions: [], ongoingActions: [] }],
        });

        await game.screenshot('哥布林招募员-真实手牌入口和弃牌目标', testInfo);
        await game.playCard('goblins_recruiters', { targetBaseIndex: 0 });
        await game.waitForNoInteraction(10000);
        await game.playCard('goblins_a_little_help');

        const coinState = await game.getState();
        const recruiterSource = coinState.sys?.interaction?.current?.data?.sourceId;
        if (recruiterSource === 'goblins_recruiters') {
            await game.screenshot('哥布林招募员-反面后选择弃牌洗回', testInfo);
            await game.selectInteractionOptionBy(
                (option: InteractionOption) => option.value?.cardUid === 'recruiters-discard-card',
                '哥布林招募员选择弃牌堆牌洗回牌库',
            );
        } else {
            await expect.poll(async () => {
                const state = await game.getState();
                return state.core.players['0']?.hand?.some((card: { uid?: string }) => card.uid === 'recruiters-drawn-card') ?? false;
            }, { timeout: 10000 }).toBe(true);
        }
        await game.waitForNoInteraction(10000);

        await expect.poll(async () => {
            const state = await game.getState();
            const player = state.core.players['0'];
            const discardInDeck = player.deck.some((card: { uid?: string }) => card.uid === 'recruiters-discard-card');
            const discardStillInDiscard = player.discard.some((card: { uid?: string }) => card.uid === 'recruiters-discard-card');
            const drawnInHand = player.hand.some((card: { uid?: string }) => card.uid === 'recruiters-drawn-card');
            return { discardInDeck, discardStillInDiscard, drawnInHand };
        }, { timeout: 10000 }).toEqual(recruiterSource === 'goblins_recruiters'
            ? { discardInDeck: true, discardStillInDiscard: false, drawnInHand: false }
            : { discardInDeck: false, discardStillInDiscard: true, drawnInHand: true });
        await game.screenshot('哥布林招募员-硬币结果结算后区域状态', testInfo);
    });

    test('猛龙怪客 POD 在计分前真实响应并只消灭本回合进入该基地的随从', async ({ page, game }, testInfo) => {
        test.setTimeout(90000);
        await page.setViewportSize({ width: 1440, height: 900 });
        await game.openTestGame('smashup', { skipInitialization: true }, 20000);
        await game.setupScene({
            gameId: 'smashup',
            currentPlayer: '0',
            phase: 'playCards',
            player0: {
                hand: [], deck: [], discard: [], factions: ['vigilantes_pod', 'ninjas'],
                minionsPlayed: 0, minionLimit: 1, actionsPlayed: 0, actionLimit: 1,
            },
            player1: {
                hand: [], deck: [], discard: [], factions: ['vigilantes_pod', 'dinosaurs'],
                minionsPlayed: 0, minionLimit: 1, actionsPlayed: 0, actionLimit: 1,
            },
            bases: [{
                defId: 'base_the_jungle',
                minions: [
                    { uid: 'pod-death-wisher', defId: 'vigilantes_death_wisher_pod', owner: '0', controller: '0', power: 4 },
                    { uid: 'pod-new-target', defId: 'vigilantes_jacky_bill', owner: '1', controller: '1', power: 4 },
                    { uid: 'pod-score-support-a', defId: 'ninja_shinobi', owner: '0', controller: '0', power: 4 },
                    { uid: 'pod-score-support-b', defId: 'dino_wildlife_preserve', owner: '1', controller: '1', power: 4 },
                ],
                ongoingActions: [],
            }],
        });
        await injectPlayedThisTurn(page, 'pod-new-target');

        await expect(page.getByTestId('su-base-breakpoint-token-0')).toContainText('15');
        await expect(page.getByTestId('su-base-breakpoint-token-0')).toContainText('/ 12');
        await game.screenshot('猛龙怪客-POD-计分前候选随从在基地', testInfo);
        await game.advancePhase();
        await page.waitForFunction(() => {
            const source = (window as any).__BG_TEST_HARNESS__?.state?.get?.()?.sys?.interaction?.current?.data?.sourceId;
            return source === 'smashup_reaction_choose' || source === 'vigilantes_death_wisher_pod';
        }, undefined, { timeout: 15000, polling: 200 });

        let state = await game.getState();
        if (state.sys?.interaction?.current?.data?.sourceId === 'smashup_reaction_choose') {
            const pendingTriggerId = state.core.triggerQueue?.find((trigger: { sourceDefId?: string }) => (
                trigger.sourceDefId === 'vigilantes_death_wisher_pod'
            ))?.id;
            expect(pendingTriggerId, '计分前响应队列应包含 POD 猛龙怪客').toBeTruthy();
            await game.screenshot('猛龙怪客-POD-计分前触发顺序', testInfo);
            await game.selectInteractionOptionBy(
                (option: InteractionOption) => option.value?.triggerId === pendingTriggerId,
                '选择猛龙怪客 POD 计分前响应',
            );
        }
        await game.waitForInteraction('vigilantes_death_wisher_pod', 10000);
        await game.screenshot('猛龙怪客-POD-手动选择本回合新进入随从', testInfo);
        await game.selectInteractionOptionBy(
            (option: InteractionOption) => option.value?.minionUid === 'pod-new-target',
            '猛龙怪客 POD 消灭本回合进入基地的随从',
        );
        await game.waitForNoInteraction(10000);

        await expect.poll(async () => {
            state = await game.getState();
            return {
                targetStillOnBase: state.core.bases[0]?.minions.some((minion: { uid?: string }) => minion.uid === 'pod-new-target') ?? false,
                destroyRecorded: (state.sys?.eventStream?.entries ?? []).some((entry: any) => (
                    entry.event?.type === 'su:minion_destroyed'
                    && entry.event?.payload?.reason === 'vigilantes_death_wisher_pod'
                    && entry.event?.payload?.minionUid === 'pod-new-target'
                )),
                triggerQueueLength: state.core.triggerQueue?.length ?? 0,
            };
        }, { timeout: 15000 }).toEqual({ targetStillOnBase: false, destroyRecorded: true, triggerQueueLength: 0 });
        await game.screenshot('猛龙怪客-POD-计分前消灭目标后收口', testInfo);
    });

    test('幽灵礼物附着在对手角色后，真实手牌入口禁止该角色控制者在此打出力量三或以下随从', async ({ page, game }, testInfo) => {
        test.setTimeout(90000);
        await page.setViewportSize({ width: 1440, height: 900 });
        await game.openTestGame('smashup', {
            skipInitialization: true,
            seat0: 'human',
            seat1: 'human',
            playerID: '1',
        }, 20000);
        await game.setupScene({
            gameId: 'smashup',
            currentPlayer: '1',
            phase: 'playCards',
            player0: {
                hand: [], deck: [], discard: [], factions: ['nightmare_before_christmas', 'aliens'],
                minionsPlayed: 0, minionLimit: 1, actionsPlayed: 0, actionLimit: 1,
            },
            player1: {
                hand: [
                    { uid: 'ghostly-low-minion', defId: 'geckos_june', type: 'minion', owner: '1' },
                    { uid: 'ghostly-high-minion', defId: 'geckos_hokusai', type: 'minion', owner: '1' },
                ],
                deck: [], discard: [], factions: ['geckos', 'ninjas'],
                minionsPlayed: 0, minionLimit: 2, actionsPlayed: 0, actionLimit: 1,
            },
            bases: [{
                defId: 'base_the_jungle',
                minions: [{
                    uid: 'ghostly-restricted-host',
                    defId: 'nightmare_before_christmas_sally',
                    owner: '1',
                    controller: '1',
                    power: 3,
                    attachedActions: [{ uid: 'ghostly-presents-attached', defId: 'nightmare_before_christmas_ghostly_presents', ownerId: '0' }],
                }],
                ongoingActions: [],
            }],
        });

        await expect(page.locator('[data-card-uid="ghostly-low-minion"]')).toBeVisible({ timeout: 15000 });
        await expect(page.locator('[data-card-uid="ghostly-high-minion"]')).toBeVisible({ timeout: 15000 });
        await game.screenshot('幽灵礼物-对手角色上的限制和真实手牌', testInfo);

        await game.playCard('geckos_june', { targetBaseIndex: 0 });
        await page.waitForTimeout(500);
        let state = await game.getState();
        expect(state.core.bases[0]?.minions.some((minion: { uid?: string }) => minion.uid === 'ghostly-low-minion')).toBe(false);
        expect(state.core.players['1']?.hand.some((card: { uid?: string }) => card.uid === 'ghostly-low-minion')).toBe(true);
        await game.screenshot('幽灵礼物-低力量随从被真实牌桌规则拒绝', testInfo);

        await game.playCard('geckos_hokusai', { targetBaseIndex: 0 });
        await expect(page.getByRole('button', { name: '跳过' })).toBeVisible({ timeout: 10000 });
        await page.getByRole('button', { name: '跳过' }).click();
        await game.waitForNoInteraction(10000);
        state = await game.getState();
        expect(state.core.bases[0]?.minions.some((minion: { uid?: string }) => minion.uid === 'ghostly-high-minion')).toBe(true);
        expect(state.core.players['1']?.hand.some((card: { uid?: string }) => card.uid === 'ghostly-high-minion')).toBe(false);
        await game.screenshot('幽灵礼物-高力量随从仍可在受限基地打出', testInfo);
    });
});
