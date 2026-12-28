// 展示只消费权威事件的公开历史值；不推进规则，也不生成玩家选择。
const timingSuffix = { immediately: '.combatimmediate', during: '.combatduring', after: '.combatafter' };

export function hasCombatEffect(card, timing) {
  const suffix = timingSuffix[timing];
  return Boolean(suffix && !card?.cancelled && Object.keys(card?.localization ?? {}).some(key => key.endsWith(suffix)));
}

export function combatEffectOrder(combat) {
  const effects = [];
  for (const timing of ['immediately', 'during', 'after']) for (const role of ['defender', 'attacker']) {
    if (hasCombatEffect(combat[role === 'attacker' ? 'attackCard' : 'defenseCard'], timing))
      effects.push({ timing, role, letter: String.fromCharCode(65 + effects.length) });
  }
  return effects;
}

export function combatPresentationDuration(event) {
  if (event.kind === 'combatEnter') return 1200;
  if (event.kind !== 'combat') return 333;
  if (event.timing === 'resolved') return 1600;
  if (event.role) return hasCombatEffect(event.combat?.[event.role === 'attacker' ? 'attackCard' : 'defenseCard'], event.timing) ? 1000 : 0;
  return event.timing === 'immediately' ? 900 : event.timing === 'clash' ? 700 : 450;
}

export function combatCardFaces(combat, viewerId, selectedDefense = null) {
  const revealed = Boolean(combat.defenseRevealed);
  return {
    attack: revealed || viewerId === combat.attackerPlayerId ? combat.attackCard : null,
    defense: revealed ? combat.defenseCard : viewerId === combat.defenderPlayerId ? selectedDefense ?? combat.defenseCard : null,
    defenseBack: !revealed && viewerId !== combat.defenderPlayerId && Boolean(combat.defenseCard),
  };
}

export function projectCombatPresentation(snapshot, event) {
  if (!event) return snapshot;
  const states = new Map((event.fighterStates ?? []).map(fighter => [fighter.id, fighter]));
  const players = new Map((event.playerStates ?? []).map(player => [player.id, player]));
  const historicalSpaces = new Map((event.fighterStates ?? []).filter(fighter => fighter.spaceIndex != null).map(fighter => [fighter.spaceIndex, fighter]));
  return {
    ...snapshot,
    gameOver: false,
    pendingSelection: null,
    logs: event.logSeq == null ? snapshot.logs : snapshot.logs.filter(log => log.seq <= event.logSeq),
    combat: event.combat ? { ...event.combat, combatTiming: event.timing ?? null, combatRole: event.role ?? null } : snapshot.combat,
    players: snapshot.players.map(player => ({ ...player, ...players.get(player.id),
      fighters: player.fighters.map(fighter => ({ ...fighter, ...states.get(fighter.id) })),
    })),
    spaces: snapshot.spaces.map(space => {
      const state = historicalSpaces.get(space.index);
      const owner = state && snapshot.players.find(player => player.fighters.some(fighter => fighter.id === state.id));
      const fighter = owner?.fighters.find(fighter => fighter.id === state.id);
      return { ...space, fighterId: state?.id ?? null, fighterArchId: fighter?.archId ?? null,
        fighterName: fighter?.name ?? null, fighterIsHero: fighter?.isHero ?? false, fighterOwnerId: owner?.id ?? null,
        fighterHealth: state?.health ?? null, fighterMaxHealth: fighter?.maxHealth ?? null, fighterStatus: state?.status ?? null };
    }),
  };
}
