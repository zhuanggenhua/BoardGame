// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameTransportClientConfig } from '../client';
import { useGameProviderRuntime } from '../useGameProviderRuntime';
import { TicTacToeDomain } from '../../../games/tictactoe/domain';
import { createInitialSystemState } from '../../pipeline';
import { ticTacToeLatencyConfig } from '../../../games/tictactoe/latencyConfig';
import type { GameEngineConfig } from '../engineConfig';
import { getCurrentGameFeedbackDiagnosticContext, setCurrentGameFeedbackContext } from '../../../lib/feedback/gameFeedbackContext';
import { __resetAppVisibilityForTests } from '../../../lib/mobile/appVisibility';

const network = vi.hoisted(() => ({ config: null as GameTransportClientConfig | null, send: vi.fn(() => true), sendBatch: vi.fn(() => true), resync: vi.fn(), canSend: true, syncing: false }));
vi.mock('../client', () => ({ GameTransportClient: class {
    lastReceivedStateID = 0;
    isConnected = true;
    constructor(config: GameTransportClientConfig) { network.config = config; }
    connect() {}
    disconnect() {}
    canSendCommand() { return network.canSend; }
    get isSyncInFlight() { return network.syncing; }
    requestAdminDebugAccess() {}
    updateLatestState() {}
    sendCommand = network.send;
    sendBatch = network.sendBatch;
    resync = network.resync;
} }));

const engineConfig: GameEngineConfig = { gameId: 'tictactoe', domain: TicTacToeDomain, systems: [], minPlayers: 2, maxPlayers: 2 };
const initial = () => ({ core: TicTacToeDomain.setup(['0', '1'], {} as never), sys: createInitialSystemState(['0', '1'], [], 'test') });
beforeEach(() => { network.send.mockClear(); network.sendBatch.mockClear(); network.resync.mockClear(); network.config = null; network.canSend = true; network.syncing = false; __resetAppVisibilityForTests(); });
afterEach(() => { setCurrentGameFeedbackContext(null); vi.restoreAllMocks(); __resetAppVisibilityForTests(); });

