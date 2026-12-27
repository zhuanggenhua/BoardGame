/**
 * Command/Event 执行管线
 * 
 * 管线职责：
 * 1. 接收 Command
 * 2. 执行 Systems.beforeCommand hooks
 * 3. Core.validate
 * 4. Core.execute -> 产生 Events
 * 5. 逐个 Reduce events -> 更新 state.core
 * 6. 执行 Systems.afterEvents hooks -> 更新 state.sys
 * 7. 处理系统追加的领域事件（非 SYS_）并同步 core
 */

import type {
    Command,
    DomainCore,
    EventCommitEvidence,
    GameEvent,
    MatchState,
    PipelineContext,
    PlayerId,
    RandomFn,
    SystemState,
    TutorialState,
    ValidationResult,
} from './types';
import { DEFAULT_TUTORIAL_STATE } from './types';
import { refreshInteractionOptions } from './systems/InteractionSystem';
import type { EngineSystem, GameSystemsConfig } from './systems/types';
import { commitEventWithTimingOpportunities, createTimingPoint } from './TimingOpportunity';

function sortSystems<TCore>(systems: EngineSystem<TCore>[]): EngineSystem<TCore>[] {
    // 稳定排序：priority 越小越先执行；priority 相同按传入顺序
    return systems
        .map((system, index) => ({ system, index }))
        .sort((a, b) => {
            const pa = a.system.priority ?? 100;
            const pb = b.system.priority ?? 100;
            if (pa !== pb) return pa - pb;
            return a.index - b.index;
        })
        .map((x) => x.system);
}

// ============================================================================
// 管线配置
// ============================================================================

export interface PipelineConfig<TCore, TCommand extends Command, TEvent extends GameEvent> {
    /** 领域内核 */
    domain: DomainCore<TCore, TCommand, TEvent>;
    /** 启用的系统 */
    systems: EngineSystem<TCore>[];
    /** 系统配置 */
    systemsConfig?: GameSystemsConfig;
}

// ============================================================================
// 管线执行结果
// ============================================================================

export interface PipelineResult<TCore> {
    /** 是否成功 */
    success: boolean;
    /** 更新后的状态 */
    state: MatchState<TCore>;
    /** 产生的事件 */
    events: GameEvent[];
    /** 事件提交阶段产生的裁判证据；没有 replacement/prevention 机会时省略。 */
    eventCommitEvidence?: EventCommitEvidence[];
    /** 错误信息 */
    error?: string;
}

function advanceStateRevision<TCore>(
    nextState: MatchState<TCore>,
    previousState: MatchState<TCore>,
): MatchState<TCore> {
    const previousRevision = typeof previousState.sys.revision === 'number'
        ? previousState.sys.revision
        : 0;
    return {
        ...nextState,
        sys: {
            ...nextState.sys,
            revision: previousRevision + 1,
        },
    };
}

const DEFAULT_MAX_AFTER_EVENTS_ROUNDS = 10;

function applyGameoverCheck<TCore>(
    domain: DomainCore<TCore, Command, GameEvent>,
    state: MatchState<TCore>,
): MatchState<TCore> {
    if (!domain.isGameOver) return state;
    const result = domain.isGameOver(state.core);
    const closeTutorial = Boolean(
        result
        && state.sys.tutorial?.active
        && state.sys.tutorial.manifestCloseOnGameOver,
    );
    // 仅在状态变化时更新（避免无意义的对象创建）
    if (result === state.sys.gameover && !closeTutorial) return state;
    return {
        ...state,
        sys: {
            ...state.sys,
            gameover: result ?? undefined,
            ...(closeTutorial ? { tutorial: { ...DEFAULT_TUTORIAL_STATE } } : {}),
        },
    };
}

// ============================================================================
// 创建初始系统状态
// ============================================================================

export function createInitialSystemState(
    playerIds: PlayerId[],
    systems: EngineSystem[],
    matchId?: string
): SystemState {
    const sortedSystems = sortSystems(systems);

    let sys: SystemState = {
        schemaVersion: 1,
        matchId,
        decisionEpoch: 0,
        revision: 0,
        undo: {
            snapshots: [],
            maxSnapshots: 10,
        },
        interaction: {
            queue: [],
        },
        log: {
            entries: [],
            maxEntries: 0, // LogSystem 已移除，保留空壳兼容旧快照
        },
        eventStream: {
            entries: [],
            maxEntries: 200,
            nextId: 1,
        },
        actionLog: {
            entries: [],
            maxEntries: 50,
        },
        rematch: {
            votes: {},
            ready: false,
        },
        responseWindow: {
            current: undefined,
        },
        tutorial: { ...DEFAULT_TUTORIAL_STATE },
        turnNumber: 0,
        phase: '',
    };

    // 让每个系统初始化自己的状态（按 priority 排序）
    for (const system of sortedSystems) {
        if (system.setup) {
            const partial = system.setup(playerIds);
            sys = { ...sys, ...partial };
        }
    }

    return sys;
}

