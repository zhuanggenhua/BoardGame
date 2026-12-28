import { beforeAll, it, expect } from 'vitest';
import { initAllAbilities } from '../../abilities';
import atlas from '../../data/englishAtlasMap.json';
import { triggerBaseAbility, triggerExtendedBaseAbility } from '../../domain/baseAbilities';
import { getEffectiveBreakpoint } from '../../domain/ongoingModifiers';
import { reduce } from '../../domain/reduce';
import { SU_COMMANDS } from '../../domain/types';
import { makeState, makeBase, makeCard, makeMinion, makePlayer, makeMatchState, getOptionalSimpleChoicePrompt, getSimpleChoicePrompt, getPromptOption, getPromptOptions, respondToPromptOptions, respondToPrompt, expectNoPrompt } from '../helpers';
import { dummyRandom } from './base-contract-helpers';
import { runCommand } from '../testRunner';

beforeAll(() => initAllAbilities());

function destroy(power: number, owner = '0', same = false) {
    const target = makeMinion('fallen', 'robot_zapbot', owner, power);
    const state = makeMatchState(makeState({
        players: {
            '0': makePlayer('0', { hand: [makeCard('action', 'vampire_big_gulp', 'action', '0')] }),
            '1': makePlayer('1'),
        },
        bases: [makeBase('base_the_jungle', same ? [] : [target]), makeBase('base_boneyard', same ? [target] : [])],
    }));
    const result = runCommand(state, {
        type: SU_COMMANDS.PLAY_ACTION, playerId: '0',
        payload: { cardUid: 'action', targetBaseIndex: same ? 1 : 0, targetMinionUid: 'fallen' },
    });
    expect(result.success, result.error).toBe(true);
    const prompt = getOptionalSimpleChoicePrompt(result.finalState);
    const resolved = prompt?.sourceId === 'vampire_big_gulp'
        ? respondToPrompt(result.finalState, getPromptOption(prompt, o => o.value?.minionUid === 'fallen', 'target').id, '0')
        : result;
    expect(resolved.success, resolved.error).toBe(true);
    expect(resolved.finalState.core.players[owner].discard.map(c => c.uid), getOptionalSimpleChoicePrompt(resolved.finalState)?.sourceId).toContain('fallen');
    return resolved.finalState;
}

it('埋骨地只在本人回合从异地埋葬力量至多三的己方随从，跳过不占次数', () => {
    const state = destroy(3);
    const prompt = getSimpleChoicePrompt(state, 'base_boneyard');
    expect(prompt.playerId).toBe('0');
    const skip = getPromptOption(prompt, o => o.value?.skip, 'skip');
    const declined = respondToPrompt(state, skip.id, '0');
    expect(declined.success).toBe(true);
    expect(declined.finalState.core.usedBaseAbilitiesThisTurn ?? []).toHaveLength(0);
    const result = respondToPrompt(destroy(3), 'bury', '0');
    expect(result.success).toBe(true);
    const core = result.finalState.core;
    expect(core.players['0'].discard.map(c => c.uid)).not.toContain('fallen');
    expect(core.bases[1].buriedCards).toHaveLength(1);
    expect(core.usedBaseAbilitiesThisTurn).toContainEqual(expect.objectContaining({ baseDefId: 'base_boneyard', playerId: '0' }));
    expectNoPrompt(destroy(4));
    expectNoPrompt(destroy(3, '1'));
    expectNoPrompt(destroy(3, '0', true));
});

it('漂亮美眉八个英文基地逐格对应图集印刷顺序', () => {
    const ids = ['base_enchanted_glade', 'base_fairy_ring', 'base_house_of_nine_lives', 'base_cat_fanciers_alley',
        'base_land_of_balance', 'base_pony_paradise', 'base_beautiful_castle', 'base_castle_of_ice'] as const;
    ids.forEach((id, index) => expect(atlas[id]).toEqual({ atlasId: 'tts_atlas_1219', index }));
});

