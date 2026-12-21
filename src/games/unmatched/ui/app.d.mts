import type { Snapshot, UnmatchedCore } from '../domain/core-types';
interface Config { boardId: string; decks: string[]; bot: boolean; playerCount?: 2 | 4; challenge?: { slug: string; difficulty?: string } }
interface Callbacks {
    choice: (choice: Record<string, unknown>) => void;
    configure: (config: Config) => void;
    start: (config: Config) => void;
    resign: () => void;
    exit: () => void;
    reset: () => void;
    onlineHero: (hero: string | undefined) => void;
    onlineStart: () => void;
    tutorialNext: (complete: boolean) => void;
    initialScreen?: string;
    locale?: string;
    onlineClient?: EventTarget | null;
    returnMainMenu?: () => void;
    enterLanding?: () => void;
    startTutorial?: () => void;
    quitLanding?: () => void;
    reconnectActiveMatch?: (matchId: string) => void;
    openFeedback?: () => void;
    togglePause?: () => void;
    undo?: (action: 'REQUEST_UNDO' | 'CANCEL_UNDO' | 'APPROVE_UNDO' | 'REJECT_UNDO') => void;
}
export function mountUnmatchedUi(root: HTMLElement, callbacks: Callbacks): {
    update(state: {
        core: UnmatchedCore;
        snapshot: Snapshot | null;
        viewer: string;
        isMultiplayer: boolean;
        matchId?: string;
        locale: string;
        playerNames?: string[] | null;
        paused?: boolean;
        canPause?: boolean;
        undoStatus?: 'canRequest' | 'isRequester' | 'canReview' | null;
    }): void;
    dispose(): void;
};
