import type { PlayerId } from '../../../engine/types';
import type { ArenaZoneId, MageWarsWallEdgeId } from './ids';
import { ARENA_ZONE_IDS, getMageWarsWallEdgeId } from './ids';
import type { MageWarsArenaObjectState, MageWarsCore, MageWarsPlayerState, MageWarsWallState } from './types';

export function getOpponentId(core: MageWarsCore, playerId: PlayerId): PlayerId {
    return core.playerOrder.find((candidate) => candidate !== playerId) ?? playerId;
}

export function updatePlayer(
    core: MageWarsCore,
    playerId: PlayerId,
    updater: (player: MageWarsPlayerState) => MageWarsPlayerState,
): MageWarsCore {
    const player = core.players[playerId];
    if (!player) return core;

    const nextPlayer = updater(player);
    if (nextPlayer === player) return core;

    return {
        ...core,
        players: {
            ...core.players,
            [playerId]: nextPlayer,
        },
    };
}

export function getArenaZone(core: MageWarsCore, zoneId: ArenaZoneId) {
    return core.arena.find((zone) => zone.id === zoneId);
}

export function getArenaObject(core: MageWarsCore, objectId: string): MageWarsArenaObjectState | undefined {
    return core.objects[objectId];
}

export function isArenaZoneId(value: unknown): value is ArenaZoneId {
    return typeof value === 'string'
        && (Object.values(ARENA_ZONE_IDS) as string[]).includes(value);
}

export function areAdjacentZones(core: MageWarsCore, leftId: ArenaZoneId, rightId: ArenaZoneId): boolean {
    if (leftId === rightId) return false;
    const left = getArenaZone(core, leftId);
    const right = getArenaZone(core, rightId);
    if (!left || !right) return false;
    return Math.abs(left.row - right.row) + Math.abs(left.col - right.col) === 1;
}

export function resolveMageWarsWallEdgeZones(
    core: MageWarsCore,
    edgeId: MageWarsWallEdgeId | undefined,
): [ArenaZoneId, ArenaZoneId] | undefined {
    if (!edgeId) return undefined;
    const [left, right, extra] = edgeId.split('-');
    if (extra !== undefined || !isArenaZoneId(left) || !isArenaZoneId(right)) return undefined;
    if (getMageWarsWallEdgeId(left, right) !== edgeId) return undefined;
    if (!areAdjacentZones(core, left, right)) return undefined;
    return [left, right];
}

/** 两条墙边界只有在几何端点相接时才能延伸。 */
export function areMageWarsWallEdgesConnected(core: MageWarsCore, first: MageWarsWallEdgeId, second: MageWarsWallEdgeId): boolean {
    const endpoints = (edge: MageWarsWallEdgeId): string[] => {
        const zones = resolveMageWarsWallEdgeZones(core, edge);
        if (!zones) return [];
        const left = getArenaZone(core, zones[0])!;
        const right = getArenaZone(core, zones[1])!;
        if (left.row === right.row) {
            const column = Math.max(left.col, right.col);
            return [`${left.row}:${column}`, `${left.row + 1}:${column}`];
        }
        const row = Math.max(left.row, right.row);
        return [`${row}:${left.col}`, `${row}:${left.col + 1}`];
    };
    return first !== second && endpoints(first).some((point) => endpoints(second).includes(point));
}

export function getMageWarsWallForEdge(
    core: MageWarsCore,
    edgeId: MageWarsWallEdgeId,
): MageWarsWallState | undefined {
    return core.walls?.[edgeId];
}

export function getMageWarsWallBetweenZones(
    core: MageWarsCore,
    leftId: ArenaZoneId,
    rightId: ArenaZoneId,
): MageWarsWallState | undefined {
    if (!areAdjacentZones(core, leftId, rightId)) return undefined;
    return getMageWarsWallForEdge(core, getMageWarsWallEdgeId(leftId, rightId));
}

function getZoneAt(core: MageWarsCore, row: number, col: number): ArenaZoneId | undefined {
    return core.arena.find((zone) => zone.row === row && zone.col === col)?.id;
}

