import { expect, it } from 'vitest';
import { createInitialSystemState, createSeededRandom, executePipeline } from '../../../engine';
import { FateDominationDomain } from '../domain';
import { FATE_SERVANT_BY_ID, FATE_SITUATIONS } from '../data';
import { calculateFatePower } from '../domain/power';
import { resolveFateAttack } from '../domain/attackSelection';
import { engineConfig } from '../game';
import { buildFateAiLegalActions } from '../ai';
import { emptyFateBattleResult } from '../domain/battleAwards';

function fixture(servantId: string, skillId: string) {
    const ids = ['0', '1', '2']; const random = createSeededRandom('gilles-medea');
    const state = { core: FateDominationDomain.setup(ids, random), sys: createInitialSystemState(ids, engineConfig.systems, 'gilles-medea') };
    const { core } = state; core.phase = 'action'; core.round = 3; core.currentPlayerId = '0';
    core.situation = FATE_SITUATIONS.find(s => s.id === 'sit1')!;
    core.battlefield.miyama.playerIds = ['0', '1']; core.battlefield.miyama.eventCards = [];
    core.players['0'].servantId = servantId;
    core.players['0'].masterId = 'm_rin';
    core.players['0'].skills = FATE_SERVANT_BY_ID[servantId].skillCards!.map(s => ({ ...s, id: `${s.id}:0` }));
    core.players['0'].activeSkills = [`${skillId}:0`]; core.players['0'].locationId = 'miyama'; core.players['0'].mana = 12;
    core.players['1'].locationId = 'miyama';
    const run = (payload: object, input = state) => executePipeline({ domain: FateDominationDomain, systems: engineConfig.systems }, input,
        { type: 'PLAY_SKILL', playerId: '0', payload }, random, ids);
    return { state, run };
}

it('水魔追加手牌并各自切换属性，拒绝重复、错误类型及余额不足', () => {
    const { state, run } = fixture('servant-gilles', 'sc_gilles_1');
    state.core.players['0'].hand = [{ id: 'a', definitionId: 'cardA4' }, { id: 'b', definitionId: 'cardA2' }, { id: 'c', definitionId: 'cardB1' }];
    const skillId = 'sc_gilles_1:0';
    expect(run({ skillId, waterCards: [{cardId:'a',type:'力量'}, {cardId:'a',type:'迅捷'}] }).success).toBe(false);
    expect(run({ skillId, waterCards: [{cardId:'c',type:'力量'}] }).success).toBe(false);
    expect(run({ skillId, waterCards: [{cardId:'a',type:'魔术'}] }).success).toBe(false);
    const ai = buildFateAiLegalActions({ playerId: '0', state });
    expect(ai.some(action => (action.commands[0].payload as {waterCards?: unknown[]}).waterCards?.length === 2)).toBe(true);
    const result = run({ skillId, waterCards: [{cardId:'a',type:'力量'}, {cardId:'b',type:'迅捷'}] });
    expect(result.success, result.error).toBe(true);
    const player = result.state.core.players['0'];
    expect(player.activeAttackIds).toEqual(['a', 'b']);
    expect(resolveFateAttack(player, 'a')?.definition.type).toBe('力量');
    expect(resolveFateAttack(player, 'b')?.definition.type).toBe('迅捷');
    expect(player.mana).toBeLessThan(12);
    expect(run({ skillId, waterCards: [] }, result.state).success).toBe(false);
});

it.each([0, 1, 2])('万符针对原有 %i 枚令咒结算，整局只能使用一次', (seals) => {
    const { state, run } = fixture('servant-caster', 'sc_medea_np');
    state.core.players['1'].commandSpells = seals;
    const before = calculateFatePower(state.core, '0', []);
    const result = run({ skillId: 'sc_medea_np:0', targetPlayerId: '1' });
    expect(result.success, result.error).toBe(true);
    expect(result.state.core.players['0'].skills.map(skill => skill.id)).not.toContain('sc_medea_np:0');
    expect(result.state.core.players['0'].removedSkills?.map(skill => skill.id)).toContain('sc_medea_np:0');
    expect(result.state.core.players['1'].commandSpells).toBe(Math.max(0, seals - 1));
    expect(result.state.core.players['1'].defeatMarkers.length > 0).toBe(seals <= 1);
    expect(calculateFatePower(result.state.core, '0', []) - before).toBe(seals === 0 ? 10 : 0);
    expect(run({ skillId: 'sc_medea_np:0', targetPlayerId: '1' }, result.state).success).toBe(false);
    const next = FateDominationDomain.reduce(result.state.core, { type: 'BATTLE_RESOLVED', payload: { result: emptyFateBattleResult('0'), nextRound: 4 }, timestamp: 0 });
    expect(next.players['0'].ruleBreakerUsed).toBe(true);
});

it('万符提供合法 AI 目标并拒绝异地目标', () => {
    const { state, run } = fixture('servant-caster', 'sc_medea_np');
    const skillId = 'sc_medea_np:0';
    expect(run({ skillId, targetPlayerId: '2' }).success).toBe(false);
    const actions = buildFateAiLegalActions({ playerId: '0', state });
    expect(actions.some(action => (action.commands[0].payload as {targetPlayerId?: string}).targetPlayerId === '1' && (action.commands[0].payload as {skillId?: string}).skillId === skillId)).toBe(true);
});
