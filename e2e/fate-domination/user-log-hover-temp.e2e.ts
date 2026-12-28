import {execFileSync} from 'node:child_process';
import {expect,test} from '@playwright/test';
import {FATE_EVENTS,FATE_MASTER_BY_ID,FATE_SERVANT_BY_ID,FATE_SITUATIONS} from '../../src/games/fate-domination/data';
import {createFateAttackDeck} from '../../src/games/fate-domination/domain/setup';
import {initContext} from '../helpers/common';
import {openFateRepresentativeBoard,clickMapControl,type FateState} from './onlineRepresentativeBoard';
import {startSourceSession,releaseSourceSession} from '../framework/sourceIdentity';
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
            mana: master.initMana ?? 4,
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


test('真实操作日志与悬浮',async ({page,context,baseURL})=>{
 test.setTimeout(120000); await startSourceSession(context,baseURL!);
 try {
 await initContext(context,{skipImageGate:false}); await page.setViewportSize({width:1366,height:768});
 const game=await openFateRepresentativeBoard(page,context,state=>{
  prepare(state,'action',true); state.core.turnOrder=['1','2','0']; state.core.currentTurnIndex=2; state.core.currentPlayerId='0';
  state.core.players['1'].locationId='miyama'; state.core.players['1'].normalAttackPlayed=true; state.core.players['1'].hasPassedAction=true;
  state.core.players['2'].locationId='shinto'; state.core.players['2'].normalAttackPlayed=true; state.core.players['2'].hasPassedAction=true;
  state.core.battlefield.miyama.playerIds=['0','1']; state.core.battlefield.shinto.playerIds=['2']; state.core.battlefield.workshop.playerIds=[];
 },3);
 const before=(await game.read()).core.players['0'];
 await page.getByRole('button',{name:'使用令咒',exact:true}).click();
 await page.getByRole('button',{name:'恢复魔力',exact:false}).click();
 await page.getByRole('button',{name:'确认使用'}).click();
 await expect.poll(async()=>(await game.read()).core.players['0'].commandSpells).toBe(before.commandSpells-1);
 const cards=(await game.read()).core.players['0'].hand.slice(0,2);
 for(const card of cards) await page.locator(`button[data-card-zone="hand"][data-card-id="${card.id}"]`).click({position:{x:12,y:60}});
 const primary=page.getByTestId('fate-domination-primary-action'); await expect(primary).toHaveText('确认攻击'); await primary.click();
 await expect(primary).toHaveText('结束行动'); await primary.click();
 const menu=page.getByTestId('fab-menu'); const log=page.locator('button[data-fab-id="action-log"]');
 if(!await log.isVisible())await menu.locator('button').first().click(); await log.click();
 const panel=page.getByTestId('fab-panel-action-log'); await expect(panel).toContainText('使用令咒'); await expect(panel).toContainText('出牌'); await expect(panel).toContainText('结束行动');
 await page.screenshot({path:'temp/fate-log-hover-review/操作日志.png'});
 await panel.getByTestId('card-preview-tooltip-anchor').first().hover(); await expect(page.getByTestId('card-preview-tooltip')).toBeVisible();
 await page.screenshot({path:'temp/fate-log-hover-review/悬浮卡牌.png'});
 await panel.getByRole('button',{name:'4',exact:true}).hover(); await expect(page.getByText('令咒恢复',{exact:true})).toBeVisible();
 await page.screenshot({path:'temp/fate-log-hover-review/悬浮数值.png'});
 }finally{await releaseSourceSession(context)}
});

test('部署日志',async({page,context,baseURL})=>{
 test.setTimeout(120000); await startSourceSession(context,baseURL!);
 try {
 await initContext(context,{skipImageGate:false}); await page.setViewportSize({width:1366,height:768});
 const game=await openFateRepresentativeBoard(page,context,state=>{prepare(state,'outpost',false);state.core.currentPlayerId='0';state.core.currentTurnIndex=0;},3);
 await page.getByTestId('fate-domination-location-workshop').click();
 await expect.poll(async()=>(await game.read()).core.players['0'].locationId).toBe('workshop');
 const log=page.locator('button[data-fab-id="action-log"]'); if(!await log.isVisible())await page.getByTestId('fab-menu').locator('button').first().click();await log.click();
 const panel=page.getByTestId('fab-panel-action-log'); await expect(panel).toContainText('部署');
 await page.screenshot({path:'temp/fate-log-hover-review/部署日志.png'});
 }finally{await releaseSourceSession(context)}
});
test('前哨主动技能与部署连续日志',async({page,context,baseURL})=>{
 test.setTimeout(120000);await startSourceSession(context,baseURL!);try{
  await initContext(context,{skipImageGate:false});await page.setViewportSize({width:1366,height:768});
  const game=await openFateRepresentativeBoard(page,context,state=>{prepare(state,'outpost',false);state.core.currentPlayerId='0';state.core.currentTurnIndex=0;},3);
  const before=(await game.read()).core.players['0'];
  await page.getByRole('button',{name:'发动战略部署',exact:true}).click();
  await expect.poll(async()=>(await game.read()).core.players['0'].hand.length).toBe(before.hand.length+2);
  await page.getByRole('button',{name:'发动调查',exact:true}).click();await page.locator('[data-tutorial-id="fate-player-1"] .fd-runtime-avatar').click();
  const choice=page.getByTestId('fate-investigation-choice');await expect(choice).toBeVisible();await choice.locator('.fd-investigation-card > button:first-child').first().click();
  await page.getByTestId('fate-domination-location-workshop').click();await expect.poll(async()=>(await game.read()).core.players['0'].locationId).toBe('workshop');
  const log=page.locator('button[data-fab-id="action-log"]');if(!await log.isVisible())await page.getByTestId('fab-menu').locator('button').first().click();await log.click();
  const panel=page.getByTestId('fab-panel-action-log');await expect(panel).toContainText('战略部署');await expect(panel).toContainText('抽取 2 张牌');
  await page.screenshot({path:'temp/fate-log-hover-review/前哨技能和部署连续日志.png'});
  await panel.getByRole('button',{name:'2',exact:true}).hover();await expect(page.getByText('实际抽牌数量',{exact:true})).toBeVisible();
  await page.screenshot({path:'temp/fate-log-hover-review/主动技能抽牌数量悬浮.png'});
 }finally{await releaseSourceSession(context)}
});

