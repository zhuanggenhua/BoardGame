/**
 * DuelQueries.AbilityDrawAmount 返回值部分（ELF VA 0x39ead1c）。
 * abilityEntityPresent 和原始 DrawAmount 属性由调用方按原上下文取得。
 * 这里只还原查询，不执行抽牌或推断每张牌的数量。
 */
export function resolveAbilityDrawAmount({ abilityEntityPresent, drawAmount }) {
  if (typeof abilityEntityPresent !== 'boolean') throw new TypeError('缺少能力实体判定');
  if (!abilityEntityPresent) return 1;
  if (drawAmount === null) return 1;
  if (!Number.isInteger(drawAmount) || drawAmount < -2147483648 || drawAmount > 2147483647) {
    throw new TypeError('DrawAmount 必须是 Int32 或 null');
  }
  return drawAmount;
}

/** DuelQueries.AbilityRecoverAmount（ELF VA 0x39eade4）。 */
export function resolveAbilityRecoverAmount({ abilityEntityPresent, recoverAmount }) {
  return resolveAbilityDrawAmount({ abilityEntityPresent, drawAmount: recoverAmount });
}

/** 各原查询独立读取相应字段，空能力或空字段的返回值均为 1。 */
export function resolveAbilityAmount({ kind, abilityEntityPresent, amount }) {
  if (!['attackDefense', 'draw', 'recover', 'damage', 'discard', 'actions'].includes(kind)) {
    throw new TypeError('未知能力数量查询');
  }
  return resolveAbilityDrawAmount({ abilityEntityPresent, drawAmount: amount });
}

/** DuelQueries 中七个排序查询的返回值。 */
export const modifySortOrders = Object.freeze({
  SpecificCardModifySortOrder: 0,
  SpecificFighterModifySortOrder: 10,
  SpecificOtherModifySortOrder: 20,
  GeneralCardModifySortOrder: 100,
  LockSortOrder: 101,
  GeneralFighterModifySortOrder: 110,
  GeneralOtherModifySortOrder: 120,
});

/** Draw2SchemeAbility 构造函数写入的原始属性（ELF VA 0x3a908b4）。 */
export const draw2SchemeAbility = Object.freeze({
  originalType: 'duel.canis.data.Heroes.Shared.Abilities.Draw2SchemeAbility',
  drawAmount: 2,
});

/**
 * ChangeSize.SetNewSize 在未指定强制尺寸时计算的新 Big 属性。
 * 此函数只计算值，目标选择、触发及属性修改由原行动流程处理。
 */
export function getUnforcedBigValue(currentBig) {
  if (currentBig === null) return false;
  if (typeof currentBig !== 'boolean') throw new TypeError('Big 属性必须是布尔值或 null');
  return !currentBig;
}

/** ChangeSize 对强制尺寸的分支；与当前值相同时不产出属性修改。 */
export function getForcedSizeDecision({ currentBig, forcedBig }) {
  if (currentBig !== null && typeof currentBig !== 'boolean') throw new TypeError('当前 Big 必须是可空布尔值');
  if (typeof forcedBig !== 'boolean') throw new TypeError('强制 Big 必须是布尔值');
  return { value: forcedBig, shouldChange: currentBig === null || currentBig !== forcedBig };
}

/** ChangeSize.DetermineNextTypedState：设置尺寸后发送事件。 */
export function nextChangeSizeState(state) {
  if (state === 0) return 10;
  if (state === 10) return null;
  throw new Error(`未知尺寸变化状态: ${state}`);
}

