import { drawFateCards } from './cardDraw';
import type { RandomFn } from '../../../engine/types';
import { resolveFateAbilitySource } from './abilitySource';
import {
  createAbilityExecutorRegistry,
  createAbilityRegistry,
  createAbilityChoiceContract,
  createAbilityOpportunity,
  type AbilityContext,
  type AbilityDef,
  type AbilityResult,
} from '../../../engine/primitives/ability';
import type { Opportunity, TimingPoint } from '../../../engine/TimingOpportunity';
import type { FateDominationCore, FateDominationEvent, LocationId, SkillDefinition } from './types';
import { buildFateCopyProxyRecord, fateCopyCandidates } from './copyEffects';
import { normalizeFateRuleState } from './mechanics';
import type { FateAbilityPhase, FateRuleModifier } from './mechanics';
import { createFateCopyRecord } from './mechanics';
import { resolveFateMovement } from './movement';
import { fateBattleOpponents } from './battleAwards';
import { resolveFateAttack } from './attackSelection';
import { hasInfiniteFateMana } from './mana';
import { FATE_SMALL_GRAIL_SOURCE } from './rules';
import { FATE_MASTERS, FATE_SERVANTS, FATE_ATTACK_BY_ID } from '../data';

export type FateAbilityTrigger = 'preparation' | 'outpost' | 'action' | 'battle' | 'round-start' | 'round-end';

export type FateAbilityEffect =
  | { type: 'draw-cards'; count: number }
  | { type: 'draw-mercury' }
  | { type: 'time-control' }
  | { type: 'origin-bullet' }
  | { type: 'quadruple-speed' }
  | { type: 'mercury-slash' | 'mercury-boil' }
  | { type: 'zouken-creator' }
  | { type: 'riding' }
  | { type: 'gilles-water' }
  | { type: 'rule-breaker' }
  | { type: 'sasaki-first-strike' }
  | { type: 'angra-bite' }
  | { type: 'recover-avengers' }
  | { type: 'independent-action' }
  | { type: 'defeat-special-noble-phantasms' }
  | { type: 'fireball' }
  | { type: 'art-of-death' }
  | { type: 'direct-defeat-sole-opponent' }
  | { type: 'pre-battle-defeat-without-special' }
  | { type: 'post-battle-score-per-opponent' }
  | { type: 'angra-curse' }
  | { type: 'round-end-mana-if-all-face-down'; amount: number }
  | { type: 'replace-event' }
  | { type: 'investigate-hand' }
  | { type: 'battle-win-reward'; victoryPoints: number }
  | {
      type: 'movement';
      mode: 'effect';
      allowAnyDestination?: boolean;
      excludedLocations?: readonly LocationId[];
      ignoreEngagement?: boolean;
      nextOnly?: boolean;
      claimBattlefieldTerrain?: true;
    }
  | {
      type: 'ability-suppression';
      phases: readonly FateAbilityPhase[];
      scope: 'same-battlefield';
    }
  | {
      type: 'power-transform';
      selector: 'attack' | 'terrain' | 'total';
      target: 'self' | 'opponents-at-location';
      attackTypes?: readonly string[];
      operation: 'add' | 'multiply' | 'set';
      value: number;
    }
  | {
      type: 'direct-defeat-protection';
      scope: 'battle' | 'round';
    }
  | {
      type: 'copy-proxy';
      mode: 'effect-only' | 'ability-with-choice' | 'printed-card-proxy' | 'borrowed-ongoing';
      requiresCardChoice: boolean;
    }
  | {
      type: 'create-temporary-attacks';
      count: number;
      allowedDefinitionIds: readonly string[];
    };

export interface FateAbilityDefinition extends AbilityDef<FateAbilityEffect, FateAbilityTrigger> {
  /** 已审定为零费、无目标的可选防护，数字版默认代为发动。 */
  defaultAutoUse?: true;
  activationCost?: number;
  climaxOnly?: boolean;
  masterForm?: 'supervisor' | 'executor';
  sourceStatus: 'locked' | 'authority-summary';
  mechanicFamily: 'movement' | 'restriction' | 'power' | 'protection' | 'copy' | 'draw' | 'resource';
}

export interface FateAbilityContext extends AbilityContext {
  core: FateDominationCore;
  random?: RandomFn;
  playerId: string;
  skill: SkillDefinition;
  targetLocationId?: LocationId;
  targetPlayerId?: string;
  targetCardId?: string;
  replacementCardId?: string;
}

