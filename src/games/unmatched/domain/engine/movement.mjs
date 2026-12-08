/**
 * 原函数 DuelPieceExtensions.CanMoveThrough 的布尔部分。
 * hasEnemyFighter 需由原规则的同名判定提供；此函数不判定落点是否合法。
 * 原函数地址：libil2cpp.so ELF VA 0x39136ec。
 */
export function canMoveThrough(input) {
  const { canMoveThroughEnemies } = input;
  if (typeof canMoveThroughEnemies !== 'boolean') throw new TypeError('缺少穿越敌人能力判定');
  if (canMoveThroughEnemies) return true;
  const { hasEnemyFighter } = input;
  if (typeof hasEnemyFighter !== 'boolean') throw new TypeError('缺少敌方战士判定');
  return !hasEnemyFighter;
}

/**
 * DuelPieceExtensions.CanEndMoveOn 的分支逻辑（ELF VA 0x391339c）。
 * 战士和标记的类型及目标格内容由调用方按原规则确定。
 */
export function canEndMoveOn({ isFighter, isToken, spaceHasFighter, tokensAreEmpty }) {
  if (typeof isFighter !== 'boolean') throw new TypeError('缺少战士类型判定');
  if (isFighter) {
    if (typeof spaceHasFighter !== 'boolean') throw new TypeError('缺少目标格战士判定');
    return !spaceHasFighter;
  }
  if (typeof isToken !== 'boolean') throw new TypeError('缺少标记类型判定');
  if (isToken) {
    if (typeof tokensAreEmpty !== 'boolean') throw new TypeError('缺少目标格标记判定');
    return tokensAreEmpty;
  }
  return false;
}

/** MustOpenDoor 的最后分支；输入是原查询结果，不解释两格谓词的含义。 */
export function mustOpenDoorFromPredicates({ isFighter, movesBetweenFog, startMatches, endMatches }) {
  if ([isFighter, movesBetweenFog, startMatches].some(value => typeof value !== 'boolean')) throw new TypeError('缺少原始门判定输入');
  if (!startMatches) return true;
  if (typeof endMatches !== 'boolean') throw new TypeError('缺少目标格的原始门判定');
  return !endMatches || !(isFighter && movesBetweenFog);
}

/** 两个原谓词均要求子实体是 FogToken 原型的 Token。 */
export function spaceHasFogToken(children, { isToken, isFogToken }) {
  for (const child of children) {
    if (isToken(child) && isFogToken(child)) return true;
  }
  return false;
}

/** 原函数先查询战士和 MovesBetweenFog，再检查起点、必要时检查终点的子实体。 */
export function mustOpenDoor({ piece, start, end, rules }) {
  const isFighter = rules.isFighter(piece);
  const movesBetweenFog = rules.movesBetweenFog(piece);
  const startMatches = spaceHasFogToken(rules.children(start), rules);
  const endMatches = startMatches ? spaceHasFogToken(rules.children(end), rules) : undefined;
  return mustOpenDoorFromPredicates({ isFighter, movesBetweenFog, startMatches, endMatches });
}

/** 移动图中门的分支：null 表示当前行动不能穿过该边。 */
export function getDoorTraversalCost({ door, getOpen, mustOpen, isManeuver }) {
  if (door === null || getOpen(door) !== false || !mustOpen()) return 0;
  return isManeuver() ? 1 : null;
}

/** MoveFighter 沿显式秘密通道行走时依次产出的三个属性动作。 */
export function* planSecretPassageMarks({ secretPassage, fighter, player, getFighterIds, getEntityId, idsEqual }) {
  if (![null, false, true].includes(secretPassage)) throw new TypeError('缺少线段的可空秘密通道属性');
  if (secretPassage !== true) return;
  yield { kind: 'setAttribute', attribute: 'ManeuveredThroughSecretPassage', target: fighter, value: true };
  yield { kind: 'setAttribute', attribute: 'UsedSecretPassageThisTurn', target: player, value: true };
  const existing = getFighterIds(player) ?? [];
  const ids = [];
  for (const id of [...existing, getEntityId(fighter)]) {
    if (!ids.some(previous => idsEqual(previous, id))) ids.push(id);
  }
  yield { kind: 'setAttribute', attribute: 'SecretPassageFightersThisTurn', target: player, value: ids };
}

