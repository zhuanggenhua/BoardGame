import { BadRequestException, ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import type { PipelineStage } from 'mongoose';
import { normalizeDeveloperGameIds } from '../auth/schemas/developer-game-access';
import { User, type UserDocument } from '../auth/schemas/user.schema';
import type { UserRole } from '../auth/schemas/user-role';
import {
    projectFeedbackActionLogText,
    projectFeedbackDiagnosticPacket,
    projectFeedbackReasonCode,
    projectFeedbackSnapshotText,
} from '../../../../../src/lib/feedback/diagnosticPacket';
import { projectFailedFeedbackAsset, projectFeedbackDiagnosticMetadata, projectFeedbackLongAnimationFrames } from '../../../../../src/lib/feedback/diagnosticPacketProjectionPolicy.mjs';
import { buildExternalFeedbackScope, normalizeFeedbackOrigin, PUBLIC_AUTO_FEEDBACK_SOURCES } from '../../../../../src/lib/feedback/feedbackOrigin.mjs';
import {
    Feedback,
    FeedbackDiagnosticPacket,
    FeedbackDocument,
    FeedbackReporterType,
    FeedbackStatus,
} from './feedback.schema';
import { AttachPrivateReplayDto, CreateFeedbackDto, CreateSystemFeedbackDto, FeedbackFilterDto, parseBoolean, QueryFeedbackDto, UpdateFeedbackStatusDto } from './dto';
import { projectSafeErrorLocation, projectSafeStackFrames, projectSafeStackLocation } from './errorLocation';
import { ExternalGameRecord, type ExternalGameDocument } from '../ugc/schemas/external-game.schema';

type FeedbackManagerScope = {
    actorUserId: string;
    actorUserObjectId: Types.ObjectId | null;
    role: UserRole;
    developerGameIds: string[] | null;
};

const DEFAULT_USER_SOURCE = 'feedback-modal';
const CONFIG_REVIEW_SOURCE = 'config-review';
const PUBLIC_AUTO_FEEDBACK_SOURCE_LIST = Array.from(PUBLIC_AUTO_FEEDBACK_SOURCES);
const ALLOWED_USER_SOURCES = new Set([
    DEFAULT_USER_SOURCE,
    CONFIG_REVIEW_SOURCE,
    ...PUBLIC_AUTO_FEEDBACK_SOURCE_LIST,
]);
const LEGACY_WATCHDOG_SOURCE = 'online-ai-watchdog';
const WATCHDOG_AGGREGATION_SOURCE = 'online-ai-watchdog';
const INFRA_CPU_WATCH_SOURCE = 'infra-cpu-watch';
const SYSTEM_AGGREGATION_SOURCES = new Set([
    WATCHDOG_AGGREGATION_SOURCE,
    INFRA_CPU_WATCH_SOURCE,
]);
export const WATCHDOG_AGGREGATION_WINDOW_MS = 6 * 60 * 60 * 1000;
export const WATCHDOG_RECENT_RETENTION_MS = 3 * 24 * 60 * 60 * 1000;
export const WATCHDOG_MAX_RECENT_RECORDS = 100;
export const FEEDBACK_REWARD_POINTS = 1;
const FEEDBACK_SUMMARY_PREVIEW_SOURCE_LENGTH = 360;
const FEEDBACK_SUMMARY_PREVIEW_LENGTH = 180;
const SAFE_FEEDBACK_ERROR_SOURCES = new Set([
    'online-ai-watchdog',
    'infra-cpu-watch',
    'react.error_boundary',
    'feedback.performance',
    'client-auto-report',
    'client-runtime-guard',
    'client-window-error',
    'client-unhandled-rejection',
    'react-error-boundary',
    'board-render-error',
    'home-modal-error-boundary',
]);
const SAFE_ERROR_NAMES = new Set([
    'Error', 'TypeError', 'RangeError', 'ReferenceError', 'SyntaxError',
    'URIError', 'EvalError', 'AggregateError', 'DOMException', 'AbortError',
    'NetworkError', 'TimeoutError',
]);

const asRecord = (value: unknown): Record<string, unknown> => (
    value && typeof value === 'object' && !Array.isArray(value)
        ? value as Record<string, unknown>
        : {}
);

const ANONYMOUS_DIAGNOSTIC_IDENTIFIER_FIELDS = new Set([
    'actorId', 'captureId', 'chainId', 'commandId', 'currentPlayer', 'currentPlayerId', 'decisionEpoch',
    'id', 'interactionId', 'matchId', 'pendingInteractionId', 'playerId', 'requestId',
    'requiredInteractionId', 'resolutionFrameId', 'responseWindowId', 'revision', 'roomId',
    'selectedFactions', 'stateID', 'stateId', 'stateRevision', 'playerSelections',
]);

const removeAnonymousDiagnosticIdentifiers = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(removeAnonymousDiagnosticIdentifiers);
    if (!value || typeof value !== 'object') return value;
    return Object.fromEntries(Object.entries(value as Record<string, unknown>)
        .filter(([key]) => !ANONYMOUS_DIAGNOSTIC_IDENTIFIER_FIELDS.has(key))
        .map(([key, nested]) => [key, removeAnonymousDiagnosticIdentifiers(nested)]));
};

const removeAnonymousDiagnosticTextIdentifiers = (value?: string): string | undefined => {
    if (!value?.trim()) return undefined;
    try {
        return JSON.stringify(removeAnonymousDiagnosticIdentifiers(JSON.parse(value)), null, 2);
    } catch {
        return undefined;
    }
};

const projectAnonymousDiagnosticPacket = (value: unknown): unknown => {
    const metadata = projectFeedbackDiagnosticMetadata(value);
    const projected = removeAnonymousDiagnosticIdentifiers(projectFeedbackDiagnosticPacket(value));
    if (!projected || typeof projected !== 'object' || Array.isArray(projected)) return projected;
    const anonymousPacket = { ...(projected as Record<string, unknown>) };
    delete anonymousPacket.source;
    delete anonymousPacket.collectionStatus;
    delete anonymousPacket.replayability;
    if (metadata.missingFields) anonymousPacket.missingFields = metadata.missingFields;
    else delete anonymousPacket.missingFields;
    return anonymousPacket;
};

const safeContextString = (value: unknown, maxLength = 128): string | undefined => (
    typeof value === 'string' && value.trim().length > 0
        ? value.trim().slice(0, maxLength)
        : undefined
);

const safeContextNumber = (value: unknown): number | undefined => (
    typeof value === 'number' && Number.isFinite(value) ? value : undefined
);

const projectOpaqueFeedbackKey = (value: unknown, kind: string): string | undefined => (
    typeof value === 'string' && value.trim()
        ? `${kind}:${createHash('sha256').update(value).digest('hex').slice(0, 16)}`
        : undefined
);

const projectFeedbackErrorContext = (value: unknown): Feedback['errorContext'] | undefined => {
    const raw = asRecord(value);
    if (Object.keys(raw).length === 0) return undefined;
    const rawSource = safeContextString(raw.source, 128);
    const rawName = safeContextString(raw.name, 120);
    const rawCauseName = safeContextString(raw.causeName, 120);
    const source = rawSource && SAFE_FEEDBACK_ERROR_SOURCES.has(rawSource) ? rawSource : undefined;
    const reasonName = projectFeedbackReasonCode(raw.name);
    const name = rawName && SAFE_ERROR_NAMES.has(rawName)
        ? rawName
        : reasonName;
    const message = projectFeedbackReasonCode(raw.message);
    const location = projectSafeErrorLocation(raw.source, raw.location)
        ?? projectSafeStackLocation(raw.jsStack)
        ?? projectSafeStackLocation(raw.stack);
    const causeLocation = projectSafeErrorLocation(raw.causeSource, raw.causeLocation);
    const frames = projectSafeStackFrames(raw);
    const result = {
        ...(source ? { source } : {}),
        ...(name ? { name } : {}),
        ...(rawCauseName && SAFE_ERROR_NAMES.has(rawCauseName) ? { causeName: rawCauseName } : {}),
        ...(causeLocation ? { causeLocation } : {}),
        ...(message ? { message } : {}),
        ...(location ? { location } : {}),
        ...(frames.length > 0 ? { frames } : {}),
    };
    return Object.keys(result).length > 0 ? result : undefined;
};

