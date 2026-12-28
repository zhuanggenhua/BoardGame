import { describe, expect, it } from 'vitest';
import { ACTION_COUNTER_FRAME_KIND, findCounterTargetFrameId } from '../domain/actionCounter';
import { makeMatchState, makeState } from './helpers';
import { reduceSmashUpMatchState } from '../domain/actionResolutionFrame';
import { SU_EVENTS } from '../domain/types';
import { createSmashUpEventSystem } from '../domain/systems';

describe('行动反制的目标事务', () => {
    it('根据行动实例沿父链找到目标，允许行动帧位于两个响应窗口之间', () => {
        const state = makeMatchState(makeState());
        state.sys.resolution = {
            activeFrameId: 'counter-child',
            frames: [
                { id: 'counter-target', kind: ACTION_COUNTER_FRAME_KIND, metadata: { pending: { actionInstanceId: 'target' } } },
                { id: 'action-child', kind: 'smashup-action-resolution', parentFrameId: 'counter-target' },
                { id: 'counter-child', kind: ACTION_COUNTER_FRAME_KIND, parentFrameId: 'action-child', metadata: { pending: { actionInstanceId: 'child' } } },
                { id: 'unrelated', kind: ACTION_COUNTER_FRAME_KIND, metadata: { pending: { actionInstanceId: 'other' } } },
            ] as any,
        };
        expect(findCounterTargetFrameId(state, 'counter-child', 'target')).toBe('counter-target');
        expect(findCounterTargetFrameId(state, 'counter-child', 'other')).toBeUndefined();
    });

    it('损坏的父链明确报错，不误认反制目标', () => {
        const state = makeMatchState(makeState());
        state.sys.resolution = {
            activeFrameId: 'counter-child',
            frames: [
                { id: 'counter-child', kind: ACTION_COUNTER_FRAME_KIND, parentFrameId: 'missing' },
            ] as any,
        };
        expect(() => findCounterTargetFrameId(state, 'counter-child', 'target')).toThrow('父帧不存在');
    });

    it('两层反制窗口结束时保留行动事务并可从完整状态快照恢复', () => {
        const state = makeMatchState(makeState());
        state.sys.resolution = { activeFrameId: 'counter-b', frames: [
            { id: 'action-a', kind: 'smashup-action-resolution', status: 'suspended', suspendedByFrameId: 'counter-a', metadata: { actionWork: [{ id: 'body', kind: 'body' }] } },
            { id: 'counter-a', kind: ACTION_COUNTER_FRAME_KIND, parentFrameId: 'action-a', status: 'suspended', suspendedByFrameId: 'action-b' },
            { id: 'action-b', kind: 'smashup-action-resolution', parentFrameId: 'counter-a', status: 'suspended', suspendedByFrameId: 'counter-b', metadata: { actionWork: [{ id: 'body', kind: 'body' }] } },
            { id: 'counter-b', kind: ACTION_COUNTER_FRAME_KIND, parentFrameId: 'action-b', status: 'running' },
        ] as any };
        const event = { type: SU_EVENTS.ACTION_COUNTER_WINDOWS_RESOLVED, timestamp: 12, payload: {
            counterFrameId: 'counter-b', targetCounterFrameId: 'counter-a', counterActionId: 'action-b', targetActionId: 'action-a',
        } } as const;
        const resolved = reduceSmashUpMatchState(JSON.parse(JSON.stringify(state)), event);
        expect(resolved.sys.resolution?.frames.map(frame => frame.id)).toEqual(['action-a', 'action-b']);
        expect(resolved.sys.resolution?.frames.find(frame => frame.id === 'action-b')).toMatchObject({
            parentFrameId: 'action-a', status: 'running', metadata: { actionWork: [{ id: 'body', kind: 'body' }] },
        });
        expect(resolved.sys.resolution?.frames.find(frame => frame.id === 'action-a')).toMatchObject({
            status: 'suspended', suspendedByFrameId: 'action-b',
        });
        expect(resolved.sys.resolution?.activeFrameId).toBe('action-b');
    });

    it('反制窗口历史事件不向任何玩家或旁观者暴露私有续接', () => {
        const state = makeMatchState(makeState());
        const secret = 'private-counter-continuation-sentinel';
        state.sys.eventStream = { nextId: 3, maxEntries: 200, entries: [{ id: 1, event: {
            type: SU_EVENTS.ACTION_COUNTER_WINDOW_OPENED, timestamp: 1,
            payload: { frameId: 'counter', actionInstanceId: 'action', pending: { afterResolutionEvents: [{ secret }] } },
        } }, { id: 2, event: { type: SU_EVENTS.ACTION_COUNTER_MINION_SELECTED, timestamp: 2,
            payload: { frameId: 'counter', cardUid: secret } } }] } as any;
        const system = createSmashUpEventSystem();
        for (const playerId of ['0', '1', 'spectator']) {
            const view = system.playerView!(state, playerId);
            expect(JSON.stringify(view.eventStream)).not.toContain(secret);
            expect(view.eventStream?.entries[0].event.payload).toEqual({});
            expect(view.eventStream?.entries[1].event.payload).toEqual({});
        }
        expect(JSON.stringify(state.sys.eventStream)).toContain(secret);
    });

    it('亮牌洗回事件不向玩家或旁观者泄露洗牌后的牌库顺序', () => {
        const state = makeMatchState(makeState());
        state.sys.eventStream = { nextId: 2, maxEntries: 200, entries: [{ id: 1, event: {
            type: SU_EVENTS.DECK_REVEAL_RETURNED, timestamp: 1,
            payload: { id: 'reveal', playerId: '0', deckUids: ['secret-deck-order'] },
        } }] } as any;
        const system = createSmashUpEventSystem();
        for (const playerId of ['0', '1', 'spectator']) {
            const view = system.playerView!(state, playerId);
            expect(view.eventStream?.entries[0].event.payload).toEqual({});
            expect(JSON.stringify(view.eventStream)).not.toContain('secret-deck-order');
        }
        expect(JSON.stringify(state.sys.eventStream)).toContain('secret-deck-order');
    });

    it('行动正文续接及牌库洗牌历史不泄露内部上下文和牌库顺序', () => {
        const state = makeMatchState(makeState());
        const secret = 'private-action-continuation-sentinel';
        state.sys.resolution = { activeFrameId: 'action', frames: [{ id: 'action', kind: 'smashup-action-resolution',
            metadata: { cardUid: 'public-action', bodyContinuation: [{id:'private-id',event:{secret}}], bodyContinuationOrdinal:1 } }] } as any;
        state.sys.eventStream = { nextId: 9, maxEntries: 200, entries: [
            { id: 1, event: { type: SU_EVENTS.ACTION_BODY_CONTINUATION_REGISTERED, timestamp: 1, payload: { secret } } },
            { id: 2, event: { type: SU_EVENTS.ACTION_BODY_CONTINUATION_RELEASED, timestamp: 2, payload: { secret } } },
            { id: 3, event: { type: 'SYS_SMASHUP_ABILITY_RUNTIME_CONTINUE', timestamp: 3, payload: { secret } } },
            { id: 4, event: { type: SU_EVENTS.DECK_REORDERED, timestamp: 4, payload: { playerId: '0', deckUids: [secret] } } },
            { id: 5, event: { type: SU_EVENTS.DECK_REVEAL_HELD, timestamp: 5, payload: { afterPlayedContinuation: { secret } } } },
            { id: 6, event: { type: SU_EVENTS.DECK_REVEAL_REORDER_REQUIRED, timestamp: 6, payload: { continuation: { secret } } } },
            { id: 7, event: { type: SU_EVENTS.ACTION_RESOLUTION_FINALIZED, timestamp: 7, payload: { shuffledDeckUids: [secret] } } },
            { id: 8, event: { type: SU_EVENTS.MUNCHKIN_TREASURE_DECK_SHUFFLED, timestamp: 8, payload: { deckDefIds: [secret] } } },
        ] } as any;
        const system = createSmashUpEventSystem();
        for (const playerId of ['0', '1', 'spectator']) {
            const view = system.playerView!(state, playerId);
            expect(JSON.stringify(view)).not.toContain(secret);
            expect(view.eventStream?.entries[3].event.payload).toMatchObject({ playerId: '0' });
        }
        expect(JSON.stringify(state.sys)).toContain(secret);
    });
});
