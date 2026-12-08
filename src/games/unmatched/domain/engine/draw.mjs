import { selectDrawableCard } from './cards.mjs';

/** 玩家 Hand/Deck 查询返回第一个具有对应实体名称的直接子实体。 */
export function playerPile(player, pileName, { children, isName }) {
  if (pileName !== 'Hand' && pileName !== 'Deck') throw new TypeError('未知牌区');
  if (player === null) return null;
  for (const child of children(player)) if (isName(child, pileName)) return child;
  return null;
}

/** Draw.execute 在进入抽牌循环前解析玩家；整数目标会覆盖抽牌数量。 */
export function resolveDrawPlayer({ action, context, tryTargetInt, tryTargetPlayer, tryTargetEntity,
  getSource, getTarget, isPlayer, isDeck, getOwner, getParent, reportMissingPlayer }) {
  const integer = tryTargetInt(context);
  if (integer.found) {
    const source = getSource(context);
    if (source !== null && isPlayer(source)) {
      action.amount = integer.value;
      return source;
    }
  }
  const player = tryTargetPlayer(context);
  if (player.found) return player.value;
  const source = getSource(context);
  if (source !== null && isPlayer(source)) {
    const candidate = tryTargetEntity(context);
    if (candidate.found) {
      if (candidate.value === null) throw new Error('抽牌目标实体为空');
      if (isDeck(candidate.value) && getOwner(candidate.value) === source) return source;
    }
  }
  const target = getTarget(context);
  if (target !== null) {
    const parent = getParent(target);
    if (parent !== null && isDeck(parent)) {
      const currentTarget = getTarget(context);
      if (currentTarget === null || getParent(currentTarget) === null) throw new Error('牌库内目标已失去父实体');
      return getOwner(getParent(currentTarget));
    }
  }
  reportMissingPlayer(context);
  return null;
}

/** Draw.execute 外层：解析目标、可选洗牌，再取得手牌区并进入抽牌循环。 */
export function* executeDraw({ action, context, resolvePlayer, getDeck, getHand, isEntity, shuffleWithLogs, drawQueries }) {
  const player = resolvePlayer({ action, context });
  const deck = getDeck(player);
  if (deck !== null && !isEntity(deck)) throw new TypeError('牌库不是实体');
  if (action.shufflePreDraw) {
    yield { kind: 'clearUndoStack' };
    yield* shuffleWithLogs(deck, action.suppressLog);
  }
  const hand = getHand(player);
  if (hand !== null && !isEntity(hand)) throw new TypeError('手牌区不是实体');
  yield* planUnshuffledDraw({ ...drawQueries, amount: action.amount, player, deck, hand,
    suppressLog: action.suppressLog, challengeLog: action.challengeLog, drawnCards: action.drawnCards, isEntity });
}

/**
 * Draw 已解析玩家、牌库及手牌后的非洗牌路径。每次 yield 后须先执行产生的原行动再继续。
 * 抽牌事件、日志和伤害作为行动返回；实体移动、伤害结算和事件派发由调用方负责。
 */
export function* planUnshuffledDraw({ amount, player, deck, hand, suppressLog, challengeLog, drawnCards,
  children, isPlayable, activeFighters, isEntity, getHero, incrementReport, clearUndo }) {
  if (!Number.isInteger(amount) || amount < -2147483648 || amount > 2147483647) throw new TypeError('抽牌数量必须为 Int32');
  if (typeof suppressLog !== 'boolean' || typeof challengeLog !== 'boolean' || !Array.isArray(drawnCards)) throw new TypeError('抽牌选项未完整解析');
  let drawnCount = 0;
  for (let i = 0; i < amount; i++) {
    const card = selectDrawableCard(children(deck), isPlayable);
    if (card !== null) {
      incrementReport(player, 'DrawnCards', 1);
      clearUndo();
      drawnCards.push(card);
      yield { kind: 'move', target: card, destination: hand, contextSource: player,
        positionInParent: null, displayPositionInParent: null, isUndo: false,
        analytics: { event: 'Duel_DrawCard', withHandSize: true } };
      drawnCount++;
    } else {
      const fighters = [...activeFighters(player)].filter(isEntity);
      const candidateHero = getHero(player);
      const hero = isEntity(candidateHero) ? candidateHero : null;
      yield { kind: 'gameLog', key: 'log.exhaust', fighters, hero, amount: 2 };
      incrementReport(player, 'exhausted_draw', 1);
      yield { kind: 'damage', amount: 2, isCombatDamage: false, suppressLog: true, contextSource: player, targets: fighters };
    }
  }
  if (drawnCount > 0) {
    if (!suppressLog) yield { kind: 'gameLog', key: challengeLog ? 'log.challenge.generic.draw' : 'log.draw', player, amount: drawnCount, challengeLog };
    yield { kind: 'fireEvent', event: 'PostDraw', contextSource: player, targets: drawnCards };
  }
}
