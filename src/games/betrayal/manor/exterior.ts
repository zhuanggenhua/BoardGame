import * as T from 'three';
import type { Kit } from './rooms';
import { half } from './layout';

type Exterior = 'graveyard' | 'conservatory' | 'observatory';
export function isExterior(id: string): id is Exterior {
    return id === 'graveyard' || id === 'conservatory' || id === 'observatory';
}

// Local X runs along the edge. Keep each leaf separate for approach and reset.
export function exteriorWall(k: Kit, id: Exterior, side: T.Group, cut: T.Group, door: boolean, connected: boolean) {
    const { box, rod, group, brass, gold, iron, stones, batch } = k;
    const glass = id === 'conservatory';
    const terrace = id === 'observatory';
    const frame = glass ? k.std(0x39726b, 0.4, 0.32) : terrace ? brass : iron;
    const pane = glass ? k.std(0x9ce5e8, 0.18) : undefined;
    pane?.setValues({ transparent: true, opacity: 0.25, depthWrite: false, emissive: 0x226269 });
    const body = group(side);
    const pivots: T.Group[] = [];
    const width = door ? half - 1.2 : half;
    const height = glass ? 3.25 : terrace ? 1.05 : 1.34;
    for (const s of [-1, 1]) {
        const x = s * (half - width / 2);
        for (const q of [body, cut]) {
            const h = q === cut ? 0.72 : height;
            const base = terrace ? 0.57 : 0.24;
            box(q, stones[3], x, base / 2, 0, width, base, 0.29);
            box(q, frame, x, base, 0, width, 0.075, 0.32);
            box(q, frame, x, h, 0, width, 0.085, 0.14);
            box(q, gold, x, h + 0.05, 0, width, 0.022, 0.11);
            if (pane && q === body) {
                box(q, pane, x, 1.75, 0, width, 3, 0.025);
                for (const y of [1.1, 2.48]) box(q, frame, x, y, 0, width, 0.056, 0.09);
            }
            const count = Math.round(width / (glass ? 0.6 : 0.31));
            for (let i = 0; i < count; i++) {
                const u = s * (half - ((i + 0.5) * width) / count);
                box(q, frame, u, (h + base) / 2, 0, 0.053, h - base, 0.067);
                if (glass && q === body) {
                    for (const d of [-1, 1]) rod(q, brass, [u, 2.49, 0], [u + d * 0.3, h, 0], 0.023);
                } else if (!terrace) rod(q, brass, [u, h, 0], [u, h + 0.22, 0], 0.074, 0.005, 4);
            }
            const post = door ? 1.29 : half - 0.11;
            const top = q === cut ? 0.9 : door && !terrace ? (glass ? height : 2.3) : h + 0.14;
            box(q, glass ? frame : stones[0], post * s, top / 2, 0, 0.26, top, 0.32);
            box(q, brass, post * s, top, 0, 0.36, 0.11, 0.4);
            if (door) {
                k.orb(q, k.bulb, post * s, top + 0.16, 0, 0.115);
                box(q, brass, s * 0.59, 0.023, 0, 1.18, 0.046, 0.32);
                if (q === cut && !connected) box(q, k.red, s * 0.59, 0.37, 0, 1.16, 0.74, 0.15);
            }
        }
        if (!door) continue;
        const pivot = group(side, s * 1.18, 0, 0);
        pivots.push(pivot);
        const mid = -s * 0.59;
        const h = glass ? 2.99 : terrace ? 1.12 : 1.84;
        if (pane) box(pivot, pane, mid, h / 2, 0, 1.15, h, 0.03);
        for (const y of [0.24, h - 0.06]) {
            box(pivot, k.red, mid, y, 0, 1.17, 0.18, 0.15);
            box(pivot, gold, mid, y + 0.105, 0, 1.17, 0.03, 0.17);
        }
        for (let i = 0; i <= 4; i++) {
            const u = -s * (0.04 + i * 0.274);
            if (glass && i % 2) continue;
            const tip = h + (id === 'graveyard' ? 0.32 * Math.sin((i * Math.PI) / 8) : 0);
            box(pivot, frame, u, tip / 2, 0, 0.07, tip, 0.09);
            if (!glass) rod(pivot, gold, [u, tip, 0], [u, tip + 0.22, 0], 0.083, 0.005, 4);
        }
        k.orb(pivot, gold, -s * 1.09, h * 0.55, 0, 0.093);
        batch(pivot);
    }
    if (glass && door) box(body, frame, 0, height, 0, 2.45, 0.13, 0.2);
    batch(body);
    batch(cut);
    return pivots;
}

