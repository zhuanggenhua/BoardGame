import { useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { ExternalLink, Star, ThumbsUp } from 'lucide-react';
import { PLATFORM_POP_SPRING } from '../common/ui/motion';
import type { GameConfig } from '../../config/games.config';
import { useCoarsePointer } from '../../hooks/ui/useCoarsePointer';
import { useMobileViewport } from '../../hooks/ui/useMobileViewport';
import { resolveGameDescription, resolveGameDisplayName } from '../lobby/gameDetailsContent';
import { ImplementationStatusRibbon } from '../game/framework/ImplementationStatusRibbon';
import type { LobbyGamePlayerCounts } from '../../hooks/useLobbyStats';
import { isExternalGameId } from '../../shared/externalGames';
import { GAME_CATEGORY_LABELS } from '../../shared/gameCategories';
import { canOpenExternalBrowser, openExternalBrowser } from '../../lib/mobile/externalBrowser';

const EMPTY_PLAYER_COUNTS: LobbyGamePlayerCounts = { online: 0, waiting: 0 };

export type PlatformCatalogGame = Pick<GameConfig, 'id' | 'titleKey' | 'descriptionKey' | 'thumbnail' | 'statusTag'>
    & Partial<Pick<GameConfig, 'playersKey' | 'tags' | 'playerOptions' | 'preferredOrientation'>> & { category?: string; gameMode?: import('../../shared/gameCategories').GameMode; minPlayers?: number; maxPlayers?: number; quickJumpUrl?: string; external?: boolean };

interface PlatformGameCardProps {
    game: PlatformCatalogGame;
    mode: 'discover' | 'library';
    favorite: boolean;
    favoritePending: boolean;
    onOpen: (id: string) => void;
    onQuickJump?: (id: string) => void;
    onFavorite: (id: string, next: boolean) => void;
    onIntent?: (id: string) => void;
    playerCounts?: LobbyGamePlayerCounts;
    hasPlayerCounts?: boolean;
    likeCount?: number;
    liked?: boolean;
    onLike?: (id: string, liked: boolean) => void;
}

/** Compact rest card. Fine-pointer hover lifts the card and reveals title and information over the art. */
export function PlatformGameCard({ game, mode, favorite, favoritePending, onOpen, onQuickJump, onFavorite, onIntent, playerCounts, hasPlayerCounts = false, likeCount = 0, liked = false, onLike }: PlatformGameCardProps) {
    const { t } = useTranslation(['lobby', 'common']);
    const mobile = useMobileViewport();
    const coarse = useCoarsePointer();
    const reduced = useReducedMotion();
    const [pressed, setPressed] = useState(false);
    const title = resolveGameDisplayName(game, t);
    const description = resolveGameDescription(game, t);
    const external = isExternalGameId(game.id);
    const visiblePlayerCounts = hasPlayerCounts && !external ? playerCounts ?? EMPTY_PLAYER_COUNTS : undefined;
    const players = game.playersKey ? t(game.playersKey, { defaultValue: game.playersKey }) : '';
    const category = game.category && game.category !== 'uncategorized' ? t(`common:category.${game.category}`, { defaultValue: GAME_CATEGORY_LABELS[game.category] ?? game.category }) : '';
    const meta = [players, category].filter(Boolean).join(' · ');
    const quickJumpUrl = game.quickJumpUrl;
    const quickJumpLabel = t('platform.externalGamePage.quickJumpLabel', { name: title, defaultValue: `快速跳转：${title}` });
    const quickJumpText = t('platform.externalGamePage.quickJump', { defaultValue: '快速跳转' });
    const nativeQuickJump = Boolean(quickJumpUrl && canOpenExternalBrowser(quickJumpUrl));
    return <article className={`platform-game-card${(visiblePlayerCounts || external) ? ' has-presence' : ''}${quickJumpUrl ? ' has-quick-jump' : ''}`} data-game-id={game.id} data-pressed={mobile && pressed || undefined}>
        {onLike && <div className="platform-game-like-wrap"><button type="button" className="platform-game-like" aria-pressed={liked} aria-label={`${liked ? '取消点赞' : '点赞'}：${title}`} onClick={() => onLike(game.id, !liked)}><motion.span className="inline-flex items-center" initial={false} animate={reduced ? undefined : liked ? { scale: [1, 1.28, 0.94, 1], rotate: [0, -8, 4, 0] } : { scale: 1, rotate: 0 }} transition={PLATFORM_POP_SPRING}><ThumbsUp size={16} aria-hidden="true" /></motion.span><span className="platform-game-like-count">{likeCount}</span></button></div>}
        <div className="platform-game-surface">
            <button type="button" className="platform-game-open" aria-label={title}
                onPointerDown={event => {
                    if (!mobile || event.pointerType === 'mouse') return;
                    event.currentTarget.setPointerCapture(event.pointerId);
                    setPressed(true);
                }}
                onPointerUp={() => setPressed(false)} onPointerCancel={() => setPressed(false)} onLostPointerCapture={() => setPressed(false)}
                onMouseEnter={() => onIntent?.(game.id)} onFocus={() => onIntent?.(game.id)} onClick={() => onOpen(game.id)}>
                <span className="platform-game-art" onDragStart={event => event.preventDefault()}>{game.thumbnail}</span>
                <span className="platform-game-veil" aria-hidden="true">
                    <strong>{title}</strong>
                    {meta ? <small>{meta}</small> : null}
                    {description ? <p>{description}</p> : null}
                </span>
            </button>
            <span className="platform-game-copy">
                <strong aria-hidden="true" title={title}>{title}</strong>
                {mode === 'library' && meta ? <small className="platform-game-library-meta">{meta}</small> : null}
                {external && <span className="platform-game-presence">{t('platform.externalGamePage.externalGame')}</span>}
                {visiblePlayerCounts && <span className="platform-game-presence" aria-label={t('homeV2.gamePresence.label', { online: visiblePlayerCounts.online, waiting: visiblePlayerCounts.waiting })}>
                    <span>{t('homeV2.gamePresence.online', { count: visiblePlayerCounts.online })}</span>
                    <span>{t('homeV2.gamePresence.waiting', { count: visiblePlayerCounts.waiting })}</span>
                </span>}
            </span>
            {quickJumpUrl && (nativeQuickJump
                ? <button type="button" className="platform-game-quick-jump" data-testid={`quick-jump-${game.id}`} aria-label={quickJumpLabel}
                    onClick={() => { onQuickJump?.(game.id); void openExternalBrowser(quickJumpUrl, game.preferredOrientation).catch(() => {}); }}>
                    <ExternalLink size={14} aria-hidden="true" /><span>{quickJumpText}</span>
                </button>
                : <a className="platform-game-quick-jump" data-testid={`quick-jump-${game.id}`} href={quickJumpUrl} target="_blank" rel="noopener noreferrer"
                    aria-label={quickJumpLabel} onClick={() => onQuickJump?.(game.id)}>
                    <ExternalLink size={14} aria-hidden="true" /><span>{quickJumpText}</span>
                </a>)}
            {mode === 'discover' && !coarse && <button type="button" className="platform-game-favorite" disabled={favoritePending} aria-pressed={favorite}
                aria-label={t(favorite ? 'platform.removeFavorite' : 'platform.addFavorite', { game: title, defaultValue: favorite ? `移出收藏：${title}` : `收藏：${title}` })}
                onClick={() => onFavorite(game.id, !favorite)}>
                <motion.span className="inline-flex items-center" initial={false} animate={reduced ? undefined : favorite ? { scale: [1, 1.32, 0.92, 1], rotate: [0, -10, 6, 0] } : { scale: 1, rotate: 0 }} transition={PLATFORM_POP_SPRING}>
                    <Star aria-hidden="true" size={18} fill={favorite ? 'currentColor' : 'none'} />
                </motion.span>
            </button>}
            {mode === 'discover' && coarse && favorite && <span className="platform-game-favorite-marker" aria-label={t('platform.favorited', { defaultValue: '已收藏' })}>
                <Star aria-hidden="true" size={22} fill="currentColor" />
            </span>}
            {game.statusTag && <ImplementationStatusRibbon unit="var(--platform-card-status-unit)" className="platform-game-status" label={t(`common:status_tags.${game.statusTag}`)} testId={`platform-status-ribbon-${game.id}`} />}
        </div>
    </article>;
}
