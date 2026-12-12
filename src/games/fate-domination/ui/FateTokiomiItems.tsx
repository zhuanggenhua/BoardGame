import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CardPreview } from '../../../components/common/media/CardPreview';
import { CardInspectButton } from '../../../components/common/overlays/CardInspectButton';
import type { InteractionDescriptor } from '../../../engine/systems/InteractionSystem';
import { FATE_ATTACK_BY_ID } from '../data';
import { fateCardPreview } from '../data/cardArtwork';
import { FATE_TOKIOMI_ITEMS, fateTokiomiMeterSlots, fateTokiomiSwordCards, validateFateTokiomiItem } from '../domain/tokiomiItems';
import type { FateDominationCore, FateTokiomiItem, UseTokiomiItemCommand } from '../domain/types';
import type { FateGrimoireChoiceData } from '../domain/tokiomiGrimoireChoice';
import './tokiomi-items.css';

export function FateTokiomiItems({core,actorId,blocked,nameFor,onUse,onChooseSword,onChooseMeter,onInspect}:{core:FateDominationCore;actorId:string|null;blocked:boolean;nameFor:(id:string)=>string;onUse:(payload:UseTokiomiItemCommand['payload'])=>void;onChooseSword:(ownerId:string)=>void;onChooseMeter:(ownerId:string)=>void;onInspect:(asset:string,name:string)=>void}) {
    const {t}=useTranslation('game-fate-domination');
    const panel=useRef<HTMLElement>(null);
    useEffect(()=>{if (blocked) panel.current?.querySelectorAll<HTMLDetailsElement>('details[open]').forEach(item=>{item.open=false;});},[blocked]);
    const owners=core.playerIds.filter(id=>core.players[id].masterId==='m_tokiomi' && !core.players[id].eliminated);
    if (!owners.length) return null;
    const command=(ownerId:string,item:FateTokiomiItem,extra:Partial<UseTokiomiItemCommand['payload']>={})=>({type:'USE_TOKIOMI_ITEM' as const,playerId:actorId ?? '',payload:{ownerId,item,...extra}});
    const usable=(cmd:UseTokiomiItemCommand)=>Boolean(actorId && !blocked && !validateFateTokiomiItem(core,cmd));
    return <aside ref={panel} className="fd-tokiomi-items" aria-label={t('ui.tokiomi.title')} data-testid="fate-tokiomi-items">
        {owners.map(ownerId=><details key={ownerId}><summary>{t('ui.tokiomi.title')} · {nameFor(ownerId)}</summary><div className="fd-tokiomi-list">{FATE_TOKIOMI_ITEMS.map(item=>{
            const used=core.tokiomiItems?.[ownerId]?.[item];
            const choices = actorId && item==='mercury-sword' ? fateTokiomiSwordCards(core,actorId).map(card=>({cardId:card.id})) : actorId && item==='mana-meter' ? fateTokiomiMeterSlots(core,actorId).map(deploymentSlot=>({deploymentSlot})) : [{}];
            const possible=choices.some(extra=>usable(command(ownerId,item,extra)));
            const asset=`fate-domination/master-components/m_tokiomi/${item}`, name=t(`ui.tokiomi.items.${item}`);
            return <div className="fd-tokiomi-item group" key={item}><button type="button" className="fd-tokiomi-card" aria-label={name} disabled={!possible} onClick={()=> item==='mercury-sword' ? onChooseSword(ownerId) : item==='mana-meter' ? onChooseMeter(ownerId) : onUse(command(ownerId,item).payload)}><CardPreview previewRef={fateCardPreview(asset)} title={name} style={{width:'100%'}}/></button><CardInspectButton className="fd-tokiomi-inspect" ariaLabel={t('ui.hand.enlargeCard',{name})} sourceCardId={item} onInspect={()=>onInspect(asset,name)} buttonSize="28px" variant="filled"/>{used && <span>{t('ui.tokiomi.used',{player:nameFor(used)})}</span>}</div>;
        })}</div></details>)}
    </aside>;
}
export function FateGrimoireChoice({interaction,onChoose,onInspect}:{interaction:InteractionDescriptor<FateGrimoireChoiceData>;onChoose:(ids:string[])=>void;onInspect:(asset:string,name:string)=>void}) {
    const {t}=useTranslation('game-fate-domination');
    const [selected,setSelected]=useState<string[]>([]);
    const stage=interaction.data.fateContext.stage, count=stage==='discard'?2:1;
    return <section className="fd-investigation-choice fd-grimoire-choice" role="dialog" aria-label={t('ui.tokiomi.grimoireTitle')} data-testid="fate-grimoire-choice">
        <p>{t(`ui.tokiomi.stage.${stage}`)}</p><div className="fd-grimoire-cards">{interaction.data.fateContext.offered.map(card=>{
            const definition=FATE_ATTACK_BY_ID[card.definitionId];
            return <div className="fd-grimoire-card group" key={card.id}><button type="button" aria-label={definition?.name ?? card.id} aria-pressed={selected.includes(card.id)} onClick={()=>setSelected(previous=>previous.includes(card.id)?previous.filter(id=>id!==card.id):count===1?[card.id]:previous.length<count?[...previous,card.id]:previous)}>
                {definition && <CardPreview previewRef={fateCardPreview(definition.assetPath)} title={definition.name} style={{width:'100%'}}/>}
            </button>{definition && <CardInspectButton className="fd-tokiomi-inspect" ariaLabel={t('ui.hand.enlargeCard',{name:definition.name})} sourceCardId={card.id} onInspect={()=>onInspect(definition.assetPath,definition.name)} buttonSize="28px" variant="filled"/>}</div>;
        })}</div><button type="button" disabled={selected.length!==count} onClick={()=>onChoose(selected)}>{t('ui.tokiomi.confirm')}</button>
    </section>;
}
