import {
  ARCHETYPES,
  adjacentFighters,
  allSpacesList,
  cardOptions,
  emptyAdjacentSpaces,
  emptySpacesInFighterZone,
  fighterCanLeave,
  fighterOptions,
  fighterSpace,
  fighterStartedInDifferentSpace,
  fightersInZoneOfFighter,
  getAttr,
  getCardContext,
  hasTag,
  isCombatWinner,
  isHero,
  isInPlay,
  opponentPlayers,
  playerActiveFighters,
  playerDefeatedFighters,
  playerDiscard,
  playerHand,
  playerHero,
  randomPickCard,
  spaceOptions,
  spacesInFighterZone,
} from './helpers.mjs';

/**
 * 注册通用共享 Convention 卡牌效果脚本 [0]..[31]（对应 convention-effect-pseudocode 前 32 类）。
 */
export function registerConventions(registry) {
  const reg = (name, def) => registry.registerCardScript(`duel.canis.scripts.actions.${name}`, def);

  // [0] CancelScript: Immediate 取消对手卡牌全部效果
  reg('CancelScript', {
    timings: {
      Immediate: ctx => {
        const { opposingCard } = getCardContext(ctx);
        return opposingCard ? [{ kind: 'cancelCard', target: opposingCard, source: ctx.card }] : [];
      },
    },
  });

  // [1] DrawAfterScript: AfterCombat 己方抽 Ability.DrawAmount 张
  reg('DrawAfterScript', {
    timings: {
      AfterCombat: ctx => {
        const { owner } = getCardContext(ctx);
        const amount = ctx.abilityData?.DrawAmount ?? 1;
        return owner ? [{ kind: 'draw', player: owner, amount, source: ctx.card }] : [];
      },
    },
  });

  // [2] MoveFighterAfterScript: AfterCombat 己方战斗者自由移动 Ability.Move 步（可选穿敌）
  reg('MoveFighterAfterScript', {
    timings: {
      AfterCombat: ctx => {
        const { owner, thisFighter } = getCardContext(ctx);
        if (!owner || !thisFighter || !isInPlay(ctx.match, thisFighter) || !fighterCanLeave(thisFighter)) return [];
        return [{
          kind: 'freeMove',
          playerId: owner.id,
          fighterIds: [thisFighter.id],
          range: ctx.abilityData?.Move ?? 0,
          throughEnemies: ctx.abilityData?.MovesThroughEnemies ? true : null,
          mandatoryMove: false,
          promptKey: 'PromptBuilders.MoveFighterAfter',
        }];
      },
    },
  });

  // [3] GainActionSchemeScript: Scheme 获得 Ability.ActionsAmount 点行动
  reg('GainActionSchemeScript', {
    timings: {
      Scheme: ctx => {
        const { owner } = getCardContext(ctx);
        const amount = ctx.abilityData?.ActionsAmount ?? 1;
        return owner ? [{ kind: 'addActions', player: owner, amount, source: ctx.card }] : [];
      },
    },
  });

  // [4] GainActionAfterScript: AfterCombat 获得 Ability.ActionsAmount 点行动
  reg('GainActionAfterScript', {
    timings: {
      AfterCombat: ctx => {
        const { owner } = getCardContext(ctx);
        const amount = ctx.abilityData?.ActionsAmount ?? 1;
        return owner ? [{ kind: 'addActions', player: owner, amount, source: ctx.card }] : [];
      },
    },
  });

  // [5] RegroupScript: AfterCombat 若你赢得战斗抽 2，否则抽 1
  reg('RegroupScript', {
    timings: {
      AfterCombat: ctx => {
        const { owner, combat } = getCardContext(ctx);
        if (!owner) return [];
        const amount = isCombatWinner(ctx.match, combat, owner) ? 2 : 1;
        return [{ kind: 'draw', player: owner, amount, source: ctx.card }];
      },
    },
  });

  // [6] VictoryMoveCombatantScript: AfterCombat 获胜时可选一名在场的参战战士移动
  reg('VictoryMoveCombatantScript', {
    timings: {
      AfterCombat: ctx => {
        const { owner, combat } = getCardContext(ctx);
        if (!owner || !combat || !isCombatWinner(ctx.match, combat, owner)) return [];
        const movable = [combat.attacker, combat.defender].filter(
          f => f && isInPlay(ctx.match, f) && fighterCanLeave(f),
        );
        if (movable.length === 0) return [];
        const range = ctx.abilityData?.Move ?? 2;
        return [{
          kind: 'selectEntities',
          playerId: owner.id,
          targetKind: 'fighter',
          promptKey: 'PromptBuilders.ChooseOptionalFighterToMove',
          min: 1,
          max: 1,
          canSkip: true,
          options: fighterOptions(movable),
          onSelect: ([fid]) => [{
            kind: 'freeMove',
            playerId: owner.id,
            fighterIds: [fid],
            range,
            mandatoryMove: false,
            promptKey: 'PromptBuilders.MoveFighter',
          }],
        }];
      },
    },
  });

  // [7] ModifyValueForDiscardedSubtypeScript: DuringCombat 每有一张弃牌堆中的 Voyage 卡 +1 战力
  reg('ModifyValueForDiscardedSubtypeScript', {
    timings: {
      DuringCombat: ctx => {
        const { owner } = getCardContext(ctx);
        if (!owner) return [];
        const discard = playerDiscard(owner)?.children ?? [];
        const voyageCount = discard.filter(c => hasTag(c, 'Voyage')).length;
        if (voyageCount <= 0) return [];
        return [{
          kind: 'modifyCombatValue',
          card: ctx.card,
          amount: voyageCount,
          op: 'add',
          source: ctx.card,
        }];
      },
    },
  });

  // [8] MomentousShiftScript: DuringCombat 若己方参战角色本回合移动过不同格，战力改为 Ability.AttackDefenseValue (5)
  reg('MomentousShiftScript', {
    timings: {
      DuringCombat: ctx => {
        const { thisFighter } = getCardContext(ctx);
        if (!thisFighter || !fighterStartedInDifferentSpace(ctx.match, thisFighter)) return [];
        return [{
          kind: 'modifyCombatValue',
          card: ctx.card,
          amount: ctx.abilityData?.AttackDefenseValue ?? 5,
          op: 'set',
          source: ctx.card,
        }];
      },
    },
  });

  // [9] RecoverSchemeScript: Scheme 己方英雄回复 Ability.RecoverAmount 生命
  reg('RecoverSchemeScript', {
    timings: {
      Scheme: ctx => {
        const { owner } = getCardContext(ctx);
        const hero = playerHero(ctx.match, owner);
        return hero ? [{ kind: 'recover', target: hero, amount: ctx.abilityData?.RecoverAmount ?? 1, source: ctx.card }] : [];
      },
    },
  });

  // [10] DrawSchemeScript: Scheme 己方抽 Ability.DrawAmount 张
  reg('DrawSchemeScript', {
    timings: {
      Scheme: ctx => {
        const { owner } = getCardContext(ctx);
        return owner ? [{ kind: 'draw', player: owner, amount: ctx.abilityData?.DrawAmount ?? 1, source: ctx.card }] : [];
      },
    },
  });

  // [11] MoveHeroSchemeScript: Scheme 己方英雄自由移动 Ability.Move 步
  reg('MoveHeroSchemeScript', {
    timings: {
      Scheme: ctx => {
        const { owner } = getCardContext(ctx);
        const hero = playerHero(ctx.match, owner);
        if (!hero || !isInPlay(ctx.match, hero) || !fighterCanLeave(hero)) return [];
        return [{
          kind: 'freeMove',
          playerId: owner.id,
          fighterIds: [hero.id],
          range: ctx.abilityData?.Move ?? 0,
          mandatoryMove: false,
          promptKey: 'PromptBuilders.MoveHeroScheme',
        }];
      },
    },
  });

  // [12] ToggleSizeAfterScript: AfterCombat 切换爱丽丝 Big/Small 状态
  reg('ToggleSizeAfterScript', {
    timings: {
      AfterCombat: ctx => {
        const { owner } = getCardContext(ctx);
        const hero = playerHero(ctx.match, owner);
        if (!hero) return [];
        const curBig = getAttr(hero, 'Big', true) === true;
        return [{ kind: 'changeSize', fighter: hero, big: !curBig }];
      },
    },
  });

  // [13] AfterCombatEffects 以匹配该牌的参战者为事件来源，强制切换形态。
  reg('ToggleBecomeAfterScript', {
    timings: {
      AfterCombat: ctx => {
        const { thisFighter: target } = getCardContext(ctx);
        if (!target || ![ARCHETYPES.DrJekyll, ARCHETYPES.MrHyde].includes(target.archId)) return [];
        const isJekyll = target.archId === ARCHETYPES.DrJekyll;
        return [{
          kind: 'become',
          fighter: target,
          archetype: isJekyll ? ARCHETYPES.MrHyde : ARCHETYPES.DrJekyll,
        }];
      },
    },
  });

  // [14] MoveFighterSchemeScript: Scheme 行动者自由移动 Ability.Move 步（支持穿敌）
  reg('MoveFighterSchemeScript', {
    timings: {
      Scheme: ctx => {
        const { owner, thisFighter } = getCardContext(ctx);
        if (!owner || !thisFighter || !isInPlay(ctx.match, thisFighter) || !fighterCanLeave(thisFighter)) return [];
        return [{
          kind: 'freeMove',
          playerId: owner.id,
          fighterIds: [thisFighter.id],
          range: ctx.abilityData?.Move ?? 0,
          throughEnemies: ctx.abilityData?.MovesThroughEnemies ? true : null,
          mandatoryMove: false,
          promptKey: 'PromptBuilders.MoveFighterScheme',
        }];
      },
    },
  });

  // [15] DamageOpposingAfterScript: AfterCombat 对敌方参战角色造成 Ability.DamageAmount 伤害
  reg('DamageOpposingAfterScript', {
    timings: {
      AfterCombat: ctx => {
        const { thisFighter, opposingFighter } = getCardContext(ctx);
        if (!opposingFighter || !isInPlay(ctx.match, opposingFighter)) return [];
        return [{
          kind: 'damage',
          targets: [opposingFighter],
          amount: ctx.abilityData?.DamageAmount ?? 1,
          isCombatDamage: false,
          source: thisFighter ?? ctx.card,
        }];
      },
    },
  });

  // [16] DiscardRandomAfterScript: AfterCombat 随机弃掉对手 Ability.DiscardAmount 张手牌
  reg('DiscardRandomAfterScript', {
    timings: {
      AfterCombat: ctx => {
        const { opposingPlayer } = getCardContext(ctx);
        if (!opposingPlayer) return [];
        const count = ctx.abilityData?.DiscardAmount ?? 1;
        const steps = [];
        for (let i = 0; i < count; i++) {
          steps.push({
            kind: 'fn',
            run: match => {
              const picked = randomPickCard(match, playerHand(opposingPlayer)?.children ?? []);
              return picked ? [{ kind: 'discardCard', player: opposingPlayer, card: picked }] : [];
            },
          });
        }
        return steps;
      },
    },
  });

  // [17] VictorDrawScript: AfterCombat 若你赢了战斗则抽 Ability.DrawAmount 张
  reg('VictorDrawScript', {
    timings: {
      AfterCombat: ctx => {
        const { owner, combat } = getCardContext(ctx);
        if (!owner || !isCombatWinner(ctx.match, combat, owner)) return [];
        return [{ kind: 'draw', player: owner, amount: ctx.abilityData?.DrawAmount ?? 1, source: ctx.card }];
      },
    },
  });

  // [18] AmbushScript: DuringCombat 从对手手牌随机弃 1 张并将该卡 BoostValue 加到本卡战力
  reg('AmbushScript', {
    timings: {
      DuringCombat: ctx => {
        const { opposingPlayer } = getCardContext(ctx);
        if (!opposingPlayer) return [];
        const chosen = randomPickCard(ctx.match, playerHand(opposingPlayer)?.children ?? []);
        if (!chosen) return [];
        return [{
          kind: 'boostCombatCard',
          boostCard: chosen,
          targetCard: ctx.card,
          discardSource: true,
          player: opposingPlayer,
        }];
      },
    },
  });

  // [19] ResurrectSchemeScript: Scheme 在己方行动者所在区域空格复活一名阵亡随从（生命回满，随从 MaxHealth）
  reg('ResurrectSchemeScript', {
    timings: {
      Scheme: ctx => {
        const { owner, thisFighter } = getCardContext(ctx);
        if (!owner || !thisFighter) return [];
        // 同一张牌的前一个能力可能先移动战士，目标区域须在复活步骤开始时计算。
        return [{
          kind: 'fn',
          run: match => {
            if (!isInPlay(match, thisFighter)) return [];
            const defeated = playerDefeatedFighters(match, owner);
            if (defeated.length === 0) return [];
            const candidateSpaces = emptySpacesInFighterZone(match, thisFighter);
            if (candidateSpaces.length === 0) return [];
            return [{
              kind: 'selectEntities',
              playerId: owner.id,
              targetKind: 'space',
              promptKey: 'PromptBuilders.ChooseResurrect',
              min: 1,
              max: 1,
              options: spaceOptions(candidateSpaces),
              onSelect: ([spaceId], current) => {
                const sp = current.entitiesById.get(spaceId);
                const targetFighter = defeated[0];
                if (!sp || !targetFighter) return [];
                const maxHp = getAttr(targetFighter, 'MaxHealth', 1);
                return [{ kind: 'resurrectFighter', fighter: targetFighter, space: sp, health: maxHp }];
              },
            }];
          },
        }];
      },
    },
  });

  // [20] BoostAttackScript: DuringCombat 可选弃 1 张手牌为本卡加 Boost 值
  reg('BoostAttackScript', {
    timings: {
      DuringCombat: ctx => {
        const { owner } = getCardContext(ctx);
        const hand = playerHand(owner)?.children ?? [];
        if (hand.length === 0) return [];
        return [{
          kind: 'selectEntities',
          playerId: owner.id,
          targetKind: 'card',
          promptKey: 'PromptBuilders.BoostAttack',
          min: 0,
          max: 1,
          options: cardOptions(hand),
          onSelect: ([cid], match) => {
            if (!cid) return [];
            const boostCard = match.entitiesById.get(cid);
            return boostCard
              ? [{ kind: 'boostCombatCard', boostCard, targetCard: ctx.card, discardSource: true, player: owner }]
              : [];
          },
        }];
      },
    },
  });

  // [21] DiscardAfterScript: AfterCombat 对手自选弃置 Ability.DiscardAmount 张手牌
  reg('DiscardAfterScript', {
    timings: {
      AfterCombat: ctx => {
        const { opposingPlayer } = getCardContext(ctx);
        if (!opposingPlayer) return [];
        const hand = playerHand(opposingPlayer)?.children ?? [];
        const req = Math.min(hand.length, ctx.abilityData?.DiscardAmount ?? 1);
        if (req <= 0) return [];
        return [{
          kind: 'selectEntities',
          playerId: opposingPlayer.id,
          targetKind: 'card',
          promptKey: 'PromptBuilders.Discard',
          min: req,
          max: req,
          options: cardOptions(hand),
          onSelect: (selectedIds, match) => selectedIds.map(cid => ({
            kind: 'discardCard',
            player: opposingPlayer,
            card: match.entitiesById.get(cid),
          })),
        }];
      },
    },
  });

  // [22] DamageAdjacentAfterScript: AfterCombat 选 1 名与己方参战者相邻的战斗者造成 Ability.DamageAmount 伤害
  reg('DamageAdjacentAfterScript', {
    timings: {
      AfterCombat: ctx => {
        const { owner, thisFighter } = getCardContext(ctx);
        if (!owner || !thisFighter || !isInPlay(ctx.match, thisFighter)) return [];
        const adj = adjacentFighters(ctx.match, thisFighter);
        if (adj.length === 0) return [];
        const amount = ctx.abilityData?.DamageAmount ?? 1;
        return [{
          kind: 'selectEntities',
          playerId: owner.id,
          targetKind: 'fighter',
          promptKey: 'PromptBuilders.DamageFighter',
          min: 1,
          max: 1,
          options: fighterOptions(adj),
          onSelect: ([fid], match) => {
            const target = match.entitiesById.get(fid);
            return target
              ? [{ kind: 'damage', targets: [target], amount, isCombatDamage: false, source: thisFighter }]
              : [];
          },
        }];
      },
    },
  });

  // [23] ToggleSizeSchemeScript: Scheme 切换爱丽丝 Big/Small
  reg('ToggleSizeSchemeScript', {
    timings: {
      Scheme: ctx => {
        const { owner } = getCardContext(ctx);
        const hero = playerHero(ctx.match, owner);
        if (!hero) return [];
        const curBig = getAttr(hero, 'Big', true) === true;
        return [{ kind: 'changeSize', fighter: hero, big: !curBig }];
      },
    },
  });

  // [24] DisengageScript: AfterCombat 可将己方参战者放置到同区其他空格
  reg('DisengageScript', {
    timings: {
      AfterCombat: ctx => {
        const { owner, thisFighter } = getCardContext(ctx);
        if (!owner || !thisFighter || !isInPlay(ctx.match, thisFighter) || !fighterCanLeave(thisFighter)) return [];
        const spaces = emptySpacesInFighterZone(ctx.match, thisFighter);
        if (spaces.length === 0) return [];
        return [{
          kind: 'selectEntities',
          playerId: owner.id,
          targetKind: 'space',
          promptKey: 'PromptBuilders.PlaceThisFighterInZone',
          min: 1,
          max: 1,
          canSkip: true,
          options: spaceOptions(spaces),
          onSelect: ([sid], match) => {
            const sp = match.entitiesById.get(sid);
            return sp ? [{ kind: 'moveFighterDirect', fighter: thisFighter, space: sp }] : [];
          },
        }];
      },
    },
  });

  // [25] JackalopeHornsScript: Scheme 选择 1 名与 Jackalope 相邻的战斗者造成 DamageAmount(2) 伤害
  // （注：卡牌第一能力 MoveFighterSchemeScript 已先执行 5 步穿敌移动）
  reg('JackalopeHornsScript', {
    timings: {
      Scheme: ctx => {
        const { owner, thisFighter } = getCardContext(ctx);
        if (!owner || !thisFighter) return [];
        return [{ kind: 'fn', run: match => {
          if (!isInPlay(match, thisFighter)) return [];
          const adj = adjacentFighters(match, thisFighter);
          if (adj.length === 0) return [];
          const amount = ctx.abilityData?.DamageAmount ?? 2;
          return [{
            kind: 'selectEntities',
            playerId: owner.id,
            targetKind: 'fighter',
            promptKey: 'PromptBuilders.DamageFighter',
            min: 1,
            max: 1,
            options: fighterOptions(adj),
            onSelect: ([fid], current) => {
              const target = current.entitiesById.get(fid);
              return target
                ? [{ kind: 'damage', targets: [target], amount, isCombatDamage: false, source: thisFighter }]
                : [];
            },
          }];
        } }];
      },
    },
  });

  // [26] VictorDamageAdjacentScript: AfterCombat 若你赢了战斗，对所有与己方参战者相邻的战斗者各造成 1 伤害
  reg('VictorDamageAdjacentScript', {
    timings: {
      AfterCombat: ctx => {
        const { owner, combat, thisFighter } = getCardContext(ctx);
        if (!owner || !thisFighter || !isInPlay(ctx.match, thisFighter) || !isCombatWinner(ctx.match, combat, owner)) return [];
        const targets = adjacentFighters(ctx.match, thisFighter);
        if (targets.length === 0) return [];
        return [{
          kind: 'damage',
          targets,
          amount: ctx.abilityData?.DamageAmount ?? 1,
          isCombatDamage: false,
          source: thisFighter,
        }];
      },
    },
  });

  // [27] BeLikeWaterScript: AfterCombat 从弃牌堆选 1 张含 JeetKuneDo 标签的卡返回手牌
  reg('BeLikeWaterScript', {
    timings: {
      AfterCombat: ctx => {
        const { owner } = getCardContext(ctx);
        if (!owner) return [];
        const eligible = (playerDiscard(owner)?.children ?? []).filter(c => hasTag(c, 'JeetKuneDo'));
        if (eligible.length === 0) return [];
        return [{
          kind: 'selectEntities',
          playerId: owner.id,
          targetKind: 'card',
          promptKey: 'PromptBuilders.ReturnCard',
          min: 1,
          max: 1,
          options: cardOptions(eligible),
          onSelect: ([cid], match) => {
            if (!cid) return [];
            const targetCard = match.entitiesById.get(cid);
            return targetCard ? [{ kind: 'returnToHand', player: owner, card: targetCard }] : [];
          },
        }];
      },
    },
  });

  // [28] BringItOnScript: Scheme 将一名与行动者同区的敌方战斗者放置到行动者相邻空格
  reg('BringItOnScript', {
    timings: {
      Scheme: ctx => {
        const { owner, thisFighter } = getCardContext(ctx);
        if (!owner || !thisFighter || !isInPlay(ctx.match, thisFighter)) return [];
        const enemyIds = new Set(opponentPlayers(ctx.match, owner).map(player => player.id));
        const zoneEnemies = fightersInZoneOfFighter(ctx.match, thisFighter).filter(f => enemyIds.has(f.ownerId));
        if (zoneEnemies.length === 0) return [];
        return [{
          kind: 'selectEntities',
          playerId: owner.id,
          targetKind: 'fighter',
          promptKey: 'PromptBuilders.BringItOn',
          min: 1,
          max: 1,
          options: fighterOptions(zoneEnemies),
          onSelect: ([fid], match) => {
            const targetFighter = match.entitiesById.get(fid);
            const destSpaces = emptyAdjacentSpaces(match, thisFighter);
            if (!targetFighter || !fighterCanLeave(targetFighter) || destSpaces.length === 0) return [];
            return [{
              kind: 'selectEntities',
              playerId: owner.id,
              targetKind: 'space',
              promptKey: 'PromptBuilders.BringItOnPlace',
              min: 1,
              max: 1,
              options: spaceOptions(destSpaces),
              onSelect: ([sid], m2) => {
                const sp = m2.entitiesById.get(sid);
                return sp ? [{ kind: 'moveFighterDirect', fighter: targetFighter, space: sp }] : [];
              },
            }];
          },
        }];
      },
    },
  });

  // [29] HooWhaScript: Scheme 从弃牌堆取回 1 张 JeetKuneDo 卡
  reg('HooWhaScript', {
    timings: {
      Scheme: ctx => {
        const { owner } = getCardContext(ctx);
        if (!owner) return [];
        const eligible = (playerDiscard(owner)?.children ?? []).filter(c => hasTag(c, 'JeetKuneDo'));
        if (eligible.length === 0) return [];
        return [{
          kind: 'selectEntities',
          playerId: owner.id,
          targetKind: 'card',
          promptKey: 'PromptBuilders.ReturnCard',
          min: 1,
          max: 1,
          options: cardOptions(eligible),
          onSelect: ([cid], match) => {
            const targetCard = match.entitiesById.get(cid);
            return targetCard ? [{ kind: 'returnToHand', player: owner, card: targetCard }] : [];
          },
        }];
      },
    },
  });

  // [30] HighStraightScript: DuringCombat 若任意参战者本回合在不同格开始，本卡战力改为 Ability.AttackDefenseValue (5)
  reg('HighStraightScript', {
    timings: {
      DuringCombat: ctx => {
        const { combat } = getCardContext(ctx);
        if (!combat) return [];
        const moved = fighterStartedInDifferentSpace(ctx.match, combat.attacker)
          || fighterStartedInDifferentSpace(ctx.match, combat.defender);
        if (!moved) return [];
        return [{
          kind: 'modifyCombatValue',
          card: ctx.card,
          amount: ctx.abilityData?.AttackDefenseValue ?? 5,
          op: 'set',
          source: ctx.card,
        }];
      },
    },
  });

  // [31] ShortLeadHookScript: AfterCombat 若敌方参战者存活且双方可离格，可选交换位置
  reg('ShortLeadHookScript', {
    timings: {
      AfterCombat: ctx => {
        const { owner, thisFighter, opposingFighter } = getCardContext(ctx);
        if (!owner || !thisFighter || !opposingFighter) return [];
        if (!isInPlay(ctx.match, thisFighter) || !isInPlay(ctx.match, opposingFighter)) return [];
        if (!fighterCanLeave(thisFighter) || !fighterCanLeave(opposingFighter)) return [];
        return [{
          kind: 'choicePrompt',
          playerId: owner.id,
          promptKey: 'PromptBuilders.ShortLeadHook',
          canCancel: false,
          options: [
            { id: 'confirm', label: '交换位置', then: [{ kind: 'swapFighters', fighterA: thisFighter, fighterB: opposingFighter }] },
            { id: 'decline', label: '不交换', then: [] },
          ],
        }];
      },
    },
  });
}
