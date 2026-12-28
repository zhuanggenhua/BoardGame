import type { GameEvent, MatchState, PlayerId, RandomFn } from '../../../engine/types';
import {
    createSimpleChoice,
    queueInteraction,
    type InteractionDescriptor,
    type PromptOption,
    type SimpleChoiceConfig,
    type SimpleChoiceData,
} from '../../../engine/systems/InteractionSystem';
import { SU_EVENTS, type SmashUpCore, type SmashUpEvent } from './types';

export interface AbilityRuntimeResult<TState, TEvent> {
    events: TEvent[];
    matchState?: MatchState<TState>;
    suspended?: boolean;
    continuationId?: string;
    deferredContinuation?: boolean;
}

export interface AbilityRuntimeEffectResult<TContext, TState, TEvent>
    extends AbilityRuntimeResult<TState, TEvent> {
    context?: TContext;
    nextProgram?: AbilityProgram<TContext, TState, TEvent>;
    continuation?: AbilityRuntimeContinuation<TState, TEvent>;
}

export type AbilityRuntimeEffect<TContext, TState, TEvent> = (
    context: TContext,
) => AbilityRuntimeEffectResult<TContext, TState, TEvent> | TEvent[];

export type AbilityRuntimeFootprintDeriver<TContext> = (context: TContext) => unknown | undefined;

export type AbilityProgram<TContext, TState, TEvent> =
    | {
        kind: 'effect';
        effect: AbilityRuntimeEffect<TContext, TState, TEvent>;
        deriveFootprint?: AbilityRuntimeFootprintDeriver<TContext>;
    }
    | {
        kind: 'prompt';
        sourceId: string;
        deriveFootprint?: AbilityRuntimeFootprintDeriver<TContext>;
        buildInteraction: (context: TContext) => InteractionDescriptor;
        queueInteraction: (
            context: TContext,
            interaction: InteractionDescriptor,
        ) => MatchState<TState>;
        onResolve: (
            args: AbilityRuntimePromptResolveArgs<TContext, TState, TEvent>,
        ) => AbilityRuntimePromptResumeResult<TContext, TState, TEvent>;
    }
    | {
        kind: 'sequence';
        steps: AbilityProgram<TContext, TState, TEvent>[];
    }
    | {
        kind: 'branch';
        when: (context: TContext) => boolean;
        then: AbilityProgram<TContext, TState, TEvent>;
        else?: AbilityProgram<TContext, TState, TEvent>;
    }
    | {
        kind: 'context-adapter';
        execute: (context: TContext, reservedInteractionId?: string) => AbilityRuntimeResult<TState, TEvent>;
        collectFootprints: (context: TContext) => unknown[];
    }
    | {
        kind: 'stop';
    };

export interface AbilityRuntimeExecutor<TContext, TState, TEvent> {
    kind: 'program';
    program: AbilityProgram<TContext, TState, TEvent>;
}

export interface AbilityRuntimePromptMarker {
    owner: 'smashup-ability-runtime';
    sourceId: string;
    continuationId?: string;
    interactionId?: string;
    continuation?: AbilityRuntimePromptContinuationData;
}

export type AbilityRuntimeSimpleChoiceData<T> = SimpleChoiceData<T> & Record<string, unknown> & {
    runtimePrompt: AbilityRuntimePromptMarker;
};

export interface AbilityRuntimePromptResolveArgs<TContext, TState, TEvent> {
    context: TContext;
    state: MatchState<TState>;
    playerId: PlayerId;
    value: unknown;
    interactionData: Record<string, unknown> | undefined;
    random: RandomFn;
    timestamp: number;
}

export interface AbilityRuntimePromptResumeResult<TContext, TState, TEvent>
    extends AbilityRuntimeResult<TState, TEvent> {
    context?: TContext;
    nextProgram?: AbilityProgram<TContext, TState, TEvent>;
    continuation?: AbilityRuntimeContinuation<TState, TEvent>;
}

/**
 * Captures a context together with the program that accepts that exact context.
 * The pair stays typed at construction, while runtime orchestration can carry it
 * across a prompt without pretending every continuation uses the same context.
 */
export interface AbilityRuntimeContinuation<TState, TEvent> {
    execute(matchState?: MatchState<TState>, reservedInteractionId?: string): AbilityRuntimeResult<TState, TEvent>;
    createEvent(timestamp: number, sourceId?: string, matchState?: MatchState<TState>): TEvent;
    then<TNextContext>(
        nextProgram: AbilityProgram<TNextContext, TState, TEvent>,
        nextContext: TNextContext,
    ): AbilityRuntimeContinuation<TState, TEvent>;
}

export interface AbilityRuntimePromptContinuationData {
    context?: unknown;
    contextHasMatchState?: boolean;
    contextHasRandom?: boolean;
    nextProgramId?: string;
}

const ABILITY_RUNTIME_CONTINUE_EVENT_TYPE = 'SYS_SMASHUP_ABILITY_RUNTIME_CONTINUE';

export type AbilityRuntimeContinuationEvent = GameEvent<
    typeof ABILITY_RUNTIME_CONTINUE_EVENT_TYPE,
    {
        sourceId?: string;
        continuation: AbilityRuntimePromptContinuationData & {
            nextProgramId: string;
        };
    }
>;

export type AbilityRuntimePromptResult = {
    state: MatchState<SmashUpCore>;
    events: SmashUpEvent[];
} | undefined;

