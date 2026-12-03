/**
 * 游戏状态同步客户端
 *
 * 基于 socket.io 实现：
 * - 连接 /game namespace → 发送 sync → 接收状态
 * - 发送命令 → 接收状态更新
 * - 自动重连 + 凭证验证
 */

import { io, type Socket } from 'socket.io-client';
import msgpackParser from 'socket.io-msgpack-parser';
import type { FeedbackReplayCaptureRequest, FeedbackReplayCaptureResult } from './feedbackReplayCaptureTypes';
import { SOCKET_CONNECT_TIMEOUT_MS, getSocketIoTransports, shouldTryAllSocketTransports } from '../../lib/socketConnectionConfig';
import type {
    MatchPlayerInfo,
    ServerToClientEvents,
    ClientToServerEvents,
    StateUpdateMeta,
    RandomSyncMeta,
    BatchDispatchMeta,
    CommandDispatchMeta,
    MatchUiEvent,
    ManualForceEndAiPhaseResult,
    OnlineAiClientPatchIssue,
    OnlineAiClientStateEventKind,
} from './protocol';
import { applyPatches } from './patch';

// ============================================================================
// 客户端配置
// ============================================================================

export interface GameTransportClientConfig {
    /** 服务端地址（如 '' 表示同源，或 'http://localhost:8000'） */
    server: string;
    /** 对局 ID */
    matchID: string;
    /** 玩家 ID（观战者为 null） */
    playerID: string | null;
    /** 认证凭证 */
    credentials?: string;
    /** 获取当前登录 token；管理员角色由服务端按请求时数据库状态校验。 */
    getAdminDebugToken?: () => string | null;
    /** 状态更新回调 */
    onStateUpdate?: (
        state: unknown,
        matchPlayers: MatchPlayerInfo[],
        meta?: StateUpdateMeta,
        randomMeta?: RandomSyncMeta,
    ) => void;
    /** 连接状态变更回调 */
    onConnectionChange?: (connected: boolean) => void;
    /** 玩家连接/断开回调 */
    onPlayerConnectionChange?: (playerID: string, connected: boolean) => void;
    /** 错误回调 */
    onError?: (error: string) => void;
    /** 与原命令关联的权威版本拒绝。 */
    onCommandRejected?: (commandId: string, reason: 'stale_state') => void;
    /** 命令处理结果确认；超时不会自动重放命令。 */
    onCommandResult?: (commandId: string, accepted: boolean) => void;
    onCommandAckTimeout?: (commandId: string) => void;
    /** 同步已结束，但较旧的快照未覆盖现有权威状态。 */
    onSyncSettled?: () => void;
    onAdminDebugAccessChange?: (allowed: boolean) => void;
    /** 调试事件回调 */
    onDebugEvent?: (event: {
        stage: 'sync-requested' | 'sync-received' | 'sync-timeout' | 'patch-discontinuity' | 'patch-apply-failed' | 'reconnect-requested';
        reason?: string;
        retryCount?: number;
        maxRetries?: number;
        expectedStateID?: number | null;
        receivedStateID?: number | null;
        error?: string;
    }) => void;
}

// ============================================================================
// 客户端状态
// ============================================================================

export type ClientConnectionState = 'disconnected' | 'connecting' | 'connected';

// ============================================================================
// GameTransportClient
// ============================================================================

