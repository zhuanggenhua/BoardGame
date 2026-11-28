import { resolveSmashUpHandPromptUiMode } from '../../ui/interactionMode';
import { refreshInteractionOptions } from '../../../../engine/systems/InteractionSystem';
import { beforeEach, describe, expect, it } from 'vitest';
import { initAllAbilities, resetAbilityInit } from '../../abilities';
import { postProcessSystemEvents } from '../../domain';
import { collectTriggers, fireTriggers, hasRegisteredTrigger, isMinionProtected } from '../../domain/ongoingEffects';
import { maybeResolveReactionQueue } from '../../domain/reactionQueue';
import { getEffectiveBreakpoint, getEffectivePower } from '../../domain/ongoingModifiers';
import { SU_COMMANDS, SU_EVENTS } from '../../domain/types';
import { getCardActivatableAbilities } from '../../domain/activationMetadata';
import {
    applyEvents,
    expectRegisteredAbilityContract,
    getFirstPrompt,
    getPromptHandlerData,
    getPromptSourceId,
    getPromptOption,
    getPromptOptions,
    getOptionalSimpleChoicePrompt,
    getPromptsBySourceId,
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

const makeAbilityContext = (
    core: ReturnType<typeof makeState>,
    defId: string,
    cardUid: string,
    baseIndex = 0,
    overrides: Record<string, unknown> = {},
) => ({
    state: core,
    matchState: makeMatchState(core),
    playerId: '0',
    cardUid,
    defId,
    baseIndex,
    random: FIXED_RANDOM,
    now: 10,
    ...overrides,
}) as any;

describe('动作英雄、返时者、异形变体、青少年、怨灵捕手结构注册覆盖', () => {
    beforeEach(() => {
        resetAbilityInit();
        initAllAbilities();
    });

    it('所有已实现能力入口均已注册', () => {
        const registrations = [
            ['action_heroes_all_out_of_bubblegum', 'onPlay'],
            ['action_heroes_collateral_damage', 'onPlay'],
            ['action_heroes_final_stand', 'special'],
            ['action_heroes_friends_through_eternity', 'onPlay'],
            ['action_heroes_get_to_the_choppa', 'onPlay'],
            ['action_heroes_hostage_rescue', 'onPlay'],
            ['action_heroes_kickboxbro', 'special'],
            ['action_heroes_kickboxbro', 'talent'],
            ['action_heroes_pushing_the_limit', 'onPlay'],
            ['action_heroes_slo_mo_attack', 'talent'],
            ['action_heroes_the_right_person', 'onPlay'],
            ['action_heroes_walk_away_slowly', 'special'],
            ['action_heroes_warbro', 'talent'],
            ['backtimers_99_mph', 'onPlay'],
            ['backtimers_alex_p_mcglide', 'onPlay'],
            ['backtimers_alex_p_mcglide', 'talent'],
            ['backtimers_back_from_the_future', 'onPlay'],
            ['backtimers_disrupt_the_space_time_continuum', 'onPlay'],
            ['backtimers_future_almanac', 'onPlay'],
            ['backtimers_future_almanac', 'special'],
            ['backtimers_help_from_the_past', 'onPlay'],
            ['backtimers_help_from_the_past', 'special'],
            ['backtimers_letter_from_another_time', 'onPlay'],
            ['backtimers_letter_from_another_time', 'special'],
            ['backtimers_lifelong_bully', 'onPlay'],
            ['backtimers_lightning_strike', 'onPlay'],
            ['backtimers_lightning_strike', 'special'],
            ['backtimers_sidelined_girlfriend', 'onPlay'],
            ['backtimers_sidelined_girlfriend', 'special'],
            ['backtimers_will_have_to_do', 'onPlay'],
            ['extramorphs_alien_life_form', 'onPlay'],
            ['extramorphs_alien_life_form', 'talent'],
            ['extramorphs_chestbreaker', 'talent'],
            ['extramorphs_close_encounters', 'onPlay'],
            ['extramorphs_distress_call', 'onPlay'],
            ['extramorphs_egg_field', 'onPlay'],
            ['extramorphs_egg_field', 'talent'],
            ['extramorphs_extradrone', 'onPlay'],
            ['extramorphs_five_by_five', 'onPlay'],
            ['extramorphs_game_over_dude', 'onPlay'],
            ['extramorphs_head_grabber', 'talent'],
            ['extramorphs_hive_queen', 'onPlay'],
            ['extramorphs_hive_queen', 'talent'],
            ['extramorphs_nuke_it_from_orbit', 'talent'],
            ['extramorphs_time_to_go', 'onPlay'],
            ['teens_abe_frohman', 'talent'],
            ['teens_brain', 'onPlay'],
            ['teens_brunch_bunch', 'onPlay'],
            ['teens_explosion_at_school', 'onPlay'],
            ['teens_jock', 'onPlay'],
            ['teens_new_kid', 'onPlay'],
            ['teens_prep', 'onPlay'],
            ['teens_principals_office', 'onPlay'],
            ['teens_rebel', 'onPlay'],
            ['teens_slacker', 'onPlay'],
            ['teens_strange_science', 'onPlay'],
            ['wraithrustlers_ancient_sumerian_god', 'onDestroy'],
            ['wraithrustlers_ancient_sumerian_god', 'onPlay'],
            ['wraithrustlers_ancient_sumerian_god', 'talent'],
            ['wraithrustlers_demon_dogs', 'onDestroy'],
            ['wraithrustlers_demon_dogs', 'onPlay'],
            ['wraithrustlers_ectoplasm_one', 'talent'],
            ['wraithrustlers_ellen', 'talent'],
            ['wraithrustlers_funkman', 'special'],
            ['wraithrustlers_librarian_haunt', 'onDestroy'],
            ['wraithrustlers_resurgence', 'onPlay'],
            ['wraithrustlers_resurgence', 'special'],
            ['wraithrustlers_roy', 'onPlay'],
            ['wraithrustlers_slimy', 'onDestroy'],
            ['wraithrustlers_the_tools_and_the_talent', 'onPlay'],
            ['wraithrustlers_unlicensed_nuclear_accelerator', 'talent'],
            ['wraithrustlers_watson', 'onPlay'],
        ] as const;

        for (const [defId, tag] of registrations) {
            expect(expectRegisteredAbilityContract(defId, tag), `${defId}::${tag}`).toBeTypeOf('function');
        }
    });

    it('所有已实现持续触发与基地触发入口均已注册', () => {
        const triggers = [
            ['action_heroes_commandbro', 'onTurnEnd'],
            ['action_heroes_gracie_brones', 'onTurnStart'],
            ['action_heroes_kickboxbro', 'onTurnEnd'],
            ['action_heroes_robobro', 'onMinionMoved'],
            ['action_heroes_robobro', 'onMinionPlayed'],
            ['backtimers_zany_prof', 'onTurnStart'],
            ['base_ancient_crashed_ship', 'onMinionPlayed'],
            ['base_montridge_high', 'onMinionPlayed'],
            ['base_rooftop_portal', 'onCardDestroyed'],
            ['teens_booty_trap', 'onMinionMoved'],
            ['teens_booty_trap', 'onMinionPlayed'],
            ['wraithrustlers_ancient_sumerian_god', 'onCardDestroyed'],
            ['wraithrustlers_demon_dogs', 'onCardDestroyed'],
            ['wraithrustlers_ellen', 'onCardDestroyed'],
            ['wraithrustlers_funkman', 'onCardDestroyed'],
            ['wraithrustlers_librarian_haunt', 'onCardDestroyed'],
            ['wraithrustlers_slimy', 'onCardDestroyed'],
        ] as const;

        for (const [defId, event] of triggers) {
            expect(hasRegisteredTrigger(defId, event), `${defId}::${event}`).toBe(true);
        }
    });
});

describe('动作英雄代表性玩法行为', () => {
    beforeEach(() => {
        resetAbilityInit();
        initAllAbilities();
    });

    it('核心主动能力入口已注册', () => {
        const registrations = [
            ['action_heroes_all_out_of_bubblegum', 'onPlay'],
            ['action_heroes_collateral_damage', 'onPlay'],
            ['action_heroes_final_stand', 'special'],
            ['action_heroes_friends_through_eternity', 'onPlay'],
            ['action_heroes_get_to_the_choppa', 'onPlay'],
            ['action_heroes_hostage_rescue', 'onPlay'],
            ['action_heroes_kickboxbro', 'talent'],
            ['action_heroes_kickboxbro', 'special'],
            ['action_heroes_pushing_the_limit', 'onPlay'],
            ['action_heroes_slo_mo_attack', 'talent'],
            ['action_heroes_the_right_person', 'onPlay'],
            ['action_heroes_walk_away_slowly', 'special'],
            ['action_heroes_warbro', 'talent'],
        ] as const;

        for (const [defId, tag] of registrations) {
            expect(expectRegisteredAbilityContract(defId, tag), `${defId}::${tag}`).toBeTypeOf('function');
        }
    });

    it('孤狼给附着随从 +4；同基地有第二个己方随从时改为 +2', () => {
        const soloCore = makeState({
            bases: [makeBase('base_the_jungle', [
                makeMinion('hero', 'action_heroes_commandbro', '0', 5, {
                    attachedActions: [{ uid: 'lone-wolf', defId: 'action_heroes_lone_wolf', ownerId: '0' }],
                }),
            ])],
        });
        const crowdedCore = makeState({
            bases: [makeBase('base_the_jungle', [
                makeMinion('hero', 'action_heroes_commandbro', '0', 5, {
                    attachedActions: [{ uid: 'lone-wolf', defId: 'action_heroes_lone_wolf', ownerId: '0' }],
                }),
                makeMinion('ally', 'pirate_first_mate', '0', 2),
            ])],
        });

        expect(getEffectivePower(soloCore, soloCore.bases[0].minions[0], 0)).toBe(9);
        expect(getEffectivePower(crowdedCore, crowdedCore.bases[0].minions[0], 0)).toBe(7);
    });

    it('隆布罗只在控制者自己回合、且该基地仅有其一个己方随从时降低临界点', () => {
        const activeSolo = makeState({
            currentPlayerIndex: 0,
            bases: [makeBase('base_the_jungle', [
                makeMinion('rumbro', 'action_heroes_rumbro', '0', 5),
            ])],
        });
        const notOwnerTurn = makeState({
            currentPlayerIndex: 1,
            bases: [makeBase('base_the_jungle', [
                makeMinion('rumbro', 'action_heroes_rumbro', '0', 5),
            ])],
        });
        const withAlly = makeState({
            currentPlayerIndex: 0,
            bases: [makeBase('base_the_jungle', [
                makeMinion('rumbro', 'action_heroes_rumbro', '0', 5),
                makeMinion('ally', 'pirate_first_mate', '0', 2),
            ])],
        });
        const baseline = getEffectiveBreakpoint(makeState({
            bases: [makeBase('base_the_jungle')],
        }), 0);

        expect(getEffectiveBreakpoint(activeSolo, 0)).toBe(baseline - 4);
        expect(getEffectiveBreakpoint(notOwnerTurn, 0)).toBe(baseline);
        expect(getEffectiveBreakpoint(withAlly, 0)).toBe(baseline);
    });

    it('口香糖全力以赴给目标己方随从 +2，并在其是唯一己方随从时授予额外行动', () => {
        const core = makeState({
            bases: [makeBase('base_the_jungle', [
                makeMinion('hero', 'action_heroes_commandbro', '0', 5),
                makeMinion('enemy', 'pirate_first_mate', '1', 2),
            ])],
        });

        const result = invokeRegisteredAbilityContract('action_heroes_all_out_of_bubblegum', 'onPlay', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            cardUid: 'bubblegum',
            defId: 'action_heroes_all_out_of_bubblegum',
            baseIndex: 0,
            targetMinionUid: 'hero',
            random: FIXED_RANDOM,
            now: 10,
        });
        const after = applyEvents(core, result.events);

        expect(after.bases[0].minions.find(minion => minion.uid === 'hero')?.tempPowerModifier).toBe(2);
        expect(after.players['0'].actionLimit).toBe(2);
    });

    it('人质救援创建牌库随从选择，响应后把选中的随从置于牌库顶', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    deck: [
                        makeCard('action-card', 'action_heroes_collateral_damage', 'action', '0'),
                        makeCard('target-minion', 'action_heroes_warbro', 'minion', '0'),
                        makeCard('other-minion', 'action_heroes_commandbro', 'minion', '0'),
                    ],
                }),
                '1': makePlayer('1'),
            },
        });

        const result = invokeRegisteredAbilityContract('action_heroes_hostage_rescue', 'onPlay', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            cardUid: 'rescue',
            defId: 'action_heroes_hostage_rescue',
            baseIndex: 0,
            random: FIXED_RANDOM,
            now: 10,
        });
        expect(result.events).toContainEqual(expect.objectContaining({ type: SU_EVENTS.DECK_INSPECTED }));
        const prompt = getSimpleChoicePrompt(result.matchState!, 'action_heroes_hostage_rescue');
        expect(getPromptOptions(prompt).map((option: any) => option.value?.cardUid)).toEqual(['target-minion', 'other-minion']);

        const resolved = respondToPromptOption(
            result.matchState!,
            (option: any) => option.value?.cardUid === 'other-minion',
            'other minion option',
            '0',
            FIXED_RANDOM,
        );

        expect(resolved.finalState.core.players['0'].deck.map(card => card.uid)).toEqual([
            'other-minion',
            'action-card',
            'target-minion',
        ]);
    });

    it('合适的人选只有一个合格基地时仍必须等待玩家选择', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', { hand: [makeCard('right-person', 'action_heroes_the_right_person', 'action', '0')] }),
                '1': makePlayer('1'),
            },
            bases: [
                makeBase('base_the_jungle', [makeMinion('hero', 'action_heroes_commandbro', '0', 5)]),
                makeBase('base_tar_pits'),
            ],
        });

        const played = runCommand(makeMatchState(core), {
            type: SU_COMMANDS.PLAY_ACTION,
            playerId: '0',
            payload: { cardUid: 'right-person' },
        } as any, FIXED_RANDOM);

        expect(played.success).toBe(true);
        const prompt = getSimpleChoicePrompt(played.finalState, 'action_heroes_the_right_person');
        expect(prompt.autoResolveIfSingle).toBe(false);
        expect(played.finalState.core.players['0'].minionLimit).toBe(1);

        const resolved = respondToPromptOption(played.finalState, option => option.value?.baseIndex === 1, '唯一无己方随从基地', '0', FIXED_RANDOM);
        expect(resolved.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.LIMIT_MODIFIED,
            payload: expect.objectContaining({
                playerId: '0',
                limitType: 'minion',
                delta: 1,
                reason: 'action_heroes_the_right_person',
                restrictToBase: 1,
            }),
        }));
    });

    it('逼近极限逐基地创建选择：可给唯一己方随从 +2 指示物，也可改为抽 1 张', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    deck: [makeCard('drawn-action', 'action_heroes_collateral_damage', 'action', '0')],
                }),
                '1': makePlayer('1'),
            },
            bases: [
                makeBase('base_the_jungle', [
                    makeMinion('solo-a', 'action_heroes_commandbro', '0', 5),
                    makeMinion('enemy-a', 'pirate_first_mate', '1', 2),
                ]),
                makeBase('base_tar_pits', [
                    makeMinion('solo-b', 'action_heroes_warbro', '0', 5),
                ]),
                makeBase('base_ninja_dojo', [
                    makeMinion('crowded-a', 'pirate_first_mate', '0', 2),
                    makeMinion('crowded-b', 'pirate_first_mate', '0', 2),
                ]),
            ],
        });

        const result = invokeRegisteredAbilityContract('action_heroes_pushing_the_limit', 'onPlay', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            cardUid: 'pushing',
            defId: 'action_heroes_pushing_the_limit',
            baseIndex: 0,
            random: FIXED_RANDOM,
            now: 10,
        });
        const firstPrompt = getSimpleChoicePrompt(result.matchState!, 'action_heroes_pushing_the_limit');
        const firstResolved = respondToPromptOption(
            result.matchState!,
            (option: any) => option.value?.mode === 'counters' && option.value?.minionUid === 'solo-a',
            'solo-a counter option',
            '0',
            FIXED_RANDOM,
        );
        const soloA = firstResolved.finalState.core.bases[0].minions.find(minion => minion.uid === 'solo-a');

        expect(getPromptOptions(firstPrompt).map((option: any) => option.value?.mode)).toEqual(['counters', 'draw']);
        expect(soloA?.powerCounters).toBe(2);

        const secondPrompt = getSimpleChoicePrompt(firstResolved.finalState, 'action_heroes_pushing_the_limit');
        const secondResolved = respondToPromptOption(
            firstResolved.finalState,
            (option: any) => option.value?.mode === 'draw' && option.value?.minionUid === 'solo-b',
            'solo-b draw option',
            '0',
            FIXED_RANDOM,
        );

        expect(getPromptOptions(secondPrompt).map((option: any) => option.value?.minionUid)).toEqual(['solo-b', 'solo-b']);
        expect(secondResolved.finalState.core.players['0'].hand.map(card => card.uid)).toEqual(['drawn-action']);
        expect(secondResolved.finalState.core.bases[1].minions.find(minion => minion.uid === 'solo-b')?.powerCounters ?? 0).toBe(0);
    });

    it('战争兄弟天赋在多个合格基地时创建选择，并只降低被选基地临界点', () => {
        const core = makeState({
            bases: [
                makeBase('base_the_jungle', [makeMinion('warbro', 'action_heroes_warbro', '0', 5)]),
                makeBase('base_tar_pits', [makeMinion('ally-1', 'pirate_first_mate', '0', 2)]),
                makeBase('base_ninja_dojo', [makeMinion('ally-2', 'pirate_first_mate', '0', 2)]),
            ],
        });

        const used = runCommand(makeMatchState(core), {
            type: SU_COMMANDS.USE_TALENT,
            playerId: '0',
            payload: { minionUid: 'warbro', baseIndex: 0 },
        } as any, FIXED_RANDOM);

        expect(used.success).toBe(true);
        const prompt = getSimpleChoicePrompt(used.finalState, 'action_heroes_warbro');
        const target = getPromptOption(prompt, (option: any) => option.value?.baseIndex === 2, 'base 2 option');
        const resolved = respondToPromptOption(used.finalState, option => option.id === target.id, 'selected base 2', '0', FIXED_RANDOM);

        expect(getEffectiveBreakpoint(resolved.finalState.core, 1)).toBe(16);
        expect(getEffectiveBreakpoint(resolved.finalState.core, 2)).toBe(15);
    });

    it('战争兄弟只有一个合格基地时仍必须等待玩家选择', () => {
        const core = makeState({
            bases: [
                makeBase('base_the_jungle', [makeMinion('warbro', 'action_heroes_warbro', '0', 5)]),
                makeBase('base_tar_pits', [makeMinion('ally-1', 'pirate_first_mate', '0', 2)]),
            ],
        });

        const used = runCommand(makeMatchState(core), {
            type: SU_COMMANDS.USE_TALENT,
            playerId: '0',
            payload: { minionUid: 'warbro', baseIndex: 0 },
        } as any, FIXED_RANDOM);

        expect(used.success).toBe(true);
        const prompt = getSimpleChoicePrompt(used.finalState, 'action_heroes_warbro');
        expect(prompt.autoResolveIfSingle).toBe(false);
        expect(getEffectiveBreakpoint(used.finalState.core, 1)).toBe(16);

        const resolved = respondToPromptOption(used.finalState, option => option.value?.baseIndex === 1, '唯一战争兄弟目标基地', '0', FIXED_RANDOM);
        expect(getEffectiveBreakpoint(resolved.finalState.core, 1)).toBe(13);
    });

    it('慢动作攻击只保护己方随从免受其他玩家行动影响，不阻止非行动来源或自己的行动', () => {
        const core = makeState({
            bases: [makeBase({
                defId: 'base_the_jungle',
                minions: [makeMinion('hero', 'action_heroes_commandbro', '0', 5)],
                ongoingActions: [{ uid: 'slo-mo', defId: 'action_heroes_slo_mo_attack', ownerId: '0' }],
            })],
        });
        const target = core.bases[0].minions[0];

        expect(isMinionProtected(core, target, 0, '1', 'affect', { sourceKind: 'action' })).toBe(true);
        expect(isMinionProtected(core, target, 0, '1', 'affect', { sourceKind: 'nonAction' })).toBe(false);
        expect(isMinionProtected(core, target, 0, '0', 'affect', { sourceKind: 'action' })).toBe(false);
    });

    it('指挥兄弟在回合结束且自己是该基地唯一己方随从时抽 1 张', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    deck: [makeCard('drawn', 'action_heroes_hostage_rescue', 'action', '0')],
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_the_jungle', [
                makeMinion('commandbro', 'action_heroes_commandbro', '0', 5),
                makeMinion('enemy', 'pirate_first_mate', '1', 2),
            ])],
        });

        const result = fireTriggers(core, 'onTurnEnd', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            baseIndex: 0,
            random: FIXED_RANDOM,
            now: 10,
        });
        const after = applyEvents(core, result.events);

        expect(after.players['0'].hand.map(card => card.uid)).toEqual(['drawn']);
    });

    it('踢拳兄弟回合结束可把一张手牌储存在自己下方', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    hand: [makeCard('stored-action', 'action_heroes_collateral_damage', 'action', '0')],
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_the_jungle', [
                makeMinion('kickboxbro', 'action_heroes_kickboxbro', '0', 5),
            ])],
        });

        const result = fireTriggers(core, 'onTurnEnd', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            baseIndex: 0,
            random: FIXED_RANDOM,
            now: 10,
        });
        const prompt = getSimpleChoicePrompt(result.matchState!, 'action_heroes_kickboxbro_store');
        const resolved = respondToPromptOption(
            result.matchState!,
            (option: any) => option.value?.cardUid === 'stored-action',
            'stored hand action option',
            '0',
            FIXED_RANDOM,
        );

        expect(getPromptOptions(prompt).map((option: any) => option.id)).toEqual(['skip', 'store-0']);
        expect(resolved.finalState.core.players['0'].hand).toEqual([]);
        expect(resolved.finalState.core.players['0'].storedCards).toEqual([
            expect.objectContaining({
                uid: 'stored-action',
                defId: 'action_heroes_collateral_damage',
                storedUnderUid: 'kickboxbro',
                storedUnderDefId: 'action_heroes_kickboxbro',
                reason: 'action_heroes_kickboxbro',
            }),
        ]);
    });

    it('踢拳兄弟天赋选择已储存行动后授予限定额外行动，并可从暂存区真实打出', () => {
        const storedAction = {
            ...makeCard('stored-action', 'action_heroes_collateral_damage', 'action', '0'),
            storedByPlayerId: '0',
            storedUnderUid: 'kickboxbro',
            storedUnderDefId: 'action_heroes_kickboxbro',
            reason: 'action_heroes_kickboxbro',
        };
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    actionsPlayed: 1,
                    actionLimit: 1,
                    storedCards: [storedAction],
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_the_jungle', [
                makeMinion('kickboxbro', 'action_heroes_kickboxbro', '0', 5),
            ])],
        });

        const talent = runCommand(makeMatchState(core), {
            type: SU_COMMANDS.USE_TALENT,
            playerId: '0',
            payload: { minionUid: 'kickboxbro', baseIndex: 0 },
        } as any, FIXED_RANDOM);
        expect(talent.success).toBe(true);

        const prompt = getSimpleChoicePrompt(talent.finalState, 'action_heroes_kickboxbro_play_stored');
        const chosen = respondToPromptOption(
            talent.finalState,
            (option: any) => option.value?.cardUid === 'stored-action',
            'stored action option',
            '0',
            FIXED_RANDOM,
        );
        const limitEvent = chosen.events.find(event => event.type === SU_EVENTS.LIMIT_MODIFIED) as any;
        const extraPrompt = getSimpleChoicePrompt(chosen.finalState, 'smashup_immediate_extra_action');

        expect(getPromptOptions(prompt).map((option: any) => option.id)).toEqual(['skip', 'stored-action-0']);
        expect(limitEvent?.payload).toEqual(expect.objectContaining({
            limitType: 'action',
            playTiming: 'immediate',
            restrictToCardUid: 'stored-action',
            restrictToCardDefId: 'action_heroes_collateral_damage',
        }));
        expect(chosen.finalState.core.players['0'].actionLimit).toBe(1);
        expect(getPromptOptions(extraPrompt).map((option: any) => option.value?.cardUid ?? (option.value?.skip ? 'skip' : undefined))).toEqual([
            'stored-action',
            'skip',
        ]);

        const serializedActionState = JSON.parse(JSON.stringify(chosen.finalState));
        const refreshedAction = refreshInteractionOptions(serializedActionState);
        expect(getPromptOptions(getFirstPrompt(refreshedAction)).some(option => option.value?.cardUid === 'stored-action')).toBe(true);

        const selectedStored = respondToPromptOption(
            chosen.finalState,
            (option: any) => option.value?.cardUid === 'stored-action',
            'play stored action immediately',
            '0',
            FIXED_RANDOM,
        );
        const basePrompt = getSimpleChoicePrompt(selectedStored.finalState, 'smashup_immediate_extra_action_base');
        const played = respondToPromptOption(
            selectedStored.finalState,
            (option: any) => option.value?.baseIndex === 0,
            'choose base for stored action',
            '0',
            FIXED_RANDOM,
        );

        expect(getPromptOptions(basePrompt).some((option: any) => option.value?.baseIndex === 0)).toBe(true);
        expect(played.success).toBe(true);
        expect(played.finalState.core.players['0'].storedCards).toBeUndefined();
        expect(played.finalState.core.players['0'].discard.map(card => card.uid)).toContain('stored-action');
    });

    it('永恒挚友弃一张手牌后授予两个额外行动额度', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    hand: [makeCard('discard-me', 'action_heroes_collateral_damage', 'action', '0')],
                }),
                '1': makePlayer('1'),
            },
        });

        const result = invokeRegisteredAbilityContract('action_heroes_friends_through_eternity', 'onPlay', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            cardUid: 'friends',
            defId: 'action_heroes_friends_through_eternity',
            baseIndex: 0,
            random: FIXED_RANDOM,
            now: 10,
        });
        const prompt = getSimpleChoicePrompt(result.matchState!, 'action_heroes_friends_through_eternity');
        expect(getPromptOptions(prompt).map((option: any) => option.value?.cardUid)).toEqual(['discard-me']);

        const resolved = respondToPromptOption(
            result.matchState!,
            (option: any) => option.value?.cardUid === 'discard-me',
            'discard selected hand card',
            '0',
            FIXED_RANDOM,
        );

        expect(resolved.finalState.core.players['0'].hand).toEqual([]);
        expect(resolved.finalState.core.players['0'].discard.map(card => card.uid)).toEqual(['discard-me']);
        expect(resolved.finalState.core.players['0'].actionLimit).toBe(3);
    });

    it('快上直升机移动唯一己方随从到其他基地，并因此授予额外行动', () => {
        const core = makeState({
            bases: [
                makeBase('base_the_jungle', [
                    makeMinion('hero', 'action_heroes_commandbro', '0', 5),
                    makeMinion('enemy', 'pirate_first_mate', '1', 2),
                ]),
                makeBase('base_tar_pits'),
            ],
        });

        const result = invokeRegisteredAbilityContract('action_heroes_get_to_the_choppa', 'onPlay', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            cardUid: 'choppa',
            defId: 'action_heroes_get_to_the_choppa',
            baseIndex: 0,
            targetMinionUid: 'hero',
            random: FIXED_RANDOM,
            now: 10,
        });
        const prompt = getSimpleChoicePrompt(result.matchState!, 'action_heroes_get_to_the_choppa');
        const resolved = respondToPromptOption(
            result.matchState!,
            (option: any) => option.value?.baseIndex === 1,
            'destination base',
            '0',
            FIXED_RANDOM,
        );

        expect(getPromptOptions(prompt).map((option: any) => option.value?.baseIndex)).toEqual([1]);
        expect(resolved.finalState.core.bases[0].minions.map(minion => minion.uid)).toEqual(['enemy']);
        expect(resolved.finalState.core.bases[1].minions.map(minion => minion.uid)).toEqual(['hero']);
        expect(resolved.finalState.core.players['0'].actionLimit).toBe(2);
    });

    it('最后一搏在计分前摧毁其他每名玩家一个印刷力量 3 或更低的随从', () => {
        const core = makeState({
            bases: [makeBase('base_the_jungle', [
                makeMinion('hero', 'action_heroes_commandbro', '0', 5),
                makeMinion('weak-enemy', 'pirate_first_mate', '1', 2),
                makeMinion('strong-enemy', 'action_heroes_commandbro', '1', 5),
            ])],
        });

        const result = invokeRegisteredAbilityContract('action_heroes_final_stand', 'special', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            cardUid: 'final-stand',
            defId: 'action_heroes_final_stand',
            baseIndex: 0,
            targetBaseIndex: 0,
            random: FIXED_RANDOM,
            now: 10,
        });
        expect(result.events).toEqual([]);
        const prompt = getSimpleChoicePrompt(result.matchState!, 'action_heroes_final_stand');
        expect(prompt.autoResolveIfSingle).toBe(false);
        const resolved = respondToPromptOption(
            result.matchState!,
            option => option.value?.minionUid === 'weak-enemy',
            'final stand single weak enemy',
            '0',
            FIXED_RANDOM,
        );
        const after = resolved.finalState.core;

        expect(resolved.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.MINION_DESTROYED,
            payload: expect.objectContaining({ minionUid: 'weak-enemy' }),
        }));
        expect(after.bases[0].minions.map(minion => minion.uid)).toEqual(['hero', 'strong-enemy']);
    });

    it('最后一搏同一对手有多个合格随从时按玩家选择摧毁', () => {
        const core = makeState({
            bases: [makeBase('base_the_jungle', [
                makeMinion('hero', 'action_heroes_commandbro', '0', 5),
                makeMinion('weak-a', 'pirate_first_mate', '1', 2),
                makeMinion('weak-b', 'pirate_first_mate', '1', 2),
            ])],
        });

        const result = invokeRegisteredAbilityContract('action_heroes_final_stand', 'special', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            cardUid: 'final-stand',
            defId: 'action_heroes_final_stand',
            baseIndex: 0,
            targetBaseIndex: 0,
            random: FIXED_RANDOM,
            now: 11,
        });
        const prompt = getSimpleChoicePrompt(result.matchState!, 'action_heroes_final_stand');
        expect(getPromptOptions(prompt).map((option: any) => option.value?.minionUid)).toEqual(['weak-a', 'weak-b']);
        const resolved = respondToPromptOption(
            result.matchState!,
            option => option.value?.minionUid === 'weak-b',
            'final stand chosen weak enemy',
            '0',
            FIXED_RANDOM,
        );

        expect(resolved.finalState.core.bases[0].minions.map(minion => minion.uid)).toEqual(['hero', 'weak-a']);
    });

    it('慢慢走开在计分后选择己方随从返回拥有者手牌', () => {
        const core = makeState({
            bases: [makeBase('base_the_jungle', [
                makeMinion('hero', 'action_heroes_commandbro', '0', 5),
            ])],
        });

        const result = invokeRegisteredAbilityContract('action_heroes_walk_away_slowly', 'special', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            cardUid: 'walk-away',
            defId: 'action_heroes_walk_away_slowly',
            baseIndex: 0,
            targetBaseIndex: 0,
            random: FIXED_RANDOM,
            now: 10,
        });
        const resolved = respondToPromptOption(
            result.matchState!,
            (option: any) => option.value?.minionUid === 'hero',
            'hero return option',
            '0',
            FIXED_RANDOM,
        );

        expect(resolved.finalState.core.bases[0].minions).toEqual([]);
        expect(resolved.finalState.core.players['0'].hand.map(card => card.uid)).toEqual(['hero']);
    });

    it('格蕾西在己方回合开始且自己是唯一己方随从时加指示物并获得等量临时力量', () => {
        const core = makeState({
            bases: [makeBase('base_the_jungle', [
                makeMinion('gracie', 'action_heroes_gracie_brones', '0', 5, { powerCounters: 1 }),
                makeMinion('enemy', 'pirate_first_mate', '1', 2),
            ])],
        });

        const result = fireTriggers(core, 'onTurnStart', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            baseIndex: 0,
            random: FIXED_RANDOM,
            now: 10,
        });
        const after = applyEvents(core, result.events);
        const gracie = after.bases[0].minions.find(minion => minion.uid === 'gracie')!;

        expect(gracie.powerCounters).toBe(2);
        expect(gracie.tempPowerModifier).toBe(2);
    });

    it('格蕾西的“可以”效果由控制者选择接受或跳过，且不满足唯一随从条件时不排队', () => {
        const core = makeState({
            players: { '0': makePlayer('0'), '1': makePlayer('1') },
            bases: [makeBase('base_the_jungle', [
                makeMinion('gracie', 'action_heroes_gracie_brones', '0', 5, { powerCounters: 1 }),
                makeMinion('enemy', 'pirate_first_mate', '1', 2),
            ])],
        });
        const queued = collectTriggers(core, 'onTurnStart', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            baseIndex: 0,
            sourceCardUid: 'gracie',
            sourceDefId: 'action_heroes_gracie_brones',
            sourceControllerId: '0',
            sourceOwnerPlayerId: '0',
            random: FIXED_RANDOM,
            now: 10,
        });
        const trigger = queued?.payload.triggers.find(item => item.sourceDefId === 'action_heroes_gracie_brones');
        expect(trigger?.mandatory).toBe(false);

        const prompted = maybeResolveReactionQueue(
            makeMatchState({ ...core, triggerQueue: queued!.payload.triggers } as any),
            FIXED_RANDOM,
            11,
        );
        const skipped = respondToPromptOption(
            prompted!.state,
            option => option.value?.kind === 'pass',
            '格蕾西跳过可选指示物',
            '0',
            FIXED_RANDOM,
        );
        expect(skipped.finalState.core.bases[0].minions.find(minion => minion.uid === 'gracie'))
            .toEqual(expect.objectContaining({ powerCounters: 1, tempPowerModifier: 0 }));

        const accepted = respondToPromptOption(
            prompted!.state,
            option => option.value?.triggerId === trigger?.id,
            '格蕾西接受可选指示物',
            '0',
            FIXED_RANDOM,
        );
        expect(accepted.finalState.core.bases[0].minions.find(minion => minion.uid === 'gracie'))
            .toEqual(expect.objectContaining({ powerCounters: 2, tempPowerModifier: 2 }));

        const crowdedCore = makeState({
            players: { '0': makePlayer('0'), '1': makePlayer('1') },
            bases: [makeBase('base_the_jungle', [
                makeMinion('gracie', 'action_heroes_gracie_brones', '0', 5),
                makeMinion('ally', 'pirate_first_mate', '0', 2),
            ])],
        });
        expect(collectTriggers(crowdedCore, 'onTurnStart', {
            state: crowdedCore,
            matchState: makeMatchState(crowdedCore),
            playerId: '0',
            baseIndex: 0,
            random: FIXED_RANDOM,
            now: 12,
        })?.payload.triggers.some(item => item.sourceDefId === 'action_heroes_gracie_brones') ?? false).toBe(false);
    });

    it('机器兄弟在其他玩家打出或移动随从到这里后获得 +1 指示物', () => {
        const core = makeState({
            bases: [makeBase('base_the_jungle', [
                makeMinion('robobro', 'action_heroes_robobro', '0', 5),
            ])],
        });

        const result = fireTriggers(core, 'onMinionPlayed', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '1',
            baseIndex: 0,
            random: FIXED_RANDOM,
            now: 10,
        });
        const after = applyEvents(core, result.events);
        const sameController = fireTriggers(core, 'onMinionPlayed', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            baseIndex: 0,
            random: FIXED_RANDOM,
            now: 10,
        });

        expect(after.bases[0].minions.find(minion => minion.uid === 'robobro')?.powerCounters).toBe(1);
        expect(sameController.events).toHaveLength(0);
    });

    it('机器兄弟在对手打出或移动随从到这里后可选择放置指示物，并可跳过', () => {
        const core = makeState({
            players: { '0': makePlayer('0'), '1': makePlayer('1') },
            bases: [
                makeBase('base_the_jungle', [makeMinion('robobro', 'action_heroes_robobro', '0', 5)]),
                makeBase('base_tar_pits'),
            ],
        });
        const played = collectTriggers(core, 'onMinionPlayed', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '1',
            baseIndex: 0,
            triggerMinionUid: 'played-enemy',
            triggerMinionDefId: 'ninja_shinobi',
            random: FIXED_RANDOM,
            now: 20,
        });
        const playedTrigger = played?.payload.triggers.find(item => item.sourceDefId === 'action_heroes_robobro');
        expect(playedTrigger?.mandatory).toBe(false);

        const prompted = maybeResolveReactionQueue(
            makeMatchState({ ...core, triggerQueue: played!.payload.triggers } as any),
            FIXED_RANDOM,
            21,
        );
        const skipped = respondToPromptOption(
            prompted!.state,
            option => option.value?.kind === 'pass',
            '机器兄弟跳过可选指示物',
            '0',
            FIXED_RANDOM,
        );
        expect(skipped.finalState.core.bases[0].minions.find(minion => minion.uid === 'robobro')?.powerCounters ?? 0).toBe(0);

        const accepted = respondToPromptOption(
            prompted!.state,
            option => option.value?.triggerId === playedTrigger?.id,
            '机器兄弟接受可选指示物',
            '0',
            FIXED_RANDOM,
        );
        expect(accepted.finalState.core.bases[0].minions.find(minion => minion.uid === 'robobro')?.powerCounters).toBe(1);

        const moved = collectTriggers(core, 'onMinionMoved', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '1',
            baseIndex: 0,
            moveFromBaseIndex: 1,
            moveToBaseIndex: 0,
            triggerMinionUid: 'moved-enemy',
            triggerMinionDefId: 'ninja_shinobi',
            random: FIXED_RANDOM,
            now: 22,
        });
        const movedTrigger = moved?.payload.triggers.find(item => item.sourceDefId === 'action_heroes_robobro');
        expect(movedTrigger?.mandatory).toBe(false);
        expect(collectTriggers(core, 'onMinionPlayed', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            baseIndex: 0,
            triggerMinionUid: 'own-minion',
            triggerMinionDefId: 'ninja_shinobi',
            random: FIXED_RANDOM,
            now: 23,
        })?.payload.triggers.some(item => item.sourceDefId === 'action_heroes_robobro') ?? false).toBe(false);
    });
});

