import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { EventStreamEntry } from '../../../engine/types';
import { resolveAttackSpritePose } from '../threeRoomScene';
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

it('近战攻击驱动攻击者前冲腾跃与受击者后仰击退', () => {
    const combat = { id: '0:9', kind: 'attack' as const, sourceId: 'monster:mummy', targetId: 'player:0', durationMs: 1100 };
    const source = { id: 'monster:mummy', x: 100, y: 100, width: 64, height: 64, textureUrls: [] };
    const target = { id: 'player:0', x: 180, y: 100, width: 56, height: 56, textureUrls: [] };
    const windup = resolveAttackSpritePose('monster:mummy', combat, 0.12, source, target);
    const strike = resolveAttackSpritePose('monster:mummy', combat, 0.36, source, target);
    const recoil = resolveAttackSpritePose('player:0', combat, 0.45, source, target);
    expect(windup?.offsetX).toBeLessThan(0);
    expect(strike?.offsetX).toBeGreaterThan(40);
    expect(strike?.elevation).toBeGreaterThan(0);
    expect(recoil?.offsetX).toBeGreaterThan(0);
    expect(recoil?.hitFlash).toBe(true);
    const counter = { ...combat, contact: 'source' as const };
    expect(resolveAttackSpritePose(target.id, counter, .45, source, target)).toBeNull();
    expect(resolveAttackSpritePose(source.id, counter, .45, source, target)?.hitFlash).toBe(true);
    expect(resolveAttackSpritePose(target.id, { ...combat, contact: 'none' }, .45, source, target)).toBeNull();
});

it('枪击只在掷骰结束时响一次，射手后坐后目标受击', () => {
    const fire = vi.fn();
    const entry: EventStreamEntry = { id: 8, event: { type: 'HAUNT_ATTACK_RESOLVED',
        payload: { attackerPlayerId: '0', defenderMonsterId: 'mummy', weaponCardId: 'gun-armory-1-2' }, timestamp: 8 } };
    const {result, rerender} = renderHook(({events, ready}) => useSceneCombatMotion(events, false, 0, ready, fire),
        { initialProps: {events: [] as EventStreamEntry[], ready: false} });
    rerender({events: [entry], ready: false});
    expect(fire).not.toHaveBeenCalled();
    rerender({events: [entry], ready: true});
    rerender({events: [entry], ready: true});
    expect(fire).toHaveBeenCalledTimes(1);
    expect(result.current).toMatchObject({projectile: 'bullet', durationMs: 620});
    const shot = result.current!;
    const source = { id: shot.sourceId, x: 0, y: 0, width: 60, height: 60, textureUrls: [] };
    const target = { ...source, id: shot.targetId, x: 280 };
    expect(resolveAttackSpritePose(source.id, shot, .09, source, target)?.offsetX).toBeLessThan(0);
    expect(resolveAttackSpritePose(target.id, shot, .1, source, target)).toBeNull();
    expect(resolveAttackSpritePose(target.id, shot, .24, source, target)?.hitFlash).toBe(true);
});
