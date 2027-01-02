import { test, expect, type Page } from '@playwright/test';
import { assertNoFatalFrontendErrors } from '../helpers/common';
import type { MatchState } from '../../src/engine/types';
import type { QidahenCore, QidahenFactionId } from '../../src/games/qidahen/domain/types';
import { buildQidahenActionWindowEntryState } from '../../src/games/qidahen/domain/actionWindowEntryState';
import { buildPendingTargetAction } from '../../src/games/qidahen/domain/pendingTargetActionBuilder';
import { syncQidahenRuntimeInteractionState } from '../../src/games/qidahen/domain/runtimeInteractions';
import { syncQidahenCorePieceCollections } from '../../src/games/qidahen/domain/coreDerivedState';
import { buildArtilleryTroopStack, buildFactionTroopStack, buildRegularTroopStack } from '../../src/games/qidahen/domain/troopStacks';
import {recordPointer} from '../framework/recordPointer';
import {writeFileSync} from 'node:fs';

import {campaignPoint} from './raidTestHelpers';
import {openBattleRoom} from './battleRoom';
import {createTrackedRandom} from '../../src/engine/transport/trackedRandom';
import {resolveQidahenPendingActionFromPayload} from '../../src/games/qidahen/domain/pendingBattleFlow';
import {applyQidahenBattlePieceSelection,getQidahenBattleSelectablePieces} from '../../src/games/qidahen/domain/battlePieceSelection';
import {createQidahenStructuredBattleRolls} from '../../src/games/qidahen/domain/battleRollMath';

type State = MatchState<QidahenCore>;
if (process.platform === 'win32') test.use({launchOptions:{args:['--enable-gpu','--use-angle=d3d11']}});

function deployment(base:State, from:string, to:string, attacker:QidahenFactionId, defender:QidahenFactionId, cavalry?:QidahenFactionId, siegeBreakthrough=false, mixed=false) {
    const {core}=base;
    Object.assign(core,buildQidahenActionWindowEntryState(attacker,{selectedRegionId:to}),{
        currentPlayer:core.factions[attacker].playerId,selectedActionId:'raid',confirmedActionId:'raid',explicitRegionId:to,
    });
    core.regionFocusState={...core.regionFocusState,lockedSourceRegionId:from};
    for(const [site,faction,amount] of [[from,attacker,3],[to,defender,siegeBreakthrough ? 1 : 2]] as const) {
        const land=core.regions.find(r=>r.id===site)!;
        Object.assign(land,{diplomacyMarkerFaction:null,controller:faction,controlLabel:core.factions[faction].name,cityState:null,siegeState:null,
            troops:amount,specialTroops:[faction===cavalry?buildFactionTroopStack(faction,site,'cavalry',amount):buildRegularTroopStack(faction,site,amount,siegeBreakthrough ? (site === from ? 4 : 1) : 2)]});
        if(mixed) {
            land.specialTroops=[buildArtilleryTroopStack(faction,site,2),buildFactionTroopStack(faction,site,'cavalry',1,site===from?3:1),buildFactionTroopStack(faction,site,'infantry',1,site===from?4:2)];
            land.troops=4;
        }
    }
    const synced=syncQidahenCorePieceCollections(core);
    const pending=buildPendingTargetAction(synced,attacker,'raid',synced.regions.find(r=>r.id===to),to);
    if(!pending) throw Error('突袭不可达 '+from+' → '+to);
    synced.pendingTargetAction=pending;
    synced.turnPhase='resolve-pending';
    synced.factionActionUsed=true;
    synced.confirmedActionId=null;
    return syncQidahenRuntimeInteractionState({...base,core:synced});
}

