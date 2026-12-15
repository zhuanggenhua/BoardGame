import { expect, it } from 'vitest';
import { createInitialSystemState, createSeededRandom, executePipeline } from '../../../engine';
import { FateDominationDomain } from '../domain';
import { engineConfig } from '../game';
import { BLACK_MUD_SOURCE } from '../domain/blackMudChoice';
import { validate } from '../domain/commands';
import { execute } from '../domain/reducer';
import { getCurrentInteractionSummary } from '../../../engine/testing/interactionTestFacade';
import type { MatchState } from '../../../engine/types';
import type { FateDominationCore } from '../domain';

it.each([true, false])('准备阶段主动黑泥与直接完成准备：使用=%s', use => {
    const ids = ['0', '1'];
    const random = createSeededRandom('black-mud');
    let state: MatchState<FateDominationCore> = { core: FateDominationDomain.setup(ids, random), sys: createInitialSystemState(ids, engineConfig.systems, 'black-mud') };
    Object.assign(state.core.players['0'], { masterId: 'm_sakura', blackMudActive: true, mana: 4 });
    state.core.round = 2; state.core.phase = 'preparation'; state.core.currentPlayerId = '0';
    const config = { domain: FateDominationDomain, systems: engineConfig.systems };
    const skill = { type: 'PLAY_SKILL', playerId: '0', payload: { skillId: BLACK_MUD_SOURCE } } as const;
    const player = state.core.players['0'];
    for (const patch of [{ mana: 1 }, { blackMudActive: false }, { corruptedGrailActive: true }, { masterId: 'm_rin' }, { usedAbilityIds: [BLACK_MUD_SOURCE] }]) {
        const invalid = { ...state, core: { ...state.core, players: { ...state.core.players, '0': { ...player, ...patch } } } };
        expect(validate(invalid, skill).valid).toBe(false);
        expect(execute(invalid, skill, random)).toEqual([]);
    }
    const wrongPhase = { ...state, core: { ...state.core, phase: 'action' as const } };
    expect(validate(wrongPhase, skill).valid).toBe(false);
    expect(execute(wrongPhase, skill, random)).toEqual([]);
    if (use) {
        const result = executePipeline(config, state, skill, random, ids);
        expect(result.success).toBe(true);
        state = result.state;
        expect(validate(state, skill).valid).toBe(false);
        expect(getCurrentInteractionSummary(state).id).toBeUndefined();
    }
    const next = executePipeline(config, state, { type: 'ADVANCE_PHASE', playerId: '0', payload: {} }, random, ids);
    expect(next.success).toBe(true);
    expect(getCurrentInteractionSummary(next.state).id).toBeUndefined();
    expect(next.state.core.currentPlayerId).toBe('1');
    expect(next.state.core.players['0']).toMatchObject({ mana: use ? 2 : 4, victoryPoints: player.victoryPoints + (use ? 2 : 0) });
});
