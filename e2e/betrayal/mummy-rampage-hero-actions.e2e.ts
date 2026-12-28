import { expect, test } from '@playwright/test';
import type { BetrayalCore } from '../../src/games/betrayal/game';
import {
    assertNoFatalFrontendErrors,
    attachPageDiagnostics,
} from '../helpers/common';
import {
    getBetrayalSceneFigurePoint,
    createFirstScenarioHauntRuntimeCore,
    createFirstScenarioSurvivorEndgameCore,
    createFirstScenarioTraitorEndgameCore,
    initBetrayalContext,
    injectCore,
    saveScreenshot,
    setHarnessRandomQueue,
    waitForBetrayalPageReady,
    waitForPhysicalDiceSettled,
    warmBetrayalFrontend,
} from './betrayalTestHelpers';

const EVIDENCE_DIR = 'evidence/山屋惊魂-木乃伊英雄行动真实入口';
const STUDY_READY_SCREENSHOT = `${EVIDENCE_DIR}/01-寻找真名前.jpg`;
const STUDY_SUCCESS_SCREENSHOT = `${EVIDENCE_DIR}/02-寻找真名成功.jpg`;
const LEARN_READY_SCREENSHOT = `${EVIDENCE_DIR}/03-学习驱逐法术前.jpg`;
const LEARN_SUCCESS_SCREENSHOT = `${EVIDENCE_DIR}/04-学习驱逐法术成功.jpg`;
const BANISH_READY_SCREENSHOT = `${EVIDENCE_DIR}/05-驱逐木乃伊前.jpg`;
const BANISH_ENDING_SCREENSHOT = `${EVIDENCE_DIR}/06-驱逐成功英雄终局朗读.jpg`;
const BANISH_REPORT_SCREENSHOT = `${EVIDENCE_DIR}/07-驱逐成功英雄结果报告.jpg`;
const HUMAN_HERO_TEST_URL = '/play/betrayal?players=3&playerID=0&seat0=human&seat1=human&seat2=human';

type BetrayalTraitKey = keyof BetrayalCore['currentExplorer']['traits'];

const cloneExplorer = (explorer: BetrayalCore['currentExplorer']) => ({
    ...explorer,
    traits: { ...explorer.traits },
    traitTracks: Object.fromEntries(
        Object.entries(explorer.traitTracks).map(([trait, track]) => [
            trait,
            { ...track, values: [...track.values] },
        ]),
    ) as BetrayalCore['currentExplorer']['traitTracks'],
    inventory: explorer.inventory.map((card) => ({ ...card })),
});

const activateExplorer = (core: BetrayalCore, playerId: string): BetrayalCore => {
    const explorers = [core.currentExplorer, ...core.otherExplorers].map(cloneExplorer);
    const active = explorers.find((explorer) => explorer.playerId === playerId);
    if (!active) {
        throw new Error(`木乃伊横行英雄线 E2E 夹具缺少玩家 ${playerId}`);
    }
    core.currentPlayer = playerId;
    core.currentExplorer = active;
    core.otherExplorers = explorers.filter((explorer) => explorer.playerId !== playerId);
    core.activeRoomId = active.roomId;
    core.currentExplorerRoomId = active.roomId;
    core.currentExplorerTraits = { ...active.traits };
    core.currentExplorerInventory = active.inventory.map((card) => ({ ...card }));
    core.turnStartInventoryCardIds = active.inventory.map((card) => card.id);
    return core;
};

const syncCurrentExplorerProjection = (core: BetrayalCore): void => {
    core.activeRoomId = core.currentExplorer.roomId;
    core.currentExplorerRoomId = core.currentExplorer.roomId;
    core.currentExplorerTraits = { ...core.currentExplorer.traits };
    core.currentExplorerInventory = core.currentExplorer.inventory.map((card) => ({ ...card }));
    core.turnStartInventoryCardIds = core.currentExplorer.inventory.map((card) => card.id);
};

