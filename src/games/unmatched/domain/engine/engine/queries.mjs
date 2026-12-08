import { isPlayableEntity, isAttack as checkIsAttack, isDefense as checkIsDefense } from '../cards.mjs';
import { isDuelEntityInPlay } from '../entities.mjs';
import { moveEntityTo } from '../hierarchy.mjs';
import { makeDoorLookup, getDoorOnLine } from '../boards.mjs';
import { isEnemyOfFighter, isFighter as checkIsFighter } from '../enemies.mjs';
import {
  matchesFighter as checkMatchesFighter,
  matchingFighters as checkMatchingFighters,
} from '../targeting.mjs';
import {
  addAttributeMod,
  addInt32Mod,
  applyAttributeMods,
  compareMods,
  removeAttributeMod,
} from '../attributes.mjs';
import { sortAttributeMods } from '../mod-sort.mjs';
import {
  canEndMoveOn,
  canMoveThrough,
  createMovementGraph,
  getAvailableMovement,
  getDoorTraversalCost,
  mustOpenDoor,
} from '../movement.mjs';
import { ENTITY_TYPES } from './game-data.mjs';

export function getAttr(entity, name, fallback = null) {
  if (!entity || !entity.attributes) return fallback;
  const val = entity.attributes[name];
  return val === undefined ? fallback : val;
}

export function getEffectiveIntAttr(entity, name, fallback = 0) {
  if (!entity) return fallback;
  const cached = entity.cachedEffective?.[name];
  if (cached !== undefined) return cached;
  const base = getAttr(entity, name, null);
  const matchingMods = (entity.mods ?? []).filter(m => m.attribute === name);
  if (matchingMods.length === 0) {
    return typeof base === 'number' ? base : fallback;
  }
  const attrWrapper = { mods: matchingMods };
  const result = applyAttributeMods(attrWrapper, typeof base === 'number' ? base : null, {
    enumerateMods: mods => mods,
    applyMod: (mod, cur) => {
      if (mod.op === 'add') return addInt32Mod(cur, mod.value);
      if (mod.op === 'set') return mod.value;
      return cur;
    },
  });
  const finalVal = result ?? fallback;
  if (entity.cachedEffective) entity.cachedEffective[name] = finalVal;
  return finalVal;
}

export function setAttr(entity, name, value) {
  if (!entity) return;
  if (!entity.attributes) entity.attributes = {};
  entity.attributes[name] = value;
  entity.cachedEffective = {};
}

export function addEntityIntMod(entity, mod) {
  if (!entity.mods) entity.mods = [];
  const wrapper = {
    version: entity.modVersion ?? 0n,
    mods: entity.mods,
    cachedModValue: null,
    cachedValue: null,
  };
  const normalizedMod = {
    id: mod.id ?? mod.modID,
    modID: mod.modID ?? mod.id,
    sortOrder: mod.sortOrder ?? 0,
    attribute: mod.attribute,
    op: mod.op ?? 'add',
    value: mod.value,
    source: mod.source ?? null,
  };
  addAttributeMod(wrapper, normalizedMod, {
    equals: (a, b) => a.id === b.id,
    sortMods: mods => sortAttributeMods(mods, compareMods),
    invalidateCachedValues: () => true,
  });
  entity.modVersion = wrapper.version;
  entity.cachedEffective = {};
}

export function removeModsById(match, modId) {
  if (!modId) return;
  for (const entity of match.entitiesById.values()) {
    if (!Array.isArray(entity.mods)) continue;
    while (entity.mods.some(m => m.id === modId || m.modID === modId)) {
      const targetMod = entity.mods.find(m => m.id === modId || m.modID === modId);
      const wrapper = {
        version: entity.modVersion ?? 0n,
        mods: entity.mods,
        cachedModValue: null,
        cachedValue: null,
      };
      removeAttributeMod(wrapper, targetMod.id, {
        idsEqual: (a, b) => a === b,
        invalidateCachedValues: () => true,
      });
      entity.modVersion = wrapper.version;
      entity.cachedEffective = {};
    }
  }
}

