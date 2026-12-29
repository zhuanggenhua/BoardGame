import { describe, expect, it } from 'vitest';
import { mingTurn } from './helpers/paymentSelectionHarness';
import { start, move, choose, respond, frame, ids } from './helpers/turnPipeline';

describe('轮盘进攻调度的真实付费流程', () => {
    it.each([
        ['wheel-reclaim', 'move-3-all-opponents', 2],
        ['wheel-recruit-train', 'move-2-one-opponent', 0],
        ['wheel-military-farm', 'move-1-free', 0],
    ] as const)('由 %s 起步，先选行动再付一张牌，未支付不能出兵', (position, moveId, mongolDraw) => {
        const core = mingTurn();
        core.actionWheelPosition = position;
        const menu = move(start(core), moveId, moveId === 'move-2-one-opponent' ? 'jin' : undefined);
        expect(menu.core.actionWheelPosition).toBe('wheel-diplomacy');
        expect(menu.core.factions.mongol.handCount).toBe(core.factions.mongol.handCount + mongolDraw);
        expect(menu.core.factions.jin.handCount).toBe(core.factions.jin.handCount + (moveId === 'move-1-free' ? 0 : 2));
        const unpaid = choose(menu, 'dispatch');
        expect(frame(unpaid)?.step).toBe('dispatch-payment');
        expect(unpaid.core.factions.ming.handCount).toBe(core.factions.ming.handCount);
        expect(respond(unpaid, 'city-region-15').success).toBe(false);
        const card = ids(unpaid)[0];
        expect(respond(unpaid, card, '2').success).toBe(false);
        const paid = choose(unpaid, card);
        expect(frame(paid)?.step).toBe('dispatch-source');
        expect(paid.core.factions.ming.handCount).toBe(core.factions.ming.handCount - 1);
        expect(paid.core.factions.ming.discardPile.map(c => c.id)).toContain(card);
        expect(paid.core.handCards.some(c => c.id === card)).toBe(false);
        expect(respond(paid, card).success).toBe(false);
        const destination = choose(paid, 'city-region-15');
        expect(frame(destination)).toMatchObject({step:'dispatch-target', sourceRegionId:'city-region-15'});
        expect(destination.core.factions.ming.handCount).toBe(paid.core.factions.ming.handCount);
    });
    it('空手不能发起调度，仍能结束轮盘', () => {
        const core = mingTurn();
        core.actionWheelPosition = 'wheel-military-farm';
        core.handCards = core.handCards.filter(c => c.faction !== 'ming');
        core.factions.ming.handCount = 0;
        const menu = move(start(core));
        expect(ids(menu)).not.toContain('dispatch');
        expect(respond(menu, 'dispatch').success).toBe(false);
        expect(ids(menu)).toContain('finish-slot');
        expect(menu.core.pendingTargetAction).toBeNull();
    });
});
