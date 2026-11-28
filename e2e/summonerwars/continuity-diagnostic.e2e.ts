import { test, expect } from '../framework';
import { createSummonerWarsMobileEvidenceState } from '../../src/games/summonerwars/mobileEvidence';
import { mkdir, writeFile } from 'node:fs/promises';

test('断点连续性诊断', async ({page,game}) => {
 test.setTimeout(120000);
 await mkdir('temp/sw-continuity', {recursive:true});
 await page.addInitScript(() => { (window as any).__BG_HIDE_DEBUG_PANEL__=true; });
 await page.setViewportSize({width:1036,height:490});
 await game.openTestGame('summonerwars', {playerID:'0',disableLocalAiAutomation:true},60000);
 await page.waitForFunction(() => (window as any).__BG_TEST_HARNESS__?.state?.isRegistered());
 const records: Array<{viewport:{width:number;height:number};data:Record<string,DOMRect>}> = [];
 for(const v of [{width:1036,height:490},{width:1024,height:490},{width:1023,height:490},{width:936,height:432},{width:1280,height:720},{width:1920,height:1080},{width:2560,height:1304}]) {
  await page.setViewportSize(v);
  await page.evaluate(s => (window as any).__BG_TEST_HARNESS__.state.set(s),createSummonerWarsMobileEvidenceState());
  await expect(page.getByTestId('sw-end-phase')).toBeVisible({timeout:30000});
  await page.waitForTimeout(1500);
  await page.screenshot({path:`temp/sw-continuity/final2-${v.width}x${v.height}.png`});
  const data=await page.evaluate(()=>Object.fromEntries(['sw-phase-tracker','sw-opponent-bar','sw-end-phase','sw-hand-area','sw-map-container','sw-map-content','sw-player-bar','sw-hud-layer'].map(id=>[id,document.querySelector(`[data-testid="${id}"]`)?.getBoundingClientRect().toJSON()])));
  records.push({viewport:v,data});
  expect(data['sw-opponent-bar'].bottom).toBeLessThan(data['sw-phase-tracker'].top);
  expect(data['sw-phase-tracker'].bottom).toBeLessThan(data['sw-end-phase'].top);
  expect(data['sw-hand-area'].right).toBeLessThan(data['sw-end-phase'].left);
  const phaseBefore = await page.evaluate(() => (window as any).__BG_TEST_HARNESS__.state.get().core.phase);
  await page.getByTestId('sw-end-phase').click();
  await expect.poll(() => page.evaluate(() => (window as any).__BG_TEST_HARNESS__.state.get().core.phase)).not.toBe(phaseBefore);
 }
 const reference = records.find(record => record.viewport.width === 1920)!;
 for (const record of records) {
  const scale = record.viewport.height / reference.viewport.height;
  for (const id of ['sw-phase-tracker','sw-opponent-bar','sw-player-bar','sw-hand-area','sw-map-content']) {
   const actual = record.data[id].width / reference.data[id].width;
   expect(Math.abs(actual / scale - 1), `${id} ${record.viewport.width}x${record.viewport.height}`).toBeLessThan(0.03);
  }
 }
 await writeFile('temp/sw-continuity/final2-geometry.json',JSON.stringify(records,null,2));
});

test.describe('手机触控', () => {
 test.use({hasTouch:true, isMobile:true, viewport:{width:936,height:432}});
 test('结束阶段可触控并推进', async ({page,game}) => {
  test.setTimeout(90000);
  await page.addInitScript(() => {
   (window as any).__BG_HIDE_DEBUG_PANEL__=true;
   localStorage.setItem('hud_fab_position', JSON.stringify({leftPercent:0,topPercent:0}));
  });
  await game.openTestGame('summonerwars',{playerID:'0',disableLocalAiAutomation:true},60000);
  await page.waitForFunction(() => (window as any).__BG_TEST_HARNESS__?.state?.isRegistered());
  await page.evaluate(s => (window as any).__BG_TEST_HARNESS__.state.set(s),createSummonerWarsMobileEvidenceState());
  await expect(page.getByTestId('sw-end-phase')).toBeVisible({timeout:30000});
  await page.waitForTimeout(800);
  await page.screenshot({path:'temp/sw-continuity/手机触控-召唤阶段.png'});
  await page.getByTestId('sw-phase-item-summon').tap();
  await expect(page.getByTestId('sw-phase-detail-panel')).toBeVisible();
  await page.waitForTimeout(350);
  await page.screenshot({path:'temp/sw-continuity/手机触控-阶段说明.png'});
  const tracker = await page.getByTestId('sw-phase-tracker').boundingBox();
  const opponent = await page.getByTestId('sw-opponent-bar').boundingBox();
  const end = await page.getByTestId('sw-end-phase').boundingBox();
  expect(opponent!.y + opponent!.height).toBeLessThan(tracker!.y);
  expect(tracker!.y + tracker!.height).toBeLessThan(end!.y);
  await page.getByTestId('sw-phase-item-summon').tap();
  const before=await page.evaluate(() => (window as any).__BG_TEST_HARNESS__.state.get().core.phase);
  expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true);
  const button = await page.getByTestId('sw-end-phase').boundingBox();
  expect(button).not.toBeNull();
  const x = button!.x - 5;
  const y = button!.y + button!.height / 2 - 17;
  expect(await page.evaluate(({x,y}) => document.elementFromPoint(x,y)?.closest('[data-testid="sw-end-phase"]') !== null, {x,y})).toBe(true);
  await page.touchscreen.tap(x,y);
  await expect.poll(() => page.evaluate(() => (window as any).__BG_TEST_HARNESS__.state.get().core.phase)).not.toBe(before);
  const magicState = createSummonerWarsMobileEvidenceState();
  magicState.core.phase = 'magic';
  magicState.sys.phase = 'magic';
  await page.evaluate(s => (window as any).__BG_TEST_HARNESS__.state.set(s), magicState);
  await page.locator('[data-testid="sw-hand-area"] [data-card-id]').last().tap();
  const confirm = page.getByTestId('sw-confirm-discard');
  await expect(confirm).toBeVisible();
  await expect(page.getByTestId('sw-end-phase')).toHaveAttribute('data-sw-extend-hit','false');
  await page.screenshot({path:'temp/sw-continuity/手机触控-魔力阶段选牌.png'});
  const handCount = await page.locator('[data-testid="sw-hand-area"] [data-card-id]').count();
  await confirm.tap();
  await expect.poll(() => page.locator('[data-testid="sw-hand-area"] [data-card-id]').count()).toBe(handCount - 1);
 });
});