export type FateAbilityExecutor = (
  context: FateAbilityContext,
  definition: FateAbilityDefinition,
) => AbilityResult<FateDominationEvent>;

export const fateAbilityRegistry = createAbilityRegistry<FateAbilityDefinition>('fate-domination-abilities');
export const fateAbilityExecutorRegistry = createAbilityExecutorRegistry<FateAbilityContext & { definition: FateAbilityDefinition }, FateDominationEvent>('fate-domination-executors');

function findSkillDefinition(skillId: string): SkillDefinition | undefined {
  const baseId = skillId.split(':')[0];
  for (const master of FATE_MASTERS) {
    const skill = master.skills?.find(candidate => `${master.id}_${candidate.id}` === baseId);
    if (skill) return skill;
  }
  for (const servant of FATE_SERVANTS) {
    const skill = servant.skillCards?.find((candidate) => candidate.id === baseId);
    if (skill) return skill;
  }
  const card=FATE_ATTACK_BY_ID[baseId];
  return card ? {id:card.id,name:card.name,type:card.type,cost:card.manaCost,power:card.basePower,desc:card.desc} : undefined;
}

function buildDefinition(
  id: string,
  trigger: FateAbilityTrigger,
  mechanicFamily: FateAbilityDefinition['mechanicFamily'],
  effects: FateAbilityEffect[],
  options?: Pick<FateAbilityDefinition, 'climaxOnly'>,
): FateAbilityDefinition | undefined {
  const skill = findSkillDefinition(id);
  if (!skill) return undefined;
  return {
    id,
    name: skill.name,
    description: skill.desc,
    trigger,
    effects,
    sourceStatus: 'locked',
    activationCost: skill.isMasterSkill ? skill.cost ?? 0 : 0,
    ...(id === 'm_kirei_s2' ? {masterForm:'supervisor' as const} : id === 'm_kirei_s3' ? {masterForm:'executor' as const} : {}),
    mechanicFamily,
    tags: [mechanicFamily],
    ...options,
  };
}

