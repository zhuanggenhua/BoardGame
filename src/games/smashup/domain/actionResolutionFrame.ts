import type { MatchState, RandomFn } from '../../../engine/types';
import { completeResolutionFrame, pushResolutionFrame, updateResolutionFrame } from '../../../engine/systems/resolutionStack';
import { resolveInteraction } from '../../../engine/systems/InteractionSystem';
import { restoreActionCounterPassFromReplay, restoreActionCounterWindowFromReplay, restoreCounterMinionSelectionFromReplay, type PendingActionResolution } from './actionCounter';
import { reduce } from './reduce';
import { SU_EVENTS, type MinionOnBase, type MinionDestroyedEvent, type SmashUpCore, type SmashUpEvent } from './types';
import { readActionResolutionOrigin, type ActionEffectOrigin } from './actionEffectProvenance';
import { getEffectivePower } from './ongoingModifiers';
import { doesDestroyedMinionEnterOwnerDiscard } from './destroyFacts';
import { getCardDef } from '../data/cards';
import { reduceDestroyBatchFrame } from './destroyBatchFrame';
import { queueActionReturnToHandPrompt } from './actionReturnToHandPrompt';
import { resumeAbilityRuntimeContinuationEvent } from './abilityRuntime';

export const ACTION_RESOLUTION_FRAME_KIND = 'smashup-action-resolution';

interface BodyContinuation {
    id: string; event: SmashUpEvent; cancelOnCounter?: boolean; resumeInBody?: boolean;
}

/** 当前统一为栈；已保存的旧单槽事务仍可恢复到同一表示。 */
function bodyContinuations(frame: { id: string; metadata?: Record<string, unknown> } | undefined): BodyContinuation[] {
    const value = frame?.metadata?.bodyContinuation;
    if (!value) return [];
    if (Array.isArray(value)) return value as BodyContinuation[];
    if (typeof value === 'object' && typeof (value as {type?: unknown}).type === 'string') {
        return [{id:`${frame!.id}:body:0`,event:value as SmashUpEvent,
            ...(frame?.metadata?.bodyContinuationCancelOnCounter ? {cancelOnCounter:true} : {})}];
    }
    throw new Error('行动正文续接数据无效');
}

function clearClosedCounterInteraction(state: MatchState<SmashUpCore>, frameIds: readonly string[]): MatchState<SmashUpCore> {
    const data = state.sys.interaction?.current?.data as { continuationContext?: { frameId?: string } } | undefined;
    return data?.continuationContext?.frameId && frameIds.includes(data.continuationContext.frameId)
        ? resolveInteraction(state) : state;
}

/** 已落地的后续工作只能由对应事务完成，不以全局交互是否为空判断。 */
export function findActionResolutionBlocker(state: MatchState<SmashUpCore>, instanceId: string, ignoreHandFacts = false): string | undefined {
    const child = state.sys.resolution?.frames.find(frame => frame.parentFrameId === instanceId);
    if (child) return `子事务 ${child.id}`;
    const frame = state.sys.resolution?.frames.find(item => item.id === instanceId);
    if (bodyContinuations(frame).length) return '行动正文续接尚未恢复';
    if (!ignoreHandFacts && Array.isArray(frame?.metadata?.handDestroyFacts) && frame.metadata.handDestroyFacts.length) return '手牌触发事实尚未处理';
    if (frame?.deferredEvents?.length || frame?.deferredActions?.length) return '事务待续事件或动作';
    const response = state.sys.responseWindow?.current;
    if (response?.resolutionFrameId === instanceId) return `响应窗口 ${response.id}`;
    const interaction = state.sys.interaction;
    const prompt = [interaction?.current, ...(interaction?.queue ?? [])].find(item =>
        item && (item.resolutionFrameId === instanceId || readActionResolutionOrigin(item.data)?.instanceId === instanceId));
    if (prompt) return `交互 ${prompt.id}`;
    const trigger = state.core.triggerQueue?.find(item => item.actionEffectOrigin?.instanceId === instanceId);
    if (trigger) return `触发 ${trigger.id}`;
    return undefined;
}

export interface ActionHandDestroyFact {
    id: string;
    timing: 'onMinionDestroyed' | 'onMinionDiscardedFromBase';
    origin: ActionEffectOrigin;
    event: MinionDestroyedEvent;
    minion: MinionOnBase;
    power: number;
}

