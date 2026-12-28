import { startSmashUpReactionSession } from '../../domain/reactionSession';
import { createScoringBaseRef, createScoringSession, setScoringSession } from '../../domain/scoringSession';
import { getTitanDef } from '../../data/cards';
import { getEffectivePower } from '../../domain/ongoingModifiers';
import { beforeAll, expect, it } from 'vitest';
import { initAllAbilities } from '../../abilities';
import { getCardDef } from '../../data/cards';
import { getEffectiveBreakpoint } from '../../domain/ongoingModifiers';
import { collectTriggers } from '../../domain/ongoingEffects';
import { maybeResolveReactionQueue } from '../../domain/reactionQueue';
import { SU_COMMANDS, SU_EVENTS } from '../../domain/types';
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
            ?? options.find(o => !o.value?.skip && o.id !== 'skip' && !o.disabled)
            ?? options.find(o => o.value?.skip);
        if (!option) throw new Error(id + ' ' + prompt.sourceId + JSON.stringify([options.map(o => o.value), state.core.players['0'].hand, state.sys.phase]));
        const result = prompt.multi ? respondToPromptOptions(state, [option.id], prompt.playerId) : respondToPrompt(state, option.id, prompt.playerId);
        expect(result.success, id + ' ' + result.error).toBe(true);
        state = result.finalState;
    }
    throw new Error(id);
}

function trigger(core: ReturnType<typeof makeState>, id: string, timing: 'onTurnStart' | 'onTurnEnd' | 'beforeScoring' | 'afterScoring' = 'onTurnStart', choices?: string[]) {
    const state = makeMatchState(core);
    const queued = collectTriggers(core, timing, { state: core, matchState: state, baseIndex: 0, rankings: [{ playerId: '0', power: 8, vp: 2 }, { playerId: '1', power: 5, vp: 1 }], playerId: core.turnOrder[core.currentPlayerIndex], random: defaultTestRandom, now: 25 });
    if (!queued?.payload.triggers.length) return core;
    const result = maybeResolveReactionQueue(makeMatchState({ ...core, triggerQueue: queued.payload.triggers }), defaultTestRandom, 26);
    if (!result) throw new Error(id);
    return finish(result.state, id, choices);
}


it('回合开始时按场上己方随从数量、埋葬或累计标记进入指定基地', () => {
    for (const id of ['sphinx', 'changerbots_mergacon', 'sharks_helicoprion']) {
        const core = scenario('robot_zapbot');
        core.titans = [{ uid: 't', defId: id, faction: getTitanDef(id)!.faction, ownerId: '0', controllerId: '0',
            powerCounters: 0, talentUsed: false, location: { zone: 'setaside' }, metadata: { helicoprionCounters: 3 } }];
        if (id === 'sphinx') core.bases[0].buriedCards = [{ uid: 'buried', defId: 'robot_zapbot', trueOwnerId: '0', controllerId: '0', buriedFrom: 'hand' }];
        const after = trigger(core, id);
        expect(after.titans![0].location, id).toMatchObject({ zone: 'base', baseIndex: 0 });
        if (id === 'sphinx') expect(after.players['0'].hand.map(c => c.uid)).toContain('buried');
        if (id === 'sharks_helicoprion') expect(after.titans![0].metadata?.helicoprionCounters ?? 0).toBe(0);
    }
});

it('彩虹鸟天赋将低力量随从洗回牌库并可移动到另一基地', () => {
    const id = 'itty_critters_rainboroc';
    const core = scenario('robot_zapbot');
    core.players['0'].discard = [makeCard('small', 'robot_zapbot', 'minion', '0')];
    core.titans = [{ uid: 't', defId: id, faction: getTitanDef(id)!.faction, ownerId: '0', controllerId: '0',
        powerCounters: 0, talentUsed: false, location: { zone: 'base', baseIndex: 0, enteredAt: 0 } }];
    const result = runCommand(makeMatchState(core), { type: SU_COMMANDS.USE_TALENT, playerId: '0', payload: { titanUid: 't', baseIndex: 0 } });
    expect(result.success, result.error).toBe(true);
    const after = finish(result.finalState, id);
    expect(after.players['0'].deck.map(c => c.uid)).toContain('small');
    expect(after.titans![0].location).toMatchObject({ zone: 'base', baseIndex: 1 });
});

it('仰慕者在手牌中主动弃置自身并抽一张，不消耗随从次数', () => {
    const id = 'all_stars_fan';
    const core = scenario('robot_zapbot');
    core.players['0'].hand = [makeCard('fan', id, 'minion', '0')];
    const result = runCommand(makeMatchState(core), { type: SU_COMMANDS.ACTIVATE_SPECIAL, playerId: '0', payload: { handCardUid: 'fan', baseIndex: 0 } });
    expect(result.success, result.error).toBe(true);
    const p = result.finalState.core.players['0'];
    expect(p.hand.map(c => c.uid)).toEqual(['draw']);
    expect(p.discard.map(c => c.uid)).toContain('fan');
    expect(p.minionsPlayed).toBe(0);
});

it('诱惑者只在对手随从本回合移入时获得一次加二', () => {
    for (const id of ['mermaids_temptress', 'mermaids_temptress_pod']) {
        const core = scenario(id);
        const host = core.bases[0].minions[1];
        expect(getEffectivePower({ ...core, minionsMovedToBaseThisTurn: { '0': { 0: 1 } } }, host, 0), id).toBe(host.basePower);
        expect(getEffectivePower({ ...core, minionsMovedToBaseThisTurn: { '1': { 0: 2 } } }, host, 0), id).toBe(host.basePower + 2);
    }
});

