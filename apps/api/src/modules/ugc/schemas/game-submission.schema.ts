import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';
import type { GameRulesDocument } from '../../../../../../src/shared/externalGames';
import { GameRulesDocumentSchema } from '../game-rules-file';
export type GameSubmissionDocument = HydratedDocument<GameSubmission>;

/** An external game's review record, never a runnable engine package. */
@Schema({ timestamps: true })
export class GameSubmission {
    @Prop({ type: String, required: true, unique: true }) submissionId!: string;
    @Prop({ type: String, required: true, index: true }) ownerId!: string;
    @Prop({ type: String, required: true }) name!: string;
    @Prop({ type: String, required: true }) url!: string;
    @Prop({ type: String }) webZipName?: string;
    @Prop({ type: String, required: true }) category!: string;
    @Prop({ type: String, enum: ['competitive', 'cooperative', 'mixed'] }) gameMode?: 'competitive' | 'cooperative' | 'mixed';
    @Prop({ type: String, enum: ['landscape', 'portrait'] }) preferredOrientation?: 'landscape' | 'portrait';
    @Prop({ type: [Number], default: undefined }) bestPlayers?: number[];
    @Prop({ type: Number }) minPlayers?: number;
    @Prop({ type: Number }) maxPlayers?: number;
    @Prop({ type: Number }) durationMinutes?: number;
    @Prop({ type: String, default: '' }) author!: string;
    @Prop({ type: String, default: '' }) authorProfileUrl!: string;
    @Prop({ type: String }) gameId?: string;
    @Prop({ type: String }) reviewRevision?: string;
    @Prop({ type: String }) reviewerId?: string;
    @Prop({ type: String, default: '' }) description!: string;
    @Prop({ type: String, default: '' }) rules!: string;
    @Prop({ type: GameRulesDocumentSchema }) rulesDocument?: GameRulesDocument;
    @Prop({ type: [GameRulesDocumentSchema], default: undefined }) rulesDocuments?: GameRulesDocument[];
    @Prop({ type: String, default: '' }) coverUrl!: string;
    @Prop({ type: String, enum: ['draft', 'pending', 'approved', 'rejected'], default: 'draft' }) status!: 'draft' | 'pending' | 'approved' | 'rejected';
    @Prop({ type: String, default: '' }) reviewComment!: string;
    @Prop({ type: Date }) deletedAt?: Date;
    @Prop({ type: Date }) deletionPendingAt?: Date;
    @Prop({ type: Date }) cleanupStartedAt?: Date;
    createdAt!: Date;
    updatedAt!: Date;
}
export const GameSubmissionSchema = SchemaFactory.createForClass(GameSubmission);
GameSubmissionSchema.index({ ownerId: 1, updatedAt: -1 });