test('多人连续操作长日志',async({page,context,baseURL,browser})=>{
 test.setTimeout(240000);await startSourceSession(context,baseURL!);
 const peerContexts: import('@playwright/test').BrowserContext[]=[];
 try {
  await initContext(context,{skipImageGate:false});await page.setViewportSize({width:1366,height:768});
  const game=await openFateRepresentativeBoard(page,context,state=>{
   prepare(state,'outpost',false); const p=state.core.players['0'];p.mana=4;p.commandSpells=3;
   state.core.battlefield.miyama.playerIds=[];state.core.battlefield.shinto.playerIds=['1'];state.core.battlefield.workshop.playerIds=['2'];
  },3);
  const peerPages=new Map<string,import('@playwright/test').Page>();
  await page.getByRole('button',{name:'发动战略部署',exact:true}).click();
  await page.getByRole('button',{name:'发动调查',exact:true}).click();await page.locator('[data-tutorial-id="fate-player-1"] .fd-runtime-avatar').click();
  await page.getByTestId('fate-investigation-choice').locator('.fd-investigation-card > button:first-child').first().click();
  await page.getByTestId('fate-domination-location-workshop').click();await expect.poll(async()=>(await game.read()).core.players['0'].locationId).toBe('workshop');
  await page.getByTestId('fate-domination-primary-action').click();
  for(const id of ['1','2']){
   await expect.poll(async()=>(await game.read()).core.currentPlayerId).toBe(id);
   const peer=await browser.newContext({viewport:{width:1366,height:768}});peerContexts.push(peer);await initContext(peer,{skipImageGate:false});
   const url=await game.seedPeerContext(peer,id);const pp=await peer.newPage();peerPages.set(id,pp);await pp.goto(url,{waitUntil:'domcontentloaded'});await expect(pp.getByTestId('fate-domination-board')).toBeVisible({timeout:45000});
   await pp.getByTestId('fate-domination-primary-action').click();
  }
  await expect.poll(async()=>(await game.read()).core.phase).toBe('action');await expect.poll(async()=>(await game.read()).core.currentPlayerId).toBe('0');
  const castSpell=async(p:import('@playwright/test').Page,name:string)=>{
   await p.getByRole('button',{name:'使用令咒',exact:true}).click();await p.getByRole('button',{name,exact:false}).click();await p.getByRole('button',{name:'确认使用'}).click();
  };
  await page.getByRole('button',{name:'从魔术工房开始常规移动'}).click();await clickMapControl(page,page.getByTestId('fate-domination-location-miyama'));
  await expect.poll(async()=>(await game.read()).core.players['0'].locationId).toBe('miyama');
  await castSpell(page,'恢复魔力');await castSpell(page,'强化战斗');
  await page.getByRole('button',{name:'使用令咒',exact:true}).click();await page.getByRole('button',{name:'令咒移动',exact:false}).click();await clickMapControl(page,page.getByTestId('fate-domination-location-workshop'));
  await expect.poll(async()=>(await game.read()).core.players['0'].locationId).toBe('workshop');
  const attack=async(p:import('@playwright/test').Page,id:string)=>{
   const cards=(await game.read()).core.players[id].hand.slice(0,2);
   for(const card of cards)await p.locator(`button[data-card-zone="hand"][data-card-id="${card.id}"]`).click({position:{x:12,y:60}});
   const primary=p.getByTestId('fate-domination-primary-action');await expect(primary).toHaveText('确认攻击');await primary.click();await expect(primary).toHaveText('结束行动');
  };
  await attack(page,'0');await page.getByTestId('fate-domination-primary-action').click();
  await expect.poll(async()=>(await game.read()).core.currentPlayerId).toBe('1');
  for(const id of ['1','2']){
   const pp=peerPages.get(id)!;
   await castSpell(pp,'强化战斗');await attack(pp,id);
   if(id==='1'){await pp.getByTestId('fate-domination-primary-action').click();await expect.poll(async()=>(await game.read()).core.currentPlayerId).toBe('2');}
  }
  const log=page.locator('button[data-fab-id="action-log"]');if(!await log.isVisible())await page.getByTestId('fab-menu').locator('button').first().click();await log.click();
  const panel=page.getByTestId('fab-panel-action-log');await expect.poll(async()=>await panel.locator('[data-testid="hud-action-log-row"]').count()).toBeGreaterThanOrEqual(15);
  await page.screenshot({path:'temp/fate-log-hover-review/多人连续操作长日志.png'});
  await panel.hover();await page.mouse.wheel(0,1200);await page.screenshot({path:'temp/fate-log-hover-review/长日志滚动到前哨.png'});
 } finally {for(const peer of peerContexts)await peer.close();await releaseSourceSession(context)}
});
test('令咒强化战斗数值悬浮',async({page,context,baseURL})=>{
 test.setTimeout(120000);await startSourceSession(context,baseURL!);try{
 await initContext(context,{skipImageGate:false});await page.setViewportSize({width:1366,height:768});
 const game=await openFateRepresentativeBoard(page,context,state=>{prepare(state,'action',true)},3);
 const before=(await game.read()).core.players['0'].commandSpells;
 await page.getByRole('button',{name:'使用令咒',exact:true}).click();
 await page.getByRole('button',{name:'强化战斗',exact:false}).click();await page.getByRole('button',{name:'确认使用'}).click();
 await expect.poll(async()=>(await game.read()).core.players['0'].commandSpells).toBe(before-1);
 const log=page.locator('button[data-fab-id="action-log"]');if(!await log.isVisible())await page.getByTestId('fab-menu').locator('button').first().click();await log.click();
 const panel=page.getByTestId('fab-panel-action-log');await expect(panel).toContainText('获胜时战果');
 const values=panel.getByRole('button',{name:'2',exact:true});await expect(values).toHaveCount(2);
 await values.first().hover();await expect(page.getByText('令咒战力加成',{exact:true})).toBeVisible();await page.screenshot({path:'temp/fate-log-hover-review/令咒战力悬浮.png'});
 await values.last().hover();await expect(page.getByText('获胜时令咒战果加成',{exact:true})).toBeVisible();await page.screenshot({path:'temp/fate-log-hover-review/令咒战果悬浮.png'});
 }finally{await releaseSourceSession(context)}
});
test('主动技能选择日志',async({page,context,baseURL})=>{
 test.setTimeout(120000); await startSourceSession(context,baseURL!);
 try {
 await initContext(context,{skipImageGate:false});await page.setViewportSize({width:1366,height:768});
 const match=await openFateRepresentativeBoard(page,context,({core})=>{
  core.phase='action';core.round=3;core.currentPlayerId='0';core.turnOrder=['0','1','2'];core.currentTurnIndex=0;
  core.situation=FATE_SITUATIONS.find(item=>item.id==='sit1')!;
  const p=core.players['0'];const master=FATE_MASTER_BY_ID.m_ryuunosuke,servant=FATE_SERVANT_BY_ID['servant-saber'];
  const deck=createFateAttackDeck('0',servant.id);
  Object.assign(p,{masterId:master.id,servantId:servant.id,locationId:'miyama',deploymentSlot:0,mana:4,hand:deck.splice(0,3),deck,skills:[...master.skills!,...servant.skillCards!].map((skill,index)=>({...skill,id:`${skill.id}:${index}`}))});
  p.activeSkills=[p.skills.find(skill=>skill.isMasterSkill&&skill.id.startsWith('s2:'))!.id];
  core.battlefield.miyama.playerIds=['0'];core.battlefield.shinto.playerIds=[];core.battlefield.workshop.playerIds=[];core.battlefield.recon.playerIds=[];
 });
 await page.getByRole('button',{name:'发动死之艺术'}).click();await page.getByRole('button',{name:'获得 2 点战果'}).click();
 await expect.poll(async()=>(await match.read()).core.players['0'].victoryPoints).toBe(2);
 const log=page.locator('button[data-fab-id="action-log"]');if(!await log.isVisible())await page.getByTestId('fab-menu').locator('button').first().click();await log.click();
 const panel=page.getByTestId('fab-panel-action-log');await expect(panel).toContainText('死之艺术');
 await page.screenshot({path:'temp/fate-log-hover-review/主动技能选择日志.png'});
 await panel.getByTestId('card-preview-tooltip-anchor').first().hover(); await expect(page.getByTestId('card-preview-tooltip')).toBeVisible();
 await page.screenshot({path:'temp/fate-log-hover-review/技能卡悬浮.png'});
 await panel.getByRole('button',{name:'2',exact:true}).hover();await expect(page.getByText('死之艺术',{exact:true}).last()).toBeVisible();
 await page.screenshot({path:'temp/fate-log-hover-review/技能数值悬浮.png'});
 }finally{await releaseSourceSession(context)}
});

