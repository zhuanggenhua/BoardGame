import type { MatchState, PlayerId, RandomFn } from '../../../engine/types';
import { createSimpleChoice, queueInteraction, resolveInteraction } from '../../../engine/systems/InteractionSystem';
import { completeResolutionFrame, getResolutionFrameById, pushResolutionFrame, updateResolutionFrame } from '../../../engine/systems/resolutionStack';
import { registerInteractionHandler } from './abilityInteractionHandlers';
import { requireOnPlay, resolveOnPlay, resolveSpecial } from './abilityRegistry';
import type { AbilityContext } from './abilityRegistry';
import { buildActionPlayedEvent } from './actionPlayEvent';
import { buildSemanticOngoingAttachEvents } from './abilityHelpers';
import { buildActivationPlayedThisTurnMetadata } from './activationMetadata';
import { getBaseDef, getCardDef } from '../data/cards';
import { getSmashUpReactionWindowContext } from './reactionWindowState';
import type {
    ActionCardDef,
    ActiveDuel,
    FusionCardDef,
    MinionCardDef,
    MinionPlayedEvent,
    SmashUpCore,
    SmashUpEvent,
} from './types';
import { getCurrentPlayerId, SU_EVENTS } from './types';
import { getActionLikeResponseWindowTiming } from './utils';
import { actionInteractionIds, markActionEffectEvents, markActionEffectResult, markActionResolutionEvents } from './actionEffectProvenance';
import { beginActionResolutionFrame } from './actionResolutionFrame';
import { appendAbilityRuntimeContinuationProgram, appendAbilityRuntimeDeferredProgram, createAbilityRuntimeContinuation, createEffectProgram } from './abilityRuntime';

const ACTION_COUNTER_CHOOSE_SOURCE_ID = 'smashup_action_counter_choose';
const ACTION_COUNTER_WIL_BASE_SOURCE_ID = 'smashup_action_counter_wil_base';
const ACTION_COUNTER_CONTINUE_SOURCE_ID = 'smashup_action_counter_continue';

/** 运行时链结束时关闭续接；没有子事务和外层后续事件时同时结束正文。 */
const actionRuntimeCompletedProgram = createEffectProgram<{
    actionResolutionInstanceId: string;
    actionResolutionRuntimeWorkId: string;
    actionResolutionWorkTimestamp: number;
    actionResolutionMayCompleteBody: boolean;
    matchState?: MatchState<SmashUpCore>;
}, SmashUpCore, SmashUpEvent>((context) => {
    const hasChild = context.matchState?.sys.resolution?.frames.some(
        frame => frame.parentFrameId === context.actionResolutionInstanceId,
    ) || context.matchState?.core.resolvingActions?.some(
        entry => entry.parentInstanceId === context.actionResolutionInstanceId,
    );
    const bodyComplete = context.actionResolutionMayCompleteBody && !!context.matchState && !hasChild;
    const awaitChildren = context.actionResolutionMayCompleteBody && !!context.matchState && !!hasChild;
    return { events: [{
        type: SU_EVENTS.ACTION_RESOLUTION_WORK_UPDATED,
        payload: { instanceId: context.actionResolutionInstanceId,
            opened: awaitChildren ? [{ id: 'runtime:children', kind: 'child-body' }] : [],
            completed: [context.actionResolutionRuntimeWorkId, ...(bodyComplete ? ['body'] : [])] },
        timestamp: context.actionResolutionWorkTimestamp,
    }] };
}, { stableId: 'smashup:action-runtime-work-completed:v1' });

const synchronousActionBodyCompletedProgram = createEffectProgram<{
    actionResolutionInstanceId: string;
    actionResolutionWorkTimestamp: number;
}, SmashUpCore, SmashUpEvent>((context) => ({
    events: [{
        type: SU_EVENTS.ACTION_RESOLUTION_WORK_UPDATED,
        payload: { instanceId: context.actionResolutionInstanceId, opened: [], completed: ['body'] },
        timestamp: context.actionResolutionWorkTimestamp,
    }],
}), { stableId: 'smashup:synchronous-action-body-completed:v1' });

/** 出牌正文已经明确结束时，在本批领域事件提交后记录完成事实。 */
export function createSynchronousActionBodyCompletionEvent(instanceId: string, now: number): SmashUpEvent {
    return createAbilityRuntimeContinuation({
        actionResolutionInstanceId: instanceId, actionResolutionWorkTimestamp: now,
    }, synchronousActionBodyCompletedProgram).createEvent(now);
}

type ActionCounterCardType = 'action' | 'minion';

type RegisteredActionCounter = {
    defId: string;
    cardType: ActionCounterCardType;
};

type PendingActionResolutionKind = 'normal' | 'counter_target_action' | 'hand_special';

export type PendingActionResolution = {
    actionInstanceId: string;
    playerId: PlayerId;
    cardUid: string;
    defId: string;
    ownerId: PlayerId;
    actionPlayOrdinal: number;
    destinationOverride?: 'hand' | 'deckBottom';
    targetBaseIndex?: number;
    targetMinionUid?: string;
    sourceBaseIndex?: number;
    duel?: ActiveDuel;
    skipActionBody?: boolean;
    /** 复制行动能力时，正文来源与实际出牌实体可以不同。 */
    bodyDefId?: string;
    fromDiscard?: boolean;
    fromDeck?: boolean;
    fromStored?: boolean;
    fromBuried?: boolean;
    /** 简易武器限定的附着行动：本回合结束时摧毁已打出的附着牌。 */
    destroyAttachedActionAtTurnEnd?: boolean;
    /** 特殊来源赋予附着牌的规则信息，随事务序列化。 */
    attachMetadata?: Record<string, unknown>;
    nextResponderOffset: number;
    resolutionKind: PendingActionResolutionKind;
    cancelTargetActionInstanceId?: string;
    cancelTargetCardUid?: string;
    cancelTargetDefId?: string;
    cancelTargetOwnerId?: PlayerId;
    afterResolutionEvents?: SmashUpEvent[];
    /** 行动被反制后，仍须完成的外层规则效果。 */
    onCounteredEvents?: SmashUpEvent[];
};

export const ACTION_COUNTER_FRAME_KIND = 'smashup-action-counter';

type ActionCounterFrameContext = { frameId: string };

type ActionCounterChoiceValue = {
    pass?: boolean;
    cardUid?: string;
    defId?: string;
    cardType?: ActionCounterCardType;
};

type ActionCounterWilBaseChoice = {
    baseIndex?: number;
};

