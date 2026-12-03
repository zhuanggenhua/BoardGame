import {
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
} from 'react';
import type { MatchState } from '../types';
import type { EngineSystem } from '../systems/types';
import { TestHarness, isTestEnvironment } from '../testing';
import { INTERACTION_COMMANDS, refreshInteractionOptions } from '../systems/InteractionSystem';
import { UNDO_COMMANDS } from '../systems/UndoSystem';
import { getTransportBatchCommands, TRANSPORT_BATCH_COMMAND } from '../batchDispatchCommand';
import type {
    ManualForceEndAiPhaseResult,
    ManualSetupSelectionRequest,
    ManualSetupSelectionResult,
    MatchPlayerInfo,
} from './protocol';
import type { GameEngineConfig } from './engineConfig';
import { GameTransportClient } from './client';
import type { LatencyOptimizationConfig } from './latency/types';
import { createOptimisticEngine, filterPlayedEvents, type OptimisticEngine as OptimisticEngineType } from './latency/optimisticEngine';
import {
    shouldRecoverFromRejectedCommandError,
    shouldForwardOnlineBatchRejectionToError as baseShouldForwardOnlineBatchRejectionToError,
} from './aiAttemptGuard';
import {
    buildAiProgressMarker,
    shouldSilentlyRetryOnlineAiBatchRejection,
} from './onlineAiRecovery';
import { normalizeReceivedStateForGame } from './stateNormalization';
import { createCommandBatcher, type CommandBatcher } from './latency/commandBatcher';
import { onAppVisible } from '../../lib/mobile/appVisibility';
import { registerFeedbackReplayCapture } from '../../lib/feedback/feedbackReplayBridge';
import type { EventStreamRollbackValue } from '../hooks/EventStreamRollbackContext';
import type { GameClientContextValue } from './reactContext';
import { useOptionalToast } from '../../contexts/useOptionalToast';
import { recordGameFeedbackCommand } from '../../lib/feedback/gameFeedbackContext';

const SERIALIZED_COMMAND_TYPES = new Set(['ADVANCE_PHASE']);
const BUILTIN_PENDING_COMPANION_COMMAND_TYPES = new Set<string>([
    INTERACTION_COMMANDS.RESPOND,
    INTERACTION_COMMANDS.STEP,
    INTERACTION_COMMANDS.CONFIRM,
    INTERACTION_COMMANDS.CANCEL,
    UNDO_COMMANDS.REQUEST_UNDO,
    UNDO_COMMANDS.APPROVE_UNDO,
    UNDO_COMMANDS.REJECT_UNDO,
    UNDO_COMMANDS.CANCEL_UNDO,
]);
const COMMAND_PENDING_TOAST_DEDUPE_KEY = 'game-provider:command-pending';

function shouldSerializeCommand(type: string): boolean {
    return SERIALIZED_COMMAND_TYPES.has(type);
}

function canSendWhileOptimisticPending(
    type: string,
    pendingCompanionCommandTypes: ReadonlySet<string>,
): boolean {
    return BUILTIN_PENDING_COMPANION_COMMAND_TYPES.has(type)
        || pendingCompanionCommandTypes.has(type);
}

function canDeferCommandWaitingForPreviousStep(type: string): boolean {
    return shouldSerializeCommand(type);
}

type DeferredCommand = {
    type: string;
    payload: unknown;
    feedbackTraceRecorded?: boolean;
    retryCount?: number;
};

type PendingTransportCommand = DeferredCommand & {
    commandId: string;
    sequence: number;
    timedOut?: boolean;
    recoveryRequested?: boolean;
};

