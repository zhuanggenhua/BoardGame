import { recordCampaignAudio, saveCampaignAudio } from './recordCampaignAudio';
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { dirname } from 'node:path';
import type { Page, TestInfo } from '@playwright/test';
import { expect, test } from '../framework';
import { getEvidenceScreenshotPath } from '../framework/evidenceScreenshots';
import {
    disableAudio,
    disableTutorial,
    injectSkipImageGate,
    resetMatchStorage,
    setChineseLocale,
    waitForFrontendAssets,
    waitForHomeGameList,
} from '../helpers/common';
import type { QidahenCore } from '../../src/games/qidahen/domain/types';
import type { MatchState } from '../../src/engine/types';
import {appendFileSync} from 'node:fs';
import { getMatchState } from '../helpers/state-injection';
import { campaignPoint } from './raidTestHelpers';
import { getQidahenWheelDestination } from '../../src/games/qidahen/domain/wheelRules';
import { clickRaidRegion, payRaidCards, selectExposedCards } from './raidTestHelpers';

async function ensureLobbyReady(page: Page): Promise<void> {
    await page.goto('/', { waitUntil: 'commit', timeout: 15000 });
    await waitForFrontendAssets(page, 45000);
    await waitForHomeGameList(page, 45000);
    await expect(page.locator('[data-game-id="qidahen"]')).toBeVisible({ timeout: 15000 });
}

async function clickMapRegionById(page: Page, regionId: string): Promise<void> {
    const point = await campaignPoint(page, regionId);
    await page.mouse.click(point.x, point.y);
}

async function captureEvidence(
    page: Page,
    testInfo: TestInfo,
    filename: string,
): Promise<string> {
    const screenshotPath = getEvidenceScreenshotPath(testInfo, filename, {
        subdir: 'qidahen/homepage-first-turn',
        filename,
    });
    mkdirSync(dirname(screenshotPath), { recursive: true });
    await page.screenshot({
        path: screenshotPath,
        fullPage: false,
        animations: 'allow',
    });
    return screenshotPath;
}

async function openQidahenCreateRoomModal(page: Page): Promise<void> {
    await page.locator('[data-game-id="qidahen"]').first().click();
    await expect(page).toHaveURL(/game=qidahen/);

    const detailsModal = page.locator('[data-testid="game-details-modal-root"]:visible').last();
    await expect(detailsModal).toBeVisible({ timeout: 15000 });

    const openCreateRoomButton = detailsModal.getByTestId('game-details-open-create-room');
    await expect(openCreateRoomButton).toBeVisible({ timeout: 10000 });
    await openCreateRoomButton.click();

    await expect(page.getByTestId('create-room-modal').last()).toBeVisible({ timeout: 10000 });
}

type MatchEntry = { id: string | number; event: { type: string; payload?: unknown } };
function readMatchEntries(state: Awaited<ReturnType<typeof getMatchState>>): MatchEntry[] {
    return state.sys?.eventStream?.entries ?? [];
}

async function chooseOpening(page: Page) {
    await expect(page).toHaveURL(/\/play\/qidahen\/match\//, { timeout: 30000 });

    const url = new URL(page.url());
    if (!url.searchParams.get('playerID')) {
        url.searchParams.set('playerID', '0');
        await page.goto(url.toString(), { waitUntil: 'domcontentloaded' });
    }

    await expect(page.getByTestId('qidahen-board')).toBeVisible({ timeout: 30000 });
    await expect(page.getByTestId('qidahen-scenario-pregame-screen')).toHaveCount(0);
    await expect(page.getByTestId('qidahen-faction-selection-screen')).toBeVisible({ timeout: 30000 });
    await expect(page.getByTestId('qidahen-action-wheel')).toHaveCount(0);
    await expect(page.getByTestId('qidahen-scenario-vote-screen')).toBeVisible({ timeout: 15000 });
    await page.getByTestId('qidahen-scenario-vote-option-post-sarhu-1619').click();
    await captureEvidence(page, test.info(), '七大恨-选择剧本.png');
    await page.getByTestId('qidahen-scenario-vote-confirm').click();
    await expect(page.getByTestId('qidahen-scenario-vote-screen')).toHaveCount(0, { timeout: 30000 });
    const matchId = new URL(page.url()).pathname.split('/').pop();
    if (!matchId) throw new Error('七大恨 E2E 缺少 matchId，无法确认剧本命令已同步');
    await expect.poll(async () => {
        const state = await getMatchState(matchId, page);
        const core = state.core as { scenarioVote?: unknown };
        return core.scenarioVote ?? null;
    }, { timeout: 15000, message: '等待剧本确认到达服务端后再操作阵营' }).toBeNull();
    const factionScreen = page.getByTestId('qidahen-faction-selection-screen');
    // 大明没有待选项时，准备界面只持续到 AI 完成。三项必须在同一帧成立。
    const checkPreparation = async () => {
        const setup = page.locator('body:has([data-testid="qidahen-static-map-scene"]:visible):not(:has([data-testid="qidahen-action-wheel"])) [data-testid="qidahen-inmatch-setup-overlay"]');
        await expect(setup).toBeVisible({timeout:15000});
        await captureEvidence(page,test.info(),'七大恨-萨尔浒开局准备.png');
    };
    if (await factionScreen.isVisible().catch(() => false)) {
        for (const id of ['mongol', 'jin', 'ming']) {
            const option = page.getByTestId('qidahen-faction-option-' + id);
            await expect(option).toBeEnabled();
            await option.click();
        }
        const figures = page.locator('.qh-display canvas[data-rendered="true"]');
        await expect(figures).toHaveCount(3,{timeout:15000});
        if (!await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)) {
            const cannon = page.locator('.qh-display canvas[data-figure="artillery"]');
            await cannon.hover({position:{x:12,y:40}});
            await expect.poll(() => cannon.getAttribute('data-angle')).not.toBe('0');
        }
        await page.getByTestId('qidahen-faction-option-ming').hover();
        await expect.poll(()=>page.getByTestId('qidahen-static-map-scene').evaluate(node=>node.getAnimations().length)).toBe(0);
        await expect(factionScreen.locator('.qh-portrait')).toHaveAttribute('data-realm','ming');
        await captureEvidence(page, test.info(), '七大恨-开局选阵营.png');
        await page.getByTestId('qidahen-open-roster').click();
        const roster = page.getByTestId('qidahen-opening-roster');
        await expect(roster.getByText('恢复预设')).toBeVisible();
        await roster.getByRole('button',{name:'步兵',exact:true}).first().click();
        await captureEvidence(page,test.info(),'七大恨-起始布兵.png');
        await roster.getByText('恢复预设').click();
        await roster.getByText('完成布兵').click();
        await Promise.all([
            checkPreparation(),
            page.getByTestId('qidahen-faction-selection-confirm').click(),
        ]);
        let latestAuthority: Record<string, unknown> | null = null;
        await expect.poll(async () => {
            const state = await getMatchState(matchId, page);
            const core = state.core as {
                factionSelection?: unknown;
                factions?: Record<string, { playerId?: string }>;
                playerIds?: unknown;
            };
            latestAuthority = {
                matchId,
                stateID: state._stateID,
                factionSelection: core.factionSelection ?? null,
                mingPlayerId: core.factions?.ming?.playerId ?? null,
                factions: Object.fromEntries(Object.entries(core.factions ?? {}).map(([id, faction]) => [id, faction.playerId ?? null])),
                playerIds: core.playerIds ?? null,
            };
            return latestAuthority;
        }, { timeout: 15000, message: '确认服务端完成最后一个阵营选择并进入 setup' })
            .toMatchObject({ factionSelection: null, mingPlayerId: '0' })
            .catch((error) => {
                throw new Error(`${error instanceof Error ? error.message : String(error)}\n权威房间状态：${JSON.stringify(latestAuthority)}`);
            });
    } else {
        await checkPreparation();
    }
    await completeHostQidahenSetup(page, 'character');
    await completeHostQidahenSetup(page, 'armament');
    await expect(page.getByTestId('qidahen-inmatch-setup-overlay')).toHaveCount(0, { timeout: 30000 });
    return matchId;
}