describe('返时者代表性停滞玩法行为', () => {
    beforeEach(() => {
        resetAbilityInit();
        initAllAbilities();
    });

    it('99 英里选择一张手牌置入停滞并放置 2 个停滞指示物，同时抽 1 张牌', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    hand: [makeCard('target-card', 'backtimers_sidelined_girlfriend', 'minion', '0')],
                    deck: [makeCard('drawn-card', 'backtimers_will_have_to_do', 'action', '0')],
                }),
                '1': makePlayer('1'),
            },
        });

        const result = invokeRegisteredAbilityContract('backtimers_99_mph', 'onPlay', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            cardUid: 'mph',
            defId: 'backtimers_99_mph',
            baseIndex: 0,
            random: FIXED_RANDOM,
            now: 10,
        });
        expect(result.events).toContainEqual(expect.objectContaining({ type: SU_EVENTS.CARDS_DRAWN }));

        const afterDraw = applyEvents(core, result.events);
        const prompted = { ...result.matchState!, core: afterDraw };
        const prompt = getSimpleChoicePrompt(prompted, 'backtimers_99_mph');
        const resolved = respondToPromptOption(
            prompted,
            (option: any) => option.value?.cardUid === 'target-card',
            'stasis target card',
            '0',
            FIXED_RANDOM,
        );

        expect(getPromptOptions(prompt).map((option: any) => option.value?.cardUid)).toEqual(['target-card']);
        expect(resolved.finalState.core.players['0'].hand.map(card => card.uid)).toEqual(['drawn-card']);
        expect(resolved.finalState.core.players['0'].storedCards).toEqual([
            expect.objectContaining({
                uid: 'target-card',
                defId: 'backtimers_sidelined_girlfriend',
                counters: 2,
                reason: 'backtimers_stasis',
                storedUnderDefId: 'backtimers_99_mph',
            }),
        ]);
    });

    it('移除停滞指示物会触发被冷落的女友、未来年鉴和闪电打击的 Special', () => {
        const makeStasis = (uid: string, defId: string, counters: number) => ({
            ...makeCard(uid, defId, 'action', '0'),
            storedByPlayerId: '0',
            counters,
            reason: 'backtimers_stasis',
        });
        const removeCounter = (core: ReturnType<typeof makeState>, cardUid: string, delta = -1) => {
            const matchState = makeMatchState(core);
            matchState.sys.phase = 'playCards';
            const processed = postProcessSystemEvents(core, [{
                type: SU_EVENTS.STORED_CARD_COUNTER_CHANGED,
                payload: { playerId: '0', cardUid, delta, reason: 'test_stasis_removal' },
                timestamp: 11,
            } as any], FIXED_RANDOM, matchState);
            expect(processed.matchState).toBeDefined();
            expect(processed.events.some(event => event.type === SU_EVENTS.TRIGGER_QUEUED)).toBe(true);
            return processed.matchState!;
        };

        const girlfriendCore = makeState({
            players: {
                '0': makePlayer('0', { storedCards: [makeStasis('girlfriend', 'backtimers_sidelined_girlfriend', 1)] as any }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_the_jungle', [makeMinion('ally', 'backtimers_alex_p_mcglide', '0', 4)])],
        });
        const girlfriendRemoval = removeCounter(girlfriendCore, 'girlfriend');
        const girlfriendTrigger = respondToPromptOption(
            girlfriendRemoval,
            option => option.value?.kind === 'trigger' && option.value?.triggerId?.includes('backtimers_sidelined_girlfriend'),
            '被冷落的女友 Special',
            '0',
            FIXED_RANDOM,
        );
        const girlfriendCounter = respondToPromptOption(
            girlfriendTrigger.finalState,
            option => option.value?.minionUid === 'ally',
            '选择获得力量指示物的己方随从',
            '0',
            FIXED_RANDOM,
        );
        expect(girlfriendCounter.finalState.core.bases[0].minions[0].powerCounters).toBe(1);

        const almanacCore = makeState({
            players: {
                '0': makePlayer('0', {
                    storedCards: [makeStasis('almanac', 'backtimers_future_almanac', 1)] as any,
                    deck: [makeCard('drawn', 'backtimers_will_have_to_do', 'action', '0')],
                }),
                '1': makePlayer('1'),
            },
        });
        const almanacRemoval = removeCounter(almanacCore, 'almanac');
        expect(almanacRemoval.core.players['0'].hand.map(card => card.uid)).toContain('drawn');
        expect(getFirstPrompt(almanacRemoval)).toBeUndefined();

        const lightningCore = makeState({
            players: {
                '0': makePlayer('0', { storedCards: [
                    makeStasis('lightning', 'backtimers_lightning_strike', 2),
                    makeStasis('other-stasis', 'backtimers_will_have_to_do', 2),
                ] as any }),
                '1': makePlayer('1'),
            },
        });
        const lightningTriggers = collectTriggers(lightningCore, 'onStoredCardCounterChanged', {
            state: lightningCore,
            matchState: makeMatchState(lightningCore),
            playerId: '0',
            storedCardUid: 'other-stasis',
            stasisCounterDelta: -1,
            random: FIXED_RANDOM,
            now: 11,
        });
        expect(lightningTriggers?.payload.triggers.map(trigger => trigger.sourceDefId)).toContain('backtimers_lightning_strike');
        const lightningRemoval = removeCounter(lightningCore, 'other-stasis');
        const lightningTransfer = respondToPromptOption(
            lightningRemoval,
            option => option.value?.kind === 'trigger' && option.value?.triggerId?.includes('backtimers_lightning_strike'),
            '闪电打击 Special',
            '0',
            FIXED_RANDOM,
        );
        expect(lightningTransfer.finalState.core.players['0'].storedCards?.find(card => card.uid === 'lightning')?.counters).toBe(3);

        const combinedTriggerCore = makeState({
            players: {
                '0': makePlayer('0', {
                    hand: [makeCard('will-do-removal', 'backtimers_will_have_to_do', 'action', '0')],
                    storedCards: [
                        makeStasis('lightning', 'backtimers_lightning_strike', 2),
                        makeStasis('almanac', 'backtimers_future_almanac', 2),
                    ] as any,
                    deck: [makeCard('almanac-draw', 'backtimers_99_mph', 'action', '0')],
                }),
                '1': makePlayer('1'),
            },
        });
        const combinedStart = makeMatchState(combinedTriggerCore);
        combinedStart.sys.phase = 'playCards';
        const playedWillHave = runCommand(combinedStart, {
            type: SU_COMMANDS.PLAY_ACTION,
            playerId: '0',
            payload: { cardUid: 'will-do-removal' },
        } as any, FIXED_RANDOM);
        const chooseStasisBranch = respondToPromptOption(
            playedWillHave.finalState,
            option => option.value?.mode === 'stasis',
            '选择将就一下的停滞分支',
            '0',
            FIXED_RANDOM,
        );
        const combinedRemoval = respondToPromptOption(
            chooseStasisBranch.finalState,
            option => option.value?.cardUid === 'almanac',
            '移除未来年鉴的停滞指示物',
            '0',
            FIXED_RANDOM,
        );
        expect(combinedRemoval.finalState.core.players['0'].hand.map(card => card.uid)).toContain('almanac-draw');
        const combinedLightning = respondToPromptOption(
            combinedRemoval.finalState,
            option => option.value?.kind === 'trigger' && option.value?.triggerId?.includes('backtimers_lightning_strike'),
            '未来年鉴强制抽牌后仍处理闪电打击可选 Special',
            '0',
            FIXED_RANDOM,
        );
        expect(combinedLightning.finalState.core.players['0'].storedCards?.find(card => card.uid === 'lightning')?.counters).toBe(3);

        const multiRemovalCore = makeState({
            players: {
                '0': makePlayer('0', {
                    storedCards: [
                        makeStasis('multi-girlfriend', 'backtimers_sidelined_girlfriend', 2),
                        makeStasis('multi-almanac', 'backtimers_future_almanac', 2),
                        makeStasis('multi-lightning', 'backtimers_lightning_strike', 2),
                        makeStasis('multi-source', 'backtimers_will_have_to_do', 2),
                    ] as any,
                    deck: [
                        makeCard('multi-drawn-1', 'backtimers_99_mph', 'action', '0'),
                        makeCard('multi-drawn-2', 'backtimers_disrupt_the_space_time_continuum', 'action', '0'),
                    ],
                }),
                '1': makePlayer('1'),
            },
        });
        const multiRemovalMatch = makeMatchState(multiRemovalCore);
        multiRemovalMatch.sys.phase = 'playCards';
        const multiRemoval = postProcessSystemEvents(multiRemovalCore, [
            'multi-girlfriend',
            'multi-almanac',
            'multi-source',
        ].map((cardUid, index) => ({
            type: SU_EVENTS.STORED_CARD_COUNTER_CHANGED,
            payload: { playerId: '0', cardUid, delta: -2, reason: 'test_stasis_removal' },
            timestamp: 12 + index,
        } as any)), FIXED_RANDOM, multiRemovalMatch);
        const multiRemovalTriggers = multiRemoval.events
            .filter(event => event.type === SU_EVENTS.TRIGGER_QUEUED)
            .flatMap(event => (event as any).payload.triggers as Array<{ sourceDefId: string; stasisCounterDelta?: number }>);
        const repeatedGirlfriendTriggers = multiRemovalTriggers.filter(trigger => trigger.sourceDefId === 'backtimers_sidelined_girlfriend');
        expect(repeatedGirlfriendTriggers).toHaveLength(2);
        expect(repeatedGirlfriendTriggers.every(trigger => trigger.stasisCounterDelta === -1)).toBe(true);
        expect(multiRemovalTriggers.filter(trigger => trigger.sourceDefId === 'backtimers_future_almanac')).toHaveLength(2);
        expect(multiRemovalTriggers.filter(trigger => trigger.sourceDefId === 'backtimers_lightning_strike')).toHaveLength(6);
        expect(multiRemovalTriggers.filter(trigger => trigger.sourceDefId === 'backtimers_future_almanac')
            .every(trigger => trigger.stasisCounterDelta === -1)).toBe(true);
        expect(multiRemovalTriggers.filter(trigger => trigger.sourceDefId === 'backtimers_lightning_strike')
            .every(trigger => trigger.stasisCounterDelta === -1)).toBe(true);
        const repeatedAlmanacCore = makeState({
            players: {
                '0': makePlayer('0', {
                    storedCards: [makeStasis('repeated-almanac', 'backtimers_future_almanac', 2)] as any,
                    deck: [
                        makeCard('repeated-draw-1', 'backtimers_99_mph', 'action', '0'),
                        makeCard('repeated-draw-2', 'backtimers_disrupt_the_space_time_continuum', 'action', '0'),
                    ],
                }),
                '1': makePlayer('1'),
            },
        });
        const repeatedAlmanacMatch = makeMatchState(repeatedAlmanacCore);
        repeatedAlmanacMatch.sys.phase = 'playCards';
        const repeatedAlmanacRemoval = postProcessSystemEvents(repeatedAlmanacCore, [{
            type: SU_EVENTS.STORED_CARD_COUNTER_CHANGED,
            payload: { playerId: '0', cardUid: 'repeated-almanac', delta: -2, reason: 'test_stasis_removal' },
            timestamp: 15,
        } as any], FIXED_RANDOM, repeatedAlmanacMatch);
        let repeatedAlmanacState = repeatedAlmanacRemoval.matchState!;
        for (let resolution = 0; resolution < 2; resolution += 1) {
            if (repeatedAlmanacState.core.players['0'].hand.some(card => card.uid === `repeated-draw-${resolution + 1}`)) continue;
            const orderPrompt = getFirstPrompt(repeatedAlmanacState);
            expect(getPromptSourceId(orderPrompt)).toBe('smashup_reaction_choose');
            const resolvedTrigger = respondToPromptOption(
                repeatedAlmanacState,
                option => option.value?.kind === 'trigger'
                    && option.value?.triggerId?.includes('backtimers_future_almanac'),
                '选择未来年鉴触发',
                '0',
                FIXED_RANDOM,
            );
            expect(resolvedTrigger.success, resolvedTrigger.error).toBe(true);
            repeatedAlmanacState = resolvedTrigger.finalState;
        }
        expect(repeatedAlmanacState.core.players['0'].hand.map(card => card.uid))
            .toEqual(['repeated-draw-1', 'repeated-draw-2']);
    });

    it('疯狂博士在回合开始可移除一张停滞牌的停滞指示物，并记录本回合最后指示物移除', () => {
        const storedCard = {
            ...makeCard('stasis-card', 'backtimers_future_almanac', 'action', '0'),
            storedByPlayerId: '0',
            counters: 1,
            reason: 'backtimers_stasis',
        };
        const core = makeState({
            turnNumber: 7,
            players: {
                '0': makePlayer('0', { storedCards: [storedCard] as any }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_the_jungle', [
                makeMinion('zany', 'backtimers_zany_prof', '0', 4),
            ])],
        });

        const result = fireTriggers(core, 'onTurnStart', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            baseIndex: 0,
            random: FIXED_RANDOM,
            now: 10,
        });
        const prompt = getSimpleChoicePrompt(result.matchState!, 'backtimers_zany_prof_stasis');
        const resolved = respondToPromptOption(
            result.matchState!,
            (option: any) => option.value?.mode === 'remove' && option.value?.cardUid === 'stasis-card',
            'remove stasis counter',
            '0',
            FIXED_RANDOM,
        );
        const stored = resolved.finalState.core.players['0'].storedCards?.find(card => card.uid === 'stasis-card');

        expect(getPromptOptions(prompt).some((option: any) => option.value?.mode === 'add')).toBe(true);
        expect(stored?.counters).toBe(0);
        expect(stored?.lastStasisCounterRemovedTurn).toBe(7);
        expect(getPromptsBySourceId(resolved.finalState, 'smashup_immediate_extra_action')).toHaveLength(0);
    });

    it('返时者回合开始移除停滞指示物，归零牌留待出牌阶段使用', () => {
        const storedCard = {
            ...makeCard('stasis-minion', 'backtimers_sidelined_girlfriend', 'minion', '0'),
            storedByPlayerId: '0',
            counters: 1,
            reason: 'backtimers_stasis',
        };
        const core = makeState({
            currentPlayerIndex: 1,
            turnNumber: 3,
            players: {
                '0': makePlayer('0', {
                    minionsPlayed: 1,
                    minionLimit: 1,
                    storedCards: [storedCard] as any,
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_the_jungle')],
        });

        const startTurn = runCommand(makeMatchState(core), {
            type: 'ADVANCE_PHASE',
            playerId: '1',
            payload: undefined,
        } as any, FIXED_RANDOM);

        expect(startTurn.success, startTurn.error).toBe(true);
        expect(startTurn.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.STORED_CARD_COUNTER_CHANGED,
            payload: expect.objectContaining({
                playerId: '0',
                cardUid: 'stasis-minion',
                delta: -1,
            }),
        }));
        expect(startTurn.finalState.core.players['0'].storedCards?.find(card => card.uid === 'stasis-minion')?.counters).toBe(0);
        expect(getPromptsBySourceId(startTurn.finalState, 'smashup_immediate_extra_minion')).toHaveLength(0);
    });

    it('回合结束时弃置零指示物停滞牌，保留有指示物的牌', () => {
        const makeStasis = (uid: string, counters: number) => ({
            ...makeCard(uid, 'backtimers_sidelined_girlfriend', 'minion', '0'),
            storedByPlayerId: '0', counters, reason: 'backtimers_stasis',
        });
        const core = makeState({
            currentPlayerIndex: 1, turnNumber: 3,
            players: { '0': makePlayer('0', { storedCards: [makeStasis('ready', 0), makeStasis('waiting', 1)] }), '1': makePlayer('1') },
            bases: [makeBase('base_the_jungle')],
        });
        const ended = runCommand(makeMatchState(core), {
            type: 'ADVANCE_PHASE', playerId: '1', payload: undefined,
        } as any, FIXED_RANDOM);
        expect(ended.success, ended.error).toBe(true);
        expect(ended.finalState.core.players['0'].storedCards?.map(card => card.uid)).toEqual(['waiting']);
        expect(ended.finalState.core.players['0'].discard.map(card => card.uid)).toContain('ready');
    });

    it('未来年鉴从停滞打出时弃置，不额外抽牌', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', { storedCards: [{
                    ...makeCard('almanac', 'backtimers_future_almanac', 'action', '0'),
                    storedByPlayerId: '0', counters: 0, reason: 'backtimers_stasis',
                }], deck: [makeCard('top', 'wizard_neophyte', 'minion', '0')] }),
                '1': makePlayer('1'),
            },
        });
        const played = runCommand(makeMatchState(core), {
            type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'almanac', fromStored: true },
        } as any, FIXED_RANDOM);
        expect(played.success, played.error).toBe(true);
        expect(played.finalState.core.players['0'].discard.map(card => card.uid)).toContain('almanac');
        expect(played.finalState.core.players['0'].deck.map(card => card.uid)).toContain('top');
    });

    it('四人局回合开始只处理当前玩家的多张停滞牌，归零牌留待出牌阶段', () => {
        const makeStasisCard = (
            uid: string,
            defId: string,
            type: 'minion' | 'action',
            owner: string,
            counters: number,
        ) => ({
            ...makeCard(uid, defId, type, owner),
            storedByPlayerId: owner,
            counters,
            reason: 'backtimers_stasis',
        });
        const p0ReleaseA = makeStasisCard('p0-release-a', 'backtimers_sidelined_girlfriend', 'minion', '0', 1);
        const p0ReleaseB = makeStasisCard('p0-release-b', 'backtimers_zany_prof', 'minion', '0', 1);
        const p0ReleaseAction = makeStasisCard('p0-release-action', 'backtimers_future_almanac', 'action', '0', 1);
        const p0Waiting = makeStasisCard('p0-waiting', 'backtimers_lightning_strike', 'action', '0', 2);
        const p1Stasis = makeStasisCard('p1-stasis', 'backtimers_sidelined_girlfriend', 'minion', '1', 1);
        const p2Stasis = makeStasisCard('p2-stasis', 'backtimers_future_almanac', 'action', '2', 1);
        const p3Stasis = makeStasisCard('p3-stasis', 'backtimers_zany_prof', 'minion', '3', 1);
        const core = makeState({
            currentPlayerIndex: 3,
            turnOrder: ['0', '1', '2', '3'],
            turnNumber: 8,
            players: {
                '0': makePlayer('0', {
                    minionsPlayed: 1,
                    minionLimit: 1,
                    actionsPlayed: 1,
                    actionLimit: 1,
                    storedCards: [p0ReleaseA, p0ReleaseB, p0ReleaseAction, p0Waiting] as any,
                }),
                '1': makePlayer('1', { storedCards: [p1Stasis] as any }),
                '2': makePlayer('2', { storedCards: [p2Stasis] as any }),
                '3': makePlayer('3', { storedCards: [p3Stasis] as any }),
            },
            bases: [makeBase('base_the_jungle')],
        });

        const startTurn = runCommand(makeMatchState(core), {
            type: 'ADVANCE_PHASE',
            playerId: '3',
            payload: undefined,
        } as any, FIXED_RANDOM);

        expect(startTurn.success, startTurn.error).toBe(true);
        const counterEvents = startTurn.events.filter(event => event.type === SU_EVENTS.STORED_CARD_COUNTER_CHANGED);
        expect(counterEvents.map((event: any) => event.payload)).toEqual(expect.arrayContaining([
            expect.objectContaining({ playerId: '0', cardUid: 'p0-release-a', delta: -1 }),
            expect.objectContaining({ playerId: '0', cardUid: 'p0-release-b', delta: -1 }),
            expect.objectContaining({ playerId: '0', cardUid: 'p0-release-action', delta: -1 }),
            expect.objectContaining({ playerId: '0', cardUid: 'p0-waiting', delta: -1 }),
        ]));
        expect(counterEvents.map((event: any) => event.payload.playerId)).toEqual(['0', '0', '0', '0']);
        expect(startTurn.finalState.core.players['0'].storedCards?.map(card => [card.uid, card.counters])).toEqual([
            ['p0-release-a', 0],
            ['p0-release-b', 0],
            ['p0-release-action', 0],
            ['p0-waiting', 1],
        ]);
        expect(startTurn.finalState.core.players['1'].storedCards?.[0]?.counters).toBe(1);
        expect(startTurn.finalState.core.players['2'].storedCards?.[0]?.counters).toBe(1);
        expect(startTurn.finalState.core.players['3'].storedCards?.[0]?.counters).toBe(1);

        const minionPrompts = getPromptsBySourceId(startTurn.finalState, 'smashup_immediate_extra_minion');
        const actionPrompts = getPromptsBySourceId(startTurn.finalState, 'smashup_immediate_extra_action');
        expect(minionPrompts).toHaveLength(0);
        expect(actionPrompts).toHaveLength(0);
    });

    it('亚历克斯仅在本回合移除过最后一个停滞指示物后，天赋可给己方随从 +1 指示物', () => {
        const storedCard = {
            ...makeCard('stasis-card', 'backtimers_future_almanac', 'action', '0'),
            storedByPlayerId: '0',
            counters: 0,
            lastStasisCounterRemovedTurn: 3,
            reason: 'backtimers_stasis',
        };
        const core = makeState({
            turnNumber: 3,
            players: {
                '0': makePlayer('0', { storedCards: [storedCard] as any }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_the_jungle', [
                makeMinion('alex', 'backtimers_alex_p_mcglide', '0', 5),
                makeMinion('target', 'backtimers_zany_prof', '0', 4),
            ])],
        });

        const talent = runCommand(makeMatchState(core), {
            type: SU_COMMANDS.USE_TALENT,
            playerId: '0',
            payload: { minionUid: 'alex', baseIndex: 0 },
        } as any, FIXED_RANDOM);
        expect(talent.success).toBe(true);

        const prompt = getSimpleChoicePrompt(talent.finalState, 'backtimers_alex_p_mcglide_counter');
        const resolved = respondToPromptOption(
            talent.finalState,
            (option: any) => option.value?.minionUid === 'target',
            'target minion counter option',
            '0',
            FIXED_RANDOM,
        );

        expect(getPromptOptions(prompt).map((option: any) => option.id)).toContain('skip');
        expect(resolved.finalState.core.bases[0].minions.find(minion => minion.uid === 'target')?.powerCounters).toBe(1);
    });

    it('最后一个停滞指示物移除后卡牌离开停滞区，亚历克斯仍能识别本回合事实', () => {
        const core = makeState({
            turnNumber: 3,
            players: {
                '0': makePlayer('0', { storedCards: [{
                    ...makeCard('released-stasis', 'backtimers_future_almanac', 'action', '0'),
                    storedByPlayerId: '0',
                    counters: 1,
                    reason: 'backtimers_stasis',
                }] as any }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_the_jungle', [
                makeMinion('alex', 'backtimers_alex_p_mcglide', '0', 5),
                makeMinion('target', 'backtimers_zany_prof', '0', 4),
            ])],
        });
        const afterRemoval = applyEvents(core, [
            {
                type: SU_EVENTS.STORED_CARD_COUNTER_CHANGED,
                payload: { playerId: '0', cardUid: 'released-stasis', delta: -1, reason: 'test' },
                timestamp: 10,
            } as any,
            {
                type: SU_EVENTS.STORED_CARD_RELEASED,
                payload: { playerId: '0', cardUid: 'released-stasis', destination: 'discard', reason: 'test' },
                timestamp: 10,
            } as any,
        ]);

        const talent = runCommand(makeMatchState(afterRemoval), {
            type: SU_COMMANDS.USE_TALENT,
            playerId: '0',
            payload: { minionUid: 'alex', baseIndex: 0 },
        } as any, FIXED_RANDOM);
        expect(talent.success, talent.error).toBe(true);
        const prompt = getSimpleChoicePrompt(talent.finalState, 'backtimers_alex_p_mcglide_counter');
        expect(prompt).toBeDefined();
    });

    it('被冷落的女友从手牌打出时可选择把自己放入停滞，也可留在基地', () => {
        const core = makeState({
            players: { '0': makePlayer('0', { hand: [makeCard('sidelined', 'backtimers_sidelined_girlfriend', 'minion', '0')] }), '1': makePlayer('1') },
            bases: [makeBase('base_the_jungle')],
        });
        const played = runCommand(makeMatchState(core), {
            type: SU_COMMANDS.PLAY_MINION, playerId: '0', payload: { cardUid: 'sidelined', baseIndex: 0 },
        } as any, FIXED_RANDOM);
        expect(played.success).toBe(true);
        getSimpleChoicePrompt(played.finalState, 'backtimers_sidelined_girlfriend_store');
        const withAttachment = structuredClone(played.finalState);
        withAttachment.core.bases[0].minions[0].attachedActions.push({ uid: 'attachment', defId: 'wizard_mystic_studies', ownerId: '0' });
        const stored = respondToPromptOption(withAttachment, option => option.value?.store === true, 'store', '0', FIXED_RANDOM);
        expect(stored.finalState.core.players['0'].storedCards).toEqual(expect.arrayContaining([
            expect.objectContaining({ uid: 'sidelined', counters: 1, reason: 'backtimers_stasis' }),
        ]));
        expect(stored.finalState.core.bases[0].minions.some(minion => minion.uid === 'sidelined')).toBe(false);
        expect(stored.finalState.core.players['0'].discard.some(card => card.uid === 'attachment')).toBe(true);
        const skipped = respondToPromptOption(played.finalState, option => option.value?.skip === true, 'skip', '0', FIXED_RANDOM);
        expect(skipped.finalState.core.bases[0].minions.some(minion => minion.uid === 'sidelined')).toBe(true);
    });

    it('被冷落的女友从停滞区作为额外随从打出，并在自己身上放置 +1 指示物', () => {
        const storedCard = {
            ...makeCard('sidelined', 'backtimers_sidelined_girlfriend', 'minion', '0'),
            storedByPlayerId: '0',
            counters: 0,
            reason: 'backtimers_stasis',
        };
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    minionsPlayed: 1,
                    minionLimit: 1,
                    storedCards: [storedCard] as any,
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_the_jungle')],
        });

        const played = runCommand(makeMatchState(core), {
            type: SU_COMMANDS.PLAY_MINION,
            playerId: '0',
            payload: { cardUid: 'sidelined', baseIndex: 0, fromStored: true },
        } as any, FIXED_RANDOM);

        expect(played.success).toBe(true);
        expect(played.finalState.core.players['0'].storedCards).toBeUndefined();
        expect(played.finalState.core.bases[0].minions).toEqual([
            expect.objectContaining({
                uid: 'sidelined',
                defId: 'backtimers_sidelined_girlfriend',
                powerCounters: 1,
                metadata: expect.objectContaining({ playedFrom: 'stored' }),
            }),
        ]);
    });

    it('来自过去的帮助储存弃牌堆牌时必须由玩家选择，不能自动拿第一张', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    hand: [makeCard('help', 'backtimers_help_from_the_past', 'action', '0')],
                    discard: [
                        makeCard('first-discard', 'backtimers_future_almanac', 'action', '0'),
                        makeCard('chosen-discard', 'backtimers_will_have_to_do', 'action', '0'),
                    ],
                }),
                '1': makePlayer('1'),
            },
        });

        const played = runCommand(makeMatchState(core), {
            type: SU_COMMANDS.PLAY_ACTION,
            playerId: '0',
            payload: { cardUid: 'help' },
        } as any, FIXED_RANDOM);

        expect(played.success).toBe(true);
        const prompt = getSimpleChoicePrompt(played.finalState, 'backtimers_help_from_the_past_discard');
        expect(prompt.autoResolveIfSingle).toBe(false);
        expect(getPromptOptions(prompt).map((option: any) => option.value?.cardUid)).toEqual([
            'first-discard',
            'chosen-discard',
        ]);

        const resolved = respondToPromptOption(
            played.finalState,
            option => option.value?.cardUid === 'chosen-discard',
            'chosen discard card to store',
            '0',
            FIXED_RANDOM,
        );

        expect(resolved.finalState.core.players['0'].discard.map(card => card.uid)).toEqual(['first-discard']);
        expect(resolved.finalState.core.players['0'].storedCards).toEqual(expect.arrayContaining([
            expect.objectContaining({ uid: 'help', counters: 3, reason: 'backtimers_stasis' }),
            expect.objectContaining({
                uid: 'chosen-discard',
                storedUnderUid: 'help',
                storedUnderDefId: 'backtimers_help_from_the_past',
            }),
        ]));
    });

    it('帮助牌和信牌由其他效果放入停滞时也触发入停滞 Special', () => {
        const helpCore = makeState({
            players: {
                '0': makePlayer('0', {
                    hand: [
                        makeCard('99-mph-help-source', 'backtimers_99_mph', 'action', '0'),
                        makeCard('help-entered-by-other-effect', 'backtimers_help_from_the_past', 'action', '0'),
                    ],
                    discard: [
                        makeCard('discard-choice-a', 'backtimers_future_almanac', 'action', '0'),
                        makeCard('discard-choice-b', 'backtimers_will_have_to_do', 'action', '0'),
                    ],
                    deck: [makeCard('help-draw', 'backtimers_sidelined_girlfriend', 'minion', '0')],
                }),
                '1': makePlayer('1'),
            },
        });
        const helpSetup = runCommand(makeMatchState(helpCore), {
            type: SU_COMMANDS.PLAY_ACTION,
            playerId: '0',
            payload: { cardUid: '99-mph-help-source' },
        } as any, FIXED_RANDOM);
        const helpStored = respondToPromptOption(
            helpSetup.finalState,
            option => option.value?.cardUid === 'help-entered-by-other-effect',
            '99 MPH 将帮助牌放入停滞',
            '0',
            FIXED_RANDOM,
        );
        expect(getSimpleChoicePrompt(helpStored.finalState, 'backtimers_help_from_the_past_discard')).toBeDefined();
        const helpSpecial = respondToPromptOption(
            helpStored.finalState,
            option => option.value?.cardUid === 'discard-choice-b',
            '帮助牌 Special 选择弃牌堆牌',
            '0',
            FIXED_RANDOM,
        );
        expect(helpSpecial.finalState.core.players['0'].storedCards).toEqual(expect.arrayContaining([
            expect.objectContaining({ uid: 'discard-choice-b', storedUnderUid: 'help-entered-by-other-effect' }),
        ]));

        const letterCore = makeState({
            players: {
                '0': makePlayer('0', {
                    hand: [
                        makeCard('99-mph-letter-source', 'backtimers_99_mph', 'action', '0'),
                        makeCard('letter-entered-by-other-effect', 'backtimers_letter_from_another_time', 'action', '0'),
                    ],
                    deck: [
                        makeCard('letter-draw', 'backtimers_sidelined_girlfriend', 'minion', '0'),
                        makeCard('letter-search-a', 'backtimers_will_have_to_do', 'action', '0'),
                        makeCard('letter-search-b', 'backtimers_lightning_strike', 'action', '0'),
                        makeCard('letter-search-c', 'backtimers_future_almanac', 'action', '0'),
                    ],
                }),
                '1': makePlayer('1'),
            },
        });
        const letterSetup = runCommand(makeMatchState(letterCore), {
            type: SU_COMMANDS.PLAY_ACTION,
            playerId: '0',
            payload: { cardUid: '99-mph-letter-source' },
        } as any, FIXED_RANDOM);
        const letterStored = respondToPromptOption(
            letterSetup.finalState,
            option => option.value?.cardUid === 'letter-entered-by-other-effect',
            '99 MPH 将信牌放入停滞',
            '0',
            FIXED_RANDOM,
        );
        expect(getSimpleChoicePrompt(letterStored.finalState, 'backtimers_letter_from_another_time_deck')).toBeDefined();
        const letterSpecial = respondToPromptOption(
            letterStored.finalState,
            option => option.value?.cardUid === 'letter-search-b',
            '信牌 Special 搜索并储存牌库中的牌',
            '0',
            FIXED_RANDOM,
        );
        expect(letterSpecial.events.some(event => event.type === SU_EVENTS.REVEAL_DECK_TOP)).toBe(true);
        expect(letterSpecial.events.some(event => event.type === SU_EVENTS.DECK_REORDERED)).toBe(true);
        expect(letterSpecial.finalState.core.players['0'].storedCards).toEqual(expect.arrayContaining([
            expect.objectContaining({
                uid: 'letter-search-b',
                storedUnderUid: 'letter-entered-by-other-effect',
                storedUnderDefId: 'backtimers_letter_from_another_time',
            }),
        ]));
        expect(letterSpecial.finalState.core.players['0'].deck.map(card => card.uid)).toEqual([
            'letter-search-a',
            'letter-search-c',
        ]);

        const emptyDeckCore = makeState({
            players: {
                '0': makePlayer('0', {
                    hand: [
                        makeCard('alex-search-source', 'backtimers_alex_p_mcglide', 'minion', '0'),
                        makeCard('letter-with-empty-deck', 'backtimers_letter_from_another_time', 'action', '0'),
                    ],
                    deck: [],
                    discard: [makeCard('reshuffled-search-target', 'backtimers_future_almanac', 'action', '0')],
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_the_jungle')],
        });
        const alexPlayed = runCommand(makeMatchState(emptyDeckCore), {
            type: SU_COMMANDS.PLAY_MINION,
            playerId: '0',
            payload: { cardUid: 'alex-search-source', baseIndex: 0 },
        } as any, FIXED_RANDOM);
        const emptyDeckStored = respondToPromptOption(
            alexPlayed.finalState,
            option => option.value?.cardUid === 'letter-with-empty-deck',
            '亚历克斯将信牌置入停滞',
            '0',
            FIXED_RANDOM,
        );
        expect(emptyDeckStored.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.DECK_RESHUFFLED,
            payload: expect.objectContaining({ playerId: '0', deckUids: ['reshuffled-search-target'] }),
        }));
        const emptyDeckLetterPrompt = getSimpleChoicePrompt(emptyDeckStored.finalState, 'backtimers_letter_from_another_time_deck');
        expect(getPromptOptions(emptyDeckLetterPrompt).map(option => option.value?.cardUid)).toContain('reshuffled-search-target');
        const emptyDeckSearch = respondToPromptOption(
            emptyDeckStored.finalState,
            option => option.value?.cardUid === 'reshuffled-search-target',
            '从弃牌洗入的新牌库中搜索并储存目标',
            '0',
            FIXED_RANDOM,
        );
        expect(emptyDeckSearch.finalState.core.players['0'].storedCards).toEqual(expect.arrayContaining([
            expect.objectContaining({ uid: 'reshuffled-search-target', storedUnderUid: 'letter-with-empty-deck' }),
        ]));
        expect(emptyDeckSearch.finalState.core.players['0'].deck).toHaveLength(0);
    });

    it('一生恶霸优先给已有停滞牌增加指示物；没有停滞牌时把牌库顶置入停滞', () => {
        const existingStasis = {
            ...makeCard('stasis-card', 'backtimers_future_almanac', 'action', '0'),
            storedByPlayerId: '0',
            counters: 1,
            reason: 'backtimers_stasis',
        };
        const withStored = makeState({
            players: {
                '0': makePlayer('0', { storedCards: [existingStasis] as any }),
                '1': makePlayer('1'),
            },
        });

        const increment = invokeRegisteredAbilityContract('backtimers_lifelong_bully', 'onPlay',
            makeAbilityContext(withStored, 'backtimers_lifelong_bully', 'bully'));
        expect(increment.events).toEqual([]);
        const incrementPrompt = getSimpleChoicePrompt(increment.matchState!, 'backtimers_lifelong_bully');
        expect(incrementPrompt.autoResolveIfSingle).toBe(false);
        const chooseStasisMode = respondToPromptOption(
            increment.matchState!,
            option => option.value?.mode === 'stasis',
            '选择给已有停滞牌增加指示物',
            '0',
            FIXED_RANDOM,
        );
        const stasisTargetPrompt = getSimpleChoicePrompt(chooseStasisMode.finalState, 'backtimers_lifelong_bully_stasis');
        expect(getPromptOptions(stasisTargetPrompt).map(option => option.value?.cardUid)).toEqual(['stasis-card']);
        const incrementResolved = respondToPromptOption(
            chooseStasisMode.finalState,
            option => option.value?.cardUid === 'stasis-card',
            'existing stasis card',
            '0',
            FIXED_RANDOM,
        );
        const incremented = incrementResolved.finalState.core;

        expect(incremented.players['0'].storedCards?.find(card => card.uid === 'stasis-card')?.counters).toBe(2);

        const withoutStored = makeState({
            players: {
                '0': makePlayer('0', {
                    deck: [
                        makeCard('top-card', 'backtimers_will_have_to_do', 'action', '0'),
                        makeCard('tail-card', 'backtimers_future_almanac', 'action', '0'),
                    ],
                }),
                '1': makePlayer('1'),
            },
        });
        const storeTop = invokeRegisteredAbilityContract('backtimers_lifelong_bully', 'onPlay',
            makeAbilityContext(withoutStored, 'backtimers_lifelong_bully', 'bully'));
        expect(storeTop.events).toEqual([]);
        const storePrompt = getSimpleChoicePrompt(storeTop.matchState!, 'backtimers_lifelong_bully');
        expect(storePrompt.autoResolveIfSingle).toBe(false);
        const chooseDeckMode = respondToPromptOption(
            storeTop.matchState!,
            option => option.value?.mode === 'deck',
            '选择查看牌库顶两张',
            '0',
            FIXED_RANDOM,
        );
        expect(chooseDeckMode.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.DECK_INSPECTED,
            payload: expect.objectContaining({ count: 2 }),
        }));
        const deckTargetPrompt = getSimpleChoicePrompt(chooseDeckMode.finalState, 'backtimers_lifelong_bully_deck');
        expect(getPromptOptions(deckTargetPrompt).map(option => option.value?.cardUid)).toEqual(['top-card', 'tail-card', undefined]);
        const storeResolved = respondToPromptOption(
            chooseDeckMode.finalState,
            option => option.value?.cardUid === 'top-card',
            'top deck card for stasis',
            '0',
            FIXED_RANDOM,
        );
        const stored = storeResolved.finalState.core;

        expect(stored.players['0'].deck.map(card => card.uid)).toEqual(['tail-card']);
        expect(stored.players['0'].storedCards).toEqual([
            expect.objectContaining({
                uid: 'top-card',
                counters: 2,
                reason: 'backtimers_stasis',
                storedUnderDefId: 'backtimers_lifelong_bully',
            }),
        ]);

        const skipPlacement = respondToPromptOption(
            chooseDeckMode.finalState,
            option => option.value?.skip === true,
            '跳过置入停滞',
            '0',
            FIXED_RANDOM,
        );
        const orderPrompt = getSimpleChoicePrompt(skipPlacement.finalState, 'backtimers_reorder_revealed_cards');
        expect(getPromptOptions(orderPrompt).map(option => option.value?.cardUid)).toEqual(['top-card', 'tail-card']);
        const orderIds = new Map(getPromptOptions(orderPrompt).map(option => [option.value?.cardUid, option.id]));
        const ordered = respondToPromptOptions(
            skipPlacement.finalState,
            [orderIds.get('tail-card')!, orderIds.get('top-card')!],
            '0',
            FIXED_RANDOM,
        );
        expect(ordered.finalState.core.players['0'].deck.map(card => card.uid)).toEqual(['tail-card', 'top-card']);
    });

    it('从未来回来检查牌库顶 3 张，并把牌库顶牌置入停滞', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    deck: [
                        makeCard('future-card', 'backtimers_lightning_strike', 'action', '0'),
                        makeCard('second-card', 'backtimers_future_almanac', 'action', '0'),
                        makeCard('third-card', 'backtimers_will_have_to_do', 'action', '0'),
                        makeCard('fourth-card', 'backtimers_lifelong_bully', 'minion', '0'),
                    ],
                }),
                '1': makePlayer('1'),
            },
        });

        const result = invokeRegisteredAbilityContract('backtimers_back_from_the_future', 'onPlay',
            makeAbilityContext(core, 'backtimers_back_from_the_future', 'back-from-future'));
        const prompt = getSimpleChoicePrompt(result.matchState!, 'backtimers_back_from_the_future');
        expect(prompt.autoResolveIfSingle).toBe(false);

        expect(result.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.DECK_INSPECTED,
            payload: expect.objectContaining({ count: 3 }),
        }));
        expect(result.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.REVEAL_DECK_TOP,
            payload: expect.objectContaining({
                viewerPlayerId: 'all',
                cards: [
                    { uid: 'future-card', defId: 'backtimers_lightning_strike' },
                    { uid: 'second-card', defId: 'backtimers_future_almanac' },
                    { uid: 'third-card', defId: 'backtimers_will_have_to_do' },
                ],
                count: 3,
            }),
        }));
        const resolved = respondToPromptOption(
            result.matchState!,
            option => option.value?.cardUid === 'future-card',
            'future card for stasis',
            '0',
            FIXED_RANDOM,
        );
        const orderPrompt = getSimpleChoicePrompt(resolved.finalState, 'backtimers_reorder_revealed_cards');
        const orderIds = new Map(getPromptOptions(orderPrompt).map(option => [option.value?.cardUid, option.id]));
        expect([...orderIds.keys()]).toEqual(['second-card', 'third-card']);
        const ordered = respondToPromptOptions(
            resolved.finalState,
            [orderIds.get('third-card')!, orderIds.get('second-card')!],
            '0',
            FIXED_RANDOM,
        );
        const after = ordered.finalState.core;
        expect(after.players['0'].deck.map(card => card.uid)).toEqual(['third-card', 'second-card', 'fourth-card']);
        expect(after.players['0'].storedCards).toEqual([
            expect.objectContaining({
                uid: 'future-card',
                counters: 2,
                reason: 'backtimers_stasis',
                storedUnderDefId: 'backtimers_back_from_the_future',
            }),
        ]);

        const skipped = respondToPromptOption(
            result.matchState!,
            option => option.value?.skip === true,
            '不置入停滞',
            '0',
            FIXED_RANDOM,
        );
        const skippedOrder = getSimpleChoicePrompt(skipped.finalState, 'backtimers_reorder_revealed_cards');
        const skippedIds = new Map(getPromptOptions(skippedOrder).map(option => [option.value?.cardUid, option.id]));
        const reorderedAll = respondToPromptOptions(
            skipped.finalState,
            [skippedIds.get('third-card')!, skippedIds.get('future-card')!, skippedIds.get('second-card')!],
            '0',
            FIXED_RANDOM,
        );
        expect(reorderedAll.finalState.core.players['0'].deck.map(card => card.uid)).toEqual([
            'third-card', 'future-card', 'second-card', 'fourth-card',
        ]);
    });

    it('闪电打击从停滞区打出时按停滞指示物降低目标基地临界点', () => {
        const storedCard = {
            ...makeCard('lightning', 'backtimers_lightning_strike', 'action', '0'),
            storedByPlayerId: '0',
            counters: 4,
            reason: 'backtimers_stasis',
        };
        const core = makeState({
            players: {
                '0': makePlayer('0', { storedCards: [storedCard] as any }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_the_jungle')],
        });
        const baseline = getEffectiveBreakpoint(core, 0);

        const result = invokeRegisteredAbilityContract('backtimers_lightning_strike', 'onPlay', {
            ...makeAbilityContext(core, 'backtimers_lightning_strike', 'lightning', 0),
            fromStored: true,
            targetBaseIndex: 0,
        });
        const after = applyEvents(core, result.events);

        expect(result.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.BREAKPOINT_MODIFIED,
            payload: expect.objectContaining({ delta: -4, baseIndex: 0 }),
        }));
        expect(getEffectiveBreakpoint(after, 0)).toBe(baseline - 4);
    });

    it('闪电打击可在仍有停滞指示物时消耗普通行动额度发动并弃置', () => {
        const storedCard = {
            ...makeCard('lightning-use', 'backtimers_lightning_strike', 'action', '0'),
            storedByPlayerId: '0',
            counters: 3,
            reason: 'backtimers_stasis',
        };
        const core = makeState({
            players: {
                '0': makePlayer('0', { storedCards: [storedCard] as any, actionsPlayed: 0, actionLimit: 1 }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_the_jungle')],
        });
        const baseline = getEffectiveBreakpoint(core, 0);

        const used = runCommand(makeMatchState(core), {
            type: SU_COMMANDS.PLAY_ACTION,
            playerId: '0',
            payload: { cardUid: 'lightning-use', fromStored: true, useStasisAction: true, targetBaseIndex: 0 },
        } as any, FIXED_RANDOM);

        expect(used.success, used.error).toBe(true);
        expect(used.finalState.core.players['0'].actionsPlayed).toBe(1);
        expect(used.finalState.core.players['0'].storedCards ?? []).toHaveLength(0);
        expect(used.finalState.core.players['0'].discard.map(card => card.uid)).toContain('lightning-use');
        expect(getEffectiveBreakpoint(used.finalState.core, 0)).toBe(baseline - 3);
        expect(used.events.some(event => event.type === SU_EVENTS.STORED_CARD_COUNTER_CHANGED)).toBe(false);
    });

    it.each([
        ['backtimers_help_from_the_past', 'help-stasis'],
        ['backtimers_letter_from_another_time', 'letter-stasis'],
    ])('%s 从停滞打出后可立即额外打出牌下储存的行动', (defId, storedUid) => {
        const source = {
            ...makeCard(storedUid, defId, 'action', '0'),
            storedByPlayerId: '0',
            counters: 0,
            reason: 'backtimers_stasis',
        };
        const tucked = {
            ...makeCard(`${storedUid}-tucked`, 'backtimers_will_have_to_do', 'action', '0'),
            storedByPlayerId: '0',
            storedUnderUid: storedUid,
            storedUnderDefId: defId,
            reason: defId,
        };
        const core = makeState({
            players: {
                '0': makePlayer('0', { storedCards: [source, tucked] as any, actionsPlayed: 0, actionLimit: 1 }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_the_jungle', [makeMinion(`${storedUid}-target`, 'backtimers_zany_prof', '0', 4)])],
        });
        const playedFromStasis = runCommand(makeMatchState(core), {
            type: SU_COMMANDS.PLAY_ACTION,
            playerId: '0',
            payload: { cardUid: storedUid, fromStored: true },
        } as any, FIXED_RANDOM);
        expect(playedFromStasis.success, playedFromStasis.error).toBe(true);
        expect(playedFromStasis.finalState.core.resolvingActions?.some(entry => entry.card.uid === storedUid)).toBe(true);

        const extraActionPrompt = getSimpleChoicePrompt(playedFromStasis.finalState, 'smashup_immediate_extra_action');
        expect(getPromptOptions(extraActionPrompt).some(option => option.value?.cardUid === tucked.uid)).toBe(true);
        const playedTucked = respondToPromptOption(
            playedFromStasis.finalState,
            option => option.value?.cardUid === tucked.uid,
            '额外打出牌下储存行动',
            '0',
            FIXED_RANDOM,
        );
        expect(playedTucked.success, playedTucked.error).toBe(true);
        expect(getSimpleChoicePrompt(playedTucked.finalState, 'backtimers_will_have_to_do_mode')).toBeDefined();
        expect(playedTucked.finalState.core.resolvingActions?.some(entry => entry.card.uid === tucked.uid)).toBe(true);
        expect(playedTucked.finalState.core.players['0'].actionsPlayed).toBe(0);
    });

    it.each([
        ['backtimers_help_from_the_past', 'help-stasis'],
        ['backtimers_letter_from_another_time', 'letter-stasis'],
    ])('%s 从停滞打出后放弃额外打出时弃置牌下储存的牌', (defId, storedUid) => {
        const source = {
            ...makeCard(storedUid, defId, 'action', '0'),
            storedByPlayerId: '0',
            counters: 0,
            reason: 'backtimers_stasis',
        };
        const tucked = {
            ...makeCard(`${storedUid}-tucked`, 'backtimers_will_have_to_do', 'action', '0'),
            storedByPlayerId: '0',
            storedUnderUid: storedUid,
            storedUnderDefId: defId,
            reason: defId,
        };
        const core = makeState({
            players: {
                '0': makePlayer('0', { storedCards: [source, tucked] as any, actionsPlayed: 0, actionLimit: 1 }),
                '1': makePlayer('1'),
            },
        });
        const playedFromStasis = runCommand(makeMatchState(core), {
            type: SU_COMMANDS.PLAY_ACTION,
            playerId: '0',
            payload: { cardUid: storedUid, fromStored: true },
        } as any, FIXED_RANDOM);
        expect(playedFromStasis.success, playedFromStasis.error).toBe(true);

        const skipped = respondToPromptOption(
            playedFromStasis.finalState,
            option => option.value?.skip === true,
            '放弃额外打出牌下储存的行动',
            '0',
            FIXED_RANDOM,
        );
        expect(skipped.success, skipped.error).toBe(true);
        expect(skipped.finalState.core.players['0'].storedCards).toBeUndefined();
        expect(skipped.finalState.core.players['0'].discard.map(card => card.uid)).toEqual(expect.arrayContaining([
            storedUid,
            tucked.uid,
        ]));
    });

    it('放弃 Help From the Past 给予的牌下随从时弃置该随从', () => {
        const source = {
            ...makeCard('help-minion-host', 'backtimers_help_from_the_past', 'action', '0'),
            storedByPlayerId: '0',
            counters: 0,
            reason: 'backtimers_stasis',
        };
        const tucked = {
            ...makeCard('help-minion-tucked', 'backtimers_lifelong_bully', 'minion', '0'),
            storedByPlayerId: '0',
            storedUnderUid: source.uid,
            storedUnderDefId: source.defId,
            reason: source.defId,
        };
        const core = makeState({
            players: {
                '0': makePlayer('0', { storedCards: [source, tucked] as any, actionsPlayed: 0, actionLimit: 1 }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_the_jungle')],
        });
        const playedFromStasis = runCommand(makeMatchState(core), {
            type: SU_COMMANDS.PLAY_ACTION,
            playerId: '0',
            payload: { cardUid: source.uid, fromStored: true },
        } as any, FIXED_RANDOM);
        expect(playedFromStasis.success, playedFromStasis.error).toBe(true);
        expect(getSimpleChoicePrompt(playedFromStasis.finalState, 'smashup_immediate_extra_minion')).toBeDefined();

        const skipped = respondToPromptOption(
            playedFromStasis.finalState,
            option => option.value?.skip === true,
            '放弃额外打出牌下储存的随从',
            '0',
            FIXED_RANDOM,
        );
        expect(skipped.success, skipped.error).toBe(true);
        expect(skipped.finalState.core.players['0'].storedCards).toBeUndefined();
        expect(skipped.finalState.core.players['0'].discard.map(card => card.uid)).toEqual(expect.arrayContaining([
            source.uid,
            tucked.uid,
        ]));
    });

    it('放弃 Letter From Another Time 给予的选基地行动时弃置该行动', () => {
        const source = {
            ...makeCard('letter-base-host', 'backtimers_letter_from_another_time', 'action', '0'),
            storedByPlayerId: '0',
            counters: 0,
            reason: 'backtimers_stasis',
        };
        const tucked = {
            ...makeCard('letter-base-tucked', 'action_heroes_collateral_damage', 'action', '0'),
            storedByPlayerId: '0',
            storedUnderUid: source.uid,
            storedUnderDefId: source.defId,
            reason: source.defId,
        };
        const core = makeState({
            players: {
                '0': makePlayer('0', { storedCards: [source, tucked] as any, actionsPlayed: 0, actionLimit: 1 }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_the_jungle', [makeMinion('target-minion', 'backtimers_alex_p_mcglide', '1', 2)])],
        });
        const playedFromStasis = runCommand(makeMatchState(core), {
            type: SU_COMMANDS.PLAY_ACTION,
            playerId: '0',
            payload: { cardUid: source.uid, fromStored: true },
        } as any, FIXED_RANDOM);
        expect(playedFromStasis.success, playedFromStasis.error).toBe(true);
        const selectedStored = respondToPromptOption(
            playedFromStasis.finalState,
            option => option.value?.cardUid === tucked.uid,
            '选择牌下储存的行动',
            '0',
            FIXED_RANDOM,
        );
        expect(selectedStored.success, selectedStored.error).toBe(true);
        expect(getSimpleChoicePrompt(selectedStored.finalState, 'smashup_immediate_extra_action_base')).toBeDefined();
        const skipped = respondToPromptOption(
            selectedStored.finalState,
            option => option.value?.skip === true,
            '放弃需要选择基地的额外行动',
            '0',
            FIXED_RANDOM,
        );
        expect(skipped.success, skipped.error).toBe(true);
        expect(skipped.finalState.core.players['0'].storedCards).toBeUndefined();
        expect(skipped.finalState.core.players['0'].discard.map(card => card.uid)).toEqual(expect.arrayContaining([
            source.uid,
            tucked.uid,
        ]));
    });

    it('将就一下没有交互状态时不能自动选择前两个指示物目标', () => {
        const stasisCard = {
            ...makeCard('stasis-card', 'backtimers_future_almanac', 'action', '0'),
            storedByPlayerId: '0',
            counters: 2,
            reason: 'backtimers_stasis',
        };
        const core = makeState({
            players: {
                '0': makePlayer('0', { storedCards: [stasisCard] as any }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_the_jungle', [
                makeMinion('ally-a', 'backtimers_sidelined_girlfriend', '0', 2),
                makeMinion('ally-b', 'backtimers_lifelong_bully', '0', 2),
            ])],
        });

        const result = invokeRegisteredAbilityContract('backtimers_will_have_to_do', 'onPlay', {
            ...makeAbilityContext(core, 'backtimers_will_have_to_do', 'will-do'),
            matchState: undefined,
        });

        expect(result.events).toEqual([]);
    });

    it('将就一下移除最后一个停滞指示物后保留该牌供出牌阶段使用', () => {
        const stasisCard = {
            ...makeCard('stasis-card', 'backtimers_future_almanac', 'action', '0'),
            storedByPlayerId: '0',
            counters: 1,
            reason: 'backtimers_stasis',
        };
        const core = makeState({
            players: {
                '0': makePlayer('0', { storedCards: [stasisCard] as any }),
                '1': makePlayer('1'),
            },
        });

        const result = invokeRegisteredAbilityContract('backtimers_will_have_to_do', 'onPlay', {
            ...makeAbilityContext(core, 'backtimers_will_have_to_do', 'will-do'),
        });
        const modeResolved = respondToPromptOption(
            result.matchState!,
            option => option.value?.mode === 'stasis',
            'remove stasis mode',
            '0',
            FIXED_RANDOM,
        );
        const stasisResolved = respondToPromptOption(
            modeResolved.finalState,
            option => option.value?.cardUid === 'stasis-card',
            'stasis card to release',
            '0',
            FIXED_RANDOM,
        );

        expect(stasisResolved.finalState.core.players['0'].storedCards?.find(card => card.uid === 'stasis-card')?.counters).toBe(0);
        expect(getPromptsBySourceId(stasisResolved.finalState, 'smashup_immediate_extra_action')).toHaveLength(0);
    });

    it('扰乱时空连续体把最多两张其他手牌置入停滞，并按数量放置指示物', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    hand: [
                        makeCard('disrupt', 'backtimers_disrupt_the_space_time_continuum', 'action', '0'),
                        makeCard('target-a', 'backtimers_will_have_to_do', 'action', '0'),
                        makeCard('target-b', 'backtimers_lifelong_bully', 'minion', '0'),
                        makeCard('left-in-hand', 'backtimers_future_almanac', 'action', '0'),
                    ],
                }),
                '1': makePlayer('1'),
            },
        });

        const result = invokeRegisteredAbilityContract('backtimers_disrupt_the_space_time_continuum', 'onPlay',
            makeAbilityContext(core, 'backtimers_disrupt_the_space_time_continuum', 'disrupt'));
        const prompt = getSimpleChoicePrompt(result.matchState!, 'backtimers_disrupt_the_space_time_continuum');
        const selectedOptions = getPromptOptions(prompt)
            .filter((option: any) => ['target-a', 'target-b'].includes(option.value?.cardUid));

        expect(result.events).toEqual([]);
        expect(prompt.autoResolveIfSingle).toBe(false);
        expect(getPromptOptions(prompt).map((option: any) => option.value?.cardUid)).toEqual([
            'target-a',
            'target-b',
            'left-in-hand',
        ]);

        const resolved = respondToPromptOptions(
            result.matchState!,
            selectedOptions.map((option: any) => option.id),
            '0',
            FIXED_RANDOM,
        );

        expect(resolved.finalState.core.players['0'].hand.map(card => card.uid)).toEqual(['disrupt', 'left-in-hand']);
        expect(resolved.finalState.core.players['0'].storedCards).toEqual([
            expect.objectContaining({ uid: 'target-a', counters: 2, reason: 'backtimers_stasis' }),
            expect.objectContaining({ uid: 'target-b', counters: 2, reason: 'backtimers_stasis' }),
        ]);

        const noInteractionResult = invokeRegisteredAbilityContract('backtimers_disrupt_the_space_time_continuum', 'onPlay', {
            ...makeAbilityContext(core, 'backtimers_disrupt_the_space_time_continuum', 'disrupt'),
            matchState: undefined,
        });
        expect(noInteractionResult.events).toEqual([]);
    });
});

