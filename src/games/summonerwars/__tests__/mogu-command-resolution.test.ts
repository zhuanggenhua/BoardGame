import { describe, expect, it } from 'vitest';
import { createInitialSystemState, executePipeline } from '../../../engine/pipeline';
import { createInteractionSystem } from '../../../engine/systems/InteractionSystem';
import { createSimpleChoiceSystem } from '../../../engine/systems/SimpleChoiceSystem';
import { cancelPrompt, getCurrentInteractionSummary } from '../../../engine/testing/interactionTestFacade';
import type { MatchState, RandomFn } from '../../../engine/types';
import { SummonerWarsDomain } from '../domain';
import { createSummonerWarsInteractionSystem } from '../domain/systems';
import { SW_COMMANDS, type SummonerWarsCore } from '../domain/types';
import { COMMON_UNITS_MOGU, EVENT_CARDS_MOGU, SUMMONER_MOGU } from '../config/factions/mogu';
import { COMMON_UNITS_PALADIN } from '../config/factions/paladin';
import { SUMMONER_SHOUREN } from '../config/factions/shouren';
import { createInitializedCore, createPromptResponseCommand, getPromptOptionIdForTargetPosition, getPromptSwType, placeTestUnit } from './test-helpers';

const random: RandomFn = { random: () => 0.5, shuffle: items => items, d: max => Math.ceil(max / 2), range: min => min };
const systems = [createInteractionSystem<SummonerWarsCore>(), createSimpleChoiceSystem<SummonerWarsCore>(), createSummonerWarsInteractionSystem()];
const source = { row: 3, col: 2 };
const target = { row: 3, col: 3 };

function fixture(kind: 'ordinary' | 'healing' | 'encourage' | 'isolated' = 'ordinary') {
  const core = createInitializedCore(['0', '1'], random, { faction0: 'mogu', faction1: 'necromancer' });
  for (const row of core.board) for (const cell of row) {
    if (cell.unit?.card.unitClass !== 'summoner') cell.unit = undefined;
    cell.structure = undefined;
  }
  core.phase = 'attack';
  core.currentPlayer = '0';
  core.players['0'].hand = [{ ...EVENT_CARDS_MOGU[0], id: 'mogu-command-0-99' }, { ...COMMON_UNITS_MOGU[3], id: 'mogu-spore-plague-body-0-99' }];
  for (const row of core.board) for (const cell of row) if (cell.unit?.owner === '0' && cell.unit.card.unitClass === 'summoner') cell.unit = undefined;
  placeTestUnit(core, { row: 5, col: 2 }, { owner: '0', card: SUMMONER_MOGU });
  const card = kind === 'healing' ? COMMON_UNITS_PALADIN.find(card => card.abilities?.includes('healing'))! : COMMON_UNITS_MOGU[3];
  placeTestUnit(core, source, { owner: '0', card, instanceId: 'command-source' });
  if (kind !== 'isolated') placeTestUnit(core, target, {
    owner: kind === 'healing' ? '0' : '1',
    card: COMMON_UNITS_MOGU[2], instanceId: 'command-target', damage: kind === 'healing' ? 1 : 0,
  });
  if (kind === 'encourage') {
    for (const row of core.board) for (const cell of row) if (cell.unit?.owner === '0' && cell.unit.card.unitClass === 'summoner') cell.unit = undefined;
    placeTestUnit(core, { row: 5, col: 2 }, { owner: '0', card: SUMMONER_SHOUREN, boosts: 1 });
  }
  return { core, sys: createInitialSystemState(['0', '1'], systems) } as MatchState<SummonerWarsCore>;
}

function run(state: MatchState<SummonerWarsCore>, type: string, payload: Record<string, unknown>) {
  const result = executePipeline({ domain: SummonerWarsDomain, systems }, state, { type, playerId: '0', payload, timestamp: 1000 }, random, ['0', '1']);
  expect(result.success, JSON.stringify(result.error)).toBe(true);
  return result.state;
}

function play(state: MatchState<SummonerWarsCore>) {
  return run(state, SW_COMMANDS.PLAY_EVENT, { cardId: 'mogu-command-0-99', targets: [source] });
}

function respond(state: MatchState<SummonerWarsCore>, optionId: string) {
  const command = createPromptResponseCommand(state, '0', optionId);
  return run(state, command.type, command.payload);
}

describe('命令即时结算', () => {
  it('目标确认后必须完成额外攻击选择，放弃也立即消灭并触发死亡能力', () => {
    const initial = fixture();
    placeTestUnit(initial.core, { row: 4, col: 2 }, { owner: '0', card: COMMON_UNITS_MOGU[1], instanceId: 'bloom-recipient' });
    const state = play(initial);
    expect(getPromptSwType(state)).toBe('mogu_command_attack');
    const end = executePipeline({ domain: SummonerWarsDomain, systems }, state, { type: SW_COMMANDS.END_PHASE, playerId: '0', payload: {} }, random, ['0', '1']);
    expect(end.success).toBe(false);
    const finished = respond(state, 'skip');
    expect(finished.core.board[source.row][source.col].unit).toBeUndefined();
    expect(getCurrentInteractionSummary(finished).id).toBeUndefined();
    expect(finished.core.board[4][2].unit?.boosts).toBe(1);
    expect(finished.core.players['0'].discard.some(card => card.id === initial.core.board[source.row][source.col].unit!.card.id)).toBe(true);
  });

  it('没有合法攻击目标时立即消灭，不留下空选择', () => {
    const state = play(fixture('isolated'));
    expect(state.core.board[source.row][source.col].unit).toBeUndefined();
    expect(getCurrentInteractionSummary(state).id).toBeUndefined();
  });

  it('完成普通攻击后消灭目标', () => {
    let state = play(fixture());
    const option = getPromptOptionIdForTargetPosition(state, 'mogu_command_attack', target);
    expect(option).toBeDefined();
    state = respond(state, option!);
    expect(state.core.board[source.row][source.col].unit).toBeUndefined();
    expect(state.core.players['0'].hasAttackedEnemy).toBe(true);
  });

  it('保留攻击前治疗选择，治疗结算后仍消灭命令目标', () => {
    let state = play(fixture('healing'));
    state = respond(state, getPromptOptionIdForTargetPosition(state, 'mogu_command_attack', target)!);
    expect(getPromptSwType(state)).toBe('before_attack_healing');
    state = respond(state, 'mogu-spore-plague-body-0-99');
    expect(state.core.board[source.row][source.col].unit).toBeUndefined();
    expect(state.core.board[target.row][target.col].unit?.damage).toBeLessThan(1);
  });

  it('等待鼓励掷骰时保留单位，恢复攻击结算后消灭', () => {
    let state = play(fixture('encourage'));
    state = respond(state, getPromptOptionIdForTargetPosition(state, 'mogu_command_attack', target)!);
    expect(getPromptSwType(state)).toBe('shouren_encourage');
    expect(state.core.board[source.row][source.col].unit).toBeDefined();
    const cancelled = executePipeline(
      { domain: SummonerWarsDomain, systems }, state, cancelPrompt(state, { playerId: '0' }), random, ['0', '1'],
    );
    expect(cancelled.success).toBe(false);
    expect(getPromptSwType(cancelled.state)).toBe('shouren_encourage');
    state = respond(state, 'keep');
    expect(state.core.pendingAttackRoll).toBeUndefined();
    expect(state.core.board[source.row][source.col].unit).toBeUndefined();
  });
});
