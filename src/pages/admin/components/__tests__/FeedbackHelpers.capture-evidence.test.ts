import { describe, expect, it } from 'vitest';
import { buildFeedbackAiDiagnosticPacket as componentPacket } from '../FeedbackHelpers';
import { buildFeedbackAiDiagnosticPacket as sharedPacket } from '../../feedback-shared';

describe('后台反馈证据复制合同', () => {
    it.each([componentPacket, sharedPacket])('复制保留故障时间线和公开调用链，拒绝额外字段', buildPacket => {
        const packet = buildPacket({
            _id: 'sample', content: '画面冻结', type: 'bug', severity: 'high', status: 'open', createdAt: '2026-12-24T04:00:00.000Z',
            clientContext: { performance: { capturedAt: '2026-12-24T04:00:00.000Z', windowMs: 30_000, timeOriginMs: 123_000,
                frame: { maxFrameTimeMs: 15_000, p95FrameTimeMs: 15_000, sampleCount: 2 },
                longTasks: { count: 1, totalDurationMs: 14_980, recent: [{ startTimeMs: 1_010, durationMs: 14_980 }] },
            } },
            errorContext: { frames: [{ bundle: 'AbCd1234', line: 12, column: 345, secret: 'private-extra-canary' }] } as any,
        }, ((key: string) => key) as any);
        expect(packet).toContain('AbCd1234');
        expect(packet).toContain('startTimeMs');
        expect(packet).toContain('1010');
        expect(packet).toContain('timeOriginMs');
        expect(packet).toContain('windowMs: 30000');
        expect(packet).toContain('"sampleCount":2');
        expect(packet).toContain('"p95FrameTimeMs":15000');
        expect(packet).not.toContain('private-extra-canary');
    });
});
