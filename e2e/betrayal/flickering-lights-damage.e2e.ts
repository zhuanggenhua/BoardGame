// e2e-harness-boundary: representative-state
import { test, expect } from '@playwright/test';
import { openBetrayalOnlineRepresentative } from './onlineRepresentative';
import { initBetrayalContext, createRuntimeCore } from './betrayalTestHelpers';
import { applyBetrayalCommand } from '../../src/games/betrayal/testing/firstScenarioTestUtils';
import { BETRAYAL_DISCOVERY_POOLS } from '../../src/games/betrayal/scenarioConfig';

for (const card of ['摇曳灯光', '轮到约拿了'] as const) test('联机代表态 · ' + card + '查看伤害骰、分配两点伤害并交棒', async ({ page, context }) => {
    test.setTimeout(180000);
    await initBetrayalContext(context);
    await page.setViewportSize({ width: 1912, height: 948 });
    const room = await openBetrayalOnlineRepresentative(page, context, '0');
    const physical = card === '摇曳灯光';
    const initial = createRuntimeCore();
    initial.eventOrder = [BETRAYAL_DISCOVERY_POOLS.events.find(event => event.name === card)!];
    initial.drawOrder = ['event'];
    const kitchen = BETRAYAL_DISCOVERY_POOLS.roomDiscoveryByFloor.ground.find(r => r.visualId === 'kitchen')!;
    initial.roomDiscoveryOrderByFloor.ground = [kitchen];
    initial.roomDiscoveryDeck = [{ floor: 'ground', room: kitchen }];
    const hall = applyBetrayalCommand(initial, 'MOVE_TO_ROOM', '0', { roomId: 'hallway' });
    const core = applyBetrayalCommand(hall, 'EXPLORE_ROOM', '0', { roomId: 'ground-north' });
    expect(core.pendingEventChoice?.sourceTitle).toBe(card);
    await room.setCore(core, pips => physical
        ? pips.at(-1) === 2 && pips.slice(0, -1).reduce((a,b) => a+b, 0) === 2
        : pips[0] === 2);
    const ui = (name: string) => page.getByTestId('betrayal-' + name);
    await expect(ui('event-choice-panel')).toHaveAttribute('aria-label', card, { timeout: 30000 });
    await expect(page.locator('.platform-global-fab.betrayal-manor-fab')).toHaveCount(1);
    if (physical) {
        await ui('event-choice-trait-speed').click();
        await ui('event-choice-confirm').click();
        await ui('discovery-continue').click({timeout: 30000});
    } else {
        await ui('event-choice-decline').click();
    }
    await expect.poll(async () => (await room.readCore()).pendingDamageAllocation?.amount).toBe(2);
    await expect(ui('roll-continue')).toBeVisible({timeout: 15000});
    await page.screenshot({ path: test.info().outputPath('伤害骰.jpg') });
    await ui('roll-continue').click();
    await expect(ui('damage-allocation-amount')).toContainText(physical ? '2 点物理伤害' : '2 点精神伤害');
    await ui(physical ? 'damage-allocation-trait-speed-increase' : 'damage-allocation-trait-knowledge-increase').click();
    await ui(physical ? 'damage-allocation-trait-might-increase' : 'damage-allocation-trait-sanity-increase').click();
    await page.screenshot({ path: test.info().outputPath('分配.jpg') });
    await ui('damage-allocation-confirm').click();
    await expect.poll(async () => (await room.readCore()).pendingDamageAllocation).toBeFalsy();
    if (!physical) await ui('discovery-continue').click({ timeout: 15000 });
    await expect(ui('action-endTurn')).toBeEnabled();
    await page.screenshot({ path: test.info().outputPath('结束回合.jpg') });
    await ui('action-endTurn').click({timeout: 10000});
    await expect.poll(async () => (await room.readCore()).currentPlayer).toBe('1');
});
