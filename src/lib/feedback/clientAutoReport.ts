import { FEEDBACK_API_URL, IS_DEV_API_DISABLED } from '../../config/server';
import { isStaleChunkError } from '../staleChunkReloadGuard';
import { buildFeedbackClientContext, getCurrentRouteContext } from './clientFeedbackContext';
import { buildGameFeedbackActionLog, buildGameFeedbackStateSnapshot } from './gameFeedbackDiagnostics';
import {
    getCurrentGameFeedbackContext,
    getCurrentGameFeedbackDiagnosticContext,
    getCurrentGameFeedbackReplayTriggerReference,
} from './gameFeedbackContext';
import { setLastErrorContext } from './errorContext';
import { parsePublicErrorSource } from '../../shared/publicErrorLocation';
import { deliverFeedbackWithRetry, FeedbackDeliveryHttpError } from './feedbackDelivery';
import { prepareFeedbackReplayCapture, requestFeedbackReplayCapture } from './feedbackReplayBridge';
import {
    buildFeedbackDiagnosticPacket,
    serializeFeedbackDiagnosticPacket,
} from './diagnosticPacket';

const DEFAULT_CLIENT_AUTO_REPORT_SOURCE = 'client-auto-report';
const DEDUPE_STORAGE_PREFIX = 'bg:auto-feedback:v1:';
const DEDUPE_TTL_MS = 6 * 60 * 60 * 1000;
const inMemoryReportedKeys = new Map<string, number>();
const inFlightReports = new Set<string>();

type ClientAutoReportWindow = Window & {
    __BG_ALLOW_CLIENT_AUTO_REPORT_IN_TEST__?: boolean;
};

export const CLIENT_AUTO_REPORT_ALLOWED_SOURCES = [
    'client-auto-report',
    'client-runtime-guard',
    'client-window-error',
    'client-unhandled-rejection',
    'react-error-boundary',
    'board-render-error',
    'home-modal-error-boundary',
] as const;

export type ClientAutoReportSource = typeof CLIENT_AUTO_REPORT_ALLOWED_SOURCES[number];

type ClientAutoReportPayload = {
    content: string;
    autoReportKind: string;
    gameId: string;
    gameName: string;
    source?: ClientAutoReportSource;
    playerId?: string | null;
    boardPlayers?: { count: number; playerIdPresent: boolean; playerExists?: boolean };
    errorName: string;
    causeName?: string;
    causeSource?: string;
    errorMessage: string;
    errorSource: string;
    stack?: string;
    jsStack?: string;
    componentStack?: string;
};

function getStorageKey(signature: string): string {
    return `${DEDUPE_STORAGE_PREFIX}${signature}`;
}

function normalizeGameIdCandidate(value?: string | null): string | undefined {
    if (typeof value !== 'string') return undefined;
    const normalized = value.trim().toLowerCase();
    return normalized || undefined;
}

function resolveClientAutoReportGameId(
    payloadGameId: string,
    payloadGameName: string,
    routeGameId?: string,
): string {
    const normalizedPayloadGameId = normalizeGameIdCandidate(payloadGameId);
    const normalizedPayloadGameName = normalizeGameIdCandidate(payloadGameName);
    const normalizedRouteGameId = normalizeGameIdCandidate(routeGameId);
    const normalizedFallbackGameId = normalizedPayloadGameId && normalizedPayloadGameId !== 'unknown'
        ? normalizedPayloadGameId
        : normalizedPayloadGameName && normalizedPayloadGameName !== 'client'
            ? normalizedPayloadGameName
            : undefined;
    const shouldPreferRouteGameId = normalizedPayloadGameId === 'unknown'
        || (normalizedPayloadGameId === 'client' && normalizedPayloadGameName === 'client');

    if (shouldPreferRouteGameId) {
        return normalizedRouteGameId ?? normalizedFallbackGameId ?? normalizedPayloadGameName ?? 'client';
    }

    return normalizedPayloadGameId ?? normalizedRouteGameId ?? normalizedPayloadGameName ?? 'client';
}

function hasRecentReport(signature: string): boolean {
    const reportedAt = inMemoryReportedKeys.get(signature);
    if (reportedAt !== undefined && Date.now() - reportedAt <= DEDUPE_TTL_MS) return true;
    inMemoryReportedKeys.delete(signature);
    if (typeof window === 'undefined') return false;

    try {
        const raw = window.localStorage.getItem(getStorageKey(signature));
        if (!raw) return false;
        const timestamp = Number(raw);
        if (!Number.isFinite(timestamp)) return false;
        if (Date.now() - timestamp > DEDUPE_TTL_MS) {
            window.localStorage.removeItem(getStorageKey(signature));
            return false;
        }
        inMemoryReportedKeys.set(signature, timestamp);
        return true;
    } catch {
        return false;
    }
}

