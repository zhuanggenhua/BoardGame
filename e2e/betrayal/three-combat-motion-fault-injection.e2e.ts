// e2e-harness-boundary: state-injected-representative
import { expect, test } from '@playwright/test';
import { createFirstScenarioHauntCore } from '../../src/games/betrayal/testing/firstScenarioTestUtils';
import { assertNoFatalFrontendErrors, attachPageDiagnostics } from '../helpers/common';
import { initBetrayalContext, warmBetrayalFrontend } from './betrayalTestHelpers';
import { openBetrayalOnlineRepresentative } from './onlineRepresentative';

function createMummySameRoomCore() {
    const core = createFirstScenarioHauntCore();
    const traitorId = core.scenarioRuntime.traitorPlayerId!;
    const heroId = core.playerIds.find(id => id !== traitorId)!;
    const thirdPlayerId = core.playerIds.find(id => id !== traitorId && id !== heroId);
    const mummyId = core.scenarioRuntime.mummy!.mummyMonsterId;
    const actors = [core.currentExplorer, ...core.otherExplorers].map(actor => ({
        ...actor,
        roomId: actor.playerId === thirdPlayerId ? 'upper-landing' : 'hallway',
    }));
    const traitor = actors.find(actor => actor.playerId === traitorId)!;
    core.currentPlayer = traitorId;
    core.currentExplorer = traitor;
    core.otherExplorers = actors.filter(actor => actor.playerId !== traitorId);
    core.monsters = core.monsters.map(monster =>
        monster.id === mummyId || monster.definitionId === 'mummy'
            ? { ...monster, roomId: 'hallway' }
            : monster,
    );
    core.activeRoomId = 'hallway';
    core.currentExplorerRoomId = 'hallway';
    core.currentExplorerTraits = { ...traitor.traits };
    core.currentExplorerInventory = [...traitor.inventory];
    core.turnStartInventoryCardIds = traitor.inventory.map(card => card.id);
    core.recentRoll = null;
    return { core, traitorId, heroId, mummyId };
}

test('fault-injection：卡面加载成功后若 WebGL 丢失切换降级渲染，偷卡提示错误并出队放行后续偷卡', async ({ page, context }) => {
    test.setTimeout(120000);
    await initBetrayalContext(context);
    const diagnostics = attachPageDiagnostics(page, 'betrayal-webgl-lost-steal-dequeue');
    await page.setViewportSize({ width: 1600, height: 900 });
    await warmBetrayalFrontend(context);

    const { core, traitorId, heroId, mummyId } = createMummySameRoomCore();
    const room = await openBetrayalOnlineRepresentative(page, context, traitorId);
    await room.setCore(core);

    const grid = page.getByTestId('betrayal-room-grid');
    const canvas = page.getByTestId('betrayal-three-map-canvas');
    await expect(grid).toHaveAttribute('data-map-resource-status', 'ready', { timeout: 30000 });
    await expect(canvas).toHaveCSS('visibility', 'visible');
    await expect(page.getByTestId('betrayal-turn-intro-banner')).toHaveCount(0, { timeout: 15000 });

    // 代表态注入偷卡事件，仅用于故障注入验证降级出队路径。
    await room.appendEvents([
        {
            type: 'MUMMY_ATTACK_REWARD_RESOLVED',
            payload: {
                controllerPlayerId: traitorId,
                monsterId: mummyId,
                monsterName: '木乃伊',
                defenderPlayerId: heroId,
                choice: 'steal',
                stolenCardId: 'dynamite',
                stolenCardName: '炸药',
                logText: '夺走炸药',
            },
        },
    ]);

    const stealFlight = page.getByTestId('betrayal-steal-card-flight');
    await expect(grid).toHaveAttribute('data-combat-motion', 'steal');
    await expect.poll(async () => page.evaluate(() => {
        const card = document.querySelector('[data-testid="betrayal-steal-card-flight"]');
        const img = card?.querySelector('img');
        return Boolean(
            card
            && Number(getComputedStyle(card).opacity) > 0
            && img?.complete
            && img.naturalWidth > 0,
        );
    }), { timeout: 15000 }).toBe(true);

    // 故障注入：卡面已经加载并开始飞行后，强制丢失 WebGL 上下文并触发 Pixi 降级渲染
    await canvas.dispatchEvent('webglcontextlost');

    await expect(canvas).toHaveCount(0, { timeout: 10000 });
    const warning = page.getByTestId('betrayal-combat-model-error');
    await expect(warning).toContainText('卡牌动效无法显示', { timeout: 10000 });
    await expect(stealFlight).toHaveCount(0);

    await warning.getByRole('button', { name: '关闭' }).click();
    await expect(warning).toHaveCount(0);

    // 若前一次偷卡未出队，此处后续偷卡事件将被阻塞，无法再次触发降级提示。
    await room.appendEvents([
        {
            type: 'MUMMY_ATTACK_REWARD_RESOLVED',
            payload: {
                controllerPlayerId: traitorId,
                monsterId: mummyId,
                monsterName: '木乃伊',
                defenderPlayerId: heroId,
                choice: 'steal',
                stolenCardId: 'holy-symbol',
                stolenCardName: '圣符',
                logText: '夺走圣符',
            },
        },
    ]);
    await expect(warning).toContainText('卡牌动效无法显示', { timeout: 10000 });

    assertNoFatalFrontendErrors([{ label: 'betrayal-webgl-lost-steal-dequeue', diagnostics }]);
});

