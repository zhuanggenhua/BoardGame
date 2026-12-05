import { describe, expect, it, vi } from 'vitest';
import { validate } from 'class-validator';
import { CacheModule } from '@nestjs/cache-manager';
import { Test } from '@nestjs/testing';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import type { Model } from 'mongoose';
import { UserSettingsService } from '../src/modules/user-settings/user-settings.service';
import { UpdateRecentGameDto } from '../src/modules/user-settings/dtos/recent-games.dto';
import { UserSettingsController } from '../src/modules/user-settings/user-settings.controller';
import type { UserUISettingsDocument } from '../src/modules/user-settings/schemas/user-ui-settings.schema';
import type { UserAudioSettingsDocument } from '../src/modules/user-settings/schemas/user-audio-settings.schema';

describe('最近游玩游戏', () => {
    it('空账户返回空数组，记录去重、按时间排序并保留其他设置', async () => {
        const other = { favoriteGameIds: ['fav'], localAiMatchPreferences: { x: { numPlayers: 2 } }, cursorTheme: 'blue', smashupOverlayEnabled: false };
        let doc: Record<string, any> | null = null;
        const model = {
            findOne: vi.fn(() => ({ lean: async () => doc })),
            findOneAndUpdate: vi.fn(async (_filter, update) => {
                doc = { ...other, ...doc, ...update.$set };
                return doc;
            }),
        };
        const service = new UserSettingsService({} as Model<UserAudioSettingsDocument>, model as unknown as Model<UserUISettingsDocument>);
        expect(await service.getRecentGames('user')).toEqual([]);
        doc = { ...other, recentGames: [
            { gameId: 'a', lastPlayedAt: '2025-01-01T00:00:00.000Z' },
            { gameId: 'b', mode: 'local', lastPlayedAt: '2025-03-01T00:00:00.000Z' },
            { gameId: 'a', lastPlayedAt: '2025-02-01T00:00:00.000Z' },
        ] };
        const previous = doc.recentGames;
        expect((await service.getRecentGames('user')).map(game => game.gameId)).toEqual(['b', 'a']);
        const updated = await service.recordRecentGame('user', 'a', 'ai');
        expect(updated.map(game => game.gameId)).toEqual(['a', 'b']);
        expect(updated[0]).toEqual({ gameId: 'a', mode: 'ai', lastPlayedAt: expect.any(String) });
        expect(doc).toMatchObject(other);
        expect(model.findOneAndUpdate).toHaveBeenLastCalledWith({ userId: 'user', recentGames: { $eq: previous } }, {
            $set: { recentGames: updated }, $setOnInsert: { userId: 'user' },
        }, { upsert: false, new: true });
        for (let index = 0; index < 13; index++) await service.recordRecentGame('user', `game-${index}`);
        expect(await service.getRecentGames('user')).toHaveLength(12);
        expect((await service.getRecentGames('user'))[0]).not.toHaveProperty('mode');
        expect(doc).toMatchObject(other);
    });

    it('DTO 拒绝非法游戏编号和模式', async () => {
        for (const data of [{ gameId: '../evil' }, { gameId: '' }, { gameId: 'x'.repeat(129) }, { gameId: 'ok', mode: 'bad' }]) {
            expect((await validate(Object.assign(new UpdateRecentGameDto(), data))).length).toBeGreaterThan(0);
        }
        expect(await validate(Object.assign(new UpdateRecentGameDto(), { gameId: 'game_1', mode: 'online' }))).toEqual([]);
    });

    it('HTTP 接口要求登录，并校验后返回当前用户的记录', async () => {
        const service = { getRecentGames: vi.fn().mockResolvedValue([]),
            recordRecentGame: vi.fn().mockResolvedValue([{ gameId: 'ok', lastPlayedAt: '2025-01-01T00:00:00.000Z' }]) };
        const module = await Test.createTestingModule({ imports: [CacheModule.register()], controllers: [UserSettingsController],
            providers: [{ provide: UserSettingsService, useValue: service }] }).compile();
        const app = module.createNestApplication();
        await app.init();
        try {
            const http = request(app.getHttpServer());
            await http.get('/auth/user-settings/recent-games').expect(401);
            await http.put('/auth/user-settings/recent-games').send({ gameId: 'ok' }).expect(401);
            const token = jwt.sign({ userId: 'viewer', username: 'viewer' }, process.env.JWT_SECRET || 'boardgame-secret-key-change-in-production');
            await http.get('/auth/user-settings/recent-games').set('Authorization', `Bearer ${token}`).expect(200, { games: [] });
            for (const body of [{ gameId: '../evil' }, { gameId: '' }, { gameId: 'x'.repeat(129) }, { gameId: 'ok', mode: 'bad' }]) {
                await http.put('/auth/user-settings/recent-games').set('Authorization', `Bearer ${token}`).send(body).expect(400);
            }
            await http.put('/auth/user-settings/recent-games').set('Authorization', `Bearer ${token}`)
                .send({ gameId: 'ok', mode: 'online', extra: 'ignored' }).expect(200);
            expect(service.recordRecentGame).toHaveBeenCalledOnce();
            expect(service.recordRecentGame).toHaveBeenCalledWith('viewer', 'ok', 'online');
        } finally { await app.close(); }
    });
});
