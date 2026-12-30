import { QIDAHEN_RUNTIME_REGION_BY_ID } from '../ui/mapGraph';
import { QIDAHEN_MAP_HEIGHT, QIDAHEN_MAP_WIDTH } from '../ui/mapRegions';
import { getRegularTroopKindForFaction } from './troopStacks';
import { expandSpecialTroopStacksToCompatPieces, inferTroopKindForStack, sortCompatPiecesForSelection, syncPiecesFromRegions } from './troopCompat';
import type {
    QidahenCore,
    QidahenFactionId,
    QidahenMapToken,
    QidahenSpecialTroopStack,
} from './types';

const controlMarkerByFaction: Record<QidahenFactionId, string> = {
    ming: 'qidahen/markers/ming-control-diplomacy-marker-a',
    mongol: 'qidahen/markers/mongol-control-diplomacy-marker-a',
    jin: 'qidahen/markers/jin-control-diplomacy-marker-a',
};

export const diplomacyMarkerImageByFaction: Record<QidahenFactionId, Record<'friendly' | 'vassal', string>> = {
    ming: {
        friendly: 'qidahen/markers/ming-control-diplomacy-marker-b',
        vassal: 'qidahen/markers/ming-control-diplomacy-marker-a',
    },
    mongol: {
        friendly: 'qidahen/markers/mongol-control-diplomacy-marker-b',
        vassal: 'qidahen/markers/mongol-control-diplomacy-marker-a',
    },
    jin: {
        friendly: 'qidahen/markers/jin-control-diplomacy-marker-b',
        vassal: 'qidahen/markers/jin-control-diplomacy-marker-a',
    },
};

const legacyMapTokenBaseIdByRegion: Partial<Record<string, string>> = {
    'city-region-11': 'changbai',
    'city-region-13': 'jianzhou',
    'city-region-14': 'chahar',
    jinzhou: 'jinzhou',
    'song-jin': 'songjin',
};

const mapTokenOffsetByRole = {
    army: { x: -16, y: 10 },
    siegeArmy: { x: -34, y: 36 },
    control: { x: 18, y: -16 },
    diplomacy: { x: -18, y: -16 },
    marker: { x: -18, y: -16 },
} as const;

const clampMapTokenCoordinate = (value: number): number => Math.max(0.02, Math.min(0.98, value));

const getMapTokenPoint = (
    region: Pick<QidahenCore['regions'][number], 'id' | 'x' | 'y'>,
    role: keyof typeof mapTokenOffsetByRole,
) => {
    const definition = QIDAHEN_RUNTIME_REGION_BY_ID.get(region.id);
    const bounds = definition?.markerBounds;
    if (bounds && definition?.mapRole === 'city') {
        return {
            x: clampMapTokenCoordinate((bounds.left - (role === 'control' ? 36 : 32)) / QIDAHEN_MAP_WIDTH),
            y: clampMapTokenCoordinate((role === 'control' ? bounds.top - 12 : bounds.top + bounds.height / 2 + (role === 'siegeArmy' ? 32 : 0)) / QIDAHEN_MAP_HEIGHT),
        };
    }
    if (bounds && definition?.mapRole === 'point') {
        const isArmy = role === 'army' || role === 'siegeArmy';
        return {
            x: clampMapTokenCoordinate((isArmy ? bounds.left + bounds.width / 2 : bounds.left + bounds.width + 16) / QIDAHEN_MAP_WIDTH),
            y: clampMapTokenCoordinate((isArmy ? bounds.top + bounds.height + 16 : bounds.top + 10) / QIDAHEN_MAP_HEIGHT),
        };
    }
    return {
        x: clampMapTokenCoordinate(region.x + mapTokenOffsetByRole[role].x / QIDAHEN_MAP_WIDTH),
        y: clampMapTokenCoordinate(region.y + mapTokenOffsetByRole[role].y / QIDAHEN_MAP_HEIGHT),
    };
};