const knownDefinitions: Array<FateAbilityDefinition | undefined> = [
  { ...buildDefinition('m_tokiomi_fireball', 'battle', 'restriction', [{ type: 'fireball' }])!, activationCost: 0 },
  buildDefinition('sc_iskandar_1', 'action', 'draw', [{ type: 'riding' }]),
  buildDefinition('sc_angra_3', 'action', 'draw', [{ type: 'angra-bite' }]),
  buildDefinition('sc_angra_2', 'action', 'draw', [{ type: 'recover-avengers' }]),
  buildDefinition('sc_angra_1', 'action', 'restriction', [{ type: 'angra-curse' }]),
  buildDefinition('sc_gil_1', 'action', 'resource', [{ type: 'independent-action' }]),
  buildDefinition('sc_gil_np', 'battle', 'restriction', [{ type: 'defeat-special-noble-phantasms' }]),
  buildDefinition('sc_iskandar_np', 'action', 'power', [{ type: 'create-temporary-attacks', count: 5, allowedDefinitionIds: ['cardB1', 'cardQ1'] }]),
  buildDefinition('sc_medusa_1', 'action', 'draw', [{ type: 'riding' }]),
  buildDefinition('sc_gilles_1', 'action', 'power', [{ type: 'gilles-water' }]),
  buildDefinition('sc_medea_np', 'action', 'restriction', [{ type: 'rule-breaker' }]),
  buildDefinition('sc_medusa_2', 'action', 'restriction', [{ type: 'pre-battle-defeat-without-special' }]),
  buildDefinition('sc_cu_1', 'battle', 'restriction', [{ type: 'direct-defeat-sole-opponent' }]),
  buildDefinition('sc_cu_np', 'battle', 'power', [{ type: 'post-battle-score-per-opponent' }]),
  buildDefinition('sc_iskandar_2', 'action', 'draw', [{ type: 'replace-event' }]),
  buildDefinition('m_waver_s2','outpost','draw',[{type:'draw-cards',count:2}]),
  buildDefinition('m_kayneth_s2','action','draw',[{type:'draw-mercury'}]),
  buildDefinition('m_kiritsugu_s2','action','draw',[{type:'time-control'}]),
  buildDefinition('m_kiritsugu_s3','battle','power',[{type:'quadruple-speed'}]),
  buildDefinition('Card_Origin','battle','resource',[{type:'origin-bullet'}]),
  buildDefinition('Card_Volumen_Slash','action','power',[{type:'mercury-slash'}]),
  buildDefinition('Card_Volumen_Track','battle','power',[{type:'power-transform',selector:'terrain',target:'opponents-at-location',operation:'set',value:0}]),
  buildDefinition('Card_Volumen_Boil','battle','protection',[{type:'mercury-boil'}]),
  buildDefinition('m_waver_s3','outpost','draw',[{type:'investigate-hand'}]),
  buildDefinition('m_kirei_s2','action','movement',[{type:'movement',mode:'effect',ignoreEngagement:true,allowAnyDestination:true,excludedLocations:['workshop','miyama','shinto']}]),
  buildDefinition('m_kirei_s3','battle','power',[{type:'power-transform',selector:'total',target:'self',operation:'add',value:2}]),
  buildDefinition('cardPreparation:action','action','power',[{type:'power-transform',selector:'terrain',target:'self',operation:'multiply',value:2}]),
  buildDefinition('cardPreparation:battle','battle','power',[{type:'battle-win-reward',victoryPoints:2}]),
  buildDefinition('cardSurveil','action','movement',[{type:'movement',mode:'effect',ignoreEngagement:true,nextOnly:true}]),
  { ...buildDefinition('cardluck','battle','protection',[{type:'direct-defeat-protection',scope:'round'}])!, defaultAutoUse: true },
  buildDefinition(FATE_SMALL_GRAIL_SOURCE, 'round-end', 'resource', [{ type: 'round-end-mana-if-all-face-down', amount: 1 }]),
  buildDefinition('m_ryuunosuke_s2', 'action', 'resource', [{ type: 'art-of-death' }]),
  buildDefinition('m_zouken_s3', 'action', 'power', [{ type: 'zouken-creator' }]),
  { ...buildDefinition('m_zouken_s4', 'battle', 'movement', [{ type: 'movement', mode: 'effect', allowAnyDestination: true, ignoreEngagement: true }])!, activationCost: 7 },
  buildDefinition('sc_emiya_2:action','action','power',[{type:'power-transform',selector:'terrain',target:'self',operation:'multiply',value:3}]),
  buildDefinition('sc_emiya_2:battle','battle','power',[{type:'battle-win-reward',victoryPoints:4}]),
  buildDefinition('sc_sasaki_1', 'battle', 'power', [{ type: 'sasaki-first-strike' }]),
  buildDefinition('sc_sasaki_2', 'action', 'restriction', [{
    type: 'ability-suppression',
    phases: ['action', 'battle'],
    scope: 'same-battlefield',
  }]),
  buildDefinition('sc_saber_1', 'battle', 'power', [{
    type: 'power-transform',
    selector: 'attack',
    target: 'opponents-at-location',
    attackTypes: ['魔术', '魔法'],
    operation: 'set',
    value: 0,
  }]),
  buildDefinition('sc_saber_2', 'battle', 'power', [{
    type: 'power-transform',
    selector: 'attack',
    target: 'opponents-at-location',
    attackTypes: ['力量'],
    operation: 'set',
    value: 0,
  }]),
  buildDefinition('sc_saber_np', 'battle', 'power', [{
    type: 'power-transform', selector: 'total', target: 'self', operation: 'add', value: 4,
  }], { climaxOnly: true }),
  buildDefinition('sc_emiya_1', 'battle', 'power', [{
    type: 'power-transform',
    selector: 'attack',
    target: 'opponents-at-location',
    attackTypes: ['迅捷'],
    operation: 'set',
    value: 0,
  }]),
  buildDefinition('sc_diarmuid_2', 'battle', 'power', [{
    type: 'power-transform', selector: 'attack', target: 'opponents-at-location',
    attackTypes: ['宝具'], operation: 'set', value: 0,
  }]),
  buildDefinition('sc_gil_2', 'action', 'power', [{
    type: 'power-transform',
    selector: 'terrain',
    target: 'self',
    operation: 'multiply',
    value: 2,
  }]),
  buildDefinition('sc_diarmuid_3', 'action', 'movement', [{
    type: 'movement',
    mode: 'effect',
    allowAnyDestination: true,
    excludedLocations: ['workshop'],
  }]),
  buildDefinition('sc_cu_2', 'action', 'movement', [{
    type: 'movement',
    mode: 'effect',
    allowAnyDestination: true,
    excludedLocations: ['workshop'],
  }]),
  buildDefinition('sc_medusa_np', 'action', 'movement', [{
    type: 'movement',
    mode: 'effect',
    allowAnyDestination: true,
    claimBattlefieldTerrain: true,
  }]),
  buildDefinition('sc_lance_3', 'action', 'copy', [{
    type: 'copy-proxy',
    mode: 'printed-card-proxy',
    requiresCardChoice: true,
  }]),
  buildDefinition('sc_lance_1', 'battle', 'copy', [{
    type: 'copy-proxy',
    mode: 'printed-card-proxy',
    requiresCardChoice: true,
  }]),
];

