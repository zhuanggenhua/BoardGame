import { beginMasterEvidence, finishMasterEvidence } from './mastersEvidence';
import { startSourceSession, releaseSourceSession } from '../framework/sourceIdentity';
import { expect, test } from '@playwright/test';
import path from 'node:path';
import { FATE_MASTER_BY_ID, FATE_SERVANT_BY_ID, FATE_SITUATIONS } from '../../src/games/fate-domination/data';
import { createFateAttackDeck } from '../../src/games/fate-domination/domain/setup';
import { createEvidenceScreenshotRun } from '../framework/evidenceScreenshots';
import { initContext } from '../helpers/common';
import { openFateRepresentativeBoard } from './onlineRepresentativeBoard';

test.use({ viewport: { width: 1280, height: 720 } });
test.beforeEach(async ({ context, baseURL }) => { await startSourceSession(context, baseURL!); });
test.afterEach(async ({ context }) => { await releaseSourceSession(context); });

test('凛代表态：宝石重抽选择与真实结算', async ({ page, context }, testInfo) => {
    test.setTimeout(120_000);
    await initContext(context, { skipImageGate: false });
    const run = await createEvidenceScreenshotRun(testInfo, { requireChineseName: true });
    const match = await openFateRepresentativeBoard(page, context, ({ core }) => {
        core.phase = 'action'; core.round = 1; core.currentPlayerId = '0'; core.turnOrder = ['0', '1', '2']; core.currentTurnIndex = 0;
        core.situation = FATE_SITUATIONS.find(item => item.id === 'sit1')!;
        const player = core.players['0'];
        const master = FATE_MASTER_BY_ID.m_rin, servant = FATE_SERVANT_BY_ID['servant-saber'];
        const deck = createFateAttackDeck('0', servant.id);
        Object.assign(player, { masterId: master.id, servantId: servant.id, locationId: 'miyama', deploymentSlot: 0,
            mana: 4, rinGems: 10, hand: deck.splice(0, 3), deck, skills: [...master.skills!, ...servant.skillCards!].map((skill, index) => ({ ...skill, id: `${skill.id}:${index}` })) });
        Object.assign(core.players['1'], { masterId: 'm_sakura', blackMudActive: true });
        core.battlefield.miyama.playerIds = ['0'];
        core.battlefield.shinto.playerIds = []; core.battlefield.workshop.playerIds = []; core.battlefield.recon.playerIds = [];
    });
    const evidence = await beginMasterEvidence(page, match.read, run, testInfo);
    await page.getByText('宝石剩余 10').click();
    await expect(page.getByTestId('fate-pixi-map-canvas-host')).toHaveAttribute('data-map-resource-status', 'ready', { timeout: 45_000 });
    await page.screenshot({ path: path.join(run.stagingDir, '凛-代表态宝石与首回合提示.png') });
    await page.getByRole('button', { name: '宝石：弃牌重抽' }).click();
    const hand = page.getByTestId('fate-domination-hand');
    await hand.locator('button[aria-pressed]').first().click();
    await page.getByTestId('fate-hand-choice-actions').getByRole('button', { name: '取消' }).click();
    await expect.poll(async () => (await match.read()).core.players['0'].rinGems).toBe(10);
    await page.getByText('宝石剩余 10').click();
    await page.getByRole('button', { name: '宝石：弃牌重抽' }).click();
    await hand.locator('button[aria-pressed]').first().click();
    await expect(page.locator('[data-tutorial-id="fate-player-1"]').getByText('黑泥已激活')).toBeVisible();
    await expect(page.getByTestId('fate-pixi-map-canvas-host')).toHaveAttribute('data-map-resource-status', 'ready', { timeout: 45_000 });
    await page.screenshot({ path: path.join(run.stagingDir, '凛-代表态重抽选择.png') });
    await page.setViewportSize({ width: 812, height: 375 });
    await expect(page.getByTestId('fate-hand-choice-actions').getByRole('button', { name: '确认' })).toBeInViewport();
    await expect(page.getByTestId('fate-hand-choice-actions').getByRole('button', { name: '取消' })).toBeInViewport();
    await page.screenshot({ path: path.join(run.stagingDir, '凛-横屏重抽选择.png') });
    await page.getByTestId('fate-hand-choice-actions').getByRole('button', { name: '确认' }).click();
    await expect.poll(async () => (await match.read()).core.players['0'].rinGems).toBe(9);
    await finishMasterEvidence(evidence, {name:'重抽后宝石数量',actual:(await match.read()).core.players['0'].rinGems,expected:9});
    console.log('[截图目录]', run.stagingDir);
});

