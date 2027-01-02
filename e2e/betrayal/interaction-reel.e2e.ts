import { openBetrayalOnlineRoom } from './betrayalOnlineEntry';
import { openBetrayalOnlineRepresentative } from './onlineRepresentative';
import { createStoneCherubPeekabooCore, createBloodFromStoneSetupManualChoiceCore } from './stoneCherubFixture';
import { prepareMirrorCurseState, createMirrorCurseRepresentativeCore } from './mirrorCurseCoverage';
import { createMummyHeroActionCore } from './mummyHeroFixture';
import { createDustActivePossessionRuntimeCore, createCameraCaptureCore, createDustResearchAndCureSuccessRuntimeCore,
  createToothNecklaceEndTurnRuntimeCore, createHolyWaterUseReadyRuntimeCore, waitForPhysicalDiceSettled } from './betrayalTestHelpers';
import { test, expect } from '@playwright/test';
import { appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { initBetrayalContext, clickBetrayalSceneFigure, getBetrayalSceneFigurePoint,
  createRuntimeCore, createExchangeReadyRuntimeCore, createMedicalKitUseReadyRuntimeCore,
  createGunLineOfSightAttackCore, createCorpseLootReadyRuntimeCore } from './betrayalTestHelpers';
import { attachGoldenSound, recordGoldenPage } from './goldenRecording';
import { BETRAYAL_DISCOVERY_POOLS } from '../../src/games/betrayal/scenarioConfig';

test.use({ viewport:{width:1280,height:720}, launchOptions:{args:['--use-gl=angle','--use-angle=d3d11','--enable-unsafe-swiftshader']} });
const eventCases:Record<string,string>={
  discard:'轮到约拿了', stars:'夜幕众星', passage:'一条秘密通道', moss:'肉质苔癣', decline:'一瓶微尘', blessing:'片刻希望',
  four:'吊死鬼', book:'小丑房间', bottle:'一瓶微尘', vial:'一瓶微尘',
};
const reveals = {
  revealMummy: ['mummy-rampage','traitor','holy-symbol'],
  revealStone: ['blood-from-a-stone','stone-awakens','mask'],
  revealMirror: ['upon-reflection','mirror-awakens',null],
} as const;
const scenes = {
  revealMummy:createRuntimeCore, revealStone:createRuntimeCore, revealMirror:createRuntimeCore,
  ...Object.fromEntries(Object.keys(eventCases).map(key=>[key,createRuntimeCore])),
  vault:createRuntimeCore, armory:createRuntimeCore,
  mask:()=>createDustActivePossessionRuntimeCore(['mask']),
  map:()=>createDustActivePossessionRuntimeCore(['map']),
  watch:()=>createDustActivePossessionRuntimeCore(['mysterious-stopwatch']),
  refuse:createExchangeReadyRuntimeCore,
  omen:createRuntimeCore, stone:createBloodFromStoneSetupManualChoiceCore, pair:createStoneCherubPeekabooCore,
  mirror:createMirrorCurseRepresentativeCore, feather:createMirrorCurseRepresentativeCore,
  reroll: () => {
    const { core } = createMummyHeroActionCore('study-name');
    const rabbit = BETRAYAL_DISCOVERY_POOLS.possessions.item.find(c => c.id === 'rope')!;
    core.currentExplorer.inventory.push({...rabbit});
    core.currentExplorerInventory.push({...rabbit});
    core.turnStartInventoryCardIds.push(rabbit.id);
    return core;
  },
  research:createDustResearchAndCureSuccessRuntimeCore, photo:createCameraCaptureCore,
  necklace:createToothNecklaceEndTurnRuntimeCore, medicine:createHolyWaterUseReadyRuntimeCore,
  heal:createMedicalKitUseReadyRuntimeCore, trade:createExchangeReadyRuntimeCore, loot:createCorpseLootReadyRuntimeCore, chapel:createRuntimeCore, gun:createGunLineOfSightAttackCore };
for (const [name, create] of Object.entries(scenes)) test('交互实录 '+name, async ({page,context,browser})=>{
  test.setTimeout(155000);
  const dir = process.env.BETRAYAL_FILM === 'yes' ? process.env.CODEX_ARTIFACT_DIR : undefined;
  const errors:string[]=[];
  page.on('pageerror', e=>errors.push(e.message));
  page.on('console', m=>{if (/命令执行失败/.test(m.text())) errors.push(m.text());});
  await initBetrayalContext(context,{enableAudio:!!dir});
  if (dir) await attachGoldenSound(page,dir,name);
  const reveal=reveals[name as keyof typeof reveals];
  const source=create();
  const mirror=name==='mirror'||name==='feather'?prepareMirrorCurseState(source,name==='feather'):null;
  const core=mirror?.core??source;
  if(mirror) core.seatControllers=Object.fromEntries(core.playerIds.map(id=>[id,{type:'human' as const}]));
  if(name==='feather'){
    core.currentExplorer.inventory.push({...BETRAYAL_DISCOVERY_POOLS.possessions.item.find(c=>c.id==='angel-feather')!});
    core.currentExplorerInventory=[...core.currentExplorer.inventory];
    core.turnStartInventoryCardIds=core.currentExplorer.inventory.map(c=>c.id);
  }
  if(name==='loot'){
    const cards=BETRAYAL_DISCOVERY_POOLS.possessions;
    core.otherExplorers.find(e=>e.playerId==='0')!.inventory=[
      cards.item.find(c=>c.id==='camera')!, cards.omen.find(c=>c.id==='mask')!,
    ];
  }
  if(reveal){
    const [scenario,,trigger]=reveal;
    core.proposedScenarioCardId=scenario;
    const deck=core.possessionOrderByKind.omen;
    for(const id of (trigger?['omen-book','ring']:['omen-book','ring','dog','skull'])){
      const i=deck.findIndex(c=>c.id===id);
      expect(i).toBeGreaterThanOrEqual(0);
      core.currentExplorer.inventory.push(...deck.splice(i,1));
    }
    core.currentExplorerInventory=[...core.currentExplorer.inventory];
    core.turnStartInventoryCardIds=core.currentExplorer.inventory.map(c=>c.id);
    core.deckCounts.omen=deck.length;
    if(trigger) deck.sort((a,b)=>Number(b.id===trigger)-Number(a.id===trigger));
    else core.eventOrder=[BETRAYAL_DISCOVERY_POOLS.events.find(c=>c.name==='怪异的镜子')!, ...core.eventOrder];
    core.drawOrder=[trigger?'omen':'event'];
    const tile=BETRAYAL_DISCOVERY_POOLS.roomDiscoveryByFloor.ground.find(r=>r.visualId===(trigger?'ballroom':'kitchen'))!;
    core.roomDiscoveryOrderByFloor.ground=[tile];
    core.roomDiscoveryDeck=[{floor:'ground',room:tile}];
    core.currentExplorer.roomId=core.activeRoomId=core.currentExplorerRoomId='hallway';
  }
  if(eventCases[name] || name==='omen'){
    const deck=name==='omen'?'omen':'event';
    core.drawOrder=[deck];
    if(deck==='event') core.eventOrder=[BETRAYAL_DISCOVERY_POOLS.events.find(e=>e.name===eventCases[name])!];
    const tile=BETRAYAL_DISCOVERY_POOLS.roomDiscoveryByFloor.ground.find(r=>r.visualId===(deck==='omen'?'ballroom':'kitchen'))!;
    core.roomDiscoveryOrderByFloor.ground=[tile];
    core.roomDiscoveryDeck=[{floor:'ground',room:tile}];
    core.currentExplorer.roomId=core.activeRoomId=core.currentExplorerRoomId='hallway';
    if(name==='discard'){
      core.currentExplorer.inventory=BETRAYAL_DISCOVERY_POOLS.possessions.item.filter(c=>['map','medical-kit'].includes(c.id));
      core.currentExplorerInventory=[...core.currentExplorer.inventory];
      core.turnStartInventoryCardIds=core.currentExplorer.inventory.map(c=>c.id);
    }
    if(name==='vial'){
      core.currentExplorer.inventory=BETRAYAL_DISCOVERY_POOLS.possessions.omen.slice(0,2).map(c=>({...c}));
      core.currentExplorerInventory=[...core.currentExplorer.inventory];
      core.turnStartInventoryCardIds=core.currentExplorer.inventory.map(c=>c.id);
    }
    if(name==='book'){
      const book=BETRAYAL_DISCOVERY_POOLS.possessions.omen.find(c=>c.id==='omen-book')!;
      core.currentExplorer.inventory=[book];
      core.currentExplorerInventory=[book];
      core.turnStartInventoryCardIds=[book.id];
    }
  }
  if(name==='vault'||name==='armory'){
    const tile=BETRAYAL_DISCOVERY_POOLS.roomDiscoveryByFloor.ground.find(r=>r.visualId===name)!;
    core.roomDiscoveryOrderByFloor.ground=[tile];
    core.roomDiscoveryDeck=[{floor:'ground',room:tile}];
    core.currentExplorer.roomId=core.activeRoomId=core.currentExplorerRoomId='hallway';
    core.possessionOrderByKind.item=['medical-kit','map','gun'].map(id=>BETRAYAL_DISCOVERY_POOLS.possessions.item.find(c=>c.id===id)!);
  }
  if(name==='chapel'){
    core.drawOrder=['event'];
    core.eventOrder=[BETRAYAL_DISCOVERY_POOLS.events.find(e=>e.name==='外星几何')!];
    core.roomDiscoveryOrderByFloor.ground=[BETRAYAL_DISCOVERY_POOLS.roomDiscoveryByFloor.ground.find(r=>r.visualId==='chapel')!];
    core.currentExplorer.roomId=core.activeRoomId='hallway';
    core.currentExplorer.traits.sanity=4;
    core.currentExplorerTraits={...core.currentExplorer.traits};
  }
  const room=await openBetrayalOnlineRepresentative(page,context,core.currentPlayer);
  const patterns:Record<string,string>={
    reroll:'22002', pair:'2', gun:'110000', chapel:'2110', photo:'222', research:'2222',
    vial:'00', omen:'0', moss:'2222', stars:'22222', mirror:'22222',
  };
  const pattern=reveal?'222':patterns[name];
  await room.setCore(core,name==='four'
    ? pips=>pips.slice(0,3).reduce((a,b)=>a+b,0)>=3 && pips.slice(3,8).reduce((a,b)=>a+b,0)>=3
    : pattern ? pips=>pips.join('')===pattern : false,pattern?.length ?? 8);
  const state=room.readCore;
  const ui=(id:string)=>page.getByTestId('betrayal-'+id);
  await expect(ui('room-grid')).toBeVisible({timeout:30000});
  await expect(ui('turn-intro-skip')).toBeHidden({timeout:12000});
  await page.waitForTimeout(2000);
  if(await ui('scenario-reader-close').isVisible()){
    await ui('scenario-reader-close').click();
    await expect(ui('scenario-reader-dialog')).toBeHidden();
  }
  const responderId=name==='revealMummy'?'1':name==='trade'||name==='refuse'?'1':name==='gun'?core.scenarioRuntime.traitorPlayerId:null;
  const peer=responderId ? await browser.newPage({viewport:page.viewportSize()}) : null;
  const peerName=reveal?'hero':name+'Reply';
  if(peer && responderId){
    await initBetrayalContext(peer.context(),{enableAudio:!!dir});
    if(dir) await attachGoldenSound(peer,dir,peerName);
    await room.joinSeat(peer,responderId);
    await page.bringToFront();
  }
  const stopPeer=peer&&dir?await recordGoldenPage(peer,dir,peerName):null;
  let replies=0;
  const reply=async(id:string)=>{
    if(!peer) throw new Error('缺少响应席位');
    await peer.bringToFront();
    const button=peer.getByTestId('betrayal-'+id);
    await expect(button).toBeEnabled({timeout:15000});
    await button.hover();
    if(dir) await peer.waitForTimeout(750);
    await button.click({delay:dir?180:0});
    replies++;
    if(dir) await peer.waitForTimeout(950);
    await page.bringToFront();
  };
  const stop=dir?await recordGoldenPage(page,dir,name):null;
  let presses=0;
  const click=async(id:string,scene=false,target=ui(id))=>{
    await expect(target).toBeVisible({timeout:11000});
    if(dir) {
      await page.waitForTimeout(950);
      if (scene) {
        const point=await getBetrayalSceneFigurePoint(ui(id));
        await page.mouse.move(point.x,point.y,{steps:12});
      } else await target.hover();
      await page.waitForTimeout(480);
      appendFileSync(join(dir,name+'.txt'),Date.now()+' '+id+'\n');
    }
    if(scene) await clickBetrayalSceneFigure(ui(id),dir?180:0);
    else await target.click({timeout:7000,delay:dir?180:0});
    presses++;
  };
  try {
    if(reveal){
      await expect(ui('open-scenario')).toHaveCount(0);
      await expect(ui('scenario-opening-cinematic')).toHaveCount(0);
      await click('room-ground-north',true);
      await click('room-placement-confirm');
      if(!reveal[2]) await click('event-choice-confirm');
      await expect(ui('discovery-continue')).toBeEnabled({timeout:20000});
      await expect(ui('scenario-opening-cinematic')).toHaveCount(0);
      await click('discovery-continue');
      await expect.poll(async()=> (await state()).phase).toBe('haunt');
      const film=ui('scenario-opening-cinematic');
      await expect(film).toHaveAttribute('data-film',reveal[1],{timeout:15000});
      await expect(film).toHaveAttribute('data-film-stage','started',{timeout:30000});
      expect(await film.locator('video').evaluate(v=>(v as HTMLVideoElement).currentTime)).toBeLessThan(5);
      if(peer){
        const hero=peer.getByTestId('betrayal-scenario-opening-cinematic');
        await expect(hero).toHaveAttribute('data-film','waking');
        await expect(hero).toHaveAttribute('data-film-stage','started',{timeout:30000});
        await expect(hero).toHaveCount(0,{timeout:50000});
        await expect(peer.getByTestId('betrayal-scenario-book-section-heroes')).toBeVisible();
        await expect(peer.getByTestId('betrayal-scenario-objective-page')).toHaveAttribute('data-scenario-reader-scope','heroes');
        await reply('scenario-reader-close');
      }
      await expect(film).toHaveCount(0,{timeout:75000});
      await expect(ui('scenario-reader-close')).toBeVisible();
      await expect(ui('scenario-objective-page')).toHaveAttribute('data-scenario-reader-scope',peer?'traitor':'all');
      await click('scenario-reader-close');
      await expect(ui('scenario-reader-dialog')).toBeHidden();
    }else if(name==='mask'){
      await click('inventory-mask');
      await click('room-entrance-hall',true);
      await expect(ui('action-use')).toBeDisabled();
      await click('room-entrance-hall',true);
      await click('action-use');
      await expect.poll(async()=> (await state()).otherExplorers.find(e=>e.playerId==='0')?.roomId).toBe('entrance-hall');
      expect((await state()).monsters.find(m=>m.id==='feverish-active-possession-1')?.roomId).toBe('entrance-hall');
    }else if(name==='map'){
      await click('inventory-map');
      await click('room-entrance-hall',true);
      await click('action-use');
      await expect.poll(async()=> (await state()).currentExplorer.roomId).toBe('entrance-hall');
      await expect(ui('inventory-map')).toHaveCount(0);
    }else if(name==='watch'){
      await click('inventory-mysterious-stopwatch');
      await click('action-use');
      await expect.poll(async()=> (await state()).pendingExtraTurnAfterCurrentTurn?.playerId).toBe('1');
      await click('action-endTurn');
      await expect.poll(async()=> (await state()).pendingExtraTurnAfterCurrentTurn).toBeNull();
      expect((await state()).currentPlayer).toBe('1');
      await expect(ui('turn-intro-skip')).toBeHidden({timeout:15000});
    }else if(name==='refuse'){
      await click('inventory-rope');
      await click('room-occupant-hallway-1',true);
      await click('action-trade');
      await reply('trade-agreement-decline');
      await expect.poll(async()=> (await state()).pendingTradeAgreement).toBeFalsy();
      expect((await state()).currentExplorer.inventory.some(c=>c.id==='rope')).toBe(true);
    }else if(name==='vault'||name==='armory'){
      await click('room-ground-north',true);
      await click('room-placement-confirm');
      for(const card of name==='vault'?['急救包','地图']:['枪']){
        await expect(ui('discovery-continue')).toBeEnabled({timeout:20000});
        await click('discovery-continue');
        await expect.poll(async()=> (await state()).currentExplorer.inventory.map(c=>c.name)).toContain(card);
      }
      await expect(ui('discovery-panel')).toBeHidden();
    }else if(mirror){
      if(await ui('haunt-reveal-close').isVisible()) await click('haunt-reveal-close');
      await expect(ui('mirror-haunt')).toBeVisible();
      if(name==='feather'){
        await click('inventory-angel-feather');
        await click('inventory-roll-total-6');
        await click('action-use');
        await expect.poll(async()=> (await state()).nextNonCombatTraitRollTotalReplacement?.selectedTotal).toBe(6);
      }
      const panel=ui('mirror-haunt');
      for(const [label,value] of [['破咒属性',mirror.trait],['破咒预兆',mirror.omen.id]] as const){
        const field=panel.getByLabel(label);
        await click(label,false,field);
        await page.keyboard.press('Escape');
        const index=await field.locator('option').evaluateAll((opts,val)=>opts.findIndex(o=>(o as HTMLOptionElement).value===val),value);
        expect(index).toBeGreaterThan(0);
        await field.press('Home');
        for(let step=0;step<index;step++) await field.press('ArrowDown');
        await expect(field).toHaveValue(value);
      }
      await click('破咒',false,panel.getByRole('button',{name:'破咒'}));
      if(name==='feather'){
        await expect(ui('replaced-roll-notice')).toContainText('天使之羽');
        await expect(ui('recent-roll-panel')).toContainText('破咒成功');
        await click('exorcise-roll-continue');
        await expect(ui('endgame-screen')).toBeVisible({timeout:30000});
        await expect(ui('endgame-ending-narration').locator('video')).toBeVisible();
        await expect(ui('endgame-result-report')).toBeVisible({timeout:75000});
        await expect(ui('endgame-ending-narration')).toHaveCount(0);
      }else{
        await expect(ui('recent-roll-panel')).toContainText('组合不正确');
        await click('roll-continue');
        await expect(ui('recent-roll-panel')).toBeHidden();
      }
    }else if(name==='stone'){
      await click('action-bloodFromStoneSetupPlacement');
      await click('room-entrance-hall',true);
      await click('action-bloodFromStoneConfirmSetupPlacement');
      await expect.poll(async()=> (await state()).monsters.find(m=>m.id==='stone-cherub-extra-3')?.roomId).toBe('entrance-hall');
    }else if(name==='pair'){
      await click('action-use');
      await click('room-monster-entrance-hall-stone-cherub-same-room',true);
      await click('room-monster-hallway-stone-cherub-in-sight',true);
      await waitForPhysicalDiceSettled(ui('recent-roll-panel'));
      await click('roll-continue');
      await expect.poll(async()=> (await state()).monsters.map(m=>m.id)).toEqual(['stone-cherub-spared']);
    }else if(eventCases[name] || name==='omen'){
      if(name==='book'){
        await click('inventory-omen-book');
        await click('action-use');
      }
      await click('room-ground-north',true);
      await click('room-placement-confirm');
      await expect(ui('room-placement-panel')).toBeHidden();
      const advance=async()=>{
        await expect(ui('discovery-continue')).toBeEnabled({timeout:16000});
        await click('discovery-continue');
      };
      if(name==='discard'){
        await click('event-choice-card-map');
        await click('event-choice-confirm');
        await expect.poll(async()=> (await state()).currentExplorer.inventory.map(c=>c.id)).toEqual(['medical-kit']);
        if(await ui('discovery-continue').isVisible()) await advance();
      }else if(name==='stars'){
        const before=(await state()).currentExplorer.traitTracks.speed.position;
        await click('event-choice-trait-speed');
        if(await ui('event-choice-confirm').isVisible()) await click('event-choice-confirm');
        await waitForPhysicalDiceSettled(ui('recent-roll-panel'));
        await advance();
        await expect.poll(async()=> (await state()).currentExplorer.traitTracks.speed.position).toBe(before+1);
      }else if(name==='four'){
        for(const trait of ['might','speed','knowledge','sanity']){
          await click('event-choice-trait-'+trait);
          await waitForPhysicalDiceSettled(ui('recent-roll-panel').filter({visible:true}).last());
        }
        await click('event-choice-trait-knowledge');
        await click('event-choice-confirm');
        await expect.poll(async()=> (await state()).recentAllTraitCheck?.results.length).toBe(4);
      } else if(name==='moss'||name==='decline'||name==='bottle'||name==='vial'){
        await click(name==='decline'?'event-choice-decline':'event-choice-confirm');
        if(name==='bottle') await expect(ui('discovery-visible-detail')).toContainText('0 点');
        if(name==='vial') await waitForPhysicalDiceSettled(ui('recent-roll-panel'));
        await advance();
        if(name==='moss'){
          const before=(await state()).currentExplorer.traitTracks.knowledge.position;
          await click('event-choice-trait-knowledge');
          await click('event-choice-confirm');
          await expect.poll(async()=> (await state()).currentExplorer.traitTracks.knowledge.position).toBe(before+1);
          if(await ui('discovery-continue').isVisible()) await advance();
        }
      } else if(name==='passage'||name==='book'){
        await click('event-roll-start');
        await waitForPhysicalDiceSettled(ui('recent-roll-panel'));
        await advance();
        if(name==='passage'){
          const target=page.locator('[data-testid^="betrayal-room-event-choice-target-"]').first();
          await expect(target).toBeVisible();
          const destination=(await target.getAttribute('data-testid'))!.slice('betrayal-room-event-choice-target-'.length);
          await click('room-'+destination,true);
          await advance();
          await expect(ui('room-marker-'+destination+'-secret-passage')).toHaveCount(1);
        }
      } else {
        await advance();
        if(name==='blessing') await expect(ui('room-marker-ground-north-blessing')).toHaveCount(1);
      }
      await expect(ui('discovery-panel')).toBeHidden();
      await expect(ui('event-choice-panel')).toBeHidden();
      await expect.poll(async()=> (await state()).pendingEventRollResolution).toBeFalsy();
      await expect(ui('action-endTurn')).toBeEnabled();
    } else if(name==='reroll'){
      await click('action-use');
      const roll=ui('recent-roll-panel');
      await expect(roll).toContainText('未取得知识标记');
      await waitForPhysicalDiceSettled(roll);
      await click('inventory-rope');
      await click('house-dice-reroll-target-2');
      await click('roll-modifier-confirm');
      await expect.poll(async()=> (await state()).scenarioRuntime.mummy?.trueNameFound).toBe(true);
      await expect(roll).toContainText('取得第 1 枚知识标记');
      await click('roll-continue');
      await expect(roll).toBeHidden();
    } else if(name==='research'){
      await click('action-use');
      await expect.poll(async()=> (await state()).scenarioRuntime.dust?.researchRoomIds).toContain('ground-north');
      await waitForPhysicalDiceSettled(ui('recent-roll-panel'));
      await click('roll-continue');
      await expect(ui('action-use')).toContainText('治愈灰尘');
    } else if(name==='photo'){
      await expect(ui('action-use')).toContainText('拍摄');
      await click('action-use');
      await expect.poll(async()=> (await state()).scenarioRuntime.magicCamera?.capturedEssencePlayerIds).toContain('0');
      await expect(ui('room-haunt-token-hallway-magic-camera-essence-hero-0')).toHaveCount(0);
      await waitForPhysicalDiceSettled(ui('recent-roll-panel'));
      await click('roll-continue');
      await expect(ui('recent-roll-panel')).toBeHidden();
    } else if(name==='necklace'){
      await click('action-endTurn');
      await expect(ui('event-choice-card-front-atlas')).toBeVisible();
      await expect(ui('event-choice-panel')).toContainText('物品牌');
      await click('event-choice-trait-might');
      await click('event-choice-confirm');
      await expect.poll(async()=> (await state()).currentPlayer).toBe('1');
      expect((await state()).otherExplorers.find(e=>e.playerId==='0')?.traitTracks.might.position).toBe(1);
    } else if(name==='medicine'){
      await click('inventory-holy-water');
      await click('action-use');
      await expect.poll(async()=> (await state()).currentExplorer.inventory.map(c=>c.id)).not.toContain('holy-water');
      await expect(ui('inventory-holy-water')).toHaveCount(0);
    } else if(name==='trade'){
      await click('inventory-rope');
      await click('room-occupant-hallway-1',true);
      await click('trade-return-card-map');
      await click('action-trade');
      await expect.poll(async()=> (await state()).pendingTradeAgreement?.targetPlayerId).toBe('1');
      await reply('trade-agreement-accept');
      await expect.poll(async()=> (await state()).currentExplorer.inventory.map(c=>c.id)).toContain('map');
      await expect.poll(async()=> (await state()).otherExplorers.find(e=>e.playerId==='1')?.inventory.map(c=>c.id)).toContain('rope');
      await expect(ui('inventory-map')).toBeVisible();
    } else if(name==='heal'){
      const before=(await state()).otherExplorers.find(e=>e.playerId==='1')!.traits;
      await click('inventory-medical-kit');
      await click('room-occupant-hallway-1',true);
      await expect(ui('action-use')).toBeEnabled();
      await click('action-use');
      await expect(ui('inventory-medical-kit')).toHaveCount(0);
      await expect.poll(async()=> (await state()).otherExplorers.find(e=>e.playerId==='1')!.traits.might).toBeGreaterThan(before.might);
    } else if(name==='loot'){
      await click('action-trade');
      await click('corpse-loot-card-mask');
      await click('action-trade');
      await expect(ui('inventory-mask')).toBeVisible();
      await expect(ui('inventory-mask-front-atlas')).toBeVisible();
    } else if(name==='gun'){
      await click('attack-weapon-gun');
      await click('action-use');
      await expect(ui('line-of-sight-overlay')).toBeVisible();
      await click('room-occupant-entrance-hall-'+core.scenarioRuntime.traitorPlayerId,true);
      await expect(ui('recent-roll-panel')).toBeVisible();
      await expect(ui('room-latest-feedback')).toContainText('使用枪');
      await click('roll-continue');
      await expect(ui('recent-roll-panel')).toBeHidden();
      const before = (await state()).otherExplorers.find(e=>e.playerId===core.scenarioRuntime.traitorPlayerId)!.traitTracks.might.position;
      await reply('damage-allocation-trait-might-increase');
      await reply('damage-allocation-trait-might-increase');
      await reply('damage-allocation-confirm');
      await expect(ui('damage-allocation-panel')).toBeHidden();
      await expect.poll(async()=> (await state()).otherExplorers.find(e=>e.playerId===core.scenarioRuntime.traitorPlayerId)!.traitTracks.might.position).toBe(before-2);
    } else {
      await click('toggle-room-view');
      await expect(page.locator('[data-room-tiles]').first()).toHaveAttribute('data-room-tiles', /^[1-9]/);
      await click('toggle-room-view');
      await expect(page.locator('[data-room-tiles]').first()).toHaveAttribute('data-room-tiles','0');
      await click('room-ground-north',true);
      await expect(ui('room-placement-entry-label')).toContainText(/礼拜堂.*事件牌.*神志 \+1/);
      await click('room-placement-confirm');
      await click('event-roll-start');
      await expect(ui('recent-roll-rolling-label').first()).toBeVisible();
      await expect(ui('room-reward')).toHaveCount(0);
      await expect(ui('recent-roll-result-stage').first()).toBeVisible();
      await expect(ui('discovery-continue')).toBeEnabled();
      await click('discovery-continue');
      await expect(ui('room-reward')).toHaveText('礼拜堂 · 神志 +1');
      if (dir) await page.waitForTimeout(1000);
      await expect(ui('discovery-card-bounds')).toHaveCount(0);
      await expect(ui('discovery-panel')).not.toContainText('事件牌 外星几何');
      await click('discovery-continue');
      await expect(ui('room-reward')).toHaveCount(0);
      if(await ui('discovery-continue').isVisible()) await click('discovery-continue');
    }
    if(dir) await page.waitForTimeout(2700);
    expect(errors).toEqual([]);
  } finally {
    const responses=await stopPeer?.();
    await peer?.close();
    const inputs=await stop?.();
    if(responses && !test.info().errors.length) expect(responses).toHaveLength(replies);
    if(inputs && !test.info().errors.length) expect(inputs).toHaveLength(presses);
  }
});

test('交互实录 enterHouse',async({page,context})=>{
  test.setTimeout(120000);
  const dir=process.env.BETRAYAL_FILM==='yes'?process.env.CODEX_ARTIFACT_DIR:undefined;
  const ui=(id:string)=>page.getByTestId('betrayal-'+id);
  const films:string[]=[];
  page.on('request',req=>{if(req.url().includes('/films/narrated/')) films.push(req.url());});
  await initBetrayalContext(context,{enableAudio:!!dir});
  if(dir) await attachGoldenSound(page,dir,'enterHouse');
  await openBetrayalOnlineRoom(page,context,true);
  await expect(ui('character-confirm')).toBeEnabled({timeout:40000});
  const stop=dir?await recordGoldenPage(page,dir,'enterHouse'):null;
  const click=async(id:string)=>{
    await ui(id).hover({timeout:8000});
    if(dir) await page.waitForTimeout(950);
    await ui(id).click({delay:150});
  };
  try{
    const quick=await ui('character-select-screen').getAttribute('data-local-entry')==='true';
    if(!quick) await click('character-confirm');
    await click('character-scenario-button');
    await expect(ui('scenario-detail-toggle')).toHaveCount(0);
    await expect(ui('scenario-select-dialog')).not.toContainText(/真名|驱逐法术|彼此对望|破解镜中/);
    await click('scenario-option-mummy-rampage');
    await click('scenario-select-current');
    const start=ui('character-confirm').filter({hasText:'开始剧本'}).and(page.locator(':enabled'));
    await expect(start.or(ui('room-grid')).first()).toBeVisible({timeout:30000});
    if(await start.isVisible()) await click('character-confirm');
    await expect(ui('room-grid')).toHaveAttribute('data-visible-explorer-models','3',{timeout:40000});
    await expect(ui('open-scenario')).toHaveCount(0);
    await expect(ui('scenario-opening-cinematic')).toHaveCount(0);
    expect(films).toEqual([]);
    if(dir) await page.waitForTimeout(2600);
  }finally{await stop?.();}
});
