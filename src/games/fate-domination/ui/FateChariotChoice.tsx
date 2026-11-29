import { CardPreview } from '../../../components/common/media/CardPreview';
import { CardInspectButton } from '../../../components/common/overlays/CardInspectButton';
import { fateCardPreview } from '../data/cardArtwork';
import type { FateChariotChoiceData } from '../domain/chariotChoice';
import type { InteractionDescriptor } from '../../../engine/systems/InteractionSystem';
import { useTranslation } from 'react-i18next';
import { useTouchLongPress } from '../../../hooks/ui/useTouchLongPress';
import { useLayoutEffect, useRef } from 'react';
import './chariot-choice.css';

/** The drawn events are visible only to the deciding player; one click submits the choice. */
export function FateChariotChoice({interaction,canChoose,onChoose,onInspect}:{interaction:InteractionDescriptor<FateChariotChoiceData>;canChoose?:(id:string)=>boolean;onChoose:(id:string)=>void;onInspect:(asset:string,name:string)=>void}) {
    const {t}=useTranslation('game-fate-domination');
    const choiceRef=useRef<HTMLElement>(null);
    const location=interaction.data.fateContext.locationId;
    useLayoutEffect(()=>{
        let frame=0;
        const position=()=>{
            const choice=choiceRef.current;
            const table=choice?.closest<HTMLElement>('.fd-runtime-table');
            const anchor=table?.querySelector<HTMLElement>(`[data-testid="fate-fgo-anchor-${location}"]`);
            if(choice && table && anchor){
                const target=anchor.getBoundingClientRect(), bounds=table.getBoundingClientRect();
                let x=Math.max(choice.offsetWidth/2,Math.min(bounds.width-choice.offsetWidth/2,target.left-bounds.left+target.width*.3));
                let y=Math.max(choice.offsetHeight/2,Math.min(bounds.height-choice.offsetHeight/2,target.top-bounds.top+target.height/2));
                const played=Array.from(table.querySelectorAll<HTMLElement>('[data-card-zone="active"]')).map(card=>card.getBoundingClientRect());
                const blocked=played.filter(card=>x+choice.offsetWidth/2>card.left-bounds.left && x-choice.offsetWidth/2<card.right-bounds.left
                    && y+choice.offsetHeight/2>card.top-bounds.top && y-choice.offsetHeight/2<card.bottom-bounds.top);
                if(blocked.length){
                    const left=Math.min(...blocked.map(card=>card.left-bounds.left))-choice.offsetWidth/2-8;
                    if(left>=choice.offsetWidth/2)x=left;
                }
                const power=table.querySelector<HTMLElement>('.fd-play-power')?.getBoundingClientRect();
                if(power && x+choice.offsetWidth/2>power.left-bounds.left && x-choice.offsetWidth/2<power.right-bounds.left
                    && y+choice.offsetHeight/2>power.top-bounds.top && y-choice.offsetHeight/2<power.bottom-bounds.top){
                    y=Math.max(choice.offsetHeight/2,power.top-bounds.top-choice.offsetHeight/2-8);
                }
                if(choice.style.left!==`${x}px`)choice.style.left=`${x}px`;
                if(choice.style.top!==`${y}px`)choice.style.top=`${y}px`;
            }
            frame=requestAnimationFrame(position);
        };
        position();
        return ()=>cancelAnimationFrame(frame);
    },[location]);
    const touch=useTouchLongPress<string,{asset:string;name:string}>({enabled:true,durationMs:500,moveCancelPx:10,clickBlockMs:500,onLongPress:(_id,card)=>onInspect(card.asset,card.name)});
    return <section ref={choiceRef} data-tutorial-id="fate-chariot-choice" className="fd-chariot-choice" aria-label={t('ui.chariotChoice.label')} data-testid="fate-chariot-choice">
        <p>{t('ui.chariotChoice.prompt',{location:t(`log.locations.${location}`)})}</p>
        <div>{interaction.data.fateContext.offered.map(card=><div className="fd-chariot-card group" key={card.id}><button type="button" aria-label={t('ui.chariotChoice.card',{name:card.name})} aria-disabled={canChoose?!canChoose(card.id):undefined}
            onPointerDown={event=>touch.handlePointerDown(event,card.id,{asset:card.assetPath,name:card.name})} onPointerMove={event=>touch.handlePointerMove(event,card.id)}
            onPointerUp={()=>touch.handlePointerUp(card.id)} onPointerCancel={()=>touch.handlePointerUp(card.id)}
            onContextMenu={event=>{event.preventDefault();onInspect(card.assetPath,card.name);}} onClick={()=>{if(!touch.shouldBlockClick(card.id))onChoose(card.id);}}>
            <CardPreview previewRef={fateCardPreview(card.assetPath)} title={card.name} style={{width:'100%'}}/>
        </button><CardInspectButton ariaLabel={t('ui.hand.enlargeCard',{name:card.name})} sourceCardId={card.id} buttonSize="32px" onInspect={()=>onInspect(card.assetPath,card.name)}/></div>)}</div>
    </section>;
}