export class GameTransportClient {
    private readonly stateUpdateSubscribers = new Set<(state: unknown) => void>();
    private readonly errorSubscribers = new Set<(error: string) => void>();
    private readonly uiEventSubscribers = new Set<(event: MatchUiEvent) => void>();
    private socket: Socket<ServerToClientEvents, ClientToServerEvents> | null = null;
    private readonly config: GameTransportClientConfig;
    private _connectionState: ClientConnectionState = 'disconnected';
    private _latestState: unknown = null;
    private _matchPlayers: MatchPlayerInfo[] = [];
    private _destroyed = false;
    private readonly commandAckTimers = new Map<string, ReturnType<typeof setTimeout>>();
    /** 最近一次成功处理的 stateID，用于增量同步连续性校验 */
    private _lastReceivedStateID: number | null = null;
    /** 正在等待全量权威状态；此期间禁止用旧 stateID 继续发命令。 */
    private _syncInFlight = false;
    private _needsAuthoritativeSync = false;
    private _syncRequestedMinStateID: number | null = null;
    private _syncTimer: ReturnType<typeof setTimeout> | null = null;
    private _syncRetries = 0;
    private _syncReconnectAttempted = false;
    private _healthCheckTimer: ReturnType<typeof setInterval> | null = null;
    private _terminalError: string | null = null;
    private _lastStateEventKind: OnlineAiClientStateEventKind = 'none';
    private _lastStateEventStateID: number | null = null;
    private _lastStateEventAt: number | null = null;
    private _lastSyncRequestReason: string | null = null;
    private _lastSyncRequestedAt: number | null = null;
    private _lastPatchIssue: OnlineAiClientPatchIssue | null = null;
    private static readonly SYNC_TIMEOUT_MS = 5000;
    private static readonly SYNC_MAX_RETRIES = 5;
    private static readonly HEALTH_CHECK_INTERVAL_MS = 30000; // 30秒检查一次
    private static readonly TERMINAL_ERRORS = new Set(['match_not_found', 'unauthorized']);
    private static readonly COMMAND_REJECTION_RESYNC_ERRORS = new Set(['stale_state', 'player_mismatch']);
    private static readonly COMMAND_ACK_TIMEOUT_MS = 15000;

    constructor(config: GameTransportClientConfig) {
        this.config = config;
    }

    /** 当前连接状态 */
    get connectionState(): ClientConnectionState {
        return this._connectionState;
    }

    /** 是否已连接 */
    get isConnected(): boolean {
        return this._connectionState === 'connected';
    }

    /** 最近一次收到的权威 stateID；连续乐观命令用它计算下一条命令的前置版本。 */
    get lastReceivedStateID(): number | null {
        return this._lastReceivedStateID;
    }

    /** 是否可以立即发送玩家命令。用于乐观预测前的入口检查。 */
    canSendCommand(): boolean {
        return Boolean(this.socket)
            && !this._destroyed
            && !this._syncInFlight
            && !this._needsAuthoritativeSync
            && this._connectionState === 'connected';
    }

    get isSyncInFlight(): boolean { return this._syncInFlight; }

    captureFeedbackReplay(request: FeedbackReplayCaptureRequest): Promise<FeedbackReplayCaptureResult> {
        if (!this.socket || this._destroyed || this._connectionState !== 'connected' || !this.config.playerID) {
            return Promise.resolve({ accepted: false });
        }
        return new Promise(resolve => {
            const timer = setTimeout(() => resolve({ accepted: false }), 8000);
            this.socket!.emit('feedback:capture', this.config.matchID, request, this.config.credentials, result => {
                clearTimeout(timer);
                resolve(result);
            });
        });
    }

    /** 最新游戏状态 */
    get latestState(): unknown {
        return this._latestState;
    }

    subscribeStateUpdate(listener: (state: unknown) => void): () => void {
        this.stateUpdateSubscribers.add(listener);
        return () => {
            this.stateUpdateSubscribers.delete(listener);
        };
    }

    subscribeError(listener: (error: string) => void): () => void {
        this.errorSubscribers.add(listener);
        return () => {
            this.errorSubscribers.delete(listener);
        };
    }

    private notifyErrorSubscribers(error: string): void {
        for (const subscriber of this.errorSubscribers) {
            try {
                subscriber(error);
            } catch {
                // 调试/辅助订阅者异常不应影响主错误处理链路
            }
        }
    }

    private notifyStateUpdateSubscribers(state: unknown): void {
        for (const subscriber of this.stateUpdateSubscribers) {
            try {
                subscriber(state);
            } catch {
                // 调试/辅助订阅者异常不应影响主同步链路
            }
        }
    }

    subscribeUiEvent(listener: (event: MatchUiEvent) => void): () => void {
        this.uiEventSubscribers.add(listener);
        return () => {
            this.uiEventSubscribers.delete(listener);
        };
    }

