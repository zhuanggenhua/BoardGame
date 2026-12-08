import { expect, test } from '@playwright/test';
import { assertNoFatalFrontendErrors, attachPageDiagnostics } from '../helpers/common';
import { createMagicCameraHauntRuntimeCore, initBetrayalContext, warmBetrayalFrontend } from './betrayalTestHelpers';
import { openBetrayalOnlineRepresentative } from './onlineRepresentative';
import { BETRAYAL_COMMANDS } from '../../src/games/betrayal/commands';
import { createPendingDamageAllocation } from '../../src/games/betrayal/damageResolutionModel';
import { applyBetrayalCommand, createBetrayalScriptedRandom } from '../../src/games/betrayal/testing/firstScenarioTestUtils';
import { saveScreenshot, waitForPhysicalDiceSettled } from './betrayalTestHelpers';

test('相机作祟最后英雄在线分配事件伤害后叛徒获胜', async ({ page, context }) => {
    test.setTimeout(120000);
    await initBetrayalContext(context);
    await page.setViewportSize({ width: 1600, height: 900 });
    await warmBetrayalFrontend(context);
    const room = await openBetrayalOnlineRepresentative(page, context, '2');
    const core = createMagicCameraHauntRuntimeCore('1');
    const explorers = [core.currentExplorer, ...core.otherExplorers];
    core.currentExplorer = explorers.find((explorer) => explorer.playerId === '1')!;
    core.otherExplorers = explorers.filter((explorer) => explorer.playerId !== '1');
    core.currentPlayer = '1';
    core.activePlayerId = '2';
    core.scenarioRuntime.deadExplorerPlayerIds = ['0'];
    const hero = core.otherExplorers.find((explorer) => explorer.playerId === '2')!;
    hero.traitTracks.sanity = { ...hero.traitTracks.sanity, values: [1], position: 0 };
    hero.traits.sanity = 1;
    core.pendingDamageAllocation = createPendingDamageAllocation({
        id: 'event-mental-damage-2', explorer: hero, sourceTitle: '事件精神伤害',
        damageKind: 'mental', amount: 1, allowSkull: true,
    });
    await room.setCore(core);
    await expect(page.getByTestId('betrayal-damage-allocation-panel')).toBeVisible({ timeout: 30000 });
    await page.getByTestId('betrayal-damage-allocation-trait-sanity-increase').click();
    await page.getByTestId('betrayal-damage-allocation-confirm').click();
    await expect(page.getByTestId('betrayal-endgame-screen')).toBeVisible({ timeout: 30000 });
    await saveScreenshot(page, 'temp/betrayal-p3-camera-event-defeat.jpg');
});

