import React, { useState, useCallback, useRef, useEffect, useContext } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import * as matchApi from '../../../../services/matchApi';
import { motion, useMotionValue } from 'framer-motion';
import { CheckCircle, Clipboard, X, Edit } from 'lucide-react';
import { useDebug } from '../../../../contexts/DebugContext';
import { useGameMode } from '../../../../contexts/GameModeContext';
import { useAuth } from '../../../../contexts/AuthContext';
import { matchSocket } from '../../../../services/matchSocket';
import { destroyMatch, persistMatchCredentials } from '../../../../hooks/match/useMatchStatus';
import { getOrCreateGuestId, getGuestName as resolveGuestName } from '../../../../hooks/match/ownerIdentity';
import { UI_Z_INDEX } from '../../../../core';
import { GameClientContext } from '../../../../engine/transport/reactContext';
import { confirmDestructiveRoomReset, shouldShowDebugPanel } from './debugPanelAccess';
import { useToast } from '../../../../contexts/ToastContext';
import { copyToClipboard } from '../../../../lib/utils';
import {
    DEFAULT_LOCAL_AI_DIFFICULTY,
    isManualSetupSelectionEnabledForSeat,
    resolveSeatControllersFromSearchParams,
} from '../../../../engine/ai';
import { useRuntimeViewport } from '../../../../hooks/ui/useRuntimeViewport';
import { MOBILE_MAX_VIEWPORT_WIDTH } from '../../../../shared/mobileSupport';
import type { GameManifestAiSupport } from '../../../../shared/gameManifest.types';

const DEBUG_BUTTON_SIZE = 48;
const EDGE_PADDING = 16;
const STORAGE_KEY = 'debug_panel_position';

/* eslint-disable @typescript-eslint/no-explicit-any */
interface DebugPanelProps {
    G: any;
    dispatch: (type: string, payload?: unknown) => void;
    events?: any;
    playerID?: string | null;
    autoSwitch?: boolean;
    aiSupport?: GameManifestAiSupport;
    playerOptions?: number[];
    children?: React.ReactNode; // 支持自定义调试项
}

