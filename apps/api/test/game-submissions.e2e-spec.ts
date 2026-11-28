// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { CacheModule } from '@nestjs/cache-manager';
import { ValidationPipe, type INestApplication } from '@nestjs/common';
import { getModelToken, MongooseModule } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { MongoMemoryServer } from 'mongodb-memory-server';
import type { Model } from 'mongoose';
import request from 'supertest';
import sharp from 'sharp';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strToU8, unzipSync, zipSync } from 'fflate';
import { AuthModule } from '../src/modules/auth/auth.module';
import { AuthService } from '../src/modules/auth/auth.service';
import { User, type UserDocument } from '../src/modules/auth/schemas/user.schema';
import { UgcModule } from '../src/modules/ugc/ugc.module';
import { GameSubmission, type GameSubmissionDocument } from '../src/modules/ugc/schemas/game-submission.schema';
import { ExternalGamesService } from '../src/modules/ugc/external-games.service';
import { UGCStorageService } from '../../../src/server/storage/UGCStorageService';
import { GameSubmissionsService } from '../src/modules/ugc/game-submissions.service';
import { ExternalGameRecord, type ExternalGameDocument } from '../src/modules/ugc/schemas/external-game.schema';
import { GlobalHttpExceptionFilter } from '../src/shared/filters/http-exception.filter';

