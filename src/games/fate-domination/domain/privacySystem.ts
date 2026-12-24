import { SPECTATOR_PLAYER_ID } from '../../../engine/playerView';
import type { GameEvent } from '../../../engine/types';
import type { EngineSystem } from '../../../engine/systems/types';
import type { FateDominationCore } from './types';
import { projectFateLogEntry } from '../actionLog';

/** The public core is not enough: deterministic replay events also contain private pile facts. */
export function projectFateEvent(event:GameEvent,core:FateDominationCore,viewerId:string):GameEvent {
 const payload={...(event.payload as Record<string,unknown>)};
 for(const key of ['deck','mercuryDeck','discard','eventDraw','recycledAttackDecks','recycledEventDeck'])delete payload[key];
 if (Array.isArray(payload.shinjiReplacements)) payload.shinjiReplacements = payload.shinjiReplacements.map(item => {
  const { deck: _deck, ...visible } = item as Record<string, unknown>; return visible;
 });
 const owner=payload.playerId===viewerId;
 if(event.type==='FATE_AUTO_ABILITY_PREFERENCE_SET'&&!owner){delete payload.abilityId;delete payload.enabled;}
 if(event.type==='FATE_CARDS_DRAWN'&&!owner)delete payload.drawn;
 if(event.type==='FATE_MERCURY_DRAWN'&&!owner)delete payload.drawn;
 if(event.type==='FATE_TIME_CONTROL_PLAYED'&&!owner)delete payload.cardId;
 if(event.type==='FATE_QUADRUPLE_SPEED'&&!owner){
  const player=core.players[String(payload.playerId)];
  if(player && Array.isArray(player.hand) && player.hand.some(card=>card.id===payload.closedCardId))delete payload.closedCardId;
 }
 if(event.type==='FATE_ABILITY_USED'&&!owner){
  const player=core.players[String(payload.playerId)];
  if(player && Array.isArray(player.faceDownAttackIds) && player.faceDownAttackIds.includes(String(payload.skillId))){delete payload.skillId;delete payload.usageKey;}
 }
 if(event.type==='FATE_CHARIOT_DRAWN'&&!owner)delete payload.offered;
 if(event.type==='FATE_INVESTIGATION_VIEWED'&&!owner)delete payload.offered;
 if(event.type==='FATE_INVESTIGATION_RESOLVED'&&!owner && payload.targetPlayerId!==viewerId)delete payload.cardId;
 if(event.type==='FATE_RIN_GEM_USED'&&!owner)delete payload.cardIds;
 if(event.type==='FATE_TOKIOMI_ITEM_USED'&&!owner)delete payload.cardId;
 if(event.type==='FATE_TOKIOMI_GRIMOIRE_STEP' && (payload.stage==='owner-discard' ? payload.ownerId!==viewerId : !owner))delete payload.cardIds;
 if(event.type==='SERVANT_SELECTED'&&!owner&&!core.players[String(payload.playerId)]?.isRevealed)delete payload.servantId;
 if(event.type==='ATTACK_CARD_SELECTED'&&!owner)delete payload.cardId;
 if(event.type==='CARD_INSPECTED'&&!owner && payload.cardId!==core.situation.id && payload.cardId!==core.miyamaEvent.id)delete payload.cardId;
 if(event.type==='ATTACKS_CONFIRMED'&&!owner){
  const hidden=Array.isArray(payload.faceDownIds)?payload.faceDownIds:[];
  if(Array.isArray(payload.cardIds))payload.cardIds=payload.cardIds.map((id,index)=>hidden.includes(id)?`hidden-played-${index}`:id);
  delete payload.faceDownIds;
 }
 if(event.type.startsWith('SYS_INTERACTION_')){
  delete payload.interactionData;
  if(!owner){delete payload.value;delete payload.optionId;delete payload.optionIds;}
 }
 return {...event,payload};
}
export function createFatePrivacySystem():EngineSystem<FateDominationCore>{
 return {id:'fate-private-view',name:'Fate 隐藏信息投影',priority:100,
  playerView:(state,viewerId)=>({
   eventStream:{...state.sys.eventStream,entries:state.sys.eventStream.entries.map(entry=>({...entry,event:projectFateEvent(entry.event,state.core,viewerId)}))},
   actionLog:{...state.sys.actionLog,entries:state.sys.actionLog.entries.flatMap(entry=>{const visible=projectFateLogEntry(entry,state.core,viewerId);return visible?[visible]:[];})},
   undo:{...state.sys.undo,snapshots:[],snapshotCursors:[],restoredRandomCursor:undefined,snapshotCount:state.sys.undo.snapshots.length},
   refereeTrace:undefined,
   ...(viewerId===SPECTATOR_PLAYER_ID?{interaction:{queue:[],isBlocked:Boolean(state.sys.interaction.current)}}:{}),
  }),
 };
}
