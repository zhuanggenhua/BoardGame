import { test, expect } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { getGameServerBaseURL, joinMatchViaAPI, seedMatchCredentials } from '../helpers/common';
import { getMatchState } from '../helpers/state-injection';

test('联机双方视角抽牌过程采集', async ({ browser }, testInfo) => {
  test.setTimeout(300000);
  const views = [{ name: 'desktop', width: 1920, height: 1080 }, { name: 'mobile', width: 844, height: 390 }, { name: 'wide', width: 1194, height: 540 }];
  console.log('CAPTURE_CONTRACT_SHA256', createHash('sha256').update(readFileSync('temp/unmatched-handoff-v3-capture-contract.json')).digest('hex'));
  const out = path.resolve('temp/unmatched-handoff-normalized-contract-draw');
  await mkdir(out, { recursive: true });
  for (const view of views) {
    const dir = path.join(out, view.name);
    await mkdir(dir, { recursive: true });
    const contexts = await Promise.all([0, 1].map(() => browser.newContext({ baseURL: testInfo.project.use.baseURL, viewport: { width: view.width, height: view.height }, recordVideo: { dir, size: { width: view.width, height: view.height } } })));
    const [p1, p2] = await Promise.all(contexts.map(context => context.newPage()));
    try {
      await Promise.all([p1.goto('/'), p2.goto('/')]);
      const guestId = `unmatched-draw-${Date.now()}`;
      const server = getGameServerBaseURL();
      const create = await p1.request.post(`${server}/games/unmatched/create`, { data: { numPlayers: 2, setupData: { guestId, ownerKey: `guest:${guestId}`, ownerType: 'guest' } } });
      expect(create.ok()).toBe(true);
      const matchId = (await create.json()).matchID;
      const claim = await p1.request.post(`${server}/games/unmatched/${matchId}/claim-seat`, { data: { playerID: '0', playerName: 'Alice', guestId } });
      expect(claim.ok()).toBe(true);
      const p1Credential = (await claim.json()).playerCredentials;
      const p2Credential = await joinMatchViaAPI(p2, 'unmatched', matchId, '1', 'Medusa');
      await seedMatchCredentials(contexts[0], 'unmatched', matchId, '0', p1Credential);
      await seedMatchCredentials(contexts[1], 'unmatched', matchId, '1', p2Credential!);
      await Promise.all([p1.goto(`/play/unmatched/match/${matchId}?playerID=0`), p2.goto(`/play/unmatched/match/${matchId}?playerID=1`)]);
      await expect(p1.locator('[data-fe-action="confirm-online-ready"]')).toBeVisible({ timeout: 90000 });
      await expect(p2.locator('[data-fe-action="confirm-online-ready"]')).toBeVisible({ timeout: 90000 });
      await p1.locator('[data-fe-action="confirm-online-ready"]').click();
      await p2.locator('[data-fe-action="confirm-online-ready"]').click();
      await p1.locator('[data-fe-action="start-online-match"]').click();
      await expect(p1.locator('#board-svg .space-node.selectable').first()).toBeVisible({ timeout: 90000 });
      await p1.locator('#board-svg .space-node.selectable').first().click();
      await expect(p1.locator('#action-controls [data-option-id]').first()).toBeVisible({ timeout: 30000 });
      await p1.locator('#action-controls [data-option-id]').first().click();
      for (let i = 0; i < 3; i++) {
        await expect(p2.locator('#board-svg .space-node.selectable').first()).toBeVisible({ timeout: 30000 });
        await p2.locator('#board-svg .space-node.selectable').first().click();
      }
      await expect(p1.locator('#maneuver-deck')).toBeVisible({ timeout: 60000 });
      // 等双方开局发牌与回合提示结束，避免把开局发牌误当机动抽牌。
      await p1.waitForTimeout(5000);
      await expect(p1.locator('.authoritative-draw-card')).toHaveCount(0);
      await expect(p2.locator('.authoritative-draw-card')).toHaveCount(0);
      await Promise.all([p1.screenshot({ path: path.join(dir, 'self-before.png') }), p2.screenshot({ path: path.join(dir, 'opponent-before.png') })]);
      const before = await p1.locator('#hand-list .u-card').count();
      const beforeState = await getMatchState(matchId, p1, { playerId: '0', credentials: p1Credential });
      const actionAt = new Date().toISOString();
      await p1.locator('#maneuver-deck').click();
      await expect.poll(() => p1.locator('#hand-list .u-card').count(), { timeout: 30000 }).toBe(before + 1);
      await p1.waitForTimeout(1600);
      await Promise.all([p1.screenshot({ path: path.join(dir, 'self-after.png') }), p2.screenshot({ path: path.join(dir, 'opponent-after.png') })]);
      const afterState = await getMatchState(matchId, p1, { playerId: '0', credentials: p1Credential });
      await writeFile(path.join(dir, 'run.json'), JSON.stringify({ view, matchId, before, after: await p1.locator('#hand-list .u-card').count(), route: 'online', action: 'maneuver', actionAt, beforeState, afterState }, null, 2));
    } finally { await Promise.all(contexts.map(context => context.close())); }
  }
});
