import {
  ARCHETYPES,
  activeEnemiesInZoneOfFighter,
  adjacentFighters,
  adjacentSpaces,
  allSpacesList,
  cardOptions,
  emptyAdjacentSpaces,
  emptySpaces,
  emptySpacesInFighterZone,
  fighterCanLeave,
  fighterOptions,
  fighterSpace,
  fightersInZoneOfFighter,
  getAdjacentSpaces,
  getAttr,
  getCardContext,
  getEffectiveIntAttr,
  hasTag,
  isAttack,
  isCombatWinner,
  isSpaceWithoutFighter,
  isHero,
  isInPlay,
  isSidekick,
  opponentPlayers,
  playerActiveFighters,
  playerDeck,
  playerDefeatedFighters,
  playerDiscard,
  playerHand,
  playerHero,
  randomPickCard,
  spaceOptions,
  spacesInFighterZone,
} from './helpers.mjs';
import { allActiveFighters, opposingPlayers, spaceFighter } from '../queries.mjs';

/**
 * 注册 Bruce Lee 剩余、Sherlock Holmes、Beowulf、Dracula、King Arthur、Medusa、Robin Hood、Sinbad 卡牌脚本。
 */
export function registerBatchSherlockBeowulfDracula(registry) {
  const reg = (name, def) => registry.registerCardScript(`duel.canis.scripts.actions.${name}`, def);

  // --- Bruce Lee [32]..[35] ---
  // [32] LittleDragonScript: DuringCombat 若手牌为空，本卡战力改为 6
  reg('LittleDragonScript', {
    timings: {
      DuringCombat: ctx => {
        const { owner } = getCardContext(ctx);
        if ((playerHand(owner)?.children?.length ?? 0) !== 0) return [];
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

  // NunchakuScript 只修改本回合攻击值；额外行动由另一能力脚本处理。
  reg('NunchakuScript', {
    timings: {
      Scheme: ctx => {
        const { owner } = getCardContext(ctx);
        if (!owner) return [];
        const atkBonus = ctx.abilityData?.AttackDefenseValue ?? 1;
        return [{
          kind: 'addMod',
          target: owner,
          attribute: 'TurnBonusAttackDefenseValue',
          op: 'add',
          value: atkBonus,
          source: ctx.card,
        }];
      },
    },
  });

  // 伤害后检查所选目标是否死亡；若是，将本卡的弃牌目标设为己方手牌。
  // 网页仅在对局仍进行时推进伤害后的去向写入和计策弃置。
  reg('OneInchPunchScript', {
    timings: {
      Scheme: ctx => {
        const { owner, thisFighter } = getCardContext(ctx);
        if (!owner || !thisFighter || !isInPlay(ctx.match, thisFighter)) return [];
        const adj = adjacentFighters(ctx.match, thisFighter);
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
          onSelect: ([fid], match) => {
            const target = match.entitiesById.get(fid);
            if (!target) return [];
            return [
              { kind: 'damage', targets: [target], amount, isCombatDamage: false, source: thisFighter },
              { kind: 'fn', run: () => getEffectiveIntAttr(target, 'Health', 0) <= 0
                ? [{ kind: 'setAttr', target: ctx.card, attribute: 'DiscardDestination', value: playerHand(owner)?.id }]
                : [] },
            ];
          },
        }];
      },
    },
  });

  // [35] TasteOfBloodScript: AfterCombat 若己方参战者当前生命 < 6 则抽 Ability.DrawAmount(3) 张
  reg('TasteOfBloodScript', {
    timings: {
      AfterCombat: ctx => {
        const { owner, thisFighter } = getCardContext(ctx);
        if (!owner || !thisFighter) return [];
        const hp = getEffectiveIntAttr(thisFighter, 'Health', 99);
        if (hp >= 6) return [];
        return [{ kind: 'draw', player: owner, amount: ctx.abilityData?.DrawAmount ?? 3, source: ctx.card }];
      },
    },
  });

  // --- Sherlock Holmes [36]..[44], [48], [51], [54] ---
  // [36] AdministerAidScript: Scheme 将行动者(Dr.Watson)放置到己方英雄相邻空格
  reg('AdministerAidScript', {
    timings: {
      Scheme: ctx => {
        const { owner, thisFighter } = getCardContext(ctx);
        const hero = playerHero(ctx.match, owner);
        if (!owner || !thisFighter || !hero || !isInPlay(ctx.match, hero) || !fighterCanLeave(thisFighter)) return [];
        const spaces = adjacentSpaces(ctx.match, fighterSpace(ctx.match, hero)).filter(space =>
          isSpaceWithoutFighter(space) || fighterSpace(ctx.match, thisFighter) === space);
        if (spaces.length === 0) return [];
        return [{
          kind: 'selectEntities',
          playerId: owner.id,
          targetKind: 'space',
          promptKey: 'PromptBuilders.AdministerAid',
          min: 1,
          max: 1,
          options: spaceOptions(spaces),
          onSelect: ([sid], match) => {
            const sp = match.entitiesById.get(sid);
            return sp ? [{ kind: 'moveFighterDirect', fighter: thisFighter, space: sp }] : [];
          },
        }];
      },
    },
  });

  // 筛选函数 0x3a129d4 比较 AttackValue 并排除 Scheme；伤害仍取弃牌的 BoostValue。
  reg('ConfirmSuspicionScript', {
    timings: {
      Scheme: ctx => {
        const { owner } = getCardContext(ctx);
        const opps = opposingPlayers(ctx.match, owner).filter(p =>
          getAttr(p, 'Eliminated', false) !== true && playerHand(p)?.children.length > 0,
        );
        if (!owner || opps.length === 0) return [];
        const pickValuePrompt = opp => ({
          kind: 'choicePrompt',
          playerId: owner.id,
          promptKey: 'PromptBuilders.ConfirmSuspicion',
          canCancel: false,
          options: [0, 1, 2, 3, 4, 5, 6, 7].map(val => ({
            id: String(val),
            label: `猜测攻防值 ${val}`,
            metadata: { guess: val },
            onSelect: match => {
              const hand = playerHand(opp)?.children ?? [];
              const matching = hand.filter(c => c.entityName !== 'Scheme' && getEffectiveIntAttr(c, 'AttackDefenseValue', null) === val);
              if (matching.length === 0) {
                return [{ kind: 'revealHand', player: owner, targetPlayer: opp }];
              }
              return [{
                kind: 'selectEntities',
                playerId: opp.id,
                targetKind: 'card',
                promptKey: 'PromptBuilders.Discard',
                min: 1,
                max: 1,
                options: cardOptions(matching),
                onSelect: ([cid], m2) => {
                  const pickedCard = m2.entitiesById.get(cid);
                  if (!pickedCard) return [];
                  const dmg = getAttr(pickedCard, 'BoostValue', 0) ?? 0;
                  const oppHero = playerHero(m2, opp);
                  const out = [{ kind: 'discardCard', player: opp, card: pickedCard }];
                  if (oppHero && isInPlay(m2, oppHero) && dmg > 0) {
                    out.push({
                      kind: 'damage',
                      targets: [oppHero],
                      amount: dmg,
                      isCombatDamage: false,
                      source: ctx.card,
                    });
                  }
                  return out;
                },
              }];
            },
          })),
        });
        if (opps.length === 1) return [pickValuePrompt(opps[0])];
        return [{
          kind: 'selectEntities',
          playerId: owner.id,
          targetKind: 'player',
          promptKey: 'PromptBuilders.ChooseOpponent',
          min: 1,
          max: 1,
          options: opps.map(p => ({ id: p.id, label: p.attributes.Name })),
          onSelect: ([pid], match) => [pickValuePrompt(match.playersById.get(pid))],
        }];
      },
    },
  });

  // [38] CounterpunchScript: AfterCombat 若敌方参战者与己方参战者相邻，对其造成 2 伤害
  reg('CounterpunchScript', {
    timings: {
      AfterCombat: ctx => {
        const { thisFighter, opposingFighter } = getCardContext(ctx);
        if (!thisFighter || !opposingFighter || !isInPlay(ctx.match, thisFighter) || !isInPlay(ctx.match, opposingFighter)) return [];
        if (!adjacentFighters(ctx.match, thisFighter).includes(opposingFighter)) return [];
        return [{
          kind: 'damage',
          targets: [opposingFighter],
          amount: ctx.abilityData?.DamageAmount ?? 2,
          isCombatDamage: false,
          source: thisFighter,
        }];
      },
    },
  });

  // [39] DeduceStrategyScript: DuringCombat 可选将对手战牌的战力改为其 Boost 值
  reg('DeduceStrategyScript', {
    timings: {
      DuringCombat: ctx => {
        const { owner, opposingCard } = getCardContext(ctx);
        if (!owner || !opposingCard) return [];
        const boostVal = getEffectiveIntAttr(opposingCard, 'BoostValue', 0);
        return [{
          kind: 'choicePrompt',
          playerId: owner.id,
          promptKey: 'PromptBuilders.DeduceStrategy',
          canCancel: false,
          options: [
            {
              id: 'confirm',
              label: `改为 Boost 值 (${boostVal})`,
              then: [{ kind: 'modifyCombatValue', card: opposingCard, amount: boostVal, op: 'set', source: ctx.card }],
            },
            { id: 'decline', label: '保持原值', then: [] },
          ],
        }];
      },
    },
  });

  // [40] OpponentLoserDrawScript: AfterCombat 若你赢得战斗，对手抽 1
  reg('OpponentLoserDrawScript', {
    timings: {
      AfterCombat: ctx => {
        const { owner, combat, opposingPlayer } = getCardContext(ctx);
        if (!owner || !opposingPlayer || !isCombatWinner(ctx.match, combat, owner)) return [];
        return [{ kind: 'draw', player: opposingPlayer, amount: ctx.abilityData?.DrawAmount ?? 1, source: ctx.card }];
      },
    },
  });

  // [41] LoserDrawScript: AfterCombat 若你未赢得战斗，你抽 2
  reg('LoserDrawScript', {
    timings: {
      AfterCombat: ctx => {
        const { owner, combat } = getCardContext(ctx);
        if (!owner || isCombatWinner(ctx.match, combat, owner)) return [];
        return [{ kind: 'draw', player: owner, amount: ctx.abilityData?.DrawAmount ?? 2, source: ctx.card }];
      },
    },
  });

  // [42] Elementary1Script: PostDefense 声明预测的对手卡牌印刷战力值 (0..7)
  reg('Elementary1Script', {
    timings: {
      PostDefense: ctx => {
        const { owner } = getCardContext(ctx);
        if (!owner) return [];
        const predict = {
          kind: 'choicePrompt',
          playerId: owner.id,
          promptKey: 'PromptBuilders.Elementary',
          canCancel: false,
          options: [0, 1, 2, 3, 4, 5, 6, 7].map(val => ({
            id: String(val),
            label: `预测印刷战力 ${val}`,
            then: [{ kind: 'setAttr', target: ctx.card, attribute: 'PredictedValue', value: val }],
          })),
        };
        return [{ kind: 'revealCards', player: owner, targetPlayer: owner, cards: [ctx.card], then: [predict] }];
      },
    },
  });

  // [43] Elementary2Script: Immediate 若预测值等于对手卡牌基础 AttackDefenseValue，取消并忽略对手卡牌战力
  reg('Elementary2Script', {
    timings: {
      Immediate: ctx => {
        const { opposingCard, combat } = getCardContext(ctx);
        if (!opposingCard || !combat) return [];
        const pred = getAttr(ctx.card, 'PredictedValue', null);
        const printed = getAttr(opposingCard, 'AttackDefenseValue', null);
        if (pred === null || printed === null || pred !== printed) return [];
        return [
          { kind: 'cancelCard', target: opposingCard, source: ctx.card },
          { kind: 'ignoreCard', target: opposingCard, combat },
        ];
      },
    },
  });

  // [44] DiscardSchemeScript: Scheme 检视对手手牌并选择 1 张弃置
  reg('DiscardSchemeScript', {
    timings: {
      Scheme: ctx => {
        const { owner } = getCardContext(ctx);
        const opps = opposingPlayers(ctx.match, owner).filter(p =>
          getAttr(p, 'Eliminated', false) !== true && playerHand(p)?.children.length > 0,
        );
        if (!owner || opps.length === 0) return [];
        const pickAndDiscard = opp => {
          const hand = playerHand(opp)?.children ?? [];
          const req = Math.min(hand.length, ctx.abilityData?.DiscardAmount ?? 1);
          if (req <= 0) return [];
          return [{ kind: 'clearUndo' }, {
            kind: 'revealAndSelect',
            player: owner,
            targetPlayer: opp,
            promptKey: 'PromptBuilders.DiscardFromOpponent',
            min: req,
            max: req,
            options: cardOptions(hand),
            onSelect: (cids, match) => cids.map(cid => ({
              kind: 'discardCard',
              player: opp,
              card: match.entitiesById.get(cid),
            })),
          }, { kind: 'clearUndo' }];
        };
        if (opps.length === 1) return pickAndDiscard(opps[0]);
        return [{
          kind: 'selectEntities',
          playerId: owner.id,
          targetKind: 'player',
          promptKey: 'PromptBuilders.ChooseOpponent',
          min: 1,
          max: 1,
          options: opps.map(p => ({ id: p.id, label: p.attributes.Name })),
          onSelect: ([pid], match) => pickAndDiscard(match.playersById.get(pid)),
        }];
      },
    },
  });

  // [48] FixedPointChangingAgeScript: AfterCombat 若己方 SherlockHolmes 与行动者相邻，则两者各回复 1 生命
  reg('FixedPointChangingAgeScript', {
    timings: {
      AfterCombat: ctx => {
        const { owner, thisFighter } = getCardContext(ctx);
        if (!owner || !thisFighter || !isInPlay(ctx.match, thisFighter)) return [];
        const adjRef = adjacentFighters(ctx.match, thisFighter).filter(
          f => f.ownerId === owner.id && f.archId === ARCHETYPES.SherlockHolmes,
        );
        if (adjRef.length === 0) return [];
        const healTargets = [thisFighter, ...adjRef].filter(f => isInPlay(ctx.match, f));
        return healTargets.map(t => ({ kind: 'recover', target: t, amount: 1, source: ctx.card }));
      },
    },
  });

  // [51] MasterOfDisguiseScript: Scheme 选择一名对手英雄交换空间位置，并对该对手英雄造成 1 伤害
  reg('MasterOfDisguiseScript', {
    timings: {
      Scheme: ctx => {
        const { owner, thisFighter } = getCardContext(ctx);
        const myHero = (thisFighter && isHero(thisFighter)) ? thisFighter : playerHero(ctx.match, owner);
        const oppHeroes = opposingPlayers(ctx.match, owner)
          .map(p => playerHero(ctx.match, p))
          .filter(h => h && isInPlay(ctx.match, h));
        if (!owner || !myHero || !isInPlay(ctx.match, myHero) || oppHeroes.length === 0) return [];
        const dmg = ctx.abilityData?.DamageAmount ?? 1;
        const doSwap = targetHero => [
          ...(fighterCanLeave(myHero) && fighterCanLeave(targetHero)
            ? [{ kind: 'swapFighters', fighterA: myHero, fighterB: targetHero }] : []),
          { kind: 'damage', targets: [targetHero], amount: dmg, isCombatDamage: false, source: myHero },
        ];
        if (oppHeroes.length === 1) return doSwap(oppHeroes[0]);
        return [{
          kind: 'selectEntities',
          playerId: owner.id,
          targetKind: 'fighter',
          promptKey: 'PromptBuilders.ChooseOpponent',
          min: 1,
          max: 1,
          options: fighterOptions(oppHeroes),
          onSelect: ([fid], match) => doSwap(match.entitiesById.get(fid)),
        }];
      },
    },
  });

  // [54] VictorPeekScript: AfterCombat 若你赢了战斗，查看对手手牌
  reg('VictorPeekScript', {
    timings: {
      AfterCombat: ctx => {
        const { owner, combat, opposingPlayer } = getCardContext(ctx);
        if (!owner || !opposingPlayer || !isCombatWinner(ctx.match, combat, owner)) return [];
        return [{
          kind: 'revealHand',
          player: owner,
          targetPlayer: opposingPlayer,
          cards: playerHand(opposingPlayer)?.children ?? [],
        }];
      },
    },
  });

  // --- Beowulf [45], [46], [47], [49], [50], [52], [53], [55], [56], [57], [58] ---
  // [45] GainRageImmScript: Immediate 获得 1 点 Rage
  reg('GainRageImmScript', {
    timings: {
      Immediate: ctx => {
        const { owner } = getCardContext(ctx);
        const hero = playerHero(ctx.match, owner);
        return hero ? [{ kind: 'changeRage', fighter: hero, delta: 1 }] : [];
      },
    },
  });

  // [46] EpicPoemScript: DuringCombat 增加你当前 Rage 数量的战力
  reg('EpicPoemScript', {
    timings: {
      DuringCombat: ctx => {
        const { owner } = getCardContext(ctx);
        const hero = playerHero(ctx.match, owner);
        const rage = getEffectiveIntAttr(hero, 'RageAmount', 0);
        if (rage <= 0) return [];
        return [{ kind: 'modifyCombatValue', card: ctx.card, amount: rage, op: 'add', source: ctx.card }];
      },
    },
  });

  // [47] LoserOpponentDrawScript: AfterCombat 若你未赢得战斗，对手抽 2 张
  reg('LoserOpponentDrawScript', {
    timings: {
      AfterCombat: ctx => {
        const { owner, combat, opposingPlayer } = getCardContext(ctx);
        if (!owner || !opposingPlayer || isCombatWinner(ctx.match, combat, owner)) return [];
        return [{ kind: 'draw', player: opposingPlayer, amount: ctx.abilityData?.DrawAmount ?? 2, source: ctx.card }];
      },
    },
  });

  // 原选择器可选至多当前 Rage 个不同按钮；所选按钮按结果数组顺序结算。
  reg('GoldenDrinkingHornScript', {
    timings: {
      Scheme: ctx => {
        const { owner, thisFighter } = getCardContext(ctx);
        const hero = playerHero(ctx.match, owner);
        const rage = getEffectiveIntAttr(hero, 'RageAmount', 0);
        if (!owner || !hero || rage < 1) return [];
        const drawAmt = ctx.abilityData?.DrawAmount ?? 2;
        const moveAmt = ctx.abilityData?.Move ?? 4;
        const recAmt = ctx.abilityData?.RecoverAmount ?? 2;
        return [{
          kind: 'selectEntities',
          playerId: owner.id,
          targetKind: 'option',
          promptKey: 'PromptBuilders.GoldenDrinkingHorn',
          min: 0,
          max: Math.min(rage, 3),
          options: [
            { id: 'draw', label: `耗 1 怒：抽 ${drawAmt} 张牌` },
            { id: 'move', label: `耗 1 怒：移动至多 ${moveAmt} 格` },
            { id: 'recover', label: `耗 1 怒：回复 ${recAmt} 生命` },
          ],
          onSelect: selected => selected.flatMap(id => {
            const spend = { kind: 'changeRage', fighter: hero, delta: -1 };
            if (id === 'draw') return [spend, { kind: 'draw', player: owner, amount: drawAmt, source: ctx.card }];
            if (id === 'move') return [spend, { kind: 'fn', run: match =>
              thisFighter && isInPlay(match, thisFighter) && fighterCanLeave(thisFighter)
                ? [{ kind: 'freeMove', playerId: owner.id, fighterIds: [thisFighter.id], range: moveAmt, mandatoryMove: false }]
                : [] }];
            if (id === 'recover') return [spend, ...(thisFighter ? [{ kind: 'recover', target: thisFighter, amount: recAmt, source: ctx.card }] : [])];
            return [];
          }),
        }];
      },
    },
  });

  // [50] HotForBattleScript: AfterCombat 若己方英雄在场且 Wiglaf/Beowulf 均在场，可选交换两者位置
  reg('HotForBattleScript', {
    timings: {
      AfterCombat: ctx => {
        const { owner } = getCardContext(ctx);
        if (!owner) return [];
        const fighters = playerActiveFighters(ctx.match, owner);
        const wiglaf = fighters.find(f => f.archId === ARCHETYPES.Wiglaf);
        const beowulf = fighters.find(f => f.archId === ARCHETYPES.Beowulf);
        if (!wiglaf || !beowulf || !fighterCanLeave(wiglaf) || !fighterCanLeave(beowulf)) return [];
        return [{
          kind: 'choicePrompt',
          playerId: owner.id,
          promptKey: 'PromptBuilders.HotForBattle',
          canCancel: false,
          options: [
            { id: 'confirm', label: '交换贝奥武夫与维格拉夫的位置', then: [{ kind: 'swapFighters', fighterA: wiglaf, fighterB: beowulf }] },
            { id: 'decline', label: '不交换', then: [] },
          ],
        }];
      },
    },
  });

  // 赢得战斗且对手参战者是仍存活的随从时，可消耗 3 Rage 击败该随从。
  reg('NoContestExpectethScript', {
    timings: {
      AfterCombat: ctx => {
        const { owner, combat, opposingFighter, thisFighter } = getCardContext(ctx);
        const hero = playerHero(ctx.match, owner);
        if (!owner || !hero || !opposingFighter || !isSidekick(opposingFighter) || !isInPlay(ctx.match, opposingFighter)) return [];
        if (!isCombatWinner(ctx.match, combat, owner)) return [];
        if (getEffectiveIntAttr(hero, 'RageAmount', 0) < 3) return [];
        return [{
          kind: 'choicePrompt',
          playerId: owner.id,
          promptKey: 'PromptBuilders.NoContestExpecteth',
          canCancel: false,
          options: [
            {
              id: 'confirm',
              label: `耗 3 怒：击败 ${opposingFighter.attributes.ShortName}`,
              then: [
                { kind: 'changeRage', fighter: hero, delta: -3 },
                { kind: 'defeatFighter', target: opposingFighter, source: thisFighter ?? ctx.card },
              ],
            },
            { id: 'decline', label: '保留 Rage', then: [] },
          ],
        }];
      },
    },
  });

  // 先伤害相邻 Beowulf，再伤害其他相邻战士；第一步有目标时获得行动。
  reg('RemnantOfValorScript', {
    timings: {
      Scheme: ctx => {
        const { owner, thisFighter } = getCardContext(ctx);
        if (!owner || !thisFighter || !isInPlay(ctx.match, thisFighter)) return [];
        const adj = adjacentFighters(ctx.match, thisFighter);
        const beowulfTargets = adj.filter(f => f.archId === ARCHETYPES.Beowulf);
        const steps = [];
        if (beowulfTargets.length > 0) {
          steps.push({ kind: 'damage', targets: beowulfTargets, amount: 1, isCombatDamage: false, source: thisFighter });
        }
        steps.push({ kind: 'fn', run: match => {
          const others = adjacentFighters(match, thisFighter).filter(f => f.archId !== ARCHETYPES.Beowulf);
          return others.length ? [{ kind: 'damage', targets: others, amount: 1, isCombatDamage: false, source: thisFighter }] : [];
        } });
        if (beowulfTargets.length > 0) steps.push({ kind: 'addActions', player: owner, amount: ctx.abilityData?.ActionsAmount ?? 1, source: ctx.card });
        return steps;
      },
    },
  });

  // 先可选耗 2 Rage 改战力，再独立检查是否可耗 1 Rage BOOST。
  reg('AncientHeirloomScript', {
    timings: {
      DuringCombat: ctx => {
        const { owner } = getCardContext(ctx);
        const hero = playerHero(ctx.match, owner);
        if (!owner || !hero) return [];
        const rage = getEffectiveIntAttr(hero, 'RageAmount', 0);
        if (rage < 1) return [];
        const boostStep = { kind: 'fn', run: match => {
          const hand = playerHand(owner)?.children ?? [];
          if (getEffectiveIntAttr(hero, 'RageAmount', 0) < 1 || hand.length === 0) return [];
          return [{
            kind: 'selectEntities', playerId: owner.id, targetKind: 'card',
            promptKey: 'PromptBuilders.BoostAttack', min: 0, max: 1, options: cardOptions(hand),
            onSelect: ([cid], m2) => {
              if (!cid) return [];
              const boostCard = m2.entitiesById.get(cid);
              return boostCard ? [
                { kind: 'changeRage', fighter: hero, delta: -1 },
                { kind: 'boostCombatCard', boostCard, targetCard: ctx.card, discardSource: true, player: owner },
              ] : [];
            },
          }];
        } };
        if (rage < 2) return [boostStep];
        const value = ctx.abilityData?.AttackDefenseValue ?? 5;
        return [{
          kind: 'choicePrompt',
          playerId: owner.id,
          promptKey: 'PromptBuilders.AncientHeirloom1',
          canCancel: false,
          options: [
            {
              id: 'confirm',
              label: `耗 2 怒将战力改为 ${value}`,
              then: [
                  { kind: 'changeRage', fighter: hero, delta: -2 },
                  { kind: 'modifyCombatValue', card: ctx.card, amount: value, op: 'set', source: ctx.card },
                  boostStep,
              ],
            },
            { id: 'decline', label: '不改变战力', then: [boostStep] },
          ],
        }];
      },
    },
  });

  // [56] EqualOfGrendelScript: Immediate 若 Rage>=2 可耗 2 Rage 对敌方参战者造成等同其卡牌印刷战力的伤害
  reg('EqualOfGrendelScript', {
    timings: {
      Immediate: ctx => {
        const { owner, opposingCard, opposingFighter, thisFighter } = getCardContext(ctx);
        const hero = playerHero(ctx.match, owner);
        if (!owner || !hero || !opposingCard || !opposingFighter || !isInPlay(ctx.match, opposingFighter)) return [];
        if (getEffectiveIntAttr(hero, 'RageAmount', 0) < 2) return [];
        const printedVal = getAttr(opposingCard, 'AttackDefenseValue', 0) ?? 0;
        return [{
          kind: 'choicePrompt',
          playerId: owner.id,
          promptKey: 'PromptBuilders.EqualOfGrendel',
          canCancel: false,
          options: [
            {
              id: 'confirm',
              label: `耗 2 怒：对 ${opposingFighter.attributes.ShortName} 造成 ${printedVal} 点伤害`,
              then: [
                { kind: 'changeRage', fighter: hero, delta: -2 },
                { kind: 'damage', targets: [opposingFighter], amount: printedVal, isCombatDamage: false, source: thisFighter ?? ctx.card },
              ],
            },
            { id: 'decline', label: '不消耗 Rage', then: [] },
          ],
        }];
      },
    },
  });

  // [57] TheWarKingScript: DuringCombat 消耗 0..Rage 点 Rage，每点 +2 战力
  reg('TheWarKingScript', {
    timings: {
      DuringCombat: ctx => {
        const { owner } = getCardContext(ctx);
        const hero = playerHero(ctx.match, owner);
        const rage = getEffectiveIntAttr(hero, 'RageAmount', 0);
        if (!owner || !hero || rage <= 0) return [];
        const opts = [];
        for (let spend = 0; spend <= rage; spend++) {
          opts.push({
            id: String(spend),
            label: spend === 0 ? '不消耗 Rage' : `消耗 ${spend} Rage (+${spend * 2} 战力)`,
            then: spend === 0
              ? []
              : [
                  { kind: 'changeRage', fighter: hero, delta: -spend },
                  { kind: 'modifyCombatValue', card: ctx.card, amount: spend * 2, op: 'add', source: ctx.card },
                ],
          });
        }
        return [{
          kind: 'choicePrompt',
          playerId: owner.id,
          promptKey: 'PromptBuilders.TheWarKing',
          canCancel: false,
          options: opts,
        }];
      },
    },
  });

  // [58] VigorAndCourageScript: Scheme 选一位对手随机弃 1 张手牌，并获得等额于其 Boost 值的 Rage
  reg('VigorAndCourageScript', {
    timings: {
      Scheme: ctx => {
        const { owner } = getCardContext(ctx);
        const hero = playerHero(ctx.match, owner);
        const opps = opponentPlayers(ctx.match, owner);
        if (!owner || !hero || opps.length === 0) return [];
        const runFor = opp => {
          const picked = randomPickCard(ctx.match, playerHand(opp)?.children ?? []);
          if (!picked) return [];
          const boostVal = getAttr(picked, 'BoostValue', 0) ?? 0;
          return [
            { kind: 'discardCard', player: opp, card: picked },
            ...(boostVal > 0 ? [{ kind: 'changeRage', fighter: hero, delta: boostVal }] : []),
          ];
        };
        if (opps.length === 1) return runFor(opps[0]);
        return [{
          kind: 'selectEntities',
          playerId: owner.id,
          targetKind: 'player',
          promptKey: 'PromptBuilders.ChooseOpponent',
          min: 1,
          max: 1,
          options: opps.map(p => ({ id: p.id, label: p.attributes.Name })),
          onSelect: ([pid], match) => runFor(match.playersById.get(pid)),
        }];
      },
    },
  });

  // --- Dracula [59]..[66] ---
  // [59] BeastformScript: DuringCombat 弃置任意数量手牌，每张 +1 战力
  reg('BeastformScript', {
    timings: {
      DuringCombat: ctx => {
        const { owner } = getCardContext(ctx);
        const hand = playerHand(owner)?.children ?? [];
        if (hand.length === 0) return [];
        return [{
          kind: 'selectEntities',
          playerId: owner.id,
          targetKind: 'card',
          promptKey: 'PromptBuilders.Discard',
          min: 0,
          max: hand.length,
          options: cardOptions(hand),
          onSelect: (cids, match) => {
            if (!cids || cids.length === 0) return [];
            const steps = cids.map(cid => ({
              kind: 'discardCard',
              player: owner,
              card: match.entitiesById.get(cid),
              suppressEvent: false,
            }));
            steps.push({ kind: 'modifyCombatValue', card: ctx.card, amount: cids.length, op: 'add', source: ctx.card });
            return steps;
          },
        }];
      },
    },
  });

  // [60] DoMyBiddingScript: Immediate 防御方接管攻击者手牌选择一张攻击牌替换当前攻击
  reg('DoMyBiddingScript', {
    timings: {
      Immediate: ctx => [{ kind: 'replaceAttackCard', combat: ctx.combat }],
    },
  });

  // [61] FeedingFrenzyScript: DuringCombat 敌方参战者所在区域内每有一名在场 Sister，本卡 +1 战力
  reg('FeedingFrenzyScript', {
    timings: {
      DuringCombat: ctx => {
        const { opposingFighter } = getCardContext(ctx);
        if (!opposingFighter || !isInPlay(ctx.match, opposingFighter)) return [];
        const sistersCount = fightersInZoneOfFighter(ctx.match, opposingFighter, { includeSelf: true }).filter(
          f => f.archId === ARCHETYPES.Sister,
        ).length;
        if (sistersCount <= 0) return [];
        const amount = sistersCount * (ctx.abilityData?.AttackDefenseValue ?? 1);
        return [{ kind: 'modifyCombatValue', card: ctx.card, amount, op: 'add', source: ctx.card }];
      },
    },
  });

  // [62] LookIntoMyEyesScript: DuringCombat 增加等同于对手战牌 Boost 值的战力
  reg('LookIntoMyEyesScript', {
    timings: {
      DuringCombat: ctx => {
        const { opposingCard } = getCardContext(ctx);
        if (!opposingCard) return [];
        const bv = getAttr(opposingCard, 'BoostValue', 0) ?? 0;
        if (bv <= 0) return [];
        return [{ kind: 'modifyCombatValue', card: ctx.card, amount: bv, op: 'add', source: ctx.card }];
      },
    },
  });

  // [63] PlaceHeroSchemeScript: Scheme 将己方英雄放置到全场任意空格 (Mistform)
  reg('PlaceHeroSchemeScript', {
    timings: {
      Scheme: ctx => {
        const { owner } = getCardContext(ctx);
        const hero = playerHero(ctx.match, owner);
        const spaces = emptySpaces(ctx.match);
        if (!owner || !hero || !isInPlay(ctx.match, hero) || !fighterCanLeave(hero) || spaces.length === 0) return [];
        return [{
          kind: 'selectEntities',
          playerId: owner.id,
          targetKind: 'space',
          promptKey: 'PromptBuilders.PlaceThisFighterAnywhere',
          min: 1,
          max: 1,
          options: spaceOptions(spaces),
          onSelect: ([sid], match) => {
            const sp = match.entitiesById.get(sid);
            return sp ? [{ kind: 'moveFighterDirect', fighter: hero, space: sp }] : [];
          },
        }];
      },
    },
  });

  // [64] PreyUponScript: Scheme 对所有相邻敌方战斗者各造成 1 伤害，并回复受伤目标数量 (1/each) 的生命
  reg('PreyUponScript', {
    timings: {
      Scheme: ctx => {
        const { owner, thisFighter } = getCardContext(ctx);
        if (!owner || !thisFighter || !isInPlay(ctx.match, thisFighter)) return [];
        const enemies = adjacentFighters(ctx.match, thisFighter, { hostileOnly: true });
        if (enemies.length === 0) return [];
        return [
          { kind: 'damage', targets: enemies, amount: ctx.abilityData?.DamageAmount ?? 1, isCombatDamage: false, source: thisFighter },
          { kind: 'recover', target: thisFighter, amount: enemies.length * (ctx.abilityData?.RecoverAmount ?? 1), source: ctx.card },
        ];
      },
    },
  });

  // [65] RaveningSeductionScript: Scheme 选全场任意战斗者移动至多 2 步，再对其造成与它相邻的 Sister 数量伤害
  reg('RaveningSeductionScript', {
    timings: {
      Scheme: ctx => {
        const { owner } = getCardContext(ctx);
        const targets = allActiveFighters(ctx.match);
        if (!owner || targets.length === 0) return [];
        return [{
          kind: 'selectEntities',
          playerId: owner.id,
          targetKind: 'fighter',
          promptKey: 'PromptBuilders.ChooseFighterToMove',
          min: 1,
          max: 1,
          options: fighterOptions(targets),
          onSelect: ([fid]) => [{
            kind: 'freeMove',
            playerId: owner.id,
            fighterIds: [fid],
            range: ctx.abilityData?.Move ?? 2,
            mandatoryMove: false,
            promptKey: 'PromptBuilders.MoveFighter',
            onDone: match => {
              const target = match.entitiesById.get(fid);
              if (!target || !isInPlay(match, target)) return [];
              const adjSisters = adjacentFighters(match, target).filter(f => f.archId === ARCHETYPES.Sister).length;
              return adjSisters > 0
                ? [{ kind: 'damage', targets: [target], amount: adjSisters, isCombatDamage: false, source: ctx.card }]
                : [];
            },
          }],
        }];
      },
    },
  });

  // [66] ThirstForSustenanceScript: AfterCombat 若赢了战斗，将己方在场 Dracula 放到与敌方参战者相邻的空格
  reg('ThirstForSustenanceScript', {
    timings: {
      AfterCombat: ctx => {
        const { owner, combat, opposingFighter } = getCardContext(ctx);
        const dracula = playerActiveFighters(ctx.match, owner).find(f => f.archId === ARCHETYPES.Dracula);
        if (!owner || !dracula || !opposingFighter || !isCombatWinner(ctx.match, combat, owner)) return [];
        if (!isInPlay(ctx.match, opposingFighter) || !fighterCanLeave(dracula)) return [];
        const adjSpaces = getAdjacentSpaces(ctx.match, fighterSpace(ctx.match, opposingFighter), { ignoreClosedDoors: false })
          .filter(space => !spaceFighter(space) || spaceFighter(space) === dracula);
        if (adjSpaces.length === 0) return [];
        return [{
          kind: 'selectEntities',
          playerId: owner.id,
          targetKind: 'space',
          promptKey: 'PromptBuilders.ThirstForSustenance',
          min: 1,
          max: 1,
          options: spaceOptions(adjSpaces),
          onSelect: ([sid], match) => {
            const sp = match.entitiesById.get(sid);
            return sp ? [{ kind: 'moveFighterDirect', fighter: dracula, space: sp }] : [];
          },
        }];
      },
    },
  });

  // --- King Arthur [92]..[98] ---
  // [92] PreventDamageScript: DuringCombat 免疫本次战斗所有战斗伤害
  reg('PreventDamageScript', {
    timings: {
      DuringCombat: ctx => [{ kind: 'ignoreCombatDamage', combat: ctx.combat }],
    },
  });

  // [93] TeleportAfterScript: AfterCombat 可将行动者放置到全场任意空格
  reg('TeleportAfterScript', {
    timings: {
      AfterCombat: ctx => {
        const { owner, thisFighter } = getCardContext(ctx);
        if (!owner || !thisFighter || !isInPlay(ctx.match, thisFighter) || !fighterCanLeave(thisFighter)) return [];
        const spaces = emptySpaces(ctx.match);
        if (spaces.length === 0) return [];
        return [{
          kind: 'selectEntities',
          playerId: owner.id,
          targetKind: 'space',
          promptKey: 'PromptBuilders.PlaceThisFighterAnywhere',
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

  // [94] MoveAllSchemeScript: Scheme 将全场双方在场战斗者各移动至多 3 格
  reg('MoveAllSchemeScript', {
    timings: {
      Scheme: ctx => {
        const { owner } = getCardContext(ctx);
        if (!owner) return [];
        const fighters = allActiveFighters(ctx.match).filter(fighterCanLeave);
        if (fighters.length === 0) return [];
        return [{
          kind: 'freeMove',
          playerId: owner.id,
          fighterIds: fighters.map(f => f.id),
          range: ctx.abilityData?.Move ?? 3,
          mandatoryMove: false,
          promptKey: 'PromptBuilders.MoveAllFighters',
        }];
      },
    },
  });

  // [95] ProphecyScript: Scheme 看牌堆顶 4 张，保留最多 2 张入手，其余放回牌堆顶（任意顺序）
  reg('ProphecyScript', {
    timings: {
      Scheme: ctx => {
        const { owner } = getCardContext(ctx);
        const deck = playerDeck(owner);
        const hand = playerHand(owner);
        if (!owner || !deck || !hand || deck.children.length === 0) return [];
        const topCards = deck.children.slice(0, ctx.abilityData?.DrawAmount ?? 4);
        if (topCards.length <= 2) {
          return topCards.map(c => ({ kind: 'returnToHand', player: owner, card: c }));
        }
        return [{
          kind: 'selectEntities',
          playerId: owner.id,
          targetKind: 'card',
          promptKey: 'PromptBuilders.ProphecyKeep',
          min: 2,
          max: 2,
          options: cardOptions(topCards),
          onSelect: (keepIds, match) => {
            const keepSet = new Set(keepIds);
            const steps = keepIds.map(cid => ({
              kind: 'returnToHand',
              player: owner,
              card: match.entitiesById.get(cid),
            }));
            const remaining = topCards.filter(c => !keepSet.has(c.id));
            if (remaining.length > 1) {
              steps.push({
                kind: 'reorderCards',
                playerId: owner.id,
                promptKey: 'PromptBuilders.ProphecyOrder',
                cards: remaining,
                deck,
              });
            }
            return steps;
          },
        }];
      },
    },
  });

  // [96] 依次选择梅林区域内的格和一个相邻格，对两格里的对手造成伤害。
  // 只检查枚举首目标的阵亡。最后一队淘汰时网页直接停在终局，余下抽牌与弃置不推进。
  reg('RestlessSpiritsScript', {
    timings: {
      Scheme: ctx => {
        const { owner, thisFighter } = getCardContext(ctx);
        if (!owner || !thisFighter || !isInPlay(ctx.match, thisFighter)) return [];
        const candidateSpaces = spacesInFighterZone(ctx.match, thisFighter);
        if (candidateSpaces.length === 0) return [];
        const dmg = ctx.abilityData?.DamageAmount ?? 2;
        const drawAmt = ctx.abilityData?.DrawAmount ?? 1;
        return [{
          kind: 'selectEntities',
          playerId: owner.id,
          targetKind: 'space',
          promptKey: 'PromptBuilders.RestlessSpirits1',
          min: 1,
          max: 1,
          options: spaceOptions(candidateSpaces),
          onSelect: ([sid], match) => {
            const sp = match.entitiesById.get(sid);
            if (!sp) return [];
            const neighbors = adjacentSpaces(match, sp);
            if (!neighbors.length) return [];
            return [{
              kind: 'selectEntities', playerId: owner.id, targetKind: 'space',
              promptKey: 'PromptBuilders.RestlessSpirits2', min: 1, max: 1,
              options: spaceOptions(neighbors),
              onSelect: ([adjId], current) => {
                const affected = new Set([sp, current.entitiesById.get(adjId)]);
                const enemies = opposingPlayers(current, owner).flatMap(p => playerActiveFighters(current, p))
                  .filter(f => affected.has(fighterSpace(current, f)));
                if (!enemies.length) return [];
                return [
                  { kind: 'damage', targets: enemies, amount: dmg, isCombatDamage: false, source: ctx.card },
                  { kind: 'fn', run: m2 => (!isInPlay(m2, enemies[0]) || getEffectiveIntAttr(enemies[0], 'Health', 0) <= 0)
                    ? [{ kind: 'draw', player: owner, amount: drawAmt, source: ctx.card }] : [] },
                ];
              },
            }];
          },
        }];
      },
    },
  });

  // [97] TheHolyGrailScript: AfterCombat 若行动者当前生命 < 5，将其生命设为 8（Recover 8 - Health）
  reg('TheHolyGrailScript', {
    timings: {
      AfterCombat: ctx => {
        const { thisFighter } = getCardContext(ctx);
        if (!thisFighter || !isInPlay(ctx.match, thisFighter)) return [];
        const hp = getEffectiveIntAttr(thisFighter, 'Health', 99);
        if (hp >= 5) return [];
        const targetHp = ctx.abilityData?.RecoverAmount ?? 8;
        return [{ kind: 'recover', target: thisFighter, amount: Math.max(0, targetHp - hp), source: ctx.card }];
      },
    },
  });

  // [98] LadyLakeScript: Scheme 从牌堆或弃牌堆搜寻 Excalibur 加入手牌，并重洗牌堆
  reg('LadyLakeScript', {
    timings: {
      Scheme: ctx => {
        const { owner } = getCardContext(ctx);
        if (!owner) return [];
        const deck = playerDeck(owner);
        const discard = playerDiscard(owner);
        const inDiscard = discard?.children.find(c => c.archId === ARCHETYPES.Excalibur);
        const inDeck = deck?.children.find(c => c.archId === ARCHETYPES.Excalibur);
        const found = inDiscard ?? inDeck;
        const steps = [];
        if (found) steps.push({ kind: 'returnToHand', player: owner, card: found });
        if (inDeck) {
          steps.push({
            kind: 'fn',
            run: match => {
              const items = deck.children;
              for (let i = items.length - 1; i > 0; i--) {
                const j = match.randomInt ? match.randomInt(0, i + 1) : Math.floor(Math.random() * (i + 1));
                const tmp = items[i];
                items[i] = items[j];
                items[j] = tmp;
              }
              return [];
            },
          });
        }
        return steps;
      },
    },
  });

  // --- Medusa [109]..[111] ---
  // [109] DamageAnyRangeSchemeScript: Scheme 对行动者所在区域任意 1 名战斗者造成 Ability.DamageAmount(2) 伤害
  reg('DamageAnyRangeSchemeScript', {
    timings: {
      Scheme: ctx => {
        const { owner, thisFighter } = getCardContext(ctx);
        if (!owner || !thisFighter || !isInPlay(ctx.match, thisFighter)) return [];
        const zoneFighters = fightersInZoneOfFighter(ctx.match, thisFighter, { includeSelf: true });
        if (zoneFighters.length === 0) return [];
        const dmg = ctx.abilityData?.DamageAmount ?? 2;
        return [{
          kind: 'selectEntities',
          playerId: owner.id,
          targetKind: 'fighter',
          promptKey: 'PromptBuilders.DamageFighter',
          min: 1,
          max: 1,
          options: fighterOptions(zoneFighters),
          onSelect: ([fid], match) => {
            const target = match.entitiesById.get(fid);
            return target ? [{ kind: 'damage', targets: [target], amount: dmg, isCombatDamage: false, source: thisFighter }] : [];
          },
        }];
      },
    },
  });

  // [110] VictorDamageScript: AfterCombat 若你赢得战斗，对敌方参战者造成 8 伤害
  reg('VictorDamageScript', {
    timings: {
      AfterCombat: ctx => {
        const { owner, combat, opposingFighter, thisFighter } = getCardContext(ctx);
        if (!owner || !opposingFighter || !isInPlay(ctx.match, opposingFighter)) return [];
        if (!isCombatWinner(ctx.match, combat, owner)) return [];
        return [{
          kind: 'damage',
          targets: [opposingFighter],
          amount: ctx.abilityData?.DamageAmount ?? 8,
          isCombatDamage: false,
          source: thisFighter ?? ctx.card,
        }];
      },
    },
  });

  // [111] MoveSidekicksAfterScript: AfterCombat 己方全部在场随从移动至多 Ability.Move(3) 步
  reg('MoveSidekicksAfterScript', {
    timings: {
      AfterCombat: ctx => {
        const { owner } = getCardContext(ctx);
        const sidekicks = playerActiveFighters(ctx.match, owner).filter(f => isSidekick(f) && fighterCanLeave(f));
        if (sidekicks.length === 0) return [];
        return [{
          kind: 'freeMove',
          playerId: owner.id,
          fighterIds: sidekicks.map(s => s.id),
          range: ctx.abilityData?.Move ?? 3,
          mandatoryMove: false,
          promptKey: 'PromptBuilders.MoveSidekicks',
        }];
      },
    },
  });

  // --- Robin Hood [128]..[133] ---
  // [128] ResurrectAfterScript: AfterCombat 在英雄所在区域空格复活一名阵亡随从
  reg('ResurrectAfterScript', {
    timings: {
      AfterCombat: ctx => {
        const { owner } = getCardContext(ctx);
        const hero = playerHero(ctx.match, owner);
        const defeated = playerDefeatedFighters(ctx.match, owner);
        if (!owner || !hero || !isInPlay(ctx.match, hero) || defeated.length === 0) return [];
        const spaces = emptySpacesInFighterZone(ctx.match, hero);
        if (spaces.length === 0) return [];
        return [{
          kind: 'selectEntities',
          playerId: owner.id,
          targetKind: 'space',
          promptKey: 'PromptBuilders.ChooseResurrect',
          min: 1,
          max: 1,
          options: spaceOptions(spaces),
          onSelect: ([sid], match) => {
            const sp = match.entitiesById.get(sid);
            const target = defeated[0];
            if (!sp || !target) return [];
            return [{ kind: 'resurrectFighter', fighter: target, space: sp, health: getAttr(target, 'MaxHealth', 1) }];
          },
        }];
      },
    },
  });

  // 原脚本以战斗 DamageAmount 为抽牌数量；网页终局在 AfterCombat 抽牌前停机。
  reg('DisarmingShotScript', {
    timings: {
      AfterCombat: ctx => {
        const { owner, combat } = getCardContext(ctx);
        if (!owner) return [];
        const amt = combat?.lastCombatDamage ?? 0;
        return amt > 0 ? [{ kind: 'draw', player: owner, amount: amt, source: ctx.card }] : [];
      },
    },
  });

  // [130] IgnoreImmScript: Immediate 忽略对手卡牌战力（仅保留文字效果）
  reg('IgnoreImmScript', {
    timings: {
      Immediate: ctx => {
        const { opposingCard, combat } = getCardContext(ctx);
        return opposingCard && combat ? [{ kind: 'ignoreCard', target: opposingCard, combat }] : [];
      },
    },
  });

  // [131] 若本方战斗者与对方战斗者相邻，抽牌。
  reg('SnarkScript', {
    timings: {
      AfterCombat: ctx => {
        const { owner, thisFighter, opposingFighter } = getCardContext(ctx);
        if (!owner || !thisFighter || !opposingFighter || !isInPlay(ctx.match, thisFighter)) return [];
        return adjacentFighters(ctx.match, thisFighter).includes(opposingFighter)
          ? [{ kind: 'draw', player: owner, amount: ctx.abilityData?.DrawAmount ?? 1, source: ctx.card }] : [];
      },
    },
  });

  // [132] 对手选择弃一张牌，否则持牌者抽牌；基础抽牌由独立能力处理。
  reg('StealFromRichScript', {
    timings: {
      Scheme: ctx => {
        const { owner } = getCardContext(ctx);
        const opps = opponentPlayers(ctx.match, owner);
        if (!owner || opps.length === 0) return [];
        const executeOnOpp = opp => {
          const oppHand = playerHand(opp)?.children ?? [];
          if (oppHand.length === 0) {
            return [{ kind: 'draw', player: owner, amount: ctx.abilityData?.DrawAmount ?? 1, source: ctx.card }];
          }
          return [{
            kind: 'choicePrompt',
            playerId: opp.id,
            promptKey: 'PromptBuilders.StealFromRich',
            canCancel: false,
            options: [
              {
                id: 'discard',
                label: '弃 1 张手牌',
                then: [{
                  kind: 'selectEntities',
                  playerId: opp.id,
                  targetKind: 'card',
                  promptKey: 'PromptBuilders.Discard',
                  min: 1,
                  max: 1,
                  options: cardOptions(oppHand),
                  onSelect: ([cid], match) => [{ kind: 'discardCard', player: opp, card: match.entitiesById.get(cid) }],
                }],
              },
              {
                id: 'opp_draw',
                label: '不弃牌，让对手抽 1 张',
                then: [{ kind: 'draw', player: owner, amount: ctx.abilityData?.DrawAmount ?? 1, source: ctx.card }],
              },
            ],
          }];
        };
        if (opps.length === 1) return executeOnOpp(opps[0]);
        return [{
          kind: 'selectEntities',
          playerId: owner.id,
          targetKind: 'player',
          promptKey: 'PromptBuilders.ChooseOpponent',
          min: 1,
          max: 1,
          options: opps.map(p => ({ id: p.id, label: p.attributes.Name })),
          onSelect: ([pid], match) => executeOnOpp(match.playersById.get(pid)),
        }];
      },
    },
  });

  // 原脚本筛选 AllActiveFighters 中同时满足相邻与 IsHostile 的战士。
  reg('DamageAllAdjacentAfterScript', {
    timings: {
      AfterCombat: ctx => {
        const { thisFighter } = getCardContext(ctx);
        if (!thisFighter || !isInPlay(ctx.match, thisFighter)) return [];
        const adj = adjacentFighters(ctx.match, thisFighter, { hostileOnly: true });
        if (adj.length === 0) return [];
        return [{ kind: 'damage', targets: adj, amount: ctx.abilityData?.DamageAmount ?? 1, isCombatDamage: false, source: thisFighter }];
      },
    },
  });

  // --- Sinbad [134]..[136] ---
  // [134] RecallAllSubtypeScript: AfterCombat 将弃牌堆中全部 Voyage 卡返回手牌
  reg('RecallAllSubtypeScript', {
    timings: {
      AfterCombat: ctx => {
        const { owner } = getCardContext(ctx);
        if (!owner) return [];
        const voyages = (playerDiscard(owner)?.children ?? []).filter(c => hasTag(c, 'Voyage'));
        return voyages.map(c => ({ kind: 'returnToHand', player: owner, card: c }));
      },
    },
  });

  // [135] RecoverAfterScript: AfterCombat 己方参战者回复 Ability.RecoverAmount 生命
  reg('RecoverAfterScript', {
    timings: {
      AfterCombat: ctx => {
        const { thisFighter } = getCardContext(ctx);
        if (!thisFighter || !isInPlay(ctx.match, thisFighter)) return [];
        return [{ kind: 'recover', target: thisFighter, amount: ctx.abilityData?.RecoverAmount ?? 2, source: ctx.card }];
      },
    },
  });

  // [136] PeekAfterScript: AfterCombat 查看对手手牌
  reg('PeekAfterScript', {
    timings: {
      AfterCombat: ctx => {
        const { owner, opposingPlayer } = getCardContext(ctx);
        if (!owner || !opposingPlayer) return [];
        return [{ kind: 'revealHand', player: owner, targetPlayer: opposingPlayer }];
      },
    },
  });
}
