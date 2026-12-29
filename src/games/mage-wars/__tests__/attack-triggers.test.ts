import { MAGE_IDS } from '../domain/ids';
import { it, expect, describe } from 'vitest';
import { FLOW_COMMANDS } from '../../../engine/systems/FlowSystem';
import { prepared, place } from './helpers/cardScenario';
import { runCommand } from './helpers/domainFlowHarness';
import { MAGE_WARS_COMMANDS as CMD } from '../domain';
import { MAGE_WARS_EVENTS as EVT } from '../domain/events';
import { reduceEvent } from '../domain/reducer';

describe('攻击伤害与维持阶段的直接伤害分开结算', () => {
    it('2910 和 2208 同区各结算一次，毒素免疫和非活体都不受影响', () => {
        const s = prepared(3410, MAGE_IDS.WARLOCK_APPRENTICE);
        place(s,'demon',2910,'1',{life:16});
        place(s,'cloud',2208,'0',{anchoredToZoneId:'a3'});
        place(s,'skeleton',2826,'1');
        place(s,'cat',2906,'0',{life:8});
        const r = runCommand({...s,sys:{...s.sys,phase:'channel'}}, {type:FLOW_COMMANDS.ADVANCE_PHASE,playerId:'0',payload:{}});
        expect(r.success,r.error).toBe(true);
        const {objects,players}=r.state.core;
        expect([players['0'],players['1'],objects.cat,objects.demon,objects.skeleton].map(t=>t?.damage)).toEqual([4,4,4,0,0]);
    });
    it('2209 对敌方法师和生物分别首次受伤各加一，2903 每次受敌人攻击受伤加一，治疗移除', () => {
        const s = prepared(3410);
        place(s,'pentagram',2209,'0',{mana:0});
        place(s,'ape',2903,'1',{life:18});
        for (const target of ['1','ape','ape','ape','ape']) {
            s.core.players['0'].actionReady=true;
            const r = runCommand(s,{type:CMD.DECLARE_ATTACK,playerId:'0',payload:target==='1'?{targetPlayerId:'1'}:{targetObjectId:target}});
            expect(r.success,r.error).toBe(true);
            s.core=r.state.core;
        }
        expect(s.core.objects.pentagram).toMatchObject({mana:2,pentagramTargetObjectIdsThisRound:['1','ape']});
        expect(s.core.objects.ape.rageMarkers).toBe(3);
        for (const amount of [2,10]) {
            s.core=reduceEvent(s.core,{type:EVT.ARENA_OBJECT_REGENERATED,payload:{objectId:'ape',actualHealing:amount,regeneration:amount,ownerId:'1',sourceObjectIds:[]},timestamp:1});
            expect(s.core.objects.ape.rageMarkers).toBe(amount===2?2:0);
        }
    });
    it('2817 同轮两名友军被攻击击杀只放一个怒气，下一轮可以再加', () => {
        const s = prepared(3410);
        place(s,'angel',2817,'1',{combatProfilesSource:'config',life:14});
        for (const [i, round] of [1,1,2,3,4,5].entries()) {
            s.core.turnNumber=round;
            s.core.players['0'].actionReady=true;
            place(s,'prey'+i,2819,'1',{life:1});
            const r = runCommand(s,{type:CMD.DECLARE_ATTACK,playerId:'0',payload:{targetObjectId:'prey'+i}});
            expect(r.success,r.error).toBe(true);
            s.core=r.state.core;
            expect(s.core.objects['prey'+i]).toBeUndefined();
            expect(s.core.objects.angel.wrathMarkers).toBe(Math.min(round,4));
        }
        s.core.activeCreatureAction=undefined;
        s.core.phaseActorId='1';
        const r=runCommand(s,{type:CMD.DECLARE_OBJECT_ATTACK,playerId:'1',
            payload:{attackerObjectId:'angel',attackProfileId:'attack-0',targetPlayerId:'0'}});
        expect(r.success,r.error).toBe(true);
        expect(r.state.core.players['0'].damage).toBe(8);
    });
});

it('法师使用武器也会触发五芒星和高山猩猩的狂怒',()=>{
    const s=prepared(3704);
    place(s,'staff',3704,'0',{combatProfilesSource:'config'});
    place(s,'star',2209,'0',{mana:0});
    place(s,'ape',2903,'1',{life:16});
    const r=runCommand(s,{type:CMD.DECLARE_EQUIPMENT_ATTACK,playerId:'0',
        payload:{equipmentObjectId:'staff',attackProfileId:'attack-0',targetObjectId:'ape'}});
    expect(r.success,r.error).toBe(true);
    expect(r.state.core.objects.ape.rageMarkers).toBe(1);
    expect(r.state.core.objects.star.mana).toBe(1);
});
