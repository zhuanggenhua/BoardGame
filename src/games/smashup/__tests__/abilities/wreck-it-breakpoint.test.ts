import { beforeEach, expect, it } from 'vitest';
import { initAllAbilities, resetAbilityInit } from '../../abilities';
import { getEffectiveBreakpoint } from '../../domain/ongoingModifiers';
import { makeBase, makeState } from '../helpers';

beforeEach(() => { resetAbilityInit(); initAllAbilities(); });

it('我要破坏它附着仪式场所时将临界点从20降到17', () => {
    const base = makeBase('base_ritual_site');
    const before = makeState({ bases: [base] });
    expect(getEffectiveBreakpoint(before, 0)).toBe(20);
    const after = makeState({ bases: [{ ...base, ongoingActions: [{ uid: 'wreck', defId: 'wreck_it_ralph_i_m_gonna_wreck_it', ownerId: '0' }] }] });
    expect(getEffectiveBreakpoint(after, 0)).toBe(17);
    const both = makeState({ bases: [{ ...base, ongoingActions: [
        { uid: 'wreck', defId: 'wreck_it_ralph_i_m_gonna_wreck_it', ownerId: '0' },
        { uid: 'haunt', defId: 'wraithrustlers_librarian_haunt', ownerId: '0' },
    ] }] });
    expect(getEffectiveBreakpoint(both, 0)).toBe(20);
});
