import { UGC_API_URL } from '../config/server';
import type { CreatorClaim, ExternalGame, ExternalGameFields, ExternalPlayHistory, GameRulesDocument } from '../shared/externalGames';
import type { GameSubmissionRecord } from './game-submissions';
import type { ExternalRoomListing, ExternalRoomSettings, ExternalRoomView, ExternalWaitingRoomListing } from '../shared/externalRoom';

export const createCreatorChangelog = (token: string, gameId: string, title: string, content: string) =>
    request<{ id: string }>(`/creator-changelogs/${encodeURIComponent(gameId)}`, { token, method: 'POST', data: { gameId, title, content } });

export class ExternalApiError extends Error {
    readonly status: number;
    readonly code?: string;

    constructor(message: string, status: number, code?: string) {
        super(message);
        this.status = status;
        this.code = code;
    }
}

async function request<T>(path: string, options: { token?: string | null; guestKey?: string; method?: string; data?: unknown; keepalive?: boolean } = {}): Promise<T> {
    const multipart = options.data instanceof FormData;
    const response = await fetch(`${UGC_API_URL}${path}`, {
        method: options.method ?? 'GET',
        headers: { ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
            ...(options.guestKey ? { 'X-External-Room-Guest': options.guestKey } : {}),
            ...(options.data && !multipart ? { 'Content-Type': 'application/json' } : {}) },
        ...(options.data ? { body: multipart ? options.data as FormData : JSON.stringify(options.data) } : {}),
        keepalive: options.keepalive,
    });
    const body = await response.json();
    if (!response.ok) {
        const message = Array.isArray(body.message) ? body.message.join('；') : body.message || body.error;
        throw new ExternalApiError(typeof message === 'string' ? message : `请求失败（${response.status}）`, response.status,
            typeof body.code === 'string' ? body.code : undefined);
    }
    return body as T;
}
const id = (value: string) => encodeURIComponent(value);
export const getExternalPlayTotals = () => request<{ millisecondsByGameId: Record<string, number> }>('/external-games/play-totals');
export const unpublishReviewedGame = (token: string, gameId: string) =>
    request<{ unpublished: boolean }>(`/creator-review/games/${id(gameId)}/unpublish`, { token, method: 'POST' });
export const deleteReviewedGame = (token: string, gameId: string) =>
    request<{ deleted: boolean }>(`/creator-review/games/${id(gameId)}`, { token, method: 'DELETE' });
export type ExternalRoomIdentity = { token?: string | null; guestKey?: string };
export const createExternalRoom = (identity: ExternalRoomIdentity, data: { gameId: string; capacity?: number; expectedEntry: string; settings: ExternalRoomSettings; roomName?: string; password?: string }) =>
    request<ExternalRoomView>('/external-rooms', { ...identity, method: 'POST', data });
export const joinExternalRoom = (
    identity: ExternalRoomIdentity,
    roomId: string,
    options?: string | { password?: string; inviteToken?: string },
) => {
    const payload = typeof options === 'string'
        ? { password: options }
        : options && (options.password !== undefined || options.inviteToken !== undefined)
            ? options
            : undefined;
    return request<ExternalRoomView>(`/external-rooms/${id(roomId)}/join`, {
        ...identity,
        method: 'POST',
        ...(payload ? { data: payload } : {}),
    });
};
export const readExternalRoom = (identity: ExternalRoomIdentity, roomId: string) =>
    request<ExternalRoomView>(`/external-rooms/${id(roomId)}`, identity);
export const getExternalRoomEntry = (roomId: string) =>
    request<{ gameId: string; native: boolean }>(`/external-rooms/${id(roomId)}/entry`);
export const externalRoomAction = (identity: ExternalRoomIdentity, roomId: string, data: Record<string, unknown>) =>
    request<ExternalRoomView>(`/external-rooms/${id(roomId)}/action`, { ...identity, method: 'POST', data, keepalive: data.type === 'ready' });
export const submitExternalResult = (identity: ExternalRoomIdentity, roomId: string, results: { seatId: string; score: number }[]) =>
    request<{ recorded: boolean }>(`/external-results/${id(roomId)}`, { ...identity, method: 'POST', data: { results } });
export const getExternalLeaderboard = (gameId: string) => request<{ leaderboard: { name: string; score: number; games: number }[] }>(`/external-results/${id(gameId)}`);
export const leaveExternalRoom = (identity: ExternalRoomIdentity, roomId: string) =>
    request<{ left: true }>(`/external-rooms/${id(roomId)}`, { ...identity, method: 'DELETE', keepalive: true });
const upload = (file: File) => { const data = new FormData(); data.append('file', file); return data; };
export const listExternalGames = () => request<{ items: ExternalGame[] }>('/external-games');
export const recordExternalDiscoveryView = (token: string, gameId: string) =>
    request<{ recorded: boolean }>(`/external-games/${id(gameId)}/discovery-view`, { token, method: 'POST' });
type NativeRoomIdentity = ExternalRoomIdentity;
export const listExternalRooms = (gameId: string) =>
    request<{ rooms: ExternalRoomListing[] }>(`/external-rooms?gameId=${id(gameId)}`);
export const listWaitingExternalRooms = () =>
    request<{ rooms: ExternalWaitingRoomListing[] }>('/external-rooms/waiting');