const registeredActionCounters = new Map<string, RegisteredActionCounter>();

export function registerActionCounter(defId: string, config: { cardType: ActionCounterCardType }): void {
    registeredActionCounters.set(defId, { defId, cardType: config.cardType });
}

export function getRegisteredActionCounter(defId: string): RegisteredActionCounter | undefined {
    return registeredActionCounters.get(defId);
}

export function buildPendingActionInstanceId(cardUid: string, playerId: PlayerId, now: number): string {
    return `${cardUid}:${playerId}:${now}`;
}

export function createPendingActionResolution(params: {
    playerId: PlayerId;
    cardUid: string;
    defId: string;
    ownerId: PlayerId;
    actionPlayOrdinal: number;
    destinationOverride?: 'hand' | 'deckBottom';
    targetBaseIndex?: number;
    targetMinionUid?: string;
    sourceBaseIndex?: number;
    duel?: ActiveDuel;
    skipActionBody?: boolean;
    bodyDefId?: string;
    fromDiscard?: boolean;
    fromDeck?: boolean;
    fromStored?: boolean;
    fromBuried?: boolean;
    destroyAttachedActionAtTurnEnd?: boolean;
    attachMetadata?: Record<string, unknown>;
    now: number;
    resolutionKind?: PendingActionResolutionKind;
    cancelTarget?: PendingActionResolution;
    afterResolutionEvents?: SmashUpEvent[];
    onCounteredEvents?: SmashUpEvent[];
}): PendingActionResolution {
    return {
        actionInstanceId: buildPendingActionInstanceId(params.cardUid, params.playerId, params.now),
        playerId: params.playerId,
        cardUid: params.cardUid,
        defId: params.defId,
        ownerId: params.ownerId,
        actionPlayOrdinal: params.actionPlayOrdinal,
        ...(params.destinationOverride ? { destinationOverride: params.destinationOverride } : {}),
        ...(params.targetBaseIndex !== undefined ? { targetBaseIndex: params.targetBaseIndex } : {}),
        ...(params.targetMinionUid ? { targetMinionUid: params.targetMinionUid } : {}),
        ...(params.sourceBaseIndex !== undefined ? { sourceBaseIndex: params.sourceBaseIndex } : {}),
        ...(params.duel ? { duel: params.duel } : {}),
        ...(params.skipActionBody ? { skipActionBody: true } : {}),
        ...(params.bodyDefId ? { bodyDefId: params.bodyDefId } : {}),
        ...(params.fromDiscard ? { fromDiscard: true } : {}),
        ...(params.fromDeck ? { fromDeck: true } : {}),
        ...(params.fromStored ? { fromStored: true } : {}),
        ...(params.fromBuried ? { fromBuried: true } : {}),
        ...(params.destroyAttachedActionAtTurnEnd ? { destroyAttachedActionAtTurnEnd: true } : {}),
        ...(params.attachMetadata ? { attachMetadata: params.attachMetadata } : {}),
        nextResponderOffset: 0,
        resolutionKind: params.resolutionKind ?? 'normal',
        ...(params.cancelTarget
            ? {
                cancelTargetActionInstanceId: params.cancelTarget.actionInstanceId,
                cancelTargetCardUid: params.cancelTarget.cardUid,
                cancelTargetDefId: params.cancelTarget.defId,
                cancelTargetOwnerId: params.cancelTarget.ownerId,
            }
            : {}),
        ...(params.afterResolutionEvents?.length
            ? { afterResolutionEvents: params.afterResolutionEvents }
            : {}),
        ...(params.onCounteredEvents?.length ? { onCounteredEvents: params.onCounteredEvents } : {}),
    };
}

/** 等出牌事实提交后再运行正文，使正文看到原牌已经离开来源牌区。 */
const deferredActionBodyProgram = createEffectProgram<{
    matchState?: MatchState<SmashUpCore>;
    random?: RandomFn;
    pending: PendingActionResolution;
    now: number;
}, SmashUpCore, SmashUpEvent>(context => {
    if (!context.matchState || !context.random) throw new Error('行动正文续接缺少局面或随机源');
    const resolved = resolvePendingActionExecution(context.matchState, context.pending, context.random, context.now);
    return { matchState: resolved.state, events: resolved.events };
}, { stableId: 'smashup:deferred-action-body:v1' });

export function deferPendingActionExecution(state: MatchState<SmashUpCore>, pending: PendingActionResolution,
    random: RandomFn, now: number) {
    return createAbilityRuntimeContinuation({ matchState: state, pending, random, now }, deferredActionBodyProgram);
}

type ActionCounterPromptPlan = {
    responderId: PlayerId;
    nextOffset: number;
    options: Array<{
        cardUid: string;
        defId: string;
        ownerId: PlayerId;
        cardType: ActionCounterCardType;
        label: string;
    }>;
};

function getActionCounterResponderOrder(core: SmashUpCore): PlayerId[] {
    const currentPlayerId = getCurrentPlayerId(core);
    const startIndex = core.turnOrder.indexOf(currentPlayerId);
    if (startIndex < 0) {
        return core.turnOrder.filter((playerId) => !!core.players[playerId]);
    }
    return core.turnOrder
        .map((_pid, offset) => core.turnOrder[(startIndex + offset) % core.turnOrder.length])
        .filter((playerId) => !!core.players[playerId]);
}

function buildActionCounterPlan(
    core: SmashUpCore,
    pending: PendingActionResolution,
): ActionCounterPromptPlan | null {
    const responderOrder = getActionCounterResponderOrder(core);
    for (let offset = pending.nextResponderOffset; offset < responderOrder.length; offset += 1) {
        const responderId = responderOrder[offset];
        if (responderId === pending.playerId) continue;
        const hand = core.players[responderId]?.hand ?? [];
        const options = hand.flatMap((card) => {
            const registered = getRegisteredActionCounter(card.defId);
            if (!registered) return [];
            const cardName = getCardDef(card.defId)?.name ?? card.defId;
            return [{
                cardUid: card.uid,
                defId: card.defId,
                ownerId: card.owner,
                cardType: registered.cardType,
                label: cardName,
            }];
        });
        if (options.length === 0) continue;
        return {
            responderId,
            nextOffset: offset + 1,
            options,
        };
    }
    return null;
}

function getActionCounterFrameId(interactionData: Record<string, unknown> | undefined): string | undefined {
    return (interactionData?.continuationContext as ActionCounterFrameContext | undefined)?.frameId;
}

