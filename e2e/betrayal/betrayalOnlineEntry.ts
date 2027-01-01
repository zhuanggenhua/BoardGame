import { expect, type BrowserContext, type Page } from '@playwright/test';
import { createGuestId, getGameServerBaseURL, seedMatchCredentials } from '../helpers/common';

/** 正式房间的三席代表态入口；不预置玩法结果。 */
export async function openBetrayalOnlineRoom(page: Page, context: BrowserContext, withAi = false) {
    const api = `${getGameServerBaseURL()}/games/betrayal`;
    const guest = createGuestId('betrayal-representative');
    const created = await page.request.post(`${api}/create`, { data: {
        numPlayers: 3, setupData: { guestId: guest, ownerKey: `guest:${guest}`, ownerType: 'guest',
            ...(withAi ? { enableAi: true, seatControllers: {
                '0': {type:'human'}, '1': {type:'local-ai'}, '2': {type:'local-ai'},
            } } : {}),
        },
    } });
    expect(created.ok(), await created.text()).toBe(true);
    const { matchID } = await created.json() as { matchID: string };
    const seats = [];
    for (const playerId of ['0', '1', '2']) {
        const guestId = playerId === '0' || withAi ? guest : createGuestId(`betrayal-${playerId}`);
        const joined = await page.request.post(`${api}/${matchID}/${playerId === '0' || withAi ? 'claim-seat' : 'join'}`, {
            data: { playerID: playerId, playerName: `探索者${playerId}`, guestId, data: { guestId } },
        });
        expect(joined.ok(), await joined.text()).toBe(true);
        const { playerCredentials } = await joined.json() as { playerCredentials: string };
        seats.push({ playerId, guestId, credentials: playerCredentials });
    }
    if (withAi) {
        await context.addInitScript(({ id, credentials }) => {
            localStorage.setItem('match_ai_creds_' + id, JSON.stringify(credentials));
        }, { id: matchID, credentials: Object.fromEntries(seats.slice(1).map(s => [s.playerId, s.credentials])) });
    }
    await context.addInitScript(guests => {
        const id = guests[new URLSearchParams(location.search).get('playerID') ?? '0'] ?? guests['0'];
        localStorage.setItem('guest_id', id);
        sessionStorage.setItem('guest_id', id);
    }, Object.fromEntries(seats.map(s => [s.playerId, s.guestId])));
    await seedMatchCredentials(page, 'betrayal', matchID, '0', seats[0].credentials);
    await page.goto(`/play/betrayal/match/${matchID}?playerID=0`, { waitUntil: 'domcontentloaded' });
    return { matchId: matchID, seats };
}
