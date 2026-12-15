import { useCallback, useEffect, useRef } from 'react';
import { externalRoomRosterKey, MAX_EXTERNAL_SIGNAL_LENGTH, type ExternalRoomView } from '../../shared/externalRoom';
import { SandboxedWebGameFrame } from './SandboxedWebGameFrame';

interface RoomConnection {
    port: MessagePort;
    lastRoom?: string;
    delivered: Set<string>;
    started: boolean;
}

function deliver(connection: RoomConnection, view: ExternalRoomView, inviteUrl?: string) {
    const room = { ...view.room, capacity: view.capacity, ...(inviteUrl ? { inviteUrl } : {}) };
    const snapshot = JSON.stringify(room);
    if (connection.lastRoom !== snapshot) {
        connection.port.postMessage({ type: 'room', room });
        connection.lastRoom = snapshot;
    }
    for (const signal of view.signals) {
        if (connection.delivered.has(signal.id)) continue;
        connection.delivered.add(signal.id);
        connection.port.postMessage({ type: 'signal', roomId: view.room.roomId,
            fromSeatId: signal.fromSeatId, kind: signal.kind, value: signal.value });
    }
    if (!connection.started && view.started) {
        connection.started = true;
        connection.port.postMessage({ type: 'start', roomId: view.room.roomId });
    }
}

export function ExternalRoomGameFrame({ view, inviteUrl, send, onResult, onCopyInvite, onHandshakeTimeout }: {
    view: ExternalRoomView;
    inviteUrl?: string;
    send: (data: Record<string, unknown>) => void;
    onResult: (results: { seatId: string; score: number }[]) => Promise<void>;
    onCopyInvite?: () => Promise<{ inviteUrl: string }>;
    onHandshakeTimeout: () => void;
}) {
    const latest = useRef({ view, inviteUrl, send, onResult, onCopyInvite });
    latest.current = { view, inviteUrl, send, onResult, onCopyInvite };
    const connection = useRef<RoomConnection | null>(null);
    const connect = useCallback((port: MessagePort) => {
        connection.current?.port.close();
        const current: RoomConnection = { port, delivered: new Set(), started: false };
        connection.current = current;
        const roomId = latest.current.view.room.roomId;
        const rosterKey = externalRoomRosterKey(latest.current.view.room.players);
        port.onmessage = ({ data }: MessageEvent<Record<string, unknown>>) => {
            if (data?.roomId !== roomId || connection.current !== current) return;
            switch (data.type) {
                case 'ready':
                    if (typeof data.ready === 'boolean') latest.current.send({ type: 'ready', ready: data.ready, rosterKey });
                    break;
                case 'signal':
                    if (typeof data.toSeatId === 'string' && (data.kind === 'offer' || data.kind === 'answer')
                        && typeof data.value === 'string' && data.value.length > 0 && data.value.length <= MAX_EXTERNAL_SIGNAL_LENGTH) {
                        latest.current.send({ type: 'signal', toSeatId: data.toSeatId, kind: data.kind, value: data.value, rosterKey });
                    }
                    break;
                case 'result':
                    if (typeof data.requestId !== 'string' || data.requestId.length > 100 || !Array.isArray(data.results) || data.results.length > 32) break;
                    void latest.current.onResult(data.results as { seatId: string; score: number }[]).then(
                        () => port.postMessage({ type: 'result-response', roomId, requestId: data.requestId, ok: true }),
                        (error: unknown) => port.postMessage({ type: 'result-response', roomId, requestId: data.requestId, ok: false, message: error instanceof Error ? error.message : '提交失败' }),
                    );
                    break;
                case 'copy-invite':
                    if (typeof data.requestId !== 'string' || data.requestId.length > 100) break;
                    if (!latest.current.onCopyInvite) {
                        port.postMessage({ type: 'copy-invite-response', roomId, requestId: data.requestId, ok: false, message: '当前房间不支持复制邀请链接' });
                        break;
                    }
                    void latest.current.onCopyInvite().then(
                        ({ inviteUrl: copiedUrl }) => port.postMessage({ type: 'copy-invite-response', roomId, requestId: data.requestId, ok: true, inviteUrl: copiedUrl }),
                        (error: unknown) => port.postMessage({ type: 'copy-invite-response', roomId, requestId: data.requestId, ok: false, message: error instanceof Error ? error.message : '复制邀请链接失败' }),
                    );
                    break;
                case 'disconnect':
                    latest.current.send({ type: 'ready', ready: false, rosterKey });
                    port.close();
                    connection.current = null;
                    break;
            }
        };
        deliver(current, latest.current.view, latest.current.inviteUrl);
    }, []);
    useEffect(() => {
        if (connection.current) deliver(connection.current, view, inviteUrl);
    }, [inviteUrl, view]);
    useEffect(() => {
        const timer = window.setTimeout(() => { if (!connection.current) onHandshakeTimeout(); }, 15_000);
        return () => window.clearTimeout(timer);
    }, [onHandshakeTimeout]);
    useEffect(() => () => connection.current?.port.close(), []);
    return <SandboxedWebGameFrame gameId={view.gameId} entry={view.entry} title={view.title} onRoomConnect={connect} />;
}
