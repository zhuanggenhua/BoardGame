import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createShotTrack, frameShot, type ManorShot } from '../manor/shotTrack';

import { Group, Vector3 } from 'three';
import { roomWalls } from '../manor/startRooms';
import { half } from '../manor/layout';
import type { Kit } from '../manor/rooms';
import type { BetrayalRoomNode } from '../game';


const home = { x: 170, z: 120, zoom: 1.39, bearing: .43, tilt: .64 };
const duel: ManorShot = {
    key: 'attack', kind: 'duel', subject: { x: 500, y: 200 }, other: { x: 500, y: 450 },
};
const loot: ManorShot = { key: 'loot', kind: 'discovery', subject: { x: 300, y: 500 } };

it('tracks the acting pawn without rotating the room between turns', () => {
    for (const [width, height] of [[1440, 810], [844, 390]]) {
        const pose = frameShot({ ...loot, kind: 'follow' }, home, width, height);
        expect(pose.bearing).toBe(home.bearing);
        expect(pose.x).toBe(loot.subject.x);
        expect(pose.zoom).toBeGreaterThan(home.zoom);
        expect(pose.zoom * 220).toBeLessThan(height);
    }
});

function setup() {
    let pose = home;
    const track = createShotTrack(() => pose, value => { pose = value; });
    return { track, read: () => pose };
}

describe('洋馆特写', () => {
    let next = 0;
    let frames: Map<number, FrameRequestCallback>;
    beforeEach(() => {
        frames = new Map();
        vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
            frames.set(++next, cb);
            return next;
        });
        vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
    });
    afterEach(() => vi.unstubAllGlobals());
    function advance(ms = 1000) {
        const batch = [...frames.values()];
        frames.clear();
        batch.forEach(cb => cb(performance.now() + ms));
    }

    it('AI 特写中回到自己，平滑恢复原缩放、俯角和朝向', () => {
        const { track, read } = setup();
        track.play({ ...loot, kind: 'follow' }, 1600, 900);
        advance();
        const close = read();
        expect(track.returnTo({x: 42, y: 105})).toBe(true);
        expect(read()).toEqual(close);
        advance(220);
        expect(read().zoom).toBeLessThan(close.zoom);
        expect(read().zoom).toBeGreaterThan(home.zoom);
        advance();
        expect(read()).toEqual({...home, x: 42, z: 105});
    });

    it('放置、翻牌连续取景，保留最初的手动视角', () => {
        const { track, read } = setup();
        track.play({ ...duel, kind: 'threshold', key: 'door' }, 1600, 900);
        advance(150);
        expect(read().x).not.toBe(home.x);
        track.play(loot, 1600, 900);
        advance();
        expect(read().zoom).toBeGreaterThan(home.zoom);
        track.play(loot, 1600, 900);
        expect(frames.size).toBe(0);
        track.play(undefined, 1600, 900);
        advance();
        expect(read()).toEqual(home);
        expect(track.active()).toBe(false);
    });
    it('玩家接管时取消运动，重复传入同一事件不会重新抢镜头', () => {
        const { track, read } = setup();
        track.play(duel, 1280, 720);
        advance(150);
        const stopped = read();
        track.cancel();
        track.play(duel, 1280, 720);
        advance();
        track.play(undefined, 1280, 720);
        advance();
        expect(read()).toEqual(stopped);
        expect(frames.size).toBe(0);
    });
    it.each([[1600, 900], [936, 432], [1280, 600]])('双人构图避开左侧掷骰区域 %i × %i', (w, h) => {
        for (const other of [{ x: 0, y: 50 }, { x: 520, y: 230 }, { x: 500, y: 680 }]) {
            const p = frameShot({ ...duel, other }, home, w, h);
            for (const point of [duel.subject, other]) {
                const x = point.x - p.x, z = point.y - p.z;
                const u = .5 + (x * Math.cos(p.bearing) - z * Math.sin(p.bearing)) * p.zoom / w;
                const v = .5 + ((x * Math.sin(p.bearing) + z * Math.cos(p.bearing)) * Math.cos(p.tilt)
                    - 21 * Math.sin(p.tilt)) * p.zoom / h;
                expect(u).toBeGreaterThan(.30);
                expect(u).toBeLessThan(.89);
                expect(v).toBeGreaterThan(.10);
                expect(v).toBeLessThan(.91);
            }
        }
    });
    it('改变尺寸重新构图，离场途中再进入保留初始构图', () => {
        const { track, read } = setup();
        track.play(loot, 1600, 900);
        advance();
        const close = read().zoom;
        track.resize(915, 412);
        advance();
        expect(read().zoom).toBeLessThan(close);
        track.play(undefined, 915, 412);
        advance(100);
        track.play(duel, 915, 412);
        advance();
        track.cancel(true);
        expect(read()).toEqual(home);
        expect(frames.size).toBe(0);
    });
});

// Exercise the same wall groups as the renderer; omit decorative geometry.
function wallKit() {
    return {
        group(parent: Group, x = 0, y = 0, z = 0) {
            const group = new Group();
            group.position.set(x, y, z);
            parent.add(group);
            return group;
        },
        frame() {}, box() {}, batch() {}, wall() {}, sconce() {}, picture() {},
        stones: [], rod() {}, orb() {}, std: () => ({ setValues() {} }),
    } as unknown as Kit;
}

it.each(['graveyard', 'conservatory', 'observatory'])('%s 只打开旋转后已连接的门，且不重复建共用边', visualId => {
    const room = {
        id: 'tile', floor: 'ground', visualId, orientationTurns: 1,
        doorways: [{ edge: 'east', connectsToRoomId: 'next' }, { edge: 'south' }],
    } as unknown as BetrayalRoomNode;
    const walls = roomWalls(new Group(), room, wallKit(), new Set(['next']), ['west']);
    expect(walls.sides.map(s => s.position.x)).not.toContain(-half);
    expect(walls.doors).toHaveLength(1);
    const { pivots, normal } = walls.doors[0];
    expect(normal.toArray()).toEqual([1, 0]);
    walls.approach(0, half);
    expect(pivots.map(p => p.rotation.y)).toEqual([0, 0]);
    walls.approach(half, 0);
    expect(pivots.map(p => p.rotation.y)).toEqual([-1.52, 1.52]);
    walls.reset();
    expect(pivots.map(p => p.rotation.y)).toEqual([0, 0]);
});

function sharedWall() {
    const kit = wallKit();
    const walls = roomWalls(new Group(), {
        id: 'hallway', floor: 'ground', doorways: [],
    } as unknown as BetrayalRoomNode, kit, new Set(), ['south']);
    const wall = walls.sides.find(side => side.position.z === -half)!;
    return { walls, wall };
}
describe('相邻房间共用的墙', () => {
    it.each([
        ['门厅内', 0, -1, false],
        ['器械库内', -2 * half, 1, false],
        ['器械库向外看', -2 * half, -1, true],
        ['越过墙顶', -2 * half, .3, true],
    ] as const)('%s', (_, z, direction, visible) => {
        const { walls, wall } = sharedWall();
        walls.clearSight(new Vector3(0, 0, z), new Vector3(0, 1, direction).normalize());
        expect(wall.visible).toBe(visible);
    });
});
