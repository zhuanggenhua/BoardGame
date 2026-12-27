import { patina } from './patina';
import { floorWear } from './nocturne';
import * as T from 'three';
import type { Kit } from './rooms';
import { H, half, stepPoint, grandSteps } from './layout';

// The three panels are 7.2 units each. The woven band occupies 29% of the tile depth.
function runner(q: T.Group, k: Kit, left: number, right: number) {
    const weave = k.paint(
        512,
        256,
        (c, w, h) => {
            c.fillStyle = '#165e60';
            c.fillRect(0, 0, w, h);
            for (let i = -1; i <= 5; i++)
                for (let j = 0; j < 3; j++) {
                    c.save();
                    c.translate(128 * i + (j % 2) * 64, j * 128);
                    c.fillStyle = '#10494d';
                    c.strokeStyle = '#287775';
                    c.lineWidth = 3;
                    c.beginPath();
                    c.moveTo(-58, 0);
                    for (let a = 0; a < 4; a++) {
                        c.bezierCurveTo(-56, -36, -14, -16, 0, -61);
                        c.rotate(Math.PI / 2);
                    }
                    c.closePath();
                    c.fill();
                    c.stroke();
                    for (let a = 0; a < 8; a++) {
                        c.rotate(Math.PI / 4);
                        c.fillStyle = a % 2 ? '#14585c' : '#206e6b';
                        c.beginPath();
                        c.ellipse(0, 20, 6, 18, 0, 0, k.tau);
                        c.fill();
                    }
                    c.strokeStyle = '#6a947d';
                    c.lineWidth = 1.3;
                    for (let n = 0; n < 8; n++) {
                        c.rotate(Math.PI / 4);
                        c.beginPath();
                        c.moveTo(0, 6);
                        c.bezierCurveTo(-19, 26, 18, 31, 4, 39);
                        c.stroke();
                        c.beginPath();
                        c.arc(0, 44, 2, 0, k.tau);
                        c.stroke();
                    }
                    c.restore();
                }
            for (const y of [14, 242]) {
                c.fillStyle = '#112927';
                c.fillRect(0, y - 8, w, 16);
                for (let i = 0; i < 32; i++) {
                    c.fillStyle = '#537366';
                    c.beginPath();
                    c.ellipse(8 + i * 16, y, 6, 3, 0.53, 0, k.tau);
                    c.fill();
                    c.fillStyle = '#a28a60';
                    c.fillRect(i * 16, y - 2, 3, 3);
                }
            }
            for (let i = 0; i < h; i += 3) {
                c.fillStyle = '#03151c24';
                c.fillRect(0, i, w, 1);
            }
            for (const v of [0, 7, 245, 252]) {
                c.fillStyle = '#122e30';
                c.fillRect(0, v, w, 4);
            }
        },
        0.48,
    );
    weave.repeat.x = (right - left) / 4.32;
    const mat = k.std(0xffffff, 0.98, 0, weave);
    mat.setValues(patina(weave, 1.4, 0.84, 0.13));
    k.mesh(q, new T.PlaneGeometry(right - left, 2.16), mat, (left + right) / 2, 0.023, 0).rotation.x = -Math.PI / 2;
    for (const s of [-1, 1]) k.box(q, k.dark, (left + right) / 2, 0.018, 1.085 * s, right - left, 0.028, 0.032);
}

