import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { PlatformGameFilter } from './PlatformGameFilter';
import type { GameConfig } from '../../config/games.config';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { UserMenu } from '../social/UserMenu';
import { CategoryPills, type Category } from '../layout/CategoryPills';
import { type GameMode } from '../../shared/gameCategories';
import { PlatformNavigation } from './PlatformNavigation';
import { PlatformGameCatalog, type PlatformCatalogGame } from './PlatformGameCatalog';
import { PlatformUploadWorkspace } from './PlatformUploadWorkspace';
import { PlatformProfile } from './PlatformProfile';
import { PlatformLibraryNews } from './PlatformLibraryNews';
import { PlatformExternalCover } from './PlatformExternalCover';
import { useMobileViewport } from '../../hooks/ui/useMobileViewport';
import { useGameLibrary } from './useGameLibrary';
import { resolveGameDisplayName } from '../lobby/gameDetailsContent';
import { getExternalPlayTotals, listExternalGames, recordExternalDiscoveryView } from '../../api/external-games';
import { getSessionStorage, readSessionStorageItem, writeSessionStorageItem } from '../../lib/browserStorage';
import { isSandboxedWebGame, parseExternalUrl, resolveExternalEmbed } from '../../shared/externalGames';
import { getGameLikes, setGameLike } from '../../api/game-likes';
import { sortDiscoveryGames } from './sortDiscoveryGames';
import type { LobbyGamePlayerCounts } from '../../hooks/useLobbyStats';
import './platform-home.css';
import './platform-motion.css';
import './platform-secondary-dialogs.css';

type HomeSection = 'discover' | 'library' | 'upload' | 'profile';
interface PlatformHomeSurfaceProps {
    brand: ReactNode;
    utility: ReactNode;
    mobileUtility?: (close: () => void, included?: ReadonlySet<string>) => ReactNode;
    games: readonly GameConfig[];
    allGames: readonly GameConfig[];
    category: Category;
    onCategory: (category: Category) => void;
    onOpenGame: (id: string) => void;
    onOpenLibraryGame: (id: string) => void;
    onLibraryHome: () => void;
    libraryDetails?: ReactNode;
    onGameIntent: (id: string) => void;
    onLogin: () => void;
    onRegister: () => void;
    onLogout: () => void;
    activeMatch: ReactNode;
    playerCountsByGame?: Readonly<Record<string, LobbyGamePlayerCounts>>;
    hasPlayerCounts?: boolean;
    durationByGameId?: Readonly<Record<string, number>>;
}