// Real local HTTP, filesystem and Mongo contract; never publish or call external storage.
describe('外部游戏投稿 HTTP 与本地持久化', () => {
    let app: INestApplication;
    let mongo: MongoMemoryServer;
    let storageRoot: string;
    let auth: AuthService;
    let users: Model<UserDocument>;
    let submissions: Model<GameSubmissionDocument>;
    let cover: Buffer;
    const originalStorageEnv = Object.fromEntries(
        ['UGC_STORAGE_MODE', 'UGC_LOCAL_PATH', 'UGC_PUBLIC_URL_BASE'].map(key => [key, process.env[key]]),
    );
    const draft = { name: '本地测试桌游', url: 'https://example.com/game', category: 'card',
        minPlayers: 2, maxPlayers: 4, durationMinutes: 20, author: '本地测试作者', description: '仅用于隔离测试', rules: '测试规则' };
    const register = async (name: string) => {
        const email = `${name}@example.com`, code = '135790';
        await auth.storeEmailCode(email, code);
        const response = await request(app.getHttpServer()).post('/auth/register')
            .send({ username: name, email, code, password: 'pass1234' }).expect(201);
        return { token: response.body.token as string, id: response.body.user.id as string };
    };
    const api = () => request(app.getHttpServer());

    beforeAll(async () => {
        storageRoot = await mkdtemp(join(tmpdir(), 'boardgame-submission-test-'));
        process.env.UGC_STORAGE_MODE = 'local';
        process.env.UGC_LOCAL_PATH = storageRoot;
        process.env.UGC_PUBLIC_URL_BASE = '/assets';
        mongo = await MongoMemoryServer.create({ instance: { args: process.platform === 'win32' ? [] : ['--nounixsocket'] } });
        const module = await Test.createTestingModule({ imports: [CacheModule.register({ isGlobal: true }),
            MongooseModule.forRoot(mongo.getUri()), AuthModule, UgcModule] }).compile();
        app = module.createNestApplication();
        app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
        app.useGlobalFilters(new GlobalHttpExceptionFilter());
        await app.init();
        auth = module.get(AuthService);
        users = module.get(getModelToken(User.name));
        submissions = module.get(getModelToken(GameSubmission.name));
        cover = await sharp({ create: { width: 16, height: 16, channels: 3, background: '#346789' } }).png().toBuffer();
    });
    beforeEach(async () => { await Promise.all([users.deleteMany({}), submissions.deleteMany({})]); });
    afterAll(async () => {
        try { if (app) await app.close(); }
        finally {
            try { if (mongo) await mongo.stop(); }
            finally {
                try { if (storageRoot) await rm(storageRoot, { recursive: true, force: true }); }
                finally {
                    for (const [key, value] of Object.entries(originalStorageEnv)) {
                        if (value === undefined) delete process.env[key]; else process.env[key] = value;
                    }
                }
            }
        }
    });

    it('未登录不能列出或创建投稿', async () => {
        await api().get('/ugc/submissions').expect(401);
        await api().post('/ugc/submissions').send(draft).expect(401);
        expect(await submissions.countDocuments()).toBe(0);
    });

    it('投稿者可以发布更新日志，其他账户不能代发', async () => {
        const owner = await register('log-owner'), other = await register('log-other');
        const submission = await api().post('/ugc/submissions').auth(owner.token, { type: 'bearer' }).send(draft).expect(201);
        const published = await api().post(`/ugc/submissions/${submission.body.submissionId}/submit`).auth(owner.token, { type: 'bearer' }).expect(201);
        const gameId = published.body.gameId as string;
        const payload = { gameId, title: '修复连接', content: '改善多人连接体验' };
        await api().post(`/ugc/creator-changelogs/${gameId}`).auth(other.token, { type: 'bearer' }).send(payload).expect(403);
        await api().post(`/ugc/creator-changelogs/${gameId}`).auth(owner.token, { type: 'bearer' }).send(payload).expect(201);
        const logs = app.get<Model<{ gameId: string; title: string }>>(getModelToken('GameChangelog'));
        expect(await logs.countDocuments({ gameId, title: payload.title })).toBe(1);
    });

    it('游戏反馈消息只推给对应投稿者，不泄露给其他创作者', async () => {
        const owner = await register('feedback-owner'), other = await register('feedback-other');
        const submission = await api().post('/ugc/submissions').auth(owner.token, { type: 'bearer' }).send(draft).expect(201);
        const published = await api().post(`/ugc/submissions/${submission.body.submissionId}/submit`).auth(owner.token, { type: 'bearer' }).expect(201);
        const gameId = published.body.gameId as string;
        const feedback = app.get<Model<{ gameId: string; content: string }>>(getModelToken('Feedback'));
        await feedback.create({ gameId, content: '游戏连接异常', externalPublic: true } as never);
        const own = await api().get('/ugc/creator-feedback').auth(owner.token, { type: 'bearer' }).expect(200);
        expect(own.body.notifications).toEqual(expect.arrayContaining([expect.objectContaining({ gameId, content: '游戏连接异常' })]));
        const theirs = await api().get('/ugc/creator-feedback').auth(other.token, { type: 'bearer' }).expect(200);
        expect(theirs.body.notifications).toEqual([]);
        await api().get('/ugc/creator-feedback').expect(401);
    });

    it('房主上报结果后生成最高分榜，重复重试安全且禁止其他人提交', async () => {
        const owner = await register('score-owner'), player = await register('score-player'), outsider = await register('score-outsider');
        const submission = await api().post('/ugc/submissions').auth(owner.token, { type: 'bearer' }).send(draft).expect(201);
        const published = await api().post(`/ugc/submissions/${submission.body.submissionId}/submit`).auth(owner.token, { type: 'bearer' }).expect(201);
        const gameId = published.body.gameId as string;
        const rooms = app.get<Model<Record<string, unknown>>>(getModelToken('ExternalRoomRecord'));
        const roomId = 'test-score-room';
        await rooms.create({ roomId, gameId, title: draft.name, entry: draft.url, capacity: 2, started: true, native: false,
            members: [{ userId: owner.id, seatId: 'a', displayName: '房主', ready: true }, { userId: player.id, seatId: 'b', displayName: '玩家', ready: true }], expiresAt: new Date(Date.now() + 60000) });
        const results = [{ seatId: 'a', score: 12 }, { seatId: 'b', score: 23 }];
        await api().post(`/ugc/external-results/${roomId}`).auth(outsider.token, { type: 'bearer' }).send({ results }).expect(403);
        await api().post(`/ugc/external-results/${roomId}`).auth(owner.token, { type: 'bearer' }).send({ results }).expect(201);
        await api().post(`/ugc/external-results/${roomId}`).auth(owner.token, { type: 'bearer' }).send({ results }).expect(201);
        await api().post(`/ugc/external-results/${roomId}`).auth(owner.token, { type: 'bearer' }).send({ results: [{ seatId: 'a', score: 99 }, results[1]] }).expect(409);
        const ranking = await api().get(`/ugc/external-results/${gameId}`).expect(200);
        expect(ranking.body.leaderboard).toEqual([{ name: '玩家', score: 23, games: 1 }, { name: '房主', score: 12, games: 1 }]);
        await api().post(`/ugc/creator-changelogs/${gameId}`).auth(owner.token, { type: 'bearer' }).send({ gameId, title: '更新', content: '说明' }).expect(201);
        await api().delete(`/ugc/submissions/${submission.body.submissionId}`).auth(owner.token, { type: 'bearer' }).expect(200);
        const scores = app.get<Model<{ gameId: string }>>(getModelToken('ExternalGameResult'));
        const logs = app.get<Model<{ gameId: string }>>(getModelToken('GameChangelog'));
        expect(await scores.countDocuments({ gameId })).toBe(0);
        expect(await logs.countDocuments({ gameId })).toBe(0);
    });

    it('同名作品按投稿及游戏编号隔离，后台展示真实上传者与上传时间', async () => {
        const ownerA = await register('duplicate-owner-a'), ownerB = await register('duplicate-owner-b'), admin = await register('duplicate-admin');
        await users.updateOne({ _id: admin.id }, { $set: { role: 'admin' } });
        const create = async (token: string) => {
            const submission = await api().post('/ugc/submissions').auth(token, { type: 'bearer' }).send(draft).expect(201);
            const published = await api().post(`/ugc/submissions/${submission.body.submissionId}/submit`).auth(token, { type: 'bearer' }).expect(201);
            return { submissionId: submission.body.submissionId as string, createdAt: submission.body.createdAt as string, gameId: published.body.gameId as string };
        };
        const first = await create(ownerA.token), second = await create(ownerB.token);
        expect(first.gameId).not.toBe(second.gameId);
        const queue = await api().get('/ugc/creator-review').auth(admin.token, { type: 'bearer' }).expect(200);
        expect(queue.body.games).toContainEqual(expect.objectContaining({ gameId: first.gameId, submissionId: first.submissionId, uploaderName: 'duplicate-owner-a', uploadedAt: first.createdAt }));
        expect(queue.body.games).toContainEqual(expect.objectContaining({ gameId: second.gameId, submissionId: second.submissionId, uploaderName: 'duplicate-owner-b', uploadedAt: second.createdAt }));
        await api().delete(`/ugc/creator-review/games/${first.gameId}`).auth(admin.token, { type: 'bearer' }).expect(200);
        await api().get(`/ugc/external-games/${first.gameId}`).expect(404);
        expect((await api().get(`/ugc/external-games/${second.gameId}`).expect(200)).body.gameId).toBe(second.gameId);
        expect((await api().get('/ugc/submissions').auth(ownerB.token, { type: 'bearer' }).expect(200)).body.items).toContainEqual(expect.objectContaining({ submissionId: second.submissionId }));
    });

    it('彻底删除网页 ZIP 的全部版本与附件，其他同名作品不受影响且可重新上传', async () => {
        const saved = Object.fromEntries(['EXTERNAL_WEB_GAME_ROOT', 'EXTERNAL_WEB_GAME_ORIGIN', 'EXTERNAL_WEB_GAME_PORT', 'EXTERNAL_WEB_GAME_FRAME_ANCESTORS'].map(key => [key, process.env[key]]));
        const hostRoot = await mkdtemp(join(tmpdir(), 'boardgame-purge-zip-'));
        process.env.EXTERNAL_WEB_GAME_ROOT = hostRoot;
        process.env.EXTERNAL_WEB_GAME_ORIGIN = 'http://127.0.0.1';
        delete process.env.EXTERNAL_WEB_GAME_PORT; delete process.env.EXTERNAL_WEB_GAME_FRAME_ANCESTORS;
        try {
            const firstOwner = await register('zip-purge-owner'), secondOwner = await register('zip-purge-other');
            const data = { ...draft }; const { url: _url, ...fields } = data;
            const zip = (text: string) => Buffer.from(zipSync({ 'index.html': strToU8(text) }));
            const upload = async (token: string, text: string, submissionId?: string) => {
                let req = api().post('/ugc/submissions/web-zip').auth(token, { type: 'bearer' }).field('data', JSON.stringify(fields)).field('name', 'game.zip');
                if (submissionId) req = req.field('submissionId', submissionId);
                const response = await req.attach('file', zip(text), { filename: 'game.zip', contentType: 'application/zip' });
                expect(response.status, JSON.stringify(response.body)).toBe(201);
                return response.body;
            };
            expect(Object.keys(unzipSync(zip('v1')))).toContain('index.html');
            const first = await upload(firstOwner.token, 'v1');
            const firstEndpoint = `/ugc/submissions/${first.submissionId}`;
            await api().post(`${firstEndpoint}/cover`).auth(firstOwner.token, { type: 'bearer' }).attach('file', cover, { filename: 'cover.png', contentType: 'image/png' }).expect(201);
            const firstGame = await api().post(`${firstEndpoint}/submit`).auth(firstOwner.token, { type: 'bearer' }).expect(201);
            await upload(firstOwner.token, 'v2', first.submissionId);
            await api().post(`${firstEndpoint}/submit`).auth(firstOwner.token, { type: 'bearer' }).expect(201);
            const second = await upload(secondOwner.token, 'other');
            const secondGame = await api().post(`/ugc/submissions/${second.submissionId}/submit`).auth(secondOwner.token, { type: 'bearer' }).expect(201);
            const { readdir, stat } = await import('node:fs/promises');
            expect((await readdir(join(hostRoot, first.submissionId))).length).toBe(2);
            await api().delete(firstEndpoint).auth(secondOwner.token, { type: 'bearer' }).expect(404);
            await api().delete(firstEndpoint).auth(firstOwner.token, { type: 'bearer' }).expect(200);
            await expect(stat(join(hostRoot, first.submissionId))).rejects.toMatchObject({ code: 'ENOENT' });
            await expect(stat(join(storageRoot, 'ugc', firstOwner.id, `submission-${first.submissionId}`))).rejects.toMatchObject({ code: 'ENOENT' });
            await api().get(`/ugc/external-games/${firstGame.body.gameId}`).expect(404);
            await api().get(`/ugc/external-games/${secondGame.body.gameId}`).expect(200);
            expect((await stat(join(hostRoot, second.submissionId))).isDirectory()).toBe(true);
            const recreated = await upload(firstOwner.token, 'new');
            expect(recreated.submissionId).not.toBe(first.submissionId);
            const restored = await api().post(`/ugc/submissions/${recreated.submissionId}/submit`).auth(firstOwner.token, { type: 'bearer' }).expect(201);
            expect(restored.body.gameId).not.toBe(firstGame.body.gameId);
        } finally {
            await rm(hostRoot, { recursive: true, force: true });
            for (const [key, value] of Object.entries(saved)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
        }
    });

    it('彻底删除指定投稿及附件，不删除同名作品，原上传者可以重新投稿', async () => {
        const owner = await register('purge-owner'), other = await register('purge-other');
        const make = async (token: string) => {
            const sub = await api().post('/ugc/submissions').auth(token, { type: 'bearer' }).send(draft).expect(201);
            const endpoint = `/ugc/submissions/${sub.body.submissionId}`;
            const asset = await api().post(`${endpoint}/cover`).auth(token, { type: 'bearer' }).attach('file', cover, { filename: 'cover.png', contentType: 'image/png' }).expect(201);
            const game = await api().post(`${endpoint}/submit`).auth(token, { type: 'bearer' }).expect(201);
            return { submissionId: sub.body.submissionId as string, gameId: game.body.gameId as string, coverUrl: asset.body.coverUrl as string };
        };
        const first = await make(owner.token), second = await make(other.token);
        const service = app.get(GameSubmissionsService);
        await expect(service.purge(other.id, first.submissionId)).rejects.toThrow('没有找到');
        await expect(service.purge(owner.id, first.submissionId)).resolves.toEqual({ deleted: true });
        await api().get(`/ugc/external-games/${first.gameId}`).expect(404);
        await expect(readFile(join(storageRoot, 'ugc', owner.id, `submission-${first.submissionId}`, first.coverUrl.split('/').at(-1)!))).rejects.toMatchObject({ code: 'ENOENT' });
        await api().get(`/ugc/external-games/${second.gameId}`).expect(200);
        expect(await readFile(join(storageRoot, 'ugc', other.id, `submission-${second.submissionId}`, second.coverUrl.split('/').at(-1)!))).toBeTruthy();
        expect(await submissions.findOne({ submissionId: first.submissionId })).toBeNull();
        const recreated = await make(owner.token);
        expect(recreated.gameId).not.toBe(first.gameId);
        await api().get(`/ugc/external-games/${recreated.gameId}`).expect(200);
    });

    it('彻底删除清理失败保留可重试记录，不得错误返回成功', async () => {
        const owner = await register('purge-retry-owner');
        const created = await api().post('/ugc/submissions').auth(owner.token, { type: 'bearer' }).send(draft).expect(201);
        const endpoint = `/ugc/submissions/${created.body.submissionId}`;
        await api().post(`${endpoint}/cover`).auth(owner.token, { type: 'bearer' }).attach('file', cover, { filename: 'cover.png', contentType: 'image/png' }).expect(201);
        const game = await api().post(`${endpoint}/submit`).auth(owner.token, { type: 'bearer' }).expect(201);
        const failure = vi.spyOn(UGCStorageService.prototype, 'deleteSubmissionAssets').mockRejectedValueOnce(new Error('模拟存储失败'));
        try {
            await api().delete(endpoint).auth(owner.token, { type: 'bearer' }).expect(500);
            const pending = (await api().get('/ugc/submissions').auth(owner.token, { type: 'bearer' }).expect(200)).body.items.find((item: { submissionId: string }) => item.submissionId === created.body.submissionId);
            expect(pending.deletionPendingAt).toBeTruthy();
            await api().put(endpoint).auth(owner.token, { type: 'bearer' }).send(draft).expect(409);
            await api().get(`/ugc/external-games/${game.body.gameId}`).expect(404);
            await api().delete(endpoint).auth(owner.token, { type: 'bearer' }).expect(200);
            expect(await submissions.findOne({ submissionId: created.body.submissionId })).toBeNull();
        } finally { failure.mockRestore(); }
    });

    it('彻底删除预检拒绝其他作品引用附件，确认后只锁定目标作品', async () => {
        const owner = await register('purge-check-owner'), other = await register('purge-check-other');
        const make = async (token: string, image?: Buffer) => {
            const sub = await api().post('/ugc/submissions').auth(token, { type: 'bearer' }).send(draft).expect(201);
            const endpoint = `/ugc/submissions/${sub.body.submissionId}`;
            let coverUrl = '';
            if (image) coverUrl = (await api().post(`${endpoint}/cover`).auth(token, { type: 'bearer' }).attach('file', image, { filename: 'cover.png', contentType: 'image/png' }).expect(201)).body.coverUrl;
            const game = await api().post(`${endpoint}/submit`).auth(token, { type: 'bearer' }).expect(201);
            return { submissionId: sub.body.submissionId as string, gameId: game.body.gameId as string, coverUrl };
        };
        const first = await make(owner.token, cover), second = await make(other.token);
        const games = app.get<Model<ExternalGameDocument>>(getModelToken(ExternalGameRecord.name));
        const service = app.get(ExternalGamesService);
        await games.updateOne({ gameId: second.gameId }, { $set: { coverUrl: first.coverUrl } });
        await expect(service.prepareSubmissionPurge(first.submissionId, first.gameId)).rejects.toThrow('其他作品仍引用');
        expect((await games.findOne({ gameId: first.gameId }).lean())?.published).toBe(true);
        await games.updateOne({ gameId: second.gameId }, { $set: { coverUrl: '' } });
        await expect(service.prepareSubmissionPurge(first.submissionId, first.gameId)).resolves.toMatchObject({ hasZip: false });
        expect((await games.findOne({ gameId: first.gameId }).lean())?.published).toBe(false);
        expect((await games.findOne({ gameId: second.gameId }).lean())?.published).toBe(true);
        await expect(service.prepareSubmissionPurge(first.submissionId, second.gameId)).rejects.toThrow('关联已变化');
    });

    it('下架后保留投稿及附件，重新更新发布同一作品，不能下架他人的作品', async () => {
        const owner = await register('unlist-owner'), other = await register('unlist-other');
        const created = await api().post('/ugc/submissions').auth(owner.token, { type: 'bearer' }).send(draft).expect(201);
        const endpoint = `/ugc/submissions/${created.body.submissionId}`;
        const uploaded = await api().post(`${endpoint}/cover`).auth(owner.token, { type: 'bearer' }).attach('file', cover, { filename: 'cover.png', contentType: 'image/png' }).expect(201);
        const coverFile = join(storageRoot, 'ugc', owner.id, `submission-${created.body.submissionId}`, uploaded.body.coverUrl.split('/').at(-1));
        const published = await api().post(`${endpoint}/submit`).auth(owner.token, { type: 'bearer' }).expect(201);
        const gameId = published.body.gameId;
        await api().post(`${endpoint}/unpublish`).auth(other.token, { type: 'bearer' }).expect(404);
        await api().post(`${endpoint}/unpublish`).auth(owner.token, { type: 'bearer' }).expect(201);
        await api().get(`/ugc/external-games/${gameId}`).expect(404);
        expect(await readFile(coverFile)).toBeTruthy();
        const list = await api().get('/ugc/submissions').auth(owner.token, { type: 'bearer' }).expect(200);
        expect(list.body.items).toEqual(expect.arrayContaining([expect.objectContaining({ submissionId: created.body.submissionId, gameId })]));
        await api().put(endpoint).auth(owner.token, { type: 'bearer' }).send({ ...draft, name: '下架后更新' }).expect(200);
        const restored = await api().post(`${endpoint}/submit`).auth(owner.token, { type: 'bearer' }).expect(201);
        expect(restored.body.gameId).toBe(gameId);
        expect((await api().get(`/ugc/external-games/${gameId}`).expect(200)).body).toMatchObject({ name: '下架后更新', coverUrl: uploaded.body.coverUrl });
    });

    it('发布和更新直接上架，管理员可删除已上传作品', async () => {
        const owner = await register('direct-owner'), other = await register('direct-other'), admin = await register('direct-admin');
        await users.updateOne({ _id: admin.id }, { $set: { role: 'admin' } });
        const created = await api().post('/ugc/submissions').auth(owner.token, { type: 'bearer' }).send({ ...draft, category: '合作冒险' }).expect(201);
        const endpoint = `/ugc/submissions/${created.body.submissionId}`;
        const firstRules = await api().post(`${endpoint}/rules`).auth(owner.token, { type: 'bearer' }).attach('file', Buffer.from('第一本规则'), { filename: 'first.txt', contentType: 'text/plain' }).expect(201);
        await api().post(`${endpoint}/rules`).auth(owner.token, { type: 'bearer' }).attach('file', Buffer.from('# 第二本规则'), { filename: 'second.md', contentType: 'text/markdown' }).expect(201);
        const published = await api().post(`${endpoint}/submit`).auth(owner.token, { type: 'bearer' }).expect(201);
        expect(published.body.status).toBe('approved');
        const gameId = published.body.gameId as string;
        const original = (await api().get(`/ugc/external-games/${gameId}`).expect(200)).body;
        expect(original).toMatchObject({ name: draft.name, category: '合作冒险', discoveryViews: 0 });
        expect(original.rulesDocuments).toHaveLength(2);
        await api().post(`/ugc/external-games/${gameId}/discovery-view`).expect(401);
        await api().post(`/ugc/external-games/${gameId}/discovery-view`).auth(other.token, { type: 'bearer' }).expect(201);
        await api().put(endpoint).auth(owner.token, { type: 'bearer' }).send({ ...draft, category: '合作冒险', name: '更新后的游戏' }).expect(200);
        await api().delete(`${endpoint}/rules`).query({ url: firstRules.body.rulesDocument.url }).auth(owner.token, { type: 'bearer' }).expect(200);
        const updated = await api().post(`${endpoint}/submit`).auth(owner.token, { type: 'bearer' }).expect(201);
        expect(updated.body.gameId).toBe(gameId);
        expect((await api().get(`/ugc/external-games/${gameId}`).expect(200)).body).toMatchObject({ name: '更新后的游戏', category: '合作冒险', discoveryViews: 1, createdAt: original.createdAt });
        expect((await api().get(`/ugc/external-games/${gameId}`).expect(200)).body.rulesDocuments).toHaveLength(1);
        await api().delete(`/ugc/creator-review/games/${gameId}`).auth(other.token, { type: 'bearer' }).expect(403);
        await api().delete(`/ugc/creator-review/games/${gameId}`).auth(admin.token, { type: 'bearer' }).expect(200);
        await api().get(`/ugc/external-games/${gameId}`).expect(404);
        await api().post(`${endpoint}/submit`).auth(owner.token, { type: 'bearer' }).expect(404);
    });

    it('草稿、真实封面、送审及读回闭环保持账户隔离', async () => {
        const alice = await register('submission-alice'), bob = await register('submission-bob');
        const created = await api().post('/ugc/submissions').auth(alice.token, { type: 'bearer' }).send(draft).expect(201);
        const id = created.body.submissionId as string, endpoint = `/ugc/submissions/${id}`;
        expect(created.body).toMatchObject({ status: 'draft', ownerId: alice.id, coverUrl: '' });
        const updatedDraft = { ...draft, name: '已编辑的测试桌游', description: '修改后必须真实保存' };
        const updated = await api().put(endpoint).auth(alice.token, { type: 'bearer' }).send(updatedDraft);
        expect(updated.status, JSON.stringify(updated.body)).toBe(200);
        expect(updated.body).toMatchObject({ name: updatedDraft.name, description: updatedDraft.description });
        await api().post(`${endpoint}/submit`).auth(alice.token, { type: 'bearer' }).expect(201);
        const uploaded = await api().post(`${endpoint}/cover`).auth(alice.token, { type: 'bearer' })
            .attach('file', cover, { filename: 'cover.png', contentType: 'image/png' }).expect(201);
        const file = join(storageRoot, 'ugc', alice.id, `submission-${id}`, uploaded.body.coverUrl.split('/').at(-1));
        const bytes = await readFile(file);
        expect((await sharp(bytes).metadata()).format).toBe('webp');
        expect(uploaded.body.coverUrl).toMatch(new RegExp(`/submission-${id}/cover-[a-f0-9]{16}\\.webp$`));
        await api().post(`${endpoint}/submit`).auth(alice.token, { type: 'bearer' }).expect(201);
        const list = await api().get('/ugc/submissions').auth(alice.token, { type: 'bearer' }).expect(200);
        expect(list.body.items).toHaveLength(1);
        expect(list.body.items[0]).toMatchObject({ submissionId: id, name: updatedDraft.name, description: updatedDraft.description, status: 'approved', coverUrl: uploaded.body.coverUrl });
        expect((await api().get('/ugc/submissions').auth(bob.token, { type: 'bearer' }).expect(200)).body.items).toEqual([]);
        await api().put(endpoint).auth(bob.token, { type: 'bearer' }).send({ ...draft, name: '越权修改' }).expect(404);
        const differentCover = await sharp({ create: { width: 16, height: 16, channels: 3, background: '#ff3344' } }).png().toBuffer();
        await api().post(`${endpoint}/cover`).auth(bob.token, { type: 'bearer' })
            .attach('file', differentCover, { filename: 'other.png', contentType: 'image/png' }).expect(404);
        await api().post(`${endpoint}/submit`).auth(bob.token, { type: 'bearer' }).expect(404);
        expect((await submissions.findOne({ submissionId: id }).lean())).toMatchObject({
            ownerId: alice.id, name: updatedDraft.name, description: updatedDraft.description, status: 'approved', coverUrl: uploaded.body.coverUrl,
        });
        expect(await readFile(file)).toEqual(bytes);
    });

    it('非法字段和失败上传不污染已保存投稿', async () => {
        const owner = await register('submission-invalid');
        for (const invalid of [{ ...draft, url: 'javascript:alert(1)' }, { ...draft, minPlayers: 5, maxPlayers: 2 }]) {
            await api().post('/ugc/submissions').auth(owner.token, { type: 'bearer' }).send(invalid).expect(400);
        }
        expect(await submissions.countDocuments()).toBe(0);
        const created = await api().post('/ugc/submissions').auth(owner.token, { type: 'bearer' }).send(draft).expect(201);
        const id = created.body.submissionId as string, endpoint = `/ugc/submissions/${id}/cover`;
        await api().put(`/ugc/submissions/${id}`).auth(owner.token, { type: 'bearer' })
            .send({ ...draft, url: 'javascript:alert(1)' }).expect(400);
        expect((await submissions.findOne({ submissionId: id }).lean())?.url).toBe(draft.url);
        await api().post(endpoint).auth(owner.token, { type: 'bearer' })
            .attach('file', cover, { filename: 'valid.png', contentType: 'image/png' }).expect(201);
        const before = await submissions.findOne({ submissionId: id }).lean();
        const path = join(storageRoot, 'ugc', owner.id, `submission-${id}`, before!.coverUrl.split('/').at(-1)!);
        const bytes = await readFile(path);
        await api().post(endpoint).auth(owner.token, { type: 'bearer' }).expect(400);
        await api().post(endpoint).auth(owner.token, { type: 'bearer' })
            .attach('file', Buffer.from('not an image'), { filename: 'fake.png', contentType: 'image/png' }).expect(400);
        await api().post(endpoint).auth(owner.token, { type: 'bearer' })
            .attach('file', Buffer.alloc(10 * 1024 * 1024 + 1), { filename: 'large.png', contentType: 'image/png' }).expect(413);
        const after = await submissions.findOne({ submissionId: id }).lean();
        expect(after?.coverUrl).toBe(before?.coverUrl);
        expect(after?.status).toBe('draft');
        expect(await readFile(path)).toEqual(bytes);
    });
});
