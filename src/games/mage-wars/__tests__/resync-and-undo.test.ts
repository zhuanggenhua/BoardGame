import { getCurrentPrompt as readCurrentMageWarsPrompt } from './helpers/domainFlowHarness';
import { it,expect } from 'vitest';
import { UNDO_COMMANDS as U } from '../../../engine/systems/UndoSystem';
import { applyPlayerViewToState } from '../../../engine/ai/playerView';
import { stripStateForTransport } from '../../../engine/transport/stateProjection';
import { engineConfig } from '../game';
import { MAGE_WARS_COMMANDS as C } from '../domain';
import { prepared,place,respond } from './helpers/cardScenario';
import { runCommand,getPromptOptions } from './helpers/domainFlowHarness';

function enter() {
    const s=prepared(3402);
    s.core.players['1'].mana=9;
    for(const [i,card] of [1823,1907].entries()) place(s,'mwobj-1-hidden-'+i,card,'1',{
        anchoredToZoneId:'a2',zoneId:'a2',revealed:false,
    });
    const r=runCommand(s,{type:C.MOVE_MAGE,playerId:'0',payload:{toZoneId:'a2'}});
    expect(r.success,r.error).toBe(true);
    return JSON.parse(JSON.stringify(r.state)) as typeof s;
}

it('恢复双陷阱排序和单陷阱付款，只有控制者可见暗置牌与选项',()=>{
    const state=enter();
    for(const viewer of ['0','1',null]){
        const view=stripStateForTransport(applyPlayerViewToState(engineConfig,state,viewer)) as typeof state;
        if(viewer==='1'){
            expect(getPromptOptions(view)).toHaveLength(2);
        }else{
            expect(view.core.objects['mwobj-1-hidden-0'].sourceSpellCardId).toBe(0);
            expect(JSON.stringify(view.sys).includes('狱火陷阱')).toBe(false);
            expect(JSON.stringify(view.sys).includes('传送陷阱')).toBe(false);
        }
    }
    const first=respond(state,'first:mwobj-1-hidden-0');
    const saved=JSON.parse(JSON.stringify(first.state));
    const pay=respond(saved,'pay');
    expect(pay.success,pay.error).toBe(true);
    const next=respond(pay.state,'zone-a1');
    expect(next.state.core.players['0']).toMatchObject({damage:4,mageZoneId:'a1'});
    expect(next.state.core.players['1'].mana).toBe(5);
});

it('双陷阱处理结束，双方同意撤销后恢复原区、法力、暗牌、行动与交互队列',()=>{
    const state=enter();
    const first=respond(state,'first:mwobj-1-hidden-0');
    const paid=respond(first.state,'pay');
    const done=respond(paid.state,'zone-a1');
    expect(done.success,done.error).toBe(true);
    const request=runCommand(done.state,{type:U.REQUEST_UNDO,playerId:'0',payload:{}});
    expect(request.success,request.error).toBe(true);
    expect(request.state.sys.undo.pendingRequest).toBeTruthy();
    const approved=runCommand(request.state,{type:U.APPROVE_UNDO,playerId:'1',payload:{}});
    expect(approved.success,approved.error).toBe(true);
    expect(approved.state.core.players['0']).toMatchObject({mageZoneId:'a3',damage:0,actionReady:true});
    expect(approved.state.core.players['1'].mana).toBe(9);
    expect(Object.values(approved.state.core.objects).map(o=>o.revealed)).toEqual([false,false]);
    expect(approved.state.core.pendingTraps).toBeUndefined();
    expect(readCurrentMageWarsPrompt(approved.state)).toBeFalsy();
    expect(approved.state.sys.interaction.queue).toHaveLength(0);
});
