import { expect, it } from 'vitest';
import { createSeededRandom, createInitialSystemState, executePipeline } from '../../../engine';
import { FateDominationDomain } from '../domain';
import { finishFateRoundEvents, reduceFateRound } from '../domain/roundLifecycle';
import { emptyFateBattleResult } from '../domain/battleAwards';
import { projectFateEvent } from '../domain/privacySystem';
import { projectFatePlayerView } from '../domain/playerView';
import { IMPLEMENTED_SERVANT_IDS } from '../data/identityImplementation';
import { createReplayAdapter } from '../../../engine/adapter';
import { buildFateAiLegalActions } from '../ai';
import { engineConfig } from '../game';

function make(sakura: boolean) {
    const random = createSeededRandom('shinji-book');
    const core = FateDominationDomain.setup(['0', '1', '2'], random);
    core.players['0'].masterId = 'm_shinji';
    core.players['0'].commandSpells = 0;
    core.players['0'].victoryPoints = 5;
    core.players['1'].masterId = sakura ? 'm_sakura' : 'm_waver';
    return { core, random };
}

it('樱不在场时替换御主，保留从者与牌并重置资源', () => {
    const { core, random } = make(false);
    const original = core.players['0'];
    const event = finishFateRoundEvents(core, [], random, { timestamp: 1 }).find(e => e.type === 'BATTLE_RESOLVED')!;
    if (event.type !== 'BATTLE_RESOLVED') throw new Error('missing round event');
    const player = reduceFateRound(core, event).players['0'];
    expect(player).toMatchObject({ masterId: 'm_sakura', servantId: original.servantId, mana: 4, commandSpells: 2, victoryPoints: 5 });
    expect(player.hand).toEqual(original.deck.slice(0, 3));
});

it('樱在场时从未使用的已实装从者随机替换，牌库不泄露', () => {
    const { core, random } = make(true);
    const event = finishFateRoundEvents(core, [], random, { timestamp: 1 }).find(e => e.type === 'BATTLE_RESOLVED')!;
    if (event.type !== 'BATTLE_RESOLVED') throw new Error('missing round event');
    const replacement = event.payload.shinjiReplacements![0];
    expect(replacement.servantId).toBeTruthy();
    expect(Object.values(core.players).map(player => player.servantId)).not.toContain(replacement.servantId);
    const player = reduceFateRound(core, event).players['0'];
    expect(player).toMatchObject({ servantId: replacement.servantId, commandSpells: 3, shinjiBookUsed: true });
    expect(player.hand.length).toBeGreaterThan(0);
    const view = projectFateEvent(event, core, '1');
    expect(JSON.stringify(view.payload)).not.toContain('"deck"');
});

it('战败扣除令咒但不低于零，胜利不扣除', () => {
    const { core } = make(false);
    core.players['0'].commandSpells = 1;
    const loss = { ...emptyFateBattleResult('0'), locationId: 'miyama' as const, status: 'deferred' as const };
    const event = { type: 'LOCATION_RESOLVED' as const, payload: { locationId: 'miyama' as const, results: [loss] }, timestamp: 1 };
    const lost = FateDominationDomain.reduce(core, event);
    expect(lost.players['0'].commandSpells).toBe(0);
    expect(FateDominationDomain.reduce(lost, event).players['0'].commandSpells).toBe(0);
    expect(FateDominationDomain.reduce(core, { ...event, payload: { ...event.payload, results: [{ ...loss, status: 'representative-win' }] } }).players['0'].commandSpells).toBe(1);
});

it('没有可替换从者时保留身份且伪臣之书不再重复触发', () => {
    const ids = [...IMPLEMENTED_SERVANT_IDS];
    const random = createSeededRandom('shinji-no-servant');
    const core = FateDominationDomain.setup(ids.map((_, i) => String(i)), random);
    ids.forEach((servantId, i) => { core.players[String(i)].servantId = servantId; });
    Object.assign(core.players['0'], { masterId: 'm_shinji', commandSpells: 0 });
    core.players['1'].masterId = 'm_sakura';
    const event = finishFateRoundEvents(core, [], random, { timestamp: 1 }).find(e => e.type === 'BATTLE_RESOLVED')!;
    if (event.type !== 'BATTLE_RESOLVED') throw new Error('missing round event');
    expect(event.payload.shinjiReplacements).toEqual([{ playerId: '0' }]);
    const next = reduceFateRound(core, event);
    expect(next.players['0']).toMatchObject({ servantId: ids[0], commandSpells: 0, shinjiBookUsed: true });
    const again = finishFateRoundEvents(next, [], random, { timestamp: 2 }).find(e => e.type === 'BATTLE_RESOLVED')!;
    if (again.type !== 'BATTLE_RESOLVED') throw new Error('missing round event');
    expect(again.payload.shinjiReplacements).toEqual([]);
});