export type AbilityRuntimePromptHandler = (
    state: MatchState<SmashUpCore>,
    playerId: PlayerId,
    value: unknown,
    interactionData: Record<string, unknown> | undefined,
    random: RandomFn,
    timestamp: number,
) => AbilityRuntimePromptResult;

const promptRegistry = new Map<string, AbilityRuntimePromptHandler>();
// Prompt programs live for the module lifetime. Faction handlers are rebuilt on each ability init.
const factionPrompts = new Map<string, AbilityRuntimePromptHandler>();
let promptContinuationCounter = 0;

const abilityProgramRegistry = new Map<string, AbilityProgram<any, any, any>>();
const abilityProgramIds = new WeakMap<object, string>();

function asPlainRecord(value: unknown): Record<string, unknown> | undefined {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        return undefined;
    }
    return value as Record<string, unknown>;
}

function hashStableString(value: string): string {
    let hash = 2166136261;
    for (let index = 0; index < value.length; index += 1) {
        hash ^= value.charCodeAt(index);
        hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(36);
}

function getProgramCreationSite(): string {
    const stack = new Error().stack ?? '';
    const stackLines = stack.split('\n').slice(1);
    for (const line of stackLines) {
        if (!line.includes('abilityRuntime.ts')) {
            return line.trim();
        }
    }
    return stackLines[0]?.trim() ?? 'unknown-callsite';
}

function registerAbilityProgramNode<TContext, TState, TEvent>(
    program: AbilityProgram<TContext, TState, TEvent>,
    stableKey: string,
): AbilityProgram<TContext, TState, TEvent> {
    const cachedId = abilityProgramIds.get(program as object);
    if (cachedId) {
        return program;
    }

    abilityProgramIds.set(program as object, stableKey);
    if (!abilityProgramRegistry.has(stableKey)) {
        abilityProgramRegistry.set(stableKey, program as AbilityProgram<any, any, any>);
    }
    return program;
}

function getAbilityProgramId<TContext, TState, TEvent>(
    program: AbilityProgram<TContext, TState, TEvent>,
): string {
    const stableId = abilityProgramIds.get(program as object);
    if (!stableId) {
        throw new Error('SmashUp ability runtime program 未注册');
    }
    return stableId;
}

export function adaptAbilityProgramContext<TSourceContext, TTargetContext extends TSourceContext, TState, TEvent>(
    program: AbilityProgram<TSourceContext, TState, TEvent>,
): AbilityProgram<TTargetContext, TState, TEvent> {
    return registerAbilityProgramNode({
        kind: 'context-adapter',
        execute: (context, reservedInteractionId) => executeAbilityProgram(program, context, reservedInteractionId),
        collectFootprints: (context) => collectAbilityProgramFootprints(program, context),
    }, `context-adapter-json:${encodeURIComponent(getAbilityProgramId(program))}`);
}

function requireAbilityProgramById<TContext, TState, TEvent>(
    stableId: string,
): AbilityProgram<TContext, TState, TEvent> {
    let program = abilityProgramRegistry.get(stableId);
    if (!program && stableId.startsWith('sequence-json:')) {
        let ids: unknown;
        try { ids = JSON.parse(decodeURIComponent(stableId.slice('sequence-json:'.length))); }
        catch { throw new Error(`SmashUp ability runtime 组合程序标识无效: ${stableId}`); }
        if (!Array.isArray(ids) || ids.length === 0 || ids.some(id => typeof id !== 'string')) {
            throw new Error(`SmashUp ability runtime 组合程序标识无效: ${stableId}`);
        }
        program = createSequenceProgram(...ids.map(id => requireAbilityProgramById(id)));
    }
    if (!program && stableId.startsWith('context-adapter-json:')) {
        let sourceId: string;
        try { sourceId = decodeURIComponent(stableId.slice('context-adapter-json:'.length)); }
        catch { throw new Error(`SmashUp ability runtime 上下文适配标识无效: ${stableId}`); }
        program = adaptAbilityProgramContext(requireAbilityProgramById(sourceId));
    }
    if (!program) {
        throw new Error(`SmashUp ability runtime program 丢失: ${stableId}`);
    }
    return program as AbilityProgram<TContext, TState, TEvent>;
}

function sanitizeRuntimeValue(value: unknown): unknown {
    if (
        value === undefined
        || typeof value === 'function'
        || typeof value === 'symbol'
    ) {
        return undefined;
    }
    if (Array.isArray(value)) {
        return value
            .map((item) => sanitizeRuntimeValue(item))
            .filter((item) => item !== undefined);
    }
    const record = asPlainRecord(value);
    if (!record) {
        return value;
    }

    const next: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(record)) {
        const sanitizedEntry = sanitizeRuntimeValue(entry);
        if (sanitizedEntry !== undefined) {
            next[key] = sanitizedEntry;
        }
    }
    return next;
}

function serializeAbilityRuntimeContext(
    context: unknown,
): AbilityRuntimePromptContinuationData {
    const record = asPlainRecord(context);
    if (!record) {
        return {
            context: sanitizeRuntimeValue(context),
        };
    }

    const {
        matchState: _matchState,
        core: _core,
        state: _state,
        random: _random,
        ...rest
    } = record;
    const serializedContext = sanitizeRuntimeValue(rest);
    return {
        ...(serializedContext !== undefined ? { context: serializedContext } : {}),
        ...(Object.prototype.hasOwnProperty.call(record, 'matchState') ? { contextHasMatchState: true } : {}),
        ...(Object.prototype.hasOwnProperty.call(record, 'random') ? { contextHasRandom: true } : {}),
    };
}