const setTraitTrack = (
    core: BetrayalCore,
    playerId: string,
    trait: BetrayalTraitKey,
    values: number[],
    position: number,
    startPosition = 0,
): void => {
    const explorer = [core.currentExplorer, ...core.otherExplorers]
        .find((candidate) => candidate.playerId === playerId);
    if (!explorer) {
        throw new Error(`木乃伊横行英雄线 E2E 夹具无法设置玩家 ${playerId} 的属性`);
    }
    explorer.traitTracks[trait] = {
        trackId: `mummy-hero-e2e-${playerId}-${trait}`,
        values: [...values],
        position,
        startPosition,
        criticalPosition: 0,
        skullPosition: -1,
        maxPosition: values.length - 1,
    };
    explorer.traits[trait] = values[position] ?? 0;
    if (core.currentExplorer.playerId === playerId) {
        core.currentExplorerTraits = { ...core.currentExplorer.traits };
    }
};

const dismissBlockingOverlays = (core: BetrayalCore): BetrayalCore => {
    core.latestDiscovery = null;
    core.latestDiscoveryOwnerPlayerId = null;
    core.pendingEventChoice = null;
    core.pendingDamageAllocation = null;
    core.recentRoll = null;
    core.activePlayerId = null;
    return core;
};

const createMummyHeroActionCore = (stage: 'study-name' | 'learn-banishment' | 'banish') => {
    let core = createFirstScenarioHauntRuntimeCore();
    const traitorId = core.scenarioRuntime.traitorPlayerId;
    const heroId = core.playerIds.find((playerId) => playerId !== traitorId);
    const mummyRuntime = core.scenarioRuntime.mummy;
    if (!heroId || !mummyRuntime) {
        throw new Error('木乃伊横行英雄线 E2E 夹具缺少英雄或木乃伊运行态');
    }
    core = activateExplorer(core, heroId);
    const sarcophagusRoomId = mummyRuntime.sarcophagusRoomId;
    const book = { id: 'omen-book', name: '书本', kind: 'omen' as const };
    core.currentExplorer = {
        ...core.currentExplorer,
        roomId: sarcophagusRoomId,
        inventory: [
            ...core.currentExplorer.inventory.filter((card) => card.id !== book.id && !card.id.startsWith(`${book.id}-`)),
            book,
        ],
    };
    core.otherExplorers = core.otherExplorers.map((explorer) => (
        explorer.playerId === traitorId ? { ...explorer, roomId: 'entrance-hall' } : explorer
    ));
    core.monsters = core.monsters.map((monster) => (
        monster.id === mummyRuntime.mummyMonsterId || monster.definitionId === 'mummy'
            ? { ...monster, roomId: sarcophagusRoomId }
            : monster
    ));
    core.scenarioRuntime.mummy = {
        ...mummyRuntime,
        girlRoomId: null,
        girlHolderPlayerId: null,
        girlHeldByMummy: false,
        knowledgeTokenCount: stage === 'study-name' ? 0 : stage === 'learn-banishment' ? 1 : 2,
        trueNameFound: stage !== 'study-name',
        banishmentSpellLearned: stage === 'banish',
    };
    core.usedCardIdsThisTurn = [];
    core.recommendedAction = 'use';
    setTraitTrack(core, heroId, 'knowledge', [4], 0);
    setTraitTrack(core, heroId, 'sanity', [6], 0);
    syncCurrentExplorerProjection(core);
    return {
        core: dismissBlockingOverlays(core),
        heroId,
        sarcophagusRoomId,
    };
};

const openBetrayalAsHero = async (page: Parameters<typeof injectCore>[0]): Promise<void> => {
    await page.goto(HUMAN_HERO_TEST_URL, { waitUntil: 'domcontentloaded' });
    await waitForBetrayalPageReady(page);
};

type MummyHeroState = {
    currentPlayer?: string;
    knowledgeTokenCount?: number;
    trueNameFound?: boolean;
    banishmentSpellLearned?: boolean;
    recentRollKind?: string | null;
    recentRollSourceTitle?: string | null;
    recentRollLatestLabel?: string | null;
    endgameOutcome?: string | null;
};

