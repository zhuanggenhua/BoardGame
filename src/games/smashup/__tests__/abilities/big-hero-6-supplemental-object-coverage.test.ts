import { beforeEach, describe, expect, it } from 'vitest';

import { initAllAbilities, resetAbilityInit } from '../../abilities';
import { addPowerCounter, removePowerCounter } from '../../domain/abilityHelpers';
import { isMinionProtected } from '../../domain/ongoingEffects';
import { validateActionPlaySemantics } from '../../domain/playLegality';
import { maybeResolveReactionQueue } from '../../domain/reactionQueue';
import { getEffectivePower } from '../../domain/ongoingModifiers';
import { SU_EVENTS } from '../../domain/types';
import {
    applyEvents,
    getPromptOption,
    getPromptOptions,
    getSimpleChoicePrompt,
    invokeRegisteredAbilityContract,
    makeBase,
    makeCard,
    makeMatchState,
    makeMinion,
    makePlayer,
    makeState,
    resolveAffectedMinions,
    respondToPromptOption,
    respondToPromptOptions,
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

describe('超能陆战队对象级补充审计', () => {
    beforeEach(() => {
        resetAbilityInit();
        initAllAbilities();
    });

    it('大白提供同控制者保护，计分后可移动另一个己方角色', () => {
        const core = makeState({
            players: { '0': makePlayer('0'), '1': makePlayer('1') },
            bases: [
                makeBase('base_sfit_robotics_lab', [
                    makeMinion('baymax', 'big_hero_6_baymax', '0', 3, { powerCounters: 1 }),
                    makeMinion('ally', 'frozen_snowgie', '0', 2),
                    makeMinion('enemy', 'frozen_anna', '1', 3),
                ]),
                makeBase('base_krei_tech'),
            ],
        });
        expect(isProtectedForTest(core, 'ally', '1')).toBe(true);
        expect(isProtectedForTest(core, 'enemy', '0')).toBe(false);

        const result = invoke('big_hero_6_baymax', 'special', core, '0', 'baymax');
        const moved = respondToPromptOption(
            result.matchState!,
            option => option.value?.minionUid === 'ally',
            'Baymax 选择另一个己方角色',
            '0',
            FIXED_RANDOM,
        );
        const destination = respondToPromptOption(
            moved.finalState,
            option => option.value?.baseIndex === 1,
            'Baymax 选择目标基地',
            '0',
            FIXED_RANDOM,
        );
        expect(destination.finalState.core.bases[0].minions.some(minion => minion.uid === 'ally')).toBe(false);
        expect(destination.finalState.core.bases[1].minions.some(minion => minion.uid === 'ally')).toBe(true);
    });

    it('弗雷德抽一张牌，并可让这里另一个角色暂时失去 2 力量', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', { deck: [makeCard('fred-draw', 'frozen_snowgie', 'minion', '0')] }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_sfit_robotics_lab', [
                makeMinion('fred', 'big_hero_6_fred_frederickson_iv', '0', 3, { powerCounters: 1 }),
                makeMinion('enemy', 'frozen_anna', '1', 3),
            ])],
        });
        const result = invoke('big_hero_6_fred_frederickson_iv', 'talent', core, '0', 'fred');
        expect(result.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.CARDS_DRAWN,
            payload: expect.objectContaining({ playerId: '0', count: 1, cardUids: ['fred-draw'] }),
        }));
        const weakened = respondToPromptOption(
            result.matchState!,
            option => option.value?.minionUid === 'enemy',
            'Fred 选择 -2 力量目标',
            '0',
            FIXED_RANDOM,
        );
        const withTempPower = applyEvents(core, weakened.events);
        const target = withTempPower.bases[0].minions.find(minion => minion.uid === 'enemy')!;
        expect(getEffectivePower(withTempPower, target, 0)).toBe(1);
    });

    it('神行御姐移动后可把一个有标记时留在原基地的己方角色带到同一基地', () => {
        const core = makeState({
            players: { '0': makePlayer('0'), '1': makePlayer('1') },
            bases: [
                makeBase('base_sfit_robotics_lab', [
                    makeMinion('gogo', 'big_hero_6_go_go_tomago', '0', 3, { powerCounters: 1 }),
                    makeMinion('buddy', 'frozen_snowgie', '0', 2),
                ]),
                makeBase('base_krei_tech'),
            ],
        });
        const result = invoke('big_hero_6_go_go_tomago', 'talent', core, '0', 'gogo');
        const goGoMoved = respondToPromptOption(result.matchState!, option => option.value?.baseIndex === 1, '选择神行御姐目的地', '0', FIXED_RANDOM);
        const buddyPrompt = getSimpleChoicePrompt(goGoMoved.finalState, 'disney_four_factions_prompt');
        expect(getPromptOptions(buddyPrompt).some(option => option.value?.minionUid === 'buddy')).toBe(true);
        const buddySelected = respondToPromptOption(goGoMoved.finalState, option => option.value?.minionUid === 'buddy', '选择同行角色', '0', FIXED_RANDOM);
        const completed = respondToPromptOption(buddySelected.finalState, option => option.value?.baseIndex === 1, '同行角色移动到相同基地', '0', FIXED_RANDOM);
        expect(completed.finalState.core.bases[1].minions.map(minion => minion.uid)).toEqual(expect.arrayContaining(['gogo', 'buddy']));
    });

    it('小宏可以只转移选定数量的标记，芥末无疆的加成随标记数变化并受 +5 上限约束', () => {
        const core = makeState({
            players: { '0': makePlayer('0'), '1': makePlayer('1') },
            bases: [makeBase('base_sfit_robotics_lab', [
                makeMinion('hiro', 'big_hero_6_hiro_hamada', '0', 3),
                makeMinion('source', 'frozen_snowgie', '0', 2, { powerCounters: 3 }),
                makeMinion('target', 'frozen_anna', '0', 3),
                makeMinion('wasabi', 'big_hero_6_wasabi', '0', 3, { powerCounters: 2 }),
            ])],
        });
        const hiro = invoke('big_hero_6_hiro_hamada', 'talent', core, '0', 'hiro');
        const moveMode = respondToPromptOption(hiro.matchState!, option => option.value?.mode === 'move_counters', '小宏选择移动标记', '0', FIXED_RANDOM);
        const sourceSelected = respondToPromptOption(moveMode.finalState, option => option.value?.minionUid === 'source', '选择标记来源角色', '0', FIXED_RANDOM);
        const amountSelected = respondToPromptOption(sourceSelected.finalState, option => option.value?.mode === 'move_counter_amount:2', '只移动两枚标记', '0', FIXED_RANDOM);
        const targetSelected = respondToPromptOption(amountSelected.finalState, option => option.value?.minionUid === 'target', '选择标记接收角色', '0', FIXED_RANDOM);
        expect(targetSelected.finalState.core.bases[0].minions.find(minion => minion.uid === 'source')?.powerCounters).toBe(1);
        expect(targetSelected.finalState.core.bases[0].minions.find(minion => minion.uid === 'target')?.powerCounters).toBe(2);

        const wasabi = invoke('big_hero_6_wasabi', 'talent', core, '0', 'wasabi');
        const scalingMode = respondToPromptOption(wasabi.matchState!, option => option.value?.mode === 'wasabi_per_counter', '选择按标记数加成', '0', FIXED_RANDOM);
        let powered = scalingMode.finalState.core;
        let wasabiMinion = powered.bases[0].minions.find(minion => minion.uid === 'wasabi')!;
        expect(getEffectivePower(powered, wasabiMinion, 0)).toBe(7);
        powered = applyEvents(powered, [addPowerCounter('wasabi', 0, 1, 'test_extra_counter', 401)]);
        wasabiMinion = powered.bases[0].minions.find(minion => minion.uid === 'wasabi')!;
        expect(getEffectivePower(powered, wasabiMinion, 0)).toBe(9);
        powered = applyEvents(powered, [addPowerCounter('wasabi', 0, 4, 'test_counter_cap', 402)]);
        wasabiMinion = powered.bases[0].minions.find(minion => minion.uid === 'wasabi')!;
        expect(getEffectivePower(powered, wasabiMinion, 0)).toBe(15);

        const wasabiFlat = invoke('big_hero_6_wasabi', 'talent', core, '0', 'wasabi');
        const flatBonus = respondToPromptOption(wasabiFlat.matchState!, option => option.value?.mode === 'wasabi_plus_one', '选择固定 +1 力量', '0', FIXED_RANDOM);
        expect(flatBonus.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.TEMP_POWER_ADDED,
            payload: expect.objectContaining({ minionUid: 'wasabi', amount: 1 }),
        }));
    });

    it('控制面具排除微型机器群作为附着目标，并可双向移动所选机器群', () => {
        const core = makeState({
            players: { '0': makePlayer('0'), '1': makePlayer('1') },
            bases: [
                makeBase('base_sfit_robotics_lab', [
                    makeMinion('host', 'big_hero_6_baymax', '0', 3),
                    makeMinion('swarm-stays', 'big_hero_6_microbot_swarm', '0', 2),
                    makeMinion('swarm-out', 'big_hero_6_microbot_swarm', '0', 2),
                ]),
                makeBase('base_krei_tech', [makeMinion('swarm-in', 'big_hero_6_microbot_swarm', '0', 2)]),
            ],
        });
        expect(validateActionPlaySemantics(core, '0', {
            defId: 'big_hero_6_control_mask',
            targetBaseIndex: 0,
            targetMinionUid: 'swarm-stays',
        }).valid).toBe(false);
        expect(validateActionPlaySemantics(core, '0', {
            defId: 'big_hero_6_control_mask',
            targetBaseIndex: 0,
            targetMinionUid: 'host',
        }).valid).toBe(true);

        const mask = makeMinion('mask-host', 'big_hero_6_baymax', '0', 3, {
            attachedActions: [{ uid: 'mask', defId: 'big_hero_6_control_mask', ownerId: '0' } as any],
        });
        const withMask = makeState({
            players: { '0': makePlayer('0'), '1': makePlayer('1') },
            bases: [
                makeBase('base_sfit_robotics_lab', [mask, makeMinion('swarm-stays', 'big_hero_6_microbot_swarm', '0', 2), makeMinion('swarm-out', 'big_hero_6_microbot_swarm', '0', 2)]),
                makeBase('base_krei_tech', [makeMinion('swarm-in', 'big_hero_6_microbot_swarm', '0', 2)]),
            ],
        });
        const result = invoke('big_hero_6_control_mask', 'talent', withMask, '0', 'mask', 0);
        const moveMode = respondToPromptOption(result.matchState!, option => option.value?.mode === 'move_microbots', '控制面具选择移动模式', '0', FIXED_RANDOM);
        const destination = respondToPromptOption(moveMode.finalState, option => option.value?.baseIndex === 1, '选择另一个基地', '0', FIXED_RANDOM);
        const choicePrompt = getSimpleChoicePrompt(destination.finalState, 'disney_four_factions_prompt');
        const selectedIds = ['swarm-out', 'swarm-in'].map(uid => getPromptOption(choicePrompt, option => option.value?.minionUid === uid, uid).id);
        const transferred = respondToPromptOptions(destination.finalState, selectedIds, '0', FIXED_RANDOM);
        expect(transferred.finalState.core.bases[0].minions.some(minion => minion.uid === 'swarm-out')).toBe(false);
        expect(transferred.finalState.core.bases[1].minions.some(minion => minion.uid === 'swarm-out')).toBe(true);
        expect(transferred.finalState.core.bases[0].minions.some(minion => minion.uid === 'swarm-stays')).toBe(true);
        expect(transferred.finalState.core.bases[0].minions.some(minion => minion.uid === 'swarm-in')).toBe(true);
    });

    it('控制机器群可选两种模式并连续转移标记，微型机器制造者只影响己方角色', () => {
        const core = makeState({
            players: { '0': makePlayer('0'), '1': makePlayer('1') },
            bases: [makeBase('base_sfit_robotics_lab', [
                makeMinion('source', 'big_hero_6_microbot_swarm', '0', 2, { powerCounters: 2 }),
                makeMinion('target', 'frozen_anna', '0', 3),
                makeMinion('second-target', 'frozen_snowgie', '0', 2),
                makeMinion('enemy', 'frozen_anna', '1', 3),
            ])],
        });
        const swarm = invoke('big_hero_6_control_the_swarm', 'onPlay', core);
        expect(getPromptOptions(getSimpleChoicePrompt(swarm.matchState!, 'disney_four_factions_prompt'))
            .map(option => option.value?.mode)).toEqual(expect.arrayContaining(['add_counters_to_unmarked', 'move_counters']));
        const moveMode = respondToPromptOption(swarm.matchState!, option => option.value?.mode === 'move_counters', '选择移动标记', '0', FIXED_RANDOM);
        const source = respondToPromptOption(moveMode.finalState, option => option.value?.minionUid === 'source', '选择来源', '0', FIXED_RANDOM);
        const amount = respondToPromptOption(source.finalState, option => option.value?.mode === 'move_counter_amount:1', '移动一枚', '0', FIXED_RANDOM);
        const firstTarget = respondToPromptOption(amount.finalState, option => option.value?.minionUid === 'target', '选择第一接收者', '0', FIXED_RANDOM);
        const again = respondToPromptOption(firstTarget.finalState, option => option.value?.mode === 'counter_transfer_continue', '继续移动另一枚', '0', FIXED_RANDOM);
        const secondSource = respondToPromptOption(again.finalState, option => option.value?.minionUid === 'source', '再次选择来源', '0', FIXED_RANDOM);
        const secondAmount = respondToPromptOption(secondSource.finalState, option => option.value?.mode === 'move_counter_amount:1', '再次移动一枚', '0', FIXED_RANDOM);
        const secondTarget = respondToPromptOption(secondAmount.finalState, option => option.value?.minionUid === 'second-target', '选择第二接收者', '0', FIXED_RANDOM);
        const finished = respondToPromptOption(secondTarget.finalState, option => option.value?.mode === 'counter_transfer_finish', '完成转移', '0', FIXED_RANDOM);
        expect(finished.finalState.core.bases[0].minions.find(minion => minion.uid === 'source')?.powerCounters).toBe(0);
        expect(finished.finalState.core.bases[0].minions.find(minion => minion.uid === 'target')?.powerCounters).toBe(1);
        expect(finished.finalState.core.bases[0].minions.find(minion => minion.uid === 'second-target')?.powerCounters).toBe(1);

        const addMode = respondToPromptOption(swarm.matchState!, option => option.value?.mode === 'add_counters_to_unmarked', '选择给无标记角色放置标记', '0', FIXED_RANDOM);
        expect(addMode.events.filter(event => event.type === SU_EVENTS.POWER_COUNTER_ADDED)
            .map(event => (event as any).payload.minionUid)).toEqual(expect.arrayContaining(['target', 'second-target']));
        expect(addMode.events.some(event => (event as any).payload.minionUid === 'enemy')).toBe(false);

        const maker = invoke('big_hero_6_microbot_maker', 'onPlay', core, '0', 'maker');
        expect(maker.events.filter(event => event.type === SU_EVENTS.POWER_COUNTER_ADDED)).toHaveLength(3);
        expect(maker.events.some(event => (event as any).payload.minionUid === 'enemy')).toBe(false);
        const makerTalent = invoke('big_hero_6_microbot_maker', 'talent', core, '0', 'maker');
        const makerTarget = respondToPromptOption(makerTalent.matchState!, option => option.value?.minionUid === 'target', '制造者天赋选择己方角色', '0', FIXED_RANDOM);
        expect(makerTarget.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.POWER_COUNTER_ADDED,
            payload: expect.objectContaining({ minionUid: 'target', amount: 1 }),
        }));
    });

    it('哈妮柠檬可摧毁基地行动；版本 2.0 只强化结算时基地上有标记的己方角色', () => {
        const core = makeState({
            players: { '0': makePlayer('0'), '1': makePlayer('1') },
            bases: [makeBase({ defId: 'base_sfit_robotics_lab', minions: [
                makeMinion('honey', 'big_hero_6_honey_lemon', '0', 3),
                makeMinion('target', 'frozen_snowgie', '0', 2),
            ], ongoingActions: [{ uid: 'base-action', defId: 'big_hero_6_yokai', ownerId: '1' }] })],
        });
        const honey = invoke('big_hero_6_honey_lemon', 'talent', core, '0', 'honey');
        const action = respondToPromptOption(honey.matchState!, option => option.value?.cardUid === 'base-action', '选择基地行动', '0', FIXED_RANDOM);
        expect(action.events).toContainEqual(expect.objectContaining({ type: SU_EVENTS.ONGOING_DETACHED }));

        const honeyWithCounter = makeState({
            players: { '0': makePlayer('0'), '1': makePlayer('1') },
            bases: [makeBase('base_sfit_robotics_lab', [
                makeMinion('honey-marked', 'big_hero_6_honey_lemon', '0', 3, { powerCounters: 1 }),
            ])],
        });
        const extraAction = invoke('big_hero_6_honey_lemon', 'talent', honeyWithCounter, '0', 'honey-marked');
        const extraChosen = respondToPromptOption(extraAction.matchState!, option => option.value?.mode === 'extra_action', '哈妮柠檬选择额外行动', '0', FIXED_RANDOM);
        expect(extraChosen.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.LIMIT_MODIFIED,
            payload: expect.objectContaining({ playerId: '0', limitType: 'action' }),
        }));

        const withMarkers = makeState({
            players: { '0': makePlayer('0'), '1': makePlayer('1') },
            bases: [makeBase('base_sfit_robotics_lab', [
                makeMinion('marked-own', 'frozen_snowgie', '0', 2, { powerCounters: 1 }),
                makeMinion('unmarked-own', 'frozen_anna', '0', 3),
                makeMinion('marked-enemy', 'frozen_anna', '1', 3, { powerCounters: 1 }),
            ])],
        });
        const version = invoke('big_hero_6_version_2_0', 'onPlay', withMarkers);
        const boostedUids = version.events
            .filter(event => event.type === SU_EVENTS.TEMP_POWER_ADDED)
            .map(event => (event as any).payload.minionUid);
        expect(boostedUids).toEqual(['marked-own']);
    });

    it('妖怪每个己方来源角色各转移一枚标记，并允许分别选择任意其他角色', () => {
        const core = makeState({
            players: { '0': makePlayer('0'), '1': makePlayer('1') },
            bases: [
                makeBase({ defId: 'base_sfit_robotics_lab', minions: [
                    makeMinion('source-a', 'frozen_snowgie', '0', 2, { powerCounters: 2 }),
                    makeMinion('source-b', 'frozen_anna', '0', 3, { powerCounters: 1 }),
                ], ongoingActions: [{ uid: 'yokai', defId: 'big_hero_6_yokai', ownerId: '0' }] }),
                makeBase('base_krei_tech', [
                    makeMinion('enemy-receiver', 'frozen_anna', '1', 3),
                    makeMinion('own-receiver', 'frozen_snowgie', '0', 2),
                ]),
            ],
        });
        const result = invoke('big_hero_6_yokai', 'special', core, '0', 'yokai', 0);
        const first = respondToPromptOption(result.matchState!, option => option.value?.minionUid === 'enemy-receiver', '妖怪选择对手角色', '0', FIXED_RANDOM);
        const second = respondToPromptOption(first.finalState, option => option.value?.minionUid === 'own-receiver', '妖怪为第二来源选择不同角色', '0', FIXED_RANDOM);
        expect(second.finalState.core.bases[0].minions.find(minion => minion.uid === 'source-a')?.powerCounters).toBe(1);
        expect(second.finalState.core.bases[0].minions.find(minion => minion.uid === 'source-b')?.powerCounters).toBe(0);
        expect(second.finalState.core.bases[1].minions.find(minion => minion.uid === 'enemy-receiver')?.powerCounters).toBe(1);
        expect(second.finalState.core.bases[1].minions.find(minion => minion.uid === 'own-receiver')?.powerCounters).toBe(1);
    });

    it('SFIT 只在力量标记增加時触发，并把抽牌触发交给受影响角色的控制者；克雷科技修正有标记角色', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0'),
                '1': makePlayer('1', { deck: [makeCard('sfit-draw', 'frozen_snowgie', 'minion', '1')] }),
            },
            bases: [makeBase('base_sfit_robotics_lab', [
                makeMinion('target', 'frozen_snowgie', '1', 2),
            ])],
        });
        const counter = addPowerCounter('target', 0, 1, 'external_counter', 500, {
            sourcePlayerId: '0',
            sourceDefId: 'external_counter',
            sourceControllerId: '0',
        });
        const processed = resolveAffectedMinions(makeMatchState(core), '0', [counter], FIXED_RANDOM, 501);
        const queued = processed.events.find(event => event.type === SU_EVENTS.TRIGGER_QUEUED) as any;
        expect(queued?.payload.triggers[0].ownerPlayerId).toBe('1');
        const prompted = maybeResolveReactionQueue(
            makeMatchState({ ...core, triggerQueue: queued.payload.triggers } as any),
            FIXED_RANDOM,
            502,
        );
        expect(prompted?.state.core.players['1'].hand.map(card => card.uid)).toContain('sfit-draw');
        expect(prompted?.state.core.players['0'].hand).toHaveLength(0);

        const removal = removePowerCounter('target', 0, 1, 'external_counter_removal', 503, {
            sourcePlayerId: '0',
            sourceDefId: 'external_counter_removal',
            sourceControllerId: '0',
        });
        const removed = resolveAffectedMinions(makeMatchState(core), '0', [removal], FIXED_RANDOM, 503);
        expect(removed.events.some(event => event.type === SU_EVENTS.TRIGGER_QUEUED)).toBe(false);

        const krei = makeState({
            bases: [makeBase('base_krei_tech', [
                makeMinion('marked', 'frozen_snowgie', '0', 2, { powerCounters: 1 }),
                makeMinion('unmarked', 'frozen_anna', '0', 3),
            ])],
        });
        expect(getEffectivePower(krei, krei.bases[0].minions[0], 0)).toBe(4);
        expect(getEffectivePower(krei, krei.bases[0].minions[1], 0)).toBe(3);
    });
});

function isProtectedForTest(core: ReturnType<typeof makeState>, uid: string, sourcePlayerId: string): boolean {
    const target = core.bases[0].minions.find(minion => minion.uid === uid)!;
    return requireIsMinionProtected(core, target, 0, sourcePlayerId);
}

function requireIsMinionProtected(core: ReturnType<typeof makeState>, target: ReturnType<typeof makeMinion>, baseIndex: number, sourcePlayerId: string): boolean {
    // The card's ongoing protection is the same path used by action and affect legality.
    return isMinionProtected(core, target, baseIndex, sourcePlayerId, 'affect');
}
