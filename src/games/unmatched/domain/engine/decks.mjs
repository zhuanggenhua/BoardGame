/** 原构造函数中添加卡牌的顺序；不代表洗牌后的牌序。 */
export function getConstructionOrder(deck) {
  if (!Array.isArray(deck?.constructionOrder)) {
    throw new TypeError('卡组缺少已核验的构造顺序');
  }
  return [...deck.constructionOrder];
}

/** 通过原卡组标识读取数据，调用方负责提供导入后的数据。 */
export function getDeck(data, deckId) {
  return data.decks.find(deck => deck.id === deckId) ?? null;
}
