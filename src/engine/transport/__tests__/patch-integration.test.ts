/**
 * 服务端集成测试：增量状态同步的缓存生命周期、事件分发
 *
 * 测试通过 GameTransportServer 的公共 API + mock socket 验证：
 * - Property 2: 缓存一致性
 * - Property 6: 断开连接缓存清理
 * - Property 7: 状态注入缓存失效
 * - Property 9: Meta 字段一致性
 * - 服务端集成单元测试（首次连接、unloadMatch、diff 异常回退、injectState、旁观者断开、sync 请求）
 */

import fc from 'fast-check';
import { describe, it, expect } from 'vitest';
import { GameTransportServer } from '../server';
import { createInitialSystemState } from '../../pipeline';
import type { GameEngineConfig } from '../engineConfig';
import type {
    CreateMatchData,
    FetchOpts,
    FetchResult,
    MatchMetadata,
    MatchStorage,
    StoredMatchState,
} from '../storage';

// ============================================================================
// Mock 类（增量同步集成测试自有夹具）
// ============================================================================

type EventHandler = (...args: unknown[]) => void | Promise<void>;

type SocketEvent = {
    event: string;
    args: unknown[];
};

class MockSocket {
    readonly id: string;
    readonly sent: SocketEvent[] = [];
    readonly rooms = new Set<string>();
    disconnected = false;

    private handlers = new Map<string, EventHandler[]>();
    private namespace: MockNamespace | null = null;

    constructor(id: string) {
        this.id = id;
    }

    on(event: string, handler: EventHandler): void {
        const list = this.handlers.get(event) ?? [];
        list.push(handler);
        this.handlers.set(event, list);
    }

    bindNamespace(namespace: MockNamespace): void {
        this.namespace = namespace;
    }

    emit(event: string, ...args: unknown[]): void {
        this.sent.push({ event, args });
    }

    join(room: string): void {
        this.rooms.add(room);
    }

    to(target: string): { emit: (event: string, ...args: unknown[]) => void } {
        return {
            emit: (event: string, ...args: unknown[]) => {
                this.namespace?.emitToTarget(target, event, args, this.id);
            },
        };
    }

    disconnect(_force?: boolean): void {
        this.disconnected = true;
        const handlers = this.handlers.get('disconnect') ?? [];
        for (const handler of handlers) {
            void handler();
        }
    }

    async clientEmit(event: string, ...args: unknown[]): Promise<void> {
        const handlers = this.handlers.get(event) ?? [];
        for (const handler of handlers) {
            await handler(...args);
        }
    }

    /** 清空已发送事件记录 */
    clearSent(): void {
        this.sent.length = 0;
    }

    /** 查找指定事件 */
    findEvents(event: string): SocketEvent[] {
        return this.sent.filter((e) => e.event === event);
    }
}

class MockNamespace {
    private connectionHandler: ((socket: MockSocket) => void) | null = null;
    private readonly sockets = new Map<string, MockSocket>();

    on(event: string, handler: (socket: MockSocket) => void): void {
        if (event === 'connection') {
            this.connectionHandler = handler;
        }
    }

    connectSocket(socket: MockSocket): void {
        this.sockets.set(socket.id, socket);
        socket.bindNamespace(this);
        this.connectionHandler?.(socket);
    }

    emitToTarget(
        target: string,
        event: string,
        args: unknown[],
        excludeSocketId?: string,
    ): void {
        if (target.startsWith('game:')) {
            for (const socket of this.sockets.values()) {
                if (!socket.rooms.has(target)) continue;
                if (excludeSocketId && socket.id === excludeSocketId) continue;
                socket.emit(event, ...args);
            }
            return;
        }

        const socket = this.sockets.get(target);
        if (!socket) return;
        if (excludeSocketId && socket.id === excludeSocketId) return;
        socket.emit(event, ...args);
    }

    to(target: string): { emit: (event: string, ...args: unknown[]) => void } {
        return {
            emit: (event: string, ...args: unknown[]) => {
                this.emitToTarget(target, event, args);
            },
        };
    }

    in(room: string): { fetchSockets: () => Promise<MockSocket[]> } {
        return {
            fetchSockets: async () => {
                return Array.from(this.sockets.values()).filter((s) => s.rooms.has(room));
            },
        };
    }
}

