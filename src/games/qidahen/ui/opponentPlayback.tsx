import React from 'react';
import {getQidahenSetupArmamentPreview,getQidahenSetupCharacterPreview} from './setupCardPreviews';
import type { QidahenCore, QidahenFactionId } from '../domain/types';
import type { MatchState } from '../../../engine/types';
import { getQidahenPendingTargetActionForCore } from '../domain/interactionSelectionAccessors';
import { getCurrentFactionId } from '../domain/factionTurnAccessors';
import { getQidahenWheelPosition } from '../domain/wheelRules';
import { useEventStreamRollback } from '../../../engine/hooks/EventStreamRollbackContext';
import { playSound } from '../../../lib/audio/useGameAudio';
import { orderCues } from '../audio.config';

type BoardState = MatchState<QidahenCore>;
export interface CampaignStep {
    actor: QidahenFactionId;
    text: string;
    places: string[];
    duration: number;
    wheelFrom?: string;
    declaration?: string;
    route?: [string,string];
    blocks?: BlockOrder[];
    census?: Record<string,number>;
    hands?: Partial<Record<QidahenFactionId,number>>;
    stamps?: {region:string;src:string;remove:boolean}[];
    card?: QidahenCore['handCards'][number]['previewRef'];
}

export type BlockOrder = { arrivals?: string[]; faction:QidahenFactionId; from?:string; to?:string; count:number; turns?:number };
export type OrderClock = { progress:()=>number; playing:boolean; blocks:BlockOrder[]; census:Record<string,number> };

// 背面 ID 只在本区内有效。仅用已提交的调令关联两地，异地征兵与减员不能猜成行军。
export function blockOrders(before:QidahenCore,next:QidahenCore):BlockOrder[] {
    const changes = new Map<string,{faction:QidahenFactionId;region:string;count:number}>();
    const orders:BlockOrder[]=[];
    for(const state of [before,next]) for(const t of state.mapTokens){
        if(t.type!=='army'||!t.regionId||t.faction==='neutral') continue;
        const key=t.faction+':'+t.regionId;
        const entry=changes.get(key)??{faction:t.faction,region:t.regionId,count:0};
        entry.count+=state===next?1:-1;
        changes.set(key,entry);
    }
    const logs=next.actionLog.filter(l=>!before.actionLog.some(old=>old.id===l.id));
    function march(faction:QidahenFactionId,from:string,to:string){
        const a=changes.get(faction+':'+from), b=changes.get(faction+':'+to);
        if(!a||!b||a.count>=0||b.count<=0)return;
        const count=Math.min(-a.count,b.count);
        a.count+=count; b.count-=count;
        orders.push({faction,from,to,count});
    }
    for(const log of logs){
        if(!log.faction)continue;
        if(log.march)march(log.faction,log.march.from,log.march.to);
        for(const id of log.trainedRegions??[])orders.push({faction:log.faction,from:id,to:id,count:1,turns:1});
    }
    const visible=new Map(before.pieces.map(p=>[p.id,p]));
    for(const p of next.pieces){
        const old=visible.get(p.id);
        if(!old||p.faction!==old.faction)continue;
        if(old.regionId!==p.regionId)march(p.faction,old.regionId,p.regionId);
        else if(p.level!==old.level&&!orders.some(o=>o.turns&&o.to===p.regionId&&o.faction===p.faction))
            orders.push({faction:p.faction,from:p.regionId,to:p.regionId,count:1,turns:p.level-old.level});
    }
    for(const {faction,region,count} of changes.values()){
        if(count)orders.push({faction,from:count<0?region:undefined,to:count>0?region:undefined,count:Math.abs(count)});
    }
    return orders;
}

const delta = (n:number) => (n>0?'+':'−')+Math.abs(n);
const inSetup = (c:QidahenCore) => !!(c.scenarioVote || c.factionSelection
    || c.pendingScenarioCharacterChoices.length || c.pendingScenarioArmamentChoices.length);

