import type { Command, GameEvent, MatchState } from '../../../engine/types';
import type { EngineSystem } from '../../../engine/systems/types';
import type { Opportunity, TimingPoint } from '../../../engine/TimingOpportunity';
import { INTERACTION_EVENTS, type InteractionDescriptor, type SimpleChoiceData } from '../../../engine/systems/InteractionSystem';
import { createSimpleChoiceFromTimingOpportunity } from '../../../engine/systems/TimingOpportunitySystem';
import { completeResolutionFrame, getResolutionFrameById } from '../../../engine/systems/resolutionStack';
import { FATE_ATTACK_BY_ID } from '../data';
import { fateTokiomiAvailableCards } from './tokiomiItems';
import type { CardInstance, FateDominationCore, FateDominationEvent } from './types';

const SOURCE = 'fate:tokiomi-grimoire';
type Stage = 'discard' | 'search' | 'owner-discard';
interface Context extends Record<string,unknown> { playerId:string; ownerId:string; chooserId:string; round:number; stage:Stage; frameId:string; offered:CardInstance[] }
export interface FateGrimoireChoiceData extends SimpleChoiceData { fateContext:Context }
const record = (value:unknown):Record<string,unknown> => value && typeof value === 'object' ? value as Record<string,unknown> : {};
export const isFateGrimoireChoice = (value:InteractionDescriptor|undefined):value is InteractionDescriptor<FateGrimoireChoiceData> => value?.kind === 'simple-choice' && record(value.data).sourceId === SOURCE;
export function fateGrimoireOpportunities(event:FateDominationEvent, timing:TimingPoint, core:FateDominationCore):Opportunity<string>[] {
    let playerId:string, ownerId:string, round:number, stage:Stage;
    if (event.type === 'FATE_TOKIOMI_ITEM_USED' && event.payload.item === 'grimoire') {
        ({playerId,ownerId,round} = event.payload); stage = 'discard';
    } else if (event.type === 'FATE_TOKIOMI_GRIMOIRE_STEP' && event.payload.stage !== 'owner-discard') {
        ({playerId,ownerId,round} = event.payload); stage = event.payload.stage === 'discard' ? 'search' : 'owner-discard';
    } else return [];
    const chooserId = stage === 'owner-discard' ? ownerId : playerId;
    const offered = stage === 'search' ? core.players[playerId].deck : fateTokiomiAvailableCards(core, chooserId);
    if (!offered.length && stage === 'owner-discard') return [];
    if (offered.length < (stage === 'discard' ? 2 : 1)) throw new Error('Grimoire choice has no legal cards');
    const frameId = `${SOURCE}:${round}:${ownerId}:${playerId}:${stage}`;
    const context:Context = {playerId,ownerId,chooserId,round,stage,frameId,offered};
    const sourceRef = {kind:'event' as const,id:SOURCE,ownerId,controllerId:chooserId};
    const base = {timing,sourceRef,controllerId:chooserId,class:'mandatory' as const,condition:true,visibility:{scope:'controller' as const}};
    const id = `${frameId}:choice`, count = stage === 'discard' ? 2 : 1;
    return [
        {...base,id:`${id}:frame`,resolution:{type:'child-frame',frameId,frameKind:SOURCE,phase:'action',phaseGate:'block-advance-when-blocked',metadata:{playerId,ownerId,chooserId,round,stage,frameId}},metadata:{priority:100}},
        {...base,id,resolution:{type:'choice-request'},choice:{requestId:id,playerId:chooserId,ownerFrameId:frameId,kind:'select-card',candidates:offered.map(card=>({id:card.id,label:FATE_ATTACK_BY_ID[card.definitionId]?.name ?? card.id,value:card.id})),selection:{min:count,max:count},skipPolicy:'forbidden',resolution:{type:'interaction-response'},ai:{status:'game-policy',policyId:'baseline',reason:'选择魔导书的牌。'},metadata:context}},
    ];
}
export function createFateGrimoireInteraction(opportunity:Opportunity):InteractionDescriptor<FateGrimoireChoiceData>|undefined {
    if (opportunity.sourceRef.id !== SOURCE) return;
    const interaction = createSimpleChoiceFromTimingOpportunity<string>(opportunity as Opportunity<string>,{title:'魔导书',targetType:'generic',autoResolveIfSingle:false,responseValidationMode:'snapshot'});
    const fateContext = opportunity.choice?.metadata as unknown as Context;
    const ai = {status:'adapter' as const,adapterId:SOURCE,reason:'选择魔导书的牌。'};
    return {...interaction,ai,data:{...interaction.data,ai,fateContext}};
}
export function validFateGrimoireResponse(state:MatchState<FateDominationCore>, command:Command):boolean {
    const interaction = state.sys.interaction.current;
    if (!isFateGrimoireChoice(interaction)) return false;
    const ctx = interaction.data.fateContext, payload = record(command.payload);
    const ids = Array.isArray(payload.optionIds) ? payload.optionIds : typeof payload.optionId === 'string' ? [payload.optionId] : [];
    const count = ctx.stage === 'discard' ? 2 : 1;
    const frame = getResolutionFrameById(state,ctx.frameId);
    const chooser = state.core.players[ctx.chooserId];
    const liveCards = ctx.stage === 'search' ? chooser.deck : fateTokiomiAvailableCards(state.core,ctx.chooserId);
    const expectedKeys = count === 2 ? 'interactionId,optionIds' : 'interactionId,optionId';
    return command.type === 'SYS_INTERACTION_RESPOND' && command.playerId === ctx.chooserId && interaction.playerId === ctx.chooserId
        && state.core.phase === 'action' && state.core.currentPlayerId === ctx.playerId && state.core.round === ctx.round
        && payload.interactionId === interaction.id && Object.keys(payload).sort().join(',') === expectedKeys && ids.length === count && new Set(ids).size === count
        && ids.every(id => typeof id === 'string' && ctx.offered.some(card=>card.id===id) && interaction.data.options.some(option=>option.id===id && !option.disabled))
        && (ctx.stage === 'search' && chooser.publicView ? true : ids.every(id=>liveCards.some(card=>card.id===id)))
        && frame !== undefined && frame.id === state.sys.resolution?.activeFrameId && frame.kind === SOURCE && interaction.resolutionFrameId === frame.id;
}
export function createFateGrimoireSystems():EngineSystem<FateDominationCore>[] {
    return [{id:'fate-grimoire-guard',name:'魔导书选择权限',priority:9,beforeCommand:({state,command})=>{
        if (isFateGrimoireChoice(state.sys.interaction.current) && !validFateGrimoireResponse(state,command)) return {halt:true,error:'请由当前选择者完成魔导书选择。'};
    }},{id:'fate-grimoire-resolution',name:'魔导书选择结算',priority:32,beforeCommand:({state,command})=>{
        const frame=getResolutionFrameById(state,state.sys.resolution?.activeFrameId ?? '');
        if(frame?.kind===SOURCE && command.type==='SYS_INTERACTION_RESPOND') return {halt:true};
    },afterEvents:({state,events})=>{
        const resolved=events.find(event=>event.type===INTERACTION_EVENTS.RESOLVED && record(event.payload).sourceId===SOURCE);
        if(!resolved)return;
        const payload=record(resolved.payload), data=payload.interactionData as FateGrimoireChoiceData, ctx=data.fateContext;
        const cardIds = Array.isArray(payload.optionIds) ? payload.optionIds as string[] : typeof payload.optionId==='string' ? [payload.optionId] : [];
        const result:GameEvent<'FATE_TOKIOMI_GRIMOIRE_STEP',{playerId:string;ownerId:string;round:number;stage:Stage;cardIds:string[]}> = {type:'FATE_TOKIOMI_GRIMOIRE_STEP',payload:{playerId:ctx.playerId,ownerId:ctx.ownerId,round:ctx.round,stage:ctx.stage,cardIds},timestamp:resolved.timestamp};
        return {state:completeResolutionFrame(state,ctx.frameId),events:[result]};
    }}];
}
