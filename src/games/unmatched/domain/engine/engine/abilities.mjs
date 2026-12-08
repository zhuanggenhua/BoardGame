import {
  adjacentFighters,
  fighterSpace,
  fightersInZoneOfFighter,
  getAttr,
  hasTag,
  isEmptySpace,
  isFogToken,
  isInPlay,
  isPlayable,
  playerDeck,
  playerDiscard,
  playerActiveFighters,
  playerHand,
  playerHero,
  spacesInFighterZone,
} from './queries.mjs';

const FOG_TOKEN_ARCH = 'duel.canis.data.Heroes.InvisibleMan.Tokens.FogToken';
const JEKYLL_ARCH = 'duel.canis.data.Heroes.JekyllAndHyde.DrJekyll';
const HYDE_ARCH = 'duel.canis.data.Heroes.JekyllAndHyde.MrHyde';
const HOLMES_ARCH = 'duel.canis.data.Heroes.SherlockHolmes.SherlockHolmes';
const WATSON_ARCH = 'duel.canis.data.Heroes.SherlockHolmes.DrWatson';

function makePlaceOneFogStep(fighter, owner) {
  return {
    kind: 'fn',
    run: match => {
      if (!isInPlay(match, fighter)) return [];
      const candidates = spacesInFighterZone(match, fighter).filter(isEmptySpace);
      if (candidates.length === 0) return [];
      return [
        {
          kind: 'selectEntities',
          playerId: owner.id,
          targetKind: 'space',
          promptKey: 'InTheMistSetup',
          min: 1,
          max: 1,
          options: candidates.map(s => ({ id: s.id, spaceIndex: s.attributes.Index, zones: s.attributes.Zones })),
          onSelect: selectedIds => {
            const sp = match.entitiesById.get(selectedIds[0]);
            return sp ? [{ kind: 'placeToken', archetype: FOG_TOKEN_ARCH, ownerId: owner.id, space: sp }] : [];
          },
        },
      ];
    },
  };
}

function getStagedBoostCard(match, player) {
  for (const pile of [player?.children?.find(c => c.entityName === 'ActivePile')]) {
    if (!pile) continue;
    const found = pile.children.find(c => getAttr(c, 'StagedBoost', false) === true);
    if (found) return found;
  }
  return null;
}

/**
 * 全部 22 项英雄/随从能力脚本注册（逐一对应 hero-ability-coverage.json 与伪代码）。
 */