async function enterQidahenBoard(page: Page): Promise<void> {
    const matchId=await chooseOpening(page);
    const watch=page.getByTestId('qidahen-watch');
    await expect(watch).toBeVisible({timeout:20000});
    await expect(watch).toHaveAttribute('data-speed','1');
    await watch.getByRole('button',{name:'暂停'}).click();
    await expect(watch).toHaveAttribute('data-speed','0');
    const actor=await watch.getAttribute('data-actor');
    await expect(page.getByTestId('qidahen-player-'+actor)).toHaveAttribute('aria-current','true');
    await expect(watch.locator('[aria-live]')).toBeVisible();
    await expect(watch.locator('ol')).toHaveCount(0);
    await expect(page.getByTestId('qidahen-hand-zone')).toHaveCSS('overflow-y','hidden');
    const stepText=await watch.locator('div').first().innerText();
    await captureEvidence(page,test.info(),'七大恨-观看对手行动.png');
    await expect(watch.locator('div').first()).toHaveText(stepText);
    await watch.getByRole('button',{name:'2×'}).click();
    await expect(watch).toHaveAttribute('data-speed','2');
    // 在进军画面出现时立即暂停，避免等服务端轮询结束再追已经消失的按钮。
    await watch.getByRole('button',{name:'1×'}).click();
    await expect(watch).toHaveAttribute('data-speed','1');
    await watch.filter({hasText:'出兵'}).getByRole('button',{name:'暂停'}).click({timeout:90000});
    await expect(watch).toHaveAttribute('data-speed','0');
    let latestDefenderAuthority: Record<string, unknown> | null = null;
    let defendedRegionId: string | undefined;
    const humanDefenderFight = page.getByTestId('qidahen-resolve-pending-action-defender-fight');
    await expect.poll(async () => {
        const state = await getMatchState(matchId, page);
        const core = state.core as {
            factions?: Record<string, { playerId?: string }>;
            pendingTargetAction?: { battleStep?: string; attackerFactionId?: string; defenderFactionId?: string; targetRegionId?: string } | null;
        };
        const interaction = (state.sys as { interaction?: { current?: { playerId?: string; data?: { options?: Array<{ id?: string }> } } } } | undefined)?.interaction?.current;
        const mingPlayerId = core.factions?.ming?.playerId ?? null;
        defendedRegionId = core.pendingTargetAction?.targetRegionId;
        const optionIds = (interaction?.data?.options ?? []).map((option) => option.id).filter(Boolean);
        latestDefenderAuthority = {
            stateID: state._stateID,
            pendingTargetAction: core.pendingTargetAction ?? null,
            interactionPlayerId: interaction?.playerId ?? null,
            mingPlayerId,
            optionIds,
        };
        return core.pendingTargetAction?.battleStep === 'defender-declaration'
            && core.pendingTargetAction.defenderFactionId === 'ming'
            && interaction?.playerId === mingPlayerId
            && optionIds.includes('defender-fight');
    }, { timeout: 90000, message: '等待真人大明收到后金进攻后的守方应战选择' })
        .toBe(true)
        .catch((error) => {
            throw new Error(`${error instanceof Error ? error.message : String(error)}\n守方权威状态：${JSON.stringify(latestDefenderAuthority)}`);
        });
    {
        await expect(watch).toContainText('出兵',{timeout:10000});
        await expect(watch).toHaveAttribute('data-speed','0');
        await captureEvidence(page,test.info(),'七大恨-跟随进军.png');
        await page.getByTestId('qidahen-watch-skip').click({timeout:3000});
        await expect(page.getByTestId('qidahen-handoff')).toContainText('大明');
        await captureEvidence(page,test.info(),'七大恨-交还应战.png');
    }
    await expect(humanDefenderFight).toBeVisible({ timeout: 15000 });
    await expect(humanDefenderFight).toBeEnabled();
    await expect(page.getByTestId('qidahen-pending-committed-troops')).toHaveCount(0);
    await expect(page.getByTestId('qidahen-return-to-wheel')).toHaveCount(0);
    await expect(page.locator('[data-pending-committed-selectable="true"]')).toHaveCount(0);
    await expect(page.getByTestId('qidahen-actions-zone')).toHaveAttribute('data-ui-anchor','battle');
    await expect(page.getByTestId('qidahen-battle-approach')).toBeVisible();
    for (const role of ['attacker','defender']) {
        const side = page.getByTestId('qidahen-declare-'+role);
        await expect(side).toBeVisible();
        await expect(side.locator('b')).toHaveText(/^\d+$/);
        expect(await side.locator('small').evaluate(el => (el as HTMLElement).offsetHeight / parseFloat(getComputedStyle(el).lineHeight))).toBeLessThan(1.1);
    }
    const intent=await page.getByTestId('qidahen-raid-intent').boundingBox();
    expect(intent!.height).toBeLessThan(85);
    await captureEvidence(page, test.info(), '七大恨-战前部署.png');
    await humanDefenderFight.click();
    const passTactic = page.getByTestId('qidahen-resolve-pending-action-tactic-pass');
    const table = page.getByTestId('qidahen-battle-table');
    await expect(passTactic.or(table).first()).toBeVisible({ timeout: 25000 });
    if (await passTactic.isVisible() && await passTactic.isEnabled()) await passTactic.click();
    await expect(page.getByTestId('qidahen-battle-table')).toBeVisible({ timeout: 20000 });
    const terrain=page.getByTestId('qidahen-campaign-relief');
    const deployed=page.getByTestId('qidahen-battle-table').locator('[data-qidahen-arena-unit][data-rendered=true]');
    await expect(terrain).toHaveAttribute('data-clash','artillery');
    await expect(terrain).toHaveAttribute('data-clash-state','advance');
    await expect(deployed.filter({hasText:'4'}).first()).toBeVisible();
    const fieldIds=JSON.parse(await terrain.getAttribute('data-combatants') ?? '[]') as string[];
    expect(fieldIds.length).toBeGreaterThanOrEqual(4);
    expect(await deployed.evaluateAll(items=>items.map(el=>el.getAttribute('data-piece-ids')))).toEqual(fieldIds);
    await expect(page.getByTestId('qidahen-battle-table').locator('canvas[data-figure]')).toHaveCount(0);
    await expect(page.getByTestId('qidahen-skip-clash')).toBeVisible();
    await captureEvidence(page, test.info(), '七大恨-开局应战.png');
    await expect(page.locator('[data-battle-roll-state="damage"]')).toBeVisible({ timeout: 25000 });
    await expect(terrain).toHaveAttribute('data-clash-state','impact');
    await captureEvidence(page, test.info(), '七大恨-应战结算.png');
    await expect(terrain).toHaveAttribute('data-clash','infantry');
    await expect(terrain).toHaveAttribute('data-clash-state','advance');
    await expect(page.locator('[data-strike="infantry"]').first()).toBeAttached();
    await expect(terrain).toHaveAttribute('data-contact','true');
    await captureEvidence(page, test.info(), '七大恨-步兵接阵.png');
    await expect(page.locator('[data-battle-roll-state="damage"]:not([data-battle-roll-phase="artillery"])')).toBeVisible({ timeout: 25000 });
    const hit = await page.getByTestId('qidahen-battle-table').locator('[data-impact="hit"]').count();
    test.info().annotations.push({type:'opening-infantry', description: hit ? 'hit' : 'miss'});
    await captureEvidence(page, test.info(), '七大恨-双方士气.png');
    let latestOpeningAuthority: Record<string, unknown> | null = null;
    await expect.poll(async () => {
        const state = await getMatchState(matchId, page);
        const core = state.core as {
            currentPlayer?: string;
            currentFactionOrder?: string[];
            factions?: Record<string, { playerId?: string }>;
            turnPhase?: string;
            wheelActionUsed?: boolean;
            factionActionUsed?: boolean;
            selectedRegionId?: string;
            pendingTargetAction?: {
                actionId?: string;
                battleStep?: string;
                attackerFactionId?: string;
                defenderFactionId?: string;
                sourceRegionId?: string;
                targetRegionId?: string;
                targetRuntimeRegionId?: string;
                committedTroops?: number;
                forceCommitments?: Array<{ factionId?: string; committedTroops?: number; selectedSpecialPieceIds?: string[] }>;
            } | null;
            lastSeasonSummary?: { title?: string; lines?: string[] } | null;
        };
        const sys = state.sys as { interaction?: { current?: { id?: string; playerId?: string; kind?: string; data?: { sourceId?: string; options?: Array<{ id?: string }> } } | null; queue?: unknown[] } } | undefined;
        const pending = core.pendingTargetAction ?? null;
        const interaction = sys?.interaction?.current ?? null;
        const mingPlayerId = core.factions?.ming?.playerId ?? null;
        if (pending?.battleStep==='retreat' && interaction?.playerId===mingPlayerId
            && interaction?.data?.options?.some(o=>o.id==='rear-guard')) {
            const rear=page.getByTestId('qidahen-resolve-pending-action');
            if (await rear.isVisible() && await rear.isEnabled()) await rear.click();
        }
        latestOpeningAuthority = {
            stateID: state._stateID,
            currentPlayer: core.currentPlayer ?? null,
            currentFactionOrder: core.currentFactionOrder ?? null,
            mingPlayerId,
            turnPhase: core.turnPhase ?? null,
            wheelActionUsed: core.wheelActionUsed ?? null,
            factionActionUsed: core.factionActionUsed ?? null,
            selectedRegionId: core.selectedRegionId ?? null,
            pendingTargetAction: pending ? {
                actionId: pending.actionId ?? null,
                battleStep: pending.battleStep ?? null,
                attackerFactionId: pending.attackerFactionId ?? null,
                defenderFactionId: pending.defenderFactionId ?? null,
                sourceRegionId: pending.sourceRegionId ?? null,
                targetRegionId: pending.targetRegionId ?? null,
                targetRuntimeRegionId: pending.targetRuntimeRegionId ?? null,
                committedTroops: pending.committedTroops ?? null,
                forceCommitments: (pending.forceCommitments ?? []).map((force) => ({
                    factionId: force.factionId ?? null,
                    committedTroops: force.committedTroops ?? null,
                    selectedSpecialPieceIds: force.selectedSpecialPieceIds ?? [],
                })),
            } : null,
            pendingBattleActingFaction: pending
                ? pending.battleStep === 'defender-declaration' && pending.defenderFactionId !== 'neutral'
                    ? pending.defenderFactionId
                    : pending.battleStep === 'retreat'
                        ? null
                        : pending.attackerFactionId ?? null
                : null,
            pendingBattleActingPlayerId: interaction?.playerId ?? null,
            interaction: interaction ? {
                id: interaction.id ?? null,
                kind: interaction.kind ?? null,
                sourceId: interaction.data?.sourceId ?? null,
                optionIds: (interaction.data?.options ?? []).map((option) => option.id).filter(Boolean),
            } : null,
            interactionQueueLength: sys?.interaction?.queue?.length ?? null,
            lastSeasonSummary: core.lastSeasonSummary ?? null,
        };
        return core.currentPlayer === mingPlayerId && mingPlayerId != null;
    }, { timeout: 120000, message: '等待后金与蒙古按剧本顺序完成开局行动，由大明真人进入首个操作窗口' })
        .toBe(true)
        .catch((error) => {
            throw new Error(`${error instanceof Error ? error.message : String(error)}\n开局权威状态：${JSON.stringify(latestOpeningAuthority)}`);
        });
    await expect(page.getByTestId('qidahen-player-ming')).toContainText('当前', { timeout: 15000 });
    await expect(page.getByTestId('qidahen-turn-banner')).toHaveCount(0);
    const afterBattle = await getMatchState(matchId, page);
    const battleEvents = readMatchEntries(afterBattle).map((entry) => entry.event);
    expect(defendedRegionId, '守方应战必须对应实际目标地区').toBeTruthy();
    expect(battleEvents.some((event) => {
        if (event.type !== 'QIDAHEN_BATTLE_ROLLED') return false;
        const report = (event.payload as { report?: { targetRegionId?: string; defenderFactionId?: string; rolls?: unknown } }).report;
        return !!report && report.targetRegionId === defendedRegionId && report.defenderFactionId === 'ming' && !!report.rolls;
    }), '真人应战后须产生针对同一地区的战斗结算').toBe(true);
    expect((afterBattle.core as { pendingTargetAction?: unknown }).pendingTargetAction ?? null, '交回真人前战斗须收口').toBeNull();
}