export const publishNativeExternalRoom = (identity: NativeRoomIdentity, gameId: string, capacity: number, nativeName: string, expectedEntry: string) =>
    request<ExternalRoomView>('/external-rooms', { ...identity, method: 'POST', data: { gameId, capacity, nativeName, expectedEntry } });
export const joinNativeExternalRoom = (identity: NativeRoomIdentity, roomId: string) =>
    request<ExternalRoomView>(`/external-rooms/${id(roomId)}/join`, { ...identity, method: 'POST', data: { native: true } });
export const readNativeExternalRoom = (identity: NativeRoomIdentity, roomId: string) =>
    request<ExternalRoomView>(`/external-rooms/${id(roomId)}`, identity);
export const sendNativeExternalRoomAction = (identity: NativeRoomIdentity, roomId: string, data: Record<string, unknown>) =>
    request<ExternalRoomView>(`/external-rooms/${id(roomId)}/action`, { ...identity, method: 'POST', data, keepalive: data.type === 'start' });
export const leaveNativeExternalRoom = (identity: NativeRoomIdentity, roomId: string) =>
    request<{ left: true }>(`/external-rooms/${id(roomId)}`, { ...identity, method: 'DELETE', keepalive: true });
export const getExternalGame = (gameId: string) => request<ExternalGame>(`/external-games/${id(gameId)}`);
export const getOwnedGame = (token: string, gameId: string) => request<ExternalGame>(`/external-games/mine/${id(gameId)}`, { token });
export const listOwnedGames = (token: string) => request<{ items: ExternalGame[] }>('/external-games/mine', { token });
export const updateOwnedGame = (token: string, gameId: string, data: ExternalGameFields & { published: boolean }) =>
    request<ExternalGame>(`/external-games/${id(gameId)}`, { token, method: 'PUT', data });
export const uploadOwnedCover = (token: string, gameId: string, file: File) =>
    request<{ coverUrl: string }>(`/external-games/${id(gameId)}/cover`, { token, method: 'POST', data: upload(file) });
export const uploadOwnedRules = (token: string, gameId: string, file: File) =>
    request<{ rulesDocument: GameRulesDocument }>(`/external-games/${id(gameId)}/rules`, { token, method: 'POST', data: upload(file) });
export const removeOwnedRules = (token: string, gameId: string, url?: string) => request<{ removed: boolean }>(`/external-games/${id(gameId)}/rules${url ? `?url=${encodeURIComponent(url)}` : ''}`, { token, method: 'DELETE' });
export const listCreatorClaims = (token: string) => request<{ items: CreatorClaim[] }>('/creator-claims', { token });
export const createCreatorClaim = (token: string, data: { gameId: string; profileUrl: string; explanation: string }) =>
    request<CreatorClaim>('/creator-claims', { token, method: 'POST', data });
export const uploadClaimEvidence = (token: string, claimId: string, file: File) =>
    request<CreatorClaim>(`/creator-claims/${id(claimId)}/evidence`, { token, method: 'POST', data: upload(file) });
export const submitCreatorClaim = (token: string, claimId: string) => request<CreatorClaim>(`/creator-claims/${id(claimId)}/submit`, { token, method: 'POST' });
export const withdrawCreatorClaim = (token: string, claimId: string) => request<CreatorClaim>(`/creator-claims/${id(claimId)}/withdraw`, { token, method: 'POST' });
export const startExternalSession = (token: string, gameId: string) => request<{ sessionId: string }>(`/external-games/${id(gameId)}/sessions`, { token, method: 'POST' });
export const updateExternalSession = (token: string, sessionId: string, data: { sequence: number; active: boolean; elapsedMs: number; offsetMs: number; ended?: boolean }) =>
    request<{ accepted: boolean; duplicate?: boolean }>(`/external-games/sessions/${id(sessionId)}`, { token, method: 'PUT', data, keepalive: true });
export const getExternalHistory = (token: string) => request<ExternalPlayHistory>('/external-games/history', { token });
export interface CreatorReviewQueue { submissions: GameSubmissionRecord[]; claims: CreatorClaim[]; games: (ExternalGame & { submissionId?: string; uploadedAt?: string | null; currentOwnerName?: string | null })[]; }
export const getCreatorReviewQueue = (token: string) => request<CreatorReviewQueue>('/creator-review', { token });
export const reviewSubmission = (token: string, submissionId: string, data: { decision: 'approved' | 'rejected'; comment?: string; revision: string }) =>
    request<GameSubmissionRecord>(`/creator-review/submissions/${id(submissionId)}`, { token, method: 'POST', data });
export const reviewClaim = (token: string, claimId: string, data: { decision: 'approved' | 'rejected'; comment: string; evidenceDigest: string; profileControlVerified: boolean; gameRelationshipVerified: boolean }) =>
    request<CreatorClaim>(`/creator-review/claims/${id(claimId)}`, { token, method: 'POST', data });
export async function getClaimEvidence(token: string, claimId: string, admin = false) {
    const path = admin ? `/creator-review/claims/${id(claimId)}/evidence` : `/creator-claims/${id(claimId)}/evidence`;
    const response = await fetch(`${UGC_API_URL}${path}`, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
    if (!response.ok) throw new Error('认证截图读取失败');
    return response.blob();
}
