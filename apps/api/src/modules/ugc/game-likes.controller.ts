import { BadRequestException, Controller, Get, Param, Put, Delete, UseGuards, type OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Schema, type Model } from 'mongoose';
import { CurrentUser } from '../../shared/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../shared/guards/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../../shared/guards/optional-jwt-auth.guard';

export const GAME_LIKE_MODEL = 'GameLike';
export const GameLikeSchema = new Schema({ gameId: { type: String, required: true, index: true }, userId: { type: String, required: true } }, { timestamps: true });
GameLikeSchema.index({ gameId: 1, userId: 1 }, { unique: true });
type GameLike = { gameId: string; userId: string };

@Controller('ugc/game-likes')
export class GameLikesController implements OnModuleInit {
    constructor(@InjectModel(GAME_LIKE_MODEL) private readonly likes: Model<GameLike>) {}
    async onModuleInit() { await this.likes.init(); }

    @Get() @UseGuards(OptionalJwtAuthGuard)
    async list(@CurrentUser() user: { userId: string } | null) {
        const counts = await this.likes.aggregate<{ _id: string; count: number }>([{ $group: { _id: '$gameId', count: { $sum: 1 } } }]);
        const mine = user?.userId ? await this.likes.find({ userId: user.userId }).select('gameId').lean() : [];
        return { counts: Object.fromEntries(counts.map(row => [row._id, row.count])), liked: mine.map(row => row.gameId) };
    }

    @Put(':gameId') @UseGuards(JwtAuthGuard)
    async like(@CurrentUser() user: { userId: string }, @Param('gameId') gameId: string) {
        this.validate(gameId);
        try { await this.likes.updateOne({ gameId, userId: user.userId }, { $setOnInsert: { gameId, userId: user.userId } }, { upsert: true }); }
        catch (error) { if ((error as { code?: number }).code !== 11000) throw error; }
        return { liked: true, count: await this.likes.countDocuments({ gameId }) };
    }

    @Delete(':gameId') @UseGuards(JwtAuthGuard)
    async unlike(@CurrentUser() user: { userId: string }, @Param('gameId') gameId: string) {
        this.validate(gameId);
        await this.likes.deleteOne({ gameId, userId: user.userId });
        return { liked: false, count: await this.likes.countDocuments({ gameId }) };
    }

    private validate(gameId: string) {
        if (!/^[a-z0-9][a-z0-9-]{0,127}$/i.test(gameId)) throw new BadRequestException('游戏编号无效');
    }
}
