import { initializeTutorial, initializeTutorialHints, tutorialEvent, pauseTutorial, acknowledgeTutorial, restrictTutorialSelection, validateTutorialChoice } from './tutorial.mjs';
import { initializeChallenge, challengeEvent, challengeIncomingDamage, challengeCombatBonus, challengeAllowsAttack, challengePassage, challengeCanEliminate, challengeSpaceMarkers } from './challenge-rules.mjs';
import {
  getCombatCardValue,
  getCombatDamage,
  isDefeatHealth,
  resolveCombatWinner,
} from '../combat.mjs';
import { planUnshuffledDraw } from '../draw.mjs';
import {
  checkAllExceptWatsonElimination,
  checkLastSidekickElimination,
  checkStandardElimination,
  checkTeamElimination,
  shouldEliminate,
} from '../elimination.mjs';
import { planSecretPassageMarks } from '../movement.mjs';
import { startingPlayerOrder } from '../opening.mjs';
import { shuffleList, shuffleWithLogs } from '../shuffle.mjs';
import { getAttr as _unusedGetAttr } from './queries.mjs';
import {
  addEntityIntMod,
  allActiveFighters,
  attackableTargetsForCard,
  fighterMustOpenDoor,
  fighterSpace,
  getAttr,
  getDoorLookupForMatch,
  getEffectiveIntAttr,
  getOwnerPlayer,
  heroStartingSpace,
  isAttack,
  isDefense,
  isFogToken,
  isHero,
  isInPlay,
  isPlayable,
  isSchemeCard,
  isSidekick,
  isToken,
  matchingFighters,
  movableSpacesAndPathsFor,
  moveEntity,
  playerActiveFighters,
  playerActivePile,
  playerDeck,
  playerDiscard,
  playerFighters,
  playerHand,
  playerHero,
  playerStagedFighters,
  playerStagingArea,
  removeModsById,
  setAttr,
  spaceTokens,
  sidekickStartingSpaces,
  spaceFighter,
  topDiscardCard,
} from './queries.mjs';
import { getDoorOnLine } from '../boards.mjs';
import { ENTITY_TYPES, ELIMINATION_CONDITIONS, VERIFIED_ENTITY_ABILITIES } from './game-data.mjs';
import { createSeededRng } from './rng.mjs';
import { createScriptRegistry } from './scripts.mjs';

function makeEntity(match, {
  id,
  entityName,
  archId = null,
  ownerId = null,
  parent = null,
  attributes = {},
  extra = {},
}) {
  const entity = {
    id,
    entityName,
    archId,
    ownerId,
    parent,
    children: [],
    attributes: { ...attributes },
    mods: [],
    cachedEffective: {},
    ...extra,
  };
  if (parent) parent.children.push(entity);
  match.entitiesById.set(id, entity);
  return entity;
}

/**
 * 创建完整可运行对局实例，构造实体树、棋盘图、卡组与英雄/随从，并进入 Setup 状态机。
 */
export function createMatch({
  gameData,
  challenge = null,
  tutorial = false,
  firstTimeHints = false,
  boardId = 'Marmoreal',
  players = [
    { id: 'p1', name: 'Player 1', deckId: 'KingArthurDeck' },
    { id: 'p2', name: 'Player 2', deckId: 'MedusaDeck' },
  ],
  seed = 1,
  scriptRegistry = null,
  autoPlaceFighters = false,
  autoConfirmManeuver = false,
  autoConfirmEndTurn = false,
} = {}) {
  if (!gameData) throw new TypeError('必须提供 gameData');
  const board = gameData.getBoard(boardId);
  if (!board) throw new Error(`未知棋盘: ${boardId}`);
  if (!Array.isArray(players) || players.length < 2) {
    throw new Error('至少需要 2 名玩家');
  }

  let nextUid = 1;
  const allocId = prefix => `${prefix}_${nextUid++}`;

  const match = {
    id: 'match_1',
    seed,
    rng: createSeededRng(seed),
    gameData,
    board,
    scriptRegistry: scriptRegistry ?? createScriptRegistry({ gameData }),
    autoPlaceFighters,
    autoConfirmManeuver,
    autoConfirmEndTurn,
    entitiesById: new Map(),
    players: [],
    playersById: new Map(),
    spacesByIndex: new Map(),
    linesByPair: new Map(),
    doors: [],
    abilities: [],
    root: null,
    box: null,
    battlefield: null,
    turnNumber: 0,
    currentPlayerIndex: 0,
    currentPlayerId: null,
    actionCounter: 0,
    currentAction: null,
    currentCombat: null,
    gameOver: false,
    winnerTeam: null,
    winnerPlayerIds: [],
    logs: [],
    events: [],
    presentationEvents: [],
    stats: {},
    undoSnapshot: null,
    pendingSelection: null,
    _pendingContinuations: new Map(),
    handReveal: null,
    knownHandsByViewer: new Map(),
    pendingBonusAttacks: [],
    _allocId: allocId,
    phase: 'Setup',
    setupQueue: [],
    turnQueue: [],
    effectQueue: [],
  };

  match.root = makeEntity(match, { id: 'match_root', entityName: 'Match' });
  match.box = makeEntity(match, { id: 'match_box', entityName: 'Box', parent: match.root });
  match.battlefield = makeEntity(match, {
    id: 'battlefield',
    entityName: 'Battlefield',
    parent: match.root,
    attributes: { EntityType: ENTITY_TYPES.Battlefield, BoardId: board.id },
  });

  for (const sp of board.spaces) {
    const spaceEntity = makeEntity(match, {
      id: `space_${sp.index}`,
      entityName: 'Space',
      parent: match.battlefield,
      attributes: {
        Index: sp.index,
        Zones: [...sp.zones],
        StartPlayerNumber: sp.startPlayerNumber,
      },
    });
    match.spacesByIndex.set(sp.index, spaceEntity);
  }

  const adjacency = new Map();
  for (const sp of board.spaces) adjacency.set(sp.index, []);
  for (const line of board.lines) {
    const pairKey = line.a <= line.b ? `${line.a}:${line.b}` : `${line.b}:${line.a}`;
    match.linesByPair.set(pairKey, line);
    const sA = match.spacesByIndex.get(line.a);
    const sB = match.spacesByIndex.get(line.b);
    if (sA && sB) {
      adjacency.get(line.a).push(sB);
      adjacency.get(line.b).push(sA);
    }
  }
  match.adjacencyByIndex = adjacency;

  for (const d of board.doors) {
    const doorEntity = makeEntity(match, {
      id: `door_${d.index}`,
      entityName: 'Door',
      parent: match.battlefield,
      attributes: {
        Index: d.index,
        Edges: d.edges.map(e => ({ a: e.a, b: e.b })),
        Open: d.open !== false,
        ExteriorRooms: [...(d.exteriorRooms ?? [])],
        InteriorRooms: [...(d.interiorRooms ?? [])],
      },
    });
    match.doors.push(doorEntity);
  }

  for (let idx = 0; idx < players.length; idx++) {
    const pCfg = players[idx];
    const deckDef = gameData.getDeck(pCfg.deckId);
    if (!deckDef) throw new Error(`未知卡组: ${pCfg.deckId}`);
    const roster = deckDef.roster;
    const playerId = pCfg.id ?? `p${idx + 1}`;
    const startNumber = pCfg.startPlayerNumber ?? (idx + 1);
    const player = makeEntity(match, {
      id: playerId,
      entityName: 'Player',
      ownerId: playerId,
      parent: match.root,
      attributes: {
        Name: pCfg.name ?? playerId,
        DeckID: deckDef.id,
        StartPlayerNumber: startNumber,
        Team: pCfg.team ?? startNumber,
        EliminationCondition: roster.eliminationCondition ?? ELIMINATION_CONDITIONS.Standard,
        StartingDrawAmount: roster.startingDrawAmount ?? 5,
        MaxHandSize: 7,
        Eliminated: false,
        CompletedSetup: false,
        ActionsTaken: 0,
        ActionsTakenThisTurn: 0,
        TotalActions: 2,
        CombatDamageDealtThisTurn: 0,
        WonCombatThisTurn: false,
        UsedSecretPassageThisTurn: false,
        SecretPassageFightersThisTurn: [],
      },
    });
    match.players.push(player);
    match.playersById.set(playerId, player);

    const hand = makeEntity(match, { id: `${playerId}_hand`, entityName: 'Hand', ownerId: playerId, parent: player });
    const deck = makeEntity(match, { id: `${playerId}_deck`, entityName: 'Deck', ownerId: playerId, parent: player });
    const discard = makeEntity(match, { id: `${playerId}_discard`, entityName: 'Discard', ownerId: playerId, parent: player });
    const staging = makeEntity(match, { id: `${playerId}_staging`, entityName: 'StagingArea', ownerId: playerId, parent: player });
    makeEntity(match, { id: `${playerId}_active`, entityName: 'ActivePile', ownerId: playerId, parent: player });
    makeEntity(match, { id: `${playerId}_exec`, entityName: 'ExecutePile', ownerId: playerId, parent: player });
    void hand;
    void discard;

    // 实例化英雄（位于 StagingArea，等待 Setup 落场）
    const fighterIds = [];
    for (const heroType of roster.heroes) {
      const def = gameData.getEntity(heroType);
      if (!def) throw new Error(`未知英雄定义: ${heroType}`);
      const hero = makeEntity(match, {
        id: allocId(`${playerId}_hero`),
        entityName: 'Hero',
        archId: def.originalType,
        ownerId: playerId,
        parent: staging,
        attributes: {
          ...def.attributes,
          MaxHealth: def.attributes.Health,
          MinHealth: 0,
          ShortName: def.originalType.split('.').pop(),
        },
      });
      fighterIds.push(hero.id);
      for (const abilityType of VERIFIED_ENTITY_ABILITIES[def.originalType] ?? []) {
        const ab = makeEntity(match, {
          id: allocId(`${playerId}_ability`),
          entityName: 'Ability',
          archId: abilityType,
          ownerId: playerId,
          parent: hero,
          attributes: { SourceFighterID: hero.id },
        });
        match.abilities.push(ab);
      }
    }

    // 实例化随从（位于 StagingArea）
    for (const sidekickType of roster.sidekicks) {
      const def = gameData.getEntity(sidekickType);
      if (!def) throw new Error(`未知随从定义: ${sidekickType}`);
      const sk = makeEntity(match, {
        id: allocId(`${playerId}_sk`),
        entityName: 'Sidekick',
        archId: def.originalType,
        ownerId: playerId,
        parent: staging,
        attributes: {
          ...def.attributes,
          MaxHealth: def.attributes.Health,
          MinHealth: 0,
          ShortName: def.originalType.split('.').pop(),
        },
      });
      fighterIds.push(sk.id);
      for (const abilityType of VERIFIED_ENTITY_ABILITIES[def.originalType] ?? []) {
        const ab = makeEntity(match, {
          id: allocId(`${playerId}_ability`),
          entityName: 'Ability',
          archId: abilityType,
          ownerId: playerId,
          parent: sk,
          attributes: { SourceFighterID: sk.id },
        });
        match.abilities.push(ab);
      }
    }
    setAttr(player, 'Fighters', fighterIds);

    // 按 deck.constructionOrder 实例化 30 张卡牌放入 Deck
    for (const cardId of deckDef.constructionOrder) {
      const cardDef = deckDef.cardsById.get(cardId);
      if (!cardDef) throw new Error(`卡组 ${deckDef.id} 缺少卡牌定义: ${cardId}`);
      const cov = gameData.effectCoverageByType.get(cardDef.original_type) ?? null;
      makeEntity(match, {
        id: allocId(`${playerId}_card`),
        entityName: cardDef.entityName,
        archId: cardDef.original_type,
        ownerId: playerId,
        parent: deck,
        attributes: {
          ...cardDef.attributes,
          CardId: cardDef.id,
          Fighter: cardDef.fighterArchetypeSourceType ?? null,
        },
        extra: {
          cardId: cardDef.id,
          localization: cardDef.localization ?? {},
          abilityScripts: cov?.scriptTypes ?? [],
        },
      });
    }
  }

  match.setupQueue = [...match.players]
    .sort((a, b) =>
      startingPlayerOrder(a, p => getAttr(p, 'StartPlayerNumber', null)) -
      startingPlayerOrder(b, p => getAttr(p, 'StartPlayerNumber', null)),
    )
    .map(p => ({ playerId: p.id, stage: 'OpeningDrawAndHero' }));

  initializeChallenge(match, challenge, {cloneSidekick(player) {
    const template=playerFighters(match,player).find(isSidekick);if(!template) throw new Error('挑战要求对手拥有随从');
    const copy=makeEntity(match,{id:allocId('challenge_sidekick'),entityName:template.entityName,archId:template.archId,ownerId:player.id,parent:playerStagingArea(player),attributes:{...template.attributes}});
    for(const ability of template.children){const ab=makeEntity(match,{id:allocId('challenge_ability'),entityName:ability.entityName,archId:ability.archId,ownerId:player.id,parent:copy,attributes:{...ability.attributes,SourceFighterID:copy.id}});match.abilities.push(ab);}
    return copy;
  }});
  if (tutorial) initializeTutorial(match, { shuffle: p => shufflePlayerDeck(match,p), draw: (player,amount) => executeInstruction(match,{kind:'draw',player,amount}) });
  else if (firstTimeHints) initializeTutorialHints(match);
  addLog(match, 'log.setup.superheader', {});
  match.currentCombat = null;
  return match;
}

