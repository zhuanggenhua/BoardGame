import { test, expect, type Page } from '@playwright/test';
import { assertNoFatalFrontendErrors } from '../helpers/common';
import type { MatchState } from '../../src/engine/types';
import type { QidahenCore, QidahenFactionId } from '../../src/games/qidahen/domain/types';
import { buildQidahenActionWindowEntryState } from '../../src/games/qidahen/domain/actionWindowEntryState';
import { buildPendingTargetAction } from '../../src/games/qidahen/domain/pendingTargetActionBuilder';
import { syncQidahenRuntimeInteractionState } from '../../src/games/qidahen/domain/runtimeInteractions';
import { syncQidahenCorePieceCollections } from '../../src/games/qidahen/domain/coreDerivedState';
import { buildRegularTroopStack } from '../../src/games/qidahen/domain/troopStacks';

import {openBattleRoom} from './battleRoom';
import {createTrackedRandom} from '../../src/engine/transport/trackedRandom';
import {createQidahenStructuredBattleRolls} from '../../src/games/qidahen/domain/battleRollMath';

type State = MatchState<QidahenCore>;
if (process.platform === 'win32') test.use({launchOptions:{args:['--enable-gpu','--use-angle=d3d11']}});

function deployment(base:State, from:string, to:string, attacker:QidahenFactionId, defender:QidahenFactionId) {
    const {core}=base;
    Object.assign(core,buildQidahenActionWindowEntryState(attacker,{selectedRegionId:to}),{
        currentPlayer:core.factions[attacker].playerId,selectedActionId:'raid',confirmedActionId:'raid',explicitRegionId:to,
    });
    core.regionFocusState={...core.regionFocusState,lockedSourceRegionId:from};
    for(const [site,faction,amount] of [[from,attacker,3],[to,defender,2]] as const) {
        const land=core.regions.find(r=>r.id===site)!;
        Object.assign(land,{diplomacyMarkerFaction:null,controller:faction,controlLabel:core.factions[faction].name,cityState:null,siegeState:null,
            troops:amount,specialTroops:[buildRegularTroopStack(faction,site,amount)]});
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
        const start=deployment(structuredClone(base),from,to,attacker,defender);
        const shot=async(name:string)=>page.screenshot({path:info.outputPath(title+'-'+name+'.jpg'),quality:85});
        const region=(c:QidahenCore,id:string)=>c.regions.find(r=>r.id===id)!;
        const attackRetreat=outcome==='attacker-rear'||outcome==='attacker-rout';
        const retreat=attackRetreat||outcome==='rear-guard'||outcome==='rout';
        let cursor=0;
        if (retreat||city) {
            // 仅挑选现成随机序列，守方宣告、出兵、战损与战后归属仍由服务端重新结算。
            for(;cursor<1000;cursor++) {
                const rolls=createQidahenStructuredBattleRolls(start.core,start.core.pendingTargetAction!,createTrackedRandom(seed,cursor).random,{
                    defenderHoldCity:false,defenderSortieBattle:outcome==='sortie',defenderCavalryEvasion:false,attackerCavalryPlunder:false,
                });
                if(!rolls||rolls.damageChoice)continue;
                const own=rolls.attackerMorale.survivingCombatTroops;
                const other=rolls.defenderMorale.survivingCombatTroops;
                if(attackRetreat?own>0&&own<=other:retreat?own>other&&other>0:outcome==='sortie'?own===0:own>0&&other===0)break;
            }
            expect(cursor).toBeLessThan(1000);
        }
        page=seat(defender);
        await inject(start,cursor);
        await expect(ui('resolve-pending-action-'+choice)).toBeEnabled({timeout:40000});
        expect(region(await current(),to).controller).toBe(defender);
        await shot('宣告');
        await resolve(choice);
        await expect.poll(async()=>(await current()).pendingTargetAction?.battleStep).not.toBe('defender-declaration');
        page=seat(attacker);
        if(choice.startsWith('cavalry-evasion:')){
            const dest=choice.split(':')[1];
            expect(region(await current(),dest).troops).toBe(region(start.core,dest).troops+2);
        }else{
            if(city) expect((await current()).pendingTargetAction?.battleMode).toBe(outcome==='sortie'?'field':'city');
            await omitTactics(); page=seat(attacker);
            await page.locator('[data-pending-committed-selectable=true]').last().click();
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
            expect(region(after,to).population).toBeLessThan(region(start.core,to).population);
        }else if(outcome==='sortie'&&!after.postBattleSelection){
            expect(region(after,to).controller).toBe(defender);
            expect(after.turnPhase).toBe('action-window');
        }else{
            const mode=outcome==='besiege'||outcome==='withdraw'?outcome:'occupy';
            await ui('post-battle-mode-'+mode).click({timeout:45000});
            await click('post-battle-choice-'+(mode==='withdraw'?'withdraw:'+from:mode));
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