/** 旧线上对局可能仍停在迁移前的反制交互；恢复时一次性迁入结算帧。 */
function resolveCounterFrameContext(
    state: MatchState<SmashUpCore>,
    interactionData: Record<string, unknown> | undefined,
): { state: MatchState<SmashUpCore>; frameId: string } {
    const frameId = getActionCounterFrameId(interactionData);
    if (frameId) return { state, frameId };
    const legacy = (interactionData?.continuationContext as { stack?: PendingActionResolution[] } | undefined)?.stack;
    if (!Array.isArray(legacy) || legacy.length === 0) throw new Error('行动反制交互缺少结算帧');
    let next = state;
    for (const pending of legacy) {
        if (!pending?.actionInstanceId || !pending.cardUid || !pending.playerId) {
            throw new Error('旧行动反制快照缺少行动实例');
        }
        // 部分过渡期快照已有结算中牌区，但仍把反制栈保存在交互中。
        // 恢复窗口之前先恢复真实存在的行动帧，不为旧弃牌状态凭空补牌。
        const actionFrameId = `${pending.actionInstanceId}:${pending.actionPlayOrdinal}`;
        if (next.core.resolvingActions?.some(entry => entry.instanceId === actionFrameId)
            && !getResolutionFrameById(next, actionFrameId)) {
            next = beginActionResolutionFrame(next, pending);
        }
        next = pushCounterFrame(next, pending);
    }
    return { state: next, frameId: `smashup:action-counter:${legacy[legacy.length - 1].actionInstanceId}` };
}

function getFramePending(state: MatchState<SmashUpCore>, frameId: string): PendingActionResolution | undefined {
    const frame = getResolutionFrameById(state, frameId);
    return frame?.kind === ACTION_COUNTER_FRAME_KIND
        ? frame.metadata?.pending as PendingActionResolution | undefined : undefined;
}

/** 沿事务树按行动实例找反制目标；行动事务帧可能位于两个响应窗口之间。 */
export function findCounterTargetFrameId(
    state: MatchState<SmashUpCore>, frameId: string, targetInstanceId: string,
): string | undefined {
    let cursor = getResolutionFrameById(state, frameId)?.parentFrameId;
    const visited = new Set<string>();
    while (cursor) {
        if (visited.has(cursor)) throw new Error(`行动反制结算帧存在循环: ${cursor}`);
        visited.add(cursor);
        const frame = getResolutionFrameById(state, cursor);
        if (!frame) throw new Error(`行动反制结算帧的父帧不存在: ${cursor}`);
        if (getFramePending(state, cursor)?.actionInstanceId === targetInstanceId) return cursor;
        cursor = frame.parentFrameId;
    }
    return undefined;
}

function pushCounterFrame(state: MatchState<SmashUpCore>, pending: PendingActionResolution): MatchState<SmashUpCore> {
    return pushResolutionFrame(state, {
        id: `smashup:action-counter:${pending.actionInstanceId}`,
        kind: ACTION_COUNTER_FRAME_KIND,
        ownerGame: 'smashup', ownerSystem: 'smashup-event-system',
        ordering: 'nested-body', status: 'running', metadata: { pending },
    });
}

/** 持久化实际打开的窗口，供权威事件流恢复；pending 只允许留在服务端。 */
export function captureActionCounterWindowOpened(
    state: MatchState<SmashUpCore>, actionInstanceId: string, now: number,
): SmashUpEvent | undefined {
    const frame = state.sys.resolution?.frames.find(item => item.kind === ACTION_COUNTER_FRAME_KIND
        && item.parentFrameId === actionInstanceId);
    const pending = frame?.metadata?.pending as PendingActionResolution | undefined;
    if (!frame || !pending) return undefined;
    return { type: SU_EVENTS.ACTION_COUNTER_WINDOW_OPENED,
        payload: { frameId: frame.id, actionInstanceId, pending: structuredClone(pending) }, timestamp: now };
}

/** 事件回放缺少窗口时，按真实可响应者重建窗口及交互。 */
export function restoreActionCounterWindowFromReplay(
    state: MatchState<SmashUpCore>, frameId: string, actionInstanceId: string, rawPending: unknown, now: number,
): MatchState<SmashUpCore> {
    const pending = rawPending as PendingActionResolution | undefined;
    if (!pending || `${pending.actionInstanceId}:${pending.actionPlayOrdinal}` !== actionInstanceId
        || frameId !== `smashup:action-counter:${pending.actionInstanceId}`) {
        throw new Error(`行动反制窗口事实无效: ${frameId}`);
    }
    const existing = getResolutionFrameById(state, frameId);
    if (existing) {
        if (existing.kind !== ACTION_COUNTER_FRAME_KIND || existing.parentFrameId !== actionInstanceId) {
            throw new Error(`行动反制窗口事实与事务不匹配: ${frameId}`);
        }
        return state;
    }
    if (state.sys.resolution?.activeFrameId !== actionInstanceId) {
        throw new Error(`行动反制窗口缺少活动行动事务: ${actionInstanceId}`);
    }
    const actionFrame = getResolutionFrameById(state, actionInstanceId);
    const currentData = state.sys.interaction?.current?.data as { continuationContext?: { frameId?: string } } | undefined;
    // 子反制牌的打出事实证明父窗口的当前选择已被响应；纯领域回放不执行 SYS 交互事件。
    const priorResolved = actionFrame?.parentFrameId && currentData?.continuationContext?.frameId === actionFrame.parentFrameId
        ? resolveInteraction(state) : state;
    const framed = pushCounterFrame(priorResolved, pending);
    return queueActionCounterPrompt(framed, frameId, now);
}

function advanceCounterFrame(state: MatchState<SmashUpCore>, frameId: string): MatchState<SmashUpCore> {
    const pending = getFramePending(state, frameId);
    if (!pending) throw new Error(`行动反制结算帧不存在: ${frameId}`);
    const plan = buildActionCounterPlan(state.core, pending);
    if (!plan) return state;
    return updateResolutionFrame(state, frameId, frame => ({
        ...frame, metadata: { ...frame.metadata, pending: { ...pending, nextResponderOffset: plan.nextOffset } },
    }));
}

