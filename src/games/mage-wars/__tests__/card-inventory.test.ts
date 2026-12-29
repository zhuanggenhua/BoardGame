import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { getMageWarsSpellCardFromConfig, MAGE_WARS_CONFIG_SOURCE_ID } from '../data/configPackage';

type SourceCard = {
    name: string;
    objectType: string;
    data: {
        cardId: number; printCode: string; sourceContract: string; atlasId: string; atlasCardId: number;
        frame: { left: number; top: number; width: number; height: number };
    };
};

const objects: SourceCard[] = JSON.parse(readFileSync(MAGE_WARS_CONFIG_SOURCE_ID, 'utf8')).objects;
const cards = objects.filter(o => o.objectType === 'card');
const sources = new Map([...new Set(cards.map(o => o.data.sourceContract))]
    .map(path => [path, readFileSync(path, 'utf8')] as const));

// 这里只拦截卡头和图集映射的回退。效果验证必须走领域命令。
describe('正式牌池与图集、录入来源', () => {
    it('158 个卡号唯一，印刷编号相同时必须指向同名牌', () => {
        expect(cards).toHaveLength(158);
        expect(new Set(cards.map(o => o.data.cardId)).size).toBe(158);
        const names = new Map<string, string>();
        for (const { name, data } of cards) {
            expect(names.get(data.printCode) ?? name).toBe(name);
            names.set(data.printCode, name);
        }
        expect(names.size).toBe(157);
    });

    it.each(cards)('$data.cardId $name 的卡头完整、原件和来源可定位', ({ data, name }) => {
        const spell = getMageWarsSpellCardFromConfig(data.cardId)!;
        expect(spell.name).toBe(name);
        expect(spell.level).toBeGreaterThan(0);
        expect(spell.range).toMatch(/^\d+-\d+$/);
        expect(spell.targetRule).toBeTruthy();
        expect(spell.targetRule).not.toMatch(/[`/]/);
        expect(spell.schoolLine).toBeTruthy();
        expect(spell.rawCost).toMatch(/^(?:X|\d+(?: \+ \d+)?)$/);
        expect(['quick', 'standard']).toContain(spell.spellActionSpeed);
        expect(sources.get(data.sourceContract)).toContain(name);
        expect(data.printCode).toMatch(/^[A-Z0-9]+$/);
        expect(data.atlasCardId).toBe(data.cardId);
        expect(existsSync(`public/assets/i18n/zh-CN/mage-wars/cards/spells/${data.atlasId}.png`)).toBe(true);
        const { left, top, width, height } = data.frame;
        expect(Math.min(left, top)).toBeGreaterThanOrEqual(0);
        expect(Math.min(width, height)).toBeGreaterThan(0);
        expect(Math.max(left + width, top + height)).toBeLessThanOrEqual(1.000001);
    });
});
