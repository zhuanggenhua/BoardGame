import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { expect, it } from 'vitest';
import { EXTERNAL_ROOM_VERSION } from '../../../shared/externalRoom';
import roomSdkV1 from '../roomSdkV1.js?raw';

it('托管房间 SDK 的协议和最新发布记录一致', () => {
    const window: { BoardGameRoomSDK?: { version: number; release: string; createClient: unknown } } = {};
    runInNewContext(roomSdkV1, { window });

    const sdk = window.BoardGameRoomSDK;
    expect(sdk?.version).toBe(EXTERNAL_ROOM_VERSION);
    expect(typeof sdk?.createClient).toBe('function');
    expect(sdk?.release).toMatch(/^1\.\d+\.\d+$/);

    const guide = readFileSync(resolve(process.cwd(), 'public/developers/external-room-sdk.md'), 'utf8');
    const latestRelease = guide.match(/^#### (\d+\.\d+\.\d+)$/m)?.[1];
    expect(latestRelease).toBe(sdk?.release);
});

it('房主经房间通道提交结果并收到平台确认', async () => {
    const sent: Record<string, unknown>[] = [];
    const port = { onmessage: null as null | ((event: { data: unknown }) => void), postMessage: (data: Record<string, unknown>) => sent.push(data), close: () => {} };
    class Channel { port1 = port; port2 = {}; }
    const window: { parent: { postMessage: () => void }; BoardGameRoomSDK?: { createClient: (options: { platformOrigin: string }) => { ready: Promise<unknown>; reportResults: (rows: { seatId: string; score: number }[]) => Promise<void>; close: () => void } } } = { parent: { postMessage: () => {} } };
    runInNewContext(roomSdkV1, { window, MessageChannel: Channel, URL, setTimeout, clearTimeout });
    const client = window.BoardGameRoomSDK!.createClient({ platformOrigin: 'https://platform.example' });
    port.onmessage!({ data: { type: 'room', room: { roomId: 'r1', seatId: 'a', hostSeatId: 'a', capacity: 2, players: [
        { seatId: 'a', displayName: 'A', ready: true }, { seatId: 'b', displayName: 'B', ready: true },
    ] } } });
    await client.ready;
    const result = client.reportResults([{ seatId: 'a', score: 10 }, { seatId: 'b', score: 20 }]);
    expect(sent[0]).toMatchObject({ type: 'result', roomId: 'r1', requestId: '1' });
    port.onmessage!({ data: { type: 'result-response', roomId: 'r1', requestId: '1', ok: true } });
    await expect(result).resolves.toBeUndefined();
    client.close();
});

it('外部游戏可通过 SDK 读取并触发复制免密邀请链接', async () => {
    const sent: Record<string, unknown>[] = [];
    const port = { onmessage: null as null | ((event: { data: unknown }) => void), postMessage: (data: Record<string, unknown>) => sent.push(data), close: () => {} };
    class Channel { port1 = port; port2 = {}; }
    const window: {
        parent: { postMessage: () => void };
        BoardGameRoomSDK?: {
            createClient: (options: { platformOrigin: string }) => {
                ready: Promise<{ inviteUrl?: string }>;
                getInviteUrl: () => string | null;
                copyInviteLink: () => Promise<{ inviteUrl: string }>;
                close: () => void;
            };
        };
    } = { parent: { postMessage: () => {} } };
    runInNewContext(roomSdkV1, { window, MessageChannel: Channel, URL, setTimeout, clearTimeout });

    const client = window.BoardGameRoomSDK!.createClient({ platformOrigin: 'https://platform.example' });
    const inviteUrl = 'https://platform.example/external/demo?room=r1&invite=tok123';
    port.onmessage!({
        data: {
            type: 'room',
            room: {
                roomId: 'r1',
                seatId: 'a',
                hostSeatId: 'a',
                capacity: 2,
                inviteUrl,
                players: [{ seatId: 'a', displayName: 'A', ready: false }],
            },
        },
    });

    const initialRoom = await client.ready;
    expect(initialRoom.inviteUrl).toBe(inviteUrl);
    expect(client.getInviteUrl()).toBe(inviteUrl);

    const copyPromise = client.copyInviteLink();
    expect(sent[0]).toMatchObject({ type: 'copy-invite', roomId: 'r1', requestId: '1' });
    port.onmessage!({ data: { type: 'copy-invite-response', roomId: 'r1', requestId: '1', ok: true, inviteUrl } });
    await expect(copyPromise).resolves.toEqual({ inviteUrl });
    client.close();
});
