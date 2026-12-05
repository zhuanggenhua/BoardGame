import {createEvidenceScreenshotRun,promoteEvidenceScreenshotRun} from '../framework/evidenceScreenshots';
import {captureEvidenceSourceIdentity,releaseSourceSession,startSourceSession} from '../framework/sourceIdentity';
import {test,expect,type BrowserContext,type Page} from '@playwright/test';
import {mkdir,unlink,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {buildLocalMatchSnapshotKey} from '../../src/engine/transport/localSession';
import {initContext,attachPageDiagnostics,assertNoFatalFrontendErrors} from '../helpers/common';
import {chooseFateIdentity} from './identitySelection';
import {expectFateHandArtLoaded} from './handVisibility';

test.use({viewport:{width:1920,height:1080}});
const tutorialChainId='fate-tutorial-natural-11-rounds';
const tutorialCaptureContractPath='e2e/fate-domination/tutorial-capture-contract.json';
const backendRequests = new WeakMap<BrowserContext, Set<string>>();
function recordBackendRequests(context:BrowserContext){
 const paths=new Set<string>();backendRequests.set(context,paths);
 context.on('request',request=>{
  if(!['fetch','xhr','websocket'].includes(request.resourceType()))return;
  const url=new URL(request.url());
  if(url.pathname.startsWith('/assets/')||url.pathname.startsWith('/locales/')||url.pathname.startsWith('/__e2e/'))return;
  paths.add(`${request.method()} ${url.origin}${url.pathname}`);
 });
}
test.afterEach(async({context})=>{console.log('[Fate教程实际后端请求]',JSON.stringify([...(backendRequests.get(context)??[])]));await releaseSourceSession(context);});
type State={core:any;sys:any;tutorialContext:any};
async function state(page:Page):Promise<State>{return page.evaluate(()=>{const w=window as any;const s=w.__BG_TEST_HARNESS__.state.get();return {core:s.core,sys:{tutorial:{active:s.sys.tutorial.active,step:s.sys.tutorial.step,aiActions:s.sys.tutorial.aiActions,stepIndex:s.sys.tutorial.stepIndex,selectedBranch:s.sys.tutorial.selectedBranch},undo:{rollbackRevision:s.sys.undo.rollbackRevision},interaction:{current:s.sys.interaction.current},gameover:s.sys.gameover},tutorialContext:w.__BG_TUTORIAL_CONTEXT_DIAGNOSTICS__??null};});}
async function waitStep(page:Page,id:string){await expect.poll(async()=>(await state(page)).sys.tutorial.step?.id,{timeout:20000}).not.toBe(id);}
const quoted=(id:string)=>'[data-card-id='+JSON.stringify(id)+'],[data-focus-card='+JSON.stringify('skill-0-'+id)+']';
const primary=(page:Page)=>page.getByTestId('fate-domination-primary-action');
async function closeInspection(page:Page){
 await page.getByTestId('fate-inspection-card-face').hover();
 const close=page.getByTestId('fate-inspection-close');
 await expect(close).toHaveCSS('opacity','1');
 await close.click();
}
async function clickVisibleMapLocation(page:Page,locationId:string,onMapPan?:()=>Promise<void>){
 const target=page.getByTestId('fate-domination-location-'+locationId);
 await expect(target).toBeVisible();await expect(target).toBeEnabled();
 const findPosition=()=>target.evaluate(element=>{
  const rect=element.getBoundingClientRect();
  const touchOffsets=[[-20,-20],[0,-20],[20,-20],[-20,0],[0,0],[20,0],[-20,20],[0,20],[20,20]] as const;
  // 检查正式地点的整个可见面，不为固定比例采样点改变棋盘构图。
  for(let y=Math.max(22,rect.top+22);y<=Math.min(innerHeight-22,rect.bottom-22);y+=12){
   for(let x=Math.max(22,rect.left+22);x<=Math.min(innerWidth-22,rect.right-22);x+=12){
   if(touchOffsets.every(([dx,dy])=>{
    const hit=document.elementFromPoint(x+dx,y+dy);
    return hit===element||Boolean(hit&&element.contains(hit));
   }))return {x:x-rect.left,y:y-rect.top,viewportX:x,viewportY:y};
   }
  }
  return null;
 });
 let position=await findPosition();
 if(!position){
  // 较大手牌覆盖棋盘下沿时，沿正式地图拖动路径显露地点，不改默认构图。
  const point=await findSafeMapGesturePoint(page,320);
  await page.mouse.move(point.x,point.y);await page.mouse.down();
  await page.mouse.move(point.x,Math.max(24,point.y-280),{steps:20});await page.mouse.up();
  await onMapPan?.();
  position=await findPosition();
 }
 expect(position,`${locationId}地图目标应保留一个未被手牌、牌检视或教程提示遮挡的44px触控区`).not.toBeNull();
 await target.click({position:{x:position!.x,y:position!.y}});
 return {x:position!.viewportX,y:position!.viewportY};
}
async function findSafeMapGesturePoint(page:Page,minY=0){
 const point=await page.evaluate(minY=>{
  const map=document.querySelector<HTMLElement>('.fd-runtime-map');
  const bounds=map?.getBoundingClientRect();
  if(!map||!bounds)return null;
  const tooltip=document.querySelector('[data-testid="tutorial-overlay-card"]')?.getBoundingClientRect();
  const blocked=Array.from(document.querySelectorAll('.fd-runtime-map-card-hit,.fd-runtime-location,.fd-runtime-movement-exit,.fd-runtime-pawn,.fd-runtime-camera-controls,.fd-runtime-top,.fd-runtime-player-rail,.fd-runtime-card,.fd-phase-control,.fd-self-dock'))
   .map(element=>element.getBoundingClientRect()).filter(rect=>rect.width>0&&rect.height>0);
  for(let y=Math.max(bounds.top+32,minY);y<bounds.bottom-32;y+=24)for(let x=bounds.left+32;x<bounds.right-32;x+=24){
   if(x<0||x>=innerWidth||y<0||y>=innerHeight)continue;
   if(tooltip&&x+100>=tooltip.left&&x-100<=tooltip.right&&y+45>=tooltip.top&&y-45<=tooltip.bottom)continue;
   if(blocked.some(rect=>x>=rect.left&&x<=rect.right&&y>=rect.top&&y<=rect.bottom))continue;
   const hit=document.elementFromPoint(x,y);
   if(hit&&map.contains(hit))return {x,y};
  }
  return null;
 },minY);
 expect(point,'教程地图手势必须从未被提示、牌面、棋子或其它 UI 覆盖的真实地图画布区域开始').not.toBeNull();
 return point!;
}
async function expectDeploymentChoicesAvailable(page:Page){
 const overlay=page.getByTestId('tutorial-overlay-card');
 const layout=await page.evaluate(()=>{
  const tooltip=document.querySelector('[data-testid="tutorial-overlay-card"]')?.getBoundingClientRect();
  const options=Array.from(document.querySelectorAll<HTMLButtonElement>('.fd-runtime-deployment-slot:not(:disabled):not([data-tutorial-blocked="true"])')).map(element=>{
   const rect=element.getBoundingClientRect();
   const style=getComputedStyle(element);
   return {label:element.getAttribute('aria-label'),pressed:element.getAttribute('aria-pressed'),borderColor:style.borderTopColor,borderWidth:style.borderTopWidth,backgroundColor:style.backgroundColor,boxShadow:style.boxShadow,rect:{left:rect.left,top:rect.top,right:rect.right,bottom:rect.bottom}};
  });
  return {tooltip:tooltip?{left:tooltip.left,top:tooltip.top,right:tooltip.right,bottom:tooltip.bottom}:null,options};
 });
 const selected=layout.options.find(option=>option.pressed==='true');
 if(selected&&!selected.label?.includes('魔术工房'))await expect(overlay).toContainText('地利');
 else if(selected)await expect(overlay).toHaveCount(0);
 else await expect(overlay).toBeVisible();
 const workshopOptions=layout.options.filter(option=>option.label?.includes('魔术工房'));
 expect(workshopOptions,`三个合法工房点位都应同时可选且有明确高亮：${JSON.stringify(layout)}`).toHaveLength(3);
 expect(workshopOptions.filter(option=>option.pressed==='true').length).toBeLessThanOrEqual(1);
 const expectedLegalChoices=['部署到魔术工房第2点位','部署到魔术工房第3点位','部署到魔术工房第4点位','部署到深山町第1点位','部署到新都第1点位'];
 expect(layout.options.map(option=>option.label).sort(),`本步允许的所有部署点要同时具有可操作候选高亮：${JSON.stringify(layout.options)}`).toEqual(expectedLegalChoices.sort());
 await test.info().attach('deployment-layout-diagnostic',{body:JSON.stringify(layout),contentType:'application/json'});
}
async function snapshot(page:Page,current?:State){
 const s=current??await state(page);
 const visible=await page.evaluate((situationName:string)=>({tutorialText:document.querySelector('[data-testid="tutorial-overlay-card"]')?.textContent??null,primaryLabel:document.querySelector('[data-testid="fate-domination-primary-action"]')?.textContent??null,roundText:document.querySelector('.fd-runtime-round')?.textContent??null,situationTarget:Array.from(document.querySelectorAll('button[aria-label]')).some(node=>node.getAttribute('aria-label')===`检视${situationName}`),dialogCount:document.querySelectorAll('[role="dialog"]').length,inspectionVisible:Boolean(document.querySelector('[data-testid="fate-runtime-inspection"]')),gameOver:Boolean(document.querySelector('[aria-label="圣杯战争结果"]')),identityVisible:Boolean(document.querySelector('.fd-identity-setup')),opponentPowers:Array.from(document.querySelectorAll('.fd-seat-power')).map(node=>node.textContent),mapStatus:document.querySelector('[data-testid="fate-pixi-map-canvas-host"]')?.getAttribute('data-map-resource-status')??null}),s.core.situation?.name??'');
 return {visible,authoritative:{round:s.core.round,phase:s.core.phase,situationId:s.core.situation?.id??null,situationName:s.core.situation?.name??null,current:s.core.currentPlayerId,gameOver:Boolean(s.sys.gameover),tutorialActive:s.sys.tutorial.active,tutorialStep:s.sys.tutorial.step?.id??null}};
}
async function readyImages(page:Page,selector:string){
 await expect.poll(()=>page.locator(selector).evaluateAll(nodes=>nodes.length>0&&nodes.every(node=>{const image=node as HTMLImageElement;return image.complete&&image.naturalWidth>0;})),{timeout:30000}).toBe(true);
}
async function resume(page:Page,id:string,core:unknown){
 await page.reload({waitUntil:'domcontentloaded'});
 await page.getByRole('button',{name:'从上次继续',exact:true}).click({timeout:30000,noWaitAfter:true});
 await page.waitForFunction(()=>(window as any).__BG_TEST_HARNESS__?.state?.isRegistered?.(),undefined,{timeout:30000});
 await expect.poll(async()=>(await state(page)).sys.tutorial.step?.id).toBe(id);
 expect((await state(page)).core).toEqual(core);
}
async function startFreshTutorialSession(context:BrowserContext,attemptKey:string){
 const snapshotPrefix=buildLocalMatchSnapshotKey('fate-domination','tutorial-progress:v1:fate-domination:fate-domination-foundation');
 await context.addInitScript(({prefix,attemptKey})=>{
  const marker='__fate_full_tutorial_acceptance_fresh__'+attemptKey;
  if(sessionStorage.getItem(marker))return;
  sessionStorage.setItem(marker,'1');
  for(const key of Object.keys(localStorage))if(key.startsWith(prefix))localStorage.removeItem(key);
 },{prefix:snapshotPrefix,attemptKey});
}

async function openFateOnlineRoom(page:Page){
 await page.locator('[data-game-id="fate-domination"] .platform-game-open').first().click();
 await page.getByTestId('game-details-open-create-room').first().click();
 const room=page.getByTestId('create-room-modal').last();
 await room.getByRole('button',{name:'3人',exact:true}).click();
 await room.getByRole('button',{name:/^加入 AI/}).click();
 await room.getByTestId('create-room-confirm-button').click();
 await page.waitForURL(/\/play\/fate-domination\/match\/[^/?]+\?playerID=0/);
}

test('Fate 正式教程：真实开局、所有学员命令、自动他席、恢复与终局',async({page,context,baseURL},testInfo)=>{
 // 整课包含多轮和完整界面采集；动作等待仍各自受 20 秒/5 秒断言约束。
 test.setTimeout(900000);page.setDefaultTimeout(15000);
 recordBackendRequests(context);await initContext(context,{skipImageGate:false,skipTutorial:false});
 await startSourceSession(context,baseURL!);
 await startFreshTutorialSession(context,`${testInfo.testId}-${testInfo.retry}`);
 const diagnostics=attachPageDiagnostics(page),run=await createEvidenceScreenshotRun(testInfo,{requireChineseName:true}),directory=run.stagingDir;
 await mkdir(directory,{recursive:true});
 const contractBytes=readFileSync(tutorialCaptureContractPath);
 const captureContract=JSON.parse(contractBytes.toString('utf8')) as {requiredStates:Array<{uiStateId:string}>};
 const captureContractHash=createHash('sha256').update(contractBytes).digest('hex');
 await writeFile(path.join(directory,'capture-contract.json'),contractBytes);
 const trace:any[]=[],media:any[]=[],seen=new Set<string>(),seenHashes=new Map<string,string>();
 const auxiliaryScreens:Record<string,{contract:string;reason:string}>={
  'navigation-zoomed':{contract:'地图命中诊断',reason:'刻意拖到对手头像下，验证正常层级发生遮挡'},
  'navigation-pan-recovery':{contract:'地图命中诊断',reason:'对照拖回后本人棋子的命中恢复'},
  'cards-wide-desktop':{contract:'宽屏压力检查',reason:'额外视口用于核对手牌区折行'},
  'inspection-constrained':{contract:'受限桌面压力检查',reason:'额外视口用于核对放大卡面'},
  'after-completion':{contract:'课后在线房',reason:'课程终局后进入的新对局'},
  'identity-constrained':{contract:'课后在线房',reason:'新对局受限桌面下的选角和资料滚动'},
  'identity-tokiomi':{contract:'课后在线房',reason:'新对局的时臣关联卡与道具容量'},
 };
 // 完整操作与选图分开：正文逐步核对，截图只保留决定、模式变化及结果的必要连接。
 const lessonCaptures:Record<string,string>={
  overview:'认识战果与每回合四个阶段',
  ending:'最后一回合结束前了解胜负条件',
  preparation:'准备阶段补充手牌的规则',
  deploymentChoice:'魔术工房的三个 +1 点位可选',
  masterAbility:'前哨阶段使用战略部署',
  phaseOrder:'所有玩家完成前哨后进入下一阶段',
  mixedAttack:'第一次选牌：点牌选择、再点撤回，选齐后确认攻击',
  movement:'先移动再出牌及移动目的',engagement:'抵达交战战场后无法常规移动的原因',cardReading:'攻击牌费用、威力与时机',sealMana:'技能出牌门槛与令咒恢复魔力',
  riding:'已打出的骑乘可以发动',ridingChoice:'选择骑乘追加的普通攻击',actionAbility:'发动已打出的急行前往新都',
  chariotTarget:'发动神威车轮前阅读能力与操作',
  investigationChoice:'查看玩家2手牌，按教程选择亮起的翻弄',
  sealMove:'对手使用令咒移动及交战限制',battle:'结束当前玩家的战斗阶段',settlement:'战力结算',
  discard:'回合结束后，技能返回技能区，普通攻击进入弃牌堆',
  battleDeployment:'后续回合部署到深山町的最高空位，读取地利',
  battlefieldDarkAttack:'在战场准备一明一暗两张攻击',
  postBattle:'战后恢复令咒选择',revelation:'真实从者揭示与技能公开',sealBattle:'对手使用令咒强化战斗',elimination:'第十日淘汰状态',
 };
 const expectedLessonIds=new Set(['opening','overview','ending','preparation','deploymentChoice','masterAbility','phaseOrder','movement','engagement','cardReading','sealMana','sealMove','mixedAttack','riding','ridingChoice','investigationChoice','chariotTarget','chariotChoice','actionAbility','publicPower','battle','settlement','discard','battleDeployment','battlefieldDarkAttack','postBattle','revelation','sealBattle','elimination']);
 const capturedLessonIds=new Set<string>();
 const capturedAbilityIds=new Set<string>();
 const observedLessons=new Set<string>();
 const modalLessons=new Set(['postBattle']);
 const screenshotStates=new Set(['intro','cards-wide-desktop','master-ability-tooltip','deployment-candidates','deployment-drag','deployment-landed','deployment-landed-workshop-third-option','navigation-zoomed','detail','detail-inspection','inspection-constrained','opponent-detail-hidden','deck-count','discard','seal-cancel','seal-mana','movement-cancel','draft','riding','effect-move-result','public-cards','opponent-detail-revealed','eliminated-observer','eliminated-detail','post-battle','terminal','after-completion','identity-constrained','identity-tokiomi',...Object.keys(lessonCaptures).map(id=>'lesson-'+id)]);
 screenshotStates.add('deployment-map-pan');screenshotStates.add('navigation-reset');screenshotStates.add('navigation-pan-recovery');
 screenshotStates.add('movement-choosing');screenshotStates.add('hand-inspection');screenshotStates.add('hand-magnifier');
 screenshotStates.add('battle-deployment-choice');
 screenshotStates.add('battle-other-location');
 screenshotStates.add('investigation-target');
 screenshotStates.add('chariot-target');screenshotStates.add('chariot-offered');

 screenshotStates.add('dark-mode');screenshotStates.add('dark-draft');
 const capture=async(key:string,name:string,description=name,effectReference?:string)=>{
  if(!screenshotStates.has(key)||seen.has(key))return;
  // 教学截图要看清当前操作对象；保留真实演出并等待其自然退场。
  await expect(page.getByTestId('fate-fgo-noble').or(page.getByTestId('fate-fgo-battle'))).toHaveCount(0,{timeout:60000});
  if(await page.locator('.fd-identity-setup').isVisible())await readyImages(page,'.fd-identity-setup img');
  else {
   await expect(page.getByTestId('fate-pixi-map-canvas-host')).toHaveAttribute('data-map-resource-status','ready');
   await expect(page.locator('[data-fate-card-loading]')).toHaveCount(0,{timeout:30000});
  }
  await expect.poll(()=>page.evaluate(()=>{
   const roots=Array.from(document.querySelectorAll('.fd-runtime-card,.fd-post-battle-source,.fd-player-detail,.fd-investigation-card,.fd-chariot-card'));
   return roots.every(root=>Array.from(root.querySelectorAll('img')).every(image=>image.complete&&image.naturalWidth>0)
    &&!root.querySelector('.atlas-shimmer'));
  }),{timeout:30000,message:'当前卡面必须解码完成，不能把扫光或空白面板拍成验收图'}).toBe(true);
  if(await page.getByTestId('fate-runtime-inspection').isVisible())await expect(page.getByTestId('tutorial-overlay-card')).toHaveCount(0);
  if(await page.locator('.fd-player-detail').isVisible())await expect(page.locator('.fd-player-detail')).not.toContainText('当前威力');
  await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
  if(!modalLessons.has(key.slice(7))&&await page.getByTestId('tutorial-overlay-card').isVisible()){
   const currentStep=(await state(page)).sys.tutorial.step;
   const overlayCard=page.getByTestId('tutorial-overlay-card');
   const renderedTarget=await overlayCard.getAttribute('data-tutorial-target');
   const renderedAnchor=await overlayCard.getAttribute('data-tutorial-anchor');
   const renderedFrame=await overlayCard.getAttribute('data-tutorial-highlight-frame');
   const anchorId=renderedAnchor??currentStep?.tooltipAnchorTarget??currentStep?.highlightTarget??null;
   const effectiveTarget=renderedTarget??currentStep?.highlightTarget??null;
   const expectRing=Boolean(effectiveTarget)&&(renderedFrame?renderedFrame!=='none':currentStep?.highlightFrame!=='none');
   const expectArrow=currentStep?.tooltipArrow==='anchor'&&Boolean(anchorId);
   const layoutCheck=()=>page.evaluate(({highlightTarget,anchorId,expectRing,expectArrow}:{highlightTarget:string|null;anchorId:string|null;expectRing:boolean;expectArrow:boolean})=>{
    const overlay=document.querySelector('[data-testid="tutorial-overlay-card"]');if(!overlay)return {visible:false,ringOk:false,arrowOk:false,distance:Infinity};
    const a=overlay.getBoundingClientRect();
    const highlightEl=highlightTarget?document.querySelector(`[data-tutorial-id="${highlightTarget}"]`):null;
    const ringEl=document.querySelector('[data-testid="tutorial-highlight-ring"]');
    const ringRect=ringEl?.getBoundingClientRect();
    const highlightRect=highlightEl?.getBoundingClientRect();
    const ringOk=!expectRing||Boolean(ringRect&&highlightRect&&Math.abs(ringRect.left-highlightRect.left)<=4&&Math.abs(ringRect.top-highlightRect.top)<=4);
    const arrowOk=!expectArrow||Boolean(document.querySelector('[data-testid="tutorial-anchor-arrow"] polygon'));
    const anchorEl=anchorId?document.querySelector(`[data-tutorial-id="${anchorId}"]`):null;
    const anchorRect=anchorEl?.getBoundingClientRect();
    const dx=anchorRect?Math.max(0,a.left-anchorRect.right,anchorRect.left-a.right):0;
    const dy=anchorRect?Math.max(0,a.top-anchorRect.bottom,anchorRect.top-a.bottom):0;
    return {visible:true,ringOk,arrowOk,distance:Math.round(Math.hypot(dx,dy)),anchorId};
   },{highlightTarget:effectiveTarget,anchorId,expectRing,expectArrow});
   await expect.poll(async()=>(await layoutCheck()).visible,{message:`教学提示应可见：${key}`,timeout:5000}).toBe(true);
   const checked=await layoutCheck();
   expect(checked.ringOk,`教程步骤 ${key} 缺少贴合目标的高亮蓝框`).toBe(true);
   expect(checked.arrowOk,`教程步骤 ${key} 缺少指向目标的箭头`).toBe(true);
   if(anchorId&&!['fate-map','fate-hand'].includes(anchorId)&&key!=='navigation-zoomed'){
    const maxDistance = /^(fate-master-ability-|fate-self)/.test(anchorId) ? 520 : 220;
    console.log(`[Fate教程提示定位] ${key} target=${currentStep?.highlightTarget} anchor=${anchorId} dist=${checked.distance}px ring=${checked.ringOk} arrow=${checked.arrowOk}`);
    expect(checked.distance,`教程步骤 ${key} 提示框距离目标 ${anchorId} 过远 (${checked.distance}px)`).toBeLessThanOrEqual(maxDistance);
   }
  }
  if(['draft','dark-mode','dark-draft','riding','movement-cancel'].includes(key))await expectFateHandArtLoaded(page);
   const auxiliary=auxiliaryScreens[key];
   const mediaDirectory=auxiliary?path.join(path.dirname(directory),`${run.runId}-内部截图`):directory;
   await mkdir(mediaDirectory,{recursive:true});
   const file=path.join(mediaDirectory,String(media.length+1).padStart(2,'0')+'-'+name+'.png');
   const {width,height}=page.viewportSize()!;
  const beforeCapture=await snapshot(page);
  await page.screenshot({path:file,animations:'disabled'});
  seen.add(key);
  const current=await snapshot(page),stepId='capture-'+key;
  const captureStable=beforeCapture.authoritative.round===current.authoritative.round&&beforeCapture.authoritative.situationId===current.authoritative.situationId;
  if(!captureStable)await writeFile(testInfo.outputPath(`capture-transition-${key}.json`),JSON.stringify({file,before:beforeCapture,after:current},null,2));
  expect(captureStable,`截图期间回合或局势发生变化：${key}`).toBe(true);
  const sha256=createHash('sha256').update(readFileSync(file)).digest('hex');
  const duplicateOf=seenHashes.get(sha256);
  if(duplicateOf){
   await unlink(file);
   trace.push({id:stepId,action:name,before:beforeCapture,after:current,captureDeduplicatedInto:duplicateOf,assertions:[{name:'identical-current-ui-state-linked-to-first-capture',actual:sha256,expected:sha256}]});
   return;
  }
  seenHashes.set(sha256,key);
  trace.push({id:stepId,action:name,before:beforeCapture,after:current,assertions:[{name:'capture-round-and-situation-stable',actual:captureStable,expected:true}]});
   media.push({key,path:file,stepId,sha256,description,effectReference,auxiliary,viewportSize:`${width}x${height}`});
 };
 await page.goto(baseURL+'/play/fate-domination/tutorial',{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>(window as any).__BG_TEST_HARNESS__?.state?.isRegistered?.(),undefined,{timeout:30000});
 await expect(page.getByTestId('tutorial-overlay-card')).toBeVisible({timeout:30000});
 await expect.poll(async()=>(await state(page)).sys.tutorial.step?.id).toBe('intro');
 expect((await state(page)).core.round,'正式教程必须从全新第一回合开始').toBe(1);
 expect((await state(page)).core.turnOrder,'真实教程开局顺序必须和正式复演计划一致').toEqual(['1','0','2']);
 expect((await state(page)).core.currentPlayerId,'学员应处于第二顺位').toBe('1');
 await expect(page.locator('.fd-identity-setup')).toHaveCount(0);
 expect((await state(page)).core.players['0'].masterId).toBe('m_waver');
 expect((await state(page)).core.players['0'].servantId).toBe('servant-rider');
 await expect(page.locator('.fd-runtime-pawn')).toHaveCount(0);
 await capture('intro','固定身份进入规则课程，未部署且不出现选角');
 await readyImages(page,'.fd-skill-hand-zone .fd-runtime-card img');
 let refreshed=false,branched=false,retracted=false,backtracked=false,lateRefreshed=false,deploymentMapPanned=false,laterDeploymentBranched=false,animationWaits=0;
 const optionalDetail=async(playerId:string,key:string,name:string)=>{
  await page.getByRole('button',{name:new RegExp('查看玩家\\s*'+(Number(playerId)+1)+'详情')}).click();
  await expect(page.locator('.fd-player-detail')).toBeVisible();
  await expect(page.getByTestId('tutorial-overlay-card')).toHaveCount(0);
  await capture(key,name);
 };
 for(let iteration=0;iteration<700;iteration++){
  const motion=page.getByTestId('fate-fgo-noble').or(page.getByTestId('fate-fgo-battle'));
  if(await motion.count()){
   animationWaits++;
   await expect(page.getByTestId('tutorial-overlay-card'),'演出播放时教程不应压在画面下方').toHaveCount(0);
   await expect(motion).toHaveCount(0,{timeout:90000});
  }
  const before=await state(page),step=before.sys.tutorial.step,beforeSnapshot=await snapshot(page,before);
  if(before.sys.gameover){
   if(before.sys.tutorial.active)await expect.poll(async()=>(await state(page)).sys.tutorial.active,{message:`终局后教程未退场：${JSON.stringify({tutorial:before.sys.tutorial,tutorialContext:before.tutorialContext})}`,timeout:10000}).toBe(false);
   break;
  }
  if(!step)throw Error('教程提前结束');
  console.log('[Fate教程步骤]',step.id,step.fateCommand?.type??'',step.aiActions?.length??0,step.highlightTarget??'');
  await expect(page.getByTestId('tutorial-action-hint')).toHaveCount(0);
  expect(step.content).not.toMatch(/上排|下排|右下|2\.5|宽限|本教程|已学过的重复|先选择御主/);
  if(step.aiActions?.length||before.sys.tutorial.aiActions?.length){
   try{
    await expect.poll(async()=>{const s=await state(page);return s.sys.tutorial.step?.id!==step.id||(!s.sys.tutorial.step?.aiActions?.length&&!s.sys.tutorial.aiActions?.length);},{timeout:20000}).toBe(true);
   }catch(error){
     await writeFile(testInfo.outputPath('tutorial-automation-failure.json'),JSON.stringify({step,before:beforeSnapshot,beforeState:before,after:await snapshot(page),afterState:await state(page)},null,2));
    throw error;
   }
   trace.push({id:step.id+'-automatic',action:'其他席正式行动或已教同类动作',before:beforeSnapshot,after:await snapshot(page),automatic:true,assertions:[{name:'authored-automation-consumed',actual:true,expected:true}]});
   continue;
  }
  const lessonId=step.fateCopy?.lessonId;
  if(lessonId==='battleDeployment'){
   const placementContext=await page.evaluate(()=>{
    const state=(window as any).__BG_TEST_HARNESS__.state.get(),step=state.sys.tutorial.step,targetId=step?.highlightTarget;
    const target=targetId?document.querySelector(`[data-tutorial-id="${targetId}"]`):null;
    const rect=target?.getBoundingClientRect();
    return {tutorialStep:step?.id,targetId,targetFound:Boolean(target),targetRect:rect?{left:rect.left,top:rect.top,right:rect.right,bottom:rect.bottom}:null,round:state.core.round,phase:state.core.phase,currentPlayerId:state.core.currentPlayerId,players:Object.values(state.core.players).map((player:any)=>({id:player.id,locationId:player.locationId,deploymentSlot:player.deploymentSlot,eliminated:player.eliminated})),deploymentButtons:Array.from(document.querySelectorAll('.fd-runtime-deployment-slot')).map((element:any)=>({label:element.getAttribute('aria-label'),disabled:element.disabled}))};
   });
   console.log('[Fate战场部署提示定位]',JSON.stringify(placementContext));
  }
  if(lessonId==='postBattle')observedLessons.add(lessonId);
  if(beforeSnapshot.visible.tutorialText){
   if((lessonId==='actionAbility'||lessonId==='chariotTarget')&&step.fateCommand?.type==='PLAY_SKILL'){
    const sourceCard=page.locator(quoted(String(step.fateCommand.payload.skillId)));
    await expect.poll(()=>sourceCard.evaluate(card=>{
     const row=card.closest('.fd-runtime-card-row');if(!row)return false;
     const box=card.getBoundingClientRect(),clip=row.getBoundingClientRect();
     const inRow=box.left>=clip.left-1&&box.right<=clip.right+1&&box.top>=clip.top-1&&box.bottom<=clip.bottom+1;
     const visible=[.1,.5,.9].every(fraction=>card.contains(document.elementFromPoint(box.left+box.width*fraction,box.top+box.height/2)));
     return inRow&&visible;
    }),{message:'首次发动前，教程应在原牌区显露完整来源卡，不能由测试点击时自动滚入'}).toBe(true);
   }
   expect(lessonId&&expectedLessonIds.has(lessonId),`未分类的可见教程规则：${step.id} / ${lessonId??'无 lessonId'}`).toBeTruthy();
   observedLessons.add(lessonId!);
   if(step.highlightFrame==='none')await expect(page.getByTestId('tutorial-highlight-ring')).toHaveCount(0);
   if(lessonId==='battlefieldDarkAttack'){
    const taughtPlayerId=step.fateCopy?.observer?.playerId??step.aiActions?.[0]?.playerId??(step.fateCommand?before.core.currentPlayerId:undefined);
    expect(taughtPlayerId,`${step.id} 必须标明规则对应的实际玩家`).toBeTruthy();
    const taughtPlayer=before.core.players[taughtPlayerId!];
    expect(['miyama','shinto'],`${step.id} 的规则对象玩家${Number(taughtPlayerId)+1}应位于战场，当前局面：${JSON.stringify({observer:step.fateCopy?.observer,currentPlayerId:before.core.currentPlayerId,players:Object.values(before.core.players).map((player:any)=>({id:player.id,locationId:player.locationId,eliminated:player.eliminated}))})}`).toContain(taughtPlayer.locationId);
    await expect(page.getByTestId('tutorial-overlay-card')).toContainText('若你位于战场');
    await expect(page.getByTestId('tutorial-overlay-card')).not.toContainText('若你不位于战场');
   }
   if(lessonCaptures[lessonId!]&&!capturedLessonIds.has(lessonId!)&&!modalLessons.has(lessonId!)){
    const key='lesson-'+lessonId!;screenshotStates.add(key);
    await capture(key,lessonCaptures[lessonId!]);capturedLessonIds.add(lessonId!);
    if(lessonId==='masterAbility'&&step.fateCopy?.ability)capturedAbilityIds.add(JSON.stringify(step.fateCopy.ability));
   }else if(lessonId==='sealMana'&&step.fateCommand){
    const key='lesson-sealMana-'+step.id;screenshotStates.add(key);await capture(key,'继续补足技能门槛前的实际魔力与第二枚令咒决定');
   }else if(lessonId==='masterAbility'&&step.fateCopy?.ability){
    const abilityId=JSON.stringify(step.fateCopy.ability);
    if(!capturedAbilityIds.has(abilityId)){
     const ability=step.fateCopy.ability,key=`lesson-masterAbility-${ability.masterId??ability.servantId}-${ability.skillId}`;
     screenshotStates.add(key);await capture(key,'首次介绍该能力及其玩家归属');capturedAbilityIds.add(abilityId);
    }
   }
  }
  if(lessonId==='movement'&&!refreshed){
   if(!refreshed){await resume(page,step.id,before.core);refreshed=true;}
   const readCamera=()=>page.evaluate(()=>({zoom:document.querySelector('.fd-runtime-camera-controls span')?.textContent?.trim()??null,transform:document.querySelector('.fd-runtime-map-overlay')?.getAttribute('style')??null}));
   // 复位回到默认取景，不一定等于进入步骤前由目标自动取景形成的镜头。
   await page.getByRole('button',{name:'复位',exact:true}).click();
   const cameraBefore=await readCamera(),cameraBeforeSnapshot=await snapshot(page);
   const gesturePoint=await findSafeMapGesturePoint(page);
   await page.mouse.move(gesturePoint.x,gesturePoint.y);await page.mouse.down();await page.mouse.move(gesturePoint.x+70,gesturePoint.y+20,{steps:8});await page.mouse.up();
   const wheelPoint=await findSafeMapGesturePoint(page);
   // 小幅缩放时镜头边界可能阻止工房棋子到达头像，使用更大的真实滚轮手势构造遮挡。
   await page.mouse.move(wheelPoint.x,wheelPoint.y);await page.mouse.wheel(0,-480);
   await expect.poll(async()=>(await readCamera()).zoom,{message:'地图缩放手势后，界面必须显示改变后的缩放比例'}).not.toBe(cameraBefore.zoom);
   // 在真实地图手势中构造同屏重叠，再验证恢复；不能依赖随机手势刚好遮挡。
   const pawnBeforeOverlap=await page.getByRole('button',{name:/玩家1位于/}).boundingBox();
   const opponentAvatar=await page.locator('.fd-runtime-seat-row .fd-runtime-master-avatar').first().boundingBox();
   expect(pawnBeforeOverlap).toBeTruthy();expect(opponentAvatar).toBeTruthy();
   const overlapGesture=await findSafeMapGesturePoint(page);
   const dx=opponentAvatar!.x+opponentAvatar!.width/2-pawnBeforeOverlap!.x-pawnBeforeOverlap!.width/2;
   const dy=opponentAvatar!.y+opponentAvatar!.height/2-pawnBeforeOverlap!.y-pawnBeforeOverlap!.height/2;
   await page.mouse.move(overlapGesture.x,overlapGesture.y);await page.mouse.down();await page.mouse.move(overlapGesture.x+dx,overlapGesture.y+dy,{steps:12});await page.mouse.up();
   const cameraAfter=await readCamera(),cameraAfterSnapshot=await snapshot(page);
   expect(cameraAfter.transform,'拖动与滚轮必须改变地图实际视野变换').not.toBe(cameraBefore.transform);
   const targetHitTest=await page.getByRole('button',{name:/玩家1位于/}).evaluate(pawn=>{
    const rect=pawn.getBoundingClientRect();
    return [.25,.5,.75].flatMap(y=>[.25,.5,.75].map(x=>{
     const hit=document.elementFromPoint(rect.left+rect.width*x,rect.top+rect.height*y);
     return {x,y,hitTarget:!!hit&&pawn.contains(hit),tag:hit?.tagName??null,className:hit?.getAttribute('class')??null};
    }));
   });
   console.log('[Fate缩放后棋子命中]',JSON.stringify(targetHitTest));
   expect(targetHitTest.find(point=>point.x===.5&&point.y===.5)?.hitTarget,'必须先在真实输入中复现棋子中心被席位遮挡').toBe(false);
   await capture('navigation-zoomed','诊断-主动拖动导致目标被对手头像遮挡','诊断：将本人棋子拖至对手头像下，中心点击被头像截获');
   trace.push({id:'map-camera-gesture',action:'在地图画布上缩放并将本人棋子拖至对手头像下，随后拖回并复位',before:{...cameraBeforeSnapshot,visible:{...cameraBeforeSnapshot.visible,camera:cameraBefore}},after:{...cameraAfterSnapshot,visible:{...cameraAfterSnapshot.visible,camera:cameraAfter,gesturePoint,targetHitTest}},assertions:[{name:'zoom-indicator-changed',actual:cameraAfter.zoom!==cameraBefore.zoom,expected:true},{name:'map-transform-changed',actual:cameraAfter.transform!==cameraBefore.transform,expected:true}]});
   const recoveryPoint=await findSafeMapGesturePoint(page);
   await page.mouse.move(recoveryPoint.x,recoveryPoint.y);await page.mouse.down();await page.mouse.move(recoveryPoint.x-300,recoveryPoint.y,{steps:12});await page.mouse.up();
   const recoveredPawn=page.getByRole('button',{name:/玩家1位于/});
   await expect.poll(()=>recoveredPawn.evaluate(pawn=>{const r=pawn.getBoundingClientRect();const hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return !!hit&&pawn.contains(hit);}),{message:'手动拖回地图后，本人棋子中心必须重新可点击'}).toBe(true);
   await capture('navigation-pan-recovery','诊断-拖回地图后本人棋子重新可点击','诊断：从头像遮挡状态拖回，棋子中心重新可点击');
   await page.getByRole('button',{name:'复位',exact:true}).click();
   await expect.poll(async()=>(await readCamera()).zoom,{message:'复位应恢复本视口的默认缩放比例'}).toBe(cameraBefore.zoom);
   await capture('navigation-reset','复位地图后继续选择棋子');
   await page.locator('.fd-runtime-map-card-hit').first().click();await closeInspection(page);
   const deck=page.getByRole('button',{name:/抽牌堆 \d+ 张/});await deck.click();await expect(page.getByTestId('tutorial-overlay-card')).toHaveCount(0);await capture('deck-count','打开抽牌堆，查看还剩多少张牌');await deck.click();
  }
  if(step.id.startsWith('ui-inspection')){
   const card=page.locator('[data-tutorial-id='+JSON.stringify(step.highlightTarget)+']');await card.scrollIntoViewIfNeeded();
   await card.hover();
   const magnifier=card.locator('..').getByTestId('card-inspect-button');
   await expect(magnifier).toBeVisible();
   await capture('hand-magnifier','悬浮骑乘显示放大镜，点击检视原卡');
   const beforeInspect=await state(page);
   await magnifier.click();
   await expect(page.getByTestId('fate-runtime-inspection')).toBeVisible();
   expect((await state(page)).core).toEqual(beforeInspect.core);
   await capture('hand-inspection','首次读骑乘原卡后再筹备费用与选牌');
   await closeInspection(page);
  }else if(step.id.startsWith('ui-pile')){
   await expect(page.getByTestId('tutorial-overlay-card')).toContainText('点击弃牌堆');
   await expect(page.locator('[data-tutorial-id="fate-self-discard"]')).toHaveAccessibleName(/弃牌堆 \d+ 张/);
   await page.getByRole('button',{name:/弃牌堆 \d+ 张/}).click();
   const discard=page.getByRole('dialog',{name:/弃牌/});await expect(discard).toBeVisible();
   const discardCount=(await state(page)).core.players['0'].discard.length;
   await expect(discard.getByRole('button',{name:/检视/})).toHaveCount(discardCount);
   await expect.poll(()=>discard.locator('.fd-discard-cards > button').evaluateAll(buttons=>buttons.every(button=>{
    const image=button.querySelector<HTMLImageElement>('img'),rect=button.getBoundingClientRect();
    return image?.complete&&image.naturalWidth>0&&rect.height>100&&!button.querySelector('.atlas-shimmer');
   })),{message:'弃牌窗口不能只见计数和空白卡区；每张正式卡面须已解码且有可读高度',timeout:30000}).toBe(true);
   await capture('discard','回合收牌后检视弃牌堆，只说明当前查看动作');
   await discard.getByRole('button',{name:/检视/}).first().click();await closeInspection(page);
   await page.getByRole('button',{name:/关闭弃牌/}).click();
  }else if(step.id.startsWith('ui-public-cards')){
   await page.evaluate(()=>{
    const w=window as any;w.__fateHoverTrace=[];
    new MutationObserver(()=>{
     const row=document.querySelector('.fd-runtime-opponent-cards');
     const visible=Boolean(row);if(w.__fateLastRow===visible)return;w.__fateLastRow=visible;
     w.__fateHoverTrace.push({type:'row',visible,time:performance.now(),step:w.__BG_TEST_HARNESS__?.state?.get?.()?.sys?.tutorial?.step?.id});
    }).observe(document.body,{childList:true,subtree:true});
    for(const type of ['pointerover','pointerout','focusin','focusout'])document.addEventListener(type,event=>{
     const target=event.target as HTMLElement|null, related=(event as FocusEvent).relatedTarget as HTMLElement|null;
     if(!target?.closest('.fd-runtime-player-rail,.fd-runtime-inspection')&&!related?.closest?.('.fd-runtime-player-rail,.fd-runtime-inspection'))return;
     w.__fateHoverTrace.push({type,time:performance.now(),target:target?.getAttribute('aria-label')??target?.className,related:related?.getAttribute?.('aria-label')??related?.className,step:w.__BG_TEST_HARNESS__?.state?.get?.()?.sys?.tutorial?.step?.id});
    },true);
   });
   for(const id of before.core.playerIds.filter((id:string)=>id!=='0')){
    const opponent=before.core.players[id];
    const power=page.getByLabel('玩家 '+(Number(id)+1)+'合计威力');
    if(!opponent.eliminated&&!opponent.defeatMarkers.length&&(opponent.locationId==='miyama'||opponent.locationId==='shinto')){
     await expect(power).toBeVisible();
     if(opponent.publicView?.power!==undefined)await expect(power).toContainText(String(opponent.publicView.power));
    }else await expect(power).toHaveCount(0);
   }
   await page.getByRole('button',{name:/查看玩家\s*2详情/}).hover();
   const row=page.getByLabel('玩家 2已打出');await expect(row).toBeVisible();await row.hover();await page.waitForTimeout(2700);await expect(row).toBeVisible();
   await expect(page.getByTestId('tutorial-overlay-card')).toHaveCount(0);
   await capture('public-cards','悬浮对手头像查看打出的牌，战场玩家的合计威力显示在席位上');
   await row.getByRole('button').first().click();await closeInspection(page);
   await page.mouse.move(8,8);
   try { await expect(row).toBeHidden({timeout:5000}); }
   catch(error) { const eventuallyHidden=await row.waitFor({state:'hidden',timeout:6000}).then(()=>true,()=>false);console.error('[Fate对手牌排事件]',JSON.stringify({eventuallyHidden,events:await page.evaluate(()=>(window as any).__fateHoverTrace)})); throw error; }
   await waitStep(page,step.id);
   for(let repeat=0;repeat<3;repeat++){
    await page.getByRole('button',{name:/查看玩家\s*2详情/}).hover();await expect(row).toBeVisible();await row.hover();
    await page.mouse.move(8,8);
    try { await expect(row).toBeHidden({timeout:4000}); }
    catch(error) { console.error('[Fate对手牌排事件]',JSON.stringify(await page.evaluate(()=>(window as any).__fateHoverTrace))); throw error; }
   }
  }else if(step.id==='revelation-observe'){
   const peer=Object.values(before.core.players).find((player:any)=>player.id!=='0'&&player.isRevealed) as any;
   expect(peer).toBeTruthy();
   await expect(page.getByTestId('tutorial-overlay-card')).toContainText('玩家 '+(Number(peer.id)+1));
   await optionalDetail(peer.id,'opponent-detail-revealed','已揭示对手的静态身份与技能可检视');
   await page.getByRole('button',{name:'检视从者',exact:true}).click();await closeInspection(page);
   await page.getByRole('button',{name:'关闭玩家详情',exact:true}).click();await page.getByTestId('tutorial-next-button').click();
  }else if(step.fateCommand){
   const {type,payload}=step.fateCommand;
   expect(['SELECT_MASTER','SELECT_SERVANT']).not.toContain(type);
   if(type.startsWith('SYS_INTERACTION_'))expect(before.sys.interaction.current?.playerId,`${step.id} 的真实交互 owner 必须是学员席`).toBe('0');
   else expect(before.core.currentPlayerId,`${step.id} 的操作提示必须与当前权威行动席一致：${JSON.stringify({type,round:before.core.round,phase:before.core.phase,turnOrder:before.core.turnOrder,phaseCompletedPlayerIds:before.core.phaseCompletedPlayerIds})}`).toBe('0');
   if(type==='DEPLOY_MASTER'){
    if(!seen.has('deployment-candidates')){
     expect(before.core.players['1'].deploymentSlot).toBe(0);
     expect(before.core.players['0'].locationId).toBeNull();
     for(const name of ['魔术工房第2点位','魔术工房第3点位','魔术工房第4点位','深山町第1点位','新都第1点位']){
      const target=page.getByRole('button',{name:`部署到${name}`});
      await expect(target).toBeEnabled();
      await expect(target).not.toHaveClass(/is-tutorial-unavailable/);
      await expect(target).toHaveCSS('border-top-color','rgb(255, 244, 200)');
     }
     await capture('deployment-candidates','工房与战场的合法部署点位均可选择');
     const options=step.fateCommandOptions??[];
     expect(options.filter(option=>option.payload.locationId==='workshop').map(option=>option.payload.deploymentSlot)).toEqual([1,2,3]);
     expect([...new Set(options.map(option=>option.payload.locationId))]).toEqual(['workshop','miyama','shinto']);
     for(const id of ['miyama','shinto']){
      await clickVisibleMapLocation(page,id);
      await expect.poll(async()=>(await state(page)).core.players['0'].locationId).toBe(id);
      await waitStep(page,step.id);await page.getByTestId('tutorial-previous-button').click();
      await expect.poll(async()=>(await state(page)).sys.tutorial.step.id).toBe(step.id);
      expect((await state(page)).core).toEqual(before.core);
     }
     await page.getByRole('button',{name:'复位',exact:true}).click();
     await clickVisibleMapLocation(page,'shinto');
     await expect.poll(async()=>(await state(page)).core.players['0'].locationId).toBe('shinto');
     await waitStep(page,step.id);await page.getByTestId('tutorial-previous-button').click();
     await expect.poll(async()=>(await state(page)).sys.tutorial.step.id).toBe(step.id);
     expect((await state(page)).core).toEqual(before.core);
     await page.getByRole('button',{name:'复位',exact:true}).click();
     for(const slot of [1,2,3]){
      const candidate=page.getByRole('button',{name:`部署到魔术工房第${slot+1}点位`});
      await expect(candidate).toBeVisible();await expectDeploymentChoicesAvailable(page);
      await candidate.click();
      await expect.poll(async()=>(await state(page)).core.players['0'].deploymentSlot).toBe(slot);
      expect((await state(page)).core.players['0'].locationId).toBe('workshop');
      await expect(page.getByRole('button',{name:'取消部署',exact:true})).toHaveCount(0);
      await expect(page.getByText('待确认',{exact:true})).toHaveCount(0);
      if(slot===3)await capture('deployment-landed-workshop-third-option','点击第三个合法 +1 点位后已直接落位，无二次确认');
      await waitStep(page,step.id);await page.getByTestId('tutorial-previous-button').click();
      await expect.poll(async()=>(await state(page)).sys.tutorial.step.id).toBe(step.id);
      expect((await state(page)).core).toEqual(before.core);backtracked=true;
     }
     const source=await page.locator('[data-tutorial-id="fate-self-avatar"]').boundingBox();
     const target=await page.getByTestId('fate-domination-location-workshop').boundingBox();
     await page.mouse.move(source!.x+20,source!.y+20);await page.mouse.down();
     await page.mouse.move(source!.x+45,source!.y+20,{steps:4});
     await expect(page.locator('.fd-pawn-drag-ghost')).toBeVisible();
     await page.mouse.move(target!.x+target!.width/2,target!.y+target!.height/2,{steps:12});
     await capture('deployment-drag','从本人头像拖向工房，松手前显示拖拽棋子');
     await page.mouse.up();await expect(page.locator('.fd-pawn-drag-ghost')).toHaveCount(0);
     branched=true;
    }else{
     if(!laterDeploymentBranched && before.core.round>1 && step.fateCommandOptions?.length){
      const alternative=step.fateCommandOptions.find((option:any)=>option.payload.locationId==='workshop');
      expect(alternative).toBeTruthy();
      await page.getByRole('button',{name:`部署到魔术工房第${alternative.payload.deploymentSlot+1}点位`}).click();
      await expect.poll(async()=>(await state(page)).core.players['0'].locationId).toBe('workshop');
       await expect.poll(async()=>(await state(page)).sys.tutorial.step?.fateCommand,{
        message:'替代部署后的自动行动完成后，应进入学员的战场结算提示',timeout:20000,
       }).toMatchObject({type:'RESOLVE_LOCATION',payload:{locationId:payload.locationId}});
      const alternativeStep=(await state(page)).sys.tutorial.step;
       await expect(page.getByTestId('tutorial-overlay-card')).toContainText('你不在');
       await expect(page.getByTestId('tutorial-overlay-card')).toContainText('仍需结算这个战场');
       await capture('battle-other-location','选择工房后仍需结算其他战场，说明与返回入口可见');
       const previous=page.getByTestId('tutorial-previous-button');
       await expect(previous).toBeVisible();
       await expect(previous).toBeEnabled();
       const readPreviousCenter=()=>previous.evaluate(button=>{
        const rect=button.getBoundingClientRect();
        const x=rect.left+rect.width/2,y=rect.top+rect.height/2;
        const hit=document.elementFromPoint(x,y);
        return {x,y,reached:hit===button||Boolean(hit&&button.contains(hit)),
         hit:hit?.getAttribute('data-testid')??hit?.getAttribute('class')??null};
       });
       await expect.poll(readPreviousCenter,{message:'替代部署后的教程卡上，「上一步」中心必须实际接收点击'}).toMatchObject({reached:true});
       const center=await readPreviousCenter();
       expect(center.reached).toBe(true);
       // 提示卡固定在视口内。按实际命中点发送鼠标输入，无需 Playwright 先滚动元素。
       await page.mouse.click(center.x,center.y);
      await expect.poll(async()=>(await state(page)).sys.tutorial.step.id).toBe(step.id);
      expect((await state(page)).core).toEqual(before.core);
      expect((await state(page)).sys.tutorial.step.fateCommandOptions).toEqual(step.fateCommandOptions);
      await expect(page.getByTestId('fate-domination-location-'+payload.locationId)).toHaveAttribute('data-tutorial-blocked','false');
       await writeFile(path.join(run.stagingDir,'deployment-branch-back-click.json'),JSON.stringify({
        reachedStep:alternativeStep.id,center,restoredStep:step.id,
       },null,2));
      laterDeploymentBranched=true;
     }
     await clickVisibleMapLocation(page,payload.locationId,async()=>{deploymentMapPanned=true;await capture('deployment-map-pan','拖动地图显露本次具体部署点位');});
     await expect.poll(async()=>(await state(page)).core.players['0'].locationId,{message:'回退后仍可通过地图执行教程部署'}).toBe(payload.locationId);
    }
    const deployed=await state(page);
    expect(deployed.core.players['0']).toMatchObject({locationId:payload.locationId,deploymentSlot:payload.deploymentSlot});
    await capture('deployment-landed','点击或拖放结束后，棋子已位于实际部署点位');
   }else if(type==='CONFIRM_ATTACK'){
    for(const id of payload.cardIds){
     const mode=page.getByRole('button',{name:'暗置选牌',exact:true});
     if((await mode.getAttribute('aria-pressed')==='true')!==payload.faceDownIds.includes(id))await mode.click();
     if(payload.faceDownIds.includes(id))await capture('dark-mode','切换到暗置选牌，尚未选中暗置牌');
     await page.locator(quoted(id)).click();
    }
    expect((await state(page)).core.players['0'].selectedAttackIds).toEqual([]);
    if(!retracted){await page.locator(quoted(payload.cardIds[0])).click();await page.locator(quoted(payload.cardIds[0])).click();retracted=true;}
    await expect(page.getByTestId('tutorial-overlay-card')).toHaveCount(0);
    const location=before.core.players['0'].locationId;
    const inBattlefield=location==='miyama'||location==='shinto';
    const power=page.getByTestId('fate-play-summary').locator('.fd-play-power');
    if(inBattlefield)await expect(power).toBeVisible();else await expect(power).toHaveCount(0);
    await capture('draft',inBattlefield?'两张牌等待确认，左侧显示预计合计威力，再点原牌可撤回':'两张牌等待确认，再点原牌可撤回');
    if(payload.faceDownIds.length)await capture('dark-draft','明暗混合草稿与暗置标记，确认前仍可撤回');
    if(!seen.has('cards-wide-desktop')){
     await page.setViewportSize({width:2560,height:1225});await page.mouse.move(2,2);
     await expectFateHandArtLoaded(page);
     await expect(page.locator('.fd-attack-cards .fd-runtime-card').first()).toBeVisible();
     await expect(page.locator('.fd-skill-cards .fd-runtime-card').first()).toBeVisible();
     await capture('cards-wide-desktop',inBattlefield?'宽桌面上攻击手牌与技能牌贴底，合计威力在暂存区左侧':'宽桌面上攻击手牌与技能牌贴底');
     await page.setViewportSize({width:1920,height:1080});await page.mouse.move(2,2);
    }
    await primary(page).click();
   }else if(type==='PLAY_SKILL'){
    const master=before.core.players['0'].skills.find((skill:any)=>skill.id===payload.skillId&&skill.isMasterSkill);
    if(master){
     await expect(page.getByRole('dialog')).toHaveCount(0);
     const abilityButton=page.getByRole('button',{name:'发动'+master.name,exact:true});
     await abilityButton.hover();
     await expect(page.getByTestId('info-tooltip')).toContainText(master.name==='调查'?'查看一位玩家的手牌':'你能支付1魔力来抽2张牌。');
     await expect(page.getByTestId('tutorial-overlay-card')).toBeVisible();
     await expect(page.getByTestId('tutorial-overlay-card')).toContainText(master.name);
     await capture('master-ability-tooltip','御主能力直接位于角色旁，右侧只读说明，不打开详情发动');
     await abilityButton.click();
     if(payload.targetPlayerId!==undefined){
      const targetId=String(payload.targetPlayerId);
      const target=targetId==='0' ? page.locator('.fd-self-identity') : page.locator(`[data-tutorial-id="fate-player-${targetId}"] .fd-runtime-avatar`);
      await expect(target).toHaveClass(/is-investigation-target/);
      await expect(page.locator('.is-investigation-target')).toHaveCount(1);
      await capture('investigation-target','点击调查后，选择亮起的玩家头像查看手牌');
      await target.click();
     }
    }else await page.locator(`.fd-runtime-card-shell:has([data-tutorial-id="fate-card-${payload.skillId}"]) .fd-card-above-btn`).first().click();
    if(payload.targetCardId){
     const location=before.core.players['0'].locationId;
     const event=before.core.currentEvents[location].find((card:{id:string;name:string})=>card.id===payload.targetCardId);
     expect(event).toBeDefined();
     await expect(page.getByTestId('tutorial-overlay-card')).toContainText('点击亮起的事件牌');
     await expect(page.getByTestId('tutorial-overlay-card')).not.toContainText('点击已打出的');
     const target=page.locator('.is-chariot-target');
     await expect(target).toHaveCount(1);
     await expect(target).toHaveAccessibleName(`选择事件 ${event.name}`);
     expect((await state(page)).core.currentEvents[location]).toEqual(before.core.currentEvents[location]);
     await capture('chariot-target','神威车轮卡牌激活后，选择地图上亮起的事件','神威车轮点亮地图上可选的事件',step.content);
     await target.click();
    }
    if(payload.targetLocationId)await clickVisibleMapLocation(page,payload.targetLocationId);
   }else if(type==='MOVE_PLAYER'){
    const pawn=page.getByRole('button',{name:/玩家1位于/});
    await pawn.click();
    if(!seen.has('movement-cancel')){
     expect((await state(page)).core).toEqual(before.core);
     await pawn.click();
     await expect(page.locator('.fd-runtime-location')).toHaveCount(0);
     expect((await state(page)).core).toEqual(before.core);
     await capture('movement-cancel','再点本人棋子取消来源，不提交移动、不支付费用');
     await pawn.click();
    }
    await capture('movement-choosing','选择棋子后合法目的地可点，也能直接拖放；无取消叉');
    await clickVisibleMapLocation(page,payload.locationId);
    await expect.poll(async()=>(await state(page)).core.players['0'].locationId).toBe(payload.locationId);
   }else if(type==='USE_COMMAND_SPELL'){
    await page.getByRole('button',{name:'使用令咒',exact:true}).click();
    await expect(page.getByTestId('tutorial-overlay-card')).toHaveCount(0);
    if(!seen.has('seal-cancel')){
     await expect(page.getByRole('button',{name:'确认使用',exact:true})).toBeDisabled();await capture('seal-cancel','令咒未选效果时不能提交');
     await page.getByRole('button',{name:'关闭令咒选择'}).click();expect((await state(page)).core.players['0'].commandSpells).toBe(before.core.players['0'].commandSpells);
     await page.getByRole('button',{name:'使用令咒',exact:true}).click();
    }
    await page.getByRole('button',{name:payload.effect==='mana'?/恢复魔力/:payload.effect==='battle'?/强化战斗/:/令咒移动/}).click();
    if(payload.effect==='move')await clickVisibleMapLocation(page,payload.targetLocationId);
    else{await capture('seal-'+payload.effect,'令咒选择效果后明确确认');await page.getByRole('button',{name:'确认使用',exact:true}).click();}
   }else if(type==='SYS_INTERACTION_CANCEL')await page.getByRole('button',{name:'取消骑乘',exact:true}).click();
   else if(type==='SYS_INTERACTION_RESPOND'){
    if(payload.optionIds){for(const id of payload.optionIds)await page.locator(quoted(id)).click();await capture('riding','骑乘候选卡面完整，描边区分选择，魔力显示预计消耗');await page.getByTestId('fate-domination-primary-action').click();}
    else if(before.sys.interaction.current?.data?.sourceId==='fate:investigation-choice'){
     const choice=page.getByTestId('fate-investigation-choice');await expect(choice).toBeVisible();
     await expect(choice.locator('button[aria-disabled="false"]')).toHaveCount(1);
     if(payload.optionId==='fate:investigation-keep')await choice.getByRole('button',{name:'保留手牌'}).click();
     else {
      const index=before.sys.interaction.current.data.fateContext.offered.findIndex((card:{id:string})=>card.id===payload.optionId);
      expect(index).toBeGreaterThanOrEqual(0);
      await choice.locator('.fd-investigation-card > button:first-child').nth(index).click();
     }
    }else if(before.sys.interaction.current?.data?.sourceId==='fate:chariot-choice'){
     const {locationId,offered}=before.sys.interaction.current.data.fateContext;
     const card=offered.find((option:{id:string;name:string})=>option.id===payload.optionId);
     expect(card).toBeDefined();
     const choice=page.getByTestId('fate-chariot-choice');
     await expect(choice).toBeVisible();
     await expect(page.getByTestId('tutorial-overlay-card')).toHaveCount(0);
     await expect(choice.locator('button[aria-disabled="false"]')).toHaveCount(1);
     await expect(choice.locator('button[aria-disabled="true"]')).toHaveCount(1);
     observedLessons.add('chariotChoice');
     await capture('chariot-offered','抽到两张事件，点亮起的一张放入战场');
     await choice.getByRole('button',{name:`选择事件 ${card.name}`,exact:true}).click();
     let selectedEventState:State|undefined;
     await expect.poll(async()=>{
      const observed=await state(page);
      const placed=observed.core.currentEvents[locationId].some((event:{id:string})=>event.id===card.id);
      if(placed)selectedEventState=observed;
      return placed;
     }).toBe(true);
     await expect(choice).toBeHidden();
     // 后续自动行动可立即跨轮：保留实际放置状态，不把跨轮截图称作放置结果。
     const afterChoice=await snapshot(page);
     trace.push({id:step.id+'-chariot-placement',action:'选择事件并由规则放入原战场',before:beforeSnapshot,
      after:{...afterChoice,authoritative:{...afterChoice.authoritative,observedPlacement:{round:selectedEventState!.core.round,locationId,eventId:card.id}}},
      assertions:[{name:'selected-event-observed-at-battlefield',actual:selectedEventState!.core.currentEvents[locationId].some((event:{id:string})=>event.id===card.id),expected:true},
       {name:'choice-closed',actual:await choice.isHidden(),expected:true}]});
    }else{
     if(!lateRefreshed){await resume(page,step.id,before.core);lateRefreshed=true;}
     await expect(page.getByTestId('tutorial-overlay-card')).toHaveCount(0);
     const choice=page.getByRole('dialog',{name:'战后恢复令咒'});
     await expect(choice).toBeVisible();
     await expect(choice.getByRole('button',{name:'恢复一枚令咒',exact:true})).toBeVisible();
     await expect(choice.getByRole('button',{name:'确认选择',exact:true})).toBeDisabled();
     await capture('lesson-postBattle',lessonCaptures.postBattle);
     const selectedChoice=choice.getByRole('button',{name:payload.optionId==='restore'?'恢复一枚令咒':'不恢复',exact:true});
     await selectedChoice.click();await expect(selectedChoice).toHaveAttribute('aria-pressed','true');
     expect((await state(page)).core).toEqual(before.core);
     await expect(choice.getByRole('button',{name:'确认选择',exact:true})).toBeEnabled();
     await capture('post-battle','选择恢复后仍需确认，当前令咒尚未变化');
     await choice.getByRole('button',{name:'确认选择',exact:true}).click();
     const resolvedChoice=await state(page);
     expect(resolvedChoice.core.players['0'].commandSpells).toBe(before.core.players['0'].commandSpells+(payload.optionId==='restore'?1:0));
    }
   }else{
    await expect(primary(page),`教程推进按钮不可用：${JSON.stringify({authoritative:await state(page),visible:await snapshot(page)})}`).toBeEnabled();
    await primary(page).click();
   }
  }else{
   if(step.id==='elimination-observe'){
    await expect(page.locator('.fd-avatar-elimination')).not.toHaveCount(0);
    await capture('eliminated-observer','淘汰状态在头像上显示红色斜杠，其余玩家继续');
    const eliminated=Object.values(before.core.players).find((player:any)=>player.eliminated) as any;
    await optionalDetail(eliminated.id,'eliminated-detail','淘汰详情保留静态身份，不显示临时威力');
    await page.getByRole('button',{name:'检视御主能力',exact:true}).click();await closeInspection(page);
    await page.getByRole('button',{name:'关闭玩家详情',exact:true}).click();
   }
   await page.getByTestId('tutorial-next-button').click();
  }
  await waitStep(page,step.id);
  let after=await state(page);
  if(step.fateCopy?.ability?.attackId==='cardSurveil'&&step.fateCommand?.type==='PLAY_SKILL'){
   expect(after.core.players['0'].locationId).toBe(step.fateCommand.payload.targetLocationId);
   await capture('effect-move-result','急行结算后，韦伯已抵达新都');
  }
  trace.push({id:step.id,action:step.fateCommand?.type??step.id,before:beforeSnapshot,after:await snapshot(page,after),assertions:[{name:'current-rule-step-completed',actual:after.sys.tutorial.step?.id!==step.id,expected:true}]});
 }
 const terminal=await state(page);
 expect(animationWaits,'需实际观察演出期间教学隐藏，不能只靠无演出的对局通过').toBeGreaterThan(0);
 for(const id of expectedLessonIds)expect(observedLessons.has(id),`未走到中文规则课程：${id}`).toBe(true);
 expect(terminal.sys.tutorial.active,`终局权威状态仍显示教程活动：${JSON.stringify({tutorial:terminal.sys.tutorial,tutorialContext:terminal.tutorialContext})}`).toBe(false);expect(terminal.sys.gameover).toBeTruthy();
 await expect(page.getByRole('region',{name:'圣杯战争结果'})).toBeVisible();
 expect({refreshed,branched,retracted,backtracked,lateRefreshed,laterDeploymentBranched}).toEqual({refreshed:true,branched:true,retracted:true,backtracked:true,lateRefreshed:true,laterDeploymentBranched:true});
 await capture('terminal','自然十一轮终局与结果');
 const beforeCompletion=await snapshot(page);
 await expect(page.getByTestId('tutorial-overlay-card'),`终局仍显示教程浮层：${JSON.stringify({authoritative:terminal.sys.tutorial,tutorialContext:terminal.tutorialContext,visible:beforeCompletion.visible})}`).toHaveCount(0);
 await page.getByTestId('rematch-back-to-lobby').click();
 await expect(page).toHaveURL(/\/$/);
 await openFateOnlineRoom(page);
 await expect(page.getByRole('region',{name:'选择御主与从者'})).toBeVisible({timeout:45000});
 expect((await state(page)).sys.tutorial.active).toBe(false);
 await expect(page.getByRole('combobox')).toHaveCount(0);await expect(page.getByRole('dialog')).toHaveCount(0);
 await chooseFateIdentity(page,'master','m_rin');await expect(page.getByTestId('fate-setup-master-m_rin')).toHaveAttribute('aria-pressed','true');
 const rinChoice=(await state(page)).core;
 await expect(page.getByLabel('御主关联组件')).toBeVisible();await expect(page.getByLabel('从者技能牌')).toHaveCount(0);
 await page.getByTestId('fate-identity-reference-gandr-shot').click();await expect(page.getByRole('button',{name:'放大阴炁弹',exact:true})).toBeVisible();
 expect((await state(page)).core).toEqual(rinChoice);
 await page.getByTestId('fate-identity-reference-gems').click();await page.getByRole('button',{name:'查看牌背',exact:true}).click();
 await expect(page.getByRole('button',{name:'放大宝石牌背',exact:true})).toBeVisible();expect((await state(page)).core).toEqual(rinChoice);
 await page.getByRole('button',{name:'查看正面',exact:true}).click();await capture('after-completion','凛的宝石、关联攻击与升华原卡同页，阅读不改变选择');
 await chooseFateIdentity(page,'master','m_kayneth');await expect(page.getByTestId('fate-identity-references')).toHaveAttribute('data-master-id','m_kayneth');
 await expect(page.locator('[data-reference-kind="independent-deck"]')).toHaveCount(3);await expect(page.getByRole('button',{name:'放大肯尼斯',exact:true})).toBeVisible();
 await page.setViewportSize({width:1366,height:768});
 const kaynethChoice=(await state(page)).core;
 await page.getByTestId('fate-identity-reference-fluid-dynamics').click();
 await expect(page.getByRole('button',{name:'放大流体力学',exact:true})).toBeVisible();
 expect((await state(page)).core).toEqual(kaynethChoice);
 await capture('identity-constrained','受限桌面滚至肯尼斯末张关联卡并阅读，候选及确认仍可达');await page.setViewportSize({width:1920,height:1080});
 await chooseFateIdentity(page,'master','m_tokiomi');await expect(page.locator('[data-reference-kind="item"]')).toHaveCount(4);
 await expect(page.locator('[data-reference-kind="skill-attack"]')).toHaveCount(1);await capture('identity-tokiomi','时臣四道具、追加技能攻击及升华资料不受三槽限制');
 await chooseFateIdentity(page,'servant','servant-rider');await expect(page.getByTestId('fate-setup-servant-servant-rider')).toHaveAttribute('aria-pressed','true');
 trace.push({id:'after-completion',action:'教程退场后正式选角仍能作出新决定',before:beforeCompletion,after:await snapshot(page),assertions:[{name:'new-master-and-servant-choice-accepted',actual:true,expected:true}]});
 await assertNoFatalFrontendErrors([{label:'fate-tutorial',diagnostics}]);
 if(deploymentMapPanned)expect(seen.has('deployment-map-pan'),'真实发生的部署拖图必须有独立画面，不能被截图白名单静默漏掉').toBe(true);
 const mainMedia=media.filter(item=>!item.auxiliary);
 const capturedStates=new Set(mainMedia.map(item=>item.key));
 expect(captureContract.requiredStates.filter(item=>!capturedStates.has(item.uiStateId)),'教程缺少必要界面原图').toEqual([]);
 const sourceIdentity=await captureEvidenceSourceIdentity(page,'fate-domination');
 const {sourceRevision}=sourceIdentity;
 const evidencePath=(item:{path:string;auxiliary?:unknown})=>item.auxiliary?item.path:path.join(run.stableDir,path.basename(item.path));
 const outOfScopeMedia=media.filter(item=>item.auxiliary).map(item=>({
  path:evidencePath(item),chainId:tutorialChainId,uiStateId:item.key,...item.auxiliary,
 }));
 await writeFile(path.join(directory,'source-identity.json'),JSON.stringify(sourceIdentity,null,2));
 await writeFile(path.join(directory,'behavior-trace.json'),JSON.stringify({
  gameId:'fate-domination',evidenceCategory:'tutorial',sourceRevision,sourceRun:run.runId,chainId:tutorialChainId,
  captureContract:{sha256:captureContractHash},status:'PASS',visualStatus:'pending',
  outcome:'固定身份从中文规则课程自然十一轮至终局，覆盖可选界面、刷新、随机回退、合法偏离和后续正式对局',
  browserContextId:'single-tutorial-context',steps:trace,outOfScopeMedia,
  uiStates:media.map(item=>({id:item.key,stepId:item.stepId,change:'panel',viewport:'desktop',viewportSize:item.viewportSize,sha256:item.sha256})),
  media:media.map(item=>({...item,path:evidencePath(item)})),terminal:{expected:true,actual:true,visible:true,visibleVerifiedBeforeRematch:true},
 },null,2));
 const stableDirectory=await promoteEvidenceScreenshotRun(run,{
  version:2,gameId:'fate-domination',evidenceCategory:'tutorial',capturePolicy:'distinct-ui-state',
  media:mainMedia.map((item,index)=>({
   path:path.relative(process.cwd(),evidencePath(item)).replace(/\\/g,'/'),chainId:tutorialChainId,chainStep:index+1,
   stage:'独特界面态',role:'main-flow',transition:item.description,uiStateId:item.key,uiChange:'panel',
   uiChangeReason:item.description,behaviorStepId:item.stepId,sourceRevision,description:item.description,effectReference:item.effectReference,
   viewport:'desktop',viewportSize:item.viewportSize,requirements:['从正式教程开局经过规则操作抵达终局'],
  })),
 });
 console.log(`Fate tutorial evidence: ${stableDirectory}`);
});

test('教程中途从正式菜单退出，进入普通对局后教程状态与门禁不污染新决策',async({page,context,baseURL},testInfo)=>{
 test.setTimeout(90000);page.setDefaultTimeout(15000);
 const run=await createEvidenceScreenshotRun(testInfo,{requireChineseName:true});await mkdir(run.stagingDir,{recursive:true});
 recordBackendRequests(context);await initContext(context,{skipImageGate:false,skipTutorial:false});
 await startSourceSession(context,baseURL!);
 await startFreshTutorialSession(context,`${testInfo.testId}-${testInfo.retry}`);
 await page.goto(baseURL+'/play/fate-domination/tutorial',{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>(window as any).__BG_TEST_HARNESS__?.state?.isRegistered?.(),undefined,{timeout:30000});
 await expect(page.getByTestId('tutorial-overlay-card')).toBeVisible({timeout:30000});
 await expect.poll(async()=>(await state(page)).sys.tutorial.step?.id).toBe('intro');
 expect((await state(page)).core.round,'退出场景教程也必须从全新第一回合开始').toBe(1);
 await expect(page.getByTestId('tutorial-next-button')).toBeVisible();await page.getByTestId('tutorial-next-button').click();
 await expect.poll(async()=>(await state(page)).sys.tutorial.step?.id).not.toBe('intro');
 expect((await state(page)).core.round,'进入第一条可见规则步骤后仍处于第一回合').toBe(1);
 const beforeExit=await snapshot(page);
 await page.getByTestId('fab-menu').locator('button[data-fab-id]').first().click();await page.getByRole('button',{name:'离开',exact:true}).click();
 await page.getByTestId('fab-panel-exit').getByRole('button',{name:/返回大厅/}).click();await expect(page).toHaveURL(/\/$/);
 await openFateOnlineRoom(page);
 await expect(page.getByRole('region',{name:'选择御主与从者'})).toBeVisible({timeout:30000});await expect(page.getByTestId('tutorial-overlay-card')).toHaveCount(0);
 await chooseFateIdentity(page,'master','m_rin');await expect(page.getByTestId('fate-setup-master-m_rin')).toHaveAttribute('aria-pressed','true');
 const sourceIdentity=await captureEvidenceSourceIdentity(page,'fate-domination');
 await writeFile(path.join(run.stagingDir,'source-identity.json'),JSON.stringify(sourceIdentity,null,2));
 await writeFile(path.join(run.stagingDir,'behavior-trace.json'),JSON.stringify({gameId:'fate-domination',evidenceCategory:'tutorial',sourceRevision:sourceIdentity.sourceRevision,sourceRun:run.runId,chainId:'fate-tutorial-exit-cleanup',status:'PASS',visualStatus:'pending',outcome:'正式菜单退出后在线房间角色选择可用',steps:[{id:'exit-and-select',action:'退出教程后在线建房并选择角色',before:beforeExit,after:{url:page.url()},assertions:[{name:'new-match-draft-selected',actual:await page.getByTestId('fate-setup-master-m_rin').getAttribute('aria-pressed'),expected:'true'}]}],uiStates:[]},null,2));
});