function setup(id: string) {
    const state = makeState({
        bases: [
            makeBase(id, [makeMinion('first', 'robot_zapbot', '0', 2), makeMinion('enemy', 'robot_warbot', '1', 4)]),
            makeBase('base_b', [makeMinion('remote', 'robot_zapbot', '0', 2)]),
        ],
        baseDeck: ['base_the_jungle'],
    });
    return { state, baseDefId: id, baseIndex: 0, playerId: '0', now: 1, rankings: [{ playerId: '0', power: 10, vp: 4 }] };
}

it('岛链在计分后额外添加顶牌基地，已有基地保留', () => {
    const ctx = setup('base_island_chain');
    const { events } = triggerBaseAbility(ctx.baseDefId, 'afterScoring', ctx);
    expect(events.reduce(reduce, ctx.state).bases.map(b => b.defId)).toEqual(['base_island_chain', 'base_b', 'base_the_jungle']);
});

it('岛峰回合开始只在恰有一个己方随从时放置标记', () => {
    const ctx = setup('base_island_peak');
    const fire = () => triggerBaseAbility(ctx.baseDefId, 'onTurnStart', ctx).events;
    expect(fire().reduce(reduce, ctx.state).bases[0].minions.map(m => m.powerCounters ?? 0)).toEqual([1, 0]);
    ctx.state.bases[0].minions.push(ctx.state.bases[1].minions.pop()!);
    expect(fire()).toHaveLength(0);
});

it('热带天堂所有玩家都在场才归零', () => {
    const { state } = setup('base_tropical_paradise');
    expect(getEffectiveBreakpoint(state, 0)).toBe(0);
    state.bases[0].minions.pop();
    expect(getEffectiveBreakpoint(state, 0)).toBe(20);
});

it('魔像城堡给冠军所有基地的随从各一枚标记', () => {
    const ctx = setup('base_golem_schloss');
    const { events } = triggerBaseAbility(ctx.baseDefId, 'afterScoring', ctx);
    expect(events.reduce(reduce, ctx.state).bases.flatMap(b => b.minions.map(m => m.powerCounters ?? 0))).toEqual([1, 0, 1]);
});

it('哥布林洞穴依次征询各席位，跳过者不掷币，下一位正面独得一分', () => {
    const ctx = setup('base_goblin_caves');
    let count = 0;
    const random = { ...dummyRandom, random: () => { count++; return 0.9; } };
    const result = triggerBaseAbility(ctx.baseDefId, 'afterScoring', { ...ctx, matchState: makeMatchState(ctx.state), random });
    const first = getSimpleChoicePrompt(result.matchState!, 'base_goblin_caves_offer');
    const skipped = respondToPrompt(result.matchState!, getPromptOption(first, o => o.value?.skip, 'skip').id, '0', random);
    expect(count).toBe(0);
    expect(getSimpleChoicePrompt(skipped.finalState, 'base_goblin_caves_offer').playerId).toBe('1');
    const played = respondToPrompt(skipped.finalState, 'flip', '1', random);
    expect(played.success, played.error).toBe(true);
    expect(played.finalState.core.players['0'].vp).toBe(0);
    expect(played.finalState.core.players['1'].vp).toBe(1);
    expect(count).toBe(1);
    expectNoPrompt(played.finalState);
});

it('无面者之城同名牌搜寻完成后封住本回合第二次搜寻', () => {
    const ctx = setup('base_faceless_city');
    ctx.state.players['0'].deck = ['a', 'b'].map(uid => makeCard(uid, 'robot_zapbot', 'minion', '0'));
    const fire = (state: typeof ctx.state) => triggerBaseAbility(ctx.baseDefId, 'onMinionPlayed', {
        ...ctx, state, matchState: makeMatchState(state), minionDefId: 'robot_zapbot', random: dummyRandom,
    });
    const state = fire(ctx.state).matchState!;
    const prompt = getSimpleChoicePrompt(state, 'base_faceless_city_choose');
    const response = respondToPrompt(state, getPromptOption(prompt, o => o.value?.cardUid === 'a', 'a').id, '0');
    expect(response.finalState.core.players['0'].hand.map(c => c.uid)).toContain('a');
    expect(fire(response.finalState.core)).toEqual({ events: [] });
});

