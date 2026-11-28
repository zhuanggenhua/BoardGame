import { describe, expect, it } from 'vitest';
import { replayMatchStateEvents } from '../../../engine/pipeline';
import { createSimpleChoice, queueInteraction } from '../../../engine/systems/InteractionSystem';
import { upsertResolutionFrame } from '../../../engine/systems/resolutionStack';
import { SmashUpDomain } from '../domain';
import { beginActionResolutionFrame, findActionResolutionBlocker, reduceSmashUpMatchState } from '../domain/actionResolutionFrame';
import { destroyMinion } from '../domain/abilityHelpers';
import { nextDestroyBatchCompletionEvent } from '../domain/destroyBatchFrame';
import { SU_EVENTS } from '../domain/types';
import { makeBase, makeMatchState, makeMinion, makePlayer, makeState } from './helpers';

describe('同时消灭事务帧', () => {
    it('以事件保存原始成员，逐项确定结果后才关闭，并可从 JSON 回放', () => {
        const initial = beginActionResolutionFrame(makeMatchState(makeState({ players: {
            '0': makePlayer('0'), '1': makePlayer('1'),
        } })), { actionInstanceId: 'action:0:10', actionPlayOrdinal: 1, playerId: '0', cardUid: 'action', defId: 'pirate_broadside' });
        const id = 'action:0:10:1:destroy:effect';
        const destroyBatch = { id, memberUids: ['a', 'b'] };
        const members = ['a', 'b'].map(uid => destroyMinion(uid, 'ninja_acolyte', 0, '1', '0', 'test', 10,
            'action', '1', { destroyBatch }));
        const opened = { type: SU_EVENTS.DESTROY_BATCH_OPENED, payload: { id, parentFrameId: 'action:0:10:1', members }, timestamp: 10 } as const;
        const started = replayMatchStateEvents(SmashUpDomain, initial, [opened]);
        expect(replayMatchStateEvents(SmashUpDomain, started, [opened])).toEqual(started);
        expect(() => reduceSmashUpMatchState(started, { type: SU_EVENTS.DESTROY_BATCH_MEMBER_RESOLVED,
            payload: { id, minionUid: 'unknown', outcome: 'destroy' }, timestamp: 11 })).toThrow('无效或重复');
        expect(findActionResolutionBlocker(started, 'action:0:10:1')).toContain(id);
        const prevented = { type: SU_EVENTS.DESTROY_BATCH_MEMBER_RESOLVED, payload: { id, minionUid: 'a', outcome: 'prevented' }, timestamp: 11 } as const;
        const destroyed = { type: SU_EVENTS.DESTROY_BATCH_MEMBER_RESOLVED, payload: { id, minionUid: 'b', outcome: 'destroy' }, timestamp: 12 } as const;
        const committed = { type: SU_EVENTS.DESTROY_BATCH_COMMITTED, payload: { id }, timestamp: 12 } as const;
        const bodyStarted = { type: SU_EVENTS.DESTROY_BATCH_BODY_STARTED, payload: { id, minionUid: 'b' }, timestamp: 12 } as const;
        const bodyFinished = { type: SU_EVENTS.DESTROY_BATCH_BODY_FINISHED, payload: { id, minionUid: 'b' }, timestamp: 12 } as const;
        const reactionsReady = { type: SU_EVENTS.DESTROY_BATCH_REACTIONS_READY, payload: { id }, timestamp: 12 } as const;
        const closed = { type: SU_EVENTS.DESTROY_BATCH_CLOSED, payload: { id }, timestamp: 13 } as const;
        const halfway = reduceSmashUpMatchState(started, prevented);
        expect(() => reduceSmashUpMatchState(halfway, closed)).toThrow('尚未完成');
        expect(() => reduceSmashUpMatchState(halfway, committed)).toThrow('尚未全部确定');
        expect(() => reduceSmashUpMatchState(halfway, prevented)).toThrow('无效或重复');
        const restored = JSON.parse(JSON.stringify(halfway));
        const resolved = replayMatchStateEvents(SmashUpDomain, restored, [destroyed]);
        expect(resolved.sys.resolution?.frames.find(frame => frame.id === id)?.metadata?.members).toEqual([
            { event: members[0], outcome: 'prevented' }, { event: members[1], outcome: 'destroy' },
        ]);
        expect(() => reduceSmashUpMatchState(resolved, closed)).toThrow('尚未完成');
        const stillOnBoard = { ...resolved, core: { ...resolved.core, bases: [makeBase('base_a', [makeMinion('b', 'ninja_acolyte', '1', 2)])] } };
        expect(() => reduceSmashUpMatchState(stillOnBoard, committed)).toThrow('事实尚未提交');
        const choice = createSimpleChoice('batch-choice', '0', '选择', [{ id: 'ok', label: '确定', value: {} }], { sourceId: 'test-batch-choice' });
        const replacementChoice = queueInteraction(resolved, { ...choice, resolutionFrameId: id });
        expect(() => reduceSmashUpMatchState(replacementChoice, committed)).toThrow('未完成的替代工作');
        const committedState = replayMatchStateEvents(SmashUpDomain, resolved, [committed]);
        expect(() => reduceSmashUpMatchState(committedState, reactionsReady)).toThrow('正文尚未完成');
        expect(nextDestroyBatchCompletionEvent(committedState, 12)).toBeUndefined();
        const parentBodyCompleted = reduceSmashUpMatchState(committedState, { type: SU_EVENTS.ACTION_RESOLUTION_WORK_UPDATED,
            payload: { instanceId: 'action:0:10:1', opened: [], completed: ['body'] }, timestamp: 12 });
        expect(nextDestroyBatchCompletionEvent(parentBodyCompleted, 12)).toEqual(bodyStarted);
        const afterCommit = replayMatchStateEvents(SmashUpDomain, parentBodyCompleted, [bodyStarted, bodyFinished, reactionsReady]);
        const pendingTrigger = { ...afterCommit, core: { ...afterCommit.core, triggerQueue: [{ destroyBatch: { id } }] as any } };
        expect(() => reduceSmashUpMatchState(pendingTrigger, closed)).toThrow('尚未完成');
        const pendingChoice = queueInteraction(afterCommit, { ...choice, resolutionFrameId: id });
        expect(() => reduceSmashUpMatchState(pendingChoice, closed)).toThrow('尚未完成');
        const otherActive = upsertResolutionFrame(afterCommit, { id: 'other', kind: 'other', ordering: 'nested-body', status: 'running' }, { setActive: true });
        expect(reduceSmashUpMatchState(otherActive, closed).sys.resolution?.activeFrameId).toBe('other');
        const final = replayMatchStateEvents(SmashUpDomain, afterCommit, [closed]);
        expect(final.sys.resolution?.frames.some(frame => frame.id === id)).toBe(false);
        expect(final.sys.resolution?.activeFrameId).toBe('action:0:10:1');
    });

    it('拒绝成员清单与原消灭事实不一致的批次', () => {
        const initial = beginActionResolutionFrame(makeMatchState(makeState({ players: {
            '0': makePlayer('0'), '1': makePlayer('1'),
        } })), { actionInstanceId: 'action:0:10', actionPlayOrdinal: 1, playerId: '0', cardUid: 'action', defId: 'pirate_broadside' });
        const id = 'batch';
        const members = ['a', 'b'].map(uid => destroyMinion(uid, 'ninja_acolyte', 0, '1', '0', 'test', 10,
            'action', '1', { destroyBatch: { id, memberUids: ['a', 'other'] } }));
        expect(() => reduceSmashUpMatchState(initial, { type: SU_EVENTS.DESTROY_BATCH_OPENED,
            payload: { id, parentFrameId: 'action:0:10:1', members }, timestamp: 10 })).toThrow('成员无效');
    });

    it('允许非行动来源使用自身事务帧，同时拒绝不存在的父帧', () => {
        const initial = makeMatchState(makeState({ players: { '0': makePlayer('0'), '1': makePlayer('1') } }));
        const id = 'minion-effect-batch';
        const members = ['a', 'b'].map(uid => destroyMinion(uid, 'ninja_acolyte', 0, '1', '0', 'test', 10,
            'nonAction', '1', { destroyBatch: { id, memberUids: ['a', 'b'] } }));
        expect(() => reduceSmashUpMatchState(initial, { type: SU_EVENTS.DESTROY_BATCH_OPENED,
            payload: { id, parentFrameId: 'missing', members }, timestamp: 10 })).toThrow('缺少父事务');
        const opened = reduceSmashUpMatchState(initial, { type: SU_EVENTS.DESTROY_BATCH_OPENED,
            payload: { id, members }, timestamp: 10 });
        expect(opened.sys.resolution?.activeFrameId).toBe(id);
        expect(opened.sys.resolution?.frames.find(frame => frame.id === id)?.parentFrameId).toBeUndefined();
    });
});
