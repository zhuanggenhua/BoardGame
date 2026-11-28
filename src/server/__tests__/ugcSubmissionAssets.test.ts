// @vitest-environment node
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import type { S3Client } from '@aws-sdk/client-s3';
import { UGCStorageService } from '../storage/UGCStorageService';

describe('投稿附件清理', () => {
  it('对象存储翻页后只删除精确投稿前缀，并报告删除失败', async () => {
    const id = randomUUID();
    const prefix = `ugc/owner/submission-${id}/`;
    const send = vi.fn()
      .mockResolvedValueOnce({ Contents: [{ Key: `${prefix}one` }], IsTruncated: true, NextContinuationToken: 'page-2' })
      .mockResolvedValueOnce({ Contents: [{ Key: `${prefix}two` }], IsTruncated: false })
      .mockResolvedValueOnce({ Errors: [{ Key: `${prefix}two`, Code: 'AccessDenied' }] });
    const storage = new UGCStorageService({ mode: 'object-storage', bucketName: 'test', s3Client: { send } as unknown as S3Client });
    await expect(storage.deleteSubmissionAssets('owner', id)).rejects.toThrow('部分投稿资源清理失败');
    expect(send).toHaveBeenCalledTimes(3);
    expect(send.mock.calls[0][0].input.Prefix).toBe(prefix);
    expect(send.mock.calls[1][0].input.ContinuationToken).toBe('page-2');
    expect(send.mock.calls[2][0].input.Delete.Objects).toEqual([{ Key: `${prefix}one` }, { Key: `${prefix}two` }]);
  });
  it('对象存储返回越界资源时停止删除', async () => {
    const send = vi.fn().mockResolvedValue({ Contents: [{ Key: 'ugc/other/important' }] });
    const storage = new UGCStorageService({ mode: 'object-storage', bucketName: 'test', s3Client: { send } as unknown as S3Client });
    await expect(storage.deleteSubmissionAssets('owner', randomUUID())).rejects.toThrow('范围以外');
    expect(send).toHaveBeenCalledTimes(1);
  });
  it('只清理指定作品和指定认证账号的附件', async () => {
    const root = await mkdtemp(join(tmpdir(), 'ugc-game-assets-test-'));
    try {
      const storage = new UGCStorageService({ mode: 'local', localPath: root });
      const id = `external-${randomUUID()}`; const other = `external-${randomUUID()}`;
      const upload = (userId: string, gameId: string) => storage.upload({ userId, packageId: `external-${gameId}`, fileName: 'cover.webp', fileBuffer: Buffer.from('x'), contentType: 'image/webp' });
      await upload('author', id); await upload('author', other); await upload('other', id);
      await storage.deleteExternalGameAssets('author', id);
      await expect(stat(join(root, 'ugc', 'author', `external-${id}`))).rejects.toMatchObject({ code: 'ENOENT' });
      expect((await stat(join(root, 'ugc', 'author', `external-${other}`))).isDirectory()).toBe(true);
      expect((await stat(join(root, 'ugc', 'other', `external-${id}`))).isDirectory()).toBe(true);
      await expect(storage.deleteExternalGameAssets('author', '../bad')).rejects.toThrow('标识无效');
    } finally { await rm(root, { recursive: true, force: true }); }
  });
  it('仅清理对应投稿的附件并拒绝越界标识', async () => {
    const root = await mkdtemp(join(tmpdir(), 'ugc-assets-test-'));
    try {
      const storage = new UGCStorageService({ mode: 'local', localPath: root });
      const id = randomUUID(); const other = randomUUID();
      const upload = (packageId: string) => storage.upload({ userId: 'owner', packageId, fileName: 'cover.webp', fileBuffer: Buffer.from('x'), contentType: 'image/webp' });
      await upload(`submission-${id}`); await upload(`submission-${other}`);
      await storage.deleteSubmissionAssets('owner', id);
      await expect(stat(join(root, 'ugc', 'owner', `submission-${id}`))).rejects.toMatchObject({ code: 'ENOENT' });
      expect((await stat(join(root, 'ugc', 'owner', `submission-${other}`, 'cover.webp'))).isFile()).toBe(true);
      await expect(storage.deleteSubmissionAssets('../owner', other)).rejects.toThrow('标识无效');
      expect((await stat(join(root, 'ugc', 'owner', `submission-${other}`))).isDirectory()).toBe(true);
    } finally { await rm(root, { recursive: true, force: true }); }
  });
});