const readMummyHeroState = async (page: Parameters<typeof injectCore>[0]): Promise<MummyHeroState> =>
    page.evaluate(() => {
        const state = (window as typeof window & {
            __BG_TEST_HARNESS__?: {
                state?: {
                    get?: () => {
                        core?: {
                            currentPlayer?: string;
                            endgameResult?: { outcome?: string } | null;
                            recentRoll?: {
                                kind?: string;
                                sourceTitle?: string;
                                latestLabel?: string;
                            } | null;
                            scenarioRuntime?: {
                                mummy?: {
                                    knowledgeTokenCount?: number;
                                    trueNameFound?: boolean;
                                    banishmentSpellLearned?: boolean;
                                };
                            };
                        };
                    };
                };
            };
        }).__BG_TEST_HARNESS__?.state?.get?.();
        const core = state?.core;
        const mummy = core?.scenarioRuntime?.mummy;
        return {
            currentPlayer: core?.currentPlayer,
            knowledgeTokenCount: mummy?.knowledgeTokenCount,
            trueNameFound: mummy?.trueNameFound,
            banishmentSpellLearned: mummy?.banishmentSpellLearned,
            recentRollKind: core?.recentRoll?.kind ?? null,
            recentRollSourceTitle: core?.recentRoll?.sourceTitle ?? null,
            recentRollLatestLabel: core?.recentRoll?.latestLabel ?? null,
            endgameOutcome: core?.endgameResult?.outcome ?? null,
        };
    });