export function enqueueFront(match, steps) {
  if (!Array.isArray(steps) || steps.length === 0) return;
  match.effectQueue.unshift(...steps);
}

export function addLog(match, key, data = {}) {
  const entry = {
    seq: match.logs.length + 1,
    turn: match.turnNumber,
    key,
    ...data,
  };
  match.logs.push(entry);
  return entry;
}

function recordPresentation(match, kind, data = {}) {
  const seq = (match.presentationEvents.at(-1)?.seq ?? 0) + 1;
  const c = match.currentCombat;
  const combat = c ? {
    combatId: c.combatId,
    attackerId: c.attackerId, defenderId: c.defenderId,
    attackerPlayerId: c.attackingPlayerId, defenderPlayerId: c.defendingPlayerId,
    attackerName: c.attacker?.attributes?.ShortName ?? null, defenderName: c.defender?.attributes?.ShortName ?? null,
    attackerArchId: c.attacker?.archId ?? null, defenderArchId: c.defender?.archId ?? null,
    attackCardId: c.attackCardId, defenseCardId: c.defenseCardId,
    attackCard: serializeCardSummary(c.attackCard), defenseCard: serializeCardSummary(c.defenseCard),
    defenseRevealed: match.phase !== 'CombatPreDefense' && match.phase !== 'CombatPreDefenseWait',
    ignoreAttackCard: Boolean(c.ignoreAttackCard), ignoreDefenseCard: Boolean(c.ignoreDefenseCard), ignoreDamage: Boolean(c.ignoreDamage || c.preventCombatDamage),
    attackValue: c.resolvedAttackValue ?? null, defenseValue: c.resolvedDefenseValue ?? null, winnerId: c.winnerId ?? null,
  } : undefined;
  const fighterStates = match.players.flatMap(player => playerFighters(match, player).map(fighter => ({
    id: fighter.id, health: getEffectiveIntAttr(fighter, 'Health', 0), defeated: getAttr(fighter, 'Defeated', false) === true,
    spaceIndex: fighterSpace(match, fighter)?.attributes.Index ?? null,
    inPlay: isInPlay(match, fighter), status: serializeFighterStatus(fighter),
  })));
  const playerStates = match.players.map(player => ({ id: player.id,
    handCount: playerHand(player)?.children.length ?? 0,
    deckCount: playerDeck(player)?.children.length ?? 0,
    discardCount: playerDiscard(player)?.children.length ?? 0,
  }));
  match.presentationEvents.push({ seq, kind, ...data, logSeq: match.logs.length, fighterStates, playerStates, ...(combat ? { combat } : {}) });
}

export function emitEvent(match, eventName, eventData = {}) {
  const evt = { seq: match.events.length + 1, event: eventName, ...eventData };
  match.events.push(evt);
  if (eventName === 'PostDamage') recordPresentation(match, 'damage', { fighterId: eventData.fighterId, amount: eventData.amount, sourceId: eventData.sourceId, spaceIndex: fighterSpace(match, match.entitiesById.get(eventData.fighterId))?.attributes.Index ?? null });
  else if (eventName === 'PostRecover') recordPresentation(match, 'recover', { fighterId: eventData.fighterId, amount: eventData.amount });
  else if (eventName === 'PostDefeat') recordPresentation(match, 'defeat', { fighterId: eventData.fighterId, spaceIndex: eventData.spaceIndex });
  else if (eventName === 'CombatDamageResolved') recordPresentation(match, 'combatResolution', { attackerId: eventData.attackerId, defenderId: eventData.targetId, amount: eventData.amount });
  else if (eventName === 'ImmediateCombatEffects') recordPresentation(match, 'combat', { timing: 'immediately' });
  else if (eventName === 'DuringCombatEffects') recordPresentation(match, 'combat', { timing: 'during' });
  else if (eventName === 'PreDamage' && eventData.isCombatDamage) recordPresentation(match, 'combat', { timing: 'clash', attackerId: eventData.attackerId, defenderId: eventData.targetId });
  else if (eventName === 'AfterCombatEffects') recordPresentation(match, 'combat', { timing: 'after' });
  else if (eventName === 'CombatCompleted') recordPresentation(match, 'combat', { timing: 'resolved' });
  else if (eventName === 'PostDiscard') recordPresentation(match, 'discard', { playerId: eventData.playerId, cardIds: eventData.cardIds });
  else if (eventName === 'PlayScheme') recordPresentation(match, 'play', { playerId: eventData.playerId, cardId: eventData.cardId });
  tutorialEvent(match, evt);
  challengeEvent(match, evt, { enqueue: steps => enqueueFront(match, steps) });
  match.eventObserver?.(evt, match);
  const triggered = match.scriptRegistry.collectEventTriggers(match, eventName, evt);
  if (triggered.length > 0) {
    enqueueFront(match, triggered);
  }
  return evt;
}

function moveMatchEntity(match, entity, destination, position = null) {
  const discardOwners = match.players.filter(player => {
    const discard = playerDiscard(player);
    return discard && (entity.parent === discard || destination === discard);
  });
  const previousTops = discardOwners.map(topDiscardCard);
  const oldHandOwner = match.players.find(player => playerHand(player) === entity.parent);
  const drawOwner = match.players.find(player => playerDeck(player) === entity.parent && playerHand(player) === destination);
  const playOwner = oldHandOwner && destination === playerActivePile(oldHandOwner) ? oldHandOwner : null;
  moveEntity(entity, destination, position);
  if (drawOwner) recordPresentation(match, 'draw', { playerId: drawOwner.id, cardId: entity.id });
  if (playOwner) recordPresentation(match, 'play', { playerId: playOwner.id, cardId: entity.id });
  if (oldHandOwner && destination !== playerHand(oldHandOwner)) {
    for (const knownHands of match.knownHandsByViewer.values()) {
      knownHands.get(oldHandOwner.id)?.delete(entity.id);
    }
  }
  for (const [index, player] of discardOwners.entries()) {
    if (topDiscardCard(player) !== previousTops[index]) {
      emitEvent(match, 'DiscardTopChanged', { playerId: player.id });
    }
  }
}

function clearAttributeMods(entity, attribute) {
  const previousMods = entity.mods ?? [];
  entity.mods = previousMods.filter(mod => mod.attribute !== attribute);
  if (entity.mods.length !== previousMods.length) {
    entity.modVersion = BigInt.asIntN(64, (entity.modVersion ?? 0n) + 1n);
    entity.cachedEffective = {};
  }
}

export function discardCardEntity(match, player, card, { position = null, suppressEvent = false } = {}) {
  if (!card || !player) return;
  // 原 Discard 先执行 Reset：仅移除攻防数值修正及锁定、取消属性。
  clearAttributeMods(card, 'AttackDefenseValue');
  delete card.attributes.ValueLocked;
  delete card.attributes.Cancelled;
  card.cachedEffective = {};
  const destinationId = getAttr(card, 'DiscardDestination', null);
  const destination = destinationId == null ? playerDiscard(player) : match.entitiesById.get(destinationId);
  if (!destination) throw new Error(`弃牌目标不存在: ${destinationId ?? player.id}`);
  moveMatchEntity(match, card, destination, position);
  if (!suppressEvent) {
    emitEvent(match, 'PostDiscard', { playerId: player.id, cardIds: [card.id] });
  }
}

function incrementReport(match, player, key, amount = 1) {
  if (!player) return;
  if (!match.stats[player.id]) match.stats[player.id] = {};
  match.stats[player.id][key] = (match.stats[player.id][key] ?? 0) + amount;
}

export function shufflePlayerDeck(match, player, suppressLog = true) {
  const deck = playerDeck(player);
  if (!deck) return;
  const gen = shuffleWithLogs(deck, suppressLog, {
    getOwner: e => getOwnerPlayer(match, e),
    makeShuffleLog: owner => ({ key: 'log.shuffle', playerId: owner.id }),
    shuffleEntity: target => ({ kind: 'shuffle', target }),
  });
  for (const act of gen) {
    if (act.kind === 'shuffle') {
      shuffleList(act.target.children, 0, (lo, hi) => lo + match.rng.nextInt(hi - lo));
    } else if (act.key) {
      addLog(match, act.key, { playerId: act.playerId });
    }
  }
}

/**
 * 构建 FreeMoveStep 等待状态；若所有指定战士都无合法位移且允许跳过，则直接触发完成回调。
 */
function presentFreeMoveStep(match, fm) {
  const player = match.playersById.get(fm.playerId);
  const movableFighters = [];
  for (const fid of fm.fighterIds) {
    if (fm.completedFighterIds.has(fid)) continue;
    const fighter = match.entitiesById.get(fid);
    if (!fighter || !isInPlay(match, fighter)) continue;
    const { spaces, shortestPaths } = movableSpacesAndPathsFor(match, fighter, {
      overrideRange: fm.range ?? null,
      ignoredFighters: fm.ignoredFighters ?? [],
      overrideMovesThroughEnemies: fm.throughEnemies ?? null,
      isManeuver: false,
    });
    if (spaces.length > 0) {
      movableFighters.push({ fighter, spaces, shortestPaths });
    }
  }
  if (movableFighters.length === 0) {
    if (typeof fm.onDone === 'function') {
      enqueueFront(match, fm.onDone(match, fm) || []);
    }
    match._activeFreeMove = null;
    return false;
  }
  const selId = `sel_${++match.actionCounter}`;
  fm._shortestPathsByFighter = new Map(movableFighters.map(item => [item.fighter.id, item.shortestPaths]));
  match._activeFreeMove = fm;
  match.pendingSelection = {
    id: selId,
    type: 'FreeMoveStep',
    playerId: player.id,
    promptKey: fm.promptKey ?? 'move',
    range: fm.range,
    canConfirm: !fm.mandatoryMove,
    movableFighters: movableFighters.map(item => ({
      fighterId: item.fighter.id,
      fighterName: item.fighter.archId.split('.').pop(),
      spaceIds: item.spaces.map(s => s.id),
      spaceIndices: item.spaces.map(s => s.attributes.Index),
      stepsBySpaceIndex: Object.fromEntries(item.spaces.map(space => [
        space.attributes.Index, item.shortestPaths.get(space.id).length - 1,
      ])),
    })),
  };
  return true;
}

/**
 * 执行通用 Effect/Action 指令流（Draw / Recover / Damage / Cancel / GainActions / Token / Choice / Target / Move等）。
 */
