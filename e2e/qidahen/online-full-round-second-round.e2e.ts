import { getMatchState, patchMatchState } from '../helpers/state-injection';
import { performWheelStep, finishTurn } from './onlineTurnSteps';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import type { Browser, BrowserContext, Page, TestInfo } from '@playwright/test';
import { expect, test } from '../framework';
import { getEvidenceScreenshotPath } from '../framework/evidenceScreenshots';
import {
    assertNoFatalFrontendErrors,
    attachPageDiagnostics,
    ensureGameServerAvailable,
    getGameServerBaseURL,
    initContext,
    joinMatchViaAPI,
    seedMatchCredentials,
} from '../helpers/common';
import { QIDAHEN_IN_MATCH_SCENARIO_VOTE_FIELD } from '../../src/games/qidahen/roomSetup';
import { QIDAHEN_PENDING_TARGET_INTERACTION_SOURCE_ID } from '../../src/games/qidahen/domain/interactionSources';
import { getQidahenWheelRecruitTrainChoices } from '../../src/games/qidahen/domain/wheelRecruitTrain';
import { getQidahenRecruitTrainMapInput } from '../../src/games/qidahen/ui/recruitTrainMapInput';
import type { QidahenCore } from '../../src/games/qidahen/domain/types';
import { QIDAHEN_RUNTIME_REGION_BY_ID } from '../../src/games/qidahen/ui/mapGraph';
import { QIDAHEN_MAP_HEIGHT, QIDAHEN_MAP_WIDTH } from '../../src/games/qidahen/ui/mapRegions';
import { campaignPoint, payRaidCards as paySelectedAction } from './raidTestHelpers';

type PlayerPage = {
    context: BrowserContext;
    page: Page;
    playerId: string;
};

const MAP_REGION_POINTS = {
    songjin: { x: 0.6522, y: 0.5913 },
    shanhaiguan: { x: 0.4292, y: 0.6181 },
    jinzhou: { x: 0.4957, y: 0.5342 },
} as const;

async function captureEvidence(
    page: Page,
    testInfo: TestInfo,
    filename: string,
): Promise<string> {
    const screenshotPath = getEvidenceScreenshotPath(testInfo, filename, {
        subdir: 'qidahen/online-full-round-second-round',
        filename,
    });
    mkdirSync(dirname(screenshotPath), { recursive: true });
    await page.screenshot({
        path: screenshotPath,
        fullPage: false,
        animations: 'disabled',
    });
    return screenshotPath;
}

async function createQidahenPlayerContext(
    browser: Browser,
    baseURL: string | undefined,
    storageKey: string,
): Promise<PlayerPage> {
    const context = await browser.newContext({ baseURL });
    await initContext(context, {
        storageKey,
        skipImageGate: true,
    });
    const page = await context.newPage();
    await page.setViewportSize({ width: 1920, height: 1080 });
    return { context, page, playerId: storageKey };
}

