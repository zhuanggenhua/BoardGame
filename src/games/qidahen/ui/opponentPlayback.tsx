import React from 'react';
import type { QidahenCore, QidahenFactionId } from '../domain/types';
import type { MatchState } from '../../../engine/types';
import { getQidahenPendingTargetActionForCore } from '../domain/interactionSelectionAccessors';
import { getCurrentFactionId } from '../domain/factionTurnAccessors';
import { getQidahenWheelPosition } from '../domain/wheelRules';
import { useEventStreamRollback } from '../../../engine/hooks/EventStreamRollbackContext';

type BoardState = MatchState<QidahenCore>;
export interface CampaignStep {
    actor: QidahenFactionId;
    text: string;
    places: string[];
    duration: number;
    wheelFrom?: string;
    declaration?: string;
    route?: [string,string];
}

const delta = (n:number) => (n>0?'+':'−')+Math.abs(n);
const inSetup = (c:QidahenCore) => !!(c.scenarioVote || c.factionSelection
    || c.pendingScenarioCharacterChoices.length || c.pendingScenarioArmamentChoices.length);

function incomingOrder(next:QidahenCore,viewer:string|null):CampaignStep | undefined {
    const p=next.pendingTargetAction;
    if(!viewer || p?.battleStep!=='defender-declaration' || !p.sourceRegionId
        || next.factions[p.attackerFactionId].playerId===viewer) return;
    const route:[string,string]=[p.sourceRegionId,p.targetRuntimeRegionId];
    return {actor:p.attackerFactionId,text:p.sourceRegionName+' 出兵 → '+p.targetRegionName,places:route,route,duration:2550,
        declaration:[next.roundNumber,p.attackerFactionId,...route].join(':')};
}

// 只比较本席所见的公开结果。不读取手牌、兵种、等级、密令、选择候选或未公开日志。
export function describeOpponentSteps(before: QidahenCore, next: QidahenCore, viewer:string): CampaignStep[] {
    if (inSetup(next) || before.scenarioId !== next.scenarioId) return [];
    // 合并同步可能横跨多个阵营，最后的进攻以宣战方为准，排在之前的变动之后。
    const order=incomingOrder(next,viewer);
    const attack=order && order.declaration!==incomingOrder(before,viewer)?.declaration;
    const declaration=attack ? [order] : [];
    if(inSetup(before) || before.currentPlayer===viewer) return declaration;
    const actor = getCurrentFactionId(before);
    const steps: CampaignStep[] = [];
    const wheel = getQidahenWheelPosition(next.actionWheelPosition);
    if (wheel && before.actionWheelPosition !== wheel.id) {
        const draws = next.currentFactionOrder.flatMap(f=>{
            const count=next.factions[f].handCount-before.factions[f].handCount;
            return f!==actor && count>0 ? [next.factions[f].name+'抽 '+count] : [];
        });
        steps.push({actor,text:['轮盘移至 '+wheel.labels.join(''),...draws].join(' · '),places:[],
            duration:draws.length ? 2450 : 1850, wheelFrom:before.actionWheelPosition});
    }
    const previous = new Map(before.regions.map(r=>[r.id,r]));
    const changes: {id:string;name:string;troops:number;notes:string[]}[]=[];
    for (const r of next.regions) {
        const old=previous.get(r.id);
        if (!old || r.isLogicalRegion) continue;
        const notes:string[]=[];
        const troops=r.troops-old.troops;
        if(r.controller!==old.controller) notes.push(r.controller==='neutral'?'转为中立':next.factions[r.controller].name+'控制');
        if(r.population!==old.population) notes.push('人口 '+delta(r.population-old.population));
        if(troops) notes.push('兵力 '+delta(troops));
        if(r.diplomacyMarkerSide!==old.diplomacyMarkerSide || r.diplomacyMarkerFaction!==old.diplomacyMarkerFaction)
            notes.push(r.diplomacyMarkerSide==='vassal'?'建立附庸':r.diplomacyMarkerSide==='friendly'?'建立友好':'解除外交关系');
        if(!!r.siegeState!==!!old.siegeState) notes.push(r.siegeState?'围城':'围城结束');
        if(notes.length) changes.push({id:r.id,name:r.name,troops,notes});
    }
    // 只有同一公开棋子跨区才画移动线，避免把异地征兵和减员误连成行军。
    const locations = new Map(before.mapTokens.filter(t=>t.type==='army' && t.faction===actor && t.pieceId).map(t=>[t.pieceId,t.regionId]));
    const routes=new Map<string,[string,string]>();
    for(const token of next.mapTokens){
        const from=token.pieceId && locations.get(token.pieceId);
        const to=token.regionId;
        if(from && to && from!==to && token.type==='army' && token.faction===actor)routes.set(from+'>'+to,[from,to]);
    }
    if(!attack) for(const route of routes.values()){
        const [from,to]=route.map(id=>previous.get(id)?.name);
        if(from && to) steps.push({actor,places:route,route,text:from+' 调兵 → '+to,duration:2350});
    }
    const remaining=changes.filter(c=>![...steps,...declaration].some(s=>s.route?.includes(c.id)) || c.notes.length>1);
    for(let i=0;i<remaining.length;i+=2){
        const pair=remaining.slice(i,i+2);
        steps.push({actor,places:pair.map(c=>c.id),text:pair.map(c=>c.name+' '+c.notes.join('、')).join('　'),duration:pair.length>1?3000:2200});
    }
    const faction=next.factions[actor], prior=before.factions[actor];
    if(!steps.length && !attack){
        const log=next.actionLog.find(item=>item.faction===actor && item.publicText && !before.actionLog.some(old=>old.id===item.id));
        const text=log?.publicText?.replace(faction.name,'').trim()
            || (faction.vp!==prior.vp ? '胜利点 '+delta(faction.vp-prior.vp)
            : faction.handCount!==prior.handCount ? '手牌 '+delta(faction.handCount-prior.handCount)
            : next.currentYear!==before.currentYear ? '进入 '+next.currentYear : '');
        if(text) steps.push({actor,text,places:[],duration:1850});
    }
    return steps.concat(declaration);
}

