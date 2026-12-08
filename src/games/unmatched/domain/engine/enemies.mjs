/** DuelFighterExtensions.IsEnemyOfPlayer；Team 的 null 对应原 Nullable<Teams> 无值。 */
export function isEnemyOfPlayer(player, otherPlayer, getTeam) {
  if (player === otherPlayer) return false;
  const team = getTeam(player);
  if (team === 0) return true;
  const otherTeam = getTeam(otherPlayer);
  return team !== otherTeam;
}

/** 原方法先解析两名战士的 Owner，再判定两个玩家。 */
export function isEnemyOfFighter(fighter, otherFighter, { ownerOf, getTeam }) {
  return isEnemyOfPlayer(ownerOf(fighter), ownerOf(otherFighter), getTeam);
}

/** 原 HasEnemyFighter 先找格上第一个战士，找不到即 false。 */
export function hasEnemyFighter(space, fighter, { fighterOn, ownerOf, getTeam }) {
  const occupant = fighterOn(space);
  return occupant === null ? false : isEnemyOfFighter(occupant, fighter, { ownerOf, getTeam });
}

/** DuelFighterExtensions.IsFighter 按原顺序检查 Hero、Sidekick 两个实体名称。 */
export function isFighter(entity, isName) {
  return isName(entity, 'Hero') || isName(entity, 'Sidekick');
}

/** DuelSpaceExtensions.Fighter 返回格子子实体中第一个战士。 */
export function fighterOn(space, { isName, children }) {
  if (space === null || !isName(space, 'Space')) return null;
  for (const child of children(space)) if (isFighter(child, isName)) return child;
  return null;
}

/** 连接移动图与原实体查询；图节点到格子的映射由棋盘提供。 */
export function movementEntityQueries({ getSpace, isName, children, ownerOf, getTeam }) {
  const findFighter = node => fighterOn(getSpace(node), { isName, children });
  return {
    isFighter: entity => isFighter(entity, isName),
    getFighter: findFighter,
    hasEnemyFighter: (piece, node) => hasEnemyFighter(getSpace(node), piece, {
      fighterOn: space => fighterOn(space, { isName, children }), ownerOf, getTeam,
    }),
  };
}
