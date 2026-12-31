/* @vitest-environment happy-dom */
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DecisionSlip } from '../decisionSlip';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

describe('行动区快捷操作', () => {
    it('草稿可以查牌和清空，交易发出后隐藏草稿操作', () => {
        const onInspect = vi.fn();
        const onCancel = vi.fn();
        const props = { item: { id: 'rope', name: '绳索', kind: 'item' as const }, onInspect, onCancel };
        const draft = { give: '绳索', receive: '', committed: false };
        const { rerender } = render(<DecisionSlip {...props} exchange={draft} />);
        fireEvent.click(screen.getByTestId('betrayal-read-held-card'));
        expect(onInspect).toHaveBeenCalledWith('rope');
        expect(onCancel).not.toHaveBeenCalled();
        fireEvent.click(screen.getByTestId('betrayal-clear-decision'));
        expect(onCancel).toHaveBeenCalledTimes(1);
        rerender(<DecisionSlip {...props} exchange={{ ...draft, committed: true }} />);
        expect(screen.queryByTestId('betrayal-clear-decision')).toBeNull();
        expect(screen.queryByTestId('betrayal-read-held-card')).toBeNull();
    });
});
