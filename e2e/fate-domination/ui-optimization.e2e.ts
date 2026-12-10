import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { FATE_MASTER_BY_ID, FATE_SERVANT_BY_ID, FATE_SITUATIONS } from '../../src/games/fate-domination/data';
import { createFateAttackDeck } from '../../src/games/fate-domination/domain/setup';
import { initContext } from '../helpers/common';
import { createEvidenceScreenshotRun, promoteEvidenceScreenshotRun } from '../framework/evidenceScreenshots';
import { captureEvidenceSourceIdentity, releaseSourceSession, startSourceSession } from '../framework/sourceIdentity';
import { clickMapControl, openFateRepresentativeBoard, type FateState } from './onlineRepresentativeBoard';

test.afterEach(async ({ context }) => {
    await releaseSourceSession(context);
});

const REQ_COPY = '前哨阶段按钮显示结束前哨阶段';
const REQ_SEAT = '敌方行动席位等高不拉伸且金边与行动中徽章醒目';
const REQ_SEPARATION = '顶部状态提示与右下动作按钮各自使用固定位置';
const REQ_ACTION_LOG = '操作日志过滤查看卡牌噪音并完整显示出牌战力与战果计算明细';

function prepare(
    state: FateState,
    phase: 'outpost' | 'action' | 'battle',
    deployed: boolean,
    current = '0',
) {
    const { core } = state;
    core.phase = phase;
    core.round = 4;
    core.currentPlayerId = current;
    core.turnOrder = [...core.playerIds];
    core.currentTurnIndex = core.turnOrder.indexOf(current);
    core.situation = FATE_SITUATIONS.find(item => item.id === 'sit1')!;
    core.currentEvents = { miyama: [], shinto: [] };
    for (const location of Object.values(core.battlefield)) {
        location.playerIds = [];
        location.eventCards = [];
    }
    const identities = [
        ['m_waver', 'servant-rider', 'miyama'],
        ['m_shinji', 'servant-medusa', 'shinto'],
        ['m_shirou_emiya', 'servant-saber', 'workshop'],
        ['m_kariya', 'servant-berserker', 'workshop'],
        ['m_tokiomi', 'servant-archer', 'workshop'],
    ] as const;
    for (const [index, id] of core.playerIds.entries()) {
        const [masterId, servantId, location] = identities[index];
        const master = FATE_MASTER_BY_ID[masterId];
        const servant = FATE_SERVANT_BY_ID[servantId];
        const deck = createFateAttackDeck(id, servantId);
        const hand = deck.splice(0, 5);
        const locationId = index === 0 && !deployed ? null : location;
        Object.assign(core.players[id], {
            masterId,
            servantId,
            locationId,
            deploymentSlot: locationId ? 0 : null,
            hand,
            deck,
            mana: 10,
            normalAttackPlayed: false,
            selectedAttackIds: [],
            activeAttackIds: [],
            skills: [...(master.skills ?? []), ...(servant.skillCards ?? [])].map((skill, i) => ({
                ...skill,
                id: `${skill.id ?? skill.name}:${i}`,
            })),
        });
        if (locationId) core.battlefield[locationId].playerIds.push(id);
    }
}

async function readSnapshot(page: Page, readState?: () => Promise<FateState>) {
    const visible = await page.evaluate(() => ({
        url: location.href,
        viewport: `${window.innerWidth}x${window.innerHeight}`,
        primaryText: document.querySelector('[data-testid="fate-domination-primary-action"]')?.textContent ?? null,
        hintText: document.querySelector('.fd-phase-target-hint')?.textContent ?? null,
        fieldChoiceCount: document.querySelectorAll('.fd-field-attack-choice button').length,
        fieldPlaceTargetVisible: Boolean(document.querySelector('[data-testid^="fate-domination-field-place-"]')),
        selfCurrent: document.querySelector('.fd-self-dock')?.classList.contains('is-current') ?? false,
        actingText: document.querySelector('.fd-runtime-seat.is-current .fd-runtime-avatar')?.getAttribute('aria-description') ?? null,
        seatHeights: Array.from(document.querySelectorAll('.fd-runtime-seat')).map(n => Math.round(n.getBoundingClientRect().height)),
        logRowCount: document.querySelectorAll('[data-testid="hud-action-log-row"]').length,
    }));
    const state = readState ? await readState() : null;
    const authoritative = state
        ? { round: state.core.round, phase: state.core.phase, currentPlayerId: state.core.currentPlayerId, playerCount: state.core.playerIds.length }
        : { capturedAt: visible.viewport };
    return { visible, authoritative };
}

