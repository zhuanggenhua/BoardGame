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
            '1': makePlayer('1', { deck: [makeCard('oppDeck', 'wizard_portal', 'action', '1')] }),
        },
        bases: [base, makeBase('base_b', [makeMinion('remote', 'robot_zapbot', '0', 2)])],
    });
}

function finish(state: ReturnType<typeof makeMatchState>, id: string, choices: string[] = []) {
    for (let n = 0; n < 15; n++) {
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


it('葫芦小金刚只能在空基地替代通常随从打出', () => {
    const id = 'huluwawa_little_king_kong';
    const core = scenario('robot_zapbot');
    core.bases[1].minions = [];
    core.titans = [{ uid: 't', defId: id, faction: getTitanDef(id)!.faction, ownerId: '0', controllerId: '0', powerCounters: 0, talentUsed: false, location: { zone: 'setaside' } }];
    const result = runCommand(makeMatchState(core), { type: SU_COMMANDS.ACTIVATE_SPECIAL, playerId: '0', payload: { titanUid: 't', baseIndex: 1 } });
    expect(result.success, result.error).toBe(true);
    const after = finish(result.finalState, id, ['1']);
    expect(after.titans![0].location).toMatchObject({ baseIndex: 1 });
    expect(after.players['0'].minionsPlayed).toBe(1);
});

it('计分后粉骑士可把同基地的低力量友军送回手中', () => {
    const id = 'mega_troopers_pink_trooper_pod';
    const core = scenario(id);
    const ref = createScoringBaseRef(core, 0)!;
    const state = setScoringSession(makeMatchState(core), {
        ...createScoringSession(core, [0]), lockedBaseRefs: [ref], currentBaseRef: ref, currentStep: 'awaiting-response-window',
    });
    state.sys.phase = 'scoreBases';
    const window = startSmashUpReactionSession(state, {
        frameId: 'score-after:0:shared', frameKind: 'score-after', phase: 'optional',
        activePlayerId: '0', currentPlayerId: '0', consecutivePasses: 0, sourceBaseIndex: 0, responseWindowType: 'afterScoring',
    });
    const played = runCommand(window, { type: SU_COMMANDS.ACTIVATE_SPECIAL, playerId: '0', payload: { minionUid: 'source', baseIndex: 0 } });
    expect(played.success, played.error).toBe(true);
    expect(finish(played.finalState, id, ['ally']).players['0'].hand.map(c => c.uid)).toContain('ally');
});

function action(id: string, choices: string[]) {
    const core = scenario('robot_zapbot');
    core.players['0'].hand = [makeCard('play', id, 'action', '0'), makeCard('new', 'dino_king_rex', 'minion', '0')];
    core.players['0'].factions = ['wizards', 'robots'];
    core.players['1'].hand = [makeCard('opp', 'wizard_portal', 'action', '1')];
    core.players['1'].discard = [makeCard('old', 'wizard_portal', 'action', '1')];
    const ally = core.bases[0].minions[0];
    ally.powerCounters = 2;
    ally.attachedActions = [{ uid: 'attached', defId: 'dino_upgrade', ownerId: '0' }];
    const state = makeMatchState(core);
    if (id === 'giant_ant_under_pressure_pod') {
        state.sys.phase = 'scoreBases';
    }
    const start = state.sys.phase === 'scoreBases' ? startSmashUpReactionSession(state, {
        frameId: 'score-before:0:shared', frameKind: 'score-before', phase: 'optional',
        activePlayerId: '0', currentPlayerId: '0', consecutivePasses: 0, sourceBaseIndex: 0, responseWindowType: 'meFirst',
    }) : state;
    const played = runCommand(start, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'play', targetBaseIndex: 0, targetMinionUid: id === 'giant_ant_under_pressure_pod' ? undefined : 'ally' } });
    expect(played.success, id + played.error).toBe(true);
    return finish(played.finalState, id, choices);
}

it('取回己方附着的行动后消灭原宿主', () => {
    const core = action('luchadors_out_for_the_count_pod', ['ally', 'attached']);
    expect(core.players['0'].hand.map(c => c.uid)).toContain('attached');
    expect(core.players['0'].discard.map(c => c.uid)).toContain('ally');
});

it('转移力量标记保持总数，承受压力在计分前响应', () => {
    for (const id of ['giant_ant_a_kind_of_magic_pod', 'giant_ant_under_pressure_pod']) {
        const core = action(id, ['ally', 'remote', '2', 'done']);
        const all = core.bases.flatMap(b => b.minions);
        expect(all.find(m => m.uid === 'remote')?.powerCounters, id).toBeGreaterThan(0);
        expect(all.reduce((s, m) => s + m.powerCounters, 0)).toBe(2);
    }
});

it('伪装将原随从回手并把新随从额外打在同基地', () => {
    const core = action('ninja_disguise_pod', ['0', 'ally', 'new']);
    expect(core.players['0'].hand.map(c => c.uid)).toContain('ally');
    expect(core.bases[0].minions.map(m => m.uid)).toContain('new');
});

it('命名对手手中行动并弃掉，连同原弃牌洗回牌库', () => {
    const core = action('elder_thing_power_of_madness_pod', ['wizard_portal']);
    expect(core.players['1'].hand).toHaveLength(0);
    expect(core.players['1'].discard).toHaveLength(0);
    expect(core.players['1'].deck.map(c => c.uid)).toEqual(expect.arrayContaining(['old','opp']));
});

it('终极之歌在对方没有可打随从时仍允许己方额外打牌', () => {
    const core = action('mermaids_ultimate_song_pod', ['0', 'new']);
    expect(core.players['1'].hand).toHaveLength(1);
    expect(core.players['0'].baseLimitedMinionQuota).toEqual({ 0: 1 });
    expect(core.players['0'].actionLimit).toBe(2);
});
