import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router-dom';
import { useTutorial, useTutorialBridge } from '../../contexts/TutorialContext';
import { UndoProvider } from '../../contexts/UndoContext';
import { clearMatchCredentials, clearOwnerActiveMatch, exitMatch, readStoredMatchCredentials, suppressOwnerActiveMatch } from '../../hooks/match/useMatchStatus';
import { lobbySocket } from '../../services/lobbySocket';
import { useGameAudio } from '../../lib/audio/useGameAudio';
import type { GameBoardProps } from '../../engine/transport/protocol';
import { buildUnmatchedAiLegalActions } from './ai';
import { UNMATCHED_AUDIO_CONFIG } from './audio.config';
import { playUnmatchedEffect } from './audio-runtime';
import { FeedbackModal } from '../../components/system/FeedbackModal';
import { GameHUD } from '../../components/game/framework/widgets/GameHUD';
import type { UnmatchedCore } from './domain/core-types';
import { mountUnmatchedUi } from './ui/app.mjs';
import { useOptionalGameClient } from '../../engine/transport/reactContext';
import { getUndoSnapshotCount, UNDO_COMMANDS } from '../../engine/systems/UndoSystem';

export default function Board(props: GameBoardProps<UnmatchedCore>) {
    const { G, dispatch, playerID, isMultiplayer, matchData } = props;
    const { i18n } = useTranslation('game-unmatched');
    const { matchId } = useParams();
    const navigate = useNavigate();
    const matchIdRef = useRef(matchId);
    matchIdRef.current = matchId;
    const tutorial = useTutorial();
    const gameClient = useOptionalGameClient();
    const paused = !isMultiplayer && !!gameClient?.localAutomationPaused;
    const pauseRef = useRef({ paused, set: gameClient?.setLocalAutomationPaused });
    useLayoutEffect(() => {
        pauseRef.current = { paused, set: gameClient?.setLocalAutomationPaused };
    }, [paused, gameClient?.setLocalAutomationPaused]);
    useTutorialBridge(G.sys.tutorial, dispatch);
    const host = useRef<HTMLDivElement>(null);
    const [feedbackOpen, setFeedbackOpen] = useState(false);
    const controller = useRef<ReturnType<typeof mountUnmatchedUi> | null>(null);
    const current = useRef(props);
    current.current = props;
    const tutorialRef = useRef(tutorial);
    tutorialRef.current = tutorial;

    useEffect(() => {
        if (!host.current) return;
        const sendConfig = (config: { boardId: string; decks: string[]; bot: boolean; challenge?: { slug: string; difficulty?: string } }) => {
            const { G: state, dispatch: send, playerID: player, isMultiplayer: online } = current.current;
            const core = state.core;
            if (core.phase !== 'configure') return;
            const own = online && typeof player === 'string' && /^\d+$/.test(player) ? player : '0';
            if (!online || own === '0') {
                const challengeId = config.challenge?.slug ?? null;
                if (config.boardId !== core.boardId || config.bot !== core.seats[1].isBot || challengeId !== core.challengeId || (config.challenge?.difficulty && config.challenge.difficulty !== core.challengeDifficulty)) {
                    send('UNMATCHED_UPDATE_CONFIG', { boardId: config.boardId, p2Bot: config.bot, challengeId, challengeDifficulty: config.challenge?.difficulty === 'heroic' ? 'heroic' : 'normal' });
                }
            }
            for (const configuredSeat of core.seats) {
                const seat = configuredSeat.seatId;
                if ((online && seat !== own) || (config.challenge && seat === '1')) continue;
                const hero = config.decks[Number(seat)];
                if (hero && hero !== configuredSeat.hero) send('UNMATCHED_SELECT_HERO', { hero, seatId: seat });
            }
        };
        let pendingRelease: { matchId: string; playerId: string; credentials: string } | null = null;
        const exitToGameHome = () => {
            const activeMatchId = matchIdRef.current;
            const { isMultiplayer: online, G: state } = current.current;
            const shouldReleaseOnlineSeat = Boolean(
                online
                && activeMatchId
                && (state.core.phase === 'configure' || state.core.phase === 'gameover'),
            );
            const stored = shouldReleaseOnlineSeat && activeMatchId
                ? readStoredMatchCredentials(activeMatchId)
                : null;
            if (shouldReleaseOnlineSeat && activeMatchId) {
                clearMatchCredentials(activeMatchId);
                clearOwnerActiveMatch(activeMatchId);
                suppressOwnerActiveMatch(activeMatchId);
                if (stored?.credentials && stored.playerID) {
                    pendingRelease = {
                        matchId: activeMatchId,
                        playerId: stored.playerID,
                        credentials: stored.credentials,
                    };
                }
            }
            controller.current?.dispose();
            controller.current = null;
            // 先卸载 MatchRoom 再延迟释放线上座位，避免房间消失触发 MatchRoom 的“房间已销毁回大厅”重跳覆盖游戏主页。
            navigate('/play/unmatched/home', { replace: true });
        };
        controller.current = mountUnmatchedUi(host.current, {
            openFeedback: () => setFeedbackOpen(true),
            togglePause: () => pauseRef.current.set?.(!pauseRef.current.paused),
            undo: () => {
                const { G: state, dispatch: send, isMultiplayer: online } = current.current;
                if (!online && !state.core.tutorial && getUndoSnapshotCount(state.sys.undo) > 0 && !state.sys.undo?.pendingRequest)
                    send(UNDO_COMMANDS.REQUEST_UNDO, { localAutoApprove: true });
            },
            choice: choice => current.current.dispatch('UNMATCHED_SUBMIT_CHOICE', { choice }),
            configure: sendConfig,
            start: async config => {
                sendConfig(config);
                const deadline = performance.now() + 2000;
                const matchesConfig = () => {
                    const core = current.current.G.core;
                    return core.phase === 'configure'
                        && core.boardId === config.boardId
                        && core.seats.every((seat, index) => seat.hero === config.decks[index] && (!config.bot || index !== 1 || seat.isBot));
                };
                while (!matchesConfig() && performance.now() < deadline) {
                    await new Promise<void>(resolve => window.requestAnimationFrame(() => resolve()));
                }
                if (!matchesConfig()) throw new Error('开局配置尚未同步，拒绝用旧配置开始对局');
                current.current.dispatch('UNMATCHED_START_MATCH', {});
            },
            resign: () => current.current.dispatch('UNMATCHED_RESIGN', {}),
            exit: exitToGameHome,
            returnMainMenu: () => { controller.current?.dispose(); controller.current = null; navigate('/play/unmatched/home'); },
            enterLanding: () => { controller.current?.dispose(); controller.current = null; navigate('/play/unmatched/home'); },
            startTutorial: () => {
                controller.current?.dispose();
                controller.current = null;
                navigate('/play/unmatched/tutorial?returnTo=%2Fplay%2Funmatched%2Fhome');
            },
            quitLanding: () => { controller.current?.dispose(); controller.current = null; navigate('/'); },
            reset: () => current.current.reset?.(),
            onlineHero: hero => { if (hero) current.current.dispatch('UNMATCHED_SELECT_HERO', { hero }); },
            onlineStart: () => current.current.dispatch('UNMATCHED_START_MATCH', {}),
            tutorialNext: complete => {
                const step = current.current.G.sys.tutorial?.step?.id;
                if (step === 'opening') tutorialRef.current.nextStep();
                else if (complete && step === 'unity-completion') tutorialRef.current.nextStep('auto');
            },
        });
        return () => {
            controller.current?.dispose();
            controller.current = null;
            if (pendingRelease) {
                const release = pendingRelease;
                pendingRelease = null;
                window.setTimeout(() => {
                    void exitMatch('unmatched', release.matchId, release.playerId, release.credentials, release.playerId === '0')
                        .catch(() => {})
                        .finally(() => {
                            lobbySocket.requestRefresh('unmatched');
                        });
                }, 50);
            }
        };
    }, []);

    const core = G.core;
    useGameAudio({ config: UNMATCHED_AUDIO_CONFIG, gameId: 'unmatched', G: core,
        ctx: { currentPlayer: core.activeSeatId, phase: core.phase }, eventEntries: G.sys.eventStream.entries, playEffect: playUnmatchedEffect });
    const viewer = isMultiplayer
        ? core.seats.find(seat => seat.seatId === playerID)?.seatId ?? 'spectator'
        : (core.tutorial || core.seats[1].isBot ? '0' : (core.activeSeatId ?? '0'));
    useEffect(() => {
        const playerNames = matchData?.map(player => player.name ?? '') ?? null;
        controller.current?.update({ core, snapshot: core.views[viewer] ?? null, viewer, isMultiplayer: !!isMultiplayer, matchId, locale: i18n.language, playerNames, paused, canPause: !isMultiplayer && !!gameClient?.setLocalAutomationPaused, canUndo: !isMultiplayer && !core.tutorial && getUndoSnapshotCount(G.sys.undo) > 0 && !G.sys.undo?.pendingRequest });
    }, [core, viewer, isMultiplayer, matchId, i18n.language, matchData, paused, gameClient?.setLocalAutomationPaused, G.sys.undo]);

    useEffect(() => {
        if (paused || isMultiplayer || !core.tutorial || core.phase !== 'playing' || core.activeSeatId !== '1' || playerID !== '1') return;
        const action = buildUnmatchedAiLegalActions({ playerId: '1', state: G })[0];
        const command = action?.commands[0];
        if (!command || command.type !== 'UNMATCHED_SUBMIT_CHOICE') return;
        const timer = window.setTimeout(() => dispatch(command.type, command.payload), 500);
        return () => window.clearTimeout(timer);
    }, [G, core, dispatch, isMultiplayer, playerID, paused]);

    return <UndoProvider value={{ G, dispatch, playerID, isGameOver: core.phase === 'gameover', isLocalMode: !isMultiplayer }}>
        <div ref={host} className="unmatched-board-root" />
        {core.phase === 'playing' && !core.tutorial && <GameHUD undoOnly mode={isMultiplayer ? 'online' : 'local'} gameId="unmatched" myPlayerId={playerID} matchId={matchId} />}
        {feedbackOpen && <FeedbackModal onClose={() => setFeedbackOpen(false)} />}
    </UndoProvider>;
}
