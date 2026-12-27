/* @vitest-environment happy-dom */
import { describe, expect, it, vi } from 'vitest';
import { createBetrayalRoomCamera } from '../threeRoomCamera';

function setup() {
    const host = document.createElement('div');
    Object.defineProperties(host, { clientWidth: { value: 800 }, clientHeight: { value: 400 } });
    host.getBoundingClientRect = () => new DOMRect(0, 0, 400, 200);
    host.setPointerCapture = vi.fn();
    host.hasPointerCapture = () => true;
    const pan = vi.fn(), tap = vi.fn();
    const camera = createBetrayalRoomCamera(host, document.createElement('div'), {
        initialZoom: () => 1, onManualInteraction: pan, onZoomChange: vi.fn(), onChange: vi.fn(),
        onTapObject: tap, onHoverObject: vi.fn(), onInspectObject: vi.fn(),
    });
    camera.useBounds(800, 400);
    const fire = (type: string, x: number, pointerId = 1) =>
        host.dispatchEvent(new PointerEvent(type, { pointerId, clientX: x, clientY: 100, button: 0 }));
    return { host, camera, fire, pan, tap };
}

describe('桌面操作与镜头手势', () => {
    it('单击只拾取一次，使用缩放后的棋盘坐标', () => {
        const { host, camera, fire, tap, pan } = setup();
        try {
            fire('pointerdown', 100);
            fire('pointerup', 100);
            host.dispatchEvent(new MouseEvent('click', { detail: 1, clientX: 100, clientY: 100 }));
            expect(tap).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ x: -.5, y: 0 }), host);
            expect(pan).not.toHaveBeenCalled();
        } finally { camera.dispose(); }
    });
    it.each(['pointerup', 'pointercancel'])('拖动后 %s 不会误点门或人物', event => {
        const { host, camera, fire, tap, pan } = setup();
        try {
            fire('pointerdown', 100);
            fire('pointermove', 240);
            fire(event, 240);
            host.dispatchEvent(new MouseEvent('click', { detail: 1, clientX: 240, clientY: 100 }));
            expect(pan).toHaveBeenCalledOnce();
            expect(tap).not.toHaveBeenCalled();
        } finally { camera.dispose(); }
    });
});