export function doesMageWarsWallBlockLineOfSight(
    core: MageWarsCore,
    fromZoneId: ArenaZoneId,
    toZoneId: ArenaZoneId,
): boolean {
    if (fromZoneId === toZoneId) return false;
    const from = getArenaZone(core, fromZoneId);
    const to = getArenaZone(core, toZoneId);
    if (!from || !to) return false;

    return blockedRay(core, from, to);
}

// FAQ 第 7 页，攻击墙体时用边界中点判断视线，射程另算。
export function wallCenterBlocked(core: MageWarsCore, fromId: ArenaZoneId, wall: MageWarsWallState): boolean {
    const from = getArenaZone(core, fromId);
    const [a, b] = wall.zoneIds.map(id => getArenaZone(core, id));
    if (!from || !a || !b) return true;
    return blockedRay(core, from, { row: (a.row + b.row) / 2, col: (a.col + b.col) / 2 });
}

type GridPoint = { row: number; col: number };
function blockedRay(core: MageWarsCore, from: GridPoint, to: GridPoint): boolean {
    const dx = to.col - from.col, dy = to.row - from.row;
    const sx = Math.sign(dx), sy = Math.sign(dy);
    const horizontal = Math.abs(dx), vertical = Math.abs(dy);
    let x = from.col, y = from.row;
    const blocked = (ax: number, ay: number, bx: number, by: number) => {
        const a = getZoneAt(core, ay, ax), b = getZoneAt(core, by, bx);
        return !!a && !!b && getMageWarsWallBetweenZones(core, a, b)?.blocksLineOfSight === true;
    };
    // 使用中心至下一条边的距离交叉相乘，恰过角点时两条绕角路径均封闭才阻挡。
    for (;;) {
        const nx = Math.abs(x - from.col) + 0.5, ny = Math.abs(y - from.row) + 0.5;
        if (nx >= horizontal && ny >= vertical) return false;
        const cross = nx * vertical - ny * horizontal;
        if (cross === 0) {
            const viaX = blocked(x, y, x + sx, y) || blocked(x + sx, y, x + sx, y + sy);
            const viaY = blocked(x, y, x, y + sy) || blocked(x, y + sy, x + sx, y + sy);
            if (viaX && viaY) return true;
        } else if (cross < 0 ? blocked(x, y, x + sx, y) : blocked(x, y, x, y + sy)) return true;
        if (cross <= 0) x += sx;
        if (cross >= 0) y += sy;
    }
}

export function isSpellPrepared(player: MageWarsPlayerState, spellCardId: number): boolean {
    return player.preparedSpellCardIds.includes(spellCardId);
}

export function moveArenaOccupant(
    core: MageWarsCore,
    playerId: PlayerId,
    fromZoneId: ArenaZoneId,
    toZoneId: ArenaZoneId,
): MageWarsCore {
    if (fromZoneId === toZoneId) return core;
    return {
        ...core,
        arena: core.arena.map((zone) => {
            if (zone.id === fromZoneId) {
                return {
                    ...zone,
                    occupantIds: zone.occupantIds.filter((occupantId) => occupantId !== playerId),
                };
            }
            if (zone.id === toZoneId) {
                return zone.occupantIds.includes(playerId)
                    ? zone
                    : { ...zone, occupantIds: [...zone.occupantIds, playerId] };
            }
            return zone;
        }),
    };
}

