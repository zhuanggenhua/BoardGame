import { beforeAll, describe, expect, it } from 'vitest';
import type { MatchState } from '../../../engine/types';
import { executePipeline, createInitialSystemState } from '../../../engine/pipeline';
import { initAllAbilities } from '../abilities';
import { SmashUpDomain } from '../domain';
import { SU_EVENTS, type SmashUpCommand, type SmashUpCore } from '../domain/types';
import {
    expectNoPrompt,
    getPromptOption,
    getSimpleChoicePrompt,
    makeBase,
    makeMinion,
    makePlayer,
    makeCard,
    respondCommand,
} from './helpers';
import { smashUpSystemsForTest } from '../game';
import { defaultTestRandom } from './testRunner';

beforeAll(() => {
    initAllAbilities();
});

function runCommandWithFullSystems(initialState: MatchState<SmashUpCore>, command: SmashUpCommand) {
    const playerIds = Object.keys(initialState.core.players);
    const result = executePipeline(
        {
            domain: SmashUpDomain,
            systems: smashUpSystemsForTest,
        },
        initialState,
        command,
        defaultTestRandom,
        playerIds,
    );
    return {
        success: result.success,
        finalState: result.state,
        events: result.events,
        error: result.error,
    };
}

describe('pirate_king afterScoring window', () => {
    it('海盗王结算后，若当前回合玩家被限制打行动牌，不应错误打开 afterScoring 响应窗口，并应直接完成收尾', () => {
        const state: MatchState<SmashUpCore> = {
            core: {
                turnOrder: ['0', '1'],
                currentPlayerIndex: 1,
                turnNumber: 3,
                players: {
                    '0': makePlayer('0', { factions: ['pirates', 'robots'] as [string, string] }),
                    '1': makePlayer('1', {
                        factions: ['giant_ants', 'wizards'] as [string, string],
                        hand: [makeCard('champ-1', 'giant_ant_we_are_the_champions', 'action', '1')],
                    }),
                },
                bases: [
                    makeBase('base_temple_of_goju', [
                        makeMinion('pow-0', 'robot_zapbot', '0', 10),
                        makeMinion('pow-1', 'test_minion', '1', 10),
                    ]),
                    makeBase('base_the_jungle', [
                        makeMinion('king-0', 'pirate_king', '0', 5),
                    ]),
                ],
                baseDeck: ['base_central_brain'],
                factionSelection: undefined,
                scoringEligibleBases: undefined,
                sleepMarkedPlayers: ['1'],
            },
            sys: {
                ...createInitialSystemState(['0', '1'], smashUpSystemsForTest, undefined),
                phase: 'playCards',
            },
        };

        const advance = runCommandWithFullSystems(state, {
            type: 'ADVANCE_PHASE',
            playerId: '1',
            payload: undefined,
        });
        expect(advance.success).toBe(true);

        const pirateKingChoice = getSimpleChoicePrompt(advance.finalState, 'pirate_king_move');

        const stayOption = getPromptOption(pirateKingChoice, option => option.value?.move === false, 'pirate king stay option');
        const resolvePirateKing = runCommandWithFullSystems(
            advance.finalState,
            respondCommand(stayOption.id, '0') as SmashUpCommand,
        );

        expect(resolvePirateKing.success).toBe(true);
        const eventTypes = resolvePirateKing.events.map(event => event.type);
        expect(eventTypes).toContain(SU_EVENTS.BASE_CLEARED);
        expect(eventTypes).toContain(SU_EVENTS.BASE_REPLACED);
        expect(resolvePirateKing.finalState.sys.responseWindow?.current).toBeFalsy();
        expectNoPrompt(resolvePirateKing.finalState);
        expect(resolvePirateKing.finalState.sys.phase).toBe('playCards');
        expect((resolvePirateKing.finalState.sys as any).flowHalted).toBeFalsy();
        expect((resolvePirateKing.finalState.sys as any)._smashupPostScoringBaseRevealDelayUntil).toBeUndefined();
        expect(resolvePirateKing.finalState.core.currentPlayerIndex).toBe(0);

        // 睡眠标记只限制被标记者自己的回合；响应窗口不能把响应者误当成回合玩家。
        const offTurnState: MatchState<SmashUpCore> = {
            ...state,
            core: {
                ...state.core,
                players: {
                    ...state.core.players,
                    '0': { ...state.core.players['0'], hand: [makeCard('champ-off-turn', 'giant_ant_we_are_the_champions', 'action', '0')] },
                    '1': { ...state.core.players['1'], hand: [] },
                },
                sleepMarkedPlayers: ['0'],
            },
        };
        const offTurnAdvance = runCommandWithFullSystems(offTurnState, {
            type: 'ADVANCE_PHASE', playerId: '1', payload: undefined,
        });
        expect(offTurnAdvance.success).toBe(true);
        const offTurnKing = getSimpleChoicePrompt(offTurnAdvance.finalState, 'pirate_king_move');
        const offTurnStay = getPromptOption(offTurnKing, option => option.value?.move === false, 'pirate king stay option');
        const offTurnResolved = runCommandWithFullSystems(offTurnAdvance.finalState, respondCommand(offTurnStay.id, '0') as SmashUpCommand);
        expect(offTurnResolved.success).toBe(true);
        const response = getSimpleChoicePrompt(offTurnResolved.finalState, 'smashup_reaction_choose');
        expect(getPromptOption(response, option => option.value?.handCardUid === 'champ-off-turn', 'off-turn special action')).toBeDefined();
    });
});
