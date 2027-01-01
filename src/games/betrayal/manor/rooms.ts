import { exteriorGround, isExterior } from './exterior';
import { breach, ravine } from './hazards';
import type { Triptych } from './triptych';
import { ROOM_EDGE_VECTOR } from '../roomMapModel';
import { vestibule, grandFlight, upperGallery, cellarLanding } from './opening';
import { roomWalls } from './startRooms';
import * as T from 'three';
import type { BetrayalRoomNode } from '../game';

import type { makeArchitecture } from './architecture';
import { furnish } from './furniture';
import { H, half, landings, steps } from './layout';
export type Kit = ReturnType<typeof makeArchitecture>;

function stairwell(root: T.Group, kit: Kit, custom: boolean) {
    const { floor, box, dark, brass } = kit;
    floor(root, -half, half, -half, 1.58);
    floor(root, -half, -2.13, 1.58, 3.16);
    floor(root, 2.59, half, 1.58, 3.16);
    floor(root, -half, half, 3.16, half);
    grandFlight(root, kit, custom);
    for (const z of [-half, half]) {
        box(root, dark, 0, 0.07, z, 7.2, 0.14, 0.1);
        box(root, brass, 0, 0.145, z, 7.2, 0.018, 0.11);
    }
}

function lift(root: T.Group, kit: Kit) {
    const { box, rod, group, orb, frame, iron, oak, brass, bulb, gold, dark, batch, bloom } = kit;
    const car = group(root);
    const guides = group(root);
    for (const s of [-1, 1]) {
        box(root, dark, 3.39 * s, -0.17, 0, 0.35, 0.38, 7.15);
        box(root, brass, 3.39 * s, 0.036, 0, 0.32, 0.035, 7.1);
        box(car, dark, 3.07 * s, 0.19, 0, 0.16, 0.38, 6.16);
        box(car, brass, 3.07 * s, 0.4, 0, 0.17, 0.055, 6.18);
    }
    box(root, dark, 0, -0.18, 3.42, 6.5, 0.31, 0.36);
    box(root, brass, 0, -0.022, 3.42, 6.5, 0.02, 0.36);
    box(car, dark, 0, -0.14, 0, 6.55, 0.28, 6.55);
    for (let i = -7; i <= 7; i++) box(car, oak, i * 0.42, -0.025, 0, 0.41, 0.07, 6);
    for (const s of [-1, 1]) {
        for (const z of [-3, 3]) {
            box(guides, iron, 3.37 * s, 0.5, z, 0.19, 1, 0.19);
            box(guides, brass, 3.37 * s, 0.5, z + 0.1, 0.047, 1, 0.015);
            box(car, brass, 3 * s, H / 2, z, 0.1, H, 0.1);
            orb(car, gold, 3 * s, H, z, 0.14);
        }
        for (let j = -8; j <= 8; j++) rod(car, brass, [s * 3, 0, j * 0.34], [s * 3, 2.38, j * 0.34], 0.026);
        for (const y of [0.14, 1.2, 2.4, 4]) box(car, brass, 3 * s, y, 0, 0.11, 0.08, 6);
        box(car, dark, s * 2.85, 2, -3, 0.27, 4, 0.26);
        orb(car, bulb, s * 2.85, 3, -2.8, 0.15);
        bloom(car, s * 2.85, 3, -2.68, 1.8);
    }
    const back = group(car);
    box(back, dark, 0, 2, -3, 6, 4, 0.17);
    for (const x of [-1.9, 0, 1.9]) frame(back, brass, x, 2, -2.87, 1.75, 3.6, 0.05, 0.06);
    car.remove(back);
    batch(car);
    batch(back);
    car.add(back);
    const gates = [-1, 1].map((side) => {
        const panel = group(car, 0, 0, 3);
        for (let i = 0; i < 10; i++) {
            const x = side * (0.04 + i * 0.295);
            rod(panel, brass, [x, 0, 0], [x, 3.42, 0], 0.026);
            for (let k = 0; k < 4; k++)
                for (const sign of [-1, 1]) {
                    const y = 0.11 + k * 0.8;
                    rod(
                        panel,
                        iron,
                        [x, y + (sign > 0 ? 0.8 : 0), 0],
                        [x + side * 0.295, y + (sign < 0 ? 0.8 : 0), 0],
                        0.018,
                    );
                }
        }
        for (const y of [0.1, 1.68, 3.38]) box(panel, gold, side * 1.5, y, 0, 3, 0.065, 0.08);
        batch(panel);
        return { panel, side };
    });
    return {
        back,
        drive(offset: number, open: number) {
            car.position.y = offset;
            guides.position.y = Math.min(0, offset) - 0.33;
            guides.scale.y = H + 0.42 + Math.abs(offset);
            for (const { panel, side } of gates) {
                panel.scale.x = 1 - open * 0.94;
                panel.position.x = side * open * 2.82;
            }
        },
    };
}

