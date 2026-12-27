import type { FeedbackPerformanceContext } from './feedbackPayload';
import { parsePublicErrorSource } from '../../shared/publicErrorLocation';
import { projectFeedbackLongAnimationFrames, type FeedbackLongAnimationFrameDiagnostics } from './diagnosticPacketProjectionPolicy.mjs';

const PERFORMANCE_WINDOW_MS = 30_000;
const MAX_RECENT_REQUESTS = 8;
const MAX_FRAME_SAMPLES = 3_600;

type FrameSample = {
    at: number;
    frameTimeMs: number;
};

type LongTaskSample = {
    at: number;
    durationMs: number;
};

type PerformanceState = {
    lastFrameAt?: number;
    frameSamples: FrameSample[];
    longTaskSamples: LongTaskSample[];
    longTaskObserver?: PerformanceObserver;
    longAnimationFrames: FeedbackLongAnimationFrameDiagnostics;
};

type LongAnimationFrameEntry = PerformanceEntry & {
    blockingDuration?: number;
    renderStart?: number;
    styleAndLayoutStart?: number;
    scripts?: Array<{ duration: number; executionStart?: number; sourceURL?: string; sourceCharPosition?: number }>;
};

type PerformanceWindow = Window & {
    __BG_PERFORMANCE_DIAGNOSTICS_INSTALLED__?: boolean;
    __BG_PERFORMANCE_DIAGNOSTICS_STATE__?: PerformanceState;
};

type ConnectionLike = {
    rtt?: number;
    effectiveType?: string;
    downlink?: number;
};

const getHost = (): PerformanceWindow | null => (
    typeof window !== 'undefined' ? (window as PerformanceWindow) : null
);

const getNow = (): number => (
    typeof performance !== 'undefined' && typeof performance.now === 'function'
        ? performance.now()
        : Date.now()
);

const round = (value: number | undefined, digits = 1): number | undefined => {
    if (!Number.isFinite(value)) return undefined;
    const factor = 10 ** digits;
    return Math.round((value as number) * factor) / factor;
};

const positive = (value: number): number | undefined => value >= 0 && Number.isFinite(value) ? value : undefined;

function trimFrames(samples: FrameSample[], now: number) {
    // rAF 时间戳按帧递增。只移除过期或超限的前缀，避免每帧复制整个 30 秒窗口。
    const cutoff = now - PERFORMANCE_WINDOW_MS;
    let drop = Math.max(0, samples.length - MAX_FRAME_SAMPLES);
    while (drop < samples.length && samples[drop].at < cutoff) drop++;
    if (drop > 0) samples.splice(0, drop);
}

function trimObservedEntries(state: PerformanceState, now: number) {
    const cutoff = now - PERFORMANCE_WINDOW_MS;
    state.longTaskSamples = state.longTaskSamples.filter((sample) => sample.at + sample.durationMs >= cutoff);
    state.longAnimationFrames.recent = state.longAnimationFrames.recent.filter(frame => frame.startTimeMs + frame.durationMs >= cutoff);
}

function scheduleFrame(state: PerformanceState) {
    const host = getHost();
    if (!host || typeof host.requestAnimationFrame !== 'function') return;

    host.requestAnimationFrame((timestamp) => {
        const frameAt = Number.isFinite(timestamp) ? timestamp : getNow();
        const isVisible = typeof document === 'undefined' || document.visibilityState !== 'hidden';
        if (isVisible && state.lastFrameAt !== undefined) {
            const frameTimeMs = frameAt - state.lastFrameAt;
            if (frameTimeMs > 0 && Number.isFinite(frameTimeMs)) {
                state.frameSamples.push({ at: frameAt, frameTimeMs });
            }
        }
        state.lastFrameAt = isVisible ? frameAt : undefined;
        trimFrames(state.frameSamples, frameAt);
        scheduleFrame(state);
    });
}

