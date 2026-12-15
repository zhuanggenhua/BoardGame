import { assertMasterUiDedup } from '../../src/games/fate-domination/__tests__/helpers/masterUiAssertions';
import { beginMasterEvidence as beginBaseMasterEvidence, finishMasterEvidence as finishBaseMasterEvidence } from './mastersEvidence';
import { readFile,writeFile } from 'node:fs/promises';
import { startSourceSession, releaseSourceSession } from '../framework/sourceIdentity';
import { expect, test, type Locator } from '@playwright/test';
import path from 'node:path';
import { FATE_MASTER_BY_ID, FATE_SERVANT_BY_ID, FATE_SITUATIONS } from '../../src/games/fate-domination/data';
import { createFateAttackDeck } from '../../src/games/fate-domination/domain/setup';
import { createEvidenceScreenshotRun } from '../framework/evidenceScreenshots';
import { initContext } from '../helpers/common';
import { openFateRepresentativeBoard } from './onlineRepresentativeBoard';
import type { FateState } from './onlineRepresentativeBoard';

async function beginMasterEvidence(...args:Parameters<typeof beginBaseMasterEvidence>) {
 await expect(args[0].getByTestId('fate-pixi-map-canvas-host')).toHaveAttribute('data-map-resource-status','ready',{timeout:45000});
 const evidence=await beginBaseMasterEvidence(...args), viewport=args[0].viewportSize()!;
 const contractPath=process.env.FATE_MASTER_CAPTURE_CONTRACT;
 return {...evidence,contract:contractPath?await readFile(contractPath):evidence.contract,
  info:contractPath?{...evidence.info,title:`${evidence.info.title}（${viewport.width}×${viewport.height}）`}:evidence.info,captureViewport:viewport};
}
async function finishMasterEvidence(evidence:Awaited<ReturnType<typeof beginMasterEvidence>>,assertion:Parameters<typeof finishBaseMasterEvidence>[1]) {
 await finishBaseMasterEvidence(evidence,assertion);
 if(!process.env.FATE_MASTER_CAPTURE_CONTRACT)return;
 const file=path.join(evidence.run.stagingDir,'behavior-trace.json');const trace=JSON.parse(await readFile(file,'utf8'));
 trace.uiStates=trace.uiStates.map((state:{id:string;viewport:string})=>({...state,viewport:state.id.includes('-932-')||evidence.captureViewport.width<1024?'mobile':'desktop'}));
 await writeFile(file,JSON.stringify(trace,null,2));
}

async function waitForGrimoireArtwork(dialog:Locator) {
 await expect.poll(()=>dialog.locator('button[aria-pressed]').evaluateAll(cards=>cards.length>0&&cards.every(card=>{
  const images=Array.from(card.querySelectorAll('img'));
  return images.length>0&&images.every(image=>image.complete&&image.naturalWidth>0);
 })),{timeout:30000}).toBe(true);
}

test.use({ viewport: { width: 1280, height: 720 } });
test.beforeEach(async ({ context, baseURL }) => { await startSourceSession(context, baseURL!); });
test.afterEach(async ({ context }) => { await releaseSourceSession(context); });