export function executeInstruction(match, instr) {
  if (!instr) return null;
  switch (instr.kind) {
    case 'fn': {
      const followUp = instr.run?.(match);
      if (Array.isArray(followUp) && followUp.length > 0) enqueueFront(match, followUp);
      return null;
    }
    case 'challengeLose': {
      setAttr(instr.player,'Eliminated',true); checkAllEliminations(match); return null;
    }
    case 'draw': {
      if ((instr.amount ?? 1) > playerDeck(instr.player).children.length) emitEvent(match, 'TutorialExhaustion', {playerId: instr.player.id});
      const player = instr.player;
      if (!player) return [];
      const deck = playerDeck(player);
      const hand = playerHand(player);
      const drawnCards = [];
      const gen = planUnshuffledDraw({
        amount: instr.amount ?? 1,
        player,
        deck,
        hand,
        suppressLog: instr.suppressLog ?? false,
        challengeLog: false,
        drawnCards,
        children: pile => pile?.children ?? [],
        isPlayable: card => isPlayable(card),
        activeFighters: p => playerActiveFighters(match, p),
        isEntity: e => Boolean(e && e.id),
        getHero: p => playerHero(match, p),
        incrementReport: (p, k, v) => incrementReport(match, p, k, v),
        clearUndo: () => {
          match.undoSnapshot = null;
        },
      });
      for (const act of gen) {
        if (act.kind === 'move') {
          moveMatchEntity(match, act.target, act.destination);
        } else if (act.kind === 'gameLog') {
          addLog(match, act.key, {
            playerId: act.player?.id ?? player.id,
            amount: act.amount,
            fighterIds: act.fighters?.map(f => f.id),
          });
        } else if (act.kind === 'damage') {
          for (const target of act.targets) {
            applyDamageToFighter(match, {
              target,
              amount: act.amount,
              isCombatDamage: act.isCombatDamage ?? false,
              source: instr.source ?? null,
              suppressLog: act.suppressLog ?? false,
            });
          }
        } else if (act.kind === 'fireEvent') {
          emitEvent(match, act.event, { playerId: player.id, cardIds: act.targets.map(c => c.id) });
        }
      }
      if (typeof instr.onDrawn === 'function') {
        enqueueFront(match, instr.onDrawn(drawnCards, match) || []);
      }
      return drawnCards;
    }
    case 'recover': {
      const target = instr.target;
      if (!target || !isInPlay(match, target)) return 0;
      const curHp = getEffectiveIntAttr(target, 'Health', 0);
      const maxHp = getEffectiveIntAttr(target, 'MaxHealth', curHp);
      const healed = Math.max(0, Math.min(instr.amount ?? 0, maxHp - curHp));
      setAttr(target, 'Health', curHp + healed);
      addLog(match, 'log.recover', { fighterId: target.id, amount: healed });
      emitEvent(match, 'PostRecover', { fighterId: target.id, amount: healed });
      return healed;
    }
    case 'damage': {
      for (const target of instr.targets ?? []) {
        applyDamageToFighter(match, {
          target,
          amount: instr.amount ?? 0,
          isCombatDamage: Boolean(instr.isCombatDamage),
          source: instr.source ?? null,
          suppressLog: Boolean(instr.suppressLog),
        });
      }
      return null;
    }
    case 'cancelCard': {
      const target = instr.target;
      if (!target) return false;
      if (getAttr(target, 'Uncancellable', false) === true) {
        addLog(match, 'log.combat.cancel.immune', { cardId: target.id });
        return false;
      }
      setAttr(target, 'Cancelled', true);
      addLog(match, 'log.cancel', { cardId: target.id });
      emitEvent(match, 'Cancelled', { cardId: target.id, sourceId: instr.source?.id ?? null });
      emitEvent(match, 'PostCancel', { cardId: target.id });
      return true;
    }
    case 'addActions': {
      const player = instr.player;
      if (!player) return null;
      const cur = getEffectiveIntAttr(player, 'TotalActions', 2);
      setAttr(player, 'TotalActions', cur + (instr.amount ?? 1));
      addLog(match, 'log.gain_action', { playerId: player.id, amount: instr.amount ?? 1 });
      return null;
    }
    case 'addMod': {
      if (!instr.target) return null;
      addEntityIntMod(instr.target, {
        modID: instr.modID ?? `mod_${++match.actionCounter}`,
        attribute: instr.attribute,
        op: instr.op ?? 'add',
        value: instr.value,
        sortOrder: instr.sortOrder ?? 0,
        source: instr.source ?? null,
      });
      return null;
    }
    case 'removeMod': {
      if (instr.modID) removeModsById(match, instr.modID);
      return null;
    }
    case 'setAttr': {
      if (instr.target) setAttr(instr.target, instr.attribute, instr.value);
      return null;
    }
    case 'changeRage': {
      const fighter = instr.fighter;
      if (!fighter) return 0;
      const cur = getEffectiveIntAttr(fighter, 'RageAmount', 0);
      const next = Math.min(3, Math.max(0, cur + (instr.delta ?? 0)));
      setAttr(fighter, 'RageAmount', next);
      addLog(match, 'log.rage', { fighterId: fighter.id, amount: next, delta: next - cur });
      return next;
    }
    case 'changeSize': {
      const fighter = instr.fighter;
      if (!fighter) return null;
      setAttr(fighter, 'Big', Boolean(instr.big));
      addLog(match, 'log.state.toggle', { fighterId: fighter.id, size: instr.big ? 'Big' : 'Small' });
      emitEvent(match, 'PostChangeSize', { fighterId: fighter.id, big: Boolean(instr.big) });
      return null;
    }
    case 'changeStance': {
      const fighter = instr.fighter;
      if (!fighter) return null;
      const cur = getAttr(fighter, 'Butterfly', true);
      const next = instr.stance === 'toggle' ? !cur : Boolean(instr.butterfly);
      setAttr(fighter, 'Butterfly', next);
      addLog(match, 'log.stance', { fighterId: fighter.id, stance: next ? 'Butterfly' : 'Bee' });
      return null;
    }
    case 'become': {
      const fighter = instr.fighter;
      const newArchId = instr.archetype;
      if (!fighter || !newArchId) return null;
      const def = match.gameData.getEntity(newArchId);
      if (!def) throw new Error(`未知变身形态: ${newArchId}`);
      fighter.archId = def.originalType;
      setAttr(fighter, 'ShortName', def.originalType.split('.').pop());
      if (typeof def.attributes.Move === 'number') setAttr(fighter, 'Move', def.attributes.Move);
      if (def.attributes.AttackType !== undefined) setAttr(fighter, 'AttackType', def.attributes.AttackType);
      addLog(match, 'log.become', { fighterId: fighter.id, archetype: def.originalType });
      emitEvent(match, 'PostBecome', { fighterId: fighter.id, playerId: fighter.ownerId, archetype: def.originalType });
      return null;
    }
    case 'placeToken': {
      const space = instr.space;
      if (!space) return null;
      const tok = makeEntity(match, {
        id: match._allocId(`${instr.ownerId ?? 'token'}_tok`),
        entityName: 'Token',
        archId: instr.archetype,
        ownerId: instr.ownerId ?? null,
        parent: space,
        attributes: {
          EntityType: ENTITY_TYPES.Token,
          ShortName: (instr.archetype ?? 'Token').split('.').pop(),
        },
      });
      addLog(match, 'log.token.place', { tokenId: tok.id, archetype: tok.archId, spaceIndex: space.attributes.Index });
      return tok;
    }
    case 'moveToken': {
      const { token, space } = instr;
      if (!token || !space) return null;
      moveEntity(token, space);
      addLog(match, 'log.move.fog', { tokenId: token.id, spaceIndex: space.attributes.Index });
      emitEvent(match, 'PostMoveToken', { tokenId: token.id, spaceIndex: space.attributes.Index });
      return token;
    }
    case 'moveFighterDirect': {
      const { fighter, space } = instr;
      if (!fighter || !space || (instr.checkCanLeave && getAttr(fighter, 'CannotLeave', false) === true)) return null;
      moveEntity(fighter, space);
      addLog(match, 'log.place', { playerId: fighter.ownerId, fighterId: fighter.id, spaceIndex: space.attributes.Index });
      emitEvent(match, 'PostMoveFighter', { playerId: fighter.ownerId, fighterId: fighter.id, to: space.attributes.Index });
      return null;
    }
    case 'swapFighters': {
      const { fighterA, fighterB } = instr;
      if (!fighterA || !fighterB) return null;
      const spA = fighterA.parent;
      const spB = fighterB.parent;
      if (!spA || !spB || spA === spB) return null;
      moveEntity(fighterA, match.battlefield);
      moveEntity(fighterB, spA);
      moveEntity(fighterA, spB);
      addLog(match, 'log.swap', { fighterA: fighterA.id, fighterB: fighterB.id });
      return null;
    }
    case 'discardCard': {
      discardCardEntity(match, instr.player, instr.card, {
        position: instr.position ?? null,
        suppressEvent: Boolean(instr.suppressEvent),
      });
      return null;
    }
    case 'returnToHand': {
      if (!instr.player || !instr.card) return null;
      const hand = playerHand(instr.player);
      instr.card.mods = [];
      instr.card.cachedEffective = {};
      setAttr(instr.card, 'ValueLocked', null);
      setAttr(instr.card, 'LockedCombatValue', null);
      setAttr(instr.card, 'Cancelled', null);
      if (hand) moveMatchEntity(match, instr.card, hand);
      addLog(match, 'log.return_to_hand', { playerId: instr.player.id, cardId: instr.card.id });
      return null;
    }
    case 'resurrectFighter': {
      const { fighter, space, health = 2 } = instr;
      if (!fighter || !space) return null;
      setAttr(fighter, 'Defeated', false);
      setAttr(fighter, 'Health', Math.min(health, getEffectiveIntAttr(fighter, 'MaxHealth', health)));
      moveEntity(fighter, space);
      addLog(match, 'log.resurrect', { fighterId: fighter.id, spaceIndex: space.attributes.Index, health });
      emitEvent(match, 'PostResurrect', { fighterId: fighter.id, spaceIndex: space.attributes.Index });
      return null;
    }
    case 'modifyCombatValue': {
      const { card, amount, op = 'add', sortOrder = 0, modID } = instr;
      if (!card) return null;
      if (getAttr(card, 'ValueLocked', false) === true) {
        addLog(match, 'log.combat.value.locked', { cardId: card.id });
        return null;
      }
      addEntityIntMod(card, {
        modID: modID ?? `cval_${++match.actionCounter}`,
        attribute: 'AttackDefenseValue',
        op,
        value: amount,
        sortOrder,
        source: instr.source ?? null,
      });
      addLog(match, 'log.combat.value.mod', { cardId: card.id, op, amount });
      return null;
    }
    case 'ignoreCard': {
      const { target, combat } = instr;
      const c = combat ?? match.currentCombat;
      if (!c || !target) return null;
      if (target === c.attackCard) c.ignoreAttackCard = true;
      else if (target === c.defenseCard) c.ignoreDefenseCard = true;
      addLog(match, 'log.combat.ignore', { cardId: target.id });
      return null;
    }
    case 'ignoreCombatDamage': {
      const c = instr.combat ?? match.currentCombat;
      if (!c) return null;
      c.ignoreDamage = true;
      addLog(match, 'log.combat.ignore_damage', { defenderId: c.defenderId });
      return null;
    }
    case 'lockCombatValue': {
      const { card, amount = 0 } = instr;
      if (!card) return null;
      setAttr(card, 'ValueLocked', true);
      setAttr(card, 'LockedCombatValue', amount);
      addLog(match, 'log.combat.value.lock', { cardId: card.id, amount });
      return null;
    }
    case 'defeatFighter': {
      const target = instr.target;
      if (!target || !isInPlay(match, target)) return 0;
      const curHp = getEffectiveIntAttr(target, 'Health', 0);
      if (curHp <= 0) return 0;
      return applyDamageToFighter(match, {
        target,
        amount: curHp,
        isCombatDamage: false,
        source: instr.source ?? null,
      });
    }
    case 'clearUndo': {
      match.undoSnapshot = null;
      return null;
    }
    case 'revealCards':
    case 'revealHand':
    case 'revealAndSelect': {
      const { player, targetPlayer } = instr;
      if (!player || !targetPlayer) return null;
      const cards = [...(instr.cards ?? playerHand(targetPlayer)?.children ?? [])];
      if (cards.length === 0) return null;
      const reveal = {
        viewerPlayerId: player.id,
        targetPlayerId: targetPlayer.id,
        cards,
        public: instr.kind === 'revealCards',
      };
      addLog(match, 'log.peek', {
        playerId: player.id,
        targetPlayerId: targetPlayer.id,
        count: cards.length,
      });
      match.handReveal = reveal;
      const close = { kind: 'unreveal', reveal };
      if (instr.kind === 'revealCards') {
        if (instr.destination) {
          for (const card of cards) moveMatchEntity(match, card, instr.destination);
        }
        enqueueFront(match, [...instr.then, { ...close, remember: false }]);
        return null;
      }
      if (instr.kind === 'revealAndSelect') {
        return executeInstruction(match, {
          kind: 'selectEntities',
          playerId: player.id,
          targetKind: 'card',
          promptKey: instr.promptKey,
          min: instr.min ?? 1,
          max: instr.max ?? 1,
          options: instr.options,
          onEmpty: () => [close, ...(instr.onEmpty?.() ?? [])],
          onSkip: () => [close],
          onSelect: (ids, current) => [
            // 先隐藏展示，再执行选牌动作，最后记录仍在手中的已展示牌。
            { ...close, remember: false },
            ...(instr.rememberBeforeSelection ? [close] : []),
            ...(instr.onSelect?.(ids, current) ?? []),
            ...(instr.rememberBeforeSelection ? [] : [close]),
          ],
        });
      }
      return executeInstruction(match, {
        kind: 'choicePrompt',
        playerId: player.id,
        promptKey: instr.promptKey ?? 'PromptBuilders.RevealHand',
        options: [{ id: 'confirm', label: '确认并关闭手牌展示', then: [close] }],
      });
    }
    case 'unreveal': {
      const { reveal } = instr;
      if (match.handReveal === reveal) match.handReveal = null;
      if (instr.remember === false) return null;
      const hand = playerHand(match.playersById.get(reveal.targetPlayerId));
      if (!hand) return null;
      let knownHands = match.knownHandsByViewer.get(reveal.viewerPlayerId);
      if (!knownHands) {
        knownHands = new Map();
        match.knownHandsByViewer.set(reveal.viewerPlayerId, knownHands);
      }
      const known = knownHands.get(reveal.targetPlayerId) ?? new Set();
      for (const card of reveal.cards) {
        if (card.parent === hand) known.add(card.id);
      }
      knownHands.set(reveal.targetPlayerId, known);
      return null;
    }
    case 'putInDeck': {
      const { player, card, position = 'bottom', clearKnownHand = false } = instr;
      if (!player || !card) return null;
      const deck = playerDeck(player);
      if (!deck) return null;
      if (clearKnownHand) {
        for (const knownHands of match.knownHandsByViewer.values()) knownHands.delete(player.id);
      }
      card.mods = [];
      card.cachedEffective = {};
      setAttr(card, 'ValueLocked', null);
      setAttr(card, 'LockedCombatValue', null);
      setAttr(card, 'Cancelled', null);
      if (position === 'top') {
        moveMatchEntity(match, card, deck, 0);
      } else if (position === 'shuffle') {
        const idx = match.randomInt ? match.randomInt(0, deck.children.length + 1) : Math.floor(Math.random() * (deck.children.length + 1));
        moveMatchEntity(match, card, deck, idx);
      } else {
        moveMatchEntity(match, card, deck);
      }
      addLog(match, `log.deck.${position}`, { playerId: player.id, cardId: card.id });
      return null;
    }
    case 'endTurn': {
      const player = instr.player ?? getPlayerByCurrentIndex(match);
      if (match.phase === 'SchemeResolve' && match.currentScheme?.player === player) {
        // 先完成计策的弃牌和弃牌触发效果，再结束回合。
        match.currentScheme.endTurnAfter = true;
        return null;
      }
      match.effectQueue.length = 0;
      if (player) {
        const handCount = playerHand(player)?.children.length ?? 0;
        if (handCount > 7) {
          const extras = handCount - 7;
          match.pendingSelection = {
            id: `sel_${++match.actionCounter}`,
            type: 'DiscardExtras',
            playerId: player.id,
            requiredCount: extras,
            options: (playerHand(player)?.children ?? []).map(c => ({ cardId: c.id, cardName: c.cardId })),
          };
          return null;
        }
        finishPlayerTurn(match);
      }
      return null;
    }
    case 'replaceAttackCard': {
      const c = instr.combat ?? match.currentCombat;
      if (!c) return null;
      const atkPlayer = c.attackingPlayer;
      const atkHand = playerHand(atkPlayer);
      const oldCard = c.attackCard;
      for (const ac of [...(playerActivePile(atkPlayer)?.children ?? [])]) {
        if (ac === oldCard) {
          executeInstruction(match, { kind: 'returnToHand', player: atkPlayer, card: ac });
        } else if (getAttr(ac, 'StagedBoost', false) !== true) {
          discardCardEntity(match, atkPlayer, ac);
        }
      }
      const handCards = atkHand?.children ?? [];
      const validAttackCards = handCards.filter(
        card => isPlayable(card) && isAttack(card) && matchingFighters(match, card).includes(c.attacker),
      );
      const clearAttack = () => {
        c.attackCard = null;
        c.attackCardId = null;
        c.ignoreAttackCard = true;
        return [];
      };
      if (!handCards.length) return clearAttack();
      return executeInstruction(match, {
        kind: 'revealAndSelect',
        player: c.defendingPlayer,
        targetPlayer: atkPlayer,
        promptKey: 'PromptBuilders.DoMyBidding',
        rememberBeforeSelection: true,
        onEmpty: clearAttack,
        options: validAttackCards.map(card => ({
          id: card.id,
          label: card.cardId,
          value: getAttr(card, 'AttackDefenseValue', 0),
        })),
        onSelect: ([chosenId]) => [{ kind: 'newAttack', combat: c, oldCard, card: match.entitiesById.get(chosenId) }],
      });
    }
    case 'newAttack': {
      const { combat, oldCard, card } = instr;
      if (!card) return null;
      const player = combat.attackingPlayer;
      moveMatchEntity(match, card, playerActivePile(player));
      combat.attackCard = card;
      combat.attackCardId = card.id;
      combat.ignoreAttackCard = false;
      addLog(match, 'log.combat.replace_attack', {
        playerId: combat.defendingPlayerId, oldCardId: oldCard?.id ?? null, newCardId: card.id,
      });
      const eventData = { attackerId: combat.attackerId, defenderId: combat.defenderId, attackCardId: card.id };
      enqueueFront(match, [{ kind: 'fn', run: current => {
        const amount = getEffectiveIntAttr(player, 'TurnBonusAttackDefenseValue', 0);
        return [
          ...(amount > 0 ? [{ kind: 'modifyCombatValue', card, amount, op: 'add', sortOrder: 1000, source: player }] : []),
          { kind: 'fn', run: next => { emitEvent(next, 'PostAttack', eventData); } },
        ];
      } }]);
      emitEvent(match, 'Attack', eventData);
      return null;
    }
    case 'stageBoost': {
      const { player, card, fighter } = instr;
      if (!player || !card) return null;
      const activePile = playerActivePile(player);
      if (activePile) moveMatchEntity(match, card, activePile);
      setAttr(card, 'StagedBoost', true);
      setAttr(card, 'StagedBoostSource', fighter?.id ?? null);
      addLog(match, 'log.attack.boost.stage', { playerId: player.id, cardId: card.id });
      return null;
    }
    case 'boostCombatCard': {
      const { boostCard, targetCard, discardSource = true, player } = instr;
      if (!boostCard || !targetCard) return null;
      const bv = getAttr(boostCard, 'BoostValue', 0) ?? 0;
      addEntityIntMod(targetCard, {
        modID: `cboost_${++match.actionCounter}`,
        attribute: 'AttackDefenseValue',
        op: 'add',
        value: bv,
        sortOrder: 0,
        source: boostCard.id,
      });
      if (discardSource && player) {
        discardCardEntity(match, player, boostCard);
      }
      addLog(match, 'log.attack.boost', { targetCardId: targetCard.id, boostCardId: boostCard.id, amount: bv });
      emitEvent(match, 'PostBoostAttack', { cardId: boostCard.id, targetCardId: targetCard.id, amount: bv });
      return null;
    }
    case 'choicePrompt': {
      const selId = `sel_${++match.actionCounter}`;
      const options = instr.options ?? [];
      match._pendingContinuations.set(selId, ({ optionId, cancelled }) => {
        if (cancelled) return typeof instr.onCancel === 'function' ? instr.onCancel(match) : [];
        const picked = options.find(o => o.id === optionId);
        if (!picked) throw new Error(`非法选项 ID: ${optionId}`);
        if (typeof picked.onSelect === 'function') return picked.onSelect(match) || [];
        return picked.then ?? [];
      });
      match.pendingSelection = {
        id: selId,
        type: 'ChoicePrompt',
        playerId: instr.playerId,
        promptKey: instr.promptKey ?? 'choice',
        canCancel: Boolean(instr.canCancel),
        options: options.map(o => ({ id: o.id, label: o.label ?? o.id, metadata: o.metadata ?? null })),
      };
      return null;
    }
    case 'selectEntities': {
      const options = instr.options ?? [];
      const min = instr.min ?? 1;
      const max = instr.max ?? 1;
      const canSkip = instr.canSkip ?? (min === 0);
      if (options.length === 0) {
        if (typeof instr.onEmpty === 'function') enqueueFront(match, instr.onEmpty(match) || []);
        return null;
      }
      if (options.length < min) {
        if (typeof instr.onEmpty === 'function') enqueueFront(match, instr.onEmpty(match) || []);
        return null;
      }
      const selId = `sel_${++match.actionCounter}`;
      match._pendingContinuations.set(selId, ({ selectedIds = [], skip = false }) => {
        if (skip && canSkip) {
          return typeof instr.onSkip === 'function' ? (instr.onSkip(match) || []) : [];
        }
        return typeof instr.onSelect === 'function' ? (instr.onSelect(selectedIds, match) || []) : [];
      });
      match.pendingSelection = {
        id: selId,
        type: 'SelectEntities',
        playerId: instr.playerId,
        targetKind: instr.targetKind ?? 'entity',
        promptKey: instr.promptKey ?? 'select',
        min,
        max,
        canSkip,
        options,
      };
      return null;
    }
    case 'freeMove': {
      presentFreeMoveStep(match, {
        playerId: instr.playerId,
        fighterIds: instr.fighterIds ?? [],
        completedFighterIds: new Set(),
        range: instr.range ?? null,
        ignoredFighters: instr.ignoredFighters ?? [],
        throughEnemies: instr.throughEnemies ?? null,
        mandatoryMove: Boolean(instr.mandatoryMove),
        promptKey: instr.promptKey ?? 'move',
        onDone: instr.onDone ?? null,
      });
      return null;
    }
    case 'reorderCards': {
      const cards = instr.cards ?? [];
      if (cards.length <= 1) {
        if (typeof instr.onDone === 'function') enqueueFront(match, instr.onDone(cards.map(c => c.id), match) || []);
        return null;
      }
      const selId = `sel_${++match.actionCounter}`;
      match._pendingContinuations.set(selId, ({ cardIds }) => {
        if (instr.deck) {
          // 按提交顺序放回牌堆顶部 (0..n-1)
          for (let i = cardIds.length - 1; i >= 0; i--) {
            moveEntity(match.entitiesById.get(cardIds[i]), instr.deck, 0);
          }
        }
        return typeof instr.onDone === 'function' ? (instr.onDone(cardIds, match) || []) : [];
      });
      match.pendingSelection = {
        id: selId,
        type: 'ReorderCards',
        playerId: instr.playerId,
        promptKey: instr.promptKey ?? 'reorder',
        cards: cards.map(c => ({ cardId: c.id, cardName: c.cardId })),
      };
      return null;
    }
    case 'pushBonusAttack': {
      match.pendingBonusAttacks.push(instr.attackSpec);
      return null;
    }
    default:
      return null;
  }
}

