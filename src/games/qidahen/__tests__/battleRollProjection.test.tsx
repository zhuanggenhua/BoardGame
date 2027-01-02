import React from 'react';
import '@testing-library/jest-dom/vitest';
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DiceBoxPhysicsSourceProps } from '../../../lib/dice-physics/DiceBoxPhysicsSource';
import { QIDAHEN_SOUNDS } from '../audio.config';
import type { QidahenBattleRolls } from '../domain/types';
import { QidahenBattleRollSequence } from '../ui/QidahenBattleRollSequence';
import { lossFrame } from '../ui/campaignBattle';
import { getQidahenPieceRotationDegForLevel } from '../domain/troopCompat';

const { inputs } = vi.hoisted(() => ({ inputs: [] as DiceBoxPhysicsSourceProps[] }));
vi.mock('../../../lib/dice-physics/DiceBoxPhysicsSource', () => ({
    DiceBoxPhysicsSource: (props: DiceBoxPhysicsSourceProps) => { inputs.push(props); return <div data-testid={props.testId} />; },
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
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
    it('每次降级都按相邻印刷面转动，最后一级才倒下', () => {
        for (const rank of [4, 3, 2]) {
            const turn = lossFrame(rank, rank - 1, 0.29, true);
            expect(turn.rank).toBe(rank);
            expect(turn.fall).toBe(0);
            const start = getQidahenPieceRotationDegForLevel(rank);
            const end = getQidahenPieceRotationDegForLevel(rank - 1);
            expect((start - 2 * turn.turn * 180 / Math.PI + 360) % 360).toBeCloseTo(end);
        }
        expect(lossFrame(2, 0, 1, true)).toEqual({rank:1, turn:0, fall:0});
        expect(lossFrame(2, 0, 2, true).fall).toBeGreaterThan(0);
        expect(lossFrame(2, 0, 2.4, true).rank).toBe(0);
        expect(lossFrame(4, 0, 0.68, false).rank).toBe(0);
        expect(lossFrame(2, 2, 1, false)).toEqual({rank:2, turn:0, fall:0});
    });
    it('教程按阶段停留，攻守双方分区，双方停稳后才允许推进', () => {
        const stages = ['artillery','cavalry','infantry'].map((phase, i) => ({
            phase, attackerRolls:[{dieSides:6,raw:i+1,value:i+1}],
            defenderRolls:[{dieSides:6,raw:6-i,value:6-i}],
            attackerTotal:i+1, defenderTotal:6-i, attackerDamage:0, defenderDamage:0,
        }));
        const complete = vi.fn();
        const view = render(<QidahenBattleRollSequence {...participants} fixedSides guided
            rolls={{stages} as unknown as QidahenBattleRolls} sourceName="辽北" targetName="叶赫部" onComplete={complete}/>);
        expect(view.container.querySelectorAll('.qh-flank')).toHaveLength(2);
        for (const [i,stage] of stages.entries()) {
            const id = 'qidahen-battle-lesson-' + stage.phase;
            const [a,b] = inputs.slice(-2);
            act(() => a.onSettledChange!(true));
            expect(view.queryByTestId(id)).toBeNull();
            act(() => b.onSettledChange!(true));
            expect(view.getByTestId('qidahen-battle-dice-calculation-'+i+'-attacker-6')).toHaveTextContent(String(stage.attackerTotal));
            expect(view.getByTestId('qidahen-battle-dice-calculation-'+i+'-defender-6')).toHaveTextContent(String(stage.defenderTotal));
            expect(complete).not.toHaveBeenCalled();
            act(() => view.getByTestId(id).click());
        }
        expect(complete).toHaveBeenCalledTimes(1);
    });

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
        expect(view.getByTestId('qidahen-battle-roster-defender')).toHaveAttribute('data-impact', 'hit');
        expect(view.getByTestId('qidahen-battle-roster-attacker')).not.toHaveAttribute('data-impact');
        await act(async () => { inputs.at(-1)!.onSettledChange!(true); });
        expect(onCue.mock.calls).toEqual([[QIDAHEN_SOUNDS.dice], [QIDAHEN_SOUNDS.blast]]);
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
