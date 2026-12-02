import { describe, expect, it } from 'vitest';
import { createSimpleChoice, queueInteraction } from '../../../engine/systems/InteractionSystem';
import { pushResolutionFrame, setResolutionFrameDeferredPayload } from '../../../engine/systems/resolutionStack';
import { replayMatchStateEvents } from '../../../engine/pipeline';
import { SmashUpDomain } from '../domain';
import { buildActionPlayedEvent } from '../domain/actionPlayEvent';
import { beginActionResolutionFrame, nextActionResolutionCompletionEvent, reduceSmashUpMatchState } from '../domain/actionResolutionFrame';
import { actionInteractionIds, markActionResolutionResult } from '../domain/actionEffectProvenance';
import { isActionTriggerWaitingForBody } from '../domain/actionTriggerTiming';
import { SU_COMMANDS, SU_EVENTS } from '../domain/types';
import { makeCard, makeMatchState, makePlayer, makeState } from './helpers';
import { defaultTestRandom, runCommand } from './testRunner';
import { initAllAbilities, resetAbilityInit } from '../abilities';
initAllAbilities();

function makePendingState() {
    const card = makeCard('action', 'wizard_mystic_studies', 'action', '0');
    const instanceId = 'action:0:10:1';
    const core = makeState({ players: { '0': makePlayer('0'), '1': makePlayer('1') } });
    core.resolvingActions = [{ card, playerId: '0', instanceId }];
    const bodyState = beginActionResolutionFrame(makeMatchState(core), {
        actionInstanceId: 'action:0:10', actionPlayOrdinal: 1,
        playerId: '0', cardUid: card.uid, defId: card.defId,
    });
    const bodyDone = reduceSmashUpMatchState(bodyState, {
        type: SU_EVENTS.ACTION_RESOLUTION_WORK_UPDATED,
        payload: { instanceId, opened: [], completed: ['body'] }, timestamp: 10,
    });
    const state = reduceSmashUpMatchState(bodyDone, {
        type: SU_EVENTS.ACTION_RESOLUTION_READY, payload: { instanceId }, timestamp: 10,
    });
    const origin = { instanceId, playerId: '0', cardUid: card.uid, defId: card.defId };
    const event = { type: SU_EVENTS.ACTION_RESOLUTION_FINALIZED, payload: { instanceId }, timestamp: 11 } as const;
    return { state, bodyState, bodyDone, origin, event };
}

