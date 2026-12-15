import { isValidRoomInviteToken, ROOM_INVITE_QUERY_PARAM } from '../../shared/roomInvite';

export function externalRoomPath(gameId: string, roomId: string, native = false, inviteToken?: string) {
    const query = new URLSearchParams({ room: roomId });
    if (native) query.set('native', '1');
    if (isValidRoomInviteToken(inviteToken)) query.set(ROOM_INVITE_QUERY_PARAM, inviteToken);
    return `/external/${encodeURIComponent(gameId)}?${query}`;
}
