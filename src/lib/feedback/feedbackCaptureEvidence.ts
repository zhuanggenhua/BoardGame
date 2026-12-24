import type { FeedbackClientContext, FeedbackErrorContext } from './feedbackPayload';
import { projectFailedFeedbackAsset, projectFeedbackLongAnimationFrames, projectStoredFeedbackErrorLocation } from './diagnosticPacketProjectionPolicy.mjs';

/** 管理页两个复制入口共用，避免只显示汇总而再次丢失已保存的定位证据。 */
export function buildFeedbackCaptureEvidence(client?: FeedbackClientContext | null, error?: FeedbackErrorContext | null): string[] {
    const performance = client?.performance;
    const frame = performance?.frame;
    const frameSummary = Object.fromEntries(['sampleCount', 'p95FrameTimeMs']
        .flatMap(key => {
            const value = frame?.[key as keyof typeof frame];
            return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? [[key, value]] : [];
        }));
    const recent = performance?.longTasks?.recent?.slice(-8).flatMap(sample => (
        Number.isFinite(sample.startTimeMs) && sample.startTimeMs >= 0
        && Number.isFinite(sample.durationMs) && sample.durationMs >= 0
            ? [{ startTimeMs: sample.startTimeMs, durationMs: sample.durationMs }] : []
    ));
    const frames = error?.frames?.slice(0, 8).map(projectStoredFeedbackErrorLocation).filter(Boolean);
    const failedAsset = projectFailedFeedbackAsset(client?.failedAsset);
    const longAnimationFrames = projectFeedbackLongAnimationFrames(performance?.longAnimationFrames);
    return [
        ...(performance ? [`- performance.capturedAt: ${performance.capturedAt}; timeOriginMs: ${performance.timeOriginMs ?? '-'}; windowMs: ${performance.windowMs}`] : []),
        ...(Object.keys(frameSummary).length ? [`- performance.frame.samples: ${JSON.stringify(frameSummary)}`] : []),
        ...(recent?.length ? [`- performance.longTasks.recent: ${JSON.stringify(recent)}`] : []),
        ...(longAnimationFrames ? [`- performance.longAnimationFrames: ${JSON.stringify(longAnimationFrames)}`] : []),
        ...(frames?.length ? [`- error.frames: ${JSON.stringify(frames)}`] : []),
        ...(failedAsset ? [`- failedAsset: ${JSON.stringify(failedAsset)}`] : []),
    ];
}
