/* @vitest-environment happy-dom */
import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { MatchState } from '../../../engine/types';
import type { BetrayalCore } from '../game';
import { useAiPlayback, useOnlineAiFrames } from '../useAiPlayback';
import { EVENTS } from '../events';

afterEach(() => vi.useRealTimers());

it('移动自动放行，结算可提前跳过，同一结算不会重复暂停', () => {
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
    act(() => vi.advanceTimersByTime(6000));
    expect(pause).toHaveBeenLastCalledWith(true);
    act(() => result.current!());
    rerender({ count: 2, card: 'ring' });
    expect(result.current).toBeUndefined();
    expect(pause.mock.calls).toEqual([[true], [false], [true], [false]]);
});

it('只在 AI 结果可读后计时，自动放行不代替玩家确认', () => {
    vi.useFakeTimers();
    const pause = vi.fn();
    const { rerender, result } = renderHook(({ ready }) =>
        useAiPlayback([], pause, 'roll', false, ready), { initialProps: { ready: false } });
    act(() => vi.advanceTimersByTime(15000));
    expect(pause).toHaveBeenLastCalledWith(true);
    rerender({ ready: true });
    act(() => vi.advanceTimersByTime(7900));
    expect(pause).toHaveBeenLastCalledWith(true);
    act(() => vi.advanceTimersByTime(100));
    expect(pause).toHaveBeenLastCalledWith(false);
    expect(result.current).toBeUndefined();
    const human = renderHook(() => useAiPlayback([], undefined, 'roll'));
    expect(human.result.current).toBeUndefined();
});

it('联机 AI 结算后收到连续推送，提前跳过仍按顺序演出，真人回合恢复实时', () => {
    vi.useFakeTimers();
    const snapshot = (id: number, player: string) => ({
        core: { currentPlayer: player, phase: 'preHaunt' },
        sys: { eventStream: { nextId: id + 1, entries: [{ id, event: { type: EVENTS.EXPLORER_MOVED } }] } },
    } as MatchState<BetrayalCore>);
    const first = snapshot(1, '1'), second = snapshot(2, '1'), human = snapshot(3, '0');
    const { result, rerender } = renderHook(live => {
        const { frame, hold } = useOnlineAiFrames(live, '0');
        const skip = useAiPlayback(frame.sys.eventStream!.entries, frame.core.currentPlayer === '1' ? hold : undefined,
            frame === first ? 'discovery' : null);
        return { frame, skip };
    }, { initialProps: first });
    rerender(second);
    rerender(human);
    act(() => vi.advanceTimersByTime(5000));
    expect(result.current.frame).toBe(first);
    act(() => result.current.skip!());
    act(() => vi.advanceTimersByTime(100));
    expect(result.current.frame).toBe(second);
    act(() => vi.advanceTimersByTime(2000));
    act(() => vi.advanceTimersByTime(100));
    expect(result.current.frame).toBe(human);
    expect(result.current.skip).toBeUndefined();
});