// ============================================================================
// 创建随机数生成器
// ============================================================================

export function createSeededRandom(seed: string): RandomFn {
    // PCG-XSH-RR (Permuted Congruential Generator)
    // 128-bit 状态（用两个 32-bit 数模拟 64-bit），统计质量通过 TestU01 BigCrush
    // 参考：https://www.pcg-random.org/

    // 用 MurmurHash3 从种子字符串生成 4 个独立的 32-bit 初始值
    const h0 = murmurHash3(seed, 0x9E3779B9);
    const h1 = murmurHash3(seed, 0x6C62272E);
    const h2 = murmurHash3(seed, 0x85EBCA6B);
    const h3 = murmurHash3(seed, 0xC2B2AE35);

    // 64-bit state = (stateHi << 32) | stateLo
    let stateHi = h0;
    let stateLo = h1;
    // 64-bit increment（必须为奇数）
    const incHi = h2;
    const incLo = (h3 | 1) >>> 0; // 确保最低位为 1（奇数）

    // 64-bit 加法：(aHi:aLo) + (bHi:bLo) → (rHi:rLo)
    const add64 = (aHi: number, aLo: number, bHi: number, bLo: number): [number, number] => {
        const lo = (aLo + bLo) >>> 0;
        const carry = (lo < aLo) ? 1 : 0;
        const hi = (aHi + bHi + carry) >>> 0;
        return [hi, lo];
    };

    // 64-bit 乘法（低 64 位）：使用 16-bit 分块避免精度丢失
    const mul64 = (aHi: number, aLo: number, bHi: number, bLo: number): [number, number] => {
        const a0 = aLo & 0xFFFF, a1 = aLo >>> 16;
        const a2 = aHi & 0xFFFF, a3 = aHi >>> 16;
        const b0 = bLo & 0xFFFF, b1 = bLo >>> 16;
        const b2 = bHi & 0xFFFF, b3 = bHi >>> 16;

        const c0 = a0 * b0;
        let c1 = (c0 >>> 16) + a1 * b0;
        let c2 = (c1 >>> 16) + a2 * b0;
        let c3 = (c2 >>> 16) + a3 * b0;

        c1 = (c1 & 0xFFFF) + a0 * b1;
        c2 = (c2 & 0xFFFF) + a1 * b1 + (c1 >>> 16);
        c3 = (c3 & 0xFFFF) + a2 * b1 + (c2 >>> 16);

        c2 = (c2 & 0xFFFF) + a0 * b2;
        c3 = (c3 & 0xFFFF) + a1 * b2 + (c2 >>> 16);

        c3 = (c3 & 0xFFFF) + a0 * b3;

        const lo = ((c1 & 0xFFFF) << 16 | (c0 & 0xFFFF)) >>> 0;
        const hi = ((c3 & 0xFFFF) << 16 | (c2 & 0xFFFF)) >>> 0;
        return [hi, lo];
    };

    // PCG 乘法常数 6364136223846793005 = 0x5851F42D_4C957F2D
    const MULT_HI = 0x5851F42D;
    const MULT_LO = 0x4C957F2D;

    // 32-bit 右旋转
    const rotr32 = (v: number, r: number): number => (v >>> r) | (v << (32 - r));

    const next = (): number => {
        // 保存旧状态用于输出
        const oldHi = stateHi;
        const oldLo = stateLo;

        // 推进状态：state = state * MULT + inc
        const [mHi, mLo] = mul64(stateHi, stateLo, MULT_HI, MULT_LO);
        [stateHi, stateLo] = add64(mHi, mLo, incHi, incLo);

        // PCG-XSH-RR 输出函数：从 64-bit 旧状态提取 32-bit 输出
        const xorshifted = (((oldHi >>> 18) ^ oldHi) >>> 27 ^ ((oldLo << 5) | (oldLo >>> 27))) >>> 0;
        const rot = oldHi >>> 27;
        return (rotr32(xorshifted, rot) >>> 0) / 0x100000000;
    };

    // warmup：跳过前 20 次输出，确保初始状态充分混合
    for (let i = 0; i < 20; i++) next();

    return {
        random: next,
        d: (max: number) => Math.floor(next() * max) + 1,
        range: (min: number, max: number) => Math.floor(next() * (max - min + 1)) + min,
        shuffle: <T>(array: T[]): T[] => {
            const result = [...array];
            for (let i = result.length - 1; i > 0; i--) {
                const j = Math.floor(next() * (i + 1));
                [result[i], result[j]] = [result[j], result[i]];
            }
            return result;
        },
    };
}

/**
 * MurmurHash3 32-bit finalizer
 * 雪崩效应优秀：输入 1 bit 变化 → 输出约 50% bit 翻转
 * 不同的 hashSeed 产生独立的哈希序列，用于初始化 PRNG 的多个状态变量
 */