export function removeModFromEntity(entity, modId) {
  if (!entity || !Array.isArray(entity.mods)) return;
  while (entity.mods.some(m => m.id === modId || m.modID === modId)) {
    const targetMod = entity.mods.find(m => m.id === modId || m.modID === modId);
    const wrapper = {
      version: entity.modVersion ?? 0n,
      mods: entity.mods,
      cachedModValue: null,
      cachedValue: null,
    };
    removeAttributeMod(wrapper, targetMod.id, {
      idsEqual: (a, b) => a === b,
      invalidateCachedValues: () => true,
    });
    entity.modVersion = wrapper.version;
    entity.cachedEffective = {};
  }
}

export function moveEntity(entity, destination, position = null) {
  return moveEntityTo(entity, destination, position, {
    invalidateDescendants: node => {
      if (node && node.cachedEffective) node.cachedEffective = {};
    },
  });
}

export function getOwnerPlayer(match, entity) {
  if (!entity) return null;
  if (entity.entityName === 'Player') return entity;
  if (entity.ownerId) return match.playersById.get(entity.ownerId) ?? null;
  let cur = entity.parent;
  while (cur) {
    if (cur.entityName === 'Player') return cur;
    cur = cur.parent;
  }
  return null;
}

export function getPlayerChildByName(player, childName) {
  if (!player) return null;
  return player.children.find(c => c.entityName === childName) ?? null;
}

export function playerHand(player) {
  return getPlayerChildByName(player, 'Hand');
}

export function playerDeck(player) {
  return getPlayerChildByName(player, 'Deck');
}

export function playerDiscard(player) {
  return getPlayerChildByName(player, 'Discard');
}

export function playerStagingArea(player) {
  return getPlayerChildByName(player, 'StagingArea');
}

export function playerActivePile(player) {
  return getPlayerChildByName(player, 'ActivePile');
}

export function playerExecutePile(player) {
  return getPlayerChildByName(player, 'ExecutePile');
}

export function isFighter(entity) {
  return Boolean(
    entity && checkIsFighter(entity, (e, name) => e?.entityName === name),
  );
}

export function isHero(entity) {
  return Boolean(entity && getAttr(entity, 'EntityType', null) === ENTITY_TYPES.Hero);
}

export function isSidekick(entity) {
  return Boolean(entity && getAttr(entity, 'EntityType', null) === ENTITY_TYPES.Sidekick);
}

export function isInPlay(match, entity) {
  if (!entity) return false;
  const pName = entity.parent?.entityName ?? null;
  const owner = getOwnerPlayer(match, entity);
  const stagedBoostId = owner ? getAttr(owner, 'StagedBoostCardID', null) : null;
  return isDuelEntityInPlay({
    entityPresent: true,
    parentMatches: {
      Discard: pName === 'Discard',
      Hand: pName === 'Hand',
      Deck: pName === 'Deck',
      Box: pName === 'Box',
      ActivePile: pName === 'ActivePile',
    },
    ownerPresent: Boolean(owner),
    privateInformationPresent: Boolean(owner),
    stagedBoostIdPresent: Boolean(stagedBoostId),
    stagedBoostIdEqualsEntity: Boolean(stagedBoostId && stagedBoostId === entity.id),
  });
}

export function spaceFighter(space) {
  if (!space) return null;
  return space.children.find(isFighter) ?? null;
}

export function fighterSpace(match, fighter) {
  if (!fighter) return null;
  let cur = fighter.parent;
  while (cur) {
    if (cur.entityName === 'Space') return cur;
    cur = cur.parent;
  }
  return null;
}

export function playerFighters(match, player) {
  if (!player) return [];
  const result = [];
  for (const entity of match.entitiesById.values()) {
    if (isFighter(entity) && entity.ownerId === player.id) result.push(entity);
  }
  return result;
}

export function playerActiveFighters(match, player) {
  return playerFighters(match, player).filter(f => f.parent?.entityName === 'Space');
}

