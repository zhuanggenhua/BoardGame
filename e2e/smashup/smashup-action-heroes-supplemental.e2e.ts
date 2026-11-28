import type { Browser } from '@playwright/test';
import { test, expect } from '../framework';
import { GameTestContext } from '../framework/GameTestContext';
import { completeFactionSelection } from '../helpers/smashup';
import { getMatchState, injectMatchState } from '../helpers/state-injection';
import { cleanupTwoPlayerMatch, setupTwoPlayerMatch, waitForHandArea } from './smashup-helpers';

type InteractionOption = {
    value?: { triggerId?: string; baseIndex?: number; kind?: string };
};

async function openOnlineActionHeroesMatch(browser: Browser, baseURL: string | undefined) {
    const setup = await setupTwoPlayerMatch(browser, baseURL, { skipImageGate: true });
    if (!setup) throw new Error('无法建立 Action Heroes 双人测试房间');
    try {
        await completeFactionSelection(setup.hostPage, setup.guestPage, ['pirates', 'aliens'], ['ninjas', 'dinosaurs']);
        await Promise.all([waitForHandArea(setup.hostPage), waitForHandArea(setup.guestPage)]);
        await Promise.all([
            setup.hostPage.setViewportSize({ width: 1440, height: 900 }),
            setup.guestPage.setViewportSize({ width: 1440, height: 900 }),
        ]);
        return setup;
    } catch (error) {
        await cleanupTwoPlayerMatch(setup);
        throw error;
    }
}

async function injectActionHeroesMatchState(
    setup: NonNullable<Awaited<ReturnType<typeof setupTwoPlayerMatch>>>,
    currentPlayerIndex: 0 | 1,
    options: {
        player0Hand?: Array<Record<string, unknown>>;
        player0Deck?: Array<Record<string, unknown>>;
        player1Hand?: Array<Record<string, unknown>>;
        player0MinionLimit?: number;
        player1MinionLimit?: number;
        minions: Array<Record<string, unknown>>;
    },
): Promise<void> {
    const state = structuredClone(await getMatchState(setup.matchId, setup.hostPage)) as any;
    const core = state.core;
    const currentPlayerId = String(currentPlayerIndex);
    core.turnOrder = ['0', '1'];
    core.currentPlayerIndex = currentPlayerIndex;
    core.activePlayerId = currentPlayerId;
    core.phase = 'playCards';
    Object.assign(core.players['0'], {
        factions: ['action_heroes', 'pirates'],
        hand: options.player0Hand ?? [],
        deck: options.player0Deck ?? [],
        discard: [],
        minionsPlayed: 0,
        minionLimit: options.player0MinionLimit ?? 1,
        actionsPlayed: 0,
        actionLimit: 1,
    });
    Object.assign(core.players['1'], {
        factions: ['ninjas', 'aliens'],
        hand: options.player1Hand ?? [],
        deck: [],
        discard: [],
        minionsPlayed: 0,
        minionLimit: options.player1MinionLimit ?? 1,
        actionsPlayed: 0,
        actionLimit: 1,
    });
    core.bases[0] = {
        ...core.bases[0],
        defId: 'base_the_jungle',
        minions: options.minions,
        ongoingActions: [],
    };
    state.sys.turnOrder = ['0', '1'];
    state.sys.currentPlayerIndex = currentPlayerIndex;
    state.sys.phase = 'playCards';
    state.sys.interaction = { current: null, queue: [], isBlocked: false };
    await injectMatchState(setup.matchId, state, setup.hostPage);
}