test('普通移动及令咒移动日志',async({page,context,baseURL})=>{
 test.setTimeout(120000);await startSourceSession(context,baseURL!);
 try {
 await initContext(context,{skipImageGate:false});await page.setViewportSize({width:1366,height:768});
 const game=await openFateRepresentativeBoard(page,context,state=>{
  prepare(state,'action',true); const p=state.core.players['0'];p.locationId='workshop';p.mana=8;
  state.core.battlefield.miyama.playerIds=[];state.core.battlefield.workshop.playerIds=['0'];
 },3);
 await page.getByRole('button',{name:'从魔术工房开始常规移动'}).click();
 await clickMapControl(page,page.getByTestId('fate-domination-location-miyama'));
 await expect.poll(async()=>(await game.read()).core.players['0'].locationId).toBe('miyama');
 await page.getByRole('button',{name:'使用令咒',exact:true}).click();await page.getByRole('button',{name:'令咒移动',exact:false}).click();
 await clickMapControl(page,page.getByTestId('fate-domination-location-workshop'));
 await expect.poll(async()=>(await game.read()).core.players['0'].locationId).toBe('workshop');
 const log=page.locator('button[data-fab-id="action-log"]');if(!await log.isVisible())await page.getByTestId('fab-menu').locator('button').first().click();await log.click();
 const panel=page.getByTestId('fab-panel-action-log');await expect(panel).toContainText('移动');await expect(panel).toContainText('令咒');
 await page.screenshot({path:'temp/fate-log-hover-review/普通移动和令咒移动.png'});
 }finally{await releaseSourceSession(context)}
});

