import type { GameEvent, MatchState, PlayerId } from '../../../engine/types';
import { SU_EVENTS, type SmashUpCore, type TriggerQueuedEvent } from './types';

/** 一次实际执行的行动；只附在其直接产出的事件和续接交互上。 */
export interface ActionEffectOrigin {
    instanceId: string;
    playerId: PlayerId;
    cardUid: string;
    defId: string;
}

const ORIGIN_KEY = 'smashupActionEffectOrigin';
const RESOLUTION_ORIGIN_KEY = 'smashupActionResolutionOrigin';
const BODY_ORIGIN_KEY = 'smashupActionBodyOrigin';
const AFFECTED_MINION_KEY = 'smashupActionAffectedMinion';

/** 把产生触发的行动归属写入队列事实，使存档和触发执行使用同一来源。 */
export function markActionTriggerQueue(event: TriggerQueuedEvent, origin: ActionEffectOrigin | undefined): TriggerQueuedEvent {
    if (!origin) return event;
    return {
        ...event,
        payload: {
            ...event.payload,
            triggers: event.payload.triggers.map(trigger => ({ ...trigger, actionEffectOrigin: origin })),
        },
    };
}

export interface ActionAffectedMinion {
    baseIndex: number;
    minionUid: string;
    minionDefId: string;
    controllerId: PlayerId;
}

export function readActionAffectedMinion(value: unknown): ActionAffectedMinion | undefined {
    if (!value || typeof value !== 'object') return undefined;
    const item = (value as Record<string, unknown>)[AFFECTED_MINION_KEY];
    if (!item || typeof item !== 'object') return undefined;
    const record = item as Record<string, unknown>;
    return typeof record.baseIndex === 'number' && typeof record.minionUid === 'string'
        && typeof record.minionDefId === 'string' && typeof record.controllerId === 'string'
        ? record as unknown as ActionAffectedMinion : undefined;
}

export function readActionEffectOrigin(value: unknown): ActionEffectOrigin | undefined {
    if (!value || typeof value !== 'object') return undefined;
    const origin = (value as Record<string, unknown>)[ORIGIN_KEY];
    if (!origin || typeof origin !== 'object') return undefined;
    const candidate = origin as Record<string, unknown>;
    return typeof candidate.instanceId === 'string' && typeof candidate.playerId === 'string'
        && typeof candidate.cardUid === 'string' && typeof candidate.defId === 'string'
        ? candidate as unknown as ActionEffectOrigin : undefined;
}

/** 事务因果来源包含直接效果，但不把触发能力视为行动的直接效果。 */
export function readActionResolutionOrigin(value: unknown): ActionEffectOrigin | undefined {
    if (!value || typeof value !== 'object') return undefined;
    const causal = (value as Record<string, unknown>)[RESOLUTION_ORIGIN_KEY];
    return readActionEffectOrigin({ [ORIGIN_KEY]: causal }) ?? readActionEffectOrigin(value);
}

/** 子随从正文仍属于行动事务，但其效果不是行动牌的直接效果。 */
export function readActionBodyOrigin(value: unknown): ActionEffectOrigin | undefined {
    if (!value || typeof value !== 'object') return undefined;
    return readActionEffectOrigin({ [ORIGIN_KEY]: (value as Record<string, unknown>)[BODY_ORIGIN_KEY] });
}

export function markActionBodyResult<T extends GameEvent>(
    beforeIds: Set<string>, state: MatchState<SmashUpCore>, events: T[], origin: ActionEffectOrigin,
): { state: MatchState<SmashUpCore>; events: T[] } {
    const interaction = state.sys.interaction;
    const mark = <TInteraction extends { id: string; data?: unknown }>(item: TInteraction): TInteraction => {
        if (beforeIds.has(item.id) || readActionBodyOrigin(item.data)) return item;
        const data = item.data && typeof item.data === 'object' ? item.data : {};
        return { ...item, data: { ...data, [BODY_ORIGIN_KEY]: origin } };
    };
    const hasNewInteraction = !!interaction && [interaction.current, ...(interaction.queue ?? [])]
        .some(item => item && !beforeIds.has(item.id));
    const next = interaction && hasNewInteraction ? { ...state, sys: { ...state.sys, interaction: {
        ...interaction, current: interaction.current ? mark(interaction.current) : undefined,
        queue: (interaction.queue ?? []).map(mark),
    } } } : state;
    return { state: next, events: events.map(event => readActionBodyOrigin(event)
        ? event : { ...event, [BODY_ORIGIN_KEY]: origin }) };
}