describe('行动最终归位约束', () => {
    it('响应内子正文完成后按事件释放给父行动，存档及事件回放保留最终归位约束', () => {
        const { bodyState } = makePendingState();
        const reaction = pushResolutionFrame(bodyState, {
            id: 'reaction', kind: 'smashup:reaction:generic', ownerSystem: 'smashup-reaction',
            ordering: 'responder-round', status: 'running',
        });
        const child = beginActionResolutionFrame(reaction, {
            actionInstanceId: 'child:0:11', actionPlayOrdinal: 2,
            playerId: '0', cardUid: 'child', defId: 'wizard_mystic_studies',
        });
        expect(nextActionResolutionCompletionEvent(child, 12)).toBeUndefined();
        const completed = reduceSmashUpMatchState(child, { type: SU_EVENTS.ACTION_RESOLUTION_WORK_UPDATED,
            payload: { instanceId: 'child:0:11:2', opened: [], completed: ['body'] }, timestamp: 12 });
        const blocked = markActionResolutionResult(actionInteractionIds(completed),
            queueInteraction(completed, createSimpleChoice('child-choice', '0', '选择',
                [{ id: 'ok', label: '确定', value: {} }], { sourceId: 'test-child-choice' })), [],
            { instanceId: 'child:0:11:2', playerId: '0', cardUid: 'child', defId: 'wizard_mystic_studies' }).state;
        expect(nextActionResolutionCompletionEvent(blocked, 13)).toBeUndefined();
        const restored = JSON.parse(JSON.stringify(completed));
        const released = nextActionResolutionCompletionEvent(restored, 13)!;
        expect(released).toMatchObject({ type: SU_EVENTS.ACTION_BODY_RELEASED,
            payload: { instanceId: 'child:0:11:2', reactionFrameId: 'reaction', parentFrameId: 'action:0:10:1' } });
        const replayed = replayMatchStateEvents(SmashUpDomain, restored, [released] as any);
        expect(replayed.sys.resolution?.activeFrameId).toBe('reaction');
        expect(replayed.sys.resolution?.frames.find(frame => frame.id === 'child:0:11:2')?.parentFrameId).toBe('action:0:10:1');
        expect(() => reduceSmashUpMatchState(replayed, { type: SU_EVENTS.ACTION_RESOLUTION_READY,
            payload: { instanceId: 'child:0:11:2' }, timestamp: 14 })).toThrow('父行动正文尚未结束');
    });
    it('牌库行动出牌事实回放原子接管实体并可跨 JSON 归位', () => {
        const card = makeCard('deck-action', 'zombie_overrun', 'action', '0');
        const initial = makeMatchState(makeState({ players: {
            '0': makePlayer('0', { deck: [card] }), '1': makePlayer('1'),
        } }));
        const played = buildActionPlayedEvent({ playerId: '0', cardUid: card.uid, defId: card.defId,
            ownerId: '0', fromDeck: true, actionPlayOrdinal: 1, timestamp: 10 });
        const state = replayMatchStateEvents(SmashUpDomain, initial, [played] as any);
        expect(state.core.players['0'].deck).toHaveLength(0);
        expect(state.core.resolvingActions?.map(entry => entry.card)).toEqual([card]);
        const restored = JSON.parse(JSON.stringify(state));
        const instanceId = 'deck-action:0:10:1';
        const bodyDone = reduceSmashUpMatchState(restored, { type: SU_EVENTS.ACTION_RESOLUTION_WORK_UPDATED,
            payload: { instanceId, opened: [], completed: ['body'] }, timestamp: 11 });
        const ready = reduceSmashUpMatchState(bodyDone, { type: SU_EVENTS.ACTION_RESOLUTION_READY, payload: { instanceId }, timestamp: 11 });
        const finished = reduceSmashUpMatchState(ready, { type: SU_EVENTS.ACTION_RESOLUTION_FINALIZED, payload: { instanceId }, timestamp: 11 });
        expect(finished.core.players['0'].discard).toEqual([card]);
        expect(finished.core.resolvingActions).toHaveLength(0);
    });
    it('正文尚未结束时即使没有交互或触发，也不能提前归位', () => {
        const { bodyState, event } = makePendingState();
        expect(nextActionResolutionCompletionEvent(bodyState, 12)).toBeUndefined();
        expect(() => reduceSmashUpMatchState(bodyState, event)).toThrow('尚未进入最终归位阶段');
        expect(bodyState.core.resolvingActions?.map(item => item.card.uid)).toEqual(['action']);
    });

    it('子行动正文结束但父行动正文仍在结算时，子行动不能先归位', () => {
        const { bodyState } = makePendingState();
        const child = beginActionResolutionFrame(bodyState, {
            actionInstanceId: 'child:0:11', actionPlayOrdinal: 2,
            playerId: '0', cardUid: 'child', defId: 'wizard_mystic_studies',
        });
        const childDone = reduceSmashUpMatchState(child, {
            type: SU_EVENTS.ACTION_RESOLUTION_WORK_UPDATED,
            payload: { instanceId: 'child:0:11:2', opened: [], completed: ['body'] }, timestamp: 12,
        });
        const trigger = { actionEffectOrigin: { instanceId: 'child:0:11:2' } } as any;
        expect(isActionTriggerWaitingForBody(childDone, trigger)).toBe(true);
        expect(nextActionResolutionCompletionEvent(childDone, 13)).toBeUndefined();
        expect(() => reduceSmashUpMatchState(childDone, {
            type: SU_EVENTS.ACTION_RESOLUTION_READY, payload: { instanceId: 'child:0:11:2' }, timestamp: 13,
        })).toThrow('父行动正文尚未结束');
        expect(childDone.sys.resolution?.frames.some(frame => frame.id === 'child:0:11:2')).toBe(true);
    });

    it('父正文显式等待子正文时，先恢复父正文再按子到父归位', () => {
        const { bodyState } = makePendingState();
        const waiting = reduceSmashUpMatchState(bodyState, {
            type: SU_EVENTS.ACTION_RESOLUTION_WORK_UPDATED, timestamp: 10,
            payload: { instanceId: 'action:0:10:1', opened: [{ id: 'runtime:children', kind: 'child-body' }], completed: [] },
        });
        const child = beginActionResolutionFrame(waiting, {
            actionInstanceId: 'child:0:11', actionPlayOrdinal: 2,
            playerId: '0', cardUid: 'child', defId: 'wizard_mystic_studies',
        });
        expect(nextActionResolutionCompletionEvent(child, 12)).toBeUndefined();
        const childDone = reduceSmashUpMatchState(child, {
            type: SU_EVENTS.ACTION_RESOLUTION_WORK_UPDATED, timestamp: 12,
            payload: { instanceId: 'child:0:11:2', opened: [], completed: ['body'] },
        });
        const withChoice = markActionResolutionResult(actionInteractionIds(childDone),
            queueInteraction(childDone, createSimpleChoice('parent-choice', '0', '选择',
                [{ id: 'ok', label: '确定', value: {} }], { sourceId: 'test-parent-choice' })), [],
            { instanceId: 'action:0:10:1', playerId: '0', cardUid: 'action', defId: 'wizard_mystic_studies' }).state;
        expect(nextActionResolutionCompletionEvent(withChoice, 13)).toBeUndefined();
        const resumeParent = nextActionResolutionCompletionEvent(childDone, 13)!;
        expect(resumeParent).toMatchObject({ type: SU_EVENTS.ACTION_RESOLUTION_WORK_UPDATED,
            payload: { instanceId: 'action:0:10:1', completed: ['body', 'runtime:children'] } });
        const resumed = reduceSmashUpMatchState(childDone, resumeParent);
        expect(isActionTriggerWaitingForBody(resumed, { actionEffectOrigin: { instanceId: 'child:0:11:2' } } as any)).toBe(false);
        expect(nextActionResolutionCompletionEvent(resumed, 14)).toMatchObject({
            type: SU_EVENTS.ACTION_RESOLUTION_READY, payload: { instanceId: 'child:0:11:2' },
        });
    });

    it('结算中的原牌缺少对应事务帧时不能归位', () => {
        const { state, event } = makePendingState();
        const withoutFrame = { ...state, sys: { ...state.sys, resolution: undefined } };
        expect(() => reduceSmashUpMatchState(withoutFrame, event)).toThrow('缺少事务帧');
        expect(withoutFrame.core.resolvingActions?.map(item => item.card.uid)).toEqual(['action']);
    });

    it('登记事件批并结束正文必须原子发生，批次完成前不能进入最终归位', () => {
        const { bodyState, origin } = makePendingState();
        const waiting = reduceSmashUpMatchState(bodyState, {
            type: SU_EVENTS.ACTION_RESOLUTION_WORK_UPDATED,
            payload: { instanceId: origin.instanceId, opened: [{ id: 'batch-1', kind: 'batch' }], completed: ['body'] },
            timestamp: 10,
        });
        const ready = { type: SU_EVENTS.ACTION_RESOLUTION_READY, payload: { instanceId: origin.instanceId }, timestamp: 11 } as const;
        expect(() => reduceSmashUpMatchState(waiting, ready)).toThrow('仍有登记的待续工作');
        const committed = reduceSmashUpMatchState(waiting, {
            type: SU_EVENTS.ACTION_RESOLUTION_WORK_UPDATED,
            payload: { instanceId: origin.instanceId, opened: [], completed: ['batch-1'] }, timestamp: 11,
        });
        expect(reduceSmashUpMatchState(committed, ready).sys.resolution?.frames[0].step).toBe('finalize');
    });

    it('反制事实只结束指定行动实例的正文，保留其他待续工作并可回放', () => {
        const card = makeCard('action', 'wizard_mystic_studies', 'action', '0');
        const initial = makeMatchState(makeState({ players: {
            '0': makePlayer('0', { hand: [card] }), '1': makePlayer('1'),
        } }));
        const instanceId = 'action:0:10:1';
        const played = buildActionPlayedEvent({ playerId: '0', cardUid: card.uid, defId: card.defId, actionPlayOrdinal: 1, timestamp: 10 });
        const opened = { type: SU_EVENTS.ACTION_RESOLUTION_WORK_UPDATED, payload: {
            instanceId, opened: [{ id: 'other', kind: 'trigger' }], completed: [],
        }, timestamp: 11 } as const;
        const countered = { type: SU_EVENTS.ACTION_COUNTERED, payload: {
            actionResolutionInstanceId: instanceId, playerId: '0', cardUid: card.uid, defId: card.defId, ownerId: '0',
            counteredByPlayerId: '1', counteredByDefId: 'geeks_wil_wheaton', reason: 'action_counter',
        }, timestamp: 12 } as const;
        const replayed = replayMatchStateEvents(SmashUpDomain, initial, [played, opened, countered] as any);
        expect(replayed.sys.resolution?.frames.find(frame => frame.id === instanceId)?.metadata).toMatchObject({
            countered: true, actionWork: [{ id: 'other', kind: 'trigger' }],
        });
        expect(replayed.core.resolvingActions?.map(item => item.instanceId)).toEqual([instanceId]);
        expect(replayed.core.players['0'].discard).toHaveLength(0);
        expect(() => reduceSmashUpMatchState(replayed, {
            type: SU_EVENTS.ACTION_RESOLUTION_READY, payload: { instanceId }, timestamp: 13,
        })).toThrow('仍有登记的待续工作');
    });

    it('行动的工作登记、完成和归位可由正式事件回放恢复', () => {
        const card = makeCard('action', 'wizard_mystic_studies', 'action', '0');
        const initial = makeMatchState(makeState({ players: {
            '0': makePlayer('0', { hand: [card] }), '1': makePlayer('1'),
        } }));
        const instanceId = 'action:0:10:1';
        const events = [
            buildActionPlayedEvent({ playerId: '0', cardUid: card.uid, defId: card.defId, actionPlayOrdinal: 1, timestamp: 10 }),
            { type: SU_EVENTS.ACTION_RESOLUTION_WORK_UPDATED, payload: {
                instanceId, opened: [{ id: 'batch-1', kind: 'batch' }], completed: ['body'],
            }, timestamp: 10 },
            { type: SU_EVENTS.ACTION_RESOLUTION_WORK_UPDATED, payload: { instanceId, opened: [], completed: ['batch-1'] }, timestamp: 11 },
            { type: SU_EVENTS.ACTION_RESOLUTION_READY, payload: { instanceId }, timestamp: 11 },
            { type: SU_EVENTS.ACTION_RESOLUTION_FINALIZED, payload: { instanceId }, timestamp: 11 },
        ];
        const replayed = replayMatchStateEvents(SmashUpDomain, initial, events as any);
        expect(replayed.core.players['0'].hand).toHaveLength(0);
        expect(replayed.core.players['0'].discard.map(item => item.uid)).toEqual(['action']);
        expect(replayed.core.resolvingActions ?? []).toHaveLength(0);
        expect(replayed.sys.resolution?.frames ?? []).toHaveLength(0);
    });

    it('本行动的选择尚未完成时不能归入弃牌堆', () => {
        const { state, origin, event } = makePendingState();
        const before = actionInteractionIds(state);
        const queued = queueInteraction(state, createSimpleChoice('action-choice', '0', '选择',
            [{ id: 'ok', label: '确定', value: {} }], { sourceId: 'test-action-choice' }));
        const marked = markActionResolutionResult(before, queued, [], origin).state;
        expect(nextActionResolutionCompletionEvent(marked, 12)).toBeUndefined();
        expect(() => reduceSmashUpMatchState(marked, event)).toThrow('交互 action-choice');
        expect(marked.core.resolvingActions?.map(item => item.card.uid)).toEqual(['action']);
        expect(marked.core.players['0'].discard).toHaveLength(0);
    });

    it('本行动的已排队触发尚未完成时不能归位', () => {
        const { state, origin, event } = makePendingState();
        const waiting = { ...state, core: { ...state.core, triggerQueue: [
            { id: 'trigger-1', actionEffectOrigin: origin },
        ] as any } };
        expect(() => reduceSmashUpMatchState(waiting, event)).toThrow('触发 trigger-1');
        expect(waiting.core.resolvingActions?.map(item => item.card.uid)).toEqual(['action']);
    });

    it('行动事务内还有待续事件时不能归位', () => {
        const { state, origin, event } = makePendingState();
        const waiting = setResolutionFrameDeferredPayload(state, origin.instanceId, {
            deferredEvents: [{ type: 'test-follow-up', payload: {}, timestamp: 11 }],
        });
        expect(() => reduceSmashUpMatchState(waiting, event)).toThrow('事务待续事件或动作');
        expect(waiting.core.resolvingActions?.map(item => item.card.uid)).toEqual(['action']);
    });

    it('没有本行动的后续工作时，完成事件将原牌归入弃牌堆', () => {
        const { state, event } = makePendingState();
        const completed = reduceSmashUpMatchState(state, event);
        expect(completed.core.resolvingActions ?? []).toHaveLength(0);
        expect(completed.core.players['0'].discard.map(card => card.uid)).toEqual(['action']);
        expect(completed.sys.resolution?.frames ?? []).toHaveLength(0);
    });

    it('跨过无待执行正文的中间层时，嵌套反应内的子行动仍应释放给祖先未完成正文', () => {
        const { bodyState } = makePendingState();
        const middleChild = beginActionResolutionFrame(bodyState, {
            actionInstanceId: 'mid:0:11', actionPlayOrdinal: 2,
            playerId: '0', cardUid: 'mid', defId: 'wizard_mystic_studies',
        });
        const middleDone = reduceSmashUpMatchState(middleChild, {
            type: SU_EVENTS.ACTION_RESOLUTION_WORK_UPDATED,
            payload: { instanceId: 'mid:0:11:2', opened: [], completed: ['body'] }, timestamp: 11,
        });
        const reaction = pushResolutionFrame(middleDone, {
            id: 'reaction-nested', kind: 'smashup:reaction:score-before', ownerSystem: 'smashup-reaction',
            ordering: 'responder-round', status: 'running',
        });
        const leaf = beginActionResolutionFrame(reaction, {
            actionInstanceId: 'leaf:0:12', actionPlayOrdinal: 3,
            playerId: '0', cardUid: 'leaf', defId: 'wizard_mystic_studies',
        });
        const leafDone = reduceSmashUpMatchState(leaf, {
            type: SU_EVENTS.ACTION_RESOLUTION_WORK_UPDATED,
            payload: { instanceId: 'leaf:0:12:3', opened: [], completed: ['body'] }, timestamp: 12,
        });
        const released = nextActionResolutionCompletionEvent(leafDone, 13)!;
        expect(released).toMatchObject({
            type: SU_EVENTS.ACTION_BODY_RELEASED,
            payload: { instanceId: 'leaf:0:12:3', reactionFrameId: 'reaction-nested', parentFrameId: 'action:0:10:1' },
        });
    });

    it('playCards 阶段打出 afterScoring 特殊行动卡时应立即完成正文并归位，不残留阻塞事务帧', () => {
        const card = makeCard('port-1', 'star_roamers_port_me_up', 'action', '0');
        const core = makeState({
            players: {
                '0': makePlayer('0', { hand: [card], actionLimit: 1 }),
                '1': makePlayer('1'),
            },
            bases: [{ defId: 'base_the_homeworld', minions: [], ongoingActions: [] }],
        });
        const state = makeMatchState(core);
        state.sys.phase = 'playCards';
        const res = runCommand(
            state,
            { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'port-1', targetBaseIndex: 0 } },
            defaultTestRandom,
        );
        expect(res.success).toBe(true);
        expect(res.events.some(e => e.type === SU_EVENTS.SPECIAL_AFTER_SCORING_ARMED)).toBe(true);
        expect(res.finalState.core.resolvingActions ?? []).toHaveLength(0);
        expect(res.finalState.sys.resolution?.frames ?? []).toHaveLength(0);
        expect(res.finalState.core.players['0'].discard.map(c => c.uid)).toContain('port-1');
    });

});