export function applyDamageToFighter(match, {
  target,
  amount,
  isCombatDamage = false,
  source = null,
  suppressLog = false,
}) {
  if (!target || !isInPlay(match, target)) return 0;
  const health = getEffectiveIntAttr(target, 'Health', 0);
  const incoming = Math.max(0, challengeIncomingDamage(match, target, source, amount, isCombatDamage) | 0);
  const minHealth = getAttr(target, 'MinHealth', 0);
  const applied = Math.min(incoming, Math.max(0, health - (minHealth ?? 0)));
  const newHealth = health - applied;
  setAttr(target, 'Health', newHealth);
  if (isCombatDamage && source) {
    const srcOwner = getOwnerPlayer(match, source);
    if (srcOwner) {
      setAttr(
        srcOwner,
        'CombatDamageDealtThisTurn',
        getEffectiveIntAttr(srcOwner, 'CombatDamageDealtThisTurn', 0) + applied,
      );
    }
  }
  if (!suppressLog && applied > 0) {
    addLog(match, 'log.damage', {
      fighterId: target.id,
      amount: applied,
      isCombatDamage,
    });
  }
  if (applied > 0) {
    emitEvent(match, 'PostDamage', {
      sourceId: source?.id ?? null,
      fighterId: target.id,
      amount: applied,
      isCombatDamage,
    });
  }
  if (isDefeatHealth(newHealth)) {
    defeatFighter(match, target, { attacker: source });
  }
  return applied;
}

export function defeatFighter(match, fighter, { attacker = null } = {}) {
  if (!fighter || !isInPlay(match, fighter)) return;
  const owner = getOwnerPlayer(match, fighter);
  const attackerOwner = attacker ? getOwnerPlayer(match, attacker) : null;
  if (attackerOwner && owner && attackerOwner.id !== owner.id) incrementReport(match, attackerOwner, isHero(fighter) ? 'heroesDefeated' : 'sidekicksDefeated');
  const defeatedSpaceIndex = fighterSpace(match,fighter)?.attributes.Index;
  match.visualDefeatObserver?.({ fighterId: fighter.id, isHero: isHero(fighter) }, match);
  moveEntity(fighter, match.box);
  // 原 Defeat 在移动到 Box 后执行 FighterCleanup，移除不能离开状态。
  delete fighter.attributes.CannotLeave;
  fighter.cachedEffective = {};
  setAttr(fighter, 'Defeated', true);
  if (isHero(fighter)) setAttr(owner, 'HeroDead', true);
  addLog(match, 'log.defeat', { fighterId: fighter.id, playerId: owner?.id });
  emitEvent(match, 'DefeatFighter', { fighterId: fighter.id, ownerId: owner?.id, attackerId: attacker?.id ?? null });
  emitEvent(match, 'PostDefeat', { spaceIndex: defeatedSpaceIndex, fighterId: fighter.id, ownerId: owner?.id, attackerId: attacker?.id ?? null });
  checkAllEliminations(match, owner);
}

export function checkAllEliminations(match, playerToCheck = null) {
  let anyChanged = false;
  // 原 Defeat 将战士所属玩家传给 MakeEliminateAction，后者只检查该玩家的队伍。
  const candidates = playerToCheck
    ? match.players.filter(p => getAttr(p, 'Team', null) === getAttr(playerToCheck, 'Team', null))
    : match.players;
  for (const player of candidates) {
    if (getAttr(player, 'Eliminated', false) === true) continue;
    const condition = getAttr(player, 'EliminationCondition', ELIMINATION_CONDITIONS.Standard);
    const elimQueries = {
      getHero: p => playerHero(match, p),
      isInPlay: f => isInPlay(match, f),
      getActiveFighters: p => playerActiveFighters(match, p),
      isEmpty: list => list.length === 0,
      getTeamPlayers: p => match.players.filter(m => getAttr(m, 'Team', null) === getAttr(p, 'Team', null)),
      isHeroDead: p => getAttr(p, 'HeroDead', false) === true,
      isHero: f => isHero(f),
      isWatson: f => f.archId === 'duel.canis.data.Heroes.SherlockHolmes.DrWatson',
    };
    const eliminate = shouldEliminate(condition, player, {
      standard: p => checkStandardElimination(p, elimQueries),
      team: p => checkTeamElimination(p, elimQueries),
      allExceptWatson: p => checkAllExceptWatsonElimination(p, elimQueries),
      lastSidekick: p => checkLastSidekickElimination(p, elimQueries),
    });
    if (eliminate && challengeCanEliminate(match,player)) {
      setAttr(player, 'Eliminated', true);
      anyChanged = true;
      addLog(match, 'log.eliminate', { playerId: player.id });
      emitEvent(match, 'PlayerEliminated', { playerId: player.id });
    }
  }
  const alivePlayers = match.players.filter(p => getAttr(p, 'Eliminated', false) !== true);
  const aliveTeams = new Set(alivePlayers.map(p => getAttr(p, 'Team', p.id)));
  if (aliveTeams.size <= 1) {
    match.gameOver = true;
    match.handReveal = null;
    match.phase = 'GameOver';
    match.winnerTeam = [...aliveTeams][0] ?? null;
    match.winnerPlayerIds = alivePlayers.map(p => p.id);
    addLog(match, 'log.gameover', { winnerPlayerIds: match.winnerPlayerIds });
  }
  return anyChanged;
}

