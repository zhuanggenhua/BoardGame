import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { EventStreamEntry } from '../../../engine/types';
import { useSceneCombatMotion } from '../useSceneCombatMotion';

afterEach(() => vi.useRealTimers());

it('同批攻击和偷取按事件顺序逐个呈现', () => {
    vi.useFakeTimers();
    const entries: EventStreamEntry[] = [
        { id: 1, event: { type: 'MONSTER_ATTACK_HERO_RESOLVED', payload: { monsterId: 'mummy', targetPlayerId: '0' }, timestamp: 1 } },
        { id: 2, event: { type: 'MUMMY_ATTACK_REWARD_RESOLVED', payload: { choice: 'steal', stolenCardId: 'dynamite', defenderPlayerId: '0', monsterId: 'mummy' }, timestamp: 2 } },
    ];
    const { result, rerender } = renderHook(({ events }) => useSceneCombatMotion(events, false), { initialProps: { events: [] as EventStreamEntry[] } });
    rerender({ events: entries });
    expect(result.current).toMatchObject({ id: '0:1', kind: 'attack' });
    act(() => vi.advanceTimersByTime(1200));
    expect(result.current).toMatchObject({ id: '0:2', kind: 'steal', itemId: 'dynamite' });
    act(() => vi.advanceTimersByTime(5000));
    expect(result.current).toMatchObject({ id: '0:2' });
    act(() => result.current?.onPresentationComplete?.('0:2'));
    expect(result.current).toBeUndefined();
});

it('撤回后复用事件编号时仍播放新动作', () => {
    vi.useFakeTimers();
    const entry: EventStreamEntry = { id: 1, event: { type: 'MUMMY_ATTACK_REWARD_RESOLVED', payload: { choice: 'steal', stolenCardId: 'dynamite', defenderPlayerId: '0', monsterId: 'mummy' }, timestamp: 1 } };
    const { result, rerender } = renderHook(({ events, revision }) => useSceneCombatMotion(events, false, revision), { initialProps: { events: [] as EventStreamEntry[], revision: 0 } });
    rerender({ events: [entry], revision: 0 });
    expect(result.current?.id).toBe('0:1');
    rerender({ events: [], revision: 1 });
    expect(result.current).toBeUndefined();
    rerender({ events: [entry], revision: 1 });
    expect(result.current?.id).toBe('1:1');
});

it('攻击等待骰子结果可读后才开始呈现', () => {
    vi.useFakeTimers();
    const entry: EventStreamEntry = { id: 1, event: { type: 'MONSTER_ATTACK_HERO_RESOLVED', payload: { monsterId: 'mummy', targetPlayerId: '0' }, timestamp: 1 } };
    const { result, rerender } = renderHook(({ events, ready }) => useSceneCombatMotion(events, false, 0, ready), {
        initialProps: { events: [] as EventStreamEntry[], ready: false },
    });
    rerender({ events: [entry], ready: false });
    act(() => vi.advanceTimersByTime(3000));
    expect(result.current).toBeUndefined();
    rerender({ events: [entry], ready: true });
    expect(result.current).toMatchObject({ id: '0:1', kind: 'attack' });
    act(() => vi.advanceTimersByTime(1200));
    expect(result.current).toBeUndefined();
});
