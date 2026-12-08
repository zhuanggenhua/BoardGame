import { describe, expect, it } from 'vitest';
import { unmatchedGameRuntimeAdapter } from '../runtimeAdapter';

describe('Unmatched standalone runtimeAdapter', () => {
    it('resolveLocalSetup 仅在带入独立主页开局参数时覆写本地配置', () => {
        expect(unmatchedGameRuntimeAdapter.resolveLocalSetup?.({
            searchParams: new URLSearchParams(),
        })).toBeNull();

        const resolved = unmatchedGameRuntimeAdapter.resolveLocalSetup?.({
            searchParams: new URLSearchParams('boardId=Soho&p1=AliceDeck&p2=DraculaDeck&bot=1&quickStart=1'),
        });
        expect(resolved).toEqual({
            numPlayers: 2,
            setupData: {
                boardId: 'Soho',
                decks: ['AliceDeck', 'DraculaDeck'],
                p2Bot: true,
                quickStart: true,
            },
        });
    });
    it('挑战的英雄难度从独立主页入口进入领域状态', async () => {
        const { UnmatchedDomain } = await import('../domain');
        const resolved = unmatchedGameRuntimeAdapter.resolveLocalSetup?.({ searchParams: new URLSearchParams('challenge=endlessvoyage&difficulty=heroic&quickStart=1') });
        expect(resolved?.setupData).toMatchObject({ challengeId: 'endlessvoyage', challengeDifficulty: 'heroic' });
        const random = { random: () => 0.5, d: () => 1, range: (min: number) => min, shuffle: <T>(array: T[]) => array };
        const core = UnmatchedDomain.setup(['0', '1'], random, resolved?.setupData, { mode: 'local' });
        expect(core.challengeDifficulty).toBe('heroic');
        expect(core.phase).toBe('playing');
    });
});