async function checkDockGeometry(page: Page, targetSelector: string) {
    if (targetSelector === '.fd-phase-target-hint') {
        const hint = page.locator(targetSelector);
        await expect(hint).toHaveAttribute('role', 'status');
        const style = await hint.evaluate(node => ({ top: node.getBoundingClientRect().top, width: node.getBoundingClientRect().width, fontSize: parseFloat(getComputedStyle(node).fontSize), borderLeft: getComputedStyle(node).borderLeftWidth, borderRight: getComputedStyle(node).borderRightWidth, tag: node.tagName, inControl: !!node.closest('.fd-phase-control') }));
        expect(style.top).toBeLessThan(100);
        expect(style.width).toBeGreaterThanOrEqual(360);
        expect(style.fontSize).toBeGreaterThanOrEqual(19);
        expect(style.borderLeft).toBe('0px');
        expect(style.borderRight).toBe('0px');
        expect(style.tag).not.toBe('BUTTON');
        expect(style.inControl).toBe(false);
        return;
    }
    const control = page.locator(targetSelector).first().locator('xpath=ancestor-or-self::*[contains(concat(" ", normalize-space(@class), " "), " fd-phase-control ")]');
    const geometry = await control.evaluate(node => {
        const table = node.closest('.fd-runtime-table')!;
        const r = node.getBoundingClientRect();
        const parent = table.getBoundingClientRect();
        const expected = parseFloat(getComputedStyle(table).getPropertyValue('--fd-hud-inline')) + 64;
        return { right: parent.right - r.right, expected };
    });
    expect(Math.abs(geometry.right - geometry.expected)).toBeLessThan(1);
    for (const button of await control.locator('button').all()) {
        const size = await button.evaluate(node => ({ width: node.clientWidth, scroll: node.scrollWidth, height: node.getBoundingClientRect().height, whiteSpace: getComputedStyle(node).whiteSpace }));
        expect(size.scroll).toBeLessThanOrEqual(size.width);
        expect(size.height).toBeGreaterThanOrEqual(44);
        expect(size.whiteSpace).toBe('nowrap');
    }
}