function murmurHash3(str: string, hashSeed: number): number {
    let h = hashSeed >>> 0;
    for (let i = 0; i < str.length; i++) {
        let k = str.charCodeAt(i);
        k = Math.imul(k, 0xCC9E2D51);
        k = (k << 15) | (k >>> 17);
        k = Math.imul(k, 0x1B873593);
        h ^= k;
        h = (h << 13) | (h >>> 19);
        h = Math.imul(h, 5) + 0xE6546B64;
    }
    // finalizer
    h ^= str.length;
    h ^= h >>> 16;
    h = Math.imul(h, 0x85EBCA6B);
    h ^= h >>> 13;
    h = Math.imul(h, 0xC2B2AE35);
    h ^= h >>> 16;
    return (h >>> 0) || 1; // 确保非零
}

// ============================================================================
// 管线内部辅助函数
// ============================================================================

/**
 * 将事件 reduce 到 core 状态（含事件拦截/替换）
 * - SYS_ 事件默认不进入 reducer（保留 SYS_PHASE_CHANGED 以同步 core.turnPhase）
 * - 返回 appliedEvents：拦截/替换后的实际事件列表，用于后续系统/日志消费
 */
interface ReduceResult<TCore> {
    state: MatchState<TCore>;
    appliedEvents: GameEvent[];
    eventCommitEvidence: EventCommitEvidence[];
}

interface NormalizedEventCommit<TEvent extends GameEvent> {
    events: TEvent[];
    evidence: EventCommitEvidence[];
}

function normalizeEventCommitEvidence(
    evidence: EventCommitEvidence | EventCommitEvidence[] | undefined,
): EventCommitEvidence[] {
    if (!evidence) return [];
    return Array.isArray(evidence) ? evidence : [evidence];
}

function normalizeEventCommitResult<TEvent extends GameEvent>(
    event: TEvent,
    result: ReturnType<NonNullable<DomainCore<unknown, Command, TEvent>['commitEvent']>>,
): NormalizedEventCommit<TEvent> {
    if (result === undefined) return { events: [event], evidence: [] };
    if (result === null) return { events: [], evidence: [] };
    if (Array.isArray(result)) return { events: result, evidence: [] };
    if ('events' in result) {
        return {
            events: result.events,
            evidence: normalizeEventCommitEvidence(result.evidence),
        };
    }
    return { events: [result], evidence: [] };
}

function commitEventBeforeReduce<TCore, TCommand extends Command, TEvent extends GameEvent>(
    domain: DomainCore<TCore, TCommand, TEvent>,
    state: MatchState<TCore>,
    event: TEvent,
    command?: TCommand,
    random?: RandomFn,
): NormalizedEventCommit<TEvent> {
    const timing = createTimingPoint<TCommand, TEvent>({
        gameId: domain.gameId,
        position: 'eventCommit',
        factKind: event.type,
        event,
        command,
        parentFrameId: state.sys.resolution?.activeFrameId,
        timestamp: event.timestamp,
    });
    const commitArgs = {
        state,
        event,
        command,
        timing,
        random,
    };

    if (!domain.commitEvent) {
        const result = commitEventWithTimingOpportunities(
            domain,
            commitArgs,
        );
        return {
            events: result.events,
            evidence: normalizeEventCommitEvidence(result.evidence),
        };
    }

    return normalizeEventCommitResult(
        event,
        domain.commitEvent(commitArgs),
    );
}

export function reduceDomainMatchEvent<TCore, TCommand extends Command, TEvent extends GameEvent>(
    domain: DomainCore<TCore, TCommand, TEvent>, state: MatchState<TCore>, event: TEvent,
): MatchState<TCore> {
    return domain.reduceMatchState
        ? domain.reduceMatchState(state, event)
        : { ...state, core: domain.reduce(state.core, event) };
}

function reduceEventsToCore<TCore, TCommand extends Command, TEvent extends GameEvent>(
    domain: DomainCore<TCore, TCommand, TEvent>,
    state: MatchState<TCore>,
    events: GameEvent[],
    command?: TCommand,
    random?: RandomFn,
): ReduceResult<TCore> {
    const appliedEvents: GameEvent[] = [];
    const eventCommitEvidence: EventCommitEvidence[] = [];
    let currentState = state;
    const applyEvent = (event: GameEvent, depth = 0): void => {
        if (depth > 128) throw new Error('单事件提交派生深度超过 128');
        const isPureSysEvent =
            event.type.startsWith('SYS_') && event.type !== 'SYS_PHASE_CHANGED';
        if (isPureSysEvent) {
            appliedEvents.push(event);
            return;
        }

        const committed = commitEventBeforeReduce(
            domain,
            currentState,
            event as unknown as TEvent,
            command,
            random,
        );
        eventCommitEvidence.push(...committed.evidence);

        for (const committedEvent of committed.events) {
            const committedIsPureSysEvent =
                committedEvent.type.startsWith('SYS_') && committedEvent.type !== 'SYS_PHASE_CHANGED';
            if (committedIsPureSysEvent) {
                appliedEvents.push(committedEvent);
                continue;
            }

            const result = domain.interceptEvent ? domain.interceptEvent(currentState.core, committedEvent) : committedEvent;
            if (result === null) {
                continue;
            }
            const batch = Array.isArray(result) ? result : [result];
            for (const ev of batch) {
                const previousState = currentState;
                currentState = reduceDomainMatchEvent(domain, currentState, ev);
                appliedEvents.push(ev as unknown as GameEvent);
                if (domain.afterEventReduced) {
                    if (!random) throw new Error('事件归约后发现后续事实需要随机源');
                    for (const derived of domain.afterEventReduced(currentState, ev, random, previousState)) {
                        applyEvent(derived, depth + 1);
                    }
                }
            }
        }
    };
    for (const event of events) applyEvent(event);

    return { state: currentState, appliedEvents, eventCommitEvidence };
}

