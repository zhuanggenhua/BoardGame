// 保留击败节点直到碎裂与消散动画结束，并留出一帧以上的余量。
export const DEFEAT_PRESENTATION_MS = 1550;

// 本地教程切换操作方会重建棋盘。只续播连续命令间的命中，首次进入和回退不重放历史。
export function resumedImpacts(cursor, core, viewer, next) {
  if (!cursor || cursor.viewer !== viewer || cursor.seed !== core.seed ||
      cursor.boardId !== next.boardId || cursor.length >= core.commandHistory.length ||
      cursor.history !== JSON.stringify(core.commandHistory.slice(0, cursor.length))) return [];
  return presentationDelta(cursor, next).filter(event =>
    event.kind === 'damage' || event.kind === 'defeat' || event.kind === 'combatResolution' ||
    (event.kind === 'combat' && event.timing === 'clash'));
}

/** 从权威快照中提取可见变化；不推测未观察到的路径和战斗时机。 */
export function presentationDelta(previous, next) {
  if (!previous || !next || previous.boardId !== next.boardId) return [];
  if (Array.isArray(next.presentationEvents)) {
    const lastSeq = previous.presentationSeq ?? 0;
    return next.presentationEvents.filter(event => event.seq > lastSeq);
  }
  const changes = [];
  for (const player of next.players ?? []) {
    const before = previous.players?.find(item => item.id === player.id);
    if (!before) continue;
    if (player.deckCount < before.deckCount) changes.push({ kind: 'draw', playerId: player.id, count: before.deckCount - player.deckCount });
    if (player.discardCount > before.discardCount) changes.push({ kind: 'discard', playerId: player.id, count: player.discardCount - before.discardCount });
    const oldHand = new Set((before.hand ?? []).map(card => card.id));
    const newHand = new Set((player.hand ?? []).map(card => card.id));
    if ([...oldHand].some(id => !newHand.has(id) && (id === next.combat?.attackCardId || id === next.combat?.defenseCardId))) changes.push({ kind: 'play', playerId: player.id });
  }
  const beforeFighters = new Map((previous.spaces ?? []).filter(s => s.fighterId).map(s => [s.fighterId, s]));
  const afterFighters = new Map((next.spaces ?? []).filter(s => s.fighterId).map(s => [s.fighterId, s]));
  for (const [id, before] of beforeFighters) {
    const after = afterFighters.get(id);
    if (!after) { changes.push({ kind: 'defeat', fighterId: id, from: before.index }); continue; }
    if (before.index !== after.index) changes.push({ kind: 'move', fighterId: id, from: before.index, to: after.index });
    if (typeof before.fighterHealth === 'number' && typeof after.fighterHealth === 'number' && after.fighterHealth < before.fighterHealth)
      changes.push({ kind: 'damage', fighterId: id, amount: before.fighterHealth - after.fighterHealth });
  }
  if (next.combat && (!previous.combat || previous.combat.combatTiming !== next.combat.combatTiming || previous.combat.combatRole !== next.combat.combatRole))
    changes.push({ kind: 'combat', timing: next.combat.combatTiming, role: next.combat.combatRole });
  return changes;
}

/** 仅在运行状态消费队列；暂停不丢失已排队的变化。 */
export function createPresentationQueue(play, onSettled = () => {}) {
  const pending = [];
  let paused = false, running = false, disposed = false, current = null;
  const idleWaiters = [];
  function notifyIdle() {
    if (!running && !pending.length) idleWaiters.splice(0).forEach(resolve => resolve());
  }
  async function drain() {
    if (running || paused || disposed) return;
    running = true;
    try { while (!paused && !disposed && pending.length) { current = pending.shift(); const played = current; try { await play(current); } finally { current = null; onSettled(played); } } }
    finally { current = null; running = false; notifyIdle(); }
  }
  return {
    enqueue(items) { if (!disposed) { pending.push(...items); void drain(); } },
    drawsFor(playerId) { return [current, ...pending].filter(item => item?.kind === 'draw' && item.playerId === playerId); },
    hasCombatOrDefeat() { return [current, ...pending].some(item => item && (item.kind === 'combatEnter' || item.kind === 'combat' || item.kind === 'defeat' || item.kind === 'combatResolution')); },
    whenIdle() { return !running && !pending.length ? Promise.resolve() : new Promise(resolve => idleWaiters.push(resolve)); },
    setPaused(value) { paused = value; if (!paused) void drain(); },
    dispose() { disposed = true; pending.length = 0; notifyIdle(); },
  };
}