test('暗置出牌日志保护隐藏牌',async({page,context,baseURL})=>{
 test.setTimeout(120000);await startSourceSession(context,baseURL!);
 try {
 await initContext(context,{skipImageGate:false});await page.setViewportSize({width:1366,height:768});
 const game=await openFateRepresentativeBoard(page,context,state=>{prepare(state,'action',true);state.core.currentPlayerId='0';state.core.currentTurnIndex=0;},3);
 const cards=(await game.read()).core.players['0'].hand.slice(0,2);
 await page.locator(`button[data-card-zone="hand"][data-card-id="${cards[0].id}"]`).click({position:{x:12,y:60}});
 await page.getByRole('button',{name:'暗置选牌',exact:true}).click();
 await page.locator(`button[data-card-zone="hand"][data-card-id="${cards[1].id}"]`).click({position:{x:12,y:60}});
 const primary=page.getByTestId('fate-domination-primary-action');await expect(primary).toHaveText('确认攻击');await primary.click();
 const log=page.locator('button[data-fab-id="action-log"]');if(!await log.isVisible())await page.getByTestId('fab-menu').locator('button').first().click();await log.click();
 const panel=page.getByTestId('fab-panel-action-log');await expect(panel).toContainText('暗置');await page.screenshot({path:'temp/fate-log-hover-review/明置与暗置出牌.png'});
 }finally{await releaseSourceSession(context)}
});

function prepareMedusaRiding({ core }: FateState, riderMasterId = 'm_shinji') {
    core.phase = 'action';
    core.round = 4;
    core.turnOrder = ['0', '1', '2'];
    core.currentPlayerId = '0';
    core.currentTurnIndex = 0;
    core.situation = FATE_SITUATIONS.find(situation => situation.id === 'sit1')!;
    core.currentEvents = { miyama: [], shinto: [] };
    core.battlefield.miyama.eventCards = [];
    core.battlefield.shinto.eventCards = [];
    const seats = [
        ['0', riderMasterId, 'servant-medusa', 'miyama'],
        ['1', 'm_waver', 'servant-rider', 'shinto'],
        ['2', 'm_shirou_emiya', 'servant-saber', 'workshop'],
    ] as const;
    for (const [id, masterId, servantId, locationId] of seats) {
        const master = FATE_MASTER_BY_ID[masterId];
        const servant = FATE_SERVANT_BY_ID[servantId];
        const pool = createFateAttackDeck(id, servantId);
        const hand = id === '0' ? ['cardB1', 'cardSurveil', 'cardQ2', 'cardA2', 'cardPreparation'].map(definitionId => {
            const index = pool.findIndex(card => card.definitionId === definitionId);
            expect(index, definitionId).toBeGreaterThanOrEqual(0);
            return pool.splice(index, 1)[0];
        }) : pool.splice(0, 3);
        Object.assign(core.players[id], {
            masterId, servantId, locationId, deploymentSlot: 0, hand, deck: pool,
            mana: id === '0' ? 9 : master.initMana ?? 4,
            skills: [...(master.skills ?? []), ...(servant.skillCards ?? [])]
                .map((skill, index) => ({ ...skill, id: `${skill.id ?? skill.name}:${index}` })),
        });
        core.battlefield[locationId].playerIds = [id];
    }
}


test('骑乘追加多张牌日志',async({page,context,baseURL})=>{
 test.setTimeout(120000);await startSourceSession(context,baseURL!);
 try{
 await initContext(context,{skipImageGate:false});await page.setViewportSize({width:1366,height:768});
 const game=await openFateRepresentativeBoard(page,context,prepareMedusaRiding);
 const cards=(await game.read()).core.players['0'].hand; const hand=(id:string)=>page.locator(`button[data-card-zone="hand"][data-card-id="${id}"]`);
 await page.getByRole('button',{name:'选择 骑乘',exact:true}).click();await hand(cards[0].id).click({position:{x:12,y:60}});
 const primary=page.getByTestId('fate-domination-primary-action');await primary.click();
 await page.getByRole('button',{name:'发动 骑乘',exact:true}).click();
 for(const c of cards.slice(1,4))await hand(c.id).click({position:{x:12,y:60}});
 await primary.click();await expect(primary).toHaveAccessibleName('结束行动');
 const log=page.locator('button[data-fab-id="action-log"]');if(!await log.isVisible())await page.getByTestId('fab-menu').locator('button').first().click();await log.click();
 const panel=page.getByTestId('fab-panel-action-log');await expect(panel).toContainText('骑乘');
 await page.screenshot({path:'temp/fate-log-hover-review/骑乘多张追加.png'});
 await panel.getByTestId('card-preview-tooltip-anchor').first().hover();await expect(page.getByTestId('card-preview-tooltip')).toBeVisible();
 await page.screenshot({path:'temp/fate-log-hover-review/骑乘日志卡牌悬浮.png'});
 }finally{await releaseSourceSession(context)}
});

test('宝石重抽操作日志',async({page,context,baseURL})=>{
 test.setTimeout(120000);await startSourceSession(context,baseURL!);
 try{
 await initContext(context,{skipImageGate:false});await page.setViewportSize({width:1366,height:768});
 const match=await openFateRepresentativeBoard(page,context,({core})=>{
  core.phase='action';core.round=1;core.currentPlayerId='0';core.turnOrder=['0','1','2'];core.currentTurnIndex=0;core.situation=FATE_SITUATIONS.find(x=>x.id==='sit1')!;
  const p=core.players['0'];const master=FATE_MASTER_BY_ID.m_rin, servant=FATE_SERVANT_BY_ID['servant-saber'];const deck=createFateAttackDeck('0',servant.id);
  Object.assign(p,{masterId:master.id,servantId:servant.id,locationId:'miyama',deploymentSlot:0,mana:4,rinGems:10,hand:deck.splice(0,3),deck,skills:[...master.skills!,...servant.skillCards!].map((skill,index)=>({...skill,id:`${skill.id}:${index}`}))});
  core.battlefield.miyama.playerIds=['0'];core.battlefield.shinto.playerIds=[];core.battlefield.workshop.playerIds=[];core.battlefield.recon.playerIds=[];
 });
 await page.getByText('宝石剩余 10').click();await page.getByRole('button',{name:'宝石：弃牌重抽'}).click();
 await page.getByTestId('fate-domination-hand').locator('button[aria-pressed]').first().click();await page.getByTestId('fate-hand-choice-actions').getByRole('button',{name:'确认'}).click();
 await expect.poll(async()=>(await match.read()).core.players['0'].rinGems).toBe(9);
 const log=page.locator('button[data-fab-id="action-log"]');if(!await log.isVisible())await page.getByTestId('fab-menu').locator('button').first().click();await log.click();
 const panel=page.getByTestId('fab-panel-action-log');await expect(panel).toContainText('宝石');await page.screenshot({path:'temp/fate-log-hover-review/宝石重抽.png'});
 await panel.getByTestId('card-preview-tooltip-anchor').first().hover();await expect(page.getByTestId('card-preview-tooltip')).toBeVisible();await page.screenshot({path:'temp/fate-log-hover-review/宝石卡悬浮.png'});
 }finally{await releaseSourceSession(context)}
});