test('时臣代表态：共享道具与魔导书选择', async ({ page, context }, testInfo) => {
    test.setTimeout(120_000);
    await initContext(context, { skipImageGate: false });
    const run = await createEvidenceScreenshotRun(testInfo, { requireChineseName: true });
    const match = await openFateRepresentativeBoard(page, context, ({ core }) => {
        core.phase = 'action'; core.round = 3; core.currentPlayerId = '0'; core.turnOrder = ['1', '0', '2']; core.currentTurnIndex = 1;
        core.situation = FATE_SITUATIONS.find(item => item.id === 'sit1')!;
        const player = core.players['0'];
        const master = FATE_MASTER_BY_ID.m_tokiomi, servant = FATE_SERVANT_BY_ID['servant-saber'];
        const deck = createFateAttackDeck('0', servant.id);
        Object.assign(player, { masterId: master.id, servantId: servant.id, locationId: 'miyama', deploymentSlot: 0,
            mana: 4, hand: deck.splice(0, 3), deck, skills: [...master.skills!, ...servant.skillCards!].map((skill, index) => ({ ...skill, id: `${skill.id}:${index}` })) });
        core.battlefield.miyama.playerIds = ['0'];
        core.battlefield.shinto.playerIds = []; core.battlefield.workshop.playerIds = []; core.battlefield.recon.playerIds = [];
    });
    const evidence = await beginMasterEvidence(page, match.read, run, testInfo);
    await page.getByTestId('fate-tokiomi-items').locator('summary').click();
    await expect(page.getByTestId('fate-pixi-map-canvas-host')).toHaveAttribute('data-map-resource-status', 'ready', { timeout: 45_000 });
    await page.screenshot({ path: path.join(run.stagingDir, '时臣-代表态四件共享道具.png') });
    await page.getByRole('button', { name: '魔导书', exact: true }).click();
    await expect(page.getByTestId('fate-pixi-map-canvas-host')).toHaveAttribute('data-map-resource-status', 'ready', { timeout: 45_000 });
    await page.screenshot({ path: path.join(run.stagingDir, '时臣-代表态魔导书选牌.png') });
    const cards = page.getByTestId('fate-domination-hand').locator('button[aria-pressed]');
    await cards.nth(0).click(); await cards.nth(1).click();
    await page.getByTestId('fate-hand-choice-actions').getByRole('button', { name: '确认' }).click();
    const dialog = page.getByTestId('fate-grimoire-choice');
    await expect(dialog).toBeVisible();
    await dialog.locator('button[aria-pressed]').first().click();
    await dialog.getByRole('button', { name: '确认' }).click();
    await expect(dialog).toBeHidden();
    await page.getByTestId('fate-domination-hand').locator('button[aria-pressed]').first().click();
    await page.getByTestId('fate-hand-choice-actions').getByRole('button', { name: '确认' }).click();
    await expect.poll(async () => (await match.read()).core.players['0'].hand.length).toBe(1);
    await expect.poll(async () => (await match.read()).core.tokiomiItems?.['0']?.grimoire).toBe('0');
    await finishMasterEvidence(evidence, {name:'魔导书使用者',actual:(await match.read()).core.tokiomiItems?.['0']?.grimoire,expected:'0'});
    console.log('[截图目录]', run.stagingDir);
});

