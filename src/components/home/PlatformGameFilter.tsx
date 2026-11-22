import { useLayoutEffect, useRef, useState } from 'react';
import { Filter, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { Category } from '../layout/CategoryPills';
import { GAME_CATEGORIES, GAME_MODES, type GameMode } from '../../shared/gameCategories';
import { showModalDialog } from '../../lib/showModalDialog';
import { useDocumentScrollLock } from '../../hooks/ui/useDocumentScrollLock';

type PlayerCount = number | null;

export function PlatformGameFilter({ category, mode, count, onApply }: { category: Category; mode: GameMode | ''; count: PlayerCount; onApply: (category: Category, mode: GameMode | '', count: PlayerCount) => void }) {
    const { t: tCommon } = useTranslation('common');
    const { t } = useTranslation('lobby');
    const dialog = useRef<HTMLDialogElement>(null);
    const [draftCategory, setDraftCategory] = useState<Category>(category);
    const [open, setOpen] = useState(false);
    const [draftMode, setDraftMode] = useState(mode);
    const [draftCount, setDraftCount] = useState<PlayerCount>(null);
    useDocumentScrollLock(open);
    useLayoutEffect(() => {
        const node = dialog.current;
        if (!node) return;
        if (open && !node.open) showModalDialog(node);
        else if (!open && node.open) node.close();
    }, [open]);
    const begin = () => { setDraftCategory(category); setDraftMode(mode); setDraftCount(count); setOpen(true); };
    return <>
        <button type="button" className="platform-filter-trigger" aria-label={t('platform.gameFilter.open')} aria-haspopup="dialog" aria-expanded={open} data-active={Boolean(mode || count)} onClick={begin}><Filter size={20} aria-hidden="true" /></button>
        <dialog ref={dialog} className="platform-filter-drawer" aria-label={t('platform.gameFilter.dialogLabel')} onCancel={event => { event.preventDefault(); setOpen(false); }} onClick={event => { if (event.target === event.currentTarget) setOpen(false); }}>
            <header><h2>{t('platform.gameFilter.title')}</h2><button type="button" aria-label={t('platform.gameFilter.close')} onClick={() => setOpen(false)}><X size={20} /></button></header>
            <div className="platform-filter-body">
                <section><h3>{t('platform.gameFilter.category')}</h3><div className="platform-filter-modes" aria-label={t('platform.gameFilter.category')}>{GAME_CATEGORIES.map(([id, label]) => <button key={id} type="button" aria-pressed={draftCategory === id} onClick={() => setDraftCategory(draftCategory === id ? 'All' : id)}>{tCommon(`category.${id}`, { defaultValue: label })}</button>)}</div></section>
                <section><h3>{t('platform.gameFilter.mode')}</h3><div className="platform-filter-modes">{GAME_MODES.map(([id, label]) => <button key={id} type="button" aria-pressed={draftMode === id} onClick={() => setDraftMode(draftMode === id ? '' : id)}>{t(`platform.gameModes.${id}`, { defaultValue: label })}</button>)}</div></section>
                <section><h3>{t('platform.gameFilter.players')}</h3><div className="platform-filter-counts" aria-label={t('platform.gameFilter.playersAria')}>{Array.from({ length: 12 }, (_, i) => i + 1).map(count => <button type="button" key={count} aria-label={t(count === 1 ? 'platform.gameFilter.playerCountOne' : 'platform.gameFilter.playerCountMany', { count })} aria-pressed={draftCount === count} onClick={() => setDraftCount(draftCount === count ? null : count)}>{count}</button>)}</div></section>
            </div>
            <footer><button type="button" onClick={() => { setDraftCategory('All'); setDraftMode(''); setDraftCount(null); }}>{t('platform.gameFilter.clear')}</button><button type="button" onClick={() => { onApply(draftCategory, draftMode, draftCount); setOpen(false); }}>{t('platform.gameFilter.apply')}</button></footer>
        </dialog>
    </>;
}
