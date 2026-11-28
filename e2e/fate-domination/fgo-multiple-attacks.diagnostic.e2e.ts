import { expect, test } from '@playwright/test';
import { FATE_SITUATIONS } from '../../src/games/fate-domination/data';
import { createFateAttackDeck } from '../../src/games/fate-domination/domain/setup';
import { initContext } from '../helpers/common';
import { releaseSourceSession, startSourceSession } from '../framework/sourceIdentity';
import { openFateRepresentativeBoard } from './onlineRepresentativeBoard';

const viewport = { width: 1366, height: 768 };
test.use({ viewport, video: { mode: 'on', size: viewport } });

test('代表态：三个角色和多张攻击牌的同一战场结算', async ({ page, context, baseURL }) => {
  test.setTimeout(240000);
  if (process.env.PW_RECORD_VIDEO !== 'true') throw new Error('需要录屏');
  await startSourceSession(context, baseURL!);
  try {
    await initContext(context, { skipImageGate: false });
    const animatedServants = ['servant-saber', 'servant-cu-chulainn', 'servant-medusa'];
    const attackerId = process.env.FGO_ATTACKER ?? animatedServants[0];
    expect(animatedServants).toContain(attackerId);
    const { read } = await openFateRepresentativeBoard(page, context, ({ core }) => {
      core.phase = 'battle';
      core.turnOrder = ['0', '1', '2'];
      core.currentPlayerId = '0';
      core.currentTurnIndex = 0;
      core.situation = FATE_SITUATIONS.find(item => item.id === 'sit1')!;
      core.battleResolution = { frameId: 'fate-fgo-multiple-attacks', round: core.round, locationIds: ['miyama', 'shinto', 'recon'], resolvedLocationIds: [], step: 'locations' };
      core.pendingChoice = { kind: null };
      core.currentEvents = { miyama: [], shinto: [] };
      core.battlefield.miyama.playerIds = core.turnOrder;
      core.battlefield.miyama.eventCards = [];
      const servants = [attackerId, ...animatedServants.filter(id => id !== attackerId)];
      for (const [index, id] of core.turnOrder.entries()) {
        const servantId = servants[index];
        const deck = createFateAttackDeck(id, servantId);
        const hand = index === 0 ? deck.filter(card => /^cardB\d+$/.test(card.definitionId)).slice(0, 2) : [];
        Object.assign(core.players[id], {
          servantId, locationId: 'miyama', deploymentSlot: null, isRevealed: true,
          hand, deck: deck.filter(card => !hand.includes(card)), skills: [], activeSkills: [],
          activeAttackIds: hand.map(card => card.id),
        });
      }
    });
    await expect.poll(() => page.evaluate(async () => {
      const url = '/src/games/fate-domination/fgo-runtime/fgoPreload.ts';
      const assets = await import(/* @vite-ignore */ url);
      return ['servant-saber', 'servant-cu-chulainn', 'servant-medusa'].every(id => assets.loadedFgoCharacter(id));
    }), { timeout: 120000 }).toBe(true);
    const pools = await page.evaluate(async () => {
      const preloadPath = '/src/games/fate-domination/fgo-runtime/fgoPreload.ts';
      const selectionPath = '/src/games/fate-domination/fgo-runtime/fgoAttackSelection.ts';
      const preload = await import(/* @vite-ignore */ preloadPath);
      const selection = await import(/* @vite-ignore */ selectionPath);
      return Object.fromEntries(['servant-saber', 'servant-cu-chulainn', 'servant-medusa'].map(id => [
        id, selection.groundedFgoAttacks(preload.loadedFgoCharacter(id).data.skin.animations).map((clip: { name: string }) => clip.name),
      ]));
    });
    console.log('素材动作筛选结果:', pools);
    expect(pools['servant-saber']).toEqual(['attack_a', 'attack_a02', 'attack_a03', 'attack_b', 'attack_b02']);
    expect(pools['servant-cu-chulainn']).toEqual(['attack_a', 'attack_b02', 'attack_q', 'attack_q03']);
    expect(pools['servant-medusa']).toEqual(['attack_a02', 'attack_b02', 'attack_q02']);
    const cards = (await read()).core.players['0'].activeAttackIds;
    expect(cards).toHaveLength(2);
    console.log('代表态激活攻击牌:', cards);
    await expect(page.getByTestId('fate-pixi-map-canvas-host')).toHaveAttribute('data-map-resource-status', 'ready', { timeout: 45000 });
    const action = page.getByTestId('fate-domination-primary-action');
    await expect(action).toBeEnabled();
    await page.evaluate(() => {
      const seen: number[] = [];
      const targets: string[] = [];
      const effects: string[] = [];
      const drawnEffects: Record<string, string> = {};
      const coverage: Record<string, { width: number; height: number }> = {};
      (window as any).__fgoVisibleBattleStarts = seen;
      (window as any).__fgoBattleTargets = targets;
      (window as any).__fgoTurns = [];
      (window as any).__fgoBattleEffects = effects;
      (window as any).__fgoDrawnEffects = drawnEffects;
      (window as any).__fgoFxCoverage = coverage;
      (window as any).__fgoFadeFormations = undefined;
      new MutationObserver(records => {
        for (const record of records) {
          for (const node of record.addedNodes) {
            if (!(node instanceof HTMLElement)) continue;
            if (node.matches('[data-testid="fate-fgo-battle"]')) seen.push(performance.now());
            if (node instanceof HTMLCanvasElement && node.dataset.fgoFx) {
              const target = node.closest('[data-testid="fate-fgo-battle"]')
                ?.querySelector<HTMLElement>('.fd-fgo-battle-canvas')?.dataset.fgoTarget;
              const cue = `${target}:${node.matches('.fd-fgo-strike') ? 'strike' : 'impact'}`;
              const preset = node.dataset.fgoFx;
              const sampleWindow = preset === 'hit-spark' ? 180 : 520;
              effects.push(cue);
              let firstVisibleAt: number | undefined;
              const sample = (now: number) => {
                if (!node.isConnected) return;
                const { width, height } = node;
                const pixels = node.getContext('2d')?.getImageData(0, 0, width, height).data;
                if (!pixels) return;
                let left = width, right = -1, top = height, bottom = -1;
                for (let y = 0; y < height; y += 2) {
                  for (let x = 0; x < width; x += 2) {
                    if (pixels[(y * width + x) * 4 + 3] <= 80) continue;
                    left = Math.min(x, left);
                    right = Math.max(x, right);
                    top = Math.min(y, top);
                    bottom = Math.max(y, bottom);
                  }
                }
                if (right >= left) {
                  drawnEffects[cue] = preset;
                  firstVisibleAt ??= now;
                  coverage[cue] = {
                    width: Math.max(coverage[cue]?.width ?? 0, (right - left + 1) / width),
                    height: Math.max(coverage[cue]?.height ?? 0, (bottom - top + 1) / height),
                  };
                }
                if (firstVisibleAt === undefined || now - firstVisibleAt < sampleWindow) requestAnimationFrame(sample);
              };
              requestAnimationFrame(sample);
            }
          }
          if (record.type === 'attributes' && record.target instanceof HTMLElement) {
            if (record.attributeName === 'data-fgo-fade-formation') {
              (window as any).__fgoFadeFormations = {
                before: JSON.parse(record.target.dataset.fgoLastFormation!),
                fade: JSON.parse(record.target.dataset.fgoFadeFormation!),
              };
              continue;
            }
            const target = record.target.dataset.fgoTarget;
            if (target && targets.at(-1) !== target) {
              targets.push(target);
              (window as any).__fgoTurns.push({ target, animation: record.target.dataset.fgoAnimation, duration: record.target.dataset.fgoDuration, time: performance.now() });
            }
          }
        }
      }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-fgo-target', 'data-fgo-fade-formation'] });
    });
    if (process.env.FGO_DIAGNOSTIC_JUMP === 'true') {
      await page.evaluate(() => {
        const random = Math.random;
        let calls = 0;
        Math.random = () => calls++ === 0 ? 0 : 0.6;
        (window as any).__restoreFgoRandom = () => { Math.random = random; };
      });
    }
    await action.click();
    await expect.poll(async () => (await read()).core.resolvedLocations).toContain('miyama');
    const battle = page.getByTestId('fate-fgo-battle');
    await expect(battle).toBeVisible({ timeout: 15000 });
    await expect.poll(() => page.evaluate(() => (window as any).__fgoBattleTargets), { timeout: 30000 }).toEqual(['1', '2']);
    await expect(battle).toBeHidden({ timeout: 30000 });
    expect(await page.evaluate(() => (window as any).__fgoBattleEffects))
      .toEqual(['1:strike', '1:impact', '2:strike', '2:impact']);
    const turns = await page.evaluate(() => (window as any).__fgoTurns as { target: string; animation: string; duration: string; time: number }[]);
    const weapon = attackerId === 'servant-cu-chulainn' ? 'spear' : attackerId === 'servant-medusa' ? 'daggers' : 'sword';
    expect(await page.evaluate(() => (window as any).__fgoDrawnEffects)).toEqual(Object.fromEntries(turns.flatMap(turn => [
      [`${turn.target}:strike`, weapon],
      [`${turn.target}:impact`, 'hit-spark'],
    ])));
    const coverage = await page.evaluate(() => (window as any).__fgoFxCoverage as Record<string, { width: number; height: number }>);
    for (const { target } of turns) {
      const trail = coverage[`${target}:strike`];
      expect(Math.max(trail.width, trail.height)).toBeGreaterThan(weapon === 'daggers' ? 0.04 : 0.12);
      expect(coverage[`${target}:impact`].width).toBeLessThan(0.27);
    }
    console.log('特效可见像素占战区比例:', coverage);
    const formations = await page.evaluate(() => (window as any).__fgoFadeFormations as { before: [string, number][]; fade: [string, number][] });
    expect(formations).toBeDefined();
    expect(formations.fade).toEqual(formations.before);
    await page.evaluate(() => (window as any).__restoreFgoRandom?.());
    console.log('战斗动作和实际时间:', turns);
    if (attackerId === 'servant-saber') expect(turns.every(turn => !['attack_b03', 'attack_q', 'attack_q02'].includes(turn.animation))).toBe(true);
    if (attackerId === 'servant-cu-chulainn') expect(turns.every(turn => !['attack_b', 'attack_q02'].includes(turn.animation))).toBe(true);
    if (attackerId === 'servant-medusa') expect(turns.every(turn => !['attack_a', 'attack_b', 'attack_q'].includes(turn.animation))).toBe(true);
    expect(turns.every(turn => /^attack_(a|b|q)\d*$/.test(turn.animation))).toBe(true);
    expect(turns[1].animation).not.toBe(turns[0].animation);
    expect((turns[1].time - turns[0].time) / 1000).toBeGreaterThan(Number(turns[0].duration) * 0.5);
    expect(await page.evaluate(() => (window as any).__fgoVisibleBattleStarts.length)).toBe(1);
    await expect(action).toBeEnabled();
    await page.waitForTimeout(1200);
  } finally {
    await releaseSourceSession(context);
  }
});
