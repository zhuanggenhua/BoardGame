import { expect, test, type Locator, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { getEvidenceScreenshotPath } from '../framework/evidenceScreenshots';
import { assertNoFatalFrontendErrors } from '../helpers/common';
import { buildQidahenActionWindowEntryState } from '../../src/games/qidahen/domain/actionWindowEntryState';
import { syncQidahenRuntimeInteractionState } from '../../src/games/qidahen/domain/runtimeInteractions';
import { buildInitialCardPiles } from '../../src/games/qidahen/domain/handCardState';
import { buildFactionTroopStack, buildRegularTroopStack } from '../../src/games/qidahen/domain/troopStacks';
import { syncQidahenCorePieceCollections } from '../../src/games/qidahen/domain/coreDerivedState';
import { getQidahenDirectedPassageRule } from '../../src/games/qidahen/domain/movement';
import { getQidahenEffectiveVpByFaction } from '../../src/games/qidahen/domain/victoryResolution';
import { buildPendingTargetAction } from '../../src/games/qidahen/domain/pendingTargetActionBuilder';
import { campaignPoint } from './raidTestHelpers';
import { buildInitialQidahenKoreaPile, drawQidahenKoreaCards } from '../../src/games/qidahen/domain/koreaCardState';
import { isQidahenHanRuntimeRegionId, isQidahenMongolRuntimeRegionId, isQidahenJurchenRuntimeRegionId } from '../../src/games/qidahen/domain/regionEthnicity';
import { isQidahenCityRuntimeRegion } from '../../src/games/qidahen/domain/regionConfig';
import { openBattleRoom } from './battleRoom';

if (process.platform === 'win32') test.use({launchOptions:{args:['--enable-gpu','--use-angle=d3d11']}});
const cases = [
    ['mongol',1614,'attack',0],['ming',1633,'edict',1,'pardon'],
    ['jin',1605,'supply',0],['jin',1606,'supply',0],['jin',1607,'supply',0],['jin',1609,'supply',0],
    ['jin',1703,'order',0,'skip'],['jin',1703,'order',0,'take'],['jin',1700,'order',0],
    ['ming',1700,'order',0,'anchor'],['jin',1701,'order',0],['jin',1701,'order',0,'sea'],['jin',1701,'order',0,'joint'],['mongol',1625,'jade',0],
    ['mongol',1621,'coup',0,'both'], ['mongol',1623,'council',0,'return'],
    ['jin',1608,'map',0,'new'],['mongol',1613,'map',0,'new'],
    ['ming',1637,'map',0], ['jin',1608,'map',0], ['mongol',1613,'map',0], ['ming',1631,'map',0],
    ['jin',1600,'intrigue',2], ['mongol',1623,'council',0],
    ['jin',1630,'trade',0], ['ming',1633,'edict',1], ['mongol',1621,'coup',0],
] as const;
for (const touch of [false,true]) test('七大恨 · 事件牌支付与跨席应答 · '+(touch?'横屏触控':'桌面'), async ({browser,baseURL},info) => {
    test.setTimeout(420000);
    const room = await openBattleRoom(browser,baseURL,undefined,touch);
    const press = (l:Locator) => touch ? l.tap({timeout:7000}) : l.click({timeout:7000});
    const ui = (p:Page,id:string) => p.getByTestId('qidahen-'+id);
    const awaitTurn = async (p:Page, next:Locator) => {
        await p.bringToFront();
        const skip=ui(p,'watch-skip');
        await expect(next.or(skip).first()).toBeVisible({timeout:20000});
        if(!await next.isVisible() && await skip.isVisible()){
            try { await press(skip); } catch(e) { if(await skip.isVisible())throw e; }
        }
        await expect(next).toBeVisible({timeout:18000});
    };
    const snap = async (p:Page,name:string) => {
        const path = getEvidenceScreenshotPath(info,(touch?'触屏':'桌面')+name,{requireChineseName:true,format:'png'});
        mkdirSync(dirname(path),{recursive:true});
        await p.screenshot({path,animations:'disabled'});
    };
    try {
        const base = await room.read();
        const failures:string[]=[];
        const batch=cases.filter(c=>!process.env.QH_CASES||process.env.QH_CASES.split(',').includes(String(c[1])));
        expect(batch.length).toBeGreaterThan(0);
        for (const [side,num,scene,cost,branch] of batch) await test.step(String(num)+(branch??''), async()=>{
            const core = structuredClone(room.opening);
            const matches=num===1605?isQidahenHanRuntimeRegionId:num===1606?isQidahenJurchenRuntimeRegionId:isQidahenMongolRuntimeRegionId;
            if(scene==='supply'){
                for(const a of core.factions.jin.armaments) if(a.id.endsWith('-banners')) a.level=num===1609&&a.id==='manzhou-banners'?1:0;
                if(num!==1609) for(const r of core.regions.filter(r=>!r.isLogicalRegion&&!isQidahenCityRuntimeRegion(r.id)&&matches(r.id)&&r.id!=='city-region-14').slice(0,2)) r.controller='jin';
                // 察哈尔是蒙古首都。强行改属后金会立即触发军事胜利。
            }
            if(num===1614||branch==='pardon'){
                const sites=num===1614?[['city-region-21','mongol',3],['city-region-1','ming',2]] as const
                    :[['jinzhou','ming',2],['city-region-25','jin',2],['city-region-24','ming',1]] as const;
                for(const [id,f,n] of sites)Object.assign(core.regions.find(r=>r.id===id)!,{controller:f,controlLabel:core.factions[f].name,troops:n,specialTroops:[buildRegularTroopStack(f,id,n)]});
                Object.assign(core,syncQidahenCorePieceCollections(core));
            }
            if(branch==='sea'){
                for(const [id,f] of [['city-region-29','jin'],['city-region-18','ming']] as const)
                    Object.assign(core.regions.find(r=>r.id===id)!,{controller:f,controlLabel:core.factions[f].name,troops:1,specialTroops:[buildFactionTroopStack(f,id,'cavalry',1)]});
                Object.assign(core,syncQidahenCorePieceCollections(core));
            }
            if(branch==='joint'){
                for(const id of ['city-region-29','city-region-28-jizhen'])Object.assign(core.regions.find(r=>r.id===id)!,
                    {controller:'jin',controlLabel:'后金',troops:2,specialTroops:[buildRegularTroopStack('jin',id,2)]});
                Object.assign(core,syncQidahenCorePieceCollections(core));
            }
            if(branch==='anchor'){
                const site=core.regions.find(r=>r.id==='xian-xing')!;
                for(const r of core.regions)if(site.adjacentRegionIds.includes(r.id)&&site.boundaryTypeByRegionId[r.id]!=='coast')
                    Object.assign(r,{controller:'neutral',troops:0,specialTroops:[]});
                Object.assign(site,{controller:'jin',controlLabel:core.factions.jin.name,troops:1,specialTroops:[buildRegularTroopStack('jin',site.id,1)]});
                Object.assign(core,syncQidahenCorePieceCollections(core));
            }
            if(scene==='jade'){
                for(const id of ['city-region-20','city-region-26'])Object.assign(core.regions.find(r=>r.id===id)!,{controller:side,controlLabel:core.factions[side].name,troops:0,population:0,specialTroops:[]});
                Object.assign(core.regions.find(r=>r.id==='city-region-24')!,{controller:'jin',controlLabel:'后金',troops:3,specialTroops:[buildRegularTroopStack('jin','city-region-24',3)]});
                Object.assign(core,syncQidahenCorePieceCollections(core));
            }
            const piles = buildInitialCardPiles(core.factions,true);
            Object.assign(core,piles,{specialCardsEnabled:true,drawPileCount:piles.factions.ming.drawPileCount});
            if(scene==='order'){
                core.koreaDrawPile=buildInitialQidahenKoreaPile();
                const [source]=core.koreaDrawPile.splice(core.koreaDrawPile.findIndex(c=>c.cardDefId==='qidahen-korea-'+num),1);
                core.koreaDrawPile.unshift(source);
                Object.assign(core,drawQidahenKoreaCards(core,side,1));
                if(num===1703){
                    Object.assign(core,drawQidahenKoreaCards(core,'ming',2));
                    core.regions.find(r=>r.id==='city-region-29')!.controller=side;
                }
            }
            const owner = core.factions[side];
            const pageFor = (f:'ming'|'jin'|'mongol') => room.players.find(p=>p.id===core.factions[f].playerId)!.page;
            const p = pageFor(side);
            const target = side === 'jin' ? 'ming' : 'jin';
            const other = pageFor(target);
            Object.assign(core,buildQidahenActionWindowEntryState(side,{selectedRegionId:'song-jin'}),{
                currentPlayer:owner.playerId,actionWheelPosition:'wheel-hire',
                currentFactionOrder:[side,...core.currentFactionOrder.filter(f=>f!==side)],
            });
            const index = owner.drawPile.findIndex(c=>c.cardDefId?.startsWith('qidahen-atlas05-'+num+'-'));
            const first = core.handCards.findIndex(c=>c.faction===side);
            if (index>=0) [core.handCards[first],owner.drawPile[index]]=[owner.drawPile[index],core.handCards[first]];
            const hand = core.handCards.filter(c=>c.faction===side);
            const card = hand.find(c=>c.cardDefId==='qidahen-korea-'+num||c.cardDefId?.startsWith('qidahen-atlas05-'+num+'-'))!;
            expect(card).toBeDefined();
            if(branch==='return'){
                const [hero]=core.factions.mongol.characters.splice(core.factions.mongol.characters.findIndex(c=>c.id==='mongol-choghtu-taiji'),1);
                core.factions.ming.characters.push({...hero,inPlay:true,removedFromGame:false,defeatMarkers:1});
            }
            if(branch==='both') core.factions.jin.characters.forEach((h,i)=>{h.inPlay=i===0;h.removedFromGame=false});
            if(num===1600) core.factions.ming.characters[0].inPlay=true;
            if(scene==='map')core.actionWheelPosition=branch==='new'?'wheel-diplomacy-hire-2':'wheel-diplomacy';
            await room.inject(syncQidahenRuntimeInteractionState({...base,core}),0);
            const wheel=ui(p,'wheel-move-target-move-1-free');
            const main=ui(p,'hand-card-'+card.id);
            await awaitTurn(p,wheel);
            await press(wheel);
            if(scene==='map'){
                await expect.poll(async()=>(await room.read()).core.actionWheelPosition).toBe(branch==='new'?'wheel-new-year':'wheel-midyear');
                await expect(ui(p,'turn-option-finish-slot')).toBeVisible();
            }else await expect(ui(p,'turn-option-diplomacy')).toBeVisible({timeout:18000});
            await press(main);
            const confirm = ui(p,'action-payment-confirm');
            const area = num===1608||num===1637?'city-region-14':'city-region-13';
            const clickLand=async(actor:Page,id:string)=>{
                const point=await campaignPoint(actor,id);
                if(touch)await actor.touchscreen.tap(point.x,point.y);else await actor.mouse.click(point.x,point.y);
            };
            if(num===1614){
                await expect(confirm).toBeDisabled();
                const overlay=ui(p,'map-region-mask-overlay');
                for(const id of ['city-region-21','city-region-1']){
                    await expect(overlay).toHaveAttribute('data-qidahen-candidate-region-ids',new RegExp(id+'(?:[|]|$)'));
                    await clickLand(p,id);
                    await expect.poll(async()=>{const c=(await room.read()).core;return id==='city-region-21'?c.regionFocusState.lockedSourceRegionId:c.explicitRegionId;}).toBe(id);
                }
            }
            if(scene==='map'){
                await expect(confirm).toBeDisabled();
                if(branch==='new'){
                    await expect(ui(p,'action-payment-status')).toContainText('新年');
                    await snap(p,num+'新年禁用');
                    await press(ui(p,'action-payment-cancel'));
                    await expect(confirm).toBeHidden();
                    expect((await room.read()).core.handCards.some(c=>c.id===card.id)).toBe(true);
                    return;
                }
                const overlay=ui(p,'map-region-mask-overlay');
                await expect(overlay).toHaveAttribute('data-qidahen-candidate-region-ids',new RegExp(area+'(?:[|]|$)'));
                const ids=(await overlay.getAttribute('data-qidahen-candidate-region-ids'))!.split('|');
                expect(ids.every(id=>(num===1608||num===1637?isQidahenMongolRuntimeRegionId:isQidahenJurchenRuntimeRegionId)(id))).toBe(true);
                for(const id of num===1631?[ids.filter(r=>r!==area).at(-1)!,area]:[area]){
                    await expect.poll(async()=>{
                        const point=await campaignPoint(p,id);
                        if(touch)await p.touchscreen.tap(point.x,point.y);
                        else await p.mouse.click(point.x,point.y);
                        return (await room.read()).core.explicitRegionId;
                    },{timeout:6500,intervals:[600,900]}).toBe(id);
                }
            }
            for(const fee of hand.filter(c=>c.id!==card.id).slice(0,cost)) {
                await expect(confirm).toBeDisabled();
                await press(ui(p,'hand-card-'+fee.id));
            }
            await expect(confirm).toBeEnabled();
            await snap(p,num+card.label+(branch??'')+'出牌');
            await press(confirm);
            const choose = async (actor:Page,id:string,step:string) => {
                const panel=ui(actor,'special-event');
                await awaitTurn(actor,panel);
                const art=panel.locator('[data-scene="'+scene+'"]');
                await expect(art).toBeVisible();
                await art.evaluate(async el=>{
                    const img=new Image();
                    img.src=getComputedStyle(el).backgroundImage.slice(5,-2);
                    await img.decode();
                });
                const option=ui(actor,'event-option-'+id);
                const ok=ui(actor,'event-confirm');
                await expect(ok).toBeDisabled();
                await press(option);
                await expect(option).toHaveAttribute('aria-pressed','true');
                await press(panel.getByRole('button',{name:'查阅原牌'}));
                await press(panel.getByRole('button',{name:'收起原牌'}));
                await expect(option).toHaveAttribute('aria-pressed','true');
                await expect(ok).toBeInViewport();
                await snap(actor,card.label+step);
                await press(ok);
                await expect(option).toBeHidden();
            };
            const read=async()=>(await room.read()).core;
            if(num===1614){
                await expect.poll(async()=>(await read()).pendingTargetAction).toMatchObject({attackBoundaryType:'plain',targetRuntimeRegionId:'city-region-1'});
                expect(getQidahenDirectedPassageRule(await read(),'city-region-21','city-region-1','mongol')?.boundaryType).toBe('wall-convex');
                await snap(p,'翻山越岭越墙');
                const next=await read();
                Object.assign(next,buildQidahenActionWindowEntryState(side,{selectedRegionId:'city-region-1'}),{
                    currentPlayer:owner.playerId,explicitRegionId:'city-region-1',selectedActionId:'raid',confirmedActionId:'raid',pendingTargetAction:null,
                });
                next.regionFocusState.lockedSourceRegionId='city-region-21';
                const ordinary=buildPendingTargetAction(next,side,'raid',next.regions.find(r=>r.id==='city-region-1'),'city-region-1');
                expect(ordinary).toMatchObject({sourceRegionId:'city-region-21',attackBoundaryType:'wall-convex',battleWidth:1});
                Object.assign(next,{pendingTargetAction:ordinary,confirmedActionId:null,turnPhase:'resolve-pending',factionActionUsed:true});
                await room.inject(syncQidahenRuntimeInteractionState({...base,core:next}),0);
                await awaitTurn(pageFor('ming'),ui(pageFor('ming'),'resolve-pending-action-defender-fight'));
                await expect(ui(pageFor('ming'),'raid-intent')).toContainText('长城');
                await snap(pageFor('ming'),'1614普通越墙对照');
                return;
            }
            if(scene==='jade'){
                const inspect=async(actor:Page,f:'mongol'|'jin')=>{
                    await press(ui(actor,'player-'+f));
                    const event=ui(actor,'inspect-event-'+card.cardDefId);
                    await expect(event).toContainText('玉匣出土');
                    await press(event);
                    await expect(event).toHaveAttribute('aria-expanded','true');
                    await snap(actor,'1625'+f);
                    await press(ui(actor,'player-'+f));
                };
                await expect.poll(async()=>(await read()).activeEventCards.find(c=>c.cardDefId===card.cardDefId)?.ownerFactionId).toBe(side);
                const played=await read();
                expect(getQidahenEffectiveVpByFaction(played,side)).toBe(getQidahenEffectiveVpByFaction(core,side)+1);
                await inspect(p,side);
                // 第二个入口为战后处理，沿用上一步打出的实体牌。
                const id='city-region-26';
                Object.assign(played,buildQidahenActionWindowEntryState('jin',{selectedRegionId:id}),{currentPlayer:played.factions.jin.playerId,turnPhase:'post-battle-decision',selectedActionId:'raid',wheelActionUsed:true});
                played.postBattleSelection={actionId:'raid',battleMode:'field',attackerFactionId:'jin',sourceRegionId:'city-region-24',sourceRegionName:'宁远',
                    targetRegionId:id,targetRegionName:'鄂尔多斯部',targetRuntimeRegionId:id,committedTroops:3,survivingTroops:2,attackerLosses:1,movementProfileId:null,
                    attackerCasualtyPriority:'highest-level',originalController:side,originalControlLabel:owner.name,title:'战后处理',summary:'鄂尔多斯部',
                    choices:[{id:'occupy',mode:'occupy',regionId:id,plunderPopulation:0,plunderSource:null,label:'占领鄂尔多斯部',detail:'留守'}]};
                await room.inject(syncQidahenRuntimeInteractionState({...base,core:played}),0);
                await awaitTurn(other,ui(other,'post-battle-mode-occupy'));
                for(const key of ['mode-occupy','choice-occupy','confirm'])await press(ui(other,'post-battle-'+key));
                await expect.poll(async()=>(await read()).activeEventCards.find(c=>c.cardDefId===card.cardDefId)?.ownerFactionId).toBe('jin');
                const end=await read();
                expect(getQidahenEffectiveVpByFaction(end,'jin')).toBe(getQidahenEffectiveVpByFaction({...end,activeEventCards:end.activeEventCards.filter(c=>c.cardDefId!==card.cardDefId)},'jin'));
                await inspect(other,'jin');
                return;
            }
            if(scene==='order'||scene==='supply'){
                const panel=ui(p,scene==='order'?'field-order':'event-supply');
                await expect(panel).toBeVisible({timeout:5000});
                const options=panel.locator('[data-testid^="qidahen-event-option-"]');
                const pick=async(id:string,step:string)=>{
                    const choice=ui(p,'event-option-'+id);
                    await press(choice);
                    await expect(choice).toHaveAttribute('aria-pressed','true');
                    await snap(p,num+step);
                    await press(ui(p,'event-confirm'));
                    await expect(panel.locator('button.qh-alternative[aria-pressed="true"]')).toHaveCount(0,{timeout:5000});
                };
                const optionId=async(i=0)=>(await options.nth(i).getAttribute('data-testid',{timeout:3000}))!.slice('qidahen-event-option-'.length);
                if(num===1703){
                    await pick('ming','指定'+branch);
                    await expect(ui(pageFor('mongol'),'field-order')).toBeHidden();
                    await expect(ui(pageFor('ming'),'field-order')).toBeHidden();
                    const [a,b]=core.handCards.filter(c=>c.originDeck==='korea'&&c.faction==='ming');
                    await pick(a.id,'取牌'+branch);
                    await pick(branch==='skip'?'skip':b.id,'第二张'+branch);
                    await expect.poll(async()=>(await read()).handCards.find(c=>c.id===b.id)?.faction).toBe(branch==='skip'?'ming':'jin');
                    expect((await read()).handCards.find(c=>c.id===a.id)?.faction).toBe('jin');
                }else if(num===1700){
                    const area=branch==='anchor'?'xian-xing':await optionId();
                    await pick(area,branch==='anchor'?'船锚选区':'动乱目标');
                    if(branch==='anchor')await expect.poll(async()=>(await read()).fieldOrder?.kind).toBe('hire');
                    const order=(await read()).fieldOrder;
                    if(order?.kind==='retreat'){
                        const defender=pageFor(order.actor);
                        const choices=ui(defender,'field-order').locator('[data-testid^="qidahen-event-option-"]');
                        await awaitTurn(defender,choices.first());
                        await expect(ui(p,'field-order')).toBeHidden();
                        const dest=(await choices.first().getAttribute('data-testid'))!.slice('qidahen-event-option-'.length);
                        const before=core.regions.find(r=>r.id===dest)!.troops;
                        await press(choices.first());
                        await expect(choices.first()).toHaveAttribute('aria-pressed','true');
                        await snap(defender,'1700撤离');
                        await press(ui(defender,'event-confirm'));
                        await expect.poll(async()=>(await read()).regions.find(r=>r.id===dest)?.troops).toBe(before+1);
                        await awaitTurn(p,ui(p,'event-option-infantry'));
                    }
                    await pick('infantry',branch==='anchor'?'无路建兵':'雇佣兵');
                    await expect.poll(async()=>(await read()).regions.find(r=>r.id===area)).toMatchObject({controller:side,diplomacyMarkerSide:'vassal',troops:1,specialTroops:expect.arrayContaining([expect.objectContaining({level:2,troopKind:'infantry'})])});
                    if(branch==='anchor')await snap(p,'1700船锚结算');
                }else if(branch==='sea'){
                    await pick('city-region-29dispatch-cavalry','水师骑兵');
                    const destination='city-region-18';
                    await expect.poll(async()=>(await read()).wheelDispatchProgress?.candidates.map(c=>c.targetRuntimeRegionId)).toContain(destination);
                    await snap(p,'1701水路候选');
                    await clickLand(p,destination);
                    await expect.poll(async()=>(await read()).pendingTargetAction).toMatchObject({waterRaid:true,targetRuntimeRegionId:destination});
                    const defender=pageFor('ming');
                    await awaitTurn(defender,ui(defender,'resolve-pending-action-defender-fight'));
                    expect((await read()).regions.find(r=>r.id==='xian-xing')?.controller).toBe('ming');
                    await expect(ui(defender,'resolve-pending-action-cavalry-evasion:xian-xing')).toHaveCount(0);
                    await snap(defender,'1701不能水路避战');
                    await press(ui(defender,'resolve-pending-action-defender-fight'));
                    await expect.poll(async()=>(await read()).pendingTargetAction?.tacticWindow?.phase).toBe('commit');
                    for(let i=0;i<2;i++){
                        const w=(await read()).pendingTargetAction?.tacticWindow;
                        if(w?.phase!=='commit')break;
                        const actor=pageFor(w.actor);
                        await awaitTurn(actor,ui(actor,'resolve-pending-action-tactic-pass'));
                        await press(ui(actor,'resolve-pending-action-tactic-pass'));
                        await expect.poll(async()=>(await read()).pendingTargetAction?.tacticWindow).not.toEqual(w);
                    }
                    await awaitTurn(p,ui(p,'resolve-pending-action'));
                    await expect(ui(p,'resolve-pending-action-cavalry-plunder')).toHaveCount(0);
                    await snap(p,'1701不能劫掠');
                }else if(branch==='joint'){
                    await pick('assault:city-region-22','合攻东江');
                    await pick('back','改选');
                    await pick('assault:city-region-22','重新合攻');
                    const chooseArmy=async(name:string)=>{
                        const option=options.filter({hasText:name}).first();
                        const id=(await option.getAttribute('data-testid',{timeout:6000}))!.slice('qidahen-event-option-'.length);
                        await pick(id,name+'选兵');
                        return id;
                    };
                    const water=await chooseArmy('汉城');
                    const land=await chooseArmy('蓟镇');
                    await expect.poll(async()=>(await read()).pendingTargetAction).toMatchObject({
                        battleWidth:2,waterRaid:true,committedTroops:2,forceCommitments:[
                            {committedTroops:1,selectedSpecialPieceIds:[water]},{committedTroops:1,selectedSpecialPieceIds:[land]}]});
                    const defender=pageFor('ming');
                    await awaitTurn(defender,ui(defender,'resolve-pending-action-defender-hold-city'));
                    await press(ui(defender,'resolve-pending-action-defender-hold-city'));
                    await expect.poll(async()=>(await read()).pendingTargetAction).toMatchObject({battleMode:'city',battleWidth:2});
                    await snap(defender,'1701城战');
                }else if(num===1701){
                    const source=await optionId();
                    await pick(source,'水师出发');
                    await expect.poll(async()=>(await read()).turnPhase).toBe('dispatch-targeting');
                    const state=await read();
                    expect(state.navy).toBe(side);
                    expect(state.wheelDispatchProgress?.candidates.length).toBeGreaterThan(0);
                    await snap(p,'1701调度');
                }else if(num===1609){
                    const a=await optionId(),b=await optionId(1);
                    for(const id of [a,b]){
                        await expect(ui(p,'event-option-skip')).toHaveCount(0);
                        await pick(id,'分兵'+id);
                        if((await read()).supplyQueue?.[0]&&!(await read()).supplyQueue?.[0].homeland)await pick(await optionId(),'回收'+id);
                    }
                    await pick('skip','放弃增援');
                    for(const id of [a,b])expect((await read()).regions.find(r=>r.id===id)?.specialTroops).toContainEqual(expect.objectContaining({level:3,troopKind:'infantry'}));
                }else{
                    const queue=(await read()).supplyQueue!;
                    expect(queue.length).toBeGreaterThan(1);
                    expect(queue.every(q=>matches(q.regionId)&&q.regionId!=='city-region-14')).toBe(true);
                    for(const [i,q] of queue.entries()){
                        const kind=num===1607?'cavalry':'infantry';
                        if(i===1&&num===1607)await press(ui(p,'event-option-infantry'));
                        await pick(i===1?kind:'skip','建兵'+i);
                        if(i===1)expect((await read()).regions.find(r=>r.id===q.regionId)?.specialTroops).toContainEqual(expect.objectContaining({troopKind:kind,troopClass:'secondary',level:2}));
                    }
                }
                await expect(panel).toBeHidden();
                const end=await read();
                expect(end.handCards.some(c=>c.id===card.id)).toBe(false);
                expect(end.supplyQueue).toBeFalsy();
                expect(end.fieldOrder).toBeFalsy();
                await snap(p,num+'完成'+(branch??''));
                return;
            }
            if(scene==='map'){
                const marker=(num===1631?'jala':'drought')+'-marker-'+area;
                await expect.poll(async()=>(await read()).mapTokens.some(t=>t.id===marker)).toBe(true);
                const end=await read();
                expect(end.regions.filter(r=>r.eventMarkers?.some(m=>m.sourceCardDefId===card.cardDefId)).map(r=>r.id)).toEqual([area]);
                expect(end.handCards.some(c=>c.id===card.id)).toBe(false);
                expect(end.factions[side].discardPile.some(c=>c.id===card.id)).toBe(false);
                await expect(ui(p,'map-token-'+marker)).toBeVisible();
                await snap(p,num+'落标');
                return;
            }
            await expect(ui(p,'special-event')).toBeVisible();
            if(num===1600){
                const pick=(await read()).eventCharacterTargetSelection!.choices.find(c=>c.factionId==='ming')!;
                await choose(p,pick.id,'指定人物');
                await expect.poll(async()=>(await read()).factions.ming.characters.find(c=>c.id===pick.characterId)?.removedFromGame).toBe(true);
            } else if(branch==='return'){
                await choose(p,'return-character','回收');
                await choose(p,'ming:mongol-choghtu-taiji','收回人物');
                await expect.poll(async()=>(await read()).factions.ming.characters.some(c=>c.id==='mongol-choghtu-taiji')).toBe(false);
                expect((await read()).factions.mongol.characters.find(c=>c.id==='mongol-choghtu-taiji')).toMatchObject({inPlay:false,removedFromGame:false,defeatMarkers:0});
            } else if(branch==='both'){
                await choose(p,'both','两项');
                const jin=pageFor('jin');
                await awaitTurn(jin,ui(jin,'event-confirm'));
                await expect(ui(jin,'event-confirm')).toHaveText('不选，继续');
                await snap(jin,'保留人物');
                await press(ui(jin,'event-confirm'));
                const pieces=jin.locator('[data-testid^="qidahen-event-option-piece:"]');
                await press(pieces.first());
                await expect(ui(jin,'event-confirm')).toBeDisabled();
                await press(pieces.nth(1));
                await expect(ui(jin,'event-confirm')).toBeEnabled();
                await snap(jin,'后金选两兵');
                await press(ui(jin,'event-confirm'));
                await choose(pageFor('ming'),'donglin','两项明方');
                await expect.poll(async()=>(await read()).openGateSurrenderSelection).toBeNull();
            } else if(num===1623){
                await choose(p,'play-character','选择登场');
                const pick=(await read()).eventOpponentHandChoiceSelection!.choices[0];
                await choose(p,pick.id,'选将');
                await expect.poll(async()=>(await read()).factions.mongol.characters.find(c=>c.id===pick.cardId)?.inPlay).toBe(true);
            } else if(num===1621){
                await choose(p,'ming-effect','选择大明');
                await choose(pageFor('ming'),'donglin','大明应答');
                await expect.poll(async()=>(await read()).openGateSurrenderSelection).toBeNull();
            } else {
                await choose(p,target,'选择对手');
                await expect(ui(p,'special-event')).toBeHidden();
                await awaitTurn(other,ui(other,'special-event'));
                if(num===1630){
                    const gift=(await read()).eventOpponentHandChoiceSelection!.choices[0];
                    await choose(other,gift.id,'对手交牌');
                    await expect.poll(async()=>(await read()).handCards.find(c=>c.id===gift.cardId)?.faction).toBe(side);
                } else if(branch==='pardon'){
                    await choose(other,'grant-pardon','赐印招安');
                    await expect(ui(other,'grant-pardon-selection')).toBeVisible();
                    await expect(ui(p,'grant-pardon-selection')).toBeHidden();
                    await clickLand(other,'city-region-25');
                    await expect.poll(async()=>(await read()).grantPardonSelection?.targetRegionId).toBe('city-region-25');
                    if(!(await read()).grantPardonSelection?.opponentFactionId)await press(ui(other,'grant-pardon-opponent-ming'));
                    const unit=p.locator('[data-grant-pardon-source-selectable=true][data-qidahen-map-token-region="jinzhou"]').first();
                    await awaitTurn(p,unit);
                    await snap(p,'赐印选择部队');
                    await press(unit);
                    await expect.poll(async()=>(await read()).grantPardonSelection).toBeNull();
                    const result=await read();
                    expect(result.regions.find(r=>r.id==='jinzhou')?.troops).toBe(1);
                    expect(result.regions.find(r=>r.id==='city-region-25')?.troops).toBe(3);
                    await snap(p,'赐印结算');
                } else await choose(other,'drive-tiger','对手选行动');
                await expect.poll(async()=>(await read()).factions[target].discardPile.some(c=>c.id===card.id)).toBe(true);
            }
            const end = await read();
            expect(end.handCards.some(c=>c.id===card.id)).toBe(false);
            expect(end.factions[side].handCount).toBe(owner.handCount-1-cost+(num===1630?1:0));
            expect(end.eventCharacterTargetSelection).toBeNull();
            expect(end.eventOpponentHandChoiceSelection).toBeNull();
        }).catch(async e=>{
            failures.push(String(num)+(branch??'')+' '+String(e).slice(0,1500));
            console.log('分支失败',failures.at(-1));
        });
        await assertNoFatalFrontendErrors(room.players.map(p=>({label:p.id,diagnostics:p.diagnostics})));
        expect(failures).toEqual([]);
    } finally {
        await Promise.all(room.players.map(p=>p.context.close()));
    }
});
