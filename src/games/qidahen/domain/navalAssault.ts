import { buildPendingTargetActionFromWheelDispatchChoice, resolveQidahenWheelDispatchInteractionChoice } from './actionWindowDispatch';
import { getQidahenBattleSelectablePieces } from './battlePieceSelection';
import { isQidahenCityRuntimeRegion } from './regionConfig';
import type { QidahenCore, QidahenWheelDispatchSelection } from './types';

// 只消费调度引擎已经判定可达的路线，按攻城最后一段区分水门与陆门。
export function assaultRoutes(core: QidahenCore, sailings: {selection: QidahenWheelDispatchSelection}[]) {
    return sailings.flatMap(({selection}) => selection.candidates.flatMap(candidate => {
        const target = candidate.targetRuntimeRegionId;
        if (!isQidahenCityRuntimeRegion(target) || candidate.defenderFactionId === 'neutral'
            || candidate.targetKind === 'siege-attacker' || candidate.pathRegionIds.length < 2) return [];
        const pending = buildPendingTargetActionFromWheelDispatchChoice(selection, candidate);
        const water = candidate.attackBoundaryType === 'coast';
        return getQidahenBattleSelectablePieces(core, pending).map(piece => ({
            id: piece.id, label: selection.sourceRegionName + ' · ' + piece.label + ' ' + piece.level + '级',
            target, name: candidate.targetRegionName, water, selection, pending,
        }));
    }));
}

type Route = ReturnType<typeof assaultRoutes>[number];
const different = (a: Route, b: Route) => a.selection.sourceRegionId !== b.selection.sourceRegionId;
export function pairedRoutes(routes: Route[], target?:string, waterId?:string) {
    const water = routes.filter(r => r.water && (!target || r.target === target) && (!waterId || r.id === waterId));
    const land = routes.filter(r => !r.water && water.some(w => w.target === r.target && different(w,r)));
    const available = water.filter(w => land.some(r => w.target === r.target && different(w,r)));
    const choices = !target ? available.map(r=>({id:'assault:'+r.target,label:'水陆合攻 · '+r.name}))
        : (waterId ? land : available).map(({id,label})=>({id,label}));
    return [...new Map(choices.map(o=>[o.id,o])).values()];
}

export function launchAssault(core: QidahenCore, routes:Route[], target:string, waterId:string, landId:string, time:number) {
    const water=routes.find(r=>r.target===target && r.water && r.id===waterId);
    const land=routes.find(r=>r.target===target && !r.water && r.id===landId);
    if (!water || !land || !different(water,land)) throw Error('水陆合攻需要两路有效兵牌');
    const state=resolveQidahenWheelDispatchInteractionChoice({...core,navy:water.selection.attackerFactionId},target,time,water.selection,1);
    const pending=state.pendingTargetAction!;
    const forces=[water,land].map(r=>({...r.pending.forceCommitments![0],committedTroops:1,battleWidth:1,boundaryUnitCap:1,
        selectedGenericTroops:0,selectedSpecialPieceIds:[r.id]}));
    return {...state,pendingTargetAction:{...pending,forceCommitments:forces,committedTroops:2,sourceAvailableTroops:2,
        attackPressure:2,battleWidth:2,boundaryUnitCap:2,waterRaid:true,
        resolutionHint:water.label+'（水路）＋'+land.label+'（陆路）→ '+water.name}};
}
