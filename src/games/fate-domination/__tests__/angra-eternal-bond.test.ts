import { expect, it } from 'vitest';
import { createReplayAdapter } from '../../../engine/adapter';
import { FateDominationDomain } from '../domain';
import { emptyFateBattleResult } from '../domain/battleAwards';

const adapter = createReplayAdapter(FateDominationDomain, 'angra-bond');
it.each([true, false])('永世束缚取回复仇者，上一回合战败则加入攻击：%s', lost => {
    let state = adapter.execute(adapter.setup(['0', '1', '2']), { type: 'SELECT_SERVANT', playerId: '0', payload: { servantId: 'servant-avenger' } }).state;
    Object.assign(state.core, { phase: 'battle', round: 2 });
    Object.assign(state.core.players['0'], { locationId: 'miyama', hand: [], deck: [], discard: [{ id: 'avenger', definitionId: 'Card_Avenger' }, { id: 'other', definitionId: 'cardB1' }] });
    state.core.battlefield.miyama.playerIds = ['0', '1'];
    state.core.players['1'].locationId = 'miyama';
    state.core.resolvedResults = [{ ...emptyFateBattleResult('0'), locationId: 'miyama', status: lost ? 'deferred' : 'representative-win' }];
    state = { ...state, core: FateDominationDomain.reduce(state.core, { type: 'BATTLE_RESOLVED', timestamp: 1, payload: { result: state.core.resolvedResults[0], results: state.core.resolvedResults, nextRound: 3 } }) };
    const player = state.core.players['0'];
    const skill = player.skills.find(item => item.id.startsWith('sc_angra_2:'))!;
    // 新回合的抽牌与弃牌由测试重置为可观察的规则场景。
    Object.assign(player, { locationId: 'miyama', activeSkills: [skill.id], hand: [], discard: [{ id: 'avenger', definitionId: 'Card_Avenger' }, { id: 'other', definitionId: 'cardB1' }] });
    Object.assign(state.core, { phase: 'action', currentPlayerId: '0' });
    const command = { type: 'PLAY_SKILL' as const, playerId: '0', payload: { skillId: skill.id } };
    expect(FateDominationDomain.validate(state, command).valid).toBe(true);
    const next = adapter.execute(state, command).state.core.players['0'];
    expect(next.hand.map(card => card.id)).toEqual(['avenger']);
    expect(next.discard.map(card => card.id)).toEqual(['other']);
    expect(next.activeAttackIds).toEqual(lost ? ['avenger'] : []);
});