export function exteriorGround(p: T.Group, id: Exterior, k: Kit) {
    const { box, rock, rod } = k;
    // Emissive texture keeps moonlit detail visible outside the hall lights without extra point lights.
    function moonlit(color: number) {
        const m = rock(color);
        m.emissiveMap = m.map;
        m.emissive.copy(m.color).multiplyScalar(0.66);
        return m;
    }
    if (id === 'observatory') {
        k.floor(p, -half, half, -half, half, true);
        rod(p, moonlit(0x335159), [0, -0.06, 0], [0, 0.012, 0], 2.76, 2.76, 64);
        for (let i = 0; i < 12; i++) {
            const ray = k.group(p, 0, 0, 0, (i * Math.PI) / 6);
            box(ray, k.brass, 0, 0.021, 1.44, 0.032, 0.014, 2.58);
        }
        return;
    }
    const graves = id === 'graveyard';
    const path = (graves ? [0x63869f, 0x839cac, 0x527387] : [0xb69b77, 0x907f6a, 0xadb6a1]).map(moonlit);
    const turf = [moonlit(0x355841), moonlit(0x496649)];
    box(p, rock(graves ? 0x263e43 : 0x365543), 0, -0.16, 0, 7.2, 0.3, 7.2);
    for (let i = 0; i < 12; i++)
        for (let j = 0; j < 12; j++) {
            const x = (i - 5.5) * 0.6,
                z = (j - 5.5) * 0.6;
            const paved = (Math.abs(x) < 1.2 && (!graves || z < 1.2)) || (graves && x > 0 && Math.abs(z) < 1.2);
            const tile = box(
                p,
                paved ? k.pick(path) : k.pick(turf),
                x,
                -0.036,
                z,
                paved ? 0.568 : 0.6,
                0.072,
                paved ? 0.568 : 0.6,
            );
            if (graves && paved) tile.rotation.y = (k.rand() - 0.5) * 0.115;
            if (graves && !paved && (Math.abs(x) === 1.5 || z === 1.5)) {
                for (let n = 0; n < 4; n++) {
                    const r = 0.03 + k.rand() * 0.065;
                    k.orb(
                        p,
                        k.pick(path),
                        x + 0.5 * k.rand() - 0.25,
                        0.018,
                        z + 0.5 * k.rand() - 0.25,
                        r,
                        r * 0.5,
                        r * 0.82,
                    );
                }
            }
            if (!paved && k.rand() < 0.46) {
                for (const d of [-1, 0, 1])
                    rod(p, k.leaf, [x, 0, z], [x + d * 0.12, 0.08 + k.rand() * 0.21, z + 0.08], 0.056, 0, 4);
            }
        }
    if (!graves) return;
    const haze = new T.MeshBasicMaterial({
        map: k.halo,
        transparent: true,
        depthWrite: false,
        color: 0x93dfff,
        opacity: 0.36,
    });
    for (const [x, z] of [
        [-0.85, -1.4],
        [0.84, 1.48],
        [-0.95, 2.18],
    ])
        k.mesh(p, new T.PlaneGeometry(5.1, 2.6), haze, x, 0.17, z).rotation.x = -Math.PI / 2;
}

export function bareTree(p: T.Group, k: Kit) {
    const bark = k.wood(0x493835);
    k.rod(p, bark, [0, 0, 0], [-0.18, 1.24, 0], 0.29, 0.15);
    bark.emissive.setHex(0x251919);
    for (let i = 0; i < 5; i++) {
        const x = Math.cos(i * 1.257),
            z = Math.sin(i * 1.257);
        k.rod(p, bark, [0, 0.38, 0], [x * 0.81, 0.03, z * 0.81], 0.13, 0.028);
        const joint = [x * 0.56, 1.53 + i * 0.23, z * 0.51];
        k.rod(p, bark, [-0.18, 1.22, 0], joint, 0.135, 0.081);
        k.rod(p, bark, joint, [x * 0.94, joint[1] + 0.8, z * 0.86], 0.084, 0.012);
        k.rod(p, bark, joint, [x * 0.93 - z * 0.42, joint[1] + 0.28, z * 0.82 + x * 0.39], 0.07, 0.01);
    }
}
