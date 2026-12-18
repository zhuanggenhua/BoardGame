import { expect, it } from 'vitest';
import { createReplayAdapter } from '../../../engine/adapter';
import { FateDominationDomain } from '../domain';
import { FATE_SERVANTS } from '../data';
import { finishFateRoundEvents } from '../domain/roundLifecycle';
import type { BattleResult } from '../domain/types';

it('黄蔷薇在获胜后随机移除每名战败对手一张未激活技能，并在迪卢木多淘汰后归还', () => {
    const state = createReplayAdapter(FateDominationDomain, 'yellow-rose-removal').setup(['0', '1', '2']);
    const core = state.core;
    const lancer = FATE_SERVANTS.find(servant => servant.id === 'servant-lancer')!;
    const target = FATE_SERVANTS.find(servant => servant.id === 'servant-sasaki')!;
    Object.assign(core.players['0'], {
        servantId: lancer.id,
        skills: lancer.skillCards!.map(skill => ({ ...skill })),
        activeSkills: ['sc_diarmuid_1'],
        locationId: 'miyama',
    });
    Object.assign(core.players['1'], {
        servantId: target.id,
        skills: target.skillCards!.map(skill => ({ ...skill })),
        activeSkills: [],
        locationId: 'miyama',
    });
    core.players['2'].locationId = 'shinto';
    core.battlefield.miyama.playerIds = ['0', '1'];
    const results: BattleResult[] = [
        { playerId: '0', locationId: 'miyama', power: 9, eventVictoryPoints: 0, competitionVictoryPoints: 2, totalVictoryPoints: 2, status: 'representative-win' },
        { playerId: '1', locationId: 'miyama', power: 3, eventVictoryPoints: 0, competitionVictoryPoints: 0, totalVictoryPoints: 0, status: 'deferred' },
    ];
    core.phase = 'battle'; core.resolvedResults = results;
    const random = { random: () => .5, d: () => 1, range: (min: number) => min, shuffle: <T>(items: T[]) => [...items] };
    const events = finishFateRoundEvents(core, results, random, { timestamp: 1 });
    const removal = events.find(event => event.type === 'FATE_YELLOW_ROSE_SKILL_REMOVED');
    expect(removal).toMatchObject({ payload: { playerId: '0', targetPlayerId: '1', skillId: 'sc_sasaki_1' } });
    const afterRemoval = events.reduce(FateDominationDomain.reduce, core);
    expect(afterRemoval.players['1'].skills.map(skill => skill.id)).not.toContain('sc_sasaki_1');
    expect(afterRemoval.players['0'].yellowRoseRemovedSkills).toHaveLength(1);
    const restored = FateDominationDomain.reduce(afterRemoval, {
        type: 'FATE_PLAYER_ELIMINATED', payload: { playerId: '0', reason: 'game-effect' }, timestamp: 2,
    });
    expect(restored.players['1'].skills.map(skill => skill.id)).toContain('sc_sasaki_1');
});


it('黄蔷薇也移除被宣告败北且没有普通结算记录的对手技能', () => {
    const state = createReplayAdapter(FateDominationDomain, 'yellow-rose-defeat').setup(['0', '1']);
    const core = state.core;
    const lancer = FATE_SERVANTS.find(servant => servant.id === 'servant-lancer')!;
    const target = FATE_SERVANTS.find(servant => servant.id === 'servant-sasaki')!;
    Object.assign(core.players['0'], { servantId: lancer.id, skills: lancer.skillCards!.map(skill => ({ ...skill })), activeSkills: ['sc_diarmuid_1'], locationId: 'miyama' });
    Object.assign(core.players['1'], { servantId: target.id, skills: target.skillCards!.map(skill => ({ ...skill })), activeSkills: [], locationId: 'miyama' });
    core.battlefield.miyama.playerIds = ['0', '1'];
    const defeated = FateDominationDomain.reduce(core, { type: 'FATE_DEFEAT_DECLARED', payload: { playerId: '1', sourceId: 'test', direct: false, markerId: 'test' }, timestamp: 1 });
    const results: BattleResult[] = [{ playerId: '0', locationId: 'miyama', power: 9, eventVictoryPoints: 0, competitionVictoryPoints: 2, totalVictoryPoints: 2, status: 'representative-win' }];
    const random = { random: () => .5, d: () => 1, range: (min: number) => min, shuffle: <T>(items: T[]) => [...items] };
    const events = finishFateRoundEvents(defeated, results, random, { timestamp: 2 });
    expect(events.find(event => event.type === 'FATE_YELLOW_ROSE_SKILL_REMOVED')).toMatchObject({ payload: { targetPlayerId: '1', skillId: 'sc_sasaki_1' } });
});
