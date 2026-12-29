/** Surface descriptions are display data tied to verified room artwork, not floor/material inference. */
export type BetrayalRoomSoundSurface = 'carpet' | 'wood' | 'hard-ground' | 'generic';

const VERIFIED_FIXED_ROOM_SURFACES: Readonly<Record<string, { visualId: string; surface: BetrayalRoomSoundSurface }>> = {
    // start-triple-room: the ground-floor staircase is wooden steps; hallway and entrance hall are carpet.
    'grand-staircase': { visualId: 'startTriple', surface: 'wood' },
    hallway: { visualId: 'startHallway', surface: 'carpet' },
    'entrance-hall': { visualId: 'startTriple', surface: 'carpet' },
    'upper-landing': { visualId: 'upperLanding', surface: 'wood' },
    // Stone/block artwork is represented by the neutral hard-ground sound pool; this does not assert concrete.
    'basement-landing': { visualId: 'basementLanding', surface: 'hard-ground' },
};

const discoverySurfaces: Readonly<Partial<Record<string, BetrayalRoomSoundSurface>>> = {
    ...Object.fromEntries(['ballroom','diningRoom','guestQuarters','bloodyRoom','specimenRoom','nursery',
        'charredRoom','organRoom','soundproofedRoom','gameRoom','gymnasium','crampedPassageway','collapsedRoom',
        'mysticElevator','chasm','undergroundLake','furnaceRoom','vault'].map(id => [id, 'wood' as const])),
    ...Object.fromEntries(['chapel','salon','primaryBedroom','armory','statuaryCorridor','study','gallery',
        'library','winterBedroom','ritualRoom'].map(id => [id, 'carpet' as const])),
    ...Object.fromEntries(['observatory','conservatory','graveyard','kitchen','laboratory','operatingTheatre','tower',
        'laundryChute','larder','undergroundCavern','catacombs','secretStaircase','junkRoom','crawlspace']
        .map(id => [id, 'hard-ground' as const])),
};

/** Unknown or mismatched visuals stay generic; room names never imply a material. */
export function resolveBetrayalRoomSoundSurface(roomId: string, visualId: string): BetrayalRoomSoundSurface {
    const fixedRoom = VERIFIED_FIXED_ROOM_SURFACES[roomId];
    if (fixedRoom) return fixedRoom.visualId === visualId ? fixedRoom.surface : 'generic';
    return discoverySurfaces[visualId] ?? 'generic';
}