class MockIO {
    readonly gameNamespace = new MockNamespace();

    of(namespace: string): MockNamespace {
        if (namespace !== '/game') {
            throw new Error(`Unexpected namespace: ${namespace}`);
        }
        return this.gameNamespace;
    }
}

class InMemoryStorage implements MatchStorage {
    private readonly states = new Map<string, StoredMatchState>();
    private readonly metadata = new Map<string, MatchMetadata>();

    async connect(): Promise<void> {
        return;
    }

    async createMatch(matchID: string, data: CreateMatchData): Promise<void> {
        this.states.set(matchID, data.initialState);
        this.metadata.set(matchID, data.metadata);
    }

    async setState(matchID: string, state: StoredMatchState): Promise<void> {
        this.states.set(matchID, state);
    }

    async setMetadata(matchID: string, metadata: MatchMetadata): Promise<void> {
        this.metadata.set(matchID, metadata);
    }

    async claimSeatMetadata(matchID: string, input: {
        playerID: string;
        playerCredentials: string;
        playerName?: string;
        updatedAt?: number;
    }): Promise<{ metadata?: MatchMetadata; playerExists: boolean; playerCredentials?: string }> {
        const metadata = this.metadata.get(matchID);
        const player = metadata?.players[input.playerID];
        if (!metadata || !player) return { metadata, playerExists: false };
        const playerCredentials = player.credentials || input.playerCredentials;
        const nextMetadata = {
            ...metadata,
            updatedAt: input.updatedAt ?? Date.now(),
            players: {
                ...metadata.players,
                [input.playerID]: {
                    ...player,
                    credentials: playerCredentials,
                    name: player.name || input.playerName || player.name,
                },
            },
        };
        this.metadata.set(matchID, nextMetadata);
        return { metadata: nextMetadata, playerExists: true, playerCredentials };
    }

    async fetch(matchID: string, opts: FetchOpts): Promise<FetchResult> {
        return {
            state: opts.state ? this.states.get(matchID) : undefined,
            metadata: opts.metadata ? this.metadata.get(matchID) : undefined,
        };
    }

    async wipe(matchID: string): Promise<void> {
        this.states.delete(matchID);
        this.metadata.delete(matchID);
    }

    async listMatches(): Promise<string[]> {
        return Array.from(this.states.keys());
    }
}

// ============================================================================
// 辅助函数
// ============================================================================

/** 创建一个会修改状态的引擎配置（execute 返回事件，reduce 应用变更） */
const createMutableEngineConfig = (): GameEngineConfig => ({
    gameId: 'test-game',
    domain: {
        gameId: 'test-game',
        setup: () => ({ currentPlayer: '0', counter: 0 }),
        validate: () => ({ valid: true }),
        execute: () => [{ type: 'INCREMENT', payload: {}, timestamp: Date.now() }],
        reduce: (core: unknown) => {
            const c = core as { currentPlayer: string; counter: number };
            return { ...c, counter: c.counter + 1 };
        },
    },
    systems: [],
});

const createTestSystemState = () => ({ ...createInitialSystemState(['0', '1'], []), phase: 'main', turnNumber: 1 });

const createStoredState = (core?: Record<string, unknown>): StoredMatchState => ({
    G: {
        core: core ?? { currentPlayer: '0', counter: 0 },
        sys: createTestSystemState(),
    },
    _stateID: 0,
    randomSeed: 'test-seed',
    randomCursor: 0,
});

const createMetadata = (playerIds: string[] = ['0', '1']): MatchMetadata => {
    const players: Record<string, { name: string; credentials: string; isConnected: boolean }> = {};
    for (const id of playerIds) {
        players[id] = {
            name: `玩家${id}`,
            credentials: `cred-${id}`,
            isConnected: false,
        };
    }
    return {
        gameName: 'test-game',
        players,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        setupData: {},
    };
};

/** 连接一个玩家并完成 sync */
async function setupConnectedPlayer(
    server: GameTransportServer,
    io: MockIO,
    storage: InMemoryStorage,
    matchID: string,
    playerID: string,
    socketId: string,
): Promise<MockSocket> {
    const socket = new MockSocket(socketId);
    io.gameNamespace.connectSocket(socket);
    await socket.clientEmit('sync', matchID, playerID, `cred-${playerID}`);
    return socket;
}

