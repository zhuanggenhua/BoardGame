import { fateSituationEventCounts } from '../domain/environmentRules';
import { expect, it } from 'vitest';
import { createReplayAdapter } from '../../../engine/adapter';
import { FateDominationDomain } from '../domain';
import { FATE_MASTER_BY_ID, FATE_SERVANT_BY_ID, FATE_EVENTS } from '../data';
import { createSeededRandom, executePipeline } from '../../../engine';
import { setUndoAiSeatIds } from '../../../engine/systems/UndoSystem';

const adapter = createReplayAdapter(FateDominationDomain, 'setup-resources');

it('真人默认预览与 AI 初始候选都来自已实施身份池', () => {
    const ids = ['0', '1', '2'];
    const core = FateDominationDomain.setup(ids, createSeededRandom('implemented-identities'), {
        seatControllers: { '0': { type: 'human' }, '1': { type: 'local-ai' }, '2': { type: 'local-ai' } },
    });
    for (const player of Object.values(core.players)) {
        expect(FATE_MASTER_BY_ID[player.masterId].implementationStatus).toBeUndefined();
        expect(FATE_SERVANT_BY_ID[player.servantId].implementationStatus).toBeUndefined();
    }
    expect(core.players['1'].masterId).not.toBe(core.players['2'].masterId);
});

it('七人局电脑优先分配不重复的已实施角色', () => {
    const ids = ['0', '1', '2', '3', '4', '5', '6'];
    const seatControllers = Object.fromEntries(ids.slice(1).map(id => [id, { type: 'local-ai' }]));
    const core = FateDominationDomain.setup(ids, createSeededRandom('many-ai'), { seatControllers });
    const masters = ids.slice(1).map(id => core.players[id].masterId);
    expect(new Set(masters).size).toBe(6);
    expect(masters.every(id => FATE_MASTER_BY_ID[id].implementationStatus === undefined)).toBe(true);
    let state = setUndoAiSeatIds(adapter.setup(ids), ids.slice(1));
    const random = createSeededRandom('seven-player-identity-selection');
    for (const id of ids) {
        const payload = id === '0' ? { identities: { masterId: 'm_waver', servantId: 'servant-saber' } } : {};
        const result = executePipeline({ domain: FateDominationDomain, systems: [] }, state, { type: 'ADVANCE_PHASE', playerId: id, payload }, random, ids);
        expect(result.success, result.error).toBe(true);
        state = result.state;
    }
    expect(state.core.phase).toBe('outpost');
    expect(new Set(ids.map(id => state.core.players[id].masterId)).size).toBe(7);
    expect(new Set(ids.map(id => state.core.players[id].servantId)).size).toBe(7);
});

it('自动准备耗尽已实施御主后继续选择未被占用的角色', () => {
    const ids = ['0', '1', '2'];
    const random = createSeededRandom('implemented-master-exhausted');
    let state = adapter.setup(ids);
    const advance = (playerId: string, payload: { identities?: { masterId: string; servantId: string } }) => executePipeline(
        { domain: FateDominationDomain, systems: [] }, state, { type: 'ADVANCE_PHASE', playerId, payload }, random, ids,
    );
    for (const [playerId, masterId, servantId] of [['0', 'm_waver', 'servant-saber'], ['1', 'm_kirei', 'servant-rider']]) {
        const result = advance(playerId, { identities: { masterId, servantId } });
        expect(result.success, result.error).toBe(true);
        state = result.state;
    }
    const result = advance('2', {});
    expect(result.success, result.error).toBe(true);
    expect(result.state.core.phase).toBe('outpost');
    expect(['m_waver', 'm_kirei']).not.toContain(result.state.core.players['2'].masterId);
});