// 本方命令不进入对手回放队列。只根据正式兵牌和人口变化播放，镜头重排不触发。
export function placementChanges(before: QidahenCore, after: QidahenCore) {
    const previous = new Map(before.regions.map(r => [r.id, r.population]));
    const census: Record<string, number> = {};
    for (const r of after.regions) {
        const count = r.population - (previous.get(r.id) ?? r.population);
        if (!r.isLogicalRegion && count > 0) census[r.id] = count;
    }
    const existing = new Set(before.pieces.map(p => p.id));
    const blocks = blockOrders(before, after).filter(b => !b.from && b.to).map(b => ({
        ...b, arrivals: after.pieces.filter(p => p.regionId === b.to && p.faction === b.faction && !existing.has(p.id)).map(p => p.id),
    }));
    return blocks.length || Object.keys(census).length ? { blocks, census } : undefined;
}

export function usePlacementClock(core: QidahenCore, enabled: boolean) {
    const previous = React.useRef(core);
    const [clock, setClock] = React.useState<OrderClock>();
    const rollback = useEventStreamRollback();
    const seq = React.useRef(rollback.seq);
    React.useLayoutEffect(() => {
        const before = previous.current;
        previous.current = core;
        const reset = seq.current !== rollback.seq && rollback.watermark !== null;
        seq.current = rollback.seq;
        if (!enabled || reset || inSetup(before) || inSetup(core) || before.currentYearIndex > core.currentYearIndex
            || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
            setClock(undefined);
            return;
        }
        if (before === core) return;
        const change = placementChanges(before, core);
        if (!change) return;
        let start: number | undefined;
        setClock({ ...change, playing: true, progress: () => {
            const now = performance.now();
            start ??= now;
            return Math.min(1, (now - start) / 880);
        } });
    }, [core, enabled, rollback.seq, rollback.watermark]);
    React.useEffect(() => {
        if (!clock) return;
        let id: number;
        const finish = () => {
            if (clock.progress() >= 1) setClock(undefined);
            else id = requestAnimationFrame(finish);
        };
        id = requestAnimationFrame(finish);
        return () => cancelAnimationFrame(id);
    }, [clock]);
    return enabled ? clock : undefined;
}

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
    if(inSetup(before))return declaration;
    const freshLogs=next.actionLog.filter(l=>!before.actionLog.some(old=>old.id===l.id));
    const retreat=freshLogs.find(l=>l.march?.reason==='evasion');
    if(retreat?.march && retreat.faction && next.factions[retreat.faction].playerId!==viewer){
        const {from,to}=retreat.march;
        const blocks=blockOrders(before,next).filter(b=>b.from===from&&b.to===to&&b.faction===retreat.faction);
        return [{actor:retreat.faction,places:[from,to],route:[from,to],text:retreat.text,
            blocks:blocks.length?blocks:undefined,duration:2600},...declaration];
    }
    if(before.currentPlayer===viewer || retreat)return declaration;
    const actor = getCurrentFactionId(before);
    const steps: CampaignStep[] = [];
    const hands:CampaignStep['hands']={};
    const receipts:string[]=[];
    for(const id of next.currentFactionOrder){
        const f=next.factions[id], diff=f.handCount-before.factions[id].handCount;
        if(diff){hands[id]=diff;receipts.push(f.name+'手牌 '+delta(diff));}
    }
    const wheel = getQidahenWheelPosition(next.actionWheelPosition);
    if (wheel && before.actionWheelPosition !== wheel.id) {
        steps.push({actor,text:'轮盘移至 '+wheel.labels.join('／'),places:[],
            duration:receipts.length ? 2450 : 1850, wheelFrom:before.actionWheelPosition});
    }
    const previous = new Map(before.regions.map(r=>[r.id,r]));
    const stamps:NonNullable<CampaignStep['stamps']>=[];
    const changes: {id:string;name:string;troops:number;notes:string[]}[]=[];
    for (const r of next.regions) {
        const old=previous.get(r.id);
        if (!old || r.isLogicalRegion) continue;
        const notes:string[]=[];
        const troops=r.troops-old.troops;
        if(r.controller!==old.controller) notes.push(r.controller==='neutral'?'转为中立':next.factions[r.controller].name+'控制');
        if(r.population!==old.population) notes.push('人口 '+delta(r.population-old.population));

        if(r.diplomacyMarkerSide!==old.diplomacyMarkerSide || r.diplomacyMarkerFaction!==old.diplomacyMarkerFaction)
            notes.push(r.diplomacyMarkerSide==='vassal'?'建立附庸':r.diplomacyMarkerSide==='friendly'&&r.diplomacyMarkerFaction?'与'+next.factions[r.diplomacyMarkerFaction].name+'建立友好，可通行和驻守':'解除外交关系');
        if(!!r.siegeState!==!!old.siegeState) notes.push(r.siegeState?'围城':'围城结束');
        const seals=(c:QidahenCore)=>c.mapTokens.filter(t=>t.regionId===r.id&&t.type!=='army'&&t.imageSrc);
        const a=seals(before),b=seals(next);
        const fresh=b.filter(t=>!a.some(old=>old.id===t.id&&old.imageSrc===t.imageSrc));
        const gone=a.filter(t=>!b.some(n=>n.id===t.id));
        for(const t of [...fresh,...gone])stamps.push({region:r.id,src:t.imageSrc!,remove:gone.includes(t)});
        if(r.eventMarkers.some(m=>!old.eventMarkers.some(o=>o.id===m.id)))notes.push('事件生效');
        if(old.eventMarkers.some(m=>!r.eventMarkers.some(o=>o.id===m.id)))notes.push('事件结束');
        if(notes.length||troops) changes.push({id:r.id,name:r.name,troops,notes});
    }
    const blocks=blockOrders(before,next);
    const census=Object.fromEntries(next.regions.flatMap(r=>{
        const prior=previous.get(r.id);
        return prior&&!r.isLogicalRegion&&r.population!==prior.population?[[r.id,r.population-prior.population]]:[];
    }));
    const animated=new Set([...blocks.flatMap(b=>[b.from,b.to].filter((id):id is string=>!!id)),...Object.keys(census)]);
    if(animated.size){
        const names=blocks.map(b=>[b.from,b.to].map(id=>id&&previous.get(id)?.name));
        const recruiting=freshLogs.some(l=>l.recruitedAt);
        const byRegion=new Map<string,string[]>();
        const text:string[]=[];
        for(const [i,b] of blocks.entries()){
            if(!b.turns&&b.from&&b.to){text.push(names[i].join(' → ')+' ×'+b.count);continue;}
            const id=b.to||b.from;
            if(!id)continue;
            const note=b.turns?(b.turns>0?'整训':'受损'):(recruiting?(b.to?'征兵':'收回兵牌'):(b.to?'增兵':'减员'))+b.count;
            byRegion.set(id,[...(byRegion.get(id)??[]),note]);
        }
        for(const c of changes)if(animated.has(c.id)&&c.notes.length)
            byRegion.set(c.id,[...(byRegion.get(c.id)??[]),...c.notes]);
        for(const [id,notes] of byRegion)text.push(previous.get(id)?.name+' '+notes.join('、'));
        if(recruiting)text.sort((a,b)=>Number(b.includes('收回兵牌'))-Number(a.includes('收回兵牌')));
        steps.push({actor,blocks,census,places:[...animated],duration:animated.size>1?3100:2700,
            text:text.join('　')});
    }
    const remaining=changes.filter(c=>!animated.has(c.id)&&!declaration.some(s=>s.route?.includes(c.id)));
    for(let i=0;i<remaining.length;i+=2){
        const pair=remaining.slice(i,i+2);
        steps.push({actor,places:pair.map(c=>c.id),text:pair.map(c=>c.name+' '+[...c.notes,...(c.troops?['兵力 '+delta(c.troops)]:[])].join('、')).join('　'),duration:pair.length>1?3000:2200});
    }
    for(const step of steps)step.stamps=stamps.filter(s=>step.places.includes(s.region));
    for(const id of next.currentFactionOrder){
        const f=next.factions[id],old=before.factions[id];
        const announce=(text:string,card?:CampaignStep['card'])=>steps.push({actor,places:[],text:f.name+' · '+text,card,duration:2100});
        for(const c of f.characters){
            const prev=old.characters.find(p=>p.id===c.id);
            if(c.inPlay!==!!prev?.inPlay)announce(c.name+(c.inPlay?' 登场':' 离场'),getQidahenSetupCharacterPreview(id,c.id)??undefined);
            else if(prev&&c.defeatMarkers!==prev.defeatMarkers)announce(c.name+' 战败标记 '+delta(c.defeatMarkers-prev.defeatMarkers),getQidahenSetupCharacterPreview(id,c.id)??undefined);
        }
        for(const item of f.armaments){
            if((old.armaments.find(a=>a.id===item.id)?.level??0)!==item.level)
                announce(item.name+' · '+item.level+' 级',getQidahenSetupArmamentPreview(item.id)??undefined);
        }
        if(f.vp!==old.vp)announce('威望 '+delta(f.vp-old.vp));
    }
    for(const card of next.activeEventCards.filter(c=>!before.activeEventCards.some(p=>p.id===c.id)))
        steps.push({actor,places:[],text:card.label+' 生效',card:card.sourceCard?.previewRef,duration:2300});
    for(const card of before.activeEventCards.filter(c=>!next.activeEventCards.some(p=>p.id===c.id)))
        steps.push({actor,places:[],text:card.label+' 结束',card:card.sourceCard?.previewRef,duration:1900});
    for(const fort of next.fortifications){
        const prior=before.fortifications.find(f=>f.id===fort.id);
        if(prior&&prior.ruined!==fort.ruined)steps.push({actor,places:fort.dependencyRegionId?[fort.dependencyRegionId]:[],
            text:fort.label+(fort.ruined?' 损毁':' 修复'),duration:2050,
            stamps:fort.dependencyRegionId?[{region:fort.dependencyRegionId,src:'qidahen/markers/ruin-marker',remove:!fort.ruined}]:[]});
    }
    if(next.currentYear!==before.currentYear)steps.push({actor,text:'进入 '+next.currentYear,places:[],duration:2100});
    const faction=next.factions[actor], prior=before.factions[actor];
    if(!steps.length && !attack){
        const log=next.actionLog.find(item=>item.faction===actor && item.publicText && !before.actionLog.some(old=>old.id===item.id));
        const text=log?.publicText?.replace(faction.name,'').trim()
            || (faction.vp!==prior.vp ? '胜利点 '+delta(faction.vp-prior.vp)
            : faction.handCount!==prior.handCount ? '手牌 '+delta(faction.handCount-prior.handCount)
            : next.currentYear!==before.currentYear ? '进入 '+next.currentYear : '');
        if(text) steps.push({actor,text,places:[],duration:1850});
    }
    if(receipts.length&&steps.length){
        const step=steps[0];
        step.hands=hands;
        if(!step.text.startsWith('手牌 '))step.text+=' · '+receipts.join('，');
    }
    return steps.concat(declaration);
}