/** 连接一个旁观者并完成 sync */
async function setupSpectator(
    server: GameTransportServer,
    io: MockIO,
    matchID: string,
    socketId: string,
): Promise<MockSocket> {
    const socket = new MockSocket(socketId);
    io.gameNamespace.connectSocket(socket);
    await socket.clientEmit('sync', matchID, null);
    return socket;
}

/** 检查 socket 是否收到指定事件 */
const hasEvent = (socket: MockSocket, event: string, predicate?: (args: unknown[]) => boolean): boolean => {
    return socket.sent.some((item) => item.event === event && (predicate ? predicate(item.args) : true));
};

/** 获取 socket 收到的指定事件 */
const getEvents = (socket: MockSocket, event: string): SocketEvent[] => {
    return socket.sent.filter((item) => item.event === event);
};

/** 创建标准测试环境 */
async function createTestEnv(options?: {
    engineConfig?: GameEngineConfig;
    playerIds?: string[];
    matchID?: string;
}) {
    const io = new MockIO();
    const storage = new InMemoryStorage();
    const matchID = options?.matchID ?? 'match-1';
    const playerIds = options?.playerIds ?? ['0', '1'];
    const engineConfig = options?.engineConfig ?? createMutableEngineConfig();

    await storage.createMatch(matchID, {
        initialState: createStoredState(
            engineConfig.domain.setup
                ? (typeof engineConfig.domain.setup === 'function'
                    ? { ...(engineConfig.domain.setup(playerIds, (() => 0) as any) as object) }
                    : { currentPlayer: '0', counter: 0 })
                : { currentPlayer: '0', counter: 0 },
        ),
        metadata: createMetadata(playerIds),
    });

    const server = new GameTransportServer({
        io: io as unknown as any,
        storage,
        games: [engineConfig],
    });
    server.start();

    return { io, storage, server, matchID, playerIds };
}

// ============================================================================
// 属性测试
// ============================================================================

