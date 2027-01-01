import { applyQidahenBattlePieceSelection, isQidahenBattlePieceSelectionValid } from './battlePieceSelection';
import { canUseAttackerCavalryPlunder } from './pendingTargetChoiceOptions';
import { stageBeile } from './characterConflictState';
import { eiduKinds } from './battleRollMath';
import { syncTactics } from './sealedTactics';
import { resolveTacticOrder } from './resolvedEventReducers';
import { isSpectatorPlayerId } from '../../../engine/playerView';
import { QIDAHEN_TURN_RESOLUTION_FRAME, type QidahenTurnResolutionFrame } from './turnResolutionTypes';
import type { GameEvent, MatchState, RandomFn } from '../../../engine/types';
import { INTERACTION_COMMANDS, INTERACTION_EVENTS } from '../../../engine/systems/InteractionSystem';
import { QIDAHEN_MA_SHI_TRADE_INTERACTION_SOURCE_ID, QIDAHEN_PENDING_TARGET_INTERACTION_SOURCE_ID } from './interactionSources';
import { resolveMarriageChoice } from './marriageDecision';
import { normalizePendingTargetInteractionPayload, isQidahenBattleCasualtyOrderValid } from './pendingTargetChoicePayload';
import type { EngineSystem, HookResult } from '../../../engine/systems/types';
import {
    readQidahenResolvedPayload,
    type QidahenInteractionResolutionContext,
} from './interactionResolutionPayload';
import {
    resolveQidahenPendingBattleInteractionEvent,
} from './pendingBattleInteractionEventHandlers';
import {
    resolveQidahenTurnActionInteractionEvent,
} from './turnActionInteractionEventHandlers';
import type { QidahenBattleRolls, QidahenCore, QidahenPendingTargetAction, QidahenPublicBattleReport } from './types';
import { buildPublicBattleReport, QIDAHEN_BATTLE_ROLLED, type QidahenBattleRolledEvent } from './battleVisualEvent';
import { recordQidahenChronologyStatistics } from './chronologyStatistics';
import {
    clearQidahenRuntimeInteractionCurrent,
    syncQidahenRuntimeInteractionState,
} from './runtimeInteractions';

type QidahenInteractionEventResolver = (
    context: QidahenInteractionResolutionContext,
) => QidahenCore | null | undefined;

const QIDAHEN_INTERACTION_EVENT_RESOLVERS: readonly QidahenInteractionEventResolver[] = [
    resolveQidahenTurnActionInteractionEvent,
    resolveQidahenPendingBattleInteractionEvent,
];

function retainBattleReport(core: QidahenCore, report: QidahenPublicBattleReport): QidahenCore {
    if (core.pendingTargetAction) return { ...core, pendingTargetAction: { ...core.pendingTargetAction, battleReport: report } };
    if (core.postBattleSelection) return { ...core, postBattleSelection: { ...core.postBattleSelection, battleReport: report } };
    if (core.lastSeasonSummary) return { ...core, lastSeasonSummary: { ...core.lastSeasonSummary, battleReport: report } };
    return core;
}

const resolveQidahenInteractionEvent = (
    state: MatchState<QidahenCore>,
    event: GameEvent,
    random: RandomFn,
    onBattleRolled: NonNullable<QidahenInteractionResolutionContext['onBattleRolled']>,
): QidahenCore | null | undefined => {
    const context: QidahenInteractionResolutionContext = {
        state,
        payload: readQidahenResolvedPayload(event),
        event,
        random,
        onBattleRolled,
    };
    const window = state.core.pendingTargetAction?.tacticWindow;
    if (context.payload.sourceId === QIDAHEN_PENDING_TARGET_INTERACTION_SOURCE_ID && window && window.phase !== 'done') {
        const decision = context.payload.optionId === 'tactic-pass' ? 'pass'
            : context.payload.optionId === 'tactic-reveal' ? 'reveal' : 'conceal';
        return resolveTacticOrder(state.core, { type:'TACTIC_CARD_PLAYED', timestamp:event.timestamp,
            payload:{ playerId:state.core.factions[window.actor].playerId, cardId:'', decision } });
    }
    for (const resolver of QIDAHEN_INTERACTION_EVENT_RESOLVERS) {
        const resolvedCore = resolver(context);
        if (resolvedCore !== undefined) {
            return resolvedCore;
        }
    }
    return undefined;
};

