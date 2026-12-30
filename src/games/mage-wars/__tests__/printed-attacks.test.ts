import { it, expect } from 'vitest';
import { MAGE_WARS_COMMANDS as C } from '../domain';
import { buildMageWarsAiLegalActions } from '../ai';
import { buildEquipmentAttackTargetsBySource } from '../ui/targetSelectionReadModel';
import { fixedRandom, runCommand } from './helpers/domainFlowHarness';
import { place, prepared } from './helpers/cardScenario';

// 原卡每一栏独立打一次。固定攻击骰为 1 普通伤，效果骰取最高档。
const profiles = [
    [2800,4],[2801,2],[2802,5,7],[2803,3,4],[2804,4,3],[2806,5],[2807,2,3],[2808,3],
    [2809,2,4],[2810,4,2],[2811,2],[2812,3],[2813,4],[2814,3],[2816,4,2],[2817,4],
    [2818,6,4],[2819,4],[2820,3],[2821,2],[2822,3],[2824,4],[2825,2],[2826,4],
    [2901,4,3],[2902,5],[2903,4],[2904,2],[2905,2],[2906,2],[2907,4],[2908,1],
    [2909,5],[2910,4],[3701,4],[3704,4,3],[3706,4],[3710,4],[3722,4],
].flatMap(([id,...counts])=>counts.map((dice,index)=>({id,index,dice})));

function attack(id:number, index:number, target=2819, owner='1', armor=0) {
    const s=prepared(1700);
    const ranged = (index===0 && [2803,2809,2810,2816,3722].includes(id)) || (index===1 && id===3704);
    place(s,'actor',id,'0',{combatProfilesSource:'config', life:18});
    place(s,'victim',target,owner,{life:30,armor,zoneId:ranged?'b3':'a3'});
    s.core.players[owner].mana=9;
    const payload={attackProfileId:'attack-'+index,targetObjectId:'victim'};
    const command=id<3700
        ? {type:C.DECLARE_OBJECT_ATTACK,playerId:'0',payload:{...payload,attackerObjectId:'actor'}} as const
        : {type:C.DECLARE_EQUIPMENT_ATTACK,playerId:'0',payload:{...payload,equipmentObjectId:'actor'}} as const;
    if (owner==='1') {
        const actions=buildMageWarsAiLegalActions({state:s,playerId:'0'}).flatMap(a=>a.commands);
        expect(actions).toContainEqual(expect.objectContaining({type:command.type,payload:command.payload}));
        if (id>=3700) expect(buildEquipmentAttackTargetsBySource(s,'0').get('actor')?.objects.get('victim')).toEqual(command.payload);
    }
    const r=runCommand(s,command,{...fixedRandom,d:sides=>sides===12?12:3});
    expect(r.success,r.error).toBe(true);
    return r.state.core;
}
it.each(profiles)('印刷攻击 $id 第 $index 栏的伤害、效果、耗费行动',({id,index,dice})=>{
    const c=attack(id,index);
    const target=c.objects.victim;
    const strikes=index===1 && id===2804?2:index===1 && id===2901?3:1;
    expect(target.damage).toBe(dice*strikes);
    expect((id<3700?c.objects.actor:c.players['0']).actionReady).toBe(false);
    const expected = id===2801 ? {burn:1} : [2803,2818,3701].includes(id)?{burn:2}
        : [2808,2825].includes(id)?{rot:1}:id===2809 && !index?{cripple:1}
        : id===2810 && !index?{weak:2}:[2817,3706].includes(id)?{stun:1}:{};
    expect(Object.fromEntries(Object.entries(target.statusTokens ?? {}).filter(([,n])=>n))).toEqual(expected);
    expect(target.tauntedBy).toBe(id===2821?'actor':undefined);
    expect(c.players['1'].mana).toBe(9-(id===2807?index+1:id===3704?1:0));
});
it.each([2807,3704])('%i 流失只作用于受伤的敌方生物，友方、魔物、无伤都不扣',id=>{
    expect(attack(id,0,2819,'0').players['0'].mana).toBe(9);
    expect(attack(id,0,2221).players['1'].mana).toBe(9);
    expect(attack(id,0,2819,'1',10).players['1'].mana).toBe(9);
});
it.each([[2800,2],[2802,1],[2813,3],[2816,1],[2822,1],[2908,1],[2910,1],[3722,1]])('%i 穿刺抵消对应护甲', (id, pierce)=>{
    const dice=profiles.find(p=>p.id===id)!.dice;
    expect(attack(id,0,2819,'1',pierce).objects.victim.damage).toBe(dice);
    expect(attack(id,0,2819,'1',pierce+1).objects.victim.damage).toBe(dice-1);
});
