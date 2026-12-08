import type { GameRuntimeAdapter } from '../gameRuntimeAdapter';
import UnmatchedStandaloneHome from './StandaloneHome';

export const unmatchedGameRuntimeAdapter: GameRuntimeAdapter = {
    StandaloneHome: UnmatchedStandaloneHome,
    hudFabLayout: {
        position: 'top-left',
        storageKey: 'game_hud_fab_position:unmatched:v1',
    },
    resolveLocalSetup: ({ searchParams }) => {
        const boardId = searchParams.get('boardId');
        const p1 = searchParams.get('p1');
        const p2 = searchParams.get('p2');
        const bot = searchParams.get('bot');
        const challenge = searchParams.get('challenge');
        const difficulty = searchParams.get('difficulty');
        const quickStart = searchParams.get('quickStart');
        if (!boardId && !p1 && !p2 && !bot && !challenge && !quickStart) {
            return null;
        }
        return {
            numPlayers: 2,
            setupData: {
                ...(boardId ? { boardId } : {}),
                ...(p1 && p2 ? { decks: [p1, p2] } : p1 ? { hero: p1 } : {}),
                ...(bot !== null ? { p2Bot: bot === '1' } : {}),
                ...(challenge ? {
                    challengeId: challenge,
                    challengeDifficulty: difficulty === 'heroic' ? 'heroic' : 'normal',
                } : {}),
                ...(quickStart === '1' ? { quickStart: true } : {}),
            },
        };
    },
};
