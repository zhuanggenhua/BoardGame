import { describe, expect, it } from 'vitest';
import {
    buildMatchInvitePath,
    buildMatchInviteUrl,
    isValidRoomInviteToken,
    matchesRoomInviteToken,
} from '../roomInvite';
import { buildMatchDetailPayload } from '../../server/lobbyMatch';

describe('roomInvite', () => {
    it('校验合法与非法 inviteToken 格式', () => {
        expect(isValidRoomInviteToken('abc123_XYZ-456')).toBe(true);
        expect(isValidRoomInviteToken('')).toBe(false);
        expect(isValidRoomInviteToken('   ')).toBe(false);
        expect(isValidRoomInviteToken(' leading')).toBe(false);
        expect(isValidRoomInviteToken('a'.repeat(129))).toBe(false);
        expect(isValidRoomInviteToken(null)).toBe(false);
    });

    it('严格比对 inviteToken', () => {
        expect(matchesRoomInviteToken('token-123', 'token-123')).toBe(true);
        expect(matchesRoomInviteToken('token-123', 'token-124')).toBe(false);
        expect(matchesRoomInviteToken('token-123', '')).toBe(false);
        expect(matchesRoomInviteToken(undefined, 'token-123')).toBe(false);
    });

    it('生成带免密参数的房间邀请链接', () => {
        expect(buildMatchInvitePath('smashup', 'match-1', 'secret-token')).toBe(
            '/play/smashup/match/match-1?join=true&invite=secret-token',
        );
        expect(buildMatchInviteUrl('https://boardgame.example', 'smashup', 'match-1', 'secret-token')).toBe(
            'https://boardgame.example/play/smashup/match/match-1?join=true&invite=secret-token',
        );
        expect(buildMatchInvitePath('smashup', 'match-1')).toBe(
            '/play/smashup/match/match-1?join=true',
        );
    });

    it('buildMatchDetailPayload 过滤 setupData 中的 password 与 inviteToken', () => {
        const payload = buildMatchDetailPayload('match-1', {
            gameName: 'smashup',
            players: {
                '0': { id: 0, name: 'Host', isConnected: true },
                '1': { id: 1 },
            },
            createdAt: 1000,
            updatedAt: 2000,
            status: 'waiting',
            setupData: {
                roomName: '开黑房',
                password: '1234',
                inviteToken: 'secret-token',
                ownerKey: 'user:1',
            },
        });

        expect(payload.setupData).toEqual({
            roomName: '开黑房',
            ownerKey: 'user:1',
        });
    });
});
