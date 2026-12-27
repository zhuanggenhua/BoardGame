import { beforeEach, describe, expect, it } from 'vitest';
import { initAllAbilities, resetAbilityInit } from '../../abilities';
import { SU_COMMANDS } from '../../domain/types';
import { runCommand } from '../testRunner';
import { makeBase, makeCard, makeMatchState, makeMinion, makePlayer, makeState, respondToPromptOption, getSimpleChoicePrompt, getPromptOptions } from '../helpers';

const random = { random: () => 0, d: () => 1, range: (min: number) => min, shuffle: <T>(items: T[]) => [...items].reverse() };
const id = (name: string) => `diy_konoha_${name}`;
const minion = (uid: string, name: string, controller: string, power: number) => makeMinion(uid, id(name), controller, power);

function play(name: string, type: 'minion' | 'action', bases: ReturnType<typeof makeBase>[], deck = [] as ReturnType<typeof makeCard>[], discard = [] as ReturnType<typeof makeCard>[]) {
    const core = makeState({ bases, players: {
        '0': makePlayer('0', { hand: [makeCard('play', id(name), type, '0')], deck, discard }), '1': makePlayer('1'),
    } });
    const played = runCommand(makeMatchState(core), { type: type === 'minion' ? SU_COMMANDS.PLAY_MINION : SU_COMMANDS.PLAY_ACTION,
        playerId: '0', payload: { cardUid: 'play', ...(type === 'minion' ? { baseIndex: 0 } : {}) } } as any, random);
    expect(played.success, played.error).toBe(true);
    return played.finalState;
}
function choose(state: ReturnType<typeof play>, uid: string) {
    return respondToPromptOption(state, option => option.value?.minionUid === uid || option.value?.cardUid === uid, uid, '0', random).finalState.core;
}

describe('Konoha gameplay', () => {
    beforeEach(() => { resetAbilityInit(); initAllAbilities(); });
    it('Naruto searches exactly one same-name minion, plays it without recursion, and shuffles the remainder', () => {
        const deck = [makeCard('n1', id('naruto'), '0'), makeCard('s', id('sakura'), '0'), makeCard('n2', id('naruto'), '0')];
        const state = play('naruto', 'minion', [makeBase('base_diy_konoha_village')], deck).core;
        expect(state.bases[0].minions.map(m => m.uid)).toEqual(['play', 'n1']);
        expect(state.players['0'].deck.map(c => c.uid)).toEqual(['n2', 's']);
        expect(state.players['0'].minionsPlayed).toBe(1);
    });
    it('Nine Tails adds two counters, including to an enemy minion', () => {
        const state = play('nine_tails', 'action', [makeBase('base_diy_konoha_village', [minion('enemy', 'naruto', '1', 2)])]);
        expect(choose(state, 'enemy').bases[0].minions[0].powerCounters).toBe(2);
    });
    it('Sakura Resolve buffs all same-name minions on different bases, including enemies', () => {
        const state = play('sakura_resolve', 'action', [makeBase('base_diy_konoha_village', [minion('a', 'naruto', '0', 2), minion('b', 'sakura', '0', 2)]), makeBase('base_diy_konoha_final_valley', [minion('c', 'naruto', '1', 2)])]);
        const core = choose(state, 'a');
        expect(core.bases.flatMap(b => b.minions.map(m => m.tempPowerModifier ?? 0))).toEqual([2, 0, 2]);
    });
    it('Fireball uses current controlled minion count, including a target on another base', () => {
        const state = play('fireball', 'action', [makeBase('base_diy_konoha_village', [minion('a', 'naruto', '0', 2), minion('b', 'sakura', '0', 2)]), makeBase('base_diy_konoha_final_valley', [minion('c', 'naruto', '1', 2), minion('d', 'sasuke', '1', 3)])]);
        const prompt = getSimpleChoicePrompt(state, id('fireball'));
        expect(getPromptOptions(prompt).some(o => o.value?.minionUid === 'd')).toBe(false);
        expect(choose(state, 'c').bases[1].minions.map(m => m.uid)).toEqual(['d']);
    });
    it('Hounds minion mode recycles exactly one action, not a minion', () => {
        const state = play('ninken', 'minion', [makeBase('base_diy_konoha_village')], [makeCard('d', id('naruto'), '0')], [makeCard('a', id('kunai'), 'action', '0'), makeCard('m', id('sakura'), '0')]);
        const prompt = getSimpleChoicePrompt(state, id('ninken'));
        expect(getPromptOptions(prompt).some(o => o.value?.cardUid === 'm')).toBe(false);
        const core = choose(state, 'a');
        expect(core.players['0'].deck.map(c => c.uid)).toEqual(['a', 'd']);
        expect(core.players['0'].discard.map(c => c.uid)).toEqual(['m']);
    });
});