test('三方联机 · 双方炮骑步交战', async({browser,baseURL},info)=>{
    test.skip(process.env.PW_RECORD_VIDEO_FULL !== 'true', '仅在完整录屏时采集双方混编野战');
    test.setTimeout(200000);
    const dir=process.env.CODEX_ARTIFACT_DIR??info.outputDir;
    console.log('media',dir);
    const room=await openBattleRoom(browser,baseURL,dir);
    const {players,opening,read,seed}=room;
    const page=players[0].page;
    const seat=(id:QidahenFactionId)=>players[Number(opening.factions[id].playerId)].page;
    const ui=(p:Page,id:string)=>p.getByTestId('qidahen-'+id);
    try {
        expect(opening.factions.ming.playerId).toBe('0');
        const start=deployment({...await read(),core:structuredClone(opening)},'city-region-15','city-region-7','ming','mongol',undefined,false,true);
        const declared=resolveQidahenPendingActionFromPayload(start.core,{
            playerId:opening.factions.mongol.playerId!,pendingTargetAction:start.core.pendingTargetAction!,
            defenderHoldCity:false,defenderSortieBattle:false
        },0);
        const pending=declared.pendingTargetAction!;
        const army=getQidahenBattleSelectablePieces(declared,pending);
        expect(army).toHaveLength(4);
        const committed=applyQidahenBattlePieceSelection(declared,pending,army.map(a=>a.id));
        // 选择能展示三阶段互掷与一次同级承伤的随机序列。实际骰值及战损由在线房间结算。
        let cursor=0;
        for(;cursor<20000;cursor++){
            const r=createQidahenStructuredBattleRolls(declared,committed,createTrackedRandom(seed,cursor).random,{
                defenderHoldCity:false,defenderSortieBattle:false,defenderCavalryEvasion:false,attackerCavalryPlunder:false
            });
            if(r?.damageChoice?.phase!=='infantry'||r.damageChoice.factionId!=='mongol')continue;
            const final=createQidahenStructuredBattleRolls(declared,{...committed,damageChoice:r.damageChoice},createTrackedRandom(seed,cursor).random,{
                defenderHoldCity:false,defenderSortieBattle:false,defenderCavalryEvasion:false,attackerCavalryPlunder:false,
                casualtyPieceId:r.damageChoice.candidates[0].pieceId,
            });
            if(final&&!final.damageChoice&&final.stages.length===3&&final.stages.every(s=>s.attackerRolls.length&&s.defenderRolls.length)
                &&final.attackerMorale.survivingCombatTroops>final.defenderMorale.survivingCombatTroops)break;
        }
        console.log('cursor',cursor);
        expect(cursor).toBeLessThan(20000);
        await room.inject(start,cursor);
        await ui(seat('mongol'),'resolve-pending-action-defender-fight').click({timeout:25000});
        await expect.poll(async()=> (await read()).core.pendingTargetAction?.battleStep).not.toBe('defender-declaration');
        const stop=await recordPointer(page);
        for(let i=0;i<2;i++){
            const w=(await read()).core.pendingTargetAction?.tacticWindow;
            if(w?.phase!=='commit')break;
            await ui(seat(w.actor),'resolve-pending-action-tactic-pass').click({timeout:20000});
            await expect.poll(async()=> (await read()).core.pendingTargetAction?.tacticWindow).not.toEqual(w);
        }
        await page.bringToFront();
        const available=page.locator('[data-pending-committed-selectable=true]');
        await expect(available).toHaveCount(4);
        for(const i of [0,1,2,3]){
            await page.waitForTimeout(1050);
            await available.nth(i).click({timeout:6000});
            await expect(page.locator('[data-pending-committed-selected=true]')).toHaveCount(i+1);
        }
        await page.waitForTimeout(1200);
        await ui(page,'resolve-pending-action').click({timeout:6000});
        await expect.poll(async()=> (await read()).core.pendingTargetAction?.damageChoice?.phase).toBe('infantry');
        await ui(seat('mongol'),'resolve-pending-action-absorb-0').click({timeout:12000});
        await expect.poll(async()=> (await read()).core.pendingTargetAction?.battleStep).not.toBe('tactics');
        const core=(await read()).core;
        const rolls=core.postBattleSelection?.battleRolls??core.pendingTargetAction?.resolvedBattleRolls;
        console.log('results',core.pendingTargetAction?.battleStep,JSON.stringify(rolls?.stages.map(s=>[s.phase,s.attackerRolls.map(d=>d.value),s.defenderRolls.map(d=>d.value)])));
        expect(rolls?.stages).toHaveLength(3);
        for(const s of rolls!.stages) expect(Math.min(s.attackerRolls.length,s.defenderRolls.length)).toBeGreaterThan(0);
        const sequence = ui(page, 'battle-roll-sequence');
        await expect(sequence.locator('.qh-flank')).toHaveCount(2);
        for (const stage of rolls!.stages) {
            await expect(sequence).toHaveAttribute('data-battle-roll-phase', stage.phase, { timeout: 15000 });
            await expect(sequence).toHaveAttribute('data-battle-roll-state', 'damage', { timeout: 15000 });
            if (stage.phase === 'artillery') {
                await ui(page, 'dice-guide').click();
                await expect(sequence.getByRole('table', { name:'战力表' })).toBeVisible();
                await page.waitForTimeout(1700);
                await expect(sequence).toHaveAttribute('data-battle-roll-phase', 'artillery');
                await ui(page, 'dice-guide').click();
            }
            if (stage.phase === 'infantry') {
                await ui(page, 'dice-results').click();
                await expect(sequence.getByRole('table', { name:'骰果' }).locator('tbody tr')).toHaveCount(3);
                await page.waitForTimeout(2100);
                await ui(page, 'dice-results').click();
            }
            for (const side of ['attacker', 'defender'] as const) {
                const flank = ui(page, 'battle-side-' + side);
                await expect(flank.locator('.qh-rolls canvas').first()).toBeVisible();
                await expect(flank.locator('[data-qidahen-battle-label="' + side + '-total"]'))
                    .toHaveText('合计 ' + stage[side === 'attacker' ? 'attackerTotal' : 'defenderTotal']);
                const dice = side === 'attacker' ? stage.attackerRolls : stage.defenderRolls;
                await expect(flank.locator('[data-testid^="qidahen-battle-dice-calculation-"] > span')).toHaveCount(dice.length);
            }
        }
        // 守方可以选择断后时，等待按钮会跨过整场演出，必须先核对场上骰果。
        if(core.pendingTargetAction?.retreatFactionId)await ui(seat('mongol'),'resolve-pending-action').click({timeout:45000});
        await expect(ui(page,'post-battle-selection')).toBeVisible({timeout:20000});
        await page.waitForTimeout(1600);
        await ui(page,'post-battle-mode-occupy').click({timeout:45000});
        await page.waitForTimeout(1100);
        if(!await ui(page,'post-battle-confirm').isEnabled()){
            await ui(page,'post-battle-choice-occupy').click({timeout:6000});
            await page.waitForTimeout(1100);
        }
        await ui(page,'post-battle-confirm').click({timeout:6000});
        await expect.poll(async()=> (await read()).core.regions.find(r=>r.id==='city-region-7')?.controller).toBe('ming');
        await page.waitForTimeout(2500);
        writeFileSync(dir+'/inputs.json',JSON.stringify(await stop()));
    }finally{
        await Promise.all(players.map(p=>p.context.close()));
        console.log(await page.video()?.path());
    }
});

