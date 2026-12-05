import { describe, expect, it, vi } from 'vitest';
import { CacheModule } from '@nestjs/cache-manager';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { Model } from 'mongoose';
import { ExternalRoomsService } from '../src/modules/ugc/external-rooms.service';
import { ExternalRoomsController } from '../src/modules/ugc/external-rooms.controller';
import { ExternalGamesService } from '../src/modules/ugc/external-games.service';
import type { ExternalRoomDocument } from '../src/modules/ugc/schemas/external-room.schema';
import type { UserDocument } from '../src/modules/auth/schemas/user.schema';

describe('公开等待房间', () => {
    it('筛选公开、未开始、未过期、无密码且有空位的房间，并限制数量', async () => {
        const room = (roomId: string) => ({
            roomId, roomName: '房间', gameId: 'published', title: '游戏', native: true,
            capacity: 2, members: [{ displayName: '房主' }],
        });
        const records = [room('valid'), room('valid2')];
        const distinct = vi.fn(async (_field, query) => {
            expect(query.started).toBe(false);
            expect(query.expiresAt.$gt).toBeInstanceOf(Date);
            expect(query.$or).toEqual(expect.arrayContaining([{ passwordHash: { $exists: false } }, { passwordHash: null }, { passwordHash: '' }]));
            return ['published', 'private'];
        });
        const limit = vi.fn((count: number) => ({ lean: async () => records.slice(0, count) }));
        const sort = vi.fn(() => ({ limit }));
        const find = vi.fn(() => ({ select: () => ({ sort }) }));
        const games = { filterPublishedGameIds: vi.fn(async () => new Set(['published'])) };
        const service = new ExternalRoomsService({ distinct, find } as unknown as Model<ExternalRoomDocument>, {} as Model<UserDocument>, games as unknown as ExternalGamesService);
        const result = await service.listWaiting(1);
        expect(games.filterPublishedGameIds).toHaveBeenCalledWith(['published', 'private']);
        expect(find).toHaveBeenCalledWith(expect.objectContaining({ gameId: { $in: ['published'] } }));
        expect(sort).toHaveBeenCalledWith({ expiresAt: -1 });
        expect(limit).toHaveBeenCalledWith(1);
        expect(result.rooms).toEqual([{ roomId: 'valid', roomName: '房间', hostName: '房主', occupied: 1, capacity: 2, native: true, gameId: 'published', title: '游戏' }]);
        expect((await service.listWaiting()).rooms.map(room => room.roomId)).toEqual(['valid', 'valid2']);
    });

    it('无需登录即可通过等待房间路由读取', async () => {
        const rooms = { listWaiting: vi.fn().mockResolvedValue({ rooms: [] }) };
        const module = await Test.createTestingModule({ imports: [CacheModule.register()], controllers: [ExternalRoomsController],
            providers: [{ provide: ExternalRoomsService, useValue: rooms }] }).compile();
        const app = module.createNestApplication();
        await app.init();
        try {
            await request(app.getHttpServer()).get('/ugc/external-rooms/waiting').expect(200, { rooms: [] });
            expect(rooms.listWaiting).toHaveBeenCalledOnce();
        } finally { await app.close(); }
    });

    it('仅查询去重后的已发布游戏编号', async () => {
        const find = vi.fn(() => ({ select: () => ({ lean: async () => [{ gameId: 'public' }] }) }));
        const games = new ExternalGamesService({ find } as never, {} as never, {} as never, {} as never);
        expect(await games.filterPublishedGameIds(['public', 'private', 'public'])).toEqual(new Set(['public']));
        expect(find).toHaveBeenCalledWith({ gameId: { $in: ['public', 'private'] }, published: true });
        expect(await games.filterPublishedGameIds([])).toEqual(new Set());
        expect(find).toHaveBeenCalledOnce();
    });
});
