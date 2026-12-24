import { activeCopyRecordFor, copyRecordAttackDefinition } from './copyEffects';
import { canPayFateMana, hasInfiniteFateMana } from './mana';
import type { FateCopyRecord } from './mechanics';
import { hasFateDefeat } from './mechanics';
import {canPlayAttack} from './movement';
import { fateBattlefieldSkillIds, isFateResidualSkill, isFateTerritoryCreation } from './battlefieldAttacks';
import {FATE_ATTACK_BY_ID, FATE_SERVANT_BY_ID} from '../data';
import type {PlayerState, AttackCardDefinition, SkillDefinition, FateDominationCore, ConfirmAttackCommand} from './types';

export interface FateAttackSelection { cardIds: readonly string[]; faceDownIds: readonly string[]; gateTraits?: string[]; }
export const GATE_TRAITS = ['力量', '迅捷', '魔术'] as const;
export const isBabylonGate = (id: string) => id.split(':')[0] === 'sc_gil_2';
export const FATE_MIN_MANA_TO_PLAY_SKILL_ATTACK = 8;
export const isFateAdditionalAttack = (id:string) => ['kanshou-bakuya', 'fireball'].includes(id.split(':')[0]);
export const isFateUnlimitedBladeWorksActive = (player: PlayerState) => player.activeSkills.some(id => id.split(':')[0] === 'sc_emiya_np');

export function fateNormalAttackRange(player: PlayerState): { minimum: number; maximum: number } {
    if (isFateUnlimitedBladeWorksActive(player)) return { minimum: 0, maximum: 4 };
    return hasInfiniteFateMana(player)
        ? { minimum: 2, maximum: 3 }
        : { minimum: 2, maximum: 2 };
}

/** 保留旧调用点的上限语义。需要展示或校验下限时使用 fateNormalAttackRange。 */
export const fateNormalAttackCount = (player: PlayerState) => fateNormalAttackRange(player).maximum;

/** 三之太刀既可以占常规位，也可以在两张明置迅捷攻击后追加。 */
export function fateNormalSelectionIds(player: PlayerState, ids: readonly string[], faceDownIds: readonly string[]): string[] {
    const normal = ids.filter(id => !isFateAdditionalAttack(id));
    const third = normal.find(id => id.split(':')[0] === 'sc_sasaki_3');
    if (third && normal.length > fateNormalAttackCount(player)
        && normal.filter(id => id !== third && !faceDownIds.includes(id) && resolveFateAttack(player, id)?.definition.type?.split('/').includes('迅捷')).length >= 2) {
        return normal.filter(id => id !== third);
    }
    return normal;
}

export function fateSasakiTsubameAvailable(core: FateDominationCore, playerId: string, selected: readonly string[] = []): boolean {
    const player = core.players[playerId];
    if (player.locationId !== 'miyama' && player.locationId !== 'shinto') return false;
    const ids = core.battlefield[player.locationId].playerIds.flatMap(id => {
        const current = core.players[id];
        return [...current.activeSkills.filter(skillId => !current.faceDownAttackIds.includes(skillId)), ...(id === playerId ? selected : [])];
    }).map(id => id.split(':')[0]);
    return ids.includes('sc_sasaki_1') && ids.includes('sc_sasaki_2');
}

/** Read-only draft projection. Neither the authoritative state nor its arrays are mutated. */
export function projectFateAttackSelection(core:FateDominationCore, playerId:string, selection:FateAttackSelection):FateDominationCore {
    return {...core,players:{...core.players,[playerId]:{...core.players[playerId],
        ...(selection.gateTraits && {gateTraits:selection.gateTraits}),
        selectedAttackIds:[...selection.cardIds],selectedFaceDownIds:[...selection.faceDownIds],
    }}};
}

