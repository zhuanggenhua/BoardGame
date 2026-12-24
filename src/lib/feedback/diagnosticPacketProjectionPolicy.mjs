const SAFE_DIAGNOSTIC_SOURCES = new Set(['user', 'client-auto', 'server']);
const SAFE_COLLECTION_STATUSES = new Set(['complete', 'partial', 'failed']);
const SAFE_REPLAYABILITIES = new Set(['full', 'partial', 'unreplayable']);
const SAFE_MISSING_FIELDS = new Set([
    'correlation.matchId',
    'correlation.roomId',
    'correlation.requestId',
    'correlation.stateId',
    'correlation.stateRevision',
    'correlation.decisionEpoch',
    'randomCursor',
    'privateReplay',
    'privateReplay.trigger',
    'privateReplay.stateSnapshot',
    'snapshots.at',
    'snapshots.privateStateRedacted',
    'snapshots.before',
    'snapshots.after',
    'undo.snapshots',
]);

const MAX_MISSING_FIELDS = 12;

function safeEnum(value, allowed) {
    if (typeof value !== 'string') return undefined;
    const normalized = value.trim();
    return allowed.has(normalized) ? normalized : undefined;
}

/** Shared public/triage projection policy for historical diagnostic metadata. */
export function projectFeedbackDiagnosticMetadata(value) {
    const packet = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    const source = safeEnum(packet.source, SAFE_DIAGNOSTIC_SOURCES);
    const collectionStatus = safeEnum(packet.collectionStatus, SAFE_COLLECTION_STATUSES);
    const replayability = safeEnum(packet.replayability, SAFE_REPLAYABILITIES);
    const missingFields = Array.isArray(packet.missingFields)
        ? [...new Set(packet.missingFields
            .filter((field) => typeof field === 'string')
            .map((field) => field.trim())
            .filter((field) => SAFE_MISSING_FIELDS.has(field)))].slice(0, MAX_MISSING_FIELDS)
        : undefined;

    return {
        ...(source ? { source } : {}),
        ...(collectionStatus ? { collectionStatus } : {}),
        ...(replayability ? { replayability } : {}),
        ...(missingFields ? { missingFields } : {}),
    };
}

export function projectStoredFeedbackErrorLocation(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
    const { bundle, line, column } = value;
    if (typeof bundle !== 'string' || !/^[a-zA-Z0-9_-]{8,16}$/.test(bundle)
        || !Number.isInteger(line) || line < 0 || line > 9999999
        || !Number.isInteger(column) || column < 0 || column > 9999999) return undefined;
    return { bundle, line, column };
}

export function projectFailedFeedbackAsset(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
    const { path, observedAt, responseStatus, timingResponseStartPresent, online, probeResult, probeStatus, probeRedirected } = value;
    const publicAssetPath = /^\/assets\/(?:[A-Za-z0-9_.-]+\.(?:css|js)|i18n\/(?:[A-Za-z0-9_-]+\/)+[A-Za-z0-9_.-]+\.(?:webp|png|jpe?g|avif|gif|svg))$/;
    if (typeof path !== 'string' || path.length > 256 || !publicAssetPath.test(path)
        || typeof observedAt !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(observedAt)
        || !Number.isFinite(Date.parse(observedAt))) return undefined;
    const timings = Object.fromEntries(
        ['durationMs', 'transferSize', 'encodedBodySize', 'decodedBodySize']
            .filter((key) => Number.isFinite(value[key]) && value[key] >= 0)
            .map((key) => [key, value[key]]),
    );
    return {
        path, observedAt, ...timings,
        ...(Number.isInteger(responseStatus) && responseStatus >= 100 && responseStatus <= 599 ? { responseStatus } : {}),
        ...(typeof timingResponseStartPresent === 'boolean' ? { timingResponseStartPresent } : {}),
        ...(typeof online === 'boolean' ? { online } : {}),
        ...(['response', 'timeout', 'network_error'].includes(probeResult) ? { probeResult } : {}),
        ...(Number.isInteger(probeStatus) && probeStatus >= 100 && probeStatus <= 599 ? { probeStatus } : {}),
        ...(typeof probeRedirected === 'boolean' ? { probeRedirected } : {}),
    };
}

/** 长帧只允许对时数值和公开构建指纹，拒绝原始脚本URL/函数名。 */
export function projectFeedbackLongAnimationFrames(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value) || typeof value.supported !== 'boolean') return undefined;
    const numbers = (source, keys) => Object.fromEntries(keys
        .filter(key => Number.isFinite(source[key]) && source[key] >= 0)
        .map(key => [key, source[key]]));
    const recent = Array.isArray(value.recent) ? value.recent.slice(-8).flatMap(frame => {
        if (!frame || typeof frame !== 'object' || !Number.isFinite(frame.startTimeMs) || frame.startTimeMs < 0
            || !Number.isFinite(frame.durationMs) || frame.durationMs < 0) return [];
        const scripts = Array.isArray(frame.scripts) ? frame.scripts.slice(0, 3).flatMap(script => {
            if (!script || typeof script !== 'object') return [];
            const bundle = projectStoredFeedbackErrorLocation({ bundle: script.bundle, line: 0, column: 0 })?.bundle;
            const timing = numbers(script, ['durationMs', 'executionStartMs']);
            if (timing.durationMs === undefined) return [];
            return [{ ...timing, ...(bundle ? { bundle, ...numbers(script, ['position']) } : {}) }];
        }) : [];
        return [{ ...numbers(frame, ['startTimeMs', 'durationMs', 'blockingDurationMs', 'renderStartMs', 'styleAndLayoutStartMs']), scripts }];
    }) : [];
    return { supported: value.supported, recent };
}