test.describe('山屋惊魂木乃伊横行英雄行动真实入口', () => {
    test('英雄用兔脚重投驱逐对抗后获胜', async ({ page, context }) => {
        test.setTimeout(120000);
        await initBetrayalContext(context);
        const fixture = createMummyHeroActionCore('banish');
        const rabbit = { id: 'rope', name: '兔脚', kind: 'item' as const };
        fixture.core.currentExplorer.inventory.push(rabbit);
        fixture.core.currentExplorerInventory.push({ ...rabbit });
        fixture.core.turnStartInventoryCardIds.push(rabbit.id);
        setTraitTrack(fixture.core, fixture.heroId, 'sanity', [3], 0);
        syncCurrentExplorerProjection(fixture.core);
        await page.setViewportSize({ width: 1600, height: 900 });
        await warmBetrayalFrontend(context);
        await openBetrayalAsHero(page);
        await injectCore(page, fixture.core);
        await setHarnessRandomQueue(page, [0.99, 0, 0, 0.99, 0, 0, 0, 0]);
        await page.getByTestId('betrayal-action-use').click();
        const roll = page.getByTestId('betrayal-recent-roll-panel');
        await expect(roll).toContainText('驱逐失败');
        await waitForPhysicalDiceSettled(roll);
        await page.getByTestId('betrayal-inventory-rope').click();
        await page.getByTestId('betrayal-house-dice-reroll-target-1').click();
        await setHarnessRandomQueue(page, [0.99]);
        await page.getByTestId('betrayal-roll-modifier-confirm').click();
        await expect.poll(() => readMummyHeroState(page)).toMatchObject({ endgameOutcome: 'survivors' });
        await saveScreenshot(page, 'temp/betrayal-p3-mummy-banish-rabbit.jpg');
    });

    test('英雄用兔脚重投真名检定后获得知识标记', async ({ page, context }) => {
        test.setTimeout(120000);
        await initBetrayalContext(context);
        const fixture = createMummyHeroActionCore('study-name');
        const rabbit = { id: 'rope', name: '兔脚', kind: 'item' as const };
        fixture.core.currentExplorer.inventory.push(rabbit);
        fixture.core.currentExplorerInventory.push({ ...rabbit });
        fixture.core.turnStartInventoryCardIds.push(rabbit.id);
        await page.setViewportSize({ width: 1600, height: 900 });
        await warmBetrayalFrontend(context);
        await openBetrayalAsHero(page);
        await injectCore(page, fixture.core);
        await setHarnessRandomQueue(page, [0.99, 0.99, 0, 0]);
        await page.getByTestId('betrayal-action-use').click();
        const roll = page.getByTestId('betrayal-recent-roll-panel');
        await expect(roll).toContainText('未取得知识标记');
        await waitForPhysicalDiceSettled(roll);
        await page.getByTestId('betrayal-inventory-rope').click();
        await page.getByTestId('betrayal-house-dice-reroll-target-2').click();
        await setHarnessRandomQueue(page, [0.99]);
        await page.getByTestId('betrayal-roll-modifier-confirm').click();
        await expect.poll(() => readMummyHeroState(page)).toMatchObject({ knowledgeTokenCount: 1, trueNameFound: true });
        await expect(roll).toContainText('取得第 1 枚知识标记');
        await saveScreenshot(page, 'temp/betrayal-p3-mummy-name-rabbit.jpg');
    });

    test('英雄可从真实牌桌入口寻找真名并取得第 1 枚知识标记', async ({ page, context }) => {
        test.setTimeout(120000);
        await initBetrayalContext(context);
        const diagnostics = attachPageDiagnostics(page, 'betrayal-mummy-rampage-hero-study-name');
        const fixture = createMummyHeroActionCore('study-name');

        await page.setViewportSize({ width: 1600, height: 900 });
        await warmBetrayalFrontend(context);
        await openBetrayalAsHero(page);
        await injectCore(page, fixture.core);
        await expect(page.getByTestId('betrayal-board')).toBeVisible({ timeout: 30000 });
        await expect.poll(() => readMummyHeroState(page)).toMatchObject({
            currentPlayer: fixture.heroId,
            knowledgeTokenCount: 0,
            trueNameFound: false,
        });
        await expect(page.getByTestId('betrayal-action-use')).toContainText('寻找木乃伊真名');
        await expect(page.getByTestId('betrayal-action-cue')).toContainText('点寻找真名');
        await saveScreenshot(page, STUDY_READY_SCREENSHOT);

        await setHarnessRandomQueue(page, [0.99, 0.99, 0.99, 0.99]);
        await page.getByTestId('betrayal-action-use').click();
        const rollPanel = page.getByTestId('betrayal-recent-roll-panel');
        await expect(rollPanel).toBeVisible();
        await expect(rollPanel).toContainText('寻找木乃伊真名');
        await expect(rollPanel).toContainText('取得第 1 枚知识标记');
        await waitForPhysicalDiceSettled(rollPanel);
        await expect(page.getByTestId('betrayal-room-latest-feedback')).toContainText('找到了木乃伊真名');
        await expect.poll(() => readMummyHeroState(page)).toMatchObject({
            knowledgeTokenCount: 1,
            trueNameFound: true,
            recentRollKind: 'hauntActionTraitCheck',
            recentRollSourceTitle: '寻找木乃伊真名',
            recentRollLatestLabel: '取得第 1 枚知识标记',
        });
        await saveScreenshot(page, STUDY_SUCCESS_SCREENSHOT);

        assertNoFatalFrontendErrors([{ label: 'betrayal-mummy-rampage-hero-study-name', diagnostics }]);
    });

    test('持书英雄可从真实牌桌入口学习驱逐法术并取得第 2 枚知识标记', async ({ page, context }) => {
        test.setTimeout(120000);
        await initBetrayalContext(context);
        const diagnostics = attachPageDiagnostics(page, 'betrayal-mummy-rampage-hero-learn-banishment');
        const fixture = createMummyHeroActionCore('learn-banishment');

        await page.setViewportSize({ width: 1600, height: 900 });
        await warmBetrayalFrontend(context);
        await openBetrayalAsHero(page);
        await injectCore(page, fixture.core);
        await expect(page.getByTestId('betrayal-board')).toBeVisible({ timeout: 30000 });
        await expect.poll(() => readMummyHeroState(page)).toMatchObject({
            currentPlayer: fixture.heroId,
            knowledgeTokenCount: 1,
            trueNameFound: true,
            banishmentSpellLearned: false,
        });
        await expect(page.getByTestId('betrayal-action-use')).toContainText('学习驱逐法术');
        await expect(page.getByTestId('betrayal-action-cue')).toContainText('点学习驱逐法术');
        await saveScreenshot(page, LEARN_READY_SCREENSHOT);

        await setHarnessRandomQueue(page, [0.99, 0.99, 0.99, 0.99]);
        await page.getByTestId('betrayal-action-use').click();
        const rollPanel = page.getByTestId('betrayal-recent-roll-panel');
        await expect(rollPanel).toBeVisible();
        await expect(rollPanel).toContainText('学习驱逐法术');
        await expect(rollPanel).toContainText('取得第 2 枚知识标记');
        await waitForPhysicalDiceSettled(rollPanel);
        await expect(page.getByTestId('betrayal-room-latest-feedback')).toContainText('学会驱逐木乃伊的法术');
        await expect.poll(() => readMummyHeroState(page)).toMatchObject({
            knowledgeTokenCount: 2,
            banishmentSpellLearned: true,
            recentRollKind: 'hauntActionTraitCheck',
            recentRollSourceTitle: '学习驱逐法术',
            recentRollLatestLabel: '取得第 2 枚知识标记',
        });
        await saveScreenshot(page, LEARN_SUCCESS_SCREENSHOT);

        assertNoFatalFrontendErrors([{ label: 'betrayal-mummy-rampage-hero-learn-banishment', diagnostics }]);
    });

    test('英雄可从真实牌桌入口驱逐木乃伊并进入英雄终局', async ({ page, context }) => {
        test.setTimeout(120000);
        await initBetrayalContext(context);
        const diagnostics = attachPageDiagnostics(page, 'betrayal-mummy-rampage-hero-banish');
        const fixture = createMummyHeroActionCore('banish');

        await page.setViewportSize({ width: 1600, height: 900 });
        await warmBetrayalFrontend(context);
        await openBetrayalAsHero(page);
        await injectCore(page, fixture.core);
        await expect(page.getByTestId('betrayal-board')).toBeVisible({ timeout: 30000 });
        await expect.poll(() => readMummyHeroState(page)).toMatchObject({
            currentPlayer: fixture.heroId,
            knowledgeTokenCount: 2,
            trueNameFound: true,
            banishmentSpellLearned: true,
        });
        await expect(page.getByTestId('betrayal-action-use')).toContainText('驱逐木乃伊');
        await expect(page.getByTestId('betrayal-action-cue')).toContainText('点驱逐木乃伊');
        await saveScreenshot(page, BANISH_READY_SCREENSHOT);

        await setHarnessRandomQueue(page, [
            0.99, 0.99, 0.99, 0.99, 0.99, 0.99,
            0.01, 0.01, 0.01, 0.01, 0.01,
        ]);
        await page.getByTestId('betrayal-action-use').click();
        await expect.poll(() => readMummyHeroState(page)).toMatchObject({
            endgameOutcome: 'survivors',
        });
        const exorciseRollReview = page.getByTestId('betrayal-exorcise-roll-review');
        await expect(exorciseRollReview).toBeVisible({ timeout: 30000 });
        const rollPanel = exorciseRollReview.getByTestId('betrayal-recent-roll-panel');
        await expect(rollPanel).toContainText('驱逐木乃伊');
        await expect(rollPanel).toContainText('神志对抗');
        await waitForPhysicalDiceSettled(rollPanel);
        await expect(page.getByTestId('betrayal-exorcise-roll-continue')).toContainText(/进入终局|查看终局|继续/);
        await page.getByTestId('betrayal-exorcise-roll-continue').click();
        const endgame = page.getByTestId('betrayal-endgame-screen');
        await expect(endgame).toBeVisible({ timeout: 30000 });
        await expect(endgame.getByTestId('betrayal-endgame-ending-narration')).toContainText('木乃伊犹如细砂随风飞散');
        await saveScreenshot(page, BANISH_ENDING_SCREENSHOT);
        await endgame.getByTestId('betrayal-endgame-ending-continue').click();
        await expect(endgame.getByTestId('betrayal-endgame-result-report')).toBeVisible();
        await saveScreenshot(page, BANISH_REPORT_SCREENSHOT);

        assertNoFatalFrontendErrors([{ label: 'betrayal-mummy-rampage-hero-banish', diagnostics }]);
    });
});

