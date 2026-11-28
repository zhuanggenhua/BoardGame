import { UGC_API_URL } from '../config/server';

export interface GameLikes { counts: Record<string, number>; liked: string[] }

export async function getGameLikes(token?: string | null): Promise<GameLikes> {
    const response = await fetch(`${UGC_API_URL}/game-likes`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    if (!response.ok) throw new Error('点赞数据加载失败');
    return response.json() as Promise<GameLikes>;
}

export async function setGameLike(token: string, gameId: string, liked: boolean): Promise<void> {
    const response = await fetch(`${UGC_API_URL}/game-likes/${encodeURIComponent(gameId)}`, {
        method: liked ? 'PUT' : 'DELETE', headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) throw new Error('点赞操作失败，请重试');
}