const getMapArmyTokenOffsets = (
    displayUnitCount: number,
    index: number,
): { x: number; y: number } => {
    const maxColumns = Math.min(3, displayUnitCount);
    const rowCount = Math.ceil(displayUnitCount / maxColumns);
    const horizontalSpacing = 34;
    const verticalSpacing = 34;
    const currentRow = Math.floor(index / maxColumns);
    const currentRowStart = currentRow * maxColumns;
    const currentRowLength = Math.min(maxColumns, displayUnitCount - currentRowStart);
    const currentColumn = index - currentRowStart;
    return {
        x: (currentColumn - (currentRowLength - 1) / 2) * horizontalSpacing,
        y: (currentRow - (rowCount - 1) / 2) * verticalSpacing,
    };
};

const getMapArmyImageSrc = (
    controller: QidahenFactionId | 'neutral',
    representativeStack: QidahenSpecialTroopStack | null,
): string | undefined => {
    if (representativeStack && (representativeStack.id.includes('chuanbing') || representativeStack.label.includes('川兵'))) {
        return 'qidahen/units/ming-chuanbing-unit';
    }

    const troopKind = representativeStack
        ? inferTroopKindForStack(representativeStack)
        : controller === 'neutral'
            ? 'infantry'
            : getRegularTroopKindForFaction(controller);
    const unitFaction = representativeStack?.faction ?? (controller === 'neutral' ? 'neutral' : controller);
    const isMercenary = representativeStack
        ? representativeStack.id.includes('mercenary') || representativeStack.label.includes('雇佣')
        : false;

    if (unitFaction === 'neutral') {
        return troopKind === 'cavalry'
            ? 'qidahen/units/neutral-cavalry-unit'
            : 'qidahen/units/neutral-infantry-unit';
    }

    const unitFamily = isMercenary ? 'mercenary' : 'regular';
    if (troopKind === 'artillery') {
        return `qidahen/units/${unitFaction}-${unitFamily}-artillery-unit`;
    }
    if (troopKind === 'cavalry') {
        return `qidahen/units/${unitFaction}-${unitFamily}-cavalry-unit`;
    }
    return `qidahen/units/${unitFaction}-${unitFamily}-infantry-unit`;
};

const buildMapArmyTokensForRegion = (
    region: QidahenCore['regions'][number],
    baseId: string,
    pieces: QidahenCore['pieces'],
): QidahenCore['mapTokens'] => {
    const selectionOrder = new Map(sortCompatPiecesForSelection(
        expandSpecialTroopStacksToCompatPieces(region.specialTroops),
    ).map((piece, index) => [piece.id, index]));
    const fieldPieces = pieces
        .filter((piece) => piece.regionId === region.id && piece.location === 'field')
        .sort((left, right) => (
            (selectionOrder.get(left.id) ?? Number.MAX_SAFE_INTEGER)
            - (selectionOrder.get(right.id) ?? Number.MAX_SAFE_INTEGER)
            || left.id.localeCompare(right.id, 'en')
        ));
    const representedTroops = Math.max(
        region.troops,
        fieldPieces.length,
    );
    if (representedTroops <= 0) {
        return [];
    }

    const point = getMapTokenPoint(region, 'army');
    const displayUnits: Array<Pick<QidahenMapToken, 'faction' | 'imageSrc' | 'rotationDeg'> & { tokenId: string }> = [];

    for (const piece of fieldPieces) {
        displayUnits.push({
            tokenId: `${baseId}-army-${piece.id}`,
            faction: piece.faction,
            imageSrc: getMapArmyImageSrc(region.controller, {
                id: piece.sourceStackId,
                label: piece.label,
                faction: piece.faction,
                troopKind: piece.troopKind,
                count: 1,
                level: piece.level,
            }),
            rotationDeg: piece.rotationDeg,
        });
    }

    const fallbackFaction = region.controller === 'neutral' ? 'neutral' : region.controller;
    const fallbackImageSrc = getMapArmyImageSrc(region.controller, null);
    while (displayUnits.length < representedTroops) {
        displayUnits.push({
            tokenId: `${baseId}-army-fallback-${displayUnits.length + 1}`,
            faction: fallbackFaction,
            imageSrc: fallbackImageSrc,
            rotationDeg: 0,
        });
    }

    return displayUnits.map((unit, index) => {
        const { x: xOffset, y: yOffset } = getMapArmyTokenOffsets(displayUnits.length, index);
        return {
            id: unit.tokenId,
            x: clampMapTokenCoordinate(point.x + xOffset / QIDAHEN_MAP_WIDTH),
            y: clampMapTokenCoordinate(point.y + yOffset / QIDAHEN_MAP_HEIGHT),
            type: 'army' as const,
            faction: unit.faction,
            regionId: region.id,
            location: 'field' as const,
            troopIndex: index + 1,
            troopKind: fieldPieces[index]?.troopKind
                ?? (region.controller === 'neutral' ? 'infantry' : getRegularTroopKindForFaction(region.controller)),
            pieceId: fieldPieces[index]?.id,
            imageSrc: unit.imageSrc,
            size: 26,
            rotationDeg: unit.rotationDeg,
        };
    });
};

