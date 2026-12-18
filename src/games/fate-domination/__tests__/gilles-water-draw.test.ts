import { expect, it } from 'vitest';
import { createInitialSystemState, createSeededRandom, executePipeline } from '../../../engine';
import { FateDominationDomain } from '../domain';
import { FATE_SERVANT_BY_ID, FATE_SITUATIONS } from '../data';
import { engineConfig } from '../game';

it.each([
    { definitionId: 'cardA1', faceDown: false, draws: true },
    { definitionId: 'cardA1', faceDown: true, draws: false },
    { definitionId: 'cardB1', faceDown: false, draws: false },
])('水魔与 $definitionId 同时打出，暗置=$faceDown 时抽牌=$draws', ({ definitionId, faceDown, draws }) => {
    const ids = ['0', '1', '2'];
    const random = createSeededRandom('gilles-water');
    const state = { core: FateDominationDomain.setup(ids, random), sys: createInitialSystemState(ids, engineConfig.systems, 'gilles-water') };
    const { core } = state;
    core.phase = 'action'; core.round = 3; core.currentPlayerId = '0';
    core.situation = FATE_SITUATIONS.find(situation => situation.id === 'sit1')!;
    core.battlefield.miyama.playerIds = ['0']; core.battlefield.miyama.eventCards = [];
    const player = core.players['0'];
    player.servantId = 'servant-gilles';
    player.skills = FATE_SERVANT_BY_ID[player.servantId].skillCards!.map(skill => ({ ...skill, id: `${skill.id}:0` }));
    player.locationId = 'miyama'; player.mana = 12;
    player.hand = [{ id: 'paired', definitionId }];
    player.deck = [{ id: 'drawn', definitionId: 'cardA2' }]; player.discard = [];
    const result = executePipeline({ domain: FateDominationDomain, systems: engineConfig.systems }, state,
        { type: 'CONFIRM_ATTACK', playerId: '0', payload: { cardIds: ['sc_gilles_1:0', 'paired'], faceDownIds: faceDown ? ['paired'] : [], round: 3 } }, random, ids);
    expect(result.success, result.error).toBe(true);
    expect(result.state.core.players['0'].hand.some(card => card.id === 'drawn')).toBe(draws);
});
