import { randomUUID, createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { attachPageDiagnostics, assertNoFatalFrontendErrors, initContext } from '../helpers/common';
import { getMatchState } from '../helpers/state-injection';
import { createEvidenceScreenshotRun, promoteEvidenceScreenshotRun, type EvidenceScreenshotIndexEntry } from '../framework/evidenceScreenshots';
import { captureEvidenceSourceIdentity, startSourceSession } from '../framework/sourceIdentity';
import type { MatchState } from '../../src/engine/types';
import type { FateDominationCore } from '../../src/games/fate-domination/domain';
import type { LocationResolvedEvent } from '../../src/games/fate-domination/domain/types';
import { buildFateAiLegalActions } from '../../src/games/fate-domination/ai';
import { fateAttackManaCost } from '../../src/games/fate-domination/domain/attackSelection';
import { validate } from '../../src/games/fate-domination/domain/commands';

type State = MatchState<FateDominationCore>;
type Pair = { cardIds: string[]; faceDownIds: string[] };

const chainId = 'fate-natural-online-field-effects';
const water = 'sc_gilles_np:';
const territory = 'sc_gilles_2:';
const waterText = '吉尔·德·雷《螺湮城教本》：打出时：将此牌放置于你所在的战场或关闭此牌。古神的呼唤—此牌失去宝具属性。当你位于被放置的此牌所在的战场时，将此牌加入攻击。当你于此战场战败、该战场关闭或其不（再）为战场时，关闭此牌。出处：中文 CHM 吉尔·德·雷卡图。';
const territoryText = '吉尔·德·雷《阵地建造》：X为16-（当前回合数×2）。残留：当你部署于魔术工房时，获得1点魔力和2点战果。出处：中文 CHM 吉尔·德·雷卡图。';
const sealText = '规则原文：通常每名玩家在游戏开始时拥有3枚令咒；每枚令咒在每局游戏中都可以使用一次，以在深山町或新都进行移动、或是获得4点法力值、或是获得2点合计威力以及获胜后获得2点战果点数。来源：中文电子规则书《前情提要与内容物介绍》令咒一节。';
const captureStates = {
    'master-choice': '选择御主并查看其资料',
    'servant-choice': '选择从者并确认组合',
    'unusable-inspection': '前哨阶段检视阵地建造',
    'deployment-choice': '前哨阶段选择部署点',
    'master-draw': '部署后发动战略部署',
    'investigation-target': '调查选择目标玩家',
    'investigation-hand': '调查选择目标手牌',
    'attack-draft': '选择本轮攻击牌',
    'field-choice': '打出海魔后选择放置或关闭',
    'field-placed': '海魔在地图上成为可检视对象',
    'field-inspection': '检视战场上的海魔原卡',
    'seal-recon-target': '令咒移动选择侦察',
    'seal-recon-result': '令咒移动至侦察后的场地牌',
    'field-retained': '换日后海魔仍留在原战场',
    'field-closed': '海魔离开战场后不再显示',
    'residual-active': '阵地建造在攻击区标记残留',
    'residual-workshop': '阵地建造跨回合保留并触发部署收益',
    'battle-resolution': '战斗阶段显示当前战场结算',
    'terminal': '圣杯战争正式终局',
};
type Assertion = { name: string; actual: unknown; expected: unknown };
const check = (name: string, actual: unknown, expected: unknown = true): Assertion => ({ name, actual, expected });

test.use({ viewport: { width: 1600, height: 900 }, actionTimeout: 15000, trace: 'retain-on-failure' });

test('由正式在线房选择吉尔，实付打出场地牌和残留攻击', async ({ page, context, baseURL }, testInfo) => {
    test.setTimeout(540000);
    await initContext(context);
    const release = await startSourceSession(context, baseURL!);
    const diagnostics = attachPageDiagnostics(page);
    const run = await createEvidenceScreenshotRun(testInfo, { requireChineseName: true });
    const browserContextId = randomUUID();
    const board = page.getByTestId('fate-domination-board');
    const primary = page.getByTestId('fate-domination-primary-action');
    const media: EvidenceScreenshotIndexEntry[] = [];
    const steps: object[] = [];
    const uiStates: object[] = [];
    const victory = page.getByRole('region', { name: '圣杯战争结果' });
    let matchId = '';
    const snapshot = async ({ core, sys }: State) => {
        const actor = core.players['0'];
        return { authoritative: { matchId, phase: core.phase, round: core.round, gameOver: Boolean(sys.gameover), activeSkills: actor.activeSkills, mana: actor.mana, seals: actor.commandSpells,
            battlefieldAttacks: core.battlefieldAttacks ?? [], locationId: actor.locationId, victoryPoints: actor.victoryPoints },
            visible: { url: page.url(), gameOver: await victory.isVisible(), fieldCards: await board.locator('[data-fate-field-attack]').count(),
                inspection: await page.getByTestId('fate-runtime-inspection').isVisible(), residual: await board.getByTestId('fate-played-cards').getByText('残留', { exact: true }).count() } };
    };
    let previous: Awaited<ReturnType<typeof snapshot>> | undefined;
    const mark = async (id: string, action: string, state: State, assertions: Assertion[]) => {
        assertions.forEach(({ name, actual, expected }) => expect(actual, name).toEqual(expected));
        const after = await snapshot(state);
        steps.push({ id, action, before: previous ?? after, after, assertions });
        previous = after;
    };
    async function capture(id: keyof typeof captureStates, action: string, state: State, assertions: Assertion[], uiChange: NonNullable<EvidenceScreenshotIndexEntry['uiChange']>, effectReference?: string, frame?: Buffer) {
        const name = captureStates[id];
        await mark(id, action, state, assertions);
        await page.mouse.move(12, 12);
        const file = `${String(media.length + 1).padStart(2, '0')}-${name}.png`;
        const destination = path.join(run.stagingDir, file);
        if (frame) await writeFile(destination, frame);
        else await page.screenshot({ path: destination, animations: 'disabled' });
        const sha256 = createHash('sha256').update(await readFile(destination)).digest('hex');
        uiStates.push({ id, stepId: id, change: uiChange, viewport: 'desktop', viewportSize: '1600x900', sha256 });
        media.push({ path: path.relative(process.cwd(), path.join(run.stableDir, file)).replace(/\\/g, '/'), chainId, chainStep: media.length + 1,
            stage: '独特界面态', role: 'main-flow', transition: action, viewport: 'desktop', viewportSize: '1600x900', description: `图片表达：${action}`,
            uiStateId: id, uiChange, uiChangeReason: name, behaviorStepId: id, requirements: [name], effectReference });
    }
    const contract = JSON.stringify({ version: 1, gameId: 'fate-domination', evidenceCategory: 'independent', reviewFile: 'visual-review.json', reviewerKind: 'primary-agent',
        requiredStates: Object.entries(captureStates).map(([uiStateId, reason]) => ({ chainId, uiStateId, reason, viewport: 'desktop' })) }, null, 2);
    await writeFile(path.join(run.stagingDir, 'capture-contract.json'), contract);

    try {
        await page.goto('/', { waitUntil: 'domcontentloaded' });
        await page.locator('[data-game-id="fate-domination"] .platform-game-open').first().click({ timeout: 45000 });
        await page.getByTestId('game-details-open-create-room').first().click();
        const room = page.getByTestId('create-room-modal').last();
        await room.getByRole('button', { name: '3人', exact: true }).click();
        await room.getByRole('button', { name: /^加入 AI/ }).click();
        await room.getByTestId('create-room-confirm-button').click();
        await page.waitForURL(/\/play\/fate-domination\/match\/[^/?]+\?playerID=0/, { timeout: 45000 });
        matchId = decodeURIComponent(new URL(page.url()).pathname.split('/').at(-1)!);
        const read = async () => await getMatchState(matchId, page) as State;
        await page.getByTestId('fate-setup-master-m_waver').click({ timeout: 45000 });
        await capture('master-choice', '从正式候选中选择韦伯并查看御主资料', await read(),
            [check('韦伯候选已选', await page.getByTestId('fate-setup-master-m_waver').getAttribute('aria-pressed'), 'true')], 'interaction-mode');
        await page.getByRole('button', { name: '从者', exact: true }).click();
        await page.getByTestId('fate-setup-servant-servant-gilles').click();
        await capture('servant-choice', '选择吉尔，确认御主与从者组合', await read(),
            [check('吉尔候选已选', await page.getByTestId('fate-setup-servant-servant-gilles').getAttribute('aria-pressed'), 'true'),
                check('组合可以确认', await primary.isEnabled())], 'interaction-mode');
        await primary.click();
        await expect.poll(async () => (await read()).core.players['0'].servantId).toBe('servant-gilles');
        const afterSetup = await read();
        await mark('setup', '创建在线房并确认韦伯与吉尔', afterSetup,
            [check('自选身份', [afterSetup.core.players['0'].masterId, afterSetup.core.players['0'].servantId], ['m_waver', 'servant-gilles'])]);
        let placedRound = 0;
        let residualRound = 0;
        let fieldSurvived = false;
        let fieldRemoved = false;
        let residualPaid = false;
        let inspectedUnusable = false;
        let inspectedField = false;
        let sealMovedToRecon = false;
        let deployed = false;
        let investigated = false;
        let drafted = false;
        let battleSeen = false;
        let fieldLocation: string | undefined;
        let fieldPlacementEventId = 0;
        let fieldRemovalEvidence: { reason: 'battle-loss' | 'unverified'; event?: LocationResolvedEvent } | undefined;
        const placement = board.locator('[data-fate-field-attack]');
        const territoryCard = board.getByTestId('fate-played-cards').locator('.fd-runtime-card-shell').filter({
            has: page.locator('[data-card-zone="active-skill"][data-tutorial-id^="fate-card-sc_gilles_2:"]'),
        });
        const residual = territoryCard.locator('.fd-card-above-note.is-residual').filter({ hasText: /^残留$/ });
        const hasWater = (state: State) => state.core.battlefieldAttacks?.some(card => card.playerId === '0' && card.skillId.startsWith(water)) ?? false;
        const observeBattle = async (state: State) => {
            const { core, sys } = state;
            // 自动结算时服务器可能已进入下一阶段，按画面中的地点核对本局结算事件。
            if (!battleSeen) {
                const resolved = [...sys.eventStream.entries].reverse()
                    .filter(entry => entry.event.type === 'LOCATION_RESOLVED')
                    .map(entry => entry.event as LocationResolvedEvent);
                for (const locationId of new Set(resolved.map(item => item.payload.locationId))) {
                    const label = core.battlefield[locationId].label;
                    const title = board.getByTestId(`fate-resolving-location-${locationId}`).getByTestId('fate-map-battle-banner')
                        .filter({ hasText: `${label} · 战斗结算` });
                    const visibleBefore = await title.isVisible();
                    if (!visibleBefore) continue;
                    const phaseActionVisible = await primary.isVisible();
                    const frame = await page.screenshot();
                    const visibleAfter = await title.isVisible();
                    if (!visibleAfter) continue;
                    await capture('battle-resolution', `地图显示${label}战斗结算，核对同一房间的地点结算事件`, state,
                        [check('结算地点与地图一致', resolved.some(item => item.payload.locationId === locationId)),
                            check('战斗结算期间隐藏下一阶段操作', phaseActionVisible, false),
                            check('截图前后同一战场结算标题可见', visibleBefore && visibleAfter)], 'interaction-mode', undefined, frame);
                    battleSeen = true;
                    break;
                }
            }
        };
        for (let turn = 0; turn < 175; turn++) {
            await expect.poll(async () => {
                const observed = await read();
                if (!battleSeen) await observeBattle(observed);
                const { core, sys } = observed;
                return Boolean(sys.gameover || (sys.interaction.current?.playerId ?? core.currentPlayerId) === '0');
            }, { timeout: 45000, intervals: [100, 200, 350] }).toBe(true);
            const state = await read();
            const { core, sys } = state;
            const actor = core.players['0'];
            if (!battleSeen) await observeBattle(state);
            if (sys.gameover) break;
            if (core.round > placedRound && placedRound && hasWater(state) && !fieldSurvived) {
                await expect(page.getByTestId('fate-fgo-noble').or(page.getByTestId('fate-fgo-battle'))).toHaveCount(0, { timeout: 60000 });
                const phaseNames = {"preparation":"准备","outpost":"前哨","action":"行动","battle":"战斗","complete":"结束"} as Record<string, string>;
                const roundHeader = board.locator('.fd-runtime-round:not(.is-round-transitioning)');
                await expect(roundHeader).toHaveText(`第 ${core.round} 回合 ${phaseNames[core.phase]}`, { timeout: 60000 });
                const retained = core.battlefieldAttacks!.find(card => card.playerId === '0' && card.skillId.startsWith(water))!;
                expect(retained.locationId).toBe(fieldLocation);
                await expect(placement).toHaveAccessibleName(`${core.battlefield[retained.locationId].label}的螺湮城教本(海魔)，玩家1所有`);
                await expect(placement).toHaveAttribute('data-fate-field-attack', retained.skillId);
                await expect(placement).toBeVisible();
                await expect(placement).not.toHaveAttribute('data-fate-field-slot', /.+/);
                await expect.poll(() => placement.evaluate(node => {
                    const rect = node.getBoundingClientRect();
                    const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
                    return rect.width > 0 && rect.height > 0 && node.contains(hit);
                })).toBe(true);
                await placement.click();
                await expect(page.getByTestId('fate-inspection-card-face')).toBeVisible();
                await page.keyboard.press('Escape');
                await expect(page.getByTestId('fate-runtime-inspection')).toBeHidden();
                await capture('field-retained', '换日后海魔保留在原战场，可独立点开检视', state, [
                    check('已经换日', core.round > placedRound),
                    check('海魔仍在原战场', retained.locationId, fieldLocation),
                    check('地图显示对应的海魔', await placement.getAttribute('data-fate-field-attack'), retained.skillId),
                    check('海魔不占棋子点位', await placement.getAttribute('data-fate-field-slot'), null),
                ], 'layout');
                fieldSurvived = true;
            }
            if (placedRound && !hasWater(state) && !fieldRemoved) {
                await expect(placement).toHaveCount(0);
                const loss = [...sys.eventStream.entries].reverse().find(entry => {
                    if (entry.id <= fieldPlacementEventId || entry.event.type !== 'LOCATION_RESOLVED') return false;
                    const event = entry.event as LocationResolvedEvent;
                    return event.payload.locationId === fieldLocation && event.payload.results.some(result => result.playerId === '0' && result.status === 'deferred');
                });
                fieldRemovalEvidence = loss ? { reason: 'battle-loss', event: loss.event as LocationResolvedEvent } : { reason: 'unverified' };
                // 演出期间的截图无法证明场地牌已经退场；等待后重新读取当前状态。
                await expect(page.getByTestId('fate-fgo-noble').or(page.getByTestId('fate-fgo-battle'))).toHaveCount(0, { timeout: 60000 });
                const visibleAfterRemoval = await read();
                await expect(placement).toHaveCount(0);
                expect(hasWater(visibleAfterRemoval)).toBe(false);
                await capture('field-closed', loss ? '游戏服记录战场失利，海魔关闭后不再显示' : '海魔关闭后，战场不再显示该牌；本次未确认退场原因', visibleAfterRemoval, [check('海魔已离开战场', hasWater(visibleAfterRemoval), false), check('地图没有海魔命中区域', await placement.count(), 0)], 'layout');
                fieldRemoved = true;
            }
            if (sys.interaction.current) {
                const choice = page.getByTestId('fate-field-attack-choice');
                if (sys.interaction.current.id.startsWith('fate:field-attack:')) {
                    const target = board.locator('[data-testid^="fate-domination-field-place-"]');
                    await expect(target).toBeVisible();
                    await expect(choice.getByRole('button', { name: '关闭此牌', exact: true })).toBeVisible();
                    if (!placedRound) await capture('field-choice', '打出螺湮城教本后可直接点击高亮战场放置，或选择关闭此牌', state, [check('战场直选目标已出现', await target.count(), 1), check('右下仅保留关闭此牌', await choice.getByRole('button').count(), 1)], 'interaction-mode', waterText);
                    await target.click();
                    await expect.poll(async () => hasWater(await read())).toBe(true);
                    await expect(placement).toBeVisible();
                    await expect.poll(() => placement.evaluate(node => {
                        const { x, y, width, height } = node.getBoundingClientRect();
                        return node.contains(document.elementFromPoint(x + width / 2, y + height / 2));
                    }), { message: '场地牌图面不能被战场事件或手牌挡住' }).toBe(true);
                    const placed = await read();
                    fieldLocation = placed.core.battlefieldAttacks!.find(card => card.playerId === '0' && card.skillId.startsWith(water))!.locationId;
                    fieldPlacementEventId = placed.sys.eventStream.entries.at(-1)?.id ?? 0;
                    if (!placedRound) await capture('field-placed', '海魔离开攻击区，进入战场并显示所属席位', placed, [check('地图已登记海魔', hasWater(placed)), check('未在攻击区重复', placed.core.players['0'].activeSkills.some(id => id.startsWith(water)), false)], 'layout');
                    placedRound = core.round;
                    if (!inspectedField) {
                        await placement.click();
                        const preview = page.getByTestId('fate-inspection-card-face');
                        await expect(preview.locator('img')).toBeVisible();
                        await expect.poll(() => preview.locator('img').evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
                        await capture('field-inspection', '点击战场上的海魔即可检视完整卡面', await read(), [check('海魔原图已显示', await preview.locator('img').isVisible())], 'panel');
                        await page.keyboard.press('Escape');
                        inspectedField = true;
                    }
                } else {
                    const dialog = page.getByRole('dialog', { name: '战后恢复令咒' });
                    await dialog.getByRole('button', { name: '不恢复', exact: true }).click();
                    await dialog.getByRole('button', { name: '确认选择', exact: true }).click();
                }
                continue;
            }
            if (core.phase === 'outpost' && !actor.locationId) {
                const field = core.battlefieldAttacks?.find(card => card.playerId === '0');
                const destination = residualRound && !residualPaid ? 'workshop' : field?.locationId ?? 'miyama';
                const targets = board.locator(`button[data-fate-destination="${destination}"]:enabled`);
                const target = await targets.count() ? (fieldSurvived && field && destination === field.locationId ? targets.last() : targets.first()) : board.locator('button[data-fate-destination]:enabled').first();
                const location = await target.getAttribute('data-fate-destination');
                if (!inspectedUnusable) {
                    const unavailable = board.locator('[data-card-zone="skill"][data-focus-card*="sc_gilles_2:"]');
                    await expect(unavailable).toHaveAttribute('aria-disabled', 'true');
                    await expect(unavailable.locator('.fd-runtime-card-art')).toHaveCSS('filter', 'none');
                    await unavailable.hover();
                    await page.getByRole('button', { name: '放大阵地建造', exact: true }).click();
                    const preview = page.getByTestId('fate-inspection-card-face');
                    await expect(preview.locator('img')).toBeVisible();
                    await expect.poll(() => preview.locator('img').evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
                    await expect(preview.locator('img')).toHaveCSS('filter', 'none');
                    await capture('unusable-inspection', '前哨阶段可以检视阵地建造', state, [check('卡面仍为彩色', await preview.locator('img').evaluate(node => getComputedStyle(node).filter), 'none')], 'panel', territoryText);
                    await page.keyboard.press('Escape');
                    inspectedUnusable = true;
                }
                if (!deployed) await capture('deployment-choice', '选择棋盘上可用的部署点', state,
                    [check('尚未部署', actor.locationId ?? null, null)], 'target-highlight');
                await target.click();
                await expect.poll(async () => (await read()).core.players['0'].locationId).toBe(location);
                if (!deployed) {
                    const afterDeploy = await read();
                    const draw = page.getByRole('button', { name: '发动战略部署', exact: true });
                    await expect(draw).toBeEnabled();
                    await draw.click();
                    await expect.poll(async () => (await read()).core.players['0'].hand.length).toBe(afterDeploy.core.players['0'].hand.length + 2);
                    const afterDraw = await read();
                    await capture('master-draw', '部署后发动战略部署，支付魔力并抽取两张牌', afterDraw,
                        [check('手牌增加两张', afterDraw.core.players['0'].hand.length, afterDeploy.core.players['0'].hand.length + 2),
                            check('支付一魔力', afterDraw.core.players['0'].mana, afterDeploy.core.players['0'].mana - 1)], 'layout');
                    await page.getByRole('button', { name: '发动调查', exact: true }).click();
                    const inquiryTarget = board.locator('[data-tutorial-id="fate-player-1"] .fd-runtime-avatar');
                    await expect(inquiryTarget).toHaveClass(/is-investigation-target/);
                    await capture('investigation-target', '发动调查，选择要查看手牌的玩家', await read(),
                        [check('目标玩家被标出', await inquiryTarget.isVisible())], 'target-highlight',
                        '韦伯《调查》：前哨阶段：查看一位玩家的手牌。你可选择其中一张牌放于其拥有者的牌库顶部，若如此，下回合你不可进行【调查】。来源：中文电子规则书御主卡图。');
                    await inquiryTarget.click();
                    const inquiry = page.getByTestId('fate-investigation-choice');
                    await expect(inquiry).toBeVisible();
                    const inquiryState = await read();
                    const offered = (inquiryState.sys.interaction.current!.data as {fateContext:{offered:Array<{id:string}>}}).fateContext.offered;
                    expect(offered.length).toBeGreaterThan(0);
                    await capture('investigation-hand', '查看被调查玩家的手牌并选择一张', inquiryState,
                        [check('存在可选择手牌', offered.length > 0)], 'interaction-mode');
                    await inquiry.locator('.fd-investigation-card > button:first-child').first().click();
                    await expect.poll(async () => (await read()).core.players['1'].deck[0]?.id).toBe(offered[0].id);
                    investigated = true;
                    deployed = true;
                }
                if (location === 'workshop' && residualRound && !residualPaid) {
                    const paid = await read();
                    expect(paid.core.players['0'].victoryPoints - actor.victoryPoints).toBe(2);
                    await expect(residual).toBeVisible();
                    await capture('residual-workshop', '次回合部署魔术工房，阵地建造仍在攻击区并立即增加战果', paid, [check('部署立即增加两点战果', paid.core.players['0'].victoryPoints - actor.victoryPoints, 2), check('攻击区仍有残留', await residual.isVisible())], 'layout');
                    residualPaid = true;
                }
                await primary.click();
                continue;
            }
            if (core.phase === 'action' && !actor.normalAttackPlayed) {
                const available = buildFateAiLegalActions({ playerId: '0', state }).flatMap(action => action.commands)
                    .filter(command => command.type === 'CONFIRM_ATTACK').map(command => command.payload as Pair);
                const sea = available.find(pair => pair.cardIds.some(id => id.startsWith(water)));
                const structure = available.find(pair => pair.cardIds.some(id => id.startsWith(territory)));
                const wanted = !fieldSurvived && !hasWater(state) && sea ? sea : !residualRound && structure ? structure : undefined;
                // 为海魔放置后移动到侦察留一枚令咒。
                if (!wanted && !hasWater(state) && actor.commandSpells > 1 && actor.mana < 8 && (actor.locationId === 'shinto' || actor.locationId === 'miyama')) {
                    await page.getByRole('button', { name: '使用令咒', exact: true }).click();
                    await page.getByRole('button', { name: /恢复魔力/ }).click();
                    await page.getByRole('button', { name: /确认使用/ }).click();
                    await expect.poll(async () => (await read()).core.players['0'].commandSpells).toBe(actor.commandSpells - 1);
                    continue;
                }
                const handPairs = available.filter(pair => pair.cardIds.every(id => actor.hand.some(card => card.id === id)));
                const pair = wanted ?? (fieldSurvived && hasWater(state) ? handPairs.find(pair => pair.faceDownIds.length === 1) : undefined) ?? handPairs[0] ?? available[0];
                if (pair) {
                    for (const id of pair.cardIds) {
                        const mode = page.getByRole('button', { name: '暗置选牌', exact: true });
                        if ((await mode.getAttribute('aria-pressed') === 'true') !== pair.faceDownIds.includes(id)) await mode.click();
                        const card = board.locator(`[data-card-zone="skill"][data-focus-card$="-${id}"], [data-card-zone="hand"][data-card-id="${id}"]`);
                        await card.click({ position: { x: 12, y: 70 } });
                    }
                    await expect(primary).toHaveText('确认攻击');
                    const cost = pair.cardIds.reduce((sum, id) => sum + (fateAttackManaCost(actor, id, pair.faceDownIds.includes(id), core.round) ?? 0), 0);
                    if (!drafted) {
                        await capture('attack-draft', '选择攻击牌，等待确认', state,
                            [check('选择时服务端手牌不变', (await read()).core.players['0'].hand.length, actor.hand.length)], 'interaction-mode');
                        drafted = true;
                    }
                    await primary.click();
                    await expect.poll(async () => (await read()).core.players['0'].normalAttackPlayed).toBe(true);
                    expect((await read()).core.players['0'].mana).toBe(actor.mana - cost);
                    if (!residualRound && pair.cardIds.some(id => id.startsWith(territory))) {
                        await expect(residual).toBeVisible();
                        residualRound = core.round;
                        const confirmed = await read();
                        expect(confirmed.core.players['0'].activeSkills).toContain(pair.cardIds.find(id => id.startsWith(territory)));
                        await capture('residual-active', '阵地建造打出后停在攻击区，并标记为残留', confirmed, [check('权威实付符合动态费用', confirmed.core.players['0'].mana, actor.mana - cost), check('残留标记可见', await residual.isVisible())], 'layout');
                    }
                    continue;
                }
            }
            if (core.phase === 'action' && core.round === placedRound && !fieldSurvived && hasWater(state)
                && validate(state, { type: 'USE_COMMAND_SPELL', playerId: '0', payload: { effect: 'move', targetLocationId: 'recon' } }).valid) {
                await page.getByRole('button', { name: '使用令咒', exact: true }).click();
                await page.getByRole('button', { name: /^令咒移动/ }).click();
                const reconTarget = page.getByTestId('fate-domination-location-recon').getByText('侦察', { exact: true });
                await expect(reconTarget).toBeVisible();
                await capture('seal-recon-target', '选择令咒移动后，点击可见的侦察目标', state, [check('目标可见', await reconTarget.isVisible())], 'target-highlight', sealText);
                await reconTarget.click();
                await expect.poll(async () => (await read()).core.players['0'].locationId).toBe('recon');
                const moved = await read();
                await capture('seal-recon-result', '支付一枚令咒移动到侦察，海魔仍留在原战场', moved,
                    [check('到达侦察', moved.core.players['0'].locationId, 'recon'), check('支付一枚令咒', moved.core.players['0'].commandSpells, actor.commandSpells - 1), check('海魔留场', hasWater(moved))], 'layout');
                sealMovedToRecon = true;
                continue;
            }
            await primary.click();
        }
        expect(inspectedField).toBe(true);
        expect(sealMovedToRecon, '需要自然经过令咒移动到侦察').toBe(true);
        expect(fieldSurvived, '需要自然见到海魔跨回合保留').toBe(true);
        expect(fieldRemoved, '需要自然见到海魔退场').toBe(true);
        expect(residualPaid, '需要自然见到阵地建造跨回合触发').toBe(true);
        expect(investigated, '需要自然完成御主调查').toBe(true);
        expect(drafted, '需要自然选择攻击牌').toBe(true);
        expect(battleSeen, '需要自然经过战斗地点结算').toBe(true);
        expect(Boolean((await read()).sys.gameover), '本局已由服务器判定终局').toBe(true);
        await expect(victory).toBeVisible({ timeout: 60000 });
        // 结果已挂载时演出可能仍在播放；终局图必须等待演出自然结束。
        await expect(page.getByTestId('fate-fgo-noble').or(page.getByTestId('fate-fgo-battle'))).toHaveCount(0, { timeout: 60000 });
        const last = await read();
        await capture('terminal', '在同一线上房间推进至正式终局', last, [check('terminal-gameover', Boolean(last.sys.gameover) && await victory.isVisible())], 'panel');
        await assertNoFatalFrontendErrors([{ label: 'Fate 在线场地效果', diagnostics }]);
        const identity = await captureEvidenceSourceIdentity(page, 'fate-domination');
        await writeFile(path.join(run.stagingDir, 'behavior-trace.json'), JSON.stringify({ gameId: 'fate-domination', evidenceCategory: 'independent', chainId, sourceRun: run.runId, ...identity,
            browserContextId, matchId, status: 'PASS', visualStatus: 'pending', fixtureBoundary: { kind: 'natural-flow', injections: [] },
            outcome: '实际完成海魔的放置、跨回合保留和退场，触发阵地建造跨回合的工房收益，并推进同一房间到终局。',
            captureContract: { sha256: createHash('sha256').update(contract).digest('hex') }, fieldRemovalEvidence, steps, uiStates, terminalStepId: 'terminal' }, null, 2));
        await promoteEvidenceScreenshotRun(run, { version: 2, gameId: 'fate-domination', evidenceCategory: 'independent', capturePolicy: 'distinct-ui-state',
            media: media.map(shot => ({ ...shot, sourceRevision: identity.sourceRevision })) });
        console.log('[Fate field effects]', run.stableDir);
    } finally {
        await testInfo.attach('场地与残留步骤', { body: JSON.stringify(steps, null, 2), contentType: 'application/json' });
        await release();
    }
});
