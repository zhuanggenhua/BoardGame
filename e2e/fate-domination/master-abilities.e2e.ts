import { assertMasterUiDedup } from '../../src/games/fate-domination/__tests__/helpers/masterUiAssertions';
import { beginMasterEvidence as beginBaseMasterEvidence, finishMasterEvidence as finishBaseMasterEvidence } from './mastersEvidence';
import { readFile,writeFile } from 'node:fs/promises';
import { startSourceSession, releaseSourceSession } from '../framework/sourceIdentity';
import { expect, test, type Locator } from '@playwright/test';
import path from 'node:path';
import { FATE_MASTER_BY_ID, FATE_SERVANT_BY_ID, FATE_SITUATIONS } from '../../src/games/fate-domination/data';
import { createFateAttackDeck, createFateMercuryDeck } from '../../src/games/fate-domination/domain/setup';
import type { FateState } from './onlineRepresentativeBoard';
import { openFateRepresentativeBoard } from './onlineRepresentativeBoard';
import { createEvidenceScreenshotRun } from '../framework/evidenceScreenshots';
import { initContext } from '../helpers/common';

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

async function waitForMasterChoiceFrame(dialog:Locator) {
 await expect.poll(()=>dialog.evaluate(element=>{
  for(let node:Element|null=element;node;node=node.parentElement)if(Number(getComputedStyle(node).opacity)<1)return false;
  return true;
 })).toBe(true);
}

test.use({ viewport: { width: 1280, height: 720 } });
test.beforeEach(async ({ context, baseURL }) => { await startSourceSession(context, baseURL!); });
test.afterEach(async ({ context }) => { await releaseSourceSession(context); });

function prepareMaster({ core }: FateState, masterId: string) {
    core.phase = 'action'; core.round = 3; core.currentPlayerId = '0'; core.turnOrder = ['0', '1', '2']; core.currentTurnIndex = 0;
    core.situation = FATE_SITUATIONS.find(item => item.id === 'sit1')!;
    const player = core.players['0'];
    const master = FATE_MASTER_BY_ID[masterId], servant = FATE_SERVANT_BY_ID['servant-saber'];
    const deck = createFateAttackDeck('0', servant.id);
    Object.assign(player, { masterId: master.id, servantId: servant.id, locationId: 'miyama', deploymentSlot: 0,
        mana: 10, hand: deck.splice(0, 3), deck, skills: [...master.skills!, ...servant.skillCards!].map((skill, index) => ({ ...skill, id: `${skill.id}:${index}` })) });
    core.battlefield.miyama.playerIds = ['0'];
    core.battlefield.shinto.playerIds = []; core.battlefield.workshop.playerIds = []; core.battlefield.recon.playerIds = [];
}

