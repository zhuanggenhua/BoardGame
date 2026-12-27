import type { MatchState, RandomFn } from '../../../engine/types';
import { updateResolutionFrame, upsertResolutionFrame } from '../../../engine/systems/resolutionStack';
import { resolveOnDestroy } from './abilityRegistry';
import { createAbilityRuntimeContinuation, createEffectProgram, createSequenceProgram } from './abilityRuntime';
import { SU_EVENTS, type MinionDestroyedEvent, type SmashUpCore, type SmashUpEvent } from './types';

const KIND = 'smashup-destroy-batch';
type Member = { event: MinionDestroyedEvent; outcome?: 'destroy' | 'prevented'; body?: 'running' | 'finished' };

export function destroyBatchReplacementResolved(
    batch: MinionDestroyedEvent['payload']['destroyBatch'], interactionData: Record<string, unknown> | undefined, now: number,
): SmashUpEvent[] {
    const interactionId = interactionData?.destroyBatchInteractionId;
    return batch && typeof interactionId === 'string'
        ? [{ type: SU_EVENTS.DESTROY_BATCH_REPLACEMENT_RESOLVED, payload: { id: batch.id, interactionId }, timestamp: now }]
        : [];
}

/** 一次性替代牌离场后，恢复它尚未处理的同批目标，重新检查其他替代。 */
export function nextStaleDestroyBatchReplacementEvents(state: MatchState<SmashUpCore>, now: number): SmashUpEvent[] {
    const interaction = state.sys.interaction?.current;
    const data = interaction?.data as Record<string, unknown> | undefined;
    const source = data?.destroyBatchReplacementSource as { kind?: string; uid?: string } | undefined;
    const batch = data?.destroyBatch as { id?: string } | undefined;
    const targetUid = data?.destroyBatchReplacementTarget;
    if (!interaction || source?.kind !== 'attachedAction' || !source.uid || !batch?.id || typeof targetUid !== 'string') return [];
    const stillPresent = state.core.bases.some(base => base.minions.some(minion => minion.attachedActions.some(action => action.uid === source.uid)));
    if (stillPresent) return [];
    const frame = state.sys.resolution?.frames.find(item => item.kind === KIND && item.id === batch.id && item.step === 'replacement');
    const member = (frame?.metadata?.members as Member[] | undefined)?.find(item => item.event.payload.minionUid === targetUid);
    if (!member || member.outcome) return [];
    return [
        { type: SU_EVENTS.DESTROY_BATCH_REPLACEMENT_RESOLVED, payload: { id: batch.id, interactionId: interaction.id }, timestamp: now },
        { ...member.event, timestamp: now },
    ];
}

type DestroyBodyContext = { matchState: MatchState<SmashUpCore>; random: RandomFn; id: string; destroyBatchBodyId: string; minionUid: string; now: number };
const executeDestroyBody = createEffectProgram<DestroyBodyContext, SmashUpCore, SmashUpEvent>(context => {
    const frame = context.matchState.sys.resolution?.frames.find(item => item.id === context.id && item.kind === KIND);
    const member = (frame?.metadata?.members as Member[] | undefined)?.find(item => item.event.payload.minionUid === context.minionUid);
    if (!member || member.body !== 'running' || member.outcome !== 'destroy') throw new Error(`消灭正文事务不匹配: ${context.id}:${context.minionUid}`);
    const source = member.event.payload;
    const defId = source.grantedDestroyDefId ?? source.minionDefId;
    const executor = resolveOnDestroy(defId);
    if (!executor) return { events: [] };
    return executor({ state: context.matchState.core, matchState: context.matchState,
        playerId: source.controllerId ?? source.ownerId, cardUid: source.minionUid, defId,
        baseIndex: source.fromBaseIndex, random: context.random, now: context.now,
        destroyBatchBodyOrigin: { batchId: context.id, minionUid: source.minionUid } });
}, { stableId: 'smashup:destroy-batch-body:v1' });
const finishDestroyBody = createEffectProgram<DestroyBodyContext, SmashUpCore, SmashUpEvent>(context => ({
    events: [{ type: SU_EVENTS.DESTROY_BATCH_BODY_FINISHED, payload: { id: context.id, minionUid: context.minionUid }, timestamp: context.now }],
}), { stableId: 'smashup:destroy-batch-body-finished:v1' });
const destroyBodyProgram = createSequenceProgram(executeDestroyBody, finishDestroyBody);

export function createDestroyBatchBodyEvent(state: MatchState<SmashUpCore>, id: string, minionUid: string, random: RandomFn, now: number): SmashUpEvent {
    return createAbilityRuntimeContinuation({ matchState: state, random, id, destroyBatchBodyId: id, minionUid, now }, destroyBodyProgram).createEvent(now);
}

