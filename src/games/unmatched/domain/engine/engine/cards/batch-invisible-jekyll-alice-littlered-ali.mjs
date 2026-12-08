import {
  ARCHETYPES,
  BASKET_ITEMS,
  activeEnemiesInZoneOfFighter,
  getOwnerPlayer,
  adjacentFighters,
  allTokens,
  cardOptions,
  emptyAdjacentSpaces,
  emptySpaces,
  emptySpacesInFighterZone,
  emptySpacesWithoutFog,
  fighterCanLeave,
  fighterOptions,
  fighterSpace,
  fightersInZoneOfFighter,
  getAttr,
  getCardContext,
  getEffectiveIntAttr,
  getPlayerFogTokens,
  hasBasketItem,
  hasTag,
  isCardBasketItem,
  isCombatWinner,
  isSpaceWithoutFighter,
  isFogToken,
  isHero,
  isInPlay,
  isSidekick,
  opponentPlayers,
  playerActiveFighters,
  playerDeck,
  playerDiscard,
  playerHand,
  playerHero,
  randomPickCard,
  spaceOptions,
  spaceTokens,
} from './helpers.mjs';
import { isSchemeCard, moveEntity, movableSpacesAndPathsFor, playerActivePile, topDiscardCard } from '../queries.mjs';

/**
 * 注册 Invisible Man、Jekyll & Hyde、Alice、Little Red Riding Hood、Muhammad Ali 与 Bigfoot 卡牌脚本。
 */
