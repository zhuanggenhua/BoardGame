import { useCallback, useEffect, useRef, type ComponentType, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { AiSeatController } from '../engine/ai';
import type {
    GameBoardProps,
    ManualForceEndAiPhaseResult,
} from '../engine/transport/protocol';
import type { GameBoardRenderer } from '../engine/boardRenderer';
import {
    BoardBridge,
    GameProvider,
    useGameClient,
} from '../engine/transport/react';
import type { GameEngineConfig } from '../engine/transport/engineConfig';
import type { LatencyOptimizationConfig } from '../engine/transport/latency/types';
import { PlatformButton } from '../components/common/ui';
import '../components/system/platform-prematch.css';
import { ConnectionLoadingScreen } from '../components/system/ConnectionLoadingScreen';
import { RoomInviteFloatingBanner } from '../components/game/framework/widgets/RoomInviteFloatingBanner';
import { HudPortal } from '../core';
import { useModalStack } from '../contexts/ModalStackContext';
import { RematchProvider } from '../contexts/RematchContext';
import { navigateBackToLobbyWithModalCleanup } from '../lib/navigation/navigateBackToLobbyWithModalCleanup';
import { OnlineGameHudBridge } from './matchRoomOnlineGameHudBridge';
import {
    MatchRoomOnlineRuntimeDebugBridge,
    type MatchRoomOnlineRuntimeDebugBridgeProps,
    type MatchRoomSeatValidationSnapshot,
} from './matchRoomBridges';
import type { MatchRoomOnlineHudBridgeProps } from './useMatchRoomOnlineHudModel';
import {
    OnlineManualSetupSelectionBridge,
} from './onlineManualSetupSelectionBridge';
import { installOnlineAiServerDebugApi } from './onlineAiRuntimeSupport';

const FORCE_END_AI_PHASE_ACK_TIMEOUT_MS = 6000;

type MatchRoomBoardComponent = ComponentType<GameBoardProps>;
type MatchRoomStatusPlayer = {
    id: number;
    name?: string | null;
    isConnected?: boolean;
};

export type MatchRoomOnlineDebugModel = {
    matchId: string;
    gameId?: string;
    urlPlayerID: string | null;
    storedPlayerID: string | null;
    effectivePlayerID: string | undefined;
    statusPlayerID: string | null;
    isSpectatorRoute: boolean;
    transportSeatValidationSnapshot: MatchRoomSeatValidationSnapshot;
    shouldUseTransportSeatValidation: boolean;
    matchStatusPlayers: MatchRoomStatusPlayer[];
    matchStatusLoading: boolean;
    onTransportSeatValidationSnapshotChange: (snapshot: MatchRoomSeatValidationSnapshot) => void;
};

export type MatchRoomOnlineAiRuntimeModel = {
    enabled: boolean;
    engineConfig: GameEngineConfig;
    seatControllers: Record<string, AiSeatController>;
    autoAcceptedPlayerIds: string[];
};

export type MatchRoomOnlineProviderModel = {
    server: string;
    matchId: string;
    playerId: string | null;
    credentials?: string;
    engineConfig: GameEngineConfig | null;
    latencyConfig?: LatencyOptimizationConfig;
    onError: (error: string) => void;
    onReady: () => void;
    transportError?: string | null;
};

export type MatchRoomOnlineLoadingModel = {
    title: string;
    description: string;
    gameId?: string;
    transportError?: string | null;
};

export type MatchRoomOnlineRematchModel = {
    matchId: string;
    playerId?: string;
    autoAcceptedPlayerIds: string[];
};

export type MatchRoomOnlineConnectionModel = {
    isSpectatorRoute: boolean;
    rematch: MatchRoomOnlineRematchModel;
    provider: MatchRoomOnlineProviderModel;
    loading: MatchRoomOnlineLoadingModel;
};

export type MatchRoomOnlineDebugBridgeModel = MatchRoomOnlineRuntimeDebugBridgeProps;

export type MatchRoomOnlineOverlayBridgesModel = {
    debug: MatchRoomOnlineDebugBridgeModel;
    hud: MatchRoomOnlineHudBridgeProps | null;
};

export type MatchRoomOnlineSeatBridgeModel = {
    seatControllers: Record<string, AiSeatController>;
    engineConfig: GameEngineConfig | null;
    onForceEndAiPhaseReady: (handler: (() => Promise<ManualForceEndAiPhaseResult>) | null) => void;
};

export type MatchRoomOnlineBoardRuntimeModel = {
    board: MatchRoomBoardComponent;
    boardRenderer?: GameBoardRenderer;
    connection: MatchRoomOnlineConnectionModel;
    overlays: MatchRoomOnlineOverlayBridgesModel;
    seatBridge: MatchRoomOnlineSeatBridgeModel;
};

const OnlineRoomConnectionLoading = ({
    title,
    description,
    gameId,
    transportError,
    onRetry,
}: {
    title: string;
    description: string;
    gameId?: string;
    transportError?: string | null;
    onRetry?: () => void;
}) => {
    const { t: tLobbyConnection } = useTranslation('lobby');
    const navigate = useNavigate();
    const { closeAll } = useModalStack();
    const { state, isConnected, matchPlayers } = useGameClient();
    const core = state?.core as { turnNumber?: number; activePlayer?: number | string; phase?: string } | undefined;
    const activityKey = [
        isConnected ? 'connected' : 'connecting',
        matchPlayers.length,
        core?.turnNumber ?? 'no-turn',
        core?.activePlayer ?? 'no-player',
        core?.phase ?? 'no-phase',
    ].join(':');
    const progressText = state
        ? undefined
        : tLobbyConnection(isConnected
            ? 'matchRoom.loadingProgress.syncing'
            : 'matchRoom.loadingProgress.connecting');

    if (transportError) {
        const titleKey = transportError === 'match_not_found'
            ? 'matchRoom.connectionError.matchNotFoundTitle'
            : transportError === 'unauthorized'
                ? 'matchRoom.connectionError.unauthorizedTitle'
                : 'matchRoom.connectionError.syncTimeoutTitle';
        const descriptionKey = transportError === 'match_not_found'
            ? 'matchRoom.connectionError.matchNotFoundDescription'
            : transportError === 'unauthorized'
                ? 'matchRoom.connectionError.unauthorizedDescription'
                : 'matchRoom.connectionError.syncTimeoutDescription';

        return (
            <HudPortal>
                <div data-platform-prematch-surface="true" className="platform-prematch-page fixed inset-0 flex items-center justify-center px-6 text-center">
                    <div className="platform-prematch-card max-w-md p-6">
                        <div className="text-xl font-semibold mb-3">{tLobbyConnection(titleKey)}</div>
                        <div className="platform-prematch-muted text-sm leading-6 mb-6">{tLobbyConnection(descriptionKey)}</div>
                        <div className="flex items-center justify-center gap-4">
                            <PlatformButton
                                onClick={() => {
                                    if (onRetry) {
                                        onRetry();
                                        return;
                                    }
                                    navigate(0);
                                }}
                                variant="lime-3d" className="px-5 py-2 text-sm font-medium"
                            >
                                {tLobbyConnection('matchRoom.connectionTimeout.retry')}
                            </PlatformButton>
                            <PlatformButton
                                onClick={() => {
                                    navigateBackToLobbyWithModalCleanup({
                                        navigate,
                                        closeAll,
                                        gameId,
                                    });
                                }}
                                className="px-5 py-2 text-sm"
                            >
                                {tLobbyConnection('matchRoom.connectionTimeout.backToLobby')}
                            </PlatformButton>
                        </div>
                    </div>
                </div>
            </HudPortal>
        );
    }

    return (
        <HudPortal>
            <ConnectionLoadingScreen
                anchor="viewport"
                title={title}
                description={description}
                progressText={progressText}
                gameId={gameId}
                activityKey={activityKey}
                suppressTimeout={Boolean(state)}
            />
        </HudPortal>
    );
};

const MatchRoomOnlineBoardBridge = ({
    board,
    boardRenderer,
    loading,
}: {
    board: MatchRoomBoardComponent;
    boardRenderer?: GameBoardRenderer;
    loading: MatchRoomOnlineLoadingModel;
}) => {
    return (
        <BoardBridge
            board={board}
            gameId={loading.gameId}
            renderer={boardRenderer}
            remountKey={false}
            loading={(
                <OnlineRoomConnectionLoading
                    title={loading.title}
                    description={loading.description}
                    gameId={loading.gameId}
                    transportError={loading.transportError}
                />
            )}
        />
    );
};

const MatchRoomOnlineRematchBridge = ({
    rematch,
    children,
}: {
    rematch: MatchRoomOnlineRematchModel;
    children: ReactNode;
}) => {
    return (
        <RematchProvider
            matchId={rematch.matchId}
            playerId={rematch.playerId}
            isMultiplayer={true}
            autoAcceptedPlayerIds={rematch.autoAcceptedPlayerIds}
        >
            {children}
        </RematchProvider>
    );
};

const MatchRoomOnlineProviderBridge = ({
    provider,
    children,
}: {
    provider: MatchRoomOnlineProviderModel;
    children: ReactNode;
}) => {
    return (
        <GameProvider
            server={provider.server}
            matchId={provider.matchId}
            playerId={provider.playerId}
            credentials={provider.credentials}
            engineConfig={provider.engineConfig ?? undefined}
            latencyConfig={provider.latencyConfig}
            onError={provider.onError}
            onStateReady={provider.onReady}
            onConnectionChange={(connected) => {
                if (connected) {
                    provider.onReady();
                }
            }}
        >
            {children}
        </GameProvider>
    );
};

const MatchRoomOnlineConnectionBridge = ({
    connection,
    children,
}: {
    connection: MatchRoomOnlineConnectionModel;
    children: ReactNode;
}) => {
    return (
        <MatchRoomOnlineRematchBridge rematch={connection.rematch}>
            <MatchRoomOnlineProviderBridge provider={connection.provider}>
                {children}
            </MatchRoomOnlineProviderBridge>
        </MatchRoomOnlineRematchBridge>
    );
};

const MatchRoomOnlineOverlayBridges = ({
    overlays,
    credentials,
}: {
    overlays: MatchRoomOnlineOverlayBridgesModel;
    credentials?: string;
}) => {
    return (
        <>
            <MatchRoomOnlineRuntimeDebugBridge debug={overlays.debug} />
            <RoomInviteFloatingBanner
                gameId={overlays.debug.live.gameId}
                matchId={overlays.debug.live.matchId}
                playerId={overlays.debug.live.effectivePlayerID}
                credentials={credentials}
                isSpectatorRoute={overlays.debug.live.isSpectatorRoute}
                players={overlays.debug.live.matchStatusPlayers}
            />
            {overlays.hud ? <OnlineGameHudBridge {...overlays.hud} /> : null}
        </>
    );
};

const MatchRoomOnlineSeatBridge = ({
    seatBridge,
    children,
}: {
    seatBridge: MatchRoomOnlineSeatBridgeModel;
    children: ReactNode;
}) => {
    return (
        <>
            <OnlineAiServerRecoveryBridge onForceEndAiPhaseReady={seatBridge.onForceEndAiPhaseReady} />
            <OnlineAiServerDebugBridge seatControllers={seatBridge.seatControllers} />
            {/* Keep the board inside the manual-setup seam so seat overrides apply to board commands. */}
            <OnlineManualSetupSelectionBridge
                seatControllers={seatBridge.seatControllers}
                dispatchManualSetupCommand={null}
                engineConfig={seatBridge.engineConfig}
            >
                {children}
            </OnlineManualSetupSelectionBridge>
        </>
    );
};

const OnlineAiServerDebugBridge = ({
    seatControllers,
}: {
    seatControllers: MatchRoomOnlineSeatBridgeModel['seatControllers'];
}) => {
    const { state } = useGameClient();
    const latestStateRef = useRef(state);
    const seatControllersRef = useRef(seatControllers);

    useEffect(() => {
        latestStateRef.current = state;
    }, [state]);

    useEffect(() => {
        seatControllersRef.current = seatControllers;
    }, [seatControllers]);

    useEffect(() => installOnlineAiServerDebugApi({
        getLatestState: () => latestStateRef.current,
        getSeatControllers: () => seatControllersRef.current,
    }), []);

    return null;
};

const OnlineAiServerRecoveryBridge = ({
    onForceEndAiPhaseReady,
}: {
    onForceEndAiPhaseReady: MatchRoomOnlineSeatBridgeModel['onForceEndAiPhaseReady'];
}) => {
    const { requestForceEndAiPhase } = useGameClient();

    const handleForceEndAiPhase = useCallback((): Promise<ManualForceEndAiPhaseResult> => (
        new Promise<ManualForceEndAiPhaseResult>((resolve) => {
            if (!requestForceEndAiPhase) {
                resolve({ accepted: false, reason: 'not-connected' });
                return;
            }

            let settled = false;
            const finish = (result: ManualForceEndAiPhaseResult) => {
                if (settled) return;
                settled = true;
                clearTimeout(timeoutId);
                resolve(result);
            };
            const timeoutId = setTimeout(() => {
                finish({ accepted: false, reason: 'timeout' });
            }, FORCE_END_AI_PHASE_ACK_TIMEOUT_MS);
            const sent = requestForceEndAiPhase((result) => {
                finish(result);
            });
            if (!sent) {
                finish({ accepted: false, reason: 'not-connected' });
            }
        })
    ), [requestForceEndAiPhase]);

    useEffect(() => {
        onForceEndAiPhaseReady(handleForceEndAiPhase);
        return () => {
            onForceEndAiPhaseReady(null);
        };
    }, [handleForceEndAiPhase, onForceEndAiPhaseReady]);

    return null;
};

export function MatchRoomOnlineBoardRuntime({ runtime }: { runtime: MatchRoomOnlineBoardRuntimeModel }) {
    const boardBridge = (
        <MatchRoomOnlineBoardBridge
            board={runtime.board}
            boardRenderer={runtime.boardRenderer}
            loading={runtime.connection.loading}
        />
    );

    return (
        <MatchRoomOnlineConnectionBridge connection={runtime.connection}>
            <>
                <MatchRoomOnlineOverlayBridges
                    overlays={runtime.overlays}
                    credentials={runtime.connection.provider.credentials}
                />
                <MatchRoomOnlineSeatBridge seatBridge={runtime.seatBridge}>
                    {boardBridge}
                </MatchRoomOnlineSeatBridge>
            </>
        </MatchRoomOnlineConnectionBridge>
    );
}