fateAbilityRegistry.registerAll(knownDefinitions.filter((definition): definition is FateAbilityDefinition => Boolean(definition)));

fateAbilityExecutorRegistry.register('m_tokiomi_fireball', context => ({
  events: [{ type: 'FATE_FIREBALL_RESOLVED', payload: { playerId: context.playerId, targetPlayerIds: fateBattleOpponents(context.core, context.playerId) }, timestamp: context.timestamp, sourceCommandType: 'PLAY_SKILL' }],
}));

fateAbilityExecutorRegistry.register('sc_cu_1', context => {
  const opponents = fateBattleOpponents(context.core, context.playerId);
  if (opponents.length !== 1) return { events: [] };
  const [playerId] = opponents;
  return { events: [{
    type: 'FATE_DEFEAT_DECLARED',
    payload: { playerId, sourceId: context.sourceId, direct: true, markerId: `${context.core.round}:${context.sourceId}:${playerId}` },
    sourceCommandType: 'PLAY_SKILL',
    timestamp: context.timestamp,
  }] };
});

function sourceFor(context: FateAbilityContext): FateRuleModifier['source'] {
  return {
    sourceId: context.sourceId,
    sourceKind: 'ability',
    ownerId: context.ownerId,
    controllerId: context.playerId,
    holderId: context.playerId,
  };
}

function createModifierFromEffect(
  context: FateAbilityContext,
  effect: FateAbilityEffect,
): FateRuleModifier | undefined {
  const source = sourceFor(context);
  if(effect.type==='battle-win-reward')return {id:`${context.playerId}:${context.sourceId}:battle-win-reward`,kind:'battle-win-reward',source,playerId:context.playerId,victoryPoints:effect.victoryPoints,duration:'round-end'};
  if (effect.type === 'ability-suppression') {
    const locationId = context.core.players[context.playerId]?.locationId;
    if (!locationId) return undefined;
    return {
      id: `${context.playerId}:${context.sourceId}:ability-suppression`,
      kind: 'ability-suppression',
      source,
      phases: effect.phases,
      scope: 'controller-battlefield',
      excludeController: true,
      duration: 'round-end',
    };
  }
  if (effect.type === 'power-transform') {
    return {
      id: `${context.playerId}:${context.sourceId}:power-transform`,
      kind: 'power-transform',
      source,
      selector: effect.selector,
      target: effect.target,
      locationId: context.core.players[context.playerId]?.locationId ?? undefined,
      attackTypes: effect.attackTypes,
      operation: effect.operation,
      value: effect.value,
      duration: 'round-end',
    };
  }
  if (effect.type === 'direct-defeat-protection') {
    return {
      id: `${context.playerId}:${context.sourceId}:direct-defeat-protection`,
      kind: 'direct-defeat-protection',
      source,
      playerId: context.playerId,
      scope: effect.scope,
      duration: effect.scope === 'battle' ? 'turn-end' : 'round-end',
    };
  }
  return undefined;
}

function findCardInstance(core: FateDominationCore, cardId: string) {
  for (const playerId of core.playerIds) {
    const player = core.players[playerId];
    const card = [...player.hand, ...player.discard].find((candidate) => candidate.id === cardId);
    if (card) return { playerId, card };
  }
  return undefined;
}

fateAbilityExecutorRegistry.register('sc_sasaki_2', (context) => ({
  events: context.definition.effects.map((effect) => createModifierFromEffect(context, effect)).filter((modifier): modifier is FateRuleModifier => Boolean(modifier)).map((modifier) => ({
    type: 'FATE_RULE_MODIFIER_ATTACHED',
    payload: { modifier },
    sourceCommandType: 'PLAY_SKILL',
    timestamp: context.timestamp,
  })),
}));

