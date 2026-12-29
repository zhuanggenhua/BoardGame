import { buildMageWarsAiLegalActions } from '../ai';
import { buildEquipmentAttackTargetsBySource } from '../ui/targetSelectionReadModel';
import { declineGift } from './helpers/cardScenario';
import { FLOW_COMMANDS } from '../../../engine/systems/FlowSystem';
import { it, expect } from 'vitest';
import { prepared, cast, place } from './helpers/cardScenario';
import { fixedRandom, runCommand } from './helpers/domainFlowHarness';
import { MAGE_WARS_COMMANDS as C } from '../domain';
import { doesMageWarsWallBlockLineOfSight as blocked } from '../domain/utils';

function wallState() {
    const r=cast(prepared(2500),{targetWallEdgeId:'a3-b3'});
    expect(r.success,r.error).toBe(true);
    return r.state;
}
it.each([[4,0],[5,1],[9,1],[10,2]])('烈火之墙 5 骰分别处理护甲和燃烧，效果骰 %i', (effect,burn)=>{
    const s=wallState();
    place(s,'wolf',2819,'1',{armor:2,life:12});
    s.core.phaseActorId='1';
    const r=runCommand(s,{type:C.MOVE_ARENA_OBJECT,playerId:'1',payload:{objectId:'wolf',toZoneId:'b3'}},
        {...fixedRandom,d:n=>n===12?effect:3});
    expect(r.success,r.error).toBe(true);
    expect(r.state.core.objects.wolf.damage).toBe(3);
    expect(r.state.core.objects.wolf.statusTokens.burn??0).toBe(burn);
    expect(r.events.some(e=>e.type==='MW_SPELL_ATTACK_ROLLED')).toBe(true);
});
it.each([2801,2820])('%i 火焰免疫或飞越不掷骰',id=>{
    const s=wallState();
    place(s,'mover',id,'1',{life:10});
    s.core.phaseActorId='1';
    const r=runCommand(s,{type:C.MOVE_ARENA_OBJECT,playerId:'1',payload:{objectId:'mover',toZoneId:'b3'}});
    expect(r.success,r.error).toBe(true);
    expect(r.state.core.objects.mover.damage).toBe(0);
    expect(r.events.some(e=>e.type==='MW_SPELL_ATTACK_ROLLED')).toBe(false);
});
it('斜向视线按穿过的边与拐角判断，正反方向一致',()=>{
    const s=wallState();
    const first=s.core.walls['a3-b3']!;
    for(const [from,to] of [['a3','c2'],['c2','a3']] as const) expect(blocked(s.core,from,to)).toBe(true);
    expect(blocked(s.core,'a3','b2')).toBe(false);
    s.core.walls['a2-a3']={...first,id:'second',edgeId:'a2-a3',zoneIds:['a2','a3']};
    expect(blocked(s.core,'a3','b2')).toBe(true);
    expect(blocked(s.core,'b2','a3')).toBe(true);
});

it('荆棘墙不占区，近战可从两侧攻击，受伤重生，摧毁后恢复视线',()=>{
    const state=cast(prepared(25700),{targetWallEdgeId:'a3-b3'}).state;
    const id=state.core.walls['a3-b3']!.id;
    const cmd={type:C.DECLARE_ATTACK,playerId:'0',payload:{targetObjectId:id}} as const;
    const r=runCommand(state,cmd);
    expect(r.success,r.error).toBe(true);
    expect(r.state.core.walls['a3-b3']?.damage).toBe(3);
    const regen=declineGift(runCommand({...r.state,sys:{...r.state.sys,phase:'channel'}},{type:FLOW_COMMANDS.ADVANCE_PHASE,playerId:'0',payload:{}}));
    expect(regen.state.core.walls['a3-b3']?.damage).toBe(1);
    place(r.state,'wolf',2819,'1',{zoneId:'b3'});
    const next={...r.state,core:{...r.state.core,phaseActorId:'1',activeCreatureAction:undefined}};
    const other=runCommand(next,{type:C.DECLARE_OBJECT_ATTACK,playerId:'1',payload:{attackerObjectId:'wolf',attackProfileId:'attack-0',targetObjectId:id}});
    expect(other.success,other.error).toBe(true);
    expect(other.state.core.walls['a3-b3']).toBeUndefined();
    expect(other.state.core.players['0'].discardSpellCardIds).toContain(25700);
    expect(blocked(other.state.core,'a3','b3')).toBe(false);
});
it.each([[1700,0],[1705,10],[1710,12]])('法术 %i 攻击烈火之墙，免疫、以太和水流加骰', (id,damage)=>{
    const s=prepared(id);
    s.core.walls=wallState().core.walls;
    const wall=s.core.walls['a3-b3']!;
    const r=runCommand(s,{type:C.CAST_SPELL,playerId:'0',payload:{spellCardId:id,manaCost:id===1710?4:8,targetObjectId:wall.id}},
        {...fixedRandom,d:()=>5});
    if(!damage) expect(r.success).toBe(false);
    else {
        expect(r.success,r.error).toBe(true);
        expect(r.events.find(e=>e.type==='DAMAGE_DEALT')?.payload).toMatchObject({actualDamage:damage});
        expect(r.state.core.walls['a3-b3']).toBeUndefined();
    }
});
it('非以太攻击掷出的 2 点对虚体无效',()=>{
    const s=wallState();
    const wall=s.core.walls['a3-b3']!;
    const r=runCommand(s,{type:C.DECLARE_ATTACK,playerId:'0',payload:{targetObjectId:wall.id}},{...fixedRandom,d:()=>6});
    expect(r.success,r.error).toBe(true);
    expect(r.state.core.walls['a3-b3']?.damage).toBe(0);
});

it('武器和法师可选敌方墙，AI 与界面产生的命令在领域执行时实际损伤墙体',()=>{
    const s=prepared(1700);
    s.core.walls=cast(prepared(25700),{targetWallEdgeId:'a3-b3'}).state.core.walls;
    const wall=s.core.walls['a3-b3']!;
    wall.ownerId='1';
    place(s,'staff',3704,'0',{combatProfilesSource:'config'});
    const payload=buildEquipmentAttackTargetsBySource(s,'0').get('staff')?.objects.get(wall.id);
    expect(payload).toBeDefined();
    const ai=buildMageWarsAiLegalActions({playerId:'0',state:s}).flatMap(a=>a.commands)
        .filter(c=>(c.payload as {targetObjectId?:string}).targetObjectId===wall.id);
    expect(ai.map(c=>c.type)).toEqual(expect.arrayContaining([C.DECLARE_ATTACK,C.DECLARE_EQUIPMENT_ATTACK,C.CAST_SPELL]));
    const hit=runCommand(s,{type:C.DECLARE_EQUIPMENT_ATTACK,playerId:'0',payload:payload!});
    expect(hit.success,hit.error).toBe(true);
    expect(hit.state.core.walls[wall.edgeId]?.damage).toBeGreaterThan(0);
});
