import { bareTree } from './exterior';
import { hearth, banquet, dial } from './period';
import { armory } from './armory';
import { detailRoom } from './details';
import type { Group } from 'three';
import type { BetrayalRoomVisualId } from '../game';
import type { Kit } from './rooms';

// Local north follows the tile. Leave a cross-shaped aisle free for doors and tokens.
export function furnish(p: Group, id: BetrayalRoomVisualId, k: Kit) {
    const {
        group,
        box,
        rod,
        ring,
        orb,
        turn,
        frame,
        brass,
        iron,
        oak,
        dark,
        red,
        velvet,
        plaster,
        leaf,
        bulb,
        stones,
        fern,
        barrel,
        consoleTable,
        carpetRun,
        shade,
        rand,
        pick,
    } = k;
    const left = group(p, -2.35, 0, -2.44);
    const right = group(p, 2.37, 0, -2.53);
    const corner = group(p, 2.46, 0, 2.48, Math.PI);
    function table(q: Group, cloth = oak) {
        for (const x of [-0.77, 0.77]) for (const z of [-0.43, 0.43]) turn(q, dark, x, 0, z, 0.91, 0.078);
        box(q, cloth, 0, 0.91, 0, 1.87, 0.12, 1.18, 0.045);
        shade(q, 0, 0.01, 0, 3, 2.35);
    }
    function shelves(q: Group, books: boolean) {
        box(q, dark, 0, 1.44, -0.45, 1.9, 2.88, 0.09);
        for (const s of [-1, 1]) box(q, oak, s * 0.91, 1.44, -0.18, 0.09, 2.88, 0.6);
        for (let i = 0; i <= 5; i++) {
            box(q, oak, 0, 0.15 + i * 0.54, -0.18, 1.98, 0.078, 0.62);
            if (i === 5) break;
            if (books)
                for (let j = 0; j < 13; j++) {
                    const h = 0.26 + rand() * 0.18;
                    box(
                        q,
                        pick([red, leaf, iron, oak, velvet]),
                        -0.78 + j * 0.13,
                        0.19 + i * 0.54 + h / 2,
                        -0.12,
                        0.114,
                        h,
                        0.38,
                    );
                    box(q, brass, -0.78 + j * 0.13, 0.27 + i * 0.54, 0.075, 0.105, 0.025, 0.01);
                }
            else
                for (let j = -2; j <= 2; j++) {
                    const x = j * 0.34,
                        y = 0.2 + i * 0.54;
                    rod(q, pick([leaf, plaster, iron, red]), [x, y, 0], [x, y + 0.29, 0], 0.11, 0.094);
                    rod(q, brass, [x, y + 0.29, 0], [x, y + 0.38, 0], 0.05);
                }
        }
    }
    function bed(q: Group) {
        box(q, dark, 0, 0.35, 0, 1.71, 0.52, 2.06, 0.05);
        box(q, plaster, 0, 0.72, 0, 1.65, 0.23, 2, 0.1);
        box(q, id === 'winterBedroom' ? iron : velvet, 0, 0.83, 0.35, 1.72, 0.22, 1.37, 0.09);
        for (const x of [-0.41, 0.41]) orb(q, plaster, x, 0.91, -0.64, 0.38, 0.13, 0.23);
        box(q, oak, 0, 0.81, -1, 1.78, 1.56, 0.12, 0.045);
        for (const x of [-0.84, 0.84])
            for (const z of [-0.96, 0.96]) turn(q, brass, x, 0.45, z, z < 0 ? 1.32 : 0.64, 0.1);
    }
    function bust(q: Group) {
        for (const y of [0.13, 1.35]) box(q, stones[0], 0, y, 0, 0.97, 0.23, 0.97, 0.05);
        box(q, stones[2], 0, 0.74, 0, 0.71, 1.13, 0.71);
        orb(q, plaster, 0, 1.64, 0, 0.41, 0.32, 0.24);
        orb(q, plaster, 0, 2.08, 0, 0.24, 0.31, 0.25);
    }
    function candles(q: Group, y: number) {
        for (let i = -1; i <= 1; i++) {
            const h = 0.39 + rand() * 0.28;
            rod(q, plaster, [i * 0.25, y, 0], [i * 0.25, y + h, 0], 0.064);
            orb(q, bulb, i * 0.25, y + h, 0, 0.047, 0.119, 0.047);
        }
        k.bloom(q, 0, y + 0.5, 0, 1.65);
    }
    function rubble(q: Group) {
        for (let i = 0; i < 23; i++) {
            const x = rand() - 0.5,
                z = rand() - 0.5;
            const h = (1 - Math.hypot(x, z)) ** 3 * 2;
            box(q, pick(stones), x * 1.6, h / 2, z * 1.6, 0.41, h, 0.43, 0.04).rotation.y = rand() * 3;
        }
    }

    const near = group(p, -2.43, 0, 2.47, Math.PI);
    function chair(q: Group) {
        shade(q, 0, 0.012, 0, 2.1, 2.1);
        for (const x of [-0.48, 0.48]) {
            for (const z of [-0.43, 0.43]) turn(q, dark, x, 0, z, 0.34, 0.082);
            box(q, velvet, x, 0.69, 0, 0.24, 0.47, 1.1, 0.1);
            box(q, oak, x, 0.94, 0, 0.26, 0.09, 1.08, 0.04);
        }
        box(q, velvet, 0, 0.42, 0, 1.14, 0.33, 1.04, 0.09);
        box(q, velvet, 0, 0.99, -0.46, 1.19, 1.31, 0.28, 0.13).rotation.x = -0.1;
        for (const x of [-0.29, 0, 0.29]) for (const y of [0.95, 1.26]) orb(q, brass, x, y, -0.3, 0.03);
    }
    function desk(q: Group) {
        table(q);
        box(q, leaf, 0, 0.981, 0, 1.63, 0.025, 0.91);
        for (const side of [-1, 1]) {
            const page = group(q, side * 0.181, 1.04, 0.12);
            page.rotation.z = side * 0.14;
            box(page, red, 0, 0, 0, 0.37, 0.063, 0.51);
            box(page, plaster, 0, 0.047, 0, 0.344, 0.052, 0.46);
            for (let i = 0; i < 6; i++) box(page, dark, 0, 0.075, 0.055 * i - 0.15, 0.235, 0.005, 0.013);
        }
        turn(q, brass, -0.62, 1, -0.23, 0.52, 0.1);
        rod(q, leaf, [-0.62, 1.44, -0.23], [-0.62, 1.77, -0.23], 0.33, 0.17, 16);
        orb(q, bulb, -0.62, 1.43, -0.23, 0.19, 0.05, 0.19);
        k.bloom(q, -0.62, 1.4, -0.16, 1.52);
        for (let i = 0; i < 3; i++)
            box(q, [iron, red, oak][i], 0.62, 1.05 + i * 0.1, -0.04, 0.38, 0.095, 0.54).rotation.y = i * 0.22;
    }
    function sphere(q: Group, globe: boolean) {
        turn(q, oak, 0, 0, 0, 1, 0.23);
        const axis = group(q, 0, 1.54, 0);
        axis.rotation.z = 0.36;
        ring(axis, brass, 0, 0, 0, 0.72, 0.043);
        rod(axis, brass, [0, -0.87, 0], [0, 0.87, 0], 0.032);
        if (globe) orb(axis, leaf, 0, 0, 0, 0.6);
        else orb(axis, bulb, 0, 0, 0, 0.155);
        for (let i = 0; i < 4; i++) ring(axis, brass, 0, 0, 0, 0.61, 0.016).rotation.y = (i * Math.PI) / 4;
        for (let i = -1; i <= 1; i++)
            ring(axis, k.gold, 0, i * 0.3, 0, i === 0 ? 0.65 : 0.54, 0.026).rotation.x = Math.PI / 2;
    }
    const extra: Group[] = [];
    switch (id) {
        case 'library': {
            const fireplace = group(p, -3.13, 0, 0, Math.PI / 2);
            hearth(fireplace, k);
            extra.push(fireplace);
            chair(group(p, 1.65, 0, -1.39, -0.73));
            shelves(left, true);
            shelves(right, true);
            for (const x of [-0.74, -0.16]) rod(left, oak, [x, 0, 0.83], [x, 2.73, 0.16], 0.049);
            for (let i = 1; i <= 8; i++)
                rod(left, brass, [-0.74, 0.31 * i, 0.83 - 0.076 * i], [-0.16, 0.31 * i, 0.83 - 0.076 * i], 0.035);
            carpetRun(p, 0, 0, 5.24, 3.86);
            chair(near);
            chair(corner);
            for (const q of [near, corner]) q.rotation.y += q === near ? -0.72 : 0.72;
            for (let i = 0; i < 7; i++)
                box(left, plaster, rand() * 1.2, 0.018 + i * 0.005, 0.91 + rand() * 0.74, 0.3, 0.008, 0.37).rotation.y =
                    i * 0.88;
            break;
        }
        case 'study':
            desk(left);
            shelves(right, true);
            sphere(corner, true);
            chair(near);
            carpetRun(p, 0, 0, 3.67, 2.4);
            break;
        case 'primaryBedroom':
        case 'bedroom':
            bed(left);
            consoleTable(right, 0, 0);
            carpetRun(p, 0, 0, 4, 2.6);
            break;
        case 'guestQuarters':
            bed(left);
            left.rotation.y = Math.PI * 0.5;
            right.rotation.y = -0.71;
            chair(right);
            table(corner);
            candles(corner, 0.97);
            for (const r of [1.25, 1.37]) ring(p, brass, 0, 0.04, 0, r, 0.022).rotation.x = Math.PI / 2;
            break;
        case 'winterBedroom':
            bed(near);
            near.rotation.y += 0.15;
            chair(left);
            consoleTable(right, 0, 0);
            carpetRun(p, 0, 0, 4.35, 2.3, -0.26);
            break;
        case 'nursery':
            // Cot and blocks are built by detailRoom. Keep the play mat clear for pawns.
            consoleTable(left, 0, 0);
            shelves(right, true);
            for (let i = 0; i < 6; i++)
                ring(p, [red, brass, leaf, iron, velvet, plaster][i], 0, 0.018, 0, 1.56 - i * 0.135, 0.066).rotation.x = Math.PI / 2;
            orb(corner, red, -0.52, 0.32, 0, 0.32);
            break;
        case 'laboratory':
            shelves(left, false);
            table(right, plaster);
            for (const x of [-0.5, 0, 0.5]) rod(right, leaf, [x, 1, 0], [x, 1.46, 0], 0.17, 0.06);
            desk(near);
            break;
        case 'operatingTheatre':
            right.position.set(1.86, 0, -1.83);
            right.rotation.y = -0.24;
            for (const side of [-1, 1]) {
                box(right, iron, side * 0.73, 0.16, 0, 0.19, 0.15, 1.02, 0.04);
                rod(right, iron, [side * 0.73, 0.2, 0], [side * 0.73, 0.93, 0], 0.105);
                for (const z of [-0.48, 0.48])
                    orb(right, iron, side * 0.73, 0.11, z, 0.09, 0.1, 0.05);
            }
            box(right, iron, 0, 0.93, 0, 2.41, 0.14, 1.06, 0.05);
            box(right, plaster, 0.18, 1.04, 0, 1.94, 0.105, 0.98, 0.05);
            box(right, plaster, -0.99, 1.1, 0, 0.39, 0.12, 0.98, 0.04).rotation.z = -0.26;
            table(left, iron);
            for(let i = 0; i < 5; i++)
                rod(left, plaster, [i * 0.17 - 0.35, 1, -0.25], [i * 0.17 - 0.35, 1, 0.26], 0.025);
            chair(near);
            break;
        case 'specimenRoom': {
            shelves(left, false);
            table(right);
            const rim = group(right, 0, 1.03, 0);
            rim.rotation.x = Math.PI / 2;
            frame(rim, brass, 0, 0, 0, 1.78, 0.98, 0.06, 0.06);
            for (let i = -2; i <= 2; i++) {
                orb(right, leaf, i * 0.32, 1.11, 0, 0.11, 0.055, 0.32);
                orb(right, brass, i * 0.32, 1.14, 0, 0.025, 0.15, 0.025);
            }
            bust(corner);
            break;
        }
        case 'bloodyRoom':
            table(right);
            right.rotation.y = -0.5;
            chair(left);
            left.rotation.z = Math.PI / 2;
            left.position.y = 0.54;
            orb(right, velvet, 0, 0.984, 0.24, 0.55, 0.01, 0.18);
            for (let i=0; i<12; i++)
                orb(p, velvet, 1.95 - i * 0.33, 0.022, -2.42 + i * 0.39, 0.09 + rand() * 0.23, 0.01, 0.12);
            break;
        case 'diningRoom': {
            const dining = group(p, 0, 0, 0, -0.64);
            banquet(dining, k);
            extra.push(dining);
            break;
        }
        case 'kitchen':
        case 'larder':
            table(left, plaster);
            shelves(right, false);
            for (const x of [-0.48, 0.48]) {
                rod(left, brass, [x, 0.97, 0], [x, 1.04, 0], 0.22, 0.29);
                orb(left, red, x, 1.12, 0, 0.12);
            }
            barrel(corner, 0, 0);
            break;
        case 'conservatory': {
            const fronds = [k.std(0x6aa341), k.std(0x2a9361)];
            fronds.forEach(m => m.emissive.copy(m.color).multiplyScalar(0.28));
            for (const q of [left, right, near, corner]) {
                box(q, oak, 0, 0.28, 0, 1.87, 0.56, 1.24, 0.06);
                box(q, dark, 0, 0.565, 0, 1.7, 0.04, 1.1);
                for (const y of [0.12, 0.49]) box(q, brass, 0, y, 0, 1.89, 0.05, 1.26);
                const soil = group(q, 0, 0.39, 0);
                for (const x of [-0.49, 0.49]) fern(soil, x, 0);
                for (let i = 0; i < 13; i++) {
                    const a = i * 2.4 + rand() * 0.52, r = 0.29 + 0.28 * rand();
                    const stem = group(q, Math.sin(a)*r, 0.75 + rand() * (q === near || q === corner ? 0.47 : 0.92), Math.cos(a)*r, a);
                    orb(stem, fronds[i % 2], 0, 0.15, 0, 0.13, 0.41 + rand() * 0.24, 0.066).rotation.x = 0.5 + r;
                }
                if (q === near || q === corner) continue;
                for (let i = -2; i <= 2; i++) {
                    const x = i * 0.41,
                        h = 1.7 + rand() * 0.82;
                    rod(q, leaf, [x, 0.54, 0], [x, h, 0.09], 0.032);
                    for (let j = 0; j < 5; j++)
                        orb(
                            q,
                            i % 2 ? red : plaster,
                            x + 0.103 * Math.cos(j * 1.257),
                            h + 0.103 * Math.sin(j * 1.257),
                            0.09,
                            0.1,
                            0.1,
                            0.068,
                        );
                    orb(q, k.gold, x, h, 0.159, 0.085);
                }
                for (const x of [-0.94, 0.94]) rod(q, iron, [x, 0, -0.62], [x, 2.55, -0.62], 0.047);
                k.pipe(
                    q,
                    iron,
                    [
                        [-0.94, 2.55, -0.62],
                        [0, 3.54, -0.62],
                        [0.94, 2.55, -0.62],
                    ],
                    0.046,
                );
            }
            break;
        }
        case 'graveyard': {
            const marble = k.rock(0xb4c3cb);
            marble.emissive.setHex(0x334559);
            bareTree(near, k);
            k.bloom(near, 0.42, 0.46, 0.27, 3.3, 0x6fcaff, 0.46);
            for (const q of [left, right, corner]) {
                box(q, marble, 0, 0.56, 0, 0.79, 1.12, 0.22, 0.1);
                orb(q, marble, 0, 1.09, 0, 0.396, 0.27, 0.111);
                box(q, iron, 0, 0.88, 0.13, 0.06, 0.56, 0.04);
                box(q, iron, 0, 0.96, 0.13, 0.36, 0.06, 0.04);
                box(q, stones[0], 0, 0.095, 0.39, 0.94, 0.19, 1.41, 0.055);
                box(q, dark, 0, 0.2, 0.57, 0.76, 0.05, 0.88);
                for (const x of [-0.39, 0.39]) {
                    rod(q, brass, [x, 0.19, 0.97], [x, 0.43, 0.97], 0.071);
                    orb(q, bulb, x, 0.47, 0.97, 0.046, 0.089, 0.046);
                }
            }
            break;
        }
        case 'organRoom':
        case 'chapel':
        case 'ritualRoom':
            table(left);
            candles(left, 0.97);
            if (id === 'organRoom')
                for (let i = 0; i < 11; i++)
                    rod(right, brass, [i * 0.17 - 0.85, 0, 0], [i * 0.17 - 0.85, 3.24 - Math.sin(i * 0.31), 0], 0.081);
            else {
                table(right);
                candles(right, 0.97);
            }
            if (id === 'ritualRoom') {
                // Flat inlay follows the tile. The single point faces local south.
                const seal = group(p, 0, 0.018, 0);
                seal.scale.y = 0.16;
                rod(seal, velvet, [0, -0.12, 0], [0, 0, 0], 1.98, 1.98, 48);
                for (const radius of [0.38, 1.73, 1.98])
                    ring(seal, brass, 0, 0.05, 0, radius, 0.033).rotation.x = Math.PI / 2;
                const tips = Array.from({ length: 5 }, (_, i) => {
                    const angle = (i * 4 * Math.PI) / 5;
                    return [1.73 * Math.sin(angle), 0.09, 1.73 * Math.cos(angle)];
                });
                tips.forEach((tip, i) => rod(seal, k.gold, tip, tips[(i + 1) % 5], 0.046));
                for (let i = 0; i < 10; i++) {
                    const angle = ((i + 0.5) * Math.PI) / 5;
                    const x = Math.sin(angle) * 2.22, z = Math.cos(angle) * 2.22;
                    rod(p, brass, [x, 0, z], [x, 0.05, z], 0.11, 0.095);
                    orb(p, bulb, x, 0.093, z, 0.045, 0.073, 0.045);
                }
            }
            else carpetRun(p, 0, 0, 5, 1.82);
            break;
        case 'tower':
        case 'observatory':
            dial(p, k);
            left.position.set(-1.58, 0, -1.48);
            right.position.set(1.56, 0, -1.55);
            corner.position.set(1.5, 0, 1.43);
            for (const x of [-0.65, 0.65]) rod(left, brass, [x, 0, 0.36], [0, 1.36, 0], 0.065);
            rod(left, oak, [0, 0, -0.46], [0, 1.36, 0], 0.08);
            rod(left, brass, [-0.69, 1.06, 0], [0.88, 2.01, 0], 0.11, 0.25);
            rod(left, iron, [0.87, 2, 0], [1.04, 2.11, 0], 0.29);
            if (id === 'observatory') {
                left.position.set(-1.99, 0, -1.81);
                left.scale.setScalar(1.45);
                left.rotation.y = 0.6;
                rod(left, k.gold, [0.57, 1.82, 0], [0.68, 1.89, 0], 0.265);
                rod(left, k.glow(0x84deeb), [1.04, 2.11, 0], [1.06, 2.123, 0], 0.233);
                sphere(right, false);
                desk(corner);
                for (const r of [1.62, 1.76, 2.11]) ring(p, brass, 0, 0.026, 0, r, 0.021).rotation.x = Math.PI / 2;
                for (let i = 0; i < 48; i++) {
                    const spoke = group(p, 0, 0.029, 0, (i * Math.PI) / 24);
                    box(spoke, k.gold, 0, 0, 1.94, 0.033, 0.018, i % 4 === 0 ? 0.31 : 0.13);
                }
            } else k.clock(right, 0);
            break;
        case 'armory':
            return [left, right, near, corner, armory(p, k, left, right, near, corner)];
        case 'gymnasium':
            for (const q of [left, right]) {
                box(q, dark, 0, 0.99, 0, 1.79, 1.96, 0.16);
                for (const x of [-0.53, 0, 0.53]) {
                    rod(q, iron, [x, 0.24, 0.22], [x, 2.47, 0.22], 0.046);
                    for (const y of [0.47, 2.2]) orb(q, iron, x, y, 0.22, 0.19);
                }
            }
            break;
        case 'secretStaircase':
        case 'laundryChute':
        case 'crawlspace':
        case 'crampedPassageway':
            if (id !== 'secretStaircase') {
                if (id === 'laundryChute') barrel(right, 0, 0);
                break;
            }
            for (let i = 0; i < 10; i++) box(left, oak, 0, 0.11 + i * 0.22, 0.94 - i * 0.2, 1.72, 0.22, 0.21);
            barrel(right, 0, 0);
            break;
        case 'gameRoom':
            table(left, leaf);
            for (const z of [-0.58, 0.58]) box(left, oak, 0, 1, z, 1.94, 0.08, 0.07);
            for (let i = 0; i < 8; i++) orb(left, i % 2 ? red : plaster, rand() - 0.5, 1.05, rand() * 0.6 - 0.3, 0.07);
            k.gramophone(right, 0, 0);
            break;
        case 'ballroom':
            k.gramophone(right, 0, 0);
            for (const q of [near, corner, left]) {
                chair(q);
                q.rotation.y += q === corner ? 0.66 : -0.66;
            }
            break;
        case 'salon':
            chair(left);
            chair(near);
            table(corner);
            candles(corner, 0.97);
            k.gramophone(right, 0, 0);
            carpetRun(p, 0, 0, 3.2, 2.7);
            break;
        case 'gallery':
            consoleTable(left, 0, 0);
            candles(left, 0.99);
            chair(right);
            carpetRun(p, 0, 0, 4.6, 3.65);
            break;
        case 'statuaryCorridor':
            for (const q of [left, near, right, corner]) {
                bust(q);
                q.rotation.y = Math.atan2(-q.position.x, -q.position.z);
            }
            carpetRun(p, 0, 0, 6.75, 2.32, Math.PI / 2);
            break;
        case 'furnaceRoom':
        case 'charredRoom':
            if (id === 'charredRoom') {
                rubble(right);
                break;
            }
            box(left, iron, 0, 1, 0, 1.63, 2, 1.25, 0.09);
            box(left, red, 0, 0.86, 0.63, 1.28, 1.13, 0.04);
            rod(left, iron, [0, 2, 0], [0, 4, 0], 0.34);
            candles(left, 0.41);
            k.bloom(left, 0, 0.7, 0.78, 3.4);
            rubble(right);
            break;
        case 'vault':
        case 'panicRoom':
        case 'soundproofedRoom':
            if (id === 'soundproofedRoom') {
                chair(near);
                break;
            }
            box(left, iron, 0, 1.31, 0, 1.89, 2.62, 1.24, 0.07);
            frame(left, brass, 0, 1.31, 0.64, 1.73, 2.36, 0.08, 0.06);
            ring(left, brass, 0, 1.37, 0.76, 0.52, 0.06);
            for (let i = 0; i < 4; i++) box(left, brass, 0, 1.37, 0.76, 1.03, 0.05, 0.06).rotation.z = i * 0.785;
            barrel(right, 0, 0);
            break;
        case 'junkRoom':
            barrel(left, 0, 0);
            barrel(right, 0, 0);
            rubble(corner);
            break;
        case 'catacombs':
        case 'undergroundLake':
        case 'undergroundCavern':
            if (id === 'catacombs') {
                candles(corner, 0);
                break;
            }
            rubble(left);
            rubble(right);
            rubble(corner);

            break;
    }
    detailRoom(id, k, p, left, right, near, corner);
    return [left, right, near, corner, ...extra];
}