// Profiles are drawn in plan, then given solid risers and a rounded lip.
function slab(q: T.Group, k: Kit, points: number[][], mat: T.Material, y: number, d: number, bevel = 0.009) {
    const path = new T.Shape(points.map(([x, z]) => new T.Vector2(x, -z)));
    const geo = new T.ExtrudeGeometry(path, { depth: d, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2 });
    k.mesh(q, geo, mat, 0, y - d, 0).rotation.x = -Math.PI / 2;
}
const arc = (n: number, fn: (t: number) => number[]) => Array.from({ length: n + 1 }, (_, i) => fn(i / n));
export function grandFlight(q: T.Group, k: Kit, custom = false) {
    runner(q, k, 1.19, half);
    if (custom) {
        k.fern(q, -2.9, -2.75);
        k.fern(q, 2.84, -2.81);
        return;
    }
    const honey = k.wood(0xe59952),
        edge = k.wood(0xc77b40);
    const rise = H / grandSteps;
    for (let i = 0; i < grandSteps; i++) {
        const [front] = stepPoint(true, i / grandSteps),
            [back] = stepPoint(true, (i + 1) / grandSteps);
        const y = (i + 1) * rise,
            w = 1.47 + 0.42 * Math.exp(-i * 0.64);
        const line = arc(22, (t) => {
            const v = 2 * t - 1;
            return [front - (0.036 + 0.26 * Math.exp(-i * 0.55)) * v * v, w * v];
        });
        const outline = [[back - 0.12, -w], ...line, [back - 0.12, w]];
        slab(q, k, outline, k.dark, y - 0.06, rise + 0.025);
        slab(q, k, outline, i % 3 ? honey : edge, y, 0.063, 0.014);
        k.pipe(
            q,
            k.brass,
            line.map(([x, z]) => [x + 0.017, y - 0.041, z]),
            0.016,
            24,
        );
    }
    for (const s of [-1, 1]) {
        const profile = arc(26, (t) => [
            1.03 - 3.01 * t,
            0.4 + (H - 0.4) * t,
            s * (1.48 - 0.14 * Math.sin(Math.PI * t)),
        ]);
        for (const [dy, r, m] of [
            [0.05, 0.08, k.dark],
            [0.89, 0.096, k.dark],
            [0.966, 0.049, k.gold],
        ] as const)
            k.pipe(
                q,
                m,
                profile.map(([x, y, z]) => [x, y + dy, z]),
                r,
                36,
            );
        for (const [i, [x, y, z]] of profile.entries()) {
            if (i % 2) continue;
            k.turn(q, k.iron, x, y - 0.12, z, 1, 0.06);
            k.orb(q, k.brass, x, y + 0.46, z, 0.064);
        }
        for (const [x, y, z] of [profile[0], profile[26]]) {
            k.turn(q, k.oak, x, y - 0.26, z, 1.26, 0.167);
            k.orb(q, k.gold, x, y + 1.09, z, 0.17);
            k.rod(q, k.brass, [x, y + 0.82, z], [x, y + 0.94, z], 0.186, 0.186, 20);
        }
    }
    k.fern(q, -2.9, -2.75);
    k.fern(q, 2.84, -2.81);
}

