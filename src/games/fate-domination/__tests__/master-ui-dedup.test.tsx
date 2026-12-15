import './helpers/i18n';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { ComponentProps } from 'react';
import { FateContextActionBar } from '../ui/FateContextActionBar';
import { FateCreatorChoice } from '../ui/FateCreatorChoice';
import { FateBlackMudChoice } from '../ui/FateBlackMudChoice';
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

it.each(['black-mud', 'art-of-death'] as const)('%s 不复抄席位资源，仍提供正式成本收益决策', kind => {
    const interaction = { data: { options: kind === 'black-mud' ? [{ id: 'use' }, { id: 'skip' }] : [{ id: 'score' }, { id: 'mana' }] } } as ComponentProps<typeof FateBlackMudChoice>['interaction'];
    render(kind === 'black-mud' ? <FateBlackMudChoice interaction={interaction} onChoose={vi.fn()}/> : <FateArtOfDeathChoice interaction={interaction} manaGain={3} onChoose={vi.fn()}/>);
    const dialog = screen.getByRole('dialog');
    expect(dialog.querySelector('header p')).toBeNull();
    expect(within(dialog).getAllByRole('button')).toHaveLength(2);
    expect(dialog.querySelector('header')?.textContent ?? '').not.toMatch(/魔力|战果/);
});
