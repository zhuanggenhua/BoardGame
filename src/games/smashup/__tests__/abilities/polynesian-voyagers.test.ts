import { beforeEach, describe, expect, it } from 'vitest';

import { initAllAbilities, resetAbilityInit } from '../../abilities';
import { SU_COMMANDS, SU_EVENTS } from '../../domain/types';
import {
    getFirstPrompt,
    getPromptOptions,
    getSimpleChoicePrompt,
    makeBase,
    makeCard,
    makeMatchState,
    makeMinion,
    makePlayer,
    makeState,
    respondToPromptOption,
} from '../helpers';
import { runCommand } from '../testRunner';

const FIXED_RANDOM = {
    random: () => 0,
    d: () => 1,
    range: (min: number) => min,
    shuffle: <T>(items: T[]) => [...items],
};

describe('Polynesian Voyagers 自动选择回归', () => {
    beforeEach(() => {
        resetAbilityInit();
        initAllAbilities();
    });

    it('火山爆发只有一个己方随从时也先确认，且可以选择不移动', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    hand: [makeCard('volcano', 'polynesian_voyagers_volcanic_uprising', 'action', '0')],
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_island_chain', [
                makeMinion('only-own', 'polynesian_voyagers_tiki', '0', 2),
            ])],
            baseDeck: ['base_island_peak'],
        });

        const played = runCommand(
            makeMatchState(core),
            {
                type: SU_COMMANDS.PLAY_ACTION,
                playerId: '0',
                payload: { cardUid: 'volcano' },
            },
            FIXED_RANDOM,
        );

        expect(played.success).toBe(true);
        expect(played.events.some(event => event.type === SU_EVENTS.BASE_REPLACED)).toBe(true);
        expect(played.events.some(event => event.type === SU_EVENTS.MINION_MOVED)).toBe(false);
        const prompt = getSimpleChoicePrompt(played.finalState, 'polynesian_voyagers_volcanic_uprising');
        expect(prompt.playerId).toBe('0');
        expect(getPromptOptions(prompt).map(option => option.value?.minionUid).filter(Boolean)).toEqual(['only-own']);

        const skipped = respondToPromptOption(
            played.finalState,
            option => option.value?.skip === true,
            '火山爆发选择不移动',
            '0',
            FIXED_RANDOM,
        );

        expect(skipped.success).toBe(true);
        expect(skipped.events.some(event => event.type === SU_EVENTS.MINION_MOVED)).toBe(false);
        expect(skipped.finalState.core.bases[0].minions.map(minion => minion.uid)).toEqual(['only-own']);
    });

    it('火山爆发只有一个己方随从时按玩家确认移动，不自动提前移动', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    hand: [makeCard('volcano', 'polynesian_voyagers_volcanic_uprising', 'action', '0')],
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_island_chain', [
                makeMinion('only-own', 'polynesian_voyagers_tiki', '0', 2),
            ])],
            baseDeck: ['base_island_peak'],
        });

        const played = runCommand(
            makeMatchState(core),
            {
                type: SU_COMMANDS.PLAY_ACTION,
                playerId: '0',
                payload: { cardUid: 'volcano' },
            },
            FIXED_RANDOM,
        );
        const moved = respondToPromptOption(
            played.finalState,
            option => option.value?.minionUid === 'only-own',
            '火山爆发确认唯一己方随从',
            '0',
            FIXED_RANDOM,
        );

        expect(moved.success).toBe(true);
        expect(moved.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.MINION_MOVED,
            payload: expect.objectContaining({ minionUid: 'only-own', fromBaseIndex: 0, toBaseIndex: 1 }),
        }));
        expect(moved.finalState.core.bases[0].minions).toHaveLength(0);
        expect(moved.finalState.core.bases[1].minions.map(minion => minion.uid)).toEqual(['only-own']);
    });

    it.each(['add', 'replace', 'refill'])('火山爆发有空基地时按玩家选择结算 %s，不提前更换基地', mode => {
        const core = makeState({
            players: {
                '0': makePlayer('0', { hand: [makeCard('volcano', 'polynesian_voyagers_volcanic_uprising', 'action', '0')] }),
                '1': makePlayer('1'),
            },
            bases: [
                makeBase('base_island_chain', [makeMinion('own', 'polynesian_voyagers_tiki', '0', 2)]),
                makeBase({ defId: 'base_the_mothership', ongoingActions: [{ uid: 'left', ownerId: '1', defId: 'alien_jammed_signal' }] }),
                makeBase('base_the_homeworld', [makeMinion('other', 'alien_invader', '1', 3)]),
            ],
            baseDeck: mode === 'refill' ? ['base_island_peak'] : ['base_island_peak', 'base_tortuga', 'base_rhodes_plaza'],
            baseDiscard: ['base_the_factory'],
        });
        const opened = runCommand(makeMatchState(core), {
            type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'volcano' },
        }, FIXED_RANDOM);
        expect(opened.success, opened.error).toBe(true);
        const choice = getSimpleChoicePrompt(opened.finalState, 'polynesian_voyagers_volcanic_uprising_mode');
        expect(getPromptOptions(choice).map(o => o.value.mode)).toEqual(['add', 'replace']);
        expect(opened.finalState.core.bases.map(b => b.defId)).toEqual(core.bases.map(b => b.defId));
        const chosen = respondToPromptOption(opened.finalState,
            o => o.value?.mode === (mode === 'add' ? 'add' : 'replace'), '选择火山爆发模式', '0', FIXED_RANDOM);
        expect(chosen.success, chosen.error).toBe(true);
        if (mode === 'add') {
            expect(chosen.finalState.core.bases[3].defId).toBe('base_island_peak');
            const moved = respondToPromptOption(chosen.finalState, o => o.value?.minionUid === 'own', '移到新基地', '0', FIXED_RANDOM);
            expect(moved.finalState.core.bases[3].minions.map(m => m.uid)).toEqual(['own']);
            expect(moved.finalState.core.bases[1].ongoingActions[0].uid).toBe('left');
            expect(getFirstPrompt(moved.finalState)).toBeFalsy();
            return;
        }
        const target = getSimpleChoicePrompt(chosen.finalState, 'polynesian_voyagers_volcanic_uprising_replace');
        expect(getPromptOptions(target).map(o => o.value.baseIndex)).toEqual([1]);
        const replaced = respondToPromptOption(chosen.finalState, o => o.value?.baseIndex === 1, '摧毁空基地', '0', FIXED_RANDOM);
        expect(replaced.success, replaced.error).toBe(true);
        const result = replaced.finalState.core;
        expect(result.bases.map(b => b.defId)).toEqual([
            'base_island_chain', 'base_island_peak', 'base_the_homeworld', mode === 'refill' ? 'base_the_factory' : 'base_tortuga',
        ]);
        expect(result.baseDeck).toEqual(mode === 'refill' ? ['base_the_mothership'] : ['base_rhodes_plaza']);
        expect(result.baseDiscard).toEqual(mode === 'refill' ? [] : ['base_the_factory', 'base_the_mothership']);
        expect(result.players['1'].discard.map(c => c.uid)).toContain('left');
        expect(result.bases[2].minions[0].uid).toBe('other');
        expect(replaced.events.some(e => e.type === SU_EVENTS.BASE_SCORED)).toBe(false);
        expect(getFirstPrompt(replaced.finalState)).toBeFalsy();
    });
});
