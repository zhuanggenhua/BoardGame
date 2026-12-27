import { expect, it } from 'vitest';
import { D6_SIDES } from '../manor/boardDice';

it('骰子按物理世界的 Z 轴朝上，六面和对面点数匹配', () => {
    expect(D6_SIDES[4]).toBe(6);
    for (const i of [0, 2, 4]) expect(D6_SIDES[i] + D6_SIDES[i + 1]).toBe(7);
});
