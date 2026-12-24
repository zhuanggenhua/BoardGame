// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

describe('performanceDiagnostics', () => {
    let originalRequestAnimationFrame: typeof window.requestAnimationFrame;
    let rafCallbacks: FrameRequestCallback[];
    let currentNow: number;
    let observerCallback: ((list: PerformanceObserverEntryList) => void) | undefined;
    let observerCount: number;

    beforeEach(() => {
        vi.resetModules();
        vi.clearAllMocks();
        originalRequestAnimationFrame = window.requestAnimationFrame;
        rafCallbacks = [];
        currentNow = 1_000;
        observerCallback = undefined;
        observerCount = 0;

        vi.spyOn(performance, 'now').mockImplementation(() => currentNow);
        vi.spyOn(performance, 'getEntriesByType').mockReturnValue([]);
        window.requestAnimationFrame = vi.fn((callback: FrameRequestCallback) => {
            rafCallbacks.push(callback);
            return rafCallbacks.length;
        });

        class StubPerformanceObserver {
            constructor(callback: (list: PerformanceObserverEntryList) => void) {
                observerCallback = callback;
                observerCount += 1;
            }

            observe() { }

            disconnect() { }
        }
        vi.stubGlobal('PerformanceObserver', StubPerformanceObserver);
    });

    afterEach(() => {
        const host = window as Window & {
            __BG_PERFORMANCE_DIAGNOSTICS_INSTALLED__?: boolean;
            __BG_PERFORMANCE_DIAGNOSTICS_STATE__?: unknown;
        };
        delete host.__BG_PERFORMANCE_DIAGNOSTICS_INSTALLED__;
        delete host.__BG_PERFORMANCE_DIAGNOSTICS_STATE__;
        window.requestAnimationFrame = originalRequestAnimationFrame;
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it('采集 FPS、长任务、网络请求并剥离 URL 查询参数', async () => {
        Object.defineProperty(navigator, 'connection', {
            configurable: true,
            value: { rtt: 86, effectiveType: '4g', downlink: 12.5 },
        });
        vi.mocked(performance.getEntriesByType).mockReturnValue([
            {
                entryType: 'resource',
                startTime: 1_005,
                name: 'https://example.com/api/feedback?token=secret#trace',
                initiatorType: 'fetch',
                duration: 50,
                requestStart: 1_015,
                responseStart: 1_035,
                connectStart: 1_008,
                connectEnd: 1_012,
            } as PerformanceResourceTiming,
        ]);

        const { getPerformanceDiagnostics, installPerformanceDiagnostics } = await import('../feedback/performanceDiagnostics');
        installPerformanceDiagnostics();
        installPerformanceDiagnostics();

        expect(observerCount).toBe(1);
        expect(rafCallbacks).toHaveLength(1);
        rafCallbacks.shift()?.(1_000, 0);
        rafCallbacks.shift()?.(1_016, 0);
        rafCallbacks.shift()?.(1_032, 0);
        currentNow = 1_032;
        observerCallback?.({
            getEntries: () => [{ startTime: 1_010, duration: 120 } as PerformanceEntry],
        } as PerformanceObserverEntryList);

        const diagnostics = getPerformanceDiagnostics();

        expect(diagnostics).toMatchObject({
            windowMs: 30_000,
            frame: {
                averageFps: 62.5,
                minFps: 62.5,
                averageFrameTimeMs: 16,
                maxFrameTimeMs: 16,
                bucketCount: 1,
            },
            longTasks: {
                count: 1,
                totalDurationMs: 120,
                maxDurationMs: 120,
            },
            network: {
                connectionRttMs: 86,
                effectiveType: '4g',
                downlinkMbps: 12.5,
                requestCount: 1,
                averageDurationMs: 50,
                maxDurationMs: 50,
                averageTtfbMs: 20,
                recentRequests: [{
                    path: '/api/feedback',
                    initiatorType: 'fetch',
                    durationMs: 50,
                    ttfbMs: 20,
                    connectMs: 4,
                }],
            },
        });
    });

    it('剔除首字节时间超过完整请求时长的无效时序，保留有效样本', async () => {
        vi.mocked(performance.getEntriesByType).mockReturnValue([
            { entryType: 'resource', startTime: 100, name: 'https://example.com/valid', initiatorType: 'fetch', duration: 50, requestStart: 110, responseStart: 130 } as PerformanceResourceTiming,
            { entryType: 'resource', startTime: 200, name: 'https://example.com/invalid', initiatorType: 'fetch', duration: 10, requestStart: 210, responseStart: 18_210 } as PerformanceResourceTiming,
        ]);
        const { getPerformanceDiagnostics, installPerformanceDiagnostics } = await import('../feedback/performanceDiagnostics');
        installPerformanceDiagnostics();
        const network = getPerformanceDiagnostics()?.network;
        expect(network?.requestCount).toBe(2);
        expect(network?.averageTtfbMs).toBe(20);
        expect(network?.invalidTtfbSampleCount).toBe(1);
        expect(network?.recentRequests?.[0].ttfbMs).toBe(20);
        expect(network?.recentRequests?.[1].ttfbMs).toBeUndefined();
    });

    it('保留前台超过10秒的冻结帧，并保留可关联时间的长任务样本', async () => {
        const { getPerformanceDiagnostics, installPerformanceDiagnostics } = await import('../feedback/performanceDiagnostics');
        installPerformanceDiagnostics();
        rafCallbacks.shift()?.(1_000, 0);
        currentNow = 16_000;
        rafCallbacks.shift()?.(16_000, 0);
        observerCallback?.({ getEntries: () => [{ startTime: 1_010, duration: 14_980 } as PerformanceEntry] } as PerformanceObserverEntryList);
        expect(getPerformanceDiagnostics()).toMatchObject({
            frame: { sampleCount: 1, maxFrameTimeMs: 15_000, p95FrameTimeMs: 15_000 },
            longTasks: { recent: [{ startTimeMs: 1_010, durationMs: 14_980 }] },
        });
    });

    it('后台暂停不伪装成前台冻结，回到前台后重新采样', async () => {
        const { getPerformanceDiagnostics, installPerformanceDiagnostics } = await import('../feedback/performanceDiagnostics');
        installPerformanceDiagnostics();
        rafCallbacks.shift()?.(1_000, 0);
        Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
        document.dispatchEvent(new Event('visibilitychange'));
        currentNow = 20_000;
        rafCallbacks.shift()?.(20_000, 0);
        Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
        document.dispatchEvent(new Event('visibilitychange'));
        rafCallbacks.shift()?.(20_010, 0);
        rafCallbacks.shift()?.(20_026, 0);
        currentNow = 20_026;
        expect(getPerformanceDiagnostics()?.frame).toMatchObject({ sampleCount: 1, maxFrameTimeMs: 16 });
    });

    it('超过30秒窗口的长任务恢复后仍保留完整冻结时长和发生时间', async () => {
        const { getPerformanceDiagnostics, installPerformanceDiagnostics } = await import('../feedback/performanceDiagnostics');
        installPerformanceDiagnostics();
        rafCallbacks.shift()?.(1_000, 0);
        currentNow = 61_000;
        rafCallbacks.shift()?.(61_000, 0);
        observerCallback?.({ getEntries: () => [{ startTime: 1_010, duration: 59_980 } as PerformanceEntry] } as PerformanceObserverEntryList);
        expect(getPerformanceDiagnostics()).toMatchObject({
            frame: { maxFrameTimeMs: 60_000 },
            longTasks: { count: 1, maxDurationMs: 59_980, recent: [{ startTimeMs: 1_010, durationMs: 59_980 }] },
        });
    });

    it('浏览器支持长帧时保留参与脚本的公开指纹和字符位置，不保存URL和函数名', async () => {
        Object.defineProperty(PerformanceObserver, 'supportedEntryTypes', { configurable: true, value: ['longtask', 'long-animation-frame'] });
        const { getPerformanceDiagnostics, installPerformanceDiagnostics } = await import('../feedback/performanceDiagnostics');
        installPerformanceDiagnostics();
        currentNow = 61_000;
        observerCallback?.({ getEntries: () => [{ entryType: 'long-animation-frame', startTime: 1_010, duration: 59_980, blockingDuration: 59_000,
            scripts: [{ duration: 59_000, executionStart: 1_020, sourceURL: 'https://easyboardgame.top/assets/Board-AbCd1234.js', sourceCharPosition: 1_234, sourceFunctionName: 'private-function-canary' },
                { duration: 50, sourceURL: 'https://other.example/private-canary.js?token=secret', sourceCharPosition: 17 }],
        } as unknown as PerformanceEntry] } as PerformanceObserverEntryList);
        const diagnostics = getPerformanceDiagnostics();
        expect(diagnostics?.longAnimationFrames).toMatchObject({ supported: true, recent: [{ startTimeMs: 1_010, durationMs: 59_980,
            scripts: [{ durationMs: 59_000, bundle: 'AbCd1234', position: 1_234 }, { durationMs: 50 }],
        }] });
        expect(JSON.stringify(diagnostics)).not.toMatch(/private-canary|private-function|https:|token=/);
    });
});