test('时臣代表态：水银剑从手牌直接选定攻击', async ({ page, context }, testInfo) => {
    test.setTimeout(120_000);
    await initContext(context, { skipImageGate: false });
    const run = await createEvidenceScreenshotRun(testInfo, { requireChineseName: true });
    const match = await openFateRepresentativeBoard(page, context, ({ core }) => {
        core.phase = 'action'; core.round = 3; core.currentPlayerId = '0'; core.turnOrder = ['1', '0', '2']; core.currentTurnIndex = 1;
        core.situation = FATE_SITUATIONS.find(item => item.id === 'sit1')!;
        const player = core.players['0'];
        const master = FATE_MASTER_BY_ID.m_tokiomi, servant = FATE_SERVANT_BY_ID['servant-saber'];
        const deck = createFateAttackDeck('0', servant.id);
        Object.assign(player, { masterId: master.id, servantId: servant.id, locationId: 'miyama', deploymentSlot: 0,
            mana: 4, hand: deck.splice(0, 3), deck, skills: [...master.skills!, ...servant.skillCards!].map((skill, index) => ({ ...skill, id: `${skill.id}:${index}` })) });
        core.battlefield.miyama.playerIds = ['0'];
        core.battlefield.shinto.playerIds = []; core.battlefield.workshop.playerIds = []; core.battlefield.recon.playerIds = [];
    });
    const cardId = (await match.read()).core.players['0'].hand[0].id;
    await page.getByTestId('fate-tokiomi-items').locator('summary').click();
    await page.getByRole('button', { name: '水银剑', exact: true }).click();
    await expect(page.getByTestId('fate-pixi-map-canvas-host')).toHaveAttribute('data-map-resource-status', 'ready', { timeout: 45_000 });
    await page.screenshot({ path: path.join(run.stagingDir, '水银剑手牌选择.png') });
    await page.getByTestId('fate-domination-hand').locator('[data-card-id]').first().click();
    await expect.poll(async () => (await match.read()).core.players['0'].attackPowerBonuses?.[cardId]).toBe(2);
    await expect.poll(async () => (await match.read()).core.tokiomiItems?.['0']?.['mercury-sword']).toBe('0');
    console.log('[截图目录]', run.stagingDir);
});

test('时臣代表态：魔力计在战场直接选择地利', async ({ page, context }, testInfo) => {
    test.setTimeout(120_000);
    await initContext(context, { skipImageGate: false });
    const run = await createEvidenceScreenshotRun(testInfo, { requireChineseName: true });
    const match = await openFateRepresentativeBoard(page, context, ({ core }) => {
        core.phase = 'action'; core.round = 3; core.currentPlayerId = '0'; core.turnOrder = ['1', '0', '2']; core.currentTurnIndex = 1;
        core.situation = FATE_SITUATIONS.find(item => item.id === 'sit1')!;
        const player = core.players['0'];
        const master = FATE_MASTER_BY_ID.m_tokiomi, servant = FATE_SERVANT_BY_ID['servant-saber'];
        const deck = createFateAttackDeck('0', servant.id);
        Object.assign(player, { masterId: master.id, servantId: servant.id, locationId: 'miyama', deploymentSlot: 0,
            mana: 4, hand: deck.splice(0, 3), deck, skills: [...master.skills!, ...servant.skillCards!].map((skill, index) => ({ ...skill, id: `${skill.id}:${index}` })) });
        core.battlefield.miyama.playerIds = ['0'];
        core.battlefield.shinto.playerIds = []; core.battlefield.workshop.playerIds = []; core.battlefield.recon.playerIds = [];
    });
    await page.getByTestId('fate-tokiomi-items').locator('summary').click();
    await page.getByRole('button', { name: '魔力计', exact: true }).click();
    await expect(page.getByTestId('fate-pixi-map-canvas-host')).toHaveAttribute('data-map-resource-status', 'ready', { timeout: 45_000 });
    await page.screenshot({ path: path.join(run.stagingDir, '魔力计选择地利.png') });
    await page.getByTestId('fate-terrain-choice-miyama-1').click();
    await expect.poll(async () => (await match.read()).core.players['0'].deploymentSlot).toBe(1);
    await expect.poll(async () => (await match.read()).core.tokiomiItems?.['0']?.['mana-meter']).toBe('0');
    console.log('[截图目录]', run.stagingDir);
});