function rehydrateAbilityRuntimeContext<TState>(
    state: MatchState<TState>,
    continuation: AbilityRuntimePromptContinuationData | undefined,
    random?: RandomFn,
): unknown {
    if (!continuation) {
        return undefined;
    }

    const baseContext = continuation.context;
    if (!continuation.contextHasMatchState && !continuation.contextHasRandom) {
        return baseContext;
    }
    if (continuation.contextHasRandom && !random) {
        throw new Error('SmashUp ability runtime continuation 需要随机源但恢复入口未提供 random');
    }

    const record = asPlainRecord(baseContext);
    if (!record) {
        return {
            ...(continuation.contextHasMatchState ? { matchState: state } : {}),
            ...(continuation.contextHasRandom ? { random } : {}),
        };
    }
    return {
        ...record,
        ...(continuation.contextHasMatchState ? { matchState: state } : {}),
        ...(continuation.contextHasRandom ? { random } : {}),
    };
}

function isRuntimeDomainEvent(event: unknown): boolean {
    const record = asPlainRecord(event);
    const type = record?.type;
    return typeof type === 'string' && !type.startsWith('SYS_');
}

function hasRuntimeDomainEvents(events: readonly unknown[]): boolean {
    return events.some(isRuntimeDomainEvent);
}

function getRuntimeContinuationTimestamp(events: readonly unknown[], context: unknown): number {
    for (let index = events.length - 1; index >= 0; index -= 1) {
        const timestamp = asPlainRecord(events[index])?.timestamp;
        if (typeof timestamp === 'number') {
            return timestamp;
        }
    }

    const contextRecord = asPlainRecord(context);
    const contextNow = contextRecord?.now;
    if (typeof contextNow === 'number') {
        return contextNow;
    }

    return 0;
}

function createAbilityRuntimeContinuationEvent<TContext, TState, TEvent>(
    context: TContext,
    nextProgram: AbilityProgram<TContext, TState, TEvent>,
    timestamp: number,
    sourceId?: string,
): TEvent {
    const continuation = {
        ...serializeAbilityRuntimeContext(context),
        nextProgramId: getAbilityProgramId(nextProgram),
    };
    return {
        type: ABILITY_RUNTIME_CONTINUE_EVENT_TYPE,
        payload: {
            ...(sourceId ? { sourceId } : {}),
            continuation,
        },
        timestamp,
    } satisfies AbilityRuntimeContinuationEvent as unknown as TEvent;
}

export function createAbilityRuntimeContinuation<TContext, TState, TEvent>(
    context: TContext,
    nextProgram: AbilityProgram<TContext, TState, TEvent>,
): AbilityRuntimeContinuation<TState, TEvent> {
    const getContext = (matchState?: MatchState<TState>) => matchState
        ? withRuntimeMatchState(context, matchState)
        : context;
    return {
        execute: (matchState, reservedInteractionId) => executeAbilityProgram(nextProgram, getContext(matchState), reservedInteractionId),
        createEvent: (timestamp, sourceId, matchState) => createAbilityRuntimeContinuationEvent(
            getContext(matchState),
            nextProgram,
            timestamp,
            sourceId,
        ),
        then: <TNextContext>(followingProgram: AbilityProgram<TNextContext, TState, TEvent>, nextContext: TNextContext) => {
            const chainedContext = mergeRuntimeContinuationContext(context, nextContext);
            const combinedProgram = createSequenceProgram<TContext & TNextContext, TState, TEvent>(
                adaptAbilityProgramContext<TContext, TContext & TNextContext, TState, TEvent>(nextProgram),
                adaptAbilityProgramContext<TNextContext, TContext & TNextContext, TState, TEvent>(followingProgram),
            );
            return createAbilityRuntimeContinuation<TContext & TNextContext, TState, TEvent>(
                chainedContext,
                combinedProgram,
            );
        },
    };
}

function readAbilityRuntimeContinuationEvent(
    event: unknown,
): AbilityRuntimeContinuationEvent | undefined {
    const record = asPlainRecord(event);
    if (record?.type !== ABILITY_RUNTIME_CONTINUE_EVENT_TYPE) {
        return undefined;
    }

    const payload = asPlainRecord(record.payload);
    const continuation = asPlainRecord(payload?.continuation);
    if (!continuation || typeof continuation.nextProgramId !== 'string') {
        throw new Error('SmashUp ability runtime continuation 事件缺少 nextProgramId');
    }

    return event as AbilityRuntimeContinuationEvent;
}

export function isAbilityRuntimeContinuationEvent(
    event: GameEvent,
): event is AbilityRuntimeContinuationEvent {
    return !!readAbilityRuntimeContinuationEvent(event);
}

