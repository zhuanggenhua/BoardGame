import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ToastProvider, useToast } from '../../contexts/ToastContext';
import { ToastItem } from '../common/feedback/ToastItem';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string) => key,
    }),
}));

const ToastHarness = ({
    actionSpy,
    dismissOnClick = true,
}: {
    actionSpy: () => void;
    dismissOnClick?: boolean;
}) => {
    const toast = useToast();

    return (
        <>
            <button
                type="button"
                onClick={() => toast.info('Message body', 'Toast title', {
                    ttlMs: Infinity,
                    actions: [{
                        label: 'Run action',
                        variant: 'primary',
                        dismissOnClick,
                        onClick: actionSpy,
                    }],
                })}
            >
                show toast
            </button>
            <div>
                {toast.toasts.map((item) => (
                    <ToastItem key={item.id} toast={item} />
                ))}
            </div>
        </>
    );
};

const TimedToastHarness = () => {
    const toasts = useToast();
    return (
        <>
            <button onClick={() => toasts.error(
                { kind: 'i18n', ns: 'common', key: 'toast.error' },
                undefined,
                { ttlMs: 1000, actions: [{ label: 'Action' }] },
            )}>Show error</button>
            {toasts.toasts.map((toast) => <ToastItem key={toast.id} toast={toast} />)}
        </>
    );
};

it('announces a translated error and resumes its remaining TTL after both hover and focus end', () => {
    vi.useFakeTimers();
    try {
        render(<ToastProvider><TimedToastHarness /></ToastProvider>);
        const trigger = screen.getByRole('button', { name: 'Show error' });
        fireEvent.click(trigger);
        const alert = screen.getByRole('alert');
        expect(alert).toHaveTextContent('toast.error');
        const item = alert.closest('[data-platform-toast-surface]')!;
        const action = screen.getByRole('button', { name: 'Action' });

        act(() => vi.advanceTimersByTime(300));
        fireEvent.pointerEnter(item);
        fireEvent.focus(action);
        act(() => vi.advanceTimersByTime(1000));
        fireEvent.pointerLeave(item);
        act(() => vi.advanceTimersByTime(1000));
        expect(alert).toBeInTheDocument();

        fireEvent.blur(action, { relatedTarget: trigger });
        act(() => vi.advanceTimersByTime(699));
        expect(alert).toBeInTheDocument();
        act(() => vi.advanceTimersByTime(1));
        expect(alert).not.toBeInTheDocument();
    } finally {
        vi.useRealTimers();
    }
});

const RewardToastHarness = () => {
    const toast = useToast();

    return (
        <>
            <button
                type="button"
                onClick={() => toast.success({
                    kind: 'reward-points',
                    text: '反馈成功',
                    points: 1,
                })}
            >
                show reward toast
            </button>
            <div>
                {toast.toasts.map((item) => (
                    <ToastItem key={item.id} toast={item} />
                ))}
            </div>
        </>
    );
};

describe('ToastItem actions', () => {
    it('executes the action and dismisses the toast by default', () => {
        const actionSpy = vi.fn();

        render(
            <ToastProvider>
                <ToastHarness actionSpy={actionSpy} />
            </ToastProvider>
        );

        fireEvent.click(screen.getByRole('button', { name: 'show toast' }));
        fireEvent.click(screen.getByRole('button', { name: 'Run action' }));

        expect(actionSpy).toHaveBeenCalledTimes(1);
        expect(screen.queryByText('Toast title')).not.toBeInTheDocument();
    });

    it('keeps the toast visible when dismissOnClick is false', () => {
        const actionSpy = vi.fn();

        render(
            <ToastProvider>
                <ToastHarness actionSpy={actionSpy} dismissOnClick={false} />
            </ToastProvider>
        );

        fireEvent.click(screen.getByRole('button', { name: 'show toast' }));
        fireEvent.click(screen.getByRole('button', { name: 'Run action' }));

        expect(actionSpy).toHaveBeenCalledTimes(1);
        expect(screen.getByText('Toast title')).toBeInTheDocument();
    });

    it('renders reward points content with the shared badge', () => {
        render(
            <ToastProvider>
                <RewardToastHarness />
            </ToastProvider>
        );

        fireEvent.click(screen.getByRole('button', { name: 'show reward toast' }));

        expect(screen.getByText('反馈成功')).toBeInTheDocument();
        expect(screen.getByTestId('reward-points-badge')).toHaveTextContent('+1');
    });

    it('marks data-has-header based on whether title or actions are present', () => {
        render(
            <ToastProvider>
                <RewardToastHarness />
                <ToastHarness actionSpy={vi.fn()} />
            </ToastProvider>,
        );

        fireEvent.click(screen.getByRole('button', { name: 'show reward toast' }));
        const surfaces = document.querySelectorAll('[data-platform-toast-surface]');
        expect((surfaces[0] as HTMLElement).dataset.hasHeader).toBe('false');

        fireEvent.click(screen.getByRole('button', { name: 'show toast' }));
        const updatedSurfaces = document.querySelectorAll('[data-platform-toast-surface]');
        expect((updatedSurfaces[1] as HTMLElement).dataset.hasHeader).toBe('true');
    });
});
