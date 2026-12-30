import { getCurrentPrompt } from './helpers/domainFlowHarness';
import { expect, it } from 'vitest';
import { FLOW_COMMANDS } from '../../../engine/systems/FlowSystem';
import { MAGE_WARS_COMMANDS as C, MAGE_WARS_EVENTS as E } from '../domain';
import { MAGE_IDS } from '../domain/ids';
import { place, prepared, respond } from './helpers/cardScenario';
import { runCommand, getPromptOptions } from './helpers/domainFlowHarness';

function enterReset(card: number, owner='0') {
    const s = prepared(1700,MAGE_IDS.BEASTMASTER_APPRENTICE);
    place(s,'hidden',card,owner,{revealed:false, anchoredToPlayerId:'0'});
    s.sys.phase='reset';
    return runCommand(s,{type:FLOW_COMMANDS.ADVANCE_PHASE,playerId:'0',payload:{}});
}

it.each(['reset','channel','upkeep','never'])('在 %s 结束展示法力融合，聚魔与支付各一次',phase=>{
    let result=enterReset(1821);
    for (const current of ['reset','channel','upkeep']) {
        expect(result.success,result.error).toBe(true);
        expect(result.state.sys.phase).toBe(current);
        expect(getPromptOptions(result.state).map(o=>o.id)).toContain('reveal');
        const chosen = phase===current;
        result=respond(JSON.parse(JSON.stringify(result.state)),chosen?'reveal':'pass','0');
        if(chosen) break;
    }
    expect(result.success,result.error).toBe(true);
    expect(getCurrentPrompt(result.state)).toBeFalsy();
    expect(result.state.sys.phase).toBe('planning');
    expect(result.state.core.phaseReadyPlayerIds).toEqual([]);
    const mage=result.state.core.players['0'];
    expect(mage.mana).toBe(60 + mage.channeling + Number(phase==='reset') - (phase==='never'?0:4));
    expect(result.state.core.objects.hidden.revealed).toBe(phase!=='never');
});

it('格挡只按强制触发时机处理，重置和聚魔自动通过',()=>{
    const r=enterReset(1806);
    expect(r.success,r.error).toBe(true);
    expect(r.state.sys.phase).toBe('planning');
    expect(getCurrentPrompt(r.state)).toBeFalsy();
    expect(r.state.core.objects.hidden.revealed).toBe(false);
});

it.each(['mage','creature'])('%s 激活时展示锁链后可以改变行动，重新选移动只扣一次伤害',kind=>{
    const s=prepared(1700);
    place(s,'wolf',2819,'0',{life:8});
    const mage=kind==='mage';
    place(s,'chains',1807,'1',{revealed:false,...(mage?{anchoredToPlayerId:'0'}:{anchoredToObjectId:'wolf'})});
    const move=mage?{type:C.MOVE_MAGE,playerId:'0',payload:{toZoneId:'a2'}} as const
        :{type:C.MOVE_ARENA_OBJECT,playerId:'0',payload:{objectId:'wolf',toZoneId:'a2'}} as const;
    const start=runCommand(s,move);
    expect(start.success,start.error).toBe(true);
    expect(start.events.some(e=>e.type===E.CREATURE_ACTION_STARTED)).toBe(true);
    const revealed=respond(JSON.parse(JSON.stringify(start.state)),'reveal');
    expect(revealed.success,revealed.error).toBe(true);
    const core=revealed.state.core;
    expect(mage?core.players['0'].mageZoneId:core.objects.wolf.zoneId).toBe('a3');
    expect((mage?core.players['0']:core.objects.wolf).actionReady).toBe(true);
    expect(runCommand(revealed.state,{type:C.GUARD,playerId:'0',payload:mage?{objectId:'wolf'}:{}}).success).toBe(false);
    const end=runCommand(revealed.state,move);
    expect(end.success,end.error).toBe(true);
    expect((mage?end.state.core.players['0']:end.state.core.objects.wolf).damage).toBe(1);
    expect(end.events.filter(e=>e.type===E.MOVE_COMPLETED)).toHaveLength(1);
});

it('激活跳过后执行原移动，移入新区域能翻圣佑领地，无第二次移动',()=>{
    const s=prepared(1700);
    place(s,'chains',1807,'1',{revealed:false,anchoredToPlayerId:'0'});
    place(s,'ground',1913,'0',{revealed:false,anchoredToZoneId:'a2',zoneId:'a2'});
    const start=runCommand(s,{type:C.MOVE_MAGE,playerId:'0',payload:{toZoneId:'a2'}});
    const moved=respond(start.state,'pass');
    expect(moved.success,moved.error).toBe(true);
    expect(moved.state.core.players['0'].mageZoneId).toBe('a2');
    const ground=respond(moved.state,'reveal','0');
    expect(ground.success,ground.error).toBe(true);
    expect(ground.state.core.objects.ground.revealed).toBe(true);
    const end=respond(ground.state,'pass');
    expect(getCurrentPrompt(end.state)).toBeFalsy();
    expect(end.state.core.players['0'].damage).toBe(0);
    expect([...start.events,...moved.events,...ground.events,...end.events].filter(e=>e.type===E.MAGE_MOVED)).toHaveLength(1);
});
