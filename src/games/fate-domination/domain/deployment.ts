import type {FateDominationCore,LocationId,PlayerState} from './types';
import { fateSituationClosesLocation } from './environmentRules';

/** 倨傲先找符合战果条件的单人战场，再检查该战场能否进入。 */
export function fateKaynethDeployment(core:FateDominationCore,playerId:string) {
 const player=core.players[playerId];
 if(player.masterId!=='m_kayneth')return {required:[] as LocationId[],blocked:false};
 const matching=(['miyama','shinto'] as LocationId[]).filter(id=>{
  const ids=core.battlefield[id].playerIds;
  return ids.length===1 && ids[0]!==playerId && !core.players[ids[0]].eliminated && core.players[ids[0]].victoryPoints<player.victoryPoints;
 });
 const required=matching.filter(id=>!fateSituationClosesLocation(core.situation,id)
  && (core.battlefield[id].capacity===null || core.battlefield[id].playerIds.length<core.battlefield[id].capacity!));
 return {required,blocked:matching.length>0 && required.length===0};
}
/** CHM setup C/D: workshop mana 2/1/1/1, battlefield terrain 3/1. */
export const FATE_DEPLOYMENT_BONUSES:Record<LocationId,readonly number[]>={workshop:[2,1,1,1],miyama:[3,1],shinto:[3,1],recon:[]};
export function fateOccupiedDeploymentSlots(player: Pick<PlayerState, 'deploymentSlot' | 'secondaryDeploymentSlot'>): number[] {
 return [player.deploymentSlot, player.secondaryDeploymentSlot].filter((slot): slot is number => typeof slot === 'number');
}
export function legalFateDeploymentSlots(core:FateDominationCore,locationId:LocationId):(number|null)[] {
 const occupied=new Set(core.battlefield[locationId].playerIds.flatMap(id=>fateOccupiedDeploymentSlots(core.players[id])));
 const remaining=FATE_DEPLOYMENT_BONUSES[locationId].map((bonus,index)=>({bonus,index})).filter(slot=>!occupied.has(slot.index));
 if(!remaining.length)return locationId==='miyama'||locationId==='shinto'?[null]:[];
 const highest=Math.max(...remaining.map(slot=>slot.bonus));
 return remaining.filter(slot=>slot.bonus===highest).map(slot=>slot.index);
}
export function nextFateDeploymentSlot(core:FateDominationCore,locationId:LocationId):number|null {
 return legalFateDeploymentSlots(core,locationId)[0]??null;
}
export function fateDeploymentManaGain(locationId:LocationId,slot:number|null):number {
 return locationId==='workshop'&&slot!==null ? FATE_DEPLOYMENT_BONUSES.workshop[slot]??0 : 0;
}
export function fateDeploymentTerrain(player:Pick<PlayerState,'locationId'|'deploymentSlot'|'secondaryDeploymentSlot'>):number {
 const location = player.locationId;
 return location === 'miyama' || location === 'shinto'
  ? fateOccupiedDeploymentSlots(player).reduce((total, slot) => total + (FATE_DEPLOYMENT_BONUSES[location][slot] ?? 0), 0) : 0;
}
