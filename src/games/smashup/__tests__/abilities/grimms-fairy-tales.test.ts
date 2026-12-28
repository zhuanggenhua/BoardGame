import { beforeEach, describe, expect, it } from 'vitest';
import { SmashUpDomain } from '../../domain';
import { initAllAbilities, resetAbilityInit } from '../../abilities';
import { GRIMMS_FAIRY_TALES_BASES, GRIMMS_FAIRY_TALES_CARDS } from '../../data/factions/grimms_fairy_tales';
import { getMinionPower } from '../../domain/abilityHelpers';
import { collectTriggers } from '../../domain/ongoingEffects';
import { maybeResolveReactionQueue } from '../../domain/reactionQueue';
import { SU_COMMANDS, SU_EVENTS } from '../../domain/types';
import { runCommand } from '../testRunner';
import {
    applyEvents,
    expectRegisteredAbilityContract,
    expectRegisteredInteractionHandlerContract,
    getPromptMulti,
    getPromptOptions,
    getPromptTargetType,
    getSimpleChoicePrompt,
    invokeRegisteredAbilityContract,
    makeBase,
    makeCard,
    makeMatchState,
    makeMinion,
    makePlayer,
    makeState,
    resolveDestroyedMinions,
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

describe('格林童话代表性玩法行为', () => {
    beforeEach(() => {
        resetAbilityInit();
        initAllAbilities();
    });

    it('静态牌组合同保持 18 张唯一卡面、20 张实体牌和 2 张基地', () => {
        expect(GRIMMS_FAIRY_TALES_CARDS).toHaveLength(18);
        expect(GRIMMS_FAIRY_TALES_CARDS.reduce((total, card) => total + card.count, 0)).toBe(20);
        expect(GRIMMS_FAIRY_TALES_CARDS.map(card => card.previewRef?.index).sort((a, b) => Number(a) - Number(b))).toEqual(
            Array.from({ length: 18 }, (_, index) => index + 13),
        );
        expect(GRIMMS_FAIRY_TALES_BASES.map(base => base.id).sort()).toEqual([
            'base_gingerbread_house',
            'base_woodland_cottage',
        ]);
    });

    it('格林童话本批 L2 能力入口与交互续算已注册', () => {
        const registrations = [
            ['grimms_fairy_tales_fairy_godmothers_blessing', 'onPlay'],
            ['grimms_fairy_tales_another_story', 'onPlay'],
            ['grimms_fairy_tales_breadcrumbs', 'onPlay'],
            ['grimms_fairy_tales_mouse_bird_and_sausage', 'onPlay'],
            ['grimms_fairy_tales_basket_of_goodies', 'onPlay'],
            ['grimms_fairy_tales_big_bad_wolf', 'onPlay'],
            ['grimms_fairy_tales_rumpelstiltskin', 'onPlay'],
            ['grimms_fairy_tales_prince_charming', 'talent'],
            ['grimms_fairy_tales_charming_princess', 'talent'],
        ] as const;

        for (const [defId, tag] of registrations) {
            expect(expectRegisteredAbilityContract(defId, tag), `${defId}::${tag}`).toBeTypeOf('function');
        }

        for (const sourceId of [
            'grimms_fairy_tales_fairy_godmothers_blessing',
            'grimms_fairy_tales_another_story',
            'grimms_fairy_tales_breadcrumbs',
            'grimms_fairy_tales_breadcrumbs_destination',
            'grimms_fairy_tales_mouse_bird_and_sausage',
            'grimms_fairy_tales_big_bad_wolf',
            'grimms_fairy_tales_big_bad_wolf_destroyed',
            'grimms_fairy_tales_the_frog_prince',
            'base_gingerbread_house',
            'base_woodland_cottage',
        ]) {
            expect(expectRegisteredInteractionHandlerContract(sourceId), sourceId).toBeTypeOf('function');
        }
    });

    it('汉瑟/格雷特、另一个白雪公主/红玫瑰与小红帽持续力量按条件生效', () => {
        const core = makeState({
            bases: [
                makeBase('base_gingerbread_house', [
                    makeMinion('hansel', 'grimms_fairy_tales_hansel', '0', 2),
                    makeMinion('gretel', 'grimms_fairy_tales_gretel', '0', 2),
                ]),
                makeBase('base_woodland_cottage', [
                    makeMinion('snow', 'grimms_fairy_tales_the_other_snow_white', '0', 2),
                    makeMinion('rose', 'grimms_fairy_tales_rose_red', '0', 2),
                ]),
                makeBase('test_base', [
                    makeMinion('hood', 'grimms_fairy_tales_red_riding_hood', '0', 3),
                    makeMinion('ally', 'test_minion', '0', 2),
                    makeMinion('enemy', 'test_minion', '1', 2),
                ]),
            ],
        });

        expect(getMinionPower(core, core.bases[0].minions[0], 0)).toBe(4);
        expect(getMinionPower(core, core.bases[0].minions[1], 0)).toBe(4);
        expect(getMinionPower(core, core.bases[1].minions[0], 1)).toBe(4);
        expect(getMinionPower(core, core.bases[1].minions[1], 1)).toBe(4);
        expect(getMinionPower(core, core.bases[2].minions[0], 2)).toBe(4);
        expect(getMinionPower(core, core.bases[2].minions[1], 2)).toBe(3);
        expect(getMinionPower(core, core.bases[2].minions[2], 2)).toBe(2);

        const separatedPartnerCore = makeState({
            bases: [
                makeBase('base_gingerbread_house', [
                    makeMinion('hansel-only', 'grimms_fairy_tales_hansel', '0', 2),
                ]),
                makeBase('base_woodland_cottage', [
                    makeMinion('gretel-away', 'grimms_fairy_tales_gretel', '0', 2),
                ]),
            ],
        });
        expect(getMinionPower(separatedPartnerCore, separatedPartnerCore.bases[0].minions[0], 0)).toBe(2);

        const opponentControlledPartnerCore = makeState({
            bases: [
                makeBase('base_gingerbread_house', [
                    makeMinion('hansel-owned-by-0', 'grimms_fairy_tales_hansel', '0', 2),
                    makeMinion('gretel-controlled-by-1', 'grimms_fairy_tales_gretel', '0', 2),
                ]),
            ],
        });
        opponentControlledPartnerCore.bases[0].minions[1].controller = '1';
        // 牌面只要求搭档在此基地，不要求由同一玩家控制。
        expect(getMinionPower(opponentControlledPartnerCore, opponentControlledPartnerCore.bases[0].minions[0], 0)).toBe(4);

        const hoodWithWolfCore = makeState({
            bases: [
                makeBase('base_gingerbread_house', [
                    makeMinion('hood', 'grimms_fairy_tales_red_riding_hood', '0', 3),
                    makeMinion('wolf', 'grimms_fairy_tales_big_bad_wolf', '1', 6),
                ]),
            ],
        });
        expect(getMinionPower(hoodWithWolfCore, hoodWithWolfCore.bases[0].minions[0], 0)).toBe(3);

        const wolfCore = makeState({
            bases: [
                core.bases[2],
                makeBase('test_base', [makeMinion('wolf', 'grimms_fairy_tales_big_bad_wolf', '0', 6)]),
            ],
        });
        expect(getMinionPower(wolfCore, wolfCore.bases[0].minions[1], 0)).toBe(2);
    });

    it('仙女教母的祝福从牌库选择随从放到牌库顶', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    deck: [
                        makeCard('action-1', 'grimms_fairy_tales_another_story', 'action', '0'),
                        makeCard('minion-1', 'grimms_fairy_tales_hansel', 'minion', '0'),
                    ],
                }),
                '1': makePlayer('1'),
            },
        });
        const result = invokeRegisteredAbilityContract('grimms_fairy_tales_fairy_godmothers_blessing', 'onPlay', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            cardUid: 'blessing',
            defId: 'grimms_fairy_tales_fairy_godmothers_blessing',
            baseIndex: 0,
            random: FIXED_RANDOM,
            now: 10,
        });

        expect(result.events.some(event => event.type === SU_EVENTS.DECK_INSPECTED)).toBe(true);
        const selected = respondToPromptOption(
            result.matchState!,
            option => option.value?.cardUid === 'minion-1',
            'choose minion from deck',
            '0',
            FIXED_RANDOM,
        );

        expect(selected.finalState.core.players['0'].deck.map(card => card.uid)).toEqual(['minion-1', 'action-1']);
    });

    it('一篮子好东西只将牌库中的行动放到牌库顶', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    deck: [
                        makeCard('minion-1', 'grimms_fairy_tales_hansel', 'minion', '0'),
                        makeCard('action-1', 'grimms_fairy_tales_another_story', 'action', '0'),
                    ],
                }),
                '1': makePlayer('1'),
            },
        });
        const result = invokeRegisteredAbilityContract('grimms_fairy_tales_basket_of_goodies', 'onPlay', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            cardUid: 'basket',
            defId: 'grimms_fairy_tales_basket_of_goodies',
            baseIndex: 0,
            random: FIXED_RANDOM,
            now: 11,
        });

        expect(result.events.some(event => event.type === SU_EVENTS.DECK_INSPECTED)).toBe(true);
        const selected = respondToPromptOption(
            result.matchState!,
            option => option.value?.cardUid === 'action-1',
            'choose action from deck',
            '0',
            FIXED_RANDOM,
        );

        expect(selected.finalState.core.players['0'].deck.map(card => card.uid)).toEqual(['action-1', 'minion-1']);
    });

    it('侏儒怪可以将牌库中的任意牌放到牌库顶', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    deck: [
                        makeCard('action-1', 'grimms_fairy_tales_another_story', 'action', '0'),
                        makeCard('minion-1', 'grimms_fairy_tales_hansel', 'minion', '0'),
                    ],
                }),
                '1': makePlayer('1'),
            },
        });
        const result = invokeRegisteredAbilityContract('grimms_fairy_tales_rumpelstiltskin', 'onPlay', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            cardUid: 'rumpelstiltskin',
            defId: 'grimms_fairy_tales_rumpelstiltskin',
            baseIndex: 0,
            random: FIXED_RANDOM,
            now: 12,
        });

        const selected = respondToPromptOption(
            result.matchState!,
            option => option.value?.cardUid === 'minion-1',
            'choose any card from deck',
            '0',
            FIXED_RANDOM,
        );

        expect(selected.finalState.core.players['0'].deck.map(card => card.uid)).toEqual(['minion-1', 'action-1']);
    });

    it('另一个故事在有合法弃牌时允许跳过，也能把至多三张弃牌洗回牌库', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    deck: [makeCard('deck-1', 'grimms_fairy_tales_hansel', 'minion', '0')],
                    discard: [
                        makeCard('discard-1', 'grimms_fairy_tales_gretel', 'minion', '0'),
                        makeCard('discard-2', 'grimms_fairy_tales_basket_of_goodies', 'action', '0'),
                    ],
                }),
                '1': makePlayer('1'),
            },
        });

        const skipResult = invokeRegisteredAbilityContract('grimms_fairy_tales_another_story', 'onPlay', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            cardUid: 'story',
            defId: 'grimms_fairy_tales_another_story',
            baseIndex: 0,
            random: FIXED_RANDOM,
            now: 20,
        });
        const skipped = respondToPromptOption(skipResult.matchState!, option => option.value?.skip === true, 'skip 另一个故事', '0', FIXED_RANDOM);
        expect(skipped.finalState.core.players['0'].deck.map(card => card.uid)).toEqual(['deck-1']);
        expect(skipped.finalState.core.players['0'].discard.map(card => card.uid)).toEqual(['discard-1', 'discard-2']);

        const playResult = invokeRegisteredAbilityContract('grimms_fairy_tales_another_story', 'onPlay', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            cardUid: 'story',
            defId: 'grimms_fairy_tales_another_story',
            baseIndex: 0,
            random: FIXED_RANDOM,
            now: 21,
        });
        const prompt = getSimpleChoicePrompt(playResult.matchState!, 'grimms_fairy_tales_another_story');
        const selectedIds = prompt.options
            .filter((option: any) => ['discard-1', 'discard-2'].includes(option.value?.cardUid))
            .map((option: any) => option.id);
        const resolved = respondToPromptOptions(playResult.matchState!, selectedIds, '0', FIXED_RANDOM);

        expect(resolved.finalState.core.players['0'].deck.map(card => card.uid)).toEqual(['deck-1', 'discard-1', 'discard-2']);
        expect(resolved.finalState.core.players['0'].discard).toEqual([]);
    });

    it('面包屑能把同一基地至多两个己方随从移动到另一个基地', () => {
        const core = makeState({
            bases: [
                makeBase('base_gingerbread_house', [
                    makeMinion('hansel', 'grimms_fairy_tales_hansel', '0', 2),
                    makeMinion('gretel', 'grimms_fairy_tales_gretel', '0', 2),
                ]),
                makeBase('base_woodland_cottage'),
            ],
        });
        const result = invokeRegisteredAbilityContract('grimms_fairy_tales_breadcrumbs', 'onPlay', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            cardUid: 'breadcrumbs',
            defId: 'grimms_fairy_tales_breadcrumbs',
            baseIndex: 0,
            random: FIXED_RANDOM,
            now: 30,
        });
        const prompt = getSimpleChoicePrompt(result.matchState!, 'grimms_fairy_tales_breadcrumbs');
        const selectedIds = prompt.options
            .filter((option: any) => ['hansel', 'gretel'].includes(option.value?.minionUid))
            .map((option: any) => option.id);
        const choseMinions = respondToPromptOptions(result.matchState!, selectedIds, '0', FIXED_RANDOM);
        const moved = respondToPromptOption(
            choseMinions.finalState,
            option => option.value?.baseIndex === 1,
            'choose destination base',
            '0',
            FIXED_RANDOM,
        );

        expect(moved.finalState.core.bases[0].minions).toEqual([]);
        expect(moved.finalState.core.bases[1].minions.map(minion => minion.uid).sort()).toEqual(['gretel', 'hansel']);
    });

    it('老鼠、鸟和香肠给同一基地同派系的至多两个随从临时 +2', () => {
        const core = makeState({
            bases: [
                makeBase('base_gingerbread_house', [
                    makeMinion('hansel', 'grimms_fairy_tales_hansel', '0', 2),
                    makeMinion('gretel', 'grimms_fairy_tales_gretel', '0', 2),
                    makeMinion('enemy', 'pirate_first_mate', '1', 2),
                ]),
            ],
        });
        const result = invokeRegisteredAbilityContract('grimms_fairy_tales_mouse_bird_and_sausage', 'onPlay', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            cardUid: 'sausage',
            defId: 'grimms_fairy_tales_mouse_bird_and_sausage',
            baseIndex: 0,
            random: FIXED_RANDOM,
            now: 40,
        });
        const prompt = getSimpleChoicePrompt(result.matchState!, 'grimms_fairy_tales_mouse_bird_and_sausage');
        const selectedIds = prompt.options
            .filter((option: any) => ['hansel', 'gretel'].includes(option.value?.minionUid))
            .map((option: any) => option.id);
        const resolved = respondToPromptOptions(result.matchState!, selectedIds, '0', FIXED_RANDOM);

        expect(resolved.finalState.core.bases[0].minions.find(minion => minion.uid === 'hansel')?.tempPowerModifier).toBe(2);
        expect(resolved.finalState.core.bases[0].minions.find(minion => minion.uid === 'gretel')?.tempPowerModifier).toBe(2);
        expect(resolved.finalState.core.bases[0].minions.find(minion => minion.uid === 'enemy')?.tempPowerModifier ?? 0).toBe(0);
    });

    it('白马王子和迷人的公主在同基地互相满足天赋条件', () => {
        const core = makeState({
            bases: [
                makeBase('base_gingerbread_house', [
                    makeMinion('prince', 'grimms_fairy_tales_prince_charming', '0', 4),
                    makeMinion('princess', 'grimms_fairy_tales_charming_princess', '0', 4),
                ]),
            ],
        });

        const prince = invokeRegisteredAbilityContract('grimms_fairy_tales_prince_charming', 'talent', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            cardUid: 'prince',
            defId: 'grimms_fairy_tales_prince_charming',
            baseIndex: 0,
            random: FIXED_RANDOM,
            now: 50,
        });
        expect(prince.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.LIMIT_MODIFIED,
            payload: expect.objectContaining({ playerId: '0', limitType: 'action', delta: 1 }),
        }));

        const princess = invokeRegisteredAbilityContract('grimms_fairy_tales_charming_princess', 'talent', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            cardUid: 'princess',
            defId: 'grimms_fairy_tales_charming_princess',
            baseIndex: 0,
            random: FIXED_RANDOM,
            now: 51,
        });
        expect(princess.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.LIMIT_MODIFIED,
            payload: expect.objectContaining({ playerId: '0', limitType: 'minion', delta: 1, restrictToBase: 0 }),
        }));
    });

    it('白马王子可因其他玩家控制的迷人公主在此使用天赋', () => {
        const core = makeState({ bases: [makeBase('base_gingerbread_house', [
            makeMinion('prince', 'grimms_fairy_tales_prince_charming', '0', 4),
            makeMinion('princess', 'grimms_fairy_tales_charming_princess', '1', 4),
        ])] });
        const result = invokeRegisteredAbilityContract('grimms_fairy_tales_prince_charming', 'talent', {
            state: core, matchState: makeMatchState(core), playerId: '0', cardUid: 'prince',
            defId: 'grimms_fairy_tales_prince_charming', baseIndex: 0, random: FIXED_RANDOM, now: 51,
        });
        expect(result.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.LIMIT_MODIFIED,
            payload: expect.objectContaining({ playerId: '0', limitType: 'action', delta: 1 }),
        }));
    });

    it('临时具有格雷特之名的随从在同基地时也可满足汉瑟的搭档条件', () => {
        const core = makeState({ bases: [
            makeBase('base_gingerbread_house', [
                makeMinion('hansel', 'grimms_fairy_tales_hansel', '0', 2),
                makeMinion('renamed-minion', 'pirate_first_mate', '0', 2),
            ]),
            makeBase('base_woodland_cottage', [makeMinion('gretel-away', 'grimms_fairy_tales_gretel', '0', 2)]),
        ] });
        core.bases[0].minions[1].attachedActions = [{ uid: 'abe', defId: 'teens_abe_frohman', ownerId: '1', metadata: { sourceControllerId: '0' } }];
        core.bases[0].minions[1].metadata = {
            teensAbeFrohmanTurn: core.turnNumber,
            teensAbeFrohmanNames: ['grimms_fairy_tales_gretel'],
        };
        expect(getMinionPower(core, core.bases[0].minions[0], 0)).toBe(4);
    });

    it('Abe Frohman 应让随从获得牌库中拥有的格雷特名字并满足汉瑟条件', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', { deck: [makeCard('gretel-deck', 'grimms_fairy_tales_gretel', 'minion', '0')] }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_gingerbread_house', [
                makeMinion('hansel', 'grimms_fairy_tales_hansel', '0', 2),
                makeMinion('host', 'pirate_first_mate', '0', 2),
            ])],
        });
        core.bases[0].minions[1].attachedActions = [{ uid: 'abe', defId: 'teens_abe_frohman', ownerId: '1', metadata: { sourceControllerId: '0' } }];
        const result = invokeRegisteredAbilityContract('teens_abe_frohman', 'talent', {
            state: core, matchState: makeMatchState(core), playerId: '0', cardUid: 'abe',
            defId: 'teens_abe_frohman', baseIndex: 0, random: FIXED_RANDOM, now: 51,
        });
        const updated = applyEvents(core, result.events);
        expect(getMinionPower(updated, updated.bases[0].minions[0], 0)).toBe(4);
        const view = { ...updated, ...SmashUpDomain.playerView(updated, '1') };
        expect(view.players['0'].deck[0].defId).not.toBe('grimms_fairy_tales_gretel');
        expect(getMinionPower(view, view.bases[0].minions[0], 0)).toBe(4);
        const borrowed = {
            ...updated,
            players: {
                ...updated.players,
                '0': { ...updated.players['0'], deck: [] },
                '1': { ...updated.players['1'], hand: [...updated.players['1'].hand, updated.players['0'].deck[0]] },
            },
        };
        expect(getMinionPower(borrowed, borrowed.bases[0].minions[0], 0)).toBe(4);
        const opponentTurn = applyEvents(updated, [{
            type: SU_EVENTS.TURN_STARTED, payload: { playerId: '1', turnNumber: updated.turnNumber + 1 }, timestamp: 52,
        }]);
        expect(getMinionPower(opponentTurn, opponentTurn.bases[0].minions[0], 0)).toBe(4);
        const ownTurn = applyEvents(opponentTurn, [{
            type: SU_EVENTS.TURN_STARTED, payload: { playerId: '0', turnNumber: opponentTurn.turnNumber + 1 }, timestamp: 53,
        }]);
        expect(getMinionPower(ownTurn, ownTurn.bases[0].minions[0], 0)).toBe(2);
    });

    it('具有大灰狼之名的随从可抑制小红帽并作为樵夫斧子的目标', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', { deck: [makeCard('deck-minion', 'pirate_first_mate', 'minion', '0')],
                    discard: [makeCard('original-wolf', 'grimms_fairy_tales_big_bad_wolf', 'minion', '0')] }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_gingerbread_house', [
                makeMinion('hood', 'grimms_fairy_tales_red_riding_hood', '0', 3),
                makeMinion('renamed-wolf', 'pirate_first_mate', '0', 2),
            ])],
        });
        core.bases[0].minions[1].attachedActions = [{ uid: 'abe', defId: 'teens_abe_frohman', ownerId: '1', metadata: { sourceControllerId: '0' } }];
        core.bases[0].minions[1].metadata = {
            teensAbeFrohmanTurn: core.turnNumber,
            teensAbeFrohmanNames: ['grimms_fairy_tales_big_bad_wolf'],
        };
        expect(getMinionPower(core, core.bases[0].minions[0], 0)).toBe(3);
        core.players['0'].hand.push(makeCard('axe','grimms_fairy_tales_the_woodsmans_axe','action','0'));
        const formal = runCommand(makeMatchState(core), {type:SU_COMMANDS.PLAY_ACTION,playerId:'0',payload:{cardUid:'axe'}}, FIXED_RANDOM);
        expect(formal.success, formal.error).toBe(true);
        const result = {matchState:formal.finalState};
        const destroyed = respondToPromptOption(result.matchState!, option => option.value?.minionUid === 'renamed-wolf', '选择具有大灰狼名字的随从', '0', FIXED_RANDOM);
        expect(destroyed.success, destroyed.error).toBe(true);
        expect(destroyed.finalState.core.bases[0].minions.some(minion => minion.uid === 'renamed-wolf')).toBe(false);
        expect(getSimpleChoicePrompt(destroyed.finalState, 'grimms_fairy_tales_the_woodsmans_axe_deck')).toBeTruthy();
    });

    it('具有大灰狼名字的祝福仍是行动，不触发只针对大灰狼随从的条件', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', { deck: [makeCard('owned-wolf', 'grimms_fairy_tales_big_bad_wolf', 'minion', '0')] }),
                '1': makePlayer('1'),
            },
            bases: [makeBase({ defId: 'base_gingerbread_house', minions: [
                makeMinion('hood', 'grimms_fairy_tales_red_riding_hood', '0', 3),
                makeMinion('ally', 'pirate_first_mate', '0', 2),
            ], ongoingActions: [{ uid: 'blessing', defId: 'grimms_fairy_tales_grimms_blessing', ownerId: '0' }] })],
        });
        expect(getMinionPower(core, core.bases[0].minions[0], 0)).toBe(4);
        const result = invokeRegisteredAbilityContract('grimms_fairy_tales_the_woodsmans_axe', 'onPlay', {
            state: core, matchState: makeMatchState(core), playerId: '0', cardUid: 'axe',
            defId: 'grimms_fairy_tales_the_woodsmans_axe', baseIndex: 0, random: FIXED_RANDOM, now: 53,
        });
        const options = getPromptOptions(getSimpleChoicePrompt(result.matchState!, 'grimms_fairy_tales_the_woodsmans_axe'));
        expect(options.some(option => option.value?.actionUid === 'blessing' && option.value?.mode === 'destroyAction')).toBe(true);
        expect(options.some(option => option.value?.mode === 'destroyWolf')).toBe(false);
    });

    it('大灰狼在小红帽不在场时可消灭这里力量 4 或以下的随从', () => {
        const core = makeState({
            bases: [
                makeBase('base_gingerbread_house', [
                    makeMinion('wolf', 'grimms_fairy_tales_big_bad_wolf', '0', 6),
                    makeMinion('target', 'grimms_fairy_tales_hansel', '1', 2),
                    makeMinion('large', 'grimms_fairy_tales_prince_charming', '1', 5),
                ]),
            ],
        });
        const result = invokeRegisteredAbilityContract('grimms_fairy_tales_big_bad_wolf', 'onPlay', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            cardUid: 'wolf',
            defId: 'grimms_fairy_tales_big_bad_wolf',
            baseIndex: 0,
            random: FIXED_RANDOM,
            now: 55,
        });
        const prompt = getSimpleChoicePrompt(result.matchState!, 'grimms_fairy_tales_big_bad_wolf');
        expect(prompt.options.some((option: any) => option.value?.minionUid === 'large')).toBe(false);

        const destroyed = respondToPromptOption(
            result.matchState!,
            option => option.value?.minionUid === 'target',
            'destroy power 4 or lower minion',
            '0',
            FIXED_RANDOM,
        );
        expect(destroyed.finalState.core.bases[0].minions.map(minion => minion.uid)).not.toContain('target');
        expect(destroyed.finalState.core.players['1'].discard.map(card => card.uid)).toContain('target');

        const blockedByHood = invokeRegisteredAbilityContract('grimms_fairy_tales_big_bad_wolf', 'onPlay', {
            state: makeState({
                bases: [
                    makeBase('base_gingerbread_house', [
                        makeMinion('wolf', 'grimms_fairy_tales_big_bad_wolf', '0', 6),
                        makeMinion('hood', 'grimms_fairy_tales_red_riding_hood', '1', 3),
                        makeMinion('target', 'grimms_fairy_tales_hansel', '1', 2),
                    ]),
                ],
            }),
            matchState: makeMatchState(core),
            playerId: '0',
            cardUid: 'wolf',
            defId: 'grimms_fairy_tales_big_bad_wolf',
            baseIndex: 0,
            random: FIXED_RANDOM,
            now: 56,
        });
        expect(blockedByHood.events).toEqual([]);
        expect(blockedByHood.matchState).toBeUndefined();
    });

    it('大灰狼被消灭后会从弃牌堆额外打出另一个随从到原基地', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    discard: [makeCard('discard-hansel', 'grimms_fairy_tales_hansel', 'minion', '0')],
                }),
                '1': makePlayer('1'),
            },
            bases: [
                makeBase('base_gingerbread_house', [
                    makeMinion('wolf', 'grimms_fairy_tales_big_bad_wolf', '0', 6),
                ]),
            ],
        });
        const processed = resolveDestroyedMinions(
            makeMatchState(core),
            '0',
            [{
                minionUid: 'wolf',
                minionDefId: 'grimms_fairy_tales_big_bad_wolf',
                fromBaseIndex: 0,
                ownerId: '0',
                destroyerId: '1',
                reason: 'test_destroy',
            }],
            FIXED_RANDOM,
            57,
        );
        const stateWithPrompt = {
            ...(processed.matchState ?? makeMatchState(core)),
            core: applyEvents(core, processed.events),
        };
        const played = respondToPromptOption(
            stateWithPrompt!,
            option => option.value?.cardUid === 'discard-hansel',
            'play discard minion after 大灰狼 destroyed',
            '0',
            FIXED_RANDOM,
        );

        expect(played.finalState.core.bases[0].minions.map(minion => minion.uid)).toEqual(['discard-hansel']);
        expect(played.finalState.core.players['0'].discard.map(card => card.uid)).toEqual(['wolf']);
    });

    it('青蛙王子见证你在同基地打出另一个随从后，可洗回牌库并从弃牌堆额外打出随从', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    deck: [makeCard('deck-card', 'grimms_fairy_tales_basket_of_goodies', 'action', '0')],
                    discard: [makeCard('discard-gretel', 'grimms_fairy_tales_gretel', 'minion', '0')],
                }),
                '1': makePlayer('1'),
            },
            bases: [
                makeBase('base_gingerbread_house', [
                    makeMinion('frog', 'grimms_fairy_tales_the_frog_prince', '0', 3),
                    makeMinion('played', 'grimms_fairy_tales_hansel', '0', 2),
                ]),
            ],
        });
        const queued = collectTriggers(core, 'onMinionPlayed', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            baseIndex: 0,
            triggerMinionUid: 'played',
            triggerMinionDefId: 'grimms_fairy_tales_hansel',
            triggerMinion: core.bases[0].minions[1],
            random: FIXED_RANDOM,
            now: 65,
        });
        expect(queued?.payload.triggers.map(trigger => trigger.sourceDefId)).toContain('grimms_fairy_tales_the_frog_prince');

        const prompted = maybeResolveReactionQueue(
            makeMatchState({ ...core, triggerQueue: queued!.payload.triggers } as any),
            FIXED_RANDOM,
            66,
        );
        const selectedTrigger = respondToPromptOption(
            prompted!.state,
            option => option.value?.triggerId === queued!.payload.triggers[0].id,
            'choose 青蛙王子 trigger',
            '0',
            FIXED_RANDOM,
        );
        const played = respondToPromptOption(
            selectedTrigger.finalState,
            option => option.value?.cardUid === 'discard-gretel',
            'play discard minion with 青蛙王子',
            '0',
            FIXED_RANDOM,
        );

        expect(played.finalState.core.bases[0].minions.map(minion => minion.uid).sort()).toEqual(['discard-gretel', 'played'].sort());
        expect(played.finalState.core.players['0'].deck.map(card => card.uid).sort()).toEqual(['deck-card', 'frog'].sort());
        expect(played.finalState.core.players['0'].discard).toEqual([]);
    });

    it('姜饼屋计分前可让两个同力量己方随从直到回合结束各 +2', () => {
        const core = makeState({
            bases: [
                makeBase('base_gingerbread_house', [
                    makeMinion('left', 'grimms_fairy_tales_prince_charming', '0', 4),
                    makeMinion('right', 'grimms_fairy_tales_charming_princess', '0', 4),
                    makeMinion('enemy', 'pirate_first_mate', '1', 2),
                ]),
            ],
        });
        const result = triggerBaseAbilityWithMS('base_gingerbread_house', 'beforeScoring', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            baseIndex: 0,
            baseDefId: 'base_gingerbread_house',
            random: FIXED_RANDOM,
            now: 60,
        });
        const prompt = getSimpleChoicePrompt(result.matchState!, 'base_gingerbread_house');
        expect(getPromptTargetType(prompt)).toBe('minion');
        expect(getPromptMulti(prompt)).toEqual({ min: 2, max: 2 });
        const promptOptions = getPromptOptions(prompt);
        expect(promptOptions.find(option => option.value?.minionUids)).toBeUndefined();
        expect(promptOptions.find(option => option.id === 'skip')?.displayMode).toBe('button');
        const selectedIds = promptOptions
            .filter(option => ['left', 'right'].includes(option.value?.minionUid))
            .map(option => option.id);
        expect(selectedIds).toHaveLength(2);
        expect(promptOptions.some(option => option.value?.minionUid === 'enemy')).toBe(false);

        const resolved = respondToPromptOptions(result.matchState!, selectedIds, '0', FIXED_RANDOM);

        expect(resolved.finalState.core.bases[0].minions.find(minion => minion.uid === 'left')?.tempPowerModifier).toBe(2);
        expect(resolved.finalState.core.bases[0].minions.find(minion => minion.uid === 'right')?.tempPowerModifier).toBe(2);
        expect(resolved.finalState.core.bases[0].minions.find(minion => minion.uid === 'enemy')?.tempPowerModifier ?? 0).toBe(0);
    });

    it('林中小屋在你于此打出随从后每回合一次可检索力量 3 或以下随从进手牌', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    deck: [
                        makeCard('small', 'grimms_fairy_tales_hansel', 'minion', '0'),
                        makeCard('large', 'grimms_fairy_tales_big_bad_wolf', 'minion', '0'),
                    ],
                }),
                '1': makePlayer('1'),
            },
            bases: [
                makeBase('base_woodland_cottage', [
                    makeMinion('played', 'pirate_first_mate', '0', 2),
                ]),
            ],
        });
        const result = triggerBaseAbilityWithMS('base_woodland_cottage', 'onMinionPlayed', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            baseIndex: 0,
            baseDefId: 'base_woodland_cottage',
            minionUid: 'played',
            minionDefId: 'pirate_first_mate',
            minionPower: 2,
            random: FIXED_RANDOM,
            now: 70,
        });
        const started = { ...result.matchState!, core: applyEvents(core, result.events) };
        const resolved = respondToPromptOption(started, option => option.value?.cardUid === 'small', 'choose small minion', '0', FIXED_RANDOM);

        expect(resolved.finalState.core.players['0'].hand.map(card => card.uid)).toEqual(['small']);
        expect(resolved.finalState.core.players['0'].deck.map(card => card.uid)).toEqual(['large']);
        expect(resolved.finalState.core.bases[0].metadata?.woodlandCottageUsedTurn_0).toBe(1);

        const second = triggerBaseAbilityWithMS('base_woodland_cottage', 'onMinionPlayed', {
            state: resolved.finalState.core,
            matchState: resolved.finalState,
            playerId: '0',
            baseIndex: 0,
            baseDefId: 'base_woodland_cottage',
            minionUid: 'played-2',
            minionDefId: 'pirate_first_mate',
            minionPower: 2,
            random: FIXED_RANDOM,
            now: 71,
        });
        expect(second.events).toEqual([]);
        expect(second.matchState).toBeUndefined();
    });
    it('格林兄弟的祝福激活后可作为缺失搭档名参与持续力量判断', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    deck: [makeCard('owned-gretel', 'grimms_fairy_tales_gretel', 'minion', '0')],
                }),
                '1': makePlayer('1'),
            },
            bases: [
                makeBase({
                    defId: 'base_gingerbread_house',
                    minions: [
                        makeMinion('hansel', 'grimms_fairy_tales_hansel', '0', 2),
                        makeMinion('ally', 'pirate_first_mate', '0', 2),
                    ],
                    ongoingActions: [{ uid: 'blessing', defId: 'grimms_fairy_tales_grimms_blessing', ownerId: '0' }],
                }),
            ],
        });

        expect(getMinionPower(core, core.bases[0].minions[0], 0)).toBe(4);
    });

    it('对手激活的格林兄弟的祝福也可作为这里的搭档名字', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0'),
                '1': makePlayer('1', { deck: [makeCard('owned-gretel', 'grimms_fairy_tales_gretel', 'minion', '1')] }),
            },
            bases: [makeBase({
                defId: 'base_gingerbread_house',
                minions: [
                    makeMinion('hansel', 'grimms_fairy_tales_hansel', '0', 2),
                    makeMinion('enemy-a', 'pirate_first_mate', '1', 2),
                    makeMinion('enemy-b', 'ninja_acolyte', '1', 2),
                ],
                ongoingActions: [{ uid: 'blessing', defId: 'grimms_fairy_tales_grimms_blessing', ownerId: '1' }],
            })],
        });
        expect(getMinionPower(core, core.bases[0].minions[0], 0)).toBe(4);
    });

    it('对手祝福所提供的公开力量在玩家视图中与权威状态一致', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0'),
                '1': makePlayer('1', { deck: [makeCard('owned-gretel', 'grimms_fairy_tales_gretel', 'minion', '1')] }),
            },
            bases: [makeBase({
                defId: 'base_gingerbread_house',
                minions: [
                    makeMinion('hansel', 'grimms_fairy_tales_hansel', '0', 2),
                    makeMinion('enemy-a', 'pirate_first_mate', '1', 2),
                    makeMinion('enemy-b', 'ninja_acolyte', '1', 2),
                ],
                ongoingActions: [{ uid: 'blessing', defId: 'grimms_fairy_tales_grimms_blessing', ownerId: '1' }],
            })],
        });
        const projected = { ...core, ...SmashUpDomain.playerView(core, '0') };
        expect(projected.players['1'].deck[0].defId).not.toBe('grimms_fairy_tales_gretel');
        expect(projected.bases[0].ongoingActions[0].metadata?.publicEffectiveMinionNames).toContain('grimms_fairy_tales_gretel');
        expect(getMinionPower(core, core.bases[0].minions[0], 0)).toBe(4);
        expect(getMinionPower(projected, projected.bases[0].minions[0], 0)).toBe(4);

        const inactive = { ...core, bases: [{ ...core.bases[0], minions: core.bases[0].minions.slice(0, 2) }] };
        const inactiveView = { ...inactive, ...SmashUpDomain.playerView(inactive, '0') };
        expect(inactiveView.bases[0].ongoingActions[0].metadata?.publicEffectiveMinionNames).toBeUndefined();
        expect(inactiveView.players['1'].deck[0].defId).not.toBe('grimms_fairy_tales_gretel');

        const suppressed = { ...core, suppressedCardUidsUntilTurnEnd: ['blessing'] };
        const suppressedView = { ...suppressed, ...SmashUpDomain.playerView(suppressed, '0') };
        expect(getMinionPower(suppressed, suppressed.bases[0].minions[0], 0)).toBe(2);
        expect(suppressedView.bases[0].ongoingActions[0].metadata?.publicEffectiveMinionNames).toBeUndefined();
    });

    it('生效的格林兄弟的祝福按战斗猛禽的名字增加己方战斗猛禽力量', () => {
        const core = makeState({
            bases: [makeBase({
                defId: 'base_gingerbread_house',
                minions: [
                    makeMinion('raptor', 'dino_war_raptor', '0', 2),
                    makeMinion('ally', 'pirate_first_mate', '0', 2),
                ],
                ongoingActions: [{ uid: 'blessing', defId: 'grimms_fairy_tales_grimms_blessing', ownerId: '0' }],
            })],
        });
        expect(getMinionPower(core, core.bases[0].minions[0], 0)).toBe(4);
        const suppressed = { ...core, suppressedCardUidsUntilTurnEnd: ['blessing'] };
        expect(getMinionPower(suppressed, suppressed.bases[0].minions[0], 0)).toBe(3);
        const opponentBlessing = makeState({
            players: {
                '0': makePlayer('0'),
                '1': makePlayer('1', { deck: [makeCard('owned-raptor', 'dino_war_raptor', 'minion', '1')] }),
            },
            bases: [makeBase({
                defId: 'base_gingerbread_house',
                minions: [makeMinion('raptor', 'dino_war_raptor', '0', 2),
                    makeMinion('opponent-a', 'pirate_first_mate', '1', 2),
                    makeMinion('opponent-b', 'ninja_acolyte', '1', 2)],
                ongoingActions: [{ uid: 'opponent-blessing', defId: 'grimms_fairy_tales_grimms_blessing', ownerId: '1' }],
            })],
        });
        expect(getMinionPower(opponentBlessing, opponentBlessing.bases[0].minions[0], 0)).toBe(3);
    });

    it('樵夫的斧子可销毁打在基地上的行动并给予额外行动', () => {
        const core = makeState({
            bases: [
                makeBase({
                    defId: 'base_gingerbread_house',
                    minions: [],
                    ongoingActions: [{ uid: 'ongoing-action', defId: 'grimms_fairy_tales_grimms_blessing', ownerId: '1' }],
                }),
            ],
        });
        const result = invokeRegisteredAbilityContract('grimms_fairy_tales_the_woodsmans_axe', 'onPlay', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            cardUid: 'axe',
            defId: 'grimms_fairy_tales_the_woodsmans_axe',
            baseIndex: 0,
            random: FIXED_RANDOM,
            now: 80,
        });
        const resolved = respondToPromptOption(result.matchState!, option => option.value?.actionUid === 'ongoing-action', 'destroy base action', '0', FIXED_RANDOM);

        expect(resolved.finalState.core.bases[0].ongoingActions).toEqual([]);
        expect(resolved.finalState.core.players['0'].actionLimit).toBe(2);
    });

    it('樵夫的斧子可销毁大灰狼并从牌库额外打出随从到同一基地', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    deck: [makeCard('deck-hansel', 'grimms_fairy_tales_hansel', 'minion', '0')],
                }),
                '1': makePlayer('1'),
            },
            bases: [
                makeBase('base_gingerbread_house', [
                    makeMinion('wolf', 'grimms_fairy_tales_big_bad_wolf', '1', 6),
                ]),
            ],
        });
        core.players['0'].hand.push(makeCard('axe','grimms_fairy_tales_the_woodsmans_axe','action','0'));
        const formal = runCommand(makeMatchState(core), {type:SU_COMMANDS.PLAY_ACTION,playerId:'0',payload:{cardUid:'axe'}}, FIXED_RANDOM);
        expect(formal.success, formal.error).toBe(true);
        const result = {matchState:formal.finalState};
        const destroyedWolf = respondToPromptOption(result.matchState!, option => option.value?.minionUid === 'wolf', 'destroy 大灰狼', '0', FIXED_RANDOM);
        expect(destroyedWolf.finalState.core.bases[0].minions.map(minion => minion.uid)).not.toContain('wolf');

        const played = respondToPromptOption(
            destroyedWolf.finalState,
            option => option.value?.cardUid === 'deck-hansel',
            'play deck minion after 樵夫的斧子',
            '0',
            FIXED_RANDOM,
        );

        expect(played.finalState.core.bases[0].minions.map(minion => minion.uid)).toEqual(['deck-hansel']);
        expect(played.finalState.core.players['0'].deck).toEqual([]);
    });

    it('团队合作在搭档均已在场且牌区没有匹配牌时仍让玩家选随从并提示', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', { hand: [makeCard('teamwork', 'grimms_fairy_tales_teamwork', 'action', '0')] }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_halloween_town', [
                makeMinion('hansel', 'grimms_fairy_tales_hansel', '0', 2),
                makeMinion('gretel', 'grimms_fairy_tales_gretel', '0', 2),
            ])],
        });
        const played = runCommand(makeMatchState(core), {
            type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'teamwork' },
        }, FIXED_RANDOM);
        expect(played.success, played.error).toBe(true);
        const selected = respondToPromptOption(played.finalState, option => option.value?.minionUid === 'hansel', '选择汉瑟', '0', FIXED_RANDOM);
        expect(getSimpleChoicePrompt(selected.finalState)).toMatchObject({
            sourceId: 'grimms_fairy_tales_teamwork_zones', targetType: 'button', buttonIntent: 'known-card-action',
            options: expect.arrayContaining([expect.objectContaining({ displayMode: 'button' })]),
        });
        const result = respondToPromptOption(selected.finalState, option => option.value?.zones?.includes('discard'), '选择弃牌堆', '0', FIXED_RANDOM);
        expect(result.success, result.error).toBe(true);
        expect(result.events.some(event => event.type === SU_EVENTS.ABILITY_FEEDBACK && event.payload.messageKey === 'feedback.teamwork_no_matching_minion')).toBe(true);
        expect(result.finalState.core.bases[0].minions).toHaveLength(2);
    });

    it('团队合作可按所选随从能力文字中的名字检索并额外打出匹配随从', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    deck: [makeCard('deck-gretel', 'grimms_fairy_tales_gretel', 'minion', '0')],
                }),
                '1': makePlayer('1'),
            },
            bases: [
                makeBase('base_gingerbread_house', [
                    makeMinion('hansel', 'grimms_fairy_tales_hansel', '0', 2),
                ]),
                makeBase('base_woodland_cottage'),
            ],
        });
        const result = invokeRegisteredAbilityContract('grimms_fairy_tales_teamwork', 'onPlay', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            cardUid: 'teamwork',
            defId: 'grimms_fairy_tales_teamwork',
            baseIndex: 0,
            random: FIXED_RANDOM,
            now: 82,
        });
        const choseMinion = respondToPromptOption(result.matchState!, option => option.value?.minionUid === 'hansel', 'choose 汉瑟', '0', FIXED_RANDOM);
        const choseZones = respondToPromptOption(choseMinion.finalState, option => option.value?.zones?.length === 1 && option.value.zones[0] === 'deck', '搜索牌库', '0', FIXED_RANDOM);
        const played = respondToPromptOption(
            choseZones.finalState,
            option => option.value?.cardUid === 'deck-gretel' && option.value?.mode === 'play' && option.value?.baseIndex === 1,
            'play matching 格雷特',
            '0',
            FIXED_RANDOM,
        );

        expect(played.finalState.core.bases[1].minions.map(minion => minion.uid)).toEqual(['deck-gretel']);
        expect(played.finalState.core.players['0'].deck).toEqual([]);
    });

    it('团队合作可根据其他派系随从的牌名引用检索匹配随从', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', { deck: [makeCard('guard-copy', 'aladdin_palace_guard', 'minion', '0')] }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_gingerbread_house', [makeMinion('guard-in-play', 'aladdin_palace_guard', '0', 2)])],
        });
        const result = invokeRegisteredAbilityContract('grimms_fairy_tales_teamwork', 'onPlay', {
            state: core, matchState: makeMatchState(core), playerId: '0', cardUid: 'teamwork',
            defId: 'grimms_fairy_tales_teamwork', baseIndex: 0, random: FIXED_RANDOM, now: 82,
        });
        expect(result.matchState?.sys.interaction?.current).toBeTruthy();
        const selected = respondToPromptOption(result.matchState!, option => option.value?.minionUid === 'guard-in-play', '选择王宫守卫', '0', FIXED_RANDOM);
        const zones = respondToPromptOption(selected.finalState, option => option.value?.zones?.length === 1 && option.value.zones[0] === 'deck', '搜索牌库', '0', FIXED_RANDOM);
        const returned = respondToPromptOption(zones.finalState, option => option.value?.cardUid === 'guard-copy' && option.value?.mode === 'toHand', '检索王宫守卫', '0', FIXED_RANDOM);
        expect(returned.success, returned.error).toBe(true);
        expect(returned.finalState.core.players['0'].hand.map(card => card.uid)).toContain('guard-copy');
    });

    it('团队合作只搜索选定牌区，搜索牌库后即使没有找到也洗牌', () => {
        const random = { ...FIXED_RANDOM, shuffle: <T>(cards: T[]) => [...cards].reverse() };
        const core = makeState({
            players: {
                '0': makePlayer('0', { deck: [
                    makeCard('first', 'grimms_fairy_tales_hansel', 'minion', '0'),
                    makeCard('second', 'grimms_fairy_tales_red_riding_hood', 'minion', '0'),
                ] }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_gingerbread_house', [makeMinion('hansel', 'grimms_fairy_tales_hansel', '0', 2)])],
        });
        const result = invokeRegisteredAbilityContract('grimms_fairy_tales_teamwork', 'onPlay', {
            state: core, matchState: makeMatchState(core), playerId: '0', cardUid: 'teamwork',
            defId: 'grimms_fairy_tales_teamwork', baseIndex: 0, random, now: 82,
        });
        const selected = respondToPromptOption(result.matchState!, option => option.value?.minionUid === 'hansel', '选择汉瑟', '0', random);
        const searched = respondToPromptOption(selected.finalState, option => option.value?.zones?.length === 1 && option.value.zones[0] === 'deck', '搜索牌库', '0', random);
        expect(searched.finalState.core.players['0'].deck.map(card => card.uid)).toEqual(['second', 'first']);
        expect(searched.events.some(event => event.type === SU_EVENTS.ABILITY_FEEDBACK)).toBe(true);

        const discardOnly = respondToPromptOption(selected.finalState, option => option.value?.zones?.length === 1 && option.value.zones[0] === 'discard', '只搜索弃牌堆', '0', random);
        expect(discardOnly.finalState.core.players['0'].deck.map(card => card.uid)).toEqual(['first', 'second']);
        expect(discardOnly.events.some(event => event.type === SU_EVENTS.DECK_REORDERED)).toBe(false);
    });

    it('团队合作按同名规则找到俄国童话搭档的 POD 版本', () => {
        const core = makeState({ players: {
            '0': makePlayer('0', { discard: [makeCard('birch-pod', 'russian_fairy_tales_the_birch_pod', 'minion', '0')] }),
            '1': makePlayer('1'),
        }, bases: [makeBase('base_gingerbread_house', [makeMinion('woman', 'russian_fairy_tales_the_birch_woman', '0', 4)])] });
        const result = invokeRegisteredAbilityContract('grimms_fairy_tales_teamwork', 'onPlay', {
            state: core, matchState: makeMatchState(core), playerId: '0', cardUid: 'teamwork',
            defId: 'grimms_fairy_tales_teamwork', baseIndex: 0, random: FIXED_RANDOM, now: 82,
        });
        const selected = respondToPromptOption(result.matchState!, option => option.value?.minionUid === 'woman', '选择白桦木女神', '0', FIXED_RANDOM);
        const zones = respondToPromptOption(selected.finalState, option => option.value?.zones?.length === 1 && option.value.zones[0] === 'discard', '搜索弃牌堆', '0', FIXED_RANDOM);
        const returned = respondToPromptOption(zones.finalState, option => option.value?.cardUid === 'birch-pod' && option.value?.mode === 'toHand', '检索白桦木', '0', FIXED_RANDOM);
        expect(returned.finalState.core.players['0'].hand.map(card => card.uid)).toContain('birch-pod');
    });

    it('团队合作按用户裁定的木兰原卡图不把“这个角色”当成名字', () => {
        const core = makeState({ players: {
            '0': makePlayer('0', { discard: [makeCard('mulan-copy', 'mulan_mulan', 'minion', '0')] }),
            '1': makePlayer('1'),
        }, bases: [makeBase('base_gingerbread_house', [makeMinion('mulan', 'mulan_mulan', '0', 5)])] });
        const result = invokeRegisteredAbilityContract('grimms_fairy_tales_teamwork', 'onPlay', {
            state: core, matchState: makeMatchState(core), playerId: '0', cardUid: 'teamwork',
            defId: 'grimms_fairy_tales_teamwork', baseIndex: 0, random: FIXED_RANDOM, now: 82,
        });
        const selected = respondToPromptOption(result.matchState!, option => option.value?.minionUid === 'mulan', '选择木兰', '0', FIXED_RANDOM);
        expect(selected.events.some(event => event.type === SU_EVENTS.ABILITY_FEEDBACK && event.payload.messageKey === 'feedback.teamwork_no_named_minion')).toBe(true);
        expect(selected.finalState.core.players['0'].discard.map(card => card.uid)).toContain('mulan-copy');
    });

    it('团队合作可按老水手的文字选择另一张同名融合牌作为额外随从打出', () => {
        const core = makeState({ players: {
            '0': makePlayer('0', { discard: [{ uid: 'shellback-copy', defId: 'gi_gerald_shellback', type: 'fusion', owner: '0' }] }),
            '1': makePlayer('1'),
        }, bases: [makeBase('base_gingerbread_house', [makeMinion('shellback', 'gi_gerald_shellback', '0', 2)])] });
        const result = invokeRegisteredAbilityContract('grimms_fairy_tales_teamwork', 'onPlay', {
            state: core, matchState: makeMatchState(core), playerId: '0', cardUid: 'teamwork',
            defId: 'grimms_fairy_tales_teamwork', baseIndex: 0, random: FIXED_RANDOM, now: 82,
        });
        const selected = respondToPromptOption(result.matchState!, option => option.value?.minionUid === 'shellback', '选择老水手', '0', FIXED_RANDOM);
        const zones = respondToPromptOption(selected.finalState, option => option.value?.zones?.length === 1 && option.value.zones[0] === 'discard', '搜索弃牌堆', '0', FIXED_RANDOM);
        const played = respondToPromptOption(zones.finalState, option => option.value?.cardUid === 'shellback-copy' && option.value?.mode === 'play' && option.value?.baseIndex === 0, '额外打出老水手', '0', FIXED_RANDOM);
        expect(played.finalState.core.bases[0].minions.map(minion => minion.uid)).toContain('shellback-copy');
    });

    it.each([
        ['frozen_marshmallow', 'frozen_elsa'], ['frozen_sven', 'frozen_kristoff'],
        ['frozen_anna', 'frozen_elsa'], ['frozen_anna', 'frozen_kristoff'],
        ['frozen_kristoff', 'frozen_anna'], ['frozen_kristoff', 'frozen_sven'],
        ['frozen_elsa', 'frozen_olaf'], ['frozen_elsa', 'frozen_snowgie'],
        ['frozen_elsa', 'frozen_marshmallow'],
        ['ninja_shinobi', 'ninja_shinobi'], ['ninja_shinobi_pod', 'ninja_shinobi'],
        ['dino_war_raptor', 'dino_war_raptor'], ['innsmouth_the_locals', 'innsmouth_the_locals'],
        ['dino_war_raptor_pod', 'dino_war_raptor'], ['innsmouth_the_locals_pod', 'innsmouth_the_locals'],
        ['killer_plant_water_lily', 'killer_plant_water_lily'], ['zombie_tenacious_z', 'zombie_tenacious_z'],
        ['killer_plant_water_lily_pod', 'killer_plant_water_lily'], ['zombie_tenacious_z_pod', 'zombie_tenacious_z'],
        ['skeletons_revenant', 'skeletons_revenant'], ['penguins_disguise_penguin', 'penguins_disguise_penguin'],
        ['magical_girls_white_magicat', 'magical_girls_power_maid'],
        ['magical_girls_black_magicat', 'magical_girls_lunar_captain'],
        ['russian_fairy_tales_the_birch_pod', 'russian_fairy_tales_the_birch_woman'],
        ['russian_fairy_tales_the_birch_woman_pod', 'russian_fairy_tales_the_birch'],
        ['munchkin_thieves_pickpocket', 'munchkin_thieves_pickpocket'],
        ['big_hero_6_microbot_swarm', 'big_hero_6_microbot_swarm'],
        ['beauty_and_the_beast_enchanted_objects', 'beauty_and_the_beast_enchanted_objects'],
        ['all_stars_gelf', 'all_stars_gelf'], ['all_stars_gelf', 'shapeshifters_gelf'],
        ['shapeshifters_gelf_pod', 'all_stars_gelf'], ['goblins_gobbo', 'goblins_gobbo'],
        ['rock_stars_the_monarch', 'rock_stars_groupie'], ['rock_stars_classic_rocker', 'rock_stars_classic_rocker'],
        ['rock_stars_groupie', 'rock_stars_groupie'], ['teens_brain', 'teens_slacker'],
        ['teens_jock', 'teens_prep'], ['teens_prep', 'teens_brain'], ['teens_rebel', 'teens_jock'],
        ['teens_rebel', 'teens_rebel'], ['teens_slacker', 'teens_rebel'],
        ['magical_girls_white_magicat_pod', 'magical_girls_power_maid'],
        ['magical_girls_black_magicat_pod', 'magical_girls_lunar_captain'],
        ['skeletons_revenant_pod', 'skeletons_revenant'], ['masters_of_evil_absorbing_man_pod', 'masters_of_evil_absorbing_man'],
    ])('团队合作检索 %s 能力文字提到的 %s', (sourceDefId, targetDefId) => {
        const core = makeState({ players: {
            '0': makePlayer('0', { discard: [makeCard('target', targetDefId, 'minion', '0')] }),
            '1': makePlayer('1'),
        }, bases: [makeBase('base_gingerbread_house', [makeMinion('source', sourceDefId, '0', 4)])] });
        const result = invokeRegisteredAbilityContract('grimms_fairy_tales_teamwork', 'onPlay', {
            state: core, matchState: makeMatchState(core), playerId: '0', cardUid: 'teamwork',
            defId: 'grimms_fairy_tales_teamwork', baseIndex: 0, random: FIXED_RANDOM, now: 82,
        });
        const selected = respondToPromptOption(result.matchState!, option => option.value?.minionUid === 'source', '选择随从', '0', FIXED_RANDOM);
        const zones = respondToPromptOption(selected.finalState, option => option.value?.zones?.length === 1 && option.value.zones[0] === 'discard', '搜索弃牌堆', '0', FIXED_RANDOM);
        const returned = respondToPromptOption(zones.finalState, option => option.value?.cardUid === 'target' && option.value?.mode === 'toHand', '选择随从入手', '0', FIXED_RANDOM);
        expect(returned.finalState.core.players['0'].hand.map(card => card.uid)).toContain('target');
    });

    it('团队合作也可将匹配的弃牌堆随从加入手牌', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    discard: [makeCard('discard-hood', 'grimms_fairy_tales_red_riding_hood', 'minion', '0')],
                }),
                '1': makePlayer('1'),
            },
            bases: [
                makeBase('base_gingerbread_house', [
                    makeMinion('wolf', 'grimms_fairy_tales_big_bad_wolf', '0', 6),
                ]),
            ],
        });
        const result = invokeRegisteredAbilityContract('grimms_fairy_tales_teamwork', 'onPlay', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            cardUid: 'teamwork',
            defId: 'grimms_fairy_tales_teamwork',
            baseIndex: 0,
            random: FIXED_RANDOM,
            now: 83,
        });
        const choseMinion = respondToPromptOption(result.matchState!, option => option.value?.minionUid === 'wolf', 'choose 大灰狼', '0', FIXED_RANDOM);
        const choseZones = respondToPromptOption(choseMinion.finalState, option => option.value?.zones?.length === 1 && option.value.zones[0] === 'discard', '搜索弃牌堆', '0', FIXED_RANDOM);
        const returned = respondToPromptOption(
            choseZones.finalState,
            option => option.value?.cardUid === 'discard-hood' && option.value?.mode === 'toHand',
            'return matching 小红帽',
            '0',
            FIXED_RANDOM,
        );

        expect(returned.finalState.core.players['0'].hand.map(card => card.uid)).toEqual(['discard-hood']);
        expect(returned.finalState.core.players['0'].discard).toEqual([]);
    });
});
