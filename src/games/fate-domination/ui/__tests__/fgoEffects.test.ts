import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { EventStreamEntry } from '../../../../engine/types';
import type { FateDominationCore } from '../../domain/types';

const ready = vi.hoisted(() => ({ characters: new Set<string>(), noble: false }));
vi.mock('../../fgo-runtime/fgoPreload', () => ({
  FGO_SERVANTS: { 'servant-saber': '100100', 'servant-cu-chulainn': '300100', 'servant-medusa': '400100' },
  loadedFgoCharacter: (id: string) => ready.characters.has(id) ? {} : undefined,
  loadedFgoNoble: () => ready.noble ? {} : undefined,
  preloadFgoCharacter: vi.fn(), preloadFgoNoble: vi.fn(),
}));
vi.mock('../../fgo-runtime/fgoCharacterRuntime', () => ({ createFgoBattleRuntime: vi.fn() }));
vi.mock('../../fgo-runtime/fgoSceneRuntime', () => ({ createFgoSceneRuntime: vi.fn() }));

import { fateFgoSequenceFor, fateFgoSequencesFor } from '../fgoSequence';

const player = (servantId: string, isRevealed: boolean, deploymentSlot: number | null = null) => ({ servantId, isRevealed, deploymentSlot });
const core = { players: {
  '0': player('servant-saber', true), '1': player('servant-cu-chulainn', true),
  '2': player('servant-medusa', false),
}, battlefield: { miyama: { playerIds: ['0', '1', '2'] }, shinto: { playerIds: [] }, recon: { playerIds: [] } } } as unknown as FateDominationCore;
const event = (type: string, payload: unknown): EventStreamEntry => ({ id: 42, event: { type, payload } }) as EventStreamEntry;
const location = (results: Array<{ playerId: string; power: number; status: string }>, locationId = 'miyama') =>
  event('LOCATION_RESOLVED', { locationId, results });

describe('Fate 角色演出事件', () => {
  beforeEach(() => { ready.characters.clear(); ready.noble = false; });

  it('按实际地点结果区分攻击与受击，隐藏身份和未加载角色不出镜', () => {
    ready.characters.add('servant-saber'); ready.characters.add('servant-cu-chulainn'); ready.characters.add('servant-medusa');
    const result = fateFgoSequenceFor(location([
      { playerId: '0', power: 8, status: 'representative-win' },
      { playerId: '1', power: 4, status: 'deferred' },
      { playerId: '2', power: 2, status: 'deferred' },
    ]), core);
    expect(result).toEqual({ id: 42, kind: 'battle', locationId: 'miyama', laneCount: 3, actors: [
      { playerId: '0', servantId: 'servant-saber', role: 'attack', lane: 0, targetLane: 1, facing: 'right' },
      { playerId: '1', servantId: 'servant-cu-chulainn', role: 'damage', lane: 1, targetLane: 0, facing: 'left' },
    ] });
    ready.characters.clear();
    expect(fateFgoSequenceFor(location([
      { playerId: '0', power: 8, status: 'representative-win' },
      { playerId: '1', power: 4, status: 'deferred' },
    ]), core)).toBeUndefined();
  });

  it('无论地图站位如何，攻击方在左、受击方在右并相向', () => {
    ready.characters.add('servant-saber'); ready.characters.add('servant-cu-chulainn');
    const result = (winner: string) => fateFgoSequenceFor(location([
      { playerId: '0', power: winner === '0' ? 8 : 4, status: winner === '0' ? 'representative-win' : 'deferred' },
      { playerId: '1', power: winner === '1' ? 8 : 4, status: winner === '1' ? 'representative-win' : 'deferred' },
    ]), core);
    const leftWins = result('1'); const rightWins = result('0');
    expect(leftWins?.kind).toBe('battle'); expect(rightWins?.kind).toBe('battle');
    if (leftWins?.kind !== 'battle' || rightWins?.kind !== 'battle') throw new Error('缺少战斗演出');
    expect(leftWins.actors.map(a => [a.playerId, a.lane, a.facing, a.role])).toEqual([
      ['1', 0, 'right', 'attack'], ['0', 1, 'left', 'damage'],
    ]);
    expect(rightWins.actors.map(a => [a.playerId, a.lane, a.facing, a.role])).toEqual([
      ['0', 0, 'right', 'attack'], ['1', 1, 'left', 'damage'],
    ]);
  });

  it('平手和侦察不会凭空制造受击对象', () => {
    ready.characters.add('servant-saber'); ready.characters.add('servant-cu-chulainn');
    const tied = [{ playerId: '0', power: 4, status: 'representative-win' }, { playerId: '1', power: 4, status: 'representative-win' }];
    expect(fateFgoSequenceFor(location(tied), core)).toBeUndefined();
    expect(fateFgoSequenceFor(location(tied, 'recon'), core)).toBeUndefined();
  });

  it('同一战场的多个可见对手保留在同一段演出', () => {
    ready.characters.add('servant-saber'); ready.characters.add('servant-cu-chulainn'); ready.characters.add('servant-medusa');
    const visibleCore = { ...core, players: { ...core.players, '2': { ...core.players['2'], isRevealed: true } } };
    const sequences = fateFgoSequencesFor(location([
      { playerId: '0', power: 8, status: 'representative-win' },
      { playerId: '1', power: 4, status: 'deferred' },
      { playerId: '2', power: 2, status: 'deferred' },
    ]), visibleCore);
    expect(sequences).toHaveLength(1);
    const sequence = sequences[0];
    expect(sequence.kind === 'battle' && sequence.actors.map(actor => [actor.playerId, actor.role]))
      .toEqual([['0', 'attack'], ['1', 'damage'], ['2', 'damage']]);
  });

  it('行动确认不播放宝具，地点结算沿用素材已就绪才播放的判断', () => {
    const confirmed = event('ATTACKS_CONFIRMED', { playerId: '0', cardIds: ['sc_saber_np:2', 'other'] });
    expect(fateFgoSequenceFor(confirmed, core)).toBeUndefined();
    ready.noble = true;
    expect(fateFgoSequencesFor(confirmed, core)).toEqual([]);
    ready.noble = false;
    expect(fateFgoSequencesFor(event('LOCATION_RESOLVED', { locationId: 'miyama', results: [], noblePlayerIds: ['0'] }), core)).toEqual([]);
    ready.noble = true;
    expect(fateFgoSequencesFor(event('LOCATION_RESOLVED', { locationId: 'miyama', results: [], noblePlayerIds: ['0'] }), core)).toEqual([{ id: 42, kind: 'noble' }]);
    expect(fateFgoSequenceFor(event('ATTACKS_CONFIRMED', { playerId: '0', cardIds: ['sc_saber_2:1'] }), core)).toBeUndefined();
  });
});