describe('异形变体代表性牌库玩法行为', () => {
    beforeEach(() => {
        resetAbilityInit();
        initAllAbilities();
    });

    it('核心主动能力入口已注册', () => {
        const registrations = [
            ['extramorphs_alien_life_form', 'onPlay'],
            ['extramorphs_alien_life_form', 'talent'],
            ['extramorphs_chestbreaker', 'talent'],
            ['extramorphs_egg_field', 'onPlay'],
            ['extramorphs_egg_field', 'talent'],
            ['extramorphs_extradrone', 'onPlay'],
            ['extramorphs_head_grabber', 'talent'],
            ['extramorphs_nuke_it_from_orbit', 'talent'],
        ] as const;

        for (const [defId, tag] of registrations) {
            expect(expectRegisteredAbilityContract(defId, tag), `${defId}::${tag}`).toBeTypeOf('function');
        }
    });

    it('回合开始型天赋由激活数据声明可用前提', () => {
        const talentRequirement = (defId: string) =>
            getCardActivatableAbilities(defId).find(ability =>
                ability.kind === 'talent'
                && ability.zone === 'board'
                && ability.window === 'playCards')?.useRequirement;

        expect(talentRequirement('extramorphs_chestbreaker')).toBe('sourceInPlayAtStartOfTurn');
        expect(talentRequirement('extramorphs_head_grabber')).toBe('attachedToOwnMinionOrSourceInPlayAtStartOfTurn');
        expect(talentRequirement('extramorphs_nuke_it_from_orbit')).toBe('sourceInPlayAtStartOfTurn');
        expect(talentRequirement('extramorphs_egg_field')).toBeUndefined();
    });

    it('近距离接触抽牌后由玩家选择手牌置顶，可选择刚抽到的牌或跳过', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    hand: [
                        makeCard('close', 'extramorphs_close_encounters', 'action', '0'),
                        makeCard('first-hand', 'action_heroes_collateral_damage', 'action', '0'),
                        makeCard('second-hand', 'action_heroes_get_to_the_choppa', 'action', '0'),
                    ],
                    deck: [
                        makeCard('drawn-card', 'action_heroes_hostage_rescue', 'action', '0'),
                        makeCard('tail-card', 'action_heroes_friends_through_eternity', 'action', '0'),
                    ],
                }),
                '1': makePlayer('1'),
            },
        });

        const played = runCommand(makeMatchState(core), {
            type: SU_COMMANDS.PLAY_ACTION,
            playerId: '0',
            payload: { cardUid: 'close' },
        } as any, FIXED_RANDOM);

        expect(played.success).toBe(true);
        expect(played.events).toContainEqual(expect.objectContaining({ type: SU_EVENTS.CARDS_DRAWN }));
        expect(played.events.some(event => event.type === SU_EVENTS.CARD_TO_DECK_TOP)).toBe(false);
        const prompt = getSimpleChoicePrompt(played.finalState, 'extramorphs_close_encounters_hand');
        expect(prompt.autoResolveIfSingle).toBe(false);
        expect(getPromptOptions(prompt).map((option: any) => option.value?.cardUid ?? option.id)).toEqual([
            'skip',
            'first-hand',
            'second-hand',
            'drawn-card',
        ]);

        const selectedDrawn = respondToPromptOption(
            played.finalState,
            option => option.value?.cardUid === 'drawn-card',
            'drawn card top-deck option',
            '0',
            FIXED_RANDOM,
        );
        expect(selectedDrawn.finalState.core.players['0'].deck.map(card => card.uid)).toEqual(['drawn-card', 'tail-card']);
        expect(selectedDrawn.finalState.core.players['0'].hand.map(card => card.uid)).toEqual(['first-hand', 'second-hand']);

        const skipPlayed = runCommand(makeMatchState(core), {
            type: SU_COMMANDS.PLAY_ACTION,
            playerId: '0',
            payload: { cardUid: 'close' },
        } as any, FIXED_RANDOM);
        const skipped = respondToPromptOption(
            skipPlayed.finalState,
            option => option.value?.skip === true,
            'skip top-deck option',
            '0',
            FIXED_RANDOM,
        );
        expect(skipped.events.some(event => event.type === SU_EVENTS.CARD_TO_DECK_TOP)).toBe(false);
        expect(skipped.finalState.core.players['0'].deck.map(card => card.uid)).toEqual(['tail-card']);
        expect(skipped.finalState.core.players['0'].hand.map(card => card.uid)).toEqual(['first-hand', 'second-hand', 'drawn-card']);
    });

    it('五乘五抽牌后由玩家选择五张手牌，并按提交顺序放回牌库顶', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    hand: [
                        makeCard('five-by-five', 'extramorphs_five_by_five', 'action', '0'),
                        makeCard('old-a', 'action_heroes_collateral_damage', 'action', '0'),
                        makeCard('old-b', 'action_heroes_get_to_the_choppa', 'action', '0'),
                    ],
                    deck: [
                        makeCard('drawn-a', 'action_heroes_hostage_rescue', 'action', '0'),
                        makeCard('drawn-b', 'action_heroes_friends_through_eternity', 'action', '0'),
                        makeCard('drawn-c', 'backtimers_future_almanac', 'action', '0'),
                        makeCard('drawn-d', 'teens_babysitter', 'action', '0'),
                        makeCard('drawn-e', 'teens_booty_trap', 'action', '0'),
                        makeCard('tail-card', 'extramorphs_close_encounters', 'action', '0'),
                    ],
                }),
                '1': makePlayer('1'),
            },
        });

        const played = runCommand(makeMatchState(core), {
            type: SU_COMMANDS.PLAY_ACTION,
            playerId: '0',
            payload: { cardUid: 'five-by-five' },
        } as any, FIXED_RANDOM);

        expect(played.success).toBe(true);
        const prompt = getSimpleChoicePrompt(played.finalState, 'extramorphs_five_by_five_order');
        expect(prompt.autoResolveIfSingle).toBe(false);
        expect(getPromptOptions(prompt).map((option: any) => option.value?.cardUid)).toEqual([
            'old-a',
            'old-b',
            'drawn-a',
            'drawn-b',
            'drawn-c',
            'drawn-d',
            'drawn-e',
        ]);
        const idsByCardUid = new Map(getPromptOptions(prompt).map((option: any) => [option.value?.cardUid, option.id]));
        const resolved = respondToPromptOptions(
            played.finalState,
            ['drawn-c', 'old-b', 'drawn-a', 'old-a', 'drawn-b'].map(uid => idsByCardUid.get(uid)!),
            '0',
            FIXED_RANDOM,
        );

        expect(resolved.finalState.core.players['0'].deck.map(card => card.uid)).toEqual([
            'drawn-c',
            'old-b',
            'drawn-a',
            'old-a',
            'drawn-b',
            'tail-card',
        ]);
        expect(resolved.finalState.core.players['0'].hand.map(card => card.uid)).toEqual(['drawn-d', 'drawn-e']);
    });

    it('异形生命体从牌库打出时不消耗普通随从额度，摧毁弱随从并获得 2 个力量指示物', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    minionsPlayed: 1,
                    minionLimit: 1,
                    deck: [makeCard('alien-life', 'extramorphs_alien_life_form', 'minion', '0')],
                    specificExtraMinionPlays: [{ cardUid: 'alien-life', reason: 'test_from_deck' }],
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_the_jungle', [
                makeMinion('weak-enemy', 'pirate_first_mate', '1', 2),
            ])],
        });

        const played = runCommand(makeMatchState(core), {
            type: SU_COMMANDS.PLAY_MINION,
            playerId: '0',
            payload: { cardUid: 'alien-life', baseIndex: 0, fromDeck: true },
        } as any, FIXED_RANDOM);

        expect(played.success).toBe(true);
        expect(played.finalState.core.players['0'].minionsPlayed).toBe(1);
        expect(played.finalState.core.players['0'].deck).toEqual([]);
        const prompt = getSimpleChoicePrompt(played.finalState, 'extramorphs_alien_life_form_destroy');
        expect(prompt.autoResolveIfSingle).toBe(false);
        const resolved = respondToPromptOption(
            played.finalState,
            option => option.value?.minionUid === 'weak-enemy',
            'weak enemy to destroy',
            '0',
            FIXED_RANDOM,
        );
        expect(resolved.finalState.core.players['1'].discard.map(card => card.uid)).toEqual(['weak-enemy']);
        expect(resolved.finalState.core.bases[0].minions).toEqual([
            expect.objectContaining({
                uid: 'alien-life',
                defId: 'extramorphs_alien_life_form',
                powerCounters: 2,
                metadata: expect.objectContaining({ playedFrom: 'deck' }),
            }),
        ]);
    });

    it('额外工蜂从牌库打出时获得指示物，并把自己和弱敌人移到另一基地', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    deck: [makeCard('drone', 'extramorphs_extradrone', 'minion', '0')],
                    specificExtraMinionPlays: [{ cardUid: 'drone', reason: 'test_from_deck' }],
                }),
                '1': makePlayer('1'),
            },
            bases: [
                makeBase('base_the_jungle', [makeMinion('weak-enemy', 'pirate_first_mate', '1', 2)]),
                makeBase('base_tar_pits'),
            ],
        });

        const played = runCommand(makeMatchState(core), {
            type: SU_COMMANDS.PLAY_MINION,
            playerId: '0',
            payload: { cardUid: 'drone', baseIndex: 0, fromDeck: true },
        } as any, FIXED_RANDOM);

        expect(played.success).toBe(true);
        const targetPrompt = getSimpleChoicePrompt(played.finalState, 'extramorphs_extradrone_target');
        expect(targetPrompt.autoResolveIfSingle).toBe(false);
        const targetSelected = respondToPromptOption(
            played.finalState,
            option => option.value?.minionUid === 'weak-enemy',
            'weak enemy to move',
            '0',
            FIXED_RANDOM,
        );
        const basePrompt = getSimpleChoicePrompt(targetSelected.finalState, 'extramorphs_extradrone_base');
        expect(basePrompt.autoResolveIfSingle).toBe(false);
        const baseSelected = respondToPromptOption(
            targetSelected.finalState,
            option => option.value?.baseIndex === 1,
            'enemy destination base',
            '0',
            FIXED_RANDOM,
        );
        const selfPrompt = getSimpleChoicePrompt(baseSelected.finalState, 'extramorphs_extradrone_self');
        expect(selfPrompt.autoResolveIfSingle).toBe(false);
        const selfMoved = respondToPromptOption(
            baseSelected.finalState,
            option => option.value?.targetBaseIndex === 1,
            'move extradrone too',
            '0',
            FIXED_RANDOM,
        );

        expect(selfMoved.finalState.core.bases[0].minions).toEqual([]);
        expect(selfMoved.finalState.core.bases[1].minions.map(minion => minion.uid)).toEqual(['weak-enemy', 'drone']);
        expect(selfMoved.finalState.core.bases[1].minions.find(minion => minion.uid === 'drone')?.powerCounters).toBe(1);
    });

    it('没有额外机会时不能直接提交从牌库打出随从命令', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    deck: [makeCard('alien-life', 'extramorphs_alien_life_form', 'minion', '0')],
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_the_jungle')],
        });

        const played = runCommand(makeMatchState(core), {
            type: SU_COMMANDS.PLAY_MINION,
            playerId: '0',
            payload: { cardUid: 'alien-life', baseIndex: 0, fromDeck: true },
        } as any, FIXED_RANDOM);

        expect(played.success).toBe(false);
        expect(played.error).toBe('没有可从牌库打出该随从的额外机会');
    });

    it('卵场打出时检索抱头虫，并作为额外行动附着到此处弱佣兵', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    hand: [makeCard('egg-field', 'extramorphs_egg_field', 'action', '0')],
                    deck: [makeCard('head-grabber', 'extramorphs_head_grabber', 'action', '0')],
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_the_jungle', [
                makeMinion('host', 'pirate_first_mate', '1', 2),
                makeMinion('too-strong', 'extramorphs_chestbreaker', '0', 4),
            ])],
        });

        const played = runCommand(makeMatchState(core), {
            type: SU_COMMANDS.PLAY_ACTION,
            playerId: '0',
            payload: { cardUid: 'egg-field', targetBaseIndex: 0 },
        } as any, FIXED_RANDOM);

        expect(played.success).toBe(true);
        const headGrabberPrompt = getSimpleChoicePrompt(played.finalState, 'extramorphs_egg_field_head_grabber');
        expect(headGrabberPrompt.autoResolveIfSingle).toBe(false);
        const headGrabberSelected = respondToPromptOption(
            played.finalState,
            option => option.value?.cardUid === 'head-grabber',
            'head grabber to play',
            '0',
            FIXED_RANDOM,
        );
        const targetPrompt = getSimpleChoicePrompt(headGrabberSelected.finalState, 'extramorphs_egg_field_target');
        expect(targetPrompt.autoResolveIfSingle).toBe(false);
        const attached = respondToPromptOption(
            headGrabberSelected.finalState,
            option => option.value?.minionUid === 'host',
            'weak host for head grabber',
            '0',
            FIXED_RANDOM,
        );

        expect(attached.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.ACTION_PLAYED,
            payload: expect.objectContaining({
                cardUid: 'head-grabber',
                defId: 'extramorphs_head_grabber',
                isExtraAction: true,
                targetBaseIndex: 0,
                targetMinionUid: 'host',
            }),
        }));
        expect(attached.finalState.core.players['0'].hand.map(card => card.uid)).toEqual([]);
        expect(attached.finalState.core.players['0'].deck.map(card => card.uid)).toEqual([]);
        expect(attached.finalState.core.bases[0].ongoingActions.map(action => action.uid)).toContain('egg-field');
        expect(attached.finalState.core.bases[0].minions.find(minion => minion.uid === 'host')?.attachedActions)
            .toEqual([expect.objectContaining({ uid: 'head-grabber', defId: 'extramorphs_head_grabber' })]);
        expect(attached.finalState.core.bases[0].minions.find(minion => minion.uid === 'too-strong')?.attachedActions).toEqual([]);
    });

    it('反馈回归：卵场检索抱头虫时不能选择当前力量超过 3 的宿主', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    hand: [makeCard('egg-field', 'extramorphs_egg_field', 'action', '0')],
                    deck: [makeCard('head-grabber', 'extramorphs_head_grabber', 'action', '0')],
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_the_jungle', [
                makeMinion('valid-host', 'pirate_first_mate', '1', 2),
                makeMinion('boosted-host', 'goblins_gobbo', '1', 2, { powerCounters: 3 }),
            ])],
        });

        const played = runCommand(makeMatchState(core), {
            type: SU_COMMANDS.PLAY_ACTION,
            playerId: '0',
            payload: { cardUid: 'egg-field', targetBaseIndex: 0 },
        } as any, FIXED_RANDOM);

        const headGrabberSelected = respondToPromptOption(
            played.finalState,
            option => option.value?.cardUid === 'head-grabber',
            'head grabber to play',
            '0',
            FIXED_RANDOM,
        );
        const targetPrompt = getSimpleChoicePrompt(headGrabberSelected.finalState, 'extramorphs_egg_field_target');
        const targetUids = getPromptOptions(targetPrompt).map(option => option.value?.minionUid);

        expect(targetUids).toContain('valid-host');
        expect(targetUids).not.toContain('boosted-host');
    });

    it('反馈回归：抱头虫直接打出时不能附着到当前力量超过 3 的佣兵', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    hand: [makeCard('head-grabber', 'extramorphs_head_grabber', 'action', '0')],
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_the_jungle', [
                makeMinion('boosted-host', 'goblins_gobbo', '1', 2, { powerCounters: 3 }),
            ])],
        });

        const played = runCommand(makeMatchState(core), {
            type: SU_COMMANDS.PLAY_ACTION,
            playerId: '0',
            payload: { cardUid: 'head-grabber', targetBaseIndex: 0, targetMinionUid: 'boosted-host' },
        } as any, FIXED_RANDOM);

        expect(played.success).toBe(false);
        expect(played.error).toContain('当前力量');
        expect(core.bases[0].minions[0].attachedActions).toEqual([]);
    });

    it('破胸者同回合刚打出时不能使用天赋', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    deck: [
                        makeCard('extradrone', 'extramorphs_extradrone', 'minion', '0'),
                    ],
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_the_jungle', [
                makeMinion('chestbreaker', 'extramorphs_chestbreaker', '0', 2, { playedThisTurn: true }),
            ])],
        });

        const talent = runCommand(makeMatchState(core), {
            type: SU_COMMANDS.USE_TALENT,
            playerId: '0',
            payload: { minionUid: 'chestbreaker', baseIndex: 0 },
        } as any, FIXED_RANDOM);

        expect(talent.success).toBe(false);
        expect(talent.error).toContain('本回合开始时已经位于基地上');
        expect(talent.finalState.core.bases[0].minions.map(minion => minion.uid)).toContain('chestbreaker');
        expect(talent.finalState.core.players['0'].deck.map(card => card.uid)).toEqual(['extradrone']);
    });

    it('破胸者天赋将自身放入牌库底，并授予指定牌库顶随从额外打出机会', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    minionsPlayed: 1,
                    minionLimit: 1,
                    deck: [
                        makeCard('alien-life', 'extramorphs_alien_life_form', 'minion', '0'),
                        makeCard('extradrone', 'extramorphs_extradrone', 'minion', '0'),
                    ],
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_the_jungle', [
                makeMinion('chestbreaker', 'extramorphs_chestbreaker', '0', 2),
            ])],
        });

        const talent = runCommand(makeMatchState(core), {
            type: SU_COMMANDS.USE_TALENT,
            playerId: '0',
            payload: { minionUid: 'chestbreaker', baseIndex: 0 },
        } as any, FIXED_RANDOM);

        expect(talent.success).toBe(true);
        const prompt = getSimpleChoicePrompt(talent.finalState, 'extramorphs_chestbreaker_power');
        expect(prompt.autoResolveIfSingle).toBe(false);
        const resolved = respondToPromptOption(
            talent.finalState,
            option => option.value?.power === 3,
            'chestbreaker chosen power',
            '0',
            FIXED_RANDOM,
        );
        expect(getOptionalSimpleChoicePrompt(resolved.finalState, 'smashup_immediate_extra_minion')).toBeUndefined();
        expect(resolved.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.LIMIT_MODIFIED,
            payload: expect.objectContaining({
                limitType: 'minion',
                playTiming: 'banked',
                specificCardUid: 'extradrone',
                powerMax: 3,
                restrictToBase: 0,
            }),
        }));
        expect(resolved.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.CARD_TO_DECK_BOTTOM,
            payload: expect.objectContaining({
                cardUid: 'chestbreaker',
                defId: 'extramorphs_chestbreaker',
                ownerId: '0',
            }),
        }));
        expect(resolved.finalState.core.players['0'].deck.map(card => card.uid)).toEqual(['extradrone', 'alien-life', 'chestbreaker']);
        expect(resolved.finalState.core.players['0'].specificExtraMinionPlays).toEqual([
            expect.objectContaining({ cardUid: 'extradrone', restrictToBase: 0, powerMax: 3 }),
        ]);
        expect(resolved.finalState.core.bases[0].minions.map(minion => minion.uid)).not.toContain('chestbreaker');

        const played = runCommand(resolved.finalState, {
            type: SU_COMMANDS.PLAY_MINION,
            playerId: '0',
            payload: { cardUid: 'extradrone', baseIndex: 0, fromDeck: true },
        } as any, FIXED_RANDOM);

        expect(played.success).toBe(true);
        expect(played.finalState.core.players['0'].deck.map(card => card.uid)).toEqual(['alien-life', 'chestbreaker']);
        expect(played.finalState.core.players['0'].specificExtraMinionPlays).toBeUndefined();
        expect(played.finalState.core.bases[0].minions.map(minion => minion.uid)).toContain('extradrone');
        expect(played.finalState.core.bases[0].minions.map(minion => minion.uid)).not.toContain('chestbreaker');
        expect(played.finalState.core.bases[0].minions.find(minion => minion.uid === 'extradrone')?.metadata)
            .toEqual(expect.objectContaining({ playedFrom: 'deck' }));
    });

    it('蛋田天赋锁定牌库 2 力随从为额外随从，并可真实从牌库打出', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    minionsPlayed: 1,
                    minionLimit: 1,
                    deck: [
                        makeCard('alien-life', 'extramorphs_alien_life_form', 'minion', '0'),
                        makeCard('chestbreaker', 'extramorphs_chestbreaker', 'minion', '0'),
                    ],
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase({
                defId: 'base_the_jungle',
                ongoingActions: [{ uid: 'egg-field', defId: 'extramorphs_egg_field', ownerId: '0' }],
            })],
        });

        const talent = runCommand(makeMatchState(core), {
            type: SU_COMMANDS.USE_TALENT,
            playerId: '0',
            payload: { ongoingCardUid: 'egg-field', baseIndex: 0 },
        } as any, FIXED_RANDOM);
        expect(talent.success).toBe(true);

        expect(getOptionalSimpleChoicePrompt(talent.finalState, 'smashup_immediate_extra_minion')).toBeUndefined();
        expect(talent.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.LIMIT_MODIFIED,
            payload: expect.objectContaining({
                limitType: 'minion',
                playTiming: 'banked',
                specificCardUid: 'chestbreaker',
                powerMax: 2,
                restrictToBase: 0,
            }),
        }));
        expect(talent.finalState.core.players['0'].deck.map(card => card.uid)).toEqual(['chestbreaker', 'alien-life']);
        expect(talent.finalState.core.players['0'].specificExtraMinionPlays).toEqual([
            expect.objectContaining({ cardUid: 'chestbreaker', restrictToBase: 0, powerMax: 2 }),
        ]);

        const wrongDeckCard = runCommand(talent.finalState, {
            type: SU_COMMANDS.PLAY_MINION,
            playerId: '0',
            payload: { cardUid: 'alien-life', baseIndex: 0, fromDeck: true },
        } as any, FIXED_RANDOM);
        expect(wrongDeckCard.success).toBe(false);
        expect(wrongDeckCard.error).toBe('该额外随从只能打出指定卡牌');

        const played = runCommand(talent.finalState, {
            type: SU_COMMANDS.PLAY_MINION,
            playerId: '0',
            payload: { cardUid: 'chestbreaker', baseIndex: 0, fromDeck: true },
        } as any, FIXED_RANDOM);

        expect(played.success).toBe(true);
        expect(played.finalState.core.players['0'].deck.map(card => card.uid)).toEqual(['alien-life']);
        expect(played.finalState.core.players['0'].specificExtraMinionPlays).toBeUndefined();
        expect(played.finalState.core.bases[0].minions.map(minion => minion.uid)).toContain('chestbreaker');
        expect(played.finalState.core.bases[0].minions.find(minion => minion.uid === 'chestbreaker')?.metadata)
            .toEqual(expect.objectContaining({ playedFrom: 'deck' }));
    });

    it('抱头虫（用户口头抱脸虫）天赋摧毁宿主，并可真实从牌库打出 4 力随从', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    minionsPlayed: 1,
                    minionLimit: 1,
                    deck: [makeCard('chestbreaker', 'extramorphs_chestbreaker', 'minion', '0')],
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_the_jungle', [
                makeMinion('host', 'pirate_first_mate', '1', 2, {
                    attachedActions: [{ uid: 'head-grabber', defId: 'extramorphs_head_grabber', ownerId: '0' }],
                }),
            ])],
        });

        const talent = runCommand(makeMatchState(core), {
            type: SU_COMMANDS.USE_TALENT,
            playerId: '0',
            payload: { ongoingCardUid: 'head-grabber', baseIndex: 0 },
        } as any, FIXED_RANDOM);
        expect(talent.success).toBe(true);

        expect(talent.finalState.core.bases[0].minions).toEqual([]);
        expect(talent.finalState.core.players['1'].discard.map(card => card.uid)).toEqual(['host']);
        expect(getOptionalSimpleChoicePrompt(talent.finalState, 'smashup_immediate_extra_minion')).toBeUndefined();
        expect(talent.finalState.core.players['0'].specificExtraMinionPlays).toEqual([
            expect.objectContaining({ cardUid: 'chestbreaker', restrictToBase: 0, powerMax: 4 }),
        ]);

        const played = runCommand(talent.finalState, {
            type: SU_COMMANDS.PLAY_MINION,
            playerId: '0',
            payload: { cardUid: 'chestbreaker', baseIndex: 0, fromDeck: true },
        } as any, FIXED_RANDOM);

        expect(played.success).toBe(true);
        expect(played.finalState.core.players['0'].deck.map(card => card.uid)).toEqual([]);
        expect(played.finalState.core.bases[0].minions.map(minion => minion.uid)).toEqual(['chestbreaker']);
        expect(played.finalState.core.bases[0].minions.find(minion => minion.uid === 'chestbreaker')?.metadata)
            .toEqual(expect.objectContaining({ playedFrom: 'deck' }));
        expect(talent.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.LIMIT_MODIFIED,
            payload: expect.objectContaining({
                limitType: 'minion',
                playTiming: 'banked',
                specificCardUid: 'chestbreaker',
                powerMax: 4,
                restrictToBase: 0,
            }),
        }));
    });

    it('抱头虫同回合刚打到敌方佣兵时不能使用天赋', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    hand: [makeCard('head-grabber', 'extramorphs_head_grabber', 'action', '0')],
                    deck: [makeCard('chestbreaker', 'extramorphs_chestbreaker', 'minion', '0')],
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_the_jungle', [
                makeMinion('enemy-host', 'pirate_first_mate', '1', 2),
            ])],
        });

        const played = runCommand(makeMatchState(core), {
            type: SU_COMMANDS.PLAY_ACTION,
            playerId: '0',
            payload: { cardUid: 'head-grabber', targetBaseIndex: 0, targetMinionUid: 'enemy-host' },
        } as any, FIXED_RANDOM);
        expect(played.success).toBe(true);

        const talent = runCommand(played.finalState, {
            type: SU_COMMANDS.USE_TALENT,
            playerId: '0',
            payload: { ongoingCardUid: 'head-grabber', baseIndex: 0 },
        } as any, FIXED_RANDOM);

        expect(talent.success).toBe(false);
        expect(talent.error).toContain('本回合开始时已经附着');
        expect(talent.finalState.core.bases[0].minions.find(minion => minion.uid === 'enemy-host')?.attachedActions.map(action => action.uid))
            .toEqual(['head-grabber']);
        expect(talent.finalState.core.players['1'].discard.map(card => card.uid)).toEqual([]);
        expect(talent.finalState.core.players['0'].specificExtraMinionPlays).toBeUndefined();
    });

    it('抱头虫同回合刚打到己方佣兵时仍可使用天赋', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    hand: [makeCard('head-grabber', 'extramorphs_head_grabber', 'action', '0')],
                    deck: [makeCard('chestbreaker', 'extramorphs_chestbreaker', 'minion', '0')],
                    minionsPlayed: 1,
                    minionLimit: 1,
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_the_jungle', [
                makeMinion('own-host', 'pirate_first_mate', '0', 2),
            ])],
        });

        const played = runCommand(makeMatchState(core), {
            type: SU_COMMANDS.PLAY_ACTION,
            playerId: '0',
            payload: { cardUid: 'head-grabber', targetBaseIndex: 0, targetMinionUid: 'own-host' },
        } as any, FIXED_RANDOM);
        expect(played.success).toBe(true);

        const talent = runCommand(played.finalState, {
            type: SU_COMMANDS.USE_TALENT,
            playerId: '0',
            payload: { ongoingCardUid: 'head-grabber', baseIndex: 0 },
        } as any, FIXED_RANDOM);

        expect(talent.success).toBe(true);
        expect(talent.finalState.core.bases[0].minions.map(minion => minion.uid)).not.toContain('own-host');
        expect(talent.finalState.core.players['0'].discard.map(card => card.uid)).toContain('own-host');
        expect(talent.finalState.core.players['0'].specificExtraMinionPlays).toEqual([
            expect.objectContaining({ cardUid: 'chestbreaker', restrictToBase: 0, powerMax: 4 }),
        ]);
    });

    it('从轨道核平同回合刚打到基地时不能使用天赋', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    hand: [makeCard('nuke', 'extramorphs_nuke_it_from_orbit', 'action', '0')],
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_the_jungle', [
                makeMinion('host', 'pirate_first_mate', '1', 2),
            ])],
        });

        const played = runCommand(makeMatchState(core), {
            type: SU_COMMANDS.PLAY_ACTION,
            playerId: '0',
            payload: { cardUid: 'nuke', targetBaseIndex: 0 },
        } as any, FIXED_RANDOM);
        expect(played.success).toBe(true);

        const talent = runCommand(played.finalState, {
            type: SU_COMMANDS.USE_TALENT,
            playerId: '0',
            payload: { ongoingCardUid: 'nuke', baseIndex: 0 },
        } as any, FIXED_RANDOM);

        expect(talent.success).toBe(false);
        expect(talent.error).toContain('本回合开始时已经位于基地上');
        expect(talent.finalState.core.bases[0].defId).toBe('base_the_jungle');
        expect(talent.finalState.core.bases[0].minions.map(minion => minion.uid)).toEqual(['host']);
        expect(talent.finalState.core.bases[0].ongoingActions.map(action => action.uid)).toEqual(['nuke']);
        expect(talent.finalState.core.players['0'].removedFromGame).toBeUndefined();
    });

    it('从轨道核平合法发动后摧毁基地所有牌、补新基地并将本卡放入盒中', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0'),
                '1': makePlayer('1'),
            },
            baseDeck: ['base_tar_pits'],
            bases: [makeBase({
                defId: 'base_the_jungle',
                minions: [makeMinion('host', 'pirate_first_mate', '1', 2)],
                ongoingActions: [
                    { uid: 'nuke', defId: 'extramorphs_nuke_it_from_orbit', ownerId: '0' },
                    { uid: 'egg-field', defId: 'extramorphs_egg_field', ownerId: '0' },
                ],
            })],
        });

        const talent = runCommand(makeMatchState(core), {
            type: SU_COMMANDS.USE_TALENT,
            playerId: '0',
            payload: { ongoingCardUid: 'nuke', baseIndex: 0 },
        } as any, FIXED_RANDOM);

        expect(talent.success).toBe(true);
        expect(talent.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.CARD_REMOVED_FROM_GAME,
            payload: expect.objectContaining({
                playerId: '0',
                cardUid: 'nuke',
                defId: 'extramorphs_nuke_it_from_orbit',
            }),
        }));
        expect(talent.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.BASE_REPLACED,
            payload: expect.objectContaining({
                baseIndex: 0,
                oldBaseDefId: 'base_the_jungle',
                newBaseDefId: 'base_tar_pits',
            }),
        }));
        expect(talent.finalState.core.bases[0].defId).toBe('base_tar_pits');
        expect(talent.finalState.core.bases[0].minions).toEqual([]);
        expect(talent.finalState.core.bases[0].ongoingActions).toEqual([]);
        expect(talent.finalState.core.players['1'].discard.map(card => card.uid)).toEqual(['host']);
        expect(talent.finalState.core.players['0'].discard.map(card => card.uid)).toEqual(['egg-field']);
        expect(talent.finalState.core.players['0'].removedFromGame?.map(card => card.uid)).toEqual(['nuke']);
        expect(talent.finalState.core.baseDeck).toEqual([]);
    });

    it('异形皇后从牌库或弃牌堆检索卵场时必须由玩家选择；天赋让卵场所在基地的敌方随从 -1', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    deck: [
                        makeCard('tail-card', 'extramorphs_game_over_dude', 'action', '0'),
                        makeCard('deck-egg', 'extramorphs_egg_field', 'action', '0'),
                    ],
                    discard: [makeCard('discard-egg', 'extramorphs_egg_field', 'action', '0')],
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase({
                defId: 'base_the_jungle',
                minions: [
                    makeMinion('queen', 'extramorphs_hive_queen', '0', 5),
                    makeMinion('enemy', 'pirate_first_mate', '1', 2),
                ],
                ongoingActions: [{ uid: 'ongoing-egg', defId: 'extramorphs_egg_field', ownerId: '0' }],
            })],
        });

        const onPlay = invokeRegisteredAbilityContract('extramorphs_hive_queen', 'onPlay',
            makeAbilityContext(core, 'extramorphs_hive_queen', 'queen'));
        expect(onPlay.events).toEqual([]);
        const prompt = getSimpleChoicePrompt(onPlay.matchState!, 'extramorphs_hive_queen');
        expect(prompt.autoResolveIfSingle).toBe(false);
        expect(getPromptOptions(prompt).map((option: any) => option.value?.cardUid ?? option.id)).toEqual([
            'skip',
            'deck-egg',
            'discard-egg',
        ]);

        const chosen = respondToPromptOption(
            onPlay.matchState!,
            (option: any) => option.value?.cardUid === 'discard-egg',
            'discard egg field option',
            '0',
            FIXED_RANDOM,
        );
        const afterOnPlay = chosen.finalState.core;

        expect(afterOnPlay.players['0'].hand.map(card => card.uid)).toContain('discard-egg');
        expect(afterOnPlay.players['0'].deck.map(card => card.uid)).toEqual(['tail-card', 'deck-egg']);
        expect(afterOnPlay.players['0'].discard).toEqual([]);

        const talent = invokeRegisteredAbilityContract('extramorphs_hive_queen', 'talent',
            makeAbilityContext(afterOnPlay, 'extramorphs_hive_queen', 'queen'));
        const afterTalent = applyEvents(afterOnPlay, talent.events);
        const enemy = afterTalent.bases[0].minions.find(minion => minion.uid === 'enemy')!;

        expect(getEffectivePower(afterTalent, enemy, 0)).toBe(1);
    });

    it('求救信号移动指定己方随从到另一个基地', () => {
        const core = makeState({
            bases: [
                makeBase('base_the_jungle', [
                    makeMinion('target', 'extramorphs_chestbreaker', '0', 4),
                    makeMinion('queen', 'extramorphs_hive_queen', '0', 5),
                ]),
                makeBase('base_tar_pits'),
            ],
        });

        const result = invokeRegisteredAbilityContract('extramorphs_distress_call', 'onPlay', {
            ...makeAbilityContext(core, 'extramorphs_distress_call', 'distress', 0),
            targetMinionUid: 'target',
        });
        expect(result.events).toEqual([]);
        const minionPrompt = getSimpleChoicePrompt(result.matchState!, 'extramorphs_distress_call_minion');
        expect(minionPrompt.autoResolveIfSingle).toBe(false);
        const minionSelected = respondToPromptOption(
            result.matchState!,
            option => option.value?.minionUid === 'target',
            'distress call minion',
            '0',
            FIXED_RANDOM,
        );
        const basePrompt = getSimpleChoicePrompt(minionSelected.finalState, 'extramorphs_distress_call_base');
        expect(basePrompt.autoResolveIfSingle).toBe(false);
        const moved = respondToPromptOption(
            minionSelected.finalState,
            option => option.value?.baseIndex === 1,
            'distress call destination base',
            '0',
            FIXED_RANDOM,
        );
        const after = moved.finalState.core;

        expect(after.bases[0].minions.map(minion => minion.uid)).toEqual(['queen']);
        expect(after.bases[1].minions.map(minion => minion.uid)).toEqual(['target']);
    });

    it('游戏结束了伙计由玩家选择基地和小于 5 的力量，再暂存指定随从机会', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    deck: [
                        makeCard('alien-life', 'extramorphs_alien_life_form', 'minion', '0'),
                        makeCard('extradrone', 'extramorphs_extradrone', 'minion', '0'),
                        makeCard('chestbreaker', 'extramorphs_chestbreaker', 'minion', '0'),
                    ],
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_the_jungle')],
        });

        const result = invokeRegisteredAbilityContract('extramorphs_game_over_dude', 'onPlay',
            makeAbilityContext(core, 'extramorphs_game_over_dude', 'game-over'));
        expect(result.events).toEqual([]);
        const basePrompt = getSimpleChoicePrompt(result.matchState!, 'extramorphs_game_over_dude_base');
        expect(basePrompt.autoResolveIfSingle).toBe(false);
        const baseSelected = respondToPromptOption(
            result.matchState!,
            option => option.value?.baseIndex === 0,
            'game over dude target base',
            '0',
            FIXED_RANDOM,
        );
        const powerPrompt = getSimpleChoicePrompt(baseSelected.finalState, 'extramorphs_game_over_dude_power');
        expect(powerPrompt.autoResolveIfSingle).toBe(false);
        const resolved = respondToPromptOption(
            baseSelected.finalState,
            option => option.value?.power === 3,
            'game over dude chosen power',
            '0',
            FIXED_RANDOM,
        );
        const after = resolved.finalState.core;

        expect(resolved.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.LIMIT_MODIFIED,
            payload: expect.objectContaining({
                limitType: 'minion',
                playTiming: 'banked',
                specificCardUid: 'extradrone',
                powerMax: 3,
                restrictToBase: 0,
            }),
        }));
        expect(after.players['0'].specificExtraMinionPlays).toEqual([
            expect.objectContaining({ cardUid: 'extradrone', restrictToBase: 0, powerMax: 3 }),
        ]);
    });

    it('牌库顶指定随从机会在非出牌阶段仍走立即弹窗', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    deck: [makeCard('alien-life', 'extramorphs_alien_life_form', 'minion', '0')],
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_the_jungle')],
        });
        const matchState = makeMatchState(core);
        matchState.sys.phase = 'scoreBases';

        const result = invokeRegisteredAbilityContract('extramorphs_game_over_dude', 'onPlay',
            makeAbilityContext(core, 'extramorphs_game_over_dude', 'game-over', 0, { matchState, targetBaseIndex: 0 }));
        expect(result.events).toEqual([]);
        const prompt = getSimpleChoicePrompt(result.matchState!, 'extramorphs_game_over_dude_power');
        expect(prompt.autoResolveIfSingle).toBe(false);
        const resolved = respondToPromptOption(
            result.matchState!,
            option => option.value?.power === 4,
            'game over dude immediate chosen power',
            '0',
            FIXED_RANDOM,
        );
        const after = resolved.finalState.core;

        expect(resolved.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.LIMIT_MODIFIED,
            payload: expect.objectContaining({
                limitType: 'minion',
                playTiming: 'immediate',
                specificCardUid: 'alien-life',
                powerMax: 4,
                restrictToBase: 0,
            }),
        }));
        expect(after.players['0'].specificExtraMinionPlays).toBeUndefined();
    });
});

