import { describe, expect, it, vi } from 'vitest';
import { ValidationPipe } from '@nestjs/common';
import { CreateFeedbackDto } from '../src/modules/feedback/dto';
import { FeedbackService } from '../src/modules/feedback/feedback.service';

// 以真实DTO和Service的存储/回读投影为合同；存储替身只保存传入文档，不重复投影算法。
async function submit(input: Record<string, unknown>) {
    const dto = await new ValidationPipe({ whitelist: true, transform: true }).transform(input, {
        type: 'body', metatype: CreateFeedbackDto,
    });
    let saved: Record<string, unknown>;
    const create = vi.fn(async (value: Record<string, unknown>) => {
        saved = { ...value, _id: '0123456789abcdef01234567' };
        return { ...saved, toObject: () => saved };
    });
    const model = { create, findOne: () => ({ populate: () => ({ exec: async () => saved }) }) };
    const users = { findById: () => ({ select: () => ({ lean: async () => ({ role: 'admin' }) }) }) };
    const externalGames = { distinct: async (field: string) => {
        expect(field).toBe('name');
        return [];
    } };
    const service = new FeedbackService(model as never, users as never, externalGames as never);
    const response = await service.create(null, dto);
    return { stored: create.mock.calls[0][0], response, service };
}

describe('反馈定位数据的DTO、存储与回读合同', () => {
    it('保留长任务对时样本和严重冻结，不在DTO或服务投影中丢失', async () => {
        const performance = {
            capturedAt: '2026-12-24T04:00:00.000Z', windowMs: 30_000, timeOriginMs: 123_000,
            frame: { maxFrameTimeMs: 15_000, sampleCount: 2, p95FrameTimeMs: 15_000 },
            longTasks: { count: 1, totalDurationMs: 14_980, maxDurationMs: 14_980,
                recent: [{ startTimeMs: 1_010, durationMs: 14_980 }] },
        };
        const { stored, response } = await submit({ content: '性能反馈', type: 'bug', clientContext: { gameId: 'summonerwars', performance } });
        expect(stored.clientContext).toMatchObject({ performance });
        expect(response.clientContext).toMatchObject({ performance });
    });

    it('保留公开构建调用栈多个位置，私有原文与查询地址不会写入', async () => {
        const { stored, response } = await submit({ content: '攻击后失败', type: 'bug',
            errorContext: { name: 'TypeError', stack: [
                'TypeError: private-card-canary',
                'at card (https://easyboardgame.top/assets/Board-AbCd1234.js:12:345)',
                'at render (https://easyboardgame.top/assets/index-EfGh5678.js:4:56)',
                'at secret (https://easyboardgame.top/assets/private-Qwer1234.js?token=secret:8:90)',
            ].join('\n') },
        });
        const frames = [{ bundle: 'AbCd1234', line: 12, column: 345 }, { bundle: 'EfGh5678', line: 4, column: 56 }];
        expect(stored.errorContext).toMatchObject({ frames });
        expect(response.errorContext).toMatchObject({ frames });
        expect(JSON.stringify(stored)).not.toMatch(/private-card-canary|token=secret|https:/);
    });

    it('资源失败信息能穿过公开提交DTO，并按白名单再次投影', async () => {
        const failedAsset = { path: '/assets/Board-AbCd1234.css', observedAt: '2026-12-24T04:00:00.000Z', responseStatus: 404 };
        const { stored, response } = await submit({ content: '资源失败', type: 'bug', clientContext: { failedAsset } });
        expect(stored.clientContext).toMatchObject({ failedAsset });
        expect(response.clientContext).toMatchObject({ failedAsset });
    });

    it('卡图失败只保留官方静态路径，拒绝任意地址和额外字段', async () => {
        const failedAsset = { path: '/assets/i18n/zh-CN/summonerwars/hero/frost/compressed/cards.webp', observedAt: '2026-12-24T04:00:00.000Z' };
        const { stored, response } = await submit({ content: '黑牌反馈', type: 'bug', clientContext: { failedAsset: { ...failedAsset, secret: 'must-not-persist' } } });
        expect(stored.clientContext).toMatchObject({ failedAsset });
        expect(JSON.stringify(response)).not.toContain('must-not-persist');
        const forged = await submit({ content: '非法路径', type: 'bug', clientContext: { failedAsset: { ...failedAsset, path: '/private/player-avatar.png?token=secret' } } });
        expect(forged.stored.clientContext).toBeUndefined();
    });

    it('长帧脚本归因穿过DTO、保存和回读，额外原始URL与函数名被剥除', async () => {
        const frame = { startTimeMs: 1_010, durationMs: 59_980, scripts: [{ bundle: 'AbCd1234', position: 1_234, durationMs: 59_000 }] };
        const { stored, response } = await submit({ content: '长帧反馈', type: 'bug', clientContext: { performance: {
            capturedAt: '2026-12-24T04:00:00.000Z', windowMs: 30_000,
            longAnimationFrames: { supported: true, recent: [{ ...frame, scripts: [{ ...frame.scripts[0], sourceURL: 'https://private-canary.example', sourceFunctionName: 'private-function-canary' }] }] },
        } } });
        expect(stored.clientContext).toMatchObject({ performance: { longAnimationFrames: { supported: true, recent: [frame] } } });
        expect(response.clientContext).toMatchObject({ performance: { longAnimationFrames: { supported: true, recent: [frame] } } });
        expect(JSON.stringify(stored)).not.toContain('private-canary');
        expect(JSON.stringify(response)).not.toContain('private-function-canary');
    });

    it('匿名系统摘要不泄露本次加载的私有对象路径，管理员和存储保留定位原值', async () => {
        const failedAsset = { path: '/assets/i18n/zh-CN/dicethrone/hero/private-character/compressed/cards.webp', observedAt: '2026-12-24T04:00:00.000Z' };
        const { stored, response, service } = await submit({ content: '[auto] resource error', type: 'bug', source: 'client-window-error', clientContext: { gameId: 'dicethrone', failedAsset } });
        expect(stored.clientContext).toMatchObject({ failedAsset });
        expect(JSON.stringify(response)).not.toContain('private-character');
        const anonymous = await service.findOne(null, '0123456789abcdef01234567');
        expect(JSON.stringify(anonymous)).not.toContain('private-character');
        const admin = await service.findOne('fedcba987654321001234567', '0123456789abcdef01234567');
        expect(admin?.clientContext).toMatchObject({ failedAsset });
        expect(stored.clientContext).toMatchObject({ failedAsset });
    });
});