export function playerStagedFighters(player) {
  const staging = playerStagingArea(player);
  return staging ? staging.children.filter(isFighter) : [];
}

export function playerHero(match, player) {
  return playerFighters(match, player).find(isHero) ?? null;
}

export function allActiveFighters(match) {
  const result = [];
  for (const space of match.spacesByIndex.values()) {
    const f = spaceFighter(space);
    if (f) result.push(f);
  }
  return result;
}

export function isPlayable(card) {
  return isPlayableEntity({
    entityPresent: Boolean(card),
    entityName: card?.entityName ?? null,
  });
}

export function isAttackCard(card) {
  return Boolean(card && card.entityName === 'Attack');
}

export function isDefenseCard(card) {
  return Boolean(card && card.entityName === 'Defense');
}

export function isVersatileCard(card) {
  return Boolean(card && card.entityName === 'Versatile');
}

export function isSchemeCard(card) {
  return Boolean(card && card.entityName === 'Scheme');
}

export function isAttack(card) {
  return Boolean(
    card &&
      checkIsAttack({
        isAttackName: isAttackCard(card),
        isVersatileName: isVersatileCard(card),
      }),
  );
}

export function isDefense(card) {
  if (!card) return false;
  const hasPlayAsDefenseAttr = card.attributes && Object.prototype.hasOwnProperty.call(card.attributes, 'PlayAsDefense');
  return checkIsDefense({
    isDefenseName: isDefenseCard(card),
    isVersatileName: isVersatileCard(card),
    entityPresent: true,
    attributeFound: hasPlayAsDefenseAttr,
    attributeObjectPresent: hasPlayAsDefenseAttr,
    playAsDefense: hasPlayAsDefenseAttr ? card.attributes.PlayAsDefense : null,
  });
}

export function matchesFighter(card, fighter) {
  return checkMatchesFighter({
    entityPresent: Boolean(card),
    fighterArchetype: card ? getAttr(card, 'Fighter', null) : null,
    fighter,
    isArchetype: (f, arch) => Boolean(f && f.archId === arch),
  });
}

export function matchingFighters(match, card) {
  return [
    ...checkMatchingFighters({
      entity: card,
      playerOf: c => getOwnerPlayer(match, c),
      activeFighters: p => playerActiveFighters(match, p),
      stagedFighters: p => playerStagedFighters(p),
      entitiesEqual: (a, b) => a === b,
      getFighterArchetype: c => getAttr(c, 'Fighter', null),
      isArchetype: (f, arch) => Boolean(f && f.archId === arch),
    }),
  ];
}

export function getDoorLookupForMatch(match) {
  return makeDoorLookup(match.doors);
}

export function fighterMustOpenDoor(fighter, start, end) {
  return mustOpenDoor({
    piece: fighter,
    start,
    end,
    rules: {
      isFighter,
      movesBetweenFog: f => getAttr(f, 'MovesBetweenFog', false) === true,
      children: space => space?.children ?? [],
      isToken,
      isFogToken,
    },
  });
}

export function getAdjacentSpaces(match, space, { ignoreClosedDoors = false } = {}) {
  if (!space) return [];
  const neighbors = match.adjacencyByIndex.get(space.attributes.Index) ?? [];
  if (ignoreClosedDoors) return neighbors;
  const lookup = getDoorLookupForMatch(match);
  return neighbors.filter(nextSpace => {
    const door = getDoorOnLine(lookup, space.attributes.Index, nextSpace.attributes.Index);
    return !door || getAttr(door, 'Open', true) === true;
  });
}

export function isSpaceAdjacentToSpace(match, spaceA, spaceB) {
  if (!spaceA || !spaceB) return false;
  return getAdjacentSpaces(match, spaceA).includes(spaceB);
}

/**
 * 对齐 DuelBattlefieldPathfindingExtensions.IsSpaceSameZoneAsSpace (0x3909104)。
 * 同区域或通过已开启的门连通 ExteriorRooms / InteriorRooms 均视为同区域。
 */
