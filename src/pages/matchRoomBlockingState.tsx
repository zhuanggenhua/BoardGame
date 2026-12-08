import { LoadingScreen } from '../components/system/LoadingScreen';
import { GameNamespaceLoadError } from '../components/system/GameNamespaceLoadError';
import { PlatformButton } from '../components/common/ui';
import '../components/system/platform-prematch.css';
import { HudPortal } from '../core';
import type {
    MatchRoomBlockingReadyState,
    MatchRoomBlockingState,
} from './matchRoomBlockingResolver';

export const MatchRoomBlockingGate = ({
    state,
}: {
    state: Exclude<MatchRoomBlockingState, MatchRoomBlockingReadyState>;
}) => {
    switch (state.kind) {
        case 'namespace-error':
            return (
                <GameNamespaceLoadError
                    gameId={state.gameId}
                    error={state.error}
                    onRetry={state.onRetry}
                />
            );
        case 'implementation-error':
            return (
                <GameNamespaceLoadError
                    gameId={state.gameId}
                    error={state.error}
                    onRetry={state.onRetry}
                    titleKey="matchRoom.clientLoadFailed"
                    descriptionKey="matchRoom.clientLoadFailedDesc"
                />
            );
        case 'loading':
            return (
                <HudPortal>
                    <LoadingScreen platform
                        description={state.description}
                        progressText={state.progressText}
                    />
                </HudPortal>
            );
        case 'autojoin-loading':
            return (
                <HudPortal>
                    <LoadingScreen platform
                        description={state.description}
                        progressText={state.progressText}
                    />
                </HudPortal>
            );
        case 'autojoin-error':
            return (
                <div data-platform-prematch-surface="true" className="platform-prematch-page w-full game-page-viewport flex items-center justify-center">
                    <div className="platform-prematch-card p-6 text-center">
                        <div className="platform-prematch-muted text-lg mb-4">{state.message}</div>
                        <PlatformButton
                            onClick={() => state.onBack()}
                            className="px-6 py-2"
                        >
                            {state.backLabel}
                        </PlatformButton>
                    </div>
                </div>
            );
        default:
            return null;
    }
};
