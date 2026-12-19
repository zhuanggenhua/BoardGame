import { describeKnownEffectScript } from '../effects.mjs';
import { registerHeroAbilities } from './abilities.mjs';
import { registerAllCardEffects } from './cards/index.mjs';
import {
  getAttr,
  getOwnerPlayer,
  matchingFighters,
  playerActivePile,
  playerDeck,
  playerDiscard,
  playerHand,
  playerStagingArea,
} from './queries.mjs';

/**
 * 构建默认脚本注册表：
 * - 5 张已在 semantic-annotated-cards 中核验无 abilityTypeReferences 的纯数值卡；
 * - 全部 22 项英雄/随从能力（abilities.mjs）；
 * - 全部 142 个独特卡牌效果脚本类（cards/*.mjs），并按 effect-coverage.json 中每张卡的全部 abilities/scripts 组合派发。
 */
export function createScriptRegistry({ gameData } = {}) {
  const cardHandlers = new Map();
  const cardScriptHandlers = new Map();
  const cardTypeEventScripts = new Map();
  const abilityHandlers = new Map();

  // 纯数值且已在 semantic-annotated-cards 中核验无 abilityTypeReferences 的 5 张卡牌
  const verifiedPureStatCards = new Set([
    'duel.canis.data.Heroes.Bigfoot.Cards.LargerthanLife',
    'duel.canis.data.Heroes.SherlockHolmes.Cards.ServiceRevolver',
    'duel.canis.data.Heroes.KingArthur.Cards.Excalibur',
    'duel.canis.data.Heroes.LittleRed.Cards.WhatsThatInMyBasket',
    'duel.canis.data.Heroes.RobinHood.Cards.AHuntersEye',
  ]);
  for (const typeName of verifiedPureStatCards) {
    cardHandlers.set(typeName, {
      verifiedNoEffect: true,
      timings: {},
    });
  }

  // 注册已核验的简单效果描述子（来自 effects.mjs::describeKnownEffectScript，作为兜底）
  function runDescriptor(descriptor, ctx) {
    const owner = getOwnerPlayer(ctx.match, ctx.card ?? ctx.fighter);
    const ownerTeam = getAttr(owner, 'Team', null);
    const opposingPlayer = ctx.match.players.find(p => p !== owner
      && (ownerTeam === null || getAttr(p, 'Team', null) !== ownerTeam)) ?? null;
    const combat = ctx.match.currentCombat;
    const opposingCard = combat
      ? (owner === combat.attackingPlayer ? combat.defenseCard : combat.attackCard)
      : null;
    const opposingFighter = combat
      ? (owner === combat.attackingPlayer ? combat.defender : combat.attacker)
      : null;

    if (descriptor.opposingCardHasAbilities && !opposingCard?.abilityScripts?.length) {
      return [];
    }

    switch (descriptor.kind) {
      case 'cancel':
        return opposingCard ? [{ kind: 'cancelCard', target: opposingCard, source: ctx.card }] : [];
      case 'draw':
        return [
          {
            kind: 'draw',
            player: descriptor.target === 'opposingPlayer' ? opposingPlayer : owner,
            amount: descriptor.amount,
            source: ctx.card,
          },
        ];
      case 'recover': {
        const fighter = ctx.fighter ?? matchingFighters(ctx.match, ctx.card)[0] ?? null;
        return fighter ? [{ kind: 'recover', target: fighter, amount: descriptor.amount, source: ctx.card }] : [];
      }
      case 'damage': {
        if (descriptor.target === 'opposingFighter') {
          return opposingFighter
            ? [{ kind: 'damage', targets: [opposingFighter], amount: descriptor.amount, source: ctx.fighter ?? ctx.card, isCombatDamage: false }]
            : [];
        }
        return [];
      }
      case 'gainActions':
        return owner ? [{ kind: 'addActions', player: owner, amount: descriptor.amount, source: ctx.card }] : [];
      default:
        return [];
    }
  }

  const registry = {
    registerCard(cardType, def) {
      cardHandlers.set(cardType, def);
    },
    registerCardScript(scriptType, def) {
      cardScriptHandlers.set(scriptType, def);
    },
    registerAbility(abilityType, def) {
      abilityHandlers.set(abilityType, def);
    },
    hasCardHandler(cardType) {
      return cardHandlers.has(cardType);
    },
    hasCardScriptHandler(scriptType) {
      return cardScriptHandlers.has(scriptType);
    },
    hasAbilityHandler(abilityType) {
      return abilityHandlers.has(abilityType);
    },
    getCardTimingActions(cardType, timing, ctx) {
      const entry = cardHandlers.get(cardType);
      const fn = entry?.timings?.[timing];
      return fn ? fn(ctx) : [];
    },
    collectEventTriggers(match, eventName, eventData) {
      const triggered = [];
      for (const ability of match.abilities) {
        const handler = abilityHandlers.get(ability.archId);
        if (!handler?.onEvent) continue;
        const steps = handler.onEvent({ match, ability, eventName, eventData });
        if (steps && steps.length > 0) triggered.push(...steps);
      }
      if (cardTypeEventScripts.size > 0) {
        for (const player of match.players) {
          const piles = [
            playerHand(player),
            playerDeck(player),
            playerDiscard(player),
            playerActivePile(player),
            playerStagingArea(player),
          ];
          for (const pile of piles) {
            for (const card of pile?.children ?? []) {
              const evEntries = cardTypeEventScripts.get(card.archId);
              if (!evEntries) continue;
              for (const { scriptDef, abilityData } of evEntries) {
                const steps = scriptDef.onEvent({ match, card, eventName, eventData, abilityData });
                if (steps && steps.length > 0) triggered.push(...steps);
              }
            }
          }
        }
      }
      return triggered;
    },
    getCombatValueMods(match, fighter, card, combat) {
      let bonus = 0;
      for (const ability of match.abilities) {
        const handler = abilityHandlers.get(ability.archId);
        if (handler?.combatValueBonus) {
          bonus += handler.combatValueBonus({ match, ability, fighter, card, combat }) || 0;
        }
      }
      return bonus;
    },
    getPassiveCombatValueBonus(match, fighter, card, combat) {
      let bonus = 0;
      for (const ability of match.abilities) {
        const handler = abilityHandlers.get(ability.archId);
        if (handler?.combatValueBonus) {
          bonus += handler.combatValueBonus({ match, ability, fighter, card, combat }) || 0;
        }
      }
      return bonus;
    },
    listRegisteredCards() {
      return [...cardHandlers.keys()];
    },
    listRegisteredCardScripts() {
      return [...cardScriptHandlers.keys()];
    },
    listRegisteredAbilities() {
      return [...abilityHandlers.keys()];
    },
  };

  registerHeroAbilities(registry);
  registerAllCardEffects(registry);

  // 将 effect-coverage.json 中每张卡的全部 abilities / scripts 绑定到对应卡类
  if (gameData?.effectCoverageByType) {
    for (const [cardType, cov] of gameData.effectCoverageByType.entries()) {
      if (cardHandlers.has(cardType)) continue;
      const entries = [];
      for (const ab of cov.abilities ?? []) {
        const abilityData = {
          ...(ab.staticIntAttributes ?? {}),
          ...(ab.staticBoolAttributes ?? {}),
          abilityType: ab.type,
        };
        for (const s of ab.scripts ?? []) {
          const scriptDef = cardScriptHandlers.get(s.type);
          if (scriptDef) {
            entries.push({ scriptDef, abilityData, scriptType: s.type });
          } else if (s.descriptor && describeKnownEffectScript(s.descriptor.scriptName ?? s.type)) {
            const desc = s.descriptor;
            const timingKey = desc.timing === 'immediately'
              ? 'Immediate'
              : desc.timing === 'during'
                ? 'DuringCombat'
                : desc.timing === 'after'
                  ? 'AfterCombat'
                  : desc.timing === 'scheme'
                    ? 'Scheme'
                    : null;
            if (timingKey) {
              entries.push({
                scriptType: s.type,
                abilityData,
                scriptDef: { timings: { [timingKey]: ctx => runDescriptor(desc, ctx) } },
              });
            }
          }
        }
      }

      if (entries.length > 0) {
        const timingNames = new Set();
        const eventEntries = [];
        for (const e of entries) {
          for (const t of Object.keys(e.scriptDef.timings ?? {})) timingNames.add(t);
          if (typeof e.scriptDef.onEvent === 'function') eventEntries.push(e);
        }
        if (eventEntries.length > 0) {
          cardTypeEventScripts.set(cardType, eventEntries);
        }
        const timings = {};
        for (const timingName of timingNames) {
          timings[timingName] = ctx => {
            const out = [];
            for (const e of entries) {
              const fn = e.scriptDef.timings?.[timingName];
              if (!fn) continue;
              const acts = fn({ ...ctx, abilityData: e.abilityData, abilityType: e.abilityData.abilityType });
              if (acts?.length) out.push(...acts);
            }
            return out;
          };
        }
        cardHandlers.set(cardType, { timings, entries });
      }
    }
  }

  return registry;
}
