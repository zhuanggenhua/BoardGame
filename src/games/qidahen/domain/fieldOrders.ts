import { assaultRoutes, pairedRoutes, launchAssault } from './navalAssault';
import { contestedBeile, discardBeile, resolveBeile } from './characterConflictState';
import { applyQidahenCharacterActionWindowEffectsWithFocus, freeTrainingTargets } from './characterActionWindow';
import { hasQidahenHorseSymbol } from './populationRules';
import type { QidahenCore, QidahenFactionId, QidahenTroopKind } from './types';
import { getEffectiveHomelandController } from './regionRuleSemantics';
import { isQidahenCityRuntimeRegion, isQidahenKoreaRuntimeRegionId } from './regionConfig';
import { buildWheelDispatchSelectionFromRegionSemantics } from './dispatchSelectionBuilders';
import { resolveQidahenSelectedArmamentUpgradeExecution } from './armamentUpgradeResolution';
import { buildArtilleryTroopStack, buildMercenaryTroopStack, getQidahenTroopKindLabel } from './troopStacks';
import { addSpecialTroopStackToRegion } from './troopCompat';
import { syncQidahenCorePieceCollections } from './coreDerivedState';
import { refreshRuntimeRegionRules } from './runtimeRegionRules';
import { stageEventSupply } from './eventSupply';

type F = QidahenFactionId;
export type FieldOrder = {actor:F} & (
    {kind:'beile'} | {kind:'beile-ruling';keep:string;characterId:string;roll:number;rawRoll:number} |
    {kind:'training';leader:'mao'|'xiong';picked:string[]} | {kind:'cannon';cardId:string} | {kind:'return'} | {kind:'take';target:F;second:boolean}
    | {kind:'revolt'} | {kind:'retreat';owner:F;place:string} | {kind:'hire';place:string}
    | {kind:'navy'} | {kind:'water-force';target:string} | {kind:'land-force';target:string;waterId:string} | {kind:'priority';kinds:QidahenTroopKind[]});