    private notifyUiEventSubscribers(event: MatchUiEvent): void {
        for (const subscriber of this.uiEventSubscribers) {
            try {
                subscriber(event);
            } catch {
                // 临时 UI 订阅者异常不应影响权威状态同步。
            }
        }
    }

    private updateKnownPlayerConnection(playerID: string, connected: boolean): void {
        let changed = false;
        const nextPlayers = this._matchPlayers.map((player) => {
            if (String(player.id) !== String(playerID)) {
                return player;
            }
            if (player.isConnected === connected) {
                return player;
            }
            changed = true;
            return {
                ...player,
                isConnected: connected,
            };
        });
        if (changed) {
            this._matchPlayers = nextPlayers;
        }
    }

    /** 对局玩家信息 */
    get matchPlayers(): MatchPlayerInfo[] {
        return this._matchPlayers;
    }

    /**
     * 获取底层 socket 实例（仅供测试使用）
     * 
     * @internal
     */
    getSocket(): Socket<ServerToClientEvents, ClientToServerEvents> | null {
        return this.socket;
    }

    /**
     * 更新本地缓存的最新状态
     *
     * 仅允许回写“服务端权威态”，作为后续 state:patch 的 apply 基线。
     * 不要传入经过 reconcile / filter / UI 修饰后的渲染态，否则会污染 patch base。
     */
    updateLatestState(state: unknown): void {
        this._latestState = state;
    }

