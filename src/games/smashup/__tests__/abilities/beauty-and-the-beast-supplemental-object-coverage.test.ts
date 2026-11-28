import { beforeEach, describe, expect, it } from 'vitest';
import { initAllAbilities, resetAbilityInit } from '../../abilities';
import { collectTriggers } from '../../domain/ongoingEffects';
import { canUseActiveBaseAbility, triggerActiveBaseAbility } from '../../domain/baseAbilities';
import { SU_COMMANDS, SU_EVENTS } from '../../domain/types';
import {
    applyEvents,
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
    respondToPromptOptions,
} from '../helpers';
import { runCommand } from '../testRunner';

const FIXED_RANDOM = {
    random: () => 0,
    d: () => 1,
    range: (min: number) => min,
    shuffle: <T>(items: T[]) => [...items],
};

const BELLE = 'beauty_and_the_beast_belle';
const BEAST = 'beauty_and_the_beast_beast';
const ENCHANTED_OBJECTS = 'beauty_and_the_beast_enchanted_objects';

describe('Beauty and the Beast supplemental object coverage', () => {
    beforeEach(() => {
        resetAbilityInit();
        initAllAbilities();
    });

    it('Belle recognizes an opposing Beast and lets the player choose any draw count up to three', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    deck: [
                        makeCard('draw-1', 'aladdin_abu', 'minion', '0'),
                        makeCard('draw-2', 'aladdin_genie', 'minion', '0'),
                        makeCard('draw-3', 'aladdin_jasmine', 'minion', '0'),
                    ],
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('test_base', [
                makeMinion('belle', BELLE, '0', 5),
                makeMinion('opposing-beast', BEAST, '1', 4),
            ])],
        });
        const result = invokeRegisteredAbilityContract(BELLE, 'onPlay', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            cardUid: 'belle',
            defId: BELLE,
            baseIndex: 0,
            random: FIXED_RANDOM,
            now: 501,
        });

        const prompt = getSimpleChoicePrompt(result.matchState!, 'beauty_and_the_beast_belle_on_play');
        expect(getPromptOptions(prompt).map(option => option.value?.count)).toEqual([0, 1, 2, 3]);
        const resolved = respondToPromptOption(
            result.matchState!,
            option => option.value?.count === 2,
            'Belle chooses two of up to three cards',
            '0',
            FIXED_RANDOM,
        );
        expect(resolved.finalState.core.players['0'].hand.map(card => card.uid)).toEqual(['draw-1', 'draw-2']);
        expect(resolved.finalState.core.players['0'].deck.map(card => card.uid)).toEqual(['draw-3']);
    });

    it('Belle and Beast recognize Grimms’ Blessing as the referenced name at the same base', () => {
        const belleCore = makeState({
            players: {
                '0': makePlayer('0', {
                    deck: [
                        makeCard('belle-draw-1', 'aladdin_abu', 'minion', '0'),
                        makeCard('belle-draw-2', 'aladdin_genie', 'minion', '0'),
                        makeCard('belle-draw-3', 'aladdin_jasmine', 'minion', '0'),
                    ],
                }),
                '1': makePlayer('1', {
                    hand: [makeCard('owned-beast', BEAST, 'minion', '1')],
                }),
            },
            bases: [makeBase({
                defId: 'test_base',
                minions: [
                    makeMinion('belle', BELLE, '0', 5),
                    makeMinion('blessing-controller-a', 'grimms_fairy_tales_hansel', '1', 2),
                    makeMinion('blessing-controller-b', 'grimms_fairy_tales_gretel', '1', 2),
                ],
                ongoingActions: [{ uid: 'beast-name', defId: 'grimms_fairy_tales_grimms_blessing', ownerId: '1' }],
            })],
        });
        const belleResult = invokeRegisteredAbilityContract(BELLE, 'onPlay', {
            state: belleCore,
            matchState: makeMatchState(belleCore),
            playerId: '0',
            cardUid: 'belle',
            defId: BELLE,
            baseIndex: 0,
            random: FIXED_RANDOM,
            now: 502,
        });
        const bellePrompt = getSimpleChoicePrompt(belleResult.matchState!, 'beauty_and_the_beast_belle_on_play');
        const belleDraw = respondToPromptOption(
            belleResult.matchState!,
            option => option.value?.count === 3,
            'Belle uses the three-card maximum from Grimms’ Blessing’s Beast name',
            '0',
            FIXED_RANDOM,
        );
        expect(getPromptOptions(bellePrompt).map(option => option.value?.count)).toEqual([0, 1, 2, 3]);
        expect(belleDraw.finalState.core.players['0'].hand.map(card => card.uid)).toEqual([
            'belle-draw-1', 'belle-draw-2', 'belle-draw-3',
        ]);

        const beastCore = makeState({
            players: {
                '0': makePlayer('0'),
                '1': makePlayer('1', {
                    hand: [makeCard('owned-belle', BELLE, 'minion', '1')],
                }),
            },
            bases: [makeBase({
                defId: 'test_base',
                minions: [
                    makeMinion('beast', BEAST, '0', 4),
                    makeMinion('blessing-controller-a', 'grimms_fairy_tales_hansel', '1', 2),
                    makeMinion('blessing-controller-b', 'grimms_fairy_tales_gretel', '1', 2),
                ],
                ongoingActions: [{ uid: 'belle-name', defId: 'grimms_fairy_tales_grimms_blessing', ownerId: '1' }],
            })],
        });
        const beastResult = invokeRegisteredAbilityContract(BEAST, 'onPlay', {
            state: beastCore,
            matchState: makeMatchState(beastCore),
            playerId: '0',
            cardUid: 'beast',
            defId: BEAST,
            baseIndex: 0,
            random: FIXED_RANDOM,
            now: 503,
        });
        expect(applyEvents(beastCore, beastResult.events).bases[0].minions.find(minion => minion.uid === 'beast')?.powerCounters).toBe(1);
    });

    it('Beast gives a counter to a Belle on the base even when another player controls Belle', () => {
        const core = makeState({
            players: { '0': makePlayer('0'), '1': makePlayer('1') },
            bases: [makeBase('test_base', [
                makeMinion('beast', BEAST, '0', 4),
                makeMinion('opposing-belle', BELLE, '1', 5),
            ])],
        });
        const result = invokeRegisteredAbilityContract(BEAST, 'onPlay', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            cardUid: 'beast',
            defId: BEAST,
            baseIndex: 0,
            random: FIXED_RANDOM,
            now: 504,
        });

        const after = applyEvents(core, result.events);
        expect(after.bases[0].minions.find(minion => minion.uid === 'beast')?.powerCounters).toBe(1);
        expect(after.bases[0].minions.find(minion => minion.uid === 'opposing-belle')?.powerCounters).toBe(1);
    });

    it('does not offer another Enchanted Objects trigger after its once-per-turn ability was used', () => {
        const card = makeCard('object-in-discard', ENCHANTED_OBJECTS, 'minion', '0');
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    discard: [card],
                    usedDiscardPlayAbilities: [ENCHANTED_OBJECTS],
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('test_base')],
        });
        const queued = collectTriggers(core, 'onCardsDiscarded', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            now: 505,
            sourceCardUid: card.uid,
            sourceDefId: ENCHANTED_OBJECTS,
            sourceControllerId: '0',
            sourceOwnerPlayerId: '0',
            discardedCards: [card],
            discardedFromZone: 'hand',
        });

        expect(queued?.payload.triggers.some(trigger => trigger.sourceDefId === ENCHANTED_OBJECTS) ?? false).toBe(false);
    });

    it('Cogsworth, Lumiere, and Mrs. Potts resolve the selected discard cost into their stated benefit', () => {
        const definitions = [
            ['Cogsworth', 'beauty_and_the_beast_cogsworth', 'cogsworth', 'action'],
            ['Lumiere', 'beauty_and_the_beast_lumiere', 'lumiere', 'minion'],
            ['Mrs. Potts and Chip', 'beauty_and_the_beast_mrs_potts_and_chip', 'mrs_potts', 'draw'],
        ] as const;

        for (const [label, defId, uid, benefit] of definitions) {
            const core = makeState({
                players: {
                    '0': makePlayer('0', {
                        hand: [makeCard(`${uid}-cost`, 'aladdin_wish', 'action', '0')],
                        deck: [makeCard(`${uid}-draw`, 'aladdin_abu', 'minion', '0')],
                    }),
                    '1': makePlayer('1'),
                },
                bases: [makeBase('test_base', [makeMinion(uid, defId, '0', 3)])],
            });
            const talent = invokeRegisteredAbilityContract(defId, 'talent', {
                state: core,
                matchState: makeMatchState(core),
                playerId: '0',
                cardUid: uid,
                defId,
                baseIndex: 0,
                random: FIXED_RANDOM,
                now: 510,
            });
            const prompt = getSimpleChoicePrompt(talent.matchState!, 'beauty_and_the_beast_discard_hand');
            const resolved = respondToPromptOption(
                talent.matchState!,
                option => option.value?.cardUid === `${uid}-cost`,
                `${label} selects the discard cost`,
                '0',
                FIXED_RANDOM,
            );

            expect(resolved.finalState.core.players['0'].discard.map(card => card.uid)).toContain(`${uid}-cost`);
            expect(getPromptOptions(prompt).map(option => option.value?.cardUid)).toEqual([`${uid}-cost`]);
            if (benefit === 'action') {
                expect(resolved.events).toContainEqual(expect.objectContaining({
                    type: SU_EVENTS.LIMIT_MODIFIED,
                    payload: expect.objectContaining({ limitType: 'action', reason: defId }),
                }));
            } else if (benefit === 'minion') {
                expect(resolved.events).toContainEqual(expect.objectContaining({
                    type: SU_EVENTS.LIMIT_MODIFIED,
                    payload: expect.objectContaining({ limitType: 'minion', restrictToBase: 0, powerMax: 3 }),
                }));
            } else {
                expect(resolved.finalState.core.players['0'].hand.map(card => card.uid)).toEqual([`${uid}-draw`]);
            }
        }
    });

    it('This Provincial Town grants the restricted extra character and only queues its optional counter effect when a card is discarded', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', { hand: [makeCard('town-cost', 'aladdin_wish', 'action', '0')] }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('test_base')],
        });
        const result = invokeRegisteredAbilityContract('beauty_and_the_beast_this_provincial_town', 'onPlay', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            cardUid: 'town-action',
            defId: 'beauty_and_the_beast_this_provincial_town',
            baseIndex: 0,
            random: FIXED_RANDOM,
            now: 520,
        });
        expect(result.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.LIMIT_MODIFIED,
            payload: expect.objectContaining({ limitType: 'minion', restrictToBase: 0, powerMax: 3 }),
        }));
        const prompt = getSimpleChoicePrompt(result.matchState!, 'beauty_and_the_beast_discard_hand');
        expect(getPromptOptions(prompt).some(option => option.value?.skip)).toBe(true);
        const paid = respondToPromptOption(
            result.matchState!,
            option => option.value?.cardUid === 'town-cost',
            'This Provincial Town discards the chosen card',
            '0',
            FIXED_RANDOM,
        );
        expect(paid.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.MINION_PLAY_EFFECT_QUEUED,
            payload: expect.objectContaining({ effect: 'addPowerCounter', amount: 1, reason: 'beauty_and_the_beast_this_provincial_town' }),
        }));
    });

    it('Gaston’s Tavern prompts for a discard and grants a power-limited extra character at that base', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', { hand: [makeCard('tavern-cost', 'aladdin_wish', 'action', '0')] }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_gastons_tavern')],
        });
        const baseAbilityContext = {
            state: core,
            playerId: '0',
            baseIndex: 0,
            baseDefId: 'base_gastons_tavern',
            now: 521,
        };
        expect(canUseActiveBaseAbility('base_gastons_tavern', baseAbilityContext)).toBe(true);
        expect(canUseActiveBaseAbility('base_gastons_tavern', { ...baseAbilityContext, playerId: '1' })).toBe(false);
        const ability = triggerActiveBaseAbility('base_gastons_tavern', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            baseIndex: 0,
            baseDefId: 'base_gastons_tavern',
            random: FIXED_RANDOM,
            now: 522,
        });
        const prompt = getSimpleChoicePrompt(ability.matchState!, 'beauty_and_the_beast_discard_hand');
        const resolved = respondToPromptOption(
            ability.matchState!,
            option => option.value?.cardUid === 'tavern-cost',
            'Gaston’s Tavern pays the selected discard cost',
            '0',
            FIXED_RANDOM,
        );

        expect(getPromptOptions(prompt).map(option => option.value?.cardUid)).toEqual(['tavern-cost']);
        expect(resolved.finalState.core.players['0'].discard.map(card => card.uid)).toContain('tavern-cost');
        expect(resolved.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.LIMIT_MODIFIED,
            payload: expect.objectContaining({ limitType: 'minion', restrictToBase: 0, powerMax: 3 }),
        }));
    });

    it('Gaston can be destroyed by the current turn player even when another player owns it, and skipping does not consume the next attempt', () => {
        const core = makeState({
            currentPlayerIndex: 1,
            players: {
                '0': makePlayer('0'),
                '1': makePlayer('1', {
                    hand: [
                        makeCard('gaston-cost-a', 'aladdin_wish', 'action', '1'),
                        makeCard('gaston-cost-b', 'aladdin_wish', 'action', '1'),
                        makeCard('gaston-cost-c', 'aladdin_wish', 'action', '1'),
                    ],
                }),
            },
            bases: [makeBase({
                defId: 'base_gastons_tavern',
                ongoingActions: [{ uid: 'gaston-action', defId: 'beauty_and_the_beast_gaston', ownerId: '0' }],
            })],
        });

        const first = runCommand(makeMatchState(core), {
            type: SU_COMMANDS.USE_TALENT,
            playerId: '1',
            payload: { ongoingCardUid: 'gaston-action', baseIndex: 0 },
        } as any, FIXED_RANDOM);
        expect(first.success, first.error).toBe(true);
        const firstPrompt = getSimpleChoicePrompt(first.finalState, 'beauty_and_the_beast_discard_hand');
        expect(getPromptOptions(firstPrompt).some(option => option.value?.skip)).toBe(true);
        const skipped = respondToPromptOption(
            first.finalState,
            option => option.value?.skip,
            '当前玩家先跳过加斯顿',
            '1',
            FIXED_RANDOM,
        );

        const second = runCommand(skipped.finalState, {
            type: SU_COMMANDS.USE_TALENT,
            playerId: '1',
            payload: { ongoingCardUid: 'gaston-action', baseIndex: 0 },
        } as any, FIXED_RANDOM);
        expect(second.success, second.error).toBe(true);
        const destroyed = respondToPromptOptions(
            second.finalState,
            ['discard:gaston-cost-a', 'discard:gaston-cost-b'],
            '1',
            FIXED_RANDOM,
        );
        expect(destroyed.finalState.core.bases[0].ongoingActions).toEqual([]);
        expect(destroyed.finalState.core.players['0'].discard.map(card => card.uid)).toContain('gaston-action');
        expect(destroyed.finalState.core.players['1'].discard.map(card => card.uid).sort()).toEqual([
            'gaston-cost-a', 'gaston-cost-b',
        ]);
    });
});
