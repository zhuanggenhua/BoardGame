import { expect, it } from 'vitest';
import { buildAiDecisionContext, registerGameAiRuntime } from '../../../engine/ai';
import { applyPlayerViewToState } from '../../../engine/ai/playerView';
import { createSeededRandom } from '../../../engine/pipeline';
import { initAllAbilities, resetAbilityInit } from '../abilities';
import { smashUpAiRuntime } from '../ai';
import { SmashUpDomain } from '../domain';
import { SU_COMMANDS, SU_EVENTS, type SmashUpCommand } from '../domain/types';
import { getFirstPrompt, getPromptPlayerId, getPromptSourceId, makeMatchState } from './helpers';
import { runCommand, smashUpTestSystems } from './testRunner';

it('木叶双 AI 从正式选秀后的首回合自主打到胜负结算', async () => {
    resetAbilityInit();
    initAllAbilities();
    registerGameAiRuntime(smashUpAiRuntime);
    const random = createSeededRandom('leaf-match-1');
    const factions = ['diy_konoha', 'dinosaurs', 'aliens', 'wizards'];
    const game = { gameId: 'smashup', domain: SmashUpDomain, systems: smashUpTestSystems };
    let state = makeMatchState(SmashUpDomain.setup(['0', '1'], random));
    state.sys.phase = 'factionSelect';
    let timestamp = 1;
    const used = new Set<string>();
    const submit = (command: SmashUpCommand) => {
        const result = runCommand(state, command, random);
        expect(result.success, JSON.stringify({ command, error: result.error, phase: state.sys.phase })).toBe(true);
        for (const e of result.events) {
            if (e.type === SU_EVENTS.MINION_PLAYED || e.type === SU_EVENTS.ACTION_PLAYED) {
                const id = (e.payload as { defId: string }).defId;
                if (id?.startsWith('diy_konoha_')) used.add(id);
            }
        }
        state = result.finalState;
    };
    for (const [i, factionId] of factions.entries()) {
        submit({ type: SU_COMMANDS.SELECT_FACTION, playerId: ['0','1','1','0'][i], payload: { factionId }, timestamp: timestamp++ });
    }
    expect(state.sys.phase).toBe('playCards');
    expect(state.core.players['0'].factions).toContain('diy_konoha');
    for (let step = 0; step < 500 && !state.core.gameResult && !state.sys.gameover; step++) {
        const playerId = getPromptPlayerId(getFirstPrompt(state)) ?? state.core.turnOrder[state.core.currentPlayerIndex];
        const visibleState = applyPlayerViewToState(game, state, playerId);
        const context = buildAiDecisionContext({ gameId: 'smashup', matchId: 'konoha-self-play', playerId,
            visibleState, rulesVersion: null, decisionBudgetMs: 250, source: 'local' });
        const decision = await smashUpAiRuntime.localPolicies!.baseline.decide(context);
        const action = context.legalActions.find(candidate => candidate.actionId === decision?.actionId);
        if (!action?.commands.length) throw new Error(JSON.stringify({ step, playerId, phase: state.sys.phase,
            turn: state.core.turnNumber, interaction: getPromptSourceId(getFirstPrompt(state)), decision }));
        for (const command of action.commands) submit({ ...command, playerId, timestamp: timestamp++ } as SmashUpCommand);
    }
    console.info('木叶双 AI', { turn: state.core.turnNumber, commands: timestamp - 1,
        vp: Object.values(state.core.players).map(p => p.vp), result: state.core.gameResult ?? state.sys.gameover, used: [...used] });
    expect(used.size).toBeGreaterThan(0);
    expect(state.core.gameResult ?? state.sys.gameover).toBeTruthy();
    expect(state.core.activeDuel).toBeFalsy();
    expect(getFirstPrompt(state)).toBeFalsy();
}, 180000);