import { fireTriggers } from '../../domain/ongoingEffects';
import { applyEvents } from '../helpers';

describe('Konoha relocation and end-of-turn effects', () => {
    beforeEach(() => { resetAbilityInit(); initAllAbilities(); });
    it('Explosive Tag destroys its zero-power host at either player turn end without returning the tag', () => {
        const host = makeMinion('host', id('naruto'), '1', 2, { attachedActions: [{ uid: 'tag', defId: id('explosive_tag'), ownerId: '0' }] });
        const core = makeState({ bases: [makeBase('base_diy_konoha_village', [host])] });
        const result = fireTriggers(core, 'onTurnEnd', { state: core, matchState: makeMatchState(core), playerId: '1', now: 40 });
        const next = applyEvents(core, result.events);
        expect(next.bases[0].minions).toHaveLength(0);
        expect(next.players['0'].discard.map(c => c.uid)).toContain('tag');
        expect(next.players['0'].hand.map(c => c.uid)).not.toContain('tag');
    });
    it('Sasuke swaps with another controlled minion across bases', () => {
        const state = makeState({ bases: [makeBase('base_diy_konoha_village', [minion('s', 'sasuke', '0', 3)]), makeBase('base_diy_konoha_final_valley', [minion('n', 'naruto', '0', 2), minion('e', 'naruto', '1', 2)])] });
        const result = runCommand(makeMatchState(state), { type: SU_COMMANDS.USE_TALENT, playerId: '0', payload: { minionUid: 's', baseIndex: 0 } } as any, random);
        expect(result.success, result.error).toBe(true);
        const core = choose(result.finalState, 'n');
        expect(core.bases[0].minions.map(m => m.uid)).toEqual(['n']);
        expect(core.bases[1].minions.map(m => m.uid).sort()).toEqual(['e', 's']);
    });
    it('Substitution swaps two controlled minions as an ordinary action', () => {
        const state = play('substitution', 'action', [makeBase('base_diy_konoha_village', [minion('a', 'naruto', '0', 2)]), makeBase('base_diy_konoha_final_valley', [minion('b', 'sasuke', '0', 3)])]);
        const first = respondToPromptOption(state, o => o.value?.minionUid === 'a', 'a', '0', random).finalState;
        const core = choose(first, 'b');
        expect(core.bases.map(b => b.minions[0].uid)).toEqual(['b', 'a']);
    });
    it('Kunai relocates itself without replaying it and keeps its talent used', () => {
        const host = makeMinion('host', id('naruto'), '1', 2, { attachedActions: [{ uid: 'kunai', defId: id('kunai'), ownerId: '0' }] });
        const state = makeState({ bases: [makeBase('base_diy_konoha_village', [host]), makeBase('base_diy_konoha_final_valley', [minion('target', 'sasuke', '1', 3)])] });
        const result = runCommand(makeMatchState(state), { type: SU_COMMANDS.USE_TALENT, playerId: '0', payload: { ongoingCardUid: 'kunai', baseIndex: 0 } } as any, random);
        expect(result.success, result.error).toBe(true);
        const core = choose(result.finalState, 'target');
        expect(core.bases[0].minions[0].attachedActions).toHaveLength(0);
        expect(core.bases[1].minions[0].attachedActions).toEqual([expect.objectContaining({ uid: 'kunai', talentUsed: true })]);
    });
});