// 同一开局的独立战前分支。只注入宣告前状态，每条战斗都由各在线席位通过正式交互结算。
const cases = [
    ['后金攻城对照围城','jin','ming','defender-hold-city','besiege'],
    ['后金攻城对照占领','jin','ming','defender-hold-city','occupy'],
    ['后金攻城对照撤回','jin','ming','defender-hold-city','withdraw'],
    ['蒙古骑兵避战','jin','mongol','cavalry-evasion:city-region-6','occupy'],
    ['蒙古断后','jin','mongol','defender-fight','rear-guard'],
    ['蒙古溃退','jin','mongol','defender-fight','rout'],
    ['后金出城野战','ming','jin','defender-sortie','sortie'],
    ['蒙古进攻辽北','mongol','ming','defender-fight','cavalry-plunder'],
    ['大明攻方断后','ming','mongol','defender-fight','attacker-rear'],
    ['大明攻方溃退','ming','mongol','defender-fight','attacker-rout'],
] as const;

for(const [label,branches] of [
    ['野战撤退与主动避战',cases.slice(3,6)],
    ['出城野战与骑兵劫掠',cases.slice(6,8)],
    ['攻方退兵',cases.slice(8)],
    ['攻城后围城、占领与撤回',cases.slice(0,3)],
    ['城战未突破',[['后金攻城未突破','jin','ming','defender-hold-city','held']]],
] as const) test('三方联机 · 战前代表态 · '+label,async({browser,baseURL},info)=>{
    test.setTimeout(660000);
    const {read,players,opening,seed,inject}=await openBattleRoom(browser,baseURL);
    const current=async()=>(await read()).core;
    const seat=(id:QidahenFactionId)=>players[Number(opening.factions[id].playerId)].page;
    let page:Page;
    const ui=(id:string)=>page.getByTestId('qidahen-'+id);
    const click=(id:string)=>ui(id).click({timeout:30000});
    const resolve=(id='')=>click('resolve-pending-action'+(id?'-'+id:''));
    const base={...await read(),core:opening};
    const omitTactics=async()=>{
        for(let i=0;i<2;i++){
            const w=(await current()).pendingTargetAction?.tacticWindow;
            if(w?.phase!=='commit')break;
            page=seat(w.actor); await resolve('tactic-pass');
            await expect.poll(async()=>(await current()).pendingTargetAction?.tacticWindow).not.toEqual(w);
        }
    };
    try {
    for (const [title,attacker,defender,choice,outcome] of branches) await test.step(title,async()=>{
        const city=choice==='defender-hold-city'||choice==='defender-sortie';
        const [from,to]=city?['city-region-24','city-region-25']:attacker==='mongol'?['city-region-7','city-region-15']:['city-region-15','city-region-7'];
        // 城战宽度仅一支，用四级攻兵对一级守兵构造可突破局面。仍由正式掷骰决定结果。
        const start=deployment(structuredClone(base),from,to,attacker,defender,choice.startsWith('cavalry-evasion:') ? defender : undefined,choice==='defender-hold-city' && outcome!=='held');
        const shot=async(name:string)=>{
            const path=getEvidenceScreenshotPath(info,title+'-'+name,{requireChineseName:true,format:'png'});
            mkdirSync(dirname(path),{recursive:true});
            await page.screenshot({path,animations:'disabled'});
            console.log('实机截图',path);
        };
        const region=(c:QidahenCore,id:string)=>c.regions.find(r=>r.id===id)!;
        const attackRetreat=outcome==='attacker-rear'||outcome==='attacker-rout';
        const retreat=attackRetreat||outcome==='rear-guard'||outcome==='rout';
        let cursor=0;
        if (retreat||city) {
            // 仅挑选现成随机序列，守方宣告、出兵、战损与战后归属仍由服务端重新结算。
            const defenderHoldCity = choice === 'defender-hold-city';
            const declared = resolveQidahenPendingActionFromPayload(start.core,{
                playerId:start.core.factions[defender].playerId!,pendingTargetAction:start.core.pendingTargetAction!,
                defenderHoldCity, defenderSortieBattle:outcome==='sortie',
            },0);
            const pending = declared.pendingTargetAction!;
            const army = getQidahenBattleSelectablePieces(declared,pending);
            const ids = [1,0,2].slice(0,pending.battleWidth).map(index=>army[index].id);
            const committed = applyQidahenBattlePieceSelection(declared,pending,ids);
            for(;cursor<1000;cursor++) {
                const rolls=createQidahenStructuredBattleRolls(declared,committed,createTrackedRandom(seed,cursor).random,{
                    defenderHoldCity:pending.defenderDeclaration?.defenderHoldCity === true,
                    defenderSortieBattle:pending.defenderDeclaration?.defenderSortieBattle === true,defenderCavalryEvasion:false,attackerCavalryPlunder:false,
                });
                if(!rolls||rolls.damageChoice)continue;
                const own=rolls.attackerMorale.survivingCombatTroops;
                const other=rolls.defenderMorale.survivingCombatTroops;
                if(outcome==='held'?rolls.cityBattle && own<=other && other>0:attackRetreat?own>0&&own<=other:retreat?own>other&&other>0:outcome==='sortie'?own===0:own>0&&other===0){
                    console.log(title,cursor,rolls.summary);
                    break;
                }
            }
            expect(cursor).toBeLessThan(1000);
        }
        page=seat(defender);
        await inject(start,cursor);
        if(choice.startsWith('cavalry-evasion:')){
            const id=choice.split(':')[1];
            await expect(ui('map-region-mask-overlay')).toHaveAttribute('data-qidahen-candidate-region-ids',new RegExp(id+'(?:\\||$)'),{timeout:40000});
            await expect(page.locator('[data-testid^="qidahen-resolve-pending-action-cavalry-evasion:"]')).toHaveCount(0);
            await expect(ui('resolve-pending-action-defender-fight')).toBeEnabled();
            await expect(page.locator('[data-qh-label="'+id+'"]')).toHaveAttribute('data-order','candidate');
            await expect(ui('handoff')).toHaveCount(0);
            await shot('撤退候选');
            const point=await campaignPoint(page,id);
            await page.mouse.click(point.x,point.y);
            await expect(page.locator('[data-qh-label="'+id+'"]')).toHaveAttribute('data-order','selected');
            await expect(page.locator('[data-testid^="qidahen-resolve-pending-action-cavalry-evasion:"]')).toHaveCount(1);
        }
        await expect(ui('resolve-pending-action-'+choice)).toBeEnabled({timeout:40000});
        expect(region(await current(),to).controller).toBe(defender);
        await shot('宣告');
        await resolve(choice);
        await expect.poll(async()=>(await current()).pendingTargetAction?.battleStep).not.toBe('defender-declaration');
        page=seat(attacker);
        if(choice.startsWith('cavalry-evasion:')){
            const dest=choice.split(':')[1];
            await expect(ui('watch')).toContainText('撤至',{timeout:5000});
            await expect(ui('campaign-relief')).toHaveAttribute('data-order','march');
            await shot('攻方观看撤退');
            expect(region(await current(),dest).troops).toBe(region(start.core,dest).troops+2);
        }else{
            if(city) expect((await current()).pendingTargetAction?.battleMode).toBe(outcome==='sortie'?'field':'city');
            await omitTactics(); page=seat(attacker);
            const available = page.locator('[data-pending-committed-selectable=true]');
            await expect(available).toHaveCount(3);
            const width = (await current()).pendingTargetAction!.battleWidth;
            if (choice === 'defender-hold-city') expect(width).toBe(1);
            const allowed = Math.min(width, 3);
            for (const i of [1, 0, 2].slice(0, allowed)) {
                // 到达宽度上限后，未选棋子退出候选集。按部队编号核对同一枚棋子。
                const index = await available.nth(i).getAttribute('data-pending-committed-index',{timeout:5000});
                expect(index).toBeTruthy();
                const piece = page.locator('[data-pending-committed-index="' + index + '"]');
                await piece.click({timeout:10000});
                await expect(piece).toHaveAttribute('data-pending-committed-selected', 'true');
            }
            await expect(page.locator('[data-pending-committed-selected=true]')).toHaveCount(allowed);
            if (allowed < 3) await expect(available).toHaveCount(allowed);
            if (outcome === 'cavalry-plunder') {
                expect(allowed).toBe(2);
                await expect(ui('battle-committed-count')).toContainText('出兵部队 2 · 驻军 3');
                await expect(ui('pending-committed-troops')).toContainText('已达出兵上限');
                await shot('骑兵出兵');
            }
            await resolve(outcome==='cavalry-plunder'?outcome:'');
            await expect.poll(async()=>(await current()).pendingTargetAction?.battleStep).not.toBe('tactics');
            const p=(await current()).pendingTargetAction;
            console.log(title,p?.battleStep,p?.retreatFactionId,(await current()).turnPhase);
            if(retreat){
                const defeated=attackRetreat?attacker:defender;
                expect(p?.retreatFactionId).toBe(defeated); page=seat(defeated);
                await expect(ui('resolve-pending-action-rout')).toBeEnabled({timeout:40000});
                await shot('撤退');
                await resolve(outcome.endsWith('rout')?'rout':'');
            }
        }
        await expect.poll(async()=>(await current()).pendingTargetAction).toBeFalsy();
        page=seat(attacker); const after=await current();
        if(attackRetreat){
            expect(after.factions[attacker].defeatMarkers).toBe(start.core.factions[attacker].defeatMarkers+1);
            expect(region(after,to).controller).toBe(defender);
            expect(after.postBattleSelection).toBeFalsy();
        }else if(outcome==='cavalry-plunder'){
            // 大明步兵无法反击劫掠，蒙古的两枚参战骑兵均须回到原区，另一枚原地留守。
            expect(region(after,from).troops).toBe(3);
            expect(region(after,to).population).toBe(Math.max(0, region(start.core,to).population - 2));
            expect(after.factions[attacker].defeatMarkers).toBe(start.core.factions[attacker].defeatMarkers);
            const looted = region(start.core,to).population - region(after,to).population;
            for (let i=0; i<looted; i++) {
                const pair = (await current()).handLimitDiscardSelection!.candidateCardIds;
                expect(pair).toHaveLength(2);
                await ui('hand-card-'+pair[1]).click({timeout:20000});
                await click('resolve-hand-limit-discard');
                await expect.poll(async()=>(await current()).handLimitDiscardSelection?.candidateCardIds).not.toEqual(pair);
                expect((await current()).factions[attacker].discardPile.at(-1)?.id).toBe(pair[0]);
            }
            expect(region(await current(),from).troops).toBe(3);
        }else if(outcome==='held'){
            expect(region(after,to).controller).toBe(defender);
            expect(after.postBattleSelection).toBeFalsy();
            expect(after.turnPhase).toBe('action-window');
        }else if(outcome==='sortie'&&!after.postBattleSelection){
            expect(region(after,to).controller).toBe(defender);
            expect(after.turnPhase).toBe('action-window');
        }else{
            const mode=outcome==='besiege'||outcome==='withdraw'?outcome:'occupy';
            expect(after.postBattleSelection?.choices.map(c=>c.mode), JSON.stringify(after.lastSeasonSummary?.lines)).toContain(mode);
            await ui('post-battle-mode-'+mode).click({timeout:45000});
            if (after.postBattleSelection?.choices.filter(c => c.mode === mode).length === 1)
                await expect(ui('post-battle-confirm')).toBeEnabled();
            else await click('post-battle-choice-'+(mode==='withdraw'?'withdraw:'+from:mode));
            await shot('决定');
            await click('post-battle-confirm');
            await expect.poll(async()=>(await current()).postBattleSelection).toBeFalsy();
            const end=region(await current(),to);
            expect(end.controller).toBe(mode==='occupy'?attacker:defender);
            if(mode==='besiege')expect(end.siegeState?.attackerFactionId).toBe(attacker);
            if(mode==='occupy')expect(end.troops).toBeGreaterThan(0);
            if(mode==='withdraw')expect(region(await current(),from).troops).toBeGreaterThan(0);
        }
        await expect(ui('battle-table')).toBeHidden({timeout:40000});
        await shot('结算');
        console.log('已完成',title);
    });
    assertNoFatalFrontendErrors(players.map(p=>({label:p.id,diagnostics:p.diagnostics})));
    } finally {await Promise.all(players.map(p=>p.context.close()));}
});
import { buildInitialCardPiles } from '../../src/games/qidahen/domain/handCardState';
import { getEvidenceScreenshotPath } from '../framework/evidenceScreenshots';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

