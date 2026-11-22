import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, type OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { createHash, randomUUID } from 'node:crypto';
import { ExternalGameRecord, type ExternalGameDocument } from './schemas/external-game.schema';
import { CreatorClaimRecord, type CreatorClaimDocument } from './schemas/creator-claim.schema';
import { GameSubmission, type GameSubmissionDocument } from './schemas/game-submission.schema';
import { User, type UserDocument } from '../auth/schemas/user.schema';
import { EXTERNAL_GAME_SEEDS } from './external-game-seeds';
import type { ExternalGame, ExternalGameFields, GameRulesDocument } from '../../../../../src/shared/externalGames';
import type { ExternalGameEditDto } from './dtos/external-game.dto';
import { editableGameFields, gameFieldsUpdate } from './external-game-fields';
import { encodeGameImage } from './game-image';
import { createUGCStorageService } from '../../../../../src/server/storage/UGCStorageService';
import { validateGameRulesFile, type GameRulesUpload } from './game-rules-file';
import { detectExternalRoomProtocol } from './external-room-capability';
import { checkExternalEmbed } from './external-embed-check';

@Injectable()
export class ExternalGamesService implements OnModuleInit {
    private readonly storage = createUGCStorageService();
    constructor(
        @InjectModel(ExternalGameRecord.name) private readonly games: Model<ExternalGameDocument>,
        @InjectModel(CreatorClaimRecord.name) private readonly claims: Model<CreatorClaimDocument>,
        @InjectModel(GameSubmission.name) private readonly submissions: Model<GameSubmissionDocument>,
        @InjectModel(User.name) private readonly users: Model<UserDocument>,
    ) {}

    async onModuleInit() {
        await this.claims.init();
        for (const seed of EXTERNAL_GAME_SEEDS) {
            await this.games.updateOne({ gameId: seed.gameId }, { $setOnInsert: seed }, { upsert: true });
        }
    }