async function completeHostQidahenSetup(page: Page, kind: 'character' | 'armament'): Promise<void> {
    const groupPrefix = `qidahen-inmatch-setup-${kind}-`;
    const optionPrefix = `qidahen-inmatch-setup-${kind}-option-`;
    const confirmPrefix = `qidahen-inmatch-setup-${kind}-confirm-`;
    for (let guard = 0; guard < 8; guard += 1) {
        const group = page.locator(`[data-testid^="${groupPrefix}"][data-qidahen-inline-choice="${kind}"][data-completed="false"]`).first();
        if (!(await group.isVisible().catch(() => false))) return;
        const groupTestId = await group.getAttribute('data-testid');
        if (!groupTestId) throw new Error(`七大恨缺少待确认${kind} group test id`);
        const groupId = groupTestId.slice(groupPrefix.length);
        const confirm = page.getByTestId(`${confirmPrefix}${groupId}`);
        for (let index = 0; index < 10 && !(await confirm.isEnabled()); index += 1) {
            const option = group.locator(`[data-testid^="${optionPrefix}${groupId}-"]:not([disabled])`).first();
            await expect(option, `七大恨 ${kind} ${groupId} 应有可选项`).toBeVisible();
            await option.click();
        }
        await expect(confirm, `七大恨 ${kind} ${groupId} 应完成选择后可确认`).toBeEnabled();
        await confirm.click();
        await expect(page.getByTestId(groupTestId)).toHaveCount(0);
    }
    await expect(page.locator(`[data-testid^="${groupPrefix}"][data-qidahen-inline-choice="${kind}"][data-completed="false"]`)).toHaveCount(0);
}

// Windows 无头基线默认禁用 GPU。仅录制三维镜头时按需选择本机 D3D11。
if (process.platform === 'win32' && process.env.PW_QIDAHEN_GPU === 'true') {
    test.use({ launchOptions: { args: ['--enable-gpu', '--use-angle=d3d11'] } });
}

