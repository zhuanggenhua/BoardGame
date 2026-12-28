import { reduceTurnStartedEvent } from '../../domain/reduce';
import { getEffectivePower, getEffectivePowerBreakdown } from '../../domain/ongoingModifiers';
import { SU_EVENTS } from '../../domain/types';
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
        if (prompt.sourceId === 'all_stars_ensign') expect(prompt.playerId).toBe('0');
        const option = options.find(o => choices[n] && (o.id === choices[n] || Object.values(o.value ?? {}).includes(choices[n])))
            ?? options.find(o => !o.value?.skip && o.id !== 'skip' && !o.disabled);
        if (!option) throw new Error(id + ' ' + prompt.sourceId);
        const result = prompt.multi ? respondToPromptOptions(state, [option.id], prompt.playerId) : respondToPrompt(state, option.id, prompt.playerId);
        expect(result.success, id + ' ' + result.error).toBe(true);
        state = result.finalState;
    }
    throw new Error(id);
}


it('不屑一顾只降低当地对手随从力量，包括后来者，到自己回合开始恢复', () => {
    const id = 'vigilantes_shrug_it_off_pod';
    const core = scenario(id);
    core.bases[0].minions.push(makeMinion('enemy', 'robot_zapbot', '1', 2));
    const result = runCommand(makeMatchState(core), { type: SU_COMMANDS.USE_TALENT, playerId: '0', payload: { ongoingCardUid: 'source', baseIndex: 0 } });
    expect(result.success, result.error).toBe(true);
    const active = result.finalState.core;
    const [ally, enemy] = active.bases[0].minions;
    expect(getEffectivePower(active, ally, 0)).toBe(2);
    expect(getEffectivePowerBreakdown(active, enemy, 0).finalPower).toBe(1);
    const next = reduceTurnStartedEvent(active, { type: SU_EVENTS.TURN_STARTED, payload: { playerId: '1', turnNumber: 2 }, timestamp: 3 });
    const later = makeMinion('later', 'robot_zapbot', '1', 2);
    expect(getEffectivePower(next, later, 0)).toBe(1);
    expect(getEffectivePower(next, later, 1)).toBe(2);
    const expired = reduceTurnStartedEvent(next, { type: SU_EVENTS.TURN_STARTED, payload: { playerId: '0', turnNumber: 3 }, timestamp: 4 });
    expect(getEffectivePower(expired, enemy, 0)).toBe(2);
});

it('炮灰可替代同基地友军承受对手的消灭，也可放弃', () => {
    for (const id of ['star_roamers_ensign', 'star_roamers_ensign_pod']) for (const redirect of [true, false]) {
        const core = scenario(id);
        core.currentPlayerIndex = 1;
        core.players['1'].hand = [makeCard('hit', 'ninja_seeing_stars', 'action', '1')];
        const result = runCommand(makeMatchState(core), { type: SU_COMMANDS.PLAY_ACTION, playerId: '1', payload: { cardUid: 'hit', targetBaseIndex: 0, targetMinionUid: 'ally' } });
        expect(result.success, result.error).toBe(true);
        const after = finish(result.finalState, id, ['ally', redirect ? 'redirect' : 'skip']);
        expect(after.bases[0].minions.map(m => m.uid), id).toEqual([redirect ? 'ally' : 'source']);
    }
});

it('粉丝在自己回合从手牌弃置并抓一张，不消费随从额度', () => {
    const id = 'all_stars_fan_pod';
    const core = scenario('robot_zapbot');
    core.players['0'].hand = [makeCard('fan', id, 'minion', '0')];
    const result = runCommand(makeMatchState(core), { type: SU_COMMANDS.ACTIVATE_SPECIAL, playerId: '0', payload: { handCardUid: 'fan', baseIndex: 0 } });
    expect(result.success, result.error).toBe(true);
    const p = result.finalState.core.players['0'];
    expect(p.hand.map(c => c.uid)).toEqual(['draw']);
    expect(p.discard.map(c => c.uid)).toContain('fan');
    expect(p.minionsPlayed).toBe(0);
});

