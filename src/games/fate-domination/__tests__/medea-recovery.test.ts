import { expect, it } from 'vitest';
import { createReplayAdapter } from '../../../engine/adapter';
import { FateDominationDomain } from '../domain';
import { FATE_SERVANTS } from '../data';
import { finishFateRoundEvents } from '../domain/roundLifecycle';
import type { BattleResult } from '../domain/types';

it('神言魔术式在战败后将被移除的万符必应破戒归回技能区', () => {
    const state = createReplayAdapter(FateDominationDomain, 'medea-recovery').setup(['0', '1']);
    const core = state.core;
    const medea = FATE_SERVANTS.find(servant => servant.id === 'servant-caster')!;
    const wordOfGod = { ...medea.skillCards![0] };
    const ruleBreaker = { ...medea.skillCards![2] };
    Object.assign(core.players['0'], {
        servantId: medea.id,
        skills: [wordOfGod],
        activeSkills: [wordOfGod.id],
        removedSkills: [ruleBreaker],
        locationId: 'miyama',
    });
    core.players['1'].locationId = 'miyama';
    core.battlefield.miyama.playerIds = ['0', '1'];
    core.phase = 'battle';
    const results: BattleResult[] = [
        { playerId: '0', locationId: 'miyama', power: 4, eventVictoryPoints: 0, competitionVictoryPoints: 0, totalVictoryPoints: 0, status: 'deferred' },
        { playerId: '1', locationId: 'miyama', power: 8, eventVictoryPoints: 0, competitionVictoryPoints: 2, totalVictoryPoints: 2, status: 'representative-win' },
    ];
    const random = { random: () => .5, d: () => 1, range: (min: number) => min, shuffle: <T>(items: T[]) => [...items] };
    const events = finishFateRoundEvents(core, results, random, { timestamp: 1 });
    expect(events).toContainEqual(expect.objectContaining({ type: 'FATE_MEDEA_RULE_BREAKER_RECOVERED', payload: { playerId: '0', skillId: 'sc_medea_np' } }));
    const next = events.reduce(FateDominationDomain.reduce, core);
    expect(next.players['0'].skills.map(skill => skill.id)).toContain('sc_medea_np');
    expect(next.players['0'].removedSkills).toEqual([]);
});
