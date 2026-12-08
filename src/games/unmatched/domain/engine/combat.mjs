function int32(value, name) {
  if (!Number.isInteger(value) || value < -2147483648 || value > 2147483647) {
    throw new TypeError(`${name} 必须是 Int32`);
  }
  return value;
}

/** Damage.DealDamage 的实际伤害量；IncomingDamage 已由原属性查询解析。 */
export function getAppliedDamage({ health, incomingDamage, minHealth }) {
  int32(health, 'Health'); int32(incomingDamage, 'IncomingDamage');
  if (minHealth !== null) int32(minHealth, 'MinHealth');
  return Math.min(incomingDamage, (health - (minHealth ?? 0)) | 0);
}

/** Damage.DetermineNextTypedState 的五个合法状态。 */
export function nextDamageState(state) {
  switch (state) {
    case 0: return 10;
    case 10: return 20;
    case 20: return 30;
    case 30: return 40;
    case 40: return null;
    default: throw new Error(`未知伤害状态: ${state}`);
  }
}

/** Damage.Initialize：ChangeAttribute，目标来自当前上下文。 */
export function* planDamageInitialize({ amount, getTarget }) {
  int32(amount, 'Damage amount');
  yield { kind: 'changeAttribute', attribute: 'IncomingDamage', value: amount, target: getTarget() };
}

/** Damage.EmitPreEvent：事件使用原 Context 的副本。 */
export function* planDamagePreEvent({ copyContext }) {
  const context = copyContext();
  yield { kind: 'fireDamageEvent', event: 'PreDamage', context };
}

/** Damage.EmitPostEvent，Advance 是状态机持有的原推进动作。 */
export function* planDamagePostEvent({ amount, isCombatDamage, copyContext, advance }) {
  int32(amount, 'Damage amount');
  if (typeof isCombatDamage !== 'boolean') throw new TypeError('缺少战斗伤害判定');
  if (amount > 0) {
    const context = copyContext();
    yield { kind: 'fireDamageEvent', event: 'PostDamage', context };
    if (isCombatDamage) yield { kind: 'fireDamageEvent', event: 'PostCombatDamage', context };
  }
  yield advance;
}

/** DamageBuilder.Build：数量查询和 ThisFighter 在构造目标选择器之前求值。 */
export function buildDamageAction({ context, amountQuery, thisFighters, buildTargetPicker, challengeLog = false, heroFxName }) {
  if (heroFxName === undefined) throw new TypeError('缺少原构造器的 HeroFX 值');
  const queriedAmount = amountQuery(context);
  const amount = queriedAmount === null ? 0 : int32(queriedAmount, 'Damage amount');
  const iterator = thisFighters(context)[Symbol.iterator]();
  let first;
  try { first = iterator.next(); } finally { iterator.return?.(); }
  if (first.done) throw new Error('ThisFighter 序列为空');
  const targetPicker = buildTargetPicker(context);
  return { kind: 'damage', amount, isCombatDamage: false, challengeLog, heroFxName, source: first.value, targetPicker };
}

/** Damage.MakeDamageEvent：原始 event data 中含战斗伤害标记和一个 VFX 标签。 */
export function makeDamageEvent({ eventDefinition, isCombatDamage, heroFxName }) {
  if (typeof isCombatDamage !== 'boolean') throw new TypeError('缺少战斗伤害判定');
  if (heroFxName === undefined) throw new TypeError('缺少原始 VFX 标签');
  return { eventDefinition, attributes: { IsCombatDamage: isCombatDamage, VFXTags: [heroFxName ?? ''] } };
}

