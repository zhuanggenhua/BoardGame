import type { TFunction } from 'i18next';
import { getGuestName, getOrCreateGuestId, getOwnerKey, getOwnerType } from '../../hooks/match/ownerIdentity';
import {
    claimSeat,
    getOwnerActiveMatch,
    persistMatchCredentials,
    setOwnerActiveMatch,
} from '../../hooks/match/useMatchStatus';
import { lobbySocket, type LobbyMatch } from '../../services/lobbySocket';
import * as matchApi from '../../services/matchApi';

const GAME_ID = 'unmatched';
const LOBBY_OWNER_ID = 'unmatched-standalone-home';

export interface UnmatchedOnlineClientOptions {
    getAuth: () => { userId?: string | null; token?: string | null; username?: string | null; t: TFunction };
    onNavigateToMatch: (matchId: string, playerId: string, preferredHero?: string) => void;
}

export interface UnmatchedOnlineClient extends EventTarget {
    playerName: string;
    room: null;
    match: null;
    connect: () => Promise<{ roomId?: string }>;
    request: (cmd: string, payload?: Record<string, unknown>) => Promise<Record<string, unknown>>;
    dispose: () => void;
}

function mapLobbyMatch(match: LobbyMatch) {
    const occupiedCount = match.players.filter(
        player => Boolean(player.name || player.isConnected || player.isAi),
    ).length;
    const totalSeats = match.totalSeats ?? 2;
    const isWaiting = !match.gameover && occupiedCount < totalSeats;
    return {
        roomId: match.matchID,
        name: match.roomName || match.players[0]?.name || match.matchID.slice(0, 6),
        boardId: 'Marmoreal',
        totalSeats,
        hasPassword: Boolean(match.isLocked),
        timerMode: 'live',
        playerCount: occupiedCount,
        status: isWaiting ? 'waiting' : 'active',
        isLocked: Boolean(match.isLocked),
        ownerKey: match.ownerKey,
    };
}

/**
 * 将无双对决独立大厅的联机动作桥接到 BoardGame 官方的 lobbySocket + matchApi。
 * 不维护第二套联机后端，创建/加入成功后直接进入 /play/unmatched/match/:matchId。
 */