export function registerBatchInvisibleJekyllAliceLittleRedAli(registry) {
  const reg = (name, def) => registry.registerCardScript(`duel.canis.scripts.actions.${name}`, def);

  // --- Invisible Man [67]..[82] ---
  // [67] Coded Notes：战后摸牌结算后，再选择手牌并依提交顺序放顶。
  reg('PutOnTopScript', {
    timings: {
      AfterCombat: ctx => {
        const { owner } = getCardContext(ctx);
        if (!owner) return [];
        // 前一个能力先摸牌；选项必须在摸牌执行后读取，而非构建整条队列时捕获。
        return [{ kind: 'fn', run: () => {
          const hand = playerHand(owner)?.children ?? [];
          // 原提示关闭自动选择。网页以现有候选数约束数量，单候选仍需提交。
          const count = Math.min(hand.length, ctx.abilityData?.DiscardAmount ?? 2);
          if (count <= 0) return [];
          return [{
            kind: 'selectEntities',
            playerId: owner.id,
            targetKind: 'card',
            promptKey: 'PromptBuilders.CodedNotes',
            min: count,
            max: count,
            options: cardOptions(hand),
            onSelect: (cids, match) => cids.map(cid => ({
              kind: 'putInDeck',
              player: owner,
              card: match.entitiesById.get(cid),
              position: 'top',
              clearKnownHand: true,
            })),
          }];
        } }];
      },
    },
  });

  // [68] 对手可弃一张牌；若不弃，持牌者可逐个放置尚未移动的迷雾标记。
  reg('ConfoundScript', {
    timings: {
      AfterCombat: ctx => {
        const { owner, opposingPlayer } = getCardContext(ctx);
        if (!owner) return [];
        const moveFogPrompt = (match, moved = new Set()) => {
          const fogs = getPlayerFogTokens(match, owner).filter(token => !moved.has(token.id));
          const freeFogSpaces = emptySpacesWithoutFog(match);
          if (fogs.length === 0 || freeFogSpaces.length === 0) return [];
          return [{
            kind: 'selectEntities',
            playerId: owner.id,
            targetKind: 'token',
            promptKey: 'PromptBuilders.PlaceFogToken',
            min: 0,
            max: 1,
            options: fogs.map(t => ({
              id: t.id,
              label: `迷雾标记 @ 格 #${t.parent?.attributes?.Index ?? '?'}`,
            })),
            onSelect: ([tid], m2) => {
              const tok = m2.entitiesById.get(tid);
              return tok
                ? [{
                    kind: 'selectEntities',
                    playerId: owner.id,
                    targetKind: 'space',
                    promptKey: 'PromptBuilders.PlaceFogToken',
                    min: 1,
                    max: 1,
                    options: spaceOptions(emptySpacesWithoutFog(m2)),
                    onSelect: ([sid], m3) => [
                      { kind: 'moveToken', token: tok, space: m3.entitiesById.get(sid) },
                      { kind: 'fn', run: next => moveFogPrompt(next, new Set([...moved, tid])) },
                    ],
                  }]
                : [];
            },
          }];
        };
        const oppHand = opposingPlayer ? (playerHand(opposingPlayer)?.children ?? []) : [];
        if (oppHand.length === 0) return moveFogPrompt(ctx.match);
        return [{
          kind: 'selectEntities',
          playerId: opposingPlayer.id,
          targetKind: 'card',
          promptKey: 'PromptBuilders.Confound',
          min: 0,
          max: 1,
          options: cardOptions(oppHand),
          onSkip: match => moveFogPrompt(match),
          onSelect: ([cid], match) => cid
            ? [{ kind: 'discardCard', player: opposingPlayer, card: match.entitiesById.get(cid) }]
            : moveFogPrompt(match),
        }];
      },
    },
  });

  // 原脚本依次由持牌者和对手移动不同的迷雾标记，每次至多 2 步。
  reg('CovertPreparationScript', {
    timings: {
      AfterCombat: ctx => {
        const { owner, opposingPlayer } = getCardContext(ctx);
        if (!owner || !opposingPlayer) return [];
        const range = ctx.abilityData?.Move ?? 2;
        const chooseToken = (match, player, excluded, next) => {
          const fogs = getPlayerFogTokens(match, owner).filter(token => token.id !== excluded);
          if (!fogs.length) return next(null);
          return [{
            kind: 'selectEntities', playerId: player.id, targetKind: 'token',
            promptKey: player === owner ? 'PromptBuilders.ChooseFogToken' : 'PromptBuilders.OpposingChooseFogToken',
            min: 0, max: 1,
            options: fogs.map(t => ({ id: t.id, label: `迷雾标记 @ 格 #${t.parent?.attributes?.Index ?? '?'}` })),
            onSkip: () => next(null),
            onSelect: ([tid], current) => {
              const tok = current.entitiesById.get(tid);
              const spaces = tok ? movableSpacesAndPathsFor(current, tok, { overrideRange: range, isManeuver: false }).spaces : [];
              if (!spaces.length) return next(tid);
              return [{
                kind: 'selectEntities', playerId: player.id, targetKind: 'space',
                promptKey: 'PromptBuilders.MoveFogToken', min: 0, max: 1, options: spaceOptions(spaces),
                onSkip: () => next(tid),
                onSelect: ([sid], after) => [
                  { kind: 'moveToken', token: tok, space: after.entitiesById.get(sid) },
                  ...next(tid),
                ],
              }];
            },
          }];
        };
        return chooseToken(ctx.match, owner, null, first => [
          { kind: 'fn', run: match => chooseToken(match, opposingPlayer, first, () => []) },
        ]);
      },
    },
  });

  // [70] DreamingOfRevengeScript: AfterCombat 若己方战者处于 Fog 格，对所有处于 Fog 格的敌方战者造成 DamageAmount(1) 点伤害
  reg('DreamingOfRevengeScript', {
    timings: {
      AfterCombat: ctx => {
        const { owner, thisFighter } = getCardContext(ctx);
        const mySp = thisFighter ? fighterSpace(ctx.match, thisFighter) : null;
        if (!mySp || !spaceTokens(mySp).some(isFogToken)) return [];
        const fogOppFighters = [];
        for (const opp of opponentPlayers(ctx.match, owner)) {
          for (const f of playerActiveFighters(ctx.match, opp)) {
            const sp = fighterSpace(ctx.match, f);
            if (sp && spaceTokens(sp).some(isFogToken)) fogOppFighters.push(f);
          }
        }
        if (fogOppFighters.length === 0) return [];
        return [{
          kind: 'damage',
          targets: fogOppFighters,
          amount: ctx.abilityData?.DamageAmount ?? 1,
          isCombatDamage: false,
          source: thisFighter ?? ctx.card,
        }];
      },
    },
  });

  // [71] EmergeFromMistScript: DuringCombat 若英雄 EmergeFromMistActive 为 true，本卡战力改为 5
  reg('EmergeFromMistScript', {
    timings: {
      DuringCombat: ctx => {
        const { owner } = getCardContext(ctx);
        const hero = playerHero(ctx.match, owner);
        if (!hero || getAttr(hero, 'EmergeFromMistActive', false) !== true) return [];
        return [{ kind: 'modifyCombatValue', card: ctx.card, amount: 5, op: 'set', source: ctx.card }];
      },
    },
  });

  // [72] ImpossibleToSeeScript: Immediate 将对手战牌战力锁定为 0（无法被效果改变）
  reg('ImpossibleToSeeScript', {
    timings: {
      Immediate: ctx => {
        const { opposingCard } = getCardContext(ctx);
        return opposingCard ? [{ kind: 'lockCombatValue', card: opposingCard, amount: 0 }] : [];
      },
    },
  });

  // [73] 对手移动一个迷雾标记，范围由能力的 Move 属性指定。
  reg('OpponentMoveFogAfterScript', {
    timings: {
      AfterCombat: ctx => {
        const { owner, opposingPlayer } = getCardContext(ctx);
        const fogs = getPlayerFogTokens(ctx.match, owner);
        if (!opposingPlayer || fogs.length === 0) return [];
        return [{
          kind: 'selectEntities',
          playerId: opposingPlayer.id,
          targetKind: 'token',
          promptKey: 'PromptBuilders.OpposingChooseFogToken',
          min: 1,
          max: 1,
          options: fogs.map(t => ({ id: t.id, label: `迷雾标记 @ 格 #${t.parent?.attributes?.Index ?? '?'}` })),
          onSelect: ([tid], match) => {
            const tok = match.entitiesById.get(tid);
            const spaces = tok ? movableSpacesAndPathsFor(match, tok, {
              overrideRange: ctx.abilityData?.Move ?? 3, isManeuver: false,
            }).spaces : [];
            if (!tok || spaces.length === 0) return [];
            return [{
              kind: 'selectEntities',
              playerId: opposingPlayer.id,
              targetKind: 'space',
              promptKey: 'PromptBuilders.OpposingMoveFogToken',
              min: 1,
              max: 1,
              options: spaceOptions(spaces),
              onSelect: ([sid], m2) => [{ kind: 'moveToken', token: tok, space: m2.entitiesById.get(sid) }],
            }];
          },
        }];
      },
    },
  });

  // [74] LurkingScript: 选择放到无战士的迷雾格，或将一个迷雾标记移动至多 3 格。
  reg('LurkingScript', {
    timings: {
      AfterCombat: ctx => {
        const { owner, thisFighter } = getCardContext(ctx);
        if (!owner) return [];
        const fogTokens = getPlayerFogTokens(ctx.match, owner);
        const emptyFogSpaces = fogTokens.map(t => t.parent).filter(isSpaceWithoutFighter);
        const options = [];
        if (thisFighter && isInPlay(ctx.match, thisFighter) && fighterCanLeave(thisFighter) && emptyFogSpaces.length > 0) {
          options.push({
            id: 'move_to_fog',
            label: '将隐形人放置到含迷雾的空格',
            then: [{
              kind: 'selectEntities',
              playerId: owner.id,
              targetKind: 'space',
              promptKey: 'PromptBuilders.LurkingSpace',
              min: 1,
              max: 1,
              options: spaceOptions(emptyFogSpaces),
              onSelect: ([sid], match) => [{ kind: 'moveFighterDirect', fighter: thisFighter, space: match.entitiesById.get(sid) }],
            }],
          });
        }
        const fogDestinations = (match, token) => movableSpacesAndPathsFor(match, token, {
          overrideRange: ctx.abilityData?.Move ?? 3, isManeuver: false,
        }).spaces;
        const movableFog = fogTokens.filter(token => fogDestinations(ctx.match, token).length > 0);
        if (movableFog.length > 0) {
          options.push({
            id: 'move_fog',
            label: '移动一个迷雾标记',
            then: [{
              kind: 'selectEntities',
              playerId: owner.id,
              targetKind: 'token',
              promptKey: 'PromptBuilders.ChooseFogToken',
              min: 1,
              max: 1,
              options: movableFog.map(t => ({ id: t.id, label: `迷雾标记 @ 格 #${t.parent?.attributes?.Index ?? '?'}` })),
              onSelect: ([tid], match) => {
                const tok = match.entitiesById.get(tid);
                const targets = tok ? fogDestinations(match, tok) : [];
                return tok && targets.length > 0
                  ? [{
                      kind: 'selectEntities',
                      playerId: owner.id,
                      targetKind: 'space',
                      promptKey: 'PromptBuilders.MoveFogToken',
                      min: 1,
                      max: 1,
                      options: spaceOptions(targets),
                      onSelect: ([sid], m2) => [{ kind: 'moveToken', token: tok, space: m2.entitiesById.get(sid) }],
                    }]
                  : [];
              },
            }],
          });
        }
        if (options.length === 0) return [];
        return [{
          kind: 'choicePrompt',
          playerId: owner.id,
          promptKey: 'PromptBuilders.Lurking',
          canCancel: false,
          options,
        }];
      },
    },
  });

  // [75] 若隐形人与迷雾同格，选择一名对手战士造成伤害。
  reg('ReignOfTerrorScript', {
    timings: {
      Scheme: ctx => {
        const { owner, thisFighter } = getCardContext(ctx);
        if (!owner || !thisFighter || !isInPlay(ctx.match, thisFighter)) return [];
        const sp = fighterSpace(ctx.match, thisFighter);
        const onFog = Boolean(sp && spaceTokens(sp).some(isFogToken));
        const dmg = ctx.abilityData?.DamageAmount ?? 2;
        const enemies = [];
        for (const opp of opponentPlayers(ctx.match, owner)) {
          enemies.push(...playerActiveFighters(ctx.match, opp));
        }
        if (!onFog || enemies.length === 0) return [];
        return [{
          kind: 'selectEntities',
          playerId: owner.id,
          targetKind: 'fighter',
          promptKey: 'PromptBuilders.DamageFighter',
          min: 1,
          max: 1,
          options: fighterOptions(enemies),
          onSelect: ([fid], match) => [{
            kind: 'damage',
            targets: [match.entitiesById.get(fid)],
            amount: dmg,
            isCombatDamage: false,
            source: thisFighter,
          }],
        }];
      },
    },
  });

  // [76] RollingFogScript 选择一个迷雾标记放置，然后获得一次行动。
  reg('RollingFogScript', {
    timings: {
      Scheme: ctx => {
        const { owner } = getCardContext(ctx);
        const fogs = getPlayerFogTokens(ctx.match, owner);
        if (!owner || fogs.length === 0) return [{ kind: 'addActions', player: owner, amount: 1, source: ctx.card }];
        return [{
          kind: 'selectEntities',
          playerId: owner.id,
          targetKind: 'token',
          promptKey: 'PromptBuilders.ChooseOptionalFogToken',
          min: 0,
          max: 1,
          options: fogs.map(t => ({ id: t.id, label: `迷雾标记 @ 格 #${t.parent?.attributes?.Index ?? '?'}` })),
          onSkip: () => [{ kind: 'addActions', player: owner, amount: 1, source: ctx.card }],
          onSelect: ([tid], match) => {
            const tok = match.entitiesById.get(tid);
            const dests = emptySpacesWithoutFog(match);
            if (!tok || !dests.length) return [{ kind: 'addActions', player: owner, amount: 1, source: ctx.card }];
            return [{
              kind: 'selectEntities', playerId: owner.id, targetKind: 'space',
              promptKey: 'PromptBuilders.PlaceOptionalFogToken', min: 1, max: 1,
              options: spaceOptions(dests),
              onSelect: ([sid], current) => [
                { kind: 'moveToken', token: tok, space: current.entitiesById.get(sid) },
                { kind: 'addActions', player: owner, amount: 1, source: ctx.card },
              ],
            }];
          },
        }];
      },
    },
  });

  // [77] 选一个己方迷雾标记放到无战士、无标记的格，再将隐形人放到该格。
  reg('SlipAwayScript', {
    timings: {
      AfterCombat: ctx => {
        const { owner, thisFighter } = getCardContext(ctx);
        if (!owner || !thisFighter || !isInPlay(ctx.match, thisFighter)) return [];
        const fogs = getPlayerFogTokens(ctx.match, owner);
        if (!fogs.length) return [];
        return [{
          kind: 'selectEntities', playerId: owner.id, targetKind: 'token',
          promptKey: 'PromptBuilders.ChooseOptionalFogToken', min: 1, max: 1,
          options: fogs.map(t => ({ id: t.id, label: `迷雾标记 @ 格 #${t.parent?.attributes?.Index ?? '?'}` })),
          onSelect: ([tid], match) => {
            const token = match.entitiesById.get(tid);
            const spaces = emptySpaces(match).filter(space => spaceTokens(space).length === 0);
            if (!token || !spaces.length) return [];
            return [{
              kind: 'selectEntities', playerId: owner.id, targetKind: 'space',
              promptKey: 'PromptBuilders.PlaceFogToken', min: 1, max: 1,
              options: spaceOptions(spaces),
              onSelect: ([sid], current) => {
                const space = current.entitiesById.get(sid);
                return [
                  { kind: 'moveToken', token, space },
                  { kind: 'moveFighterDirect', fighter: thisFighter, space, checkCanLeave: true },
                ];
              },
            }];
          },
        }];
      },
    },
  });

  // [78] 计策选择相邻战士造成伤害，再由对手将一个迷雾标记移动至多 2 格。
  reg('StepLightlyScript', {
    timings: {
      Scheme: ctx => {
        const { owner, opposingPlayer, thisFighter } = getCardContext(ctx);
        if (!owner || !opposingPlayer || !thisFighter || !isInPlay(ctx.match, thisFighter)) return [];
        const moveFog = match => {
          const fogs = allTokens(match).filter(isFogToken);
          if (!fogs.length) return [];
          return [{
            kind: 'selectEntities', playerId: opposingPlayer.id, targetKind: 'token',
            promptKey: 'PromptBuilders.StepLightlyToken', min: 1, max: 1,
            options: fogs.map(t => ({ id: t.id, label: `迷雾标记 @ 格 #${t.parent?.attributes?.Index ?? '?'}` })),
            onSelect: ([tid], current) => {
              const token = current.entitiesById.get(tid);
              const spaces = token ? movableSpacesAndPathsFor(current, token, {
                overrideRange: ctx.abilityData?.Move ?? 2, isManeuver: false,
              }).spaces : [];
              if (!spaces.length) return [];
              return [{
                kind: 'selectEntities', playerId: opposingPlayer.id, targetKind: 'space',
                promptKey: 'PromptBuilders.StepLightlySpace', min: 1, max: 1,
                options: spaceOptions(spaces),
                onSelect: ([sid], after) => [{ kind: 'moveToken', token, space: after.entitiesById.get(sid) }],
              }];
            },
          }];
        };
        const targets = adjacentFighters(ctx.match, thisFighter);
        if (!targets.length) return moveFog(ctx.match);
        return [{
          kind: 'selectEntities', playerId: owner.id, targetKind: 'fighter',
          promptKey: 'PromptBuilders.DamageFighter', min: 1, max: 1,
          options: fighterOptions(targets),
          onSelect: ([fid], match) => {
            const target = match.entitiesById.get(fid);
            const onFog = spaceTokens(fighterSpace(match, thisFighter)).some(isFogToken);
            return [
              { kind: 'damage', targets: [target], amount: onFog ? 3 : 1, isCombatDamage: false, source: thisFighter },
              { kind: 'fn', run: moveFog },
            ];
          },
        }];
      },
    },
  });

  // [79] SurpriseAttackScript: AfterCombat 将行动者格上的 Fog 移至任意空格
  reg('SurpriseAttackScript', {
    timings: {
      AfterCombat: ctx => {
        const { owner, thisFighter } = getCardContext(ctx);
        const sp = thisFighter ? fighterSpace(ctx.match, thisFighter) : null;
        const tok = getPlayerFogTokens(ctx.match, owner).find(token => token.parent === sp);
        const dests = emptySpacesWithoutFog(ctx.match);
        if (!owner || !tok || dests.length === 0) return [];
        return [{
          kind: 'selectEntities',
          playerId: owner.id,
          targetKind: 'space',
          promptKey: 'PromptBuilders.PlaceOptionalFogToken',
          min: 1,
          max: 1,
          options: spaceOptions(dests),
          onSelect: ([sid], match) => [{ kind: 'moveToken', token: tok, space: match.entitiesById.get(sid) }],
        }];
      },
    },
  });

  // 原 PutInBox 动作将隐形人移入 Box，而不是开局待部署区域。
  reg('Vanish1Script', {
    timings: {
      Scheme: ctx => {
        const { owner, thisFighter } = getCardContext(ctx);
        if (!owner || !thisFighter || !isInPlay(ctx.match, thisFighter) || !fighterCanLeave(thisFighter)) return [];
        return [{
          kind: 'fn',
          run: match => {
            moveEntity(thisFighter, match.box);
            return [{ kind: 'setAttr', target: thisFighter, attribute: 'Vanished', value: true }];
          },
        }];
      },
    },
  });

  // [81] Vanish2Script: 回合开始事件触发，将 Vanished 的英雄放回全场任意空格
  reg('Vanish2Script', {
    onEvent: ({ match, card, eventName, eventData }) => {
      if (eventName !== 'TurnStarted') return [];
      const owner = getOwnerPlayer(match, card);
      if (!owner || eventData?.playerId !== owner.id) return [];
      const hero = playerHero(match, owner);
      if (!hero || getAttr(hero, 'Vanished', false) !== true) return [];
      return [{
        kind: 'fn',
        run: m2 => {
          const h2 = m2.entitiesById.get(hero.id);
          if (!h2 || getAttr(h2, 'Vanished', false) !== true) return [];
          // 网页将首个己方 TurnStarted 视为一次性回场机会。无空格时留箱并消耗该机会。
          h2.attributes.Vanished = false;
          const dests = emptySpaces(m2);
          if (dests.length === 0) return [];
          return [{
            kind: 'selectEntities',
            playerId: owner.id,
            targetKind: 'space',
            promptKey: 'PromptBuilders.Vanish',
            min: 1,
            max: 1,
            options: spaceOptions(dests),
            onSelect: ([sid], m3) => [{ kind: 'moveFighterDirect', fighter: hero, space: m3.entitiesById.get(sid) }],
          }];
        },
      }];
    },
  });

  // 原 EndTurn 只作用于本回合第一个行动。
  reg('Vanish3Script', {
    timings: {
      Scheme: ctx => {
        const { owner } = getCardContext(ctx);
        return owner && getEffectiveIntAttr(owner, 'ActionsTakenThisTurn', 0) === 1
          ? [{ kind: 'endTurn', player: owner }]
          : [];
      },
    },
  });

  // --- Jekyll & Hyde [83]..[91] ---
  // [83] CalmingResearchScript: Scheme 选择摸 0..Min(deck,3) 张牌，若摸牌>1，保留1张将其余按任意顺序放回牌堆底
  reg('CalmingResearchScript', {
    timings: {
      Scheme: ctx => {
        const { owner } = getCardContext(ctx);
        const maxDraw = Math.min(3, playerDeck(owner)?.children?.length ?? 0);
        if (!owner || maxDraw <= 0) return [];
        const putDrawnBack = drawnCards => {
          const returnCount = Math.max(0, (drawnCards?.length ?? 0) - 1);
          if (returnCount <= 0) return [];
          return [{
            kind: 'selectEntities',
            playerId: owner.id,
            targetKind: 'card',
            promptKey: 'PromptBuilders.CalmingResearch2',
            min: returnCount,
            max: returnCount,
            options: cardOptions(drawnCards),
            onSelect: selectedIds => {
              const cards = (selectedIds ?? []).map(id => ctx.match.entitiesById.get(id)).filter(Boolean);
              if (cards.length <= 1) {
                return cards.map(c => ({ kind: 'putInDeck', player: owner, card: c, position: 'bottom' }));
              }
              return [{
                kind: 'reorderCards',
                playerId: owner.id,
                promptKey: 'PromptBuilders.CalmingResearchOrder',
                cards,
                onDone: orderedIds => orderedIds
                  .map(id => ctx.match.entitiesById.get(id))
                  .filter(Boolean)
                  .map(c => ({ kind: 'putInDeck', player: owner, card: c, position: 'bottom' })),
              }];
            },
          }];
        };
        const opts = [];
        for (let n = 0; n <= maxDraw; n++) {
          opts.push({
            id: String(n),
            label: n === 0 ? '不摸牌' : `摸 ${n} 张${n > 1 ? `并放回 ${n - 1} 张到牌堆底` : ''}`,
            then: n === 0 ? [] : [{
              kind: 'draw',
              player: owner,
              amount: n,
              source: ctx.card,
              suppressLog: true,
              onDrawn: putDrawnBack,
            }],
          });
        }
        return [{
          kind: 'choicePrompt',
          playerId: owner.id,
          promptKey: 'PromptBuilders.CalmingResearch',
          canCancel: false,
          options: opts,
        }];
      },
    },
  });

  // [84] VictorRecoverScript: AfterCombat 若你赢得战斗则回复 Ability.RecoverAmount(2)
  reg('VictorRecoverScript', {
    timings: {
      AfterCombat: ctx => {
        const { owner, combat, thisFighter } = getCardContext(ctx);
        if (!owner || !thisFighter || !isInPlay(ctx.match, thisFighter) || !isCombatWinner(ctx.match, combat, owner)) return [];
        return [{ kind: 'recover', target: thisFighter, amount: ctx.abilityData?.RecoverAmount ?? 2, source: ctx.card }];
      },
    },
  });

  // [85] SetValueIfJekyllDefendsScript: DuringCombat 若为 DrJekyll 防守，本卡战力改为 6
  reg('SetValueIfJekyllDefendsScript', {
    timings: {
      DuringCombat: ctx => {
        const { combat, thisFighter } = getCardContext(ctx);
        if (!combat || combat.defender !== thisFighter || thisFighter?.archId !== ARCHETYPES.DrJekyll) return [];
        return [{ kind: 'modifyCombatValue', card: ctx.card, amount: 6, op: 'set', source: ctx.card }];
      },
    },
  });

  // [86] SetValueIfHydeAttacksScript: DuringCombat 若为 MrHyde 攻击，本卡战力改为 6
  reg('SetValueIfHydeAttacksScript', {
    timings: {
      DuringCombat: ctx => {
        const { combat, thisFighter } = getCardContext(ctx);
        if (!combat || combat.attacker !== thisFighter || thisFighter?.archId !== ARCHETYPES.MrHyde) return [];
        return [{ kind: 'modifyCombatValue', card: ctx.card, amount: 6, op: 'set', source: ctx.card }];
      },
    },
  });

  // [87] DiscardJekyllCardsForBonusScript: DuringCombat 弃置手牌中任意张仅 DrJekyll 可用的牌，每张 +2 战力
  reg('DiscardJekyllCardsForBonusScript', {
    timings: {
      DuringCombat: ctx => {
        const { owner } = getCardContext(ctx);
        const jekyllCards = (playerHand(owner)?.children ?? []).filter(
          c => getAttr(c, 'Fighter', null) === ARCHETYPES.DrJekyll,
        );
        if (!owner || jekyllCards.length === 0) return [];
        return [{
          kind: 'selectEntities',
          playerId: owner.id,
          targetKind: 'card',
          promptKey: 'PromptBuilders.Discard',
          min: 0,
          max: jekyllCards.length,
          options: cardOptions(jekyllCards),
          onSelect: (cids, match) => {
            if (!cids || cids.length === 0) return [];
            const steps = cids.map(cid => ({
              kind: 'discardCard',
              player: owner,
              card: match.entitiesById.get(cid),
              suppressEvent: false,
            }));
            steps.push({ kind: 'modifyCombatValue', card: ctx.card, amount: cids.length * 2, op: 'add', source: ctx.card });
            return steps;
          },
        }];
      },
    },
  });

  // 原目标集合是当前格加同区域空格，然后对相邻战士造成伤害。
  reg('TPAndDamageSchemeScript', {
    timings: {
      Scheme: ctx => {
        const { owner, thisFighter } = getCardContext(ctx);
        if (!owner || !thisFighter || !isInPlay(ctx.match, thisFighter)) return [];
        // 原状态机分别推进放置和伤害。锁位只跳过放置，伤害按实际所在格计算。
        const damageAdjacent = {
          kind: 'fn',
          run: match => {
            const targets = adjacentFighters(match, thisFighter);
            return targets.length ? [{ kind: 'damage', targets, amount: 2, isCombatDamage: false, source: thisFighter }] : [];
          },
        };
        if (!fighterCanLeave(thisFighter)) return [damageAdjacent];
        const currentSpace = fighterSpace(ctx.match, thisFighter);
        const dests = [currentSpace, ...emptySpacesInFighterZone(ctx.match, thisFighter)].filter(Boolean);
        return [{
          kind: 'selectEntities',
          playerId: owner.id,
          targetKind: 'space',
          promptKey: 'PromptBuilders.PlaceThisFighterInZone',
          min: 1,
          max: 1,
          options: spaceOptions(dests),
          onSelect: ([sid], match) => [
            { kind: 'moveFighterDirect', fighter: thisFighter, space: match.entitiesById.get(sid), checkCanLeave: true },
            damageAdjacent,
          ],
        }];
      },
    },
  });

  // [89] PlaceAfterScript: AfterCombat 将行动者放置到同区域任一空格
  reg('PlaceAfterScript', {
    timings: {
      AfterCombat: ctx => {
        const { owner, thisFighter } = getCardContext(ctx);
        if (!owner || !thisFighter || !isInPlay(ctx.match, thisFighter) || !fighterCanLeave(thisFighter)) return [];
        const dests = emptySpacesInFighterZone(ctx.match, thisFighter);
        if (dests.length === 0) return [];
        return [{
          kind: 'selectEntities',
          playerId: owner.id,
          targetKind: 'space',
          promptKey: 'PromptBuilders.PlaceThisFighterInZone',
          min: 1,
          max: 1,
          options: spaceOptions(dests),
          onSelect: ([sid], match) => [{ kind: 'moveFighterDirect', fighter: thisFighter, space: match.entitiesById.get(sid) }],
        }];
      },
    },
  });

  // [90] Scientific Method：使用战斗结算 DamageAmount。最后一队淘汰时网页不会进入 AfterCombat。
  reg('ScientificMethodScript', {
    timings: {
      AfterCombat: ctx => {
        const { owner, combat } = getCardContext(ctx);
        const amt = combat?.lastCombatDamage ?? 0;
        return owner && amt > 0 ? [{ kind: 'draw', player: owner, amount: amt, source: ctx.card }] : [];
      },
    },
  });

  // 原状态依次亮出己方牌库顶、按其 BOOST 伤害一名相邻战士、将亮出的牌加入手牌。
  reg('StrangeCaseScript', {
    timings: {
      Scheme: ctx => {
        const { owner, thisFighter } = getCardContext(ctx);
        if (!owner || !thisFighter) return [];
        const topCard = playerDeck(owner)?.children?.[0];
        if (!topCard) return [];
        const amount = getEffectiveIntAttr(topCard, 'BoostValue', 0);
        return [{
          kind: 'revealCards', player: owner, targetPlayer: owner, cards: [topCard], destination: playerActivePile(owner),
          then: [{
            kind: 'selectEntities', playerId: owner.id, targetKind: 'fighter',
            promptKey: 'PromptBuilders.DamageFighterForPreviousBoost',
            options: fighterOptions(adjacentFighters(ctx.match, thisFighter)),
            onSelect: ([fid], match) => [{
              kind: 'damage', targets: [match.entitiesById.get(fid)], amount, isCombatDamage: false, source: thisFighter,
            }],
          }, { kind: 'returnToHand', player: owner, card: topCard }],
        }];
      },
    },
  });

  // --- Little Red [99]..[108] ---
  // [99] AGrimmTaleScript: Scheme 若篮中为 Pelt 则回复 4，否则回复 2（目标 LittleRed）
  reg('AGrimmTaleScript', {
    timings: {
      Scheme: ctx => {
        const { owner } = getCardContext(ctx);
        const lr = playerActiveFighters(ctx.match, owner).find(f => f.archId === ARCHETYPES.LittleRed);
        if (!owner || !lr) return [];
        const amt = hasBasketItem(ctx.match, owner, BASKET_ITEMS.Pelt)
          ? 4
          : (ctx.abilityData?.RecoverAmount ?? 2);
        return [{ kind: 'recover', target: lr, amount: amt, source: ctx.card }];
      },
    },
  });

  // [100] LongHaveISoughtYouScript: DuringCombat 若敌方参战者与行动者相邻，本卡战力改为 Ability.AttackDefenseValue(6)
  reg('LongHaveISoughtYouScript', {
    timings: {
      DuringCombat: ctx => {
        const { thisFighter, opposingFighter } = getCardContext(ctx);
        if (!thisFighter || !opposingFighter || !isInPlay(ctx.match, thisFighter) || !isInPlay(ctx.match, opposingFighter)) return [];
        if (!adjacentFighters(ctx.match, thisFighter).includes(opposingFighter)) return [];
        return [{
          kind: 'modifyCombatValue',
          card: ctx.card,
          amount: ctx.abilityData?.AttackDefenseValue ?? 6,
          op: 'set',
          source: ctx.card,
        }];
      },
    },
  });

  // [101] NeverLeaveThePathScript: Scheme 根据当前篮顶图标选择或触发（Blade/Wolfsbane/Pelt/Wild）
  reg('NeverLeaveThePathScript', {
    timings: {
      Scheme: ctx => {
        const { owner, thisFighter } = getCardContext(ctx);
        if (!owner) return [];
        const doPelt = () => {
          const steps = [];
          if (thisFighter && isInPlay(ctx.match, thisFighter) && fighterCanLeave(thisFighter)) {
            const spaces = emptySpaces(ctx.match);
            if (spaces.length > 0) {
              steps.push({
                kind: 'selectEntities',
                playerId: owner.id,
                targetKind: 'space',
                promptKey: 'PromptBuilders.PlaceThisFighterAnywhere',
                min: 1,
                max: 1,
                options: spaceOptions(spaces),
                onSelect: ([sid], match) => [{ kind: 'moveFighterDirect', fighter: thisFighter, space: match.entitiesById.get(sid) }],
              });
            }
          }
          steps.push({ kind: 'addActions', player: owner, amount: ctx.abilityData?.ActionsAmount ?? 1, source: ctx.card });
          return steps;
        };
        const doBlade = () => {
          if (!thisFighter || !isInPlay(ctx.match, thisFighter)) return [];
          const targets = activeEnemiesInZoneOfFighter(ctx.match, owner, thisFighter);
          return targets.length > 0
            ? [{ kind: 'damage', targets, amount: ctx.abilityData?.DamageAmount ?? 2, isCombatDamage: false, source: thisFighter }]
            : [];
        };
        const doWolfsbane = () => [{ kind: 'draw', player: owner, amount: ctx.abilityData?.DrawAmount ?? 3, source: ctx.card }];

        const top = playerDiscard(owner)?.children?.at(-1) ?? null;
        if (top && hasTag(top, 'trio')) {
          return [{
            kind: 'choicePrompt',
            playerId: owner.id,
            promptKey: 'PromptBuilders.NeverLeaveThePath',
            canCancel: false,
            options: [
              { id: 'pelt', label: '毛皮 (Pelt)：任意传送 +1 行动', then: doPelt() },
              { id: 'blade', label: '猎刃 (Blade)：同区敌方造 2 伤', then: doBlade() },
              { id: 'wolfsbane', label: '乌头 (Wolfsbane)：抽 3 张牌', then: doWolfsbane() },
            ],
          }];
        }
        if (hasBasketItem(ctx.match, owner, BASKET_ITEMS.Pelt)) return doPelt();
        if (hasBasketItem(ctx.match, owner, BASKET_ITEMS.Blade)) return doBlade();
        if (hasBasketItem(ctx.match, owner, BASKET_ITEMS.Wolfsbane)) return doWolfsbane();
        return [];
      },
    },
  });

  // [102] OnceUponATimeScript: AfterCombat 若篮中为 Blade，对敌方参战者造成 3 伤害
  reg('OnceUponATimeScript', {
    timings: {
      AfterCombat: ctx => {
        const { owner, opposingFighter, thisFighter } = getCardContext(ctx);
        if (!owner || !opposingFighter || !isInPlay(ctx.match, opposingFighter)) return [];
        if (!hasBasketItem(ctx.match, owner, BASKET_ITEMS.Blade)) return [];
        return [{
          kind: 'damage',
          targets: [opposingFighter],
          amount: ctx.abilityData?.DamageAmount ?? 3,
          isCombatDamage: false,
          source: thisFighter ?? ctx.card,
        }];
      },
    },
  });

  // [103] StonesInTheBellyScript: DuringCombat 从对手随机弃 1 张手牌；若篮中为 Blade，再以该卡 Boost 本卡
  reg('StonesInTheBellyScript', {
    timings: {
      DuringCombat: ctx => {
        const { owner, opposingPlayer } = getCardContext(ctx);
        if (!owner || !opposingPlayer) return [];
        const picked = randomPickCard(ctx.match, playerHand(opposingPlayer)?.children ?? []);
        if (!picked) return [];
        return [
          { kind: 'discardCard', player: opposingPlayer, card: picked },
          {
            kind: 'fn',
            run: match => hasBasketItem(match, owner, BASKET_ITEMS.Blade)
              ? [{ kind: 'boostCombatCard', boostCard: picked, targetCard: ctx.card, discardSource: false }]
              : [],
          },
        ];
      },
    },
  });

  // [104] TheWolfsSkinScript: AfterCombat 若篮中为 Pelt，抽 2 张牌
  reg('TheWolfsSkinScript', {
    timings: {
      AfterCombat: ctx => {
        const { owner } = getCardContext(ctx);
        if (!owner || !hasBasketItem(ctx.match, owner, BASKET_ITEMS.Pelt)) return [];
        return [{ kind: 'draw', player: owner, amount: ctx.abilityData?.DrawAmount ?? 2, source: ctx.card }];
      },
    },
  });

  // [105] BigMouthScript: AfterCombat 若篮中为 Pelt，对对手造成等同于其战牌印刷值的非战斗伤害
  reg('BigMouthScript', {
    timings: {
      AfterCombat: ctx => {
        const { owner, opposingCard, opposingFighter, thisFighter } = getCardContext(ctx);
        if (!owner || !hasBasketItem(ctx.match, owner, BASKET_ITEMS.Pelt)) return [];
        if (!opposingCard || !opposingFighter || !isInPlay(ctx.match, opposingFighter)) return [];
        const val = getAttr(opposingCard, 'AttackDefenseValue', 0) ?? 0;
        return val > 0
          ? [{ kind: 'damage', targets: [opposingFighter], amount: val, isCombatDamage: false, source: thisFighter ?? ctx.card }]
          : [];
      },
    },
  });

  // [106] BigEarsScript: 被动根据当前篮中是否为 Blade 动态设置 PlayAsDefense
  reg('BigEarsScript', {
    onEvent: ({ match, card, eventName, eventData }) => {
      if (!['HeroPlaced', 'DiscardTopChanged', 'StartOfTurn', 'TurnStarted'].includes(eventName)) return [];
      const owner = getOwnerPlayer(match, card);
      if (!owner || (eventName === 'DiscardTopChanged' && eventData.playerId !== owner.id)) return [];
      return [{
        kind: 'fn',
        run: current => {
          const value = hasBasketItem(current, owner, BASKET_ITEMS.Blade);
          return getAttr(card, 'PlayAsDefense', false) !== value
            ? [{ kind: 'setAttr', target: card, attribute: 'PlayAsDefense', value }]
            : [];
        },
      }];
    },
  });

  // [107] BigEyesScript: Immediate 若篮中为 Wolfsbane，忽略对手卡牌战力
  reg('BigEyesScript', {
    timings: {
      Immediate: ctx => {
        const { owner, opposingCard, combat } = getCardContext(ctx);
        if (!owner || !opposingCard || !combat || !hasBasketItem(ctx.match, owner, BASKET_ITEMS.Wolfsbane)) return [];
        return [{ kind: 'ignoreCard', target: opposingCard, combat }];
      },
    },
  });

  // 原目标为 This OR DiscardCards.Where(IsChildAtEnd AND IsBasketItem(Wolfsbane))。
  reg('LargeHandsScript', {
    timings: {
      AfterCombat: ctx => {
        const { owner } = getCardContext(ctx);
        if (!owner) return [];
        const top = topDiscardCard(owner);
        const options = [ctx.card];
        if (top !== ctx.card && isCardBasketItem(top, BASKET_ITEMS.Wolfsbane)) options.push(top);
        return [{
          kind: 'selectEntities',
          playerId: owner.id,
          targetKind: 'card',
          promptKey: 'PromptBuilders.LargeHands',
          min: 1,
          max: 1,
          options: cardOptions(options),
          onSelect: ([cid], match) => {
            const picked = match.entitiesById.get(cid);
            return picked ? [{ kind: 'returnToHand', player: owner, card: picked }] : [];
          },
        }];
      },
    },
  });

  // --- Muhammad Ali [112]..[127] (plus Bigfoot/Alice singles [112], [137]..[141]) ---
  // 原脚本对所有己方在场战士发起移动，距离和穿越敌人由能力属性指定。
  reg('SpecialWingedFrenzyScript', {
    timings: {
      Scheme: ctx => {
        const { owner } = getCardContext(ctx);
        if (!owner) return [];
        const fighters = playerActiveFighters(ctx.match, owner);
        if (fighters.length === 0) return [];
        return [{
          kind: 'freeMove',
          playerId: owner.id,
          fighterIds: fighters.map(f => f.id),
          range: ctx.abilityData?.Move ?? 3,
          throughEnemies: true,
          mandatoryMove: false,
          promptKey: 'PromptBuilders.MoveFighter',
        }];
      },
    },
  });

  // [113] VictorDiscardToDeckScript: 赢得战斗后从己方弃牌堆选一张非计策牌洗回。
  reg('VictorDiscardToDeckScript', {
    timings: {
      AfterCombat: ctx => {
        const { owner, combat } = getCardContext(ctx);
        if (!owner || !isCombatWinner(ctx.match, combat, owner)) return [];
        const discard = (playerDiscard(owner)?.children ?? []).filter(c => !isSchemeCard(c));
        if (discard.length === 0) return [];
        return [{
          kind: 'selectEntities',
          playerId: owner.id,
          targetKind: 'card',
          promptKey: 'PromptBuilders.AliShuffle',
          min: 1,
          max: 1,
          options: cardOptions(discard),
          onSelect: ([cid], match) => [{ kind: 'putInDeck', player: owner, card: match.entitiesById.get(cid), position: 'shuffle' }],
        }];
      },
    },
  });

  // [114] AliShuffleFloatScript: DuringCombat 若处于 Float Like a Butterfly 状态，可选弃 1 手牌 Boost 本卡
  reg('AliShuffleFloatScript', {
    timings: {
      DuringCombat: ctx => {
        const { owner } = getCardContext(ctx);
        const hero = playerHero(ctx.match, owner);
        const hand = playerHand(owner)?.children ?? [];
        if (!hero || getAttr(hero, 'Butterfly', true) !== true || hand.length === 0) return [];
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
            return boostCard ? [{ kind: 'boostCombatCard', boostCard, targetCard: ctx.card, discardSource: true, player: owner }] : [];
          },
        }];
      },
    },
  });

  // [115] MoveCombatantAfterScript: AfterCombat 选一名参战者移动至多 Ability.Move(2) 步
  reg('MoveCombatantAfterScript', {
    timings: {
      AfterCombat: ctx => {
        const { owner, combat } = getCardContext(ctx);
        if (!owner || !combat) return [];
        const movable = [combat.attacker, combat.defender].filter(f => f && isInPlay(ctx.match, f) && fighterCanLeave(f));
        if (movable.length === 0) return [];
        return [{
          kind: 'selectEntities',
          playerId: owner.id,
          targetKind: 'fighter',
          promptKey: 'PromptBuilders.ChooseOptionalFighterToMove',
          min: 0,
          max: 1,
          options: fighterOptions(movable),
          onSelect: ([fid]) => fid ? [{
            kind: 'freeMove',
            playerId: owner.id,
            fighterIds: [fid],
            range: ctx.abilityData?.Move ?? 2,
            mandatoryMove: false,
            promptKey: 'PromptBuilders.MoveFighter',
          }] : [],
        }];
      },
    },
  });

  // [116] ChampionOfWorldFloatScript: AfterCombat 若处于 Butterfly 状态则抽 1 张牌
  reg('ChampionOfWorldFloatScript', {
    timings: {
      AfterCombat: ctx => {
        const { owner } = getCardContext(ctx);
        const hero = playerHero(ctx.match, owner);
        if (!hero || getAttr(hero, 'Butterfly', true) !== true) return [];
        return [{ kind: 'draw', player: owner, amount: ctx.abilityData?.DrawAmount ?? 1, source: ctx.card }];
      },
    },
  });

  // 已相邻时可以留在原位。放置结算后仍锁定双方，直至回合结束。
  reg('CloseAndClinchScript', {
    timings: {
      Immediate: ctx => {
        const { owner, thisFighter, opposingFighter } = getCardContext(ctx);
        if (!owner || !thisFighter || !opposingFighter) return [];
        const lockSteps = [
          { kind: 'setAttr', target: thisFighter, attribute: 'CannotLeave', value: true },
          { kind: 'setAttr', target: opposingFighter, attribute: 'CannotLeave', value: true },
        ];
        const isAdj = adjacentFighters(ctx.match, thisFighter).includes(opposingFighter);
        if (!fighterCanLeave(thisFighter)) return lockSteps;
        const spaces = emptyAdjacentSpaces(ctx.match, opposingFighter);
        if (spaces.length === 0) return lockSteps;
        return [{
          kind: 'selectEntities',
          playerId: owner.id,
          targetKind: 'space',
          promptKey: 'PromptBuilders.PlaceThisFighterAdjacentOpposing',
          min: isAdj ? 0 : 1,
          max: 1,
          options: spaceOptions(spaces),
          onSelect: ([sid], match) => sid
            ? [{ kind: 'moveFighterDirect', fighter: thisFighter, space: match.entitiesById.get(sid) }]
            : [],
        }, ...lockSteps];
      },
    },
  });

  // [118] MoveFighterImmScript: Immediate 行动者移动至多 Ability.Move(1) 步
  reg('MoveFighterImmScript', {
    timings: {
      Immediate: ctx => {
        const { owner, thisFighter } = getCardContext(ctx);
        if (!owner || !thisFighter || !isInPlay(ctx.match, thisFighter) || !fighterCanLeave(thisFighter)) return [];
        return [{
          kind: 'freeMove',
          playerId: owner.id,
          fighterIds: [thisFighter.id],
          range: ctx.abilityData?.Move ?? 1,
          mandatoryMove: false,
          promptKey: 'PromptBuilders.MoveFighter',
        }];
      },
    },
  });

  // [119] FancyFootworkScript: DuringCombat 若行动者与敌方不在同一区域则忽略敌方战力
  reg('FancyFootworkScript', {
    timings: {
      DuringCombat: ctx => {
        const { thisFighter, opposingFighter, opposingCard, combat } = getCardContext(ctx);
        if (!thisFighter || !opposingFighter || !opposingCard || !combat) return [];
        const sameZone = fightersInZoneOfFighter(ctx.match, opposingFighter).includes(thisFighter);
        if (sameZone) return [];
        return [{ kind: 'ignoreCard', target: opposingCard, combat }];
      },
    },
  });

  // [120] HardToBeHumbleFloatScript: Immediate 若处于 Butterfly 状态，查看对手手牌
  reg('HardToBeHumbleFloatScript', {
    timings: {
      Immediate: ctx => {
        const { owner, opposingPlayer } = getCardContext(ctx);
        const hero = playerHero(ctx.match, owner);
        if (!hero || !opposingPlayer || getAttr(hero, 'Butterfly', true) !== true) return [];
        return [{ kind: 'revealHand', player: owner, targetPlayer: opposingPlayer }];
      },
    },
  });

  // [121] JabFloatScript: AfterCombat 若处于 Butterfly 状态，行动者移动至多 Ability.Move(2) 步
  reg('JabFloatScript', {
    timings: {
      AfterCombat: ctx => {
        const { owner, thisFighter } = getCardContext(ctx);
        const hero = playerHero(ctx.match, owner);
        if (!hero || getAttr(hero, 'Butterfly', true) !== true || !thisFighter || !isInPlay(ctx.match, thisFighter) || !fighterCanLeave(thisFighter)) return [];
        return [{
          kind: 'freeMove',
          playerId: owner.id,
          fighterIds: [thisFighter.id],
          range: ctx.abilityData?.Move ?? 2,
          mandatoryMove: false,
          promptKey: 'PromptBuilders.MoveFighter',
        }];
      },
    },
  });

  // [122] LouisvilleLipScript: Scheme 若本回合赢过战斗，则全部对手各随机弃 1 张手牌
  reg('LouisvilleLipScript', {
    timings: {
      Scheme: ctx => {
        const { owner } = getCardContext(ctx);
        if (!owner || getAttr(owner, 'WonCombatThisTurn', false) !== true) return [];
        const steps = [];
        for (const opp of opponentPlayers(ctx.match, owner)) {
          const picked = randomPickCard(ctx.match, playerHand(opp)?.children ?? []);
          if (picked) steps.push({ kind: 'discardCard', player: opp, card: picked });
        }
        return steps;
      },
    },
  });

  // [123] RopeADopeFloatScript: AfterCombat 若处于 Butterfly 且未赢得战斗，行动者回复 3 生命
  reg('RopeADopeFloatScript', {
    timings: {
      AfterCombat: ctx => {
        const { owner, combat, thisFighter } = getCardContext(ctx);
        const hero = playerHero(ctx.match, owner);
        if (!hero || getAttr(hero, 'Butterfly', true) !== true || !thisFighter || !isInPlay(ctx.match, thisFighter)) return [];
        if (isCombatWinner(ctx.match, combat, owner)) return [];
        return [{ kind: 'recover', target: thisFighter, amount: ctx.abilityData?.RecoverAmount ?? 3, source: ctx.card }];
      },
    },
  });

  // [124] StickAndMoveFloatScript: DuringCombat 若处于 Butterfly 状态，锁定对手战牌为印刷战力
  reg('StickAndMoveFloatScript', {
    timings: {
      DuringCombat: ctx => {
        const { owner, opposingCard } = getCardContext(ctx);
        const hero = playerHero(ctx.match, owner);
        if (!hero || !opposingCard || getAttr(hero, 'Butterfly', true) !== true) return [];
        const baseVal = getAttr(opposingCard, 'AttackDefenseValue', 0) ?? 0;
        return [{ kind: 'lockCombatValue', card: opposingCard, amount: baseVal }];
      },
    },
  });

  // [125] DefeatPeekAfterScript: AfterCombat 若你输了战斗（未赢）则查看对手手牌
  reg('DefeatPeekAfterScript', {
    timings: {
      AfterCombat: ctx => {
        const { owner, combat, opposingPlayer } = getCardContext(ctx);
        if (!owner || !opposingPlayer || isCombatWinner(ctx.match, combat, owner)) return [];
        return [{ kind: 'revealHand', player: owner, targetPlayer: opposingPlayer }];
      },
    },
  });

  // [126] VictorChooseShuffleIntoDeckScript: AfterCombat 若赢了战斗，检视对手手牌并选 1 张洗入其牌堆
  reg('VictorChooseShuffleIntoDeckScript', {
    timings: {
      AfterCombat: ctx => {
        const { owner, combat, opposingPlayer } = getCardContext(ctx);
        if (!owner || !opposingPlayer || !isCombatWinner(ctx.match, combat, owner)) return [];
        const oppHand = playerHand(opposingPlayer)?.children ?? [];
        if (oppHand.length === 0) return [];
        return [{
          kind: 'revealAndSelect',
          player: owner,
          targetPlayer: opposingPlayer,
          promptKey: 'PromptBuilders.StrongerThanTheSkill',
          options: cardOptions(oppHand),
          onSelect: ([cid], match) => [{ kind: 'putInDeck', player: opposingPlayer, card: match.entitiesById.get(cid), position: 'shuffle' }],
        }];
      },
    },
  });

  // [127] TheGreatestScript: AfterCombat 若己方本回合造成了至少 6 点伤害，获得 Ability.ActionsAmount(2) 点行动
  reg('TheGreatestScript', {
    timings: {
      AfterCombat: ctx => {
        const { owner } = getCardContext(ctx);
        if (!owner) return [];
        const dealt = getEffectiveIntAttr(owner, 'CombatDamageDealtThisTurn', 0);
        if (dealt < 6) return [];
        return [{ kind: 'addActions', player: owner, amount: ctx.abilityData?.ActionsAmount ?? 2, source: ctx.card }];
      },
    },
  });

  // --- Alice [137]..[141] ---
  // [137] SetValueVsHeroDuringScript: DuringCombat 若对手参战者为 Hero，本卡战力改为 5
  reg('SetValueVsHeroDuringScript', {
    timings: {
      DuringCombat: ctx => {
        const { opposingFighter } = getCardContext(ctx);
        if (!opposingFighter || !isHero(opposingFighter)) return [];
        return [{ kind: 'modifyCombatValue', card: ctx.card, amount: 5, op: 'set', source: ctx.card }];
      },
    },
  });

  // [138] LookingGlassScript: AfterCombat 选择两项不同效果：抽 2 / 回复 3 / 放置到任意其他空格
  reg('LookingGlassScript', {
    timings: {
      AfterCombat: ctx => {
        const { owner, thisFighter } = getCardContext(ctx);
        if (!owner) return [];
        const drawAmt = ctx.abilityData?.DrawAmount ?? 2;
        const recAmt = ctx.abilityData?.RecoverAmount ?? 3;
        const opts = [
          { id: 'draw', label: `抽 ${drawAmt} 张牌`, then: [{ kind: 'draw', player: owner, amount: drawAmt, source: ctx.card }] },
          { id: 'recover', label: `回复 ${recAmt} 点生命`, then: thisFighter ? [{ kind: 'recover', target: thisFighter, amount: recAmt, source: ctx.card }] : [] },
        ];
        opts.push({
          id: 'place',
          label: '将爱丽丝放到任意空格',
          then: [{
            kind: 'fn',
            run: match => {
              if (!thisFighter || !isInPlay(match, thisFighter) || !fighterCanLeave(thisFighter)) return [];
              return [{
                kind: 'selectEntities',
                playerId: owner.id,
                targetKind: 'space',
                promptKey: 'PromptBuilders.PlaceThisFighterAnywhere',
                min: 1,
                max: 1,
                options: spaceOptions(emptySpaces(match)),
                onSelect: ([sid], current) => [{ kind: 'moveFighterDirect', fighter: thisFighter, space: current.entitiesById.get(sid) }],
              }];
            },
          }],
        });
        return [{
          kind: 'selectEntities',
          playerId: owner.id,
          targetKind: 'option',
          promptKey: 'PromptBuilders.LookingGlass',
          min: 2,
          max: 2,
          options: opts.map(({ id, label }) => ({ id, label })),
          onSelect: ids => ids.flatMap(id => opts.find(opt => opt.id === id).then),
        }];
      },
    },
  });

  // [139] MoveFightersAfterScript: AfterCombat 己方全部在场战斗者移动至多 Ability.Move(2) 步
  reg('MoveFightersAfterScript', {
    timings: {
      AfterCombat: ctx => {
        const { owner } = getCardContext(ctx);
        const fighters = playerActiveFighters(ctx.match, owner).filter(fighterCanLeave);
        if (fighters.length === 0) return [];
        return [{
          kind: 'freeMove',
          playerId: owner.id,
          fighterIds: fighters.map(f => f.id),
          range: ctx.abilityData?.Move ?? 2,
          mandatoryMove: false,
          promptKey: 'PromptBuilders.MoveFightersAfter',
        }];
      },
    },
  });

  // [140] MillToBoostScript: DuringCombat 弃己方牌堆顶 1 张并将该卡 Boost 值加到本卡战力
  reg('MillToBoostScript', {
    timings: {
      DuringCombat: ctx => {
        const { owner } = getCardContext(ctx);
        const topCard = playerDeck(owner)?.children?.[0];
        if (!owner || !topCard) return [];
        return [
          { kind: 'discardCard', player: owner, card: topCard },
          { kind: 'modifyCombatValue', card: ctx.card, amount: getAttr(topCard, 'BoostValue', 0), source: ctx.card },
        ];
      },
    },
  });

  // [141] VictorChooseDiscardScript: AfterCombat 若赢了战斗，查看对手手牌并选 1 张弃置
  reg('VictorChooseDiscardScript', {
    timings: {
      AfterCombat: ctx => {
        const { owner, combat, opposingPlayer } = getCardContext(ctx);
        if (!owner || !opposingPlayer || !isCombatWinner(ctx.match, combat, owner)) return [];
        const oppHand = playerHand(opposingPlayer)?.children ?? [];
        if (oppHand.length === 0) return [];
        return [{
          kind: 'revealAndSelect',
          player: owner,
          targetPlayer: opposingPlayer,
          promptKey: 'PromptBuilders.VictorChooseDiscard',
          options: cardOptions(oppHand),
          onSelect: ([cid], match) => [{ kind: 'discardCard', player: opposingPlayer, card: match.entitiesById.get(cid) }],
        }];
      },
    },
  });
}