/** 对权威事件回放恢复一次让过；实时状态已推进时保持幂等。 */
export function restoreActionCounterPassFromReplay(
    state: MatchState<SmashUpCore>, frameId: string, playerId: PlayerId, nextOffset: number, now: number,
): MatchState<SmashUpCore> {
    const pending = getFramePending(state, frameId);
    if (!pending) return state; // 实时处理可能已在同一命令中关闭窗口。
    if (pending.nextResponderOffset === nextOffset) return state;
    const plan = buildActionCounterPlan(state.core, pending);
    if (!plan || plan.responderId !== playerId || plan.nextOffset !== nextOffset) {
        throw new Error(`行动反制让过事实与窗口不匹配: ${frameId}`);
    }
    const advanced = advanceCounterFrame(state, frameId);
    const currentData = advanced.sys.interaction?.current?.data as { continuationContext?: { frameId?: string } } | undefined;
    const cleared = currentData?.continuationContext?.frameId === frameId ? resolveInteraction(advanced) : advanced;
    return queueActionCounterPrompt(cleared, frameId, now);
}

/** 随从反制选择尚未落牌，回放时恢复仅响应者可见的基地选择。 */
export function restoreCounterMinionSelectionFromReplay(
    state: MatchState<SmashUpCore>, frameId: string, playerId: PlayerId,
    cardUid: string, defId: string, nextOffset: number, now: number,
): MatchState<SmashUpCore> {
    const pending = getFramePending(state, frameId);
    if (!pending) throw new Error(`行动反制随从选择缺少窗口: ${frameId}`);
    if (pending.nextResponderOffset === nextOffset) return state;
    const plan = buildActionCounterPlan(state.core, pending);
    const option = plan?.options.find(item => item.cardType === 'minion' && item.cardUid === cardUid && item.defId === defId);
    if (!plan || plan.responderId !== playerId || plan.nextOffset !== nextOffset || !option) {
        throw new Error(`行动反制随从选择事实与窗口不匹配: ${frameId}`);
    }
    const advanced = advanceCounterFrame(state, frameId);
    const currentData = advanced.sys.interaction?.current?.data as { continuationContext?: { frameId?: string } } | undefined;
    const cleared = currentData?.continuationContext?.frameId === frameId ? resolveInteraction(advanced) : advanced;
    return queueWilBasePrompt(cleared, frameId, playerId, cardUid, defId, option.ownerId, now);
}

function completeCounterFrame(state: MatchState<SmashUpCore>, frameId: string): MatchState<SmashUpCore> {
    const child = state.sys.resolution?.frames.find(frame => frame.parentFrameId === frameId);
    if (child) throw new Error(`行动反制帧 ${frameId} 仍有未完成子帧 ${child.id}`);
    return completeResolutionFrame(state, frameId);
}

function counterWindowClosedEvent(frameId: string, pending: PendingActionResolution, now: number): SmashUpEvent {
    return { type: SU_EVENTS.ACTION_COUNTER_WINDOW_CLOSED,
        payload: { frameId, actionInstanceId: `${pending.actionInstanceId}:${pending.actionPlayOrdinal}` }, timestamp: now };
}

function queueActionCounterPrompt(
    state: MatchState<SmashUpCore>,
    frameId: string,
    now: number,
): MatchState<SmashUpCore> {
    const top = getFramePending(state, frameId);
    if (!top) throw new Error(`行动反制结算帧不存在: ${frameId}`);
    const promptPlan = buildActionCounterPlan(state.core, top);
    if (!promptPlan) return state;

    const actionName = getCardDef(top.defId)?.name ?? top.defId;
    const interaction = createSimpleChoice<ActionCounterChoiceValue>(
        `smashup_action_counter_${top.actionInstanceId}_${promptPlan.responderId}_${now}`,
        promptPlan.responderId,
        `${actionName} 即将生效：你可以响应并使其无效`,
        [
            ...promptPlan.options.map((option, index) => ({
                id: `counter-${index}`,
                label: option.label,
                value: {
                    cardUid: option.cardUid,
                    defId: option.defId,
                    cardType: option.cardType,
                },
                displayMode: 'card' as const,
            })),
            {
                id: 'pass',
                label: '让过',
                labelKey: 'ui.me_first_pass',
                value: { pass: true },
                displayMode: 'button' as const,
            },
        ],
        {
            sourceId: ACTION_COUNTER_CHOOSE_SOURCE_ID,
            targetType: 'generic',
            autoResolveIfSingle: false,
            responseValidationMode: 'live',
        },
    );
    interaction.data.continuationContext = { frameId };
    interaction.data.optionsGenerator = (latestState) => {
        const latestTop = getFramePending(latestState as MatchState<SmashUpCore>, frameId);
        if (!latestTop) {
            return [{
                id: 'pass',
                label: '让过',
                labelKey: 'ui.me_first_pass',
                value: { pass: true },
                displayMode: 'button' as const,
            }];
        }
        const latestPlan = buildActionCounterPlan(latestState.core as SmashUpCore, latestTop);
        if (!latestPlan || latestPlan.responderId !== promptPlan.responderId) {
            return [{
                id: 'pass',
                label: '让过',
                labelKey: 'ui.me_first_pass',
                value: { pass: true },
                displayMode: 'button' as const,
            }];
        }
        return [
            ...latestPlan.options.map((option, index) => ({
                id: `counter-${index}`,
                label: option.label,
                value: {
                    cardUid: option.cardUid,
                    defId: option.defId,
                    cardType: option.cardType,
                },
                displayMode: 'card' as const,
            })),
            {
                id: 'pass',
                label: '让过',
                labelKey: 'ui.me_first_pass',
                value: { pass: true },
                displayMode: 'button' as const,
            },
        ];
    };
    return queueInteraction(state, interaction);
}

function queueActionCounterContinuePrompt(
    state: MatchState<SmashUpCore>,
    frameId: string,
    now: number,
): MatchState<SmashUpCore> {
    const interaction = createSimpleChoice<{ continue?: boolean }>(
        `smashup_action_counter_continue_${now}_${frameId}`,
        getCurrentPlayerId(state.core),
        '继续结算行动响应链',
        [{
            id: 'continue',
            label: '继续',
            labelKey: 'ui.continue',
            value: { continue: true },
            displayMode: 'button',
        }],
        {
            sourceId: ACTION_COUNTER_CONTINUE_SOURCE_ID,
            targetType: 'button',
            autoResolveIfSingle: true,
            titleKey: 'ui.action_counter_continue_title',
        },
    );
    interaction.data.continuationContext = { frameId };
    return queueInteraction(state, interaction);
}

const resumeCounterAfterWindowResolution = createEffectProgram<{
    matchState?: MatchState<SmashUpCore>; counterFrameId: string; now: number;
}, SmashUpCore, SmashUpEvent>((context) => {
    if (!context.matchState || !getFramePending(context.matchState, context.counterFrameId)) {
        throw new Error(`行动反制恢复窗口不存在: ${context.counterFrameId}`);
    }
    return { events: [], matchState: queueActionCounterContinuePrompt(context.matchState, context.counterFrameId, context.now) };
}, { stableId: 'smashup:resume-counter-after-window-resolution:v1' });

