import { describe, expect, it } from 'vitest';
import { createInitialSystemState, createSeededRandom, executePipeline, replayEvents, replayMatchStateEvents } from '../pipeline';
import { createReplayAdapter } from '../adapter';
import type { Command, DomainCore, GameEvent, MatchState } from '../types';

type TestCommand = Command<'MOVE_CARD', Record<string, never>>;
type TestEvent = GameEvent<'MOVE_CARD' | 'IGNORED', { uid: string }>;
type TestCore = { hand: string[] };

describe('pipeline 事务归约', () => {
    it('归约后的派生事实在同批下一事件前提交，取消事件不产生后续事实', () => {
        const initial: MatchState<TestCore> = { core: { hand: ['a', 'b'] }, sys: createInitialSystemState(['0'], []) };
        const observed: string[] = [];
        const domain: DomainCore<TestCore, TestCommand, TestEvent> = {
            gameId: 'post-event-test', setup: () => ({ hand: ['a', 'b'] }), validate: () => ({ valid: true }),
            execute: () => [
                { type: 'MOVE_CARD', payload: { uid: 'a' }, timestamp: 1 },
                { type: 'MOVE_CARD', payload: { uid: 'cancel' }, timestamp: 1 },
                { type: 'MOVE_CARD', payload: { uid: 'b' }, timestamp: 1 },
            ],
            interceptEvent: (_core, event) => event.payload.uid === 'cancel' ? null : event,
            reduce: (core, event) => event.type === 'MOVE_CARD' ? { hand: core.hand.filter(uid => uid !== event.payload.uid) } : core,
            afterEventReduced: (state, event) => {
                if (event.type !== 'MOVE_CARD') return [];
                observed.push(`${event.payload.uid}:${state.core.hand.join(',')}`);
                return [{ type: 'IGNORED', payload: { uid: `after-${event.payload.uid}` }, timestamp: 1 }];
            },
        };
        const result = executePipeline({ domain, systems: [] }, initial,
            { type: 'MOVE_CARD', playerId: '0', payload: {} }, createSeededRandom('test'), ['0']);
        expect(result.success, result.error).toBe(true);
        expect(observed).toEqual(['a:b', 'b:']);
        expect(result.events.map(event => event.payload.uid)).toEqual(['a', 'after-a', 'b', 'after-b']);
    });
    it('将已提交事件一次性归约到牌区和结算帧，并保持拦截顺序', () => {
        const initial: MatchState<TestCore> = {
            core: { hand: ['card'] },
            sys: createInitialSystemState(['0'], []),
        };
        const domain: DomainCore<TestCore, TestCommand, TestEvent> = {
            gameId: 'transaction-test',
            setup: () => ({ hand: ['card'] }),
            validate: () => ({ valid: true }),
            execute: () => [{ type: 'MOVE_CARD', payload: { uid: 'card' }, timestamp: 1 }],
            interceptEvent: (_core, event) => event.type === 'MOVE_CARD'
                ? [{ type: 'IGNORED', payload: event.payload, timestamp: 1 }, event]
                : event,
            reduce: () => { throw new Error('启用整局归约时不能再次执行 core reducer'); },
            reduceMatchState: (state, event) => event.type === 'IGNORED' ? state : {
                core: { hand: state.core.hand.filter(uid => uid !== event.payload.uid) },
                sys: { ...state.sys, resolution: {
                    activeFrameId: 'action',
                    frames: [{ id: 'action', kind: 'test', ordering: 'explicit', status: 'running', metadata: { cardUid: event.payload.uid } }],
                } },
            },
        };
        const result = executePipeline({ domain, systems: [] }, initial,
            { type: 'MOVE_CARD', playerId: '0', payload: {} }, createSeededRandom('test'), ['0']);
        expect(result.success, result.error).toBe(true);
        expect(result.events.map(event => event.type)).toEqual(['IGNORED', 'MOVE_CARD']);
        expect(result.state.core.hand).toEqual([]);
        expect(result.state.sys.resolution?.frames[0].metadata?.cardUid).toBe('card');
        const replayed = replayMatchStateEvents(domain as DomainCore<TestCore, Command, TestEvent>, initial, [
            { type: 'SYS_UI_EVENT', payload: {}, timestamp: 1 } as unknown as TestEvent,
            ...result.events as TestEvent[],
        ]);
        expect(replayed.core).toEqual(result.state.core);
        expect(replayed.sys.resolution).toEqual(result.state.sys.resolution);
        expect(() => replayEvents(domain as DomainCore<TestCore, Command, TestEvent>, initial.core, result.events as TestEvent[])).toThrow('完整对局状态回放');
        const replayAdapter = createReplayAdapter(domain, 'test');
        const adapted = replayAdapter.execute(initial, { type: 'MOVE_CARD', playerId: '0', payload: {} });
        expect(adapted.state.core.hand).toEqual([]);
        expect(adapted.state.sys.resolution?.frames[0].metadata?.cardUid).toBe('card');
    });

    it('系统产生的领域事件也使用同一归约入口，未提交事件不执行归约', () => {
        const initial: MatchState<TestCore> = {
            core: { hand: ['card'] },
            sys: createInitialSystemState(['0'], []),
        };
        const applied: string[] = [];
        const domain: DomainCore<TestCore, TestCommand, TestEvent> = {
            gameId: 'transaction-system-event-test',
            setup: () => ({ hand: ['card'] }),
            validate: () => ({ valid: true }),
            execute: () => [{ type: 'IGNORED', payload: { uid: 'first' }, timestamp: 1 }],
            commitEvent: ({ event }) => event.payload.uid === 'cancelled' ? null : event,
            reduce: () => { throw new Error('整局归约路径不得重复调用 core reducer'); },
            reduceMatchState: (state, event) => {
                applied.push(event.payload.uid);
                return event.type === 'MOVE_CARD'
                    ? { ...state, core: { hand: state.core.hand.filter(uid => uid !== event.payload.uid) } }
                    : state;
            },
        };
        const result = executePipeline({ domain, systems: [{
            id: 'test-system', name: 'test',
            afterEvents: ({ events }) => events.some(event => event.type === 'IGNORED')
                ? { events: [
                    { type: 'MOVE_CARD', payload: { uid: 'cancelled' }, timestamp: 2 },
                    { type: 'MOVE_CARD', payload: { uid: 'card' }, timestamp: 2 },
                ] }
                : undefined,
        }] }, initial, { type: 'MOVE_CARD', playerId: '0', payload: {} }, createSeededRandom('test'), ['0']);
        expect(result.success, result.error).toBe(true);
        expect(applied).toEqual(['first', 'card']);
        expect(result.state.core.hand).toEqual([]);
    });
});
