import { act, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { BetrayalCore } from '../game';
import { useManorFeedback } from '../useManorFeedback';
import { MANOR_SFX } from '../audio.config';
import { playSound } from '../../../lib/audio/useGameAudio';

vi.mock('../../../lib/audio/useGameAudio', () => ({ playSound: vi.fn() }));

const board = { phase: 'haunt', scenarioRuntime: { deadExplorerPlayerIds: [] } } as unknown as BetrayalCore;

it('等骰子停稳再播放破咒，重绘不重复，回退丢弃旧结果', () => {
    vi.mocked(playSound).mockClear();
    const { result, rerender } = renderHook(({ readable, revision }) =>
        useManorFeedback(board, 'attempt', readable, revision),
        { initialProps: { readable: false, revision: 0 } });
    act(() => result.current(MANOR_SFX.mirror));
    expect(playSound).not.toHaveBeenCalled();
    rerender({ readable: true, revision: 0 });
    rerender({ readable: true, revision: 0 });
    expect(playSound).toHaveBeenCalledExactlyOnceWith(MANOR_SFX.mirror);
    rerender({ readable: false, revision: 0 });
    act(() => result.current(MANOR_SFX.shatter));
    rerender({ readable: true, revision: 1 });
    expect(playSound).toHaveBeenCalledTimes(1);
});

it('结局片开始时不叠加胜负提示音', () => {
    vi.mocked(playSound).mockClear();
    const { rerender } = renderHook((core: BetrayalCore) =>
        useManorFeedback(core, null, true, 0), { initialProps: board });
    rerender({ ...board, phase: 'endgame', endgameResult: { winners: ['1'] } } as BetrayalCore);
    expect(playSound).not.toHaveBeenCalled();
});
