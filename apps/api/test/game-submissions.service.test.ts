import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Model } from 'mongoose';
const storage = vi.hoisted(() => ({ upload: vi.fn(), deleteSubmissionAssets: vi.fn() }));
vi.mock('../../../src/server/storage/UGCStorageService', () => ({ createUGCStorageService: () => storage }));
import { GameSubmissionsService } from '../src/modules/ugc/game-submissions.service';
import type { GameSubmissionDocument } from '../src/modules/ugc/schemas/game-submission.schema';
import type { ExternalGamesService } from '../src/modules/ugc/external-games.service';
const draft = { name: ' 测试游戏 ', description: '游戏介绍', url: 'https://example.com/game', category: 'card', minPlayers: 2, maxPlayers: 4, author: '作者', rules: '规则' };
const createService = () => {
    const model = { create: vi.fn(async data => data), findOne: vi.fn(), findOneAndUpdate: vi.fn(), updateOne: vi.fn(), deleteOne: vi.fn() };
    const games = { assertSubmissionEditable: vi.fn(), publishSubmission: vi.fn(async () => 'external-published'), unpublishSubmission: vi.fn(), prepareSubmissionPurge: vi.fn(), finishSubmissionPurge: vi.fn() } as unknown as ExternalGamesService;
    return { model, games, service: new GameSubmissionsService(model as unknown as Model<GameSubmissionDocument>, games) };
};
beforeEach(() => vi.clearAllMocks());
describe('外部游戏投稿持久化', () => {
    it('创建规范化草稿，不把提交资料当成已发布游戏', async () => {
        const { service, model } = createService();
        const record = await service.create('owner', draft);
        expect(model.create).toHaveBeenCalledWith(expect.objectContaining({ name: '测试游戏', ownerId: 'owner', status: 'draft' }));
        expect(record.submissionId).toBeTruthy();
    });
    it('禁止反转人数范围，介绍可省略', async () => {
        const { service } = createService();
        expect(() => service.create('owner', { ...draft, minPlayers: 5 })).toThrow('最少人数');
        expect((await service.create('owner', { ...draft, description: ' ' })).description).toBe('');
    });
    it('不能更新别人的投稿，查询必须同时限定所有者和投稿编号', async () => {
        const { service, model } = createService(); model.findOne.mockResolvedValue(null);
        await expect(service.update('other', 'id', draft)).rejects.toThrow('没有找到');
        expect(model.findOne).toHaveBeenCalledWith({ ownerId: 'other', submissionId: 'id', deletedAt: { $exists: false } });
    });
    it('上传者仍能更新已被作者认领的自己的投稿', async () => {
        const { service, model, games } = createService();
        const record = { ...draft, _id: 'record', ownerId: 'uploader', gameId: 'external-id', status: 'approved', updatedAt: new Date() };
        model.findOne.mockResolvedValue(record);
        model.findOneAndUpdate.mockResolvedValue({ ...record, status: 'draft' });
        await service.update('uploader', 'id', draft);
        expect(model.findOne).toHaveBeenCalledWith({ ownerId: 'uploader', submissionId: 'id', deletedAt: { $exists: false } });
        expect(games.assertSubmissionEditable).not.toHaveBeenCalled();
    });
    it('最佳人数必须在支持人数范围内并保持多个值', async () => {
        const { service, model } = createService();
        await service.create('owner', { ...draft, bestPlayers: [2, 3] });
        expect(model.create).toHaveBeenCalledWith(expect.objectContaining({ bestPlayers: [2, 3] }));
        expect(() => service.create('owner', { ...draft, bestPlayers: [5] })).toThrow('最佳人数');
    });
    it('支持保存和清空屏幕方向偏好', async () => {
        const { service, model } = createService();
        await service.create('owner', { ...draft, preferredOrientation: 'portrait' });
        expect(model.create).toHaveBeenCalledWith(expect.objectContaining({ preferredOrientation: 'portrait' }));

        const record = { ...draft, _id: 'record', ownerId: 'owner', submissionId: 'id', status: 'draft', preferredOrientation: 'portrait', updatedAt: new Date() };
        model.findOne.mockResolvedValue(record);
        model.findOneAndUpdate.mockResolvedValue({ ...record, preferredOrientation: undefined });
        await service.update('owner', 'id', { ...draft, preferredOrientation: 'auto' });
        expect(model.findOneAndUpdate).toHaveBeenCalledWith(
            expect.anything(),
            expect.objectContaining({ $unset: expect.objectContaining({ preferredOrientation: 1 }) }),
            { new: true },
        );
    });
    it('草稿可以不上传封面，发布时直接进入收录流程', async () => {
        const { service, model } = createService();
        const record = { ...draft, coverUrl: '', status: 'draft', reviewComment: '', updatedAt: new Date(), save: vi.fn() };
        model.findOne.mockResolvedValue(record);
        model.findOneAndUpdate.mockResolvedValue({ ...record, status: 'pending' });
        const publish = vi.spyOn(service, 'review').mockResolvedValue({ status: 'approved' } as GameSubmissionDocument);
        expect((await service.submit('owner', 'id')).status).toBe('approved');
        expect(publish).toHaveBeenCalledWith(undefined, 'id', { decision: 'approved', revision: record.updatedAt.toISOString() });
        expect(record.save).not.toHaveBeenCalled();
    });
    it('彻底删除清理失败保留锁定记录，可对同一投稿重试', async () => {
        const { service, model, games } = createService();
        const pending = { ...draft, _id: 'record', ownerId: 'owner', submissionId: 'id', gameId: 'external-id', status: 'approved', updatedAt: new Date(), deletionPendingAt: new Date(), cleanupStartedAt: new Date() };
        model.findOne.mockResolvedValue(pending);
        vi.mocked(games.prepareSubmissionPurge).mockResolvedValue({ hasZip: false, authorIds: ['author'] });
        storage.deleteSubmissionAssets.mockRejectedValueOnce(new Error('存储故障')).mockResolvedValueOnce(undefined);
        await expect(service.purge('owner', 'id')).rejects.toThrow('存储故障');
        expect(model.deleteOne).not.toHaveBeenCalled();
        expect(games.finishSubmissionPurge).not.toHaveBeenCalled();
        model.deleteOne.mockResolvedValue({ deletedCount: 1 });
        await expect(service.purge('owner', 'id')).resolves.toEqual({ deleted: true });
        expect(games.finishSubmissionPurge).toHaveBeenCalledWith('id', 'external-id', ['author']);
        expect(model.deleteOne).toHaveBeenCalledWith({ _id: 'record', ownerId: 'owner', submissionId: 'id', deletionPendingAt: { $exists: true } });
    });
    it('并发删除已进入清理阶段后，迟到的规则上传会回收其投稿目录', async () => {
        const { service, model } = createService();
        const record = { ...draft, ownerId: 'owner', submissionId: 'id', status: 'draft', updatedAt: new Date() };
        model.findOne.mockResolvedValueOnce(record).mockResolvedValueOnce({ ...record, deletionPendingAt: new Date(), cleanupStartedAt: new Date() });
        model.findOneAndUpdate.mockResolvedValue(null);
        storage.upload.mockResolvedValue('/assets/ugc/owner/submission-id/rules.txt');
        storage.deleteSubmissionAssets.mockResolvedValue(undefined);
        await expect(service.uploadRules('owner', 'id', { buffer: Buffer.from('规则'), originalname: 'rules.txt', mimetype: 'text/plain' })).rejects.toThrow('投稿已发生变化');
        expect(storage.deleteSubmissionAssets).toHaveBeenCalledWith('owner', 'id');
    });
    it('删除预检尚未完成时不抢先清理可能共享的附件', async () => {
        const { service, model } = createService();
        const record = { ...draft, ownerId: 'owner', submissionId: 'id', status: 'draft', updatedAt: new Date() };
        model.findOne.mockResolvedValueOnce(record).mockResolvedValueOnce({ ...record, deletionPendingAt: new Date() });
        model.findOneAndUpdate.mockResolvedValue(null);
        storage.upload.mockResolvedValue('/assets/ugc/owner/submission-id/rules.txt');
        await expect(service.uploadRules('owner', 'id', { buffer: Buffer.from('规则'), originalname: 'rules.txt', mimetype: 'text/plain' })).rejects.toThrow('投稿已发生变化');
        expect(storage.deleteSubmissionAssets).not.toHaveBeenCalled();
    });

    it('清理中的投稿不允许继续编辑', async () => {
        const { service, model } = createService();
        model.findOne.mockResolvedValue({ ...draft, deletionPendingAt: new Date() });
        await expect(service.update('owner', 'id', draft)).rejects.toThrow('正在彻底删除');
    });

    it('下架仅隐藏本人的关联游戏，保留投稿', async () => {
        const { service, model, games } = createService();
        model.findOne.mockResolvedValue({ submissionId: 's1', gameId: 'external-id' });
        await expect(service.unlist('owner', 's1')).resolves.toEqual({ unpublished: true });
        expect(model.findOne).toHaveBeenCalledWith({ ownerId: 'owner', submissionId: 's1', deletedAt: { $exists: false } });
        expect(games.unpublishSubmission).toHaveBeenCalledWith('s1', 'external-id');
        expect(model.updateOne).not.toHaveBeenCalled();
    });
    it('不能彻底删除别人的投稿', async () => {
        const { service, model, games } = createService();
        model.findOne.mockResolvedValue(null);
        await expect(service.remove('other', 'id')).rejects.toThrow('没有找到');
        expect(model.findOne).toHaveBeenCalledWith({ ownerId: 'other', submissionId: 'id' });
        expect(games.prepareSubmissionPurge).not.toHaveBeenCalled();
    });
});

