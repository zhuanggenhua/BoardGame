import { describe, expect, it } from 'vitest';
import { buildUnmatchedAiLegalActions } from '../ai';
import { loadGameData } from '../data/gameDataLoader';
import { advanceMatch, createMatch, getMatchSnapshot, submitChoice } from '../domain/engine/engine/match.mjs';
import { enemyFightersInMeleeRange, isSpaceAdjacentToSpace, isSpaceSameZoneAsSpace, moveEntity, movableSpacesAndPathsFor, setAttr } from '../domain/engine/engine/queries.mjs';

function setupDoor() {
  const match = createMatch({ gameData: loadGameData(), boardId: 'Heorot', seed: 1, autoPlaceFighters: true, players: [{ id:'P1', deckId:'AliceDeck' }, { id:'P2', deckId:'MedusaDeck' }] });
  const heroes = [...match.entitiesById.values()].filter((entity: any) => entity.entityName === 'Hero') as any[];
  const attacker = heroes.find(entity => entity.ownerId === 'P1');
  const defender = heroes.find(entity => entity.ownerId === 'P2');
  const first = match.spacesByIndex.get(5), second = match.spacesByIndex.get(28);
  const door = match.doors.find((entity: any) => entity.attributes.Edges.some((edge: any) => edge.a === 5 && edge.b === 28 || edge.a === 28 && edge.b === 5));
  moveEntity(attacker, first); moveEntity(defender, second);
  return { match, attacker, defender, first, second, door };
}

describe('Heorot 门的空间规则', () => {
  it('关闭门切断相邻、近战和同区域，打开后恢复', () => {
    const { match, attacker, defender, first, second, door } = setupDoor();
    setAttr(door, 'Open', false);
    expect(isSpaceAdjacentToSpace(match, first, second)).toBe(false);
    expect(enemyFightersInMeleeRange(match, attacker).map((fighter: any) => fighter.id)).not.toContain(defender.id);
    expect(isSpaceSameZoneAsSpace(match, first, second)).toBe(false);
    setAttr(door, 'Open', true);
    expect(isSpaceAdjacentToSpace(match, first, second)).toBe(true);
    expect(enemyFightersInMeleeRange(match, attacker).map((fighter: any) => fighter.id)).toContain(defender.id);
    expect(isSpaceSameZoneAsSpace(match, first, second)).toBe(true);
  });
  it('关闭门在非机动移动中不可穿过，机动穿越须额外消耗一步', () => {
    const { match, attacker, defender, second, door } = setupDoor();
    moveEntity(defender, match.spacesByIndex.get(3)); setAttr(door, 'Open', false);
    const hasDestination = (range: number, isManeuver: boolean) => movableSpacesAndPathsFor(match, attacker, { overrideRange: range, isManeuver }).spaces.some((space: any) => space.id === second.id);
    expect(hasDestination(1, false)).toBe(false);
    expect(hasDestination(1, true)).toBe(false);
    expect(hasDestination(2, true)).toBe(true);
  });
  it('机动中可免费关门，再花一步开门并完成当前战士', () => {
    const { match, attacker, defender, first, second, door } = setupDoor();
    moveEntity(defender, match.spacesByIndex.get(3));
    match.phase = 'ManeuverStep';
    match.currentAction = { type:'Maneuver', playerId:'P1', boostCardId:null, boostAmount:0, boostModId:null, completedFighterIds:new Set() };
    match.pendingSelection = null;
    advanceMatch(match);
    const close = match.pendingSelection.doorOptions.find((option: any) => option.fighterId === attacker.id && option.doorId === door.id);
    expect(close.open).toBe(true);
    const snapshot = getMatchSnapshot(match, 'P1');
    const core: any = { phase:'playing', seats:[{playerId:'P1'},{playerId:'P2'}], views:{'0':snapshot} };
    const ai = buildUnmatchedAiLegalActions({ playerId:'0', state:{ core, sys:{} } as any });
    expect(ai.some(action => (action.commands[0].payload as any).choice?.kind === 'toggleDoor')).toBe(true);
    submitChoice(match, { kind:'toggleDoor', fighterId:attacker.id, doorId:door.id });
    expect(door.attributes.Open).toBe(false);
    expect(match.currentAction.movementSpent[attacker.id] ?? 0).toBe(0);
    expect(match.pendingSelection.movableFighters.find((item: any) => item.fighterId === attacker.id).stepsBySpaceIndex[28]).toBe(2);
    submitChoice(match, { kind:'toggleDoor', fighterId:attacker.id, doorId:door.id });
    expect(door.attributes.Open).toBe(true);
    expect(match.currentAction.movementSpent[attacker.id]).toBe(1);
    const option = match.pendingSelection.movableFighters.find((item: any) => item.fighterId === attacker.id);
    expect(option.spaceIndices).toContain(28);
    submitChoice(match, { kind:'moveFighter', fighterId:attacker.id, spaceIndex:28 });
    expect(match.currentAction.movementSpent[attacker.id]).toBe(2);
    const moved = getMatchSnapshot(match, 'P1');
    expect(moved.lastMovePath).toMatchObject({ kind: 'move', fighterId: attacker.id, path: [5, 28], spaceIds: [first.id, second.id] });
    expect(moved.presentationSeq).toBeGreaterThanOrEqual(moved.lastMovePath.seq);
    expect(match.events.filter((event: any) => event.event === 'PostMoveFighter' && event.fighterId === attacker.id)).toHaveLength(0);
    submitChoice(match, { kind:'toggleDoor', fighterId:attacker.id, doorId:door.id });
    expect(door.attributes.Open).toBe(false);
    expect(match.currentAction.movementSpent[attacker.id]).toBe(2);
    expect(match.pendingSelection.doorOptions.some((item: any) => item.fighterId === attacker.id && item.doorId === door.id)).toBe(false);
    expect(() => submitChoice(match, { kind:'toggleDoor', fighterId:attacker.id, doorId:door.id })).toThrow();
    submitChoice(match, { kind:'finishDoorFighter' });
    expect(match.events.filter((event: any) => event.event === 'PostMoveFighter' && event.fighterId === attacker.id)).toHaveLength(1);
    expect(match.currentAction === null || match.currentAction.completedFighterIds.has(attacker.id)).toBe(true);
  });

});