describe('青少年代表性力量 3 协同玩法行为', () => {
    beforeEach(() => {
        resetAbilityInit();
        initAllAbilities();
    });

    it('核心主动与触发入口已注册', () => {
        const registrations = [
            ['teens_brain', 'onPlay'],
            ['teens_jock', 'onPlay'],
            ['teens_prep', 'onPlay'],
            ['teens_rebel', 'onPlay'],
            ['teens_slacker', 'onPlay'],
            ['teens_new_kid', 'onPlay'],
            ['teens_principals_office', 'onPlay'],
            ['teens_strange_science', 'onPlay'],
        ] as const;

        for (const [defId, tag] of registrations) {
            expect(expectRegisteredAbilityContract(defId, tag), `${defId}::${tag}`).toBeTypeOf('function');
        }
        expect(hasRegisteredTrigger('teens_brain', 'onMinionPlayed')).toBe(true);
        expect(hasRegisteredTrigger('teens_booty_trap', 'onMinionMoved')).toBe(true);
    });

    it('脑子看到己方打出 3 力随从会抽 1 张牌', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    deck: [makeCard('drawn', 'teens_babysitter', 'action', '0')],
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_the_jungle', [
                makeMinion('brain', 'teens_brain', '0', 3),
            ])],
        });

        const result = fireTriggers(core, 'onMinionPlayed', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            baseIndex: 0,
            triggerMinionUid: 'played-jock',
            triggerMinionDefId: 'teens_jock',
            triggerMinionPower: 3,
            random: FIXED_RANDOM,
            now: 10,
        });
        const after = applyEvents(core, result.events);

        expect(after.players['0'].hand.map(card => card.uid)).toEqual(['drawn']);
    });

    it('运动员和预科生同基地时，运动员打出获得 2 个力量指示物', () => {
        const core = makeState({
            bases: [makeBase('base_the_jungle', [
                makeMinion('prep', 'teens_prep', '0', 3),
            ])],
        });

        const result = invokeRegisteredAbilityContract('teens_jock', 'onPlay',
            makeAbilityContext(core, 'teens_jock', 'jock', 0));
        const after = applyEvents({
            ...core,
            bases: [makeBase('base_the_jungle', [
                makeMinion('prep', 'teens_prep', '0', 3),
                makeMinion('jock', 'teens_jock', '0', 3),
            ])],
        }, result.events);

        expect(after.bases[0].minions.find(minion => minion.uid === 'jock')?.powerCounters).toBe(2);
    });

    it('优等生检索牌库时由玩家选择 3 力随从，不自动拿第一张', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    deck: [
                        makeCard('jock-card', 'teens_jock', 'minion', '0'),
                        makeCard('prep-card', 'teens_prep', 'minion', '0'),
                        makeCard('action-card', 'teens_babysitter', 'action', '0'),
                    ],
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_the_jungle', [
                makeMinion('brain', 'teens_brain', '0', 3),
            ])],
        });

        const result = invokeRegisteredAbilityContract('teens_prep', 'onPlay',
            makeAbilityContext(core, 'teens_prep', 'played-prep', 0));
        expect(result.events).toEqual([]);
        const prompt = getSimpleChoicePrompt(result.matchState!, 'teens_prep_deck');
        expect(prompt.autoResolveIfSingle).toBe(false);
        expect(getPromptOptions(prompt).map((option: any) => option.value?.cardUid)).toEqual(['jock-card', 'prep-card']);

        const resolved = respondToPromptOption(
            result.matchState!,
            option => option.value?.cardUid === 'prep-card',
            'prep deck minion',
            '0',
            FIXED_RANDOM,
        );
        const after = resolved.finalState.core;

        expect(after.players['0'].hand.map(card => card.uid)).toEqual(['prep-card']);
        expect(after.players['0'].deck.map(card => card.uid)).toEqual(['jock-card', 'action-card']);
    });

    it('叛逆者与运动员同基地时授予本基地非叛逆者的 3 力额外随从额度', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    minionsPlayed: 1,
                    minionLimit: 1,
                    hand: [
                        makeCard('prep-card', 'teens_prep', 'minion', '0'),
                        makeCard('second-rebel', 'teens_rebel', 'minion', '0'),
                    ],
                }),
                '1': makePlayer('1'),
            },
            bases: [
                makeBase('base_the_jungle', [
                    makeMinion('jock', 'teens_jock', '0', 3),
                    makeMinion('source-rebel', 'teens_rebel', '0', 3),
                ]),
                makeBase('base_tar_pits'),
            ],
        });

        const result = invokeRegisteredAbilityContract('teens_rebel', 'onPlay',
            makeAbilityContext(core, 'teens_rebel', 'source-rebel', 0));
        const afterGrant = applyEvents(core, result.events);

        expect(afterGrant.players['0'].baseLimitedMinionQuota?.[0]).toBe(1);
        expect(afterGrant.players['0'].baseLimitedMinionQuotaRestrictions?.[0]).toEqual([
            { powerMax: 3, excludedDefIds: ['teens_rebel'] },
        ]);
        expect(afterGrant.players['0'].specificExtraMinionPlays).toBeUndefined();
        expect(result.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.LIMIT_MODIFIED,
            payload: expect.objectContaining({
                limitType: 'minion',
                playTiming: 'banked',
                restrictToBase: 0,
                powerMax: 3,
                excludedMinionDefIds: ['teens_rebel'],
            }),
        }));

        const wrongBase = runCommand(makeMatchState(afterGrant), {
            type: SU_COMMANDS.PLAY_MINION,
            playerId: '0',
            payload: { cardUid: 'prep-card', baseIndex: 1 },
        } as any, FIXED_RANDOM);
        expect(wrongBase.success).toBe(false);

        const anotherRebel = runCommand(makeMatchState(afterGrant), {
            type: SU_COMMANDS.PLAY_MINION,
            playerId: '0',
            payload: { cardUid: 'second-rebel', baseIndex: 0 },
        } as any, FIXED_RANDOM);
        expect(anotherRebel.success).toBe(false);

        const mixedRestrictedQuotaState = makeMatchState({
            ...afterGrant,
            players: {
                ...afterGrant.players,
                '0': {
                    ...afterGrant.players['0'],
                    hand: [
                        ...afterGrant.players['0'].hand,
                        makeCard('high-power-card', 'action_heroes_commandbro', 'minion', '0'),
                    ],
                    baseLimitedMinionQuota: { 0: 2 },
                    baseLimitedMinionPowerCaps: { 0: [2] },
                },
            },
        });
        const highPowerWithOnlyRestrictedSlots = runCommand(mixedRestrictedQuotaState, {
            type: SU_COMMANDS.PLAY_MINION,
            playerId: '0',
            payload: { cardUid: 'high-power-card', baseIndex: 0 },
        } as any, FIXED_RANDOM);
        expect(highPowerWithOnlyRestrictedSlots.success).toBe(false);

        const playedPrep = runCommand(makeMatchState(afterGrant), {
            type: SU_COMMANDS.PLAY_MINION,
            playerId: '0',
            payload: { cardUid: 'prep-card', baseIndex: 0 },
        } as any, FIXED_RANDOM);
        expect(playedPrep.success, playedPrep.error).toBe(true);
        expect(playedPrep.finalState.core.players['0'].hand.map(card => card.uid)).toEqual(['second-rebel']);
        expect(playedPrep.finalState.core.bases[0].minions.map(minion => minion.uid)).toContain('prep-card');
        expect(playedPrep.finalState.core.players['0'].baseLimitedMinionQuota?.[0]).toBe(0);
        expect(playedPrep.finalState.core.players['0'].baseLimitedMinionQuotaRestrictions?.[0]).toBeUndefined();
    });

    it('保姆保护同基地所有己方随从免受其他玩家影响、消灭和移动', () => {
        const core = makeState({
            bases: [makeBase('base_the_jungle', [
                makeMinion('host', 'teens_jock', '0', 3, {
                    attachedActions: [{ uid: 'babysitter', defId: 'teens_babysitter', ownerId: '0' }],
                }),
                makeMinion('protected', 'teens_brain', '0', 3),
            ])],
        });
        const target = core.bases[0].minions.find(minion => minion.uid === 'protected')!;

        expect(isMinionProtected(core, target, 0, '1', 'affect')).toBe(true);
        expect(isMinionProtected(core, target, 0, '1', 'destroy')).toBe(true);
        expect(isMinionProtected(core, target, 0, '1', 'move')).toBe(true);
        expect(isMinionProtected(core, target, 0, '0', 'destroy')).toBe(false);
    });

    it('新来的孩子把牌库 3 力随从置顶并授予限定额外随从额度', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    deck: [
                        makeCard('action-card', 'teens_babysitter', 'action', '0'),
                        makeCard('prep-card', 'teens_prep', 'minion', '0'),
                    ],
                }),
                '1': makePlayer('1'),
            },
        });

        const result = invokeRegisteredAbilityContract('teens_new_kid', 'onPlay',
            makeAbilityContext(core, 'teens_new_kid', 'new-kid'));
        expect(result.events).toEqual([]);
        const prompt = getSimpleChoicePrompt(result.matchState!, 'teens_new_kid_deck');
        expect(prompt.autoResolveIfSingle).toBe(false);
        const resolved = respondToPromptOption(
            result.matchState!,
            option => option.value?.cardUid === 'prep-card',
            'new kid deck minion',
            '0',
            FIXED_RANDOM,
        );
        const after = resolved.finalState.core;

        expect(after.players['0'].deck.map(card => card.uid)).toEqual(['prep-card', 'action-card']);
        expect(after.players['0'].minionLimit).toBe(1);
        expect(after.players['0'].specificExtraMinionPlays).toEqual([
            expect.objectContaining({ cardUid: 'prep-card', powerMax: 3 }),
        ]);
        expect(resolved.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.LIMIT_MODIFIED,
            payload: expect.objectContaining({
                limitType: 'minion',
                playTiming: 'banked',
                specificCardUid: 'prep-card',
                powerMax: 3,
            }),
        }));
    });

    it('校长办公室返回己方 3 力随从，并允许从牌库额外打出另一张 3 力随从', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    deck: [makeCard('prep-card', 'teens_prep', 'minion', '0')],
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_the_jungle', [
                makeMinion('brain', 'teens_brain', '0', 3),
            ])],
        });

        const result = invokeRegisteredAbilityContract('teens_principals_office', 'onPlay',
            makeAbilityContext(core, 'teens_principals_office', 'office', 0));
        expect(result.events).toEqual([]);
        const prompt = getSimpleChoicePrompt(result.matchState!, 'teens_principals_office_return');
        expect(prompt.autoResolveIfSingle).toBe(false);
        const resolved = respondToPromptOption(
            result.matchState!,
            option => option.value?.minionUid === 'brain',
            'principals office return target',
            '0',
            FIXED_RANDOM,
        );
        const after = resolved.finalState.core;

        expect(after.bases[0].minions).toEqual([]);
        expect(after.players['0'].hand.map(card => card.uid)).toEqual(['brain']);
        expect(after.players['0'].baseLimitedMinionQuota?.[0]).toBeUndefined();
        expect(after.players['0'].specificExtraMinionPlays).toEqual([
            expect.objectContaining({ cardUid: 'prep-card', restrictToBase: 0, powerMax: 3 }),
        ]);
        expect(after.players['0'].deck.map(card => card.uid)).toEqual(['prep-card']);
    });

    it('早午餐帮按玩家选择的不同效果移动到目标基地、抽牌、授予额外随从、加临时力量并回底弃牌', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    hand: [makeCard('hand-power3', 'teens_brain', 'minion', '0')],
                    deck: [makeCard('drawn-card', 'teens_babysitter', 'action', '0')],
                    discard: [makeCard('discard-card', 'teens_explosion_at_school', 'action', '0')],
                }),
                '1': makePlayer('1'),
            },
            bases: [
                makeBase('base_the_jungle', [
                    makeMinion('brain', 'teens_brain', '0', 3),
                    makeMinion('jock', 'teens_jock', '0', 3),
                    makeMinion('prep', 'teens_prep', '0', 3),
                    makeMinion('rebel', 'teens_rebel', '0', 3),
                    makeMinion('slacker', 'teens_slacker', '0', 3),
                ]),
                makeBase('base_tar_pits', [
                    makeMinion('visitor', 'action_heroes_commandbro', '0', 5),
                ]),
            ],
        });

        const result = invokeRegisteredAbilityContract('teens_brunch_bunch', 'onPlay',
            makeAbilityContext(core, 'teens_brunch_bunch', 'brunch', 0, { targetBaseIndex: 0 }));
        expect(result.events).toEqual([]);
        const prompt = getSimpleChoicePrompt(result.matchState!, 'teens_brunch_bunch_effects');
        expect(prompt.autoResolveIfSingle).toBe(false);
        const selectedOptions = getPromptOptions(prompt).filter((option: any) =>
            option.value?.effect === 'draw'
            || option.value?.effect === 'extra-minion'
            || (option.value?.effect === 'move' && option.value?.minionUid === 'visitor')
            || (option.value?.effect === 'power' && option.value?.minionUid === 'jock')
            || (option.value?.effect === 'discard' && option.value?.cardUid === 'discard-card')
        );
        expect(selectedOptions).toHaveLength(5);
        const resolved = respondToPromptOptions(
            result.matchState!,
            selectedOptions.map((option: any) => option.id),
            '0',
            FIXED_RANDOM,
        );
        const after = resolved.finalState.core;

        expect(after.bases[0].minions.map(minion => minion.uid)).toEqual(['brain', 'jock', 'prep', 'rebel', 'slacker', 'visitor']);
        expect(after.bases[1].minions.map(minion => minion.uid)).toEqual([]);
        expect(after.players['0'].hand.map(card => card.uid)).toContain('drawn-card');
        expect(resolved.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.LIMIT_MODIFIED,
            payload: expect.objectContaining({
                limitType: 'minion',
                playTiming: 'banked',
                powerMax: 3,
                restrictToBase: 0,
            }),
        }));
        expect(after.players['0'].baseLimitedMinionQuota?.[0]).toBe(1);
        expect(after.players['0'].baseLimitedMinionPowerCaps?.[0]).toEqual([3]);
        expect(after.players['0'].specificExtraMinionPlays).toBeUndefined();
        expect(getEffectivePower(after, after.bases[0].minions.find(minion => minion.uid === 'jock')!, 0)).toBe(5);
        expect(after.players['0'].deck.map(card => card.uid)).toEqual(['discard-card']);
    });

    it('懒散者打出时由玩家选择至多两个己方佣兵和各自目的基地', () => {
        const core = makeState({
            bases: [
                makeBase('base_the_jungle', [
                    makeMinion('slacker', 'teens_slacker', '0', 3),
                    makeMinion('rebel', 'teens_rebel', '0', 3),
                    makeMinion('ally-a', 'teens_brain', '0', 3),
                    makeMinion('ally-b', 'teens_jock', '0', 3),
                ]),
                makeBase('base_tar_pits'),
                makeBase('base_cave_of_shinies'),
            ],
        });

        const result = invokeRegisteredAbilityContract('teens_slacker', 'onPlay',
            makeAbilityContext(core, 'teens_slacker', 'slacker', 0));
        expect(result.events).toEqual([]);
        const prompt = getSimpleChoicePrompt(result.matchState!, 'teens_slacker_on_play');
        expect(prompt.autoResolveIfSingle).toBe(false);
        const selectedOptions = getPromptOptions(prompt).filter((option: any) =>
            (option.value?.minionUid === 'ally-a' && option.value?.targetBaseIndex === 1)
            || (option.value?.minionUid === 'ally-b' && option.value?.targetBaseIndex === 2)
        );
        expect(selectedOptions).toHaveLength(2);
        const resolved = respondToPromptOptions(
            result.matchState!,
            selectedOptions.map((option: any) => option.id),
            '0',
            FIXED_RANDOM,
        );

        expect(resolved.finalState.core.bases[0].minions.map(minion => minion.uid)).toEqual(['slacker', 'rebel']);
        expect(resolved.finalState.core.bases[1].minions.map(minion => minion.uid)).toEqual(['ally-a']);
        expect(resolved.finalState.core.bases[2].minions.map(minion => minion.uid)).toEqual(['ally-b']);
    });

    it('叛逆者持续触发无交互态时不会自动移动第一个己方佣兵', () => {
        const core = makeState({
            bases: [
                makeBase('base_the_jungle', [
                    makeMinion('rebel', 'teens_rebel', '0', 3),
                    makeMinion('ally', 'teens_brain', '0', 3),
                    makeMinion('played', 'teens_jock', '0', 3),
                ]),
                makeBase('base_tar_pits'),
            ],
        });

        const result = fireTriggers(core, 'onMinionPlayed', {
            state: core,
            matchState: undefined,
            playerId: '0',
            baseIndex: 0,
            triggerMinionUid: 'played',
            triggerMinionDefId: 'teens_jock',
            random: FIXED_RANDOM,
            now: 245,
        });

        expect(result.events.some(event => event.type === SU_EVENTS.MINION_MOVED)).toBe(false);
    });

    it('怪科学由玩家选择弃牌堆中的 3 力随从作为额外随从', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    discard: [
                        makeCard('jock-card', 'teens_jock', 'minion', '0'),
                        makeCard('prep-card', 'teens_prep', 'minion', '0'),
                    ],
                }),
                '1': makePlayer('1'),
            },
        });

        const result = invokeRegisteredAbilityContract('teens_strange_science', 'onPlay',
            makeAbilityContext(core, 'teens_strange_science', 'strange-science'));
        expect(result.events).toEqual([]);
        const prompt = getSimpleChoicePrompt(result.matchState!, 'teens_strange_science_discard');
        expect(prompt.autoResolveIfSingle).toBe(false);
        const resolved = respondToPromptOption(
            result.matchState!,
            option => option.value?.cardUid === 'prep-card',
            'strange science discard minion',
            '0',
            FIXED_RANDOM,
        );

        expect(resolved.finalState.core.players['0'].hand.map(card => card.uid)).toEqual(['prep-card']);
        expect(resolved.finalState.core.players['0'].discard.map(card => card.uid)).toEqual(['jock-card']);
        expect(resolved.finalState.core.players['0'].specificExtraMinionPlays).toEqual([
            expect.objectContaining({ cardUid: 'prep-card', powerMax: 3 }),
        ]);
        expect(resolved.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.LIMIT_MODIFIED,
            payload: expect.objectContaining({
                limitType: 'minion',
                specificCardUid: 'prep-card',
                powerMax: 3,
            }),
        }));
    });

    it('学校爆炸由玩家选择任意数量不同名称的 3 力随从回到底部，并抽 1 张牌', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    deck: [makeCard('drawn-card', 'teens_babysitter', 'action', '0')],
                    discard: [
                        makeCard('jock-a', 'teens_jock', 'minion', '0'),
                        makeCard('jock-b', 'teens_jock', 'minion', '0'),
                        makeCard('brain-a', 'teens_brain', 'minion', '0'),
                        makeCard('non-power3', 'action_heroes_commandbro', 'minion', '0'),
                    ],
                }),
                '1': makePlayer('1'),
            },
        });

        const result = invokeRegisteredAbilityContract('teens_explosion_at_school', 'onPlay',
            makeAbilityContext(core, 'teens_explosion_at_school', 'explosion'));
        expect(result.events).toEqual([]);
        const prompt = getSimpleChoicePrompt(result.matchState!, 'teens_explosion_at_school_discard');
        expect(prompt.autoResolveIfSingle).toBe(false);
        expect(getPromptOptions(prompt).map((option: any) => option.value?.cardUid)).toEqual(['jock-a', 'brain-a']);

        const selectedOptions = getPromptOptions(prompt).filter((option: any) => option.value?.cardUid === 'brain-a');
        const resolved = respondToPromptOptions(
            result.matchState!,
            selectedOptions.map((option: any) => option.id),
            '0',
            FIXED_RANDOM,
        );
        const after = resolved.finalState.core;

        expect(after.players['0'].hand.map(card => card.uid)).toEqual(['drawn-card']);
        expect(after.players['0'].deck.map(card => card.uid)).toEqual(['brain-a']);
        expect(after.players['0'].discard.map(card => card.uid)).toEqual(['jock-a', 'jock-b', 'non-power3']);
    });
});

