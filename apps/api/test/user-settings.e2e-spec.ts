import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest';
import { CacheModule } from '@nestjs/cache-manager';
import { ValidationPipe } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { MongooseModule } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import type { Model } from 'mongoose';
import { AuthModule } from '../src/modules/auth/auth.module';
import { AuthService } from '../src/modules/auth/auth.service';
import { User, type UserDocument } from '../src/modules/auth/schemas/user.schema';
import { UserSettingsModule } from '../src/modules/user-settings/user-settings.module';
import { UserAudioSettings, type UserAudioSettingsDocument } from '../src/modules/user-settings/schemas/user-audio-settings.schema';
import { UserUISettings, type UserUISettingsDocument } from '../src/modules/user-settings/schemas/user-ui-settings.schema';
import { GlobalHttpExceptionFilter } from '../src/shared/filters/http-exception.filter';

describe('UserSettings Module (e2e)', () => {
    let mongo: MongoMemoryServer | null;
    let app: import('@nestjs/common').INestApplication;
    let userModel: Model<UserDocument>;
    let settingsModel: Model<UserAudioSettingsDocument>;
    let uiSettingsModel: Model<UserUISettingsDocument>;
    let authService: AuthService;

    beforeAll(async () => {
        const externalMongoUri = process.env.MONGO_URI?.trim() || undefined;
        // Tests use the returned loopback TCP URI; no UNIX socket is needed.
        mongo = externalMongoUri ? null : await MongoMemoryServer.create({
            instance: { args: process.platform === 'win32' ? [] : ['--nounixsocket'] },
        });
        const mongoUri = externalMongoUri ?? mongo?.getUri();
        if (!mongoUri) {
            throw new Error('缺少 MongoDB 连接地址，请配置 MONGO_URI 或启用内存 MongoDB');
        }

        const moduleRef = await Test.createTestingModule({
            imports: [
                CacheModule.register({ isGlobal: true }),
                MongooseModule.forRoot(mongoUri, externalMongoUri ? { dbName: 'boardgame_test_settings' } : undefined),
                AuthModule,
                UserSettingsModule,
            ],
        }).compile();

        app = moduleRef.createNestApplication();
        userModel = moduleRef.get<Model<UserDocument>>(getModelToken(User.name));
        settingsModel = moduleRef.get<Model<UserAudioSettingsDocument>>(getModelToken(UserAudioSettings.name));
        uiSettingsModel = moduleRef.get<Model<UserUISettingsDocument>>(getModelToken(UserUISettings.name));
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
            settingsModel.deleteMany({}),
            uiSettingsModel.deleteMany({}),
        ]);
    });

    afterAll(async () => {
        if (app) {
            await app.close();
        }
        if (mongo) {
            await mongo.stop();
        }
    });

    it('未登录访问 - unauthorized', async () => {
        await request(app.getHttpServer())
            .get('/auth/user-settings/audio')
            .expect(401);

        await request(app.getHttpServer())
            .put('/auth/user-settings/audio')
            .send({ muted: false, masterVolume: 1, sfxVolume: 1, bgmVolume: 1 })
            .expect(401);
    });

    it('读取与更新音频设置', async () => {
        const email = 'audio-user@example.com';
        const code = '123456';
        await authService.storeEmailCode(email, code);

        const registerRes = await request(app.getHttpServer())
            .post('/auth/register')
            .send({ username: 'audio-user', email, code, password: 'pass1234' })
            .expect(201);

        const token = registerRes.body.token as string;
        const userId = registerRes.body.user.id as string;

        const emptyRes = await request(app.getHttpServer())
            .get('/auth/user-settings/audio')
            .set('Authorization', `Bearer ${token}`)
            .expect(200);

        expect(emptyRes.body.empty).toBe(true);
        expect(emptyRes.body.settings).toBeNull();

        const payload = {
            muted: true,
            masterVolume: 0.7,
            sfxVolume: 0.4,
            bgmVolume: 0.2,
            singleTrackLoop: true,
            bgmSelections: {
                summonerwars: { normal: 'bgm_key_a', battle: 'bgm_key_b' },
            },
        };
        const updateRes = await request(app.getHttpServer())
            .put('/auth/user-settings/audio')
            .set('Authorization', `Bearer ${token}`)
            .send(payload)
            .expect(201);

        expect(updateRes.body.settings).toMatchObject(payload);

        const getRes = await request(app.getHttpServer())
            .get('/auth/user-settings/audio')
            .set('Authorization', `Bearer ${token}`)
            .expect(200);

        expect(getRes.body.empty).toBe(false);
        expect(getRes.body.settings).toMatchObject(payload);

        const saved = await settingsModel.findOne({ userId }).lean();
        expect(saved).toBeTruthy();
        expect(saved?.muted).toBe(true);
        expect(saved?.masterVolume).toBe(payload.masterVolume);
        expect(saved?.singleTrackLoop).toBe(true);
        expect(saved?.bgmSelections).toMatchObject(payload.bgmSelections);
    });

    it('参数校验 - invalid volume', async () => {
        const email = 'audio-user-2@example.com';
        const code = '654321';
        await authService.storeEmailCode(email, code);

        const registerRes = await request(app.getHttpServer())
            .post('/auth/register')
            .send({ username: 'audio-user-2', email, code, password: 'pass1234' })
            .expect(201);

        const token = registerRes.body.token as string;

        await request(app.getHttpServer())
            .put('/auth/user-settings/audio')
            .set('Authorization', `Bearer ${token}`)
            .send({ muted: false, masterVolume: 1.5, sfxVolume: 0.5, bgmVolume: 0.5 })
            .expect(400);
    });

    it('读取与更新本地 AI 开局偏好', async () => {
        const email = 'local-ai-user@example.com';
        const code = '999888';
        await authService.storeEmailCode(email, code);

        const registerRes = await request(app.getHttpServer())
            .post('/auth/register')
            .send({ username: 'local-ai-user', email, code, password: 'pass1234' })
            .expect(201);

        const token = registerRes.body.token as string;
        const userId = registerRes.body.user.id as string;

        const emptyRes = await request(app.getHttpServer())
            .get('/auth/user-settings/local-ai/smashup')
            .set('Authorization', `Bearer ${token}`)
            .expect(200);

        expect(emptyRes.body.empty).toBe(true);
        expect(emptyRes.body.settings).toBeNull();

        const payload = {
            numPlayers: 3,
            seatControllers: {
                '1': { type: 'local-ai', policyId: 'opening-v1' },
                '2': { type: 'human' },
            },
            setupSelections: {
                expansions: ['titans'],
            },
        };

        const updateRes = await request(app.getHttpServer())
            .put('/auth/user-settings/local-ai/smashup')
            .set('Authorization', `Bearer ${token}`)
            .send(payload)
            .expect(201);

        expect(updateRes.body.settings).toMatchObject(payload);

        const getRes = await request(app.getHttpServer())
            .get('/auth/user-settings/local-ai/smashup')
            .set('Authorization', `Bearer ${token}`)
            .expect(200);

        expect(getRes.body.empty).toBe(false);
        expect(getRes.body.settings).toMatchObject(payload);

        const saved = await uiSettingsModel.findOne({ userId }).lean();
        expect(saved?.localAiMatchPreferences?.smashup).toMatchObject(payload);
    });

    async function registerSettingsUser(username: string) {
        const email = `${username}@example.com`;
        const code = '246810';
        await authService.storeEmailCode(email, code);
        const response = await request(app.getHttpServer())
            .post('/auth/register')
            .send({ username, email, code, password: 'pass1234' })
            .expect(201);
        return { token: response.body.token as string, userId: response.body.user.id as string };
    }

    it('收藏接口拒绝未登录读取与写入', async () => {
        await request(app.getHttpServer()).get('/auth/user-settings/library').expect(401);
        await request(app.getHttpServer()).put('/auth/user-settings/library')
            .send({ gameId: 'betrayal', favorite: true }).expect(401);
        expect(await uiSettingsModel.countDocuments()).toBe(0);
    });

    it('收藏增删去重后持久化，账户隔离且不覆盖其他设置', async () => {
        const alice = await registerSettingsUser('library-alice');
        const bob = await registerSettingsUser('library-bob');
        const read = (token: string) => request(app.getHttpServer())
            .get('/auth/user-settings/library').set('Authorization', `Bearer ${token}`);
        const write = (token: string, gameId: string, favorite: boolean) => request(app.getHttpServer())
            .put('/auth/user-settings/library').set('Authorization', `Bearer ${token}`)
            .send({ gameId, favorite });
        expect((await read(alice.token).expect(200)).body.gameIds).toEqual([]);
        const preferences = { numPlayers: 3, seatControllers: { '1': { type: 'local-ai', policyId: 'opening-v1' } } };
        await request(app.getHttpServer()).put('/auth/user-settings/local-ai/smashup')
            .set('Authorization', `Bearer ${alice.token}`).send(preferences).expect(201);
        await write(alice.token, 'betrayal', true).expect(200);
        await write(alice.token, 'fate-domination', true).expect(200);
        const duplicate = await write(alice.token, 'betrayal', true).expect(200);
        expect(duplicate.body.gameIds).toHaveLength(2);
        expect(duplicate.body.gameIds).toEqual(expect.arrayContaining(['betrayal', 'fate-domination']));
        await write(alice.token, 'betrayal', false).expect(200);
        expect((await read(alice.token).expect(200)).body.gameIds).toEqual(['fate-domination']);
        expect((await read(bob.token).expect(200)).body.gameIds).toEqual([]);
        await write(bob.token, 'betrayal', true).expect(200);
        expect((await read(bob.token).expect(200)).body.gameIds).toEqual(['betrayal']);
        expect((await read(alice.token).expect(200)).body.gameIds).toEqual(['fate-domination']);
        const saved = await uiSettingsModel.findOne({ userId: alice.userId }).lean();
        expect(saved?.favoriteGameIds).toEqual(['fate-domination']);
        expect(saved?.localAiMatchPreferences?.smashup).toMatchObject(preferences);
        const settings = await request(app.getHttpServer()).get('/auth/user-settings/local-ai/smashup')
            .set('Authorization', `Bearer ${alice.token}`).expect(200);
        expect(settings.body.settings).toMatchObject(preferences);
    });

    it('收藏拒绝非法参数且不污染已保存集合', async () => {
        const { token } = await registerSettingsUser('library-validation');
        const write = (body: Record<string, unknown>) => request(app.getHttpServer())
            .put('/auth/user-settings/library').set('Authorization', `Bearer ${token}`).send(body);
        await write({ gameId: 'betrayal', favorite: true }).expect(200);
        for (const body of [
            { gameId: '', favorite: true },
            { gameId: '../betrayal', favorite: true },
            { gameId: 'x'.repeat(129), favorite: true },
            { gameId: 'betrayal', favorite: 'false' },
            { gameId: 'betrayal', favorite: 1 },
            { gameId: 'betrayal' },
        ]) await write(body).expect(400);
        const result = await request(app.getHttpServer()).get('/auth/user-settings/library')
            .set('Authorization', `Bearer ${token}`).expect(200);
        expect(result.body.gameIds).toEqual(['betrayal']);
    });

    describe('最近游玩', () => {
        const endpoint = '/auth/user-settings/recent-games';
        const read = (token: string) => request(app.getHttpServer())
            .get(endpoint).auth(token, { type: 'bearer' });
        const write = (token: string, body: Record<string, unknown>) => request(app.getHttpServer())
            .put(endpoint).auth(token, { type: 'bearer' }).send(body);

        it('拒绝未登录读取和写入', async () => {
            await request(app.getHttpServer()).get(endpoint).expect(401);
            await request(app.getHttpServer()).put(endpoint).send({ gameId: 'smashup' }).expect(401);
            expect(await uiSettingsModel.countDocuments()).toBe(0);
        });

        it('非法编号或模式返回 400，保留已存记录', async () => {
            const { token, userId } = await registerSettingsUser('recent-validation');
            const saved = await write(token, { gameId: 'smashup', mode: 'online' }).expect(200);
            for (const body of [
                { gameId: '', mode: 'local' },
                { gameId: '../evil', mode: 'local' },
                { gameId: 'x'.repeat(129), mode: 'local' },
                { gameId: 'smashup', mode: 'spectator' },
                { gameId: 'smashup', mode: null },
            ]) {
                await write(token, body).expect(400);
            }
            await read(token).expect(200, saved.body);
            const persisted = await uiSettingsModel.findOne({ userId }).lean();
            expect(persisted?.recentGames).toEqual(saved.body.games);
        });

        it('按游玩时间倒序保留 12 条，重玩更新记录并置顶，其他设置保持原值', async () => {
            const { token, userId } = await registerSettingsUser('recent-history');
            const api = () => request(app.getHttpServer());
            const bearer = { type: 'bearer' as const };
            const localAi = { numPlayers: 3, seatControllers: { '1': { type: 'local-ai', policyId: 'opening-v1' } } };
            const cursor = { cursorTheme: 'blue', overrideScope: 'all', highContrast: true, gameVariants: { smashup: 'red' } };
            await api().put('/auth/user-settings/library').auth(token, bearer)
                .send({ gameId: 'smashup', favorite: true }).expect(200);
            await api().put('/auth/user-settings/local-ai/smashup').auth(token, bearer).send(localAi).expect(201);
            await api().put('/auth/user-settings/cursor').auth(token, bearer).send(cursor).expect(201);

            const gameIds = Array.from({ length: 13 }, (_, index) => `game-${index}`);
            const startedAt = Date.now();
            const playedAt = (index: number) => new Date(startedAt + index * 1000);
            try {
                for (const [index, gameId] of gameIds.entries()) {
                    vi.setSystemTime(playedAt(index));
                    await write(token, { gameId, mode: 'local' }).expect(200);
                }
                const beforeReplay = await read(token).expect(200);
                const retained = gameIds.slice(1).reverse().map((gameId, index) => ({
                    gameId, mode: 'local', lastPlayedAt: playedAt(12 - index).toISOString(),
                }));
                expect(beforeReplay.body.games).toEqual(retained);

                vi.setSystemTime(playedAt(13));
                const replayed = { gameId: 'game-1', mode: 'ai', lastPlayedAt: playedAt(13).toISOString() };
                const updated = { games: [replayed, ...retained.slice(0, -1)] };
                await write(token, { gameId: replayed.gameId, mode: replayed.mode }).expect(200, updated);
                await read(token).expect(200, updated);
                const persisted = await uiSettingsModel.findOne({ userId }).lean();
                expect(persisted?.recentGames).toEqual(updated.games);
                expect(persisted).toMatchObject({
                    favoriteGameIds: ['smashup'],
                    localAiMatchPreferences: { smashup: localAi },
                    cursorTheme: cursor.cursorTheme,
                    cursorOverrideScope: cursor.overrideScope,
                    cursorHighContrast: cursor.highContrast,
                    cursorGameVariants: cursor.gameVariants,
                });
            } finally {
                vi.useRealTimers();
            }
        });

        it('同一游戏在不同账户中独立记录', async () => {
            const alice = await registerSettingsUser('recent-alice');
            const bob = await registerSettingsUser('recent-bob');
            await read(alice.token).expect(200, { games: [] });
            const aliceResult = await write(alice.token, { gameId: 'smashup', mode: 'online' }).expect(200);
            await read(bob.token).expect(200, { games: [] });
            const bobResult = await write(bob.token, { gameId: 'smashup', mode: 'local' }).expect(200);
            expect(aliceResult.body.games).toEqual([{ gameId: 'smashup', mode: 'online', lastPlayedAt: expect.any(String) }]);
            expect(bobResult.body.games).toEqual([{ gameId: 'smashup', mode: 'local', lastPlayedAt: expect.any(String) }]);
            await read(alice.token).expect(200, aliceResult.body);
            await read(bob.token).expect(200, bobResult.body);
        });

        it('同账户并发记录不同游戏时保留每次成功写入', async () => {
            const { token } = await registerSettingsUser('recent-concurrent');
            const gameIds = ['smashup', 'betrayal', 'fate-domination', 'dicethrone'];
            await Promise.all(gameIds.map(gameId => write(token, { gameId }).expect(200)));
            const result = await read(token).expect(200);
            expect(result.body.games.map(({ gameId }: { gameId: string }) => gameId).sort()).toEqual(gameIds.sort());
        });
    });
});