export function isSpaceSameZoneAsSpace(match, spaceA, spaceB) {
  if (!spaceA || !spaceB) return false;
  const idxA = getAttr(spaceA, 'Index', null);
  const idxB = getAttr(spaceB, 'Index', null);
  for (const door of match.doors) {
    if (getAttr(door, 'Open', true) !== true) continue;
    const ext = getAttr(door, 'ExteriorRooms', []);
    const int = getAttr(door, 'InteriorRooms', []);
    if ((ext.includes(idxA) && int.includes(idxB)) || (ext.includes(idxB) && int.includes(idxA))) {
      return true;
    }
  }
  const zonesA = getAttr(spaceA, 'Zones', []);
  const zonesB = getAttr(spaceB, 'Zones', []);
  if (!zonesA.some(z => zonesB.includes(z))) return false;
  if (!match.doors.some(door => getAttr(door, 'Open', true) === false)) return true;
  // 关门只在阻断两格之间的最短路径时切断同区域；绕远路不能保留该区域关系。
  const distance = ignoreClosedDoors => {
    const queue = [[spaceA, 0]];
    const visited = new Set([spaceA.id]);
    for (let i = 0; i < queue.length; i++) {
      const [space, steps] = queue[i];
      if (space.id === spaceB.id) return steps;
      for (const next of getAdjacentSpaces(match, space, { ignoreClosedDoors })) {
        if (!visited.has(next.id)) { visited.add(next.id); queue.push([next, steps + 1]); }
      }
    }
    return Infinity;
  };
  const shortest = distance(true);
  return shortest !== Infinity && distance(false) === shortest;
}

export function isEnemyFighter(match, fighterA, fighterB) {
  if (!fighterA || !fighterB) return false;
  const ownerA = getOwnerPlayer(match, fighterA);
  const ownerB = getOwnerPlayer(match, fighterB);
  return isEnemyOfFighter(fighterA, fighterB, {
    ownerOf: f => (f === fighterA ? ownerA : ownerB),
    getTeam: p => getAttr(p, 'Team', null),
  });
}

/**
 * 对齐 EnemyFightersInMeleeRange (0x3a0a59c)：
 * 从 fighter 所在格做深度受限 BFS（上限为 MeleeRange || 1），穿过邻接格找敌方战士。
 */
export function enemyFightersInMeleeRange(match, fighter, predictedSpace = null) {
  const origin = predictedSpace ?? fighterSpace(match, fighter);
  if (!origin) return [];
  const range = Math.max(1, getEffectiveIntAttr(fighter, 'MeleeRange', 1));
  const visited = new Set([origin.id]);
  const queue = [{ space: origin, depth: 0 }];
  const found = [];
  const seenFighters = new Set();

  while (queue.length > 0) {
    const { space, depth } = queue.shift();
    if (depth >= range) continue;
    for (const nextSpace of getAdjacentSpaces(match, space)) {
      if (visited.has(nextSpace.id)) continue;
      visited.add(nextSpace.id);
      const occupant = spaceFighter(nextSpace);
      if (occupant && isEnemyFighter(match, fighter, occupant) && !seenFighters.has(occupant.id)) {
        seenFighters.add(occupant.id);
        found.push(occupant);
      }
      queue.push({ space: nextSpace, depth: depth + 1 });
    }
  }
  return found;
}

/**
 * 对齐 EnemyFightersInZone (0x3a0ad68)：同区域内所有存活敌方战士。
 */
export function enemyFightersInZone(match, fighter, predictedSpace = null) {
  const origin = predictedSpace ?? fighterSpace(match, fighter);
  if (!origin) return [];
  const found = [];
  for (const other of allActiveFighters(match)) {
    if (other === fighter) continue;
    if (!isEnemyFighter(match, fighter, other)) continue;
    const otherSpace = fighterSpace(match, other);
    if (isSpaceSameZoneAsSpace(match, origin, otherSpace)) {
      found.push(other);
    }
  }
  return found;
}

