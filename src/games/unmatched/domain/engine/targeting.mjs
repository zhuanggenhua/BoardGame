/**
 * ThisFighter 查询的战斗分支：选出等待 GetEntity 的 ID，或交回原有的后备查询。
 * candidates 是已按 CombatInformation 的 ID 查询后的实体，isArchetype 必须使用原实体查询。
 * 只处理原指令 0x39feb08–0x39fec24；不实现战斗外及后备路径。
 */
export function selectCombatThisFighter({ attacker, defender, abilityEntity, fighterArchetype, isArchetype }) {
  const owner = abilityEntity === null ? null : abilityEntity.owner;
  for (const candidate of [attacker, defender]) {
    if (candidate === null || candidate.owner !== owner) continue;
    if (fighterArchetype !== null && !isArchetype(candidate, fighterArchetype)) continue;
    if (candidate.id !== null) return { fighterId: candidate.id, needsFallback: false };
    return { fighterId: null, needsFallback: true };
  }
  return { fighterId: null, needsFallback: true };
}

/** MatchesFighter 对卡牌 Fighter 属性的判定，查询仍委托给实体系统。 */
export function matchesFighter({ entityPresent, fighterArchetype, fighter, isArchetype }) {
  if (!entityPresent || fighterArchetype === null) return true;
  return isArchetype(fighter, fighterArchetype);
}

/** MatchingFighters：先拼接玩家在场和暂存战士并去重，再按能力的 Fighter 原型过滤。 */
export function matchingFighters({ entity, playerOf, activeFighters, stagedFighters, entitiesEqual, getFighterArchetype, isArchetype }) {
  const player = playerOf(entity);
  const active = activeFighters(player);
  const staged = stagedFighters(player);
  return (function* () {
    const seen = [];
    for (const group of [active, staged]) {
      for (const fighter of group) {
        if (seen.some(previous => entitiesEqual(previous, fighter))) continue;
        seen.push(fighter);
        const fighterArchetype = entity === null ? null : getFighterArchetype(entity);
        if (matchesFighter({ entityPresent: entity !== null, fighterArchetype, fighter, isArchetype })) yield fighter;
      }
    }
  })();
}

/** ThisFighter 的后备扫描谓词，以原 TypedID 相等操作比较实体原型。 */
export function isFallbackFighter({ entity, fighterArchetype, getArchetypeId, typedIdEquals }) {
  return typedIdEquals(getArchetypeId(entity), fighterArchetype);
}

/**
 * FromPhraseGrammar.ThisFighter 底层查询。实体读取、ID 比较、战斗类型与告警由原系统接口提供。
 * 返回原查询的实体数组，保证量词与原脚本的后续处理由调用方完成。
 */
export function resolveThisFighter({ abilityEntity, combat, getFighterArchetype, matchingFighters, tryGetEntity,
  getEntity, isArchetype, getDescendants, getArchetypeId, typedIdEquals, reportFallback }) {
  const fighterArchetype = abilityEntity === null ? null : getFighterArchetype(abilityEntity);
  let id = null;
  if (combat === null) {
    const first = matchingFighters(abilityEntity)[Symbol.iterator]().next();
    if (!first.done && first.value !== null) id = first.value.id;
  } else {
    const attacker = combat.attackerId === null ? null : tryGetEntity(combat.attackerId);
    const defender = combat.defenderId === null ? null : tryGetEntity(combat.defenderId);
    id = selectCombatThisFighter({ attacker, defender, abilityEntity, fighterArchetype, isArchetype }).fighterId;
  }
  if (id !== null) return [getEntity(id)];
  const matches = [...getDescendants()].filter(entity => isFallbackFighter({ entity, fighterArchetype, getArchetypeId, typedIdEquals }));
  if (matches.length === 0) throw new RangeError('原始后备查找未找到战士');
  if (matches[0] === null) throw new TypeError('原始后备查找首个实体为空');
  reportFallback({ fighterArchetype, matches });
  return matches;
}