describe('怨灵捕手代表性 Wraith 行动玩法行为', () => {
    beforeEach(() => {
        resetAbilityInit();
        initAllAbilities();
    });

    it('核心主动、摧毁和触发入口已注册', () => {
        const registrations = [
            ['wraithrustlers_roy', 'onPlay'],
            ['wraithrustlers_ellen', 'talent'],
            ['wraithrustlers_unlicensed_nuclear_accelerator', 'talent'],
            ['wraithrustlers_resurgence', 'onPlay'],
            ['wraithrustlers_resurgence', 'special'],
            ['wraithrustlers_funkman', 'special'],
            ['wraithrustlers_ancient_sumerian_god', 'talent'],
            ['wraithrustlers_ancient_sumerian_god', 'onDestroy'],
            ['wraithrustlers_demon_dogs', 'onPlay'],
            ['wraithrustlers_demon_dogs', 'onDestroy'],
            ['wraithrustlers_ectoplasm_one', 'talent'],
            ['wraithrustlers_librarian_haunt', 'onDestroy'],
            ['wraithrustlers_slimy', 'onDestroy'],
        ] as const;

        for (const [defId, tag] of registrations) {
            expect(expectRegisteredAbilityContract(defId, tag), `${defId}::${tag}`).toBeTypeOf('function');
        }
        expect(hasRegisteredTrigger('wraithrustlers_librarian_haunt', 'onCardDestroyed')).toBe(true);
        expect(hasRegisteredTrigger('wraithrustlers_funkman', 'onCardDestroyed')).toBe(true);
    });

    it('怨灵行动挂在基地后立即把该基地临界点提高 3', () => {
        const core = makeState({
            bases: [
                makeBase('base_temple_of_goju'),
                makeBase({
                    defId: 'base_temple_of_goju',
                    minions: [makeMinion('watson', 'wraithrustlers_watson', '0', 2)],
                    ongoingActions: [{ uid: 'haunt', defId: 'wraithrustlers_librarian_haunt', ownerId: '0' }],
                }),
            ],
        });
        const baseline = getEffectiveBreakpoint(core, 0);

        expect(getEffectiveBreakpoint(core, 1)).toBe(baseline + 3);
    });

    it('罗伊打出时必须由玩家选择要转移的己方行动', () => {
        const core = makeState({
            bases: [
                makeBase('base_the_jungle', [makeMinion('roy', 'wraithrustlers_roy', '0', 3)]),
                makeBase({
                    defId: 'base_tar_pits',
                    ongoingActions: [{ uid: 'haunt', defId: 'wraithrustlers_librarian_haunt', ownerId: '0' }],
                }),
                makeBase({
                    defId: 'base_ninja_dojo',
                    ongoingActions: [{ uid: 'slimy', defId: 'wraithrustlers_slimy', ownerId: '0' }],
                }),
            ],
        });

        const result = invokeRegisteredAbilityContract('wraithrustlers_roy', 'onPlay',
            makeAbilityContext(core, 'wraithrustlers_roy', 'roy'));
        const prompt = getSimpleChoicePrompt(result.matchState!, 'wraithrustlers_roy');
        expect(prompt.autoResolveIfSingle).toBe(false);
        expect(prompt.targetType).toBe('field-source-target');
        expect(getPromptOptions(prompt).map((option: any) => option.value?.cardUid)).toEqual(['haunt', 'slimy']);

        const resolved = respondToPromptOption(
            result.matchState!,
            (option: any) => option.value?.cardUid === 'slimy' && option.value?.targetBaseIndex === 0,
            'slimy transfer option',
            '0',
            FIXED_RANDOM,
        );
        const after = resolved.finalState.core;

        expect(after.bases[0].ongoingActions.map(action => action.uid)).toEqual(['slimy']);
        expect(after.bases[1].ongoingActions.map(action => action.uid)).toEqual(['haunt']);
        expect(after.bases[2].ongoingActions).toEqual([]);
    });

    it('未授权核加速器提供 +2；天赋由玩家选择己方行动后给宿主 +1 指示物', () => {
        const core = makeState({
            bases: [makeBase({
                defId: 'base_the_jungle',
                minions: [makeMinion('host', 'wraithrustlers_roy', '0', 3, {
                    attachedActions: [{ uid: 'accelerator', defId: 'wraithrustlers_unlicensed_nuclear_accelerator', ownerId: '0' }],
                })],
                ongoingActions: [{ uid: 'resurgence', defId: 'wraithrustlers_resurgence', ownerId: '0' }],
            })],
        });

        expect(getEffectivePower(core, core.bases[0].minions[0], 0)).toBe(5);

        const result = invokeRegisteredAbilityContract('wraithrustlers_unlicensed_nuclear_accelerator', 'talent',
            makeAbilityContext(core, 'wraithrustlers_unlicensed_nuclear_accelerator', 'accelerator', 0));
        const prompt = getSimpleChoicePrompt(result.matchState!, 'wraithrustlers_unlicensed_nuclear_accelerator_destroy_action');
        expect(prompt.autoResolveIfSingle).toBe(false);

        const resolved = respondToPromptOption(
            result.matchState!,
            (option: any) => option.value?.cardUid === 'resurgence',
            'resurgence destroy option',
            '0',
            FIXED_RANDOM,
        );
        const after = resolved.finalState.core;
        const host = after.bases[0].minions[0];

        expect(after.bases[0].ongoingActions).toEqual([]);
        expect(host.powerCounters).toBe(1);
        expect(getEffectivePower(after, host, 0)).toBe(6);
    });

    it('未授权核加速器摧毁恶魔犬时，真实后处理仍打开暂存随从的额外出牌提示', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    hand: [makeCard('stored-minion', 'teens_prep', 'minion', '0')],
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase({
                defId: 'base_the_jungle',
                minions: [makeMinion('host', 'wraithrustlers_roy', '0', 3, {
                    attachedActions: [{ uid: 'accelerator', defId: 'wraithrustlers_unlicensed_nuclear_accelerator', ownerId: '0' }],
                })],
                ongoingActions: [{
                    uid: 'dogs',
                    defId: 'wraithrustlers_demon_dogs',
                    ownerId: '0',
                }],
            })],
        });

        const store = invokeRegisteredAbilityContract(
            'wraithrustlers_demon_dogs',
            'onPlay',
            makeAbilityContext(core, 'wraithrustlers_demon_dogs', 'dogs', 0),
        );
        const stored = respondToPromptOption(
            store.matchState!, option => option.value?.cardUid === 'stored-minion',
            '恶魔犬暂存随从', '0', FIXED_RANDOM,
        );
        expect(stored.success, stored.error).toBe(true);

        const talent = invokeRegisteredAbilityContract(
            'wraithrustlers_unlicensed_nuclear_accelerator',
            'talent',
            makeAbilityContext(stored.finalState.core, 'wraithrustlers_unlicensed_nuclear_accelerator', 'accelerator'),
        );
        const actionPrompt = getSimpleChoicePrompt(
            talent.matchState!,
            'wraithrustlers_unlicensed_nuclear_accelerator_destroy_action',
        );
        const destroyed = respondToPromptOption(
            talent.matchState!,
            option => option.value?.cardUid === 'dogs',
            '未授权核加速器摧毁恶魔犬',
            '0',
            FIXED_RANDOM,
        );

        expect(destroyed.success, destroyed.error).toBe(true);
        expect(actionPrompt.autoResolveIfSingle).toBe(false);
        expect(destroyed.finalState.core.bases[0].ongoingActions).toEqual([]);

        const extraPrompt = getSimpleChoicePrompt(
            destroyed.finalState,
            'smashup_immediate_extra_minion',
        );
        expect(getPromptOptions(extraPrompt).map(option => option.value?.cardUid ?? (option.value?.skip ? 'skip' : undefined)))
            .toEqual(['stored-minion', 'skip']);
        // 在线传输会移除候选生成函数，刷新后仍须保留暂存区的合法牌。
        const serializedState = JSON.parse(JSON.stringify(destroyed.finalState));
        const refreshed = refreshInteractionOptions(serializedState);
        expect(getPromptOptions(getFirstPrompt(refreshed)).some(option => option.value?.cardUid === 'stored-minion')).toBe(true);
        expect(resolveSmashUpHandPromptUiMode({ currentPrompt: { ...getPromptHandlerData(getFirstPrompt(refreshed)), playerId: '0' } as any, playerID: '0', targetType: 'hand', hand: refreshed.core.players['0'].hand })).toBe('overlay');
        const staleServerState = { ...destroyed.finalState, core: { ...destroyed.finalState.core, players: { ...destroyed.finalState.core.players,
            '0': { ...destroyed.finalState.core.players['0'], storedCards: [] },
        } } };
        const staleServerOptions = refreshInteractionOptions(staleServerState);
        expect(getPromptOptions(getFirstPrompt(staleServerOptions)).some(option => option.value?.cardUid === 'stored-minion')).toBe(false);
        const selected = respondToPromptOption(destroyed.finalState,
            option => option.value?.cardUid === 'stored-minion', '选择暂存随从', '0', FIXED_RANDOM);
        expect(selected.success, selected.error).toBe(true);
        const placement = respondToPromptOption(selected.finalState,
            option => option.value?.baseIndex === 0, '选择恶魔犬原基地', '0', FIXED_RANDOM);
        expect(placement.success, placement.error).toBe(true);
        expect(placement.finalState.core.bases[0].minions.some(minion => minion.uid === 'stored-minion')).toBe(true);
        expect((placement.finalState.core.players['0'].storedCards ?? []).some(card => card.uid === 'stored-minion')).toBe(false);
        expect(getPromptSourceId(getFirstPrompt(placement.finalState))).not.toBe('smashup_immediate_extra_minion');
        expect(getPromptsBySourceId(placement.finalState, 'smashup_immediate_extra_minion').length > 0).toBe(false);
    });

    it('已归约的恶魔犬摧毁事件仍能恢复暂存随从的额外出牌机会', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    storedCards: [{
                        ...makeCard('stored-minion', 'teens_prep', 'minion', '0'),
                        storedByPlayerId: '0',
                        storedUnderUid: 'dogs',
                        storedUnderDefId: 'wraithrustlers_demon_dogs',
                    }] as any,
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase({
                defId: 'base_the_jungle',
                ongoingActions: [{
                    uid: 'dogs',
                    defId: 'wraithrustlers_demon_dogs',
                    ownerId: '0',
                }],
            })],
        });
        const detached = {
            type: SU_EVENTS.ONGOING_DETACHED,
            payload: {
                cardUid: 'dogs',
                defId: 'wraithrustlers_demon_dogs',
                ownerId: '0',
                reason: 'wraithrustlers_unlicensed_nuclear_accelerator',
                isDestruction: true,
                targetBaseIndex: 0,
                targetKind: 'ongoing',
                sourcePlayerId: '0',
                sourceCardUid: 'accelerator',
                sourceDefId: 'wraithrustlers_unlicensed_nuclear_accelerator',
                sourceControllerId: '0',
                sourceBaseIndex: 0,
            },
            timestamp: 11,
        } as any;
        const reducedCore = applyEvents(core, [detached]);
        const processed = postProcessSystemEvents(
            reducedCore,
            [detached],
            FIXED_RANDOM,
            makeMatchState(reducedCore),
            { inputEventsAlreadyReduced: true },
        );

        expect(processed.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.LIMIT_MODIFIED,
            payload: expect.objectContaining({
                specificCardUid: 'stored-minion',
                restrictToBase: 0,
                playTiming: 'immediate',
            }),
        }));
    });

    it('芬克曼转移古苏美尔神时，不应把转移误判成摧毁', () => {
        const storedDog = {
            ...makeCard('stored-dog', 'wraithrustlers_demon_dogs', 'minion', '0'),
            storedByPlayerId: '0',
            storedUnderUid: 'god',
            storedUnderDefId: 'wraithrustlers_ancient_sumerian_god',
        };
        const core = makeState({
            players: {
                '0': makePlayer('0', { storedCards: [storedDog] as any }),
                '1': makePlayer('1'),
            },
            bases: [
                makeBase({
                    defId: 'base_the_jungle',
                    minions: [makeMinion('funkman', 'wraithrustlers_funkman', '0', 5)],
                    ongoingActions: [{
                        uid: 'god',
                        defId: 'wraithrustlers_ancient_sumerian_god',
                        ownerId: '0',
                    }],
                }),
                makeBase('base_tar_pits'),
            ],
        });

        const special = invokeRegisteredAbilityContract(
            'wraithrustlers_funkman',
            'special',
            makeAbilityContext(core, 'wraithrustlers_funkman', 'funkman', 0, { targetBaseIndex: 0 }),
        );
        const moved = respondToPromptOption(
            special.matchState!,
            option => option.value?.cardUid === 'god' && option.value?.targetBaseIndex === 1,
            '转移古苏美尔神',
            '0',
            FIXED_RANDOM,
        );

        expect(moved.finalState.core.bases[0].ongoingActions).toEqual([]);
        expect(moved.finalState.core.bases[1].ongoingActions.map(action => action.uid)).toEqual(['god']);
        expect(moved.finalState.core.players['0'].storedCards).toEqual([
            expect.objectContaining({ uid: 'stored-dog', storedUnderUid: 'god' }),
        ]);
        expect(moved.events).not.toContainEqual(expect.objectContaining({
            type: SU_EVENTS.STORED_CARD_RELEASED,
            payload: expect.objectContaining({ cardUid: 'stored-dog' }),
        }));
    });

    it('恶魔狗存放弱随从必须由玩家从手牌或弃牌堆选择；被摧毁后释放为限定额外随从', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    hand: [
                        makeCard('hand-minion', 'teens_brain', 'minion', '0'),
                        makeCard('other-hand-minion', 'teens_jock', 'minion', '0'),
                    ],
                    discard: [makeCard('stored-minion', 'teens_prep', 'minion', '0')],
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_the_jungle', [
                makeMinion('dogs', 'wraithrustlers_demon_dogs', '0', 0),
            ])],
        });

        const onPlay = invokeRegisteredAbilityContract('wraithrustlers_demon_dogs', 'onPlay',
            makeAbilityContext(core, 'wraithrustlers_demon_dogs', 'dogs'));
        const prompt = getSimpleChoicePrompt(onPlay.matchState!, 'wraithrustlers_demon_dogs_store_minion');
        expect(prompt.autoResolveIfSingle).toBe(false);
        expect(getPromptOptions(prompt).map((option: any) => option.value?.cardUid ?? option.id)).toEqual([
            'skip',
            'hand-minion',
            'other-hand-minion',
            'stored-minion',
        ]);

        const storedResult = respondToPromptOption(
            onPlay.matchState!,
            (option: any) => option.value?.cardUid === 'stored-minion',
            'discard minion store option',
            '0',
            FIXED_RANDOM,
        );
        const storedState = storedResult.finalState.core;

        expect(storedState.players['0'].hand.map(card => card.uid)).toEqual(['hand-minion', 'other-hand-minion']);
        expect(storedState.players['0'].discard).toEqual([]);
        expect(storedState.players['0'].storedCards).toEqual([
            expect.objectContaining({
                uid: 'stored-minion',
                storedUnderUid: 'dogs',
                storedUnderDefId: 'wraithrustlers_demon_dogs',
            }),
        ]);

        const onDestroy = invokeRegisteredAbilityContract('wraithrustlers_demon_dogs', 'onDestroy',
            makeAbilityContext(storedState, 'wraithrustlers_demon_dogs', 'dogs'));
        const releasedState = applyEvents(storedState, onDestroy.events);

        expect(releasedState.players['0'].storedCards).toEqual([
            expect.objectContaining({
                uid: 'stored-minion',
                storedUnderUid: 'dogs',
                storedUnderDefId: 'wraithrustlers_demon_dogs',
            }),
        ]);
        expect(releasedState.players['0'].minionLimit).toBe(1);
        expect(onDestroy.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.LIMIT_MODIFIED,
            payload: expect.objectContaining({
                limitType: 'minion',
                playTiming: 'immediate',
                specificCardUid: 'stored-minion',
                restrictToBase: 0,
            }),
        }));
    });

    it('图书馆怨灵被摧毁会抽 3 张并标记 Wraith 被毁，罗伊因此获得 +2', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    deck: [
                        makeCard('draw-1', 'wraithrustlers_resurgence', 'action', '0'),
                        makeCard('draw-2', 'wraithrustlers_slimy', 'action', '0'),
                        makeCard('draw-3', 'wraithrustlers_demon_dogs', 'action', '0'),
                    ],
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_the_jungle', [
                makeMinion('roy', 'wraithrustlers_roy', '0', 3),
            ])],
        });

        const result = invokeRegisteredAbilityContract('wraithrustlers_librarian_haunt', 'onDestroy',
            makeAbilityContext(core, 'wraithrustlers_librarian_haunt', 'haunt'));
        const after = applyEvents(core, result.events);

        expect(after.players['0'].hand.map(card => card.uid)).toEqual(['draw-1', 'draw-2', 'draw-3']);
        expect(getEffectivePower(after, after.bases[0].minions[0], 0)).toBe(5);
        expect(after.bases[0].metadata?.wraithrustlersDestroyedWraithAction).toEqual(expect.objectContaining({
            __any: 1,
            '0': 1,
        }));
    });

    it('灵质一号天赋必须由玩家选择目标基地、己方随从和是否摧毁新基地行动', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0'),
                '1': makePlayer('1', {
                    deck: [
                        makeCard('draw-1', 'wraithrustlers_resurgence', 'action', '1'),
                        makeCard('draw-2', 'wraithrustlers_slimy', 'action', '1'),
                        makeCard('draw-3', 'wraithrustlers_demon_dogs', 'action', '1'),
                    ],
                }),
            },
            bases: [
                makeBase({
                    defId: 'base_the_jungle',
                    minions: [
                        makeMinion('first-ally', 'wraithrustlers_watson', '0', 2),
                        makeMinion('ally', 'wraithrustlers_roy', '0', 3),
                    ],
                    ongoingActions: [{ uid: 'ecto', defId: 'wraithrustlers_ectoplasm_one', ownerId: '0' }],
                }),
                makeBase({
                    defId: 'base_tar_pits',
                    ongoingActions: [{ uid: 'target-action', defId: 'wraithrustlers_librarian_haunt', ownerId: '1' }],
                }),
            ],
        });

        const result = invokeRegisteredAbilityContract('wraithrustlers_ectoplasm_one', 'talent',
            makeAbilityContext(core, 'wraithrustlers_ectoplasm_one', 'ecto', 0));
        const basePrompt = getSimpleChoicePrompt(result.matchState!, 'wraithrustlers_ectoplasm_one_choose_base');
        expect(result.events).toEqual([]);
        expect(basePrompt.autoResolveIfSingle).toBe(false);
        expect(basePrompt.targetType).toBe('field-source-target');
        expect(getPromptOptions(basePrompt).map((option: any) => option.value?.targetBaseIndex)).toEqual([1]);

        const baseChosen = respondToPromptOption(
            result.matchState!,
            (option: any) => option.value?.targetBaseIndex === 1,
            'ectoplasm target base',
            '0',
            FIXED_RANDOM,
        );
        const minionPrompt = getSimpleChoicePrompt(baseChosen.finalState, 'wraithrustlers_ectoplasm_one_choose_minion');
        expect(minionPrompt.autoResolveIfSingle).toBe(false);
        expect(minionPrompt.targetType).toBe('field-source-target');
        expect(getPromptOptions(minionPrompt).map((option: any) => option.value?.targetMinionUid)).toEqual(['first-ally', 'ally']);

        const minionChosen = respondToPromptOption(
            baseChosen.finalState,
            (option: any) => option.value?.targetMinionUid === 'ally',
            'ectoplasm minion option',
            '0',
            FIXED_RANDOM,
        );
        const destroyPrompt = getSimpleChoicePrompt(minionChosen.finalState, 'wraithrustlers_ectoplasm_one_destroy_action');
        expect(destroyPrompt.autoResolveIfSingle).toBe(false);
        expect(destroyPrompt.targetType).toBe('field-source-action');
        expect(getPromptOptions(destroyPrompt).map((option: any) => option.value?.cardUid ?? option.id)).toEqual([
            'skip',
            'target-action',
        ]);

        const destroyed = respondToPromptOption(
            minionChosen.finalState,
            (option: any) => option.value?.cardUid === 'target-action',
            'ectoplasm destroy option',
            '0',
            FIXED_RANDOM,
        );
        const after = destroyed.finalState.core;

        expect(after.bases[0].minions.map(minion => minion.uid)).toEqual(['first-ally']);
        expect(after.bases[0].ongoingActions).toEqual([]);
        expect(after.bases[1].minions.map(minion => minion.uid)).toEqual(['ally']);
        expect(after.bases[1].ongoingActions.map(action => action.uid)).toEqual(['ecto']);
        expect(after.players['1'].discard.map(card => card.uid)).toEqual(['target-action']);
    });

    it('艾伦天赋摧毁行动时必须由玩家选择哪张行动', () => {
        const core = makeState({
            bases: [makeBase({
                defId: 'base_the_jungle',
                minions: [makeMinion('ellen', 'wraithrustlers_ellen', '0', 4)],
                ongoingActions: [
                    { uid: 'resurgence', defId: 'wraithrustlers_resurgence', ownerId: '0' },
                    { uid: 'slimy', defId: 'wraithrustlers_slimy', ownerId: '0' },
                ],
            })],
        });

        const result = invokeRegisteredAbilityContract('wraithrustlers_ellen', 'talent',
            makeAbilityContext(core, 'wraithrustlers_ellen', 'ellen', 0));
        const prompt = getSimpleChoicePrompt(result.matchState!, 'wraithrustlers_ellen_destroy_action');
        expect(prompt.autoResolveIfSingle).toBe(false);
        expect(prompt.targetType).toBe('field-source-action');

        const resolved = respondToPromptOption(
            result.matchState!,
            (option: any) => option.value?.cardUid === 'slimy',
            'slimy destroy option',
            '0',
            FIXED_RANDOM,
        );
        const after = resolved.finalState.core;

        expect(after.bases[0].ongoingActions.map(action => action.uid)).toEqual(['resurgence']);
        expect(getEffectiveBreakpoint(after, 0)).toBe(9);
        expect(after.bases[0].metadata?.wraithrustlersDestroyedWraithAction).toEqual(expect.objectContaining({
            __any: 1,
            '0': 1,
        }));
    });

    it('复苏转移行动时必须由玩家选择行动、模式和目标基地', () => {
        const core = makeState({
            bases: [
                makeBase({
                    defId: 'base_the_jungle',
                    ongoingActions: [{ uid: 'haunt', defId: 'wraithrustlers_librarian_haunt', ownerId: '1' }],
                }),
                makeBase('base_tar_pits'),
                makeBase('base_ninja_dojo'),
            ],
        });

        const result = invokeRegisteredAbilityContract('wraithrustlers_resurgence', 'onPlay',
            makeAbilityContext(core, 'wraithrustlers_resurgence', 'resurgence', 0));
        const actionPrompt = getSimpleChoicePrompt(result.matchState!, 'wraithrustlers_resurgence_choose_action');
        expect(actionPrompt.autoResolveIfSingle).toBe(false);
        expect(actionPrompt.targetType).toBe('field-source-action');

        const actionChosen = respondToPromptOption(
            result.matchState!,
            (option: any) => option.value?.cardUid === 'haunt',
            'resurgence action option',
            '0',
            FIXED_RANDOM,
        );
        const modePrompt = getSimpleChoicePrompt(actionChosen.finalState, 'wraithrustlers_resurgence_choose_mode');
        expect(modePrompt.autoResolveIfSingle).toBe(false);

        const modeChosen = respondToPromptOption(
            actionChosen.finalState,
            (option: any) => option.value?.mode === 'transfer',
            'resurgence transfer mode',
            '0',
            FIXED_RANDOM,
        );
        const destinationPrompt = getSimpleChoicePrompt(modeChosen.finalState, 'wraithrustlers_resurgence_choose_destination');
        expect(destinationPrompt.autoResolveIfSingle).toBe(false);
        expect(destinationPrompt.targetType).toBe('field-source-target');
        expect(getPromptOptions(destinationPrompt).map((option: any) => option.value?.targetBaseIndex)).toEqual([1, 2]);

        const transferred = respondToPromptOption(
            modeChosen.finalState,
            (option: any) => option.value?.targetBaseIndex === 2,
            'resurgence destination base',
            '0',
            FIXED_RANDOM,
        );

        expect(transferred.finalState.core.bases[0].ongoingActions).toEqual([]);
        expect(transferred.finalState.core.bases[1].ongoingActions).toEqual([]);
        expect(transferred.finalState.core.bases[2].ongoingActions.map(action => action.uid)).toEqual(['haunt']);
    });

    it('古代苏美尔神天赋暂存基地行动；被摧毁后释放为逐基地限定额外行动', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    discard: [makeCard('slimy', 'wraithrustlers_slimy', 'action', '0')],
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_the_jungle'), makeBase('base_tar_pits')],
        });

        const talent = invokeRegisteredAbilityContract('wraithrustlers_ancient_sumerian_god', 'talent',
            makeAbilityContext(core, 'wraithrustlers_ancient_sumerian_god', 'god'));
        const prompt = getSimpleChoicePrompt(talent.matchState!, 'wraithrustlers_ancient_sumerian_god_store_action');
        expect(prompt.autoResolveIfSingle).toBe(false);

        const storedResult = respondToPromptOption(
            talent.matchState!,
            (option: any) => option.value?.cardUid === 'slimy',
            'slimy store option',
            '0',
            FIXED_RANDOM,
        );
        const storedState = storedResult.finalState.core;

        expect(storedState.players['0'].discard).toEqual([]);
        expect(storedState.players['0'].storedCards).toEqual([
            expect.objectContaining({
                uid: 'slimy',
                storedUnderUid: 'god',
                storedUnderDefId: 'wraithrustlers_ancient_sumerian_god',
            }),
        ]);

        const onDestroy = invokeRegisteredAbilityContract('wraithrustlers_ancient_sumerian_god', 'onDestroy',
            makeAbilityContext(storedState, 'wraithrustlers_ancient_sumerian_god', 'god'));
        const afterDestroy = applyEvents(storedState, onDestroy.events);

        expect(afterDestroy.players['0'].storedCards).toEqual([
            expect.objectContaining({
                uid: 'slimy',
                storedUnderUid: 'god',
                storedUnderDefId: 'wraithrustlers_ancient_sumerian_god',
            }),
        ]);
        expect(onDestroy.events).not.toContainEqual(expect.objectContaining({
            type: SU_EVENTS.STORED_CARD_RELEASED,
            payload: expect.objectContaining({ cardUid: 'slimy' }),
        }));
        expect(onDestroy.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.LIMIT_MODIFIED,
            payload: expect.objectContaining({
                limitType: 'action',
                restrictToCardUid: 'slimy',
                restrictToCardDefId: 'wraithrustlers_slimy',
                restrictToBase: 0,
            }),
        }));
    });

    it('古苏美尔神被真实 onCardDestroyed 触发时，额外行动提示仍能看到暂存行动牌', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    storedCards: [{
                        ...makeCard('slimy', 'wraithrustlers_slimy', 'action', '0'),
                        storedByPlayerId: '0',
                        storedUnderUid: 'god',
                        storedUnderDefId: 'wraithrustlers_ancient_sumerian_god',
                        reason: 'wraithrustlers_ancient_sumerian_god',
                    }] as any,
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_the_jungle', [
                makeMinion('god', 'wraithrustlers_ancient_sumerian_god', '0', 4),
            ])],
        });
        const matchState = makeMatchState(core);
        matchState.sys.phase = 'playCards';

        const destroyed = fireTriggers(core, 'onCardDestroyed', {
            state: core,
            matchState,
            playerId: '0',
            baseIndex: 0,
            sourceBaseIndex: 0,
            sourceCardUid: 'god',
            sourceControllerId: '0',
            triggerCardUid: 'god',
            triggerCardDefId: 'wraithrustlers_ancient_sumerian_god',
            triggerCardOwnerId: '0',
            triggerCardKind: 'minion',
            random: FIXED_RANDOM,
            now: 11,
        });

        const processed = postProcessSystemEvents(
            core,
            destroyed.events,
            FIXED_RANDOM,
            destroyed.matchState,
        );

        expect(processed.matchState).toBeDefined();
        const extraPrompt = getSimpleChoicePrompt(processed.matchState!, 'smashup_immediate_extra_action');
        expect(getPromptOptions(extraPrompt)).toEqual(expect.arrayContaining([
            expect.objectContaining({
                value: expect.objectContaining({
                    cardUid: 'slimy',
                    source: 'stored',
                }),
            }),
        ]));
        expect(processed.matchState!.core.players['0'].storedCards).toEqual([
            expect.objectContaining({ uid: 'slimy' }),
        ]);
    });

    it('艾伦看到怨灵被摧毁时，出牌阶段暂存额外行动，非出牌阶段才立即处理', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    actionsPlayed: 1,
                    actionLimit: 1,
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_the_jungle', [
                makeMinion('ellen', 'wraithrustlers_ellen', '0', 4),
            ])],
        });
        const playCardsState = makeMatchState(core);
        playCardsState.sys.phase = 'playCards';

        const banked = fireTriggers(core, 'onCardDestroyed', {
            state: core,
            matchState: playCardsState,
            playerId: '0',
            baseIndex: 0,
            sourceBaseIndex: 0,
            sourceCardUid: 'ellen',
            sourceControllerId: '0',
            triggerCardUid: 'destroyed-wraith',
            triggerCardDefId: 'wraithrustlers_librarian_haunt',
            triggerCardOwnerId: '0',
            triggerCardKind: 'ongoing',
            random: FIXED_RANDOM,
            now: 10,
        });
        const afterBanked = applyEvents(core, banked.events);

        expect(banked.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.LIMIT_MODIFIED,
            payload: expect.objectContaining({
                limitType: 'action',
                playTiming: 'banked',
                reason: 'wraithrustlers_ellen',
            }),
        }));
        expect(afterBanked.players['0'].actionLimit).toBe(2);

        const scoringState = makeMatchState(core);
        scoringState.sys.phase = 'scoreBases';
        const immediate = fireTriggers(core, 'onCardDestroyed', {
            state: core,
            matchState: scoringState,
            playerId: '0',
            baseIndex: 0,
            sourceBaseIndex: 0,
            sourceCardUid: 'ellen',
            sourceControllerId: '0',
            triggerCardUid: 'destroyed-wraith',
            triggerCardDefId: 'wraithrustlers_librarian_haunt',
            triggerCardOwnerId: '0',
            triggerCardKind: 'ongoing',
            random: FIXED_RANDOM,
            now: 10,
        });
        const afterImmediate = applyEvents(core, immediate.events);

        expect(immediate.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.LIMIT_MODIFIED,
            payload: expect.objectContaining({
                limitType: 'action',
                playTiming: 'immediate',
                reason: 'wraithrustlers_ellen',
            }),
        }));
        expect(afterImmediate.players['0'].actionLimit).toBe(1);
    });

    it('芬克曼计分前转移行动时必须由玩家选择目标基地', () => {
        const core = makeState({
            bases: [
                makeBase({
                    defId: 'base_the_jungle',
                    minions: [makeMinion('funkman', 'wraithrustlers_funkman', '0', 5)],
                    ongoingActions: [{ uid: 'haunt', defId: 'wraithrustlers_librarian_haunt', ownerId: '1' }],
                }),
                makeBase('base_tar_pits'),
                makeBase('base_ninja_dojo'),
            ],
        });

        const result = invokeRegisteredAbilityContract('wraithrustlers_funkman', 'special',
            makeAbilityContext(core, 'wraithrustlers_funkman', 'funkman', 0, { targetBaseIndex: 0 }));
        const prompt = getSimpleChoicePrompt(result.matchState!, 'wraithrustlers_funkman');
        expect(prompt.autoResolveIfSingle).toBe(false);
        expect(prompt.targetType).toBe('field-source-target');
        expect(getPromptOptions(prompt).map((option: any) => option.value?.targetBaseIndex)).toEqual([1, 2]);

        const resolved = respondToPromptOption(
            result.matchState!,
            (option: any) => option.value?.targetBaseIndex === 2,
            'base 2 transfer option',
            '0',
            FIXED_RANDOM,
        );
        const after = resolved.finalState.core;

        expect(after.bases[0].ongoingActions).toEqual([]);
        expect(after.bases[1].ongoingActions).toEqual([]);
        expect(after.bases[2].ongoingActions.map(action => action.uid)).toEqual(['haunt']);
    });

    it('放克曼看到同基地行动被摧毁时，己方随从本回合 +1', () => {
        const core = makeState({
            bases: [makeBase('base_the_jungle', [
                makeMinion('funkman', 'wraithrustlers_funkman', '0', 5),
                makeMinion('ally', 'wraithrustlers_roy', '0', 3),
                makeMinion('enemy', 'pirate_first_mate', '1', 2),
            ])],
        });

        const result = fireTriggers(core, 'onCardDestroyed', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            baseIndex: 0,
            triggerCardUid: 'destroyed-action',
            triggerCardDefId: 'wraithrustlers_librarian_haunt',
            triggerCardOwnerId: '0',
            triggerCardKind: 'ongoing',
            random: FIXED_RANDOM,
            now: 10,
        });
        const after = applyEvents(core, result.events);

        expect(after.bases[0].minions.find(minion => minion.uid === 'funkman')?.tempPowerModifier).toBe(1);
        expect(after.bases[0].minions.find(minion => minion.uid === 'ally')?.tempPowerModifier).toBe(1);
        expect(after.bases[0].minions.find(minion => minion.uid === 'enemy')?.tempPowerModifier).toBeUndefined();
    });

    it('沃森必须由玩家选择摧毁哪张己方行动', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    deck: [makeCard('wraith-card', 'wraithrustlers_librarian_haunt', 'action', '0')],
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase({
                defId: 'base_the_jungle',
                ongoingActions: [
                    { uid: 'first-action', defId: 'wraithrustlers_resurgence', ownerId: '0' },
                    { uid: 'second-action', defId: 'wraithrustlers_slimy', ownerId: '0' },
                ],
            })],
        });

        const result = invokeRegisteredAbilityContract('wraithrustlers_watson', 'onPlay',
            makeAbilityContext(core, 'wraithrustlers_watson', 'watson'));
        const modePrompt = getSimpleChoicePrompt(result.matchState!, 'wraithrustlers_watson_choose_mode');
        expect(result.events).toEqual([]);
        expect(modePrompt.autoResolveIfSingle).toBe(false);
        expect(getPromptOptions(modePrompt).map((option: any) => option.value?.mode ?? option.id)).toEqual([
            'skip',
            'destroy',
            'reveal',
        ]);

        const destroyMode = respondToPromptOption(
            result.matchState!,
            (option: any) => option.value?.mode === 'destroy',
            'watson destroy mode',
            '0',
            FIXED_RANDOM,
        );
        const destroyPrompt = getSimpleChoicePrompt(destroyMode.finalState, 'wraithrustlers_watson_destroy_action');
        expect(destroyPrompt.autoResolveIfSingle).toBe(false);
        expect(destroyPrompt.targetType).toBe('field-source-action');
        expect(getPromptOptions(destroyPrompt).map((option: any) => option.value?.cardUid)).toEqual([
            'first-action',
            'second-action',
        ]);

        const destroyed = respondToPromptOption(
            destroyMode.finalState,
            (option: any) => option.value?.cardUid === 'second-action',
            'watson second destroy option',
            '0',
            FIXED_RANDOM,
        );
        const after = destroyed.finalState.core;

        expect(after.bases[0].ongoingActions.map(action => action.uid)).toEqual(['first-action']);
        expect(after.players['0'].hand).toEqual([]);
        expect(after.players['0'].deck.map(card => card.uid)).toEqual(['wraith-card']);
    });

    it('沃森没有可摧毁行动时，仍必须由玩家确认是否展示牌库寻找 Wraith', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    deck: [
                        makeCard('tail-card', 'teens_babysitter', 'action', '0'),
                        makeCard('wraith-card', 'wraithrustlers_librarian_haunt', 'action', '0'),
                    ],
                }),
                '1': makePlayer('1'),
            },
        });

        const result = invokeRegisteredAbilityContract('wraithrustlers_watson', 'onPlay',
            makeAbilityContext(core, 'wraithrustlers_watson', 'watson'));
        const modePrompt = getSimpleChoicePrompt(result.matchState!, 'wraithrustlers_watson_choose_mode');
        expect(result.events).toEqual([]);
        expect(modePrompt.autoResolveIfSingle).toBe(false);
        expect(getPromptOptions(modePrompt).map((option: any) => option.value?.mode ?? option.id)).toEqual([
            'skip',
            'reveal',
        ]);

        const revealed = respondToPromptOption(
            result.matchState!,
            (option: any) => option.value?.mode === 'reveal',
            'watson reveal option',
            '0',
            FIXED_RANDOM,
        );
        const after = revealed.finalState.core;

        expect(revealed.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.DECK_INSPECTED,
            payload: expect.objectContaining({ count: 2 }),
        }));
        expect(after.players['0'].hand.map(card => card.uid)).toEqual(['wraith-card']);
        expect(after.players['0'].deck.map(card => card.uid)).toEqual(['tail-card']);
    });

    it('工具与天赋检索牌库时由玩家选择任意一张牌置顶', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    deck: [
                        makeCard('top-card', 'teens_babysitter', 'action', '0'),
                        makeCard('middle-card', 'wraithrustlers_resurgence', 'action', '0'),
                        makeCard('bottom-card', 'wraithrustlers_librarian_haunt', 'action', '0'),
                    ],
                }),
                '1': makePlayer('1'),
            },
        });

        const result = invokeRegisteredAbilityContract('wraithrustlers_the_tools_and_the_talent', 'onPlay',
            makeAbilityContext(core, 'wraithrustlers_the_tools_and_the_talent', 'tools'));
        expect(result.events).toEqual([]);
        const prompt = getSimpleChoicePrompt(result.matchState!, 'wraithrustlers_the_tools_and_the_talent_deck');
        expect(prompt.autoResolveIfSingle).toBe(false);
        expect(getPromptOptions(prompt).map((option: any) => option.value?.cardUid)).toEqual([
            'top-card',
            'middle-card',
            'bottom-card',
        ]);

        const resolved = respondToPromptOption(
            result.matchState!,
            option => option.value?.cardUid === 'middle-card',
            'tools and talent deck card',
            '0',
            FIXED_RANDOM,
        );
        const after = resolved.finalState.core;

        expect(resolved.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.DECK_INSPECTED,
            payload: expect.objectContaining({ count: 3 }),
        }));
        expect(after.players['0'].deck.map(card => card.uid)).toEqual(['middle-card', 'top-card', 'bottom-card']);
    });
});
