import { useQueries } from '@tanstack/react-query';
import { motion, useReducedMotion } from 'framer-motion';
import { useEffect, useId, useRef, useState } from 'react';
import { PLATFORM_EASE } from '../common/ui/motion';
import { useTranslation } from 'react-i18next';
import { ArrowRight, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, X } from 'lucide-react';
import type { GameConfig } from '../../config/games.config';
import { getGameChangelogs } from '../../api/game-changelogs';
import { resolveGameDisplayName } from '../lobby/gameDetailsContent';
import { useMobileViewport } from '../../hooks/ui/useMobileViewport';
import { useDocumentScrollLock } from '../../hooks/ui/useDocumentScrollLock';
import { GameChangelogContent } from '../lobby/GameChangelogContent';
import { showModalDialog } from '../../lib/showModalDialog';

function extractNewsSummary(content: string): string {
    if (!content.includes('\n') && content.trim().length <= 24) return '';
    const lines = content
        .split('\n')
        .map(line => line.replace(/^#+\s*/, '').replace(/^[-*]\s*/, '').replace(/[`*_~]/g, '').trim())
        .filter(Boolean);
    return lines.join(' ');
}

/** Published collection updates use cover cards; full patch notes open on demand. */
export function PlatformLibraryNews({ games }: { games: readonly GameConfig[] }) {
    const { t, i18n } = useTranslation('lobby');
    const mobile = useMobileViewport();
    const reduced = useReducedMotion();
    const [expandedOverride, setExpanded] = useState<boolean | null>(null);
    const expanded = expandedOverride ?? !mobile;
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const contentId = useId();
    const track = useRef<HTMLDivElement>(null);
    const dialog = useRef<HTMLDialogElement>(null);
    const results = useQueries({ queries: games.map(game => ({
        queryKey: ['game-changelogs', game.id],
        queryFn: ({ signal }: { signal: AbortSignal }) => getGameChangelogs(game.id, signal),
        staleTime: 60_000,
        retry: 1,
    })) });
    const allItems = results.flatMap((result, index) => (result.data ?? []).map(item => ({ ...item, game: games[index] })))
        .sort((a, b) => Date.parse(b.publishedAt || b.updatedAt || b.createdAt) - Date.parse(a.publishedAt || a.updatedAt || a.createdAt));
    // Library home is a summary, not a second full changelog history.
    const seenGames = new Set<string>();
    const items = allItems.filter(item => {
        if (seenGames.has(item.game.id)) return false;
        seenGames.add(item.game.id);
        return true;
    });
    const pendingNames = results.flatMap((result, index) => result.isPending ? [resolveGameDisplayName(games[index], t)] : []).join('、');
    const failedNames = results.flatMap((result, index) => result.isError ? [resolveGameDisplayName(games[index], t)] : []).join('、');
    const selected = allItems.find(item => `${item.game.id}:${item.id}` === selectedId);
    useDocumentScrollLock(Boolean(selected));
    useEffect(() => {
        const node = dialog.current;
        return () => { if (node?.open) node.close(); };
    }, []);
    useEffect(() => {
        if (selected && dialog.current && !dialog.current.open) showModalDialog(dialog.current);
        if (!selected && dialog.current?.open) dialog.current.close();
    }, [selected]);
    const shift = (direction: number) => {
        const node = track.current;
        if (!node) return;
        const distance = (node.firstElementChild?.getBoundingClientRect().width ?? node.clientWidth) + 14;
        const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        node.scrollBy({ left: distance * direction, behavior: reduced ? 'auto' : 'smooth' });
    };
    if (!games.length) return null;
    const newsLabel = t('platform.libraryNews', { defaultValue: '收藏游戏动态' });
    return <section className="platform-library-news">
        <div className="platform-library-news-heading">
            <div className="platform-library-news-title-group">
                <h2>{newsLabel}</h2>
                {items.length > 0 && (
                    <span className="platform-library-news-badge">
                        {t('platform.newsLatestBadge', { count: items.length, defaultValue: `最新更新 ${items.length}` })}
                    </span>
                )}
            </div>
            <div className="platform-library-news-controls">
                {expanded && items.length > 1 && <nav aria-label={t('platform.newsNavigation', { defaultValue: '切换动态' })}>
                    <button type="button" className="platform-ui-btn platform-ui-btn--surface platform-ui-close" aria-label={t('platform.previousNews', { defaultValue: '上一条动态' })} onClick={() => shift(-1)}><ChevronLeft size={16}/></button>
                    <button type="button" className="platform-ui-btn platform-ui-btn--surface platform-ui-close" aria-label={t('platform.nextNews', { defaultValue: '下一条动态' })} onClick={() => shift(1)}><ChevronRight size={16}/></button>
                </nav>}
                <button
                    type="button"
                    className="platform-ui-btn platform-ui-btn--surface platform-library-news-toggle"
                    aria-label={newsLabel}
                    aria-expanded={expanded}
                    aria-controls={`${contentId}-track`}
                    onClick={() => setExpanded(!expanded)}
                >
                    <span>
                        {expanded
                            ? t('platform.details.collapse', { defaultValue: '收起' })
                            : t('platform.details.expand', { defaultValue: '展开' })}
                    </span>
                    {expanded ? <ChevronUp size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
                </button>
            </div>
        </div>
        {expanded && <motion.div
            className="platform-library-news-body"
            initial={reduced ? false : { opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reduced ? 0.01 : 0.2, ease: PLATFORM_EASE }}
        >
            {pendingNames && <p role="status">{t('platform.newsLoadingGames', { games: pendingNames, defaultValue: `正在加载：${pendingNames}` })}</p>}
            {failedNames && <p role="alert">{t('platform.newsFailedGames', { games: failedNames, defaultValue: `未能加载动态：${failedNames}` })} <button type="button" className="platform-ui-btn platform-ui-btn--surface" onClick={() => {
                for (const result of results) if (result.isError) void result.refetch();
            }}>{t('platform.retry', { defaultValue: '重试' })}</button></p>}
            {!items.length && results.every(result => result.isSuccess) && <p className="platform-library-news-empty">{t('leaderboard.changelogEmpty')}</p>}
            <div id={`${contentId}-track`} ref={track} className="platform-library-news-track" aria-label={newsLabel}>
                {items.map(item => {
                    const gameName = resolveGameDisplayName(item.game, t);
                    const showGamePill = !item.title.toLocaleLowerCase().includes(gameName.toLocaleLowerCase());
                    const summary = extractNewsSummary(item.content);
                    return (
                        <button type="button" className="platform-library-news-card" key={`${item.game.id}:${item.id}`} onClick={() => setSelectedId(`${item.game.id}:${item.id}`)}>
                            <span className="platform-library-news-art" aria-hidden="true">
                                {item.game.thumbnail}
                                {showGamePill && <em className="platform-library-news-game-badge">{gameName}</em>}
                            </span>
                            <span className="platform-library-news-caption">
                                <strong>{item.title}</strong>
                                {summary ? <p className="platform-library-news-summary">{summary}</p> : null}
                                <small className="platform-library-news-foot">
                                    <time dateTime={item.publishedAt || item.updatedAt || item.createdAt}>{new Date(item.publishedAt || item.updatedAt || item.createdAt).toLocaleDateString(i18n.language)}</time>
                                    <em className="platform-library-news-more">
                                        {t('platform.viewNewsDetails', { defaultValue: '查看详情' })}
                                        <ArrowRight size={12} aria-hidden="true" />
                                    </em>
                                </small>
                            </span>
                        </button>
                    );
                })}
            </div>
        </motion.div>}
        <dialog aria-labelledby={`${contentId}-title`} ref={dialog} className="platform-news-dialog" onCancel={() => setSelectedId(null)} onClose={() => setSelectedId(null)} onClick={event => { if (event.target === event.currentTarget) { dialog.current?.close(); setSelectedId(null); } }}>
            {selected && <div className="platform-news-dialog-panel">
                <header><div>{!selected.title.toLocaleLowerCase().includes(resolveGameDisplayName(selected.game, t).toLocaleLowerCase()) && <small>{resolveGameDisplayName(selected.game, t)}</small>}<h2 id={`${contentId}-title`}>{selected.title}</h2></div><button type="button" className="platform-ui-btn platform-ui-btn--surface platform-ui-close" aria-label={t('platform.closeNews', { defaultValue: '关闭动态详情' })} onClick={() => { dialog.current?.close(); setSelectedId(null); }}><X size={22}/></button></header>
                <div className="platform-news-dialog-content"><GameChangelogContent content={selected.content}/></div>
            </div>}
        </dialog>
    </section>;
}
