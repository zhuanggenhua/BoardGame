import type { QidahenCore } from './types';
import { isQidahenJurchenRuntimeRegionId, isQidahenMongolRuntimeRegionId } from './regionEthnicity';

export function eventRegionRule(id?:string|null) {
    switch(id){
        case 'qidahen-atlas05-1608-mongol-drought':
        case 'qidahen-atlas05-1637-mongol-drought-alt':
            return {group:'蒙古人',matches:isQidahenMongolRuntimeRegionId};
        case 'qidahen-atlas05-1613-northeast-drought':
        case 'qidahen-atlas05-1631-northeast-army':
            return {group:'女真人',matches:isQidahenJurchenRuntimeRegionId};
    }
}

export function eventRegionTarget(core:QidahenCore) {
    if(core.confirmedActionId!=='play-event-card')return;
    const rule=eventRegionRule(core.handCards.find(c=>c.id===core.selectedHandActionCardId)?.cardDefId);
    if(!rule)return;
    const blocked=core.actionWheelPosition==='wheel-new-year';
    const candidates=blocked?[]:core.regions.filter(r=>!r.isLogicalRegion&&rule.matches(r.id));
    const target=candidates.find(r=>r.id===core.explicitRegionId&&r.id===core.selectedRegionId);
    return {ids:candidates.map(r=>r.id),target,hint:blocked?'新年不能使用此牌':target?.name??'在地图上选择'+rule.group+'区域'};
}

export const isCrossMountains=(id?:string|null)=>id==='qidahen-atlas05-1614-cross-mountains';

export function isAttackPreview(core:QidahenCore){
    return core.confirmedActionId==='raid'||(core.confirmedActionId==='play-event-card'
        &&isCrossMountains(core.handCards.find(c=>c.id===core.selectedHandActionCardId)?.cardDefId));
}
