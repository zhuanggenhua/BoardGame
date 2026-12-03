import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType } from 'react';
import { useTranslation } from 'react-i18next';
import type { GameBoardProps } from '../engine/transport/protocol';
import type { GameBoardRenderer } from '../engine/boardRenderer';
import { BoardBridge, LocalGameProvider } from '../engine/transport/react';
import type { GameEngineConfig } from '../engine/transport/engineConfig';
import type { AiSeatController } from '../engine/ai/types';
import { ConfirmModal } from '../components/common/overlays/ConfirmModal';
import { LoadingScreen } from '../components/system/LoadingScreen';
import { useModalStack } from '../contexts/ModalStackContext';
import { TutorialDispatchBridge } from './matchRoomBridges';
import { useSearchParams } from 'react-router-dom';
import { useDebug } from '../contexts/DebugContext';
import type { TutorialManifest } from '../engine/types';
import { isTutorialFreePlay } from '../engine/tutorialStepPlan';
import type { GameRuntimeAdapter } from '../games/gameRuntimeAdapter';
import type { LocalMatchSnapshot } from '../engine/transport/localSession';
import { buildTutorialSessionScope } from '../contexts/tutorialSessionScope';
import { resolveRuntimeLocalSetupData } from './matchRoomLocalSetup';
import {
    buildTutorialProgressSeed,
    clearTutorialProgress,
    isRestorableTutorialProgressSnapshot,
    notifyTutorialProgressStorageChanged,
    readRestorableTutorialProgress,
} from './useMatchRoomTutorialLifecycle';

type MatchRoomBoardComponent = ComponentType<GameBoardProps>;

export type MatchRoomTutorialBoardRuntimeModel = {
    gameId?: string;
    tutorialId?: string;
    tutorialManifest: TutorialManifest | null;
    board: MatchRoomBoardComponent;
    boardRenderer?: GameBoardRenderer;
    engineConfig: GameEngineConfig;
    numPlayers?: number;
    seatControllers?: Record<string, AiSeatController>;
    onCommandRejected: (type: string, error: string) => void;
    resolveLocalSetup?: GameRuntimeAdapter['resolveLocalSetup'];
    title: string;
    preparingDescription: string;
    loadingProgressText?: string;
};