/**
 * afterEvents 多轮迭代参数
 */
interface AfterEventsParams<TCore, TCommand extends Command, TEvent extends GameEvent> {
    domain: DomainCore<TCore, TCommand, TEvent>;
    systems: EngineSystem<TCore>[];
    ctx: PipelineContext<TCore>;
    allEvents: GameEvent[];
    eventCommitEvidence: EventCommitEvidence[];
    systemEventsToReduce: GameEvent[];
    random: RandomFn;
    maxRounds: number;
}

/**
 * 执行 afterEvents 多轮迭代
 *
 * 每轮：调用系统 afterEvents hooks → postProcessSystemEvents → reduce 进 core。
 * 当某轮无新事件产生时停止。会修改 params.ctx / allEvents / systemEventsToReduce。
 * @returns 更新后的 MatchState
 */
function runAfterEventsRounds<TCore, TCommand extends Command, TEvent extends GameEvent>(
    params: AfterEventsParams<TCore, TCommand, TEvent>,
): MatchState<TCore> {
    const { domain, systems, ctx, allEvents, eventCommitEvidence, systemEventsToReduce, random, maxRounds } = params;
    let currentState = ctx.state;
    const initialState = currentState;
    const progressKeys = new Set<string>();
    let roundBudget = maxRounds;
    let eventStreamDrainRoundUsed = false;



    for (let round = 0; round < roundBudget; round++) {
        ctx.afterEventsRound = round;
        ctx.pendingAfterEventsToReduceCount = 0;
        let hasNewEvents = false;
        let hasStateChange = false;
        const roundEvents: GameEvent[] = [];
        const finalRoundProducers: string[] | undefined = round + 1 === roundBudget ? [] : undefined;
        const finalRoundInputTypes = finalRoundProducers ? [...new Set(ctx.events.map(event => event.type))].slice(0, 12) : [];



        // 调用每个系统的 afterEvents hook
        for (const system of systems) {
            if (!system.afterEvents) continue;
            ctx.pendingAfterEventsToReduceCount = roundEvents.length;
            
            const result = system.afterEvents(ctx);
            if (!result) continue;
            if (finalRoundProducers && (result.state && result.state !== currentState || result.events?.length)) {
                finalRoundProducers.push(system.id);
            }
            if (result.state) {
                if (result.state !== currentState) {
                    hasStateChange = true;
                }
                currentState = result.state;
                ctx.state = currentState;
            }
            if (result.events && result.events.length > 0) {
                systemEventsToReduce.push(...result.events);
                roundEvents.push(...result.events);
                hasNewEvents = true;
            }
        }

        // 只能在所有系统都完成本轮且没有待提交事件时发现领域后续事实。
        // 这些事实仍走相同的后处理、拦截和归约，不能在这里直接更改领域状态。
        if (!hasNewEvents && !hasStateChange && domain.afterEventsIdle) {
            const idleEvents = domain.afterEventsIdle(currentState, ctx.command as TCommand, random);
            if (idleEvents.length) {
                roundEvents.push(...idleEvents as unknown as GameEvent[]);
                systemEventsToReduce.push(...idleEvents as unknown as GameEvent[]);
                hasNewEvents = true;
                finalRoundProducers?.push('domain.afterEventsIdle');
            }
        }

        // 领域层系统事件后处理（如 trigger 回调），在 reduce 前追加派生事件
        if (roundEvents.length > 0 && domain.postProcessSystemEvents) {
            // 过滤掉 undefined 事件（防御性编程）
            const validEvents = roundEvents.filter((e) => e && e.type);
            const domainEvents = validEvents.filter((e) => !e.type.startsWith('SYS_'));
            if (domainEvents.length > 0) {
                 const processResult = domain.postProcessSystemEvents(
                     currentState.core,
                     domainEvents as unknown as TEvent[],
                     random,
                    // afterEvents 轮产生的“系统事件”尚未 reduce 进 core，
                    // 不应标记为“已 reduce”（否则领域层后处理会跳过必要的 destroy/move/affect 触发链）。
                    currentState,
                 );
                const processed = Array.isArray(processResult)
                    ? processResult as unknown as GameEvent[]
                    : processResult.events as unknown as GameEvent[];
                const newMatchState = !Array.isArray(processResult) ? processResult.matchState : undefined;

                // PPSE 可能过滤事件（如压制 MINION_DESTROYED）并追加派生事件（如 trigger 产生的 POWER_COUNTER_ADDED）
                // 必须用 PPSE 返回的完整事件列表替换 roundEvents 中的领域事件
                const sysOnlyEvents = validEvents.filter((e) => e.type.startsWith('SYS_'));
                roundEvents.length = 0;
                roundEvents.push(...sysOnlyEvents, ...processed);
                if (newMatchState) {
                    currentState = { ...currentState, sys: newMatchState.sys };
                    ctx.state = currentState;
                }
            }
        }

        // 本轮事件 reduce 进 core
        if (roundEvents.length > 0) {
            const reduced = reduceEventsToCore(domain, currentState, roundEvents, ctx.command as TCommand, params.random);
            if (reduced.state !== currentState) {
                currentState = reduced.state;
                ctx.state = currentState;
            }
            if (reduced.eventCommitEvidence.length > 0) {
                eventCommitEvidence.push(...reduced.eventCommitEvidence);
            }
            ctx.eventCommitEvidence = reduced.eventCommitEvidence;
            if (reduced.appliedEvents.length > 0) {
                for (const key of domain.getAfterEventsProgressKeys?.(initialState, reduced.appliedEvents) ?? []) {
                    // 不同的进度事实可延长有限链，但上限仍防止不断制造新事实的循环无限运行。
                    if (!progressKeys.has(key) && progressKeys.size < 64) {
                        progressKeys.add(key);
                        roundBudget += maxRounds;
                    }
                }
                allEvents.push(...reduced.appliedEvents);
                systemEventsToReduce.push(...reduced.appliedEvents);
                ctx.events = reduced.appliedEvents;
            } else {
                ctx.events = [];
            }

            // afterEvents 可以先创建动态交互，再由同轮领域事件改变手牌/场面。
            // 需要用归约后的 core 刷新一次，避免玩家看到旧候选集。
            currentState = refreshInteractionOptions(currentState);
            ctx.state = currentState;
        } else {
            // 本轮无事件需要 reduce（如 PPSE 压制了所有领域事件），
            // 必须清空 ctx.events 防止下一轮系统重复处理上一轮的事件
            ctx.events = [];
            ctx.eventCommitEvidence = [];
        }

        // ⚠️ 关键修复：每轮 afterEvents 结束后检测游戏结束
        // 这样可以在阶段自动推进之前捕获胜利条件（如 end 阶段的印戒胜利）
        currentState = applyGameoverCheck(domain as DomainCore<TCore, Command, GameEvent>, currentState);
        ctx.state = currentState;
        ctx.pendingAfterEventsToReduceCount = 0;

        if (!hasNewEvents && !hasStateChange) break;

        if (domain.getAfterEventsProgressKeys && round + 1 === roundBudget) {
            // 最后一轮可能只是将上一轮事件写入事件流；多执行一轮确认已静止，仍保留不收敛保护。
            if (!eventStreamDrainRoundUsed && !hasNewEvents
                && finalRoundProducers?.length === 1 && finalRoundProducers[0] === 'eventStream') {
                eventStreamDrainRoundUsed = true;
                roundBudget += 1;
                continue;
            }
            const eventTypes = [...new Set(roundEvents.map(event => event.type))].slice(0, 12);
            throw new Error(`afterEvents 未能在 ${roundBudget} 轮内收敛; systems=${finalRoundProducers?.join(',') || 'none'}; events=${eventTypes.join(',') || 'none'}; input=${finalRoundInputTypes.join(',') || 'none'}`);
        }

        // 下一轮只看本轮产生的新事件（已应用拦截/替换）
    }

    return currentState;
}