describe('投稿规则文件合同', () => {
    const pdf = () => ({ buffer: Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\n%%EOF\n'), originalname: '规则.pdf', mimetype: 'application/pdf' });
    const record = () => ({ ...draft, submissionId: 'draft-id', ownerId: 'owner', status: 'draft', updatedAt: new Date(), coverUrl: '/cover.webp' });
    it('规则文件写入存储及草稿，文件路径不使用用户文件名', async () => {
        const { model, service } = createService();
        model.findOne.mockResolvedValue(record()); model.findOneAndUpdate.mockResolvedValue({});
        storage.upload.mockResolvedValue('/assets/ugc/owner/submission-draft-id/rules.pdf');
        const result = await service.uploadRules('owner', 'draft-id', pdf());
        expect(result.rulesDocument).toEqual(expect.objectContaining({ name: '规则.pdf', size: pdf().buffer.length, url: expect.stringContaining('/assets/ugc/') }));
        expect(storage.upload).toHaveBeenCalledWith(expect.objectContaining({ userId: 'owner', packageId: 'submission-draft-id', fileName: expect.stringMatching(/^rules-[a-f0-9]+\.pdf$/), contentType: 'application/pdf' }));
        expect(model.findOneAndUpdate).toHaveBeenCalledWith(expect.objectContaining({ ownerId: 'owner', status: { $ne: 'pending' } }), expect.objectContaining({ $set: expect.objectContaining({ rulesDocuments: [result.rulesDocument], status: 'draft' }) }), { new: true });
    });
    it('普通字段不能伪造规则文件地址', async () => {
        const { service, model } = createService();
        await service.create('owner', { ...draft, rulesDocument: { url: 'https://evil.invalid/forged.pdf' } } as typeof draft);
        expect(model.create.mock.calls[0][0]).not.toHaveProperty('rulesDocument');
    });
    it('待审核或他人投稿不允许替换与移除规则文件', async () => {
        const { service, model } = createService();
        model.findOne.mockResolvedValue({ ...record(), status: 'pending' });
        await expect(service.uploadRules('owner', 'draft-id', pdf())).rejects.toThrow('审核');
        await expect(service.removeRules('owner', 'draft-id')).rejects.toThrow('审核');
        model.findOne.mockResolvedValue(null);
        await expect(service.uploadRules('other', 'draft-id', pdf())).rejects.toThrow('没有找到');
        expect(storage.upload).not.toHaveBeenCalled();
    });
    it('拒绝伪装文件及超限文件且不写存储', async () => {
        const { service, model } = createService(); model.findOne.mockResolvedValue(record());
        await expect(service.uploadRules('owner', 'draft-id', { ...pdf(), buffer: Buffer.from('<html>fake</html>') })).rejects.toThrow('PDF');
        await expect(service.uploadRules('owner', 'draft-id', { ...pdf(), buffer: Buffer.alloc(10 * 1024 * 1024 + 1) })).rejects.toThrow('10 MB');
        expect(storage.upload).not.toHaveBeenCalled();
    });
    it('移除规则文件会清空元数据，不能保留旧文件引用', async () => {
        const { service, model } = createService();
        model.findOne.mockResolvedValue(record()); model.findOneAndUpdate.mockResolvedValue({});
        await service.removeRules('owner', 'draft-id');
        expect(model.findOneAndUpdate).toHaveBeenCalledWith(expect.objectContaining({ ownerId: 'owner', status: { $ne: 'pending' } }), expect.objectContaining({ $unset: expect.objectContaining({ rulesDocument: 1 }) }), { new: true });
    });
    it('审核发布向公开游戏传递草稿中已保存的规则文件', async () => {
        const { service, model, games } = createService();
        const rulesDocument = { url: '/assets/ugc/owner/submission-draft-id/rules.pdf', name: '规则.pdf', size: 500 };
        const pending = { ...record(), status: 'pending', rulesDocument };
        model.findOne.mockResolvedValue(pending); model.findOneAndUpdate.mockResolvedValue({ ...pending, status: 'approved' });
        await service.review('admin', 'draft-id', { decision: 'approved', comment: '规则文件可查看', revision: pending.updatedAt.toISOString() });
        expect(games.publishSubmission).toHaveBeenCalledWith('draft-id', 'owner', expect.anything(), '/cover.webp', rulesDocument, undefined, undefined);
    });
});
