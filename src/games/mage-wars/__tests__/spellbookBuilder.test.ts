import { describe, expect, it } from 'vitest';
import { getPresetSpellbookEntriesFromConfig, getMageWarsSpellCardFromConfig, getMageWarsSpellCardsFromConfig } from '../data/configPackage';
import { MAGE_IDS } from '../domain/ids';
import { calculateMageWarsSpellbookBuildSummary, getMageWarsSpellbookCardCost, getMageWarsSpellbookCopyLimitForCard, getMageWarsSpellSchools } from '../domain/spellbookBuilder';

describe('Mage Wars spellbook builder filters', () => {
    it('编辑同名版本时扣除另一卡号的份数，删除后立即返还', () => {
        const entries = [{ spellCardId: 1813, count: 4 }, { spellCardId: 1911, count: 1 }];
        expect(getMageWarsSpellbookCopyLimitForCard(1911, entries)).toBe(2);
        expect(getMageWarsSpellbookCopyLimitForCard(1813, entries)).toBe(5);
        expect(getMageWarsSpellbookCopyLimitForCard(1911, entries.slice(1))).toBe(6);
    });
    it.each([[MAGE_IDS.BEASTMASTER_APPRENTICE, 118], [MAGE_IDS.PRIESTESS_APPRENTICE, 120],
        [MAGE_IDS.WARLOCK_APPRENTICE, 120], [MAGE_IDS.WIZARD_APPRENTICE, 120]] as const)(
        '%s 标准书按每张牌实际计价，移除一张只退回该牌分数', (mage, points) => {
            const entries = getPresetSpellbookEntriesFromConfig(mage);
            expect(calculateMageWarsSpellbookBuildSummary(mage, entries).pointsUsed).toBe(points);
            const [first, ...rest] = entries;
            expect(calculateMageWarsSpellbookBuildSummary(mage, rest).pointsUsed)
                .toBe(points - getMageWarsSpellbookCardCost(mage, first.spellCardId)!.points * first.count);
        });
    it('印刷的学派图标决定构筑费用，不能把效果关键词当作受训学派', () => {
        const beast = MAGE_IDS.BEASTMASTER_APPRENTICE;
        const warlock = MAGE_IDS.WARLOCK_APPRENTICE;
        expect(getMageWarsSpellSchools(getMageWarsSpellCardFromConfig(1703)!)).toEqual(['风力']);
        expect(getMageWarsSpellbookCardCost(beast, 2818)?.points).toBe(14);
        expect(getMageWarsSpellbookCardCost(warlock, 2818)?.points).toBe(6);
        expect(getMageWarsSpellbookCardCost(beast, 2212)?.points).toBe(5);
        expect(getMageWarsSpellbookCardCost(warlock, 2212)?.points).toBe(3);
        expect(getMageWarsSpellbookCardCost(warlock, 3701)?.points).toBe(2);
        expect(getMageWarsSpellbookCardCost(warlock, 3716)?.points).toBe(2);
        expect(getMageWarsSpellbookCardCost(beast, 3716)?.points).toBe(4);
    });

    it('初级结界迁移只需一点，死亡链接与生命汲取要求黑暗受训，圣疗神恩是史诗', () => {
        expect(getMageWarsSpellbookCardCost(MAGE_IDS.BEASTMASTER_APPRENTICE, 3412)?.points).toBe(1);
        for (const id of [1801, 3400]) expect(getMageWarsSpellbookCardCost(MAGE_IDS.WIZARD_APPRENTICE, id)?.restrictionReason).toBeTruthy();
        expect(getMageWarsSpellbookCopyLimitForCard(3423)).toBe(1);
    });
    it('史诗限制取牌自身特性，不能把只能绑定非史诗的魔杖判为史诗', () => {
        for (const id of [1812, 2203, 2209, 2218, 2223]) expect(getMageWarsSpellbookCopyLimitForCard(id)).toBe(1);
        for (const id of [3716, 3725]) expect(getMageWarsSpellbookCopyLimitForCard(id)).toBe(4);
    });

    it('keeps school filters to real school or element axes instead of creature/equipment subtypes', () => {
        const fireball = getMageWarsSpellCardFromConfig(1700);
        const timberWolf = getMageWarsSpellCardFromConfig(2819);
        const swampBat = getMageWarsSpellCardFromConfig(2825);
        const leatherGloves = getMageWarsSpellCardFromConfig(3702);

        expect(fireball).toBeTruthy();
        expect(timberWolf).toBeTruthy();
        expect(swampBat).toBeTruthy();
        expect(leatherGloves).toBeTruthy();

        expect(getMageWarsSpellSchools(fireball!)).toContain('火焰');
        expect(getMageWarsSpellSchools(timberWolf!)).toContain('自然');
        expect(getMageWarsSpellSchools(swampBat!)).toContain('黑暗');
        expect(getMageWarsSpellSchools(swampBat!)).not.toEqual(expect.arrayContaining(['动物', '蝙蝠']));
        expect(getMageWarsSpellSchools(leatherGloves!)).not.toContain('手套');
    });

    it('does not leak raw type-line subtypes into the builder school option set', () => {
        const allSchools = getMageWarsSpellCardsFromConfig().flatMap((spell) => getMageWarsSpellSchools(spell));

        expect(allSchools).toEqual(expect.arrayContaining(['自然', '火焰', '圣光', '黑暗']));
        expect(allSchools).not.toEqual(expect.arrayContaining(['蝙蝠', '手套', '靴子', '传送门', '胸甲']));
    });
});
