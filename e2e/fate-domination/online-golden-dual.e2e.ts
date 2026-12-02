import { expect, test } from '@playwright/test';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { appendFileSync } from 'node:fs';
import { GameTransportClient } from '../../src/engine/transport/client';
import { initContext, getGameServerBaseURL, joinMatchViaAPI } from '../helpers/common';
import { getMatchState, patchMatchState } from '../helpers/state-injection';
import { startSourceSession, captureEvidenceSourceIdentity, releaseSourceSession } from '../framework/sourceIdentity';
import { chooseFateIdentity, waitForFateServantReferences } from './identitySelection';
import { clickMapControl } from './onlineRepresentativeBoard';
import { FateDominationDomain } from '../../src/games/fate-domination/domain';
import { buildFateAiLegalActions } from '../../src/games/fate-domination/ai';
import { fateRidingCandidates } from '../../src/games/fate-domination/domain/ridingChoice';
import { fateAttackManaCost, projectFateAttackSelection } from '../../src/games/fate-domination/domain/attackSelection';
import { capFateMana } from '../../src/games/fate-domination/domain/rules';
import { calculateFatePower } from '../../src/games/fate-domination/domain/power';
import { FATE_SITUATIONS } from '../../src/games/fate-domination/data';
import { createEvidenceScreenshotRun, promoteEvidenceScreenshotRun, type EvidenceScreenshotIndexEntry } from '../framework/evidenceScreenshots';

test.use({ viewport: { width: 1600, height: 900 }, trace: 'retain-on-failure' });

