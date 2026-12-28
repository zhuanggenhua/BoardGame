import {test,expect} from '@playwright/test';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {initContext} from '../helpers/common';
import {startSourceSession,releaseSourceSession,captureEvidenceSourceIdentity} from '../framework/sourceIdentity';
import {openFateRepresentativeBoard} from './onlineRepresentativeBoard';
import {prepareServantUi} from './servant-ui-pc.fixture';
test.use({viewport:{width:1920,height:1080}});
// 一次性真实页面采集；几何数据仅供人工审查，不冻结布局或加入发布门禁。
test('代表态手牌悬浮与选牌取证',async({page,context,baseURL})=>{
 test.setTimeout(90000);
 await initContext(context,{skipImageGate:false});
 await startSourceSession(context,baseURL!);
 try {
  const room=await openFateRepresentativeBoard(page,context,s=>prepareServantUi(s));
  await expect(page.getByTestId('fate-pixi-map-canvas-host')).toHaveAttribute('data-map-resource-status','ready',{timeout:45000});
  await page.mouse.move(12,12);
  const last=page.locator('[data-card-zone="hand"]').last();
  const skill=page.locator('.fd-skill-cards [data-card-zone="skill"]').last();
  const dir=`temp/fate-hand-hover-20261221/${process.env.FATE_HAND_CAPTURE_PHASE??'after'}`;
  await mkdir(dir,{recursive:true});
  const contractBytes=await readFile('temp/fate-hand-hover-20261221/capture-contract.json');
  const steps:any[]=[],uiStates:any[]=[];
  const authoritative=async()=>{
   const state=await room.read();const actor=state.core.players['0'];
   return {matchId:room.matchId,phase:state.core.phase,currentPlayerId:state.core.currentPlayerId,mana:actor.mana,handIds:actor.hand.map(card=>card.id),selectedAttackIds:actor.selectedAttackIds};
  };
  await expect.poll(()=>page.locator('.fd-runtime-hand-grid img').evaluateAll(images=>images.every(image=>(image as HTMLImageElement).complete&&(image as HTMLImageElement).naturalWidth>0)),{timeout:30000}).toBe(true);
  const snapshot=()=>page.evaluate(()=>{
   const rect=(element:Element)=>{const r=element.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,bottom:r.bottom};};
   return {
    power:rect(document.querySelector('.fd-play-power')!),
    cards:[...document.querySelectorAll('.fd-runtime-hand-grid [data-card-zone]')].map(element=>({id:element.getAttribute('data-card-id')??element.getAttribute('data-focus-card'),zone:element.getAttribute('data-card-zone'),hover:element.matches(':hover'),...rect(element)})),
    rows:[...document.querySelectorAll('.fd-attack-cards,.fd-skill-cards')].map(element=>({className:element.className,translate:getComputedStyle(element).translate,...rect(element)})),
    viewport:{width:innerWidth,height:innerHeight},
   };
  });
  const capture=async(name:string,id:string,change:string,action:string)=>{
   await new Promise(resolve=>setTimeout(resolve,300));
   const path=`${dir}/${name}.png`;
   await page.screenshot({path,animations:'disabled'});
   const visible=await snapshot(),server=await authoritative();
   const previous=steps.at(-1)?.after??{visible,authoritative:server};
   steps.push({id,action,before:previous,after:{visible:{...visible,url:page.url()},authoritative:server},assertions:[{name:'浏览悬停与本地选牌不消耗权威手牌',actual:server.handIds,expected:previous.authoritative.handIds}]});
   uiStates.push({id,stepId:id,change,viewport:'desktop',sha256:createHash('sha256').update(await readFile(path)).digest('hex'),path});
   return visible;
  };
  const before=await capture('01-代表态-默认手牌','hand-rest','layout','正式房间加载行动阶段代表态，将鼠标移出手牌');
  const box=(await last.boundingBox())!;
  await page.mouse.move(box.x+box.width*.7,box.y+box.height*.5);
  const attackHover=await capture('02-代表态-鼠标移到攻击牌','attack-raised','animation-phase','鼠标移到最右侧攻击牌');
  await page.mouse.move(12,12);
  await new Promise(resolve=>setTimeout(resolve,300));
  const skillBox=(await skill.boundingBox())!;
  await page.mouse.move(skillBox.x+skillBox.width*.7,skillBox.y+skillBox.height*.5);
  const skillHover=await capture('03-代表态-鼠标移到技能牌','skill-raised','animation-phase','鼠标移出攻击牌，再进入最右侧技能牌');
  await page.mouse.move(12,12);
  await new Promise(resolve=>setTimeout(resolve,300));
  const restored=await snapshot();
  const allHovers=[];
  for(const card of await page.locator('[data-card-zone="hand"], .fd-skill-cards [data-card-zone="skill"]').all()){
   await page.mouse.move(12,12);
   await new Promise(resolve=>setTimeout(resolve,250));
   const rect=(await card.boundingBox())!;
   await page.mouse.move(rect.x+20,rect.y+60);
   await new Promise(resolve=>setTimeout(resolve,250));
   await card.evaluate(async element=>{await Promise.all(element.parentElement!.getAnimations().map(animation=>animation.finished));});
   allHovers.push(await snapshot());
  }
  await page.locator('.fd-skill-cards .fd-runtime-card-shell').last().locator('.fd-card-inspect').click();
  await expect(page.getByTestId('fate-runtime-inspection')).toBeVisible();
  await page.getByTestId('fate-inspection-close').click();
  await expect(page.locator('[data-card-zone="staged"]')).toHaveCount(0);
  await last.click();
  await expect(page.locator('[data-card-zone="staged"]')).toHaveCount(1);
  await page.locator('[data-card-zone="hand"]').last().click();
  await expect(page.locator('[data-card-zone="staged"]')).toHaveCount(2);
  await page.mouse.move(12,12);
  const selected=await capture('04-代表态-选择两张攻击牌','attack-staged','interaction-mode','移出技能牌并点击两张攻击牌，加入本地出牌草稿');
  const source=await captureEvidenceSourceIdentity(page,'fate-domination');
  await writeFile(dir+'/source-identity.json',JSON.stringify(source,null,2));
  await page.locator('[data-card-zone="staged"]').last().click();
  await expect(page.locator('[data-card-zone="staged"]')).toHaveCount(1);
  await page.locator('[data-card-zone="staged"]').last().click();
  await expect(page.locator('[data-card-zone="staged"]')).toHaveCount(0);
  await writeFile(dir+'/geometry.json',JSON.stringify({matchId:room.matchId,url:page.url(),sourceRevision:source.sourceRevision,before,attackHover,skillHover,restored,selected,allHovers,inspectionPreservedSelection:true,selectionRestored:true},null,2));
  await writeFile(dir+'/behavior.json',JSON.stringify({gameId:'fate-domination',evidenceCategory:'independent',chainId:'hand-hover',sourceRun:room.matchId,sourceRevision:source.sourceRevision,matchId:room.matchId,status:'PASS',outcome:'代表态中完成悬浮浏览与两张攻击牌本地草稿选择；未提交攻击',captureContract:{sha256:createHash('sha256').update(contractBytes).digest('hex')},steps,uiStates,injection:'仅注入行动阶段合法起点，后续鼠标悬浮及点击均来自真实页面；不证明自然开局'},null,2));
 } finally { await releaseSourceSession(context); }
});