for (const id of ['m_kirei_s3', 'sc_saber_1', 'sc_saber_2', 'sc_saber_np', 'sc_emiya_1', 'sc_diarmuid_2', 'sc_gil_2', 'cardPreparation:action', 'cardPreparation:battle', 'cardluck', 'sc_emiya_2:action', 'sc_emiya_2:battle', 'Card_Volumen_Track']) {
  fateAbilityExecutorRegistry.register(id, (context) => ({
    events: context.definition.effects.map((effect) => createModifierFromEffect(context, effect)).filter((modifier): modifier is FateRuleModifier => Boolean(modifier)).map((modifier) => ({
      type: 'FATE_RULE_MODIFIER_ATTACHED',
      payload: { modifier },
      sourceCommandType: 'PLAY_SKILL',
      timestamp: context.timestamp,
    })),
  }));
}

for(const [id,effect] of [['Card_Volumen_Slash','slash'],['Card_Volumen_Boil','boil']] as const) {
  fateAbilityExecutorRegistry.register(id,context=>({events:[{type:'FATE_MERCURY_EFFECT',payload:{playerId:context.playerId,cardId:context.sourceId,effect},sourceCommandType:'PLAY_SKILL',timestamp:context.timestamp}]}));
}

for (const id of ['m_kirei_s2', 'm_zouken_s4', 'sc_diarmuid_3', 'sc_cu_2', 'sc_medusa_np', 'cardSurveil']) {
  fateAbilityExecutorRegistry.register(id, (context) => {
    const effect = context.definition.effects.find((candidate): candidate is Extract<FateAbilityEffect, { type: 'movement' }> => candidate.type === 'movement');
    if (!effect || !context.targetLocationId) return { events: [] };
    const resolution = resolveFateMovement(context.core, context.playerId, context.targetLocationId, effect.mode, {
      allowAnyDestination: effect.allowAnyDestination,
      ignoreEngagement: effect.ignoreEngagement,
      excludedLocations: effect.excludedLocations,
    });
    const from = context.core.players[context.playerId]?.locationId;
    if (!resolution.valid || !resolution.path || resolution.cost === null || !from || (effect.nextOnly && resolution.path.length !== 2)) return { events: [] };
    return {
      events: [{
        type: 'PLAYER_MOVED',
        payload: {
          playerId: context.playerId,
          from,
          to: context.targetLocationId,
          path: [...resolution.path],
          mode: resolution.mode,
          manaSpent: resolution.cost,
          abilityId: context.sourceId,
          ...(effect.claimBattlefieldTerrain && { claimBattlefieldTerrain: effect.claimBattlefieldTerrain }),
          context: {
            allowAnyDestination: effect.allowAnyDestination,
            ignoreEngagement: effect.ignoreEngagement,
            excludedLocations: effect.excludedLocations ? [...effect.excludedLocations] : undefined,
          },
        },
        sourceCommandType: 'PLAY_SKILL',
        timestamp: context.timestamp,
      }],
    };
  });
}

