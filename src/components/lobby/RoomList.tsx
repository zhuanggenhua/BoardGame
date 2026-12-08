import { useMemo, useState, type Ref } from 'react';
import { useTranslation } from 'react-i18next';
import clsx from 'clsx';
import { Eye, Lock, RefreshCw, Search, X } from 'lucide-react';
import { RoomPrimaryActions, type RoomPrimaryActionsProps } from './RoomPrimaryActions';
import { RoomPlayerName } from './RoomPlayerName';
import { resolveRoomExpansionLabel, resolveRoomScenarioLabel, resolveRoomScenarioPendingLabel, type RoomItem } from './roomActions';
import type { GameManifestEntry } from '../../shared/gameManifest.types';

type RoomFilterStatus = 'all' | 'joinable' | 'locked' | 'full';

interface RoomListContentProps {
    roomItems: RoomItem[];
    gameManifest?: GameManifestEntry | null;
    gameTranslationNamespace?: string;
    isLobbyLoading: boolean;
    connectionError?: boolean;
    onRetryConnection?: () => void;
    onRefresh?: () => void;
    enableFilters?: boolean;
    mobileSearchOpen?: boolean;
    roomSearchInputRef?: Ref<HTMLInputElement>;
    onJoinRequest: (matchID: string, gameName?: string) => void;
    onSpectate?: (matchID: string) => void;
}

type RoomListProps = RoomListContentProps & (
    | (RoomPrimaryActionsProps & { showPrimaryActions?: true })
    | (Partial<RoomPrimaryActionsProps> & { showPrimaryActions: false })
);

