import { expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import msgpackParser from 'socket.io-msgpack-parser';
import type { MatchState } from '../../src/engine/types';
import type { BetrayalCore } from '../../src/games/betrayal/game';
import { createTrackedRandom } from '../../src/engine/transport/trackedRandom';
import { rollBetrayalDicePips } from '../../src/games/betrayal/diceRules';
import { createGuestId, getGameServerBaseURL, initContext, seedMatchCredentials } from '../helpers/common';
import { getMatchState, injectMatchState } from '../helpers/state-injection';
import { initBetrayalContext, saveScreenshot, warmBetrayalFrontend } from './betrayalTestHelpers';
import { verifyMirrorMonsterTieAndAttack } from './mirrorMonsterCoverage';
import { verifyMirrorCurse } from './mirrorCurseCoverage';
import { verifyMirrorEventRoom } from './mirrorEventRoomCoverage';
import { verifyMirrorOnlineDefeat } from './mirrorOnlineDefeat';

function trackReceivedSecrets(page: Page) {
  const result = { packets: 0, leaks: [] as string[] };
  page.on('websocket', (socket) => {
    if (!socket.url().includes('socket.io')) return;
    const decoder = new msgpackParser.Decoder();
    decoder.on('decoded', (packet: unknown) => {
      result.packets += 1;
      const seen = new WeakSet<object>();
      const visit = (value: unknown, path: string) => {
        if (!value || typeof value !== 'object' || seen.has(value)) return;
        seen.add(value);
        for (const [key, child] of Object.entries(value)) {
          if (key === 'secretCombination' && child !== null && child !== undefined) result.leaks.push(`${path}.${key}`);
          visit(child, `${path}.${key}`);
        }
      };
      visit(packet, 'packet');
    });
    socket.on('framereceived', ({ payload }) => { if (typeof payload !== 'string') decoder.add(payload); });
  });
  return result;
}

/** 在正式在线房间中验证各席和旁观者收到的 7 号作祟状态。 */
export async function verifyMirrorOnlinePrivacy(browser: Browser, baseURL: string | undefined, source: BetrayalCore, mode: 'all' | 'defeat' = 'all') {
  const contexts: BrowserContext[] = [];
  let seed = '';
  const seats = [
    { id: '0', explorer: 'isa-valencia' },
    { id: '1', explorer: 'anita-hernandez' },
    { id: '2', explorer: 'father-warren-leung' },
  ];
  try {
    const players: Array<{ id: string; explorer: string; guest: string; context: BrowserContext; page: Page; credentials: string }> = [];
    const packetAudit = new Map<Page, ReturnType<typeof trackReceivedSecrets>>();
    for (const seat of seats) {
      const context = await browser.newContext({ baseURL, viewport: { width: 1600, height: 900 } });
      context.setDefaultTimeout(15000);
      contexts.push(context);
      await initContext(context, { storageKey: `__mirror_online_${seat.id}`, locale: 'zh-CN' });
      await initBetrayalContext(context);
      const guest = createGuestId(`mirror-privacy-${seat.id}`);
      await context.addInitScript((id) => { localStorage.setItem('guest_id', id); sessionStorage.setItem('guest_id', id); }, guest);
      const page = await context.newPage();
      if (seat.id === '0') page.on('websocket', (socket) => {
        if (!socket.url().includes('socket.io')) return;
        const decoder = new msgpackParser.Decoder();
        decoder.on('decoded', (packet: { data?: unknown[] }) => {
          if (packet.data?.[0] !== 'state:sync') return;
          const random = packet.data[4] as { seed?: string } | null;
          if (random?.seed) seed = random.seed;
        });
        socket.on('framereceived', ({ payload }) => { if (typeof payload !== 'string') decoder.add(payload); });
      });
      if (seat.id !== '0') packetAudit.set(page, trackReceivedSecrets(page));
      players.push({ ...seat, guest, context, page, credentials: '' });
    }
    const host = players[0]!;
    await warmBetrayalFrontend(host.context);
    const api = `${getGameServerBaseURL()}/games/betrayal`;
    const created = await host.page.request.post(`${api}/create`, { data: {
      numPlayers: 3, setupData: { guestId: host.guest, ownerKey: `guest:${host.guest}`, ownerType: 'guest' },
    } });
    expect(created.ok(), await created.text()).toBe(true);
    const { matchID } = await created.json() as { matchID: string };
    for (const player of players) {
      const joined = await player.page.request.post(`${api}/${matchID}/${player.id === '0' ? 'claim-seat' : 'join'}`, {
        data: { playerID: player.id, playerName: `探索者${player.id}`, guestId: player.guest, data: { guestId: player.guest } },
      });
      expect(joined.ok(), await joined.text()).toBe(true);
      player.credentials = (await joined.json() as { playerCredentials: string }).playerCredentials;
      await seedMatchCredentials(player.context, 'betrayal', matchID, player.id, player.credentials);
      await player.page.goto(`/play/betrayal/match/${matchID}?playerID=${player.id}`, { waitUntil: 'domcontentloaded' });
      await expect(player.page.getByTestId('betrayal-character-select-screen')).toBeVisible({ timeout: 45000 });
    }
    const access = { playerId: '0', credentials: host.credentials };
    const read = async () => await getMatchState(matchID, host.page, access) as MatchState<BetrayalCore>;
    for (const player of players) {
      await player.page.getByTestId('betrayal-character-selection-grid').getByTestId(`betrayal-character-card-${player.explorer}`).click();
      await expect.poll(async () => (await read()).core.selectedExplorerByPlayerId[player.id]).toBe(player.explorer);
      await player.page.getByTestId('betrayal-character-confirm').click();
      await expect.poll(async () => (await read()).core.readyPlayerIds.includes(player.id)).toBe(true);
    }
    await host.page.getByTestId('betrayal-character-scenario-button').click();
    await host.page.getByTestId('betrayal-scenario-option-mummy-rampage').click();
    await host.page.getByTestId('betrayal-scenario-select-current').click();
    for (const player of players.slice(1)) await player.page.getByTestId('betrayal-character-confirm').click();
    const start = host.page.getByTestId('betrayal-character-confirm');
    if (await start.isVisible()) await start.click();
    for (const player of players) {
      const opening = player.page.getByTestId('betrayal-start-scenario-opening-continue');
      await expect.poll(async () => await opening.isVisible() || await player.page.getByTestId('betrayal-three-map-canvas').isVisible(), { timeout: 30000 }).toBe(true);
      if (await opening.isVisible()) await opening.click();
      await expect(player.page.getByTestId('betrayal-board')).toBeVisible();
    }
    const state = await read();
    if (mode === 'defeat') {
      await expect.poll(() => seed, { timeout: 30000 }).not.toBe('');
      const injectDefeat = async (_page: Page, next: BetrayalCore) => {
        const hero = next.otherExplorers.find((item) => item.playerId === '1')!;
        let cursor = -1;
        for (let candidate = 0; candidate < 1000; candidate += 1) {
          const { random } = createTrackedRandom(seed, candidate);
          const attack = rollBetrayalDicePips(random, 6).reduce((sum, pip) => sum + pip, 0);
          const defense = rollBetrayalDicePips(random, hero.traits.sanity).reduce((sum, pip) => sum + pip, 0);
          if (attack - defense === 1) { cursor = candidate; break; }
        }
        expect(cursor).toBeGreaterThanOrEqual(0);
        next.seatControllers = Object.fromEntries(next.playerIds.map((id) => [id, { type: 'human' as const }]));
        const current = await read();
        await injectMatchState(matchID, { ...current, core: next, sys: {
          ...current.sys, turnOrder: next.playerIds, currentPlayerIndex: next.playerIds.indexOf(next.currentPlayer),
        } }, undefined, access, { randomCursor: cursor });
        for (const player of players.slice(0, 2)) {
          await expect.poll(async () => player.page.evaluate(() => {
            const state = (window as Window & { __BG_TEST_HARNESS__?: { state?: { get?: () => { core: BetrayalCore } } } }).__BG_TEST_HARNESS__?.state?.get?.();
            const hero = [state?.core.currentExplorer, ...(state?.core.otherExplorers ?? [])].find((item) => item?.playerId === '1');
            return { player: state?.core.currentPlayer, sanity: hero?.traitTracks.sanity.position };
          })).toEqual({ player: '0', sanity: hero.traitTracks.sanity.position });
        }
      };
      await verifyMirrorOnlineDefeat(host.page, players[1]!.page, source, injectDefeat, async () => (await read()).core);
      return;
    }
    const core = structuredClone(source);
    core.seatControllers = Object.fromEntries(core.playerIds.map((id) => [id, { type: 'human' as const }]));
    await injectMatchState(matchID, { ...state, core, sys: {
      ...state.sys, turnOrder: core.playerIds, currentPlayerIndex: core.playerIds.indexOf(core.currentPlayer),
    } }, undefined, access);

    const spectatorContext = await browser.newContext({ baseURL, viewport: { width: 1600, height: 900 } });
    spectatorContext.setDefaultTimeout(15000);
    contexts.push(spectatorContext);
    await initContext(spectatorContext, { storageKey: '__mirror_spectator', locale: 'zh-CN' });
    await initBetrayalContext(spectatorContext);
    const spectator = await spectatorContext.newPage();
    packetAudit.set(spectator, trackReceivedSecrets(spectator));
    await spectator.goto(`/play/betrayal/match/${matchID}?spectate=1`, { waitUntil: 'domcontentloaded' });
    const all = [host.page, players[1]!.page, spectator];
    const names = ['revealer', 'hero', 'spectator'];
    for (let index = 0; index < all.length; index += 1) {
      const page = all[index]!;
      await expect(page.getByTestId('betrayal-board')).toBeVisible({ timeout: 45000 });
      const returnToBoard = page.getByRole('button', { name: '返回牌桌' });
      if (await returnToBoard.isVisible()) await returnToBoard.click();
      await expect.poll(async () => page.evaluate(() => {
        const state = (window as Window & { __BG_TEST_HARNESS__?: { state?: { get?: () => { core: BetrayalCore } } } }).__BG_TEST_HARNESS__?.state?.get?.();
        return state?.core.scenarioRuntime.uponReflection?.revealerPlayerId ?? null;
      }), { timeout: 30000 }).toBe('0');
      const visibleSecret = await page.evaluate(() => {
        const state = (window as Window & { __BG_TEST_HARNESS__?: { state?: { get?: () => { core: BetrayalCore } } } }).__BG_TEST_HARNESS__?.state?.get?.();
        return state?.core.scenarioRuntime.uponReflection?.secretCombination ?? null;
      });
      if (index === 0) {
        expect(visibleSecret).toEqual(core.scenarioRuntime.uponReflection?.secretCombination);
        await expect(page.getByTestId('betrayal-mirror-secret')).toBeVisible();
      }
      else {
        expect(visibleSecret).toBeNull();
        await expect(page.getByTestId('betrayal-mirror-secret')).toHaveCount(0);
        const exposedSecrets = await page.evaluate(() => {
          const root = (window as Window & { __BG_TEST_HARNESS__?: { state?: { get?: () => unknown } } }).__BG_TEST_HARNESS__?.state?.get?.();
          const paths: string[] = [];
          const visit = (value: unknown, path: string) => {
            if (!value || typeof value !== 'object') return;
            for (const [key, child] of Object.entries(value)) {
              if (key === 'secretCombination' && child !== null && child !== undefined) paths.push(`${path}.${key}`);
              visit(child, `${path}.${key}`);
            }
          };
          visit(root, 'state');
          return paths;
        });
        expect(exposedSecrets).toEqual([]);
      }
      await saveScreenshot(page, `temp/betrayal-p3-mirror-online-${names[index]}.jpg`);
    }
    const mirror = host.page.getByTestId('betrayal-mirror-haunt');
    await mirror.getByLabel('镜中提示事件牌').selectOption('断手');
    await mirror.getByLabel('镜中提示目标').selectOption('1');
    await mirror.getByRole('button', { name: '给予镜中提示' }).click();
    await expect(players[1]!.page.getByTestId('betrayal-mirror-received-hint')).toContainText('断手');
    await expect(players[1]!.page.getByTestId('betrayal-mirror-received-hint')).toContainText(core.eventOrder.find((card) => card.name === '断手')!.description ?? '断手');
    await players[1]!.page.getByTestId('betrayal-mirror-received-hint').getByTestId('card-preview-tooltip-anchor').hover();
    await expect(players[1]!.page.getByTestId('card-preview-tooltip')).toBeVisible();
    await saveScreenshot(players[1]!.page, 'temp/betrayal-p3-mirror-online-received-hint.jpg');
    for (const audit of packetAudit.values()) {
      expect(audit.packets).toBeGreaterThan(0);
      expect(audit.leaks).toEqual([]);
    }
    await expect.poll(() => seed, { timeout: 15000 }).not.toBe('');
    const injectMonster = async (_page: Page, next: BetrayalCore) => {
      const hero = next.otherExplorers.find((item) => item.playerId === '1')!;
      let cursor = -1;
      for (let candidate = 0; candidate < 1000; candidate += 1) {
        const { random } = createTrackedRandom(seed, candidate);
        const attack = rollBetrayalDicePips(random, 6).reduce((sum, pip) => sum + pip, 0);
        const defense = rollBetrayalDicePips(random, hero.traits.sanity).reduce((sum, pip) => sum + pip, 0);
        if (attack > defense && attack - defense <= 2) { cursor = candidate; break; }
      }
      expect(cursor, '正式随机流应有造成精神伤害的骰段').toBeGreaterThanOrEqual(0);
      next.seatControllers = Object.fromEntries(next.playerIds.map((id) => [id, { type: 'human' as const }]));
      const current = await read();
      await injectMatchState(matchID, { ...current, core: next, sys: {
        ...current.sys, turnOrder: next.playerIds, currentPlayerIndex: next.playerIds.indexOf(next.currentPlayer),
      } }, undefined, access, { randomCursor: cursor });
      const targetMonsterId = next.monsters.find((item) => item.definitionId === 'upon-reflection-mirror-being')!.id;
      await expect.poll(async () => host.page.evaluate((id) => {
        const state = (window as Window & { __BG_TEST_HARNESS__?: { state?: { get?: () => { core: BetrayalCore } } } }).__BG_TEST_HARNESS__?.state?.get?.();
        return { player: state?.core.currentPlayer, moves: state?.core.scenarioRuntime.monsterTurn?.moveRemainingById[id] };
      }, targetMonsterId)).toEqual({ player: '0', moves: next.scenarioRuntime.monsterTurn?.moveRemainingById[targetMonsterId] });
    };
    await verifyMirrorMonsterTieAndAttack(host.page, source, injectMonster, async () => (await read()).core, { online: true });
    const rollContinue = host.page.getByTestId('betrayal-roll-continue');
    await expect(rollContinue).toBeVisible();
    await expect(rollContinue).toBeEnabled();
    await rollContinue.click({ timeout: 15000 });
    const allocation = players[1]!.page.getByTestId('betrayal-damage-allocation-panel');
    await expect(allocation).toBeVisible({ timeout: 30000 });
    const damaged = (await read()).core;
    const pending = damaged.pendingDamageAllocation!;
    const wounded = [damaged.currentExplorer, ...damaged.otherExplorers].find((item) => item.playerId === '1')!;
    const damageTrait = pending.allowedTraits.find((trait) => wounded.traitTracks[trait].position - wounded.traitTracks[trait].skullPosition >= pending.amount);
    expect(damageTrait, '精神伤害必须能分配到实际属性轨').toBeTruthy();
    for (let index = 0; index < pending.amount; index += 1) {
      await players[1]!.page.getByTestId(`betrayal-damage-allocation-trait-${damageTrait}-increase`).click({ timeout: 15000 });
    }
    await players[1]!.page.getByTestId('betrayal-damage-allocation-confirm').click({ timeout: 15000 });
    await expect.poll(async () => (await read()).core.pendingDamageAllocation).toBeNull();
    await saveScreenshot(players[1]!.page, 'temp/betrayal-p3-mirror-monster-damage-online.jpg');

    const injectHero = (correct: boolean | null) => async (_page: Page, next: BetrayalCore) => {
      let cursor = 0;
      if (correct !== null) {
        const secret = next.scenarioRuntime.uponReflection!.secretCombination!;
        const trait = correct ? secret.trait : (['might', 'speed', 'sanity', 'knowledge'] as const).find((item) => item !== secret.trait)!;
        cursor = -1;
        for (let candidate = 0; candidate < 1000; candidate += 1) {
          const { random } = createTrackedRandom(seed, candidate);
          if (rollBetrayalDicePips(random, next.currentExplorer.traits[trait]).reduce((sum, pip) => sum + pip, 0) >= 5) {
            cursor = candidate;
            break;
          }
        }
        expect(cursor, '正式随机流应有足够点数的破咒骰段').toBeGreaterThanOrEqual(0);
      }
      next.seatControllers = Object.fromEntries(next.playerIds.map((id) => [id, { type: 'human' as const }]));
      const current = await read();
      await injectMatchState(matchID, { ...current, core: next, sys: {
        ...current.sys, turnOrder: next.playerIds, currentPlayerIndex: next.playerIds.indexOf(next.currentPlayer),
      } }, undefined, { playerId: '1', credentials: players[1]!.credentials }, { randomCursor: cursor });
      await expect.poll(async () => players[1]!.page.evaluate(() => {
        const state = (window as Window & { __BG_TEST_HARNESS__?: { state?: { get?: () => { core: BetrayalCore } } } }).__BG_TEST_HARNESS__?.state?.get?.();
        const core = state?.core;
        return { player: core?.currentPlayer, room: core?.currentExplorer.roomId,
          attempts: core?.scenarioRuntime.uponReflection?.breakAttempts.length, used: core?.usedCardIdsThisTurn };
      })).toEqual({ player: next.currentPlayer, room: next.currentExplorer.roomId,
        attempts: next.scenarioRuntime.uponReflection?.breakAttempts.length, used: next.usedCardIdsThisTurn });
    };
    await verifyMirrorEventRoom(players[1]!.page, source, injectHero(null), async () => (await read()).core, { online: true });
    await verifyMirrorCurse(players[1]!.page, source, false, injectHero(false), async () => (await read()).core, { online: true });
    const heroConfirm = players[1]!.page.getByTestId('betrayal-roll-continue');
    await expect(heroConfirm).toBeEnabled();
    await heroConfirm.click();
    await expect.poll(async () => (await read()).core.recentRoll).toBeNull();
    await verifyMirrorCurse(players[1]!.page, source, true, injectHero(true), async () => (await read()).core, { online: true });
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
}
