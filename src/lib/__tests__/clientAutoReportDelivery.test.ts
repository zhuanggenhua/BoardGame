// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../config/server', () => ({ FEEDBACK_API_URL: '/feedback', IS_DEV_API_DISABLED: false }));

const payload = {
    content: '[auto][react.error_boundary] broken', autoReportKind: 'react-error',
    gameId: 'dicethrone', gameName: 'dicethrone', errorName: 'TypeError',
    errorMessage: 'render failed', errorSource: 'react.error_boundary', stack: 'App.js:1:12',
};
const feedbackCalls = (mock: ReturnType<typeof vi.fn>) => mock.mock.calls.filter(([url]) => url === '/feedback');

describe('自动反馈投递', () => {
    let unregisterReplayCapture: (() => void) | undefined;

    beforeEach(() => {
        vi.resetModules();
        unregisterReplayCapture?.();
        unregisterReplayCapture = undefined;
        window.localStorage.clear();
        (window as Window & { __BG_ALLOW_CLIENT_AUTO_REPORT_IN_TEST__?: boolean }).__BG_ALLOW_CLIENT_AUTO_REPORT_IN_TEST__ = true;
    });
    afterEach(() => {
        unregisterReplayCapture?.();
        unregisterReplayCapture = undefined;
        vi.unstubAllGlobals();
        delete (window as Window & { __BG_ALLOW_CLIENT_AUTO_REPORT_IN_TEST__?: boolean }).__BG_ALLOW_CLIENT_AUTO_REPORT_IN_TEST__;
    });

    it('CSS 预加载失败时附带该同源资源的可用响应信息', async () => {
        const fetchMock = vi.fn().mockResolvedValue({ ok: true });
        vi.stubGlobal('fetch', fetchMock);
        vi.spyOn(performance, 'getEntriesByName').mockReturnValue([{ duration: 42, transferSize: 132, responseStatus: 404 }] as any);
        const { reportClientAutoFeedbackOnce } = await import('../feedback/clientAutoReport');
        await reportClientAutoFeedbackOnce('css-diagnostic', { ...payload, errorMessage: 'Unable to preload CSS for /assets/HomeEntry-abc.css' });
        const body = JSON.parse(feedbackCalls(fetchMock)[0][1].body);
        expect(body.clientContext.failedAsset).toEqual(expect.objectContaining({ path: '/assets/HomeEntry-abc.css', responseStatus: 404, durationMs: 42, transferSize: 132 }));
        vi.restoreAllMocks();
    });

    it('CSS 性能条目不可读时仍提交原始错误', async () => {
        const fetchMock = vi.fn().mockResolvedValue({ ok: true });
        vi.stubGlobal('fetch', fetchMock);
        vi.spyOn(performance, 'getEntriesByName').mockImplementation(() => { throw new Error('unavailable'); });
        const { reportClientAutoFeedbackOnce } = await import('../feedback/clientAutoReport');
        await reportClientAutoFeedbackOnce('css-diagnostic-unavailable', { ...payload, errorMessage: 'Unable to preload CSS for /assets/games-abc.css' });
        const body = JSON.parse(feedbackCalls(fetchMock)[0][1].body);
        expect(body.clientContext.failedAsset.path).toBe('/assets/games-abc.css');
        expect(body.clientContext.failedAsset.responseStatus).toBeUndefined();
        vi.restoreAllMocks();
    });

    it('CSS 状态码不可用时记录网络状态和性能条目字段，不假定服务器是否响应', async () => {
        const fetchMock = vi.fn().mockResolvedValue({ ok: true });
        vi.stubGlobal('fetch', fetchMock);
        vi.spyOn(performance, 'getEntriesByName').mockReturnValue([{ startTime: 100, responseStart: 0, duration: 40, transferSize: 0, encodedBodySize: 0, decodedBodySize: 0 }] as any);
        const { reportClientAutoFeedbackOnce } = await import('../feedback/clientAutoReport');
        await reportClientAutoFeedbackOnce('css-no-response', { ...payload, errorMessage: 'Unable to preload CSS for /assets/HomeEntry-abc.css' });
        const body = JSON.parse(feedbackCalls(fetchMock)[0][1].body);
        expect(body.clientContext.failedAsset).toEqual(expect.objectContaining({ online: navigator.onLine, timingResponseStartPresent: false, encodedBodySize: 0, decodedBodySize: 0 }));
        vi.restoreAllMocks();
    });

    it('原始 CSS 状态不可用时记录单独的同源 HEAD 探测结果', async () => {
        const fetchMock = vi.fn(async (url: unknown) => url === '/feedback'
            ? { ok: true }
            : { ok: false, status: 404, redirected: false });
        vi.stubGlobal('fetch', fetchMock);
        vi.spyOn(performance, 'getEntriesByName').mockReturnValue([]);
        const { reportClientAutoFeedbackOnce } = await import('../feedback/clientAutoReport');
        await reportClientAutoFeedbackOnce('css-head-probe', { ...payload, errorMessage: 'Unable to preload CSS for /assets/HomeEntry-abc.css' });
        const body = JSON.parse(feedbackCalls(fetchMock)[0][1].body);
        expect(body.clientContext.failedAsset).toMatchObject({ probeResult: 'response', probeStatus: 404, probeRedirected: false });
        expect(body.clientContext.failedAsset.responseStatus).toBeUndefined();
        expect(fetchMock).toHaveBeenCalledWith('/assets/HomeEntry-abc.css', expect.objectContaining({ method: 'HEAD', cache: 'no-store' }));
        vi.restoreAllMocks();
    });

    it('HEAD 探测网络失败时仍提交原始反馈', async () => {
        const fetchMock = vi.fn(async (url: unknown) => {
            if (url === '/feedback') return { ok: true };
            throw new TypeError('network unavailable');
        });
        vi.stubGlobal('fetch', fetchMock);
        vi.spyOn(performance, 'getEntriesByName').mockReturnValue([]);
        const { reportClientAutoFeedbackOnce } = await import('../feedback/clientAutoReport');
        await reportClientAutoFeedbackOnce('css-head-failure', { ...payload, errorMessage: 'Unable to preload CSS for /assets/HomeEntry-abc.css' });
        expect(JSON.parse(feedbackCalls(fetchMock)[0][1].body).clientContext.failedAsset.probeResult).toBe('network_error');
        vi.restoreAllMocks();
    });

    it('首次请求返回 HTTP 失败时自动重发同一份现场，成功后才去重', async () => {
        let attempts = 0;
        const fetchMock = vi.fn(async (url: unknown) => url === '/feedback' && attempts++ === 0
            ? { ok: false, status: 503 } : { ok: true });
        vi.stubGlobal('fetch', fetchMock);
        const { reportClientAutoFeedbackOnce } = await import('../feedback/clientAutoReport');
        await reportClientAutoFeedbackOnce('delivery-http-retry', payload);
        expect(feedbackCalls(fetchMock)).toHaveLength(2);
        expect(feedbackCalls(fetchMock)[0][1].body).toBe(feedbackCalls(fetchMock)[1][1].body);
        await reportClientAutoFeedbackOnce('delivery-http-retry', payload);
        expect(feedbackCalls(fetchMock)).toHaveLength(2);
    });

    it('发送失败时不能把未送达的现场标记为成功', async () => {
        const fetchMock = vi.fn().mockRejectedValue(new Error('network down'));
        vi.stubGlobal('fetch', fetchMock);
        const { reportClientAutoFeedbackOnce } = await import('../feedback/clientAutoReport');
        await reportClientAutoFeedbackOnce('delivery-failure', payload);
        expect(window.localStorage.getItem('bg:auto-feedback:v1:delivery-failure')).toBeNull();
    });

    it('同一页面内去重窗口过期后允许新事故上报', async () => {
        const fetchMock = vi.fn().mockResolvedValue({ ok: true });
        vi.stubGlobal('fetch', fetchMock);
        const now = vi.spyOn(Date, 'now').mockReturnValue(1_000_000);
        const { reportClientAutoFeedbackOnce } = await import('../feedback/clientAutoReport');
        await reportClientAutoFeedbackOnce('delivery-expired', payload);
        now.mockReturnValue(1_000_000 + 6 * 60 * 60 * 1000 + 1);
        await reportClientAutoFeedbackOnce('delivery-expired', payload);
        expect(feedbackCalls(fetchMock)).toHaveLength(2);
        now.mockRestore();
    });

    it('首次请求尚未完成时并发的相同错误只会共享一次投递', async () => {
        let finish!: (response: { ok: boolean }) => void;
        const pending = new Promise<{ ok: boolean }>(resolve => { finish = resolve; });
        const fetchMock = vi.fn((url: unknown) => url === '/feedback' ? pending : Promise.resolve({ ok: true }));
        vi.stubGlobal('fetch', fetchMock);
        const { reportClientAutoFeedbackOnce } = await import('../feedback/clientAutoReport');
        const first = reportClientAutoFeedbackOnce('delivery-in-flight', payload);
        await reportClientAutoFeedbackOnce('delivery-in-flight', payload);
        expect(feedbackCalls(fetchMock)).toHaveLength(1);
        finish({ ok: true });
        await first;
        expect(feedbackCalls(fetchMock)).toHaveLength(1);
    });

    it('在线权威现场无法采集时，反馈本身仍提交并标明采集缺失', async () => {
        window.history.pushState({}, '', '/play/dicethrone/match/m1');
        (window as Window & { __BG_GAME_MODE__?: string }).__BG_GAME_MODE__ = 'online';
        const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ _id: '0123456789abcdef01234567' }) });
        vi.stubGlobal('fetch', fetchMock);
        const { reportClientAutoFeedbackOnce } = await import('../feedback/clientAutoReport');
        await reportClientAutoFeedbackOnce('capture-missing', { ...payload, playerId: '0' });
        const body = JSON.parse(feedbackCalls(fetchMock)[0][1].body);
        const packet = JSON.parse(body.diagnosticPacket);
        expect(packet.collectionStatus).toBe('partial');
        expect(packet.collectionErrors).toContain('private_replay_prepare_failed');
        expect(packet.missingFields).toContain('privateReplay');
        expect(packet.missingFields).toContain('privateReplay.trigger');
        delete (window as Window & { __BG_GAME_MODE__?: string }).__BG_GAME_MODE__;
        window.history.pushState({}, '', '/');
    });

    it('首次自动反馈保留触发命令、请求关联和命令前后快照', async () => {
        window.history.pushState({}, '', '/play/dicethrone/match/m1');
        (window as Window & { __BG_GAME_MODE__?: string }).__BG_GAME_MODE__ = 'online';
        const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ _id: '0123456789abcdef01234567' }) });
        vi.stubGlobal('fetch', fetchMock);
        const { setCurrentGameFeedbackContext, recordGameFeedbackCommand } = await import('../feedback/gameFeedbackContext');
        const { registerFeedbackReplayCapture } = await import('../feedback/feedbackReplayBridge');
        const replayCaptureRequests: Array<Record<string, unknown>> = [];
        unregisterReplayCapture = registerFeedbackReplayCapture('m1', '0', async (request) => {
            replayCaptureRequests.push(request as unknown as Record<string, unknown>);
            return request.phase === 'prepare'
                ? { accepted: true, captureId: 'capture-trigger-1', triggerCaptured: true }
                : { accepted: true };
        });
        const before = {
            sys: {
                schemaVersion: 1,
                matchId: 'm1',
                roomId: 'room-1',
                stateId: 41,
                revision: 7,
                phase: 'offensiveRoll',
                turnNumber: 2,
                decisionEpoch: 3,
                interaction: { current: { id: 'choice-request', kind: 'choice' } },
                responseWindow: { current: undefined },
                actionLog: { entries: [] },
                eventStream: { entries: [] },
                undo: { snapshots: [] },
            },
            core: { currentPlayer: '0' },
        } as any;
        const after = {
            ...before,
            sys: {
                ...before.sys,
                stateId: 42,
                revision: 8,
                phase: 'defensiveRoll',
                decisionEpoch: 4,
                interaction: { current: undefined },
            },
        };
        setCurrentGameFeedbackContext({ state: before, scopeId: 'online:match-1', playerId: '0', isLocalMode: false, stateId: 41, stateRevision: 7, randomCursor: 11 });
        recordGameFeedbackCommand({ commandType: 'RESOLVE_INTERACTION', payload: { interactionId: 'choice-request', optionId: 'hidden-card-option-canary' }, playerId: '0' });
        setCurrentGameFeedbackContext({ state: after, scopeId: 'online:match-1', playerId: '0', isLocalMode: false, stateId: 42, stateRevision: 8, randomCursor: 13 });

        const { reportClientAutoFeedbackOnce } = await import('../feedback/clientAutoReport');
        await reportClientAutoFeedbackOnce('first-trigger-context', { ...payload, playerId: '0' });

        const body = JSON.parse(feedbackCalls(fetchMock)[0][1].body);
        const packet = JSON.parse(body.diagnosticPacket);
        expect(packet.correlation).toMatchObject({ matchId: 'm1', roomId: 'room-1', requestId: 'choice-request', stateId: 42, stateRevision: 8 });
        expect(packet.snapshots.before.sys.phase).toBe('offensiveRoll');
        expect(packet.snapshots.after.sys.phase).toBe('defensiveRoll');
        expect(packet.snapshots.at.sys.phase).toBe('defensiveRoll');
        expect(packet.randomCursor).toBe(13);
        expect(packet.lastCommand).toMatchObject({ commandType: 'RESOLVE_INTERACTION', playerId: '0' });
        expect(packet.commandTraceTail).toEqual(expect.arrayContaining([
            expect.objectContaining({ commandType: 'RESOLVE_INTERACTION', playerId: '0' }),
        ]));
        expect(packet.lastCommand).not.toHaveProperty('payload');
        expect(packet.missingFields).toContain('privateReplay');
        expect(packet.missingFields).not.toContain('privateReplay.trigger');
        expect(packet.collectionErrors).toContain('private_replay_pending_attachment');
        expect(body.diagnosticPacket).not.toContain('hidden-card-option-canary');
        expect(replayCaptureRequests).toEqual([
            {
                phase: 'prepare',
                trigger: {
                    commandType: 'RESOLVE_INTERACTION',
                    playerId: '0',
                    stateIdBefore: 41,
                    randomCursorBefore: 11,
                    requestId: 'choice-request',
                },
            },
            { phase: 'attach', feedbackId: '0123456789abcdef01234567', captureId: 'capture-trigger-1' },
        ]);
        delete (window as Window & { __BG_GAME_MODE__?: string }).__BG_GAME_MODE__;
        window.history.pushState({}, '', '/');
    });
});
