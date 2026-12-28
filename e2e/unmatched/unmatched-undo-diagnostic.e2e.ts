import { expect, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { getGameServerBaseURL, joinMatchViaAPI, seedMatchCredentials } from '../helpers/common';
import { getMatchState, injectMatchState } from '../helpers/state-injection';
import type { UnmatchedCore } from '../../src/games/unmatched/domain/core-types';

test('固定防御前态：真实联机撤回申请与批准', async ({ browser }) => {
  test.setTimeout(150000);
  const contexts = await Promise.all([browser.newContext(), browser.newContext()]);
  const [p1, p2] = await Promise.all(contexts.map(context => context.newPage()));
  try {
    const server = getGameServerBaseURL(); const guestId = `unmatched-undo-${Date.now()}`;
    const created = await p1.request.post(`${server}/games/unmatched/create`, { data: { numPlayers: 2, setupData: { guestId, ownerKey: `guest:${guestId}`, ownerType: 'guest' } } });
    expect(created.ok()).toBe(true); const { matchID } = await created.json();
    const claim = await p1.request.post(`${server}/games/unmatched/${matchID}/claim-seat`, { data: { playerID: '0', playerName: 'Alice', guestId } });
    expect(claim.ok()).toBe(true); const p1Credential = (await claim.json()).playerCredentials as string;
    const p2Credential = await joinMatchViaAPI(p2, 'unmatched', matchID, '1', 'Medusa'); expect(p2Credential).toBeTruthy();
    await seedMatchCredentials(contexts[0], 'unmatched', matchID, '0', p1Credential); await seedMatchCredentials(contexts[1], 'unmatched', matchID, '1', p2Credential!);
    await Promise.all([p1.goto(`/play/unmatched/match/${matchID}?playerID=0`), p2.goto(`/play/unmatched/match/${matchID}?playerID=1`)]);
    await Promise.all([p1.locator('[data-fe-action="confirm-online-ready"]').click({ timeout: 90000 }), p2.locator('[data-fe-action="confirm-online-ready"]').click({ timeout: 90000 })]);
    await p1.locator('[data-fe-action="start-online-match"]').click();
    await Promise.all([p1.locator('#board-svg').waitFor({ state: 'visible', timeout: 90000 }), p2.locator('#board-svg').waitFor({ state: 'visible', timeout: 90000 })]);
    const original = await getMatchState(matchID, p1); const { core, projection } = JSON.parse(execFileSync(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'e2e/unmatched/fixtures/build-defense-prefix.ts'], { encoding: 'utf8' }));
    expect(projection.views['1']?.pendingSelection).toMatchObject({ type: 'ChooseDefense', canPass: true });
    await injectMatchState(matchID, { ...original, sys: { ...original.sys, turnOrder: ['0', '1'], currentPlayerIndex: 1 }, core: { ...(original.core as UnmatchedCore), ...core, ...projection, phase: 'playing' } }, undefined, { playerId: '1', credentials: p2Credential! });
    await expect(p2.locator('#primary-hex-btn')).toBeVisible({ timeout: 30000 }); await p2.locator('#primary-hex-btn').click({ noWaitAfter: true });
    await expect(p1.locator('.game-undo-only-hud [data-fab-id="undo-request"]')).toBeVisible({ timeout: 30000 }); await p1.locator('.game-undo-only-hud [data-fab-id="undo-request"]').click({ noWaitAfter: true });
    await expect(p1.getByRole('button', { name: '申请撤回', exact: true }).last()).toBeVisible({ timeout: 30000 }); await p1.getByRole('button', { name: '申请撤回', exact: true }).last().click({ noWaitAfter: true });
    await expect(p2.locator('.game-undo-only-hud [data-fab-id="undo-review"]')).toBeVisible({ timeout: 30000 }); await p2.locator('.game-undo-only-hud [data-fab-id="undo-review"]').click({ noWaitAfter: true });
    await expect(p2.getByRole('button', { name: /同意|批准/ }).last()).toBeVisible({ timeout: 30000 }); await p2.getByRole('button', { name: /同意|批准/ }).last().click({ noWaitAfter: true });
    await expect(p2.locator('#hand-list .u-card').first()).toBeVisible({ timeout: 30000 });
  } finally { await Promise.all(contexts.map(context => context.close())); }
});