interface Frame extends CampaignStep { snapshot: QidahenCore }
export function useOpponentPlayback(state:BoardState, viewer:string|null, battle:boolean, tutorial:boolean) {
    const pending=getQidahenPendingTargetActionForCore(state.core,state.sys.interaction?.current);
    const live=React.useMemo(()=>pending && !state.core.pendingTargetAction
        ? {...state.core,pendingTargetAction:pending} : state.core,[state.core,pending]);
    const rollback=useEventStreamRollback();
    // 守方决策窗口可以随同步单独到达。只要仍在等待应战，进军始终作为回放末步。
    const order=React.useMemo(()=>incomingOrder(live,viewer),[live,viewer]);
    const [seen,setSeen]=React.useState<string>();
    const last=React.useRef({live,viewer,seq:rollback.seq,battle});
    const [queue,setQueue]=React.useState<Frame[]>([]);
    const [speed,setSpeed]=React.useState(1);
    const [skip,setSkip]=React.useState(false);
    const [follow,setFollow]=React.useState(true);
    const responder=state.sys.interaction?.current?.playerId;
    const waiting=(responder ?? live.currentPlayer)===viewer;
    const localFaction=Object.values(live.factions).find(f=>f.playerId===viewer);
    const inactive=tutorial || viewer==null || !!state.sys.gameover || inSetup(live);
    React.useLayoutEffect(()=>{
        const prior=last.current;
        last.current={live,viewer,seq:rollback.seq,battle};
        if(inactive || viewer==null || prior.viewer!==viewer || prior.battle && !battle || (rollback.seq!==prior.seq && rollback.watermark!==null)
            || live.roundNumber<prior.live.roundNumber || live.currentYearIndex<prior.live.currentYearIndex) {
            setQueue(q=>q.length?[]:q);
            setSkip(false);
            return;
        }
        if(battle)return;
        if(waiting) setSkip(false);
        if(skip || prior.live===live) return;
        const steps=describeOpponentSteps(prior.live,live,viewer).filter(s=>!s.declaration);
        if(steps.length) setQueue(q=>[...q,...steps.map(step=>({
            ...step,
            snapshot:step.wheelFrom && steps.length>1
                ? {...prior.live,actionWheelPosition:live.actionWheelPosition}
                : live,
        }))]);
    },[live,viewer,rollback.seq,rollback.watermark,inactive,battle,waiting,skip]);
    const declaration=order && order.declaration!==seen && !skip && !battle;
    const finalOrder=React.useMemo(()=>declaration && order ? {...order,snapshot:live} : undefined,[declaration,order,live]);
    React.useLayoutEffect(()=>{
        if(!order || skip || inactive) setSeen(order?.declaration);
    },[order,skip,inactive]);
    const frame=inactive ? undefined : queue[0] ?? finalOrder;
    const elapsed=React.useRef(0);
    React.useLayoutEffect(()=>{elapsed.current=0;},[frame]);
    React.useLayoutEffect(()=>{
        if(!frame || !speed)return;
        const start=performance.now();
        const timer=window.setTimeout(()=>{
            if(frame.declaration) setSeen(frame.declaration);
            else setQueue(q=>q[0]===frame?q.slice(1):q);
        },
            Math.max(0,frame.duration-elapsed.current)/speed);
        return ()=>{window.clearTimeout(timer);elapsed.current+=(performance.now()-start)*speed;};
    },[frame,speed]);
    React.useEffect(()=>{if(!frame && waiting)setFollow(true);},[frame,waiting]);
    // 回放完最后一步、跳过或网络直接交棒时才交还操作。旁观和同步回滚不播接手提示。
    const control = waiting && !inactive && !battle && !frame && localFaction
        ? (live.currentPlayer===viewer ? '轮到你行动' : '请你响应') : null;
    const [handoff,setHandoff]=React.useState(false);
    const previous=React.useRef({control,viewer,seq:rollback.seq,inactive});
    React.useLayoutEffect(()=>{
        const prior=previous.current;
        previous.current={control,viewer,seq:rollback.seq,inactive};
        const show=!!control && !prior.control && !prior.inactive && prior.viewer===viewer && prior.seq===rollback.seq;
        setHandoff(show);
        if(!show)return;
        const hide=()=>setHandoff(false);
        const timer=window.setTimeout(hide,2100);
        window.addEventListener('pointerdown',hide,true);
        window.addEventListener('keydown',hide,true);
        return ()=>{
            window.clearTimeout(timer);
            window.removeEventListener('pointerdown',hide,true);
            window.removeEventListener('keydown',hide,true);
        };
    },[control,viewer,rollback.seq,inactive]);
    return {handoff:handoff && localFaction && control ? {faction:localFaction,text:control} : null,
        frame,follow,speed,waiting,remaining:queue.length+Number(!!finalOrder),setSpeed,setFollow,
        skip:()=>{setSeen(order?.declaration);setQueue([]);setSkip(!waiting);setSpeed(v=>v||1);}};
}