/** 只在该行动正文工作和正文子事务结束后恢复外层，不等待最终弃置。 */
export function nextActionBodyContinuation(state: MatchState<SmashUpCore>): { instanceId: string; continuationId: string; continuation: SmashUpEvent; resumeInBody?: boolean } | undefined {
    const frames = state.sys.resolution?.frames ?? [];
    for (let index = frames.length - 1; index >= 0; index--) {
        const frame = frames[index];
        const continuation = bodyContinuations(frame).at(-1);
        if (frame.kind !== ACTION_RESOLUTION_FRAME_KIND || frame.step !== 'body' || !continuation
            || !Array.isArray(frame.metadata?.actionWork) || frame.metadata.actionWork.length) continue;
        const childPending = frames.some(child => child.parentFrameId === frame.id);
        if (childPending) continue;
        const interactions = [state.sys.interaction?.current, ...(state.sys.interaction?.queue ?? [])];
        if (interactions.some(item => item && (item.resolutionFrameId === frame.id
            || readActionResolutionOrigin(item.data)?.instanceId === frame.id))) continue;
        return { instanceId: frame.id, continuationId: continuation.id, continuation: continuation.event, resumeInBody: continuation.resumeInBody };
    }
    return undefined;
}

/** 场上触发和祖先正文均完成后，才从当前手牌发现对应机会。 */
export function nextActionHandDestroyFacts(state: MatchState<SmashUpCore>): { instanceId: string; facts: ActionHandDestroyFact[] } | undefined {
    const frames = state.sys.resolution?.frames ?? [];
    for (let index = frames.length - 1; index >= 0; index--) {
        const frame = frames[index];
        const facts = frame.metadata?.handDestroyFacts as ActionHandDestroyFact[] | undefined;
        if (frame.kind !== ACTION_RESOLUTION_FRAME_KIND || frame.step !== 'body' || !facts?.length
            || !Array.isArray(frame.metadata?.actionWork) || frame.metadata.actionWork.length
            || findPendingAncestorBody(state, frame.id) || findActionResolutionBlocker(state, frame.id, true)) continue;
        return { instanceId: frame.id, facts };
    }
    return undefined;
}

function findPendingAncestorBody(state: MatchState<SmashUpCore>, instanceId: string): string | undefined {
    const frames = state.sys.resolution?.frames ?? [];
    let parentId = frames.find(frame => frame.id === instanceId)?.parentFrameId;
    const visited = new Set<string>();
    while (parentId) {
        if (visited.has(parentId)) throw new Error(`行动事务父链存在循环: ${parentId}`);
        visited.add(parentId);
        const parent = frames.find(item => item.id === parentId);
        if (!parent) throw new Error(`行动事务父帧不存在: ${parentId}`);
        if (parent.kind === ACTION_RESOLUTION_FRAME_KIND
            && (!Array.isArray(parent.metadata?.actionWork) || parent.metadata.actionWork.some(item => item.id === 'body'))) return parent.id;
        parentId = parent.parentFrameId;
    }
    return undefined;
}

/** 子正文完成后将待最终归位的行动留给外层行动，允许响应继续。 */
function findReleasableActionBody(state: MatchState<SmashUpCore>): { instanceId: string; reactionFrameId: string; parentFrameId: string } | undefined {
    const frames = state.sys.resolution?.frames ?? [];
    for (const reaction of frames) {
        if (reaction.ownerSystem !== 'smashup-reaction' || !reaction.parentFrameId) continue;
        const parentBodyId = findPendingAncestorBody(state, reaction.id);
        if (!parentBodyId) continue;
        const children = frames.filter(frame => frame.parentFrameId === reaction.id);
        if (children.length !== 1 || children[0].kind !== ACTION_RESOLUTION_FRAME_KIND) continue;
        const root = children[0];
        const descendants = new Set([root.id]);
        let changed = true;
        while (changed) {
            changed = false;
            for (const frame of frames) if (frame.parentFrameId && descendants.has(frame.parentFrameId) && !descendants.has(frame.id)) {
                descendants.add(frame.id); changed = true;
            }
        }
        if (frames.some(frame => descendants.has(frame.id) && (frame.kind !== ACTION_RESOLUTION_FRAME_KIND
            || !Array.isArray(frame.metadata?.actionWork) || frame.metadata.actionWork.length
            || frame.deferredEvents?.length || frame.deferredActions?.length))) continue;
        const interaction = state.sys.interaction;
        if ([interaction?.current, ...(interaction?.queue ?? [])].some(item => item && (
            descendants.has(item.resolutionFrameId ?? '') || descendants.has(readActionResolutionOrigin(item.data)?.instanceId ?? '')
        ))) continue;
        if (descendants.has(state.sys.responseWindow?.current?.resolutionFrameId ?? '')) continue;
        return { instanceId: root.id, reactionFrameId: reaction.id, parentFrameId: parentBodyId };
    }
    return undefined;
}