for (const inspect of [true, false]) test('木乃伊分支审图 · ' + (inspect ? '人物与怪物检视' : '英雄检定、重投及两种驱逐结果'), async ({ page, context }) => {
    test.setTimeout(600000);
    page.setDefaultTimeout(20000);
    await initBetrayalContext(context);
    await page.setViewportSize({ width: 1600, height: 900 });
    await warmBetrayalFrontend(context);
    await openBetrayalAsHero(page);
    const id = (s: string) => page.getByTestId('betrayal-' + s);
    const shot = (key: string) => saveScreenshot(page, 'evidence/manor-branches/' + (process.env.MANOR_AUDIT ?? 'current') + '/' + key + '.png', { waitMs: 550 });
    const visit = async (label: string, fn: () => Promise<void>) => {
        await test.step(label, async () => {
            try { await fn() } catch (e) {
                await shot('诊断-' + label);
                expect.soft(String(e).slice(0, 500), label).toBe('');
                await page.reload({ waitUntil: 'domcontentloaded' });
                await waitForBetrayalPageReady(page);
            }
        });
    };
    const ready = async (core: BetrayalCore) => {
        await injectCore(page, core);
        await expect(id('room-grid')).toHaveAttribute('data-map-resource-status', 'ready', { timeout: 30000 });
        await page.waitForTimeout(650);
    };
    if (inspect) {
        for (const kind of ['explorer', 'monster'] as const) await visit(kind, async () => {
            // Use the normal tracks and the tutorial's Book + Rabbit's Foot hand.
            const core = dismissBlockingOverlays(createFirstScenarioHauntRuntimeCore());
            const heroId = core.playerIds.find(id => id !== core.scenarioRuntime.traitorPlayerId)!;
            activateExplorer(core, heroId);
            core.currentExplorer.roomId = core.scenarioRuntime.mummy!.sarcophagusRoomId;
            core.currentExplorer.inventory = [
                { id: 'omen-book', name: '书本', kind: 'omen' },
                { id: 'rope', name: '兔脚', kind: 'item' },
            ];
            syncCurrentExplorerProjection(core);
            await ready(core);
            const figure = kind === 'monster' ? 'monster:' + core.scenarioRuntime.mummy!.mummyMonsterId : 'player:' + heroId;
            const target = page.locator('button[data-scene-figure-id="' + figure + '"]');
            await expect(target).toBeVisible({ timeout: 30000 });
            // Wait for the projected point to settle after switching floors.
            await expect.poll(async () => {
                const a = await getBetrayalSceneFigurePoint(target);
                await page.waitForTimeout(450);
                const b = await getBetrayalSceneFigurePoint(target);
                return Math.hypot(a.x - b.x, a.y - b.y);
            }, { timeout: 30000 }).toBeLessThan(1);
            const pt = await getBetrayalSceneFigurePoint(target);
            await page.mouse.click(pt.x, pt.y, { button: 'right' });
            await expect(id(kind + '-detail-close')).toBeVisible();
            await shot(kind === 'monster' ? '木乃伊情报' : '探索者详情');
            if (kind === 'explorer') {
                const items = page.locator('.field-items button');
                await items.first().click({ timeout: 10000 });
                await expect(page.locator('.field-reader .discovery-paper')).toHaveAttribute('data-loaded', 'true');
                await shot('持有物原牌');
                await items.last().click();
                await expect(items.last()).toHaveAttribute('aria-pressed', 'true');
                await expect(page.locator('.field-reader .discovery-paper')).toHaveAttribute('data-loaded', 'true');
                await page.locator('.field-reader').click();
                await expect(items.last()).toHaveAttribute('aria-pressed', 'false');
                await expect(items.first()).toHaveAttribute('aria-pressed', 'false');
            }
            await id(kind + '-detail-close').click();
        });
        return;
    }
    for (const stage of ['study-name', 'learn-banishment', 'banish'] as const) {
        for (const win of [false, true]) await visit(stage + win, async () => {
            const fixture = createMummyHeroActionCore(stage);
            const { core } = fixture;
            if (!win) {
                const rabbit = { id: 'rope', name: '兔脚', kind: 'item' as const };
                core.currentExplorer.inventory.push(rabbit);
                core.currentExplorerInventory.push({ ...rabbit });
                core.turnStartInventoryCardIds.push('rope');
            }
            await ready(core);
            const roll = stage === 'banish' ? [...Array(6).fill(win ? .99 : 0), ...Array(5).fill(win ? 0 : .99)] : Array(4).fill(win ? .99 : 0);
            await setHarnessRandomQueue(page, roll);
            await id('action-use').click();
            await waitForPhysicalDiceSettled(id('recent-roll-panel'));
            const label = ({ 'study-name': '真名', 'learn-banishment': '驱逐法术', 'banish': '驱逐对抗' })[stage];
            await shot(label + (win ? '成功' : '失败'));
            if (!win && stage === 'study-name') {
                await id('inventory-rope').click();
                await id('house-dice-reroll-target-1').click();
                await expect(id('roll-modifier-confirm')).toBeVisible();
                await shot('兔脚重投');
                await id('roll-modifier-cancel').click();
            }
            if (win && stage === 'banish') {
                await id('exorcise-roll-continue').click();
                await expect(id('endgame-ending-continue')).toBeVisible();
                await shot('英雄结局');
                await id('endgame-ending-continue').click();
                await expect(id('endgame-result-report')).toBeVisible();
                await shot('英雄胜利');
            }
        });
    }
});