/** 以成员结果和批次所属工作推进，不依赖全局交互空闲。 */
export function nextDestroyBatchCompletionEvent(state: MatchState<SmashUpCore>, now: number): SmashUpEvent | undefined {
    for (const frame of state.sys.resolution?.frames ?? []) {
        if (frame.kind !== KIND || !Array.isArray(frame.metadata?.members)) continue;
        const members = frame.metadata.members as Member[];
        if (members.some(member => !member.outcome)) continue;
        if (frame.step === 'replacement') {
            if (members.some(member => member.outcome === 'destroy' && state.core.bases.some(base => base.minions.some(minion => minion.uid === member.event.payload.minionUid)))) continue;
            return { type: SU_EVENTS.DESTROY_BATCH_COMMITTED, payload: { id: frame.id }, timestamp: now };
        }
        if (frame.step === 'onDestroy') {
            if (state.sys.resolution?.frames.some(item => item.parentFrameId === frame.id)) continue;
            let ancestorId = frame.parentFrameId;
            const visited = new Set<string>();
            let waitingForBody = false;
            while (ancestorId) {
                if (visited.has(ancestorId)) throw new Error(`消灭批次父事务存在循环: ${ancestorId}`);
                visited.add(ancestorId);
                const ancestor = state.sys.resolution?.frames.find(item => item.id === ancestorId);
                if (!ancestor) throw new Error(`消灭批次父事务不存在: ${ancestorId}`);
                if (ancestor.kind === 'smashup-action-resolution' && (!Array.isArray(ancestor.metadata?.actionWork)
                    || ancestor.metadata.actionWork.some(item => item.id === 'body'))) { waitingForBody = true; break; }
                ancestorId = ancestor.parentFrameId;
            }
            if (waitingForBody) continue;
            if (members.some(member => member.body === 'running')) continue;
            const next = members.find(member => member.outcome === 'destroy' && !member.body);
            if (next) return { type: SU_EVENTS.DESTROY_BATCH_BODY_STARTED,
                payload: { id: frame.id, minionUid: next.event.payload.minionUid }, timestamp: now };
            return { type: SU_EVENTS.DESTROY_BATCH_REACTIONS_READY, payload: { id: frame.id }, timestamp: now };
        }
        if (frame.step === 'triggers' && !state.core.triggerQueue?.some(trigger => trigger.destroyBatch?.id === frame.id)
            && !state.sys.resolution?.frames.some(item => item.parentFrameId === frame.id)
            && !frame.deferredEvents?.length && !frame.deferredActions?.length
            && ![state.sys.interaction?.current, ...(state.sys.interaction?.queue ?? [])].some(item => item?.resolutionFrameId === frame.id)
            && state.sys.responseWindow?.current?.resolutionFrameId !== frame.id) {
            return { type: SU_EVENTS.DESTROY_BATCH_CLOSED, payload: { id: frame.id }, timestamp: now };
        }
    }
    return undefined;
}

