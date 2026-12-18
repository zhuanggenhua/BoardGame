import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { initContext, attachPageDiagnostics, assertNoFatalFrontendErrors } from '../helpers/common';
import { startSourceSession, releaseSourceSession } from '../framework/sourceIdentity';
import { openFateRepresentativeBoard, clickMapControl, panFateMap } from './onlineRepresentativeBoard';
import { prepareServantUi, activateServantSource, preparePostBattleUi } from './servant-ui-pc.fixture';

import { capFateMana } from '../../src/games/fate-domination/domain/rules';
import { FATE_EVENTS, FATE_SERVANT_BY_ID } from '../../src/games/fate-domination/data';

const touch = process.env.FATE_SERVANT_TOUCH === '1';
const device = touch ? '手机横屏' : 'PC';
const press = touch ? 'tap' : 'click';
test.use({ hasTouch: touch, isMobile: touch, viewport: touch ? { width: 936, height: 432 } : { width: 1280, height: 720 }, actionTimeout: 12_000 });
const stage = resolve(touch ? 'temp/servant-ui-touch/staging' : 'temp/servant-ui-pc/staging');

async function capture(page: Page, name: string, note: string, { preserveHover = false } = {}) {
    await mkdir(stage, { recursive: true });
    await expect(page.getByTestId('fate-pixi-map-canvas-host')).toHaveAttribute('data-map-resource-status', 'ready', { timeout: 45_000 });
    if (!touch && !preserveHover) await page.mouse.move(12, 12);
    await expect.poll(() => page.locator('.fd-focus img').evaluateAll(images => images.every(image => (image as HTMLImageElement).complete && (image as HTMLImageElement).naturalWidth > 0))).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: resolve(stage, `${name}.png`), animations: 'disabled' });
    await writeFile(resolve(stage, `${name}.json`), JSON.stringify({ name, note, url: page.url(), viewport: page.viewportSize(), source: '正式在线房间、固定玩家0、注入代表态或布局压力态' }, null, 2));
}

test.beforeEach(async ({ context, baseURL }) => {
    await initContext(context, { skipImageGate: false });
    await startSourceSession(context, baseURL!);
});

test(`${device}代表态：神威车轮大卡、独立检视与直接选择`, async ({ page, context }) => {
    test.setTimeout(120_000);
    const { read } = await openFateRepresentativeBoard(page, context, state => {
        prepareServantUi(state); activateServantSource(state, 'sc_iskandar_2');
        const events = FATE_EVENTS.filter(card => card.name !== '固有结界').slice(0, 2);
        state.core.currentEvents.miyama = events;
        state.core.battlefield.miyama.eventCards = events;
        state.core.eventDeck = FATE_EVENTS.filter(card => !events.some(event => event.id === card.id));
        state.core.eventDeckCount = state.core.eventDeck.length;
    });
    await page.getByRole('button', { name: '发动 神威车轮', exact: true })[press]();
    const event = page.locator('.fd-runtime-map-card-hit.is-chariot-target').first();
    if (touch) await event.tap();
    else await clickMapControl(page, event);
    const choice = page.getByTestId('fate-chariot-choice'); await expect(choice).toBeVisible();
    const before = (await read()).sys.interaction.current;
    if (!touch) await choice.locator('.fd-chariot-card').first().hover();
    await choice.getByRole('button', { name: /^放大/ }).first()[press]();
    await expect(page.getByTestId('fate-runtime-inspection')).toBeVisible();
    await page.getByTestId('fate-inspection-close')[press]();
    expect((await read()).sys.interaction.current?.id).toBe(before?.id);
    await capture(page, '02-神威车轮-事件双卡', '发动神威车轮并点击地图事件，抽出的真实候选大卡可直接选择，检视不提交');
    await choice.locator('.fd-chariot-card > button:first-child').first()[press]();
    await expect(choice).toHaveCount(0);
    await expect.poll(async () => (await read()).sys.interaction.current?.id).not.toBe(before?.id);
});

for (const empty of [false, true]) test(`${device}代表态：调查${empty ? '空手牌完成' : '真实手牌与保留原样'}`, async ({ page, context }) => {
    test.setTimeout(120_000);
    const { read } = await openFateRepresentativeBoard(page, context, state => {
        prepareServantUi(state); state.core.phase = 'outpost';
        if (empty) { const target = state.core.players['1']; target.deck.unshift(...target.hand); target.hand = []; }
    });
    await page.getByRole('button', { name: '发动调查', exact: true })[press]();
    await page.locator('[data-tutorial-id="fate-player-1"] .fd-runtime-avatar')[press]();
    const choice = page.getByTestId('fate-investigation-choice'); await expect(choice).toBeVisible();
    if (!empty) await expect(choice.locator('.fd-investigation-card')).toHaveCount(5);
    await capture(page, empty ? '04-调查-空手牌完成' : '03-调查-对手手牌', empty ? '调查对手无手牌时可完成' : '真实点击调查目标后展示五张正式攻击卡，保留原样可提交');
    const id = (await read()).sys.interaction.current?.id;
    await choice.getByRole('button', { name: empty ? '完成' : '保留原样', exact: true })[press]();
    await expect(choice).toHaveCount(0); expect((await read()).sys.interaction.current?.id).not.toBe(id);
});

test(`${device}代表态：令咒原卡、取消路径、不可用态与魔力提交`, async ({ page, context }) => {
    test.setTimeout(120_000);
    const { read } = await openFateRepresentativeBoard(page, context, state => prepareServantUi(state));
    const open = page.locator('[data-tutorial-id="fate-self-seals"]');
    const choice = page.locator('[data-tutorial-id="fate-seal-choice"]');
    await open[press](); await expect(choice).toBeVisible();
    await page.keyboard.press('Escape'); await expect(choice).toHaveCount(0);
    await open[press](); await choice[press]({ position: { x: 12, y: 12 } }); await expect(choice).toHaveCount(0);
    await open[press](); await choice.getByRole('button', { name: '取消', exact: true })[press](); await expect(choice).toHaveCount(0);
    const seals = (await read()).core.players['0'].commandSpells;
    await open[press](); await choice.getByRole('button', { name: /^令咒移动/ })[press]();
    await expect(choice).toHaveCount(0);
    await expect(page.getByRole('button', { name: '取消移动', exact: true })).toBeVisible();
    expect((await read()).core.players['0'].commandSpells).toBe(seals);
    await capture(page, '06b-令咒移动-直接进入地图', '令咒选择移动后直接进入真实地图，尚未消耗令咒且统一操作条可取消');
    await page.getByRole('button', { name: '取消移动', exact: true })[press]();
    await open[press](); await choice.getByRole('button', { name: /^恢复魔力/ })[press]();
    await capture(page, '06-使用令咒-原卡与选项', '当前御主韦伯的真实令咒特写、三种效果与确认取消；不复抄席位资源');
    const before = (await read()).core.players['0'];
    await choice.getByRole('button', { name: '确认使用', exact: true })[press]();
    await expect(choice).toHaveCount(0);
    await expect.poll(async () => (await read()).core.players['0'].commandSpells).toBe(before.commandSpells - 1);
    await expect.poll(async () => (await read()).core.players['0'].mana).toBe(capFateMana(before.masterId, before.mana + 4));
});