/** Damage.DealDamage；报告与分析回调同步执行，各 yield 必须在恢复前执行。 */
export function* planDealDamage({ amount, isCombatDamage, suppressLogs, challengeLog, heroFxName, context,
  getTarget, getSource, getOwner, getEntityName, isHero, getHealth, getIncomingDamage, getMinHealth, report, analytics }) {
  int32(amount, 'Damage amount');
  const health = int32(getHealth(getTarget()), 'Health');
  const incoming = int32(getIncomingDamage(getTarget(), amount), 'IncomingDamage');
  const taken = getAppliedDamage({ health, incomingDamage: incoming, minHealth: getMinHealth(getTarget()) });
  const damagedPlayer = getOwner(getTarget());
  report(damagedPlayer, `Damage_${getEntityName(getSource())}`, incoming);
  if (isCombatDamage) {
    yield { kind: 'addModifier', attribute: 'CombatDamageDealtThisTurn', amount: taken, target: getOwner(getSource()) };
    const targetKind = isHero(getTarget()) ? 'hero' : 'sidekick';
    report(damagedPlayer, 'combat_damage_received', incoming);
    report(damagedPlayer, `combat_damage_received_${targetKind}`, incoming);
    const sourceKind = isHero(getSource()) ? 'hero' : 'sidekick';
    const dealer = getOwner(getSource());
    if (dealer !== null) report(dealer, 'combat_damage_dealt', incoming);
    const namedDealer = getOwner(getSource());
    if (namedDealer !== null) report(namedDealer, `combat_damage_dealt_${sourceKind}`, incoming);
  }
  if (heroFxName !== null && heroFxName !== '') yield { kind: 'playFx', name: heroFxName, target: getSource() };
  if (incoming > 0) {
    const fx = ((health - taken) | 0) > 0 ? (incoming < 5 ? 'Damage' : 'DamageHeavy') : 'Defeat';
    yield { kind: 'playFx', name: fx, isUndo: fx === 'Defeat', target: getTarget() };
    yield { kind: 'playFx', name: 'CombatText', text: 'floating.damage', amount: incoming, tags: ['Stinger', fx], target: getTarget() };
  }
  yield { kind: 'addModifier', attribute: 'Health', amount: (-taken) | 0, context };
  analytics({ event: 'Duel_Damage', target: getTarget(), amount: (-taken) | 0, withDeckEmpty: true });
  if (taken > 0 && !isCombatDamage && !suppressLogs) {
    yield { kind: 'log', name: challengeLog ? 'log.challenge.generic.damage' : 'log.damage', source: getSource(), target: getTarget(), amount: incoming, challengeLog };
  }
  const dealer = getOwner(getSource());
  if (dealer !== null) yield { kind: 'addModifier', attribute: 'DamageDealtThisTurn', amount: incoming, target: dealer };
}

/** Damage.Cleanup 原始击败分支只接受非空且恰好为零的 Health。 */
export function isDefeatHealth(health) {
  if (health === null) return false;
  return int32(health, 'Health') === 0;
}

/** Damage.Cleanup 的行动序列；每次 yield 后须先执行对应行动。 */
export function* planDamageCleanup({ target, getHealth, getSourceOwner, getEntityType }) {
  yield { kind: 'removeAttribute', attribute: 'IncomingDamage', target };
  if (!isDefeatHealth(getHealth(target))) return;
  const sourceOwner = getSourceOwner();
  if (sourceOwner !== null) {
    if (getEntityType(target) === 3) yield { kind: 'addModifier', attribute: 'SidekicksDefeatedThisGame', amount: 1, sortOrder: 0, target: sourceOwner };
    if (getEntityType(target) === 2) yield { kind: 'addModifier', attribute: 'HeroesDefeatedThisGame', amount: 1, sortOrder: 0, target: sourceOwner };
  }
  yield { kind: 'defeat', target };
}

/** Defeat.execute 的正常路径；外部调用负责原撤销记录、日志和淘汰构造。 */
export function* planDefeat({ context, getTarget, getOwner, getEntityId, getEntityType, getBox, getDefeatData,
  makeSequence, shouldRecordUndo, recordUndo, getParent, updateActiveLog, makeEliminateAction }) {
  const fighter = getTarget(context);
  if (fighter === null) throw new Error('击败目标为空');
  const owner = getOwner(fighter);
  const sequence = makeSequence('Defeat', 'EntityIDAttribute', getEntityId(fighter));
  if (shouldRecordUndo()) recordUndo({ parent: getParent(fighter), context });
  yield { kind: 'sequenceStart', sequence };
  yield { kind: 'moveEntity', destination: getBox(), context, isUndo: true, analytics: { event: 'Duel_FighterDefeated', data: getDefeatData(fighter) } };
  yield { kind: 'sequenceStop', sequence };
  yield { kind: 'fighterCleanup', target: fighter };
  if (getEntityType(fighter) === 2) yield { kind: 'changeAttribute', attribute: 'HeroDead', value: true, target: owner };
  updateActiveLog(fighter);
  yield { kind: 'log', name: 'log.defeat', fighter };
  yield { kind: 'fireEvent', event: 'PostDefeat', context };
  const eliminate = makeEliminateAction(owner);
  if (eliminate !== null) yield eliminate;
}