const lands=(core:QidahenCore)=>core.regions.filter(r=>!r.isLogicalRegion);
function sailing(core:QidahenCore,actor:F) {
    return lands(core).filter(r=>r.controller===actor && r.troops>0).flatMap(r=>
        (['dispatch-infantry','dispatch-cavalry'] as const).flatMap(profile=>{
            const selection=buildWheelDispatchSelectionFromRegionSemantics({...core,navy:actor},actor,profile,
                {selectedTargetRegionId:r.id,preferredSourceRegionId:r.id,displayAnchorRegionId:r.id});
            return selection?.candidates.length ? [{id:r.id+profile,label:r.name+' · '+(profile==='dispatch-infantry'?'步军':'骑军'),selection}]:[];
        }));
}
function retreatSites(core:QidahenCore,place:string,actor:F) {
    const r=core.regions.find(r=>r.id===place)!;
    return lands(core).filter(to=>to.controller===actor && r.adjacentRegionIds.includes(to.id)
        && !to.siegeState && (r.boundaryTypeByRegionId[to.id]!=='coast'||actor==='ming'));
}
export function fieldOptions(core:QidahenCore,order:FieldOrder) {
    const {actor}=order;
    switch(order.kind) {
        case 'beile':return {title:'贝勒冲突 · 选择唯一留场者',options:contestedBeile(core).map(c=>({id:c.id,label:c.name}))};
        case 'beile-ruling':{
            const c=contestedBeile(core).find(c=>c.id===order.characterId)!;
            const overlap=c.id==='jin-amin' && order.roll===3;
            return {title:c.name+' · '+order.roll+' 点 · 牌面有歧义，请按同桌约定裁定',options:[
                {id:'down',label:'不叛逃，回人物堆'},overlap?{id:'ming',label:'叛逃至大明'}:{id:'reroll',label:'重掷'}]};
        }
        case 'training': {
            if(order.leader==='mao')return {title:'毛文龙 · 东江部队免费训练一次',options:[{id:'all',label:'训练东江部队'},{id:'stop',label:'跳过'}]};
            const targets=freeTrainingTargets(core).filter(t=>!order.picked.includes(t.id));
            return {title:'熊廷弼 · 免费训练 '+order.picked.length+' / 4',options:[
                {id:'stop',label:order.picked.length?'完成训练':'跳过'},
                ...targets.map(t=>({id:t.id,label:t.regionName+' · '+t.label+' '+t.level+' → '+t.targetLevel+'级'}))]};
        }
        case 'priority':return {title:'额亦都 · 选择先掷兵种',options:order.kinds.map(id=>({id,label:getQidahenTroopKindLabel(id)}))};
        case 'navy': {
            const sources=sailing(core,actor);
            return {title:'朝鲜水师 · 选择出兵地',options:[...sources.map(({id,label})=>({id,label})),...pairedRoutes(assaultRoutes(core,sources))]};
        }
        case 'water-force':
        case 'land-force': {
            const routes=assaultRoutes(core,sailing(core,actor));
            const waterId=order.kind==='land-force'?order.waterId:undefined;
            const target=core.regions.find(r=>r.id===order.target)!.name;
            return {title:target+' · 选择'+(waterId?'陆路':'水路')+'攻城部队',
                options:[...pairedRoutes(routes,order.target,waterId),{id:'back',label:'重新选择'}]};
        }
        case 'cannon':return {title:'火炮技术 · 选择用途',options:[{id:'tech',label:'研发火炮技术'},...lands(core)
            .filter(r=>r.controller===actor && !r.siegeState && !isQidahenCityRuntimeRegion(r.id) && getEffectiveHomelandController(core,r.id)===actor)
            .map(r=>({id:r.id,label:r.name+' · 建 1 级炮'}))]};
        case 'return':return {title:'逃人归还 · 查看一方朝鲜手牌',options:Object.values(core.factions)
            .filter(f=>f.id!==actor && core.handCards.some(c=>c.faction===f.id && c.originDeck==='korea')).map(f=>({id:f.id,label:f.name}))};
        case 'take':return {title:order.second?'占领汉城 · 可再拿一张':'逃人归还 · 选择手牌',options:[
            ...core.handCards.filter(c=>c.originDeck==='korea' && c.faction===order.target).map(c=>({id:c.id,label:c.label})),
            ...(order.second?[{id:'skip',label:'不再拿牌'}]:[])]};
        case 'revolt':return {title:'朝鲜动乱 · 选择目标',options:lands(core).filter(r=>isQidahenKoreaRuntimeRegionId(r.id)
            && r.controller!==actor && r.troops<2 && lands(core).some(from=>from.controller===actor &&
                (from.adjacentRegionIds.includes(r.id) && from.boundaryTypeByRegionId[r.id]!=='coast'
                || actor==='ming' && Object.values(from.boundaryTypeByRegionId).includes('coast') && Object.values(r.boundaryTypeByRegionId).includes('coast'))))
            .map(r=>({id:r.id,label:r.name}))};
        case 'retreat':return {title:'朝鲜动乱 · 选择撤退地',options:retreatSites(core,order.place,actor).map(r=>({id:r.id,label:r.name}))};
        case 'hire':return {title:'朝鲜动乱 · 建立 2 级雇佣军',options:[{id:'infantry',label:'雇佣步兵'},...(hasQidahenHorseSymbol(order.place)?[{id:'cavalry',label:'雇佣骑兵'}]:[])]};
    }
}
export function prepareFieldOrder(core:QidahenCore,actor:F,def?:string|null):FieldOrder|undefined {
    if(def==='qidahen-korea-1700')return {kind:'revolt',actor};
    if(def==='qidahen-korea-1701')return {kind:'navy',actor};
    if(def==='qidahen-korea-1703')return {kind:'return',actor};
    if(def==='qidahen-atlas05-1626-artillery-tech' && actor!=='ming' && core.selectedHandActionCardId)
        return {kind:'cannon',actor,cardId:core.selectedHandActionCardId};
}
function seize(core:QidahenCore,place:string,owner:F,to?:string):QidahenCore {
    const target=core.regions.find(r=>r.id===place)!;
    const regions=core.regions.map(r=>r.id===place ? {...r,controller:owner,troops:0,specialTroops:[],diplomacyMarkerFaction:owner,diplomacyMarkerSide:'vassal' as const}
        :r.id===to ? {...r,troops:r.troops+target.troops,specialTroops:[...r.specialTroops,...target.specialTroops]}:r);
    return syncQidahenCorePieceCollections({...core,regions:refreshRuntimeRegionRules(regions,core.fortifications),fieldOrder:{kind:'hire',actor:owner,place}});
}
export function resolveFieldOrder(core:QidahenCore,id:string,time:number,dice?:{d:(sides:number)=>number}):QidahenCore {
    const order=core.fieldOrder;
    if(!order || !fieldOptions(core,order).options.some(o=>o.id===id))return core;
    const {actor}=order;
    const next={...core,fieldOrder:undefined};
    switch(order.kind){
        case 'beile':case 'beile-ruling': {
            if(!dice) throw new Error('贝勒冲突需要对局骰源');
            if(order.kind==='beile') return resolveBeile(next,id,dice);
            const ruled=id==='reroll'?next:discardBeile(next,order.characterId,id==='ming'?'ming':'down',order.roll);
            return resolveBeile(ruled,order.keep,dice);
        }
        case 'training': {
            const picked=id==='stop'?order.picked:[...order.picked,id];
            if(order.leader==='xiong' && id!=='stop' && picked.length<4 && freeTrainingTargets(core).length>picked.length)
                return {...next,fieldOrder:{...order,picked}};
            const {state,forcedSelectedRegionId}=applyQidahenCharacterActionWindowEffectsWithFocus(next,undefined,{leader:order.leader,picked});
            return syncQidahenCorePieceCollections({...state,selectedRegionId:forcedSelectedRegionId??state.selectedRegionId});
        }
        case 'priority':return core.pendingTargetAction ? {...next,pendingTargetAction:{...core.pendingTargetAction,eidu:id as QidahenTroopKind}}:next;
        case 'water-force':
        case 'land-force': {
            if(id==='back')return {...next,fieldOrder:{kind:'navy',actor}};
            if(order.kind==='water-force')return {...next,fieldOrder:{kind:'land-force',target:order.target,actor,waterId:id}};
            return launchAssault(next,assaultRoutes(core,sailing(core,actor)),order.target,order.waterId,id,time);
        }
        case 'navy':{
            if(id.startsWith('assault:'))return {...next,fieldOrder:{kind:'water-force',target:id.slice('assault:'.length),actor}};
            const pick=sailing(core,actor).find(o=>o.id===id)!.selection;
            return {...next,navy:actor,turnPhase:'dispatch-targeting',selectedRegionId:pick.sourceRegionId,wheelDispatchProgress:pick};
        }
        case 'return':return {...next,fieldOrder:{kind:'take',actor,target:id as F,second:false}};
        case 'take':{
            if(id==='skip')return next;
            const handCards=core.handCards.map(c=>c.id===id?{...c,faction:actor,status:'payable' as const}:c);
            const again=!order.second && lands(core).some(r=>r.id==='city-region-29' && r.controller===actor)
                && handCards.some(c=>c.faction===order.target && c.originDeck==='korea');
            const a=core.factions[actor],b=core.factions[order.target];
            return {...next,handCards,fieldOrder:again?{...order,second:true}:undefined,
                factions:{...core.factions,[actor]:{...a,handCount:a.handCount+1},[b.id]:{...b,handCount:b.handCount-1}}};
        }
        case 'revolt':{
            const target=core.regions.find(r=>r.id===id)!;
            if(target.controller!=='neutral' && target.troops && retreatSites(core,id,target.controller).length)
                return {...next,fieldOrder:{kind:'retreat',place:id,actor:target.controller,owner:actor}};
            return seize(next,id,actor);
        }
        case 'retreat':return seize(next,order.place,order.owner,id);
        case 'hire':{
            const stack=buildMercenaryTroopStack(actor,'revolt-'+time,1,2,id==='cavalry'?'cavalry':'infantry');
            return stageEventSupply(next,syncQidahenCorePieceCollections({...next,regions:core.regions.map(r=>r.id===order.place
                ? addSpecialTroopStackToRegion({...r,troops:r.troops+1},stack):r)}));
        }
        case 'cannon':{
            if(id==='tech')return {...next,...resolveQidahenSelectedArmamentUpgradeExecution(next,next.factions,actor,'artillery-tech','火炮技术','qidahen-atlas05-1626-artillery-tech',time)};
            const f=next.factions[actor],card=f.developedCards.find(c=>c.id===order.cardId)!;
            const stack=buildArtilleryTroopStack(actor,'artillery-event-'+time,1,1);
            return stageEventSupply(next,syncQidahenCorePieceCollections({...next,
                factions:{...next.factions,[actor]:{...f,developedCards:f.developedCards.filter(c=>c.id!==card.id),
                    discardPile:[...f.discardPile,card],discardPileCount:f.discardPileCount+1}},
                regions:next.regions.map(r=>r.id===id ? addSpecialTroopStackToRegion({...r,troops:r.troops+1},stack):r)}));
        }
    }
}
