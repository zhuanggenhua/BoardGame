export type FeedbackDiagnosticMetadataProjection = {
    source?: 'user' | 'client-auto' | 'server';
    collectionStatus?: 'complete' | 'partial' | 'failed';
    replayability?: 'full' | 'partial' | 'unreplayable';
    missingFields?: string[];
};

export function projectFeedbackDiagnosticMetadata(value: unknown): FeedbackDiagnosticMetadataProjection;
export type FeedbackLongAnimationFrameDiagnostics = {
    supported: boolean;
    recent: Array<{
        startTimeMs: number;
        durationMs: number;
        blockingDurationMs?: number;
        renderStartMs?: number;
        styleAndLayoutStartMs?: number;
        scripts: Array<{ durationMs: number; executionStartMs?: number; bundle?: string; position?: number }>;
    }>;
};
export function projectFeedbackLongAnimationFrames(value: unknown): FeedbackLongAnimationFrameDiagnostics | undefined;
export function projectStoredFeedbackErrorLocation(value: unknown): { bundle: string; line: number; column: number } | undefined;
export function projectFailedFeedbackAsset(value: unknown): {
    path: string;
    observedAt: string;
    responseStatus?: number;
    probeResult?: 'response' | 'timeout' | 'network_error';
    probeStatus?: number;
    probeRedirected?: boolean;
    durationMs?: number;
    transferSize?: number;
    encodedBodySize?: number;
    decodedBodySize?: number;
    timingResponseStartPresent?: boolean;
    online?: boolean;
} | undefined;
