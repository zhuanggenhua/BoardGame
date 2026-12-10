import { expect, it } from 'vitest';
import { createInitialSystemState, createSeededRandom, executePipeline } from '../../../engine';
import { FATE_MASTER_BY_ID } from '../data';
import { FateDominationDomain } from '../domain';
import { engineConfig } from '../game';

it.each([true, false])('小圣杯在回合末淘汰结算之后判断回魔（淘汰：%s）', eliminated => {
    const ids = ['0', '1', '2', '3', '4'];
    const random = createSeededRandom('small-grail-elimination');
    const state = { core: FateDominationDomain.setup(ids, random), sys: createInitialSystemState(ids, engineConfig.systems, 'small-grail-elimination') };
    state.core.round = 8;
    state.core.phase = 'battle';
    state.core.battleResolution = { frameId: 'end', round: 8, locationIds: ['miyama', 'shinto', 'recon'], resolvedLocationIds: ['miyama', 'shinto', 'recon'], step: 'awards' };
    const player = state.core.players['0'];
    player.masterId = 'm_iliya';
    player.skills = FATE_MASTER_BY_ID.m_iliya.skills!.map((skill, index) => ({ ...skill, id: `${skill.id}:${index}` }));
    player.mana = 5;
    player.normalAttackPlayed = true;
    player.playedFaceUpAttackThisRound = false;
    for (const id of ids) state.core.players[id].victoryPoints = id === (eliminated ? '0' : '1') ? 0 : 10;
    state.core.turnOrder = ['4', '0', '1', '2', '3'];
    state.core.currentPlayerId = '4';
    const result = executePipeline({ domain: FateDominationDomain, systems: engineConfig.systems }, state,
        { type: 'ADVANCE_PHASE', playerId: '4', payload: {} }, random, ids);
    expect(result.success, String(result.error)).toBe(true);
    expect(result.state.core.players['0'].eliminated).toBe(eliminated);
    const gains = result.events.filter(event => event.type === 'FATE_MANA_GAINED' && event.payload.playerId === '0' && event.payload.sourceId === 'm_iliya_s3');
    expect(gains).toHaveLength(eliminated ? 0 : 1);
    expect(result.state.sys.actionLog.entries.filter(entry => entry.actorId === '0' && entry.kind === 'FATE_MANA_GAINED')).toHaveLength(eliminated ? 0 : 1);
});
