/** 读取原卡牌标识对应的已核验静态属性。 */
export function getCardAttributes(data, cardId) {
  return data.cards.find(card => card.id === cardId)?.attributes ?? null;
}

/** IsPlayable 使用 EntityName 精确匹配四种原名称，并非 Entity.Is 继承查询。 */
export function isPlayableEntity({ entityPresent, entityName }) {
  if (typeof entityPresent !== 'boolean') throw new TypeError('缺少实体存在判定');
  if (!entityPresent) return false;
  if (entityName !== null && typeof entityName !== 'string') throw new TypeError('缺少实体名称');
  return entityName !== null && ['Attack', 'Defense', 'Versatile', 'Scheme'].includes(entityName);
}

/** Draw 每次从牌库子实体中选取第一个原 IsPlayable 为真的对象。 */
export function selectDrawableCard(children, isPlayable) {
  for (const child of children) if (isPlayable(child)) return child;
  return null;
}

/** DuelPlayableExtensions.IsAttack；名称判断由原 Entity.Is 对应实现提供。 */
export function isAttack({ isAttackName, isVersatileName }) {
  if (typeof isAttackName !== 'boolean') throw new TypeError('缺少 Attack 名称判定');
  if (isAttackName) return true;
  if (typeof isVersatileName !== 'boolean') throw new TypeError('缺少 Versatile 名称判定');
  return isVersatileName;
}

/** DuelPlayableExtensions.IsDefense，包括运行时 PlayAsDefense 属性。 */
export function isDefense(input) {
  if (typeof input.isDefenseName !== 'boolean') throw new TypeError('缺少 Defense 名称判定');
  if (input.isDefenseName) return true;
  if (typeof input.isVersatileName !== 'boolean') throw new TypeError('缺少 Versatile 名称判定');
  if (input.isVersatileName) return true;
  if (typeof input.entityPresent !== 'boolean') throw new TypeError('缺少实体存在判定');
  if (!input.entityPresent) return false;
  if (typeof input.attributeFound !== 'boolean') throw new TypeError('缺少 PlayAsDefense 属性查询结果');
  if (!input.attributeFound) return false;
  if (input.attributeObjectPresent === false) throw new TypeError('PlayAsDefense 属性对象为空');
  if (input.attributeObjectPresent !== true) throw new TypeError('缺少属性对象存在判定');
  if (input.playAsDefense !== null && typeof input.playAsDefense !== 'boolean') throw new TypeError('PlayAsDefense 必须是布尔值或 null');
  return input.playAsDefense === true;
}
