import { beforeAll, expect, it } from 'vitest';
import { replayMatchStateEvents } from '../../../../engine/pipeline';
import { SmashUpDomain } from '../../domain';
import { initAllAbilities, resetAbilityInit } from '../../abilities';
import { getFirstPrompt, getPromptOptions, getSimpleChoicePrompt, makeCard, makeMatchState, makeMinion, makePlayer, makeState, respondToPromptOption } from '../helpers';
import { defaultTestRandom, runCommand } from '../testRunner';

beforeAll(() => { resetAbilityInit(); initAllAbilities(); });

it('回合开始揭开的埋藏行动先提供对手反制机会', () => {
    const core = makeState({
        turnOrder: ['0', '1'], currentPlayerIndex: 1, turnNumber: 1,
        players: {
            '0': makePlayer('0', { hand: [], deck: [makeCard('draw', 'wizard_neophyte', 'minion', '0')] }),
            '1': makePlayer('1', { hand: [makeCard('counter', 'geeks_force_of_wil', 'action', '1')] }),
        },
        bases: [{ defId: 'base_a', minions: [], ongoingActions: [], buriedCards: [{
            uid: 'buried', defId: 'wizard_mystic_studies', trueOwnerId: '0', controllerId: '0', buriedFrom: 'hand',
        }] }],
    });
    const entered = runCommand(makeMatchState(core), { type: 'ADVANCE_PHASE', playerId: '1', payload: {}, timestamp: 1 } as any, defaultTestRandom);
    expect(entered.success, entered.error).toBe(true);
    getSimpleChoicePrompt(entered.finalState, 'bury_uncover_start_turn');
    const uncovered = respondToPromptOption(entered.finalState, option => option.value?.cardUid === 'buried', '揭开埋藏行动', '0');
    expect(uncovered.success, uncovered.error).toBe(true);
    expect(uncovered.finalState.core.players['0'].hand.map(card => card.uid)).not.toContain('draw');
    const prompt = getFirstPrompt(uncovered.finalState);
    expect(prompt.playerId).toBe('1');
    expect(getPromptOptions(prompt).some(option => option.value?.cardUid === 'counter')).toBe(true);
    expect(uncovered.finalState.core.resolvingActions?.filter(entry => entry.card.uid === 'buried')).toHaveLength(1);
    const passed = respondToPromptOption(JSON.parse(JSON.stringify(uncovered.finalState)), option => option.value?.pass, '让过反制', '1');
    expect(passed.success, passed.error).toBe(true);
    expect(passed.finalState.core.players['0'].hand.map(card => card.uid)).toContain('draw');
});

it('埋藏行动被维尔反制后不执行抽牌，原牌保持唯一', () => {
    const core = makeState({
        turnOrder: ['0', '1'], currentPlayerIndex: 1, turnNumber: 1,
        players: {
            '0': makePlayer('0', { hand: [], deck: [makeCard('draw', 'wizard_neophyte', 'minion', '0')] }),
            '1': makePlayer('1', { hand: [makeCard('wil', 'geeks_wil_wheaton', 'minion', '1')] }),
        },
        bases: [{ defId: 'base_a', minions: [], ongoingActions: [], buriedCards: [{
            uid: 'buried', defId: 'wizard_mystic_studies', trueOwnerId: '0', controllerId: '0', buriedFrom: 'hand',
        }] }],
    });
    const entered = runCommand(makeMatchState(core), { type: 'ADVANCE_PHASE', playerId: '1', payload: {}, timestamp: 1 } as any, defaultTestRandom);
    const uncovered = respondToPromptOption(entered.finalState, option => option.value?.cardUid === 'buried', '揭开埋藏行动', '0');
    const chosen = respondToPromptOption(uncovered.finalState, option => option.value?.cardUid === 'wil', '使用维尔反制', '1');
    const countered = respondToPromptOption(chosen.finalState, option => option.value?.baseIndex === 0, '选择基地', '1');
    expect(countered.success, countered.error).toBe(true);
    expect(countered.finalState.core.players['0'].hand.map(card => card.uid)).not.toContain('draw');
    expect(countered.finalState.core.resolvingActions?.some(entry => entry.card.uid === 'buried') ?? false).toBe(false);
    expect(countered.finalState.core.players['0'].discard.filter(card => card.uid === 'buried')).toHaveLength(1);
});

