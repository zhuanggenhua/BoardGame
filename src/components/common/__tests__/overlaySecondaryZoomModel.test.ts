import { describe, expect, it } from 'vitest';
import {
    clampSecondaryZoomOffset,
    clampSecondaryZoomScale,
    computeWheelNextScale,
    zoomAroundAnchor,
} from '../overlays/overlaySecondaryZoomModel';

describe('overlaySecondaryZoomModel', () => {
    it('clamps scale within [min, max] and snaps near minScale back to minScale', () => {
        expect(clampSecondaryZoomScale(0.5)).toBe(1);
        expect(clampSecondaryZoomScale(1.005)).toBe(1);
        expect(clampSecondaryZoomScale(2.5)).toBe(2.5);
        expect(clampSecondaryZoomScale(10)).toBe(4);
        expect(clampSecondaryZoomScale(Number.NaN)).toBe(1);
    });

    it('keeps smaller scaled dimensions centered and clamps larger dimensions to viewport bounds', () => {
        const bounds = {
            contentSize: { width: 400, height: 600 },
            viewportSize: { width: 1200, height: 800 },
            edgeMargin: 24,
        };

        // 2x: width 800 <= 1200 -> maxOffsetX = 0; height 1200 > 800 -> maxOffsetY = (1200-800)/2 + 24 = 224
        expect(clampSecondaryZoomOffset(150, 500, 2, bounds)).toEqual({ x: 0, y: 224 });
        expect(clampSecondaryZoomOffset(-150, -500, 2, bounds)).toEqual({ x: 0, y: -224 });
        // 1x: always resets to origin
        expect(clampSecondaryZoomOffset(50, 50, 1, bounds)).toEqual({ x: 0, y: 0 });
    });

    it('zooms around the given anchor point without drifting under the pointer', () => {
        const bounds = {
            contentSize: { width: 800, height: 600 },
            viewportSize: { width: 800, height: 600 },
            edgeMargin: 24,
        };
        const result = zoomAroundAnchor({
            current: { scale: 1, x: 0, y: 0 },
            nextScale: 2,
            anchor: { x: 100, y: -50 },
            baseCenter: { x: 0, y: 0 },
            bounds,
        });

        expect(result.scale).toBe(2);
        // 锚点在原图右侧 +100、上方 -50，放大 2x 后内容应向左移 -100、向下移 +50 保持该点不动
        expect(result.x).toBe(-100);
        expect(result.y).toBe(50);

        const reset = zoomAroundAnchor({
            current: result,
            nextScale: 0.9,
            anchor: { x: 100, y: -50 },
            baseCenter: { x: 0, y: 0 },
            bounds,
        });
        expect(reset).toEqual({ scale: 1, x: 0, y: 0 });
    });

    it('computes wheel zoom direction and respects bounds', () => {
        const zoomedIn = computeWheelNextScale({ currentScale: 1, deltaY: -120 });
        expect(zoomedIn).toBeGreaterThan(1.2);
        expect(zoomedIn).toBeLessThan(2);

        const zoomedOut = computeWheelNextScale({ currentScale: zoomedIn, deltaY: 120 });
        expect(zoomedOut).toBeCloseTo(1, 2);

        const ctrlPinch = computeWheelNextScale({ currentScale: 1, deltaY: -50, ctrlKey: true });
        expect(ctrlPinch).toBeGreaterThan(zoomedIn);
    });
});
