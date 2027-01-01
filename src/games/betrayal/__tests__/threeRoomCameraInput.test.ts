/* @vitest-environment happy-dom */
import { expect, it, vi } from 'vitest';
import { createBetrayalRoomCamera } from '../threeRoomCamera';

it('房间拦截冒泡也能平移、右键正向旋转，释放后不触发房间动作', () => {
    const host = document.createElement('div');
    const room = document.createElement('button');
    host.append(room);
    document.body.append(host);
    Object.defineProperties(host, {
        clientWidth: {value: 1000}, clientHeight: {value: 600},
        getBoundingClientRect: {value: () => new DOMRect(0, 0, 1000, 600)},
        hasPointerCapture: {value: () => true},
    });
    const activate = vi.fn();
    room.addEventListener('click', activate);
    for (const type of ['pointerdown', 'pointermove', 'pointerup']) {
        room.addEventListener(type, event => event.stopPropagation());
    }
    const camera = createBetrayalRoomCamera(host, document.createElement('div'), {
        initialZoom: () => 1, onChange: vi.fn(), onManualInteraction: vi.fn(),
        onZoomChange: vi.fn(), onTapObject: () => false, onInspectObject: () => false, onHoverObject: vi.fn(),
    });
    const gesture = (button: number, distance: number) => {
        for (const type of ['pointerdown', 'pointermove', 'pointerup']) {
            room.dispatchEvent(new PointerEvent(type, {bubbles: true, button, pointerId: 1,
                clientX: 500 + (type === 'pointerdown' ? 0 : distance), clientY: 300}));
        }
        if (!button) room.dispatchEvent(new MouseEvent('click', {bubbles: true, detail: 1}));
    };
    try {
        camera.useBounds(1000, 600);
        const x = Number(host.dataset.panX);
        const angle = Number(host.dataset.cameraBearing);
        gesture(0, 60);
        expect(Number(host.dataset.panX)).toBeCloseTo(x + 60);
        expect(activate).not.toHaveBeenCalled();
        gesture(2, 60);
        expect(Number(host.dataset.cameraBearing)).toBeGreaterThan(angle);
        gesture(0, 1);
        expect(activate).toHaveBeenCalledOnce();
    } finally {
        camera.dispose();
        host.remove();
    }
});
