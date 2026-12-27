import type { Group } from 'three';
import type { Kit } from './rooms';

export function hearth(q: Group, k: Kit) {
    const { box, orb, rod, iron, stones, brass, red } = k;
    box(q, iron, 0, 0.83, -0.1, 2.04, 1.65, 0.28);
    box(q, stones[4], 0, 0.1, 0.22, 2.55, 0.18, 1.04);
    for (const x of [-0.99, 0.99]) {
        box(q, stones[0], x, 0.93, 0.13, 0.33, 1.55, 0.62);
        for (const y of [0.23, 1.54]) box(q, stones[4], x, y, 0.13, 0.46, 0.16, 0.73);
    }
    box(q, stones[0], 0, 1.71, 0.11, 2.43, 0.23, 0.71);
    box(q, k.dark, 0, 1.89, 0.13, 2.63, 0.14, 0.85, 0.025);
    for (let i = -3; i <= 3; i++) {
        rod(q, red, [i * 0.19, 0.2, 0.19], [i * 0.18, 0.52 + 0.28 * Math.cos(i * 2), 0.16], 0.145, 0.018);
        orb(q, k.bulb, i * 0.19, 0.38, 0.245, 0.078, 0.16 + 0.087 * Math.cos(i * 2), 0.045);
        box(q, iron, i * 0.23, 0.47, 0.46, 0.044, 0.62, 0.041);
    }
    box(q, brass, 0, 0.69, 0.46, 1.67, 0.045, 0.04);
    k.bloom(q, 0, 0.54, 0.63, 2.63);
    k.picture(q, 0, 2.87, 1.52, 1.48);
}

export function banquet(q: Group, k: Kit) {
    const { box, orb, rod, oak, brass, gold, velvet, plaster } = k;
    k.shade(q, 0, 0.016, 0, 5.6, 2.63);
    for (const x of [-1.59, 1.59]) for (const z of [-0.49, 0.49]) k.turn(q, oak, x, 0, z, 0.94, 0.106);
    box(q, oak, 0, 0.93, 0, 4.55, 0.17, 1.68, 0.08);
    box(q, plaster, 0, 1.023, 0, 4.46, 0.036, 1.62);
    box(q, velvet, 0, 1.055, 0, 4.49, 0.02, 0.44);
    for (const sign of [-1, 1]) {
        for (const x of [-1.52, -0.51, 0.51, 1.52]) {
            const z = 0.529 * sign;
            rod(q, brass, [x, 1.05, z], [x, 1.085, z], 0.234, 0.258, 16);
            rod(q, plaster, [x, 1.086, z], [x, 1.1, z], 0.213, 0.224, 16);
            box(q, brass, x + 0.325, 1.07, z, 0.034, 0.034, 0.365);
            orb(q, velvet, x - 0.31, 1.21, z * 0.65, 0.077, 0.103, 0.077);
            box(q, oak, x, 0.28, 1.12 * sign, 0.54, 0.55, 0.47, 0.04);
            box(q, velvet, x, 0.61, 1.12 * sign, 0.62, 0.15, 0.58, 0.045);
            box(q, oak, x, 0.88, 1.4 * sign, 0.62, 1.06, 0.09, 0.036);
        }
        const x = sign * 1.06;
        k.turn(q, gold, x, 1.05, 0, 0.43, 0.065);
        rod(q, plaster, [x, 1.47, 0], [x, 1.84, 0], 0.05);
        orb(q, k.bulb, x, 1.91, 0, 0.047, 0.094, 0.047);
        k.bloom(q, x, 1.91, 0, 1.14);
    }
    for (let i = 0; i < 7; i++) orb(q, i % 2 ? k.red : k.leaf, Math.cos(i) * 0.29, 1.21, Math.sin(i) * 0.16, 0.122);
}

export function dial(q: Group, k: Kit) {
    for (let i = 0; i < 32; i++) {
        const sector = k.group(q, 0, 0, 0, (i * Math.PI) / 16);
        if (i % 8 < 2 || i % 8 > 6) continue;
        k.box(sector, k.dark, 0, 0.47, 3.23, 0.68, 0.94, 0.36);
        k.box(sector, k.brass, 0, 0.98, 3.23, 0.69, 0.07, 0.38);
        k.box(sector, k.oak, 0, 1.07, 3.23, 0.7, 0.11, 0.39);
    }
    for (const r of [2.74, 2.84, 3.04]) k.ring(q, k.gold, 0, 0.027, 0, r, 0.018).rotation.x = Math.PI / 2;
}