function appendRemainingProgramToDeferredContinuation<TContext, TState, TEvent>(
    events: readonly TEvent[],
    remainingProgram: AbilityProgram<TContext, TState, TEvent>,
    augmentContext?: (context: unknown) => unknown,
    inherited?: AbilityRuntimePromptContinuationData,
): TEvent[] {
    for (let index = events.length - 1; index >= 0; index -= 1) {
        const continuationEvent = readAbilityRuntimeContinuationEvent(events[index]);
        if (!continuationEvent) {
            continue;
        }

        const currentProgram = requireAbilityProgramById<TContext, TState, TEvent>(
            continuationEvent.payload.continuation.nextProgramId,
        );
        const combinedProgram = createSequenceProgram(currentProgram, remainingProgram);
        const nextEvents = [...events];
        nextEvents[index] = {
            ...continuationEvent,
            payload: {
                ...continuationEvent.payload,
                continuation: {
                    ...continuationEvent.payload.continuation,
                    ...(augmentContext ? { context: augmentContext(continuationEvent.payload.continuation.context) } : {}),
                    ...(inherited?.contextHasMatchState ? { contextHasMatchState: true } : {}),
                    ...(inherited?.contextHasRandom ? { contextHasRandom: true } : {}),
                    nextProgramId: getAbilityProgramId(combinedProgram),
                },
            },
        } as unknown as TEvent;
        return nextEvents;
    }

    throw new Error('SmashUp ability runtime 缺少可追加的 deferred continuation 事件');
}

/** 将事务续接追加到已排队的正式 runtime 续接，而不是并行执行。 */
export function appendAbilityRuntimeDeferredProgram<TState, TEvent>(
    events: readonly TEvent[], program: AbilityProgram<any, TState, TEvent>,
    augmentContext: (context: unknown) => unknown,
): TEvent[] {
    return appendRemainingProgramToDeferredContinuation(events, program, augmentContext);
}

function getAbilityRuntimePromptMarker(
    interactionData: Record<string, unknown> | undefined,
): AbilityRuntimePromptMarker | undefined {
    const marker = interactionData?.runtimePrompt as AbilityRuntimePromptMarker | undefined;
    if (marker?.owner !== 'smashup-ability-runtime' || typeof marker.sourceId !== 'string') {
        return undefined;
    }
    return marker;
}

function updateInteractionForContinuation<TState>(
    state: MatchState<TState>,
    continuationId: string,
    updateMarker: (marker: AbilityRuntimePromptMarker) => AbilityRuntimePromptMarker,
): MatchState<TState> {
    const current = state.sys.interaction?.current;
    const queue = state.sys.interaction?.queue ?? [];

    let changed = false;
    const nextCurrent = current && getAbilityRuntimePromptMarker(current.data as Record<string, unknown> | undefined)?.continuationId === continuationId
        ? (() => {
            changed = true;
            return {
                ...current,
                data: {
                    ...(asPlainRecord(current.data) ?? {}),
                    runtimePrompt: updateMarker(getAbilityRuntimePromptMarker(current.data as Record<string, unknown> | undefined)!),
                },
            };
        })()
        : current;

    const nextQueue = queue.map((interaction) => {
        const marker = getAbilityRuntimePromptMarker(interaction.data as Record<string, unknown> | undefined);
        if (!marker || marker.continuationId !== continuationId) {
            return interaction;
        }
        changed = true;
        return {
            ...interaction,
            data: {
                ...(asPlainRecord(interaction.data) ?? {}),
                runtimePrompt: updateMarker(marker),
            },
        };
    });

    if (!changed) {
        return state;
    }

    return {
        ...state,
        sys: {
            ...state.sys,
            interaction: {
                ...state.sys.interaction,
                current: nextCurrent,
                queue: nextQueue,
            },
        },
    };
}

export function appendAbilityRuntimeContinuationProgram<TState, TEvent>(
    state: MatchState<TState>,
    continuationId: string,
    program: AbilityProgram<any, TState, TEvent>,
    options: {
        augmentContext?: (context: unknown) => unknown;
        requiresMatchState?: boolean;
        requiresRandom?: boolean;
    } = {},
): MatchState<TState> {
    return updateInteractionForContinuation(state, continuationId, (marker) => {
        const continuation = marker.continuation ?? {};
        const existingProgram = continuation.nextProgramId
            ? requireAbilityProgramById<any, TState, TEvent>(continuation.nextProgramId)
            : undefined;
        const combinedProgram = existingProgram
            ? createSequenceProgram(existingProgram, program)
            : program;
        const augmentedContext = options.augmentContext
            ? options.augmentContext(continuation.context)
            : continuation.context;

        return {
            ...marker,
            continuation: {
                ...continuation,
                ...(augmentedContext !== undefined ? { context: augmentedContext } : {}),
                ...(options.requiresMatchState ? { contextHasMatchState: true } : {}),
                ...(options.requiresRandom ? { contextHasRandom: true } : {}),
                nextProgramId: getAbilityProgramId(combinedProgram),
            },
        };
    });
}

export function createEffectProgram<TContext, TState, TEvent>(
    effect: AbilityRuntimeEffect<TContext, TState, TEvent>,
    options: { deriveFootprint?: AbilityRuntimeFootprintDeriver<TContext>; stableId?: string } = {},
): AbilityProgram<TContext, TState, TEvent> {
    return registerAbilityProgramNode({
        kind: 'effect',
        effect,
        ...(options.deriveFootprint ? { deriveFootprint: options.deriveFootprint } : {}),
    }, options.stableId ? `effect-key:${options.stableId}` : `effect:${hashStableString(`${getProgramCreationSite()}::${effect.toString()}`)}`);
}

export function createSequenceProgram<TContext, TState, TEvent>(
    ...steps: AbilityProgram<TContext, TState, TEvent>[]
): AbilityProgram<TContext, TState, TEvent> {
    return registerAbilityProgramNode({
        kind: 'sequence',
        steps,
    }, `sequence-json:${encodeURIComponent(JSON.stringify(steps.map((step) => getAbilityProgramId(step))))}`);
}

