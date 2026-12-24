import {expect,it} from 'vitest';
import {createInitialSystemState,createSeededRandom,executePipeline} from '../../../engine';
import {FateDominationDomain} from '../domain';
import {engineConfig} from '../game';
import {FATE_SITUATIONS} from '../data';
import type {FateDominationCommand,FateDominationCore} from '../domain/types';
import type {MatchState} from '../../../engine/types';
import {hasDirectDefeatProtection} from '../domain/mechanics';

function fixture(){
 const random=createSeededRandom('automatic-luck');
 const core=FateDominationDomain.setup(['0','1','2'],random);
 core.phase='action';core.currentPlayerId='0';core.turnOrder=['0','1','2'];core.currentTurnIndex=0;
 core.situation=FATE_SITUATIONS.find(s=>s.id==='sit1')!;
 for(const location of Object.values(core.battlefield))location.playerIds=[];
 core.battlefield.miyama.playerIds=['0','1','2'];
 for(const p of Object.values(core.players)){p.locationId='miyama';p.deploymentSlot=null;p.hasPassedAction=true;p.normalAttackPlayed=true;}
 const p=core.players['0'];p.hasPassedAction=false;p.hand=[{id:'luck-0',definitionId:'cardluck'},{id:'basic-0',definitionId:'cardB1'}];p.activeAttackIds=['luck-0','basic-0'];
 const state:MatchState<FateDominationCore>={core,sys:createInitialSystemState(core.playerIds,engineConfig.systems,'automatic-luck')};
 const run=(s:typeof state,type:string,payload:unknown={},playerId='0')=>executePipeline({domain:FateDominationDomain,systems:engineConfig.systems},s,{type,playerId,payload} as FateDominationCommand,random,core.playerIds);
 return {state,run};
}

it('正常行动结束进入战斗时，默认通过正式发动事件获得幸运保护',()=>{
 const {state,run}=fixture();
 expect(hasDirectDefeatProtection(state.core,'0')).toBe(false);
 const result=run(state,'PASS_ACTION');
 expect(result.success).toBe(true);expect(result.state.core.phase).toBe('battle');
 expect(hasDirectDefeatProtection(result.state.core,'0')).toBe(true);
 expect(result.events.filter(e=>e.type==='FATE_ABILITY_USED'&&(e.payload as {skillId?:string}).skillId==='luck-0')).toHaveLength(1);
 expect(result.state.core.players['0'].mana).toBe(state.core.players['0'].mana);
});

it('关闭自动只影响本人，并保留战斗阶段手动发动',()=>{
 const {state,run}=fixture();
 const disabled=run(state,'SET_AUTO_ABILITY',{abilityId:'cardluck',enabled:false});
 expect(disabled.success).toBe(true);
 const battle=run(disabled.state,'PASS_ACTION');
 expect(hasDirectDefeatProtection(battle.state.core,'0')).toBe(false);
 const manual=run(battle.state,'PLAY_SKILL',{skillId:'luck-0'});
 expect(manual.success).toBe(true);expect(hasDirectDefeatProtection(manual.state.core,'0')).toBe(true);
});

it('行动期与暗置幸运不会自动保护，不能通过开关绕过使用资格',()=>{
 const {state,run}=fixture();
 const enabled=run(state,'SET_AUTO_ABILITY',{abilityId:'cardluck',enabled:true});
 expect(enabled.success).toBe(true);expect(hasDirectDefeatProtection(enabled.state.core,'0')).toBe(false);
 enabled.state.core.players['0'].faceDownAttackIds=['luck-0'];
 const battle=run(enabled.state,'PASS_ACTION');
 expect(hasDirectDefeatProtection(battle.state.core,'0')).toBe(false);
 expect(run(state,'SET_AUTO_ABILITY',{abilityId:'cardPreparation',enabled:true}).success).toBe(false);
});

it('自动使用一次后关闭开关不会撤销已生效保护，也不会重复自动发动',()=>{
 const {state,run}=fixture();const battle=run(state,'PASS_ACTION');
 const off=run(battle.state,'SET_AUTO_ABILITY',{abilityId:'cardluck',enabled:false});
 expect(off.success).toBe(true);expect(hasDirectDefeatProtection(off.state.core,'0')).toBe(true);
 const on=run(off.state,'SET_AUTO_ABILITY',{abilityId:'cardluck',enabled:true});
 expect(on.success).toBe(true);expect(on.events.some(e=>e.type==='FATE_ABILITY_USED')).toBe(false);
});

it('每席偏好独立，多个幸运实例只自动发动一次',()=>{
 const {state,run}=fixture();
 const p=state.core.players['0'],other=state.core.players['1'];
 p.hand.push({id:'luck-copy-0',definitionId:'cardluck'});p.activeAttackIds.push('luck-copy-0');
 other.hand=[{id:'luck-1',definitionId:'cardluck'}];other.activeAttackIds=['luck-1'];
 const off=run(state,'SET_AUTO_ABILITY',{abilityId:'cardluck',enabled:false},'1');
 const result=run(off.state,'PASS_ACTION');
 expect(result.success).toBe(true);
 expect(hasDirectDefeatProtection(result.state.core,'0')).toBe(true);
 expect(hasDirectDefeatProtection(result.state.core,'1')).toBe(false);
 expect(result.events.filter(e=>e.type==='FATE_ABILITY_USED')).toHaveLength(1);
});
