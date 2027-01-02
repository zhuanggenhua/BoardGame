import React from 'react';
import '@testing-library/jest-dom/vitest';
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DiceBoxPhysicsSourceProps } from '../../../lib/dice-physics/DiceBoxPhysicsSource';
import { QIDAHEN_SOUNDS } from '../audio.config';
import type { QidahenBattleRolls } from '../domain/types';
import { QidahenBattleRollSequence } from '../ui/QidahenBattleRollSequence';

const { inputs } = vi.hoisted(() => ({ inputs: [] as DiceBoxPhysicsSourceProps[] }));
vi.mock('../../../lib/dice-physics/DiceBoxPhysicsSource', () => ({
    DiceBoxPhysicsSource: (props: DiceBoxPhysicsSourceProps) => { inputs.push(props); return <div data-testid={props.testId} />; },
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string, args?: { sides?: number }) => key === 'board.battleRoll.chart.die' ? 'D' + args?.sides : key }) }));
afterEach(() => { cleanup(); vi.restoreAllMocks(); inputs.length = 0; });
beforeEach(() => {
    // 限定为白骰绘制实际使用的 2D 重载，避免 TypeScript 将重载推导成 WebGPU。
    const canvas: { getContext(id: '2d'): CanvasRenderingContext2D | null } = HTMLCanvasElement.prototype;
    vi.spyOn(canvas, 'getContext').mockReturnValue({
        fillRect() {}, beginPath() {}, arc() {}, fill() {},
    } as unknown as CanvasRenderingContext2D);
});
const participants = { attacker: { name: '大明' }, defender: { name: '蒙古' } };