const TutorialLocalGameRuntime = ({
    runtime,
    numPlayers,
    setupData,
}: {
    runtime: MatchRoomTutorialBoardRuntimeModel;
    numPlayers: number;
    setupData?: Record<string, unknown>;
}) => {
    const { playerID } = useDebug();
    const { t: tLobby } = useTranslation('lobby');
    const { openModal, closeModal } = useModalStack();
    const resumeModalIdRef = useRef<string | null>(null);
    const [restartVersion, setRestartVersion] = useState(0);
    const [handledProgressKey, setHandledProgressKey] = useState<string | null>(null);
    const progressSeed = buildTutorialProgressSeed(
        runtime.gameId,
        runtime.tutorialId,
        runtime.tutorialManifest?.id,
        runtime.tutorialManifest?.revision,
    ) ?? `tutorial-${runtime.gameId ?? 'unknown'}`;
    const tutorialSessionScope = useMemo(() => buildTutorialSessionScope({
        gameId: runtime.gameId,
        tutorialId: runtime.tutorialId,
        manifest: runtime.tutorialManifest,
    }), [
        runtime.gameId,
        runtime.tutorialId,
        runtime.tutorialManifest,
    ]);
    const restorableProgress = useMemo(() => readRestorableTutorialProgress({
        gameId: runtime.gameId,
        tutorialId: runtime.tutorialId,
        manifest: runtime.tutorialManifest,
        numPlayers,
    }), [
        numPlayers,
        runtime.gameId,
        runtime.tutorialId,
        runtime.tutorialManifest,
    ]);
    const progressKey = restorableProgress
        ? `${restorableProgress.seed}:${restorableProgress.stepIndex}:${restorableProgress.stepId}`
        : null;
    const shouldAskResume = Boolean(restorableProgress && progressKey !== handledProgressKey);
    const shouldRestorePersistedSession = useCallback((snapshot: LocalMatchSnapshot) => {
        if (!runtime.tutorialManifest) {
            return false;
        }
        return isRestorableTutorialProgressSnapshot({
            snapshot,
            manifest: runtime.tutorialManifest,
        });
    }, [runtime.tutorialManifest]);
    const seatControllers = useMemo(
        () => Object.fromEntries(
            Array.from({ length: numPlayers }, (_, index) => {
                const playerId = String(index);
                const manifest = runtime.tutorialManifest;
                if (manifest?.continueWithLocalAiAfterCompletion && manifest.playerId !== undefined && playerId !== manifest.playerId) {
                    return [playerId, { type: 'local-ai' as const }];
                }
                return [playerId, runtime.seatControllers?.[playerId] ?? { type: 'human' as const }];
            }),
        ),
        [numPlayers, runtime.seatControllers, runtime.tutorialManifest],
    );
    // 调试视角跨房间持久化，只能在当前教程的席位内沿用。
    const tutorialPlayerId = runtime.tutorialManifest?.playerId
        ?? (playerID !== null && Object.hasOwn(seatControllers, playerID) ? playerID : '0');

    useEffect(() => {
        if (!restorableProgress || !shouldAskResume) {
            return;
        }
        if (resumeModalIdRef.current) {
            return;
        }

        const freePlay = isTutorialFreePlay(restorableProgress.snapshot.state.sys.tutorial);
        const modalId = openModal({
            closeOnBackdrop: false,
            closeOnEsc: false,
            lockScroll: true,
            allowSystemBackNavigation: true,
            onClose: () => {
                resumeModalIdRef.current = null;
            },
            render: ({ close, closeOnBackdrop }) => (
                <ConfirmModal
                    title={tLobby(freePlay ? 'matchRoom.tutorialProgress.freePlayTitle' : 'matchRoom.tutorialProgress.title')}
                    description={tLobby(freePlay ? 'matchRoom.tutorialProgress.freePlayDescription' : 'matchRoom.tutorialProgress.description', {
                        current: restorableProgress.stepIndex + 1,
                        total: restorableProgress.totalSteps,
                    })}
                    confirmText={tLobby('matchRoom.tutorialProgress.continue')}
                    cancelText={tLobby('matchRoom.tutorialProgress.restart')}
                    onConfirm={() => {
                        close();
                        setHandledProgressKey(progressKey);
                    }}
                    onCancel={() => {
                        clearTutorialProgress({
                            gameId: runtime.gameId,
                            tutorialId: runtime.tutorialId,
                            manifestId: runtime.tutorialManifest?.id,
                            manifestRevision: runtime.tutorialManifest?.revision,
                        });
                        notifyTutorialProgressStorageChanged();
                        close();
                        setRestartVersion((version) => version + 1);
                        setHandledProgressKey(progressKey);
                    }}
                    closeOnBackdrop={closeOnBackdrop}
                    tone="cool"
                    panelClassName="rounded-[22px] border border-[#6c5736] bg-[linear-gradient(180deg,rgba(35,28,20,0.98),rgba(14,17,25,0.98))] p-6 text-center shadow-[0_24px_80px_rgba(0,0,0,0.45)]"
                    titleClassName="text-sm font-bold tracking-[0.22em] text-[#f2d49b]"
                    descriptionClassName="text-sm leading-6 text-[#f4ead4]"
                    confirmClassName="min-h-[56px] min-w-[176px] rounded-full bg-[#d9b36d] px-6 py-3 text-[16px] font-bold tracking-[0.10em] text-[#1e160d] hover:bg-[#f0ce88]"
                    cancelClassName="min-h-[56px] min-w-[176px] rounded-full border border-[#6f7f9a] bg-slate-900/40 px-6 py-3 text-[16px] font-bold tracking-[0.10em] text-[#dbe7ff] hover:bg-slate-800/70"
                />
            ),
        });
        resumeModalIdRef.current = modalId;

        return () => {
            if (resumeModalIdRef.current) {
                closeModal(resumeModalIdRef.current);
                resumeModalIdRef.current = null;
            }
        };
    }, [
        closeModal,
        openModal,
        progressKey,
        restorableProgress,
        shouldAskResume,
        runtime.gameId,
        runtime.tutorialId,
        runtime.tutorialManifest?.id,
        runtime.tutorialManifest?.revision,
        tLobby,
    ]);

    if (shouldAskResume) {
        return (
            <LoadingScreen
                anchor="container"
                title={runtime.title}
                description={tLobby('matchRoom.tutorialProgress.waitingChoice')}
                progressText={runtime.loadingProgressText}
            />
        );
    }

    return (
        <LocalGameProvider
            key={`${progressSeed}:${numPlayers}:${restartVersion}`}
            config={runtime.engineConfig}
            numPlayers={numPlayers}
            seed={progressSeed}
            randomSeed={runtime.tutorialManifest?.randomSeed}
            playerId={tutorialPlayerId}
            setupData={setupData}
            onCommandRejected={runtime.onCommandRejected}
            seatControllers={seatControllers}
            followCurrentTurnPlayer={runtime.tutorialManifest?.playerId === undefined && Boolean(runtime.engineConfig.resolveLocalRuntimeControlledPlayerId)}
            persistSession={Boolean(runtime.gameId)}
            persistGameId={runtime.gameId}
            shouldRestorePersistedSession={shouldRestorePersistedSession}
            disableLocalAiAutomation
        >
            <TutorialDispatchBridge
                tutorialManifest={runtime.tutorialManifest}
                sessionScope={tutorialSessionScope}
            >
                <BoardBridge
                    board={runtime.board}
                    gameId={runtime.gameId}
                    renderer={runtime.boardRenderer}
                    loading={(
                        <LoadingScreen
                            anchor="container"
                            title={runtime.title}
                            description={runtime.preparingDescription}
                            progressText={runtime.loadingProgressText}
                        />
                    )}
                />
            </TutorialDispatchBridge>
        </LocalGameProvider>
    );
};

export function MatchRoomTutorialBoardRuntime({ runtime }: { runtime: MatchRoomTutorialBoardRuntimeModel }) {
    const [searchParams] = useSearchParams();
    const runtimeLocalSetup = useMemo(
        () => runtime.resolveLocalSetup?.({
            searchParams,
            tutorialId: runtime.tutorialId,
            tutorialMode: true,
        }) ?? null,
        [runtime, searchParams],
    );
    const numPlayers = runtimeLocalSetup?.numPlayers ?? runtime.numPlayers ?? 2;
    const setupData = resolveRuntimeLocalSetupData(runtimeLocalSetup);
    const renderBoard = (numPlayers: number, setupData?: Record<string, unknown>) => (
        <TutorialLocalGameRuntime
            runtime={runtime}
            numPlayers={numPlayers}
            setupData={setupData}
        />
    );

    return renderBoard(numPlayers, setupData);
}
