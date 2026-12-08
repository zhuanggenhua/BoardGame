/**
 * BeginPlayerTurn.InitializeTurn 状态机的前七个产出（ELF VA 0x39cf664）。
 * 这是前缀而非完整回合初始化；调用方须继续执行原状态机的后续产出。
 * contextEntity 对应 ActionDecorators.WithContext 的 source 参数。
 */
export function* initializeTurnPrefix({ targetFound, contextEntity }) {
  if (typeof targetFound !== 'boolean') throw new TypeError('缺少目标查询结果');
  if (!targetFound) return;
  if (contextEntity === undefined) throw new TypeError('缺少目标玩家查询结果');
  yield { kind: 'removeAllAttributeMods', attribute: 'TotalActions', contextEntity };
  yield { kind: 'changeNullableIntAttribute', attribute: 'TotalActions', value: 2, contextEntity };
  yield { kind: 'changeNullableIntAttribute', attribute: 'ActionsTaken', value: 0, contextEntity };
  yield { kind: 'removeAllAttributeMods', attribute: 'ActionsTakenThisTurn', targetEntity: contextEntity };
  yield { kind: 'removeAllAttributeMods', attribute: 'SpacesMovedThisTurn', targetEntity: contextEntity };
  yield { kind: 'removeAllAttributeMods', attribute: 'UsedSecretPassageThisTurn', targetEntity: contextEntity };
  yield { kind: 'removeAllAttributeMods', attribute: 'SecretPassageFightersThisTurn', targetEntity: contextEntity };
}

/** BeginPlayerTurn.InitializeTurn；查询和产出保持延迟，以便前一行动生效后再继续。 */
export function* initializeTurn({ targetFound, contextEntity: player, getBasicPlayers, getActiveFighters, isEntity,
  getParent, isSpace, getId, isInvisibleMan, getChildren, isFogToken, getHero, getImage,
  usesTurnTimer, getTurnNumber }) {
  if (!targetFound) return;
  yield* initializeTurnPrefix({ targetFound, contextEntity: player });
  yield { kind: 'log', name: 'log.player.turn', player, style: 'Header' };
  for (const participant of getBasicPlayers()) {
    for (const fighter of getActiveFighters(participant)) {
      if (!isEntity(fighter)) continue;
      const space = getParent(fighter);
      if (space === null || !isSpace(space)) continue;
      yield { kind: 'changeAttribute', attribute: 'TurnStartSpace', value: getId(space), targetEntity: fighter };
      if (isInvisibleMan(fighter)) {
        let hasFog = false;
        for (const child of getChildren(space)) {
          if (isFogToken(child)) { hasFog = true; break; }
        }
        yield { kind: 'changeAttribute', attribute: 'EmergeFromMistActive', value: hasFog, targetEntity: fighter };
      }
    }
  }
  const hero = getHero(player);
  if (hero !== null && !isEntity(hero)) throw new TypeError('英雄不是实体');
  yield { kind: 'playFx', name: 'LocalTurn', players: [player], targetEntity: player,
    tags: ['Stinger'], image: getImage(player), gameText: 'stinger.yourturn' };
  yield { kind: 'addModifier', attribute: 'TurnNumber', amount: 1, targetEntity: player };
  if (usesTurnTimer()) yield { kind: 'resetPlayerTurnTime', targetEntity: player };
  if (getTurnNumber(player) === 1) yield { kind: 'playFx', name: 'GameStart', targetEntity: hero };
}

/** InitiateAction 从可空 ActionsTaken 计算行动序号（ELF VA 0x39dbce8）。 */
export function getNextActionNumber(actionsTaken) {
  if (actionsTaken === null) return 1;
  if (!Number.isInteger(actionsTaken) || actionsTaken < -2147483648 || actionsTaken > 2147483647) {
    throw new TypeError('ActionsTaken 必须是 Int32 或 null');
  }
  return (actionsTaken + 1) | 0;
}

/** AddAction.execute；日志和属性修改必须依次执行后才能恢复生成器。 */
export function* planAddAction({ amount, challengeLog, context, targetIsPlayer, getTarget, getHero, isPlayer, analytics }) {
  if (!Number.isInteger(amount) || amount < -2147483648 || amount > 2147483647) throw new TypeError('行动数必须是 Int32');
  if (!targetIsPlayer(context)) return;
  const name = !challengeLog ? 'log.gain.action' : amount < 0 ? 'log.challenge.generic.decreaseaction' : 'log.challenge.generic.increaseaction';
  const x = challengeLog && amount < 0 ? (-amount) | 0 : amount;
  const target = getTarget(context);
  yield challengeLog ? { kind: 'log', name, amount: x, fighter: getHero(target), challengeLog: true }
    : { kind: 'log', name, amount: x, player: target };
  yield { kind: 'addModifier', attribute: 'TotalActions', amount, inheritContext: true };
  const player = getTarget(context);
  if (player !== null && isPlayer(player)) analytics({ event: 'Duel_AddAction', player, withSource: true });
}
