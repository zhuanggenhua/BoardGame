import type { FeedbackClientContext } from './feedbackPayload';
import { projectFailedFeedbackAsset } from './diagnosticPacketProjectionPolicy.mjs';

type ResourceFailureWindow = Window & {
    __BG_RESOURCE_FAILURE_CAPTURE_INSTALLED__?: boolean;
    __BG_LAST_FAILED_RESOURCE__?: FeedbackClientContext['failedAsset'];
};

/** 预加载器使用离屏Image，其error不会到达window，需从正式加载owner记录。 */
export function recordFeedbackResourceFailure(source: string) {
    if (typeof window === 'undefined') return;
    const host = window as ResourceFailureWindow;
    let url: URL;
    try { url = new URL(source, window.location.href); } catch { return; }
    const path = url.origin === window.location.origin ? url.pathname
        : url.origin === 'https://assets.easyboardgame.top' && url.pathname.startsWith('/official/')
            ? `/assets/${url.pathname.slice('/official/'.length)}` : undefined;
    const failure = projectFailedFeedbackAsset({ path, observedAt: new Date().toISOString(), online: navigator.onLine });
    if (!failure) return;
    host.__BG_LAST_FAILED_RESOURCE__ = failure;
    // 资源失败本身已捕获；浏览器未提供/禁止性能条目时不丢掉基础失败信息。
    let entries: PerformanceEntry[];
    try { entries = performance.getEntriesByName?.(url.href, 'resource') ?? []; } catch { return; }
    const entry = entries.at(-1) as PerformanceResourceTiming | undefined;
    if (!entry) return;
    host.__BG_LAST_FAILED_RESOURCE__ = projectFailedFeedbackAsset({
        ...failure,
        responseStatus: (entry as PerformanceResourceTiming & { responseStatus?: number }).responseStatus,
        durationMs: entry.duration,
        transferSize: entry.transferSize,
        encodedBodySize: entry.encodedBodySize,
        decodedBodySize: entry.decodedBodySize,
        timingResponseStartPresent: entry.responseStart > 0,
    });
}

/** 只记录正式构建/官方卡图加载失败，不主动请求资源或生成截图。 */
export function installResourceFailureDiagnostics() {
    if (typeof window === 'undefined') return;
    const host = window as ResourceFailureWindow;
    if (host.__BG_RESOURCE_FAILURE_CAPTURE_INSTALLED__) return;
    host.__BG_RESOURCE_FAILURE_CAPTURE_INSTALLED__ = true;
    host.addEventListener('error', event => {
        const target = event.target;
        const source = target instanceof HTMLImageElement ? target.currentSrc || target.src
            : target instanceof HTMLScriptElement ? target.src
                : target instanceof HTMLLinkElement ? target.href : undefined;
        if (!source) return;
        recordFeedbackResourceFailure(source);
    }, true);
}

export function getResourceFailureDiagnostics(): FeedbackClientContext['failedAsset'] {
    return typeof window === 'undefined' ? undefined
        : (window as ResourceFailureWindow).__BG_LAST_FAILED_RESOURCE__;
}
