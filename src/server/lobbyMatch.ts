import { isAiSeatControllerLike, resolveSeatPlayerDisplayName } from '../engine/ai';
import type { MatchMetadata } from '../engine/transport/storage';
import { resolveMatchStatus } from '../engine/transport/storage';
import type { LobbyMatch } from '../shared/lobby';
import { buildGamePublicRoomSummary, getPrivateRoomSetupFields } from '../games/serverLobbySummary';

type SetupDataRecord = (Record<string, unknown> & {
    seatControllers?: Record<string, unknown>;
}) | undefined;

export interface MatchDetailPayload {
    matchID: string;
    gameName: string;
    players: Array<{ id: number; name?: string; isConnected?: boolean }>;
    setupData?: unknown;
    createdAt: number;
    updatedAt: number;
    gameover?: unknown;
    status: 'waiting' | 'playing' | 'finished';
}

function readSetupDataRecord(metadata: MatchMetadata): SetupDataRecord {
    return metadata.setupData && typeof metadata.setupData === 'object' && !Array.isArray(metadata.setupData)
        ? metadata.setupData as SetupDataRecord
        : undefined;
}

function normalizeGameName(name?: string): string {
    return (name || '').toLowerCase();
}

function buildMatchPlayers(metadata: MatchMetadata): Array<{ id: number; name?: string; isConnected?: boolean; isAi: boolean }> {
    const setupDataRecord = readSetupDataRecord(metadata);
    const seatControllers = setupDataRecord?.seatControllers;

    return Object.entries(metadata.players).map(([id, data]) => ({
        id: Number(id),
        name: resolveSeatPlayerDisplayName({
            playerId: id,
            name: data.name,
            seatControllers,
        }),
        isConnected: data.isConnected,
        isAi: isAiSeatControllerLike(seatControllers?.[String(id)]),
    }));
}

export function buildLobbyMatch(matchID: string, metadata: MatchMetadata, runtimeState?: unknown): LobbyMatch {
    const normalizedGameName = normalizeGameName(metadata.gameName);
    const setupDataRecord = readSetupDataRecord(metadata);
    const players = buildMatchPlayers(metadata);

    return {
        matchID,
        gameName: metadata.gameName,
        players,
        totalSeats: players.length,
        createdAt: metadata.createdAt,
        updatedAt: metadata.updatedAt,
        roomName: typeof setupDataRecord?.roomName === 'string' ? setupDataRecord.roomName : undefined,
        ownerKey: typeof setupDataRecord?.ownerKey === 'string' ? setupDataRecord.ownerKey : undefined,
        ownerType: setupDataRecord?.ownerType === 'user' || setupDataRecord?.ownerType === 'guest'
            ? setupDataRecord.ownerType
            : undefined,
        isLocked: typeof setupDataRecord?.password === 'string' && setupDataRecord.password.length > 0,
        publicSetupSummary: buildGamePublicRoomSummary(normalizedGameName, setupDataRecord, runtimeState),
        gameover: !!metadata.gameover,
        status: resolveMatchStatus(metadata),
    };
}

// 只有原房主座位可以在重赛时复用私有设置，凭据不进入 setupData。
export function readPrivateRematchSetup(
    gameName: string,
    previous: MatchMetadata | null | undefined,
    credentials: unknown,
): Record<string, unknown> | null {
    const fields = getPrivateRoomSetupFields(gameName);
    if (!fields.length) return {};
    if (!previous || normalizeGameName(previous.gameName) !== normalizeGameName(gameName)
        || typeof credentials !== 'string' || !credentials || previous.players['0']?.credentials !== credentials) {
        return null;
    }
    const record = readSetupDataRecord(previous);
    const selections = record?.setupSelections;
    const nested = selections && typeof selections === 'object' && !Array.isArray(selections)
        ? selections as Record<string, unknown> : undefined;
    const restored: Record<string, unknown> = {};
    for (const field of fields) {
        const value = record?.[field] ?? nested?.[field];
        if (value !== undefined) restored[field] = value;
    }
    return restored;
}

function sanitizePublicSetupData(gameName: string, setupData: unknown): unknown {
    if (!setupData || typeof setupData !== 'object' || Array.isArray(setupData)) {
        return setupData;
    }
    const record = setupData as Record<string, unknown>;
    const fields = getPrivateRoomSetupFields(gameName);
    if (!fields.length && !('password' in record) && !('inviteToken' in record)) {
        return setupData;
    }
    const rest = { ...record };
    delete rest.password;
    delete rest.inviteToken;
    for (const field of fields) delete rest[field];
    if (fields.length && rest.setupSelections && typeof rest.setupSelections === 'object' && !Array.isArray(rest.setupSelections)) {
        const selections = { ...rest.setupSelections } as Record<string, unknown>;
        for (const field of fields) delete selections[field];
        rest.setupSelections = selections;
    }
    return rest;
}

export function buildMatchDetailPayload(matchID: string, metadata: MatchMetadata): MatchDetailPayload {
    return {
        matchID,
        gameName: metadata.gameName,
        players: buildMatchPlayers(metadata),
        setupData: sanitizePublicSetupData(metadata.gameName, metadata.setupData),
        createdAt: metadata.createdAt,
        updatedAt: metadata.updatedAt,
        gameover: metadata.gameover,
        status: resolveMatchStatus(metadata),
    };
}
