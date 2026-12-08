/** ShouldEliminate：原枚举之外的值也走标准淘汰条件。 */
export function shouldEliminate(condition, player, checks) {
  if (!Number.isInteger(condition) || condition < -2147483648 || condition > 2147483647) throw new TypeError('淘汰条件必须是 Int32');
  const check = condition === 1 ? checks.team : condition === 2 ? checks.allExceptWatson : condition === 3 ? checks.lastSidekick : checks.standard;
  return check(player);
}

/** 标准条件：已有英雄不在场，或在场战士列表为空。 */
export function checkStandardElimination(player, { getHero, isInPlay, getActiveFighters, isEmpty }) {
  const hero = getHero(player);
  if (hero !== null && !isInPlay(hero)) return true;
  return isEmpty(getActiveFighters(player));
}

/** 团队条件先检查全队 HeroDead，再检查本玩家战士是否为空及 HeroDead。 */
export function checkTeamElimination(player, { getTeamPlayers, isHeroDead, getActiveFighters, isEmpty }) {
  const team = Array.from(getTeamPlayers(player));
  const allHeroesDead = team.every(member => isHeroDead(member));
  const noFighters = isEmpty(getActiveFighters(player));
  const playerDeadWithoutFighters = noFighters && isHeroDead(player);
  return allHeroesDead || playerDeadWithoutFighters;
}

/** 只有华生仍在场时也满足该条件；战士为空时不再进行第二次查询。 */
export function checkAllExceptWatsonElimination(player, { getActiveFighters, isEmpty, isWatson }) {
  if (isEmpty(getActiveFighters(player))) return true;
  for (const fighter of getActiveFighters(player)) if (!isWatson(fighter)) return false;
  return true;
}

/** 最后一名跟班条件：所有在场战士都是 Hero，或满足标准条件。 */
export function checkLastSidekickElimination(player, queries) {
  for (const fighter of queries.getActiveFighters(player)) {
    if (!queries.isHero(fighter)) return checkStandardElimination(player, queries);
  }
  return true;
}

/** MakeEliminateAction：仅将未淘汰且满足各自条件的玩家加入目标列表。 */
export function makeEliminateAction({ playerToCheck, getPlayers, getTeamPlayers, isEliminated, getCondition, checkCondition, createAction }) {
  const players = playerToCheck === null ? getPlayers() : Array.from(getTeamPlayers(playerToCheck));
  const targets = [];
  for (const player of players) {
    if (isEliminated(player) === true) continue;
    if (checkCondition(getCondition(player), player)) targets.push(player);
  }
  return targets.length ? createAction(targets) : null;
}