export function useGameProviderRuntime(args: {
    server: string;
    matchId: string;
    playerId: string | null;
    credentials?: string;
    adminToken?: string | null;
    onError?: (error: string) => void;
    onConnectionChange?: (connected: boolean) => void;
    onStateReady?: () => void;
    engineConfig?: GameEngineConfig;
    latencyConfig?: LatencyOptimizationConfig;
}): {
    rollbackSignal: EventStreamRollbackValue;
    value: GameClientContextValue;
} {
    const {
        server,
        matchId,
        playerId,
        credentials,
        adminToken,
        onError,
        onConnectionChange,
        onStateReady,
        engineConfig,
        latencyConfig,
    } = args;
    // 在线旁观者没有玩家身份：保留 Board 的点击/拖拽等交互，
    // 但所有会改变对局的命令必须在公共入口变成 no-op。
    const isSpectator = playerId === null;
    const [state, setState] = useState<MatchState<unknown> | null>(null);
    const [feedbackMetadata, setFeedbackMetadata] = useState<{ scopeId: string; stateId?: number; randomCursor?: number }>(() => ({ scopeId: matchId }));
    const feedbackMetadataRef = useRef(feedbackMetadata);
    feedbackMetadataRef.current = feedbackMetadata;
    const [matchPlayers, setMatchPlayers] = useState<MatchPlayerInfo[]>([]);
    const [isConnected, setIsConnected] = useState(false);
    const [adminDebugAvailable, setAdminDebugAvailable] = useState(false);
    const clientRef = useRef<GameTransportClient | null>(null);
    const adminTokenRef = useRef<string | null>(adminToken ?? null);
    adminTokenRef.current = adminToken ?? null;
    const optimisticEngineRef = useRef<OptimisticEngineType | null>(null);
    const batcherRef = useRef<CommandBatcher | null>(null);
    const batchSeqRef = useRef(0);
    const lastConfirmedStateIDRef = useRef<number | null>(null);
    // 已交给传输层的命令占用的下一个版本，不包括仍在批处理队列里的命令。
    const nextTransportStateIDRef = useRef<number | null>(null);
    const commandDispatchBlockedUntilSyncRef = useRef(false);
    const inFlightSerializedCommandTypeRef = useRef<string | null>(null);
    const deferredSerializedCommandRef = useRef<DeferredCommand | null>(null);
    const pendingTransportCommandsRef = useRef(new Map<string, PendingTransportCommand>());
    const staleRejectedCommandQueueRef = useRef<PendingTransportCommand[]>([]);
    const transportCommandSeqRef = useRef(0);
    const dispatchRef = useRef<((type: string, payload: unknown, recordFeedbackTrace?: boolean, retryCount?: number) => boolean) | null>(null);
    const engineConfigRef = useRef(engineConfig);
    const [rollbackSignal, setRollbackSignal] = useState<EventStreamRollbackValue>({
        watermark: null,
        seq: 0,
        reconcileSeq: 0,
    });
    const onErrorRef = useRef(onError);
    const onConnectionChangeRef = useRef(onConnectionChange);
    const onStateReadyRef = useRef(onStateReady);
    const hasReportedStateReadyRef = useRef(false);
    const toast = useOptionalToast();
    const pendingCompanionCommandTypes = useMemo(
        () => new Set(latencyConfig?.optimistic?.pendingCompanionCommands ?? []),
        [latencyConfig?.optimistic?.pendingCompanionCommands],
    );

    const notifyCommandWaitingForPreviousStep = useCallback((queued = false) => {
        toast?.info(
            {
                kind: 'i18n',
                ns: 'common',
                key: queued
                    ? 'toast.commandQueuedAfterPreviousStep'
                    : 'toast.commandWaitingForPreviousStep',
            },
            undefined,
            { dedupeKey: COMMAND_PENDING_TOAST_DEDUPE_KEY, ttlMs: 2500 },
        );
    }, [toast]);

    const deferCommandWaitingForPreviousStep = useCallback((type: string, payload: unknown): boolean => {
        const shouldDefer = canDeferCommandWaitingForPreviousStep(type);
        if (shouldDefer && !deferredSerializedCommandRef.current) {
            deferredSerializedCommandRef.current = { type, payload };
        }
        notifyCommandWaitingForPreviousStep(shouldDefer);
        return shouldDefer;
    }, [notifyCommandWaitingForPreviousStep]);

    const clearDeferredSerializedCommand = useCallback(() => {
        deferredSerializedCommandRef.current = null;
    }, []);

    const flushStaleRejectedCommands = useCallback(() => {
        const dispatchCurrent = dispatchRef.current;
        if (!dispatchCurrent || commandDispatchBlockedUntilSyncRef.current) return;
        staleRejectedCommandQueueRef.current.sort((a, b) => a.sequence - b.sequence);
        while (staleRejectedCommandQueueRef.current.length > 0) {
            const command = staleRejectedCommandQueueRef.current[0];
            if (!dispatchCurrent(command.type, command.payload, false, command.retryCount ?? 1)) return;
            staleRejectedCommandQueueRef.current.shift();
        }
    }, []);

    const flushDeferredSerializedCommand = useCallback(() => {
        const command = deferredSerializedCommandRef.current;
        if (!command) {
            return;
        }
        if (optimisticEngineRef.current?.hasPendingCommands()) {
            return;
        }
        const dispatchCurrent = dispatchRef.current;
        if (!dispatchCurrent) {
            return;
        }
        // 只有命令真正交给 transport 后才能移除排队项。
        // 连接尚未就绪或发送被拒绝时保留它，等待后续权威同步/重连继续尝试。
        if (dispatchCurrent(command.type, command.payload, command.feedbackTraceRecorded !== true, command.retryCount ?? 0)) {
            deferredSerializedCommandRef.current = null;
        } else if (!deferredSerializedCommandRef.current) {
            // 发送失败的恢复路径会清理 deferred ref；把当前命令放回队列，
            // 避免一次瞬时传输失败吞掉玩家已经点击的下一步。
            deferredSerializedCommandRef.current = command;
        }
    }, []);

    const resetOptimisticProviderRuntime = useCallback((): boolean => {
        nextTransportStateIDRef.current = null;
        optimisticEngineRef.current?.reset();
        setRollbackSignal((prev) => ({
            watermark: null,
            seq: prev.seq + 1,
            reconcileSeq: prev.reconcileSeq,
        }));
        return Boolean(optimisticEngineRef.current);
    }, []);

    const requestProviderResync = useCallback((force = false) => {
        if (force) {
            clientRef.current?.resync({ force: true });
            return;
        }
        clientRef.current?.resync();
    }, []);

    const rollbackOptimisticRenderAndResync = useCallback(() => {
        nextTransportStateIDRef.current = null;
        commandDispatchBlockedUntilSyncRef.current = true;
        inFlightSerializedCommandTypeRef.current = null;
        clearDeferredSerializedCommand();
        resetOptimisticProviderRuntime();
        const latestState = clientRef.current?.latestState;
        if (latestState) {
            const normalizedLatestState = normalizeReceivedStateForGame(
                engineConfigRef.current,
                latestState as MatchState<unknown>,
            );
            setState(refreshInteractionOptions(normalizedLatestState));
        }
        requestProviderResync(true);
    }, [clearDeferredSerializedCommand, requestProviderResync, resetOptimisticProviderRuntime]);

    const recoverFromRejectedCommand = useCallback((reason: string) => {
        if (!shouldRecoverFromRejectedCommandError(reason)) {
            return;
        }
        for (const pending of pendingTransportCommandsRef.current.values()) pending.recoveryRequested = true;
        nextTransportStateIDRef.current = null;
        commandDispatchBlockedUntilSyncRef.current = true;
        inFlightSerializedCommandTypeRef.current = null;
        resetOptimisticProviderRuntime();
        // 客户端可能已因同一错误发起同步，复用该请求。
        requestProviderResync();
    }, [requestProviderResync, resetOptimisticProviderRuntime]);

    const handleCommandResult = useCallback((commandId: string, accepted: boolean) => {
        const pending = pendingTransportCommandsRef.current.get(commandId);
        if (!pendingTransportCommandsRef.current.delete(commandId)) return;
        if (!accepted && !pending?.recoveryRequested) {
            nextTransportStateIDRef.current = null;
            // Uncorrelated command failures are synchronized but never replayed.
            requestProviderResync(true);
        }
    }, [requestProviderResync]);

    const handleCommandRejected = useCallback((commandId: string, reason: 'stale_state') => {
        const command = pendingTransportCommandsRef.current.get(commandId);
        if (!command) return;
        nextTransportStateIDRef.current = null;
        pendingTransportCommandsRef.current.delete(commandId);
        if ((command.retryCount ?? 0) >= 1) {
            commandDispatchBlockedUntilSyncRef.current = true;
            inFlightSerializedCommandTypeRef.current = null;
            resetOptimisticProviderRuntime();
            requestProviderResync(true);
            onErrorRef.current?.(reason);
            return;
        }
        staleRejectedCommandQueueRef.current.push({ ...command, retryCount: 1 });
        commandDispatchBlockedUntilSyncRef.current = true;
        inFlightSerializedCommandTypeRef.current = null;
        resetOptimisticProviderRuntime();
        requestProviderResync(true);
    }, [requestProviderResync, resetOptimisticProviderRuntime]);

    const handleCommandAckTimeout = useCallback((commandId: string) => {
        // A missing acknowledgement does not prove the server dropped the command.
        // Refresh authority, but wait for an explicit correlated stale rejection before replay.
        const pending = pendingTransportCommandsRef.current.get(commandId);
        if (pending) pending.timedOut = true;
        nextTransportStateIDRef.current = null;
        requestProviderResync(true);
    }, [requestProviderResync]);

    const sendCommandWithIdentity = useCallback((
        client: GameTransportClient,
        type: string,
        payload: unknown,
        expectedStateID: number | undefined,
        recordFeedbackTrace: boolean,
        retryCount = 0,
    ): boolean => {
        const sequence = ++transportCommandSeqRef.current;
        const commandId = globalThis.crypto?.randomUUID?.()
            ?? `cmd-${Date.now().toString(36)}-${sequence}-${Math.random().toString(36).slice(2, 9)}`;
        const pendingCommand: PendingTransportCommand = {
            commandId,
            type,
            payload,
            sequence,
            retryCount,
            feedbackTraceRecorded: recordFeedbackTrace,
        };
        const pending = pendingTransportCommandsRef.current;
        if (pending.size >= 256) {
            for (const [oldId, oldCommand] of pending) {
                if (oldCommand.timedOut) {
                    pending.delete(oldId);
                    if (pending.size < 256) break;
                }
            }
        }
        pending.set(commandId, pendingCommand);
        const sent = expectedStateID === undefined
            ? client.sendCommand(type, payload, { commandId })
            : client.sendCommand(type, payload, { expectedStateID, commandId });
        if (!sent) pending.delete(commandId);
        else if (expectedStateID !== undefined) nextTransportStateIDRef.current = expectedStateID + 1;
        return sent;
    }, []);

    const getNextTransportStateID = useCallback((client: GameTransportClient): number | undefined => {
        const stateID = client.lastReceivedStateID;
        if (typeof stateID !== 'number') return undefined;
        return Math.max(stateID, nextTransportStateIDRef.current ?? stateID);
    }, []);

    useEffect(() => {
        onErrorRef.current = onError;
    }, [onError]);

    useEffect(() => {
        onConnectionChangeRef.current = onConnectionChange;
    }, [onConnectionChange]);

    useEffect(() => {
        onStateReadyRef.current = onStateReady;
    }, [onStateReady]);

    useEffect(() => {
        engineConfigRef.current = engineConfig;
    }, [engineConfig]);

    useEffect(() => {
        if (!latencyConfig?.optimistic?.enabled || !engineConfig) {
            optimisticEngineRef.current = null;
            return;
        }
        optimisticEngineRef.current = createOptimisticEngine({
            pipelineConfig: {
                domain: engineConfig.domain,
                systems: engineConfig.systems as EngineSystem<unknown>[],
                systemsConfig: engineConfig.systemsConfig,
            },
            commandDeterminism: latencyConfig.optimistic.commandDeterminism ?? {},
            commandAnimationMode: latencyConfig.optimistic.animationMode ?? {},
            playerIds: [],
        });
    }, [engineConfig, latencyConfig]);

    useEffect(() => {
        if (!latencyConfig?.batching?.enabled) {
            batcherRef.current = null;
            return;
        }
        const batcher = createCommandBatcher({
            windowMs: latencyConfig.batching.windowMs ?? 50,
            maxBatchSize: latencyConfig.batching.maxBatchSize ?? 10,
            immediateCommands: latencyConfig.batching.immediateCommands ?? [],
            onFlush: (commands) => {
                const client = clientRef.current;
                if (!client) return false;
                if (commands.length === 1) {
                    const command = commands[0];
                    const expectedStateID = getNextTransportStateID(client);
                    const sent = sendCommandWithIdentity(client, command.type, command.payload, expectedStateID, true);
                    if (!sent) {
                        rollbackOptimisticRenderAndResync();
                    }
                    return sent;
                } else {
                    const batchId = `b-${++batchSeqRef.current}`;
                    const expectedStateID = getNextTransportStateID(client);
                    const sent = client.sendBatch(batchId, commands, undefined, (reason) => {
                        recoverFromRejectedCommand(reason);
                        if (baseShouldForwardOnlineBatchRejectionToError(reason, shouldSilentlyRetryOnlineAiBatchRejection)) {
                            onErrorRef.current?.(reason);
                        }
                    }, { expectedStateID });
                    if (sent && expectedStateID !== undefined) nextTransportStateIDRef.current = expectedStateID + commands.length;
                    if (!sent) {
                        rollbackOptimisticRenderAndResync();
                    }
                    return sent;
                }
            },
        });
        batcherRef.current = batcher;
        return () => {
            batcher.destroy();
            batcherRef.current = null;
        };
    }, [getNextTransportStateID, latencyConfig, recoverFromRejectedCommand, rollbackOptimisticRenderAndResync, sendCommandWithIdentity]);

    useEffect(() => {
        const client = new GameTransportClient({
            server,
            matchID: matchId,
            playerID: playerId,
            credentials,
            getAdminDebugToken: () => adminTokenRef.current,
            onStateUpdate: (newState, players, meta, randomMeta) => {
                if (clientRef.current !== client) return;
                const normalizedAuthoritativeState = normalizeReceivedStateForGame(
                    engineConfigRef.current,
                    newState as MatchState<unknown>,
                );
                if (!hasReportedStateReadyRef.current) {
                    hasReportedStateReadyRef.current = true;
                    onStateReadyRef.current?.();
                }

                if (meta?.stateID !== undefined && lastConfirmedStateIDRef.current !== null) {
                    if (meta.stateID < lastConfirmedStateIDRef.current) {
                        console.warn('[GameProvider] 忽略旧状态更新', {
                            receivedStateID: meta.stateID,
                            currentStateID: lastConfirmedStateIDRef.current,
                            receivedTurnNumber: normalizedAuthoritativeState.core
                                ? (normalizedAuthoritativeState.core as { turnNumber?: number }).turnNumber
                                : undefined,
                        });
                        return;
                    }
                }

                commandDispatchBlockedUntilSyncRef.current = false;
                inFlightSerializedCommandTypeRef.current = null;

                if (meta?.stateID !== undefined) {
                    lastConfirmedStateIDRef.current = meta.stateID;
                }
                setFeedbackMetadata((previous) => ({
                    scopeId: matchId,
                    stateId: meta?.stateID ?? previous.stateId,
                    randomCursor: randomMeta?.cursor ?? meta?.randomCursor ?? previous.randomCursor,
                }));

                const engine = optimisticEngineRef.current;
                let finalState: MatchState<unknown>;
                if (engine) {
                    if (players.length > 0) {
                        engine.setPlayerIds(players.map((player) => String(player.id)));
                    }
                    if (randomMeta) {
                        engine.syncRandom(randomMeta.seed, randomMeta.cursor);
                    }
                    const hadPendingBeforeReconcile = engine.hasPendingCommands();
                    const result = engine.reconcile(normalizedAuthoritativeState, meta);

                    if (result.didRollback && result.optimisticEventWatermark !== null) {
                        setRollbackSignal((prev) => ({
                            watermark: result.optimisticEventWatermark,
                            seq: prev.seq + 1,
                            reconcileSeq: prev.reconcileSeq,
                        }));
                        finalState = filterPlayedEvents(result.stateToRender, result.optimisticEventWatermark);
                    } else if (!result.didRollback && hadPendingBeforeReconcile) {
                        setRollbackSignal((prev) => ({
                            watermark: null,
                            seq: prev.seq,
                            reconcileSeq: prev.reconcileSeq + 1,
                        }));
                        finalState = result.stateToRender;
                    } else {
                        finalState = result.stateToRender;
                    }
                } else {
                    finalState = normalizedAuthoritativeState;
                }

                client.updateLatestState(normalizedAuthoritativeState);

                const refreshedState = refreshInteractionOptions(finalState);
                setState(refreshedState);
                setMatchPlayers(players);
                flushStaleRejectedCommands();
                flushDeferredSerializedCommand();
            },
            onConnectionChange: (connected) => {
                if (clientRef.current !== client) return;
                setIsConnected(connected);
                onConnectionChangeRef.current?.(connected);
                if (connected) {
                    resetOptimisticProviderRuntime();
                }
                if (!connected) {
                    nextTransportStateIDRef.current = null;
                    setFeedbackMetadata({ scopeId: matchId });
                    commandDispatchBlockedUntilSyncRef.current = false;
                    inFlightSerializedCommandTypeRef.current = null;
                    clearDeferredSerializedCommand();
                    lastConfirmedStateIDRef.current = null;
                }
            },
            onError: (error) => {
                if (clientRef.current !== client) return;
                if (error === 'sync_timeout') {
                    nextTransportStateIDRef.current = null;
                    inFlightSerializedCommandTypeRef.current = null;
                }
                recoverFromRejectedCommand(error);
                onErrorRef.current?.(error);
            },
            onSyncSettled: () => {
                if (clientRef.current !== client) return;
                nextTransportStateIDRef.current = null;
                commandDispatchBlockedUntilSyncRef.current = false;
                inFlightSerializedCommandTypeRef.current = null;
                flushStaleRejectedCommands();
                flushDeferredSerializedCommand();
            },
            onCommandRejected: (commandId, reason) => {
                if (clientRef.current === client) handleCommandRejected(commandId, reason);
            },
            onCommandResult: (commandId, accepted) => {
                if (clientRef.current === client) handleCommandResult(commandId, accepted);
            },
            onCommandAckTimeout: (commandId) => {
                if (clientRef.current === client) handleCommandAckTimeout(commandId);
            },
            onAdminDebugAccessChange: (available) => {
                if (clientRef.current === client) setAdminDebugAvailable(available);
            },
            onPlayerConnectionChange: (connectionPlayerId, connected) => {
                if (clientRef.current !== client) return;
                setMatchPlayers((previous) => previous.map((player) => {
                    if (String(player.id) !== String(connectionPlayerId)) {
                        return player;
                    }
                    if (player.isConnected === connected) {
                        return player;
                    }
                    return {
                        ...player,
                        isConnected: connected,
                    };
                }));
            },
        });

        clientRef.current = client;
        client.connect();
        const unregisterFeedbackCapture = playerId
            ? registerFeedbackReplayCapture(matchId, playerId, request => client.captureFeedbackReplay(request))
            : undefined;

        return () => {
            hasReportedStateReadyRef.current = false;
            unregisterFeedbackCapture?.();
            client.disconnect();
            if (clientRef.current === client) {
                pendingTransportCommandsRef.current.clear();
                staleRejectedCommandQueueRef.current = [];
                deferredSerializedCommandRef.current = null;
                commandDispatchBlockedUntilSyncRef.current = false;
                inFlightSerializedCommandTypeRef.current = null;
                lastConfirmedStateIDRef.current = null;
                nextTransportStateIDRef.current = null;
                clientRef.current = null;
            }
        };
    }, [clearDeferredSerializedCommand, credentials, flushDeferredSerializedCommand, flushStaleRejectedCommands, handleCommandAckTimeout, handleCommandRejected, handleCommandResult, matchId, playerId, recoverFromRejectedCommand, resetOptimisticProviderRuntime, server]);

    useEffect(() => {
        if (!adminToken) setAdminDebugAvailable(false);
        clientRef.current?.requestAdminDebugAccess();
    }, [adminToken]);

    useEffect(() => {
        let focusEvent = false;
        const markFocusEvent = () => {
            focusEvent = true;
        };
        const clearFocusEvent = () => { focusEvent = false; };
        window.addEventListener('focus', markFocusEvent, true);
        const unsubscribe = onAppVisible(() => {
            const client = clientRef.current;
            if (!client) return;
            if (focusEvent && client.isConnected) return;
            clearDeferredSerializedCommand();
            resetOptimisticProviderRuntime();
            requestProviderResync(true);
        });
        window.addEventListener('focus', clearFocusEvent);
        return () => {
            window.removeEventListener('focus', markFocusEvent, true);
            window.removeEventListener('focus', clearFocusEvent);
            unsubscribe();
        };
    }, [clearDeferredSerializedCommand, requestProviderResync, resetOptimisticProviderRuntime]);

    const dispatch = useCallback((type: string, payload: unknown, recordFeedbackTrace = true, retryCount = 0): boolean => {
        if (isSpectator) {
            return false;
        }
        const client = clientRef.current;
        if (commandDispatchBlockedUntilSyncRef.current || !client?.canSendCommand()) {
            if (client && !client.isSyncInFlight) requestProviderResync(true);
            notifyCommandWaitingForPreviousStep();
            return false;
        }
        const engine = optimisticEngineRef.current;
        if (inFlightSerializedCommandTypeRef.current === type) {
            deferCommandWaitingForPreviousStep(type, payload);
            return false;
        }
        if (type === TRANSPORT_BATCH_COMMAND) {
            const commands = getTransportBatchCommands(payload);
            if (commands.length === 0) {
                return false;
            }
            if (engine?.hasPendingCommands()) {
                notifyCommandWaitingForPreviousStep();
                return false;
            }
            const batcher = batcherRef.current;
            if (batcher && !batcher.flush()) {
                if (engine) {
                    rollbackOptimisticRenderAndResync();
                }
                return false;
            }
            const batchId = `b-${++batchSeqRef.current}`;
            const expectedStateID = getNextTransportStateID(client);
            const onRejected = (reason: string) => {
                recoverFromRejectedCommand(reason);
                if (baseShouldForwardOnlineBatchRejectionToError(reason, shouldSilentlyRetryOnlineAiBatchRejection)) {
                    onErrorRef.current?.(reason);
                }
            };
            const sent = expectedStateID === undefined
                ? client.sendBatch(batchId, commands, undefined, onRejected)
                : client.sendBatch(batchId, commands, undefined, onRejected, { expectedStateID });
            if (sent && expectedStateID !== undefined) nextTransportStateIDRef.current = expectedStateID + commands.length;
            if (!sent && engine) {
                rollbackOptimisticRenderAndResync();
            }
            if (sent && recordFeedbackTrace) {
                for (const command of commands) {
                    recordGameFeedbackCommand({
                        commandType: command.type,
                        payload: command.payload,
                        playerId,
                        stateId: feedbackMetadataRef.current.stateId,
                        randomCursor: feedbackMetadataRef.current.randomCursor,
                    });
                }
            }
            return sent;
        }
        const sendWithoutPrediction = Boolean(
            engine?.hasPendingCommands()
            && canSendWhileOptimisticPending(type, pendingCompanionCommandTypes),
        );
        const serialized = shouldSerializeCommand(type);
        let shouldSend = true;
        let wasPredicted = false;
        if (engine && !sendWithoutPrediction) {
            const result = engine.processCommand(type, payload, playerId ?? '0');
            shouldSend = result.shouldSend;
            wasPredicted = result.stateToRender !== null;
            if (result.stateToRender) {
                const refreshed = refreshInteractionOptions(result.stateToRender);
                setState(refreshed);
            }
            // 当前已有乐观命令但本次阶段推进无法在最新预测态上安全执行时，
            // 不要把旧版本命令再发一次；等权威同步后由唯一恢复入口重试。
            if (serialized && engine.hasPendingCommands() && !wasPredicted) {
                deferCommandWaitingForPreviousStep(type, payload);
                return false;
            }
        }
        if (!shouldSend) {
            return true;
        }
        const batcher = batcherRef.current;
        let sent = false;
        if (batcher && sendWithoutPrediction && !batcher.flush()) {
            if (engine) {
                rollbackOptimisticRenderAndResync();
            }
            return false;
        }
        if (batcher && !sendWithoutPrediction) {
            sent = batcher.enqueue(type, payload);
        } else {
            const expectedStateID = getNextTransportStateID(client);
            sent = sendCommandWithIdentity(client, type, payload, expectedStateID, recordFeedbackTrace, retryCount);
        }
        if (!sent && engine && !batcher) {
            rollbackOptimisticRenderAndResync();
            return false;
        }
        if (sent && serialized) {
            inFlightSerializedCommandTypeRef.current = type;
        }
        if (sent && recordFeedbackTrace) {
            recordGameFeedbackCommand({
                commandType: type,
                payload,
                playerId,
                stateId: feedbackMetadataRef.current.stateId,
                randomCursor: feedbackMetadataRef.current.randomCursor,
            });
        }
        return sent;
    }, [deferCommandWaitingForPreviousStep, getNextTransportStateID, isSpectator, notifyCommandWaitingForPreviousStep, pendingCompanionCommandTypes, playerId, recoverFromRejectedCommand, requestProviderResync, rollbackOptimisticRenderAndResync, sendCommandWithIdentity]);

    const adminDebugDispatch = useCallback((type: string, payload: unknown): boolean => {
        if (!adminDebugAvailable) return false;
        return clientRef.current?.sendAdminDebugCommand(type, payload) ?? false;
    }, [adminDebugAvailable]);

    useEffect(() => {
        dispatchRef.current = dispatch;
    }, [dispatch]);

    const requestManualSetupSelection = useCallback((
        request: ManualSetupSelectionRequest,
        onResult?: (result: ManualSetupSelectionResult) => void,
    ): boolean => {
        if (isSpectator) return false;
        return clientRef.current?.requestManualSetupSelection(request, onResult) ?? false;
    }, [isSpectator]);

    const requestForceEndAiPhase = useCallback((
        onResult?: (result: ManualForceEndAiPhaseResult) => void,
    ): boolean => {
        if (isSpectator) return false;
        return clientRef.current?.requestForceEndAiPhase(onResult) ?? false;
    }, [isSpectator]);

    const sendUiEvent = useCallback((type: string, payload: unknown) => {
        clientRef.current?.sendUiEvent(type, payload);
    }, []);

    const subscribeUiEvent = useCallback((listener: Parameters<GameTransportClient['subscribeUiEvent']>[0]) => (
        clientRef.current?.subscribeUiEvent(listener) ?? (() => undefined)
    ), []);

    useEffect(() => {
        if (!isTestEnvironment()) return;

        TestHarness.init();
        const harness = TestHarness.getInstance();
        harness.state.register(
            () => state,
            () => {
                throw new Error('[GameProvider] 联机模式下禁止通过客户端玩家视图注入状态，请改用服务端 /test 状态注入接口');
            },
        );

        harness.command.register(async (command) => {
            dispatch(command.type, command.payload);
        });
    }, [dispatch, state]);

    const value = useMemo<GameClientContextValue>(() => ({
        state,
        feedbackMetadata,
        dispatch,
        adminDebugAvailable,
        adminDebugDispatch,
        requestManualSetupSelection,
        requestForceEndAiPhase,
        playerId,
        matchPlayers,
        seatControllers: undefined,
        isConnected,
        isMultiplayer: true,
        sendUiEvent,
        subscribeUiEvent,
    }), [adminDebugAvailable, adminDebugDispatch, dispatch, feedbackMetadata, isConnected, matchPlayers, playerId, requestForceEndAiPhase, requestManualSetupSelection, sendUiEvent, state, subscribeUiEvent]);

    return {
        rollbackSignal,
        value,
    };
}

export { buildAiProgressMarker };