it('祭司仅在本基地有自己埋葬的牌时获得两点力量', () => {
    const core = scenario('ancient_egyptians_priest_of_anubis_pod');
    const host = core.bases[0].minions[1];
    expect(getEffectivePower(core, host, 0)).toBe(host.basePower);
    core.bases[0].buriedCards = [{ uid: 'buried', defId: 'robot_zapbot', trueOwnerId: '0', controllerId: '0', buriedFrom: 'hand' }];
    expect(getEffectivePower({ ...core }, host, 0)).toBe(host.basePower + 2);
});

function before(id: string) {
    const hand = id === 'mega_troopers_lightning_rescue';
    const core = scenario(hand ? 'robot_zapbot' : id);
    core.players['0'].deck = Array.from({ length: 10 }, (_, i) => makeCard('draw-' + i, 'robot_warbot', 'minion', '0'));
    core.players['0'].hand = [makeCard('bonus', hand ? 'wizard_portal' : 'cyborg_apes_going_bananas', 'action', '0')];
    if (hand) core.players['0'].hand.push(makeCard('rescue', id, 'action', '0'));
    core.bases[0].minions.push(makeMinion('anchor', 'dino_king_rex', '1', 7));
    const ref = createScoringBaseRef(core, 0)!;
    const initial = setScoringSession(makeMatchState(core), {
        ...createScoringSession(core, [0]), lockedBaseRefs: [ref], currentBaseRef: ref, currentStep: 'awaiting-response-window',
    });
    const state = startSmashUpReactionSession(initial, {
        frameId: 'score-before:0:shared', frameKind: 'score-before', phase: 'optional',
        activePlayerId: '0', currentPlayerId: '0', consecutivePasses: 0, sourceBaseIndex: 0, responseWindowType: 'meFirst',
    });
    state.sys.phase = 'scoreBases';
    const result = runCommand(state, hand
        ? { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'rescue', targetBaseIndex: 0 } }
        : { type: SU_COMMANDS.ACTIVATE_SPECIAL, playerId: '0', payload: { minionUid: 'source', baseIndex: 0 } });
    expect(result.success, id + ' ' + result.error).toBe(true);
    return result;
}

it('计分前手动发动蓝骑士临时加二', () => {
    const result = before('mega_troopers_blue_trooper');
    expect(result.events).toContainEqual(expect.objectContaining({ type: SU_EVENTS.TEMP_POWER_ADDED,
        payload: expect.objectContaining({ minionUid: 'source', amount: 2 }) }));
});

it('计分前通过手牌特殊行动或场上内鬼额外打出一张行动', () => {
    for (const id of ['super_spies_mole', 'mega_troopers_lightning_rescue']) {
        const result = before(id);
        const after = finish(result.finalState, id, ['bonus', 'ally']);
        expect(after.players['0'].discard.map(c => c.uid), id + JSON.stringify([after.players['0'].hand.map(c => c.uid),after.resolvingActions])).toContain('bonus');
    }
});

it('计分前消灭对手一个低印制力量随从', () => {
    const id = 'luchadors_capa_roja_pod';
    const core = scenario(id);
    core.bases[0].minions.push(makeMinion('enemy', 'robot_zapbot', '1', 2));
    expect(trigger(core, id, 'beforeScoring').players['1'].discard.map(c => c.uid)).toContain('enemy');
});

it('获胜基地上额外得到一分', () => {
    const id = 'princesses_happily_ever_after_pod';
    const core = trigger(scenario(id), id, 'afterScoring');
    expect(core.players['0'].vp).toBe(1);
    expect(core.players['1'].vp).toBe(0);
});

it('计分后随风而逝可将己方随从转移至其他基地', () => {
    for (const id of ['tornados_gone_with_the_wind', 'tornados_gone_with_the_wind_pod']) {
        const core = scenario('robot_zapbot');
        core.players['0'].hand = [makeCard('act', id, 'action', '0')];
        const ref = createScoringBaseRef(core, 0)!;
        const state = setScoringSession(makeMatchState(core), {
            ...createScoringSession(core, [0]), lockedBaseRefs: [ref], currentBaseRef: ref, currentStep: 'awaiting-response-window',
        });
        state.sys.phase = 'scoreBases';
        const window = startSmashUpReactionSession(state, {
            frameId: 'score-after:0:shared', frameKind: 'score-after', phase: 'optional',
            activePlayerId: '0', currentPlayerId: '0', consecutivePasses: 0, sourceBaseIndex: 0, responseWindowType: 'afterScoring',
        });
        const played = runCommand(window, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'act', targetBaseIndex: 0 } });
        expect(played.success, id + ' ' + played.error).toBe(true);
        const after = finish(played.finalState, id, ['ally']);
        expect(after.bases.find(b => b.defId === 'base_b')?.minions.map(m => m.uid), id).toContain('ally');
    }
});

it('天赋允许在指定基地额外打出随从', () => {
    for (const id of ['trickster_enshrouding_mist_pod', 'miskatonic_eldritch_gate_pod']) {
        const core = scenario(id);
        core.madnessDeck = ['special_madness'];
        const result = runCommand(makeMatchState(core), { type: SU_COMMANDS.USE_TALENT, playerId: '0', payload: { ongoingCardUid: 'source', baseIndex: 0 } });
        expect(result.success, id + ' ' + result.error).toBe(true);
        const after = finish(result.finalState, id);
        expect(after.players['0'].baseLimitedMinionQuota?.[0], id).toBe(1);
        if (id.startsWith('miskatonic')) expect(after.players['0'].hand.map(c => c.defId)).toContain('special_madness');
    }
});