/**
 * 对齐 DuelFighterExtensions+<InRangeFighters>d__7.MoveNext (0x3a120a0)。
 */
export function inRangeFighters(match, fighter, predictedSpace = null) {
  const attackType = getEffectiveIntAttr(fighter, 'AttackType', 0);
  if (!attackType) return [];
  const result = [];
  const seen = new Set();
  for (const target of enemyFightersInMeleeRange(match, fighter, predictedSpace)) {
    if (!seen.has(target.id)) {
      seen.add(target.id);
      result.push(target);
    }
  }
  if (attackType === 2) {
    for (const target of enemyFightersInZone(match, fighter, predictedSpace)) {
      if (!seen.has(target.id)) {
        seen.add(target.id);
        result.push(target);
      }
    }
  }
  return result;
}

/**
 * 对齐 AttackableWithinRange (0x3b02458)。
 */
export function attackableTargetsForCard(match, card) {
  const fighters = matchingFighters(match, card);
  const byDefenderId = new Map();
  for (const attacker of fighters) {
    const illegal = new Set(getAttr(attacker, 'IllegalAttackTargets', []) ?? []);
    for (const defender of inRangeFighters(match, attacker)) {
      if (illegal.has(defender.id)) continue;
      if (!byDefenderId.has(defender.id)) {
        byDefenderId.set(defender.id, { defender, attackers: [] });
      }
      byDefenderId.get(defender.id).attackers.push(attacker);
    }
  }
  return [...byDefenderId.values()];
}

/**
 * 对应 SpacesInMovementRange / MovableSpacesFor / ManeuverResolution 最短路计算。
 * 直接复用 web/src/movement.mjs 中的已核验遍历与门/敌人/雾指示物判定。
 */
