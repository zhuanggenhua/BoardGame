import type { MatchState } from '../../../engine/types';
import type { SmashUpCore, TriggerInstance } from './types';
import type { PendingActionResolution } from './actionCounter';

/** 行动引起的场上触发须等待该行动及其祖先的正文、反制窗口结束。 */
export function isActionTriggerWaitingForBody(
    state: MatchState<SmashUpCore>, trigger: TriggerInstance,
): boolean {
    if (trigger.destroyBatch) {
        const batch = state.sys.resolution?.frames.find(frame => frame.id === trigger.destroyBatch!.id);
        if (batch?.kind === 'smashup-destroy-batch' && batch.step !== 'triggers') return true;
    }
    const instanceId = trigger.actionEffectOrigin?.instanceId;
    if (!instanceId) return false;
    const frames = state.sys.resolution?.frames ?? [];
    const counterPending = frames.some(frame => {
        if (frame.kind !== 'smashup-action-counter') return false;
        const pending = frame.metadata?.pending as PendingActionResolution | undefined;
        return !!pending && `${pending.actionInstanceId}:${pending.actionPlayOrdinal}` === instanceId;
    });
    if (counterPending) return true;
    let frameId: string | undefined = instanceId;
    const visited = new Set<string>();
    while (frameId) {
        if (visited.has(frameId)) throw new Error(`行动触发事务父链存在循环: ${frameId}`);
        visited.add(frameId);
        const frame = frames.find(item => item.id === frameId);
        if (!frame) break;
        if (frame.kind === 'smashup-action-resolution'
            && (!Array.isArray(frame.metadata?.actionWork) || frame.metadata.actionWork.some(item => item.id === 'body'))) return true;
        frameId = frame.parentFrameId;
    }
    return false;
}
