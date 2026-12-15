import { ForbiddenException } from '@nestjs/common';
import bcrypt from 'bcryptjs';
import { describe, expect, it, vi } from 'vitest';
import { ExternalRoomsService } from '../src/modules/ugc/external-rooms.service';

describe('ExternalRoomsService inviteToken 免密直连', () => {
    it('加密房间携带正确 inviteToken 可跳过密码直接加入，错误 token 仍要求密码', async () => {
        const passwordHash = await bcrypt.hash('2468', 4);
        const roomDoc: Record<string, unknown> = {
            roomId: 'room-1',
            gameId: 'demo-game',
            title: 'Demo Game',
            entry: 'https://demo.example/index.html',
            passwordHash,
            inviteToken: 'invite-secret-001',
            capacity: 2,
            started: false,
            native: false,
            members: [{ userId: 'guest:host', seatId: 'seat-host', displayName: '房主', ready: false }],
            signals: [],
            expiresAt: new Date(Date.now() + 60_000),
            version: 0,
        };

        const records = {
            findOne: vi.fn(() => ({ lean: vi.fn(async () => structuredClone(roomDoc)) })),
            updateOne: vi.fn(async (_filter: unknown, update: { $set?: Record<string, unknown> }) => {
                if (update.$set) {
                    Object.assign(roomDoc, update.$set);
                    roomDoc.version = Number(roomDoc.version) + 1;
                }
                return { modifiedCount: 1 };
            }),
        };
        const users = { findById: vi.fn() };
        const games = { canListNativeRooms: vi.fn(async () => true) };

        const service = new ExternalRoomsService(records as never, users as never, games as never);

        // 1. 不带密码且 inviteToken 错误 -> 拒绝并要求密码
        await expect(
            service.join('room-1', 'guest:friend-bad', false, undefined, 'wrong-token'),
        ).rejects.toBeInstanceOf(ForbiddenException);

        // 2. 不带密码但 inviteToken 正确 -> 直接入座并返回 inviteToken
        const joinedView = await service.join('room-1', 'guest:friend-ok', false, undefined, 'invite-secret-001');
        expect(joinedView).toBeDefined();
        expect(joinedView?.room.players).toHaveLength(2);
        expect(joinedView?.inviteToken).toBe('invite-secret-001');
    });
});
