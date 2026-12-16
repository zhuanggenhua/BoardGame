import { useTranslation } from 'react-i18next';
import { OptimizedImage } from '../../../components/common/media/OptimizedImage';
import type { FateDominationCore } from '../domain';

export function FateKariyaStatus({ core, seatId, nameFor }: { core: FateDominationCore; seatId: string; nameFor: (id: string) => string }) {
    const { t } = useTranslation('game-fate-domination');
    const player = core.players[seatId];
    const hunters = Object.values(core.players).filter(item => item.masterId === 'm_kariya' && !item.eliminated && item.nemesisPlayerId === seatId);
    const collapseActive = player?.masterId === 'm_kariya' && Boolean(player.collapseActive);
    if (!hunters.length && !collapseActive) return null;
    return <span className="fd-sakura-status fd-kariya-status" role="status">
        {hunters.map(hunter => {
            const label = t('ui.board.nemesisStatus', { name: nameFor(hunter.id), target: nameFor(seatId) });
            return <span key={hunter.id} className="fd-orb black-mud" role="img" tabIndex={0} aria-label={label} title={label}>
                <OptimizedImage src="fate-domination/master-components/m_kariya/nemesis" alt=""/>
                <span className="fd-orb-tip" role="tooltip"><b>{label}</b></span>
            </span>;
        })}
        {collapseActive && <span className="fd-orb corrupted-grail" role="img" tabIndex={0} aria-label={t('ui.board.collapseActive')} title={t('ui.board.collapseActive')}>
            <OptimizedImage src="fate-domination/master-components/m_kariya/collapse" alt=""/>
            <span className="fd-orb-tip" role="tooltip"><b>{t('ui.board.collapseActive')}</b></span>
        </span>}
    </span>;
}

export function FateKariyaCollapseDraw({ core, seatId, onInspect }: { core: FateDominationCore; seatId: string; onInspect: (asset: string, name: string) => void }) {
    const { t } = useTranslation('game-fate-domination');
    const player = core.players[seatId];
    if (player?.masterId !== 'm_kariya' || !player.collapseDraw) return null;
    const card = player.collapseDraw;
    return <button type="button" className="fd-kariya-collapse-draw" onClick={() => onInspect(card.assetPath, card.name)} aria-label={t('ui.board.collapseRevealed', { card: card.name })} title={t('ui.board.collapseRevealed', { card: card.name })}>
        <OptimizedImage src={card.assetPath} alt={card.name}/>
    </button>;
}
