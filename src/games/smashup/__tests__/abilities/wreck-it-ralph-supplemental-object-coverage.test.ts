import { beforeEach, describe, expect, it } from 'vitest';
import { initAllAbilities, resetAbilityInit } from '../../abilities';
import { triggerActiveBaseAbility } from '../../domain/baseAbilities';
import { fireTriggers, interceptEvent, isBaseAbilitySuppressed } from '../../domain/ongoingEffects';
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
    triggerBaseAbilityWithMS,
} from '../helpers';
import { defaultTestRandom, runCommand } from '../testRunner';

const FIXED_RANDOM = {
    random: () => 0,
    d: () => 1,
    range: (min: number) => min,
    shuffle: <T>(items: T[]) => [...items].reverse(),
};

describe('Wreck-It Ralph supplemental object coverage', () => {
    beforeEach(() => {
        resetAbilityInit();
        initAllAbilities();
    });

    it('Escape Pod on play asks for the source base before moving up to two of its characters', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', { hand: [makeCard('pod', 'wreck_it_ralph_escape_pod', 'action', '0')] }),
                '1': makePlayer('1'),
            },
            bases: [
                makeBase('base_the_dump', [makeMinion('unrelated', 'pirate_first_mate', '0', 2)]),
                makeBase('base_the_power_strip', [
                    makeMinion('pod-one', 'pirate_first_mate', '0', 2),
                    makeMinion('pod-two', 'pirate_first_mate', '0', 2),
                ]),
                makeBase('base_the_vats'),
            ],
        });
        const played = invokeRegisteredAbilityContract('wreck_it_ralph_escape_pod', 'onPlay', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            cardUid: 'pod',
            defId: 'wreck_it_ralph_escape_pod',
            baseIndex: 0,
            random: FIXED_RANDOM,
            now: 601,
        });

        const sourcePrompt = getSimpleChoicePrompt(played.matchState!, 'wreck_it_ralph_choose_escape_pod_source');
        expect(getPromptOptions(sourcePrompt).map(option => option.value?.baseIndex)).toEqual([0, 1]);
        const choseSource = respondToPromptOption(
            played.matchState!,
            option => option.value?.baseIndex === 1,
            'Escape Pod chooses its actual source base',
            '0',
            FIXED_RANDOM,
        );
        const choseDestination = respondToPromptOption(
            choseSource.finalState,
            option => option.value?.baseIndex === 2,
            'Escape Pod chooses a different destination base',
            '0',
            FIXED_RANDOM,
        );
        const minionPrompt = getSimpleChoicePrompt(choseDestination.finalState, 'wreck_it_ralph_choose_move_minions');
        const moved = respondToPromptOptions(
            choseDestination.finalState,
            getPromptOptions(minionPrompt)
                .filter(option => ['pod-one', 'pod-two'].includes(option.value?.minionUid))
                .map(option => option.id),
            '0',
            FIXED_RANDOM,
        );

        expect(moved.success, moved.error).toBe(true);
        expect(moved.finalState.core.bases[0].minions.map(minion => minion.uid)).toEqual(['unrelated']);
        expect(moved.finalState.core.bases[1].minions).toEqual([]);
        expect(moved.finalState.core.bases[2].minions.map(minion => minion.uid)).toEqual(['pod-one', 'pod-two']);
    });

    it('Escape Pod can move a base modifier controlled by its player as one of their cards', () => {
        const core = makeState({
            bases: [
                makeBase('base_the_dump'),
                makeBase({
                    defId: 'base_the_power_strip',
                    ongoingActions: [{ uid: 'pod-modifier', defId: 'wreck_it_ralph_kart_bakery', ownerId: '0' }],
                }),
                makeBase('base_the_vats'),
            ],
        });
        const played = invokeRegisteredAbilityContract('wreck_it_ralph_escape_pod', 'onPlay', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            cardUid: 'pod',
            defId: 'wreck_it_ralph_escape_pod',
            baseIndex: 0,
            random: FIXED_RANDOM,
            now: 618,
        });
        const source = respondToPromptOption(
            played.matchState!,
            option => option.value?.baseIndex === 1,
            'Escape Pod selects a source with a controlled base modifier',
            '0',
            FIXED_RANDOM,
        );
        const destination = respondToPromptOption(
            source.finalState,
            option => option.value?.baseIndex === 2,
            'Escape Pod selects a destination for the base modifier',
            '0',
            FIXED_RANDOM,
        );
        const movePrompt = getSimpleChoicePrompt(destination.finalState, 'wreck_it_ralph_choose_move_minions');
        const modifierOption = getPromptOptions(movePrompt).find(option => option.value?.cardUid === 'pod-modifier');
        expect(modifierOption).toBeDefined();
        const moved = respondToPromptOptions(
            destination.finalState,
            [modifierOption!.id],
            '0',
            FIXED_RANDOM,
        );

        expect(moved.success, moved.error).toBe(true);
        expect(moved.finalState.core.bases[1].ongoingActions.map(action => action.uid)).not.toContain('pod-modifier');
        expect(moved.finalState.core.bases[2].ongoingActions).toContainEqual(expect.objectContaining({
            uid: 'pod-modifier',
            ownerId: '0',
        }));
    });

    it('Escape Pod special keeps the scoring base as its source and moves at most one character', () => {
        const core = makeState({
            bases: [
                makeBase('base_the_dump', [
                    makeMinion('scoring-one', 'pirate_first_mate', '0', 2),
                    makeMinion('scoring-two', 'pirate_first_mate', '0', 2),
                ]),
                makeBase('base_the_power_strip'),
            ],
        });
        const special = invokeRegisteredAbilityContract('wreck_it_ralph_escape_pod', 'special', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            cardUid: 'pod-special',
            defId: 'wreck_it_ralph_escape_pod',
            baseIndex: 0,
            random: FIXED_RANDOM,
            now: 602,
        });

        const destination = respondToPromptOption(
            special.matchState!,
            option => option.value?.baseIndex === 1,
            'Escape Pod special moves from the scoring base',
            '0',
            FIXED_RANDOM,
        );
        const minionPrompt = getSimpleChoicePrompt(destination.finalState, 'wreck_it_ralph_choose_move_minions');
        expect(getPromptOptions(minionPrompt).filter(option => option.value?.minionUid).map(option => option.value?.minionUid))
            .toEqual(['scoring-one', 'scoring-two']);
        const moved = respondToPromptOption(
            destination.finalState,
            option => option.value?.minionUid === 'scoring-one',
            'Escape Pod special moves one scoring-base character',
            '0',
            FIXED_RANDOM,
        );

        expect(moved.success, moved.error).toBe(true);
        expect(moved.finalState.core.bases[0].minions.map(minion => minion.uid)).toEqual(['scoring-two']);
        expect(moved.finalState.core.bases[1].minions.map(minion => minion.uid)).toEqual(['scoring-one']);
    });

    it('Escape Pod special can move one controlled base modifier off the scoring base', () => {
        const core = makeState({
            bases: [makeBase({
                defId: 'base_the_dump',
                ongoingActions: [{ uid: 'scoring-modifier', defId: 'wreck_it_ralph_kart_bakery', ownerId: '0' }],
            }), makeBase('base_the_power_strip')],
        });
        const special = invokeRegisteredAbilityContract('wreck_it_ralph_escape_pod', 'special', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            cardUid: 'pod-special',
            defId: 'wreck_it_ralph_escape_pod',
            baseIndex: 0,
            random: FIXED_RANDOM,
            now: 620,
        });
        const destination = respondToPromptOption(
            special.matchState!,
            option => option.value?.baseIndex === 1,
            'Escape Pod special chooses a destination off the scoring base',
            '0',
            FIXED_RANDOM,
        );
        const movePrompt = getSimpleChoicePrompt(destination.finalState, 'wreck_it_ralph_choose_move_minions');
        const modifierOption = getPromptOptions(movePrompt).find(option => option.value?.cardUid === 'scoring-modifier');
        expect(modifierOption).toBeDefined();
        const moved = respondToPromptOption(
            destination.finalState,
            option => option.id === modifierOption!.id,
            'Escape Pod special moves one card from the scoring base',
            '0',
            FIXED_RANDOM,
        );

        expect(moved.success, moved.error).toBe(true);
        expect(moved.finalState.core.bases[0].ongoingActions).toEqual([]);
        expect(moved.finalState.core.bases[1].ongoingActions.map(action => action.uid)).toEqual(['scoring-modifier']);
    });

    it('Sugar Rush can move up to two of its controller’s characters onto the modifier base and boosts them', () => {
        const core = makeState({
            bases: [
                makeBase({
                    defId: 'base_the_dump',
                    ongoingActions: [{ uid: 'sugar-rush', defId: 'wreck_it_ralph_sugar_rush', ownerId: '0' }],
                }),
                makeBase('base_the_power_strip', [
                    makeMinion('racer-one', 'pirate_first_mate', '0', 2),
                    makeMinion('racer-two', 'pirate_first_mate', '0', 2),
                ]),
            ],
        });
        const talent = invokeRegisteredAbilityContract('wreck_it_ralph_sugar_rush', 'talent', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            cardUid: 'sugar-rush',
            defId: 'wreck_it_ralph_sugar_rush',
            baseIndex: 0,
            random: FIXED_RANDOM,
            now: 603,
        });
        const direction = respondToPromptOption(
            talent.matchState!,
            option => option.value?.fromBaseIndex === 1 && option.value?.toBaseIndex === 0,
            'Sugar Rush chooses the inbound direction',
            '0',
            FIXED_RANDOM,
        );
        const minionPrompt = getSimpleChoicePrompt(direction.finalState, 'wreck_it_ralph_choose_move_minions');
        const moved = respondToPromptOptions(
            direction.finalState,
            getPromptOptions(minionPrompt)
                .filter(option => ['racer-one', 'racer-two'].includes(option.value?.minionUid))
                .map(option => option.id),
            '0',
            FIXED_RANDOM,
        );

        expect(moved.success, moved.error).toBe(true);
        expect(moved.finalState.core.bases[0].minions.map(minion => minion.uid)).toEqual(['racer-one', 'racer-two']);
        expect(moved.finalState.core.bases[0].minions.map(minion => minion.tempPowerModifier)).toEqual([1, 1]);
        expect(moved.finalState.core.bases[1].minions).toEqual([]);
    });

    it('Sugar Rush also offers and resolves the direction away from its modifier base', () => {
        const core = makeState({
            bases: [
                makeBase({
                    defId: 'base_the_dump',
                    minions: [makeMinion('home-racer', 'pirate_first_mate', '0', 2)],
                    ongoingActions: [{ uid: 'sugar-rush', defId: 'wreck_it_ralph_sugar_rush', ownerId: '0' }],
                }),
                makeBase('base_the_power_strip', [makeMinion('outbound-racer', 'pirate_first_mate', '0', 2)]),
            ],
        });
        const talent = invokeRegisteredAbilityContract('wreck_it_ralph_sugar_rush', 'talent', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            cardUid: 'sugar-rush',
            defId: 'wreck_it_ralph_sugar_rush',
            baseIndex: 0,
            random: FIXED_RANDOM,
            now: 604,
        });
        const directionPrompt = getSimpleChoicePrompt(talent.matchState!, 'wreck_it_ralph_choose_move_destination');
        expect(getPromptOptions(directionPrompt).some(option =>
            option.value?.fromBaseIndex === 0 && option.value?.toBaseIndex === 1)).toBe(true);
        const direction = respondToPromptOption(
            talent.matchState!,
            option => option.value?.fromBaseIndex === 0 && option.value?.toBaseIndex === 1,
            'Sugar Rush chooses the outbound direction',
            '0',
            FIXED_RANDOM,
        );
        const minionPrompt = getSimpleChoicePrompt(direction.finalState, 'wreck_it_ralph_choose_move_minions');
        const moved = respondToPromptOptions(
            direction.finalState,
            [getPromptOptions(minionPrompt).find(option => option.value?.minionUid === 'home-racer')!.id],
            '0',
            FIXED_RANDOM,
        );

        expect(moved.success, moved.error).toBe(true);
        expect(moved.finalState.core.bases[0].minions).toEqual([]);
        expect(moved.finalState.core.bases[1].minions.map(minion => [minion.uid, minion.tempPowerModifier]))
            .toEqual([['outbound-racer', 0], ['home-racer', 1]]);
    });

    it('Sugar Rush Racer can move onto the base where its controller just played a modifier', () => {
        const core = makeState({
            bases: [
                makeBase('base_the_dump'),
                makeBase('base_the_power_strip', [
                    makeMinion('racer', 'wreck_it_ralph_sugar_rush_racer', '0', 2),
                ]),
            ],
        });
        const triggered = fireTriggers(core, 'onActionPlayed', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            sourceBaseIndex: 1,
            actionTargetBaseIndex: 0,
            sourceCardUid: 'racer',
            sourceControllerId: '0',
            triggerCardDefId: 'wreck_it_ralph_kart_bakery',
            random: FIXED_RANDOM,
            now: 617,
        });
        const moved = respondToPromptOption(
            triggered.matchState!,
            option => option.value?.baseIndex === 0,
            'Sugar Rush Racer moves to the modifier base',
            '0',
            FIXED_RANDOM,
        );

        expect(moved.success, moved.error).toBe(true);
        expect(moved.finalState.core.bases[1].minions).toEqual([]);
        expect(moved.finalState.core.bases[0].minions[0]).toEqual(expect.objectContaining({
            uid: 'racer',
            tempPowerModifier: 1,
        }));
    });

    it('Sergeant Calhoun only accepts a base modifier controlled by its player', () => {
        const core = makeState({
            bases: [makeBase({
                defId: 'base_the_dump',
                minions: [
                    makeMinion('calhoun', 'wreck_it_ralph_sergeant_calhoun', '0', 3),
                    makeMinion('ally', 'pirate_first_mate', '0', 2),
                    makeMinion('enemy', 'pirate_first_mate', '1', 2),
                ],
                ongoingActions: [{ uid: 'enemy-modifier', defId: 'wreck_it_ralph_kart_bakery', ownerId: '1' }],
            })],
        });
        const enemyOnly = invokeRegisteredAbilityContract('wreck_it_ralph_sergeant_calhoun', 'talent', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            cardUid: 'calhoun',
            defId: 'wreck_it_ralph_sergeant_calhoun',
            baseIndex: 0,
            random: FIXED_RANDOM,
            now: 604,
        });

        expect(enemyOnly.events.some(event => event.type === SU_EVENTS.TEMP_POWER_ADDED)).toBe(false);

        const ownModifier = applyEvents(core, [{
            type: SU_EVENTS.ONGOING_ATTACHED,
            payload: {
                cardUid: 'own-modifier',
                defId: 'wreck_it_ralph_kart_bakery',
                ownerId: '0',
                targetType: 'base',
                targetBaseIndex: 0,
                sourcePlayerId: '0',
            },
            timestamp: 605,
        } as any]);
        const activated = invokeRegisteredAbilityContract('wreck_it_ralph_sergeant_calhoun', 'talent', {
            state: ownModifier,
            playerId: '0',
            cardUid: 'calhoun',
            defId: 'wreck_it_ralph_sergeant_calhoun',
            baseIndex: 0,
            random: FIXED_RANDOM,
            now: 606,
        });

        expect(activated.events
            .filter(event => event.type === SU_EVENTS.TEMP_POWER_ADDED)
            .map(event => event.payload.minionUid)).toEqual(['ally']);
    });

    it('Vanellope moves herself to the selected base and gets a permanent power counter there', () => {
        const core = makeState({
            bases: [
                makeBase('base_the_dump', [makeMinion('vanellope', 'wreck_it_ralph_vanellope_von_schweetz', '0', 1)]),
                makeBase('base_the_power_strip'),
            ],
        });
        const talent = invokeRegisteredAbilityContract('wreck_it_ralph_vanellope_von_schweetz', 'talent', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            cardUid: 'vanellope',
            defId: 'wreck_it_ralph_vanellope_von_schweetz',
            baseIndex: 0,
            random: FIXED_RANDOM,
            now: 606,
        });
        const moved = respondToPromptOption(
            talent.matchState!,
            option => option.value?.baseIndex === 1,
            'Vanellope chooses the other base',
            '0',
            FIXED_RANDOM,
        );

        expect(moved.success, moved.error).toBe(true);
        expect(moved.finalState.core.bases[0].minions).toEqual([]);
        expect(moved.finalState.core.bases[1].minions[0]).toMatchObject({ uid: 'vanellope', powerCounters: 1 });
    });

    it('Fix-It Felix Jr. lets its controller select any base modifier here and puts it on its owner’s deck', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', { deck: [makeCard('deck-card', 'pirate_first_mate', 'minion', '0')] }),
                '1': makePlayer('1', { deck: [makeCard('owner-deck-card', 'alien_invader', 'minion', '1')] }),
            },
            bases: [makeBase({
                defId: 'base_the_dump',
                minions: [makeMinion('felix', 'wreck_it_ralph_fix_it_felix_jr', '0', 1)],
                ongoingActions: [{ uid: 'enemy-modifier', defId: 'wreck_it_ralph_kart_bakery', ownerId: '1' }],
            })],
        });
        const talent = invokeRegisteredAbilityContract('wreck_it_ralph_fix_it_felix_jr', 'talent', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            cardUid: 'felix',
            defId: 'wreck_it_ralph_fix_it_felix_jr',
            baseIndex: 0,
            random: FIXED_RANDOM,
            now: 607,
        });
        const prompt = getSimpleChoicePrompt(talent.matchState!, 'wreck_it_ralph_fix_it_felix_jr');
        expect(getPromptOptions(prompt).map(option => option.value?.cardUid)).toEqual(['enemy-modifier']);
        const selected = respondToPromptOption(
            talent.matchState!,
            option => option.value?.cardUid === 'enemy-modifier',
            'Felix selects the opponent-owned modifier',
            '0',
            FIXED_RANDOM,
        );

        expect(selected.success, selected.error).toBe(true);
        expect(selected.finalState.core.players['1'].deck.map(card => card.uid)).toEqual(['enemy-modifier', 'owner-deck-card']);
        expect(selected.finalState.core.players['0'].deck.map(card => card.uid)).toEqual(['deck-card']);
        expect(selected.finalState.core.bases[0].ongoingActions).toEqual([]);
    });

    it('Wreck-It Ralph offers both destroying a base modifier and playing a selected modifier as an extra action', () => {
        const playCore = makeState({
            players: {
                '0': makePlayer('0', {
                    hand: [
                        makeCard('chosen-modifier', 'wreck_it_ralph_kart_bakery', 'action', '0'),
                        makeCard('unrelated-action', 'aladdin_wish', 'action', '0'),
                    ],
                    actionsPlayed: 1,
                    actionCardsPlayedThisTurn: 1,
                    actionLimit: 1,
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_the_dump', [makeMinion('ralph', 'wreck_it_ralph_wreck_it_ralph', '0', 1)])],
        });
        const talent = runCommand(makeMatchState(playCore), {
            type: SU_COMMANDS.USE_TALENT,
            playerId: '0',
            payload: { minionUid: 'ralph', baseIndex: 0 },
        }, defaultTestRandom);
        expect(talent.success, talent.error).toBe(true);
        const prompt = getSimpleChoicePrompt(talent.finalState, 'wreck_it_ralph_wreck_it_ralph');
        expect(getPromptOptions(prompt).map(option => option.value?.cardUid)).toEqual(['chosen-modifier']);
        const selected = respondToPromptOption(
            talent.finalState,
            option => option.value?.mode === 'play' && option.value?.cardUid === 'chosen-modifier',
            'Ralph selects the exact modifier to play',
            '0',
            FIXED_RANDOM,
        );
        const unrelated = runCommand(selected.finalState, {
            type: SU_COMMANDS.PLAY_ACTION,
            playerId: '0',
            payload: { cardUid: 'unrelated-action', targetBaseIndex: 0 },
        }, defaultTestRandom);
        const played = runCommand(selected.finalState, {
            type: SU_COMMANDS.PLAY_ACTION,
            playerId: '0',
            payload: { cardUid: 'chosen-modifier', targetBaseIndex: 0 },
        }, defaultTestRandom);

        expect(unrelated.success).toBe(false);
        expect(played.success, played.error).toBe(true);
        expect(played.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.ACTION_PLAYED,
            payload: expect.objectContaining({ cardUid: 'chosen-modifier', isExtraAction: true }),
        }));

        const destroyCore = makeState({
            bases: [makeBase({
                defId: 'base_the_dump',
                minions: [makeMinion('ralph', 'wreck_it_ralph_wreck_it_ralph', '0', 1)],
                ongoingActions: [{ uid: 'enemy-modifier', defId: 'wreck_it_ralph_kart_bakery', ownerId: '1' }],
            })],
        });
        const destroyTalent = invokeRegisteredAbilityContract('wreck_it_ralph_wreck_it_ralph', 'talent', {
            state: destroyCore,
            matchState: makeMatchState(destroyCore),
            playerId: '0',
            cardUid: 'ralph',
            defId: 'wreck_it_ralph_wreck_it_ralph',
            baseIndex: 0,
            random: FIXED_RANDOM,
            now: 609,
        });
        const destroyed = respondToPromptOption(
            destroyTalent.matchState!,
            option => option.value?.mode === 'destroy' && option.value?.cardUid === 'enemy-modifier',
            'Ralph destroys the selected modifier',
            '0',
            FIXED_RANDOM,
        );
        expect(destroyed.finalState.core.players['1'].discard.map(card => card.uid)).toContain('enemy-modifier');
        expect(destroyed.finalState.core.bases[0].ongoingActions).toEqual([]);
    });

    it('Kart Bakery draws only when its controller has a character at this base', () => {
        const ownCharacter = makeState({
            players: { '0': makePlayer('0', { deck: [makeCard('drawn', 'pirate_first_mate', 'minion', '0')] }), '1': makePlayer('1') },
            bases: [makeBase('base_the_dump', [makeMinion('ally', 'pirate_first_mate', '0', 2)])],
        });
        const drew = invokeRegisteredAbilityContract('wreck_it_ralph_kart_bakery', 'talent', {
            state: ownCharacter,
            playerId: '0',
            cardUid: 'bakery',
            defId: 'wreck_it_ralph_kart_bakery',
            baseIndex: 0,
            random: FIXED_RANDOM,
            now: 610,
        });
        const enemyOnly = makeState({
            players: { '0': makePlayer('0', { deck: [makeCard('not-drawn', 'pirate_first_mate', 'minion', '0')] }), '1': makePlayer('1') },
            bases: [makeBase('base_the_dump', [makeMinion('enemy', 'pirate_first_mate', '1', 2)])],
        });
        const didNotDraw = invokeRegisteredAbilityContract('wreck_it_ralph_kart_bakery', 'talent', {
            state: enemyOnly,
            playerId: '0',
            cardUid: 'bakery',
            defId: 'wreck_it_ralph_kart_bakery',
            baseIndex: 0,
            random: FIXED_RANDOM,
            now: 611,
        });

        expect(applyEvents(ownCharacter, drew.events).players['0'].hand.map(card => card.uid)).toContain('drawn');
        expect(didNotDraw.events.some(event => event.type === SU_EVENTS.CARDS_DRAWN)).toBe(false);
    });

    it('I’m Gonna Wreck It! suppresses the base ability through the current turn only', () => {
        const core = makeState({ bases: [makeBase({
            defId: 'base_the_dump',
            ongoingActions: [{ uid: 'wreck-it', defId: 'wreck_it_ralph_i_m_gonna_wreck_it', ownerId: '0' }],
        })] });
        const talent = invokeRegisteredAbilityContract('wreck_it_ralph_i_m_gonna_wreck_it', 'talent', {
            state: core,
            playerId: '0',
            cardUid: 'wreck-it',
            defId: 'wreck_it_ralph_i_m_gonna_wreck_it',
            baseIndex: 0,
            random: FIXED_RANDOM,
            now: 612,
        });
        const suppressed = applyEvents(core, talent.events);
        const nextTurn = applyEvents(suppressed, [{
            type: SU_EVENTS.TURN_STARTED,
            payload: { playerId: '0', turnNumber: 2 },
            timestamp: 613,
        } as any]);

        expect(isBaseAbilitySuppressed(suppressed, 0)).toBe(true);
        expect(isBaseAbilitySuppressed(nextTurn, 0)).toBe(false);
    });

    it('Research Lab Beacon moves every character of the named faction, including opponents’ characters', () => {
        const core = makeState({
            bases: [
                makeBase({
                    defId: 'base_the_dump',
                    ongoingActions: [{ uid: 'beacon', defId: 'wreck_it_ralph_research_lab_beacon', ownerId: '0' }],
                }),
                makeBase('base_the_power_strip', [
                    makeMinion('own-pirate', 'pirate_first_mate', '0', 2),
                    makeMinion('enemy-pirate', 'pirate_first_mate', '1', 2),
                ]),
                makeBase('base_the_vats', [makeMinion('alien', 'alien_invader', '1', 2)]),
            ],
        });
        const talent = invokeRegisteredAbilityContract('wreck_it_ralph_research_lab_beacon', 'talent', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            cardUid: 'beacon',
            defId: 'wreck_it_ralph_research_lab_beacon',
            baseIndex: 0,
            random: FIXED_RANDOM,
            now: 614,
        });
        const moved = respondToPromptOption(
            talent.matchState!,
            option => option.value?.factionId === 'pirates',
            'Beacon names the Pirates faction',
            '0',
            FIXED_RANDOM,
        );

        expect(moved.success, moved.error).toBe(true);
        expect(moved.finalState.core.bases[0].minions.map(minion => minion.uid)).toEqual(['own-pirate', 'enemy-pirate']);
        expect(moved.finalState.core.bases[2].minions.map(minion => minion.uid)).toEqual(['alien']);
    });

    it.each(['onMinionPlayed', 'onMinionMoved'] as const)(
        'Research Lab Beacon destroys itself when the fourth character arrives through %s',
        timing => {
            const core = makeState({
                bases: [makeBase({
                    defId: 'base_the_dump',
                    minions: [
                        makeMinion('one', 'pirate_first_mate', '0', 2),
                        makeMinion('two', 'pirate_first_mate', '1', 2),
                        makeMinion('three', 'pirate_first_mate', '0', 2),
                        makeMinion('four', 'pirate_first_mate', '1', 2),
                    ],
                    ongoingActions: [{ uid: 'beacon', defId: 'wreck_it_ralph_research_lab_beacon', ownerId: '0' }],
                })],
            });
            const trigger = fireTriggers(core, timing, {
                state: core,
                playerId: '0',
                baseIndex: 0,
                ...(timing === 'onMinionPlayed'
                    ? { triggerMinionUid: 'four', triggerMinionDefId: 'pirate_first_mate' }
                    : {
                        triggerMinionUid: 'four',
                        triggerMinionDefId: 'pirate_first_mate',
                        moveFromBaseIndex: 1,
                        moveToBaseIndex: 0,
                    }),
                random: FIXED_RANDOM,
                now: 607,
            });
            const finalCore = applyEvents(core, trigger.events);

            expect(trigger.events.map(event => event.type)).toContain(SU_EVENTS.ONGOING_DETACHED);
            expect(finalCore.bases[0].ongoingActions.map(action => action.uid)).not.toContain('beacon');
            expect(finalCore.players['0'].discard.map(card => card.uid)).toContain('beacon');
        },
    );

    it('Research Lab Beacon destroys itself when played onto a base that already has four characters', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', { hand: [makeCard('beacon', 'wreck_it_ralph_research_lab_beacon', 'action', '0')] }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_the_dump', [
                makeMinion('one', 'pirate_first_mate', '0', 2),
                makeMinion('two', 'pirate_first_mate', '1', 2),
                makeMinion('three', 'pirate_first_mate', '0', 2),
                makeMinion('four', 'pirate_first_mate', '1', 2),
            ])],
        });
        const played = runCommand(makeMatchState(core), {
            type: SU_COMMANDS.PLAY_ACTION,
            playerId: '0',
            payload: { cardUid: 'beacon', targetBaseIndex: 0 },
        }, defaultTestRandom);

        expect(played.success, played.error).toBe(true);
        expect(played.finalState.core.bases[0].ongoingActions.map(action => action.uid)).not.toContain('beacon');
        expect(played.finalState.core.players['0'].discard.map(card => card.uid)).toContain('beacon');
    });

    it('The Dump redirects a base modifier discarded from another base back onto itself', () => {
        const core = makeState({
            bases: [
                makeBase('base_the_dump'),
                makeBase({
                    defId: 'base_the_power_strip',
                    ongoingActions: [{ uid: 'modifier', defId: 'wreck_it_ralph_kart_bakery', ownerId: '0' }],
                }),
            ],
        });
        const discarded = {
            type: SU_EVENTS.ONGOING_DETACHED,
            payload: {
                cardUid: 'modifier',
                defId: 'wreck_it_ralph_kart_bakery',
                ownerId: '0',
                reason: 'test_discard',
                isDestruction: true,
                targetBaseIndex: 1,
                targetKind: 'ongoing',
            },
            timestamp: 608,
        } as any;
        const intercepted = interceptEvent(core, discarded);
        const finalCore = applyEvents(core, Array.isArray(intercepted) ? intercepted : intercepted ? [intercepted] : []);

        expect(Array.isArray(intercepted)).toBe(true);
        expect(finalCore.bases[0].ongoingActions.map(action => action.uid)).toContain('modifier');
        expect(finalCore.bases[1].ongoingActions.map(action => action.uid)).not.toContain('modifier');
        expect(finalCore.players['0'].discard.map(card => card.uid)).not.toContain('modifier');
    });

    it('The Dump also redirects a base modifier explicitly discarded without being destroyed', () => {
        const core = makeState({
            bases: [
                makeBase('base_the_dump'),
                makeBase({
                    defId: 'base_the_power_strip',
                    ongoingActions: [{ uid: 'modifier', defId: 'wreck_it_ralph_kart_bakery', ownerId: '0' }],
                }),
            ],
        });
        const discarded = {
            type: SU_EVENTS.ONGOING_DETACHED,
            payload: {
                cardUid: 'modifier',
                defId: 'wreck_it_ralph_kart_bakery',
                ownerId: '0',
                reason: 'test_discard',
                destination: 'discard',
                isDestruction: false,
                targetBaseIndex: 1,
                targetKind: 'ongoing',
            },
            timestamp: 609,
        } as any;
        const intercepted = interceptEvent(core, discarded);
        const finalCore = applyEvents(core, Array.isArray(intercepted) ? intercepted : intercepted ? [intercepted] : []);

        expect(finalCore.bases[0].ongoingActions.map(action => action.uid)).toContain('modifier');
        expect(finalCore.players['0'].discard.map(card => card.uid)).not.toContain('modifier');
    });

    it('The Dump keeps other-base modifiers when that base is cleared and replaced', () => {
        const core = makeState({
            bases: [
                makeBase('base_the_dump'),
                makeBase({
                    defId: 'base_the_power_strip',
                    ongoingActions: [{ uid: 'modifier', defId: 'wreck_it_ralph_kart_bakery', ownerId: '0' }],
                }),
            ],
        });
        const cleared = {
            type: SU_EVENTS.BASE_CLEARED,
            payload: { baseIndex: 1, baseDefId: 'base_the_power_strip' },
            timestamp: 609,
        } as any;
        const intercepted = interceptEvent(core, cleared);
        const finalCore = applyEvents(core, Array.isArray(intercepted) ? intercepted : intercepted ? [intercepted] : []);

        expect(Array.isArray(intercepted)).toBe(true);
        expect(finalCore.bases).toHaveLength(1);
        expect(finalCore.bases[0].defId).toBe('base_the_dump');
        expect(finalCore.bases[0].ongoingActions.map(action => action.uid)).toContain('modifier');
        expect(finalCore.players['0'].discard.map(card => card.uid)).not.toContain('modifier');
    });

    it('The Dump attachment uses its shifted index when the cleared base was before it', () => {
        const core = makeState({
            bases: [
                makeBase({
                    defId: 'base_the_power_strip',
                    ongoingActions: [{ uid: 'modifier', defId: 'wreck_it_ralph_kart_bakery', ownerId: '0' }],
                }),
                makeBase('base_the_dump'),
            ],
        });
        const cleared = {
            type: SU_EVENTS.BASE_CLEARED,
            payload: { baseIndex: 0, baseDefId: 'base_the_power_strip' },
            timestamp: 609,
        } as any;
        const intercepted = interceptEvent(core, cleared);
        const finalCore = applyEvents(core, Array.isArray(intercepted) ? intercepted : intercepted ? [intercepted] : []);

        expect(finalCore.bases).toHaveLength(1);
        expect(finalCore.bases[0].defId).toBe('base_the_dump');
        expect(finalCore.bases[0].ongoingActions.map(action => action.uid)).toContain('modifier');
    });

    it('The Dump gives every player with a modifier a separate optional return choice after scoring', () => {
        const core = makeState({
            turnOrder: ['0', '1'],
            bases: [makeBase({
                defId: 'base_the_dump',
                ongoingActions: [
                    { uid: 'modifier-0', defId: 'wreck_it_ralph_kart_bakery', ownerId: '0' },
                    { uid: 'modifier-1', defId: 'wreck_it_ralph_research_lab_beacon', ownerId: '1' },
                ],
            })],
        });
        const afterScoring = triggerBaseAbilityWithMS('base_the_dump', 'afterScoring', {
            state: core,
            playerId: '1',
            baseIndex: 0,
            random: FIXED_RANDOM,
            now: 610,
        });
        const firstPrompt = getSimpleChoicePrompt(afterScoring.matchState!, 'base_the_dump_after_scoring');
        expect(firstPrompt.playerId).toBe('1');
        expect(getPromptOptions(firstPrompt).some(option => option.value?.skip === true)).toBe(true);
        const firstSkipped = respondToPromptOption(
            afterScoring.matchState!,
            option => option.value?.skip === true,
            'Player 1 declines to return a modifier',
            '1',
            FIXED_RANDOM,
        );
        const secondPrompt = getSimpleChoicePrompt(firstSkipped.finalState, 'base_the_dump_after_scoring');
        expect(secondPrompt.playerId).toBe('0');
        const secondSelected = respondToPromptOption(
            firstSkipped.finalState,
            option => option.value?.cardUid === 'modifier-0',
            'Player 0 returns their modifier',
            '0',
            FIXED_RANDOM,
        );

        expect(secondSelected.success, secondSelected.error).toBe(true);
        expect(secondSelected.finalState.core.players['0'].hand.map(card => card.uid)).toContain('modifier-0');
        expect(secondSelected.finalState.core.players['1'].hand.map(card => card.uid)).not.toContain('modifier-1');
        expect(secondSelected.finalState.core.bases[0].ongoingActions.map(action => action.uid)).toEqual(['modifier-1']);
    });

    it('King Candy can stay on its base and suppress a character modifier there', () => {
        const core = makeState({
            players: { '0': makePlayer('0'), '1': makePlayer('1') },
            bases: [makeBase({
                defId: 'base_the_dump',
                ongoingActions: [{ uid: 'king-candy', defId: 'wreck_it_ralph_king_candy', ownerId: '0' }],
                minions: [makeMinion('target', 'pirate_first_mate', '1', 2, {
                    attachedActions: [{ uid: 'attach', defId: 'nightmare_before_christmas_monster_garland', ownerId: '1' }],
                })],
            })],
        });
        const talent = invokeRegisteredAbilityContract('wreck_it_ralph_king_candy', 'talent', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            cardUid: 'king-candy',
            defId: 'wreck_it_ralph_king_candy',
            baseIndex: 0,
            random: FIXED_RANDOM,
            now: 616,
        });
        const destination = respondToPromptOption(
            talent.matchState!,
            option => option.value?.skip === true,
            'King Candy stays at its current base',
            '0',
            FIXED_RANDOM,
        );
        const target = respondToPromptOption(
            destination.finalState,
            option => option.value?.minionUid === 'target',
            'King Candy chooses a character at its current base',
            '0',
            FIXED_RANDOM,
        );

        expect(target.success, target.error).toBe(true);
        expect(target.finalState.core.bases[0].ongoingActions[0]).toEqual(expect.objectContaining({
            uid: 'king-candy',
            metadata: expect.objectContaining({ kingCandyTargetMinionUid: 'target' }),
        }));
        expect(target.finalState.core.bases[0].minions[0].metadata?.kingCandyCounterSuppressedBy).toBe('king-candy');
    });

    it('Cy-Bug Infestation shuffles the base discard pile with the replaced base when the base deck is empty', () => {
        const core = makeState({
            bases: [makeBase({
                defId: 'base_the_power_strip',
                ongoingActions: [{ uid: 'cy-bug', defId: 'wreck_it_ralph_cy_bug_infestation', ownerId: '0' }],
            })],
            baseDeck: [],
            baseDiscard: ['base_the_vats'],
        });
        const triggered = invokeRegisteredAbilityContract('wreck_it_ralph_cy_bug_infestation', 'talent', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            cardUid: 'cy-bug',
            defId: 'wreck_it_ralph_cy_bug_infestation',
            baseIndex: 0,
            random: FIXED_RANDOM,
            now: 611,
        });
        const shuffled = triggered.events.find(event => event.type === SU_EVENTS.BASE_DECK_SHUFFLED);
        const replaced = triggered.events.find(event => event.type === SU_EVENTS.BASE_REPLACED);

        expect(shuffled?.payload.newBaseDeckDefIds).toEqual(['base_the_power_strip', 'base_the_vats']);
        expect(replaced?.payload.newBaseDefId).toBe('base_the_power_strip');
    });

    it('Mints Eruption swaps the base while keeping its minions and ongoing cards there', () => {
        const core = makeState({
            bases: [makeBase({
                defId: 'base_the_power_strip',
                minions: [makeMinion('stays', 'pirate_first_mate', '0', 2)],
                ongoingActions: [{ uid: 'stays-too', defId: 'wreck_it_ralph_kart_bakery', ownerId: '0' }],
            })],
            baseDeck: ['base_the_vats'],
            baseDiscard: ['base_alpha', 'base_the_dump'],
        });
        const eruption = invokeRegisteredAbilityContract('wreck_it_ralph_mints_eruption', 'onPlay', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            cardUid: 'mints',
            defId: 'wreck_it_ralph_mints_eruption',
            baseIndex: 0,
            random: FIXED_RANDOM,
            now: 615,
        });
        const resolved = respondToPromptOption(
            eruption.matchState!,
            option => option.value?.baseDefId === 'base_the_dump',
            'Mints Eruption selects a discarded base',
            '0',
            FIXED_RANDOM,
        );

        expect(resolved.finalState.core.bases[0]).toMatchObject({
            defId: 'base_the_dump',
            minions: [expect.objectContaining({ uid: 'stays' })],
            ongoingActions: [expect.objectContaining({ uid: 'stays-too' })],
        });
        expect(resolved.finalState.core.baseDiscard).toContain('base_the_power_strip');
    });

    it('The Power Strip lets its controller move a character from another base onto it', () => {
        const core = makeState({
            bases: [makeBase('base_the_power_strip'), makeBase('base_the_dump', [
                makeMinion('inbound', 'pirate_first_mate', '0', 2),
            ])],
        });
        const ability = triggerActiveBaseAbility('base_the_power_strip', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            baseIndex: 0,
            baseDefId: 'base_the_power_strip',
            random: FIXED_RANDOM,
            now: 616,
        });
        const moved = respondToPromptOption(
            ability.matchState!,
            option => option.value?.minionUid === 'inbound' && option.value?.toBaseIndex === 0,
            'The Power Strip moves a character onto itself',
            '0',
            FIXED_RANDOM,
        );

        expect(moved.success, moved.error).toBe(true);
        expect(moved.finalState.core.bases[0].minions.map(minion => minion.uid)).toEqual(['inbound']);
        expect(moved.finalState.core.bases[1].minions).toEqual([]);
    });

    it('The Power Strip also lets its controller move a character from itself to another base', () => {
        const core = makeState({
            bases: [makeBase('base_the_power_strip', [
                makeMinion('outbound', 'pirate_first_mate', '0', 2),
            ]), makeBase('base_the_dump')],
        });
        const ability = triggerActiveBaseAbility('base_the_power_strip', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            baseIndex: 0,
            baseDefId: 'base_the_power_strip',
            random: FIXED_RANDOM,
            now: 619,
        });
        const moved = respondToPromptOption(
            ability.matchState!,
            option => option.value?.minionUid === 'outbound' && option.value?.toBaseIndex === 1,
            'The Power Strip moves a character off itself',
            '0',
            FIXED_RANDOM,
        );

        expect(moved.success, moved.error).toBe(true);
        expect(moved.finalState.core.bases[0].minions).toEqual([]);
        expect(moved.finalState.core.bases[1].minions.map(minion => minion.uid)).toEqual(['outbound']);
    });
});
