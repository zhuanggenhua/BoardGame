import { beforeAll, describe, expect, it } from 'vitest';
import {
    initAllAbilities,
    triggerBaseAbility,
    makeState,
    makeMinion,
    makeCard,
    makeMatchState, getInteractionsFromResult, getSimpleChoicePrompt, getPromptOption, respondCommand, runCommand, dummyRandom,
    SMASHUP_FACTION_IDS,
    type BaseAbilityContext,
} from './base-contract-helpers';

beforeAll(() => {
    initAllAbilities();
});

describe('base_great_library: 有随从的玩家抽牌', () => {
    it('有随从的玩家依次决定抽牌，第一位跳过不影响下一位', () => {
        const ctx: BaseAbilityContext = {
            state: makeState({
                bases: [{
                    defId: 'base_great_library',
                    minions: [
                        makeMinion('m1', '0', 3),
                        makeMinion('m2', '1', 2),
                    ],
                    ongoingActions: [],
                }],
                players: {
                    '0': {
                        id: '0', vp: 0,
                        hand: [], discard: [],
                        deck: [makeCard('c1', '0')],
                        minionsPlayed: 0, minionLimit: 1,
                        actionsPlayed: 0, actionLimit: 1,
                        factions: [SMASHUP_FACTION_IDS.ALIENS, SMASHUP_FACTION_IDS.DINOSAURS],
                    },
                    '1': {
                        id: '1', vp: 0,
                        hand: [], discard: [],
                        deck: [makeCard('c2', '1')],
                        minionsPlayed: 0, minionLimit: 1,
                        actionsPlayed: 0, actionLimit: 1,
                        factions: [SMASHUP_FACTION_IDS.PIRATES, SMASHUP_FACTION_IDS.NINJAS],
                    },
                } as any,
            }),
            baseIndex: 0,
            baseDefId: 'base_great_library',
            playerId: '0',
            now: 1000,
        };

        const { events, matchState } = triggerBaseAbility('base_great_library', 'afterScoring', { ...ctx, matchState: makeMatchState(ctx.state) });
        expect(events).toEqual([]);
        const first = getSimpleChoicePrompt(matchState!, 'base_great_library');
        expect(first.playerId).toBe('0');
        const skip = getPromptOption(first, o => o.value?.skip, 'skip');
        const skipped = runCommand(matchState!, respondCommand(skip.id, '0'), dummyRandom);
        expect(skipped.success).toBe(true);
        expect(getSimpleChoicePrompt(skipped.finalState, 'base_great_library').playerId).toBe('1');
        const result = runCommand(skipped.finalState, respondCommand('draw', '1'), dummyRandom);
        expect(result.success).toBe(true);
        expect(result.finalState.core.players['0'].deck.map(c => c.uid)).toEqual(['c1']);
        expect(result.finalState.core.players['1'].hand.map(c => c.uid)).toEqual(['c2']);
    });

    it('没有随从的玩家不抽牌', () => {
        const ctx: BaseAbilityContext = {
            state: makeState({
                bases: [{
                    defId: 'base_great_library',
                    minions: [makeMinion('m1', '0', 3)],
                    ongoingActions: [],
                }],
                players: {
                    '0': {
                        id: '0', vp: 0,
                        hand: [], discard: [],
                        deck: [makeCard('c1', '0')],
                        minionsPlayed: 0, minionLimit: 1,
                        actionsPlayed: 0, actionLimit: 1,
                        factions: [SMASHUP_FACTION_IDS.ALIENS, SMASHUP_FACTION_IDS.DINOSAURS],
                    },
                    '1': {
                        id: '1', vp: 0,
                        hand: [], discard: [],
                        deck: [makeCard('c2', '1')],
                        minionsPlayed: 0, minionLimit: 1,
                        actionsPlayed: 0, actionLimit: 1,
                        factions: [SMASHUP_FACTION_IDS.PIRATES, SMASHUP_FACTION_IDS.NINJAS],
                    },
                } as any,
            }),
            baseIndex: 0,
            baseDefId: 'base_great_library',
            playerId: '0',
            now: 1000,
        };

        const result = triggerBaseAbility('base_great_library', 'afterScoring', { ...ctx, matchState: makeMatchState(ctx.state) });
        expect(getSimpleChoicePrompt(result.matchState!, 'base_great_library').playerId).toBe('0');
        expect(getInteractionsFromResult(result)).toHaveLength(1);
    });

    it('牌库为空的玩家不抽牌', () => {
        const ctx: BaseAbilityContext = {
            state: makeState({
                bases: [{
                    defId: 'base_great_library',
                    minions: [makeMinion('m1', '0', 3)],
                    ongoingActions: [],
                }],
                players: {
                    '0': {
                        id: '0', vp: 0,
                        hand: [], discard: [],
                        deck: [],
                        minionsPlayed: 0, minionLimit: 1,
                        actionsPlayed: 0, actionLimit: 1,
                        factions: [SMASHUP_FACTION_IDS.ALIENS, SMASHUP_FACTION_IDS.DINOSAURS],
                    },
                } as any,
            }),
            baseIndex: 0,
            baseDefId: 'base_great_library',
            playerId: '0',
            now: 1000,
        };

        const result = triggerBaseAbility('base_great_library', 'afterScoring', { ...ctx, matchState: makeMatchState(ctx.state) });
        expect(result.events).toEqual([]);
        expect(getInteractionsFromResult(result)).toHaveLength(0);
    });
});
