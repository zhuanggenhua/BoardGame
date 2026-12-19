import {
  adjacentFighters,
  adjacentSpaces,
  allTokens,
  fighterSpace,
  fightersInZoneOfFighter,
  getAdjacentSpaces,
  getAttr,
  getEffectiveIntAttr,
  getOwnerPlayer,
  hasTag,
  isAttack,
  isSpaceWithoutFighter,
  isFogToken,
  isHero,
  isInPlay,
  isSidekick,
  playerActiveFighters,
  playerDeck,
  playerDefeatedFighters,
  playerDiscard,
  playerHand,
  playerHero,
  spacesInFighterZone,
  spaceTokens,
  topDiscardCard,
} from '../queries.mjs';

export const ARCHETYPES = {
  Beowulf: 'duel.canis.data.Heroes.Beowulf.Beowulf',
  Wiglaf: 'duel.canis.data.Heroes.Beowulf.Wiglaf',
  Dracula: 'duel.canis.data.Heroes.Dracula.Dracula',
  Sister: 'duel.canis.data.Heroes.Dracula.Sister',
  DrJekyll: 'duel.canis.data.Heroes.JekyllAndHyde.DrJekyll',
  MrHyde: 'duel.canis.data.Heroes.JekyllAndHyde.MrHyde',
  LittleRed: 'duel.canis.data.Heroes.LittleRed.LittleRed',
  SherlockHolmes: 'duel.canis.data.Heroes.SherlockHolmes.SherlockHolmes',
  DrWatson: 'duel.canis.data.Heroes.SherlockHolmes.DrWatson',
  Excalibur: 'duel.canis.data.Heroes.KingArthur.Cards.Excalibur',
  FogToken: 'duel.canis.data.Heroes.InvisibleMan.Tokens.FogToken',
};

export const BASKET_ITEMS = {
  None: 0,
  Wolfsbane: 1,
  Blade: 2,
  Pelt: 3,
};

const BASKET_ITEM_TAGS = {
  [BASKET_ITEMS.Wolfsbane]: 'wolfsbane',
  [BASKET_ITEMS.Blade]: 'blade',
  [BASKET_ITEMS.Pelt]: 'pelt',
};

/**
 * 提取卡牌效果执行所需的双方实体与战斗上下文。
 */
export function getCardContext({ match, card, fighter, combat }) {
  const owner = getOwnerPlayer(match, card ?? fighter);
  const opposingPlayer = combat
    ? (owner === combat.attackingPlayer ? combat.defendingPlayer : combat.attackingPlayer)
    : (match.players.find(p => p !== owner && (getAttr(owner, 'Team', null) === null || getAttr(p, 'Team', null) !== getAttr(owner, 'Team', null))) ?? null);
  const resolvedCombat = combat ?? match.currentCombat ?? null;
  const opposingCard = resolvedCombat
    ? (owner === resolvedCombat.attackingPlayer ? resolvedCombat.defenseCard : resolvedCombat.attackCard)
    : null;
  const opposingFighter = resolvedCombat
    ? (owner === resolvedCombat.attackingPlayer ? resolvedCombat.defender : resolvedCombat.attacker)
    : null;
  const thisFighter = fighter
    ?? (resolvedCombat ? (owner === resolvedCombat.attackingPlayer ? resolvedCombat.attacker : resolvedCombat.defender) : null)
    ?? playerHero(match, owner);
  return { owner, opposingPlayer, combat: resolvedCombat, opposingCard, opposingFighter, thisFighter };
}

export function isCombatWinner(match, combat, owner) {
  if (!combat || !combat.winnerId || !owner) return false;
  const winnerEntity = match.entitiesById.get(combat.winnerId);
  return Boolean(winnerEntity && getOwnerPlayer(match, winnerEntity) === owner);
}

export function isOpposingWinner(match, combat, owner) {
  if (!combat || !combat.winnerId || !owner) return false;
  return !isCombatWinner(match, combat, owner);
}

export function fighterStartedInDifferentSpace(match, fighter) {
  if (!fighter || !isInPlay(match, fighter)) return false;
  const startIdx = getAttr(fighter, 'TurnStartSpace', null);
  const curIdx = fighterSpace(match, fighter)?.attributes.Index ?? null;
  return startIdx !== null && curIdx !== null && startIdx !== curIdx;
}

