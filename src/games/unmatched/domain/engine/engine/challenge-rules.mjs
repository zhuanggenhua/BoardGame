import { verifiedRuleScenarios } from './challenges.mjs';
import { phase3Truth } from './phase3-truth.mjs';
import { fighterSpace, isAttackCard, isDefenseCard, isVersatileCard } from './queries.mjs';
import { getAttr, setAttr, playerHero, playerFighters, playerActiveFighters, playerHand, playerDeck, fightersInZoneOfFighter, adjacentFighters, getOwnerPlayer, isSidekick, isSchemeCard, hasTag, moveEntity, playerStagingArea } from './queries.mjs';

// 修饰器只在显式挑战配置下执行，普通对局沿用原规则。
export function challengeCombatBonus(match, fighter, attacking, card = null) {
  const ch = match.challenge;
  if (!ch) return 0;
  if (ch.slug === 'saltandsoil' && card) {
    const region = terrainForFighter(match, fighter);
    if (ch.difficulty === 'heroic' && fighter.ownerId === match.players[0].id) {
      const partner = playerActiveFighters(match, getOwnerPlayer(match, fighter)).some(f =>
        f !== fighter && isSidekick(f) !== isSidekick(fighter) && terrainForFighter(match, f) === region);
      if (!partner) return 0;
    }
    return Number(region === 'IsOnShip' && isAttackCard(card) || region === 'IsOnLand' && isDefenseCard(card) || region === 'IsOnBridge' && isVersatileCard(card));
  }
  if (!attacking) return 0;
  const local = fighter.ownerId === match.players[0].id, heroic = ch.difficulty === 'heroic';
  if (ch.slug === 'methodsofmadness' && local && fighter.archId.endsWith('.DrJekyll')) return 1;
  if (ch.slug === 'ropeadope') {
    const hero = playerHero(match, match.players[0]), hp = getAttr(hero, 'Health', 0);
    if (!local) return heroic && hp >= 8 ? 1 : 0;
    return hp >= (heroic ? 8 : 10) ? -1 : hp <= (heroic ? 3 : 5) ? (heroic ? 2 : 1) : 0;
  }
  return 0;
}
export function challengeIncomingDamage(match, target, source, amount, combat) {
  const ch = match.challenge;
  if (!ch) return amount;
  const local = match.players[0], hero = playerHero(match, local);
  if (ch.slug === 'coldcase' && target === playerHero(match, match.players[1])) setAttr(target, 'MinHealth', match.challengeTokens.length);
  if (ch.slug === 'highground' && combat && amount > 0 && source && terrainForFighter(match, source) === 'IsOnRooftop') amount++;
  if (ch.slug==='excaliburswrath' && target===playerHero(match,match.players[1])) {
    const values=playerActiveFighters(match,match.players[1]).filter(isSidekick).map(f=>getAttr(f,'Health',0));setAttr(target,'MinHealth',values.length?Math.min(...values):0);
  }
  if (ch.slug==='ascreechofharpies' && !combat && source===hero && match.currentPlayerId===local.id && match.currentAction===null) amount += adjacentFighters(match,target).filter(f=>f.archId.endsWith('.Harpy')).length;
  if (!combat || !source) return amount;
  if (ch.slug==='methodsofmadness' && target===hero && (ch.difficulty==='heroic'||hero.archId.endsWith('.DrJekyll'))) amount=Math.max(amount,ch.difficulty==='heroic'?3:2);
  if (ch.slug === 'wonderland' && source.ownerId === local.id && !getAttr(hero,'Big',false) && (ch.difficulty==='heroic' || source===hero)) return Math.min(1, amount);
  if (ch.slug === 'princeofthieves' && source.ownerId === local.id && amount > 0 && getAttr(target,'Health',0) > getAttr(source,'Health',0)) setAttr(source,'MaxHealth',getAttr(source,'MaxHealth',0)+1);
  if (ch.slug === 'brothersoffury' && source.ownerId===local.id && source.archId.endsWith('.Wiglaf')) return amount + getAttr(hero,'Rage',0);
  return amount;
}
function challengeTokenSpaces(match, spawnKey) {
  // 原版 ChaPlaceTokensScript 先匹配 PlaymatSpaces，再从真实格位中抽样。
  return phase3Truth.challengeTokenSpawns[spawnKey].spaces.filter(index => match.spacesByIndex.has(index));
}