function drainEffectQueue(match) {
  // 最后一队淘汰立即结束网页对局。冻结剩余效果及阶段，避免终局后抽牌或改写牌堆。
  while (match.effectQueue.length > 0 && !match.gameOver && !match.pendingSelection) {
    const instr = match.effectQueue.shift();
    executeInstruction(match, instr);
  }
}

function getPlayerByCurrentIndex(match) {
  return match.players[match.currentPlayerIndex] ?? null;
}

function startNextPlayerTurn(match) {
  if (match.gameOver) return;
  match.turnNumber += 1;
  const player = getPlayerByCurrentIndex(match);
  match.currentPlayerId = player.id;
  setAttr(player, 'ActionsTaken', 0);
  setAttr(player, 'ActionsTakenThisTurn', 0);
  setAttr(player, 'TotalActions', 2);
  setAttr(player, 'CombatDamageDealtThisTurn', 0);
  setAttr(player, 'WonCombatThisTurn', false);
  setAttr(player, 'UsedSecretPassageThisTurn', false);
  setAttr(player, 'SecretPassageFightersThisTurn', []);
  clearAttributeMods(player, 'TurnBonusAttackDefenseValue');
  setAttr(player, 'TurnBonusAttackDefenseValue', 0);
  for (const f of playerFighters(match, player)) {
    setAttr(f, 'SpacesMovedThisTurn', 0);
  }
  for (const af of allActiveFighters(match)) {
    setAttr(af, 'TurnStartSpace', fighterSpace(match, af)?.attributes.Index ?? null);
    if (af.archId?.endsWith('.InvisibleMan')) {
      const sp = fighterSpace(match, af);
      setAttr(af, 'EmergeFromMistActive', Boolean(sp && spaceTokens(sp).some(isFogToken)));
    }
  }
  match.phase = 'TurnActions';
  addLog(match, 'log.turn.start', { playerId: player.id, turn: match.turnNumber });
  emitEvent(match, 'StartOfTurn', { playerId: player.id, turn: match.turnNumber });
  emitEvent(match, 'TurnStarted', { playerId: player.id, turn: match.turnNumber });
  drainEffectQueue(match);
}

/**
 * 计算当前回合玩家可执行的全部合法行动选项（对应 InitiateAction 的 SelectedTargetMapBuilder）。
 */
export function getLegalTurnActions(match, player) {
  if (!player || getAttr(player, 'Eliminated', false) === true) return [];
  const actionsTaken = getEffectiveIntAttr(player, 'ActionsTaken', 0);
  const totalActions = getEffectiveIntAttr(player, 'TotalActions', 2);
  if (actionsTaken >= totalActions) return [];

  const hand = playerHand(player);
  const deck = playerDeck(player);
  const options = [];

  // 1. 机动 (Deck) - 只要求玩家是活跃玩家（即使牌库空也可机动触发疲劳+移动）
  options.push({
    kind: 'maneuver',
    targetId: deck.id,
  });

  // 2. 攻击牌 & 多功能牌（作为攻击）
  for (const card of hand?.children ?? []) {
    if (!isPlayable(card)) continue;
    if (isAttack(card)) {
      const defenderGroups = attackableTargetsForCard(match, card).map(g=>({...g,attackers:g.attackers.filter(a=>challengeAllowsAttack(match,a,g.defender))})).filter(g=>g.attackers.length);
      if (defenderGroups.length > 0) {
        options.push({
          kind: 'attack',
          cardId: card.id,
          cardName: card.cardId,
          entityName: card.entityName,
          attackValue: getAttr(card, 'AttackDefenseValue', 0),
          targets: defenderGroups.map(g => ({
            defenderId: g.defender.id,
            defenderName: g.defender.archId.split('.').pop(),
            attackerIds: g.attackers.map(a => a.id),
          })),
        });
      }
    }
    if (isSchemeCard(card)) {
      const casters = matchingFighters(match, card);
      if (casters.length > 0) {
        options.push({
          kind: 'scheme',
          cardId: card.id,
          cardName: card.cardId,
          casterIds: casters.map(c => c.id),
        });
      }
    }
  }
  return options;
}

/**
 * 推进引擎一步直到需要玩家做出选择或对局结束。
 * 返回当前 pendingSelection（若已结束则为 null）。
 */
function advanceMatchCore(match) {
  while (!match.pendingSelection && !match.gameOver) {
    if (pauseTutorial(match)) break;
    drainEffectQueue(match);
    if (match.gameOver || match.pendingSelection) break;
    if (pauseTutorial(match)) break;

    if (match.phase === 'Setup') {
      if (match.setupQueue.length === 0) {
        for (const p of match.players) setAttr(p, 'CompletedSetup', true);
        match.currentPlayerIndex = 0;
        startNextPlayerTurn(match);
        continue;
      }

      const item = match.setupQueue[0];
      const player = match.playersById.get(item.playerId);

      if (item.stage === 'OpeningDrawAndHero') {
        shufflePlayerDeck(match, player, true);
        const startCount = getEffectiveIntAttr(player, 'StartingDrawAmount', 5);
        executeInstruction(match, { kind: 'draw', player, amount: startCount, suppressLog: false });

        const stagedHero = playerStagedFighters(player).find(isHero);
        if (stagedHero) {
          const sp = heroStartingSpace(match, player);
          if (sp) {
            moveEntity(stagedHero, sp);
            addLog(match, 'log.place', { playerId: player.id, fighterId: stagedHero.id, spaceIndex: sp.attributes.Index });
          }
        }
        emitEvent(match, 'SetupHero', { playerId: player.id, heroId: stagedHero?.id ?? null });
        emitEvent(match, 'HeroPlaced', { playerId: player.id, heroId: stagedHero?.id ?? null });
        item.stage = 'PlaceSidekicks';
        continue;
      }

      if (item.stage === 'PlaceSidekicks') {
        const nextSidekick = playerStagedFighters(player).find(isSidekick);
        if (!nextSidekick) {
          emitEvent(match, 'SetupSidekicks', { playerId: player.id });
          emitEvent(match, 'SidekicksPlaced', { playerId: player.id });
          setAttr(player, 'CompletedSetup', true);
          match.setupQueue.shift();
          continue;
        }
        const candidateSpaces = sidekickStartingSpaces(match, player);
        if (candidateSpaces.length === 0) {
          match.setupQueue.shift();
          continue;
        }
        if (match.autoPlaceFighters || candidateSpaces.length === 1) {
          const chosen = candidateSpaces[0];
          moveEntity(nextSidekick, chosen);
          addLog(match, 'log.place', { playerId: player.id, fighterId: nextSidekick.id, spaceIndex: chosen.attributes.Index });
          continue;
        }
        match.pendingSelection = {
          id: `sel_${++match.actionCounter}`,
          type: 'PlaceSidekick',
          playerId: player.id,
          fighterId: nextSidekick.id,
          spaceIds: candidateSpaces.map(s => s.id),
          options: candidateSpaces.map(s => ({
            spaceId: s.id,
            spaceIndex: s.attributes.Index,
            zones: s.attributes.Zones,
          })),
        };
        break;
      }
    }

    if (match.phase === 'TurnActions') {
      const player = getPlayerByCurrentIndex(match);
      if (getAttr(player, 'Eliminated', false) === true) {
        match.phase = 'AdvanceTurn';
        continue;
      }
      const actionsTaken = getEffectiveIntAttr(player, 'ActionsTaken', 0);
      const totalActions = getEffectiveIntAttr(player, 'TotalActions', 2);
      if (actionsTaken >= totalActions) {
        match.phase = 'DiscardExtras';
        continue;
      }
      const legalActions = getLegalTurnActions(match, player);
      match.pendingSelection = {
        id: `sel_${++match.actionCounter}`,
        type: 'ChooseAction',
        playerId: player.id,
        actionsRemaining: totalActions - actionsTaken,
        options: legalActions,
      };
      break;
    }

    if (match.phase === 'ManeuverStep') {
      const m = match.currentAction;
      const player = match.playersById.get(m.playerId);
      const doorMode = match.doors.length > 0;
      const remainingMove = fighter => Math.max(0, (getAttr(fighter, 'OverrideMove', null) ?? getEffectiveIntAttr(fighter, 'Move', 0)) - (m.movementSpent?.[fighter.id] ?? 0));
      const eligibleFighters = playerActiveFighters(match, player).filter(fighter =>
        !m.completedFighterIds.has(fighter.id) && (!m.activeDoorFighterId || m.activeDoorFighterId === fighter.id));
      const doorOptions = doorMode ? eligibleFighters.flatMap(fighter => {
        const index = fighterSpace(match, fighter)?.attributes.Index;
        return match.doors.filter(door => getAttr(door, 'Edges', []).some(edge => edge.a === index || edge.b === index))
          .filter(door => getAttr(door, 'Open', true) || remainingMove(fighter) > 0)
          .map(door => ({ doorId: door.id, fighterId: fighter.id, open: getAttr(door, 'Open', true) }));
      }) : [];

      // 计算当前可机动目标：可移动战士及其可落脚空格，及未强化过的 Boost 卡
      const movableFighters = [];
      for (const fighter of eligibleFighters) {
        const { spaces, shortestPaths } = movableSpacesAndPathsFor(match, fighter, doorMode ? { overrideRange: remainingMove(fighter) } : {});
        if (spaces.length > 0) {
          movableFighters.push({
            fighter,
            spaces,
            shortestPaths,
          });
        }
      }

      const boostCards = [];
      if (!m.boostCardId) {
        for (const card of playerHand(player)?.children ?? []) {
          if (!isPlayable(card)) continue;
          const bv = getAttr(card, 'BoostValue', null);
          if (typeof bv === 'number') {
            boostCards.push({ cardId: card.id, cardName: card.cardId, boostValue: bv });
          }
        }
      }

      if (movableFighters.length === 0 && boostCards.length === 0 && doorOptions.length === 0 && !m.activeDoorFighterId) {
        finishManeuver(match);
        continue;
      }
      if (movableFighters.length === 0 && match.autoConfirmManeuver && doorOptions.length === 0 && !m.activeDoorFighterId) {
        finishManeuver(match);
        continue;
      }

      match.pendingSelection = {
        id: `sel_${++match.actionCounter}`,
        type: 'ManeuverStep',
        playerId: player.id,
        boostCardId: m.boostCardId,
        boostAmount: m.boostAmount,
        movableFighters: movableFighters.map(item => ({
          fighterId: item.fighter.id,
          fighterName: item.fighter.archId.split('.').pop(),
          spaceIds: item.spaces.map(s => s.id),
          spaceIndices: item.spaces.map(s => s.attributes.Index),
          stepsBySpaceIndex: Object.fromEntries(item.spaces.map(space => [
            space.attributes.Index, doorMode ? maneuverPathCost(match, item.fighter, item.shortestPaths.get(space.id)) : item.shortestPaths.get(space.id).length - 1,
          ])),
        })),
        boostCards,
        doorOptions,
        canFinishFighter: Boolean(m.activeDoorFighterId),
        canConfirm: !m.activeDoorFighterId,
      };
      // 保存内部路径映射供提交时执行 Door / SecretPassage
      m._shortestPathsByFighter = new Map(movableFighters.map(item => [item.fighter.id, item.shortestPaths]));
      break;
    }

    if (match.phase === 'CombatPreDefenseWait') {
      match.phase = 'CombatPreDefense';
      continue;
    }

    if (match.phase === 'CombatPreDefense') {
      const c = match.currentCombat;
      const defenderPlayer = match.playersById.get(c.defendingPlayerId);
      const defender = match.entitiesById.get(c.defenderId);
      const defenseCards = [];
      for (const card of playerHand(defenderPlayer)?.children ?? []) {
        if (!isPlayable(card)) continue;
        if (!isDefense(card)) continue;
        if (!matchingFighters(match, card).includes(defender)) continue;
        defenseCards.push({
          cardId: card.id,
          cardName: card.cardId,
          entityName: card.entityName,
          defenseValue: getAttr(card, 'AttackDefenseValue', 0),
        });
      }
      match.pendingSelection = {
        id: `sel_${++match.actionCounter}`,
        type: 'ChooseDefense',
        playerId: defenderPlayer.id,
        attackerId: c.attackerId,
        defenderId: c.defenderId,
        attackCardId: c.attackCardId,
        options: defenseCards,
        canPass: true,
      };
      break;
    }

    if (match.phase === 'SchemeResolve') {
      const s = match.currentScheme;
      if (s?.card) {
        discardCardEntity(match, s.player, s.card);
      }
      match.currentScheme = null;
      match.phase = match.gameOver ? 'GameOver' : s?.endTurnAfter ? 'ForcedEndTurn' : 'TurnActions';
      continue;
    }

    if (match.phase === 'ForcedEndTurn') {
      executeInstruction(match, { kind: 'endTurn', player: getPlayerByCurrentIndex(match) });
      continue;
    }

    if (match.phase === 'EndOfTurnWait') {
      match.phase = match.gameOver ? 'GameOver' : 'AdvanceTurn';
      continue;
    }

    if (match.phase === 'CombatResolve') {
      advanceCombatPipeline(match);
      continue;
    }

    if (match.phase === 'DiscardExtras') {
      const player = getPlayerByCurrentIndex(match);
      const hand = playerHand(player);
      const playableHand = (hand?.children ?? []).filter(isPlayable);
      const maxHand = getEffectiveIntAttr(player, 'MaxHandSize', 7);
      const excess = Math.max(0, playableHand.length - maxHand);
      if (excess === 0) {
        if (match.autoConfirmEndTurn) {
          finishPlayerTurn(match);
        } else {
          match.phase = 'ConfirmEndTurn';
        }
        continue;
      }
      match.pendingSelection = {
        id: `sel_${++match.actionCounter}`,
        type: 'DiscardExtras',
        playerId: player.id,
        requiredCount: excess,
        options: playableHand.map(c => ({ cardId: c.id, cardName: c.cardId })),
      };
      break;
    }

    if (match.phase === 'ConfirmEndTurn') {
      const player = getPlayerByCurrentIndex(match);
      match.pendingSelection = {
        id: `sel_${++match.actionCounter}`,
        type: 'ConfirmEndTurn',
        playerId: player.id,
      };
      break;
    }

    if (match.phase === 'AdvanceTurn') {
      const startIdx = match.currentPlayerIndex;
      let nextIdx = (startIdx + 1) % match.players.length;
      while (nextIdx !== startIdx && getAttr(match.players[nextIdx], 'Eliminated', false) === true) {
        nextIdx = (nextIdx + 1) % match.players.length;
      }
      match.currentPlayerIndex = nextIdx;
      startNextPlayerTurn(match);
      continue;
    }
  }
  return match.pendingSelection;
}

