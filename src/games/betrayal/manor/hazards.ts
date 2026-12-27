import * as T from 'three';
import type { Kit } from './rooms';

// The doors and bridge use tile-local axes. Rotate the whole assembly once at placement.
export function ravine(q: T.Group, k: Kit) {
    const { box, rod, pipe, orb, boards, floor, stones, iron, dark, brass } = k;
    const rope = k.std(0x936743, 0.96);
    const sag = (z: number) => 0.12 * ((z * z) / 6.25 - 1);
    for (const s of [-1, 1]) {
        floor(q, -3.6, 3.6, Math.min(s * 2.45, s * 3.6), Math.max(s * 2.45, s * 3.6), true);
        for (let j = 0; j < 5; j++)
            for (let i = 0; i < 9; i++) {
                const x = (i - 4) * 0.8,
                    h = 0.55 + j * 0.61;
                box(q, stones[(i + j) % 4], x, -h, s * (2.78 + 0.15 * Math.sin(i * 47 + j)), 0.79, 0.6, 0.91, 0.05);
                box(
                    q,
                    stones[(i + 2 * j) % 4],
                    s * (3.45 + 0.1 * Math.cos(i * 7 + j)),
                    -h,
                    x * 0.7,
                    0.58,
                    0.64,
                    0.56,
                    0.04,
                );
            }
        for (const end of [-1, 1]) {
            const x = s * 0.86,
                z = end * 2.59;
            box(q, dark, x, 0.38, z, 0.17, 1.12, 0.18, 0.02);
            for (const y of [0.13, 0.78, 0.92]) box(q, iron, x, y, z, 0.21, 0.067, 0.21, 0.01);
            orb(q, brass, x, 0.98, z, 0.084);
            for (let j = 0; j < 5; j++) k.ring(q, rope, x, 0.57 + j * 0.038, z, 0.14, 0.023).rotation.x = Math.PI / 2;
        }
        for (const y of [-0.1, 0.7])
            pipe(
                q,
                rope,
                Array.from({ length: 13 }, (_, i) => {
                    const z = (i - 6) * 0.433;
                    return [s * 0.86, y + sag(z) * (y > 0 ? 2 : 1), z];
                }),
                0.038,
                32,
            );
        for (let i = -7; i <= 7; i += 2) {
            const z = i * 0.31;
            rod(q, rope, [s * 0.86, sag(z) - 0.13, z], [s * 0.86, 0.72 + sag(z) * 2, z], 0.019);
        }
    }
    for (let i = -8; i <= 8; i++) {
        const z = i * 0.291,
            y = sag(z);
        box(
            q,
            boards[(i + 8) % 6],
            0.05 * Math.sin(i * 4),
            y - 0.047,
            z,
            1.89,
            0.091,
            i === 3 ? 0.129 : 0.246,
            0.012,
        ).rotation.y = Math.sin(i * 37) * 0.054;
        for (const s of [-1, 1]) orb(q, iron, s * 0.78, y, z, 0.035, 0.016, 0.035);
    }
    for (const s of [-1, 1]) box(q, boards[4], 0.07, 0.028, s * 1.46, 1.74, 0.047, 0.14, 0.009).rotation.y = s * 0.69;
    box(q, k.std(0x040711, 1), 0, -3.5, 0, 7.19, 0.12, 5.7);
    k.bloom(q, -2, -1, 0, 4, 0x247db6, 0.27);
}

export function breach(q: T.Group, k: Kit, loose: T.Group = q) {
    const { box, boards, dark, iron, rod } = k;
    for (const s of [-1, 1]) {
        for (const z of [-3.35, -1.67, 1.78, 3.33]) box(q, dark, 0, -0.31, z, 7.18, 0.32, 0.21, 0.015);
        box(q, dark, s * 3.36, -0.32, 0, 0.24, 0.36, 7.16);
        for (let i = 0; i < 30; i++) {
            const z = (i - 14.5) * 0.24;
            const span =
                Math.abs(z) > 2.46
                    ? 3.6
                    : Math.min(3.54, 0.46 + 0.64 * (1 + Math.sin(i * 35 + s)) + 0.24 * z * z + (s > 0 ? 0.68 : 0));
            const x = s * (3.6 - span);
            box(q, boards[(i + 3 + s) % 6], s * (3.6 - span / 2), -0.08, z, span, 0.15, 0.232, 0.008);
            if (span < 3.6)
                for (let j = -1; j <= 1; j++) {
                    const len = 0.13 + 0.37 * Math.cos(i * 31 + j) ** 2;
                    rod(
                        q,
                        boards[4],
                        [x, -0.08, z + j * 0.068],
                        [x - s * len, -0.09 - 0.04 * j, z + j * 0.074],
                        0.072,
                        0.002,
                        4,
                    );
                }
            if (span > 0.4) box(q, iron, s * 3.34, 0.002, z, 0.026, 0.01, 0.027);
        }
        for (let i = 0; i < 3; i++) {
            const beam = box(q, dark, s * (2.52 + i * 0.15), -0.53 - i * 0.26, (i - 1) * 1.23, 2.3, 0.23, 0.18, 0.012);
            beam.rotation.set(0, 0.49 * s, s * 0.39);
        }
    }
    for (let i = -2; i <= 2; i++) {
        const part = k.group(loose, 0, -0.08, i * 0.245);
        box(part, boards[i + 2], 0, 0, 0, 5.1, 0.16, 0.23, 0.01);
        for (const x of [-2.27, 2.27]) box(part, iron, x, 0.083, 0, 0.037, 0.01, 0.037);
    }
    box(q, boards[4], -0.42, -0.13, -1.42, 0.35, 0.18, 2.88, 0.015).rotation.y = 0.32;
    box(q, boards[1], -1.45, -0.28, 1.29, 0.23, 0.15, 2.68, 0.012).rotation.y = -0.57;
    k.sconce(q, 2.38, 2.17, -3.31);
}
