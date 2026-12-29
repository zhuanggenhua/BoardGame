import { describe, expect, it } from 'vitest';
import {
    buildMatchInvitePath,
    buildMatchInviteUrl,
    isValidRoomInviteToken,
    matchesRoomInviteToken,
} from '../roomInvite';
import { buildMatchDetailPayload, readPrivateRematchSetup } from '../../server/lobbyMatch';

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

    it('公开详情隐藏两席自组法术书，保留法师选择且不修改房间原始数据', () => {
        const book = [{ spellCardId: 3500, count: 1 }];
        const setupData = {
            mageWarsSeat0SpellbookEntries: book,
            mageWarsSeat1SpellbookEntries: book,
            setupSelections: { mageWarsSeat0MageId: 'wizard_apprentice', mageWarsSeat1SpellbookEntries: book },
        };
        const result = buildMatchDetailPayload('mw-room', {
            gameName: 'mage-wars', players: { '0': { id: 0 }, '1': { id: 1 } },
            createdAt: 1, updatedAt: 2, setupData,
        });
        expect(result.setupData).toEqual({ setupSelections: { mageWarsSeat0MageId: 'wizard_apprentice' } });
        expect(setupData.mageWarsSeat0SpellbookEntries).toEqual(book);
        expect(setupData.setupSelections.mageWarsSeat1SpellbookEntries).toEqual(book);
    });

    it('重赛只允许原 0 号位凭据恢复同游戏私有字段，不复用口令或其他配置', () => {
        const book = [{ spellCardId: 3500, count: 1 }];
        const previous = {
            gameName: 'mage-wars', createdAt: 1, updatedAt: 2,
            players: { '0': { id: 0, credentials: 'host' }, '1': { id: 1, credentials: 'guest' } },
            setupData: {
                password: 'private', mageWarsSeat0SpellbookEntries: book,
                setupSelections: { mageWarsSeat1SpellbookEntries: book },
            },
        };
        expect(readPrivateRematchSetup('mage-wars', previous, 'host')).toEqual({
            mageWarsSeat0SpellbookEntries: book, mageWarsSeat1SpellbookEntries: book,
        });
        expect(readPrivateRematchSetup('mage-wars', previous, 'guest')).toBeNull();
        expect(readPrivateRematchSetup('mage-wars', previous, undefined)).toBeNull();
        expect(readPrivateRematchSetup('mage-wars', { ...previous, gameName: 'smashup' }, 'host')).toBeNull();
        expect(readPrivateRematchSetup('smashup', previous, undefined)).toEqual({});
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