test('fault-injection：场景贴图慢加载时，攻击动效等待画布可见后才开始并完成', async ({ page, context }) => {
    test.setTimeout(120000);
    await initBetrayalContext(context);
    const diagnostics = attachPageDiagnostics(page, 'betrayal-slow-scene-attack-wait');
    await page.setViewportSize({ width: 1600, height: 900 });
    await warmBetrayalFrontend(context);

    const { core, traitorId, heroId, mummyId } = createMummySameRoomCore();
    const room = await openBetrayalOnlineRepresentative(page, context, traitorId);
    await room.setCore(core);

    const grid = page.getByTestId('betrayal-room-grid');
    const canvas = page.getByTestId('betrayal-three-map-canvas');
    await expect(grid).toHaveAttribute('data-map-resource-status', 'ready', { timeout: 30000 });
    await expect(page.getByTestId('betrayal-turn-intro-banner')).toHaveCount(0, { timeout: 15000 });

    const cdp = await context.newCDPSession(page);
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });

    let releaseTextures!: () => void;
    const textureGate = new Promise<void>(resolve => { releaseTextures = resolve; });
    await page.route(/\/betrayal\/rooms\/.*\.(?:webp|jpg|png)(?:\?.*)?$/, async route => {
        await textureGate;
        await route.continue();
    });

    try {
        // 切换楼层会重建 BetrayalRoomViewport 并重新加载该层房间贴图，此时不触发 CriticalImageGate
        await page.getByTestId('betrayal-room-floor-up').click();
        await expect(grid).toHaveAttribute('data-map-resource-status', 'loading', { timeout: 15000 });
        await expect(canvas).toHaveCSS('visibility', 'hidden');

        // 在 3D 画布仍处于加载隐藏态时注入攻击事件
        await room.appendEvents([
            {
                type: 'MONSTER_ATTACK_HERO_RESOLVED',
                payload: {
                    playerId: traitorId,
                    monsterId: mummyId,
                    monsterName: '木乃伊',
                    targetPlayerId: heroId,
                    attackTrait: 'might',
                    damageKind: 'physical',
                    monsterRoll: 2,
                    heroRoll: 0,
                    dice: [1, 1],
                    defenderTraitsBeforeDamage: {},
                    logText: '木乃伊攻击',
                },
            },
        ]);

        // 持续慢加载超过攻击动画完整时长（1100ms），画布仍隐藏且攻击不得提前播完
        await page.waitForTimeout(1800);
        await expect(canvas).toHaveCSS('visibility', 'hidden');
        await expect(grid).not.toHaveAttribute('data-combat-motion', 'attack');

        releaseTextures();
        await expect(grid).toHaveAttribute('data-map-resource-status', 'ready', { timeout: 30000 });
        await expect(canvas).toHaveCSS('visibility', 'visible');
        await expect(grid).toHaveAttribute('data-combat-motion', 'attack', { timeout: 10000 });
        await expect(grid).not.toHaveAttribute('data-combat-motion', 'attack', { timeout: 10000 });
    } finally {
        releaseTextures();
    }

    assertNoFatalFrontendErrors([{ label: 'betrayal-slow-scene-attack-wait', diagnostics }]);
});