export function initializeChallenge(match, config, api) {
  if (!config) return;
  if (!verifiedRuleScenarios.has(config.slug)) throw new Error(`挑战规则尚未完成：${config.slug}`);
  match.challenge = config;
  const local = match.players[0], hero = playerHero(match,local);
  match.challengeTokens = [];
  if (config.slug === 'endlessvoyage') {
    const heroic = config.difficulty === 'heroic';
    const pool = challengeTokenSpaces(match, heroic ? 'EndlessHeroic' : 'EndlessNormal');
    for (let i = 0; i < (heroic ? 6 : 4); i++) {
      const [spaceIndex] = pool.splice(match.rng.nextInt(pool.length), 1);
      match.challengeTokens.push({ kind: 'beacon', spaceIndex });
    }
    setAttr(local, 'StartingDrawAmount', 0);
    match.voyageDeck = { id: 'challenge_voyages', entityName: 'VoyageDeck', parent: null, children: [], attributes: {}, ownerId: local.id };
    match.entitiesById.set(match.voyageDeck.id, match.voyageDeck);
    for (const card of [...playerDeck(local).children].filter(c => hasTag(c, 'Voyage'))) moveEntity(card, match.voyageDeck);
    if (heroic) { api.cloneSidekick(match.players[1]); api.cloneSidekick(match.players[1]); }
  }
  if (config.slug === 'coldcase') {
    match.challengeTokens = challengeTokenSpaces(match, config.difficulty === 'heroic' ? 'ColdHeroic' : 'ColdNormal').map(spaceIndex => ({ kind: 'clue', spaceIndex }));
    setAttr(playerHero(match, match.players[1]), 'MinHealth', match.challengeTokens.length);
  }
  if (config.slug === 'bouncer' && config.difficulty === 'heroic') api.cloneSidekick(match.players[1]);
  if (config.slug === 'princeofthieves') {
    const reduction = config.difficulty === 'heroic' ? 6 : 3;
    setAttr(hero,'Health',getAttr(hero,'Health',0)-reduction); setAttr(hero,'MaxHealth',getAttr(hero,'MaxHealth',0)-reduction);
  }
  if (config.slug === 'princeofthieves' && config.difficulty === 'heroic') setAttr(local,'EliminationCondition',3);
  if (config.slug === 'barrageofarrows') for (const f of playerFighters(match,match.players[1])) setAttr(f,'AttackType',2);
  if (config.slug==='methodsofmadness') setAttr(hero,'AttackType',2);
  if (config.slug==='ascreechofharpies' && config.difficulty==='heroic') api.cloneSidekick(match.players[1]);
  if (config.slug==='excaliburswrath') for(const f of playerFighters(match,match.players[1]).filter(isSidekick)) {
    const extra=config.difficulty==='heroic'?5:3;setAttr(f,'Health',getAttr(f,'Health',0)+extra);setAttr(f,'MaxHealth',getAttr(f,'MaxHealth',0)+extra);
  }
  if (config.slug==='theturning') for(const f of playerFighters(match,local).filter(isSidekick)) {
    f.ownerId=match.players[1].id;for(const child of f.children)child.ownerId=f.ownerId;moveEntity(f,playerStagingArea(match.players[1]));
    if(config.difficulty==='heroic'){setAttr(f,'Health',getAttr(f,'Health',0)+2);setAttr(f,'MaxHealth',getAttr(f,'MaxHealth',0)+2);}
  }
  match.challengeBaseMove = new Map(match.players.flatMap(p=>playerFighters(match,p)).map(f=>[f.id,getAttr(f,'Move',0)]));
  match.challengeLocalTurns = 0;
}
export function challengeEvent(match, event, api) {
  const ch = match.challenge; if (!ch) return;
  const local = match.players[0], heroic = ch.difficulty === 'heroic', hero = playerHero(match,local);
  const hand = playerHand(local), localEvent = event.playerId===local.id;
  if (ch.slug === 'endlessvoyage' && event.event === 'PostMoveFighter') {
    const fighter = match.entitiesById.get(event.fighterId);
    if (fighter?.ownerId === local.id) claimBeacons(match, [fighter], api);
  }
  if (ch.slug === 'coldcase' && heroic && event.event === 'PostDefeat' && match.entitiesById.get(event.fighterId)?.archId.endsWith('.DrWatson')) api.enqueue([{ kind: 'challengeLose', player: local }]);
  if (event.event === 'EndOfTurn') {
    const player = match.playersById.get(event.playerId), ownHero = playerHero(match, player);
    if (ch.slug === 'castlesiege') {
      const region = terrainForFighter(match, ownHero), amount = heroic && !localEvent ? 2 : 1;
      if (region === 'IsInCourtyard') api.enqueue([{ kind: 'recover', target: ownHero, amount }]);
      if (region === 'IsOnWalls' && playerHand(player).children.length) {
        const cards = playerHand(player).children, card = cards[match.rng.nextInt(cards.length)];
        setAttr(card, 'AttackDefenseValue', getAttr(card, 'AttackDefenseValue', 0) + amount);
      }
      if (region === 'IsOutsideCastle') {
        const cards = playerDeck(player).children.filter(isSchemeCard);
        if (cards.length) api.enqueue([{ kind: 'returnToHand', player, card: cards[match.rng.nextInt(cards.length)] }]);
      }
    }
    if (localEvent && ch.slug === 'endlessvoyage') {
      claimBeacons(match, playerActiveFighters(match, local), api);
    }
    if (localEvent && ch.slug === 'coldcase') {
      const collector = heroic ? playerActiveFighters(match, local).find(f => f.archId.endsWith('.DrWatson')) : hero;
      const index = fighterSpace(match, collector)?.attributes.Index;
      match.challengeTokens = match.challengeTokens.filter(t => t.spaceIndex !== index);
      setAttr(playerHero(match, match.players[1]), 'MinHealth', match.challengeTokens.length);
    }
    if (localEvent && ch.slug === 'bouncer') {
      const amount = playerActiveFighters(match, match.players[1]).filter(f => terrainForFighter(match, f) === 'IsInsideHeorot').length;
      if (amount) api.enqueue([{ kind: 'damage', targets: [hero], amount }]);
    }
    if (localEvent && ch.slug === 'highground') api.enqueue(playerActiveFighters(match, local).filter(f => terrainForFighter(match, f) === 'IsOnRooftop').map(f => ({ kind: 'damage', targets: [f], amount: heroic ? 2 : 1 })));
  }
  if (ch.slug === 'bouncer' && event.event === 'PostDamage' && event.isCombatDamage && event.amount > 0) {
    const source = match.entitiesById.get(event.sourceId), target = match.entitiesById.get(event.fighterId);
    if (source?.ownerId === local.id && terrainForFighter(match, target) === 'IsInsideHeorot') api.enqueue([{ kind: 'freeMove', playerId: local.id, fighterIds: [target.id], range: 3 }]);
  }
  if (ch.slug==='methodsofmadness' && (event.event==='PostBecome'||event.event==='HeroPlaced')) setAttr(hero,'AttackType',hero.archId.endsWith('.DrJekyll')?2:1);
  if (ch.slug==='theturning' && event.event==='PostDefeat') {
    const fighter=match.entitiesById.get(event.fighterId), space=match.spacesByIndex.get(event.spaceIndex);
    if(fighter.archId.endsWith('.Sister') && fighter.ownerId!==local.id && space){fighter.ownerId=local.id;for(const child of fighter.children)child.ownerId=local.id;setAttr(fighter,'Health',getAttr(fighter,'MaxHealth',1));setAttr(fighter,'Defeated',false);moveEntity(fighter,space);}
  }
  if(ch.slug==='excaliburswrath' && event.event==='PostBoostAttack' && match.currentCombat?.attackerId===hero.id) match.currentCombat.challengeBoost=event.amount;
  if (event.event === 'TurnStarted'  && localEvent) {
    match.challengeLocalTurns++;
    if (ch.slug === 'flowlikewater') setAttr(local,'TotalActions',match.challengeLocalTurns%2 ? 1 : 3);
  }
  if (event.event === 'PreManeuver' && localEvent) {
    if (['vanishingpoint','emptyyourmind','flowlikewater'].includes(ch.slug)) setAttr(local,'IgnoreManeuverDraw',
      ch.slug==='vanishingpoint' || ch.slug==='emptyyourmind' && hand.children.length > (heroic?2:4) || ch.slug==='flowlikewater' && heroic && getAttr(local,'TotalActions',2)===1);
  }
  if (ch.slug==='wonderland' || ch.slug==='emptyyourmind') for (const f of playerFighters(match,local)) {
    const base = match.challengeBaseMove.get(f.id);
    const move = ch.slug==='emptyyourmind' ? base+(heroic?2:1) : getAttr(hero,'Big',false) && (heroic||f===hero) ? 1 : base;
    setAttr(f,'Move',move);
  }
  if (event.event === 'EndOfTurn' && localEvent) {
    if (ch.slug==='vanishingpoint' && !hand.children.length) api.enqueue([{kind:'draw',player:local,amount:heroic?2:4}]);
    if (ch.slug==='hideandseek') {
      const enemies = fightersInZoneOfFighter(match,hero,{hostileOnly:true});
      const near = adjacentFighters(match,hero,{hostileOnly:true});
      const effects=[];
      if (!enemies.length) effects.push({kind:'recover',target:hero,amount:1});
      const amount = heroic ? enemies.length*2 : near.length;
      if (amount) effects.push({kind:'damage',targets:[hero],amount});
      api.enqueue(effects);
    }
    if(ch.slug==='ascreechofharpies') {const count=fightersInZoneOfFighter(match,hero).filter(isSidekick).length;if(count)api.enqueue([{kind:'damage',targets:[hero],amount:heroic?count:1}]);}
    if (ch.slug==='deepintotheforest') {
      const counts = ['trio','wolfsbane','blade','pelt'].map(tag=>hand.children.filter(c=>hasTag(c,tag)).length);
      const deck = playerDeck(local), amount = Math.max(0,...counts);
      const effects=deck.children.slice(0,amount).map(card=>({kind:'discardCard',player:local,card}));
      if (heroic && deck.children.length<=amount) effects.push({kind:'challengeLose',player:local});
      api.enqueue(effects);
    }
  }
  if (event.event==='PostDamage' && event.isCombatDamage) {
    const target = match.entitiesById.get(event.targetId ?? event.fighterId);
    if(ch.slug==='methodsofmadness' && target===hero && (heroic||hero.archId.endsWith('.DrJekyll'))) api.enqueue([{kind:'become',fighter:hero,archetype:hero.archId.endsWith('.DrJekyll')?'duel.canis.data.Heroes.JekyllAndHyde.MrHyde':'duel.canis.data.Heroes.JekyllAndHyde.DrJekyll'},{kind:'setAttr',target:local,attribute:'IgnoreBecome',value:true}]);
    if (ch.slug==='brothersoffury'  && target?.ownerId===local.id && (heroic||target!==hero)) api.enqueue([{kind:'damage',targets:playerActiveFighters(match,local).filter(f=>f!==target),amount:event.amount}]);
  }
  if (event.event==='CombatCompleted') {
    const attacker = match.entitiesById.get(event.attackerId), defender = match.entitiesById.get(event.defenderId);
    if(ch.slug==='excaliburswrath' && attacker===hero && match.currentCombat?.lastCombatDamage>0 && match.currentCombat.challengeBoost>0) api.enqueue([{kind:'damage',targets:adjacentFighters(match,hero,{hostileOnly:true}).filter(f=>f!==defender),amount:match.currentCombat.challengeBoost,source:hero}]);
    if (ch.slug==='barrageofarrows'  && event.winnerId===attacker.id && getAttr(attacker,'AttackType',0)===2 && (!heroic||attacker.ownerId!==local.id||getAttr(attacker,'SpacesMovedThisTurn',0)===0)) api.enqueue([{kind:'draw',player:getOwnerPlayer(match,attacker),amount:1}]);
    if (ch.slug==='ontheropes') {
      const loser = getOwnerPlayer(match, event.winnerId===attacker.id?defender:attacker);
      if (loser===local) { const top = playerDeck(local).children[0]; if (top) setAttr(top,'AttackDefenseValue',getAttr(top,'AttackDefenseValue',0)+1); }
      else api.enqueue([{kind:'draw',player:loser,amount:1,onDrawn:cards=>{if(heroic) for(const c of cards)setAttr(c,'AttackDefenseValue',getAttr(c,'AttackDefenseValue',0)+1);return [];}}]);
    }
  }
}

