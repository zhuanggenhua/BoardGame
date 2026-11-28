import { makeMinionDestroyedEvent } from '../helpers';
import { beforeEach, describe, expect, it } from 'vitest';

import { initAllAbilities, resetAbilityInit } from '../../abilities';
import { ALL_STARS_CARDS } from '../../data/factions/all_stars';
import { SHEEP_CARDS } from '../../data/factions/sheep';
import { collectTriggers, fireTriggers } from '../../domain/ongoingEffects';
import { getEffectivePower } from '../../domain/ongoingModifiers';
import { maybeResolveReactionQueue } from '../../domain/reactionQueue';
import { SU_COMMANDS, SU_EVENTS } from '../../domain/types';
import { runCommand } from '../testRunner';
import {
    applyEvents,
    expectRegisteredAbilityContract,
    getOptionalSimpleChoicePrompt,
    getPromptOption,
    getPromptOptions,
    getPromptSourceId,
    getSimpleChoicePrompt,
    invokeRegisteredAbilityContract,
    makeBase,
    makeCard,
    makeMatchState,
    makeMinion,
    makePlayer,
    makeState,
    resolveAffectedMinions,
    resolveDestroyedMinions,
    resolveMovedMinions,
    respondToPrompt,
    respondToPromptOption,
    respondToPromptOptions,
    triggerBaseAbilityWithMS,
} from '../helpers';

const FIXED_RANDOM = {
    random: () => 0,
    d: () => 1,
    range: (min: number) => min,
    shuffle: <T>(items: T[]) => [...items],
};