export function moveArenaObject(
    core: MageWarsCore,
    objectId: string,
    fromZoneId: ArenaZoneId,
    toZoneId: ArenaZoneId,
): MageWarsCore {
    const object = getArenaObject(core, objectId);
    if (!object) return core;

    const moveSingleObject = (
        currentCore: MageWarsCore,
        currentObjectId: string,
        currentFromZoneId: ArenaZoneId,
        currentToZoneId: ArenaZoneId,
    ): MageWarsCore => {
        const currentObject = getArenaObject(currentCore, currentObjectId);
        if (!currentObject) return currentCore;

        if (currentFromZoneId === currentToZoneId) {
            return {
                ...currentCore,
                objects: {
                    ...currentCore.objects,
                    [currentObjectId]: {
                        ...currentObject,
                        zoneId: currentToZoneId,
                    },
                },
                arena: currentCore.arena.map((zone) => {
                    if (zone.id !== currentToZoneId) return zone;
                    return {
                        ...zone,
                        objectIds: zone.objectIds.includes(currentObjectId)
                            ? zone.objectIds
                            : [...zone.objectIds, currentObjectId],
                        conjurationIds: currentObject.kind === 'conjuration'
                            && !zone.conjurationIds.includes(currentObjectId)
                            ? [...zone.conjurationIds, currentObjectId]
                            : zone.conjurationIds,
                    };
                }),
            };
        }

        return {
            ...currentCore,
            objects: {
                ...currentCore.objects,
                [currentObjectId]: {
                    ...currentObject,
                    zoneId: currentToZoneId,
                },
            },
            arena: currentCore.arena.map((zone) => {
                if (zone.id === currentFromZoneId && zone.id === currentToZoneId) {
                    const nextObjectIds = zone.objectIds.includes(currentObjectId)
                        ? zone.objectIds
                        : [...zone.objectIds, currentObjectId];
                    const nextConjurationIds = currentObject.kind === 'conjuration' && !zone.conjurationIds.includes(currentObjectId)
                        ? [...zone.conjurationIds, currentObjectId]
                        : zone.conjurationIds;
                    return {
                        ...zone,
                        objectIds: nextObjectIds,
                        conjurationIds: nextConjurationIds,
                    };
                }
                if (zone.id === currentFromZoneId) {
                    return {
                        ...zone,
                        objectIds: zone.objectIds.filter((candidate) => candidate !== currentObjectId),
                        conjurationIds: zone.conjurationIds.filter((candidate) => candidate !== currentObjectId),
                    };
                }
                if (zone.id === currentToZoneId) {
                    const nextObjectIds = zone.objectIds.includes(currentObjectId)
                        ? zone.objectIds
                        : [...zone.objectIds, currentObjectId];
                    const nextConjurationIds = currentObject.kind === 'conjuration' && !zone.conjurationIds.includes(currentObjectId)
                        ? [...zone.conjurationIds, currentObjectId]
                        : zone.conjurationIds;
                    return {
                        ...zone,
                        objectIds: nextObjectIds,
                        conjurationIds: nextConjurationIds,
                    };
                }
                return zone;
            }),
        };
    };

    let moved = moveSingleObject(core, objectId, fromZoneId, toZoneId);
    const attachedObjectIds: string[] = [];
    const pendingParentIds = [objectId];
    while (pendingParentIds.length > 0) {
        const parentId = pendingParentIds.shift()!;
        for (const candidate of Object.values(core.objects)) {
            if (candidate.anchoredToObjectId !== parentId || attachedObjectIds.includes(candidate.id)) continue;
            attachedObjectIds.push(candidate.id);
            pendingParentIds.push(candidate.id);
        }
    }

    for (const attachedObjectId of attachedObjectIds) {
        const attachedObject = getArenaObject(moved, attachedObjectId);
        if (!attachedObject) continue;
        moved = moveSingleObject(moved, attachedObjectId, attachedObject.zoneId, toZoneId);
    }

    return moved;
}

export function addArenaObject(core: MageWarsCore, object: MageWarsArenaObjectState): MageWarsCore {
    const zone = getArenaZone(core, object.zoneId);
    if (!zone) return core;

    return {
        ...core,
        objects: {
            ...core.objects,
            [object.id]: object,
        },
        arena: core.arena.map((candidate) => {
            if (candidate.id !== object.zoneId) return candidate;
            return {
                ...candidate,
                objectIds: candidate.objectIds.includes(object.id)
                    ? candidate.objectIds
                    : [...candidate.objectIds, object.id],
                conjurationIds: object.kind === 'conjuration' && !candidate.conjurationIds.includes(object.id)
                    ? [...candidate.conjurationIds, object.id]
                    : candidate.conjurationIds,
            };
        }),
    };
}