describe('战斗权威骰果的物理显示投影', () => {
    it('同侧混合骰种仍归同侧，双方所有骰子停稳前不揭示结果', async () => {
        const rolls = { stages: [{
            phase: 'melee', attackerRolls: [{ dieSides: 6, raw: 3, value: 3 }, { dieSides: 10, raw: 5, value: 5 }],
            defenderRolls: [{ dieSides: 8, raw: 4, value: 4 }], attackerTotal: 8, defenderTotal: 4, attackerDamage: 2, defenderDamage: 1,
        }] } as unknown as QidahenBattleRolls;
        const view = render(<QidahenBattleRollSequence {...participants} rolls={rolls} sourceName="辽北" targetName="叶赫部" onComplete={() => {}} />);
        expect(view.getByTestId('qidahen-battle-roll-context')).toBeVisible();
        expect(view.getByTestId('qidahen-battle-roll-context').textContent).toBe('辽北 → 叶赫部');
        const attacker = view.getByTestId('qidahen-battle-side-attacker');
        expect(attacker.contains(view.getByTestId('qidahen-battle-dice-physics-0-attacker-6'))).toBe(true);
        expect(attacker.contains(view.getByTestId('qidahen-battle-dice-physics-0-attacker-10'))).toBe(true);
        expect(view.getByTestId('qidahen-battle-side-defender').contains(view.getByTestId('qidahen-battle-dice-physics-0-defender-8'))).toBe(true);
        const physicalGroups = [...inputs];
        await act(async () => { physicalGroups[0].onSettledChange!(true); physicalGroups[1].onSettledChange!(true); });
        expect(view.queryByTestId('qidahen-battle-stage-damage')).toBeNull();
        await act(async () => { physicalGroups[2].onSettledChange!(true); });
        expect(view.getByTestId('qidahen-battle-stage-damage')).toBeTruthy();
        expect(view.getByTestId('qidahen-battle-roll-context')).toBeVisible();
        expect(view.getByTestId('qidahen-battle-dice-calculation-0-attacker-6').textContent).toBe('');
        expect(view.getByTestId('qidahen-battle-dice-calculation-0-attacker-10').textContent).toBe('');
    });
    it('实战阵列只在停稳后标记受到伤害的一方', async () => {
        const rolls = { stages: [{
            phase: 'artillery', attackerRolls: [{ dieSides: 6, raw: 6, value: 6, troopKind: 'artillery' }],
            defenderRolls: [], attackerTotal: 6, defenderTotal: 0, attackerDamage: 1, defenderDamage: 0,
        }] } as unknown as QidahenBattleRolls;
        const onCue = vi.fn();
        const view = render(<QidahenBattleRollSequence {...participants} fixedSides onCue={onCue} rosters={{ attacker: [], defender: [] }}
            rolls={rolls} sourceName="辽北" targetName="叶赫部" onComplete={() => {}} />);
        expect(view.container.querySelector('[data-impact]')).toBeNull();
        expect(onCue).not.toHaveBeenCalled();
        const moving = [{settled: false}] as Parameters<NonNullable<DiceBoxPhysicsSourceProps['onPhysicsStatesChange']>>[0];
        inputs.at(-1)!.onPhysicsStatesChange!(moving);
        inputs.at(-1)!.onPhysicsStatesChange!(moving);
        expect(onCue.mock.calls).toEqual([[QIDAHEN_SOUNDS.dice]]);
        await act(async () => { inputs.at(-1)!.onSettledChange!(true); });
        expect(view.queryByTestId('qidahen-battle-side-defender')).toBeNull();
        const impact = view.container.querySelector('[data-impact="hit"]');
        expect(impact).toHaveAttribute('data-hit-side', 'defender');
        expect(impact).toHaveAttribute('data-levels-lost', '1');
        expect(view.container.querySelector('[data-hit-side="attacker"]')).toBeNull();
        await act(async () => { inputs.at(-1)!.onSettledChange!(true); });
        expect(onCue.mock.calls).toEqual([[QIDAHEN_SOUNDS.dice], [QIDAHEN_SOUNDS.blast]]);
    });

    it('双方同时抵扣不同防御，最后一次抵扣才播战损，展开算式暂停自动推进', () => {
        vi.useFakeTimers();
        try {
            const rolls = { stages: [{
                phase: 'infantry',
                attackerRolls: [{ dieSides: 12, raw: 9, value: 9 }],
                defenderRolls: [{ dieSides: 6, raw: 4, value: 4 }],
                attackerTotal: 9, defenderTotal: 4, attackerDamage: 2, defenderDamage: 1,
                defensesPaid: { attacker: [3, 5], defender: [4] }, blockedBy: { attacker: 3 },
            }] } as unknown as QidahenBattleRolls;
            const complete = vi.fn();
            const view = render(<QidahenBattleRollSequence {...participants} fixedSides rolls={rolls}
                sourceName="辽北" targetName="叶赫部" onComplete={complete} />);
            const [attack, defense] = inputs;
            act(() => attack.onSettledChange!(true));
            expect(view.container.querySelector('.qh-defense')).toBeNull();
            act(() => defense.onSettledChange!(true));
            const result = view.getByTestId('qidahen-battle-result-attacker');
            const toggle = result.querySelector('button')!;
            expect(toggle).toBeDisabled();
            expect(toggle.querySelector('.qh-shield')).toBeNull();
            act(() => vi.advanceTimersByTime(330));
            expect(toggle.querySelector('.qh-balance')).toHaveTextContent('→ 6');
            expect(toggle.querySelectorAll('.qh-shield')).toHaveLength(1);
            expect(view.getByTestId('qidahen-battle-result-defender')).toHaveTextContent('→ 0');
            expect(view.container.querySelector('[data-impact]')).toBeNull();
            act(() => vi.advanceTimersByTime(330));
            expect(toggle.querySelector('.qh-balance')).toHaveTextContent('→ 1');
            expect(toggle.querySelectorAll('[data-spent=true]')).toHaveLength(2);
            expect(toggle.querySelector('[data-spent=false]')).toHaveTextContent('3');
            expect(toggle).toHaveTextContent(/→ 1\s*<\s*3/);
            expect(result.querySelector('.qh-arithmetic')).toBeNull();
            act(() => toggle.click());
            expect(result.querySelector('.qh-arithmetic')).toBeVisible();
            act(() => vi.advanceTimersByTime(4000));
            expect(complete).not.toHaveBeenCalled();
            act(() => toggle.click());
            act(() => vi.advanceTimersByTime(4000));
            expect(complete).toHaveBeenCalledOnce();
        } finally {
            vi.useRealTimers();
        }
    });

    it('减少动态效果时直接呈现余额，长串防御只在展开后逐项列出', () => {
        const rolls = { stages: [{
            phase: 'infantry',
            attackerRolls: [{dieSides: 12, raw: 12, value: 12}], defenderRolls: [],
            attackerTotal: 12, attackerDamage: 3, defensesPaid: {attacker: [3, 4, 3], defender: []},
            blockedBy: {attacker: 4},
        }] } as unknown as QidahenBattleRolls;
        const view = render(<QidahenBattleRollSequence {...participants} fixedSides guided rolls={rolls}
            field={{units: [], stages: rolls.stages, rolls, index: 0, movingAt: 0, impactAt: 0, reduced: true}}
            sourceName="辽北" targetName="叶赫部" onComplete={() => {}} />);
        act(() => inputs.at(-1)!.onSettledChange!(true));
        const result = view.getByTestId('qidahen-battle-result-attacker');
        const toggle = result.querySelector('button')!;
        expect(toggle).toBeEnabled();
        expect(toggle).toHaveTextContent(/12−10→ 2\s*<\s*4/);
        expect(result.querySelector('.qh-hit-cost')).toBeNull();
        act(() => toggle.click());
        expect(result.querySelector('.qh-hit-cost')).toHaveTextContent('board.battleRoll.spent');
    });
    it('普通战斗展开查表暂停推进，收起后只完成一次', async () => {
        vi.useFakeTimers();
        try {
            const rolls = { stages: [{
                phase: 'cavalry', attackerRolls: [{ dieSides: 6, raw: 4, value: 4, troopKind: 'cavalry' }],
                defenderRolls: [], attackerTotal: 4, defenderTotal: 0, attackerDamage: 1, defenderDamage: 0,
            }] } as unknown as QidahenBattleRolls;
            const complete = vi.fn();
            const view = render(<QidahenBattleRollSequence {...participants} fixedSides rolls={rolls}
                sourceName="辽北" targetName="叶赫部" onComplete={complete} />);
            const button = view.getByTestId('qidahen-dice-guide');
            expect(button).toHaveAttribute('aria-expanded','false');
            await act(async () => { inputs.at(-1)!.onSettledChange!(true); });
            act(() => button.click());
            expect(Array.from(view.getByRole('table').querySelectorAll('td'), cell => cell.textContent))
                .toEqual(['D6','D8','D10','D12']);
            expect(view.getByRole('table').querySelector('td[data-active]')).toHaveTextContent('D6');
            act(() => vi.advanceTimersByTime(5000));
            expect(complete).not.toHaveBeenCalled();
            act(() => button.click());
            expect(view.queryByRole('table')).toBeNull();
            act(() => vi.advanceTimersByTime(5000));
            expect(complete).toHaveBeenCalledOnce();
        } finally {
            vi.useRealTimers();
        }
    });

    it('棋盘交战可以在落骰前直接跳过，卸载后不再播放命中声', () => {
        const rolls = { stages: [{
            phase: 'cavalry', attackerRolls: [{ dieSides: 6, raw: 4, value: 4, troopKind: 'cavalry' }],
            defenderRolls: [], attackerTotal: 4, defenderTotal: 0, attackerDamage: 1, defenderDamage: 0,
        }] } as unknown as QidahenBattleRolls;
        const complete = vi.fn();
        const cue = vi.fn();
        const view = render(<QidahenBattleRollSequence {...participants} fixedSides rolls={rolls}
            sourceName="辽北" targetName="叶赫部" onComplete={complete} onCue={cue} />);
        act(() => view.getByTestId('qidahen-skip-clash').click());
        expect(complete).toHaveBeenCalledOnce();
        view.unmount();
        expect(cue).not.toHaveBeenCalled();
    });
    it('原生十面骰的零面明确对应十点，不把印刷零当伤害零', async () => {
        const rolls = { stages: [{
            phase: 'infantry', attackerRolls: [{ dieSides: 10, raw: 10, value: 10 }],
            defenderRolls: [], attackerTotal: 10, defenderTotal: 0, attackerDamage: 0, defenderDamage: 1,
        }] } as unknown as QidahenBattleRolls;
        const view = render(<QidahenBattleRollSequence {...participants} rolls={rolls} sourceName="辽北" targetName="叶赫部" onComplete={() => {}} />);
        expect(inputs.at(-1)!.dice[0].value).toBe(10);
        await act(async () => { inputs.at(-1)!.onSettledChange!(true); });
        expect(view.getByText('0（10）')).toBeTruthy();
    });
    it('白骰朝向原始骰果而非加成值，停稳回调不替换同阶段骰子或皮肤', async () => {
        const rolls = { stages: [{
            phase: 'artillery', attackerRolls: [{ dieSides: 6, raw: 1, value: 3 }, { dieSides: 6, raw: 6, value: 8 }],
            defenderRolls: [], attackerTotal: 11, defenderTotal: 0, attackerDamage: 0, defenderDamage: 1,
        }] } as unknown as QidahenBattleRolls;
        render(<QidahenBattleRollSequence {...participants} rolls={rolls} sourceName="辽北" targetName="叶赫部" onComplete={() => {}} />);
        const initial = inputs.at(-1)!;
        expect(initial.dice.map(die => die.value)).toEqual([1, 6]);
        expect(initial.dieSkins!.map(skin => skin!.readableFaceValue)).toEqual([1, 6]);
        expect(initial.styleProfile!.optimizeSettledFaceReadability).toBe(true);
        await act(async () => { initial.onSettledChange!(true); });
        expect(inputs.at(-1)!.dice).toBe(initial.dice);
        expect(inputs.at(-1)!.dieSkins).toBe(initial.dieSkins);
    });
});
