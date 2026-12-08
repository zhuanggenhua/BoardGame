import { useCallback, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { MobileBoardShell } from '../components/game/framework/MobileBoardShell';
import { GameNamespaceLoadError } from '../components/system/GameNamespaceLoadError';
import { LoadingScreen } from '../components/system/LoadingScreen';
import { getGameById } from '../config/games.config';
import { GamePageRuntimeProvider } from '../games/pageRuntimeAdapter';
import { getGameImplementation } from '../games/registry';
import { useGameImplementationReady } from '../games/useGameImplementationReady';
import { useGameNamespaceReady } from '../hooks/useGameNamespaceReady';
import { getGamePageDataAttributes, syncGamePageDocumentAttributes } from '../shared/mobileSupport';

function resolveSafeReturnPath(raw: string | null, fallbackPath: string): string {
    if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\')) {
        return fallbackPath;
    }
    try {
        const parsed = new URL(raw, window.location.origin);
        return parsed.origin === window.location.origin ? `${parsed.pathname}${parsed.search}${parsed.hash}` : fallbackPath;
    } catch {
        return fallbackPath;
    }
}

/** 承载游戏自带独立主页 / 大厅（/play/:gameId/home），由 manifest.standaloneHome 与 runtimeAdapter.StandaloneHome 驱动。 */
export default function StandaloneGameHomePage() {
    const { gameId } = useParams();
    const [searchParams] = useSearchParams();
    const navigate = useNavigate();
    const { t, i18n } = useTranslation('lobby');

    const {
        isGameNamespaceReady,
        gameNamespaceError,
        retryGameNamespaceLoad,
    } = useGameNamespaceReady(gameId, i18n);
    const {
        isGameImplementationReady,
        gameImplementationError,
        retryGameImplementationLoad,
    } = useGameImplementationReady(gameId);

    const gameConfig = gameId ? getGameById(gameId) : undefined;
    const gamePageDataAttributes = useMemo(
        () => getGamePageDataAttributes(gameId, gameConfig),
        [gameConfig, gameId],
    );

    useEffect(() => syncGamePageDocumentAttributes(gamePageDataAttributes), [gamePageDataAttributes]);

    const returnToPath = useMemo(() => {
        const defaultPath = gameId ? `/?game=${encodeURIComponent(gameId)}` : '/';
        return resolveSafeReturnPath(searchParams.get('from'), defaultPath);
    }, [gameId, searchParams]);

    const handleExitToLobby = useCallback(() => {
        navigate(returnToPath);
    }, [navigate, returnToPath]);

    const StandaloneHome = useMemo(() => {
        if (!gameId || !isGameImplementationReady) return null;
        return getGameImplementation(gameId)?.runtimeAdapter?.StandaloneHome ?? null;
    }, [gameId, isGameImplementationReady]);

    if (!gameId || !gameConfig || !gameConfig.enabled || gameConfig.standaloneHome !== true) {
        return <Navigate to="/" replace />;
    }

    if (gameNamespaceError) {
        return (
            <GameNamespaceLoadError
                gameId={gameId}
                error={gameNamespaceError}
                onRetry={retryGameNamespaceLoad}
            />
        );
    }

    if (gameImplementationError) {
        return (
            <GameNamespaceLoadError
                gameId={gameId}
                error={gameImplementationError}
                onRetry={retryGameImplementationLoad}
                titleKey="matchRoom.clientLoadFailed"
                descriptionKey="matchRoom.clientLoadFailedDesc"
            />
        );
    }

    if (!isGameNamespaceReady || !isGameImplementationReady) {
        return (
            <LoadingScreen
                platform
                description={t('matchRoom.preparingMatch')}
                progressText={t('matchRoom.loadingProgress.loadingGameModule')}
            />
        );
    }

    if (!StandaloneHome) {
        return <Navigate to={returnToPath} replace />;
    }

    return (
        <div className="relative w-full game-page-viewport bg-black overflow-hidden font-sans" {...gamePageDataAttributes}>
            <GamePageRuntimeProvider gameId={gameId}>
                <MobileBoardShell battlefieldZoomMode={gameConfig.mobileBattlefieldZoom}>
                    <div
                        className="w-full h-full"
                        style={{
                            '--font-game-display': gameConfig.fontFamily?.display ? `'${gameConfig.fontFamily.display}', serif` : undefined,
                        } as React.CSSProperties}
                    >
                        <StandaloneHome
                            gameId={gameId}
                            returnToPath={returnToPath}
                            onExitToLobby={handleExitToLobby}
                        />
                    </div>
                </MobileBoardShell>
            </GamePageRuntimeProvider>
        </div>
    );
}
