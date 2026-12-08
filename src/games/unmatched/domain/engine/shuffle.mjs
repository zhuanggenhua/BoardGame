/** DuelOtherEntityExtensions.ShuffleWithLogs：先按需记录所属玩家，再执行实体洗牌。 */
export function* shuffleWithLogs(entity, suppressLog, { getOwner, makeShuffleLog, shuffleEntity }) {
  if (entity === null) throw new Error('洗牌实体为空');
  const owner = getOwner(entity);
  if (owner !== null && !suppressLog) yield makeShuffleLog(owner);
  yield shuffleEntity(entity);
}

/** Shuffle.execute 使用显式实体，未设置时读取上下文目标。 */
export function* executeShuffle(action, { getTarget, shuffleEntity }) {
  if (action.entity === null) action.entity = getTarget(action.context);
  if (action.entity === null) throw new Error('洗牌目标为空');
  yield shuffleEntity(action.entity);
}

/** ListUtil.Shuffle 的原循环；随机数由原匹配的随机源提供。 */
export function shuffleList(items, startingIndex, nextInt) {
  let count = items.length;
  while (count > startingIndex) {
    const index = nextInt(startingIndex, count);
    count--;
    const value = items[count];
    items[count] = items[index];
    items[index] = value;
  }
}
