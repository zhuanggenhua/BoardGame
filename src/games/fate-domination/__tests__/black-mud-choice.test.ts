import { expect, it } from 'vitest';
import { createInitialSystemState, createSeededRandom, executePipeline } from '../../../engine';
import { FateDominationDomain } from '../domain';
import { engineConfig } from '../game';
import { isFateBlackMudChoice } from '../domain/blackMudChoice';
import type { MatchState } from '../../../engine/types';
import type { FateDominationCore } from '../domain';

it.each([true, false])('准备阶段黑泥提供使用和跳过并完成结算：使用=%s', use => {
    const ids = ['0', '1'];
    const random = createSeededRandom('black-mud');
    let state: MatchState<FateDominationCore> = { core: FateDominationDomain.setup(ids, random), sys: createInitialSystemState(ids, engineConfig.systems, 'black-mud') };
    Object.assign(state.core.players['0'], { masterId: 'm_sakura', blackMudActive: true, mana: 4 });
    state.core.round = 2; state.core.phase = 'preparation'; state.core.currentPlayerId = '0';
    const requested = executePipeline({ domain: FateDominationDomain, systems: engineConfig.systems }, state, { type: 'ADVANCE_PHASE', playerId: '0', payload: {} }, random, ids);
    expect(requested.success).toBe(true);
    state = requested.state;
    const choice = state.sys.interaction.current;
    expect(isFateBlackMudChoice(choice)).toBe(true);
    const resolved = executePipeline({ domain: FateDominationDomain, systems: engineConfig.systems }, state, { type: 'SYS_INTERACTION_RESPOND', playerId: '0', payload: { interactionId: choice!.id, optionId: use ? 'use' : 'skip' } }, random, ids);
    expect(resolved.success).toBe(true);
    expect(resolved.state.core.players['0']).toMatchObject({ mana: use ? 2 : 4, victoryPoints: use ? 2 : 0 });
    expect(resolved.state.sys.interaction.current).toBeUndefined();
});

it('魔力不足只能跳过，圣杯激活后不再触发黑泥', () => {
    const ids = ['0', '1'];
    const random = createSeededRandom('black-mud-limits');
    let state: MatchState<FateDominationCore> = { core: FateDominationDomain.setup(ids, random), sys: createInitialSystemState(ids, engineConfig.systems, 'black-mud-limits') };
    Object.assign(state.core.players['0'], { masterId: 'm_sakura', blackMudActive: true, mana: 1 });
    state.core.round = 2; state.core.phase = 'preparation'; state.core.currentPlayerId = '0';
    const run = (input: MatchState<FateDominationCore>) => executePipeline({ domain: FateDominationDomain, systems: engineConfig.systems }, input, { type: 'ADVANCE_PHASE', playerId: '0', payload: {} }, random, ids);
    const grailState = { ...state, core: { ...state.core, players: { ...state.core.players, '0': { ...state.core.players['0'], corruptedGrailActive: true } } } };
    const grailAdvance = run(grailState);
    expect(grailAdvance.success).toBe(true);
    expect(grailAdvance.state.sys.interaction.current).toBeUndefined();
    const result = run(state); expect(result.success).toBe(true); state = result.state;
    const choice = state.sys.interaction.current!;
    const rejected = executePipeline({ domain: FateDominationDomain, systems: engineConfig.systems }, state, { type: 'SYS_INTERACTION_RESPOND', playerId: '0', payload: { interactionId: choice.id, optionId: 'use' } }, random, ids);
    expect(rejected.success).toBe(false);
    expect(rejected.state.core.players['0'].mana).toBe(1);
    const skipped = executePipeline({ domain: FateDominationDomain, systems: engineConfig.systems }, state, { type: 'SYS_INTERACTION_RESPOND', playerId: '0', payload: { interactionId: choice.id, optionId: 'skip' } }, random, ids);
    expect(skipped.success).toBe(true);
    expect(skipped.state.sys.interaction.current).toBeUndefined();
});
