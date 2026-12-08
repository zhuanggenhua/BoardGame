/**
 * DuelPieceExtensions.IsInPlay 的判定分支（ELF VA 0x3913740）。
 * parentMatches 中的字段是原 Entity.Is 对相应 EntityName 的查询结果。
 */
export function isDuelEntityInPlay(input) {
  if (input.entityPresent !== true) throw new TypeError('原函数需要非空实体');
  const matches = input.parentMatches;
  if (!matches || typeof matches !== 'object') throw new TypeError('缺少父实体名称判定');
  for (const name of ['Discard', 'Hand', 'Deck', 'Box']) {
    if (typeof matches[name] !== 'boolean') throw new TypeError(`缺少 ${name} 名称判定`);
    if (matches[name]) return false;
  }
  if (typeof matches.ActivePile !== 'boolean') throw new TypeError('缺少 ActivePile 名称判定');
  if (!matches.ActivePile) return true;
  for (const name of ['ownerPresent', 'privateInformationPresent', 'stagedBoostIdPresent']) {
    if (typeof input[name] !== 'boolean') throw new TypeError(`缺少 ${name} 判定`);
    if (!input[name]) return true;
  }
  if (typeof input.stagedBoostIdEqualsEntity !== 'boolean') throw new TypeError('缺少实体标识比较结果');
  return !input.stagedBoostIdEqualsEntity;
}