describe('公开联机派发的权威版本前置条件', () => {
    it('同步超时后点击重新发起同步，权威状态到达前不发送命令', () => {
        const { result } = renderHook(() => useGameProviderRuntime({ server: 'test', matchId: 'test', playerId: '0', engineConfig }));
        act(() => network.config!.onStateUpdate!(initial(), [], { stateID: 0 }));
        act(() => network.config!.onError!('player_mismatch'));
        network.resync.mockClear();
        network.canSend = false;
        act(() => network.config!.onError!('sync_timeout'));
        act(() => expect(result.current.value.dispatch('CLICK_CELL', { cellId: 0 })).toBe(false));
        expect(network.resync).toHaveBeenCalledOnce();
        expect(network.resync).toHaveBeenCalledWith({ force: true });
        expect(network.send).not.toHaveBeenCalled();
        network.syncing = true;
        act(() => expect(result.current.value.dispatch('CLICK_CELL', { cellId: 0 })).toBe(false));
        expect(network.resync).toHaveBeenCalledOnce();
        network.syncing = false;
        network.canSend = true;
        act(() => network.config!.onStateUpdate!(initial(), [], { stateID: 1 }));
        act(() => expect(result.current.value.dispatch('CLICK_CELL', { cellId: 0 })).toBe(true));
        expect(network.send).toHaveBeenCalledOnce();
    });
    it('普通窗口 focus 不吞点击，隐藏后恢复则同步', () => {
        let visibility: DocumentVisibilityState = 'visible';
        vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
        const { result } = renderHook(() => useGameProviderRuntime({ server: 'test', matchId: 'test', playerId: '0', engineConfig }));
        act(() => {
            window.dispatchEvent(new Event('focus'));
            expect(result.current.value.dispatch('CLICK_CELL', { cellId: 0 })).toBe(true);
        });
        expect(network.send).toHaveBeenCalledTimes(1);
        expect(network.resync).not.toHaveBeenCalled();
        visibility = 'hidden';
        act(() => document.dispatchEvent(new Event('visibilitychange')));
        visibility = 'visible';
        act(() => document.dispatchEvent(new Event('visibilitychange')));
        expect(network.resync).toHaveBeenCalledWith({ force: true });
    });

    it('切屏恢复同步与切换房间后重置传输版本基线，不沿用旧的高水位版本', () => {
        let visibility: DocumentVisibilityState = 'visible';
        vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
        const { result, rerender } = renderHook(
            ({ matchId }) => useGameProviderRuntime({ server: 'test', matchId, playerId: '0', engineConfig }),
            { initialProps: { matchId: 'match-a' } },
        );
        act(() => network.config!.onStateUpdate!(initial(), [{ id: 0 }, { id: 1 }], { stateID: 0 }));
        act(() => {
            expect(result.current.value.dispatch('CLICK_CELL', { cellId: 0 })).toBe(true);
            expect(result.current.value.dispatch('CLICK_CELL', { cellId: 1 })).toBe(true);
        });
        expect(network.send).toHaveBeenLastCalledWith('CLICK_CELL', { cellId: 1 }, expect.objectContaining({ expectedStateID: 1 }));

        visibility = 'hidden';
        act(() => document.dispatchEvent(new Event('visibilitychange')));
        visibility = 'visible';
        act(() => document.dispatchEvent(new Event('visibilitychange')));
        act(() => network.config!.onStateUpdate!(initial(), [{ id: 0 }, { id: 1 }], { stateID: 0 }));
        act(() => { expect(result.current.value.dispatch('CLICK_CELL', { cellId: 2 })).toBe(true); });
        expect(network.send).toHaveBeenLastCalledWith('CLICK_CELL', { cellId: 2 }, expect.objectContaining({ expectedStateID: 0 }));

        act(() => { expect(result.current.value.dispatch('CLICK_CELL', { cellId: 3 })).toBe(true); });
        expect(network.send).toHaveBeenLastCalledWith('CLICK_CELL', { cellId: 3 }, expect.objectContaining({ expectedStateID: 1 }));

        rerender({ matchId: 'match-b' });
        act(() => network.config!.onStateUpdate!(initial(), [{ id: 0 }, { id: 1 }], { stateID: 0 }));
        act(() => { expect(result.current.value.dispatch('CLICK_CELL', { cellId: 4 })).toBe(true); });
        expect(network.send).toHaveBeenLastCalledWith('CLICK_CELL', { cellId: 4 }, expect.objectContaining({ expectedStateID: 0 }));
    });

    it('已关联拒绝及普通错误恢复后的迟到确认不再次同步', () => {
        const { result } = renderHook(() => useGameProviderRuntime({ server: 'test', matchId: 'test', playerId: '0', engineConfig }));
        act(() => result.current.value.dispatch('CLICK_CELL', { cellId: 0 }));
        const firstId = (network.send.mock.calls as unknown as Array<[string, unknown, { commandId: string }]>)[0][2].commandId;
        act(() => network.config!.onCommandRejected!(firstId, 'stale_state'));
        const afterRejection = network.resync.mock.calls.length;
        act(() => network.config!.onCommandResult!(firstId, false));
        expect(network.resync).toHaveBeenCalledTimes(afterRejection);
        act(() => network.config!.onSyncSettled!());
        act(() => network.config!.onError!('player_mismatch'));
        const afterError = network.resync.mock.calls.length;
        const retryId = (network.send.mock.calls as unknown as Array<[string, unknown, { commandId: string }]>)[1][2].commandId;
        act(() => network.config!.onStateUpdate!(initial(), [], { stateID: 1 }));
        act(() => network.config!.onCommandResult!(retryId, false));
        expect(network.resync).toHaveBeenCalledTimes(afterError);
    });

    it('批处理中的预测命令及紧随的立即命令按发送顺序分配版本', () => {
        const testEngine: GameEngineConfig = {
            gameId: 'batch-precondition',
            domain: {
                gameId: 'batch-precondition',
                setup: () => ({ count: 0 }),
                validate: () => ({ valid: true }),
                execute: () => [{ type: 'INCREMENT', payload: {}, timestamp: 0 }],
                reduce: (core: any) => ({ count: core.count + 1 }),
            },
            systems: [],
        };
        const config = {
            optimistic: { enabled: true, commandDeterminism: { TOGGLE_DIE_LOCK: 'deterministic' as const, ROLL_DICE: 'deterministic' as const } },
            batching: { enabled: true, windowMs: 50, immediateCommands: ['ROLL_DICE'] },
        };
        const { result } = renderHook(() => useGameProviderRuntime({ server: 'test', matchId: 'test', playerId: '0', engineConfig: testEngine, latencyConfig: config }));
        act(() => network.config!.onStateUpdate!({ core: { count: 0 }, sys: createInitialSystemState(['0', '1'], [], 'test') }, [{ id: 0 }, { id: 1 }], { stateID: 0 }, { seed: 'test', cursor: 0 }));
        act(() => {
            expect(result.current.value.dispatch('TOGGLE_DIE_LOCK', {})).toBe(true);
            expect(result.current.value.dispatch('ROLL_DICE', {})).toBe(true);
        });
        expect(network.send).toHaveBeenNthCalledWith(1, 'TOGGLE_DIE_LOCK', {}, expect.objectContaining({ expectedStateID: 0 }));
        expect(network.send).toHaveBeenNthCalledWith(2, 'ROLL_DICE', {}, expect.objectContaining({ expectedStateID: 1 }));
    });

    it('未预测的在途命令也占用版本', () => {
        const config = { ...ticTacToeLatencyConfig, optimistic: { ...ticTacToeLatencyConfig.optimistic!, commandDeterminism: { CLICK_CELL: 'non-deterministic' as const } } };
        const { result } = renderHook(() => useGameProviderRuntime({ server: 'test', matchId: 'test', playerId: '0', engineConfig, latencyConfig: config }));
        act(() => network.config!.onStateUpdate!(initial(), [{ id: 0 }, { id: 1 }], { stateID: 0 }));
        act(() => {
            result.current.value.dispatch('CLICK_CELL', { cellId: 0 });
            result.current.value.dispatch('CLICK_CELL', { cellId: 1 });
        });
        expect(network.send).toHaveBeenNthCalledWith(1, 'CLICK_CELL', { cellId: 0 }, expect.objectContaining({ expectedStateID: 0 }));
        expect(network.send).toHaveBeenNthCalledWith(2, 'CLICK_CELL', { cellId: 1 }, expect.objectContaining({ expectedStateID: 1 }));
    });

    it('多命令合包后立即命令从批次结束版本继续', () => {
        const config = { batching: { enabled: true, windowMs: 50, immediateCommands: ['IMMEDIATE'] } };
        const { result } = renderHook(() => useGameProviderRuntime({ server: 'test', matchId: 'test', playerId: '0', engineConfig, latencyConfig: config }));
        act(() => network.config!.onStateUpdate!(initial(), [], { stateID: 0 }));
        act(() => {
            result.current.value.dispatch('FIRST', {});
            result.current.value.dispatch('SECOND', {});
            result.current.value.dispatch('IMMEDIATE', {});
        });
        expect(network.sendBatch).toHaveBeenCalledWith(expect.any(String), [{ type: 'FIRST', payload: {} }, { type: 'SECOND', payload: {} }], undefined, expect.any(Function), { expectedStateID: 0 });
        expect(network.send).toHaveBeenCalledWith('IMMEDIATE', {}, expect.objectContaining({ expectedStateID: 2 }));
    });
    it.each([true, false])('第一步不把当前命令本身计入已完成版本，乐观预测=%s', predicted => {
        const config = { ...ticTacToeLatencyConfig, optimistic: { ...ticTacToeLatencyConfig.optimistic!, commandDeterminism: { CLICK_CELL: predicted ? 'deterministic' as const : 'non-deterministic' as const } } };
        const { result } = renderHook(() => useGameProviderRuntime({ server: 'test', matchId: 'test', playerId: '0', engineConfig, latencyConfig: config }));
        act(() => network.config!.onStateUpdate!(initial(), [{ id: 0 }, { id: 1 }], { stateID: 0 }, predicted ? { seed: 'test', cursor: 0 } : undefined));
        act(() => { expect(result.current.value.dispatch('CLICK_CELL', { cellId: 0 })).toBe(true); });
        expect((result.current.value.state?.core as { cells: (string | null)[] }).cells[0]).toBe(predicted ? '0' : null);
        expect(network.send).toHaveBeenCalledWith('CLICK_CELL', { cellId: 0 }, expect.objectContaining({ expectedStateID: 0, commandId: expect.any(String) }));
    });
    it('已有未确认命令时，伴随命令仍等待前一版本，不能削弱过期校验', () => {
        const config = { ...ticTacToeLatencyConfig, optimistic: { ...ticTacToeLatencyConfig.optimistic!, pendingCompanionCommands: ['COMPANION'] } };
        const { result } = renderHook(() => useGameProviderRuntime({ server: 'test', matchId: 'test', playerId: '0', engineConfig, latencyConfig: config }));
        act(() => network.config!.onStateUpdate!(initial(), [{ id: 0 }, { id: 1 }], { stateID: 0 }, { seed: 'test', cursor: 0 }));
        act(() => { result.current.value.dispatch('CLICK_CELL', { cellId: 0 }); });
        act(() => { result.current.value.dispatch('COMPANION', {}); });
        expect(network.send).toHaveBeenLastCalledWith('COMPANION', {}, expect.objectContaining({ expectedStateID: 1, commandId: expect.any(String) }));
    });

    it('共享在线 dispatch 只记录实际发送命令的安全摘要', () => {
        const currentState = initial();
        setCurrentGameFeedbackContext({
            state: currentState,
            scopeId: 'test',
            playerId: '0',
            stateId: 0,
            stateRevision: 0,
            randomCursor: 0,
        });
        const { result } = renderHook(() => useGameProviderRuntime({
            server: 'test', matchId: 'test', playerId: '0', engineConfig, latencyConfig: ticTacToeLatencyConfig,
        }));
        act(() => network.config!.onStateUpdate!(currentState, [{ id: 0 }, { id: 1 }], { stateID: 0 }, { seed: 'test', cursor: 0 }));
        act(() => {
            expect(result.current.value.dispatch('CLICK_CELL', { cellId: 0, secret: 'private-payload-canary' })).toBe(true);
        });

        const trace = getCurrentGameFeedbackDiagnosticContext();
        expect(trace.lastCommand).toMatchObject({ commandType: 'CLICK_CELL', playerId: '0', stateId: 0, randomCursor: 0 });
        expect(trace.commandTraceTail).toHaveLength(1);
        expect(JSON.stringify(trace)).not.toContain('private-payload-canary');
    });
});