/** New confirmation is atomic; malformed explicit drafts never fall back to legacy selection. */
export function resolveFateAttackConfirmation(core:FateDominationCore, playerId:string, payload:ConfirmAttackCommand['payload']):FateDominationCore|undefined {
    if(!payload || typeof payload!=='object' || Array.isArray(payload))return undefined;
    if(Object.keys(payload).length===0)return core;
    const player = core.players[playerId];
    if (!player) return undefined;
    const {cardIds,faceDownIds,round}=payload;
    const range = fateNormalAttackRange(player);
    if(Object.keys(payload).some(key=>!['cardIds','faceDownIds','round','removeBurn','gateTraits'].includes(key))
        // 三之太刀可以在两张迅捷攻击后作为唯一的追加牌。具体资格在常规位投影后校验，
        // 此处只保留原子命令的硬上限，避免过早拒绝合法追加。
        || round!==core.round || !Array.isArray(cardIds) || cardIds.length<range.minimum || cardIds.length>range.maximum + 1
        || cardIds.some(id=>typeof id!=='string') || new Set(cardIds).size!==cardIds.length
        || !Array.isArray(faceDownIds) || new Set(faceDownIds).size!==faceDownIds.length
        || faceDownIds.some(id=>typeof id!=='string' || !cardIds.includes(id)))return undefined;
    const { gateTraits } = payload;
    if (gateTraits !== undefined && (!cardIds.some(isBabylonGate) || !Array.isArray(gateTraits)
        || gateTraits.length > GATE_TRAITS.length || new Set(gateTraits).size !== gateTraits.length
        || gateTraits.some(trait => !GATE_TRAITS.some(allowed => allowed === trait)))) return undefined;
    return projectFateAttackSelection(core,playerId,{cardIds,faceDownIds,gateTraits});
}

/** One rule projection for normal attacks from either the hand or servant skill area. */
type FateAttack = { kind: 'hand' | 'skill'; definition: AttackCardDefinition & { bonusPower?: number }; skill?: SkillDefinition };

export function hasFateSpecialAttack(player: PlayerState, cardIds: readonly string[], faceDownIds: readonly string[] = []): boolean {
    return cardIds.some(id => !faceDownIds.includes(id)
        && resolveFateAttack(player, id)?.definition.type?.split('/').includes('特殊'));
}

export function fatePlayedSpecialAttackThisRound(player: PlayerState): boolean {
    // 旧存档未记录已离场牌，只能从仍激活的本轮明置攻击恢复。
    return player.playedSpecialAttackThisRound ?? hasFateSpecialAttack(player,
        [...player.activeAttackIds, ...player.activeSkills.filter(id => !isFateResidualSkill(id))], player.faceDownAttackIds);
}

export function resolveFateAttack(player: PlayerState, id: string, copies?: readonly FateCopyRecord[]): FateAttack | undefined {
    const copyRecord = activeCopyRecordFor(copies, id);
    if (copyRecord) {
        const copiedDef = copyRecordAttackDefinition(copyRecord, id);
        const skill = player.skills.find(item => item.id === id);
        if (copiedDef) return { kind: 'skill', skill, definition: copiedDef };
    }
    const card=player.hand.find(card=>card.id===id);
    if(card) {
        const definition=FATE_ATTACK_BY_ID[card.definitionId];
        return definition ? {kind:'hand',definition:{...definition,type:player.waterAttackTypes?.[id] ?? definition.type,bonusPower:player.attackPowerBonuses?.[id] ?? 0}} : undefined;
    }
    const skill=player.skills.find(skill=>skill.id===id);
    if (skill && ((player.masterId === 'm_shirou_emiya' && id.split(':')[0] === 'kanshou-bakuya') || (player.masterId === 'm_tokiomi' && id.split(':')[0] === 'fireball'))) return {kind:'skill',skill,definition:{
        id:skill.id,kind:'skill',name:skill.name,assetPath:`fate-domination/master-components/${player.masterId}/${id.split(':')[0]}`,
        manaCost:skill.cost ?? 0,basePower:skill.power ?? 0,type:skill.type,sourceStatus:'verified',
    }};
    const servant=FATE_SERVANT_BY_ID[player.servantId];
    const index=servant?.skillCards?.findIndex(definition=>definition.id===skill?.id.split(':')[0]) ?? -1;
    if(!skill || index<0 || typeof skill.power!=='number' || skill.type==='被动') return undefined;
    const traits = isBabylonGate(id) ? player.gateTraits : undefined;
    return {kind:'skill',skill,definition:{
        id:skill.id,kind:'skill',name:skill.name,assetPath:servant.skillAssetPaths[index],
        manaCost:traits?.length ?? Number(skill.cost??skill.req??0),basePower:skill.power,
        type:traits?.length ? [skill.type,...traits].join('/') : skill.type,
        sourceStatus:servant.sourceStatus,
    }};
}
export function fateBaseAttackManaCost(attack: FateAttack, round?: number) {
    return round !== undefined && attack.skill && isFateTerritoryCreation(attack.skill.id)
        ? 16 - 2 * round : attack.definition.manaCost;
}