// 必须早于 SimpleChoiceSystem (21) 消费响应。事件桥在其后接续结算。
export function createQidahenResponseValidationSystem(): EngineSystem<QidahenCore> {
    return {
        id: 'qidahen-response-validation',
        name: '七大恨选择校验',
        priority: 20.5,
        beforeCommand: ({ state, command }) => {
            if (command.type !== INTERACTION_COMMANDS.RESPOND) return;
            const current = state.sys.interaction?.current;
            const data = current?.data as { sourceId?: string } | undefined;
            const payload = command.payload as { optionId?: string; mergedValue?: unknown };
            if (data?.sourceId === QIDAHEN_MA_SHI_TRADE_INTERACTION_SOURCE_ID && payload.mergedValue != null) {
                return { halt: true, error: 'unknownAction' };
            }
            if (data?.sourceId !== QIDAHEN_PENDING_TARGET_INTERACTION_SOURCE_ID) return;
            const pending = state.core.pendingTargetAction;
            // 兵种、转降对象、守城方式、承伤棋子只能来自本次服务端候选项。
            if (payload.mergedValue && typeof payload.mergedValue === 'object') {
                const raid = pending?.actionId === 'raid' && !pending.resolvedBattleRolls && !pending.damageChoice
                    && pending.battleStep !== 'defender-declaration' && !pending.forceCommitments?.some(f => f.selectedSpecialPieceIds?.length)
                    && (payload.optionId === 'fight' || payload.optionId?.startsWith('cavalry-plunder-'));
                const allowed = pending?.damageChoice ? [] : [
                    ...(raid ? ['selectedPieceIds'] : []),
                    'committedTroops', 'attackerCasualtyPriority', 'defenderCasualtyPriority',
                    ...(payload.optionId === 'marriage-pay' ? ['marriageCardIds'] : []),
                ];
                if ('selectedPieceIds' in payload.mergedValue) {
                    const { selectedPieceIds: ids, committedTroops } = normalizePendingTargetInteractionPayload(payload.mergedValue);
                    if (!raid || !pending || !ids || ids.length !== committedTroops
                        || !isQidahenBattlePieceSelectionValid(state.core, pending, ids)
                        || (payload.optionId?.startsWith('cavalry-plunder-') && !canUseAttackerCavalryPlunder(state.core,
                            applyQidahenBattlePieceSelection(state.core, pending, ids)))) {
                        return { halt: true, error: 'unknownAction' };
                    }
                }
                if (Object.keys(payload.mergedValue).some(key => !allowed.includes(key))) {
                    return { halt: true, error: 'unknownAction' };
                }
            }
            if (pending?.actionId === 'marriage-subjugation' && payload.optionId === 'marriage-pay'
                && !resolveMarriageChoice(state.core, pending, normalizePendingTargetInteractionPayload(payload.mergedValue))) {
                return { halt: true, error: 'paymentIncomplete' };
            }
            if (!isQidahenBattleCasualtyOrderValid(payload.mergedValue)) {
                return { halt: true, error: 'invalidCasualtyPriority' };
            }
        },
    };
}

