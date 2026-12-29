import * as T from 'three';
import { sculptArmy } from '../ui/armySculpture';
import { mountCampaignBattle } from '../ui/campaignBattleRenderer';
import { describe, expect, it } from 'vitest';
import type { QidahenBattleRolls, QidahenMapToken } from '../domain/types';
import { fieldLevel, makeEngagement, strikeKind } from '../ui/campaignBattle';

function battle() {
    const gun: QidahenMapToken = {
        id: 'token',
        pieceId: 'gun',
        troopKind: 'artillery',
        type: 'army',
        x: 0.72,
        y: 0.37,
        faction: 'ming',
        imageSrc: 'artillery',
    };
    const rider: QidahenMapToken = { ...gun, id: 'horse', pieceId: 'rider', troopKind: 'cavalry' };
    const guard: QidahenMapToken = { ...gun, id: 'guard', pieceId: 'guard', faction: 'jin', troopKind: 'infantry' };
    const die = { pieceId: 'gun', troopKind: 'artillery' as const, level: 1, dieSides: 6, raw: 3, value: 3 };
    const stages: QidahenBattleRolls['stages'] = [
        {
            phase: 'artillery',
            attackerRolls: [die, die],
            defenderRolls: [],
            attackerTotal: 6,
            defenderTotal: 0,
            attackerDamage: 2,
            defenderDamage: 0,
            losses: { guard: 1 },
        },
        {
            phase: 'cavalry',
            attackerRolls: [{ ...die, pieceId: 'rider', troopKind: 'cavalry' }],
            defenderRolls: [],
            attackerTotal: 3,
            defenderTotal: 0,
            attackerDamage: 1,
            defenderDamage: 0,
            losses: { guard: 0 },
        },
    ];
    const rolls: QidahenBattleRolls = {
        stages,
        cityBattle: false,
        summary: '',
        attackerDamage: 3,
        defenderDamage: 0,
        attackerMorale: { remainingLevels: { gun: 1, rider: 1 }, destroyedTroops: 0, survivingCombatTroops: 1 },
        defenderMorale: { remainingLevels: { guard: 0 }, destroyedTroops: 1, survivingCombatTroops: 0 },
    };
    return makeEngagement(
        rolls,
        {
            attacker: [gun, rider, gun],
            defender: [guard, { ...guard, pieceId: 'hidden', imageSrc: undefined }],
            levels: new Map([['guard', 3]]),
        },
        false,
    );
}

describe('地图交战按公开战报演出', () => {
    it('在相同场景连续采样炮弹、骑兵冲锋和退出。释放时不带走原地图', () => {
        const field = battle();
        const initial = { x: 960, y: 540, width: 1920, height: 1080, tilt: 0.62, yaw: 0 };
        const canvas = document.createElement('canvas');
        const map = new T.Scene();
        const land = new T.Group();
        map.add(land);
        const cache = new Map<string, T.BufferGeometry>();
        const paint = new T.MeshBasicMaterial(),
            shadow = new T.PlaneGeometry();
        const action = mountCampaignBattle(
            field,
            initial,
            map,
            new Map([
                ['guard', { x: 980, y: 545 }],
                ['gun', { x: 810, y: 535 }],
                ['rider', { x: 810, y: 530 }],
            ]),
            (unit, level) => {
                const key = unit.id + level;
                if (!cache.has(key)) cache.set(key, sculptArmy(unit.kind, unit.faction, level));
                return cache.get(key)!;
            },
            () => paint,
            shadow,
            paint,
            canvas,
        );
        const start = performance.now();
        field.movingAt = start;
        field.impactAt = start + 1200;
        expect(action.sample(start + 1280).width).toBeLessThan(initial.width);
        expect(canvas.dataset.clashState).toBe('impact');
        const effects = map.getObjectByProperty('type', 'Points') as T.Points;
        expect(effects.geometry.drawRange.count).toBeGreaterThan(0);
        expect(effects.geometry.attributes.position.array.every(Number.isFinite)).toBe(true);
        action.sample(start + 1540);
        field.index = 1;
        field.movingAt = start + 2400;
        field.impactAt = 0;
        action.sample(start + 3370);
        expect(canvas.dataset.contact).toBe('true');
        field.impactAt = start + 3700;
        action.sample(start + 3950);
        expect(action.sample(start + 5300)).toEqual(initial);
        action.dispose();
        expect(map.children).toEqual([land]);
        expect(canvas.dataset.clash).toBeUndefined();
        cache.forEach((g) => g.dispose());
        paint.dispose();
        shadow.dispose();
    });
    it('多骰只驱动一门炮，轮到骑兵再冲锋，不生造暗棋', () => {
        const { units, stages } = battle();
        expect(units.map((u) => u.id)).toEqual(['gun', 'rider', 'guard']);
        expect(units.map((u) => strikeKind(stages[0], u))).toEqual(['artillery', undefined, undefined]);
        expect(units.map((u) => strikeKind(stages[1], u))).toEqual([undefined, 'cavalry', undefined]);
    });
    it('开火前不泄露战损，骑兵冲锋前按炮击后的真实士气显示', () => {
        const field = battle();
        expect([-1, 0, 1].map((i) => fieldLevel(field, field.units[2], i))).toEqual([3, 1, 0]);
    });
    it('只有最终士气的历史战报在最后一段揭示战损', () => {
        const field = battle();
        for (const stage of field.stages) delete stage.losses;
        expect([-1, 0, 1].map((i) => fieldLevel(field, field.units[2], i))).toEqual([3, 3, 0]);
    });
});
