import { beforeEach, describe, expect, it } from 'vitest';
import { initAllAbilities, resetAbilityInit } from '../../abilities';
import { SU_COMMANDS } from '../../domain/types';
import { getEffectivePower } from '../../domain/ongoingModifiers';
import { runCommand } from '../testRunner';
import { makeBase, makeCard, makeMatchState, makeMinion, makePlayer, makeState, respondToPromptOption } from '../helpers';

const random = { random: () => 0, d: () => 1, range: (min: number) => min, shuffle: <T>(items: T[]) => [...items] };

describe('Konoha simultaneous exchange power observations', () => {
    beforeEach(() => { resetAbilityInit(); initAllAbilities(); });

    // Each Kneepads attachment gives every minion at its base +1. Swapping two
    // hosts therefore leaves a stationary Sakura unchanged, despite interim +1/-1.
    it.each([true, false])('compares the complete swap when both hosts have the aura: %s', bothHaveAura => {
        const host = (uid: string, withAura: boolean) => makeMinion(uid, 'diy_konoha_naruto', '0', 2, {
            attachedActions: withAura ? [{ uid: `a-${uid}`, defId: 'munchkin_treasure_kneepads_of_allure', ownerId: '0' }] : [],
        });
        const core = makeState({ bases: [
            makeBase('base_diy_konoha_final_valley', [makeMinion('sakura', 'diy_konoha_sakura', '0', 2), host('left', true)]),
            makeBase('base_diy_konoha_final_valley', [host('right', bothHaveAura)]),
        ], players: {
            '0': makePlayer('0', { hand: [makeCard('swap', 'diy_konoha_substitution', 'action', '0')],
                deck: [makeCard('draw1', 'diy_konoha_naruto', '0'), makeCard('draw2', 'diy_konoha_naruto', '0')] }),
            '1': makePlayer('1'),
        } });
        expect(getEffectivePower(core, core.bases[0].minions[0], 0)).toBe(3);
        const played = runCommand(makeMatchState(core), { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'swap' } }, random);
        expect(played.success, played.error).toBe(true);
        expect(played.finalState.core.players['0'].actionsPlayed).toBe(1);
        const first = respondToPromptOption(played.finalState, o => o.value?.minionUid === 'left', 'left', '0', random);
        expect(first.success, first.error).toBe(true);
        const second = respondToPromptOption(first.finalState, o => o.value?.minionUid === 'right', 'right', '0', random);
        expect(second.success, second.error).toBe(true);
        const next = second.finalState.core;
        expect(next.bases[0].minions.map(m => m.uid)).toEqual(['sakura', 'right']);
        expect(next.bases[1].minions.map(m => m.uid)).toEqual(['left']);
        expect(getEffectivePower(next, next.bases[0].minions[0], 0)).toBe(bothHaveAura ? 3 : 2);
        expect(next.players['0'].hand.map(c => c.uid)).toEqual(bothHaveAura ? [] : ['draw1']);
        expect(next.triggerQueue ?? []).toHaveLength(0);
    });
});
