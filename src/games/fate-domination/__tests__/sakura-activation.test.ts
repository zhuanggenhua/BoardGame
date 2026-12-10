import { expect, it } from 'vitest';
import { createSeededRandom, executePipeline } from '../../../engine';
import { FateDominationDomain } from '../domain';
import { reduceFateRound } from '../domain/roundLifecycle';
import { emptyFateBattleResult } from '../domain/battleAwards';
import { createReplayAdapter } from '../../../engine/adapter';
import { buildFateAiLegalActions } from '../ai';
import { engineConfig } from '../game';

function finish(scores: number[], round: number, masters: string[]) {
    const ids = ['0', '1', '2'];
    const core = FateDominationDomain.setup(ids, createSeededRandom('sakura-ranking'));
    core.round = round;
    ids.forEach((id, index) => Object.assign(core.players[id], { masterId: masters[index], victoryPoints: scores[index], mana: 4 }));
    return reduceFateRound(core, { type: 'BATTLE_RESOLVED', timestamp: 0, payload: { result: emptyFateBattleResult('0'), nextRound: round + 1 } });
}

it('樱严格垫底且并列第一中没有慎二时激活黑泥', () => {
    expect(finish([1, 3, 3], 3, ['m_sakura', 'm_waver', 'm_kirei']).players['0'].blackMudActive).toBe(true);
    expect(finish([1, 1, 3], 3, ['m_sakura', 'm_waver', 'm_kirei']).players['0'].blackMudActive).not.toBe(true);
    expect(finish([1, 3, 3], 3, ['m_sakura', 'm_waver', 'm_shinji']).players['0'].blackMudActive).not.toBe(true);
});

it('第八回合并列第一不激活圣杯，落后时激活并阻止下回合状况魔力变化', () => {
    expect(finish([4, 4, 1], 8, ['m_sakura', 'm_waver', 'm_kirei']).players['0'].corruptedGrailActive).not.toBe(true);
    const sakura = finish([3, 4, 1], 8, ['m_sakura', 'm_waver', 'm_kirei']).players['0'];
    expect(sakura.corruptedGrailActive).toBe(true);
    expect(sakura.mana).toBe(4);
});

it('无限魔力允许三张常规攻击，但战场仍要求有合法明牌', () => {
    const adapter = createReplayAdapter(FateDominationDomain, 'grail-attacks');
    let state = adapter.setup(['0', '1']);
    state = adapter.execute(state, { type: 'SELECT_MASTER', playerId: '0', payload: { masterId: 'm_sakura' } }).state;
    const player = state.core.players['0'];
    Object.assign(player, { corruptedGrailActive: true, mana: 0, locationId: 'miyama', hand: player.deck.slice(0, 3) });
    state.core.phase = 'action'; state.core.currentPlayerId = '0'; state.core.battlefield.miyama.playerIds = ['0'];
    const cardIds = player.hand.map(card => card.id);
    const command = (faceDownIds: string[]) => ({ type: 'CONFIRM_ATTACK' as const, playerId: '0', payload: { cardIds, faceDownIds, round: state.core.round } });
    expect(FateDominationDomain.validate(state, command(cardIds)).error).toBe('faceUpAttackRequired');
    expect(FateDominationDomain.validate(state, command(cardIds.slice(1))).valid).toBe(true);
    const legal = buildFateAiLegalActions({ playerId: '0', state });
    expect(legal.some(action => action.commands[0].type === 'CONFIRM_ATTACK' && (action.commands[0].payload as { cardIds: string[] }).cardIds.length === 3)).toBe(true);
    const result = executePipeline({ domain: FateDominationDomain, systems: engineConfig.systems }, state, command(cardIds.slice(1)), createSeededRandom('grail-payment'), ['0', '1']);
    expect(result.success).toBe(true);
    expect(result.state.core.players['0'].mana).toBe(0);
    expect(result.state.core.players['0'].activeAttackIds).toHaveLength(3);
    expect(result.events.find(event => event.type === 'ATTACKS_CONFIRMED')?.payload).toMatchObject({ manaSpent: 0 });
});
