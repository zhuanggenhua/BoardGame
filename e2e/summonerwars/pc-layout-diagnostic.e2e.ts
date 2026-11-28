import { test, expect } from '../framework';
import { createSummonerWarsMobileEvidenceState } from '../../src/games/summonerwars/mobileEvidence';
import { mkdir } from 'node:fs/promises';

test('桌面适配现场诊断', async ({page, game}) => {
 test.setTimeout(180000);
 await mkdir('temp/pc-layout-diagnostic', {recursive:true});
 await page.addInitScript(() => { (window as any).__BG_HIDE_DEBUG_PANEL__ = true; });
 for (const id of ['summonerwars','dicethrone','smashup'] as const) {
  await page.setViewportSize({width: 1280, height: 600});
  await game.openTestGame(id, {playerID:'0', disableLocalAiAutomation:true}, 60000);
  if(id === 'summonerwars') {
   await page.waitForFunction(() => (window as any).__BG_TEST_HARNESS__?.state?.isRegistered());
   await page.evaluate(state => (window as any).__BG_TEST_HARNESS__.state.set(state), createSummonerWarsMobileEvidenceState());
   await expect(page.getByTestId('sw-end-phase')).toBeVisible({timeout:30000});
  } else if(id === 'dicethrone') {
   await game.setupScene({gameId:'dicethrone',currentPlayer:'0',phase:'main1',player0:{resources:{hp:50,cp:3},tokens:{}},player1:{resources:{hp:50,cp:3},tokens:{}},extra:{selectedCharacters:{'0':'tianshi','1':'barbarian'},hostStarted:true},sys:{phase:'main1',currentPlayerIndex:0,interaction:{current:undefined,queue:[]},responseWindow:{current:undefined}}});
   await expect(page.getByTestId('dt-phase-indicator')).toBeVisible({timeout:30000});
  } else {
   await game.setupScene({gameId:'smashup',player0:{factions:['pirates','ninjas'],hand:[{uid:'pc-1',defId:'pirate_first_mate',type:'minion',owner:'0'}]},player1:{factions:['tricksters','aliens']},bases:[{defId:'base_tortuga',minions:[]}],currentPlayer:'0',phase:'playCards'});
  }
  await page.waitForTimeout(2000);
  await page.screenshot({path:`temp/pc-layout-diagnostic/${id}-1280x600-after.png`});
  if(id==='dicethrone') {
   await game.setupScene({gameId:'dicethrone',currentPlayer:'0',phase:'offensiveRoll',player0:{resources:{hp:50,cp:3},tokens:{}},player1:{resources:{hp:50,cp:3},tokens:{}},extra:{selectedCharacters:{'0':'tianshi','1':'barbarian'},hostStarted:true},sys:{phase:'offensiveRoll',currentPlayerIndex:0,interaction:{current:undefined,queue:[]},responseWindow:{current:undefined}}});
   await page.waitForTimeout(1500);
   await page.screenshot({path:'temp/pc-layout-diagnostic/dicethrone-1280x600-attack.png'});
  }
  if(id==='summonerwars') {
   const phaseBefore = await page.evaluate(() => (window as any).__BG_TEST_HARNESS__.state.get().core.phase);
   await page.getByTestId('sw-end-phase').click({timeout:5000});
   await expect.poll(() => page.evaluate(() => (window as any).__BG_TEST_HARNESS__.state.get().core.phase)).not.toBe(phaseBefore);
   await page.evaluate(state => (window as any).__BG_TEST_HARNESS__.state.set(state), createSummonerWarsMobileEvidenceState());
   for (const viewport of [{width:1920,height:1080},{width:936,height:432}]) {
    await page.setViewportSize(viewport);
    await page.waitForTimeout(1000);
    await page.screenshot({path:`temp/pc-layout-diagnostic/summonerwars-${viewport.width}x${viewport.height}-after.png`});
   }
   await page.setViewportSize({width:1280,height:600});
  }
  if(id==='summonerwars') console.log('SW_RECTS', JSON.stringify(await page.evaluate(()=>Object.fromEntries(['sw-phase-tracker','sw-end-phase','sw-deck-discard'].map(id=>[id,document.querySelector(`[data-testid="${id}"]`)?.getBoundingClientRect().toJSON()])))));
 }
});
