import { beforeEach, describe, expect, it } from 'vitest';

import { initAllAbilities, resetAbilityInit } from '../../abilities';
import { LION_KING_BASES, LION_KING_CARDS } from '../../data/factions/lion_king';
import { getEffectivePower } from '../../domain/ongoingModifiers';
import { fireTriggers } from '../../domain/ongoingEffects';
import { queueImmediateExtraPlayInteractions } from '../../domain/extraPlay';
import { reduce as reduceEvent } from '../../domain/reduce';
import { SU_COMMANDS, SU_EVENTS } from '../../domain/types';
import { runCommand } from '../testRunner';
import { triggerBaseAbilityWithMS } from '../helpers';
import {
    getPromptOptions,
    getOptionalSimpleChoicePrompt,
    getReactionPrompt,
    getReactionPromptOptionBySourceDefId,
    getSimpleChoicePrompt,
    invokeRegisteredAbilityContract,
    makeBase,
    makeCard,
    makeMatchState,
    makeMinion,
    makePlayer,
    makeState,
    respondToPromptOption,
    respondToPrompt,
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
        now: 400,
    });
}

function discardedMinionTrigger(state: ReturnType<typeof makeState>, minionUid: string, baseIndex = 0) {
    const minion = state.bases[baseIndex]?.minions.find(candidate => candidate.uid === minionUid);
    if (!minion) throw new Error(`Missing trigger minion ${minionUid}`);
    return fireTriggers(state, 'onMinionDiscardedFromBase', {
        matchState: makeMatchState(state),
        playerId: minion.controller,
        baseIndex,
        triggerMinion: minion,
        triggerMinionUid: minion.uid,
        triggerMinionDefId: minion.defId,
        controllerId: minion.controller,
        now: 401,
        random: FIXED_RANDOM,
    });
}

