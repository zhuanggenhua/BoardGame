import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import { FeedbackModal } from '../FeedbackModal';
import '../../../lib/i18n';

const diagnostic = vi.hoisted(() => ({
    current: {} as Record<string, unknown>,
}));
vi.mock('../../../lib/feedback/clientFeedbackContext', async importOriginal => ({
    ...await importOriginal<typeof import('../../../lib/feedback/clientFeedbackContext')>(),
    buildFeedbackClientContext: () => structuredClone(diagnostic.current),
}));
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ user: null, token: null }) }));
vi.mock('../../../contexts/ToastContext', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }));

afterEach(() => { cleanup(); vi.unstubAllGlobals(); window.localStorage.clear(); });

describe('反馈填写期间的故障现场保留', () => {
    it('填写超过采样窗口后仍提交打开反馈时的性能与原操作，不被表单输入覆盖', async () => {
        diagnostic.current = {
            performance: { capturedAt: '2026-12-24T04:00:00.000Z', windowMs: 30_000, frame: { maxFrameTimeMs: 15_000 } },
            recentUserActions: [{ type: 'click', at: '2026-12-24T04:00:00.000Z', target: { tagName: 'button', testId: 'attack' } }],
        };
        const incident = structuredClone(diagnostic.current);
        const submit = vi.fn(async () => ({ ok: true, json: async () => ({ _id: '0123456789abcdef01234567' }) }));
        vi.stubGlobal('fetch', submit);
        render(<BrowserRouter><FeedbackModal onClose={vi.fn()} /></BrowserRouter>);
        diagnostic.current = {
            performance: { capturedAt: '2026-12-24T04:02:00.000Z', windowMs: 30_000, frame: { maxFrameTimeMs: 16 } },
            recentUserActions: [{ type: 'keydown', at: '2026-12-24T04:02:00.000Z', target: { tagName: 'textarea' } }],
        };
        fireEvent.change(screen.getByPlaceholderText(/描述/i), { target: { value: '刚才整个画面冻结' } });
        fireEvent.click(screen.getByRole('button', { name: /提交反馈/ }));
        await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
        const body = JSON.parse((submit.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
        expect(body.clientContext).toMatchObject(incident);
    });
});
