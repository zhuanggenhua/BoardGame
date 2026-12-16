import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { Flame } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { OptimizedImage } from '../../../components/common/media/OptimizedImage';
import type { FateDominationCore } from '../domain';

export function FateSeatStatusBadges({ core, seatId, nameFor }: { core: FateDominationCore; seatId: string; nameFor: (id: string) => string }) {
    const { t } = useTranslation('game-fate-domination');
    const [openTip, setOpenTip] = useState<string | null>(null);
    const root = useRef<HTMLSpanElement>(null);
    useEffect(() => {
        if (!openTip) return;
        const dismiss = (event: PointerEvent) => {
            if (!root.current?.contains(event.target as Node)) setOpenTip(null);
        };
        document.addEventListener('pointerdown', dismiss);
        return () => document.removeEventListener('pointerdown', dismiss);
    }, [openTip]);

    const player = core.players[seatId];
    if (!player) return null;

    const isSakura = player.masterId === 'm_sakura';
    const blackMud = isSakura && Boolean(player.blackMudActive);
    const grail = isSakura && Boolean(player.corruptedGrailActive);
    const hunters = Object.values(core.players).filter(item => item.masterId === 'm_kariya' && !item.eliminated && item.nemesisPlayerId === seatId);
    const collapseActive = player.masterId === 'm_kariya' && Boolean(player.collapseActive);
    const burnCount = player.burnMarkers ?? 0;

    if (!blackMud && !grail && !hunters.length && !collapseActive && burnCount <= 0) return null;

    const toggle = (key: string) => (event: MouseEvent) => {
        event.stopPropagation();
        setOpenTip(previous => previous === key ? null : key);
    };

    return <span ref={root} className="fd-sakura-status" role="status">
        {blackMud && <span className={`fd-orb black-mud${openTip === 'black-mud' ? ' is-tip-open' : ''}`} role="img" tabIndex={0} aria-label={t('ui.blackMud.active')} title={t('ui.blackMud.active')} onClick={toggle('black-mud')}>
            <OptimizedImage src="fate-domination/master-components/m_sakura/black-mud" alt=""/>
            <span className="fd-orb-tip" role="tooltip"><b>{t('ui.blackMud.active')}</b> {t(grail ? 'ui.blackMud.infinite' : 'ui.blackMud.rule')}</span>
        </span>}
        {grail && <span className={`fd-orb corrupted-grail${openTip === 'grail' ? ' is-tip-open' : ''}`} role="img" tabIndex={0} aria-label={t('ui.blackMud.grailActive')} title={t('ui.blackMud.grailActive')} onClick={toggle('grail')}>
            <OptimizedImage src="fate-domination/master-components/m_sakura/corrupted-grail" alt=""/>
            <span className="fd-orb-tip" role="tooltip"><b>{t('ui.blackMud.grailActive')}</b> {t('ui.blackMud.infinite')}</span>
        </span>}
        {hunters.map(hunter => {
            const key = `nemesis:${hunter.id}`;
            const label = t('ui.board.nemesisStatus', { name: nameFor(hunter.id), target: nameFor(seatId) });
            return <span key={hunter.id} className={`fd-orb black-mud${openTip === key ? ' is-tip-open' : ''}`} role="img" tabIndex={0} aria-label={label} title={label} onClick={toggle(key)}>
                <OptimizedImage src="fate-domination/master-components/m_kariya/nemesis" alt=""/>
                <span className="fd-orb-tip" role="tooltip"><b>{label}</b></span>
            </span>;
        })}
        {collapseActive && <span className={`fd-orb corrupted-grail${openTip === 'collapse' ? ' is-tip-open' : ''}`} role="img" tabIndex={0} aria-label={t('ui.board.collapseActive')} title={t('ui.board.collapseActive')} onClick={toggle('collapse')}>
            <OptimizedImage src="fate-domination/master-components/m_kariya/collapse" alt=""/>
            <span className="fd-orb-tip" role="tooltip"><b>{t('ui.board.collapseActive')}</b></span>
        </span>}
        {burnCount > 0 && <span className={`fd-orb is-burn${openTip === 'burn' ? ' is-tip-open' : ''}`} role="img" tabIndex={0} aria-label={t('ui.playerRail.burn', { count: burnCount })} title={t('ui.playerRail.burn', { count: burnCount })} onClick={toggle('burn')}>
            <Flame size={14} aria-hidden="true"/>
            <em className="fd-orb-count">{burnCount}</em>
            <span className="fd-orb-tip" role="tooltip"><b>{t('ui.playerRail.burn', { count: burnCount })}</b></span>
        </span>}
    </span>;
}
