/* @vitest-environment happy-dom */
import React from 'react';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameModeProvider } from '../../contexts/GameModeContext';
import { ToastProvider } from '../../contexts/ToastContext';
import {
    TutorialProvider,
    useTutorial,
    useTutorialBridge,
} from '../../contexts/TutorialContext';
import { buildTutorialSessionScope } from '../../contexts/tutorialSessionScope';
import { TUTORIAL_COMMANDS } from '../../engine/systems/TutorialSystem';
import type { TutorialManifest, TutorialState } from '../../engine/types';

const wrapper = ({ children }: { children: React.ReactNode }) => (
    <GameModeProvider mode="tutorial">
        <ToastProvider>
            <TutorialProvider>
                {children}
            </TutorialProvider>
        </ToastProvider>
    </GameModeProvider>
);

const onlineWrapper = ({ children }: { children: React.ReactNode }) => (
    <GameModeProvider mode="online">
        <ToastProvider>
            <TutorialProvider>
                {children}
            </TutorialProvider>
        </ToastProvider>
    </GameModeProvider>
);

const makeManifest = (): TutorialManifest => ({
    id: 'betrayal-basic-setup',
    steps: [
        {
            id: 'setup-runtime',
            content: 'setup',
            position: 'center',
            aiActions: [
                {
                    commandType: 'BETRAYAL_TUTORIAL_SETUP',
                    payload: { ready: true },
                    playerId: '1',
                },
            ],
        },
    ],
});

const makeMultiActionManifest = (): TutorialManifest => ({
    id: 'multi-action-tutorial',
    steps: [
        {
            id: 'intro',
            content: 'intro',
            position: 'center',
        },
        {
            id: 'multi-ai-step',
            content: 'multi',
            position: 'center',
            aiActions: [
                {
                    commandType: 'AI_ONE',
                    payload: { order: 1 },
                    playerId: '1',
                },
                {
                    commandType: 'AI_TWO',
                    payload: { order: 2 },
                    playerId: '1',
                },
            ],
            advanceOnEvents: [
                { type: TUTORIAL_COMMANDS.AI_CONSUMED, match: { stepId: 'multi-ai-step' } },
            ],
        },
    ],
});

const makeExplicitWaitMultiActionManifest = (): TutorialManifest => ({
    id: 'explicit-wait-multi-action-tutorial',
    steps: [
        {
            id: 'intro',
            content: 'intro',
            position: 'center',
        },
        {
            id: 'explicit-wait-ai-step',
            content: 'multi',
            position: 'center',
            aiActions: [
                {
                    commandType: 'AI_ONE',
                    payload: { order: 1 },
                    playerId: '1',
                    waitForBoardSyncAfter: true,
                },
                {
                    commandType: 'AI_TWO',
                    payload: { order: 2 },
                    playerId: '1',
                },
            ],
            advanceOnEvents: [
                { type: TUTORIAL_COMMANDS.AI_CONSUMED, match: { stepId: 'explicit-wait-ai-step' } },
            ],
        },
    ],
});

const makeSingleRuntimeActionManifest = (): TutorialManifest => ({
    id: 'single-runtime-action-tutorial',
    steps: [
        {
            id: 'intro',
            content: 'intro',
            position: 'center',
        },
        {
            id: 'single-ai-step',
            content: 'single',
            position: 'center',
            aiActions: [
                {
                    commandType: 'AI_ONLY',
                    payload: { ready: true },
                    playerId: '1',
                },
            ],
            autoAdvanceAfterAi: false,
        },
    ],
});

const runNextTutorialTimer = async () => {
    await act(async () => {
        await vi.runOnlyPendingTimersAsync();
        await Promise.resolve();
    });
};

const syncTutorialStep = (
    syncTutorialState: (tutorial: TutorialState, runtimeSyncKey?: string) => void,
    manifest: TutorialManifest,
    stepIndex: number,
    runtimeSyncKey: string,
) => {
    syncTutorialState({
        active: true,
        manifestId: manifest.id,
        stepIndex,
        steps: manifest.steps,
        step: manifest.steps[stepIndex],
        aiActions: manifest.steps[stepIndex].aiActions,
    }, runtimeSyncKey);
};