for (const viewport of [{width:1280,height:720},{width:812,height:375},{width:932,height:430},{width:936,height:432}]) test.describe(`${viewport.width}×${viewport.height}`,()=>{
 test.use({viewport});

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
    await expect(page.getByTestId('fate-pixi-map-canvas-host')).toHaveAttribute('data-map-resource-status','ready',{timeout:45000});
    await page.screenshot({path:path.join(run.stagingDir,'凛-宝石徽章.png')});
    await page.getByLabel('宝石剩余 10').click();
    await expect(page.getByTestId('fate-pixi-map-canvas-host')).toHaveAttribute('data-map-resource-status', 'ready', { timeout: 45_000 });
    await assertMasterUiDedup(page); await page.screenshot({ path: path.join(run.stagingDir, '凛-代表态宝石与首回合提示.png') });
    await page.getByRole('button', { name: '放大宝石', exact: true }).click();
    await expect(page.getByTestId('fate-runtime-inspection')).toBeVisible();
    await page.getByTestId('fate-inspection-close').click();
    await expect.poll(async () => (await match.read()).core.players['0'].rinGems).toBe(10);
    await page.getByRole('button', { name: '弃牌重抽' }).click();
    const hand = page.getByTestId('fate-domination-hand');
    await hand.locator('button[aria-pressed]').first().click();
    await page.getByTestId('fate-hand-choice-actions').getByRole('button', { name: '取消' }).click();
    await expect.poll(async () => (await match.read()).core.players['0'].rinGems).toBe(10);
    await page.getByLabel('宝石剩余 10').click();
    await page.getByRole('button', { name: '弃牌重抽' }).click();
    await hand.locator('button[aria-pressed]').first().click();
    await expect(page.locator('[data-tutorial-id="fate-player-1"]').getByLabel('黑泥已激活')).toBeVisible();
    await expect(page.getByTestId('fate-pixi-map-canvas-host')).toHaveAttribute('data-map-resource-status', 'ready', { timeout: 45_000 });
    await assertMasterUiDedup(page); await page.screenshot({ path: path.join(run.stagingDir, '凛-代表态重抽选择.png') });
    await page.getByTestId('fate-hand-choice-actions').getByRole('button', { name: '确认' }).click();
    await expect.poll(async () => (await match.read()).core.players['0'].rinGems).toBe(9);
    await finishMasterEvidence(evidence, {name:'重抽后宝石数量',actual:(await match.read()).core.players['0'].rinGems,expected:9});
    console.log('[截图目录]', run.stagingDir);
});

