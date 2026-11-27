import type { MatchState } from '../../../engine/types';
import { createAbilityRuntimeContinuation, createEffectProgram } from './abilityRuntime';
import { readActionBodyOrigin, readActionEffectOrigin, readActionResolutionOrigin } from './actionEffectProvenance';
import { SU_EVENTS, type SmashUpCore, type SmashUpEvent } from './types';

interface ActionInteractionCompletionContext {
    matchState: MatchState<SmashUpCore>;
    instanceId: string;
    timestamp: number;
}

/** 一次正文交互提交后，只检查该行动显式拥有的后续交互及子事务。 */
const completeActionInteractionProgram = createEffectProgram<ActionInteractionCompletionContext, SmashUpCore, SmashUpEvent>(context => {
    const { matchState, instanceId, timestamp } = context;
    const frame = matchState.sys.resolution?.frames.find(item => item.id === instanceId);
    const work = frame?.metadata?.actionWork;
    if (!Array.isArray(work) || !work.some(item => item.id === 'body')) return { events: [] };
    const interactions = [matchState.sys.interaction?.current, ...(matchState.sys.interaction?.queue ?? [])];
    if (interactions.some(item => {
        if (!item) return false;
        const data = item.data as Record<string, unknown> | undefined;
        const explicit = readActionEffectOrigin(data) ?? readActionBodyOrigin(data);
        if (explicit?.instanceId === instanceId) return true;
        // 兼容旧快照中尚未携带正文归属的即时额外出牌交互。
        return typeof data?.sourceId === 'string' && data.sourceId.startsWith('smashup_immediate_extra_')
            && readActionResolutionOrigin(data)?.instanceId === instanceId;
    })) return { events: [] };
    const hasChild = matchState.sys.resolution?.frames.some(item => item.parentFrameId === instanceId);
    if (hasChild) {
        if (work.some(item => item.id === 'runtime:children')) return { events: [] };
        return { events: [{ type: SU_EVENTS.ACTION_RESOLUTION_WORK_UPDATED,
            payload: { instanceId, opened: [{ id: 'runtime:children', kind: 'child-body' }], completed: [] }, timestamp }] };
    }
    return { events: [{ type: SU_EVENTS.ACTION_RESOLUTION_WORK_UPDATED,
        payload: { instanceId, opened: [], completed: ['body'] }, timestamp }] };
}, { stableId: 'smashup:action-interaction-body-completion:v1' });

export function createActionInteractionCompletionEvent(
    state: MatchState<SmashUpCore>, instanceId: string, timestamp: number,
): SmashUpEvent {
    return createAbilityRuntimeContinuation({ matchState: state, instanceId, timestamp }, completeActionInteractionProgram)
        .createEvent(timestamp);
}