    /** 连接到服务端 */
    connect(): void {
        if (this._destroyed || this.socket) return;

        this._connectionState = 'connecting';
        this.config.onConnectionChange?.(false);

        const socket: Socket<ServerToClientEvents, ClientToServerEvents> = io(
            `${this.config.server}/game`,
            {
                parser: msgpackParser,
                transports: getSocketIoTransports(),
                tryAllTransports: shouldTryAllSocketTransports(),
                reconnection: true,
                reconnectionAttempts: Infinity,
                reconnectionDelay: 1000,
                reconnectionDelayMax: 5000,
                autoConnect: true,
                timeout: SOCKET_CONNECT_TIMEOUT_MS,
            },
        );

        this.socket = socket;

        socket.on('connect', () => {
            if (this._destroyed) return;
            this._terminalError = null;
            if (!this._syncReconnectAttempted) this._syncRetries = 0;
            // 连接后立即发送 sync 请求
            this.sendSync('socket-connect');
            this.requestAdminDebugAccess();
        });

        socket.on('state:sync', (matchID, state, matchPlayers, randomMeta, syncMeta) => {
            if (this._destroyed || matchID !== this.config.matchID) return;
            // 多次强制 resync 可能交错返回；旧的全量快照不能覆盖已经收到的更新。
            if (
                typeof syncMeta?.stateID === 'number'
                && this._lastReceivedStateID !== null
                && syncMeta.stateID < this._lastReceivedStateID
            ) {
                if (this._syncRequestedMinStateID !== null && syncMeta.stateID < this._syncRequestedMinStateID) return;
                this.clearSyncTimer();
                this._syncRetries = 0;
                this._syncInFlight = false;
                this._needsAuthoritativeSync = false;
                this._syncRequestedMinStateID = null;
                const wasConnected = this._connectionState === 'connected';
                this._connectionState = 'connected';
                this._syncReconnectAttempted = false;
                if (!wasConnected) this.config.onConnectionChange?.(true);
                this.config.onSyncSettled?.();
                return;
            }
            this.clearSyncTimer();
            this._syncRetries = 0;
            this._syncInFlight = false;
            this._needsAuthoritativeSync = false;
            this._syncRequestedMinStateID = null;
            this._syncReconnectAttempted = false;
            this._connectionState = 'connected';
            this._latestState = state;
            this._matchPlayers = matchPlayers;
            // sync 是全量权威态，收到后立即建立 patch 连续性校验基线
            this._lastReceivedStateID = syncMeta?.stateID ?? null;
            this.recordStateEvent('sync', this._lastReceivedStateID);
            this.config.onDebugEvent?.({
                stage: 'sync-received',
                receivedStateID: syncMeta?.stateID ?? null,
            });
            this.config.onConnectionChange?.(true);
            this.config.onStateUpdate?.(state, matchPlayers, syncMeta, randomMeta);
            this.notifyStateUpdateSubscribers(state);
        });

        socket.on('state:update', (matchID, state, matchPlayers, meta) => {
            if (this._destroyed || matchID !== this.config.matchID) return;
            // 全量更新同样必须单调；网络/并发广播乱序时丢弃旧快照，
            // 避免客户端把已恢复的阶段回退成 main1 等旧阶段。
            if (
                typeof meta?.stateID === 'number'
                && this._lastReceivedStateID !== null
                && meta.stateID < this._lastReceivedStateID
            ) {
                return;
            }
            this._latestState = state;
            this._matchPlayers = matchPlayers;
            // 全量事件更新时同步 stateID，为后续增量 patch 建立基线
            if (meta?.stateID !== undefined) {
                this._lastReceivedStateID = meta.stateID;
            }
            this.recordStateEvent('update', this._lastReceivedStateID);
            this.config.onStateUpdate?.(state, matchPlayers, meta);
            this.notifyStateUpdateSubscribers(state);
        });

        socket.on('state:patch', (matchID, patches, matchPlayers, meta) => {
            if (this._destroyed || matchID !== this.config.matchID) return;

            // 投影视图可能因权限裁剪而跳过若干全局 stateID；只要 patch 能基于
            // 当前投影成功应用，就不应因合法的可见性间隙触发 5 秒级全量同步。
            if (this._lastReceivedStateID !== null && meta.stateID !== this._lastReceivedStateID + 1) {
                if (meta.stateID < this._lastReceivedStateID) {
                    this.sendSync('stale-stateid');
                    return;
                }
                console.warn('[GameTransportClient] stateID 存在可见性间隙，继续应用 patch', {
                    matchID,
                    expected: this._lastReceivedStateID + 1,
                    received: meta.stateID,
                });
                this.config.onDebugEvent?.({
                    stage: 'patch-discontinuity',
                    reason: 'stateid-discontinuity',
                    expectedStateID: this._lastReceivedStateID + 1,
                    receivedStateID: meta.stateID,
                });
                this._lastPatchIssue = {
                    kind: 'discontinuity',
                    expectedStateID: this._lastReceivedStateID + 1,
                    receivedStateID: meta.stateID,
                    at: Date.now(),
                };
            }

            // 应用 patch
            const result = applyPatches(this._latestState, patches);

            if (!result.success) {
                console.warn('[GameTransportClient] patch 应用失败，请求 resync', {
                    matchID,
                    error: result.error,
                });
                this.config.onDebugEvent?.({
                    stage: 'patch-apply-failed',
                    reason: 'patch-apply-failed',
                    error: result.error,
                    receivedStateID: meta.stateID,
                });
                this._lastPatchIssue = {
                    kind: 'apply-failed',
                    receivedStateID: meta.stateID,
                    error: result.error ?? null,
                    at: Date.now(),
                };
                this.sendSync('patch-apply-failed');
                return;
            }

            // 更新本地状态和 stateID
            this._latestState = result.state;
            this._lastReceivedStateID = meta.stateID;
            this._matchPlayers = matchPlayers;
            this.recordStateEvent('patch', this._lastReceivedStateID);

            // 传递给上层，与 state:update 行为一致
            this.config.onStateUpdate?.(result.state!, matchPlayers, meta);
            this.notifyStateUpdateSubscribers(result.state!);
        });

        socket.on('error', (matchID, error) => {
            if (this._destroyed || matchID !== this.config.matchID) return;
            this.notifyErrorSubscribers(error);
            if (GameTransportClient.TERMINAL_ERRORS.has(error)) {
                this.handleTerminalError(error);
            } else if (GameTransportClient.COMMAND_REJECTION_RESYNC_ERRORS.has(error)) {
                // 服务端拒绝说明本地命令所依据的状态可能已经落后；
                // 在新的全量状态回来前禁止继续发送旧命令，避免连续 stale_state / player_mismatch。
                this.sendSync(`command-rejected:${error}`);
            }
            this.config.onError?.(error);
        });

        socket.on('command:rejected', (matchID, commandId, reason) => {
            if (this._destroyed || matchID !== this.config.matchID) return;
            this.config.onCommandRejected?.(commandId, reason);
        });

        socket.on('player:connected', (matchID, playerID) => {
            if (this._destroyed || matchID !== this.config.matchID) return;
            this.updateKnownPlayerConnection(playerID, true);
            this.config.onPlayerConnectionChange?.(playerID, true);
        });

        socket.on('player:disconnected', (matchID, playerID) => {
            if (this._destroyed || matchID !== this.config.matchID) return;
            this.updateKnownPlayerConnection(playerID, false);
            this.config.onPlayerConnectionChange?.(playerID, false);
        });

        socket.on('ui:event', (matchID, event) => {
            if (this._destroyed || matchID !== this.config.matchID) return;
            this.notifyUiEventSubscribers(event);
        });

        socket.on('disconnect', () => {
            if (this._destroyed) return;
            this.clearSyncTimer();
            this._syncInFlight = false;
            this._syncRequestedMinStateID = null;
            this._connectionState = 'disconnected';
            this.config.onAdminDebugAccessChange?.(false);
            this.config.onConnectionChange?.(false);
        });

        // 启动健康检查
        this.setupHealthCheck();
    }