test('幻影摄影师攻击后在线英雄重投防御并分配精神伤害', async ({ page, context }) => {
    test.setTimeout(120000);
    await initBetrayalContext(context);
    await page.setViewportSize({ width: 1600, height: 900 });
    await warmBetrayalFrontend(context);
    const room = await openBetrayalOnlineRepresentative(page, context, '2');
    let core = createMagicCameraHauntRuntimeCore('1');
    const explorers = [core.currentExplorer, ...core.otherExplorers];
    core.currentExplorer = explorers.find((explorer) => explorer.playerId === '1')!;
    core.otherExplorers = explorers.filter((explorer) => explorer.playerId !== '1');
    core.currentPlayer = '1';
    core.activePlayerId = null;
    const hero = core.otherExplorers.find((explorer) => explorer.playerId === '2')!;
    hero.inventory.push({ id: 'rope', name: '兔脚', kind: 'item' });
    for (const trait of ['sanity', 'knowledge'] as const) {
        hero.traitTracks[trait] = { ...hero.traitTracks[trait], values: Array(10).fill(4), position: 7 };
        hero.traits[trait] = 4;
    }
    const monsterId = core.scenarioRuntime.magicCamera!.phantomPhotographerIds[0]!;
    core.monsters = core.monsters.map((monster) => monster.id === monsterId
        ? { ...monster, roomId: hero.roomId, sanity: 6 } : monster);
    core = applyBetrayalCommand(core, BETRAYAL_COMMANDS.PHANTOM_PHOTOGRAPHER_ATTACK, '1',
        { monsterId, targetPlayerId: '2' }, 100, createBetrayalScriptedRandom(3, 3, 1, 1, 1, 1, 1, 1, 1, 1));
    expect(core.pendingDamageAllocation).toMatchObject({ playerId: '2', amount: 4, damageKind: 'mental' });
    await room.setCore(core);
    const roll = page.getByTestId('betrayal-recent-roll-panel');
    await expect(roll).toContainText('神志防御', { timeout: 30000 });
    await expect(roll).toContainText('对方总点 4');
    await waitForPhysicalDiceSettled(roll);
    await page.getByTestId('betrayal-inventory-rope').click();
    await page.getByTestId('betrayal-house-dice-reroll-target-0').click();
    await page.getByTestId('betrayal-roll-modifier-confirm').click();
    const readCore = () => page.evaluate(() => (window as any).__BG_TEST_HARNESS__.state.get().core);
    await expect.poll(async () => (await readCore()).recentRoll?.consumedRabbitFootCardIds).toContain('rope');
    const current = await readCore();
    const rolled = current.recentRoll.dice.reduce((sum: number, pip: number) => sum + pip, 0);
    expect(current.pendingDamageAllocation.amount).toBe(4 - rolled);
    for (let index = 0; index < current.pendingDamageAllocation.amount; index += 1) {
        await page.getByTestId('betrayal-damage-allocation-trait-knowledge-increase').click();
    }
    await saveScreenshot(page, 'temp/betrayal-p3-phantom-online-damage.jpg');
    await page.getByTestId('betrayal-damage-allocation-confirm').click();
    await expect.poll(async () => (await readCore()).pendingDamageAllocation).toBeNull();
    await expect.poll(async () => (await readCore()).activePlayerId).toBe('2');
    await page.getByTestId('betrayal-roll-continue').click();
    await expect.poll(async () => (await readCore()).activePlayerId).toBeNull();
});

test('segment：魔法相机本质跟随英雄且拍走后从场景消失', async ({ page, context }) => {
    test.setTimeout(120000);
    await initBetrayalContext(context);
    const diagnostics = attachPageDiagnostics(page, 'betrayal-magic-camera-essence');
    await page.setViewportSize({ width: 1600, height: 900 });
    await warmBetrayalFrontend(context);
    const room = await openBetrayalOnlineRepresentative(page, context, '1');
    // 作祟已触发的代表态：叛徒与目标同房间，接下来用真实页面操作拍照。
    const core = createMagicCameraHauntRuntimeCore('1');
    const actors = [core.currentExplorer, ...core.otherExplorers];
    const traitor = actors.find(actor => actor.playerId === '1')!;
    const active = { ...traitor, roomId: 'hallway', traits: { ...traitor.traits, speed: 6 } };
    core.currentPlayer = '1';
    core.currentExplorer = active;
    core.otherExplorers = actors.filter(actor => actor.playerId !== '1').map(actor => actor.playerId === '0' ? { ...actor, roomId: 'hallway' } : actor);
    core.activeRoomId = 'hallway';
    core.currentExplorerRoomId = 'hallway';
    core.currentExplorerTraits = { ...active.traits };
    core.currentExplorerInventory = [...active.inventory];
    core.turnStartInventoryCardIds = active.inventory.map(card => card.id);
    core.recommendedAction = 'use';
    core.scenarioRuntime.magicCamera!.heroEssencePlayerIds = ['0'];
    core.scenarioRuntime.magicCamera!.capturedEssencePlayerIds = ['2'];
    await room.setCore(core, true);
    await expect(page.getByTestId('betrayal-board')).toBeVisible({ timeout: 30000 });
    const essence = page.getByTestId('betrayal-room-haunt-token-hallway-magic-camera-essence-hero-0');
    await expect(essence).toHaveAttribute('data-three-marker-ready', '', { timeout: 30000 });
    await expect(page.getByTestId('betrayal-turn-intro-banner')).toHaveCount(0, { timeout: 15000 });
    await page.getByTestId('betrayal-room-occupant-hallway-0').hover({ force: true });
    await page.mouse.wheel(0, -900);
    await page.waitForTimeout(500);
    await page.screenshot({ path: 'test-results/betrayal-essence-before.png' });
    const action = page.getByTestId('betrayal-action-use');
    await expect(action).toContainText('拍摄');
    await action.click();
    await expect(page.getByTestId('betrayal-room-latest-feedback')).toContainText('夺取本质', { timeout: 30000 });
    await expect(essence).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => (window as any).__BG_TEST_HARNESS__.state.get().core.scenarioRuntime.magicCamera.capturedEssencePlayerIds)).toContain('0');
    await page.screenshot({ path: 'test-results/betrayal-essence-after.png' });
    assertNoFatalFrontendErrors([{ label: 'betrayal-magic-camera-essence', diagnostics }]);
});

