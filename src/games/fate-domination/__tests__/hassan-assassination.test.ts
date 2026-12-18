import { expect, it } from 'vitest';
import { createReplayAdapter } from '../../../engine/adapter';
import { FateDominationDomain } from '../domain';
import { FATE_SERVANTS, FATE_SITUATIONS } from '../data';
import { execute } from '../domain/reducer';
import { fatePostBattleScoreEvents } from '../domain/battleAwards';
import { fatePreBattleDefeatEvents } from '../domain/preBattleEffects';

it('气息遮断在战力结算后令最高对手败北，然后由剩余参与者决定胜者', () => {
    const state = createReplayAdapter(FateDominationDomain, 'assassination').setup(['0', '1', '2']);
    const core = state.core; core.phase = 'battle'; core.currentPlayerId = '0';
    core.situation = FATE_SITUATIONS.find(item => item.id === 'sit1')!;
    core.currentEvents = { miyama: [], shinto: [] }; core.battlefield.miyama.eventCards = [];
    core.battlefield.miyama.playerIds = ['0', '1', '2'];
    for (const [id, servantId, power] of [['0', 'servant-hassan', 4], ['1', 'servant-sasaki', 9], ['2', 'servant-sasaki', 3]] as const) {
        const player = core.players[id]; const servant = FATE_SERVANTS.find(item => item.id === servantId)!;
        const skill = { ...servant.skillCards![0], power };
        Object.assign(player, { masterId: 'm_rin', servantId, skills: [skill], activeSkills: [skill.id], locationId: 'miyama', deploymentSlot: null, activeAttackIds: [] });
    }
    core.players['0'].usedAbilityIds = ['sc_hassan_1:battle'];
    const random = { random: () => .5, d: () => 1, range: (min: number) => min, shuffle: <T>(items: T[]) => [...items] };
    const events = execute(state, { type: 'RESOLVE_LOCATION', playerId: '0', payload: { locationId: 'miyama' }, timestamp: 1 }, random);
    expect(events.some(event => event.type === 'FATE_DEFEAT_DECLARED' && event.payload.playerId === '1')).toBe(true);
    const location = events.find(event => event.type === 'LOCATION_RESOLVED');
    expect(location?.type === 'LOCATION_RESOLVED' && location.payload.results.find(result => result.playerId === '0')?.status).toBe('representative-win');
});

it('妄想心音在仅剩一名其他玩家时使其败北，并将获胜战果翻倍', () => {
    const state = createReplayAdapter(FateDominationDomain, 'phantom-heart').setup(['0', '1', '2']);
    const core = state.core;
    const hassan = FATE_SERVANTS.find(item => item.id === 'servant-hassan')!;
    const phantomHeart = { ...hassan.skillCards!.find(skill => skill.id === 'sc_hassan_np')! };
    Object.assign(core.players['0'], {
        masterId: 'm_rin', servantId: hassan.id, skills: [phantomHeart], activeSkills: [phantomHeart.id],
        locationId: 'miyama', isRevealed: false,
    });
    Object.assign(core.players['1'], { locationId: 'miyama' });
    core.players['2'].eliminated = true;
    core.battlefield.miyama.playerIds = ['0', '1'];
    core.battlefield.shinto.playerIds = [];
    const preBattle = fatePreBattleDefeatEvents(core, { timestamp: 1, sourceCommandType: 'ACTION_PASSED' });
    expect(preBattle).toContainEqual(expect.objectContaining({ type: 'FATE_DEFEAT_DECLARED', payload: expect.objectContaining({ playerId: '1', sourceId: 'sc_hassan_np' }) }));
    const scoreEvents = fatePostBattleScoreEvents(core, [{ playerId: '0', status: 'representative-win', totalVictoryPoints: 5 }], { timestamp: 2 });
    expect(scoreEvents).toContainEqual(expect.objectContaining({ payload: { sourceId: 'sc_hassan_np', changes: [{ playerId: '0', amount: 5 }] } }));
    core.players['0'].isRevealed = true;
    expect(fatePreBattleDefeatEvents(core, { timestamp: 3, sourceCommandType: 'ACTION_PASSED' })).toEqual([]);
    expect(fatePostBattleScoreEvents(core, [{ playerId: '0', status: 'representative-win', totalVictoryPoints: 5 }], { timestamp: 4 })).toEqual([]);
});
