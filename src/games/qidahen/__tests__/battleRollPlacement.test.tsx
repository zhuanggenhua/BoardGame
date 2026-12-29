import React from 'react';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { QidahenBattleRolls } from '../domain/types';
import { QidahenBattleRollOverlay } from '../ui/QidahenBattleRollOverlay';
const sequenceMounts = vi.hoisted(() => ({ count: 0 }));
vi.mock('../ui/QidahenBattleRollSequence', () => ({ QidahenBattleRollSequence: () => {
    React.useEffect(() => { sequenceMounts.count += 1; }, []);
    return <section data-testid="real-sequence">投掷</section>;
} }));
const rect = (left: number, top: number, width: number, height: number) => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON() {} });
const originalViewport = { width: window.innerWidth, height: window.innerHeight };
beforeEach(() => vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} }));
function node(id: string, bounds: ReturnType<typeof rect>) {
    const element = document.createElement('div'); element.dataset.testid = id;
    element.getBoundingClientRect = () => bounds; return element;
}
function frame() {
    const style = document.querySelector<HTMLElement>('[data-testid="qidahen-battle-roll-overlay"]')!.style;
    return rect(parseFloat(style.left), parseFloat(style.top), parseFloat(style.width), parseFloat(style.getPropertyValue('--qidahen-battle-panel-height')));
}
const onFrameChange = vi.fn();
const props = { sourceRegionId: 'city-region-15', targetRegionId: 'city-region-7', rolls: { stages: [] } as unknown as QidahenBattleRolls, sourceName: '辽北', targetName: '叶赫部', attacker: { name: '大明' }, defender: { name: '蒙古' }, onFrameChange, onComplete() {} };
function mount(ready = true) {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 915 }); Object.defineProperty(window, 'innerHeight', { configurable: true, value: 412 });
    document.body.append(node('qidahen-player-float', rect(0, 0, 915, 40)), node('qidahen-hand-card-shell-first', rect(0, 340, 915, 72)));
    const map = node('qidahen-map-layer', rect(0, 0, 915, 412)); document.body.append(map);
    return { ...render(<QidahenBattleRollOverlay {...props} layoutReady={ready} />), map };
}
afterEach(() => { cleanup(); document.body.replaceChildren(); vi.restoreAllMocks(); vi.unstubAllGlobals(); Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalViewport.width }); Object.defineProperty(window, 'innerHeight', { configurable: true, value: originalViewport.height }); onFrameChange.mockClear(); });
describe('骰盘排座与地图取景分工', () => {
    it('战斗连线只指向实际参战兵牌，伤害指向承受方', async () => {
        Object.defineProperty(window, 'innerWidth', { configurable: true, value: 915 });
        Object.defineProperty(window, 'innerHeight', { configurable: true, value: 600 });
        const sequence = node('qidahen-battle-roll-sequence', rect(250, 100, 300, 200));
        sequence.dataset.battleRollState = 'rolling';
        sequence.dataset.battleRollPhase = 'cavalry';
        const label = node('attacker-label', rect(300, 100, 80, 30)); label.dataset.qidahenBattleLabel = 'attacker';
        const result = node('qidahen-battle-result-attacker', rect(300, 200, 80, 30));
        const otherResult = node('qidahen-battle-result-defender', rect(460, 230, 70, 80));
        sequence.append(label, result, otherResult);
        const attacker = node('selected-army', rect(600, 100, 40, 40)); attacker.dataset.qidahenMapPieceId = 'selected'; attacker.dataset.qidahenMapTokenRegion = 'source';
        attacker.dataset.qidahenMapTokenTroopKind = 'cavalry';
        const cannon = node('selected-cannon', rect(500, 100, 40, 40)); cannon.dataset.qidahenMapPieceId = 'cannon'; cannon.dataset.qidahenMapTokenTroopKind = 'artillery';
        const unselected = node('unselected-stack', rect(400, 100, 40, 40)); unselected.dataset.qidahenMapPieceId = 'unselected'; unselected.dataset.qidahenMapTokenRegion = 'source';
        const defender = node('defender-army', rect(650, 300, 40, 40)); defender.dataset.qidahenMapPieceId = 'defender'; defender.dataset.qidahenMapTokenRegion = 'target';
        defender.dataset.qidahenMapTokenTroopKind = 'cavalry';
        for (const token of [attacker, cannon, unselected, defender]) token.dataset.qidahenMapTokenType = 'army';
        document.body.append(sequence, attacker, cannon, unselected, defender);
        const rolls = { stages: [{ phase: 'cavalry', attackerRolls: [{ troopKind: 'cavalry' }], defenderRolls: [{ troopKind: 'cavalry' }] }], attackerMorale: { remainingLevels: { selected: 1, cannon: 1 } }, defenderMorale: { remainingLevels: { defender: 1 } } } as unknown as QidahenBattleRolls;
        render(<QidahenBattleRollOverlay {...props} rolls={rolls} sourceRegionId="source" targetRegionId="target" committedPieceIds={['selected', 'cannon']} layoutReady />);
        await waitFor(() => expect(document.querySelector('[data-qidahen-battle-link-side="attacker"]')?.getAttribute('data-qidahen-battle-link-piece-id')).toBe('selected'));
        act(() => { sequence.dataset.battleRollState = 'damage'; });
        await waitFor(() => expect(document.querySelector('[data-qidahen-battle-link-side="defender"]')?.getAttribute('data-qidahen-battle-link-piece-id')).toBe('defender'));
        const routed = document.querySelector('[data-qidahen-battle-link-side="defender"] polyline')?.getAttribute('points');
        expect(routed?.split(' ').length).toBeGreaterThan(2);
    });
    it('投掷开始后空间不足转战报，恢复窗口并等待重排也不会从第一阶段重播', async () => {
        sequenceMounts.count = 0;
        const view = mount();
        expect(sequenceMounts.count).toBe(1);
        act(() => {
            Object.defineProperty(window, 'innerWidth', { configurable: true, value: 320 });
            Object.defineProperty(window, 'innerHeight', { configurable: true, value: 180 });
            window.dispatchEvent(new Event('resize'));
        });
        await waitFor(() => expect(view.getByTestId('qidahen-battle-layout-report')).toBeTruthy());
        await act(async () => {
            Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1920 });
            Object.defineProperty(window, 'innerHeight', { configurable: true, value: 1080 });
            window.dispatchEvent(new Event('resize'));
            await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        });
        expect(view.getByTestId('qidahen-battle-layout-report')).toBeTruthy();
        expect(sequenceMounts.count).toBe(1);
        expect(document.querySelector('[data-testid="real-sequence"]')).toBeNull();
    });
    it('没有可读空位时显示真实战报，只有玩家继续才结束表现', async () => {
        const complete = vi.fn();
        const hudRoot = document.createElement('div');
        hudRoot.id = 'hud-root';
        document.body.append(hudRoot);
        Object.defineProperty(window, 'innerWidth', { configurable: true, value: 320 });
        Object.defineProperty(window, 'innerHeight', { configurable: true, value: 180 });
        const rolls = { stages: [{ phase: 'infantry', attackerRolls: [{ raw: 6, value: 6, dieSides: 6 }], defenderRolls: [], attackerTotal: 6, attackerDamage: 2 }] } as unknown as QidahenBattleRolls;
        const original = JSON.stringify(rolls);
        const view = render(<QidahenBattleRollOverlay {...props} rolls={rolls} layoutReady={false} onComplete={complete} />);
        expect(view.getByTestId('qidahen-battle-layout-report')).toBeTruthy();
        expect(hudRoot.contains(view.getByTestId('qidahen-battle-layout-report'))).toBe(true);
        expect(view.getByTestId('qidahen-battle-report').getAttribute('data-report-mode')).toBe('expanded');
        expect(view.getByTestId('qidahen-post-battle-dice-summary').textContent).toContain('6');
        expect(complete).not.toHaveBeenCalled();
        expect(onFrameChange).toHaveBeenCalledWith(null);
        act(() => {
            Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1920 });
            Object.defineProperty(window, 'innerHeight', { configurable: true, value: 1080 });
            window.dispatchEvent(new Event('resize'));
        });
        expect(view.getByTestId('qidahen-battle-layout-report')).toBeTruthy();
        expect(document.querySelector('[data-testid="real-sequence"]')).toBeNull();
        fireEvent.click(view.getByTestId('qidahen-battle-layout-continue'));
        expect(complete).toHaveBeenCalledTimes(1);
        expect(JSON.stringify(rolls)).toBe(original);
    });
    it('当前战斗的镜头布局就绪前不挂载物理骰子，不提前播放或重挂', () => {
        const view = mount(false);
        expect(document.querySelector('[data-testid="real-sequence"]')).toBeNull();
        view.rerender(<QidahenBattleRollOverlay {...props} layoutReady />);
        expect(document.querySelector('[data-testid="real-sequence"]')).not.toBeNull();
        const sequence = document.querySelector('[data-testid="real-sequence"]');
        view.rerender(<QidahenBattleRollOverlay {...props} layoutReady={false} />);
        expect(document.querySelector('[data-testid="real-sequence"]')).toBe(sequence);
    });
});
