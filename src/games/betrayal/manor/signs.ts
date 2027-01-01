import * as T from 'three';
import type { SceneHighlight } from '../threeRoomOutline';

/** Camera-facing enamel signs. The floor beneath remains the picking surface. */
export function createSign(name?: string) {
    const canvas = document.createElement('canvas');
    const w = (canvas.width = name ? Math.max(238, name.length * 50 + 68) : 144);
    const h = (canvas.height = name ? 80 : 144);
    const c = canvas.getContext('2d')!;
    c.translate(w / 2, h / 2);
    c.fillStyle = '#102322';
    c.strokeStyle = '#d7ba83';
    c.lineWidth = 4;
    c.beginPath();
    if (name) c.roundRect(3 - w / 2, 3 - h / 2, w - 6, h - 6, 12);
    else c.arc(0, 0, 60, 0, 2 * Math.PI);
    c.fill();
    c.stroke();
    if (!name) {
        c.beginPath();
        c.lineWidth = 2;
        c.arc(0, 0, 52, 0, 2 * Math.PI);
        c.stroke();
    }
    c.fillStyle = '#fff0cf';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = name ? 'bold 45px "Microsoft YaHei",sans-serif' : 'bold 88px Georgia, serif';
    c.fillText(name ?? '?', 0, name ? 1 : 5);
    const map = new T.CanvasTexture(canvas);
    map.colorSpace = T.SRGBColorSpace;
    const material = new T.SpriteMaterial({ map, toneMapped: false, depthTest: false, depthWrite: false });
    const sign = new T.Sprite(material);
    sign.renderOrder = 10;
    return {
        sign,
        show(hovered: boolean, state: SceneHighlight | undefined, zoom: number, camera?: T.OrthographicCamera) {
            sign.visible = name ? hovered : Boolean(state);
            if (!sign.visible) return;
            const size = (name ? 27 : 57) / zoom;
            sign.scale.set((size * w) / h, size, 1);
            sign.position.y = name ? 114 : 0;
            if (name && camera) {
                const p = sign.getWorldPosition(new T.Vector3()).project(camera);
                const x = (1+p.x)*camera.right, y = (1-p.y)*camera.top;
                const half = sign.scale.x*zoom/2 + 6;
                sign.visible = x > half && x < camera.right*2-half && y > 24 && y < camera.top*2-28
                    && !(x-half < 326 && y < 186) && !(x+half > camera.right*2-216 && y < 470);
            }
            material.color.set(!name && state === 'candidate' ? 0x9fffd2 : 0xffffff);
        },
        dispose() {
            map.dispose();
            material.dispose();
        },
    };
}
