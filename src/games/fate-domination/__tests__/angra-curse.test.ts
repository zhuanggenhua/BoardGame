import { expect, it } from 'vitest';
import { createInitialSystemState, createSeededRandom, executePipeline } from '../../../engine';
import { createRespondToPromptCommand, getCurrentInteractionData, getCurrentInteractionSummary } from '../../../engine/testing/interactionTestFacade';
import { FateDominationDomain } from '../domain';
import { engineConfig } from '../game';
import { FATE_ANGRA_DISCARD_CHOICE, FATE_ANGRA_STEAL_CHOICE } from '../domain/postBattleChoice';
import { fateAbilityUsageKey } from '../domain/abilitySource';
import type { Command, MatchState } from '../../../engine/types';
import type { FateDominationCore } from '../domain';

function curseGame(cards: Array<{ id: string; definitionId: string }>) {
    const ids = ['0', '1']; const random = createSeededRandom('angra-curse');
    let state: MatchState<FateDominationCore> = { core: FateDominationDomain.setup(ids, random), sys: createInitialSystemState(ids, engineConfig.systems, 'angra-curse') };
    state.core = FateDominationDomain.reduce(state.core, { type: 'SERVANT_SELECTED', payload: { playerId: '0', servantId: 'servant-avenger' }, timestamp: 0 });
    Object.assign(state.core, { phase: 'battle', currentPlayerId: '0' });
    Object.assign(state.core.players['0'], { locationId: 'miyama', hand: cards, activeAttackIds: [], selectedAttackIds: [], mana: 0 });
    const curse = state.core.players['0'].skills.find(skill => skill.id.startsWith('sc_angra_1:'))!;
    state.core.players['0'].activeSkills = [curse.id];
    state.core.players['0'].usedAbilityIds = [fateAbilityUsageKey(curse.id, 'action')];
    Object.assign(state.core.players['1'], { locationId: 'miyama', hand: [], activeAttackIds: [], selectedAttackIds: [], mana: 0 });
    state.core.battlefield.miyama.playerIds = ids;
    state.core.battlefield.miyama.eventCards = [];
    state.core.currentEvents = { miyama: [], shinto: [] };
    state.core.ruleState.modifiers.push({ id: 'winner', source: { sourceId: 'test', sourceKind: 'rule', ownerId: '1', controllerId: '1' }, kind: 'power-transform', selector: 'total', target: 'self', operation: 'add', value: 100 });
    const apply = (command: Command) => { const result = executePipeline({ domain: FateDominationDomain, systems: engineConfig.systems }, state, command, random, ids); expect(result.success, command.type).toBe(true); state = result.state; };
    apply({ type: 'ADVANCE_PHASE', playerId: '0', payload: {} });
    apply({ type: 'ADVANCE_PHASE', playerId: '1', payload: {} });
    return { get state() { return state; }, apply };
}

it('六张手牌由玩家选择四张，已弃复仇者逐张生成偷取选择', () => {
    const game = curseGame([
        { id: 'a1', definitionId: 'cardB1' }, { id: 'a2', definitionId: 'cardQ1' },
        { id: 'av1', definitionId: 'Card_Avenger' }, { id: 'av2', definitionId: 'Card_Avenger' },
        { id: 'keep1', definitionId: 'cardB2' }, { id: 'keep2', definitionId: 'cardQ2' },
    ]);
    expect(getCurrentInteractionSummary(game.state).sourceId).toBe(FATE_ANGRA_DISCARD_CHOICE);
    expect(getCurrentInteractionData<{ multi?: unknown }>(game.state)?.multi).toMatchObject({ min: 4, max: 4 });
    game.apply(createRespondToPromptCommand(game.state, { playerId: '0', optionIds: ['a1', 'a2', 'av1', 'av2'] }));
    expect(game.state.core.players['0'].hand.map(card => card.id)).toEqual(['keep1', 'keep2']);
    expect(game.state.core.players['0'].discard.map(card => card.id)).toEqual(['a1', 'a2', 'av1', 'av2']);
    expect(getCurrentInteractionSummary(game.state).sourceId).toBe(FATE_ANGRA_STEAL_CHOICE);
    expect(getCurrentInteractionData<{ metadata?: unknown }>(game.state)?.metadata).toMatchObject({ remainingSteals: 2, ordinal: 1, total: 2 });
    game.apply(createRespondToPromptCommand(game.state, { playerId: '0', optionId: 'winner:1' }));
    expect(getCurrentInteractionSummary(game.state).sourceId).toBe(FATE_ANGRA_STEAL_CHOICE);
    expect(getCurrentInteractionData<{ metadata?: unknown }>(game.state)?.metadata).toMatchObject({ remainingSteals: 1, ordinal: 2, total: 2 });
});

it('手牌不足四张时必须全部弃置', () => {
    const game = curseGame([{ id: 'a1', definitionId: 'cardB1' }, { id: 'av1', definitionId: 'Card_Avenger' }]);
    expect(getCurrentInteractionData<{ multi?: unknown }>(game.state)?.multi).toMatchObject({ min: 2, max: 2 });
    const invalid = executePipeline(
        { domain: FateDominationDomain, systems: engineConfig.systems },
        game.state,
        createRespondToPromptCommand(game.state, { playerId: '0', optionIds: ['a1'] }),
        createSeededRandom('invalid'),
        ['0', '1'],
    );
    expect(invalid.success).toBe(false);
});
