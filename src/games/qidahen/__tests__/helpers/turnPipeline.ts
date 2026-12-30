import { expect } from 'vitest';
import { createInitialSystemState } from '../../../../engine/pipeline';
import { getPromptOptions, getCurrentInteractionData, getCurrentInteractionSummary, createRespondToPromptCommand } from '../../../../engine/testing/interactionTestFacade';
import type { MatchState } from '../../../../engine/types';
import { engineConfig } from '../../game';
import type { QidahenCore } from '../../domain/types';
import { getQidahenTurnResolutionFrame } from '../../domain/turnResolutionOpportunities';
import { applyPipeline } from './paymentSelectionHarness';

type State = MatchState<QidahenCore>;
export const start = (core: QidahenCore): State => ({core, sys: createInitialSystemState(core.playerIds, engineConfig.systems, 'qidahen-rules')});
export const ids = (state: State) => getPromptOptions(state).map(option => option.id);
export const frame = (state: State) => getQidahenTurnResolutionFrame(state)?.metadata.qidahenTurn;
export function move(state: State, moveId = 'move-1-free', opponentFactionId?: string) {
    const result = applyPipeline(state, { type:'EXECUTE_WHEEL_MOVE', playerId:state.core.currentPlayer, payload: {moveId, opponentFactionId} }, state.core.playerIds);
    expect(result.success, result.success ? '' : result.error).toBe(true);
    return result.state;
}
export function respond(state: State, id: string | string[], seat = getCurrentInteractionSummary(state).playerId!) {
    const multi = getCurrentInteractionData<{ multi?: unknown }>(state)?.multi;
    const choices = Array.isArray(id) ? id : [id];
    const command = createRespondToPromptCommand(state, {playerId:seat, ...(multi ? {optionIds:choices} : {optionId:choices[0]})});
    return applyPipeline(state, command, state.core.playerIds);
}
export function choose(state: State, ...choices: (string|string[])[]) {
    for (const id of choices) {
        if (typeof id === 'string' && (id === 'fight' || id.startsWith('cavalry-plunder-'))) {
            for (let side = 0; side < 2 && ids(state).includes('tactic-pass'); side++) state = choose(state, 'tactic-pass');
        }
        const result = respond(state, id);
        expect(result.success, JSON.stringify({step:frame(state)?.step, id, options:ids(state), error:result.success ? '' : result.error})).toBe(true);
        state = result.state;
    }
    return state;
}
