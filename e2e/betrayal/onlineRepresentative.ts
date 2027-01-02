import { expect, type BrowserContext, type Page } from '@playwright/test';
import msgpackParser from 'socket.io-msgpack-parser';
import type { EventStreamEntry, MatchState } from '../../src/engine/types';
import { createTrackedRandom } from '../../src/engine/transport/trackedRandom';
import type { BetrayalCore } from '../../src/games/betrayal/game';
import { rollBetrayalDicePips } from '../../src/games/betrayal/diceRules';
import { syncCurrentExplorerProjection } from '../../src/games/betrayal/coreStateModel';
import { createGuestId, getGameServerBaseURL, seedMatchCredentials } from '../helpers/common';
import { getMatchState, injectMatchState } from '../helpers/state-injection';
import { waitForBetrayalPageReady } from './betrayalTestHelpers';

/** 建立正式联机房间，以服务端权威状态准备局部代表态。 */
export async function openBetrayalOnlineRepresentative(page: Page, context: BrowserContext, playerId: string) {
    const ids = ['0', '1', '2'];
    const guests = Object.fromEntries(ids.map(id => [id, createGuestId(`betrayal-representative-${id}`)]));
    await context.addInitScript(guest => {
        localStorage.setItem('guest_id', guest);
        sessionStorage.setItem('guest_id', guest);
    }, guests[playerId]);
    const base = `${getGameServerBaseURL()}/games/betrayal`;
    const created = await page.request.post(`${base}/create`, { data: {
        numPlayers: ids.length, setupData: { guestId: guests['0'], ownerKey: `guest:${guests['0']}`, ownerType: 'guest' },
    } });
    expect(created.ok(), `创建房间失败：${created.status()}`).toBe(true);
    const { matchID } = await created.json() as { matchID: string };
    const credentials: Record<string, string> = {};
    for (const id of ids) {
        const joined = await page.request.post(`${base}/${matchID}/${id === '0' ? 'claim-seat' : 'join'}`, {
            data: { playerID: id, playerName: `玩家${id}`, guestId: guests[id], data: { guestId: guests[id] } },
        });
        expect(joined.ok(), `席位 ${id} 加入失败：${joined.status()}`).toBe(true);
        credentials[id] = (await joined.json() as { playerCredentials: string }).playerCredentials;
    }
    let seed = '';
    page.on('websocket', socket => {
        if (!socket.url().includes('socket.io')) return;
        const decoder = new msgpackParser.Decoder();
        decoder.on('decoded', (packet: { nsp?: string; data?: unknown[] }) => {
            if (packet.nsp === '/game' && packet.data?.[0] === 'state:sync' && packet.data[1] === matchID) {
                seed = (packet.data[4] as { seed?: string } | null)?.seed ?? seed;
            }
        });
        socket.on('framereceived', ({ payload }) => { if (typeof payload !== 'string' && !seed) decoder.add(payload); });
    });
    await seedMatchCredentials(context, 'betrayal', matchID, playerId, credentials[playerId]);
    await page.goto(`/play/betrayal/match/${matchID}?playerID=${playerId}`, { waitUntil: 'domcontentloaded' });
    await waitForBetrayalPageReady(page);
    const access = { playerId, credentials: credentials[playerId] };
    return {
        async joinSeat(other: Page, id: string) {
            await other.context().addInitScript(guest => {
                localStorage.setItem('guest_id', guest);
                sessionStorage.setItem('guest_id', guest);
            }, guests[id]);
            await seedMatchCredentials(other.context(), 'betrayal', matchID, id, credentials[id]);
            await other.goto(new URL(`/play/betrayal/match/${matchID}?playerID=${id}`, page.url()).href);
            await waitForBetrayalPageReady(other);
        },
        async readCore() {
            return (await getMatchState(matchID, page, access) as MatchState<BetrayalCore>).core;
        },
        async setCore(core: BetrayalCore, successfulSpeedRoll: boolean | ((pips: number[]) => boolean) = false, sampleCount?: number) {
            let randomCursor: number | undefined;
            if (successfulSpeedRoll) {
                await expect.poll(() => seed, { timeout: 15000 }).not.toBe('');
                for (let cursor = 0; cursor < 20000; cursor++) {
                    const { random } = createTrackedRandom(seed, cursor);
                    const count = core.currentExplorer.traits.speed;
                    const matches = typeof successfulSpeedRoll === 'function'
                        ? successfulSpeedRoll(rollBetrayalDicePips(random, sampleCount ?? count + 1))
                        : rollBetrayalDicePips(random, count).reduce((sum, pip) => sum + pip, 0) >= 6;
                    if (matches) {
                        randomCursor = cursor;
                        break;
                    }
                }
                if (randomCursor === undefined) throw new Error('未找到满足指定检定的随机段');
            }
            const state = await getMatchState(matchID, page, access) as MatchState<BetrayalCore>;
            await injectMatchState(matchID, {
                ...state, core: syncCurrentExplorerProjection(core),
                sys: { ...state.sys, turnOrder: core.playerIds, currentPlayerIndex: core.playerIds.indexOf(core.currentPlayer) },
            }, page, access, { randomCursor });
        },
        async appendEvents(events: Array<{ type: string; payload: unknown; timestamp?: number }>) {
            const state = await getMatchState(matchID, page, access) as MatchState<BetrayalCore>;
            const stream = state.sys.eventStream;
            const nextId = stream.nextId ?? stream.entries.length;
            const entries: EventStreamEntry[] = events.map((event, index) => ({
                id: nextId + index,
                event: {
                    type: event.type,
                    payload: event.payload,
                    timestamp: event.timestamp ?? Date.now(),
                },
            }));
            await injectMatchState(matchID, {
                ...state,
                sys: {
                    ...state.sys,
                    eventStream: {
                        ...stream,
                        entries: [...stream.entries, ...entries],
                        nextId: nextId + entries.length,
                    },
                },
            }, page, access);
        },
    };
}