async function createQidahenMatchViaApi(hostPage: Page): Promise<{ matchId: string; ownerGuestId: string }> {
    const gameServerBaseURL = getGameServerBaseURL();
    const guestId = `qidahen-full-round-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const response = await hostPage.request.post(`${gameServerBaseURL}/games/qidahen/create`, {
        data: {
            numPlayers: 3,
            setupData: {
                guestId,
                [QIDAHEN_IN_MATCH_SCENARIO_VOTE_FIELD]: 'enabled',
            },
        },
    });
    if (!response.ok()) {
        throw new Error(`七大恨建房失败: ${response.status()}`);
    }
    const payload = (await response.json().catch(() => null)) as { matchID?: string } | null;
    if (!payload?.matchID) {
        throw new Error('七大恨建房响应缺少 matchID');
    }
    return { matchId: payload.matchID, ownerGuestId: guestId };
}

async function joinSeat(
    page: Page,
    context: BrowserContext,
    matchId: string,
    playerId: string,
    playerName: string,
    guestId: string,
): Promise<void> {
    const credentials = await joinMatchViaAPI(page, 'qidahen', matchId, playerId, playerName, guestId);
    if (!credentials) {
        throw new Error(`席位 ${playerId} 加入失败`);
    }
    await seedMatchCredentials(context, 'qidahen', matchId, playerId, credentials);
    await page.goto(`/play/qidahen/match/${matchId}?playerID=${playerId}`, {
        waitUntil: 'domcontentloaded',
    });
}

async function claimSeat(
    page: Page,
    context: BrowserContext,
    matchId: string,
    playerId: string,
    playerName: string,
    guestId: string,
): Promise<void> {
    const gameServerBaseURL = getGameServerBaseURL();
    const response = await page.request.post(`${gameServerBaseURL}/games/qidahen/${matchId}/claim-seat`, {
        data: {
            playerID: playerId,
            playerName,
            guestId,
        },
    });
    if (!response.ok()) {
        throw new Error(`席位 ${playerId} 认领失败: ${response.status()}`);
    }
    const payload = (await response.json().catch(() => null)) as { playerCredentials?: string } | null;
    if (!payload?.playerCredentials) {
        throw new Error(`席位 ${playerId} 认领后缺少 playerCredentials`);
    }
    await seedMatchCredentials(context, 'qidahen', matchId, playerId, payload.playerCredentials);
    await page.goto(`/play/qidahen/match/${matchId}?playerID=${playerId}`, {
        waitUntil: 'domcontentloaded',
    });
}

async function waitForScenarioVoteScreen(page: Page): Promise<void> {
    await expect(page.getByTestId('qidahen-board')).toBeVisible({ timeout: 30000 });
    await expect(page.getByTestId('qidahen-faction-selection-screen')).toBeVisible({ timeout: 30000 });
    await expect(page.getByTestId('qidahen-action-wheel')).toHaveCount(0);
    const overlay = page.getByTestId('qidahen-scenario-vote-screen');
    await expect(overlay).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('qidahen-scenario-vote-option-dingmao-rebellion-1627')).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('qidahen-scenario-vote-option-dingmao-rebellion-1627')).toBeDisabled({ timeout: 15000 });
    await expect(page.getByTestId('qidahen-scenario-vote-locked-dingmao-rebellion-1627')).toContainText('当前 3 人房不可投', { timeout: 15000 });
}

async function waitForInMatchSetupOverlay(page: Page): Promise<void> {
    await expect(page.getByTestId('qidahen-board')).toBeVisible({ timeout: 30000 });
    await expect(page.getByTestId('qidahen-inmatch-setup-overlay')).toBeVisible({ timeout: 30000 });
}

async function waitForFactionSelectionScreen(page: Page): Promise<void> {
    await expect(page.getByTestId('qidahen-faction-selection-screen')).toBeVisible({ timeout: 30000 });
}

async function selectFaction(page: Page, factionId: 'ming' | 'mongol' | 'jin'): Promise<void> {
    await page.getByTestId(`qidahen-faction-option-${factionId}`).click();
    await page.getByTestId('qidahen-faction-selection-confirm').click();
}

async function waitForActionWindow(page: Page, factionId: 'ming' | 'mongol' | 'jin'): Promise<void> {
    await expect(page.getByTestId('qidahen-board')).toBeVisible({ timeout: 30000 });
    await expect(page.getByTestId('qidahen-action-wheel')).toBeVisible({ timeout: 30000 });
    await expect(page.getByTestId(`qidahen-player-${factionId}`)).toHaveAttribute('data-current', 'true', { timeout: 30000 });
    await expect(page.getByTestId('qidahen-turn-banner')).toHaveCount(0);
}

async function expectViewerPrivateHand(page: Page, factionName: '大明' | '蒙古' | '后金'): Promise<void> {
    await expect(page.getByTestId('qidahen-draw-pile')).toContainText(`${factionName}抽牌`, { timeout: 15000 });
    await expect(page.getByTestId('qidahen-discard-pile')).toContainText(`${factionName}弃牌`, { timeout: 15000 });
    for (const otherFactionName of ['大明', '蒙古', '后金'] as const) {
        if (otherFactionName === factionName) {
            continue;
        }
        await expect(page.getByTestId('qidahen-bottom-dock')).not.toContainText(`${otherFactionName}抽牌`);
        await expect(page.getByTestId('qidahen-bottom-dock')).not.toContainText(`${otherFactionName}弃牌`);
    }
}

async function hostPickScenario(page: Page, scenarioId: 'post-sarhu-1619' | 'shanhaiguan-1622'): Promise<void> {
    await page.getByTestId(`qidahen-scenario-vote-option-${scenarioId}`).click();
    await page.getByTestId('qidahen-scenario-vote-confirm').click();
}

async function resolveMingSetup(hostPage: Page): Promise<void> {
    await hostPage.getByTestId('qidahen-inmatch-setup-character-option-shanhaiguan-1622:ming:character:0-ming-xiong-tingbi').click();
    await hostPage.getByTestId('qidahen-inmatch-setup-character-confirm-shanhaiguan-1622:ming:character:0').click();
    await hostPage.getByTestId('qidahen-inmatch-setup-armament-option-shanhaiguan-1622:ming:armament:0-artillery-tech').click();
    await hostPage.getByTestId('qidahen-inmatch-setup-armament-confirm-shanhaiguan-1622:ming:armament:0').click();
    await hostPage.getByTestId('qidahen-inmatch-setup-armament-option-shanhaiguan-1622:ming:armament:1-long-barreled-musket').click();
    await hostPage.getByTestId('qidahen-inmatch-setup-armament-confirm-shanhaiguan-1622:ming:armament:1').click();
}

async function resolveJinSetup(jinPage: Page): Promise<void> {
    await jinPage.getByTestId('qidahen-inmatch-setup-character-option-shanhaiguan-1622:jin:character:0-jin-fan-wencheng').click();
    await jinPage.getByTestId('qidahen-inmatch-setup-character-confirm-shanhaiguan-1622:jin:character:0').click();
    await jinPage.getByTestId('qidahen-inmatch-setup-character-option-shanhaiguan-1622:jin:character:1-jin-manggultai').click();
    await jinPage.getByTestId('qidahen-inmatch-setup-character-confirm-shanhaiguan-1622:jin:character:1').click();
}

async function clickMapRegion(
    page: Page,
    regionId: keyof typeof MAP_REGION_POINTS,
): Promise<void> {
    const region = regionId === 'jinzhou' ? QIDAHEN_RUNTIME_REGION_BY_ID.get(regionId) : undefined;
    const point = region?.center
        ? { x: region.center.x / QIDAHEN_MAP_WIDTH, y: region.center.y / QIDAHEN_MAP_HEIGHT }
        : MAP_REGION_POINTS[regionId];
    const canvas = page.getByTestId('qidahen-map-hitmap-canvas');
    await expect(canvas).toBeVisible({ timeout: 15000 });
    const box = await canvas.boundingBox();
    expect(box, '地图点击区域应存在').not.toBeNull();
    const x = box!.x + box!.width * point.x;
    const y = box!.y + box!.height * point.y;
    const hit = await page.evaluate(({ x: hitX, y: hitY }) => {
        const element = document.elementFromPoint(hitX, hitY);
        const state = (window as any).__BG_TEST_HARNESS__?.state?.get?.();
        const current = state?.sys?.interaction?.current;
        return {
            tag: element?.tagName, testId: element?.getAttribute('data-testid'),
            phase: state?.core?.turnPhase, player: state?.core?.currentPlayer,
            interaction: current && { playerId: current.playerId, sourceId: current.data?.sourceId,
                options: current.data?.options?.map((option: { id: string }) => option.id) },
        };
    }, { x, y });
    console.log('[QIDAHEN_MAP_CLICK]', JSON.stringify({ regionId, x, y, hit }));
    await page.mouse.click(x, y);
}

async function clickGuidedMapTarget(page: Page, targetRegionId: string): Promise<void> {
    const guideHitTarget = page.getByTestId(`qidahen-map-guide-hit-target-${targetRegionId}`);
    if (await guideHitTarget.count()) {
        await guideHitTarget.click();
        return;
    }
    await page.evaluate((guidedTargetRegionId) => {
        const canvas = document.querySelector<HTMLCanvasElement>('[data-testid="qidahen-map-hitmap-canvas"]');
        const targetCircle = document.querySelector<SVGCircleElement>(`[data-testid="qidahen-map-guide-route-${guidedTargetRegionId}"] circle`);
        if (!canvas || !targetCircle) {
            throw new Error(`missing guided map target for ${guidedTargetRegionId}`);
        }
        const circleRect = targetCircle.getBoundingClientRect();
        const clientX = circleRect.left + circleRect.width / 2;
        const clientY = circleRect.top + circleRect.height / 2;
        const init: PointerEventInit = {
            clientX,
            clientY,
            pointerId: 1,
            pointerType: 'mouse',
            button: 0,
            buttons: 1,
            bubbles: true,
            cancelable: true,
        };
        canvas.dispatchEvent(new PointerEvent('pointermove', init));
        canvas.dispatchEvent(new PointerEvent('pointerdown', init));
        canvas.dispatchEvent(new PointerEvent('pointerleave', init));
    }, targetRegionId);
}

async function dumpVisibleActionIds(page: Page): Promise<string[]> {
    return page.locator('[data-testid^="qidahen-action-"]').evaluateAll((elements) => (
        elements
            .map((element) => element.getAttribute('data-testid'))
            .filter((value): value is string => Boolean(value))
    ));
}

async function selectVisibleRaidRegion(page: Page, field: 'lockedSourceRegionId' | 'currentTargetRegionId'): Promise<string> {
    const overlay = page.getByTestId('qidahen-map-region-mask-overlay');
    await expect(overlay).toHaveAttribute('data-qidahen-candidate-region-ids', /.+/, { timeout: 15000 });
    const candidateIds = (await overlay.getAttribute('data-qidahen-candidate-region-ids'))!.split('|');
    const orderedIds = process.env.PW_QIDAHEN_SEALED === 'true' && field === 'currentTargetRegionId'
        ? candidateIds.filter(id => ['city-region-21','city-region-26'].includes(id)) : candidateIds;
    const candidates = await Promise.all(orderedIds.map(async id => ({
        id, ...await campaignPoint(page, id),
    })));
    const target = await page.evaluate(items => items.find(({ x, y }) => (
        x >= 0 && y >= 0 && x < innerWidth && y < innerHeight
        && document.elementFromPoint(x, y)?.getAttribute('data-testid') === 'qidahen-map-hitmap-canvas'
    )), candidates);
    expect(target, `突袭应有屏幕内可点击的合法地区，候选: ${candidateIds.join(', ')}`).toBeTruthy();
    await page.mouse.click(target!.x, target!.y);
    await expect.poll(async () => page.evaluate(key => (window as any).__BG_TEST_HARNESS__.state.get().core.regionFocusState[key], field),
        { timeout: 15000, message: `等待设置 ${field}: ${target!.id}` }).toBe(target!.id);
    return target!.id;
}

async function exerciseSealedCards(matchId: string, attacker: Page, opponents: Page[], info: TestInfo) {
    const state = await getMatchState(matchId,attacker);
    const core = state.core as QidahenCore;
    const pending = core.pendingTargetAction!;
    expect(pending.battleStep).toBe('defender-declaration');
    const defenderFaction = pending.defenderFactionId;
    if (defenderFaction === 'neutral') throw new Error('双暗置用例必须由玩家防守');
    const defender = opponents[Number(core.factions[defenderFaction].playerId) - 1];
    const cards = core.handCards.map(c=>({...c}));
    for (const faction of ['ming',defenderFaction] as const) {
        const card = cards.find(c=>c.faction===faction);
        if (!card) throw new Error(faction + '没有可替换手牌');
        const attack = faction === 'ming';
        Object.assign(card, {id:'sealed-'+faction, status:'payable', cardKind:'tactic', armamentId:null,
            label:attack?'骑兵冲锋':'拒马', rulesSummary:attack?'野战时才能使用，每个骑兵部队掷骰点数 +2。':'野战防守',
            cardDefId:attack?'qidahen-atlas05-1618-cavalry-charge':'qidahen-atlas05-1636-cheval-de-frise',
            previewRef:{type:'atlas',atlasId:'qidahen:atlas05-ordinary-hand-preview',index:attack?18:36}});
    }
    await patchMatchState(matchId,{core:{handCards:cards},sys:{matchId,turnOrder:core.playerIds,
        currentPlayerIndex:core.playerIds.indexOf(core.currentPlayer)}},attacker);
    await defender.getByTestId('qidahen-resolve-pending-action-defender-fight').click();
    const seal = async (seat:Page,faction:string) => {
        await expect(seat.getByTestId('qidahen-tactic-order')).toBeVisible();
        await seat.getByTestId('qidahen-hand-card-sealed-'+faction).click();
        await seat.getByTestId('qidahen-confirm-tactic-card').click();
        await expect(seat.getByTestId('qidahen-tactic-order')).toContainText('己方暗牌');
    };
    await seal(defender,defenderFaction);
    await expect(attacker.getByTestId('qidahen-hand-card-sealed-'+defenderFaction)).toHaveCount(0);
    await seal(attacker,'ming');
    await captureEvidence(attacker,info,'七大恨-双方暗置.png');
    await attacker.getByTestId('qidahen-resolve-pending-action-tactic-reveal').click();
    await expect(attacker.getByTestId('qidahen-tactic-order')).toContainText('等待对方决定');
    await defender.getByTestId('qidahen-resolve-pending-action-tactic-conceal').click();
    await expect(attacker.getByTestId('qidahen-tactic-order')).toHaveCount(0);
}

async function resolvePendingBattleByDefault(page: Page, opponents: Page[]): Promise<void> {
    await logHostPendingState(page, 'before-resolve-battle');
    // 应战、暗置、选兵、承伤与撤退是不同席位的连续请求，不能以按钮已出现代替部署完成。
    await expect.poll(async () => {
        if (!await page.evaluate(() => (window as any).__BG_TEST_HARNESS__.state.get().core.pendingTargetAction)) return true;
        for (const seat of [page, ...opponents]) {
            const current = await seat.evaluate(() => {
                const state = (window as any).__BG_TEST_HARNESS__.state.get();
                return { pending: state.core.pendingTargetAction, request: state.sys.interaction?.current, revision: state.sys.revision };
            });
            if (!current.pending || current.request?.data?.sourceId !== QIDAHEN_PENDING_TARGET_INTERACTION_SOURCE_ID) continue;
            const options = current.request.data.options.map((option: { id: string }) => option.id) as string[];
            const choiceId = ['defender-fight', 'tactic-pass', 'tactic-conceal', 'fight', 'rear-guard']
                .find(id => options.includes(id)) ?? options.find(id => id.startsWith('absorb-'));
            expect(choiceId, `战斗请求应有可由默认流程操作的选项：${options.join(', ')}`).toBeTruthy();
            const button = seat.getByTestId(choiceId === 'fight' || choiceId === 'rear-guard'
                ? 'qidahen-resolve-pending-action' : `qidahen-resolve-pending-action-${choiceId}`);
            console.log('[QIDAHEN_BATTLE_REQUEST]', JSON.stringify({ step: current.pending.battleStep, choiceId, actor: current.request.playerId }));
            // 掷骰与损伤演出完成后才显示下一请求；沿用战斗分支用例的演出预算。
            await expect(button).toBeVisible({ timeout: 40000 });
            if (choiceId === 'fight' && !(await button.isEnabled())) {
                const troop = seat.locator('[data-testid^="qidahen-map-token-"][data-pending-committed-selectable="true"]').first();
                await expect(troop).toBeVisible({ timeout: 15000 });
                await troop.click({ timeout: 15000 });
                await expect(troop).toHaveAttribute('data-pending-committed-selected', 'true', { timeout: 15000 });
            }
            await expect(button).toBeEnabled({ timeout: 15000 });
            console.log('[QIDAHEN_BATTLE_CHOICE]', JSON.stringify({ step: current.pending.battleStep, choiceId, actor: current.request.playerId }));
            await button.click({ timeout: 15000 });
            await expect.poll(() => seat.evaluate(() => (window as any).__BG_TEST_HARNESS__.state.get().sys.revision), { timeout: 15000 })
                .not.toBe(current.revision);
            const revision = await seat.evaluate(() => (window as any).__BG_TEST_HARNESS__.state.get().sys.revision) as number;
            await expect.poll(async () => (await Promise.all([page, ...opponents].map(viewer => viewer.evaluate(() =>
                (window as any).__BG_TEST_HARNESS__.state.get().sys.revision)))).every(value => value >= revision), { timeout: 15000 })
                .toBe(true);
            return false;
        }
        return false;
    }, { timeout: 120000, message: '三席通过正式战斗请求完成部署、承伤和撤退' }).toBe(true);
    await expect(page.getByTestId('qidahen-raid-intent')).toHaveCount(0, { timeout: 15000 });
}

async function resolvePostBattleByDefault(page: Page): Promise<void> {
    await page.getByTestId('qidahen-post-battle-mode-occupy').click();
    await page.getByTestId('qidahen-post-battle-choice-occupy').click();
    await page.getByTestId('qidahen-post-battle-confirm').click();
}

async function openUpgradeArmamentPaymentFlow(
    page: Page,
    options?: { selectSongjin?: boolean },
): Promise<string> {
    if (options?.selectSongjin) {
        await clickMapRegion(page, 'songjin');
    }
    await performWheelStep(page, 'move-1-free');
    const core = await page.evaluate(() => (window as any).__BG_TEST_HARNESS__.state.get().core) as QidahenCore;
    const factionId = Object.values(core.factions).find(faction => faction.playerId === core.currentPlayer)?.id;
    const source = core.handCards.find(card => card.faction === factionId && card.cardKind === 'armament' && card.armamentId && card.status !== 'disabled');
    expect(source, '当前行动方须有可使用的军备手牌').toBeTruthy();
    await page.getByTestId(`qidahen-hand-card-${source!.id}`).click();
    await expect(page.getByTestId('qidahen-action-payment-panel')).toBeVisible({ timeout: 15000 });
    return source!.id;
}

async function payUpgradeArmament(page: Page, sourceId: string): Promise<void> {
    const core = await page.evaluate(() => (window as any).__BG_TEST_HARNESS__.state.get().core) as QidahenCore;
    const factionId = Object.values(core.factions).find(faction => faction.playerId === core.currentPlayer)?.id;
    const discardId = core.handCards.find(card => card.faction === factionId && card.id !== sourceId && card.status !== 'disabled')?.id;
    expect(discardId, '军备行动须有另一张手牌用于支付').toBeTruthy();
    const candidate = page.getByTestId(`qidahen-hand-card-${discardId!}`);
    await expect(candidate).toBeVisible({ timeout: 15000 });
    await candidate.click({ timeout: 15000 });
    const confirm = page.getByTestId('qidahen-action-payment-confirm');
    await expect(confirm).toBeEnabled();
    await confirm.click();
}

async function performKhanEdictTurn(page: Page): Promise<void> {
    await performWheelStep(page, 'move-1-free');
    const actionIds = await dumpVisibleActionIds(page);
    const actionButton = page.getByTestId('qidahen-action-khan-edict');
    await expect(actionButton, `蒙古行动按钮缺失，当前可见动作: ${actionIds.join(', ')}`).toBeVisible({ timeout: 15000 });
    await actionButton.click();
    await expect(page.getByTestId('qidahen-action-payment-panel')).toBeVisible({ timeout: 15000 });
    await paySelectedAction(page, 1);
    await expect(page.getByTestId('qidahen-khan-edict-selection')).toBeVisible({ timeout: 15000 });
    await page.getByTestId('qidahen-khan-edict-choice-recruit-train').click();
    await page.getByTestId('qidahen-wheel-recruit-train-choice-action%3Arecruit').click();
    await expect.poll(async () => page.evaluate(() =>
        (window as any).__BG_TEST_HARNESS__.state.get().core.wheelRecruitTrainProgress?.phase,
    ), { timeout: 15000 }).toBe('choose-recruit-target');
    const core = await page.evaluate(() => (window as any).__BG_TEST_HARNESS__.state.get().core) as QidahenCore;
    const target = getQidahenWheelRecruitTrainChoices(core).find(choice => choice.kind === 'recruit-target' && choice.regionId);
    expect(target?.regionId, '征兵应有合法本土目标').toBeTruthy();
    const point = await campaignPoint(page,target!.regionId!);
    await page.mouse.click(point.x,point.y);
    const kind = page.getByTestId('qidahen-wheel-recruit-train-choice-kind%3Acavalry');
    await expect(kind).toBeVisible({timeout:15000});
    await kind.click();
    await expect.poll(() => page.evaluate(() => (window as any).__BG_TEST_HARNESS__.state.get().core.wheelRecruitTrainProgress?.phase), {timeout:15000})
        .toMatch(/^(choose-action|replace-recruit)$/);
    const recruitState = await page.evaluate(() => (window as any).__BG_TEST_HARNESS__.state.get().core) as QidahenCore;
    if (recruitState.wheelRecruitTrainProgress?.phase === 'replace-recruit') {
        const candidates = getQidahenRecruitTrainMapInput(recruitState).tokenIds;
        let tokenId: string | undefined;
        for (const candidate of candidates) {
            if (await page.getByTestId(`qidahen-map-token-${candidate}`).isVisible()) {
                tokenId = candidate;
                break;
            }
        }
        expect(tokenId, '库存耗尽时应能在地图上选择一枚合法兵牌返还').toBeTruthy();
        await page.getByTestId(`qidahen-map-token-${tokenId!}`).click();
        const expanded = page.getByTestId('qidahen-army-region-magnify');
        await expect(expanded.or(page.getByTestId('qidahen-wheel-recruit-train-choice-finish'))).toBeVisible({timeout:15000});
        if (await expanded.isVisible()) await expanded.getByTestId(`qidahen-map-token-${tokenId!}`).click();
    }
    await expect.poll(()=>page.evaluate(()=>(window as any).__BG_TEST_HARNESS__.state.get().core.wheelRecruitTrainProgress?.actionsCompleted)).toBe(1);
    await page.getByTestId('qidahen-wheel-recruit-train-choice-finish').click();
    await finishTurn(page);
}

async function logVisibleHostActions(page: Page, label: string): Promise<void> {
    const actions = await page.locator('[data-testid^="qidahen-action-"]').evaluateAll((elements) => (
        elements
            .map((element) => ({
                testId: element.getAttribute('data-testid'),
                text: (element.textContent ?? '').trim(),
                disabled: element.getAttribute('disabled') != null || element.getAttribute('aria-disabled') === 'true',
            }))
            .filter((entry) => entry.testId?.startsWith('qidahen-action-'))
    ));
    console.log(`[QIDAHEN_HOST_ACTIONS:${label}]`, JSON.stringify(actions));
}

async function logHostPendingState(page: Page, label: string): Promise<void> {
    const snapshot = await page.evaluate(() => {
        const state = (window as Window & {
            __BG_TEST_HARNESS__?: {
                state?: {
                    get?: () => any;
                };
            };
        }).__BG_TEST_HARNESS__?.state?.get?.() ?? null;
        if (!state) {
            return null;
        }
        return {
            currentPlayer: state.core?.currentPlayer ?? null,
            turnPhase: state.core?.turnPhase ?? null,
            selectedRegionId: state.core?.selectedRegionId ?? null,
            pendingTargetAction: state.core?.pendingTargetAction
                ? {
                    actionId: state.core.pendingTargetAction.actionId,
                    title: state.core.pendingTargetAction.title,
                    sourceRegionId: state.core.pendingTargetAction.sourceRegionId,
                    targetRegionId: state.core.pendingTargetAction.targetRegionId,
                    targetRuntimeRegionId: state.core.pendingTargetAction.targetRuntimeRegionId,
                }
                : null,
            postBattleSelection: state.core?.postBattleSelection
                ? {
                    title: state.core.postBattleSelection.title,
                    targetRuntimeRegionId: state.core.postBattleSelection.targetRuntimeRegionId,
                    choiceIds: Array.isArray(state.core.postBattleSelection.choices)
                        ? state.core.postBattleSelection.choices.map((choice: { id: string }) => choice.id)
                        : [],
                }
                : null,
            interactionSourceId: state.sys?.interaction?.current?.data?.sourceId ?? null,
        };
    });
    console.log(`[QIDAHEN_HOST_PENDING:${label}]`, JSON.stringify(snapshot));
}

test.describe('七大恨联机完整首轮到第二回合开始', () => {
    test('真实联机 match 从房主局内选择剧本走到第二回合开始', async ({ browser }, testInfo) => {
        // 三席入场、完整首轮及第二轮战斗共用总预算；每步的响应时限保持独立。
        test.setTimeout(600000);
        const baseURL = testInfo.project.use.baseURL as string | undefined;
        const host = await createQidahenPlayerContext(browser, baseURL, '__qidahen_full_round_host__');
        const mongol = await createQidahenPlayerContext(browser, baseURL, '__qidahen_full_round_mongol__');
        const jin = await createQidahenPlayerContext(browser, baseURL, '__qidahen_full_round_jin__');
        const diagnostics = [
            { label: 'host', diagnostics: attachPageDiagnostics(host.page) },
            { label: 'mongol', diagnostics: attachPageDiagnostics(mongol.page) },
            { label: 'jin', diagnostics: attachPageDiagnostics(jin.page) },
        ];

        try {
            if (!(await ensureGameServerAvailable(host.page))) {
                test.skip(true, '游戏服务器不可用，无法执行七大恨完整首轮 E2E');
            }

            const { matchId, ownerGuestId } = await createQidahenMatchViaApi(host.page);
            await claimSeat(host.page, host.context, matchId, '0', 'Host-QDH', ownerGuestId);
            await joinSeat(mongol.page, mongol.context, matchId, '1', 'Mongol-QDH', `qidahen-mongol-${Date.now()}`);
            await joinSeat(jin.page, jin.context, matchId, '2', 'Jin-QDH', `qidahen-jin-${Date.now()}`);

            await Promise.all([
                waitForScenarioVoteScreen(host.page),
                waitForScenarioVoteScreen(mongol.page),
                waitForScenarioVoteScreen(jin.page),
            ]);
            await captureEvidence(host.page, testInfo, '七大恨-完整首轮-01-房主局内选择剧本页.png');

            await expect(mongol.page.getByTestId('qidahen-scenario-vote-actions')).toContainText('等待房主');
            await hostPickScenario(host.page, 'shanhaiguan-1622');

            await Promise.all([
                waitForFactionSelectionScreen(host.page),
                waitForFactionSelectionScreen(mongol.page),
                waitForFactionSelectionScreen(jin.page),
            ]);
            await selectFaction(host.page, 'ming');
            await selectFaction(mongol.page, 'mongol');
            await selectFaction(jin.page, 'jin');

            await Promise.all([
                waitForInMatchSetupOverlay(host.page),
                waitForInMatchSetupOverlay(mongol.page),
                waitForInMatchSetupOverlay(jin.page),
            ]);
            await resolveMingSetup(host.page);
            await resolveJinSetup(jin.page);

            await Promise.all([
                expect(host.page.getByTestId('qidahen-inmatch-setup-overlay')).toHaveCount(0, { timeout: 30000 }),
                expect(mongol.page.getByTestId('qidahen-inmatch-setup-overlay')).toHaveCount(0, { timeout: 30000 }),
                expect(jin.page.getByTestId('qidahen-inmatch-setup-overlay')).toHaveCount(0, { timeout: 30000 }),
            ]);

            await waitForActionWindow(host.page, 'mongol');
            await expectViewerPrivateHand(host.page, '大明');
            await expect(host.page.getByTestId('qidahen-fortification-strip')).toHaveCount(0);
            await expect(host.page.getByTestId('qidahen-shared-printed-runtime-switcher')).toHaveCount(0);
            await captureEvidence(host.page, testInfo, '七大恨-完整首轮-03-大明视角-蒙古行动中仍显示大明手牌.png');
            await performKhanEdictTurn(mongol.page);

            await waitForActionWindow(host.page, 'jin');
            await expectViewerPrivateHand(host.page, '大明');
            await expect(host.page.getByTestId('qidahen-fortification-strip')).toHaveCount(0);
            await expect(host.page.getByTestId('qidahen-shared-printed-runtime-switcher')).toHaveCount(0);
            await captureEvidence(host.page, testInfo, '七大恨-完整首轮-04-大明视角-后金行动中仍显示大明手牌.png');
            await performWheelStep(jin.page, 'move-1-free');
            await finishTurn(jin.page);

            await waitForActionWindow(host.page, 'ming');
            await expectViewerPrivateHand(host.page, '大明');
            await captureEvidence(host.page, testInfo, '七大恨-完整首轮-02-第1轮-大明行动窗口.png');
            const hasArmament = await host.page.evaluate(() => {
                const core = (window as any).__BG_TEST_HARNESS__.state.get().core as QidahenCore;
                const faction = Object.values(core.factions).find(item => item.playerId === core.currentPlayer)?.id;
                const cards = core.handCards.filter(card => card.faction === faction && card.status !== 'disabled');
                return cards.length >= 2 && cards.some(card => card.cardKind === 'armament' && card.armamentId);
            });
            if (hasArmament) {
                const hostUpgradeCard = await openUpgradeArmamentPaymentFlow(host.page, { selectSongjin: true });
                await captureEvidence(host.page, testInfo, '七大恨-完整首轮-02A-大明选中一级行动-主入口明文提示.png');
                await expect(host.page.getByTestId('qidahen-action-payment-panel')).toBeVisible({ timeout: 15000 });
                await captureEvidence(host.page, testInfo, '七大恨-完整首轮-02B-大明弃牌确认条固定在手牌上方.png');
                await payUpgradeArmament(host.page, hostUpgradeCard);
            } else {
                console.log('[QIDAHEN_FULL_ROUND] 自然发牌无可支付军备，走轮盘并结束本回合；军备入口需独立场景验证');
                await performWheelStep(host.page, 'move-1-free');
            }
            await finishTurn(host.page);

            await waitForActionWindow(host.page, 'mongol');
            await expect.poll(async () => host.page.evaluate(() => (
                (window as Window & {
                    __BG_TEST_HARNESS__?: { state?: { get?: () => { core?: { roundNumber?: number } } } };
                }).__BG_TEST_HARNESS__?.state?.get?.()?.core?.roundNumber ?? null
            )), { timeout: 30000 }).toBe(2);
            await performKhanEdictTurn(mongol.page);
            await waitForActionWindow(host.page, 'jin');
            await captureEvidence(jin.page, testInfo, '七大恨-第二轮-后金轮盘停格候选.png');
            await performWheelStep(jin.page, 'move-1-free');
            await finishTurn(jin.page);
            await waitForActionWindow(host.page, 'ming');
            await expectViewerPrivateHand(host.page, '大明');
            await performWheelStep(host.page, 'move-1-free');
            await logVisibleHostActions(host.page, 'round-2-ming');
            await captureEvidence(host.page, testInfo, '七大恨-完整首轮-05-第2轮开始-回到大明行动窗口.png');

            await host.page.getByTestId('qidahen-action-raid').click();
            await expect(host.page.getByTestId('qidahen-action-payment-panel')).toBeVisible({ timeout: 15000 });
            await selectVisibleRaidRegion(host.page, 'lockedSourceRegionId');
            await selectVisibleRaidRegion(host.page, 'currentTargetRegionId');
            await captureEvidence(host.page, testInfo, '七大恨-完整首轮-06-第2轮大明-选中合法攻打目标.png');
            await captureEvidence(host.page, testInfo, '七大恨-完整首轮-07-第2轮大明-点击突袭作战后进入弃牌确认.png');
            await paySelectedAction(host.page, 1);
            await expect(host.page.getByTestId('qidahen-raid-intent')).toBeVisible({ timeout: 15000 });
            await captureEvidence(host.page, testInfo, '七大恨-完整首轮-08-第2轮大明-弃牌后进入攻打待结算.png');
            if (process.env.PW_QIDAHEN_SEALED === 'true') {
                await exerciseSealedCards(matchId,host.page,[mongol.page,jin.page],testInfo);
                const result = (await getMatchState(matchId, host.page)).core as QidahenCore;
                expect(result.pendingTargetAction?.tacticWindow?.phase).toBe('done');
                expect(result.pendingTargetAction?.tacticModifiers?.some(m=>m.label==='骑兵冲锋')).toBe(true);
                expect(result.pendingTargetAction?.tacticModifiers?.some(m=>m.label==='拒马')).toBe(false);
                await assertNoFatalFrontendErrors(diagnostics);
                return;
            }
            await resolvePendingBattleByDefault(host.page, [mongol.page, jin.page]);
            const postBattleSelection = host.page.getByTestId('qidahen-post-battle-selection');
            const postBattleVisible = await host.page.evaluate(() => Boolean((window as any).__BG_TEST_HARNESS__.state.get().core.postBattleSelection));
            if (postBattleVisible) {
                await expect(postBattleSelection).toBeVisible({ timeout: 40000 });
                await captureEvidence(host.page, testInfo, '七大恨-完整首轮-09-第2轮大明-点击断后后进入战后处理.png');
                const targetId = await host.page.evaluate(() => (window as any).__BG_TEST_HARNESS__.state.get().core.postBattleSelection.targetRuntimeRegionId);
                await resolvePostBattleByDefault(host.page);
                await expect(postBattleSelection).toHaveCount(0, { timeout: 15000 });
                for (const viewer of [host, mongol, jin]) {
                    await expect.poll(() => viewer.page.evaluate(id => {
                        const core = (window as any).__BG_TEST_HARNESS__.state.get().core as QidahenCore;
                        const region = core.regions.find(r => r.id === id);
                        return !core.pendingTargetAction && !core.postBattleSelection && region?.controller === 'ming'
                            && region.troops > 0;
                    }, targetId), { timeout: 15000, message: '三方均应看到大明占领及留守部队' }).toBe(true);
                }
                await captureEvidence(host.page, testInfo, '七大恨-完整首轮-10-第2轮大明-点击占领完成攻打收口.png');
            } else {
                await captureEvidence(host.page, testInfo, '七大恨-完整首轮-09-第2轮大明-点击断后后返回主流程.png');
            }

            await assertNoFatalFrontendErrors(diagnostics);
        } finally {
            await Promise.allSettled([
                host.context.close(),
                mongol.context.close(),
                jin.context.close(),
            ]);
        }
    });
});