describe('Konoha triggered state changes', () => {
    beforeEach(() => { resetAbilityInit(); initAllAbilities(); });
    it('Sakura draws once for a two-counter gain, not once per counter', () => {
        const state = play('nine_tails', 'action', [makeBase('base_diy_konoha_final_valley', [minion('s', 'sakura', '0', 2)])], [makeCard('d1', id('naruto'), '0'), makeCard('d2', id('naruto'), '0')]);
        const core = choose(state, 's');
        expect(core.players['0'].hand.map(c => c.uid)).toEqual(['d1']);
        expect(core.players['0'].deck.map(c => c.uid)).toEqual(['d2']);
    });
    it('Leaf Village grants only one extra minion for two attachments in the same turn', () => {
        const core = makeState({ bases: [makeBase('base_diy_konoha_village', [minion('s', 'sasuke', '1', 3)])], players: {
            '0': makePlayer('0', { actionLimit: 2, hand: [makeCard('k', id('kunai'), 'action', '0'), makeCard('t', id('explosive_tag'), 'action', '0')] }), '1': makePlayer('1'),
        } });
        const attach = (state: ReturnType<typeof makeMatchState>, uid: string) => runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: uid, targetBaseIndex: 0, targetMinionUid: 's' } } as any, random);
        const first = attach(makeMatchState(core), 'k');
        expect(first.success, first.error).toBe(true);
        expect(first.finalState.core.players['0'].minionLimit).toBe(2);
        const second = attach(first.finalState, 't');
        expect(second.success, second.error).toBe(true);
        expect(second.finalState.core.players['0'].minionLimit).toBe(2);
    });
});

describe('Ninja Way hand limit', () => {
    beforeEach(() => { resetAbilityInit(); initAllAbilities(); });
    it('offers an extra special play when a Sakura draw reaches the hand limit during play', () => {
        const hand = [makeCard('way', id('ninja_way'), 'action', '0'), makeCard('buff', id('nine_tails'), 'action', '0'),
            ...Array.from({length: 8}, (_, i) => makeCard('f'+i, id('naruto'), '0'))];
        const core = makeState({ bases: [makeBase('base_diy_konoha_final_valley', [minion('s','sakura','0',2)])], players: {
            '0': makePlayer('0', {hand, deck:[makeCard('draw',id('naruto'),'0')]}), '1': makePlayer('1'),
        } });
        const played = runCommand(makeMatchState(core), {type:SU_COMMANDS.PLAY_ACTION, playerId:'0', payload:{cardUid:'buff'}} as any, random);
        expect(played.success, played.error).toBe(true);
        const after = respondToPromptOption(played.finalState, o => o.value?.minionUid === 's', 's', '0', random).finalState;
        expect(after.core.players['0'].hand).toHaveLength(10);
        const reaction = getSimpleChoicePrompt(after, 'smashup_reaction_choose');
        expect(reaction).toBeTruthy();
        const options = getPromptOptions(reaction);
        expect(options.some(o => JSON.stringify(o).includes('ninja_way'))).toBe(true);
        const resolved = respondToPromptOption(after, o => JSON.stringify(o).includes('ninja_way'), 'way', '0', random).finalState;
        expect(resolved.core.players['0'].hand.some(c=>c.uid==='way')).toBe(false);
        expect(resolved.core.players['0'].minionLimit).toBe(2);
        expect(resolved.core.players['0'].actionLimit).toBe(2);
    });
});

import { scoreBaseViaFlow } from '../helpers';
describe('Final Valley after scoring', () => {
    beforeEach(() => { resetAbilityInit(); initAllAbilities(); });
    it('excludes the winner and lets a losing player return a winner minion to its owner', () => {
        const core = makeState({ bases:[makeBase('base_diy_konoha_final_valley',[minion('winner','kakashi','0',15), minion('loser','sasuke','1',5)])] });
        const result = scoreBaseViaFlow(core, 0, ['base_diy_konoha_village'], '0', 100, random);
        const state = result.matchState!;
        expect(getSimpleChoicePrompt(state, 'base_diy_konoha_final_valley')).toBeTruthy();
        const response = respondToPromptOption(state, o=>o.value?.minionUid==='winner', 'winner', '1', random);
        expect(response.finalState.core.players['0'].hand.some(c=>c.uid==='winner')).toBe(true);
        expect(response.finalState.core.players['1'].hand.some(c=>c.uid==='winner')).toBe(false);
    });
});