test('魔导书多步选择日志',async({page,context,baseURL})=>{
 test.setTimeout(120000);await startSourceSession(context,baseURL!);
 try{
 await initContext(context,{skipImageGate:false});await page.setViewportSize({width:1366,height:768});
 const match=await openFateRepresentativeBoard(page,context,({core})=>{
  core.phase='action';core.round=3;core.currentPlayerId='0';core.turnOrder=['1','0','2'];core.currentTurnIndex=1;core.situation=FATE_SITUATIONS.find(x=>x.id==='sit1')!;
  const p=core.players['0'];const master=FATE_MASTER_BY_ID.m_tokiomi,servant=FATE_SERVANT_BY_ID['servant-saber'];const deck=createFateAttackDeck('0',servant.id);
  Object.assign(p,{masterId:master.id,servantId:servant.id,locationId:'miyama',deploymentSlot:0,mana:4,hand:deck.splice(0,3),deck,skills:[...master.skills!,...servant.skillCards!].map((skill,index)=>({...skill,id:`${skill.id}:${index}`}))});
  core.battlefield.miyama.playerIds=['0'];core.battlefield.shinto.playerIds=[];core.battlefield.workshop.playerIds=[];core.battlefield.recon.playerIds=[];
 });
 await page.getByTestId('fate-tokiomi-items').locator('summary').click();await page.getByRole('button',{name:'魔导书',exact:true}).click();
 const cards=page.getByTestId('fate-domination-hand').locator('button[aria-pressed]');await cards.nth(0).click();await cards.nth(1).click();
 await page.getByTestId('fate-hand-choice-actions').getByRole('button',{name:'确认'}).click();
 const dialog=page.getByTestId('fate-grimoire-choice');await expect(dialog).toBeVisible();await dialog.locator('button[aria-pressed]').first().click();await dialog.getByRole('button',{name:'确认'}).click();
 await expect(dialog).toBeHidden();await page.getByTestId('fate-domination-hand').locator('button[aria-pressed]').first().click();await page.getByTestId('fate-hand-choice-actions').getByRole('button',{name:'确认'}).click();
 await expect.poll(async()=>(await match.read()).core.players['0'].hand.length).toBe(1);
 const log=page.locator('button[data-fab-id="action-log"]');if(!await log.isVisible())await page.getByTestId('fab-menu').locator('button').first().click();await log.click();
 const panel=page.getByTestId('fab-panel-action-log');await expect(panel).toContainText('魔导书');await page.screenshot({path:'temp/fate-log-hover-review/魔导书多步选择.png'});
 }finally{await releaseSourceSession(context)}
});

function prepareIskandarArmy({ core }: FateState) {
    core.phase = 'action';
    core.round = 4;
    core.turnOrder = ['0', '1', '2'];
    core.currentPlayerId = '0';
    core.currentTurnIndex = 0;
    core.situation = FATE_SITUATIONS.find(situation => situation.id === 'sit1')!;
    core.currentEvents = { miyama: [], shinto: [] };
    core.battlefield.miyama.eventCards = [];
    core.battlefield.shinto.eventCards = [];

    const seats = [
        ['0', 'm_waver', 'servant-rider', 'miyama'],
        ['1', 'm_kirei', 'servant-cu-chulainn', 'shinto'],
        ['2', 'm_shirou_emiya', 'servant-saber', 'workshop'],
    ] as const;
    for (const [id, masterId, servantId, locationId] of seats) {
        const master = FATE_MASTER_BY_ID[masterId];
        const servant = FATE_SERVANT_BY_ID[servantId];
        const deck = createFateAttackDeck(id, servantId);
        const hand = deck.splice(0, id === '0' ? 2 : 3);
        const skills = [...(master.skills ?? []), ...(servant.skillCards ?? [])]
            .map((skill, index) => ({ ...skill, id: `${skill.id ?? skill.name}:${index}` }));
        const armySkill = skills.find(skill => skill.id.startsWith('sc_iskandar_np:'));
        Object.assign(core.players[id], {
            masterId,
            servantId,
            locationId,
            deploymentSlot: 0,
            mana: id === '0' ? 6 : master.initMana ?? 4,
            hand,
            deck,
            skills,
            activeSkills: id === '0' && armySkill ? [armySkill.id] : [],
            activeAttackIds: id === '0' ? [hand[0].id] : [],
            normalAttackPlayed: id === '0',
            isRevealed: id === '0',
        });
        core.battlefield[locationId].playerIds = [id];
    }
}


