import { beforeAll, describe, expect, it } from 'vitest';
import { initAllAbilities } from '../../abilities';
import englishAtlas from '../../data/englishAtlasMap.json';
import { getBaseDef } from '../../data/cards';
import { getEffectiveBreakpoint, getEffectivePower } from '../../domain/ongoingModifiers';
import { SU_COMMANDS } from '../../domain/types';
import { expectNoPrompt, getOptionalSimpleChoicePrompt, getPromptOption, respondToPrompt, makeBase, makeCard, makeMatchState, makeMinion, makePlayer, makeState } from '../helpers';
import { runCommand } from '../testRunner';

beforeAll(() => initAllAbilities());

// 各组共享同一命令入口，预期取自卡文，不从待测 handler 推导。
function play(id: string, type: 'action' | 'minion', target?: string, enemyPower = 3, vp = 0) {
    const state = makeMatchState(makeState({
        players: {
            '0': makePlayer('0', {
                vp, hand: [makeCard('played', id, type, '0')],
                deck: [1, 2, 3].map(n => makeCard('draw-' + n, 'dino_king_rex', 'minion', '0')),
            }),
            '1': makePlayer('1'),
        },
        bases: [
            makeBase('base_the_jungle', [
                makeMinion('ally', 'dino_king_rex', '0', 7),
                makeMinion('enemy', 'test_minion', '1', enemyPower),
            ]),
            makeBase('base_b', [makeMinion('remote', 'dino_king_rex', '0', 7)]),
        ],
    }));
    const cmd = type === 'minion'
        ? { type: SU_COMMANDS.PLAY_MINION, playerId: '0', payload: { cardUid: 'played', baseIndex: 0 } } as const
        : { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'played', targetBaseIndex: 0, targetMinionUid: target } } as const;
    const result = runCommand(state, cmd);
    expect(result.success, result.error).toBe(true);
    const prompt = getOptionalSimpleChoicePrompt(result.finalState);
    if (target && prompt) {
        const selected = getPromptOption(prompt, option => option.value?.minionUid === target, id);
        const resolved = respondToPrompt(result.finalState, selected.id, '0');
        expect(resolved.success, resolved.error).toBe(true);
        return resolved.finalState;
    }
    return result.finalState;
}