/**
 * 提交当前等待的选择并继续推进状态机到下一个断点或对局结束。
 */
export function advanceMatch(match) {
  if (pauseTutorial(match)) return match.pendingSelection;
  advanceMatchCore(match);
  if (match.pendingSelection?.type === 'DiscardExtras') emitEvent(match, 'TutorialHandLimit', {playerId: match.pendingSelection.playerId});
  if (!pauseTutorial(match)) restrictTutorialSelection(match);
  return match.pendingSelection;
}

export function resignMatch(match, playerId) {
  const player = match.playersById.get(playerId);
  if (!player || match.gameOver) throw new Error('当前玩家无法投降');
  match.pendingSelection = null;
  setAttr(player, 'Eliminated', true);
  addLog(match, 'log.resign', { playerId });
  emitEvent(match, 'PlayerEliminated', { playerId });
  checkAllEliminations(match, player);
}

export function submitChoice(match, choice) {
  const pending = match.pendingSelection;
  if (!pending) throw new Error('当前没有等待的玩家选择');
  if (choice?.playerId && choice.playerId !== pending.playerId) throw new Error(`非法操作玩家: 期望 ${pending.playerId} 实际 ${choice.playerId}`);
  if (pending.type === 'TutorialMessage') {
    if (!choice?.tutorialNext) throw new Error('请确认当前教程对白');
    acknowledgeTutorial(match); return advanceMatch(match);
  }
  validateTutorialChoice(match, choice);
  if (choice?.playerId && choice.playerId !== pending.playerId) {
    throw new Error(`非法操作玩家: 期望 ${pending.playerId} 实际 ${choice.playerId}`);
  }
  if (pending.type === 'ChoicePrompt'
      && (choice.cancelled ? !pending.canCancel : !pending.options.some(option => option.id === choice.optionId))) {
    throw new Error('当前提示不接受该选择');
  }
  if (pending.type === 'FreeMoveStep' && choice?.kind === 'confirmMove' && !pending.canConfirm) {
    throw new Error('必须完成指定移动，不能跳过');
  }
  if (pending.type === 'ReorderCards') {
    const ids = choice?.cardIds;
    const allowed = new Set(pending.cards.map(card => card.cardId));
    if (!Array.isArray(ids) || ids.length !== allowed.size || new Set(ids).size !== ids.length
      || ids.some(id => !allowed.has(id))) {
      throw new Error('非法的牌序排列');
    }
  }

  let selectedIds;
  if (pending.type === 'SelectEntities') {
    selectedIds = choice.selectedIds ?? (choice.selectedId ? [choice.selectedId] : []);
    if (choice.skip) {
      if (!pending.canSkip || selectedIds.length !== 0) throw new Error('不能跳过当前选择');
    } else if (!Array.isArray(selectedIds) || selectedIds.length < pending.min || selectedIds.length > pending.max
      || new Set(selectedIds).size !== selectedIds.length
      || selectedIds.some(id => !pending.options.some(option => option.id === id))) {
      throw new Error('选择数量或目标无效');
    }
  }

  if (pending.type === 'PlaceSidekick') {
    const sk = match.entitiesById.get(pending.fighterId);
    const sp = match.entitiesById.get(choice.spaceId);
    if (!pending.spaceIds.includes(choice.spaceId) || !sp) {
      throw new Error('非法的随从初始部署位置');
    }
    match.pendingSelection = null;
    moveEntity(sk, sp);
    addLog(match, 'log.place', { playerId: pending.playerId, fighterId: sk.id, spaceIndex: sp.attributes.Index });
    return advanceMatch(match);
  }

  if (pending.type === 'ChooseAction') {
    const player = match.playersById.get(pending.playerId);
    if (choice.kind === 'maneuver') {
      match.pendingSelection = null;
      beginManeuverAction(match, player);
      return advanceMatch(match);
    }
    if (choice.kind === 'attack') {
      const opt = pending.options.find(o => o.kind === 'attack' && o.cardId === choice.cardId);
      if (!opt) throw new Error('非法的攻击牌选择');
      const targetGroup = opt.targets.find(t => t.defenderId === choice.defenderId);
      if (!targetGroup) throw new Error('非法的攻击目标选择');
      const attackerId = choice.attackerId ?? (targetGroup.attackerIds.length === 1 ? targetGroup.attackerIds[0] : null);
      if (!attackerId || !targetGroup.attackerIds.includes(attackerId)) {
        throw new Error('非法的攻击者选择');
      }
      match.pendingSelection = null;
      beginAttackAction(match, player, choice.cardId, attackerId, choice.defenderId);
      return advanceMatch(match);
    }
    if (choice.kind === 'scheme') {
      const opt = pending.options.find(o => o.kind === 'scheme' && o.cardId === choice.cardId);
      if (!opt) throw new Error('非法的策略牌选择');
      const casterId = choice.casterId ?? opt.casterIds[0];
      if (!opt.casterIds.includes(casterId)) throw new Error('非法的策略牌施放战士');
      match.pendingSelection = null;
      executeSchemeAction(match, player, choice.cardId, casterId);
      return advanceMatch(match);
    }
    throw new Error(`未知行动类型: ${choice.kind}`);
  }

  if (pending.type === 'ManeuverStep') {
    const player = match.playersById.get(pending.playerId);
    const m = match.currentAction;
    if (choice.kind === 'finishDoorFighter') {
      if (!pending.canFinishFighter) throw new Error('没有进行中的机动战士');
      const fighter = match.entitiesById.get(m.activeDoorFighterId);
      if (m.activeDoorFighterMoved) emitEvent(match, 'PostMoveFighter', { playerId: player.id, fighterId: fighter.id, to: fighterSpace(match, fighter)?.attributes.Index });
      m.completedFighterIds.add(fighter.id);
      m.activeDoorFighterId = null;
      m.activeDoorFighterMoved = false;
      match.pendingSelection = null;
      return advanceMatch(match);
    }
    if (choice.kind === 'toggleDoor') {
      const option = pending.doorOptions?.find(item => item.doorId === choice.doorId && item.fighterId === choice.fighterId);
      if (!option) throw new Error('非法的门操作');
      const door = match.entitiesById.get(option.doorId);
      m.activeDoorFighterId = option.fighterId;
      m.movementSpent ??= {};
      if (!option.open) m.movementSpent[option.fighterId] = (m.movementSpent[option.fighterId] ?? 0) + 1;
      setAttr(door, 'Open', !option.open);
      addLog(match, option.open ? 'log.door.close' : 'log.door.open', { playerId: player.id, doorId: door.id });
      match.pendingSelection = null;
      return advanceMatch(match);
    }
    if (choice.kind === 'confirmManeuver') {
      if (!pending.canConfirm) throw new Error('请先完成当前战士的移动');
      match.pendingSelection = null;
      finishManeuver(match);
      return advanceMatch(match);
    }
    if (choice.kind === 'boostCard') {
      const boostOpt = pending.boostCards.find(b => b.cardId === choice.cardId);
      if (!boostOpt) throw new Error('非法的 Boost 卡牌选择');
      match.pendingSelection = null;
      const card = match.entitiesById.get(boostOpt.cardId);
      const modId = `boost_${++match.actionCounter}`;
      m.boostCardId = card.id;
      m.boostAmount = boostOpt.boostValue;
      m.boostModId = modId;
      discardCardEntity(match, player, card);
      for (const fighter of playerFighters(match, player)) {
        addEntityIntMod(fighter, {
          modID: modId,
          attribute: 'Move',
          op: 'add',
          value: boostOpt.boostValue,
          sortOrder: 0,
          source: card.id,
        });
      }
      addLog(match, 'log.maneuver.boost', { playerId: player.id, cardId: card.id, amount: boostOpt.boostValue });
      emitEvent(match, 'PostBoost', { playerId: player.id, cardId: card.id, amount: boostOpt.boostValue });
      emitEvent(match, 'PostBoostManeuver', { playerId: player.id, cardId: card.id, amount: boostOpt.boostValue });
      return advanceMatch(match);
    }
    if (choice.kind === 'moveFighter') {
      const mf = pending.movableFighters.find(f => f.fighterId === choice.fighterId);
      if (!mf) throw new Error('非法的机动战士选择');
      const targetSpace = choice.spaceId
        ? match.entitiesById.get(choice.spaceId)
        : match.spacesByIndex.get(choice.spaceIndex);
      if (!targetSpace || !mf.spaceIds.includes(targetSpace.id)) {
        throw new Error('非法的机动终点格子');
      }
      match.pendingSelection = null;
      const fighter = match.entitiesById.get(mf.fighterId);
      const path = m._shortestPathsByFighter?.get(fighter.id)?.get(targetSpace.id) ?? [fighterSpace(match, fighter), targetSpace];
      if (match.doors.length) {
        m.movementSpent ??= {};
        m.movementSpent[fighter.id] = (m.movementSpent[fighter.id] ?? 0) + maneuverPathCost(match, fighter, path);
        m.activeDoorFighterId = fighter.id;
        m.activeDoorFighterMoved = true;
        executeFighterPathMove(match, player, fighter, path, { deferPostMove: true });
      } else {
        executeFighterPathMove(match, player, fighter, path);
        m.completedFighterIds.add(fighter.id);
      }
      return advanceMatch(match);
    }
    throw new Error(`未知机动指令: ${choice.kind}`);
  }

  if (pending.type === 'FreeMoveStep') {
    const fm = match._activeFreeMove;
    const player = match.playersById.get(pending.playerId);
    if (choice.kind === 'confirmMove') {
      if (fm.mandatoryMove) throw new Error('必须完成指定移动，不能跳过');
      match.pendingSelection = null;
      match._activeFreeMove = null;
      if (typeof fm.onDone === 'function') enqueueFront(match, fm.onDone(match, fm) || []);
      return advanceMatch(match);
    }
    if (choice.kind === 'moveFighter') {
      const mf = pending.movableFighters.find(f => f.fighterId === choice.fighterId);
      if (!mf) throw new Error('非法的移动战士选择');
      const targetSpace = choice.spaceId
        ? match.entitiesById.get(choice.spaceId)
        : match.spacesByIndex.get(choice.spaceIndex);
      if (!targetSpace || !mf.spaceIds.includes(targetSpace.id)) {
        throw new Error('非法的移动终点格子');
      }
      match.pendingSelection = null;
      const fighter = match.entitiesById.get(mf.fighterId);
      const path = fm._shortestPathsByFighter?.get(fighter.id)?.get(targetSpace.id) ?? [fighterSpace(match, fighter), targetSpace];
      executeFighterPathMove(match, player, fighter, path);
      fm.completedFighterIds.add(fighter.id);
      presentFreeMoveStep(match, fm);
      return advanceMatch(match);
    }
    throw new Error(`未知移动指令: ${choice.kind}`);
  }

  if (pending.type === 'ChoicePrompt' || pending.type === 'SelectEntities' || pending.type === 'ReorderCards') {
    const cont = match._pendingContinuations.get(pending.id);
    if (!cont) throw new Error(`缺少选择回调: ${pending.id}`);
    match.pendingSelection = null;
    match._pendingContinuations.delete(pending.id);
    const payload = pending.type === 'SelectEntities'
      ? {
          selectedIds,
          skip: Boolean(choice.skip),
        }
      : choice;
    const followUp = cont(payload);
    if (Array.isArray(followUp) && followUp.length > 0) {
      enqueueFront(match, followUp);
    }
    return advanceMatch(match);
  }

  if (pending.type === 'ChooseDefense') {
    const c = match.currentCombat;
    const opt = choice.cardId && pending.options.find(o => o.cardId === choice.cardId);
    if (choice.cardId && !opt) throw new Error('非法的防御牌选择');
    match.pendingSelection = null;
    if (choice.cardId) {
      const defCard = match.entitiesById.get(opt.cardId);
      const defPlayer = match.playersById.get(c.defendingPlayerId);
      c.defenseCard = defCard;
      c.defenseCardId = defCard.id;
      moveMatchEntity(match, defCard, playerActivePile(defPlayer));
    } else {
      c.defenseCard = null;
      c.defenseCardId = null;
    }
    match.phase = 'CombatResolve';
    return advanceMatch(match);
  }

  if (pending.type === 'DiscardExtras') {
    const player = match.playersById.get(pending.playerId);
    const ids = choice.cardIds ?? [];
    const uniqueIds = [...new Set(ids)];
    if (uniqueIds.length !== pending.requiredCount) {
      throw new Error(`必须弃置 ${pending.requiredCount} 张手牌`);
    }
    const validSet = new Set(pending.options.map(o => o.cardId));
    if (uniqueIds.some(cid => !validSet.has(cid))) throw new Error('弃牌不在手牌范围内');
    match.pendingSelection = null;
    for (const cid of uniqueIds) {
      discardCardEntity(match, player, match.entitiesById.get(cid), { suppressEvent: true });
    }
    addLog(match, 'log.discard', { playerId: player.id, cardIds: uniqueIds });
    enqueueFront(match, [
      ...uniqueIds.map(cid => ({ kind: 'fn', run: current => {
        emitEvent(current, 'PostDiscard', { playerId: player.id, cardIds: [cid] });
        return [];
      } })),
      { kind: 'fn', run: current => {
        if (current.autoConfirmEndTurn) finishPlayerTurn(current);
        else current.phase = 'ConfirmEndTurn';
        return [];
      } },
    ]);
    return advanceMatch(match);
  }

  if (pending.type === 'ConfirmEndTurn') {
    match.pendingSelection = null;
    finishPlayerTurn(match);
    return advanceMatch(match);
  }

  throw new Error(`未处理的选择状态: ${pending.type}`);
}

