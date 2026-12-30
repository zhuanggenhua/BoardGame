import { it, expect } from 'vitest';
import { MAGE_WARS_COMMANDS as C } from '../domain';
import { place, prepared, cast } from './helpers/cardScenario';
import { runCommand, getPromptOptions } from './helpers/domainFlowHarness';
import { buildMageWarsAiLegalActions } from '../ai';

it.each([2816,3722])('第 46 页 %i 远程攻击可选同区飞行生物，守卫落地后恢复最小射程',card=>{
    const s=prepared(1700);
    place(s,'source',card,'0',{combatProfilesSource:'config'});
    place(s,'falcon',2820,'1',{life:12,armor:0});
    const payload={targetObjectId:'falcon',attackProfileId:'attack-0'};
    const cmd=card===2816?{type:C.DECLARE_OBJECT_ATTACK,playerId:'0',payload:{...payload,attackerObjectId:'source'}} as const
        :{type:C.DECLARE_EQUIPMENT_ATTACK,playerId:'0',payload:{...payload,equipmentObjectId:'source'}} as const;
    const r=runCommand(s,cmd);
    expect(r.success,r.error).toBe(true);
    expect(r.state.core.objects.falcon.damage).toBe(4);
    const ai=buildMageWarsAiLegalActions({state:s,playerId:'0'}).flatMap(a=>a.commands);
    expect(ai).toContainEqual(expect.objectContaining({type:cmd.type,payload:expect.objectContaining(cmd.payload)}));
    s.core.objects.falcon.guarding=true;
    expect(runCommand(s,cmd).error).toBe('targetOutOfRange');
});
it('FAQ 18 缠绕藤蔓禁止单体远程和闪电跳转，区域攻击依然有效，宿主可越过守卫打藤蔓',()=>{
    for(const id of [1700,1701,1703]){
        const s=prepared(id);
        place(s,'vine',2224,'1',{life:8,armor:0,anchoredToPlayerId:'0'});
        place(s,'guard',2819,'1',{guarding:true,life:12});
        expect(cast(s,{targetObjectId:'vine'}).error).toBe(id===1701?'missingTargetZone':'rangedAttackForbiddenTarget');
        const melee=runCommand(s,{type:C.DECLARE_ATTACK,playerId:'0',payload:{targetObjectId:'vine'}});
        expect(melee.state.core.objects.vine.damage).toBe(3);
        if(id===1701) expect(cast(s,{targetZoneId:'a3'}).state.core.objects.vine.damage).toBe(7);
        if(id===1703){
            const first=cast(s,{targetObjectId:'guard'});
            expect(first.success,first.error).toBe(true);
            const ids=getPromptOptions(first.state).map(o=>o.id);
            expect(ids).toContain('jump:1');
            expect(ids).not.toContain('jump:vine');
        }
    }
});