/** MoveFighter.execute 中两种目标格式的解析和原始合法性检查。 */
export function resolveMoveFighter({ action, context, getSource, isPlayer, tryGetTargetResponses, tryGetEntity,
  isEntityListResponse, tryGetTargetEntity, isFighter, isSpace, getOwner }) {
  const source = getSource(context);
  let fighter = action.fighter, space = null, player = null, resolved = false;
  if (source !== null && isPlayer(source)) {
    const selection = tryGetTargetResponses(context);
    if (selection.found) {
      const response = selection.value;
      if (response === null) throw new Error('移动目标响应为空');
      const fighterLookup = tryGetEntity(response.entityID);
      if (fighterLookup.found && response.targetResponses?.length === 1) {
        const list = response.targetResponses[0];
        if (list !== null && isEntityListResponse(list) && list.EntityList?.length === 1) {
          const spaceLookup = tryGetEntity(list.EntityList[0]);
          if (spaceLookup.found) {
            player = source; fighter = fighterLookup.value; space = spaceLookup.value;
            action.fighter = fighter; resolved = true;
          }
        }
      }
    }
  }
  if (!resolved) {
    const target = tryGetTargetEntity(context);
    if (target.found) {
      if (fighter === null && source !== null && isFighter(source)) {
        fighter = source; action.fighter = source;
      }
      player = fighter === null ? null : getOwner(fighter);
      space = target.value;
    }
  }
  if (space === null || !isSpace(space) || fighter === null || !isFighter(fighter) || player === null) {
    throw new Error('无法解析合法的移动战士、目标格和玩家');
  }
  return { fighter, space, player };
}

/** MoveFighter 的已解析目标路径；yield 的行动须执行后再恢复。 */
export function* planResolvedMoveFighter({ action, space, player, getParent, movesBetweenFog, children, isFogArchetype,
  getLineTo, getSecretPassage, makeSequence, report, getMoveData }) {
  report(player, 'SpacesMoved', 1);
  yield { kind: 'addModifier', attribute: 'SpacesMovedThisTurn', amount: 1, target: player };
  let throughFog = false;
  if (movesBetweenFog(action.fighter) === true) {
    const origin = getParent(action.fighter);
    const containsFog = node => { for (const child of children(node)) if (isFogArchetype(child)) return true; return false; };
    if (origin !== null && containsFog(origin)) throughFog = containsFog(space);
  }
  const origin = getParent(action.fighter);
  const line = origin === null ? null : getLineTo(origin, space);
  const secretPassage = line !== null && getSecretPassage(line) === true;
  const sequenceName = action.sequenceName !== null ? action.sequenceName : secretPassage ? 'TeleportSecretPassage' : throughFog ? 'Teleport' : null;
  const sequence = sequenceName === null ? null : makeSequence(sequenceName);
  if (sequence !== null) yield { kind: 'sequenceStart', sequence };
  const fighter = action.fighter;
  yield { kind: 'move', target: fighter, destination: space, contextSource: player, positionInParent: null, displayPositionInParent: null,
    isUndo: false, analytics: { event: 'Duel_FighterMoved', data: getMoveData(fighter, space, false) } };
  if (sequence !== null) yield { kind: 'sequenceStop', sequence };
  if (action.log) yield { kind: 'gameLog', key: action.challengeLog ? 'log.challenge.generic.move' : 'log.move', player, fighters: [action.fighter], challengeLog: action.challengeLog };
}

