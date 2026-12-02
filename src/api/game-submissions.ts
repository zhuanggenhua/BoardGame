import { UGC_API_URL } from '../config/server';
import type { ExternalGameOrientation, GameRulesDocument } from '../shared/externalGames';

export interface GameSubmissionDraft {
    name: string;
    url: string;
    category: string;
    gameMode?: import('../shared/gameCategories').GameMode;
    preferredOrientation?: ExternalGameOrientation;
    bestPlayers?: number[];
    minPlayers?: number;
    maxPlayers?: number;
    durationMinutes?: number;
    author: string;
    authorProfileUrl?: string;
    description: string;
    rules: string;
}
export interface GameSubmissionRecord extends GameSubmissionDraft {
    webZipName?: string;
    rulesDocument?: GameRulesDocument;
    rulesDocuments?: GameRulesDocument[];
    submissionId: string;
    coverUrl: string;
    status: 'draft' | 'pending' | 'approved' | 'rejected';
    reviewComment: string;
    gameId?: string;
    reviewRevision?: string;
    deletionPendingAt?: string;
    updatedAt: string;
}
async function request<T>(token: string, path: string, method = 'GET', data?: GameSubmissionDraft | FormData): Promise<T> {
    const multipart = data instanceof FormData;
    const response = await fetch(`${UGC_API_URL}/submissions${path}`, {
        method,
        headers: { Authorization: `Bearer ${token}`, ...(!multipart ? { 'Content-Type': 'application/json' } : {}) },
        ...(data ? { body: multipart ? data : JSON.stringify(data) } : {}),
    });
    const body = await response.json();
    if (!response.ok) {
        const message = Array.isArray(body.message) ? body.message.join('；') : body.message || body.error;
        throw new Error(typeof message === 'string' ? message : `投稿请求失败（${response.status}）`);
    }
    return body as T;
}
export const listGameSubmissions = (token: string) => request<{ items: GameSubmissionRecord[] }>(token, '');
export const unpublishGameSubmission = (token: string, id: string) => request<{ unpublished: boolean }>(token, `/${encodeURIComponent(id)}/unpublish`, 'POST');
export const deleteGameSubmission = (token: string, id: string) => request<{ deleted: boolean }>(token, `/${encodeURIComponent(id)}`, 'DELETE');
export const saveGameSubmission = (token: string, data: GameSubmissionDraft, id?: string) => request<GameSubmissionRecord>(token, id ? `/${encodeURIComponent(id)}` : '', id ? 'PUT' : 'POST', data);
export const saveWebZipSubmission = (token: string, data: Omit<GameSubmissionDraft, 'url'>, file: File, id?: string) => {
    const form = new FormData();
    form.append('data', JSON.stringify(data));
    form.append('name', file.name);
    form.append('file', file);
    if (id) form.append('submissionId', id);
    return request<GameSubmissionRecord>(token, '/web-zip', 'POST', form);
};
export const submitGameSubmission = (token: string, id: string) => request<GameSubmissionRecord>(token, `/${encodeURIComponent(id)}/submit`, 'POST');
export const withdrawGameSubmission = (token: string, id: string) => request<GameSubmissionRecord>(token, `/${encodeURIComponent(id)}/withdraw`, 'POST');
export const uploadSubmissionCover = (token: string, id: string, file: File) => {
    const form = new FormData(); form.append('file', file);
    return request<{ coverUrl: string }>(token, `/${encodeURIComponent(id)}/cover`, 'POST', form);
};
export const uploadSubmissionRules = (token: string, id: string, file: File) => {
    const form = new FormData(); form.append('file', file);
    return request<{ rulesDocument: GameRulesDocument }>(token, `/${encodeURIComponent(id)}/rules`, 'POST', form);
};
export const removeSubmissionRules = (token: string, id: string, url?: string) => request<{ removed: boolean }>(token, `/${encodeURIComponent(id)}/rules${url ? `?url=${encodeURIComponent(url)}` : ''}`, 'DELETE');