export function buildRoom(
    room: BetrayalRoomNode,
    kit: Kit,
    connected: Set<string>,
    omitted: string[],
    asset?: Triptych,
    loose?: T.Group,
) {
    const { group, batch } = kit;
    const root = new T.Group();
    const deck = group(root),
        lip = group(root);
    let furniture: T.Group[] = [];

    const cellar = room.floor === 'basement';
    const hall = room.id === 'hallway',
        entry = room.id === 'entrance-hall';
    const upper = room.id === landings.upper,
        ground = room.id === landings.ground;
    const walls =
        room.visualId === 'mysticElevator' ? undefined : roomWalls(root, room, kit, connected, omitted, asset);
    const balustrade = upper ? group(root) : undefined;
    const cabin = room.visualId === 'mysticElevator';
    const elevator = cabin ? lift(deck, kit) : undefined;
    if (cabin) {
        const edge = room.doorways.find((d) => d.connectsToRoomId)?.edge ?? room.doorways[0]?.edge ?? 'south';
        deck.rotation.y = Math.PI - (Object.keys(ROOM_EDGE_VECTOR).indexOf(edge) * Math.PI) / 2;
    } else if (balustrade) upperGallery(lip, balustrade, kit);
    else if (ground) stairwell(deck, kit, !!asset);
    else if (hall || entry) vestibule(deck, kit, entry, !!asset);
    else if (room.visualId === 'chasm' || room.visualId === 'collapsedRoom') {
        deck.rotation.y = -room.orientationTurns * Math.PI / 2;
        if (room.visualId === 'chasm') ravine(deck, kit);
        else {
            if (loose) loose.rotation.y = deck.rotation.y;
            breach(deck, kit, loose);
        }
    } else {
        const tiles =
            room.visualId === 'kitchen' || room.visualId === 'operatingTheatre' || room.visualId === 'laboratory';
        if (isExterior(room.visualId)) {
            exteriorGround(group(deck, 0, 0, 0, -room.orientationTurns * Math.PI / 2), room.visualId, kit);
        } else if (tiles) {
            kit.box(deck, kit.iron, 0, -0.15, 0, 7.2, 0.26, 7.2);
            for (let x = 0; x < 12; x++)
                for (let z = 0; z < 12; z++) {
                    const light = (x + z) % 2 === 0;
                    const material =
                        room.visualId === 'kitchen'
                            ? light
                                ? kit.plaster
                                : kit.iron
                            : light
                              ? kit.stones[2]
                              : kit.stones[0];
                    kit.box(deck, material, x * 0.6 - 3.3, -0.018, z * 0.6 - 3.3, 0.59, 0.036, 0.59);
                }
        } else if (room.id !== landings.basement)
            kit.floor(
                deck,
                -half,
                half,
                -half,
                half,
                cellar || room.visualId === 'tower',
            );
        if (room.id === landings.basement) {
            // The last six steps remain in the cellar when the higher flight is cut away.
            const split = steps - 6;
            kit.stairs(group(lip, 0, H, 0), false, 0, split);
            kit.stairs(group(deck, 0, H, 0), false, split);
            cellarLanding(deck, kit);
        } else furniture = furnish(group(deck, 0, 0, 0, (-room.orientationTurns * Math.PI) / 2), room.visualId, kit);
    }
    if (!cabin) {
        // Keep tall pieces separate from the floor so only the obstructing piece is cut.
        for (const piece of furniture) {
            piece.removeFromParent();
            batch(piece);
        }
        batch(deck);
        if (asset && ground) asset('GrandFlight', deck);
        if (asset && (hall || entry)) {
            const arch = group(deck, -half, 0, 0, Math.PI / 2);
            asset('Passage', arch);
            furniture.push(arch);
            if (entry) {
                if (!room.markerTokens?.includes('secretPassage')) asset('Escritoire', deck, 2.072, -2.564, -0.1);
                const recordPlayer = group(deck, 2.57, 0, 2.62, 1.28);
                asset('Phonograph', recordPlayer);
                furniture.push(recordPlayer);
            } else if (!room.markerTokens?.includes('secretPassage')) asset('Chair', deck, 2.47, -2.561, -0.247);
        }
        const local = group(root, 0, 0, 0, (-room.orientationTurns * Math.PI) / 2);
        for (const piece of furniture) local.add(piece);
        local.updateWorldMatrix(true, true);
        batch(lip);
        if (balustrade) batch(balustrade);
    }
    return {
        root,
        blockers: furniture.flatMap((piece) => {
            const bounds = new T.Box3().setFromObject(piece);
            return bounds.max.y > 1.7 ? [{ piece, bounds }] : [];
        }),
        walls,
        drive: elevator?.drive,
        cutaway: lip,
        balustrade,
        cut(x: number, z: number, full: boolean, y: number) {
            walls?.cut(x, y, z, full);
            lip.visible = full;
            if (elevator) elevator.back.visible = x * Math.sin(deck.rotation.y) + z * Math.cos(deck.rotation.y) > 0;
        },
    };
}