test(`${device}代表态：卫宫令咒图集原卡与移动不可用态`, async ({ page, context }) => {
    test.setTimeout(120_000);
    await openFateRepresentativeBoard(page, context, state => {
        prepareServantUi(state, 'servant-saber', 'm_shirou_emiya');
        state.core.players['0'].locationId = 'workshop'; state.core.players['0'].deploymentSlot = 1;
        state.core.battlefield.miyama.playerIds = []; state.core.battlefield.workshop.playerIds.push('0');
    });
    await page.locator('[data-tutorial-id="fate-self-seals"]')[press]();
    const choice = page.locator('[data-tutorial-id="fate-seal-choice"]');
    await expect(choice.getByRole('button', { name: /^令咒移动/ })).toBeDisabled();
    await expect(choice.getByRole('button', { name: '确认使用', exact: true })).toBeDisabled();
    await expect(choice.locator('[data-card-atlas-frame=true]')).toBeVisible();
    await capture(page, '06c-卫宫令咒-不可用态', '卫宫真实图集令咒原卡；位于工房时移动不可用，未选效果时确认不可用，取消完整');
    await choice.getByRole('button', { name: '取消', exact: true })[press](); await expect(choice).toHaveCount(0);
});
test.afterEach(async ({ context }) => { await releaseSourceSession(context); });