/** 与行动事务同树持有原始尝试；结果事实可经事件回放及 JSON 恢复。 */
export function reduceDestroyBatchFrame(state: MatchState<SmashUpCore>, event: SmashUpEvent): MatchState<SmashUpCore> {
    if (event.type === SU_EVENTS.DESTROY_BATCH_OPENED) {
        const { id, parentFrameId, members } = event.payload;
        const frames = state.sys.resolution?.frames ?? [];
        if (!id) throw new Error('消灭批次身份为空');
        const existing = frames.find(frame => frame.id === id);
        if (existing) {
            const existingMembers = existing.metadata?.members as Member[] | undefined;
            if (existing.kind === KIND && existing.parentFrameId === parentFrameId && existing.step === 'replacement'
                && Array.isArray(existingMembers) && existingMembers.every(member => !member.outcome)
                && JSON.stringify(existingMembers.map(member => member.event)) === JSON.stringify(members)) return state;
            throw new Error(`消灭批次身份重复: ${id}`);
        }
        if (parentFrameId && !frames.some(frame => frame.id === parentFrameId)) {
            throw new Error(`消灭批次缺少父事务: ${parentFrameId}`);
        }
        const uids = members.map(member => member.payload.minionUid);
        if (members.length < 2 || uids.some(uid => !uid) || new Set(uids).size !== uids.length
            || members.some(member => member.type !== SU_EVENTS.MINION_DESTROYED
                || member.payload.destroyBatch?.id !== id
                || JSON.stringify(member.payload.destroyBatch.memberUids) !== JSON.stringify(uids))) {
            throw new Error(`消灭批次成员无效: ${id}`);
        }
        return upsertResolutionFrame(state, {
            id, parentFrameId, kind: KIND, ownerGame: 'smashup',
            ownerSystem: 'smashup-event-system', ordering: 'nested-body', status: 'running', step: 'replacement',
            metadata: { members: members.map(member => ({ event: structuredClone(member) })) },
        });
    }
    if (event.type === SU_EVENTS.DESTROY_BATCH_MEMBER_RESOLVED) {
        const { id, minionUid, outcome } = event.payload;
        const frame = state.sys.resolution?.frames.find(item => item.id === id);
        if (!frame || frame.kind !== KIND || frame.step !== 'replacement' || !Array.isArray(frame.metadata?.members)) {
            throw new Error(`消灭批次不能更新成员: ${id}`);
        }
        const members = frame.metadata.members as Member[];
        const member = members.find(item => item.event.payload.minionUid === minionUid);
        if (!member || member.outcome || (outcome !== 'destroy' && outcome !== 'prevented')) {
            throw new Error(`消灭批次成员结果无效或重复: ${id}:${minionUid}`);
        }
        return updateResolutionFrame(state, id, current => ({ ...current, metadata: {
            ...current.metadata,
            members: members.map(item => item === member ? { ...item, outcome } : item),
        } }));
    }
    if (event.type === SU_EVENTS.DESTROY_BATCH_COMMITTED) {
        const frame = state.sys.resolution?.frames.find(item => item.id === event.payload.id);
        if (!frame || frame.kind !== KIND || frame.step !== 'replacement' || !Array.isArray(frame.metadata?.members)
            || (frame.metadata.members as Member[]).some(member => !member.outcome)) {
            throw new Error(`消灭批次成员尚未全部确定: ${event.payload.id}`);
        }
        if ((frame.metadata.members as Member[]).some(member => member.outcome === 'destroy'
            && state.core.bases.some(base => base.minions.some(minion => minion.uid === member.event.payload.minionUid)))) {
            throw new Error(`消灭批次事实尚未提交: ${event.payload.id}`);
        }
        if (state.sys.resolution?.frames.some(item => item.parentFrameId === frame.id)
            || [state.sys.interaction?.current, ...(state.sys.interaction?.queue ?? [])]
                .some(interaction => interaction?.resolutionFrameId === frame.id)
            || state.sys.responseWindow?.current?.resolutionFrameId === frame.id) {
            throw new Error(`消灭批次仍有未完成的替代工作: ${event.payload.id}`);
        }
        return updateResolutionFrame(state, frame.id, current => ({ ...current, step: 'onDestroy' }));
    }
    if (event.type === SU_EVENTS.DESTROY_BATCH_BODY_STARTED || event.type === SU_EVENTS.DESTROY_BATCH_BODY_FINISHED) {
        const { id, minionUid } = event.payload;
        const frame = state.sys.resolution?.frames.find(item => item.id === id);
        const members = frame?.metadata?.members as Member[] | undefined;
        const member = members?.find(item => item.event.payload.minionUid === minionUid);
        const starting = event.type === SU_EVENTS.DESTROY_BATCH_BODY_STARTED;
        if (!frame || frame.kind !== KIND || frame.step !== 'onDestroy' || !members || !member || member.outcome !== 'destroy'
            || (starting ? !!member.body || members.some(item => item.body === 'running') : member.body !== 'running')) {
            throw new Error(`消灭批次正文状态无效: ${id}:${minionUid}`);
        }
        return updateResolutionFrame(state, id, current => ({ ...current, metadata: { ...current.metadata,
            members: members.map(item => item === member ? { ...item, body: starting ? 'running' : 'finished' } : item),
        } }));
    }
    if (event.type === SU_EVENTS.DESTROY_BATCH_REACTIONS_READY) {
        const frame = state.sys.resolution?.frames.find(item => item.id === event.payload.id);
        const members = frame?.metadata?.members as Member[] | undefined;
        if (!frame || frame.kind !== KIND || frame.step !== 'onDestroy' || !members
            || members.some(member => member.outcome === 'destroy' && member.body !== 'finished')
            || state.sys.resolution?.frames.some(item => item.parentFrameId === frame.id)) {
            throw new Error(`消灭批次正文尚未完成: ${event.payload.id}`);
        }
        return updateResolutionFrame(state, frame.id, current => ({ ...current, step: 'triggers' }));
    }
    if (event.type === SU_EVENTS.DESTROY_BATCH_CLOSED) {
        const frame = state.sys.resolution?.frames.find(item => item.id === event.payload.id);
        if (!frame || frame.kind !== KIND || frame.step !== 'triggers' || !Array.isArray(frame.metadata?.members)
            || (frame.metadata.members as Member[]).some(member => !member.outcome)
            || state.core.triggerQueue?.some(trigger => trigger.destroyBatch?.id === frame.id)
            || frame.deferredEvents?.length || frame.deferredActions?.length
            || [state.sys.interaction?.current, ...(state.sys.interaction?.queue ?? [])]
                .some(interaction => interaction?.resolutionFrameId === frame.id)
            || state.sys.responseWindow?.current?.resolutionFrameId === frame.id
            || state.sys.resolution?.frames.some(item => item.parentFrameId === frame.id)) {
            throw new Error(`消灭批次尚未完成: ${event.payload.id}`);
        }
        const resolution = state.sys.resolution!;
        return { ...state, sys: { ...state.sys, resolution: {
            ...resolution, frames: resolution.frames.filter(item => item.id !== frame.id),
            activeFrameId: resolution.activeFrameId === frame.id ? frame.parentFrameId : resolution.activeFrameId,
        } } };
    }
    return state;
}