export function movableSpacesAndPathsFor(
  match,
  fighter,
  { overrideRange = null, ignoredFighters = [], overrideMovesThroughEnemies = null, isManeuver = true } = {},
) {
  const startSpace = fighterSpace(match, fighter);
  if (!startSpace) return { spaces: [], shortestPaths: new Map() };
  if (getEffectiveIntAttr(fighter, 'CannotLeave', 0) === 1 || getAttr(fighter, 'CannotLeave', false) === true) {
    return { spaces: [], shortestPaths: new Map() };
  }
  const overrideMove = getAttr(fighter, 'OverrideMove', null);
  const effectiveMove = getEffectiveIntAttr(fighter, 'Move', 0);
  const range = overrideRange ?? (overrideMove !== null ? overrideMove : effectiveMove);
  if (range <= 0) return { spaces: [], shortestPaths: new Map() };

  const ignoredSet = new Set(ignoredFighters);
  const doorLookup = getDoorLookupForMatch(match);
  const isFogToken = c => getAttr(c, 'EntityType', null) === ENTITY_TYPES.Token && (c.archId?.includes('Fog') ?? false);
  const movesBetweenFog = f => getAttr(f, 'MovesBetweenFog', false) === true;

  const baseLines = [...match.board.lines.map(l => [l.a, l.b])];
  if (movesBetweenFog(fighter)) {
    const fogSpaces = [...match.spacesByIndex.values()]
      .filter(s => s.children.some(isFogToken))
      .map(s => s.attributes.Index);
    for (let i = 0; i < fogSpaces.length; i++) {
      for (let j = i + 1; j < fogSpaces.length; j++) {
        baseLines.push([fogSpaces[i], fogSpaces[j]]);
      }
    }
  }

  const graph = createMovementGraph(baseLines);
  const startNode = graph.get(startSpace.attributes.Index) ?? null;
  if (!startNode) return { spaces: [], shortestPaths: new Map() };

  const spaceByNode = node => match.spacesByIndex.get(node.index) ?? null;

  const rules = {
    getDoorCost: (piece, fromNode, toNode) => {
      const fromSpace = spaceByNode(fromNode);
      const toSpace = spaceByNode(toNode);
      const door = getDoorOnLine(doorLookup, fromNode.index, toNode.index);
      return getDoorTraversalCost({
        door,
        getOpen: d => getAttr(d, 'Open', true),
        mustOpen: () => fighterMustOpenDoor(piece, fromSpace, toSpace),
        isManeuver: () => isManeuver,
      });
    },
    isFighter: e => isFighter(e),
    canMoveThroughEnemies: e =>
      overrideMovesThroughEnemies !== null
        ? overrideMovesThroughEnemies
        : getAttr(e, 'MovesThroughEnemies', false) === true,
    hasEnemyFighter: (piece, node) => {
      const occ = spaceFighter(spaceByNode(node));
      return Boolean(occ && isEnemyFighter(match, piece, occ));
    },
    getFighter: node => spaceFighter(spaceByNode(node)),
    isIgnoredFighter: other => Boolean(other && ignoredSet.has(other)),
    canEndOn: (piece, node) => {
      const occ = spaceFighter(spaceByNode(node));
      return canEndMoveOn({
        isFighter: isFighter(piece),
        isToken: getAttr(piece, 'EntityType', null) === ENTITY_TYPES.Token,
        spaceHasFighter: Boolean(occ),
        tokensAreEmpty: (spaceByNode(node)?.children ?? []).every(c => getAttr(c, 'EntityType', null) !== ENTITY_TYPES.Token),
      });
    },
  };

  const endNodes = getAvailableMovement({ piece: fighter, startNode, range, rules });

  // 同时按真实代价做最短路径记录，供 ManeuverResolution 沿路径开关门与标记秘密通道
  const dist = new Map([[startNode.index, 0]]);
  const prev = new Map();
  const pq = [{ idx: startNode.index, d: 0 }];
  while (pq.length > 0) {
    pq.sort((a, b) => a.d - b.d);
    const { idx, d } = pq.shift();
    if (d > (dist.get(idx) ?? Infinity)) continue;
    if (!(d < range)) continue;
    const node = graph.get(idx);
    for (const edge of node.neighbors) {
      const doorCost = rules.getDoorCost(fighter, node, edge.node);
      if (doorCost === null) continue;
      if (!(d + doorCost + 1 <= range)) continue;
      const canPass = !isFighter(fighter) || canMoveThrough({
        canMoveThroughEnemies: rules.canMoveThroughEnemies(fighter),
        hasEnemyFighter: rules.hasEnemyFighter(fighter, edge.node),
      }) || rules.isIgnoredFighter(rules.getFighter(edge.node));
      if (!canPass) continue;
      const nextD = d + 1 + doorCost;
      if (nextD < (dist.get(edge.node.index) ?? Infinity)) {
        dist.set(edge.node.index, nextD);
        prev.set(edge.node.index, idx);
        pq.push({ idx: edge.node.index, d: nextD });
      }
    }
  }

  const spaces = [];
  const shortestPaths = new Map();
  for (const node of endNodes) {
    const sp = spaceByNode(node);
    if (!sp) continue;
    spaces.push(sp);
    const path = [];
    let cur = node.index;
    while (cur !== undefined && cur !== startNode.index) {
      path.unshift(match.spacesByIndex.get(cur));
      cur = prev.get(cur);
    }
    shortestPaths.set(sp.id, [startSpace, ...path]);
  }
  return { spaces, shortestPaths };
}

export function sidekickStartingSpaces(match, player) {
  const hero = playerHero(match, player);
  const heroSpace = fighterSpace(match, hero);
  const heroZones = heroSpace ? getAttr(heroSpace, 'Zones', []) : [];
  const emptySpaces = [...match.spacesByIndex.values()].filter(s => spaceFighter(s) === null);
  if (heroZones.length > 0) {
    const inZone = emptySpaces.filter(s => getAttr(s, 'Zones', []).some(z => heroZones.includes(z)));
    if (inZone.length > 0) return inZone;
  }
  return emptySpaces;
}