/** Evaluate payable cost against the same pre-play state used for confirmation. */
export function fateAttackManaCost(player: PlayerState, id: string, faceDown = false, round?: number): number | undefined {
    const attack = resolveFateAttack(player, id);
    if (!attack) return undefined;
    if (faceDown && attack.kind === 'hand') return 0;
    const smallGrailDiscount = player.masterId === 'm_iliya' ? 1 : 0;
    const skillId = attack.skill?.id.split(':')[0];
    const hiddenNameDiscount = skillId === 'sc_saber_2' && !player.isRevealed ? 2 : 0;
    const spearIncrease = skillId === 'sc_cu_1'
        ? (player.piercingSpearPlays ?? 0) * 2
        : 0;
    const baseCost = fateBaseAttackManaCost(attack, round);
    return Math.max(0, baseCost + spearIncrease - smallGrailDiscount - hiddenNameDiscount - (player.tokiomiGemActive ? 1 : 0));
}

export const selectedFateAttackCost = (player: PlayerState, round?: number) => player.selectedAttackIds.reduce(
    (sum, id) => sum + (fateAttackManaCost(player, id, player.selectedFaceDownIds?.includes(id), round) ?? 0), 0,
);

/** Printed attacks may be placed face down without paying; skills cannot. */
export function canSelectFateAttack(core:import('./types').FateDominationCore,playerId:string,id:string,faceDown=false) {
 const player=core.players[playerId];const attack=resolveFateAttack(player,id);
 if(!attack || player.activeAttackIds.includes(id))return {valid:false,error:'staleCard'};
 if(hasFateDefeat(core,playerId))return {valid:false,error:'defeatActive'};
 if(!player.locationId)return {valid:false,error:'notDeployed'};
 if(faceDown)return attack.kind==='hand'?{valid:true}:{valid:false,error:'skillCannotBeFaceDown'};
 if(id.split(':')[0]==='sc_gil_1') {
  const order=core.turnOrder.filter(candidate=>!core.players[candidate].eliminated);
  if(order.indexOf(playerId)<0 || order.indexOf(playerId)>=Math.floor(order.length/2))return {valid:false,error:'skillAttackUnavailable'};
 }
 if(id.split(':')[0]==='sc_hassan_np' && player.isRevealed)return {valid:false,error:'skillAttackUnavailable'};
 const hasLancelotLowManaException=player.skills.some(skill=>skill.id.split(':')[0]==='sc_lance_2');
 if(attack.kind==='skill'&&((!canPayFateMana(player,FATE_MIN_MANA_TO_PLAY_SKILL_ATTACK)&&player.masterId!=='m_kayneth'&&!['sc_sasaki_1','sc_angra_3'].includes(id.split(':')[0])&&(!hasLancelotLowManaException||isFateAdditionalAttack(id)))||player.activeSkills.includes(id)||fateBattlefieldSkillIds(core,playerId).includes(id)))return {valid:false,error:'skillAttackUnavailable'};
 return canPlayAttack(core,playerId,attack.definition);
}
export function hasAffordableFateFaceUpAttack(core:import('./types').FateDominationCore,playerId:string):boolean {
 const player=core.players[playerId];
 return [...player.hand.map(card=>card.id),...player.skills.map(skill=>skill.id)].filter(id=>!isFateAdditionalAttack(id)).some(id=>canSelectFateAttack(core,playerId,id).valid && canPayFateMana(player,fateAttackManaCost(player,id,false,core.round)??Infinity));
}
/** Includes legal mixed/face-down combinations for the player's normal slots. */
export function hasLegalFateNormalPlay(core:import('./types').FateDominationCore,playerId:string):boolean {
 const player=core.players[playerId];
 const ids=[...player.hand.map(card=>card.id),...player.skills.map(skill=>skill.id)].filter(id=>!isFateAdditionalAttack(id));
 const choices=ids.flatMap(id=>[false,true].filter(faceDown=>canSelectFateAttack(core,playerId,id,faceDown).valid).map(faceDown=>({id,faceDown,cost:fateAttackManaCost(player,id,faceDown,core.round)??Infinity})));
 const mustFaceUp=['miyama','shinto'].includes(player.locationId??'')&&hasAffordableFateFaceUpAttack(core,playerId);
 const range=fateNormalAttackRange(player);
 const search=(start:number, selected:typeof choices):boolean => {
  if(selected.length>=range.minimum && canPayFateMana(player,selected.reduce((sum,item)=>sum+item.cost,0))
   && (!mustFaceUp || selected.length === 0 || selected.some(item=>!item.faceDown))
   && (!player.collapseDraw?.attack||selected.some(item=>item.id===player.collapseDraw?.id))) return true;
  if(selected.length===range.maximum) return false;
  return choices.slice(start).some((item,index)=>!selected.some(chosen=>chosen.id===item.id)&&search(start+index+1,[...selected,item]));
 };
 return search(0,[]);
}
