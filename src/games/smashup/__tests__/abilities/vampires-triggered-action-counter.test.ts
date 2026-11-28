import { beforeAll, expect, it } from 'vitest';
import { replayMatchStateEvents } from '../../../../engine/pipeline';
import { initAllAbilities, resetAbilityInit } from '../../abilities';
import { SmashUpDomain } from '../../domain';
import { SU_COMMANDS } from '../../domain/types';
import { getFirstPrompt, getPromptSourceId, makeBase, makeCard, makeMatchState, makeMinion, makePlayer, makeState, respondToPromptOption } from '../helpers';
import { runCommand } from '../testRunner';

beforeAll(() => { resetAbilityInit(); initAllAbilities(); });

it.each(['vampire_buffet_pod', 'vampire_mad_monster_party_pod'])('%s 因消灭打出时先开放反制', (specialDefId) => {
    const state = makeMatchState(makeState({ players: {
        '0': makePlayer('0', { hand: [makeCard('destroy', 'bear_cavalry_bear_necessities', 'action', '0'),
            makeCard('special', specialDefId, 'action', '0')], deck: [makeCard('draw-1', 'wizard_neophyte', 'minion', '0'),
            makeCard('draw-2', 'wizard_neophyte', 'minion', '0')] }),
        '1': makePlayer('1', { hand: [makeCard('counter', 'geeks_force_of_wil', 'action', '1')] }),
    }, bases: [makeBase('base_a', [makeMinion('ally', 'ninja_acolyte', '0', 2), makeMinion('victim', 'ninja_acolyte', '1', 2)])] }));
    const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'destroy' } });
    const passed = respondToPromptOption(played.finalState, option => option.value?.pass, '让过消灭行动', '1');
    const destroyed = respondToPromptOption(passed.finalState, option => option.value?.uid === 'victim', '消灭对手随从', '0');
    expect(destroyed.success, destroyed.error).toBe(true);
    const trigger = respondToPromptOption(destroyed.finalState, option => option.value?.triggerId?.includes(specialDefId), '选择手牌触发', '0');
    const chosen = respondToPromptOption(trigger.finalState, option => option.value?.play, '打出手牌行动', '0');
    expect(chosen.success, chosen.error).toBe(true);
    expect(getPromptSourceId(getFirstPrompt(chosen.finalState))).toBe('smashup_action_counter_choose');
    expect(chosen.finalState.core.players['0'].hand.map(card => card.uid)).not.toContain('draw-1');
    expect(chosen.finalState.core.bases[0].minions.find(minion => minion.uid === 'ally')?.powerCounters ?? 0).toBe(0);
    expect(chosen.finalState.core.resolvingActions?.filter(entry => entry.card.uid === 'special')).toHaveLength(1);
    const snapshot = JSON.parse(JSON.stringify(chosen.finalState));
    const countered = respondToPromptOption(snapshot, option => option.value?.cardUid === 'counter', '反制触发行动', '1');
    expect(countered.success, countered.error).toBe(true);
    expect(countered.finalState.core.players['0'].hand.map(card => card.uid)).not.toContain('draw-1');
    expect(countered.finalState.core.bases[0].minions.find(minion => minion.uid === 'ally')?.powerCounters ?? 0).toBe(0);
    expect(countered.finalState.core.players['0'].discard.filter(card => card.uid === 'special')).toHaveLength(1);
    const replayed = replayMatchStateEvents(SmashUpDomain, snapshot, countered.events);
    expect(replayed.core.players['0'].discard.filter(card => card.uid === 'special')).toHaveLength(1);
    const allowed = respondToPromptOption(JSON.parse(JSON.stringify(chosen.finalState)), option => option.value?.pass, '让过触发行动', '1');
    expect(allowed.success, allowed.error).toBe(true);
    if (specialDefId === 'vampire_buffet_pod') {
        expect(allowed.finalState.core.players['0'].hand.map(card => card.uid)).toEqual(['draw-1', 'draw-2']);
    } else {
        expect(allowed.finalState.core.bases[0].minions.find(minion => minion.uid === 'ally')?.powerCounters).toBe(1);
    }
    expect(allowed.finalState.core.players['0'].discard.filter(card => card.uid === 'special')).toHaveLength(1);
});
