import { describe, expect, it } from 'vitest';
import { getAllBaseDefs, getBaseDefIdsForFactions, getFactionCards } from '../data/cards';
import { getVisibleFactionMetadata } from '../ui/factionMeta';
import { getSmashUpDefaultIncludedFactionIds, isSmashUpFactionAvailableForParticipation } from '../factionParticipationPool';

describe('木叶忍者录入合同', () => {
    const faction = 'diy_konoha';
    it('14 个卡面、20 张实体、单一混合牌，起爆符替换手里剑', () => {
        const cards = getFactionCards(faction);
        expect(cards).toHaveLength(14);
        expect(cards.reduce((sum, card) => sum + card.count, 0)).toBe(20);
        expect(cards.filter(card => card.type === 'fusion')).toHaveLength(1);
        expect(cards.find(card => card.id === 'diy_konoha_explosive_tag')).toBeDefined();
        expect(cards.some(card => card.id.includes('shuriken'))).toBe(false);
        expect(cards.filter(card => card.count > 1).map(card => [card.id, card.count]).sort()).toEqual([
            ['diy_konoha_kunai', 2], ['diy_konoha_naruto', 4], ['diy_konoha_sakura', 2], ['diy_konoha_sasuke', 2],
        ]);
    });

    it('验收后在启用 DIY 的房间进入默认池，未启用 DIY 仍不可选', () => {
        expect(getAllBaseDefs().filter(base => base.faction === faction).map(base => [base.breakpoint, base.vpAwards])).toEqual([
            [20, [3, 1, 1]], [23, [4, 2, 1]],
        ]);
        expect(isSmashUpFactionAvailableForParticipation(faction, ['diy'])).toBe(true);
        expect(isSmashUpFactionAvailableForParticipation(faction, [])).toBe(false);
        expect(getSmashUpDefaultIncludedFactionIds(['diy'])).toContain(faction);
        expect(getVisibleFactionMetadata('zh-CN', ['diy']).some(meta => meta.id === faction)).toBe(true);
        expect(getBaseDefIdsForFactions([faction], ['diy'])).toEqual(expect.arrayContaining(['base_diy_konoha_final_valley', 'base_diy_konoha_village']));
        expect(getBaseDefIdsForFactions([faction], ['diy'], { includeInProgress: false })).toEqual(expect.arrayContaining(['base_diy_konoha_final_valley', 'base_diy_konoha_village']));
    });
});

import { initAllAbilities, resetAbilityInit } from '../abilities';
import { getEffectivePower, getEffectiveBreakpoint } from '../domain/ongoingModifiers';
import { isCardSuppressed, isBaseAbilitySuppressed } from '../domain/ongoingEffects';
import { makeMinion, makeBase, makeState } from './helpers';

describe('Konoha persistent effects', () => {
    it('applies the attachment power modifiers and only hounds suppress minion abilities', () => {
        resetAbilityInit();
        initAllAbilities();
        const minions = ['ninken', 'kunai', 'explosive_tag'].map(id => makeMinion(id, 'diy_konoha_kakashi', '0', 5, {
            attachedActions: [{ uid: `a-${id}`, defId: `diy_konoha_${id}`, ownerId: '1' }],
        }));
        const state = makeState({ bases: [makeBase('base_diy_konoha_village', minions)] });
        expect(minions.map(m => getEffectivePower(state, m, 0))).toEqual([2, 3, 3]);
        expect(minions.map(m => isCardSuppressed(state, m.uid))).toEqual([true, false, false]);
    });
    it('graffiti suppresses only its own base and lowers its breakpoint by three', () => {
        resetAbilityInit();
        initAllAbilities();
        const state = makeState({ bases: [
            makeBase({ defId: 'base_diy_konoha_village', ongoingActions: [{ uid: 'graffiti', defId: 'diy_konoha_graffiti', ownerId: '0' }] }),
            makeBase('base_diy_konoha_final_valley'),
        ] });
        expect([getEffectiveBreakpoint(state, 0), getEffectiveBreakpoint(state, 1)]).toEqual([20, 20]);
        expect([isBaseAbilitySuppressed(state, 0), isBaseAbilitySuppressed(state, 1)]).toEqual([true, false]);
    });
});
