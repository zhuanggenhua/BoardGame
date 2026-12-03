import { expect, test } from '@playwright/test';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { appendFileSync } from 'node:fs';
import { GameTransportClient } from '../../src/engine/transport/client';
import { initContext, getGameServerBaseURL, joinMatchViaAPI } from '../helpers/common';
import { getMatchState } from '../helpers/state-injection';
import { startSourceSession, captureEvidenceSourceIdentity, releaseSourceSession } from '../framework/sourceIdentity';
import { chooseFateIdentity, waitForFateServantReferences } from './identitySelection';
import { clickMapControl } from './onlineRepresentativeBoard';
import { FateDominationDomain } from '../../src/games/fate-domination/domain';
import { buildFateAiLegalActions } from '../../src/games/fate-domination/ai';
import { fateRidingCandidates } from '../../src/games/fate-domination/domain/ridingChoice';
import { fateAttackManaCost, projectFateAttackSelection } from '../../src/games/fate-domination/domain/attackSelection';
import { capFateMana } from '../../src/games/fate-domination/domain/rules';
import { calculateFatePower } from '../../src/games/fate-domination/domain/power';
import { canTriggerFateCopySkill, fateCopyCandidates } from '../../src/games/fate-domination/domain/copyEffects';
import { isFateArmyChoice } from '../../src/games/fate-domination/domain/armyChoice';
import { FATE_ATTACK_BY_ID } from '../../src/games/fate-domination/data';
import { createEvidenceScreenshotRun, promoteEvidenceScreenshotRun, type EvidenceScreenshotIndexEntry } from '../framework/evidenceScreenshots';

test.use({ viewport: { width: 1600, height: 900 }, actionTimeout: 15000, trace: 'off' });

const traceSmoke = process.env.FATE_GOLDEN_TRACE_SMOKE === '1';
const progressSmoke = process.env.FATE_GOLDEN_PROGRESS_SMOKE === '1';
const combatSmoke = process.env.FATE_GOLDEN_COMBAT_SMOKE === '1';
const evidenceCategory = traceSmoke || progressSmoke || combatSmoke ? 'independent' : 'golden';