// Projecting bow entrance, with a fan of three concentric stone steps.
function stoop(q: T.Group, k: Kit) {
    for (let i = 0; i < 3; i++) {
        const start = half - 0.08;
        const line = arc(48, (t) => [
            start + (1.43 - 0.34 * i) * Math.sin(t * Math.PI),
            (2.58 - 0.48 * i) * Math.cos(t * Math.PI),
        ]);
        slab(q, k, line, k.stones[i], -0.39 + 0.13 * i, 0.15);
        for (let j = 0; j < 48; j += 4) {
            const [x, z] = line[j];
            k.rod(q, k.iron, [start, -0.379 + 0.13 * i, 0], [x, -0.379 + 0.13 * i, z], 0.011);
        }
    }
    const mat = k.paint(
        128,
        256,
        (c, w, h) => {
            c.fillStyle = '#102d2c';
            c.fillRect(0, 0, w, h);
            c.strokeStyle = '#6e8767';
            c.lineWidth = 2;
            for (let i = 0; i <= 4; i++)
                for (let j = 0; j <= 6; j++) {
                    c.beginPath();
                    for (let a = 0; a < 7; a++)
                        c.lineTo(
                            32 * i + 21 * Math.cos((a * Math.PI) / 3),
                            42 * j + (i % 2) * 21 + 23 * Math.sin((a * Math.PI) / 3),
                        );
                    c.stroke();
                }
        },
        0.35,
    );
    k.mesh(q, new T.PlaneGeometry(1.15, 2.53), k.std(0xffffff, 0.86, 0, mat), 2.73, 0.036, 0).rotation.x = -Math.PI / 2;
    for (const s of [-1, 1]) {
        const unit = k.group(q, 3.31, 0, s * 1.51, s * 0.3);
        k.box(unit, k.dark, 0, 1.78, 0, 0.26, 3.56, 0.63);
        k.frame(k.group(unit, -0.145, 0, 0, -Math.PI / 2), k.brass, 0, 1.73, 0, 0.55, 3.21, 0.04, 0.03);
        k.box(unit, k.gold, 0, 3.56, 0, 0.29, 0.06, 0.69);
    }
}
function readingDesk(q: T.Group, k: Kit) {
    const desk = k.group(q, 2.24, 0, -2.63, -0.14);
    for (const x of [-0.72, 0.72]) for (const z of [-0.39, 0.39]) k.turn(desk, k.dark, x, 0, z, 0.86, 0.07);
    k.box(desk, k.dark, 0, 0.86, 0, 1.7, 0.17, 1.06, 0.046);
    k.box(desk, k.oak, 0, 0.96, 0, 1.62, 0.054, 0.98, 0.018);
    const book = k.group(desk, 0.12, 1.017, 0, -0.09);
    k.box(book, k.velvet, 0, 0, 0, 1.09, 0.054, 0.81, 0.018);
    for (const s of [-1, 1]) {
        const leaf = k.group(book, s * 0.247, 0.069, 0);
        leaf.rotation.z = s * 0.12;
        k.box(leaf, k.plaster, 0, 0, 0, 0.484, 0.086, 0.738, 0.016);
        for (let i = 0; i < 10; i++)
            k.box(leaf, k.dark, 0, 0.046, i * 0.055 - 0.25, 0.36 - 0.11 * (i % 4 === 0 ? 1 : 0), 0.005, 0.009);
    }
    k.shade(q, 2.24, 0.02, -2.63, 2.86, 1.9);
}
export function vestibule(q: T.Group, k: Kit, entry: boolean, custom = false) {
    k.floor(q, -half, half, -half, half);
    runner(q, k, -half, entry ? 2.28 : half);
    floorWear(q, k, entry);
    if (!custom) {
        const partition = k.group(q, -half, 0, 0, Math.PI / 2);
        for (const s of [-1, 1]) {
            k.wall(partition, s < 0 ? -half : 1.85, s < 0 ? -1.85 : half);
            k.pillar(q, -half, s * 1.85);
            if (s === 1)
                for (const x of [-0.17, 0.17]) {
                    const path = arc(32, (t) => [
                        x + 0.105 * Math.sin(Math.PI * t),
                        3.25 + 0.68 * Math.sin(t * Math.PI),
                        3.7 * t - 1.85,
                    ]);
                    k.pipe(
                        q,
                        k.oak,
                        path.map(([a, b, c]) => [a - half, b, c]),
                        0.108,
                        32,
                    );
                    k.pipe(
                        q,
                        k.gold,
                        path.map(([a, b, c]) => [a - half, b + 0.089, c]),
                        0.029,
                        32,
                    );
                }
            if (s === 1) k.box(q, k.brass, -half, 0.029, 0, 0.13, 0.02, 3.69);
            k.sconce(partition, s * 2.03, 2, 0.19, false);
        }
    }
    if (entry) {
        stoop(q, k);
        if (!custom) readingDesk(q, k);
        if (!custom) k.gramophone(q, 2.41, 2.7);
        for (const s of [-1, 1]) {
            const stand = k.group(q, -2.84, 0, s * 2.49);
            k.box(stand, k.dark, 0, 0.45, 0, 0.59, 0.9, 0.63, 0.025);
            k.box(stand, k.brass, 0, 0.94, 0, 0.72, 0.087, 0.74);
            k.turn(stand, k.plaster, 0, 0.97, 0, 0.59, 0.17);
            k.orb(stand, k.plaster, 0, 1.65, 0, 0.156, 0.207, 0.16);
        }
    } else {
        if (!custom) {
            const stool = k.group(q, 2.43, 0, -2.52, 0.27);
            for (const x of [-0.29, 0.29]) for (const z of [-0.32, 0.32]) k.turn(stool, k.dark, x, 0, z, 0.56, 0.051);
            k.box(stool, k.oak, 0, 0.55, 0, 0.83, 0.12, 0.89, 0.03);
            k.box(stool, k.plaster, 0, 0.65, 0, 0.76, 0.15, 0.82, 0.069);
        }
        for (let i = 0; i < 4; i++)
            k.box(
                q,
                k.plaster,
                -1.47 + k.rand(),
                0.027 + i * 0.006,
                1.75 + k.rand() * 0.71,
                0.26,
                0.007,
                0.36,
            ).rotation.y = k.rand() * 3;
    }
}