    /** 发送命令 */
    sendCommand(
        commandType: string,
        payload: unknown,
        dispatchContext?: Pick<CommandDispatchMeta, 'onlineAiAttemptKey' | 'expectedStateID' | 'commandId'>,
    ): boolean {
        if (!this.socket || this._destroyed) return false;
        if (this._syncInFlight || this._needsAuthoritativeSync) {
            console.warn('[GameTransportClient] 全量同步进行中，命令被延后丢弃', {
                commandType,
                matchID: this.config.matchID,
            });
            return false;
        }
        // 检查连接状态：只有在完成 sync 握手后才能发送命令
        if (this._connectionState !== 'connected') {
            console.warn('[GameTransportClient] 连接未就绪，命令被忽略', {
                commandType,
                connectionState: this._connectionState,
                matchID: this.config.matchID,
            });
            this.config.onError?.('not_connected');
            return false;
        }
        const commandMeta: CommandDispatchMeta = {
            expectedStateID: dispatchContext?.expectedStateID ?? this._lastReceivedStateID ?? undefined,
            ...(dispatchContext?.commandId ? { commandId: dispatchContext.commandId } : {}),
            ...(dispatchContext?.onlineAiAttemptKey
                ? {
                    onlineAiAttemptKey: dispatchContext.onlineAiAttemptKey,
                    clientTransport: this.buildOnlineAiClientTransportDiagnostics(),
                }
                : {}),
        };
        if (dispatchContext?.commandId) {
            const timer = setTimeout(() => {
                this.commandAckTimers.delete(dispatchContext.commandId!);
                if (!this._destroyed) this.config.onCommandAckTimeout?.(dispatchContext.commandId!);
            }, GameTransportClient.COMMAND_ACK_TIMEOUT_MS);
            this.commandAckTimers.set(dispatchContext.commandId, timer);
        }
        this.socket.emit(
            'command',
            this.config.matchID,
            commandType,
            payload,
            this.config.credentials,
            commandMeta,
            (result) => {
                if (dispatchContext?.commandId) {
                    const timer = this.commandAckTimers.get(dispatchContext.commandId);
                    if (timer) clearTimeout(timer);
                    this.commandAckTimers.delete(dispatchContext.commandId);
                    this.config.onCommandResult?.(dispatchContext.commandId, result.accepted);
                }
            },
        );
        return true;
    }

    /** 查询当前登录账号的管理员调试权限；结果只用于控制面板显示。 */
    requestAdminDebugAccess(): boolean {
        if (!this.socket || this._destroyed) return false;
        this.socket.emit(
            'admin-debug:access',
            this.config.getAdminDebugToken?.() ?? null,
            (result) => this.config.onAdminDebugAccessChange?.(result?.allowed === true),
        );
        return true;
    }

