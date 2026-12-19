import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, type OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { createHash, randomUUID } from 'node:crypto';
import { ExternalGameRecord, type ExternalGameDocument } from './schemas/external-game.schema';
import { CreatorClaimRecord, type CreatorClaimDocument } from './schemas/creator-claim.schema';
import { GameSubmission, type GameSubmissionDocument } from './schemas/game-submission.schema';
import { User, type UserDocument } from '../auth/schemas/user.schema';
import { EXTERNAL_GAME_SEEDS, EXTERNAL_SITE_EMBED_REASON, REMOVED_PORTAL_SEED_ENTRIES } from './external-game-seeds';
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
        // 旧的原站链接没有接入房间协议，点击卡片即可开始，无需经过详情。
        await this.games.updateOne({
            gameId: 'external-yuanyi-games', url: 'https://yuanyigames.top/',
            description: '独立网页游戏。作者 B 站主页：https://space.bilibili.com/31976469',
            webZipName: { $in: [null, ''] },
        }, { $set: { directLink: true } });
        // 下架曾误收的第三方大厅/合集网页，只提供具体游戏。
        for (const [gameId, url] of REMOVED_PORTAL_SEED_ENTRIES) {
            await this.games.updateOne({ gameId, url, webZipName: { $in: [null, ''] } }, { $set: { published: false } });
        }
        // 原站提供了登录后直达罪案疑云的参数，仅迁移保留原始资料的旧记录。
        await this.games.updateOne({
            gameId: 'external-link-detective', url: 'https://skfriends.asia:666/',
            description: '在朋友们的桌游大厅选择罪案疑云。',
        }, { $set: {
            url: 'https://skfriends.asia:666/?game=crime', description: '与其他探长争先破解案件。原站登录后进入游戏。',
            published: true, directLink: true, embedStatus: 'blocked', embedReason: EXTERNAL_SITE_EMBED_REASON, embedCheckedUrl: 'https://skfriends.asia:666/?game=crime',
        }, $unset: { embedCheckedAt: 1 } });
        // 将未修改的矩阵潜袭欢迎页迁移到原站对战大厅。
        await this.games.updateOne({
            gameId: 'external-link-netrunner', url: 'https://play.sneakdoorbeta.net/', description: '矩阵潜袭在线对战。',
        }, { $set: { url: 'https://play.sneakdoorbeta.net/play', embedStatus: 'blocked', embedReason: EXTERNAL_SITE_EMBED_REASON, embedCheckedUrl: 'https://play.sneakdoorbeta.net/play' },
            $unset: { embedCheckedAt: 1 } });
        for (const seed of EXTERNAL_GAME_SEEDS) {
            if (!seed.gameId.startsWith('external-link-ihaf-')) continue;
            await this.games.updateOne({ gameId: seed.gameId, url: seed.url, description: `${seed.name}在线游戏。` }, { $set: { description: seed.description } });
        }
        // 仅迁移仍保留原始大厅地址和说明的单游戏入口。
        for (const [gameId, description] of [
            ['external-link-brass-birmingham', '在 BoardGoGo 大厅选择工业革命：伯明翰。'],
            ['external-link-brass-pittsburgh', '在 BoardGoGo 大厅选择工业革命：匹兹堡。'],
        ]) {
            const seed = EXTERNAL_GAME_SEEDS.find(item => item.gameId === gameId);
            if (!seed) continue;
            await this.games.updateOne({ gameId, url: 'https://boardgogo.com/', description }, {
                $set: { url: seed.url, description: seed.description, embedStatus: 'blocked', embedReason: EXTERNAL_SITE_EMBED_REASON, embedCheckedUrl: seed.url },
                $unset: { embedCheckedAt: 1 },
            });
        }
        await this.games.updateOne({ gameId: 'external-link-tragedy-looper', url: 'https://tragic-aiplay.cn/index.html', name: '惨剧轮回' }, { $set: { name: '惨剧轮回（密码 tongzi）' } });
        // 将第三方网站收录条目统一收敛为仅外跳、禁止误判为站内 iframe 内嵌。
        for (const seed of EXTERNAL_GAME_SEEDS) {
            if (!seed.gameId.startsWith('external-link-')) continue;
            await this.games.updateOne({
                gameId: seed.gameId, url: seed.url, webZipName: { $in: [null, ''] },
            }, { $set: {
                directLink: true,
                embedStatus: 'blocked',
                embedReason: EXTERNAL_SITE_EMBED_REASON,
                embedCheckedUrl: seed.url,
            } });
        }
        // 仅修正本次收录中已经写入的旧封面，不覆盖用户后来设置的封面或网址。
        const oldSeedCovers: Record<string, string | string[]> = {
            'external-yuanyi-games': '',
            'external-link-wonderland-war': '',
            'external-link-apocalypse': '', 'external-link-catan': '', 'external-link-terrorscape': '',
            'external-link-magical-athlete': '', 'external-link-scout': '', 'external-link-love-letter': '',
            'external-link-mindbug': '',
            'external-link-manila': 'https://bghall.cn/assets/home/manila-cover.a6ddfc7b490c.webp',
            'external-link-lifeboat-big-box': 'https://bghall.cn/assets/home/lifeboat-big-box-cover.56911d2d8bd3.webp',
            'external-link-dig-your-way-out': 'https://bghall.cn/assets/home/dig-your-way-out-cover.5712028a369b.webp',
            'external-link-fantasy-exploration': 'https://bghall.cn/assets/home/fantasy-exploration-cover.72a617a2a21e.webp',
            'external-link-pet-hunter': 'https://bghall.cn/assets/home/pet-hunter-cover.55f6bb87ded9.webp',
            'external-link-ark-nova': '', 'external-link-burgundy': '',
            'external-link-dune-imperium': '', 'external-link-stellar-echo': '',
            'external-link-sky-team': '', 'external-link-forest-shuffle': '',
            'external-link-open-agricola': '', 'external-link-netrunner': ['', 'https://www.fantasyflightgames.com/ffg_content/android-netrunner/ADN01-box-left.png'],
            'external-link-brass-pittsburgh': '',
            'external-link-world-order': '', 'external-link-asteriated-grail': ['', 'https://boardgamer.org/wp-content/uploads/BGLAST.jpg'],
            'external-link-witchwildhunt': '',
            'external-link-boardol': '', 'external-link-boardverse': '', 'external-link-bghall': '',
            'external-link-boardgogo': '', 'external-link-skfriends': '',
            'external-link-ihaf': '', 'external-link-pokemon-battle': '',
            'external-link-seven-wonders-duel': 'https://boardgamesociety.cn/assets/discovery/seven-wonders-duel.webp',
            'external-link-kingdom-come': 'https://boardol.com/a/logo-kcd.b063479a87.webp',
            'external-link-drillers': 'https://boardol.com/a/logo-drillers.0d2ef88ca4.webp',
            'external-link-endeavor-deep-sea': 'https://boardol.com/a/logo-eds.eada368745.webp',
        };
        for (const seed of EXTERNAL_GAME_SEEDS) {
            if (!Object.hasOwn(oldSeedCovers, seed.gameId)) continue;
            const previous = oldSeedCovers[seed.gameId];
            await this.games.updateOne({ gameId: seed.gameId, url: seed.url, coverUrl: { $in: Array.isArray(previous) ? previous : [previous] } }, { $set: { coverUrl: seed.coverUrl } });
        }
        // 为曾处于“未分类”或未补齐模式/人数的种子记录收敛补全真实分类、玩法模式、推荐人数与时长，不覆盖人工已修改的值。
        const unverifiedRanges: Record<string, readonly [min: number, max: number, category?: string]> = {
            'external-link-apocalypse': [2, 5],
            'external-link-fantasy-exploration': [2, 4],
            'external-link-pet-hunter': [2, 4, 'card'],
            'external-link-alpine-lakes': [2, 4],
            'external-link-detective': [1, 6],
            'external-link-witchwildhunt': [2, 4],
            'external-link-ihaf-lumeng-dragon': [2, 4],
            'external-link-ihaf-dunhuang-nine-deer': [2, 4],
            'external-link-ihaf-game-e22e513a': [3, 8],
        };
        for (const seed of EXTERNAL_GAME_SEEDS) {
            await this.games.updateOne({ gameId: seed.gameId, category: 'uncategorized' }, { $set: { category: seed.category } });
            await this.games.updateOne({
                gameId: seed.gameId,
                $or: [{ gameMode: { $exists: false } }, { gameMode: null }, { gameMode: '' }],
            }, { $set: { gameMode: seed.gameMode } });
            await this.games.updateOne({
                gameId: seed.gameId,
                $or: [{ minPlayers: { $exists: false } }, { minPlayers: null }],
            }, { $set: { minPlayers: seed.minPlayers, maxPlayers: seed.maxPlayers } });
            const previousRange = unverifiedRanges[seed.gameId];
            if (previousRange) {
                const [oldMin, oldMax, oldCategory] = previousRange;
                await this.games.updateOne(
                    { gameId: seed.gameId, minPlayers: oldMin, maxPlayers: oldMax },
                    { $set: { minPlayers: seed.minPlayers, maxPlayers: seed.maxPlayers } },
                );
                if (oldCategory) {
                    await this.games.updateOne({ gameId: seed.gameId, category: oldCategory }, { $set: { category: seed.category } });
                }
            }
            await this.games.updateOne({
                gameId: seed.gameId,
                $or: [{ bestPlayers: { $exists: false } }, { bestPlayers: null }, { bestPlayers: { $size: 0 } }],
            }, { $set: { bestPlayers: seed.bestPlayers } });
            await this.games.updateOne({
                gameId: seed.gameId,
                $or: [{ durationMinutes: { $exists: false } }, { durationMinutes: null }],
            }, { $set: { durationMinutes: seed.durationMinutes } });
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
            gameId: record.gameId, name: record.name, url: record.url, category: record.category, gameMode: record.gameMode, preferredOrientation: record.preferredOrientation, webZipName: record.webZipName, directLink: record.directLink,
            bestPlayers: record.bestPlayers, minPlayers: record.minPlayers, maxPlayers: record.maxPlayers, durationMinutes: record.durationMinutes,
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
        const owners = await this.claims.find({ gameId: { $in: records.map(record => record.gameId) }, status: 'approved' }).select('gameId applicantId').lean();
        const accounts = await this.users.find({ _id: { $in: owners.map(owner => owner.applicantId) } }).select('username').lean();
        const accountNames = new Map(accounts.map(account => [String(account._id), account.username]));
        const ownerNames = new Map(owners.map(owner => [owner.gameId, accountNames.get(owner.applicantId) ?? null]));
        const sourceRecords = await this.submissions.find({ submissionId: { $in: records.flatMap(record => record.submissionId ? [record.submissionId] : []) } }).select('submissionId createdAt').lean();
        const uploadDates = new Map(sourceRecords.map(source => [source.submissionId, source.createdAt?.toISOString() ?? null]));
        return games.map((game, index) => ({ ...game, submissionId: records[index].submissionId, uploadedAt: records[index].submissionId ? uploadDates.get(records[index].submissionId!) ?? null : null, currentOwnerName: ownerNames.get(game.gameId) ?? null }));
    }
    async canListNativeRooms(gameId: string) {
        return Boolean(await this.games.exists({ gameId, published: true }));
    }
    async filterPublishedGameIds(gameIds: string[]): Promise<Set<string>> {
        const ids = [...new Set(gameIds)];
        if (!ids.length) return new Set();
        const records = await this.games.find({ gameId: { $in: ids }, published: true }).select('gameId').lean();
        return new Set(records.map(record => record.gameId));
    }
    async get(gameId: string): Promise<ExternalGame> {
        const record = await this.games.findOne({ gameId, published: true });
        if (!record) throw new NotFoundException('游戏不存在或尚未公开');
        const embedCacheMs = record.embedStatus === 'unknown' ? 60_000 : 24 * 60 * 60 * 1000;
        if (!record.webZipName && !record.directLink && (record.embedCheckedUrl !== record.url || !record.embedCheckedAt || Date.now() - record.embedCheckedAt.getTime() > embedCacheMs)) {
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
        const blocked = (game.directLink && !game.webZipName) || (game.embedStatus === 'blocked' && game.embedCheckedUrl === game.url);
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
        if (await this.games.exists({ gameId, deletionPendingAt: { $exists: true } })) throw new ConflictException('作品正在删除，不能修改');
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
        const update = gameFieldsUpdate(data);
        const updated = await this.games.findOneAndUpdate({ gameId, updatedAt: record.updatedAt, deletionPendingAt: { $exists: false } }, {
            $set: { ...update.$set, published: data.published, ...(changedUrl ? { embedStatus: 'unknown', embedReason: '' } : {}) },
            $unset: { ...update.$unset, ...(changedUrl ? { embedCheckedUrl: 1, embedCheckedAt: 1 } : {}) },
        }, { new: true });
        if (!updated) throw new ConflictException('作品已发生变化或正在删除，请刷新后重试');
        return (await this.project([updated]))[0];
    }
    private async cleanupInterruptedGameUpload(userId: string, gameId: string) {
        const current = await this.games.findOne({ gameId });
        if (current && !current.deletionPendingAt) return;
        await this.storage.deleteExternalGameAssets(userId, gameId);
    }
    async uploadCover(userId: string, gameId: string, buffer: Buffer) {
        await this.assertOwner(userId, gameId);
        const converted = await encodeGameImage(buffer);
        const url = await this.storage.upload({ userId, packageId: `external-${gameId}`, fileName: 'cover.webp', fileBuffer: converted, contentType: 'image/webp' });
        const coverUrl = `${url}?v=${createHash('sha256').update(converted).digest('hex').slice(0, 16)}`;
        const updated = await this.games.updateOne({ gameId, deletionPendingAt: { $exists: false } }, { $set: { coverUrl } });
        if (!updated.matchedCount) { await this.cleanupInterruptedGameUpload(userId, gameId); throw new ConflictException('作品已发生变化或正在删除'); }
        return { coverUrl };
    }
    async uploadRules(userId: string, gameId: string, file: GameRulesUpload) {
        await this.assertOwner(userId, gameId);
        const validated = validateGameRulesFile(file);
        const url = await this.storage.upload({ userId, packageId: `external-${gameId}`, fileName: validated.fileName, fileBuffer: file.buffer, contentType: validated.contentType });
        const rulesDocument = { url, name: validated.name, size: validated.size };
        const record = await this.games.findOne({ gameId });
        if (!record || record.deletionPendingAt) { await this.cleanupInterruptedGameUpload(userId, gameId); throw new ConflictException('作品已发生变化或正在删除'); }
        const previous = record.rulesDocuments ?? (record.rulesDocument ? [record.rulesDocument] : []);
        const rulesDocuments = [...previous.filter(item => item.url !== url), rulesDocument];
        const updated = await this.games.updateOne({ gameId, updatedAt: record.updatedAt, deletionPendingAt: { $exists: false } }, { $set: { rulesDocuments, rules: '' }, $unset: { rulesDocument: 1 } });
        if (!updated.matchedCount) { await this.cleanupInterruptedGameUpload(userId, gameId); throw new ConflictException('规则文件已发生变化，请刷新后重试上传'); }
        return { rulesDocument };
    }
    async removeRules(userId: string, gameId: string, url?: string) {
        await this.assertOwner(userId, gameId);
        const record = await this.games.findOne({ gameId });
        if (!record) throw new NotFoundException('游戏不存在');
        const remaining = url ? (record.rulesDocuments ?? (record.rulesDocument ? [record.rulesDocument] : [])).filter(item => item.url !== url) : [];
        const updated = await this.games.updateOne({ gameId, updatedAt: record.updatedAt, deletionPendingAt: { $exists: false } }, remaining.length ? { $set: { rulesDocuments: remaining }, $unset: { rulesDocument: 1 } } : { $unset: { rulesDocument: 1, rulesDocuments: 1 } });
        if (!updated.matchedCount) throw new ConflictException('规则文件已发生变化，请刷新后重试');
        return { removed: true };
    }
    /** 锁定目标作品并确认资源没有被其他作品引用；不根据名称匹配。 */
    async prepareSubmissionPurge(submissionId: string, gameId: string) {
        if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(submissionId) || !/^external-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(gameId)) throw new BadRequestException('作品或投稿编号无效');
        const game = await this.games.findOne({ gameId });
        if (game && game.submissionId !== submissionId) throw new ConflictException('作品与投稿的关联已变化');
        const referencedAsset = new RegExp(`/ugc/[^/]+/(?:submission-${submissionId}|external-${gameId})/`);
        const referencedPackage = new RegExp(`(?:/web-game-packages/${submissionId}/|//${submissionId}\\.)`);
        const anyReference = [{ url: referencedPackage }, { coverUrl: referencedAsset }, { 'rulesDocument.url': referencedAsset }, { 'rulesDocuments.url': referencedAsset }];
        if (await this.games.exists({ gameId: { $ne: gameId }, $or: anyReference }) ||
            await this.submissions.exists({ submissionId: { $ne: submissionId }, deletedAt: { $exists: false }, $or: anyReference })) {
            throw new ConflictException('其他作品仍引用此作品资源，无法彻底删除');
        }
        const claimRecords = await this.claims.find({ gameId }).select('applicantId').lean();
        if (game) {
            const result = await this.games.updateOne({ gameId, submissionId }, { $set: { published: false, deletionPendingAt: game.deletionPendingAt ?? new Date() } });
            if (!result.matchedCount) throw new ConflictException('作品关联已变化，请重试');
        }
        return { authorIds: [...new Set(claimRecords.map(claim => claim.applicantId).filter(Boolean))], hasZip: Boolean(game?.webZipName) };
    }

    async finishSubmissionPurge(submissionId: string, gameId: string, authorIds: string[]) {
        for (const authorId of authorIds) await this.storage.deleteExternalGameAssets(authorId, gameId);
        await this.games.db.collection('externalgameresults').deleteMany({ gameId });
        await this.games.db.collection('gamechangelogs').deleteMany({ gameId });
        await this.games.deleteOne({ gameId, submissionId, deletionPendingAt: { $exists: true } });
        await this.claims.deleteMany({ gameId });
    }

    async unpublishByAdmin(gameId: string) {
        const result = await this.games.updateOne({ gameId, deletionPendingAt: { $exists: false } }, { $set: { published: false } });
        if (!result.matchedCount) throw new NotFoundException('作品不存在或正在删除');
        return { unpublished: true };
    }
    async unpublishSubmission(submissionId: string, gameId: string) {
        const result = await this.games.updateOne({ submissionId, gameId }, { $set: { published: false } });
        if (!result.matchedCount) throw new NotFoundException('投稿关联的作品不存在或已变化');
    }
    async publishSubmission(submissionId: string, _submitterId: string, fields: ExternalGameFields, coverUrl: string, rulesDocument?: GameRulesDocument, webZipName?: string, rulesDocuments?: GameRulesDocument[]) {
        const existing = await this.games.findOne({ submissionId });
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
