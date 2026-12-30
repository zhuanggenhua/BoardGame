import { useEffect, useMemo, useRef, useState } from 'react';
import type { QidahenCore } from '../domain/types';
import { getQidahenRaidSourceCandidateIds } from '../domain/pendingTargetActionBuilder';
import { getQidahenMapSelectionCandidateIds } from './mapSelectionCandidates';
import type { useQidahenTurnInput } from './useQidahenTurnInput';

// 玩家先在版图上点兵，再指定目标。只转交这两次点击，费用和出兵仍由本人确认。
export function useArmyOrders(core:QidahenCore, input:ReturnType<typeof useQidahenTurnInput>,
    enabled:boolean, preview:boolean, select:(id:string,token?:string)=>void, cancel:()=>void) {
    const raid=enabled && input.canAct && (input.step==='menu'||input.step==='finish-hand')
        ? input.handOptions.find(o=>!o.disabled && o.value.actionId==='raid' && !o.value.sourceHandCardId) : undefined;
    const [armed,setArmed]=useState<string|null>(null);
    if (!raid && armed !== null) setArmed(null);
    const pending=useRef<{source:string;target?:string;sent:boolean}|null>(null);
    const sources=useMemo(()=>raid || preview ? getQidahenRaidSourceCandidateIds(core) : [],[core,raid,preview]);
    const source=raid && armed && sources.includes(armed) ? armed : null;
    const targets=useMemo(()=>source ? getQidahenMapSelectionCandidateIds({...core,confirmedActionId:'raid',
        regionFocusState:{...core.regionFocusState,lockedSourceRegionId:source}},
        {raidPreview:true,regularTroopPlacement:false,actionCandidateIds:[]}) : [],[core,source]);
    useEffect(()=>{
        const order=pending.current;
        if(!order)return;
        if(!preview){if(!raid || order.sent)pending.current=null;return;}
        const from=core.regionFocusState.lockedSourceRegionId;
        if(!from && !order.sent && sources.includes(order.source)){
            order.sent=true;
            select(order.source);
        } else if(from){
            pending.current=null;
            if(order.target && from===order.source && getQidahenMapSelectionCandidateIds(core,
                {raidPreview:true,regularTroopPlacement:false,actionCandidateIds:[]}).includes(order.target))select(order.target);
        }
    },[raid,preview,core,select,sources]);
    useEffect(()=>{
        if(!enabled || (!source && !preview))return;
        const escape=(e:KeyboardEvent)=>{
            if(e.key!=='Escape'||e.defaultPrevented||e.repeat||document.querySelector('[aria-modal=true]'))return;
            pending.current=null;
            if(preview)cancel();
            else setArmed(null);
        };
        window.addEventListener('keydown',escape);
        return ()=>window.removeEventListener('keydown',escape);
    },[source,enabled,preview,cancel]);
    const issue=(target?:string)=>{
        if(!raid || !source)return;
        pending.current={source,target,sent:false};
        input.choose(raid.id);
    };
    const choose=(id:string,token?:string)=>{
        if(raid){
            if(source && targets.includes(id)){
                issue(id);
            } else setArmed(id!==source && sources.includes(id)?id:null);
        } else if(!preview || sources.includes(id) || getQidahenMapSelectionCandidateIds(core,
            {raidPreview:true,regularTroopPlacement:false,actionCandidateIds:[]}).includes(id))select(id,token);
    };
    return {choose,source,targets,sources:raid?sources:[],dismiss:()=>setArmed(null),
        chooseOrder:(id:string)=>source && id===raid?.id?issue():input.choose(id)};
}
