/** DrawOpeningHand.execute（ELF 0x38f8aec）；行动必须按 yield 顺序完成。 */
export function* drawOpeningHand({ context, tryGetTargetPlayer, reportMissingPlayer, isPassAndPlay,
  getStartPlayerNumber, makePassToPlayerAction, getStartingDrawAmount, makeTargetedDraw }) {
  const target = tryGetTargetPlayer(context);
  let player = null;
  if (target.found) player = target.value;
  else reportMissingPlayer(context);
  if (isPassAndPlay() && getStartPlayerNumber(player) === 1) {
    yield makePassToPlayerAction(player, false);
  }
  const amount = getStartingDrawAmount(player, 5);
  yield makeTargetedDraw({ player, amount, shufflePreDraw: true, suppressLog: true });
}

/** SetupScript.StartingPlayerOrder：缺失 StartPlayerNumber 时使用 Int32 最大值。 */
export function startingPlayerOrder(player, getStartPlayerNumber) {
  if (player === null) throw new Error('开局排序的玩家为空');
  return getStartPlayerNumber(player) ?? 2147483647;
}