function prepareOriginBattle({ core }: FateState, masterId: string) {
    core.phase = 'battle'; core.round = 3; core.currentPlayerId = '0'; core.turnOrder = ['0', '1', '2']; core.currentTurnIndex = 0;
    core.situation = FATE_SITUATIONS.find(item => item.id === 'sit1')!;
    const miyamaEvent = FATE_EVENTS.find(item => item.id === 'fuyuki_E3')!;
    const shintoEvent = FATE_EVENTS.find(item => item.id === 'fuyuki_E4')!;
    const events = [...core.eventDeck, ...core.currentEvents.miyama, ...core.currentEvents.shinto];
    core.eventDeck = [...new Map(events.filter(item => item.id !== miyamaEvent.id && item.id !== shintoEvent.id).map(item => [item.id, item])).values()];
    core.miyamaEvent = miyamaEvent; core.shintoEvent = shintoEvent; core.shintoEventFaceDown = false;
    core.currentEvents = { miyama: [miyamaEvent], shinto: [shintoEvent] };
    core.battlefield.miyama.eventCards = [miyamaEvent]; core.battlefield.shinto.eventCards = [shintoEvent];
    const player = core.players['0'];
    const master = FATE_MASTER_BY_ID[masterId], servant = FATE_SERVANT_BY_ID['servant-saber'];
    const deck = createFateAttackDeck('0', servant.id);
    Object.assign(player, { masterId: master.id, servantId: servant.id, locationId: 'miyama', deploymentSlot: 0,
        mana: 7, hand: deck.splice(0, 3), deck, skills: [...master.skills!, ...servant.skillCards!].map((skill, index) => ({ ...skill, id: `${skill.id}:${index}` })) });
    core.battlefield.miyama.playerIds = ['0']; core.battlefield.shinto.playerIds = [];
    core.battlefield.workshop.playerIds = []; core.battlefield.recon.playerIds = [];
}


test('王之军势选择日志',async({page,context,baseURL})=>{
 test.setTimeout(120000);await startSourceSession(context,baseURL!);try{
 await initContext(context,{skipImageGate:false});await page.setViewportSize({width:1366,height:768});
 const game=await openFateRepresentativeBoard(page,context,prepareIskandarArmy);
 await page.getByRole('button',{name:'发动 王之军势',exact:true}).click();const dialog=page.getByTestId('fate-army-choice');
 await dialog.getByRole('button',{name:'增加 追击'}).nth(1).click();await dialog.getByTestId('fate-army-confirm').click();
 await expect.poll(async()=>(await game.read()).core.players['0'].temporaryAttackIds?.length??0).toBe(5);
 const log=page.locator('button[data-fab-id="action-log"]');if(!await log.isVisible())await page.getByTestId('fab-menu').locator('button').first().click();await log.click();
 const panel=page.getByTestId('fab-panel-action-log');await expect(panel).toContainText('王之军势');await page.screenshot({path:'temp/fate-log-hover-review/王之军势选择.png'});
 await panel.getByTestId('card-preview-tooltip-anchor').first().hover();await expect(page.getByTestId('card-preview-tooltip')).toBeVisible();
 await page.screenshot({path:'temp/fate-log-hover-review/王之军势技能悬浮.png'});
 }finally{await releaseSourceSession(context)}
});
test('起源弹数值日志',async({page,context,baseURL})=>{
 test.setTimeout(120000);await startSourceSession(context,baseURL!);try{
 await initContext(context,{skipImageGate:false});await page.setViewportSize({width:1366,height:768});
 const game=await openFateRepresentativeBoard(page,context,state=>{prepareOriginBattle(state,'m_kiritsugu');const p=state.core.players['0'];
  p.hand=[{id:'0:origin-e2e',definitionId:'Card_Origin'}];p.activeAttackIds=['0:origin-e2e'];state.core.players['1'].locationId='miyama';state.core.players['1'].deploymentSlot=1;state.core.players['1'].mana=5;state.core.battlefield.miyama.playerIds=['0','1'];});
 await page.getByRole('button',{name:'发动 起源弹'}).click();await page.getByRole('button',{name:'调查 对手 1'}).first().click();
 await expect.poll(async()=>(await game.read()).core.players['1'].mana).toBeLessThan(5);
 const log=page.locator('button[data-fab-id="action-log"]');if(!await log.isVisible())await page.getByTestId('fab-menu').locator('button').first().click();await log.click();
 const panel=page.getByTestId('fab-panel-action-log');await expect(panel).toContainText('起源弹');await page.screenshot({path:'temp/fate-log-hover-review/起源弹操作.png'});
 const anchor=panel.getByRole('button').filter({hasText:/^\d+$/}).last();await anchor.hover();await expect(page.getByText('失去的魔力 × 2',{exact:true})).toBeVisible();
 await page.screenshot({path:'temp/fate-log-hover-review/起源弹数值悬浮.png'});
 }finally{await releaseSourceSession(context)}
});

test('调查选择日志不暴露手牌',async({page,context,baseURL})=>{
 test.setTimeout(120000);await startSourceSession(context,baseURL!);try{
 await initContext(context,{skipImageGate:false});await page.setViewportSize({width:1366,height:768});
 const game=await openFateRepresentativeBoard(page,context,state=>{prepare(state,'outpost',false);state.core.currentPlayerId='0';state.core.currentTurnIndex=0;},3);
 await page.getByRole('button',{name:'发动调查',exact:true}).click();await page.locator('[data-tutorial-id="fate-player-1"] .fd-runtime-avatar').click();
 const choice=page.getByTestId('fate-investigation-choice');await expect(choice).toBeVisible();await choice.locator('.fd-investigation-card > button:first-child').first().click();
 await expect.poll(async()=>(await game.read()).core.players['0'].investigationBlockedRound).toBe(5);
 const log=page.locator('button[data-fab-id="action-log"]');if(!await log.isVisible())await page.getByTestId('fab-menu').locator('button').first().click();await log.click();
 const panel=page.getByTestId('fab-panel-action-log');await expect(panel).toContainText('调查');await page.screenshot({path:'temp/fate-log-hover-review/调查操作与保密.png'});
 await panel.getByRole('button',{name:'1',exact:true}).hover();await expect(page.getByText('放回牌库的手牌数量',{exact:true})).toBeVisible();await page.screenshot({path:'temp/fate-log-hover-review/调查数量悬浮.png'});
 }finally{await releaseSourceSession(context)}
});

