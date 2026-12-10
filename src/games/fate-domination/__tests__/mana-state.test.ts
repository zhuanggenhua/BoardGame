import { describe, expect, it } from 'vitest';
import { createSeededRandom } from '../../../engine';
import { FateDominationDomain } from '../domain';
import { canPayFateMana, changeFateMana } from '../domain/mana';
import { fateNormalAttackCount } from '../domain/attackSelection';

const player = () => FateDominationDomain.setup(['0', '1'], createSeededRandom('mana-state')).players['0'];

describe('御主魔力规则', () => {
    it('按上限截取实际获得量，之后花费不减少本回合获得统计', () => {
        const initial = { ...player(), masterId: 'm_zouken', mana: 15, manaGainedThisRound: 1 };
        const gained = { ...initial, ...changeFateMana(initial, 4) };
        expect(gained).toMatchObject({ mana: 16, manaGainedThisRound: 2 });
        expect(changeFateMana(gained, -7)).toEqual({ mana: 9, manaGainedThisRound: 2 });
    });

    it('污染圣杯持有者可支付任何有限费用，且魔力不能增减', () => {
        const sakura = { ...player(), masterId: 'm_sakura', mana: 1, corruptedGrailActive: true };
        expect(canPayFateMana(sakura, 20)).toBe(true);
        expect(canPayFateMana(sakura, Infinity)).toBe(false);
        expect(changeFateMana(sakura, -20).mana).toBe(1);
        expect(changeFateMana(sakura, 20).mana).toBe(1);
        expect(fateNormalAttackCount(sakura)).toBe(3);
        expect(fateNormalAttackCount({ ...sakura, corruptedGrailActive: false })).toBe(2);
    });
});
