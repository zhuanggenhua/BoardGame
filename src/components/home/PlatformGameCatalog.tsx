import { useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useMobileViewport } from '../../hooks/ui/useMobileViewport';
import { resolveGameDisplayName } from '../lobby/gameDetailsContent';
import { PlatformGameCard, type PlatformCatalogGame } from './PlatformGameCard';
import type { LobbyGamePlayerCounts } from '../../hooks/useLobbyStats';
import './platform-catalog.css';

export type { PlatformCatalogGame } from './PlatformGameCard';
interface PlatformGameCatalogProps {
    heading?: ReactNode;
    query?: string;
    onQueryChange?: (query: string) => void;
    showSearch?: boolean;
    filters?: ReactNode;
    filterPanel?: ReactNode;
    beforeGames?: ReactNode;
    games: readonly PlatformCatalogGame[];
    favoriteIds: ReadonlySet<string>;
    mode: 'discover' | 'library';
    onOpen: (id: string) => void;
    onQuickJump?: (id: string) => void;
    onFavorite: (id: string, next: boolean) => void;
    favoritePending?: boolean;
    onIntent?: (id: string) => void;
    playerCountsByGame?: Readonly<Record<string, LobbyGamePlayerCounts>>;
    hasPlayerCounts?: boolean;
    likeCounts?: Record<string, number>;
    likedIds?: ReadonlySet<string>;
    onLike?: (id: string, liked: boolean) => void;
}

/** Registry-backed cards. Collection data and room navigation remain caller-owned. */
export function PlatformGameCatalog({ heading, filters, filterPanel, beforeGames, games, favoriteIds, mode, onOpen, onQuickJump, onFavorite, onIntent, playerCountsByGame, hasPlayerCounts = false, favoritePending = false, query: controlledQuery, onQueryChange, showSearch = true, likeCounts, likedIds, onLike }: PlatformGameCatalogProps) {
    const { t } = useTranslation(['lobby', 'common']);
    const mobile = useMobileViewport();
    const [queries, setQueries] = useState({ discover: '', library: '' });
    const query = controlledQuery ?? queries[mode];
    const setQuery = (value: string) => onQueryChange ? onQueryChange(value) : setQueries(current => ({ ...current, [mode]: value }));
    const [sort, setSort] = useState('default');
    const visibleGames = useMemo(() => {
        const matching = games.filter(game => (mode !== 'library' || favoriteIds.has(game.id))
            && resolveGameDisplayName(game, t).toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
        return mode === 'library' && sort === 'name' ? [...matching].sort((a, b) => resolveGameDisplayName(a, t).localeCompare(resolveGameDisplayName(b, t))) : matching;
    }, [games, favoriteIds, mode, query, sort, t]);
    return <section className={`platform-catalog platform-catalog--${mode}`}>
        {beforeGames}
        <div className="platform-catalog-header">
        {mode === 'library' ? <h1 className="platform-catalog-title">{t('platform.myGames', { defaultValue: '我的游戏' })} <small>· {visibleGames.length}</small></h1> : heading && <h1 className="platform-catalog-title">{heading}</h1>}
        {filters && <div className="platform-catalog-filters">{filters}</div>}
        <div className="platform-catalog-tools">
            {showSearch && <label>
                <span className="sr-only">{t('platform.search', { defaultValue: '搜索游戏' })}</span>
                <input type="search" value={query} placeholder={t('platform.search', { defaultValue: '搜索游戏' })}
                    onChange={event => setQuery(event.target.value)} />
            </label>}
            {mode === 'library' && <select value={sort} aria-label={t('platform.sort', { defaultValue: '排序' })} onChange={event => setSort(event.target.value)}>
                <option value="default">{mobile ? t('platform.defaultOrderShort', {defaultValue:'默认'}) : t('platform.defaultOrder', { defaultValue: '默认顺序' })}</option>
                <option value="name">{mobile ? t('platform.gameNameShort', {defaultValue:'名称'}) : t('platform.gameName', { defaultValue: '游戏名称' })}</option>
            </select>}
        </div>
        </div>
        {filterPanel}
        <div className="platform-game-grid">
            {visibleGames.map(game => <PlatformGameCard key={game.id} game={game} mode={mode}
                favorite={favoriteIds.has(game.id)} favoritePending={favoritePending}
                onOpen={onOpen} onQuickJump={onQuickJump} onFavorite={onFavorite} onIntent={onIntent}
                likeCount={likeCounts?.[game.id] ?? 0} liked={likedIds?.has(game.id)} onLike={onLike}
                playerCounts={playerCountsByGame?.[game.id.toLowerCase()]} hasPlayerCounts={hasPlayerCounts} />)}
        </div>
        {!visibleGames.length && <p className="platform-catalog-empty" role="status">{t(query || mode === 'discover' ? 'platform.noSearchResults' : 'platform.emptyLibrary', {
            defaultValue: query || mode === 'discover' ? '没有找到匹配的游戏' : '还没有收藏游戏，去发现页点星标添加',
        })}</p>}
    </section>;
}