function queueWilBasePrompt(
    state: MatchState<SmashUpCore>,
    frameId: string,
    playerId: PlayerId,
    cardUid: string,
    defId: string,
    ownerId: PlayerId,
    now: number,
): MatchState<SmashUpCore> {
    const options = state.core.bases.map((base, baseIndex) => ({
        id: `base-${baseIndex}`,
        label: getBaseDef(base.defId)?.name ?? `基地 ${baseIndex + 1}`,
        value: { baseIndex },
        displayMode: 'button' as const,
    }));
    const interaction = createSimpleChoice<ActionCounterWilBaseChoice>(
        `smashup_action_counter_wil_base_${cardUid}_${now}`,
        playerId,
        '维尔：选择要打出的基地',
        options,
        {
            sourceId: ACTION_COUNTER_WIL_BASE_SOURCE_ID,
            targetType: 'base',
            autoResolveIfSingle: false,
            displayCard: { defId, cardUid },
            titleKey: 'ui.action_counter_wil_base_title',
        },
    );
    interaction.data.continuationContext = {
        frameId,
        playerId,
        cardUid,
        defId,
        ownerId,
    };
    interaction.data.optionsGenerator = (latestState) => (latestState.core as SmashUpCore).bases.map((base, baseIndex) => ({
        id: `base-${baseIndex}`,
        label: getBaseDef(base.defId)?.name ?? `基地 ${baseIndex + 1}`,
        value: { baseIndex },
        displayMode: 'button' as const,
    }));
    return queueInteraction(state, interaction);
}

function buildActionCounteredEvent(
    pending: Pick<PendingActionResolution, 'playerId' | 'cardUid' | 'defId' | 'ownerId' | 'actionInstanceId' | 'actionPlayOrdinal'>,
    counteredByPlayerId: PlayerId,
    counteredByDefId: string,
    now: number,
): SmashUpEvent {
    return {
        type: SU_EVENTS.ACTION_COUNTERED,
        payload: {
            actionResolutionInstanceId: `${pending.actionInstanceId}:${pending.actionPlayOrdinal}`,
            playerId: pending.playerId,
            cardUid: pending.cardUid,
            defId: pending.defId,
            ownerId: pending.ownerId,
            counteredByPlayerId,
            counteredByDefId,
            reason: 'action_counter',
        },
        timestamp: now,
    } as SmashUpEvent;
}

function finishCounterFrames(state: MatchState<SmashUpCore>, frameId: string, cancelParent: boolean): { state: MatchState<SmashUpCore>; parentId?: string } {
    const frame = getResolutionFrameById(state, frameId);
    if (!frame || frame.kind !== ACTION_COUNTER_FRAME_KIND) throw new Error(`行动反制结算帧不存在: ${frameId}`);
    const pending = getFramePending(state, frameId);
    const targetFrameId = cancelParent && pending?.cancelTargetActionInstanceId
        ? findCounterTargetFrameId(state, frameId, pending.cancelTargetActionInstanceId) : undefined;
    if (cancelParent && !targetFrameId) throw new Error(`行动反制找不到目标事务: ${frameId}`);
    let parentId = frame.parentFrameId;
    let next = completeCounterFrame(state, frameId);
    if (targetFrameId) {
        const parent = getResolutionFrameById(next, targetFrameId);
        if (!parent || parent.kind !== ACTION_COUNTER_FRAME_KIND) throw new Error(`被反制行动的结算帧不存在: ${targetFrameId}`);
        parentId = parent.parentFrameId;
        next = completeCounterFrame(next, parent.id);
    }
    const remaining = parentId ? getFramePending(next, parentId) : undefined;
    if (!remaining) return { state: next };
    next = updateResolutionFrame(next, parentId!, frame => ({
        ...frame, metadata: { ...frame.metadata, pending: { ...remaining, nextResponderOffset: 0 } },
    }));
    return { state: next, parentId };
}

export function maybeQueueActionCounterWindow(
    state: MatchState<SmashUpCore>,
    pending: PendingActionResolution,
    now: number,
): MatchState<SmashUpCore> | undefined {
    const plan = buildActionCounterPlan(state.core, pending);
    if (!plan) return undefined;
    const actionFrameId = `${pending.actionInstanceId}:${pending.actionPlayOrdinal}`;
    const actionState = getResolutionFrameById(state, actionFrameId)
        ? state : beginActionResolutionFrame(state, pending);
    const framed = pushCounterFrame(actionState, pending);
    return queueActionCounterPrompt(framed, `smashup:action-counter:${pending.actionInstanceId}`, now);
}