test(`${device}代表态：Saber战后必选特写、焦点循环与恢复令咒`, async ({ page, context }) => {
    test.setTimeout(120_000);
    const { read, connectPeer } = await openFateRepresentativeBoard(page, context, preparePostBattleUi);
    const clients = ['0', '1', '2'].map(id => connectPeer(id));
    try {
        for (const client of clients) await expect.poll(() => client.lastReceivedStateID).not.toBeNull();
        await page.getByTestId('fate-domination-primary-action')[press]();
        for (const client of clients.slice(1)) {
            const version = client.lastReceivedStateID!;
            expect(client.sendCommand('ADVANCE_PHASE', {})).toBe(true);
            await expect.poll(() => client.lastReceivedStateID).toBeGreaterThan(version);
        }
        for (const locationId of ['miyama', 'shinto', 'recon']) {
            const state = await read();
            if (state.sys.interaction.current?.data.sourceId === 'fate:post-battle-seal') break;
            const client = clients[Number(state.core.currentPlayerId)];
            const version = client.lastReceivedStateID!;
            expect(client.sendCommand('RESOLVE_LOCATION', { locationId })).toBe(true);
            await expect.poll(() => client.lastReceivedStateID).toBeGreaterThan(version);
        }
    } finally { for (const client of clients) client.disconnect(); }
    const choice = page.locator('[data-tutorial-id="fate-post-battle"]'); await expect(choice).toBeVisible();
    await choice.getByRole('button', { name: '恢复一枚令咒', exact: true }).focus();
    await page.keyboard.press('Shift+Tab');
    await expect(choice.getByRole('button', { name: '不恢复', exact: true })).toBeFocused();
    await page.keyboard.press('Escape'); await expect(choice).toBeVisible();
    await choice[press]({ position: { x: 12, y: 12 } }); await expect(choice).toBeVisible();
    await choice.getByRole('button', { name: '恢复一枚令咒', exact: true })[press]();
    await page.keyboard.press('Shift+Tab');
    await expect(choice.getByRole('button', { name: '确认选择', exact: true })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(choice.getByRole('button', { name: '恢复一枚令咒', exact: true })).toBeFocused();
    await capture(page, '05-Saber战后-恢复令咒', '正式战后流水生成窗口，来源事件大卡与恢复选项同屏，Tab循环且Esc与遮罩不能丢弃结算');
    await choice.getByRole('button', { name: '确认选择', exact: true })[press]();
    await expect(choice).toHaveCount(0);
    await expect.poll(async () => (await read()).core.players['0'].commandSpells).toBe(3);
});

test(`${device}代表态：骑乘选牌、取消与确认及合计威力固定`, async ({ page, context }) => {
    test.setTimeout(120_000);
    const { read } = await openFateRepresentativeBoard(page, context, state => { prepareServantUi(state); activateServantSource(state, 'sc_iskandar_1'); });
    const actor = (await read()).core.players['0'];
    const summary = page.getByTestId('fate-play-summary'); const before = await summary.boundingBox();
    const open = page.getByRole('button', { name: '发动 骑乘', exact: true }); await open[press]();
    await expect(page.locator('[data-riding-choice=true]')).toBeVisible();
    const candidate = page.locator(`button[data-card-zone="hand"][data-card-id="${actor.hand[1].id}"]`);
    await candidate[press](); await expect(candidate).toHaveAttribute('aria-pressed', 'true');
    expect((await summary.boundingBox())?.x).toBe(before?.x); expect((await summary.boundingBox())?.y).toBe(before?.y);
    await capture(page, '07-伊斯坎达尔骑乘-实体选牌', '真实发动骑乘并选一张攻击卡，选中金边、确认与来源卡取消可用；合计威力保持原位');
    await page.getByRole('button', { name: '取消骑乘', exact: true })[press]();
    await expect(page.locator('[data-riding-choice=true]')).toHaveCount(0);
    await open[press](); await candidate[press]();
    await page.getByTestId('fate-domination-primary-action')[press]();
    await expect(page.locator('[data-riding-choice=true]')).toHaveCount(0);
    await expect.poll(async () => (await read()).core.players['0'].activeAttackIds.includes(actor.hand[1].id)).toBe(true);
});

test(`${device}代表态：无穷的武练直接复制实体候选并保留威力位置`, async ({ page, context }) => {
    test.setTimeout(120_000);
    const { read } = await openFateRepresentativeBoard(page, context, state => {
        prepareServantUi(state, 'servant-berserker', 'm_kirei'); activateServantSource(state, 'sc_lance_1'); state.core.phase = 'battle';
    });
    const summary = page.getByTestId('fate-play-summary'); const before = await summary.boundingBox();
    const open = page.getByRole('button', { name: '发动 无穷的武练', exact: true }); await open[press]();
    const candidate = page.getByRole('button', { name: '选择复制 追击', exact: true }).first(); await expect(candidate).toBeVisible();
    expect((await summary.boundingBox())?.x).toBe(before?.x); expect((await summary.boundingBox())?.y).toBe(before?.y);
    await capture(page, '08-兰斯洛特武练-复制候选', '战斗阶段真实发动无穷的武练，实体攻击牌金边候选与取消可见，合计威力不跳动');
    await candidate[press]();
    await expect.poll(async () => (await read()).core.ruleState?.copies?.length ?? 0).toBeGreaterThan(0);
});

for (const [servant, skill] of [['servant-gilles', 'sc_gilles_2'], ['servant-caster', 'sc_medea_2']] as const) {
    for (const activatedRound of [1, 2]) {
        test(`${device}从者补全：${servant}第${activatedRound}轮阵地建造与第2轮攻击分开计数`, async ({ page, context }) => {
            await openFateRepresentativeBoard(page, context, state => {
                prepareServantUi(state, servant, 'm_ryuunosuke');
                state.core.round = 2;
                state.core.phase = 'action';
                const actor = state.core.players['0'];
                const id = actor.skills.find(card => card.id.startsWith(skill + ':'))!.id;
                actor.activeSkills = [id];
                actor.activeSkillRounds = { [id]: activatedRound };
                actor.revealedSkillIds = [id];
                actor.activeAttackIds = [actor.hand.shift()!.id];
                actor.normalAttackPlayed = true;
            });
            const played = page.getByTestId('fate-played-cards');
            await expect(played.locator('.fd-card-above-note.is-residual')).toHaveText('残留');
            await expect(page.getByTestId('fate-play-summary')).toContainText(activatedRound === 1 ? '已打出 · 1' : '已打出 · 2');
        });
    }
    test(`${device}从者补全：${servant}前哨阶段阵地建造保留且不计本轮出牌`, async ({ page, context }) => {
        await openFateRepresentativeBoard(page, context, state => {
            prepareServantUi(state, servant, 'm_ryuunosuke');
            state.core.phase = 'outpost';
            const actor = state.core.players['0'];
            const id = actor.skills.find(card => card.id.startsWith(skill + ':'))!.id;
            actor.activeSkills = [id];
            actor.revealedSkillIds = [id];
        });
        const played = page.getByTestId('fate-played-cards');
        await expect(played.locator(`[data-tutorial-id^="fate-card-${skill}:"]`)).toBeVisible();
        await expect(played.locator('.fd-card-above-note.is-residual')).toHaveText('残留');
        await expect(page.getByTestId('fate-play-summary')).not.toContainText('已打出');
    });
}

test(`${device}代表态：吉尔阵地建造残留标签在卡外且不增加顶部文字条`, async ({ page, context }) => {
    test.setTimeout(120_000);
    await openFateRepresentativeBoard(page, context, state => { prepareServantUi(state, 'servant-gilles', 'm_ryuunosuke'); activateServantSource(state, 'sc_gilles_2'); });
    await expect(page.locator('.fd-card-above-note.is-residual')).toBeVisible();
    await capture(page, '09-吉尔阵地建造-残留徽章', '合法场上阵地建造代表态，残留徽章置于技能卡上方，卡面文字无覆盖');
});

test(`${device}代表态：美狄亚阵地建造残留标签在卡外且不增加顶部文字条`, async ({ page, context }) => {
    test.setTimeout(120_000);
    await openFateRepresentativeBoard(page, context, state => { prepareServantUi(state, 'servant-caster', 'm_ryuunosuke'); activateServantSource(state, 'sc_medea_2'); });
    await expect(page.locator('.fd-card-above-note.is-residual')).toBeVisible();
    await capture(page, '09b-美狄亚阵地建造-残留徽章', '合法场上阵地建造代表态，残留徽章置于技能卡上方，卡面文字无覆盖');
});

test(`${device}对照：已定稿凛单卡特写与时臣多卡视觉基线`, async ({ page, context }) => {
    test.setTimeout(120_000);
    await openFateRepresentativeBoard(page, context, state => { prepareServantUi(state, 'servant-saber', 'm_rin'); state.core.players['0'].rinGems = 10; });
    await page.getByRole('button', { name: '宝石剩余 10', exact: true })[press]();
    await expect(page.locator('.fd-focus.fd-rin-gem-content')).toBeVisible();
    await capture(page, '00a-御主基线-凛单卡特写', '本轮同视口读取已定稿凛的单卡特写，作为360像素原卡与右侧决策按钮的实图对照');
    await page.getByRole('button', { name: '取消', exact: true })[press]();
    await openFateRepresentativeBoard(page, context, state => { prepareServantUi(state, 'servant-saber', 'm_tokiomi'); state.core.turnOrder = ['1', '2', '0']; state.core.currentTurnIndex = 2; });
    await page.getByRole('button', { name: /^时臣的道具 ·/ })[press]();
    await expect(page.locator('.fd-focus.fd-collection')).toBeVisible();
    await page.locator('.fd-collection').getByRole('button', { name: '魔导书', exact: true })[press]();
    await capture(page, '00b-御主基线-时臣多卡选择', '本轮同视口读取已定稿时臣道具，选中魔导书的金边上浮与勾选供多卡界面对照');
});

test(`${device}代表态：对手公开卡复制候选沿用暗金牌桌操作条`, async ({ page, context }) => {
    test.setTimeout(120_000);
    const { read } = await openFateRepresentativeBoard(page, context, state => {
        prepareServantUi(state, 'servant-berserker', 'm_kirei'); activateServantSource(state, 'sc_lance_1');
        const opponent = state.core.players['1'];
        opponent.revealedSkillIds = [opponent.skills.find(skill => skill.id.startsWith('sc_saber_np:'))!.id];
    });
    await page.getByRole('button', { name: /^发动 不为.*荣光$/ })[press]();
    const candidates = page.getByTestId('fate-copy-candidates'); await expect(candidates).toBeVisible();
    const sword = candidates.getByRole('button', { name: '选择复制 誓约胜利之剑', exact: true });
    await expect(sword.locator('[data-cost-change="decrease"]')).toHaveText('↓4');
    await expect(candidates.locator('.fd-card-above-note')).toHaveCount(0);
    await capture(page, '10-兰斯洛特荣光-对手公开候选', '真实发动荣光后，公开的对手实体卡承接复制选择，暗金候选框与统一取消操作同屏');
    if (!touch) await sword.hover();
    const zoom = candidates.getByRole('button', { name: '放大誓约胜利之剑' });
    await expect(zoom).toHaveCSS('position', 'absolute');
    await zoom[press]();
    await page.getByTestId('fate-inspection-close')[press]();
    await expect(sword).toBeVisible();
    await page.getByRole('button', { name: '取消', exact: true })[press]();
    await expect(candidates).toBeHidden();
    await page.getByRole('button', { name: /^发动 不为.*荣光$/ })[press]();
    await sword[press]();
    await expect.poll(async () => (await read()).core.ruleState?.copies?.length ?? 0).toBeGreaterThan(0);
    const copied = page.locator('[data-tutorial-id^="fate-card-sc_lance_3:"]');
    await expect(copied.locator('[data-cost-change="decrease"]')).toHaveText('↓4');
    await capture(page, '10b-兰斯洛特荣光-复制后', '选择誓约胜利之剑后，复制牌保留实际费用');
});

for (const [servant, prefix, title, filename] of [
    ['servant-cu-chulainn', 'sc_cu_2', '战斗续行', '11-库丘林-地图移动'],
    ['servant-lancer', 'sc_diarmuid_3', '战斗续行', '13-迪卢木多-地图移动'],
    ['servant-medusa', 'sc_medusa_np', '骑英之缰绳', '12-美杜莎-地图移动'],
] as const) test(`${device}代表态：${filename}·${title}使用真实地图且可取消`, async ({ page, context }) => {
    test.setTimeout(120_000);
    await openFateRepresentativeBoard(page, context, state => { prepareServantUi(state, servant); activateServantSource(state, prefix); });
    await page.getByRole('button', { name: `发动 ${title}`, exact: true })[press]();
    await expect(page.getByRole('button', { name: '取消移动', exact: true })).toBeVisible();
    await capture(page, filename, `${title}正式技能入口进入地图目标选择，实体地点承接移动且保留取消`);
    await page.getByRole('button', { name: '取消移动', exact: true })[press]();
    await expect(page.getByRole('button', { name: `发动 ${title}`, exact: true })).toBeVisible();
});

test(`${device}代表态：军势双卡步进、取消、Esc、遮罩与确认生成攻击`, async ({ page, context }) => {
    test.setTimeout(120_000);
    const diagnostics = attachPageDiagnostics(page, '军势PC');
    const { read } = await openFateRepresentativeBoard(page, context, state => { prepareServantUi(state); activateServantSource(state, 'sc_iskandar_np'); });
    const open = page.getByRole('button', { name: '发动 王之军势', exact: true });
    const choice = page.getByTestId('fate-army-choice');
    await open[press](); await expect(choice).toBeVisible();
    await page.keyboard.press('Escape'); await expect(choice).toHaveCount(0);
    await open[press](); await choice[press]({ position: { x: 12, y: 12 } }); await expect(choice).toHaveCount(0);
    await open[press](); await choice.getByRole('button', { name: '取消', exact: true })[press](); await expect(choice).toHaveCount(0);
    await open[press]();
    await choice.getByRole('button', { name: '增加 追击', exact: true }).nth(1)[press]();
    await expect(choice.getByTestId('fate-army-count-strength')).toHaveText('4 张');
    await expect(choice.getByTestId('fate-army-count-agility')).toHaveText('1 张');
    if (!touch) await expect(choice.locator('.fd-army-card-shell').first()).toHaveCSS('width', '264px');
    else await expect(choice.locator('.fd-army-card-shell').first()).toBeInViewport({ ratio: 1 });
    await capture(page, '01-王之军势-双卡数量', '真实发动王之军势后调整为追击4张、翻弄1张，确认与取消完整');
    await choice.getByTestId('fate-army-confirm')[press](); await expect(choice).toHaveCount(0);
    await expect.poll(async () => (await read()).core.players['0'].temporaryAttackIds?.length).toBe(5);
    assertNoFatalFrontendErrors([{ label: '军势PC', diagnostics }]);
});

for (const [events, count] of [[1, 3], [3, 2]] as const) {
    test(`${device}布局压力态：${events}事件与${count}战场残留`, async ({ page, context }) => {
        test.setTimeout(120_000);
        await openFateRepresentativeBoard(page, context, state => {
            prepareServantUi(state, 'servant-gilles', 'm_ryuunosuke');
            const core = state.core;
            const pool = FATE_EVENTS.filter(card => card.name !== '固有结界');
            core.currentEvents.miyama = pool.slice(0, events);
            core.battlefield.miyama.eventCards = core.currentEvents.miyama;
            // 布局压力测试借用不同座位的公开技能牌，不能当成海魔可重复出现的规则证据。
            core.battlefieldAttacks = core.playerIds.slice(0, count).map(playerId => {
                const owner = core.players[playerId];
                const skillId = owner.skills.find(skill => skill.id.includes('_np:'))!.id;
                owner.revealedSkillIds = [skillId];
                return { playerId, skillId, locationId: 'miyama' };
            });
        });
        const cards = page.locator('[data-fate-field-attack]');
        await expect(cards).toHaveCount(count);
        await expect(page.getByTestId('fate-pixi-map-canvas-host')).toHaveAttribute('data-map-resource-status', 'ready');
        const box = await cards.first().boundingBox();
        const height = page.viewportSize()!.height;
        await panFateMap(page, 0, Math.min(0, height * .21 - box!.y));
        await expect.poll(async () => (await cards.first().boundingBox())!.y).toBeLessThan(height * .33);
        await capture(page, `14-${events}事件与${count}战场残留`, '仅测试地图槽位与叠放，注入公开技能牌模拟多张残留');
        for (let i = 0; i < count - 1; i++) {
            await cards.nth(i)[press]({position: {x: 8, y: 6}});
            await expect(page.getByTestId('fate-runtime-inspection')).toBeVisible();
            await page.getByTestId('fate-inspection-close')[press]();
        }
        await cards.last()[press]();
        await expect(page.getByTestId('fate-runtime-inspection')).toBeVisible();
        await page.getByTestId('fate-inspection-close')[press]();
    });
}

type RepresentativeRoom = Awaited<ReturnType<typeof openFateRepresentativeBoard>>;

async function finishServantBattle(page: Page, read: RepresentativeRoom['read'], connectPeer: RepresentativeRoom['connectPeer']) {
    const primary = page.getByTestId('fate-domination-primary-action');
    await primary[press]();
    await expect.poll(async () => (await read()).core.phase).toBe('battle');
    const clients = ['0', '1', '2'].map(id => connectPeer(id));
    try {
        for (const client of clients) await expect.poll(() => client.lastReceivedStateID).not.toBeNull();
        await primary[press]();
        for (const client of clients.slice(1)) {
            await expect.poll(async () => (await read()).core.currentPlayerId).toBe(String(clients.indexOf(client)));
            const version = client.lastReceivedStateID!;
            expect(client.sendCommand('ADVANCE_PHASE', {})).toBe(true);
            await expect.poll(() => client.lastReceivedStateID).toBeGreaterThan(version);
        }
        for (const locationId of ['miyama', 'shinto', 'recon']) {
            const state = await read();
            if (state.sys.interaction.current || state.core.round !== 4) break;
            const client = clients[Number(state.core.currentPlayerId)];
            const version = client.lastReceivedStateID!;
            expect(client.sendCommand('RESOLVE_LOCATION', { locationId })).toBe(true);
            await expect.poll(() => client.lastReceivedStateID).toBeGreaterThan(version);
        }
    } finally { for (const client of clients) client.disconnect(); }
}

test(`${device}从者补全：安格拉战败后从六张手牌中选择四张弃置`, async ({page,context})=>{
    test.setTimeout(120_000);
    const {read,connectPeer}=await openFateRepresentativeBoard(page,context,state=>{
        const servant=Object.values(FATE_SERVANT_BY_ID).find(item=>item.skillCards?.some(skill=>skill.id==='sc_angra_1'))!;
        prepareServantUi(state,servant.id,'m_kirei');
        const {core}=state;
        const actor=core.players['0'], winner=core.players['1'];
        const skill=actor.skills.find(card=>card.id.startsWith('sc_angra_1:'))!;
        actor.normalAttackPlayed=true;
        actor.activeSkills=[skill.id];
        actor.activeSkillRounds={[skill.id]:core.round};
        actor.revealedSkillIds=[skill.id];
        const cards=[...actor.hand,...actor.deck];
        const avengers=cards.filter(card=>card.definitionId==='Card_Avenger');
        const others=cards.filter(card=>card.definitionId!=='Card_Avenger');
        actor.hand=[...avengers.slice(0,2),...others.slice(0,4)];
        actor.deck=cards.filter(card=>!actor.hand.includes(card));
        expect(actor.hand).toHaveLength(6);
        expect(avengers.length).toBeGreaterThanOrEqual(2);
        winner.locationId='miyama';
        winner.deploymentSlot=1;
        winner.normalAttackPlayed=true;
        winner.victoryPoints=6;
        const noble=winner.skills.find(card=>card.id.startsWith('sc_saber_np:'))!;
        winner.activeSkills=[noble.id];
        winner.revealedSkillIds=[noble.id];
        core.battlefield.shinto.playerIds=[];
        core.battlefield.miyama.playerIds=['0','1'];
    });
    const activate = page.getByRole('button', {name:/发动.*伪写记载之万象/});
    await activate[press]();
    await expect(activate).toHaveCount(0);
    await finishServantBattle(page, read, connectPeer);
    const state=await read();
    expect({round:state.core.round,actor:state.sys.interaction.current?.playerId,hand:state.core.players['0'].hand.length}).toEqual({round:4,actor:'0',hand:6});
    const bar=page.getByTestId('fate-hand-choice-actions');
    await expect(bar).toContainText('弃置',{timeout:30000});
    const cards=state.core.players['0'].hand;
    const selected = [cards[0], cards[1], cards[4], cards[5]];
    const confirm=bar.getByRole('button',{name:'确认',exact:true});
    for(const card of selected){
        await expect(confirm).toBeDisabled();
        await page.locator(`button[data-card-zone="hand"][data-card-id="${card.id}"]`)[press]({ position: { x: 8, y: 60 } });
    }
    await expect(confirm).toBeEnabled();
    await capture(page,'25-安格拉-战后弃牌','战败后选择两张复仇者和两张普通牌，另两张保留');
    await confirm[press]();
    await expect.poll(async ()=>(await read()).core.players['0'].hand.map(card=>card.id)).toEqual(cards.slice(2,4).map(card=>card.id));
    await expect(bar).toContainText(/剩余\s*2\s*次/);
    const winnerSeat = page.getByRole('button', { name: /从\s*对手\s*1\s*处偷取\s*2\s*点战果/ });
    await expect(winnerSeat).toBeEnabled();
    await expect(page.getByRole('button', { name: /从\s*对手\s*2\s*处偷取/ })).toHaveCount(0);
    const beforeSteal = (await read()).core.players;
    await capture(page, '26-安格拉-偷取战果', '弃置两张复仇者后，可点击击败自己的对手或跳过本次');
    await winnerSeat[press]();
    await expect(bar).toContainText(/剩余\s*1\s*次/);
    const afterSteal = (await read()).core.players;
    expect(afterSteal['0'].victoryPoints).toBe(beforeSteal['0'].victoryPoints + 2);
    expect(afterSteal['1'].victoryPoints).toBe(beforeSteal['1'].victoryPoints - 2);
    await bar.getByRole('button', { name: '跳过本次', exact: true })[press]();
    await expect.poll(async () => (await read()).core.round).toBe(5);
});

test(`${device}从者补全：一之太刀没有明置目标时可以直接追加`,async ({page,context})=>{
    const {read}=await openFateRepresentativeBoard(page,context,state=>{
        prepareServantUi(state,'servant-sasaki','m_kirei');
        activateServantSource(state,'sc_sasaki_1');
        state.core.phase='battle';
        const actor=state.core.players['0'], enemy=state.core.players['1'];
        actor.mana=8;
        actor.hand=[{id:'power-only',definitionId:'cardB1'}];
        enemy.locationId='miyama';
        enemy.hand=[{id:'hidden-only',definitionId:'cardB2'}];
        enemy.activeAttackIds=['hidden-only'];
        enemy.faceDownAttackIds=['hidden-only'];
        state.core.battlefield.shinto.playerIds=[];
        state.core.battlefield.miyama.playerIds=['0','1'];
    });
    await page.getByRole('button',{name:/发动.*一之太刀/})[press]();
    await page.locator('button[data-card-id="power-only"][data-card-zone="hand"]')[press]();
    await expect(page.getByTestId('fate-hand-choice-actions')).toContainText('确认追加力量基础攻击');
    await expect(page.getByTestId('fate-strike-targets')).toHaveCount(0);
    await page.getByTestId('fate-strike-confirm')[press]();
    await expect.poll(async ()=>(await read()).core.players['0'].activeAttackIds).toContain('power-only');
    const {players}=(await read()).core;
    expect(players['0'].mana).toBe(10);
    expect(players['1'].faceDownAttackIds).toEqual(['hidden-only']);
});

for (const close of [true,false]) test(`${device}从者补全：一之太刀${close?'关闭对手攻击':'仅追加力量'}`, async ({page,context})=>{
    const {read}=await openFateRepresentativeBoard(page,context,state=>{
        prepareServantUi(state,'servant-sasaki','m_kirei');
        activateServantSource(state,'sc_sasaki_1');
        state.core.phase='battle';
        const actor=state.core.players['0'], enemy=state.core.players['1'];
        actor.mana=8;
        actor.hand=[{id:'power-basic',definitionId:'cardB1'}];
        enemy.locationId='miyama';
        enemy.hand=[{id:'enemy-basic',definitionId:'cardB2'},{id:'hidden-basic',definitionId:'cardB1'}];
        enemy.activeAttackIds=['enemy-basic','hidden-basic'];
        enemy.faceDownAttackIds=['hidden-basic'];
        state.core.battlefield.shinto.playerIds=[];
        state.core.battlefield.miyama.playerIds=['0','1'];
    });
    const trigger=page.getByRole('button',{name:/发动.*一之太刀/});
    await trigger[press]();
    const confirm=page.getByTestId('fate-strike-confirm');
    await expect(confirm).toBeDisabled();
    const power=page.locator('button[data-card-id="power-basic"][data-card-zone="hand"]');
    await power[press]();
    const target=page.locator('[data-strike-id]');
    await expect(target).toHaveCount(1);
    await expect(target).toHaveAttribute('data-strike-id','enemy-basic');
    await expect(target).toBeVisible();
    await expect.poll(async()=>{
        const card=await target.boundingBox();
        const bar=await page.getByTestId('fate-hand-choice-actions').boundingBox();
        return Boolean(card && bar && card.y+card.height<=bar.y);
    }).toBe(true);
    await page.getByTestId('fate-hand-choice-actions').getByRole('button',{name:'取消'})[press]();
    await expect(target).toHaveCount(0);
    expect((await read()).core.players['0'].mana).toBe(8);
    await trigger[press]();
    await expect(confirm).toBeDisabled();
    await power[press]();
    await power[press]();
    await expect(target).toHaveCount(0);
    await power[press]();
    await capture(page,'24-一之太刀-'+(close?'关闭攻击':'仅追加'),'已选力量牌，只有交战对手的明置基础攻击可选');
    await (close?target:confirm)[press]();
    await expect(confirm).toHaveCount(0);
    const {players}=(await read()).core;
    expect(players['0'].activeAttackIds).toContain('power-basic');
    expect(players['0'].mana).toBe(10);
    expect(players['1'].faceDownAttackIds.includes('enemy-basic')).toBe(close);
});

test(`${device}从者补全：红蔷薇魔力不足时只可压制`, async ({ page, context }) => {
    test.setTimeout(120_000);
    const { read } = await openFateRepresentativeBoard(page, context, state => {
        prepareServantUi(state, 'servant-lancer', 'm_kirei');
        activateServantSource(state, 'sc_diarmuid_2');
        state.core.phase = 'battle';
        state.core.players['0'].mana = 5;
        const opponent = state.core.players['1'];
        opponent.locationId = 'miyama';
        const noble = opponent.skills.find(skill => skill.id.startsWith('sc_saber_np:'))!;
        opponent.activeSkills = [noble.id];
        opponent.revealedSkillIds = [noble.id];
        state.core.battlefield.shinto.playerIds = [];
        state.core.battlefield.miyama.playerIds.push('1');
    });
    const suppress = page.getByRole('button', {name:/压制.*红蔷薇/});
    await expect(suppress).toBeVisible();
    await expect(page.getByRole('button', {name:/换枪.*红蔷薇/})).toHaveCount(0);
    await suppress[press]();
    await expect(suppress).toHaveCount(0);
    const player = (await read()).core.players['0'];
    expect(player.mana).toBe(5);
    expect(player.activeSkills.some(id => id.startsWith('sc_diarmuid_2:'))).toBe(true);
});

test(`${device}从者补全：红蔷薇可单独选择换枪`, async ({ page, context }) => {
    test.setTimeout(120_000);
    const { read } = await openFateRepresentativeBoard(page, context, state => {
        prepareServantUi(state, 'servant-lancer', 'm_kirei');
        activateServantSource(state, 'sc_diarmuid_2');
        state.core.phase = 'battle';
        state.core.players['0'].mana = 6;
        state.core.players['1'].locationId = 'miyama';
        state.core.battlefield.shinto.playerIds = [];
        state.core.battlefield.miyama.playerIds.push('1');
    });
    const swap = page.getByRole('button', {name:/换枪.*红蔷薇/});
    await expect(swap).toBeVisible();
    await expect(page.getByRole('button', {name:/压制.*红蔷薇/})).toBeVisible();
    await capture(page,'18-红蔷薇-选择','战斗阶段可在红蔷薇上选择压制或换枪');
    await swap[press]();
    await expect.poll(async () => (await read()).core.players['0'].mana).toBe(0);
    await expect(page.locator('.fd-played-cards [data-tutorial-id^="fate-card-sc_diarmuid_1:"]')).toBeVisible();
    await expect(swap).toHaveCount(0);
    const swappedPlayer = (await read()).core.players['0'];
    expect(swappedPlayer.activeSkills.filter(id => id.startsWith('sc_diarmuid_1:'))).toHaveLength(1);
    expect(swappedPlayer.activeSkills.some(id => id.startsWith('sc_diarmuid_2:'))).toBe(false);
    await expect(page.getByTestId('fate-played-cards').locator('[data-tutorial-id^="fate-card-sc_diarmuid_2:"]')).toHaveCount(0);
    await capture(page,'19-黄蔷薇-交换','换枪后黄蔷薇进入攻击区');
});

test(`${device}从者补全：心眼（真）展示卡面并消耗三点魔力`, async ({ page, context }) => {
    test.setTimeout(120_000);
    const { read } = await openFateRepresentativeBoard(page, context, state => {
        prepareServantUi(state, 'servant-archer', 'm_kirei');
        state.core.players['0'].mana = 8;
        state.core.players['0'].hand[0].definitionId = 'cardB1';
    });
    const skill = page.locator('[data-tutorial-id^="fate-card-sc_emiya_1:"][data-card-zone="skill"]');
    await expect(skill).toBeVisible();
    await skill[press]();
    await page.locator('button[data-card-zone="hand"]').first()[press]();
    const confirm = page.getByTestId('fate-domination-primary-action');
    await expect(confirm).toHaveAccessibleName('确认攻击');
    await confirm[press]();
    await expect.poll(async () => (await read()).core.players['0'].mana).toBe(5);
    const used = (await read()).core.players['0'];
    expect(used.activeSkills).toContainEqual(expect.stringMatching(/^sc_emiya_1:/));
    const played = page.getByTestId('fate-played-cards').locator('[data-tutorial-id^="fate-card-sc_emiya_1:"]');
    await expect(played).toBeVisible();
    await played.click({ button: 'right' });
    const preview = page.getByTestId('fate-runtime-inspection').locator('img').first();
    await expect(preview).toBeVisible();
    await expect(preview).toHaveAttribute('src', /sc_emiya_1/);
    await capture(page, '28-心眼真-发动后卡面', '卫宫以八点魔力发动后剩五点，出牌区可查看新版卡面');
});

test(`${device}从者补全：无限剑制发动回合与一张普通攻击一起提交`, async ({ page, context }) => {
    test.setTimeout(120_000);
    const { read, connectPeer } = await openFateRepresentativeBoard(page, context, state => {
        prepareServantUi(state, 'servant-archer', 'm_kirei');
        state.core.players['0'].hand[0].definitionId = 'cardB1';
    });
    const primary = page.getByTestId('fate-domination-primary-action');
    await page.locator('[data-tutorial-id^="fate-card-sc_emiya_np:"]')[press]();
    await expect(primary).toHaveCount(0);
    await page.locator('[data-card-zone="hand"]').first()[press]();
    await expect(primary).toHaveAccessibleName('确认攻击');
    await primary[press]();
    await expect.poll(async () => (await read()).core.players['0'].normalAttackPlayed).toBe(true);
    const player = (await read()).core.players['0'];
    expect(player.activeAttackIds).toHaveLength(1);
    expect(player.activeSkills).toEqual([expect.stringMatching(/^sc_emiya_np:/)]);
    expect(player.mana).toBe(1);
    await expect(page.getByTestId('fate-play-summary')).toContainText('已打出 · 2');
    await expect(page.getByTestId('fate-played-cards').locator('[data-tutorial-id^="fate-card-sc_emiya_np:"]')).toBeVisible();
    await capture(page, '20-无限剑制-发动回合', '宝具与普通攻击同出，战斗结束前两张牌保留在出牌区');
    await finishServantBattle(page, read, connectPeer);
    await expect.poll(async () => (await read()).core.round).toBe(5);
    const recovered = (await read()).core.players['0'];
    expect(recovered.hand.map(card => card.id).sort()).toEqual([...player.hand, ...player.deck, ...player.discard].map(card => card.id).sort());
    await expect(page.locator('button[data-card-zone="hand"]')).toHaveCount(12, { timeout: 30000 });
    await expect(page.locator('.fd-runtime-round:not(.is-round-transitioning)')).toContainText(/第\s*5\s*回合/, { timeout: 45000 });
    await capture(page, '27-无限剑制-战后回收', '战斗结束自动回收全部十二张攻击牌');
});

for (const count of [0, 1, 2, 3, 4]) test(`${device}从者补全：无限剑制残留回合打出${count}张`, async ({ page, context }) => {
    test.setTimeout(120_000);
    const { read } = await openFateRepresentativeBoard(page, context, state => {
        prepareServantUi(state, 'servant-archer', 'm_kirei');
        const player = state.core.players['0'];
        const skill = player.skills.find(card => card.id.startsWith('sc_emiya_np:'))!;
        player.activeSkills = [skill.id];
        player.unlimitedBladeWorksActivatedRound = state.core.round - 1;
        player.isRevealed = true;
        player.revealedSkillIds = player.skills.map(card => card.id);
        player.hand.push(...player.deck.splice(0));
    });
    const primary = page.getByTestId('fate-domination-primary-action');
    if (count === 0) await expect(primary).toHaveAccessibleName('打出 0 张');
    const hand = page.locator('[data-card-zone="hand"]');
    const before = (await read()).core.players['0'];
    await expect(hand).toHaveCount(before.hand.length);
    const picked: string[] = [];
    for (let index = 0; index < count; index++) {
        const first = hand.first();
        await expect(first).toHaveAttribute('aria-disabled', 'false');
        const exposed = await first.evaluate(card => {
            const rect = card.getBoundingClientRect();
            const y = Math.floor(rect.height / 2);
            let width = 0;
            while (width < rect.width && card.contains(document.elementFromPoint(rect.left + width + 0.5, rect.top + y))) width++;
            return { width, y };
        });
        expect(exposed.width).toBeGreaterThan(0);
        const id = await first.getAttribute('data-card-id');
        if (!id) throw new Error('手牌缺少实例 ID');
        picked.push(id);
        await first[press]({ position: { x: Math.floor(exposed.width / 2), y: exposed.y } });
        await expect(page.locator(`[data-card-zone="staged"][data-card-id="${id}"]`)).toBeVisible();
        await expect(hand).toHaveCount(before.hand.length - index - 1);
    }
    if (count > 0) await expect(primary).toHaveAccessibleName('确认攻击');
    if (count === 4) {
        await expect(hand.first()).toHaveAttribute('aria-disabled', 'true');
        const [second] = picked.splice(1, 1);
        const staged = page.locator(`[data-card-zone="staged"][data-card-id="${second}"]`);
        const returned = page.locator(`[data-card-zone="hand"][data-card-id="${second}"]`);
        await staged[press]({ position: { x: 12, y: 60 } });
        await expect(returned).toHaveAttribute('aria-disabled', 'false');
        await expect(hand).toHaveCount(before.hand.length - 3);
        await returned[press]({ position: { x: 12, y: 60 } });
        await expect(staged).toBeVisible();
        await expect(hand.first()).toHaveAttribute('aria-disabled', 'true');
        picked.push(second);
    }
    await capture(page, `21-无限剑制-选择${count}张`, '残留回合可选零至四张，满额后不再允许选牌');
    await primary[press]();
    await expect.poll(async () => (await read()).core.players['0'].normalAttackPlayed).toBe(true);
    const after = (await read()).core.players['0'];
    expect(after.activeAttackIds).toEqual(picked);
    expect(after.activeSkills).toContain(before.activeSkills[0]);
    await expect(page.getByTestId('fate-play-summary')).toContainText(`已打出 · ${count}`);
    await expect(page.getByTestId('fate-played-cards').locator('[data-tutorial-id^="fate-card-sc_emiya_np:"]')).toBeVisible();
    if (!count) {
        expect(after.mana).toBe(before.mana);
        const log = page.getByTestId('fab-panel-action-log');
        const toggle = page.locator('button[data-fab-id="action-log"]');
        if (!await toggle.isVisible()) await page.getByTestId('fab-menu').locator('button').first()[press]();
        await toggle[press]();
        await expect(log).toBeVisible();
        await expect(log.getByTestId('hud-action-log-row').filter({ hasText: /打出\s*0\s*张/ }).first()).toBeVisible();
        await capture(page, '22-无限剑制-零张日志', '空选确认后，日志保留实际出牌数量');
    }
});

test(`${device}从者补全：巴比伦之门选属性并按数量支付`, async ({page,context}) => {
    test.setTimeout(120_000);
    const {read} = await openFateRepresentativeBoard(page,context,state => {
        prepareServantUi(state,'servant-gilgamesh','m_kirei');
        state.core.players['0'].hand[0].definitionId = 'cardB1';
    });
    await page.locator('[data-tutorial-id^="fate-card-sc_gil_2:"]')[press]();
    await page.locator('[data-card-zone="hand"]').first()[press]();
    const open = page.getByTestId('fate-domination-primary-action');
    await open[press]();
    const dialog = page.getByTestId('fate-gate-choice');
    await dialog.getByRole('button',{name:'取消'})[press]();
    await open[press]();
    for (const name of ['力量','魔术']) await dialog.getByRole('button',{name})[press]();
    await capture(page,'15-巴比伦之门-属性选择','选择力量与魔术，原卡费用格显示 X 的数值');
    await dialog.getByRole('button',{name:'确认攻击'})[press]();
    await expect.poll(async () => (await read()).core.players['0'].gateTraits).toEqual(['力量','魔术']);
    await expect(page.locator('.fd-gate-traits')).toHaveText('力量 · 魔术');
    await capture(page,'15b-巴比伦之门-出牌','战场保留选择的属性与费用');
    if (!touch) {
        const noble = page.locator('[data-tutorial-id^="fate-card-sc_gil_np:"]');
        await noble.hover();
        await capture(page,'15c-宝具悬停','最右侧宝具的检视按钮避开聊天入口', { preserveHover: true });
        await page.locator('.fd-skill-slot').filter({ has: noble }).locator('.fd-card-inspect').click();
        const inspection = page.getByTestId('fate-runtime-inspection');
        await expect(inspection).toBeVisible();
        await capture(page,'15d-宝具检视','点击最右侧宝具放大镜后检视卡面');
        await page.getByTestId('fate-inspection-close').click();
        await expect(inspection).toBeHidden();
        await expect(page.locator('.fd-gate-traits')).toHaveText('力量 · 魔术');
    }
});

test(`${device}从者补全：主动关闭海魔后移除战场选择并保留同出的攻击`, async ({ page, context }) => {
    test.setTimeout(120_000);
    const { read } = await openFateRepresentativeBoard(page, context, state => {
        prepareServantUi(state, 'servant-gilles', 'm_ryuunosuke');
        state.core.players['0'].hand[0].definitionId = 'cardB1';
    });
    const before = (await read()).core.players['0'];
    const sea = before.skills.find(skill => skill.id.startsWith('sc_gilles_np:'))!;
    await page.locator('[data-tutorial-id^="fate-card-sc_gilles_np:"]')[press]();
    await page.locator('[data-card-zone="hand"]').first()[press]();
    await page.getByTestId('fate-domination-primary-action')[press]();
    const choice = page.getByTestId('fate-field-attack-choice');
    const close = choice.getByRole('button', { name: '关闭此牌', exact: true });
    await expect(close).toBeVisible();
    await expect.poll(async () => (await read()).core.players['0'].activeSkills).toContain(sea.id);
    await capture(page, '23-海魔-放置或关闭', '实付打出海魔后，可以直接点选战场或关闭此牌');
    await close[press]();
    await expect(choice).toBeHidden();
    await expect.poll(async () => (await read()).core.players['0'].activeSkills).not.toContain(sea.id);
    const after = (await read()).core;
    expect(after.battlefieldAttacks?.some(card => card.skillId === sea.id) ?? false).toBe(false);
    expect(after.players['0'].activeAttackIds).toEqual([before.hand[0].id]);
    expect(after.players['0'].mana).toBe(before.mana - 8);
    await expect(page.locator('[data-fate-field-attack]')).toHaveCount(0);
    await expect(page.getByTestId('fate-domination-primary-action')).toHaveAccessibleName('结束行动');
    await capture(page, '24-海魔-主动关闭', '关闭海魔后同出的攻击仍在，恢复结束行动按钮');
});

test(`${device}从者补全：水魔逐牌选择属性`, async ({page,context}) => {
    test.setTimeout(120_000);
    const {read} = await openFateRepresentativeBoard(page,context,state => {
        prepareServantUi(state,'servant-gilles','m_ryuunosuke');
        activateServantSource(state,'sc_gilles_1');
        state.core.players['0'].hand.forEach((card,i) => { card.definitionId = ['cardB1','cardA1','cardA2','cardA3','cardB2'][i]; });
    });
    await page.getByRole('button',{name:/^发动 .*水魔/})[press]();
    const dialog = page.getByTestId('fate-water');
    await dialog.getByRole('button',{name:'力量'}).first()[press]();
    await dialog.getByRole('button',{name:'敏捷'}).nth(1)[press]();
    await capture(page,'16-水魔-逐牌转换','追加两张魔术攻击，分别转为力量和敏捷');
    await dialog.getByRole('button',{name:'确认攻击'})[press]();
    await expect.poll(async () => Object.values((await read()).core.players['0'].waterAttackTypes ?? {})).toEqual(['力量','迅捷']);
});

test(`${device}从者补全：万符必应破戒只列同场玩家`, async ({page,context}) => {
    test.setTimeout(120_000);
    const {read} = await openFateRepresentativeBoard(page,context,state => {
        prepareServantUi(state,'servant-caster','m_ryuunosuke');
        activateServantSource(state,'sc_medea_np');
        state.core.players['1'].locationId='miyama';
        state.core.players['1'].commandSpells=2;
        state.core.battlefield.shinto.playerIds=[];
        state.core.battlefield.miyama.playerIds=['0','1'];
    });
    await page.getByRole('button',{name:'发动 万符必应破戒'})[press]();
    const dialog = page.getByTestId('fate-breaker');
    await expect(dialog.getByRole('button')).toHaveCount(3);
    await capture(page,'17-万符必应破戒-同场目标','仅同场的自己和对手可选，显示各自令咒');
    await dialog.getByRole('button',{name:/对手.*令咒/})[press]();
    await expect.poll(async () => (await read()).core.players['1'].commandSpells).toBe(1);
});