export function createBranchProgram<TContext, TState, TEvent>(params: {
    when: (context: TContext) => boolean;
    then: AbilityProgram<TContext, TState, TEvent>;
    else?: AbilityProgram<TContext, TState, TEvent>;
}): AbilityProgram<TContext, TState, TEvent> {
    return registerAbilityProgramNode({
        kind: 'branch',
        when: params.when,
        then: params.then,
        ...(params.else ? { else: params.else } : {}),
    }, `branch:${hashStableString(params.when.toString())}:${getAbilityProgramId(params.then)}:${params.else ? getAbilityProgramId(params.else) : 'stop'}`);
}

export function createStopProgram<TContext, TState, TEvent>(): AbilityProgram<TContext, TState, TEvent> {
    return registerAbilityProgramNode({
        kind: 'stop',
    }, 'stop');
}

export function createPromptProgram<TContext>(params: {
    sourceId: string;
    interactionSourceIds?: string[];
    deriveFootprint?: AbilityRuntimeFootprintDeriver<TContext>;
    buildInteraction: (context: TContext) => InteractionDescriptor;
    queueInteraction?: (
        context: TContext,
        interaction: InteractionDescriptor,
    ) => MatchState<SmashUpCore>;
    onResolve: (
        args: AbilityRuntimePromptResolveArgs<TContext, SmashUpCore, SmashUpEvent>,
    ) => AbilityRuntimePromptResumeResult<TContext, SmashUpCore, SmashUpEvent>;
}): AbilityProgram<TContext, SmashUpCore, SmashUpEvent> {
    const promptProgram: AbilityProgram<TContext, SmashUpCore, SmashUpEvent> = {
        kind: 'prompt',
        sourceId: params.sourceId,
        ...(params.deriveFootprint ? { deriveFootprint: params.deriveFootprint } : {}),
        buildInteraction: params.buildInteraction,
        queueInteraction: params.queueInteraction ?? ((context, interaction) => {
            const candidate = context as { matchState?: MatchState<SmashUpCore> };
            if (!candidate.matchState) {
                throw new Error(`SmashUp ability runtime prompt 缺少 matchState: ${params.sourceId}`);
            }
            return queueInteraction(candidate.matchState, interaction);
        }),
        onResolve: params.onResolve,
    };

    const promptHandler: AbilityRuntimePromptHandler = (state, playerId, value, interactionData, random, timestamp) => {
        const marker = getAbilityRuntimePromptMarker(interactionData);
        const continuation = marker?.continuation;
        const legacyContinuationContext = asPlainRecord(interactionData?.continuationContext);
        const resolvedContext = marker
            ? rehydrateAbilityRuntimeContext(state, continuation, random) as TContext
            : (() => {
                if (!legacyContinuationContext) {
                    return undefined as TContext | undefined;
                }
                if (Object.prototype.hasOwnProperty.call(legacyContinuationContext, 'matchState')) {
                    return legacyContinuationContext as TContext;
                }
                return {
                    ...legacyContinuationContext,
                    matchState: state,
                } as TContext;
            })();
        const resumeResult = promptProgram.onResolve({
            context: resolvedContext as TContext,
            state,
            playerId,
            value,
            interactionData,
            random,
            timestamp,
        });
        const nextContext = mergeRuntimeContinuationContext(
            resumeResult.context ?? resolvedContext as TContext,
            resolvedContext as TContext | undefined,
        );
        const continuationProgram = continuation?.nextProgramId
            ? requireAbilityProgramById<TContext, SmashUpCore, SmashUpEvent>(continuation.nextProgramId)
            : undefined;
        const nextContinuation = resumeResult.continuation
            ? continuationProgram
                ? resumeResult.continuation.then(continuationProgram, nextContext)
                : resumeResult.continuation
            : resumeResult.nextProgram
                ? continuationProgram
                    ? createAbilityRuntimeContinuation(nextContext, resumeResult.nextProgram)
                        .then(continuationProgram, nextContext)
                    : createAbilityRuntimeContinuation(nextContext, resumeResult.nextProgram)
                : continuationProgram
                    ? createAbilityRuntimeContinuation(nextContext, continuationProgram)
                    : undefined;
        let result: AbilityRuntimeResult<SmashUpCore, SmashUpEvent> = {
            events: resumeResult.events,
            matchState: resumeResult.matchState ?? state,
            ...(resumeResult.deferredContinuation ? { deferredContinuation: true } : {}),
        };
        if (nextContinuation) {
            if (hasRuntimeDomainEvents(resumeResult.events)) {
                result = {
                    events: [
                        ...resumeResult.events,
                        nextContinuation.createEvent(
                            getRuntimeContinuationTimestamp(resumeResult.events, nextContext),
                            marker?.sourceId ?? params.sourceId,
                            resumeResult.matchState ?? state,
                        ),
                    ],
                    matchState: resumeResult.matchState ?? state,
                    deferredContinuation: true,
                };
            } else {
                const continuationState = prioritizeContinuationPromptState(result.matchState ?? state);
                result = mergeRuntimeResults(
                    result,
                    nextContinuation.execute(continuationState, marker?.interactionId),
                );
            }
        }
        const bodyBatchId = asPlainRecord(continuation?.context)?.destroyBatchBodyId;
        const bodyClosed: SmashUpEvent[] = typeof bodyBatchId === 'string' && marker?.interactionId
            ? [{ type: SU_EVENTS.DESTROY_BATCH_BODY_INTERACTION_RESOLVED,
                payload: { id: bodyBatchId, interactionId: marker.interactionId }, timestamp }]
            : [];
        return {
            state: (result.matchState ?? state) as MatchState<SmashUpCore>,
            events: [...bodyClosed, ...result.events] as SmashUpEvent[],
        };
    };

    registerAbilityRuntimePrompt(params.sourceId, promptHandler);
    for (const interactionSourceId of params.interactionSourceIds ?? []) {
        registerAbilityRuntimePrompt(interactionSourceId, promptHandler);
    }

    return registerAbilityProgramNode(promptProgram, `prompt:${params.sourceId}`);
}

