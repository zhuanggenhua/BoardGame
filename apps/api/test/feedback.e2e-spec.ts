import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { CacheModule } from '@nestjs/cache-manager';
import { ValidationPipe } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { MongooseModule } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { Types, type Model } from 'mongoose';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import type { Cache } from 'cache-manager';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { buildCommandFailureFeedbackPayload } from '../../../src/engine/transport/commandFailureFeedbackPayload';
import { capturePrivateFeedbackReplay } from '../../../src/engine/transport/feedbackPrivateReplay';
import { buildInteractionRecoveryFingerprintHint } from '../../../src/engine/transport/onlineAiRecovery';
import { buildCommandFailureFeedbackRequestBody, buildOnlineAiRecoveryFeedbackRequestBody } from '../../../src/engine/transport/transportFeedbackReporter';
import { AuthModule } from '../src/modules/auth/auth.module';
import { AuthService } from '../src/modules/auth/auth.service';
import { FeedbackModule } from '../src/modules/feedback/feedback.module';
import { Feedback, type FeedbackDocument } from '../src/modules/feedback/feedback.schema';
import {
    WATCHDOG_AGGREGATION_WINDOW_MS,
    WATCHDOG_MAX_RECENT_RECORDS,
    WATCHDOG_RECENT_RETENTION_MS,
} from '../src/modules/feedback/feedback.service';
import { User, type UserDocument } from '../src/modules/auth/schemas/user.schema';
import { GlobalHttpExceptionFilter } from '../src/shared/filters/http-exception.filter';

