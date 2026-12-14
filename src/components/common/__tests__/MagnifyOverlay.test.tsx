import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MagnifyOverlay } from '../overlays/MagnifyOverlay';

describe('MagnifyOverlay', () => {
    it('keeps the close affordance as a top-right X overlay that does not occupy content layout', () => {
        const onClose = vi.fn();

        render(
            <MagnifyOverlay
                isOpen
                onClose={onClose}
                overlayTestId="shared-card-magnify-overlay"
                closeLabel="关闭"
            >
                <div data-testid="magnify-body">放大卡牌</div>
            </MagnifyOverlay>,
        );

        const closeButton = screen.getByTestId('shared-card-magnify-overlay-close');
        expect(closeButton).toHaveClass('absolute');
        expect(closeButton).toHaveClass('right-3');
        expect(closeButton).toHaveClass('top-3');
        expect(closeButton).toHaveTextContent('');
        expect(closeButton.querySelector('svg')).not.toBeNull();
        expect(closeButton.parentElement).not.toBe(screen.getByTestId('magnify-body'));

        fireEvent.click(closeButton);
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('requires real pointer movement after opening when hover reveal is requested', () => {
        const { rerender } = render(
            <MagnifyOverlay isOpen onClose={() => {}} overlayTestId="magnify" revealCloseAfterPointerMove>
                <div>卡牌</div>
            </MagnifyOverlay>,
        );
        const group = screen.getByTestId('magnify-close').parentElement!;
        expect(group).toHaveAttribute('data-close-pointer-ready', 'false');
        const stationary = new Event('pointermove', { bubbles: true });
        Object.defineProperty(stationary, 'movementX', { value: 0 });
        Object.defineProperty(stationary, 'movementY', { value: 0 });
        fireEvent(group, stationary);
        expect(group).toHaveAttribute('data-close-pointer-ready', 'false');
        const moved = new Event('pointermove', { bubbles: true });
        Object.defineProperty(moved, 'movementX', { value: 1 });
        Object.defineProperty(moved, 'movementY', { value: 0 });
        fireEvent(group, moved);
        expect(group).toHaveAttribute('data-close-pointer-ready', 'true');
        rerender(<MagnifyOverlay isOpen={false} onClose={() => {}} overlayTestId="magnify" revealCloseAfterPointerMove><div>卡牌</div></MagnifyOverlay>);
        rerender(<MagnifyOverlay isOpen onClose={() => {}} overlayTestId="magnify" revealCloseAfterPointerMove><div>卡牌</div></MagnifyOverlay>);
        expect(screen.getByTestId('magnify-close').parentElement).toHaveAttribute('data-close-pointer-ready', 'false');
    });

    it('can keep backdrop clicks from replacing the explicit close button', () => {
        const onClose = vi.fn();

        render(
            <MagnifyOverlay
                isOpen
                onClose={onClose}
                overlayTestId="shared-card-magnify-overlay"
                closeLabel="关闭"
                closeOnBackdrop={false}
            >
                <div data-testid="magnify-body">放大卡牌</div>
            </MagnifyOverlay>,
        );

        const overlay = screen.getByTestId('shared-card-magnify-overlay');
        expect(overlay).toHaveAttribute('data-backdrop-dismiss', 'disabled');
        fireEvent.click(overlay);
        expect(onClose).not.toHaveBeenCalled();

        fireEvent.click(screen.getByTestId('shared-card-magnify-overlay-close'));
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('keeps a long-press preview open on release and lets the next backdrop tap close it', () => {
        const onClose = vi.fn();
        render(
            <MagnifyOverlay isOpen onClose={onClose} overlayTestId="magnify">
                <div>卡牌</div>
            </MagnifyOverlay>,
        );

        const backdrop = screen.getByTestId('magnify');
        fireEvent.click(backdrop, { detail: 1 });
        expect(onClose).not.toHaveBeenCalled();

        fireEvent.pointerDown(backdrop, { pointerType: 'touch' });
        fireEvent.click(backdrop, { detail: 1 });
        expect(onClose).toHaveBeenCalledOnce();
    });

    it('supports desktop wheel zoom, double-click zoom, reset control, and resets on reopen', () => {
        const onClose = vi.fn();
        const { rerender } = render(
            <MagnifyOverlay isOpen onClose={onClose} overlayTestId="magnify">
                <div data-testid="magnify-body">提示板</div>
            </MagnifyOverlay>,
        );

        const overlay = screen.getByTestId('magnify');
        const stage = screen.getByTestId('magnify-zoom-stage');
        expect(overlay).toHaveAttribute('data-secondary-zoom-enabled', 'true');
        expect(stage).toHaveAttribute('data-secondary-zoom-scale', '1.00');
        expect(screen.queryByTestId('magnify-zoom-controls')).toBeNull();

        // PC 鼠标滚轮向上放大
        fireEvent.wheel(overlay, { deltaY: -150, clientX: 200, clientY: 200 });
        const afterWheelScale = Number(stage.getAttribute('data-secondary-zoom-scale'));
        expect(afterWheelScale).toBeGreaterThan(1.2);
        expect(screen.getByTestId('magnify-zoom-controls')).toBeInTheDocument();

        // 点击重置按钮恢复 1x
        fireEvent.click(screen.getByTestId('magnify-zoom-reset'));
        expect(stage).toHaveAttribute('data-secondary-zoom-scale', '1.00');
        expect(screen.queryByTestId('magnify-zoom-controls')).toBeNull();

        // 双击内容放大，关闭再重开后自动复位
        fireEvent.doubleClick(screen.getByTestId('magnify-body'), { clientX: 200, clientY: 200 });
        expect(Number(stage.getAttribute('data-secondary-zoom-scale'))).toBeGreaterThan(2);

        rerender(
            <MagnifyOverlay isOpen={false} onClose={onClose} overlayTestId="magnify">
                <div data-testid="magnify-body">提示板</div>
            </MagnifyOverlay>,
        );
        expect(screen.getByTestId('magnify-zoom-stage')).toHaveAttribute('data-secondary-zoom-scale', '1.00');
        rerender(
            <MagnifyOverlay isOpen onClose={onClose} overlayTestId="magnify">
                <div data-testid="magnify-body">提示板</div>
            </MagnifyOverlay>,
        );
        expect(screen.getByTestId('magnify-zoom-stage')).toHaveAttribute('data-secondary-zoom-scale', '1.00');
    });

    it('supports mobile two-finger pinch zoom and prevents accidental backdrop dismissal after pinch', () => {
        const onClose = vi.fn();
        render(
            <MagnifyOverlay isOpen onClose={onClose} overlayTestId="magnify">
                <div data-testid="magnify-body">提示板</div>
            </MagnifyOverlay>,
        );

        const overlay = screen.getByTestId('magnify');
        const stage = screen.getByTestId('magnify-zoom-stage');

        fireEvent.touchStart(overlay, {
            touches: [
                { clientX: 100, clientY: 200 },
                { clientX: 200, clientY: 200 },
            ],
        });
        fireEvent.touchMove(overlay, {
            touches: [
                { clientX: 50, clientY: 200 },
                { clientX: 250, clientY: 200 },
            ],
        });
        fireEvent.touchEnd(overlay, { touches: [], changedTouches: [] });

        expect(Number(stage.getAttribute('data-secondary-zoom-scale'))).toBeGreaterThan(1.8);

        // 捏合手势刚结束时触发的遮罩 click 不应误关预览
        fireEvent.pointerDown(overlay, { pointerType: 'touch' });
        fireEvent.click(overlay, { detail: 1 });
        expect(onClose).not.toHaveBeenCalled();
    });

    it('disables secondary zoom when interactive is false or enableSecondaryZoom is false', () => {
        render(
            <MagnifyOverlay isOpen onClose={() => {}} overlayTestId="magnify-disabled" enableSecondaryZoom={false}>
                <div data-testid="magnify-body">剧本文字</div>
            </MagnifyOverlay>,
        );

        const overlay = screen.getByTestId('magnify-disabled');
        const stage = screen.getByTestId('magnify-disabled-zoom-stage');
        expect(overlay).toHaveAttribute('data-secondary-zoom-enabled', 'false');

        fireEvent.wheel(overlay, { deltaY: -200 });
        fireEvent.doubleClick(screen.getByTestId('magnify-body'));
        expect(stage).toHaveAttribute('data-secondary-zoom-scale', '1.00');
    });
});