if(viewport.width===812)test('凛横屏代表态：重抽手牌与操作完整可见', async ({ page, context }, testInfo) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 812, height: 375 });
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
        core.battlefield.miyama.playerIds = ['0'];
        core.battlefield.shinto.playerIds = []; core.battlefield.workshop.playerIds = []; core.battlefield.recon.playerIds = [];
    });
    const evidence=await beginMasterEvidence(page,match.read,run,testInfo);
    await page.getByLabel('宝石剩余 10').click();
    await expect(page.getByRole('button', { name: '放大宝石', exact: true })).toBeInViewport();
    const gemPanel = (await page.locator('.fd-rin-gem-content').boundingBox())!;
    const visibleHand = (await page.getByTestId('fate-domination-hand').locator('[data-card-zone="hand"]').first().boundingBox())!;
    expect(gemPanel.y + gemPanel.height).toBeLessThanOrEqual(visibleHand.y);
    await expect(page.getByTestId('fate-pixi-map-canvas-host')).toHaveAttribute('data-map-resource-status', 'ready', { timeout: 45_000 });
    await assertMasterUiDedup(page); await page.screenshot({ path: path.join(run.stagingDir, '凛-横屏宝石.png') });
    await page.getByRole('button', { name: '弃牌重抽' }).click();
    await page.getByTestId('fate-domination-hand').locator('button[aria-pressed]').first().click();
    await expect(page.getByTestId('fate-pixi-map-canvas-host')).toHaveAttribute('data-map-resource-status', 'ready', { timeout: 45_000 });
    await assertMasterUiDedup(page); await page.screenshot({ path: path.join(run.stagingDir, '凛-横屏重抽选择.png') });
    const card = page.getByTestId('fate-domination-hand').locator('button[aria-pressed]').first();
    const bounds = await card.boundingBox();
    expect(bounds).not.toBeNull();
    expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(375);
    await expect(page.getByTestId('fate-hand-choice-actions').getByRole('button', { name: '确认' })).toBeInViewport();
    await page.getByTestId('fate-hand-choice-actions').getByRole('button', { name: '确认' }).click();
    await expect.poll(async () => (await match.read()).core.players['0'].rinGems).toBe(9);
    await finishMasterEvidence(evidence,{name:'实际交互结算',actual:(await match.read()).core.players['0'].rinGems,expected:9});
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
    await page.getByTestId('fate-tokiomi-items').locator('.fd-resource-trigger').click();
    await expect(page.getByTestId('fate-pixi-map-canvas-host')).toHaveAttribute('data-map-resource-status', 'ready', { timeout: 45_000 });
    await assertMasterUiDedup(page); await page.screenshot({ path: path.join(run.stagingDir, '时臣-代表态四件共享道具.png') });
    await page.getByRole('button', { name: '魔导书', exact: true }).click();
    await page.getByRole('button', { name: '使用', exact: true }).click();
    await expect(page.getByTestId('fate-pixi-map-canvas-host')).toHaveAttribute('data-map-resource-status', 'ready', { timeout: 45_000 });
    await assertMasterUiDedup(page); await page.screenshot({ path: path.join(run.stagingDir, '时臣-代表态魔导书选牌.png') });
    const cards = page.getByTestId('fate-domination-hand').locator('button[aria-pressed]');
    await cards.nth(0).click(); await cards.nth(1).click();
    await page.getByTestId('fate-hand-choice-actions').getByRole('button', { name: '确认' }).click();
    const dialog = page.getByTestId('fate-grimoire-choice');
    await expect(dialog).toBeVisible();
    await waitForGrimoireArtwork(dialog);
    await assertMasterUiDedup(page); await page.screenshot({path:path.join(run.stagingDir,'魔导书-牌库检索候选.png')});
    const grid=dialog.locator('.fd-grimoire-cards');
    if(await grid.evaluate(node=>node.scrollHeight>node.clientHeight+1)) {
        await grid.hover();await page.mouse.wheel(0,600);
        await expect.poll(()=>grid.evaluate(node=>node.scrollTop)).toBeGreaterThan(0);
        await assertMasterUiDedup(page); await page.screenshot({path:path.join(run.stagingDir,'魔导书-牌库检索滚动末端.png')});
        await grid.hover();await page.mouse.wheel(0,-600);await expect.poll(()=>grid.evaluate(node=>node.scrollTop)).toBe(0);
    }

    await dialog.locator('button[aria-pressed]').first().click();
    await assertMasterUiDedup(page); await page.screenshot({path:path.join(run.stagingDir,'魔导书-牌库检索已选.png')});
    await dialog.getByRole('button', { name: '确认' }).click();
    await expect(dialog).toBeHidden();
    await page.getByTestId('fate-domination-hand').locator('button[aria-pressed]').first().click();
    await assertMasterUiDedup(page); await page.screenshot({path:path.join(run.stagingDir,'魔导书-拥有者弃牌.png')});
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
    const evidence=await beginMasterEvidence(page,match.read,run,testInfo);
    const cardId = (await match.read()).core.players['0'].hand[0].id;
    await page.getByTestId('fate-tokiomi-items').locator('.fd-resource-trigger').click();
    await page.getByRole('button', { name: '水银剑', exact: true }).click();
    await page.getByRole('button', { name: '使用', exact: true }).click();
    await expect(page.getByTestId('fate-pixi-map-canvas-host')).toHaveAttribute('data-map-resource-status', 'ready', { timeout: 45_000 });
    await assertMasterUiDedup(page); await page.screenshot({ path: path.join(run.stagingDir, '水银剑手牌选择.png') });
    await page.getByTestId('fate-domination-hand').locator('[data-card-id]').first().click();
    await expect.poll(async () => (await match.read()).core.players['0'].attackPowerBonuses?.[cardId]).toBe(2);
    await expect.poll(async () => (await match.read()).core.tokiomiItems?.['0']?.['mercury-sword']).toBe('0');
    await page.getByTestId('fate-tokiomi-items').locator('.fd-resource-trigger').click();
    await assertMasterUiDedup(page); await page.screenshot({path:path.join(run.stagingDir,'时臣-道具使用状态印章.png')});
    await finishMasterEvidence(evidence,{name:'实际交互结算',actual:(await match.read()).core.players['0'].attackPowerBonuses?.[cardId],expected:2});
    console.log('[截图目录]', run.stagingDir);
});

