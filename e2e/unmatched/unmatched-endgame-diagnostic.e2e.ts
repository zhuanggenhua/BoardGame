import { expect, test } from '@playwright/test';
import { getGameServerBaseURL, joinMatchViaAPI, seedMatchCredentials } from '../helpers/common';
import { getMatchState, injectMatchState } from '../helpers/state-injection';
import type { UnmatchedCore } from '../../src/games/unmatched/domain/core-types';
import { execFileSync } from 'node:child_process';

test('终局前态：不防御后先受击与败北，再显示结算', async ({ page, context }, info) => {
  test.setTimeout(150000);
  const server = getGameServerBaseURL();
  const guestId = `unmatched-endgame-${Date.now()}`;
  const created = await page.request.post(`${server}/games/unmatched/create`, { data: { numPlayers: 2, setupData: { guestId, ownerKey: `guest:${guestId}`, ownerType: 'guest' } } });
  expect(created.ok()).toBe(true);
  const { matchID: id } = await created.json();
  const hostResponse = await page.request.post(`${server}/games/unmatched/${id}/claim-seat`, { data: { playerID: '0', playerName: 'Alice', guestId } });
  expect(hostResponse.ok()).toBe(true);
  const credential = await joinMatchViaAPI(page, 'unmatched', id, '1', 'Medusa');
  expect(credential).toBeTruthy();
  await seedMatchCredentials(context, 'unmatched', id, '1', credential!);
  await page.goto(`/play/unmatched/match/${id}?playerID=1`);
  await expect(page.locator('[data-fe-action="confirm-online-ready"]')).toBeVisible({ timeout: 90000 });
  const original = await getMatchState(id, page);
  const { core, before } = JSON.parse(execFileSync(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'e2e/unmatched/fixtures/build-endgame.ts'], { encoding: 'utf8' }));
  expect(before.views['1']?.pendingSelection).toMatchObject({ type: 'ChooseDefense', defenderId: 'P2_hero_36', canPass: true });
  const { gameOver, ...projection } = before;
  expect(gameOver).toBe(false);
  await injectMatchState(id, { ...original, sys: { ...original.sys, turnOrder: ['0', '1'], currentPlayerIndex: Number(projection.activeSeatId) }, core: { ...(original.core as UnmatchedCore), ...core, ...projection, phase: 'playing' } }, undefined, { playerId: '1', credentials: credential! });
  const pass = page.locator('#primary-hex-btn');
  await expect(pass).toBeVisible({ timeout: 30000 });
  await expect(pass).toHaveText(/不防御|No Defense/i);
  await page.evaluate(() => {
    const host = document.querySelector('.unmatched-board-root')!;
    const order: string[] = [];
    const observer = new MutationObserver(() => {
      for (const [label, selector] of Object.entries({ damage: '.authoritative-fx-damage', defeat: '.authoritative-fx-defeat', results: '[data-prefab="prompt_GameResults"]' })) {
        const node = host.querySelector<HTMLElement>(selector);
        if (node?.getClientRects().length && !order.includes(label)) order.push(label);
      }
    });
    observer.observe(host, { childList: true, subtree: true, attributes: true });
    Object.assign(window, { endgameOrder: order });
  });
  await pass.click();
  await expect(page.locator('.u-result-winner')).toContainText(/爱丽丝|Alice/i, { timeout: 30000 });
  expect(await page.evaluate(() => (window as Window & { endgameOrder?: string[] }).endgameOrder)).toEqual(['damage', 'defeat', 'results']);
  expect((await getMatchState(id, page)).core).toMatchObject({ winnerSeatId: '0', winReason: 'elimination' });
  await page.screenshot({ path: info.outputPath('终局结算.png'), timeout: 20000 });
});
