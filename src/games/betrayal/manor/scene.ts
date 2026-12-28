import { isExterior } from './exterior';
import { houseLights } from './houseLights';
import { readTriptych, type Triptych } from './triptych';
import { manorLighting } from './nocturne';
import * as T from 'three';
import type { BetrayalRoomNode } from '../game';
import { ROOM_EDGE_VECTOR, ROOM_TILE_SIZE, resolveRoomCenterPoint } from '../roomMapModel';
import { makeArchitecture } from './architecture';
import { buildRoom } from './rooms';
import {
    H,
    grandSteps,
    half,
    unit,
    storey,
    steps,
    stepPoint,
    landingX,
    landings,
    levels,
    clamp,
    smooth,
    type stairDirection,
    type ManorView,
} from './layout';

type RoomSection = ReturnType<typeof buildRoom> & { turning?: { started: number; angle: number }; key: string; room: BetrayalRoomNode };
export function resources(root: T.Object3D) {
    const assets = new Set<T.Material | T.Texture | T.BufferGeometry>();
    root.traverse((obj) => {
        if (!(obj instanceof T.Mesh || obj instanceof T.Sprite)) return;
        if (obj instanceof T.Mesh) assets.add(obj.geometry);
        const m = obj.material;
        assets.add(m);
        if (m.map) assets.add(m.map);
        for (const tex of [m.bumpMap, m.roughnessMap, m.normalMap, m.metalnessMap, m.aoMap]) if (tex) assets.add(tex);
    });
    return assets;
}