export const RoomList = (props: RoomListProps) => {
    const {
        roomItems,
        gameManifest,
        gameTranslationNamespace,
        isLobbyLoading,
        connectionError = false,
        onRetryConnection,
        onRefresh,
        enableFilters = false,
        mobileSearchOpen = false,
        roomSearchInputRef,
        onJoinRequest,
        onAction,
        onForceExitLocal,
        onSpectate,
    } = props;
    const { t } = useTranslation(gameTranslationNamespace ? ['lobby', gameTranslationNamespace] : ['lobby']);
    const [statusFilter, setStatusFilter] = useState<RoomFilterStatus>('all');
    const [roomQuery, setRoomQuery] = useState('');

    const filterCounts = useMemo(() => {
        let joinable = 0;
        let locked = 0;
        let full = 0;
        for (const room of roomItems) {
            if (room.isLocked) locked += 1;
            if (room.isFull) full += 1;
            else if (!room.isLocked && !room.isEmptyRoom) joinable += 1;
        }
        return { all: roomItems.length, joinable, locked, full };
    }, [roomItems]);

    const visibleRooms = useMemo(() => {
        if (!enableFilters) return roomItems;
        const normalizedQuery = roomQuery.trim().replace(/^#/, '').toLowerCase();
        return roomItems.filter(room => {
            if (statusFilter === 'joinable' && (room.isFull || room.isLocked || room.isEmptyRoom)) return false;
            if (statusFilter === 'locked' && !room.isLocked) return false;
            if (statusFilter === 'full' && !room.isFull) return false;
            if (!normalizedQuery) return true;
            const code = room.matchID.slice(0, 4).toLowerCase();
            const title = (room.roomName || '').toLowerCase();
            const playersText = room.players.map(p => (p.name || '').toLowerCase()).join(' ');
            return code.includes(normalizedQuery)
                || room.matchID.toLowerCase().includes(normalizedQuery)
                || title.includes(normalizedQuery)
                || playersText.includes(normalizedQuery);
        });
    }, [enableFilters, roomItems, roomQuery, statusFilter]);

    return (
        <div className="platform-room-list-panel">
            {props.showPrimaryActions !== false && <RoomPrimaryActions {...props} />}

            {enableFilters && !connectionError && (
                <div
                    className="platform-room-toolbar"
                    data-testid="room-list-toolbar"
                    data-mobile-search-open={mobileSearchOpen || roomQuery.length > 0 ? 'true' : 'false'}
                >
                    <div className="platform-room-status-filters" role="group" aria-label={t('platform.details.filterGroupLabel', { defaultValue: '房间状态筛选' })}>
                        {([
                            ['all', t('platform.details.roomFilterAll', { defaultValue: '全部' }), filterCounts.all],
                            ['joinable', t('platform.details.roomFilterJoinable', { defaultValue: '可加入' }), filterCounts.joinable],
                            ['locked', t('platform.details.roomFilterLocked', { defaultValue: '加密' }), filterCounts.locked],
                            ['full', t('platform.details.roomFilterFull', { defaultValue: '满员' }), filterCounts.full],
                        ] as const).map(([key, label, count]) => (
                            <button
                                key={key}
                                className="platform-ui-chip"
                                type="button"
                                aria-pressed={statusFilter === key}
                                onClick={() => setStatusFilter(key)}
                            >
                                <span>{label}</span>
                                <small>{count}</small>
                            </button>
                        ))}
                    </div>
                    <div className="platform-room-search-wrap">
                        <label className="platform-room-search">
                            <Search size={14} aria-hidden="true" />
                            <input
                                ref={roomSearchInputRef}
                                type="search"
                                value={roomQuery}
                                placeholder={t('platform.details.findRoomPlaceholder', { defaultValue: '找房号或房名...' })}
                                onChange={event => setRoomQuery(event.target.value)}
                            />
                        </label>
                        {roomQuery && <button type="button" className="platform-room-refresh platform-ui-btn platform-ui-btn--surface"
                            aria-label={t('platform.details.clearRoomSearch', { defaultValue: '清除搜索' })}
                            onClick={() => setRoomQuery('')}><X size={14} aria-hidden="true" /></button>}
                        {onRefresh && (
                            <button
                                type="button"
                                className="platform-room-refresh platform-ui-btn platform-ui-btn--surface"
                                aria-label={t('platform.details.refreshRooms', { defaultValue: '刷新房间列表' })}
                                onClick={onRefresh}
                            >
                                <RefreshCw size={14} aria-hidden="true" />
                            </button>
                        )}
                    </div>
                </div>
            )}

            {/* 房间列表 */}
            <div className="flex-1 overflow-y-auto space-y-2 pr-2 custom-scrollbar">
                {connectionError ? (
                    <div role="alert" className="platform-room-list-state flex min-h-40 flex-col items-center justify-center gap-3 rounded-[6px] border border-parchment-card-border/30 p-4 text-center text-parchment-base-text">
                        <p>{t('error.serviceUnavailable.title')}</p>
                        {onRetryConnection && <button type="button" onClick={onRetryConnection}
                            className="platform-ui-btn platform-ui-btn--surface rounded border border-parchment-brown px-4 py-2 font-bold hover:bg-parchment-base-bg focus-visible:outline focus-visible:outline-2">
                            {t('platform.retry')}
                        </button>}
                    </div>
                ) : isLobbyLoading ? (
                    <div
                        role="status"
                        aria-live="polite"
                        className="platform-room-list-state flex h-40 flex-col items-center justify-center gap-3 rounded-[6px] border border-dashed border-parchment-card-border/30 bg-parchment-base-bg/35"
                    >
                        <div className="h-8 w-8 animate-spin rounded-full border-2 border-parchment-brown/20 border-t-parchment-brown" />
                        <p className="text-xs italic tracking-wider text-parchment-light-text">
                            {t('rooms.loading')}
                        </p>
                    </div>
                ) : visibleRooms.length === 0 ? (
                    <div className="platform-room-list-empty text-center text-parchment-light-text py-10 italic text-sm border border-dashed border-parchment-card-border/30 rounded-[4px]">
                        {t('rooms.empty')}
                    </div>
                ) : (
                    visibleRooms.map((room, roomIndex) => {
                        const totalSeats = Math.max(room.totalSeats ?? 0, room.players.length);
                        const hostPlayer = room.players.find(player => player.id === 0)
                            ?? room.players.find(player => Boolean(player.name));
                        const baseTitle = room.roomName || t('rooms.matchTitle', { id: room.matchID.slice(0, 4) });
                        const roomStatus = room.isLocked ? 'locked' : room.isFull ? 'full' : 'waiting';
                        const roomStatusText = room.isLocked
                            ? t('platform.details.statusLocked', { defaultValue: '密码房' })
                            : room.isFull
                                ? t('platform.details.statusPlaying', { defaultValue: '对局中' })
                                : t('platform.details.statusWaiting', { defaultValue: '等待加入' });
                        const showSpectatePrimary = Boolean(onSpectate && room.isFull && !room.canReconnect);
                        const scenarioLabel = room.publicSetupSummary?.scenarioId
                            ? resolveRoomScenarioLabel(t, room.gameName, room.publicSetupSummary.scenarioId, gameManifest ?? undefined)
                            : resolveRoomScenarioPendingLabel(t, gameManifest ?? undefined);

                        return (
                        <div
                            key={room.matchID}
                            data-testid={`room-list-item-${room.matchID}`}
                            className={clsx(
                                "flex items-center justify-between p-3 rounded-[4px] border transition-colors",
                                room.isMyRoom
                                    ? "border-parchment-card-border bg-parchment-base-bg/50"
                                    : "border-parchment-card-border/30 bg-parchment-card-bg hover:bg-parchment-base-bg/30"
                            )}
                        >
                            {enableFilters && (
                                <div className="platform-room-index" aria-hidden="true">
                                    {String(roomIndex + 1).padStart(2, '0')}
                                </div>
                            )}

                            <div data-room-info>
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                    <span data-room-title className="font-bold text-parchment-base-text text-sm">
                                        <span data-room-name>{baseTitle}</span>
                                        {!enableFilters && totalSeats > 0 && <span data-room-count>{` (${room.playerCount}/${totalSeats})`}</span>}
                                    </span>
                                    {enableFilters && (
                                        <span className="platform-room-code">#{room.matchID.slice(0, 4).toUpperCase()}</span>
                                    )}
                                    {room.isLocked && (
                                        <Lock size={13} className="text-parchment-light-text opacity-70" aria-hidden="true" />
                                    )}
                                    {room.isMyRoom && (
                                        <span data-room-ownership className="text-[8px] bg-parchment-card-border text-parchment-card-bg px-1.5 py-0.5 rounded uppercase font-bold">
                                            {t('rooms.mine')}
                                        </span>
                                    )}
                                </div>
                                <div className="platform-room-meta-row text-xs text-parchment-light-text">
                                    <span className="platform-room-host-stat">
                                        <span>{t('rooms.hostLabel', { defaultValue: '房主' })}: </span>
                                        {hostPlayer?.name
                                            ? <RoomPlayerName name={hostPlayer.name} isConnected={hostPlayer.isConnected} isAi={hostPlayer.isAi} />
                                            : t('rooms.emptySlot')}
                                        {enableFilters && totalSeats > 0 && <span data-room-count>{` (${room.playerCount}/${totalSeats})`}</span>}
                                    </span>
                                    {room.publicSetupSummary?.enabledExpansions && room.publicSetupSummary.enabledExpansions.length > 0 && (
                                        <span className="platform-room-inline-tags">
                                            <span className="text-[9px] font-bold uppercase tracking-[0.1em] text-parchment-light-text/85">
                                                {t('rooms.enabledExpansions')}
                                            </span>
                                            {room.publicSetupSummary.enabledExpansions.map((expansionId) => {
                                                const label = resolveRoomExpansionLabel(t, room.gameName, expansionId, gameManifest ?? undefined);
                                                return (
                                                    <span
                                                        key={expansionId}
                                                        data-testid={`room-expansion-tag-${room.matchID}-${expansionId}`}
                                                        className="inline-flex items-center justify-center rounded border border-parchment-card-border/35 bg-parchment-base-bg/60 px-1.5 py-0.5 text-[10px] font-bold text-parchment-base-text"
                                                    >
                                                        {label}
                                                    </span>
                                                );
                                            })}
                                        </span>
                                    )}
                                    {scenarioLabel ? (
                                        <span className="platform-room-inline-tags">
                                            <span className="text-[9px] font-bold uppercase tracking-[0.1em] text-parchment-light-text/85">
                                                {t('rooms.scenario', { defaultValue: '剧本' })}
                                            </span>
                                            <span
                                                data-testid={`room-scenario-tag-${room.matchID}`}
                                                className="inline-flex items-center justify-center rounded border border-parchment-card-border/35 bg-parchment-base-bg/60 px-1.5 py-0.5 text-[10px] font-bold text-parchment-base-text"
                                            >
                                                {scenarioLabel}
                                            </span>
                                        </span>
                                    ) : null}
                                </div>
                            </div>

                            {enableFilters && (
                                <div className="platform-room-status-col">
                                    {totalSeats > 0 && (
                                        <span className="platform-room-seats">
                                            {room.isFull
                                                ? t('platform.details.seatsFull', {
                                                    current: room.playerCount,
                                                    total: totalSeats,
                                                    defaultValue: `${room.playerCount} / ${totalSeats} 已满`,
                                                })
                                                : t('platform.details.seatsCount', {
                                                    current: room.playerCount,
                                                    total: totalSeats,
                                                    defaultValue: `${room.playerCount} / ${totalSeats} 席位`,
                                                })}
                                        </span>
                                    )}
                                    <span className="platform-room-status-badge" data-status={roomStatus}>
                                        <span className="platform-room-status-dot" aria-hidden="true" />
                                        {roomStatusText}
                                    </span>
                                </div>
                            )}

                            <div data-room-actions className="flex gap-2">
                                {onAction && room.canReconnect && room.myPlayerID && room.myCredentials && (
                                    <button
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            onAction(room.matchID, room.myPlayerID!, room.myCredentials!, room.isHost);
                                        }}
                                        className={clsx(
                                            "px-3 py-1.5 rounded-[4px] text-[10px] font-bold transition-all cursor-pointer uppercase tracking-wider border",
                                            room.isHost
                                                ? "bg-red-50 text-red-600 border-red-200 hover:bg-red-100"
                                                : "bg-orange-50 text-orange-600 border-orange-200 hover:bg-orange-100"
                                        )}
                                    >
                                        {room.isHost ? t('actions.destroy') : t('actions.leave')}
                                    </button>
                                )}
                                {onForceExitLocal && room.isMyRoom && !room.canReconnect && (
                                    <button
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            onForceExitLocal(room.matchID);
                                        }}
                                        className="px-3 py-1.5 rounded-[4px] text-[10px] font-bold transition-all cursor-pointer uppercase tracking-wider border bg-white/70 text-parchment-base-text border-parchment-card-border/60 hover:bg-white"
                                        title={t('actions.forceExitHint')}
                                    >
                                        {t('actions.forceExit')}
                                    </button>
                                )}

                                {/* 满员房间：支持观战时主显示观战按钮，否则展示禁用态已满 */}
                                {showSpectatePrimary && (
                                    <button
                                        type="button"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            onSpectate?.(room.matchID);
                                        }}
                                        className={enableFilters
                                            ? "platform-room-spectate-btn platform-ui-btn platform-ui-btn--surface"
                                            : "inline-flex h-11 w-11 items-center justify-center p-0 rounded-[4px] text-parchment-light-text hover:text-parchment-base-text hover:bg-parchment-base-bg transition-all cursor-pointer border border-parchment-card-border/30"}
                                        title={t('actions.spectate')}
                                        aria-label={t('actions.spectate')}
                                    >
                                        <Eye size={15} aria-hidden="true" />
                                        {enableFilters && <span>{t('actions.spectate')}</span>}
                                    </button>
                                )}

                                {!showSpectatePrimary && (
                                    <button
                                        data-testid={`room-list-join-${room.matchID}`}
                                        data-join-variant={
                                            room.canReconnect
                                                ? 'reconnect'
                                                : room.isFull
                                                    ? 'full'
                                                    : room.isLocked
                                                        ? 'locked'
                                                        : 'open'
                                        }
                                        onClick={() => onJoinRequest(room.matchID, room.gameName)}
                                        disabled={(room.isFull && !room.canReconnect) || (room.isEmptyRoom && !room.isOwnerRoom)}
                                        className={clsx(
                                            "platform-ui-btn platform-ui-btn--surface px-3 py-1.5 rounded-[4px] text-[10px] font-bold transition-all cursor-pointer uppercase tracking-wider",
                                            room.canReconnect
                                                ? "bg-[#c0a080] text-white hover:bg-[#a08060]"
                                                : (room.isFull || (room.isEmptyRoom && !room.isOwnerRoom))
                                                    ? "bg-[#e5e0d0] text-[#8c7b64] cursor-not-allowed"
                                                    : "bg-[#433422] text-[#fcfbf9] hover:bg-[#2b2114]"
                                        )}
                                    >
                                        {room.canReconnect
                                            ? t('actions.reconnect')
                                            : room.isFull
                                                ? t('rooms.full')
                                                : enableFilters && room.isLocked
                                                    ? <>
                                                        <Lock size={12} aria-hidden="true" />
                                                        <span>{t('actions.join')}</span>
                                                    </>
                                                    : t('actions.join')}
                                    </button>
                                )}
                            </div>
                        </div>
                    );
                })
                )}
            </div>
        </div>
    );
};