// ============================================================================
// 教程随机策略
// ============================================================================

/**
 * 当教程活跃且定义了 randomPolicy 时，用固定/序列值包装原始 random。
 * fixed 模式：所有 d()/range() 返回固定值（values[0]）。
 * sequence 模式：按顺序消费 values，耗尽后使用最后一个值。cursor 通过 _getCursor() 暴露，
 *   由 executePipeline 在命令执行后写回 sys.tutorial.randomPolicy.cursor，实现跨命令持久化。
 * shuffle 保持原始行为（教程不需要控制洗牌）。
 */
interface TutorialRandomFn extends RandomFn {
    /** sequence 模式下获取当前 cursor 位置（用于持久化） */
    _getCursor?: () => number;
}

function applyTutorialRandomPolicy(tutorial: TutorialState | undefined, baseRandom: RandomFn): TutorialRandomFn {
    if (!tutorial?.active || !tutorial.randomPolicy) return baseRandom;
    const policy = tutorial.randomPolicy;
    const { values } = policy;
    if (!values || values.length === 0) return baseRandom;

    if (policy.mode === 'fixed') {
        const fixedValue = values[0];
        return {
            random: () => fixedValue / 6,
            d: (max: number) => Math.min(Math.max(1, fixedValue), max),
            range: (min: number, max: number) => Math.min(Math.max(min, fixedValue), max),
            shuffle: baseRandom.shuffle,
        };
    }

    // sequence 模式：cursor 从 policy.cursor 恢复，跨命令持久化
    let cursor = policy.cursor ?? 0;
    const fallback = values[values.length - 1];
    const fn: TutorialRandomFn = {
        random: () => {
            const raw = values[cursor] ?? fallback;
            cursor += 1;
            return raw / 6;
        },
        d: (max: number) => {
            const raw = values[cursor] ?? fallback;
            cursor += 1;
            return Math.min(Math.max(1, raw), max);
        },
        range: (min: number, max: number) => {
            const raw = values[cursor] ?? fallback;
            cursor += 1;
            return Math.min(Math.max(min, raw), max);
        },
        shuffle: baseRandom.shuffle,
        _getCursor: () => cursor,
    };
    return fn;
}