export function heroStartingSpace(match, player) {
  const startNum = getAttr(player, 'StartPlayerNumber', 1);
  for (const space of match.spacesByIndex.values()) {
    if (getAttr(space, 'StartPlayerNumber', null) === startNum && spaceFighter(space) === null) {
      return space;
    }
  }
  return [...match.spacesByIndex.values()].find(s => spaceFighter(s) === null) ?? null;
}

export function isEnemyFighterAlive(match, fighter) {
  return Boolean(fighter && getEffectiveIntAttr(fighter, 'Health', 0) > 0 && isInPlay(match, fighter));
}

export function isToken(entity) {
  return Boolean(entity && getAttr(entity, 'EntityType', null) === ENTITY_TYPES.Token);
}

export function isFogToken(entity) {
  return Boolean(isToken(entity) && entity.archId?.includes('FogToken'));
}

export function spaceTokens(space) {
  if (!space) return [];
  return (space.children ?? []).filter(isToken);
}

export function allTokens(match) {
  const result = [];
  for (const space of match.spacesByIndex.values()) {
    for (const child of space.children ?? []) {
      if (isToken(child)) result.push(child);
    }
  }
  return result;
}

export function isEmptySpace(space) {
  return Boolean(space && (!space.children || space.children.length === 0));
}

export function isSpaceWithoutFighter(space) {
  return Boolean(space && !space.children?.some(isFighter));
}

export function spacesInZoneOfSpace(match, originSpace) {
  if (!originSpace) return [];
  const res = [];
  for (const space of match.spacesByIndex.values()) {
    if (isSpaceSameZoneAsSpace(match, originSpace, space)) res.push(space);
  }
  return res;
}

export function spacesInFighterZone(match, fighter) {
  const origin = fighterSpace(match, fighter);
  return origin ? spacesInZoneOfSpace(match, origin) : [];
}

export function adjacentSpaces(match, space) {
  return getAdjacentSpaces(match, space);
}

export function adjacentFighters(match, fighter, { hostileOnly = false } = {}) {
  const origin = fighterSpace(match, fighter);
  if (!origin) return [];
  const result = [];
  for (const adj of getAdjacentSpaces(match, origin)) {
    const occ = spaceFighter(adj);
    if (!occ) continue;
    if (hostileOnly && !isEnemyFighter(match, fighter, occ)) continue;
    result.push(occ);
  }
  return result;
}

export function fightersInZoneOfFighter(match, fighter, { hostileOnly = false, includeSelf = false } = {}) {
  const origin = fighterSpace(match, fighter);
  if (!origin) return [];
  const result = [];
  for (const other of allActiveFighters(match)) {
    if (other.id === fighter.id && !includeSelf) continue;
    if (hostileOnly && !isEnemyFighter(match, fighter, other)) continue;
    const otherSpace = fighterSpace(match, other);
    if (otherSpace && isSpaceSameZoneAsSpace(match, origin, otherSpace)) {
      result.push(other);
    }
  }
  return result;
}

export function opposingPlayers(match, player) {
  if (!player) return [];
  const myTeam = getAttr(player, 'Team', null);
  return match.players.filter(p => p.id !== player.id && (myTeam === null || getAttr(p, 'Team', null) !== myTeam));
}

export function playerDefeatedFighters(match, player) {
  if (!player) return [];
  // DefeatedAbilityFighter 原查询按 Box 子实体顺序取第一个符合条件的战士。
  return (match.box?.children ?? []).filter(f => isFighter(f)
    && f.ownerId === player.id && getAttr(f, 'Defeated', false) === true);
}

export function topDiscardCard(player) {
  const discard = playerDiscard(player);
  if (!discard?.children?.length) return null;
  for (let i = discard.children.length - 1; i >= 0; i--) {
    const c = discard.children[i];
    if (isPlayable(c)) return c;
  }
  return null;
}

export function hasTag(entity, tag) {
  const tags = getAttr(entity, 'Tags', null);
  return Array.isArray(tags) && tags.includes(tag);
}