function beginManeuverAction(match, player) {
  setAttr(player, 'ActionsTaken', getEffectiveIntAttr(player, 'ActionsTaken', 0) + 1);
  setAttr(player, 'ActionsTakenThisTurn', getEffectiveIntAttr(player, 'ActionsTakenThisTurn', 0) + 1);
  match.currentAction = {
    type: 'Maneuver',
    playerId: player.id,
    boostCardId: null,
    boostAmount: 0,
    boostModId: null,
    completedFighterIds: new Set(),
  };
  if (match.doors.length) emitEvent(match, 'TutorialDoor', { playerId: player.id });
  emitEvent(match, 'PreManeuver', { playerId: player.id });
  if (getAttr(player, 'IgnoreManeuverDraw', false) !== true) {
    executeInstruction(match, { kind: 'draw', player, amount: 1, suppressLog: false });
  }
  match.phase = 'ManeuverStep';
}

function maneuverPathCost(match, fighter, path) {
  const lookup = getDoorLookupForMatch(match), opened = new Set();
  let cost = path.length - 1;
  for (let i = 1; i < path.length; i++) {
    const door = getDoorOnLine(lookup, path[i - 1].attributes.Index, path[i].attributes.Index);
    if (door && !getAttr(door, 'Open', true) && !opened.has(door.id) && fighterMustOpenDoor(fighter, path[i - 1], path[i])) { cost++; opened.add(door.id); }
  }
  return cost;
}

function executeFighterPathMove(match, player, fighter, path, { deferPostMove = false } = {}) {
  const doorLookup = getDoorLookupForMatch(match);
  const startSpace = path[0];
  const endSpace = path[path.length - 1];
  if (path.some((sp,i)=>i>0 && match.linesByPair.get([path[i-1].attributes.Index,sp.attributes.Index].sort((a,b)=>a-b).join(':'))?.secretPassage)) emitEvent(match, 'TutorialSecretPassage', {playerId:player.id});
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i];
    const b = path[i + 1];
    const door = getDoorOnLine(doorLookup, a.attributes.Index, b.attributes.Index);
    if (door && getAttr(door, 'Open', true) === false && fighterMustOpenDoor(fighter, a, b)) {
      setAttr(door, 'Open', true);
      addLog(match, 'log.door.open', { playerId: player.id, doorId: door.id });
    }
    const lineKey = a.attributes.Index <= b.attributes.Index
      ? `${a.attributes.Index}:${b.attributes.Index}`
      : `${b.attributes.Index}:${a.attributes.Index}`;
    const line = match.linesByPair.get(lineKey);
    for (const act of planSecretPassageMarks({
      secretPassage: line?.secretPassage ?? false,
      fighter,
      player,
      getFighterIds: p => getAttr(p, 'SecretPassageFightersThisTurn', []),
      getEntityId: f => f.id,
      idsEqual: (x, y) => x === y,
    })) {
      if (act.kind === 'setAttribute') setAttr(act.target, act.attribute, act.value);
    }
  }
  match.visualMoveObserver?.({
    fighterId: fighter.id,
    path: path.map(space => space.attributes.Index),
    hasSecretPassage: path.some((space, i) => {
      if (i === 0) return false;
      const prev = path[i - 1].attributes.Index;
      const next = space.attributes.Index;
      return Boolean(match.linesByPair.get(prev <= next ? `${prev}:${next}` : `${next}:${prev}`)?.secretPassage);
    }),
  }, match);
  moveEntity(fighter, endSpace);
  recordPresentation(match, 'move', { fighterId: fighter.id, playerId: player.id, path: path.map(space => space.attributes.Index), spaceIds: path.map(space => space.id),
    hasSecretPassage: path.some((space, i) => i > 0 && Boolean(match.linesByPair.get([path[i - 1].attributes.Index, space.attributes.Index].sort((a,b)=>a-b).join(':'))?.secretPassage)) });
  setAttr(fighter, 'SpacesMovedThisTurn', getEffectiveIntAttr(fighter, 'SpacesMovedThisTurn', 0) + Math.max(0, path.length - 1));
  addLog(match, 'log.move', {
    playerId: player.id,
    fighterId: fighter.id,
    from: startSpace?.attributes.Index ?? null,
    to: endSpace.attributes.Index,
  });
  if (path.some((sp,i)=>i>0 && match.linesByPair.get([path[i-1].attributes.Index,sp.attributes.Index].sort((a,b)=>a-b).join(':'))?.secretPassage)) challengePassage(match,fighter,{returnToHand:(player,card)=>executeInstruction(match,{kind:'returnToHand',player,card})});
  if (!deferPostMove) emitEvent(match, 'PostMoveFighter', { playerId: player.id, fighterId: fighter.id, to: endSpace.attributes.Index });
}

function finishManeuver(match) {
  const m = match.currentAction;
  const player = match.playersById.get(m.playerId);
  if (m.boostModId) {
    removeModsById(match, m.boostModId);
  }
  match.currentAction = null;
  emitEvent(match, 'PostManeuver', { playerId: player.id });
  match.phase = match.gameOver ? 'GameOver' : 'TurnActions';
}

function beginAttackAction(match, attackingPlayer, cardId, attackerId, defenderId, { isBonusAttack = false } = {}) {
  if (!isBonusAttack) {
    setAttr(attackingPlayer, 'ActionsTaken', getEffectiveIntAttr(attackingPlayer, 'ActionsTaken', 0) + 1);
    setAttr(attackingPlayer, 'ActionsTakenThisTurn', getEffectiveIntAttr(attackingPlayer, 'ActionsTakenThisTurn', 0) + 1);
  }

  const card = match.entitiesById.get(cardId);
  const attacker = match.entitiesById.get(attackerId);
  const defender = match.entitiesById.get(defenderId);
  const defendingPlayer = getOwnerPlayer(match, defender);

  setAttr(attackingPlayer, 'CombatModalState', 1);
  moveMatchEntity(match, card, playerActivePile(attackingPlayer));

  match.currentCombat = {
    type: 'Combat',
    combatId: match.events.length + 1,
    stage: 'PostDefense',
    combatTiming: null,
    combatRole: null,
    isBonusAttack,
    attackingPlayerId: attackingPlayer.id,
    defendingPlayerId: defendingPlayer.id,
    attackingPlayer,
    defendingPlayer,
    attackerId: attacker.id,
    defenderId: defender.id,
    attacker,
    defender,
    attackCardId: card.id,
    attackCard: card,
    defenseCardId: null,
    defenseCard: null,
    ignoreAttackCard: false,
    ignoreDefenseCard: false,
    ignoreDamage: false,
    preventCombatDamage: false,
    winnerOverride: null,
    bonusAttackValue: 0,
    bonusDefenseValue: 0,
    winnerId: null,
  };
  match.currentAction = match.currentCombat;
  incrementReport(match, attackingPlayer, 'cardsPlayed');
  addLog(match, 'log.combat.attack', {
    attackingPlayerId: attackingPlayer.id,
    attackerId: attacker.id,
    defenderId: defender.id,
    cardId: card.id,
  });
  emitEvent(match, 'PreAttack', { attackerId: attacker.id, defenderId: defender.id, attackCardId: card.id });
  emitEvent(match, 'Attack', { attackerId: attacker.id, defenderId: defender.id, attackCardId: card.id });
  const turnAtkBonus = getEffectiveIntAttr(attackingPlayer, 'TurnBonusAttackDefenseValue', 0);
  if (turnAtkBonus > 0) {
    enqueueFront(match, [{
      kind: 'modifyCombatValue',
      card,
      amount: turnAtkBonus,
      op: 'add',
      sortOrder: 1000,
      source: attackingPlayer,
    }]);
  }
  emitEvent(match, 'PostAttack', { attackerId: attacker.id, defenderId: defender.id, attackCardId: card.id });
  emitEvent(match, 'PreDefense', { attackerId: attacker.id, defenderId: defender.id });
  match.phase = 'CombatPreDefenseWait';
}

function enqueueCombatWindow(match, timing) {
  const c = match.currentCombat;
  const steps = [['defenseCard', c.defender], ['attackCard', c.attacker]].map(([slot, fighter]) => ({
    kind: 'fn',
    run: current => {
      c.combatRole = slot === 'defenseCard' ? 'defender' : 'attacker';
      if (c.combatTiming) recordPresentation(current, 'combat', { timing: c.combatTiming, role: c.combatRole });
      const card = c[slot];
      return !card || getAttr(card, 'Cancelled', false) === true
        ? []
        : current.scriptRegistry.getCardTimingActions(card.archId, timing, { match: current, card, fighter, combat: c });
    },
  }));
  steps.push({ kind: 'fn', run: () => { c.combatRole = null; return []; } });
  if (match.tutorial?.steps.length && !match.tutorial.completed) steps.push({kind:'fn',run:current=>{emitEvent(current,'CombatWindowResolved',{timing});return [];}});
  enqueueFront(match, steps);
}

