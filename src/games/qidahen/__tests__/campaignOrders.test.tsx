import React from 'react';
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { QidahenMapToken, QidahenPiece } from '../domain/types';
import { QidahenBattleRoster } from '../ui/QidahenBattleRoster';
import { QidahenDispatchRoster } from '../ui/QidahenDispatchRoster';

const { playSound } = vi.hoisted(() => ({ playSound: vi.fn() }));
vi.mock('../../../lib/audio/useGameAudio', () => ({ playSound }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('../ui/armySculpture', () => ({ mountFigure: () => () => {} }));
afterEach(cleanup);

const pieces: QidahenPiece[] = ['a', 'b', 'c'].map((id) => ({
    id,
    sourceStackId: id,
    label: '步兵',
    faction: 'ming',
    troopKind: 'infantry',
    troopClass: 'regular',
    level: 4,
    regionId: 'r',
    location: 'field',
    rotationDeg: 0,
}));
const tokens: QidahenMapToken[] = pieces.map((piece) => ({
    id: 'token-' + piece.id,
    x: 0,
    y: 0,
    type: 'army',
    faction: piece.faction,
    regionId: piece.regionId,
    location: 'field',
    troopKind: piece.troopKind,
    pieceId: piece.id,
    imageSrc: 'infantry',
}));

describe('调遣与战损', () => {
    it('战前按实际等级合并，结算后单独展示降级、溃散、幸存', () => {
        const levels = new Map(pieces.map((p) => [p.id, p.level]));
        const roster = <QidahenBattleRoster tokens={tokens} side="defender" levels={levels} />;
        const view = render(roster);
        expect(view.container.querySelector('[data-piece-ids="a b c"] canvas')).toHaveAttribute(
            'data-model-level',
            '4',
        );
        expect(view.container.querySelector('[data-rank-to]')).toBeNull();
        view.rerender(React.cloneElement(roster, { remaining: { a: 3, b: 0, c: 4 } }));
        const unit = (id: string) => view.container.querySelector('[data-piece-ids="' + id + '"]')!;
        expect(unit('a')).toHaveTextContent('4 → 3');
        expect(unit('a').querySelector('canvas')).toHaveAttribute('data-model-level', '3');
        expect(unit('b')).toHaveTextContent('4 → 0');
        expect(unit('b').querySelector('canvas')).not.toHaveAttribute('data-model-level');
        expect(unit('c').querySelector('canvas')).toHaveAttribute('data-model-level', '4');
        expect(unit('c')).not.toHaveTextContent('→');
    });
    it('直接点兵、取消、加减、滑动和数值输入都遵守同一出兵宽度', () => {
        const setDispatchQuantity = vi.fn();
        const group = pieces.map((p) => p.id);
        const props = (count: number) =>
            ({
                step: 'dispatch-troops',
                options: [],
                selectedPieceIds: group.slice(0, count),
                pieceIds: group,
                dispatchEligiblePieceIds: group,
                dispatchLimit: 3,
                troopsCanReach: true,
                dispatchConstraint: { friendly: false, battleWidth: 2, unitCap: 3 },
                setDispatchQuantity,
            }) as unknown as React.ComponentProps<typeof QidahenDispatchRoster>['input'];
        const panel = (count: number) => (
            <QidahenDispatchRoster
                regionName="辽东"
                input={props(count)}
                pieces={pieces}
                tokens={tokens}
                trainedIds={[]}
            />
        );
        const view = render(panel(0));
        const button = () => view.getByRole('button', { name: '步兵 · 4' });
        fireEvent.click(button());
        expect(setDispatchQuantity).toHaveBeenLastCalledWith(group, 1);
        view.rerender(panel(1));
        expect(button()).toHaveAttribute('aria-pressed', 'true');
        fireEvent.click(button());
        expect(setDispatchQuantity).toHaveBeenLastCalledWith(group, 2);
        fireEvent.click(view.getByRole('button', { name: /increaseDispatch/ }));
        expect(setDispatchQuantity).toHaveBeenLastCalledWith(group, 2);
        view.rerender(panel(2));
        fireEvent.click(button());
        expect(setDispatchQuantity).toHaveBeenLastCalledWith(group, 0);
        expect(view.getByRole('button', { name: /increaseDispatch/ })).toBeDisabled();
        fireEvent.click(view.getByRole('button', { name: /decreaseDispatch/ }));
        expect(setDispatchQuantity).toHaveBeenLastCalledWith(group, 1);
        fireEvent.change(view.getByRole('spinbutton'), { target: { value: '9' } });
        expect(setDispatchQuantity).toHaveBeenCalledTimes(5);
        expect(playSound).toHaveBeenCalledTimes(5);
        fireEvent.change(view.getByRole('slider'), { target: { value: '0' } });
        expect(setDispatchQuantity).toHaveBeenLastCalledWith(group, 0);
    });
});