    /** 发送管理员调试命令；服务端仍会为每条命令重新校验 token 和当前角色。 */
    sendAdminDebugCommand(
        commandType: string,
        payload: unknown,
    ): boolean {
        if (
            !this.socket
            || this._destroyed
            || this._syncInFlight
            || this._needsAuthoritativeSync
            || this._connectionState !== 'connected'
        ) {
            return false;
        }
        this.socket.emit(
            'admin-debug:command',
            this.config.matchID,
            commandType,
            payload,
            this.config.getAdminDebugToken?.() ?? null,
            (result) => {
                if (result?.accepted === true) return;
                if (result?.reason === 'unauthorized') {
                    this.config.onAdminDebugAccessChange?.(false);
                }
                if (result?.reason) this.config.onError?.(`admin_debug_${result.reason}`);
            },
        );
        return true;
    }

    /**
     * 请求服务端完成一个 AI seat 的人工准备选择。
     * 请求只表达座位、动作类别与选择项，正式游戏命令由服务端按权威状态生成。
     */
    requestManualSetupSelection(
        request: import('./protocol').ManualSetupSelectionRequest,
        onResult?: (result: import('./protocol').ManualSetupSelectionResult) => void,
    ): boolean {
        if (!this.socket || this._destroyed || this._syncInFlight || this._needsAuthoritativeSync || this._connectionState !== 'connected') {
            return false;
        }
        this.socket.emit(
            'manual-setup-selection',
            this.config.matchID,
            request,
            this.config.credentials,
            onResult,
        );
        return true;
    }

    /** 请求服务端按当前权威状态立即恢复 / 强制收口 AI 阶段。 */
    requestForceEndAiPhase(onResult?: (result: ManualForceEndAiPhaseResult) => void): boolean {
        if (!this.socket || this._destroyed || this._syncInFlight || this._needsAuthoritativeSync || this._connectionState !== 'connected') {
            return false;
        }
        this.socket.emit(
            'manual-force-end-ai-phase',
            this.config.matchID,
            this.config.credentials,
            onResult,
        );
        return true;
    }

    /** 发送临时 UI 事件；不进入权威游戏状态。 */
    sendUiEvent(eventType: string, payload: unknown): void {
        if (!this.socket || this._destroyed || this._connectionState !== 'connected') return;
        this.socket.emit(
            'ui:event',
            this.config.matchID,
            eventType,
            payload,
            this.config.credentials,
        );
    }

    /**
     * 发送批量命令（Task 8）
     * 
     * @param batchId 批次 ID
     * @param commands 命令数组
     * @param onConfirmed 批次确认回调（返回权威状态）
     * @param onRejected 批次拒绝回调
     */
    sendBatch(
        batchId: string,
        commands: Array<{ type: string; payload: unknown }>,
        onConfirmed?: (state: unknown) => void,
        onRejected?: (reason: string) => void,
        dispatchContext?: Pick<BatchDispatchMeta, 'onlineAiAttemptKey' | 'expectedStateID'>,
    ): boolean {
        if (!this.socket || this._destroyed) return false;
        if (this._syncInFlight || this._needsAuthoritativeSync) {
            console.warn('[GameTransportClient] 全量同步进行中，批量命令被延后丢弃', {
                batchId,
                commandCount: commands.length,
                matchID: this.config.matchID,
            });
            return false;
        }
        // 检查连接状态：只有在完成 sync 握手后才能发送命令
        if (this._connectionState !== 'connected') {
            console.warn('[GameTransportClient] 连接未就绪，批量命令被拒绝', {
                batchId,
                commandCount: commands.length,
                connectionState: this._connectionState,
                matchID: this.config.matchID,
            });
            onRejected?.('not_connected');
            return false;
        }

        // 注册一次性监听器
        const confirmHandler = (matchID: string, receivedBatchId: string, state: unknown) => {
            if (matchID !== this.config.matchID || receivedBatchId !== batchId) return;
            this.socket?.off('batch:confirmed', confirmHandler);
            this.socket?.off('batch:rejected', rejectHandler);
            this.socket?.off('disconnect', disconnectHandler);
            onConfirmed?.(state);
        };

        const rejectHandler = (matchID: string, receivedBatchId: string, reason: string) => {
            if (matchID !== this.config.matchID || receivedBatchId !== batchId) return;
            this.socket?.off('batch:confirmed', confirmHandler);
            this.socket?.off('batch:rejected', rejectHandler);
            this.socket?.off('disconnect', disconnectHandler);
            onRejected?.(reason);
        };

        // socket 断开时清理监听器，避免永久泄漏
        const disconnectHandler = () => {
            this.socket?.off('batch:confirmed', confirmHandler);
            this.socket?.off('batch:rejected', rejectHandler);
            onRejected?.('disconnected');
        };

        this.socket.on('batch:confirmed', confirmHandler);
        this.socket.on('batch:rejected', rejectHandler);
        this.socket.once('disconnect', disconnectHandler);

        // 发送批次
        const batchMeta: BatchDispatchMeta = {
            expectedStateID: dispatchContext?.expectedStateID ?? this._lastReceivedStateID ?? undefined,
            ...(dispatchContext?.onlineAiAttemptKey
                ? {
                    onlineAiAttemptKey: dispatchContext.onlineAiAttemptKey,
                    clientTransport: this.buildOnlineAiClientTransportDiagnostics(),
                }
                : {}),
        };
        this.socket.emit(
            'batch',
            this.config.matchID,
            batchId,
            commands,
            this.config.credentials,
            batchMeta,
        );
        return true;
    }