it.each([
    ['counter', '0'], ['pass', '0'], ['counter', '1'], ['pass', '1'], ['none', '0'],
] as const)('揭开需选择随从的埋藏持续行动，响应=%s、拥有者=%s 时原牌按序归位', (choice, owner) => {
    const counter = choice === 'counter';
    const core = makeState({
        turnOrder: ['0', '1'], currentPlayerIndex: 1, turnNumber: 1,
        players: {
            '0': makePlayer('0'),
            '1': makePlayer('1', { hand: choice === 'none' ? [] : [makeCard('counter', 'geeks_force_of_wil', 'action', '1')] }),
        },
        bases: [{ defId: 'base_a', minions: [makeMinion('host', 'ninja_acolyte', '0', 2)], ongoingActions: [], buriedCards: [{
            uid: 'buried', defId: 'avengers_mjolnir', trueOwnerId: owner, controllerId: '0', buriedFrom: 'hand',
        }] }],
    });
    const entered = runCommand(makeMatchState(core), { type: 'ADVANCE_PHASE', playerId: '1', payload: {}, timestamp: 1 } as any, defaultTestRandom);
    const uncovered = respondToPromptOption(entered.finalState, option => option.value?.cardUid === 'buried', '揭开持续行动', '0');
    const target = respondToPromptOption(uncovered.finalState, option => option.value?.minionUid === 'host', '选择附着目标', '0');
    expect(target.success, target.error).toBe(true);
    if (choice !== 'none') expect(target.finalState.core.bases[0].minions[0].attachedActions).toHaveLength(0);
    const response = choice === 'none' ? target : respondToPromptOption(JSON.parse(JSON.stringify(target.finalState)),
        option => counter ? option.value?.cardUid === 'counter' : option.value?.pass === true, '响应行动', '1');
    expect(response.success, response.error).toBe(true);
    expect(response.finalState.core.bases[0].minions[0].attachedActions.filter(card => card.uid === 'buried')).toHaveLength(counter ? 0 : 1);
    expect(response.finalState.core.players[owner].discard.filter(card => card.uid === 'buried')).toHaveLength(counter ? 1 : 0);
    expect(response.finalState.core.bases[0].buriedCards?.some(card => card.uid === 'buried') ?? false).toBe(false);
    if (!counter) expect(response.finalState.core.bases[0].minions[0].attachedActions.find(card => card.uid === 'buried')?.ownerId).toBe(owner);
    expect(response.finalState.core.resolvingActions?.some(entry => entry.card.uid === 'buried') ?? false).toBe(false);
    expect(response.finalState.sys.resolution?.frames.some(frame => frame.metadata?.cardUid === 'buried') ?? false).toBe(false);
    const replayStart = choice === 'none' ? uncovered.finalState : target.finalState;
    const replayed = replayMatchStateEvents(SmashUpDomain, JSON.parse(JSON.stringify(replayStart)), response.events);
    expect(replayed.core.players[owner].discard.filter(card => card.uid === 'buried')).toHaveLength(counter ? 1 : 0);
    expect(replayed.core.bases[0].minions[0].attachedActions.filter(card => card.uid === 'buried')).toHaveLength(counter ? 0 : 1);
});

it.each([true, false])('揭开附着基地的埋藏持续行动，反制=%s 时保持原牌归属', (counter) => {
    const core = makeState({
        turnOrder: ['0', '1'], currentPlayerIndex: 1, turnNumber: 1,
        players: { '0': makePlayer('0'), '1': makePlayer('1', { hand: [makeCard('counter', 'geeks_force_of_wil', 'action', '1')] }) },
        bases: [{ defId: 'base_a', minions: [], ongoingActions: [], buriedCards: [{
            uid: 'buried-base', defId: 'dragons_ruins', trueOwnerId: '0', controllerId: '0', buriedFrom: 'hand',
        }] }],
    });
    const entered = runCommand(makeMatchState(core), { type: 'ADVANCE_PHASE', playerId: '1', payload: {}, timestamp: 1 } as any, defaultTestRandom);
    const uncovered = respondToPromptOption(entered.finalState, option => option.value?.cardUid === 'buried-base', '揭开持续行动', '0');
    expect(uncovered.success, uncovered.error).toBe(true);
    expect(uncovered.finalState.core.bases[0].ongoingActions).toHaveLength(0);
    const response = respondToPromptOption(JSON.parse(JSON.stringify(uncovered.finalState)),
        option => counter ? option.value?.cardUid === 'counter' : option.value?.pass === true, '响应行动', '1');
    expect(response.success, response.error).toBe(true);
    expect(response.finalState.core.bases[0].ongoingActions.filter(card => card.uid === 'buried-base')).toHaveLength(counter ? 0 : 1);
    expect(response.finalState.core.players['0'].discard.filter(card => card.uid === 'buried-base')).toHaveLength(counter ? 1 : 0);
    expect(response.finalState.core.resolvingActions?.some(entry => entry.card.uid === 'buried-base') ?? false).toBe(false);
    const replayed = replayMatchStateEvents(SmashUpDomain, JSON.parse(JSON.stringify(uncovered.finalState)), response.events);
    expect(replayed.core.bases[0].ongoingActions.filter(card => card.uid === 'buried-base')).toHaveLength(counter ? 0 : 1);
    expect(replayed.core.players['0'].discard.filter(card => card.uid === 'buried-base')).toHaveLength(counter ? 1 : 0);
});
