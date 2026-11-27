import { expect, it } from 'vitest';
import { initAllAbilities, resetAbilityInit } from '../../abilities';
import { SU_EVENTS } from '../../domain/types';
import { invokeRegisteredAbilityContract, makeBase, makeCard, makeMatchState, makeMinion, makePlayer, makeState, respondToPromptOption } from '../helpers';

it('团队合作不将木兰卡面的“这个角色”当作名字', () => {
    resetAbilityInit();
    initAllAbilities();
    const core = makeState({
        players: {
            '0': makePlayer('0', { discard: [makeCard('mulan-copy', 'mulan_mulan', 'minion', '0')] }),
            '1': makePlayer('1'),
        },
        bases: [makeBase('base_gingerbread_house', [makeMinion('mulan', 'mulan_mulan', '0', 5)])],
    });
    const random = { random: () => 0, d: () => 1, range: (min: number) => min, shuffle: <T>(items: T[]) => [...items] };
    const result = invokeRegisteredAbilityContract('grimms_fairy_tales_teamwork', 'onPlay', {
        state: core, matchState: makeMatchState(core), playerId: '0', cardUid: 'teamwork',
        defId: 'grimms_fairy_tales_teamwork', baseIndex: 0, random, now: 82,
    });
    const selected = respondToPromptOption(result.matchState!, option => option.value?.minionUid === 'mulan', '选择木兰', '0', random);
    expect(selected.events.some(event => event.type === SU_EVENTS.ABILITY_FEEDBACK
        && event.payload.messageKey === 'feedback.teamwork_no_named_minion')).toBe(true);
    expect(selected.finalState.core.players['0'].discard.map(card => card.uid)).toContain('mulan-copy');
});