/** ChangeSize.SetNewSize；强制值相同时仍会记录日志并上报当前状态。 */
export function* planSetNewSize({ context, forceSizeBig, tryGetTarget, getBig, getOwner, analytics }) {
  const result = tryGetTarget(context);
  if (!result.found) return;
  const fighter = result.value;
  const currentBig = getBig(fighter);
  const decision = forceSizeBig === null
    ? { value: getUnforcedBigValue(currentBig), shouldChange: true }
    : getForcedSizeDecision({ currentBig, forcedBig: forceSizeBig });
  const log = { kind: 'log', name: 'log.state.toggle', fighter };
  if (decision.shouldChange) {
    log.state = decision.value ? 'Big' : 'Small';
    yield { kind: 'changeAttribute', attribute: 'Big', value: decision.value, inheritContext: true };
  }
  const owner = getOwner(fighter);
  if (owner !== null) analytics({ event: 'Duel_Ability', player: owner, details: `ChangeSize: ${decision.value ? 'Big' : 'Small'}` });
  yield log;
}

/** ChangeSize.EmitEvent 使用原行动上下文。 */
export function* planChangeSizeEvent(context) {
  yield { kind: 'fireEvent', event: 'PostChangeSize', context };
}

/** Alice 的两个战士脚本：保留原谓词、延迟查询和动作顺序。 */
export function describeAliceFighterScript(scriptType) {
  const big = scriptType === 'duel.canis.scripts.fighters.AliceBigScript';
  const small = scriptType === 'duel.canis.scripts.fighters.AliceSmallScript';
  if (!big && !small) throw new Error(`尚未恢复角色脚本: ${scriptType}`);
  return {
    trigger: { event: big ? 'PostAttack' : 'PostDefense', source: { all: ['IsSelf', big ? 'IsBig' : 'Not(IsBig)'] }, outOfPlay: false },
    steps: [
      { action: 'ModifyAttribute.Add', attribute: 'AttackDefenseValue', targeting: 'EventTarget', amountQuery: 'AbilityAttackDefenseValue', sortOrderQuery: 'SpecificFighterModifySortOrder' },
      { action: 'UpdateLogAbility', cardQuery: 'EventTarget', xQuery: 'AbilityAttackDefenseValue' },
    ],
  };
}

/** Recover 实际添加到 Health 的值；输入是已读取的非空 Int32 属性。 */
export function getRecoverAmount({ health, maximum, requested }) {
  for (const value of [health, maximum, requested]) {
    if (!Number.isInteger(value) || value < -2147483648 || value > 2147483647) {
      throw new TypeError('生命值、最大生命值和恢复值必须是 Int32');
    }
  }
  return Math.min(requested, (maximum - health) | 0);
}

/** Recover.execute；战士和实际恢复值在第一个行动前读取并缓存。 */
export function* planRecover({ requested, challengeLog, suppressLogs, context, getTarget, isFighter, getHealth, getMaxHealth, analytics }) {
  const fighter = getTarget(context);
  if (!isFighter(fighter)) throw new Error('不能治疗非战士');
  const amount = getRecoverAmount({ health: getHealth(fighter), maximum: getMaxHealth(fighter), requested });
  yield { kind: 'addModifier', attribute: 'Health', amount, context };
  analytics({ event: 'Duel_Recover', target: fighter, amount, withDeckEmpty: false });
  if (!suppressLogs) yield { kind: 'log', name: challengeLog ? 'log.challenge.generic.heal' : 'log.recover', fighter, amount, challengeLog };
  yield { kind: 'playFx', name: 'Heal', target: fighter };
  yield { kind: 'playFx', name: 'CombatText', text: 'floating.recover', amount, tags: ['Stinger', 'Heal'], target: fighter };
}

/**
 * 两个已追踪的原始脚本各构造一个行动。
 * 返回原始目标短语和查询名称，延迟到实际构建行动时求值。
 */
