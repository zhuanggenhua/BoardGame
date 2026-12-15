import { OptimizedImage } from '../../../components/common/media/OptimizedImage';
import { fateTokenAsset } from './identityArtwork';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CardPreview } from '../../../components/common/media/CardPreview';
import { CardInspectButton } from '../../../components/common/overlays/CardInspectButton';
import { useTouchLongPress } from '../../../hooks/ui/useTouchLongPress';
import type { InteractionDescriptor } from '../../../engine/systems/InteractionSystem';
import { FATE_ATTACK_BY_ID } from '../data';
import { fateCardPreview } from '../data/cardArtwork';
import { FATE_TOKIOMI_ITEMS, fateTokiomiMeterSlots, fateTokiomiSwordCards, validateFateTokiomiItem } from '../domain/tokiomiItems';
import type { FateDominationCore, FateTokiomiItem, UseTokiomiItemCommand } from '../domain/types';
import type { FateGrimoireChoiceData } from '../domain/tokiomiGrimoireChoice';
import './tokiomi-items.css';

export function FateTokiomiItems({core,actorId,blocked,nameFor,onUse,onChooseSword,onChooseMeter,onInspect,ownerFilter,seatDock=false}:{core:FateDominationCore;actorId:string|null;blocked:boolean;nameFor:(id:string)=>string;onUse:(payload:UseTokiomiItemCommand['payload'])=>void;onChooseSword:(ownerId:string)=>void;onChooseMeter:(ownerId:string)=>void;onInspect:(asset:string,name:string)=>void;ownerFilter?:(ownerId:string)=>boolean;seatDock?:boolean}) {
    const {t}=useTranslation('game-fate-domination');
    const [opened,setOpened]=useState<string|null>(null);
    const [selectedItem,setSelectedItem]=useState<FateTokiomiItem|null>(null);
    const [previousBlocked,setPreviousBlocked]=useState(blocked);
    const panel=useRef<HTMLElement>(null);
    const touch=useTouchLongPress<string,{asset:string;name:string}>({enabled:true,durationMs:500,moveCancelPx:10,clickBlockMs:500,onLongPress:(_id,card)=>onInspect(card.asset,card.name)});
    const close=()=>{setOpened(null);setSelectedItem(null);};
    if (previousBlocked !== blocked) {
        setPreviousBlocked(blocked);
        if (blocked) close();
    }
    useEffect(()=>{
        if(!opened)return;
        const dismiss=(event:PointerEvent)=>{if(!(event.target as Element).closest('.fd-runtime-inspection')&&!panel.current?.contains(event.target as Node))close();};
        const escape=(event:KeyboardEvent)=>{if(event.key==='Escape')close();};
        document.addEventListener('pointerdown',dismiss);document.addEventListener('keydown',escape);
        return()=>{document.removeEventListener('pointerdown',dismiss);document.removeEventListener('keydown',escape);};
    },[opened]);
    const owners=core.playerIds.filter(id=>core.players[id].masterId==='m_tokiomi' && !core.players[id].eliminated && (!ownerFilter || ownerFilter(id)));
    if (!owners.length) return null;
    const command=(ownerId:string,item:FateTokiomiItem,extra:Partial<UseTokiomiItemCommand['payload']>={})=>({type:'USE_TOKIOMI_ITEM' as const,playerId:actorId ?? '',payload:{ownerId,item,...extra}});
    const usable=(cmd:UseTokiomiItemCommand)=>Boolean(actorId && !blocked && !validateFateTokiomiItem(core,cmd));
    const itemPossible=(ownerId:string,item:FateTokiomiItem)=>{
        const choices = actorId && item==='mercury-sword' ? fateTokiomiSwordCards(core,actorId).map(card=>({cardId:card.id})) : actorId && item==='mana-meter' ? fateTokiomiMeterSlots(core,actorId).map(deploymentSlot=>({deploymentSlot})) : [{}];
        return choices.some(extra=>usable(command(ownerId,item,extra)));
    };
    const commitSelected=(ownerId:string)=>{
        if(!selectedItem || !itemPossible(ownerId,selectedItem)) return;
        const item=selectedItem;
        close();
        if(item==='mercury-sword') onChooseSword(ownerId);
        else if(item==='mana-meter') onChooseMeter(ownerId);
        else onUse(command(ownerId,item).payload);
    };
    return <aside ref={panel} className={`fd-tokiomi-items${seatDock?' is-seat-dock':''}`} aria-label={t('ui.tokiomi.title')} data-testid="fate-tokiomi-items">
        {owners.map(ownerId=>{
            const canCommit=Boolean(selectedItem && itemPossible(ownerId,selectedItem));
            const actionLabel=actorId && actorId!==ownerId ? t('ui.tokiomi.buy') : t('ui.tokiomi.use');
            return <div key={ownerId}><button type="button" className="fd-resource-trigger" aria-expanded={opened===ownerId} onClick={()=>{setSelectedItem(null);setOpened(previous=>previous===ownerId?null:ownerId);}} aria-label={`${t('ui.tokiomi.title')} · ${nameFor(ownerId)}`}>
                <OptimizedImage src={fateTokenAsset('m_tokiomi')} alt=""/>
                {FATE_TOKIOMI_ITEMS.map(item=>{
                    const user = core.tokiomiItems?.[ownerId]?.[item];
                    return <span className="fd-mini" key={item} title={t(`ui.tokiomi.items.${item}`)}>
                        <OptimizedImage src={`fate-domination/master-components/m_tokiomi/${item}`} alt=""/>
                        {user && <OptimizedImage src={fateTokenAsset(core.players[user].masterId)} alt={nameFor(user)}/>}
                    </span>;
                })}
            </button>{opened===ownerId && <div className="fd-focus fd-collection" role="dialog" aria-label={t('ui.tokiomi.title')}><div className="fd-tokiomi-list">{FATE_TOKIOMI_ITEMS.map(item=>{
                const used=core.tokiomiItems?.[ownerId]?.[item];
                const possible=itemPossible(ownerId,item);
                const selected=selectedItem===item && possible;
                const asset=`fate-domination/master-components/m_tokiomi/${item}`, name=t(`ui.tokiomi.items.${item}`);
                const touchKey=`${ownerId}:${item}`;
                return <div className="fd-tokiomi-item group" key={item} onPointerDown={event=>touch.handlePointerDown(event,touchKey,{asset,name})} onPointerMove={event=>touch.handlePointerMove(event,touchKey)} onPointerUp={()=>touch.handlePointerUp(touchKey)} onPointerCancel={()=>touch.handlePointerUp(touchKey)}><button type="button" className="fd-tokiomi-card" aria-label={name} aria-pressed={selected} disabled={!possible&&!used} aria-disabled={!possible} onClick={()=>{if(touch.shouldBlockClick(touchKey)||!possible)return;setSelectedItem(previous=>previous===item?null:item);}}><CardPreview previewRef={fateCardPreview(asset)} title={name} style={{width:'100%'}}/></button><CardInspectButton className="fd-tokiomi-inspect" ariaLabel={t('ui.hand.enlargeCard',{name})} sourceCardId={item} onInspect={()=>onInspect(asset,name)} buttonSize="28px" variant="filled"/>{used && <span title={t('ui.tokiomi.used',{player:nameFor(used)})}><OptimizedImage src={fateTokenAsset(core.players[used].masterId)} alt={nameFor(used)}/>{t('ui.tokiomi.stamp')}</span>}</div>;
            })}</div><div className="fd-collection-actions"><button type="button" className="fd-cut is-primary" disabled={!canCommit} onClick={()=>commitSelected(ownerId)}>{actionLabel}</button><button type="button" className="fd-cut" onClick={close}>{t('ui.tokiomi.close')}</button></div></div>}</div>;
        })}
    </aside>;
}
export function FateGrimoireChoice({interaction,onChoose,onInspect}:{interaction:InteractionDescriptor<FateGrimoireChoiceData>;onChoose:(ids:string[])=>void;onInspect:(asset:string,name:string)=>void}) {
    const {t}=useTranslation('game-fate-domination');
    const [selected,setSelected]=useState<string[]>([]);
    const touch=useTouchLongPress<string,{asset:string;name:string}>({enabled:true,durationMs:500,moveCancelPx:10,clickBlockMs:500,onLongPress:(_id,card)=>onInspect(card.asset,card.name)});
    const stage=interaction.data.fateContext.stage, count=stage==='discard'?2:1;
    return <section className="fd-focus fd-grimoire-choice" role="dialog" aria-label={t('ui.tokiomi.grimoireTitle')} data-testid="fate-grimoire-choice">
        <header><h2>{t('ui.tokiomi.grimoireTitle')}</h2><p>{t(`ui.tokiomi.stage.${stage}`)} · <b>{selected.length}/{count}</b></p></header><div className="fd-grimoire-cards">{interaction.data.fateContext.offered.map(card=>{
            const definition=FATE_ATTACK_BY_ID[card.definitionId];
            return <div className="fd-grimoire-card group" key={card.id}><button type="button" aria-label={definition?.name ?? card.id} aria-pressed={selected.includes(card.id)} onPointerDown={event=>{if(definition)touch.handlePointerDown(event,card.id,{asset:definition.assetPath,name:definition.name});}} onPointerMove={event=>touch.handlePointerMove(event,card.id)} onPointerUp={()=>touch.handlePointerUp(card.id)} onPointerCancel={()=>touch.handlePointerUp(card.id)} onClick={()=>{if(!touch.shouldBlockClick(card.id))setSelected(previous=>previous.includes(card.id)?previous.filter(id=>id!==card.id):count===1?[card.id]:previous.length<count?[...previous,card.id]:previous);}}>
                {definition && <CardPreview previewRef={fateCardPreview(definition.assetPath)} title={definition.name} style={{width:'100%'}}/>}
            </button>{definition && <CardInspectButton className="fd-tokiomi-inspect" ariaLabel={t('ui.hand.enlargeCard',{name:definition.name})} sourceCardId={card.id} onInspect={()=>onInspect(definition.assetPath,definition.name)} buttonSize="28px" variant="filled"/>}</div>;
        })}</div><button type="button" disabled={selected.length!==count} onClick={()=>onChoose(selected)}>{t('ui.tokiomi.confirm')}</button>
    </section>;
}