    private async project(records: ExternalGameDocument[]): Promise<ExternalGame[]> {
        const claims = await this.claims.find({ gameId: { $in: records.map(record => record.gameId) }, status: 'approved' }).select('gameId applicantId').lean();
        const owners = new Map(claims.map(claim => [claim.gameId, claim.applicantId]));
        const submissions = await this.submissions.find({ submissionId: { $in: records.flatMap(record => record.submissionId ? [record.submissionId] : []) } }).select('submissionId ownerId').lean();
        const users = await this.users.find({ _id: { $in: submissions.map(submission => submission.ownerId) } }).select('username').lean();
        const names = new Map(users.map(user => [String(user._id), user.username]));
        const uploaders = new Map(submissions.map(submission => [submission.submissionId, names.get(submission.ownerId) ?? null]));
        return records.map(record => ({
            gameId: record.gameId, name: record.name, url: record.url, category: record.category, gameMode: record.gameMode, webZipName: record.webZipName,
            minPlayers: record.minPlayers, maxPlayers: record.maxPlayers, durationMinutes: record.durationMinutes,
            author: record.author, authorProfileUrl: record.authorProfileUrl, description: record.description,
            rules: record.rules, rulesDocument: record.rulesDocuments?.[0] ?? record.rulesDocument, rulesDocuments: record.rulesDocuments, coverUrl: record.coverUrl, published: record.published,
            embedStatus: record.embedStatus, embedReason: record.embedReason,
            embedCheckedUrl: record.embedCheckedUrl, embedCheckedAt: record.embedCheckedAt?.toISOString(),
            ownerUserId: owners.get(record.gameId) ?? null,
            uploaderName: record.submissionId ? uploaders.get(record.submissionId) ?? null : null,
            updatedAt: record.updatedAt.toISOString(), createdAt: record.createdAt.toISOString(), discoveryViews: record.discoveryViews ?? 0,
        }));
    }
    async list() { return this.project(await this.games.find({ published: true }).sort({ createdAt: -1 })); }
    async recordDiscoveryView(gameId: string) {
        await this.games.updateOne({ gameId, published: true }, { $inc: { discoveryViews: 1 } }, { timestamps: false });
    }
    async listForReview() {
        const records = await this.games.find({}).sort({ updatedAt: -1 });
        const games = await this.project(records);
        return games.map((game, index) => ({ ...game, submissionId: records[index].submissionId }));
    }
    async canListNativeRooms(gameId: string) {
        return Boolean(await this.games.exists({ gameId, published: true }));
    }
    async get(gameId: string): Promise<ExternalGame> {
        const record = await this.games.findOne({ gameId, published: true });
        if (!record) throw new NotFoundException('游戏不存在或尚未公开');
        if (!record.webZipName && (record.embedCheckedUrl !== record.url || !record.embedCheckedAt || Date.now() - record.embedCheckedAt.getTime() > 24 * 60 * 60 * 1000)) {
            const checkedUrl = record.url;
            const result = await checkExternalEmbed(checkedUrl);
            const keepBlocked = result.status === 'unknown' && record.embedStatus === 'blocked' && record.embedCheckedUrl === checkedUrl;
            const updated = await this.games.findOneAndUpdate({ gameId, url: checkedUrl, published: true }, {
                $set: { embedStatus: keepBlocked ? record.embedStatus : result.status, embedReason: keepBlocked ? record.embedReason : result.reason, embedCheckedUrl: checkedUrl, embedCheckedAt: new Date() },
            }, { new: true, timestamps: false });
            if (updated) Object.assign(record, updated.toObject());
            else return this.get(gameId);
        }
        const [game] = await this.project([record]);
        const blocked = game.embedStatus === 'blocked' && game.embedCheckedUrl === game.url;
        return { ...game, ...(blocked ? undefined : await detectExternalRoomProtocol(game)) };
    }
    async mine(userId: string) {
        const owned = await this.claims.find({ applicantId: userId, status: 'approved' }).select('gameId').lean();
        return this.project(await this.games.find({ gameId: { $in: owned.map(claim => claim.gameId) } }).sort({ updatedAt: -1 }));
    }
    async getOwned(userId: string, gameId: string) {
        await this.assertOwner(userId, gameId);
        const record = await this.games.findOne({ gameId });
        if (!record) throw new NotFoundException('游戏不存在');
        return (await this.project([record]))[0];
    }
    async assertOwner(userId: string, gameId: string) {
        if (!await this.claims.exists({ applicantId: userId, gameId, status: 'approved' })) throw new ForbiddenException('你尚未获得这款游戏的管理权');
    }
    async assertSubmissionEditable(userId: string, gameId?: string) {
        if (!gameId) return;
        const owner = await this.claims.findOne({ gameId, status: 'approved' });
        if (owner && owner.applicantId !== userId) throw new ForbiddenException('游戏已由认证作者管理，你仍可查看原投稿');
    }
    async edit(userId: string, gameId: string, data: ExternalGameEditDto) {
        await this.assertOwner(userId, gameId);
        const record = await this.games.findOne({ gameId });
        if (!record) throw new NotFoundException('游戏不存在');
        const fields = editableGameFields(data);
        const changedUrl = record.url !== fields.url;
        if (changedUrl && record.webZipName) throw new BadRequestException('请在我的投稿中重新上传网页 ZIP');
        Object.assign(record, fields, { published: data.published });
        if (changedUrl) Object.assign(record, { embedStatus: 'unknown', embedReason: '', embedCheckedUrl: undefined, embedCheckedAt: undefined });
        await record.save();
        return (await this.project([record]))[0];
    }
    async uploadCover(userId: string, gameId: string, buffer: Buffer) {
        await this.assertOwner(userId, gameId);
        const converted = await encodeGameImage(buffer);
        const url = await this.storage.upload({ userId, packageId: `external-${gameId}`, fileName: 'cover.webp', fileBuffer: converted, contentType: 'image/webp' });
        const coverUrl = `${url}?v=${createHash('sha256').update(converted).digest('hex').slice(0, 16)}`;
        await this.games.updateOne({ gameId }, { $set: { coverUrl } });
        return { coverUrl };
    }
    async uploadRules(userId: string, gameId: string, file: GameRulesUpload) {
        await this.assertOwner(userId, gameId);
        const validated = validateGameRulesFile(file);
        const url = await this.storage.upload({ userId, packageId: `external-${gameId}`, fileName: validated.fileName, fileBuffer: file.buffer, contentType: validated.contentType });
        const rulesDocument = { url, name: validated.name, size: validated.size };
        const record = await this.games.findOne({ gameId });
        if (!record) throw new NotFoundException('游戏不存在');
        const previous = record.rulesDocuments ?? (record.rulesDocument ? [record.rulesDocument] : []);
        const rulesDocuments = [...previous.filter(item => item.url !== url), rulesDocument];
        const updated = await this.games.updateOne({ gameId, updatedAt: record.updatedAt }, { $set: { rulesDocuments, rules: '' }, $unset: { rulesDocument: 1 } });
        if (!updated.matchedCount) throw new ConflictException('规则文件已发生变化，请刷新后重试上传');
        return { rulesDocument };
    }
    async removeRules(userId: string, gameId: string, url?: string) {
        await this.assertOwner(userId, gameId);
        const record = await this.games.findOne({ gameId });
        if (!record) throw new NotFoundException('游戏不存在');
        const remaining = url ? (record.rulesDocuments ?? (record.rulesDocument ? [record.rulesDocument] : [])).filter(item => item.url !== url) : [];
        const updated = await this.games.updateOne({ gameId, updatedAt: record.updatedAt }, remaining.length ? { $set: { rulesDocuments: remaining }, $unset: { rulesDocument: 1 } } : { $unset: { rulesDocument: 1, rulesDocuments: 1 } });
        if (!updated.matchedCount) throw new ConflictException('规则文件已发生变化，请刷新后重试');
        return { removed: true };
    }
    async unpublishSubmission(submissionId: string, gameId: string) {
        await this.games.updateOne({ submissionId, gameId }, { $set: { published: false } });
    }
    async publishSubmission(submissionId: string, submitterId: string, fields: ExternalGameFields, coverUrl: string, rulesDocument?: GameRulesDocument, webZipName?: string, rulesDocuments?: GameRulesDocument[]) {
        const existing = await this.games.findOne({ submissionId });
        await this.assertSubmissionEditable(submitterId, existing?.gameId);
        const values = editableGameFields(fields);
        const fieldUpdate = gameFieldsUpdate(fields);
        const documents = rulesDocuments ?? (rulesDocument ? [rulesDocument] : []);
        const update = {
            ...fieldUpdate.$set, ...(coverUrl?.trim() ? { coverUrl } : {}), published: true, ...(documents.length ? { rulesDocuments: documents } : {}), ...(webZipName ? { webZipName } : {}),
            ...(existing && existing.url !== values.url ? { embedStatus: 'unknown', embedReason: '', embedCheckedUrl: null, embedCheckedAt: null } : {}),
        };
        const record = await this.games.findOneAndUpdate({ submissionId }, {
            $set: update, $unset: { ...fieldUpdate.$unset, rulesDocument: 1, ...(!documents.length ? { rulesDocuments: 1 } : {}), ...(!webZipName ? { webZipName: 1 } : {}) }, $setOnInsert: { gameId: `external-${randomUUID()}` },
        }, { upsert: true, new: true });
        return record!.gameId;
    }
}