test('Fate UI 专项优化全证据：文案、等高行动指示、顶部提示与右下按钮', async ({ page, context, baseURL }, testInfo) => {
    test.setTimeout(180000);
    await initContext(context, { skipImageGate: false });
    await startSourceSession(context, baseURL!);
    const run = await createEvidenceScreenshotRun(testInfo, { requireChineseName: true });
    const shots: {
        filename: string;
        stepId: string;
        description: string;
        change: 'layout' | 'panel' | 'interaction-mode' | 'target-highlight';
        sha256: string;
        requirements: string[];
    }[] = [];
    const steps: {
        id: string;
        action: string;
        before: { visible: Record<string, unknown>; authoritative: Record<string, unknown> };
        after: { visible: Record<string, unknown>; authoritative: Record<string, unknown> };
        assertions: { name: string; actual: unknown; expected: unknown }[];
    }[] = [];

    const captureStep = async (
        filename: string,
        stepId: string,
        action: string,
        description: string,
        change: 'layout' | 'panel' | 'interaction-mode' | 'target-highlight',
        requirements: string[],
        before: { visible: Record<string, unknown>; authoritative: Record<string, unknown> },
        readState?: () => Promise<FateState>,
    ) => {
        await expect(page.getByTestId('fate-pixi-map-canvas-host')).toHaveAttribute('data-map-resource-status', 'ready', { timeout: 45000 });
        await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
        const dest = path.join(run.stagingDir, filename);
        await page.screenshot({ path: dest });
        const after = await readSnapshot(page, readState);
        const sha256 = createHash('sha256').update(readFileSync(dest)).digest('hex');
        shots.push({ filename, stepId, description, change, sha256, requirements });
        const expectedTexts: Record<string, string> = {
            'outpost-deployed-1920': '结束前哨阶段', 'outpost-deployed-1280': '结束前哨阶段',
            'outpost-undeployed': '选择部署点位', 'move-target-hint': '选择移动目标',
            'action-need-cards': '选择两张攻击牌', 'action-confirm-ready': '确认攻击',
            'enemy-turn-3p': '等待 对手 1 行动', 'enemy-turn-5p': '等待 对手 1 行动',
        };
        const isField = stepId.startsWith('field-choice-');
        const isPrimary = stepId.startsWith('outpost-deployed-') || stepId === 'action-confirm-ready';
        const isLogPanel = stepId === 'action-log-panel';
        const actual = isLogPanel
            ? (Number(after.visible.logRowCount) > 0 ? 'has-action-log-rows' : 'empty')
            : isField
                ? `${after.visible.fieldPlaceTargetVisible ? 'direct-field' : 'no-field'}:${after.visible.fieldChoiceCount}:${after.visible.hintText}`
                : isPrimary ? after.visible.primaryText : after.visible.hintText;
        const expected = isLogPanel ? 'has-action-log-rows' : isField ? 'direct-field:1:点击深山町战场放置场地牌，或关闭此牌' : expectedTexts[stepId];
        expect(actual).toBe(expected);
        steps.push({ id: stepId, action, before, after, assertions: [{ name: isLogPanel ? 'action-log-rows' : isField ? 'field-choice-count' : isPrimary ? 'primary-label' : 'status-label', actual, expected }] });
    };

    // 1. 1920x1080 前哨已部署（本人行动高亮验证）
    await page.setViewportSize({ width: 1920, height: 1080 });
    const r1 = await openFateRepresentativeBoard(page, context, state => prepare(state, 'outpost', true), 4);
    const b1 = await readSnapshot(page, r1.read);
    await expect(page.getByTestId('fate-domination-primary-action')).toHaveText('结束前哨阶段');
    await expect(page.locator('.fd-self-dock.is-current .fd-runtime-master-avatar')).toBeVisible();
    await checkDockGeometry(page, '.fd-phase-control button');
    await captureStep('01-前哨已部署-右下结束阶段按钮.png', 'outpost-deployed-1920', '检验1920宽屏前哨已部署按钮文案与右下位置', '前哨阶段结束按钮位于右下区域', 'layout', [REQ_COPY, REQ_SEPARATION], b1, r1.read);

    // 2. 1280x720 前哨已部署
    await page.setViewportSize({ width: 1280, height: 720 });
    const r2 = await openFateRepresentativeBoard(page, context, state => prepare(state, 'outpost', true), 4);
    const b2 = await readSnapshot(page, r2.read);
    await expect(page.getByTestId('fate-domination-primary-action')).toHaveText('结束前哨阶段');
    await checkDockGeometry(page, '.fd-phase-control button');
    await captureStep('02-前哨已部署-小屏右下按钮.png', 'outpost-deployed-1280', '检验1280窗口前哨阶段按钮位置', '小屏窗口下结束前哨阶段按钮位于右下', 'layout', [REQ_COPY, REQ_SEPARATION], b2, r2.read);

    // 3. 1920x1080 前哨未部署
    await page.setViewportSize({ width: 1920, height: 1080 });
    const r3 = await openFateRepresentativeBoard(page, context, state => prepare(state, 'outpost', false), 4);
    const b3 = await readSnapshot(page, r3.read);
    await expect(page.getByRole('status').filter({ hasText: '选择部署点位' })).toBeVisible();
    await expect(page.getByTestId('fate-domination-primary-action')).toHaveCount(0);
    await checkDockGeometry(page, '.fd-phase-target-hint');
    await captureStep('03-前哨未部署-选择部署点位非按钮提示.png', 'outpost-undeployed', '进入前哨未部署状态检验选择部署点位与按钮分离', '未部署时顶部显示选择部署点位提示', 'interaction-mode', [REQ_SEPARATION], b3, r3.read);

    // 4. 移动目标选择
    const r4 = await openFateRepresentativeBoard(page, context, state => prepare(state, 'action', true), 4);
    const b4 = await readSnapshot(page, r4.read);
    await page.locator('[data-tutorial-id="fate-pawn-0"]').click();
    await expect(page.getByRole('status').filter({ hasText: '选择移动目标' })).toBeVisible();
    await expect(page.getByTestId('fate-domination-primary-action')).toHaveCount(0);
    await checkDockGeometry(page, '.fd-phase-target-hint');
    await captureStep('04-同类状态-移动目标选择独立提示.png', 'move-target-hint', '点击棋子进入常规移动检验同类目标提示分离', '进入常规移动后顶部显示选择移动目标', 'target-highlight', [REQ_SEPARATION], b4, r4.read);

    // 5 & 6. 行动待选牌 -> 确认攻击
    const r5 = await openFateRepresentativeBoard(page, context, state => prepare(state, 'action', true), 4);
    const b5 = await readSnapshot(page, r5.read);
    await expect(page.getByRole('status').filter({ hasText: '选择两张攻击牌' })).toBeVisible();
    await expect(page.getByTestId('fate-domination-primary-action')).toHaveCount(0);
    await checkDockGeometry(page, '.fd-phase-target-hint');
    await captureStep('05-行动待选牌-非按钮引导提示.png', 'action-need-cards', '进入行动阶段未选牌检验引导提示与无假按钮', '尚未选牌时顶部提示选择两张攻击牌', 'interaction-mode', [REQ_SEPARATION], b5, r5.read);

    const b6 = await readSnapshot(page, r5.read);
    const hand = (await r5.read()).core.players['0'].hand;
    for (const card of hand.slice(0, 2)) {
        await page.locator(`button[data-card-zone="hand"][data-card-id="${card.id}"]`).click({ position: { x: 12, y: 60 } });
    }
    await expect(page.getByTestId('fate-domination-primary-action')).toHaveText('确认攻击');
    await checkDockGeometry(page, '.fd-phase-control button');
    await captureStep('06-行动已选两牌-确认攻击按钮就位.png', 'action-confirm-ready', '选满两张攻击牌检验确认攻击按钮位置', '选满两张牌后右下显示确认攻击按钮', 'panel', [REQ_SEPARATION], b6, r5.read);

    // 7. 3人敌方行动
    const r7 = await openFateRepresentativeBoard(page, context, state => prepare(state, 'action', true, '1'), 3);
    const b7 = await readSnapshot(page, r7.read);
    await expect(page.getByRole('status').filter({ hasText: '等待 对手 1 行动' })).toBeVisible();
    await expect(page.getByTestId('fate-domination-primary-action')).toHaveCount(0);
    await checkDockGeometry(page, '.fd-phase-target-hint');
    const heights3 = await page.locator('.fd-runtime-seat').evaluateAll(nodes => nodes.map(node => Math.round(node.getBoundingClientRect().height)));
    expect(new Set(heights3).size).toBe(1);
    await expect(page.locator('[data-tutorial-id="fate-player-1"].is-current .fd-runtime-avatar')).toHaveAttribute('aria-description', '行动中');
    await expect(page.locator('.fd-seat-acting')).toHaveCount(0);
    const actingStyle = await page.locator('.fd-runtime-seat.is-current').evaluate(node => {
        const avatar = node.querySelector('.fd-runtime-avatar')!;
        const portrait = node.querySelector('.fd-runtime-master-avatar')!;
        const row = node.querySelector('.fd-runtime-seat-row')!;
        const idleRow = document.querySelector('.fd-runtime-seat:not(.is-current) .fd-runtime-seat-row')!;
        return { halo: getComputedStyle(portrait).boxShadow, badge: getComputedStyle(avatar, '::before').content, rowShadow: getComputedStyle(row).boxShadow, background: getComputedStyle(row).backgroundImage, idleOpacity: Number(getComputedStyle(idleRow).opacity) };
    });
    expect(actingStyle.halo).not.toBe('none');
    expect(actingStyle.badge).not.toBe('none');
    expect(actingStyle.rowShadow).not.toBe('none');
    expect(actingStyle.background).toContain('gradient');
    expect(actingStyle.idleOpacity).toBeLessThan(0.8);
    await captureStep('07-敌方行动-三人局席位等高与高亮徽章.png', 'enemy-turn-3p', '切换三人局敌方行动验证席位等高、金边徽章与无禁用按钮', '敌方行动席位金色高亮且顶部显示等待提示', 'target-highlight', [REQ_SEAT, REQ_SEPARATION], b7, r7.read);

    // 8. 5人敌方行动
    const r8 = await openFateRepresentativeBoard(page, context, state => prepare(state, 'action', true, '1'), 5);
    const b8 = await readSnapshot(page, r8.read);
    await expect(page.getByRole('status').filter({ hasText: '等待 对手 1 行动' })).toBeVisible();
    await expect(page.getByTestId('fate-domination-primary-action')).toHaveCount(0);
    await checkDockGeometry(page, '.fd-phase-target-hint');
    const heights5 = await page.locator('.fd-runtime-seat').evaluateAll(nodes => nodes.map(node => Math.round(node.getBoundingClientRect().height)));
    expect(new Set(heights5).size).toBe(1);
    await expect(page.locator('[data-tutorial-id="fate-player-1"].is-current .fd-runtime-avatar')).toHaveAttribute('aria-description', '行动中');
    await expect(page.locator('.fd-seat-acting')).toHaveCount(0);
    await captureStep('08-敌方行动-五人局紧凑等高不跳变.png', 'enemy-turn-5p', '切换五人局敌方行动验证紧凑席位依旧严格等高对齐', '五人满席下对手席位依旧严格等高对齐且无灰色禁用按钮', 'layout', [REQ_SEAT, REQ_SEPARATION], b8, r8.read);

    // 场地攻击直选高亮场地，右下仅保留关闭此牌按钮，分别验证两个视口。
    for (const [index, [width, height]] of ([[1920, 1080], [1280, 720]] as const).entries()) {
        await page.setViewportSize({ width, height });
        const field = await openFateRepresentativeBoard(page, context, state => {
            prepare(state, 'action', true);
            const gilles = state.core.players['0'];
            gilles.servantId = 'servant-gilles';
            gilles.skills = FATE_SERVANT_BY_ID['servant-gilles'].skillCards!.map((skill, i) => ({ ...skill, id: `${skill.id}:${i}` }));
            const skillId = gilles.skills.find(skill => skill.id.startsWith('sc_gilles_np:'))!.id;
            gilles.activeSkills = [skillId];
            const interactionId = `fate:field-attack:${state.core.round}:0:${skillId}`;
            const frameId = `fate:field-attack:frame:ui-opt-${width}`;
            const fieldMeta = { playerId: '0', skillId, locationId: 'miyama' as const, round: state.core.round, frameId };
            state.sys.resolution = {
                activeFrameId: frameId,
                frames: [{
                    id: frameId,
                    kind: 'fate:field-attack',
                    ownerToken: frameId,
                    ordering: 'explicit',
                    status: 'blocked',
                    phase: 'action',
                    phaseGate: 'block-advance-when-blocked',
                    metadata: fieldMeta,
                    blockedBy: { type: 'interaction', id: interactionId },
                }],
            };
            state.sys.interaction.current = {
                id: interactionId,
                kind: 'simple-choice',
                playerId: '0',
                data: {
                    sourceId: 'fate:field-attack',
                    field: fieldMeta,
                    options: [{ id: 'place', label: '放置在战场', value: 'place' }, { id: 'close', label: '关闭此牌', value: 'close' }],
                },
            } as unknown as NonNullable<FateState['sys']['interaction']['current']>;
        }, 4);
        const before = await readSnapshot(page, field.read);
        const directTarget = page.getByTestId('fate-domination-field-place-miyama');
        const choice = page.getByTestId('fate-field-attack-choice');
        await expect(directTarget).toBeVisible();
        await expect(choice.getByRole('button')).toHaveCount(1);
        await expect(choice.getByRole('button', { name: '关闭此牌', exact: true })).toBeVisible();
        await checkDockGeometry(page, '.fd-field-attack-choice');
        const prefix = index === 0 ? '09' : '10';
        await captureStep(`${prefix}-场地直选与关闭按钮-${width}.png`, `field-choice-${width}`, '检查场地高亮直选目标与右下关闭此牌按钮', '直接高亮深山町供点击放置，右下仅保留关闭此牌按钮', 'interaction-mode', [REQ_SEPARATION], before, field.read);
        if (width === 1920) {
            await clickMapControl(page, directTarget);
            await expect.poll(async () => (await field.read()).sys.interaction.current).toBeUndefined();
            await expect.poll(async () => ((await field.read()).core.battlefieldAttacks ?? []).some(item => item.locationId === 'miyama')).toBe(true);
        }
    }

    // 11. 真实出牌 + 结算战斗 + 打开 HUD 操作日志面板验真（去噪 + 战力/战果计算明细）
    await page.setViewportSize({ width: 1920, height: 1080 });
    const r11 = await openFateRepresentativeBoard(page, context, state => {
        const miyamaEvents = [...state.core.battlefield.miyama.eventCards];
        prepare(state, 'action', true);
        state.core.turnOrder = ['1', '2', '0'];
        state.core.currentTurnIndex = 2;
        state.core.currentPlayerId = '0';
        state.core.players['1'].locationId = 'miyama';
        state.core.players['1'].normalAttackPlayed = true;
        state.core.players['1'].hasPassedAction = true;
        state.core.players['1'].activeAttackIds = [state.core.players['1'].hand[0].id];
        state.core.players['2'].locationId = 'shinto';
        state.core.players['2'].normalAttackPlayed = true;
        state.core.players['2'].hasPassedAction = true;
        state.core.players['2'].activeAttackIds = [state.core.players['2'].hand[0].id];
        state.core.battlefield.miyama.playerIds = ['0', '1'];
        state.core.battlefield.miyama.eventCards = miyamaEvents;
        state.core.battlefield.shinto.playerIds = ['2'];
        state.core.battlefield.workshop.playerIds = [];
    }, 3);
    const b11 = await readSnapshot(page, r11.read);
    const primary11 = page.getByTestId('fate-domination-primary-action');
    const handCards11 = (await r11.read()).core.players['0'].hand.slice(0, 2);
    for (const card of handCards11) {
        await page.locator(`button[data-card-zone="hand"][data-card-id="${card.id}"]`).click({ position: { x: 12, y: 60 } });
    }
    await expect(primary11).toHaveText('确认攻击');
    await primary11.click();
    await expect(primary11).toHaveText('结束行动');
    await primary11.click();
    await expect.poll(async () => (await r11.read()).core.phase).toBe('battle');
    const peers = ['1', '2'].map(id => r11.connectPeer(id));
    try {
        for (const [index, peer] of peers.entries()) {
            const id = String(index + 1);
            await expect.poll(() => (peer.latestState as FateState | undefined)?.core.currentPlayerId).toBe(id);
            expect(peer.sendCommand('ADVANCE_PHASE', {})).toBe(true);
        }
        await expect(primary11).toHaveText('完成战斗操作');
        await primary11.click();
        await expect.poll(async () => (await r11.read()).core.phase).toBe('preparation');
    } finally {
        for (const peer of peers) peer.disconnect();
    }
    const skipBattle = page.getByTestId('fate-battle-skip');
    await skipBattle.waitFor({ state: 'visible', timeout: 1500 }).catch(() => {});
    if (await skipBattle.isVisible()) {
        await skipBattle.click();
        await expect(skipBattle).toBeHidden();
    }
    const logButton = page.locator('button[data-fab-id="action-log"]');
    if (!await logButton.isVisible()) await page.getByTestId('fab-menu').locator('button').first().click();
    await logButton.click();
    const logPanel = page.getByTestId('fab-panel-action-log');
    await expect(logPanel).toBeVisible();
    await expect(logPanel.getByTestId('hud-action-log-row').first()).toBeVisible();
    const panelText = await logPanel.innerText();
    expect(panelText).not.toContain('查看卡牌');
    expect(panelText).not.toContain('选择御主');
    expect(panelText).not.toContain('召唤从者');
    expect(panelText).toContain('出牌');
    expect(panelText).toContain('战力');
    expect(panelText).toContain('战果');
    await captureStep('11-操作日志-出牌战力与战果计算明细.png', 'action-log-panel', '完成出牌与战场结算后打开 HUD 操作日志检查战力、战果明细与去噪效果', '操作日志面板清晰展示出牌、战力构成、战场与回合战果计算明细，且无看牌流水噪音', 'panel', [REQ_ACTION_LOG], b11, r11.read);

    const identity = await captureEvidenceSourceIdentity(page, 'fate-domination');
    await writeFile(path.join(run.stagingDir, 'source-identity.json'), JSON.stringify(identity, null, 2));
    // 每次构造代表态分别记录；选牌前后来自同一次牌桌操作。
    const chainFor = (stepId: string) => stepId.startsWith('action-') ? 'action-card-selection' : stepId;
    const chainIds = [...new Set(shots.map(shot => chainFor(shot.stepId)))];
    for (const chainId of chainIds) {
        const chainShots = shots.filter(shot => chainFor(shot.stepId) === chainId);
        const chainSteps = steps.filter(step => chainFor(step.id) === chainId);
        await writeFile(path.join(run.stagingDir, `behavior-trace-${chainId}.json`), JSON.stringify({
            gameId: 'fate-domination',
            evidenceCategory: 'independent',
            chainId,
            sourceRun: run.runId,
            sourceRevision: identity.sourceRevision,
            status: 'PASS',
            description: '正式入口代表态夹具验证；场景由测试夹具构造，记录其中实际执行的检查或操作。',
            outcome: `正式入口代表态夹具验证：${chainShots.map(shot => shot.description).join('；')}。`,
            steps: chainSteps,
            uiStates: chainShots.map(shot => ({ id: shot.stepId, stepId: shot.stepId, change: shot.change, viewport: 'desktop', sha256: shot.sha256 })),
        }, null, 2));
    }

    const chainCounters = new Map<string, number>();
    const media = shots.map(shot => {
        const chainId = chainFor(shot.stepId);
        const chainStep = (chainCounters.get(chainId) ?? 0) + 1;
        chainCounters.set(chainId, chainStep);
        return {
            path: path.relative(process.cwd(), path.join(run.stableDir, shot.filename)).replace(/\\/g, '/'),
            chainId,
            chainStep: String(chainStep).padStart(2, '0'),
            stage: '独特界面态',
            role: 'main-flow' as const,
            viewport: 'desktop' as const,
            transition: shot.description,
            description: shot.description,
            uiStateId: shot.stepId,
            uiChange: shot.change,
            uiChangeReason: shot.description,
            behaviorStepId: shot.stepId,
            sourceRevision: identity.sourceRevision,
            requirements: shot.requirements,
        };
    });

    const stableDir = await promoteEvidenceScreenshotRun(run, {
        gameId: 'fate-domination',
        evidenceCategory: 'independent',
        capturePolicy: 'distinct-ui-state',
        media,
    });

    console.log('EVIDENCE_STABLE_DIR=' + stableDir);
});