test('segment：两名英雄本质同房并随实际移动跟随各自主人', async ({ page, context }) => {
    test.setTimeout(120000);
    await initBetrayalContext(context);
    const diagnostics = attachPageDiagnostics(page, 'betrayal-magic-camera-multiple-essence');
    await page.setViewportSize({ width: 1600, height: 900 });
    await warmBetrayalFrontend(context);
    const room = await openBetrayalOnlineRepresentative(page, context, '0');
    const core = createMagicCameraHauntRuntimeCore('1');
    const actors = [core.currentExplorer, ...core.otherExplorers];
    const active = { ...actors.find(actor => actor.playerId === '0')!, roomId: 'hallway' };
    core.currentPlayer = '0';
    core.currentExplorer = active;
    core.otherExplorers = actors.filter(actor => actor.playerId !== '0').map(actor => ({ ...actor, roomId: 'hallway' }));
    core.activeRoomId = 'hallway'; core.currentExplorerRoomId = 'hallway';
    core.currentExplorerTraits = { ...active.traits }; core.currentExplorerInventory = [...active.inventory];
    core.turnStartInventoryCardIds = active.inventory.map(card => card.id);
    core.recommendedAction = 'move'; core.turnEndedByDiscovery = false;
    await room.setCore(core);
    await expect(page.getByTestId('betrayal-board')).toBeVisible({ timeout: 30000 });
    await expect(page.getByTestId('betrayal-turn-intro-banner')).toHaveCount(0, { timeout: 15000 });
    const first = page.getByTestId('betrayal-room-haunt-token-hallway-magic-camera-essence-hero-0');
    const second = page.getByTestId('betrayal-room-haunt-token-hallway-magic-camera-essence-hero-2');
    await expect(first).toHaveAttribute('data-three-marker-ready', '', { timeout: 30000 });
    await expect(second).toHaveAttribute('data-three-marker-ready', '', { timeout: 30000 });
    await page.screenshot({ path: 'test-results/betrayal-essence-multi-default.png' });
    await page.getByTestId('betrayal-room-occupant-hallway-0').hover({ force: true });
    await page.mouse.wheel(0, -900);
    await page.waitForTimeout(500);
    await page.screenshot({ path: 'test-results/betrayal-essence-multi-zoom.png' });
    await page.getByTestId('betrayal-room-entrance-hall').click();
    await expect(first).toHaveCount(0);
    await expect(second).toHaveAttribute('data-three-marker-ready', '');
    await expect(page.getByTestId('betrayal-room-haunt-token-entrance-hall-magic-camera-essence-hero-0')).toHaveAttribute('data-three-marker-ready', '', { timeout: 30000 });
    await expect.poll(() => page.evaluate(() => (window as any).__BG_TEST_HARNESS__.state.get().core.currentExplorer.roomId)).toBe('entrance-hall');
    await page.waitForTimeout(1000);
    await page.screenshot({ path: 'test-results/betrayal-essence-moved.png' });
    assertNoFatalFrontendErrors([{ label: 'betrayal-magic-camera-multiple-essence', diagnostics }]);
});
