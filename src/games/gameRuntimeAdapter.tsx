import type { ComponentType, ReactNode } from 'react';
import type { MatchState } from '../engine/types';
import type { MatchSeatSwapConfig } from '../components/game/framework/matchSeatSwap';
import type { FabMenuPosition } from '../components/system/FabMenu';
import type { GameSetupSelections } from '../shared/gameSetupOptions';

export type GameHudRuntimeMode = 'local' | 'online' | 'tutorial' | 'test';

export type GameHudForceDismissInput = {
    gameId?: string;
    state?: MatchState<unknown> | null;
    playerId?: string | null;
    dispatch: (type: string, payload?: Record<string, unknown>) => void;
};

export type GameRuntimeSettingsSectionProps = {
    t: (key: string) => string;
};

export type GameRuntimePageProviderProps = {
    children: ReactNode;
};

export type GameRuntimeSeatSwapMode = MatchSeatSwapConfig['mode'];
export type GameRuntimeSeatSwapConfig = MatchSeatSwapConfig;

export type GameRuntimeLocalSetupContext = {
    searchParams: URLSearchParams;
    tutorialId?: string;
    tutorialMode?: boolean;
};

export type GameRuntimeCreateRoomSetupContext = {
    numPlayers: number;
    setupSelections?: GameSetupSelections;
    setupData?: Record<string, unknown>;
};

export type GameHudFabLayout = {
    /** Scope game-owned button styles to the shared menu root, including its satellites. */
    className?: string;
    position?: FabMenuPosition;
    storageKey?: string;
    legacyOffsetStorageKey?: string;
    resolveInitialOffset?: (viewportHeight: number) => { left?: number; top?: number };
};

export type GameRuntimeLocalSetupResult = {
    numPlayers: number;
    setupSelections?: GameSetupSelections;
    setupData?: Record<string, unknown>;
};

export type GameRuntimeLocalSetupGateProps = {
    mode: 'local' | 'create-room';
    searchParams: URLSearchParams;
    initialSetup: GameRuntimeLocalSetupResult;
    onConfirm: (setup: GameRuntimeLocalSetupResult) => void;
};

export type GameStandaloneHomeProps = {
    gameId: string;
    returnToPath: string;
    onExitToLobby: () => void;
};

export type GameRuntimeAdapter = {
    PageProvider?: ComponentType<GameRuntimePageProviderProps>;
    hudFabLayout?: GameHudFabLayout;
    dismissTransientUi?: () => boolean;
    forceDismissHud?: (args: GameHudForceDismissInput) => boolean;
    HudSettingsSection?: ComponentType<GameRuntimeSettingsSectionProps>;
    seatSwap?: GameRuntimeSeatSwapConfig;
    resolveLocalSetup?: (context: GameRuntimeLocalSetupContext) => GameRuntimeLocalSetupResult | null;
    LocalSetupGate?: ComponentType<GameRuntimeLocalSetupGateProps>;
    resolveCreateRoomSetup?: (context: GameRuntimeCreateRoomSetupContext) => GameRuntimeLocalSetupResult | null;
    CreateRoomSetupGate?: ComponentType<GameRuntimeLocalSetupGateProps>;
    StandaloneHome?: ComponentType<GameStandaloneHomeProps>;
};

function DefaultGamePageRuntimeProvider({ children }: GameRuntimePageProviderProps) {
    return <>{children}</>;
}

export const defaultGameRuntimeAdapter: GameRuntimeAdapter = {
    PageProvider: DefaultGamePageRuntimeProvider,
    dismissTransientUi: () => false,
    forceDismissHud: () => false,
};