export function registerHeroAbilities(registry) {
  // 1. Beowulf: RagingAbility1 (HeroPlaced -> +1 Rage)
  registry.registerAbility('duel.canis.data.Heroes.Beowulf.Abilities.RagingAbility1', {
    onEvent({ ability, eventName, eventData }) {
      if (eventName !== 'HeroPlaced' || eventData.playerId !== ability.ownerId) return [];
      return [{ kind: 'changeRage', fighter: ability.parent, delta: 1 }];
    },
  });

  // 2. Beowulf: RagingAbility2 (PostDamage on Beowulf -> +1 Rage, capped 3)
  registry.registerAbility('duel.canis.data.Heroes.Beowulf.Abilities.RagingAbility2', {
    onEvent({ ability, eventName, eventData }) {
      if (eventName !== 'PostDamage' || eventData.fighterId !== ability.parent?.id) return [];
      return [{ kind: 'changeRage', fighter: ability.parent, delta: 1 }];
    },
  });

  // 3. Alice: AliceSetupAbility (SidekicksPlaced -> Choose Big or Small)
  registry.registerAbility('duel.canis.data.Heroes.Alice.Abilities.AliceSetupAbility', {
    onEvent({ ability, eventName, eventData }) {
      if (eventName !== 'SidekicksPlaced' || eventData.playerId !== ability.ownerId) return [];
      return [
        {
          kind: 'choicePrompt',
          playerId: ability.ownerId,
          promptKey: 'Alice.SetupSize',
          canCancel: false,
          options: [
            { id: 'big', label: 'Big', then: [{ kind: 'changeSize', fighter: ability.parent, big: true }] },
            { id: 'small', label: 'Small', then: [{ kind: 'changeSize', fighter: ability.parent, big: false }] },
          ],
        },
      ];
    },
  });

  // 4. Alice: AliceBigAbility (PostAttack while Big -> +2 AttackValue)
  registry.registerAbility('duel.canis.data.Heroes.Alice.Abilities.AliceBigAbility', {
    onEvent({ match, ability, eventName, eventData }) {
      if (eventName !== 'PostAttack' || eventData.attackerId !== ability.parent?.id) return [];
      if (getAttr(ability.parent, 'Big', false) !== true) return [];
      const card = match.entitiesById.get(eventData.attackCardId);
      if (!card) return [];
      return [{ kind: 'modifyCombatValue', card, amount: 2, op: 'add', sortOrder: 1000, source: ability.id }];
    },
  });

  // 5. Alice: AliceSmallAbility (PostDefense while Small -> +1 DefenseValue)
  registry.registerAbility('duel.canis.data.Heroes.Alice.Abilities.AliceSmallAbility', {
    onEvent({ match, ability, eventName, eventData }) {
      if (eventName !== 'PostDefense') return [];
      if (match.currentCombat?.defenderId !== ability.parent?.id) return [];
      if (getAttr(ability.parent, 'Big', false) === true) return [];
      const card = eventData.defenseCardId ? match.entitiesById.get(eventData.defenseCardId) : null;
      if (!card) return [];
      return [{ kind: 'modifyCombatValue', card, amount: 1, op: 'add', sortOrder: 1000, source: ability.id }];
    },
  });

  // 6. Sherlock Holmes: DeductiveAbility (HeroPlaced -> Uncancellable on Holmes & Watson cards)
  registry.registerAbility('duel.canis.data.Heroes.SherlockHolmes.Abilities.DeductiveAbility', {
    onEvent({ match, ability, eventName, eventData }) {
      if (eventName !== 'HeroPlaced' || eventData.playerId !== ability.ownerId) return [];
      const owner = match.playersById.get(ability.ownerId);
      const steps = [];
      for (const pile of [playerHand(owner), playerDeck(owner)]) {
        for (const card of pile?.children ?? []) {
          const fArch = getAttr(card, 'Fighter', null);
          if (fArch === HOLMES_ARCH || fArch === WATSON_ARCH) {
            steps.push({ kind: 'setAttr', target: card, attribute: 'Uncancellable', value: true });
          }
        }
      }
      return steps;
    },
  });

  // 7. Sinbad: SevenVoyagesAbility (PostDiscard / outOfPlay -> +1 Move per Voyage in discard)
  registry.registerAbility('duel.canis.data.Heroes.Sinbad.Abilities.SevenVoyagesAbility', {
    onEvent({ ability, eventName, eventData }) {
      if (eventName !== 'PostDiscard' || eventData.playerId !== ability.ownerId) return [];
      return [{
        kind: 'fn',
        run: match => {
          const owner = match.playersById.get(ability.ownerId);
          const modID = `seven_voyages_${owner.id}`;
          const discard = playerDiscard(owner);
          const voyageCount = (discard?.children ?? []).filter(c => isPlayable(c) && hasTag(c, 'Voyage')).length;
          const updates = voyageCount > 0 ? playerActiveFighters(match, owner).map(fighter => ({
            kind: 'addMod',
            target: fighter,
            modID,
            attribute: 'Move',
            op: 'add',
            value: voyageCount,
            sortOrder: 0,
            source: ability.id,
          })) : [];
          return [{ kind: 'removeMod', modID }, ...updates];
        },
      }];
    },
  });

  // 8. Robin Hood & Outlaw: HitAndRunAbilityV2 (PostCombat as attacker if alive -> move up to 2)
  registry.registerAbility('duel.canis.data.Heroes.RobinHood.Abilities.HitAndRunAbilityV2', {
    onEvent({ match, ability, eventName, eventData }) {
      if (eventName !== 'PostCombat' || eventData.attackerId !== ability.parent?.id) return [];
      if (!isInPlay(match, ability.parent)) return [];
      return [
        {
          kind: 'freeMove',
          playerId: ability.ownerId,
          fighterIds: [ability.parent.id],
          range: 2,
          mandatoryMove: false,
          promptKey: 'HitAndRun',
        },
      ];
    },
  });

  // 9. Muhammad Ali: ABeautifulSwingSetupAbility (HeroPlaced -> Butterfly stance)
  registry.registerAbility('duel.canis.data.Heroes.MuhammadAli.Abilities.ABeautifulSwingSetupAbility', {
    onEvent({ ability, eventName, eventData }) {
      if (eventName !== 'HeroPlaced' || eventData.playerId !== ability.ownerId) return [];
      return [{ kind: 'changeStance', fighter: ability.parent, butterfly: true }];
    },
  });

  // 10. Muhammad Ali: ABeautifulSwingChangeAbility (CombatCompleted where Ali attacked & won -> toggle stance)
  registry.registerAbility('duel.canis.data.Heroes.MuhammadAli.Abilities.ABeautifulSwingChangeAbility', {
    onEvent({ ability, eventName, eventData }) {
      if (eventName !== 'CombatCompleted') return [];
      if (eventData.attackerId !== ability.parent?.id) return [];
      if (eventData.winnerId !== ability.parent?.id) return [];
      return [{ kind: 'changeStance', fighter: ability.parent, stance: 'toggle' }];
    },
  });

  // 11. Muhammad Ali: StingAbility (PostAttack while in Bee stance -> +2 AttackValue)
  registry.registerAbility('duel.canis.data.Heroes.MuhammadAli.Abilities.StingAbility', {
    onEvent({ match, ability, eventName, eventData }) {
      if (eventName !== 'PostAttack' || eventData.attackerId !== ability.parent?.id) return [];
      if (getAttr(ability.parent, 'Butterfly', true) !== false) return [];
      const card = match.entitiesById.get(eventData.attackCardId);
      if (!card) return [];
      return [{ kind: 'modifyCombatValue', card, amount: 2, op: 'add', sortOrder: 1000, source: ability.id }];
    },
  });

  // 12. Medusa: KillerGazeAbility (TurnStarted -> deal 1 damage to opposing fighter in Medusa's zone)
  registry.registerAbility('duel.canis.data.Heroes.Medusa.Abilities.KillerGazeAbility', {
    onEvent({ match, ability, eventName, eventData }) {
      if (eventName !== 'TurnStarted' || eventData.playerId !== ability.ownerId) return [];
      if (!isInPlay(match, ability.parent)) return [];
      const targets = fightersInZoneOfFighter(match, ability.parent, { hostileOnly: true });
      if (targets.length === 0) return [];
      return [
        {
          kind: 'selectEntities',
          playerId: ability.ownerId,
          targetKind: 'fighter',
          promptKey: 'KillerGaze',
          min: 0,
          max: 1,
          options: targets.map(t => ({
            id: t.id,
            name: getAttr(t, 'ShortName', 'Fighter'),
            health: getAttr(t, 'Health', 0),
          })),
          onSelect: selectedIds => {
            if (!selectedIds?.length) return [];
            const t = match.entitiesById.get(selectedIds[0]);
            return t ? [{ kind: 'damage', targets: [t], amount: 1, isCombatDamage: false, source: ability.parent }] : [];
          },
        },
      ];
    },
  });

  // 13. King Arthur: ConvictionAttackAbility (PostAttack by Arthur -> optional stage Boost card from hand)
  registry.registerAbility('duel.canis.data.Heroes.KingArthur.Abilities.ConvictionAttackAbility', {
    onEvent({ match, ability, eventName, eventData }) {
      if (eventName !== 'PostAttack' || eventData.attackerId !== ability.parent?.id) return [];
      const owner = match.playersById.get(ability.ownerId);
      const handCards = (playerHand(owner)?.children ?? []).filter(
        c => isPlayable(c) && c.id !== eventData.attackCardId && typeof getAttr(c, 'BoostValue', null) === 'number',
      );
      if (handCards.length === 0) return [];
      return [
        {
          kind: 'selectEntities',
          playerId: ability.ownerId,
          targetKind: 'card',
          promptKey: 'Conviction.StageBoost',
          min: 0,
          max: 1,
          options: handCards.map(c => ({
            id: c.id,
            cardName: c.cardId,
            boostValue: getAttr(c, 'BoostValue', 0),
          })),
          onSelect: selectedIds => {
            if (!selectedIds?.length) return [];
            const card = match.entitiesById.get(selectedIds[0]);
            if (!card) return [];
            return [
              { kind: 'stageBoost', player: owner, card, fighter: ability.parent },
              { kind: 'setAttr', target: ability.parent, attribute: 'HasConviction', value: true },
            ];
          },
        },
      ];
    },
  });

  // 14. King Arthur: ConvictionBoostAbility (ImmediateCombatEffects / Cancelled -> resolve staged boost)
  registry.registerAbility('duel.canis.data.Heroes.KingArthur.Abilities.ConvictionBoostAbility', {
    onEvent({ match, ability, eventName, eventData }) {
      if (eventName !== 'ImmediateCombatEffects' && eventName !== 'Cancelled') return [];
      const combat = match.currentCombat;
      if (!combat || combat.attackerId !== ability.parent?.id) return [];
      if (eventName === 'Cancelled' && eventData.cardId !== combat.attackCardId) return [];
      return [{
        kind: 'fn',
        run: current => {
          if (combat._convictionApplied) return [];
          const owner = current.playersById.get(ability.ownerId);
          const stagedBoost = getStagedBoostCard(current, owner);
          if (!stagedBoost) return [];
          combat._convictionApplied = true;
          const atkCard = combat.attackCard;
          const isCancelled = getAttr(atkCard, 'Cancelled', false) === true;
          const isExcalibur = atkCard.archId === 'duel.canis.data.Heroes.KingArthur.Cards.Excalibur';
          const steps = [{ kind: 'setAttr', target: ability.parent, attribute: 'HasConviction', value: null }];
          if (!isCancelled || isExcalibur) {
            steps.unshift({
              kind: 'boostCombatCard',
              boostCard: stagedBoost,
              targetCard: atkCard,
              discardSource: false,
              player: owner,
            });
          }
          return steps;
        },
      }];
    },
  });

  // 15. Jekyll & Hyde: StartTurnChooseBecomeAbility (TurnStarted -> Choose DrJekyll or MrHyde unless IgnoreBecome)
  registry.registerAbility('duel.canis.data.Heroes.JekyllAndHyde.Abilities.StartTurnChooseBecomeAbility', {
    onEvent({ match, ability, eventName, eventData }) {
      if (eventName !== 'TurnStarted' || eventData.playerId !== ability.ownerId) return [];
      if (!isInPlay(match, ability.parent)) return [];
      const owner = match.playersById.get(ability.ownerId);
      if (getAttr(owner, 'IgnoreBecome', false) === true) {
        return [{ kind: 'setAttr', target: owner, attribute: 'IgnoreBecome', value: null }];
      }
      return [
        {
          kind: 'choicePrompt',
          playerId: ability.ownerId,
          promptKey: 'JekyllAndHyde.Become',
          canCancel: false,
          options: [
            { id: 'jekyll', label: 'Dr. Jekyll', then: [{ kind: 'become', fighter: ability.parent, archetype: JEKYLL_ARCH }] },
            { id: 'hyde', label: 'Mr. Hyde', then: [{ kind: 'become', fighter: ability.parent, archetype: HYDE_ARCH }] },
          ],
        },
        { kind: 'setAttr', target: owner, attribute: 'IgnoreBecome', value: null },
      ];
    },
  });

  // 16. Jekyll & Hyde: TheSerumManeuverAbility (PostManeuver while MrHyde -> 1 damage to MrHyde)
  registry.registerAbility('duel.canis.data.Heroes.Shared.Abilities.TheSerumManeuverAbility', {
    onEvent({ match, ability, eventName, eventData }) {
      if (eventName !== 'PostManeuver' || eventData.playerId !== ability.ownerId) return [];
      if (ability.parent?.archId !== HYDE_ARCH || !isInPlay(match, ability.parent)) return [];
      return [{ kind: 'damage', targets: [ability.parent], amount: 1, isCombatDamage: false, source: ability.parent }];
    },
  });

  // 17. Invisible Man: InTheMistSetupAbility (HeroPlaced -> place 3 FogTokens in zone empty spaces)
  registry.registerAbility('duel.canis.data.Heroes.InvisibleMan.Abilities.InTheMistSetupAbility', {
    onEvent({ match, ability, eventName, eventData }) {
      if (eventName !== 'HeroPlaced' || eventData.playerId !== ability.ownerId) return [];
      const owner = match.playersById.get(ability.ownerId);
      return [
        makePlaceOneFogStep(ability.parent, owner),
        makePlaceOneFogStep(ability.parent, owner),
        makePlaceOneFogStep(ability.parent, owner),
      ];
    },
  });

  // 18. Invisible Man: InTheMistAbility1 (PostDefense on Fog space -> +1 DefenseValue)
  registry.registerAbility('duel.canis.data.Heroes.InvisibleMan.Abilities.InTheMistAbility1', {
    onEvent({ match, ability, eventName, eventData }) {
      if (eventName !== 'PostDefense' || match.currentCombat?.defenderId !== ability.parent?.id) return [];
      const card = eventData.defenseCardId ? match.entitiesById.get(eventData.defenseCardId) : null;
      if (!card) return [];
      const sp = fighterSpace(match, ability.parent);
      if (!sp?.children?.some(isFogToken)) return [];
      return [{ kind: 'modifyCombatValue', card, amount: 1, op: 'add', sortOrder: 1000, source: ability.id }];
    },
  });

  // 19. Invisible Man: InTheMistAbility2 (HeroPlaced -> MovesBetweenFog = true)
  registry.registerAbility('duel.canis.data.Heroes.InvisibleMan.Abilities.InTheMistAbility2', {
    onEvent({ ability, eventName, eventData }) {
      if (eventName !== 'HeroPlaced' || eventData.playerId !== ability.ownerId) return [];
      return [{ kind: 'setAttr', target: ability.parent, attribute: 'MovesBetweenFog', value: true }];
    },
  });

  // 20. Dracula: BloodthirstyAbility (TurnStarted -> optionally deal 1 damage to adjacent fighter; if dealt, draw 1)
  registry.registerAbility('duel.canis.data.Heroes.Dracula.Abilities.BloodthirstyAbility', {
    onEvent({ match, ability, eventName, eventData }) {
      if (eventName !== 'TurnStarted' || eventData.playerId !== ability.ownerId) return [];
      if (!isInPlay(match, ability.parent)) return [];
      const owner = match.playersById.get(ability.ownerId);
      const adjacent = adjacentFighters(match, ability.parent, { hostileOnly: false });
      if (adjacent.length === 0) return [];
      return [
        {
          kind: 'selectEntities',
          playerId: ability.ownerId,
          targetKind: 'fighter',
          promptKey: 'PromptBuilders.DamageFighter',
          min: 0,
          max: 1,
          options: adjacent.map(t => ({
            id: t.id,
            name: getAttr(t, 'ShortName', 'Fighter'),
            ownerId: t.ownerId,
            health: getAttr(t, 'Health', 0),
          })),
          onSelect: selectedIds => {
            if (!selectedIds?.length) return [];
            const t = match.entitiesById.get(selectedIds[0]);
            if (!t) return [];
            return [
              { kind: 'damage', targets: [t], amount: 1, isCombatDamage: false, source: ability.parent },
              {
                kind: 'fn',
                run: m => (m.gameOver ? [] : [{ kind: 'draw', player: owner, amount: 1, source: ability.parent }]),
              },
            ];
          },
        },
      ];
    },
  });

  // 21. Bruce Lee: FleetFootAbility (EndOfTurn -> move Bruce Lee up to 1 space)
  registry.registerAbility('duel.canis.data.Heroes.BruceLee.Abilities.FleetFootAbility', {
    onEvent({ match, ability, eventName, eventData }) {
      if (eventName !== 'EndOfTurn' || eventData.playerId !== ability.ownerId) return [];
      if (!isInPlay(match, ability.parent)) return [];
      return [
        {
          kind: 'freeMove',
          playerId: ability.ownerId,
          fighterIds: [ability.parent.id],
          range: 1,
          mandatoryMove: false,
          promptKey: 'FleetOfFoot',
        },
      ];
    },
  });

  // 22. Bigfoot: LonerByNatureAbility (EndOfTurn when no opposing fighter in zone -> optional Draw 1)
  registry.registerAbility('duel.canis.data.Heroes.Bigfoot.Abilities.LonerByNatureAbility', {
    onEvent({ match, ability, eventName, eventData }) {
      if (eventName !== 'EndOfTurn' || eventData.playerId !== ability.ownerId) return [];
      if (!isInPlay(match, ability.parent)) return [];
      if (fightersInZoneOfFighter(match, ability.parent, { hostileOnly: true }).length > 0) return [];
      const owner = match.playersById.get(ability.ownerId);
      return [
        {
          kind: 'choicePrompt',
          playerId: ability.ownerId,
          promptKey: 'Bigfoot.LonerByNature',
          canCancel: false,
          options: [
            { id: 'yes', label: 'Draw 1 card', then: [{ kind: 'draw', player: owner, amount: 1, source: ability.parent }] },
            { id: 'no', label: 'Skip', then: [] },
          ],
        },
      ];
    },
  });
}