const makeBoardTutorialState = (
    manifest: TutorialManifest,
    stepIndex: number,
): TutorialState => ({
    active: true,
    manifestId: manifest.id,
    stepIndex,
    steps: manifest.steps,
    step: manifest.steps[stepIndex],
});

const makeInactiveBoardTutorialState = (): TutorialState => ({
    active: false,
    manifestId: null,
    stepIndex: 0,
    steps: [],
    step: null,
});

describe('TutorialContext', () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('同一步只执行每个实际批次一次，并在动画结束后执行后续批次', async () => {
        const manifest: TutorialManifest = { id: 'batch-loop', steps: [{ id: 'loop', content: '', requireAction: true }] };
        const dispatched: Array<{ type: string; payload?: unknown }> = [];
        const { result } = renderHook(() => useTutorial(), { wrapper });
        let generation = 0;
        act(() => { generation = result.current.bindDispatch((type, payload) => dispatched.push({ type, payload }));
            result.current.startTutorial(manifest); result.current.notifyBoardMounted(generation); });
        const snapshot = (batchId: string, pending = false): TutorialState => ({
            active: true, manifestId: manifest.id, stepIndex: 0, steps: manifest.steps, pendingAnimationAdvance: pending,
            step: { ...manifest.steps[0], aiBatchId: batchId, aiActions: [{ commandType: 'AI_INPUT', playerId: '1', payload: { interactionId: batchId } }] },
        });
        act(() => result.current.syncTutorialState(snapshot('first'), 'first'));
        await runNextTutorialTimer();
        expect(dispatched.filter(item => item.type === 'AI_INPUT')).toHaveLength(1);
        expect(dispatched).toContainEqual({ type: TUTORIAL_COMMANDS.AI_CONSUMED, payload: { stepId: 'loop', batchId: 'first' } });
        act(() => result.current.syncTutorialState(snapshot('first'), 'duplicate'));
        await runNextTutorialTimer();
        expect(dispatched.filter(item => item.type === 'AI_INPUT')).toHaveLength(1);
        act(() => result.current.syncTutorialState(snapshot('second'), 'scheduled'));
        act(() => result.current.syncTutorialState(snapshot('second', true), 'pending'));
        await runNextTutorialTimer();
        expect(dispatched.filter(item => item.type === 'AI_INPUT')).toHaveLength(1);
        act(() => result.current.syncTutorialState(snapshot('second'), 'ready'));
        await runNextTutorialTimer();
        expect(dispatched.filter(item => item.type === 'AI_INPUT')).toHaveLength(2);
        expect(dispatched).toContainEqual({ type: TUTORIAL_COMMANDS.AI_CONSUMED, payload: { stepId: 'loop', batchId: 'second' } });
    });

    it('棋盘只改变教学隐藏投影时也会同步，不依赖步骤或事件变化', async () => {
        const manifest: TutorialManifest = { id: 'fate-domination-foundation', steps: [{ id: 'post-battle', content: '事件卡原文' }] };
        const dispatch = vi.fn();
        const runtimeState = {};
        const { result, rerender } = renderHook(({ hidden }: { hidden: boolean }) => {
            const boardTutorial = makeBoardTutorialState(manifest, 0);
            boardTutorial.step = { ...boardTutorial.step!, hideOverlay: hidden };
            useTutorialBridge(boardTutorial, dispatch, 'unchanged-runtime-key', undefined, runtimeState);
            return useTutorial();
        }, { wrapper, initialProps: { hidden: false } });
        await act(async () => undefined);
        expect(result.current.currentStep?.hideOverlay).toBe(false);
        rerender({ hidden: true });
        await act(async () => undefined);
        expect(result.current.currentStep?.hideOverlay).toBe(true);
    });

    it('同一步的新棋盘快照可完成显式AI等待，不依赖表现事件或教学文案变化', async () => {
        const manifest = makeExplicitWaitMultiActionManifest();
        const boardTutorial = makeBoardTutorialState(manifest, 1);
        const dispatched: string[] = [];
        const dispatch = (type: string) => { dispatched.push(type); };
        const { rerender } = renderHook(({ runtimeState }: { runtimeState: object }) => {
            useTutorialBridge(boardTutorial, dispatch, 'unchanged-runtime-key', undefined, runtimeState);
        }, { wrapper, initialProps: { runtimeState: { currentPlayerId: '1' } } });
        await runNextTutorialTimer();
        await act(async () => { await vi.advanceTimersByTimeAsync(1200); });
        expect(dispatched).toContain('AI_ONE');
        expect(dispatched).not.toContain('AI_TWO');
        rerender({ runtimeState: { currentPlayerId: '0' } });
        await runNextTutorialTimer();
        expect(dispatched.filter(type => type === 'AI_TWO')).toHaveLength(1);
        expect(dispatched.filter(type => type === TUTORIAL_COMMANDS.AI_CONSUMED)).toHaveLength(1);
    });

    it('previousStep 只分发教程上一步命令', () => {
        const dispatched: Array<{ type: string; payload?: unknown }> = [];
        const { result } = renderHook(() => useTutorial(), { wrapper });

        act(() => {
            result.current.bindDispatch((type, payload) => {
                dispatched.push({ type, payload });
            });
            result.current.previousStep();
        });

        expect(dispatched).toContainEqual({
            type: TUTORIAL_COMMANDS.PREVIOUS,
            payload: {},
        });
    });

    it('普通在线房间不会暴露残留教程会话运行态', () => {
        const manifest = makeManifest();
        const scope = buildTutorialSessionScope({
            gameId: 'dicethrone',
            tutorialId: 'basic-setup-and-turn',
            manifest,
        });
        expect(scope).not.toBeNull();
        const { result } = renderHook(() => useTutorial(), { wrapper: onlineWrapper });

        act(() => {
            result.current.activateTutorialSession(scope);
            result.current.syncTutorialState({
                active: true,
                manifestId: manifest.id,
                stepIndex: 0,
                steps: manifest.steps,
                step: manifest.steps[0],
            }, 'residual-online-state', scope);
        });

        expect(result.current.tutorial.active).toBe(false);
        expect(result.current.isActive).toBe(false);
        expect(result.current.currentStep).toBeNull();
        expect(result.current.isBoardMounted).toBe(false);
        expect(result.current.activeSessionScope).toBeNull();
        expect(result.current.startTutorial).toEqual(expect.any(Function));
    });

    it('Board 重挂载的空白教程状态不会关闭非最后一步的教程上下文', async () => {
        const manifest: TutorialManifest = {
            id: 'basic-setup-and-turn',
            steps: [
                { id: 'setup-runtime', content: 'setup' },
                { id: 'objective-and-turn', content: 'objective' },
                { id: 'finish', content: 'finish' },
            ],
        };
        const dispatch = vi.fn();
        const { result, rerender } = renderHook(
            ({ boardTutorial, syncKey }: { boardTutorial: TutorialState; syncKey: string }) => {
                const context = useTutorial();
                useTutorialBridge(boardTutorial, dispatch, syncKey);
                return context;
            },
            {
                wrapper,
                initialProps: {
                    boardTutorial: makeBoardTutorialState(manifest, 1),
                    syncKey: 'objective-active',
                },
            },
        );

        await act(async () => undefined);
        expect(result.current.isActive).toBe(true);
        expect(result.current.currentStep?.id).toBe('objective-and-turn');

        await act(async () => {
            rerender({
                boardTutorial: makeInactiveBoardTutorialState(),
                syncKey: 'provider-remount-blank',
            });
        });

        expect(result.current.isActive).toBe(true);
        expect(result.current.currentStep?.id).toBe('objective-and-turn');
    });

    it('Board 同步到最后一步后的空白教程状态仍会正常关闭教程上下文', async () => {
        const manifest: TutorialManifest = {
            id: 'basic-setup-and-turn',
            steps: [
                { id: 'setup-runtime', content: 'setup' },
                { id: 'finish', content: 'finish' },
            ],
        };
        const dispatch = vi.fn();
        const { result, rerender } = renderHook(
            ({ boardTutorial, syncKey }: { boardTutorial: TutorialState; syncKey: string }) => {
                const context = useTutorial();
                useTutorialBridge(boardTutorial, dispatch, syncKey);
                return context;
            },
            {
                wrapper,
                initialProps: {
                    boardTutorial: makeBoardTutorialState(manifest, 1),
                    syncKey: 'finish-active',
                },
            },
        );

        await act(async () => undefined);
        expect(result.current.isActive).toBe(true);
        expect(result.current.isLastStep).toBe(true);

        await act(async () => {
            rerender({
                boardTutorial: makeInactiveBoardTutorialState(),
                syncKey: 'finished-blank',
            });
        });

        expect(result.current.isActive).toBe(false);
    });

    it('命令桥就绪后可以先启动教程，但真实 Board 挂载前不会执行 AI 动作', async () => {
        const manifest = makeManifest();
        const dispatched: Array<{ type: string; payload?: unknown }> = [];
        const { result } = renderHook(() => useTutorial(), { wrapper });

        let generation = 0;
        act(() => {
            generation = result.current.bindDispatch((type, payload) => {
                dispatched.push({ type, payload });
            });
        });

        act(() => {
            result.current.startTutorial(manifest);
        });

        expect(dispatched).toContainEqual({
            type: TUTORIAL_COMMANDS.START,
            payload: { manifest },
        });
        expect(result.current.isBoardMounted).toBe(false);

        const activeTutorial: TutorialState = {
            active: true,
            manifestId: manifest.id,
            stepIndex: 0,
            steps: manifest.steps,
            step: manifest.steps[0],
            aiActions: manifest.steps[0].aiActions,
        };

        act(() => {
            result.current.syncTutorialState(activeTutorial);
        });
        await runNextTutorialTimer();

        expect(dispatched).not.toContainEqual(expect.objectContaining({
            type: 'BETRAYAL_TUTORIAL_SETUP',
        }));

        act(() => {
            result.current.notifyBoardMounted(generation);
        });
        await runNextTutorialTimer();

        expect(dispatched).toContainEqual({
            type: 'BETRAYAL_TUTORIAL_SETUP',
            payload: {
                ready: true,
                __tutorialAiCommand: true,
                __tutorialPlayerId: '1',
            },
        });
        expect(dispatched).toContainEqual({
            type: TUTORIAL_COMMANDS.AI_CONSUMED,
            payload: { stepId: 'setup-runtime' },
        });
    });

    it('同一步多条教程 AI 动作即使没有教程重同步也会全部执行，最后才消费 AI', async () => {
        const manifest = makeMultiActionManifest();
        const dispatched: Array<{ type: string; payload?: unknown }> = [];
        const { result } = renderHook(() => useTutorial(), { wrapper });

        let generation = 0;
        act(() => {
            generation = result.current.bindDispatch((type, payload) => {
                dispatched.push({ type, payload });
            });
        });
        act(() => {
            result.current.startTutorial(manifest);
            syncTutorialStep(result.current.syncTutorialState, manifest, 1, 'multi-ai-step-start');
            result.current.notifyBoardMounted(generation);
        });

        await runNextTutorialTimer();
        expect(dispatched.map(item => item.type)).toEqual([
            TUTORIAL_COMMANDS.START,
            'AI_ONE',
            'AI_TWO',
            TUTORIAL_COMMANDS.AI_CONSUMED,
        ]);
        expect(dispatched.at(-1)).toEqual({
            type: TUTORIAL_COMMANDS.AI_CONSUMED,
            payload: { stepId: 'multi-ai-step' },
        });
    });

    it('运行中单条教程 AI 动作即使没有额外状态帧同步，也会消费 AI 并恢复可见步骤', async () => {
        const manifest = makeSingleRuntimeActionManifest();
        const dispatched: Array<{ type: string; payload?: unknown }> = [];
        const { result } = renderHook(() => useTutorial(), { wrapper });

        let generation = 0;
        act(() => {
            generation = result.current.bindDispatch((type, payload) => {
                dispatched.push({ type, payload });
            });
        });
        act(() => {
            result.current.startTutorial(manifest);
            syncTutorialStep(result.current.syncTutorialState, manifest, 1, 'single-ai-step-start');
            result.current.notifyBoardMounted(generation);
        });

        await runNextTutorialTimer();

        expect(dispatched).toContainEqual({
            type: 'AI_ONLY',
            payload: {
                ready: true,
                __tutorialAiCommand: true,
                __tutorialPlayerId: '1',
            },
        });
        expect(dispatched).toContainEqual({
            type: TUTORIAL_COMMANDS.AI_CONSUMED,
            payload: { stepId: 'single-ai-step' },
        });
    });

    it('回退重做后恢复未来AI步骤的执行资格，同步同一步仍不会重复派发', async () => {
        const manifest=makeSingleRuntimeActionManifest();
        const dispatched:string[]=[];
        const {result}=renderHook(()=>useTutorial(),{wrapper});
        act(()=>{
            const generation=result.current.bindDispatch(type=>{dispatched.push(type);});
            result.current.startTutorial(manifest);
            syncTutorialStep(result.current.syncTutorialState,manifest,1,'first-visit');
            result.current.notifyBoardMounted(generation);
        });
        await runNextTutorialTimer();
        expect(dispatched.filter(type=>type==='AI_ONLY')).toHaveLength(1);
        act(()=>syncTutorialStep(result.current.syncTutorialState,manifest,1,'same-step-resync'));
        await runNextTutorialTimer();
        expect(dispatched.filter(type=>type==='AI_ONLY')).toHaveLength(1);
        act(()=>syncTutorialStep(result.current.syncTutorialState,manifest,0,'rewind'));
        act(()=>syncTutorialStep(result.current.syncTutorialState,manifest,1,'redo'));
        await runNextTutorialTimer();
        expect(dispatched.filter(type=>type==='AI_ONLY')).toHaveLength(2);
    });

    it('显式要求等待 Board 同步的多条教程 AI 动作会等到同步后再继续', async () => {
        const manifest = makeExplicitWaitMultiActionManifest();
        const dispatched: Array<{ type: string; payload?: unknown }> = [];
        const { result } = renderHook(() => useTutorial(), { wrapper });

        let generation = 0;
        act(() => {
            generation = result.current.bindDispatch((type, payload) => {
                dispatched.push({ type, payload });
            });
        });
        act(() => {
            result.current.startTutorial(manifest);
            syncTutorialStep(result.current.syncTutorialState, manifest, 1, 'multi-ai-step-start');
            result.current.notifyBoardMounted(generation);
        });

        await runNextTutorialTimer();
        expect(dispatched.map(item => item.type)).toContain('AI_ONE');
        expect(dispatched.map(item => item.type)).not.toContain('AI_TWO');
        expect(dispatched.map(item => item.type)).not.toContain(TUTORIAL_COMMANDS.AI_CONSUMED);

        act(() => {
            syncTutorialStep(result.current.syncTutorialState, manifest, 1, 'after-ai-one');
        });
        await runNextTutorialTimer();

        expect(dispatched).toContainEqual({
            type: 'AI_TWO',
            payload: {
                order: 2,
                __tutorialAiCommand: true,
                __tutorialPlayerId: '1',
            },
        });
        expect(dispatched).toContainEqual({
            type: TUTORIAL_COMMANDS.AI_CONSUMED,
            payload: { stepId: 'explicit-wait-ai-step' },
        });
    });

    it('棋盘同步晚于一秒时仍等待真实同步，收到后只继续一次', async () => {
        const manifest = makeExplicitWaitMultiActionManifest();
        const dispatched: string[] = [];
        const { result } = renderHook(() => useTutorial(), { wrapper });
        act(() => {
            const generation = result.current.bindDispatch(type => { dispatched.push(type); });
            result.current.startTutorial(manifest);
            syncTutorialStep(result.current.syncTutorialState, manifest, 1, 'before-slow-commit');
            result.current.notifyBoardMounted(generation);
        });
        await runNextTutorialTimer();
        await act(async () => { await vi.advanceTimersByTimeAsync(1200); });
        expect(dispatched.filter(type => type === 'AI_ONE')).toHaveLength(1);
        expect(dispatched).not.toContain('AI_TWO');
        expect(dispatched).not.toContain(TUTORIAL_COMMANDS.AI_CONSUMED);
        act(() => syncTutorialStep(result.current.syncTutorialState, manifest, 1, 'after-slow-commit'));
        await runNextTutorialTimer();
        expect(dispatched.filter(type => type === 'AI_TWO')).toHaveLength(1);
        expect(dispatched.filter(type => type === TUTORIAL_COMMANDS.AI_CONSUMED)).toHaveLength(1);
    });

    it('交棒横幅未结束时，下一批 AI 的第一步也必须等待，放行后只走一次', async () => {
        const manifest = makeSingleRuntimeActionManifest();
        const dispatched: string[] = [];
        const { result } = renderHook(() => useTutorial(), { wrapper });
        act(() => {
            const generation = result.current.bindDispatch(type => { dispatched.push(type); });
            result.current.startTutorial(manifest);
            syncTutorialStep(result.current.syncTutorialState, manifest, 1, 'turn-change');
            result.current.notifyBoardMounted(generation);
            result.current.setAiPlaybackPaused(true);
        });
        await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
        expect(dispatched).not.toContain('AI_ONLY');
        act(() => result.current.setAiPlaybackPaused(false));
        await runNextTutorialTimer();
        expect(dispatched.filter(type => type === 'AI_ONLY')).toHaveLength(1);
    });

    it('等待慢棋盘同步期间关闭教程会取消旧批次', async () => {
        const manifest = makeExplicitWaitMultiActionManifest();
        const dispatched: string[] = [];
        const { result } = renderHook(() => useTutorial(), { wrapper });
        act(() => {
            const generation = result.current.bindDispatch(type => { dispatched.push(type); });
            result.current.startTutorial(manifest);
            syncTutorialStep(result.current.syncTutorialState, manifest, 1, 'before-close');
            result.current.notifyBoardMounted(generation);
        });
        await runNextTutorialTimer();
        await act(async () => { await vi.advanceTimersByTimeAsync(1200); });
        act(() => result.current.closeTutorial());
        await act(async () => { await vi.advanceTimersByTimeAsync(2400); });
        expect(result.current.isActive).toBe(false);
        expect(dispatched).not.toContain('AI_TWO');
        expect(dispatched).not.toContain(TUTORIAL_COMMANDS.AI_CONSUMED);
    });

    it('显式要求等待 Board 同步的多条教程 AI 动作没有同步时不会继续执行或消费 AI', async () => {
        const manifest = makeExplicitWaitMultiActionManifest();
        const dispatched: Array<{ type: string; payload?: unknown }> = [];
        const { result } = renderHook(() => useTutorial(), { wrapper });

        let generation = 0;
        act(() => {
            generation = result.current.bindDispatch((type, payload) => {
                dispatched.push({ type, payload });
            });
        });
        act(() => {
            result.current.startTutorial(manifest);
            syncTutorialStep(result.current.syncTutorialState, manifest, 1, 'multi-ai-step-start');
            result.current.notifyBoardMounted(generation);
        });

        await runNextTutorialTimer();
        expect(dispatched.map(item => item.type)).toContain('AI_ONE');

        await act(async () => {
            await vi.advanceTimersByTimeAsync(1100);
        });

        expect(dispatched.map(item => item.type)).not.toContain('AI_TWO');
        expect(dispatched.map(item => item.type)).not.toContain(TUTORIAL_COMMANDS.AI_CONSUMED);
    });
});
