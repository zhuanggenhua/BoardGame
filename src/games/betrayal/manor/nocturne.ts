import * as T from 'three';
import { H } from './layout';
import type { Kit } from './rooms';

// Local dirt and contact darkening on the floor. Keep the through-way clear.
export function floorWear(q: T.Group, k: Kit, entry: boolean) {
    const tex = k.paint(512, 512, (c, w, h) => {
        for (let side = 0; side < 4; side++) {
            c.save();
            c.translate(w / 2, h / 2);
            c.rotate((side * Math.PI) / 2);
            c.translate(-w / 2, -h / 2);
            const g = c.createLinearGradient(0, 0, 0, 102);
            g.addColorStop(0, '#040305f8');
            g.addColorStop(0.28, '#08050586');
            g.addColorStop(1, '#100b0800');
            c.fillStyle = g;
            if (side % 2 === 0 || (entry && side === 1)) c.fillRect(0, 0, w, 102);
            else {
                c.fillRect(0, 0, 128, 102);
                c.fillRect(384, 0, 128, 102);
            }
            for (let j = 0; j < 350; j++) {
                const x = k.rand() * w,
                    y = k.rand() ** 3 * 89;
                c.fillStyle = j % 3 ? '#1b130b50' : '#937d4e4a';
                c.fillRect(x, y, 0.5 + k.rand() * 3, 0.9 + k.rand() * 2);
            }
            c.restore();
        }
    });
    const m = new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
    k.mesh(q, new T.PlaneGeometry(7.18, 7.18), m, 0, 0.045, 0).rotation.x = -Math.PI / 2;
    if (!entry) return;
    // Light leaking through the fanlight, broken by the leading in the glass.
    const glass = k.paint(512, 256, (c, w, h) => {
        const g = c.createLinearGradient(0, 0, w, 0);
        g.addColorStop(0, '#52789300');
        g.addColorStop(0.65, '#8fcec8a0');
        g.addColorStop(1, '#9bebffea');
        c.fillStyle = g;
        c.fillRect(0, 0, w, h);
        c.globalCompositeOperation = 'destination-out';
        c.fillStyle = '#000';
        for (const y of [0, 65, 125, 190, 249]) c.fillRect(0, y, w, 7);
        for (const x of [146, 327, 485]) c.fillRect(x, 0, 12, h);
    });
    const beam = new T.MeshBasicMaterial({
        map: glass,
        color: 0x7cadde,
        blending: T.AdditiveBlending,
        transparent: true,
        opacity: 0.44,
        depthWrite: false,
    });
    const plane = new T.PlaneGeometry(4.43, 1.86);
    const pos = plane.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setY(i, pos.getY(i) + 0.36 * pos.getX(i));
    k.mesh(q, plane, beam, 1.12, 0.054, 0).rotation.x = -Math.PI / 2;
}

export function manorLighting(house: T.Group, k: Kit) {
    const fixtures = new T.Group();
    house.add(fixtures);
    const locations = [
        [5.18, -2.15],
        [12.32, 2.08],
    ];
    const lights = locations.map(([x, z]) => {
        k.bloom(fixtures, x, 2.84, z + 0.15, 3.15, 0xff9a38, 0.66);
        return k.point(fixtures, x, 2.46, z, 13, 5.96, 0xffb361);
    });
    const base = lights.map((l) => l.intensity);
    k.point(house, 0.55, 2.72, -1.68, 8, 5.12, 0xffb057);
    k.point(house, -1, H + 2.4, -1.05, 7, 5.6, 0xffad62);
    k.point(house, -0.55, -H + 2.4, -0.45, 11, 5.9, 0x93c8ad);
    k.point(fixtures, 16.65, 2.67, -0.45, 9, 5.7, 0x78c4ec);
    const dust = new T.BufferGeometry();
    const coords = [];
    for (let i = 0; i < 158; i++) coords.push(17 * k.rand(), 0.35 + 3.3 * k.rand(), 5.8 * k.rand() - 2.9);
    dust.setAttribute('position', new T.Float32BufferAttribute(coords, 3));
    const mote = new T.PointsMaterial({
        color: 0xffd69a,
        size: 1.2,
        sizeAttenuation: false,
        transparent: true,
        opacity: 0.27,
        depthWrite: false,
    });
    const motes = new T.Points(dust, mote);
    fixtures.add(motes);
    return {
        install(model: T.Object3D) {
            for (const [x, z] of locations) {
                const lamp = model.clone();
                lamp.position.set(x, 2.59, z);
                fixtures.add(lamp);
            }
        },
        tick(now: number, reduced: boolean, enabled: boolean) {
            fixtures.visible = enabled;
            if (!enabled) return;
            const t = reduced ? 0 : now * 0.001;
            motes.position.y = 0.12 * Math.sin(t * 0.51);
            motes.position.x = 0.18 * Math.sin(t * 0.37);
            lights.forEach((l, i) => {
                l.intensity = base[i] * (1 + 0.047 * Math.sin(t * 6 + i) + 0.027 * Math.sin(t * 15.3 + i * 4));
            });
        },
        dispose() {
            dust.dispose();
            mote.dispose();
        },
    };
}