export function updateArenaObject(
    core: MageWarsCore,
    objectId: string,
    updater: (object: MageWarsArenaObjectState) => MageWarsArenaObjectState,
): MageWarsCore {
    const object = core.objects[objectId];
    if (!object) return core;

    const nextObject = updater(object);
    if (nextObject === object) return core;

    return {
        ...core,
        objects: {
            ...core.objects,
            [objectId]: nextObject,
        },
    };
}

export function removeArenaObject(core: MageWarsCore, objectId: string): MageWarsCore {
    if (!core.objects[objectId]) return core;

    const objectIdsToRemove = new Set<string>([objectId]);
    let changed = true;
    while (changed) {
        changed = false;
        for (const candidate of Object.values(core.objects)) {
            if (
                candidate.anchoredToObjectId
                && objectIdsToRemove.has(candidate.anchoredToObjectId)
                && !objectIdsToRemove.has(candidate.id)
            ) {
                objectIdsToRemove.add(candidate.id);
                changed = true;
            }
        }
    }

    const remainingRestraint = (id: string) => Object.values(core.objects).find(source =>
        !objectIdsToRemove.has(source.id)
        && (source.anchoredToObjectId === id || source.anchoredToPlayerId === id)
        && (source.sourceSpellCardId === 2224 || (source.sourceSpellCardId === 1908 && source.revealed)))?.id;
    const remainingObjects = Object.fromEntries(
        Object.entries(core.objects).flatMap(([candidateId, candidate]) => {
            if (objectIdsToRemove.has(candidateId)) return [];
            if (candidate.tauntedBy && objectIdsToRemove.has(candidate.tauntedBy)) candidate = { ...candidate, tauntedBy: undefined };
            if (!candidate.restrainedByObjectId || !objectIdsToRemove.has(candidate.restrainedByObjectId)) {
                return [[candidateId, candidate]];
            }
            const { restrainedByObjectId: _restrainedByObjectId, ...unrestrained } = candidate;
            const other = remainingRestraint(candidate.id);
            return [[candidateId, other ? { ...unrestrained, restrainedByObjectId: other } : unrestrained]];
        }),
    );

    return {
        ...core,
        objects: remainingObjects,
        players: Object.fromEntries(Object.entries(core.players).map(([id, mage]) => {
            const player = mage.tauntedBy && objectIdsToRemove.has(mage.tauntedBy) ? { ...mage, tauntedBy: undefined } : mage;
            return [id, player.restrainedByObjectId && objectIdsToRemove.has(player.restrainedByObjectId)
                ? { ...player, restrainedByObjectId: remainingRestraint(id) } : player];
        })),
        arena: core.arena.map((zone) => {
            return {
                ...zone,
                objectIds: zone.objectIds.filter((candidate) => !objectIdsToRemove.has(candidate)),
                conjurationIds: zone.conjurationIds.filter((candidate) => !objectIdsToRemove.has(candidate)),
            };
        }),
    };
}

export function resolveTargetZoneForObjectOrPlayer(
    core: MageWarsCore,
    payload: { targetObjectId?: string; targetPlayerId?: PlayerId; targetZoneId?: ArenaZoneId },
): ArenaZoneId | undefined {
    if (payload.targetZoneId) return payload.targetZoneId;
    if (payload.targetObjectId) return getArenaObject(core, payload.targetObjectId)?.zoneId;
    if (payload.targetPlayerId) return core.players[payload.targetPlayerId]?.mageZoneId;
    return undefined;
}

export function getCreatureObjectIdsForOwner(core: MageWarsCore, ownerId: PlayerId): string[] {
    return Object.values(core.objects)
        .filter((object) => object.ownerId === ownerId && object.kind === 'creature')
        .map((object) => object.id);
}
