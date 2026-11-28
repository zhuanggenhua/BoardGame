import { Controller, Get, UseGuards } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { CurrentUser } from '../../shared/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../shared/guards/jwt-auth.guard';
import { Feedback, type FeedbackDocument } from '../feedback/feedback.schema';
import { GameSubmission, type GameSubmissionDocument } from './schemas/game-submission.schema';
import { CreatorClaimRecord, type CreatorClaimDocument } from './schemas/creator-claim.schema';
import { ExternalGameRecord, type ExternalGameDocument } from './schemas/external-game.schema';

@Controller('ugc/creator-feedback')
@UseGuards(JwtAuthGuard)
export class CreatorFeedbackController {
    constructor(
        @InjectModel(Feedback.name) private readonly feedback: Model<FeedbackDocument>,
        @InjectModel(GameSubmission.name) private readonly submissions: Model<GameSubmissionDocument>,
        @InjectModel(CreatorClaimRecord.name) private readonly claims: Model<CreatorClaimDocument>,
        @InjectModel(ExternalGameRecord.name) private readonly games: Model<ExternalGameDocument>,
    ) {}

    @Get()
    async list(@CurrentUser() user: { userId: string }) {
        const [submissions, claims] = await Promise.all([
            this.submissions.find({ ownerId: user.userId, deletedAt: { $exists: false }, deletionPendingAt: { $exists: false }, gameId: { $exists: true } }).select('gameId').lean(),
            this.claims.find({ applicantId: user.userId, status: 'approved' }).select('gameId').lean(),
        ]);
        const ids = [...new Set([...submissions, ...claims].map(item => item.gameId).filter((id): id is string => Boolean(id)))];
        const games = await this.games.find({ gameId: { $in: ids }, deletionPendingAt: { $exists: false } }).select('gameId name').lean();
        const names = new Map(games.map(game => [game.gameId, game.name]));
        const entries = await this.feedback.find({ gameId: { $in: [...names.keys()] }, externalPublic: true, reporterType: 'user', source: 'feedback-modal' }).select('gameId content type createdAt').sort({ createdAt: -1 }).limit(100).lean();
        return { notifications: entries.map(entry => ({ _id: `feedback-${entry._id}`, title: `${names.get(entry.gameId ?? '')}：游戏反馈`, content: entry.content.slice(0, 300), createdAt: entry.createdAt, gameId: entry.gameId })) };
    }
}
