// @vitest-environment happy-dom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ReviewForm } from '../ReviewForm';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string, values?: { value?: number }) => key === 'form.stars' ? `${values?.value} 星` : key }) }));

describe('五星评论', () => {
    it('选择并提交星级与评论', async () => {
        const submit = vi.fn().mockResolvedValue(undefined);
        render(<ReviewForm onSubmit={submit} />);
        expect(screen.getByRole('button', { name: 'form.submit' })).toBeDisabled();
        fireEvent.click(screen.getByRole('radio', { name: '4 星' }));
        fireEvent.change(screen.getByRole('textbox'), { target: { value: '好玩' } });
        fireEvent.click(screen.getByRole('button', { name: 'form.submit' }));
        expect(submit).toHaveBeenCalledWith({ starRating: 4, content: '好玩' });
    });
});