export function createUnmatchedOnlineClient(options: UnmatchedOnlineClientOptions): UnmatchedOnlineClient {
    const target = new EventTarget() as UnmatchedOnlineClient;
    let latestMatches: LobbyMatch[] = [];
    let hasSnapshot = false;
    let unsubscribeLobby: (() => void) | null = null;
    let disposed = false;
    let waitResolvers: Array<() => void> = [];

    const flushWaiters = () => {
        const current = waitResolvers;
        waitResolvers = [];
        for (const resolve of current) resolve();
    };

    const ensureSubscribed = async () => {
        if (disposed || unsubscribeLobby) return;
        lobbySocket.acquireConnection(LOBBY_OWNER_ID);
        unsubscribeLobby = lobbySocket.subscribe(GAME_ID, matches => {
            latestMatches = matches;
            hasSnapshot = true;
            flushWaiters();
            queueMicrotask(() => {
                if (!disposed) target.dispatchEvent(new Event('lobby_games_updated'));
            });
        });
    };

    const waitForInitialSnapshot = async () => {
        await ensureSubscribed();
        if (hasSnapshot) return;
        await new Promise<void>(resolve => {
            const timer = window.setTimeout(() => {
                resolve();
            }, 1200);
            waitResolvers.push(() => {
                window.clearTimeout(timer);
                resolve();
            });
        });
    };

    const getIdentity = () => {
        const { userId, token, username, t } = options.getAuth();
        const guestId = userId ? undefined : getOrCreateGuestId();
        return {
            token: token || undefined,
            playerName: username || target.playerName || getGuestName(t, guestId),
            guestId,
            ownerKey: getOwnerKey(userId, guestId),
            ownerType: getOwnerType(userId),
        };
    };

    const initialAuth = options.getAuth();
    target.playerName = initialAuth.username || getGuestName(initialAuth.t);
    target.room = null;
    target.match = null;

    target.connect = async () => {
        await ensureSubscribed();
        const active = getOwnerActiveMatch();
        return {
            roomId: active && active.gameName === GAME_ID ? active.matchID : undefined,
        };
    };

    target.request = async (cmd, payload = {}) => {
        if (cmd === 'get_lobby_games') {
            await waitForInitialSnapshot();
            const showPasswordGames = Boolean(payload.showPasswordGames);
            const games = latestMatches
                .map(mapLobbyMatch)
                .filter(game => showPasswordGames || !game.hasPassword);
            return { games };
        }

        if (cmd === 'create_lobby_game') {
            const identity = getIdentity();
            const roomName = typeof payload.name === 'string' && payload.name.trim() ? payload.name.trim() : undefined;
            const boardId = typeof payload.boardId === 'string' ? payload.boardId : undefined;
            const hero = typeof payload.deckId === 'string' ? payload.deckId : undefined;
            const password = typeof payload.password === 'string' && payload.password ? payload.password : undefined;
            const setupData: Record<string, unknown> = {
                ...(roomName ? { roomName } : {}),
                ...(boardId ? { boardId } : {}),
                ...(hero ? { hero } : {}),
                ...(password ? { password } : {}),
                ...(typeof payload.timerMode === 'string' ? { timerMode: payload.timerMode } : {}),
                ownerKey: identity.ownerKey,
                ownerType: identity.ownerType,
                ...(identity.guestId ? { guestId: identity.guestId } : {}),
            };
            const created = await matchApi.createMatch(
                GAME_ID,
                {
                    numPlayers: Number(payload.numPlayers) === 4 ? 4 : 2,
                    setupData,
                    playerName: identity.playerName,
                    forceReplaceOwnerRoom: true,
                },
                identity.token ? { headers: { Authorization: `Bearer ${identity.token}` } } : undefined,
            );
            const matchId = created.matchID;
            if (!matchId) throw new Error('create_match_failed');
            let credentials = created.ownerCredentials;
            const ownerPlayerId = created.ownerPlayerID || '0';
            if (!credentials) {
                const claimResult = await claimSeat(GAME_ID, matchId, ownerPlayerId, {
                    token: identity.token,
                    guestId: identity.guestId,
                    playerName: identity.playerName,
                });
                if (!claimResult.success || !claimResult.credentials) {
                    throw new Error(claimResult.error || 'claim_seat_failed');
                }
                credentials = claimResult.credentials;
            }
            persistMatchCredentials(matchId, {
                playerID: ownerPlayerId,
                credentials,
                matchID: matchId,
                gameName: GAME_ID,
                playerName: identity.playerName,
            });
            setOwnerActiveMatch({
                matchID: matchId,
                gameName: GAME_ID,
                ownerKey: identity.ownerKey,
                ownerType: identity.ownerType,
            });
            lobbySocket.requestRefresh(GAME_ID);
            options.onNavigateToMatch(matchId, ownerPlayerId, hero);
            return { roomId: matchId };
        }

        if (cmd === 'join_lobby_game') {
            const roomIdOrCode = typeof payload.roomIdOrCode === 'string' ? payload.roomIdOrCode.trim() : '';
            if (!roomIdOrCode) throw new Error('room_not_found');
            const identity = getIdentity();
            const hero = typeof payload.deckId === 'string' ? payload.deckId : undefined;
            const password = typeof payload.password === 'string' && payload.password ? payload.password : undefined;
            const existing = latestMatches.find(m => m.matchID === roomIdOrCode);
            if (existing?.isLocked && !password) {
                throw new Error('wrong_password');
            }
            if (existing?.ownerKey && existing.ownerKey === identity.ownerKey) {
                const claimResult = await claimSeat(GAME_ID, roomIdOrCode, '0', {
                    token: identity.token,
                    guestId: identity.guestId,
                    playerName: identity.playerName,
                });
                if (claimResult.success && claimResult.credentials) {
                    persistMatchCredentials(roomIdOrCode, {
                        playerID: '0',
                        credentials: claimResult.credentials,
                        matchID: roomIdOrCode,
                        gameName: GAME_ID,
                        playerName: identity.playerName,
                    });
                    options.onNavigateToMatch(roomIdOrCode, '0', hero);
                    return { roomId: roomIdOrCode };
                }
            }
            try {
                const joinData: Record<string, unknown> = {
                    ...(password ? { password } : {}),
                    ...(identity.guestId ? { guestId: identity.guestId } : {}),
                };
                const { playerCredentials, playerID } = await matchApi.joinMatch(GAME_ID, roomIdOrCode, {
                    playerName: identity.playerName,
                    data: Object.keys(joinData).length > 0 ? joinData : undefined,
                });
                const joinedPlayerId = playerID || '1';
                persistMatchCredentials(roomIdOrCode, {
                    playerID: joinedPlayerId,
                    credentials: playerCredentials,
                    matchID: roomIdOrCode,
                    gameName: GAME_ID,
                    playerName: identity.playerName,
                });
                options.onNavigateToMatch(roomIdOrCode, joinedPlayerId, hero);
                return { roomId: roomIdOrCode };
            } catch (error) {
                const msg = error instanceof Error ? error.message : String(error);
                if (/password|403/i.test(msg)) {
                    throw new Error('wrong_password');
                }
                throw error;
            }
        }

        throw new Error(`unsupported_command:${cmd}`);
    };

    target.dispose = () => {
        disposed = true;
        flushWaiters();
        unsubscribeLobby?.();
        unsubscribeLobby = null;
        lobbySocket.releaseConnection(LOBBY_OWNER_ID);
    };

    return target;
}