const buildMapSiegeAttackerTokensForRegion = (
    region: QidahenCore['regions'][number],
    baseId: string,
    pieces: QidahenCore['pieces'],
): QidahenCore['mapTokens'] => {
    if (!region.siegeState || region.siegeState.attackerTroops <= 0) {
        return [];
    }

    const siegePieces = pieces
        .filter((piece) => piece.regionId === region.id && piece.location === 'siege-attacker')
        .sort((left, right) => (
            right.level - left.level
            || (left.troopKind === 'artillery' ? -1 : left.troopKind === 'cavalry' ? 0 : 1)
            - (right.troopKind === 'artillery' ? -1 : right.troopKind === 'cavalry' ? 0 : 1)
            || left.id.localeCompare(right.id, 'en')
        ));
    const representedTroops = Math.max(region.siegeState.attackerTroops, siegePieces.length);
    const point = getMapTokenPoint(region, 'siegeArmy');
    const displayUnits: Array<Pick<QidahenMapToken, 'faction' | 'imageSrc' | 'rotationDeg'> & { tokenId: string }> = [];

    for (const piece of siegePieces) {
        displayUnits.push({
            tokenId: `${baseId}-siege-army-${piece.id}`,
            faction: piece.faction,
            imageSrc: getMapArmyImageSrc(region.siegeState.attackerFactionId, {
                id: piece.sourceStackId,
                label: piece.label,
                faction: piece.faction,
                troopKind: piece.troopKind,
                count: 1,
                level: piece.level,
            }),
            rotationDeg: piece.rotationDeg,
        });
    }

    const fallbackImageSrc = getMapArmyImageSrc(region.siegeState.attackerFactionId, null);
    while (displayUnits.length < representedTroops) {
        displayUnits.push({
            tokenId: `${baseId}-siege-army-fallback-${displayUnits.length + 1}`,
            faction: region.siegeState.attackerFactionId,
            imageSrc: fallbackImageSrc,
            rotationDeg: 0,
        });
    }

    return displayUnits.map((unit, index) => {
        const { x: xOffset, y: yOffset } = getMapArmyTokenOffsets(displayUnits.length, index);
        return {
            id: unit.tokenId,
            x: clampMapTokenCoordinate(point.x + xOffset / QIDAHEN_MAP_WIDTH),
            y: clampMapTokenCoordinate(point.y + yOffset / QIDAHEN_MAP_HEIGHT),
            type: 'army' as const,
            faction: unit.faction,
            regionId: region.id,
            location: 'siege-attacker' as const,
            troopIndex: index + 1,
            troopKind: siegePieces[index]?.troopKind
                ?? getRegularTroopKindForFaction(region.siegeState!.attackerFactionId),
            pieceId: siegePieces[index]?.id,
            imageSrc: unit.imageSrc,
            size: 26,
            rotationDeg: unit.rotationDeg,
        };
    });
};