export function createAbilityRuntimeExecutor<TContext, TState, TEvent>(
    program: AbilityProgram<TContext, TState, TEvent>,
): AbilityRuntimeExecutor<TContext, TState, TEvent> {
    return {
        kind: 'program',
        program,
    };
}

export function collectAbilityProgramFootprints<TContext, TState, TEvent>(
    program: AbilityProgram<TContext, TState, TEvent>,
    context: TContext,
): unknown[] {
    switch (program.kind) {
        case 'effect':
        case 'prompt': {
            const footprint = program.deriveFootprint?.(context);
            return footprint ? [footprint] : [];
        }
        case 'sequence':
            return program.steps.flatMap(step => collectAbilityProgramFootprints(step, context));
        case 'context-adapter':
            return program.collectFootprints(context);
        case 'branch':
            return collectAbilityProgramFootprints(
                program.when(context) ? program.then : (program.else ?? createStopProgram<TContext, TState, TEvent>()),
                context,
            );
        case 'stop':
            return [];
        default: {
            const exhaustiveCheck: never = program;
            throw new Error(`未知的 ability program 节点: ${String(exhaustiveCheck)}`);
        }
    }
}

export function registerAbilityRuntimePrompt(
    sourceId: string,
    handler: AbilityRuntimePromptHandler,
    lifetime: 'module' | 'faction' = 'module',
): void {
    const registry = lifetime === 'faction' ? factionPrompts : promptRegistry;
    registry.set(sourceId, handler);
}

export function getAbilityRuntimePromptHandler(
    sourceId: string,
): AbilityRuntimePromptHandler | undefined {
    return factionPrompts.get(sourceId) ?? promptRegistry.get(sourceId);
}

export function getRegisteredAbilityRuntimePromptIds(): Set<string> {
    return new Set([...promptRegistry.keys(), ...factionPrompts.keys()]);
}

export function clearFactionPrompts(): void {
    factionPrompts.clear();
}

export function getFactionPrompts(): ReadonlyMap<string, AbilityRuntimePromptHandler> {
    return factionPrompts;
}

export function isAbilityRuntimeOwnedInteractionData(
    interactionData: Record<string, unknown> | undefined,
): boolean {
    return !!getAbilityRuntimePromptMarker(interactionData);
}

export function resolveAbilityRuntimePrompt(
    state: MatchState<SmashUpCore>,
    playerId: PlayerId,
    value: unknown,
    interactionData: Record<string, unknown> | undefined,
    random: RandomFn,
    timestamp: number,
): AbilityRuntimePromptResult {
    if (!isAbilityRuntimeOwnedInteractionData(interactionData)) {
        return undefined;
    }
    const marker = interactionData!.runtimePrompt as AbilityRuntimePromptMarker;
    // 由程序挂起的选择必须交回原程序恢复上下文。旧派系处理器只读 continuationContext。
    const handler = (marker.continuation && promptRegistry.get(marker.sourceId))
        ?? getAbilityRuntimePromptHandler(marker.sourceId);
    if (!handler) {
        throw new Error(`SmashUp runtime prompt 缺少处理器: ${marker.sourceId}`);
    }
    return handler(state, playerId, value, interactionData, random, timestamp);
}

export function createAbilityRuntimeSimpleChoice<const TOptions extends readonly PromptOption<unknown>[]>(
    id: string,
    playerId: string,
    title: string,
    options: TOptions,
    config: SimpleChoiceConfig<NoInfer<TOptions[number]['value']>> & { sourceId: string; continuationId?: string },
): InteractionDescriptor<AbilityRuntimeSimpleChoiceData<TOptions[number]['value']>>;
export function createAbilityRuntimeSimpleChoice<T>(
    id: string,
    playerId: string,
    title: string,
    options: readonly PromptOption<T>[],
    config: SimpleChoiceConfig<T> & { sourceId: string; continuationId?: string },
): InteractionDescriptor<AbilityRuntimeSimpleChoiceData<T>>;
export function createAbilityRuntimeSimpleChoice<T>(
    id: string,
    playerId: PlayerId,
    title: string,
    options: readonly PromptOption<T>[],
    config: SimpleChoiceConfig<T> & { sourceId: string; continuationId?: string },
): InteractionDescriptor<AbilityRuntimeSimpleChoiceData<T>> {
    const interaction = createSimpleChoice(id, playerId, title, options, config);
    return {
        ...interaction,
        data: {
            ...interaction.data,
            runtimePrompt: {
                owner: 'smashup-ability-runtime',
                sourceId: config.sourceId,
                ...(config.continuationId ? { continuationId: config.continuationId } : {}),
            } satisfies AbilityRuntimePromptMarker,
        },
    };
}

export function attachDeferredInteractionSnapshot<TSnapshot>(
    interaction: InteractionDescriptor,
    snapshot: TSnapshot,
): InteractionDescriptor {
    return {
        ...interaction,
        data: {
            ...((interaction.data ?? {}) as Record<string, unknown>),
            deferredSnapshot: snapshot,
        },
    };
}