const projectFeedbackClientContext = (value: unknown, anonymousSystem = false): Feedback['clientContext'] | undefined => {
    const raw = asRecord(value);
    if (Object.keys(raw).length === 0) return undefined;
    const projectedAsset = projectFailedFeedbackAsset(raw.failedAsset);
    // 静态资源公开不代表“本次加载了哪个隐藏对象”也公开；授权详情仍保留原路径。
    const failedAsset = anonymousSystem && projectedAsset?.path.startsWith('/assets/i18n/') ? undefined : projectedAsset;
    const boardPlayers = asRecord(raw.boardPlayers);
    const route = safeContextString(raw.route, 512);
    const safeRoute = route
        ? /^\/play\/[^/?#]+\/match(?:\/[^/?#]+)?(?:[?#].*)?$/i.test(route)
            ? '/play/:game/match'
            : route.startsWith('/admin') ? '/admin' : route.startsWith('/play') ? '/play' : /^\/(?:[?#].*)?$/.test(route) ? '/' : undefined
        : undefined;
    const performance = asRecord(raw.performance);
    const frame = asRecord(performance.frame);
    const longTasks = asRecord(performance.longTasks);
    const longAnimationFrames = projectFeedbackLongAnimationFrames(performance.longAnimationFrames);
    const network = asRecord(performance.network);
    const projectedFrame = Object.fromEntries(
        ['averageFps', 'minFps', 'averageFrameTimeMs', 'maxFrameTimeMs', 'bucketCount', 'sampleCount', 'p95FrameTimeMs']
            .flatMap((key) => safeContextNumber(frame[key]) !== undefined ? [[key, safeContextNumber(frame[key])]] : []),
    );
    const projectedLongTasks = Object.fromEntries(
        ['count', 'totalDurationMs', 'maxDurationMs']
            .flatMap((key) => safeContextNumber(longTasks[key]) !== undefined ? [[key, safeContextNumber(longTasks[key])]] : []),
    );
    const longTaskSamples = Array.isArray(longTasks.recent)
        ? longTasks.recent.slice(-8).flatMap(value => {
            const sample = asRecord(value);
            const startTimeMs = safeContextNumber(sample.startTimeMs);
            const durationMs = safeContextNumber(sample.durationMs);
            return startTimeMs !== undefined && durationMs !== undefined ? [{ startTimeMs, durationMs }] : [];
        }) : [];
    if (longTaskSamples.length > 0) projectedLongTasks.recent = longTaskSamples;
    const projectedNetwork = Object.fromEntries(
        ['connectionRttMs', 'effectiveType', 'downlinkMbps', 'requestCount', 'averageDurationMs', 'maxDurationMs', 'averageTtfbMs', 'invalidTtfbSampleCount']
            .flatMap((key) => {
                const candidate = key === 'effectiveType'
                    ? safeContextString(network[key], 32)
                    : safeContextNumber(network[key]);
                return candidate !== undefined ? [[key, candidate]] : [];
            }),
    );
    const projectedPerformance = {
        ...(safeContextString(performance.capturedAt, 40) ? { capturedAt: safeContextString(performance.capturedAt, 40) } : {}),
        ...(safeContextNumber(performance.windowMs) !== undefined ? { windowMs: safeContextNumber(performance.windowMs) } : {}),
        ...(safeContextNumber(performance.timeOriginMs) !== undefined ? { timeOriginMs: safeContextNumber(performance.timeOriginMs) } : {}),
        ...(Object.keys(projectedFrame).length > 0 ? { frame: projectedFrame } : {}),
        ...(Object.keys(projectedLongTasks).length > 0 ? { longTasks: projectedLongTasks } : {}),
        ...(longAnimationFrames ? { longAnimationFrames } : {}),
        ...(Object.keys(projectedNetwork).length > 0 ? { network: projectedNetwork } : {}),
    };
    const viewport = asRecord(raw.viewport);
    const lastAction = asRecord(raw.lastUserAction);
    const lastRouteChange = asRecord(raw.lastRouteChange);
    const activeElement = asRecord(raw.activeElement);
    const pageFlags = asRecord(raw.pageFlags);
    const recentRouteChanges = Array.isArray(raw.recentRouteChanges) ? raw.recentRouteChanges : undefined;
    const result = {
        ...(Number.isInteger(boardPlayers.count) && Number(boardPlayers.count) >= 0 && Number(boardPlayers.count) <= 100 && typeof boardPlayers.playerIdPresent === 'boolean' ? { boardPlayers: {
            count: Number(boardPlayers.count), playerIdPresent: boardPlayers.playerIdPresent,
            ...(boardPlayers.playerIdPresent && typeof boardPlayers.playerExists === 'boolean' ? { playerExists: boardPlayers.playerExists } : {}),
        } } : {}),
        ...(failedAsset ? { failedAsset } : {}),
        ...(safeRoute ? { route: safeRoute } : {}),
        ...(safeContextString(raw.mode, 32) && ['online', 'local', 'spectator', 'tutorial'].includes(String(raw.mode).toLowerCase())
            ? { mode: String(raw.mode).toLowerCase() }
            : {}),
        ...(safeContextString(raw.matchId, 64) ? { matchId: safeContextString(raw.matchId, 64) } : {}),
        ...(safeContextString(raw.playerId, 64) ? { playerId: safeContextString(raw.playerId, 64) } : {}),
        ...(safeContextString(raw.gameId, 64) ? { gameId: safeContextString(raw.gameId, 64) } : {}),
        ...(safeContextString(raw.appVersion, 64) ? { appVersion: safeContextString(raw.appVersion, 64) } : {}),
        ...(safeContextString(raw.appCommitSha, 64) ? { appCommitSha: safeContextString(raw.appCommitSha, 64) } : {}),
        ...(safeContextString(raw.appBuildTime, 64) ? { appBuildTime: safeContextString(raw.appBuildTime, 64) } : {}),
        ...(safeContextString(raw.appReleaseChannel, 64) ? { appReleaseChannel: safeContextString(raw.appReleaseChannel, 64) } : {}),
        ...(safeContextNumber(viewport.width) !== undefined && safeContextNumber(viewport.height) !== undefined
            ? { viewport: { width: safeContextNumber(viewport.width), height: safeContextNumber(viewport.height) } }
            : {}),
        ...(safeContextString(raw.language, 32) ? { language: safeContextString(raw.language, 32) } : {}),
        ...(safeContextString(lastAction.type, 32) ? { lastUserAction: { type: safeContextString(lastAction.type, 32)!, ...(safeContextString(lastAction.at, 40) ? { at: safeContextString(lastAction.at, 40) } : {}) } } : {}),
        ...(safeContextString(activeElement.tagName, 32) || safeContextString(activeElement.role, 32)
            ? { activeElement: {
                ...(safeContextString(activeElement.tagName, 32) ? { tagName: safeContextString(activeElement.tagName, 32) } : {}),
                ...(safeContextString(activeElement.role, 32) ? { role: safeContextString(activeElement.role, 32) } : {}),
            } }
            : {}),
        ...(safeContextString(lastRouteChange.trigger, 32) ? { lastRouteChange: { trigger: safeContextString(lastRouteChange.trigger, 32)!, ...(safeContextString(lastRouteChange.at, 40) ? { at: safeContextString(lastRouteChange.at, 40) } : {}) } } : {}),
        ...(Array.isArray(raw.recentUserActions) ? { recentUserActions: raw.recentUserActions.slice(-8).map((entry) => {
            const action = asRecord(entry);
            return {
                ...(safeContextString(action.type, 32) ? { type: safeContextString(action.type, 32) } : {}),
                ...(safeContextString(action.at, 40) ? { at: safeContextString(action.at, 40) } : {}),
            };
        }) } : {}),
        ...(recentRouteChanges ? { recentRouteChanges: recentRouteChanges.slice(-6).map((entry) => {
            const routeChange = asRecord(entry);
            return {
                ...(safeContextString(routeChange.trigger, 32) ? { trigger: safeContextString(routeChange.trigger, 32) } : {}),
                ...(safeContextString(routeChange.at, 40) ? { at: safeContextString(routeChange.at, 40) } : {}),
            };
        }) } : {}),
        ...(typeof pageFlags.isGamePage === 'boolean' || typeof pageFlags.hasModalOpen === 'boolean'
            ? { pageFlags: {
                ...(typeof pageFlags.isGamePage === 'boolean' ? { isGamePage: pageFlags.isGamePage } : {}),
                ...(typeof pageFlags.hasModalOpen === 'boolean' ? { hasModalOpen: pageFlags.hasModalOpen } : {}),
            } }
            : {}),
        ...(Object.keys(projectedPerformance).length > 0 ? { performance: projectedPerformance } : {}),
    };
    return Object.keys(result).length > 0 ? result as Feedback['clientContext'] : undefined;
};

const normalizeDiagnosticPacket = (
    value: unknown,
    fallbackSource: FeedbackDiagnosticPacket['source'],
): FeedbackDiagnosticPacket | undefined => {
    if (typeof value === 'string') {
        try {
            value = JSON.parse(value);
        } catch {
            return undefined;
        }
    }
    if (!value || typeof value !== 'object') return undefined;
    const projected = projectFeedbackDiagnosticPacket(value);
    if (!projected) return undefined;
    const raw = projected as Partial<FeedbackDiagnosticPacket>;
    const missingFields = Array.isArray(raw.missingFields)
        ? raw.missingFields.filter((item): item is string => typeof item === 'string' && item.length > 0)
        : [];
    const replayability = raw.replayability === 'full'
        || raw.replayability === 'partial'
        || raw.replayability === 'unreplayable'
        ? raw.replayability
        : missingFields.length === 0 ? 'full' : 'partial';
    const collectionStatus = raw.collectionStatus === 'complete'
        || raw.collectionStatus === 'partial'
        || raw.collectionStatus === 'failed'
        ? raw.collectionStatus
        : 'partial';
    if (typeof raw.captureId !== 'string' || !raw.captureId.trim()) {
        return undefined;
    }
    return {
        ...projected,
        schemaVersion: typeof raw.schemaVersion === 'number' ? raw.schemaVersion : 1,
        captureId: raw.captureId,
        capturedAt: typeof raw.capturedAt === 'string' ? raw.capturedAt : new Date().toISOString(),
        source: raw.source === 'user' || raw.source === 'client-auto' || raw.source === 'server'
            ? raw.source
            : fallbackSource,
        collectionStatus,
        replayability,
        missingFields,
    } as FeedbackDiagnosticPacket;
};

const PRIVATE_REPLAY_STATUS_ERRORS = new Set([
    'private_replay_prepare_failed',
    'private_replay_pending_attachment',
    'private_replay_attachment_failed',
    'private_replay_not_captured',
    'private_replay_capture_failed',
    'private_replay_missing_fields',
]);

const updatePrivateReplayDiagnosticPacket = (
    packet: FeedbackDiagnosticPacket | undefined,
    captured: boolean,
    triggerCaptured = false,
    stateSnapshotPartial = false,
): FeedbackDiagnosticPacket | undefined => {
    if (!packet) return undefined;
    const missingFields = new Set(packet.missingFields ?? []);
    const collectionErrors = (packet.collectionErrors ?? [])
        .filter((error) => !PRIVATE_REPLAY_STATUS_ERRORS.has(error));
    if (captured) {
        missingFields.delete('privateReplay');
        missingFields.delete('snapshots.privateStateRedacted');
        if (triggerCaptured) missingFields.delete('privateReplay.trigger');
        if (stateSnapshotPartial) missingFields.add('privateReplay.stateSnapshot');
    } else {
        missingFields.add('privateReplay');
        collectionErrors.push('private_replay_attachment_failed');
    }
    const normalizedMissingFields = [...missingFields];
    const hasCollectionErrors = collectionErrors.length > 0;
    return {
        ...packet,
        missingFields: normalizedMissingFields,
        collectionErrors,
        collectionStatus: normalizedMissingFields.length > 0 || hasCollectionErrors ? 'partial' : 'complete',
        replayability: normalizedMissingFields.includes('snapshots.at')
            ? 'unreplayable'
            : normalizedMissingFields.length > 0 || hasCollectionErrors ? 'partial' : 'full',
    };
};

const FEEDBACK_SEVERITY_RANK: Record<string, number> = {
    low: 1,
    medium: 2,
    high: 3,
    critical: 4,
};

type WatchdogAggregationPlan = {
    dedupeKey: string;
    windowStartedAt: Date;
    windowMs: number;
    retentionPolicy: 'windowed-counter-aggregate';
};

type WatchdogSnapshotRecord = Record<string, unknown>;
type FeedbackListRecord = Feedback & {
    contentPreviewSource?: string;
    contentPreview?: string;
    hasEmbeddedImage?: boolean;
    hasActionLog?: boolean;
    hasStateSnapshot?: boolean;
    hasDiagnosticPacket?: boolean;
    diagnosticReplayability?: FeedbackDiagnosticPacket['replayability'];
    hasClientContext?: boolean;
    hasErrorContext?: boolean;
};

@Injectable()
export class FeedbackService {
    private readonly watchdogAggregationLocks = new Map<string, Promise<Feedback>>();

    constructor(
        @InjectModel(Feedback.name) private feedbackModel: Model<FeedbackDocument>,
        @InjectModel(User.name) private userModel: Model<UserDocument>,
        @InjectModel(ExternalGameRecord.name) private externalGames: Model<ExternalGameDocument>,
    ) { }

    async create(userId: string | null, dto: CreateFeedbackDto): Promise<Feedback> {
        const source = this.normalizeUserSource(dto.source);
        const externalId = this.normalizeFeedbackGameIdCandidates(dto.clientContext?.gameId);
        const externalPublic = dto.externalPublic === true && source === DEFAULT_USER_SOURCE && Boolean(externalId)
            && Boolean(await this.externalGames.exists({ gameId: externalId, published: true, deletionPendingAt: { $exists: false } }));
        const rewardPoints = userId ? FEEDBACK_REWARD_POINTS : 0;
        const diagnosticPacket = normalizeDiagnosticPacket(dto.diagnosticPacket, 'user');
        if (dto.diagnosticPacket !== undefined && !diagnosticPacket) throw new BadRequestException('反馈诊断包格式无效');
        const autoCaptureKey = this.isPublicAutoFeedbackSource(source) && diagnosticPacket && diagnosticPacket.captureId.length <= 128
            ? `${source}:${diagnosticPacket.captureId}`
            : undefined;
        if (autoCaptureKey) {
            const existing = await this.feedbackModel.findOne({ autoCaptureKey }).exec();
            if (existing) {
                if (existing.content !== dto.content
                    || String(existing.userId ?? '') !== String(userId ?? '')) {
                    throw new ConflictException('自动反馈现场标识冲突');
                }
                const anonymousSystem = !userId && existing.reporterType === FeedbackReporterType.SYSTEM;
                const projected = this.projectPublicFeedbackRecord(existing, false, false, anonymousSystem, !anonymousSystem);
                return projected;
            }
        }
        let created: FeedbackDocument;
        try {
            created = await this.feedbackModel.create({
            content: dto.content,
            externalPublic,
            type: dto.type,
            severity: dto.severity,
            gameName: dto.gameName,
            autoReportKind: dto.autoReportKind,
            contactInfo: dto.contactInfo,
            actionLog: projectFeedbackActionLogText(dto.actionLog),
            stateSnapshot: projectFeedbackSnapshotText(dto.stateSnapshot),
            clientContext: projectFeedbackClientContext(dto.clientContext),
            errorContext: projectFeedbackErrorContext(dto.errorContext),
            configProposal: dto.configProposal,
            configProposals: dto.configProposals,
            gameId: this.normalizeFeedbackGameIdCandidates(
                dto.clientContext?.gameId,
                dto.gameName,
                dto.configProposal?.gameId,
                dto.configProposals?.[0]?.gameId,
            ),
            reporterType: this.resolvePublicReporterType(source),
            source,
            rewardPoints,
            ...(diagnosticPacket ? { diagnosticPacket } : {}),
            ...(autoCaptureKey ? { autoCaptureKey } : {}),
            ...(userId && { userId }),
            });
        } catch (error) {
            if (!autoCaptureKey || !this.isDuplicateKeyError(error)) throw error;
            const existing = await this.feedbackModel.findOne({ autoCaptureKey }).exec();
            if (!existing || existing.content !== dto.content
                || String(existing.userId ?? '') !== String(userId ?? '')) {
                throw new ConflictException('自动反馈现场标识冲突');
            }
            const anonymousSystem = !userId && existing.reporterType === FeedbackReporterType.SYSTEM;
            const projected = this.projectPublicFeedbackRecord(existing, false, false, anonymousSystem, !anonymousSystem);
            return projected;
        }
        if (userId && rewardPoints > 0) {
            await this.userModel.updateOne(
                { _id: userId },
                { $inc: { feedbackPoints: rewardPoints } },
            ).exec();
        }
        const anonymousSystem = !userId && created.reporterType === FeedbackReporterType.SYSTEM;
        const projected = this.projectPublicFeedbackRecord(created, false, false, anonymousSystem, !anonymousSystem);
        return projected;
    }

    async createSystem(dto: CreateSystemFeedbackDto): Promise<Feedback> {
        const source = this.normalizeSource(dto.source, 'unknown');
        const gameId = this.normalizeFeedbackGameIdCandidates(dto.clientContext?.gameId, dto.gameName);
        const resolvedMethod = this.resolveSystemFeedbackResolvedMethod(dto);
        const diagnosticPacket = normalizeDiagnosticPacket(dto.diagnosticPacket, 'server');
        if (dto.diagnosticPacket !== undefined && !diagnosticPacket) throw new BadRequestException('反馈诊断包格式无效');
        const projectedDto: CreateSystemFeedbackDto = {
            ...dto,
            actionLog: projectFeedbackActionLogText(dto.actionLog),
            stateSnapshot: projectFeedbackSnapshotText(dto.stateSnapshot),
            clientContext: projectFeedbackClientContext(dto.clientContext),
            errorContext: projectFeedbackErrorContext(dto.errorContext),
            ...(diagnosticPacket ? { diagnosticPacket: diagnosticPacket as FeedbackDiagnosticPacket } : {}),
        };
        const aggregationDto: CreateSystemFeedbackDto = {
            ...dto,
            ...(diagnosticPacket ? { diagnosticPacket: diagnosticPacket as FeedbackDiagnosticPacket } : { diagnosticPacket: undefined }),
        };
        const saved = this.shouldAggregateSystemFeedback(dto, source, gameId)
            ? await this.createOrUpdateAggregatedSystemFeedback(
                aggregationDto,
                projectedDto,
                source,
                gameId,
            )
            : await this.feedbackModel.create({
                ...projectedDto,
                source,
                reporterType: FeedbackReporterType.SYSTEM,
                gameId,
                ...(diagnosticPacket ? { diagnosticPacket } : {}),
                ...(resolvedMethod ? { resolvedMethod } : {}),
            });

        // Internal writers still receive an explicit allow-listed view rather than a raw Mongoose document.
        // Preserve canonical keys needed by trusted server tracing, while withholding config values, private
        // replay, contact information, user fields, and the aggregation's capture-id list.
        const response = this.projectPublicFeedbackRecord(saved, false, false, false, true);
        const raw = this.toFeedbackObject(saved);
        for (const key of ['incidentKey', 'latestIncidentKey', 'aggregationKey', 'aggregationActiveKey'] as const) {
            if (typeof raw[key] === 'string') response[key] = raw[key];
        }
        return response;
    }

    async findAll(actorUserId: string | null, query: QueryFeedbackDto) {
        const manager = actorUserId ? await this.assertActorCanManage(actorUserId) : null;
        const page = Math.max(1, Number(query.page) || 1);
        const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
        const {
            status,
            type,
            severity,
            sort,
            reporterType,
            source,
            replayability,
        } = query;
        const preferMine = parseBoolean(query.preferMine);
        const mineOnly = parseBoolean(query.mineOnly);
        const summaryOnly = parseBoolean(query.summaryOnly) === true;
        const externalPublic = parseBoolean(query.externalPublic);
        if (mineOnly && !manager) {
            return {
                items: [],
                total: 0,
                page,
                limit,
            };
        }
        const filter: Record<string, unknown> = {};
        const { conditions: externalGameScope, names } = await this.externalGameScope();
        const readScope = this.readScope(manager, externalGameScope);
        if (readScope) filter.$and = [readScope];
        if (status) filter.status = status;
        if (externalPublic !== undefined) filter.$and = [
            ...((filter.$and as Record<string, unknown>[] | undefined) ?? []),
            externalPublic ? { $or: externalGameScope } : { $nor: externalGameScope },
        ];
        if (type) filter.type = type;
        if (severity) filter.severity = severity;
        if (replayability) filter['diagnosticPacket.replayability'] = replayability;
        if (mineOnly && manager) {
            filter.$and = [...((filter.$and as Record<string, unknown>[] | undefined) ?? []), this.buildOwnFeedbackFilter(manager)];
        }
        const originFilter = this.buildOriginFilter(reporterType, source);
        if (originFilter) {
            filter.$and = filter.$and ? [...(filter.$and as Record<string, unknown>[]), originFilter] : [originFilter];
        }
        const createdAtSort = sort === 'oldest' ? 1 : -1;

        const total = await this.feedbackModel.countDocuments(filter);
        const skip = (page - 1) * limit;
        let items: Array<FeedbackDocument | FeedbackListRecord> = [];
        const shouldPreferMine = Boolean(manager?.actorUserObjectId && preferMine);

        if (manager?.actorUserObjectId || summaryOnly) {
            const addMineFieldStage: PipelineStage[] = manager?.actorUserObjectId
                ? [{
                    $addFields: {
                        __isMine: {
                            $cond: [{ $eq: [{ $toString: '$userId' }, manager.actorUserId] }, 1, 0],
                        },
                    },
                }]
                : [];
            const summaryProjectionStage: PipelineStage[] = summaryOnly
                ? [{ $project: this.buildSummaryProjection() }]
                : [{ $project: { privateReplay: 0 } }];
            const aggregatedItems = await this.feedbackModel.aggregate<Array<FeedbackListRecord & { __isMine?: number }>>([
                { $match: filter },
                ...addMineFieldStage,
                {
                    $sort: {
                        ...(shouldPreferMine ? { __isMine: -1 } : {}),
                        createdAt: createdAtSort,
                    },
                },
                { $skip: skip },
                { $limit: limit },
                ...summaryProjectionStage,
            ]).exec();

            const populated = await this.feedbackModel.populate(
                aggregatedItems,
                { path: 'userId', select: 'username avatar email' },
            ) as Array<FeedbackListRecord & { __isMine?: number }>;
            items = populated.map((item) => {
                const { __isMine: _unusedIsMine, ...rest } = item;
                return rest as FeedbackListRecord;
            });
        } else {
            items = await this.feedbackModel
                .find(filter)
                .sort({ createdAt: createdAtSort })
                .skip(skip)
                .limit(limit)
                .populate('userId', 'username avatar email')
                .exec();
        }

        return {
            items: items.map((item) => this.formatListItem(item, manager, summaryOnly, names)),
            total,
            page,
            limit,
            ...(externalPublic === false ? { gameScope: 'platform' } : {}),
        };
    }

    private async externalGameScope() {
        const names = await this.externalGames.distinct('name');
        return { names, conditions: buildExternalFeedbackScope(names) };
    }

    private publicPlayerScope(external: Record<string, unknown>[]) {
        return { $and: [this.playerOrigin(), { $nor: external }] };
    }

    private playerOrigin() {
        // 早期玩家记录没有来源字段。自动上报的标识优先于默认玩家身份。
        return {
            $or: [
                { reporterType: FeedbackReporterType.USER },
                { reporterType: null, source: { $in: [null, DEFAULT_USER_SOURCE] } },
            ],
            source: { $nin: [...PUBLIC_AUTO_FEEDBACK_SOURCE_LIST, LEGACY_WATCHDOG_SOURCE] },
            $nor: this.watchdogMarkers(),
        };
    }

    private readScope(manager: FeedbackManagerScope | null, external: Record<string, unknown>[]) {
        const existing = manager
            ? this.buildMutationScopeFilter(manager)
            : this.buildOriginFilter(FeedbackReporterType.SYSTEM);
        if (!existing || !Object.keys(existing).length) return null;
        return { $or: [existing, { externalPublic: true }, this.publicPlayerScope(external)] };
    }

    async findOne(actorUserId: string | null, id: string, platformOnly = false) {
        if (!Types.ObjectId.isValid(id)) {
            return null;
        }
        const manager = actorUserId ? await this.assertActorCanManage(actorUserId) : null;
        const { conditions: external, names } = await this.externalGameScope();
        const scope = this.readScope(manager, external);
        const item = await this.feedbackModel
            .findOne({ _id: id, ...scope, ...(platformOnly ? { $nor: external } : {}) })
            .populate('userId', 'username avatar email')
            .exec();
        if (!item) {
            return null;
        }
        return this.presentFeedback(item, manager, names);
    }

    async findPrivateReplay(actorUserId: string, id: string): Promise<{ privateReplay: string } | null> {
        const manager = await this.assertActorCanManage(actorUserId);
        if (manager.role !== 'admin') throw new ForbiddenException('仅管理员可读取权威复现场景');
        if (!Types.ObjectId.isValid(id)) return null;
        const item = await this.feedbackModel.findById(id).select('+privateReplay').lean<{ privateReplay?: string } | null>().exec();
        return typeof item?.privateReplay === 'string' ? { privateReplay: item.privateReplay } : null;
    }

    async attachPrivateReplay(id: string, dto: AttachPrivateReplayDto): Promise<boolean> {
        if (!Types.ObjectId.isValid(id)) return false;
        const filter = { _id: id, 'clientContext.matchId': dto.matchId, 'clientContext.playerId': dto.playerId };
        const existing = await this.feedbackModel.findOne(filter).select('+privateReplay').lean<{
            privateReplay?: string;
            diagnosticPacket?: FeedbackDiagnosticPacket;
        } | null>().exec();
        if (!existing) return false;
        if (typeof existing.privateReplay === 'string') return true;
        const updateFilter = { ...filter, privateReplay: { $exists: false } };
        if (typeof dto.privateReplay === 'string' && dto.privateReplay.length > 0) {
            const diagnosticPacket = updatePrivateReplayDiagnosticPacket(
                existing.diagnosticPacket,
                true,
                dto.privateReplayTriggerCaptured === true,
                dto.privateReplayStateSnapshotPartial === true,
            );
            const updated = await this.feedbackModel.updateOne(updateFilter, {
                $set: {
                    privateReplay: dto.privateReplay,
                    ...(diagnosticPacket ? { diagnosticPacket } : {}),
                },
            }).exec();
            if (updated.matchedCount > 0) return true;
            return Boolean(await this.feedbackModel.exists({ ...filter, privateReplay: { $exists: true } }));
        }
        if (dto.captureError === 'private_replay_attachment_failed') {
            const diagnosticPacket = updatePrivateReplayDiagnosticPacket(existing.diagnosticPacket, false);
            if (!diagnosticPacket) return true;
            const updated = await this.feedbackModel.updateOne(updateFilter, { $set: { diagnosticPacket } }).exec();
            return updated.matchedCount > 0 || Boolean(await this.feedbackModel.exists({ ...filter, privateReplay: { $exists: true } }));
        }
        return false;
    }

    async editContent(actorUserId: string, id: string, content: string) {
        if (!Types.ObjectId.isValid(id)) return null;
        if (!content.trim() || /^\[system\]\[online-ai-watchdog\]\s+/.test(content)) {
            throw new BadRequestException('反馈正文无效');
        }
        const manager = await this.assertActorCanManage(actorUserId);
        const { conditions, names } = await this.externalGameScope();
        const updated = await this.feedbackModel.findOneAndUpdate({
            _id: id,
            $and: [this.buildOwnFeedbackFilter(manager), this.publicPlayerScope(conditions)],
        }, { $set: { content } }, { new: true, runValidators: true });
        return updated ? this.presentFeedback(updated, manager, names) : null;
    }

    async updateStatus(actorUserId: string | null, id: string, dto: UpdateFeedbackStatusDto, platformOnly = false): Promise<Feedback | null> {
        if (!Types.ObjectId.isValid(id)) return null;
        const manager = actorUserId ? await this.assertActorCanManage(actorUserId) : null;
        const managed = manager ? this.buildMutationScopeFilter(manager) : null;
        const { conditions: external, names } = await this.externalGameScope();
        const playerScope = this.publicPlayerScope(external);
        const accessFilter = !managed ? playerScope : Object.keys(managed).length ? { $or: [managed, playerScope] } : {};
        const scopeFilter = platformOnly ? { $and: [accessFilter, { $nor: external }] } : accessFilter;
        const status = dto.status;
        if (status === FeedbackStatus.CLOSED) {
            const current = await this.feedbackModel.findOne({ _id: id, ...scopeFilter }).select({
                _id: 1,
                source: 1,
                reporterType: 1,
                contactInfo: 1,
                errorContext: 1,
                content: 1,
            }).lean<{
                _id: unknown;
                source?: string;
                reporterType?: FeedbackReporterType;
                contactInfo?: string | null;
                errorContext?: { source?: string | null } | null;
                content?: string;
            } | null>();
            if (!current) {
                return null;
            }
            const closedReason = this.normalizeClosedReason(dto.closedReason);
            if (!this.isAutomaticFeedbackLike(current) && !closedReason) {
                throw new BadRequestException('关闭理由不能为空');
            }
            const updated = await this.feedbackModel.findOneAndUpdate(
                { _id: id, ...scopeFilter },
                {
                    $set: {
                        status,
                        ...(closedReason ? { closedReason } : {}),
                    },
                    $unset: {
                        aggregationActiveKey: '',
                        resolvedMethod: '',
                        ...(closedReason ? {} : { closedReason: '' }),
                    },
                },
                { new: true },
            );
            return updated
                ? this.presentFeedback(updated, manager, names)
                : null;
        }
        const current = await this.feedbackModel.findOne({ _id: id, ...scopeFilter }).select({
            _id: 1,
            source: 1,
            reporterType: 1,
            aggregationKey: 1,
        }).lean<{
            _id: unknown;
            source?: string;
            reporterType?: FeedbackReporterType;
            aggregationKey?: string;
        } | null>();
        if (!current) {
            return null;
        }
        const resolvedMethod = this.normalizeResolvedMethod(dto.resolvedMethod);
        if (status === FeedbackStatus.RESOLVED && !resolvedMethod) {
            throw new BadRequestException('解决方式不能为空');
        }
        let shouldRestoreAggregationActiveKey = Boolean(
            current.aggregationKey
            && (current.source === WATCHDOG_AGGREGATION_SOURCE || current.reporterType === FeedbackReporterType.SYSTEM),
        );
        if (shouldRestoreAggregationActiveKey) {
            const conflictingActive = await this.feedbackModel.findOne({
                ...scopeFilter,
                _id: { $ne: id },
                aggregationActiveKey: current.aggregationKey,
                status: { $in: [FeedbackStatus.OPEN, FeedbackStatus.IN_PROGRESS, FeedbackStatus.RESOLVED] },
            }).select({ _id: 1 }).lean();
            if (conflictingActive) {
                if (current.source !== INFRA_CPU_WATCH_SOURCE) {
                    throw new ConflictException('同一聚合键已存在活跃反馈，不能直接重新打开归档记录');
                }
                // 不同窗口的 CPU 告警各自处理；旧告警不抢占新窗口的聚合入口。
                shouldRestoreAggregationActiveKey = false;
            }
        }
        const updatePayload: Record<string, unknown> = shouldRestoreAggregationActiveKey
            ? {
                $set: {
                    status,
                    aggregationActiveKey: current.aggregationKey,
                    ...(status === FeedbackStatus.RESOLVED && resolvedMethod ? { resolvedMethod } : {}),
                },
                $unset: {
                    closedReason: '',
                    ...(status === FeedbackStatus.RESOLVED ? {} : { resolvedMethod: '' }),
                },
            }
            : {
                $set: {
                    status,
                    ...(status === FeedbackStatus.RESOLVED && resolvedMethod ? { resolvedMethod } : {}),
                },
                $unset: {
                    closedReason: '',
                    ...(status === FeedbackStatus.RESOLVED ? {} : { resolvedMethod: '' }),
                },
            };
        try {
            const updated = await this.feedbackModel.findOneAndUpdate(
                { _id: id, ...scopeFilter },
                updatePayload,
                { new: true },
            );
            return updated
                ? this.presentFeedback(updated, manager, names)
                : null;
        } catch (error) {
            if (shouldRestoreAggregationActiveKey && this.isDuplicateKeyError(error)) {
                throw new ConflictException('同一聚合键已存在活跃反馈，不能直接重新打开归档记录');
            }
            throw error;
        }
    }

    async deleteOne(actorUserId: string, id: string): Promise<boolean> {
        const manager = await this.assertActorCanManage(actorUserId);
        const scopeFilter = this.buildMutationScopeFilter(manager);
        const result = await this.feedbackModel.deleteOne({ _id: id, ...scopeFilter });
        return (result.deletedCount ?? 0) > 0;
    }

    async bulkDeleteByIds(actorUserId: string, ids: string[]) {
        const manager = await this.assertActorCanManage(actorUserId);
        const uniqueIds = Array.from(new Set(ids.filter(Boolean)));
        if (!uniqueIds.length) {
            return { requested: 0, deleted: 0 };
        }
        const scopeFilter = this.buildMutationScopeFilter(manager);
        const result = await this.feedbackModel.deleteMany({ _id: { $in: uniqueIds }, ...scopeFilter });
        return { requested: uniqueIds.length, deleted: result.deletedCount ?? 0 };
    }

    async bulkDeleteByFilter(actorUserId: string, filterDto: FeedbackFilterDto) {
        const manager = await this.assertActorCanManage(actorUserId);
        const filter = this.buildMutationScopeFilter(manager);
        if (filterDto.status) filter.status = filterDto.status;
        if (filterDto.type) filter.type = filterDto.type;
        if (filterDto.severity) filter.severity = filterDto.severity;
        const originFilter = this.buildOriginFilter(filterDto.reporterType, filterDto.source);
        if (originFilter) {
            filter.$and = filter.$and ? [...(filter.$and as Record<string, unknown>[]), originFilter] : [originFilter];
        }
        const total = await this.feedbackModel.countDocuments(filter);
        if (total === 0) {
            return { requested: 0, deleted: 0 };
        }
        const result = await this.feedbackModel.deleteMany(filter);
        return { requested: total, deleted: result.deletedCount ?? 0 };
    }

    private normalizeFeedbackGameId(value?: string | null): string | undefined {
        if (typeof value !== 'string') {
            return undefined;
        }
        const normalized = value.trim().toLowerCase();
        return normalized || undefined;
    }

    private normalizeFeedbackGameIdCandidates(...values: Array<string | null | undefined>): string | undefined {
        for (const value of values) {
            const normalized = this.normalizeFeedbackGameId(value);
            if (normalized) {
                return normalized;
            }
        }
        return undefined;
    }

    private normalizeSource(value?: string | null, fallback = DEFAULT_USER_SOURCE): string {
        if (typeof value !== 'string') {
            return fallback;
        }
        const normalized = value.trim().toLowerCase();
        return normalized || fallback;
    }

    private normalizeUserSource(value?: string | null): string {
        const normalized = this.normalizeSource(value, DEFAULT_USER_SOURCE);
        if (ALLOWED_USER_SOURCES.has(normalized)) {
            return normalized;
        }
        return DEFAULT_USER_SOURCE;
    }

    private normalizeClosedReason(value?: string | null): string | undefined {
        if (typeof value !== 'string') {
            return undefined;
        }
        const normalized = value.trim();
        return normalized || undefined;
    }

    private normalizeResolvedMethod(value?: string | null): string | undefined {
        if (typeof value !== 'string') {
            return undefined;
        }
        const normalized = value.trim();
        return normalized || undefined;
    }

    private resolveSystemFeedbackResolvedMethod(dto: CreateSystemFeedbackDto): string | undefined {
        if (dto.status !== FeedbackStatus.RESOLVED) {
            return undefined;
        }
        return this.normalizeResolvedMethod(dto.resolvedMethod)
            ?? this.buildDefaultSystemResolvedMethod(dto);
    }

    private buildDefaultSystemResolvedMethod(dto: CreateSystemFeedbackDto): string {
        const incidentKind = this.normalizeWatchdogAutoReportFamily(
            dto.autoReportKind ?? dto.errorContext?.name,
        );
        if (incidentKind === 'legal-action-recovered') {
            return '系统已自动找到可执行操作并继续推进该 AI 座位，对局没有停在该步骤。';
        }
        if (incidentKind === 'force-end-turn') {
            return '系统已自动推进停滞的 AI 座位，让对局继续进行。';
        }
        return '系统已自动恢复这次在线 AI 步骤，对局已继续运行。';
    }

    private isPublicAutoFeedbackSource(source?: string | null): boolean {
        return Boolean(source && PUBLIC_AUTO_FEEDBACK_SOURCES.has(source));
    }

    private resolvePublicReporterType(source: string): FeedbackReporterType {
        return this.isPublicAutoFeedbackSource(source)
            ? FeedbackReporterType.SYSTEM
            : FeedbackReporterType.USER;
    }

    private isAutomaticFeedbackLike(feedback: {
        reporterType?: FeedbackReporterType;
        source?: string | null;
        contactInfo?: string | null;
        errorContext?: { source?: string | null } | null;
        content?: string | null;
    }): boolean {
        if (feedback.reporterType === FeedbackReporterType.SYSTEM) {
            return true;
        }
        const source = this.normalizeSource(feedback.source ?? undefined, '');
        if (source === WATCHDOG_AGGREGATION_SOURCE || this.isPublicAutoFeedbackSource(source)) {
            return true;
        }
        return feedback.contactInfo === 'system:online-ai-watchdog'
            || feedback.errorContext?.source === LEGACY_WATCHDOG_SOURCE
            || /^\[system\]\[online-ai-watchdog\]\s+/.test(feedback.content ?? '');
    }

    private shouldAggregateSystemFeedback(
        dto: CreateSystemFeedbackDto,
        source: string,
        gameId?: string,
    ): boolean {
        if (!SYSTEM_AGGREGATION_SOURCES.has(source)) {
            return false;
        }
        return Boolean(gameId && (dto.autoReportKind || dto.errorContext?.name));
    }

    private buildWatchdogAggregationPlan(
        dto: CreateSystemFeedbackDto,
        source: string,
        gameId?: string,
        now = new Date(),
    ): WatchdogAggregationPlan | null {
        if (!gameId) {
            return null;
        }
        const autoReportFamily = this.normalizeWatchdogAutoReportFamily(
            dto.autoReportKind ?? dto.errorContext?.name,
        );
        const normalizedReason = this.normalizeWatchdogReason(
            dto,
            autoReportFamily,
        );
        const normalizedRoute = this.normalizeAggregationSegment(dto.clientContext?.route, 'unknown-route');
        const normalizedMode = this.normalizeAggregationSegment(dto.clientContext?.mode, 'unknown-mode');
        const dedupeKey = [
            'system-feedback',
            source,
            gameId,
            normalizedRoute,
            normalizedMode,
            autoReportFamily,
            normalizedReason || 'unknown',
        ].join(':');
        return {
            dedupeKey,
            windowStartedAt: new Date(now.getTime() - WATCHDOG_AGGREGATION_WINDOW_MS),
            windowMs: WATCHDOG_AGGREGATION_WINDOW_MS,
            retentionPolicy: 'windowed-counter-aggregate',
        };
    }

    private normalizeAggregationSegment(value: string | null | undefined, fallback: string): string {
        if (typeof value !== 'string') {
            return fallback;
        }
        const normalized = value
            .trim()
            .toLowerCase()
            .replace(/\s+/g, '-')
            .replace(/[^a-z0-9:_-]/g, '');
        return normalized || fallback;
    }

    private normalizeWatchdogAutoReportFamily(value?: string | null): string {
        const normalized = typeof value === 'string'
            ? value.trim().toLowerCase()
            : '';
        if (!normalized) {
            return 'unknown';
        }
        if (normalized.startsWith('force-end-turn-')) {
            return 'force-end-turn';
        }
        return normalized;
    }

    private normalizeWatchdogReason(
        dto: CreateSystemFeedbackDto,
        autoReportFamily: string,
    ): string {
        const value = dto.errorContext?.message
            ?? dto.content.replace(/^\[system\]\[[^\]]+\]\s+/i, '');
        if (typeof value !== 'string') {
            return 'unknown';
        }
        const normalized = value
            .trim()
            .toLowerCase()
            .replace(/:steps=\d+\b/g, ':steps')
            .replace(/\s+/g, ' ')
            || 'unknown';
        if (['unsatisfiable-interaction-auto-skipped', 'force-end-turn', 'legal-action-recovered'].includes(autoReportFamily)) {
            const fingerprint = this.buildWatchdogAggregationFingerprint(autoReportFamily, dto.stateSnapshot);
            if (fingerprint) {
                return `${normalized}:${fingerprint}`;
            }
        }
        const segments = normalized.split(':').filter(Boolean);
        if (segments.length >= 2 && ['recover-interaction', 'follow-up-advance'].includes(segments[1])) {
            return `${segments[0]}:${segments[1]}`;
        }
        if (segments.length >= 3 && segments[1] === 'legal-action') {
            return `${segments[0]}:${segments[1]}:${segments[2]}`;
        }
        return normalized;
    }

    private buildWatchdogAggregationFingerprint(
        autoReportFamily: string,
        stateSnapshot?: string | null,
    ): string | null {
        const snapshot = this.parseWatchdogStateSnapshot(stateSnapshot);
        if (!snapshot) {
            return null;
        }
        const explicitFingerprint = this.normalizeAggregationSegment(
            typeof snapshot.blockerFingerprint === 'string' ? snapshot.blockerFingerprint : undefined,
            '',
        );
        if (explicitFingerprint) {
            return explicitFingerprint;
        }
        if (autoReportFamily === 'unsatisfiable-interaction-auto-skipped') {
            return this.buildUnsatisfiableInteractionAggregationFingerprintFromSnapshot(snapshot);
        }
        if (autoReportFamily === 'force-end-turn' || autoReportFamily === 'legal-action-recovered') {
            return this.buildOnlineAiRecoveryAggregationFingerprint(snapshot);
        }
        return null;
    }

    private buildUnsatisfiableInteractionAggregationFingerprint(
        stateSnapshot?: string | null,
    ): string | null {
        const snapshot = this.parseWatchdogStateSnapshot(stateSnapshot);
        if (!snapshot) {
            return null;
        }
        return this.buildUnsatisfiableInteractionAggregationFingerprintFromSnapshot(snapshot);
    }

    private buildUnsatisfiableInteractionAggregationFingerprintFromSnapshot(
        snapshot: WatchdogSnapshotRecord,
    ): string | null {
        const interaction = this.toRecord(snapshot.interaction);
        const seatInteraction = this.toRecord(interaction?.seat);
        const phase = this.normalizeAggregationSegment(
            typeof snapshot.phase === 'string' ? snapshot.phase : undefined,
            'unknown-phase',
        );
        const commandType = this.normalizeAggregationSegment(
            typeof snapshot.commandType === 'string' ? snapshot.commandType : undefined,
            'unknown-command',
        );
        const interactionKind = this.normalizeAggregationSegment(
            typeof seatInteraction?.kind === 'string' ? seatInteraction.kind : undefined,
            'unknown-kind',
        );
        const sourceId = this.normalizeAggregationSegment(
            typeof seatInteraction?.sourceId === 'string'
                ? seatInteraction.sourceId
                : typeof seatInteraction?.id === 'string'
                    ? seatInteraction.id
                    : undefined,
            'unknown-source',
        );
        return `${phase}:${interactionKind}:${sourceId}:${commandType}`;
    }

    private buildOnlineAiRecoveryAggregationFingerprint(
        snapshot: WatchdogSnapshotRecord,
    ): string | null {
        const phase = this.normalizeAggregationSegment(
            typeof snapshot.phase === 'string' ? snapshot.phase : undefined,
            'unknown-phase',
        );
        const reason = this.normalizeAggregationSegment(
            typeof snapshot.reason === 'string' ? snapshot.reason : undefined,
            'unknown-reason',
        );
        const interaction = this.toRecord(snapshot.interaction);
        const seatInteraction = this.toRecord(interaction?.seat);
        const sharedInteraction = this.toRecord(interaction?.shared);
        const effectiveInteraction = seatInteraction ?? sharedInteraction;
        if (effectiveInteraction) {
            const interactionKind = this.normalizeAggregationSegment(
                typeof effectiveInteraction.kind === 'string' ? effectiveInteraction.kind : undefined,
                'unknown-kind',
            );
            const sourceId = this.normalizeAggregationSegment(
                typeof effectiveInteraction.sourceId === 'string'
                    ? effectiveInteraction.sourceId
                    : typeof effectiveInteraction.id === 'string'
                        ? effectiveInteraction.id
                        : undefined,
                'unknown-source',
            );
            return `${phase}:${reason}:interaction:${interactionKind}:${sourceId}`;
        }

        const responseWindow = this.toRecord(snapshot.responseWindow);
        if (responseWindow) {
            const responderQueue = Array.isArray(responseWindow.responderQueue)
                ? responseWindow.responderQueue.filter((value): value is string => typeof value === 'string')
                : [];
            const responderIndex = typeof responseWindow.currentResponderIndex === 'number'
                ? responseWindow.currentResponderIndex
                : 0;
            const responderId = this.normalizeAggregationSegment(
                typeof responderQueue[responderIndex] === 'string' ? responderQueue[responderIndex] : undefined,
                'unknown-responder',
            );
            const windowType = this.normalizeAggregationSegment(
                typeof responseWindow.windowType === 'string' ? responseWindow.windowType : undefined,
                'unknown-window',
            );
            const sourceId = this.normalizeAggregationSegment(
                typeof responseWindow.sourceId === 'string' ? responseWindow.sourceId : undefined,
                'unknown-source',
            );
            return `${phase}:${reason}:response-window:${windowType}:${sourceId}:${responderId}`;
        }

        const pendingDamage = this.toRecord(snapshot.pendingDamage);
        if (pendingDamage) {
            const responseType = this.normalizeAggregationSegment(
                typeof pendingDamage.responseType === 'string' ? pendingDamage.responseType : undefined,
                'unknown-response',
            );
            const sourceAbilityId = this.normalizeAggregationSegment(
                typeof pendingDamage.sourceAbilityId === 'string' ? pendingDamage.sourceAbilityId : undefined,
                'unknown-source-ability',
            );
            const responderId = this.normalizeAggregationSegment(
                typeof pendingDamage.responderId === 'string' ? pendingDamage.responderId : undefined,
                'unknown-responder',
            );
            return `${phase}:${reason}:pending-damage:${responseType}:${sourceAbilityId}:${responderId}`;
        }

        return null;
    }

    private parseWatchdogStateSnapshot(stateSnapshot?: string | null): WatchdogSnapshotRecord | null {
        if (typeof stateSnapshot !== 'string' || !stateSnapshot.trim()) {
            return null;
        }
        try {
            const parsed = JSON.parse(stateSnapshot);
            return this.toRecord(parsed);
        } catch {
            return null;
        }
    }

    private toRecord(value: unknown): WatchdogSnapshotRecord | null {
        if (!value || typeof value !== 'object' || Array.isArray(value)) {
            return null;
        }
        return value as WatchdogSnapshotRecord;
    }

    private pickMoreSevereSeverity(
        current?: string,
        incoming?: string,
    ): string | undefined {
        if (!incoming) {
            return current;
        }
        if (!current) {
            return incoming;
        }
        return (FEEDBACK_SEVERITY_RANK[incoming] ?? 0) >= (FEEDBACK_SEVERITY_RANK[current] ?? 0)
            ? incoming
            : current;
    }

    private resolveAggregatedSystemStatus(
        existingStatus: FeedbackStatus | undefined,
        incomingStatus: FeedbackStatus | undefined,
    ): FeedbackStatus {
        if (
            existingStatus === FeedbackStatus.IN_PROGRESS
            || existingStatus === FeedbackStatus.CLOSED
            || existingStatus === FeedbackStatus.RESOLVED
        ) {
            return existingStatus;
        }
        if (incomingStatus === FeedbackStatus.RESOLVED) {
            return existingStatus === FeedbackStatus.OPEN
                ? FeedbackStatus.OPEN
                : FeedbackStatus.RESOLVED;
        }
        return FeedbackStatus.OPEN;
    }

    private async createOrUpdateAggregatedSystemFeedback(
        dto: CreateSystemFeedbackDto,
        storageDto: CreateSystemFeedbackDto,
        source: string,
        gameId?: string,
        retryDepth = 0,
        lockAcquired = false,
    ): Promise<Feedback> {
        const now = new Date();
        const aggregationPlan = this.buildWatchdogAggregationPlan(dto, source, gameId, now);
        if (!aggregationPlan) {
            const resolvedMethod = this.resolveSystemFeedbackResolvedMethod(dto);
            return this.feedbackModel.create({
                ...storageDto,
                source,
                reporterType: FeedbackReporterType.SYSTEM,
                gameId,
                ...(resolvedMethod ? { resolvedMethod } : {}),
            });
        }
        if (!lockAcquired) {
            return this.runWithWatchdogAggregationLock(
                aggregationPlan.dedupeKey,
                () => this.createOrUpdateAggregatedSystemFeedback(dto, storageDto, source, gameId, retryDepth, true),
            );
        }
        await this.enforceWatchdogFeedbackRetention(now);
        const aggregationKey = aggregationPlan.dedupeKey;
        const aggregationActiveKey = aggregationKey;
        const captureId = typeof dto.diagnosticPacket?.captureId === 'string'
            && dto.diagnosticPacket.captureId.length <= 128 ? dto.diagnosticPacket.captureId : undefined;

        if (source === INFRA_CPU_WATCH_SOURCE && captureId) {
            // 新窗口建立后，旧现场的重发仍应命中原记录而不是污染当前告警。
            const alreadyRecorded = await this.feedbackModel.findOne({ aggregationKey, diagnosticCaptureIds: captureId }).exec();
            if (alreadyRecorded) return alreadyRecorded;
        }

        // 先查找当前聚合记录；窗口结束后释放聚合入口并新建记录。
        let existing = await this.feedbackModel.findOne({
            aggregationActiveKey,
            status: { $ne: FeedbackStatus.CLOSED },
        }).exec();

        if (!existing) {
            existing = await this.feedbackModel.findOne({
                aggregationKey,
                status: { $ne: FeedbackStatus.CLOSED },
            }).sort({ lastOccurredAt: -1, updatedAt: -1, createdAt: -1 }).exec();
            if (existing && existing.aggregationActiveKey !== aggregationActiveKey) {
                try {
                    await this.feedbackModel.updateOne(
                        { _id: existing._id, status: { $ne: FeedbackStatus.CLOSED } },
                        { $set: { aggregationActiveKey } },
                    ).exec();
                    existing.aggregationActiveKey = aggregationActiveKey;
                } catch (error) {
                    if (!this.isDuplicateKeyError(error)) {
                        throw error;
                    }
                    existing = await this.feedbackModel.findOne({
                        aggregationActiveKey,
                        status: { $ne: FeedbackStatus.CLOSED },
                    }).exec();
                }
            }
        }

        if (existing) {
            if (captureId && existing.diagnosticCaptureIds?.includes(captureId)) return existing;
            const baseline = existing.lastOccurredAt ?? existing.createdAt ?? now;
            const baselineMs = baseline instanceof Date ? baseline.getTime() : new Date(baseline).getTime();
            const isWithinWindow = Number.isFinite(baselineMs)
                && baselineMs >= aggregationPlan.windowStartedAt.getTime();
            const newCpuIncidentAfterResolution = source === INFRA_CPU_WATCH_SOURCE
                && existing.status === FeedbackStatus.RESOLVED
                && dto.status !== FeedbackStatus.RESOLVED;
            if (!isWithinWindow || newCpuIncidentAfterResolution) {
                await this.feedbackModel.updateOne(
                    { _id: existing._id, status: { $ne: FeedbackStatus.CLOSED } },
                    source === INFRA_CPU_WATCH_SOURCE
                        ? { $unset: { aggregationActiveKey: '' } }
                        : { $set: { status: FeedbackStatus.CLOSED }, $unset: { aggregationActiveKey: '' } },
                );
                existing = null;
            }
        }

        if (!existing) {
            try {
                const resolvedMethod = this.resolveSystemFeedbackResolvedMethod(dto);
                const created = await this.feedbackModel.create({
                    ...storageDto,
                    source,
                    reporterType: FeedbackReporterType.SYSTEM,
                    gameId,
                    ...(resolvedMethod ? { resolvedMethod } : {}),
                    incidentKey: aggregationKey,
                    aggregationKey,
                    aggregationActiveKey,
                    occurrenceCount: 1,
                    firstOccurredAt: now,
                    lastOccurredAt: now,
                    latestIncidentKey: dto.incidentKey,
                    ...(captureId ? { diagnosticCaptureIds: [captureId] } : {}),
                });
                await this.enforceWatchdogFeedbackRetention(now);
                return created;
            } catch (error) {
                if (!this.isDuplicateKeyError(error)) {
                    throw error;
                }
                // 兼容历史/旁路状态更新：closed 记录若仍保留 activeKey，会阻塞新 canonical 建立。
                const releasedClosedDoc = await this.feedbackModel.findOneAndUpdate(
                    { aggregationActiveKey, status: FeedbackStatus.CLOSED },
                    { $unset: { aggregationActiveKey: '' } },
                    { sort: { updatedAt: -1 } },
                ).exec();
                if (releasedClosedDoc) {
                    try {
                        const resolvedMethod = this.resolveSystemFeedbackResolvedMethod(dto);
                        const created = await this.feedbackModel.create({
                            ...storageDto,
                            source,
                            reporterType: FeedbackReporterType.SYSTEM,
                            gameId,
                            ...(resolvedMethod ? { resolvedMethod } : {}),
                            incidentKey: aggregationKey,
                            aggregationKey,
                            aggregationActiveKey,
                            occurrenceCount: 1,
                            firstOccurredAt: now,
                            lastOccurredAt: now,
                            latestIncidentKey: dto.incidentKey,
                            ...(captureId ? { diagnosticCaptureIds: [captureId] } : {}),
                        });
                        await this.enforceWatchdogFeedbackRetention(now);
                        return created;
                    } catch (retryError) {
                        if (!this.isDuplicateKeyError(retryError)) {
                            throw retryError;
                        }
                    }
                }
                existing = await this.feedbackModel.findOne({
                    aggregationActiveKey,
                    status: { $ne: FeedbackStatus.CLOSED },
                }).exec();
                if (!existing) {
                    throw error;
                }
            }
        }

        const mergedSeverity = this.pickMoreSevereSeverity(existing.severity, dto.severity) as typeof existing.severity;
        const mergedStatus = this.resolveAggregatedSystemStatus(existing.status, dto.status);
        const mergedResolvedMethod = mergedStatus === FeedbackStatus.RESOLVED
            ? this.normalizeResolvedMethod(dto.resolvedMethod)
                ?? this.normalizeResolvedMethod(existing.resolvedMethod)
                ?? this.buildDefaultSystemResolvedMethod(dto)
            : undefined;
        const incomingEvidence = {
            actionLog: storageDto.actionLog,
            stateSnapshot: storageDto.stateSnapshot,
            diagnosticPacket: storageDto.diagnosticPacket,
        };
        // CPU 的聚合文案展示最近一次触发，采样编号和快照也必须来自该次触发。
        const useLatestEvidence = source === INFRA_CPU_WATCH_SOURCE;
        const evidence = useLatestEvidence ? incomingEvidence : {
            actionLog: existing.actionLog ?? incomingEvidence.actionLog,
            stateSnapshot: existing.stateSnapshot ?? incomingEvidence.stateSnapshot,
            diagnosticPacket: existing.diagnosticPacket ?? incomingEvidence.diagnosticPacket,
        };
        const missingLatestEvidence = useLatestEvidence ? Object.fromEntries(
            Object.entries(incomingEvidence).filter(([, value]) => value === undefined).map(([key]) => [key, '']),
        ) : {};
        const updated = await this.feedbackModel.findOneAndUpdate(
            { _id: existing._id, status: { $ne: FeedbackStatus.CLOSED },
                ...(captureId ? { diagnosticCaptureIds: { $ne: captureId } } : {}) },
            {
                $set: {
                    content: dto.content,
                    type: dto.type ?? existing.type,
                    severity: mergedSeverity,
                    status: mergedStatus,
                    ...(mergedResolvedMethod ? { resolvedMethod: mergedResolvedMethod } : {}),
                    source,
                    reporterType: FeedbackReporterType.SYSTEM,
                    gameId,
                    gameName: dto.gameName ?? existing.gameName,
                    autoReportKind: dto.autoReportKind ?? existing.autoReportKind,
                    contactInfo: dto.contactInfo ?? existing.contactInfo,
                    ...evidence,
                    clientContext: storageDto.clientContext ?? existing.clientContext,
                    errorContext: storageDto.errorContext ?? existing.errorContext,
                    incidentKey: aggregationKey,
                    aggregationKey,
                    aggregationActiveKey,
                    firstOccurredAt: existing.firstOccurredAt ?? now,
                    lastOccurredAt: now,
                    latestIncidentKey: dto.incidentKey ?? existing.latestIncidentKey,
                },
                $inc: {
                    occurrenceCount: 1,
                },
                ...(Object.keys(missingLatestEvidence).length > 0 ? { $unset: missingLatestEvidence } : {}),
                ...(captureId ? { $addToSet: { diagnosticCaptureIds: captureId } } : {}),
            },
            { new: true },
        ).exec();

        if (!updated) {
            if (captureId) {
                const alreadyRecorded = await this.feedbackModel.findOne({ _id: existing._id, diagnosticCaptureIds: captureId }).exec();
                if (alreadyRecorded) return alreadyRecorded;
            }
            if (retryDepth >= 1) {
                throw new Error('failed_to_update_aggregated_system_feedback_after_retry');
            }
            return this.createOrUpdateAggregatedSystemFeedback(dto, storageDto, source, gameId, retryDepth + 1, true);
        }
        await this.enforceWatchdogFeedbackRetention(now);
        return updated.toObject() as Feedback;
    }

    private async runWithWatchdogAggregationLock(
        dedupeKey: string,
        task: () => Promise<Feedback>,
    ): Promise<Feedback> {
        const previous = this.watchdogAggregationLocks.get(dedupeKey) ?? Promise.resolve(undefined as unknown as Feedback);
        const current = previous
            .catch(() => undefined as unknown as Feedback)
            .then(task)
            .finally(() => {
                if (this.watchdogAggregationLocks.get(dedupeKey) === current) {
                    this.watchdogAggregationLocks.delete(dedupeKey);
                }
            });
        this.watchdogAggregationLocks.set(dedupeKey, current);
        return current;
    }

    private async enforceWatchdogFeedbackRetention(now: Date): Promise<void> {
        const cutoff = new Date(now.getTime() - WATCHDOG_RECENT_RETENTION_MS);
        try {
            const keepRows = await this.feedbackModel.aggregate<Array<{ _id: Types.ObjectId }>>([
                {
                    $match: {
                        source: WATCHDOG_AGGREGATION_SOURCE,
                        reporterType: FeedbackReporterType.SYSTEM,
                        status: { $in: [FeedbackStatus.RESOLVED, FeedbackStatus.CLOSED] },
                    },
                },
                {
                    $addFields: {
                        __retentionSortAt: {
                            $ifNull: [
                                '$lastOccurredAt',
                                { $ifNull: ['$createdAt', '$updatedAt'] },
                            ],
                        },
                    },
                },
                {
                    $match: {
                        __retentionSortAt: { $gte: cutoff },
                    },
                },
                {
                    $sort: {
                        __retentionSortAt: -1,
                        _id: -1,
                    },
                },
                {
                    $limit: WATCHDOG_MAX_RECENT_RECORDS,
                },
                {
                    $project: {
                        _id: 1,
                    },
                },
            ]).exec();

            const keepIds = keepRows.map((row) => row._id);
            const deleteFilter: Record<string, unknown> = {
                source: WATCHDOG_AGGREGATION_SOURCE,
                reporterType: FeedbackReporterType.SYSTEM,
                status: { $in: [FeedbackStatus.RESOLVED, FeedbackStatus.CLOSED] },
            };
            if (keepIds.length > 0) {
                deleteFilter._id = { $nin: keepIds };
            }
            await this.feedbackModel.deleteMany({
                ...deleteFilter,
            }).exec();
        } catch {
            // 清理失败不应影响线上 watchdog 反馈上报链路。
        }
    }

    private isDuplicateKeyError(error: unknown): boolean {
        if (!error || typeof error !== 'object') {
            return false;
        }
        const maybeCode = (error as { code?: unknown }).code;
        if (typeof maybeCode === 'number') {
            return maybeCode === 11000;
        }
        const maybeMessage = (error as { message?: unknown }).message;
        return typeof maybeMessage === 'string' && maybeMessage.includes('E11000');
    }

    private buildOriginFilter(
        reporterType?: FeedbackReporterType,
        source?: string,
    ): Record<string, unknown> | null {
        if (!reporterType && !source) {
            return null;
        }
        const normalizedSource = source ? this.normalizeSource(source) : undefined;
        const base: Record<string, unknown> = {};
        if (reporterType) base.reporterType = reporterType;
        if (normalizedSource) base.source = normalizedSource;

        if (reporterType === FeedbackReporterType.USER) {
            const player = this.playerOrigin();
            return normalizedSource ? { $and: [player, { source: normalizedSource }] } : player;
        }

        const legacyFilters: Record<string, unknown>[] = [];
        const legacyWatchdogFilter = this.buildLegacyWatchdogFilterForOrigin(normalizedSource);
        if (legacyWatchdogFilter) {
            legacyFilters.push(legacyWatchdogFilter);
        }
        const legacyPublicAutoFilter = this.buildLegacyPublicAutoFilter(normalizedSource);
        if (legacyPublicAutoFilter) {
            legacyFilters.push(legacyPublicAutoFilter);
        }

        if (legacyFilters.length > 0) {
            return { $or: [base, ...legacyFilters] };
        }

        return base;
    }

    private buildLegacyWatchdogFilterForOrigin(source?: string): Record<string, unknown> | null {
        if (source && source !== LEGACY_WATCHDOG_SOURCE) {
            return null;
        }
        return this.buildLegacyWatchdogFilter();
    }

    private buildLegacyPublicAutoFilter(source?: string): Record<string, unknown> | null {
        if (source && !this.isPublicAutoFeedbackSource(source)) {
            return null;
        }
        return {
            reporterType: { $in: [null, FeedbackReporterType.USER] },
            source: source ?? { $in: PUBLIC_AUTO_FEEDBACK_SOURCE_LIST },
        };
    }

    private watchdogMarkers() {
        return [
            { source: LEGACY_WATCHDOG_SOURCE },
            { contactInfo: 'system:online-ai-watchdog' },
            { 'errorContext.source': LEGACY_WATCHDOG_SOURCE },
            { content: /^\[system\]\[online-ai-watchdog\]\s+/ },
        ];
    }

    private buildLegacyWatchdogFilter(): Record<string, unknown> {
        return { reporterType: { $in: [null, FeedbackReporterType.USER] }, $or: this.watchdogMarkers() };
    }

    private buildSummaryProjection(): Record<string, unknown> {
        return {
            _id: 1,
            externalPublic: 1,
            userId: 1,
            type: 1,
            severity: 1,
            status: 1,
            closedReason: 1,
            resolvedMethod: 1,
            reporterType: 1,
            source: 1,
            autoReportKind: 1,
            incidentKey: 1,
            latestIncidentKey: 1,
            occurrenceCount: 1,
            firstOccurredAt: 1,
            lastOccurredAt: 1,
            gameName: 1,
            gameId: 1,
            contactInfo: 1,
            rewardPoints: 1,
            createdAt: 1,
            updatedAt: 1,
            contentPreviewSource: {
                $substrCP: [{ $ifNull: ['$content', ''] }, 0, FEEDBACK_SUMMARY_PREVIEW_SOURCE_LENGTH],
            },
            hasEmbeddedImage: {
                $regexMatch: {
                    input: { $ifNull: ['$content', ''] },
                    regex: /data:image\//,
                },
            },
            hasActionLog: {
                $gt: [{ $strLenCP: { $ifNull: ['$actionLog', ''] } }, 0],
            },
            hasStateSnapshot: {
                $gt: [{ $strLenCP: { $ifNull: ['$stateSnapshot', ''] } }, 0],
            },
            hasDiagnosticPacket: {
                $gt: [{ $strLenCP: { $ifNull: ['$diagnosticPacket.captureId', ''] } }, 0],
            },
            diagnosticReplayability: '$diagnosticPacket.replayability',
            hasClientContext: {
                $gt: [{ $size: { $objectToArray: { $ifNull: ['$clientContext', {}] } } }, 0],
            },
            hasErrorContext: {
                $gt: [{ $size: { $objectToArray: { $ifNull: ['$errorContext', {}] } } }, 0],
            },
            clientContext: {
                gameId: '$clientContext.gameId',
                failedAsset: '$clientContext.failedAsset',
                boardPlayers: '$clientContext.boardPlayers',
                route: '$clientContext.route',
                appVersion: '$clientContext.appVersion',
                appCommitSha: '$clientContext.appCommitSha',
                appBuildTime: '$clientContext.appBuildTime',
                lastUserAction: '$clientContext.lastUserAction',
                activeElement: '$clientContext.activeElement',
                performance: {
                    capturedAt: '$clientContext.performance.capturedAt',
                    windowMs: '$clientContext.performance.windowMs',
                    timeOriginMs: '$clientContext.performance.timeOriginMs',
                    longAnimationFrames: '$clientContext.performance.longAnimationFrames',
                    frame: {
                        averageFps: '$clientContext.performance.frame.averageFps',
                        minFps: '$clientContext.performance.frame.minFps',
                        averageFrameTimeMs: '$clientContext.performance.frame.averageFrameTimeMs',
                        maxFrameTimeMs: '$clientContext.performance.frame.maxFrameTimeMs',
                        bucketCount: '$clientContext.performance.frame.bucketCount',
                        sampleCount: '$clientContext.performance.frame.sampleCount',
                        p95FrameTimeMs: '$clientContext.performance.frame.p95FrameTimeMs',
                    },
                    longTasks: {
                        count: '$clientContext.performance.longTasks.count',
                        totalDurationMs: '$clientContext.performance.longTasks.totalDurationMs',
                        maxDurationMs: '$clientContext.performance.longTasks.maxDurationMs',
                        recent: '$clientContext.performance.longTasks.recent',
                    },
                    network: {
                        connectionRttMs: '$clientContext.performance.network.connectionRttMs',
                        effectiveType: '$clientContext.performance.network.effectiveType',
                        downlinkMbps: '$clientContext.performance.network.downlinkMbps',
                        requestCount: '$clientContext.performance.network.requestCount',
                        averageDurationMs: '$clientContext.performance.network.averageDurationMs',
                        maxDurationMs: '$clientContext.performance.network.maxDurationMs',
                        averageTtfbMs: '$clientContext.performance.network.averageTtfbMs',
                        invalidTtfbSampleCount: '$clientContext.performance.network.invalidTtfbSampleCount',
                    },
                },
            },
            errorContext: {
                source: '$errorContext.source',
                name: '$errorContext.name',
                causeName: '$errorContext.causeName',
                causeLocation: '$errorContext.causeLocation',
                message: '$errorContext.message',
                location: '$errorContext.location',
                frames: '$errorContext.frames',
            },
        };
    }

    private presentFeedback(item: FeedbackDocument | Feedback, manager: FeedbackManagerScope | null, names: string[], summary = false) {
        const decorated = this.decorateLegacyOrigin(item);
        const canManage = manager ? this.canActorManageFeedbackItem(manager, decorated) : false;
        const player = decorated.reporterType === FeedbackReporterType.USER;
        // Non-managers can only see external records explicitly shared as read-only.
        const canUpdateStatus = canManage || (player && !decorated.externalPublic);
        const projected = this.projectPublicFeedbackRecord(
            decorated, canManage && !summary, manager?.role === 'admin' && !summary,
            !canManage, !summary && (canManage || player || Boolean(decorated.externalPublic)),
        );
        const gameIds = [decorated.gameId, decorated.clientContext?.gameId];
        const legacyExternal = decorated.gameName && names.includes(decorated.gameName)
            && gameIds.every(value => !value?.trim() || value.trim().toLowerCase() === decorated.gameName?.toLowerCase());
        const canEditContent = player && !decorated.externalPublic && !legacyExternal && !!manager
            && this.extractFeedbackUserId(decorated.userId) === manager.actorUserId
            && ![...gameIds, decorated.gameName].some(value => /^external-/i.test(value ?? ''));
        return { ...projected, canManage, canUpdateStatus, canEditContent };
    }

    private formatListItem(
        item: FeedbackDocument | FeedbackListRecord,
        manager: FeedbackManagerScope | null,
        summaryOnly: boolean,
        names: string[],
    ): Record<string, unknown> {
        if (!summaryOnly) return this.presentFeedback(item, manager, names);

        const raw = this.toFeedbackObject(item as FeedbackDocument | Feedback) as FeedbackListRecord;
        const originInput = {
            ...raw,
            content: raw.content ?? raw.contentPreviewSource ?? '',
        } as Feedback;
        const decorated = this.decorateLegacyOrigin(originInput);
        const summary: Record<string, unknown> = { ...this.presentFeedback(originInput, manager, names, true) };
        const previewSource = typeof originInput.content === 'string'
            ? originInput.content
            : typeof raw.contentPreviewSource === 'string' ? raw.contentPreviewSource : '';

        summary.contentPreview = !summary.canManage && decorated.reporterType === FeedbackReporterType.SYSTEM
            ? '系统自动诊断'
            : this.buildContentPreview(previewSource);
        delete summary.contentPreviewSource;
        delete summary.content;
        delete summary.actionLog;
        delete summary.stateSnapshot;

        return summary;
    }

    private projectPublicFeedbackRecord(
        item: FeedbackDocument | Feedback,
        includeManageableDetails: boolean,
        includeContactInfo: boolean,
        anonymousSystem: boolean,
        includeContent: boolean,
    ): Feedback {
        const raw = this.toFeedbackObject(item);
        const diagnosticReplayability = raw.diagnosticReplayability ?? raw.diagnosticPacket?.replayability;
        const projectConfigProposal = (value: unknown): Record<string, unknown> | undefined => {
            const proposal = asRecord(value);
            if (Object.keys(proposal).length === 0) return undefined;
            const safeFields = includeManageableDetails
                ? [
                    'gameId', 'configVersion', 'objectId', 'objectDisplayName', 'objectType',
                    'fieldPath', 'fieldDisplayName', 'currentValue', 'suggestedValue',
                    'currentDisplayValue', 'updatedDisplayValue', 'reason', 'evidence', 'status',
                ]
                : ['gameId', 'configVersion', 'objectType', 'status'];
            const projected = Object.fromEntries(safeFields.flatMap((key) => (
                proposal[key] !== undefined ? [[key, proposal[key]]] : []
            )));
            if (includeManageableDetails) {
                const sourceContext = asRecord(proposal.sourceContext);
                const safeSourceContext = Object.fromEntries(
                    ['route', 'tableId', 'rowId', 'cellKey', 'language']
                        .flatMap((key) => sourceContext[key] !== undefined ? [[key, sourceContext[key]]] : []),
                );
                if (Object.keys(safeSourceContext).length > 0) projected.sourceContext = safeSourceContext;
            }
            return Object.keys(projected).length > 0 ? projected : undefined;
        };
        const safeSource = anonymousSystem
            ? SAFE_FEEDBACK_ERROR_SOURCES.has(String(raw.source || '')) || PUBLIC_AUTO_FEEDBACK_SOURCES.has(String(raw.source || ''))
                ? raw.source
                : 'unknown'
            : raw.source;
        const projected: Partial<Feedback> & Record<string, unknown> = {
            _id: raw._id,
            ...(includeContent ? { content: raw.content } : {}),
            type: raw.type,
            severity: raw.severity,
            status: raw.status,
            closedReason: raw.closedReason,
            resolvedMethod: raw.resolvedMethod,
            reporterType: raw.reporterType,
            source: safeSource,
            ...(!anonymousSystem && raw.autoReportKind ? { autoReportKind: raw.autoReportKind } : {}),
            occurrenceCount: raw.occurrenceCount,
            firstOccurredAt: raw.firstOccurredAt,
            lastOccurredAt: raw.lastOccurredAt,
            createdAt: raw.createdAt,
            updatedAt: raw.updatedAt,
            gameName: raw.gameName,
            gameId: raw.gameId,
            externalPublic: Boolean(raw.externalPublic),
            rewardPoints: raw.rewardPoints,
            ...(typeof raw.hasEmbeddedImage === 'boolean' ? { hasEmbeddedImage: raw.hasEmbeddedImage } : {}),
            ...(typeof raw.hasActionLog === 'boolean' ? { hasActionLog: raw.hasActionLog } : {}),
            ...(typeof raw.hasStateSnapshot === 'boolean' ? { hasStateSnapshot: raw.hasStateSnapshot } : {}),
            ...(typeof raw.hasDiagnosticPacket === 'boolean' ? { hasDiagnosticPacket: raw.hasDiagnosticPacket } : {}),
            ...(typeof raw.hasClientContext === 'boolean' ? { hasClientContext: raw.hasClientContext } : {}),
            ...(typeof raw.hasErrorContext === 'boolean' ? { hasErrorContext: raw.hasErrorContext } : {}),
            ...(!anonymousSystem
                && (diagnosticReplayability === 'full' || diagnosticReplayability === 'partial' || diagnosticReplayability === 'unreplayable')
                ? { diagnosticReplayability }
                : {}),
            actionLog: anonymousSystem
                ? removeAnonymousDiagnosticTextIdentifiers(projectFeedbackActionLogText(raw.actionLog))
                : projectFeedbackActionLogText(raw.actionLog),
            stateSnapshot: anonymousSystem
                ? removeAnonymousDiagnosticTextIdentifiers(projectFeedbackSnapshotText(raw.stateSnapshot))
                : projectFeedbackSnapshotText(raw.stateSnapshot),
            clientContext: anonymousSystem
                ? removeAnonymousDiagnosticIdentifiers(projectFeedbackClientContext(raw.clientContext, true)) as Feedback['clientContext']
                : projectFeedbackClientContext(raw.clientContext),
            errorContext: projectFeedbackErrorContext(raw.errorContext),
            ...(raw.diagnosticPacket
                ? {
                    diagnosticPacket: (anonymousSystem
                        ? projectAnonymousDiagnosticPacket(raw.diagnosticPacket)
                        : projectFeedbackDiagnosticPacket(raw.diagnosticPacket)) as FeedbackDiagnosticPacket,
                }
                : {}),
            ...(includeContactInfo && raw.contactInfo ? { contactInfo: raw.contactInfo } : {}),
            ...(!anonymousSystem && raw.configProposal
                ? { configProposal: projectConfigProposal(raw.configProposal) }
                : {}),
            ...(!anonymousSystem && Array.isArray(raw.configProposals)
                ? { configProposals: raw.configProposals.slice(0, 20).map(projectConfigProposal).filter(Boolean) }
                : {}),
        };
        if (!anonymousSystem) {
            projected.incidentKey = includeManageableDetails
                ? raw.incidentKey
                : projectOpaqueFeedbackKey(raw.incidentKey, 'incident');
            projected.latestIncidentKey = includeManageableDetails
                ? raw.latestIncidentKey
                : projectOpaqueFeedbackKey(raw.latestIncidentKey, 'incident');
            projected.aggregationKey = includeManageableDetails
                ? raw.aggregationKey
                : projectOpaqueFeedbackKey(raw.aggregationKey, 'aggregation');
            projected.aggregationActiveKey = includeManageableDetails
                ? raw.aggregationActiveKey
                : projectOpaqueFeedbackKey(raw.aggregationActiveKey, 'aggregation');
        }
        delete projected.privateReplay;
        delete projected.diagnosticCaptureIds;
        return projected as Feedback;
    }

    private buildContentPreview(source: string): string {
        const withoutImages = source
            .replace(/!\[[^\]]*\]\(data:image\/[^)]*\)/g, ' ')
            .replace(/!\[[^\]]*\]\(data:image\/.*$/s, ' ');
        const normalized = withoutImages.replace(/\s+/g, ' ').trim();
        if (normalized.length <= FEEDBACK_SUMMARY_PREVIEW_LENGTH) {
            return normalized;
        }
        return `${normalized.slice(0, FEEDBACK_SUMMARY_PREVIEW_LENGTH - 3)}...`;
    }

    private decorateLegacyOrigin(item: FeedbackDocument | Feedback): Feedback {
        const raw = this.toFeedbackObject(item);
        return normalizeFeedbackOrigin(raw);
    }

    private toFeedbackObject(item: FeedbackDocument | Feedback): Feedback {
        if (item && typeof (item as FeedbackDocument).toObject === 'function') {
            return (item as FeedbackDocument).toObject() as Feedback;
        }
        return item as Feedback;
    }

    private canActorManageFeedbackItem(manager: FeedbackManagerScope, item: Feedback): boolean {
        if (manager.role === 'admin' || manager.developerGameIds === null) {
            return true;
        }

        const feedbackUserId = this.extractFeedbackUserId(item.userId);
        const ownFeedback = Boolean(
            manager.actorUserObjectId
            && feedbackUserId
            && feedbackUserId === String(manager.actorUserObjectId),
        );
        if (manager.role === 'user') {
            return item.reporterType === FeedbackReporterType.USER && ownFeedback;
        }
        if (ownFeedback && item.reporterType === FeedbackReporterType.USER) {
            return true;
        }

        if (manager.role !== 'developer' || manager.developerGameIds.length === 0) {
            return false;
        }

        const feedbackGameId = this.normalizeFeedbackGameIdCandidates(
            item.gameId,
            item.clientContext?.gameId,
            item.gameName,
        );
        return Boolean(feedbackGameId && manager.developerGameIds.includes(feedbackGameId));
    }

    private extractFeedbackUserId(value: unknown): string | null {
        if (!value) {
            return null;
        }

        if (typeof value === 'string') {
            return value;
        }

        if (value instanceof Types.ObjectId) {
            return value.toString();
        }

        if (typeof value === 'object') {
            const maybeId = (value as { _id?: unknown })._id;
            if (typeof maybeId === 'string') {
                return maybeId;
            }
            if (maybeId instanceof Types.ObjectId) {
                return maybeId.toString();
            }
        }

        return null;
    }

    private buildOwnFeedbackFilter(manager: FeedbackManagerScope): Record<string, unknown> {
        const ownScope = manager.actorUserObjectId
            ? [{ userId: manager.actorUserObjectId }, { userId: manager.actorUserId }]
            : [{ userId: manager.actorUserId }];
        if (ownScope.length === 0) {
            return { _id: { $exists: false } };
        }
        return { $and: [this.playerOrigin(), { $or: ownScope }] };
    }

    private buildMutationScopeFilter(manager: FeedbackManagerScope): Record<string, unknown> {
        if (manager.role === 'admin' || manager.developerGameIds === null) {
            return {};
        }

        const own = { ...this.buildOwnFeedbackFilter(manager), reporterType: FeedbackReporterType.USER };
        if (manager.role !== 'developer' || !manager.developerGameIds.length) return own;
        // 与 normalizeFeedbackGameIdCandidates 一致，只有上一级 ID 缺失才回退到名称。
        const candidates = ['$gameId', '$clientContext.gameId', '$gameName'].map(field => ({
            $toLower: { $trim: { input: { $ifNull: [field, ''] } } },
        }));
        const gameId = { $arrayElemAt: [{ $filter: {
            input: candidates, as: 'candidate', cond: { $ne: ['$$candidate', ''] },
        } }, 0] };
        return { $or: [own, { $expr: { $in: [gameId, manager.developerGameIds] } }] };
    }

    private async assertActorCanManage(actorUserId: string): Promise<FeedbackManagerScope> {
        const actor = await this.userModel.findById(actorUserId).select('role developerGameIds').lean<{
            role: UserRole;
            developerGameIds?: string[];
        } | null>();

        if (!actor || (actor.role !== 'admin' && actor.role !== 'developer' && actor.role !== 'user')) {
            throw new ForbiddenException('无权管理反馈');
        }

        if (actor.role === 'admin') {
            return {
                actorUserId,
                actorUserObjectId: Types.ObjectId.isValid(actorUserId) ? new Types.ObjectId(actorUserId) : null,
                role: actor.role,
                developerGameIds: null,
            };
        }

        return {
            actorUserId,
            actorUserObjectId: Types.ObjectId.isValid(actorUserId) ? new Types.ObjectId(actorUserId) : null,
            role: actor.role,
            developerGameIds: actor.role === 'developer' ? normalizeDeveloperGameIds(actor.developerGameIds) : [],
        };
    }
}

