import { GameSubmission, GameSubmissionSchema } from './schemas/game-submission.schema';
import { GameSubmissionsService } from './game-submissions.service';
import { GameSubmissionsController } from './game-submissions.controller';
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { UgcAsset, UgcAssetSchema } from './schemas/ugc-asset.schema';
import { UgcBuilderProject, UgcBuilderProjectSchema } from './schemas/ugc-builder-project.schema';
import { UgcPackage, UgcPackageSchema } from './schemas/ugc-package.schema';
import { UgcController } from './ugc.controller';
import { UgcService } from './ugc.service';
import { ExternalGameRecord, ExternalGameSchema } from './schemas/external-game.schema';
import { CreatorClaimRecord, CreatorClaimSchema } from './schemas/creator-claim.schema';
import { ExternalPlayRecord, ExternalPlaySchema } from './schemas/external-play.schema';
import { ExternalGamesService } from './external-games.service';
import { CreatorClaimsService } from './creator-claims.service';
import { ExternalPlayService } from './external-play.service';
import { ExternalGamesController } from './external-games.controller';
import { CreatorClaimsController } from './creator-claims.controller';
import { CreatorReviewController } from './creator-review.controller';
import { User, UserSchema } from '../auth/schemas/user.schema';
import { AdminGuard } from '../admin/guards/admin.guard';
import { ExternalRoomRecord, ExternalRoomSchema } from './schemas/external-room.schema';
import { ExternalRoomsController } from './external-rooms.controller';
import { ExternalRoomsService } from './external-rooms.service';
import { OptionalJwtAuthGuard } from '../../shared/guards/optional-jwt-auth.guard';
import { GameChangelog, GameChangelogSchema } from '../game-changelog/game-changelog.schema';
import { CreatorChangelogController } from './creator-changelog.controller';
import { CreatorFeedbackController } from './creator-feedback.controller';
import { Feedback, FeedbackSchema } from '../feedback/feedback.schema';
import { ExternalResultController, ExternalResultSchema, EXTERNAL_RESULT_MODEL } from './external-result.controller';
import { GameLikesController, GameLikeSchema, GAME_LIKE_MODEL } from './game-likes.controller';

@Module({
    imports: [
        MongooseModule.forFeature([
            { name: GameSubmission.name, schema: GameSubmissionSchema },
            { name: GameChangelog.name, schema: GameChangelogSchema },
            { name: Feedback.name, schema: FeedbackSchema },
            { name: EXTERNAL_RESULT_MODEL, schema: ExternalResultSchema },
            { name: GAME_LIKE_MODEL, schema: GameLikeSchema },
            { name: ExternalGameRecord.name, schema: ExternalGameSchema },
            { name: CreatorClaimRecord.name, schema: CreatorClaimSchema },
            { name: ExternalPlayRecord.name, schema: ExternalPlaySchema },
            { name: ExternalRoomRecord.name, schema: ExternalRoomSchema },
            { name: User.name, schema: UserSchema },
            { name: UgcPackage.name, schema: UgcPackageSchema },
            { name: UgcAsset.name, schema: UgcAssetSchema },
            { name: UgcBuilderProject.name, schema: UgcBuilderProjectSchema },
        ]),
    ],
    controllers: [UgcController, GameSubmissionsController, ExternalGamesController, ExternalRoomsController, CreatorClaimsController, CreatorReviewController, CreatorChangelogController, CreatorFeedbackController, ExternalResultController, GameLikesController],
    providers: [UgcService, GameSubmissionsService, ExternalGamesService, ExternalRoomsService, CreatorClaimsService, ExternalPlayService, AdminGuard, OptionalJwtAuthGuard],
    exports: [UgcService],
})
export class UgcModule {}