function markRecentReport(signature: string) {
    inMemoryReportedKeys.set(signature, Date.now());
    if (typeof window === 'undefined') return;
    try {
        window.localStorage.setItem(getStorageKey(signature), String(Date.now()));
    } catch {
        // ignore storage failures
    }
}

function isKnownClientAudioDeviceNoise(payload: ClientAutoReportPayload): boolean {
    const normalizedMessage = payload.errorMessage.trim().toLowerCase();
    const normalizedName = payload.errorName.trim().toLowerCase();
    if (!normalizedMessage) {
        return false;
    }
    return normalizedMessage.includes('failed to start the audio device')
        && normalizedName === 'invalidstateerror';
}

function isKnownClientAudioCodecNoise(payload: ClientAutoReportPayload): boolean {
    const normalizedMessage = payload.errorMessage.trim().toLowerCase();
    if (!normalizedMessage) {
        return false;
    }
    return normalizedMessage.includes('no codec support for selected audio sources')
        || normalizedMessage.includes('decoding audio data failed')
        || /^failed loading audio file with status: \d+\.?$/.test(normalizedMessage);
}

function isKnownClientAudioHowlerCodeNoise(payload: ClientAutoReportPayload): boolean {
    const normalizedMessage = payload.errorMessage.trim().toLowerCase();
    const normalizedStack = `${payload.stack ?? ''}\n${payload.jsStack ?? ''}`.toLowerCase();
    if (normalizedMessage !== '4') {
        return false;
    }
    return normalizedStack.includes('vendor-howler')
        || normalizedStack.includes('howler');
}

function isGenericScriptErrorNoise(payload: ClientAutoReportPayload): boolean {
    const normalizedMessage = payload.errorMessage.trim().toLowerCase();
    return /^script error\.?$/.test(normalizedMessage);
}

function isResizeObserverLoopNoise(payload: ClientAutoReportPayload): boolean {
    if ((payload.source || DEFAULT_CLIENT_AUTO_REPORT_SOURCE) !== 'client-window-error') {
        return false;
    }
    const normalizedMessage = payload.errorMessage.trim().toLowerCase();
    return normalizedMessage === 'resizeobserver loop completed with undelivered notifications.'
        || normalizedMessage === 'resizeobserver loop limit exceeded';
}

function isCapacitorPluginNotImplementedNoise(payload: ClientAutoReportPayload): boolean {
    const normalizedMessage = payload.errorMessage.trim().toLowerCase();
    return /^"?(app|capacitorupdater)"? plugin is not implemented on android$/.test(normalizedMessage);
}

function isAbortErrorNoise(payload: ClientAutoReportPayload): boolean {
    const normalizedMessage = payload.errorMessage.trim().toLowerCase();
    const normalizedName = payload.errorName.trim().toLowerCase();
    return normalizedName === 'aborterror'
        && /^the operation was aborted\.?$/.test(normalizedMessage);
}

function isEmptyGenericUnhandledRejectionNoise(payload: ClientAutoReportPayload): boolean {
    const normalizedMessage = payload.errorMessage.trim().toLowerCase();
    const normalizedName = payload.errorName.trim().toLowerCase();
    const normalizedStack = `${payload.stack ?? ''}${payload.jsStack ?? ''}${payload.componentStack ?? ''}`.trim();
    return (payload.source || DEFAULT_CLIENT_AUTO_REPORT_SOURCE) === 'client-unhandled-rejection'
        && normalizedName === 'unhandledrejection'
        && normalizedMessage === 'unhandled rejection'
        && normalizedStack.length === 0;
}

function isWebKitBareLoadFailedNoise(payload: ClientAutoReportPayload): boolean {
    const normalizedMessage = payload.errorMessage.trim().toLowerCase();
    const normalizedName = payload.errorName.trim().toLowerCase();
    const normalizedStack = `${payload.stack ?? ''}${payload.jsStack ?? ''}${payload.componentStack ?? ''}`.trim();
    return (payload.source || DEFAULT_CLIENT_AUTO_REPORT_SOURCE) === 'client-unhandled-rejection'
        && normalizedName === 'typeerror'
        && normalizedMessage === 'load failed'
        && payload.errorSource === 'window.unhandledrejection'
        && normalizedStack.length === 0;
}

