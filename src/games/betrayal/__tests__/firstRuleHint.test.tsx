import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { FirstRuleHint } from '../manor/FirstRuleHint';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

it('正式局提示按操作独立关闭，不在切换或重进后重复出现', () => {
    vi.useFakeTimers();
    try {
        const { rerender } = render(<FirstRuleHint topic={null} />);
        expect(screen.queryByRole('status')).toBeNull();
        rerender(<FirstRuleHint topic="trade" />);
        expect(screen.getByRole('status')).toHaveTextContent('tutorial.hints.trade');
        fireEvent.click(screen.getByRole('button'));
        expect(screen.queryByRole('status')).toBeNull();
        rerender(<FirstRuleHint topic="attack" />);
        expect(screen.getByRole('status')).toHaveTextContent('tutorial.hints.attack');
        act(() => { vi.advanceTimersByTime(10000); });
        expect(screen.queryByRole('status')).toBeNull();
        rerender(<FirstRuleHint topic="monster" />);
        expect(screen.getByRole('status')).toHaveTextContent('tutorial.hints.monster');
        rerender(<FirstRuleHint topic="trade" />);
        expect(screen.queryByRole('status')).toBeNull();
        expect(localStorage.getItem('betrayal:rule-hint:v1:trade')).toBe('1');
    } finally {
        vi.useRealTimers();
    }
});