for(const touch of [false,true]) test('三方联机 · 暗置翻开与兵种 · '+(touch?'触屏':'桌面'),async({browser,baseURL},info)=>{
    test.setTimeout(360000);
    const room=await openBattleRoom(browser,baseURL,undefined,touch);
    const base=await room.read();
    const read=async()=>(await room.read()).core;
    const failures:string[]=[];
    try {
        const battles = [[1640,'attacker',false],[1640,'defender',false],[1620,'attacker',false],[1620,'defender',true],[1650,'attacker',false],[1660,'defender',false],[1601,'defender',false]] as const;
        const selected=battles.filter(([num])=>!process.env.QH_BATTLES || process.env.QH_BATTLES.split(',').includes(String(num)));
        expect(selected.length).toBeGreaterThan(0);
        for(const [num,role,city] of selected){
            const name=num+(role==='attacker'?'攻':'守')+(city?'城战':'野战');
            try {
                const core=structuredClone(room.opening);
                Object.assign(core,buildInitialCardPiles(core.factions,true));
                const side='jin';
                const attacker=num===1660?'mongol':role==='attacker'?side:'ming', defender=role==='defender'?side:'ming';
                const own=core.factions[side];
                const matches=(c:QidahenCore['handCards'][number])=>c.cardDefId?.startsWith('qidahen-atlas05-'+num+'-');
                const index=own.drawPile.findIndex(matches),slot=core.handCards.findIndex(c=>c.faction===side);
                if(index>=0)[core.handCards[slot],own.drawPile[index]]=[own.drawPile[index],core.handCards[slot]];
                const card=core.handCards.find(c=>c.faction===side&&matches(c))!;
                expect(card).toBeDefined();
                if(num===1650){
                    const tech=own.armaments.find(a=>a.id==='artillery-tech')!;
                    tech.sourceCardDefIds=['qidahen-korea-1702']; tech.level=1;
                }
                const [from,to]=city?['city-region-24','city-region-25']:attacker==='mongol'?['city-region-7','city-region-15']:['city-region-15','city-region-7'];
                const start=deployment({...structuredClone(base),core},from,to,attacker,defender,num===1620?side:undefined);
                if(num===1601){
                    const sources=['city-region-28-jizhen','city-region-28'];
                    for(const [id,f,n,lv] of [[sources[0],'ming',2,4],[sources[1],'ming',1,1],['city-region-25','jin',4,4]] as const){
                        Object.assign(core.regions.find(r=>r.id===id)!,{controller:f,controlLabel:core.factions[f].name,troops:n,specialTroops:[buildRegularTroopStack(f,id,n,lv)]});
                    }
                    const synced=syncQidahenCorePieceCollections(core);
                    const forces=sources.map(id=>{
                        const land=synced.regions.find(r=>r.id===id)!;
                        return {id:'force-'+id,sourceRegionId:id,sourceRegionName:land.name,sourceAvailableTroops:land.troops,committedTroops:land.troops,
                            movementProfileId:'infantry' as const,battleWidth:4,boundaryUnitCap:null,attackBoundaryType:'plain' as const,
                            selectedSpecialPieceIds:synced.pieces.filter(piece=>piece.regionId===id&&piece.faction==='ming').map(piece=>piece.id),selectedGenericTroops:0};
                    });
                    synced.turnPhase='resolve-pending';
                    synced.pendingTargetAction={actionId:'wheel-dispatch',battleMode:'field',targetKind:'region',title:'山海关野战待结算',
                        attackerFactionId:'ming',sourceRegionId:sources[0],sourceRegionName:forces[0].sourceRegionName,attackerPositionRegionId:null,
                        targetRegionId:'city-region-25',targetRuntimeRegionId:'city-region-25',targetRegionName:'山海关',defenderFactionId:'jin',defenderLabel:'后金',
                        restriction:'两路合攻',battleWidth:4,boundaryUnitCap:null,sourceAvailableTroops:3,committedTroops:3,movementProfileId:'infantry',
                        attackPressure:3,attackBoundaryType:'plain',resolutionHint:'蓟镇、顺天 → 山海关',defenderPayCost:null,forceCommitments:forces};
                    await room.inject(syncQidahenRuntimeInteractionState({...structuredClone(base),core:synced}),0);
                }else await room.inject(start,0);
                const seat=(f:QidahenFactionId)=>room.players.find(p=>p.id===core.factions[f].playerId)!.page;
                let page=seat(defender);
                const ui=(id:string)=>page.getByTestId('qidahen-'+id);
                const press=async(locator:ReturnType<typeof ui>)=>{
                    await page.bringToFront();
                    const skip=ui('watch-skip');
                    await expect(locator.or(skip).first()).toBeVisible({timeout:12000});
                    if(!await locator.isVisible()&&await skip.isVisible()){
                        try { await skip.click({timeout:8000}); }catch(e){if(await skip.isVisible())throw e;}
                    }
                    if(touch)await locator.tap({timeout:9000});else await locator.click({timeout:9000});
                };
                const snap=async(step:string)=>{
                    const path=getEvidenceScreenshotPath(info,(touch?'触屏':'桌面')+name+step,{requireChineseName:true,format:'png'});
                    mkdirSync(dirname(path),{recursive:true});await page.screenshot({path,animations:'disabled'});
                };
                if(num===1601){
                    await press(ui('hand-card-'+card.id));
                    await expect.poll(async()=>(await read()).pendingTargetAction?.defeatInDetail?.phase).toBe('select-order');
                    expect((await room.read()).sys.interaction?.current?.playerId).toBe(core.factions.jin.playerId);
                    await expect(ui('raid-intent')).toBeHidden();
                    await expect(ui('map-region-mask-overlay')).toHaveAttribute('data-qidahen-candidate-region-ids',/city-region-28(?:[|]|$)/);
                    await snap('选择次序');
                    await press(page.locator('[data-qidahen-map-token-region="city-region-28"][data-pending-committed-selectable=true]').first());
                    await expect.poll(async()=>(await read()).pendingTargetAction).toMatchObject({sourceRegionId:'city-region-28',committedTroops:1,defeatInDetail:{currentSourceIndex:0}});
                    page=seat('ming');
                    await press(ui('resolve-pending-action'));
                    await expect.poll(async()=>(await read()).pendingTargetAction).toMatchObject({sourceRegionId:'city-region-28-jizhen',committedTroops:2,defeatInDetail:{currentSourceIndex:1}});
                    expect((await read()).regions.find(r=>r.id==='city-region-28')?.troops).toBe(0);
                    await snap('第二战');
                    continue;
                }
                await press(ui('resolve-pending-action-defender-'+(city?'hold-city':'fight')));
                if(num===1660){
                    await expect.poll(async()=>(await read()).pendingTargetAction?.battleStep).toBe('tactics');
                    for(let i=0;i<2;i++){
                        const w=(await read()).pendingTargetAction?.tacticWindow;
                        if(w?.phase!=='commit')break;
                        page=seat(w.actor);
                        await press(ui('resolve-pending-action-tactic-pass'));
                        await expect.poll(async()=>(await read()).pendingTargetAction?.tacticWindow).not.toEqual(w);
                    }
                    page=seat(attacker);
                    for (const i of [0, 1, 2].slice(0, start.core.pendingTargetAction!.battleWidth)) await press(page.locator('[data-pending-committed-selectable=true]').nth(i));
                    await press(ui('resolve-pending-action-cavalry-plunder'));
                    await expect.poll(async()=>(await read()).feignedRetreatSelection?.cardId).toBe(card.id);
                    page=seat(side);
                    await press(ui('hand-card-'+card.id));
                    await snap('应对劫掠');
                    await press(ui('confirm-tactic-card'));
                    await expect.poll(async()=>(await read()).feignedRetreatSelection).toBeNull();
                    const result=await read();
                    expect(result.factions.jin.discardPile.some(c=>c.id===card.id)).toBe(true);
                    expect(result.regions.find(r=>r.id===to)?.population).toBe(core.regions.find(r=>r.id===to)?.population);
                    const rolls=result.postBattleSelection?.battleRolls??result.pendingTargetAction?.resolvedBattleRolls;
                    expect(rolls?.stages.some(s=>s.phase==='cavalry'&&s.attackerRolls.length>0)).toBe(true);
                    await snap('取消劫掠');
                    continue;
                }
                await expect.poll(async()=>(await read()).pendingTargetAction?.tacticWindow?.phase).toBe('commit');
                page=seat(side);
                await press(ui('hand-card-'+card.id));
                await expect(ui('selected-tactic-card-label')).toContainText(card.label);
                await snap('暗置');
                await press(ui('confirm-tactic-card'));
                await expect.poll(async()=>(await read()).battleOrders?.[side]?.cardId).toBe(card.id);
                const window=(await read()).pendingTargetAction!.tacticWindow!;
                if(window.phase==='commit'){
                    page=seat(window.actor);
                    await press(ui('resolve-pending-action-tactic-pass'));
                }
                page=seat(side);
                await press(ui('resolve-pending-action-tactic-reveal'));
                if(num===1650){
                    await expect(ui('wuzhen-chaoha-tech-bonus')).toContainText('1');
                    await snap('指定步兵');
                    await press(page.locator('[data-wuzhen-chaoha-selectable=true]').first());
                }
                const expected=num===1620?{targetTroopKind:'cavalry',treatAsTroopKind:'infantry'}:num===1650?{rollAsPhase:'artillery',rollValueBonus:1}:role==='attacker'?{rollValueBonus:1}:{priorityRoll:true};
                await expect.poll(async()=>(await read()).pendingTargetAction?.tacticModifiers?.find(m=>m.sourceCardDefId===card.cardDefId)).toMatchObject({side:role,...expected});
                const end=await read();
                expect(end.handCards.some(c=>c.id===card.id)).toBe(false);
                if(num===1620){
                    const region=end.regions.find(r=>r.id===(role==='attacker'?from:to))!;
                    expect(end.pendingTargetAction?.battleMode).toBe(city?'city':'field');
                    expect((city?region.cityState:region)?.specialTroops[0].troopKind).toBe('cavalry');
                }
                if(num===1650)expect(end.factions.jin.armaments.find(a=>a.id==='artillery-tech')?.sourceCardDefIds).toEqual(['qidahen-korea-1702']);
                await snap('翻开');
            } catch(error){failures.push(name+' '+String(error).slice(0,500));console.log('分支失败',failures.at(-1));}
        }
        await assertNoFatalFrontendErrors(room.players.map(p=>({label:p.id,diagnostics:p.diagnostics})));
        expect(failures).toEqual([]);
    } finally {await Promise.all(room.players.map(p=>p.context.close()));}
});