test('木乃伊终局审图 · 双方结局与复盘', async ({ page, context }) => {
    test.setTimeout(240000);
    await initBetrayalContext(context);
    await page.setViewportSize({ width: 1600, height: 900 });
    await openBetrayalAsHero(page);
    const shot = async (key: string) => {
        if (!key.endsWith('旁白')) {
            const card = page.locator('.house-dossier .discovery-paper');
            await expect(card).toHaveAttribute('data-loaded', 'true');
            await card.evaluate(el => Promise.all(el.getAnimations().map(animation => animation.finished)).then(() => undefined));
        }
        await saveScreenshot(page, 'evidence/manor-branches/' + (process.env.MANOR_AUDIT ?? 'current') + '/' + key + '.png', { waitMs: 800 });
    };
    const id = (name: string) => page.getByTestId('betrayal-endgame-' + name);
    for (const [outcome, make] of [['胜利', createFirstScenarioSurvivorEndgameCore], ['失败', createFirstScenarioTraitorEndgameCore]] as const) {
        await injectCore(page, make());
        const review = page.getByTestId('betrayal-exorcise-roll-continue');
        await expect(review.or(id('ending-continue'))).toBeVisible({ timeout: 45000 });
        if (await review.isVisible()) await review.click();
        await expect(id('ending-continue')).toBeVisible({ timeout: 30000 });
        await shot(outcome + '旁白');
        await id('ending-continue').click();
        await expect(id('outcome')).toHaveText(outcome);
        await shot(outcome);
        const report = id('result-report');
        const roster = report.locator('nav button');
        await roster.last().click();
        await expect(roster.last()).toHaveAttribute('aria-pressed', 'true');
        await shot(outcome + '队友');
        await page.getByTestId('endgame-overlay-collapse').click();
        await page.getByTestId('endgame-overlay-expand').click();
        await expect(report).toBeVisible();
        await id('logs').click();
        await expect(id('ending-continue')).toBeVisible();
    }
});
