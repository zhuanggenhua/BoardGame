import { expect, it } from 'vitest';
import { createReplayAdapter } from '../../../engine/adapter';
import { FateDominationDomain } from '../domain';
import { canSelectFateAttack } from '../domain/attackSelection';
import { applyFateBattleScoreAdjustment, fatePostBattleScoreEvents } from '../domain/battleAwards';

const adapter = createReplayAdapter(FateDominationDomain, 'gil-independent');
function fixture() {
    const state = adapter.execute(adapter.setup(['0', '1', '2']), { type: 'SELECT_SERVANT', playerId: '0', payload: { servantId: 'servant-gilgamesh' } }).state;
    const player = state.core.players['0'];
    const skill = player.skills.find(item => item.id.startsWith('sc_gil_1:'))!;
    Object.assign(state.core, { phase: 'action', currentPlayerId: '0', turnOrder: ['0', '1', '2'] });
    Object.assign(player, { locationId: 'miyama', mana: 8, victoryPoints: 5 });
    state.core.battlefield.miyama.playerIds = ['0', '1'];
    state.core.players['1'].locationId = 'miyama';
    return { state, player, skill };
}

it('单独行动只允许当前行动顺位前半数使用', () => {
    const { state, skill } = fixture();
    expect(canSelectFateAttack(state.core, '0', skill.id).valid).toBe(true);
    state.core.turnOrder = ['1', '0', '2'];
    expect(canSelectFateAttack(state.core, '0', skill.id).valid).toBe(false);
});

it('单独行动得三战果，战败后失去五战果', () => {
    const { state, player, skill } = fixture();
    player.activeSkills = [skill.id];
    const command = { type: 'PLAY_SKILL' as const, playerId: '0', payload: { skillId: skill.id } };
    expect(FateDominationDomain.validate(state, command).valid).toBe(true);
    const next = adapter.execute(state, command).state;
    expect(next.core.players['0'].victoryPoints).toBe(8);
    const events = fatePostBattleScoreEvents(next.core, [{ playerId: '0', status: 'deferred' }], { timestamp: 1 });
    const settled = events.reduce(applyFateBattleScoreAdjustment, next.core);
    expect(settled.players['0'].victoryPoints).toBe(3);
});

it('天地乖离只令同战场控制特殊宝具的对手败北', () => {
    const { state, player } = fixture();
    const ea = player.skills.find(item => item.id.startsWith('sc_gil_np:'))!;
    player.activeSkills = [ea.id];
    state.core.phase = 'battle';
    const opponent = state.core.players['1'];
    opponent.skills = [{ id: 'sc_iskandar_np:test', name: '王之军势', type: '特殊/宝具', cost: 8, power: 0, desc: '' }];
    opponent.servantId = 'servant-rider';
    opponent.activeSkills = ['sc_iskandar_np:test'];
    const command = { type: 'PLAY_SKILL' as const, playerId: '0', payload: { skillId: ea.id } };
    expect(FateDominationDomain.validate(state, command).valid).toBe(true);
    const next = adapter.execute(state, command).state;
    expect(next.core.players['1'].defeatMarkers).toHaveLength(1);
    opponent.faceDownAttackIds = ['sc_iskandar_np:test'];
    expect(adapter.execute(state, command).state.core.players['1'].defeatMarkers).toHaveLength(0);
    opponent.faceDownAttackIds = [];
    opponent.skills[0].type = '力量/宝具';
    expect(adapter.execute(state, command).state.core.players['1'].defeatMarkers).toHaveLength(0);
    opponent.skills[0].type = '特殊';
    expect(adapter.execute(state, command).state.core.players['1'].defeatMarkers).toHaveLength(0);
});