it('德尔斐神谕展示顶牌，只抽取行动牌', () => {
    for (const action of [true, false]) {
        const ctx = setup('base_oracle_at_delphi');
        ctx.state.players['0'].deck = [makeCard('top', action ? 'wizard_portal' : 'robot_zapbot', action ? 'action' : 'minion', '0')];
        const { events } = triggerBaseAbility(ctx.baseDefId, 'onMinionPlayed', { ...ctx, random: dummyRandom });
        const p = events.reduce(reduce, ctx.state).players['0'];
        expect(p.hand.map(c => c.uid)).toEqual(action ? ['top'] : []);
        expect(p.deck.map(c => c.uid)).toEqual(action ? [] : ['top']);
    }
});

it('山丘回合开始、牧场移入与绵羊神社揭示分别拉取异地随从', () => {
    for (const id of ['base_the_hill', 'base_the_pasture', 'base_sheep_shrine']) {
        const ctx = setup(id);
        const args = { ...ctx, matchState: makeMatchState(ctx.state), minionUid: 'first', random: dummyRandom };
        const result = id === 'base_the_hill' ? triggerBaseAbility(id, 'onTurnStart', args)
            : triggerExtendedBaseAbility(id, id === 'base_the_pasture' ? 'onMinionMoved' : 'onBaseRevealed', args);
        const prompt = getSimpleChoicePrompt(result.matchState!, id);
        const response = respondToPrompt(result.matchState!, getPromptOption(prompt, o => o.value?.minionUid === 'remote', id).id, '0');
        expect(response.success, response.error).toBe(true);
        expect(response.finalState.core.bases[0].minions.map(m => m.uid), id).toContain('remote');
        expect(response.finalState.core.bases[1].minions, id).toHaveLength(0);
    }
});

it('尖椅厅在打出过随从的回合末消灭自己拥有的随从并抽牌', () => {
    const ctx = setup('base_spikey_chair_room');
    const player = ctx.state.players['0'];
    player.deck = [makeCard('top', 'robot_zapbot', 'minion', '0')];
    const fire = () => triggerBaseAbility(ctx.baseDefId, 'onTurnEnd', { ...ctx, matchState: makeMatchState(ctx.state), random: dummyRandom });
    expect(fire().events).toHaveLength(0);
    player.minionsPlayedPerBase = { 0: 1 };
    const state = fire().matchState!;
    const option = getPromptOption(getSimpleChoicePrompt(state, ctx.baseDefId), o => o.value?.minionUid === 'remote', 'remote');
    const response = respondToPrompt(state, option.id, '0');
    expect(response.finalState.core.players['0'].discard.map(c => c.uid)).toContain('remote');
    expect(response.finalState.core.players['0'].hand.map(c => c.uid)).toContain('top');
});

it('哥布林洞穴反面只弃自己选的两张牌，然后轮到下一位决定', () => {
    const ctx = setup('base_goblin_caves');
    ctx.state.players['0'].hand = ['a', 'b', 'c'].map(uid => makeCard(uid, 'robot_zapbot', 'minion', '0'));
    const random = { ...dummyRandom, random: () => 0.1 };
    const { matchState } = triggerBaseAbility(ctx.baseDefId, 'afterScoring', { ...ctx, matchState: makeMatchState(ctx.state), random });
    const flip = respondToPrompt(matchState!, 'flip', '0', random);
    const discard = getSimpleChoicePrompt(flip.finalState, ctx.baseDefId);
    const chosen = getPromptOptions(discard).filter(o => ['a', 'c'].includes(o.value.cardUid));
    expect(chosen).toHaveLength(2);
    const next = respondToPromptOptions(flip.finalState, chosen.map(o => o.id), '0', random);
    expect(next.finalState.core.players['0'].hand.map(c => c.uid)).toEqual(['b']);
    expect(getSimpleChoicePrompt(next.finalState, 'base_goblin_caves_offer').playerId).toBe('1');
});