describe('同类牌的实际出牌结算', () => {
    it('无能力的雷克斯王保留印刷力量，绿洲丛林没有附加效果', () => {
        expect(englishAtlas.base_the_jungle).toEqual({ atlasId: 'tts_atlas_a9e2eeadeb', index: 9 });
        expect(getBaseDef('base_the_jungle')).toMatchObject({ breakpoint: 12, vpAwards: [2, 0, 0] });
        for (const id of ['dino_king_rex', 'dino_king_rex_pod', 'all_stars_king_rex', 'all_stars_king_rex_pod']) {
            const state = play(id, 'minion');
            const minion = state.core.bases[0].minions.find(m => m.uid === 'played')!;
            expect(minion.defId).toBe(id);
            expect(getEffectivePower(state.core, minion, 0), id).toBe(7);
            expect(state.core.players['0'].minionsPlayed).toBe(1);
            expect(state.core.players['0'].hand).toHaveLength(0);
            expectNoPrompt(state);
        }
    });

    it('抓两张按顺序入手，第三张留在牌库', () => {
        for (const id of ['kree_call_for_backup', 'kree_call_for_backup_pod', 'huluwawa_pop']) {
            const state = play(id, 'action');
            const player = state.core.players['0'];
            expect(player.hand.map(c => c.uid), id).toEqual(['draw-1', 'draw-2']);
            expect(player.deck.map(c => c.uid)).toEqual(['draw-3']);
            expect(player.discard.map(c => c.uid)).toEqual(['played']);
            expectNoPrompt(state);
        }
    });

    it('额外行动与随从额度分别增加，正常出牌消耗一次行动', () => {
        const limits: [string, number, number][] = [
            ['kree_speed_up', 0, 2], ['kree_speed_up_pod', 0, 2], ['mythic_greeks_favor_of_hermes_pod', 0, 2],
            ['wizard_summon', 1, 0], ['wizard_summon_pod', 1, 0], ['mythic_greeks_favor_of_aphrodite_pod', 1, 0],
            ['killer_plant_insta_grow', 1, 0], ['killer_plant_insta_grow_pod', 1, 0],
            ['ghost_ghostly_arrival_pod', 1, 1], ['ghost_ghostly_arrival', 1, 1], ['all_stars_ghostly_arrival', 1, 1], ['all_stars_ghostly_arrival_pod', 1, 1],
        ];
        for (const [id, minions, actions] of limits) {
            const state = play(id, 'action');
            expect(state.core.players['0'], id).toMatchObject({
                minionLimit: 1 + minions, actionLimit: 1 + actions, actionsPlayed: 1, minionsPlayed: 0,
            });
            expectNoPrompt(state);
        }
    });

    it('持续附着的力量修正只作用于宿主，临时力量独立记录', () => {
        const bonuses: [string, number, boolean][] = [
            ['kree_righteous_fury', 3, true], ['kree_righteous_fury_pod', 3, true],
            ['shapeshifters_splice_as_nice', 2, true], ['shapeshifters_splice_as_nice_pod', 2, true],
            ['kitty_cats_grumpiness_pod', -2, true],
            ['astroknights_use_the_fours', 4, false], ['mythic_greeks_favor_of_ares', 3, false],
            ['mythic_greeks_favor_of_ares_pod', 3, false], ['dino_augmentation', 4, false], ['dino_augmentation_pod', 4, false],
            ['world_champs_its_blitzin_time', 3, false],
        ];
        for (const [id, amount, attached] of bonuses) {
            const state = play(id, 'action', 'ally');
            const [ally, enemy] = state.core.bases[0].minions;
            expect(getEffectivePower(state.core, ally, 0), id).toBe(7 + amount);
            expect(getEffectivePower(state.core, enemy, 0)).toBe(3);
            expect(ally.attachedActions.some(a => a.uid === 'played')).toBe(attached);
            expect(ally.tempPowerModifier ?? 0).toBe(attached ? 0 : amount);
            expectNoPrompt(state);
        }
    });

    it('满月只增强本基地己方随从', () => {
        for (const id of ['werewolf_full_moon', 'werewolf_full_moon_pod', 'all_stars_full_moon_pod']) {
            const state = play(id, 'action');
            const [ally, enemy] = state.core.bases[0].minions;
            expect(getEffectivePower(state.core, ally, 0), id).toBe(8);
            expect(getEffectivePower(state.core, enemy, 0)).toBe(3);
            expect(getEffectivePower(state.core, state.core.bases[1].minions[0], 1)).toBe(7);
        }
    });

    it('消灭上限允许等于阈值的目标，离场后归拥有者弃牌堆', () => {
        const caps: [string, number][] = [
            ['masters_of_evil_gain_the_upper_hand', 3], ['masters_of_evil_gain_the_upper_hand_pod', 3],
            ['all_stars_seeing_stars', 3], ['all_stars_seeing_stars_pod', 3],
            ['ninja_seeing_stars', 3], ['vampire_big_gulp', 4], ['vampire_big_gulp_pod', 4],
        ];
        for (const [id, cap] of caps) {
            const state = play(id, 'action', 'enemy', cap);
            expect(state.core.bases[0].minions.map(m => m.uid), id).toEqual(['ally']);
            expect(state.core.players['1'].discard.map(c => c.uid)).toEqual(['enemy']);
            expectNoPrompt(state);
        }
    });

    it('按基地数量、手牌或分数结算抽牌和胜利点', () => {
        for (const [id, count] of [
            ['vikings_tribute', 3], ['vikings_tribute_pod', 3],
            ['polynesian_voyagers_knowledge_of_the_tribes', 2],
            ['mermaids_toll_bay_pod', 1], ['mythic_greeks_favor_of_apollo_pod', 1],
        ] as const) {
            const state = play(id, 'action');
            expect(state.core.players['0'].hand, id).toHaveLength(count);
            if (id === 'mythic_greeks_favor_of_apollo_pod') expect(state.core.players['0'].actionLimit).toBe(2);
        }
        for (const id of ['ghost_shady_deal', 'ghost_shady_deal_pod']) {
            expect(play(id, 'action').core.players['0'].vp, id).toBe(1);
        }
        for (const id of ['masters_of_evil_ulysses_klaw', 'masters_of_evil_ulysses_klaw_pod']) {
            expect(play(id, 'minion', undefined, 3, 9).core.players['0'].hand, id).toHaveLength(2);
        }
    });

    it('全体加力只影响己方，两处基地都收到修正', () => {
        for (const id of ['vikings_combat_training', 'vikings_combat_training_pod']) {
            const { core } = play(id, 'action');
            expect(core.bases.map(b => b.minions.map(m => m.tempPowerModifier ?? 0)), id).toEqual([[1, 0], [1]]);
        }
    });

    it('向每个己方随从放置指示物，不改变对方', () => {
        for (const id of ['frankenstein_jolt', 'vampire_mad_monster_party']) {
            const { core } = play(id, 'action');
            expect(core.bases.map(b => b.minions.map(m => m.powerCounters ?? 0)), id).toEqual([[1, 0], [1]]);
        }
    });

    it('自身入场的临时力量与永久指示物分开记录', () => {
        for (const [id, temp, counters] of [
            ['werewolf_howler', 2, 0], ['werewolf_howler_pod', 2, 0],
            ['killer_plant_weed_eater', -2, 0], ['giant_ant_worker', 0, 2],
        ] as const) {
            const { core } = play(id, 'minion');
            const minion = core.bases[0].minions.find(m => m.uid === 'played')!;
            expect(minion.tempPowerModifier ?? 0, id).toBe(temp);
            expect(minion.powerCounters ?? 0, id).toBe(counters);
        }
    });

    it('调整计分临界点只改变所选基地', () => {
        for (const [id, reduction] of [
            ['sinister_six_ambush', 4], ['sinister_six_ambush_pod', 4],
            ['mythic_greeks_favor_of_zeus_pod', 5],
        ] as const) {
            const { core } = play(id, 'action');
            expect(getEffectiveBreakpoint(core, 0), id).toBe(12 - reduction);
        }
    });

    it('入场选择消灭本基地的合法对手随从，弃置后不残留交互', () => {
        for (const id of [
            'ninja_master', 'ninja_master_pod', 'ninja_tiger_assassin', 'ninja_tiger_assassin_pod',
            'pirate_saucy_wench', 'pirate_saucy_wench_pod',
        ]) {
            const state = play(id, 'minion', 'enemy', 2);
            expect(state.core.players['1'].discard.map(c => c.uid), id).toEqual(['enemy']);
            expect(state.core.bases[0].minions.map(m => m.uid)).toContain('played');
            expectNoPrompt(state);
        }
    });

    it('给其他己方随从放置一枚指示物，不给来源随从', () => {
        for (const id of [
            'frankenstein_lab_assistant', 'frankenstein_lab_assistant_pod',
            'all_stars_lab_assistant', 'all_stars_lab_assistant_pod', 'world_champs_calicoin',
        ]) {
            const state = play(id, 'minion', 'ally');
            expect(state.core.bases[0].minions.map(m => m.powerCounters ?? 0), id).toEqual([1, 0, 0]);
            expectNoPrompt(state);
        }
    });
});
