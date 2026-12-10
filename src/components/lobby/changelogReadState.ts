import type { GameChangelogItem } from './gameDetailsContent';

// 保存每条已读记录的版本；服务端新增或编辑日志后重新提示。
const storageKey = (gameId: string) => `boardgame:changelog-read:${gameId}`;
const sessionReads = new Map<string, string>();

export function changelogRevision(items: GameChangelogItem[]): string {
    return JSON.stringify(items.map(item => [item.id, item.updatedAt, item.publishedAt]).sort((a, b) => String(a[0]).localeCompare(String(b[0]))));
}

export function hasUnreadChangelog(gameId: string, items: GameChangelogItem[]): boolean {
    if (!items.length) return false;
    let read: string | null | undefined;
    try { read = localStorage.getItem(storageKey(gameId)); } catch { /* 当前会话仍可标记已读 */ }
    read = sessionReads.get(gameId) ?? read;
    return read !== changelogRevision(items);
}

export function markChangelogRead(gameId: string, items: GameChangelogItem[]): void {
    const revision = changelogRevision(items);
    sessionReads.set(gameId, revision);
    try { localStorage.setItem(storageKey(gameId), revision); } catch { /* 当前会话仍可标记已读 */ }
}
