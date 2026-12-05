import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { CacheModule } from '@nestjs/cache-manager';
import { ValidationPipe, type INestApplication } from '@nestjs/common';
import { getModelToken, MongooseModule } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { MongoMemoryServer } from 'mongodb-memory-server';
import type { Model } from 'mongoose';
import request from 'supertest';
import { AuthModule } from '../src/modules/auth/auth.module';
import { ExternalGameRecord, type ExternalGameDocument } from '../src/modules/ugc/schemas/external-game.schema';
import { ExternalRoomRecord, type ExternalRoomDocument } from '../src/modules/ugc/schemas/external-room.schema';
import { UgcModule } from '../src/modules/ugc/ugc.module';
import { GlobalHttpExceptionFilter } from '../src/shared/filters/http-exception.filter';

describe('外部游戏公开等待房间 HTTP 合同', () => {
    let app: INestApplication;
    let mongo: MongoMemoryServer;
    let games: Model<ExternalGameDocument>;
    let rooms: Model<ExternalRoomDocument>;
    const endpoint = '/ugc/external-rooms/waiting';
    const publicGameId = 'waiting-public';
    const privateGameId = 'waiting-private';
    const entry = 'https://example.com/boardgame';
    const members = [
        { userId: 'private-host-id', seatId: 'host', displayName: '房主', ready: false },
        { userId: 'private-guest-id', seatId: 'guest', displayName: '访客', ready: false },
    ];
    const room = (roomId: string, overrides: Partial<Omit<ExternalRoomRecord, 'passwordHash'>> & { passwordHash?: string | null } = {}) => ({
        roomId,
        gameId: publicGameId,
        title: '公开游戏',
        roomName: '周末桌游',
        entry,
        started: false,
        expiresAt: new Date(Date.now() + 120_000),
        capacity: 4,
        native: false,
        members,
        signals: [{ id: 'signal', fromSeatId: 'host', toSeatId: 'guest', kind: 'offer' as const, value: 'private-signal' }],
        ...overrides,
    });

    beforeAll(async () => {
        // Keep expired fixtures present so the HTTP query must filter them itself.
        const args = ['--setParameter', 'ttlMonitorEnabled=false'];
        if (process.platform !== 'win32') args.push('--nounixsocket');
        mongo = await MongoMemoryServer.create({ instance: { args } });
        const moduleRef = await Test.createTestingModule({
            imports: [CacheModule.register({ isGlobal: true }), MongooseModule.forRoot(mongo.getUri()), AuthModule, UgcModule],
        }).compile();
        app = moduleRef.createNestApplication();
        games = moduleRef.get(getModelToken(ExternalGameRecord.name));
        rooms = moduleRef.get(getModelToken(ExternalRoomRecord.name));
        app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
        app.useGlobalFilters(new GlobalHttpExceptionFilter());
        await app.init();
        await games.insertMany([
            { gameId: publicGameId, name: '公开游戏', url: entry, published: true },
            { gameId: privateGameId, name: '未发布游戏', url: entry, published: false },
        ]);
    });

    beforeEach(async () => {
        await rooms.deleteMany({});
    });

    afterAll(async () => {
        try {
            await app?.close();
        } finally {
            await mongo?.stop();
        }
    });

    it('允许匿名访问，空库返回空数组', async () => {
        await request(app.getHttpServer()).get(endpoint).expect(200, { rooms: [] });
    });

    it('仅返回符合条件的公开房间，并且每条响应仅含公开摘要', async () => {
        const now = Date.now();
        await rooms.insertMany([
            room('no-password-field'),
            room('null-password', { passwordHash: null, native: true }),
            room('empty-password', { passwordHash: '' }),
            room('started', { started: true }),
            room('expired', { expiresAt: new Date(now - 60_000) }),
            room('expires-now', { expiresAt: new Date(now) }),
            room('locked', { passwordHash: 'private-hash' }),
            room('full', { capacity: members.length }),
            room('empty', { members: [] }),
            room('private-game', { gameId: privateGameId }),
        ]);

        vi.setSystemTime(now);
        try {
            const result = await request(app.getHttpServer()).get(endpoint).expect(200);
            const summary = { gameId: publicGameId, title: '公开游戏', roomName: '周末桌游', hostName: '房主', occupied: 2, capacity: 4 };
            expect(result.body).toEqual({ rooms: expect.arrayContaining([
                { ...summary, roomId: 'empty-password', native: false },
                { ...summary, roomId: 'no-password-field', native: false },
                { ...summary, roomId: 'null-password', native: true },
            ]) });
            expect(result.body.rooms).toHaveLength(3);
        } finally {
            vi.useRealTimers();
        }
    });

    it('较新的满员或未发布房间不会挤掉合格房间', async () => {
        const now = Date.now();
        await rooms.insertMany([
            ...Array.from({ length: 60 }, (_, index) => room(`ineligible-${index}`, {
                expiresAt: new Date(now + 240_000),
                ...(index % 2 === 0 ? { capacity: members.length } : { gameId: privateGameId }),
            })),
            room('eligible', { expiresAt: new Date(now + 120_000) }),
        ]);

        const result = await request(app.getHttpServer()).get(endpoint).expect(200);
        expect(result.body.rooms.map(({ roomId }: { roomId: string }) => roomId)).toEqual(['eligible']);
    });
});