/** The platform's view composition; game rules and room operations stay outside this owner. */
export function PlatformHomeSurface({ brand, utility, mobileUtility, games, allGames, category, onCategory, onOpenGame, onOpenLibraryGame, onLibraryHome, libraryDetails, onGameIntent, onLogin, onRegister, onLogout, activeMatch, playerCountsByGame, hasPlayerCounts = false, durationByGameId = {} }: PlatformHomeSurfaceProps) {
    const { t } = useTranslation(['lobby', 'auth']);
    const [gameMode, setGameMode] = useState<GameMode | ''>('');
    const [playerFilter, setPlayerFilter] = useState<number | null>(null);
    const [pendingLikes, setPendingLikes] = useState<Set<string>>(() => new Set());
    const { user, token } = useAuth();
    const queryClient = useQueryClient();
    const likes = useQuery({ queryKey: ['game-likes', user?.id ?? null], queryFn: () => getGameLikes(token), staleTime: 30_000 });
    const externalPlayTotals = useQuery({ queryKey: ['external-play-totals'], queryFn: getExternalPlayTotals, staleTime: 30_000 });
    const navigate = useNavigate();
    const location = useLocation();
    const toast = useToast();
    const [searchParams, setSearchParams] = useSearchParams();
    const mainRef = useRef<HTMLElement>(null);
    const requestedSection = searchParams.get('section');
    const section: HomeSection = requestedSection === 'library' || requestedSection === 'upload' || requestedSection === 'profile'
        ? requestedSection : 'discover';
    useLayoutEffect(() => {
        mainRef.current?.scrollTo({ top: 0, behavior: 'instant' });
        window.scrollTo({ top: 0, behavior: 'instant' });
    }, [section]);
    const setSection = (next: HomeSection) => setSearchParams(current => {
        const updated = new URLSearchParams(current);
        updated.delete('libraryGame');
        updated.delete('game');
        if (next === 'discover') updated.delete('section'); else updated.set('section', next);
        return updated;
    });
    const library = useGameLibrary();
    const external = useQuery({ queryKey: ['external-games'], queryFn: listExternalGames, staleTime: 30_000 });
    const mobile = useMobileViewport();
    const libraryQuery = searchParams.get('libraryQuery') ?? '';
    const discoverQuery = searchParams.get('search') ?? '';
    const setQuery = (key: 'libraryQuery' | 'search', value: string) => setSearchParams(current => {
        const updated = new URLSearchParams(current);
        if (value) updated.set(key, value); else updated.delete(key);
        return updated;
    }, { replace: true });
    const setLibraryQuery = (value: string) => setQuery('libraryQuery', value);
    const favoriteIds = useMemo(() => new Set(library.gameIds), [library.gameIds]);
    const externalGames = external.data?.items ?? [];
    const externalCards: PlatformCatalogGame[] = externalGames.map(game => {
        const embed = typeof window !== 'undefined' ? resolveExternalEmbed(game, window.location.origin, window.location.protocol) : null;
        let quickJumpUrl: string | undefined;
        if (!isSandboxedWebGame(game) && (game.directLink || (embed && !embed.canEmbed))) {
            try { quickJumpUrl = parseExternalUrl(game.url).href; } catch { quickJumpUrl = undefined; }
        }
        const playersKey = game.minPlayers != null
            ? (game.maxPlayers != null && game.maxPlayers !== game.minPlayers
                ? `${game.minPlayers}-${game.maxPlayers} ${t('common:game_details.people')}`
                : `${game.minPlayers} ${t('common:game_details.people')}`)
            : undefined;
        return {
            id: game.gameId, titleKey: game.name, descriptionKey: game.description, category: game.category, gameMode: game.gameMode, preferredOrientation: game.preferredOrientation, minPlayers: game.minPlayers, maxPlayers: game.maxPlayers,
            ...(playersKey ? { playersKey } : {}),
            quickJumpUrl, external: true,
            thumbnail: <PlatformExternalCover name={game.name} coverUrl={game.coverUrl} />,
        };
    });
    const favorites = allGames.filter(game => favoriteIds.has(game.id));
    const allCards = [...allGames, ...externalCards];
    const filteredFavorites = allCards.filter(game => favoriteIds.has(game.id) && resolveGameDisplayName(game, t).toLocaleLowerCase().includes(libraryQuery.trim().toLocaleLowerCase()));
    const visibleExternalCards = externalCards.filter(card => category === 'All' || card.category === category);
    // 新作有独立的基础曝光位；更新不会重置发布日期和浏览数。
    const newGames = externalGames.filter(game => game.createdAt && external.dataUpdatedAt - Date.parse(game.createdAt) < 30 * 86400_000)
        .sort((a, b) => (a.discoveryViews ?? 0) - (b.discoveryViews ?? 0) || Date.parse(b.createdAt!) - Date.parse(a.createdAt!))
        .map(game => visibleExternalCards.find(card => card.id === game.gameId)).filter((card): card is PlatformCatalogGame => Boolean(card)).slice(0, 3);
    const featuredIds = new Set(newGames.map(game => game.id));
    const discoveryCards: PlatformCatalogGame[] = [
        ...games,
        ...newGames,
        ...visibleExternalCards.filter(game => !featuredIds.has(game.id)),
    ];
    const durations = { ...durationByGameId };
    for (const [gameId, milliseconds] of Object.entries(externalPlayTotals.data?.millisecondsByGameId ?? {})) {
        const id = gameId.toLowerCase();
        durations[id] = (durations[id] ?? 0) + milliseconds;
    }
    const modeCards = sortDiscoveryGames(discoveryCards, durations, likes.data?.counts ?? {}).filter(game => (!gameMode || game.gameMode === gameMode || game.tags?.includes(`mode-${gameMode}`))
        && (!playerFilter || (game.playerOptions ? game.playerOptions.includes(playerFilter) : game.minPlayers != null && game.maxPlayers != null && game.minPlayers <= playerFilter && playerFilter <= game.maxPlayers)));
    const recordDiscoveryView = (id: string, fromLibrary = false) => {
        const seenKey = `bg-discovery-view:${user?.id}:${id}`;
        if (!fromLibrary && token && externalGames.some(game => game.gameId === id) && !readSessionStorageItem(seenKey)) {
            writeSessionStorageItem(seenKey, '1');
            void recordExternalDiscoveryView(token, id).catch(() => getSessionStorage()?.removeItem(seenKey));
        }
    };
    const openGame = (id: string, fromLibrary = false) => {
        recordDiscoveryView(id, fromLibrary);
        if (fromLibrary) onOpenLibraryGame(id); else onOpenGame(id);
    };
    useEffect(() => {
        if (external.isPending) return;
        const raw = readSessionStorageItem('bg-external-return');
        if (!raw) return;
        try {
            const previous = JSON.parse(raw) as { url?: unknown; scroll?: unknown };
            if (previous.url === location.pathname + location.search && typeof previous.scroll === 'number') {
                window.requestAnimationFrame(() => {
                    const target = mainRef.current && mainRef.current.scrollHeight > mainRef.current.clientHeight
                        ? mainRef.current : window;
                    target.scrollTo({ top: previous.scroll as number, behavior: 'instant' });
                });
                getSessionStorage()?.removeItem('bg-external-return');
            }
        } catch { /* 列表仍可浏览；只放弃不可用的本次滚动位置。 */ }
    }, [external.isPending, location.pathname, location.search]);
    const currentScrollY = () => (
        mainRef.current && mainRef.current.scrollHeight > mainRef.current.clientHeight
            ? mainRef.current.scrollTop : window.scrollY
    );
    const navigation = (mobile ? ['discover', 'library'] : ['discover', 'library', 'upload', 'profile']).map(id => ({ id, label: id === 'profile' ? t('auth:menu.profile') : t(`platform.${id}`) }));
    return <div className="platform-home">
        <header className="platform-home-header">
            <div className="platform-home-brand">{brand}</div>
            <PlatformNavigation items={navigation} selected={section} onSelect={id => setSection(id as HomeSection)}
                menuLabel={t('platform.menu')} closeLabel={t('platform.closeMenu')} utility={utility} mobileUtility={mobileUtility}
                drawerContent={close => <>{(['upload', 'profile'] as const).map(id => <button key={id} type="button" className="platform-secondary-entry" onClick={() => {
                    setSection(id);
                    close();
                }}>{id === 'profile' ? t('auth:menu.profile') : t(`platform.${id}`)}</button>)}</>}
                account={<div className="platform-home-account">
                {user ? <UserMenu variant="platform" onLogout={onLogout} /> : <>
                    <button type="button" onClick={onLogin}>{t('auth:menu.login')}</button>
                    <button type="button" onClick={onRegister}>{t('auth:menu.register')}</button>
                </>}
                </div>}
            />
        </header>
        <main ref={mainRef} className={`platform-home-main platform-home-main--${section}`}>
            {section === 'discover' || section === 'library' ? <>
                {section === 'library' && <aside className="platform-library-sidebar">
                    <button type="button" className="platform-library-home" onClick={onLibraryHome}>{t('platform.libraryHome', {defaultValue:'收藏库主页'})}</button>
                    <label className="platform-library-search"><span className="sr-only">{t('platform.search', {defaultValue:'搜索游戏'})}</span><input type="search" value={libraryQuery} placeholder={t('platform.search', {defaultValue:'搜索游戏'})} onChange={event => setLibraryQuery(event.target.value)}/></label>
                    <div className="platform-library-list">
                    {filteredFavorites.map(game => <button type="button" key={game.id} aria-current={searchParams.get('libraryGame') === game.id ? 'page' : undefined} onClick={() => openGame(game.id, true)}>
                        <span className="platform-library-thumb">{game.thumbnail}</span><strong>{resolveGameDisplayName(game, t)}</strong>
                    </button>)}
                    </div>
                </aside>}
                <div className={`platform-home-directory${section === 'library' && libraryDetails && !mobile ? ' is-detail' : ''}`}>
                  {section === 'library' && libraryDetails}
                  <div hidden={section === 'library' && Boolean(libraryDetails) && !mobile}>
                    {library.error && <p role="alert">{t('platform.librarySyncError')} <button type="button" onClick={() => void library.retry()}>{t('platform.retry')}</button></p>}
                    {external.isError && <p role="alert">{t('platform.externalGamePage.directoryLoadFailed')} <button type="button" onClick={() => void external.refetch()}>{t('platform.retry')}</button></p>}
                    {likes.isError && <p role="alert">{t('externalLeaderboard.likesFailed')} <button type="button" onClick={() => void likes.refetch()}>{t('platform.retry')}</button></p>}
                    {section === 'library' && library.isLoading ? <p role="status">{t('platform.loadingLibrary')}</p> : <PlatformGameCatalog
                        heading={t(`platform.${section}`)}
                        query={section === 'library' ? libraryQuery : discoverQuery}
                        onQueryChange={section === 'library' ? setLibraryQuery : value => setQuery('search', value)}
                        showSearch={section !== 'library' || mobile}
                        beforeGames={section === 'library' ? <PlatformLibraryNews games={favorites} /> : undefined}
                        filters={section === 'discover' ? <><CategoryPills variant="platform" activeCategory={category} onSelect={onCategory} /><PlatformGameFilter category={category} mode={gameMode} count={playerFilter} onApply={(nextCategory, mode, count) => { onCategory(nextCategory); setGameMode(mode); setPlayerFilter(count); }} /></> : undefined}
                        games={section === 'library' ? allCards : modeCards} mode={section} favoriteIds={favoriteIds} favoritePending={library.isSaving}
                        likeCounts={likes.data?.counts} likedIds={new Set(likes.data?.liked ?? [])} onLike={likes.data ? (id, liked) => {
                            if (!token) { onLogin(); return; }
                            if (pendingLikes.has(id)) return;
                            setPendingLikes(current => new Set(current).add(id));
                            void setGameLike(token, id, liked).then(() => queryClient.invalidateQueries({ queryKey: ['game-likes'] })).catch(error => toast.error(error instanceof Error ? error.message : '点赞失败')).finally(() => setPendingLikes(current => { const next = new Set(current); next.delete(id); return next; }));
                        } : undefined}
                        playerCountsByGame={playerCountsByGame} hasPlayerCounts={hasPlayerCounts}
                        onOpen={id => openGame(id, section === 'library')} onQuickJump={id => recordDiscoveryView(id, section === 'library')} onIntent={id => { if (!externalGames.some(game => game.gameId === id)) onGameIntent(id); }} onFavorite={(gameId, favorite) => {
                            void library.setFavorite({ gameId, favorite }).catch(error => toast.error(error instanceof Error ? error.message : t('platform.favoriteError')));
                        }} />}
                  </div>
                </div>
            </> : section === 'upload' ? <PlatformUploadWorkspace onLogin={onLogin} submissionId={searchParams.get('submission') ?? undefined}
                onSelectSubmission={id => { setSearchParams(current => { const next = new URLSearchParams(current); if (id) next.set('submission', id); else next.delete('submission'); return next; }, { replace: true }); }} onBack={searchParams.get('fromProfile') ? () => {
                setSearchParams(current => { const next = new URLSearchParams(current); next.set('section', 'profile'); next.set('tab', 'submissions'); next.delete('submission'); next.delete('fromProfile'); return next; });
            } : undefined} />
                : <PlatformProfile favoriteCount={allCards.filter(game => favoriteIds.has(game.id)).length} onLogin={onLogin} tab={searchParams.get('tab') ?? 'overview'}
                    submissionFilter={searchParams.get('submissionFilter') ?? 'all'}
                    onSubmissionFilterChange={filter => setSearchParams(current => { const next = new URLSearchParams(current); if (filter === 'all') next.delete('submissionFilter'); else next.set('submissionFilter', filter); return next; }, { replace: true })}
                    onTabChange={tab => setSearchParams(current => { const next = new URLSearchParams(current); next.set('tab', tab); next.delete('claimGame'); return next; })}
                    onOpenSubmission={submissionId => {
                        writeSessionStorageItem('bg-submission-return', JSON.stringify({ userId: user?.id, filter: searchParams.get('submissionFilter') ?? 'all', scroll: currentScrollY() }));
                        setSearchParams(current => { const next = new URLSearchParams(current); next.set('section', 'upload'); next.set('fromProfile', '1'); if (submissionId) next.set('submission', submissionId); else next.delete('submission'); return next; });
                    }}
                    onOpenGame={(id, preview) => {
                        if (preview) {
                            writeSessionStorageItem('bg-external-return', JSON.stringify({ url: location.pathname + location.search, scroll: currentScrollY() }));
                            navigate(`/external/${encodeURIComponent(id)}?preview=1&from=${encodeURIComponent(location.pathname + location.search)}`);
                            return;
                        }
                        onOpenGame(id);
                    }} />}
        </main>
        {activeMatch && <div className="platform-active-match" data-testid="home-active-match-banner">{activeMatch}</div>}
    </div>;
}
