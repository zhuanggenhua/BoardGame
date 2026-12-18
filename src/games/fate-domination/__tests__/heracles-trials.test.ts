import { expect, it } from 'vitest';
import { createReplayAdapter } from '../../../engine/adapter';
import { FateDominationDomain } from '../domain';
import { FATE_SERVANTS } from '../data';
import { finishFateRoundEvents } from '../domain/roundLifecycle';
import type { BattleResult } from '../domain/types';

it('十二试炼战败后获得三战果、扣除每名胜者战果并移除该牌，其他同名牌永久增加三威力', () => {
    const state = createReplayAdapter(FateDominationDomain, 'trials').setup(['0', '1', '2']);
    const core = state.core; const player = core.players['0'];
    const servant = FATE_SERVANTS.find(item => item.id === 'servant-heracles')!;
    Object.assign(player, { servantId: servant.id, skills: servant.skillCards!.map(card => ({ ...card })), activeSkills: ['sc_herc_1'], locationId: 'miyama', victoryPoints: 0 });
    Object.assign(core.players['1'], { locationId: 'miyama', victoryPoints: 1 });
    Object.assign(core.players['2'], { locationId: 'miyama', victoryPoints: 8 });
    core.battlefield.miyama.playerIds = ['0', '1', '2'];
    const result = (playerId: string, status: BattleResult['status'], points: number): BattleResult => ({ playerId, status, locationId: 'miyama', power: 5, eventVictoryPoints: points, competitionVictoryPoints: 0, totalVictoryPoints: points });
    const results = [result('0', 'deferred', 0), result('1', 'representative-win', 5), result('2', 'representative-win', 5)];
    core.resolvedResults = results; core.phase = 'battle';
    const random = { random: () => .5, d: () => 1, range: (min: number) => min, shuffle: <T>(items: T[]) => [...items] };
    const events = finishFateRoundEvents(core, results, random, { timestamp: 1 });
    const next = events.reduce(FateDominationDomain.reduce, core);
    expect(next.players['0'].victoryPoints).toBe(3);
    expect(next.players['1'].victoryPoints).toBe(3);
    expect(next.players['2'].victoryPoints).toBe(10);
    expect(next.players['0'].skills.map(card => [card.id, card.power])).toEqual([['sc_herc_2', 8], ['sc_herc_3', 8]]);
});
