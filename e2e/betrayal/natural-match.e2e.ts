import { test, expect } from '@playwright/test';
import { appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { GameTestContext } from '../framework/GameTestContext';
import { initBetrayalContext, waitForBetrayalPageReady, clickBetrayalSceneFigure } from './betrayalTestHelpers';
import { attachGoldenSound, recordGoldenPage } from './goldenRecording';
import type { BetrayalCore } from '../../src/games/betrayal/game';

test.use({ viewport: { width: 1280, height: 720 }, launchOptions: { args: ['--use-gl=angle','--use-angle=d3d11','--enable-unsafe-swiftshader'] } });

test('木乃伊横行 · 单人席与两名电脑从选角自然推进到结局', async ({ page, context }) => {
  test.setTimeout(1200000);
  const output = process.env.CODEX_ARTIFACT_DIR;
  const film = process.env.BETRAYAL_FILM === 'yes';
  const log = (line: string) => {
    if (output) appendFileSync(join(output, 'turns.txt'), Date.now() + ' ' + line + '\n');
    console.log(line);
  };
  const errors: string[] = [];
  page.on('console', msg => {
    if (msg.type()==='warning' && /LocalGame|command-rejected|命令执行失败/.test(msg.text())) { errors.push(msg.text()); log(msg.text().slice(0,300)); }
  });
  page.on('pageerror', e => { errors.push(e.message); log(e.message); });
  await initBetrayalContext(context, { enableAudio: true });
  if (film && !output) throw Error('录制缺少产物目录');
  if (film) {
    page.on('response', response => {
      if (/foley.*ogg/.test(response.url()) && !response.ok()) errors.push('音效加载失败 '+response.url());
    });
  }
  if (film && output) await attachGoldenSound(page, output, '0');
  await new GameTestContext(page).openTestGame('betrayal', {
    players: 3, seat0: 'human', seat1: 'local-ai', seat2: 'local-ai', playerID: '0',
  }, 90000);
  await waitForBetrayalPageReady(page);
  const ui = (id: string) => page.getByTestId('betrayal-' + id);
  const stop = film && output ? await recordGoldenPage(page, output, '0') : null;
  try {
    await ui('character-confirm').click();
    const opening = ui('start-scenario-opening-cinematic');
    await expect(opening).toBeVisible({timeout:30000});
    if (film) {
      await expect(opening).toHaveAttribute('data-film-stage','started',{timeout:60000});
      log('开场自动播放');
      await expect(opening).toBeHidden({timeout:120000});
      log('开场结束');
    } else {
      await page.mouse.move(250,300);
      await page.mouse.move(750,450,{steps:6});
      await ui('start-scenario-opening-continue').click({timeout:10000});
    }
    await expect(ui('room-grid')).toHaveAttribute('data-visible-explorer-models','3',{timeout:120000});
    let changed = Date.now(), previous = '', last = '', repeats = 0, explored = -1;
    let hauntSeen = false, returned = false;
    for (;;) {
      const view = await page.evaluate(() => {
        const core = (window as Window & { __BG_TEST_HARNESS__:{state:{get():{core:BetrayalCore}}} }).__BG_TEST_HARNESS__.state.get().core;
        const ids = [...document.querySelectorAll<HTMLElement>('[data-testid^="betrayal-"]')];
        const controls = ids.filter(el => {
          if (!el.matches('button,[role=button]') || el.matches(':disabled,[aria-disabled=true]')) return false;
          const r = el.getBoundingClientRect();
          return r.width && r.height && el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
        }).map(el => el.dataset.testid!.slice(9)).filter(id=>!/^room-(?!placement)/.test(id));
        const doors = ids.filter(el=>el.dataset.sceneDoor && el.dataset.threeHitPoint)
          .map(el=>({id:el.dataset.testid!.slice(9),hint:el.dataset.sceneHint,state:el.dataset.roomState}));
        return { turn:core.turnNumber, seat:core.currentPlayer, phase:core.phase, room:core.currentExplorer.roomId,
          roll:core.recentRoll?.kind, card:core.pendingCardResolutionQueue?.[0]?.cardName,
          owner:core.pendingEventChoice?.playerId, choice:core.pendingEventChoice?.sourceTitle, damage:core.pendingDamageAllocation?.amount, damageId:core.pendingDamageAllocation?.id,
          forced:core.pendingDamageAllocation?.forcedTraitSequence, victim:core.pendingDamageAllocation?.playerId, active:core.activePlayerId,
          controls, doors, result:core.endgameResult?.outcome };
      });
      const {controls, doors, turn, seat, phase} = view;
      const key = JSON.stringify(view);
      if (previous !== key) {
        changed = Date.now(); previous = key;
        log(key);
      }
      if (phase==='haunt') hauntSeen = true;
      if (turn>1 && seat==='0') returned = true;
      if (view.result && await ui('endgame-result-report').isVisible()) {
        await expect(ui('endgame-outcome')).toBeVisible();
        expect(hauntSeen && returned).toBeTruthy();
        expect(errors).toEqual([]);
        log('结局 ' + view.result);
        await page.waitForTimeout(2200);
        break;
      }
      if (Date.now()-changed > 65000) throw Error('局面没有继续推进 '+key);
      const find = (re: RegExp) => controls.find(id=>re.test(id));
      if (controls.includes('turn-intro-skip')) {
        await expect(ui('turn-intro-skip')).toBeHidden({timeout: 12000});
        continue;
      }
      if (film && seat!=='0' && turn<=3 && (controls.includes('discovery-continue') || controls.includes('roll-continue'))) {
        await page.waitForTimeout(450);
        continue;
      }
      if (view.owner && view.owner !== '0') {
        expect(controls.some(id=>id.startsWith('event-choice-'))).toBeFalsy();
        await page.waitForTimeout(400);
        continue;
      }
      if (view.forced && view.victim==='0' && controls.includes('damage-allocation-confirm')) {
        expect(controls.some(id=>/^damage-allocation-trait-.*-(increase|decrease)$/.test(id))).toBeFalsy();
      }
      let next = find(/^(room-placement-confirm|explore-declaration-confirm|haunt-reveal-close|scenario-reader-close|damage-allocation-confirm|event-choice-confirm|event-roll-start|discovery-continue|roll-continue|exorcise-roll-continue)$/)
        ?? find(/^(damage-allocation|event-choice-damage).*increase$/)
        ?? find(/^event-choice-trait-knowledge$/) ?? find(/^event-choice-trait-/)
        ?? find(/^event-choice-decline$/)
        ?? find(/^room-placement-rotate-right$/);
      let door = '';
      if (!next && seat==='0' && controls.includes('action-endTurn')) {
        if (turn!==explored && Date.now()-changed<1400) { await page.waitForTimeout(260); continue; }
        if (turn!==explored) {
          const exit = doors.find(d=>d.state==='unexplored');
          const towardHall = doors.find(d=>d.id===(view.room==='entrance-hall' || view.room==='ground-south' ? 'room-hallway' : 'room-entrance-hall'));
          if (phase==='haunt') {
            if (view.room==='ground-south' || view.room==='hallway') door = towardHall?.id ?? '';
          } else if (exit || turn<=7) door = (exit ?? towardHall)?.id ?? '';
        }
        if (!door) next = 'action-endTurn';
      }
      if (controls.includes('scenario-reader-next-zone') && !controls.includes('scenario-reader-close')) next = 'scenario-reader-next-zone';
      if (view.result && controls.includes('endgame-ending-continue')) {
        const filmElement = ui('endgame-ending-narration').locator('video');
        if (!(await filmElement.count()) || await filmElement.evaluate(v=>(v as HTMLVideoElement).ended)) next='endgame-ending-continue';
      }
      const action = next || door;
      if (!action) { await page.waitForTimeout(350); continue; }
      repeats = last===action ? repeats+1 : 0;
      if (repeats>5) throw Error('点击未推进 '+key);
      last = action;
      log('点击 '+action);
      if (door) {
        const target = ui(door);
        await expect(target).toHaveAttribute('data-scene-door','true');
        await clickBetrayalSceneFigure(target);
        explored=turn;
      } else if (seat!=='0' && /^(discovery-continue|roll-continue)$/.test(action)) {
        await page.waitForTimeout(500);
        if (await ui(action).isVisible() && await ui(action).isEnabled()) {
          await ui(action).click({ timeout: 10000 }).catch(async e=>{ if (await ui(action).isVisible()) throw e; });
        }
      } else await ui(action).click({timeout:12000});
      if (action === 'damage-allocation-confirm') {
        await expect.poll(()=>page.evaluate(()=>{
          const { core } = (window as Window & { __BG_TEST_HARNESS__:{state:{get():{core:BetrayalCore}}} }).__BG_TEST_HARNESS__.state.get();
          return core.pendingDamageAllocation?.id;
        }),{timeout:5000}).not.toBe(view.damageId);
      }
      await page.waitForTimeout(film ? 900 : 650);
    }
  } finally {
    await stop?.();
  }
});