test(`同一正式联网房间双浏览器使用已完成角色完成全流程并抵达终局${traceSmoke ? '（骑乘记录短诊断）' : ''}${progressSmoke ? '（开局日志短诊断）' : ''}${combatSmoke ? '（逐张选牌日志短诊断）' : ''}`, async ({ browser, page, context, baseURL }, testInfo) => {
    test.setTimeout(1200000);
    await initContext(context, { skipImageGate: false, blockLobbySocket: false });
    const secondContext = await browser.newContext({ viewport: { width: 1600, height: 900 } });
    await initContext(secondContext, { skipImageGate: false, blockLobbySocket: false });
    await startSourceSession(context, baseURL!);
    await startSourceSession(secondContext, baseURL!);
    const second = await secondContext.newPage();
    const server = getGameServerBaseURL();
    const guest = `fate-golden-dual-${Date.now()}`;

    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.locator('[data-game-id="fate-domination"] .platform-game-open').first().click();
    await page.getByTestId('game-details-open-create-room').first().click();
    const room = page.getByTestId('create-room-modal').last();
    await room.getByRole('button', { name: '3人', exact: true }).click();
    const createResponse = page.waitForResponse(response => response.url().endsWith('/games/fate-domination/create') && response.request().method() === 'POST');
    await room.getByTestId('create-room-confirm-button').click();
    const response = await createResponse;
    expect(response.ok()).toBe(true);
    const created = await response.json();
    const matchId = created.matchID as string;
    await page.waitForURL(new RegExp(`/play/fate-domination/match/${matchId}\\?playerID=0`), { timeout: 45000 });

    const credential = async (target: typeof page) => target.evaluate(id => {
        const raw = localStorage.getItem(`match_creds_${id}`);
        return raw ? (JSON.parse(raw) as { credentials?: string }).credentials : undefined;
    }, matchId);
    await expect.poll(() => credential(page), { timeout: 15000 }).toBeTruthy();
    const firstKey = (await credential(page))!;

    await second.goto('/', { waitUntil: 'domcontentloaded' });
    await second.locator('[data-game-id="fate-domination"] .platform-game-open').first().click();
    await expect(second.getByTestId(`room-list-join-${matchId}`)).toBeVisible({ timeout: 30000 });
    await second.getByTestId(`room-list-join-${matchId}`).click();
    await second.waitForURL(new RegExp(`/play/fate-domination/match/${matchId}\\?playerID=1`), { timeout: 45000 });
    await expect.poll(() => credential(second), { timeout: 15000 }).toBeTruthy();
    const secondKey = (await credential(second))!;

    const thirdKey = await joinMatchViaAPI(page, 'fate-domination', matchId, '2', '第三席', `${guest}-third`);
    expect(thirdKey).toBeTruthy();
    const errors: string[] = [];
    const third = new GameTransportClient({ server, matchID: matchId, playerID: '2', credentials: thirdKey!, onError: error => errors.push(error) });

    const observedEvents = new Map<number, any>();
    const readFor = async (playerId: '0' | '1') => {
        const key = playerId === '0' ? firstKey : secondKey;
        const state = await getMatchState(matchId, undefined, { playerId, credentials: key }) as any;
        for (const entry of state.sys.eventStream?.entries ?? []) observedEvents.set(entry.id, entry);
        return state;
    };
    const read = () => readFor('0');
    const readSecond = () => readFor('1');

    const chooseCombatPair = (state: any, playerId: string, weakest: boolean, avoidDefIds?: ReadonlySet<string>) => {
        const actor = state.core.players[playerId];
        const ranked = buildFateAiLegalActions({ state, playerId }).flatMap(action => action.commands)
            .filter(command => command.type === 'CONFIRM_ATTACK')
            .map(command => ({ command, selection: command.payload as { cardIds: string[]; faceDownIds: string[] } }))
            .filter(({ selection }) => selection.cardIds.every(id => actor.hand.some((card: { id: string }) => card.id === id)))
            .sort((a, b) => {
                const penalty = ({ selection }: typeof a) => avoidDefIds
                    ? selection.cardIds.filter(id => avoidDefIds.has(actor.hand.find((c: { id: string; definitionId: string }) => c.id === id)?.definitionId ?? '')).length
                    : 0;
                const penDiff = penalty(a) - penalty(b);
                if (penDiff !== 0) return penDiff;
                const power = ({ selection }: typeof a) => calculateFatePower(projectFateAttackSelection(state.core, playerId, selection), playerId, selection.cardIds);
                return (weakest ? 1 : -1) * (power(a) - power(b));
            });
        return ranked[0]?.command;
    };

    const run = await createEvidenceScreenshotRun(testInfo, { requireChineseName: true });
    const browserContexts = [{ id: `${run.runId}:seat-0`, playerId: '0' }, { id: `${run.runId}:seat-1`, playerId: '1' }];
    const contractBytes = evidenceCategory === 'golden' ? await readFile(path.resolve('e2e/fate-domination/golden-capture-contract.json')) : undefined;
    if (contractBytes) await writeFile(path.join(run.stagingDir, 'capture-contract.json'), contractBytes);
    const captureContract = contractBytes ? { sha256: createHash('sha256').update(contractBytes).digest('hex') } : undefined;
    const media: EvidenceScreenshotIndexEntry[] = [];
    const shots: Array<{ id: string; action: string; matchId: string; playerId: string; round: number; phase: string; path: string; notSelectedReason?: string; sha256: string }> = [];
    const actionSteps: object[] = [];
    const progressLogFile = path.join(run.stagingDir, 'action-progress.jsonl');
    await writeFile(progressLogFile, `${JSON.stringify({ kind: 'start', matchId, sourceRun: run.runId, sourceStatus: 'pending', startedAt: new Date().toISOString() })}\n`);
    const chainId = 'fate-dual-online-complex-effects';

    const visualStates: Record<string, { id: string; change: 'layout' | 'panel' | 'interaction-mode' | 'target-highlight' | 'error' }> = {
        '自选御主与从者': { id: 'identity-selection', change: 'panel' },
        '前哨选择部署点': { id: 'deployment-targets', change: 'target-highlight' },
        '部署后地图上的角色': { id: 'deployed-pawn', change: 'layout' },
        '御主战略部署抽牌后': { id: 'master-draw-hand', change: 'layout' },
        '言峰绮礼监督者形态窥视职阶': { id: 'kirei-supervisor-form', change: 'panel' },
        '行动阶段移动前的位置': { id: 'movement-entry', change: 'interaction-mode' },
        '行动阶段选择移动目的地': { id: 'movement-targets', change: 'target-highlight' },
        '混选攻击与技能的出牌草稿': { id: 'mixed-attack-draft', change: 'interaction-mode' },
        '撤回普通牌后的出牌草稿': { id: 'mixed-attack-retracted', change: 'interaction-mode' },
        '骑乘选择追加手牌': { id: 'riding-choice', change: 'interaction-mode' },
        '骑乘选中追加牌的费用草稿': { id: 'riding-selected', change: 'interaction-mode' },
        '骑乘追加确认后结算费用': { id: 'riding-committed', change: 'interaction-mode' },
        '不为一己之荣光直选已展示牌': { id: 'glory-copy-choice', change: 'target-highlight' },
        '不为一己之荣光生效与执行者形态': { id: 'glory-copy-active', change: 'interaction-mode' },
        '王之军势属性分配选择弹窗': { id: 'army-choice', change: 'panel' },
        '王之军势激活五张临时基础攻击': { id: 'army-active', change: 'layout' },
        '无穷的武练战斗直选同战场攻击': { id: 'martial-copy-choice', change: 'target-highlight' },
        '无穷的武练复制生效与执行者结算': { id: 'martial-copy-active', change: 'interaction-mode' },
        '同一联网房间到达终局': { id: 'terminal-result', change: 'panel' },
    };
    const repeatedStates: Record<string, string> = {
        '骑乘撤回追加牌': '回到已记录的骑乘未选状态；撤回与权威状态变化由动作记录证明。',
    };
    const visualActionIds: Record<string, string> = {
        'identity-selection': 'identity-select',
        'deployment-targets': 'outpost-entry',
        'deployed-pawn': 'deploy-workshop',
        'master-draw-hand': 'master-strategy',
        'kirei-supervisor-form': 'kirei-supervisor-peek',
        'movement-entry': 'action-entry',
        'movement-targets': 'move-choose',
        'mixed-attack-draft': 'mixed-draft',
        'mixed-attack-retracted': 'retract-ordinary',
        'riding-choice': 'riding-open',
        'riding-selected': 'riding-select',
        'riding-committed': 'riding-confirm',
        'glory-copy-choice': 'glory-open',
        'glory-copy-active': 'glory-confirm',
        'army-choice': 'army-open',
        'army-active': 'army-confirm',
        'martial-copy-choice': 'martial-open',
        'martial-copy-active': 'martial-confirm',
        'terminal-result': 'terminal',
    };

    const snapshotAction = async (target: typeof page, playerId: string, knownState?: any) => {
        const current = knownState ?? (playerId === '1' ? await readSecond() : await read());
        const visible = await target.evaluate(() => ({
            round: document.querySelector('.fd-runtime-round')?.textContent?.trim() ?? '',
            primary: document.querySelector('[data-testid="fate-domination-primary-action"]')?.textContent?.trim() ?? '',
            mana: document.querySelector('[data-testid="fate-self-mana"]')?.textContent?.trim() ?? '',
            pawns: Array.from(document.querySelectorAll('button.fd-runtime-pawn')).map(node => node.getAttribute('aria-label')),
            selectedPawns: Array.from(document.querySelectorAll('button.fd-runtime-pawn[aria-pressed="true"]')).map(node => node.getAttribute('aria-label')),
            ridingOpen: Boolean(document.querySelector('[data-riding-choice="true"]')),
            armyOpen: Boolean(document.querySelector('[data-testid="fate-army-choice"]')),
            faceDownMode: Array.from(document.querySelectorAll('button')).find(button => button.getAttribute('aria-label') === '暗置选牌' || button.textContent?.trim() === '暗置选牌')?.getAttribute('aria-pressed') === 'true',
            sealDialogOpen: Boolean(document.querySelector('.fd-runtime-seal-choice')),
            sealSelection: document.querySelector('.fd-runtime-seal-options button[aria-pressed="true"]')?.textContent?.trim() ?? null,
            postBattleSelection: document.querySelector('[role="dialog"][aria-label="战后恢复令咒"] button[aria-pressed="true"]')?.textContent?.trim() ?? null,
            selectedIdentity: Array.from(document.querySelectorAll('[data-testid^="fate-setup-"][aria-pressed="true"]')).map(node => node.getAttribute('data-testid')),
            staged: Array.from(document.querySelectorAll('[data-card-zone="staged"], [data-card-zone="staged-skill"]')).map(node => node.getAttribute('aria-label')),
            copyCandidatesCount: document.querySelectorAll('[aria-label^="选择复制 "]').length,
            playAreaText: document.querySelector('[data-testid="fate-play-area"]')?.textContent?.trim() ?? '',
        }));
        const player = current.core.players[playerId];
        const browserContext = target === page ? browserContexts[0] : browserContexts[1];
        return {
            visible: {
                ...visible,
                url: target.url(),
                viewerId: browserContext.playerId,
                browserContextId: browserContext.id,
                gameOver: current.sys.gameover ? await target.getByRole('region', { name: '圣杯战争结果' }).isVisible() : false,
            },
            authoritative: {
                matchId, playerId, round: current.core.round, phase: current.core.phase, currentPlayerId: current.core.currentPlayerId,
                stateFingerprint: createHash('sha256').update(JSON.stringify({ core: current.core, interaction: current.sys.interaction.current })).digest('hex'),
                mana: player.mana, handCount: player.hand?.length, locationId: player.locationId, commandSpells: player.commandSpells,
                isRevealed: player.isRevealed, activeAttackIds: player.activeAttackIds, temporaryAttackIds: player.temporaryAttackIds ?? [],
                activeSkills: player.activeSkills, copiesCount: current.core.ruleState?.copies?.length ?? 0,
                normalAttackPlayed: player.normalAttackPlayed, gameOver: Boolean(current.sys.gameover),
            },
        };
    };

    const recordAction = (id: string, action: string, before: Awaited<ReturnType<typeof snapshotAction>>,
        after: Awaited<ReturnType<typeof snapshotAction>>, assertions: Array<{ name: string; actual: unknown; expected: unknown }>) => {
        for (const assertion of assertions) expect(assertion.actual, `${id}: ${assertion.name}`).toEqual(assertion.expected);
        const step = { id, action, before, after, assertions };
        actionSteps.push(step);
        appendFileSync(progressLogFile, `${JSON.stringify({ kind: 'step', at: new Date().toISOString(), ...step })}\n`);
    };

    let progressStep = 0;
    const markProgressStart = (snapshot: Awaited<ReturnType<typeof snapshotAction>>) => {
        appendFileSync(progressLogFile, `${JSON.stringify({ kind: 'progress-start', at: new Date().toISOString(),
            round: snapshot.authoritative.round, phase: snapshot.authoritative.phase, playerId: snapshot.authoritative.playerId,
            viewerId: snapshot.visible.viewerId, primary: snapshot.visible.primary })}\n`);
    };
    const recordProgress = async (target: typeof page, playerId: string, action: string, before: Awaited<ReturnType<typeof snapshotAction>>) => {
        const after = await snapshotAction(target, playerId);
        recordAction(`progress-${++progressStep}`, action, before, after, [
            { name: '动作后正式状态变化', actual: after.authoritative.stateFingerprint !== before.authoritative.stateFingerprint, expected: true },
        ]);
    };

    const capture = async (target: typeof page, name: string, effectReference?: string, description?: string) => {
        const ui = visualStates[name];
        expect(Boolean(ui || repeatedStates[name]), `截图 ${name} 必须先声明状态或不选原因`).toBe(true);
        await expect(target.locator('[data-fate-card-loading]')).toHaveCount(0, { timeout: 30000 });
        const state = await read();
        if (!name.includes('监督者') && !name.includes('详情')) await target.mouse.move(12, 12);
        const file = `${String(shots.length + 1).padStart(2, '0')}-${name}.png`;
        const destination = path.join(run.stagingDir, file);
        await target.screenshot({ path: destination, animations: 'disabled' });
        const afterCapture = await read();
        expect({ round: afterCapture.core.round, situation: afterCapture.core.situation.id }, `截图 ${name} 期间不能跨轮或换局势`).toEqual({ round: state.core.round, situation: state.core.situation.id });
        const id = `capture-${ui?.id ?? shots.length + 1}`;
        shots.push({ id, action: name, matchId, playerId: target === page ? '0' : '1', round: state.core.round, phase: state.core.phase,
            path: file, notSelectedReason: repeatedStates[name], sha256: createHash('sha256').update(await readFile(destination)).digest('hex') });
        if (!ui) return;
        media.push({
            path: path.relative(process.cwd(), path.join(run.stableDir, file)).replace(/\\/g, '/'),
            chainId, chainStep: media.length + 1, stage: '独特界面态', role: 'main-flow',
            viewport: 'desktop', viewportSize: '1600x900', transition: name,
            description: description ?? name, uiStateId: ui.id, uiChange: ui.change, uiChangeReason: name,
            behaviorStepId: visualActionIds[ui.id] ?? id, requirements: [name], effectReference,
        });
    };

    const stageAndConfirmSelection = async (target: typeof page, playerId: '0' | '1', pair: { cardIds: string[]; faceDownIds: string[] }, skillPrefix = 'skill') => {
        let before = await snapshotAction(target, playerId);
        const skillIdSet = new Set(((await readFor(playerId)).core.players[playerId].skills as Array<{ id: string }>).map(s => s.id));
        for (const id of pair.cardIds) {
            const isSkill = skillIdSet.has(id);
            const mode = target.getByRole('button', { name: '暗置选牌', exact: true });
            const faceDown = !isSkill && pair.faceDownIds.includes(id);
            if ((await mode.getAttribute('aria-pressed') === 'true') !== faceDown) {
                await mode.click();
                if (combatSmoke) {
                    const afterMode = await snapshotAction(target, playerId);
                    recordAction(`progress-${++progressStep}`, `玩家 ${playerId} 切换${faceDown ? '暗置' : '明置'}选牌`, before, afterMode, [
                        { name: '选牌模式已切换', actual: afterMode.visible.faceDownMode, expected: faceDown },
                        { name: '切换未扣魔力', actual: afterMode.authoritative.mana, expected: before.authoritative.mana },
                    ]);
                    before = afterMode;
                }
            }
            const card = isSkill
                ? target.locator(`[data-card-zone="skill"][data-focus-card="${skillPrefix}-${playerId}-${id}"]`)
                : target.locator(`[data-card-zone="hand"][data-card-id="${id}"]`);
            await card.click({ position: { x: 12, y: 70 } });
            const staged = isSkill
                ? target.locator(`[data-card-zone="staged-skill"][data-focus-card="${skillPrefix}-${playerId}-${id}"]`)
                : target.locator(`[data-card-zone="staged"][data-card-id="${id}"]`);
            await expect(staged).toBeVisible();
            if (combatSmoke) {
                const afterSelection = await snapshotAction(target, playerId);
                recordAction(`progress-${++progressStep}`, `玩家 ${playerId} 选择出牌 ${id}`, before, afterSelection, [
                    { name: '所选牌在草稿区', actual: await staged.isVisible(), expected: true },
                    { name: '选牌未扣魔力', actual: afterSelection.authoritative.mana, expected: before.authoritative.mana },
                    { name: '选牌未提交普通攻击', actual: afterSelection.authoritative.normalAttackPlayed, expected: false },
                ]);
                before = afterSelection;
            }
        }
        await target.getByTestId('fate-domination-primary-action').click();
        await expect.poll(async () => (await readFor(playerId)).core.players[playerId].normalAttackPlayed, { timeout: 15000, intervals: [50, 100, 200] }).toBe(true);
        await recordProgress(target, playerId, `玩家 ${playerId} 确认出牌 ${JSON.stringify(pair)}`, before);
    };

    const restoreManaWithSeal = async (target: typeof page, playerId: '0' | '1', masterId: string) => {
        const before = await snapshotAction(target, playerId);
        await target.getByRole('button', { name: '使用令咒', exact: true }).click();
        const opened = await snapshotAction(target, playerId);
        recordAction(`progress-${++progressStep}`, `玩家 ${playerId} 打开令咒选择`, before, opened, [
            { name: '令咒选择已打开', actual: opened.visible.sealDialogOpen, expected: true },
            { name: '打开未消耗令咒', actual: opened.authoritative.commandSpells, expected: before.authoritative.commandSpells },
        ]);
        await target.getByRole('button', { name: /恢复魔力/ }).click();
        const selected = await snapshotAction(target, playerId);
        recordAction(`progress-${++progressStep}`, `玩家 ${playerId} 选择恢复魔力`, opened, selected, [
            { name: '恢复魔力选项已选', actual: selected.visible.sealSelection?.includes('恢复魔力'), expected: true },
            { name: '选择未消耗令咒', actual: selected.authoritative.commandSpells, expected: opened.authoritative.commandSpells },
        ]);
        await target.getByRole('button', { name: '确认使用', exact: true }).click();
        const expectedMana = capFateMana(masterId, before.authoritative.mana + 4);
        await expect.poll(async () => (await readFor(playerId)).core.players[playerId].mana).toBe(expectedMana);
        await expect(target.getByRole('button', { name: '确认使用', exact: true })).toBeHidden();
        const after = await snapshotAction(target, playerId);
        recordAction(`progress-${++progressStep}`, `玩家 ${playerId} 确认使用令咒恢复魔力`, selected, after, [
            { name: '魔力按规则恢复', actual: after.authoritative.mana, expected: expectedMana },
            { name: '实际消耗一枚令咒', actual: after.authoritative.commandSpells, expected: before.authoritative.commandSpells - 1 },
        ]);
    };

    const declinePostBattleRestore = async (target: typeof page, playerId: '0' | '1', interactionId: string, before: Awaited<ReturnType<typeof snapshotAction>>) => {
        const dialog = target.getByRole('dialog', { name: '战后恢复令咒' });
        await dialog.getByRole('button', { name: '不恢复', exact: true }).click();
        const selected = await snapshotAction(target, playerId);
        recordAction(`progress-${++progressStep}`, `玩家 ${playerId} 选择不恢复令咒`, before, selected, [
            { name: '不恢复选项已选', actual: selected.visible.postBattleSelection, expected: '不恢复' },
        ]);
        await dialog.getByRole('button', { name: '确认选择', exact: true }).click();
        await expect.poll(async () => (await read()).sys.interaction.current?.id).not.toBe(interactionId);
        await recordProgress(target, playerId, `玩家 ${playerId} 确认不恢复令咒`, selected);
    };

    const stepThirdClient = async (current: any, preferredDeploy?: string[]) => {
        await expect.poll(() => (third.latestState as any)?.core?.phase).toBe(current.core.phase);
        const choice = current.sys.interaction.current;
        if (choice) await expect.poll(() => (third.latestState as any)?.sys?.interaction?.current?.id).toBe(choice.id);
        else await expect.poll(() => (third.latestState as any)?.core?.currentPlayerId).toBe('2');
        const version = third.lastReceivedStateID;
        const peer = third.latestState as any;
        let peerAction = '';
        if (choice) {
            const option = choice.data.options.find((item: { disabled?: boolean }) => !item.disabled);
            expect(third.sendCommand('SYS_INTERACTION_RESPOND', { interactionId: choice.id, optionId: option.id })).toBe(true);
            peerAction = `响应选择 ${option.id}`;
        } else if (current.core.phase === 'outpost' && !peer.core.players['2'].locationId) {
            const candidates = preferredDeploy ?? ['shinto', 'miyama', 'workshop'];
            const locationId = candidates.find(id => FateDominationDomain.validate(peer, { type: 'DEPLOY_MASTER', playerId: '2', payload: { locationId: id } } as any).valid);
            expect(locationId).toBeTruthy();
            expect(third.sendCommand('DEPLOY_MASTER', { locationId })).toBe(true);
            peerAction = `部署到 ${locationId}`;
        } else if (current.core.phase === 'action' && !peer.core.players['2'].normalAttackPlayed) {
            const pair = chooseCombatPair(peer, '2', false);
            expect(third.sendCommand(pair?.type ?? 'PASS_ACTION', pair?.payload ?? {})).toBe(true);
            peerAction = pair ? `确认攻击 ${JSON.stringify(pair.payload)}` : '结束行动';
        } else if (current.core.phase === 'battle' && current.core.battleResolution?.step === 'locations') {
            const locationId = current.core.battleResolution.locationIds.find((id: string) => !current.core.resolvedLocations.includes(id));
            expect(third.sendCommand('RESOLVE_LOCATION', { locationId })).toBe(true);
            peerAction = `结算地点 ${locationId}`;
        } else {
            const command = current.core.phase === 'action' ? 'PASS_ACTION' : 'ADVANCE_PHASE';
            expect(third.sendCommand(command, {})).toBe(true);
            peerAction = command;
        }
        await expect.poll(() => third.lastReceivedStateID, { timeout: 15000 }).toBeGreaterThan(version);
        return peerAction;
    };

    try {
        third.connect();
        await expect.poll(() => third.isConnected && third.latestState).toBeTruthy();
        await expect(page.getByTestId('fate-domination-board')).toBeVisible({ timeout: 90000 });
        await expect(second.getByTestId('fate-domination-board')).toBeVisible({ timeout: 90000 });

        // 1. 第一批已完成角色自选：第一席 韦伯+伊斯坎达尔；第二席 言峰绮礼+兰斯洛特；第三席 阿尔托莉雅
        const beforeIdentity = await snapshotAction(page, '0');
        await chooseFateIdentity(page, 'master', 'm_waver');
        await expect(page.getByTestId('fate-setup-master-m_waver')).not.toHaveAttribute('aria-description', /实施中/);
        await chooseFateIdentity(page, 'servant', 'servant-rider');
        await expect(page.getByTestId('fate-setup-servant-servant-rider')).not.toHaveAttribute('aria-description', /实施中/);
        await waitForFateServantReferences(page);
        const afterIdentity = await snapshotAction(page, '0');
        recordAction('identity-select', '第一席在正式房间选择已完成角色韦伯与伊斯坎达尔', beforeIdentity, afterIdentity, [
            { name: '从者候选已选中', actual: await page.getByTestId('fate-setup-servant-servant-rider').getAttribute('aria-pressed'), expected: 'true' },
            { name: '选角草稿不改变权威魔力', actual: afterIdentity.authoritative.mana, expected: beforeIdentity.authoritative.mana },
        ]);
        await capture(page, '自选御主与从者', undefined, '韦伯与伊斯坎达尔自选完成，待确认身份');
        await page.getByTestId('fate-domination-primary-action').click();
        await expect.poll(async () => (await read()).core.currentPlayerId).toBe('1');
        const afterFirstIdentityConfirm = await snapshotAction(page, '0');
        recordAction('identity-confirm-first', '确认第一席身份并交给第二席', afterIdentity, afterFirstIdentityConfirm, [
            { name: '当前行动席为第二席', actual: afterFirstIdentityConfirm.authoritative.currentPlayerId, expected: '1' },
        ]);

        const beforeSecondIdentity = await snapshotAction(second, '1');
        await chooseFateIdentity(second, 'master', 'm_kirei');
        await expect(second.getByTestId('fate-setup-master-m_kirei')).not.toHaveAttribute('aria-description', /实施中/);
        await chooseFateIdentity(second, 'servant', 'servant-berserker');
        await expect(second.getByTestId('fate-setup-servant-servant-berserker')).not.toHaveAttribute('aria-description', /实施中/);
        await waitForFateServantReferences(second);
        const afterSecondIdentity = await snapshotAction(second, '1');
        recordAction('identity-select-second', '第二席选择已完成角色言峰绮礼与兰斯洛特', beforeSecondIdentity, afterSecondIdentity, [
            { name: '兰斯洛特候选已选中', actual: await second.getByTestId('fate-setup-servant-servant-berserker').getAttribute('aria-pressed'), expected: 'true' },
            { name: '选角未改魔力', actual: afterSecondIdentity.authoritative.mana, expected: beforeSecondIdentity.authoritative.mana },
        ]);
        await second.getByTestId('fate-domination-primary-action').click();
        await expect.poll(async () => (await read()).core.currentPlayerId).toBe('2');
        const afterSecondIdentityConfirm = await snapshotAction(second, '1');
        recordAction('identity-confirm-second', '确认第二席身份并交给第三席', afterSecondIdentity, afterSecondIdentityConfirm, [
            { name: '当前行动席为第三席', actual: afterSecondIdentityConfirm.authoritative.currentPlayerId, expected: '2' },
        ]);

        await expect.poll(() => (third.latestState as any)?.core?.currentPlayerId).toBe('2');
        const beforeThirdMasterVersion = third.lastReceivedStateID;
        expect(third.sendCommand('SELECT_MASTER', { masterId: 'm_shirou_emiya' })).toBe(true);
        await expect.poll(() => third.lastReceivedStateID, { timeout: 15000 }).toBeGreaterThan(beforeThirdMasterVersion);
        const beforeThirdServantVersion = third.lastReceivedStateID;
        expect(third.sendCommand('SELECT_SERVANT', { servantId: 'servant-saber' })).toBe(true);
        await expect.poll(() => third.lastReceivedStateID, { timeout: 15000 }).toBeGreaterThan(beforeThirdServantVersion);
        await expect.poll(async () => (await read()).core.players['2'].servantId).toBe('servant-saber');

        if (progressSmoke) {
            const beforeProgress = await snapshotAction(page, '2');
            markProgressStart(beforeProgress);
            expect(third.sendCommand('ADVANCE_PHASE', {})).toBe(true);
            await expect.poll(async () => (await read()).core.phase).toBe('outpost');
            await recordProgress(page, '2', '第三席确认阿尔托莉雅并进入前哨', beforeProgress);
            await captureEvidenceSourceIdentity(page, 'fate-domination');
            await captureEvidenceSourceIdentity(second, 'fate-domination');
            return;
        }

        const beforeOutpost = await snapshotAction(page, '0');
        expect(third.sendCommand('ADVANCE_PHASE', {})).toBe(true);
        await expect.poll(async () => (await read()).core.phase).toBe('outpost');
        const afterOutpost = await snapshotAction(page, '0');
        recordAction('outpost-entry', '第三席确认阿尔托莉雅并进入前哨', beforeOutpost, afterOutpost, [
            { name: '进入前哨阶段', actual: afterOutpost.authoritative.phase, expected: 'outpost' },
            { name: '第一席为韦伯与伊斯坎达尔', actual: [afterOutpost.authoritative.playerId, (await read()).core.players['0'].servantId], expected: ['0', 'servant-rider'] },
        ]);

        // 2. 前哨部署与韦伯战略部署 + 言峰绮礼监督者窥视职阶
        const firstDestination = page.locator('button[data-fate-destination="workshop"]:enabled').first();
        await expect(firstDestination).toBeVisible();
        await capture(page, '前哨选择部署点', undefined, '前哨亮起魔术工房、深山町与新都合法部署位');
        const beforeDeployment = await snapshotAction(page, '0');
        await firstDestination.click();
        await expect.poll(async () => (await read()).core.players['0'].locationId).toBe('workshop');
        await expect(page.getByRole('button', { name: '玩家1位于魔术工房', exact: true })).toBeVisible({ timeout: 15000 });
        const afterDeployment = await snapshotAction(page, '0');
        recordAction('deploy-workshop', '第一席部署到魔术工房', beforeDeployment, afterDeployment, [
            { name: '部署前未落位', actual: beforeDeployment.authoritative.locationId, expected: null },
            { name: '部署到魔术工房', actual: afterDeployment.authoritative.locationId, expected: 'workshop' },
        ]);
        await capture(page, '部署后地图上的角色', undefined, '韦伯棋子落位魔术工房并亮起战略部署');

        const beforeHandCount = afterDeployment.authoritative.handCount;
        const beforeMasterMana = afterDeployment.authoritative.mana;
        await page.getByRole('button', { name: '发动战略部署', exact: true }).click();
        await expect.poll(async () => (await read()).core.players['0'].hand.length).toBe(beforeHandCount + 2);
        const afterMasterDraw = await snapshotAction(page, '0');
        recordAction('master-strategy', '韦伯发动战略部署消耗1魔力抽取2张手牌', afterDeployment, afterMasterDraw, [
            { name: '消耗1魔力', actual: afterMasterDraw.authoritative.mana, expected: beforeMasterMana - 1 },
            { name: '手牌增加2张', actual: afterMasterDraw.authoritative.handCount, expected: beforeHandCount + 2 },
        ]);
        await capture(page, '御主战略部署抽牌后', '韦伯·维尔维特《战略部署》：前哨阶段支付1魔力抽2张牌。', '魔力减一、手牌由三张增至五张');
        await page.getByTestId('fate-domination-primary-action').click();
        await expect.poll(async () => (await read()).core.currentPlayerId).toBe('1');

        const fieldDestination = second.locator('button[data-fate-destination="miyama"]:enabled').first();
        await expect(fieldDestination).toBeVisible();
        const beforeSecondDeploy = await snapshotAction(second, '1');
        await fieldDestination.click();
        await expect.poll(async () => (await read()).core.players['1'].locationId).toBe('miyama');
        const afterSecondDeploy = await snapshotAction(second, '1');
        recordAction('deploy-second', '第二席言峰绮礼部署到深山町', beforeSecondDeploy, afterSecondDeploy, [
            { name: '第二席部署到深山町', actual: afterSecondDeploy.authoritative.locationId, expected: 'miyama' },
            { name: '初始隐名处于监督者形态', actual: afterSecondDeploy.authoritative.isRevealed, expected: false },
        ]);
        await second.locator('[data-tutorial-id="fate-player-0"] .fd-runtime-avatar').click();
        const knownClassBadge = second.getByLabel('已知职阶');
        await expect(knownClassBadge).toContainText('Rider');
        await expect(second.getByRole('button', { name: '从者尚未解放' })).toBeVisible();
        const afterSupervisorPeek = await snapshotAction(second, '1');
        recordAction('kirei-supervisor-peek', '言峰绮礼隐名监督者查看第一席隐藏从者职阶为Rider', afterSecondDeploy, afterSupervisorPeek, [
            { name: '监督者可见隐藏职阶', actual: await knownClassBadge.textContent(), expected: '职阶 Rider' },
        ]);
        await capture(second, '言峰绮礼监督者形态窥视职阶', '言峰绮礼《两幅面孔/监督者》：从者真名隐藏时为监督者，所有玩家秘密告知从者职阶。', '监督者弹窗显示隐藏职阶 Rider 且不泄真名');
        await second.keyboard.press('Escape');
        await expect(knownClassBadge).toHaveCount(0);
        await second.getByTestId('fate-domination-primary-action').click();
        await expect.poll(async () => (await read()).core.currentPlayerId).toBe('2');

        const thirdDeployState = await read();
        const thirdLocation = ['shinto', 'workshop', 'miyama'].find(loc => FateDominationDomain.validate(thirdDeployState, {
            type: 'DEPLOY_MASTER', playerId: '2', payload: { locationId: loc },
        } as any).valid)!;
        const beforeThirdDeploy = await snapshotAction(page, '2', thirdDeployState);
        expect(third.sendCommand('DEPLOY_MASTER', { locationId: thirdLocation })).toBe(true);
        await expect.poll(async () => (await read()).core.players['2'].locationId).toBe(thirdLocation);
        const afterThirdDeploy = await snapshotAction(page, '2');
        recordAction('deploy-third-client', '第三席阿尔托莉雅通过传输客户端部署', beforeThirdDeploy, afterThirdDeploy, [
            { name: '第三席部署到合法地点', actual: afterThirdDeploy.authoritative.locationId, expected: thirdLocation },
        ]);
        const beforeActionEntry = await snapshotAction(page, '0');
        expect(third.sendCommand('ADVANCE_PHASE', {})).toBe(true);
        await expect.poll(async () => (await read()).core.phase, { timeout: 15000 }).toBe('action');
        await expect.poll(async () => (await read()).core.currentPlayerId).toBe('0');
        const afterActionEntry = await snapshotAction(page, '0');
        recordAction('action-entry', '前哨阶段完成进入第一席行动阶段', beforeActionEntry, afterActionEntry, [
            { name: '进入行动阶段', actual: afterActionEntry.authoritative.phase, expected: 'action' },
            { name: '当前行动为第一席', actual: afterActionEntry.authoritative.currentPlayerId, expected: '0' },
        ]);

        if (combatSmoke) {
            let current = await read();
            if (current.core.players['0'].commandSpells > 0 && capFateMana('m_waver', current.core.players['0'].mana + 4) > current.core.players['0'].mana) {
                await restoreManaWithSeal(page, '0', 'm_waver');
                current = await read();
            }
            const combat = buildFateAiLegalActions({ state: current, playerId: '0' }).flatMap(action => action.commands)
                .filter(command => command.type === 'CONFIRM_ATTACK')
                .map(command => command.payload as { cardIds: string[]; faceDownIds: string[] })
                .find(choice => choice.faceDownIds.length === 1 && choice.cardIds.every(id => current.core.players['0'].hand.some((card: { id: string }) => card.id === id)));
            expect(combat).toBeTruthy();
            await stageAndConfirmSelection(page, '0', combat!);
            await captureEvidenceSourceIdentity(page, 'fate-domination');
            await captureEvidenceSourceIdentity(second, 'fate-domination');
            return;
        }

        // 3. 常规移动（优先深山町，方便与第二席同战场联动）
        const beforeMove = await read();
        const moveChecks = ['miyama', 'shinto'].map(locationId => ({ locationId, result: FateDominationDomain.validate(beforeMove, { type: 'MOVE_PLAYER', playerId: '0', payload: { locationId } } as any) }));
        const moveDestination = moveChecks.find(item => item.result.valid)?.locationId;
        expect(moveDestination, '首轮应有合法常规移动目标').toBeTruthy();
        await capture(page, '行动阶段移动前的位置', undefined, '韦伯位于魔术工房，行动阶段待操作');
        const beforeMoveEvidence = await snapshotAction(page, '0');
        await page.getByRole('button', { name: '从魔术工房开始常规移动' }).click();
        const originPawn = page.getByRole('button', { name: '玩家1位于魔术工房', exact: true });
        await expect.poll(() => originPawn.evaluate(node => {
            const rect = node.getBoundingClientRect();
            const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
            return rect.left >= 0 && rect.top >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight && Boolean(hit && node.contains(hit));
        }), { timeout: 15000 }).toBe(true);
        for (const item of moveChecks.filter(c => c.result.valid)) {
            await expect(page.getByTestId(`fate-domination-location-${item.locationId}`)).toBeEnabled({ timeout: 15000 });
        }
        await capture(page, '行动阶段选择移动目的地', undefined, '常规移动高亮深山町与新都合法目标');
        const moveChoosing = await snapshotAction(page, '0');
        recordAction('move-choose', '点击棋子进入常规移动目标选择', beforeMoveEvidence, moveChoosing, [
            { name: '棋子处于移动选中态', actual: moveChoosing.visible.selectedPawns.includes('玩家1位于魔术工房'), expected: true },
        ]);
        await originPawn.click();
        const moveCancelled = await snapshotAction(page, '0');
        recordAction('move-cancel', '再次点击棋子取消移动选择', moveChoosing, moveCancelled, [
            { name: '移动选择已取消', actual: moveCancelled.visible.selectedPawns.includes('玩家1位于魔术工房'), expected: false },
        ]);
        await page.getByRole('button', { name: '从魔术工房开始常规移动' }).click();
        await clickMapControl(page, page.getByTestId(`fate-domination-location-${moveDestination}`));
        await expect.poll(async () => (await read()).core.players['0'].locationId).toBe(moveDestination);
        const afterMove = await snapshotAction(page, '0');
        recordAction('normal-move', '常规移动到战场', moveCancelled, afterMove, [
            { name: '已到达目标战场', actual: afterMove.authoritative.locationId, expected: moveDestination },
        ]);

        // 4. 主循环协调自然推进：
        //    - Seat 0：混选+撤回+正费用骑乘+急行续行；王之军势属性分配+5张临时基础攻击
        //    - Seat 1：不为一己之荣光令咒复制（揭示身份切执行者）；无穷的武练战斗复制+执行者+2威力
        //    - Seat 2：阿尔托莉雅合法协同推进，直到官方终局
        let ridingDone = false;
        let gloryDone = false;
        let armyDone = false;
        let martialDone = false;
        let kireiExecutorUsedThisBattle = false;

        const findSkillId = (actor: any, prefix: string) => actor.skills.find((s: { id: string }) => s.id.startsWith(`${prefix}:`))?.id as string | undefined;

        const findLegalPairWithSkill = (
            state: any,
            playerId: '0' | '1',
            skillPrefix: string,
            options: { requireFaceUpOrdinary?: boolean; excludeCardIds?: ReadonlySet<string> } = {},
        ) => {
            const actor = state.core.players[playerId];
            const skillId = findSkillId(actor, skillPrefix);
            if (!skillId) return { skillId: undefined, pair: undefined };
            const candidates = buildFateAiLegalActions({ state, playerId })
                .flatMap(a => a.commands)
                .filter(c => c.type === 'CONFIRM_ATTACK')
                .map(c => c.payload as { cardIds: string[]; faceDownIds: string[] })
                .filter(p => p.cardIds.includes(skillId) && !p.faceDownIds.includes(skillId)
                    && (!options.excludeCardIds || !p.cardIds.some(id => id !== skillId && options.excludeCardIds!.has(id))))
                .sort((a, b) => {
                    const extraCost = (p: typeof a) => p.cardIds.filter(id => id !== skillId).reduce((s, id) => s + (fateAttackManaCost(actor, id) ?? 0), 0);
                    return extraCost(a) - extraCost(b);
                });
            const picked = candidates.find(p => !options.requireFaceUpOrdinary || p.cardIds.some(id => {
                if (id === skillId || p.faceDownIds.includes(id)) return false;
                const card = actor.hand.find((h: { id: string }) => h.id === id);
                const def = card ? FATE_ATTACK_BY_ID[card.definitionId] : undefined;
                return Boolean(def?.type?.split('/').some(t => t === '力量' || t === '迅捷'));
            })) ?? candidates[0];
            return { skillId, pair: picked };
        };

        const runRidingSequence = async () => {
            const initialRead = await read();
            const initActor = initialRead.core.players['0'];
            const initPosCards = fateRidingCandidates(initialRead.core, '0').filter(c => (fateAttackManaCost(initActor, c.id) ?? 0) > 0);
            if (initPosCards.length === 0) return false;
            const reservePosId = initPosCards[0].id;
            const potentialMana = capFateMana('m_waver', initActor.mana + initActor.commandSpells * 4);
            const projectedForMana = { ...initialRead, core: { ...initialRead.core, players: { ...initialRead.core.players, '0': { ...initActor, mana: potentialMana } } } };
            const { skillId: initRiderId, pair: initPair } = findLegalPairWithSkill(projectedForMana, '0', 'sc_iskandar_1', { excludeCardIds: new Set([reservePosId]) });
            if (!initRiderId || !initPair) return false;
            const companionCost = initPair.cardIds.filter(id => id !== initRiderId).reduce((s, id) => s + (fateAttackManaCost(initActor, id) ?? 0), 0);
            const neededMana = 3 + companionCost + (fateAttackManaCost(initActor, reservePosId) ?? 1);
            while ((await read()).core.players['0'].mana < neededMana && (await read()).core.players['0'].commandSpells > 0) {
                await restoreManaWithSeal(page, '0', 'm_waver');
            }
            const refreshed = await read();
            const riderActor = refreshed.core.players['0'];
            const { skillId: riderId, pair } = findLegalPairWithSkill(refreshed, '0', 'sc_iskandar_1', { excludeCardIds: new Set([reservePosId]) });
            const positiveInHand = fateRidingCandidates(refreshed.core, '0').find(c => !pair?.cardIds.includes(c.id) && (fateAttackManaCost(riderActor, c.id) ?? 0) > 0);
            const refreshedCompanionCost = pair ? pair.cardIds.filter(id => id !== riderId).reduce((s, id) => s + (fateAttackManaCost(riderActor, id) ?? 0), 0) : Infinity;
            if (!riderId || !pair || !positiveInHand || riderActor.mana < 3 + refreshedCompanionCost + (fateAttackManaCost(riderActor, positiveInHand.id) ?? Infinity)) {
                return false;
            }
            const beforeDraft = await snapshotAction(page, '0');
            for (const [index, cardId] of pair.cardIds.entries()) {
                const isSkill = cardId === riderId;
                const mode = page.getByRole('button', { name: '暗置选牌', exact: true });
                if ((await mode.getAttribute('aria-pressed') === 'true') !== pair.faceDownIds.includes(cardId)) await mode.click();
                const card = isSkill
                    ? page.locator(`[data-card-zone="skill"][data-focus-card="skill-0-${cardId}"]`)
                    : page.locator(`[data-card-zone="hand"][data-card-id="${cardId}"]`);
                const beforeSel = await snapshotAction(page, '0');
                await card.click({ position: { x: 12, y: 70 } });
                const staged = isSkill
                    ? page.locator(`[data-card-zone="staged-skill"][data-focus-card="skill-0-${cardId}"]`)
                    : page.locator(`[data-card-zone="staged"][data-card-id="${cardId}"]`);
                await expect(staged).toBeVisible();
                const afterSel = await snapshotAction(page, '0');
                recordAction(`mixed-select-${index + 1}`, isSkill ? '选择骑乘技能' : '选择普通攻击', beforeSel, afterSel, [
                    { name: '草稿区可见', actual: await staged.isVisible(), expected: true },
                    { name: '选牌不扣魔力', actual: afterSel.authoritative.mana, expected: beforeSel.authoritative.mana },
                ]);
            }
            const afterDraft = await snapshotAction(page, '0');
            recordAction('mixed-draft', '混选普通攻击与骑乘技能草稿', beforeDraft, afterDraft, [
                { name: '尚未确认出牌', actual: afterDraft.authoritative.normalAttackPlayed, expected: false },
            ]);
            await capture(page, '混选攻击与技能的出牌草稿', undefined, '暂存区显示混选普通牌与骑乘技能且未扣费');

            const ordinaryId = pair.cardIds.find(id => id !== riderId)!;
            const stagedOrdinary = page.locator(`[data-card-zone="staged"][data-card-id="${ordinaryId}"]`);
            await stagedOrdinary.click({ position: { x: 12, y: 70 } });
            await expect(page.locator(`[data-card-zone="hand"][data-card-id="${ordinaryId}"]`)).toBeVisible();
            const afterRetract = await snapshotAction(page, '0');
            recordAction('retract-ordinary', '撤回已选普通攻击', afterDraft, afterRetract, [
                { name: '撤回不扣魔力', actual: afterRetract.authoritative.mana, expected: afterDraft.authoritative.mana },
            ]);
            await capture(page, '撤回普通牌后的出牌草稿', undefined, '普通牌退回手牌区，草稿仅剩骑乘');

            const mode = page.getByRole('button', { name: '暗置选牌', exact: true });
            if ((await mode.getAttribute('aria-pressed') === 'true') !== pair.faceDownIds.includes(ordinaryId)) await mode.click();
            await page.locator(`[data-card-zone="hand"][data-card-id="${ordinaryId}"]`).click({ position: { x: 12, y: 70 } });
            await expect(stagedOrdinary).toBeVisible();
            await page.getByTestId('fate-domination-primary-action').click();
            await expect.poll(async () => (await read()).core.players['0'].activeSkills).toContain(riderId);

            const beforeRide = await read();
            const rider = beforeRide.core.players['0'];
            const allCandidates = fateRidingCandidates(beforeRide.core, '0')
                .filter(c => (fateAttackManaCost(rider, c.id) ?? Infinity) <= rider.mana)
                .sort((a, b) => Number((fateAttackManaCost(rider, b.id) ?? 0) > 0) - Number((fateAttackManaCost(rider, a.id) ?? 0) > 0));
            const primaryExtra = allCandidates[0];
            const ridingCost = fateAttackManaCost(rider, primaryExtra.id)!;
            const selectedExtraIds: string[] = [primaryExtra.id];
            let runningCost = ridingCost;
            for (const c of allCandidates.slice(1)) {
                if (selectedExtraIds.length >= 3) break;
                const cost = fateAttackManaCost(rider, c.id) ?? Infinity;
                if (runningCost + cost <= rider.mana) {
                    selectedExtraIds.push(c.id);
                    runningCost += cost;
                }
            }

            const beforeRideOpen = await snapshotAction(page, '0');
            await page.getByRole('button', { name: '发动 骑乘', exact: true }).click();
            await expect(page.locator('[data-riding-choice="true"]')).toBeVisible();
            await expect(page.getByRole('button', { name: '确认攻击', exact: true })).toBeVisible();
            await expect(page.getByRole('button', { name: '确认并继续行动' })).toHaveCount(0);
            const afterRideOpen = await snapshotAction(page, '0');
            recordAction('riding-open', '点击卡上发动打开骑乘选牌并仅保留唯一确认攻击按钮', beforeRideOpen, afterRideOpen, [
                { name: '坐骑召唤选择打开', actual: afterRideOpen.visible.ridingOpen, expected: true },
            ]);
            await capture(page, '骑乘选择追加手牌', '伊斯坎达尔《骑乘/坐骑召唤》：行动阶段打出至多3张基本威力为3或更低的手牌。', '高亮合法追加手牌，右下仅保留唯一确认攻击');

            const manaBadge = page.getByTestId('fate-self-mana').locator('b');
            const extraLoc = page.locator(`[data-card-zone="hand"][data-card-id="${primaryExtra.id}"]`);
            await extraLoc.click({ position: { x: 12, y: 70 } });
            await expect(extraLoc).toHaveAttribute('aria-pressed', 'true');
            await expect(manaBadge).toHaveText(String(rider.mana - ridingCost));
            const afterRideSelect = await snapshotAction(page, '0');
            recordAction('riding-select', '点选骑乘追加牌并实时预览扣费', afterRideOpen, afterRideSelect, [
                { name: '选中不提前扣权威魔力', actual: afterRideSelect.authoritative.mana, expected: afterRideOpen.authoritative.mana },
            ]);
            await capture(page, '骑乘选中追加牌的费用草稿', undefined, '高亮已选追加牌并显示预计魔力扣除');

            await extraLoc.click({ position: { x: 12, y: 70 } });
            await expect(extraLoc).toHaveAttribute('aria-pressed', 'false');
            await expect(manaBadge).toHaveText(String(rider.mana));
            const afterRideRetract = await snapshotAction(page, '0');
            recordAction('riding-retract', '点击撤回骑乘已选追加牌恢复未选态与魔力预览', afterRideSelect, afterRideRetract, [
                { name: '撤回不提前扣权威魔力', actual: afterRideRetract.authoritative.mana, expected: afterRideSelect.authoritative.mana },
                { name: '预计魔力恢复原值', actual: afterRideRetract.visible.mana, expected: afterRideOpen.visible.mana },
            ]);
            for (const id of selectedExtraIds) {
                const c = page.locator(`[data-card-zone="hand"][data-card-id="${id}"]`);
                await c.click({ position: { x: 12, y: 70 } });
                await expect(c).toHaveAttribute('aria-pressed', 'true');
            }
            const beforeConfirm = await snapshotAction(page, '0');
            await page.getByRole('button', { name: '确认攻击', exact: true }).click();
            await expect.poll(async () => (await read()).core.players['0'].activeAttackIds).toContain(primaryExtra.id);
            const afterRideConfirm = await snapshotAction(page, '0');
            recordAction('riding-confirm', '确认骑乘追加牌扣费落位并保留行动权', beforeConfirm, afterRideConfirm, [
                { name: '追加牌已入激活区', actual: afterRideConfirm.authoritative.activeAttackIds.includes(primaryExtra.id), expected: true },
                { name: '扣费准确', actual: afterRideConfirm.authoritative.mana, expected: rider.mana - runningCost },
                { name: '仍在第一席行动阶段', actual: afterRideConfirm.authoritative.currentPlayerId, expected: '0' },
            ]);
            await capture(page, '骑乘追加确认后结算费用', undefined, '追加牌落位已打出区并保留当前行动权');
            if (traceSmoke) return true;

            const afterRideState = await read();
            const rushAfterRide = afterRideState.core.players['0'].hand.find((c: { id: string; definitionId: string }) => selectedExtraIds.includes(c.id) && c.definitionId === 'cardSurveil');
            const rushTarget = rushAfterRide ? (['miyama', 'shinto', 'recon', 'workshop'] as const).find(loc => FateDominationDomain.validate(afterRideState, { type: 'PLAY_SKILL', playerId: '0', payload: { skillId: rushAfterRide.id, targetLocationId: loc } } as any).valid) : undefined;
            if (rushAfterRide && rushTarget) {
                await page.locator(`[data-card-zone="active"][data-card-id="${rushAfterRide.id}"]`).click({ position: { x: 12, y: 70 } });
                await clickMapControl(page, rushTarget === 'recon' ? page.getByTestId('fate-domination-location-recon').getByText('侦察', { exact: true }) : page.getByTestId(`fate-domination-location-${rushTarget}`));
                await expect.poll(async () => (await read()).core.players['0'].locationId).toBe(rushTarget);
            }
            await page.getByTestId('fate-domination-primary-action').click();
            await expect.poll(async () => {
                const s = await read();
                return s.core.phase !== 'action' || s.core.currentPlayerId !== '0';
            }, { timeout: 15000, intervals: [50, 100, 200] }).toBe(true);
            return true;
        };

        for (let step = 0; step < 320; step++) {
            const current = await read();
            if (current.sys.gameover) break;
            if (current.core.phase !== 'battle') {
                kireiExecutorUsedThisBattle = false;
            }
            const choice = current.sys.interaction.current;
            const playerId = (choice?.playerId ?? current.core.currentPlayerId) as '0' | '1' | '2';
            const activePage = playerId === '0' ? page : playerId === '1' ? second : undefined;
            const observer = activePage ?? page;
            const beforeProgress = await snapshotAction(observer, playerId, current);
            markProgressStart(beforeProgress);

            if (choice && activePage) {
                if (isFateArmyChoice(choice) && playerId === '0') {
                    const dialog = page.getByTestId('fate-army-choice');
                    await expect(dialog).toBeVisible();
                    await dialog.getByRole('button', { name: '增加 追击' }).nth(1).click();
                    const afterArmyChoice = await snapshotAction(page, '0');
                    recordAction('army-open', '王之军势打开追击与翻弄实图分配弹窗并调整数量', beforeProgress, afterArmyChoice, [
                        { name: '分配面板可见', actual: afterArmyChoice.visible.armyOpen, expected: true },
                    ]);
                    await capture(page, '王之军势属性分配选择弹窗', '伊斯坎达尔《王之军势》：创造并激活5张临时的威力2力量或迅捷基础攻击。', '弹窗直接展示追击与翻弄实图及数量步进器');
                    await dialog.getByTestId('fate-army-confirm').click();
                    await expect.poll(async () => (await read()).core.players['0'].temporaryAttackIds?.length ?? 0).toBe(5);
                    await expect(page.getByTestId('fate-play-area').getByText('临时', { exact: true })).toHaveCount(5);
                    const afterArmyConfirm = await snapshotAction(page, '0');
                    recordAction('army-confirm', '确认激活5张临时基础攻击', afterArmyChoice, afterArmyConfirm, [
                        { name: '激活5张临时攻击', actual: afterArmyConfirm.authoritative.temporaryAttackIds.length, expected: 5 },
                    ]);
                    await capture(page, '王之军势激活五张临时基础攻击', undefined, '已打出区展开五张带临时标签基础攻击');
                    armyDone = true;
                    continue;
                }
                await declinePostBattleRestore(activePage, playerId, choice.id, beforeProgress);
                continue;
            }

            if (!activePage) {
                const peerAction = await stepThirdClient(current, ['miyama', 'shinto', 'workshop']);
                await recordProgress(observer, playerId, `第 ${current.core.round} 回合第三席：${peerAction}`, beforeProgress);
                continue;
            }

            const own = playerId === '0' ? current : await readSecond();
            const actor = own.core.players[playerId];

            if (own.core.phase === 'outpost' && !actor.locationId) {
                const preferred = (!martialDone && playerId === '1') || (!ridingDone && playerId === '0') ? 'miyama' : 'workshop';
                const btn = activePage.locator(`button[data-fate-destination="${preferred}"]:enabled`).first();
                const target = await btn.count() ? btn : activePage.locator('button[data-fate-destination]:enabled').first();
                const loc = await target.getAttribute('data-fate-destination');
                await target.click();
                await expect.poll(async () => (await readFor(playerId)).core.players[playerId].locationId).toBe(loc);
                await recordProgress(observer, playerId, `第 ${current.core.round} 回合玩家 ${playerId} 部署到 ${loc}`, beforeProgress);
                continue;
            }
            if (own.core.phase === 'outpost' && actor.locationId && playerId === '0' && !ridingDone) {
                const hasPosRiding = fateRidingCandidates(own.core, '0').some(c => (fateAttackManaCost(actor, c.id) ?? 0) > 0);
                if (!hasPosRiding) {
                    const strategyBtn = activePage.getByRole('button', { name: '发动战略部署', exact: true });
                    if ((await strategyBtn.count()) && (await strategyBtn.getAttribute('aria-disabled')) === 'false') {
                        const prevHand = actor.hand.length;
                        await strategyBtn.click();
                        await expect.poll(async () => (await read()).core.players['0'].hand.length, { timeout: 15000 }).toBeGreaterThan(prevHand);
                        await recordProgress(observer, playerId, `第 ${current.core.round} 回合韦伯发动战略部署补牌寻找骑乘追加牌`, beforeProgress);
                        continue;
                    }
                }
            }

            // Seat 0: Riding -> Army
            if (playerId === '0' && own.core.phase === 'action') {
                if (!ridingDone && !actor.normalAttackPlayed) {
                    const completed = await runRidingSequence();
                    if (completed) {
                        ridingDone = true;
                        if (traceSmoke) break;
                        continue;
                    }
                }
                if (ridingDone && !armyDone && !actor.normalAttackPlayed) {
                    while ((await read()).core.players['0'].mana < 8 && (await read()).core.players['0'].commandSpells > 0) {
                        await restoreManaWithSeal(page, '0', 'm_waver');
                    }
                    const readyState = await read();
                    const { skillId: armyId, pair: armyPair } = findLegalPairWithSkill(readyState, '0', 'sc_iskandar_np');
                    if (armyId && armyPair) {
                        await stageAndConfirmSelection(page, '0', armyPair);
                        const activateBtn = page.getByRole('button', { name: '发动 王之军势', exact: true });
                        await expect(activateBtn).toBeVisible();
                        await activateBtn.click();
                        await expect(page.getByTestId('fate-army-choice')).toBeVisible();
                        continue;
                    }
                }
            }

            // Seat 1: Glory Copy (消耗最后一枚令咒触发真名解放并切执行者) -> Martial Prepare -> (in Battle) Martial Copy + Executor
            if (playerId === '1' && own.core.phase === 'action') {
                const gloryId = findSkillId(actor, 'sc_lance_3');
                if (!gloryDone && gloryId && canTriggerFateCopySkill(own.core, '1', gloryId)) {
                    while ((await readSecond()).core.players['1'].commandSpells > 1) {
                        await restoreManaWithSeal(second, '1', 'm_kirei');
                    }
                    const readyGlory = await readSecond();
                    if (canTriggerFateCopySkill(readyGlory.core, '1', gloryId)) {
                        const beforeGlory = await snapshotAction(second, '1');
                        const gloryActivate = second.getByRole('button', { name: '发动 不为一己之荣光', exact: true });
                        await expect(gloryActivate).toBeVisible();
                        await gloryActivate.click();
                        const candidates = second.locator('[aria-label^="选择复制 "]');
                        await expect(candidates.first()).toBeVisible();
                        const afterGloryOpen = await snapshotAction(second, '1');
                        recordAction('glory-open', '兰斯洛特激活不为一己之荣光并高亮全场已展示非一次性牌', beforeGlory, afterGloryOpen, [
                            { name: '出现可选复制候选卡', actual: afterGloryOpen.visible.copyCandidatesCount > 0, expected: true },
                        ]);
                        await capture(second, '不为一己之荣光直选已展示牌', '兰斯洛特《不为一己之荣光》：花费1枚令咒，复制已展示的非每局限一次卡牌并折算魔耗。', '高亮全场已展示候选卡牌并标注减半或减四后魔耗');
                        const cheapestTarget = fateCopyCandidates(readyGlory.core, '1', gloryId)
                            .filter(c => c.affordable)
                            .sort((a, b) => a.manaCost - b.manaCost)[0];
                        const preferredLoc = cheapestTarget
                            ? second.locator(`[data-copy-candidate-id="${cheapestTarget.cardId}"], [data-focus-card="skill-1-${cheapestTarget.cardId}"], [data-card-id="${cheapestTarget.cardId}"][aria-label^="选择复制 "]`).first()
                            : candidates.first();
                        const targetBtn = (await preferredLoc.count()) ? preferredLoc : candidates.first();
                        await targetBtn.click();
                        await expect.poll(async () => (await readSecond()).core.players['1'].commandSpells).toBe(0);
                        await expect.poll(async () => (await readSecond()).core.players['1'].isRevealed).toBe(true);
                        const afterGloryConfirm = await snapshotAction(second, '1');
                        recordAction('glory-confirm', '消耗最后令咒生效复制并真名解放使言峰绮礼切换为执行者', afterGloryOpen, afterGloryConfirm, [
                            { name: '令咒归零', actual: afterGloryConfirm.authoritative.commandSpells, expected: 0 },
                            { name: '生成复制代理', actual: afterGloryConfirm.authoritative.copiesCount > beforeGlory.authoritative.copiesCount, expected: true },
                            { name: '真名已揭示切换执行者', actual: afterGloryConfirm.authoritative.isRevealed, expected: true },
                        ]);
                        await capture(second, '不为一己之荣光生效与执行者形态', '言峰绮礼《两幅面孔/执行者》：从者真名不再隐藏时切换为执行者形态。', '原卡位显示复制代理且言峰绮礼转入执行者');
                        gloryDone = true;
                        continue;
                    }
                }

                if (gloryDone && !martialDone && !actor.normalAttackPlayed) {
                    if (!['miyama', 'shinto'].includes(actor.locationId ?? '')) {
                        const dest = ['miyama', 'shinto'].find(loc => FateDominationDomain.validate(own, { type: 'MOVE_PLAYER', playerId: '1', payload: { locationId: loc } } as any).valid);
                        if (dest && actor.locationId) {
                            await second.getByRole('button', { name: `从${own.core.battlefield[actor.locationId].label}开始常规移动` }).click();
                            await clickMapControl(second, second.getByTestId(`fate-domination-location-${dest}`));
                            await expect.poll(async () => (await readSecond()).core.players['1'].locationId).toBe(dest);
                        }
                    }
                    const reserveSealForGlory = gloryDone ? 0 : 1;
                    while ((await readSecond()).core.players['1'].mana < 4 && (await readSecond()).core.players['1'].commandSpells > reserveSealForGlory) {
                        await restoreManaWithSeal(second, '1', 'm_kirei');
                    }
                    const readyForMartial = await readSecond();
                    const { skillId: martialId, pair: martialPair } = findLegalPairWithSkill(readyForMartial, '1', 'sc_lance_1', { requireFaceUpOrdinary: true });
                    if (martialId && martialPair) {
                        await stageAndConfirmSelection(second, '1', martialPair);
                        continue;
                    }
                }
            }

            if (playerId === '1' && own.core.phase === 'battle' && !own.core.battleResolution) {
                const martialId = findSkillId(actor, 'sc_lance_1');
                if (!martialDone && martialId && canTriggerFateCopySkill(own.core, '1', martialId)) {
                    const legalCandidates = fateCopyCandidates(own.core, '1', martialId).filter(c => c.affordable);
                    const preferred = legalCandidates.find(c => c.selfControlled) ?? legalCandidates[0];
                    if (preferred) {
                        const beforeMartial = await snapshotAction(second, '1');
                        const martialActivate = second.getByRole('button', { name: '发动 无穷的武练', exact: true });
                        await expect(martialActivate).toBeVisible();
                        await martialActivate.click();
                        const targetBtn = second.locator(`[data-copy-candidate-id="${preferred.cardId}"], [data-focus-card="skill-1-${preferred.cardId}"]`).first();
                        const fallbackBtn = second.getByRole('button', { name: `选择复制 ${preferred.printed.name}` }).first();
                        const clickTarget = (await targetBtn.count()) ? targetBtn : fallbackBtn;
                        await expect(clickTarget).toBeVisible();
                        const afterMartialOpen = await snapshotAction(second, '1');
                        recordAction('martial-open', '战斗阶段激活无穷的武练并高亮同战场合法攻击', beforeMartial, afterMartialOpen, [
                            { name: '出现复制目标候选', actual: afterMartialOpen.visible.copyCandidatesCount > 0, expected: true },
                        ]);
                        await capture(second, '无穷的武练战斗直选同战场攻击', '兰斯洛特《无穷的武练》：战斗阶段复制同战场非残留力量或迅捷攻击，己方额外加3威力。', '同战场攻击卡亮起复制可选提示');
                        await clickTarget.click();
                        await expect.poll(async () => (await readSecond()).core.ruleState?.copies?.length ?? 0).toBeGreaterThan(beforeMartial.authoritative.copiesCount);
                        const executorBtn = second.getByRole('button', { name: '发动执行者', exact: true });
                        if (!kireiExecutorUsedThisBattle && (await executorBtn.count()) && (await executorBtn.getAttribute('aria-disabled')) === 'false') {
                            await executorBtn.click();
                            kireiExecutorUsedThisBattle = true;
                        }
                        const afterMartialConfirm = await snapshotAction(second, '1');
                        recordAction('martial-confirm', '直接点选同战场攻击完成复制并触发执行者加二威力', afterMartialOpen, afterMartialConfirm, [
                            { name: '生成战斗复制代理', actual: afterMartialConfirm.authoritative.copiesCount > beforeMartial.authoritative.copiesCount, expected: true },
                        ]);
                        await capture(second, '无穷的武练复制生效与执行者结算', undefined, '复制代理与执行者合计威力同步显示');
                        martialDone = true;
                        continue;
                    }
                }
                const executorBtn = second.getByRole('button', { name: '发动执行者', exact: true });
                if (!kireiExecutorUsedThisBattle && (await executorBtn.count()) && (await executorBtn.getAttribute('aria-disabled')) === 'false') {
                    await executorBtn.click();
                    kireiExecutorUsedThisBattle = true;
                    continue;
                }
            }

            if (own.core.phase === 'action' && !actor.normalAttackPlayed) {
                const avoid = playerId === '0' && !ridingDone ? new Set(['cardSurveil']) : undefined;
                const pair = chooseCombatPair(own, playerId, false, avoid)?.payload as { cardIds: string[]; faceDownIds: string[] } | undefined;
                if (pair) {
                    await stageAndConfirmSelection(activePage, playerId, pair);
                    continue;
                }
            }

            const prev = JSON.stringify(current.core);
            await activePage.getByTestId('fate-domination-primary-action').click();
            await expect.poll(async () => JSON.stringify((await read()).core), { timeout: 15000, intervals: [50, 100, 200] }).not.toBe(prev);
            await recordProgress(observer, playerId, `第 ${current.core.round} 回合玩家 ${playerId} 使用推进按钮`, beforeProgress);
        }

        if (traceSmoke) {
            const diagnosticFile = path.join(run.stagingDir, '骑乘动作短诊断.json');
            await writeFile(diagnosticFile, JSON.stringify({ matchId, status: 'PASS', scope: '骑乘短诊断', actionSteps }, null, 2));
            await captureEvidenceSourceIdentity(page, 'fate-domination');
            await captureEvidenceSourceIdentity(second, 'fate-domination');
            return;
        }

        const final = await read();
        expect(final.sys.gameover, '同一正式房间须到达终局').toBeTruthy();
        expect(ridingDone, '黄金链须自然覆盖骑乘').toBe(true);
        expect(gloryDone, '黄金链须自然覆盖兰斯洛特不为一己之荣光与言峰绮礼执行者').toBe(true);
        expect(armyDone, '黄金链须自然覆盖伊斯坎达尔王之军势').toBe(true);
        expect(martialDone, '黄金链须自然覆盖兰斯洛特无穷的武练').toBe(true);

        await expect(page.getByRole('region', { name: '圣杯战争结果' })).toBeVisible();
        await expect(page.getByTestId('fate-fgo-noble').or(page.getByTestId('fate-fgo-battle'))).toHaveCount(0, { timeout: 60000 });
        await capture(page, '同一联网房间到达终局', undefined, '圣杯战争正式终局界面与胜负结果');
        const terminalEvidence = await snapshotAction(page, '0');
        recordAction('terminal', '同一房间三席推进至正式胜负终局', terminalEvidence, terminalEvidence, [
            { name: 'terminal-gameover', actual: terminalEvidence.authoritative.gameOver, expected: true },
            { name: '玩家页面显示终局', actual: terminalEvidence.visible.gameOver, expected: true },
        ]);

        expect(errors).toEqual([]);
        const serverEventsObserved = [...observedEvents.values()].map(entry => ({
            id: entry.id, type: entry.event.type, sourceCommandType: entry.event.sourceCommandType ?? null,
        }));
        const uiStates = media.map(item => {
            const shot = shots.find(entry => entry.id === `capture-${item.uiStateId}`);
            if (!shot) throw new Error(`截图状态缺少原始哈希：${item.uiStateId}`);
            return {
                id: item.uiStateId, stepId: item.behaviorStepId, change: item.uiChange,
                viewport: item.viewport, viewportSize: item.viewportSize, sha256: shot.sha256,
            };
        });
        const recordedActionIds = new Set(actionSteps.map(s => (s as { id: string }).id));
        const unlinkedStates = uiStates.filter(state => !recordedActionIds.has(state.stepId!)).map(state => state.id);
        const outcome = '同一正式联网房间双浏览器全程使用已完成角色（韦伯/伊斯坎达尔、言峰绮礼/兰斯洛特、第三席阿尔托莉雅）自然推进至终局，覆盖选角、部署、双御主能力与形态切换、移动、混选撤回、正费用骑乘、荣光复制、王之军势、无穷的武练与终局结算';

        const traceFile = path.join(run.stagingDir, 'behavior-trace.json');
        const identity = await captureEvidenceSourceIdentity(page, 'fate-domination');
        await captureEvidenceSourceIdentity(second, 'fate-domination');
        await writeFile(traceFile, JSON.stringify({
            gameId: 'fate-domination', evidenceCategory, chainId, captureContract, browserContexts,
            sourceRun: run.runId, ...identity, sourceStatus: 'verified', status: 'PASS', outcome,
            terminalStepId: 'terminal', matchId, visualStatus: 'pending', actionCoverage: 'complete',
            fixtureBoundary: { kind: 'natural-flow', injections: [] }, serverEventsObserved,
            steps: actionSteps, uiStates, unlinkedStates, shots,
        }, null, 2));

        const stableDir = await promoteEvidenceScreenshotRun(run, {
            version: 2, gameId: 'fate-domination', evidenceCategory, capturePolicy: 'distinct-ui-state',
            media: media.map(shot => ({ ...shot, sourceRevision: identity.sourceRevision })),
        });
        console.log('GOLDEN_EVIDENCE_DIR=' + stableDir);
    } finally {
        third.disconnect();
        await releaseSourceSession(secondContext);
        await releaseSourceSession(context);
        await secondContext.close();
    }
});