function installLongTaskObserver(state: PerformanceState) {
    if (typeof PerformanceObserver !== 'function') return;

    try {
        const observer = new PerformanceObserver((list) => {
            const now = getNow();
            for (const entry of list.getEntries()) {
                if (entry.entryType === 'long-animation-frame') {
                    const frame = entry as LongAnimationFrameEntry;
                    const projected = projectFeedbackLongAnimationFrames({ supported: true, recent: [{
                        startTimeMs: frame.startTime,
                        durationMs: frame.duration,
                        blockingDurationMs: frame.blockingDuration,
                        renderStartMs: frame.renderStart,
                        styleAndLayoutStartMs: frame.styleAndLayoutStart,
                        scripts: [...(frame.scripts ?? [])].sort((a, b) => b.duration - a.duration).slice(0, 3).map(script => ({
                            durationMs: script.duration,
                            executionStartMs: script.executionStart,
                            bundle: typeof script.sourceURL === 'string' ? parsePublicErrorSource(`${script.sourceURL}:0:0`)?.bundle : undefined,
                            position: script.sourceCharPosition,
                        })),
                    }] });
                    if (projected) state.longAnimationFrames.recent = [...state.longAnimationFrames.recent, ...projected.recent].slice(-8);
                    continue;
                }
                const durationMs = positive(entry.duration);
                if (durationMs === undefined) continue;
                state.longTaskSamples.push({
                    at: positive(entry.startTime) ?? now,
                    durationMs,
                });
            }
            trimObservedEntries(state, now);
        });
        observer.observe({ type: 'longtask', buffered: true });
        state.longTaskObserver = observer;
        if (PerformanceObserver.supportedEntryTypes?.includes('long-animation-frame')) {
            observer.observe({ type: 'long-animation-frame', buffered: true });
            state.longAnimationFrames.supported = true;
        }
    } catch {
        // longtask is optional and unsupported in some browsers.
    }
}

export function installPerformanceDiagnostics() {
    const host = getHost();
    if (!host || typeof performance === 'undefined' || host.__BG_PERFORMANCE_DIAGNOSTICS_INSTALLED__) {
        return;
    }

    const state: PerformanceState = {
        frameSamples: [],
        longTaskSamples: [],
        longAnimationFrames: { supported: false, recent: [] },
    };
    host.__BG_PERFORMANCE_DIAGNOSTICS_INSTALLED__ = true;
    host.__BG_PERFORMANCE_DIAGNOSTICS_STATE__ = state;
    // 后台暂停不代表前台阻塞；只重置帧边界，保留故障前的有限样本。
    document.addEventListener('visibilitychange', () => { state.lastFrameAt = undefined; });
    installLongTaskObserver(state);
    scheduleFrame(state);
}

function getFrameDiagnostics(state: PerformanceState): FeedbackPerformanceContext['frame'] {
    if (!state.frameSamples.length) return undefined;

    const buckets = new Map<number, number>();
    for (const sample of state.frameSamples) {
        const bucket = Math.floor(sample.at / 1_000);
        buckets.set(bucket, (buckets.get(bucket) ?? 0) + 1);
    }
    const frameTimes = state.frameSamples.map((sample) => sample.frameTimeMs);
    const averageFrameTimeMs = frameTimes.reduce((sum, value) => sum + value, 0) / frameTimes.length;
    const sortedFrameTimes = [...frameTimes].sort((a, b) => a - b);

    return {
        averageFps: round(1_000 / averageFrameTimeMs),
        minFps: round(1_000 / Math.max(...frameTimes)),
        averageFrameTimeMs: round(averageFrameTimeMs),
        maxFrameTimeMs: round(Math.max(...frameTimes)),
        bucketCount: buckets.size,
        sampleCount: frameTimes.length,
        p95FrameTimeMs: round(sortedFrameTimes[Math.ceil(sortedFrameTimes.length * 0.95) - 1]),
    };
}

function getLongTaskDiagnostics(state: PerformanceState): FeedbackPerformanceContext['longTasks'] {
    if (!state.longTaskSamples.length) return undefined;
    const durations = state.longTaskSamples.map((sample) => sample.durationMs);
    return {
        count: durations.length,
        totalDurationMs: round(durations.reduce((sum, value) => sum + value, 0)) ?? 0,
        maxDurationMs: round(Math.max(...durations)),
        recent: state.longTaskSamples.slice(-8).map(sample => ({
            startTimeMs: round(sample.at)!,
            durationMs: round(sample.durationMs)!,
        })),
    };
}

