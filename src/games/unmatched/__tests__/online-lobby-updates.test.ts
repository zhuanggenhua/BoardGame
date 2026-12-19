import { expect, it, vi } from 'vitest';
import type { LobbyMatch } from '../../../shared/lobby';

const lobby = vi.hoisted(() => ({ notify: null as null | ((matches: LobbyMatch[]) => void) }));
vi.mock('../../../services/lobbySocket', () => ({ lobbySocket: {
  acquireConnection: vi.fn(), releaseConnection: vi.fn(),
  subscribe: vi.fn((_game: string, notify: (matches: LobbyMatch[]) => void) => {
    lobby.notify = notify;
    notify([]);
    return () => { lobby.notify = null; };
  }),
} }));

import { createUnmatchedOnlineClient } from '../onlineClientAdapter';

it('首次空快照之后的新房间仍通知消费者，并保留四席容量', async () => {
  const client = createUnmatchedOnlineClient({
    getAuth: () => ({ t: ((key: string) => key) as any }),
    onNavigateToMatch: vi.fn(),
  });
  const changed = vi.fn();
  client.addEventListener('lobby_games_updated', changed);
  try {
    expect(await client.request('get_lobby_games')).toEqual({ games: [] });
    changed.mockClear();
    lobby.notify!([{
      matchID: 'four-seats', gameName: 'unmatched', totalSeats: 4,
      players: [0, 1, 2, 3].map(id => ({ id, ...(id < 3 ? { name: `Player ${id}` } : {}) })),
      createdAt: 1, updatedAt: 2, gameover: false,
    }]);
    await Promise.resolve();
    expect(changed).toHaveBeenCalledTimes(1);
    expect(await client.request('get_lobby_games')).toMatchObject({ games: [{
      roomId: 'four-seats', totalSeats: 4, playerCount: 3, status: 'waiting',
    }] });
  } finally { client.dispose(); }
});