export function resolvePendingActionExecution(
    state: MatchState<SmashUpCore>,
    pending: PendingActionResolution,
    random: RandomFn,
    now: number,
): { state: MatchState<SmashUpCore>; events: SmashUpEvent[] } {
    const def = getCardDef(pending.defId) as ActionCardDef | FusionCardDef | undefined;
    if (!def) return { state, events: [] };

    const instanceId = `${pending.actionInstanceId}:${pending.actionPlayOrdinal}`;
    const alreadyPlayed = state.core.resolvingActions?.some(entry => entry.instanceId === instanceId);
    const sourcePlayer = state.core.players[pending.playerId];
    const stillInSource = sourcePlayer?.hand.some(card => card.uid === pending.cardUid)
        || (pending.fromDeck && sourcePlayer?.deck.some(card => card.uid === pending.cardUid))
        || (pending.fromDiscard && sourcePlayer?.discard.some(card => card.uid === pending.cardUid))
        || (pending.fromStored && sourcePlayer?.storedCards?.some(card => card.uid === pending.cardUid))
        || (pending.fromBuried && state.core.bases.some(base => base.buriedCards?.some(card => card.uid === pending.cardUid)));
    if (!alreadyPlayed && stillInSource) {
        return { state, events: [deferPendingActionExecution(state, pending, random, now).createEvent(now)] };
    }

    const events: SmashUpEvent[] = [];
    let updatedState = state;
    const reactionWindow = getSmashUpReactionWindowContext(state);
    const targetBaseIndex = pending.targetBaseIndex ?? pending.sourceBaseIndex ?? reactionWindow?.sourceBaseIndex ?? 0;
    const appendAfterResolutionEvents = () => {
        if (pending.afterResolutionEvents?.length) {
            events.push(...pending.afterResolutionEvents);
        }
    };

    const runActionExecutor = (
        executor: ReturnType<typeof resolveOnPlay> | ReturnType<typeof resolveSpecial>,
        baseIndex: number,
        bodyDefId = pending.defId,
    ) => {
        if (!executor) return;
        const ctx: AbilityContext = {
            state: updatedState.core,
            matchState: updatedState,
            playerId: pending.playerId,
            cardUid: pending.cardUid,
            defId: bodyDefId,
            actionPlayOrdinal: pending.actionPlayOrdinal,
            destinationOverride: pending.destinationOverride,
            baseIndex,
            targetBaseIndex: pending.targetBaseIndex,
            targetMinionUid: pending.targetMinionUid,
            handSizeAfterPlay: updatedState.core.players[pending.playerId]?.hand.length ?? 0,
            fromDiscard: pending.fromDiscard === true,
            fromDeck: pending.fromDeck === true,
            fromStored: pending.fromStored === true,
            fromBuried: pending.fromBuried === true,
            duel: pending.duel,
            random,
            now,
        };
        const beforeIds = actionInteractionIds(updatedState);
        const instanceId = `${pending.actionInstanceId}:${pending.actionPlayOrdinal}`;
        const beforeChildren = new Set((updatedState.sys.resolution?.frames ?? [])
            .filter(frame => frame.parentFrameId === instanceId).map(frame => frame.id));
        const result = executor(ctx);
        let resultState = result.matchState ?? updatedState;
        let resultEvents = pending.resolutionKind === 'hand_special'
            ? result.events.filter(event => event.type !== SU_EVENTS.ACTION_PLAYED || event.payload.cardUid !== pending.cardUid)
            : result.events;
        if ((result.deferredContinuation || (result.suspended && result.continuationId))
            && getResolutionFrameById(resultState, instanceId)) {
            // 事务内唯一；不把可能包含私密交互来源的 continuationId 写入公开事件。
            const workId = 'runtime:body';
            const augmentContext = (value: unknown) => ({
                    ...(value && typeof value === 'object' ? value : {}),
                    actionResolutionInstanceId: instanceId,
                    actionResolutionRuntimeWorkId: workId,
                    actionResolutionWorkTimestamp: now,
                    actionResolutionMayCompleteBody: !pending.afterResolutionEvents?.length,
                });
            if (result.deferredContinuation) {
                resultEvents = appendAbilityRuntimeDeferredProgram(resultEvents, actionRuntimeCompletedProgram, augmentContext);
            } else {
                const withCompletion = appendAbilityRuntimeContinuationProgram(resultState, result.continuationId!, actionRuntimeCompletedProgram, { augmentContext, requiresMatchState: true });
                if (withCompletion === resultState) throw new Error(`行动正文续接不存在: ${result.continuationId}`);
                resultState = withCompletion;
            }
            events.push({ type: SU_EVENTS.ACTION_RESOLUTION_WORK_UPDATED,
                payload: { instanceId, opened: [{ id: workId, kind: 'continuation' }], completed: [] }, timestamp: now });
        } else if (!result.suspended && !result.deferredContinuation && !pending.afterResolutionEvents?.length
            && getResolutionFrameById(resultState, instanceId)
            && [...actionInteractionIds(resultState)].every(id => beforeIds.has(id))
            && !resultState.sys.resolution?.frames.some(frame => frame.parentFrameId === instanceId && !beforeChildren.has(frame.id))
            && resultState.sys.responseWindow?.current?.id === updatedState.sys.responseWindow?.current?.id
            && !resultEvents.some(event => event.type.startsWith('SYS_') || event.type === SU_EVENTS.ACTION_PLAYED
                || (event.type === SU_EVENTS.LIMIT_MODIFIED && event.payload.playTiming === 'immediate'))) {
            // 使用正式续接等待正文事件经过提交和后处理；不据全局空闲推断完成。
            resultEvents = [...resultEvents, createSynchronousActionBodyCompletionEvent(instanceId, now)];
        }
        const marked = markActionEffectResult(beforeIds, resultState, resultEvents, {
            instanceId: `${pending.actionInstanceId}:${pending.actionPlayOrdinal}`,
            playerId: pending.playerId,
            cardUid: pending.cardUid,
            defId: pending.defId,
        }, ctx.state);
        events.push(...marked.events);
        updatedState = marked.state;
    };

    if (pending.skipActionBody) {
        events.push(createSynchronousActionBodyCompletionEvent(`${pending.actionInstanceId}:${pending.actionPlayOrdinal}`, now));
        return { state: updatedState, events };
    }
    if (pending.bodyDefId) {
        const copied = getCardDef(pending.bodyDefId) as ActionCardDef | FusionCardDef | undefined;
        const subtype = copied?.type === 'fusion' ? copied.actionSubtype : copied?.subtype;
        const executor = subtype === 'ongoing'
            ? resolveOnPlay(pending.bodyDefId)
            : subtype === 'special'
                ? resolveSpecial(pending.bodyDefId) ?? requireOnPlay(pending.bodyDefId, '复制行动能力')
                : requireOnPlay(pending.bodyDefId, '复制行动能力');
        if (executor) runActionExecutor(executor, targetBaseIndex, pending.bodyDefId);
        else events.push(createSynchronousActionBodyCompletionEvent(`${pending.actionInstanceId}:${pending.actionPlayOrdinal}`, now));
        appendAfterResolutionEvents();
        return { state: updatedState, events };
    }
    if (pending.resolutionKind === 'hand_special') {
        runActionExecutor(resolveSpecial(pending.defId), pending.sourceBaseIndex ?? targetBaseIndex);
        appendAfterResolutionEvents();
        return { state: updatedState, events };
    }

    const subtype = def.type === 'fusion' ? def.actionSubtype : def.subtype;
    if (subtype === 'ongoing') {
        const attachMetadata = {
            ...(buildActivationPlayedThisTurnMetadata(pending.defId) ?? {}),
            ...(pending.attachMetadata ?? {}),
            ...(pending.destroyAttachedActionAtTurnEnd
                ? {
                    diyKillersImprovisedWeaponControllerId: pending.playerId,
                    diyKillersImprovisedWeaponTurnNumber: updatedState.core.turnNumber,
                }
                : {}),
        };
        const attachEvents = buildSemanticOngoingAttachEvents(updatedState, {
            cardUid: pending.cardUid,
            defId: pending.defId,
            ownerId: pending.ownerId,
            sourcePlayerId: pending.playerId,
            sourceKind: 'action',
            targetBaseIndex,
            targetMinionUid: pending.targetMinionUid,
            metadata: Object.keys(attachMetadata).length > 0 ? attachMetadata : undefined,
            onBlockedSourceDestination: 'discard',
            now,
        });
        events.push(...markActionEffectEvents(attachEvents, {
            instanceId: `${pending.actionInstanceId}:${pending.actionPlayOrdinal}`,
            playerId: pending.playerId,
            cardUid: pending.cardUid,
            defId: pending.defId,
        }, updatedState.core));
        const onPlay = resolveOnPlay(pending.defId);
        runActionExecutor(onPlay, targetBaseIndex);
        appendAfterResolutionEvents();
        if (!onPlay && !pending.afterResolutionEvents?.length
            && getResolutionFrameById(updatedState, `${pending.actionInstanceId}:${pending.actionPlayOrdinal}`)
            && !events.some(event => event.type.startsWith('SYS_') || event.type === SU_EVENTS.ACTION_PLAYED)) {
            // 无出牌正文的持续行动，附着事件提交之后才完成正文阶段。
            events.push(createSynchronousActionBodyCompletionEvent(`${pending.actionInstanceId}:${pending.actionPlayOrdinal}`, now));
        }
        return { state: updatedState, events };
    }

    if (subtype === 'special') {
        const instanceId = `${pending.actionInstanceId}:${pending.actionPlayOrdinal}`;
        const completeIfNoBodyExecuted = () => {
            if (!pending.afterResolutionEvents?.length
                && getResolutionFrameById(updatedState, instanceId)
                && !events.some(event => event.type.startsWith('SYS_'))) {
                events.push(createSynchronousActionBodyCompletionEvent(instanceId, now));
            }
        };
        const specialTiming = getActionLikeResponseWindowTiming(def);
        if (!specialTiming) {
            appendAfterResolutionEvents();
            completeIfNoBodyExecuted();
            return { state: updatedState, events };
        }
        if (
            reactionWindow
            && (
                (reactionWindow.windowType === 'meFirst' && specialTiming === 'beforeScoring')
                || (reactionWindow.windowType === 'afterScoring' && specialTiming === 'afterScoring')
            )
        ) {
            const limitGroup = def.type === 'fusion'
                ? def.actionSpecialLimitGroup
                : def.specialLimitGroup;
            if (limitGroup) {
                events.push({
                    type: SU_EVENTS.SPECIAL_LIMIT_USED,
                    payload: {
                        playerId: pending.playerId,
                        baseIndex: targetBaseIndex,
                        limitGroup,
                        abilityDefId: pending.defId,
                    },
                    timestamp: now,
                } as SmashUpEvent);
            }
        }
        let bodyExecutorRan = false;
        if (specialTiming === 'beforeScoring') {
            const executor = resolveSpecial(pending.defId) ?? resolveOnPlay(pending.defId);
            if (executor) {
                runActionExecutor(executor, targetBaseIndex);
                bodyExecutorRan = true;
            }
        } else if (specialTiming === 'afterScoring') {
            if (reactionWindow?.windowType === 'afterScoring') {
                const executor = resolveSpecial(pending.defId) ?? resolveOnPlay(pending.defId);
                if (executor) {
                    runActionExecutor(executor, targetBaseIndex);
                    bodyExecutorRan = true;
                }
            } else {
                events.push({
                    type: SU_EVENTS.SPECIAL_AFTER_SCORING_ARMED,
                    payload: {
                        sourceDefId: pending.defId,
                        playerId: pending.playerId,
                        baseIndex: targetBaseIndex,
                        cardUid: pending.cardUid,
                    },
                    timestamp: now,
                } as SmashUpEvent);
            }
        }
        appendAfterResolutionEvents();
        if (!bodyExecutorRan) {
            completeIfNoBodyExecuted();
        }
        return { state: updatedState, events };
    }

    runActionExecutor(resolveOnPlay(pending.defId), targetBaseIndex);
    appendAfterResolutionEvents();
    return { state: updatedState, events };
}