// ============================================================================
// 执行管线
// ============================================================================

export interface AutomaticSystemFlowOptions {
    maxRounds?: number;
    playerId?: PlayerId;
    timestamp?: number;
}

/**
 * Runs system after-events without pretending a player command happened.
 *
 * Setup can land on a phase that is designed to auto-advance. This helper lets
 * those systems finish their own automatic lifecycle while action log and undo
 * systems still see a non-player setup command, so no fake player action is
 * recorded before the match becomes visible.
 */
export function executeAutomaticSystemFlow<
    TCore,
    TCommand extends Command = Command,
    TEvent extends GameEvent = GameEvent
>(
    config: PipelineConfig<TCore, TCommand, TEvent>,
    state: MatchState<TCore>,
    random: RandomFn,
    playerIds: PlayerId[],
    options: AutomaticSystemFlowOptions = {},
): PipelineResult<TCore> {
    const domain = config.domain as DomainCore<TCore, Command, GameEvent>;
    const systems = sortSystems(config.systems);
    const currentPlayerId = options.playerId ?? playerIds[0] ?? 'system';
    const allEvents: GameEvent[] = [];
    const eventCommitEvidence: EventCommitEvidence[] = [];
    const systemEventsToReduce: GameEvent[] = [];
    let currentState = domain.normalizeRuntimeState ? domain.normalizeRuntimeState(state) : state;

    const ctx: PipelineContext<TCore> = {
        state: currentState,
        command: {
            type: '__SYSTEM_AUTO_FLOW__',
            playerId: currentPlayerId,
            payload: undefined,
            timestamp: options.timestamp ?? 0,
        },
        events: [],
        random,
        playerIds,
    };

    currentState = runAfterEventsRounds({
        domain,
        systems,
        ctx,
        allEvents,
        eventCommitEvidence,
        systemEventsToReduce,
        random,
        maxRounds: options.maxRounds ?? DEFAULT_MAX_AFTER_EVENTS_ROUNDS,
    });
    currentState = applyGameoverCheck(domain, currentState);

    return eventCommitEvidence.length > 0
        ? {
            success: true,
            state: currentState,
            events: allEvents,
            eventCommitEvidence,
        }
        : {
            success: true,
            state: currentState,
            events: allEvents,
        };
}

export function executePipeline<
    TCore,
    TCommand extends Command = Command,
    TEvent extends GameEvent = GameEvent
