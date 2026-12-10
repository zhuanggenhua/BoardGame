import { expect, it } from 'vitest';
import { createInitialSystemState, createSeededRandom, executePipeline } from '../../../engine';
import { FateDominationDomain } from '../domain';
import { isFateZoukenDrainChoice } from '../domain/postBattleChoice';
import { prepareFatePostBattleEvents } from '../domain/postBattleChoice';
import { engineConfig } from '../game';
import type { Command, MatchState } from '../../../engine/types';
import type { FateDominationCore } from '../domain';
import { FATE_EVENTS } from '../data';

it('脏砚战胜其他玩家后选择吸取并完成回合', () => {
    const ids = ['0', '1'];
    const random = createSeededRandom('zouken-drain');
    let state: MatchState<FateDominationCore> = { core: FateDominationDomain.setup(ids, random), sys: createInitialSystemState(ids, engineConfig.systems, 'zouken-drain') };
    state.core = FateDominationDomain.reduce(state.core, { type: 'MASTER_SELECTED', payload: { playerId: '0', masterId: 'm_zouken' }, timestamp: 0 });
    state.core.phase = 'battle'; state.core.currentPlayerId = '0';
    Object.assign(state.core.players['0'], { locationId: 'miyama', mana: 5, manaGainedThisRound: 0 });
    Object.assign(state.core.players['1'], { locationId: 'miyama', mana: 5 });
    state.core.battlefield.miyama.playerIds = ids;
    state.core.battlefield.miyama.eventCards = [];
    state.core.currentEvents = { miyama: [], shinto: [] };
    state.core.ruleState.modifiers.push({ id: 'test-power', source: { sourceId: 'test', sourceKind: 'rule', ownerId: '0', controllerId: '0' }, kind: 'power-transform', selector: 'total', target: 'self', operation: 'add', value: 100 });
    const apply = (command: Command) => {
        const result = executePipeline({ domain: FateDominationDomain, systems: engineConfig.systems }, state, command, random, ids);
        expect(result.success, command.type).toBe(true); state = result.state;
    };
    apply({ type: 'ADVANCE_PHASE', playerId: '0', payload: {} });
    apply({ type: 'ADVANCE_PHASE', playerId: '1', payload: {} });
    const choice = state.sys.interaction.current;
    expect(isFateZoukenDrainChoice(choice)).toBe(true);
    apply({ type: 'SYS_INTERACTION_RESPOND', playerId: '0', payload: { interactionId: choice!.id, optionId: '1:3' } });
    expect(state.core.round).toBe(2);
    expect(state.core.players['1'].mana).toBe(2 + state.core.situation.printedMana);
    expect(state.core.players['0'].mana).toBe(8 + state.core.situation.printedMana);
    expect(state.sys.interaction.current).toBeUndefined();
});

it('无限魔力的败者不能被汲取，侦查则直接获得三点魔力', () => {
    const random = createSeededRandom('zouken-infinite-target');
    const core = FateDominationDomain.setup(['0', '1'], random);
    Object.assign(core.players['0'], { masterId: 'm_zouken', locationId: 'miyama', mana: 5 });
    Object.assign(core.players['1'], { masterId: 'm_sakura', locationId: 'miyama', mana: 3, corruptedGrailActive: true });
    core.battlefield.miyama.playerIds = ['0', '1']; core.battlefield.miyama.eventCards = [];
    core.battleResolution = { frameId: 'battle', round: 1, locationIds: ['miyama'], resolvedLocationIds: ['miyama'], step: 'awards' };
    const winner = { playerId: '0', locationId: 'miyama' as const, power: 5, eventVictoryPoints: 0, competitionVictoryPoints: 0, totalVictoryPoints: 0, status: 'representative-win' as const };
    const events = prepareFatePostBattleEvents(core, [winner], random, { timestamp: 0 });
    expect(events.some(event => event.type === 'FATE_POST_BATTLE_STARTED')).toBe(false);
    expect(events.some(event => event.type === 'FATE_MANA_GAINED' && event.payload.sourceId === 'm_zouken_s4')).toBe(false);
    core.players['0'].locationId = 'recon'; core.battlefield.recon.playerIds = ['0'];
    const recon = prepareFatePostBattleEvents(core, [{ ...winner, locationId: 'recon', status: 'recon' }], random, { timestamp: 0 });
    expect(recon).toContainEqual(expect.objectContaining({ type: 'FATE_MANA_GAINED', payload: { playerId: '0', amount: 3, sourceId: 'm_zouken_s4' } }));
});

it('战后恢复令咒与汲取同时存在时依次完成，且转换魔力只结算一次', () => {
    const ids = ['0', '1']; const random = createSeededRandom('zouken-drain-seal');
    let state: MatchState<FateDominationCore> = { core: FateDominationDomain.setup(ids, random), sys: createInitialSystemState(ids, engineConfig.systems, 'zouken-drain-seal') };
    state.core = FateDominationDomain.reduce(state.core, { type: 'MASTER_SELECTED', payload: { playerId: '0', masterId: 'm_zouken' }, timestamp: 0 });
    state.core.phase = 'battle'; state.core.currentPlayerId = '0';
    Object.assign(state.core.players['0'], { locationId: 'miyama', mana: 5, manaGainedThisRound: 0 });
    Object.assign(state.core.players['1'], { locationId: 'miyama', mana: 5 });
    const objective = FATE_EVENTS.find(card => card.id === 'fuyuki_E12')!;
    state.core.currentEvents = { miyama: [objective], shinto: [] };
    state.core.battlefield.miyama.playerIds = ids; state.core.battlefield.miyama.eventCards = [objective];
    state.core.ruleState.modifiers.push({ id: 'test-power', source: { sourceId: 'test', sourceKind: 'rule', ownerId: '0', controllerId: '0' }, kind: 'power-transform', selector: 'total', target: 'self', operation: 'add', value: 100 });
    const apply = (command: Command) => { const result = executePipeline({ domain: FateDominationDomain, systems: engineConfig.systems }, state, command, random, ids); expect(result.success, command.type).toBe(true); state = result.state; };
    apply({ type: 'ADVANCE_PHASE', playerId: '0', payload: {} });
    apply({ type: 'ADVANCE_PHASE', playerId: '1', payload: {} });
    let choice = state.sys.interaction.current!;
    apply({ type: 'SYS_INTERACTION_RESPOND', playerId: '0', payload: { interactionId: choice.id, optionId: 'restore' } });
    expect(state.core.players['0'].mana).toBe(9);
    choice = state.sys.interaction.current!; expect(isFateZoukenDrainChoice(choice)).toBe(true);
    apply({ type: 'SYS_INTERACTION_RESPOND', playerId: '0', payload: { interactionId: choice.id, optionId: '1:3' } });
    expect(state.core.round).toBe(2);
    expect(state.core.players['0'].mana).toBe(12 + state.core.situation.printedMana);
    expect(state.core.players['0'].commandSpells).toBe(0);
});