test('时臣代表态：宝石共享效果与使用标记', async ({ page, context }, testInfo) => {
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
    const evidence=await beginMasterEvidence(page,match.read,run,testInfo);
    await page.getByTestId('fate-tokiomi-items').locator('.fd-resource-trigger').click();
    await page.getByTestId('fate-tokiomi-items').getByRole('button',{name:'宝石',exact:true}).click();
    await page.getByTestId('fate-tokiomi-items').getByRole('button',{name:'使用',exact:true}).click();
    await expect.poll(async()=>(await match.read()).core.players['0'].tokiomiGemActive).toBe(true);
    const trigger=page.getByTestId('fate-tokiomi-items').locator('.fd-resource-trigger');
    await expect(trigger).toHaveAttribute('aria-expanded','false');
    await page.screenshot({path:path.join(run.stagingDir,'时臣-道具槽.png')});
    await trigger.click();
    await expect(page.getByText('已用',{exact:true})).toBeVisible();
    await page.screenshot({path:path.join(run.stagingDir,'时臣-宝石使用后状态.png')});
    await finishMasterEvidence(evidence,{name:'共享宝石已使用',actual:(await match.read()).core.players['0'].tokiomiGemActive,expected:true});
});

if (viewport.width === 1280) test('他方视角购买时臣共享道具', async ({ page, context }, testInfo) => {
    test.setTimeout(120_000);
    await initContext(context, { skipImageGate: false });
    const run = await createEvidenceScreenshotRun(testInfo, { requireChineseName: true });
    const match = await openFateRepresentativeBoard(page, context, ({ core }) => {
        core.phase = 'action'; core.round = 3; core.currentPlayerId = '0'; core.turnOrder = ['1', '0', '2']; core.currentTurnIndex = 1;
        core.situation = FATE_SITUATIONS.find(item => item.id === 'sit1')!;
        const buyer = core.players['0'];
        const rin = FATE_MASTER_BY_ID.m_rin, servant = FATE_SERVANT_BY_ID['servant-saber'];
        const deck = createFateAttackDeck('0', servant.id);
        Object.assign(buyer, { masterId: rin.id, servantId: servant.id, locationId: 'miyama', deploymentSlot: 0,
            mana: 4, rinGems: 10, hand: deck.splice(0, 3), deck, skills: [...rin.skills!, ...servant.skillCards!].map((skill, index) => ({ ...skill, id: `${skill.id}:${index}` })) });
        const owner = core.players['1'];
        Object.assign(owner, { masterId: 'm_tokiomi', victoryPoints: 0, mana: 4 });
        core.battlefield.miyama.playerIds = ['0'];
        core.battlefield.shinto.playerIds = []; core.battlefield.workshop.playerIds = []; core.battlefield.recon.playerIds = [];
    });
    const evidence = await beginMasterEvidence(page, match.read, run, testInfo);
    const trigger = page.getByTestId('fate-tokiomi-items').locator('.fd-resource-trigger');
    await expect(trigger).toBeVisible();
    await page.screenshot({ path: path.join(run.stagingDir, '时臣-他方视角道具槽.png') });
    await trigger.click();
    const gemCard = page.getByTestId('fate-tokiomi-items').getByRole('button', { name: '宝石', exact: true });
    await expect(gemCard).toBeVisible();
    await gemCard.click();
    const buyBtn = page.getByTestId('fate-tokiomi-items').getByRole('button', { name: '购买', exact: true });
    await expect(buyBtn).toBeEnabled();
    await page.screenshot({ path: path.join(run.stagingDir, '时臣-他方视角购买界面.png') });
    await buyBtn.click();
    await expect.poll(async () => (await match.read()).core.players['0'].tokiomiGemActive).toBe(true);
    await expect.poll(async () => (await match.read()).core.players['1'].victoryPoints).toBe(1);
    await trigger.click();
    await expect(page.getByText('已用', { exact: true })).toBeVisible();
    await page.screenshot({ path: path.join(run.stagingDir, '时臣-他方视角购买后状态.png') });
    await finishMasterEvidence(evidence, { name: '他方购买时臣道具并加战果', actual: (await match.read()).core.players['1'].victoryPoints, expected: 1 });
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
    const evidence=await beginMasterEvidence(page,match.read,run,testInfo);
    await page.getByTestId('fate-tokiomi-items').locator('.fd-resource-trigger').click();
    await page.getByRole('button', { name: '魔力计', exact: true }).click();
    await page.getByRole('button', { name: '使用', exact: true }).click();
    await expect(page.getByTestId('fate-pixi-map-canvas-host')).toHaveAttribute('data-map-resource-status', 'ready', { timeout: 45_000 });
    await page.getByTestId('fate-terrain-choice-miyama-1').hover();
    await assertMasterUiDedup(page); await page.screenshot({ path: path.join(run.stagingDir, '魔力计选择地利.png') });
    await page.getByTestId('fate-terrain-choice-miyama-1').click();
    await expect.poll(async () => (await match.read()).core.players['0'].deploymentSlot).toBe(1);
    await expect.poll(async () => (await match.read()).core.tokiomiItems?.['0']?.['mana-meter']).toBe('0');
    await finishMasterEvidence(evidence,{name:'实际交互结算',actual:(await match.read()).core.players['0'].deploymentSlot,expected:1});
    console.log('[截图目录]', run.stagingDir);
});