describe('狮子王对象级补充审计', () => {
    beforeEach(() => {
        resetAbilityInit();
        initAllAbilities();
    });

    it('卡牌全集、牌量、基地数值和关键能力入口与卡图一致', () => {
        expect(LION_KING_CARDS).toHaveLength(15);
        expect(LION_KING_CARDS.reduce((total, card) => total + card.count, 0)).toBe(20);
        expect(LION_KING_BASES.map(base => [base.id, base.breakpoint, base.vpAwards])).toEqual([
            ['base_jungle_paradise', 22, [4, 3, 1]],
            ['base_pride_rock', 19, [3, 2, 1]],
        ]);
        expect(LION_KING_CARDS.find(card => card.id === 'lion_king_rafiki')?.abilityTags).toEqual(['talent']);
        expect(LION_KING_CARDS.find(card => card.id === 'lion_king_timon_and_pumbaa')?.abilityTags).toEqual(['talent']);
        expect(LION_KING_CARDS.find(card => card.id === 'lion_king_nala')?.abilityTags).toEqual(['ongoing']);
        expect(LION_KING_CARDS.find(card => card.id === 'lion_king_simba')?.abilityTags).toEqual(['ongoing', 'special']);
        expect(LION_KING_CARDS.find(card => card.id === 'lion_king_circle_of_life')?.abilityTags).toEqual(['ongoing', 'special', 'extra']);
    });

    it('幼狮离场后只把力量 4 或更低的牌库角色公开并加入手牌，同时洗牌', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', { deck: [
                    makeCard('low-character', 'lion_king_lion_cub', 'minion', '0'),
                    makeCard('high-character', 'lion_king_mufasa', 'minion', '0'),
                    makeCard('deck-action', 'lion_king_hakuna_matata', 'action', '0'),
                ] }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_jungle_paradise', [makeMinion('cub', 'lion_king_lion_cub', '0', 2)])],
        });
        const trigger = discardedMinionTrigger(core, 'cub');
        expect(getPromptOptions(getSimpleChoicePrompt(trigger.matchState!, 'disney_four_factions_prompt'))
            .flatMap(option => option.value?.cardUid ? [option.value.cardUid] : [])).toEqual(['low-character']);
        const reverseRandom = { ...FIXED_RANDOM, shuffle: <T>(items: T[]) => [...items].reverse() };
        const chosen = respondToPromptOption(trigger.matchState!, option => option.value?.cardUid === 'low-character', '幼狮选择低力量角色', '0', reverseRandom);
        expect(chosen.events.map(event => event.type)).toEqual(expect.arrayContaining([
            SU_EVENTS.REVEAL_DECK_TOP,
            SU_EVENTS.DECK_REORDERED,
            SU_EVENTS.CARDS_DRAWN,
        ]));
        expect(chosen.finalState.core.players['0'].hand.map(card => card.uid)).toContain('low-character');
        expect(chosen.finalState.core.players['0'].deck.map(card => card.uid)).toEqual(['deck-action', 'high-character']);
    });

    it('拉飞奇天赋回收力量 2 或更低角色；丁满和彭彭天赋把选择牌放到牌库底或回收哈库拉·马塔塔', () => {
        const rafikiCore = makeState({
            players: {
                '0': makePlayer('0', { discard: [
                    makeCard('low', 'frozen_snowgie', 'minion', '0'),
                    makeCard('high', 'lion_king_lion_cub', 'minion', '0'),
                    makeCard('discard-action', 'lion_king_hakuna_matata', 'action', '0'),
                ] }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_jungle_paradise', [makeMinion('rafiki', 'lion_king_rafiki', '0', 3)])],
        });
        const rafiki = invoke('lion_king_rafiki', 'talent', rafikiCore, '0', 'rafiki');
        const recovered = respondToPromptOption(rafiki.matchState!, option => option.value?.cardUid === 'low', '拉飞奇选择低力量角色', '0', FIXED_RANDOM);
        expect(recovered.finalState.core.players['0'].hand.map(card => card.uid)).toContain('low');
        expect(recovered.finalState.core.players['0'].discard.map(card => card.uid)).not.toContain('low');

        const timonCore = makeState({
            players: {
                '0': makePlayer('0', { discard: [
                    makeCard('to-bottom', 'lion_king_lion_cub', 'minion', '0'),
                    makeCard('hakuna', 'lion_king_hakuna_matata', 'action', '0'),
                ] }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_jungle_paradise', [makeMinion('timon', 'lion_king_timon_and_pumbaa', '0', 3)])],
        });
        const timon = invoke('lion_king_timon_and_pumbaa', 'talent', timonCore, '0', 'timon');
        expect(getPromptOptions(getSimpleChoicePrompt(timon.matchState!, 'disney_four_factions_prompt'))
            .map(option => option.value?.cardUid)).toEqual(['to-bottom', 'hakuna']);
        const bottomed = respondToPromptOption(timon.matchState!, option => option.value?.cardUid === 'to-bottom', '丁满彭彭选择放牌库底', '0', FIXED_RANDOM);
        expect(bottomed.finalState.core.players['0'].deck.at(-1)?.uid).toBe('to-bottom');
        expect(bottomed.finalState.core.players['0'].discard.map(card => card.uid)).toContain('hakuna');

        const timonAgain = invoke('lion_king_timon_and_pumbaa', 'talent', timonCore, '0', 'timon');
        const recoveredHakuna = respondToPromptOption(timonAgain.matchState!, option => option.value?.cardUid === 'hakuna', '丁满彭彭选择哈库拉·马塔塔', '0', FIXED_RANDOM);
        expect(recoveredHakuna.finalState.core.players['0'].hand.map(card => card.uid)).toContain('hakuna');
    });

    it('沙祖在没有木法沙时选择另一个角色；有木法沙时可选择加力或抽牌', () => {
        const noMufasa = makeState({
            players: { '0': makePlayer('0'), '1': makePlayer('1') },
            bases: [makeBase('base_jungle_paradise', [
                makeMinion('zazu', 'lion_king_zazu', '0', 3),
                makeMinion('ally', 'lion_king_lion_cub', '0', 2),
            ])],
        });
        const targeted = invoke('lion_king_zazu', 'talent', noMufasa, '0', 'zazu');
        expect(getPromptOptions(getSimpleChoicePrompt(targeted.matchState!, 'disney_four_factions_prompt'))
            .flatMap(option => option.value?.minionUid ? [option.value.minionUid] : [])).toEqual(['ally']);
        const buffed = respondToPromptOption(targeted.matchState!, option => option.value?.minionUid === 'ally', '沙祖强化另一个角色', '0', FIXED_RANDOM);
        expect(buffed.finalState.core.bases[0].minions.find(minion => minion.uid === 'ally')?.tempPowerModifier).toBe(2);

        const withMufasa = makeState({
            players: {
                '0': makePlayer('0', {
                    discard: [makeCard('mufasa-discard', 'lion_king_mufasa', 'minion', '0')],
                    deck: [makeCard('zazu-draw', 'frozen_snowgie', 'minion', '0')],
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_jungle_paradise', [makeMinion('zazu', 'lion_king_zazu', '0', 3)])],
        });
        const choice = invoke('lion_king_zazu', 'talent', withMufasa, '0', 'zazu');
        expect(getPromptOptions(getSimpleChoicePrompt(choice.matchState!, 'disney_four_factions_prompt'))
            .map(option => option.value?.mode)).toEqual(['add_temp_power_here_2', 'draw_card']);
        const drawn = respondToPromptOption(choice.matchState!, option => option.value?.mode === 'draw_card', '沙祖选择抽牌', '0', FIXED_RANDOM);
        expect(drawn.finalState.core.players['0'].hand.map(card => card.uid)).toContain('zazu-draw');
    });

    it('哈库拉·马塔塔抽两张牌，并可把弃牌堆的丁满和彭彭放入手牌', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    deck: [makeCard('draw-one', 'frozen_snowgie', 'minion', '0'), makeCard('draw-two', 'lion_king_hakuna_matata', 'action', '0')],
                    discard: [makeCard('timon', 'lion_king_timon_and_pumbaa', 'minion', '0')],
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_jungle_paradise')],
        });
        const result = invoke('lion_king_hakuna_matata', 'onPlay', core);
        expect(result.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.CARDS_DRAWN,
            payload: expect.objectContaining({ playerId: '0', count: 2, cardUids: ['draw-one', 'draw-two'] }),
        }));
        const recovered = respondToPromptOption(result.matchState!, option => option.value?.cardUid === 'timon', '哈库拉回收丁满和彭彭', '0', FIXED_RANDOM);
        expect(recovered.finalState.core.players['0'].hand.map(card => card.uid)).toContain('timon');
    });

    it('娜娜和辛巴按各自弃牌堆条件持续加力；辛巴离场时可洗回牌库', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', { discard: [
                    makeCard('cub-discard', 'lion_king_lion_cub', 'minion', '0'),
                    makeCard('mufasa-discard', 'lion_king_mufasa', 'minion', '0'),
                ], deck: [makeCard('draw', 'frozen_snowgie', 'minion', '0')] }),
                '1': makePlayer('1', { discard: [makeCard('enemy-mufasa', 'lion_king_mufasa', 'minion', '1')] }),
            },
            bases: [makeBase('base_jungle_paradise', [
                makeMinion('nala', 'lion_king_nala', '0', 4),
                makeMinion('simba', 'lion_king_simba', '0', 4),
                makeMinion('enemy-nala', 'lion_king_nala', '1', 4),
                makeMinion('enemy-simba', 'lion_king_simba', '1', 4),
            ])],
        });
        expect(getEffectivePower(core, core.bases[0].minions[0], 0)).toBe(6);
        expect(getEffectivePower(core, core.bases[0].minions[1], 0)).toBe(6);
        expect(getEffectivePower(core, core.bases[0].minions[2], 0)).toBe(4);
        expect(getEffectivePower(core, core.bases[0].minions[3], 0)).toBe(6);

        const simbaTrigger = discardedMinionTrigger(core, 'simba');
        expect(simbaTrigger.events).toEqual(expect.arrayContaining([
            expect.objectContaining({ type: SU_EVENTS.CARD_TO_DECK_BOTTOM, payload: expect.objectContaining({ cardUid: 'simba', ownerId: '0' }) }),
            expect.objectContaining({ type: SU_EVENTS.DECK_RESHUFFLED, payload: expect.objectContaining({ playerId: '0', deckUids: expect.arrayContaining(['simba', 'draw']) }) }),
        ]));
        const reshuffled = simbaTrigger.events.reduce((state, event) => reduceEvent(state, event), core);
        expect(reshuffled.players['0'].deck.map(card => card.uid)).toContain('simba');
        expect(reshuffled.players['0'].discard.map(card => card.uid)).not.toContain('simba');
    });

    it('木法沙离场后可在一个己方角色上放置 0 到 4 枚力量指示物', () => {
        const core = makeState({
            players: { '0': makePlayer('0'), '1': makePlayer('1') },
            bases: [makeBase('base_jungle_paradise', [
                makeMinion('mufasa', 'lion_king_mufasa', '0', 6),
                makeMinion('ally', 'lion_king_nala', '0', 4),
                makeMinion('enemy', 'lion_king_nala', '1', 4),
            ])],
        });
        const trigger = discardedMinionTrigger(core, 'mufasa');
        const targetPrompt = getSimpleChoicePrompt(trigger.matchState!, 'disney_four_factions_prompt');
        expect(getPromptOptions(targetPrompt).map(option => option.value?.minionUid)).toEqual(['ally']);
        const selected = respondToPromptOption(trigger.matchState!, option => option.value?.minionUid === 'ally', '木法沙选择己方角色', '0', FIXED_RANDOM);
        const amountPrompt = getSimpleChoicePrompt(selected.finalState, 'disney_four_factions_prompt');
        expect(getPromptOptions(amountPrompt).map(option => option.value?.mode)).toEqual([
            'mufasa_counter_amount:0', 'mufasa_counter_amount:1', 'mufasa_counter_amount:2',
            'mufasa_counter_amount:3', 'mufasa_counter_amount:4',
        ]);
        const fourCounters = respondToPromptOption(selected.finalState, option => option.value?.mode === 'mufasa_counter_amount:4', '木法沙放置四枚指示物', '0', FIXED_RANDOM);
        expect(fourCounters.finalState.core.bases[0].minions.find(minion => minion.uid === 'ally')?.powerCounters).toBe(4);
        expect(fourCounters.finalState.core.bases[0].minions.find(minion => minion.uid === 'enemy')?.powerCounters ?? 0).toBe(0);
    });

    it('迫不及待想成为国王按木法沙是否在弃牌堆放置两枚或四枚指示物', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', { discard: [makeCard('mufasa-discard', 'lion_king_mufasa', 'minion', '0')] }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_jungle_paradise', [
                makeMinion('first', 'lion_king_lion_cub', '0', 2),
                makeMinion('second', 'lion_king_rafiki', '0', 3),
            ])],
        });
        const result = invoke('lion_king_just_cant_wait_to_be_king', 'onPlay', core);
        const chosen = respondToPromptOption(result.matchState!, option => option.value?.minionUid === 'second', '选择己方角色放四枚指示物', '0', FIXED_RANDOM);
        expect(chosen.finalState.core.bases[0].minions.find(minion => minion.uid === 'second')?.powerCounters).toBe(4);
        expect(chosen.finalState.core.bases[0].minions.find(minion => minion.uid === 'first')?.powerCounters ?? 0).toBe(0);
    });

    it('刀疤允许摧毁敌方力量 5 或更低角色，或摧毁己方角色并按其力量抽牌', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', { deck: [
                    makeCard('draw-1', 'frozen_snowgie', 'minion', '0'),
                    makeCard('draw-2', 'lion_king_lion_cub', 'minion', '0'),
                    makeCard('draw-3', 'lion_king_rafiki', 'minion', '0'),
                ] }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_jungle_paradise', [
                makeMinion('own', 'lion_king_lion_cub', '0', 3),
                makeMinion('enemy-five', 'lion_king_rafiki', '1', 5),
                makeMinion('enemy-six', 'lion_king_mufasa', '1', 6),
            ])],
        });
        const result = invoke('lion_king_scar', 'onPlay', core);
        const candidates = getPromptOptions(getSimpleChoicePrompt(result.matchState!, 'disney_four_factions_prompt'))
            .flatMap(option => option.value?.minionUid ? [option.value.minionUid] : []);
        expect(candidates).toEqual(['own', 'enemy-five']);
        const destroyedOwn = respondToPromptOption(result.matchState!, option => option.value?.minionUid === 'own', '刀疤摧毁己方角色并抽三张', '0', FIXED_RANDOM);
        expect(destroyedOwn.finalState.core.players['0'].discard.map(card => card.uid)).toContain('own');
        expect(destroyedOwn.finalState.core.players['0'].hand.map(card => card.uid)).toEqual(['draw-1', 'draw-2', 'draw-3']);
    });

    it('鬣狗先摧毁力量 3 或更低角色；木法沙条件满足时随后抽一张并获得可跳过的额外行动', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    discard: [makeCard('mufasa-discard', 'lion_king_mufasa', 'minion', '0')],
                    deck: [makeCard('hyenas-draw', 'frozen_snowgie', 'minion', '0')],
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_jungle_paradise', [
                makeMinion('weak', 'ninja_shinobi', '1', 3),
                makeMinion('strong', 'lion_king_mufasa', '1', 4),
            ])],
        });
        const result = invoke('lion_king_the_hyenas', 'onPlay', core);
        expect(result.events.some(event => event.type === SU_EVENTS.LIMIT_MODIFIED)).toBe(false);
        const candidates = getPromptOptions(getSimpleChoicePrompt(result.matchState!, 'disney_four_factions_prompt'))
            .flatMap(option => option.value?.minionUid ? [option.value.minionUid] : []);
        expect(candidates).toEqual(['weak']);
        const destroyed = respondToPromptOption(result.matchState!, option => option.value?.minionUid === 'weak', '鬣狗摧毁合格角色', '0', FIXED_RANDOM);
        expect(destroyed.finalState.core.bases[0].minions.some(minion => minion.uid === 'weak')).toBe(false);
        expect(destroyed.finalState.core.players['0'].hand.map(card => card.uid)).toContain('hyenas-draw');
        const extraAction = destroyed.events.find(event => event.type === SU_EVENTS.LIMIT_MODIFIED
            && (event as any).payload.reason === 'lion_king_the_hyenas');
        expect((extraAction as any)?.payload).toMatchObject({ limitType: 'action', delta: 1, allowSkip: true, playTiming: 'banked' });
        expect(destroyed.finalState.core.players['0'].actionLimit).toBe(2);
        expect(destroyed.finalState.sys.interaction?.current).toBeUndefined();
    });

    it('牛羚踩踏摧毁己方角色后公开牌库所选角色、洗牌并免费打到牺牲角色的基地', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', { deck: [
                    makeCard('searched-character', 'lion_king_lion_cub', 'minion', '0'),
                    makeCard('remaining-action', 'lion_king_hakuna_matata', 'action', '0'),
                ] }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_jungle_paradise', [makeMinion('sacrifice', 'lion_king_rafiki', '0', 3)])],
        });
        const result = invoke('lion_king_wildebeest_stampede', 'onPlay', core);
        const destroyed = respondToPromptOption(result.matchState!, option => option.value?.minionUid === 'sacrifice', '牛羚踩踏选择牺牲角色', '0', FIXED_RANDOM);
        expect(destroyed.finalState.core.players['0'].discard.map(card => card.uid)).toContain('sacrifice');
        const searchPrompt = getSimpleChoicePrompt(destroyed.finalState, 'disney_four_factions_prompt');
        expect(getPromptOptions(searchPrompt).flatMap(option => option.value?.cardUid ? [option.value.cardUid] : []))
            .toEqual(['searched-character']);
        const played = respondToPromptOption(destroyed.finalState, option => option.value?.cardUid === 'searched-character', '公开并打出牌库角色', '0', FIXED_RANDOM);
        expect(played.finalState.core.bases[0].minions.map(minion => minion.uid)).toContain('searched-character');
        expect(played.finalState.core.players['0'].deck.map(card => card.uid)).toEqual(['remaining-action']);
        const eventTypes = played.events.map(event => event.type);
        expect(eventTypes.indexOf(SU_EVENTS.REVEAL_DECK_TOP)).toBeGreaterThanOrEqual(0);
        expect(eventTypes.indexOf(SU_EVENTS.DECK_RESHUFFLED)).toBeGreaterThan(eventTypes.indexOf(SU_EVENTS.REVEAL_DECK_TOP));
        expect(eventTypes.indexOf(SU_EVENTS.MINION_PLAYED)).toBeGreaterThan(eventTypes.indexOf(SU_EVENTS.DECK_RESHUFFLED));
        expect(played.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.MINION_PLAYED,
            payload: expect.objectContaining({ cardUid: 'searched-character', fromDeck: true, consumesNormalLimit: false }),
        }));
    });

    it('生命的循环只在所附着的角色进入弃牌堆时提供力量 3 或更低的额外角色机会', () => {
        const attached = {
            uid: 'circle', defId: 'lion_king_circle_of_life', ownerId: '0', metadata: { sourceControllerId: '0' }, talentUsed: false,
        };
        const core = makeState({
            players: { '0': makePlayer('0'), '1': makePlayer('1') },
            bases: [makeBase('base_jungle_paradise', [
                makeMinion('host', 'lion_king_nala', '0', 4, { attachedActions: [attached] }),
                makeMinion('other', 'lion_king_simba', '0', 4),
            ])],
        });
        const unrelatedDiscard = discardedMinionTrigger(core, 'other');
        expect(unrelatedDiscard.events.some(event => event.type === SU_EVENTS.LIMIT_MODIFIED)).toBe(false);
        const hostDiscard = discardedMinionTrigger(core, 'host');
        expect(hostDiscard.events).toEqual(expect.arrayContaining([
            expect.objectContaining({ type: SU_EVENTS.LIMIT_MODIFIED, payload: expect.objectContaining({ reason: 'lion_king_circle_of_life', powerMax: 3, playTiming: 'immediate', allowFromDiscard: true, excludedMinionUid: 'host' }) }),
        ]));
    });

    it('生命的循环提供一次手牌或弃牌堆角色机会，不能选离场的角色', () => {
        const attached = { uid: 'circle', defId: 'lion_king_circle_of_life', ownerId: '0', metadata: { sourceControllerId: '0' }, talentUsed: false };
        const before = makeState({
            players: { '0': makePlayer('0'), '1': makePlayer('1') },
            bases: [makeBase('base_jungle_paradise', [makeMinion('host', 'lion_king_lion_cub', '0', 2, { attachedActions: [attached] })])],
        });
        const trigger = discardedMinionTrigger(before, 'host');
        const after = makeState({
            players: {
                '0': makePlayer('0', { hand: [makeCard('hand', 'lion_king_lion_cub', 'minion', '0')], discard: [
                    makeCard('host', 'lion_king_lion_cub', 'minion', '0'),
                    makeCard('other', 'lion_king_lion_cub', 'minion', '0'),
                    makeCard('strong', 'lion_king_mufasa', 'minion', '0'),
                ] }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_jungle_paradise', [])],
        });
        const queued = queueImmediateExtraPlayInteractions(makeMatchState(after), trigger.events);
        const options = getPromptOptions(getSimpleChoicePrompt(queued, 'smashup_immediate_extra_minion'));
        expect(options.flatMap(option => option.value?.cardUid ? [option.value.cardUid] : [])).toEqual(expect.arrayContaining(['hand', 'other']));
        expect(options.some(option => ['host', 'strong'].includes(option.value?.cardUid))).toBe(false);
        const selected = respondToPromptOption(queued, option => option.value?.cardUid === 'other', '选择弃牌堆角色', '0', FIXED_RANDOM);
        const placed = respondToPromptOption(selected.finalState, option => option.value?.baseIndex === 0, '选择基地', '0', FIXED_RANDOM);
        expect(placed.finalState.core.bases[0].minions.map(minion => minion.uid)).toContain('other');
        expect(placed.finalState.core.players['0'].discard.map(card => card.uid)).not.toContain('other');
    });

    it('生命的循环由真实摧毁命令触发并只打出一个其他角色', () => {
        const attached = { uid: 'circle', defId: 'lion_king_circle_of_life', ownerId: '0', metadata: { sourceControllerId: '0' }, talentUsed: false };
        const core = makeState({
            players: { '0': makePlayer('0', { hand: [makeCard('hyenas', 'lion_king_the_hyenas', 'action', '0')], discard: [makeCard('other', 'lion_king_lion_cub', 'minion', '0')] }), '1': makePlayer('1') },
            bases: [makeBase('base_the_jungle', [makeMinion('host', 'lion_king_zazu', '0', 3, { attachedActions: [attached] })])],
        });
        const played = runCommand(makeMatchState(core), { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'hyenas' }, timestamp: 1000 }, FIXED_RANDOM);
        expect(played.success, played.error).toBe(true);
        const destroyed = respondToPromptOption(played.finalState, option => option.value?.minionUid === 'host', '选择宿主', '0', FIXED_RANDOM);
        expect(destroyed.success, destroyed.error).toBe(true);
        const reaction = getReactionPrompt(destroyed.finalState);
        const option = getReactionPromptOptionBySourceDefId(destroyed.finalState, reaction, 'lion_king_circle_of_life');
        const opened = respondToPrompt(destroyed.finalState, option.id, '0', FIXED_RANDOM);
        expect(opened.success, opened.error).toBe(true);
        const choices = getPromptOptions(getSimpleChoicePrompt(opened.finalState, 'smashup_immediate_extra_minion'));
        expect(choices.some(entry => entry.value?.cardUid === 'host')).toBe(false);
        expect(choices.some(entry => entry.value?.cardUid === 'other')).toBe(true);
        const selected = respondToPromptOption(opened.finalState, entry => entry.value?.cardUid === 'other', '选择其他角色', '0', FIXED_RANDOM);
        expect(selected.success, selected.error).toBe(true);
        const placed = respondToPromptOption(selected.finalState, entry => entry.value?.baseIndex === 0, '选择基地', '0', FIXED_RANDOM);
        expect(placed.success, placed.error).toBe(true);
        expect(placed.finalState.core.bases[0].minions.map(minion => minion.uid)).toEqual(['other']);
        expect(getOptionalSimpleChoicePrompt(placed.finalState, 'smashup_immediate_extra_minion')).toBeUndefined();
    });

    it('丛林乐园只在满足弃牌力量门槛的角色打入后标记该角色，并且每回合只触发一次', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', { discard: [makeCard('high-discard', 'lion_king_mufasa', 'minion', '0')] }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_jungle_paradise', [
                makeMinion('played', 'frozen_anna', '0', 3),
                makeMinion('other', 'lion_king_lion_cub', '0', 2),
            ])],
        });
        const played = core.bases[0].minions[0];
        const trigger = fireTriggers(core, 'onMinionPlayed', {
            matchState: makeMatchState(core), playerId: '0', baseIndex: 0,
            triggerMinion: played, triggerMinionUid: played.uid, triggerMinionDefId: played.defId,
            controllerId: '0', now: 402, random: FIXED_RANDOM,
        });
        expect(getPromptOptions(getSimpleChoicePrompt(trigger.matchState!, 'disney_four_factions_prompt'))
            .flatMap(option => option.value?.minionUid ? [option.value.minionUid] : [])).toEqual(['played']);
        const applied = respondToPromptOption(trigger.matchState!, option => option.value?.minionUid === 'played', '丛林乐园标记刚打出的角色', '0', FIXED_RANDOM);
        expect(applied.finalState.core.bases[0].minions.find(minion => minion.uid === 'played')?.powerCounters).toBe(1);
        expect(applied.finalState.core.bases[0].metadata?.jungleParadiseCounterTurn).toBe(applied.finalState.core.turnNumber);

        const secondMinion = makeMinion('second-play', 'frozen_snowgie', '0', 2);
        const onceUsedState = {
            ...applied.finalState.core,
            bases: [{ ...applied.finalState.core.bases[0], minions: [...applied.finalState.core.bases[0].minions, secondMinion] }],
        };
        const secondTrigger = fireTriggers(onceUsedState, 'onMinionPlayed', {
            matchState: makeMatchState(onceUsedState), playerId: '0', baseIndex: 0,
            triggerMinion: secondMinion, triggerMinionUid: secondMinion.uid, triggerMinionDefId: secondMinion.defId,
            controllerId: '0', now: 403, random: FIXED_RANDOM,
        });
        expect(secondTrigger.matchState?.sys.interaction?.current).toBeUndefined();
    });

    it('他活在你心中逐个强化己方角色；鬣狗巢穴天赋只临时强化己方角色，特殊能力移动此牌', () => {
        const heLives = {
            uid: 'he-lives', defId: 'lion_king_he_lives_in_you', ownerId: '0', metadata: { sourceControllerId: '0' }, talentUsed: false,
        };
        const den = {
            uid: 'den', defId: 'lion_king_hyenas_den', ownerId: '0', metadata: { sourceControllerId: '0' }, talentUsed: false,
        };
        const core = makeState({
            players: {
                '0': makePlayer('0', { discard: [makeCard('mufasa-discard', 'lion_king_mufasa', 'minion', '0')] }),
                '1': makePlayer('1'),
            },
            bases: [
                makeBase({ defId: 'base_jungle_paradise', minions: [
                    makeMinion('ally', 'lion_king_lion_cub', '0', 2),
                    makeMinion('enemy', 'lion_king_lion_cub', '1', 2),
                ], ongoingActions: [heLives, den] }),
                makeBase('base_pride_rock'),
            ],
        });
        expect(getEffectivePower(core, core.bases[0].minions[0], 0)).toBe(4);
        expect(getEffectivePower(core, core.bases[0].minions[1], 0)).toBe(2);

        const talent = invoke('lion_king_hyenas_den', 'talent', core, '0', 'den');
        const buffed = respondToPromptOption(talent.matchState!, option => option.value?.minionUid === 'ally', '鬣狗巢穴天赋选择己方角色', '0', FIXED_RANDOM);
        expect(buffed.events.some(event => event.type === SU_EVENTS.TEMP_POWER_ADDED
            && (event as any).payload.minionUid === 'ally'
            && (event as any).payload.amount === 2)).toBe(true);

        const movedPrompt = invoke('lion_king_hyenas_den', 'special', core, '0', 'den', 0);
        const moved = respondToPromptOption(movedPrompt.matchState!, option => option.value?.baseIndex === 1, '鬣狗巢穴把此牌移到荣耀石', '0', FIXED_RANDOM);
        expect(moved.finalState.core.bases[0].ongoingActions.some(action => action.uid === 'den')).toBe(false);
        expect(moved.finalState.core.bases[1].ongoingActions.some(action => action.uid === 'den')).toBe(true);
    });

    it('荣耀石计分后仅由赢家选择己方在此角色或弃牌堆角色回手', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', { discard: [makeCard('discard-character', 'lion_king_lion_cub', 'minion', '0')] }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_pride_rock', [
                makeMinion('winner-character', 'lion_king_simba', '0', 4),
                makeMinion('other-player-character', 'lion_king_nala', '1', 4),
            ])],
        });
        const result = triggerBaseAbilityWithMS('base_pride_rock', 'afterScoring', {
            state: core, playerId: '1', baseIndex: 0, baseDefId: 'base_pride_rock',
            rankings: [{ playerId: '0', power: 4, vp: 3 }, { playerId: '1', power: 4, vp: 2 }],
            random: FIXED_RANDOM, now: 404,
        });
        expect(getSimpleChoicePrompt(result.matchState!, 'disney_four_factions_prompt').playerId).toBe('0');
        expect(getPromptOptions(getSimpleChoicePrompt(result.matchState!, 'disney_four_factions_prompt'))
            .flatMap(option => option.value?.cardUid ? [option.value.cardUid] : [])).toEqual(['winner-character', 'discard-character']);
        const returned = respondToPromptOption(result.matchState!, option => option.value?.cardUid === 'winner-character', '荣耀石赢家取回此处角色', '0', FIXED_RANDOM);
        expect(returned.finalState.core.players['0'].hand.map(card => card.uid)).toContain('winner-character');
        expect(returned.finalState.core.bases[0].minions.some(minion => minion.uid === 'winner-character')).toBe(false);
    });
});
