// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { AboutButton } from '../AboutButton';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('../../../contexts/ToastContext', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }));

beforeAll(async () => { await import('../AboutModal'); });

describe('首页关于入口', () => {
    it('悬浮显示内容，点击后固定，点击外部关闭', async () => {
        const { container } = render(<MemoryRouter><AboutButton /></MemoryRouter>);
        const trigger = screen.getByRole('button', { name: 'hud.actions.about' });
        fireEvent.mouseEnter(container.querySelector('.about-entry')!);
        const about = await screen.findByRole('region', { name: 'hud.about.title' });
        expect(about).toHaveClass('platform-ui-dialog');
        expect(screen.getByRole('link', { name: /hud.about.githubTitle/ })).toHaveAttribute('href', 'https://github.com/zhuanggenhua/BoardGame');
        expect(screen.getByRole('button', { name: /hud.about.qqTitle/ })).toHaveClass('platform-ui-btn--surface');
        fireEvent.click(trigger);
        fireEvent.mouseLeave(container.querySelector('.about-entry')!);
        expect(about).toBeInTheDocument();
        fireEvent.pointerDown(document.body);
        expect(about).not.toBeInTheDocument();
    });

    it('无需悬浮即可点击打开并用关闭按钮收起', async () => {
        render(<MemoryRouter><AboutButton /></MemoryRouter>);
        fireEvent.click(screen.getByRole('button', { name: 'hud.actions.about' }));
        const about = await screen.findByRole('region', { name: 'hud.about.title' });
        const close = screen.getByRole('button', { name: 'common:close' });
        expect(close).toHaveClass('platform-ui-close');
        fireEvent.click(close);
        expect(about).not.toBeInTheDocument();
    });
});