function isBrowserExtensionInjectionNoise(payload: ClientAutoReportPayload): boolean {
    const normalizedMessage = payload.errorMessage.trim().toLowerCase();
    const normalizedStack = `${payload.stack ?? ''}\n${payload.jsStack ?? ''}\n${payload.errorSource ?? ''}`.toLowerCase();
    const isExtensionFrame = normalizedStack.includes('chrome-extension://')
        || normalizedStack.includes('moz-extension://')
        || normalizedStack.includes('safari-web-extension://')
        || normalizedStack.includes('ms-browser-extension://');
    if (!isExtensionFrame || hasAppStackFrame(payload.stack) || hasAppStackFrame(payload.jsStack)) {
        return false;
    }

    if (normalizedMessage.includes('cannot redefine property: ethereum')
        || normalizedMessage.includes('func sseerror not found')) {
        return true;
    }

    return normalizedStack.includes('chrome-extension://')
        || normalizedStack.includes('moz-extension://')
        || normalizedStack.includes('safari-web-extension://')
        || normalizedStack.includes('ms-browser-extension://');
}

function isCloudflareBeaconNoise(payload: ClientAutoReportPayload): boolean {
    const normalizedMessage = payload.errorMessage.trim().toLowerCase();
    const normalizedStack = `${payload.stack ?? ''}\n${payload.jsStack ?? ''}\n${payload.errorSource ?? ''}`.toLowerCase();
    if (!normalizedStack.includes('static.cloudflareinsights.com/beacon.min.js')) {
        return false;
    }
    if (hasAppStackFrame(payload.stack) || hasAppStackFrame(payload.jsStack) || hasAppStackFrame(payload.componentStack)) {
        return false;
    }

    return normalizedMessage === "cannot read properties of undefined (reading 'readystate')"
        || normalizedMessage === 'cannot read properties of undefined (reading "readystate")'
        || normalizedMessage.endsWith('.at is not a function');
}

function isAnonymousTopLevelDocumentSource(errorSource: string): boolean {
    if (typeof window === 'undefined') {
        return false;
    }
    const trimmedSource = errorSource.trim();
    const match = /^(.*):(\d+):(\d+)$/.exec(trimmedSource);
    if (!match) {
        return false;
    }

    const [, rawUrl, rawLine, rawColumn] = match;
    const line = Number(rawLine);
    const column = Number(rawColumn);
    if (!Number.isFinite(line) || !Number.isFinite(column) || line !== 1 || column > 80) {
        return false;
    }

    try {
        const sourceUrl = new URL(rawUrl, window.location.href);
        const currentUrl = new URL(window.location.href);
        return sourceUrl.pathname === currentUrl.pathname
            && sourceUrl.search === currentUrl.search;
    } catch {
        return false;
    }
}

function hasAppStackFrame(stack?: string): boolean {
    if (!stack) {
        return false;
    }
    const normalizedStack = stack.toLowerCase();
    return normalizedStack.includes('/assets/')
        || normalizedStack.includes('/src/')
        || normalizedStack.includes('webpack-internal:')
        || normalizedStack.includes('vite/dist/');
}