test('神威车轮换事件日志',async({page,context,baseURL})=>{
 test.setTimeout(120000);await startSourceSession(context,baseURL!);try{
 await initContext(context,{skipImageGate:false});await page.setViewportSize({width:1366,height:768});
 const game=await openFateRepresentativeBoard(page,context,state=>{
  prepareIskandarArmy(state); const core=state.core,p=core.players['0'];const skill=p.skills.find(x=>x.id.startsWith('sc_iskandar_2:'))!;
  p.activeSkills=[skill.id];const event=FATE_EVENTS.find(x=>x.id==='fuyuki_E3')!;
  core.currentEvents.miyama=[event];core.battlefield.miyama.eventCards=[event];core.miyamaEvent=event;core.eventDeck=core.eventDeck.filter(x=>x.id!==event.id);
 });
 await page.getByRole('button',{name:'发动 神威车轮',exact:true}).click();await clickMapControl(page,page.locator('.fd-runtime-map-card-hit.is-chariot-target').first());
 const choice=page.getByTestId('fate-chariot-choice');await expect(choice).toBeVisible();await choice.getByRole('button',{name:/^选择事件 /}).first().click();
 await expect(choice).toBeHidden();const log=page.locator('button[data-fab-id="action-log"]');if(!await log.isVisible())await page.getByTestId('fab-menu').locator('button').first().click();await log.click();
 const panel=page.getByTestId('fab-panel-action-log');await expect(panel).toContainText('神威车轮');await page.screenshot({path:'temp/fate-log-hover-review/神威车轮换事件.png'});
 await panel.getByTestId('card-preview-tooltip-anchor').last().hover();await expect(page.getByTestId('card-preview-tooltip')).toBeVisible();
 await page.screenshot({path:'temp/fate-log-hover-review/更换事件牌悬浮.png'});
 }finally{await releaseSourceSession(context)}
});

test('创造者投入数值日志',async({page,context,baseURL})=>{
 test.setTimeout(120000);await startSourceSession(context,baseURL!);try{
 await initContext(context,{skipImageGate:false});await page.setViewportSize({width:1366,height:768});
 const game=await openFateRepresentativeBoard(page,context,state=>{prepare(state,'action',true);const p=state.core.players['0'];const m=FATE_MASTER_BY_ID.m_zouken;const servant=FATE_SERVANT_BY_ID[p.servantId];
 p.masterId=m.id;p.mana=10;p.skills=[...m.skills!,...servant.skillCards!].map((skill,index)=>({...skill,id:`${skill.id}:${index}`}));},3);
 await page.getByRole('button',{name:'发动创造者'}).click();const dialog=page.getByRole('dialog',{name:'创造者：选择投入'});await expect(dialog).toBeVisible();
 await dialog.getByRole('button',{name:'花费 4 魔力，获得 2 威力与胜利战果'}).click();await expect.poll(async()=>(await game.read()).core.players['0'].mana).toBe(6);
 const log=page.locator('button[data-fab-id="action-log"]');if(!await log.isVisible())await page.getByTestId('fab-menu').locator('button').first().click();await log.click();
 const panel=page.getByTestId('fab-panel-action-log');await expect(panel).toContainText('创造者');await page.screenshot({path:'temp/fate-log-hover-review/创造者数值操作.png'});
 await panel.getByRole('button',{name:'4',exact:true}).hover();await expect(page.getByText('实际消耗魔力',{exact:true})).toBeVisible();await page.screenshot({path:'temp/fate-log-hover-review/创造者消耗悬浮.png'});
 }finally{await releaseSourceSession(context)}
});

test('黑泥准备选择操作日志',async({page,context,baseURL})=>{
 test.setTimeout(120000);await startSourceSession(context,baseURL!);try{
 await initContext(context,{skipImageGate:false});await page.setViewportSize({width:1366,height:768});
 const game=await openFateRepresentativeBoard(page,context,state=>{prepare(state,'action',true);const p=state.core.players['0'];const m=FATE_MASTER_BY_ID.m_sakura;const servant=FATE_SERVANT_BY_ID[p.servantId];
  state.core.phase='preparation';state.core.round=2;p.masterId=m.id;p.blackMudActive=true;p.mana=4;p.skills=[...m.skills!,...servant.skillCards!].map((skill,index)=>({...skill,id:`${skill.id}:${index}`}));},3);
 await page.getByTestId('fate-domination-primary-action').click();const dialog=page.getByRole('dialog',{name:'黑泥'});await expect(dialog).toBeVisible();await dialog.getByRole('button',{name:'花费 2 魔力，获得 2 战果'}).click();
 await expect.poll(async()=>(await game.read()).core.players['0'].mana).toBe(2);
 const log=page.locator('button[data-fab-id="action-log"]');if(!await log.isVisible())await page.getByTestId('fab-menu').locator('button').first().click();await log.click();
 const panel=page.getByTestId('fab-panel-action-log');await expect(panel).toContainText('黑泥');await page.screenshot({path:'temp/fate-log-hover-review/黑泥选择.png'});
 }finally{await releaseSourceSession(context)}
});

