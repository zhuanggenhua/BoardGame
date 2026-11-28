import { Body, Controller, ForbiddenException, Param, Post, UseGuards, ValidationPipe } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { CurrentUser } from '../../shared/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../shared/guards/jwt-auth.guard';
import { GameChangelog, type GameChangelogDocument } from '../game-changelog/game-changelog.schema';
import { CreateGameChangelogDto } from '../game-changelog/dto';
import { GameSubmission, type GameSubmissionDocument } from './schemas/game-submission.schema';
import { CreatorClaimRecord, type CreatorClaimDocument } from './schemas/creator-claim.schema';
import { ExternalGameRecord, type ExternalGameDocument } from './schemas/external-game.schema';

@Controller('ugc/creator-changelogs')
@UseGuards(JwtAuthGuard)
export class CreatorChangelogController {
    constructor(
        @InjectModel(GameChangelog.name) private readonly logs: Model<GameChangelogDocument>,
        @InjectModel(GameSubmission.name) private readonly submissions: Model<GameSubmissionDocument>,
        @InjectModel(CreatorClaimRecord.name) private readonly claims: Model<CreatorClaimDocument>,
        @InjectModel(ExternalGameRecord.name) private readonly games: Model<ExternalGameDocument>,
    ) {}

    @Post(':gameId')
    async create(@CurrentUser() user: { userId: string }, @Param('gameId') gameId: string,
        @Body(new ValidationPipe({ whitelist: true, transform: true, expectedType: CreateGameChangelogDto })) dto: CreateGameChangelogDto) {
        const game = await this.games.findOne({ gameId, deletionPendingAt: { $exists: false } }).lean();
        if (!game) throw new ForbiddenException('无权管理该游戏');
        const [submission, claim] = await Promise.all([
            this.submissions.exists({ gameId, ownerId: user.userId, deletedAt: { $exists: false }, deletionPendingAt: { $exists: false } }),
            this.claims.exists({ gameId, applicantId: user.userId, status: 'approved' }),
        ]);
        if (!submission && !claim) throw new ForbiddenException('无权管理该游戏');
        if (!dto.title.trim() || !dto.content.trim() || dto.title.length > 200 || dto.content.length > 20000) throw new ForbiddenException('更新日志内容无效');
        const entry = await this.logs.create({ gameId, title: dto.title.trim(), content: dto.content.trim(), versionLabel: dto.versionLabel?.trim() || null,
            published: true, publishedAt: new Date(), pinned: false, createdBy: user.userId, updatedBy: user.userId });
        if (!await this.games.exists({ gameId, deletionPendingAt: { $exists: false } })) {
            await this.logs.deleteOne({ _id: entry._id });
            throw new ForbiddenException('作品正在删除');
        }
        return { id: String(entry._id) };
    }
}
