import type {MatchState,RandomFn} from '../../../engine/types';
import type {FateDominationCore,FateDominationEvent,PlaySkillCommand} from './types';
import {resolveFateAbilityDefinition} from './abilityRegistry';
import {resolveFateAbilitySource,fateAbilityUsageKey} from './abilitySource';
import {validate} from './commands';
import {execute} from './reducer';

/** 数字辅助只提交原有合法动作，不能把可选能力变成规则被动。 */
export function automaticFateAbilityEvents(state:MatchState<FateDominationCore>,event:FateDominationEvent,random:RandomFn):FateDominationEvent[]{
 if(state.core.phase!=='battle'||(event.type!=='ACTION_PASSED'&&event.type!=='FATE_AUTO_ABILITY_PREFERENCE_SET'))return [];
 const events:FateDominationEvent[]=[];
 for(const playerId of state.core.playerIds){
  const player=state.core.players[playerId];
  for(const sourceId of [...player.activeAttackIds,...player.activeSkills]){
   const source=resolveFateAbilitySource(player,sourceId,state.core.ruleState.copies);
   const definition=source&&resolveFateAbilityDefinition(source.definitionId,state.core.phase);
   if(!definition?.defaultAutoUse||player.autoAbilityPreferences?.[definition.id]===false)continue;
   const command:PlaySkillCommand={type:'PLAY_SKILL',playerId,payload:{skillId:sourceId},timestamp:event.timestamp};
   if(!validate(state,command).valid)continue;
   // 同一防护只需代为发动一个实例，费用、次数、抑制与暗置仍由正式校验负责。
   const alreadyUsed=[...player.activeAttackIds,...player.activeSkills].some(id=>{
    const other=resolveFateAbilitySource(player,id,state.core.ruleState.copies);
    return other?.definitionId===definition.id&&player.usedAbilityIds.includes(fateAbilityUsageKey(id,'battle'));
   });
   if(alreadyUsed)continue;
   events.push(...execute(state,command,random));
   break;
  }
 }
 return events;
}