function resolveCounterStackWithLatestState(
    state: MatchState<SmashUpCore>,
    frameId: string,
    random: RandomFn,
    now: number,
): { state: MatchState<SmashUpCore>; events: SmashUpEvent[] } {
    const top = getFramePending(state, frameId);
    if (!top) throw new Error(`行动反制结算帧不存在: ${frameId}`);
    const plan = buildActionCounterPlan(state.core, top);
    if (plan) {
        return {
            state: queueActionCounterPrompt(state, frameId, now),
            events: [],
        };
    }

    if (top.resolutionKind === 'counter_target_action') {
        const targetFrameId = top.cancelTargetActionInstanceId
            ? findCounterTargetFrameId(state, frameId, top.cancelTargetActionInstanceId) : undefined;
        const targetPending = targetFrameId ? getFramePending(state, targetFrameId) : undefined;
        if (!targetPending) throw new Error(`行动反制找不到目标事务: ${top.cancelTargetActionInstanceId ?? frameId}`);
        const counterEvent = buildActionCounteredEvent(
            {
                playerId: targetPending.playerId,
                cardUid: top.cancelTargetCardUid ?? '',
                defId: top.cancelTargetDefId ?? '',
                ownerId: top.cancelTargetOwnerId ?? top.ownerId,
                actionInstanceId: targetPending.actionInstanceId,
                actionPlayOrdinal: targetPending.actionPlayOrdinal,
            },
            top.playerId,
            top.defId,
            now,
        );
        const counterActionId = `${top.actionInstanceId}:${top.actionPlayOrdinal}`;
        const targetActionId = `${targetPending.actionInstanceId}:${targetPending.actionPlayOrdinal}`;
        const counterAction = getResolutionFrameById(state, counterActionId);
        const targetAction = getResolutionFrameById(state, targetActionId);
        if (counterAction?.parentFrameId === targetFrameId && targetAction) {
            const ancestor = getResolutionFrameById(state, targetAction.parentFrameId);
            const nextEvents: SmashUpEvent[] = [{
                type: SU_EVENTS.ACTION_COUNTER_WINDOWS_RESOLVED,
                payload: { counterFrameId: frameId, targetCounterFrameId: targetFrameId!, counterActionId, targetActionId },
                timestamp: now,
            }, counterEvent, {
                type: SU_EVENTS.ACTION_RESOLUTION_WORK_UPDATED,
                payload: { instanceId: counterActionId, opened: [], completed: ['body'] }, timestamp: now,
            }, ...(targetPending.onCounteredEvents ?? [])];
            if (ancestor?.kind === ACTION_COUNTER_FRAME_KIND) {
                nextEvents.push(createAbilityRuntimeContinuation({
                    matchState: state, counterFrameId: ancestor.id, now,
                }, resumeCounterAfterWindowResolution).createEvent(now));
            }
            return { state, events: nextEvents };
        }
        const finished = finishCounterFrames(state, frameId, true);
        return {
            state: finished.parentId
                ? queueActionCounterContinuePrompt(finished.state, finished.parentId, now)
                : finished.state,
            events: [counterEvent, ...(targetPending?.onCounteredEvents ?? [])],
        };
    }

    const execution = resolvePendingActionExecution(completeCounterFrame(state, frameId), top, random, now);
    return { ...execution, events: [counterWindowClosedEvent(frameId, top, now), ...execution.events] };
}