function isAnonymousInjectedWindowErrorNoise(payload: ClientAutoReportPayload): boolean {
    if ((payload.source || DEFAULT_CLIENT_AUTO_REPORT_SOURCE) !== 'client-window-error') {
        return false;
    }
    if (!isAnonymousTopLevelDocumentSource(payload.errorSource) || hasAppStackFrame(payload.stack)) {
        return false;
    }

    const normalizedName = payload.errorName.trim().toLowerCase();
    const isUndefinedGlobal = normalizedName === 'referenceerror'
        && /^[a-z_$][a-z0-9_$]* is not defined$/i.test(payload.errorMessage.trim());
    const isAnonymousPropertyRead = normalizedName === 'typeerror'
        && /^cannot read properties of undefined \(reading ['"][a-z0-9_$-]+['"]\)$/i.test(payload.errorMessage.trim());

    return isUndefinedGlobal || isAnonymousPropertyRead;
}

function isKnownDiceBoxThirdPartyRenderNoise(payload: ClientAutoReportPayload): boolean {
    if ((payload.source || DEFAULT_CLIENT_AUTO_REPORT_SOURCE) !== 'client-window-error') {
        return false;
    }

    const normalizedName = payload.errorName.trim().toLowerCase();
    const normalizedMessage = payload.errorMessage.trim().toLowerCase();
    const normalizedStack = `${payload.stack ?? ''}\n${payload.jsStack ?? ''}\n${payload.errorSource ?? ''}`.toLowerCase();
    return normalizedName === 'typeerror'
        && normalizedMessage === "cannot read properties of null (reading 'trim')"
        && normalizedStack.includes('dice-box-threejs');
}

const getFailedCssAssetPath = (message: string): string | undefined => (
    /Unable to preload CSS for (\/assets\/[A-Za-z0-9_.-]+\.css)\b/.exec(message)?.[1]
);

function shouldSkipClientAutoReport(payload: ClientAutoReportPayload): boolean {
    const normalizedMessage = payload.errorMessage.trim();
    const normalizedName = payload.errorName.trim();
    if (!normalizedMessage && !normalizedName) {
        return true;
    }
    if (isGenericScriptErrorNoise(payload)) {
        return true;
    }
    if (isResizeObserverLoopNoise(payload)) {
        return true;
    }
    // CSS恢复也需要保留原有资源失败诊断；不能被新增的stale分类提前吞掉。
    if (isStaleChunkError(new Error(normalizedMessage || normalizedName)) && !getFailedCssAssetPath(normalizedMessage)) {
        return true;
    }
    if (isCapacitorPluginNotImplementedNoise(payload)) {
        return true;
    }
    if (isKnownClientAudioDeviceNoise(payload)) {
        return true;
    }
    if (isKnownClientAudioCodecNoise(payload)) {
        return true;
    }
    if (isKnownClientAudioHowlerCodeNoise(payload)) {
        return true;
    }
    if (isAbortErrorNoise(payload)) {
        return true;
    }
    if (isEmptyGenericUnhandledRejectionNoise(payload)) {
        return true;
    }
    if (isWebKitBareLoadFailedNoise(payload)) {
        return true;
    }
    if (isBrowserExtensionInjectionNoise(payload)) {
        return true;
    }
    if (isCloudflareBeaconNoise(payload)) {
        return true;
    }
    if (isKnownDiceBoxThirdPartyRenderNoise(payload)) {
        return true;
    }
    if (isAnonymousInjectedWindowErrorNoise(payload)) {
        return true;
    }
    return false;
}

export async function reportClientAutoFeedbackOnce(signature: string, payload: ClientAutoReportPayload) {
    const combinedStack = payload.stack
        ?? [payload.jsStack ?? '', payload.componentStack ?? ''].filter(Boolean).join('\n');

    setLastErrorContext({
        name: payload.errorName,
        causeName: payload.causeName,
        causeSource: payload.causeSource && parsePublicErrorSource(payload.causeSource)
            ? payload.causeSource : undefined,
        message: payload.errorMessage,
        stack: combinedStack,
        source: payload.errorSource,
        jsStack: payload.jsStack ?? payload.stack,
        componentStack: payload.componentStack,
    });

    if (typeof window === 'undefined') return;
    const allowInTest = (window as ClientAutoReportWindow).__BG_ALLOW_CLIENT_AUTO_REPORT_IN_TEST__ === true;
    if ((import.meta as { env?: Record<string, unknown> }).env?.MODE === 'test' && !allowInTest) return;
    if (IS_DEV_API_DISABLED) return;
    if (shouldSkipClientAutoReport(payload)) return;
    const { matchId, mode, gameIdFromRoute } = getCurrentRouteContext();
    const gameId = resolveClientAutoReportGameId(payload.gameId, payload.gameName, gameIdFromRoute);
    // 同一个框架包装错误可能来自不同的游戏或组件产物。
    const reportKey = JSON.stringify([gameId, payload.causeName, payload.causeSource, signature]);
    if (hasRecentReport(reportKey) || inFlightReports.has(reportKey)) return;
    const source = payload.source || DEFAULT_CLIENT_AUTO_REPORT_SOURCE;
    const gameFeedbackContext = getCurrentGameFeedbackContext();
    const diagnosticContext = getCurrentGameFeedbackDiagnosticContext();
    const state = diagnosticContext.state ?? gameFeedbackContext?.state;
    const playerId = payload.playerId ?? gameFeedbackContext?.playerId ?? undefined;
    const clientContext = buildFeedbackClientContext({ mode, matchId, playerId, gameId });
    if (payload.boardPlayers) clientContext.boardPlayers = payload.boardPlayers;
    const assetPath = getFailedCssAssetPath(payload.errorMessage);
    if (assetPath) {
        let entry: PerformanceResourceTiming | undefined;
        try {
            const entries = typeof performance.getEntriesByName === 'function'
                ? performance.getEntriesByName(new URL(assetPath, window.location.origin).href, 'resource') : [];
            entry = entries[entries.length - 1] as PerformanceResourceTiming | undefined;
        } catch {
            // 性能条目不可读时仍提交原始错误，不能让诊断采集中断反馈。
        }
        const status = entry && 'responseStatus' in entry ? Number(entry.responseStatus) : 0;
        clientContext.failedAsset = {
            path: assetPath,
            observedAt: new Date().toISOString(),
            ...(status > 0 ? { responseStatus: status } : {}),
            ...(entry ? { durationMs: entry.duration, transferSize: entry.transferSize } : {}),
            ...(entry && Number.isFinite(entry.encodedBodySize) ? { encodedBodySize: entry.encodedBodySize } : {}),
            ...(entry && Number.isFinite(entry.decodedBodySize) ? { decodedBodySize: entry.decodedBodySize } : {}),
            ...(entry && Number.isFinite(entry.responseStart) ? { timingResponseStartPresent: entry.responseStart > 0 } : {}),
            ...(typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean' ? { online: navigator.onLine } : {}),
        };
    }
    const privateReplayRequired = mode === 'online' && Boolean(matchId && playerId);
    const actionLog = state
        ? buildGameFeedbackActionLog(state)
        : undefined;
    const stateSnapshot = state
        ? buildGameFeedbackStateSnapshot(state)
        : undefined;
    const replayTrigger = privateReplayRequired ? getCurrentGameFeedbackReplayTriggerReference() : undefined;

    inFlightReports.add(reportKey);

    try {
        // 仅在失败现场缺少资源响应状态时补一次同源 HEAD 探测；探测结果不代表原请求的状态。
        if (assetPath && clientContext.failedAsset && !clientContext.failedAsset.responseStatus) {
            const controller = new AbortController();
            const timeout = window.setTimeout(() => controller.abort(), 2000);
            try {
                const probe = await fetch(assetPath, { method: 'HEAD', cache: 'no-store', credentials: 'same-origin', signal: controller.signal });
                clientContext.failedAsset.probeResult = 'response';
                if (probe.status >= 100 && probe.status <= 599) clientContext.failedAsset.probeStatus = probe.status;
                clientContext.failedAsset.probeRedirected = probe.redirected;
            } catch {
                clientContext.failedAsset.probeResult = controller.signal.aborted ? 'timeout' : 'network_error';
            } finally {
                window.clearTimeout(timeout);
            }
        }
        const replayCapture = privateReplayRequired && matchId && playerId
            ? await prepareFeedbackReplayCapture(matchId, playerId, replayTrigger) : undefined;
        const diagnostic = buildFeedbackDiagnosticPacket({
            ...diagnosticContext,
            state,
            clientContext,
            source: 'client-auto',
            chainId: 'auto-' + reportKey,
            privateReplayRequired,
            privateReplayTriggerCaptured: replayCapture?.triggerCaptured === true,
            collectionErrors: privateReplayRequired
                ? [replayCapture ? 'private_replay_pending_attachment' : 'private_replay_prepare_failed']
                : undefined,
        });
        const diagnosticPacket = serializeFeedbackDiagnosticPacket(diagnostic);
        const body = JSON.stringify({
                content: payload.content,
                type: 'bug',
                severity: 'high',
                source,
                autoReportKind: payload.autoReportKind,
                gameName: payload.gameName === 'client' ? gameId : payload.gameName,
                contactInfo: `auto:${source}`,
                actionLog,
                stateSnapshot,
                diagnosticPacket,
                clientContext,
                errorContext: {
                    name: payload.errorName,
                    causeName: payload.causeName,
                    causeSource: payload.causeSource,
                    message: payload.errorMessage,
                    stack: combinedStack,
                    source: payload.errorSource,
                    jsStack: payload.jsStack ?? payload.stack,
                    componentStack: payload.componentStack,
                },
            });
        let feedbackId: string | undefined;
        await deliverFeedbackWithRetry(async () => {
            const response = await fetch(FEEDBACK_API_URL, {
                method: 'POST', headers: { 'Content-Type': 'application/json' }, body,
            });
            if (!response.ok) throw new FeedbackDeliveryHttpError(response.status);
            if (mode === 'online' && matchId && playerId) {
                const responseBody = await response.json() as { _id?: unknown };
                if (typeof responseBody._id === 'string') feedbackId = responseBody._id;
            }
        });
        if (privateReplayRequired && matchId && playerId) {
            const captured = feedbackId && replayCapture
                ? await requestFeedbackReplayCapture(matchId, playerId, feedbackId, replayCapture.captureId)
                : false;
            if (!captured) console.warn('[client-auto-report] authoritative feedback capture failed', { matchId, feedbackId });
        }
        markRecentReport(reportKey);
    } catch (error) {
        console.warn('[client-auto-report] feedback submit failed', error);
    } finally {
        inFlightReports.delete(reportKey);
    }
}