test.describe('动作英雄对象级补充核验', () => {
    test('指挥兄弟在回合结束且是基地唯一己方随从时真实抽一张牌', async ({ page, game }, testInfo) => {
        test.setTimeout(90000);
        await page.setViewportSize({ width: 1440, height: 900 });
        await game.openTestGame('smashup', { skipInitialization: true }, 20000);
        await game.setupScene({
            gameId: 'smashup',
            currentPlayer: '0',
            phase: 'playCards',
            player0: {
                hand: [],
                deck: [{ uid: 'commandbro-draw', defId: 'pirate_first_mate', type: 'minion', owner: '0' }],
                discard: [],
                factions: ['action_heroes', 'pirates'],
                minionsPlayed: 0,
                minionLimit: 1,
                actionsPlayed: 0,
                actionLimit: 1,
            },
            player1: {
                hand: [], deck: [], discard: [], factions: ['ninjas', 'aliens'],
                minionsPlayed: 0, minionLimit: 1, actionsPlayed: 0, actionLimit: 1,
            },
            bases: [{
                defId: 'base_the_jungle',
                minions: [{ uid: 'commandbro-live', defId: 'action_heroes_commandbro', owner: '0', controller: '0', basePower: 5 }],
                ongoingActions: [],
            }],
        });

        await expect(page.locator('[data-minion-uid="commandbro-live"]')).toBeVisible({ timeout: 15000 });
        await game.screenshot('指挥兄弟-结束回合前唯一己方随从', testInfo);
        await page.getByTestId('su-end-turn-action-button').click();
        await game.waitForNoInteraction(10000);

        await expect.poll(async () => {
            const state = await game.getState();
            return state.core.players['0']?.hand?.some((card: { uid?: string }) => card.uid === 'commandbro-draw') ?? false;
        }, { timeout: 10000 }).toBe(true);
        await game.screenshot('指挥兄弟-回合结束后抽到牌库顶牌', testInfo);
    });

    test('格蕾西在真实新回合响应中可选择放置力量指示物并获得临时力量', async ({ browser }, testInfo) => {
        test.setTimeout(120000);
        const setup = await openOnlineActionHeroesMatch(browser, testInfo.project.use.baseURL as string | undefined);
        const game = new GameTestContext(setup.hostPage);

        try {
            await injectActionHeroesMatchState(setup, 1, {
                minions: [
                    { uid: 'gracie-live', defId: 'action_heroes_gracie_brones', owner: '0', controller: '0', basePower: 5 },
                    { uid: 'opponent-minion', defId: 'ninja_shinobi', owner: '1', controller: '1', basePower: 2 },
                ],
            });
            await expect(setup.guestPage.getByTestId('su-end-turn-action-button')).toBeVisible({ timeout: 15000 });
            await game.screenshot('格蕾西-控制者下回合开始前状态', testInfo);
            await setup.guestPage.getByTestId('su-end-turn-action-button').click();
            await game.waitForInteraction('smashup_reaction_choose', 15000);

            const state = await getMatchState(setup.matchId, setup.hostPage) as any;
            const gracieTriggerId = state.core.triggerQueue?.find((trigger: { sourceDefId?: string }) => (
                trigger.sourceDefId === 'action_heroes_gracie_brones'
            ))?.id;
            expect(gracieTriggerId, '格蕾西回合开始触发应等待玩家响应').toBeTruthy();
            await game.screenshot('格蕾西-玩家选择是否接受可选触发', testInfo);
            await game.selectInteractionOptionBy(
                (option: InteractionOption) => option.value?.triggerId === gracieTriggerId,
                '格蕾西接受放置力量指示物',
            );
            await game.waitForNoInteraction(10000);

            await expect.poll(async () => {
                const resolved = await getMatchState(setup.matchId, setup.hostPage) as any;
                const gracie = resolved.core.bases[0]?.minions.find((minion: { uid?: string }) => minion.uid === 'gracie-live');
                return { counters: gracie?.powerCounters ?? 0, temporaryPower: gracie?.tempPowerModifier ?? 0 };
            }, { timeout: 10000 }).toEqual({ counters: 1, temporaryPower: 1 });
            await game.screenshot('格蕾西-接受后获得计数和当回合力量', testInfo);
        } finally {
            await cleanupTwoPlayerMatch(setup);
        }
    });

    test('机器兄弟只对对手打出/移动到此处的随从开放可选力量指示物响应', async ({ browser }, testInfo) => {
        test.setTimeout(150000);
        const setup = await openOnlineActionHeroesMatch(browser, testInfo.project.use.baseURL as string | undefined);
        const game = new GameTestContext(setup.hostPage);
        const player1Game = new GameTestContext(setup.guestPage);

        try {
            await injectActionHeroesMatchState(setup, 1, {
                player1Hand: [
                    { uid: 'robobro-enemy-a', defId: 'pirate_first_mate', type: 'minion', owner: '1' },
                    { uid: 'robobro-enemy-b', defId: 'pirate_first_mate', type: 'minion', owner: '1' },
                ],
                player1MinionLimit: 2,
                minions: [{ uid: 'robobro-live', defId: 'action_heroes_robobro', owner: '0', controller: '0', basePower: 5 }],
            });
            await expect(setup.guestPage.locator('[data-card-uid="robobro-enemy-a"]')).toBeVisible({ timeout: 15000 });
            await game.screenshot('机器兄弟-对手打出前双方基地状态', testInfo);

            await player1Game.playCard('pirate_first_mate', { targetBaseIndex: 0 });
            await game.waitForInteraction('smashup_reaction_choose', 10000);

            let state = await getMatchState(setup.matchId, setup.hostPage) as any;
            let robobroTriggerId = state.core.triggerQueue?.find((trigger: { sourceDefId?: string }) => (
                trigger.sourceDefId === 'action_heroes_robobro'
            ))?.id;
            expect(robobroTriggerId, '对手打出随从后应出现机器兄弟可选响应').toBeTruthy();
            await game.screenshot('机器兄弟-玩家选择接受或跳过指示物', testInfo);
            await game.selectInteractionOptionBy(
                (option: InteractionOption) => option.value?.triggerId === robobroTriggerId,
                '机器兄弟接受第一次可选指示物',
            );
            await game.waitForNoInteraction(10000);

            const acceptedState = await getMatchState(setup.matchId, setup.hostPage) as any;
            expect(acceptedState.core.bases[0]?.minions.find((minion: { uid?: string }) => minion.uid === 'robobro-live')?.powerCounters).toBe(1);
            await player1Game.playCard('pirate_first_mate', { targetBaseIndex: 0 });
            await game.waitForInteraction('smashup_reaction_choose', 10000);

            state = await getMatchState(setup.matchId, setup.hostPage) as any;
            robobroTriggerId = state.core.triggerQueue?.find((trigger: { sourceDefId?: string }) => (
                trigger.sourceDefId === 'action_heroes_robobro'
            ))?.id;
            expect(robobroTriggerId).toBeTruthy();
            await game.screenshot('机器兄弟-第二次触发可跳过且不自动加点', testInfo);
            await game.selectInteractionOptionBy(
                (option: InteractionOption) => option.value?.kind === 'pass',
                '机器兄弟跳过第二次可选指示物',
            );
            await game.waitForNoInteraction(10000);
            const skippedState = await getMatchState(setup.matchId, setup.hostPage) as any;
            expect(skippedState.core.bases[0]?.minions.find((minion: { uid?: string }) => minion.uid === 'robobro-live')?.powerCounters).toBe(1);
            expect(skippedState.core.bases[0]?.minions.filter((minion: { controller?: string }) => minion.controller === '1')).toHaveLength(2);
            await game.screenshot('机器兄弟-跳过后保留原计数', testInfo);
        } finally {
            await cleanupTwoPlayerMatch(setup);
        }
    });

    test('隆布罗只在控制者回合且为唯一己方随从时降低基地临界点', async ({ page, game }, testInfo) => {
        test.setTimeout(90000);
        await page.setViewportSize({ width: 1440, height: 900 });
        await game.openTestGame('smashup', { skipInitialization: true }, 20000);
        await game.setupScene({
            gameId: 'smashup',
            currentPlayer: '0',
            phase: 'playCards',
            player0: {
                hand: [{ uid: 'rumbro-ally', defId: 'pirate_first_mate', type: 'minion', owner: '0' }],
                deck: [], discard: [], factions: ['action_heroes', 'pirates'],
                minionsPlayed: 0, minionLimit: 2, actionsPlayed: 0, actionLimit: 1,
            },
            player1: {
                hand: [], deck: [], discard: [], factions: ['ninjas', 'aliens'],
                minionsPlayed: 0, minionLimit: 1, actionsPlayed: 0, actionLimit: 1,
            },
            bases: [{
                defId: 'base_the_jungle',
                minions: [{ uid: 'rumbro-live', defId: 'action_heroes_rumbro', owner: '0', controller: '0', basePower: 5 }],
                ongoingActions: [],
            }],
        });

        await expect(page.getByTestId('su-base-breakpoint-token-0')).toContainText('/ 8');
        await game.screenshot('隆布罗-控制者回合且唯一己方随从时临界点减四', testInfo);
        await game.playCard('pirate_first_mate', { targetBaseIndex: 0 });
        await game.waitForNoInteraction(10000);
        await expect(page.getByTestId('su-base-breakpoint-token-0')).toContainText('/ 12');
        await game.screenshot('隆布罗-增加第二个己方随从后恢复基地临界点', testInfo);
    });

    test('战争兄弟天赋从真实基地选择降低另一座恰有一个己方随从的临界点', async ({ page, game }, testInfo) => {
        test.setTimeout(90000);
        await page.setViewportSize({ width: 1440, height: 900 });
        await game.openTestGame('smashup', { skipInitialization: true }, 20000);
        await game.setupScene({
            gameId: 'smashup',
            currentPlayer: '0',
            phase: 'playCards',
            player0: {
                hand: [], deck: [], discard: [], factions: ['action_heroes', 'pirates'],
                minionsPlayed: 0, minionLimit: 1, actionsPlayed: 0, actionLimit: 1,
            },
            player1: {
                hand: [], deck: [], discard: [], factions: ['ninjas', 'aliens'],
                minionsPlayed: 0, minionLimit: 1, actionsPlayed: 0, actionLimit: 1,
            },
            bases: [
                { defId: 'base_the_jungle', minions: [{ uid: 'warbro-live', defId: 'action_heroes_warbro', owner: '0', controller: '0', basePower: 5 }], ongoingActions: [] },
                { defId: 'base_tar_pits', minions: [{ uid: 'warbro-target', defId: 'pirate_first_mate', owner: '0', controller: '0', basePower: 2 }], ongoingActions: [] },
            ],
        });

        await page.locator('[data-minion-uid="warbro-live"]').click({ force: true });
        await game.waitForInteraction('action_heroes_warbro', 10000);
        await game.screenshot('战争兄弟-天赋列出唯一己方随从的另一基地', testInfo);
        await game.selectInteractionOptionBy(
            (option: InteractionOption) => option.value?.baseIndex === 1,
            '战争兄弟选择第二基地',
        );
        await game.waitForNoInteraction(10000);
        await expect(page.getByTestId('su-base-breakpoint-token-1')).toContainText('/ 13');
        await game.screenshot('战争兄弟-选择基地临界点降低三', testInfo);
    });

    test('慢动作攻击天赋在唯一己方随从基地即时降低临界点三', async ({ page, game }, testInfo) => {
        test.setTimeout(90000);
        await page.setViewportSize({ width: 1440, height: 900 });
        await game.openTestGame('smashup', { skipInitialization: true }, 20000);
        await game.setupScene({
            gameId: 'smashup',
            currentPlayer: '0',
            phase: 'playCards',
            player0: {
                hand: [], deck: [], discard: [], factions: ['action_heroes', 'pirates'],
                minionsPlayed: 0, minionLimit: 1, actionsPlayed: 0, actionLimit: 1,
            },
            player1: {
                hand: [], deck: [], discard: [], factions: ['ninjas', 'aliens'],
                minionsPlayed: 0, minionLimit: 1, actionsPlayed: 0, actionLimit: 1,
            },
            bases: [{
                defId: 'base_the_jungle',
                minions: [{ uid: 'slo-mo-hero', defId: 'action_heroes_commandbro', owner: '0', controller: '0', basePower: 5 }],
                ongoingActions: [{ uid: 'slo-mo-live', defId: 'action_heroes_slo_mo_attack', ownerId: '0' }],
            }],
        });

        await expect(page.getByTestId('su-base-breakpoint-token-0')).toContainText('/ 12');
        await game.screenshot('慢动作攻击-发动天赋前基地临界点十二', testInfo);
        await page.locator('[data-ongoing-uid="slo-mo-live"]').click({ force: true });
        await game.waitForNoInteraction(10000);
        await expect(page.getByTestId('su-base-breakpoint-token-0')).toContainText('/ 9');
        await game.screenshot('慢动作攻击-发动天赋后基地临界点降至九', testInfo);
    });
});
