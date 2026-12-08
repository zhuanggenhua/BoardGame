import { useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react';
import type { RecentGameEntry } from '../../api/user-settings';
import type { LobbyGamePlayerCounts } from '../../hooks/useLobbyStats';
import type { LobbyMatch } from '../../services/lobbySocket';
import type { ExternalWaitingRoomListing } from '../../shared/externalRoom';
import { isExternalGameId } from '../../shared/externalGames';
import { resolveGameDescription, resolveGameDisplayName } from '../lobby/gameDetailsContent';
import { getHeroSlideTransition, PLATFORM_EASE } from '../common/ui/motion';
import type { PlatformCatalogGame } from './PlatformGameCard';
import './platform-discover-hero.css';

interface HeroWaitingItem {
    id: string;
    gameId: string;
    gameTitle: string;
    roomLabel?: string;
    occupied: number;
    capacity: number;
    accent: 'lime' | 'pink' | 'slate';
    external?: boolean;
}

interface PlatformDiscoverHeroProps {
    allCards: readonly PlatformCatalogGame[];
    popularCards?: readonly PlatformCatalogGame[];
    recentGames: readonly RecentGameEntry[];
    lobbyMatches: readonly LobbyMatch[];
    externalWaitingRooms: readonly ExternalWaitingRoomListing[];
    playerCountsByGame?: Readonly<Record<string, LobbyGamePlayerCounts>>;
    onOpenGame: (gameId: string) => void;
    onJoinWaitingRoom?: (item: { gameId: string; roomId: string; external?: boolean }) => void;
}

function formatPlayedAgo(
    isoDate: string,
    t: ReturnType<typeof useTranslation>['t'],
): string {
    const deltaMs = Date.now() - Date.parse(isoDate);
    if (!Number.isFinite(deltaMs) || deltaMs < 60_000) {
        return t('platform.hero.playedJustNow', { defaultValue: '刚刚玩过' });
    }
    const minutes = Math.floor(deltaMs / 60_000);
    if (minutes < 60) {
        return t('platform.hero.playedAgoMinutes', { count: minutes, defaultValue: `${minutes} 分钟前玩过` });
    }
    const hours = Math.floor(minutes / 60);
    if (hours < 24) {
        return t('platform.hero.playedAgoHours', { count: hours, defaultValue: `${hours} 小时前玩过` });
    }
    const days = Math.max(1, Math.floor(hours / 24));
    return t('platform.hero.playedAgoDays', { count: days, defaultValue: `${days} 天前玩过` });
}

const ACCENTS: ReadonlyArray<'lime' | 'pink' | 'slate'> = ['lime', 'pink', 'slate'];

export function PlatformDiscoverHero({
    allCards,
    popularCards,
    recentGames,
    lobbyMatches,
    externalWaitingRooms,
    playerCountsByGame,
    onOpenGame,
    onJoinWaitingRoom,
}: PlatformDiscoverHeroProps) {
    const { t } = useTranslation(['lobby', 'common']);
    const reduced = useReducedMotion();
    const [[activeIndex, slideDirection], setSlideState] = useState<[number, number]>([0, 0]);

    const cardById = useMemo(() => {
        const map = new Map<string, PlatformCatalogGame>();
        for (const card of allCards) {
            map.set(card.id, card);
            map.set(card.id.toLowerCase(), card);
        }
        return map;
    }, [allCards]);

    const slides = useMemo(() => {
        const fromRecent = recentGames
            .map(entry => {
                const card = cardById.get(entry.gameId) ?? cardById.get(entry.gameId.toLowerCase());
                if (!card) return null;
                return { card, recentEntry: entry };
            })
            .filter((item): item is { card: PlatformCatalogGame; recentEntry: RecentGameEntry } => Boolean(item))
            .slice(0, 5);

        if (fromRecent.length > 0) return fromRecent;

        const source = popularCards && popularCards.length > 0 ? popularCards : allCards;
        const readyNative = source.filter(card => !card.external && !card.statusTag);
        const fallbackPool = readyNative.length > 0 ? readyNative : source;
        const ranked = [...fallbackPool].sort((a, b) => {
            const countA = playerCountsByGame?.[a.id.toLowerCase()];
            const countB = playerCountsByGame?.[b.id.toLowerCase()];
            const scoreA = (countA?.waiting ?? 0) * 10 + (countA?.online ?? 0);
            const scoreB = (countB?.waiting ?? 0) * 10 + (countB?.online ?? 0);
            return scoreB - scoreA;
        });
        return ranked.slice(0, 4).map(card => ({ card, recentEntry: null as RecentGameEntry | null }));
    }, [allCards, cardById, playerCountsByGame, popularCards, recentGames]);

    const safeIndex = slides.length > 0 ? activeIndex % slides.length : 0;
    const currentSlide = slides[safeIndex];

    const waitingItems = useMemo<HeroWaitingItem[]>(() => {
        const items: HeroWaitingItem[] = [];
        for (const match of lobbyMatches) {
            if (match.isLocked || match.status !== 'waiting') continue;
            const totalSeats = match.totalSeats ?? 0;
            const occupied = match.players.filter(
                player => Boolean(player.name || player.isConnected || player.isAi),
            ).length;
            if (totalSeats > 0 && occupied >= totalSeats) continue;
            const gameId = match.gameName;
            const card = cardById.get(gameId) ?? cardById.get(gameId.toLowerCase());
            const gameTitle = card ? resolveGameDisplayName(card, t) : gameId;
            items.push({
                id: `native:${match.matchID}`,
                gameId: card?.id ?? gameId,
                gameTitle,
                roomLabel: match.roomName,
                occupied,
                capacity: totalSeats || Math.max(occupied + 1, 2),
                accent: ACCENTS[items.length % ACCENTS.length],
            });
        }
        for (const room of externalWaitingRooms) {
            const card = cardById.get(room.gameId) ?? cardById.get(room.gameId.toLowerCase());
            const gameTitle = card ? resolveGameDisplayName(card, t) : room.title;
            items.push({
                id: `external:${room.roomId}`,
                gameId: room.gameId,
                gameTitle,
                roomLabel: room.roomName,
                occupied: room.occupied,
                capacity: room.capacity,
                accent: ACCENTS[items.length % ACCENTS.length],
                external: true,
            });
        }
        return items.slice(0, 4);
    }, [cardById, externalWaitingRooms, lobbyMatches, t]);

    if (!currentSlide) return null;

    const slideCard = currentSlide.card;
    const slideTitle = resolveGameDisplayName(slideCard, t);
    const slideDescription = resolveGameDescription(slideCard, t);
    const slideExternal = isExternalGameId(slideCard.id);
    const counts = !slideExternal ? playerCountsByGame?.[slideCard.id.toLowerCase()] : undefined;
    const badgeLabel = currentSlide.recentEntry
        ? `${t('platform.hero.recentPlayed', { defaultValue: '最近游玩' })} · ${formatPlayedAgo(currentSlide.recentEntry.lastPlayedAt, t)}`
        : t('platform.hero.featuredPick', { defaultValue: '热门游戏' });

    const stepSlide = (delta: number) => {
        if (slides.length <= 1) return;
        setSlideState(([current]) => [(current + delta + slides.length) % slides.length, delta]);
    };

    const goToSlide = (targetIndex: number) => {
        setSlideState(([current]) => [targetIndex, targetIndex >= current ? 1 : -1]);
    };

    const handleJoinWaiting = (item: HeroWaitingItem) => {
        const roomId = item.id.replace(/^(native|external):/, '');
        if (onJoinWaitingRoom) {
            onJoinWaitingRoom({ gameId: item.gameId, roomId, external: item.external });
            return;
        }
        onOpenGame(item.gameId);
    };

    const slideMotion = getHeroSlideTransition(slideDirection, reduced);

    return (
        <section className="platform-discover-hero" aria-label={t('platform.hero.recentPlayed', { defaultValue: '最近游玩' })}>
            <div className="platform-hero-carousel" data-testid="home-recent-carousel">
                <motion.div
                    key={`bg-${slideCard.id}`}
                    className="platform-hero-backdrop"
                    aria-hidden="true"
                    initial={reduced || slideDirection === 0 ? false : { opacity: 0.25, scale: 1.04 }}
                    animate={{ opacity: 0.78, scale: 1 }}
                    transition={{ duration: reduced ? 0.01 : 0.36, ease: PLATFORM_EASE }}
                >
                    {slideCard.thumbnail}
                </motion.div>
                <div className="platform-hero-grid-lines" aria-hidden="true" />
                <div className="platform-hero-body">
                    <div className="platform-hero-top">
                        <span className="platform-hero-badge">
                            <span className="platform-hero-badge-dot" aria-hidden="true" />
                            <span>{badgeLabel}</span>
                        </span>
                        {slides.length > 1 && (
                            <div className="platform-hero-controls">
                                <button
                                    type="button"
                                    className="platform-ui-btn platform-ui-btn--surface platform-ui-close platform-hero-arrow"
                                    aria-label={t('platform.hero.prevSlide', { defaultValue: '上一个游戏' })}
                                    onClick={() => stepSlide(-1)}
                                >
                                    <ChevronLeft size={16} aria-hidden="true" />
                                </button>
                                <div className="platform-hero-dots" role="tablist" aria-label={t('platform.hero.recentPlayed', { defaultValue: '最近游玩' })}>
                                    {slides.map((slide, index) => (
                                        <button
                                            key={slide.card.id}
                                            type="button"
                                            role="tab"
                                            aria-selected={index === safeIndex}
                                            aria-label={resolveGameDisplayName(slide.card, t)}
                                            className="platform-hero-dot"
                                            onClick={() => goToSlide(index)}
                                        />
                                    ))}
                                </div>
                                <button
                                    type="button"
                                    className="platform-ui-btn platform-ui-btn--surface platform-ui-close platform-hero-arrow"
                                    aria-label={t('platform.hero.nextSlide', { defaultValue: '下一个游戏' })}
                                    onClick={() => stepSlide(1)}
                                >
                                    <ChevronRight size={16} aria-hidden="true" />
                                </button>
                            </div>
                        )}
                    </div>
                    <motion.div
                        key={`copy-${slideCard.id}`}
                        className="platform-hero-copy"
                        initial={slideDirection === 0 ? false : slideMotion.initial}
                        animate={slideMotion.animate}
                        transition={slideMotion.transition}
                    >
                        <h2>{slideTitle}</h2>
                        {slideDescription && <p>{slideDescription}</p>}
                    </motion.div>
                    <div className="platform-hero-footer">
                        <div className="platform-hero-metrics">
                            {slideExternal ? (
                                <span className="platform-hero-metric">
                                    <span className="is-lime-dot" aria-hidden="true" />
                                    {t('platform.externalGamePage.externalGame')}
                                </span>
                            ) : (
                                <>
                                    <span className="platform-hero-metric">
                                        <span className="is-lime-dot" aria-hidden="true" />
                                        {t('platform.hero.onlineCount', { count: counts?.online ?? 0, defaultValue: `${counts?.online ?? 0} 在线` })}
                                    </span>
                                    <span className="platform-hero-metric-sep" aria-hidden="true">/</span>
                                    <span className="platform-hero-metric">
                                        <span className="is-pink-dot" aria-hidden="true" />
                                        {t('platform.hero.waitingCount', { count: counts?.waiting ?? 0, defaultValue: `${counts?.waiting ?? 0} 房间等待中` })}
                                    </span>
                                </>
                            )}
                        </div>
                        <button
                            type="button"
                            className="platform-hero-cta"
                            onClick={() => onOpenGame(slideCard.id)}
                        >
                            <span>{t('platform.hero.enterLobby', { defaultValue: '进入大厅' })}</span>
                            <ArrowRight size={16} aria-hidden="true" />
                        </button>
                    </div>
                </div>
            </div>

            <aside className="platform-hero-waiting" data-testid="home-waiting-queue" aria-label={t('platform.hero.waitingQueueTitle', { defaultValue: '正在等人开局' })}>
                <header className="platform-waiting-header">
                    <span className="platform-waiting-dot" aria-hidden="true" />
                    <h3>{t('platform.hero.waitingQueueTitle', { defaultValue: '正在等人开局' })}</h3>
                    <span className="platform-waiting-short">{t('platform.hero.waitingQueueShort', { defaultValue: '等人中' })}</span>
                </header>
                {waitingItems.length > 0 ? (
                    <>
                        <div className="platform-waiting-list">
                            {waitingItems.map(item => (
                                <div key={item.id} className="platform-waiting-row" data-accent={item.accent}>
                                    <span className="platform-waiting-accent" aria-hidden="true" />
                                    <div className="platform-waiting-info">
                                        <strong>{item.gameTitle}</strong>
                                        <span>
                                            {t('platform.hero.waitingQueuePlayers', {
                                                occupied: item.occupied,
                                                capacity: item.capacity,
                                                defaultValue: `${item.occupied}/${item.capacity} 人`,
                                            })}
                                        </span>
                                    </div>
                                    <button
                                        type="button"
                                        className="platform-waiting-join"
                                        onClick={() => handleJoinWaiting(item)}
                                    >
                                        {t('platform.hero.waitingQueueJoin', { defaultValue: '加入' })}
                                    </button>
                                </div>
                            ))}
                        </div>
                        <p className="platform-waiting-hint">{t('platform.hero.waitingQueueHint', { defaultValue: '点击加入直接进入对应大厅' })}</p>
                    </>
                ) : (
                    <p className="platform-waiting-empty">{t('platform.hero.waitingQueueEmpty', { defaultValue: '当前暂无公开等待房间，去下方挑一款开局' })}</p>
                )}
            </aside>
        </section>
    );
}