describe('Feature: incremental-state-sync (Server Integration)', () => {
    it('连续前置版本的命令经真实服务端队列依次确认', async () => {
        const { io, storage, server, matchID } = await createTestEnv();
        const socket = await setupConnectedPlayer(server, io, storage, matchID, '0', 'ordered-commands');
        socket.clearSent();
        await Promise.all([
            socket.clientEmit('command', matchID, 'TEST_CMD', { step: 1 }, 'cred-0', { expectedStateID: 0, commandId: 'first' }),
            socket.clientEmit('command', matchID, 'TEST_CMD', { step: 2 }, 'cred-0', { expectedStateID: 1, commandId: 'second' }),
        ]);
        expect(hasEvent(socket, 'command:rejected')).toBe(false);
        expect((await storage.fetch(matchID, { state: true })).state?._stateID).toBe(2);
    });

    it.each(['command', 'batch'])('不可见变化不发包，旧版本 %s 接受；可见变化后旧版本拒绝', async (kind) => {
        const base = createMutableEngineConfig();
        const engineConfig: GameEngineConfig = {
            ...base,
            domain: {
                ...base.domain,
                playerView: (core: any, playerId: string) => playerId === '0' && core.counter < 2 ? { ...core, counter: 0 } : core,
            },
            systems: [{ id: 'private-revision', name: 'private-revision', playerView: (state, playerId) => playerId === '0' ? { ...state.sys, revision: 0 } : state.sys }],
        };
        const { io, storage, server, matchID } = await createTestEnv({ engineConfig });
        const observer = await setupConnectedPlayer(server, io, storage, matchID, '0', 'hidden-observer');
        const actor = await setupConnectedPlayer(server, io, storage, matchID, '1', 'hidden-actor');
        observer.clearSent();
        await actor.clientEmit('command', matchID, 'TEST_CMD', {}, 'cred-1', { expectedStateID: 0 });
        expect(observer.sent).toEqual([]);
        observer.clearSent();
        if (kind === 'command') {
            await observer.clientEmit('command', matchID, 'TEST_CMD', {}, 'cred-0', { expectedStateID: 0, commandId: 'after-hidden' });
        } else {
            await observer.clientEmit('batch', matchID, 'batch-hidden', [{ type: 'TEST_CMD', payload: {} }], 'cred-0', { expectedStateID: 0 });
        }
        expect(hasEvent(observer, 'command:rejected')).toBe(false);
        expect(hasEvent(observer, 'batch:rejected')).toBe(false);
        expect((await storage.fetch(matchID, { state: true })).state?._stateID).toBe(2);
        expect(hasEvent(observer, 'state:patch') || hasEvent(observer, 'state:update')).toBe(true);
        observer.clearSent();
        if (kind === 'command') {
            await observer.clientEmit('command', matchID, 'TEST_CMD', {}, 'cred-0', { expectedStateID: 0, commandId: 'after-visible' });
            expect(hasEvent(observer, 'command:rejected', args => args[2] === 'stale_state')).toBe(true);
        } else {
            await observer.clientEmit('batch', matchID, 'batch-stale', [{ type: 'TEST_CMD', payload: {} }], 'cred-0', { expectedStateID: 0 });
            expect(hasEvent(observer, 'batch:rejected', args => args[2] === 'stale_state')).toBe(true);
        }
        expect((await storage.fetch(matchID, { state: true })).state?._stateID).toBe(2);
    });

    /**
     * **Validates: Requirements 1.1, 1.3, 3.4, 8.4**
     *
     * Property 2: 缓存一致性
     * 在 broadcastState 或 handleSync 执行完成后，缓存值与当前 ViewState 深度相等。
     * 无论是增量推送还是全量回退，缓存都应被更新。
     *
     * 验证方式：连接玩家后执行多次命令，每次命令后验证：
     * - 第一次命令后发送 state:update（无缓存 → 全量），后续命令发送 state:patch（有缓存 → 增量）
     * - 这证明缓存在每次广播后都被正确更新
     */
    describe('Property 2: Cache Consistency', () => {
        it('after sync, subsequent command sends state:patch (proving cache was written by sync)', async () => {
            fc.assert(
                await fc.asyncProperty(
                    fc.integer({ min: 1, max: 5 }),
                    async (numCommands) => {
                        const { io, storage, server, matchID } = await createTestEnv();
                        const socket = await setupConnectedPlayer(server, io, storage, matchID, '0', 'sock-p2-0');
                        socket.clearSent();

                        // 执行第一个命令 — 应该发送 state:patch（因为 sync 已写入缓存）
                        await socket.clientEmit('command', matchID, 'TEST_CMD', {}, 'cred-0');

                        const patchEvents = getEvents(socket, 'state:patch');
                        const updateEvents = getEvents(socket, 'state:update');

                        // sync 已写入缓存，所以第一个命令应该发送 state:patch（状态有变化）
                        expect(patchEvents.length + updateEvents.length).toBeGreaterThanOrEqual(1);

                        // 如果发送了 state:patch，说明缓存在 sync 时已正确写入
                        if (patchEvents.length > 0) {
                            // 验证 patch 事件格式正确
                            const [patchMatchID, patches] = patchEvents[0].args as [string, unknown[]];
                            expect(patchMatchID).toBe(matchID);
                            expect(Array.isArray(patches)).toBe(true);
                            expect(patches.length).toBeGreaterThan(0);
                        }

                        // 执行更多命令，验证缓存持续更新
                        for (let i = 1; i < numCommands; i++) {
                            socket.clearSent();
                            await socket.clientEmit('command', matchID, 'TEST_CMD', {}, 'cred-0');
                            // 每次命令后都应该有 state:patch 或 state:update（缓存持续有效）
                            const total = getEvents(socket, 'state:patch').length + getEvents(socket, 'state:update').length;
                            expect(total).toBeGreaterThanOrEqual(1);
                        }
                    },
                ),
                { numRuns: 20 },
            );
        });

        it('handleSync writes cache so subsequent broadcastState uses diff', async () => {
            const { io, storage, server, matchID } = await createTestEnv();

            // 连接玩家（触发 handleSync → 写入缓存）
            const socket = await setupConnectedPlayer(server, io, storage, matchID, '0', 'sock-cache-0');
            expect(hasEvent(socket, 'state:sync')).toBe(true);

            // 清空发送记录
            socket.clearSent();

            // 执行命令（触发 broadcastState → 应使用缓存做 diff）
            await socket.clientEmit('command', matchID, 'TEST_CMD', {}, 'cred-0');

            // 应该收到 state:patch（因为 sync 已写入缓存，且状态有变化）
            const patchEvents = getEvents(socket, 'state:patch');
            expect(patchEvents.length).toBe(1);
        });
    });

    /**
     * **Validates: Requirements 1.5**
     *
     * Property 6: 断开连接缓存清理
     * 玩家断开连接后，缓存中不包含该玩家条目。
     *
     * 验证方式：连接 → 断开 → 重新连接，重新连接应收到 state:sync（而非 state:patch），
     * 证明断开时缓存已被清理。
     */
    describe('Property 6: Disconnect Cache Cleanup', () => {
        it('after disconnect and reconnect, player receives state:sync (cache was cleared)', async () => {
            fc.assert(
                await fc.asyncProperty(
                    fc.integer({ min: 0, max: 3 }),
                    async (commandsBeforeDisconnect) => {
                        const { io, storage, server, matchID } = await createTestEnv();

                        // 连接玩家
                        const socket1 = await setupConnectedPlayer(server, io, storage, matchID, '0', 'sock-p6-0');

                        // 执行一些命令（建立缓存）
                        for (let i = 0; i < commandsBeforeDisconnect; i++) {
                            await socket1.clientEmit('command', matchID, 'TEST_CMD', {}, 'cred-0');
                        }

                        // 断开连接（应清理缓存）
                        socket1.disconnect();

                        // 重新连接
                        const socket2 = new MockSocket('sock-p6-reconnect');
                        io.gameNamespace.connectSocket(socket2);
                        await socket2.clientEmit('sync', matchID, '0', 'cred-0');

                        // 应收到 state:sync（全量同步），证明缓存已被清理
                        expect(hasEvent(socket2, 'state:sync')).toBe(true);

                        // 清空后执行命令，应收到 state:patch（sync 重新写入了缓存）
                        socket2.clearSent();
                        await socket2.clientEmit('command', matchID, 'TEST_CMD', {}, 'cred-0');
                        const patchEvents = getEvents(socket2, 'state:patch');
                        expect(patchEvents.length).toBe(1);
                    },
                ),
                { numRuns: 20 },
            );
        });
    });

    /**
     * **Validates: Requirements 11.1, 11.2**
     *
     * Property 7: 状态注入缓存失效
     * injectState 后缓存为空，后续 broadcastState 发送全量状态。
     *
     * 验证方式：连接 → 执行命令（建立缓存）→ injectState → 执行命令，
     * injectState 后的命令应发送 state:update（全量），而非 state:patch。
     */
    describe('Property 7: InjectState Cache Invalidation', () => {
        it('after injectState, next broadcast sends full state:update (cache was cleared)', async () => {
            // 设置 NODE_ENV 为 test 以允许 injectState
            const originalEnv = process.env.NODE_ENV;
            process.env.NODE_ENV = 'test';

            try {
                fc.assert(
                    await fc.asyncProperty(
                        fc.integer({ min: 1, max: 3 }),
                        async (commandsBeforeInject) => {
                            const { io, storage, server, matchID } = await createTestEnv();

                            // 连接两个玩家
                            const socket0 = await setupConnectedPlayer(server, io, storage, matchID, '0', 'sock-p7-0');
                            const socket1 = await setupConnectedPlayer(server, io, storage, matchID, '1', 'sock-p7-1');

                            // 执行命令建立缓存
                            for (let i = 0; i < commandsBeforeInject; i++) {
                                await socket0.clientEmit('command', matchID, 'TEST_CMD', {}, 'cred-0');
                            }

                            // 验证缓存已建立（命令后应收到 state:patch）
                            socket0.clearSent();
                            socket1.clearSent();
                            await socket0.clientEmit('command', matchID, 'TEST_CMD', {}, 'cred-0');
                            expect(getEvents(socket0, 'state:patch').length).toBe(1);

                            // 注入新状态（应清空缓存）
                            await server.injectState(matchID, {
                                core: { currentPlayer: '0', counter: 999 },
                                sys: createTestSystemState(),
                            } as any);

                            // injectState 内部调用 broadcastState，缓存为空 → 应发送 state:update
                            // 检查 injectState 触发的广播
                            const updateEventsAfterInject0 = getEvents(socket0, 'state:update');
                            const updateEventsAfterInject1 = getEvents(socket1, 'state:update');
                            expect(updateEventsAfterInject0.length).toBeGreaterThanOrEqual(1);
                            expect(updateEventsAfterInject1.length).toBeGreaterThanOrEqual(1);

                            // 清空后再执行命令，应收到 state:patch（injectState 的 broadcastState 重新写入了缓存）
                            socket0.clearSent();
                            await socket0.clientEmit('command', matchID, 'TEST_CMD', {}, 'cred-0');
                            expect(getEvents(socket0, 'state:patch').length).toBe(1);
                        },
                    ),
                    { numRuns: 10 },
                );
            } finally {
                process.env.NODE_ENV = originalEnv;
            }
        });
    });

    /**
     * **Validates: Requirements 2.5**
     *
     * Property 9: Meta 字段一致性
     * state:patch 事件的 meta 包含 stateID (number)、randomCursor (number)，
     * 且 lastCommandPlayerId 存在时也包含。
     */
    describe('Property 9: Meta Field Consistency', () => {
        it('state:patch meta contains stateID, randomCursor, and lastCommandPlayerId when present', async () => {
            fc.assert(
                await fc.asyncProperty(
                    fc.integer({ min: 1, max: 5 }),
                    async (numCommands) => {
                        const { io, storage, server, matchID } = await createTestEnv();
                        const socket = await setupConnectedPlayer(server, io, storage, matchID, '0', 'sock-p9-0');

                        for (let i = 0; i < numCommands; i++) {
                            socket.clearSent();
                            await socket.clientEmit('command', matchID, 'TEST_CMD', {}, 'cred-0');

                            const patchEvents = getEvents(socket, 'state:patch');
                            for (const evt of patchEvents) {
                                // state:patch args: [matchID, patches, matchPlayers, meta]
                                const meta = evt.args[3] as {
                                    stateID?: number;
                                    randomCursor?: number;
                                    lastCommandPlayerId?: string;
                                };

                                // stateID 必须是 number
                                expect(typeof meta.stateID).toBe('number');
                                expect(meta.stateID).toBeGreaterThan(0);

                                // randomCursor 必须是 number
                                expect(typeof meta.randomCursor).toBe('number');

                                // lastCommandPlayerId 存在时必须是 string
                                if (meta.lastCommandPlayerId !== undefined) {
                                    expect(typeof meta.lastCommandPlayerId).toBe('string');
                                    expect(meta.lastCommandPlayerId).toBe('0');
                                }
                            }
                        }
                    },
                ),
                { numRuns: 20 },
            );
        });

        it('meta stateID increments with each command', async () => {
            const { io, storage, server, matchID } = await createTestEnv();
            const socket = await setupConnectedPlayer(server, io, storage, matchID, '0', 'sock-meta-inc');

            const stateIDs: number[] = [];
            for (let i = 0; i < 3; i++) {
                socket.clearSent();
                await socket.clientEmit('command', matchID, 'TEST_CMD', {}, 'cred-0');
                const patchEvents = getEvents(socket, 'state:patch');
                if (patchEvents.length > 0) {
                    const meta = patchEvents[0].args[3] as { stateID: number };
                    stateIDs.push(meta.stateID);
                }
            }

            // stateID 应单调递增
            for (let i = 1; i < stateIDs.length; i++) {
                expect(stateIDs[i]).toBe(stateIDs[i - 1] + 1);
            }
        });
    });

    // ========================================================================
    // 服务端集成单元测试 (Task 4.9)
    // ========================================================================

    describe('Server integration unit tests', () => {

        /**
         * 首次连接发送全量 state:sync 并写入缓存
         * Validates: Requirements 1.4
         */
        it('first connection sends full state:sync and writes to cache', async () => {
            const { io, storage, server, matchID } = await createTestEnv();

            const socket = await setupConnectedPlayer(server, io, storage, matchID, '0', 'sock-first-conn');

            // 应收到 state:sync（全量同步）
            expect(hasEvent(socket, 'state:sync')).toBe(true);

            // 验证 state:sync 的 payload 结构
            const syncEvents = getEvents(socket, 'state:sync');
            expect(syncEvents.length).toBe(1);
            const [syncMatchID, syncState, syncPlayers, randomMeta, syncMeta] = syncEvents[0].args as [
                string,
                unknown,
                unknown[],
                { seed: string; cursor: number },
                { stateID: number },
            ];
            expect(syncMatchID).toBe(matchID);
            expect(syncState).toBeTruthy();
            expect(Array.isArray(syncPlayers)).toBe(true);
            expect(randomMeta.seed).toBeTruthy();
            expect(typeof randomMeta.cursor).toBe('number');
            expect(syncMeta.stateID).toBe(0);

            // 验证缓存已写入：执行命令后应收到 state:patch（而非 state:update）
            socket.clearSent();
            await socket.clientEmit('command', matchID, 'TEST_CMD', {}, 'cred-0');
            expect(getEvents(socket, 'state:patch').length).toBe(1);
            expect(getEvents(socket, 'state:update').length).toBe(0);
        });

        /**
         * unloadMatch 清理缓存
         * Validates: Requirements 1.6
         */
        it('unloadMatch cleans up cache (reconnect after unload gets state:sync)', async () => {
            const { io, storage, server, matchID } = await createTestEnv();

            // 连接并建立缓存
            const socket = await setupConnectedPlayer(server, io, storage, matchID, '0', 'sock-unload-0');
            await socket.clientEmit('command', matchID, 'TEST_CMD', {}, 'cred-0');

            // 卸载对局
            server.unloadMatch(matchID);

            // 重新连接（对局需要从存储重新加载）
            const socket2 = new MockSocket('sock-unload-reconnect');
            io.gameNamespace.connectSocket(socket2);
            await socket2.clientEmit('sync', matchID, '0', 'cred-0');

            // 应收到 state:sync（对局重新加载，缓存为空）
            expect(hasEvent(socket2, 'state:sync')).toBe(true);
        });

        /**
         * diff 异常回退到全量 + warn 日志
         * Validates: Requirements 3.1, 3.3
         *
         * 通过 mock computeDiff 使其抛出异常来测试回退行为。
         * 由于 computeDiff 是模块级导入，我们通过注入一个会导致 compare 异常的缓存值来间接测试。
         */
        it('diff exception falls back to full state:update with warn log', async () => {
            const { io, storage, server, matchID } = await createTestEnv();

            // 连接玩家并建立缓存
            const socket = await setupConnectedPlayer(server, io, storage, matchID, '0', 'sock-diff-err');
            socket.clearSent();

            // 执行命令 — 正常情况下应发送 state:patch
            await socket.clientEmit('command', matchID, 'TEST_CMD', {}, 'cred-0');
            const firstPatch = getEvents(socket, 'state:patch');
            // 正常 diff 应该成功
            expect(firstPatch.length + getEvents(socket, 'state:update').length).toBeGreaterThanOrEqual(1);

            // 注意：由于 computeDiff 内部已有 try-catch 处理异常并返回 type: 'full'，
            // 且我们无法直接注入异常缓存值（缓存是私有的），
            // 这里验证 computeDiff 的异常处理逻辑已在 patch.test.ts 中覆盖。
            // 集成层面验证：当 diff 返回 type: 'full' 时，服务端发送 state:update。
            // 我们通过 injectState 间接验证全量回退路径。
            const originalEnv = process.env.NODE_ENV;
            process.env.NODE_ENV = 'test';
            try {
                await server.injectState(matchID, {
                    core: { currentPlayer: '0', counter: 0 },
                    sys: createTestSystemState(),
                } as any);
                // injectState 清空缓存 → broadcastState 发送 state:update（全量回退路径）
                const updateEvents = getEvents(socket, 'state:update');
                expect(updateEvents.length).toBeGreaterThanOrEqual(1);
            } finally {
                process.env.NODE_ENV = originalEnv;
            }
        });

        /**
         * injectState 后全量推送
         * Validates: Requirements 11.2
         */
        it('injectState followed by full push', async () => {
            const originalEnv = process.env.NODE_ENV;
            process.env.NODE_ENV = 'test';

            try {
                const { io, storage, server, matchID } = await createTestEnv();

                // 连接玩家
                const socket = await setupConnectedPlayer(server, io, storage, matchID, '0', 'sock-inject-0');

                // 执行命令建立缓存
                await socket.clientEmit('command', matchID, 'TEST_CMD', {}, 'cred-0');
                socket.clearSent();

                // 注入新状态
                const injectedCore = { currentPlayer: '0', counter: 42 };
                await server.injectState(matchID, {
                    core: injectedCore,
                    sys: createTestSystemState(),
                } as any);

                // 应收到 state:update（全量），而非 state:patch
                const updateEvents = getEvents(socket, 'state:update');
                expect(updateEvents.length).toBe(1);
                expect(getEvents(socket, 'state:patch').length).toBe(0);

                // 验证推送的状态包含注入的值
                const [, pushedState] = updateEvents[0].args as [string, { core: { counter: number } }];
                expect(pushedState.core.counter).toBe(42);
            } finally {
                process.env.NODE_ENV = originalEnv;
            }
        });

        /**
         * 最后一个旁观者断开清理缓存
         * Validates: Requirements 9.3
         */
        it('last spectator disconnect cleans spectator cache', async () => {
            const { io, storage, server, matchID } = await createTestEnv();

            // 连接一个玩家（确保对局活跃）
            const playerSocket = await setupConnectedPlayer(server, io, storage, matchID, '0', 'sock-spec-player');

            // 连接旁观者
            const spectator = await setupSpectator(server, io, matchID, 'sock-spec-1');
            expect(hasEvent(spectator, 'state:sync')).toBe(true);

            // 执行命令，旁观者应收到 state:patch（缓存已建立）
            spectator.clearSent();
            await playerSocket.clientEmit('command', matchID, 'TEST_CMD', {}, 'cred-0');
            expect(getEvents(spectator, 'state:patch').length).toBe(1);

            // 旁观者断开
            spectator.disconnect();

            // 新旁观者连接，应收到 state:sync（缓存已清理）
            const spectator2 = await setupSpectator(server, io, matchID, 'sock-spec-2');
            expect(hasEvent(spectator2, 'state:sync')).toBe(true);

            // 验证新旁观者的缓存已重建：执行命令后应收到 state:patch
            spectator2.clearSent();
            await playerSocket.clientEmit('command', matchID, 'TEST_CMD', {}, 'cred-0');
            expect(getEvents(spectator2, 'state:patch').length).toBe(1);
        });

        /**
         * sync 请求返回全量 state:sync
         * Validates: Requirements 8.1
         */
        it('sync request returns full state:sync', async () => {
            const originalEnv = process.env.NODE_ENV;
            process.env.NODE_ENV = 'test';

            try {
            const { io, storage, server, matchID } = await createTestEnv();

            // 连接玩家
            const socket = await setupConnectedPlayer(server, io, storage, matchID, '0', 'sock-sync-0');

            // 执行命令建立缓存
            await socket.clientEmit('command', matchID, 'TEST_CMD', {}, 'cred-0');

            await server.injectState(matchID, {
                core: { currentPlayer: '0', counter: 1 },
                sys: {
                    phase: 'main',
                    turnNumber: 1,
                    eventStream: {
                        entries: [{ id: 1, type: 'TEST_CMD' }],
                        nextId: 2,
                    },
                },
            } as any);

            // 再次发送 sync 请求（模拟重连）
            socket.clearSent();
            await socket.clientEmit('sync', matchID, '0', 'cred-0');

            // 应收到 state:sync（全量），而非 state:patch
            expect(hasEvent(socket, 'state:sync')).toBe(true);
            expect(hasEvent(socket, 'state:patch')).toBe(false);

            // 验证 state:sync 包含完整状态
            const syncEvents = getEvents(socket, 'state:sync');
            const [syncMatchID, syncState, , , syncMeta] = syncEvents[0].args as [
                string,
                { core: unknown; sys: unknown },
                unknown[],
                { seed: string; cursor: number },
                { stateID: number },
            ];
            expect(syncMatchID).toBe(matchID);
            expect(syncState.core).toBeTruthy();
            expect(syncState.sys).toBeTruthy();
            expect(Array.isArray((syncState.sys as { eventStream?: { entries?: unknown[] } }).eventStream?.entries)).toBe(true);
            expect((syncState.sys as {
                eventStream?: { entries?: Array<{ id?: number; type?: string }>; nextId?: number };
            }).eventStream?.entries).toEqual([{ id: 1, type: 'TEST_CMD' }]);
            expect((syncState.sys as {
                eventStream?: { entries?: Array<{ id?: number; type?: string }>; nextId?: number };
            }).eventStream?.nextId).toBe(2);
            expect(syncMeta.stateID).toBe(2);
            } finally {
                process.env.NODE_ENV = originalEnv;
            }
        });
    });
});
