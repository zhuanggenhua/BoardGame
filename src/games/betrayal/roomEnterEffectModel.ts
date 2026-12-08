import type { RandomFn } from '../../engine/types';
import { rollBetrayalPip } from './diceRules';
import type {
    BetrayalCore,
    BetrayalRecentRollState,
    BetrayalRoomNode,
} from './game';
import {
    cloneBetrayalRoom,
    refreshExplorableRoomSlots,
    resolveDoorwayConnectionEdge,
    resolveOppositeRoomEdge,
} from './roomMapModel';
import { orientDoorwaysForPlacement } from './roomDiscoveryModel';
import type { BetrayalRoomFloor } from './scenarioConfig';

export type BetrayalRoomEnterEffect = 'mysticElevator';

export interface BetrayalRoomEnterEffectResult {
    kind: BetrayalRoomEnterEffect;
    playerId: string;
    roomId: string;
    roomName: string;
    rollTotal: number;
    dice: number[];
    stayedPut?: boolean;
    destinationRoomId: string | null;
    destinationRoomName: string;
    destinationFloor: BetrayalRoomFloor;
}

export interface BetrayalRoomEffectUsedPayload {
    playerId: string;
    effect: BetrayalRoomEnterEffectResult;
    logText: string;
}

function rollMysticElevatorWithDice(random: RandomFn): { total: number; dice: number[] } {
    const dice = [rollBetrayalPip(random), rollBetrayalPip(random)];
    return {
        total: dice.reduce((sum, pip) => sum + pip, 0),
        dice,
    };
}

function resolveMysticElevatorAllowedFloors(rollTotal: number): BetrayalRoomFloor[] {
    if (rollTotal >= 4) {
        return ['upper', 'ground', 'basement'];
    }
    if (rollTotal === 3) {
        return ['upper'];
    }
    if (rollTotal === 2) {
        return ['ground'];
    }
    return ['basement'];
}

function resolveMysticElevatorTargetFloorLabel(rollTotal: number): string {
    if (rollTotal >= 4) {
        return '任一楼层';
    }
    if (rollTotal === 3) {
        return '二层';
    }
    if (rollTotal === 2) {
        return '一层';
    }
    return '地下室';
}

export function resolveMysticElevatorDestination(
    core: BetrayalCore,
    rollTotal: number,
): BetrayalRoomNode | null {
    const allowedFloors = new Set(resolveMysticElevatorAllowedFloors(rollTotal));
    return core.rooms
        .filter((room) => room.state === 'unexplored' && allowedFloors.has(room.floor))
        .sort((left, right) => {
            const floorDelta = resolveMysticElevatorAllowedFloors(rollTotal).indexOf(left.floor)
                - resolveMysticElevatorAllowedFloors(rollTotal).indexOf(right.floor);
            if (floorDelta !== 0) {
                return floorDelta;
            }
            return left.id.localeCompare(right.id);
        })[0] ?? null;
}

export function resolveMysticElevatorEffect(
    core: BetrayalCore,
    random: RandomFn,
): BetrayalRoomEnterEffectResult | null {
    const currentRoom = core.rooms.find((room) => room.id === core.activeRoomId);
    if (!currentRoom || currentRoom.enterEffect !== 'mysticElevator') {
        return null;
    }
    const roll = rollMysticElevatorWithDice(random);
    const destination = resolveMysticElevatorDestination(core, roll.total);
    if (!destination) {
        return {
            kind: 'mysticElevator',
            playerId: core.currentExplorer.playerId,
            roomId: currentRoom.id,
            roomName: currentRoom.name,
            rollTotal: roll.total,
            dice: roll.dice,
            stayedPut: true,
            destinationRoomId: null,
            destinationRoomName: currentRoom.name,
            destinationFloor: currentRoom.floor,
        };
    }
    return {
        kind: 'mysticElevator',
        playerId: core.currentExplorer.playerId,
        roomId: currentRoom.id,
        roomName: currentRoom.name,
        rollTotal: roll.total,
        dice: roll.dice,
        stayedPut: false,
        destinationRoomId: destination.id,
        destinationRoomName: destination.name,
        destinationFloor: destination.floor,
    };
}