export function createManor(scene: T.Scene, renderer: T.WebGLRenderer) {
    const kit = makeArchitecture(unit);
    const house = new T.Group();
    house.scale.setScalar(unit);
    scene.add(house);
    const sections = new Map<string, RoomSection>();
    let view: ManorView;
    let triptych: Triptych | undefined;
    let tripId: string | undefined, tripStart: number | undefined;
    const frustum = new T.Frustum();
    const projection = new T.Matrix4();
    const roomSphere = new T.Sphere(new T.Vector3(), 7 * unit);
    const direction = new T.Vector3();
    const sight = new T.Ray();
    const moveOffset = new T.Vector3();
    const { sun, sky, ambient } = houseLights(scene, renderer);
    let shadowKey = '';
    const lighting = manorLighting(house, kit);
    const contacts: T.Group[] = [];
    let nextContact = 0;
    function update(next: ManorView) {
        if (next.trip?.id !== tripId) {
            tripId = next.trip?.id;
            tripStart = undefined;
        }
        view = next;
        const rooms = next.rooms.filter((r) => r.state === 'discovered');
        const connected = new Set(rooms.map((r) => r.id));
        const occupied = new Map(rooms.map((room) => [[room.floor, room.x, room.y].join(), room]));
        // Build a shared wall only once. A starting tile owns its perimeter; the lift owns no wall.
        const priority = (room: BetrayalRoomNode) =>
            room.id === next.placement?.id ? 3 : room.visualId === 'mysticElevator'
                ? 0
                : room.startingTile ||
                    room.id === landings[room.floor] ||
                    room.id === 'hallway' ||
                    room.id === 'entrance-hall'
                  ? 2
                  : isExterior(room.visualId) ? 1.5 : 1;
        const origins = new Map(rooms.filter((r) => r.id === landings[r.floor]).map((r) => [r.floor, r]));
        const anchor = origins.get(next.floor);
        if (!anchor) {
            house.visible = false;
            return;
        }
        house.visible = true;
        const center = resolveRoomCenterPoint(anchor, next.layout);
        house.position.set(center.x, -levels[next.floor] * storey, center.y);
        sun.target.position.copy(house.position).x += ROOM_TILE_SIZE;
        sun.position.copy(sun.target.position).add(new T.Vector3(-380, 585, -243));
        const retired = new T.Group();
        for (const [id, section] of sections)
            if (!connected.has(id)) {
                retired.add(section.root);
                sections.delete(id);
            }
        for (const room of rooms) {
            const origin = origins.get(room.floor);
            if (!origin) continue;
            const omitted = Object.entries(ROOM_EDGE_VECTOR)
                .filter(([, v]) => {
                    const other = occupied.get([room.floor, room.x + v.x, room.y + v.y].join());
                    return (
                        other &&
                        (priority(other) > priority(room) ||
                            (priority(other) === priority(room) && (v.x < 0 || v.y < 0)))
                    );
                })
                .map(([edge]) => edge);
            const placement = next.placement?.id === room.id ? next.placement : undefined;
            const key = JSON.stringify([
                placement?.entrance, Boolean(triptych),
                omitted,
                room.floor,
                room.visualId,
                room.orientationTurns,
                room.doorways.map((d) => [d.edge, d.connectsToRoomId && connected.has(d.connectsToRoomId)]),
            ]);
            let section = sections.get(room.id);
            if (!section || section.key !== key) {
                const previous = section?.room.orientationTurns;
                if (section) retired.add(section.root);
                section = { ...buildRoom(room, kit, connected, omitted, triptych), room, key };
                if (placement) {
                    if (!next.reduced && previous !== undefined && previous !== room.orientationTurns) {
                        const turns = (room.orientationTurns - previous + 4) % 4;
                        section.turning = { started: performance.now(), angle: (turns === 3 ? -1 : turns) * Math.PI / 2 };
                    }
                }
                sections.set(room.id, section);
                house.add(section.root);
                shadowKey = '';
            }
            section.room = room;
            section.root.position.set(
                (room.x - origin.x) * 2 * half,
                levels[room.floor] * H,
                (room.y - origin.y) * 2 * half,
            );
        }
        if (retired.children.length) {
            const live = resources(house);
            for (const item of resources(retired)) if (!live.has(item)) item.dispose();
            shadowKey = '';
        }
    }

    function prepare(camera: T.OrthographicCamera, now: number, blocked: boolean) {
        camera.getWorldDirection(direction).negate();
        frustum.setFromProjectionMatrix(
            projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
        );
        const { floor, trip } = view;
        for (const shadow of contacts) shadow.visible = false;
        nextContact = 0;
        lighting.tick(now, view.reduced, sections.has('hallway') && floor !== 'basement');

        moveOffset.setScalar(0);
        let riding = false;
        for (const section of sections.values()) {
            const { room, drive } = section;
            section.root.visible =
                levels[room.floor] <= levels[floor] || (room.id === landings.upper && floor === 'ground');
            const upper = room.floor === 'upper';

            roomSphere.center.copy(section.root.position).multiplyScalar(unit).add(house.position);
            roomSphere.center.y += (H * unit) / 2;
            if (!drive && !frustum.intersectsSphere(roomSphere)) section.root.visible = false;
            if (section.turning) {
                const t = clamp((now - section.turning.started) / 230);
                section.root.rotation.y = section.turning.angle * (1 - smooth(t));
                section.root.position.y = levels[room.floor] * H + Math.sin(t * Math.PI) * .55;
                if (t < 1) riding = true;
                else section.turning = undefined;
            }
            section.walls?.reset();
            const localView = section.turning ? direction.clone().applyQuaternion(section.root.quaternion.clone().invert()) : direction;
            section.cut(localView.x, localView.z, room.floor === floor || !upper, localView.y);
            if (upper && floor === 'ground') section.root.visible = false;
            if (room.id === landings.basement && floor === 'basement') section.cutaway.visible = false;
            for (const blocker of section.blockers) blocker.piece.visible = true;
            if (section.balustrade) section.balustrade.visible = true;
            if (!drive) continue;
            if (trip?.roomId === room.id && !view.reduced && room.floor === floor) {
                if (!blocked) tripStart ??= now;
                const t = tripStart === undefined ? 0 : clamp((now - tripStart) / 1750);
                const travel = smooth(clamp((t - 0.18) / 0.64));
                moveOffset.y = (levels[trip.from] - levels[floor]) * storey * (1 - travel);
                if (trip.from === floor) moveOffset.y = Math.sin(travel * Math.PI) * unit * 0.7;
                drive(moveOffset.y / unit, smooth(clamp((Math.abs(t - 0.5) - 0.32) / 0.18)));
                riding = t < 1 && tripStart !== undefined;
            } else drive(0, 1);
        }
        const key = [
            floor,
            riding,
            direction.y > 0.88,
            direction.z < 0.35,
            direction.x < -0.04,
            direction.x > 0.04,
            direction.z < -0.04,
            direction.z > 0.04,
        ].join();
        if (shadowKey !== key) {
            renderer.shadowMap.needsUpdate = true;
            shadowKey = key;
        }
        return riding;
    }

    function pose(id: string, position: T.Vector3, climbing = false) {
        const section = sections.get(id);
        if (section && section.room.floor === view.floor) {
            section.root.position.y = levels[view.floor] * H + position.y / unit;
        }
        if (view.passengers.includes(id)) position.add(moveOffset);
        if (!id.startsWith('player:') && !id.startsWith('monster:')) return;
        const relative = sight.origin.copy(position).sub(house.position).divideScalar(unit);
        if (!climbing) {
            const upper = Math.abs(relative.y - H) < 0.3;
            if (upper || Math.abs(relative.y) < 0.3)
                position.x = house.position.x + unit * landingX(relative.x, relative.z, upper);
        }
        if (!climbing) {
            if (nextContact === contacts.length) {
                const patch = kit.group(house);
                kit.shade(patch, 0, 0.061, 0, 2.52, 2.52);
                contacts.push(patch);
            }
            const shadow = contacts[nextContact++];
            shadow.visible = true;
            shadow.position.copy(position).sub(house.position).divideScalar(unit);
        }
        sight.direction.copy(direction);
        for (const section of sections.values()) {
            if (!section.root.visible) continue;
            sight.origin.copy(position).sub(house.position).divideScalar(unit).sub(section.root.position);
            if (Math.abs(sight.origin.y) < 1.1) section.walls?.approach(sight.origin.x, sight.origin.z);
            if (Math.abs(sight.origin.y) < 1.2) section.walls?.clearSight(sight.origin, direction);
            sight.origin.y += 0.85;
            for (const { piece, bounds } of section.blockers) {
                if (piece.visible && sight.intersectsBox(bounds)) piece.visible = false;
            }
        }
    }
    function climb(route: NonNullable<ReturnType<typeof stairDirection>>, progress: number, target: T.Vector3) {
        const { up, reverse } = route;

        const t = reverse ? 1 - progress : progress;
        const u = clamp((t - 0.22) / 0.56);
        const [x, , z] = stepPoint(up, u);
        const height = (up ? 1 : -1) * H;
        const count = up ? grandSteps : steps;
        const y = height * (Math.round(u * count) / count - (reverse ? 0 : 1));
        if (up) {
            const start = landingX(0, 0, false),
                end = landingX(0, 0, true);
            const localX =
                t < 0.22
                    ? start + (1.32 - start) * smooth(t / 0.22)
                    : t > 0.78
                      ? -1.98 + (end + 1.98) * smooth((t - 0.78) / 0.22)
                      : x;
            target.set(
                house.position.x + localX * unit,
                y * unit + Math.abs(Math.sin(Math.PI * u * count)) * 2.6,
                house.position.z,
            );
            const top = sections.get(landings.upper);
            if (top) {
                top.root.visible = t > 0.58;
                top.cut(direction.x, direction.z, t > 0.58, direction.y);
            }
            return;
        }
        // Reach the end of each handrail before turning onto the steps.
        const endpoint = reverse ? stepPoint(up, 0) : stepPoint(up, 1);
        const source = reverse ? stepPoint(up, 1) : stepPoint(up, 0);
        const edge = progress < 0.5 ? source : endpoint;
        const approach = clamp(Math.min(progress, 1 - progress) / 0.22);
        const outside = edge[0] + Math.sign(edge[0]) * 0.46;
        if (progress < 0.5) target.set(house.position.x, height * unit * (reverse ? 1 : -1), house.position.z);
        if (t < 0.22) target.x = house.position.x + unit * landingX(0, 0, false);
        const turnX = house.position.x + outside * unit;
        if (approach < 0.5) target.lerp(new T.Vector3(turnX, y * unit, house.position.z), smooth(approach * 2));
        else if (approach < 1)
            target.set(
                turnX + (x - outside) * unit * smooth((approach - 0.5) * 2),
                y * unit,
                house.position.z + z * unit * smooth((approach - 0.5) * 2),
            );
        else target.set(house.position.x + x * unit, y * unit, house.position.z + z * unit);
        target.y += Math.abs(Math.sin(Math.PI * u * steps)) * 2.6;
        if (!up) {
            const ground = sections.get(landings.ground);
            if (ground) ground.root.visible = t < 0.67;
            const cellar = sections.get(landings.basement);
            if (cellar) cellar.cutaway.visible = t < 0.81;
        }
    }
    let lastCut = '';
    function syncShadows() {
        // The light is static. Refresh only when the set of visible meshes changes.
        const hidden: number[] = [];
        for (const { root, balustrade, cutaway, blockers } of sections.values()) {
            if (!root.visible) {
                hidden.push(root.id);
                continue;
            }
            if (balustrade && !balustrade.visible) hidden.push(balustrade.id);
            if (!cutaway.visible) hidden.push(cutaway.id);
            for (const { piece } of blockers) if (!piece.visible) hidden.push(piece.id);
        }
        for (const { walls, root } of sections.values())
            if (walls && root.visible) {
                for (const side of walls.sides) if (!side.visible) hidden.push(side.id);
                for (const door of walls.doors) hidden.push(Math.round(door.pivots[1].rotation.y * 10));
            }
        const cut = hidden.join();
        if (lastCut !== cut) {
            lastCut = cut;
            renderer.shadowMap.needsUpdate = true;
        }
    }
    return {
        installTriptych(asset: T.Object3D) {
            triptych = readTriptych(asset);
            if (view) update(view);
            renderer.shadowMap.needsUpdate = true;
        },
        installLamp: lighting.install,
        syncShadows,
        update,
        prepare,
        pose,
        climb,
        dispose() {
            for (const item of resources(house)) item.dispose();
            lighting.dispose();
            sun.shadow.dispose();
            scene.remove(ambient, house, sun, sun.target, sky);
            sections.clear();
        },
    };
}
