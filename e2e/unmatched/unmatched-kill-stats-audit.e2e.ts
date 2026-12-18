import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { recordResult } from '../../src/games/unmatched/ui/profile-store.mjs';

test('真实规则指令重放的击杀统计显示', async ({ page }) => {
  test.setTimeout(120000);
  const replay = JSON.parse(readFileSync(path.resolve('e2e/unmatched/fixtures/kill-replay.json'),'utf8'));
  const stats = JSON.parse(execFileSync(process.execPath,[path.resolve('node_modules/tsx/dist/cli.mjs'),path.resolve('e2e/unmatched/fixtures/verify-kill-replay.ts')],{encoding:'utf8'}));
  expect(stats).toMatchObject({gameOver:true,cardsPlayed:22,sidekicksDefeated:3,heroesDefeated:1});
  const storage:any = {value:null,getItem(){return this.value},setItem(_key:string,value:string){this.value=value}};
  const result = {matchId:`replay-${replay.seed}`,hero:'Alice',board:'Marmoreal',won:true,mode:'local',cardsPlayed:stats.cardsPlayed,sidekicksDefeated:stats.sidekicksDefeated,heroesDefeated:stats.heroesDefeated};
  recordResult(storage,result);
  expect(recordResult(storage,result).matches).toBe(1);
  replay.result = result;
  replay.stored = JSON.parse(storage.value);
  const errors: string[] = []; const pageErrors: string[] = [];
  page.on('console', m => {if(m.type()==='error') errors.push([m.text(), m.location().url].filter(Boolean).join(' '))});
  page.on('pageerror', e => pageErrors.push(e.message));
  await page.setViewportSize({width:1920,height:1080});
  await page.goto('/');
  await page.evaluate(history => localStorage.setItem('unmatched.history',JSON.stringify(history)), replay.stored);
  await page.locator('[data-game-id="unmatched"] .platform-game-open').click({timeout:60000});
  await page.getByTestId('game-details-start-standalone').click();
  await page.locator('[data-fe-action="open-stats"]').click();
  for(const [row,value] of Object.entries({HeroesDefeated:replay.result.heroesDefeated,SidekicksDefeated:replay.result.sidekicksDefeated,CardsPlayed:replay.result.cardsPlayed})) {
    await expect(page.locator(`[data-prefab="Row_${row}"] strong`)).toHaveText(String(value));
  }
  const out=path.resolve('temp/unmatched-audit/gameplay/final-verify');await mkdir(out,{recursive:true});
  const captures: any[] = [];
  const capture = async (name:string) => {
    const brokenImages=await page.locator('.unmatched-board-root img').evaluateAll(nodes=>nodes.filter((n:any)=>n.currentSrc&&n.complete&&!n.naturalWidth).map((n:any)=>n.currentSrc));
    const overflow=await page.locator('.unmatched-board-root').evaluate(node=>{const r=node.getBoundingClientRect();return {left:r.left,top:r.top,right:r.right,bottom:r.bottom,width:innerWidth,height:innerHeight}});
    await page.screenshot({path:path.join(out,name)});
    captures.push({path:name,brokenImages,consoleErrors:[...errors],pageErrors:[...pageErrors],overflow});
  };
  await capture('stats-after-kill-desktop.png');
  await page.locator('[data-fe-action="stats-tab-achievements"]').click();
  await expect(page.locator('.u-achievement').filter({hasText:'22 / 100'})).toBeVisible();
  await expect(page.locator('.u-achievement').filter({hasText:'4 / 10'})).toBeVisible();
  await capture('achievements-after-kill-desktop.png');
  await writeFile(path.join(out,'stats-replay-metrics.json'),JSON.stringify({source:'kill-replay.json:225 real commands, independently replayed',images:captures},null,2));
  for(const image of captures){expect(image.brokenImages).toEqual([]);expect(image.consoleErrors).toEqual([]);expect(image.pageErrors).toEqual([]);}

});
