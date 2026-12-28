import { describe, expect, it, vi } from 'vitest';
import { createMatch, advanceMatch, getMatchSnapshot, applyDamageToFighter } from '../domain/engine/engine/match.mjs';
import { loadGameData } from '../data/gameDataLoader';
import { UnmatchedDomain } from '../domain';
import { buildUnmatchedAiLegalActions } from '../ai';
import type { MatchState, RandomFn } from '../../../engine/types';
import type { UnmatchedCore, UnmatchedCommand } from '../domain/core-types';
import { createPresentationQueue, presentationDelta, resumedImpacts, DEFEAT_PRESENTATION_MS } from '../ui/presentation-queue.mjs';
import { resolveLocalAiAutomationBlockReason } from '../../../engine/transport/localAiRuntimeGate';
import { combatCardFaces, projectCombatPresentation, combatEffectOrder } from '../ui/combat-presentation.mjs';

describe('权威快照表现合同', () => {
  it('揭示前只显示自己已选的牌，隐藏攻击在渲染合同中仍为牌背', () => {
    const attack = { id: 'attack' }, defense = { id: 'defense' };
    const combat = { attackerPlayerId: 'P1', defenderPlayerId: 'P2', attackCard: attack, defenseCard: null, defenseRevealed: false };
    expect(combatCardFaces(combat, 'P2', defense)).toEqual({ attack: null, defense, defenseBack: false });
    expect(combatCardFaces(combat, 'P1', defense)).toEqual({ attack, defense: null, defenseBack: false });
    expect(combatCardFaces(combat, null, defense)).toEqual({ attack: null, defense: null, defenseBack: false });
    expect(combatCardFaces({ ...combat, defenseCard: defense, defenseRevealed: true }, 'P2'))
      .toEqual({ attack, defense, defenseBack: false });
  });

  it('战斗事件历史值接管生命显示，保留当前手牌且不提前开放最终选择', () => {
    const final = { gameOver: true, pendingSelection: { type: 'ChooseAction' }, combat: null,
      logs: [{ seq: 1 }, { seq: 2 }], players: [{ id: 'P1', hand: ['new-card'], fighters: [{ id: 'f', health: 3 }] }],
      spaces: [{ index: 1, fighterId: null, fighterHealth: null }, { index: 2, fighterId: 'f', fighterHealth: 3 }] };
    const beforeImpact = { kind: 'combat', timing: 'clash', combat: { combatId: 8 }, logSeq: 1, fighterStates: [{ id: 'f', health: 8, spaceIndex: 1, status: { big: false } }] };
    const presented = projectCombatPresentation(final, beforeImpact);
    expect(presented.players[0].fighters[0].health).toBe(8);
    expect(presented.spaces[0].fighterHealth).toBe(8);
    expect(presented.spaces[0].fighterId).toBe('f');
    expect(presented.spaces[1].fighterId).toBeNull();
    expect(presented.players[0].fighters[0].status.big).toBe(false);
    const moved = projectCombatPresentation(final, { ...beforeImpact, fighterStates: [{ id: 'f', health: 3, spaceIndex: 2, status: { big: true } }] });
    expect(moved.spaces[0].fighterId).toBeNull();
    expect(moved.spaces[1].fighterId).toBe('f');
    expect(presented.players[0].hand).toEqual(['new-card']);
    const beforeDraw = projectCombatPresentation(final, { ...beforeImpact, playerStates: [{ id: 'P1', handCount: 4, deckCount: 25, discardCount: 0 }] });
    expect(beforeDraw.players[0]).toMatchObject({ handCount: 4, deckCount: 25, discardCount: 0 });
    expect(beforeDraw.players[0].hand).toEqual(['new-card']);
    expect(presented.pendingSelection).toBeNull();
    expect(presented.gameOver).toBe(false);
    expect(presented.logs).toEqual([{ seq: 1 }]);
    expect(projectCombatPresentation(final, null)).toBe(final);
    expect(final.players[0].fighters[0].health).toBe(3);
  });

  it('效果序号按实际时机和防御优先排列，不把角色固定标成 A/D', () => {
    const effect = (key: string) => ({ localization: { [key]: 'text' } });
    expect(combatEffectOrder({ attackCard: effect('attack.combatimmediate'), defenseCard: effect('defense.combatafter') }))
      .toEqual([{ timing: 'immediately', role: 'attacker', letter: 'A' }, { timing: 'after', role: 'defender', letter: 'B' }]);
    expect(combatEffectOrder({ attackCard: effect('attack.combatafter'), defenseCard: effect('defense.combatafter') }).map((item: any) => item.role))
      .toEqual(['defender', 'attacker']);
  });
  it('教程重挂载只续播同局新增命中，保留已离场随从的最后格位', () => {
    const cursor = { viewer: '0', seed: 7, boardId: 'Marmoreal', length: 1, history: '["attack"]', presentationSeq: 58 };
    const core = { seed: 7, commandHistory: ['attack', 'resolve'] };
    const next = { boardId: cursor.boardId, presentationEvents: [
      { seq: 58, kind: 'damage', spaceIndex: 11 },
      { seq: 59, kind: 'combat', timing: 'during' },
      { seq: 66, kind: 'damage', spaceIndex: 26 },
      { seq: 67, kind: 'defeat', spaceIndex: 26 },
    ] };
    expect(resumedImpacts(cursor, core, '0', next)).toEqual(next.presentationEvents.slice(2));
    expect(resumedImpacts({ ...cursor, length: 2 }, core, '0', next)).toEqual([]);
    expect(resumedImpacts(cursor, { ...core, seed: 8 }, '0', next)).toEqual([]);
    expect(resumedImpacts(cursor, core, '1', next)).toEqual([]);
    expect(resumedImpacts(cursor, { ...core, commandHistory: ['move', 'resolve'] }, '0', next)).toEqual([]);
  });
  it('击败表现保留时间覆盖完整离场动画及收尾余量', () => {
    expect(DEFEAT_PRESENTATION_MS).toBeGreaterThanOrEqual(650);
  });
  it('战斗快照保留时点、步骤和角色，战斗结束后清除', () => {
    const match = createMatch({ gameData: loadGameData(), boardId: 'Marmoreal', seed: 5, autoPlaceFighters: true,
      players: [{ id: 'P1', deckId: 'AliceDeck' }, { id: 'P2', deckId: 'MedusaDeck' }] });
    advanceMatch(match);
    const heroes = [...match.entitiesById.values()].filter((entity: any) => entity.entityName === 'Hero') as any[];
    match.currentCombat = { attacker: heroes[0], defender: heroes[1], attackerId: heroes[0].id, defenderId: heroes[1].id,
      attackingPlayerId: 'P1', defendingPlayerId: 'P2', stage: 'after', combatTiming: 'during', combatRole: 'attacker' };
    expect(getMatchSnapshot(match, 'P1').combat).toMatchObject({ combatStage: 'after', combatTiming: 'during', combatRole: 'attacker' });
    match.currentCombat = null;
    expect(getMatchSnapshot(match, 'P1').combat).toBeNull();
  });

  it('仅为可见的权威状态变化生成表现，不凭空生成路径和时点', () => {
    const before = { boardId: 'x', players: [{ id: 'P1', deckCount: 5, discardCount: 0, hand: [] }], spaces: [{ index: 1, fighterId: 'f', fighterHealth: 8 }], combat: null };
    const after = { boardId: 'x', players: [{ id: 'P1', deckCount: 4, discardCount: 0, hand: [{ id: 'c' }] }], spaces: [{ index: 2, fighterId: 'f', fighterHealth: 6 }], combat: { combatTiming: 'clash', combatRole: null } };
    expect(presentationDelta(before, after)).toEqual([{ kind: 'draw', playerId: 'P1', count: 1 }, { kind: 'move', fighterId: 'f', from: 1, to: 2 }, { kind: 'damage', fighterId: 'f', amount: 2 }, { kind: 'combat', timing: 'clash', role: null }]);
    expect(presentationDelta(after, after)).toEqual([]);
  });

  it('真实伤害与击败按顺序进入快照事件流', () => {
    const match = createMatch({ gameData: loadGameData(), boardId: 'Marmoreal', seed: 5, autoPlaceFighters: true,
      players: [{ id: 'P1', deckId: 'AliceDeck' }, { id: 'P2', deckId: 'MedusaDeck' }] });
    advanceMatch(match);
    const target = [...match.entitiesById.values()].find((entity: any) => entity.entityName === 'Hero' && entity.ownerId === 'P1');
    const before = getMatchSnapshot(match, 'P1');
    const targetSpace = before.spaces.find((space: any) => space.fighterId === target.id)?.index;
    expect(targetSpace).toEqual(expect.any(Number));
    const start = before.presentationSeq;
    expect(applyDamageToFighter(match, { target, amount: 999 })).toBeGreaterThan(0);
    const snapshot = getMatchSnapshot(match, 'P1');
    const events = snapshot.presentationEvents.filter((event: any) => event.seq > start);
    expect(events.map((event: any) => event.kind)).toEqual(['damage', 'defeat']);
    expect(events[0].fighterStates.find((fighter: any) => fighter.id === target.id).health).toBe(0);
    expect(events[0].seq).toBeLessThan(events[1].seq);
    expect(events[1].fighterId).toBe(target.id);
    expect(events[1].spaceIndex).toBe(targetSpace);
  });

  it('真实教程命令链在结算后暴露战斗结果及连续事件', () => {
    const random: RandomFn = { random: () => .5, d: () => 1, range: min => min, shuffle: values => values };
    let core = UnmatchedDomain.setup(['0', '1'], random, undefined, { mode: 'tutorial' });
    let result: any = null;
    for (let i = 0; i < 150 && !result; i++) {
      const seat = core.activeSeatId!;
      const state = { core, sys: {} } as MatchState<UnmatchedCore>;
      const visible = { core: { ...core, ...UnmatchedDomain.playerView!(core, seat) }, sys: {} } as MatchState<UnmatchedCore>;
      const action = buildUnmatchedAiLegalActions({ playerId: seat, state: visible })[0];
      expect(action).toBeDefined();
      const command = { ...action.commands[0], playerId: seat } as UnmatchedCommand;
      expect(UnmatchedDomain.validate(state, command).valid).toBe(true);
      core = UnmatchedDomain.execute(state, command, random).reduce(UnmatchedDomain.reduce, core);
      result = (core.views[seat] as any)?.combatResolution;
    }
    expect(result).toMatchObject({ kind: 'combatResolution', amount: expect.any(Number), attackerId: expect.any(String), defenderId: expect.any(String) });
    const defensePlays = (core.views[core.activeSeatId!] as any).presentationEvents.filter((event: any) =>
      event.kind === 'play' && event.combat?.defenderPlayerId === event.playerId);
    expect(defensePlays.length).toBeGreaterThan(0);
    for (const event of defensePlays) expect(event.combat.defenseCardId).toBe(event.cardId);
    const events = (core.views[core.activeSeatId!] as any).presentationEvents;
    for (let i = 1; i < events.length; i++) {
      if (events[i].kind !== 'draw') continue;
      const owner = events[i].playerId;
      const before = events[i - 1].playerStates.find((player: any) => player.id === owner);
      const after = events[i].playerStates.find((player: any) => player.id === owner);
      expect(after.deckCount).toBe(before.deckCount - 1);
      expect(after.handCount).toBe(before.handCount + 1);
      expect(Object.keys(after).sort()).toEqual(['deckCount', 'discardCount', 'handCount', 'id']);
    }
  });

  it('按事件序号消费，重复快照不会重复播放', () => {
    const before = { boardId: 'x', presentationSeq: 3 };
    const after = { boardId: 'x', presentationSeq: 5, presentationEvents: [{ seq: 3, kind: 'draw' }, { seq: 4, kind: 'move', path: [1, 2, 3] }, { seq: 5, kind: 'combatResolution', amount: 2 }] };
    expect(presentationDelta(before, after)).toEqual(after.presentationEvents.slice(1));
    expect(presentationDelta(after, after)).toEqual([]);
  });

  it('致命事件跨视角按序播放，结果等击败表现完成后打开', async () => {
    const before = { boardId: 'x', presentationSeq: 7 };
    const after = { boardId: 'x', gameOver: true, presentationSeq: 9, presentationEvents: [
      { seq: 8, kind: 'combat' }, { seq: 9, kind: 'defeat', fighterId: 'hero' },
    ] };
    let finishDefeat!: () => void;
    const defeat = new Promise<void>(resolve => { finishDefeat = resolve; });
    const order: string[] = [];
    const queue = createPresentationQueue(async (event: { kind: string }) => {
      order.push(event.kind);
      if (event.kind === 'defeat') await defeat;
    });
    queue.enqueue(presentationDelta(before, after));
    const showResults = vi.fn(() => order.push('results'));
    const done = queue.whenIdle().then(showResults);
    await vi.waitFor(() => expect(order).toEqual(['combat', 'defeat']));
    expect(showResults).not.toHaveBeenCalled();
    finishDefeat();
    await done;
    expect(order).toEqual(['combat', 'defeat', 'results']);
    expect(presentationDelta(after, after)).toEqual([]);
    queue.dispose();
  });

  it('暂停和恢复不改变 AI 座位归属', () => {
    const args = { seatControllers: { '0': { type: 'human' as const }, '1': { type: 'local-ai' as const } }, localPregameControlledPlayerId: null };
    expect(resolveLocalAiAutomationBlockReason({ ...args, automationDisabled: true })).toBe('disabled');
    expect(resolveLocalAiAutomationBlockReason({ ...args, automationDisabled: false })).toBeNull();
    expect(args.seatControllers['1'].type).toBe('local-ai');
  });

  it('正在播放时暂停，只在恢复后消费后续事件', async () => {
    let finishFirst!: () => void;
    const first = new Promise<void>(resolve => { finishFirst = resolve; });
    const play = vi.fn((event: { kind: string }) => event.kind === 'move' ? first : Promise.resolve());
    const queue = createPresentationQueue(play);
    queue.enqueue([{ kind: 'move' }, { kind: 'damage' }]);
    queue.setPaused(true);
    finishFirst();
    await Promise.resolve();
    expect(play).toHaveBeenCalledTimes(1);
    queue.setPaused(false);
    await vi.waitFor(() => expect(play).toHaveBeenCalledTimes(2));
    queue.dispose();
  });

  it('暂停时保留待播事件，恢复后按顺序播放，销毁后不再播放', async () => {
    const play = vi.fn(async () => {});
    const queue = createPresentationQueue(play);
    queue.setPaused(true);
    queue.enqueue([{ kind: 'draw' }, { kind: 'combat' }]);
    expect(play).not.toHaveBeenCalled();
    queue.setPaused(false);
    await vi.waitFor(() => expect(play).toHaveBeenCalledTimes(2));
    expect(play.mock.calls.map(([event]) => event.kind)).toEqual(['draw', 'combat']);
    queue.dispose();
    queue.enqueue([{ kind: 'damage' }]);
    expect(play).toHaveBeenCalledTimes(2);
  });
});
