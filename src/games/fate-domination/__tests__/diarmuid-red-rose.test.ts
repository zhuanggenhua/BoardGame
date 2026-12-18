import { expect, it } from 'vitest';
import { createInitialSystemState, createSeededRandom, executePipeline } from '../../../engine';
import { FateDominationDomain } from '../domain';
import { FATE_SERVANT_BY_ID, FATE_SITUATIONS } from '../data';
import { calculateFatePower } from '../domain/power';
import { engineConfig } from '../game';
import { buildFateAiLegalActions } from '../ai';

it('破魔的红蔷薇使同战场对手的宝具威力归零，不影响自身和其他战场', () => {
    const ids = ['0', '1', '2']; const random = createSeededRandom('red-rose');
    const state = { core: FateDominationDomain.setup(ids, random), sys: createInitialSystemState(ids, engineConfig.systems, 'red-rose') };
    const { core } = state;
    core.phase = 'battle'; core.round = 3; core.currentPlayerId = '0';
    core.situation = FATE_SITUATIONS.find(situation => situation.id === 'sit1')!;
    core.battlefield.miyama.playerIds = ['0', '1']; core.battlefield.miyama.eventCards = [];
    core.battlefield.shinto.playerIds = ['2']; core.battlefield.shinto.eventCards = [];
    for (const [id, servant, skill] of [['0', 'servant-lancer', 'sc_diarmuid_2'], ['1', 'servant-saber', 'sc_saber_np'], ['2', 'servant-saber', 'sc_saber_np']] as const) {
        const player = core.players[id]; player.servantId = servant;
        player.skills = FATE_SERVANT_BY_ID[servant].skillCards!.map(card => ({ ...card, id: `${card.id}:${id}` }));
        player.activeSkills = [`${skill}:${id}`]; player.locationId = id === '2' ? 'shinto' : 'miyama';
    }
    core.players['1'].hand = [{ id: 'normal', definitionId: 'cardB1' }];
    core.players['1'].activeAttackIds = ['normal'];
    const before = ids.map(id => calculateFatePower(core, id, core.players[id].activeAttackIds));
    const result = executePipeline({ domain: FateDominationDomain, systems: engineConfig.systems }, state,
        { type: 'PLAY_SKILL', playerId: '0', payload: { skillId: 'sc_diarmuid_2:0' } }, random, ids);
    expect(result.success, result.error).toBe(true);
    const after = ids.map(id => calculateFatePower(result.state.core, id, core.players[id].activeAttackIds));
    const withoutNoble = structuredClone(core);
    withoutNoble.players['1'].activeSkills = [];
    expect(after[0]).toBe(before[0]);
    expect(after[1]).toBe(calculateFatePower(withoutNoble, '1', ['normal']));
    expect(after[1]).toBeLessThan(before[1]); expect(after[2]).toBe(before[2]);
});

it('红蔷薇换黄蔷薇扣除六点魔力、关闭红蔷薇并将黄蔷薇加入攻击', () => {
    const ids = ['0', '1']; const random = createSeededRandom('yellow-rose');
    const state = { core: FateDominationDomain.setup(ids, random), sys: createInitialSystemState(ids, engineConfig.systems, 'yellow-rose') };
    const { core } = state;
    core.phase = 'battle'; core.round = 3; core.currentPlayerId = '0';
    core.situation = FATE_SITUATIONS.find(situation => situation.id === 'sit1')!;
    core.battlefield.miyama.playerIds = ['0', '1']; core.battlefield.miyama.eventCards = [];
    for (const [id, servant] of [['0', 'servant-lancer'], ['1', 'servant-saber']] as const) {
        const player = core.players[id]; player.servantId = servant;
        player.skills = FATE_SERVANT_BY_ID[servant].skillCards!.map(card => ({ ...card, id: `${card.id}:${id}` }));
        player.locationId = 'miyama';
    }
    const lancer = core.players['0'];
    lancer.mana = 6;
    lancer.activeSkills = ['sc_diarmuid_2:0'];
    const command = { type: 'PLAY_SKILL' as const, playerId: '0', payload: { skillId: 'sc_diarmuid_2:0', abilityMode: 'yellow-rose' as const } };

    expect(FateDominationDomain.validate(state, command).valid).toBe(true);
    expect(buildFateAiLegalActions({ state, playerId: '0' }).some(candidate =>
        candidate.kind === 'yellow-rose-exchange'
        && (candidate.commands[0]?.payload as { abilityMode?: string }).abilityMode === 'yellow-rose',
    )).toBe(true);

    const result = executePipeline({ domain: FateDominationDomain, systems: engineConfig.systems }, state, command, random, ids);
    expect(result.success, result.error).toBe(true);
    const after = result.state.core.players['0'];
    expect(after.mana).toBe(0);
    expect(after.activeSkills).toEqual(['sc_diarmuid_1:0']);
    expect(after.usedAbilityIds).toContain('sc_diarmuid_2:0:yellow-rose');
    expect(after.playedFaceUpAttackThisRound).toBe(true);
    expect(after.playedSpecialAttackThisRound).toBe(true);
    expect(FateDominationDomain.validate(result.state, command).valid).toBe(false);
    expect(buildFateAiLegalActions({ state: result.state, playerId: '0' }).some(candidate =>
        candidate.kind === 'yellow-rose-exchange',
    )).toBe(false);
});

it('红蔷薇换黄蔷薇需要六点魔力', () => {
    const ids = ['0', '1']; const random = createSeededRandom('yellow-rose-insufficient-mana');
    const state = { core: FateDominationDomain.setup(ids, random), sys: createInitialSystemState(ids, engineConfig.systems, 'yellow-rose-insufficient-mana') };
    const { core } = state;
    core.phase = 'battle'; core.round = 3; core.currentPlayerId = '0';
    core.situation = FATE_SITUATIONS.find(situation => situation.id === 'sit1')!;
    core.battlefield.miyama.playerIds = ['0', '1']; core.battlefield.miyama.eventCards = [];
    for (const [id, servant] of [['0', 'servant-lancer'], ['1', 'servant-saber']] as const) {
        const player = core.players[id]; player.servantId = servant;
        player.skills = FATE_SERVANT_BY_ID[servant].skillCards!.map(card => ({ ...card, id: `${card.id}:${id}` }));
        player.locationId = 'miyama';
    }
    core.players['0'].mana = 5;
    core.players['0'].activeSkills = ['sc_diarmuid_2:0'];

    expect(FateDominationDomain.validate(state, {
        type: 'PLAY_SKILL', playerId: '0', payload: { skillId: 'sc_diarmuid_2:0', abilityMode: 'yellow-rose' },
    })).toMatchObject({ valid: false, error: 'notEnoughMana' });
});
