import { exteriorWall, isExterior } from './exterior';
import type { Triptych } from './triptych';
import * as T from 'three';
import type { BetrayalRoomNode } from '../game';
import { ROOM_EDGE_VECTOR } from '../roomMapModel';
import { half, landings, H } from './layout';
import type { Kit } from './rooms';

const templates = new WeakMap<Kit, Map<string, { face: T.Group; cut: T.Group }>>();
export function roomWalls(
    root: T.Group,
    room: BetrayalRoomNode,
    k: Kit,
    connected: Set<string>,
    omitted: string[],
    asset?: Triptych,
) {
    const cache = templates.get(k) ?? new Map<string, { face: T.Group; cut: T.Group }>();
    templates.set(k, cache);
    const stairs = room.id === landings.ground,
        upper = room.id === landings.upper,
        landing = room.id === landings.basement,
        cellar = room.floor === 'basement';
    const entry = room.id === 'entrance-hall',
        hall = room.id === 'hallway';
    const sides: T.Group[] = [];
    const cuts: T.Group[] = [];
    const doors: { pivots: T.Group[]; normal: T.Vector2 }[] = [];
    for (const [index, [edge, v]] of Object.entries(ROOM_EDGE_VECTOR).entries()) {
        if ((stairs && v.x > 0) || (hall && v.x) || (entry && v.x < 0)) continue;
        if (omitted.includes(edge)) continue;
        const side = k.group(root, v.x * half, 0, v.y * half, (-index * Math.PI) / 2);
        sides.push(side);
        const link = room.doorways.find((d) => d.edge === edge && !d.leadsToFloor);
        const doorway = !!link || upper || landing;
        const windowBay = (stairs && v.x < 0) || (entry && v.x > 0 && !link);

        const wood = cellar ? k.iron : k.dark;
        const cut = k.group(root, side.position.x, 0, side.position.z, side.rotation.y);
        cuts.push(cut);
        const operable = !!link?.connectsToRoomId && connected.has(link.connectsToRoomId);
        if (isExterior(room.visualId)) {
            const pivots = exteriorWall(k, room.visualId, side, cut, doorway, operable);
            if (operable) doors.push({ pivots, normal: new T.Vector2(v.x, v.y) });
            continue;
        }
        const style = cellar
            ? 'stone'
            : windowBay
              ? 'window'
              : stairs
                ? 'stairs'
                : room.visualId === 'armory'
                  ? 'armory'
                  : 'wood';
        const original = entry || upper || landing || hall;
        const key =
            (original ? (operable ? 'connected' : 'opening') : '') +
            style +
            (link ? 'door' : doorway ? 'barred' : 'solid');
        if (asset && (stairs || entry || hall)) {
            const body = k.group(side);
            asset(doorway ? 'DoorBay' : windowBay ? 'WestWindow' : 'SolidBay', body);
            for (const sign of [-1, 1]) {
                const width = doorway ? 2.4 : 3.6;
                const x = sign * (half - width / 2);
                k.box(cut, k.dark, x, 0.427, 0, width, 0.854, 0.31);
                k.box(cut, k.oak, x, 0.879, 0, width, 0.054, 0.38);
                if (doorway && !operable) k.box(cut, k.red, sign * 0.59, 0.375, 0, 1.17, 0.75, 0.14);
                k.sconce(body, sign * 1.695, 2.09, 0.24, false);
            }
            if (windowBay) k.moonlight(body, 1.19, 0, 2.45);
            if (doorway) {
                const pivots = [-1, 1].map((sign) => {
                    const hinge = k.group(side, sign * 1.18, 0, 0);
                    asset(sign === -1 ? 'LeafLeft' : 'LeafRight', hinge);
                    return hinge;
                });
                if (operable) doors.push({ pivots, normal: new T.Vector2(v.x, v.y) });
                if (!link) k.box(body, k.iron, 0, 1.63, 0.206, 2.57, 0.139, 0.098);
            }
            k.batch(cut);
            continue;
        }
        const cached = cache.get(key);
        if (cached) {
            for (const child of cached.face.children) side.add(child.clone());
            for (const child of cached.cut.children) cut.add(child.clone());
            if (operable) doors.push({ pivots: side.children.slice(1) as T.Group[], normal: new T.Vector2(v.x, v.y) });
            continue;
        }
        const body = k.group(side);
        // Preserve the wall footprint and reveal the sawn edge without flattening doors or sconces.
        for (const sign of [-1, 1]) {
            const w = doorway ? 2.4 : 3.6;
            const x = sign * (half - w / 2);
            k.box(cut, wood, x, 0.43, 0, w, 0.86, 0.26);
            k.box(cut, k.oak, x, 0.89, 0, w, 0.075, 0.3);
            k.box(cut, k.brass, x, 0.936, 0, w, 0.018, 0.26);
            k.box(body, wood, x, H / 2, -0.244, w, H, 0.06);
            for (const h of [0.13, 1.02, H - 0.12]) k.box(body, k.oak, x, h, -0.29, w, 0.12, 0.09);
            k.frame(k.group(body, x, 2.54, -0.29, Math.PI), k.oak, 0, 0, 0, w - 0.25, 2.46, 0.06, 0.06);
            if (doorway) {
                k.newel(cut, sign * 1.21, 0, 0);
                k.box(cut, k.brass, 0, 0.02, 0, 2.4, 0.04, 0.25);
                k.box(body, k.oak, sign * 1.26, 1.52, -0.23, 0.18, 3.04, 0.21);
            }
        }
        if (doorway) {
            k.box(body, wood, 0, 3.61, -0.25, 2.4, 1.18, 0.07);
            k.box(body, k.oak, 0, 3.06, -0.28, 2.78, 0.15, 0.2);
        }
        k.batch(cut);
        if (doorway) {
            if (original) {
                // A brass-edged red lintel keeps the board's doorway legible from above.
                k.box(body, k.red, 0, H + 0.012, 0, 2.39, 0.069, 0.49);
                for (const s of [-1, 1]) {
                    k.box(body, k.gold, 1.17 * s, H + 0.048, 0, 0.08, 0.05, 0.56);
                    k.box(body, k.brass, 0, H + 0.048, s * 0.239, 2.36, 0.04, 0.035);
                    k.box(body, k.gold, 1.19 * s, 1.55, 0.235, 0.052, 3.1, 0.055);
                    if (!operable) k.box(cut, k.red, 0.59 * s, 0.41, 0, 1.15, 0.79, 0.15);
                    if (!operable) k.box(cut, k.gold, 0.59 * s, 0.82, 0, 1.15, 0.044, 0.17);
                }
            }
            k.wall(body, -half, -1.2, cellar);
            k.wall(body, 1.2, half, cellar);
            k.door(body, true, cellar, true);
            const pivots: T.Group[] = [];
            for (const s of [-1, 1]) {
                const pivot = k.group(side, s * 1.18, 0, 0);
                pivots.push(pivot);
                const x = -s * 0.59;
                k.box(pivot, cellar ? k.dark : k.red, x, 1.49, 0, 1.17, 2.97, 0.11);
                for (const f of [-1, 1]) {
                    const face = k.group(pivot, x, 0, f * 0.065, f === 1 ? 0 : Math.PI);
                    for (const [y, h] of [
                        [0.63, 0.91],
                        [2, 1.57],
                    ]) {
                        k.frame(face, wood, 0, y, 0, 0.98, h, 0.055, 0.068);
                        k.frame(face, k.brass, 0, y, 0.033, 0.82, h - 0.15, 0.019, 0.018);
                    }
                    k.orb(face, k.gold, -s * f * 0.43, 1.28, 0.1, 0.075);
                }
                if (!link) k.box(pivot, k.iron, x, 1.35, 0.16, 1.18, 0.17, 0.12);
                k.batch(pivot);
            }
            if (operable) doors.push({ pivots, normal: new T.Vector2(v.x, v.y) });
        } else k.wall(body, -half, half, cellar);
        for (const s of [-1, 1]) {
            k.sconce(body, s * 1.62, 1.97, 0.1, false);
            if (!cellar && !windowBay && style !== 'armory' && (!stairs || v.x === 0)) k.picture(body, s * 2.56, 2.43, 1.06, 1.54);
        }
        if (windowBay) k.windowBay(body, 0, 1.18, 1, 1.46);
        if (cellar) for (const h of [3.64, 3.94]) k.rod(body, k.iron, [-half, h, 0.19], [half, h, 0.19], 0.082);
        k.batch(body);
        cache.set(key, { face: side.clone(), cut: cut.clone() });
    }
    return {
        sides,
        doors,
        reset() {
            for (const d of doors) for (const p of d.pivots) p.rotation.y = 0;
        },
        approach(x: number, z: number) {
            for (const { pivots, normal: n } of doors) {
                if (Math.abs(x * n.y - z * n.x) > 1.7) continue;
                const amount = Math.min(1, Math.max(0, (2.1 - Math.abs(x * n.x + z * n.y - half)) / 1.45));
                for (const [i, p] of pivots.entries())
                    p.rotation.y = (i ? 1 : -1) * Math.max(Math.abs(p.rotation.y), amount * 1.52);
            }
        },
        clearSight(origin: T.Vector3, dir: T.Vector3) {
            for (const [i, wall] of sides.entries()) {
                if (!wall.visible) continue;
                const nx = wall.position.x / half,
                    nz = wall.position.z / half;
                const projection = nx * dir.x + nz * dir.z;
                if (Math.abs(projection) < 1e-5) continue;
                // Test the near shoulder as well as the centre of a miniature on the landing.
                // Shared walls may belong to the room on either side of the figure.
                const gap = (half - origin.x * nx - origin.z * nz) * Math.sign(projection);
                const t = Math.max(0, gap - 0.44) / Math.abs(projection);
                if (gap < -0.44 || origin.y + t * dir.y > H + 0.28) continue;
                if (Math.abs((origin.x + t * dir.x) * nz - (origin.z + t * dir.z) * nx) > half + 0.25) continue;
                wall.visible = false;
                cuts[i].visible = true;
            }
        },
        cut(x: number, y: number, z: number, full: boolean) {
            for (const [i, wall] of sides.entries()) {
                const facing = (wall.position.x * x + wall.position.z * z) / half;
                // Keep the complete perimeter from overhead. A grazing view cuts only the
                // foreground elevation, leaving its base, door threshold and gold trim.
                wall.visible = full && facing < y * 0.84;
                cuts[i].visible = full && !wall.visible;
            }
        },
    };
}