export function readDeferredInteractionSnapshot<TSnapshot>(
    interactionData: unknown,
): TSnapshot | undefined {
    const snapshot = (interactionData as { deferredSnapshot?: unknown } | undefined)?.deferredSnapshot;
    return snapshot as TSnapshot | undefined;
}

function normalizeRuntimeResult<TState, TEvent>(
    result: AbilityRuntimeResult<TState, TEvent> | TEvent[],
): AbilityRuntimeResult<TState, TEvent> {
    if (Array.isArray(result)) {
        return { events: result };
    }
    return result;
}

function mergeRuntimeResults<TState, TEvent>(
    left: AbilityRuntimeResult<TState, TEvent>,
    right: AbilityRuntimeResult<TState, TEvent>,
): AbilityRuntimeResult<TState, TEvent> {
    return {
        events: [...left.events, ...right.events],
        matchState: right.matchState ?? left.matchState,
        ...(right.deferredContinuation || left.deferredContinuation ? { deferredContinuation: true } : {}),
        ...(right.suspended
            ? { suspended: true, continuationId: right.continuationId }
            : left.suspended
                ? { suspended: true, continuationId: left.continuationId }
                : {}),
    };
}

function mergeRuntimeContinuationContext<TNextContext, TPreviousContext>(
    nextContext: TNextContext,
    previousContext: TPreviousContext | undefined,
): TNextContext & TPreviousContext {
    const previousRecord = asPlainRecord(previousContext);
    const nextRecord = asPlainRecord(nextContext);
    if (!previousRecord || !nextRecord) {
        return nextContext as TNextContext & TPreviousContext;
    }
    return {
        ...previousRecord,
        ...nextRecord,
    } as TNextContext & TPreviousContext;
}

function withRuntimeMatchState<TContext, TState>(
    context: TContext,
    matchState: MatchState<TState>,
): TContext {
    if (!context || typeof context !== 'object' || Array.isArray(context)) {
        return context;
    }
    return {
        ...(context as Record<string, unknown>),
        matchState,
    } as TContext;
}

function prioritizeContinuationPromptState<TState>(
    state: MatchState<TState>,
): MatchState<TState> {
    const current = state.sys.interaction?.current;
    if (!current) return state;
    return {
        ...state,
        sys: {
            ...state.sys,
            interaction: {
                ...state.sys.interaction,
                current: undefined,
                queue: [current, ...(state.sys.interaction?.queue ?? [])],
            },
        },
    };
}

function createAbilityRuntimePromptContinuationId(sourceId: string): string {
    const continuationId = `smashup-runtime:${sourceId}:${promptContinuationCounter++}`;
    return continuationId;
}

function ensureRuntimePromptSourceId(
    interaction: InteractionDescriptor,
    sourceId: string,
    continuation: AbilityRuntimePromptContinuationData,
): InteractionDescriptor {
    const data = (interaction.data ?? {}) as Record<string, unknown>;
    const currentSourceId = typeof data.sourceId === 'string' ? data.sourceId : undefined;
    const existingMarker = getAbilityRuntimePromptMarker(data);
    return {
        ...interaction,
        data: {
            ...data,
            sourceId: currentSourceId ?? sourceId,
            runtimePrompt: {
                owner: 'smashup-ability-runtime',
                sourceId,
                interactionId: interaction.id,
                continuationId: existingMarker?.continuationId ?? createAbilityRuntimePromptContinuationId(sourceId),
                continuation,
            } satisfies AbilityRuntimePromptMarker,
        },
    };
}