fateAbilityExecutorRegistry.register('m_kayneth_s2', context => {
  const [drawn, ...deck] = context.core.players[context.playerId].mercuryDeck ?? [];
  return drawn ? { events: [{type:'FATE_MERCURY_DRAWN',payload:{playerId:context.playerId,drawn,deck},sourceCommandType:'PLAY_SKILL',timestamp:context.timestamp}] } : { events: [] };
});
fateAbilityExecutorRegistry.register('m_kiritsugu_s2', context => {
  const player=context.core.players[context.playerId];
  if (!context.targetCardId) return {events:[]};
  if (!context.random) throw new Error('Fate draw ability requires the authoritative random source');
  return {events:[
    {type:'FATE_TIME_CONTROL_PLAYED',payload:{playerId:player.id,cardId:context.targetCardId},sourceCommandType:'PLAY_SKILL',timestamp:context.timestamp},
    {type:'FATE_CARDS_DRAWN',payload:{playerId:player.id,...drawFateCards(player.deck,player.discard,1,context.random)},sourceCommandType:'PLAY_SKILL',timestamp:context.timestamp},
  ]};
});
fateAbilityExecutorRegistry.register('Card_Origin', context => {
  if (!context.targetPlayerId) return {events:[]};
  const target=context.core.players[context.targetPlayerId];
  const manaLost=hasInfiniteFateMana(target) ? 0 : Math.ceil(target.mana/3);
  return {events:[{type:'FATE_ORIGIN_BULLET_HIT',payload:{playerId:context.playerId,targetPlayerId:target.id,cardId:context.sourceId,manaLost},sourceCommandType:'PLAY_SKILL',timestamp:context.timestamp}]};
});
fateAbilityExecutorRegistry.register('m_kiritsugu_s3', context => {
  if(!context.targetCardId || !context.replacementCardId)return {events:[]};
  return {events:[{type:'FATE_QUADRUPLE_SPEED',payload:{playerId:context.playerId,closedCardId:context.targetCardId,originCardId:context.replacementCardId},sourceCommandType:'PLAY_SKILL',timestamp:context.timestamp}]};
});
fateAbilityExecutorRegistry.register('sc_gil_np', context => ({ events: fateBattleOpponents(context.core, context.playerId).flatMap(playerId => {
  const player = context.core.players[playerId];
  const eligible = [...player.activeAttackIds, ...player.activeSkills].some(id => {
    if (player.faceDownAttackIds.includes(id)) return false;
    const types = resolveFateAttack(player, id, normalizeFateRuleState(context.core.ruleState).copies)?.definition.type?.split('/') ?? [];
    return types.includes('特殊') && types.includes('宝具');
  });
  return eligible ? [{ type: 'FATE_DEFEAT_DECLARED' as const,
    payload: { playerId, sourceId: context.sourceId, direct: true, markerId: `${context.core.round}:${context.sourceId}:${playerId}` },
    sourceCommandType: 'PLAY_SKILL', timestamp: context.timestamp }] : [];
}) }));

fateAbilityExecutorRegistry.register('sc_gil_1', context => ({ events: [{
  type: 'FATE_BATTLE_SCORE_ADJUSTED', payload: { sourceId: context.sourceId, changes: [{ playerId: context.playerId, amount: 3 }] },
  sourceCommandType: 'PLAY_SKILL', timestamp: context.timestamp,
}] }));

fateAbilityExecutorRegistry.register('sc_angra_2', context => ({ events: [{
  type: 'FATE_AVENGERS_RECOVERED', payload: { playerId: context.playerId,
    cardIds: context.core.players[context.playerId].discard.filter(card => card.definitionId === 'Card_Avenger').map(card => card.id),
    asAttack: context.core.players[context.playerId].lostPreviousBattle === true },
  sourceCommandType: 'PLAY_SKILL', timestamp: context.timestamp,
}] }));

fateAbilityExecutorRegistry.register('sc_angra_3', context => {
  const player = context.core.players[context.playerId];
  if (player.locationId !== 'miyama' && player.locationId !== 'shinto') return { events: [] };
  if (fateBattleOpponents(context.core, player.id).length === 0) return { events: [{
    type: 'FATE_MANA_GAINED', payload: { playerId: player.id, amount: 4, sourceId: context.sourceId },
    sourceCommandType: 'PLAY_SKILL', timestamp: context.timestamp,
  }] };
  if (!context.random) throw new Error('Fate draw ability requires the authoritative random source');
  return { events: [{ type: 'FATE_CARDS_DRAWN', payload: { playerId: player.id, ...drawFateCards(player.deck, player.discard, 2, context.random) },
    sourceCommandType: 'PLAY_SKILL', timestamp: context.timestamp }] };
});

fateAbilityExecutorRegistry.register('m_waver_s2', context => {
  const effect=context.definition.effects.find(effect=>effect.type==='draw-cards');
  if(!effect || effect.type!=='draw-cards')return {events:[]};
  if(!context.random)throw new Error('Fate draw ability requires the authoritative random source');
  const player=context.core.players[context.playerId];
  return {events:[{type:'FATE_CARDS_DRAWN',payload:{playerId:player.id,...drawFateCards(player.deck,player.discard,effect.count,context.random)},sourceCommandType:'PLAY_SKILL',timestamp:context.timestamp}]};
});