it('准备战斗可拿第二及第三张并指定把余牌放到底部', () => {
    const id = 'all_stars_prepare_for_battle_pod';
    const core = scenario('robot_zapbot');
    core.players['0'].hand = [makeCard('prepare', id, 'action', '0')];
    core.players['0'].deck.push(makeCard('third', 'wizard_portal', 'action', '0'), makeCard('last', 'robot_warbot', 'minion', '0'));
    const result = runCommand(makeMatchState(core), { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'prepare' } });
    expect(result.success, result.error).toBe(true);
    const p = finish(result.finalState, id, ['large', 'third', 'bottom']).players['0'];
    expect(p.hand.map(c => c.uid).sort()).toEqual(['large', 'third']);
    expect(p.deck.map(c => c.uid)).toEqual(['last', 'draw']);
});

function strike(id: string, attached: boolean) {
    const core = scenario(id);
    if (attached) core.bases[0].minions[0].attachedActions = core.bases[0].ongoingActions.splice(0);
    core.currentPlayerIndex = 1;
    core.players['1'].hand = [makeCard('hit', 'ninja_seeing_stars', 'action', '1')];
    const result = runCommand(makeMatchState(core), { type: SU_COMMANDS.PLAY_ACTION, playerId: '1', payload: { cardUid: 'hit' } });
    expect(result.success, result.error).toBe(true);
    return finish(result.finalState, id, ['ally']);
}

it('坟场用回手替代己方随从被消灭', () => {
    const core = strike('frankenstein_grave_situation_pod', false);
    expect(core.players['0'].hand.map(c => c.uid)).toContain('ally');
});

it('坚持住将宿主移至另一基地并摧毁自身', () => {
    const core = strike('kitty_cats_hang_in_there_pod', true);
    expect(core.bases[1].minions.map(m => m.uid)).toContain('ally');
    expect(core.players['0'].discard.map(c => c.uid)).toContain('source');
});

it('首张行动后可以额外打出加一并收回', () => {
    const id = 'world_champs_eh';
    const core = scenario('robot_zapbot');
    core.players['0'].hand = [makeCard('first', 'wizard_mystic_studies', 'action', '0'), makeCard('eh', id, 'action', '0')];
    const result = runCommand(makeMatchState(core), { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'first' } });
    expect(result.success, result.error).toBe(true);
    const after = finish(result.finalState, id, ['eh', 'ally', 'return']);
    expect(after.bases[0].minions[0].tempPowerModifier).toBe(1);
    expect(after.players['0'].hand.map(c => c.uid)).toContain('eh');
});

it('当地打出印制力量三的随从触发抓一张', () => {
    const id = 'teens_booty_trap';
    const core = scenario(id);
    core.players['0'].hand = [makeCard('three', 'robot_hoverbot', 'minion', '0')];
    core.players['0'].deck[0] = makeCard('card', 'wizard_portal', 'action', '0');
    const result = runCommand(makeMatchState(core), { type: SU_COMMANDS.PLAY_MINION, playerId: '0', payload: { cardUid: 'three', baseIndex: 0 } });
    expect(result.success, result.error).toBe(true);
    expect(finish(result.finalState, id).players['0'].hand).toHaveLength(1);
});