>(
    config: PipelineConfig<TCore, TCommand, TEvent>,
    state: MatchState<TCore>,
    command: TCommand,
    random: RandomFn,
    playerIds: PlayerId[]
): PipelineResult<TCore> {
    const { domain } = config;
    const systems = sortSystems(config.systems);

    let currentState = domain.normalizeRuntimeState ? domain.normalizeRuntimeState(state) : state;
    const allEvents: GameEvent[] = [];
    const preCommandEvents: GameEvent[] = [];
    const eventCommitEvidence: EventCommitEvidence[] = [];
    const systemEventsToReduce: GameEvent[] = [];

    // 教程随机策略覆盖：当教程活跃且定义了 randomPolicy 时，用固定/序列值替代原始 random
    const effectiveRandom = applyTutorialRandomPolicy(state.sys.tutorial, random);

    // 辅助：将 sequence 模式的 cursor 写回 sys.tutorial.randomPolicy.cursor
    const persistRandomCursor = (s: MatchState<TCore>): MatchState<TCore> => {
        // 完整检查点已恢复自己的教程随机游标；不能再用本条命令开始时的游标覆盖它。
        if (s.sys.undo.rollbackRevision !== state.sys.undo.rollbackRevision) return s;
        const getCursor = (effectiveRandom as TutorialRandomFn)._getCursor;
        if (!getCursor || !s.sys.tutorial?.randomPolicy) return s;
        const newCursor = getCursor();
        if (newCursor === (s.sys.tutorial.randomPolicy.cursor ?? 0)) return s;
        return {
            ...s,
            sys: {
                ...s.sys,
                tutorial: {
                    ...s.sys.tutorial,
                    randomPolicy: { ...s.sys.tutorial.randomPolicy, cursor: newCursor },
                },
            },
        };
    };

    // 构建管线上下文
    const ctx: PipelineContext<TCore> = {
        state: currentState,
        command,
        events: [],
        random: effectiveRandom,
        playerIds,
    };

    const buildResult = (
        result: Omit<PipelineResult<TCore>, 'eventCommitEvidence'>,
    ): PipelineResult<TCore> => (
        eventCommitEvidence.length > 0
            ? { ...result, eventCommitEvidence: [...eventCommitEvidence] }
            : result
    );

    // 1. 执行 Systems.beforeCommand hooks
    for (const system of systems) {
        if (!system.beforeCommand) continue;

        const result = system.beforeCommand(ctx);
        if (!result) continue;

        // 先应用 state / events，再决定是否 halt
        if (result.state) {
            currentState = result.state;
            ctx.state = currentState;
        }
        if (result.events && result.events.length > 0) {
            allEvents.push(...result.events);
            preCommandEvents.push(...result.events);
        }

        if (result.halt) {
            // 有错误：立即返回，不再执行后续
            if (result.error) {
                return buildResult({
                    success: false,
                    state: currentState,
                    events: allEvents,
                    error: result.error,
                });
            }

            // 无错误：命令被系统消费。此时需要：
            // 1) 将系统产生的非 SYS_ 事件写入 core（含事件拦截/替换）
            // 2) 仍然执行 afterEvents hooks（例如：打开响应窗口、记录日志）
            let preCommandEventsToReduce = preCommandEvents;
            if (domain.postProcessSystemEvents && preCommandEvents.length > 0) {
                const validEvents = preCommandEvents.filter((e) => e && e.type);
                const domainEvents = validEvents.filter((e) => !e.type.startsWith('SYS_'));
                if (domainEvents.length > 0) {
                    const processResult = domain.postProcessSystemEvents(
                        currentState.core,
                        domainEvents as unknown as TEvent[],
                        effectiveRandom,
                        currentState,
                    );
                    const processed = Array.isArray(processResult)
                        ? processResult as unknown as GameEvent[]
                        : processResult.events as unknown as GameEvent[];
                    const newMatchState = !Array.isArray(processResult) ? processResult.matchState : undefined;
                    const sysOnlyEvents = validEvents.filter((e) => e.type.startsWith('SYS_'));
                    preCommandEventsToReduce = [...sysOnlyEvents, ...processed];
                    if (newMatchState) {
                        currentState = { ...currentState, sys: newMatchState.sys };
                        ctx.state = currentState;
                    }
                }
            }

            const reduced = reduceEventsToCore(domain, currentState, preCommandEventsToReduce, command, effectiveRandom);
            if (reduced.state !== currentState) {
                currentState = reduced.state;
                ctx.state = currentState;
            }
            if (reduced.eventCommitEvidence.length > 0) {
                eventCommitEvidence.push(...reduced.eventCommitEvidence);
            }
            ctx.eventCommitEvidence = reduced.eventCommitEvidence;
            // 交互系统消费命令时，领域后处理可能先创建下一段动态交互，
            // 再由本分支归约事件改变手牌/场面；这里用归约后的 core 刷新一次可见选项。
            currentState = refreshInteractionOptions(currentState);
            ctx.state = currentState;
            allEvents.length = 0;
            allEvents.push(...reduced.appliedEvents);

            ctx.events = [...reduced.appliedEvents];

            // 执行 afterEvents hooks（多轮迭代）
            currentState = runAfterEventsRounds({
                domain, systems, ctx, allEvents, eventCommitEvidence, systemEventsToReduce, random: effectiveRandom,
                maxRounds: DEFAULT_MAX_AFTER_EVENTS_ROUNDS,
            });

            // 检测游戏结束
            currentState = applyGameoverCheck(domain as DomainCore<TCore, Command, GameEvent>, currentState);

            // 持久化教程 sequence cursor
            currentState = persistRandomCursor(currentState);
            currentState = advanceStateRevision(currentState, state);

            return buildResult({
                success: true,
                state: currentState,
                events: allEvents,
            });
        }
    }

    // 2. Core.validate
    // 本地同屏：跳过权限校验，但保留规则校验（避免非法动作直通）
    if (command.skipValidation) {
        const validation: ValidationResult = domain.validate(currentState, command);
        if (!validation.valid) {
            // 本地同屏允许越权操作，但不允许违反规则
            if (validation.error !== 'player_mismatch') {
                console.warn('[Pipeline] 命令验证失败 (skipValidation=true):', {
                    commandType: command.type,
                    playerId: command.playerId,
                    error: validation.error,
                    payload: command.payload,
                });
                return buildResult({
                    success: false,
                    state: currentState,
                    events: allEvents,
                    error: validation.error,
                });
            }
        }
    } else {
        const validation: ValidationResult = domain.validate(currentState, command);
        if (!validation.valid) {
            console.warn('[Pipeline] 命令验证失败:', {
                commandType: command.type,
                playerId: command.playerId,
                error: validation.error,
                payload: command.payload,
            });
            return buildResult({
                success: false,
                state: currentState,
                events: allEvents,
                error: validation.error,
            });
        }
    }

    // 3. Core.execute -> 产生 Events
    // 使用 effectiveRandom 确保教程随机策略对领域层生效
    const events = domain.execute(currentState, command, effectiveRandom);

    // 4. 逐个 Reduce events -> 更新 state.core（含事件拦截/替换）
    const reduced = reduceEventsToCore(domain, currentState, events as unknown as GameEvent[], command, effectiveRandom);
    currentState = reduced.state;
    ctx.state = currentState;
    if (reduced.eventCommitEvidence.length > 0) {
        eventCommitEvidence.push(...reduced.eventCommitEvidence);
    }
    ctx.eventCommitEvidence = reduced.eventCommitEvidence;

    // 4.5 领域层后处理（如 onPlay 触发链），在 afterEvents 前执行
    let appliedEvents = reduced.appliedEvents;
    if (domain.postProcessSystemEvents && appliedEvents.length > 0) {
        const domainEvents = appliedEvents.filter((e) => !e.type.startsWith('SYS_'));
        if (domainEvents.length > 0) {
            const processResult = domain.postProcessSystemEvents(
                currentState.core,
                domainEvents as unknown as TEvent[],
                effectiveRandom,
                currentState,
                { inputEventsAlreadyReduced: true },
            );
            // 兼容两种返回格式
            const processed = Array.isArray(processResult)
                ? processResult as unknown as GameEvent[]
                : processResult.events as unknown as GameEvent[];
            const newMatchState = !Array.isArray(processResult) ? processResult.matchState : undefined;

            if (processed.length > domainEvents.length) {
                const extraEvents = processed.slice(domainEvents.length);
                const extraReduced = reduceEventsToCore(domain, currentState, extraEvents, command, effectiveRandom);
                if (extraReduced.state !== currentState) {
                    currentState = extraReduced.state;
                    ctx.state = currentState;
                }
                if (extraReduced.eventCommitEvidence.length > 0) {
                    eventCommitEvidence.push(...extraReduced.eventCommitEvidence);
                    ctx.eventCommitEvidence = [
                        ...(ctx.eventCommitEvidence ?? []),
                        ...extraReduced.eventCommitEvidence,
                    ];
                }
                appliedEvents = [...appliedEvents, ...extraReduced.appliedEvents];
            }
            // 应用 matchState 变更（如 sys.interaction）
            if (newMatchState) {
                currentState = { ...currentState, sys: newMatchState.sys };
                ctx.state = currentState;
            }
        }
    }

    ctx.events = [...preCommandEvents, ...appliedEvents];
    allEvents.push(...appliedEvents);

    // 5. 执行 Systems.afterEvents hooks -> 更新 state.sys（多轮迭代）
    currentState = runAfterEventsRounds({
        domain, systems, ctx, allEvents, eventCommitEvidence, systemEventsToReduce, random: effectiveRandom,
        maxRounds: DEFAULT_MAX_AFTER_EVENTS_ROUNDS,
    });


    // 6. 检测游戏结束
    currentState = applyGameoverCheck(domain as DomainCore<TCore, Command, GameEvent>, currentState);

    // 7. 持久化教程 sequence cursor
    currentState = persistRandomCursor(currentState);
    currentState = advanceStateRevision(currentState, state);

    return buildResult({
        success: true,
        state: currentState,
        events: allEvents,
    });
}

// ============================================================================
// 回放管线（用于重放事件）
// ============================================================================

export function replayEvents<
    TCore,
    TEvent extends GameEvent = GameEvent
>(
    domain: DomainCore<TCore, Command, TEvent>,
    initialCore: TCore,
    events: TEvent[]
): TCore {
    if (domain.reduceMatchState) {
        throw new Error('该领域需要完整对局状态回放，请使用 replayMatchStateEvents');
    }
    let core = initialCore;
    for (const event of events) {
        core = domain.reduce(core, event);
    }
    return core;
}

/** 回放已提交的领域事件，并保留事件拥有的结算帧状态。 */
export function replayMatchStateEvents<TCore, TEvent extends GameEvent = GameEvent>(
    domain: DomainCore<TCore, Command, TEvent>, initialState: MatchState<TCore>, events: TEvent[],
): MatchState<TCore> {
    return events.reduce((state, event) => event.type.startsWith('SYS_') && event.type !== 'SYS_PHASE_CHANGED'
        ? state : reduceDomainMatchEvent(domain, state, event), initialState);
}