export function describeKnownEffectScript(scriptType) {
  switch (scriptType) {
    case 'duel.canis.scripts.actions.CancelScript':
      return { trigger: { event: 'ImmediateCombatEffects', target: { all: ['IsSelf', 'OpposingCardHasAbilities'] }, outOfPlay: false },
        steps: [{ action: 'Cancel', targeting: 'OpposingCombatCard' }, { action: 'FireEvent', event: 'Cancelled', targeting: { all: 'PreviousTargets', where: 'IsCancelled' } }] };
    case 'duel.canis.scripts.actions.DrawSchemeScript':
      return { action: 'Draw', targeting: 'MyPlayer', amountQuery: 'AbilityDrawAmount' };
    case 'duel.canis.scripts.actions.ToggleSizeSchemeScript':
      return { action: 'ChangeSize', targeting: 'MatchingFighter', forceSizeBig: null };
    case 'duel.canis.scripts.actions.MoveHeroSchemeScript':
      return { action: 'MoveInitiation', targeting: 'ThisFighter' };
    case 'duel.canis.scripts.actions.MoveFighterSchemeScript':
      return { action: 'MoveInitiation', targeting: 'ThisFighter' };
    case 'duel.canis.scripts.actions.RecoverSchemeScript':
      return { action: 'Recover', targeting: 'MatchingHero', amountQuery: 'AbilityRecoverAmount' };
    case 'duel.canis.scripts.actions.GainActionSchemeScript':
      return { action: 'AddAction', targeting: 'MyPlayer', amountQuery: 'AbilityActionsAmount' };
    case 'duel.canis.scripts.actions.GainActionAfterScript':
      return { trigger: { event: 'AfterCombatEffects', target: 'IsSelf', outOfPlay: false },
        action: 'AddAction', targeting: 'MyPlayer', amountQuery: 'AbilityActionsAmount' };
    case 'duel.canis.scripts.actions.DrawAfterScript':
      return { trigger: { event: 'AfterCombatEffects', target: 'IsSelf', outOfPlay: false },
        action: 'Draw', targeting: 'MyPlayer', amountQuery: 'AbilityDrawAmount' };
    case 'duel.canis.scripts.actions.ToggleSizeAfterScript':
      return { trigger: { event: 'AfterCombatEffects', target: 'IsSelf', outOfPlay: false },
        action: 'ChangeSize', targeting: 'ThisFighter', forceSizeBig: null };
    case 'duel.canis.scripts.actions.RecoverAfterScript':
      return { trigger: { event: 'AfterCombatEffects', target: 'IsSelf', outOfPlay: false },
        action: 'Recover', targeting: 'ThisFighter', amountQuery: 'AbilityRecoverAmount' };
    default:
      throw new Error(`尚未恢复效果脚本: ${scriptType}`);
  }
}

/** CancelScript 的触发谓词：只读取对方战斗牌序列的第一张。 */
export function opposingCardHasAbilities(context, { getOpposingCombatCards, getAbilityIds }) {
  const iterator = getOpposingCombatCards(context)[Symbol.iterator]();
  let first;
  try { first = iterator.next(); } finally { iterator.return?.(); }
  const abilityIds = getAbilityIds(first.done ? null : first.value);
  return abilityIds !== null && abilityIds.length > 0;
}

/** 已追踪简单脚本的行动构造；目标选择器和数值查询由真实上下文提供。 */
export function buildKnownEffectAction(scriptType, { scriptContext, queryAmount, buildTargetPicker }) {
  const descriptor = describeKnownEffectScript(scriptType);
  if (!['Draw', 'Recover', 'AddAction', 'ChangeSize'].includes(descriptor.action)) throw new Error(`尚未恢复行动构造: ${descriptor.action}`);
  let action;
  if (descriptor.action === 'ChangeSize') {
    action = { kind: 'changeSize', forceSizeBig: null };
  } else {
    const amount = queryAmount(descriptor.amountQuery, scriptContext);
    if (!Number.isInteger(amount) || amount < -2147483648 || amount > 2147483647) throw new TypeError('能力行动数值必须是 Int32');
    if (descriptor.action === 'Draw') action = { kind: 'draw', amount, shufflePreDraw: false, suppressLog: false, challengeLog: false, drawnCards: [] };
    else if (descriptor.action === 'Recover') action = { kind: 'recover', amount, suppressLogs: false, challengeLog: false };
    else action = { kind: 'addAction', amount, challengeLog: false };
  }
  action.targetPicker = buildTargetPicker(descriptor.targeting, scriptContext);
  return { trigger: descriptor.trigger ?? null, action };
}