it('真人选择已实施御主后，两名电脑仍能完成不重复选角', () => {
    const ids = ['0', '1', '2'];
    let state = setUndoAiSeatIds(adapter.setup(ids), ['1', '2']);
    const random = createSeededRandom('human-implemented-master-two-ai');
    const command = { type: 'ADVANCE_PHASE', playerId: '0', payload: { identities: { masterId: 'm_waver', servantId: 'servant-saber' } } } as const;
    for (const step of [command, { type: 'ADVANCE_PHASE', playerId: '1', payload: {} }, { type: 'ADVANCE_PHASE', playerId: '2', payload: {} }] as const) {
        const result = executePipeline({ domain: FateDominationDomain, systems: [] }, state, step, random, ids);
        expect(result.success, result.error).toBe(true);
        state = result.state;
    }
    expect(state.core.phase).toBe('outpost');
    expect(new Set(ids.map(id => state.core.players[id].masterId)).size).toBe(3);
    expect(new Set(ids.map(id => state.core.players[id].servantId)).size).toBe(3);
});
it('首轮局势魔力在初始值之后发放，切换御主不会漏发或重复发放', () => {
    let state = adapter.setup(['0', '1', '2']);
    const bonus = state.core.situation.printedMana;
    const first = state.core.players['0'];
    expect(first.mana).toBe((FATE_MASTER_BY_ID[first.masterId].initMana ?? 4) + bonus);
    for (let i = 0; i < 2; i++) {
        const result = adapter.execute(state, { type: 'SELECT_MASTER', playerId: '0', payload: { masterId: 'm_zouken' } });
        expect(result.events.map(event => event.type)).toContain('MASTER_SELECTED');
        state = result.state;
        expect(state.core.players['0'].mana).toBe(Math.min(16, 10 + bonus));
        expect(state.core.players['0'].commandSpells).toBe(0);
    }
    const regular = FATE_MASTER_BY_ID[first.masterId];
    state = adapter.execute(state, { type: 'SELECT_MASTER', playerId: '0', payload: { masterId: regular.id } }).state;
    expect(state.core.players['0'].commandSpells).toBe(3);
    expect(state.core.players['0'].mana).toBe((regular.initMana ?? 4) + bonus);
});
it('士郎的初始魔力为二，首轮准备额外获得局势魔力', () => {
    let state = adapter.setup(['0', '1', '2']);
    const bonus = state.core.situation.printedMana;
    const result = adapter.execute(state, { type: 'SELECT_MASTER', playerId: '0', payload: { masterId: 'm_shirou_emiya' } });
    expect(result.events.some(event => event.type === 'MASTER_SELECTED')).toBe(true);
    state = result.state;
    expect(FATE_MASTER_BY_ID.m_shirou_emiya.initMana).toBe(2);
    expect(state.core.players['0'].mana).toBe(2 + bonus);
});
it('后续准备和部署分别遵守脏砚 16 与普通御主 12 魔力上限', () => {
    let state = adapter.setup(['0', '1', '2']);
    state = adapter.execute(state, { type: 'SELECT_MASTER', playerId: '0', payload: { masterId: 'm_zouken' } }).state;
    state.core.players['0'].mana = 15;
    state.core.players['1'].mana = 11;
    state.core.situationDeck = [{ ...state.core.situationDeck![0], printedMana: 4 }, ...state.core.situationDeck!.slice(1)];
    const next = FateDominationDomain.reduce(state.core, { type: 'BATTLE_RESOLVED', payload: { nextRound: 2, result: { playerId: '0', totalVictoryPoints: 0 } }, timestamp: 1 } as never);
    expect(next.players['0'].mana).toBe(16);
    expect(next.players['1'].mana).toBe(12);
    state.core.phase = 'outpost';
    state = adapter.execute(state, { type: 'DEPLOY_MASTER', playerId: '0', payload: { locationId: 'workshop' } }).state;
    expect(state.core.players['0'].mana).toBe(16);
});
it('令咒回复不超过普通魔力上限', () => {
    const state = adapter.setup(['0', '1', '2']);
    state.core.phase = 'action'; state.core.players['0'].mana = 11;
    const result = adapter.execute(state, { type: 'USE_COMMAND_SPELL', playerId: '0', payload: { effect: 'mana' } });
    expect(result.events.map(event => event.type)).toContain('COMMAND_SPELL_USED');
    expect(result.state.core.players['0'].mana).toBe(12);
    expect(result.state.core.players['0'].commandSpells).toBe(2);
});
it('首轮基础与局势追加事件都从完整洗混牌库抽取，不固定或排除命运之战', () => {
    const seen = new Set<string>();
    for (let seed = 0; seed < 12; seed++) {
        const core = createReplayAdapter(FateDominationDomain, `events-${seed}`).setup(['0', '1', '2']).core;
        const dealt = [...core.currentEvents.miyama, ...core.currentEvents.shinto];
        const counts=fateSituationEventCounts(core.situation);
        expect(dealt).toHaveLength(counts.miyama+counts.shinto);
        expect(core.battlefield.miyama.eventCards).toEqual(core.currentEvents.miyama);
        expect(core.battlefield.shinto.eventCards).toEqual(core.currentEvents.shinto);
        expect(core.eventDeckCount).toBe(FATE_EVENTS.length - dealt.length);
        expect([...dealt, ...core.eventDeck].map(card => card.id).sort()).toEqual(FATE_EVENTS.map(card => card.id).sort());
        seen.add(core.currentEvents.miyama[0].id);
    }
    expect(seen.size).toBeGreaterThan(1);
});
