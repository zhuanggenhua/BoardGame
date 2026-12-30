/* @vitest-environment happy-dom */
import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useAiPlayback } from '../useAiPlayback';
import { EVENTS } from '../events';

afterEach(() => vi.useRealTimers());

it('移动自动放行，结算停到读完，同一结算不会重复暂停', () => {
    vi.useFakeTimers();
    const pause = vi.fn();
    const entries = [EVENTS.EXPLORER_MOVED, EVENTS.ROOM_EXPLORED].map((type, id) =>
        ({ id, event: { type, timestamp: id, payload: { playerId: '1' } } }));
    const { result, rerender } = renderHook(({ count, card }) =>
        useAiPlayback(entries.slice(0, count), pause, card),
        { initialProps: { count: 0, card: '' } });
    rerender({ count: 1, card: '' });
    expect(result.current).toBeUndefined();
    expect(pause).toHaveBeenLastCalledWith(true);
    act(() => vi.advanceTimersByTime(2000));
    expect(pause).toHaveBeenLastCalledWith(false);
    rerender({ count: 2, card: 'ring' });
    act(() => vi.advanceTimersByTime(30000));
    expect(pause).toHaveBeenLastCalledWith(true);
    act(() => result.current!());
    rerender({ count: 2, card: 'ring' });
    expect(result.current).toBeUndefined();
    expect(pause.mock.calls).toEqual([[true], [false], [true], [false]]);
});