export function createBetrayalRoomEffectUsedPayload(
    core: BetrayalCore,
    playerId: string,
    random: RandomFn,
): BetrayalRoomEffectUsedPayload | null {
    const effect = resolveMysticElevatorEffect(core, random);
    if (!effect) {
        return null;
    }
    return {
        playerId,
        effect,
        logText: effect.stayedPut
            ? `${core.currentExplorer.displayName}启动神秘电梯，投出 ${effect.rollTotal}，${resolveMysticElevatorTargetFloorLabel(effect.rollTotal)}已无未探索槽位，电梯停留在原地`
            : `${core.currentExplorer.displayName}启动神秘电梯，投出 ${effect.rollTotal}，电梯移动到${effect.destinationRoomName}`,
    };
}

function detachMysticElevator(
    rooms: BetrayalRoomNode[],
    elevatorRoomId: string,
): BetrayalRoomNode[] {
    return rooms.map((room) => {
        const nextRoom = cloneBetrayalRoom(room);
        if (nextRoom.id === elevatorRoomId) {
            return nextRoom;
        }
        nextRoom.connectedRoomIds = nextRoom.connectedRoomIds.filter((roomId) => roomId !== elevatorRoomId);
        nextRoom.doorways = nextRoom.doorways.map((doorway) => (
            doorway.connectsToRoomId === elevatorRoomId
                ? {
                    edge: doorway.edge,
                    leadsToFloor: doorway.leadsToFloor,
                    note: doorway.note,
                }
                : doorway
        ));
        return nextRoom;
    });
}

export function moveMysticElevatorRoom(
    rooms: BetrayalRoomNode[],
    effect: BetrayalRoomEnterEffectResult,
): BetrayalRoomNode[] {
    if (effect.stayedPut || !effect.destinationRoomId) {
        return rooms;
    }
    const destinationSlot = rooms.find((room) => room.id === effect.destinationRoomId);
    const elevator = rooms.find((room) => room.id === effect.roomId);
    if (!destinationSlot || !elevator) {
        return rooms;
    }
    const entryRoomId = destinationSlot.connectedRoomIds[0] ?? destinationSlot.doorways[0]?.connectsToRoomId;
    const entryRoom = entryRoomId ? rooms.find((room) => room.id === entryRoomId) : null;
    const entryEdge = entryRoom
        ? resolveDoorwayConnectionEdge(entryRoom, destinationSlot.id) ?? destinationSlot.entryEdge ?? destinationSlot.doorways[0]?.edge ?? 'west'
        : destinationSlot.entryEdge ?? destinationSlot.doorways[0]?.edge ?? 'west';
    const baseEdges = Array.from(new Set(elevator.doorways.map((doorway) => doorway.edge)));
    const oriented = orientDoorwaysForPlacement(baseEdges, entryEdge);
    const detachedRooms = detachMysticElevator(rooms, elevator.id)
        .filter((room) => room.id !== destinationSlot.id);

    return refreshExplorableRoomSlots(detachedRooms.map((room) => {
        if (room.id !== elevator.id) {
            return room;
        }
        return {
            ...room,
            floor: destinationSlot.floor,
            x: destinationSlot.x,
            y: destinationSlot.y,
            entryRoomId,
            entryEdge,
            orientationTurns: oriented.orientationTurns,
            doorways: [
                ...oriented.doorways,
                ...(entryRoomId
                    ? [{
                        edge: resolveOppositeRoomEdge(entryEdge),
                        connectsToRoomId: entryRoomId,
                    }]
                    : []),
            ],
            connectedRoomIds: entryRoomId ? [entryRoomId] : [],
        };
    }));
}

