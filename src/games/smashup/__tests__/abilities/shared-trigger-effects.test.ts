import { beforeAll, expect, it } from 'vitest';
import { initAllAbilities } from '../../abilities';
import { getCardDef } from '../../data/cards';
import { getEffectiveBreakpoint } from '../../domain/ongoingModifiers';
import { collectTriggers } from '../../domain/ongoingEffects';
import { maybeResolveReactionQueue } from '../../domain/reactionQueue';
import { SU_COMMANDS } from '../../domain/types';
import { getOptionalSimpleChoicePrompt, getPromptOptions, makeBase, makeCard, makeMatchState, makeMinion, makePlayer, makeState, respondToPrompt, respondToPromptOptions } from '../helpers';
import { defaultTestRandom, runCommand } from '../testRunner';

beforeAll(() => initAllAbilities());

function scenario(id: string) {
    const def = getCardDef(id);
    if (!def) throw new Error(id);
    const base = makeBase('base_the_jungle', [makeMinion('ally', 'robot_zapbot', '0', 2)]);
    if (def.type === 'action') base.ongoingActions = [{ uid: 'source', defId: id, ownerId: '0' }];
    else if (def.type === 'minion') base.minions.push(makeMinion('source', id, '0', def.power));
    return makeState({
        players: {
            '0': makePlayer('0', { deck: [makeCard('draw', 'robot_zapbot', 'minion', '0'), makeCard('large', 'dino_king_rex', 'minion', '0')] }),
            '1': makePlayer('1', { deck: [makeCard('opp', 'wizard_portal', 'action', '1')] }),
        },
        bases: [base, makeBase('base_b', [makeMinion('remote', 'robot_zapbot', '0', 2)])],
    });
}

function finish(state: ReturnType<typeof makeMatchState>, id: string, choices: string[] = []) {
    for (let n = 0; n < 8; n++) {
        const prompt = getOptionalSimpleChoicePrompt(state);
        if (!prompt) return state.core;
        const options = getPromptOptions(prompt);
        const option = options.find(o => choices[n] && (o.id === choices[n] || Object.values(o.value ?? {}).includes(choices[n])))
            ?? options.find(o => !o.value?.skip && o.id !== 'skip' && !o.disabled);
        if (!option) throw new Error(id + ' ' + prompt.sourceId);
        const result = prompt.multi ? respondToPromptOptions(state, [option.id], prompt.playerId) : respondToPrompt(state, option.id, prompt.playerId);
        expect(result.success, id + ' ' + result.error).toBe(true);
        state = result.finalState;
    }
    throw new Error(id);
}

function trigger(core: ReturnType<typeof makeState>, id: string, timing: 'onTurnStart' | 'onTurnEnd' = 'onTurnStart', choices?: string[]) {
    const state = makeMatchState(core);
    const queued = collectTriggers(core, timing, { state: core, matchState: state, playerId: core.turnOrder[core.currentPlayerIndex], random: defaultTestRandom, now: 25 });
    if (!queued?.payload.triggers.length) return core;
    const result = maybeResolveReactionQueue(makeMatchState({ ...core, triggerQueue: queued.payload.triggers }), defaultTestRandom, 26);
    if (!result) throw new Error(id);
    return finish(result.state, id, choices);
}

it('回合开始时只为己方抽一张，其他玩家回合不抽', () => {
    for (const id of ['killer_plant_water_lily', 'killer_plant_water_lily_pod', 'astroknights_hidden_base']) {
        const core = scenario(id);
        expect(trigger({ ...core, currentPlayerIndex: 1 }, id).players['0'].hand, id).toHaveLength(0);
        expect(trigger(core, id).players['0'].hand.map(c => c.uid), id).toEqual(['draw']);
        if (id === 'astroknights_hidden_base') {
            const empty = scenario(id);
            empty.bases[0].minions = [];
            expect(trigger(empty, id).players['0'].hand).toHaveLength(0);
        }
    }
});

it('萌芽自毁后把牌库中低力量随从额外打到原基地', () => {
    for (const id of ['killer_plant_sprout', 'all_stars_sprout', 'all_stars_sprout_pod']) {
        const core = trigger(scenario(id), id, 'onTurnStart', ['draw']);
        expect(core.players['0'].discard.map(c => c.uid), id).toContain('source');
        expect(core.bases[0].minions.map(m => m.uid), id).toContain('draw');
        expect(core.players['0'].deck.map(c => c.uid)).toEqual(['large']);
    }
});

it('章鱼博士在回合开始选择降低本基地临界点四点', () => {
    for (const id of ['sinister_six_doctor_octopus', 'sinister_six_doctor_octopus_pod']) {
        const core = trigger(scenario(id), id);
        expect(getEffectiveBreakpoint(core, 0), id).toBe(8);
    }
});

it('结束回合时收回另一基地被他人控制的己方随从', () => {
    const id = 'ignobles_foot_of_the_king';
    const core = scenario(id);
    core.bases[1].minions[0].controller = '1';
    const after = trigger(core, id, 'onTurnEnd');
    expect(after.bases[1].minions[0]).toMatchObject({ uid: 'remote', owner: '0', controller: '0' });
});

it('野餐只限制对手将自己拥有的低力量随从打到其他基地', () => {
    const id = 'teddy_bears_bear_picnic';
    for (const [defId, baseIndex, expected] of [['robot_zapbot', 0, true], ['robot_zapbot', 1, false], ['robot_warbot', 1, true]] as const) {
        const core = scenario(id);
        core.currentPlayerIndex = 1;
        core.players['1'].hand = [makeCard('played', defId, 'minion', '1')];
        const result = runCommand(makeMatchState(core), { type: SU_COMMANDS.PLAY_MINION, playerId: '1', payload: { cardUid: 'played', baseIndex } });
        expect(result.success, defId + ':' + baseIndex).toBe(expected);
    }
});

function action(id: string, played: string, target?: string, choices?: string[]) {
    const core = scenario(id);
    core.players['0'].hand = [makeCard('played', played, 'action', '0')];
    const result = runCommand(makeMatchState(core), { type: SU_COMMANDS.PLAY_ACTION, playerId: '0',
        payload: { cardUid: 'played', targetBaseIndex: 0, targetMinionUid: target } });
    expect(result.success, id + ' ' + result.error).toBe(true);
    return finish(result.finalState, id, choices);
}

it('打出行动后给另一个己方随从加一点临时力量', () => {
    for (const id of ['kree_supreme_intelligence', 'kree_supreme_intelligence_pod']) {
        const core = action(id, 'wizard_portal', undefined, ['ally']);
        expect(core.bases[0].minions[0].tempPowerModifier, id).toBe(1);
        expect(core.bases[0].minions[1].tempPowerModifier).toBe(0);
    }
});

it('直接增强随从的行动可触发额外一枚力量标记', () => {
    const core = action('astroknights_alien_guru', 'dino_augmentation', 'ally');
    expect(core.bases[0].minions[0]).toMatchObject({ tempPowerModifier: 4, powerCounters: 1 });
});

it('普通行动加力后可把相同效果复制给天后', () => {
    const core = action('world_champs_diva', 'dino_augmentation', 'ally');
    expect(core.bases[0].minions.map(m => m.tempPowerModifier)).toEqual([4, 4]);
});

it('移动至带己方行动的基地触发力量标记', () => {
    for (const id of ['round_table_knights_the_green_knight', 'round_table_knights_the_questing_beast']) {
        const core = action(id, 'pirate_dinghy', 'remote', ['remote', 'remote']);
        expect(core.bases[0].minions.find(m => m.uid === 'remote')?.powerCounters, id).toBe(1);
    }
});