export const syncQidahenMapTokensFromRegions = (
    regions: QidahenCore['regions'],
    pieces: QidahenCore['pieces'] = syncPiecesFromRegions(regions),
): QidahenCore['mapTokens'] => (
    regions
        .filter((region) => !region.isLogicalRegion)
        .flatMap((region) => {
            const baseId = legacyMapTokenBaseIdByRegion[region.id] ?? region.id;
            const nextTokens: QidahenCore['mapTokens'] = [];

            nextTokens.push(...buildMapArmyTokensForRegion(region, baseId, pieces));
            nextTokens.push(...buildMapSiegeAttackerTokensForRegion(region, baseId, pieces));

            if (region.cityState && !region.siegeState && region.cityState.troops > 0) {
                const cityPieces = pieces
                    .filter((piece) => piece.regionId === region.id && piece.location === 'city')
                    .sort((left, right) => right.level - left.level || left.id.localeCompare(right.id, 'en'));
                const point = getMapTokenPoint(region, 'siegeArmy');
                const representedTroops = Math.max(region.cityState.troops, cityPieces.length);
                for (let index = 0; index < representedTroops; index += 1) {
                    const piece = cityPieces[index];
                    const { x: xOffset, y: yOffset } = getMapArmyTokenOffsets(representedTroops, index);
                    nextTokens.push({
                        id: `${baseId}-city-army-${piece?.id ?? `fallback-${index + 1}`}`,
                        x: clampMapTokenCoordinate(point.x + xOffset / QIDAHEN_MAP_WIDTH),
                        y: clampMapTokenCoordinate(point.y + yOffset / QIDAHEN_MAP_HEIGHT),
                        type: 'army',
                        faction: piece?.faction ?? region.controller,
                        regionId: region.id,
                        location: 'city',
                        troopIndex: index + 1,
                        troopKind: piece?.troopKind ?? (region.controller === 'neutral'
                            ? 'infantry'
                            : getRegularTroopKindForFaction(region.controller)),
                        pieceId: piece?.id,
                        imageSrc: getMapArmyImageSrc(region.controller, piece ? {
                            id: piece.sourceStackId,
                            label: piece.label,
                            faction: piece.faction,
                            troopKind: piece.troopKind,
                            count: 1,
                            level: piece.level,
                        } : null),
                        size: 26,
                        rotationDeg: piece?.rotationDeg ?? 0,
                    });
                }
            }

            if (region.controller !== 'neutral') {
                const point = getMapTokenPoint(region, 'control');
                nextTokens.push({
                    id: `${baseId}-control`,
                    x: point.x,
                    y: point.y,
                    type: 'control',
                    regionId: region.id,
                    faction: region.controller,
                    imageSrc: controlMarkerByFaction[region.controller],
                    size: 29,
                });
            }

            if (region.diplomacyMarkerFaction != null && region.diplomacyMarkerSide != null) {
                const point = getMapTokenPoint(region, 'diplomacy');
                nextTokens.push({
                    id: `diplomacy-marker-${region.id}`,
                    x: point.x,
                    y: point.y,
                    type: 'control',
                    regionId: region.id,
                    faction: region.diplomacyMarkerFaction,
                    imageSrc: diplomacyMarkerImageByFaction[region.diplomacyMarkerFaction][region.diplomacyMarkerSide],
                    size: 27,
                });
            }

            let visibleMarkerIndex = 0;
            for (const marker of region.eventMarkers) {
                if (!marker.imageSrc && !marker.mapLabel) {
                    continue;
                }
                const point = getMapTokenPoint(region, 'marker');
                nextTokens.push({
                    id: marker.id,
                    x: clampMapTokenCoordinate(point.x + (visibleMarkerIndex * 14) / QIDAHEN_MAP_WIDTH),
                    y: clampMapTokenCoordinate(point.y + (visibleMarkerIndex * 14) / QIDAHEN_MAP_HEIGHT),
                    type: 'marker',
                    regionId: region.id,
                    faction: 'neutral',
                    imageSrc: marker.imageSrc,
                    value: marker.imageSrc ? undefined : marker.mapLabel,
                    size: 27,
                });
                visibleMarkerIndex += 1;
            }

            return nextTokens;
        })
);
