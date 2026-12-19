import { describe, expect, it } from 'vitest';
import { createServer } from 'node:http';
import { Server as SocketServer } from 'socket.io';
import { io as connectClient } from 'socket.io-client';
import { GameTransportServer } from '../../../engine/transport/server';
import { InMemoryStorage, MockIO, MockSocket } from '../../../engine/transport/__tests__/helpers/serverTestHarness';
import engineConfig from '../game';
import { UnmatchedDomain } from '../domain';
import { buildUnmatchedAiLegalActions } from '../ai';
import type { UnmatchedCommand, UnmatchedCore } from '../domain/core-types';
import type { MatchState, RandomFn } from '../../../engine/types';

describe('Unmatched 权威在线传输', () => {
    it('支持四席 2v2 房间并为每个座位裁剪独立视图', async () => {
        const io = new MockIO();
        const storage = new InMemoryStorage();
        const server = new GameTransportServer({ io: io as never, storage, games: [engineConfig],
            authenticate: async (_matchId, playerId, credentials, metadata) => metadata.players[playerId]?.credentials === credentials });
        const initial = await server.setupMatch('unmatched-2v2', 'unmatched', ['0', '1', '2', '3'], '2v2-seed', {
            decks: ['AliceDeck', 'MedusaDeck', 'KingArthurDeck', 'SinbadDeck'], quickStart: true,
        });
        expect(initial).toBeTruthy();
        await storage.createMatch('unmatched-2v2', {
            initialState: { G: initial!.state, _stateID: 0, randomSeed: '2v2-seed', randomCursor: initial!.randomCursor },
            metadata: { gameName: 'unmatched', createdAt: 1, updatedAt: 1, setupData: { quickStart: true }, players: Object.fromEntries(['0', '1', '2', '3'].map(seat => [seat, { name: seat, credentials: `cred-${seat}`, isConnected: false }])) },
        });
        server.start();
        const sockets = ['0', '1', '2', '3'].map(id => new MockSocket(`2v2-${id}`));
        for (const socket of sockets) io.gameNamespace.connectSocket(socket);
        for (let i = 0; i < sockets.length; i++) await sockets[i].clientEmit('sync', 'unmatched-2v2', String(i), `cred-${i}`);
        const views = sockets.map(socket => (socket.sent.find(e => e.event === 'state:sync')?.args[1] as any).core);
        expect(views.map(core => Object.keys(core.views))).toEqual([['0'], ['1'], ['2'], ['3']]);
        expect(views[0].views?.['0']?.players).toHaveLength(4);
    });

    it('建房、同步两个座位与观众，拒绝越权并裁剪事件和私有状态', async () => {
        const io = new MockIO();
        const storage = new InMemoryStorage();
        const server = new GameTransportServer({ io: io as never, storage, games: [engineConfig],
            authenticate: async (_matchId, playerId, credentials, metadata) => metadata.players[playerId]?.credentials === credentials });
        const initial = await server.setupMatch('unmatched-test', 'unmatched', ['0', '1'], 'public-platform-seed', { quickStart: true });
        expect(initial).toBeTruthy();
        await storage.createMatch('unmatched-test', {
            initialState: { G: initial!.state, _stateID: 0, randomSeed: 'public-platform-seed', randomCursor: initial!.randomCursor },
            metadata: { gameName: 'unmatched', createdAt: 1, updatedAt: 1, setupData: { quickStart: true }, players: {
                '0': { name: 'A', credentials: 'cred-0', isConnected: false },
                '1': { name: 'B', credentials: 'cred-1', isConnected: false },
            } },
        });
        server.start();
        const a = new MockSocket('unmatched-a');
        const b = new MockSocket('unmatched-b');
        const spectator = new MockSocket('unmatched-spectator');
        for (const socket of [a, b, spectator]) io.gameNamespace.connectSocket(socket);
        await a.clientEmit('sync', 'unmatched-test', '0', 'cred-0');
        await b.clientEmit('sync', 'unmatched-test', '1', 'cred-1');
        await spectator.clientEmit('sync', 'unmatched-test', null);
        const sync = (socket: MockSocket) => socket.sent.find(e => e.event === 'state:sync')?.args[1] as any;
        expect(Object.keys(sync(a).core.views)).toEqual(['0']);
        expect(Object.keys(sync(b).core.views)).toEqual(['1']);
        expect(Object.keys(sync(spectator).core.views)).toEqual(['spectator']);
        expect(sync(a).core.seed).toBe(0);
        expect(a.sent.find(e => e.event === 'state:sync')?.args[3]).toBeNull();
        const pending = sync(a).core.views['0'].pendingSelection;
        const payload = { choice: { spaceId: pending.options[0].spaceId } };
        await b.clientEmit('command', 'unmatched-test', 'UNMATCHED_SUBMIT_CHOICE', payload, 'cred-1');
        expect((await storage.fetch('unmatched-test', { state: true })).state?._stateID).toBe(0);
        await a.clientEmit('command', 'unmatched-test', 'UNMATCHED_SUBMIT_CHOICE', payload, 'cred-0');
        expect((await storage.fetch('unmatched-test', { state: true })).state?._stateID).toBe(1);
        for (let i = 0; i < 5; i++) {
            const current = (await storage.fetch('unmatched-test', { state: true })).state!.G.core as any;
            if (current.activeSeatId !== '1') break;
            const next = current.views['1'].pendingSelection;
            if (next.type !== 'PlaceSidekick') break;
            await b.clientEmit('command', 'unmatched-test', 'UNMATCHED_SUBMIT_CHOICE', { choice: { spaceId: next.options[0].spaceId } }, 'cred-1');
        }
        const reconnected = new MockSocket('unmatched-b-reconnect');
        io.gameNamespace.connectSocket(reconnected);
        await reconnected.clientEmit('sync', 'unmatched-test', '1', 'cred-1');
        const view = sync(reconnected);
        expect(view.core.commandHistory).toEqual([]);
        expect(view.core.seed).toBe(0);
        expect(view.sys.eventStream.entries.every((entry: any) => !JSON.stringify(entry).includes('nextCore'))).toBe(true);
        expect(view.sys.eventStream.entries.every((entry: any) => !JSON.stringify(entry).includes('nextViews'))).toBe(true);
        expect(view.sys.undo.snapshots).toEqual([]);
        expect(view.sys.undo.snapshotCount).toBeGreaterThan(0);
        const otherHand = view.core.views['1'].players.find((player: any) => player.id === 'P1');
        expect(otherHand.handCount).toBeGreaterThan(0);
        expect(otherHand.hand).toEqual([]);
    });

    it('通过真实 Socket.IO 连接同步并提交座位命令', async () => {
        const http = createServer();
        const io = new SocketServer(http);
        const storage = new InMemoryStorage();
        const server = new GameTransportServer({ io, storage, games: [engineConfig],
            authenticate: async (_matchId, playerId, credentials, metadata) => metadata.players[playerId]?.credentials === credentials });
        const initial = (await server.setupMatch('wire-match', 'unmatched', ['0', '1'], 'wire-seed', { quickStart: true }))!;
        await storage.createMatch('wire-match', {
            initialState: { G: initial.state, _stateID: 0, randomSeed: 'wire-seed', randomCursor: initial.randomCursor },
            metadata: { gameName: 'unmatched', createdAt: 1, updatedAt: 1, setupData: { quickStart: true }, players: {
                '0': { name: 'A', credentials: 'cred-0', isConnected: false },
                '1': { name: 'B', credentials: 'cred-1', isConnected: false },
            } },
        });
        server.start();
        await new Promise<void>(resolve => http.listen(0, '127.0.0.1', resolve));
        const address = http.address();
        if (!address || typeof address === 'string') throw new Error('missing test port');
        const url = `http://127.0.0.1:${address.port}/game`;
        const a = connectClient(url, { transports: ['websocket'], forceNew: true });
        const b = connectClient(url, { transports: ['websocket'], forceNew: true });
        try {
            await Promise.all([new Promise<void>(resolve => a.on('connect', () => resolve())), new Promise<void>(resolve => b.on('connect', () => resolve()))]);
            const sync = (client: typeof a, seat: string) => new Promise<any>(resolve => {
                client.once('state:sync', (_id, view, _players, randomMeta) => resolve({ view, randomMeta }));
                client.emit('sync', 'wire-match', seat, `cred-${seat}`);
            });
            const [aSync, bSync] = await Promise.all([sync(a, '0'), sync(b, '1')]);
            expect(aSync.randomMeta).toBeNull();
            expect(Object.keys(aSync.view.core.views)).toEqual(['0']);
            expect(Object.keys(bSync.view.core.views)).toEqual(['1']);
            const choice = { spaceId: aSync.view.core.views['0'].pendingSelection.options[0].spaceId };
            const updated = new Promise<void>(resolve => a.once('state:patch', () => resolve()));
            a.emit('command', 'wire-match', 'UNMATCHED_SUBMIT_CHOICE', { choice }, 'cred-0');
            await updated;
            expect((await storage.fetch('wire-match', { state: true })).state?._stateID).toBe(1);
        } finally {
            a.disconnect(); b.disconnect();
            await new Promise<void>(resolve => io.close(() => resolve()));
        }
    }, 20000);

    it('真实教程推进到暗牌防御时，在线防守者与观众都收不到攻击牌', async () => {
        const io = new MockIO();
        const storage = new InMemoryStorage();
        const server = new GameTransportServer({ io: io as never, storage, games: [engineConfig],
            authenticate: async (_matchId, playerId, credentials, metadata) => metadata.players[playerId]?.credentials === credentials });
        const initial = (await server.setupMatch('combat-match', 'unmatched', ['0', '1'], 'combat-seed', { tutorial: true }))!;
        let current = initial.state as MatchState<UnmatchedCore>;
        const random: RandomFn = { random: () => 0.5, d: () => 1, range: min => min, shuffle: array => array };
        for (let i = 0; i < 80; i++) {
            const pending = (current.core.views['1'] as any)?.pendingSelection;
            if (pending?.type === 'ChooseDefense') break;
            const seat = current.core.activeSeatId!;
            const visible = { ...current, core: { ...current.core, ...UnmatchedDomain.playerView!(current.core, seat) } };
            const actions = buildUnmatchedAiLegalActions({ playerId: seat, state: visible });
            expect(actions.length).toBeGreaterThan(0);
            const command = { ...actions[0].commands[0], playerId: seat } as UnmatchedCommand;
            expect(UnmatchedDomain.validate(current, command).valid).toBe(true);
            current = { ...current, core: UnmatchedDomain.execute(current, command, random).reduce(UnmatchedDomain.reduce, current.core) };
        }
        const attackerView = current.core.views['0'] as any;
        expect((current.core.views['1'] as any).pendingSelection.type).toBe('ChooseDefense');
        const secretId = attackerView.combat.attackCardId;
        expect(secretId).toBeTruthy();
        await storage.createMatch('combat-match', {
            initialState: { G: current, _stateID: 0, randomSeed: 'combat-seed', randomCursor: initial.randomCursor },
            metadata: { gameName: 'unmatched', createdAt: 1, updatedAt: 1, setupData: { tutorial: true }, players: {
                '0': { name: 'A', credentials: 'cred-0', isConnected: false },
                '1': { name: 'B', credentials: 'cred-1', isConnected: false },
            } },
        });
        server.start();
        const defender = new MockSocket('combat-defender');
        const observer = new MockSocket('combat-observer');
        io.gameNamespace.connectSocket(defender); io.gameNamespace.connectSocket(observer);
        await defender.clientEmit('sync', 'combat-match', '1', 'cred-1');
        await observer.clientEmit('sync', 'combat-match', null);
        for (const socket of [defender, observer]) {
            const view = socket.sent.find(event => event.event === 'state:sync')?.args[1] as any;
            expect(view).toBeTruthy();
            expect(JSON.stringify(view)).not.toContain(secretId);
            expect(view.core.commandHistory).toEqual([]);
        }
    });
});