interface Frame extends CampaignStep { snapshot: QidahenCore; before?:QidahenCore }
export function useOpponentPlayback(state:BoardState, viewer:string|null, battle:boolean, tutorial:boolean) {
    const pending=getQidahenPendingTargetActionForCore(state.core,state.sys.interaction?.current);
    const live=React.useMemo(()=>pending && !state.core.pendingTargetAction
        ? {...state.core,pendingTargetAction:pending} : state.core,[state.core,pending]);
    const rollback=useEventStreamRollback();
    // 守方决策窗口可以随同步单独到达。只要仍在等待应战，进军始终作为回放末步。
    const order=React.useMemo(()=>incomingOrder(live,viewer),[live,viewer]);
    const [seen,setSeen]=React.useState<string>();
    const [last,setLast]=React.useState({live,viewer,seq:rollback.seq,battle});
    const [queue,setQueue]=React.useState<Frame[]>([]);
    const [speed,setSpeed]=React.useState(1);
    const [skip,setSkip]=React.useState(false);
    const [follow,setFollow]=React.useState(true);
    const responder=state.sys.interaction?.current?.playerId;
    const waiting=(responder ?? live.currentPlayer)===viewer;
    const localFaction=Object.values(live.factions).find(f=>f.playerId===viewer);
    const inactive=tutorial || viewer==null || !!state.sys.gameover || inSetup(live);
    // 网络事件先于队列提交到达。入队的第一帧也要压住即时音，暂停和快进只服从回放时钟。
    const opponentUpdate=!inactive && last.live!==live && last.live.currentPlayer!==viewer;
    React.useLayoutEffect(()=>{
        const prior=last;
        if(prior.live!==live || prior.viewer!==viewer || prior.seq!==rollback.seq || prior.battle!==battle)
            setLast({live,viewer,seq:rollback.seq,battle});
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
            before:step.blocks?prior.live:undefined,
            snapshot:step.wheelFrom && steps.length>1
                ? {...prior.live,factions:live.factions,actionWheelPosition:live.actionWheelPosition}
                : live,
        }))]);
    },[last,live,viewer,rollback.seq,rollback.watermark,inactive,battle,waiting,skip]);
    const declaration=order && order.declaration!==seen && !skip && !battle;
    const finalOrder=React.useMemo(()=>declaration && order ? {...order,snapshot:live} : undefined,[declaration,order,live]);
    React.useLayoutEffect(()=>{
        if(!order || skip || inactive) setSeen(order?.declaration);
    },[order,skip,inactive]);
    const frame:Frame|undefined=inactive ? undefined : queue[0] ?? finalOrder;
    const elapsed=React.useRef(0);
    const started=React.useRef(0);
    const [phase,setPhase]=React.useState<'focus'|'moving'|'landed'>('focus');
    React.useLayoutEffect(()=>{elapsed.current=0;setPhase('focus');},[frame]);
    const clock=React.useMemo<OrderClock|undefined>(()=>frame?.blocks ? {
        playing:!!speed,blocks:frame.blocks,census:frame.census??{},
        progress:()=>Math.max(0,Math.min(1,((elapsed.current+(performance.now()-started.current)*speed)/frame.duration-.24)/.56)),
    }:undefined,[frame,speed]);
    React.useLayoutEffect(()=>{
        if(!frame || !speed)return;
        const start=started.current=performance.now();
        const timers:number[]=[];
        const reduced=!!window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
        for(const {ratio,key} of orderCues(frame,reduced)){
            const left=frame.duration*ratio-elapsed.current;
            if(left>0)timers.push(window.setTimeout(()=>playSound(key),left/speed));
        }
        if(clock){
            const cues = reduced ? [[.35,'landed']] as const : [[.21,'moving'],[.8,'landed']] as const;
            for(const [ratio,stage] of cues){
                const left=frame.duration*ratio-elapsed.current;
                if(left>0)timers.push(window.setTimeout(()=>setPhase(stage),left/speed));
            }
        }
        const timer=window.setTimeout(()=>{
            if(frame.declaration) setSeen(frame.declaration);
            else setQueue(q=>q[0]===frame?q.slice(1):q);
        },
            Math.max(0,frame.duration-elapsed.current)/speed);
        return ()=>{timers.forEach(t=>window.clearTimeout(t));window.clearTimeout(timer);elapsed.current+=(performance.now()-start)*speed;};
    },[frame,speed,clock]);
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
        replaying:!!frame || skip || opponentUpdate,
        frame,focus:phase==='focus'?frame?.before:undefined,clock:phase==='moving'?clock:undefined,
        follow,speed,waiting,skipped:skip,remaining:queue.length+Number(!!finalOrder),setSpeed,setFollow,
        skip:()=>{setSeen(order?.declaration);setQueue([]);setSkip(!waiting);setSpeed(v=>v||1);}};
}