/** 只推进正文已明确结束、关联工作已提交的事务；从最深的事务开始。 */
export function nextActionResolutionCompletionEvent(state: MatchState<SmashUpCore>, now: number, random?: RandomFn): SmashUpEvent | undefined {
    const frames = state.sys.resolution?.frames ?? [];
    const released = findReleasableActionBody(state);
    if (released) return { type: SU_EVENTS.ACTION_BODY_RELEASED, payload: released, timestamp: now };
    for (let index = frames.length - 1; index >= 0; index--) {
        const frame = frames[index];
        const work = frame.metadata?.actionWork;
        if (frame.kind !== ACTION_RESOLUTION_FRAME_KIND || frame.step !== 'body' || !Array.isArray(work)
            || work.length !== 2 || !work.some(item => item.id === 'body')
            || !work.some(item => item.id === 'runtime:children' && item.kind === 'child-body')) continue;
        const descendants = new Set([frame.id]);
        let changed = true;
        while (changed) {
            changed = false;
            for (const item of frames) {
                if (item.parentFrameId && descendants.has(item.parentFrameId) && !descendants.has(item.id)) {
                    descendants.add(item.id);
                    changed = true;
                }
            }
        }
        const pendingChild = frames.some(item => item.id !== frame.id && descendants.has(item.id) && (
            (item.kind === 'smashup-destroy-batch' && (item.step === 'onDestroy' || item.step === 'triggers')) ? false :
            item.kind !== ACTION_RESOLUTION_FRAME_KIND || !Array.isArray(item.metadata?.actionWork)
            || item.metadata.actionWork.length > 0 || item.deferredEvents?.length || item.deferredActions?.length
        ));
        const unframedChild = state.core.resolvingActions?.some(entry => entry.parentInstanceId
            && descendants.has(entry.parentInstanceId) && !descendants.has(entry.instanceId));
        if (pendingChild || unframedChild || frame.deferredEvents?.length || frame.deferredActions?.length) continue;
        const interaction = state.sys.interaction;
        const pendingPrompt = [interaction?.current, ...(interaction?.queue ?? [])].some(item => item && (
            (item.resolutionFrameId && descendants.has(item.resolutionFrameId))
            || descendants.has(readActionResolutionOrigin(item.data)?.instanceId ?? '')
        ));
        if (pendingPrompt || (state.sys.responseWindow?.current?.resolutionFrameId
            && descendants.has(state.sys.responseWindow.current.resolutionFrameId))) continue;
        return { type: SU_EVENTS.ACTION_RESOLUTION_WORK_UPDATED,
            payload: { instanceId: frame.id, opened: [], completed: ['body', 'runtime:children'] }, timestamp: now };
    }
    for (let index = frames.length - 1; index >= 0; index--) {
        const frame = frames[index];
        if (frame.kind !== ACTION_RESOLUTION_FRAME_KIND || !Array.isArray(frame.metadata?.actionWork)
            || frame.metadata.actionWork.length || findActionResolutionBlocker(state, frame.id)) continue;
        // 新牌正文结束不代表可以在仍结算的父牌正文之前弃置。
        // 父子正文恢复与最终牌区去向是两个独立阶段。
        if (findPendingAncestorBody(state, frame.id)) continue;
        if (frame.step === 'body') return { type: SU_EVENTS.ACTION_RESOLUTION_READY, payload: { instanceId: frame.id }, timestamp: now };
        if (frame.step === 'finalize') {
            const entry = state.core.resolvingActions?.find(item => item.instanceId === frame.id);
            if (entry?.finalDestination === 'deckBottom') return {
                type: SU_EVENTS.CARD_TO_DECK_BOTTOM,
                payload: { cardUid: entry.card.uid, defId: entry.card.defId, ownerId: entry.card.owner,
                    sourcePlayerId: entry.playerId, reason: 'action_resolution_destination' }, timestamp: now,
            };
            if (entry?.finalDestination === 'shuffleDeck') {
                const destination = state.core.players[entry.destinationPlayerId ?? entry.card.owner];
                if (!destination || !random) throw new Error(`行动结算洗牌缺少牌库或随机源: ${frame.id}`);
                return { type: SU_EVENTS.ACTION_RESOLUTION_FINALIZED, payload: { instanceId: frame.id,
                    shuffledDeckUids: random.shuffle([...destination.deck.map(card => card.uid), entry.card.uid]) }, timestamp: now };
            }
            if (entry?.finalDestination === 'treasureBottom' || entry?.finalDestination === 'treasureShuffle') {
                const common = { cardUid: entry.card.uid, defId: entry.card.defId, ownerId: entry.card.owner,
                    sourcePlayerId: entry.playerId, reason: entry.card.defId };
                if (entry.finalDestination === 'treasureBottom') return {
                    type: SU_EVENTS.MUNCHKIN_TREASURE_TO_DECK_BOTTOM, payload: common, timestamp: now,
                };
                if (!random) throw new Error(`宝藏结算洗牌缺少随机源: ${frame.id}`);
                return { type: SU_EVENTS.MUNCHKIN_TREASURE_DECK_SHUFFLED, payload: { ...common,
                    deckDefIds: random.shuffle([...(state.core.treasureDeck ?? []), entry.card.defId, ...(state.core.treasureDiscard ?? [])]) }, timestamp: now };
            }
            return { type: SU_EVENTS.ACTION_RESOLUTION_FINALIZED, payload: { instanceId: frame.id }, timestamp: now };
        }
    }
    return undefined;
}