export function fighterCanLeave(fighter) {
  return Boolean(fighter && getAttr(fighter, 'CannotLeave', false) !== true);
}

export function isCardBasketItem(card, item) {
  if (!card) return false;
  if (hasTag(card, 'trio')) return true;
  const tag = BASKET_ITEM_TAGS[item];
  return Boolean(tag && hasTag(card, tag));
}

export function hasBasketItem(match, player, item) {
  const top = topDiscardCard(player);
  return isCardBasketItem(top, item);
}

export function allSpacesList(match) {
  return [...match.spacesByIndex.values()];
}

export function emptySpaces(match) {
  return allSpacesList(match).filter(isSpaceWithoutFighter);
}

export function emptySpacesInFighterZone(match, fighter) {
  return spacesInFighterZone(match, fighter).filter(isSpaceWithoutFighter);
}

export function emptyAdjacentSpaces(match, fighter) {
  const sp = fighterSpace(match, fighter);
  if (!sp) return [];
  return getAdjacentSpaces(match, sp, { ignoreClosedDoors: false }).filter(isSpaceWithoutFighter);
}

export function getPlayerFogTokens(match, player) {
  if (!player) return [];
  return allTokens(match).filter(t => isFogToken(t) && t.ownerId === player.id && t.parent?.entityName === 'Space');
}

export function emptySpacesWithoutFog(match) {
  return allSpacesList(match).filter(sp => !spaceTokens(sp).some(isFogToken));
}

export function emptyNonHeroSpacesInZone(match, space) {
  const hero = space?.children?.find(isHero);
  const base = space ? spacesInFighterZone(match, hero ?? { parent: space }) : [];
  return base.filter(isSpaceWithoutFighter);
}

export function spaceOptions(spaces) {
  return spaces.map(sp => ({
    id: sp.id,
    label: `格 #${sp.attributes.Index}`,
    spaceIndex: sp.attributes.Index,
  }));
}

export function fighterOptions(fighters) {
  return fighters.map(f => ({
    id: f.id,
    label: f.attributes.ShortName ?? f.archId.split('.').pop(),
    archetype: f.archId,
  }));
}

export function cardOptions(cards) {
  return cards.map(c => ({
    id: c.id,
    label: c.cardId,
    value: getAttr(c, 'AttackDefenseValue', null),
    boost: getAttr(c, 'BoostValue', null),
  }));
}

export function randomPickCard(match, cards) {
  if (!cards || cards.length === 0) return null;
  if (cards.length === 1) return cards[0];
  const idx = typeof match.randomInt === 'function'
    ? match.randomInt(0, cards.length)
    : Math.floor(Math.random() * cards.length);
  return cards[Math.max(0, Math.min(cards.length - 1, idx))];
}

export function hasOpposingFightersInRange(match, owner, targetSpaces) {
  const result = [];
  for (const sp of targetSpaces) {
    const f = sp.children?.find(c => c.ownerId && c.ownerId !== owner?.id && (isHero(c) || isSidekick(c)));
    if (f) result.push(f);
  }
  return result;
}

export function activeEnemiesInZoneOfFighter(match, owner, fighter) {
  return fightersInZoneOfFighter(match, fighter).filter(f => f.ownerId !== owner?.id);
}

export function opponentPlayers(match, player) {
  const team = getAttr(player, 'Team', null);
  return match.players.filter(p => p !== player && getAttr(p, 'Eliminated', false) !== true
    && (team === null || getAttr(p, 'Team', null) !== team));
}

export {
  adjacentFighters,
  adjacentSpaces,
  allTokens,
  fighterSpace,
  fightersInZoneOfFighter,
  getAdjacentSpaces,
  getAttr,
  getEffectiveIntAttr,
  getOwnerPlayer,
  hasTag,
  isAttack,
  isSpaceWithoutFighter,
  isFogToken,
  isHero,
  isInPlay,
  isSidekick,
  playerActiveFighters,
  playerDeck,
  playerDefeatedFighters,
  playerDiscard,
  playerHand,
  playerHero,
  spacesInFighterZone,
  spaceTokens,
  topDiscardCard,
};