function advanceCombatPipeline(match) {
  const c = match.currentCombat;
  if (!c) {
    match.phase = 'TurnActions';
    return;
  }
  const { attacker, defender, attackCard, defenseCard } = c;

  if (c.stage === 'PostDefense') {
    enqueueCombatWindow(match, 'PostDefense');
    emitEvent(match, 'PostDefense', { defenderId: defender.id, defenseCardId: defenseCard?.id ?? null });
    if (defenseCard) {
      incrementReport(match, getOwnerPlayer(match, defender), 'cardsPlayed');
      addLog(match, 'log.combat.defend', { defenderId: defender.id, cardId: defenseCard.id });
    } else {
      addLog(match, 'log.combat.no_defend', { defenderId: defender.id });
    }
    c.stage = 'Immediate';
    return;
  }

  if (c.stage === 'Immediate') {
    c.combatTiming = 'immediately';
    c.stage = 'DuringCombat';
    emitEvent(match, 'ImmediateCombatEffects', { attackerId: attacker.id, defenderId: defender.id });
    enqueueCombatWindow(match, 'Immediate');
    return;
  }

  if (c.stage === 'DuringCombat') {
    c.combatTiming = 'during';
    c.stage = 'CombatDamage';
    enqueueCombatWindow(match, 'DuringCombat');
    emitEvent(match, 'DuringCombatEffects', { attackerId: attacker.id, defenderId: defender.id });
    return;
  }

  if (c.stage === 'CombatDamage') {
    c.combatTiming = 'clash';
    c.combatRole = null;
    c.stage = 'AfterCombat';
    const resolveEffectiveCardVal = card => {
      if (!card) return null;
      if (getAttr(card, 'ValueLocked', false) === true) {
        return getAttr(card, 'LockedCombatValue', 0);
      }
      return getEffectiveIntAttr(card, 'AttackDefenseValue', 0);
    };
    const atkCardVal = getCombatCardValue({
      ignored: c.ignoreAttackCard,
      cardPresent: Boolean(attackCard),
      value: resolveEffectiveCardVal(attackCard),
    }) + (c.ignoreAttackCard ? 0 : (c.bonusAttackValue ?? 0) + match.scriptRegistry.getPassiveCombatValueBonus(match, attacker, attackCard, c) + challengeCombatBonus(match, attacker, true, attackCard));
    const defCardVal = getCombatCardValue({
      ignored: c.ignoreDefenseCard,
      cardPresent: Boolean(defenseCard),
      value: resolveEffectiveCardVal(defenseCard),
    }) + (c.ignoreDefenseCard ? 0 : (c.bonusDefenseValue ?? 0) + match.scriptRegistry.getPassiveCombatValueBonus(match, defender, defenseCard, c) + challengeCombatBonus(match, defender, false, defenseCard));

    const rawDamage = getCombatDamage({
      ignoreDamage: c.ignoreDamage || c.preventCombatDamage,
      attack: atkCardVal,
      defense: defCardVal,
      extraCombatDamage: getAttr(defender, 'ExtraCombatDamage', null),
      combatDamageCap: getAttr(defender, 'CombatDamageCap', null),
    });
    c.resolvedAttackValue = atkCardVal;
    c.resolvedDefenseValue = defCardVal;
    emitEvent(match, 'PreDamage', { targetId: defender.id, attackerId: attacker.id, amount: rawDamage, isCombatDamage: true });
    const damage = (c.ignoreDamage || c.preventCombatDamage) ? 0 : rawDamage;
    c.lastCombatDamage = damage;
    let applied = 0;
    if (damage > 0) {
      applied = applyDamageToFighter(match, {
        target: defender,
        amount: damage,
        isCombatDamage: true,
        source: attacker,
      });
      emitEvent(match, 'PostCombatDamage', { targetId: defender.id, attackerId: attacker.id, amount: applied });
    }
    emitEvent(match, 'CombatDamageResolved', { targetId: defender.id, attackerId: attacker.id, amount: applied });
    const winner = resolveCombatWinner({
      winnerOverride: c.winnerOverride,
      attacker: {
        id: attacker.id,
        gameWinner: getAttr(attacker, 'CombatWinner', false) === true,
        inPlay: isInPlay(match, attacker),
      },
      defender: {
        id: defender.id,
        gameWinner: getAttr(defender, 'CombatWinner', false) === true,
        inPlay: isInPlay(match, defender),
      },
      damage,
    });
    c.winnerId = winner?.id ?? null;
    match.visualCombatWinnerObserver?.({ attackerId: attacker.id, defenderId: defender.id, winnerId: c.winnerId }, match);
    if (c.winnerId) {
      const winPlayer = getOwnerPlayer(match, match.entitiesById.get(c.winnerId));
      if (winPlayer) setAttr(winPlayer, 'WonCombatThisTurn', true);
    }
    addLog(match, 'log.combat.damage', {
      attackerId: attacker.id,
      defenderId: defender.id,
      attackValue: atkCardVal,
      defenseValue: defCardVal,
      damage,
      winnerId: c.winnerId,
    });
    return;
  }

  if (c.stage === 'AfterCombat') {
    c.combatTiming = 'after';
    c.stage = 'Cleanup';
    enqueueCombatWindow(match, 'AfterCombat');
    emitEvent(match, 'AfterCombatEffects', { attackerId: attacker.id, defenderId: defender.id, winnerId: c.winnerId });
    return;
  }

  if (c.stage === 'Cleanup') {
    c.combatTiming = 'resolved';
    c.combatRole = null;
    const atkPileCards = [...(playerActivePile(c.attackingPlayer)?.children ?? [])];
    for (const ac of atkPileCards) {
      ac.mods = [];
      ac.cachedEffective = {};
      setAttr(ac, 'Cancelled', null);
      setAttr(ac, 'ValueLocked', null);
      setAttr(ac, 'LockedCombatValue', null);
      setAttr(ac, 'PredictedValue', null);
      setAttr(ac, 'StagedBoost', null);
      setAttr(ac, 'StagedBoostSource', null);
      discardCardEntity(match, c.attackingPlayer, ac);
    }
    const defPileCards = [...(playerActivePile(c.defendingPlayer)?.children ?? [])];
    for (const dc of defPileCards) {
      dc.mods = [];
      dc.cachedEffective = {};
      setAttr(dc, 'Cancelled', null);
      setAttr(dc, 'ValueLocked', null);
      setAttr(dc, 'LockedCombatValue', null);
      setAttr(dc, 'PredictedValue', null);
      setAttr(dc, 'StagedBoost', null);
      setAttr(dc, 'StagedBoostSource', null);
      discardCardEntity(match, c.defendingPlayer, dc);
    }
    setAttr(c.attackingPlayer, 'CombatModalState', null);
    emitEvent(match, 'EndOfCombat', { attackerId: attacker.id, defenderId: defender.id, winnerId: c.winnerId });
    emitEvent(match, 'CombatCompleted', { attackerId: attacker.id, defenderId: defender.id, winnerId: c.winnerId });
    emitEvent(match, 'PostCombat', { attackerId: attacker.id, defenderId: defender.id, winnerId: c.winnerId });

    match.currentCombat = null;
    match.currentAction = null;
    if (match.gameOver) {
      match.phase = 'GameOver';
      return;
    }
    if (match.pendingBonusAttacks.length > 0) {
      const nextAtk = match.pendingBonusAttacks.shift();
      beginAttackAction(match, nextAtk.player, nextAtk.cardId, nextAtk.attackerId, nextAtk.defenderId, { isBonusAttack: true });
      return;
    }
    match.phase = 'TurnActions';
  }
}

function executeSchemeAction(match, player, cardId, casterId) {
  setAttr(player, 'ActionsTaken', getEffectiveIntAttr(player, 'ActionsTaken', 0) + 1);
  setAttr(player, 'ActionsTakenThisTurn', getEffectiveIntAttr(player, 'ActionsTakenThisTurn', 0) + 1);
  const card = match.entitiesById.get(cardId);
  const caster = match.entitiesById.get(casterId);
  incrementReport(match, player, 'cardsPlayed');
  moveMatchEntity(match, card, playerActivePile(player));
  match.currentScheme = { player, card, caster };
  match.phase = 'SchemeResolve';
  addLog(match, 'log.scheme.play', { playerId: player.id, cardId: card.id, casterId: caster.id });
  emitEvent(match, 'PlayScheme', { playerId: player.id, cardId: card.id, casterId: caster.id });
  const acts = match.scriptRegistry.getCardTimingActions(card.archId, 'Scheme', { match, card, fighter: caster });
  if (acts?.length) enqueueFront(match, acts);
}

function finishPlayerTurn(match) {
  const player = getPlayerByCurrentIndex(match);
  setAttr(player, 'ActionsTaken', 0);
  setAttr(player, 'ActionsTakenThisTurn', 0);
  for (const fighter of playerFighters(match, player)) {
    setAttr(fighter, 'CannotLeave', null);
  }
  match.phase = 'EndOfTurnWait';
  emitEvent(match, 'EndOfTurn', { playerId: player.id });
}

/**
 * 构建界面/测试可消费的完整只读对局快照。
 */
function serializeCardSummary(c) {
  if (!c) return null;
  return {
    id: c.id,
    cardId: c.cardId ?? null,
    archId: c.archId ?? null,
    name: c.attributes?.ShortName ?? null,
    entityName: c.entityName,
    value: getAttr(c, 'AttackDefenseValue', null),
    effectiveValue: c.entityName === 'Scheme' ? null : getEffectiveIntAttr(c, 'AttackDefenseValue', getAttr(c, 'AttackDefenseValue', 0)),
    boost: getAttr(c, 'BoostValue', null),
    tags: getAttr(c, 'Tags', []),
    fighter: getAttr(c, 'Fighter', null),
    playAsDefense: getAttr(c, 'PlayAsDefense', false) === true,
    cancelled: getAttr(c, 'Cancelled', false) === true,
    valueLocked: getAttr(c, 'ValueLocked', false) === true,
    lockedValue: getAttr(c, 'LockedCombatValue', null),
    localization: c.localization,
  };
}

function serializeFighterStatus(f) {
  if (!f) return null;
  return {
    rage: getAttr(f, 'RageAmount', null),
    big: getAttr(f, 'Big', null),
    butterfly: getAttr(f, 'Butterfly', null),
    movesBetweenFog: getAttr(f, 'MovesBetweenFog', false),
    hasConviction: getAttr(f, 'HasConviction', false),
    vanished: getAttr(f, 'Vanished', false),
  };
}

export function getMatchSnapshot(match, viewerPlayerId = match.pendingSelection?.playerId ?? match.currentPlayerId) {
  const c = match.currentCombat;
  const reveal = match.handReveal?.public || (viewerPlayerId && match.handReveal?.viewerPlayerId === viewerPlayerId)
    ? match.handReveal : null;
  const knownHands = match.knownHandsByViewer.get(viewerPlayerId);
  const pending = match.pendingSelection;
  return {
    presentationSeq: match.presentationEvents.at(-1)?.seq ?? 0,
    presentationEvents: match.presentationEvents.slice(-100),
    lastMovePath: match.presentationEvents.findLast(event => event.kind === 'move') ?? null,
    combatResolution: match.presentationEvents.findLast(event => event.kind === 'combatResolution') ?? null,
    phase: match.phase,
    turnNumber: match.turnNumber,
    currentPlayerId: match.currentPlayerId,
    gameOver: match.gameOver,
    winnerTeam: match.winnerTeam,
    winnerPlayerIds: [...match.winnerPlayerIds],
    stats: structuredClone(match.stats),
    boardId: match.board.id,
    challengeMarkers: challengeSpaceMarkers(match),
    tutorial: match.tutorial ? { index: match.tutorial.index, step: match.tutorial.steps[match.tutorial.index] ?? null, completed: match.tutorial.completed, summaryClosed: match.tutorial.summaryClosed, seenFTT: [...match.tutorial.seenFTT], history: match.tutorial.history.map(s=>({turn:s.turn,type:s.type,kind:s.kind,key:s.key})), nextHumanCard: playerDeck(match.players[0]).children[0]?.cardId } : null,
    pendingSelection: viewerPlayerId && pending?.playerId === viewerPlayerId ? pending : null,
    lastPeek: reveal ? {
      viewerPlayerId: reveal.viewerPlayerId,
      targetPlayerId: reveal.targetPlayerId,
      cards: reveal.cards.map(serializeCardSummary),
    } : null,
    combat: c
      ? {
          combatId: c.combatId,
          attackerId: c.attackerId,
          attackerPlayerId: c.attackingPlayerId,
          defenderPlayerId: c.defendingPlayerId,
          combatStage: c.stage,
          combatTiming: c.combatTiming,
          combatRole: c.combatRole,
          attackerName: c.attacker?.attributes?.ShortName ?? null,
          attackerArchId: c.attacker?.archId ?? null,
          defenderId: c.defenderId,
          defenderName: c.defender?.attributes?.ShortName ?? null,
          defenderArchId: c.defender?.archId ?? null,
          attackCardId: c.attackCardId,
          defenseCardId: c.defenseCardId,
          attackCard: serializeCardSummary(c.attackCard),
          defenseCard: serializeCardSummary(c.defenseCard),
          defenseRevealed: match.phase !== 'CombatPreDefense' && match.phase !== 'CombatPreDefenseWait',
          attackValue: c.resolvedAttackValue ?? null,
          defenseValue: c.resolvedDefenseValue ?? null,
          winnerId: c.winnerId ?? null,
          ignoreAttackCard: Boolean(c.ignoreAttackCard),
          ignoreDefenseCard: Boolean(c.ignoreDefenseCard),
          ignoreDamage: Boolean(c.ignoreDamage || c.preventCombatDamage),
        }
      : null,
    spaces: [...match.spacesByIndex.values()].map(sp => {
      const f = spaceFighter(sp);
      const toks = (sp.children ?? []).filter(isToken);
      return {
        index: sp.attributes.Index,
        zones: sp.attributes.Zones,
        startPlayerNumber: sp.attributes.StartPlayerNumber,
        fighterId: f?.id ?? null,
        fighterArchId: f?.archId ?? null,
        fighterIsHero: Boolean(f && isHero(f)),
        fighterName: f?.attributes.ShortName ?? null,
        fighterHealth: f ? getEffectiveIntAttr(f, 'Health', 0) : null,
        fighterMaxHealth: f ? getEffectiveIntAttr(f, 'MaxHealth', 0) : null,
        fighterOwnerId: f?.ownerId ?? null,
        fighterStatus: serializeFighterStatus(f),
        tokens: toks.map(t => ({
          id: t.id,
          name: getAttr(t, 'ShortName', 'Token'),
          archId: t.archId,
          ownerId: t.ownerId,
        })),
      };
    }),
    doors: match.doors.map(d => ({
      id: d.id,
      edges: d.attributes.Edges,
      open: getAttr(d, 'Open', true),
    })),
    players: match.players.map(p => ({
      id: p.id,
      name: p.attributes.Name,
      deckId: p.attributes.DeckID,
      team: getAttr(p, 'Team', null),
      eliminated: getAttr(p, 'Eliminated', false),
      actionsTaken: getEffectiveIntAttr(p, 'ActionsTaken', 0),
      totalActions: getEffectiveIntAttr(p, 'TotalActions', 2),
      turnBonusAttackValue: getEffectiveIntAttr(p, 'TurnBonusAttackDefenseValue', 0),
      handCount: playerHand(p)?.children.length ?? 0,
      deckCount: playerDeck(p)?.children.length ?? 0,
      discardCount: playerDiscard(p)?.children.length ?? 0,
      fighters: playerFighters(match, p).map(f => ({
        id: f.id,
        archId: f.archId,
        name: f.attributes?.ShortName ?? f.archId.split('.').pop(),
        isHero: isHero(f),
        inPlay: isInPlay(match, f),
        defeated: getAttr(f, 'Defeated', false) === true,
        health: getEffectiveIntAttr(f, 'Health', 0),
        maxHealth: getEffectiveIntAttr(f, 'MaxHealth', 0),
        move: getEffectiveIntAttr(f, 'Move', 0),
        attackType: getEffectiveIntAttr(f, 'AttackType', 0),
        status: serializeFighterStatus(f),
      })),
      hand: p.id === viewerPlayerId ? (playerHand(p)?.children ?? []).map(serializeCardSummary) : [],
      knownHand: (playerHand(p)?.children ?? [])
        .filter(card => knownHands?.get(p.id)?.has(card.id))
        .map(serializeCardSummary),
      discard: (playerDiscard(p)?.children ?? []).map(serializeCardSummary),
    })),
    logs: [...match.logs],
  };
}
