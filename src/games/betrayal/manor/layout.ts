import type { MapSceneSprite } from '../../../engine/mapRenderer/types';
import type { BetrayalRoomNode } from '../game';
import { ROOM_TILE_SIZE, type RoomCanvasLayout } from '../roomMapModel';

export const landings = { ground: 'grand-staircase', upper: 'upper-landing', basement: 'basement-landing' };
export const levels = { upper: 1, ground: 0, basement: -1 };
export const H = 4.2,
    half = 3.6,
    steps = 22;
export const grandSteps = 13;
export function stepPoint(up: boolean, t: number) {
    return up ? [1.32 - 3.3 * t, H * t, 0] : [2.59 - 4.72 * t, -H * t, 2.37];
}
// Compress the landing footprint towards the end of the flight, keeping door centres fixed.
export function landingX(x: number, z: number, upper: boolean) {
    const bias = upper ? -2.64 : 2.13;
    return x + bias * Math.max(0, 1 - Math.abs(x) / half) * Math.max(0, Math.min(1, (3.5 - Math.abs(z)) / 1.52));
}
type Floor = BetrayalRoomNode['floor'];
export interface ManorView {
    tiles?: readonly MapSceneSprite[];
    banishment?: { id: string; target: string };
    originId?: string;
    watchedFigure?: string;
    preparing?: boolean;
    placement?: { id: string; entrance: import('../game').BetrayalRoomEdge };
    rooms: readonly BetrayalRoomNode[];
    floor: Floor;
    layout: RoomCanvasLayout;
    neighbours: ReadonlyMap<string, { sprite: MapSceneSprite; elevation: number }>;
    drops?: ReadonlySet<string>;
    passengers: readonly string[];
    trip?: { id: string; roomId: string; from: Floor };
    stairs: ReadonlyMap<string, NonNullable<ReturnType<typeof stairDirection>>>;
    reduced: boolean;
}
export const unit = ROOM_TILE_SIZE / (2 * half);
export const storey = H * unit;
export const clamp = (t: number) => Math.min(1, Math.max(0, t));
export const smooth = (t: number) => t * t * (3 - 2 * t);

export function stairDirection(from: string, to: string) {
    if (from === landings.ground || to === landings.ground) {
        const end = from === landings.ground ? to : from;
        if (end === landings.upper || end === landings.basement)
            return { up: end === landings.upper, reverse: to === landings.ground };
    }
}

/** Keep the lower floors in the same coordinate space as the active landing. */
export function lowerStoreys(rooms: readonly BetrayalRoomNode[], floor: Floor) {
    const anchor = rooms.find((room) => room.id === landings[floor]);
    if (!anchor) return [];
    return (['ground', 'basement'] as const).flatMap((below) => {
        const depth = levels[floor] - levels[below];
        if (depth <= 0) return [];
        const origin = rooms.find((room) => room.id === landings[below]);
        if (!origin) return [];
        const projected = rooms
            .filter((room) => room.floor === below && room.state === 'discovered')
            .map((room) => ({
                ...room,
                x: room.x - origin.x + anchor.x,
                y: room.y - origin.y + anchor.y,
            }));
        return [{ rooms: projected, elevation: -depth * storey }];
    });
}