/** 在正文或反制开始前建立事务，使响应和选择可以挂在同一行动之下。 */
export function beginActionResolutionFrame(
    state: MatchState<SmashUpCore>, pending: Pick<PendingActionResolution, 'actionInstanceId' | 'actionPlayOrdinal' | 'playerId' | 'cardUid' | 'defId'>,
): MatchState<SmashUpCore> {
    const id = `${pending.actionInstanceId}:${pending.actionPlayOrdinal}`;
    if (state.sys.resolution?.frames.some(frame => frame.id === id)) {
        throw new Error(`行动结算事务重复: ${id}`);
    }
    return pushResolutionFrame(state, {
        id, kind: ACTION_RESOLUTION_FRAME_KIND,
        ownerGame: 'smashup', ownerSystem: 'smashup-event-system',
        ordering: 'nested-body', status: 'running', step: 'body',
        metadata: { playerId: pending.playerId, cardUid: pending.cardUid, defId: pending.defId,
            actionWork: [{ id: 'body', kind: 'body' }] },
    });
}

/** 事件回放重建行动事务；在线执行若已建立同一帧则沿用现有前台状态。 */
export function reduceSmashUpMatchState(state: MatchState<SmashUpCore>, event: SmashUpEvent): MatchState<SmashUpCore> {
    const core = reduce(state.core, event);
    let next = { ...state, core };
    if (event.type === SU_EVENTS.MINION_DESTROYED) {
        const origin = readActionResolutionOrigin(event);
        const frame = origin && state.sys.resolution?.frames.find(item => item.id === origin.instanceId && item.kind === ACTION_RESOLUTION_FRAME_KIND);
        const minion = state.core.bases[event.payload.fromBaseIndex]?.minions.find(item => item.uid === event.payload.minionUid);
        if (origin && frame && minion) {
            let sequence = typeof frame.metadata?.nextHandDestroyFact === 'number' ? frame.metadata.nextHandDestroyFact : 0;
            const timings: ActionHandDestroyFact['timing'][] = ['onMinionDestroyed'];
            if (doesDestroyedMinionEnterOwnerDiscard(state.core, event)) timings.push('onMinionDiscardedFromBase');
            const power = getEffectivePower(state.core, minion, event.payload.fromBaseIndex);
            const facts = timings.map(timing => ({ id: `${frame.id}:hand-destroy:${++sequence}`, timing, origin,
                event: structuredClone(event), minion: structuredClone(minion), power }));
            next = updateResolutionFrame(next, frame.id, current => ({ ...current, metadata: { ...current.metadata,
                nextHandDestroyFact: sequence, handDestroyFacts: [...((current.metadata?.handDestroyFacts as ActionHandDestroyFact[] | undefined) ?? []), ...facts],
            } }));
        }
    }
    if (event.type === SU_EVENTS.ACTION_RETURN_TO_HAND_OPTION_ARMED) {
        next = queueActionReturnToHandPrompt(next, event);
    }
    if (event.type === SU_EVENTS.DECK_REVEAL_REORDER_REQUIRED) {
        if (!next.core.heldDeckReveals?.some(item => item.id === event.payload.id)) {
            throw new Error(`亮牌续接缺少所属事务: ${event.payload.id}`);
        }
        const resumed = resumeAbilityRuntimeContinuationEvent(next, event.payload.continuation);
        if (!resumed || resumed.events.length) throw new Error(`亮牌续接不是纯选择: ${event.payload.id}`);
        next = resumed.state;
    }
    if (event.type === SU_EVENTS.ACTION_HAND_DESTROY_FACT_CONSUMED) {
        const frame = next.sys.resolution?.frames.find(item => item.id === event.payload.instanceId && item.kind === ACTION_RESOLUTION_FRAME_KIND);
        const facts = frame?.metadata?.handDestroyFacts as ActionHandDestroyFact[] | undefined;
        if (!frame || facts?.[0]?.id !== event.payload.factId) throw new Error(`手牌触发事实不存在或顺序错误: ${event.payload.factId}`);
        next = updateResolutionFrame(next, frame.id, current => ({ ...current, metadata: { ...current.metadata, handDestroyFacts: facts.slice(1) } }));
    }
    if (event.type === SU_EVENTS.ACTION_BODY_CONTINUATION_REGISTERED) {
        const frame = next.sys.resolution?.frames.find(item => item.id === event.payload.instanceId);
        if (!frame || frame.kind !== ACTION_RESOLUTION_FRAME_KIND) {
            throw new Error(`行动正文续接无法登记: ${event.payload.instanceId}`);
        }
        const ordinal = Number(frame.metadata?.bodyContinuationOrdinal ?? 0) + 1;
        const continuation: BodyContinuation = {
            id: `${frame.id}:body:${ordinal}`, event: structuredClone(event.payload.continuation) as SmashUpEvent,
            ...(event.payload.cancelOnCounter ? { cancelOnCounter: true } : {}),
            ...(event.payload.resumeInBody ? { resumeInBody: true } : {}),
        };
        next = updateResolutionFrame(next, frame.id, current => ({ ...current, metadata: {
            ...current.metadata, bodyContinuationOrdinal: ordinal, bodyContinuationCancelOnCounter: undefined,
            bodyContinuation: [...bodyContinuations(current), continuation],
        } }));
    } else if (event.type === SU_EVENTS.ACTION_BODY_CONTINUATION_RELEASED) {
        const candidate = nextActionBodyContinuation(state);
        if (!candidate || candidate.instanceId !== event.payload.instanceId
            || candidate.continuationId !== event.payload.continuationId
            || JSON.stringify(candidate.continuation) !== JSON.stringify(event.payload.continuation)) {
            throw new Error(`行动正文续接尚不能恢复: ${event.payload.instanceId}`);
        }
        next = updateResolutionFrame(next, candidate.instanceId, current => ({ ...current, metadata: {
            ...current.metadata, bodyContinuation: bodyContinuations(current).slice(0, -1), bodyContinuationCancelOnCounter: undefined,
            ...(candidate.resumeInBody ? { actionWork: [{ id: 'body', kind: 'body' }] } : {}),
        } }));
        const resolution = next.sys.resolution;
        const parentFrameId = resolution?.frames.find(frame => frame.id === candidate.instanceId)?.parentFrameId;
        if (resolution) next = { ...next, sys: { ...next.sys, resolution: { ...resolution, activeFrameId: candidate.resumeInBody ? candidate.instanceId : parentFrameId } } };
    }
    if (event.type === SU_EVENTS.ACTION_INTERACTION_RESOLVED) {
        const current = state.sys.interaction?.current;
        if (current?.id === event.payload.interactionId && (current.data as { sourceId?: string } | undefined)?.sourceId === event.payload.sourceId) {
            next = resolveInteraction(next);
        }
    } else if (event.type === SU_EVENTS.DESTROY_BATCH_REPLACEMENT_RESOLVED || event.type === SU_EVENTS.DESTROY_BATCH_BODY_INTERACTION_RESOLVED) {
        const frame = state.sys.resolution?.frames.find(item => item.id === event.payload.id);
        if (!frame || frame.kind !== 'smashup-destroy-batch') throw new Error(`替代选择缺少消灭批次: ${event.payload.id}`);
        if (state.sys.interaction?.current?.id === event.payload.interactionId) next = resolveInteraction(next);
    } else if (event.type === SU_EVENTS.DESTROY_BATCH_OPENED || event.type === SU_EVENTS.DESTROY_BATCH_MEMBER_RESOLVED || event.type === SU_EVENTS.DESTROY_BATCH_COMMITTED
        || event.type === SU_EVENTS.DESTROY_BATCH_BODY_STARTED || event.type === SU_EVENTS.DESTROY_BATCH_BODY_FINISHED || event.type === SU_EVENTS.DESTROY_BATCH_REACTIONS_READY
        || event.type === SU_EVENTS.DESTROY_BATCH_CLOSED) {
        next = reduceDestroyBatchFrame(next, event);
    } else if (event.type === SU_EVENTS.ACTION_PLAYED) {
        const entry = core.resolvingActions?.find(item => item.card.uid === event.payload.cardUid
            && !state.core.resolvingActions?.some(previous => previous.instanceId === item.instanceId));
        const payload = event.payload;
        const player = state.core.players[payload.playerId];
        const sourceCard = payload.fromDeck ? player?.deck.some(card => card.uid === payload.cardUid) : payload.fromBuried
            ? state.core.bases.some(base => base.buriedCards?.some(card => card.uid === payload.cardUid))
            : payload.fromStored
                ? player?.storedCards?.some(card => card.uid === payload.cardUid)
                : payload.fromDiscard
                    ? state.core.players[payload.fromDiscardOfPlayerId ?? payload.playerId]?.discard.some(card => card.uid === payload.cardUid)
                    : state.core.players[payload.fromHandOfPlayerId ?? payload.playerId]?.hand.some(card => card.uid === payload.cardUid);
        const definition = getCardDef(payload.defId);
        const ongoing = definition?.type === 'action' ? definition.subtype === 'ongoing'
            : definition?.type === 'fusion' && definition.actionSubtype === 'ongoing';
        const ordinal = payload.actionPlayOrdinal ?? ((player?.actionCardsPlayedThisTurn ?? 0) + 1);
        const instanceId = `${payload.cardUid}:${payload.playerId}:${event.timestamp}:${ordinal}`;
        if ((entry || (ongoing && sourceCard)) && !state.sys.resolution?.frames.some(frame => frame.id === instanceId)) {
            next = beginActionResolutionFrame(next, {
                actionInstanceId: `${payload.cardUid}:${payload.playerId}:${event.timestamp}`,
                actionPlayOrdinal: ordinal,
                playerId: payload.playerId, cardUid: payload.cardUid, defId: payload.defId,
            });
        }
        if (next.sys.resolution?.frames.some(frame => frame.id === instanceId && frame.kind === ACTION_RESOLUTION_FRAME_KIND)) {
            next = updateResolutionFrame(next, instanceId, frame => ({ ...frame,
                metadata: { ...frame.metadata, actionPlayedFact: structuredClone(event) },
            }));
        }
    } else if (event.type === SU_EVENTS.ACTION_COUNTER_WINDOW_OPENED) {
        next = restoreActionCounterWindowFromReplay(next, event.payload.frameId, event.payload.actionInstanceId,
            event.payload.pending, event.timestamp);
    } else if (event.type === SU_EVENTS.ACTION_COUNTER_WINDOW_PASSED) {
        next = restoreActionCounterPassFromReplay(next, event.payload.frameId, event.payload.playerId,
            event.payload.nextResponderOffset, event.timestamp);
    } else if (event.type === SU_EVENTS.ACTION_COUNTER_MINION_SELECTED) {
        next = restoreCounterMinionSelectionFromReplay(next, event.payload.frameId, event.payload.playerId,
            event.payload.cardUid, event.payload.defId, event.payload.nextResponderOffset, event.timestamp);
    } else if (event.type === SU_EVENTS.ACTION_COUNTER_WINDOW_CLOSED) {
        const frame = state.sys.resolution?.frames.find(item => item.id === event.payload.frameId);
        if (frame) {
            if (frame.kind !== 'smashup-action-counter' || frame.parentFrameId !== event.payload.actionInstanceId
                || state.sys.resolution?.frames.some(item => item.parentFrameId === frame.id)) {
                throw new Error(`行动反制窗口不能关闭: ${event.payload.frameId}`);
            }
            next = clearClosedCounterInteraction(completeResolutionFrame(next, frame.id), [frame.id]);
        }
    } else if (event.type === SU_EVENTS.ACTION_COUNTER_WINDOWS_RESOLVED) {
        const { counterFrameId, targetCounterFrameId, counterActionId, targetActionId } = event.payload;
        const resolution = state.sys.resolution;
        const frames = resolution?.frames ?? [];
        const counter = frames.find(frame => frame.id === counterFrameId);
        const targetCounter = frames.find(frame => frame.id === targetCounterFrameId);
        const counterAction = frames.find(frame => frame.id === counterActionId);
        const targetAction = frames.find(frame => frame.id === targetActionId);
        // 纯领域事件回放不会重建交互系统的窗口帧；若两张行动的父子关系
        // 已由 ACTION_PLAYED 恢复，关闭事实无需再次改写这条关系。
        if (!counter && !targetCounter && counterAction?.kind === ACTION_RESOLUTION_FRAME_KIND
            && targetAction?.kind === ACTION_RESOLUTION_FRAME_KIND && counterAction.parentFrameId === targetAction.id) {
            return next;
        }
        if (counter?.kind !== 'smashup-action-counter' || targetCounter?.kind !== 'smashup-action-counter'
            || counterAction?.kind !== ACTION_RESOLUTION_FRAME_KIND || targetAction?.kind !== ACTION_RESOLUTION_FRAME_KIND
            || counter.parentFrameId !== counterAction.id || counterAction.parentFrameId !== targetCounter.id
            || targetCounter.parentFrameId !== targetAction.id
            || frames.some(frame => frame.parentFrameId === counter.id)
            || frames.some(frame => frame.parentFrameId === targetCounter.id && frame.id !== counterAction.id)) {
            throw new Error(`行动反制窗口事务关系不匹配: ${counterFrameId}`);
        }
        const ancestorCounter = frames.find(frame => frame.id === targetAction.parentFrameId && frame.kind === 'smashup-action-counter');
        const parentId = ancestorCounter ? ancestorCounter.parentFrameId : targetAction.parentFrameId;
        const nextFrames = frames.filter(frame => frame.id !== counterFrameId && frame.id !== targetCounterFrameId)
            .map(frame => {
                if (frame.id === counterActionId) return { ...frame, parentFrameId: targetActionId,
                    status: 'running' as const, blockedBy: undefined, suspendedByFrameId: undefined };
                if (frame.id === targetActionId) return { ...frame, parentFrameId: parentId,
                    status: 'suspended' as const, suspendedByFrameId: counterActionId,
                    blockedBy: { type: 'child-frame' as const, id: counterActionId, reason: ACTION_RESOLUTION_FRAME_KIND } };
                if (frame.id === ancestorCounter?.id) {
                    const pending = frame.metadata?.pending as PendingActionResolution | undefined;
                    if (!pending) throw new Error(`行动反制父窗口缺少待结算行动: ${frame.id}`);
                    return { ...frame, status: 'running' as const, blockedBy: undefined, suspendedByFrameId: undefined,
                        metadata: { ...frame.metadata, pending: { ...pending, nextResponderOffset: 0 } } };
                }
                return frame;
            });
        next = { ...next, sys: { ...next.sys, resolution: { ...resolution, frames: nextFrames, activeFrameId: counterActionId } } };
        next = clearClosedCounterInteraction(next, [counterFrameId, targetCounterFrameId]);
    } else if (event.type === SU_EVENTS.ACTION_COUNTERED && event.payload.actionResolutionInstanceId) {
        // 反制发生在目标正文执行之前；只终止该实例的正文工作，其他已登记工作仍由其 owner 完成。
        // 历史事件没有实例字段，沿用旧快照行为；不能按卡牌 UID 猜测当前实例。
        const frame = state.sys.resolution?.frames.find(item => item.id === event.payload.actionResolutionInstanceId);
        if (frame) {
            if (frame.kind !== ACTION_RESOLUTION_FRAME_KIND || frame.step !== 'body'
                || frame.metadata?.cardUid !== event.payload.cardUid || frame.metadata?.defId !== event.payload.defId) {
                throw new Error(`反制目标行动事务不匹配: ${event.payload.actionResolutionInstanceId}`);
            }
            const work = frame.metadata?.actionWork;
            if (!Array.isArray(work) || !work.some(item => item.id === 'body' && item.kind === 'body')) {
                throw new Error(`反制目标行动正文未处于待执行状态: ${frame.id}`);
            }
            next = updateResolutionFrame(next, frame.id, item => ({
                ...item, metadata: { ...item.metadata, actionWork: work.filter(entry => entry.id !== 'body'), countered: true,
                    bodyContinuation: bodyContinuations(item).filter(entry => !entry.cancelOnCounter) },
            }));
        } else if (state.core.resolvingActions?.some(item => item.instanceId === event.payload.actionResolutionInstanceId)) {
            throw new Error(`反制目标行动缺少事务帧: ${event.payload.actionResolutionInstanceId}`);
        }
    } else if (event.type === SU_EVENTS.ACTION_RESOLUTION_WORK_UPDATED) {
        const frame = state.sys.resolution?.frames.find(item => item.id === event.payload.instanceId);
        if (!frame || frame.kind !== ACTION_RESOLUTION_FRAME_KIND || frame.step !== 'body') {
            throw new Error(`行动事务不能更新待续工作: ${event.payload.instanceId}`);
        }
        const existing = frame.metadata?.actionWork;
        if (!Array.isArray(existing)) throw new Error(`行动事务缺少工作清单: ${frame.id}`);
        const work = existing as Array<{ id: string; kind: string }>;
        const completed = new Set(event.payload.completed);
        if (completed.size !== event.payload.completed.length || [...completed].some(id => !work.some(item => item.id === id))) {
            throw new Error(`行动事务完成了不存在或重复的工作: ${frame.id}`);
        }
        const retained = work.filter(item => !completed.has(item.id));
        const ids = new Set(retained.map(item => item.id));
        for (const item of event.payload.opened) {
            if (!item.id || item.id === 'body' || item.kind === 'body' || ids.has(item.id) || completed.has(item.id)) {
                throw new Error(`行动事务工作标识重复或无效: ${item.id}`);
            }
            ids.add(item.id);
        }
        next = updateResolutionFrame(next, frame.id, item => ({
            ...item, metadata: { ...item.metadata, actionWork: [...retained, ...event.payload.opened] },
        }));
    } else if (event.type === SU_EVENTS.REACTION_FRAME_CLOSED) {
        const frame = state.sys.resolution?.frames.find(item => item.id === event.payload.frameId);
        if (frame) {
            if (frame.ownerSystem !== 'smashup-reaction' || state.sys.resolution?.frames.some(item => item.parentFrameId === frame.id)) {
                throw new Error(`反应事务不能关闭: ${frame.id}`);
            }
            next = completeResolutionFrame(next, frame.id);
        }
    } else if (event.type === SU_EVENTS.ACTION_BODY_RELEASED) {
        const { instanceId, reactionFrameId, parentFrameId } = event.payload;
        const resolution = state.sys.resolution;
        const frame = resolution?.frames.find(item => item.id === instanceId);
        const reaction = resolution?.frames.find(item => item.id === reactionFrameId);
        // 旧事件回放不重建反应帧；ACTION_PLAYED 已把行动挂到外层行动。
        if (!reaction && frame?.parentFrameId === parentFrameId) return next;
        const allowed = findReleasableActionBody(state);
        if (!resolution || !allowed || allowed.instanceId !== instanceId || allowed.reactionFrameId !== reactionFrameId
            || allowed.parentFrameId !== parentFrameId) throw new Error(`行动正文不能释放: ${instanceId}`);
        const frames = resolution.frames.map(item => item.id === instanceId ? { ...item, parentFrameId }
            : item.id === reactionFrameId ? { ...item, status: 'running' as const, blockedBy: undefined, suspendedByFrameId: undefined,
                metadata: { ...item.metadata, actionBodyReleased: true } }
            : item);
        next = { ...next, sys: { ...next.sys, resolution: { ...resolution, frames, activeFrameId: reactionFrameId } } };
    } else if (event.type === SU_EVENTS.ACTION_RESOLUTION_READY) {
        const frame = state.sys.resolution?.frames.find(item => item.id === event.payload.instanceId);
        if (!frame || frame.kind !== ACTION_RESOLUTION_FRAME_KIND || frame.step !== 'body') {
            throw new Error(`行动事务不能进入最终归位阶段: ${event.payload.instanceId}`);
        }
        const work = frame.metadata?.actionWork;
        if (!Array.isArray(work) || work.length) throw new Error(`行动事务仍有登记的待续工作: ${frame.id}`);
        const blocker = findActionResolutionBlocker(state, frame.id);
        if (blocker) throw new Error(`行动事务仍有未完成工作: ${blocker}`);
        const parentBody = findPendingAncestorBody(state, frame.id);
        if (parentBody) throw new Error(`父行动正文尚未结束: ${parentBody}`);
        next = updateResolutionFrame(next, frame.id, item => ({ ...item, step: 'finalize' }));
    } else if (event.type === SU_EVENTS.ACTION_RESOLUTION_FINALIZED) {
        const frame = next.sys.resolution?.frames.find(item => item.id === event.payload.instanceId);
        if (!frame && state.core.resolvingActions?.some(item => item.instanceId === event.payload.instanceId)) {
            throw new Error(`结算中的行动缺少事务帧: ${event.payload.instanceId}`);
        }
        if (frame && frame.kind !== ACTION_RESOLUTION_FRAME_KIND) {
            throw new Error(`行动事务帧类型不匹配: ${frame.id}`);
        }
        if (frame?.kind === ACTION_RESOLUTION_FRAME_KIND) {
            if (frame.step !== 'finalize') {
                throw new Error(`行动事务尚未进入最终归位阶段: ${frame.id}`);
            }
            if (!Array.isArray(frame.metadata?.actionWork) || frame.metadata.actionWork.length) {
                throw new Error(`行动事务仍有登记的待续工作: ${frame.id}`);
            }
            const blocker = findActionResolutionBlocker(state, frame.id);
            if (blocker) throw new Error(`行动事务仍有未完成工作: ${blocker}`);
            const parentBody = findPendingAncestorBody(state, frame.id);
            if (parentBody) throw new Error(`父行动正文尚未结束: ${parentBody}`);
            next = completeResolutionFrame(next, frame.id);
        }
    }
    return next;
}
