import { beforeEach, describe, expect, it } from 'vitest';
import { initAllAbilities, resetAbilityInit } from '../../abilities';
import { SU_COMMANDS } from '../../domain/types';
import {
    expectRegisteredAbilityContract,
    getPromptOptions,
    getSimpleChoicePrompt,
    invokeRegisteredAbilityContract,
    makeBase,
    makeCard,
    makeMatchState,
    makeMinion,
    makePlayer,
    makeState,
    respondToPromptOption,
} from '../helpers';
import { defaultTestRandom, runCommand } from '../testRunner';

const FIXED_RANDOM = {
    random: () => 0,
    d: () => 1,
    range: (min: number) => min,
    shuffle: <T>(items: T[]) => [...items],
};

describe('Aladdin supplemental card behavior coverage', () => {
    beforeEach(() => {
        resetAbilityInit();
        initAllAbilities();
    });

    it('Genie lets its controller select a Wish from the deck or discard pile and puts the selected copy in hand', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    deck: [makeCard('deck-wish', 'aladdin_wish', 'action', '0')],
                    discard: [makeCard('discard-wish', 'aladdin_wish', 'action', '0')],
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('test_base', [makeMinion('genie', 'aladdin_genie', '0', 3)])],
        });
        const talent = invokeRegisteredAbilityContract('aladdin_genie', 'talent', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            cardUid: 'genie',
            defId: 'aladdin_genie',
            baseIndex: 0,
            random: FIXED_RANDOM,
            now: 401,
        });

        const prompt = getSimpleChoicePrompt(talent.matchState!, 'aladdin_genie_search');
        expect(getPromptOptions(prompt).map(option => [option.value?.cardUid, option.value?.zone])).toEqual([
            ['deck-wish', 'deck'],
            ['discard-wish', 'discard'],
        ]);
        const resolved = respondToPromptOption(
            talent.matchState!,
            option => option.value?.cardUid === 'deck-wish',
            'Genie selects the Wish in the deck',
            '0',
            FIXED_RANDOM,
        );
        expect(resolved.finalState.core.players['0'].hand.map(card => card.uid)).toContain('deck-wish');
        expect(resolved.finalState.core.players['0'].deck.map(card => card.uid)).not.toContain('deck-wish');
        expect(resolved.finalState.core.players['0'].discard.map(card => card.uid)).toContain('discard-wish');
        expect(expectRegisteredAbilityContract('aladdin_genie', 'talent')).toBeTypeOf('function');
    });

    it('The Lamp draws a selected Genie and then places itself at the bottom of its owner deck', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    hand: [makeCard('lamp', 'aladdin_the_lamp', 'action', '0')],
                    deck: [
                        makeCard('genie', 'aladdin_genie', 'minion', '0'),
                        makeCard('deck-filler', 'aladdin_abu', 'minion', '0'),
                    ],
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('test_base')],
        });
        const played = runCommand(makeMatchState(core), {
            type: SU_COMMANDS.PLAY_ACTION,
            playerId: '0',
            payload: { cardUid: 'lamp' },
        }, defaultTestRandom);
        expect(played.success, played.error).toBe(true);
        const prompt = getSimpleChoicePrompt(played.finalState, 'aladdin_the_lamp_search');
        const resolved = respondToPromptOption(
            JSON.parse(JSON.stringify(played.finalState)),
            option => option.value?.cardUid === 'genie',
            'The Lamp selects Genie from the deck',
            '0',
            FIXED_RANDOM,
        );

        expect(getPromptOptions(prompt).map(option => option.value?.cardUid)).toEqual(['genie']);
        expect(resolved.finalState.core.players['0'].hand.map(card => card.uid)).toContain('genie');
        expect(resolved.finalState.core.players['0'].discard).toEqual([]);
        expect(resolved.finalState.core.resolvingActions?.some(entry => entry.card.uid === 'lamp') ?? false).toBe(false);
        expect(resolved.finalState.core.players['0'].deck.map(card => card.uid)).toEqual(['deck-filler', 'lamp']);
    });

    it('Rajah discards the selected action for +2 power and registers the same talent before scoring', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    hand: [
                        makeCard('keep-action', 'aladdin_wish', 'action', '0'),
                        makeCard('cost-action', 'aladdin_cave_of_wonders', 'action', '0'),
                    ],
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('test_base', [makeMinion('rajah', 'aladdin_rajah', '0', 3)])],
        });
        const talent = invokeRegisteredAbilityContract('aladdin_rajah', 'talent', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            cardUid: 'rajah',
            defId: 'aladdin_rajah',
            baseIndex: 0,
            random: FIXED_RANDOM,
            now: 402,
        });
        const prompt = getSimpleChoicePrompt(talent.matchState!, 'aladdin_discard_action_cost');
        const resolved = respondToPromptOption(
            talent.matchState!,
            option => option.value?.cardUid === 'cost-action',
            'Rajah discards the selected action',
            '0',
            FIXED_RANDOM,
        );

        expect(resolved.finalState.core.players['0'].discard.map(card => card.uid)).toEqual(['cost-action']);
        expect(resolved.finalState.core.players['0'].hand.map(card => card.uid)).toEqual(['keep-action']);
        expect(resolved.finalState.core.bases[0].minions[0].tempPowerModifier).toBe(2);
        expect(getPromptOptions(prompt).map(option => option.value?.cardUid)).toEqual(['keep-action', 'cost-action']);
        expect(expectRegisteredAbilityContract('aladdin_rajah', 'special')).toBeTypeOf('function');
    });

    it('Magic Carpet Ride searches and plays only the selected Carpet as an extra minion', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    hand: [
                        makeCard('abu', 'aladdin_abu', 'minion', '0'),
                        makeCard('magic-carpet-ride', 'aladdin_magic_carpet_ride', 'action', '0'),
                    ],
                    deck: [makeCard('carpet', 'aladdin_carpet', 'minion', '0')],
                    minionsPlayed: 1,
                    minionLimit: 1,
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('test_base')],
        });
        const played = invokeRegisteredAbilityContract('aladdin_magic_carpet_ride', 'onPlay', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            cardUid: 'magic-carpet-ride',
            defId: 'aladdin_magic_carpet_ride',
            baseIndex: 0,
            random: FIXED_RANDOM,
            now: 403,
        });
        const prompt = getSimpleChoicePrompt(played.matchState!, 'aladdin_magic_carpet_ride_search');
        expect(getPromptOptions(prompt).map(option => option.value?.cardUid)).toEqual(['carpet']);
        const selected = respondToPromptOption(
            played.matchState!,
            option => option.value?.cardUid === 'carpet',
            'Magic Carpet Ride selects Carpet',
            '0',
            FIXED_RANDOM,
        );
        expect(selected.finalState.core.players['0'].specificExtraMinionPlays?.map(entry => entry.cardUid)).toEqual(['carpet']);

        const unrelatedMinion = runCommand(selected.finalState, {
            type: SU_COMMANDS.PLAY_MINION,
            playerId: '0',
            payload: { cardUid: 'abu', baseIndex: 0 },
        }, defaultTestRandom);
        expect(unrelatedMinion.success).toBe(false);

        const carpet = runCommand(selected.finalState, {
            type: SU_COMMANDS.PLAY_MINION,
            playerId: '0',
            payload: { cardUid: 'carpet', baseIndex: 0 },
        }, defaultTestRandom);
        expect(carpet.success, carpet.error).toBe(true);
        expect(carpet.finalState.core.bases[0].minions.map(minion => minion.defId)).toEqual(['aladdin_carpet']);
        expect(carpet.finalState.core.players['0'].specificExtraMinionPlays).toBeUndefined();
    });
});
