import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CardPreview } from '../../../components/common/media/CardPreview';
import { fateCardPreview } from '../data/cardArtwork';
import { validateFateRinGem } from '../domain/rinGem';
import type { FateDominationCore, UseRinGemCommand } from '../domain/types';
import { FateFocusChoiceModal } from './FateFocusChoiceModal';
import './rin-gems.css';

export function FateRinGems({core,actorId,blocked,onUse,onChooseRedraw,onInspect}:{core:FateDominationCore;actorId:string|null;blocked:boolean;onUse:(payload:UseRinGemCommand['payload'])=>void;onChooseRedraw:()=>void;onInspect:(asset:string,name:string)=>void}) {
    const {t}=useTranslation('game-fate-domination');
    const [open,setOpen]=useState(false);
    const [previousBlocked,setPreviousBlocked]=useState(blocked);
    const root=useRef<HTMLElement>(null);
    if (previousBlocked !== blocked) {
        setPreviousBlocked(blocked);
        if (blocked) setOpen(false);
    }
    useEffect(()=>{
        if(!open)return;
        const dismiss=(event:PointerEvent)=>{if(!(event.target as Element).closest('.fd-runtime-inspection')&&!root.current?.contains(event.target as Node))setOpen(false);};
        document.addEventListener('pointerdown',dismiss);
        return()=>{document.removeEventListener('pointerdown',dismiss);};
    },[open]);
    const player=actorId ? core.players[actorId] : undefined;
    if (!player || player.masterId !== 'm_rin' || !actorId) return null;
    const valid=(payload:UseRinGemCommand['payload'])=>!blocked && !validateFateRinGem(core,{type:'USE_RIN_GEM',playerId:actorId,payload});
    const available=player.hand.filter(card=>!player.activeAttackIds.includes(card.id)&&!player.selectedAttackIds.includes(card.id));
    return <aside ref={root} className="fd-rin-gems" data-testid="fate-rin-gems" aria-label={t('ui.rin.title')}>
        <button type="button" className="fd-resource-trigger" aria-label={t('ui.rin.remaining',{count:player.rinGems ?? 10})} aria-expanded={open} onClick={()=>setOpen(value=>!value)}><span aria-hidden="true"></span> × {player.rinGems ?? 10}</button>
        {open &&
            <FateFocusChoiceModal
                title={t('ui.rin.title')}
                className="fd-rin-gem-content"
                optionsClassName="fd-rin-gem-options"
                onCancel={()=>setOpen(false)}
                cancelLabel={t('ui.rin.cancel')}
                cardNode={<button type="button" className="fd-rin-gem-card" aria-label={t('ui.hand.enlargeCard',{name:t('ui.rin.title')})} onClick={()=>onInspect('fate-domination/master-components/m_rin/gems',t('ui.rin.title'))}><CardPreview previewRef={fateCardPreview('fate-domination/master-components/m_rin/gems')} title={t('ui.rin.title')} style={{width:'100%'}}/></button>}
            >
                {(['mana','gandr'] as const).map(option=><button type="button" key={option} aria-label={t(`ui.rin.${option}`)} disabled={!valid({option})} onClick={()=>{setOpen(false);onUse({option});}}><span>{option==='mana'?'✦':'◈'}</span>{t(option==='mana'?'ui.rin.shortMana':'ui.rin.shortGandr')}</button>)}
                <button type="button" aria-label={t('ui.rin.redraw')} disabled={!available.some(card=>valid({option:'redraw',cardIds:[card.id]}))} onClick={()=>{setOpen(false);onChooseRedraw();}}><span>↻</span>{t('ui.rin.shortRedraw')}</button>
            </FateFocusChoiceModal>
        }
    </aside>;
}
