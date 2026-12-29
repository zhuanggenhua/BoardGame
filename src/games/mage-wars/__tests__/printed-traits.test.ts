import { describe, expect, it } from 'vitest';
import { getMageWarsSpellCardFromConfig as card } from '../data/configPackage';
import {
    resolveMageWarsEquipmentSpellCostReductionSource, isMageWarsObjectDefenseProfileReady, getMageWarsObjectDefenseProfiles, isMageWarsCorporealCreatureArenaObject, isMageWarsFlyingArenaObject,
    isMageWarsLivingArenaObject, resolveMageWarsObjectAegisValue, resolveMageWarsObjectEffectiveArmor,
    resolveMageWarsObjectMeleePierceModifier, resolveMageWarsObjectMeleeDiceModifier, getMageWarsObjectAttackProfiles,
} from '../domain/spellRules';
import { makeArenaObject, withArenaObject, setupState, PLAYER_ZERO_START_ZONE as zone } from './helpers/domainFlowHarness';

function creature(id: number, owner = '0') {
    const spell = card(id)!;
    return makeArenaObject('c' + id, owner, zone, {
        sourceSpellCardId: id, combatProfilesSource: 'config', typeLine: spell.typeLine, rulesText: spell.rulesText,
        attackOrTraitLine: spell.attackOrTraitLine, armor: spell.armor ?? 0,
    });
}

describe('正式图集印刷属性', () => {
    it.each([[2203, 3, 3], [2209, 4, 0], [2212, 2, 4]])('%i 再生点聚魔、等级和护甲', (id, level, armor) => {
        expect(card(id)).toMatchObject({ level, armor, spellcastingSource: { channeling: 1 } });
    });
    it.each([2807, 2809, 2810, 2822, 2901, 2904, 2908])('%i 紫色法术书图标为奥术', id => {
        expect(card(id)?.schoolLine).toBe('奥术');
    });
    it('火焰领主的两个学派等级相加', () => {
        expect(card(2818)?.level).toBe(6);
    });
    it.each([[2821, 5], [2904, 6]])('%i 无限次数的防御', (id, minRoll) => {
        expect(getMageWarsObjectDefenseProfiles(creature(id))).toContainEqual(expect.objectContaining({ minRoll, usesPerRound: null }));
    });
    it('山猫的防御只能对近战使用', () => {
        const cat = creature(2906);
        const defense = getMageWarsObjectDefenseProfiles(cat)[0];
        expect(isMageWarsObjectDefenseProfileReady(cat, defense, 'ranged')).toBe(false);
        expect(isMageWarsObjectDefenseProfileReady(cat, defense, 'melee')).toBe(true);
    });
    it('月光妖精对抗虚体的攻击加值不会令她自身变成虚体或非活体', () => {
        expect(isMageWarsCorporealCreatureArenaObject(creature(2904))).toBe(true);
        expect(isMageWarsLivingArenaObject(creature(2904))).toBe(true);
    });
    it('闪电天使有飞行、庇护和闪电抗性，未获得怒气时不附送近战加值', () => {
        const angel = creature(2817);
        const core = withArenaObject(setupState().core, angel);
        expect(isMageWarsFlyingArenaObject(angel, core)).toBe(true);
        expect(resolveMageWarsObjectAegisValue(core, angel)).toBe(1);
        expect(angel.attackOrTraitLine).toContain('闪电-2');
        expect(resolveMageWarsObjectMeleeDiceModifier(core, angel, getMageWarsObjectAttackProfiles(angel)[0])).toBe(0);
    });
    it('尖齿与利爪也影响其他区域的敌方动物，不影响非动物', () => {
        const totem = makeArenaObject('totem', '0', 'a2', { kind: 'conjuration', sourceSpellCardId: 2206, anchoredToZoneId: 'a2' });
        const core = withArenaObject(setupState().core, totem);
        for (const [id, expected] of [[2819, 1], [2817, 0]]) {
            const target = creature(id, '1');
            expect(resolveMageWarsObjectMeleePierceModifier(core, target, getMageWarsObjectAttackProfiles(target)[0])).toBe(expected);
        }
    });
    it('阿希拉之戒只减免神圣系咒语和结界展示费用', () => {
        const ring = makeArenaObject('ring', '1', zone, { kind: 'equipment', sourceSpellCardId: 3801, anchoredToPlayerId: '1' });
        const core = withArenaObject(setupState().core, ring);
        for (const id of [2811, 1706, 2219, 3801, 1813, 3419]) expect(resolveMageWarsEquipmentSpellCostReductionSource(core, '1', card(id)!)).toBeUndefined();
        expect(resolveMageWarsEquipmentSpellCostReductionSource(core, '1', card(1813)!, 'reveal')?.amount).toBe(1);
        expect(resolveMageWarsEquipmentSpellCostReductionSource(core, '1', card(3402)!)?.amount).toBe(1);
    });
    it('头狼只增强同区的其他友方犬科，自身、熊和敌人均无加值', () => {
        const alpha = creature(2806);
        const core = withArenaObject(setupState().core, alpha);
        for (const [target, bonus] of [[alpha, 0], [creature(2819), 1], [creature(2812), 1], [creature(2802), 0], [creature(2819, '1'), 0]] as const) {
            expect(resolveMageWarsObjectEffectiveArmor(core, target)).toBe(target.armor + bonus);
            expect(resolveMageWarsObjectMeleeDiceModifier(core, target, getMageWarsObjectAttackProfiles(target)[0])).toBe(bonus);
        }
    });
});
