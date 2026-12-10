import { expect, it } from 'vitest';
import { createReplayAdapter } from '../../../engine/adapter';
import { FATE_MASTER_BY_ID } from '../data';
import { FateDominationDomain } from '../domain';
import { resolveFateAbilitySource } from '../domain/abilitySource';
import { projectFatePlayerView } from '../domain/playerView';

function makeState() {
    const adapter = createReplayAdapter(FateDominationDomain, 'art-of-death-activation');
    const state = adapter.setup(['0', '1']);
    const player = state.core.players['0'];
    player.masterId = 'm_ryuunosuke';
    player.skills = FATE_MASTER_BY_ID.m_ryuunosuke.skills!.map((skill, index) => ({ ...skill, id: `${skill.id}:${index}` }));
    player.activeSkills = [];
    return { adapter, state, skillId: player.skills.find(skill => skill.id.startsWith('s2:'))!.id };
}

it('死之艺术初始关闭，部署工房后激活', () => {
    const { adapter, state, skillId } = makeState();
    expect(resolveFateAbilitySource(state.core.players['0'], skillId)?.active).toBe(false);
    state.core.phase = 'outpost';
    state.core.currentPlayerId = '0';
    const next = adapter.execute(state, { type: 'DEPLOY_MASTER', playerId: '0', payload: { locationId: 'workshop' }, timestamp: 1 }).state;
    expect(next.core.players['0'].activeSkills).toContain(skillId);
    expect(resolveFateAbilitySource(next.core.players['0'], skillId)?.active).toBe(true);
    expect(projectFatePlayerView(next.core, '1').players['0'].activeSkills).toContain(skillId);
});

it.each(['representative-win', 'deferred'] as const)('战斗结果 %s 决定死之艺术是否激活', status => {
    const { state, skillId } = makeState();
    const next = FateDominationDomain.reduce(state.core, { type: 'LOCATION_RESOLVED', timestamp: 1, payload: {
        locationId: 'miyama', results: [{ playerId: '0', locationId: 'miyama', power: 1, eventVictoryPoints: 0, competitionVictoryPoints: 0, totalVictoryPoints: 0, status }],
    } });
    expect(next.players['0'].activeSkills.includes(skillId)).toBe(status === 'representative-win');
});