test.describe('七大恨主页首回合黄金链', () => {
    test.setTimeout(180000);

    test.beforeEach(async ({ context }) => {
        await setChineseLocale(context);
        await disableTutorial(context);
        if (process.env.PW_QIDAHEN_SOUND === 'true') await recordCampaignAudio(context);
        else await disableAudio(context);
        await injectSkipImageGate(context, true);
        await resetMatchStorage(context, '__qidahen_homepage_first_turn__');
    });

    test.afterEach(async ({ page }, testInfo) => {
        if (process.env.PW_QIDAHEN_SOUND === 'true' && !page.isClosed()) await saveCampaignAudio(page, testInfo);
    });

    test('从主页创建七大恨房间后可完成首个基础回合', async ({ page }, testInfo) => {
        await page.addInitScript(() => {
            // An earlier window listener can take every right-button event.
            for (const type of ['pointerdown','pointermove','pointerup','mousedown','mousemove','mouseup','contextmenu','auxclick'] as const) {
                window.addEventListener(type, event => {
                    const probe = document.documentElement?.dataset;
                    if (!probe?.stealRight || (event.button !== 2 && !(event.buttons & 2))) return;
                    if (type === 'pointerdown') probe.stealRight = 'intercepted';
                    event.preventDefault();
                    event.stopImmediatePropagation();
                }, true);
            }
        });
        const gpuErrors:string[]=[];
        page.on('pageerror',error=>{if(error.stack?.includes('qidahen'))gpuErrors.push(error.stack)});
        page.on('console',msg=>{if(/WebGL.*INVALID_|GL_INVALID|Shader Error|七大恨 TTS 牌面读取失败|七大恨棋子渲染失败/.test(msg.text())){gpuErrors.push(msg.text()); console.error(msg.text())}});
        await page.setViewportSize({ width: 1920, height: 1080 });
        await ensureLobbyReady(page);
        await openQidahenCreateRoomModal(page);

        const createRoomModal = page.getByTestId('create-room-modal').last();
        await expect(createRoomModal).toBeVisible();

        const enableAiButton = createRoomModal.getByRole('button', { name: /加入 AI/ });
        await enableAiButton.click();
        await expect(enableAiButton).toContainText('已开启');

        await captureEvidence(page, testInfo, '七大恨-首页进入并完成首回合-01-首页房间入口.png');

        const confirmCreateRoomButton = page.getByTestId('create-room-confirm-button');
        await expect(confirmCreateRoomButton).toBeVisible({ timeout: 10000 });
        await confirmCreateRoomButton.click();

        page.on('requestfailed', request => {
            if (request.url().includes('/qidahen/units/')) console.warn('[QIDAHEN_UNIT_REQUEST]', request.url(), request.failure());
        });
        await enterQidahenBoard(page);

        const wheelMoveTarget = page.getByTestId('qidahen-wheel-move-target-move-1-free');
        await expect(wheelMoveTarget).toBeVisible({ timeout: 15000 });
        await page.keyboard.press('Tab');
        await wheelMoveTarget.focus();
        await expect(wheelMoveTarget).toHaveCSS('outline-style','none');
        await expect(wheelMoveTarget.locator('path')).toHaveCSS('stroke-width','4px');
        await captureEvidence(page,testInfo,'七大恨-轮盘扇区焦点.png');
        await expect(page.getByTestId('qidahen-map-scale')).toHaveText('101%');
        await captureEvidence(page, testInfo, '七大恨-首页进入并完成首回合-02-进入对局后可操作.png');
        const picker = page.getByTestId('qidahen-wheel-opponent-picker');
        await expect(picker).toHaveCount(0);
        await expect(page.getByTestId('qidahen-wheel-costs')).toBeVisible();
        await expect(page.locator('.qh-folded-card')).toHaveCount(0);
        await expect(page.locator('.qh-hand .qidahen-hand-card').first()).toBeVisible();
        await expect(page.locator('[data-kind="silver"] .qh-suit')).toHaveCount(0);
        await page.getByTestId('qidahen-wheel-move-target-move-2-one-opponent').click();
        await expect(picker).toBeVisible();
        await expect(picker.getByRole('button')).toHaveCount(2);
        await captureEvidence(page, testInfo, '七大恨-轮盘两步选择.png');
        await page.keyboard.press('Escape');
        await expect(picker).toHaveCount(0);

        await expect(page.getByTestId('qidahen-campaign-relief')).toHaveAttribute('data-rendered', 'true');
        await expect(page.getByTestId('qidahen-korea-discard-pile')).toBeDisabled();
        const hidden = page.locator('[data-qidahen-army-face="hidden-back"]');
        await expect(hidden.first()).toBeAttached();
        const field = page.getByTestId('qidahen-campaign-relief');
        await expect(field).toHaveAttribute('data-standards', String(await hidden.count()));
        await expect(field).toHaveAttribute('data-models', String(await page.locator('[data-qidahen-army-face]').count()));
        await expect(page.locator('[data-qidahen-army-face="hidden-back"]:is([data-qidahen-map-token-troop-kind],[data-qidahen-unit-level])')).toHaveCount(0);
        await expect(page.locator('[data-qidahen-army-face="front"][data-qidahen-map-token-troop-kind]').first()).toBeAttached();

        const layer=page.getByTestId('qidahen-map-layer');
        const selected=await layer.getAttribute('data-map-selected');
        const dragSample=async(button:'left'|'right'|'middle')=>{
            await page.mouse.move(980,545);
            await layer.evaluate(el=>{
                const data={commits:0,draws:0,start:performance.now(),observer:new MutationObserver(list=>{
                    for(const item of list)if(item.attributeName==='data-map-pan-x')data.commits++;else data.draws++;
                })};
                data.observer.observe(el,{attributes:true,subtree:true,attributeFilter:['data-map-pan-x','data-yaw']});
                Object.assign(el,{dragMeasure:data});
            });
            await page.mouse.down({button});
            await page.mouse.move(1170,732,{steps:16});
            await page.mouse.up({button});
            const result=await layer.evaluate(el=>{
                const m=(el as HTMLElement & {dragMeasure:{commits:number;draws:number;start:number;observer:MutationObserver}}).dragMeasure;
                m.observer.disconnect();
                return {ms:Math.round(performance.now()-m.start),commits:m.commits,draws:m.draws};
            });
            console.log('camera-drag',button,JSON.stringify(result));
            return result;
        };
        const panSample=await dragSample('left');
        expect(panSample.commits).toBeLessThan(5);
        await expect.poll(async()=>Number(await layer.getAttribute('data-map-pan-x'))).not.toBe(0);
        await page.getByTestId('qidahen-map-zoom-reset').click();
        await layer.evaluate(el => {
            // Simulate a gesture script that takes the drag before React can see it.
            const controller = new AbortController();
            const probe = { controller, inside: 0, outside: 0 };
            Object.assign(el, { gestureProbe: probe });
            for (const type of ['pointerdown','pointermove','pointerup','mousedown','mousemove','mouseup','contextmenu','auxclick'] as const) {
                document.addEventListener(type, event => {
                    if (event.button !== 2 && !(event.buttons & 2)) return;
                    if (event.composedPath().includes(el)) probe.inside++;
                    else probe.outside++;
                    event.preventDefault();
                    event.stopImmediatePropagation();
                }, { capture: true, signal: controller.signal });
            }
            window.addEventListener('contextmenu', event => {
                if (event.target instanceof Node && el.contains(event.target)) {
                    Object.assign(el, { cameraContextEvent: event });
                }
            }, { capture: true, once: true });
        });
        await dragSample('right');
        await page.getByTestId('qidahen-map-zoom-reset').click({ button: 'right' });
        const probe = await layer.evaluate(el => {
            const { controller, inside, outside } = (el as HTMLElement & {
                gestureProbe: { controller: AbortController; inside: number; outside: number };
            }).gestureProbe;
            controller.abort();
            return { inside, outside };
        });
        expect(probe.inside).toBe(0);
        expect(probe.outside).toBeGreaterThan(0);
        await expect.poll(() => layer.evaluate(el =>
            (el as HTMLElement & { cameraContextEvent?: Event }).cameraContextEvent?.defaultPrevented
        )).toBe(true);
        await expect.poll(async()=>Number(await field.getAttribute('data-yaw'))).toBeCloseTo(190*2*Math.PI/1920,1);
        await expect.poll(async()=>Number(await field.getAttribute('data-tilt'))).toBeGreaterThan(.6);
        expect(await layer.getAttribute('data-map-selected')).toBe(selected);
        await captureEvidence(page,testInfo,'七大恨-自由旋转.png');
        await page.getByTestId('qidahen-map-zoom-reset').click();
        await expect(field).toHaveAttribute('data-yaw','0');
        await dragSample('middle');
        await expect.poll(async()=>Number(await field.getAttribute('data-yaw'))).toBeCloseTo(190*2*Math.PI/1920,1);
        expect(await layer.getAttribute('data-map-selected')).toBe(selected);
        await page.getByTestId('qidahen-map-zoom-reset').click();
        await expect(field).toHaveAttribute('data-yaw','0');

        await page.evaluate(() => { document.documentElement.dataset.stealRight = 'armed'; });
        await page.mouse.move(980,545);
        await page.mouse.down({button:'right'});
        await expect(page.locator('html')).toHaveAttribute('data-steal-right','intercepted');
        await page.mouse.move(790,732,{steps:16});
        const yaw = () => field.getAttribute('data-yaw').then(Number);
        await expect.poll(yaw).toBeCloseTo(-190*2*Math.PI/1920,2);
        await expect.poll(async()=>Number(await field.getAttribute('data-tilt'))).toBeGreaterThan(.6);
        await page.mouse.up({button:'right'});
        await expect.poll(yaw).toBeCloseTo(-190*2*Math.PI/1920,2);
        // 无空闲移动，原地再次按下并反向右拖，检查松手提交与连续旋转。
        await page.mouse.down({button:'right'});
        await page.mouse.move(885,732,{steps:8});
        await page.mouse.up({button:'right'});
        await page.mouse.move(990,580);
        await expect.poll(yaw).toBeCloseTo(-95*2*Math.PI/1920,2);
        expect(await layer.getAttribute('data-map-selected')).toBe(selected);
        console.log('orbit-evidence',await captureEvidence(page,testInfo,'七大恨-右拖地图.png'));
        await page.evaluate(() => { delete document.documentElement.dataset.stealRight; });
        await page.getByTestId('qidahen-map-zoom-reset').click();
        await expect(field).toHaveAttribute('data-yaw','0');
        const hand = page.locator('.qh-hand .qidahen-hand-card').first();
        await hand.hover();
        const frame = hand.locator('[data-card-atlas-frame]').first();
        await expect(frame.locator('img')).toBeVisible();
        const inspect = page.locator('[data-testid^="qidahen-hand-card-magnify-"]').first();
        let release!: () => void;
        const pending = new Promise<void>(resolve => { release = resolve; });
        const pattern = '**/qidahen/cards/inspect/**';
        let requested = false;
        await page.route(pattern, async route => { requested = true; await pending; await route.fallback(); });
        const large = page.getByTestId('qidahen-high-resolution-card');
        try {
            await inspect.click();
            const base = large.locator('[data-card-atlas-frame]');
            for (const key of ['data-card-atlas-id','data-card-atlas-index']) {
                await expect(base).toHaveAttribute(key, (await frame.getAttribute(key))!);
            }
            await expect(base.locator('img')).toBeVisible();
            await expect.poll(() => requested).toBe(true);
            expect(await large.locator(':scope > img').evaluateAll(images => images.some(img => (img as HTMLImageElement).naturalWidth > 0))).toBe(false);
            await captureEvidence(page,testInfo,'七大恨-放大即时牌面.png');
        } finally { release(); }
        await expect.poll(()=>large.locator(':scope > img').evaluate((el: HTMLImageElement)=>el.naturalWidth)).toBeGreaterThan(0);
        await page.unroute(pattern);
        await large.hover();
        await page.getByTestId('qidahen-card-magnify-overlay-close').click();
        const yearThumbnail = page.getByTestId('qidahen-year-card-thumbnail-current-year');
        await expect(yearThumbnail.locator('[data-card-atlas-frame]')).toBeVisible();
        await yearThumbnail.click();
        await expect(page.getByTestId('qidahen-card-magnify-content')).toBeVisible();
        // 平台在鼠标进入牌面时显示关闭键。
        await page.getByTestId('qidahen-card-magnify-content').hover();
        await page.getByTestId('qidahen-card-magnify-overlay-close').click({ timeout: 5000 });
        await expect(page.getByTestId('qidahen-card-magnify-overlay')).toBeHidden();
        await page.getByTestId('qidahen-map-zoom-reset').click();
        await expect(page.getByTestId('qidahen-map-scale')).toHaveText('101%');
        // 验收真实字体和徽记加载后的文字边界，按钮间距本身无法识别字形溢出。
        const seats = page.getByTestId('qidahen-player-float').locator('.qh-realm');
        await expect(seats).toHaveCount(3);
        const seatGaps = await seats.evaluateAll(buttons => {
            const content = buttons.map(button => {
                const boxes = Array.from(button.children)
                    .filter(el=>getComputedStyle(el).position!=='absolute')
                    .map(el=>el.getBoundingClientRect());
                return { left: Math.min(...boxes.map(b=>b.left)), right: Math.max(...boxes.map(b=>b.right)) };
            });
            return content.slice(1).map(({left}, index) => left-content[index].right);
        });
        expect(Math.min(...seatGaps)).toBeGreaterThan(16);
        const names = page.locator('[data-qh-label]');
        const controls = page.locator('[data-qidahen-map-token-type="control"]');
        expect(await names.count()).toBeLessThan(39);
        expect(await names.count()).toBeGreaterThan(10);
        await expect(page.locator('[data-qh-label][data-map-role="city"]')).toHaveCount(0);
        await expect(page.getByTestId('qidahen-control-map')).toBeVisible();
        await expect(controls).toHaveCount(0);
        const overviewPeople = page.locator('[data-population-model="farmer"]');
        await expect(overviewPeople.first()).toBeAttached();
        const populationAtStart = await overviewPeople.evaluateAll(nodes=>nodes.reduce((n,el)=>n+Number(el.getAttribute('data-population')),0));
        expect(populationAtStart).toBeGreaterThan(0);
        await expect(field).toHaveAttribute('data-people', String(populationAtStart));
        await captureEvidence(page,testInfo,'七大恨-02-山海全图.png');
        // 查浏览器合成结果，防止画布已有数据，纹理实际未上传。
        const shot = await page.screenshot();
        const mean = async (left:number,top:number) => {
            const image = await sharp(shot).extract({left,top,width:138,height:74}).raw().toBuffer();
            const sum=[0,0,0];
            for(let i=0;i<image.length;i++)sum[i%3]+=image[i]/(138*74);
            return sum.map(Math.round);
        };
        const colorAtRegion = async (id:string) => {
            const p = await campaignPoint(page,id);
            return mean(Math.round(p.x-69),Math.round(p.y-37));
        };
        const south=await colorAtRegion('city-region-28'),north=await colorAtRegion('city-region-14'),east=await colorAtRegion('city-region-13');
        console.log('[QIDAHEN_TINT]',{south,north,east});
        expect(gpuErrors).toEqual([]);
        expect(south[0]-south[1]).toBeGreaterThan(27);
        expect(north[1]-north[2]).toBeGreaterThan(29);
        expect(east[2]-east[0]).toBeGreaterThan(3);
        const inkRevision = await field.getAttribute('data-ink-revision');
        for (const [id, parent] of [['city-region-25','蓟镇'], ['song-jin','东江'], ['jinzhou','辽西'], ['city-region-24','辽西']]) {
            const spot = await campaignPoint(page,id);
            await page.mouse.move(spot.x,spot.y,{ steps: 7 });
            await expect(page.getByTestId('qidahen-map-region-tip')).toContainText(parent);
            if (id === 'jinzhou') await captureEvidence(page,testInfo,'七大恨-锦州指向辽西.png');
        }
        expect(inkRevision).toBeTruthy();
        await expect(field).toHaveAttribute('data-ink-revision',inkRevision!);
        await page.mouse.move(825, 542);
        await page.mouse.down();
        const intervals=await page.evaluateHandle(()=>{
            const state={times:[] as number[],id:0};
            const next=(now:number)=>{state.times.push(now);state.id=requestAnimationFrame(next)};
            state.id=requestAnimationFrame(next);
            return state;
        });
        await page.mouse.move(691, 506, { steps: 30 });
        await page.mouse.up();
        const drag = await intervals.evaluate(({id,times})=>{
            cancelAnimationFrame(id);
            const deltas=times.slice(1).map((t,i)=>Math.round(t-times[i])).sort((a,b)=>a-b);
            return {count:deltas.length,median:deltas[Math.floor(deltas.length*.5)],p95:deltas[Math.floor(deltas.length*.95)]};
        });
        await intervals.dispose();
        console.log('[QIDAHEN_DRAG_MS]',drag);
        for(let i=0;i<3;i++) await page.mouse.wheel(0, -240);
        await page.mouse.move(1000,24);
        await expect(page.getByTestId('qidahen-control-map')).toBeVisible();
        const coverage = await page.getByTestId('qidahen-control-map').evaluate((node: HTMLCanvasElement) => {
            const pixels = node.getContext('2d')!.getImageData(0, 0, node.width, node.height).data;
            const at = (x: number, y: number) => pixels[(y * node.width + x) * 4 + 3];
            return { wheel: at(242, 214), land: at(450, 210) };
        });
        expect(coverage.wheel).toBeGreaterThan(0);
        expect(coverage.land).toBeGreaterThan(0);
        await expect(names).toHaveCount(39);
        await expect(page.locator('[data-qh-label="city-region-25"]')).toHaveText('山海关');
        await expect(page.locator('[data-qh-label="city-region-28"]')).toHaveText('顺天');
        await expect(page.locator('[data-qh-label][data-map-role="land"]')).toHaveCount(32);
        await expect(page.locator('[data-qh-label][data-map-role="point"]')).toHaveCount(3);
        await expect(page.locator('[data-qh-label][data-map-role="city"]')).toHaveCount(4);
        await expect(controls).toHaveCount(0);
        await expect(page.locator('[data-qidahen-map-population]').first()).toBeAttached();
        // 兵堆使用真实棋盘尺寸判交，避免边缘裁切或缩放比例差异掩盖遮挡。
        const overlaps = await page.locator('[data-qidahen-map-token-type]').evaluateAll(nodes => {
            const seals = nodes.filter(n => n.getAttribute('data-qidahen-map-token-type') === 'control');
            return nodes.filter(n => n.hasAttribute('data-qidahen-army-stack-size')).flatMap(stack => {
                const a = stack.getBoundingClientRect();
                return seals.filter(seal => {
                    const b = seal.getBoundingClientRect();
                    return Math.min(a.right,b.right) - Math.max(a.left,b.left) > a.width*.25
                        && Math.min(a.bottom,b.bottom) - Math.max(a.top,b.top) > a.height*.25;
                }).map(seal => [stack.getAttribute('data-testid'),seal.getAttribute('data-testid')]);
            });
        });
        expect(overlaps).toEqual([]);
        await captureEvidence(page, testInfo, '七大恨-02a-缩放后查看势力.png');
        await page.mouse.move(823, 558);
        for(let i=0;i<4;i++) await page.mouse.wheel(0,-180);
        await page.mouse.move(1000,24);
        const farmers = page.locator('[data-population-model="farmer"]');
        await expect(farmers.first()).toBeAttached();
        await expect(page.locator('[data-qidahen-map-population]').first()).toBeAttached();
        await expect(field).toHaveAttribute('data-households', String(await farmers.count()));
        await expect(field).toHaveAttribute('data-people',String(await farmers.evaluateAll(nodes=>nodes.reduce((sum,n)=>sum+Number(n.getAttribute('data-population')),0))));
        await expect(farmers.first()).toHaveText('');
        await captureEvidence(page,testInfo,'七大恨-02a-辽西地区与城镇.png');
        const town = page.locator('[data-qh-label="city-region-28-jizhen"]');
        await expect(town).toHaveText('蓟镇·遵化');
        const jizhen = await town.boundingBox();
        if (!jizhen) throw new Error('未找到蓟镇');
        await page.mouse.move(jizhen.x + jizhen.width / 2, jizhen.y + jizhen.height / 2);
        await expect(page.getByTestId('qidahen-map-region-tip').locator('canvas[data-figure="population"]')).toHaveAttribute('data-rendered','true');
        await captureEvidence(page, testInfo, '七大恨-02a-人口与兵棋.png');
        await page.mouse.move(823,558);
        for(let i=0;i<4;i++) await page.mouse.wheel(0,180);
        await page.getByTestId('qidahen-view-terrain').click();
        await captureEvidence(page, testInfo, '七大恨-02b-近景地形.png');
        expect(await names.count()).toBeLessThan(39);
        await page.mouse.move(691,506);
        for(let i=0;i<2;i++) await page.mouse.wheel(0,240);
        await page.getByTestId('qidahen-orbit-tilt').click();
        await expect(field).toHaveAttribute('data-tilt', '1.04');
        await page.getByTestId('qidahen-orbit-left').click();
        await expect(field).toHaveAttribute('data-yaw', String(-Math.PI / 6));
        await captureEvidence(page,testInfo,'七大恨-02c-转动战场.png');
        await page.mouse.move(856,604);
        for (let i = 0; i < 6; i++) await page.mouse.wheel(0,-160);
        await expect.poll(async () => parseInt(await page.getByTestId('qidahen-map-scale').innerText())).toBeGreaterThan(180);
        await expect(names).toHaveCount(39);
        await expect(controls).toHaveCount(0);
        await captureEvidence(page,testInfo,'七大恨-02d-关隘近景.png');
        const gate = await campaignPoint(page, 'city-region-25');
        await page.mouse.move(gate.x,gate.y);
        for(let i=0;i<4;i++) await page.mouse.wheel(0,-155);
        await expect.poll(async () => parseInt(await page.getByTestId('qidahen-map-scale').innerText())).toBeGreaterThan(370);
        await page.mouse.move(1000,24);
        await expect(controls.first()).toBeAttached();
        await captureEvidence(page,testInfo,'七大恨-02d-山海关城楼.png');
        await page.mouse.move(934,577);
        await expect(page.getByTestId('qidahen-runtime-region-graph')).toHaveCount(0);
        await captureEvidence(page,testInfo,'七大恨-02d-关口检视.png');
        await page.mouse.down();
        await page.mouse.move(719,528,{steps:18});
        await page.mouse.up();
        await captureEvidence(page,testInfo,'七大恨-02d-转向拖动.png');
        await page.getByTestId('qidahen-orbit-right').click();
        await expect(field).toHaveAttribute('data-yaw', '0');
        await captureEvidence(page,testInfo,'七大恨-02e-俯瞰.png');
        await page.getByTestId('qidahen-map-zoom-reset').click();
        await expect.poll(async()=>Number(await field.getAttribute('data-tilt'))).toBeCloseTo(24*Math.PI/180, 2);
        await page.getByTestId('qidahen-view-control').click();
        const island=await campaignPoint(page,'song-jin');
        await page.mouse.move(island.x, island.y);
        await expect(page.getByTestId('qidahen-map-region-tip')).toContainText('东江 · 大明', { timeout: 15000 });
        await expect(page.getByTestId('qidahen-map-region-tip')).toContainText('人口');
        const beforeWheelMoveState = await getMatchState(new URL(page.url()).pathname.split('/').pop()!, page);
        const beforeWheelPosition = (beforeWheelMoveState.core as { actionWheelPosition?: string }).actionWheelPosition;
        if (!beforeWheelPosition) throw new Error('轮盘移动前权威状态缺少起点');
        const expectedWheelPosition = getQidahenWheelDestination(beforeWheelPosition, 1).id;
        await wheelMoveTarget.click();
        await expect(page.getByTestId('qidahen-player-ming')).toContainText('当前', { timeout: 15000 });
        await expect(page.getByTestId('qidahen-turn-banner')).toHaveCount(0);
        let latestWheelResolution: Record<string, unknown> | null = null;
        await expect.poll(async () => {
            const state = await getMatchState(new URL(page.url()).pathname.split('/').pop()!, page);
            const core = state.core as {
                actionWheelPosition?: string;
                handCards?: Array<{ id: string; faction: string; cardDefId?: string }>;
            };
            const sys = state.sys as {
                resolution?: {
                    activeFrameId?: string;
                    frames?: Array<{
                        id?: string;
                        kind?: string;
                        metadata?: { qidahenTurn?: { factionId?: string; positionId?: string; step?: string } };
                    }>;
                };
                interaction?: { current?: { playerId?: string; data?: { sourceId?: string; options?: Array<{ id?: string }> } } };
            } | undefined;
            const frame = sys?.resolution?.frames?.find((candidate) => candidate.id === sys.resolution?.activeFrameId);
            const turn = frame?.metadata?.qidahenTurn;
            const interaction = sys?.interaction?.current;
            const optionIds = (interaction?.data?.options ?? []).map((option) => option.id).filter(Boolean);
            latestWheelResolution = {
                stateID: state._stateID,
                beforeWheelPosition,
                expectedWheelPosition,
                actionWheelPosition: core.actionWheelPosition ?? null,
                frameKind: frame?.kind ?? null,
                frameFactionId: turn?.factionId ?? null,
                framePositionId: turn?.positionId ?? null,
                frameStep: turn?.step ?? null,
                interactionPlayerId: interaction?.playerId ?? null,
                interactionSourceId: interaction?.data?.sourceId ?? null,
                optionIds,
                mingHand: core.handCards?.filter((card) => card.faction === 'ming').map((card) => ({ id: card.id, cardDefId: card.cardDefId })) ?? [],
            };
            return beforeWheelPosition != null
                && core.actionWheelPosition === expectedWheelPosition
                && frame?.kind === 'qidahen:turn-resolution'
                && turn?.factionId === 'ming'
                && turn?.positionId === core.actionWheelPosition
                && interaction?.data?.sourceId === 'qidahen:turn-resolution-choice'
                && interaction?.playerId === '0'
                && optionIds.includes('military-farm');
        }, { timeout: 15000, message: '确认轮盘移动已提交，并进入大明真人持有的合法军屯行动选择' })
            .toBe(true)
            .catch((error) => {
                throw new Error(`${error instanceof Error ? error.message : String(error)}\n轮盘权威状态：${JSON.stringify(latestWheelResolution)}`);
            });

        await page.getByTestId('qidahen-turn-option-military-farm').click();
        const farmResult: { current?: { targetId: string; troopsBefore: number; mingHandBefore: number | null } | null } = {};
        await expect.poll(async () => {
            const state = await getMatchState(new URL(page.url()).pathname.split('/').pop()!, page);
            const core = state.core as { regions?: Array<{ id: string; troops: number }>; factions?: Record<string, { handCount?: number }> };
            const current = (state.sys as { interaction?: { current?: { data?: { options?: Array<{ id?: string }> } } } } | undefined)?.interaction?.current;
            const targetId = current?.data?.options?.find((option) => option.id && option.id.startsWith('city-region-'))?.id;
            const region = core.regions?.find((candidate) => candidate.id === targetId);
            farmResult.current = targetId && region ? {
                targetId,
                troopsBefore: region.troops,
                mingHandBefore: core.factions?.ming?.handCount ?? null,
            } : null;
            return farmResult.current != null;
        }, { timeout: 15000, message: '等待服务端公布当前合法的军屯区域' }).toBe(true);
        const farmTargetState = farmResult.current;
        if (!farmTargetState) throw new Error('军屯合法选项没有对应权威地区状态');
        const farmTargetId = farmTargetState.targetId;
        await page.getByTestId('qidahen-view-control').click();
        await clickMapRegionById(page, farmTargetId);
        // 多选区不能把控制印铺回全图，关名也不能越过城墙跑到北侧邻区。
        expect(await controls.count()).toBeLessThanOrEqual(1);
        const passPoint=await campaignPoint(page,'city-region-25');
        const passName=await page.locator('[data-qh-label="city-region-25"]').boundingBox();
        expect(passName).not.toBeNull();
        expect(Math.hypot(passName!.x+passName!.width/2-passPoint.x,passName!.y+passName!.height/2-passPoint.y)).toBeLessThan(65);
        await captureEvidence(page, testInfo, '七大恨-02c-势力图选择军屯.png');
        await page.getByTestId('qidahen-view-terrain').click();
        await expect(page.getByTestId('qidahen-turn-choice')).toHaveAttribute('data-turn-step', 'farm-target');
        await expect(page.getByTestId('qidahen-turn-confirm')).toBeEnabled({ timeout: 15000 });
        await page.getByTestId('qidahen-turn-confirm').click();
        await expect.poll(async () => {
            const state = await getMatchState(new URL(page.url()).pathname.split('/').pop()!, page);
            const core = state.core as { regions?: Array<{ id: string; troops: number }>; factions?: Record<string, { handCount?: number }> };
            const region = core.regions?.find((candidate) => candidate.id === farmTargetId);
            return region?.troops === farmTargetState.troopsBefore + 1
                && typeof farmTargetState.mingHandBefore === 'number'
                && core.factions?.ming?.handCount === farmTargetState.mingHandBefore + 2;
        }, { timeout: 15000, message: '确认真人选择军屯后部队增加一支且抽取两张手牌' }).toBe(true);
        await captureEvidence(page, testInfo, '七大恨-首页进入并完成首回合-03-完成真实军屯行动.png');
        await expect(page.getByTestId('qidahen-turn-option-finish-slot')).toBeVisible({ timeout: 15000 });
        await page.getByTestId('qidahen-turn-option-finish-slot').click();
        await expect(page.getByTestId('qidahen-turn-option-skip-hand')).toBeVisible({ timeout: 15000 });
        await page.getByTestId('qidahen-action-raid').click();
        await captureEvidence(page,testInfo,'七大恨-突袭起点.png');
        await clickRaidRegion(page, 'city-region-15');
        await expect.poll(async () => (await getMatchState(new URL(page.url()).pathname.split('/').pop()!, page)).core.regionFocusState?.lockedSourceRegionId).toBe('city-region-15');
        const aimed=await campaignPoint(page,'city-region-7');
        await page.mouse.click(aimed.x,aimed.y,{button:'right'});
        await expect.poll(async () => (await getMatchState(new URL(page.url()).pathname.split('/').pop()!, page)).core.regionFocusState?.currentTargetRegionId).toBe('city-region-7');
        const matchId = new URL(page.url()).pathname.split('/').pop()!;
        await expect(page.locator('[data-qh-label="city-region-15"]')).toHaveAttribute('data-order','source');
        await expect(page.locator('[data-qh-label="city-region-7"]')).toHaveAttribute('data-order','selected');
        await expect(page.getByTestId('qidahen-battle-approach')).toBeVisible();
        await captureEvidence(page,testInfo,'七大恨-突袭路线.png');
        await page.getByTestId('qidahen-action-payment-cancel').click();
        await expect(page.getByTestId('qidahen-action-raid')).toBeEnabled();
        const homeArmy=page.locator('[data-qidahen-map-token-region="city-region-15"][data-qidahen-army-face="front"]').first();
        await homeArmy.click();
        await expect(page.getByTestId('qidahen-army-choice')).toBeVisible();
        await expect(page.locator('[data-qh-label="city-region-7"]')).toHaveAttribute('data-order','enemy');
        await captureEvidence(page,testInfo,'七大恨-直接点兵.png');
        await clickRaidRegion(page,'city-region-7');
        await expect(page.locator('[data-qh-label="city-region-7"]')).toHaveAttribute('data-order','selected');
        await expect(page.getByTestId('qidahen-action-payment-confirm')).toBeDisabled();
        await expect(page.getByTestId('qidahen-action-payment-hint')).toContainText('叶赫部');
        const beforeAttack = await getMatchState(matchId, page);
        const defenderId = beforeAttack.core.factions?.mongol?.playerId;
        expect(defenderId).toBeTruthy();
        expect(defenderId).not.toBe('0');
        const target = (beforeAttack.core.regions as Array<{ id: string; controller: string; troops: number }>)
            .find(region => region.id === 'city-region-7');
        expect(target).toMatchObject({ controller: 'mongol', troops: expect.any(Number) });
        expect(target!.troops).toBeGreaterThan(0);
        const knownEvents = new Set(readMatchEntries(beforeAttack).map(entry => entry.id));
        await payRaidCards(page, 1, async()=>{
            const selected=page.locator('.qh-hand [data-qidahen-hand-card-selected="true"]');
            await expect(selected).toHaveCount(1);
            await expect(selected).toHaveCSS('outline-width','4px');
            await selected.evaluate(async node=>{await Promise.all(node.getAnimations().filter(a=>a.effect?.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>undefined)));});
            const cardBox=await selected.boundingBox();
            const tray=await page.getByTestId('qidahen-hand-interaction-tray').boundingBox();
            expect(tray!.y+tray!.height,'支付说明不能被抬起的手牌盖住').toBeLessThan(cardBox!.y-4);
            await captureEvidence(page,testInfo,'七大恨-突袭支付.png');
        });
        let latestDefenseDiagnostic: unknown;
        let defenseOption: string | undefined;
        await expect.poll(async () => {
            const state = await getMatchState(matchId, page);
            const freshEvents = readMatchEntries(state).filter(entry => !knownEvents.has(entry.id));
            latestDefenseDiagnostic = { defenderId, pending: state.core.pendingTargetAction,
                postBattle: state.core.postBattleSelection,
                events: freshEvents.map(entry => entry.event).filter(event => event.type === 'SYS_INTERACTION_RESOLVED') };
            const defense = freshEvents.find(entry => {
                const event = entry.event as { type?: string; payload?: { playerId?: string; sourceId?: string; optionId?: string } };
                return !knownEvents.has(entry.id) && event.type === 'SYS_INTERACTION_RESOLVED'
                    && !!event.payload && event.payload.playerId === defenderId && event.payload.sourceId === 'qidahen:pending-target'
                    && (['defender-fight', 'defender-sortie', 'defender-hold-city'].includes(event.payload.optionId ?? '')
                        || (event.payload.optionId ?? '').startsWith('cavalry-evasion:'));
            });
            defenseOption = (defense?.event as { payload?: { optionId?: string } } | undefined)?.payload?.optionId;
            return defenseOption !== undefined;
        }, { timeout: 30000, message: '等待蒙古 AI 自主选择防守方式' }).toBe(true).catch(error => {
            throw new Error(`${String(error)}\n防守诊断：${JSON.stringify(latestDefenseDiagnostic)}`);
        });
        console.log(`[QIDAHEN_AI_DEFENSE] ${defenseOption}`);
        const fight = page.getByTestId('qidahen-resolve-pending-action');
        const postBattle = page.getByTestId('qidahen-post-battle-selection');
        await expect.poll(async () => {
            const pass = page.getByTestId('qidahen-resolve-pending-action-tactic-pass');
            if (await pass.isVisible() && await pass.isEnabled()) await pass.click();
            return await fight.isVisible() || await postBattle.isVisible();
        }, { timeout: 15000 }).toBe(true);
        if (await fight.isVisible()) {
            const troop = page.locator('[data-testid^="qidahen-map-token-"][data-pending-committed-selectable="true"]').first();
            if (await troop.isVisible().catch(() => false)) await troop.click();
            await expect(fight).toBeEnabled({ timeout: 15000 });
            await fight.click();
        }
        await expect(page.getByTestId('qidahen-raid-intent')).toHaveCount(0, { timeout: 30000 });
        await expect.poll(async () => {
            const current = await getMatchState(matchId, page);
            return current.core.pendingTargetAction == null;
        }, { timeout: 30000, message: '等待突袭待结算状态清除' }).toBe(true);
        if (defenseOption?.startsWith('cavalry-evasion:')) {
            const retreatId = defenseOption.slice('cavalry-evasion:'.length);
            const retreatBefore = (beforeAttack.core.regions as Array<{ id: string; troops: number }>)
                .find(region => region.id === retreatId);
            expect(retreatBefore, 'AI 选择的避战地区必须存在').toBeDefined();
            await expect.poll(async () => {
                const state = await getMatchState(matchId, page);
                const retreat = (state.core.regions as Array<{ id: string; troops: number }>)
                    .find(region => region.id === retreatId);
                return retreat?.troops ?? -1;
            }, { timeout: 15000, message: '确认避战骑兵实际到达所选地区' }).toBeGreaterThan(retreatBefore!.troops);
            await expect(postBattle).toBeVisible({ timeout: 15000 });
        }
        if (await postBattle.isVisible().catch(() => false)) {
            const position = await postBattle.boundingBox();
            expect(position!.x).toBeGreaterThan(page.viewportSize()!.width / 2);
            await captureEvidence(page, test.info(), '七大恨-战后部署.png');
            await page.getByTestId('qidahen-post-battle-mode-occupy').click();
            await page.locator('button[data-testid^="qidahen-post-battle-choice-"]').first().click();
            await expect(postBattle.locator('[aria-pressed=true]')).toHaveCount(1);
            await expect(page.getByTestId('qidahen-post-battle-confirm')).toBeInViewport();
            expect(await postBattle.evaluate(node=>node.scrollHeight-node.clientHeight)).toBeLessThan(2);
            await captureEvidence(page,testInfo,'七大恨-战后选择.png');
            await page.getByTestId('qidahen-post-battle-confirm').click();
            await expect(postBattle).toHaveCount(0, { timeout: 15000 });
        }
        await expect.poll(async () => (await getMatchState(matchId, page)).core.postBattleSelection ?? null,
            { timeout: 15000, message: '战后不能遗留待处理选择' }).toBeNull();
    });
});

