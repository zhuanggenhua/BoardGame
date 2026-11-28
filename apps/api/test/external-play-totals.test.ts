import { describe, expect, it, vi } from 'vitest';
import { ExternalPlayService } from '../src/modules/ugc/external-play.service';

describe('外部游戏总游玩时长', () => {
    it('同一玩家同一游戏的重叠时间只计算一次，不同玩家相加', async () => {
        const sessions = { aggregate: vi.fn().mockResolvedValue([
            { _id: { gameId: 'a', userId: 'u1' }, ranges: [{ start: 0, end: 1000 }, { start: 500, end: 1500 }] },
            { _id: { gameId: 'a', userId: 'u2' }, ranges: [{ start: 0, end: 1000 }] },
            { _id: { gameId: 'b', userId: 'u1' }, ranges: [{ start: 0, end: 3000 }] },
        ]) };
        const service = new ExternalPlayService(sessions as never, {} as never);
        expect(await service.totalsByGame()).toEqual({ millisecondsByGameId: { a: 2500, b: 3000 } });
    });
});
