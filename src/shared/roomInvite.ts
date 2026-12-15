export const ROOM_INVITE_QUERY_PARAM = 'invite';
export const MAX_ROOM_INVITE_TOKEN_LENGTH = 128;

export function isValidRoomInviteToken(value: unknown): value is string {
    if (typeof value !== 'string') {
        return false;
    }
    const trimmed = value.trim();
    return trimmed.length > 0 && trimmed.length <= MAX_ROOM_INVITE_TOKEN_LENGTH && trimmed === value;
}

export function matchesRoomInviteToken(expected: unknown, provided: unknown): boolean {
    if (!isValidRoomInviteToken(expected) || !isValidRoomInviteToken(provided)) {
        return false;
    }
    if (expected.length !== provided.length) {
        return false;
    }
    let diff = 0;
    for (let i = 0; i < expected.length; i += 1) {
        diff |= expected.charCodeAt(i) ^ provided.charCodeAt(i);
    }
    return diff === 0;
}

export function buildMatchInvitePath(gameId: string, matchId: string, inviteToken?: string): string {
    const query = new URLSearchParams({ join: 'true' });
    if (isValidRoomInviteToken(inviteToken)) {
        query.set(ROOM_INVITE_QUERY_PARAM, inviteToken);
    }
    return `/play/${encodeURIComponent(gameId)}/match/${encodeURIComponent(matchId)}?${query.toString()}`;
}

export function buildMatchInviteUrl(origin: string, gameId: string, matchId: string, inviteToken?: string): string {
    return new URL(buildMatchInvitePath(gameId, matchId, inviteToken), origin).href;
}
