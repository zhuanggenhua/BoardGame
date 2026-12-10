import { expect, it } from 'vitest';
import { createReplayAdapter } from '../../../engine/adapter';
import { FateDominationDomain } from '../domain';

it('士郎的干将莫邪只能与两张常规牌同时追加打出', () => {
    const adapter = createReplayAdapter(FateDominationDomain, 'projection');
    let state = adapter.setup(['0', '1']);
    state = adapter.execute(state, { type: 'SELECT_MASTER', playerId: '0', payload: { masterId: 'm_shirou_emiya' } }).state;
    const player = state.core.players['0'];
    state.core.phase = 'action';
    state.core.currentPlayerId = '0';
    player.locationId = 'workshop';
    player.mana = 8;
    player.hand = player.deck.slice(0, 2);
    const extra = player.skills.find(skill => skill.id.startsWith('kanshou-bakuya:'));
    expect(extra).toBeDefined();
    const cardIds = [...player.hand.map(card => card.id), extra!.id];
    const makeCommand = (ids: string[]) => ({ type: 'CONFIRM_ATTACK' as const, playerId: '0', payload: { cardIds: ids, faceDownIds: ids.filter(id => id !== extra!.id), round: state.core.round } });
    expect(FateDominationDomain.validate(state, makeCommand([player.hand[0].id, extra!.id])).valid).toBe(false);
    player.mana = 7;
    expect(FateDominationDomain.validate(state, makeCommand(cardIds)).valid).toBe(false);
    player.mana = 8;
    const result = adapter.execute(state, { type: 'CONFIRM_ATTACK', playerId: '0', payload: { cardIds, faceDownIds: player.hand.map(card => card.id), round: state.core.round } });
    expect(result.state.core.players['0'].mana).toBe(7);
    expect(result.state.core.players['0'].activeSkills).toContain(extra!.id);
});
