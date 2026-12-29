import { getCurrentPrompt as readCurrentMageWarsPrompt } from './helpers/domainFlowHarness';
import { it, expect } from 'vitest';
import { cast, place, prepared, respond } from './helpers/cardScenario';
import { runCommand, getPromptOptions } from './helpers/domainFlowHarness';
import { MAGE_WARS_COMMANDS as C } from '../domain';

it('2818 横扫先攻击守卫，等反击步骤完成才能选择另一个目标，一个行动最多两次',()=>{
    const s=prepared(2818);
    place(s,'lord',2818,'0',{combatProfilesSource:'config',life:14});
    place(s,'guard',2819,'1',{guarding:true,life:14,armor:0,combatProfilesSource:'config'});
    const attack = (payload: {targetObjectId:string} | {targetPlayerId:string}) => runCommand(s,
        {type:C.DECLARE_OBJECT_ATTACK,playerId:'0',payload:{attackerObjectId:'lord',attackProfileId:'attack-1',...payload}});
    expect(attack({targetPlayerId:'1'}).error).toBe('guardInterceptionRequired');
    const hit=attack({targetObjectId:'guard'});
    expect(hit.success,hit.error).toBe(true);
    expect(hit.state.core.objects.guard.damage).toBe(4);
    expect(getPromptOptions(hit.state).some(o=>o.id==='pass')).toBe(true);
    const passed=respond(hit.state,'pass');
    expect(passed.success,passed.error).toBe(true);
    expect(getPromptOptions(passed.state).map(o=>o.id)).toContain('sweep:1');
    expect(respond(passed.state,'sweep:guard','0').success).toBe(false);
    const second=respond(passed.state,'sweep:1','0');
    expect(second.success,second.error).toBe(true);
    expect(second.state.core.players['1'].damage).toBe(4);
    expect(second.state.core.objects.lord.actionReady).toBe(false);
    expect(readCurrentMageWarsPrompt(second.state)).toBeFalsy();
});
it('横扫首击致死仍可放弃第二击',()=>{
    const s=prepared(2818);
    place(s,'lord',2818,'0',{combatProfilesSource:'config',life:14});
    place(s,'victim',2819,'1',{life:2,armor:0});
    const first=runCommand(s,{type:C.DECLARE_OBJECT_ATTACK,playerId:'0',payload:{attackerObjectId:'lord',attackProfileId:'attack-1',targetObjectId:'victim'}});
    expect(first.state.core.objects.victim).toBeUndefined();
    const r=respond(first.state,'stop','0');
    expect(r.success,r.error).toBe(true);
    expect(r.state.core.players['1'].damage).toBe(0);
});
it.each([1808,3402,2819])('阻挡视线的墙阻止结界、治疗和召唤 %i，飞行目标仍可见',card=>{
    const wall=cast(prepared(2500),{targetWallEdgeId:'a3-b3'});
    const s=prepared(card);
    s.core.walls=wall.state.core.walls;
    place(s,'wolf',2819,'1',{zoneId:'b3',damage:2,life:10});
    const payload=card===2819?{targetZoneId:'b3' as const}:{targetObjectId:'wolf'};
    expect(cast(s,payload).error).toBe(card===2819?'targetOutOfRange':'lineOfSightBlockedByWall');
    if(card!==2819){
        place(s,'bird',2820,'1',{zoneId:'b3',damage:2,life:5});
        const r=cast(s,{targetObjectId:'bird'});
        expect(r.success,r.error).toBe(true);
    }
});

it('战斗怒火等待守卫反击，另一个守卫继续拦截，装备不是合法目标',()=>{
    const s=prepared(3416);
    for(const id of ['front','rear']) place(s,id,2819,'1',{combatProfilesSource:'config',guarding:true,life:15});
    place(s,'armor',3705,'1');
    const boosted=cast(s,{targetPlayerId:'0'});
    const hit=runCommand(boosted.state,{type:C.DECLARE_ATTACK,playerId:'0',payload:{targetObjectId:'front'}});
    expect(hit.success,hit.error).toBe(true);
    expect(readCurrentMageWarsPrompt(hit.state)?.playerId).toBe('1');
    const counter=respond(hit.state,'counterstrike');
    expect(counter.success,counter.error).toBe(true);
    const ids=getPromptOptions(counter.state).map(o=>o.id);
    expect(ids).toContain('attack:mage-basic-melee:object:rear');
    expect(ids).not.toContain('attack:mage-basic-melee:object:front');
    expect(ids).not.toContain('attack:mage-basic-melee:object:armor');
    expect(ids).not.toContain('attack:mage-basic-melee:player:1');
    const next=respond(counter.state,'attack:mage-basic-melee:object:rear','0');
    expect(next.success,next.error).toBe(true);
    expect(next.state.core.objects.rear.damage).toBeGreaterThan(0);
    expect(readCurrentMageWarsPrompt(respond(next.state,'pass').state)).toBeFalsy();
});
it('横扫两击之后才追加战斗怒火的快速近战',()=>{
    const s=prepared(3416);
    place(s,'lord',2818,'0',{combatProfilesSource:'config',life:14});
    place(s,'wolf',2819,'1',{life:15});
    const boosted=cast(s,{targetObjectId:'lord'});
    const first=runCommand(boosted.state,{type:C.DECLARE_OBJECT_ATTACK,playerId:'0',payload:{
        attackerObjectId:'lord',attackProfileId:'attack-1',targetObjectId:'wolf'}});
    expect(first.success,first.error).toBe(true);
    const second=respond(first.state,'sweep:1','0');
    expect(second.success,second.error).toBe(true);
    const third=respond(second.state,'attack:attack-0:player:1','0');
    expect(third.success,third.error).toBe(true);
    expect(third.state.core.players['1'].damage).toBeGreaterThan(second.state.core.players['1'].damage);
    expect(readCurrentMageWarsPrompt(third.state)).toBeFalsy();
});
