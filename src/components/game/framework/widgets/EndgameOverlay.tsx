/**
 * 统一结束页面遮罩
 * 
 * 在游戏结束（gameover）时触发显示，提供"再来一局"和"返回大厅"等操作。
 * 使用 Portal 固定到页面，不依赖 Board 布局。
 * 支持插槽式自定义内容和按钮区域，以及隐藏/展开遮罩以便复盘棋盘。
 */

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Eye, EyeOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useDeferredRender } from '../../../../hooks/ui/useDeferredRender';
import { useMatchRoomExit } from '../../../../contexts/MatchRoomExitContext';
import { useGameMode } from '../../../../contexts/GameModeContext';
import { VictoryParticles } from '../../../common/animations';
import { RematchActions, type RematchActionsProps } from './RematchActions';
import { UI_Z_INDEX } from '../../../../core';
import { cn } from '../../../../lib/utils';

export interface GameOverResult {
    winner?: string;
    winners?: string[];
    draw?: boolean;
}

export function shouldShowVictoryParticles(
    result?: GameOverResult,
    playerID?: string | null,
    options?: { isLocalMode?: boolean; isSpectator?: boolean }
): boolean {
    if (!result || result.draw === true) return false;
    const winners = result.winners?.map(String)
        ?? (result.winner !== undefined ? [String(result.winner)] : []);
    if (winners.length === 0) return false;
    if (options?.isSpectator) return false;
    if (options?.isLocalMode) return true;
    if (playerID === undefined || playerID === null) return false;
    return winners.includes(String(playerID));
}

const OVERLAY_FADE_MS = 300;

export type EndgameOverlayScrollMode = 'none' | 'content' | 'overlay';

export function getEndgameOverlayScrollClassNames(
    scrollMode: EndgameOverlayScrollMode = 'none',
): { overlay: string; content: string } {
    switch (scrollMode) {
        case 'content':
            return {
                overlay: 'overflow-hidden overscroll-contain',
                content: 'overflow-y-auto overflow-x-hidden overscroll-contain',
            };
        case 'overlay':
            return {
                overlay: 'overflow-y-auto overflow-x-hidden overscroll-contain',
                content: 'overflow-y-auto overflow-x-hidden overscroll-contain',
            };
        case 'none':
        default:
            return {
                overlay: 'overflow-hidden overscroll-contain',
                content: 'overflow-hidden overscroll-contain',
            };
    }
}

export interface ContentSlotProps {
    result?: GameOverResult;
    playerID?: string | null;
}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface ActionsSlotProps extends Omit<RematchActionsProps, 'className'> { }

export interface EndgameOverlayProps {
    /** 游戏是否结束 */
    isGameOver: boolean;
    /** 游戏结果 */
    result?: GameOverResult;
    /** 当前玩家 playerID */
    playerID?: string | null;
    /** 重置函数（来自 BoardProps） */
    reset?: () => void;
    /** 是否多人模式 */
    isMultiplayer?: boolean;
    /** 房间人数（用于投票点数展示） */
    totalPlayers?: number;
    /** 重赛投票状态（多人模式，来自 socket） */
    rematchState?: RematchActionsProps['rematchState'];
    /** 投票回调（多人模式，调用 socket.vote） */
    onVote?: () => void;
    /** 用当前模式的结算说明覆盖默认副标题。 */
    subtitle?: string;
    /** 自定义内容区域（可选） */
    renderContent?: (props: ContentSlotProps) => React.ReactNode;
    /** 自定义按钮区域（可选） */
    renderActions?: (props: ActionsSlotProps) => React.ReactNode;
    /** 视觉背景样式；不影响结束画面对底层棋盘的点击拦截 */
    backdropClassName?: string;
    /** 内容容器附加样式，用于游戏专属移动端压缩 */
    contentWrapperClassName?: string;
    /** 结束层滚动模式：默认不滚；长内容游戏可显式开启内容区或整层滚动 */
    scrollMode?: EndgameOverlayScrollMode;
    /** 是否允许玩家暂时隐藏结算弹窗以复盘棋盘（默认 true） */
    allowCollapse?: boolean;
    /** 折叠后悬浮展开条的附加定位样式（默认右上角） */
    collapsedBarClassName?: string;
}

/**
 * 默认内容区域：显示胜负/平局摘要
 */