/** FighterCleanup.execute 只移除目标的 CannotLeave 属性。 */
export function* planFighterCleanup({ context, getTarget }) {
  yield { kind: 'removeAttribute', attribute: 'CannotLeave', target: getTarget(context) };
}

/** Cancel.execute：不可取消时仅播放提示并记录免疫，不设置 Cancelled。 */
export function* planCancel({ context, getTarget, getSource, getOwner, isUncancellable, getCurrentAction, isExactCombatInformation, getFighterForPlayer, getAccountId }) {
  const card = getTarget(context);
  const sourceOwner = getOwner(getSource(context));
  if (isUncancellable(card, false)) {
    yield { kind: 'playFx', name: 'Uncancellable', target: card };
    yield { kind: 'log', name: 'log.combat.cancel.immune', card };
    return;
  }
  if (sourceOwner !== null) {
    const combat = getCurrentAction();
    if (combat !== null && isExactCombatInformation(combat)) {
      const fighter = getFighterForPlayer(combat, getAccountId(sourceOwner));
      if (fighter !== null) yield { kind: 'log', name: 'log.cancel', fighter, card };
    }
  }
  yield { kind: 'changeAttribute', attribute: 'Cancelled', value: true, target: card };
  yield { kind: 'fireEvent', event: 'PostCancel', context };
}

/** CombatInformation.GetTotalAttack/GetTotalDefense 的共有数值分支。 */
export function getCombatCardValue({ ignored, cardPresent, value }) {
  if (typeof ignored !== 'boolean') throw new TypeError('缺少忽略卡牌判定');
  if (ignored) return 0;
  if (typeof cardPresent !== 'boolean') throw new TypeError('缺少卡牌存在判定');
  if (!cardPresent || value === null) return 0;
  return int32(value, '卡牌数值');
}

/**
 * CombatInformation.GetTotalDamageBeforePrevention 的数值分支。
 * 属性来自防御方，null 表示原 Nullable<Int32> 无值。
 */
export function getDamageBeforePrevention({ attack, defense, extraCombatDamage, combatDamageCap }) {
  int32(attack, '攻击');
  int32(defense, '防御');
  if (extraCombatDamage !== null) int32(extraCombatDamage, '额外战斗伤害');
  if (combatDamageCap !== null) int32(combatDamageCap, '战斗伤害上限');
  const difference = (attack - defense) | 0;
  let damage = difference > 0 ? (difference + (extraCombatDamage ?? 0)) | 0 : 0;
  if (combatDamageCap !== null) damage = Math.min(damage, combatDamageCap);
  return damage;
}

/** CombatInformation.GetTotalDamage 在忽略伤害时直接返回零。 */
export function getCombatDamage({ ignoreDamage, ...inputs }) {
  if (typeof ignoreDamage !== 'boolean') throw new TypeError('缺少忽略伤害判定');
  return ignoreDamage ? 0 : getDamageBeforePrevention(inputs);
}

/**
 * CleanupCombat.ResolveCombatWinner 的选择分支（ELF VA 0x39d1d70）。
 * fighter 对象须携带原 GameWinner 值及 Entity.IsInPlay() 结果；
 * 调用方负责恢复实体解析、类型检查和 IsInPlay 的真实来源。
 */
export function resolveCombatWinner({ winnerOverride, attacker, defender, damage }) {
  if (winnerOverride === undefined || attacker === undefined || defender === undefined) {
    throw new TypeError('缺少战斗实体解析结果');
  }
  if (winnerOverride !== null) return winnerOverride;
  if (attacker !== null) {
    if (typeof attacker.gameWinner !== 'boolean') throw new TypeError('缺少攻击方 GameWinner');
    if (attacker.gameWinner) return attacker;
  }
  if (defender !== null) {
    if (typeof defender.gameWinner !== 'boolean') throw new TypeError('缺少防御方 GameWinner');
    if (defender.gameWinner) return defender;
  }
  if (attacker !== null && typeof attacker.inPlay !== 'boolean') throw new TypeError('缺少攻击方在场判定');
  if (defender !== null && typeof defender.inPlay !== 'boolean') throw new TypeError('缺少防御方在场判定');
  if (attacker?.inPlay && !defender?.inPlay) return attacker;
  if (defender?.inPlay && !attacker?.inPlay) return defender;
  return int32(damage, '战斗伤害') > 0 ? attacker : defender;
}