describe('Feedback Module (e2e)', () => {
    const INTERNAL_FEEDBACK_TOKEN = 'test-internal-feedback-token';
    let mongo: MongoMemoryServer | null;
    let app: import('@nestjs/common').INestApplication;
    let userModel: Model<UserDocument>;
    let feedbackModel: Model<FeedbackDocument>;
    let cacheManager: Cache;
    let authService: AuthService;
    let previousInternalFeedbackToken: string | undefined;
    let feedbackMongoUri: string;

    beforeAll(async () => {
        previousInternalFeedbackToken = process.env.INTERNAL_FEEDBACK_TOKEN;
        process.env.INTERNAL_FEEDBACK_TOKEN = INTERNAL_FEEDBACK_TOKEN;
        const externalMongoUri = process.env.MONGO_URI;
        mongo = externalMongoUri ? null : await MongoMemoryServer.create();
        const mongoUri = externalMongoUri ?? mongo?.getUri();
        if (!mongoUri) {
            throw new Error('缺少 MongoDB 连接地址，请配置 MONGO_URI 或启用内存 MongoDB');
        }
        if (externalMongoUri) {
            const parsed = new URL(mongoUri);
            parsed.pathname = '/boardgame_test_feedback';
            feedbackMongoUri = parsed.toString();
        } else {
            feedbackMongoUri = mongoUri;
        }

        const moduleRef = await Test.createTestingModule({
            imports: [
                CacheModule.register({ isGlobal: true }),
                MongooseModule.forRoot(mongoUri, externalMongoUri ? { dbName: 'boardgame_test_feedback' } : undefined),
                AuthModule,
                FeedbackModule,
            ],
        }).compile();

        app = moduleRef.createNestApplication();
        userModel = moduleRef.get<Model<UserDocument>>(getModelToken(User.name));
        feedbackModel = moduleRef.get<Model<FeedbackDocument>>(getModelToken(Feedback.name));
        cacheManager = moduleRef.get<Cache>(CACHE_MANAGER);
        authService = moduleRef.get<AuthService>(AuthService);
        app.useGlobalPipes(
            new ValidationPipe({
                whitelist: true,
                transform: true,
            })
        );
        app.useGlobalFilters(new GlobalHttpExceptionFilter());
        await app.init();
    });

    beforeEach(async () => {
        await Promise.all([
            userModel.deleteMany({}),
            feedbackModel.deleteMany({}),
        ]);
        await cacheManager.reset();
    });

    afterAll(async () => {
        if (app) {
            await app.close();
        }
        if (mongo) {
            await mongo.stop();
        }
        if (previousInternalFeedbackToken === undefined) {
            delete process.env.INTERNAL_FEEDBACK_TOKEN;
        } else {
            process.env.INTERNAL_FEEDBACK_TOKEN = previousInternalFeedbackToken;
        }
    });

    const registerUser = async ({
        username,
        email,
        code,
        role = 'user',
        developerGameIds,
    }: {
        username: string;
        email: string;
        code: string;
        role?: 'user' | 'developer' | 'admin';
        developerGameIds?: string[];
    }) => {
        await authService.storeEmailCode(email, code);
        const registerRes = await request(app.getHttpServer())
            .post('/auth/register')
            .send({ username, email, code, password: 'pass1234' })
            .expect(201);

        const token = registerRes.body.token as string;
        const userId = registerRes.body.user.id as string;
        if (role !== 'user') {
            await userModel.updateOne(
                { _id: userId },
                {
                    role,
                    ...(role === 'developer' ? { developerGameIds: developerGameIds ?? [] } : {}),
                }
            );
        }

        return { token, userId };
    };

    const seedUsers = async () => {
        const { token: adminToken, userId: adminId } = await registerUser({
            username: 'admin-feedback',
            email: 'admin-feedback@example.com',
            code: '123456',
            role: 'admin',
        });

        const { token: developerToken, userId: developerId } = await registerUser({
            username: 'developer-feedback',
            email: 'developer-feedback@example.com',
            code: '112233',
            role: 'developer',
            developerGameIds: ['smashup'],
        });

        const { token: userToken, userId } = await registerUser({
            username: 'player-feedback',
            email: 'player-feedback@example.com',
            code: '654321',
        });

        return { adminToken, adminId, developerToken, developerId, userToken, userId };
    };

    it('只有玩家明确提交的外部游戏反馈公开，其他人能读但不能管理或看到联系方式', async () => {
        const { userToken, developerToken } = await seedUsers();
        const gameId = 'external-11111111-1111-1111-1111-111111111111';
        const games = app.get<Model<Record<string, unknown>>>(getModelToken('ExternalGameRecord'));
        await games.create({ gameId, name: '公开测试游戏', url: 'https://example.com', published: true });
        const response = await request(app.getHttpServer()).post('/feedback').auth(userToken, { type: 'bearer' }).send({
            content: '第三方游戏反馈', type: 'bug', externalPublic: true, contactInfo: 'private-canary', clientContext: { gameId },
        }).expect(201);
        const record = await feedbackModel.findOne({ content: '第三方游戏反馈' }).lean();
        expect(record?.externalPublic).toBe(true);
        const id = String(record?._id);
        const read = await request(app.getHttpServer()).get(`/admin-api/feedback/${id}`).auth(developerToken, { type: 'bearer' }).expect(200);
        expect(read.body.content).toBe('第三方游戏反馈');
        await request(app.getHttpServer()).patch('/admin-api/feedback/' + id + '/status').send({ status: 'in_progress' }).expect(404);
        expect(read.body.contactInfo).toBeUndefined();
        expect(read.body.canManage).toBe(false);
        const list = await request(app.getHttpServer()).get('/admin-api/feedback?summaryOnly=true&reporterType=user').auth(developerToken, { type: 'bearer' }).expect(200);
        expect(list.body.items).toEqual(expect.arrayContaining([expect.objectContaining({ contentPreview: '第三方游戏反馈', canManage: false })]));
        const externalOnly = await request(app.getHttpServer()).get('/admin-api/feedback?summaryOnly=true&reporterType=user&externalPublic=true').auth(developerToken, { type: 'bearer' }).expect(200);
        expect(externalOnly.body.items).toEqual(expect.arrayContaining([expect.objectContaining({ contentPreview: '第三方游戏反馈' })]));
        const platformOnly = await request(app.getHttpServer()).get('/admin-api/feedback?summaryOnly=true&reporterType=user&externalPublic=false').auth(developerToken, { type: 'bearer' }).expect(200);
        expect(platformOnly.body.items).not.toEqual(expect.arrayContaining([expect.objectContaining({ contentPreview: '第三方游戏反馈' })]));
        const legacy = await feedbackModel.create({ content: '外部游戏旧反馈', gameName: '公开测试游戏', type: 'bug', reporterType: 'user' });
        await request(app.getHttpServer()).get(`/admin-api/feedback/${legacy._id}?externalPublic=false`).auth(developerToken, { type: 'bearer' }).expect(404);
        const http = request(app.getHttpServer());
        for (const clientContext of [undefined, { gameId: '公开测试游戏' }]) {
            const submitted = await http.post('/feedback')
                .send({ gameName: '公开测试游戏', clientContext, content: '未选择公开的外部反馈' }).expect(201);
            const url = '/admin-api/feedback/' + submitted.body._id;
            await http.get(url).expect(404);
            await http.patch(url + '/status').send({ status: 'in_progress' }).expect(404);
        }
        const platform = await http.post('/feedback').send({
            gameName: '公开测试游戏', clientContext: { gameId: 'smashup' }, content: '有平台 ID 的同名游戏',
        }).expect(201);
        const platformList = await http.get('/admin-api/feedback?externalPublic=false&reporterType=user').expect(200);
        expect(platformList.body.total).toBe(1);
        expect(platformList.body.items[0]._id).toBe(platform.body._id);
        const guestRead = await request(app.getHttpServer()).get(`/admin-api/feedback/${id}`).expect(200);
        expect(guestRead.body.content).toBe('第三方游戏反馈');
        expect(guestRead.body.contactInfo).toBeUndefined();
        await request(app.getHttpServer()).get(`/admin-api/feedback/${id}?externalPublic=false`).auth(developerToken, { type: 'bearer' }).expect(404);
        await request(app.getHttpServer()).patch(`/admin-api/feedback/${id}/status?externalPublic=false`).auth(userToken, { type: 'bearer' }).send({ status: 'in_progress' }).expect(404);
        expect((await feedbackModel.findById(id).lean())?.status).toBe('open');
        await request(app.getHttpServer()).delete(`/admin-api/feedback/${id}`).auth(developerToken, { type: 'bearer' }).expect(200);
        expect(await feedbackModel.exists({ _id: id })).toBeTruthy();
        expect(response.body.contactInfo).toBeUndefined();
    });

    it('同一自动反馈现场重发时只保存一条记录', async () => {
        const body = {
            content: '[auto][react.error_boundary] retry', source: 'react-error-boundary', type: 'bug', severity: 'high',
            gameName: 'dicethrone', diagnosticPacket: {
                schemaVersion: 1, captureId: 'feedback-delivery-idempotency', capturedAt: '2026-10-29T00:00:00.000Z',
                source: 'client-auto', collectionStatus: 'complete', replayability: 'partial', missingFields: [],
            },
        };
        const first = await request(app.getHttpServer()).post('/feedback').send(body).expect(201);
        const second = await request(app.getHttpServer()).post('/feedback').send(body).expect(201);
        expect(second.body._id).toBe(first.body._id);
        expect(await feedbackModel.countDocuments({ 'diagnosticPacket.captureId': body.diagnosticPacket.captureId })).toBe(1);
    });

    it('自动反馈传入序列化诊断包时应解析并用于幂等', async () => {
        const packet = {
            schemaVersion: 1, captureId: 'feedback-delivery-json-string', capturedAt: '2026-10-29T00:00:00.000Z',
            source: 'client-auto', collectionStatus: 'partial', replayability: 'partial', missingFields: ['snapshots.before'],
            phase: 'offensiveRoll', interaction: { id: 'choice-before' },
            unlistedPrivatePayload: { cardId: 'server-whitelist-canary' },
        };
        const body = {
            content: '[auto][react.error_boundary] json', source: 'react-error-boundary', type: 'bug', severity: 'high',
            gameName: 'dicethrone', diagnosticPacket: JSON.stringify(packet),
        };
        const first = await request(app.getHttpServer()).post('/feedback').send(body).expect(201);
        const second = await request(app.getHttpServer()).post('/feedback').send(body).expect(201);
        expect(second.body._id).toBe(first.body._id);
        expect(first.body.diagnosticPacket).toMatchObject({
            schemaVersion: 1,
            phase: 'offensiveRoll',
        });
        expect(first.body.diagnosticPacket).not.toHaveProperty('source');
        expect(first.body.diagnosticPacket).not.toHaveProperty('collectionStatus');
        expect(first.body.diagnosticPacket).not.toHaveProperty('replayability');
        expect(first.body.diagnosticPacket.captureId).toBeUndefined();
        expect(first.body.diagnosticPacket.interaction?.id).toBeUndefined();
        expect(first.body.diagnosticPacket).not.toHaveProperty('unlistedPrivatePayload');
        expect(JSON.stringify(first.body.diagnosticPacket)).not.toContain('server-whitelist-canary');
    });

    it('watchdog 重发同一诊断包不应重复计数或替换首次现场', async () => {
        const body = {
            content: '[system][online-ai-watchdog] force-end-turn-failed', source: 'online-ai-watchdog',
            autoReportKind: 'force-end-turn-failed', incidentKey: '1:visible-interaction:key',
            type: 'bug', severity: 'high', gameName: 'dicethrone',
            contactInfo: 'watchdog-private-contact-canary',
            privateReplay: Buffer.from('watchdog-private-replay-canary').toString('base64'),
            stateSnapshot: JSON.stringify({ phase: 'offensiveRoll', reason: 'visible-interaction' }),
            clientContext: { gameId: 'dicethrone', matchId: 'match-1', playerId: '1' },
            diagnosticPacket: JSON.stringify({
                schemaVersion: 1, captureId: 'watchdog-first-capture', source: 'server',
                capturedAt: '2026-10-29T00:00:00.000Z', collectionStatus: 'partial', replayability: 'partial', missingFields: [],
            }),
        };
        const post = (requestBody: typeof body) => request(app.getHttpServer()).post('/internal/feedback/system')
            .set('X-Internal-Feedback-Token', INTERNAL_FEEDBACK_TOKEN).send(requestBody).expect(201);
        const first = await post(body);
        const retry = await post(body);
        expect(retry.body._id).toBe(first.body._id);
        expect(retry.body.occurrenceCount).toBe(1);
        expect(first.body.diagnosticPacket.captureId).toBe('watchdog-first-capture');
        expect(first.body.contactInfo).toBeUndefined();
        expect(first.body.privateReplay).toBeUndefined();
        expect(first.body.diagnosticCaptureIds).toBeUndefined();
        expect(first.body.userId).toBeUndefined();
        expect(JSON.stringify(first.body)).not.toContain('watchdog-private-contact-canary');
        const stored = await feedbackModel.findById(first.body._id).select('+privateReplay').lean().exec();
        expect(stored?.privateReplay).toBe(body.privateReplay);
        const next = { ...body, diagnosticPacket: body.diagnosticPacket.replace('watchdog-first-capture', 'watchdog-second-capture') };
        await post(next);
        const nextRetry = await post(next);
        expect(nextRetry.body.occurrenceCount).toBe(2);
        expect(nextRetry.body.diagnosticPacket.captureId).toBe('watchdog-first-capture');
    });

    it('服务端权威复现场景仅管理员可读取，公开详情与列表不得泄露', async () => {
        const { adminToken, userToken, developerToken } = await seedUsers();
        const privateReplay = JSON.stringify({ seed: 'SECRET_SEED', state: { core: { secretHand: ['SECRET_CARD'] } } });
        const created = await request(app.getHttpServer()).post('/internal/feedback/system')
            .set('X-Internal-Feedback-Token', INTERNAL_FEEDBACK_TOKEN)
            .send({ content: '[system] private replay', source: 'online-ai-watchdog', type: 'bug', gameName: 'dicethrone', privateReplay })
            .expect(201);
        const id = created.body._id as string;
        const publicDetail = await request(app.getHttpServer()).get(`/admin-api/feedback/${id}`).expect(200);
        expect(JSON.stringify(publicDetail.body)).not.toContain('SECRET_CARD');
        expect(JSON.stringify((await request(app.getHttpServer()).get('/admin-api/feedback?limit=20').expect(200)).body)).not.toContain('SECRET_CARD');
        const signedInList = await request(app.getHttpServer()).get('/admin-api/feedback?limit=20')
            .set('Authorization', `Bearer ${userToken}`).expect(200);
        expect(JSON.stringify(signedInList.body)).not.toContain('SECRET_CARD');
        await request(app.getHttpServer()).get(`/admin-api/feedback/${id}/private-replay`).expect(401);
        await request(app.getHttpServer()).get(`/admin-api/feedback/${id}/private-replay`).set('Authorization', `Bearer ${userToken}`).expect(403);
        await request(app.getHttpServer()).get(`/admin-api/feedback/${id}/private-replay`).set('Authorization', `Bearer ${developerToken}`).expect(403);
        const admin = await request(app.getHttpServer()).get(`/admin-api/feedback/${id}/private-replay`)
            .set('Authorization', `Bearer ${adminToken}`).expect(200);
        expect(admin.body.privateReplay).toBe(privateReplay);
        const spoofed = await request(app.getHttpServer()).post('/feedback')
            .send({ content: 'public spoof', privateReplay: 'attacker-controlled' });
        if (spoofed.status === 201) {
            const persisted = await feedbackModel.findById(spoofed.body._id).select('+privateReplay').lean().exec();
            expect(persisted?.privateReplay).toBeUndefined();
        } else {
            expect(spoofed.status).toBe(400);
        }
    });

    it('一次 watchdog 故障经真实 API 保存并取回原始撤回点和随机游标', async () => {
        const { adminToken } = await seedUsers();
        const trigger = {
            source: 'authoritative-command' as const,
            commandType: 'INTERACTION_RESPOND',
            playerId: '1',
            payload: { interactionId: 'before-choice', optionId: 'private-option' },
            stateIdBefore: 17,
            stateIdAfter: 18,
            randomCursorBefore: 7,
            randomCursorAfter: 9,
            reason: 'unsatisfiable-interaction-auto-skipped',
            progressMarker: 'before-choice',
        };
        const replay = capturePrivateFeedbackReplay({
            matchID: 'replay-match', gameId: 'dicethrone', stateID: 17,
            randomSeed: 'private-rng-seed', getRandomCursor: () => 7,
            state: { core: { secretHand: ['private-card'] }, sys: {
                phase: 'offensiveRoll', interaction: { current: { id: 'before-choice' }, queue: [] },
                undo: { snapshots: [{ core: { health: 42 } }], snapshotCursors: [4] },
            } } as any,
        }, trigger);
        const body = buildOnlineAiRecoveryFeedbackRequestBody({
            matchId: 'replay-match', gameId: 'dicethrone', playerId: '1', incidentKind: 'force-end-turn-failed',
            severity: 'high', reason: 'visible-interaction', trackerKey: 'tracker', progressMarker: 'before',
            stateSnapshot: '{"phase":"offensiveRoll"}', privateReplay: replay.data,
            randomCursor: 7,
            diagnosticSnapshots: {
                before: { core: { activePlayerId: '1' }, sys: { phase: 'offensiveRoll' } },
                at: { core: { activePlayerId: '1' }, sys: { phase: 'offensiveRoll' } },
                after: { core: { activePlayerId: '0' }, sys: { phase: 'defensiveRoll' } },
            },
            lastCommand: {
                commandType: trigger.commandType,
                playerId: trigger.playerId,
                stateId: trigger.stateIdBefore,
                afterStateId: trigger.stateIdAfter,
                randomCursor: trigger.randomCursorBefore,
                afterRandomCursor: trigger.randomCursorAfter,
            },
        });
        const created = await request(app.getHttpServer()).post('/internal/feedback/system')
            .set('X-Internal-Feedback-Token', INTERNAL_FEEDBACK_TOKEN).send(body).expect(201);
        const id = created.body._id as string;
        const publicDetail = await request(app.getHttpServer()).get(`/admin-api/feedback/${id}`).expect(200);
        expect(JSON.stringify(publicDetail.body)).not.toContain('private-rng-seed');
        const admin = await request(app.getHttpServer()).get(`/admin-api/feedback/${id}/private-replay`)
            .set('Authorization', `Bearer ${adminToken}`).expect(200);
        const archive = JSON.parse(gunzipSync(Buffer.from(admin.body.privateReplay, 'base64')).toString('utf8'));
        expect(archive).toMatchObject({ matchId: 'replay-match', stateId: 17, randomSeed: 'private-rng-seed', randomCursor: 7,
            state: { core: { secretHand: ['private-card'] }, sys: { interaction: { current: { id: 'before-choice' } }, undo: { snapshotCursors: [4] } } } });
        expect(archive.state.sys.undo.snapshots[0].core.health).toBe(42);
        expect(archive.trigger).toEqual(trigger);
        const packet = created.body.diagnosticPacket as Record<string, any>;
        expect(packet.snapshots).toMatchObject({
            before: { sys: { phase: 'offensiveRoll' } },
            at: { sys: { phase: 'offensiveRoll' } },
            after: { sys: { phase: 'defensiveRoll' } },
        });
        expect(packet.lastCommand).toMatchObject({
            commandType: 'INTERACTION_RESPOND',
            stateId: 17,
            afterStateId: 18,
            randomCursor: 7,
            afterRandomCursor: 9,
        });
    });

    it('交互指纹和异常文本 canary 经真实反馈 API 后只在管理员私密回放中可见', async () => {
        const { adminToken } = await seedUsers();
        const optionId = 'private-option-id-canary';
        const optionValue = 'private-option-value-canary';
        const privateReason = 'pipeline_error: private-card-name-canary';
        const state = {
            core: { activePlayerId: '1', players: { '1': { hand: [{ id: 'private-card-canary' }] } } },
            sys: {
                phase: 'offensiveRoll', turnNumber: 4, revision: 12, decisionEpoch: 7,
                eventStream: { nextId: 1, entries: [] },
                interaction: { current: {
                    id: 'private-interaction-canary', kind: 'simple-choice', playerId: '1',
                    data: {
                        sourceId: 'private-source-canary', title: 'private-title-canary',
                        options: [{ id: optionId, value: { targetId: optionValue } }],
                    },
                } },
            },
        } as any;
        const interaction = state.sys.interaction.current;
        const fingerprint = buildInteractionRecoveryFingerprintHint(state, interaction, '1');
        expect(fingerprint).toContain(optionId);
        expect(fingerprint).toContain(optionValue);
        const commandFailure = buildCommandFailureFeedbackPayload({
            matchId: 'private-feedback-match', gameId: 'dicethrone', state,
            playerId: '1', commandType: 'INTERACTION_RESPOND', reason: privateReason,
            commandPayload: { optionId, optionValue }, progressMarker: fingerprint,
            stateIdBefore: 17, randomCursorBefore: 9, visibleState: state,
            feedbackSource: 'online-ai-watchdog',
            aiContext: { seatControllerType: 'local-ai', legalActions: null },
        });
        const replay = capturePrivateFeedbackReplay({
            matchID: 'private-feedback-match', gameId: 'dicethrone', stateID: 17,
            randomSeed: 'private-feedback-random-seed', getRandomCursor: () => 9, state,
        }, commandFailure.privateReplayTrigger);
        expect(replay.data).toBeTruthy();
        const requestBody = buildCommandFailureFeedbackRequestBody({
            ...commandFailure, privateReplay: replay.data, privateReplayError: replay.error,
        });
        const { privateReplay, ...publicRequest } = requestBody;
        const publicRequestText = JSON.stringify(publicRequest);
        for (const canary of [optionId, optionValue, 'private-card-name-canary', 'private-source-canary', 'private-title-canary']) {
            expect(publicRequestText).not.toContain(canary);
        }
        expect(publicRequestText).toContain('pipeline_error');

        const created = await request(app.getHttpServer()).post('/internal/feedback/system')
            .set('X-Internal-Feedback-Token', INTERNAL_FEEDBACK_TOKEN).send(requestBody).expect(201);
        const id = created.body._id as string;
        const publicDetail = await request(app.getHttpServer()).get(`/admin-api/feedback/${id}`).expect(200);
        const publicDetailText = JSON.stringify(publicDetail.body);
        for (const canary of [optionId, optionValue, 'private-card-name-canary', 'private-source-canary', 'private-title-canary']) {
            expect(publicDetailText).not.toContain(canary);
        }
        const publicSummary = await request(app.getHttpServer()).get('/admin-api/feedback?limit=20').expect(200);
        const publicSummaryText = JSON.stringify(publicSummary.body);
        for (const canary of [optionId, optionValue, 'private-card-name-canary', 'private-source-canary', 'private-title-canary']) {
            expect(publicSummaryText).not.toContain(canary);
        }
        expect(publicDetail.body.reason).toBeUndefined();
        expect(publicDetail.body.incidentKey).toBeUndefined();
        const privateDetail = await request(app.getHttpServer()).get(`/admin-api/feedback/${id}/private-replay`)
            .set('Authorization', `Bearer ${adminToken}`).expect(200);
        expect(privateDetail.body.privateReplay).toBe(privateReplay);
        const archive = JSON.parse(gunzipSync(Buffer.from(privateDetail.body.privateReplay, 'base64')).toString('utf8'));
        expect(JSON.stringify(archive)).toContain(optionId);
        expect(JSON.stringify(archive)).toContain(optionValue);
        expect(JSON.stringify(archive)).toContain('private-card-name-canary');
        expect(archive.trigger.progressMarker).toBe(fingerprint);
    });

    it('用户反馈只能由对应对局和座位绑定服务端私有现场', async () => {
        const { adminToken } = await seedUsers();
        const created = await request(app.getHttpServer()).post('/feedback').send({
            content: '玩家反馈',
            gameName: 'dicethrone',
            clientContext: { matchId: 'm1', playerId: '0', gameId: 'dicethrone' },
            diagnosticPacket: {
                schemaVersion: 1,
                captureId: 'capture-pending-private-replay',
                capturedAt: '2026-11-08T00:00:00.000Z',
                source: 'user',
                collectionStatus: 'partial',
                replayability: 'partial',
                missingFields: ['privateReplay', 'privateReplay.trigger', 'snapshots.privateStateRedacted', 'randomCursor'],
                collectionErrors: ['private_replay_pending_attachment'],
            },
        }).expect(201);
        const id = created.body._id as string;
        const attach = (matchId: string, playerId: string) => request(app.getHttpServer())
            .post(`/internal/feedback/${id}/private-replay`).set('X-Internal-Feedback-Token', INTERNAL_FEEDBACK_TOKEN)
            .send({ matchId, playerId, privateReplay: 'private-data', privateReplayTriggerCaptured: true });
        await attach('m2', '0').expect(404);
        await attach('m1', '1').expect(404);
        await attach('m1', '0').expect(201);
        await request(app.getHttpServer()).get(`/admin-api/feedback/${id}/private-replay`)
            .set('Authorization', `Bearer ${adminToken}`).expect(200).expect(({ body }) => expect(body.privateReplay).toBe('private-data'));
        const reconciled = await request(app.getHttpServer()).get(`/admin-api/feedback/${id}`)
            .set('Authorization', `Bearer ${adminToken}`).expect(200);
        expect(reconciled.body.diagnosticPacket).toMatchObject({
            collectionStatus: 'partial',
            replayability: 'partial',
            missingFields: ['randomCursor'],
        });
        expect(reconciled.body.diagnosticPacket.collectionErrors ?? []).toEqual([]);
        expect(JSON.stringify((await request(app.getHttpServer()).get(`/admin-api/feedback/${id}`).expect(200)).body)).not.toContain('private-data');
    });

    it('保留已捕获触发命令并独立标记不完整的状态快照', async () => {
        const { adminToken } = await seedUsers();
        const created = await request(app.getHttpServer()).post('/feedback').send({
            content: '部分现场', gameName: 'smashup',
            clientContext: { matchId: 'partial-match', playerId: '0', gameId: 'smashup' },
            diagnosticPacket: {
                schemaVersion: 1, captureId: 'capture-partial-state', capturedAt: '2026-11-08T00:00:00.000Z',
                source: 'user', collectionStatus: 'partial', replayability: 'partial',
                missingFields: ['privateReplay', 'privateReplay.trigger', 'snapshots.privateStateRedacted'],
                collectionErrors: ['private_replay_pending_attachment'],
            },
        }).expect(201);
        const id = created.body._id as string;
        await request(app.getHttpServer()).post(`/internal/feedback/${id}/private-replay`)
            .set('X-Internal-Feedback-Token', INTERNAL_FEEDBACK_TOKEN)
            .send({ matchId: 'partial-match', playerId: '0', privateReplay: 'private-data',
                privateReplayTriggerCaptured: true, privateReplayStateSnapshotPartial: true }).expect(201);
        const detail = await request(app.getHttpServer()).get(`/admin-api/feedback/${id}`)
            .set('Authorization', `Bearer ${adminToken}`).expect(200);
        expect(detail.body.diagnosticPacket.replayability).toBe('partial');
        expect(detail.body.diagnosticPacket.missingFields).toContain('privateReplay.stateSnapshot');
        expect(detail.body.diagnosticPacket.missingFields).not.toContain('privateReplay.trigger');
    });

    it('私有现场附件失败时从等待状态写回准确缺项', async () => {
        const { adminToken } = await seedUsers();
        const created = await request(app.getHttpServer()).post('/feedback').send({
            content: '私有现场附件失败',
            gameName: 'dicethrone',
            clientContext: { matchId: 'm1-failed', playerId: '0', gameId: 'dicethrone' },
            diagnosticPacket: {
                schemaVersion: 1,
                captureId: 'capture-failed-private-replay',
                capturedAt: '2026-11-08T00:00:00.000Z',
                source: 'client-auto',
                collectionStatus: 'partial',
                replayability: 'partial',
                missingFields: ['privateReplay'],
                collectionErrors: ['private_replay_pending_attachment'],
            },
        }).expect(201);
        const id = created.body._id as string;
        await request(app.getHttpServer()).post(`/internal/feedback/${id}/private-replay`)
            .set('X-Internal-Feedback-Token', INTERNAL_FEEDBACK_TOKEN)
            .send({ matchId: 'm1-failed', playerId: '0', captureError: 'private_replay_attachment_failed' })
            .expect(201);
        const item = await request(app.getHttpServer()).get(`/admin-api/feedback/${id}`)
            .set('Authorization', `Bearer ${adminToken}`).expect(200);
        expect(item.body.diagnosticPacket).toMatchObject({
            collectionStatus: 'partial',
            replayability: 'partial',
            missingFields: ['privateReplay'],
            collectionErrors: ['private_replay_attachment_failed'],
        });
    });

    it('私有快照附件成功但未匹配触发命令时仍保留不可重放标记', async () => {
        const { adminToken } = await seedUsers();
        const created = await request(app.getHttpServer()).post('/feedback').send({
            content: '缺少触发命令关联',
            gameName: 'dicethrone',
            clientContext: { matchId: 'm1-trigger-missing', playerId: '0', gameId: 'dicethrone' },
            diagnosticPacket: {
                schemaVersion: 1,
                captureId: 'capture-missing-trigger',
                capturedAt: '2026-11-08T00:00:00.000Z',
                source: 'client-auto',
                collectionStatus: 'partial',
                replayability: 'partial',
                missingFields: ['privateReplay', 'privateReplay.trigger', 'snapshots.privateStateRedacted'],
                collectionErrors: ['private_replay_prepare_failed'],
            },
        }).expect(201);
        const id = created.body._id as string;
        await request(app.getHttpServer()).post(`/internal/feedback/${id}/private-replay`)
            .set('X-Internal-Feedback-Token', INTERNAL_FEEDBACK_TOKEN)
            .send({
                matchId: 'm1-trigger-missing',
                playerId: '0',
                privateReplay: 'snapshot-only',
                privateReplayTriggerCaptured: false,
            })
            .expect(201);

        const item = await request(app.getHttpServer()).get(`/admin-api/feedback/${id}`)
            .set('Authorization', `Bearer ${adminToken}`).expect(200);
        expect(item.body.diagnosticPacket).toMatchObject({
            collectionStatus: 'partial',
            replayability: 'partial',
            missingFields: ['privateReplay.trigger'],
        });
        expect(item.body.diagnosticPacket.collectionErrors ?? []).toEqual([]);
    });

    it('未登录可以匿名提交反馈', async () => {
        const res = await request(app.getHttpServer())
            .post('/feedback')
            .send({ content: '匿名反馈内容' })
            .expect(201);

        expect(res.body.content).toBe('匿名反馈内容');
        expect(res.body.userId).toBeUndefined();
    });

    it('失效登录态不会阻断匿名反馈提交', async () => {
        const res = await request(app.getHttpServer())
            .post('/feedback')
            .set('Authorization', 'Bearer expired-or-invalid-token')
            .send({ content: '失效登录态下仍可反馈' })
            .expect(201);

        expect(res.body.content).toBe('失效登录态下仍可反馈');
        expect(res.body.userId).toBeUndefined();
        expect(res.body.rewardPoints).toBe(0);
    });

    it('运行时守卫自动反馈允许保留受控 source 与 autoReportKind', async () => {
        const res = await request(app.getHttpServer())
            .post('/feedback')
            .send({
                content: '[auto][smashup-runtime-guard] 发现空数组合同破坏',
                source: 'client-runtime-guard',
                autoReportKind: 'smashup-runtime-state-normalized',
                type: 'bug',
                severity: 'high',
                gameName: 'smashup',
                clientContext: {
                    gameId: 'smashup',
                    matchId: 'match-1',
                    playerId: '0',
                },
                errorContext: {
                    name: 'SmashUpRuntimeStateNormalized',
                    source: 'smashup.runtime_state_guard',
                },
            })
            .expect(201);

        expect(res.body.reporterType).toBe('system');
        expect(res.body.source).toBe('client-runtime-guard');
        expect(res.body.autoReportKind).toBeUndefined();
        expect(res.body.content).toBeUndefined();
        expect(res.body.clientContext?.matchId).toBeUndefined();
        expect(res.body.clientContext?.playerId).toBeUndefined();
        expect(JSON.stringify(res.body)).not.toContain('match-1');
    });

    it('全局客户端错误自动反馈来源也允许透传', async () => {
        const res = await request(app.getHttpServer())
            .post('/feedback')
            .send({
                content: '[auto][window.error] 页面运行时异常',
                source: 'client-window-error',
                autoReportKind: 'window-error',
                type: 'bug',
                severity: 'high',
                gameName: 'client',
                errorContext: {
                    name: 'TypeError',
                    message: 'window boom',
                    source: 'window.error',
                },
            })
            .expect(201);

        expect(res.body.reporterType).toBe('system');
        expect(res.body.source).toBe('client-window-error');
        expect(res.body.autoReportKind).toBeUndefined();
        expect(res.body.content).toBeUndefined();
    });

    it('普通用户自定义未知 source 会被收敛回反馈弹窗来源', async () => {
        const res = await request(app.getHttpServer())
            .post('/feedback')
            .send({
                content: '伪造来源测试',
                source: 'evil-bot',
            })
            .expect(201);

        expect(res.body.source).toBe('feedback-modal');
    });

    it('匿名反馈列表展示真人原文和脱敏系统摘要', async () => {
        const { adminToken, developerToken } = await seedUsers();
        await request(app.getHttpServer())
            .post('/feedback')
            .send({
                content: '匿名用户反馈正文',
                type: 'bug',
                severity: 'low',
                gameName: 'tictactoe',
            })
            .expect(201);
        const createdSystem = await request(app.getHttpServer())
            .post('/internal/feedback/system')
            .set('X-Internal-Feedback-Token', INTERNAL_FEEDBACK_TOKEN)
            .send({
                content: '[system][online-ai-watchdog] active-turn',
                source: 'online-ai-watchdog',
                autoReportKind: 'force-end-turn-failed',
                type: 'bug',
                severity: 'high',
                gameName: 'smashup',
                stateSnapshot: JSON.stringify({ phase: 'offensiveRoll', hiddenOption: 'anonymous-system-option-canary' }),
                errorContext: { source: 'online-ai-watchdog', name: 'TypeError', message: 'pipeline_error:private-value' },
                diagnosticPacket: {
                    schemaVersion: 1,
                    captureId: 'anonymous-replayability-capture-canary',
                    source: 'server',
                    collectionStatus: 'partial',
                    replayability: 'partial',
                    missingFields: ['snapshots.before'],
                },
            })
            .expect(201);

        const listRes = await request(app.getHttpServer())
            .get('/admin-api/feedback?limit=20')
            .expect(200);

        expect(listRes.body.items).toHaveLength(2);
        expect(listRes.body.items[0].reporterType).toBe('system');
        expect(listRes.body.items[0].stateSnapshot).toContain('offensiveRoll');
        expect(listRes.body.items[0].content).toBeUndefined();
        expect(listRes.body.items[0].diagnosticReplayability).toBeUndefined();
        expect(listRes.body.items[0].diagnosticPacket?.replayability).toBeUndefined();
        expect(listRes.body.items).toContainEqual(expect.objectContaining({ content: '匿名用户反馈正文', canManage: false, canUpdateStatus: true }));
        expect(JSON.stringify(listRes.body)).not.toContain('anonymous-system-option-canary');
        expect(JSON.stringify(listRes.body)).not.toContain('anonymous-replayability-capture-canary');
        expect(listRes.body.items[0].canManage).toBe(false);

        const summaryRes = await request(app.getHttpServer())
            .get('/admin-api/feedback?summaryOnly=true&limit=20')
            .expect(200);
        expect(summaryRes.body.items).toHaveLength(2);
        expect(summaryRes.body.items[0].contentPreview).toBe('系统自动诊断');
        expect(summaryRes.body.items[0].diagnosticReplayability).toBeUndefined();

        const publicDetail = await request(app.getHttpServer())
            .get(`/admin-api/feedback/${createdSystem.body._id as string}`)
            .expect(200);
        expect(publicDetail.body.diagnosticReplayability).toBeUndefined();
        expect(publicDetail.body.diagnosticPacket?.replayability).toBeUndefined();

        const adminList = await request(app.getHttpServer())
            .get('/admin-api/feedback?limit=20')
            .set('Authorization', `Bearer ${adminToken}`)
            .expect(200);
        const adminItem = adminList.body.items.find(
            (item: { _id: string }) => item._id === createdSystem.body._id,
        );
        expect(adminItem?.diagnosticReplayability).toBe('partial');
        expect(adminItem?.diagnosticPacket?.replayability).toBe('partial');

        const developerList = await request(app.getHttpServer())
            .get('/admin-api/feedback?limit=20')
            .set('Authorization', `Bearer ${developerToken}`)
            .expect(200);
        const developerItem = developerList.body.items.find(
            (item: { _id: string }) => item._id === createdSystem.body._id,
        );
        expect(developerItem?.diagnosticReplayability).toBe('partial');
        expect(developerItem?.diagnosticPacket?.replayability).toBe('partial');
    });

    it('历史真人反馈在列表、摘要与详情均可读取并处理，旧版自动报告仅公开摘要', async () => {
        const http = request(app.getHttpServer());
        const legacy = await feedbackModel.collection.insertOne({
            content: '早期反馈', status: 'open', contactInfo: 'legacy-contact', createdAt: new Date(),
        });
        const auto = await feedbackModel.collection.insertOne({
            content: '自动报告', status: 'open', source: 'client-window-error', createdAt: new Date(),
        });
        for (const summaryOnly of [true, false]) {
            const list = await http.get('/admin-api/feedback').query({ reporterType: 'user', summaryOnly }).expect(200);
            expect(list.body.total).toBe(1);
            expect(list.body.items[0]).toMatchObject({
                _id: String(legacy.insertedId), reporterType: 'user', canUpdateStatus: true,
                [summaryOnly ? 'contentPreview' : 'content']: '早期反馈',
            });
            expect(list.body.items[0].contactInfo).toBeUndefined();
        }
        const url = '/admin-api/feedback/' + legacy.insertedId;
        await http.patch(url + '/status').send({ status: 'in_progress' }).expect(200);
        expect((await http.get(url).expect(200)).body).toMatchObject({ status: 'in_progress', content: '早期反馈' });
        const autoUrl = '/admin-api/feedback/' + auto.insertedId;
        expect((await http.get(autoUrl).expect(200)).body.content).toBeUndefined();
        await http.patch(autoUrl + '/status').send({ status: 'in_progress' }).expect(404);
    });

    it('历史自动反馈与跨游戏同名记录不会获得本人的删除权限或开发者权限', async () => {
        const { userToken, userId, developerToken } = await seedUsers();
        const http = request(app.getHttpServer());
        const auto = await feedbackModel.collection.insertOne({
            userId: new Types.ObjectId(userId), reporterType: 'user', source: 'online-ai-watchdog',
            gameId: 'qidahen', gameName: 'smashup', content: '仅来源标记的历史诊断', status: 'open',
        });
        const url = '/admin-api/feedback/' + auto.insertedId;
        const item = (await http.get(url).expect(200)).body;
        expect(item.reporterType).toBe('system');
        expect(item.content).toBeUndefined();
        for (const token of [userToken, developerToken]) {
            await http.patch(url + '/status').auth(token, { type: 'bearer' }).send({ status: 'in_progress' }).expect(404);
            await http.delete(url).auth(token, { type: 'bearer' }).expect(200);
            expect(await feedbackModel.exists({ _id: auto.insertedId })).toBeTruthy();
        }
    });

    it('游客可处理平台反馈，只有提交本人能编辑原文', async () => {
        const { userToken, adminToken } = await seedUsers();
        const http = request(app.getHttpServer());
        const created = await http.post('/feedback').auth(userToken, { type: 'bearer' })
            .send({ content: '原始问题', contactInfo: 'secret-contact' }).expect(201);
        const url = '/admin-api/feedback/' + created.body._id;
        await http.patch(url + '/status').send({ status: 'closed' }).expect(400);
        const updated = await http.patch(url + '/status?externalPublic=false')
            .send({ status: 'resolved', resolvedMethod: '已修正' }).expect(200);
        expect(updated.body.contactInfo).toBeUndefined();
        expect((await http.get(url).expect(200)).body).toMatchObject({
            status: 'resolved', resolvedMethod: '已修正', content: '原始问题', canManage: false, canUpdateStatus: true,
        });
        await http.delete(url).expect(401);
        await http.patch(url + '/content').send({ content: '冒用' }).expect(401);
        await http.patch(url + '/content').auth(adminToken, { type: 'bearer' }).send({ content: '冒用' }).expect(404);
        await http.patch(url + '/content').auth(userToken, { type: 'bearer' }).send({ content: '补充问题' }).expect(200);
        expect((await http.get(url).expect(200)).body).toMatchObject({ content: '补充问题', status: 'resolved' });
        await http.patch(url + '/status').send({ status: 'open' }).expect(200);
        expect((await http.get(url).expect(200)).body).toMatchObject({ status: 'open', resolvedMethod: null });
    });

    it('登录用户提交反馈会记录奖励积分并同步到用户资料', async () => {
        const { token, userId } = await registerUser({
            username: 'reward-player',
            email: 'reward-player@example.com',
            code: '345678',
        });

        const createRes = await request(app.getHttpServer())
            .post('/feedback')
            .set('Authorization', `Bearer ${token}`)
            .send({
                content: '登录反馈奖励测试',
                type: 'bug',
                severity: 'medium',
                gameName: 'smashup',
            })
            .expect(201);

        expect(createRes.body.rewardPoints).toBe(1);

        const storedUser = await userModel.findById(userId).lean();
        expect(storedUser?.feedbackPoints).toBe(1);

        const meRes = await request(app.getHttpServer())
            .get('/auth/me')
            .set('Authorization', `Bearer ${token}`)
            .expect(200);

        expect(meRes.body.user.feedbackPoints).toBe(1);
    });

    it('mineOnly=true 只返回当前登录用户自己的反馈', async () => {
        const { userToken: firstUserToken } = await seedUsers();
        const { token: secondUserToken } = await registerUser({
            username: 'other-feedback-owner',
            email: 'other-feedback-owner@example.com',
            code: '778899',
        });

        await request(app.getHttpServer())
            .post('/feedback')
            .set('Authorization', `Bearer ${firstUserToken}`)
            .send({
                content: '我的反馈 A',
                type: 'bug',
                severity: 'medium',
                gameName: 'smashup',
            })
            .expect(201);

        await request(app.getHttpServer())
            .post('/feedback')
            .set('Authorization', `Bearer ${secondUserToken}`)
            .send({
                content: '别人的反馈 B',
                type: 'suggestion',
                severity: 'low',
                gameName: 'tictactoe',
            })
            .expect(201);

        const ownListRes = await request(app.getHttpServer())
            .get('/admin-api/feedback?mineOnly=true&limit=20')
            .set('Authorization', `Bearer ${firstUserToken}`)
            .expect(200);

        expect(ownListRes.body.items).toHaveLength(1);
        expect(ownListRes.body.items[0].content).toBe('我的反馈 A');
    });

    it('普通用户只能删除自己的反馈', async () => {
        const { userToken: firstUserToken } = await seedUsers();
        const { token: secondUserToken } = await registerUser({
            username: 'other-fb-delete',
            email: 'other-fb-delete@example.com',
            code: '889900',
        });

        const ownFeedbackRes = await request(app.getHttpServer())
            .post('/feedback')
            .set('Authorization', `Bearer ${firstUserToken}`)
            .send({
                content: '我要删除自己的反馈',
                type: 'bug',
                severity: 'medium',
                gameName: 'smashup',
            })
            .expect(201);

        const otherFeedbackRes = await request(app.getHttpServer())
            .post('/feedback')
            .set('Authorization', `Bearer ${secondUserToken}`)
            .send({
                content: '别人提交的反馈不能被我删',
                type: 'suggestion',
                severity: 'low',
                gameName: 'tictactoe',
            })
            .expect(201);

        const deleteOwnRes = await request(app.getHttpServer())
            .delete(`/admin-api/feedback/${ownFeedbackRes.body._id as string}`)
            .set('Authorization', `Bearer ${firstUserToken}`)
            .expect(200);

        expect(deleteOwnRes.body.ok).toBe(true);
        expect(await feedbackModel.countDocuments({ _id: ownFeedbackRes.body._id })).toBe(0);

        const deleteOtherRes = await request(app.getHttpServer())
            .delete(`/admin-api/feedback/${otherFeedbackRes.body._id as string}`)
            .set('Authorization', `Bearer ${firstUserToken}`)
            .expect(200);

        expect(deleteOtherRes.body.ok).toBe(false);
        expect(await feedbackModel.countDocuments({ _id: otherFeedbackRes.body._id })).toBe(1);
    });

    it('兼容诊断字段在写入、摘要和详情接口均按白名单投影', async () => {
        const { adminToken, userToken } = await seedUsers();
        const embeddedImage = '![截图](data:image/png;base64,AAAA)';

        const createRes = await request(app.getHttpServer())
            .post('/feedback')
            .set('Authorization', `Bearer ${userToken}`)
            .send({
                content: `卡顿反馈正文 ${embeddedImage} 后续操作说明`,
                type: 'bug',
                severity: 'high',
                gameName: 'smashup',
                actionLog: JSON.stringify([{
                    id: 'action-safe-1',
                    timestamp: 1_791_284_400_000,
                    actorId: '1',
                    kind: 'command',
                    event: { type: 'ATTACK_RESOLVED', payload: { card: 'hidden-card-canary' } },
                    segments: [{ option: 'hidden-option-canary' }],
                }]),
                stateSnapshot: JSON.stringify({
                    gameId: 'smashup',
                    phase: 'feedback',
                    turnNumber: 3,
                    core: { hand: ['hidden-card-canary'] },
                }),
                diagnosticPacket: {
                    schemaVersion: 1,
                    captureId: 'capture-feedback-1',
                    chainId: 'chain-feedback-1',
                    capturedAt: '2026-10-06T10:00:00.000Z',
                    source: 'user',
                    collectionStatus: 'complete',
                    replayability: 'partial',
                    missingFields: ['correlation.roomId', 'snapshots.before'],
                    correlation: {
                        matchId: 'match-lazy-load',
                        requestId: 'feedback-request-1',
                    },
                    snapshots: {
                        at: { gameId: 'smashup', phase: 'feedback' },
                    },
                },
                clientContext: {
                    route: '/play/smashup/match/lazy-load',
                    gameId: 'smashup',
                    appVersion: 'test-build',
                    failedAsset: { path: '/assets/HomeEntry-test.css', observedAt: '2026-10-06T10:00:01.000Z', responseStatus: 404, durationMs: 25, transferSize: 0, encodedBodySize: 0, decodedBodySize: 0, timingResponseStartPresent: false, online: true, privateField: 'secret-asset-canary' },
                    boardPlayers: { count: 2, playerIdPresent: true, playerExists: false, privateField: 'secret-board-canary' },
                    performance: {
                        capturedAt: '2026-10-06T10:00:01.000Z',
                        windowMs: 30_000,
                        frame: {
                            averageFps: 24.5,
                            minFps: 12.1,
                            averageFrameTimeMs: 40.8,
                            maxFrameTimeMs: 82.4,
                            bucketCount: 2,
                        },
                        longTasks: {
                            count: 3,
                            totalDurationMs: 220,
                            maxDurationMs: 120,
                        },
                        network: {
                            connectionRttMs: 160,
                            effectiveType: '3g',
                            downlinkMbps: 1.5,
                            requestCount: 2,
                            averageDurationMs: 480,
                            maxDurationMs: 900,
                            averageTtfbMs: 210,
                            invalidTtfbSampleCount: 1,
                            recentRequests: [{
                                path: '/api/feedback',
                                initiatorType: 'fetch',
                                durationMs: 900,
                                ttfbMs: 210,
                                connectMs: 40,
                            }],
                        },
                    },
                    lastUserAction: {
                        type: 'click',
                        at: '2026-03-14T10:00:00.000Z',
                        target: { tagName: 'button', testId: 'feedback-entry' },
                    },
                },
                errorContext: {
                    name: 'TypeError',
                    message: 'pipeline_error:hidden-option-canary',
                    source: 'react.error_boundary',
                    jsStack: 'TypeError: hidden-option-canary\n    at Feedback.tsx:1:1',
                },
            })
            .expect(201);

        const listRes = await request(app.getHttpServer())
            .get('/admin-api/feedback?summaryOnly=true&limit=20')
            .set('Authorization', `Bearer ${adminToken}`)
            .expect(200);

        expect(listRes.body.items).toHaveLength(1);
        const summaryItem = listRes.body.items[0];
        expect(summaryItem.content).toBeUndefined();
        expect(summaryItem.actionLog).toBeUndefined();
        expect(summaryItem.stateSnapshot).toBeUndefined();
        expect(summaryItem.contentPreview).toBe('卡顿反馈正文 后续操作说明');
        expect(summaryItem.hasEmbeddedImage).toBe(true);
        expect(summaryItem.hasActionLog).toBe(true);
        expect(summaryItem.hasStateSnapshot).toBe(true);
        expect(summaryItem.hasDiagnosticPacket).toBe(true);
        expect(summaryItem.diagnosticReplayability).toBe('partial');
        expect(summaryItem.hasClientContext).toBe(true);
        expect(summaryItem.hasErrorContext).toBe(true);
        expect(summaryItem.clientContext?.route).toBe('/play/:game/match');
        expect(summaryItem.clientContext?.performance?.network?.connectionRttMs).toBe(160);
        expect(summaryItem.clientContext?.performance?.network?.invalidTtfbSampleCount).toBe(1);
        expect(summaryItem.clientContext?.failedAsset).toEqual({ path: '/assets/HomeEntry-test.css', observedAt: '2026-10-06T10:00:01.000Z', responseStatus: 404, durationMs: 25, transferSize: 0, encodedBodySize: 0, decodedBodySize: 0, timingResponseStartPresent: false, online: true });
        expect(summaryItem.clientContext?.boardPlayers).toEqual({ count: 2, playerIdPresent: true, playerExists: false });
        expect(summaryItem.errorContext?.name).toBe('TypeError');
        expect(summaryItem.errorContext?.message).toBe('pipeline_error');
        expect(summaryItem.canManage).toBe(true);

        const detailRes = await request(app.getHttpServer())
            .get(`/admin-api/feedback/${createRes.body._id as string}`)
            .set('Authorization', `Bearer ${adminToken}`)
            .expect(200);

        expect(detailRes.body.content).toContain('data:image/png;base64,AAAA');
        expect(detailRes.body.actionLog).toContain('ATTACK_RESOLVED');
        expect(detailRes.body.actionLog).not.toContain('hidden-card-canary');
        expect(detailRes.body.actionLog).not.toContain('hidden-option-canary');
        expect(JSON.parse(detailRes.body.stateSnapshot || '{}').phase).toBe('feedback');
        expect(detailRes.body.stateSnapshot).not.toContain('hidden-card-canary');
        expect(detailRes.body.diagnosticPacket.captureId).toBe('capture-feedback-1');
        expect(detailRes.body.diagnosticPacket.missingFields).toContain('snapshots.before');
        expect(detailRes.body.clientContext?.route).toBe('/play/:game/match');
        expect(detailRes.body.clientContext?.failedAsset?.responseStatus).toBe(404);
        expect(JSON.stringify(detailRes.body)).not.toContain('secret-asset-canary');
        expect(JSON.stringify(detailRes.body)).not.toContain('secret-board-canary');
        expect(detailRes.body.clientContext?.lastUserAction?.target).toBeUndefined();
        expect(detailRes.body.clientContext?.performance?.frame?.minFps).toBe(12.1);
        expect(detailRes.body.clientContext?.performance?.network?.invalidTtfbSampleCount).toBe(1);
        expect(detailRes.body.errorContext?.message).toBe('pipeline_error');
        expect(detailRes.body.errorContext?.jsStack).toBeUndefined();
        expect(detailRes.body.canManage).toBe(true);

        const replayabilityRes = await request(app.getHttpServer())
            .get('/admin-api/feedback?summaryOnly=true&replayability=partial')
            .set('Authorization', 'Bearer ' + adminToken)
            .expect(200);
        expect(replayabilityRes.body.items).toHaveLength(1);
    });

    it('历史原始 USER 与 SYSTEM 反馈按匿名、本人、他人、开发者和管理员权限隔离', async () => {
        const { adminToken, developerToken, userToken, userId } = await seedUsers();
        const { token: otherUserToken } = await registerUser({
            username: 'player-feedback-2',
            email: 'player-feedback-2@example.com',
            code: '778899',
        });
        const userFeedbackId = new Types.ObjectId();
        const systemFeedbackId = new Types.ObjectId();
        const ownerObjectId = new Types.ObjectId(userId);
        const privateReplay = Buffer.from('admin-only-private-replay-canary').toString('base64');
        const userCanaries = [
            'historical-user-content-canary', 'historical-contact-canary',
            'historical-config-current-canary', 'historical-config-suggested-canary',
            'historical-user-card-canary', 'historical-user-option-canary',
            'historical-user-stack-canary',
        ];
        const systemCanaries = [
            'historical-system-content-canary', 'historical-system-contact-canary',
            'historical-system-config-canary', 'historical-system-card-canary',
            'historical-system-option-canary', 'historical-system-stack-canary',
            'historical-system-route-canary', 'historical-system-dom-canary',
            'historical-system-match-id-canary', 'historical-system-player-id-canary',
            'historical-system-capture-id-canary', 'historical-system-room-id-canary',
            'historical-system-request-id-canary', 'historical-system-interaction-id-canary',
            'historical-system-actor-id-canary', 'historical-system-response-window-id-canary',
            'historical-system-chain-id-canary', 'historical-system-resolution-frame-id-canary',
            'historical-system-command-id-canary', 'historical-system-hidden-faction-canary',
            'historical-system-player-map-canary', 'historical-system-hidden-hand-canary',
        ];
        const timestamp = new Date('2026-11-05T00:00:00.000Z');
        const legacyActionLog = (card: string, option: string, id: string, actorId = '0') => JSON.stringify([{
            id,
            timestamp: 42,
            actorId,
            kind: 'attack',
            event: { type: 'ATTACK_RESOLVED', payload: { card, option } },
            segments: [{ target: card }],
        }]);
        const legacySnapshot = (card: string, option: string, interactionId?: string, playerId = '0') => JSON.stringify({
            sys: {
                phase: 'offensiveRoll',
                turnNumber: 4,
                revision: 23,
                decisionEpoch: 24,
                interaction: {
                    isBlocked: true,
                    current: { id: interactionId, playerId, type: 'choice', data: { options: [option] } },
                },
            },
            core: {
                turnPhase: 'attack',
                hand: [card, 'historical-system-hidden-hand-canary'],
                selectedFactions: { 'historical-system-player-map-canary': 'historical-system-hidden-faction-canary' },
                factionSelection: {
                    takenFactions: ['historical-system-hidden-faction-canary'],
                    playerSelections: { 'historical-system-player-map-canary': ['historical-system-hidden-faction-canary'] },
                },
            },
            blockerFingerprint: option,
        });
        const configProposal = (gameId: string, value: string) => ({
            gameId,
            configVersion: 'legacy-v1',
            objectId: 'historical-object-canary',
            objectDisplayName: 'Historical object',
            objectType: 'card',
            fieldPath: 'damage',
            fieldDisplayName: 'Damage',
            currentValue: value,
            suggestedValue: value,
            evidence: 'historical-evidence-canary',
            sourceContext: { route: '/config/private-canary', objectContext: 'historical-object-context-canary' },
        });
        await feedbackModel.collection.insertMany([
            {
                _id: userFeedbackId,
                content: userCanaries[0],
                type: 'bug',
                severity: 'high',
                status: 'open',
                source: 'feedback-modal',
                reporterType: 'user',
                userId: ownerObjectId,
                gameName: 'smashup',
                gameId: 'smashup',
                contactInfo: userCanaries[1],
                configProposal: configProposal('smashup', userCanaries[2]),
                actionLog: legacyActionLog(userCanaries[4], userCanaries[5], 'historical-user-action-canary'),
                stateSnapshot: legacySnapshot(userCanaries[4], userCanaries[5]),
                errorContext: { source: 'historical-user-source-canary', name: 'TypeError', message: 'pipeline_error', stack: userCanaries[6] },
                privateReplay,
                createdAt: timestamp,
                updatedAt: timestamp,
            },
            {
                _id: systemFeedbackId,
                content: systemCanaries[0],
                type: 'bug',
                severity: 'high',
                status: 'open',
                source: 'client-window-error',
                reporterType: 'system',
                userId: ownerObjectId,
                gameName: 'qidahen',
                gameId: 'qidahen',
                contactInfo: systemCanaries[1],
                configProposal: configProposal('qidahen', systemCanaries[2]),
                actionLog: legacyActionLog(systemCanaries[3], systemCanaries[4], 'historical-system-action-canary', systemCanaries[14]),
                stateSnapshot: legacySnapshot(systemCanaries[3], systemCanaries[4], systemCanaries[13], systemCanaries[9]),
                errorContext: {
                    source: 'historical-system-source-canary',
                    name: 'historical-system-name-canary',
                    message: 'historical-system-message-canary',
                    stack: systemCanaries[5],
                    jsStack: 'historical-system-js-stack-canary',
                    componentStack: 'historical-system-component-stack-canary',
                },
                clientContext: {
                    route: '/play/qidahen/match/historical-system-route-canary',
                    gameId: 'qidahen',
                    matchId: systemCanaries[8],
                    playerId: systemCanaries[9],
                    lastUserAction: { type: 'click', at: '2026-11-05T00:00:00.000Z', target: { testId: systemCanaries[7] } },
                },
                diagnosticPacket: {
                    schemaVersion: 1,
                    captureId: systemCanaries[10],
                    chainId: systemCanaries[16],
                    source: 'client-auto',
                    collectionStatus: 'complete',
                    replayability: 'partial',
                    missingFields: ['legacy-packet-missing-field-canary', 'snapshots.before'],
                    correlation: {
                        matchId: systemCanaries[8],
                        roomId: systemCanaries[11],
                        requestId: systemCanaries[12],
                        stateId: 41,
                        stateRevision: 42,
                        decisionEpoch: 43,
                    },
                    lastCommand: {
                        commandId: 'historical-system-command-id-canary',
                        commandType: 'ADVANCE_PHASE',
                        playerId: systemCanaries[9],
                        stateId: 41,
                        randomCursor: 22,
                    },
                    commandTraceTail: [{
                        commandId: 'historical-system-command-id-canary',
                        commandType: 'ADVANCE_PHASE',
                        playerId: systemCanaries[9],
                        stateId: 41,
                        randomCursor: 22,
                    }],
                    snapshots: { at: {
                        sys: { phase: 'offensiveRoll', turnNumber: 4, revision: 42, decisionEpoch: 43 },
                        core: {
                            hand: [systemCanaries[3], 'historical-system-hidden-hand-canary'],
                            selectedFactions: { 'historical-system-player-map-canary': 'historical-system-hidden-faction-canary' },
                            factionSelection: {
                                takenFactions: ['historical-system-hidden-faction-canary'],
                                playerSelections: { 'historical-system-player-map-canary': ['historical-system-hidden-faction-canary'] },
                            },
                        },
                    } },
                    interaction: {
                        id: systemCanaries[13],
                        playerId: systemCanaries[9],
                        resolutionFrameId: systemCanaries[17],
                        kind: 'choice',
                        options: [systemCanaries[4]],
                    },
                    responseWindow: {
                        id: systemCanaries[15],
                        pendingInteractionId: systemCanaries[13],
                        responderQueue: [systemCanaries[9]],
                    },
                    currentPlayerId: systemCanaries[9],
                },
                incidentKey: 'historical-system-incident-key-canary',
                latestIncidentKey: 'historical-system-latest-incident-key-canary',
                aggregationKey: 'historical-system-aggregation-key-canary',
                aggregationActiveKey: 'historical-system-aggregation-active-key-canary',
                privateReplay,
                createdAt: timestamp,
                updatedAt: timestamp,
            },
        ]);

        const [anonymousList, anonymousSummary, anonymousSystemDetail] = await Promise.all([
            request(app.getHttpServer()).get('/admin-api/feedback?status=open&limit=20').expect(200),
            request(app.getHttpServer()).get('/admin-api/feedback?summaryOnly=true&status=open&limit=20').expect(200),
            request(app.getHttpServer()).get('/admin-api/feedback/' + systemFeedbackId.toString()).expect(200),
        ]);
        expect(anonymousList.body.items).toHaveLength(2);
        expect(anonymousList.body.items.find((row: Feedback) => row.reporterType === 'system').content).toBeUndefined();
        expect(anonymousSummary.body.items).toHaveLength(2);
        expect(anonymousSummary.body.items).toContainEqual(expect.objectContaining({contentPreview: '系统自动诊断', reporterType: 'system'}));
        expect(anonymousSystemDetail.body.reporterType).toBe('system');
        expect(anonymousSystemDetail.body.content).toBeUndefined();
        expect(anonymousSystemDetail.body.diagnosticPacket).not.toHaveProperty('source');
        expect(anonymousSystemDetail.body.diagnosticPacket).not.toHaveProperty('collectionStatus');
        expect(anonymousSystemDetail.body.diagnosticPacket).not.toHaveProperty('replayability');
        expect(anonymousSystemDetail.body.diagnosticPacket.missingFields).toEqual(['snapshots.before']);
        const publicUser = await request(app.getHttpServer()).get('/admin-api/feedback/' + userFeedbackId).expect(200);
        expect(publicUser.body).toMatchObject({content: userCanaries[0], canManage: false, canUpdateStatus: true});
        const anonymousJson = JSON.stringify([anonymousList.body, anonymousSummary.body, anonymousSystemDetail.body]);
        for (const canary of [
            ...userCanaries.slice(1),
            ...systemCanaries,
            'historical-system-action-canary',
            'historical-system-incident-key-canary',
            'historical-system-latest-incident-key-canary',
            'historical-system-aggregation-key-canary',
            'historical-system-aggregation-active-key-canary',
            'legacy-packet-missing-field-canary',
        ]) {
            expect(anonymousJson).not.toContain(canary);
        }
        for (const key of ['incidentKey', 'latestIncidentKey', 'aggregationKey', 'aggregationActiveKey']) {
            expect(anonymousSystemDetail.body).not.toHaveProperty(key);
        }
        expect(anonymousJson).toContain('offensiveRoll');
        expect(anonymousJson).toContain('ATTACK_RESOLVED');
        expect(anonymousJson).toContain('hasErrorContext');

        const ownerList = await request(app.getHttpServer())
            .get('/admin-api/feedback?limit=20')
            .set('Authorization', 'Bearer ' + userToken)
            .expect(200);
        expect(ownerList.body.items).toHaveLength(1);
        expect(ownerList.body.items[0]._id).toBe(userFeedbackId.toString());
        const ownerMineList = await request(app.getHttpServer())
            .get('/admin-api/feedback?mineOnly=true&limit=20')
            .set('Authorization', 'Bearer ' + userToken)
            .expect(200);
        expect(ownerMineList.body.items).toHaveLength(1);
        expect(ownerMineList.body.items[0]._id).toBe(userFeedbackId.toString());
        await request(app.getHttpServer())
            .get('/admin-api/feedback/' + systemFeedbackId.toString())
            .set('Authorization', 'Bearer ' + userToken)
            .expect(404);
        await request(app.getHttpServer())
            .patch('/admin-api/feedback/' + systemFeedbackId.toString() + '/status')
            .set('Authorization', 'Bearer ' + userToken)
            .send({ status: 'in_progress' })
            .expect(404);
        const deniedSystemDelete = await request(app.getHttpServer())
            .delete('/admin-api/feedback/' + systemFeedbackId.toString())
            .set('Authorization', 'Bearer ' + userToken)
            .expect(200);
        expect(deniedSystemDelete.body.ok).toBe(false);
        expect(await feedbackModel.exists({ _id: systemFeedbackId })).toBeTruthy();
        const ownerDetail = await request(app.getHttpServer())
            .get('/admin-api/feedback/' + userFeedbackId.toString())
            .set('Authorization', 'Bearer ' + userToken)
            .expect(200);
        expect(ownerDetail.body.content).toBe(userCanaries[0]);
        expect(ownerDetail.body.configProposal.suggestedValue).toBe(userCanaries[2]);
        expect(ownerDetail.body.contactInfo).toBeUndefined();
        expect(ownerDetail.body.userId).toBeUndefined();
        expect(JSON.stringify(ownerDetail.body)).not.toContain('player-feedback@example.com');
        const ownerStatusUpdate = await request(app.getHttpServer())
            .patch('/admin-api/feedback/' + userFeedbackId.toString() + '/status')
            .set('Authorization', 'Bearer ' + userToken)
            .send({ status: 'resolved', resolvedMethod: '本人确认并记录解决方式' })
            .expect(200);
        expect(ownerStatusUpdate.body.status).toBe('resolved');
        expect(ownerStatusUpdate.body.contactInfo).toBeUndefined();
        expect(ownerStatusUpdate.body.userId).toBeUndefined();
        expect(JSON.stringify(ownerStatusUpdate.body)).not.toContain('historical-user-action-canary');
        expect(JSON.stringify(ownerStatusUpdate.body)).not.toContain('historical-user-stack-canary');

        const otherList = await request(app.getHttpServer())
            .get('/admin-api/feedback?limit=20')
            .set('Authorization', 'Bearer ' + otherUserToken)
            .expect(200);
        expect(otherList.body.items).toHaveLength(1);
        await request(app.getHttpServer())
            .get('/admin-api/feedback/' + userFeedbackId.toString())
            .set('Authorization', 'Bearer ' + otherUserToken)
            .expect(200);

        const developerList = await request(app.getHttpServer())
            .get('/admin-api/feedback?limit=20')
            .set('Authorization', 'Bearer ' + developerToken)
            .expect(200);
        expect(developerList.body.items).toHaveLength(1);
        expect(developerList.body.items[0]._id).toBe(userFeedbackId.toString());
        const developerDetail = await request(app.getHttpServer())
            .get('/admin-api/feedback/' + userFeedbackId.toString())
            .set('Authorization', 'Bearer ' + developerToken)
            .expect(200);
        expect(developerDetail.body.configProposal.currentValue).toBe(userCanaries[2]);
        expect(developerDetail.body.contactInfo).toBeUndefined();
        expect(developerDetail.body.userId).toBeUndefined();
        expect(JSON.stringify(developerDetail.body)).not.toContain('player-feedback@example.com');
        await request(app.getHttpServer())
            .get('/admin-api/feedback/' + systemFeedbackId.toString())
            .set('Authorization', 'Bearer ' + developerToken)
            .expect(404);

        const adminList = await request(app.getHttpServer())
            .get('/admin-api/feedback?limit=20')
            .set('Authorization', 'Bearer ' + adminToken)
            .expect(200);
        expect(adminList.body.items).toHaveLength(2);
        const adminUserDetail = await request(app.getHttpServer())
            .get('/admin-api/feedback/' + userFeedbackId.toString())
            .set('Authorization', 'Bearer ' + adminToken)
            .expect(200);
        expect(adminUserDetail.body.contactInfo).toBe(userCanaries[1]);
        expect(adminUserDetail.body.configProposal.suggestedValue).toBe(userCanaries[2]);
        expect(adminUserDetail.body.userId).toBeUndefined();
        expect(JSON.stringify(adminUserDetail.body)).not.toContain('player-feedback@example.com');
        await request(app.getHttpServer())
            .get('/admin-api/feedback/' + systemFeedbackId.toString() + '/private-replay')
            .expect(401);
        const privateReplayResponse = await request(app.getHttpServer())
            .get('/admin-api/feedback/' + userFeedbackId.toString() + '/private-replay')
            .set('Authorization', 'Bearer ' + adminToken)
            .expect(200);
        expect(privateReplayResponse.body.privateReplay).toBe(privateReplay);
    });
    it('客户端异常只保留正式构建资源指纹和行列，写入与读取均不保留原始 URL 或堆栈', async () => {
        const { adminToken } = await seedUsers();
        const response = await request(app.getHttpServer())
            .post('/internal/feedback/system')
            .set('X-Internal-Feedback-Token', INTERNAL_FEEDBACK_TOKEN)
            .send({
                content: '[auto][window.error] error', source: 'client-window-error', type: 'bug', severity: 'high',
                errorContext: { name: 'Error', causeName: 'TypeError', causeSource: 'http://8.148.71.102/assets/inner-XyZ98765.js:42:67', source: 'https://easyboardgame.top/assets/index-AbCd1234.js:12:345', stack: 'private-stack-canary' },
            }).expect(201);
        expect(response.body.errorContext.location).toEqual({ bundle: 'AbCd1234', line: 12, column: 345 });
        expect(response.body.errorContext.causeName).toBe('TypeError');
        expect(response.body.errorContext.causeLocation).toEqual({ bundle: 'XyZ98765', line: 42, column: 67 });
        const stored = await feedbackModel.findById(response.body._id).lean();
        expect(JSON.stringify(stored)).not.toContain('private-stack-canary');
        expect(JSON.stringify(stored)).not.toContain('easyboardgame.top/assets');
        expect(JSON.stringify(stored)).not.toContain('8.148.71.102');
        const detail = await request(app.getHttpServer())
            .get('/admin-api/feedback/' + response.body._id)
            .set('Authorization', 'Bearer ' + adminToken).expect(200);
        expect(detail.body.errorContext.location).toEqual({ bundle: 'AbCd1234', line: 12, column: 345 });
        expect(detail.body.errorContext.causeName).toBe('TypeError');
        expect(detail.body.errorContext.causeLocation).toEqual({ bundle: 'XyZ98765', line: 42, column: 67 });
        const list = await request(app.getHttpServer())
            .get('/admin-api/feedback?limit=20')
            .set('Authorization', 'Bearer ' + adminToken).expect(200);
        expect(list.body.items.find((item: { _id: string }) => item._id === response.body._id).errorContext.location)
            .toEqual({ bundle: 'AbCd1234', line: 12, column: 345 });
        expect(list.body.items.find((item: { _id: string }) => item._id === response.body._id).errorContext.causeName)
            .toBe('TypeError');
        expect(list.body.items.find((item: { _id: string }) => item._id === response.body._id).errorContext.causeLocation)
            .toEqual({ bundle: 'XyZ98765', line: 42, column: 67 });
    });

    it('普通反馈和系统反馈写入时都把兼容诊断字段投影为安全摘要', async () => {
        const { userToken } = await seedUsers();
        const canary = 'write-path-private-option-canary';
        const payload = {
            actionLog: JSON.stringify([{ id: canary, kind: 'attack', event: { type: 'ATTACK_RESOLVED', payload: { option: canary } } }]),
            stateSnapshot: JSON.stringify({ phase: 'defensiveRoll', hidden: { option: canary } }),
            clientContext: { route: `/play/dicethrone/match/${canary}`, gameId: 'dicethrone', activeElement: { testId: canary } },
            errorContext: { name: canary, causeName: canary, causeSource: canary, source: canary, message: canary, stack: canary, jsStack: canary },
        };
        const userResponse = await request(app.getHttpServer())
            .post('/feedback')
            .set('Authorization', `Bearer ${userToken}`)
            .send({ content: '普通反馈', type: 'bug', severity: 'medium', ...payload })
            .expect(201);
        const systemResponse = await request(app.getHttpServer())
            .post('/internal/feedback/system')
            .set('X-Internal-Feedback-Token', INTERNAL_FEEDBACK_TOKEN)
            .send({
                content: '系统反馈', source: 'client-window-error', type: 'bug', severity: 'high', ...payload,
                privateReplay: Buffer.from('non-aggregate-private-replay-canary').toString('base64'),
            })
            .expect(201);

        for (const response of [userResponse, systemResponse]) {
            const serialized = JSON.stringify(response.body);
            expect(serialized).not.toContain(canary);
            expect(response.body.actionLog).toContain('ATTACK_RESOLVED');
            expect(response.body.stateSnapshot).toContain('defensiveRoll');
            expect(response.body.clientContext?.route).toBe('/play/:game/match');
            expect(response.body.errorContext).toBeUndefined();
        }
        expect(systemResponse.body.privateReplay).toBeUndefined();
        expect(systemResponse.body.diagnosticCaptureIds).toBeUndefined();
        expect(systemResponse.body.userId).toBeUndefined();
        expect(JSON.stringify(systemResponse.body)).not.toContain('non-aggregate-private-replay-canary');
        const stored = await feedbackModel.find({ _id: { $in: [userResponse.body._id, systemResponse.body._id] } }).lean();
        expect(JSON.stringify(stored)).not.toContain(canary);
    });

    it('普通反馈保留原始原因的安全位置', async () => {
        const { userToken } = await seedUsers();
        const response = await request(app.getHttpServer())
            .post('/feedback')
            .set('Authorization', `Bearer ${userToken}`)
            .send({ content: '页面出错了', type: 'bug', severity: 'medium', errorContext: {
                name: 'Error', causeName: 'TypeError', causeSource: 'https://easyboardgame.top/assets/Board-AbCd1234.js:12:5',
            } })
            .expect(201);
        expect(response.body.errorContext).toMatchObject({ causeName: 'TypeError', causeLocation: { bundle: 'AbCd1234', line: 12, column: 5 } });
        expect(JSON.stringify(await feedbackModel.findById(response.body._id).lean())).not.toContain('easyboardgame.top/assets');
    });

    it('普通用户反馈关闭时不填写关闭理由会返回 400', async () => {
        const { userToken } = await seedUsers();

        const createRes = await request(app.getHttpServer())
            .post('/feedback')
            .set('Authorization', `Bearer ${userToken}`)
            .send({
                content: '需要关闭理由的普通反馈',
                type: 'bug',
                severity: 'medium',
                gameName: 'smashup',
            })
            .expect(201);

        const closeRes = await request(app.getHttpServer())
            .patch(`/admin-api/feedback/${createRes.body._id as string}/status`)
            .set('Authorization', `Bearer ${userToken}`)
            .send({ status: 'closed' })
            .expect(400);

        expect(String(closeRes.body.error ?? closeRes.body.message ?? '')).toContain('关闭理由不能为空');
    });

    it('系统反馈关闭时允许不填写关闭理由', async () => {
        const { adminToken } = await seedUsers();

        const createRes = await request(app.getHttpServer())
            .post('/internal/feedback/system')
            .set('X-Internal-Feedback-Token', INTERNAL_FEEDBACK_TOKEN)
            .send({
                content: '[system][online-ai-watchdog] 自动反馈关闭无需理由',
                source: 'online-ai-watchdog',
                type: 'bug',
                severity: 'high',
                gameName: 'dicethrone',
                clientContext: {
                    gameId: 'dicethrone',
                    route: 'server-watchdog',
                    mode: 'online',
                },
                errorContext: {
                    source: 'online-ai-watchdog',
                    name: 'auto-close-no-reason',
                    message: 'auto-close-no-reason',
                },
            })
            .expect(201);

        const closeRes = await request(app.getHttpServer())
            .patch(`/admin-api/feedback/${createRes.body._id as string}/status`)
            .set('Authorization', `Bearer ${adminToken}`)
            .send({ status: 'closed' })
            .expect(200);

        expect(closeRes.body.status).toBe('closed');
    });

    it('标记为已解决时不填写解决方式会返回 400', async () => {
        const { userToken } = await seedUsers();

        const createRes = await request(app.getHttpServer())
            .post('/feedback')
            .set('Authorization', `Bearer ${userToken}`)
            .send({
                content: '需要填写解决方式的反馈',
                type: 'bug',
                severity: 'medium',
                gameName: 'smashup',
            })
            .expect(201);

        const resolveRes = await request(app.getHttpServer())
            .patch(`/admin-api/feedback/${createRes.body._id as string}/status`)
            .set('Authorization', `Bearer ${userToken}`)
            .send({ status: 'resolved' })
            .expect(400);

        expect(String(resolveRes.body.error ?? resolveRes.body.message ?? '')).toContain('解决方式不能为空');
    });

    it('标记为已解决时会保存解决方式', async () => {
        const { userToken } = await seedUsers();

        const createRes = await request(app.getHttpServer())
            .post('/feedback')
            .set('Authorization', `Bearer ${userToken}`)
            .send({
                content: '需要记录解决方式的反馈',
                type: 'bug',
                severity: 'medium',
                gameName: 'smashup',
            })
            .expect(201);

        const resolveRes = await request(app.getHttpServer())
            .patch(`/admin-api/feedback/${createRes.body._id as string}/status`)
            .set('Authorization', `Bearer ${userToken}`)
            .send({ status: 'resolved', resolvedMethod: '补充判定分支并增加回归测试' })
            .expect(200);

        expect(resolveRes.body.status).toBe('resolved');
        expect(resolveRes.body.resolvedMethod).toBe('补充判定分支并增加回归测试');
    });

    it('internal feedback 需要 token 且可创建系统反馈', async () => {
        const payload = {
            content: 'system feedback',
            source: 'online-ai-watchdog',
            type: 'bug',
            severity: 'high',
            status: 'resolved',
        };

        await request(app.getHttpServer())
            .post('/internal/feedback/system')
            .send(payload)
            .expect(401);

        await request(app.getHttpServer())
            .post('/internal/feedback/system')
            .set('X-Internal-Feedback-Token', 'wrong-token')
            .send(payload)
            .expect(403);

        const okRes = await request(app.getHttpServer())
            .post('/internal/feedback/system')
            .set('X-Internal-Feedback-Token', INTERNAL_FEEDBACK_TOKEN)
            .send(payload)
            .expect(201);

        expect(okRes.body.reporterType).toBe('system');
        expect(okRes.body.source).toBe('online-ai-watchdog');
        expect(okRes.body.status).toBe('resolved');
        expect(okRes.body.resolvedMethod).toBe('系统已自动恢复这次在线 AI 步骤，对局已继续运行。');
    });

    it('online-ai-watchdog 相同根因的系统反馈应聚合到同一条记录并累计次数', async () => {
        const payloadA = {
            content: '[system][online-ai-watchdog] force-end-turn-success active-turn:follow-up-advance:steps=1',
            source: 'online-ai-watchdog',
            type: 'bug',
            severity: 'medium',
            status: 'resolved',
            autoReportKind: 'force-end-turn-success',
            incidentKey: 'tracker-a',
            gameName: 'dicethrone',
            clientContext: {
                gameId: 'dicethrone',
                route: 'server-watchdog',
                mode: 'online',
            },
            errorContext: {
                source: 'online-ai-watchdog',
                name: 'force-end-turn-success',
                message: 'active-turn:follow-up-advance:steps=1',
            },
        };
        const payloadB = {
            ...payloadA,
            content: '[system][online-ai-watchdog] force-end-turn-success active-turn:follow-up-advance:steps=3',
            incidentKey: 'tracker-b',
            errorContext: {
                ...payloadA.errorContext,
                message: 'active-turn:follow-up-advance:steps=3',
            },
        };

        const first = await request(app.getHttpServer())
            .post('/internal/feedback/system')
            .set('X-Internal-Feedback-Token', INTERNAL_FEEDBACK_TOKEN)
            .send(payloadA)
            .expect(201);

        const second = await request(app.getHttpServer())
            .post('/internal/feedback/system')
            .set('X-Internal-Feedback-Token', INTERNAL_FEEDBACK_TOKEN)
            .send(payloadB)
            .expect(201);

        expect(second.body._id).toBe(first.body._id);
        expect(second.body.incidentKey).toContain('system-feedback:online-ai-watchdog:dicethrone:server-watchdog:online:force-end-turn:active-turn:follow-up-advance');
        expect(second.body.latestIncidentKey).toBe('tracker-b');
        expect(second.body.occurrenceCount).toBe(2);
        expect(second.body.status).toBe('resolved');
        expect(second.body.resolvedMethod).toBe('系统已自动推进停滞的 AI 座位，让对局继续进行。');

        const docs = await feedbackModel.find({ source: 'online-ai-watchdog' }).lean();
        expect(docs).toHaveLength(1);
        expect(docs[0].occurrenceCount).toBe(2);
        expect(docs[0].latestIncidentKey).toBe('tracker-b');
        expect(docs[0].resolvedMethod).toBe('系统已自动推进停滞的 AI 座位，让对局继续进行。');
    });

    it('CPU 告警跨聚合窗口仍保留未解决状态，且旧告警可独立处理', async () => {
        const { adminToken } = await seedUsers();
        const payload = {
            content: '[system][infra-cpu-watch] game-server CPU sustained high',
            source: 'infra-cpu-watch', type: 'bug', severity: 'high', status: 'open',
            autoReportKind: 'cpu-sustained-high', incidentKey: 'cpu-window-a', gameName: 'infra',
            clientContext: { gameId: 'infra', route: 'host-cpu-watch', mode: 'production' },
            errorContext: { source: 'infra-cpu-watch', name: 'cpu-sustained-high', message: 'sustained_high_cpu' },
        };
        const first = await request(app.getHttpServer()).post('/internal/feedback/system')
            .set('X-Internal-Feedback-Token', INTERNAL_FEEDBACK_TOKEN).send(payload).expect(201);
        const old = new Date(Date.now() - WATCHDOG_AGGREGATION_WINDOW_MS - 1000);
        await feedbackModel.findByIdAndUpdate(first.body._id, { firstOccurredAt: old, lastOccurredAt: old });
        const second = await request(app.getHttpServer()).post('/internal/feedback/system')
            .set('X-Internal-Feedback-Token', INTERNAL_FEEDBACK_TOKEN)
            .send({ ...payload, incidentKey: 'cpu-window-b' }).expect(201);
        expect(second.body._id).not.toBe(first.body._id);
        const previous = await feedbackModel.findById(first.body._id).lean();
        expect(previous?.status).toBe('open');
        expect(previous?.aggregationActiveKey).toBeUndefined();

        await request(app.getHttpServer()).patch(`/admin-api/feedback/${first.body._id}/status`)
            .set('Authorization', `Bearer ${adminToken}`)
            .send({ status: 'resolved', resolvedMethod: '已完成旧 CPU 告警的定位和验证' }).expect(200);
        const previousAfter = await feedbackModel.findById(first.body._id).lean();
        const current = await feedbackModel.findById(second.body._id).lean();
        expect(previousAfter?.status).toBe('resolved');
        expect(previousAfter?.aggregationActiveKey).toBeUndefined();
        expect(current?.status).toBe('open');
        expect(current?.aggregationActiveKey).toBeTruthy();
        await request(app.getHttpServer()).patch(`/admin-api/feedback/${first.body._id}/status`)
            .set('Authorization', `Bearer ${adminToken}`)
            .send({ status: 'closed', closedReason: '归档测试' }).expect(200);
        await request(app.getHttpServer()).patch(`/admin-api/feedback/${first.body._id}/status`)
            .set('Authorization', `Bearer ${adminToken}`).send({ status: 'open' }).expect(200);
        const reopened = await feedbackModel.findById(first.body._id).lean();
        expect(reopened?.status).toBe('open');
        expect(reopened?.aggregationActiveKey).toBeUndefined();
        const third = await request(app.getHttpServer()).post('/internal/feedback/system')
            .set('X-Internal-Feedback-Token', INTERNAL_FEEDBACK_TOKEN)
            .send({ ...payload, incidentKey: 'cpu-window-c' }).expect(201);
        expect(third.body._id).toBe(second.body._id);
        expect(third.body.occurrenceCount).toBe(2);
    });

    it('已解决的 CPU 告警再次发生时新开未解决记录，重发旧现场仍保持幂等', async () => {
        const { adminToken } = await seedUsers();
        const payload = {
            content: '[system][infra-cpu-watch] game-server CPU sustained high',
            source: 'infra-cpu-watch', type: 'bug', severity: 'high', status: 'open',
            autoReportKind: 'cpu-sustained-high', incidentKey: 'same-host', gameName: 'infra',
            clientContext: { gameId: 'infra', route: 'host-cpu-watch', mode: 'production' },
            errorContext: { source: 'infra-cpu-watch', name: 'cpu-sustained-high', message: 'sustained_high_cpu' },
            diagnosticPacket: { schemaVersion: 1, captureId: 'cpu-incident-a', source: 'server', capturedAt: '2026-11-15T00:00:00.000Z', collectionStatus: 'partial', replayability: 'unreplayable', missingFields: [] },
        };
        const post = (body: typeof payload) => request(app.getHttpServer()).post('/internal/feedback/system')
            .set('X-Internal-Feedback-Token', INTERNAL_FEEDBACK_TOKEN).send(body).expect(201);
        const first = await post(payload);
        await request(app.getHttpServer()).patch(`/admin-api/feedback/${first.body._id}/status`)
            .set('Authorization', `Bearer ${adminToken}`)
            .send({ status: 'resolved', resolvedMethod: '原告警已完成根因修复和验证' }).expect(200);
        const oldRetry = await post(payload);
        expect(oldRetry.body._id).toBe(first.body._id);
        expect(oldRetry.body.status).toBe('resolved');
        const second = await post({ ...payload, diagnosticPacket: { ...payload.diagnosticPacket, captureId: 'cpu-incident-b' } });
        expect(second.body._id).not.toBe(first.body._id);
        expect(second.body.status).toBe('open');
        expect(second.body.occurrenceCount).toBe(1);
        const retryAfterNew = await post(payload);
        expect(retryAfterNew.body._id).toBe(first.body._id);
        expect((await feedbackModel.findById(second.body._id).lean())?.occurrenceCount).toBe(1);
    });

    it('旧版 CPU 守护程序未携带现场标识时，已解决后再次上报也不能隐藏新告警', async () => {
        const { adminToken } = await seedUsers();
        const payload = {
            content: '[system][infra-cpu-watch] game-server CPU sustained high',
            source: 'infra-cpu-watch', type: 'bug', severity: 'high', status: 'open',
            autoReportKind: 'cpu-sustained-high', incidentKey: 'same-host', gameName: 'infra',
            clientContext: { gameId: 'infra', route: 'host-cpu-watch', mode: 'production' },
            errorContext: { source: 'infra-cpu-watch', name: 'cpu-sustained-high', message: 'sustained_high_cpu' },
        };
        const post = () => request(app.getHttpServer()).post('/internal/feedback/system')
            .set('X-Internal-Feedback-Token', INTERNAL_FEEDBACK_TOKEN).send(payload).expect(201);
        const first = await post();
        await request(app.getHttpServer()).patch(`/admin-api/feedback/${first.body._id}/status`)
            .set('Authorization', `Bearer ${adminToken}`)
            .send({ status: 'resolved', resolvedMethod: '原告警已完成修复' }).expect(200);
        const second = await post();
        expect(second.body._id).not.toBe(first.body._id);
        expect(second.body.status).toBe('open');
    });

    it('infra-cpu-watch 聚合累计次数并用同一次触发的原文和现场', async () => {
        const payloadA = {
            content: '[system][infra-cpu-watch] game-server CPU sustained high: average=91.00% highSamples=3/3 threshold=80% decision=dry-run restarted=no',
            source: 'infra-cpu-watch',
            type: 'bug',
            severity: 'high',
            status: 'open',
            autoReportKind: 'cpu-sustained-high',
            incidentKey: 'infra-cpu-watch:test-host:boardgame-game-server:80:a',
            gameName: 'infra',
            diagnosticPacket: { schemaVersion: 1, captureId: 'cpu-event-a', source: 'server', capturedAt: '2026-11-15T00:00:00.000Z', collectionStatus: 'partial', replayability: 'unreplayable', missingFields: [] },
            stateSnapshot: JSON.stringify({ averageCpu: 91 }),
            clientContext: {
                gameId: 'infra',
                route: 'host-cpu-watch',
                mode: 'production',
            },
            errorContext: {
                source: 'infra-cpu-watch',
                name: 'cpu-sustained-high',
                message: 'sustained_high_cpu',
            },
        };
        const payloadB = {
            ...payloadA,
            content: '[system][infra-cpu-watch] game-server CPU sustained high: average=96.00% highSamples=3/3 threshold=80% decision=restarted restarted=yes',
            incidentKey: 'infra-cpu-watch:test-host:boardgame-game-server:80:b',
            diagnosticPacket: { ...payloadA.diagnosticPacket, captureId: 'cpu-event-b' },
            stateSnapshot: JSON.stringify({
                averageCpu: 96,
                evidenceFile: '/home/admin/BoardGame/logs/game-server-cpu-watch/sample.txt',
            }),
        };

        const first = await request(app.getHttpServer())
            .post('/internal/feedback/system')
            .set('X-Internal-Feedback-Token', INTERNAL_FEEDBACK_TOKEN)
            .send(payloadA)
            .expect(201);

        const second = await request(app.getHttpServer())
            .post('/internal/feedback/system')
            .set('X-Internal-Feedback-Token', INTERNAL_FEEDBACK_TOKEN)
            .send(payloadB)
            .expect(201);

        expect(second.body._id).toBe(first.body._id);
        expect(second.body.incidentKey).toContain('system-feedback:infra-cpu-watch:infra:host-cpu-watch:production:cpu-sustained-high:sustained_high_cpu');
        expect(second.body.latestIncidentKey).toBe('infra-cpu-watch:test-host:boardgame-game-server:80:b');
        expect(second.body.occurrenceCount).toBe(2);
        expect(second.body.status).toBe('open');

        const docs = await feedbackModel.find({ source: 'infra-cpu-watch' }).lean();
        expect(docs).toHaveLength(1);
        expect(docs[0].occurrenceCount).toBe(2);
        expect(docs[0].content).toBe(payloadB.content);
        expect(docs[0].diagnosticPacket?.captureId).toBe(payloadB.diagnosticPacket.captureId);
        expect(JSON.parse(docs[0].stateSnapshot || '{}').averageCpu).toBe(96);

        const legacyContent = '[system][infra-cpu-watch] game-server CPU sustained high: average=98.00%';
        await request(app.getHttpServer())
            .post('/internal/feedback/system')
            .set('X-Internal-Feedback-Token', INTERNAL_FEEDBACK_TOKEN)
            .send({ ...payloadA, content: legacyContent, diagnosticPacket: undefined, stateSnapshot: undefined })
            .expect(201);
        const latest = await feedbackModel.findById(first.body._id).lean();
        expect(latest?.occurrenceCount).toBe(3);
        expect(latest?.content).toBe(legacyContent);
        expect(latest?.diagnosticPacket).toBeUndefined();
        expect(latest?.stateSnapshot).toBeUndefined();
        expect(latest?.diagnosticCaptureIds).toEqual(['cpu-event-a', 'cpu-event-b']);
    });

    it('online-ai-watchdog 并发同 key 上报时 occurrenceCount 应精确累加且仅保留一个 canonical', async () => {
        const concurrentCount = 8;
        const payload = {
            content: '[system][online-ai-watchdog] force-end-turn-success active-turn:follow-up-advance:steps=1',
            source: 'online-ai-watchdog',
            type: 'bug',
            severity: 'medium',
            status: 'resolved',
            autoReportKind: 'force-end-turn-success',
            gameName: 'dicethrone',
            clientContext: {
                gameId: 'dicethrone',
                route: 'server-watchdog',
                mode: 'online',
            },
            errorContext: {
                source: 'online-ai-watchdog',
                name: 'force-end-turn-success',
                message: 'active-turn:follow-up-advance:steps=1',
            },
        };

        const responses = await Promise.all(
            Array.from({ length: concurrentCount }, (_, index) =>
                request(app.getHttpServer())
                    .post('/internal/feedback/system')
                    .set('X-Internal-Feedback-Token', INTERNAL_FEEDBACK_TOKEN)
                    .send({
                        ...payload,
                        incidentKey: `concurrent-${index + 1}`,
                    })
                    .expect(201)
            ),
        );

        const canonicalIds = new Set(responses.map((res) => String(res.body._id)));
        expect(canonicalIds.size).toBe(1);

        const docs = await feedbackModel.find({ source: 'online-ai-watchdog' }).lean();
        expect(docs).toHaveLength(1);
        expect(docs[0].occurrenceCount).toBe(concurrentCount);
        expect(String(docs[0].aggregationActiveKey || '')).toContain(
            'system-feedback:online-ai-watchdog:dicethrone:server-watchdog:online:force-end-turn:active-turn:follow-up-advance',
        );
        expect(String(docs[0].latestIncidentKey || '')).toContain('concurrent-');
    });

    it('online-ai-watchdog legal-action-recovered 同动作不同卡面细节应聚合到同一条记录', async () => {
        const payloadA = {
            content: '[system][online-ai-watchdog] legal-action-recovered active-turn:legal-action:discard-for-magic:discard-for-magic:necro-hellfire-blade-0-1-21',
            source: 'online-ai-watchdog',
            type: 'bug',
            severity: 'medium',
            status: 'resolved',
            autoReportKind: 'legal-action-recovered',
            incidentKey: 'legal-a',
            gameName: 'summonerwars',
            clientContext: {
                gameId: 'summonerwars',
                route: 'server-watchdog',
                mode: 'online',
            },
            errorContext: {
                source: 'online-ai-watchdog',
                name: 'legal-action-recovered',
                message: 'active-turn:legal-action:discard-for-magic:discard-for-magic:necro-hellfire-blade-0-1-21',
            },
        };
        const payloadB = {
            ...payloadA,
            content: '[system][online-ai-watchdog] legal-action-recovered active-turn:legal-action:discard-for-magic:discard-for-magic:necro-annihilate-1-1-24',
            incidentKey: 'legal-b',
            errorContext: {
                ...payloadA.errorContext,
                message: 'active-turn:legal-action:discard-for-magic:discard-for-magic:necro-annihilate-1-1-24',
            },
        };

        const first = await request(app.getHttpServer())
            .post('/internal/feedback/system')
            .set('X-Internal-Feedback-Token', INTERNAL_FEEDBACK_TOKEN)
            .send(payloadA)
            .expect(201);

        const second = await request(app.getHttpServer())
            .post('/internal/feedback/system')
            .set('X-Internal-Feedback-Token', INTERNAL_FEEDBACK_TOKEN)
            .send(payloadB)
            .expect(201);

        expect(second.body._id).toBe(first.body._id);
        expect(second.body.incidentKey).toContain('system-feedback:online-ai-watchdog:summonerwars:server-watchdog:online:legal-action-recovered:active-turn:legal-action:discard-for-magic');
        expect(second.body.latestIncidentKey).toBe('legal-b');
        expect(second.body.occurrenceCount).toBe(2);

        const docs = await feedbackModel.find({ source: 'online-ai-watchdog' }).lean();
        expect(docs).toHaveLength(1);
        expect(docs[0].occurrenceCount).toBe(2);
    });

    it('online-ai-watchdog legal-action-recovered 在同动作下也应按 responseWindow.sourceId 分桶', async () => {
        const payloadA = {
            content: '[system][online-ai-watchdog] legal-action-recovered response-window:legal-action:response-pass:response-pass:window-a',
            source: 'online-ai-watchdog',
            type: 'bug',
            severity: 'medium',
            status: 'resolved',
            autoReportKind: 'legal-action-recovered',
            incidentKey: 'legal-window-a',
            gameName: 'dicethrone',
            clientContext: {
                gameId: 'dicethrone',
                route: 'server-watchdog',
                mode: 'online',
            },
            errorContext: {
                source: 'online-ai-watchdog',
                name: 'legal-action-recovered',
                message: 'response-window:legal-action:response-pass:response-pass:window-a',
            },
            stateSnapshot: JSON.stringify({
                phase: 'defensiveRoll',
                reason: 'response-window',
                responseWindow: {
                    windowType: 'afterAttackResolved',
                    sourceId: 'attack-1',
                    responderQueue: ['1'],
                    currentResponderIndex: 0,
                },
            }),
        };
        const payloadB = {
            ...payloadA,
            content: '[system][online-ai-watchdog] legal-action-recovered response-window:legal-action:response-pass:response-pass:window-b',
            incidentKey: 'legal-window-b',
            errorContext: {
                ...payloadA.errorContext,
                message: 'response-window:legal-action:response-pass:response-pass:window-b',
            },
            stateSnapshot: JSON.stringify({
                phase: 'defensiveRoll',
                reason: 'response-window',
                responseWindow: {
                    windowType: 'afterAttackResolved',
                    sourceId: 'attack-2',
                    responderQueue: ['1'],
                    currentResponderIndex: 0,
                },
            }),
        };

        const first = await request(app.getHttpServer())
            .post('/internal/feedback/system')
            .set('X-Internal-Feedback-Token', INTERNAL_FEEDBACK_TOKEN)
            .send(payloadA)
            .expect(201);

        const second = await request(app.getHttpServer())
            .post('/internal/feedback/system')
            .set('X-Internal-Feedback-Token', INTERNAL_FEEDBACK_TOKEN)
            .send(payloadB)
            .expect(201);

        expect(second.body._id).not.toBe(first.body._id);

        const docs = await feedbackModel.find({ source: 'online-ai-watchdog' }).sort({ createdAt: 1 }).lean();
        expect(docs).toHaveLength(2);
        expect(String(docs[0].aggregationKey || '')).toContain('attack-1');
        expect(String(docs[1].aggregationKey || '')).toContain('attack-2');
    });

    it('online-ai-watchdog force-end-turn-failed 应按交互 sourceId 分桶，避免不同卡死交互混桶', async () => {
        const payloadA = {
            content: '[system][online-ai-watchdog] force-end-turn-failed visible-interaction:recover-interaction:blocker_persisted',
            source: 'online-ai-watchdog',
            type: 'bug',
            severity: 'high',
            autoReportKind: 'force-end-turn-failed',
            incidentKey: 'force-failed-a',
            gameName: 'smashup',
            clientContext: {
                gameId: 'smashup',
                route: 'server-watchdog',
                mode: 'online',
            },
            errorContext: {
                source: 'online-ai-watchdog',
                name: 'force-end-turn-failed',
                message: 'visible-interaction:recover-interaction:blocker_persisted',
            },
            stateSnapshot: JSON.stringify({
                phase: 'scoreBases',
                reason: 'visible-interaction',
                interaction: {
                    seat: {
                        kind: 'simple-choice',
                        sourceId: 'pirate_first_mate_choose_base',
                    },
                },
            }),
        };
        const payloadB = {
            ...payloadA,
            incidentKey: 'force-failed-b',
            stateSnapshot: JSON.stringify({
                phase: 'scoreBases',
                reason: 'visible-interaction',
                interaction: {
                    seat: {
                        kind: 'simple-choice',
                        sourceId: 'smashup_reaction_choose',
                    },
                },
            }),
        };

        const first = await request(app.getHttpServer())
            .post('/internal/feedback/system')
            .set('X-Internal-Feedback-Token', INTERNAL_FEEDBACK_TOKEN)
            .send(payloadA)
            .expect(201);

        const second = await request(app.getHttpServer())
            .post('/internal/feedback/system')
            .set('X-Internal-Feedback-Token', INTERNAL_FEEDBACK_TOKEN)
            .send(payloadB)
            .expect(201);

        expect(second.body._id).not.toBe(first.body._id);

        const docs = await feedbackModel.find({ source: 'online-ai-watchdog' }).sort({ createdAt: 1 }).lean();
        expect(docs).toHaveLength(2);
        expect(String(docs[0].aggregationKey || '')).toContain('pirate_first_mate_choose_base');
        expect(String(docs[1].aggregationKey || '')).toContain('smashup_reaction_choose');
    });

    it('online-ai-watchdog 已打开的失败聚合项，不应被后续一次成功恢复自动改成 resolved', async () => {
        const failed = {
            content: '[system][online-ai-watchdog] force-end-turn-failed active-turn:follow-up-advance:command_failed',
            source: 'online-ai-watchdog',
            type: 'bug',
            severity: 'high',
            autoReportKind: 'force-end-turn-failed',
            incidentKey: 'failure-tracker',
            gameName: 'smashup',
            clientContext: {
                gameId: 'smashup',
                route: 'server-watchdog',
                mode: 'online',
            },
            errorContext: {
                source: 'online-ai-watchdog',
                name: 'force-end-turn-failed',
                message: 'active-turn:follow-up-advance:command_failed',
            },
        };
        const recovered = {
            ...failed,
            content: '[system][online-ai-watchdog] force-end-turn-success active-turn:follow-up-advance:steps=1',
            severity: 'medium',
            status: 'resolved',
            autoReportKind: 'force-end-turn-success',
            incidentKey: 'failure-tracker-2',
            errorContext: {
                ...failed.errorContext,
                name: 'force-end-turn-success',
                message: 'active-turn:follow-up-advance:steps=1',
            },
        };

        const first = await request(app.getHttpServer())
            .post('/internal/feedback/system')
            .set('X-Internal-Feedback-Token', INTERNAL_FEEDBACK_TOKEN)
            .send(failed)
            .expect(201);

        const second = await request(app.getHttpServer())
            .post('/internal/feedback/system')
            .set('X-Internal-Feedback-Token', INTERNAL_FEEDBACK_TOKEN)
            .send(recovered)
            .expect(201);

        expect(second.body._id).toBe(first.body._id);
        expect(second.body.status).toBe('open');
        expect(second.body.occurrenceCount).toBe(2);
    });

    it('online-ai-watchdog 已 resolved 的失败聚合项，不应被旧线上重复失败上报重新打开', async () => {
        const payload = {
            content: '[system][online-ai-watchdog] force-end-turn-failed active-turn:follow-up-advance:legal_action_unavailable',
            source: 'online-ai-watchdog',
            type: 'bug',
            severity: 'high',
            autoReportKind: 'force-end-turn-failed',
            incidentKey: 'resolved-failure-tracker-a',
            gameName: 'splendor',
            clientContext: {
                gameId: 'splendor',
                route: 'server-watchdog',
                mode: 'online',
            },
            errorContext: {
                source: 'online-ai-watchdog',
                name: 'force-end-turn-failed',
                message: 'active-turn:follow-up-advance:legal_action_unavailable',
            },
        };

        const first = await request(app.getHttpServer())
            .post('/internal/feedback/system')
            .set('X-Internal-Feedback-Token', INTERNAL_FEEDBACK_TOKEN)
            .send(payload)
            .expect(201);

        await feedbackModel.findByIdAndUpdate(first.body._id, {
            status: 'resolved',
            resolvedMethod: '已按领域动作修复，等待发布链路带到线上',
        });

        const second = await request(app.getHttpServer())
            .post('/internal/feedback/system')
            .set('X-Internal-Feedback-Token', INTERNAL_FEEDBACK_TOKEN)
            .send({
                ...payload,
                incidentKey: 'resolved-failure-tracker-b',
            })
            .expect(201);

        expect(second.body._id).toBe(first.body._id);
        expect(second.body.status).toBe('resolved');
        expect(second.body.occurrenceCount).toBe(2);
        expect(second.body.latestIncidentKey).toBe('resolved-failure-tracker-b');

        const docs = await feedbackModel.find({ source: 'online-ai-watchdog' }).lean();
        expect(docs).toHaveLength(1);
        expect(docs[0].status).toBe('resolved');
    });

    it('online-ai-watchdog 超出去重窗口后应新建新的 canonical 记录', async () => {
        const payload = {
            content: '[system][online-ai-watchdog] force-end-turn-success active-turn:follow-up-advance:steps=1',
            source: 'online-ai-watchdog',
            type: 'bug',
            severity: 'medium',
            status: 'resolved',
            autoReportKind: 'force-end-turn-success',
            incidentKey: 'window-tracker-a',
            gameName: 'dicethrone',
            clientContext: {
                gameId: 'dicethrone',
                route: 'server-watchdog',
                mode: 'online',
            },
            errorContext: {
                source: 'online-ai-watchdog',
                name: 'force-end-turn-success',
                message: 'active-turn:follow-up-advance:steps=1',
            },
        };

        const first = await request(app.getHttpServer())
            .post('/internal/feedback/system')
            .set('X-Internal-Feedback-Token', INTERNAL_FEEDBACK_TOKEN)
            .send(payload)
            .expect(201);

        const staleOccurredAt = new Date(Date.now() - WATCHDOG_AGGREGATION_WINDOW_MS - 1000);
        await feedbackModel.findByIdAndUpdate(first.body._id, {
            firstOccurredAt: staleOccurredAt,
            lastOccurredAt: staleOccurredAt,
        });

        const second = await request(app.getHttpServer())
            .post('/internal/feedback/system')
            .set('X-Internal-Feedback-Token', INTERNAL_FEEDBACK_TOKEN)
            .send({
                ...payload,
                content: '[system][online-ai-watchdog] force-end-turn-success active-turn:follow-up-advance:steps=2',
                incidentKey: 'window-tracker-b',
                errorContext: {
                    ...payload.errorContext,
                    message: 'active-turn:follow-up-advance:steps=2',
                },
            })
            .expect(201);

        expect(second.body._id).not.toBe(first.body._id);
        expect(second.body.occurrenceCount).toBe(1);
        expect(second.body.latestIncidentKey).toBe('window-tracker-b');

        const docs = await feedbackModel.find({ source: 'online-ai-watchdog' }).sort({ createdAt: 1 }).lean();
        expect(docs).toHaveLength(2);
        expect(docs[0]._id.toString()).toBe(first.body._id);
        expect(docs[1]._id.toString()).toBe(second.body._id);
        expect(docs[0].status).toBe('closed');
        expect(docs[0].aggregationActiveKey).toBeUndefined();
        expect(docs[1].status).toBe('resolved');
        expect(docs[1].aggregationActiveKey).toContain('system-feedback:online-ai-watchdog:dicethrone');
    });

    it('online-ai-watchdog 已 closed 的归档项命中同 key 时应新开 canonical 记录', async () => {
        const payload = {
            content: '[system][online-ai-watchdog] force-end-turn-failed active-turn:follow-up-advance:command_failed',
            source: 'online-ai-watchdog',
            type: 'bug',
            severity: 'high',
            autoReportKind: 'force-end-turn-failed',
            incidentKey: 'closed-tracker-a',
            gameName: 'smashup',
            clientContext: {
                gameId: 'smashup',
                route: 'server-watchdog',
                mode: 'online',
            },
            errorContext: {
                source: 'online-ai-watchdog',
                name: 'force-end-turn-failed',
                message: 'active-turn:follow-up-advance:command_failed',
            },
        };

        const first = await request(app.getHttpServer())
            .post('/internal/feedback/system')
            .set('X-Internal-Feedback-Token', INTERNAL_FEEDBACK_TOKEN)
            .send(payload)
            .expect(201);

        await feedbackModel.findByIdAndUpdate(first.body._id, { status: 'closed' });

        const second = await request(app.getHttpServer())
            .post('/internal/feedback/system')
            .set('X-Internal-Feedback-Token', INTERNAL_FEEDBACK_TOKEN)
            .send({
                ...payload,
                incidentKey: 'closed-tracker-b',
            })
            .expect(201);

        expect(second.body._id).not.toBe(first.body._id);
        expect(second.body.status).toBe('open');
        expect(second.body.occurrenceCount).toBe(1);
        expect(second.body.latestIncidentKey).toBe('closed-tracker-b');

        const docs = await feedbackModel.find({ source: 'online-ai-watchdog' }).sort({ createdAt: 1 }).lean();
        expect(docs).toHaveLength(2);
        expect(docs[0].status).toBe('closed');
        expect(docs[1].status).toBe('open');
    });

    it('online-ai-watchdog 超过3天的聚合归档应在新上报时自动清理，避免数据库累积', async () => {
        const payload = {
            content: '[system][online-ai-watchdog] force-end-turn-success active-turn:follow-up-advance:steps=1',
            source: 'online-ai-watchdog',
            type: 'bug',
            severity: 'medium',
            status: 'resolved',
            autoReportKind: 'force-end-turn-success',
            incidentKey: 'archive-retention-a',
            gameName: 'dicethrone',
            clientContext: {
                gameId: 'dicethrone',
                route: 'server-watchdog',
                mode: 'online',
            },
            errorContext: {
                source: 'online-ai-watchdog',
                name: 'force-end-turn-success',
                message: 'active-turn:follow-up-advance:steps=1',
            },
        };

        const first = await request(app.getHttpServer())
            .post('/internal/feedback/system')
            .set('X-Internal-Feedback-Token', INTERNAL_FEEDBACK_TOKEN)
            .send(payload)
            .expect(201);

        const staleOccurredAt = new Date(Date.now() - WATCHDOG_RECENT_RETENTION_MS - 60_000);
        await feedbackModel.updateOne(
            { _id: first.body._id },
            {
                $set: {
                    status: 'closed',
                    firstOccurredAt: staleOccurredAt,
                    lastOccurredAt: staleOccurredAt,
                },
                $unset: { aggregationActiveKey: '' },
            },
        );

        const second = await request(app.getHttpServer())
            .post('/internal/feedback/system')
            .set('X-Internal-Feedback-Token', INTERNAL_FEEDBACK_TOKEN)
            .send({
                ...payload,
                incidentKey: 'archive-retention-b',
            })
            .expect(201);

        const docs = await feedbackModel.find({ source: 'online-ai-watchdog' }).sort({ createdAt: 1 }).lean();
        expect(docs).toHaveLength(1);
        expect(docs[0]._id.toString()).toBe(second.body._id);
        expect(docs[0].status).toBe('resolved');
        expect(docs[0].latestIncidentKey).toBe('archive-retention-b');
    });

    it('online-ai-watchdog 近3天内的聚合归档在未超100条时不应被提前清理', async () => {
        const payload = {
            content: '[system][online-ai-watchdog] force-end-turn-success active-turn:follow-up-advance:steps=1',
            source: 'online-ai-watchdog',
            type: 'bug',
            severity: 'medium',
            status: 'resolved',
            autoReportKind: 'force-end-turn-success',
            incidentKey: 'archive-fresh-a',
            gameName: 'dicethrone',
            clientContext: {
                gameId: 'dicethrone',
                route: 'server-watchdog',
                mode: 'online',
            },
            errorContext: {
                source: 'online-ai-watchdog',
                name: 'force-end-turn-success',
                message: 'active-turn:follow-up-advance:steps=1',
            },
        };

        const first = await request(app.getHttpServer())
            .post('/internal/feedback/system')
            .set('X-Internal-Feedback-Token', INTERNAL_FEEDBACK_TOKEN)
            .send(payload)
            .expect(201);

        const freshOccurredAt = new Date(Date.now() - WATCHDOG_RECENT_RETENTION_MS + 60_000);
        await feedbackModel.updateOne(
            { _id: first.body._id },
            {
                $set: {
                    status: 'closed',
                    firstOccurredAt: freshOccurredAt,
                    lastOccurredAt: freshOccurredAt,
                },
                $unset: { aggregationActiveKey: '' },
            },
        );

        await request(app.getHttpServer())
            .post('/internal/feedback/system')
            .set('X-Internal-Feedback-Token', INTERNAL_FEEDBACK_TOKEN)
            .send({
                ...payload,
                incidentKey: 'archive-fresh-b',
            })
            .expect(201);

        const docs = await feedbackModel.find({ source: 'online-ai-watchdog' }).sort({ createdAt: 1 }).lean();
        expect(docs).toHaveLength(2);
        const retainedClosed = docs.find((doc) => String(doc._id) === String(first.body._id));
        expect(retainedClosed?.status).toBe('closed');
    });

    it('online-ai-watchdog 清理过期或超额归档时保留未解决反馈', async () => {
        const staleOccurredAt = new Date(Date.now() - WATCHDOG_RECENT_RETENTION_MS - 60_000);
        const oldOpen = await feedbackModel.create({
            content: 'old open watchdog feedback', type: 'bug', severity: 'high',
            source: 'online-ai-watchdog', reporterType: 'system', status: 'open',
            lastOccurredAt: staleOccurredAt,
        });
        const oldInProgress = await feedbackModel.create({
            content: 'old in-progress watchdog feedback', type: 'bug', severity: 'high',
            source: 'online-ai-watchdog', reporterType: 'system', status: 'in_progress',
            lastOccurredAt: staleOccurredAt,
        });
        const oldClosed = await feedbackModel.create({
            content: 'old closed watchdog feedback', type: 'bug', severity: 'high',
            source: 'online-ai-watchdog', reporterType: 'system', status: 'closed',
            lastOccurredAt: staleOccurredAt,
        });
        const recentClosed = await feedbackModel.create({
            content: 'recent closed watchdog feedback', type: 'bug', severity: 'high',
            source: 'online-ai-watchdog', reporterType: 'system', status: 'closed',
            lastOccurredAt: new Date(),
        });
        await feedbackModel.insertMany(Array.from({ length: WATCHDOG_MAX_RECENT_RECORDS + 1 }, (_, index) => ({
            content: `recent open watchdog feedback ${index}`, type: 'bug', severity: 'high',
            source: 'online-ai-watchdog', reporterType: 'system', status: 'open',
            lastOccurredAt: new Date(),
        })));

        await request(app.getHttpServer())
            .post('/internal/feedback/system')
            .set('X-Internal-Feedback-Token', INTERNAL_FEEDBACK_TOKEN)
            .send({
                content: '[system][online-ai-watchdog] force-end-turn-failed retention check',
                source: 'online-ai-watchdog', type: 'bug', severity: 'high',
                autoReportKind: 'force-end-turn-failed', gameName: 'smashup',
                incidentKey: 'retention-open-check',
                clientContext: { gameId: 'smashup', route: 'server-watchdog', mode: 'online' },
            })
            .expect(201);

        expect(await feedbackModel.exists({ _id: oldOpen._id, status: 'open' })).toBeTruthy();
        expect(await feedbackModel.exists({ _id: oldInProgress._id, status: 'in_progress' })).toBeTruthy();
        expect(await feedbackModel.exists({ _id: oldClosed._id })).toBeNull();
        expect(await feedbackModel.exists({ _id: recentClosed._id, status: 'closed' })).toBeTruthy();
        expect(await feedbackModel.countDocuments({ source: 'online-ai-watchdog', status: 'open' }))
            .toBe(WATCHDOG_MAX_RECENT_RECORDS + 3);
    });

    it('online-ai-watchdog 近3天内的已解决记录只保留最近100条，超出上限时清理更旧记录', async () => {
        await feedbackModel.deleteMany({ source: 'online-ai-watchdog' });

        const basePayload = {
            content: '[system][online-ai-watchdog] force-end-turn-failed visible-interaction:recover-interaction:blocker_persisted',
            source: 'online-ai-watchdog',
            type: 'bug',
            severity: 'high',
            status: 'resolved',
            autoReportKind: 'force-end-turn-failed',
            gameName: 'smashup',
            clientContext: {
                gameId: 'smashup',
                route: 'server-watchdog',
                mode: 'online',
            },
            errorContext: {
                source: 'online-ai-watchdog',
                name: 'force-end-turn-failed',
                message: 'visible-interaction:recover-interaction:blocker_persisted',
            },
        };

        const totalRows = WATCHDOG_MAX_RECENT_RECORDS + 5;
        for (let index = 0; index < totalRows; index += 1) {
            await request(app.getHttpServer())
                .post('/internal/feedback/system')
                .set('X-Internal-Feedback-Token', INTERNAL_FEEDBACK_TOKEN)
                .send({
                    ...basePayload,
                    incidentKey: `recent-cap-${index}`,
                    stateSnapshot: JSON.stringify({
                        phase: 'scoreBases',
                        reason: 'visible-interaction',
                        interaction: {
                            seat: {
                                kind: 'simple-choice',
                                sourceId: `retention-source-${index}`,
                            },
                        },
                    }),
                })
                .expect(201);
        }

        const docs = await feedbackModel.find({ source: 'online-ai-watchdog' }).sort({ createdAt: 1 }).lean();
        expect(docs).toHaveLength(WATCHDOG_MAX_RECENT_RECORDS);
        expect(
            docs.filter((doc) => String(doc.aggregationKey || '').includes('retention-source-')).length,
        ).toBe(WATCHDOG_MAX_RECENT_RECORDS);
        expect(docs.some((doc) => String(doc.aggregationKey || '').includes(`retention-source-${totalRows - 1}`))).toBe(true);
    });

    it('online-ai-watchdog clientContext.gameId 为空白时应回退到 gameName 作为聚合 gameId', async () => {
        const payloadA = {
            content: '[system][online-ai-watchdog] force-end-turn-success active-turn:follow-up-advance:steps=1',
            source: 'online-ai-watchdog',
            type: 'bug',
            severity: 'medium',
            status: 'resolved',
            autoReportKind: 'force-end-turn-success',
            incidentKey: 'blank-gameid-a',
            gameName: 'summonerwars',
            clientContext: {
                gameId: '   ',
                route: 'server-watchdog',
                mode: 'online',
            },
            errorContext: {
                source: 'online-ai-watchdog',
                name: 'force-end-turn-success',
                message: 'active-turn:follow-up-advance:steps=1',
            },
        };

        const first = await request(app.getHttpServer())
            .post('/internal/feedback/system')
            .set('X-Internal-Feedback-Token', INTERNAL_FEEDBACK_TOKEN)
            .send(payloadA)
            .expect(201);

        const second = await request(app.getHttpServer())
            .post('/internal/feedback/system')
            .set('X-Internal-Feedback-Token', INTERNAL_FEEDBACK_TOKEN)
            .send({
                ...payloadA,
                incidentKey: 'blank-gameid-b',
            })
            .expect(201);

        expect(second.body._id).toBe(first.body._id);
        expect(String(second.body.incidentKey || '')).toContain(':summonerwars:');
        expect(second.body.gameId).toBe('summonerwars');
    });

    it('online-ai-watchdog unsatisfiable-interaction-auto-skipped 应按交互 sourceId 分桶，避免不同强制跳过根因混桶', async () => {
        const basePayload = {
            content: '[system][online-ai-watchdog] unsatisfiable-interaction-auto-skipped all-options-disabled',
            source: 'online-ai-watchdog',
            type: 'bug',
            severity: 'medium',
            status: 'resolved',
            autoReportKind: 'unsatisfiable-interaction-auto-skipped',
            gameName: 'smashup',
            clientContext: {
                gameId: 'smashup',
                route: 'server-watchdog',
                mode: 'online',
            },
            errorContext: {
                source: 'online-ai-watchdog',
                name: 'unsatisfiable-interaction-auto-skipped',
                message: 'all-options-disabled',
            },
        };

        const first = await request(app.getHttpServer())
            .post('/internal/feedback/system')
            .set('X-Internal-Feedback-Token', INTERNAL_FEEDBACK_TOKEN)
            .send({
                ...basePayload,
                incidentKey: 'unsat-a',
                stateSnapshot: JSON.stringify({
                    phase: 'playCards',
                    commandType: 'SYS_INTERACTION_RESPOND',
                    interaction: {
                        seat: {
                            id: 'interaction-a',
                            kind: 'simple-choice',
                            sourceId: 'card-alpha',
                        },
                    },
                }),
            })
            .expect(201);

        const second = await request(app.getHttpServer())
            .post('/internal/feedback/system')
            .set('X-Internal-Feedback-Token', INTERNAL_FEEDBACK_TOKEN)
            .send({
                ...basePayload,
                incidentKey: 'unsat-b',
                stateSnapshot: JSON.stringify({
                    phase: 'playCards',
                    commandType: 'SYS_INTERACTION_RESPOND',
                    interaction: {
                        seat: {
                            id: 'interaction-b',
                            kind: 'simple-choice',
                            sourceId: 'card-beta',
                        },
                    },
                }),
            })
            .expect(201);

        expect(second.body._id).not.toBe(first.body._id);

        const docs = await feedbackModel.find({
            source: 'online-ai-watchdog',
            autoReportKind: 'unsatisfiable-interaction-auto-skipped',
        }).sort({ createdAt: 1 }).lean();
        expect(docs).toHaveLength(2);
        expect(String(docs[0].incidentKey || '')).toContain('card-alpha');
        expect(String(docs[1].incidentKey || '')).toContain('card-beta');
    });

    it('watchdog 聚合项被管理员 reopen 后应恢复 activeKey 并继续复用同一 canonical', async () => {
        const { adminToken } = await seedUsers();
        const payload = {
            content: '[system][online-ai-watchdog] force-end-turn-success active-turn:follow-up-advance:steps=1',
            source: 'online-ai-watchdog',
            type: 'bug',
            severity: 'high',
            status: 'resolved',
            autoReportKind: 'force-end-turn-success',
            incidentKey: 'reopen-tracker-a',
            gameName: 'dicethrone',
            clientContext: {
                gameId: 'dicethrone',
                route: 'server-watchdog',
                mode: 'online',
            },
            errorContext: {
                source: 'online-ai-watchdog',
                name: 'force-end-turn-success',
                message: 'active-turn:follow-up-advance:steps=1',
            },
        };

        const first = await request(app.getHttpServer())
            .post('/internal/feedback/system')
            .set('X-Internal-Feedback-Token', INTERNAL_FEEDBACK_TOKEN)
            .send(payload)
            .expect(201);

        const closed = await request(app.getHttpServer())
            .patch(`/admin-api/feedback/${first.body._id}/status`)
            .set('Authorization', `Bearer ${adminToken}`)
            .send({ status: 'closed' })
            .expect(200);
        expect(closed.body.status).toBe('closed');

        const closedDoc = await feedbackModel.findById(first.body._id).lean();
        expect(closedDoc?.aggregationActiveKey).toBeUndefined();

        const reopened = await request(app.getHttpServer())
            .patch(`/admin-api/feedback/${first.body._id}/status`)
            .set('Authorization', `Bearer ${adminToken}`)
            .send({ status: 'resolved', resolvedMethod: '重新激活聚合记录用于继续跟进' })
            .expect(200);
        expect(reopened.body.status).toBe('resolved');
        expect(reopened.body.aggregationActiveKey).toBe(first.body.incidentKey);

        const second = await request(app.getHttpServer())
            .post('/internal/feedback/system')
            .set('X-Internal-Feedback-Token', INTERNAL_FEEDBACK_TOKEN)
            .send({
                ...payload,
                incidentKey: 'reopen-tracker-b',
            })
            .expect(201);

        expect(second.body._id).toBe(first.body._id);
        expect(second.body.occurrenceCount).toBe(2);
        expect(second.body.latestIncidentKey).toBe('reopen-tracker-b');
    });

    it('watchdog 旧窗口归档项在已有活跃 canonical 时不允许 reopen', async () => {
        const { adminToken } = await seedUsers();
        const payload = {
            content: '[system][online-ai-watchdog] force-end-turn-success active-turn:follow-up-advance:steps=1',
            source: 'online-ai-watchdog',
            type: 'bug',
            severity: 'high',
            status: 'resolved',
            autoReportKind: 'force-end-turn-success',
            incidentKey: 'reopen-conflict-a',
            gameName: 'dicethrone',
            clientContext: {
                gameId: 'dicethrone',
                route: 'server-watchdog',
                mode: 'online',
            },
            errorContext: {
                source: 'online-ai-watchdog',
                name: 'force-end-turn-success',
                message: 'active-turn:follow-up-advance:steps=1',
            },
        };

        const first = await request(app.getHttpServer())
            .post('/internal/feedback/system')
            .set('X-Internal-Feedback-Token', INTERNAL_FEEDBACK_TOKEN)
            .send(payload)
            .expect(201);

        const staleOccurredAt = new Date(Date.now() - WATCHDOG_AGGREGATION_WINDOW_MS - 1000);
        await feedbackModel.findByIdAndUpdate(first.body._id, {
            firstOccurredAt: staleOccurredAt,
            lastOccurredAt: staleOccurredAt,
        });

        const second = await request(app.getHttpServer())
            .post('/internal/feedback/system')
            .set('X-Internal-Feedback-Token', INTERNAL_FEEDBACK_TOKEN)
            .send({
                ...payload,
                incidentKey: 'reopen-conflict-b',
            })
            .expect(201);

        expect(second.body._id).not.toBe(first.body._id);

        await request(app.getHttpServer())
            .patch(`/admin-api/feedback/${first.body._id}/status`)
            .set('Authorization', `Bearer ${adminToken}`)
            .send({ status: 'resolved', resolvedMethod: '尝试重新打开旧聚合记录' })
            .expect(409);

        const docs = await feedbackModel.find({ source: 'online-ai-watchdog' }).sort({ createdAt: 1 }).lean();
        expect(docs).toHaveLength(2);
        expect(docs[0]._id.toString()).toBe(first.body._id);
        expect(docs[0].status).toBe('closed');
        expect(docs[1]._id.toString()).toBe(second.body._id);
        expect(['open', 'resolved']).toContain(docs[1].status);
    });

    it('watchdog 两条同聚合键归档项并发 reopen 时应返回 200+409 且不出现 500', async () => {
        const { adminToken } = await seedUsers();
        const payload = {
            content: '[system][online-ai-watchdog] force-end-turn-success active-turn:follow-up-advance:steps=1',
            source: 'online-ai-watchdog',
            type: 'bug',
            severity: 'high',
            status: 'resolved',
            autoReportKind: 'force-end-turn-success',
            incidentKey: 'reopen-race-a',
            gameName: 'dicethrone',
            clientContext: {
                gameId: 'dicethrone',
                route: 'server-watchdog',
                mode: 'online',
            },
            errorContext: {
                source: 'online-ai-watchdog',
                name: 'force-end-turn-success',
                message: 'active-turn:follow-up-advance:steps=1',
            },
        };

        const first = await request(app.getHttpServer())
            .post('/internal/feedback/system')
            .set('X-Internal-Feedback-Token', INTERNAL_FEEDBACK_TOKEN)
            .send(payload)
            .expect(201);

        const staleOccurredAt = new Date(Date.now() - WATCHDOG_AGGREGATION_WINDOW_MS - 1000);
        await feedbackModel.findByIdAndUpdate(first.body._id, {
            firstOccurredAt: staleOccurredAt,
            lastOccurredAt: staleOccurredAt,
        });

        const second = await request(app.getHttpServer())
            .post('/internal/feedback/system')
            .set('X-Internal-Feedback-Token', INTERNAL_FEEDBACK_TOKEN)
            .send({
                ...payload,
                incidentKey: 'reopen-race-b',
            })
            .expect(201);
        expect(second.body._id).not.toBe(first.body._id);

        await request(app.getHttpServer())
            .patch(`/admin-api/feedback/${first.body._id}/status`)
            .set('Authorization', `Bearer ${adminToken}`)
            .send({ status: 'closed' })
            .expect(200);
        await request(app.getHttpServer())
            .patch(`/admin-api/feedback/${second.body._id}/status`)
            .set('Authorization', `Bearer ${adminToken}`)
            .send({ status: 'closed' })
            .expect(200);

        const [reopenA, reopenB] = await Promise.all([
            request(app.getHttpServer())
                .patch(`/admin-api/feedback/${first.body._id}/status`)
                .set('Authorization', `Bearer ${adminToken}`)
                .send({ status: 'resolved', resolvedMethod: '并发重开聚合记录 A' }),
            request(app.getHttpServer())
                .patch(`/admin-api/feedback/${second.body._id}/status`)
                .set('Authorization', `Bearer ${adminToken}`)
                .send({ status: 'resolved', resolvedMethod: '并发重开聚合记录 B' }),
        ]);
        const statuses = [reopenA.status, reopenB.status].sort((a, b) => a - b);
        expect(statuses).toEqual([200, 409]);
        const conflictResponse = [reopenA, reopenB].find((res) => res.status === 409);
        expect(conflictResponse?.status).toBe(409);

        const docs = await feedbackModel.find({ source: 'online-ai-watchdog' }).sort({ createdAt: 1 }).lean();
        expect(docs).toHaveLength(2);
        const activeDocs = docs.filter((doc) => ['open', 'in_progress', 'resolved'].includes(doc.status));
        expect(activeDocs).toHaveLength(1);
        expect(Boolean(activeDocs[0].aggregationActiveKey)).toBe(true);
    });

    it('watchdog 去重脚本在旧窗口 active + 最新窗口 closed canonical 时应保留一个 active canonical', async () => {
        const scriptPath = path.resolve(process.cwd(), 'scripts/db/close-watchdog-resolved-dedupe.mjs');
        const staleOccurredAt = new Date(Date.now() - WATCHDOG_AGGREGATION_WINDOW_MS - 1000);
        const latestOccurredAt = new Date();

        const oldActive = await feedbackModel.create({
            content: '[system][online-ai-watchdog] force-end-turn-success active-turn:follow-up-advance:steps=1',
            source: 'online-ai-watchdog',
            reporterType: 'system',
            type: 'bug',
            severity: 'high',
            status: 'open',
            autoReportKind: 'force-end-turn-success',
            incidentKey: 'legacy-active-incident',
            aggregationKey: 'system-feedback:online-ai-watchdog:dicethrone:server-watchdog:online:force-end-turn:active-turn:follow-up-advance',
            aggregationActiveKey: 'system-feedback:online-ai-watchdog:dicethrone:server-watchdog:online:force-end-turn:active-turn:follow-up-advance',
            gameId: 'dicethrone',
            clientContext: {
                gameId: 'dicethrone',
                route: 'server-watchdog',
                mode: 'online',
            },
            errorContext: {
                source: 'online-ai-watchdog',
                name: 'force-end-turn-success',
                message: 'active-turn:follow-up-advance:steps=1',
            },
            firstOccurredAt: staleOccurredAt,
            lastOccurredAt: staleOccurredAt,
            latestIncidentKey: 'legacy-active-incident',
            occurrenceCount: 3,
        });

        const latestClosed = await feedbackModel.create({
            content: '[system][online-ai-watchdog] force-end-turn-success active-turn:follow-up-advance:steps=1',
            source: 'online-ai-watchdog',
            reporterType: 'system',
            type: 'bug',
            severity: 'medium',
            status: 'closed',
            autoReportKind: 'force-end-turn-success',
            incidentKey: 'latest-closed-incident',
            gameId: 'dicethrone',
            clientContext: {
                gameId: 'dicethrone',
                route: 'server-watchdog',
                mode: 'online',
            },
            errorContext: {
                source: 'online-ai-watchdog',
                name: 'force-end-turn-success',
                message: 'active-turn:follow-up-advance:steps=1',
            },
            firstOccurredAt: latestOccurredAt,
            lastOccurredAt: latestOccurredAt,
            latestIncidentKey: 'latest-closed-incident',
            occurrenceCount: 1,
        });

        const beforeScriptRows = await feedbackModel
            .find({ source: 'online-ai-watchdog' })
            .sort({ createdAt: 1 })
            .lean();
        expect(beforeScriptRows).toHaveLength(2);
        const preOld = beforeScriptRows.find((doc) => doc._id.toString() === String(oldActive._id));
        const preLatest = beforeScriptRows.find((doc) => doc._id.toString() === String(latestClosed._id));
        const preOldTime = preOld?.lastOccurredAt ? new Date(preOld.lastOccurredAt).getTime() : Number.NaN;
        const preLatestTime = preLatest?.lastOccurredAt ? new Date(preLatest.lastOccurredAt).getTime() : Number.NaN;
        expect(Number.isFinite(preOldTime)).toBe(true);
        expect(Number.isFinite(preLatestTime)).toBe(true);
        expect(preLatestTime - preOldTime).toBeGreaterThan(WATCHDOG_AGGREGATION_WINDOW_MS);

        const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'watchdog-closeout-'));
        const boardPath = path.join(tempDir, 'status-board.json');
        const outputPath = path.join(tempDir, 'report.json');
        await fs.writeFile(
            boardPath,
            JSON.stringify(
                {
                    version: 1,
                    updatedAt: new Date().toISOString(),
                    items: [
                        {
                            feedbackId: String(oldActive._id),
                            status: 'open',
                            lastFetchedStatus: 'open',
                            notes: '',
                        },
                        {
                            feedbackId: String(latestClosed._id),
                            status: 'closed',
                            lastFetchedStatus: 'closed',
                            notes: '',
                        },
                    ],
                },
                null,
                2,
            ),
            'utf8',
        );

        try {
            execFileSync(
                process.execPath,
                [scriptPath, '--apply', `--board=${boardPath}`, `--output=${outputPath}`],
                {
                    cwd: process.cwd(),
                    env: {
                        ...process.env,
                        MONGO_URI: feedbackMongoUri,
                    },
                    stdio: 'pipe',
                },
            );
        } finally {
            await fs.rm(tempDir, { recursive: true, force: true });
        }

        const docs = await feedbackModel
            .find({ source: 'online-ai-watchdog' })
            .sort({ createdAt: 1 })
            .lean();
        expect(docs).toHaveLength(2);
        const refreshedOld = docs.find((doc) => doc._id.toString() === String(oldActive._id));
        const refreshedLatest = docs.find((doc) => doc._id.toString() === String(latestClosed._id));
        expect(refreshedOld?.status).toBe('closed');
        expect(refreshedOld?.aggregationActiveKey).toBeUndefined();
        expect(refreshedLatest?.status).toBe('resolved');
        expect(String(refreshedLatest?.aggregationActiveKey || '')).toContain(
            'system-feedback:online-ai-watchdog:dicethrone:server-watchdog:online:force-end-turn:active-turn:follow-up-advance',
        );
    });

    it('watchdog 去重脚本应按 clientContext.gameId/gameName 区分桶并跳过缺失 game identity 的 legacy 行', async () => {
        const scriptPath = path.resolve(process.cwd(), 'scripts/db/close-watchdog-resolved-dedupe.mjs');
        const now = new Date();

        const feedbackByClientGameA = await feedbackModel.create({
            content: '[system][online-ai-watchdog] force-end-turn-success active-turn:follow-up-advance:steps=1',
            source: 'online-ai-watchdog',
            reporterType: 'system',
            type: 'bug',
            severity: 'medium',
            status: 'resolved',
            autoReportKind: 'force-end-turn-success',
            incidentKey: 'legacy-client-game-a',
            gameId: '   ',
            clientContext: {
                gameId: 'dicethrone',
                route: 'server-watchdog',
                mode: 'online',
            },
            errorContext: {
                source: 'online-ai-watchdog',
                name: 'force-end-turn-success',
                message: 'active-turn:follow-up-advance:steps=1',
            },
            firstOccurredAt: now,
            lastOccurredAt: now,
            latestIncidentKey: 'legacy-client-game-a',
            occurrenceCount: 1,
        });

        const feedbackByClientGameB = await feedbackModel.create({
            content: '[system][online-ai-watchdog] force-end-turn-success active-turn:follow-up-advance:steps=1',
            source: 'online-ai-watchdog',
            reporterType: 'system',
            type: 'bug',
            severity: 'medium',
            status: 'resolved',
            autoReportKind: 'force-end-turn-success',
            incidentKey: 'legacy-client-game-b',
            clientContext: {
                gameId: 'smashup',
                route: 'server-watchdog',
                mode: 'online',
            },
            errorContext: {
                source: 'online-ai-watchdog',
                name: 'force-end-turn-success',
                message: 'active-turn:follow-up-advance:steps=1',
            },
            firstOccurredAt: now,
            lastOccurredAt: now,
            latestIncidentKey: 'legacy-client-game-b',
            occurrenceCount: 1,
        });

        const feedbackByGameName = await feedbackModel.create({
            content: '[system][online-ai-watchdog] force-end-turn-success active-turn:follow-up-advance:steps=1',
            source: 'online-ai-watchdog',
            reporterType: 'system',
            type: 'bug',
            severity: 'medium',
            status: 'resolved',
            autoReportKind: 'force-end-turn-success',
            incidentKey: 'legacy-game-name-only',
            gameId: '',
            gameName: 'summonerwars',
            clientContext: {
                gameId: '   ',
                route: 'server-watchdog',
                mode: 'online',
            },
            errorContext: {
                source: 'online-ai-watchdog',
                name: 'force-end-turn-success',
                message: 'active-turn:follow-up-advance:steps=1',
            },
            firstOccurredAt: now,
            lastOccurredAt: now,
            latestIncidentKey: 'legacy-game-name-only',
            occurrenceCount: 1,
        });

        const feedbackMissingGameIdentity = await feedbackModel.create({
            content: '[system][online-ai-watchdog] force-end-turn-success active-turn:follow-up-advance:steps=1',
            source: 'online-ai-watchdog',
            reporterType: 'system',
            type: 'bug',
            severity: 'medium',
            status: 'resolved',
            autoReportKind: 'force-end-turn-success',
            incidentKey: 'legacy-missing-game-id',
            clientContext: {
                route: 'server-watchdog',
                mode: 'online',
            },
            errorContext: {
                source: 'online-ai-watchdog',
                name: 'force-end-turn-success',
                message: 'active-turn:follow-up-advance:steps=1',
            },
            firstOccurredAt: now,
            lastOccurredAt: now,
            latestIncidentKey: 'legacy-missing-game-id',
            occurrenceCount: 1,
        });

        const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'watchdog-closeout-'));
        const boardPath = path.join(tempDir, 'status-board.json');
        const outputPath = path.join(tempDir, 'report.json');
        await fs.writeFile(
            boardPath,
            JSON.stringify(
                {
                    version: 1,
                    updatedAt: new Date().toISOString(),
                    items: [
                        { feedbackId: String(feedbackByClientGameA._id), status: 'resolved', lastFetchedStatus: 'resolved', notes: '' },
                        { feedbackId: String(feedbackByClientGameB._id), status: 'resolved', lastFetchedStatus: 'resolved', notes: '' },
                        { feedbackId: String(feedbackByGameName._id), status: 'resolved', lastFetchedStatus: 'resolved', notes: '' },
                        { feedbackId: String(feedbackMissingGameIdentity._id), status: 'resolved', lastFetchedStatus: 'resolved', notes: '' },
                    ],
                },
                null,
                2,
            ),
            'utf8',
        );

        try {
            execFileSync(
                process.execPath,
                [scriptPath, '--apply', `--board=${boardPath}`, `--output=${outputPath}`],
                {
                    cwd: process.cwd(),
                    env: {
                        ...process.env,
                        MONGO_URI: feedbackMongoUri,
                    },
                    stdio: 'pipe',
                },
            );

            const report = JSON.parse(await fs.readFile(outputPath, 'utf8')) as {
                totalClusterCount?: number;
                skippedMissingGameIdentityCount?: number;
                skippedMissingGameIdentityFeedbackIds?: string[];
            };
            expect(report.totalClusterCount).toBe(3);
            expect(report.skippedMissingGameIdentityCount).toBe(1);
            expect(report.skippedMissingGameIdentityFeedbackIds).toContain(String(feedbackMissingGameIdentity._id));
        } finally {
            await fs.rm(tempDir, { recursive: true, force: true });
        }

        const rows = await feedbackModel.find({ source: 'online-ai-watchdog' }).lean();
        const rowA = rows.find((row) => row._id.toString() === String(feedbackByClientGameA._id));
        const rowB = rows.find((row) => row._id.toString() === String(feedbackByClientGameB._id));
        const rowByName = rows.find((row) => row._id.toString() === String(feedbackByGameName._id));
        const rowMissing = rows.find((row) => row._id.toString() === String(feedbackMissingGameIdentity._id));

        expect(rowA?.status).toBe('resolved');
        expect(rowB?.status).toBe('resolved');
        expect(rowByName?.status).toBe('resolved');
        expect(rowMissing?.status).toBe('resolved');
        expect(rowMissing?.aggregationActiveKey).toBeUndefined();
    });

    it('登录用户反馈会绑定 userId 且管理员可更新状态', async () => {
        const { adminToken, userToken, userId } = await seedUsers();

        const createRes = await request(app.getHttpServer())
            .post('/feedback')
            .set('Authorization', `Bearer ${userToken}`)
            .send({
                content: '反馈内容',
                type: 'bug',
                severity: 'high',
                gameName: 'tictactoe',
                actionLog: JSON.stringify([{ timestamp: 1, actorId: '1', kind: 'PLAY_CARD', event: { type: 'CARD_PLAYED' } }]),
            })
            .expect(201);

        expect(createRes.body.content).toBe('反馈内容');
        expect(createRes.body.userId).toBeUndefined();
        const feedbackId = createRes.body._id as string;
        const storedFeedback = await feedbackModel.findById(feedbackId).lean().exec();
        expect(String(storedFeedback?.userId)).toBe(userId);

        const listRes = await request(app.getHttpServer())
            .get('/admin-api/feedback?limit=20')
            .set('Authorization', `Bearer ${adminToken}`)
            .expect(200);

        expect(listRes.body.items.length).toBe(1);
        expect(listRes.body.items[0]._id).toBe(feedbackId);

        const updateRes = await request(app.getHttpServer())
            .patch(`/admin-api/feedback/${feedbackId}/status`)
            .set('Authorization', `Bearer ${adminToken}`)
            .send({ status: 'resolved', resolvedMethod: '后台确认问题已修复' })
            .expect(200);

        expect(updateRes.body.status).toBe('resolved');
    });

    it('普通用户列表和详情公开真人反馈，并可切换我的优先排序', async () => {
        const { userToken } = await seedUsers();
        const { token: otherUserToken } = await registerUser({
            username: 'player-feedback-2',
            email: 'player-feedback-2@example.com',
            code: '778899',
        });

        const ownFeedbackRes = await request(app.getHttpServer())
            .post('/feedback')
            .set('Authorization', `Bearer ${userToken}`)
            .send({
                content: 'user own feedback',
                type: 'bug',
                severity: 'medium',
                gameName: 'smashup',
                clientContext: { gameId: 'smashup' },
            })
            .expect(201);

        const otherFeedbackRes = await request(app.getHttpServer())
            .post('/feedback')
            .set('Authorization', `Bearer ${otherUserToken}`)
            .send({
                content: 'other user feedback',
                type: 'bug',
                severity: 'medium',
                gameName: 'tictactoe',
                clientContext: { gameId: 'tictactoe' },
            })
            .expect(201);

        await feedbackModel.findByIdAndUpdate(ownFeedbackRes.body._id, { createdAt: new Date('2026-03-14T10:00:00.000Z') });
        await feedbackModel.findByIdAndUpdate(otherFeedbackRes.body._id, { createdAt: new Date('2026-03-14T11:00:00.000Z') });

        const listRes = await request(app.getHttpServer())
            .get('/admin-api/feedback?limit=20')
            .set('Authorization', `Bearer ${userToken}`)
            .expect(200);

        expect(listRes.body.items).toHaveLength(2);
        expect(listRes.body.items[0]._id).toBe(otherFeedbackRes.body._id);
        const ownRow = listRes.body.items.find((item: { _id: string }) => item._id === ownFeedbackRes.body._id);
        expect(ownRow?.canManage).toBe(true);
        await request(app.getHttpServer())
            .get(`/admin-api/feedback/${ownFeedbackRes.body._id as string}`)
            .set('Authorization', `Bearer ${userToken}`)
            .expect(200);
        await request(app.getHttpServer())
            .get(`/admin-api/feedback/${otherFeedbackRes.body._id as string}`)
            .set('Authorization', `Bearer ${userToken}`)
            .expect(200);

        const preferMineListRes = await request(app.getHttpServer())
            .get('/admin-api/feedback?limit=20&preferMine=true')
            .set('Authorization', `Bearer ${userToken}`)
            .expect(200);

        expect(preferMineListRes.body.items).toHaveLength(2);
        expect(preferMineListRes.body.items[0]._id).toBe(ownFeedbackRes.body._id);

        await request(app.getHttpServer())
            .patch(`/admin-api/feedback/${ownFeedbackRes.body._id as string}/status`)
            .set('Authorization', `Bearer ${userToken}`)
            .send({ status: 'resolved', resolvedMethod: '本人确认并记录解决方式' })
            .expect(200);

        await request(app.getHttpServer())
            .patch(`/admin-api/feedback/${otherFeedbackRes.body._id as string}/status`)
            .set('Authorization', `Bearer ${userToken}`)
            .send({ status: 'resolved', resolvedMethod: '公开处理说明' })
            .expect(200);
    });

    it('developer 可读取和更新其他平台游戏的真人反馈', async () => {
        const { adminToken, developerToken, userToken } = await seedUsers();

        const ownFeedbackRes = await request(app.getHttpServer())
            .post('/feedback')
            .set('Authorization', `Bearer ${userToken}`)
            .send({
                content: 'developer visible feedback',
                type: 'bug',
                severity: 'medium',
                gameName: 'smashup',
                actionLog: '[12:30] P1: trigger ability',
                clientContext: {
                    gameId: 'smashup',
                },
            })
            .expect(201);

        const otherFeedbackRes = await request(app.getHttpServer())
            .post('/feedback')
            .set('Authorization', `Bearer ${userToken}`)
            .send({
                content: 'developer hidden feedback',
                type: 'bug',
                severity: 'medium',
                gameName: 'tictactoe',
                actionLog: '[12:31] P1: trigger ability',
                clientContext: {
                    gameId: 'tictactoe',
                },
            })
            .expect(201);

        const ownFeedbackId = ownFeedbackRes.body._id as string;
        const otherFeedbackId = otherFeedbackRes.body._id as string;

        const listRes = await request(app.getHttpServer())
            .get('/admin-api/feedback?limit=20')
            .set('Authorization', `Bearer ${developerToken}`)
            .expect(200);

        expect(listRes.body.items).toHaveLength(2);
        const visibleIds = listRes.body.items.map((item: { _id: string }) => item._id);
        expect(visibleIds).toContain(ownFeedbackId);
        const ownRow = listRes.body.items.find((item: { _id: string }) => item._id === ownFeedbackId);
        expect(ownRow?.canManage).toBe(true);
        await request(app.getHttpServer())
            .get(`/admin-api/feedback/${ownFeedbackId}`)
            .set('Authorization', `Bearer ${developerToken}`)
            .expect(200);
        await request(app.getHttpServer())
            .get(`/admin-api/feedback/${otherFeedbackId}`)
            .set('Authorization', `Bearer ${developerToken}`)
            .expect(200);

        const updateRes = await request(app.getHttpServer())
            .patch(`/admin-api/feedback/${ownFeedbackId}/status`)
            .set('Authorization', `Bearer ${developerToken}`)
            .send({ status: 'resolved', resolvedMethod: '负责游戏已完成修复' })
            .expect(200);

        expect(updateRes.body.status).toBe('resolved');

        await request(app.getHttpServer())
            .patch(`/admin-api/feedback/${otherFeedbackId}/status`)
            .set('Authorization', `Bearer ${developerToken}`)
            .send({ status: 'resolved', resolvedMethod: '公开处理说明' })
            .expect(200);

        const adminListRes = await request(app.getHttpServer())
            .get('/admin-api/feedback?limit=20')
            .set('Authorization', `Bearer ${adminToken}`)
            .expect(200);

        const ownFeedback = adminListRes.body.items.find((item: { _id: string }) => item._id === ownFeedbackId);
        const otherFeedback = adminListRes.body.items.find((item: { _id: string }) => item._id === otherFeedbackId);
        expect(ownFeedback?.status).toBe('resolved');
        expect(otherFeedback?.status).toBe('resolved');
    });

    it('developer 的 own scope 只包含 USER 反馈，历史 SYSTEM 同 userId 不可读取或修改', async () => {
        const { adminToken, developerToken, developerId } = await seedUsers();
        const systemId = new Types.ObjectId();
        await feedbackModel.create({
            _id: systemId,
            content: 'developer-owned-id-system-canary',
            type: 'bug',
            severity: 'high',
            status: 'open',
            source: 'client-window-error',
            reporterType: 'system',
            userId: new Types.ObjectId(developerId),
            gameName: 'qidahen',
            gameId: 'qidahen',
        });

        const [developerList, developerMine, developerSummary] = await Promise.all([
            request(app.getHttpServer())
                .get('/admin-api/feedback?status=open&limit=20')
                .set('Authorization', 'Bearer ' + developerToken)
                .expect(200),
            request(app.getHttpServer())
                .get('/admin-api/feedback?mineOnly=true&limit=20')
                .set('Authorization', 'Bearer ' + developerToken)
                .expect(200),
            request(app.getHttpServer())
                .get('/admin-api/feedback?summaryOnly=true&status=open&limit=20')
                .set('Authorization', 'Bearer ' + developerToken)
                .expect(200),
        ]);
        expect(developerList.body.items).toHaveLength(0);
        expect(developerMine.body.items).toHaveLength(0);
        expect(developerSummary.body.items).toHaveLength(0);
        await request(app.getHttpServer())
            .get('/admin-api/feedback/' + systemId.toString())
            .set('Authorization', 'Bearer ' + developerToken)
            .expect(404);
        await request(app.getHttpServer())
            .patch('/admin-api/feedback/' + systemId.toString() + '/status')
            .set('Authorization', 'Bearer ' + developerToken)
            .send({ status: 'resolved', resolvedMethod: '越权尝试不应成功' })
            .expect(404);
        const deniedDelete = await request(app.getHttpServer())
            .delete('/admin-api/feedback/' + systemId.toString())
            .set('Authorization', 'Bearer ' + developerToken)
            .expect(200);
        expect(deniedDelete.body.ok).toBe(false);
        expect(await feedbackModel.exists({ _id: systemId })).toBeTruthy();
        await request(app.getHttpServer())
            .get('/admin-api/feedback/' + systemId.toString())
            .set('Authorization', 'Bearer ' + adminToken)
            .expect(200);
    });

    it('admin 列表支持严重程度筛选、分页，并返回调试上下文', async () => {
        const { adminToken, userToken } = await seedUsers();

        await request(app.getHttpServer())
            .post('/feedback')
            .set('Authorization', `Bearer ${userToken}`)
            .send({
                content: '低优先级反馈',
                type: 'other',
                severity: 'low',
                gameName: 'tictactoe',
            })
            .expect(201);

        await request(app.getHttpServer())
            .post('/feedback')
            .set('Authorization', `Bearer ${userToken}`)
            .send({
                content: '第一个严重问题',
                type: 'bug',
                severity: 'critical',
                gameName: 'smashup',
                actionLog: JSON.stringify([{ timestamp: 1, actorId: '1', kind: 'PLAY_CARD', event: { type: 'CARD_PLAYED' } }]),
                clientContext: {
                    route: '/play/smashup/match/abc',
                    mode: 'online',
                    matchId: 'abc',
                    playerId: '0',
                    gameId: 'smashup',
                },
                errorContext: {
                    name: 'TypeError',
                    message: 'Cannot read properties of undefined',
                    source: 'react.error_boundary',
                },
            })
            .expect(201);

        await request(app.getHttpServer())
            .post('/feedback')
            .set('Authorization', `Bearer ${userToken}`)
            .send({
                content: '第二个严重问题',
                type: 'bug',
                severity: 'critical',
                gameName: 'smashup',
                actionLog: '[12:05] P1: trigger ability',
            })
            .expect(201);

        const listRes = await request(app.getHttpServer())
            .get('/admin-api/feedback?severity=critical&page=2&limit=1')
            .set('Authorization', `Bearer ${adminToken}`)
            .expect(200);

        expect(listRes.body.total).toBe(2);
        expect(listRes.body.page).toBe(2);
        expect(listRes.body.limit).toBe(1);
        expect(listRes.body.items).toHaveLength(1);
        expect(listRes.body.items[0].content).toBe('第一个严重问题');
        expect(listRes.body.items[0].clientContext?.matchId).toBe('abc');
        expect(listRes.body.items[0].errorContext?.name).toBe('TypeError');
    });

    it('admin 列表支持 reporterType/source 过滤并兼容 legacy watchdog', async () => {
        const { adminToken } = await seedUsers();

        await request(app.getHttpServer())
            .post('/internal/feedback/system')
            .set('X-Internal-Feedback-Token', INTERNAL_FEEDBACK_TOKEN)
            .send({
                content: 'system watchdog',
                source: 'online-ai-watchdog',
                type: 'bug',
                severity: 'high',
            })
            .expect(201);

        const legacy = await feedbackModel.collection.insertOne({
            content: '[system][online-ai-watchdog] legacy',
            type: 'bug',
            severity: 'high',
            gameName: 'smashup',
            contactInfo: 'system:online-ai-watchdog',
            diagnosticPacket: {
                schemaVersion: 1,
                captureId: 'legacy-replayability-capture-canary',
                source: 'server',
                collectionStatus: 'partial',
                replayability: 'unreplayable',
                missingFields: ['snapshots.before'],
            },
            errorContext: {
                source: 'online-ai-watchdog',
                name: 'unsatisfiable-interaction-auto-skipped',
            },
            createdAt: new Date(),
            updatedAt: new Date(),
        });

        const listRes = await request(app.getHttpServer())
            .get('/admin-api/feedback?reporterType=system&source=online-ai-watchdog&limit=20')
            .set('Authorization', `Bearer ${adminToken}`)
            .expect(200);

        expect(listRes.body.items).toHaveLength(2);
        const legacyItem = listRes.body.items.find((item: { content: string }) => item.content.includes('legacy'));
        expect(legacyItem?.reporterType).toBe('system');
        expect(legacyItem?.source).toBe('online-ai-watchdog');
        expect(legacyItem?.diagnosticReplayability).toBe('unreplayable');

        const anonymousLegacyList = await request(app.getHttpServer())
            .get('/admin-api/feedback?reporterType=system&source=online-ai-watchdog&limit=20')
            .expect(200);
        const anonymousLegacy = anonymousLegacyList.body.items.find(
            (item: { _id: string }) => item._id === String(legacy.insertedId),
        );
        expect(anonymousLegacy).toMatchObject({ reporterType: 'system', canUpdateStatus: false });
        expect(anonymousLegacy.content).toBeUndefined();
        expect(anonymousLegacy.diagnosticReplayability).toBeUndefined();
        expect(JSON.stringify(anonymousLegacyList.body)).not.toContain('legacy-replayability-capture-canary');

        const anonymousLegacySummary = await request(app.getHttpServer())
            .get('/admin-api/feedback?reporterType=system&source=online-ai-watchdog&summaryOnly=true&limit=20')
            .expect(200);
        const anonymousLegacySummaryItem = anonymousLegacySummary.body.items.find(
            (item: { _id: string }) => item._id === String(legacy.insertedId),
        );
        expect(anonymousLegacySummaryItem).toMatchObject({ reporterType: 'system', canUpdateStatus: false });
        expect(anonymousLegacySummaryItem.diagnosticReplayability).toBeUndefined();

        const anonymousLegacyDetail = await request(app.getHttpServer())
            .get(`/admin-api/feedback/${String(legacy.insertedId)}`)
            .expect(200);
        expect(anonymousLegacyDetail.body.diagnosticReplayability).toBeUndefined();
    });

    it('admin 列表筛选 user 时应排除历史错标的公开自动反馈，并可按 system/source 查到', async () => {
        const { adminToken, userToken } = await seedUsers();

        await request(app.getHttpServer())
            .post('/feedback')
            .set('Authorization', `Bearer ${userToken}`)
            .send({
                content: '正常用户反馈',
                type: 'bug',
                severity: 'medium',
                gameName: 'smashup',
                source: 'feedback-modal',
            })
            .expect(201);

        await feedbackModel.collection.insertOne({
            content: '[auto][window.error] 历史错标样本',
            type: 'bug',
            severity: 'high',
            reporterType: 'user',
            source: 'client-window-error',
            autoReportKind: 'window-error',
            gameName: 'client',
            createdAt: new Date(),
            updatedAt: new Date(),
        });

        const userListRes = await request(app.getHttpServer())
            .get('/admin-api/feedback?reporterType=user&limit=20')
            .set('Authorization', `Bearer ${adminToken}`)
            .expect(200);

        expect(userListRes.body.items).toHaveLength(1);
        expect(userListRes.body.items[0].content).toBe('正常用户反馈');

        const systemListRes = await request(app.getHttpServer())
            .get('/admin-api/feedback?reporterType=system&source=client-window-error&limit=20')
            .set('Authorization', `Bearer ${adminToken}`)
            .expect(200);

        expect(systemListRes.body.items).toHaveLength(1);
        expect(systemListRes.body.items[0].content).toBe('[auto][window.error] 历史错标样本');
        expect(systemListRes.body.items[0].reporterType).toBe('system');
        expect(systemListRes.body.items[0].source).toBe('client-window-error');
    });

    it('admin 列表支持按时间正序排序', async () => {
        const { adminToken, userToken } = await seedUsers();

        const olderRes = await request(app.getHttpServer())
            .post('/feedback')
            .set('Authorization', `Bearer ${userToken}`)
            .send({
                content: 'older feedback',
                type: 'bug',
                severity: 'medium',
                gameName: 'smashup',
                actionLog: '[11:00] older',
            })
            .expect(201);

        const newerRes = await request(app.getHttpServer())
            .post('/feedback')
            .set('Authorization', `Bearer ${userToken}`)
            .send({
                content: 'newer feedback',
                type: 'bug',
                severity: 'medium',
                gameName: 'smashup',
                actionLog: '[12:00] newer',
            })
            .expect(201);

        await feedbackModel.findByIdAndUpdate(olderRes.body._id, { createdAt: new Date('2026-03-14T10:00:00.000Z') });
        await feedbackModel.findByIdAndUpdate(newerRes.body._id, { createdAt: new Date('2026-03-14T11:00:00.000Z') });

        const listRes = await request(app.getHttpServer())
            .get('/admin-api/feedback?sort=oldest&limit=20')
            .set('Authorization', `Bearer ${adminToken}`)
            .expect(200);

        expect(listRes.body.items).toHaveLength(2);
        expect(listRes.body.items[0].content).toBe('older feedback');
        expect(listRes.body.items[1].content).toBe('newer feedback');
    });

    it('首页诊断只保留路由分类，不保存搜索内容或其它路径', async () => {
        const { adminToken } = await seedUsers();
        for (const [route, expected] of [['/?search=private-canary#secret', '/'], ['/private-canary?search=secret', undefined]] as const) {
            const result = await request(app.getHttpServer()).post('/feedback').send({
                content: '首页异常', type: 'bug', severity: 'high', gameName: 'client',
                clientContext: { route, gameId: 'client' },
            }).expect(201);
            const saved = await feedbackModel.findById(result.body._id).lean();
            const detail = await request(app.getHttpServer()).get(`/admin-api/feedback/${result.body._id}`).set('Authorization', `Bearer ${adminToken}`).expect(200);
            expect(result.body.clientContext?.route).toBe(expected);
            expect(saved?.clientContext?.route).toBe(expected);
            expect(detail.body.clientContext?.route).toBe(expected);
            expect(JSON.stringify(saved?.clientContext)).not.toContain('private-canary');
            expect(JSON.stringify(saved?.clientContext)).not.toContain('secret');
        }
    });

    it('bug 类型不附带 actionLog 或 stateSnapshot 也允许提交', async () => {
        const { userToken } = await seedUsers();

        const acceptedWithoutDiagnostic = await request(app.getHttpServer())
            .post('/feedback')
            .set('Authorization', `Bearer ${userToken}`)
            .send({
                content: '缺少调试信息',
                type: 'bug',
                severity: 'high',
                gameName: 'smashup',
            })
            .expect(201);

        expect(acceptedWithoutDiagnostic.body.type).toBe('bug');
        expect(acceptedWithoutDiagnostic.body.actionLog).toBeUndefined();
        expect(acceptedWithoutDiagnostic.body.stateSnapshot).toBeUndefined();

        const accepted = await request(app.getHttpServer())
            .post('/feedback')
            .set('Authorization', `Bearer ${userToken}`)
            .send({
                content: '携带日志',
                type: 'bug',
                severity: 'high',
                gameName: 'smashup',
                actionLog: JSON.stringify([{ timestamp: 1, actorId: '1', kind: 'PLAY_CARD', event: { type: 'CARD_PLAYED' } }]),
                clientContext: {
                    failedAsset: { path: '/assets/GameRulesDocumentLink-AbCd1234.css', observedAt: '2026-11-22T01:02:03.000Z', responseStatus: 404, probeResult: 'response', probeStatus: 200, probeRedirected: false, privateField: 'private-canary' },
                    route: '/play/smashup/match/abc',
                    mode: 'online',
                    matchId: 'abc',
                    playerId: '0',
                    gameId: 'smashup',
                    appVersion: 'dev',
                    appCommitSha: 'abc123def456',
                    appBuildTime: '2026-06-19T10:00:00.000Z',
                    appReleaseChannel: 'production',
                    userAgent: 'vitest',
                    viewport: { width: 1280, height: 720 },
                    language: 'zh-CN',
                    timezone: 'Asia/Shanghai',
                    activeElement: {
                        tagName: 'button',
                        testId: 'confirm-play',
                        text: '确认出牌',
                    },
                    lastUserAction: {
                        type: 'click',
                        at: '2026-06-20T08:00:00.000Z',
                        target: {
                            tagName: 'button',
                            testId: 'confirm-play',
                        },
                    },
                    recentUserActions: [
                        {
                            type: 'pointerdown',
                            at: '2026-06-20T07:59:59.000Z',
                            target: { tagName: 'button', testId: 'confirm-play' },
                        },
                        {
                            type: 'click',
                            at: '2026-06-20T08:00:00.000Z',
                            target: { tagName: 'button', testId: 'confirm-play' },
                        },
                    ],
                    lastRouteChange: {
                        from: '/play/smashup/match/abc?seat=0',
                        to: '/play/smashup/match/abc?seat=0&step=confirm',
                        trigger: 'pushState',
                        at: '2026-06-20T08:00:01.000Z',
                    },
                    recentRouteChanges: [
                        {
                            to: '/play/smashup/match/abc?seat=0',
                            trigger: 'init',
                            at: '2026-06-20T07:59:58.000Z',
                        },
                        {
                            from: '/play/smashup/match/abc?seat=0',
                            to: '/play/smashup/match/abc?seat=0&step=confirm',
                            trigger: 'pushState',
                            at: '2026-06-20T08:00:01.000Z',
                        },
                    ],
                    pageFlags: {
                        isGamePage: true,
                        hasModalOpen: true,
                        gameId: 'smashup',
                        mobileLayoutPreset: 'board-shell',
                    },
                },
                errorContext: {
                    message: 'Cannot read properties of undefined',
                    name: 'TypeError',
                    stack: 'TypeError: ...',
                    source: 'react.error_boundary',
                    jsStack: 'TypeError: ...\n    at CardPanel (https://easyboardgame.top/assets/index-AbCd1234.js:12:345)',
                    componentStack: '\n    at CardPanel\n    at MatchRoomWithAudio',
                },
            })
            .expect(201);

        expect(accepted.body.type).toBe('bug');
        expect(accepted.body.actionLog).toContain('PLAY_CARD');
        expect(accepted.body.clientContext?.matchId).toBe('abc');
        expect(accepted.body.clientContext?.route).toBe('/play/:game/match');
        expect(accepted.body.clientContext?.appCommitSha).toBe('abc123def456');
        expect(accepted.body.clientContext?.appBuildTime).toBe('2026-06-19T10:00:00.000Z');
        expect(accepted.body.clientContext?.appReleaseChannel).toBe('production');
        const savedContext = (await feedbackModel.findById(accepted.body._id).lean())?.clientContext;
        expect(savedContext?.failedAsset).toEqual({ path: '/assets/GameRulesDocumentLink-AbCd1234.css', observedAt: '2026-11-22T01:02:03.000Z', responseStatus: 404, probeResult: 'response', probeStatus: 200, probeRedirected: false });
        expect(accepted.body.clientContext?.failedAsset).toEqual(savedContext?.failedAsset);
        expect(accepted.body.clientContext?.activeElement?.testId).toBeUndefined();
        expect(accepted.body.clientContext?.activeElement?.tagName).toBe('button');
        expect(accepted.body.clientContext?.lastUserAction?.type).toBe('click');
        expect(accepted.body.clientContext?.recentUserActions).toHaveLength(2);
        expect(accepted.body.clientContext?.lastRouteChange?.trigger).toBe('pushState');
        expect(accepted.body.clientContext?.recentRouteChanges).toHaveLength(2);
        expect(accepted.body.clientContext?.pageFlags?.isGamePage).toBe(true);
        expect(accepted.body.errorContext?.name).toBe('TypeError');
        expect(accepted.body.errorContext?.location).toEqual({ bundle: 'AbCd1234', line: 12, column: 345 });
        expect(accepted.body.errorContext?.jsStack).toBeUndefined();
        expect(accepted.body.errorContext?.componentStack).toBeUndefined();
    });

    it('admin 可删除单条反馈并批量删除命中的反馈', async () => {
        const { adminToken, userToken } = await seedUsers();

        const firstRes = await request(app.getHttpServer())
            .post('/feedback')
            .set('Authorization', `Bearer ${userToken}`)
            .send({
                content: 'delete-one',
                type: 'other',
                severity: 'low',
                gameName: 'tictactoe',
            })
            .expect(201);
        const secondRes = await request(app.getHttpServer())
            .post('/feedback')
            .set('Authorization', `Bearer ${userToken}`)
            .send({
                content: 'bulk-id-a',
                type: 'bug',
                severity: 'medium',
                gameName: 'smashup',
                actionLog: '[12:10] A',
            })
            .expect(201);
        const thirdRes = await request(app.getHttpServer())
            .post('/feedback')
            .set('Authorization', `Bearer ${userToken}`)
            .send({
                content: 'bulk-id-b',
                type: 'bug',
                severity: 'medium',
                gameName: 'smashup',
                actionLog: '[12:11] B',
            })
            .expect(201);
        const fourthRes = await request(app.getHttpServer())
            .post('/feedback')
            .set('Authorization', `Bearer ${userToken}`)
            .send({
                content: 'bulk-filter-target',
                type: 'bug',
                severity: 'high',
                gameName: 'smashup',
                actionLog: '[12:12] C',
            })
            .expect(201);

        const deleteOneRes = await request(app.getHttpServer())
            .delete(`/admin-api/feedback/${firstRes.body._id as string}`)
            .set('Authorization', `Bearer ${adminToken}`)
            .expect(200);

        expect(deleteOneRes.body.ok).toBe(true);
        expect(await feedbackModel.countDocuments({ _id: firstRes.body._id })).toBe(0);

        const bulkDeleteRes = await request(app.getHttpServer())
            .post('/admin-api/feedback/bulk-delete')
            .set('Authorization', `Bearer ${adminToken}`)
            .send({ ids: [secondRes.body._id, thirdRes.body._id] })
            .expect(201);

        expect(bulkDeleteRes.body).toMatchObject({
            requested: 2,
            deleted: 2,
        });
        expect(await feedbackModel.countDocuments({ _id: { $in: [secondRes.body._id, thirdRes.body._id] } })).toBe(0);

        const bulkFilterRes = await request(app.getHttpServer())
            .post('/admin-api/feedback/bulk-delete-by-filter')
            .set('Authorization', `Bearer ${adminToken}`)
            .send({ severity: 'high' })
            .expect(201);

        expect(bulkFilterRes.body).toMatchObject({
            requested: 1,
            deleted: 1,
        });
        expect(await feedbackModel.countDocuments({ _id: fourthRes.body._id })).toBe(0);
        expect(await feedbackModel.countDocuments({})).toBe(0);
    });
});