export function createQidahenInteractionSystem(): EngineSystem<QidahenCore> {
    return {
        id: 'qidahen-interaction-bridge',
        name: '七大恨交互桥接',
        priority: 22,
        playerView: ({ core, sys }, playerId) => ({
            // 通用旁观者默认可以浏览选择列表，暗棋的候选项含手牌及尚未投入的兵块。
            ...(isSpectatorPlayerId(playerId) ? {
                interaction: { current: undefined, queue: [], isBlocked: !!sys.interaction?.current },
            } : {}),
            ...(sys.resolution && { resolution: {
                ...sys.resolution,
                frames: sys.resolution.frames.map(frame => {
                    if (frame.kind !== QIDAHEN_TURN_RESOLUTION_FRAME) return frame;
                    const data = (frame as QidahenTurnResolutionFrame).metadata.qidahenTurn;
                    if (core.factions[data.factionId].playerId === playerId) return frame;
                    return { ...frame, metadata: { ...frame.metadata, qidahenTurn: {
                        ...data, paymentCardIds: [], selectedPieceIds: [], dispatchPlan:undefined,
                    } } };
                }),
            } }),
            // 选择事件可能携带完整候选兵栈及支付牌。客户端只消费事件类型及公开战报。
            ...(sys.eventStream && { eventStream: {
                ...sys.eventStream,
                entries: sys.eventStream.entries.map(entry => {
                    if (entry.event.type === QIDAHEN_BATTLE_ROLLED) return entry;
                    const data = entry.event.payload as { sourceId?: string; playerId?: string; optionId?: string } | null;
                    const publicChoice = entry.event.type === INTERACTION_EVENTS.RESOLVED
                        && data?.sourceId === QIDAHEN_PENDING_TARGET_INTERACTION_SOURCE_ID && !data.optionId?.startsWith('tactic-');
                    const payload = publicChoice
                        ? { sourceId: data.sourceId, playerId: data.playerId, optionId: data.optionId } : {};
                    return { ...entry, event: { ...entry.event, payload } };
                }),
            } }),
        }),

        afterEvents: ({ state, events, random }): HookResult<QidahenCore> | void => {
            let nextState = state;
            let shouldClearRuntimeInteractionCurrent = false;
            const visualEvents: QidahenBattleRolledEvent[] = [];

            for (const event of events) {
                if (event.type === 'PENDING_ACTION_RESOLVED') {
                    const report = (event.payload as { battleVisualReport?: QidahenPublicBattleReport }).battleVisualReport;
                    if (report && !nextState.core.feignedRetreatSelection) {
                        visualEvents.push({ type: QIDAHEN_BATTLE_ROLLED, timestamp: event.timestamp, payload: { report } });
                        nextState = { ...nextState, core: retainBattleReport(nextState.core, report) };
                    }
                }
                if (
                    event.type === 'PENDING_ACTION_RESOLVED'
                    || event.type === 'TACTIC_CARD_PLAYED'
                    || event.type === 'POST_BATTLE_DECISION_RESOLVED'
                    || event.type === 'WUZHEN_CHAOHA_RESOLVED'
                ) {
                    shouldClearRuntimeInteractionCurrent = true;
                }
                if (event.type !== INTERACTION_EVENTS.RESOLVED) {
                    continue;
                }
                let rolled: { pending: QidahenPendingTargetAction; rolls: QidahenBattleRolls } | undefined;
                let resolvedCore = resolveQidahenInteractionEvent(nextState, event, random, (pending, rolls) => { rolled = { pending, rolls }; });
                if (resolvedCore !== undefined && resolvedCore != null) {
                    if (rolled) {
                        const { pending, rolls } = rolled;
                        const interactionId = (event.payload as { interactionId?: string } | undefined)?.interactionId ?? '';
                        const report = buildPublicBattleReport(nextState.core, pending, rolls,
                            `${state.sys.matchId ?? ''}:${state.sys.revision ?? 0}:${interactionId}:${pending.battleMode ?? 'field'}`);
                        visualEvents.push({ type: QIDAHEN_BATTLE_ROLLED, timestamp: event.timestamp, payload: { report } });
                        resolvedCore = retainBattleReport(resolvedCore, report);
                    }
                    nextState = {
                        ...nextState,
                        core: recordQidahenChronologyStatistics(nextState.core, resolvedCore),
                    };
                }
            }

            let staged = stageBeile(syncTactics(nextState.core));
            const battle = staged.pendingTargetAction;
            if (!staged.fieldOrder && battle?.battleStep==='tactics' && !battle.eidu
                && !battle.damageChoice && !battle.resolvedBattleRolls && battle.actionId!=='marriage-subjugation'
                && (!battle.tacticWindow || battle.tacticWindow.phase==='done')
                && !staged.instigateDefectionSelection && !staged.pincerAdvanceSelection && !staged.wuzhenChaohaSelection
                && !staged.infantryCavalryCombinedSelection) {
                const kinds=eiduKinds(staged,battle);
                if (kinds.length>1) staged={...staged,fieldOrder:{kind:'priority',actor:'jin',kinds}};
            }
            if (staged !== nextState.core) {
                nextState = { ...nextState, core: staged };
                shouldClearRuntimeInteractionCurrent = true;
            }
            const stateReadyForSync = shouldClearRuntimeInteractionCurrent
                ? clearQidahenRuntimeInteractionCurrent(nextState)
                : nextState;
            const syncedState = syncQidahenRuntimeInteractionState(stateReadyForSync);
            if (syncedState === state && visualEvents.length === 0) {
                return;
            }
            return { state: syncedState, ...(visualEvents.length ? { events: visualEvents } : {}) };
        },
    };
}