export function applyBetrayalRoomEffectUsedState(
    core: BetrayalCore,
    payload: BetrayalRoomEffectUsedPayload,
    timestamp: number,
): boolean {
    if (payload.effect.kind !== 'mysticElevator') {
        return false;
    }
    const roomsBeforeRoll = core.rooms.map(cloneBetrayalRoom);
    core.rooms = payload.effect.stayedPut || !payload.effect.destinationRoomId
        ? roomsBeforeRoll
        : moveMysticElevatorRoom(core.rooms, payload.effect);
    core.currentExplorer.roomId = payload.effect.roomId;
    core.scenarioRuntime.usedRoomEffectIdsThisTurn = Array.from(new Set([
        ...core.scenarioRuntime.usedRoomEffectIdsThisTurn,
        payload.effect.kind,
    ]));
    core.recentRoll = {
        id: `${payload.playerId}-${payload.effect.kind}-${timestamp}`,
        kind: 'mysticElevator',
        playerId: payload.playerId,
        sourceTitle: payload.effect.roomName,
        dice: [...payload.effect.dice],
        passiveBonus: 0,
        latestLabel: payload.effect.stayedPut
            ? `${resolveMysticElevatorTargetFloorLabel(payload.effect.rollTotal)}无未探索槽位（停留原地）`
            : `移动到${payload.effect.destinationRoomName}`,
        roomId: payload.effect.roomId,
        roomsBeforeRoll,
        consumedRabbitFootCardIds: [],
    };
    core.latestDiscovery = null;
    core.latestDiscoveryOwnerPlayerId = null;
    core.latestRoomDrawResolution = null;
    return true;
}

export function applyBetrayalMysticElevatorRecentRollRerollState(
    core: BetrayalCore,
    recentRoll: BetrayalRecentRollState,
    nextRoll: BetrayalRecentRollState,
    nextTotal: number,
    cardId: string,
): boolean {
    const roomsBeforeRoll = recentRoll.roomsBeforeRoll?.map(cloneBetrayalRoom);
    const roomId = recentRoll.roomId ?? core.currentExplorer.roomId;
    const roomBeforeRoll = roomsBeforeRoll?.find((room) => room.id === roomId);
    if (!roomsBeforeRoll || !roomBeforeRoll) {
        return false;
    }
    const destination = resolveMysticElevatorDestination({ ...core, rooms: roomsBeforeRoll }, nextTotal);
    const nextEffect: BetrayalRoomEnterEffectResult = destination
        ? {
            kind: 'mysticElevator',
            playerId: recentRoll.playerId,
            roomId,
            roomName: roomBeforeRoll.name,
            rollTotal: nextTotal,
            dice: [...nextRoll.dice],
            stayedPut: false,
            destinationRoomId: destination.id,
            destinationRoomName: destination.name,
            destinationFloor: destination.floor,
        }
        : {
            kind: 'mysticElevator',
            playerId: recentRoll.playerId,
            roomId,
            roomName: roomBeforeRoll.name,
            rollTotal: nextTotal,
            dice: [...nextRoll.dice],
            stayedPut: true,
            destinationRoomId: null,
            destinationRoomName: roomBeforeRoll.name,
            destinationFloor: roomBeforeRoll.floor,
        };
    core.rooms = destination ? moveMysticElevatorRoom(roomsBeforeRoll, nextEffect) : roomsBeforeRoll;
    core.currentExplorer.roomId = roomId;
    core.recentRoll = {
        ...nextRoll,
        latestLabel: destination
            ? `移动到${destination.name}`
            : `${resolveMysticElevatorTargetFloorLabel(nextTotal)}无未探索槽位（停留原地）`,
        roomsBeforeRoll,
    };
    core.usedCardIdsThisTurn = [...core.usedCardIdsThisTurn, cardId];
    core.latestDiscovery = null;
    core.latestDiscoveryOwnerPlayerId = null;
    core.latestRoomDrawResolution = null;
    return true;
}
