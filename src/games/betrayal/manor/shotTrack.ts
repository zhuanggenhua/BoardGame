import { MathUtils, Vector2 } from 'three';
import type { MapScenePoint } from '../../../engine/mapRenderer/types';

type Pose = { x: number; z: number; zoom: number; bearing: number; tilt: number };
export type ManorShot = {
    kind: 'follow' | 'threshold' | 'discovery' | 'duel' | 'check';
    key: string;
    subject: MapScenePoint;
    other?: MapScenePoint;
};

// Use the projected span of the pair, leaving room for the roll / card at screen left.
export function frameShot(shot: ManorShot, home: Pose, width: number, height: number): Pose {
    const { kind, subject: a, other: b = a } = shot;
    if (kind === 'follow') {
        // Preserve the table bearing and the surrounding doors during hand-off.
        const zoom = Math.min(3.65, width / 390, height / 245);
        return { x: a.x, z: a.y - 12, zoom, bearing: home.bearing, tilt: .54 };
    }
    const duel = kind === 'duel', door = kind === 'threshold';
    const dx = b.x - a.x, dz = b.y - a.y;
    const angle = home.bearing;
    const side = dx * Math.cos(angle) - dz * Math.sin(angle);
    const depth = dx * Math.sin(angle) + dz * Math.cos(angle);
    // A small arc reveals the line of fire without crossing the action axis.
    const bearing = angle + (duel ? (side * depth > 0 ? -.24 : .24) : door ? 0 : -.12);
    const tilt = door ? .43 : duel ? .74 : kind === 'discovery' ? .76 : .67;
    const east = Math.cos(bearing), south = Math.sin(bearing);
    const spanX = Math.abs(dx * east - dz * south);
    const spanY = Math.abs(dx * south + dz * east) * Math.cos(tilt);
    const zoom = door
        ? Math.min(3.1, width * .57 / (240 + spanX), height * .68 / (232 + spanY))
        : Math.min(duel ? 6.1 : 4.65, width * .52 / (spanX + (duel ? 115 : 217)),
            height * .76 / (spanY + (duel ? 118 : 197)));
    const sideMargin = door ? 0 : width * (width < 950 ? .078 : .103) / zoom;
    const vertical = ((door ? -.034 : .018) * height / zoom - (door ? 0 : 21) * Math.sin(tilt)) / Math.cos(tilt);
    return {
        x: (a.x + b.x) / 2 - sideMargin * east - vertical * south,
        z: (a.y + b.y) / 2 + sideMargin * south - vertical * east,
        tilt, zoom, bearing,
    };
}

export function createShotTrack(read: () => Pose, write: (pose: Pose) => void) {
    let home: Pose | undefined;
    let current: ManorShot | undefined;
    let frame = 0;
    let size = new Vector2();
    let yielded: string | undefined;
    function stop() {
        if (frame) cancelAnimationFrame(frame);
        frame = 0;
    }
    function move(goal: Pose, ms: number, leaving = false) {
        stop();
        const start = read(), began = performance.now();
        function tick(now: number) {
            const t = MathUtils.clamp((now - began) / ms, 0, 1);
            const f = t * t * (3 - 2 * t);
            const mix = (k: keyof Pose) => MathUtils.lerp(start[k], goal[k], f);
            write(t === 1 ? goal : {
                x: mix('x'), z: mix('z'), tilt: mix('tilt'), bearing: mix('bearing'),
                zoom: Math.exp(MathUtils.lerp(Math.log(start.zoom), Math.log(goal.zoom), f)),
            });
            frame = t < 1 ? requestAnimationFrame(tick) : 0;
            if (!frame && leaving) home = undefined;
        }
        frame = requestAnimationFrame(tick);
    }
    function play(next: ManorShot | undefined, width: number, height: number) {
        if (!width || !height) return;
        if (!next) {
            yielded = undefined;
            if (!current) return;
            current = undefined;
            if (home) move(home, 540, true);
            return;
        }
        if (yielded === next.key) return;
        if (next.key === current?.key && size.x === width && size.y === height) return;
        home ??= read();
        current = next;
        size.set(width, height);
        move(frameShot(next, home, width, height), next.kind === 'duel' ? 320 : next.kind === 'follow' ? 680 : 550);
    }
    function cancel(restore = false) {
        stop();
        if (current) yielded = current.key;
        if (restore && home) write(home);
        current = undefined;
        home = undefined;
    }
    function returnTo(point: MapScenePoint) {
        if (!home) return false;
        if (current) yielded = current.key;
        current = undefined;
        move({ ...home, x: point.x, z: point.y }, 460, true);
        return true;
    }
    return { play, cancel, returnTo, active: () => !!home, resize: (w: number, h: number) => {
        if (current) play(current, w, h);
    } };
}
