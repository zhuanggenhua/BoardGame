import { describe, expect, it } from 'vitest';
import { createInitialSystemState, executePipeline } from '../../../engine/pipeline';
import { createInteractionSystem } from '../../../engine/systems/InteractionSystem';
import { createSimpleChoiceSystem } from '../../../engine/systems/SimpleChoiceSystem';
import { getCurrentInteractionSummary } from '../../../engine/testing/interactionTestFacade';
import type { RandomFn } from '../../../engine/types';
import { SummonerWarsDomain } from '../domain';
import { buildSummonerWarsAiLegalActions } from '../ai';
import { createSummonerWarsInteractionSystem } from '../domain/systems';
import { SW_COMMANDS, SW_EVENTS, type SummonerWarsCore } from '../domain/types';
import { getAdjacentCells, getSummoner, isValidCoord } from '../domain/helpers';
import { COMMON_UNITS_MOGU, EVENT_CARDS_MOGU } from '../config/factions/mogu';
import { createInitializedCore, placeTestUnit } from './test-helpers';

const random: RandomFn = { random: () => .5, shuffle: items => items, d: max => Math.ceil(max / 2), range: min => min };
const systems = [createInteractionSystem<SummonerWarsCore>(), createSimpleChoiceSystem<SummonerWarsCore>(), createSummonerWarsInteractionSystem()];

// 二版规则书p18：UP TO: Up to includes 0；完整原卡slot8的“至多两张”没有非零候选前提。
describe('释放菌袍允许零张结算', () => {
  it('存在可放置弃牌与空位时AI仍保留施放候选', () => {
    const core = createInitializedCore(['0', '1'], random, { faction0: 'mogu', faction1: 'necromancer' });
    core.phase = 'magic';
    core.currentPlayer = '0';
    const card = { ...EVENT_CARDS_MOGU.find(card => card.id === 'mogu-release-spores')!, id: 'mogu-release-spores-0-99' };
    core.players['0'].hand = [card];
    core.players['0'].discard = [{ ...COMMON_UNITS_MOGU[3], id: 'mogu-spore-plague-body-0-99' }];
    const state = { core, sys: createInitialSystemState(['0', '1'], systems) };
    expect(buildSummonerWarsAiLegalActions({ state, playerId: '0' }).some(action => action.kind === 'play-event' && action.metadata?.cardId === card.id)).toBe(true);
  });

  for (const missing of ['discard', 'space'] as const) it(`没有${missing === 'discard' ? '疫病体弃牌' : '相邻空位'}时仍可施放并正常收口`, () => {
    const core = createInitializedCore(['0', '1'], random, { faction0: 'mogu', faction1: 'necromancer' });
    core.phase = 'magic';
    core.currentPlayer = '0';
    const card = { ...EVENT_CARDS_MOGU.find(card => card.id === 'mogu-release-spores')!, id: 'mogu-release-spores-0-99' };
    core.players['0'].hand = [card];
    core.players['0'].discard = missing === 'space' ? [{ ...COMMON_UNITS_MOGU[3], id: 'mogu-spore-plague-body-0-99' }] : [];
    if (missing === 'space') {
      const summoner = getSummoner(core, '0')!;
      for (const position of getAdjacentCells(summoner.position).filter(isValidCoord)) {
        if (!core.board[position.row][position.col].unit && !core.board[position.row][position.col].structure) {
          placeTestUnit(core, position, { owner: '0', card: COMMON_UNITS_MOGU[1] });
        }
      }
    }
    const unitsBefore = core.board.flat().filter(cell => cell.unit).length;
    const magicBefore = core.players['0'].magic;
    const discardBefore = core.players['0'].discard.map(card => card.id);
    const state = { core, sys: createInitialSystemState(['0', '1'], systems) };
    expect(buildSummonerWarsAiLegalActions({ state, playerId: '0' }).some(action => action.kind === 'play-event' && action.metadata?.cardId === card.id)).toBe(false);
    const result = executePipeline({ domain: SummonerWarsDomain, systems }, state, {
      type: SW_COMMANDS.REQUEST_EVENT_INTERACTION, playerId: '0', payload: { cardId: card.id }, timestamp: 1000,
    }, random, ['0', '1']);
    expect(result.success, JSON.stringify(result.error)).toBe(true);
    expect(getCurrentInteractionSummary(result.state).id).toBeUndefined();
    expect(result.state.core.players['0'].hand).toHaveLength(0);
    expect(result.state.core.players['0'].discard.map(card => card.id)).toEqual([...discardBefore, card.id]);
    expect(result.state.core.players['0'].magic).toBe(magicBefore);
    expect(result.state.core.board.flat().filter(cell => cell.unit)).toHaveLength(unitsBefore);
    expect(result.events.some(event => event.type === SW_EVENTS.UNIT_SUMMONED)).toBe(false);
  });
});
