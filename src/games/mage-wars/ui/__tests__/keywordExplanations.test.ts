import { describe, expect, it } from 'vitest';
import { getMageWarsSpellCardFromConfig } from '../../data/configPackage';
import { mageWarsKeywordExplanations } from '../keywordExplanations';

describe('法师战争卡牌词条解释', () => {
    it('从正式卡牌配置提取关键词', () => {
        expect(mageWarsKeywordExplanations(getMageWarsSpellCardFromConfig(2802)).map(item=>item.key)).toContain('pierce');
        expect(mageWarsKeywordExplanations(getMageWarsSpellCardFromConfig(2906)).map(item=>item.key)).toContain('charge');
    });
    it('施法行动速度也由结构化配置收集，普通伤害类型不误报为修正',()=>{
        const fireball=getMageWarsSpellCardFromConfig(1700)!;
        expect(mageWarsKeywordExplanations(fireball).map(item=>item.key)).toContain('quick-action');
        expect(mageWarsKeywordExplanations(getMageWarsSpellCardFromConfig(1701)).map(item=>item.key)).toContain('full-action');
        expect(mageWarsKeywordExplanations({...fireball,typeLine:'',attackOrTraitLine:'',rulesText:''}).some(item=>item.key==='damage-type-modifier')).toBe(false);
    });
    it('从卡牌配置自动识别机制与带实际数值的霜冻抗性，不把攻击类型当作抗性',()=>{
        const entries=mageWarsKeywordExplanations(getMageWarsSpellCardFromConfig(2802));
        expect(entries).toContainEqual({id:'damage-type-modifier:霜冻',key:'damage-type-modifier',printedTerm:'霜冻−3'});
        expect(entries.map(item=>item.key)).toEqual(expect.arrayContaining(['quick-action','full-action','melee']));
        expect(new Set(entries.map(item=>item.id)).size).toBe(entries.length);
    });
});
