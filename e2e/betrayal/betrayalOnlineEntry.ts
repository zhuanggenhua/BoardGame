import { expect, type BrowserContext, type Page } from '@playwright/test';
import { createGuestId, getGameServerBaseURL, seedMatchCredentials } from '../helpers/common';

/** 正式房间的三席代表态入口；不预置玩法结果。 */
export async function openBetrayalOnlineRoom(page: Page, context: BrowserContext) {
    const api = `${getGameServerBaseURL()}/games/betrayal`;
    const guest = createGuestId('betrayal-representative');
    await context.addInitScript(id => {
        localStorage.setItem('guest_id', id);
        sessionStorage.setItem('guest_id', id);
    }, guest);
    const created = await page.request.post(`${api}/create`, { data: {
        numPlayers: 3, setupData: { guestId: guest, ownerKey: `guest:${guest}`, ownerType: 'guest' },
    } });
    expect(created.ok(), await created.text()).toBe(true);
    const { matchID } = await created.json() as { matchID: string };
    const seats = [];
    for (const playerId of ['0', '1', '2']) {
        const guestId = playerId === '0' ? guest : createGuestId(`betrayal-${playerId}`);
        const joined = await page.request.post(`${api}/${matchID}/${playerId === '0' ? 'claim-seat' : 'join'}`, {
            data: { playerID: playerId, playerName: `探索者${playerId}`, guestId, data: { guestId } },
        });
        expect(joined.ok(), await joined.text()).toBe(true);
        const { playerCredentials } = await joined.json() as { playerCredentials: string };
        seats.push({ playerId, guestId, credentials: playerCredentials });
    }
    await seedMatchCredentials(page, 'betrayal', matchID, '0', seats[0].credentials);
    await page.goto(`/play/betrayal/match/${matchID}?playerID=0`, { waitUntil: 'domcontentloaded' });
    return { matchId: matchID, seats };
}