test('七大恨 · 联机战役从首页到正式胜负',async({page,context},info)=>{
    test.setTimeout(420000);
    await setChineseLocale(context);
    await disableTutorial(context);
    await recordCampaignAudio(context);
    await resetMatchStorage(context,'__qidahen_campaign__');
    await page.setViewportSize({width:1600,height:900});
    const ui=(id:string)=>page.getByTestId('qidahen-'+id);
    const pause=(ms=950)=>page.waitForTimeout(ms);
    const click=async(id:string)=>{
        const button=ui(id);
        await expect(button).toBeVisible({timeout:30000});
        await pause(800);
        await button.click({timeout:6500});
        await page.mouse.move(1070,580);
    };
    const start=Date.now();
    const mark=(label:string,data:object={})=>{
        const item={label,time:Date.now()-start,wall:Date.now(),visible:{url:page.url()},...data};
        appendFileSync(info.outputPath('campaign.jsonl'),JSON.stringify(item)+'\n');
        console.log('战役',item.time,label);
    };
    mark('进入大厅');
    await ensureLobbyReady(page);
    await pause();
    await openQidahenCreateRoomModal(page);
    await page.getByTestId('create-room-modal').last().getByRole('button',{name:/加入 AI/}).click();
    await pause();
    await page.getByTestId('create-room-confirm-button').click();
    mark('选剧本与阵营');
    const id=await chooseOpening(page);
    const read=async()=>await getMatchState(id,page) as MatchState<QidahenCore>;
    const check=async(label:string)=>{
        const state=await read();
        expect(state.sys.matchId).toBe(id);
        expect(new URL(page.url()).pathname.endsWith('/match/'+id)).toBe(true);
        mark(label,{authoritative:{matchId:state.sys.matchId,year:state.core.currentYear,actor:state.core.currentPlayer,
            victory:state.core.victoryStatus,gameover:state.sys.gameover}});
        return state;
    };
    await check('双方开局');
    const watch=ui('watch');
    await expect(watch.locator('[aria-live]')).toBeVisible({timeout:35000});
    let text='';
    const wheel=ui('wheel-move-target-move-1-free');
    const result=page.getByTestId('endgame-overlay');
    const respond=async()=>{
        if(await watch.isVisible()){
            const line=await watch.locator('[aria-live]').textContent({timeout:800}).catch(()=>null);
            if(line&&line!==text){text=line;mark('旁观 '+line);}
            return;
        }
        if(await ui('hand-limit-discard-selection').isVisible()){
            const selection=(await read()).core.handLimitDiscardSelection!;
            const hand=page.locator('.qh-hand .qidahen-hand-card');
            await expect.poll(()=>hand.evaluateAll(nodes=>nodes.length>0&&nodes.every(n=>['none','0deg'].includes(getComputedStyle(n).rotate)))).toBe(true);
            mark('年中整理手牌',{count:selection.requiredDiscardCount});
            await pause();
            await selectExposedCards(page,selection.requiredDiscardCount);
            await click('resolve-hand-limit-discard');
            await expect(ui('hand-limit-discard-selection')).toBeHidden();
            return;
        }
        for(const action of ['turn-option-skip-character','resolve-pending-action-defender-fight','resolve-pending-action-tactic-pass','resolve-pending-action']){
            const target=ui(action);
            if(action==='resolve-pending-action'&&await target.isVisible()&&await target.isDisabled()){
                const unit=page.locator('[data-testid^="qidahen-map-token-"][data-pending-committed-selectable="true"]').first();
                await expect(unit).toBeVisible();
                await pause();
                await unit.click({timeout:5000});
                mark('选派出战部队');
                await expect(target).toBeEnabled({timeout:6500});
            }
            if(await target.isVisible()&&await target.isEnabled()){
                mark('响应 '+await target.innerText());
                await click(action);
                return;
            }
        }
    };
    await expect.poll(async()=>{
        await respond();
        return await wheel.isVisible()&&!await watch.isVisible()&&!await ui('battle-table').isVisible();
    },{timeout:145000,intervals:[320]}).toBe(true);
    const initial=await check('接手大明');
    expect(initial.core.currentPlayer).toBe(initial.core.factions.ming.playerId);
    const move=initial.core.wheelMoveChoices.find(m=>getQidahenWheelDestination(initial.core.actionWheelPosition,m.steps).kind==='reclaim-farm');
    if(!move)throw new Error('本轮无军屯落点 '+initial.core.actionWheelPosition);
    await click('wheel-move-target-'+move.id);
    if(move.steps===2)await click('wheel-opponent-mongol');
    await click('turn-option-military-farm');
    await expect(ui('turn-choice')).toHaveAttribute('data-turn-step','farm-target');
    const source='city-region-15', capital='city-region-13';
    await pause();
    await clickMapRegionById(page,source);
    await click('turn-confirm');
    await expect.poll(async()=>(await read()).core.regions.find(r=>r.id===source)?.troops)
        .toBe(initial.core.regions.find(r=>r.id===source)!.troops+1);
    await click('turn-option-finish-slot');
    await expect(ui('action-raid')).toBeEnabled({timeout:20000});
    await pause();
    await check('军屯完成');
    const yehe='city-region-7';
    let upgraded=false;
    const research=async(c:QidahenCore)=>{
        const cards=c.handCards.filter(card=>card.faction==='ming'&&card.originDeck!=='korea');
        const tech=cards.find(card=>card.armamentId==='infantry-armor')??cards.find(card=>card.cardKind==='armament'&&card.armamentId&&card.armamentId!=='artillery-tech');
        if(!tech)throw new Error('军备路线未抽到可研发的军备 '+cards.map(x=>x.label));
        const payment=cards.find(card=>card.cardKind==='silver')??cards.find(card=>card.id!==tech.id&&card.cardKind!=='armament');
        if(!payment)throw new Error('缺少弃牌');
        const level=(state:QidahenCore)=>state.factions.ming.armaments.find(a=>a.id===tech.armamentId)?.level??0;
        const play=async(card:typeof tech)=>{
            const btn=ui('hand-card-'+card.id);
            await btn.hover({position:{x:16,y:30}});
            await pause(1200);
            await btn.click({position:{x:16,y:30},timeout:6000});
            await page.mouse.move(1050,490);
            await expect(ui('hand-card-shell-'+card.id)).toHaveAttribute('data-qidahen-hand-card-selected','true');
        };
        mark('打出军备',{tech:tech.label,from:level(c),payment:payment.label,hand:cards.map(card=>card.label)});
        await play(tech);
        await expect(ui('action-payment-confirm')).toBeDisabled();
        await play(payment);
        await expect(ui('action-payment-confirm')).toBeEnabled();
        await pause(1500);
        await click('action-payment-confirm');
        await expect(ui('played-card')).toContainText(tech.label);
        await expect(ui('played-card').locator('[data-card-atlas-frame]')).toBeInViewport({ratio:0.95});
        await expect.poll(async()=>level((await read()).core),{timeout:10000}).toBe(level(c)+1);
        const after=(await read()).core;
        for(const card of [tech,payment]){
            expect(after.handCards.some(h=>h.id===card.id)).toBe(false);
            await expect(ui('hand-card-'+card.id)).toBeHidden();
        }
        expect(after.factions.ming.discardPile.some(card=>card.id===payment.id)).toBe(true);
        expect(after.factions.ming.discardPile.some(card=>card.id===tech.id)).toBe(false);
        expect(after.factions.ming.armaments.find(a=>a.id===tech.armamentId)?.sourceCardDefIds).toContain(tech.cardDefId);
        mark('研发完成',{tech:tech.label,level:level(after),discard:payment.label});
        upgraded=true;
        await pause(1400);
    };
    for(let turn=0;turn<5;turn++){
        const {core}=await check(turn===1?'准备研发':'准备突袭');
        const forward=[yehe,'city-region-15-liaodong'].find(id=>core.regions.some(r=>r.id===id&&r.controller==='ming'&&r.troops>0));
        const from=forward??source;
        const target=forward?capital:yehe;
        const army=page.locator('[data-qidahen-map-token-region="'+from+'"][data-qidahen-army-face="front"]').first();
        if(turn===1)await research(core);
        else {
            await army.click({timeout:9000});
            await expect(ui('army-choice')).toBeVisible();
            await pause();
            await clickRaidRegion(page,target);
            mark(forward?'突袭建州':'突袭叶赫部');
            await pause();
            await payRaidCards(page,1,()=>pause());
        }
        await expect.poll(async()=>{
            if(await result.isVisible())return true;
            if(await ui('post-battle-mode-occupy').isVisible()){
                await click('post-battle-mode-occupy');
                const leave=page.locator('button[data-testid^="qidahen-post-battle-choice-"]').first();
                await pause();
                await leave.click();
                mark('占领');
                await click('post-battle-confirm');
                await expect(ui('post-battle-confirm')).toBeHidden();
            }else await respond();
            if(await ui('turn-option-skip-hand').isVisible()&&!await ui('battle-table').isVisible()){
                const c=(await read()).core;
                if(!c.pendingTargetAction&&!c.postBattleSelection&&c.factionActionUsed)await click('turn-option-skip-hand');
            }
            return await result.isVisible()||await wheel.isVisible()&&!await watch.isVisible()&&!await ui('battle-table').isVisible();
        },{timeout:115000,intervals:[430]}).toBe(true);
        if(await result.isVisible())break;
        await check('再次接手');
        await click('wheel-move-target-move-1-free');
        await click('turn-option-finish-slot');
        if(await ui('turn-option-decline-bonus').isVisible())await click('turn-option-decline-bonus');
        await expect(ui('action-raid')).toBeEnabled({timeout:15000});
    }
    await expect(result).toBeVisible();
    expect(upgraded).toBe(true);
    const final=await check('胜负结算');
    expect(final.core.victoryStatus).toMatchObject({winnerFactionId:'ming',condition:'military'});
    expect(final.sys.gameover).toMatchObject({winner:final.core.factions.ming.playerId});
    await expect(page.getByTestId('endgame-overlay-content')).toContainText('胜利');
    await pause(4200);
    await saveCampaignAudio(page,info,'campaign');
    mark('结束');
});
