import { PlatformIconButton } from '../common/ui';
import { useId, type ReactNode, type Ref } from 'react';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import './platform-details.css';

export interface PlatformGameDetailsTab<T extends string> {
    id: T;
    label: string;
    mobileLabel?: string;
    badge?: ReactNode;
}

interface PlatformGameDetailsProps<T extends string> {
    presentation?: 'modal' | 'inline';
    rootRef?: Ref<HTMLDivElement>;
    title: string;
    categoryLabel?: string;
    description: ReactNode;
    thumbnail: ReactNode;
    playerOptions: readonly number[];
    bestPlayers: readonly number[];
    installedVersion?: string;
    onlineCount?: number;
    waitingRoomCount?: number;
    primaryActions: ReactNode;
    quickLaunchActions?: ReactNode;
    secondaryActions: ReactNode;
    utilityActions?: ReactNode;
    author: ReactNode;
    overlayControls?: ReactNode;
    stickyFooter?: ReactNode;
    tabs: readonly PlatformGameDetailsTab<T>[];
    selectedTab: T;
    onTab: (id: T) => void;
    onClose: () => void;
    children: ReactNode;
}

/** Presentation only: room, authentication and package decisions retain their existing owners. */
export function PlatformGameDetails<T extends string>({
    presentation = 'modal',
    rootRef,
    title,
    categoryLabel,
    description,
    thumbnail,
    playerOptions,
    bestPlayers,
    installedVersion,
    onlineCount,
    waitingRoomCount,
    primaryActions,
    quickLaunchActions,
    secondaryActions,
    utilityActions,
    author,
    overlayControls,
    stickyFooter,
    tabs,
    selectedTab,
    onTab,
    onClose,
    children,
}: PlatformGameDetailsProps<T>) {
    const { t } = useTranslation(['lobby', 'common']);
    const contentId = useId();
    const modal = presentation === 'modal';

    return (
        <div
            ref={rootRef}
            data-testid="game-details-modal-root"
            data-active-tab={selectedTab}
            className={`platform-game-details${presentation === 'inline' ? ' platform-game-details--inline' : ''}${stickyFooter ? ' has-sticky-footer' : ''}`}
            role={modal ? 'dialog' : 'region'}
            aria-modal={modal ? true : undefined}
            aria-labelledby={`${contentId}-title`}
        >
            {modal && <span className="platform-details-drag-handle" aria-hidden="true" />}
            <PlatformIconButton
                type="button"
                className="platform-details-close"
                data-testid="game-details-close-button"
                aria-label={t('common:close')}
                onClick={onClose}
            >
                <X aria-hidden="true" size={20} />
            </PlatformIconButton>
            <div
                className="platform-details-scroll"
                role={modal ? 'region' : undefined}
                aria-labelledby={modal ? `${contentId}-title` : undefined}
                tabIndex={modal ? 0 : undefined}
            >
                <header data-testid="game-details-sidebar" className="platform-details-summary">
                    <div className="platform-details-cover">{thumbnail}</div>
                    <div className="platform-details-copy">
                        <div className="platform-details-heading">
                            <div className="platform-details-title-wrap">
                                <div className="platform-details-title-row">
                                    <h2
                                        id={`${contentId}-title`}
                                        className="platform-details-title"
                                        data-testid="game-details-title"
                                        data-installed-version={installedVersion}
                                    >
                                        {title}
                                        {installedVersion && <small>{installedVersion}</small>}
                                    </h2>
                                    {categoryLabel && <span className="platform-details-category">{categoryLabel}</span>}
                                </div>
                                {(typeof onlineCount === 'number' || typeof waitingRoomCount === 'number') && (
                                    <div className="platform-details-live-stat">
                                        {typeof onlineCount === 'number' && (
                                            <span>
                                                <span className="platform-details-online-dot" aria-hidden="true" />
                                                {t('lobby:platform.details.onlineCountShort', { count: onlineCount, defaultValue: `${onlineCount} 在线` })}
                                            </span>
                                        )}
                                        {typeof onlineCount === 'number' && typeof waitingRoomCount === 'number' && (
                                            <span className="platform-details-live-sep" aria-hidden="true">/</span>
                                        )}
                                        {typeof waitingRoomCount === 'number' && (
                                            <span>
                                                {t('lobby:platform.details.waitingRoomsShort', { count: waitingRoomCount, defaultValue: `${waitingRoomCount} 房间等待中` })}
                                            </span>
                                        )}
                                    </div>
                                )}
                            </div>
                            <div
                                data-testid="game-details-player-recommendation"
                                data-players-label={t('lobby:platform.details.playersLabel', { defaultValue: '支持人数' })}
                                className="platform-details-players"
                            >
                                {playerOptions.map(count => (
                                    <span
                                        key={count}
                                        className={bestPlayers.includes(count) ? 'is-best' : undefined}
                                        title={bestPlayers.includes(count) ? t('common:game_details.best_recommendation') : undefined}
                                    >
                                        {count}
                                    </span>
                                ))}
                            </div>
                        </div>
                        <div id={`${contentId}-secondary`} className="platform-details-secondary">{secondaryActions}</div>
                    </div>
                    <div className="platform-details-desc-block">
                        <div
                            id={`${contentId}-description`}
                            data-testid="game-details-description"
                            className="platform-details-description"
                            role="region"
                            aria-label={t('common:game_details.description', { defaultValue: '游戏介绍' })}
                            tabIndex={0}
                        >
                            {description}
                        </div>
                    </div>
                    <div className="platform-details-actions">
                        <div className="platform-details-primary">{primaryActions}</div>
                        {quickLaunchActions && <div className="platform-details-quick-launch">{quickLaunchActions}</div>}
                        {(author || utilityActions) ? (
                            <div className="platform-details-footer-meta">
                                {author ? <div id={`${contentId}-author`} className="platform-details-author">{author}</div> : null}
                                {utilityActions ? <div className="platform-details-utility">{utilityActions}</div> : null}
                            </div>
                        ) : null}
                    </div>
                </header>
                <div className="platform-details-main">
                    <nav data-testid="game-details-tab-row" className="platform-details-tabs">
                        <div className="platform-details-tab-list">
                            {tabs.map(tab => (
                                <button
                                    key={tab.id}
                                    type="button"
                                    data-testid={`game-details-tab-${tab.id}`}
                                    aria-current={selectedTab === tab.id ? 'page' : undefined}
                                    onClick={() => onTab(tab.id)}
                                >
                                    <span className="platform-details-tab-desktop">{tab.label}</span>
                                    <span className="platform-details-tab-mobile">{tab.mobileLabel ?? tab.label}</span>
                                    {tab.badge}
                                </button>
                            ))}
                        </div>
                        {typeof onlineCount === 'number' && (
                            <span className="platform-details-online-pill">
                                <span className="platform-details-online-dot" aria-hidden="true" />
                                {t('lobby:platform.details.onlineBadge', { count: onlineCount, defaultValue: `${onlineCount}人在线` })}
                            </span>
                        )}
                    </nav>
                    <div className="platform-details-content">{children}</div>
                </div>
            </div>
            {stickyFooter && <footer className="platform-details-sticky-footer">{stickyFooter}</footer>}
            {overlayControls}
        </div>
    );
}