    /** 断开连接并清理资源 */
    disconnect(): void {
        this._destroyed = true;
        for (const timer of this.commandAckTimers.values()) clearTimeout(timer);
        this.commandAckTimers.clear();
        this.clearSyncTimer();
        this._syncInFlight = false;
        this._syncRequestedMinStateID = null;
        this._syncRetries = 0;
        this.clearHealthCheck();
        if (this.socket) {
            this.socket.removeAllListeners();
            this.socket.disconnect();
            this.socket = null;
        }
        this._connectionState = 'disconnected';
    }

    /**
     * 兼容旧调用点：历史代码仍使用 destroy() 释放客户端。
     * 当前语义等同于 disconnect()。
     */
    destroy(): void {
        this.disconnect();
    }

    /**
     * 主动重新同步状态
     *
     * 页面恢复可见时调用：浏览器后台标签页可能冻结 JS 执行，
     * 导致 state:update 消息虽到达 WebSocket 缓冲区但回调未执行，
     * 或心跳超时导致静默断线。重新 sync 确保状态最新。
     */
    resync(options?: { force?: boolean }): void {
        if (this._destroyed || this._terminalError || !this.socket) return;
        if (this._syncInFlight && this._lastReceivedStateID !== null && !options?.force) return;
        this._syncRetries = 0;
        this._syncReconnectAttempted = false;
        if (this.socket.connected) {
            // 连接正常：直接发送 sync 获取最新状态
            // 命令拒绝已经触发同步时，合并上层 recovery 的重复 resync；
            // 初始同步尚未建立 stateID 基线时仍允许手动重发。
            this.sendSync(options?.force ? 'forced-manual-resync' : 'manual-resync');
        } else {
            // 连接已断：强制重连（socket.io 可能因后台节流未及时重连）
            this.config.onDebugEvent?.({
                stage: 'reconnect-requested',
                reason: 'manual-resync-disconnected',
            });
            this.socket.connect();
        }
    }

