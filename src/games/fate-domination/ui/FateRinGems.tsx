import { useTranslation } from 'react-i18next';
import { validateFateRinGem } from '../domain/rinGem';
import type { FateDominationCore, UseRinGemCommand } from '../domain/types';
import './rin-gems.css';

export function FateRinGems({core,actorId,blocked,onUse,onChooseRedraw}:{core:FateDominationCore;actorId:string|null;blocked:boolean;onUse:(payload:UseRinGemCommand['payload'])=>void;onChooseRedraw:()=>void}) {
    const {t}=useTranslation('game-fate-domination');
    const player=actorId ? core.players[actorId] : undefined;
    if (!player || player.masterId !== 'm_rin' || !actorId) return null;
    const valid=(payload:UseRinGemCommand['payload'])=>!blocked && !validateFateRinGem(core,{type:'USE_RIN_GEM',playerId:actorId,payload});
    const available=player.hand.filter(card=>!player.activeAttackIds.includes(card.id)&&!player.selectedAttackIds.includes(card.id));
    return <aside className="fd-tokiomi-items fd-rin-gems" data-testid="fate-rin-gems" aria-label={t('ui.rin.title')}>
        <details><summary>{t('ui.rin.remaining',{count:player.rinGems ?? 10})}</summary>
            {core.round===1 && !player.rinFirstRoundSealUsed && <p>{t('ui.rin.sealHint')}</p>}
            {(['mana','gandr'] as const).map(option=><button type="button" key={option} disabled={!valid({option})} onClick={()=>onUse({option})}>{t(`ui.rin.${option}`)}</button>)}
            <button type="button" disabled={!available.some(card=>valid({option:'redraw',cardIds:[card.id]}))} onClick={onChooseRedraw}>{t('ui.rin.redraw')}</button>
        </details>
    </aside>;
}