export function upperGallery(q: T.Group, rails: T.Group, k: Kit) {
    const a = -1.98,
        b = 0.78,
        r = 1.13,
        w = 1.64;
    k.floor(q, -half, a, -half, half);
    k.floor(q, a, half, -half, -w);
    k.floor(q, a, half, w, half);
    k.floor(q, b + r, half, -w, w);
    const path: number[][] = [];
    for (const s of [-1, 1]) {
        const bend = arc(20, (t) => [
            b + r * Math.sin((Math.PI * t) / 2),
            s * (w - r + r * Math.cos((Math.PI * t) / 2)),
        ]);
        slab(q, k, [[b + r, s * w], ...bend], k.boards[2], -0.009, 0.23);
        const points = [...arc(15, (t) => [a + (b - a) * t, s * (w + 0.17 * Math.pow(1 - t, 4))]), ...bend.slice(1)];
        path.push(...(s < 0 ? points : points.reverse()));
        k.newel(rails, a, 0, s * (w + 0.17));
    }
    path.splice(36, 0, ...arc(4, (t) => [b + r, (w - r) * (2 * t - 1)]).slice(1, -1));
    for (const [h, d, m] of [
        [0.04, 0.092, k.dark],
        [0.88, 0.111, k.oak],
        [0.976, 0.056, k.gold],
    ] as const)
        k.pipe(
            rails,
            m,
            path.map(([x, z]) => [x, h, z]),
            d,
            100,
        );
    let prev = [-5, -5];
    for (const [x, z] of path) {
        if (Math.hypot(x - prev[0], z - prev[1]) < 0.155) continue;
        k.turn(rails, k.iron, x, 0, z, 0.88, 0.056);
        k.orb(rails, k.gold, x, 0.55, z, 0.057);
        prev = [x, z];
    }
    const lamp = k.group(q, 2.8, 0, -2.78);
    k.box(lamp, k.dark, 0, 0.46, 0, 0.56, 0.92, 0.54, 0.03);
    k.turn(lamp, k.brass, 0, 0.91, 0, 0.61, 0.11);
    k.rod(lamp, k.bulb, [0, 1.48, 0], [0, 1.96, 0], 0.32, 0.15, 8);
    k.bloom(lamp, 0, 1.6, 0, 1.28);
}

export function cellarLanding(q: T.Group, k: Kit) {
    k.box(q, k.iron, 0, -0.19, 0, 7.2, 0.28, 7.2);
    const stone = [0x978367, 0xb29a79, 0xb29a83, 0x978777, 0xa08e74].map(k.rock);
    for (let row = 0; row < 10; row++) {
        for (let j = 0; j < 10 + (row % 2); j++) {
            const left = Math.max(0, j - (row % 2) * 0.5),
                right = Math.min(10, j + 1 - (row % 2) * 0.5);
            k.box(
                q,
                k.pick(stone),
                (left + right) * 0.36 - half,
                -0.048,
                row * 0.72 - 3.24,
                (right - left) * 0.72 - 0.014,
                0.095,
                0.708,
                0.017,
            );
        }
    }
    const vat = k.group(q, -2.31, 0, -2.32);
    k.rod(vat, k.iron, [0, 0.01, 0], [0, 0.67, 0], 0.54, 0.695, 32);
    k.ring(vat, k.brass, 0, 0.68, 0, 0.69, 0.044).rotation.x = Math.PI / 2;
    for (let i = 0; i < 20; i++) {
        const theta = i * 2.4,
            d = 0.52 * Math.sqrt(i / 20);
        k.box(
            vat,
            k.pick(stone),
            Math.sin(theta) * d,
            0.69 + k.rand() * 0.15,
            Math.cos(theta) * d,
            0.21,
            0.19,
            0.27,
            0.031,
        ).rotation.set(i, 2 * i, i / 3);
    }
    for (let i = 0; i < 7; i++)
        k.box(q, k.pick(stone), -2.72 + k.rand(), 0.058, -1.44 + k.rand() * 0.46, 0.24, 0.134, 0.22, 0.02).rotation.y =
            i;
    k.shade(q, -2.31, 0.023, -2.32, 2.42, 2.32);
    const bench = k.group(q, 1.95, 0, -2.11, 0.12);
    for (const x of [-0.51, 0.51]) for (const z of [-0.76, 0.76]) k.box(bench, k.dark, x, 0.5, z, 0.09, 1, 0.09);
    k.box(bench, k.oak, 0, 1, 0, 1.26, 0.12, 1.84);
    const cloth = new T.PlaneGeometry(2.58, 3.08, 42, 46),
        pos = cloth.attributes.position;
    for (let i = 0; i < pos.count; i++) {
        const u = pos.getX(i),
            v = pos.getY(i),
            fall = Math.hypot(Math.max(0, Math.abs(u) - 0.61), Math.max(0, Math.abs(v) - 0.91));
        const wave = 0.13 * fall * Math.sin(15 * u + 12 * v);
        pos.setXYZ(
            i,
            Math.tanh(u * 1.56) * (0.86 + wave),
            1.11 - fall + 0.027 * Math.sin(7 * u + v),
            -Math.tanh(v * 1.08) * (1.24 + wave),
        );
    }
    cloth.computeVertexNormals();
    const linen = k.rock(0x9e9880);
    linen.side = T.DoubleSide;
    k.mesh(bench, cloth, linen);
    k.shade(q, 1.95, 0.023, -2.11, 2.86, 3.16);
}
