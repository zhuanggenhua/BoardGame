import { beforeEach, describe, expect, it } from 'vitest';

import { initAllAbilities, resetAbilityInit } from '../../abilities';
import { MULAN_BASES, MULAN_CARDS, MULAN_MINIONS } from '../../data/factions/mulan';
import { getEffectivePower } from '../../domain/ongoingModifiers';
import { getBaseAbilityOptions, getRegisteredBaseAbilityTimings } from '../../domain/baseAbilities';
import { fireTriggers, isMinionProtected } from '../../domain/ongoingEffects';
import { reduce as reduceEvent } from '../../domain/reduce';
import { SU_EVENTS } from '../../domain/types';
import {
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

const FIXED_RANDOM = {
    random: () => 0,
    d: () => 1,
    range: (min: number) => min,
    shuffle: <T>(items: T[]) => [...items],
};

function invoke(defId: string, tag: 'onPlay' | 'talent' | 'special', state: ReturnType<typeof makeState>, playerId = '0', cardUid = defId, baseIndex = 0) {
    return invokeRegisteredAbilityContract(defId, tag, {
        state,
        matchState: makeMatchState(state),
        playerId,
        cardUid,
        defId,
        baseIndex,
        targetBaseIndex: baseIndex,
        random: FIXED_RANDOM,
        now: 500,
    });
}

describe('花木兰对象级补充审计', () => {
    beforeEach(() => {
        resetAbilityInit();
        initAllAbilities();
    });

    it('卡牌全集、卡量、基地数值及李翔天赋入口与卡面一致', () => {
        expect(MULAN_MINIONS).toHaveLength(7);
        expect(MULAN_CARDS).toHaveLength(15);
        expect(MULAN_CARDS.reduce((total, card) => total + card.count, 0)).toBe(20);
        expect(MULAN_BASES.map(base => [base.id, base.breakpoint, base.vpAwards])).toEqual([
            ['base_training_camp', 25, [5, 3, 2]],
            ['base_forbidden_city', 19, [3, 3, 2]],
        ]);
        expect(MULAN_MINIONS.find(card => card.id === 'mulan_li_shang')?.abilityTags).toEqual(['talent']);
        expect(MULAN_MINIONS.find(card => card.id === 'mulan_chien_po')?.abilityTags).toEqual(['onPlay', 'ongoing']);
        expect(getRegisteredBaseAbilityTimings('base_training_camp')).toContain('onTurnStart');
        expect(getRegisteredBaseAbilityTimings('base_forbidden_city')).toContain('onMinionPlayed');
        expect(getBaseAbilityOptions('base_training_camp', 'onTurnStart')?.mandatory).toBe(false);
        expect(getBaseAbilityOptions('base_forbidden_city', 'onMinionPlayed')?.mandatory).toBe(false);
    });

    it('李翔天赋可给这里任意另一角色放标记，且不会作为打出效果执行', () => {
        const core = makeState({
            players: { '0': makePlayer('0'), '1': makePlayer('1') },
            bases: [makeBase('base_training_camp', [
                makeMinion('li-shang', 'mulan_li_shang', '0', 4),
                makeMinion('ally', 'mulan_mushu', '0', 2),
                makeMinion('enemy', 'frozen_anna', '1', 3),
            ])],
        });

        const talent = invoke('mulan_li_shang', 'talent', core, '0', 'li-shang');
        expect(getPromptOptions(getSimpleChoicePrompt(talent.matchState!, 'disney_four_factions_prompt'))
            .flatMap(option => option.value?.minionUid ? [option.value.minionUid] : [])).toEqual(['ally', 'enemy']);
        const applied = respondToPromptOption(talent.matchState!, option => option.value?.minionUid === 'enemy', '李翔天赋选择对手角色', '0', FIXED_RANDOM);
        expect(applied.finalState.core.bases[0].minions.find(minion => minion.uid === 'enemy')?.powerCounters).toBe(1);
        expect(applied.finalState.core.bases[0].minions.find(minion => minion.uid === 'ally')?.powerCounters ?? 0).toBe(0);
    });

    it('木须的“可以”允许跳过，也允许选择这里的对手角色', () => {
        const core = makeState({
            players: { '0': makePlayer('0'), '1': makePlayer('1') },
            bases: [makeBase('base_training_camp', [
                makeMinion('mushu', 'mulan_mushu', '0', 2),
                makeMinion('enemy', 'frozen_anna', '1', 3),
            ])],
        });
        const ability = invoke('mulan_mushu', 'onPlay', core, '0', 'mushu');
        const prompt = getSimpleChoicePrompt(ability.matchState!, 'disney_four_factions_prompt');
        expect(getPromptOptions(prompt).some(option => option.value?.skip === true)).toBe(true);
        expect(getPromptOptions(prompt).some(option => option.value?.minionUid === 'enemy')).toBe(true);

        const skipped = respondToPromptOption(ability.matchState!, option => option.value?.skip === true, '木须跳过', '0', FIXED_RANDOM);
        expect(skipped.finalState.core.bases[0].minions.find(minion => minion.uid === 'enemy')?.powerCounters ?? 0).toBe(0);

        const applied = respondToPromptOption(ability.matchState!, option => option.value?.minionUid === 'enemy', '木须给对手角色放标记', '0', FIXED_RANDOM);
        expect(applied.finalState.core.bases[0].minions.find(minion => minion.uid === 'enemy')?.powerCounters).toBe(1);
    });

    it('金宝打出后只保护当时这里的己方角色到下个回合，并且只因标记放在自身而抽牌', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', { deck: [makeCard('counter-draw', 'frozen_snowgie', 'minion', '0')] }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_training_camp', [
                makeMinion('chien-po', 'mulan_chien_po', '0', 3),
                makeMinion('ally', 'mulan_mulan', '0', 5),
                makeMinion('enemy', 'frozen_anna', '1', 3),
            ])],
        });
        const onPlay = invoke('mulan_chien_po', 'onPlay', core, '0', 'chien-po');
        const protectedState = onPlay.events.reduce(reduceEvent, core);
        const ally = protectedState.bases[0].minions.find(minion => minion.uid === 'ally')!;
        const enemy = protectedState.bases[0].minions.find(minion => minion.uid === 'enemy')!;
        expect(isMinionProtected(protectedState, ally, 0, '1', 'destroy')).toBe(true);
        expect(isMinionProtected(protectedState, ally, 0, '1', 'move')).toBe(true);
        expect(isMinionProtected(protectedState, ally, 0, '1', 'affect')).toBe(true);
        expect(isMinionProtected(protectedState, ally, 0, '0', 'destroy')).toBe(false);
        expect(isMinionProtected(protectedState, enemy, 0, '0', 'destroy')).toBe(false);
        expect(isMinionProtected({ ...protectedState, turnNumber: protectedState.turnNumber + 1 }, ally, 0, '1', 'destroy')).toBe(false);

        const counterOnOtherMinion = fireTriggers(protectedState, 'onMinionAffected', {
            state: protectedState,
            matchState: makeMatchState(protectedState),
            playerId: '0',
            baseIndex: 0,
            triggerMinionUid: 'ally',
            triggerMinionDefId: 'mulan_mulan',
            triggerMinion: ally,
            sourceCardUid: 'chien-po',
            sourceDefId: 'mulan_chien_po',
            sourceBaseIndex: 0,
            sourceControllerId: '0',
            affectType: 'power_change',
            counterChangeKind: 'added',
            counterDelta: 1,
            now: 501,
            random: FIXED_RANDOM,
        });
        expect(counterOnOtherMinion.events.some(event => event.type === SU_EVENTS.CARDS_DRAWN)).toBe(false);

        const counterOnChienPo = fireTriggers(protectedState, 'onMinionAffected', {
            state: protectedState,
            matchState: makeMatchState(protectedState),
            playerId: '0',
            baseIndex: 0,
            triggerMinionUid: 'chien-po',
            triggerMinionDefId: 'mulan_chien_po',
            triggerMinion: protectedState.bases[0].minions[0],
            sourceCardUid: 'chien-po',
            sourceDefId: 'mulan_chien_po',
            sourceBaseIndex: 0,
            sourceControllerId: '0',
            affectType: 'power_change',
            counterChangeKind: 'added',
            counterDelta: 1,
            now: 502,
            random: FIXED_RANDOM,
        });
        expect(counterOnChienPo.events.filter(event => event.type === SU_EVENTS.CARDS_DRAWN)).toHaveLength(1);
    });

    it('克里基与宁只在各自卡面条件成立时授予力量上限正确的额外角色', () => {
        const withAlly = makeState({
            players: { '0': makePlayer('0') },
            bases: [makeBase('base_training_camp', [
                makeMinion('cri-kee', 'mulan_cri_kee', '0', 2),
                makeMinion('ally', 'mulan_mushu', '0', 2),
            ])],
        });
        const criKee = invoke('mulan_cri_kee', 'onPlay', withAlly, '0', 'cri-kee');
        expect(criKee.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.LIMIT_MODIFIED,
            payload: expect.objectContaining({ limitType: 'minion', delta: 1, powerMax: 3 }),
        }));

        const lingState = makeState({
            players: { '0': makePlayer('0') },
            bases: [makeBase('base_training_camp', [makeMinion('ling', 'mulan_ling', '0', 3)])],
        });
        const ling = invoke('mulan_ling', 'onPlay', lingState, '0', 'ling');
        expect(ling.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.LIMIT_MODIFIED,
            payload: expect.objectContaining({ limitType: 'minion', delta: 1, restrictToBase: 0, powerMax: 2 }),
        }));

        const noAlly = makeState({ players: { '0': makePlayer('0') }, bases: [makeBase('base_training_camp', [makeMinion('cri-kee', 'mulan_cri_kee', '0', 2)])] });
        expect(invoke('mulan_cri_kee', 'onPlay', noAlly, '0', 'cri-kee').events).toHaveLength(0);
    });

    it('木兰天赋只在本回合由己方放标记后开放两种选择', () => {
        const core = makeState({
            players: { '0': makePlayer('0', { deck: [makeCard('draw', 'mulan_dragon_cannon', 'action', '0')] }) },
            bases: [makeBase('base_training_camp', [makeMinion('mulan', 'mulan_mulan', '0', 5)])],
        });
        const source = core.bases[0].minions[0];
        const marked = fireTriggers(core, 'onMinionAffected', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            baseIndex: 0,
            triggerMinionUid: source.uid,
            triggerMinionDefId: source.defId,
            triggerMinion: source,
            sourceCardUid: source.uid,
            sourceDefId: 'base_training_camp',
            sourceControllerId: '0',
            affectType: 'power_change',
            counterChangeKind: 'added',
            counterDelta: 1,
            affectEvent: { payload: { sourcePlayerId: '0' } } as any,
            now: 506,
            random: FIXED_RANDOM,
        });
        expect(marked.events).toHaveLength(1);
        const markedCore = marked.events.reduce(reduceEvent, core);
        const talent = invoke('mulan_mulan', 'talent', markedCore, '0', 'mulan');
        const prompt = getSimpleChoicePrompt(talent.matchState!, 'disney_four_factions_prompt');
        expect(getPromptOptions(prompt).map(option => option.value?.mode)).toEqual(['extra_action', 'draw_card']);
        const draw = respondToPromptOption(talent.matchState!, option => option.value?.mode === 'draw_card', '木兰天赋抽牌', '0', FIXED_RANDOM);
        expect(draw.events.some(event => event.type === SU_EVENTS.CARDS_DRAWN)).toBe(true);
    });

    it('招收新兵提供额外力量 4 角色或抽两张牌，飞龙巨炮只选力量 3 或更低角色', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', { deck: [
                    makeCard('draw-a', 'mulan_dragon_cannon', 'action', '0'),
                    makeCard('draw-b', 'mulan_family_sword', 'action', '0'),
                ] }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_training_camp', [
                makeMinion('low', 'frozen_anna', '1', 3),
                makeMinion('high', 'frozen_elsa', '1', 4),
            ])],
        });
        const recruits = invoke('mulan_call_up_new_recruits', 'onPlay', core, '0', 'recruits');
        const modePrompt = getSimpleChoicePrompt(recruits.matchState!, 'disney_four_factions_prompt');
        expect(getPromptOptions(modePrompt).map(option => option.value?.mode)).toEqual(['extra_minion_power_4', 'draw_two']);
        const drawTwo = respondToPromptOption(recruits.matchState!, option => option.value?.mode === 'draw_two', '招收新兵抽牌', '0', FIXED_RANDOM);
        expect(drawTwo.events.find(event => event.type === SU_EVENTS.CARDS_DRAWN)).toEqual(expect.objectContaining({ payload: expect.objectContaining({ count: 2 }) }));

        const cannon = invoke('mulan_dragon_cannon', 'onPlay', core, '0', 'cannon');
        const targetPrompt = getSimpleChoicePrompt(cannon.matchState!, 'disney_four_factions_prompt');
        expect(getPromptOptions(targetPrompt).flatMap(option => option.value?.minionUid ? [option.value.minionUid] : [])).toEqual(['low']);
        const destroyed = respondToPromptOption(cannon.matchState!, option => option.value?.minionUid === 'low', '飞龙巨炮选择低力量角色', '0', FIXED_RANDOM);
        expect(destroyed.events.some(event => event.type === SU_EVENTS.MINION_DESTROYED)).toBe(true);
    });

    it('尧只摧毁此处力量 2 或更低角色，并允许跳过', () => {
        const core = makeState({
            players: { '0': makePlayer('0'), '1': makePlayer('1') },
            bases: [makeBase('base_training_camp', [
                makeMinion('yao', 'mulan_yao', '0', 3),
                makeMinion('low', 'frozen_anna', '1', 2),
                makeMinion('high', 'frozen_elsa', '1', 4),
            ])],
        });
        const ability = invoke('mulan_yao', 'onPlay', core, '0', 'yao');
        const prompt = getSimpleChoicePrompt(ability.matchState!, 'disney_four_factions_prompt');
        const options = getPromptOptions(prompt);
        expect(options.flatMap(option => option.value?.minionUid ? [option.value.minionUid] : [])).toEqual(['low']);
        expect(options.some(option => option.value?.skip === true)).toBe(true);
        const destroyed = respondToPromptOption(ability.matchState!, option => option.value?.minionUid === 'low', '尧选择低力量角色', '0', FIXED_RANDOM);
        expect(destroyed.events.some(event => event.type === SU_EVENTS.MINION_DESTROYED)).toBe(true);
    });

    it('家族之剑提供 +3 力量，集体训练给每个己方角色放一枚标记', () => {
        const swordMinion = makeMinion('sword-host', 'mulan_mushu', '0', 2, {
            attachedActions: [{ uid: 'sword', defId: 'mulan_family_sword', ownerId: '0' }],
        });
        const core = makeState({
            players: { '0': makePlayer('0'), '1': makePlayer('1') },
            bases: [
                makeBase('base_training_camp', [swordMinion, makeMinion('own-other', 'mulan_ling', '0', 3)]),
                makeBase('base_forbidden_city', [makeMinion('enemy', 'frozen_anna', '1', 3)]),
            ],
        });
        expect(getEffectivePower(core, swordMinion, 0)).toBe(5);
        const training = invoke('mulan_group_training', 'onPlay', core);
        const changed = training.events.reduce(reduceEvent, core);
        expect(changed.bases[0].minions.map(minion => minion.powerCounters)).toEqual([1, 1]);
        expect(changed.bases[1].minions[0].powerCounters ?? 0).toBe(0);
    });

    it('准备战斗将两枚标记放到所选己方角色，并同时抽一张牌', () => {
        const core = makeState({
            players: { '0': makePlayer('0', { deck: [makeCard('draw', 'mulan_dragon_cannon', 'action', '0')] }) },
            bases: [makeBase('base_training_camp', [makeMinion('own', 'mulan_mushu', '0', 2)])],
        });
        const ability = invoke('mulan_prepare_to_fight', 'onPlay', core, '0', 'prepare');
        expect(ability.events.find(event => event.type === SU_EVENTS.CARDS_DRAWN)).toEqual(expect.objectContaining({ payload: expect.objectContaining({ count: 1 }) }));
        const placed = respondToPromptOption(ability.matchState!, option => option.value?.minionUid === 'own', '准备战斗选择己方角色', '0', FIXED_RANDOM);
        expect(placed.finalState.core.bases[0].minions[0].powerCounters).toBe(2);
    });

    it('训练营只在当前玩家回合开始时可选给此处己方角色放一枚标记', () => {
        const core = makeState({
            players: { '0': makePlayer('0'), '1': makePlayer('1') },
            bases: [makeBase('base_training_camp', [
                makeMinion('own', 'mulan_mushu', '0', 2),
                makeMinion('enemy', 'frozen_anna', '1', 3),
            ])],
        });
        const trigger = triggerBaseAbilityWithMS('base_training_camp', 'onTurnStart', {
            state: core,
            baseIndex: 0,
            baseDefId: 'base_training_camp',
            playerId: '0',
            now: 503,
            random: FIXED_RANDOM,
        });
        const prompt = getSimpleChoicePrompt(trigger.matchState!, 'disney_four_factions_prompt');
        expect(prompt.playerId).toBe('0');
        expect(getPromptOptions(prompt).flatMap(option => option.value?.minionUid ? [option.value.minionUid] : [])).toEqual(['own']);
        const placed = respondToPromptOption(trigger.matchState!, option => option.value?.minionUid === 'own', '训练营选择己方角色', '0', FIXED_RANDOM);
        expect(placed.finalState.core.bases[0].minions.find(minion => minion.uid === 'own')?.powerCounters).toBe(1);
        expect(placed.finalState.core.bases[0].minions.find(minion => minion.uid === 'enemy')?.powerCounters ?? 0).toBe(0);
        expect(placed.events.some(event => event.type === SU_EVENTS.CARDS_DRAWN)).toBe(false);
    });

    it('紫禁城每位玩家回合在此首次打出角色后提供可选额外行动，且不提供错误保护', () => {
        const firstPlay = makeState({
            players: { '0': makePlayer('0', { minionsPlayedPerBase: { 0: 1 } }), '1': makePlayer('1') },
            bases: [makeBase('base_forbidden_city', [makeMinion('own', 'mulan_mushu', '0', 2, { powerCounters: 1 })])],
        });
        const first = triggerBaseAbilityWithMS('base_forbidden_city', 'onMinionPlayed', {
            state: firstPlay,
            baseIndex: 0,
            baseDefId: 'base_forbidden_city',
            playerId: '0',
            minionUid: 'own',
            minionDefId: 'mulan_mushu',
            minionPower: 3,
            now: 504,
            random: FIXED_RANDOM,
        });
        expect(first.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.LIMIT_MODIFIED,
            payload: expect.objectContaining({ limitType: 'action', delta: 1 }),
        }));
        const secondPlay = {
            ...firstPlay,
            players: { ...firstPlay.players, '0': { ...firstPlay.players['0'], minionsPlayedPerBase: { 0: 2 } } },
        };
        const second = triggerBaseAbilityWithMS('base_forbidden_city', 'onMinionPlayed', {
            state: secondPlay,
            baseIndex: 0,
            baseDefId: 'base_forbidden_city',
            playerId: '0',
            minionUid: 'second',
            minionDefId: 'mulan_mushu',
            minionPower: 2,
            now: 505,
            random: FIXED_RANDOM,
        });
        expect(second.events.some(event => event.type === SU_EVENTS.LIMIT_MODIFIED)).toBe(false);
        const markedMinion = firstPlay.bases[0].minions[0];
        expect(isMinionProtected(firstPlay, markedMinion, 0, '1', 'destroy')).toBe(false);
    });

    it('成为一个男人可跳过或选择至多两个此处己方角色', () => {
        const core = makeState({
            players: { '0': makePlayer('0'), '1': makePlayer('1') },
            bases: [makeBase('base_training_camp', [
                makeMinion('own-a', 'mulan_mushu', '0', 2),
                makeMinion('own-b', 'mulan_ling', '0', 3),
                makeMinion('enemy', 'frozen_anna', '1', 3),
            ])],
        });
        const talent = invoke('mulan_be_a_man', 'talent', core, '0', 'be-a-man');
        const prompt = getSimpleChoicePrompt(talent.matchState!, 'disney_four_factions_prompt');
        const options = getPromptOptions(prompt);
        expect(options.some(option => option.value?.skip === true)).toBe(true);
        expect(options.flatMap(option => option.value?.minionUid ? [option.value.minionUid] : [])).toEqual(['own-a', 'own-b']);

        const applied = respondToPromptOptions(talent.matchState!, options.filter(option => option.value?.minionUid).map(option => option.id), '0', FIXED_RANDOM);
        expect(applied.finalState.core.bases[0].minions.find(minion => minion.uid === 'own-a')?.powerCounters).toBe(1);
        expect(applied.finalState.core.bases[0].minions.find(minion => minion.uid === 'own-b')?.powerCounters).toBe(1);
        expect(applied.finalState.core.bases[0].minions.find(minion => minion.uid === 'enemy')?.powerCounters ?? 0).toBe(0);
    });

    it('雪崩先弃一张牌，再把此处力量 3 或更低的角色洗入各自拥有者牌库', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    hand: [makeCard('discard-cost', 'mulan_group_training', 'action', '0')],
                    deck: [makeCard('deck-zero', 'mulan_dragon_cannon', 'action', '0')],
                }),
                '1': makePlayer('1', { deck: [makeCard('deck-one', 'mulan_family_sword', 'action', '1')] }),
            },
            bases: [makeBase('base_training_camp', [
                makeMinion('small-zero', 'mulan_mushu', '0', 2),
                makeMinion('small-one-a', 'mulan_ling', '0', 3, { owner: '1' }),
                makeMinion('small-one-b', 'frozen_anna', '1', 2),
                makeMinion('large', 'frozen_elsa', '1', 4),
            ])],
        });
        const ability = invoke('mulan_avalanche', 'onPlay', core, '0', 'avalanche');
        const costPrompt = getSimpleChoicePrompt(ability.matchState!, 'disney_four_factions_prompt');
        const resolved = respondToPromptOption(ability.matchState!, option => option.value?.cardUid === 'discard-cost', '雪崩弃牌成本', '0', FIXED_RANDOM);
        const next = resolved.finalState.core;
        expect(next.players['0'].discard.some(card => card.uid === 'discard-cost')).toBe(true);
        expect(next.players['0'].deck.map(card => card.uid)).toEqual(['deck-zero', 'small-zero']);
        expect(next.players['1'].deck.map(card => card.uid).sort()).toEqual(['deck-one', 'small-one-a', 'small-one-b'].sort());
        expect(next.bases[0].minions.map(minion => minion.uid)).toEqual(['large']);
        expect(getPromptOptions(costPrompt).some(option => option.value?.cardUid === 'discard-cost')).toBe(true);
        expect(resolved.events.some(event => event.type === SU_EVENTS.MINION_DESTROYED)).toBe(false);
    });

    it('单于没有己方角色时没有可摧毁目标，即使对手角色力量为零', () => {
        const core = makeState({
            players: { '0': makePlayer('0'), '1': makePlayer('1') },
            bases: [makeBase('base_training_camp', [makeMinion('enemy-zero', 'frozen_anna', '1', 0)])],
        });
        const result = invoke('mulan_shan_yu', 'special', core);
        expect(result.matchState?.sys.interaction?.current).toBeUndefined();
        expect(result.events.some(event => event.type === SU_EVENTS.MINION_DESTROYED)).toBe(false);

        const validTargets = makeState({
            players: { '0': makePlayer('0'), '1': makePlayer('1') },
            bases: [makeBase('base_training_camp', [
                makeMinion('own', 'mulan_ling', '0', 4),
                makeMinion('enemy-low', 'frozen_anna', '1', 3),
                makeMinion('enemy-high', 'frozen_elsa', '1', 5),
            ])],
        });
        const special = invoke('mulan_shan_yu', 'special', validTargets);
        const prompt = getSimpleChoicePrompt(special.matchState!, 'disney_four_factions_prompt');
        expect(getPromptOptions(prompt).flatMap(option => option.value?.minionUid ? [option.value.minionUid] : [])).toEqual(['own', 'enemy-low']);
        const destroyed = respondToPromptOption(special.matchState!, option => option.value?.minionUid === 'enemy-low', '单于摧毁符合力量限制的角色', '0', FIXED_RANDOM);
        expect(destroyed.events.some(event => event.type === SU_EVENTS.MINION_DESTROYED)).toBe(true);
    });
});
