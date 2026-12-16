import './helpers/i18n';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { ComponentProps } from 'react';
import { FateContextActionBar } from '../ui/FateContextActionBar';
import { FateCreatorChoice } from '../ui/FateCreatorChoice';
import { FateArtOfDeathChoice } from '../ui/FateArtOfDeathChoice';

afterEach(cleanup);

it('上下文只呈现一条无能力前缀的指令、进度与操作', () => {
    const view = render(<FateContextActionBar hint="选择 1–3 张手牌弃置重抽" selection={{ count: 1, maximum: 3 }} onConfirm={vi.fn()} canConfirm onCancel={vi.fn()}/>);
    expect(screen.getByRole('status').textContent).toBe('选择 1–3 张手牌弃置重抽 · 1/3');
    expect(view.container.querySelector('strong')).toBeNull();
    expect(screen.getAllByRole('button').map(button => button.textContent)).toEqual(['确认', '取消']);
});

it('创造者只展示换算和成本收益，不复抄席位魔力或档位角标', () => {
    const view = render(<FateCreatorChoice maximum={5} onChoose={vi.fn()} onCancel={vi.fn()}/>);
    expect(view.container.querySelector('.fd-creator-tier')).toBeNull();
    expect(view.container.querySelector('header')?.textContent ?? '').not.toMatch(/当前魔力|魔力\s*10/);
    for (let amount = 1; amount <= 5; amount++) {
        const button = screen.getByRole('button', { name: `花费 ${amount * 2} 魔力，获得 ${amount} 威力与胜利战果` });
        expect(button.textContent).toBe(`−${amount * 2} 魔力`);
    }
});

it('死之艺术不复抄席位资源，默认可选并提供取消入口', () => {
    const interaction = { data: { options: [{ id: 'score' }, { id: 'mana' }] } } as ComponentProps<typeof FateArtOfDeathChoice>['interaction'];
    render(<FateArtOfDeathChoice interaction={interaction} manaGain={3} onChoose={vi.fn()} onCancel={vi.fn()}/>);
    const dialog = screen.getByRole('dialog');
    expect(dialog.querySelector('header p')).toBeNull();
    expect(within(dialog).getAllByRole('button')).toHaveLength(3);
    expect(within(dialog).getByRole('button', { name: '取消', exact: true })).toBeTruthy();
    expect(dialog.querySelector('header')?.textContent ?? '').not.toMatch(/魔力|战果/);
});