it('维京葬礼在宿主弃置后加分并移出自己拥有的宿主', () => {
    const id = 'vikings_viking_funeral_pod';
    const core = scenario(id);
    const host = makeMinion('host', 'dino_king_rex', '0', 7);
    host.attachedActions = core.bases[0].ongoingActions.splice(0);
    core.bases[0].minions = [host];
    const queued = collectTriggers(core, 'onMinionDiscardedFromBase', {
        state: core, matchState: makeMatchState(core), playerId: '0', baseIndex: 0,
        triggerMinion: host, triggerMinionUid: host.uid, triggerMinionDefId: host.defId, random: defaultTestRandom, now: 1,
    });
    core.bases[0].minions = [];
    core.players['0'].discard = [makeCard(host.uid, host.defId, 'minion', '0')];
    const resolved = maybeResolveReactionQueue(makeMatchState({ ...core, triggerQueue: queued!.payload.triggers }), defaultTestRandom, 2);
    expect(resolved?.events.map(e => e.type)).toEqual(expect.arrayContaining([SU_EVENTS.VP_AWARDED, SU_EVENTS.CARD_REMOVED_FROM_GAME]));
});

it('移入已有己方行动的基地后兰斯洛特加一枚标记', () => {
    const id = 'round_table_knights_lancelot';
    const core = scenario(id);
    core.bases[1].ongoingActions = [{ uid: 'a', defId: 'alien_jammed_signal', ownerId: '0' }];
    core.players['0'].hand = [makeCard('go', 'star_roamers_hyperspeed_10', 'action', '0')];
    const result = runCommand(makeMatchState(core), { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'go', targetBaseIndex: 0, targetMinionUid: 'source' } });
    expect(result.success, result.error).toBe(true);
    expect(finish(result.finalState, id, ['source', '1']).bases[1].minions.find(m => m.uid === 'source')?.powerCounters).toBe(1);
});

it('怨灵将临界点提高三，被消灭时当地己方随从加二', () => {
    const id = 'wraithrustlers_slimy';
    const core = scenario(id);
    expect(getEffectiveBreakpoint(core, 0)).toBe(getEffectiveBreakpoint(scenario('robot_zapbot'), 0) + 3);
    core.players['0'].hand = [makeCard('clear', 'miskatonic_those_meddling_kids_pod', 'action', '0')];
    const result = runCommand(makeMatchState(core), { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'clear' } });
    expect(result.success, result.error).toBe(true);
    expect(finish(result.finalState, id, ['destroy', 'source']).bases[0].minions[0].tempPowerModifier).toBe(2);
});

it('对手随从第一次加力后当地友军只加一', () => {
    const id = 'sheep_counting_sheep';
    const core = scenario(id);
    core.currentPlayerIndex = 1;
    core.bases[0].minions.push(makeMinion('opponent', 'robot_zapbot', '1', 2));
    core.players['1'].actionLimit = 2;
    core.players['1'].hand = ['a','b'].map(uid => makeCard(uid, 'dino_augmentation', 'action', '1'));
    let state = makeMatchState(core);
    for (const cardUid of ['a', 'b']) {
        const result = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '1', payload: { cardUid, targetBaseIndex: 0, targetMinionUid: 'opponent' } });
        expect(result.success, result.error).toBe(true);
        state = makeMatchState(finish(result.finalState, id, ['opponent']));
        expect(state.core.bases[0].minions[0].tempPowerModifier).toBe(1);
    }
});

it('紫金宝葫芦可移来低力量随从或将弃牌堆行动放到底部', () => {
    const id = 'huluwawa_purple_gold_gourd';
    for (const mode of ['move', 'bottom']) {
        const core = scenario(id);
        core.bases[0].minions[0].attachedActions = core.bases[0].ongoingActions.splice(0);
        core.players['0'].discard.push(makeCard('act', 'wizard_portal', 'action', '0'));
        const result = runCommand(makeMatchState(core), { type: SU_COMMANDS.USE_TALENT, playerId: '0', payload: { ongoingCardUid: 'source', baseIndex: 0 } });
        expect(result.success, result.error).toBe(true);
        const after = finish(result.finalState, id, [mode, mode === 'move' ? 'remote' : 'act']);
        if (mode === 'move') expect(after.bases[0].minions.map(m => m.uid)).toContain('remote');
        else expect(after.players['0'].deck.at(-1)?.uid).toBe('act');
    }
});