describe('Promo 绵羊与全明星代表性玩法行为', () => {
    beforeEach(() => {
        resetAbilityInit();
        initAllAbilities();
    });

    it('两派系数据里的可执行能力入口均已注册', () => {
        const executableTags = new Set(['onPlay', 'talent', 'special']);
        for (const card of [...SHEEP_CARDS, ...ALL_STARS_CARDS]) {
            for (const tag of card.abilityTags ?? []) {
                if (!executableTags.has(tag)) continue;
                expect(expectRegisteredAbilityContract(card.id, tag as any), `${card.id}::${tag}`).toBeTypeOf('function');
            }
        }
    });

    it('剪羊毛立即抽牌、持续 -2，并在控制者回合开始返回手牌', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    deck: [makeCard('drawn', 'sheep_flock', 'minion', '0')],
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_the_pasture', [
                makeMinion('host', 'sheep_ram', '0', 4, {
                    attachedActions: [{ uid: 'shearing', defId: 'sheep_shearing', ownerId: '0' }],
                }),
            ])],
        });

        const onPlay = invokeRegisteredAbilityContract('sheep_shearing', 'onPlay', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            cardUid: 'shearing',
            defId: 'sheep_shearing',
            baseIndex: 0,
            targetMinionUid: 'host',
            random: FIXED_RANDOM,
            now: 10,
        });
        const afterDraw = applyEvents(core, onPlay.events);
        expect(afterDraw.players['0'].hand.map(card => card.uid)).toEqual(['drawn']);
        expect(getEffectivePower(core, core.bases[0].minions[0], 0)).toBe(2);

        const turnStart = fireTriggers(core, 'onTurnStart', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            random: FIXED_RANDOM,
            now: 11,
        });
        expect(turnStart.events).toEqual(expect.arrayContaining([
            expect.objectContaining({
                type: SU_EVENTS.ONGOING_DETACHED,
                payload: expect.objectContaining({
                    cardUid: 'shearing',
                    destination: 'hand',
                    reason: 'sheep_shearing',
                }),
            }),
        ]));
    });

    it('全明星萌芽回合开始检索牌库时由玩家选择低力量随从，不自动拿第一张', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    deck: [
                        makeCard('first-target', 'all_stars_fan', 'minion', '0'),
                        makeCard('chosen-target', 'all_stars_puck', 'minion', '0'),
                        makeCard('too-large', 'all_stars_king_rex', 'minion', '0'),
                    ],
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_locker_room', [
                makeMinion('sprout', 'all_stars_sprout', '0', 2),
            ])],
        });

        const result = fireTriggers(core, 'onTurnStart', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            random: FIXED_RANDOM,
            now: 12,
        });

        expect(result.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.MINION_DESTROYED,
            payload: expect.objectContaining({ minionUid: 'sprout', reason: 'all_stars_sprout' }),
        }));
        expect(result.events.some(event => event.type === SU_EVENTS.MINION_PLAYED)).toBe(false);
        const prompted = { ...result.matchState!, core: applyEvents(core, result.events) };
        const prompt = getSimpleChoicePrompt(prompted, 'all_stars_sprout_search');
        expect(prompt.autoResolveIfSingle).toBe(false);
        expect(getPromptOptions(prompt).map(option => option.value?.cardUid ?? option.id)).toEqual([
            'skip',
            'first-target',
            'chosen-target',
        ]);

        const resolved = respondToPromptOption(
            prompted,
            option => option.value?.cardUid === 'chosen-target',
            'Sprout chosen deck minion',
            '0',
            FIXED_RANDOM,
        );

        expect(resolved.finalState.core.bases[0].minions.map(minion => minion.uid)).toEqual(['chosen-target']);
        expect(resolved.finalState.core.players['0'].deck.map(card => card.uid)).toEqual(['first-target', 'too-large']);
    });

    it('羊群跟随同基地随从移动，黑色牧羊在新随从进场后离开该基地', () => {
        const flockCore = makeState({
            bases: [
                makeBase('base_the_pasture', [
                    makeMinion('flock', 'sheep_flock', '0', 2),
                    makeMinion('leader', 'sheep_ram', '0', 4),
                ]),
                makeBase('base_stadium'),
            ],
        });
        const moved = resolveMovedMinions(
            makeMatchState(flockCore),
            '0',
            [{ minionUid: 'leader', minionDefId: 'sheep_ram', fromBaseIndex: 0, toBaseIndex: 1 }],
            FIXED_RANDOM,
            20,
        );
        const flockQueued = moved.events.find(event => event.type === SU_EVENTS.TRIGGER_QUEUED) as any;
        expect(flockQueued?.payload?.triggers?.[0]).toMatchObject({ sourceDefId: 'sheep_flock' });
        const resolvedFlock = maybeResolveReactionQueue(
            makeMatchState({ ...flockCore, triggerQueue: flockQueued.payload.triggers } as any),
            FIXED_RANDOM,
            20,
        );
        expect(resolvedFlock?.events ?? []).toEqual(expect.arrayContaining([
            expect.objectContaining({
                type: SU_EVENTS.MINION_MOVED,
                payload: expect.objectContaining({
                    minionUid: 'flock',
                    toBaseIndex: 1,
                    reason: 'sheep_flock',
                }),
            }),
        ]));

        const blackSheepCore = makeState({
            bases: [
                makeBase('base_the_pasture', [
                    makeMinion('black', 'sheep_black_sheep', '0', 4),
                    makeMinion('entrant', 'sheep_flock', '1', 2),
                ]),
                makeBase('base_stadium'),
            ],
        });
        const entered = fireTriggers(blackSheepCore, 'onMinionPlayed', {
            state: blackSheepCore,
            matchState: makeMatchState(blackSheepCore),
            playerId: '1',
            baseIndex: 0,
            triggerMinionUid: 'entrant',
            triggerMinionDefId: 'sheep_flock',
            random: FIXED_RANDOM,
            now: 21,
        });
        expect(entered.events).toEqual([]);
        const blackSheepPrompt = getSimpleChoicePrompt(entered.matchState!, 'sheep_black_sheep');
        expect(blackSheepPrompt.autoResolveIfSingle).toBe(false);
        const resolvedBlackSheep = respondToPromptOption(
            entered.matchState!,
            option => option.value?.baseIndex === 1,
            'move Black Sheep to selected base',
            '0',
            FIXED_RANDOM,
        );
        expect(resolvedBlackSheep.events).toEqual(expect.arrayContaining([
            expect.objectContaining({
                type: SU_EVENTS.MINION_MOVED,
                payload: expect.objectContaining({
                    minionUid: 'black',
                    toBaseIndex: 1,
                    reason: 'sheep_black_sheep',
                }),
            }),
        ]));
    });

    it('羊皮狼响应同基地随从移走时，会移动宿主并把附着行动弃置', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0'),
                '1': makePlayer('1'),
            },
            bases: [
                makeBase('base_the_pasture', [
                    makeMinion('host', 'spider_verse_ghost_spider', '0', 4, {
                        attachedActions: [
                            { uid: 'clothing', defId: 'sheep_in_sheeps_clothing', ownerId: '0' },
                        ],
                    }),
                    makeMinion('moved-away', 'sheep_black_sheep', '1', 4),
                ]),
                makeBase('base_stadium'),
            ],
        });

        const moved = resolveMovedMinions(
            makeMatchState(core),
            '1',
            [{ minionUid: 'moved-away', minionDefId: 'sheep_black_sheep', fromBaseIndex: 0, toBaseIndex: 1 }],
            FIXED_RANDOM,
            22,
        );
        const queued = moved.events.find(event => event.type === SU_EVENTS.TRIGGER_QUEUED) as any;
        expect(queued?.payload?.triggers?.[0]).toMatchObject({
            sourceDefId: 'sheep_in_sheeps_clothing',
        });
        const movedCore = {
            ...core,
            bases: [
                makeBase('base_the_pasture', [
                    makeMinion('host', 'spider_verse_ghost_spider', '0', 4, {
                        attachedActions: [
                            { uid: 'clothing', defId: 'sheep_in_sheeps_clothing', ownerId: '0' },
                        ],
                    }),
                ]),
                makeBase('base_stadium', [
                    makeMinion('moved-away', 'sheep_black_sheep', '1', 4),
                ]),
            ],
        };

        const prompted = maybeResolveReactionQueue(
            makeMatchState({
                ...movedCore,
                triggerQueue: queued.payload.triggers,
            } as any),
            FIXED_RANDOM,
            22,
        );
        const resolved = respondToPromptOption(
            prompted!.state,
            option => option.value?.triggerId === queued.payload.triggers[0].id,
            'trigger In Sheep\'s Clothing',
            '1',
            FIXED_RANDOM,
        );

        expect(resolved.events).toEqual(expect.arrayContaining([
            expect.objectContaining({
                type: SU_EVENTS.MINION_MOVED,
                payload: expect.objectContaining({
                    minionUid: 'host',
                    fromBaseIndex: 0,
                    toBaseIndex: 1,
                    reason: 'sheep_in_sheeps_clothing',
                }),
            }),
            expect.objectContaining({
                type: SU_EVENTS.ONGOING_DETACHED,
                payload: expect.objectContaining({
                    cardUid: 'clothing',
                    defId: 'sheep_in_sheeps_clothing',
                    destination: 'discard',
                }),
            }),
        ]));
        expect(resolved.finalState.core.bases[0].minions.map(minion => minion.uid)).toEqual([]);
        expect(resolved.finalState.core.bases[1].minions.map(minion => minion.uid)).toEqual(['moved-away', 'host']);
        expect(resolved.finalState.core.players['0'].discard.map(card => card.uid)).toContain('clothing');
    });

    it('少尉可把对手行动对同基地己方另一个随从的影响改到自己身上', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0'),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_the_pasture', [
                makeMinion('ensign', 'all_stars_ensign', '0', 2),
                makeMinion('ally', 'sheep_flock', '0', 2),
            ])],
        });
        const destroyedByOpponentAction = makeMinionDestroyedEvent({minionUid: 'ally',
                minionDefId: 'sheep_flock',
                fromBaseIndex: 0,
                ownerId: '0',
                controllerId: '0',
                destroyerId: '1',
                sourcePlayerId: '1',
                sourceDefId: 'all_stars_square_deal',
                sourceKind: 'action',
                reason: 'test_opponent_action', timestamp: 31 }) as any;

        const prompted = resolveAffectedMinions(
            makeMatchState(core),
            '1',
            [destroyedByOpponentAction],
            FIXED_RANDOM,
            31,
        );
        expect(prompted.events).toEqual([]);
        expect(getPromptSourceId(getSimpleChoicePrompt(prompted.matchState!))).toBe('all_stars_ensign');

        const redirected = respondToPromptOption(
            prompted.matchState!,
            option => option.value?.redirect === true,
            'redirect opponent action to Ensign',
            '0',
            FIXED_RANDOM,
        );

        expect(redirected.finalState.core.bases[0].minions.map(minion => minion.uid)).toEqual(['ally']);
        expect(redirected.finalState.core.players['0'].discard.map(card => card.uid)).toEqual(['ensign']);
    });

    it('少尉跳过改向后原始影响只结算一次', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0'),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_the_pasture', [
                makeMinion('ensign', 'all_stars_ensign', '0', 2),
                makeMinion('ally', 'sheep_flock', '0', 2),
            ])],
        });
        const returnedByOpponentAction = {
            type: SU_EVENTS.MINION_RETURNED,
            payload: {
                minionUid: 'ally',
                minionDefId: 'sheep_flock',
                fromBaseIndex: 0,
                toPlayerId: '0',
                sourcePlayerId: '1',
                sourceDefId: 'all_stars_square_deal',
                sourceKind: 'action',
                reason: 'test_opponent_action',
            },
            timestamp: 32,
        } as any;

        const prompted = resolveAffectedMinions(
            makeMatchState(core),
            '1',
            [returnedByOpponentAction],
            FIXED_RANDOM,
            32,
        );
        const skipped = respondToPromptOption(
            prompted.matchState!,
            option => option.value?.skip === true,
            'skip Ensign redirect',
            '0',
            FIXED_RANDOM,
        );

        expect(skipped.finalState.core.bases[0].minions.map(minion => minion.uid)).toEqual(['ensign']);
        expect(skipped.finalState.core.players['0'].hand.map(card => card.uid)).toEqual(['ally']);
    });

    it('少尉不响应己方行动或非行动来源', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0'),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_the_pasture', [
                makeMinion('ensign', 'all_stars_ensign', '0', 2),
                makeMinion('ally', 'sheep_flock', '0', 2),
            ])],
        });
        const ownActionDestroy = makeMinionDestroyedEvent({minionUid: 'ally',
                minionDefId: 'sheep_flock',
                fromBaseIndex: 0,
                ownerId: '0',
                controllerId: '0',
                destroyerId: '0',
                sourcePlayerId: '0',
                sourceDefId: 'all_stars_square_deal',
                sourceKind: 'action',
                reason: 'test_own_action', timestamp: 33 }) as any;
        const nonActionDestroy = {
            ...ownActionDestroy,
            payload: {
                ...ownActionDestroy.payload,
                destroyerId: '1',
                sourcePlayerId: '1',
                sourceDefId: 'all_stars_imperial_dragon',
                sourceKind: 'nonAction',
                reason: 'test_non_action',
            },
            timestamp: 34,
        } as any;

        const ownAction = resolveAffectedMinions(makeMatchState(core), '0', [ownActionDestroy], FIXED_RANDOM, 33);
        const nonAction = resolveAffectedMinions(makeMatchState(core), '1', [nonActionDestroy], FIXED_RANDOM, 34);

        expect(ownAction.events).toEqual([ownActionDestroy]);
        expect(nonAction.events).toEqual([nonActionDestroy]);
        expect(getOptionalSimpleChoicePrompt(ownAction.matchState!)).toBeUndefined();
        expect(getOptionalSimpleChoicePrompt(nonAction.matchState!)).toBeUndefined();
    });
    it('母羊 Shall Pass 移动己方随从、抽牌并授予额外行动', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    deck: [makeCard('drawn', 'sheep_flock', 'minion', '0')],
                }),
                '1': makePlayer('1'),
            },
            bases: [
                makeBase('base_the_pasture', [
                    makeMinion('ally', 'sheep_flock', '0', 2),
                ]),
                makeBase('base_stadium'),
            ],
        });
        const result = invokeRegisteredAbilityContract('sheep_ewe_shall_pass', 'onPlay', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            cardUid: 'ewe',
            defId: 'sheep_ewe_shall_pass',
            baseIndex: 0,
            random: FIXED_RANDOM,
            now: 30,
        });
        const resolved = respondToPromptOption(
            result.matchState!,
            option => option.value?.minionUid === 'ally',
            'move sheep ally',
            '0',
            FIXED_RANDOM,
        );

        expect(resolved.finalState.core.bases[0].minions.map(minion => minion.uid)).toEqual([]);
        expect(resolved.finalState.core.bases[1].minions.map(minion => minion.uid)).toEqual(['ally']);
        expect(resolved.finalState.core.players['0'].hand.map(card => card.uid)).toEqual(['drawn']);
        expect(resolved.events).toEqual(expect.arrayContaining([
            expect.objectContaining({
                type: SU_EVENTS.LIMIT_MODIFIED,
                payload: expect.objectContaining({ reason: 'sheep_ewe_shall_pass' }),
            }),
        ]));
    });

    it('母羊 Shall Pass 有多个其它基地时必须按玩家选择的目的地移动', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    deck: [makeCard('drawn', 'sheep_flock', 'minion', '0')],
                }),
                '1': makePlayer('1'),
            },
            bases: [
                makeBase('base_the_pasture', [
                    makeMinion('ally', 'sheep_flock', '0', 2),
                ]),
                makeBase('base_stadium'),
                makeBase('base_alpha'),
            ],
        });
        const result = invokeRegisteredAbilityContract('sheep_ewe_shall_pass', 'onPlay', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            cardUid: 'ewe',
            defId: 'sheep_ewe_shall_pass',
            baseIndex: 0,
            random: FIXED_RANDOM,
            now: 31,
        });
        const prompt = getSimpleChoicePrompt(result.matchState!, 'sheep_ewe_shall_pass');
        expect(prompt.autoResolveIfSingle).toBe(false);
        expect(getPromptOptions(prompt).filter(option => option.value?.minionUid === 'ally')
            .map(option => option.value?.toBaseIndex)).toEqual([1, 2]);

        const resolved = respondToPromptOption(
            result.matchState!,
            option => option.value?.minionUid === 'ally' && option.value?.toBaseIndex === 2,
            'move sheep ally to third base',
            '0',
            FIXED_RANDOM,
        );

        expect(resolved.finalState.core.bases[0].minions.map(minion => minion.uid)).toEqual([]);
        expect(resolved.finalState.core.bases[1].minions.map(minion => minion.uid)).toEqual([]);
        expect(resolved.finalState.core.bases[2].minions.map(minion => minion.uid)).toEqual(['ally']);
    });

    it('公羊移动到新基地后可把力量 2 或以下随从返回手牌', () => {
        const core = makeState({
            bases: [
                makeBase('base_the_pasture', [
                    makeMinion('ram', 'sheep_ram', '0', 4),
                ]),
                makeBase('base_stadium', [
                    makeMinion('small', 'all_stars_fan', '1', 2),
                ]),
            ],
        });
        const talent = invokeRegisteredAbilityContract('sheep_ram', 'talent', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            cardUid: 'ram',
            defId: 'sheep_ram',
            baseIndex: 0,
            random: FIXED_RANDOM,
            now: 40,
        });
        const resolved = respondToPromptOption(
            talent.matchState!,
            option => option.value?.baseIndex === 1,
            'move Ram to occupied base',
            '0',
            FIXED_RANDOM,
        );

        expect(resolved.finalState.core.bases[0].minions.map(minion => minion.uid)).toEqual([]);
        expect(resolved.finalState.core.bases[1].minions.map(minion => minion.uid)).toEqual(['ram']);
        expect(resolved.finalState.core.players['1'].hand.map(card => card.uid)).toEqual(['small']);
    });

    it('满月只强化该基地己方随从，公正待遇按最低对手手牌差抽牌', () => {
        const fullMoonCore = makeState({
            bases: [makeBase({
                defId: 'base_stadium',
                ongoingActions: [{ uid: 'full-moon', defId: 'all_stars_full_moon', ownerId: '0' }],
                minions: [
                    makeMinion('own', 'all_stars_puck', '0', 3),
                    makeMinion('enemy', 'sheep_flock', '1', 2),
                ],
            })],
        });
        expect(getEffectivePower(fullMoonCore, fullMoonCore.bases[0].minions[0], 0)).toBe(4);
        expect(getEffectivePower(fullMoonCore, fullMoonCore.bases[0].minions[1], 0)).toBe(2);

        const squareDealCore = makeState({
            players: {
                '0': makePlayer('0', {
                    hand: [makeCard('h', 'all_stars_king_rex', 'minion', '0')],
                    deck: [
                        makeCard('d1', 'all_stars_puck', 'minion', '0'),
                        makeCard('d2', 'all_stars_fan', 'minion', '0'),
                        makeCard('d3', 'all_stars_king_rex', 'minion', '0'),
                    ],
                }),
                '1': makePlayer('1', {
                    hand: [
                        makeCard('o1', 'sheep_flock', 'minion', '1'),
                        makeCard('o2', 'sheep_ram', 'minion', '1'),
                        makeCard('o3', 'sheep_black_sheep', 'minion', '1'),
                    ],
                }),
            },
        });
        const squareDeal = invokeRegisteredAbilityContract('all_stars_square_deal', 'onPlay', {
            state: squareDealCore,
            matchState: makeMatchState(squareDealCore),
            playerId: '0',
            cardUid: 'square',
            defId: 'all_stars_square_deal',
            random: FIXED_RANDOM,
            now: 50,
        });
        const afterDraw = applyEvents(squareDealCore, squareDeal.events);
        expect(afterDraw.players['0'].hand.map(card => card.uid)).toEqual(['h', 'd1', 'd2', 'd3']);
    });

    it('开始召唤从弃牌堆选择随从置于牌库顶，不自动拿第一张', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    deck: [makeCard('deck-tail', 'all_stars_square_deal', 'action', '0')],
                    discard: [
                        makeCard('first-discard', 'all_stars_fan', 'minion', '0'),
                        makeCard('chosen-discard', 'all_stars_puck', 'minion', '0'),
                    ],
                }),
                '1': makePlayer('1'),
            },
        });
        const result = invokeRegisteredAbilityContract('all_stars_begin_the_summoning', 'onPlay', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            cardUid: 'begin',
            defId: 'all_stars_begin_the_summoning',
            random: FIXED_RANDOM,
            now: 55,
        });

        const prompt = getSimpleChoicePrompt(result.matchState!, 'all_stars_begin_the_summoning');
        expect(prompt.autoResolveIfSingle).toBe(false);
        expect(getPromptOptions(prompt).map(option => option.value?.cardUid)).toEqual(['first-discard', 'chosen-discard']);
        expect(result.events.some(event => event.type === SU_EVENTS.CARD_TO_DECK_TOP)).toBe(false);

        const resolved = respondToPromptOption(
            result.matchState!,
            option => option.value?.cardUid === 'chosen-discard',
            '开始召唤选择第二张弃牌堆随从',
            '0',
            FIXED_RANDOM,
        );

        expect(resolved.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.CARD_TO_DECK_TOP,
            payload: expect.objectContaining({ cardUid: 'chosen-discard' }),
        }));
        expect(resolved.finalState.core.players['0'].deck[0]?.uid).toBe('chosen-discard');
    });

    it('令人惊叹从弃牌堆选择行动作为额外行动打出，不自动拿第一张', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    discard: [
                        makeCard('first-action', 'all_stars_square_deal', 'action', '0'),
                        makeCard('chosen-action', 'all_stars_seeing_stars', 'action', '0'),
                    ],
                }),
                '1': makePlayer('1'),
            },
        });
        const result = invokeRegisteredAbilityContract('all_stars_its_astounding', 'onPlay', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            cardUid: 'astounding',
            defId: 'all_stars_its_astounding',
            random: FIXED_RANDOM,
            now: 56,
        });

        const prompt = getSimpleChoicePrompt(result.matchState!, 'time_travelers_its_astounding_choose');
        expect(prompt.autoResolveIfSingle).toBe(false);
        expect(getPromptOptions(prompt).map(option => option.value?.cardUid)).toEqual(['first-action', 'chosen-action']);
        expect(result.events).toEqual([]);

        const resolved = respondToPromptOption(
            result.matchState!,
            option => option.value?.cardUid === 'chosen-action',
            '令人惊叹选择第二张弃牌堆行动',
            '0',
            FIXED_RANDOM,
        );

        expect(resolved.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.ACTION_PLAYED,
            payload: expect.objectContaining({ cardUid: 'chosen-action', isExtraAction: true, fromDiscard: true }),
        }));
    });

    it('令人惊叹从弃牌堆打出怪兽冲击时，实际获得两个额外行动', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', { hand: [makeCard('astounding', 'all_stars_its_astounding', 'action', '0')], discard: [makeCard('conflict', 'world_champs_kaiju_conflict', 'action', '0')] }),
                '1': makePlayer('1'),
            },
        });
        const played = runCommand(makeMatchState(core), { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'astounding' }, timestamp: 1 } as any);
        expect(played.success).toBe(true);
        const prompt = getSimpleChoicePrompt(played.finalState);
        const option = getPromptOption(prompt, item => item.value?.cardUid === 'conflict', '怪兽冲击弃牌选项');
        const resolved = respondToPrompt(played.finalState, option.id, '0', FIXED_RANDOM);
        expect(resolved.success).toBe(true);
        expect(resolved.finalState.core.players['0'].actionLimit - resolved.finalState.core.players['0'].actionsPlayed).toBe(2);
    });

    it('令人惊叹打出需指定随从的持续行动时选择宿主并实际附着', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', { hand: [makeCard('astounding', 'all_stars_its_astounding', 'action', '0')], discard: [makeCard('evo', 'cyborg_apes_cyberevolution', 'action', '0')] }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_the_vats', [makeMinion('host', 'time_travelers_jumper', '0', 2)])],
        });
        const played = runCommand(makeMatchState(core), { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'astounding' }, timestamp: 1 } as any);
        const chooseCard = getSimpleChoicePrompt(played.finalState);
        const cardOption = getPromptOption(chooseCard, item => item.value?.cardUid === 'evo', '进化行动牌选项');
        const selected = respondToPrompt(played.finalState, cardOption.id, '0', FIXED_RANDOM);
        const chooseTarget = getSimpleChoicePrompt(selected.finalState);
        expect(getPromptSourceId(chooseTarget)).toBe('time_travelers_its_astounding_target');
        const targetOption = getPromptOption(chooseTarget, item => item.value?.targetMinionUid === 'host', '宿主随从选项');
        const resolved = respondToPrompt(selected.finalState, targetOption.id, '0', FIXED_RANDOM);
        expect(resolved.success).toBe(true);
        expect(resolved.finalState.core.bases[0].minions[0].attachedActions.map(action => action.uid)).toContain('evo');
    });

    it('令人惊叹可从弃牌堆将融合牌作为行动打出并执行行动效果', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', { hand: [makeCard('astounding', 'all_stars_its_astounding', 'action', '0')], discard: [{ uid: 'fusion', defId: 'geckos_kc_smith', type: 'fusion', owner: '0' }] }),
                '1': makePlayer('1'),
            },
        });
        const played = runCommand(makeMatchState(core), { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'astounding' }, timestamp: 1 } as any);
        const prompt = getSimpleChoicePrompt(played.finalState);
        const option = getPromptOption(prompt, item => item.value?.cardUid === 'fusion', '融合行动牌选项');
        const resolved = respondToPrompt(played.finalState, option.id, '0', FIXED_RANDOM);
        expect(resolved.success).toBe(true);
        expect(resolved.finalState.core.players['0'].minionLimit).toBe(2);
    });

    it('克苏鲁仆从消灭自身后由玩家选择弃牌堆行动置顶，不自动拿第一张', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    deck: [makeCard('deck-tail', 'all_stars_fan', 'minion', '0')],
                    discard: [
                        makeCard('first-action', 'all_stars_square_deal', 'action', '0'),
                        makeCard('chosen-action', 'all_stars_seeing_stars', 'action', '0'),
                    ],
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_locker_room', [
                makeMinion('servitor', 'all_stars_servitor_of_cthulhu', '0', 2),
            ])],
        });
        const result = invokeRegisteredAbilityContract('all_stars_servitor_of_cthulhu', 'talent', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            cardUid: 'servitor',
            defId: 'all_stars_servitor_of_cthulhu',
            random: FIXED_RANDOM,
            now: 57,
        });

        expect(result.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.MINION_DESTROYED,
            payload: expect.objectContaining({ minionUid: 'servitor', reason: 'all_stars_servitor_of_cthulhu' }),
        }));
        expect(result.events.some(event => event.type === SU_EVENTS.CARD_TO_DECK_TOP)).toBe(false);

        const prompt = getSimpleChoicePrompt(result.matchState!, 'all_stars_servitor_of_cthulhu');
        expect(prompt.autoResolveIfSingle).toBe(false);
        expect(getPromptOptions(prompt).map(option => option.value?.cardUid)).toEqual(['first-action', 'chosen-action']);

        const resolved = respondToPromptOption(
            result.matchState!,
            option => option.value?.cardUid === 'chosen-action',
            '克苏鲁仆从选择第二张弃牌堆行动',
            '0',
            FIXED_RANDOM,
        );

        expect(resolved.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.CARD_TO_DECK_TOP,
            payload: expect.objectContaining({ cardUid: 'chosen-action', reason: 'all_stars_servitor_of_cthulhu' }),
        }));
        expect(resolved.finalState.core.players['0'].deck[0]?.uid).toBe('chosen-action');
    });

    it('友情的力量移动己方随从，并把本行动从弃牌堆回手', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    discard: [makeCard('friendship', 'all_stars_friendship_power', 'action', '0')],
                }),
                '1': makePlayer('1'),
            },
            bases: [
                makeBase('base_locker_room', [
                    makeMinion('mover', 'all_stars_puck', '0', 3),
                ]),
                makeBase('base_stadium', [
                    makeMinion('anchor', 'all_stars_fan', '0', 2),
                ]),
            ],
        });
        const result = invokeRegisteredAbilityContract('all_stars_friendship_power', 'onPlay', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            cardUid: 'friendship',
            defId: 'all_stars_friendship_power',
            random: FIXED_RANDOM,
            now: 60,
        });
        const resolved = respondToPromptOption(
            result.matchState!,
            option => option.value?.minionUid === 'mover',
            'move with Friendship Power',
            '0',
            FIXED_RANDOM,
        );

        expect(resolved.finalState.core.bases[0].minions.map(minion => minion.uid)).toEqual([]);
        expect(resolved.finalState.core.bases[1].minions.map(minion => minion.uid)).toEqual(['anchor', 'mover']);
        expect(resolved.finalState.core.players['0'].hand.map(card => card.uid)).toEqual(['friendship']);
    });

    it('令人惊叹从弃牌堆打出的行动先等待反制', () => {
        const state = makeMatchState(makeState({ players: {
            '0': makePlayer('0', { hand: [makeCard('astounding', 'all_stars_its_astounding', 'action', '0')],
                discard: [makeCard('square', 'all_stars_square_deal', 'action', '0')],
                deck: [makeCard('drawn', 'all_stars_fan', 'minion', '0')] }),
            '1': makePlayer('1', { hand: [makeCard('counter', 'geeks_force_of_wil', 'action', '1')] }),
        } }));
        const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'astounding' } }, FIXED_RANDOM);
        const passed = respondToPromptOption(played.finalState, option => option.value?.pass === true, '让过外层反制', '1');
        const selected = respondToPromptOption(passed.finalState, option => option.value?.cardUid === 'square', '选择弃牌堆行动', '0');
        expect(selected.success, selected.error).toBe(true);
        expect(selected.finalState.core.players['0'].hand.some(card => card.uid === 'drawn')).toBe(false);
        expect(selected.finalState.core.resolvingActions?.some(entry => entry.card.uid === 'square')).toBe(true);
        const countered = respondToPromptOption(JSON.parse(JSON.stringify(selected.finalState)), option => option.value?.cardUid === 'counter', '反制额外行动', '1');
        expect(countered.success, countered.error).toBe(true);
        expect(countered.finalState.core.players['0'].discard.filter(card => card.uid === 'square')).toHaveLength(1);
    });

    it('全明星非无穷循环的额外行动必须先等待反制', () => {
        const state = makeMatchState(makeState({ players: {
            '0': makePlayer('0', { hand: [makeCard('loop', 'all_stars_non_infinite_loop', 'action', '0'),
                makeCard('square', 'all_stars_square_deal', 'action', '0')],
                deck: [makeCard('drawn', 'all_stars_fan', 'minion', '0')] }),
            '1': makePlayer('1', { hand: [makeCard('counter', 'geeks_force_of_wil', 'action', '1')] }),
        } }));
        const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'loop' } }, FIXED_RANDOM);
        const passed = respondToPromptOption(played.finalState, option => option.value?.pass === true, '让过外层反制', '1');
        const selected = respondToPromptOption(passed.finalState, option => option.value?.cardUid === 'square', '选择额外行动', '0');
        expect(selected.success, selected.error).toBe(true);
        expect(selected.finalState.core.players['0'].hand.some(card => card.uid === 'drawn')).toBe(false);
        expect(selected.finalState.core.resolvingActions?.some(entry => entry.card.uid === 'square')).toBe(true);
        const countered = respondToPromptOption(JSON.parse(JSON.stringify(selected.finalState)), option => option.value?.cardUid === 'counter', '反制额外行动', '1');
        expect(countered.success, countered.error).toBe(true);
        expect(countered.finalState.core.players['0'].discard.some(card => card.uid === 'square')).toBe(true);
        expect(countered.finalState.core.players['0'].hand.some(card => card.uid === 'drawn')).toBe(false);
    });

    it('全明星非无穷循环的内层反制被让过后，先完成行动选择再出现回手选择', () => {
        const state = makeMatchState(makeState({ players: {
            '0': makePlayer('0', { hand: [makeCard('loop', 'all_stars_non_infinite_loop', 'action', '0'),
                makeCard('banned', 'geeks_banned_list', 'action', '0')] }),
            '1': makePlayer('1', { hand: [makeCard('counter', 'geeks_force_of_wil', 'action', '1'),
                makeCard('target', 'wizard_summon', 'action', '1')] }),
        } }));
        const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'loop' } }, FIXED_RANDOM);
        const passedParent = respondToPromptOption(played.finalState, option => option.value?.pass === true, '让过外层反制', '1');
        const selected = respondToPromptOption(passedParent.finalState, option => option.value?.cardUid === 'banned', '选择额外行动', '0');
        const passedChild = respondToPromptOption(JSON.parse(JSON.stringify(selected.finalState)), option => option.value?.pass === true, '让过内层反制', '1');
        expect(passedChild.success, passedChild.error).toBe(true);
        expect(getPromptSourceId(getSimpleChoicePrompt(passedChild.finalState))).toBe('geeks_banned_list');
        expect(passedChild.finalState.core.resolvingActions?.some(entry => entry.card.uid === 'banned')).toBe(true);
    });

    it('非无穷循环选择手牌行动作为额外行动打出，并开启回手选择', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    hand: [makeCard('square', 'all_stars_square_deal', 'action', '0')],
                    deck: [makeCard('drawn', 'all_stars_fan', 'minion', '0')],
                    discard: [makeCard('loop', 'all_stars_non_infinite_loop', 'action', '0')],
                }),
                '1': makePlayer('1'),
            },
        });
        const result = invokeRegisteredAbilityContract('all_stars_non_infinite_loop', 'onPlay', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            cardUid: 'loop',
            defId: 'all_stars_non_infinite_loop',
            random: FIXED_RANDOM,
            now: 70,
        });
        const played = respondToPromptOption(
            result.matchState!,
            option => option.value?.cardUid === 'square',
            'play Square Deal through Non-Infinite Loop',
            '0',
            FIXED_RANDOM,
        );

        expect(played.finalState.core.players['0'].hand.map(card => card.uid)).toEqual(['drawn']);
        expect(played.finalState.core.resolvingActions?.some(entry => entry.card.uid === 'square')).toBe(true);
        expect(getPromptSourceId(getSimpleChoicePrompt(played.finalState))).toBe('geeks_non_infinite_loop_return');

        const returned = respondToPromptOption(
            played.finalState,
            option => option.value?.returnToHand === true,
            'return replayed action to hand',
            '0',
            FIXED_RANDOM,
        );
        expect(returned.finalState.core.players['0'].hand.map(card => card.uid)).toEqual(expect.arrayContaining(['drawn', 'square']));
    });

    it('基因工程生命体可指定牌库中的非 G.E.L.F. 小随从并把自己洗回牌库', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    deck: [
                        makeCard('fan-card', 'all_stars_fan', 'minion', '0'),
                        makeCard('rex-card', 'all_stars_king_rex', 'minion', '0'),
                    ],
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_stadium', [
                makeMinion('gelf-live', 'all_stars_gelf', '0', 4),
            ])],
        });
        const result = invokeRegisteredAbilityContract('all_stars_gelf', 'talent', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            cardUid: 'gelf-live',
            defId: 'all_stars_gelf',
            baseIndex: 0,
            random: FIXED_RANDOM,
            now: 72,
        });
        const resolved = respondToPromptOption(
            result.matchState!,
            option => option.value?.cardUid === 'fan-card',
            'choose Fan for G.E.L.F.',
            '0',
            FIXED_RANDOM,
        );

        expect(resolved.finalState.core.bases[0].minions.map(minion => minion.uid)).toEqual(['fan-card']);
        expect(resolved.finalState.core.players['0'].deck.map(card => card.uid)).toEqual(['rex-card', 'gelf-live']);
    });

    it('是不是要跟着打出传送门时，先完成选牌再执行自身抽牌', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', { hand: [makeCard('follow', 'sheep_to_follow_or_not', 'action', '0')],
                    deck: [makeCard('top', 'wizard_neophyte', 'minion', '0'), makeCard('next', 'wizard_mystic_studies', 'action', '0')] }),
                '1': makePlayer('1', { discard: [makeCard('portal', 'wizard_portal', 'action', '1')] }),
            }, bases: [makeBase('base_stadium')],
        });
        const played = runCommand(makeMatchState(core), {
            type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'follow' },
        }, FIXED_RANDOM);
        expect(played.success, played.error).toBe(true);
        const revealed = respondToPromptOption(played.finalState, option => option.value?.playerId === '1', '选择弃牌拥有者', '0', FIXED_RANDOM);
        const borrowed = respondToPromptOption(revealed.finalState, option => option.value?.mode === 'play', '打出传送门', '0', FIXED_RANDOM);
        expect(borrowed.success, borrowed.error).toBe(true);
        expect(getSimpleChoicePrompt(borrowed.finalState, 'wizard_portal_pick')).toBeDefined();
        expect(borrowed.finalState.core.players['0'].deck.map(card => card.uid)).toEqual(['top', 'next']);
        expect(borrowed.finalState.core.players['0'].hand).toHaveLength(0);
        const option = getPromptOptions(getSimpleChoicePrompt(borrowed.finalState, 'wizard_portal_pick'))
            .find(item => item.value?.cardUid === 'top');
        expect(option).toBeTruthy();
        const picked = respondToPromptOptions(borrowed.finalState, [option.id], '0', FIXED_RANDOM);
        expect(picked.success, picked.error).toBe(true);
        expect(picked.finalState.core.players['0'].hand.map(card => card.uid)).toEqual(['top', 'next']);
    });

    it('是不是要跟着先随机展示弃牌堆行动，再由玩家选择打出或返回并抽牌', () => {
        const playCore = makeState({
            players: {
                '0': makePlayer('0', {
                    deck: [
                        makeCard('draw-a', 'all_stars_fan', 'minion', '0'),
                        makeCard('draw-b', 'all_stars_puck', 'minion', '0'),
                    ],
                }),
                '1': makePlayer('1', {
                    discard: [makeCard('borrowed-square', 'all_stars_square_deal', 'action', '1')],
                }),
            },
        });
        const choosePlayer = invokeRegisteredAbilityContract('sheep_to_follow_or_not', 'onPlay', {
            state: playCore,
            matchState: makeMatchState(playCore),
            playerId: '0',
            cardUid: 'follow',
            defId: 'sheep_to_follow_or_not',
            random: FIXED_RANDOM,
            now: 73,
        });
        const revealed = respondToPromptOption(
            choosePlayer.matchState!,
            option => option.value?.playerId === '1',
            'choose discard owner',
            '0',
            FIXED_RANDOM,
        );
        expect(getPromptSourceId(getSimpleChoicePrompt(revealed.finalState))).toBe('sheep_to_follow_or_not_resolve');
        const played = respondToPromptOption(
            revealed.finalState,
            option => option.value?.mode === 'play',
            'play revealed action',
            '0',
            FIXED_RANDOM,
        );
        expect(played.finalState.core.players['0'].hand.map(card => card.uid)).toEqual(['draw-a', 'draw-b']);
        expect(played.finalState.core.players['1'].discard.map(card => card.uid)).toContain('borrowed-square');

        const returnCore = makeState({
            players: {
                '0': makePlayer('0', { deck: [makeCard('draw-only', 'all_stars_fan', 'minion', '0')] }),
                '1': makePlayer('1', { discard: [makeCard('kept-square', 'all_stars_square_deal', 'action', '1')] }),
            },
        });
        const returnChoose = invokeRegisteredAbilityContract('sheep_to_follow_or_not', 'onPlay', {
            state: returnCore,
            matchState: makeMatchState(returnCore),
            playerId: '0',
            cardUid: 'follow-return',
            defId: 'sheep_to_follow_or_not',
            random: FIXED_RANDOM,
            now: 74,
        });
        const returnRevealed = respondToPromptOption(returnChoose.matchState!, option => option.value?.playerId === '1', 'choose return owner', '0', FIXED_RANDOM);
        const returned = respondToPromptOption(returnRevealed.finalState, option => option.value?.mode === 'return', 'return revealed action', '0', FIXED_RANDOM);
        expect(returned.finalState.core.players['0'].hand.map(card => card.uid)).toEqual(['draw-only']);
        expect(returned.finalState.core.players['1'].discard.map(card => card.uid)).toEqual(['kept-square']);
    });

    it('你好，多莉！可在对手打出行动后作为可选反应打出，并复制该行动能力', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    hand: [makeCard('hello', 'sheep_hello_dolly', 'action', '0')],
                    deck: [
                        makeCard('copy-draw-a', 'all_stars_fan', 'minion', '0'),
                        makeCard('copy-draw-b', 'all_stars_puck', 'minion', '0'),
                        makeCard('copy-draw-c', 'sheep_flock', 'minion', '0'),
                    ],
                }),
                '1': makePlayer('1', {
                    hand: [
                        makeCard('opp-a', 'sheep_flock', 'minion', '1'),
                        makeCard('opp-b', 'sheep_ram', 'minion', '1'),
                    ],
                    discard: [makeCard('square-played', 'all_stars_square_deal', 'action', '1')],
                }),
            },
        });
        const triggerQueued = collectTriggers(core, 'onActionPlayed', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '1',
            triggerCardUid: 'square-played',
            triggerCardDefId: 'all_stars_square_deal',
            triggerCardOwnerId: '1',
            random: FIXED_RANDOM,
            now: 74,
        });
        expect(triggerQueued?.payload?.triggers?.[0]).toMatchObject({
            sourceDefId: 'sheep_hello_dolly',
            ownerPlayerId: '0',
            eventPlayerId: '1',
        });

        const prompted = maybeResolveReactionQueue(
            makeMatchState({
                ...core,
                triggerQueue: triggerQueued!.payload.triggers,
            } as any),
            FIXED_RANDOM,
            74,
        );
        const copied = respondToPromptOption(
            prompted!.state,
            option => option.value?.triggerId === triggerQueued!.payload.triggers[0].id,
            'play Hello, Dolly! reaction',
            '0',
            FIXED_RANDOM,
        );

        expect(copied.finalState.core.players['0'].discard.map(card => card.uid)).toContain('hello');
        expect(copied.finalState.core.players['0'].hand.map(card => card.uid)).toEqual([
            'copy-draw-a',
            'copy-draw-b',
            'copy-draw-c',
        ]);
        expect(copied.events).toEqual(expect.arrayContaining([
            expect.objectContaining({
                type: SU_EVENTS.ACTION_PLAYED,
                payload: expect.objectContaining({
                    playerId: '0',
                    cardUid: 'hello',
                    defId: 'sheep_hello_dolly',
                    isExtraAction: true,
                }),
            }),
        ]));
    });

    it('木材换羊转牌被盒中南瓜灯改投弃牌时，不会再打出或复制该牌', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', { hand: [makeCard('wood', 'sheep_wood_for_sheep', 'action', '0'), makeCard('gift', 'sheep_flock', 'minion', '0')] }),
                '1': makePlayer('1', { hand: [makeCard('moon', 'all_stars_full_moon_pod', 'action', '1')] }),
            },
            bases: [makeBase('base_stadium', [makeMinion('host', 'nightmare_before_christmas_sally', '0', 3, {
                attachedActions: [{ uid: 'jack', defId: 'nightmare_before_christmas_jack_o_lantern_in_the_box', ownerId: '1' }],
            })])],
        });
        const played = runCommand(makeMatchState(core), {
            type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'wood' },
        }, FIXED_RANDOM);
        expect(played.success, played.error).toBe(true);
        const revealed = respondToPromptOption(played.finalState, option => option.value?.playerId === '1', '选择交易玩家', '0', FIXED_RANDOM);
        const traded = respondToPromptOption(revealed.finalState,
            option => option.value?.giveCardUid === 'gift' && option.value?.mode === 'play' && option.value?.targetBaseIndex === 0,
            '交换并打出持续行动', '0', FIXED_RANDOM);
        expect(traded.success, traded.error).toBe(true);
        expect(traded.events.some(event => event.type === SU_EVENTS.ACTION_PLAYED && event.payload.cardUid === 'moon')).toBe(false);
        expect(traded.finalState.core.bases[0].ongoingActions.some(card => card.uid === 'moon')).toBe(false);
        const occurrences = Object.values(traded.finalState.core.players).flatMap(player => [...player.hand, ...player.discard])
            .filter(card => card.uid === 'moon');
        expect(occurrences).toHaveLength(1);
    });

    it('木材换羊先转牌再打出无正文持续行动时，在附着后完成该行动正文', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', { hand: [
                    makeCard('wood', 'sheep_wood_for_sheep', 'action', '0'),
                    makeCard('gift', 'sheep_flock', 'minion', '0'),
                ] }),
                '1': makePlayer('1', { hand: [makeCard('moon', 'all_stars_full_moon_pod', 'action', '1')] }),
            },
            bases: [makeBase('base_stadium')],
        });
        const played = runCommand(makeMatchState(core), {
            type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'wood' },
        }, FIXED_RANDOM);
        expect(played.success, played.error).toBe(true);
        const revealed = respondToPromptOption(played.finalState, option => option.value?.playerId === '1', '选择交易玩家', '0', FIXED_RANDOM);
        const traded = respondToPromptOption(revealed.finalState,
            option => option.value?.giveCardUid === 'gift' && option.value?.mode === 'play' && option.value?.targetBaseIndex === 0,
            '交换并打出持续行动', '0', FIXED_RANDOM);
        expect(traded.success, traded.error).toBe(true);
        expect(traded.finalState.core.bases[0].ongoingActions.some(card => card.uid === 'moon')).toBe(true);
        const action = traded.events.find(event => event.type === SU_EVENTS.ACTION_PLAYED && event.payload.cardUid === 'moon');
        expect(action?.type).toBe(SU_EVENTS.ACTION_PLAYED);
        if (!action || action.type !== SU_EVENTS.ACTION_PLAYED) throw new Error('缺少持续行动出牌事件');
        const instanceId = `moon:0:${action.timestamp}:${action.payload.actionPlayOrdinal}`;
        const attachIndex = traded.events.findIndex(event => event.type === SU_EVENTS.ONGOING_ATTACHED);
        const bodyIndex = traded.events.findIndex(event => event.type === SU_EVENTS.ACTION_RESOLUTION_WORK_UPDATED
            && event.payload.instanceId === instanceId && event.payload.completed.includes('body'));
        expect(bodyIndex).toBeGreaterThan(attachIndex);
        expect(traded.finalState.sys.resolution?.frames.some(frame => frame.id === instanceId) ?? false).toBe(false);
    });

    it('木材换羊展示随机手牌，可返回或交出一张牌来打出展示行动', () => {
        const playCore = makeState({
            players: {
                '0': makePlayer('0', {
                    hand: [makeCard('gift', 'sheep_flock', 'minion', '0')],
                    deck: [
                        makeCard('wood-draw-a', 'all_stars_fan', 'minion', '0'),
                        makeCard('wood-draw-b', 'all_stars_puck', 'minion', '0'),
                    ],
                }),
                '1': makePlayer('1', {
                    hand: [makeCard('revealed-square', 'all_stars_square_deal', 'action', '1')],
                }),
            },
        });
        const choosePlayer = invokeRegisteredAbilityContract('sheep_wood_for_sheep', 'onPlay', {
            state: playCore,
            matchState: makeMatchState(playCore),
            playerId: '0',
            cardUid: 'wood',
            defId: 'sheep_wood_for_sheep',
            random: FIXED_RANDOM,
            now: 75,
        });
        const revealed = respondToPromptOption(choosePlayer.matchState!, option => option.value?.playerId === '1', 'choose trade target', '0', FIXED_RANDOM);
        expect(revealed.events.some(event => event.type === SU_EVENTS.REVEAL_HAND)).toBe(true);
        expect(getPromptSourceId(getSimpleChoicePrompt(revealed.finalState))).toBe('sheep_wood_for_sheep_resolve');
        const traded = respondToPromptOption(
            revealed.finalState,
            option => option.value?.giveCardUid === 'gift' && option.value?.mode === 'play',
            'trade gift and play revealed action',
            '0',
            FIXED_RANDOM,
        );
        expect(traded.finalState.core.players['0'].hand.map(card => card.uid)).toEqual(['wood-draw-a', 'wood-draw-b']);
        expect(traded.finalState.core.players['1'].hand.map(card => card.uid)).toEqual(['gift']);
        expect(traded.finalState.core.players['1'].discard.map(card => card.uid)).toContain('revealed-square');

        const minionCore = makeState({
            players: {
                '0': makePlayer('0', { hand: [makeCard('gift-minion', 'sheep_flock', 'minion', '0')] }),
                '1': makePlayer('1', { hand: [makeCard('revealed-fan', 'all_stars_fan', 'minion', '1')] }),
            },
            bases: [makeBase('base_stadium')],
        });
        const minionChoose = invokeRegisteredAbilityContract('sheep_wood_for_sheep', 'onPlay', {
            state: minionCore,
            matchState: makeMatchState(minionCore),
            playerId: '0',
            cardUid: 'wood-minion',
            defId: 'sheep_wood_for_sheep',
            random: FIXED_RANDOM,
            now: 77,
        });
        const minionRevealed = respondToPromptOption(minionChoose.matchState!, option => option.value?.playerId === '1', 'choose minion trade target', '0', FIXED_RANDOM);
        const minionPlayed = respondToPromptOption(
            minionRevealed.finalState,
            option => option.value?.giveCardUid === 'gift-minion' && option.value?.playKind === 'minion' && option.value?.targetBaseIndex === 0,
            'trade gift and play revealed minion',
            '0',
            FIXED_RANDOM,
        );
        expect(minionPlayed.finalState.core.players['0'].hand.map(card => card.uid)).toEqual([]);
        expect(minionPlayed.finalState.core.players['1'].hand.map(card => card.uid)).toEqual(['gift-minion']);
        expect(minionPlayed.finalState.core.bases[0].minions.map(minion => minion.uid)).toEqual(['revealed-fan']);
        const returnCore = makeState({
            players: {
                '0': makePlayer('0', { hand: [makeCard('gift-return', 'sheep_flock', 'minion', '0')] }),
                '1': makePlayer('1', { hand: [makeCard('return-square', 'all_stars_square_deal', 'action', '1')] }),
            },
        });
        const returnChoose = invokeRegisteredAbilityContract('sheep_wood_for_sheep', 'onPlay', {
            state: returnCore,
            matchState: makeMatchState(returnCore),
            playerId: '0',
            cardUid: 'wood-return',
            defId: 'sheep_wood_for_sheep',
            random: FIXED_RANDOM,
            now: 76,
        });
        const returnRevealed = respondToPromptOption(returnChoose.matchState!, option => option.value?.playerId === '1', 'choose return trade target', '0', FIXED_RANDOM);
        const returned = respondToPromptOption(returnRevealed.finalState, option => option.value?.mode === 'return', 'return revealed hand card', '0', FIXED_RANDOM);
        expect(returned.finalState.core.players['0'].hand.map(card => card.uid)).toEqual(['gift-return']);
        expect(returned.finalState.core.players['1'].hand.map(card => card.uid)).toEqual(['return-square']);
    });
    it('准备战斗按玩家选择拿一张，另一张置于牌库底', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    deck: [
                        makeCard('top-a', 'all_stars_puck', 'minion', '0'),
                        makeCard('top-b', 'all_stars_fan', 'minion', '0'),
                        makeCard('tail', 'all_stars_king_rex', 'minion', '0'),
                    ],
                }),
                '1': makePlayer('1'),
            },
        });
        const result = invokeRegisteredAbilityContract('all_stars_prepare_for_battle', 'onPlay', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            cardUid: 'prepare',
            defId: 'all_stars_prepare_for_battle',
            random: FIXED_RANDOM,
            now: 80,
        });
        const resolved = respondToPromptOption(
            result.matchState!,
            option => option.value?.cardUid === 'top-b',
            'draw second revealed card',
            '0',
            FIXED_RANDOM,
        );

        expect(resolved.finalState.core.players['0'].hand.map(card => card.uid)).toEqual(['top-b']);
        expect(resolved.finalState.core.players['0'].deck.map(card => card.uid)).toEqual(['tail', 'top-a']);
    });

    it('准备战斗只展示到一张牌时也必须让玩家确认', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    deck: [makeCard('only-top', 'all_stars_puck', 'minion', '0')],
                }),
                '1': makePlayer('1'),
            },
        });
        const result = invokeRegisteredAbilityContract('all_stars_prepare_for_battle', 'onPlay', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            cardUid: 'prepare',
            defId: 'all_stars_prepare_for_battle',
            random: FIXED_RANDOM,
            now: 81,
        });
        const prompt = getSimpleChoicePrompt(result.matchState!, 'all_stars_prepare_for_battle');
        expect(prompt.autoResolveIfSingle).toBe(false);
        expect(result.events.some(event => event.type === SU_EVENTS.CARDS_DRAWN)).toBe(false);

        const resolved = respondToPromptOption(
            result.matchState!,
            option => option.value?.cardUid === 'only-top',
            'prepare for battle single card',
            '0',
            FIXED_RANDOM,
        );
        expect(resolved.finalState.core.players['0'].hand.map(card => card.uid)).toEqual(['only-top']);
        expect(resolved.finalState.core.players['0'].deck).toEqual([]);
    });

    it('更衣室与体育场基地能力，以及帝国龙触发抽牌', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    deck: [
                        makeCard('locker-draw', 'all_stars_fan', 'minion', '0'),
                        makeCard('dragon-draw', 'all_stars_puck', 'minion', '0'),
                    ],
                }),
                '1': makePlayer('1', {
                    deck: [makeCard('stadium-draw', 'sheep_flock', 'minion', '1')],
                }),
            },
            bases: [makeBase('base_locker_room', [
                makeMinion('dragon', 'all_stars_imperial_dragon', '0', 3),
                makeMinion('ally', 'all_stars_fan', '0', 2),
            ])],
        });

        const locker = triggerBaseAbilityWithMS('base_locker_room', 'onTurnStart', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            baseIndex: 0,
            random: FIXED_RANDOM,
            now: 90,
        });
        expect(applyEvents(core, locker.events).players['0'].hand.map(card => card.uid)).toEqual(['locker-draw']);

        const stadiumCore = {
            ...core,
            bases: [makeBase('base_stadium', [
                makeMinion('victim', 'sheep_flock', '1', 2),
            ])],
        };
        const destroyedAtStadium = resolveDestroyedMinions(
            makeMatchState(stadiumCore),
            '0',
            [{
                minionUid: 'victim',
                minionDefId: 'sheep_flock',
                fromBaseIndex: 0,
                ownerId: '1',
                destroyerId: '0',
                reason: 'test_destroy',
                timestamp: 91,
            }],
            FIXED_RANDOM,
            91,
        );
        const stadiumQueued = destroyedAtStadium.events.find(event => event.type === SU_EVENTS.TRIGGER_QUEUED) as any;
        expect(stadiumQueued?.payload?.triggers?.[0]).toMatchObject({ sourceDefId: 'base_stadium' });
        const stadiumResolved = maybeResolveReactionQueue(
            makeMatchState({
                ...stadiumCore,
                triggerQueue: stadiumQueued.payload.triggers,
            } as any),
            FIXED_RANDOM,
            91,
        );
        const stadiumChosen = respondToPromptOption(
            stadiumResolved!.state,
            option => option.value?.triggerId === stadiumQueued.payload.triggers[0].id,
            'choose Stadium optional reaction',
            '1',
            FIXED_RANDOM,
        );
        expect(stadiumChosen.finalState.core.players['1'].hand.map(card => card.uid)).toEqual(['stadium-draw']);

        const dragon = fireTriggers(core, 'onMinionPlayed', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '1',
            baseIndex: 0,
            triggerMinionUid: 'entrant',
            triggerMinionDefId: 'sheep_flock',
            random: FIXED_RANDOM,
            now: 92,
        });
        expect(applyEvents(core, dragon.events).players['0'].hand.map(card => card.uid)).toEqual(['locker-draw']);
    });
});