for (const id of ['sc_lance_1', 'sc_lance_3']) {
  fateAbilityExecutorRegistry.register(id, (context) => {
    const effect = context.definition.effects.find((candidate): candidate is Extract<FateAbilityEffect, { type: 'copy-proxy' }> => candidate.type === 'copy-proxy');
    if (!effect || !context.targetCardId) return { events: [] };
    const candidate = fateCopyCandidates(context.core, context.playerId, context.sourceId).find(item => item.cardId === context.targetCardId);
    if (!candidate || !candidate.affordable) return { events: [] };
    const record = buildFateCopyProxyRecord(context.core, context.playerId, context.sourceId, candidate);
    return {
      events: [{
        type: 'FATE_COPY_PROXY_CREATED',
        payload: { record },
        sourceCommandType: 'PLAY_SKILL',
        timestamp: context.timestamp,
      }],
    };
  });
}

export function createFateCopyChoiceOpportunity(args: {
  core: FateDominationCore;
  playerId: string;
  skillId: string;
  timing: TimingPoint;
  candidateCardIds: readonly string[];
}): Opportunity<string> | undefined {
  const definition = resolveFateAbilityDefinition(args.skillId);
  const effect = definition?.effects.find((candidate): candidate is Extract<FateAbilityEffect, { type: 'copy-proxy' }> => candidate.type === 'copy-proxy');
  if (!definition || !effect || !effect.requiresCardChoice) return undefined;
  const candidates = args.candidateCardIds.map((cardId) => ({
    id: cardId,
    label: cardId,
    value: cardId,
    commands: [{ type: 'PLAY_SKILL', playerId: args.playerId, payload: { skillId: args.skillId, targetCardId: cardId } }],
  }));
  const lifecycle = {
    sourceId: args.skillId,
    sourceKind: 'card' as const,
    controllerId: args.playerId,
    ownerId: args.playerId,
    phase: 'activation' as const,
    trigger: definition.trigger,
  };
  const choice = createAbilityChoiceContract<FateAbilityEffect, FateAbilityTrigger, string>({
    def: definition,
    lifecycle,
    kind: 'select-card',
    candidates,
    selection: { min: 1, max: 1 },
    skipPolicy: 'forbidden',
    resolution: { type: 'candidate-commands' },
    ai: { status: 'game-policy', policyId: 'fate-copy-source-card' },
  });
  return createAbilityOpportunity({
    def: definition,
    timing: args.timing,
    lifecycle,
    class: 'optional',
    targetRequest: { kind: 'select-card', min: 1, max: 1, description: '选择要复制的已展示卡牌' },
    resolution: { type: 'child-frame', frameKind: 'fate:copy-resolution', metadata: { copyMode: effect.mode } },
    choice,
    visibility: { scope: 'controller' },
  });
}

export function resolveFateAbilityDefinition(skillId: string, phase?: string): FateAbilityDefinition | undefined {
  const base=skillId.split(':')[0];
  return (phase?fateAbilityRegistry.get(`${base}:${phase}`):undefined) ?? fateAbilityRegistry.get(base);
}
export function resolveFatePlayerAbility(core:FateDominationCore,playerId:string,sourceId:string):FateAbilityDefinition|undefined {
  const source=resolveFateAbilitySource(core.players[playerId],sourceId,normalizeFateRuleState(core.ruleState).copies);
  return source?resolveFateAbilityDefinition(source.definitionId,core.phase):undefined;
}

/** 仅消费能证明本轮全部暗置的正式能力和出牌事实。 */
export function fateRoundEndManaRewards(core: FateDominationCore, playerId: string): Array<{ sourceId: string; amount: number }> {
  const player = core.players[playerId];
  if (player.eliminated || !player.normalAttackPlayed || player.playedFaceUpAttackThisRound !== false) return [];
  return player.skills.filter(skill => skill.isMasterSkill).flatMap(skill => {
    const definition = resolveFatePlayerAbility(core, playerId, skill.id);
    if (definition?.trigger !== 'round-end') return [];
    return definition.effects.flatMap(effect => effect.type === 'round-end-mana-if-all-face-down'
      ? [{ sourceId: definition.id, amount: effect.amount }] : []);
  });
}

export function executeFateAbility(context: FateAbilityContext): AbilityResult<FateDominationEvent> {
  const definition = resolveFatePlayerAbility(context.core,context.playerId,context.sourceId) ?? resolveFateAbilityDefinition(context.skill.id,context.core.phase);
  if (!definition) return { events: [] };
  const executor = fateAbilityExecutorRegistry.resolve(definition.id);
  return executor ? executor({ ...context, definition }) : { events: [] };
}
