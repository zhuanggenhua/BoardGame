import { describe, expect, it } from 'vitest';
import { createReplayAdapter } from '../../../engine/adapter';
import { FateDominationDomain } from '../domain';
import { canSelectFateAttack } from '../domain/attackSelection';
import { buildFateAiLegalActions } from '../ai';

const adapter = createReplayAdapter(FateDominationDomain, 'angra-bite');
function fixture(opponent: boolean) {
    const state = adapter.execute(adapter.setup(['0', '1', '2']), { type: 'SELECT_SERVANT', playerId: '0', payload: { servantId: 'servant-avenger' } }).state;
    const player = state.core.players['0'];
    const skill = player.skills.find(item => item.id.startsWith('sc_angra_3:'))!;
    Object.assign(state.core, { phase: 'action', currentPlayerId: '0' });
    Object.assign(player, { locationId: 'miyama', mana: 4, deck: [{ id: 'a', definitionId: 'cardB1' }, { id: 'b', definitionId: 'cardQ1' }], discard: [], hand: [] });
    state.core.battlefield.miyama.playerIds = opponent ? ['0', '1'] : ['0'];
    state.core.players['1'].locationId = opponent ? 'miyama' : 'shinto';
    return { state, player, skill };
}

describe('安格拉左右齿啮咬', () => {
    it('魔力不足八点时仍可选择此技能，并须支付印刷费用', () => {
        const { state, player, skill } = fixture(false);
        expect(canSelectFateAttack(state.core, '0', skill.id).valid).toBe(true);
        const command = { type: 'SELECT_ATTACK_CARD' as const, playerId: '0', payload: { cardId: skill.id } };
        expect(FateDominationDomain.validate(state, command).valid).toBe(true);
        player.mana = 2;
        expect(FateDominationDomain.validate(state, command).error).toBe('notEnoughMana');
    });
    it.each([true, false])('行动阶段按同战场对手抽牌或获得魔力：%s', opponent => {
        const { state, player, skill } = fixture(opponent);
        player.activeSkills = [skill.id];
        const command = { type: 'PLAY_SKILL' as const, playerId: '0', payload: { skillId: skill.id } };
        expect(FateDominationDomain.validate(state, command).valid).toBe(true);
        const result = adapter.execute(state, command);
        expect(result.state.core.players['0'].hand.map(card => card.id)).toEqual(opponent ? ['a', 'b'] : []);
        expect(result.state.core.players['0'].mana).toBe(opponent ? 4 : 8);
        expect(buildFateAiLegalActions({ state, playerId: '0' }).some(action => action.commands.some(candidate => candidate.type === 'PLAY_SKILL'
            && (candidate.payload as { skillId: string }).skillId === skill.id))).toBe(true);
        expect(FateDominationDomain.validate(result.state, command).valid).toBe(false);
    });
});
