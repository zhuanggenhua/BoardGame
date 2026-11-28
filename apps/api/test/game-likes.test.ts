import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import mongoose, { type Connection } from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { GAME_LIKE_MODEL, GameLikeSchema, GameLikesController } from '../src/modules/ugc/game-likes.controller';

describe('游戏点赞', () => {
    let server: MongoMemoryServer;
    let connection: Connection;
    let controller: GameLikesController;
    beforeAll(async () => {
        server = await MongoMemoryServer.create();
        connection = await mongoose.createConnection(server.getUri()).asPromise();
        controller = new GameLikesController(connection.model(GAME_LIKE_MODEL, GameLikeSchema));
        await controller.onModuleInit();
    }, 60000);
    afterAll(async () => { await connection?.close(); await server?.stop(); });

    it('同账号重复点赞只计一次，取消后公开数量回退', async () => {
        const user = { userId: 'user-a' };
        await Promise.all([controller.like(user, 'dicethrone'), controller.like(user, 'dicethrone')]);
        expect(await controller.list(user)).toEqual({ counts: { dicethrone: 1 }, liked: ['dicethrone'] });
        expect(await controller.list(null)).toEqual({ counts: { dicethrone: 1 }, liked: [] });
        await controller.unlike(user, 'dicethrone');
        expect(await controller.list(user)).toEqual({ counts: {}, liked: [] });
    });

    it('不同账号的点赞共享计数，取消只移除自己的赞', async () => {
        await controller.like({ userId: 'user-a' }, 'tictactoe');
        await controller.like({ userId: 'user-b' }, 'tictactoe');
        expect(await controller.list({ userId: 'user-a' })).toEqual({ counts: { tictactoe: 2 }, liked: ['tictactoe'] });
        await controller.unlike({ userId: 'user-a' }, 'tictactoe');
        expect(await controller.list({ userId: 'user-a' })).toEqual({ counts: { tictactoe: 1 }, liked: [] });
        expect(await controller.list({ userId: 'user-b' })).toEqual({ counts: { tictactoe: 1 }, liked: ['tictactoe'] });
    });
});
