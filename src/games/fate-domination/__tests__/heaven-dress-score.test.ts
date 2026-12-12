import { lockFateFixtureMasters } from './fixtures/openingIdentities';
import { expect, it } from 'vitest';
import { createInitialSystemState, createSeededRandom, executePipeline } from '../../../engine';
import { FATE_MASTER_BY_ID } from '../data';
import { FateDominationDomain } from '../domain';
import { engineConfig } from '../game';

it.each([true, false])('天之衣在上回合同场淘汰为 %s 时结算战果', same => {
    const ids = ['0', '1', '2', '3', '4'];
    const random = createSeededRandom(`heaven-dress-${same}`);
    const state = { core: FateDominationDomain.setup(ids, random), sys: createInitialSystemState(ids, engineConfig.systems, 'heaven-dress-score') };
    state.core = lockFateFixtureMasters(state.core);
    state.core.round = 8; state.core.phase = 'battle'; state.core.currentPlayerId = '4'; state.core.turnOrder = ['4', '0', '1', '2', '3'];
    state.core.battleResolution = { frameId: 'end', round: 8, locationIds: ['miyama', 'shinto', 'recon'], resolvedLocationIds: ['miyama', 'shinto', 'recon'], step: 'awards' };
    const illya = state.core.players['0']; illya.masterId = 'm_iliya'; illya.locationId = 'miyama';
    illya.skills = FATE_MASTER_BY_ID.m_iliya.skills!.map((skill, index) => ({ ...skill, id: `${skill.id}:${index}` }));
    illya.activeSkills = [illya.skills.find(skill => skill.id.startsWith('s4:'))!.id];
    state.core.players['1'].locationId = same ? 'miyama' : 'shinto';
    state.core.battlefield.miyama.playerIds = same ? ['0', '1'] : ['0']; state.core.battlefield.shinto.playerIds = same ? [] : ['1'];
    for (const id of ids) state.core.players[id].victoryPoints = id === '1' ? 0 : 10;
    const result = executePipeline({ domain: FateDominationDomain, systems: engineConfig.systems }, state,
        { type: 'ADVANCE_PHASE', playerId: '4', payload: {} }, random, ids);
    expect(result.success, String(result.error)).toBe(true);
    expect(result.state.core.players['0'].victoryPoints).toBe(same ? 12 : 10);
    expect(result.state.core.players['0'].heavenDressEliminated).toBe(false);
    expect(result.state.sys.actionLog.entries.some(entry => entry.kind === 'FATE_HEAVEN_DRESS_CHECKED')).toBe(false);
});

it('无人淘汰时不发放天之衣战果', () => {
    const ids = ['0', '1', '2', '3', '4'];
    const random = createSeededRandom('heaven-dress-no-elimination');
    const state = { core: FateDominationDomain.setup(ids, random), sys: createInitialSystemState(ids, engineConfig.systems, 'heaven-no-elimination') };
    state.core = lockFateFixtureMasters(state.core);
    state.core.round = 8; state.core.phase = 'battle'; state.core.currentPlayerId = '4'; state.core.turnOrder = ['4', '0', '1', '2', '3'];
    state.core.battleResolution = { frameId: 'end', round: 8, locationIds: ['miyama', 'shinto', 'recon'], resolvedLocationIds: ['miyama', 'shinto', 'recon'], step: 'awards' };
    const player = state.core.players['0']; player.masterId = 'm_iliya'; player.locationId = 'miyama';
    player.skills = FATE_MASTER_BY_ID.m_iliya.skills!.map((skill, index) => ({ ...skill, id: `${skill.id}:${index}` }));
    player.activeSkills = [player.skills.find(skill => skill.id.startsWith('s4:'))!.id];
    state.core.battlefield.miyama.playerIds = ['0', '1']; state.core.players['1'].locationId = 'miyama';
    for (const id of ids) state.core.players[id].victoryPoints = 10;
    const result = executePipeline({ domain: FateDominationDomain, systems: engineConfig.systems }, state,
        { type: 'ADVANCE_PHASE', playerId: '4', payload: {} }, random, ids);
    expect(result.success, String(result.error)).toBe(true);
    expect(result.state.core.players['0'].victoryPoints).toBe(10);
    expect(result.state.sys.actionLog.entries.some(entry => entry.kind === 'FATE_HEAVEN_DRESS_CHECKED')).toBe(false);
});
