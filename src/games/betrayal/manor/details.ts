import type { Group } from 'three';
import type { BetrayalRoomVisualId } from '../game';
import type { Kit } from './rooms';

// These pieces share the four corner cutaways with the rest of the furniture.
export function detailRoom(
    id: BetrayalRoomVisualId,
    k: Kit,
    p: Group,
    left: Group,
    right: Group,
    near: Group,
    corner: Group,
) {
    const {
        box,
        orb,
        rod,
        ring,
        pipe,
        frame,
        group,
        shade,
        brass,
        iron,
        oak,
        dark,
        red,
        plaster,
        velvet,
        bulb,
        stones,
        gold,
        leaf,
    } = k;
    function chest(q: Group, y = 0) {
        box(q, oak, 0, y + 0.39, 0, 1.58, 0.78, 0.92, 0.06);
        for (const x of [-0.57, 0.57]) box(q, iron, x, y + 0.39, 0, 0.1, 0.8, 0.94);
        box(q, brass, 0, y + 0.49, 0.48, 0.2, 0.24, 0.05);
        shade(q, 0, 0.011, 0, 2.6, 1.8);
    }
    function stove(q: Group) {
        box(q, iron, 0, 0.57, 0, 1.56, 1.14, 1, 0.07);
        frame(q, brass, 0, 0.55, 0.52, 1.23, 0.72, 0.07, 0.06);
        for (let i = -3; i <= 3; i++) box(q, red, i * 0.14, 0.48, 0.52, 0.06, 0.39, 0.04);
        rod(q, iron, [0.58, 1, -0.31], [0.58, 3.7, -0.31], 0.15);
        rod(q, brass, [-0.24, 1.14, 0], [-0.24, 1.62, 0], 0.29, 0.42);
        orb(q, iron, -0.24, 1.64, 0, 0.43, 0.08, 0.43);
        orb(q, brass, -0.24, 1.75, 0, 0.09);
        k.bloom(q, 0, 0.55, 0.68, 1.35);
    }
    function bridge(water: boolean) {
        const surface = k.std(water ? 0x155567 : 0x100f17, water ? 0.19 : 0.95, water ? 0.35 : 0);
        box(p, surface, 0, 0.014, 0, 6.94, 0.02, 5.8);
        for (let i = -8; i <= 8; i++)
            box(p, k.boards[(i + 8) % 6], 0, 0.05, i * 0.4, 1.62, 0.08, 0.376).rotation.y = (i % 3) * 0.018;
        for (const side of [-1, 1]) {
            for (const z of [-2.85, -1.2, 1.2, 2.85]) rod(p, dark, [side * 0.76, 0, z], [side * 0.76, 0.76, z], 0.065);
            for (const z of [-1, 1])
                pipe(
                    p,
                    brass,
                    [
                        [side * 0.76, 0.68, z * 1.2],
                        [side * 0.76, 0.47, z * 2],
                        [side * 0.76, 0.68, z * 2.85],
                    ],
                    0.027,
                );
            if (water)
                for (const r of [0.34, 0.56, 0.82])
                    ring(p, plaster, side * 1.83, 0.028, -side * 0.9, r, 0.013).rotation.x = Math.PI / 2;
        }
    }
    switch (id) {
        case 'primaryBedroom':
            for (const x of [-0.87, 0.87])
                for (const z of [-0.95, 0.95]) {
                    rod(left, dark, [x, 0, z], [x, 2.63, z], 0.064);
                    orb(left, gold, x, 2.7, z, 0.09);
                }
            box(left, velvet, 0, 2.58, 0, 1.89, 0.16, 2.08, 0.06);
            for (const x of [-0.79, 0.79]) box(left, velvet, x, 1.63, -0.77, 0.21, 1.86, 0.48, 0.07);
            chest(corner);
            break;
        case 'guestQuarters':
            chest(near);
            break;
        case 'winterBedroom':
            stove(corner);
            break;
        case 'nursery':
            box(near, oak, 0, 0.39, 0, 1.64, 0.19, 1);
            for (const s of [-1, 1]) {
                box(near, oak, 0, 1, s * 0.46, 1.68, 0.1, 0.09);
                for (let i = -4; i <= 4; i++) rod(near, oak, [i * 0.19, 0.1, s * 0.46], [i * 0.19, 1, s * 0.46], 0.034);
                box(near, plaster, s * 0.76, 0.67, 0, 0.11, 0.84, 1, 0.05);
            }
            orb(near, velvet, 0, 0.51, 0, 0.69, 0.12, 0.45);
            for (let i = 0; i < 5; i++)
                box(corner, i % 2 ? brass : leaf, 0.53, 0.15 + i * 0.29, 0, 0.29, 0.29, 0.29, 0.025).rotation.y = i;
            break;
        case 'kitchen':
            stove(near);
            break;
        case 'larder':
            chest(near);
            chest(near, 0.8);
            break;
        case 'laboratory':
            pipe(
                right,
                brass,
                [
                    [-0.5, 1.48, 0],
                    [-0.5, 2, 0],
                    [0.48, 1.88, 0],
                    [0.5, 1.47, 0],
                ],
                0.037,
            );
            orb(right, brass, 0, 1.83, 0, 0.32, 0.36, 0.32);
            k.bloom(right, 0, 1.54, 0.26, 1.4);
            break;
        case 'operatingTheatre':
            rod(right, iron, [0.8, 0, -0.5], [0.8, 2.7, -0.5], 0.045);
            rod(right, iron, [0.8, 2.7, -0.5], [0, 2.7, 0], 0.045);
            rod(right, plaster, [0, 2.63, 0], [0, 2.36, 0], 0.18, 0.54);
            orb(right, bulb, 0, 2.34, 0, 0.45, 0.07, 0.45);
            k.bloom(right, 0, 2.22, 0, 2);
            break;
        case 'bloodyRoom':
            for (let i = 0; i < 13; i++)
                orb(near, velvet, Math.sin(i) * 0.7, 0.024, i * 0.15 - 0.9, 0.22 + i * 0.017, 0.01, 0.17);
            break;
        case 'specimenRoom':
            for (const x of [-0.66, 0, 0.66]) {
                turnStand(near, x);
                orb(near, plaster, x, 1.28, 0, 0.22, 0.28, 0.2);
                for (const s of [-1, 1]) orb(near, iron, x + s * 0.082, 1.3, 0.176, 0.048);
            }
            break;
        case 'gallery':
            for (const q of [near, corner]) {
                for (const s of [-1, 1]) box(q, dark, s * 0.51, 1.04, 0, 0.07, 2.15, 0.09).rotation.z = s * 0.22;
                k.picture(q, 0, 1.39, 1.48, 1.2);
            }
            break;
        case 'ballroom':
            for (let i = 0; i < 12; i++) {
                const q = group(p, 0, 0.045, 0, (i * Math.PI) / 6);
                box(q, brass, 0, 0, 1.99, 0.23, 0.019, 0.23).rotation.y = 0.785;
            }
            for (const r of [1.8, 2.18]) ring(p, brass, 0, 0.043, 0, r, 0.027).rotation.x = Math.PI / 2;
            break;
        case 'chapel':
            box(right, dark, 0, 2, -0.45, 0.15, 2.32, 0.12);
            box(right, dark, 0, 2.51, -0.45, 1.35, 0.16, 0.12);
            for (const q of [near, corner]) {
                box(q, oak, 0, 0.51, 0, 1.85, 0.16, 0.61);
                box(q, dark, 0, 0.76, -0.3, 1.85, 0.9, 0.12);
            }
            break;
        case 'organRoom':
            box(right, dark, 0, 0.66, 0.28, 2, 1.32, 0.51);
            for (let i = -10; i <= 10; i++) {
                box(right, plaster, i * 0.088, 1.14, 0.65, 0.08, 0.06, 0.4);
                if (i % 3) box(right, iron, i * 0.088 + 0.04, 1.2, 0.54, 0.045, 0.07, 0.21);
            }
            break;
        case 'laundryChute':
            box(left, iron, 0, 1.62, -0.58, 1.62, 3.24, 0.63);
            frame(left, brass, 0, 1.21, -0.22, 1.43, 1, 0.08, 0.11);
            box(left, oak, 0, 0.53, 0.18, 1.42, 0.1, 1.08).rotation.x = 0.42;
            for (let i = 0; i < 5; i++)
                box(corner, i % 2 ? plaster : velvet, 0, 0.1 + i * 0.18, 0, 1.12, 0.19, 0.77, 0.07).rotation.y =
                    i * 0.12;
            break;
        case 'crampedPassageway':
            // Four masonry returns leave only the cross-shaped path between doors.
            for (const q of [left, right, corner, near]) {
                box(q, dark, 0, 1.15, 0, 2.05, 2.3, 1.91);
                box(q, oak, 0, 2.31, 0, 2.12, 0.11, 1.98);
                box(q, stones[0], 0, 2.39, 0, 1.91, 0.08, 1.77);
                for (const s of [-0.93, 0.93]) {
                    box(q, oak, s, 1.15, 0.96, 0.14, 2.3, 0.12);
                    box(q, brass, s, 1.55, 0.96, 0.16, 0.09, 0.14);
                }
            }
            break;
        case 'crawlspace':
            box(left, iron, 0, 0.04, 0, 1.84, 0.09, 1.84);
            for (let i = -4; i <= 4; i++) box(left, brass, i * 0.18, 0.11, 0, 0.045, 0.06, 1.72);
            frame(left, oak, 0, 0.89, -0.86, 1.85, 1.74, 0.12, 0.16);
            break;
        case 'secretStaircase':
            rod(left, brass, [0.8, 0.8, 0.94], [0.8, 2.8, -0.96], 0.05);
            for (let i = 0; i < 10; i++)
                rod(left, oak, [0.8, 0.2 + i * 0.22, 0.94 - i * 0.2], [0.8, 0.8 + i * 0.22, 0.94 - i * 0.2], 0.035);
            break;
        case 'vault':
            chest(near);
            for (let i = 0; i < 6; i++)
                box(near, gold, ((i % 3) - 1) * 0.36, 0.9 + Math.floor(i / 3) * 0.22, 0, 0.34, 0.21, 0.56, 0.036);
            break;
        case 'panicRoom':
            for (let i = 0; i < 4; i++)
                box(left, oak, 0, 0.55 + i * 0.51, 0.86, 1.94, 0.24, 0.09).rotation.z = i % 2 ? 0.14 : -0.12;
            chest(near);
            break;
        case 'soundproofedRoom':
            for (const q of [left, right])
                for (let i = -2; i <= 2; i++)
                    for (let j = 0; j < 7; j++) box(q, velvet, i * 0.39, 0.21 + j * 0.39, 0, 0.39, 0.39, 0.26, 0.08);
            break;
        case 'charredRoom': {
            const ash = k.wood(0x302826);
            const ember = k.glow(0xca5123);
            for (let i = -6; i <= 6; i++) {
                const length = 4 + 2.8 * Math.cos(i * 0.34);
                const plank = group(p, 0, 0.026, i * 0.49, 0.05 * Math.sin(i));
                box(plank, ash, 0, 0, 0, length, 0.045, 0.46);
                if (i % 2) box(plank, ember, Math.sin(i)*1.1, 0.026, 0.21, 0.62, 0.008, 0.02);
            }
            for (const q of [left, near])
                for (let i = -2; i <= 2; i++) {
                    box(q, iron, i * 0.31, 1, 0, 0.18, 2.42, 0.22).rotation.z = i * 0.28;
                    orb(q, red, i * 0.32, 0.09, 0.24, 0.29, 0.085, 0.32);
                }
            k.bloom(left, 0, 0.18, 0.31, 1.65);
            break;
        }
        case 'catacombs':
            for (const q of [left, right]) {
                box(q, stones[3], 0, 1.34, 0, 1.96, 2.68, 0.9);
                for (let i = 0; i < 3; i++) {
                    box(q, iron, 0, 0.49 + i * 0.84, 0.47, 1.64, 0.57, 0.06, 0.025);
                    orb(q, plaster, -0.49, 0.48 + i * 0.84, 0.59, 0.22, 0.23, 0.2);
                    for (const s of [-1, 1]) orb(q, iron, -0.49 + s * 0.08, 0.5 + i * 0.84, 0.78, 0.055);
                    box(q, plaster, 0.25, 0.44 + i * 0.84, 0.59, 0.79, 0.21, 0.28, 0.08);
                }
            }
            break;
        case 'undergroundLake':
            bridge(id === 'undergroundLake');
            break;
        case 'undergroundCavern':
            for (const q of [left, right, near, corner])
                for (let i = -2; i <= 2; i++)
                    rod(
                        q,
                        stones[i + 2],
                        [i * 0.31, 0, 0.3],
                        [i * 0.34, 1.23 + Math.cos(i) * 0.94, 0.28],
                        0.32,
                        0.018,
                        6,
                    );
            break;
    }
    function turnStand(q: Group, x: number) {
        k.turn(q, brass, x, 0, 0, 1.06, 0.12);
        rod(q, dark, [x, 0.98, 0], [x, 1.07, 0], 0.28);
    }
}