it('替换樱后玩家视图公开御主并保留从者的隐藏边界', () => {
    const { core, random } = make(false);
    const event = finishFateRoundEvents(core, [], random, { timestamp: 1 }).find(e => e.type === 'BATTLE_RESOLVED')!;
    if (event.type !== 'BATTLE_RESOLVED') throw new Error('missing round event');
    const next = reduceFateRound(core, event);
    const own = projectFatePlayerView(next, '0');
    const other = projectFatePlayerView(next, '1');
    expect(own.players['0'].masterId).toBe('m_sakura');
    expect(other.players['0'].masterId).toBe('m_sakura');
    expect(other.players['0'].servantId).toBe('');
    expect(other.players['0'].hand).toEqual([]);
});

it('替换后的樱能产生并通过领域校验的 AI 行动', () => {
    const state = createReplayAdapter(FateDominationDomain, 'shinji-ai').setup(['0', '1', '2']);
    state.core.players['0'].masterId = 'm_shinji';
    state.core.players['0'].commandSpells = 0;
    state.core.players['1'].masterId = 'm_waver';
    state.core.players['2'].masterId = 'm_kirei';
    const event = finishFateRoundEvents(state.core, [], createSeededRandom('shinji-ai'), { timestamp: 1 }).find(value => value.type === 'BATTLE_RESOLVED');
    if (!event || event.type !== 'BATTLE_RESOLVED') throw new Error('missing round event');
    state.core = reduceFateRound(state.core, event);
    state.core.currentPlayerId = '0';
    expect(state.core.players['0'].masterId).toBe('m_sakura');
    const actions = buildFateAiLegalActions({ state, playerId: '0' });
    expect(actions.length).toBeGreaterThan(0);
    for (const action of actions) expect(FateDominationDomain.validate(state, { ...action.commands[0], playerId: '0' } as never).valid).toBe(true);
});

it('正式结算管线在回合结束提交伪臣之书替换事实', () => {
    const ids = ['0', '1', '2'], random = createSeededRandom('shinji-round-pipeline');
    let state = { core: FateDominationDomain.setup(ids, random), sys: createInitialSystemState(ids, engineConfig.systems, 'shinji-round-pipeline') };
    state.core.phase = 'battle'; state.core.currentPlayerId = '0';
    state.core.players['0'].masterId = 'm_shinji'; state.core.players['0'].commandSpells = 0;
    state.core.players['1'].masterId = 'm_waver'; state.core.players['2'].masterId = 'm_kirei';
    let completed = false;
    for (let step = 0; step < 10 && !completed; step++) {
        const resolution = state.core.battleResolution;
        const locationId = resolution?.step === 'locations' ? resolution.locationIds.find(id => !state.core.resolvedLocations.includes(id)) : undefined;
        const command = locationId ? { type: 'RESOLVE_LOCATION' as const, playerId: state.core.currentPlayerId, payload: { locationId } }
            : { type: 'ADVANCE_PHASE' as const, playerId: state.core.currentPlayerId, payload: {} };
        const result = executePipeline({ domain: FateDominationDomain, systems: engineConfig.systems }, state, command, random, ids);
        expect(result.success, String(result.error)).toBe(true);
        completed = result.events.some(value => value.type === 'BATTLE_RESOLVED');
        state = result.state;
    }
    expect(completed).toBe(true);
    expect(state.core.players['0']).toMatchObject({ masterId: 'm_sakura', commandSpells: 2, mana: 4 });
});

it('正式结算管线在樱在场时提交从者替换并保留慎二', () => {
    const ids = ['0', '1', '2'], random = createSeededRandom('shinji-sakura-pipeline');
    let state = { core: FateDominationDomain.setup(ids, random), sys: createInitialSystemState(ids, engineConfig.systems, 'shinji-sakura-pipeline') };
    state.core.phase = 'battle'; state.core.currentPlayerId = '0';
    state.core.players['0'].masterId = 'm_shinji'; state.core.players['0'].commandSpells = 0;
    state.core.players['1'].masterId = 'm_sakura'; state.core.players['2'].masterId = 'm_kirei';
    const original = state.core.players['0'].servantId;
    let completed = false;
    for (let step = 0; step < 10 && !completed; step++) {
        const resolution = state.core.battleResolution;
        const locationId = resolution?.step === 'locations' ? resolution.locationIds.find(id => !state.core.resolvedLocations.includes(id)) : undefined;
        const command = locationId ? { type: 'RESOLVE_LOCATION' as const, playerId: state.core.currentPlayerId, payload: { locationId } }
            : { type: 'ADVANCE_PHASE' as const, playerId: state.core.currentPlayerId, payload: {} };
        const result = executePipeline({ domain: FateDominationDomain, systems: engineConfig.systems }, state, command, random, ids);
        expect(result.success, String(result.error)).toBe(true);
        completed = result.events.some(value => value.type === 'BATTLE_RESOLVED');
        state = result.state;
    }
    expect(completed).toBe(true);
    expect(state.core.players['0']).toMatchObject({ masterId: 'm_shinji', commandSpells: 3, shinjiBookUsed: true });
    expect(state.core.players['0'].servantId).not.toBe(original);
    expect(state.core.players['0'].hand).toHaveLength(3);
});