export function executeAbilityProgram<TContext, TState, TEvent>(
    program: AbilityProgram<TContext, TState, TEvent>,
    context: NoInfer<TContext>,
    reservedInteractionId?: string,
): AbilityRuntimeResult<TState, TEvent> {
    switch (program.kind) {
        case 'effect': {
            const result = program.effect(context);
            const normalized = normalizeRuntimeResult(result) as AbilityRuntimeEffectResult<TContext, TState, TEvent>;
            const nextContinuation = normalized.continuation ?? (normalized.nextProgram
                ? createAbilityRuntimeContinuation(normalized.context ?? context, normalized.nextProgram)
                : undefined);
            if (!nextContinuation) {
                return normalized;
            }
            const continuationContext = normalized.context ?? context;
            if (hasRuntimeDomainEvents(normalized.events)) {
                return {
                    events: [
                        ...normalized.events,
                        nextContinuation.createEvent(
                            getRuntimeContinuationTimestamp(normalized.events, continuationContext),
                        ),
                    ],
                    matchState: normalized.matchState,
                    ...(normalized.suspended
                        ? { suspended: true as const, continuationId: normalized.continuationId }
                        : {}),
                    deferredContinuation: true,
                };
            }
            return mergeRuntimeResults(
                {
                    events: normalized.events,
                    matchState: normalized.matchState,
                    ...(normalized.suspended
                        ? { suspended: true as const, continuationId: normalized.continuationId }
                        : {}),
                },
                nextContinuation.execute(undefined, reservedInteractionId),
            );
        }
        case 'prompt': {
            const continuation = serializeAbilityRuntimeContext(context);
            const built = program.buildInteraction(context);
            const matchState = (context as { matchState?: MatchState<TState> } | undefined)?.matchState;
            const activeInteractions = [matchState?.sys.interaction?.current, ...(matchState?.sys.interaction?.queue ?? [])];
            const occupiedIds = new Set(activeInteractions.filter(Boolean).map(item => item!.id));
            if (reservedInteractionId) occupiedIds.add(reservedInteractionId);
            let interactionId = built.id;
            for (let index = 1; occupiedIds.has(interactionId); index++) interactionId = `${built.id}:next-${index}`;
            const interaction = ensureRuntimePromptSourceId(
                interactionId === built.id ? built : { ...built, id: interactionId },
                program.sourceId,
                continuation,
            );
            const marker = getAbilityRuntimePromptMarker((interaction.data ?? {}) as Record<string, unknown>);
            return {
                events: [],
                matchState: program.queueInteraction(context, interaction),
                suspended: true,
                continuationId: marker?.continuationId,
            };
        }
        case 'sequence': {
            let result: AbilityRuntimeResult<TState, TEvent> = { events: [] };
            for (let index = 0; index < program.steps.length; index += 1) {
                const step = program.steps[index];
                const stepResult = executeAbilityProgram(step, context, reservedInteractionId);
                result = mergeRuntimeResults(result, stepResult);
                if (hasRuntimeDomainEvents(stepResult.events)) {
                    const remainingSteps = program.steps.slice(index + 1);
                    if (remainingSteps.length > 0) {
                        const remainingProgram = remainingSteps.length === 1
                            ? remainingSteps[0]
                            : createSequenceProgram(...remainingSteps);
                        const continuationContext = stepResult.matchState
                            ? withRuntimeMatchState(context, stepResult.matchState)
                            : context;
                        const inherited = serializeAbilityRuntimeContext(continuationContext);
                        result = {
                            ...result,
                            events: stepResult.deferredContinuation
                                ? appendRemainingProgramToDeferredContinuation(result.events, remainingProgram,
                                    value => mergeRuntimeContinuationContext(value ?? {}, inherited.context), inherited)
                                : [
                                    ...result.events,
                                    createAbilityRuntimeContinuationEvent(
                                        continuationContext,
                                        remainingProgram,
                                        getRuntimeContinuationTimestamp(stepResult.events, continuationContext),
                                    ),
                                ],
                            deferredContinuation: true,
                        };
                    }
                    return result;
                }
                if (stepResult.suspended) {
                    const remainingSteps = program.steps.slice(index + 1);
                    if (remainingSteps.length > 0 && stepResult.continuationId && stepResult.matchState) {
                        const remainingProgram = remainingSteps.length === 1
                            ? remainingSteps[0]
                            : createSequenceProgram(...remainingSteps);
                        const inherited = serializeAbilityRuntimeContext(context);
                        result = {
                            ...result,
                            matchState: updateInteractionForContinuation(
                                stepResult.matchState,
                                stepResult.continuationId,
                                (marker) => {
                                    const existingId = marker.continuation?.nextProgramId;
                                    const existing = existingId
                                        ? requireAbilityProgramById<TContext, TState, TEvent>(existingId) : undefined;
                                    const combined = existing ? createSequenceProgram(existing, remainingProgram) : remainingProgram;
                                    return { ...marker, continuation: {
                                        ...(marker.continuation ?? {}),
                                        // 子步骤可以构造新的 prompt context；外层续接仍需要
                                        // 保留自己的事务标识，且子步骤的同名字段优先。
                                        context: mergeRuntimeContinuationContext(
                                            marker.continuation?.context ?? {}, inherited.context,
                                        ),
                                        ...(inherited.contextHasMatchState ? { contextHasMatchState: true } : {}),
                                        ...(inherited.contextHasRandom ? { contextHasRandom: true } : {}),
                                        nextProgramId: getAbilityProgramId(combined),
                                    } };
                                },
                            ),
                        };
                    }
                    return result;
                }
            }
            return result;
        }
        case 'context-adapter':
            return program.execute(context, reservedInteractionId);
        case 'branch':
            return executeAbilityProgram(
                program.when(context) ? program.then : (program.else ?? createStopProgram<TContext, TState, TEvent>()),
                context,
                reservedInteractionId,
            );
        case 'stop':
            return { events: [] };
        default: {
            const exhaustiveCheck: never = program;
            throw new Error(`未知的 ability program 节点: ${String(exhaustiveCheck)}`);
        }
    }
}

export function resumeAbilityRuntimeContinuationEvent(
    state: MatchState<SmashUpCore>,
    event: GameEvent,
    random?: RandomFn,
): AbilityRuntimePromptResult {
    const continuationEvent = readAbilityRuntimeContinuationEvent(event);
    if (!continuationEvent) {
        return undefined;
    }

    const continuation = continuationEvent.payload.continuation;
    const program = requireAbilityProgramById<unknown, SmashUpCore, SmashUpEvent>(
        continuation.nextProgramId,
    );
    const context = rehydrateAbilityRuntimeContext(state, continuation, random);
    const result = executeAbilityProgram(program, context);
    return {
        state: (result.matchState ?? state) as MatchState<SmashUpCore>,
        events: result.events as SmashUpEvent[],
    };
}

export function executeAbilityRuntimeExecutor<TContext, TState, TEvent>(
    executor: AbilityRuntimeExecutor<TContext, TState, TEvent>,
    context: TContext,
): AbilityRuntimeResult<TState, TEvent> {
    if (executor.kind !== 'program') {
        throw new Error(`未知的 ability runtime executor: ${String((executor as { kind?: string }).kind)}`);
    }
    return executeAbilityProgram(executor.program, context);
}