/** BattlefieldGraphData 按原始线段顺序构建双向、单位权重图，保留重复连接。 */
export function createMovementGraph(lines) {
  if (!Array.isArray(lines)) throw new TypeError('棋盘线段必须是数组');
  const nodes = new Map();
  for (const line of lines) {
    if (!Array.isArray(line) || line.length !== 2 || line.some(index => !Number.isInteger(index) || index < -2147483648 || index > 2147483647)) {
      throw new TypeError('棋盘线段端点必须是两个 Int32');
    }
    const [a, b] = line;
    if (!nodes.has(a)) nodes.set(a, { index: a, neighbors: [] });
    if (!nodes.has(b)) nodes.set(b, { index: b, neighbors: [] });
    nodes.get(a).neighbors.push({ node: nodes.get(b), weight: 1 });
    nodes.get(b).neighbors.push({ node: nodes.get(a), weight: 1 });
  }
  return nodes;
}

/**
 * SpacesInMovementRange 的图遍历部分（ELF VA 0x3909880）。
 * 每个节点必须使用稳定的对象引用；邻边顺序和权重由原棋盘图提供。
 * 三个判定回调负责原函数中的门、穿越、落点和 ignoredPieces 相关逻辑。
 * 此函数不补充尚未恢复的实体判定。
 */
export function traverseMovementGraph({ startNode, range, getNeighbors, getDoorCost, canTraverse, canStop }) {
  if (!Number.isInteger(range) || range < -2147483648 || range > 2147483647) {
    throw new TypeError('移动范围必须是 Int32');
  }
  if ([getNeighbors, getDoorCost, canTraverse, canStop].some(callback => typeof callback !== 'function')) {
    throw new TypeError('移动图遍历缺少原规则判定');
  }
  if (startNode === null) return [];
  if (typeof startNode !== 'object' || startNode === undefined) throw new TypeError('起点必须是图节点或 null');
  const result = [];
  const queue = [{ node: startNode, distance: 0 }];
  const visited = new Set([startNode]);
  for (let cursor = 0; cursor < queue.length; cursor++) {
    const { node, distance } = queue[cursor];
    if (!(distance < range)) continue;
    for (const edge of getNeighbors(node)) {
      const destination = edge.node;
      if (destination === null || typeof destination !== 'object') throw new TypeError('邻接节点无效');
      if (visited.has(destination)) continue;
      visited.add(destination);
      const doorCost = getDoorCost(node, destination);
      if (doorCost === null) continue;
      if (doorCost !== 0 && doorCost !== 1) throw new TypeError('门额外成本必须是 0、1 或禁止通过的 null');
      if (!(distance + doorCost + 1 <= range)) continue;
      if (!canTraverse(node, destination)) continue;
      if (canStop(node, destination)) result.push(destination);
      if (typeof edge.weight !== 'number') throw new TypeError('邻边权重缺失');
      queue.push({ node: destination, distance: distance + edge.weight + doorCost });
    }
  }
  return result;
}

/** 将原移动函数中的战士、忽略棋子和终点分支接入遍历。 */
export function getAvailableMovement({ piece, startNode, range, rules }) {
  const names = ['getDoorCost', 'isFighter', 'canMoveThroughEnemies', 'hasEnemyFighter', 'getFighter', 'isIgnoredFighter', 'canEndOn'];
  if (rules === null || typeof rules !== 'object' || names.some(name => typeof rules[name] !== 'function')) {
    throw new TypeError('移动规则依赖尚未提供');
  }
  const canMoveThroughEnemies = rules.canMoveThroughEnemies(piece);
  if (typeof canMoveThroughEnemies !== 'boolean') throw new TypeError('缺少穿越敌人能力判定');
  return traverseMovementGraph({
    startNode,
    range,
    getNeighbors: node => node.neighbors,
    getDoorCost: (from, to) => rules.getDoorCost(piece, from, to),
    canTraverse: (_, destination) => {
      if (!rules.isFighter(piece)) return true;
      const canPass = canMoveThrough({
        canMoveThroughEnemies,
        get hasEnemyFighter() { return rules.hasEnemyFighter(piece, destination); },
      });
      return canPass || rules.isIgnoredFighter(rules.getFighter(destination));
    },
    canStop: (_, destination) => rules.canEndOn(piece, destination)
      || rules.isIgnoredFighter(rules.getFighter(destination)),
  });
}
