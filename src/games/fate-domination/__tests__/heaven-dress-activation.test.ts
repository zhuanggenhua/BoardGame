import { expect, it } from 'vitest';
import { createReplayAdapter } from '../../../engine/adapter';
import { FATE_MASTER_BY_ID } from '../data';
import { FateDominationDomain } from '../domain';

it.each([[7, false], [8, true], [9, true]] as const)('进入第 %i 回合时设置天之衣激活状态', (nextRound, active) => {
    const state = createReplayAdapter(FateDominationDomain, 'heaven-dress').setup(['0', '1']);
    const player = state.core.players['0'];
    player.masterId = 'm_iliya';
    player.skills = FATE_MASTER_BY_ID.m_iliya.skills!.map((skill, index) => ({ ...skill, id: `${skill.id}:${index}` }));
    player.activeSkills = [];
    state.core.round = nextRound - 1;
    const id = player.skills.find(skill => skill.id.startsWith('s4:'))!.id;
    const next = FateDominationDomain.reduce(state.core, { type: 'BATTLE_RESOLVED', timestamp: 1, payload: {
        nextRound, result: { playerId: '0', locationId: 'recon', power: 0, eventVictoryPoints: 0, competitionVictoryPoints: 0, totalVictoryPoints: 0, status: 'recon' },
    } });
    expect(next.players['0'].activeSkills.includes(id)).toBe(active);
});