const forcedFieldRestriction = process.env.FATE_FIELD_RESTRICTION_DIAGNOSTIC === '1';
const traceSmoke = process.env.FATE_GOLDEN_TRACE_SMOKE === '1';
const progressSmoke = process.env.FATE_GOLDEN_PROGRESS_SMOKE === '1';
const combatSmoke = process.env.FATE_GOLDEN_COMBAT_SMOKE === '1';
const fieldSmoke = process.env.FATE_GOLDEN_FIELD_DRAFT_SMOKE === '1';
const evidenceCategory = forcedFieldRestriction || traceSmoke || progressSmoke || combatSmoke || fieldSmoke ? 'independent' : 'golden';
test(`同一正式联网房间双浏览器发动骑乘并放置场地牌${forcedFieldRestriction ? '（禁宝具在线代表态）' : ''}${traceSmoke ? '（骑乘记录短诊断）' : ''}${progressSmoke ? '（开局日志短诊断）' : ''}${combatSmoke ? '（逐张选牌日志短诊断）' : ''}${fieldSmoke ? '（场地草稿代表态）' : ''}`, async ({ browser, page, context, baseURL }, testInfo) => {
    // 11 轮逐动作回读与双浏览器采证上限（full-run 含 270+ 步追踪偶达 ~15.5m）；每次操作仍保留单独的有限等待。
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
        return raw ? (JSON.parse(raw) as {credentials?: string}).credentials : undefined;
    }, matchId);
    await expect.poll(() => credential(page), {timeout: 15000}).toBeTruthy();
    const firstKey = (await credential(page))!;
    await second.goto('/', { waitUntil: 'domcontentloaded' });
    await second.locator('[data-game-id="fate-domination"] .platform-game-open').first().click();
    await expect(second.getByTestId(`room-list-join-${matchId}`)).toBeVisible({ timeout: 30000 });
    await second.getByTestId(`room-list-join-${matchId}`).click();
    await second.waitForURL(new RegExp(`/play/fate-domination/match/${matchId}\\?playerID=1`), { timeout: 45000 });
    await expect.poll(() => credential(second), {timeout: 15000}).toBeTruthy();
    const secondKey = (await credential(second))!;
    const thirdKey = await joinMatchViaAPI(page, 'fate-domination', matchId, '2', '第三席', `${guest}-third`);
    expect(thirdKey).toBeTruthy();
    const errors: string[] = [];
    const third = new GameTransportClient({ server, matchID: matchId, playerID: '2', credentials: thirdKey!, onError: error => errors.push(error) });
    // 事件流有容量上限；每次正式回读时增量保留已观察的事件，避免跨轮后丢失退场依据。
    const observedEvents = new Map<number, any>();
    const read = async () => {
        const state = await getMatchState(matchId, undefined, { playerId: '0', credentials: firstKey }) as any;
        for (const entry of state.sys.eventStream?.entries ?? []) observedEvents.set(entry.id, entry);
        return state;
    };
    const chooseCombatPair = (state: any, playerId: string, weakest: boolean) => {
        const actor = state.core.players[playerId];
        return buildFateAiLegalActions({ state, playerId }).flatMap(action => action.commands)
            .filter(command => command.type === 'CONFIRM_ATTACK')
            .map(command => ({ command, selection: command.payload as { cardIds: string[]; faceDownIds: string[] } }))
            .filter(({ selection }) => selection.cardIds.every(id => actor.hand.some((card: { id: string }) => card.id === id)))
            .sort((a, b) => {
                const power = ({ selection }: typeof a) => calculateFatePower(projectFateAttackSelection(state.core, playerId, selection), playerId, selection.cardIds);
                return (weakest ? 1 : -1) * (power(a) - power(b));
            })[0]?.command;
    };
    const run = await createEvidenceScreenshotRun(testInfo, { requireChineseName: true, ...(forcedFieldRestriction ? { subdir: '禁宝具在线代表态' } : {}) });
    // 两个独立浏览器上下文分别承载不同席位；第三席是正式传输客户端，不伪装成浏览器。
    const browserContexts = [{ id: `${run.runId}:seat-0`, playerId: '0' }, { id: `${run.runId}:seat-1`, playerId: '1' }];
    const contractBytes = evidenceCategory === 'golden' ? await readFile(path.resolve('e2e/fate-domination/golden-capture-contract.json')) : undefined;
    if (contractBytes) await writeFile(path.join(run.stagingDir, 'capture-contract.json'), contractBytes);
    const captureContract = contractBytes ? { sha256: createHash('sha256').update(contractBytes).digest('hex') } : undefined;
    const media: EvidenceScreenshotIndexEntry[] = [];
    const shots: Array<{ id: string; action: string; matchId: string; playerId: string; round: number; phase: string; fieldCards: unknown; path: string; notSelectedReason?: string; sha256: string }> = [];
    const actionSteps: object[] = [];
    const progressLogFile = path.join(run.stagingDir, 'action-progress.jsonl');
    await writeFile(progressLogFile, `${JSON.stringify({ kind: 'start', matchId, sourceRun: run.runId, sourceStatus: 'pending', startedAt: new Date().toISOString() })}\n`);
    const chainId = 'fate-dual-online-complex-effects';
    const visualStates: Record<string, { id: string; change: 'layout' | 'panel' | 'interaction-mode' | 'target-highlight' | 'error' }> = {
        '自选御主与从者': { id: 'identity-selection', change: 'panel' },
        '前哨选择部署点': { id: 'deployment-targets', change: 'target-highlight' },
        '部署后地图上的角色': { id: 'deployed-pawn', change: 'layout' },
        '御主战略部署抽牌后': { id: 'master-draw-hand', change: 'layout' },
        '行动阶段移动前的位置': { id: 'movement-entry', change: 'interaction-mode' },
        '行动阶段选择移动目的地': { id: 'movement-targets', change: 'target-highlight' },
        '混选攻击与技能的出牌草稿': { id: 'mixed-attack-draft', change: 'interaction-mode' },
        '撤回普通牌后的出牌草稿': { id: 'mixed-attack-retracted', change: 'interaction-mode' },
        '骑乘选择追加手牌': { id: 'riding-choice', change: 'interaction-mode' },
        '骑乘选中追加牌的费用草稿': { id: 'riding-selected', change: 'interaction-mode' },
        '骑乘追加确认后结算费用': { id: 'riding-committed', change: 'interaction-mode' },
        '局势禁止宝具时的拒绝反馈': { id: 'noble-forbidden', change: 'error' },
        '换日后教本恢复可选': { id: 'noble-available-next-round', change: 'interaction-mode' },
        '螺湮城教本选择放置或关闭': { id: 'field-placement-choice', change: 'panel' },
        '螺湮城教本放置在战场': { id: 'field-placed', change: 'layout' },
        '换日后场地牌留在战场': { id: 'field-retained', change: 'layout' },
        '战场失利后场地牌退场': { id: 'field-removed', change: 'layout' },
        '同一联网房间到达终局': { id: 'terminal-result', change: 'panel' },
    };
    const repeatedStates: Record<string, string> = {
        '骑乘撤回追加牌': '回到已记录的骑乘未选状态；撤回与权威状态变化由动作记录证明。',
    };
    // 实际动作和截图状态的关联；未列入的条件分支仍需补充动作证据。
    const visualActionIds: Record<string, string> = {
        'identity-selection': 'identity-select', 'deployment-targets': 'outpost-entry',
        'deployed-pawn': 'deploy-workshop', 'master-draw-hand': 'master-strategy',
        'movement-entry': 'action-entry', 'movement-targets': 'move-choose',
        'mixed-attack-draft': 'mixed-draft', 'mixed-attack-retracted': 'retract-ordinary',
        'riding-choice': 'riding-open', 'riding-selected': 'riding-select', 'riding-committed': 'riding-confirm',
        'noble-forbidden': 'field-forbidden', 'noble-available-next-round': 'field-available',
        'field-placement-choice': 'field-confirm', 'field-placed': 'field-place',
        'field-retained': 'field-cross-round', 'field-removed': 'field-retire', 'terminal-result': 'terminal',
    };
    // 记录指定玩家页面和同房权威状态，不把截图拍摄本身当成玩家动作。
    const snapshotAction = async (target: typeof page, playerId: string, knownState?: any) => {
        const current = knownState ?? await read();
        const visible = await target.evaluate(() => ({
            round: document.querySelector('.fd-runtime-round')?.textContent?.trim() ?? '',
            primary: document.querySelector('[data-testid="fate-domination-primary-action"]')?.textContent?.trim() ?? '',
            mana: document.querySelector('[data-testid="fate-self-mana"]')?.textContent?.trim() ?? '',
            pawns: Array.from(document.querySelectorAll('button.fd-runtime-pawn')).map(node => node.getAttribute('aria-label')),
            selectedPawns: Array.from(document.querySelectorAll('button.fd-runtime-pawn[aria-pressed="true"]')).map(node => node.getAttribute('aria-label')),
            fieldCards: Array.from(document.querySelectorAll('[data-fate-field-attack]')).map(node => node.getAttribute('aria-label')),
            ridingOpen: Boolean(document.querySelector('[data-riding-choice="true"]')),
            faceDownMode: Array.from(document.querySelectorAll('button')).find(button => button.getAttribute('aria-label') === '暗置选牌' || button.textContent?.trim() === '暗置选牌')?.getAttribute('aria-pressed') === 'true',
            sealDialogOpen: Boolean(document.querySelector('.fd-runtime-seal-choice')),
            sealSelection: document.querySelector('.fd-runtime-seal-options button[aria-pressed="true"]')?.textContent?.trim() ?? null,
            postBattleSelection: document.querySelector('[role="dialog"][aria-label="战后恢复令咒"] button[aria-pressed="true"]')?.textContent?.trim() ?? null,
            selectedIdentity: Array.from(document.querySelectorAll('[data-testid^="fate-setup-"][aria-pressed="true"]')).map(node => node.getAttribute('data-testid')),
            staged: Array.from(document.querySelectorAll('[data-card-zone="staged"], [data-card-zone="staged-skill"]')).map(node => node.getAttribute('aria-label')),
            ridingSelected: Array.from(document.querySelectorAll('[data-riding-choice="true"] [aria-pressed="true"]')).map(node => node.getAttribute('aria-label')),
        }));
        const player = current.core.players[playerId];
        const browserContext = target === page ? browserContexts[0] : browserContexts[1];
        return { visible: { ...visible, url: target.url(), viewerId: browserContext.playerId, browserContextId: browserContext.id, gameOver: await target.getByRole('region', { name: '圣杯战争结果' }).isVisible() }, authoritative: { matchId, playerId, round: current.core.round, phase: current.core.phase, currentPlayerId: current.core.currentPlayerId,
            stateFingerprint: createHash('sha256').update(JSON.stringify({ core: current.core, interaction: current.sys.interaction.current })).digest('hex'),
            mana: player.mana, handCount: player.hand?.length, locationId: player.locationId, commandSpells: player.commandSpells,
            activeAttackIds: player.activeAttackIds, activeSkills: player.activeSkills,
            normalAttackPlayed: player.normalAttackPlayed, battlefieldAttacks: current.core.battlefieldAttacks ?? [],
            gameOver: Boolean(current.sys.gameover) } };
    };
    const recordAction = (id: string, action: string, before: Awaited<ReturnType<typeof snapshotAction>>,
        after: Awaited<ReturnType<typeof snapshotAction>>, assertions: Array<{ name: string; actual: unknown; expected: unknown }>) => {
        for (const assertion of assertions) expect(assertion.actual, `${id}: ${assertion.name}`).toEqual(assertion.expected);
        const step = { id, action, before, after, assertions };
        actionSteps.push(step);
        // 失败 / 超时也保留已实际完成的步骤；来源未验证前仅作诊断。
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
    const chooseAndConfirmCombat = async (target: typeof page, playerId: string, pair: { cardIds: string[]; faceDownIds: string[] }) => {
        let before = await snapshotAction(target, playerId);
        for (const id of pair.cardIds) {
            const mode = target.getByRole('button', { name: '暗置选牌', exact: true });
            const faceDown = pair.faceDownIds.includes(id);
            if ((await mode.getAttribute('aria-pressed') === 'true') !== faceDown) {
                await mode.click();
                const afterMode = await snapshotAction(target, playerId);
                recordAction(`progress-${++progressStep}`, `玩家 ${playerId} 切换${faceDown ? '暗置' : '明置'}选牌`, before, afterMode, [
                    { name: '选牌模式已切换', actual: afterMode.visible.faceDownMode, expected: faceDown },
                    { name: '切换未扣魔力', actual: afterMode.authoritative.mana, expected: before.authoritative.mana },
                ]);
                before = afterMode;
            }
            await target.locator(`[data-card-zone="hand"][data-card-id="${id}"]`).click({ position: { x: 12, y: 70 } });
            const staged = target.locator(`[data-card-zone="staged"][data-card-id="${id}"]`);
            await expect(staged).toBeVisible();
            const afterSelection = await snapshotAction(target, playerId);
            recordAction(`progress-${++progressStep}`, `玩家 ${playerId} 选择攻击 ${id}`, before, afterSelection, [
                { name: '所选牌在草稿区', actual: await staged.isVisible(), expected: true },
                { name: '选牌未扣魔力', actual: afterSelection.authoritative.mana, expected: before.authoritative.mana },
                { name: '选牌未提交普通攻击', actual: afterSelection.authoritative.normalAttackPlayed, expected: false },
                { name: '选牌未修改已出普通牌', actual: afterSelection.authoritative.activeAttackIds, expected: before.authoritative.activeAttackIds },
            ]);
            before = afterSelection;
        }
        await target.getByTestId('fate-domination-primary-action').click();
        await expect.poll(async () => (await read()).core.players[playerId].normalAttackPlayed).toBe(true);
        await recordProgress(target, playerId, `玩家 ${playerId} 确认攻击 ${JSON.stringify(pair)}`, before);
    };
    const restoreManaWithSeal = async (target: typeof page, playerId: string, masterId: string) => {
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
            { name: '选择未恢复魔力', actual: selected.authoritative.mana, expected: opened.authoritative.mana },
        ]);
        await target.getByRole('button', { name: '确认使用', exact: true }).click();
        const expectedMana = capFateMana(masterId, before.authoritative.mana + 4);
        await expect.poll(async () => (await read()).core.players[playerId].mana).toBe(expectedMana);
        await expect(target.getByRole('button', { name: '确认使用', exact: true })).toBeHidden();
        await expect(target.getByTestId('fate-self-mana').locator('b')).toHaveText(String(expectedMana));
        const after = await snapshotAction(target, playerId);
        recordAction(`progress-${++progressStep}`, `玩家 ${playerId} 确认使用令咒恢复魔力`, selected, after, [
            { name: '魔力按规则恢复', actual: after.authoritative.mana, expected: capFateMana(masterId, before.authoritative.mana + 4) },
            { name: '实际消耗一枚令咒', actual: after.authoritative.commandSpells, expected: before.authoritative.commandSpells - 1 },
        ]);
    };
    const stageFieldCards = async (fieldId: string, fieldPair: { cardIds: string[]; faceDownIds: string[] }, before: Awaited<ReturnType<typeof snapshotAction>>) => {
        let previous = before;
        for (const [index, cardId] of fieldPair.cardIds.entries()) {
            const mode = second.getByRole('button', { name: '暗置选牌', exact: true });
            const faceDown = fieldPair.faceDownIds.includes(cardId);
            if ((await mode.getAttribute('aria-pressed') === 'true') !== faceDown) {
                await mode.click();
                const afterMode = await snapshotAction(second, '1');
                recordAction(`field-mode-${index + 1}`, `第二席切换${faceDown ? '暗置' : '明置'}选牌`, previous, afterMode, [
                    { name: '选牌模式已切换', actual: afterMode.visible.faceDownMode, expected: faceDown },
                    { name: '切换不扣魔力', actual: afterMode.authoritative.mana, expected: previous.authoritative.mana },
                ]);
                previous = afterMode;
            }
            const card = cardId === fieldId
                ? second.locator(`[data-card-zone="skill"][data-focus-card="skill-1-${cardId}"]`)
                : second.locator(`[data-card-zone="hand"][data-card-id="${cardId}"]`);
            await card.click({ position: { x: 12, y: 70 } });
            const staged = cardId === fieldId
                ? second.locator(`[data-card-zone="staged-skill"][data-focus-card="skill-1-${cardId}"]`)
                : second.locator(`[data-card-zone="staged"][data-card-id="${cardId}"]`);
            await expect(staged).toBeVisible();
            const afterSelection = await snapshotAction(second, '1');
            recordAction(`field-select-${index + 1}`, cardId === fieldId ? '选择螺湮城教本' : '选择普通攻击', previous, afterSelection, [
                { name: '所选牌在草稿区', actual: await staged.isVisible(), expected: true },
                { name: '选牌不扣魔力', actual: afterSelection.authoritative.mana, expected: previous.authoritative.mana },
                { name: '选牌尚未提交普通攻击', actual: afterSelection.authoritative.normalAttackPlayed, expected: false },
            ]);
            previous = afterSelection;
        }
        return previous;
    };
    const declinePostBattleRestore = async (target: typeof page, playerId: string, interactionId: string, before: Awaited<ReturnType<typeof snapshotAction>>) => {
        const dialog = target.getByRole('dialog', { name: '战后恢复令咒' });
        await dialog.getByRole('button', { name: '不恢复', exact: true }).click();
        const selected = await snapshotAction(target, playerId);
        recordAction(`progress-${++progressStep}`, `玩家 ${playerId} 选择不恢复令咒`, before, selected, [
            { name: '不恢复选项已选', actual: selected.visible.postBattleSelection, expected: '不恢复' },
            { name: '选择时令咒未改变', actual: selected.authoritative.commandSpells, expected: before.authoritative.commandSpells },
        ]);
        await dialog.getByRole('button', { name: '确认选择', exact: true }).click();
        await expect.poll(async () => (await read()).sys.interaction.current?.id).not.toBe(interactionId);
        await recordProgress(target, playerId, `玩家 ${playerId} 确认不恢复令咒`, selected);
    };
    const capture = async (target: typeof page, name: string, effectReference?: string) => {
        const ui = visualStates[name];
        expect(Boolean(ui || repeatedStates[name]), `截图 ${name} 必须先声明状态或不选原因`).toBe(true);
        await expect(target.locator('[data-fate-card-loading]')).toHaveCount(0, { timeout: 30000 });
        const state = await read();
        await target.mouse.move(12, 12);
        const file = `${String(shots.length + 1).padStart(2, '0')}-${name}.png`;
        const destination = path.join(run.stagingDir, file);
        await target.screenshot({ path: destination, animations: 'disabled' });
        const afterCapture = await read();
        expect({ round: afterCapture.core.round, situation: afterCapture.core.situation.id }, `截图 ${name} 期间不能跨轮或换局势`).toEqual({ round: state.core.round, situation: state.core.situation.id });
        const id = `capture-${ui?.id ?? shots.length + 1}`;
        shots.push({ id, action: name, matchId, playerId: target === page ? '0' : '1', round: state.core.round, phase: state.core.phase,
            fieldCards: state.core.battlefieldAttacks, path: file, notSelectedReason: repeatedStates[name], sha256: createHash('sha256').update(await readFile(destination)).digest('hex') });
        if (!ui) return;
        media.push({ path: path.relative(process.cwd(), path.join(run.stableDir, file)).replace(/\\/g, '/'), chainId, chainStep: media.length + 1,
            stage: '独特界面态', role: 'main-flow', viewport: 'desktop', viewportSize: '1600x900', transition: name, description: name,
            uiStateId: ui.id, uiChange: ui.change, uiChangeReason: name, behaviorStepId: visualActionIds[ui.id] ?? id, requirements: [name], effectReference });
    };
    try {
        third.connect();
        await expect.poll(() => third.isConnected && third.latestState).toBeTruthy();
        await expect(page.getByTestId('fate-domination-board')).toBeVisible({ timeout: 90000 });
        await expect(second.getByTestId('fate-domination-board')).toBeVisible({ timeout: 90000 });
        const beforeIdentity = await snapshotAction(page, '0');
        await chooseFateIdentity(page, 'master', 'm_waver');
        await chooseFateIdentity(page, 'servant', 'servant-rider');
        await waitForFateServantReferences(page);
        const afterIdentity = await snapshotAction(page, '0');
        recordAction('identity-select', '在正式房间选择韦伯与伊斯坎达尔', beforeIdentity, afterIdentity, [
            { name: '从者候选已选中', actual: await page.getByTestId('fate-setup-servant-servant-rider').getAttribute('aria-pressed'), expected: 'true' },
            { name: '选角草稿不改变权威魔力', actual: afterIdentity.authoritative.mana, expected: beforeIdentity.authoritative.mana },
        ]);
        await capture(page, '自选御主与从者');
        await page.getByTestId('fate-domination-primary-action').click();
        await expect.poll(async () => (await read()).core.currentPlayerId).toBe('1');
        const afterFirstIdentityConfirm = await snapshotAction(page, '0');
        recordAction('identity-confirm-first', '确认第一席身份并交给第二席', afterIdentity, afterFirstIdentityConfirm, [
            { name: '当前行动席为第二席', actual: afterFirstIdentityConfirm.authoritative.currentPlayerId, expected: '1' },
        ]);
        const beforeSecondIdentity = await snapshotAction(second, '1');
        await chooseFateIdentity(second, 'master', 'm_rin');
        await chooseFateIdentity(second, 'servant', 'servant-gilles');
        const afterSecondIdentity = await snapshotAction(second, '1');
        recordAction('identity-select-second', '第二席选择远坂凛与吉尔', beforeSecondIdentity, afterSecondIdentity, [
            { name: '吉尔候选已选中', actual: await second.getByTestId('fate-setup-servant-servant-gilles').getAttribute('aria-pressed'), expected: 'true' },
            { name: '选角未改魔力', actual: afterSecondIdentity.authoritative.mana, expected: beforeSecondIdentity.authoritative.mana },
        ]);
        await second.getByTestId('fate-domination-primary-action').click();
        await expect.poll(async () => (await read()).core.currentPlayerId).toBe('2');
        const afterSecondIdentityConfirm = await snapshotAction(second, '1');
        recordAction('identity-confirm-second', '确认第二席身份并交给第三席', afterSecondIdentity, afterSecondIdentityConfirm, [
            { name: '当前行动席为第三席', actual: afterSecondIdentityConfirm.authoritative.currentPlayerId, expected: '2' },
        ]);
        if (progressSmoke) {
            await expect.poll(() => (third.latestState as any)?.core?.currentPlayerId).toBe('2');
            const beforeProgress = await snapshotAction(page, '2');
            markProgressStart(beforeProgress);
            expect(third.sendCommand('ADVANCE_PHASE', {})).toBe(true);
            await expect.poll(async () => (await read()).core.phase).toBe('outpost');
            await recordProgress(page, '2', '第三席通过正式客户端确认，进入前哨', beforeProgress);
            const records = (await readFile(progressLogFile, 'utf8')).trim().split('\n').map(line => JSON.parse(line));
            expect(records[0]).toMatchObject({ kind: 'start', matchId, sourceStatus: 'pending' });
            expect(records.slice(1, 5).map(record => record.id)).toEqual(['identity-select', 'identity-confirm-first', 'identity-select-second', 'identity-confirm-second']);
            expect(records[4].after.visible.browserContextId).toBe(browserContexts[1].id);
            expect(records[4].after.authoritative.currentPlayerId).toBe('2');
            expect(records[5]).toMatchObject({ kind: 'progress-start', phase: 'preparation', playerId: '2', viewerId: '0' });
            expect(records[6]).toMatchObject({ kind: 'step', id: 'progress-1', after: { authoritative: { phase: 'outpost' } } });
            await captureEvidenceSourceIdentity(page, 'fate-domination');
            await captureEvidenceSourceIdentity(second, 'fate-domination');
            return;
        }
        await expect.poll(() => (third.latestState as any)?.core?.currentPlayerId).toBe('2');
        const beforeOutpost = await snapshotAction(page, '0');
        expect(third.sendCommand('ADVANCE_PHASE', {})).toBe(true);
        await expect.poll(async () => (await read()).core.phase).toBe('outpost');
        const afterOutpost = await snapshotAction(page, '0');
        recordAction('outpost-entry', '第三席通过正式客户端确认，进入前哨', beforeOutpost, afterOutpost, [
            { name: '进入前哨阶段', actual: afterOutpost.authoritative.phase, expected: 'outpost' },
        ]);
        const state = await read();
        expect(state.core.players['0'].servantId).toBe('servant-rider');
        expect(state.core.players['1'].servantId).toBe('servant-gilles');
        const firstDestination = page.locator('button[data-fate-destination="workshop"]:enabled').first();
        await expect(firstDestination).toBeVisible();
        await capture(page, '前哨选择部署点');
        const beforeDeploymentEvidence = await snapshotAction(page, '0');
        await firstDestination.click();
        await expect.poll(async () => (await read()).core.players['0'].locationId).toBe('workshop');
        await expect(page.getByRole('button', { name: '玩家1位于魔术工房', exact: true })).toBeVisible({ timeout: 15000 });
        const afterDeploymentEvidence = await snapshotAction(page, '0');
        recordAction('deploy-workshop', '将本人棋子部署到魔术工房', beforeDeploymentEvidence, afterDeploymentEvidence, [
            { name: '部署前未在地图落位', actual: beforeDeploymentEvidence.authoritative.locationId, expected: null },
            { name: '部署到魔术工房', actual: afterDeploymentEvidence.authoritative.locationId, expected: 'workshop' },
        ]);
        await capture(page, '部署后地图上的角色');
        const beforeMasterAbility = await read();
        const beforeHandCount = beforeMasterAbility.core.players['0'].hand.length;
        const beforeMasterMana = beforeMasterAbility.core.players['0'].mana;
        const beforeMasterEvidence = await snapshotAction(page, '0');
        await page.getByRole('button', { name: '发动战略部署', exact: true }).click();
        await expect.poll(async () => (await read()).core.players['0'].hand.length).toBe(beforeHandCount + 2);
        expect((await read()).core.players['0'].mana).toBe(beforeMasterMana - 1);
        const afterMasterEvidence = await snapshotAction(page, '0');
        recordAction('master-strategy', '发动战略部署并抽取两张牌', beforeMasterEvidence, afterMasterEvidence, [
            { name: '实际消耗一魔力', actual: afterMasterEvidence.authoritative.mana, expected: beforeMasterMana - 1 },
            { name: '手牌增加两张', actual: afterMasterEvidence.authoritative.handCount, expected: beforeHandCount + 2 },
        ]);
        await capture(page, '御主战略部署抽牌后', '韦伯·维尔维特《战略部署》：前哨阶段：你能支付1魔力来抽2张牌。来源：中文电子规则书，韦伯卡图。');
        await page.getByTestId('fate-domination-primary-action').click();
        await expect.poll(async () => (await read()).core.currentPlayerId).toBe('1');
        const afterFirstOutpost = await snapshotAction(page, '0');
        recordAction('outpost-end-first', '结束第一席前哨并交给第二席', afterMasterEvidence, afterFirstOutpost, [
            { name: '当前行动席为第二席', actual: afterFirstOutpost.authoritative.currentPlayerId, expected: '1' },
        ]);
        const fieldDestination = second.locator('button[data-fate-destination="miyama"]:enabled').first();
        await expect(fieldDestination).toBeVisible();
        const beforeSecondDeployment = await snapshotAction(second, '1');
        await fieldDestination.click();
        await expect.poll(async () => (await read()).core.players['1'].locationId).toBe('miyama');
        const afterSecondDeployment = await snapshotAction(second, '1');
        recordAction('deploy-second', '第二席部署到深山町', beforeSecondDeployment, afterSecondDeployment, [
            { name: '第二席已部署深山町', actual: afterSecondDeployment.authoritative.locationId, expected: 'miyama' },
        ]);
        await second.getByTestId('fate-domination-primary-action').click();
        await expect.poll(async () => (await read()).core.currentPlayerId).toBe('2');
        const afterSecondOutpost = await snapshotAction(second, '1');
        recordAction('outpost-end-second', '结束第二席前哨并交给第三席', afterSecondDeployment, afterSecondOutpost, [
            { name: '当前行动席为第三席', actual: afterSecondOutpost.authoritative.currentPlayerId, expected: '2' },
        ]);
        const thirdState = await read();
        const thirdLocation = ['workshop', 'miyama', 'shinto'].find(locationId => FateDominationDomain.validate(thirdState, {
            type: 'DEPLOY_MASTER', playerId: '2', payload: { locationId },
        } as any).valid);
        expect(thirdLocation).toBeTruthy();
        const beforeThirdDeployment = await snapshotAction(page, '2', thirdState);
        expect(third.sendCommand('DEPLOY_MASTER', { locationId: thirdLocation })).toBe(true);
        await expect.poll(async () => (await read()).core.players['2'].locationId).toBe(thirdLocation);
        await expect.poll(() => (third.latestState as any)?.core?.players?.['2']?.locationId).toBe(thirdLocation);
        const beforeActionEntry = await snapshotAction(page, '0');
        const afterThirdDeployment = await snapshotAction(page, '2');
        recordAction('deploy-third-client', '第三席通过正式传输客户端部署', beforeThirdDeployment, afterThirdDeployment, [
            { name: '第三席部署到合法地点', actual: afterThirdDeployment.authoritative.locationId, expected: thirdLocation },
        ]);
        expect(third.sendCommand('ADVANCE_PHASE', {})).toBe(true);
        await expect.poll(async () => (await read()).core.phase, { timeout: 15000 }).toBe('action');
        await expect.poll(async () => (await read()).core.currentPlayerId).toBe('0');
        const afterActionEntry = await snapshotAction(page, '0');
        recordAction('action-entry', '第三席结束前哨，进入行动阶段', beforeActionEntry, afterActionEntry, [
            { name: '进入行动阶段', actual: afterActionEntry.authoritative.phase, expected: 'action' },
        ]);
        if (fieldSmoke) {
            const initial = await getMatchState(matchId, undefined, { playerId: '1', credentials: secondKey }) as any;
            const player = initial.core.players['1'];
            const situation = FATE_SITUATIONS.find(card => card.id === 'sit1')!;
            await patchMatchState(matchId, { core: { currentPlayerId: '1', currentTurnIndex: initial.core.turnOrder.indexOf('1'), situation,
                players: { '1': { ...player, mana: 12 } } },
                sys: { ...initial.sys, turnOrder: initial.core.turnOrder, currentPlayerIndex: initial.core.turnOrder.indexOf('1') } }, second);
            await expect.poll(async () => (await read()).core.currentPlayerId).toBe('1');
            await expect.poll(() => second.evaluate(() => (window as any).__BG_TEST_HARNESS__.state.get().core.currentPlayerId)).toBe('1');
            const current = await getMatchState(matchId, undefined, { playerId: '1', credentials: secondKey }) as any;
            const fieldId = current.core.players['1'].skills.find((skill: { id: string }) => skill.id.startsWith('sc_gilles_np:'))?.id;
            expect(fieldId).toBeTruthy();
            const pair = buildFateAiLegalActions({ state: current, playerId: '1' }).flatMap(action => action.commands)
                .filter(command => command.type === 'CONFIRM_ATTACK')
                .map(command => command.payload as { cardIds: string[]; faceDownIds: string[] })
                .find(choice => choice.cardIds.includes(fieldId) && !choice.faceDownIds.includes(fieldId));
            expect(pair, '代表态需要合法的教本与普通牌组合').toBeTruthy();
            await stageFieldCards(fieldId, pair!, await snapshotAction(second, '1'));
            await second.getByTestId('fate-domination-primary-action').click();
            await expect(second.getByTestId('fate-field-attack-choice')).toBeVisible();
            const records = (await readFile(progressLogFile, 'utf8')).trim().split('\n').map(line => JSON.parse(line));
            expect(records.filter(record => record.kind === 'step' && record.id.startsWith('field-select-'))).toHaveLength(pair!.cardIds.length);
            await captureEvidenceSourceIdentity(page, 'fate-domination');
            await captureEvidenceSourceIdentity(second, 'fate-domination');
            return;
        }
        if (combatSmoke) {
            let current = await read();
            const actor = current.core.players['0'];
            expect(actor.commandSpells > 0 && capFateMana(actor.masterId, actor.mana + 4) > actor.mana, '短诊断需要可恢复魔力的令咒').toBe(true);
            await restoreManaWithSeal(page, '0', actor.masterId);
            current = await read();
            const combat = buildFateAiLegalActions({ state: current, playerId: '0' }).flatMap(action => action.commands)
                .filter(command => command.type === 'CONFIRM_ATTACK')
                .map(command => command.payload as { cardIds: string[]; faceDownIds: string[] })
                .find(choice => choice.faceDownIds.length === 1 && choice.cardIds.every(id => current.core.players['0'].hand.some((card: { id: string }) => card.id === id)));
            expect(combat, '短诊断需要一明一暗的合法普通攻击').toBeTruthy();
            await chooseAndConfirmCombat(page, '0', combat!);
            const records = (await readFile(progressLogFile, 'utf8')).trim().split('\n').map(line => JSON.parse(line));
            expect(records.filter(record => record.kind === 'step' && record.action.startsWith('玩家 0 选择攻击 '))).toHaveLength(combat!.cardIds.length);
            expect(records.some(record => record.kind === 'step' && record.action === '玩家 0 切换暗置选牌')).toBe(true);
            expect(records.some(record => record.kind === 'step' && record.action === '玩家 0 确认使用令咒恢复魔力')).toBe(true);
            expect(records.some(record => record.kind === 'step' && record.action.startsWith('玩家 0 确认攻击 '))).toBe(true);
            await captureEvidenceSourceIdentity(page, 'fate-domination');
            await captureEvidenceSourceIdentity(second, 'fate-domination');
            return;
        }
        const beforeMove = await read();
        const moveChecks = ['miyama', 'shinto'].map(locationId => ({ locationId, result: FateDominationDomain.validate(beforeMove, { type: 'MOVE_PLAYER', playerId: '0', payload: { locationId } } as any) }));
        const destination = moveChecks.find(check => check.result.valid)?.locationId;
        if (!destination) console.log('[双席普通移动拒绝]', JSON.stringify(moveChecks));
        expect(destination, '本局首轮须有合法普通移动；其他局面须在后续回合寻找机会').toBeTruthy();
        await capture(page, '行动阶段移动前的位置');
        const beforeMoveEvidence = await snapshotAction(page, '0');
        await page.getByRole('button', { name: '从魔术工房开始常规移动' }).click();
        const originPawn = page.getByRole('button', { name: '玩家1位于魔术工房', exact: true });
        await expect.poll(() => originPawn.evaluate(node => {
            const rect = node.getBoundingClientRect();
            const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
            return rect.left >= 0 && rect.top >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight && Boolean(hit && node.contains(hit));
        }), { timeout: 15000 }).toBe(true);
        await expect.poll(() => page.evaluate(() => {
            const map = document.querySelector('.fd-runtime-map-overlay')?.getBoundingClientRect();
            return Boolean(map && map.width > 0 && map.height > 0);
        }), { timeout: 15000 }).toBe(true);
        for (const check of moveChecks.filter(item => item.result.valid)) {
            const target = page.getByTestId(`fate-domination-location-${check.locationId}`);
            await expect(target).toBeVisible({ timeout: 15000 });
            await expect(target).toBeEnabled({ timeout: 15000 });
        }
        await capture(page, '行动阶段选择移动目的地');
        const moveChoosingEvidence = await snapshotAction(page, '0');
        recordAction('move-choose', '选择本人棋子并查看合法移动目的地', beforeMoveEvidence, moveChoosingEvidence, [
            { name: '本人的棋子处于移动选择态', actual: moveChoosingEvidence.visible.selectedPawns.includes('玩家1位于魔术工房'), expected: true },
            { name: '选择期间位置不变', actual: moveChoosingEvidence.authoritative.locationId, expected: 'workshop' },
        ]);
        await originPawn.click();
        await expect(page.getByRole('button', { name: '从魔术工房开始常规移动' })).toBeVisible();
        expect((await read()).core.players['0'].locationId).toBe('workshop');
        const moveCancelledEvidence = await snapshotAction(page, '0');
        recordAction('move-cancel', '再次点击本人棋子取消移动选择', moveChoosingEvidence, moveCancelledEvidence, [
            { name: '移动选择已取消', actual: moveCancelledEvidence.visible.selectedPawns.includes('玩家1位于魔术工房'), expected: false },
            { name: '取消后位置仍在工房', actual: moveCancelledEvidence.authoritative.locationId, expected: 'workshop' },
        ]);
        await page.getByRole('button', { name: '从魔术工房开始常规移动' }).click();
        const moveRechosenEvidence = await snapshotAction(page, '0');
        recordAction('move-rechoose', '重新选择本人棋子并显示合法移动目标', moveCancelledEvidence, moveRechosenEvidence, [
            { name: '本人棋子重新进入移动选择', actual: moveRechosenEvidence.visible.selectedPawns.includes('玩家1位于魔术工房'), expected: true },
            { name: '重新选择不改变位置', actual: moveRechosenEvidence.authoritative.locationId, expected: 'workshop' },
        ]);
        await clickMapControl(page, page.getByTestId(`fate-domination-location-${destination}`));
        await expect.poll(async () => (await read()).core.players['0'].locationId).toBe(destination);
        const afterMoveEvidence = await snapshotAction(page, '0');
        recordAction('normal-move', '选择合法目的地并移动到战场', moveRechosenEvidence, afterMoveEvidence, [
            { name: '原位置是魔术工房', actual: moveRechosenEvidence.authoritative.locationId, expected: 'workshop' },
            { name: '到达所选合法目的地', actual: afterMoveEvidence.authoritative.locationId, expected: destination },
        ]);
        let afterMove = await read();
        while (afterMove.core.players['0'].mana < 8 && afterMove.core.players['0'].commandSpells > 0) {
            await restoreManaWithSeal(page, '0', afterMove.core.players['0'].masterId);
            afterMove = await read();
        }
        // 保留正费用手牌（如急行）留给骑乘追加阶段测试实际扣费与续行能力；若首轮牌堆未摸到正费用候选，先自然过轮至第 2 回合补牌后再执行骑乘采证。
        const findRiderPair = (state: any) => {
            const currentActor = state.core.players['0'];
            const currentRiderId = currentActor.skills.find((skill: { id: string }) => skill.id.startsWith('sc_iskandar_1:'))?.id;
            if (!currentRiderId) return { riderId: undefined, pair: undefined };
            const riderPairs = buildFateAiLegalActions({ state, playerId: '0' })
                .flatMap(action => action.commands)
                .filter(command => command.type === 'CONFIRM_ATTACK')
                .map(command => command.payload as { cardIds: string[]; faceDownIds: string[] })
                .filter(choice => choice.cardIds.includes(currentRiderId) && !choice.faceDownIds.includes(currentRiderId));
            const sorted = riderPairs.sort((a, b) => {
                const spentCost = (choice: typeof a) => choice.cardIds
                    .filter(id => id !== currentRiderId)
                    .reduce((sum, id) => sum + (fateAttackManaCost(currentActor, id) ?? 0), 0);
                return spentCost(a) - spentCost(b);
            });
            return { riderId: currentRiderId, pair: sorted[0] };
        };
        const advanceToRiderRoundWithPositiveCandidate = async () => {
            for (let step = 0; step < 160; step++) {
                const current = await read();
                expect(current.sys.gameover, '等待正费用骑乘机会时对局不能提前结束').toBeFalsy();
                const choice = current.sys.interaction.current;
                const playerId = choice?.playerId ?? current.core.currentPlayerId;
                const activePage = playerId === '0' ? page : playerId === '1' ? second : undefined;
                const observer = activePage ?? page;
                const beforeProgress = await snapshotAction(observer, playerId, current);
                markProgressStart(beforeProgress);
                if (choice && activePage) {
                    await declinePostBattleRestore(activePage, playerId, choice.id, beforeProgress);
                    continue;
                }
                if (!activePage) {
                    await expect.poll(() => (third.latestState as any)?.core?.phase).toBe(current.core.phase);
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
                        const locationId = ['workshop', 'miyama', 'shinto'].find(id => FateDominationDomain.validate(peer, { type: 'DEPLOY_MASTER', playerId: '2', payload: { locationId: id } } as any).valid);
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
                    await recordProgress(observer, playerId, `第 ${current.core.round} 回合第三席传输客户端：${peerAction}`, beforeProgress);
                    continue;
                }
                const own = playerId === '0' ? current : await getMatchState(matchId, undefined, { playerId: '1', credentials: secondKey }) as any;
                const ownActor = own.core.players[playerId];
                if (own.core.phase === 'outpost' && !ownActor.locationId) {
                    const preferredLoc = playerId === '0' && ownActor.mana < 8 ? 'workshop' : 'miyama';
                    const btn = activePage.locator(`button[data-fate-destination="${preferredLoc}"]:enabled`).first();
                    const target = await btn.count() ? btn : activePage.locator('button[data-fate-destination]:enabled').first();
                    const locationId = await target.getAttribute('data-fate-destination');
                    await target.click();
                    await expect.poll(async () => (await read()).core.players[playerId].locationId).toBe(locationId);
                    await recordProgress(observer, playerId, `第 ${current.core.round} 回合玩家 ${playerId} 部署到 ${locationId}`, beforeProgress);
                    if (playerId === '0' && FateDominationDomain.validate(await read(), { type: 'PLAY_SKILL', playerId: '0', payload: { skillId: ownActor.skills.find((s: { id: string }) => s.id.startsWith('s2:'))?.id } } as any).valid) {
                        const beforeDraw = await snapshotAction(page, '0');
                        await page.getByRole('button', { name: '发动战略部署', exact: true }).click();
                        await expect.poll(async () => (await read()).core.players['0'].hand.length).toBeGreaterThan(ownActor.hand.length);
                        await recordProgress(page, '0', `第 ${current.core.round} 回合玩家 0 发动战略部署补充手牌`, beforeDraw);
                    }
                    continue;
                }
                if (playerId === '0' && own.core.phase === 'action' && !ownActor.normalAttackPlayed) {
                    if (!['miyama', 'shinto'].includes(ownActor.locationId ?? '')) {
                        const moveDest = ['miyama', 'shinto'].find(id => FateDominationDomain.validate(own, { type: 'MOVE_PLAYER', playerId: '0', payload: { locationId: id } } as any).valid);
                        if (moveDest) {
                            await page.getByRole('button', { name: `从${own.core.battlefield[ownActor.locationId].label}开始常规移动` }).click();
                            await clickMapControl(page, page.getByTestId(`fate-domination-location-${moveDest}`));
                            await expect.poll(async () => (await read()).core.players['0'].locationId).toBe(moveDest);
                            await recordProgress(page, '0', `第 ${current.core.round} 回合玩家 0 移动至 ${moveDest}`, beforeProgress);
                            continue;
                        }
                    }
                    while ((await read()).core.players['0'].mana < 8 && (await read()).core.players['0'].commandSpells > 0) {
                        await restoreManaWithSeal(page, '0', ownActor.masterId);
                    }
                    const refreshed = await read();
                    const { pair: candidatePair } = findRiderPair(refreshed);
                    const refreshedActor = refreshed.core.players['0'];
                    const positiveInHand = fateRidingCandidates(refreshed.core, '0').find(card => (fateAttackManaCost(refreshedActor, card.id) ?? 0) > 0);
                    const positiveCost = positiveInHand ? (fateAttackManaCost(refreshedActor, positiveInHand.id) ?? Infinity) : Infinity;
                    if (candidatePair && positiveInHand && refreshedActor.mana >= 3 + positiveCost) {
                        return refreshed;
                    }
                }
                if (own.core.phase === 'action' && !ownActor.normalAttackPlayed) {
                    const pair = chooseCombatPair(own, playerId, true)?.payload as { cardIds: string[]; faceDownIds: string[] } | undefined;
                    if (pair) {
                        await chooseAndConfirmCombat(activePage, playerId, pair);
                        continue;
                    }
                }
                const before = JSON.stringify(current.core);
                await activePage.getByTestId('fate-domination-primary-action').click();
                await expect.poll(async () => JSON.stringify((await read()).core), { timeout: 15000 }).not.toBe(before);
                await recordProgress(observer, playerId, `第 ${current.core.round} 回合玩家 ${playerId} 使用推进按钮`, beforeProgress);
            }
            throw new Error('自然对局未能在预期回合内进入可实付正费用骑乘行动');
        };
        let beforeAttack = await read();
        const actorInit = beforeAttack.core.players['0'];
        // 若首轮手牌暂无可实付正费用骑乘候选（如正费用牌仍在抽牌堆，客户端视野中未揭牌为 hidden），先自然推进后续回合待补牌后再完成骑乘采证。
        const initialPositive = fateRidingCandidates(beforeAttack.core, '0').find(card => (fateAttackManaCost(actorInit, card.id) ?? 0) > 0);
        if (!initialPositive || actorInit.mana < 3 + (fateAttackManaCost(actorInit, initialPositive.id) ?? Infinity)) {
            await chooseAndConfirmCombat(page, '0', chooseCombatPair(beforeAttack, '0', true)!.payload as { cardIds: string[]; faceDownIds: string[] });
            await page.getByTestId('fate-domination-primary-action').click();
            await expect.poll(async () => (await read()).core.currentPlayerId).toBe('1');
            beforeAttack = await advanceToRiderRoundWithPositiveCandidate();
        }
        const actor = beforeAttack.core.players['0'];
        const { riderId, pair } = findRiderPair(beforeAttack);
        if (!pair) console.log('[双席骑乘候选]', JSON.stringify({ mana: actor.mana, locationId: actor.locationId, phase: beforeAttack.core.phase, currentPlayerId: beforeAttack.core.currentPlayerId, interaction: beforeAttack.sys.interaction.current, hand: actor.hand.map((card: { id: string }) => card.id), riderId, validation: FateDominationDomain.validate(beforeAttack, { type: 'CONFIRM_ATTACK', playerId: '0', payload: { cardIds: [actor.hand[0]?.id, riderId], faceDownIds: [], round: beforeAttack.core.round } }), events: beforeAttack.core.currentEvents[actor.locationId] }));
        expect(riderId, '本局须存在骑乘技能').toBeTruthy();
        expect(pair, '本局须有合法的骑乘混选').toBeTruthy();
        const beforeDraftEvidence = await snapshotAction(page, '0');
        for (const [index, cardId] of pair!.cardIds.entries()) {
            const mode = page.getByRole('button', { name: '暗置选牌', exact: true });
            if ((await mode.getAttribute('aria-pressed') === 'true') !== pair!.faceDownIds.includes(cardId)) await mode.click();
            const card = cardId === riderId
                ? page.locator(`[data-card-zone="skill"][data-focus-card="skill-0-${cardId}"]`)
                : page.locator(`[data-card-zone="hand"][data-card-id="${cardId}"]`);
            const beforeSelection = await snapshotAction(page, '0');
            await card.click({ position: { x: 12, y: 70 } });
            const stagedCard = cardId === riderId
                ? page.locator(`[data-card-zone="staged-skill"][data-focus-card="skill-0-${cardId}"]`)
                : page.locator(`[data-card-zone="staged"][data-card-id="${cardId}"]`);
            await expect(stagedCard).toBeVisible();
            const afterSelection = await snapshotAction(page, '0');
            recordAction(`mixed-select-${index + 1}`, cardId === riderId ? '选择骑乘技能' : '选择普通攻击', beforeSelection, afterSelection, [
                { name: '选中的牌出现在草稿区', actual: await stagedCard.isVisible(), expected: true },
                { name: '选牌不扣魔力', actual: afterSelection.authoritative.mana, expected: beforeSelection.authoritative.mana },
            ]);
        }
        expect((await read()).core.players['0'].normalAttackPlayed).toBe(false);
        const afterDraftEvidence = await snapshotAction(page, '0');
        recordAction('mixed-draft', '选择普通攻击与骑乘技能', beforeDraftEvidence, afterDraftEvidence, [
            { name: '选牌不扣魔力', actual: afterDraftEvidence.authoritative.mana, expected: beforeDraftEvidence.authoritative.mana },
            { name: '尚未权威出牌', actual: afterDraftEvidence.authoritative.normalAttackPlayed, expected: false },
        ]);
        await capture(page, '混选攻击与技能的出牌草稿');
        const ordinaryId = pair!.cardIds.find(cardId => cardId !== riderId)!;
        const selectedOrdinary = page.locator(`[data-card-zone="staged"][data-card-id="${ordinaryId}"]`);
        await selectedOrdinary.click({ position: { x: 12, y: 70 } });
        await expect(page.locator(`[data-card-zone="hand"][data-card-id="${ordinaryId}"]`)).toBeVisible();
        expect((await read()).core.players['0'].normalAttackPlayed).toBe(false);
        expect((await read()).core.players['0'].mana).toBe(actor.mana);
        const afterRetractEvidence = await snapshotAction(page, '0');
        recordAction('retract-ordinary', '撤回已选普通攻击', afterDraftEvidence, afterRetractEvidence, [
            { name: '撤回不扣魔力', actual: afterRetractEvidence.authoritative.mana, expected: afterDraftEvidence.authoritative.mana },
            { name: '仍未权威出牌', actual: afterRetractEvidence.authoritative.normalAttackPlayed, expected: false },
        ]);
        await capture(page, '撤回普通牌后的出牌草稿');
        const mode = page.getByRole('button', { name: '暗置选牌', exact: true });
        if ((await mode.getAttribute('aria-pressed') === 'true') !== pair!.faceDownIds.includes(ordinaryId)) await mode.click();
        await page.locator(`[data-card-zone="hand"][data-card-id="${ordinaryId}"]`).click({ position: { x: 12, y: 70 } });
        await expect(selectedOrdinary).toBeVisible();
        const afterOrdinaryReselect = await snapshotAction(page, '0');
        recordAction('reselect-ordinary', '重新选择撤回的普通攻击', afterRetractEvidence, afterOrdinaryReselect, [
            { name: '普通牌重新进入草稿', actual: await selectedOrdinary.isVisible(), expected: true },
            { name: '重新选择不扣魔力', actual: afterOrdinaryReselect.authoritative.mana, expected: afterRetractEvidence.authoritative.mana },
            { name: '仍未权威出牌', actual: afterOrdinaryReselect.authoritative.normalAttackPlayed, expected: false },
        ]);
        await page.getByTestId('fate-domination-primary-action').click();
        await expect.poll(async () => (await read()).core.players['0'].activeSkills).toContain(riderId);
        const afterMixedConfirm = await snapshotAction(page, '0');
        recordAction('mixed-confirm', '确认普通攻击与骑乘技能', afterOrdinaryReselect, afterMixedConfirm, [
            { name: '骑乘已权威出牌', actual: afterMixedConfirm.authoritative.activeSkills.includes(riderId), expected: true },
            { name: '普通牌已权威出牌', actual: afterMixedConfirm.authoritative.activeAttackIds.includes(ordinaryId), expected: true },
            { name: '普通出牌已确认', actual: afterMixedConfirm.authoritative.normalAttackPlayed, expected: true },
        ]);
        const beforeRide = await read();
        const rider = beforeRide.core.players['0'];
        const allCandidates = fateRidingCandidates(beforeRide.core, '0')
            .filter(card => (fateAttackManaCost(rider, card.id) ?? Infinity) <= rider.mana)
            .sort((a, b) => Number((fateAttackManaCost(rider, b.id) ?? 0) > 0) - Number((fateAttackManaCost(rider, a.id) ?? 0) > 0));
        const candidate = allCandidates[0];
        expect(candidate, '本局需要至少一张可支付的正费用骑乘候选').toBeTruthy();
        const ridingCost = fateAttackManaCost(rider, candidate!.id)!;
        expect(ridingCost, '骑乘黄金链须实际验证正费用扣费').toBeGreaterThan(0);
        // 若手牌有足够候选，同时选满 3 张上限并校验第 4 张被拒绝；仅 1–2 张时也按自然手牌选齐。
        const selectedExtraIds: string[] = [candidate!.id];
        let runningCost = ridingCost;
        for (const extraCandidate of allCandidates.slice(1)) {
            if (selectedExtraIds.length >= 3) break;
            const extraCost = fateAttackManaCost(rider, extraCandidate.id) ?? Infinity;
            if (runningCost + extraCost <= rider.mana) {
                selectedExtraIds.push(extraCandidate.id);
                runningCost += extraCost;
            }
        }
        const fourthCandidate = selectedExtraIds.length === 3
            ? allCandidates.find(card => !selectedExtraIds.includes(card.id))
            : undefined;
        const beforeRideOpen = await snapshotAction(page, '0');
        await page.getByRole('button', { name: '发动 骑乘', exact: true }).click();
        await expect(page.locator('[data-riding-choice="true"]')).toBeVisible();
        await expect(page.getByRole('button', { name: '确认攻击', exact: true })).toBeVisible();
        await expect(page.getByRole('button', { name: '确认并继续行动' })).toHaveCount(0);
        await expect(page.getByRole('button', { name: '确认并结束行动' })).toHaveCount(0);
        const afterRideOpen = await snapshotAction(page, '0');
        recordAction('riding-open', '发动骑乘并进入追加牌选择', beforeRideOpen, afterRideOpen, [
            { name: '追加牌选择已打开', actual: afterRideOpen.visible.ridingOpen, expected: true },
            { name: '打开选择未扣追加费用', actual: afterRideOpen.authoritative.mana, expected: beforeRideOpen.authoritative.mana },
        ]);
        await capture(page, '骑乘选择追加手牌', '伊斯坎达尔《骑乘》：打出时：若此牌与一张基础攻击一同打出，抽一张牌。坐骑召唤-行动阶段：打出至多3张基本威力为3或更低的手牌。来源：中文卡图。');
        const manaBadge = page.getByTestId('fate-self-mana').locator('b');
        const extra = page.locator(`[data-card-zone="hand"][data-card-id="${candidate!.id}"]`);
        const beforeRideSelection = await snapshotAction(page, '0');
        await extra.click({ position: { x: 12, y: 70 } });
        await expect(extra).toHaveAttribute('aria-pressed', 'true');
        await expect(manaBadge).toHaveText(String(rider.mana - ridingCost));
        expect((await read()).core.players['0'].mana).toBe(rider.mana);
        expect((await read()).core.players['0'].activeAttackIds).not.toContain(candidate!.id);
        const afterRideSelection = await snapshotAction(page, '0');
        recordAction('riding-select', '选择正费用骑乘追加牌并预览扣费', beforeRideSelection, afterRideSelection, [
            { name: '选择不扣权威魔力', actual: afterRideSelection.authoritative.mana, expected: beforeRideSelection.authoritative.mana },
            { name: '选择未提交追加牌', actual: afterRideSelection.authoritative.activeAttackIds.includes(candidate!.id), expected: false },
        ]);
        await capture(page, '骑乘选中追加牌的费用草稿');
        await extra.click({ position: { x: 12, y: 70 } });
        await expect(extra).toHaveAttribute('aria-pressed', 'false');
        await expect(manaBadge).toHaveText(String(rider.mana));
        expect((await read()).core.players['0'].mana).toBe(rider.mana);
        expect((await read()).core.players['0'].activeAttackIds).not.toContain(candidate!.id);
        const afterRideRetract = await snapshotAction(page, '0');
        recordAction('riding-retract', '撤回骑乘追加牌', afterRideSelection, afterRideRetract, [
            { name: '撤回不扣魔力', actual: afterRideRetract.authoritative.mana, expected: beforeRideSelection.authoritative.mana },
            { name: '撤回未提交追加牌', actual: afterRideRetract.authoritative.activeAttackIds.includes(candidate!.id), expected: false },
        ]);
        await capture(page, '骑乘撤回追加牌');
        for (const id of selectedExtraIds) {
            const cardLoc = page.locator(`[data-card-zone="hand"][data-card-id="${id}"]`);
            await cardLoc.click({ position: { x: 12, y: 70 } });
            await expect(cardLoc).toHaveAttribute('aria-pressed', 'true');
        }
        await expect(manaBadge).toHaveText(String(rider.mana - runningCost));
        if (fourthCandidate) {
            const fourthLoc = page.locator(`[data-card-zone="hand"][data-card-id="${fourthCandidate.id}"]`);
            await expect(fourthLoc).toHaveAttribute('aria-disabled', 'true');
            const box = (await fourthLoc.boundingBox())!;
            await page.mouse.click(box.x + 12, box.y + 70);
            await expect(fourthLoc).toHaveAttribute('aria-pressed', 'false');
        }
        const afterRideReselect = await snapshotAction(page, '0');
        recordAction('riding-reselect', '重新选择骑乘追加牌', afterRideRetract, afterRideReselect, [
            { name: '重新选择仍未扣魔力', actual: afterRideReselect.authoritative.mana, expected: afterRideRetract.authoritative.mana },
            { name: '选择仍未提交追加牌', actual: afterRideReselect.authoritative.activeAttackIds.includes(candidate!.id), expected: false },
        ]);
        await page.getByRole('button', { name: '确认攻击', exact: true }).click();
        await expect.poll(async () => (await read()).core.players['0'].activeAttackIds).toContain(candidate!.id);
        expect((await read()).core.players['0'].mana).toBe(rider.mana - runningCost);
        const afterRideConfirm = await snapshotAction(page, '0');
        recordAction('riding-confirm', '确认骑乘追加牌并保留继续行动权', afterRideReselect, afterRideConfirm, [
            { name: '追加牌已提交', actual: afterRideConfirm.authoritative.activeAttackIds.includes(candidate!.id), expected: true },
            { name: '按实际费用扣魔力', actual: afterRideConfirm.authoritative.mana, expected: rider.mana - runningCost },
            { name: '保留本席行动权继续操作', actual: afterRideConfirm.authoritative.currentPlayerId, expected: '0' },
        ]);
        await capture(page, '骑乘追加确认后结算费用');
        const afterRideState = await read();
        const rushAfterRide = afterRideState.core.players['0'].hand.find((card: { id: string; definitionId: string }) => selectedExtraIds.includes(card.id) && card.definitionId === 'cardSurveil');
        const rushTarget = rushAfterRide ? (['miyama', 'shinto', 'recon', 'workshop'] as const).find(loc => FateDominationDomain.validate(afterRideState, { type: 'PLAY_SKILL', playerId: '0', payload: { skillId: rushAfterRide.id, targetLocationId: loc } } as any).valid) : undefined;
        if (rushAfterRide && rushTarget) {
            const beforeRush = await snapshotAction(page, '0');
            await page.locator(`[data-card-zone="active"][data-card-id="${rushAfterRide.id}"]`).click({ position: { x: 12, y: 70 } });
            const targetLoc = page.getByTestId(`fate-domination-location-${rushTarget}`);
            await clickMapControl(page, rushTarget === 'recon' ? targetLoc.getByText('侦察', { exact: true }) : targetLoc);
            await expect.poll(async () => (await read()).core.players['0'].locationId).toBe(rushTarget);
            const afterRush = await snapshotAction(page, '0');
            recordAction('riding-continue-ability', '骑乘确认后继续发动已追加的急行移动', beforeRush, afterRush, [
                { name: '急行触发移动生效', actual: afterRush.authoritative.locationId, expected: rushTarget },
                { name: '效果移动不另扣魔力', actual: afterRush.authoritative.mana, expected: beforeRush.authoritative.mana },
            ]);
        }
        if (traceSmoke) {
            const diagnosticFile = path.join(run.stagingDir, '骑乘动作短诊断.json');
            await writeFile(diagnosticFile, JSON.stringify({ matchId, sourceStatus: 'pending',
                scope: '仅骑乘动作记录诊断，未到终局', actionCoverage: 'partial', actionSteps }, null, 2));
            const identity = await captureEvidenceSourceIdentity(page, 'fate-domination');
            await captureEvidenceSourceIdentity(second, 'fate-domination');
            await writeFile(diagnosticFile, JSON.stringify({ matchId, ...identity, sourceStatus: 'verified',
                scope: '仅骑乘动作记录诊断，未到终局', actionCoverage: 'partial', actionSteps }, null, 2));
            return;
        }
        await page.getByTestId('fate-domination-primary-action').click();
        await expect.poll(async () => (await read()).core.currentPlayerId).toBe('1');
        const afterRidePass = await snapshotAction(page, '0');
        recordAction('riding-end-action', '骑乘确认后结束第一席行动', afterRideConfirm, afterRidePass, [
            { name: '行动权交给第二席', actual: afterRidePass.authoritative.currentPlayerId, expected: '1' },
        ]);
        const readField = async () => await getMatchState(matchId, undefined, { playerId: '1', credentials: secondKey }) as any;
        if (forcedFieldRestriction) {
            const state = await readField();
            const restriction = FATE_SITUATIONS.find(card => card.id === 'sit8')!;
            expect(restriction).toBeTruthy();
            await patchMatchState(matchId, { core: { situation: restriction,
                situationDeck: state.core.situationDeck?.map((card: { id: string }) => card.id === restriction.id ? state.core.situation : card) },
                sys: { ...state.sys, turnOrder: state.core.turnOrder, currentPlayerIndex: state.core.currentTurnIndex } }, second);
            await expect.poll(async () => (await readField()).core.situation.id).toBe('sit8');
        }
        let fieldBeforeMana = await readField();
        while (fieldBeforeMana.core.players['1'].commandSpells > 1 && capFateMana(fieldBeforeMana.core.players['1'].masterId, fieldBeforeMana.core.players['1'].mana + 4) > fieldBeforeMana.core.players['1'].mana) {
            await restoreManaWithSeal(second, '1', fieldBeforeMana.core.players['1'].masterId);
            fieldBeforeMana = await readField();
        }
        let beforeField = await readField();
        let fieldActor = beforeField.core.players['1'];
        const fieldId = fieldActor.skills.find((skill: { id: string }) => skill.id.startsWith('sc_gilles_np:'))?.id;
        expect(fieldId).toBeTruthy();
        const fieldEffectText = '吉尔·德·雷《螺湮城教本》：打出时：将此牌放置于你所在的战场或关闭此牌。古神的呼唤—此牌失去宝具属性。当你位于被放置的此牌所在的战场时，将此牌加入攻击。当你于此战场战败、该战场关闭或其不（再）为战场时，关闭此牌。来源：中文 CHM 卡图。';
        const findFieldPair = (state: any) => buildFateAiLegalActions({ state, playerId: '1' })
            .flatMap(action => action.commands).filter(command => command.type === 'CONFIRM_ATTACK')
            .map(command => command.payload as { cardIds: string[]; faceDownIds: string[] })
            .find(choice => choice.cardIds.includes(fieldId) && !choice.faceDownIds.includes(fieldId));
        let fieldPair = findFieldPair(beforeField);
        const waitedForField = !fieldPair;
        const beforeFieldWait = await snapshotAction(second, '1');
        if (forcedFieldRestriction) expect(fieldPair, '代表态须先由真实局势禁止宝具').toBeFalsy();
        if (!fieldPair) {
            console.log('[双席等待场地机会]', JSON.stringify({ round: beforeField.core.round, situation: beforeField.core.situation.id, validation: FateDominationDomain.validate(beforeField, { type: 'CONFIRM_ATTACK', playerId: '1', payload: { cardIds: [fieldActor.hand[0]?.id, fieldId], faceDownIds: [], round: beforeField.core.round } }) }));
            const selection = FateDominationDomain.validate(beforeField, { type: 'SELECT_ATTACK_CARD', playerId: '1', payload: { cardId: fieldId, faceDown: false } });
            if (!selection.valid && selection.error === 'noblePhantasmForbidden') {
                const beforeForbidden = await snapshotAction(second, '1');
                const forbiddenCard = second.locator(`[data-card-zone="skill"][data-focus-card="skill-1-${fieldId}"]`);
                await expect(second.getByTestId('fate-self-mana').locator('b')).toHaveText(String(fieldActor.mana));
                await expect(forbiddenCard).toBeVisible();
                const bounds = await forbiddenCard.boundingBox();
                expect(bounds).toBeTruthy();
                // aria-disabled 仍接收真实鼠标点击以反馈原因；Playwright 的 locator.click 会主动拒绝它。
                await second.mouse.click(bounds!.x + 12, bounds!.y + 70);
                await expect(second.getByText('当前局势禁止使用宝具。')).toBeVisible();
                expect((await readField()).core.players['1'].mana).toBe(fieldActor.mana);
                expect((await readField()).core.players['1'].normalAttackPlayed).toBe(false);
                const afterForbidden = await snapshotAction(second, '1');
                recordAction('field-forbidden', '点击被局势禁止的宝具', beforeForbidden, afterForbidden, [
                    { name: '显示禁用原因', actual: await second.getByText('当前局势禁止使用宝具。').isVisible(), expected: true },
                    { name: '拒绝未扣魔力', actual: afterForbidden.authoritative.mana, expected: beforeForbidden.authoritative.mana },
                    { name: '拒绝未确认出牌', actual: afterForbidden.authoritative.normalAttackPlayed, expected: false },
                ]);
                await capture(second, '局势禁止宝具时的拒绝反馈', fieldEffectText);
            }
        }
        // 局势可能暂时禁止宝具：三席继续合法行动并换日，直到真实出现可出场地牌的机会。
        for (let step = 0; !fieldPair && step < 250; step++) {
            const current = await read();
            expect(current.sys.gameover, '等待场地牌机会时游戏不能提前结束').toBeFalsy();
            const choice = current.sys.interaction.current;
            const playerId = choice?.playerId ?? current.core.currentPlayerId;
            const activePage = playerId === '0' ? page : playerId === '1' ? second : undefined;
            const observer = activePage ?? page;
            const beforeProgress = await snapshotAction(observer, playerId, current);
            markProgressStart(beforeProgress);
            if (choice && activePage) {
                await declinePostBattleRestore(activePage, playerId, choice.id, beforeProgress);
                continue;
            }
            if (!activePage) {
                await expect.poll(() => (third.latestState as any)?.core?.phase).toBe(current.core.phase);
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
                    const locationId = ['miyama', 'shinto', 'workshop'].find(id => FateDominationDomain.validate(peer, { type: 'DEPLOY_MASTER', playerId: '2', payload: { locationId: id } } as any).valid);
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
                await recordProgress(observer, playerId, `第 ${current.core.round} 回合第三席传输客户端：${peerAction}`, beforeProgress);
                continue;
            }
            const own = playerId === '0' ? current : await readField();
            const actor = own.core.players[playerId];
            if (own.core.phase === 'outpost' && !actor.locationId) {
                const battle = activePage.locator('button[data-fate-destination="miyama"]:enabled, button[data-fate-destination="shinto"]:enabled').first();
                const target = await battle.count() ? battle : activePage.locator('button[data-fate-destination]:enabled').first();
                const locationId = await target.getAttribute('data-fate-destination');
                await target.click();
                await expect.poll(async () => (await read()).core.players[playerId].locationId).toBe(locationId);
                await recordProgress(observer, playerId, `第 ${current.core.round} 回合玩家 ${playerId} 部署到 ${locationId}`, beforeProgress);
                continue;
            }
            if (own.core.phase === 'action' && !actor.normalAttackPlayed) {
                if (playerId === '1') {
                    beforeField = own;
                    fieldActor = actor;
                    fieldPair = findFieldPair(own);
                    if (fieldPair) break;
                }
                const pair = chooseCombatPair(own, playerId, false)?.payload as { cardIds: string[]; faceDownIds: string[] } | undefined;
                if (pair) {
                    await chooseAndConfirmCombat(activePage, playerId, pair);
                    continue;
                }
            }
            const previous = JSON.stringify(current.core);
            await activePage.getByTestId('fate-domination-primary-action').click();
            await expect.poll(async () => JSON.stringify((await read()).core), { timeout: 15000 }).not.toBe(previous);
            await recordProgress(observer, playerId, `第 ${current.core.round} 回合玩家 ${playerId} 使用推进按钮`, beforeProgress);
        }
        if (!fieldPair) console.log('[双席场地候选]', JSON.stringify({ mana: fieldActor.mana, locationId: fieldActor.locationId, hand: fieldActor.hand.map((card: { id: string }) => card.id), validation: FateDominationDomain.validate(beforeField, { type: 'CONFIRM_ATTACK', playerId: '1', payload: { cardIds: [fieldActor.hand[0]?.id, fieldId], faceDownIds: [], round: beforeField.core.round } }), events: beforeField.core.currentEvents[fieldActor.locationId] }));
        expect(fieldPair, '吉尔席须有合法场地牌组合').toBeTruthy();
        if (waitedForField) {
            const availableFieldCard = second.locator(`[data-card-zone="skill"][data-focus-card="skill-1-${fieldId}"]`);
            await expect(availableFieldCard).not.toHaveAttribute('aria-disabled', 'true');
            const afterFieldWait = await snapshotAction(second, '1');
            recordAction('field-available', '自然推进后宝具恢复可选', beforeFieldWait, afterFieldWait, [
                { name: '宝具已恢复可选', actual: await availableFieldCard.getAttribute('aria-disabled') === 'true', expected: false },
                { name: '权威状态有合法出牌组合', actual: Boolean(fieldPair), expected: true },
            ]);
            await capture(second, '换日后教本恢复可选', fieldEffectText);
        }
        const beforeFieldDraft = await snapshotAction(second, '1');
        await stageFieldCards(fieldId!, fieldPair!, beforeFieldDraft);
        const afterFieldDraft = await snapshotAction(second, '1');
        recordAction('field-draft', '选择普通攻击与螺湮城教本', beforeFieldDraft, afterFieldDraft, [
            { name: '选牌不扣魔力', actual: afterFieldDraft.authoritative.mana, expected: beforeFieldDraft.authoritative.mana },
            { name: '选牌尚未提交', actual: afterFieldDraft.authoritative.normalAttackPlayed, expected: false },
        ]);
        await second.getByTestId('fate-domination-primary-action').click();
        const placementChoice = second.getByTestId('fate-field-attack-choice');
        await expect(placementChoice).toBeVisible();
        const afterFieldConfirm = await snapshotAction(second, '1');
        recordAction('field-confirm', '确认教本与普通攻击，进入场地放置选择', afterFieldDraft, afterFieldConfirm, [
            { name: '放置选择已出现', actual: await placementChoice.isVisible(), expected: true },
        ]);
        await capture(second, '螺湮城教本选择放置或关闭', fieldEffectText);
        const beforePlacement = await snapshotAction(second, '1');
        await placementChoice.getByRole('button', { name: /^放置到/ }).click();
        await expect.poll(async () => (await read()).core.battlefieldAttacks?.some((card: { playerId: string; skillId: string }) => card.playerId === '1' && card.skillId === fieldId)).toBe(true);
        await expect(page.locator('[data-fate-field-attack]')).toBeVisible();
        await expect(second.locator('[data-fate-field-attack]')).toBeVisible();
        const placed = await readField();
        const placedRound = placed.core.round;
        const fieldLocation = placed.core.battlefieldAttacks.find((card: { skillId: string }) => card.skillId === fieldId).locationId;
        const placementEventId = placed.sys.eventStream.entries.at(-1)?.id ?? 0;
        const afterPlacement = await snapshotAction(second, '1');
        recordAction('field-place', '选择将螺湮城教本放置于战场', beforePlacement, afterPlacement, [
            { name: '原场地无该牌', actual: beforePlacement.authoritative.battlefieldAttacks.some((card: { skillId: string }) => card.skillId === fieldId), expected: false },
            { name: '战场已放置该牌', actual: afterPlacement.authoritative.battlefieldAttacks.some((card: { skillId: string }) => card.skillId === fieldId), expected: true },
            { name: '放置者页面显示场地牌', actual: afterPlacement.visible.fieldCards.length > 0, expected: true },
        ]);
        await capture(second, '螺湮城教本放置在战场');
        // 正式令咒移动使角色离开战场，让场地牌有机会跨轮保留；不修改权威状态。
        if (FateDominationDomain.validate(placed, { type: 'USE_COMMAND_SPELL', playerId: '1', payload: { effect: 'move', targetLocationId: 'recon' } }).valid) {
            const beforeSealMove = await snapshotAction(second, '1');
            await second.getByRole('button', { name: '使用令咒', exact: true }).click();
            await second.getByRole('button', { name: /^令咒移动/ }).click();
            await clickMapControl(second, second.getByTestId('fate-domination-location-recon').getByText('侦察', { exact: true }));
            await expect.poll(async () => (await readField()).core.players['1'].locationId).toBe('recon');
            const afterSealMove = await snapshotAction(second, '1');
            recordAction('field-owner-seal-move', '使用令咒移动至侦察', beforeSealMove, afterSealMove, [
                { name: '移动到侦察', actual: afterSealMove.authoritative.locationId, expected: 'recon' },
                { name: '令咒减少一枚', actual: afterSealMove.authoritative.commandSpells, expected: beforeSealMove.authoritative.commandSpells - 1 },
            ]);
        }
        for (let step = 0; step < 35; step++) {
            const current = await read();
            if (current.core.round > placedRound || current.sys.gameover) break;
            const choice = current.sys.interaction.current;
            const playerId = choice?.playerId ?? current.core.currentPlayerId;
            const activePage = playerId === '0' ? page : playerId === '1' ? second : undefined;
            const observer = activePage ?? page;
            const beforeProgress = await snapshotAction(observer, playerId, current);
            markProgressStart(beforeProgress);
            let progressAction = '';
            if (choice && activePage) {
                await declinePostBattleRestore(activePage, playerId, choice.id, beforeProgress);
                continue;
            } else if (playerId === '2') {
                await expect.poll(() => (third.latestState as any)?.core?.currentPlayerId).toBe('2');
                await expect.poll(() => (third.latestState as any)?.core?.phase).toBe(current.core.phase);
                await expect.poll(() => (third.latestState as any)?.core?.battleResolution?.step ?? null).toBe(current.core.battleResolution?.step ?? null);
                if (choice) await expect.poll(() => (third.latestState as any)?.sys?.interaction?.current?.id).toBe(choice.id);
                const version = third.lastReceivedStateID;
                if (choice) {
                    const option = choice.data.options.find((item: { disabled?: boolean }) => !item.disabled);
                    expect(option).toBeTruthy();
                    expect(third.sendCommand('SYS_INTERACTION_RESPOND', { interactionId: choice.id, optionId: option.id })).toBe(true);
                    progressAction = `第三席传输客户端响应选择 ${option.id}`;
                } else if (current.core.phase === 'battle' && current.core.battleResolution?.step === 'locations') {
                    const locationId = current.core.battleResolution.locationIds.find((id: string) => !current.core.resolvedLocations.includes(id));
                    expect(third.sendCommand('RESOLVE_LOCATION', { locationId })).toBe(true);
                    progressAction = `第三席传输客户端结算地点 ${locationId}`;
                } else if (current.core.phase === 'action' && !(third.latestState as any).core.players['2'].normalAttackPlayed) {
                    const pair = buildFateAiLegalActions({ state: third.latestState as any, playerId: '2' })
                        .flatMap(action => action.commands).find(command => command.type === 'CONFIRM_ATTACK');
                    if (pair) expect(third.sendCommand(pair.type, pair.payload)).toBe(true);
                    else expect(third.sendCommand('PASS_ACTION', {})).toBe(true);
                    progressAction = pair ? `第三席传输客户端确认攻击 ${JSON.stringify(pair.payload)}` : '第三席传输客户端结束行动';
                } else {
                    const command = current.core.phase === 'action' ? 'PASS_ACTION' : 'ADVANCE_PHASE';
                    expect(third.sendCommand(command, {})).toBe(true);
                    progressAction = `第三席传输客户端 ${command}`;
                }
                try {
                    await expect.poll(() => third.lastReceivedStateID, { timeout: 15000 }).toBeGreaterThan(version);
                } catch (error) {
                    console.log('[双席第三席失败]', JSON.stringify({ phase: current.core.phase, battle: current.core.battleResolution, choice, errors }));
                    throw error;
                }
            } else {
                const own = playerId === '0' ? current : await readField();
                if (own.core.phase === 'action' && !own.core.players[playerId].normalAttackPlayed) {
                    const pair = chooseCombatPair(own, playerId, playerId === '1')?.payload as { cardIds: string[]; faceDownIds: string[] } | undefined;
                    if (pair) {
                        await chooseAndConfirmCombat(activePage!, playerId, pair);
                        continue;
                    }
                }
                const before = JSON.stringify(current.core);
                await expect(activePage!.getByTestId('fate-domination-primary-action')).toBeEnabled({ timeout: 15000 });
                await activePage!.getByTestId('fate-domination-primary-action').click();
                await expect.poll(async () => JSON.stringify((await read()).core), { timeout: 15000 }).not.toBe(before);
                progressAction = `玩家 ${playerId} 使用推进按钮`;
            }
            await recordProgress(observer, playerId, `第 ${current.core.round} 回合${progressAction}`, beforeProgress);
        }
        const nextRound = await read();
        expect(nextRound.core.round, '同一房间必须进入下一轮').toBeGreaterThan(placedRound);
        expect(nextRound.core.battlefieldAttacks?.some((card: { playerId: string; skillId: string }) => card.playerId === '1' && card.skillId === fieldId), '场地牌须实际跨轮保留').toBe(true);
        await expect(page.locator('[data-fate-field-attack]')).toBeVisible();
        const afterFieldCrossRound = await snapshotAction(page, '1');
        recordAction('field-cross-round', '自然推进至下一轮，场地牌继续留场', afterPlacement, afterFieldCrossRound, [
            { name: '回合已经推进', actual: afterFieldCrossRound.authoritative.round > placedRound, expected: true },
            { name: '同一场地牌仍在', actual: afterFieldCrossRound.authoritative.battlefieldAttacks.some((card: { skillId: string }) => card.skillId === fieldId), expected: true },
            { name: '玩家页面仍显示场地牌', actual: afterFieldCrossRound.visible.fieldCards.length > 0, expected: true },
        ]);
        await capture(page, '换日后场地牌留在战场');
        // 继续使用三席正式输入推进，避免把另一局的终局拼接到本局。
        let fieldRemoved = false;
        let removalReason = '';
        let fieldRemovalEvidence: Awaited<ReturnType<typeof snapshotAction>> | undefined;
        for (let step = 0; step < 250; step++) {
            const current = await read();
            if (!fieldRemoved && !current.core.battlefieldAttacks?.some((card: { skillId: string }) => card.skillId === fieldId)) {
                const loss = [...observedEvents.values()].sort((a, b) => b.id - a.id).find((entry: any) => entry.id > placementEventId && entry.event.type === 'LOCATION_RESOLVED'
                    && entry.event.payload.locationId === fieldLocation && entry.event.payload.results.some((result: { playerId: string; status: string }) => result.playerId === '1' && result.status === 'deferred'));
                removalReason = loss ? 'battle-loss' : 'unverified';
                await expect(page.getByTestId('fate-fgo-noble').or(page.getByTestId('fate-fgo-battle'))).toHaveCount(0, { timeout: 60000 });
                await expect(page.locator('[data-fate-field-attack]')).toHaveCount(0);
                const afterFieldRemoval = await snapshotAction(page, '1');
                fieldRemovalEvidence = afterFieldRemoval;
                recordAction('field-retire', '继续对局至战场失利，场地牌退场', afterFieldCrossRound, afterFieldRemoval, [
                    { name: '该场地牌已退场', actual: afterFieldRemoval.authoritative.battlefieldAttacks.some((card: { skillId: string }) => card.skillId === fieldId), expected: false },
                    { name: '玩家页面已移除场地牌', actual: afterFieldRemoval.visible.fieldCards.length, expected: 0 },
                    { name: '游戏服记录战场失利', actual: removalReason, expected: 'battle-loss' },
                ]);
                await capture(page, '战场失利后场地牌退场');
                console.log('[双席场地退场]', JSON.stringify({ round: current.core.round, fieldLocation, removalReason }));
                fieldRemoved = true;
            }
            if (current.sys.gameover) break;
            const choice = current.sys.interaction.current;
            const playerId = choice?.playerId ?? current.core.currentPlayerId;
            const activePage = playerId === '0' ? page : playerId === '1' ? second : undefined;
            const observer = activePage ?? page;
            const beforeProgress = await snapshotAction(observer, playerId, current);
            markProgressStart(beforeProgress);
            if (choice && activePage) {
                await declinePostBattleRestore(activePage, playerId, choice.id, beforeProgress);
                continue;
            }
            if (!activePage) {
                await expect.poll(() => (third.latestState as any)?.core?.phase).toBe(current.core.phase);
                if (choice) await expect.poll(() => (third.latestState as any)?.sys?.interaction?.current?.id).toBe(choice.id);
                else await expect.poll(() => (third.latestState as any)?.core?.currentPlayerId).toBe('2');
                const version = third.lastReceivedStateID;
                const peerState = third.latestState as any;
                let peerAction = '';
                if (choice) {
                    const option = choice.data.options.find((item: { disabled?: boolean }) => !item.disabled);
                    expect(third.sendCommand('SYS_INTERACTION_RESPOND', { interactionId: choice.id, optionId: option.id })).toBe(true);
                    peerAction = `响应选择 ${option.id}`;
                } else if (current.core.phase === 'outpost' && !peerState.core.players['2'].locationId) {
                    const locationId = [fieldLocation, 'miyama', 'shinto', 'workshop'].find(id => FateDominationDomain.validate(peerState, { type: 'DEPLOY_MASTER', playerId: '2', payload: { locationId: id } } as any).valid);
                    expect(locationId).toBeTruthy();
                    expect(third.sendCommand('DEPLOY_MASTER', { locationId })).toBe(true);
                    peerAction = `部署到 ${locationId}`;
                } else if (current.core.phase === 'action' && !peerState.core.players['2'].normalAttackPlayed) {
                    const pair = chooseCombatPair(peerState, '2', false);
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
                await recordProgress(observer, playerId, `第 ${current.core.round} 回合第三席传输客户端：${peerAction}`, beforeProgress);
                continue;
            }
            const own = playerId === '0' ? current : await readField();
            const actor = own.core.players[playerId];
            if (own.core.phase === 'outpost' && !actor.locationId) {
                const field = own.core.battlefieldAttacks?.find((card: { skillId: string }) => card.skillId === fieldId);
                const preferred = field ? activePage.locator(`button[data-fate-destination="${field.locationId}"]:enabled`).first() : activePage.locator('button[data-fate-destination]:enabled').first();
                const target = await preferred.count() ? preferred : activePage.locator('button[data-fate-destination]:enabled').first();
                const locationId = await target.getAttribute('data-fate-destination');
                await target.click();
                await expect.poll(async () => (await read()).core.players[playerId].locationId).toBe(locationId);
                await recordProgress(observer, playerId, `第 ${current.core.round} 回合玩家 ${playerId} 部署到 ${locationId}`, beforeProgress);
                continue;
            }
            if (own.core.phase === 'action' && !actor.normalAttackPlayed) {
                const pair = chooseCombatPair(own, playerId, playerId === '1')?.payload as { cardIds: string[]; faceDownIds: string[] } | undefined;
                if (pair) {
                    await chooseAndConfirmCombat(activePage, playerId, pair);
                    continue;
                }
            }
            const before = JSON.stringify(current.core);
            await activePage.getByTestId('fate-domination-primary-action').click();
            await expect.poll(async () => JSON.stringify((await read()).core), { timeout: 15000 }).not.toBe(before);
            await recordProgress(observer, playerId, `第 ${current.core.round} 回合玩家 ${playerId} 使用推进按钮`, beforeProgress);
        }
        const final = await read();
        expect(final.sys.gameover, '同一正式房间须到达终局').toBeTruthy();
        await expect(page.getByRole('region', { name: '圣杯战争结果' })).toBeVisible();
        await expect(page.getByTestId('fate-fgo-noble').or(page.getByTestId('fate-fgo-battle'))).toHaveCount(0, { timeout: 60000 });
        await capture(page, '同一联网房间到达终局');
        expect(fieldRemoved, '同局必须实际经历场地牌退场').toBe(true);
        expect(removalReason, '须有游戏服战场失利事件证明退场原因').toBe('battle-loss');
        const terminalEvidence = await snapshotAction(page, '0');
        recordAction('terminal', '继续同一房间直至对局结束', fieldRemovalEvidence ?? afterFieldCrossRound, terminalEvidence, [
            { name: 'terminal-gameover', actual: terminalEvidence.authoritative.gameOver, expected: true },
            { name: '玩家页面显示终局', actual: terminalEvidence.visible.gameOver, expected: true },
        ]);
        expect(errors).toEqual([]);
        const serverEventsObserved = [...observedEvents.values()].map(entry => ({ id: entry.id, type: entry.event.type,
            sourceCommandType: entry.event.sourceCommandType ?? null }));
        const uiStates = media.map(item => {
            const shot = shots.find(entry => entry.id === `capture-${item.uiStateId}`);
            if (!shot) throw new Error(`截图状态缺少原始哈希：${item.uiStateId}`);
            return { id: item.uiStateId, stepId: item.behaviorStepId, change: item.uiChange, viewport: item.viewport,
                viewportSize: item.viewportSize, sha256: shot.sha256 };
        });
        const recordedActionIds = new Set(actionSteps.map(step => (step as { id: string }).id));
        const unlinkedStates = uiStates.filter(state => !recordedActionIds.has(state.stepId!)).map(state => state.id);
        const actionCoverage = !forcedFieldRestriction ? 'complete' : 'partial';
        const outcome = forcedFieldRestriction
            ? '禁宝具在线代表态验证拒绝提示、恢复安置、跨轮、战败退场与终局'
            : '同一正式联网房间双浏览器自然完成自选、移动、混选撤回、正费用骑乘与续行能力、教本放置跨轮战败退场及终局';
        const traceFile = path.join(run.stagingDir, 'behavior-trace.json');
        await writeFile(traceFile, JSON.stringify({ gameId: 'fate-domination', evidenceCategory, chainId, captureContract, browserContexts,
            sourceRun: run.runId, sourceStatus: 'pending', status: 'PASS', outcome, terminalStepId: 'terminal', matchId, visualStatus: 'pending', actionCoverage, ridingCost: runningCost, steps: actionSteps, uiStates, unlinkedStates, serverEventsObserved, shots }, null, 2));
        const identity = await captureEvidenceSourceIdentity(page, 'fate-domination');
        await captureEvidenceSourceIdentity(second, 'fate-domination');
        await writeFile(traceFile, JSON.stringify({ gameId: 'fate-domination', evidenceCategory, chainId, captureContract, browserContexts, sourceRun: run.runId,
            ...identity, sourceStatus: 'verified', status: 'PASS', outcome, terminalStepId: 'terminal', matchId, visualStatus: 'pending', actionCoverage, ridingCost: runningCost, steps: actionSteps, uiStates, unlinkedStates, fixtureBoundary: forcedFieldRestriction
                ? { kind: 'representative-state', injections: ['首回合使用本局局势牌构造禁宝具'] }
                : { kind: 'natural-flow', injections: [] }, removalReason, serverEventsObserved, shots }, null, 2));
        if (!forcedFieldRestriction) await promoteEvidenceScreenshotRun(run, { version: 2, gameId: 'fate-domination', evidenceCategory, capturePolicy: 'distinct-ui-state',
            media: media.map(shot => ({ ...shot, sourceRevision: identity.sourceRevision })) });
    } finally {
        third.disconnect();
        await releaseSourceSession(secondContext);
        await releaseSourceSession(context);
        await secondContext.close();
    }
});