test('刻印虫选择目标和数值',async({page,context,baseURL})=>{
 test.setTimeout(120000);await startSourceSession(context,baseURL!);try{
 await initContext(context,{skipImageGate:false});await page.setViewportSize({width:1366,height:768});
 const game=await openFateRepresentativeBoard(page,context,state=>{const output=execFileSync(process.execPath,['--import','tsx','e2e/fate-domination/fixtures/create-master-drain.ts'],{input:JSON.stringify(state),encoding:'utf8'});Object.assign(state,JSON.parse(output));});
 await page.getByRole('button',{name:'选择 对手 2 吸取魔力'}).click();await page.getByTestId('fate-drain-choice').getByRole('button',{name:'2 点'}).click();
 await expect.poll(async()=>(await game.read()).sys.interaction.current?.id).toBeUndefined();
 const log=page.locator('button[data-fab-id="action-log"]');if(!await log.isVisible())await page.getByTestId('fab-menu').locator('button').first().click();await log.click();
 const panel=page.getByTestId('fab-panel-action-log');await expect(panel).toContainText('刻印虫');await page.screenshot({path:'temp/fate-log-hover-review/刻印虫选择.png'});
 }finally{await releaseSourceSession(context)}
});
test('固有时制御暗置操作日志',async({page,context,baseURL})=>{
 test.setTimeout(120000);await startSourceSession(context,baseURL!);try{
 await initContext(context,{skipImageGate:false});await page.setViewportSize({width:1366,height:768});
 const game=await openFateRepresentativeBoard(page,context,state=>{prepare(state,'action',true);const p=state.core.players['0'];const m=FATE_MASTER_BY_ID.m_kiritsugu;const servant=FATE_SERVANT_BY_ID[p.servantId];
 p.masterId=m.id;p.mana=10;p.hand[0]={id:'0:origin-e2e',definitionId:'Card_Origin'};p.skills=[...m.skills!,...servant.skillCards!].map((skill,index)=>({...skill,id:`${skill.id}:${index}`}));},3);
 await page.getByRole('button',{name:'发动固有时制御'}).click();await page.locator('[data-card-id="0:origin-e2e"][data-card-zone="hand"]').click();
 await expect.poll(async()=>(await game.read()).core.players['0'].faceDownAttackIds).toContain('0:origin-e2e');
 const log=page.locator('button[data-fab-id="action-log"]');if(!await log.isVisible())await page.getByTestId('fab-menu').locator('button').first().click();await log.click();
 const panel=page.getByTestId('fab-panel-action-log');await expect(panel).toContainText('暗置');await page.screenshot({path:'temp/fate-log-hover-review/固有时制御暗置.png'});
 }finally{await releaseSourceSession(context)}
});

test('四倍速翻开起源弹日志',async({page,context,baseURL})=>{
 test.setTimeout(120000);await startSourceSession(context,baseURL!);try{
 await initContext(context,{skipImageGate:false});await page.setViewportSize({width:1366,height:768});
 const game=await openFateRepresentativeBoard(page,context,state=>{prepare(state,'action',true);const p=state.core.players['0'];const m=FATE_MASTER_BY_ID.m_kiritsugu;const servant=FATE_SERVANT_BY_ID[p.servantId];
 state.core.phase='battle';p.masterId=m.id;p.mana=10;p.hand=[{id:'0:origin-e2e',definitionId:'Card_Origin'},{id:'0:basic-e2e',definitionId:'cardB1'}];p.activeAttackIds=['0:origin-e2e','0:basic-e2e'];p.faceDownAttackIds=['0:origin-e2e'];p.skills=[...m.skills!,...servant.skillCards!].map((skill,index)=>({...skill,id:`${skill.id}:${index}`}));},3);
 await page.getByRole('button',{name:'发动四倍速'}).click();await page.getByTestId('fate-played-cards').locator('[data-card-id="0:basic-e2e"]').click();
 await expect.poll(async()=>(await game.read()).core.players['0'].faceDownAttackIds).not.toContain('0:origin-e2e');
 const log=page.locator('button[data-fab-id="action-log"]');if(!await log.isVisible())await page.getByTestId('fab-menu').locator('button').first().click();await log.click();
 const panel=page.getByTestId('fab-panel-action-log');await expect(panel).toContainText('起源弹');await page.screenshot({path:'temp/fate-log-hover-review/四倍速翻牌.png'});
 }finally{await releaseSourceSession(context)}
});
test('放置场地攻击牌日志',async({page,context,baseURL})=>{
 test.setTimeout(120000);await startSourceSession(context,baseURL!);try{
 await initContext(context,{skipImageGate:false});await page.setViewportSize({width:1366,height:768});
 const game=await openFateRepresentativeBoard(page,context,state=>{
  prepare(state,'action',true);const g=state.core.players['0'];g.servantId='servant-gilles';g.skills=FATE_SERVANT_BY_ID['servant-gilles'].skillCards!.map((skill,i)=>({...skill,id:`${skill.id}:${i}`}));
  const skillId=g.skills.find(skill=>skill.id.startsWith('sc_gilles_np:'))!.id;g.activeSkills=[skillId];
  const id=`fate:field-attack:${state.core.round}:0:${skillId}`,frameId='fate:field-attack:frame:log-review';const field={playerId:'0',skillId,locationId:'miyama' as const,round:state.core.round,frameId};
  state.sys.resolution={activeFrameId:frameId,frames:[{id:frameId,kind:'fate:field-attack',ownerToken:frameId,ordering:'explicit',status:'blocked',phase:'action',phaseGate:'block-advance-when-blocked',metadata:field,blockedBy:{type:'interaction',id}}]};
  state.sys.interaction.current={id,kind:'simple-choice',playerId:'0',data:{sourceId:'fate:field-attack',field,options:[{id:'place',label:'放置在战场',value:'place'},{id:'close',label:'关闭此牌',value:'close'}]}} as unknown as NonNullable<FateState['sys']['interaction']['current']>;
 },4);
 await clickMapControl(page,page.getByTestId('fate-domination-field-place-miyama'));await expect.poll(async()=>(await game.read()).sys.interaction.current).toBeUndefined();
 const log=page.locator('button[data-fab-id="action-log"]');if(!await log.isVisible())await page.getByTestId('fab-menu').locator('button').first().click();await log.click();
 const panel=page.getByTestId('fab-panel-action-log');await expect(panel).toContainText('战场');await page.screenshot({path:'temp/fate-log-hover-review/场地攻击牌放置.png'});
 }finally{await releaseSourceSession(context)}
});