if (viewport.width === 936) test.describe('时臣道具触控', () => {
    test.use({ viewport: { width: 936, height: 432 }, screen: { width: 936, height: 432 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
    const prepareTokiomi = ({ core }: FateState) => {
        core.phase = 'action'; core.round = 3; core.currentPlayerId = '0'; core.turnOrder = ['1', '0', '2']; core.currentTurnIndex = 1;
        core.situation = FATE_SITUATIONS.find(item => item.id === 'sit1')!;
        const player = core.players['0'];
        const master = FATE_MASTER_BY_ID.m_tokiomi, servant = FATE_SERVANT_BY_ID['servant-saber'];
        const deck = createFateAttackDeck('0', servant.id);
        Object.assign(player, { masterId: master.id, servantId: servant.id, locationId: 'miyama', deploymentSlot: 0,
            mana: 4, hand: deck.splice(0, 3), deck, skills: [...master.skills!, ...servant.skillCards!].map((skill, index) => ({ ...skill, id: `${skill.id}:${index}` })) });
        core.battlefield.miyama.playerIds = ['0'];
        core.battlefield.shinto.playerIds = []; core.battlefield.workshop.playerIds = []; core.battlefield.recon.playerIds = [];
    };
    test('长按检视不使用道具，轻点后从手牌选择', async ({ page, context },testInfo) => {
        test.setTimeout(120_000);
        const run=await createEvidenceScreenshotRun(testInfo,{requireChineseName:true});
        await initContext(context, { skipImageGate: false });
        const match = await openFateRepresentativeBoard(page, context, prepareTokiomi);
        await page.getByTestId('fate-tokiomi-items').locator('.fd-resource-trigger').tap();
        const sword = page.getByRole('button', { name: '水银剑', exact: true });
        const evidence=await beginMasterEvidence(page,match.read,run,testInfo);
        await assertMasterUiDedup(page); await page.screenshot({path:path.join(run.stagingDir,'时臣-936横屏道具托盘.png')});
        const cardId = (await match.read()).core.players['0'].hand[0].id;
        const box = (await sword.boundingBox())!;
        const touch = await context.newCDPSession(page);
        try {
            await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }] });
            await expect(page.getByTestId('fate-runtime-inspection')).toBeVisible();
        } finally {
            await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
            await touch.detach();
        }
        await page.getByTestId('fate-inspection-close').tap();
        expect((await match.read()).core.tokiomiItems?.['0']?.['mercury-sword']).toBeUndefined();
        await sword.tap();
        await page.getByRole('button', { name: '使用', exact: true }).tap();
        await expect(page.getByTestId('fate-hand-choice-actions')).toBeVisible();
        await assertMasterUiDedup(page); await page.screenshot({path:path.join(run.stagingDir,'水银剑-936横屏手牌选择.png')});
        await page.getByTestId('fate-domination-hand').locator(`[data-card-id="${cardId}"]`).tap();
        await expect.poll(async () => (await match.read()).core.players['0'].attackPowerBonuses?.[cardId]).toBe(2);
        await page.getByTestId('fate-tokiomi-items').locator('.fd-resource-trigger').tap();
        await expect(sword).toBeDisabled();
        const usedBox = (await sword.boundingBox())!;
        const usedTouch = await context.newCDPSession(page);
        try {
            await usedTouch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: usedBox.x + usedBox.width / 2, y: usedBox.y + usedBox.height / 2 }] });
            await expect(page.getByTestId('fate-runtime-inspection')).toBeVisible();
        } finally {
            await usedTouch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
            await usedTouch.detach();
        }
        await page.getByTestId('fate-inspection-close').tap();
        await finishMasterEvidence(evidence,{name:'水银剑触控结算',actual:(await match.read()).core.players['0'].attackPowerBonuses?.[cardId],expected:2});
    });
    test('魔导书牌库长按检视不选牌，轻点才选择', async ({ page, context },testInfo) => {
        test.setTimeout(120_000);
        const run=await createEvidenceScreenshotRun(testInfo,{requireChineseName:true});
        await initContext(context, { skipImageGate: false });
        const match=await openFateRepresentativeBoard(page, context, prepareTokiomi);
        await page.getByTestId('fate-tokiomi-items').locator('.fd-resource-trigger').tap();
        await page.getByRole('button', { name: '魔导书', exact: true }).tap();
        await page.getByRole('button', { name: '使用', exact: true }).tap();
        const handCards = page.getByTestId('fate-domination-hand').locator('button[aria-pressed]');
        await handCards.nth(0).tap(); await handCards.nth(1).tap();
        await page.getByTestId('fate-hand-choice-actions').getByRole('button', { name: '确认' }).tap();
        const evidence=await beginMasterEvidence(page,match.read,run,testInfo);
        const grimoire = page.getByTestId('fate-grimoire-choice');
        const offered = grimoire.locator('button[aria-pressed]').first();
        await expect(offered).toBeVisible();
        const offeredBox = (await offered.boundingBox())!;
        const offeredTouch = await context.newCDPSession(page);
        try {
            await offeredTouch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: offeredBox.x + offeredBox.width / 2, y: offeredBox.y + offeredBox.height / 2 }] });
            await expect(page.getByTestId('fate-runtime-inspection')).toBeVisible();
        } finally {
            await offeredTouch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
            await offeredTouch.detach();
        }
        await page.getByTestId('fate-inspection-close').tap();
        await expect(offered).toHaveAttribute('aria-pressed', 'false');
        await offered.tap();
        await expect(offered).toHaveAttribute('aria-pressed', 'true');
        await waitForGrimoireArtwork(grimoire);
        await assertMasterUiDedup(page); await page.screenshot({path:path.join(run.stagingDir,'魔导书-936横屏牌库检索已选.png')});
        await grimoire.getByRole('button',{name:'确认',exact:true}).tap();
        await expect(grimoire).toBeHidden();
        await finishMasterEvidence(evidence,{name:'检索后进入拥有者弃牌',actual:await grimoire.count(),expected:0});
    });
});

});