function getResourcePath(name: string): string {
    try {
        return new URL(name, window.location.href).pathname || '/';
    } catch {
        return name.split(/[?#]/, 1)[0] || '/';
    }
}

function getValidTtfbMs(entry: PerformanceResourceTiming): number | undefined {
    if (!(entry.responseStart > 0 && entry.requestStart > 0)) return undefined;
    const ttfb = positive(entry.responseStart - entry.requestStart);
    const duration = positive(entry.duration);
    // 某些浏览器或抓取器会返回不一致的时序；允许 1ms 精度误差，但不能把它当作有效延迟。
    return ttfb !== undefined && duration !== undefined && ttfb <= duration + 1 ? ttfb : undefined;
}

function getNetworkDiagnostics(now: number): FeedbackPerformanceContext['network'] {
    const entries = typeof performance.getEntriesByType === 'function'
        ? performance.getEntriesByType('resource')
            .filter((entry): entry is PerformanceResourceTiming => (
                entry.entryType === 'resource'
                && entry.startTime >= now - PERFORMANCE_WINDOW_MS
                && ['fetch', 'xmlhttprequest'].includes((entry as PerformanceResourceTiming).initiatorType)
            ))
        : [];
    const requests = entries.map((entry) => {
        const ttfbMs = getValidTtfbMs(entry);
        const connectMs = entry.connectEnd > 0 && entry.connectStart > 0
            ? positive(entry.connectEnd - entry.connectStart)
            : undefined;
        return {
            path: getResourcePath(entry.name),
            initiatorType: entry.initiatorType || undefined,
            durationMs: round(positive(entry.duration) ?? 0) ?? 0,
            ttfbMs: round(ttfbMs),
            connectMs: round(connectMs),
        };
    });
    const connection = typeof navigator !== 'undefined'
        ? (navigator as Navigator & { connection?: ConnectionLike }).connection
        : undefined;
    const durations = entries.map((entry) => entry.duration).filter(Number.isFinite);
    const ttfbCandidates = entries.filter((entry) => entry.responseStart > 0 && entry.requestStart > 0);
    const ttfbs = ttfbCandidates
        .map(getValidTtfbMs)
        .filter((value): value is number => value !== undefined);
    const invalidTtfbSampleCount = ttfbCandidates.length - ttfbs.length;

    if (!connection && !requests.length) return undefined;
    return {
        connectionRttMs: round(connection?.rtt),
        effectiveType: connection?.effectiveType,
        downlinkMbps: round(connection?.downlink),
        requestCount: requests.length,
        averageDurationMs: durations.length ? round(durations.reduce((sum, value) => sum + value, 0) / durations.length) : undefined,
        maxDurationMs: durations.length ? round(Math.max(...durations)) : undefined,
        averageTtfbMs: ttfbs.length ? round(ttfbs.reduce((sum, value) => sum + value, 0) / ttfbs.length) : undefined,
        ...(invalidTtfbSampleCount > 0 ? { invalidTtfbSampleCount } : {}),
        recentRequests: requests.slice(-MAX_RECENT_REQUESTS),
    };
}

export function getPerformanceDiagnostics(): FeedbackPerformanceContext | undefined {
    const host = getHost();
    const state = host?.__BG_PERFORMANCE_DIAGNOSTICS_STATE__;
    if (!host || !state || typeof performance === 'undefined') return undefined;

    const now = getNow();
    trimFrames(state.frameSamples, now);
    trimObservedEntries(state, now);
    return {
        capturedAt: new Date().toISOString(),
        windowMs: PERFORMANCE_WINDOW_MS,
        timeOriginMs: Number.isFinite(performance.timeOrigin) ? performance.timeOrigin : undefined,
        frame: getFrameDiagnostics(state),
        longTasks: getLongTaskDiagnostics(state),
        longAnimationFrames: structuredClone(state.longAnimationFrames),
        network: getNetworkDiagnostics(now),
    };
}
