import { BadRequestException, ConflictException, Controller, ForbiddenException, Get, Param, Post, Body, Headers, UseGuards } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Schema, type Model } from 'mongoose';
import { CurrentUser } from '../../shared/decorators/current-user.decorator';
import { OptionalJwtAuthGuard } from '../../shared/guards/optional-jwt-auth.guard';
import { ExternalRoomRecord, type ExternalRoomDocument } from './schemas/external-room.schema';
import { ExternalGameRecord, type ExternalGameDocument } from './schemas/external-game.schema';

export const EXTERNAL_RESULT_MODEL = 'ExternalGameResult';
export const ExternalResultSchema = new Schema({ roomId: { type: String, required: true, unique: true }, gameId: { type: String, required: true, index: true },
    results: [{ _id: false, seatId: String, userId: String, displayName: String, score: Number }] }, { timestamps: true });
type Result = { roomId: string; gameId: string; results: { seatId: string; userId: string; displayName: string; score: number }[] };

@Controller('ugc/external-results')
@UseGuards(OptionalJwtAuthGuard)
export class ExternalResultController {
    constructor(@InjectModel(ExternalRoomRecord.name) private readonly rooms: Model<ExternalRoomDocument>,
        @InjectModel(ExternalGameRecord.name) private readonly games: Model<ExternalGameDocument>,
        @InjectModel(EXTERNAL_RESULT_MODEL) private readonly results: Model<Result>) {}

    @Post(':roomId')
    async submit(@CurrentUser() user: { userId: string } | null, @Headers('x-external-room-guest') guest: string | undefined,
        @Param('roomId') roomId: string, @Body() body: { results?: unknown }) {
        const identity = user?.userId ?? (guest && /^[a-f0-9]{64}$/.test(guest) ? `guest:${guest}` : '');
        const room = await this.rooms.findOne({ roomId, expiresAt: { $gt: new Date() } }).lean();
        if (!identity || !room || room.members[0]?.userId !== identity) throw new ForbiddenException('仅房主可提交本局结果');
        if (!await this.games.exists({ gameId: room.gameId, deletionPendingAt: { $exists: false } })) throw new ConflictException('游戏正在删除');
        if (!room.started || room.native) throw new ConflictException('对局尚未开始或不支持结果上报');
        if (!Array.isArray(body?.results) || body.results.length !== room.members.length) throw new BadRequestException('必须提交所有玩家的结果');
        const scores = new Map<string, number>();
        for (const row of body.results) {
            if (!row || typeof row !== 'object' || typeof row.seatId !== 'string' || typeof row.score !== 'number' || !Number.isSafeInteger(row.score) || Math.abs(row.score) > 1_000_000_000 || scores.has(row.seatId)) throw new BadRequestException('分数或座位无效');
            scores.set(row.seatId, row.score);
        }
        if (room.members.some(member => !scores.has(member.seatId))) throw new BadRequestException('结果包含无效座位');
        const results = room.members.map(member => ({ seatId: member.seatId, userId: member.userId, displayName: member.displayName, score: scores.get(member.seatId)! }));
        try { await this.results.create({ roomId, gameId: room.gameId, results }); }
        catch (error) {
            if ((error as { code?: number }).code !== 11000) throw error;
            const existing = await this.results.findOne({ roomId }).lean();
            if (!existing || JSON.stringify(existing.results.map(({ seatId, score }) => ({ seatId, score }))) !== JSON.stringify(results.map(({ seatId, score }) => ({ seatId, score })))) throw new ConflictException('本局结果已提交');
        }
        if (!await this.games.exists({ gameId: room.gameId, deletionPendingAt: { $exists: false } })) {
            await this.results.deleteOne({ roomId, gameId: room.gameId });
            throw new ConflictException('游戏正在删除');
        }
        return { recorded: true };
    }

    @Get(':gameId')
    async leaderboard(@Param('gameId') gameId: string) {
        if (!await this.games.exists({ gameId, published: true, deletionPendingAt: { $exists: false } })) return { leaderboard: [] };
        const leaderboard = await this.results.aggregate([
            { $match: { gameId } }, { $unwind: '$results' }, { $match: { 'results.userId': { $not: /^guest:/ } } },
            { $sort: { createdAt: -1 } }, { $group: { _id: '$results.userId', name: { $first: '$results.displayName' }, score: { $max: '$results.score' }, games: { $sum: 1 } } },
            { $sort: { score: -1, _id: 1 } }, { $limit: 50 }, { $project: { _id: 0, name: 1, score: 1, games: 1 } },
        ]);
        return { leaderboard };
    }
}