export const GameDebugPanel: React.FC<DebugPanelProps> = ({
    G,
    dispatch,
    events,
    playerID,
    autoSwitch = true,
    aiSupport,
    playerOptions,
    children,
}) => {
    const { t } = useTranslation(['game', 'lobby']);
    const navigate = useNavigate();
    const toast = useToast();
    const { gameId, matchId: currentMatchId } = useParams<{ gameId: string; matchId: string }>();
    const [searchParams] = useSearchParams();
    const currentPlayerID = searchParams.get('playerID');
    const gameMode = useGameMode();
    const { user, token } = useAuth();
    const clientContext = useContext(GameClientContext);
    const adminDebugAvailable = clientContext?.adminDebugAvailable === true
        && typeof clientContext.adminDebugDispatch === 'function';
    const panelDispatch = adminDebugAvailable ? clientContext!.adminDebugDispatch! : dispatch;
    const debugChildren = React.Children.map(children, child => {
        if (!React.isValidElement(child)) return child;
        const props = child.props as { dispatch?: unknown };
        return typeof props.dispatch === 'function'
            ? React.cloneElement(child, { dispatch: panelDispatch } as never)
            : child;
    });
    const [isOpen, setIsOpen] = React.useState(false);
    const [activeTab, setActiveTab] = React.useState<'state' | 'actions' | 'controls'>('controls');
    const [isCreatingRoom, setIsCreatingRoom] = React.useState(false);
    const { setPlayerID } = useDebug();
    const viewport = useRuntimeViewport();
    const viewportWidth = viewport.width;
    const viewportHeight = viewport.height;

    // 拖拽相关状态
    const [buttonPosition, setButtonPosition] = useState<{ left: number; top: number } | null>(null);
    const dragX = useMotionValue(0);
    const dragY = useMotionValue(0);
    const didDragRef = useRef(false);

    const getGuestId = () => getOrCreateGuestId();
    const getGuestName = () => resolveGuestName(t, getGuestId());

    // 位置约束函数
    const clampPosition = useCallback((target: { left: number; top: number }) => {
        if (viewportWidth <= 0 || viewportHeight <= 0) {
            return target;
        }
        const maxLeft = viewportWidth - DEBUG_BUTTON_SIZE - EDGE_PADDING;
        const maxTop = viewportHeight - DEBUG_BUTTON_SIZE - EDGE_PADDING;
        return {
            left: Math.min(Math.max(target.left, EDGE_PADDING), maxLeft),
            top: Math.min(Math.max(target.top, EDGE_PADDING), maxTop),
        };
    }, [viewportHeight, viewportWidth]);

    // 获取默认位置（右下角偏上）
    const getDefaultPosition = useCallback(() => {
        const maxLeft = Math.max(EDGE_PADDING, viewportWidth - DEBUG_BUTTON_SIZE - EDGE_PADDING);
        const mobileCampaign = gameId === 'qidahen' && viewportWidth <= MOBILE_MAX_VIEWPORT_WIDTH && viewportWidth > viewportHeight;
        const defaultTop = mobileCampaign ? Math.max(164, viewportHeight * 0.44)
            : gameId === 'qidahen' && viewportWidth >= 1024 && viewportHeight > 600
                ? 232 : Math.max(EDGE_PADDING, viewportHeight * 0.65);
        return { left: maxLeft, top: defaultTop };
    }, [gameId, viewportHeight, viewportWidth]);

    // 加载保存的位置
    useEffect(() => {
        if (viewportWidth <= 0 || viewportHeight <= 0) {
            return;
        }
        try {
            const saved = localStorage.getItem(STORAGE_KEY);
            if (saved) {
                const parsed = JSON.parse(saved);
                const next = clampPosition(parsed);
                setButtonPosition(next);
                return;
            }
            const next = clampPosition(getDefaultPosition());
            setButtonPosition(next);
        } catch (e) {
            console.error('[DebugPanel] 加载位置失败:', e);
            setButtonPosition(clampPosition(getDefaultPosition()));
        }
    }, [clampPosition, getDefaultPosition, viewportHeight, viewportWidth]);

    // 窗口大小变化时重新约束位置
    useEffect(() => {
        if (!buttonPosition || viewportWidth <= 0 || viewportHeight <= 0) return;
        const next = clampPosition(buttonPosition);
        if (next.left !== buttonPosition.left || next.top !== buttonPosition.top) {
            setButtonPosition(next);
        }
    }, [buttonPosition, clampPosition, viewportHeight, viewportWidth]);

    // 拖拽结束处理
    const handleDragEnd = (_: unknown, info: { offset: { x: number; y: number } }) => {
        if (!buttonPosition) return;
        const next = clampPosition({
            left: buttonPosition.left + info.offset.x,
            top: buttonPosition.top + info.offset.y,
        });
        setButtonPosition(next);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        dragX.set(0);
        dragY.set(0);
    };

    const handleDragStart = () => {
        didDragRef.current = true;
    };

    const handlePointerDownCapture = () => {
        didDragRef.current = false;
    };

    const handleToggleClick = () => {
        if (didDragRef.current) {
            didDragRef.current = false;
            return;
        }
        setIsOpen(!isOpen);
    };

    // 动作参数状态
    const [moveArgs, setMoveArgs] = useState<Record<string, string>>({});
    
    
    // 状态复制/赋值
    const [copySuccess, setCopySuccess] = useState<boolean>(false);
    const [stateInput, setStateInput] = useState<string>('');
    const [showStateInput, setShowStateInput] = useState<boolean>(false);
    const [applyError, setApplyError] = useState<string | null>(null);
    
    const handleCopyState = useCallback(async () => {
        try {
            await copyToClipboard(JSON.stringify(G, null, 2));
            setCopySuccess(true);
            setTimeout(() => setCopySuccess(false), 2000);
        } catch (err) {
            console.error('复制失败:', err);
        }
    }, [G]);
    
    const handleApplyState = useCallback(() => {
        try {
            const newState = JSON.parse(stateInput);
            panelDispatch('SYS_CHEAT_SET_STATE', { state: newState });
            setStateInput('');
            setShowStateInput(false);
            setApplyError(null);
        } catch {
            setApplyError(t('debug.state.errorInvalidJson'));
            setTimeout(() => setApplyError(null), 3000);
        }
    }, [stateInput, panelDispatch, t]);

    // 监听当前玩家变化，实现自动切换视角
    // 从领域内核读取当前玩家字段（G.core.currentPlayer）
    const coreCurrentPlayer = G?.core?.currentPlayer as string | undefined;
    const activePlayer = coreCurrentPlayer;
    const aiSeatPlayerCount = React.useMemo(() => {
        if (Array.isArray(G?.core?.turnOrder) && G.core.turnOrder.length > 0) {
            return G.core.turnOrder.length;
        }
        return playerOptions?.[0] ?? 2;
    }, [G?.core?.turnOrder, playerOptions]);
    const aiSeatControllers = React.useMemo(() => {
        if (gameMode?.mode !== 'local' || !aiSupport) return {};
        return resolveSeatControllersFromSearchParams({
            numPlayers: aiSeatPlayerCount,
            searchParams,
            aiSupport,
        });
    }, [aiSeatPlayerCount, aiSupport, gameMode?.mode, searchParams]);
    const aiSupportItems = React.useMemo(() => ([
        aiSupport?.capture ? t('lobby:ai.capture') : null,
        aiSupport?.localAi ? t('lobby:ai.local') : null,
        aiSupport?.remoteAi ? t('lobby:ai.remote') : null,
    ].filter(Boolean) as string[]), [aiSupport?.capture, aiSupport?.localAi, aiSupport?.remoteAi, t]);
    const formatSeatController = React.useCallback((controller: {
        type: string;
        policyId?: string;
        providerId?: string;
        difficulty?: string;
        manualSetupSelection?: boolean;
        manualFactionSelection?: boolean;
    }) => {
        const manualFactionSuffix = isManualSetupSelectionEnabledForSeat(controller)
            ? ` · ${t('lobby:createRoom.aiManualFactionSelection')}`
            : '';
        if (controller.type === 'local-ai') {
            const label = t('debug.ai.local');
            const difficultyKey = controller.difficulty === 'easy'
                ? 'lobby:ai.difficulties.easy'
                : controller.difficulty === 'hard'
                    ? 'lobby:ai.difficulties.hard'
                    : controller.difficulty === 'expert'
                        ? 'lobby:ai.difficulties.expert'
                        : DEFAULT_LOCAL_AI_DIFFICULTY === 'easy'
                            ? 'lobby:ai.difficulties.easy'
                            : DEFAULT_LOCAL_AI_DIFFICULTY === 'hard'
                                ? 'lobby:ai.difficulties.hard'
                                : DEFAULT_LOCAL_AI_DIFFICULTY === 'expert'
                                    ? 'lobby:ai.difficulties.expert'
                                    : 'lobby:ai.difficulties.normal';
            const difficultyLabel = t(difficultyKey);
            return controller.policyId
                ? `${label} · ${difficultyLabel} · ${t('debug.ai.policy', { value: controller.policyId })}${manualFactionSuffix}`
                : `${label} · ${difficultyLabel}${manualFactionSuffix}`;
        }
        if (controller.type === 'remote-ai') {
            const label = t('debug.ai.remote');
            return controller.providerId
                ? `${label} · ${t('debug.ai.provider', { value: controller.providerId })}${manualFactionSuffix}`
                : `${label}${manualFactionSuffix}`;
        }
        return t('debug.ai.human');
    }, [t]);
    const shouldAutoSwitchPlayer = autoSwitch && gameMode?.mode !== 'tutorial';

    useEffect(() => {
        if (!shouldAutoSwitchPlayer) return;
        if (activePlayer && activePlayer !== playerID) {
            // 延迟切换，让用户看到上一步的结果
            const timer = setTimeout(() => {
                setPlayerID(activePlayer);
            }, 500);
            return () => clearTimeout(timer);
        }
    }, [activePlayer, setPlayerID, playerID, shouldAutoSwitchPlayer]);

    // 早期返回必须在所有 hooks 之后
    const isE2EDebug = typeof window !== 'undefined'
        && (window as Window & { __BG_E2E_DEBUG__?: boolean }).__BG_E2E_DEBUG__ === true;
    const isDebugHiddenForEvidence = typeof window !== 'undefined'
        && (window as Window & { __BG_HIDE_DEBUG_PANEL__?: boolean }).__BG_HIDE_DEBUG_PANEL__ === true;
    if (!shouldShowDebugPanel({
        isDevelopment: import.meta.env.DEV,
        isE2EDebug,
        adminDebugAvailable,
    })) return null;
    if (isDebugHiddenForEvidence) return null;
    if (!buttonPosition) return null;

    const handleArgChange = (moveName: string, value: string) => {
        setMoveArgs(prev => ({ ...prev, [moveName]: value }));
    };

    const executeMove = (moveName: string) => {
        const rawArg = moveArgs['__commandArgs'];
        if (!rawArg) {
            panelDispatch(moveName);
            return;
        }

        try {
            const arg = JSON.parse(rawArg);
            panelDispatch(moveName, arg);
        } catch {
            panelDispatch(moveName, rawArg);
        }
    };

    return createPortal(
        <>
            {/* 浮动切换按钮 - 可拖拽 */}
            <motion.div
                drag
                dragMomentum={false}
                onDragStart={handleDragStart}
                onDragEnd={handleDragEnd}
                onPointerDownCapture={handlePointerDownCapture}
                style={{
                    position: 'fixed',
                    left: buttonPosition.left,
                    top: buttonPosition.top,
                    x: dragX,
                    y: dragY,
                    width: DEBUG_BUTTON_SIZE,
                    height: DEBUG_BUTTON_SIZE,
                    zIndex: UI_Z_INDEX.debugButton,
                }}
                className="cursor-grab active:cursor-grabbing"
                data-testid="debug-toggle-container"
            >
                <div
                    onClick={handleToggleClick}
                    className="w-full h-full bg-gray-900 text-white rounded-md shadow-lg flex items-center justify-center hover:bg-gray-800 border border-gray-700 text-xl select-none"
                    title={t('debug.toggleTitle')}
                    data-testid="debug-toggle"
                >
                    {isOpen ? '✕' : '🛠️'}
                </div>
            </motion.div>

            {/* 主面板 */}
            {isOpen && (
                <div
                    className="fixed top-20 right-4 bottom-24 w-96 bg-white shadow-2xl rounded-xl border border-gray-200 flex flex-col overflow-hidden font-mono text-sm ring-1 ring-black/5"
                    style={{ zIndex: UI_Z_INDEX.debugPanel }}
                    data-testid="debug-panel"
                >
                    {/* 页眉 */}
                    <div className="bg-gray-100 p-3 border-b border-gray-200 flex justify-between items-center">
                        <h3 className="font-bold text-gray-900 flex items-center gap-2">
                            <span>{t('debug.panelTitle')}</span>
                        </h3>
                        <div className="flex gap-1 bg-white p-1 rounded-lg border border-gray-200 shadow-sm">
                            <span className="text-xs px-2 py-1 text-gray-700 font-bold select-none">{t('debug.viewLabel')}</span>
                            {['0', '1', null].map((pid) => (
                                <button
                                    key={String(pid)}
                                    onClick={() => setPlayerID(pid as string | null)}
                                    className={`px-2 py-0.5 text-xs rounded transition-colors font-medium ${String(playerID) === String(pid)
                                        ? 'bg-blue-600 text-white shadow-sm'
                                        : 'hover:bg-gray-100 text-gray-600'
                                        }`}
                                >
                                    {pid === null ? t('debug.spectator') : `P${pid}`}
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* 导航栏 */}
                    <div className="flex border-b border-gray-200 bg-white">
                        <button
                            data-testid="debug-tab-actions"
                            onClick={() => setActiveTab('actions')}
                            className={`flex-1 py-2.5 text-center text-xs font-bold transition-colors ${activeTab === 'actions' ? 'text-blue-600 border-b-2 border-blue-600 bg-blue-50/30' : 'text-gray-700 hover:bg-gray-50 hover:text-gray-900'}`}
                        >
                            {t('debug.tabs.actions')}
                        </button>
                        <button
                            data-testid="debug-tab-state"
                            onClick={() => setActiveTab('state')}
                            className={`flex-1 py-2.5 text-center text-xs font-bold transition-colors ${activeTab === 'state' ? 'text-blue-600 border-b-2 border-blue-600 bg-blue-50/30' : 'text-gray-700 hover:bg-gray-50 hover:text-gray-900'}`}
                        >
                            {t('debug.tabs.state')}
                        </button>
                        <button
                            data-testid="debug-tab-controls"
                            onClick={() => setActiveTab('controls')}
                            className={`flex-1 py-2.5 text-center text-xs font-bold transition-colors ${activeTab === 'controls' ? 'text-blue-600 border-b-2 border-blue-600 bg-blue-50/30' : 'text-gray-700 hover:bg-gray-50 hover:text-gray-900'}`}
                        >
                            {t('debug.tabs.controls')}
                        </button>
                    </div>

                    {/* 内容区域 */}
                    <div className="flex-1 overflow-y-auto p-4 custom-scrollbar bg-gray-50/30">
                        {/* 动作选项卡 */}
                        {activeTab === 'actions' && (
                            <div className="space-y-3">
                                <div className="space-y-3">
                                    <h4 className="text-[10px] font-black text-gray-700 uppercase tracking-widest flex items-center gap-2">
                                        <span className="w-full h-px bg-gray-200"></span>
                                        {t('debug.sections.moves')}
                                        <span className="w-full h-px bg-gray-200"></span>
                                    </h4>
                                    <div className="flex flex-col gap-3">
                                        <div className="bg-white p-2 rounded-lg border border-gray-200 shadow-sm">
                                            <div className="flex justify-between items-center mb-2">
                                                <span className="font-bold text-gray-900 text-xs">{t('debug.sections.moves')}</span>
                                            </div>
                                            <input
                                                type="text"
                                                placeholder={t('debug.placeholders.commandName', 'Command name')}
                                                value={moveArgs['__commandName'] || ''}
                                                onChange={(e) => handleArgChange('__commandName', e.target.value)}
                                                className="w-full px-2 py-1.5 text-xs border border-gray-200 rounded bg-gray-50 text-gray-900 focus:bg-white focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none transition-all placeholder:text-gray-400 mb-2"
                                            />
                                            <input
                                                type="text"
                                                placeholder={t('debug.placeholders.moveArgs')}
                                                value={moveArgs['__commandArgs'] || ''}
                                                onChange={(e) => handleArgChange('__commandArgs', e.target.value)}
                                                className="w-full px-2 py-1.5 text-xs border border-gray-200 rounded bg-gray-50 text-gray-900 focus:bg-white focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none transition-all placeholder:text-gray-400 mb-2"
                                            />
                                            <button
                                                onClick={() => {
                                                    const name = moveArgs['__commandName'];
                                                    if (name) executeMove(name);
                                                }}
                                                className="w-full px-3 py-1 bg-blue-600 text-white rounded text-xs font-bold hover:bg-blue-700 active:translate-y-0.5 transition-all shadow-sm shadow-blue-200"
                                            >
                                                {t('debug.actions.execute')}
                                            </button>
                                        </div>
                                    </div>
                                </div>

                                <div className="space-y-3">
                                    <h4 className="text-[10px] font-black text-gray-700 uppercase tracking-widest flex items-center gap-2">
                                        <span className="w-full h-px bg-gray-200"></span>
                                        {t('debug.sections.events')}
                                        <span className="w-full h-px bg-gray-200"></span>
                                    </h4>
                                    <div className="grid grid-cols-2 gap-2">
                                        {events?.endTurn && (
                                            <button onClick={() => events.endTurn()} className="px-3 py-2 bg-red-50 text-red-600 border border-red-200 rounded hover:bg-red-100 text-xs font-bold transition-all text-left flex items-center gap-2">
                                                {t('debug.events.endTurn')}
                                            </button>
                                        )}
                                        {events?.endPhase && (
                                            <button onClick={() => events.endPhase()} className="px-3 py-2 bg-orange-50 text-orange-600 border border-orange-200 rounded hover:bg-orange-100 text-xs font-bold transition-all text-left flex items-center gap-2">
                                                {t('debug.events.endPhase')}
                                            </button>
                                        )}
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* 数据选项卡 */}
                        {activeTab === 'state' && (
                            <div className="space-y-4">
                                <div className="bg-white p-3 rounded-lg border border-gray-200 shadow-sm space-y-2">
                                    <div className="flex justify-between text-xs border-b border-gray-100 pb-2">
                                        <span className="text-gray-700 font-bold">{t('debug.state.phase')}</span>
                                        <span className="font-mono bg-purple-100 text-purple-700 px-1.5 rounded">{G?.sys?.phase ?? ''}</span>
                                    </div>
                                    <div className="flex justify-between text-xs border-b border-gray-100 pb-2">
                                        <span className="text-gray-700 font-bold">{t('debug.state.turn')}</span>
                                        <span className="font-mono bg-blue-100 text-blue-700 px-1.5 rounded">{G?.sys?.turnNumber ?? 0}</span>
                                    </div>
                                    <div className="flex justify-between text-xs pt-1">
                                        <span className="text-gray-700 font-bold">{t('debug.state.activePlayer')}</span>
                                        <span className="font-mono bg-green-100 text-green-700 px-1.5 rounded">{G?.core?.currentPlayer ?? '-'}</span>
                                    </div>
                                </div>

                                <div className="space-y-2">
                                    <div className="flex items-center justify-between">
                                        <h4 className="text-[10px] font-bold text-gray-700 uppercase tracking-wider">{t('debug.state.gameState')}</h4>
                                        <div className="flex gap-1">
                                            <button
                                                data-testid="debug-state-copy"
                                                onClick={handleCopyState}
                                                className={`px-2 py-1 text-[10px] font-bold rounded transition-all ${
                                                    copySuccess
                                                        ? 'bg-green-500 text-white'
                                                        : 'bg-gray-200 text-gray-600 hover:bg-gray-300'
                                                }`}
                                            >
                                                {copySuccess
                                                    ? <><CheckCircle size={12} className="inline" /> {t('debug.state.copied')}</>
                                                    : <><Clipboard size={12} className="inline" /> {t('debug.state.copy')}</>}
                                            </button>
                                            <button
                                                data-testid="debug-state-toggle-input"
                                                onClick={() => setShowStateInput(!showStateInput)}
                                                className={`px-2 py-1 text-[10px] font-bold rounded transition-all ${
                                                    showStateInput
                                                        ? 'bg-blue-500 text-white'
                                                        : 'bg-gray-200 text-gray-600 hover:bg-gray-300'
                                                }`}
                                            >
                                                {showStateInput
                                                    ? <><X size={12} className="inline" /> {t('debug.state.cancelAssign')}</>
                                                    : <><Edit size={12} className="inline" /> {t('debug.state.assign')}</>}
                                            </button>
                                        </div>
                                    </div>
                                    
                                    {/* 赋值输入区域 */}
                                    {showStateInput && (
                                        <div className="bg-blue-50 p-2 rounded-lg border border-blue-200 space-y-2">
                                            <textarea
                                                data-testid="debug-state-input"
                                                value={stateInput}
                                                onChange={(e) => setStateInput(e.target.value)}
                                                placeholder={t('debug.state.pastePlaceholder')}
                                                className="w-full h-32 px-2 py-1.5 text-[10px] font-mono border border-blue-300 rounded bg-white resize-none focus:outline-none focus:ring-1 focus:ring-blue-500"
                                            />
                                            <div className="flex gap-2">
                                                <button
                                                    data-testid="debug-state-paste"
                                                    onClick={async () => {
                                                        try {
                                                            const text = await navigator.clipboard?.readText?.();
                                                            if (text) setStateInput(text);
                                                        } catch (err) {
                                                            console.error('粘贴失败:', err);
                                                        }
                                                    }}
                                                    className="flex-1 px-2 py-1.5 bg-gray-500 text-white rounded text-[10px] font-bold hover:bg-gray-600 flex items-center justify-center gap-1"
                                                >
                                                    <Clipboard size={12} />
                                                    {t('debug.state.pasteFromClipboard')}
                                                </button>
                                                <button
                                                    data-testid="debug-state-apply"
                                                    onClick={handleApplyState}
                                                    disabled={!stateInput.trim()}
                                                    className="flex-1 px-2 py-1.5 bg-blue-500 text-white rounded text-[10px] font-bold hover:bg-blue-600 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-1"
                                                >
                                                    <CheckCircle size={12} />
                                                    {t('debug.state.apply')}
                                                </button>
                                            </div>
                                            {applyError && (
                                                <p className="text-[10px] text-red-600 font-bold">{applyError}</p>
                                            )}
                                        </div>
                                    )}
                                    
                                    <pre
                                        data-testid="debug-state-json"
                                        className="text-[10px] leading-relaxed bg-gray-900 text-green-400 p-3 rounded-lg overflow-x-auto border border-gray-800 font-mono shadow-inner max-h-[300px]"
                                    >
                                        {JSON.stringify(G, null, 2)}
                                    </pre>
                                </div>
                            </div>
                        )}

                        {/* 系统选项卡 */}
                        {activeTab === 'controls' && (
                            <div className="space-y-4">
                                {/* 游戏专属调试工具 */}
                                {children && (
                                    <div className="space-y-3">
                                        {clientContext && adminDebugAvailable ? (
                                            <GameClientContext.Provider value={{ ...clientContext, dispatch: panelDispatch }}>
                                                {debugChildren}
                                            </GameClientContext.Provider>
                                        ) : debugChildren}
                                    </div>
                                )}

                                {aiSupport && (
                                    <div
                                        data-testid="debug-ai-support"
                                        className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm space-y-3"
                                    >
                                        <div className="flex items-center justify-between gap-3">
                                            <div className="text-[10px] font-black uppercase tracking-widest text-gray-700">
                                                {t('debug.ai.section')}
                                            </div>
                                            <span className="rounded bg-gray-100 px-2 py-1 text-[10px] font-bold text-gray-600">
                                                {t(
                                                    gameMode?.mode === 'local'
                                                        ? 'debug.ai.modes.local'
                                                        : 'debug.ai.modes.online',
                                                )}
                                            </span>
                                        </div>
                                        <div className="space-y-2">
                                            <div className="text-[10px] font-bold uppercase tracking-wider text-gray-500">
                                                {t('debug.ai.supportTitle')}
                                            </div>
                                            <div className="flex flex-wrap gap-2">
                                                {aiSupportItems.length > 0 ? aiSupportItems.map((label) => (
                                                    <span
                                                        key={label}
                                                        className="rounded-full border border-gray-200 bg-gray-50 px-2 py-1 text-[10px] font-bold text-gray-700"
                                                    >
                                                        {label}
                                                    </span>
                                                )) : (
                                                    <span className="text-xs text-gray-500">{t('lobby:ai.unsupported')}</span>
                                                )}
                                            </div>
                                        </div>
                                        {gameMode?.mode === 'local' && (
                                            <div className="space-y-2">
                                                <div className="text-[10px] font-bold uppercase tracking-wider text-gray-500">
                                                    {t('debug.ai.seatControllers')}
                                                </div>
                                                {Object.entries(aiSeatControllers).map(([seatId, controller]) => (
                                                    <div
                                                        key={seatId}
                                                        data-testid={`debug-ai-seat-controller-${seatId}`}
                                                        className="flex items-center justify-between rounded border border-gray-100 bg-gray-50 px-3 py-2 text-xs text-gray-700"
                                                    >
                                                        <span className="font-bold text-gray-900">{`P${seatId}`}</span>
                                                        <span>{formatSeatController(controller)}</span>
                                                    </div>
                                                ))}
                                                {Object.keys(aiSeatControllers).length === 0 && (
                                                    <p className="text-xs text-gray-500">{t('debug.ai.none')}</p>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                )}

                                <button
                                    disabled={isCreatingRoom}
                                    onClick={async () => {
                                        const isOnline = gameMode?.mode === 'online';
                                        let hasCurrentSeatCredentials = false;
                                        if (isOnline && currentMatchId && currentPlayerID) {
                                            try {
                                                const storedCreds = localStorage.getItem(`match_creds_${currentMatchId}`);
                                                if (storedCreds) {
                                                    const parsed = JSON.parse(storedCreds) as { credentials?: string } | null;
                                                    hasCurrentSeatCredentials = typeof parsed?.credentials === 'string'
                                                        && parsed.credentials.length > 0;
                                                }
                                            } catch {
                                                hasCurrentSeatCredentials = false;
                                            }
                                        }
                                        if (!confirmDestructiveRoomReset({
                                            isOnline,
                                            currentMatchId: currentMatchId ?? null,
                                            currentPlayerID,
                                            hasCurrentSeatCredentials,
                                            confirm: () => window.confirm(t('debug.reset.confirmDestroyCurrentRoom')),
                                        })) return;
                                        
                                        if (isOnline && gameId) {
                                            // 联机模式：先广播新房间，然后创建并跳转
                                            setIsCreatingRoom(true);
                                            try {
                                                const playerName = user?.username || getGuestName();
                                                const guestId = user?.id ? undefined : getGuestId();
                                                
                                                console.log('[DebugPanel] 开始创建新房间', { gameId, playerName, guestId });
                                                
                                                // 1. 创建新房间
                                                const createResult = await matchApi.createMatch(
                                                    gameId,
                                                    { numPlayers: 2, setupData: guestId ? { guestId } : undefined },
                                                    token ? { headers: { Authorization: `Bearer ${token}` } } : undefined
                                                );
                                                
                                                console.log('[DebugPanel] 房间创建成功', { matchID: createResult.matchID });
                                                
                                                // 使用 claim-seat 而不是 joinMatch，因为 joinMatch 不支持传递认证信息
                                                const { playerCredentials: newCredentials } = await matchApi.claimSeat(
                                                    gameId,
                                                    createResult.matchID,
                                                    '0',
                                                    {
                                                        token: token ?? undefined,
                                                        guestId: guestId ?? undefined,
                                                        playerName,
                                                    }
                                                );
                                                
                                                console.log('[DebugPanel] 加入房间成功');
                                                
                                                // 2. 广播新房间地址给其他玩家（在跳转前广播）
                                                const newRoomUrl = `/play/${gameId}/match/${createResult.matchID}`;
                                                matchSocket.broadcastNewRoom(newRoomUrl);
                                                
                                                // 3. 退出旧房间并准备延迟销毁（如果有凭据）
                                                let oldCredentials: string | null = null;
                                                if (currentMatchId && currentPlayerID) {
                                                    const storedCreds = localStorage.getItem(`match_creds_${currentMatchId}`);
                                                    if (storedCreds) {
                                                        try {
                                                            const parsed = JSON.parse(storedCreds) as { credentials?: string } | null;
                                                            oldCredentials = parsed?.credentials ?? null;
                                                            if (oldCredentials) {
                                                                await matchApi.leaveMatch(gameId, currentMatchId, {
                                                                    playerID: currentPlayerID,
                                                                    credentials: oldCredentials,
                                                                });
                                                            }
                                                        } catch (leaveError) {
                                                            console.warn('[DebugPanel] 离开旧房间失败（可忽略）:', leaveError);
                                                        }
                                                        localStorage.removeItem(`match_creds_${currentMatchId}`);
                                                    }
                                                }

                                                // 延迟销毁旧房间（仅当有凭据时）
                                                if (currentMatchId && currentPlayerID && oldCredentials) {
                                                    const delayMs = 8000;
                                                    window.setTimeout(() => {
                                                        void destroyMatch(gameId, currentMatchId, currentPlayerID, oldCredentials);
                                                    }, delayMs);
                                                }
                                                
                                                // 4. 保存新凭据
                                                persistMatchCredentials(createResult.matchID, {
                                                    playerID: '0',
                                                    credentials: newCredentials,
                                                    matchID: createResult.matchID,
                                                    gameName: gameId,
                                                    playerName,
                                                });
                                                
                                                console.log('[DebugPanel] 准备跳转到新房间', { url: newRoomUrl });
                                                
                                                // 5. 跳转到新房间
                                                navigate(`${newRoomUrl}?playerID=0`);
                                            } catch (error) {
                                                console.error('[DebugPanel] 创建房间失败:', error);
                                                toast.error(`创建房间失败: ${error instanceof Error ? error.message : String(error)}`);
                                            } finally {
                                                setIsCreatingRoom(false);
                                            }
                                        } else {
                                            // 本地模式：生成新种子并导航到新房间
                                            const newSeed = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
                                            const currentPath = window.location.pathname;
                                            const newUrl = `${currentPath}?seed=${newSeed}`;
                                            window.location.href = newUrl;
                                        }
                                    }}
                                    className="w-full py-3 bg-red-600 hover:bg-red-700 disabled:bg-red-400 text-white rounded-lg shadow-md font-bold text-xs flex items-center justify-center gap-2 transition-all active:scale-95"
                                >
                                    {isCreatingRoom ? t('debug.reset.creating') : (gameMode?.mode === 'online' ? t('debug.reset.newRoom') : t('debug.reset.button'))}
                                </button>

                                <div className="bg-blue-50 p-4 rounded-lg text-xs text-blue-700 border border-blue-100">
                                    <p className="mb-2 font-bold">{t('debug.reset.hintTitle')}</p>
                                    <p>{t('debug.reset.hintDescription')}</p>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            )}
        </>,
        document.body,
    );
};

export default GameDebugPanel;
