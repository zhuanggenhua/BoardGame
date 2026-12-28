import { mkdir } from 'node:fs/promises';
import { test, expect } from '@playwright/test';
const views = [[1194, 540], [844, 390], [1920, 1080]];
for (const [width, height] of views.filter(([w]) => (process.env.UNMATCHED_WIDTHS ?? '1194').split(',').includes(String(w)))) {
test(width + ' 教程场景自审',async ({ page })=>{
  test.setTimeout(300000);
  await page.setViewportSize({width, height});
  const errors: string[] = [];
  const maps = new Set<string>();
  let dustLoaded = false;
  page.on('response', r => {
    if (new URL(r.url()).pathname.endsWith('/scene-particles/M_vfx_smokePuff_Flipbook_2.png') && r.ok()) dustLoaded = true;
    if (r.url().includes('/combat-particles/compressed/') && r.ok()) maps.add(r.url());
  });
  await page.addInitScript(() => {
    const seen = new Set<string>();
    new MutationObserver(records => {
      for (const record of records) {
        const el = record.target;
        if (el instanceof HTMLCanvasElement && el.dataset.particleEffect) {
          for (const kind of el.dataset.particleEffect.split(' ')) seen.add(kind);
          document.documentElement.dataset.seenFx = [...seen].join(',');
        }
      }
    }).observe(document, {attributes:true,attributeFilter:['data-particle-effect'],subtree:true});
  });
  page.on('pageerror', e=>{errors.push(e.message);console.log('runtime error',e.stack?.slice(0,320));});
  await page.goto('/play/unmatched/tutorial',{waitUntil:'domcontentloaded'});
  const guide = page.locator('#tutorial-guide');
  await guide.waitFor({state:'visible',timeout:60000});
  await page.locator('#playmat-3d-canvas[data-playmat-stats]').waitFor({timeout:60000});
  expect(dustLoaded).toBe(true);
  const captureDir = `temp/unmatched-opening-impact/${Date.now()}-${width}`;
  await mkdir(captureDir, { recursive: true });
  console.log('额外诊断截图', captureDir);
  await page.waitForTimeout(2400);
  const root = page.locator('.unmatched-board-root');
  const next = guide.locator('button');
  const shot = async (name: string, key: string, hand: number, message = true) => {
    await expect(guide).toHaveAttribute('data-tutorial-key', 'tutorial.' + key);
    await expect(next).toHaveCount(message ? 1 : 0);
    await expect(page.locator('dialog[open],.tutorial-goals:visible,.tutorial-card-moz:visible')).toHaveCount(0);
    await expect(page.locator('#hand-list .u-card:visible')).toHaveCount(hand);
    await expect(root).toHaveAttribute('data-turn',name === 'board' ? '0' : '1');
    await expect(root).toHaveAttribute('data-active-seat','0');
    await expect(page.locator('#primary-hex-btn:visible')).toHaveCount(name === 'confirm' ? 1 : 0);
    await expect(page.locator('.move-step-badge:visible,.top-messages:visible')).toHaveCount(0);
    await expect(page.locator('.space-node.selectable')).toHaveCount(name.startsWith('move-') && name !== 'move-value' ? 1 : 0);
    if (name === 'attack') await expect(page.locator('.space-node.attackable')).toHaveCount(0);
    await page.mouse.move(width - 4, height * .6);
    await page.waitForTimeout(850);
    await expect(page.locator('.stinger-root:visible')).toHaveCount(0);
    const revealed = ['reveal','values','resolution'].includes(name);
    const beforeDraw = ['board','actions','maneuver'].includes(name);
    const combat = revealed || ['attack-card','defense'].includes(name);
    await expect(page.locator('#self-hud .hud-stat-chip span')).toHaveText([String(hand),beforeDraw ? '25':'24']);
    await expect(page.locator('.opponent-source-stat span')).toHaveText(['3',revealed ? '4' : '5','25']);
    await expect(page.locator('.self-heart span')).toHaveText('13');
    await expect(page.locator('.opponent-source-heart span')).toHaveText('16');
    await expect(page.locator('#maneuver-deck:visible')).toHaveCount(name === 'maneuver' ? 1 : 0);
    await expect(page.locator('#maneuver-card-back')).toBeVisible();
    await expect(page.locator('.combat-card-slot:visible')).toHaveCount(combat ? 2 : 0);
    if (combat) await expect(page.locator('.combat-wing-card .source-hand-value')).toHaveText(revealed ? ['4','3'] : ['4']);
    if (!beforeDraw) await expect(page.locator('#self-hud .tracker-action').first()).toHaveAttribute('src',/Icon_Maneuver/,{timeout:3500});
    if (combat) await expect(page.locator('#self-hud .tracker-action').last()).toHaveAttribute('src',/Icon_Combat/);
    const labels: Record<string,string[]> = { actions:['actiontracker'], maneuver:['maneuver'], 'move-value':['movementvalue'], 'attack-card':['attack','character'], values:['value','value'] };
    const hints = await page.locator('.tutorial-target:visible').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('data-hint')));
    expect(hints).toEqual(labels[name] ?? []);
    const anchors = await page.locator('.tutorial-target:visible').evaluateAll(nodes => {
      const focus: Record<string,string> = {
        actiontracker:'#self-hud .self-bottom-track', maneuver:'#maneuver-deck', movementvalue:'.self-source-move',
        attack:'.combat-side-wing.left .source-hand-type img', character:'.combat-side-wing.left .source-hand-fighter span',
        value:'.combat-side-wing .source-hand-value',
      };
      return nodes.map((node,i) => {
        const hint = node.getAttribute('data-hint')!;
        const a = node.getBoundingClientRect();
        const b = document.querySelectorAll(focus[hint])[hint === 'value' ? i : 0].getBoundingClientRect();
        return {hint, dx: a.x + a.width/2 - b.x - b.width/2, dy: a.y + a.height/2 - b.y - b.height/2};
      });
    });
    for (const a of anchors) expect(Math.max(Math.abs(a.dx),Math.abs(a.dy)),JSON.stringify(a)).toBeLessThan(2);
    const geometry = await page.locator('#tutorial-guide p, .tutorial-arrow-label, .tutorial-avatar-frame, #tutorial-guide button, .combat-card-slot, .fighter-world-hud.in-combat .fighter-world-heart, .self-heart, .opponent-source-heart, #primary-hex-btn:visible').evaluateAll(nodes => nodes.map(node=>{
      const {left,top,right,bottom} = node.getBoundingClientRect();
      return {id:node.className || node.tagName,left,top,right,bottom};
    }));
    for (const [index,a] of geometry.entries()) {
      expect(a.left >= -1 && a.top >= -1 && a.right <= width+1 && a.bottom <= height+1,JSON.stringify(a)).toBeTruthy();
      for (const b of geometry.slice(index+1)) {
        // 牌面教学框和标签按原图覆盖插画，数值和角色栏留在框内。
        if ([a,b].some(r=>r.id.includes('combat-card-slot')) && [a,b].some(r=>r.id.includes('tutorial-arrow-label'))) continue;
        const dx=Math.min(a.right,b.right)-Math.max(a.left,b.left);
        const dy=Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top);
        expect(dx <= 1 || dy <= 1,JSON.stringify([a,b])).toBeTruthy();
      }
    }
    const collisions = await page.evaluate(() => {
      const overlaps = (a:Element,b:Element) => {
        const x = a.getBoundingClientRect(), y = b.getBoundingClientRect();
        return Math.min(x.right,y.right) - Math.max(x.left,y.left) > 1 &&
          Math.min(x.bottom,y.bottom) - Math.max(x.top,y.top) > 1;
      };
      const hand = [...document.querySelectorAll('#hand-list .u-card')];
      return [...document.querySelectorAll('#maneuver-card-back, .tutorial-target[data-hint="movementvalue"] .tutorial-arrow-label')]
        .filter(node=>hand.some(card=>overlaps(node,card))).map(node=>node.id || node.className);
    });
    expect(collisions).toEqual([]);
    console.log(width, name, key, hand, hints, 'geometry',geometry.length);
    await page.screenshot({ path: 'temp/unmatched-original-scene-compare/strict/' + width + '-' + name + '.png' });
  };
  const advance = async (key:string) => {
    await expect(guide).toHaveAttribute('data-tutorial-key', 'tutorial.' + key);
    await next.click();
  };
  const pick = async (selector:string) => {
    const target = page.locator(selector);
    await expect(target).toHaveCount(1);
    await expect(target).toBeVisible();
    const rect = await target.boundingBox();
    if (!rect) throw new Error(selector);
    await page.mouse.click(rect.x + rect.width / 2, (Math.max(0,rect.y) + Math.min(height,rect.y+rect.height))/2);
  };
  for (const key of ['setup2', 'setup3', 'setup4']) {
    await expect(guide).toHaveAttribute('data-tutorial-key', 'tutorial.' + key);
    await page.screenshot({ path: `${captureDir}/${key}.png` });
    await advance(key);
  }
  await shot('board','setup5',5);
  if (!process.env.UNMATCHED_REVEAL) return;
  await advance('setup5');
  await advance('setup6');
  await shot('actions','turn1.1',5);
  await advance('turn1.1');
  await advance('turn1.2');
  await shot('maneuver','turn1.2',5,false);
  await page.locator('#maneuver-deck').click({timeout:6000});
  await shot('hand','turn1.3',6);
  await advance('turn1.3');
  await shot('move-value','turn1.4',6);
  await advance('turn1.4');
  for (const [key, name, space] of [['turn1.5','move-jabber','19'],['turn1.6','move-alice','27']]) {
    await advance(key);
    await pick('#board-svg .space-node.movable-fighter');
    const target = '#board-svg .space-node.selectable[data-space-index="' + space + '"]';
    await expect(page.locator(target)).toBeVisible();
    await shot(name,key,6,false);
    await pick(target);
  }
  await expect(page.locator('#primary-hex-btn')).toBeVisible();
  await shot('confirm','turn1.6',6,false);
  await page.locator('#primary-hex-btn').click();
  await advance('turn1.7');
  await expect(page.locator('#hand-list .u-card.clickable')).toHaveAttribute('data-card-id','JawsThatBite');
  await shot('attack','turn1.7',6,false);
  await pick('#hand-list .u-card.clickable');
  await pick('#board-svg .space-node.attackable');
  for (const [key,name] of [['turn1.8','attack-card'],['turn1.9','defense'],['turn1.10','reveal'],['turn1.11','values'],['turn1.12','resolution']]) {
    await expect(guide).toHaveAttribute('data-tutorial-key','tutorial.' + key);
    await expect(page.locator('.combat-side-wing.left .combat-wing-card')).toHaveAttribute('data-card-id','JawsThatBite');
    if (key === 'turn1.8' || key === 'turn1.9') await expect(page.locator('.combat-empty-shield')).toBeVisible();
    else await expect(page.locator('.combat-side-wing.right .combat-wing-card')).toHaveAttribute('data-card-id','Dash_Medusa');
    if (key === 'turn1.8' || key === 'turn1.10') await page.waitForTimeout(1700);
    await shot(name,key,5);
    if (key !== 'turn1.12') await advance(key);
  }
      console.log('maps',maps.size,'events',await page.locator('html').getAttribute('data-seen-fx'));
      expect(maps.size).toBe(11);
      if (process.env.UNMATCHED_IMPACT) {
        const clicked = new Set<string>();
        for (let i=0;i<125;i++) {
          const stepKey = await guide.getAttribute('data-tutorial-key');
          if (stepKey === 'tutorial.turn3.10' && !clicked.has(stepKey)) {
            await expect(page.locator('#playmat-3d-canvas')).toHaveAttribute('data-particle-effect', /defeat/, {timeout:15000});
            await page.screenshot({ path: `${captureDir}/defeat.png` });
            console.log('defeat window',await page.locator('html').getAttribute('data-seen-fx'));
            break;
          }
          const button = guide.locator('button').first();
          if (stepKey && !clicked.has(stepKey) && await button.isVisible()) {
            clicked.add(stepKey);
            await button.click({timeout:15000});
            if (/^tutorial\.turn(1\.1[0-8]|3\.(9|10))$/.test(stepKey)) {
              await page.waitForTimeout(1400);
            }
          } else if (!await button.isVisible()) {
            for (const target of ['#board-svg .space-node.attackable', '#board-svg .space-node.selectable', '#end-turn-btn', '#primary-hex-btn', '#hand-list .u-card.clickable']) {
              const choice = page.locator(target).first();
              if (!await choice.isVisible() || !await choice.isEnabled()) continue;
              console.log('action', stepKey, target);
              const rect = await choice.boundingBox();
              if (!rect) continue;
              await page.mouse.click(rect.x + rect.width / 2, (Math.max(0,rect.y) + Math.min(height,rect.y+rect.height))/2);
              await page.waitForTimeout(300);
              break;
            }
          }
          await page.waitForTimeout(115);
        }
        console.log('after',await page.locator('html').getAttribute('data-seen-fx'),await guide.getAttribute('data-tutorial-key'));
        await expect(page.locator('html')).toHaveAttribute('data-seen-fx', /damage/);
        await expect(page.locator('html')).toHaveAttribute('data-seen-fx', /defeat/);
      }
  expect(errors).toEqual([]);
});
}