function buildWilPlayedEvent(
    playerId: PlayerId,
    ownerId: PlayerId,
    cardUid: string,
    defId: string,
    baseIndex: number,
    core: SmashUpCore,
    now: number,
): SmashUpEvent {
    const def = getCardDef(defId) as MinionCardDef | undefined;
    return {
        type: SU_EVENTS.MINION_PLAYED,
        payload: {
            playerId,
            cardUid,
            defId,
            ownerId,
            baseIndex,
            baseDefId: core.bases[baseIndex]?.defId,
            power: def?.power ?? 0,
            consumesNormalLimit: false,
        },
        timestamp: now,
    } as MinionPlayedEvent;
}

export function registerActionCounterInteractionHandlers(): void {
    registerInteractionHandler(ACTION_COUNTER_CHOOSE_SOURCE_ID, (state, playerId, value, interactionData, _random, timestamp) => {
        const context = resolveCounterFrameContext(state, interactionData);
        const { frameId } = context;
        const top = getFramePending(context.state, frameId);
        if (!top) throw new Error(`行动反制结算帧不存在: ${frameId}`);
        const advancedState = advanceCounterFrame(context.state, frameId);
        const selected = value as ActionCounterChoiceValue | undefined;
        if (selected?.pass) {
            const result = resolveCounterStackWithLatestState(advancedState, frameId, _random, timestamp);
            const nextResponderOffset = getFramePending(advancedState, frameId)?.nextResponderOffset;
            if (nextResponderOffset === undefined) throw new Error(`行动反制让过缺少响应进度: ${frameId}`);
            return { ...result, events: [{ type: SU_EVENTS.ACTION_COUNTER_WINDOW_PASSED,
                payload: { frameId, playerId, nextResponderOffset }, timestamp }, ...result.events] };
        }

        if (!selected?.cardUid || !selected.defId || !selected.cardType) {
            return { state, events: [] };
        }

        if (selected.cardType === 'minion') {
            const nextResponderOffset = getFramePending(advancedState, frameId)?.nextResponderOffset;
            if (nextResponderOffset === undefined) throw new Error(`行动反制随从选择缺少响应进度: ${frameId}`);
            return {
                state: queueWilBasePrompt(
                    advancedState,
                    frameId,
                    playerId,
                    selected.cardUid,
                    selected.defId,
                    state.core.players[playerId]?.hand.find((card) => card.uid === selected.cardUid)?.owner ?? playerId,
                    timestamp,
                ),
                events: [{ type: SU_EVENTS.ACTION_COUNTER_MINION_SELECTED, payload: {
                    frameId, playerId, cardUid: selected.cardUid, defId: selected.defId, nextResponderOffset,
                }, timestamp }],
            };
        }

        const ownerId = state.core.players[playerId]?.hand.find((card) => card.uid === selected.cardUid)?.owner ?? playerId;
        const childPending = createPendingActionResolution({
            playerId,
            cardUid: selected.cardUid,
            defId: selected.defId,
            ownerId,
            actionPlayOrdinal: (state.core.players[playerId]?.actionCardsPlayedThisTurn ?? 0) + 1,
            now: timestamp,
            resolutionKind: 'counter_target_action',
            cancelTarget: top,
        });
        // 反制牌自身也是行动：先建立其事务，再在该事务中打开反制窗口。
        const childActionState = beginActionResolutionFrame(advancedState, childPending);
        const childState = pushCounterFrame(childActionState, childPending);
        return {
            state: queueActionCounterContinuePrompt(childState, `smashup:action-counter:${childPending.actionInstanceId}`, timestamp),
            events: markActionResolutionEvents([buildActionPlayedEvent({
                playerId,
                cardUid: selected.cardUid,
                defId: selected.defId,
                ownerId,
                actionPlayOrdinal: childPending.actionPlayOrdinal,
                isExtraAction: true,
                timestamp,
            })], { instanceId: `${top.actionInstanceId}:${top.actionPlayOrdinal}`,
                playerId: top.playerId, cardUid: top.cardUid, defId: top.defId }),
        };
    });

    registerInteractionHandler(ACTION_COUNTER_WIL_BASE_SOURCE_ID, (state, _playerId, value, interactionData, _random, timestamp) => {
        const data = interactionData?.continuationContext as ({
            playerId: PlayerId;
            cardUid: string;
            defId: string;
            ownerId: PlayerId;
        } | undefined);
        const context = resolveCounterFrameContext(state, interactionData);
        const top = getFramePending(context.state, context.frameId);
        const selected = value as ActionCounterWilBaseChoice | undefined;
        if (!data || !top || typeof selected?.baseIndex !== 'number') {
            return { state, events: [] };
        }

        const events: SmashUpEvent[] = [
            counterWindowClosedEvent(context.frameId, top, timestamp),
            buildWilPlayedEvent(
                data.playerId,
                data.ownerId,
                data.cardUid,
                data.defId,
                selected.baseIndex,
                state.core,
                timestamp,
            ),
            buildActionCounteredEvent(top, data.playerId, data.defId, timestamp),
            ...(top.onCounteredEvents ?? []),
        ];
        const finished = finishCounterFrames(context.state, context.frameId, false);
        return {
            state: finished.parentId
                ? queueActionCounterContinuePrompt(finished.state, finished.parentId, timestamp)
                : finished.state,
            events,
        };
    });

    registerInteractionHandler(ACTION_COUNTER_CONTINUE_SOURCE_ID, (state, _playerId, _value, interactionData, random, timestamp) => {
        const context = resolveCounterFrameContext(state, interactionData);
        return resolveCounterStackWithLatestState(context.state, context.frameId, random, timestamp);
    });
}