function claimBeacons(match, fighters, api) {
  const occupied = new Set(fighters.map(f => fighterSpace(match, f)?.attributes.Index));
  const claimed = match.challengeTokens.filter(t => occupied.has(t.spaceIndex));
  match.challengeTokens = match.challengeTokens.filter(t => !occupied.has(t.spaceIndex));
  const effects = [];
  for (const token of claimed) {
    const cards = match.voyageDeck.children.filter(c => !effects.some(e => e.card === c));
    if (cards.length) effects.push({ kind: 'returnToHand', player: match.players[0], card: cards[match.rng.nextInt(cards.length)] });
  }
  api.enqueue(effects);
}

export function challengeAllowsAttack(match, attacker, defender) {
  if (match.challenge?.slug !== 'inhiding' || attacker.ownerId !== match.players[0].id || !defender.archId.endsWith('.RobinHood')) return true;
  if (attacker.archId.endsWith('.Bigfoot') && playerActiveFighters(match,match.players[0]).some(f=>f.archId.endsWith('.TheJackalope'))) return false;
  return !(match.challenge.difficulty==='heroic' && attacker.archId.endsWith('.TheJackalope') && playerActiveFighters(match,match.players[1]).some(f=>f.archId.endsWith('.Outlaw')));
}
export function challengePassage(match, fighter, api) {
  if (match.challenge?.slug !== 'hiddenknowledge') return;
  const owner = getOwnerPlayer(match,fighter);
  if (playerHero(match,owner)!==fighter) return;
  if (playerHand(owner).children.length>2 && !(match.challenge.difficulty==='heroic' && owner!==match.players[0])) return;
  const schemes = playerDeck(owner).children.filter(isSchemeCard);
  if (schemes.length) api.returnToHand(owner,schemes[match.rng.nextInt(schemes.length)]);
}

export function challengeCanEliminate(match, player) {
  return !(match.challenge?.slug==='theturning' && player===match.players[1] && playerActiveFighters(match,player).some(f=>f.archId.endsWith('.Sister')));
}

// 同一份已核验地形映射同时供规则和棋盘标记使用。
export function terrainForFighter(match, fighter) {
  const index = fighterSpace(match, fighter)?.attributes.Index;
  return Object.entries(phase3Truth.terrainSpaces[match.board.id] ?? {}).find(([, spaces]) => spaces.includes(index))?.[0] ?? null;
}
export function challengeSpaceMarkers(match) {
  const regions = { castlesiege: ['IsInCourtyard', 'IsOnWalls', 'IsOutsideCastle'], saltandsoil: ['IsOnShip', 'IsOnLand', 'IsOnBridge'], bouncer: ['IsInsideHeorot'], highground: ['IsOnRooftop'] };
  const terrain = phase3Truth.terrainSpaces[match.board.id] ?? {};
  return [...(match.challengeTokens ?? []), ...(regions[match.challenge?.slug] ?? []).flatMap(kind => (terrain[kind] ?? []).map(spaceIndex => ({ kind, spaceIndex })))];
}