for (const viewport of [{width:1280,height:720},{width:812,height:375},{width:932,height:430},{width:936,height:432}]) test.describe(`${viewport.width}×${viewport.height}`,()=>{
 test.use({viewport});

test('凛代表态：宝石追加阴炁弹', async ({ page, context }, testInfo) => {
    test.setTimeout(90_000);
    await initContext(context, { skipImageGate: false });
    const run = await createEvidenceScreenshotRun(testInfo, { requireChineseName: true });
    const match = await openFateRepresentativeBoard(page, context, state => { prepareMaster(state, 'm_rin'); state.core.players['0'].rinGems = 10; });
    const evidence = await beginMasterEvidence(page, match.read, run, testInfo);
    await page.getByLabel('宝石剩余 10').click();
    await page.getByRole('button', { name: '打出阴炁弹' }).click({ timeout: 15_000 });
    await expect(page.locator('.fd-rin-gem-content')).toBeHidden();
    await expect.poll(async () => (await match.read()).core.players['0'].hand.some(card => card.definitionId === 'Card_YinQi')).toBe(true);
    await expect(page.getByTestId('fate-pixi-map-canvas-host')).toHaveAttribute('data-map-resource-status', 'ready', { timeout: 45_000 });
    await assertMasterUiDedup(page); await page.screenshot({ path: path.join(run.stagingDir, '凛-代表态阴炁弹追加后.png') });
    await finishMasterEvidence(evidence, {name:'阴炁弹进入手牌',actual:(await match.read()).core.players['0'].hand.some(card=>card.definitionId==='Card_YinQi'),expected:true});
    console.log('[截图目录]', run.stagingDir);
});

test('脏砚代表态：创造者选择投入并结算', async ({ page, context }, testInfo) => {
    test.setTimeout(90_000);
    await initContext(context, { skipImageGate: false });
    const run = await createEvidenceScreenshotRun(testInfo, { requireChineseName: true });
    const match = await openFateRepresentativeBoard(page, context, state => prepareMaster(state, 'm_zouken'));
    const evidence = await beginMasterEvidence(page, match.read, run, testInfo);
    await page.getByRole('button', { name: '发动创造者' }).click({ timeout: 15_000 });
    const dialog = page.getByRole('dialog', { name: '创造者' });
    await expect(dialog).toBeVisible();
    await expect(page.getByTestId('fate-phase-target-hint')).toHaveCount(0);
    await dialog.getByRole('button', { name: '取消' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByTestId('fate-phase-target-hint')).toBeVisible();
    await page.getByRole('button', { name: '发动创造者' }).click();
    await expect(dialog).toBeVisible();
    await expect(page.getByTestId('fate-pixi-map-canvas-host')).toHaveAttribute('data-map-resource-status', 'ready', { timeout: 45_000 });
    await assertMasterUiDedup(page); await page.screenshot({ path: path.join(run.stagingDir, '脏砚-代表态创造者投入.png') });
    await dialog.getByRole('button', { name: '花费 4 魔力，获得 2 威力与胜利战果' }).click();
    await expect.poll(async () => (await match.read()).core.players['0'].mana).toBe(6);
    await finishMasterEvidence(evidence, {name:'创造者使用后魔力',actual:(await match.read()).core.players['0'].mana,expected:6});
    console.log('[截图目录]', run.stagingDir);
});

test('肯尼斯代表态：从独立月灵髓液牌库抽牌', async ({ page, context }, testInfo) => {
    test.setTimeout(90_000);
    await initContext(context, { skipImageGate: false });
    const run = await createEvidenceScreenshotRun(testInfo, { requireChineseName: true });
    const match = await openFateRepresentativeBoard(page, context, state => { prepareMaster(state, 'm_kayneth'); state.core.players['0'].mercuryDeck = createFateMercuryDeck('0'); });
    const evidence = await beginMasterEvidence(page, match.read, run, testInfo);
    const pile = page.getByRole('button', { name: /月灵髓液.*6/ });
    await expect(pile).toBeEnabled({ timeout: 15_000 });
    await expect(page.getByTestId('fate-pixi-map-canvas-host')).toHaveAttribute('data-map-resource-status', 'ready', { timeout: 45_000 });
    await assertMasterUiDedup(page); await page.screenshot({ path: path.join(run.stagingDir, '肯尼斯-代表态月灵髓液牌库.png') });
    await pile.click();
    await expect.poll(async () => (await match.read()).core.players['0'].mercuryDeck?.length).toBe(5);
    await expect(page.getByTestId('fate-pixi-map-canvas-host')).toHaveAttribute('data-map-resource-status', 'ready', { timeout: 45_000 });
    await assertMasterUiDedup(page); await page.screenshot({ path: path.join(run.stagingDir, '肯尼斯-代表态月灵髓液抽牌后.png') });
    await finishMasterEvidence(evidence, {name:'月灵髓液牌库剩余数量',actual:(await match.read()).core.players['0'].mercuryDeck?.length,expected:5});
    console.log('[截图目录]', run.stagingDir);
});

test('樱不发动黑泥直接完成准备',async({page,context})=>{
    await initContext(context,{skipImageGate:false});
    const match=await openFateRepresentativeBoard(page,context,state=>{
        prepareMaster(state,'m_sakura');
        state.core.phase='preparation'; state.core.round=2;
        Object.assign(state.core.players['0'],{blackMudActive:true,mana:4});
    });
    await expect(page.getByRole('button',{name:'发动黑泥'})).toBeEnabled();
    await page.getByTestId('fate-domination-primary-action').click();
    await expect.poll(async()=>(await match.read()).core.currentPlayerId).not.toBe('0');
    await expect(page.getByRole('dialog',{name:'黑泥'})).toHaveCount(0);
    expect((await match.read()).core.players['0'].mana).toBe(4);
});

test('樱代表态：准备阶段黑泥选择', async ({ page, context }, testInfo) => {
    test.setTimeout(90_000);
    await initContext(context, { skipImageGate: false });
    const run = await createEvidenceScreenshotRun(testInfo, { requireChineseName: true });
    const match = await openFateRepresentativeBoard(page, context, state => {
        prepareMaster(state, 'm_sakura'); state.core.phase = 'preparation'; state.core.round = 2;
        Object.assign(state.core.players['0'], { blackMudActive: true, mana: 4 });
    });
    const evidence = await beginMasterEvidence(page, match.read, run, testInfo);
    const mud = page.getByRole('button',{name:'发动黑泥'});
    const score = (await match.read()).core.players['0'].victoryPoints;
    await expect(page.getByTestId('fate-pixi-map-canvas-host')).toHaveAttribute('data-map-resource-status','ready');
    await mud.hover();
    await expect(page.getByText('准备阶段每回合一次，花费 2 魔力获得 2 战果。',{exact:true}).last()).toBeVisible();
    await page.screenshot({path:path.join(run.stagingDir,'樱-黑泥主动发动.png')});
    await mud.click();
    await expect.poll(async () => (await match.read()).core.players['0']).toMatchObject({mana:2,victoryPoints:score+2});
    await expect(mud).toBeDisabled();
    await expect(page.getByRole('dialog',{name:'黑泥'})).toHaveCount(0);
    await page.mouse.move(600,400);
    await page.screenshot({path:path.join(run.stagingDir,'樱-黑泥结算.png')});
    await finishMasterEvidence(evidence, {name:'黑泥使用后魔力',actual:(await match.read()).core.players['0'].mana,expected:2});
    console.log('[截图目录]', run.stagingDir);
});

test('樱代表态：污染圣杯无限魔力与三张攻击选择', async ({ page, context,browser }, testInfo) => {
    test.setTimeout(90_000);
    await initContext(context, { skipImageGate: false });
    const run = await createEvidenceScreenshotRun(testInfo, { requireChineseName: true });
    const match = await openFateRepresentativeBoard(page, context, state => {
        prepareMaster(state, 'm_sakura'); state.core.round = 8;
        Object.assign(state.core.players['0'], { corruptedGrailActive: true, blackMudActive: true, mana: 0 });
    });
    const evidence = await beginMasterEvidence(page, match.read, run, testInfo);
    await expect(page.locator('.fd-self-dock')).toContainText('∞');
    await expect(page.locator('.fd-self-dock').getByLabel('黑泥已激活')).toBeVisible();
    await expect(page.locator('.fd-self-dock').getByLabel('被污染的圣杯已激活')).toBeVisible();
    const state = await match.read();
    for (const card of state.core.players['0'].hand.slice(0, 3)) {
        await page.locator(`[data-card-id="${card.id}"][data-card-zone="hand"]`).click({ timeout: 15_000 });
    }
    await expect(page.getByTestId('fate-pixi-map-canvas-host')).toHaveAttribute('data-map-resource-status', 'ready', { timeout: 45_000 });
    await assertMasterUiDedup(page); await page.screenshot({ path: path.join(run.stagingDir, '樱-代表态圣杯三张攻击选择.png') });
    await page.getByTestId('fate-domination-primary-action').click();
    await expect.poll(async () => (await match.read()).core.players['0'].normalAttackPlayed).toBe(true);
    const peer=await browser.newContext({baseURL:new URL(page.url()).origin,viewport});
    try {
     await startSourceSession(peer,new URL(page.url()).origin);
     await initContext(peer,{skipImageGate:false});const peerUrl=await match.seedPeerContext(peer,'1');const peerPage=await peer.newPage();
     await peerPage.goto(peerUrl);
     await expect(peerPage.getByTestId('fate-domination-board')).toBeVisible({timeout:45000});
     await expect(peerPage.getByTestId('fate-pixi-map-canvas-host')).toHaveAttribute('data-map-resource-status','ready',{timeout:45000});
     await peerPage.mouse.move(0,0);
     await expect(peerPage.locator('.fd-runtime-opponent-cards')).toBeHidden();
     await assertMasterUiDedup(peerPage);
     await peerPage.getByLabel('被污染的圣杯已激活').hover();
     await expect(peerPage.locator('[data-tutorial-id="fate-player-0"]').getByLabel('被污染的圣杯已激活')).toBeVisible();
     await expect(peerPage.getByTestId('fate-pixi-map-canvas-host')).toHaveAttribute('data-map-resource-status','ready',{timeout:45000});
     await peerPage.screenshot({path:path.join(run.stagingDir,'樱-对手席位双状态.png')});
    } finally {await releaseSourceSession(peer);await peer.close();}
    await finishMasterEvidence(evidence, {name:'三张攻击已提交',actual:(await match.read()).core.players['0'].normalAttackPlayed,expected:true});
    console.log('[截图目录]', run.stagingDir);
});

test('雁夜代表态：宿敌与崩坏公开抽牌', async ({ page, context }, testInfo) => {
    test.setTimeout(90_000);
    await initContext(context, { skipImageGate: false });
    const run = await createEvidenceScreenshotRun(testInfo, { requireChineseName: true });
    const match = await openFateRepresentativeBoard(page, context, state => {
        prepareMaster(state, 'm_kariya'); state.core.phase = 'preparation'; state.core.round = 2;
        Object.assign(state.core.players['0'], { nemesisPlayerId: '1', collapseActive: true });
    });
    const evidence = await beginMasterEvidence(page, match.read, run, testInfo);
    await page.getByTestId('fate-domination-primary-action').click({ timeout: 15_000 });
    await expect.poll(async () => Boolean((await match.read()).core.players['0'].collapseDraw)).toBe(true);
    await expect(page.getByTestId('fate-pixi-map-canvas-host')).toHaveAttribute('data-map-resource-status', 'ready', { timeout: 45_000 });
    await assertMasterUiDedup(page); await page.screenshot({ path: path.join(run.stagingDir, '雁夜-代表态宿敌与崩坏公开抽牌.png') });
    await page.getByRole('button', { name: /公开抽取：/ }).click();
    await assertMasterUiDedup(page); await page.screenshot({ path: path.join(run.stagingDir, '雁夜-代表态公开抽牌检视.png') });
    await finishMasterEvidence(evidence, {name:'崩坏抽牌已公开',actual:Boolean((await match.read()).core.players['0'].collapseDraw),expected:true});
    console.log('[截图目录]', run.stagingDir);
});

test('时臣代表态：战斗阶段火炎弹施加燃烧', async ({ page, context }, testInfo) => {
    test.setTimeout(90_000);
    await initContext(context, { skipImageGate: false });
    const run = await createEvidenceScreenshotRun(testInfo, { requireChineseName: true });
    const match = await openFateRepresentativeBoard(page, context, state => {
        prepareMaster(state, 'm_tokiomi'); state.core.phase = 'battle';
        const player = state.core.players['0'];
        player.activeSkills = [player.skills.find(skill => skill.id.startsWith('fireball:'))!.id];
        state.core.players['1'].locationId = 'miyama'; state.core.players['1'].deploymentSlot = 1;
        state.core.battlefield.miyama.playerIds = ['0', '1'];
    });
    const evidence = await beginMasterEvidence(page, match.read, run, testInfo);
    await page.getByRole('button', { name: '发动火炎弹' }).click({ timeout: 15_000 });
    await expect.poll(async () => (await match.read()).core.players['1'].burnMarkers).toBe(1);
    await expect(page.getByRole('img', { name: '燃烧 1', exact: true })).toBeVisible();
    await expect(page.getByTestId('fate-pixi-map-canvas-host')).toHaveAttribute('data-map-resource-status', 'ready', { timeout: 45_000 });
    await assertMasterUiDedup(page); await page.screenshot({ path: path.join(run.stagingDir, '时臣-代表态火炎弹燃烧后.png') });
    await finishMasterEvidence(evidence, {name:'对手燃烧数量',actual:(await match.read()).core.players['1'].burnMarkers,expected:1});
    console.log('[截图目录]', run.stagingDir);
});

test('切嗣代表态：固有时制御暗置起源弹', async ({ page, context }, testInfo) => {
    test.setTimeout(90_000);
    await initContext(context, { skipImageGate: false });
    const run = await createEvidenceScreenshotRun(testInfo, { requireChineseName: true });
    const match = await openFateRepresentativeBoard(page, context, state => {
        prepareMaster(state, 'm_kiritsugu');
        state.core.players['0'].hand[0] = { id: '0:origin-e2e', definitionId: 'Card_Origin' };
    });
    const evidence = await beginMasterEvidence(page, match.read, run, testInfo);
    await page.getByRole('button', { name: '发动固有时制御' }).click({ timeout: 15_000 });
    await assertMasterUiDedup(page); await page.screenshot({path:path.join(run.stagingDir,`切嗣-${page.viewportSize()!.width}-固有时制御取消前.png`)});
    await page.getByTestId('fate-hand-choice-actions').getByRole('button', { name: '取消' }).click({ timeout: 5_000 });
    await expect.poll(async () => (await match.read()).core.players['0'].faceDownAttackIds).not.toContain('0:origin-e2e');
    await assertMasterUiDedup(page); await page.screenshot({path:path.join(run.stagingDir,'切嗣-取消后正常行动.png')});
    await page.getByRole('button', { name: '发动固有时制御' }).click();
    await expect(page.getByTestId('fate-pixi-map-canvas-host')).toHaveAttribute('data-map-resource-status', 'ready', { timeout: 45_000 });
    await assertMasterUiDedup(page); await page.screenshot({ path: path.join(run.stagingDir, '切嗣-代表态固有时制御选牌.png') });
    await page.locator('[data-card-id="0:origin-e2e"][data-card-zone="hand"]').click();
    await expect.poll(async () => (await match.read()).core.players['0'].faceDownAttackIds).toContain('0:origin-e2e');
    await expect(page.getByTestId('fate-pixi-map-canvas-host')).toHaveAttribute('data-map-resource-status', 'ready', { timeout: 45_000 });
    await assertMasterUiDedup(page); await page.screenshot({ path: path.join(run.stagingDir, '切嗣-代表态起源弹暗置后.png') });
    await finishMasterEvidence(evidence, {name:'起源弹暗置',actual:(await match.read()).core.players['0'].faceDownAttackIds.includes('0:origin-e2e'),expected:true});
    console.log('[截图目录]', run.stagingDir);
});

test('切嗣代表态：四倍速翻开起源弹', async ({ page, context }, testInfo) => {
    test.setTimeout(90_000);
    await initContext(context, { skipImageGate: false });
    const run = await createEvidenceScreenshotRun(testInfo, { requireChineseName: true });
    const match = await openFateRepresentativeBoard(page, context, state => {
        prepareMaster(state, 'm_kiritsugu'); state.core.phase = 'battle';
        const player = state.core.players['0'];
        player.hand = [{ id: '0:origin-e2e', definitionId: 'Card_Origin' }, { id: '0:basic-e2e', definitionId: 'cardB1' }];
        player.activeAttackIds = ['0:origin-e2e', '0:basic-e2e']; player.faceDownAttackIds = ['0:origin-e2e'];
    });
    const evidence = await beginMasterEvidence(page, match.read, run, testInfo);
    await page.getByRole('button', { name: '发动四倍速' }).click({ timeout: 15_000 });
    const target = page.getByTestId('fate-played-cards').locator('[data-card-id="0:basic-e2e"]');
    await expect(target).toBeVisible();
    await page.getByTestId('fate-hand-choice-actions').getByRole('button', { name: '取消' }).click();
    await expect(page.getByTestId('fate-hand-choice-actions')).toHaveCount(0);
    await expect.poll(async () => (await match.read()).core.players['0'].faceDownAttackIds).toContain('0:origin-e2e');
    await page.getByRole('button', { name: '发动四倍速' }).click();
    await expect(page.getByTestId('fate-hand-choice-actions')).toBeVisible();
    await expect(page.getByTestId('fate-pixi-map-canvas-host')).toHaveAttribute('data-map-resource-status', 'ready', { timeout: 45_000 });
    await assertMasterUiDedup(page); await page.screenshot({ path: path.join(run.stagingDir, '切嗣-代表态四倍速选择.png') });
    await target.click();
    await expect.poll(async () => (await match.read()).core.players['0'].faceDownAttackIds).not.toContain('0:origin-e2e');
    await page.mouse.move(10, 10);
    await expect(page.locator('.fd-inspection-hover')).toBeHidden();
    await expect(page.getByTestId('fate-pixi-map-canvas-host')).toHaveAttribute('data-map-resource-status', 'ready', { timeout: 45_000 });
    await assertMasterUiDedup(page); await page.screenshot({ path: path.join(run.stagingDir, '切嗣-代表态四倍速翻起源弹.png') });
    await finishMasterEvidence(evidence, {name:'起源弹翻开',actual:(await match.read()).core.players['0'].faceDownAttackIds.includes('0:origin-e2e'),expected:false});
    console.log('[截图目录]', run.stagingDir);
});

test('士郎代表态：干将莫邪追加确认', async ({ page, context }, testInfo) => {
    test.setTimeout(90_000);
    await initContext(context, { skipImageGate: false });
    const run = await createEvidenceScreenshotRun(testInfo, { requireChineseName: true });
    const match = await openFateRepresentativeBoard(page, context, state => {
        prepareMaster(state, 'm_shirou_emiya');
        const player = state.core.players['0']; player.locationId = 'workshop'; player.mana = 8;
        state.core.battlefield.miyama.playerIds = []; state.core.battlefield.workshop.playerIds = ['0'];
    });
    const evidence = await beginMasterEvidence(page, match.read, run, testInfo);
    const state = await match.read();
    const player = state.core.players['0'];
    const extra = player.skills.find(skill => skill.id.startsWith('kanshou-bakuya:'))!;
    await page.getByRole('button', { name: '暗置选牌', exact: true }).click();
    for (const card of player.hand.slice(0, 2)) await page.locator(`[data-card-id="${card.id}"][data-card-zone="hand"]`).click();
    await page.getByRole('button', { name: '暗置选牌', exact: true }).click();
    await page.locator(`[data-tutorial-id="fate-card-${extra.id}"]`).click();
    await expect(page.getByTestId('fate-pixi-map-canvas-host')).toHaveAttribute('data-map-resource-status', 'ready', { timeout: 45_000 });
    await assertMasterUiDedup(page); await page.screenshot({ path: path.join(run.stagingDir, '士郎-代表态干将莫邪追加确认.png') });
    await page.getByTestId('fate-domination-primary-action').click();
    await expect.poll(async () => (await match.read()).core.players['0'].activeSkills).toContain(extra.id);
    await finishMasterEvidence(evidence, {name:'干将莫邪追加成功',actual:(await match.read()).core.players['0'].activeSkills.includes(extra.id),expected:true});
    console.log('[截图目录]', run.stagingDir);
});

test('脏砚代表态：席位汲魔目标与点数结算',async({page,context,browser},testInfo)=>{
 test.setTimeout(120000);
 await initContext(context,{skipImageGate:false});
 const run=await createEvidenceScreenshotRun(testInfo,{requireChineseName:true});
 const match=await openFateRepresentativeBoard(page,context,state=>{
  prepareMaster(state,'m_zouken');
  state.core.turnOrder=['0','1','2'];state.core.phase='battle';
  Object.assign(state.core.players['0'],{mana:5,manaGainedThisRound:0,commandSpells:3});
  Object.assign(state.core.players['1'],{locationId:'miyama',deploymentSlot:1,mana:5,commandSpells:3});
  state.core.players['0'].hand[0]={id:'zouken-attack',definitionId:'cardB1'};state.core.players['0'].activeAttackIds=['zouken-attack'];state.core.players['0'].normalAttackPlayed=true;
  state.core.battlefield.miyama.playerIds=['0','1'];state.core.battlefield.miyama.eventCards=[];state.core.currentEvents={miyama:[],shinto:[]};
  Object.assign(state.core.players['2'],{locationId:'recon',deploymentSlot:0,commandSpells:3});state.core.battlefield.recon.playerIds=['2'];
 });
 const evidence=await beginMasterEvidence(page,match.read,run,testInfo);
 await page.getByTestId('fate-domination-primary-action').click();
 for(const playerId of ['1','2']) {
  const peer=await browser.newContext({baseURL:new URL(page.url()).origin,viewport});
  try {await initContext(peer,{skipImageGate:false});const peerUrl=await match.seedPeerContext(peer,playerId);const peerPage=await peer.newPage();
   await peerPage.goto(peerUrl);await peerPage.getByTestId('fate-domination-primary-action').click();
  } finally {await peer.close();}
 }

 await expect(page.getByTestId('fate-drain-choice')).toBeVisible();
 await assertMasterUiDedup(page); await page.screenshot({path:path.join(run.stagingDir,'脏砚-汲魔选择席位.png')});
 await page.locator('.fd-runtime-player-rail button.is-investigation-target').click();
 await assertMasterUiDedup(page); await page.screenshot({path:path.join(run.stagingDir,'脏砚-汲魔选定目标.png')});
 await page.getByTestId('fate-drain-choice').getByRole('button',{name:'3 点',exact:true}).click();
 await expect(page.getByTestId('fate-drain-choice')).toBeHidden();
 await finishMasterEvidence(evidence,{name:'汲魔已结算',actual:(await match.read()).core.players['1'].mana,expected:2+(await match.read()).core.situation.printedMana});
});

test('切嗣代表态：多起源弹本体两步选择与返回取消',async({page,context},testInfo)=>{
 test.setTimeout(120000);await initContext(context,{skipImageGate:false});
 const run=await createEvidenceScreenshotRun(testInfo,{requireChineseName:true});
 const match=await openFateRepresentativeBoard(page,context,state=>{
  prepareMaster(state,'m_kiritsugu');state.core.phase='battle';
  Object.assign(state.core.players['0'],{hand:[{id:'origin-a',definitionId:'Card_Origin'},{id:'origin-b',definitionId:'Card_Origin'},{id:'basic-a',definitionId:'cardB1'}],activeAttackIds:['origin-a','origin-b','basic-a'],faceDownAttackIds:['origin-a','origin-b']});
 });
 const evidence=await beginMasterEvidence(page,match.read,run,testInfo);
 const ability=page.getByRole('button',{name:'发动四倍速'});
 const bar=page.getByTestId('fate-hand-choice-actions');
 await ability.click();await bar.getByRole('button',{name:'取消',exact:true}).click();
 await ability.click();await assertMasterUiDedup(page); await page.screenshot({path:path.join(run.stagingDir,'切嗣-四倍速第一步选择已打出牌.png')});await page.locator('[data-card-id="basic-a"][data-card-zone="active"]').click();
 await bar.getByRole('button',{name:'返回'}).click();
 await page.locator('[data-card-id="basic-a"][data-card-zone="active"]').click();
 await assertMasterUiDedup(page); await page.screenshot({path:path.join(run.stagingDir,'切嗣-四倍速第二步选择起源弹.png')});
 await page.locator('[data-card-id="origin-b"][data-card-zone="active"]').click();
 await expect.poll(async()=>(await match.read()).core.players['0'].faceDownAttackIds).not.toContain('origin-b');
 await finishMasterEvidence(evidence,{name:'本体两步选牌已完成',actual:(await match.read()).core.players['0'].faceDownAttackIds.includes('origin-b'),expected:false});
});

test('龙之介代表态：死之艺术资源决策',async({page,context},testInfo)=>{
 test.setTimeout(120000);await initContext(context,{skipImageGate:false});
 const run=await createEvidenceScreenshotRun(testInfo,{requireChineseName:true});
 const match=await openFateRepresentativeBoard(page,context,state=>{
  prepareMaster(state,'m_ryuunosuke');
  state.core.players['0'].activeSkills=[state.core.players['0'].skills.find(skill=>skill.id.startsWith('s2:'))!.id];
 });
 const evidence=await beginMasterEvidence(page,match.read,run,testInfo);
 await expect(page.getByRole('button',{name:'发动死之艺术'})).toBeVisible();
 await page.screenshot({path:path.join(run.stagingDir,'龙之介-死之艺术入口.png')});
 await page.getByRole('button',{name:'发动死之艺术'}).click();
 await expect(page.getByRole('dialog',{name:'死之艺术'})).toBeVisible();
 await page.getByRole('dialog',{name:'死之艺术'}).getByRole('button',{name:'取消',exact:true}).click();
 await expect(page.getByRole('dialog',{name:'死之艺术'})).toBeHidden();
 await expect.poll(async()=>(await match.read()).core.players['0'].deploymentSlot).not.toBeNull();
 await page.getByRole('button',{name:'发动死之艺术'}).click();
 await expect(page.getByRole('dialog',{name:'死之艺术'})).toBeVisible();
 await waitForMasterChoiceFrame(page.getByRole('dialog',{name:'死之艺术',exact:true}));
 await assertMasterUiDedup(page); await page.screenshot({path:path.join(run.stagingDir,'龙之介-死之艺术决策.png')});
 const before=(await match.read()).core.players['0'].victoryPoints;
 await page.getByRole('button',{name:'获得 2 点战果'}).click();
 await expect.poll(async()=>(await match.read()).core.players['0'].victoryPoints).toBe(before+2);
 await finishMasterEvidence(evidence,{name:'死之艺术结算',actual:(await match.read()).core.players['0'].victoryPoints,expected:before+2});
});
if(viewport.width===932)test('切嗣932横屏代表态：取消重发后暗置与抽牌',async({page,context},testInfo)=>{
 test.setTimeout(120000);await page.setViewportSize({width:932,height:430});await initContext(context,{skipImageGate:false});
 const run=await createEvidenceScreenshotRun(testInfo,{requireChineseName:true});
 const match=await openFateRepresentativeBoard(page,context,state=>{prepareMaster(state,'m_kiritsugu');state.core.players['0'].hand[0]={id:'origin-932',definitionId:'Card_Origin'};});
 const evidence=await beginMasterEvidence(page,match.read,run,testInfo);
 const begin=page.getByRole('button',{name:'发动固有时制御'});
 await begin.click();await page.getByTestId('fate-hand-choice-actions').getByRole('button',{name:'取消',exact:true}).click();
 await begin.click();await assertMasterUiDedup(page); await page.screenshot({path:path.join(run.stagingDir,'切嗣-932横屏重发后选牌.png')});
 const before=(await match.read()).core.players['0'].deck.length;
 await page.locator('[data-card-id="origin-932"][data-card-zone="hand"]').click();
 await expect.poll(async()=>(await match.read()).core.players['0'].faceDownAttackIds).toContain('origin-932');
 await expect.poll(async()=>(await match.read()).core.players['0'].deck.length).toBe(before-1);
 await assertMasterUiDedup(page); await page.screenshot({path:path.join(run.stagingDir,'切嗣-932横屏暗置与抽牌完成.png')});
 await finishMasterEvidence(evidence,{name:'暗置与抽牌完成',actual:(await match.read()).core.players['0'].deck.length,expected:before-1});
});

});
