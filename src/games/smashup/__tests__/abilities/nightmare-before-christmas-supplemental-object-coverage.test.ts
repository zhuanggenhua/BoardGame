import { beforeEach, describe, expect, it } from 'vitest';

import { initAllAbilities, resetAbilityInit } from '../../abilities';
import { invokeRegisteredAbilityContract } from '../helpers';
import { triggerBaseAbilityWithMS } from '../helpers';
import { fireTriggers, isCardSuppressed } from '../../domain/ongoingEffects';
import { getEffectivePower } from '../../domain/ongoingModifiers';
import { getModifiedBaseVp } from '../../domain/ongoingEffects';
import { SU_COMMANDS, SU_EVENTS } from '../../domain/types';
import {
    getPromptOptions,
    getSimpleChoicePrompt,
    applyEvents,
    makeBase,
    makeCard,
    makeMatchState,
    makeMinion,
    makePlayer,
    makeState,
    respondToPromptOptions,
    respondToPromptOption,
} from '../helpers';
import { validate } from '../../domain/commands';
import { runCommand } from '../testRunner';

const FIXED_RANDOM = {
    random: () => 0,
    d: () => 1,
    range: (min: number) => min,
    shuffle: <T>(items: T[]) => [...items],
};

describe('圣诞夜惊魂补审对象边界', () => {
    beforeEach(() => {
        resetAbilityInit();
        initAllAbilities();
    });

    it('Zero 计分后返回手牌并开放只可在其他基地打出的额外随从', () => {
        const core = makeState({
            players: { '0': makePlayer('0'), '1': makePlayer('1') },
            bases: [
                makeBase('base_halloween_town', [
                    makeMinion('zero', 'nightmare_before_christmas_zero', '0', 0),
                ]),
                makeBase('base_spiral_hill'),
            ],
        });
        const result = fireTriggers(core, 'afterScoring', {
            state: core,
            playerId: '0',
            baseIndex: 0,
            random: FIXED_RANDOM,
            now: 10,
        });
        const after = applyEvents(core, result.events);

        expect(result.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.LIMIT_MODIFIED,
            payload: expect.objectContaining({
                playerId: '0',
                limitType: 'minion',
                playTiming: 'immediate',
                specificCardUid: 'zero',
                excludedBaseIndex: 0,
            }),
        }));
        expect(after.players['0'].hand.map(card => card.uid)).toContain('zero');
        const returnedState = makeMatchState(after);

        const immediateExtra = {
            playContext: {
                phase: 'playCards' as const,
                currentPlayerId: '0',
                immediateExtra: {
                    limitType: 'minion' as const,
                    playerId: '0',
                    specificCardUid: 'zero',
                    excludedBaseIndex: 0,
                },
            },
        };
        const onScoredBase = validate(returnedState, {
            type: SU_COMMANDS.PLAY_MINION,
            playerId: '0',
            payload: { cardUid: 'zero', baseIndex: 0 },
        } as any, immediateExtra);
        const onOtherBase = validate(returnedState, {
            type: SU_COMMANDS.PLAY_MINION,
            playerId: '0',
            payload: { cardUid: 'zero', baseIndex: 1 },
        } as any, immediateExtra);
        expect(onScoredBase.valid).toBe(false);
        expect(onOtherBase.valid).toBe(true);
    });

    it('Oogie Boogie 力量固定为 0，且同基地出现另一名力量至少 5 的角色时被摧毁', () => {
        const core = makeState({
            bases: [makeBase('base_alpha', [
                makeMinion('oogie-host', 'shield_agent', '0', 3, {
                    attachedActions: [
                        { uid: 'oogie', defId: 'nightmare_before_christmas_oogie_boogie', ownerId: '0' },
                        { uid: 'garland', defId: 'nightmare_before_christmas_monster_garland', ownerId: '0' },
                    ],
                }),
                makeMinion('witness', 'dinosaur_tyrannosaurus_rex', '1', 5),
            ])],
        });
        const host = core.bases[0].minions.find(minion => minion.uid === 'oogie-host')!;
        expect(getEffectivePower(core, host, 0)).toBe(0);

        const result = fireTriggers(core, 'onMinionPlayed', {
            state: core,
            playerId: '1',
            baseIndex: 0,
            triggerMinionUid: 'witness',
            triggerMinionDefId: 'dinosaur_tyrannosaurus_rex',
            triggerMinionPower: 5,
            random: FIXED_RANDOM,
            now: 11,
        });
        expect(result.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.ONGOING_DETACHED,
            payload: expect.objectContaining({
                cardUid: 'oogie',
                isDestruction: true,
                destination: 'discard',
            }),
        }));
    });

    it('Halloween Town Folks 让玩家选修正牌，并将其余展示牌按顶底选择顺序放回', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    deck: [
                        makeCard('modifier-a', 'nightmare_before_christmas_monster_garland', 'action', '0'),
                        makeCard('action-a', 'aladdin_wish', 'action', '0'),
                        makeCard('modifier-b', 'nightmare_before_christmas_sandy_claws_costume', 'action', '0'),
                        makeCard('middle', 'aladdin_wish', 'action', '0'),
                    ],
                }),
                '1': makePlayer('1'),
            },
        });
        const started = invokeRegisteredAbilityContract('nightmare_before_christmas_halloween_town_folks', 'onPlay', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            cardUid: 'folks',
            defId: 'nightmare_before_christmas_halloween_town_folks',
            baseIndex: 0,
            random: FIXED_RANDOM,
            now: 20,
        });
        expect(started.events.map(event => event.type)).toEqual([SU_EVENTS.DECK_INSPECTED, SU_EVENTS.REVEAL_DECK_TOP]);
        const drawPrompt = getSimpleChoicePrompt(started.matchState!, 'nightmare_before_christmas_halloween_town_folks_draw');
        const drawOption = getPromptOptions(drawPrompt).find(option => option.value?.cardUid === 'modifier-b')!;
        const drawn = respondToPromptOption(started.matchState!, option => option.id === drawOption.id, 'draw one revealed modifier', '0', FIXED_RANDOM);
        expect(drawn.finalState.core.players['0'].hand.map(card => card.uid)).toContain('modifier-b');

        const placePrompt = getSimpleChoicePrompt(drawn.finalState, 'nightmare_before_christmas_halloween_town_folks_place');
        const actionOption = getPromptOptions(placePrompt).find(option => option.value?.cardUid === 'action-a')!;
        const placed = respondToPromptOptions(drawn.finalState, [actionOption.id], '0', FIXED_RANDOM);
        expect(placed.finalState.core.players['0'].deck.map(card => card.uid)).toEqual(['action-a', 'middle', 'modifier-a']);
    });

    it('Halloween Town Folks 允许按自选顺序把两张剩余牌都放回牌库顶', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    deck: [
                        makeCard('modifier-a', 'nightmare_before_christmas_monster_garland', 'action', '0'),
                        makeCard('modifier-b', 'nightmare_before_christmas_sandy_claws_costume', 'action', '0'),
                        makeCard('modifier-c', 'nightmare_before_christmas_ghostly_presents', 'action', '0'),
                        makeCard('middle', 'aladdin_wish', 'action', '0'),
                    ],
                }),
                '1': makePlayer('1'),
            },
        });
        const started = invokeRegisteredAbilityContract('nightmare_before_christmas_halloween_town_folks', 'onPlay', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            cardUid: 'folks',
            defId: 'nightmare_before_christmas_halloween_town_folks',
            baseIndex: 0,
            random: FIXED_RANDOM,
            now: 21,
        });
        const drawPrompt = getSimpleChoicePrompt(started.matchState!, 'nightmare_before_christmas_halloween_town_folks_draw');
        const drawFirst = getPromptOptions(drawPrompt).find(option => option.value?.cardUid === 'modifier-a')!;
        const drawn = respondToPromptOption(started.matchState!, option => option.id === drawFirst.id, 'draw first modifier', '0', FIXED_RANDOM);
        const placePrompt = getSimpleChoicePrompt(drawn.finalState, 'nightmare_before_christmas_halloween_town_folks_place');
        const topOptions = getPromptOptions(placePrompt).filter(option => option.value?.cardUid === 'modifier-b' || option.value?.cardUid === 'modifier-c');
        const placed = respondToPromptOptions(drawn.finalState, topOptions.map(option => option.id), '0', FIXED_RANDOM);
        const orderPrompt = getSimpleChoicePrompt(placed.finalState, 'nightmare_before_christmas_halloween_town_folks_order_top');
        const reversed = getPromptOptions(orderPrompt).slice().reverse();
        const ordered = respondToPromptOptions(placed.finalState, reversed.map(option => option.id), '0', FIXED_RANDOM);
        expect(ordered.finalState.core.players['0'].deck.map(card => card.uid)).toEqual(['modifier-c', 'modifier-b', 'middle']);
    });

    it('Dr. Finkelstein 把选中的角色修正牌从原角色移动到另一角色', () => {
        const core = makeState({
            bases: [
                makeBase('base_alpha', [
                    makeMinion('doctor', 'nightmare_before_christmas_dr_finkelstein', '0', 4),
                    makeMinion('old-host', 'shield_agent', '0', 3, {
                        attachedActions: [{ uid: 'modifier', defId: 'nightmare_before_christmas_monster_garland', ownerId: '0' }],
                    }),
                ]),
                makeBase('base_beta', [makeMinion('new-host', 'shield_agent', '1', 3)]),
            ],
        });
        const started = invokeRegisteredAbilityContract('nightmare_before_christmas_dr_finkelstein', 'talent', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            cardUid: 'doctor',
            defId: 'nightmare_before_christmas_dr_finkelstein',
            baseIndex: 0,
            random: FIXED_RANDOM,
            now: 22,
        });
        const prompt = getSimpleChoicePrompt(started.matchState!, 'nightmare_before_christmas_dr_finkelstein_move_modifier');
        const destination = getPromptOptions(prompt).find(option =>
            option.value?.cardUid === 'modifier' && option.value?.targetMinionUid === 'new-host')!;
        const moved = respondToPromptOption(started.matchState!, option => option.id === destination.id, 'move modifier across bases', '0', FIXED_RANDOM);
        expect(moved.finalState.core.bases[0].minions.find(minion => minion.uid === 'old-host')?.attachedActions).toEqual([]);
        expect(moved.finalState.core.bases[1].minions.find(minion => minion.uid === 'new-host')?.attachedActions.map(action => action.uid)).toEqual(['modifier']);
    });

    it('Jack Skellington 在另一基地打出角色修正牌后也可选择抽牌', () => {
        const core = makeState({
            players: { '0': makePlayer('0', { deck: [makeCard('draw', 'aladdin_wish', 'action', '0')] }), '1': makePlayer('1') },
            bases: [
                makeBase('base_alpha', [makeMinion('jack', 'nightmare_before_christmas_jack_skellington', '0', 5)]),
                makeBase('base_beta'),
            ],
        });
        const triggered = fireTriggers(core, 'onActionPlayed', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            actionTargetBaseIndex: 1,
            triggerCardDefId: 'nightmare_before_christmas_monster_garland',
            random: FIXED_RANDOM,
            now: 23,
        });
        const prompt = getSimpleChoicePrompt(triggered.matchState!, 'nightmare_before_christmas_jack_skellington_trigger');
        const counter = respondToPromptOption(triggered.matchState!, option =>
            option.value?.mode === 'counter' && option.value?.targetMinionUid === 'jack', '选择指示物而非抽牌', '0', FIXED_RANDOM);
        expect(counter.success, counter.error).toBe(true);
        expect(counter.finalState.core.bases[0].minions[0].powerCounters).toBe(1);
        expect(counter.finalState.core.players['0'].hand).toHaveLength(0);
        expect(counter.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.POWER_COUNTER_ADDED,
            payload: expect.objectContaining({
                minionUid: 'jack', amount: 1, sourceCardUid: 'jack', sourceBaseIndex: 0,
                sourceDefId: 'nightmare_before_christmas_jack_skellington', sourceControllerId: '0',
            }),
        }));
        const drawOption = getPromptOptions(prompt).find(option => option.value?.mode === 'draw')!;
        const resolved = respondToPromptOption(triggered.matchState!, option => option.id === drawOption.id, 'draw instead of counter', '0', FIXED_RANDOM);
        expect(resolved.finalState.core.players['0'].hand.map(card => card.uid)).toContain('draw');
    });

    it('Halloween Town 逐一給每位持有基地上角色修正牌的玩家選擇洗回牌庫', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', { deck: [makeCard('deck-0', 'aladdin_wish', 'action', '0')] }),
                '1': makePlayer('1', { deck: [makeCard('deck-1', 'aladdin_genie', 'minion', '1')] }),
            },
            bases: [makeBase('base_halloween_town', [
                makeMinion('host-0', 'shield_agent', '0', 3, {
                    attachedActions: [{
                        uid: 'modifier-0',
                        defId: 'nightmare_before_christmas_monster_garland',
                        ownerId: '1',
                        metadata: { sourceControllerId: '0' },
                    }],
                }),
                makeMinion('host-1', 'shield_agent', '1', 3, {
                    attachedActions: [{
                        uid: 'modifier-1',
                        defId: 'nightmare_before_christmas_sandy_claws_costume',
                        ownerId: '0',
                        metadata: { sourceControllerId: '1' },
                    }],
                }),
            ])],
        });
        const first = triggerBaseAbilityWithMS('base_halloween_town', 'afterScoring', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            baseIndex: 0,
            baseDefId: 'base_halloween_town',
            random: FIXED_RANDOM,
            now: 12,
        });
        const firstPrompt = getSimpleChoicePrompt(first.matchState!, 'base_halloween_town_modifiers');
        expect(firstPrompt.playerId).toBe('0');
        const firstOption = getPromptOptions(firstPrompt).find(option => option.value?.cardUid === 'modifier-0')!;
        const firstResolved = respondToPromptOptions(first.matchState!, [firstOption.id], '0', FIXED_RANDOM);

        const secondPrompt = getSimpleChoicePrompt(firstResolved.finalState, 'base_halloween_town_modifiers');
        expect(secondPrompt.playerId).toBe('1');
        const secondOption = getPromptOptions(secondPrompt).find(option => option.value?.cardUid === 'modifier-1')!;
        const secondResolved = respondToPromptOptions(firstResolved.finalState, [secondOption.id], '1', FIXED_RANDOM);

        expect(secondResolved.finalState.core.players['0'].deck.map(card => card.uid)).toEqual(['deck-0', 'modifier-1']);
        expect(secondResolved.finalState.core.players['1'].deck.map(card => card.uid)).toEqual(['deck-1', 'modifier-0']);
    });

    it('Spiral Hill 只让有角色在此的玩家各自选择一张可返回的角色修正牌', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', { discard: [makeCard('discard-0', 'nightmare_before_christmas_monster_garland', 'action', '0')] }),
                '1': makePlayer('1'),
                '2': makePlayer('2', { discard: [makeCard('discard-2', 'nightmare_before_christmas_sandy_claws_costume', 'action', '2')] }),
            },
            bases: [makeBase('base_spiral_hill', [
                makeMinion('host-0', 'shield_agent', '0', 3),
                makeMinion('host-1', 'shield_agent', '1', 3, {
                    attachedActions: [{ uid: 'attached-1', defId: 'nightmare_before_christmas_monster_garland', ownerId: '1' }],
                }),
            ])],
        });
        const first = triggerBaseAbilityWithMS('base_spiral_hill', 'afterScoring', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            baseIndex: 0,
            baseDefId: 'base_spiral_hill',
            random: FIXED_RANDOM,
            now: 13,
        });
        const firstPrompt = getSimpleChoicePrompt(first.matchState!, 'base_spiral_hill_modifier');
        expect(firstPrompt.playerId).toBe('0');
        const firstOption = getPromptOptions(firstPrompt).find(option => option.value?.cardUid === 'discard-0')!;
        const firstResolved = respondToPromptOption(first.matchState!, option => option.id === firstOption.id, 'return player 0 modifier', '0', FIXED_RANDOM);

        const secondPrompt = getSimpleChoicePrompt(firstResolved.finalState, 'base_spiral_hill_modifier');
        expect(secondPrompt.playerId).toBe('1');
        expect(getPromptOptions(secondPrompt).some(option => option.value?.cardUid === 'attached-1')).toBe(true);
        const secondResolved = respondToPromptOption(firstResolved.finalState, option => option.value?.cardUid === 'attached-1', 'return player 1 modifier', '1', FIXED_RANDOM);

        expect(secondResolved.finalState.core.players['0'].hand.map(card => card.uid)).toContain('discard-0');
        expect(secondResolved.finalState.core.players['1'].hand.map(card => card.uid)).toContain('attached-1');
        expect(secondResolved.finalState.core.players['2'].hand).toHaveLength(0);
    });

    it('Lock, Shock & Barrel 的计分前特技把所选角色修正牌限定为计分基地额外行动', () => {
        const core = makeState({
            players: { '0': makePlayer('0', { hand: [makeCard('modifier', 'nightmare_before_christmas_monster_garland', 'action', '0')] }), '1': makePlayer('1') },
            bases: [makeBase('base_alpha', [makeMinion('lock', 'nightmare_before_christmas_lock_shock_and_barrel', '0', 3)]), makeBase('base_beta', [makeMinion('away', 'shield_agent', '0', 3)])],
        });
        const started = invokeRegisteredAbilityContract('nightmare_before_christmas_lock_shock_and_barrel', 'special', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            cardUid: 'lock',
            defId: 'nightmare_before_christmas_lock_shock_and_barrel',
            baseIndex: 0,
            random: FIXED_RANDOM,
            now: 24,
        });
        const prompt = getSimpleChoicePrompt(started.matchState!, 'nightmare_before_christmas_lock_shock_and_barrel_play_modifier');
        const option = getPromptOptions(prompt).find(candidate => candidate.value?.cardUid === 'modifier')!;
        const resolved = respondToPromptOption(started.matchState!, candidate => candidate.id === option.id, 'play modifier on scoring base', '0', FIXED_RANDOM);
        expect(resolved.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.LIMIT_MODIFIED,
            payload: expect.objectContaining({ limitType: 'action', playTiming: 'immediate', restrictToBase: 0, restrictToCardUid: 'modifier' }),
        }));
        const action = getSimpleChoicePrompt(resolved.finalState, 'smashup_immediate_extra_action');
        expect(getPromptOptions(action).filter(o => o.value?.cardUid).map(o => o.value.cardUid)).toEqual(['modifier']);
        const picked = respondToPromptOption(resolved.finalState, o => o.value?.cardUid === 'modifier', '立即打出花环', '0', FIXED_RANDOM);
        const hosts = getSimpleChoicePrompt(picked.finalState, 'smashup_immediate_extra_action_minion');
        expect(getPromptOptions(hosts).filter(o => o.value?.minionUid).map(o => o.value.minionUid)).toEqual(['lock']);
        const attached = respondToPromptOption(picked.finalState, o => o.value?.minionUid === 'lock', '只可附着在计分基地', '0', FIXED_RANDOM);
        expect(attached.success, attached.error).toBe(true);
        expect(attached.finalState.core.bases[0].minions[0].attachedActions.map(a => a.uid)).toEqual(['modifier']);
        expect(attached.finalState.core.bases[1].minions[0].attachedActions).toHaveLength(0);
        expect(attached.finalState.core.players['0'].hand).toHaveLength(0);
        const player = attached.finalState.core.players['0'];
        expect(player.actionsPlayed).toBe(1);
        expect(player.actionLimit).toBe(2);
        expect(player.actionLimit - player.actionsPlayed).toBe(core.players['0'].actionLimit - core.players['0'].actionsPlayed);
    });

    it('Sandy Claws Costume 将角色送回其所有者，并把卡牌放到控制者牌库底', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', { deck: [makeCard('owner-deck', 'aladdin_wish', 'action', '0')] }),
                '1': makePlayer('1', { deck: [makeCard('controller-deck', 'aladdin_genie', 'minion', '1')] }),
            },
            bases: [makeBase('base_alpha', [makeMinion('host', 'shield_agent', '1', 3, {
                owner: '0',
                attachedActions: [{
                    uid: 'costume',
                    defId: 'nightmare_before_christmas_sandy_claws_costume',
                    ownerId: '0',
                    metadata: { sourceControllerId: '1' },
                }],
            })])],
        });
        const result = fireTriggers(core, 'afterScoring', {
            state: core,
            playerId: '0',
            baseIndex: 0,
            sourceCardUid: 'costume',
            sourceDefId: 'nightmare_before_christmas_sandy_claws_costume',
            sourceControllerId: '1',
            sourceOwnerPlayerId: '0',
            sourceBaseIndex: 0,
            random: FIXED_RANDOM,
            now: 25,
        });
        expect(result.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.MINION_RETURNED,
            payload: expect.objectContaining({ minionUid: 'host', toPlayerId: '0' }),
        }));
        expect(result.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.CARD_TO_DECK_BOTTOM,
            payload: expect.objectContaining({ cardUid: 'costume', ownerId: '1', sourcePlayerId: '0' }),
        }));
        const after = applyEvents(core, result.events);
        expect(after.players['0'].hand.map(card => card.uid)).toContain('host');
        expect(after.players['1'].deck.map(card => card.uid)).toEqual(['controller-deck', 'costume']);
        expect(after.players['0'].discard.map(card => card.uid)).not.toContain('costume');
    });

    it('Winter Surprise 将自身洗进实际打出者的牌库并保留借用卡的原所有者', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    hand: [makeCard('borrowed-winter', 'nightmare_before_christmas_winter_surprise', 'action', '1')],
                    deck: [makeCard('player-zero-deck', 'aladdin_wish', 'action', '0')],
                    discard: [makeCard('modifier', 'nightmare_before_christmas_monster_garland', 'action', '0')],
                }),
                '1': makePlayer('1', { deck: [makeCard('player-one-deck', 'aladdin_genie', 'minion', '1')] }),
            },
        });
        const started = invokeRegisteredAbilityContract('nightmare_before_christmas_winter_surprise', 'onPlay', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            cardUid: 'borrowed-winter',
            defId: 'nightmare_before_christmas_winter_surprise',
            baseIndex: 0,
            random: FIXED_RANDOM,
            now: 26,
        });
        const resolved = respondToPromptOption(
            started.matchState!,
            option => option.value?.cardUid === 'modifier',
            'play borrowed Winter Surprise modifier',
            '0',
            FIXED_RANDOM,
        );

        expect(resolved.finalState.core.players['0'].deck.map(card => card.uid)).toEqual(['player-zero-deck', 'borrowed-winter']);
        expect(resolved.finalState.core.players['0'].deck.find(card => card.uid === 'borrowed-winter')?.owner).toBe('1');
        expect(resolved.finalState.core.players['1'].deck.map(card => card.uid)).toEqual(['player-one-deck']);
        expect(resolved.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.DECK_REORDERED,
            payload: expect.objectContaining({ playerId: '0', deckUids: ['player-zero-deck', 'borrowed-winter'] }),
        }));
    });

    it('Zombie Duck Toy 按修正牌控制者与宿主控制者调整各自计分 VP', () => {
        const core = makeState({
            bases: [makeBase('base_alpha', [
                makeMinion('same-controller', 'shield_agent', '0', 3, {
                    attachedActions: [{ uid: 'own-duck', defId: 'nightmare_before_christmas_zombie_duck_toy', ownerId: '0' }],
                }),
                makeMinion('opponent-host', 'shield_agent', '1', 3, {
                    attachedActions: [{ uid: 'enemy-duck', defId: 'nightmare_before_christmas_zombie_duck_toy', ownerId: '0' }],
                }),
            ])],
        });
        expect(getModifiedBaseVp(core, 0, '0', 2)).toBe(3);
        expect(getModifiedBaseVp(core, 0, '1', 2)).toBe(1);
    });

    it.each([
        { source: 'sally', normalAvailable: false },
        { source: 'sally', normalAvailable: true },
        { source: 'winter_surprise', normalAvailable: false },
    ])('$source 所选修正牌只消耗额外行动，普通行动剩余情况 $normalAvailable', ({ source, normalAvailable }) => {
        const winter = source === 'winter_surprise';
        const modifier = makeCard('garland', 'nightmare_before_christmas_monster_garland', 'action', '0');
        const costume = makeCard('costume', 'nightmare_before_christmas_sandy_claws_costume', 'action', '0');
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    hand: [costume, winter ? makeCard('winter', 'nightmare_before_christmas_winter_surprise', 'action', '0') : modifier],
                    discard: winter ? [modifier] : [],
                    deck: [makeCard('deck', 'shield_agent', 'minion', '0')],
                    actionsPlayed: winter || normalAvailable ? 0 : 1,
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_alpha', [
                makeMinion('sally', 'nightmare_before_christmas_sally', '0', 4),
                ...(normalAvailable ? [makeMinion('eliza', 'princesses_eliza', '1', 5)] : []),
            ])],
        });
        const opened = runCommand(makeMatchState(core), winter
            ? { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'winter' } }
            : { type: SU_COMMANDS.USE_TALENT, playerId: '0', payload: { minionUid: 'sally', baseIndex: 0 } }, FIXED_RANDOM);
        expect(opened.success, opened.error).toBe(true);
        getSimpleChoicePrompt(opened.finalState, `nightmare_before_christmas_${source}_play_modifier`);
        const chosen = respondToPromptOption(opened.finalState, o => o.value?.cardUid === 'garland', '选择花环', '0', FIXED_RANDOM);
        expect(chosen.success, chosen.error).toBe(true);
        const attach = (state: typeof chosen.finalState, cardUid: string) => runCommand(state, {
            type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid, targetBaseIndex: 0, targetMinionUid: 'sally' },
        }, FIXED_RANDOM);
        if (!normalAvailable) expect(attach(chosen.finalState, 'costume').success).toBe(false);
        const result = attach(chosen.finalState, 'garland');
        expect(result.success, result.error).toBe(true);
        const player = result.finalState.core.players['0'];
        expect(result.finalState.core.bases[0].minions[0].attachedActions.map(a => a.uid)).toEqual(['garland']);
        expect(player.hand.map(card => card.uid)).toEqual(['costume']);
        expect(player.discard.some(card => card.uid === 'garland')).toBe(false);
        expect(player.specificExtraActionPlays ?? []).toEqual([]);
        expect(player.actionLimit - player.actionsPlayed).toBe(normalAvailable ? 1 : 0);
        const followup = attach(result.finalState, 'costume');
        expect(followup.success).toBe(normalAvailable);
        if (normalAvailable) {
            const finished = followup.finalState.core.players['0'];
            expect(finished.actionsPlayed).toBe(finished.actionLimit);
            expect(finished.hand).toHaveLength(0);
            expect(finished.extraCardsPlayedThisTurn).toBe(1);
        }
        if (winter) {
            expect(player.deck.filter(card => card.uid === 'winter')).toHaveLength(1);
            expect(player.discard.some(card => card.uid === 'winter')).toBe(false);
        }
    });

    it('乌基布基可不移动，移动到有力量至少 5 的随从的基地后自毁并解除压制', () => {
        const id = 'nightmare_before_christmas_oogie_boogie';
        const core = makeState({
            players: {
                '0': makePlayer('0', { hand: [makeCard('oogie', id, 'action', '0')] }),
                '1': makePlayer('1'),
            },
            bases: [
                makeBase('base_alpha', [makeMinion('host', 'nightmare_before_christmas_sally', '1', 4)]),
                makeBase('base_beta', [makeMinion('strong', 'dino_king_rex', '0', 7)]),
            ],
        });
        const opened = runCommand(makeMatchState(core), {
            type: SU_COMMANDS.PLAY_ACTION, playerId: '0',
            payload: { cardUid: 'oogie', targetBaseIndex: 0, targetMinionUid: 'host' },
        }, FIXED_RANDOM);
        expect(opened.success, opened.error).toBe(true);
        getSimpleChoicePrompt(opened.finalState, `${id}_move_character`);
        const stay = respondToPromptOption(opened.finalState, o => o.value?.skip, '留在原基地', '0', FIXED_RANDOM);
        expect(stay.success, stay.error).toBe(true);
        const stayed = stay.finalState.core;
        expect(stayed.bases[0].minions[0].uid).toBe('host');
        expect(isCardSuppressed(stayed, 'host')).toBe(true);
        expect(getEffectivePower(stayed, stayed.bases[0].minions[0], 0)).toBe(0);

        const move = respondToPromptOption(opened.finalState, o => o.value?.targetBaseIndex === 1, '移动宿主', '0', FIXED_RANDOM);
        expect(move.success, move.error).toBe(true);
        const moved = move.finalState.core;
        const host = moved.bases[1].minions.find(m => m.uid === 'host')!;
        expect(host).toBeDefined();
        expect(host.attachedActions).toEqual([]);
        expect(isCardSuppressed(moved, 'host')).toBe(false);
        expect(getEffectivePower(moved, host, 1)).toBe(4);
        expect(moved.players['0'].discard.filter(card => card.uid === 'oogie')).toHaveLength(1);
    });

    it.each(['princesses_eliza', 'bear_cavalry_bear_necessities_pod'])('%s 限制指定额外行动，但不限制未使用的普通行动', blocker => {
        const eliza = blocker === 'princesses_eliza';
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    hand: [
                        makeCard('extra', 'nightmare_before_christmas_monster_garland', 'action', '0'),
                        makeCard('normal', 'nightmare_before_christmas_sandy_claws_costume', 'action', '0'),
                    ],
                    actionLimit: 2, actionsPlayed: 0, extraCardsPlayedThisTurn: eliza ? 1 : 0,
                    specificExtraActionPlays: [{ cardUid: 'extra', reason: 'nightmare_before_christmas_sally' }],
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase({ defId: 'base_alpha', minions: [
                makeMinion('host', 'nightmare_before_christmas_sally', '0', 4),
                ...(eliza ? [makeMinion('eliza', blocker, '1', 5)] : []),
            ], ongoingActions: eliza ? [] : [{ uid: 'bear', defId: blocker, ownerId: '1', talentUsed: true }] })],
        });
        const action = (cardUid: string) => runCommand(makeMatchState(core), {
            type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid, targetBaseIndex: 0, targetMinionUid: 'host' },
        }, FIXED_RANDOM);
        expect(action('normal').success).toBe(true);
        const blocked = action('extra');
        expect(blocked.success).toBe(false);
        expect(blocked.error).toContain(eliza ? '伊莱莎' : '黑熊口粮');
        expect(blocked.finalState.core.players['0'].hand).toHaveLength(2);
    });
});