export function markActionResolutionEvents<T extends GameEvent>(events: T[], origin: ActionEffectOrigin): T[] {
    return events.map(event => readActionResolutionOrigin(event)
        ? event : { ...event, [RESOLUTION_ORIGIN_KEY]: origin });
}

export function markActionResolutionResult<T extends GameEvent>(
    beforeIds: Set<string>, state: MatchState<SmashUpCore>, events: T[], origin: ActionEffectOrigin,
): { state: MatchState<SmashUpCore>; events: T[] } {
    const interaction = state.sys.interaction;
    const mark = <TInteraction extends { id: string; data?: unknown }>(item: TInteraction): TInteraction => {
        if (beforeIds.has(item.id) || readActionResolutionOrigin(item.data)) return item;
        const data = item.data && typeof item.data === 'object' ? item.data : {};
        return { ...item, data: { ...data, [RESOLUTION_ORIGIN_KEY]: origin } };
    };
    const hasNewInteraction = !!interaction && [interaction.current, ...(interaction.queue ?? [])]
        .some(item => item && !beforeIds.has(item.id));
    const next = interaction && hasNewInteraction ? {
        ...state, sys: { ...state.sys, interaction: {
            ...interaction, current: interaction.current ? mark(interaction.current) : undefined,
            queue: (interaction.queue ?? []).map(mark),
        } },
    } : state;
    return { state: next, events: markActionResolutionEvents(events, origin) };
}

export function actionInteractionIds(state: MatchState<SmashUpCore>): Set<string> {
    const interaction = state.sys.interaction;
    return new Set([interaction?.current, ...(interaction?.queue ?? [])]
        .filter((item): item is NonNullable<typeof item> => !!item)
        .map(item => item.id));
}

export function markActionEffectResult<T extends GameEvent>(
    beforeIds: Set<string>,
    state: MatchState<SmashUpCore>,
    events: T[],
    origin: ActionEffectOrigin,
    beforeCore: SmashUpCore,
): { state: MatchState<SmashUpCore>; events: T[] } {
    const interaction = state.sys.interaction;
    const mark = <TInteraction extends { id: string; data?: unknown }>(item: TInteraction): TInteraction => {
        if (beforeIds.has(item.id) || readActionEffectOrigin(item.data)) return item;
        const data = item.data && typeof item.data === 'object' ? item.data : {};
        return { ...item, data: { ...data, [ORIGIN_KEY]: origin } };
    };
    const hasNewInteraction = !!interaction && [interaction.current, ...(interaction.queue ?? [])]
        .some(item => item && !beforeIds.has(item.id));
    const next = interaction && hasNewInteraction ? {
        ...state,
        sys: { ...state.sys, interaction: {
            ...interaction,
            current: interaction.current ? mark(interaction.current) : undefined,
            queue: (interaction.queue ?? []).map(mark),
        } },
    } : state;
    return { state: next, events: markActionEffectEvents(events, origin, beforeCore) };
}

export function markActionEffectEvents<T extends GameEvent>(events: T[], origin: ActionEffectOrigin, beforeCore: SmashUpCore): T[] {
    return events.map(event => {
        if (readActionEffectOrigin(event)) return event;
        if (event.type === SU_EVENTS.MINION_MOVED || event.type === SU_EVENTS.MINION_DESTROYED
            || event.type === SU_EVENTS.MINION_RETURNED || event.type === SU_EVENTS.MINION_CONTROL_CHANGED
            || event.type === SU_EVENTS.CARD_TO_DECK_TOP || event.type === SU_EVENTS.CARD_TO_DECK_BOTTOM) {
            const payload = event.payload as { fromBaseIndex?: number; baseIndex?: number; minionUid?: string; cardUid?: string };
            const targetUid = payload.minionUid ?? payload.cardUid;
            const explicitBase = payload.fromBaseIndex ?? payload.baseIndex;
            const baseIndex = typeof explicitBase === 'number' ? explicitBase
                : beforeCore.bases.findIndex(base => base.minions.some(candidate => candidate.uid === targetUid));
            const minion = beforeCore.bases[baseIndex]?.minions.find(candidate => candidate.uid === targetUid);
            if (minion) return { ...event, [ORIGIN_KEY]: origin, [AFFECTED_MINION_KEY]: {
                baseIndex, minionUid: minion.uid,
                minionDefId: minion.defId, controllerId: minion.controller,
            } };
        }
        return { ...event, [ORIGIN_KEY]: origin };
    });
}
