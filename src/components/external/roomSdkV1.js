(function () {
const ROOM_PROTOCOL_VERSION = 1;
const ROOM_SDK_RELEASE = '1.2.0';
const ROOM_CONNECT_MESSAGE = 'boardgame:room-connect';
const MAX_SIGNAL_LENGTH = 65_536;
const MAX_INVITE_URL_LENGTH = 2048;

const isId = value => typeof value === 'string' && value.length > 0 && value.length <= 128;
const isSignal = (kind, value) => (kind === 'offer' || kind === 'answer')
    && typeof value === 'string' && value.length > 0 && value.length <= MAX_SIGNAL_LENGTH;
const isInviteUrl = value => {
    if (typeof value !== 'string' || value.length === 0 || value.length > MAX_INVITE_URL_LENGTH) return false;
    try {
        const parsed = new URL(value);
        return ['http:', 'https:'].includes(parsed.protocol);
    } catch {
        return false;
    }
};

function toRoom(value) {
    if (!value || !isId(value.roomId) || !isId(value.seatId) || !isId(value.hostSeatId)
        || !Array.isArray(value.players) || value.players.length > 32) return null;
    const players = [];
    const seats = new Set();
    for (const player of value.players) {
        if (!player || !isId(player.seatId) || seats.has(player.seatId)
            || typeof player.displayName !== 'string' || player.displayName.length > 100
            || typeof player.ready !== 'boolean') return null;
        seats.add(player.seatId);
        players.push(Object.freeze({ seatId: player.seatId, displayName: player.displayName, ready: player.ready }));
    }
    if (!seats.has(value.seatId) || !seats.has(value.hostSeatId)) return null;
    const capacity = Number.isInteger(value.capacity) && value.capacity >= players.length && value.capacity <= 32
        ? value.capacity : undefined;
    const inviteUrl = isInviteUrl(value.inviteUrl) ? value.inviteUrl : undefined;
    const settings = Object.freeze({ ...value.settings });
    return Object.freeze({
        roomId: value.roomId,
        seatId: value.seatId,
        hostSeatId: value.hostSeatId,
        players: Object.freeze(players),
        capacity,
        ...(inviteUrl ? { inviteUrl } : {}),
        settings,
    });
}

function createBoardGameRoomClient({ platformOrigin, timeoutMs = 5000, onRoom, onSignal, onStart, onClose } = {}) {
    const origin = new URL(platformOrigin);
    if (origin.origin !== platformOrigin || !['http:', 'https:'].includes(origin.protocol)) {
        throw new TypeError('platformOrigin 必须是易桌游页面的 HTTP(S) 来源');
    }
    if (window.parent === window) throw new Error('请在平台房间中初始化 SDK');

    const channel = new MessageChannel();
    let room = null;
    let closed = false;
    let resolveReady;
    let rejectReady;
    let nextRequest = 0;
    const pending = new Map();
    const ready = new Promise((resolve, reject) => { resolveReady = resolve; rejectReady = reject; });
    const deadline = setTimeout(() => finish('平台未建立房间连接'), timeoutMs);

    function finish(reason) {
        if (closed) return;
        closed = true;
        clearTimeout(deadline);
        channel.port1.close();
        for (const request of pending.values()) { clearTimeout(request.timer); request.reject(new Error(reason)); }
        pending.clear();
        if (!room) rejectReady(new Error(reason));
        onClose?.(reason);
    }

    function send(type, payload = {}) {
        if (!room || closed) throw new Error('房间连接尚未就绪或已关闭');
        channel.port1.postMessage({ type, roomId: room.roomId, ...payload });
    }

    channel.port1.onmessage = ({ data }) => {
        if (closed || !data || typeof data !== 'object') return;
        if (data.type === 'room') {
            const next = toRoom(data.room);
            if (!next || (room && (room.roomId !== next.roomId || room.seatId !== next.seatId))) return;
            const previous = room;
            room = next;
            clearTimeout(deadline);
            if (previous) onRoom?.(next);
            else resolveReady(next);
            return;
        }
        if (data.type === 'close' && (!room || data.roomId === room.roomId)) {
            finish(typeof data.reason === 'string' ? data.reason : '平台已关闭房间连接');
            return;
        }
        if (!room || data.roomId !== room.roomId) return;
        if (data.type === 'result-response' && pending.has(data.requestId)) {
            const request = pending.get(data.requestId);
            pending.delete(data.requestId);
            clearTimeout(request.timer);
            if (data.ok) request.resolve(); else request.reject(new Error(typeof data.message === 'string' ? data.message : '提交失败'));
            return;
        }
        if (data.type === 'copy-invite-response' && pending.has(data.requestId)) {
            const request = pending.get(data.requestId);
            pending.delete(data.requestId);
            clearTimeout(request.timer);
            if (data.ok && isInviteUrl(data.inviteUrl)) request.resolve({ inviteUrl: data.inviteUrl });
            else request.reject(new Error(typeof data.message === 'string' ? data.message : '复制邀请链接失败'));
            return;
        }
        if (data.type === 'start') onStart?.(room);
        if (data.type === 'signal' && data.fromSeatId !== room.seatId && room.players.some(player => player.seatId === data.fromSeatId)
            && isSignal(data.kind, data.value)) {
            onSignal?.({ fromSeatId: data.fromSeatId, kind: data.kind, value: data.value });
        }
    };

    try {
        window.parent.postMessage({ type: ROOM_CONNECT_MESSAGE, version: ROOM_PROTOCOL_VERSION }, origin.origin, [channel.port2]);
    } catch (error) {
        channel.port2.close();
        finish(error instanceof Error ? error.message : '房间连接初始化失败');
    }

    return {
        ready,
        get room() { return room; },
        sendSignal(toSeatId, kind, value) {
            if (!isSignal(kind, value) || toSeatId === room?.seatId || !room?.players.some(player => player.seatId === toSeatId)) {
                throw new TypeError('无效的信令或座位');
            }
            send('signal', { toSeatId, kind, value });
        },
        setReady(ready) {
            if (typeof ready !== 'boolean') throw new TypeError('就绪状态必须为布尔值');
            send('ready', { ready });
        },
        reportResults(results) {
            if (!room || room.seatId !== room.hostSeatId) return Promise.reject(new Error('只有房主可以提交结果'));
            if (!Array.isArray(results) || results.length !== room.players.length || results.some(row => !row || !isId(row.seatId) || !Number.isSafeInteger(row.score))) return Promise.reject(new TypeError('结果必须包含每位玩家的座位和整数分数'));
            const requestId = String(++nextRequest);
            return new Promise((resolve, reject) => {
                const timer = setTimeout(() => { pending.delete(requestId); reject(new Error('提交结果超时')); }, 10000);
                pending.set(requestId, { resolve, reject, timer });
                try { send('result', { requestId, results }); } catch (error) { clearTimeout(timer); pending.delete(requestId); reject(error); }
            });
        },
        getInviteUrl() {
            return room?.inviteUrl ?? null;
        },
        copyInviteLink() {
            if (!room || closed) return Promise.reject(new Error('房间连接尚未就绪或已关闭'));
            const requestId = String(++nextRequest);
            return new Promise((resolve, reject) => {
                const timer = setTimeout(() => { pending.delete(requestId); reject(new Error('复制邀请链接超时')); }, 5000);
                pending.set(requestId, { resolve, reject, timer });
                try { send('copy-invite', { requestId }); } catch (error) { clearTimeout(timer); pending.delete(requestId); reject(error); }
            });
        },
        close() {
            if (!closed && room) send('disconnect');
            finish('游戏已关闭连接');
        },
    };
}

window.BoardGameRoomSDK = Object.freeze({
    version: ROOM_PROTOCOL_VERSION,
    release: ROOM_SDK_RELEASE,
    createClient: createBoardGameRoomClient,
});
})();