    /** 发送 sync 请求并启动超时重试 */
    private sendSync(reason: string): void {
        if (this._destroyed || this._terminalError || !this.socket?.connected) return;
        this._syncInFlight = true;
        this._syncRequestedMinStateID = this._lastReceivedStateID;
        this._lastSyncRequestReason = reason;
        this._lastSyncRequestedAt = Date.now();
        this.clearSyncTimer();
        this.config.onDebugEvent?.({
            stage: 'sync-requested',
            reason,
            retryCount: this._syncRetries,
            expectedStateID: this._lastReceivedStateID ?? null,
        });
        this.socket.emit(
            'sync',
            this.config.matchID,
            this.config.playerID,
            this.config.credentials,
        );
        // 如果 SYNC_TIMEOUT_MS 内没收到 state:sync，自动重试
        this._syncTimer = setTimeout(() => {
            if (this._destroyed) return;
            this._syncRetries += 1;
            this.config.onDebugEvent?.({
                stage: 'sync-timeout',
                reason,
                retryCount: this._syncRetries,
                maxRetries: GameTransportClient.SYNC_MAX_RETRIES,
                expectedStateID: this._lastReceivedStateID ?? null,
            });
            if (this._syncRetries <= GameTransportClient.SYNC_MAX_RETRIES) {
                if (this._syncRetries === 2 && !this._syncReconnectAttempted && this.socket?.connected) {
                    this._syncReconnectAttempted = true;
                    this.socket.disconnect();
                    this.socket.connect();
                    return;
                }
                console.warn(`[GameTransport] sync 超时，重试 ${this._syncRetries}/${GameTransportClient.SYNC_MAX_RETRIES}`);
                this.sendSync(`retry-after-timeout:${reason}`);
            } else {
                console.error(`[GameTransport] sync 重试耗尽，matchID=${this.config.matchID}`);
                this.clearSyncTimer();
                this._syncInFlight = false;
                this._syncRetries = 0;
                this._syncReconnectAttempted = false;
                this._needsAuthoritativeSync = true;
                this.config.onError?.('sync_timeout');
            }
        }, GameTransportClient.SYNC_TIMEOUT_MS);
    }

    private clearSyncTimer(): void {
        if (this._syncTimer) {
            clearTimeout(this._syncTimer);
            this._syncTimer = null;
        }
    }

    private recordStateEvent(
        kind: Exclude<OnlineAiClientStateEventKind, 'none'>,
        stateID: number | null,
    ): void {
        this._lastStateEventKind = kind;
        this._lastStateEventStateID = stateID;
        this._lastStateEventAt = Date.now();
    }

    private buildOnlineAiClientTransportDiagnostics() {
        return {
            sentAt: Date.now(),
            lastStateEventKind: this._lastStateEventKind,
            lastStateEventStateID: this._lastStateEventStateID,
            lastStateEventAt: this._lastStateEventAt,
            syncInFlight: this._syncInFlight,
            lastSyncRequestReason: this._lastSyncRequestReason,
            lastSyncRequestedAt: this._lastSyncRequestedAt,
            lastPatchIssue: this._lastPatchIssue,
        };
    }

    /** 更新玩家 ID（调试面板切换视角时使用） */
    updatePlayerID(playerID: string | null): void {
        (this.config as { playerID: string | null }).playerID = playerID;
        // 重新 sync 以获取新视角的状态
        if (this.socket?.connected) {
            this.sendSync('update-player-id');
        }
    }

    /**
     * 启动健康检查（定期检查连接状态并主动重连）
     */
    private setupHealthCheck(): void {
        if (this._healthCheckTimer) return;
        
        this._healthCheckTimer = setInterval(() => {
            if (this._destroyed || this._terminalError || !this.socket) return;
            
            // 检查连接状态
            if (!this.socket.connected) {
                console.log('[GameTransport] 健康检查发现断开，尝试重连');
                try {
                    this.socket.connect();
                } catch (error) {
                    console.error('[GameTransport] 重连失败:', error);
                }
            }
        }, GameTransportClient.HEALTH_CHECK_INTERVAL_MS);
        
        console.log(`[GameTransport] 健康检查已启动 (间隔: ${GameTransportClient.HEALTH_CHECK_INTERVAL_MS}ms)`);
    }

    private handleTerminalError(error: string): void {
        if (this._terminalError) return;
        this._terminalError = error;
        this.clearSyncTimer();
        this.clearHealthCheck();
        this._syncRetries = 0;
        this._connectionState = 'disconnected';
        this._syncInFlight = false;
        this._syncRequestedMinStateID = null;
        this.config.onConnectionChange?.(false);
        if (this.socket) {
            this.socket.removeAllListeners();
            this.socket.disconnect();
            this.socket = null;
        }
    }

    /**
     * 清理健康检查定时器
     */
    private clearHealthCheck(): void {
        if (this._healthCheckTimer) {
            clearInterval(this._healthCheckTimer);
            this._healthCheckTimer = null;
            console.log('[GameTransport] 健康检查已停止');
        }
    }
}
