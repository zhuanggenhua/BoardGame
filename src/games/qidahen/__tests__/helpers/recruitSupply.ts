import { expect } from 'vitest';
import type { QidahenCore } from '../../domain/types';

/** 测试玩家明确选回后方步兵，保留教程后续要用的前线部队。 */
export function chooseReplacements(read: () => QidahenCore, choose: (id: string) => void) {
    const count = read().recruitSelection?.replacement?.required ?? 0;
    for (let i = 0; i < count; i++) {
        const selection = read().recruitSelection!;
        expect(selection.replacement?.returned).toHaveLength(i);
        const eligible = selection.choices.filter(c => !c.id.includes('farm-') && !c.id.includes('datong')
            && !c.id.includes('liaodong') && !c.id.includes('liaobei'));
        const choice = eligible.find(c => c.label !== selection.targetRegionName) ?? selection.choices[0];
        expect(choice.id).toMatch(/^return:/);
        choose(choice.id);
    }
    expect(read().recruitSelection?.replacement).toBeUndefined();
}