function DefaultContent({ result, playerID, subtitle: customSubtitle }: ContentSlotProps & { subtitle?: string }): React.ReactElement | null {
    const { t } = useTranslation('common');

    if (!result) return null;

    // 获胜者字段可能是数字或字符串；这里统一转字符串再比较。
    // 规则：
    // - 如果当前客户端是旁观者/本地同屏（没有 playerID），不显示“胜利/失败”，只显示“游戏结束”。
    // - 如果有 playerID，则基于 winner 与 playerID 判断胜负。
    const winners = result.winners?.map(String)
        ?? (result.winner !== undefined ? [String(result.winner)] : []);
    const me = playerID !== undefined && playerID !== null ? String(playerID) : undefined;

    const isDraw = result.draw === true;
    const canResolvePerspective = me !== undefined;
    const isWinner = canResolvePerspective && winners.includes(me);
    const isLoser = canResolvePerspective && winners.length > 0 && !winners.includes(me);

    let title: string;
    let subtitle: string;
    let colorClass: string;

    if (isDraw) {
        title = t('endgame.draw');
        subtitle = t('endgame.drawSubtitle');
        colorClass = 'text-amber-400';
    } else if (isWinner) {
        title = t('endgame.victory');
        subtitle = t('endgame.victorySubtitle');
        colorClass = 'text-emerald-400';
    } else if (isLoser) {
        title = t('endgame.defeat');
        subtitle = t('endgame.defeatSubtitle');
        colorClass = 'text-red-400';
    } else {
        title = t('endgame.gameOver');
        subtitle = '';
        colorClass = 'text-white';
    }

    const visibleSubtitle = customSubtitle ?? subtitle;
    return (
        <div className="text-center mb-6">
            <motion.h2
                initial={{ scale: 0.5, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ delay: 0.2, type: 'spring', stiffness: 200 }}
                className={`text-4xl md:text-5xl font-black tracking-wider uppercase ${colorClass} drop-shadow-[0_4px_12px_rgba(0,0,0,0.9)]`}
            >
                {title}
            </motion.h2>
            {visibleSubtitle && (
                <motion.p
                    initial={{ y: 20, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    transition={{ delay: 0.4 }}
                    className="text-white text-lg mt-2 font-bold drop-shadow-lg"
                >
                    {visibleSubtitle}
                </motion.p>
            )}
        </div>
    );
}

/**
 * 统一结束页面遮罩组件
 */
export function EndgameOverlay({
    isGameOver,
    result,
    playerID,
    reset,
    isMultiplayer = false,
    totalPlayers,
    rematchState,
    onVote,
    subtitle,
    renderContent,
    renderActions,
    backdropClassName = 'bg-black/60 backdrop-blur-sm',
    contentWrapperClassName,
    scrollMode = 'none',
    allowCollapse = true,
    collapsedBarClassName = 'top-[max(0.75rem,var(--safe-area-top,0px))] justify-end px-[max(4.75rem,calc(var(--safe-area-right,0px)+4.75rem))]',
}: EndgameOverlayProps): React.ReactElement | null {
    const { t } = useTranslation('common');
    const [shouldShow, setShouldShow] = useState(false);
    const [isCollapsed, setIsCollapsed] = useState(false);
    const [frozenResult, setFrozenResult] = useState<GameOverResult | undefined>(undefined);
    const contentReady = useDeferredRender(shouldShow);
    const prevGameOverRef = useRef(false);
    const matchRoomExit = useMatchRoomExit();
    const gameMode = useGameMode();

    // 仅在 isGameOver 从 false → true 时触发显示，并冻结 result
    useEffect(() => {
        if (isGameOver && !prevGameOverRef.current) {
            setShouldShow(true);
            setIsCollapsed(false);
            setFrozenResult(result);
        }
        prevGameOverRef.current = isGameOver;
    }, [isGameOver, result]);

    // 如果游戏重置（isGameOver 变回 false），关闭遮罩
    useEffect(() => {
        if (!isGameOver) {
            setShouldShow(false);
            setIsCollapsed(false);
            setFrozenResult(undefined);
        }
    }, [isGameOver]);

    const contentProps: ContentSlotProps = {
        result: frozenResult,
        playerID,
    };

    const actionsProps: ActionsSlotProps = {
        playerID: playerID ?? null,
        reset,
        isMultiplayer,
        totalPlayers,
        rematchState,
        onVote,
        onBackToLobby: matchRoomExit?.exitToLobby,
    };

    const showVictoryParticles = shouldShowVictoryParticles(frozenResult, playerID, {
        isLocalMode: gameMode?.mode === 'local',
        isSpectator: gameMode?.isSpectator === true,
    });
    const scrollClassNames = getEndgameOverlayScrollClassNames(scrollMode);
    const effectiveCollapsed = allowCollapse && isCollapsed;

    const overlayContent = (
        <AnimatePresence>
            {shouldShow && !effectiveCollapsed && (
                <motion.div
                    key="endgame-overlay"
                    data-testid="endgame-overlay"
                    data-endgame-visible="true"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: OVERLAY_FADE_MS / 1000 }}
                    className={cn(
                        'fixed inset-0 pointer-events-auto',
                        scrollClassNames.overlay,
                        backdropClassName,
                    )}
                    style={{ zIndex: UI_Z_INDEX.overlayRaised }}
                >
                    <VictoryParticles active={showVictoryParticles} className="fixed z-0" />

                    <div
                        className="relative z-10 flex min-h-full w-full flex-col items-center justify-center gap-2.5 px-4 py-[max(0.75rem,var(--safe-area-top,0px))] pb-[max(0.75rem,var(--safe-area-bottom,0px))]"
                    >
                        <motion.div
                            data-testid="endgame-overlay-content"
                            initial={{ scale: 0.9, y: 20, opacity: 0 }}
                            animate={{ scale: 1, y: 0, opacity: 1 }}
                            exit={{ scale: 0.9, y: 20, opacity: 0 }}
                            transition={{ type: 'spring', stiffness: 300, damping: 25 }}
                            className={cn(
                                allowCollapse
                                    ? 'relative flex max-h-[calc(var(--runtime-modal-max-height,calc(100dvh-2rem))-3rem)] w-full max-w-md flex-col items-center pointer-events-auto'
                                    : 'relative flex max-h-[var(--runtime-modal-max-height,calc(100dvh-2rem))] w-full max-w-md flex-col items-center pointer-events-auto',
                                scrollClassNames.content,
                                contentWrapperClassName,
                            )}
                        >
                            {/* 内容区域（可自定义） */}
                            {contentReady && (renderContent
                                ? renderContent(contentProps)
                                : <DefaultContent {...contentProps} subtitle={subtitle} />
                            )}

                            {/* 按钮区域（可自定义） */}
                            {contentReady && (renderActions
                                ? renderActions(actionsProps)
                                : <RematchActions {...actionsProps} />
                            )}
                        </motion.div>

                        {allowCollapse && contentReady && (
                            <button
                                type="button"
                                data-testid="endgame-overlay-collapse"
                                aria-label={t('endgame.hideOverlayAria')}
                                onClick={() => setIsCollapsed(true)}
                                className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-white/25 bg-black/55 px-4 py-1.5 text-xs font-semibold text-white/90 shadow-lg backdrop-blur-md transition hover:border-white/45 hover:bg-black/75 whitespace-nowrap cursor-pointer pointer-events-auto"
                            >
                                <EyeOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                <span>{t('endgame.hideOverlay')}</span>
                            </button>
                        )}
                    </div>
                </motion.div>
            )}

            {shouldShow && effectiveCollapsed && (
                <motion.div
                    key="endgame-overlay-collapsed"
                    data-testid="endgame-overlay-collapsed-bar"
                    initial={{ opacity: 0, y: -8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.18 }}
                    className={`fixed inset-x-0 flex pointer-events-none ${collapsedBarClassName}`}
                    style={{ zIndex: UI_Z_INDEX.overlayRaised }}
                >
                    <button
                        type="button"
                        data-testid="endgame-overlay-expand"
                        aria-label={t('endgame.showOverlayAria')}
                        onClick={() => setIsCollapsed(false)}
                        className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-amber-300/45 bg-slate-950/90 px-3.5 py-2 text-xs font-bold text-amber-200 shadow-lg backdrop-blur-md transition hover:border-amber-300/80 hover:bg-slate-900 whitespace-nowrap cursor-pointer"
                    >
                        <Eye className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>{t('endgame.showOverlay')}</span>
                    </button>
                </motion.div>
            )}
        </AnimatePresence>
    );

    // 使用传送门挂到 document.body
    if (typeof document === 'undefined') {
        return null;
    }

    return createPortal(overlayContent, document.body);
}
