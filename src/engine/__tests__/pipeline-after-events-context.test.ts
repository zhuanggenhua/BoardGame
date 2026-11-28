import { describe, expect, it } from 'vitest';

import { createInitialSystemState, createSeededRandom, executePipeline } from '../pipeline';
import { createFlowSystem } from '../systems/FlowSystem';
import { createEventStreamSystem } from '../systems/EventStreamSystem';
import type { EngineSystem } from '../systems/types';
import type { Command, DomainCore, GameEvent, MatchState, ValidationResult } from '../types';

interface TestCore {
  value: number;
}

type TestCommand = Command<'NOOP'>;
type TestEvent = GameEvent<'AFTER_EVENTS_INCREMENTED'>;

const testDomain: DomainCore<TestCore, TestCommand, TestEvent> = {
  gameId: 'pipeline-after-events-context-test',
  setup: () => ({ value: 0 }),
  validate: (): ValidationResult => ({ valid: true }),
  execute: (): TestEvent[] => [],
  reduce: (core, event): TestCore => {
    if (event.type === 'AFTER_EVENTS_INCREMENTED') {
      return { ...core, value: core.value + 1 };
    }
    return core;
  },
};

describe('pipeline afterEvents pending context', () => {
  it('领域静止续接等待所有系统的事件提交，并走正常拦截和归约', () => {
    let produced = false;
    const observed: number[] = [];
    const intercepted: number[] = [];
    const domain: DomainCore<TestCore, TestCommand, TestEvent> = {
      ...testDomain,
      interceptEvent: (_core, event) => { intercepted.push(event.timestamp); return event; },
      afterEventsIdle: (state) => {
        observed.push(state.core.value);
        return state.core.value === 1 ? [{ type: 'AFTER_EVENTS_INCREMENTED', payload: {}, timestamp: 2 }] : [];
      },
    };
    const producer: EngineSystem<TestCore> = {
      id: 'idle-predecessor', name: 'idle predecessor',
      afterEvents: () => {
        if (produced) return;
        produced = true;
        return { events: [{ type: 'AFTER_EVENTS_INCREMENTED', payload: {}, timestamp: 1 }] };
      },
    };
    const systems = [producer];
    const state: MatchState<TestCore> = { core: { value: 0 }, sys: createInitialSystemState(['0'], systems, 'idle') };
    const result = executePipeline({ domain, systems }, state,
      { type: 'NOOP', playerId: '0', payload: {}, timestamp: 1 }, createSeededRandom('idle'), ['0']);
    expect(result.success).toBe(true);
    expect(observed).toEqual([1, 2]);
    expect(intercepted).toEqual([1, 2]);
    expect(result.state.core.value).toBe(2);
    expect(result.events.filter(event => event.type === 'AFTER_EVENTS_INCREMENTED')).toHaveLength(2);
  });
  it('最后一轮只剩事件流写入时，再确认一轮后正常收敛', () => {
    let produced = 0;
    const domain: DomainCore<TestCore, TestCommand, TestEvent> = {
      ...testDomain,
      getAfterEventsProgressKeys: () => [],
    };
    const stream = createEventStreamSystem<TestCore>();
    const producer: EngineSystem<TestCore> = {
      id: 'finite-producer', name: 'finite producer',
      afterEvents: () => produced++ < 9
        ? { events: [{ type: 'AFTER_EVENTS_INCREMENTED', payload: {}, timestamp: 1 }] }
        : undefined,
    };
    const systems = [stream, producer];
    const state: MatchState<TestCore> = {
      core: { value: 0 }, sys: createInitialSystemState(['0'], systems, 'event-stream-drain'),
    };
    const result = executePipeline({ domain, systems }, state,
      { type: 'NOOP', playerId: '0', payload: {}, timestamp: 1 },
      createSeededRandom('event-stream-drain'), ['0']);
    expect(result.success).toBe(true);
    expect(result.state.core.value).toBe(9);
    expect(result.state.sys.eventStream?.entries).toHaveLength(9);
  });

  it('有限进度标识只延长一次预算，重复标识不能无限延长', () => {
    const domain: DomainCore<TestCore, TestCommand, TestEvent> = {
      ...testDomain,
      getAfterEventsProgressKeys: () => ['same-progress'],
    };
    const producer: EngineSystem<TestCore> = {
      id: 'bounded-progress-test', name: 'bounded progress test',
      afterEvents: () => ({ events: [{ type: 'AFTER_EVENTS_INCREMENTED', payload: {}, timestamp: 1 }] }),
    };
    const state: MatchState<TestCore> = {
      core: { value: 0 },
      sys: createInitialSystemState(['0'], [producer], 'bounded-progress'),
    };
    expect(() => executePipeline({ domain, systems: [producer] }, state,
      { type: 'NOOP', playerId: '0', payload: {}, timestamp: 1 },
      createSeededRandom('bounded-progress'), ['0'])).toThrow(
        'afterEvents 未能在 20 轮内收敛; systems=bounded-progress-test; events=AFTER_EVENTS_INCREMENTED; input=AFTER_EVENTS_INCREMENTED',
      );
  });

  it('持续制造不同进度标识的循环仍会达到总上限', () => {
    const domain: DomainCore<TestCore, TestCommand, TestEvent> = {
      ...testDomain,
      getAfterEventsProgressKeys: (_state, events) => events.map(event => `event:${event.timestamp}`),
    };
    let sequence = 0;
    const producer: EngineSystem<TestCore> = {
      id: 'unbounded-progress-test', name: 'unbounded progress test',
      afterEvents: () => ({ events: [{ type: 'AFTER_EVENTS_INCREMENTED', payload: {}, timestamp: sequence++ }] }),
    };
    const state: MatchState<TestCore> = {
      core: { value: 0 }, sys: createInitialSystemState(['0'], [producer], 'unbounded-progress'),
    };
    expect(() => executePipeline({ domain, systems: [producer] }, state,
      { type: 'NOOP', playerId: '0', payload: {}, timestamp: 1 },
      createSeededRandom('unbounded-progress'), ['0'])).toThrow('afterEvents 未能在 650 轮内收敛');
  });

  it('前置系统产出未归约事件时，FlowSystem 应等到下一轮读取已落地状态', () => {
    let produced = false;
    const producer: EngineSystem<TestCore> = {
      id: 'after-events-producer',
      name: 'afterEvents producer',
      priority: 10,
      afterEvents: () => {
        if (produced) return;
        produced = true;
        return {
          events: [{
            type: 'AFTER_EVENTS_INCREMENTED',
            payload: {},
            timestamp: 1,
          }],
        };
      },
    };

    const observedValues: number[] = [];
    const flow = createFlowSystem<TestCore>({
      hooks: {
        initialPhase: 'phase1',
        getNextPhase: ({ from }) => from === 'phase1' ? 'phase2' : from,
        onAutoContinueCheck: ({ state }) => {
          observedValues.push(state.core.value);
          return state.sys.phase === 'phase1'
            ? { autoContinue: true, playerId: '0' }
            : undefined;
        },
      },
    });

    const systems = [producer, flow];
    const state: MatchState<TestCore> = {
      core: testDomain.setup(['0'], createSeededRandom('setup')),
      sys: createInitialSystemState(['0'], systems, 'pending-after-events-test'),
    };

    const result = executePipeline(
      { domain: testDomain, systems },
      state,
      { type: 'NOOP', playerId: '0', payload: {}, timestamp: 1 },
      createSeededRandom('pending-after-events-test'),
      ['0'],
    );

    expect(result.success).toBe(true);
    expect(result.state.core.value).toBe(1);
    expect(result.state.sys.phase).toBe('phase2');
    expect(observedValues).toEqual([1, 1]);
  });

  it('仅在 manifest 声明时于权威终局关闭活动教程', () => {
    const terminalDomain: DomainCore<TestCore, TestCommand, TestEvent> = {
      ...testDomain,
      gameId: 'pipeline-tutorial-terminal-test',
      isGameOver: () => ({ winner: '0' }),
    };

    for (const closeOnGameOver of [false, true]) {
      const state: MatchState<TestCore> = {
        core: { value: 1 },
        sys: createInitialSystemState(['0'], [], 'tutorial-terminal-test'),
      };
      state.sys.tutorial = {
        ...state.sys.tutorial,
        active: true,
        manifestId: 'terminal-test',
        manifestCloseOnGameOver: closeOnGameOver,
      };

      const result = executePipeline(
        { domain: terminalDomain, systems: [] },
        state,
        { type: 'NOOP', playerId: '0', payload: {}, timestamp: 1 },
        createSeededRandom('tutorial-terminal-test'),
        ['0'],
      );

      expect(result.state.sys.gameover).toEqual({ winner: '0' });
      expect(result.state.sys.tutorial.active).toBe(!closeOnGameOver);
    }
  });
});
