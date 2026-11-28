/**
 * DiceThrone 战斗相关事件处理器
 * 从 reducer.ts 提取
 */

import type { AttackBonusDamageSource, DiceThroneCore, DiceThroneEvent } from './types';
import { resourceSystem } from './resourceSystem';
import { RESOURCE_IDS } from './resources';
import { STATUS_IDS, TOKEN_IDS } from './ids';
import { getFaceCounts, getActiveDice, getPlayerHealthCap, getTeamId, isTeamMode } from './rules';
import { isTreantTreeSpiritToken } from './passiveAbility';
import { getPendingAttackSettlementStage, updatePendingAttackSettlementStage } from './utils';
import { buildArtificerBotStateAfterActivation, isArtificerBotTokenId } from './artificerBots';
import {
    clearCurrentRollContext,
    createEvasionRollContext,
    isSettledReplayOnlyRollContext,
    replaceCurrentRollContext,
} from './rollContext';
import {
    applyDiceThroneGrantedShieldToPendingDamage,
    applyDiceThroneCommittedDamageShieldConsumption,
    commitDiceThroneDamagePrevention,
} from './damagePreventionCommit';

type EventHandler<E extends DiceThroneEvent> = (
    state: DiceThroneCore,
    event: E
) => DiceThroneCore;

const buildAttackBonusDamageSource = (
    amount: number,
    sourceId?: string,
): AttackBonusDamageSource | undefined => (
    sourceId ? { amount, sourceId } : undefined
);

const appendAttackBonusDamageSource = (
    sources: AttackBonusDamageSource[] | undefined,
    source: AttackBonusDamageSource | undefined,
): AttackBonusDamageSource[] | undefined => {
    if (!source || source.amount === 0) return sources;
    const current = sources ?? [];
    const existingIndex = current.findIndex(entry =>
        entry.sourceId === source.sourceId
        && entry.sourceName === source.sourceName
        && entry.expiresWithAttack === source.expiresWithAttack
    );
    if (existingIndex < 0) return [...current, source];
    return current.map((entry, index) => index === existingIndex
        ? { ...entry, amount: entry.amount + source.amount }
        : entry
    );
};

const buildPlayersWithSyncedHp = (
    state: DiceThroneCore,
    targetId: string,
    newHp: number
): DiceThroneCore['players'] => {
    const target = state.players[targetId];
    if (!target) return state.players;

    if (!isTeamMode(state)) {
        return {
            ...state.players,
            [targetId]: {
                ...target,
                resources: { ...target.resources, [RESOURCE_IDS.HP]: newHp },
            },
        };
    }

    const teamId = getTeamId(state, targetId);
    if (!teamId) return state.players;

    const nextPlayers = { ...state.players };
    Object.entries(state.players).forEach(([playerId, player]) => {
        if (getTeamId(state, playerId) !== teamId) return;
        nextPlayers[playerId] = {
            ...player,
            resources: { ...player.resources, [RESOURCE_IDS.HP]: newHp },
        };
    });
    return nextPlayers;
};

const buildNextTeamHealth = (
    state: DiceThroneCore,
    targetId: string,
    newHp: number
): DiceThroneCore['teamHealth'] => {
    if (!isTeamMode(state)) return state.teamHealth;
    const teamId = getTeamId(state, targetId);
    if (!teamId) return state.teamHealth;
    const resolveTeamHealth = (id: 'A' | 'B') => {
        if (state.teamHealth?.[id] !== undefined) {
            return state.teamHealth[id]!;
        }
        for (const [playerId, player] of Object.entries(state.players)) {
            if (getTeamId(state, playerId) === id) {
                return player.resources[RESOURCE_IDS.HP] ?? 0;
            }
        }
        return undefined;
    };
    const baseA = resolveTeamHealth('A');
    const baseB = resolveTeamHealth('B');
    return {
        A: teamId === 'A' ? newHp : (baseA ?? newHp),
        B: teamId === 'B' ? newHp : (baseB ?? newHp),
    };
};

/**
 * 处理伤害减免事件
 * - 若存在 pendingDamage：直接降低当前伤害
 * - 若不存在 pendingDamage：转为一次性护盾，供后续 DAMAGE_DEALT 消耗
 */
export const handlePreventDamage: EventHandler<Extract<DiceThroneEvent, { type: 'PREVENT_DAMAGE' }>> = (
    state,
    event
) => {
    const { targetId, amount, sourceAbilityId, applyImmediately } = event.payload;
    if (amount <= 0) return state;

    let pendingDamage = state.pendingDamage;
    let players = state.players;

    if (state.pendingDamage && state.pendingDamage.targetPlayerId === targetId) {
        const nextDamage = Math.max(0, state.pendingDamage.currentDamage - amount);
        pendingDamage = {
            ...state.pendingDamage,
            currentDamage: nextDamage,
            isFullyEvaded: nextDamage <= 0 ? true : state.pendingDamage.isFullyEvaded,
        };
    } else if (!applyImmediately) {
        const target = state.players[targetId];
        if (target) {
            players = {
                ...state.players,
                [targetId]: {
                    ...target,
                    damageShields: [...(target.damageShields || []), { value: amount, sourceId: sourceAbilityId, preventStatus: false }],
                },
            };
        }
    }

    return {
        ...state,
        pendingDamage,
        players,
        lastEffectSourceByPlayerId: sourceAbilityId
            ? { ...(state.lastEffectSourceByPlayerId || {}), [targetId]: sourceAbilityId }
            : state.lastEffectSourceByPlayerId,
    };
};

/**
 * 处理进攻方前置防御结算事件
 */
export const handleAttackPreDefenseResolved: EventHandler<Extract<DiceThroneEvent, { type: 'ATTACK_PRE_DEFENSE_RESOLVED' }>> = (
    state,
    event
) => {
    const { attackerId, defenderId, sourceAbilityId } = event.payload;
    if (!state.pendingAttack) return state;

    const pa = state.pendingAttack;
    const matches = pa.attackerId === attackerId
        && pa.defenderId === defenderId
        && (!sourceAbilityId || pa.sourceAbilityId === sourceAbilityId);

    return matches
        ? { ...state, pendingAttack: { ...pa, preDefenseResolved: true } }
        : state;
};

/**
 * 处理防御方效果结算事件
 */
export const handleAttackDefenseResolved: EventHandler<Extract<DiceThroneEvent, { type: 'ATTACK_DEFENSE_RESOLVED' }>> = (
    state,
    event
) => {
    const { attackerId, defenderId, defenseAbilityId } = event.payload;
    if (!state.pendingAttack) return state;

    const pa = state.pendingAttack;
    const matches = pa.attackerId === attackerId
        && pa.defenderId === defenderId
        && (!defenseAbilityId || pa.defenseAbilityId === defenseAbilityId);

    return matches
        ? {
            ...state,
            pendingAttack: {
                ...pa,
                defenseResolved: true,
                // 防御效果已完成；若其奖励骰仍待确认，确认后从主伤害继续，
                // 不得再次执行防御技能。
                settlementStage: pa.settlementStage === 'preDamage' ? 'afterDefense' : pa.settlementStage,
            },
        }
        : state;
};

/**
 * 处理伤害事件
 * 注意：伤害先经过护盾抵消，剩余伤害再扣血
 */
export const handleDamageDealt: EventHandler<Extract<DiceThroneEvent, { type: 'DAMAGE_DEALT' }>> = (
    state,
    event
) => {
    const { targetId, amount, actualDamage, sourceAbilityId, bypassShields, damageScope } = event.payload;
    const target = state.players[targetId];

    if (!target) {
        return state;
    }

    const currentAttackAttackerId = state.pendingAttack?.attackerId;
    const sourcePlayerId = event.payload.sourcePlayerId ?? currentAttackAttackerId;
    const sourcePlayer = sourcePlayerId ? state.players[sourcePlayerId] : undefined;
    const parleyStacks = sourcePlayer?.statusEffects?.[STATUS_IDS.PARLEY] ?? 0;
    const isAttackScopedDamage = damageScope !== 'direct';
    const isCurrentAttackDamage = isAttackScopedDamage
        && Boolean(currentAttackAttackerId)
        && sourcePlayerId === currentAttackAttackerId
        && targetId === state.pendingAttack?.defenderId;

    if (isCurrentAttackDamage && parleyStacks > 0) {
        event.payload.actualDamage = 0;
        return {
            ...state,
            pendingAttack: state.pendingAttack
                ? updatePendingAttackSettlementStage(state.pendingAttack, 'postDamagePending') ?? null
                : state.pendingAttack ?? null,
            lastEffectSourceByPlayerId: sourceAbilityId
                ? { ...(state.lastEffectSourceByPlayerId || {}), [targetId]: sourceAbilityId }
                : state.lastEffectSourceByPlayerId,
        };
    }

    // 使用 amount（原始伤害）而不是 actualDamage 来计算护盾消耗
    // 这样可以避免低血量时护盾被错误地跳过
    const damageForShields = amount ?? actualDamage;

    // 终极技能（Ultimate）伤害不可被护盾抵消（规则FAQ：Not This Time 不能防御 Ultimate）
    const isUltimateDamage = state.pendingAttack?.isUltimate ?? false;
    const preventionCommit = event.payload.preventionCommitted === true
        ? {
            remainingDamage: Math.max(0, actualDamage ?? damageForShields),
            nextDamageShields: applyDiceThroneCommittedDamageShieldConsumption({
                state,
                targetId,
                shieldsConsumed: event.payload.shieldsConsumed ?? [],
            }),
            shieldsConsumed: event.payload.shieldsConsumed ?? [],
        }
        : commitDiceThroneDamagePrevention({
            state,
            targetId,
            incomingDamage: damageForShields,
            bypassShields,
            isUltimateDamage,
            resolutionFrameId: event.payload.resolutionFrameId,
        });
    const { remainingDamage, nextDamageShields: newDamageShields, shieldsConsumed } = preventionCommit;
    
    // 回填护盾消耗信息到事件 payload
    if (shieldsConsumed.length > 0) {
        event.payload.shieldsConsumed = shieldsConsumed;
    }
    const mainAttackShieldPreventions = isCurrentAttackDamage
        && typeof event.payload.attackDamageBeforePercent === 'number'
        && state.pendingAttack?.damageResolved !== true
        && state.pendingAttack?.mainAttackShieldPreventions === undefined
        && shieldsConsumed.length > 0
        ? shieldsConsumed.map(({ reductionPercent, absorbed }) => ({ reductionPercent, absorbed }))
        : undefined;

    const hpBefore = target.resources[RESOURCE_IDS.HP] ?? 0;
    let newResources = target.resources;
    if (remainingDamage > 0) {
        const result = resourceSystem.modify(target.resources, RESOURCE_IDS.HP, -remainingDamage);
        newResources = result.pool;
    }

    let newTokens = target.tokens;
    let hpAfter = newResources[RESOURCE_IDS.HP] ?? 0;

    // 神圣祝福是“受到致死伤害时保留 1 点生命”的规则不变量。
    // 这里位于正式扣血入口，覆盖攻击、状态、Token、奖励骰和旧手写 DAMAGE_DEALT。
    const blessingCount = target.tokens?.[TOKEN_IDS.BLESSING_OF_DIVINITY] ?? 0;
    if (hpBefore > 0 && hpAfter <= 0 && blessingCount > 0) {
        newTokens = {
            ...target.tokens,
            [TOKEN_IDS.BLESSING_OF_DIVINITY]: blessingCount - 1,
        };
        const hpResetResult = resourceSystem.modify(newResources, RESOURCE_IDS.HP, 1 - hpAfter);
        newResources = hpResetResult.pool;
        hpAfter = 1;
    }

    const netHpLoss = Math.max(0, hpBefore - hpAfter);
    event.payload.actualDamage = netHpLoss;

    let pendingAttack = state.pendingAttack;
    // 统一累计“本次攻击对防御方造成的净掉血”，作为 lastResolvedAttackDamage 的单一来源。
    if (pendingAttack && isCurrentAttackDamage) {
        const nextStage = pendingAttack.postDamageFollowUpResolved === true
            ? 'readyToResolve'
            : 'postDamagePending';
        pendingAttack = updatePendingAttackSettlementStage({
            ...pendingAttack,
            resolvedDamage: (pendingAttack.resolvedDamage ?? 0) + netHpLoss,
            ...(mainAttackShieldPreventions ? { mainAttackShieldPreventions } : {}),
            ...(typeof event.payload.attackDamageBeforePercent === 'number'
                ? {
                    attackDamageBeforePercent: (pendingAttack.attackDamageBeforePercent ?? 0)
                        + event.payload.attackDamageBeforePercent,
                }
                : {}),
        }, nextStage)!;
    }

    const syncedPlayers = buildPlayersWithSyncedHp(state, targetId, hpAfter);
    const nextTarget = syncedPlayers[targetId];

    return {
        ...state,
        players: {
            ...syncedPlayers,
            [targetId]: { ...nextTarget, damageShields: newDamageShields, resources: newResources, tokens: newTokens },
        },
        teamHealth: buildNextTeamHealth(state, targetId, hpAfter),
        pendingAttack,
        lastEffectSourceByPlayerId: sourceAbilityId
            ? { ...(state.lastEffectSourceByPlayerId || {}), [targetId]: sourceAbilityId }
            : state.lastEffectSourceByPlayerId,
    };
};

/**
 * 处理治疗事件
 *
 * 规则 §3.6 Step 6 同时结算：攻击结算期间（pendingAttack 存在），
 * 防御方的治疗不受 HP 上限限制（允许临时超上限），
 * 等 ATTACK_RESOLVED 时再钳制回上限。
 * 这样治疗和伤害的事件保持原始数值，动画正常播放。
 */
export const handleHealApplied: EventHandler<Extract<DiceThroneEvent, { type: 'HEAL_APPLIED' }>> = (
    state,
    event
) => {
    const { targetId, amount, sourceAbilityId } = event.payload;
    const target = state.players[targetId];
    if (!target) return state;

    // 攻击结算期间，防御方治疗跳过 HP 上限（同时结算）
    const isDefenderDuringAttack = state.pendingAttack && targetId === state.pendingAttack.defenderId;
    let newResources;
    if (isDefenderDuringAttack) {
        // 不传 bounds，HP 可临时超上限
        const currentHp = target.resources[RESOURCE_IDS.HP] ?? 0;
        newResources = { ...target.resources, [RESOURCE_IDS.HP]: currentHp + amount };
    } else {
        const result = resourceSystem.modify(target.resources, RESOURCE_IDS.HP, amount);
        const healthCap = getPlayerHealthCap(state, targetId);
        const healedHp = Math.min(healthCap, result.pool[RESOURCE_IDS.HP] ?? 0);
        newResources = healedHp === (result.pool[RESOURCE_IDS.HP] ?? 0)
            ? result.pool
            : { ...result.pool, [RESOURCE_IDS.HP]: healedHp };
    }

    const syncedPlayers = buildPlayersWithSyncedHp(state, targetId, newResources[RESOURCE_IDS.HP] ?? 0);

    return {
        ...state,
        players: syncedPlayers,
        teamHealth: buildNextTeamHealth(state, targetId, newResources[RESOURCE_IDS.HP] ?? 0),
        lastEffectSourceByPlayerId: sourceAbilityId
            ? { ...(state.lastEffectSourceByPlayerId || {}), [targetId]: sourceAbilityId }
            : state.lastEffectSourceByPlayerId,
    };
};

export const handleCompanionHealthChanged: EventHandler<Extract<DiceThroneEvent, { type: 'COMPANION_HEALTH_CHANGED' }>> = (
    state,
    event,
) => {
    const player = state.players[event.payload.playerId];
    const companion = player?.companion;
    if (!player || !companion || companion.id !== event.payload.companionId) return state;

    const hp = Math.max(0, Math.min(companion.maxHp, companion.hp + event.payload.delta));
    // 新事件必须显式携带 active；旧事件回放时保留当时已存在的正式状态。
    const active = hp <= 0
        ? false
        : event.payload.active ?? companion.active;
    return {
        ...state,
        players: {
            ...state.players,
            [event.payload.playerId]: {
                ...player,
                companion: { ...companion, hp, active },
            },
        },
        lastEffectSourceByPlayerId: event.payload.sourceAbilityId
            ? { ...(state.lastEffectSourceByPlayerId || {}), [event.payload.playerId]: event.payload.sourceAbilityId }
            : state.lastEffectSourceByPlayerId,
    };
};

/**
 * 处理攻击发起事件
 */
export const handleAttackInitiated: EventHandler<Extract<DiceThroneEvent, { type: 'ATTACK_INITIATED' }>> = (
    state,
    event
) => {
    const {
        attackerId,
        defenderId,
        sourceAbilityId,
        isDefendable,
        isUltimate,
        countsAsOffensiveAttackMade = true,
    } = event.payload;
    const activeAttackDice = getActiveDice(state);
    const attackFaceCounts = getFaceCounts(activeAttackDice);
    const attackDiceValues = activeAttackDice
        .map((die) => die.value)
        .filter((value): value is number => Number.isInteger(value) && value >= 1 && value <= 6);
    const attacker = state.players[attackerId];
    const previousAttackModifierBonusDamage = state.pendingAttack?.attackerId === attackerId
        ? state.pendingAttack.attackModifierBonusDamage ?? 0
        : 0;
    const queuedAttackModifierBonusDamage = previousAttackModifierBonusDamage + (attacker?.pendingBonusDamage ?? 0);
    const previousBonusDamageSources = state.pendingAttack?.attackerId === attackerId
        ? state.pendingAttack.bonusDamageSources ?? []
        : [];
    const queuedBonusDamageSources = [
        ...previousBonusDamageSources,
        ...(attacker?.pendingBonusDamageSources ?? []),
    ];
    const hasQueuedPendingBonusDamage = attacker?.pendingBonusDamage !== undefined
        || (attacker?.pendingBonusDamageSources?.length ?? 0) > 0;
    const players = hasQueuedPendingBonusDamage && attacker
        ? {
            ...state.players,
            [attackerId]: {
                ...attacker,
                pendingBonusDamage: undefined,
                pendingBonusDamageSources: undefined,
            },
        }
        : state.players;

    return {
        ...state,
        players,
        suppressNextBonusDiceReplaySourceAbilityId: undefined,
        afterRollResponseWindowRequiresAttackDeclaration: undefined,
        pendingAttack: {
            attackerId,
            defenderId,
            settlementStage: defenderId === undefined ? 'targeting' : 'preDamage',
            isDefendable,
            sourceAbilityId,
            isUltimate,
            ...(countsAsOffensiveAttackMade ? {} : { countsAsOffensiveAttackMade: false }),
            damageResolved: false,
            resolvedDamage: 0,
            statusEffectsAppliedThisAttack: {},
            attackDiceFaceCounts: attackFaceCounts,
            attackDiceValues,
            bonusDamage: queuedAttackModifierBonusDamage,
            attackModifierBonusDamage: queuedAttackModifierBonusDamage,
            bonusDamageSources: queuedBonusDamageSources.length > 0 ? queuedBonusDamageSources : undefined,
        },
        offensiveRollAttackMadeThisTurn: countsAsOffensiveAttackMade
            ? {
                ...(state.offensiveRollAttackMadeThisTurn ?? {}),
                [attackerId]: true,
            }
            : state.offensiveRollAttackMadeThisTurn,
    };
};

/**
 * 处理攻击修正伤害添加事件
 * 用于攻击修正卡（如红热、月精灵的 volley/watch-out 等）在攻击前增加伤害
 * 
 * 时序处理：
 * - 如果 pendingAttack 存在：直接累加到 pendingAttack.bonusDamage
 * - 如果 pendingAttack 不存在：累加到玩家的 pendingBonusDamage（待处理），等 ATTACK_INITIATED 时转移
 */
export const handleBonusDamageAdded: EventHandler<Extract<DiceThroneEvent, { type: 'BONUS_DAMAGE_ADDED' }>> = (
    state,
    event
) => {
    const { playerId, amount, sourceCardId, sourceId, sourceName } = event.payload;
    if (amount === 0) return state;
    const bonusDamageSource = sourceId
        ? { amount, sourceId, sourceName, expiresWithAttack: true }
        : buildAttackBonusDamageSource(amount, sourceCardId);

    if (state.pendingAttack && state.pendingAttack.attackerId === playerId) {
        const pendingDamage = state.pendingDamage?.sourcePlayerId === playerId
            && state.pendingDamage.responseType === 'beforeDamageDealt'
            ? {
                ...state.pendingDamage,
                currentDamage: state.pendingDamage.currentDamage + amount,
                modifiers: [
                    ...(state.pendingDamage.modifiers ?? []),
                    {
                        type: 'token' as const,
                        value: amount,
                        sourceId: sourceCardId,
                        sourceName: sourceCardId,
                    },
                ],
            }
            : state.pendingDamage;

        return {
            ...state,
            pendingAttack: {
                ...state.pendingAttack,
                bonusDamage: (state.pendingAttack.bonusDamage ?? 0) + amount,
                ...(event.payload.applyToResolvedAttack
                    && typeof state.pendingAttack.attackDamageBeforePercent === 'number'
                    ? { attackDamageBeforePercent: state.pendingAttack.attackDamageBeforePercent + amount }
                    : {}),
                attackModifierBonusDamage: sourceCardId
                    ? (state.pendingAttack.attackModifierBonusDamage ?? 0) + amount
                    : state.pendingAttack.attackModifierBonusDamage,
                bonusDamageSources: appendAttackBonusDamageSource(
                    state.pendingAttack.bonusDamageSources,
                    bonusDamageSource,
                ),
            },
            pendingDamage,
        };
    }
    
    const player = state.players[playerId];
    if (!player) return state;
    
    return {
        ...state,
        players: {
            ...state.players,
            [playerId]: {
                ...player,
                pendingBonusDamage: (player.pendingBonusDamage ?? 0) + amount,
                pendingBonusDamageSources: appendAttackBonusDamageSource(
                    player.pendingBonusDamageSources,
                    bonusDamageSource,
                ),
            },
        },
    };
};

/**
 * 处理攻击结算事件
 *
 * 规则 §3.6 Step 6 同时结算收尾：
 * 攻击结算完成后，将防御方 HP 钳制回上限（消除临时超上限）。
 */
export const handleAttackResolved: EventHandler<Extract<DiceThroneEvent, { type: 'ATTACK_RESOLVED' }>> = (
    state,
    event
) => {
    const { sourceAbilityId, defenseAbilityId, defenderId } = event.payload;
    const defender = defenderId ? state.players[defenderId] : undefined;
    let players = state.players;

    // 攻击结算后清理所有护盾（包括 preventStatus 和普通护盾）
    // 规则：护盾只在单次攻击中生效，攻击结束后全部清理
    if (defenderId && defender?.damageShields?.length) {
        players = {
            ...state.players,
            [defenderId]: { ...defender, damageShields: [] },
        };
    }

    // 同时结算收尾：将防御方 HP 钳制回上限
    const currentDefender = defenderId ? players[defenderId] : undefined;
    if (defenderId && currentDefender) {
        const healthCap = getPlayerHealthCap(state, defenderId);
        const currentHp = currentDefender.resources[RESOURCE_IDS.HP] ?? 0;
        const cappedHp = Math.min(healthCap, Math.max(0, currentHp));
        const result = resourceSystem.setValue(
            currentDefender.resources,
            RESOURCE_IDS.HP,
            cappedHp,
        );
        if (cappedHp !== currentHp || result.capped) {
            const syncedPlayers = buildPlayersWithSyncedHp({ ...state, players }, defenderId, cappedHp);
            players = {
                ...syncedPlayers,
                [defenderId]: { ...syncedPlayers[defenderId], resources: result.pool },
            };
        }
    }

    const nextAttackResolvedSequence = (state.attackResolvedSequence ?? 0) + 1;
    const suppressFutureBonusReplaySourceAbilityId = state.pendingAttack?.tokenResponseFullyEvaded === true
        && sourceAbilityId
        && !(state.currentRollContext?.kind === 'bonus' && isSettledReplayOnlyRollContext(state.currentRollContext))
        ? sourceAbilityId
        : state.suppressNextBonusDiceReplaySourceAbilityId;

    const attackResolvedDamage = state.pendingAttack?.resolvedDamage ?? event.payload.totalDamage;
    const attackerId = state.pendingAttack?.attackerId ?? event.payload.attackerId;
    const shouldQueueVampireLordBloodPowerEndTurn = Boolean(
        attackerId
        && defenderId
        && state.activePlayerId === attackerId
        && state.players[attackerId]?.characterId === 'vampire_lord'
        && attackResolvedDamage > 0
        && ((players[defenderId]?.statusEffects?.[STATUS_IDS.BLEED] ?? 0) >= 2)
    );

    const nextState: DiceThroneCore = {
        ...state,
        activatingAbilityId: sourceAbilityId || defenseAbilityId,
        players,
        teamHealth: currentDefender
            ? buildNextTeamHealth(state, defenderId!, players[defenderId!]?.resources[RESOURCE_IDS.HP] ?? 0)
            : state.teamHealth,
        pendingAttack: null,
        lastResolvedAttackDamage: attackResolvedDamage,
        attackResolvedSequence: nextAttackResolvedSequence,
        suppressNextBonusDiceReplaySourceAbilityId: suppressFutureBonusReplaySourceAbilityId,
        vampireLordBloodPowerEndTurnPending: shouldQueueVampireLordBloodPowerEndTurn
            ? {
                ...(state.vampireLordBloodPowerEndTurnPending ?? {}),
                [attackerId]: true,
            }
            : state.vampireLordBloodPowerEndTurnPending,
    };
    const nextRollContext = nextState.currentRollContext;
    if (nextRollContext && isSettledReplayOnlyRollContext(nextRollContext)) {
        return state.pendingAttack?.tokenResponseFullyEvaded === true
            && nextRollContext.kind === 'bonus'
            ? clearCurrentRollContext(nextState, nextRollContext.id)
            : nextState;
    }
    return clearCurrentRollContext(nextState, nextState.currentRollContext?.id);
};

/**
 * 处理精准 Token 使攻击不可防御事件
 */
export const handleAttackMadeUndefendable = (
    state: DiceThroneCore
): DiceThroneCore => {
    if (!state.pendingAttack) return state;
    const currentStage = getPendingAttackSettlementStage(state.pendingAttack);
    const nextStage = currentStage === 'postDamagePending' || currentStage === 'readyToResolve'
        ? currentStage
        : 'preDamage';
    return {
        ...state,
        pendingAttack: updatePendingAttackSettlementStage(
            { ...state.pendingAttack, isDefendable: false },
            nextStage,
        ) ?? state.pendingAttack ?? null,
    };
};

/**
 * 处理额外攻击触发事件（晕眩 daze）
 */
export const handleExtraAttackTriggered: EventHandler<Extract<DiceThroneEvent, { type: 'EXTRA_ATTACK_TRIGGERED' }>> = (
    state,
    event
): DiceThroneCore => {
    const { attackerId, sourceStatusId } = event.payload;
    return {
        ...state,
        extraAttackInProgress: {
            attackerId,
            originalActivePlayerId: state.activePlayerId,
            sourceStatusId,
            phaseEntered: false,
        },
    };
};

/**
 * 处理护盾授予事件
 */
export const handleDamageShieldGranted: EventHandler<Extract<DiceThroneEvent, { type: 'DAMAGE_SHIELD_GRANTED' }>> = (
    state,
    event
) => {
    const { targetId, value, sourceId, preventStatus, reductionPercent } = event.payload;
    const target = state.players[targetId];
    if (!target) return state;

    const shield = reductionPercent !== undefined
        ? { value: 0, sourceId, preventStatus, reductionPercent }
        : { value, sourceId, preventStatus };

    const shieldIndex = target.damageShields?.length ?? 0;
    const pendingDamageResult = state.pendingDamage?.targetPlayerId === targetId
        ? applyDiceThroneGrantedShieldToPendingDamage({
            pendingDamage: state.pendingDamage,
            targetId,
            shield,
            shieldIndex,
            isUltimateDamage: state.pendingAttack?.isUltimate === true,
        })
        : undefined;

    return {
        ...state,
        pendingDamage: pendingDamageResult?.pendingDamage ?? state.pendingDamage,
        players: {
            ...state.players,
            [targetId]: {
                ...target,
                damageShields: [...(target.damageShields || []), shield],
            },
        },
    };
};

/**
 * 处理伤害被护盾阻挡事件（纯 UI/日志用途，不修改状态）
 */
export const handleDamagePrevented: EventHandler<Extract<DiceThroneEvent, { type: 'DAMAGE_PREVENTED' }>> = (
    state
) => state;

/**
 * 技能重选事件（骰面被修改后触发）
 */
export const handleAbilityReselectionRequired: EventHandler<Extract<DiceThroneEvent, { type: 'ABILITY_RESELECTION_REQUIRED' }>> = (
    state
) => {
    const pendingAttack = state.pendingAttack;
    if (!pendingAttack) {
        return { ...state, pendingAttack: null, rollConfirmed: false };
    }

    const attackModifierBonusDamage = pendingAttack.attackModifierBonusDamage ?? 0;
    const attackModifierBonusDamageSources = (pendingAttack.bonusDamageSources ?? [])
        .filter(source => !source.expiresWithAttack);
    if (attackModifierBonusDamage <= 0 && attackModifierBonusDamageSources.length === 0) {
        return { ...state, pendingAttack: null, rollConfirmed: false };
    }

    const attackerId = pendingAttack.attackerId;
    const attacker = state.players[attackerId];
    if (!attacker) {
        return { ...state, pendingAttack: null, rollConfirmed: false };
    }

    return {
        ...state,
        pendingAttack: null,
        rollConfirmed: false,
        players: {
            ...state.players,
            [attackerId]: {
                ...attacker,
                pendingBonusDamage: (attacker.pendingBonusDamage ?? 0) + attackModifierBonusDamage,
                pendingBonusDamageSources: [
                    ...(attacker.pendingBonusDamageSources ?? []),
                    ...attackModifierBonusDamageSources,
                ],
            },
        },
    };
};

// ============================================================================
// Token 响应窗口事件处理
// ============================================================================

/**
 * 处理 Token 响应窗口打开事件
 */
export const handleTokenResponseRequested: EventHandler<Extract<DiceThroneEvent, { type: 'TOKEN_RESPONSE_REQUESTED' }>> = (
    state,
    event
) => {
    return { ...state, pendingDamage: event.payload.pendingDamage };
};

/**
 * 处理 Token 使用事件
 */
export const handleTokenUsed: EventHandler<Extract<DiceThroneEvent, { type: 'TOKEN_USED' }>> = (
    state,
    event
) => {
    const {
        playerId,
        tokenId,
        amount,
        effectType,
        damageModifier,
        fullyEvaded,
        evasionRoll,
        deferredDamageEvents,
        appliesToCurrentAttack,
    } = event.payload;

    // 消耗 Token
    let players = state.players;
    const player = state.players[playerId];
    if (player) {
        const currentAmount = player.tokens[tokenId] ?? 0;
        const isArtificerBot = isArtificerBotTokenId(tokenId);
        const nextArtificerBotState = isArtificerBot
            ? buildArtificerBotStateAfterActivation(state, playerId, tokenId, amount)
            : player.artificerBotState;
        players = {
            ...state.players,
            [playerId]: {
                ...player,
                tokens: {
                    ...player.tokens,
                    [tokenId]: isArtificerBot ? currentAmount : Math.max(0, currentAmount - amount),
                },
                artificerBotState: nextArtificerBotState,
            },
        };
    }

    const treantSpiritSpentThisTurn = isTreantTreeSpiritToken(tokenId)
        ? {
            ...(state.treantSpiritSpentThisTurn ?? {}),
            [playerId]: {
                ...(state.treantSpiritSpentThisTurn?.[playerId] ?? {}),
                [tokenId]: true as const,
            },
        }
        : state.treantSpiritSpentThisTurn;

    // 更新 pendingDamage / pendingAttack
    // beforeDamageDealt 的 token 加伤既要进入当前响应窗的 pendingDamage，
    // 也要同步回 pendingAttack.bonusDamage，避免后续攻击总伤害查询仍读到旧值。
    let pendingDamage = state.pendingDamage;
    let pendingAttack = state.pendingAttack;
    if (state.pendingDamage) {
        // 获取 Token 名称用于显示
        const tokenDef = state.tokenDefinitions?.find(t => t.id === tokenId);
        const tokenName = tokenDef?.name || tokenId;
        const tokenUsageTotals = {
            ...(state.pendingDamage.tokenUsageTotals ?? {}),
            [tokenId]: (state.pendingDamage.tokenUsageTotals?.[tokenId] ?? 0) + amount,
        };
        
        if (effectType === 'damageBoost' && damageModifier) {
            const modifiers = [...(state.pendingDamage.modifiers || [])];
            modifiers.push({
                type: 'token',
                value: damageModifier,
                sourceId: tokenId,
                sourceName: tokenName,
            });
            pendingDamage = { 
                ...state.pendingDamage, 
                currentDamage: state.pendingDamage.currentDamage + damageModifier,
                modifiers,
                tokenUsageTotals,
                deferredDamageEvents: deferredDamageEvents ?? state.pendingDamage.deferredDamageEvents,
            };
            if (
                state.pendingDamage.responseType === 'beforeDamageDealt'
                && pendingAttack
                && pendingAttack.attackerId === playerId
            ) {
                pendingAttack = {
                    ...pendingAttack,
                    bonusDamage: (pendingAttack.bonusDamage ?? 0) + damageModifier,
                };
            }
        } else if (effectType === 'damageReduction' && damageModifier) {
            const modifiers = [...(state.pendingDamage.modifiers || [])];
            modifiers.push({
                type: 'token',
                value: damageModifier,
                sourceId: tokenId,
                sourceName: tokenName,
            });
            pendingDamage = { 
                ...state.pendingDamage, 
                currentDamage: Math.max(0, state.pendingDamage.currentDamage + damageModifier),
                isFullyEvaded: fullyEvaded === true
                    ? true
                    : state.pendingDamage.isFullyEvaded,
                modifiers,
                tokenUsageTotals,
                deferredDamageEvents: deferredDamageEvents ?? state.pendingDamage.deferredDamageEvents,
            };
        } else if (effectType === 'evasionAttempt') {
            if (evasionRoll?.success) {
                pendingDamage = {
                    ...state.pendingDamage,
                    currentDamage: 0,
                    isFullyEvaded: true,
                    lastEvasionRoll: evasionRoll,
                    tokenUsageTotals,
                    deferredDamageEvents: deferredDamageEvents ?? state.pendingDamage.deferredDamageEvents,
                };
            } else if (evasionRoll) {
                // 闪避失败：显式设置 isFullyEvaded: false
                pendingDamage = {
                    ...state.pendingDamage,
                    isFullyEvaded: false,
                    lastEvasionRoll: evasionRoll,
                    tokenUsageTotals,
                    deferredDamageEvents: deferredDamageEvents ?? state.pendingDamage.deferredDamageEvents,
                };
            }
        } else {
            pendingDamage = {
                ...state.pendingDamage,
                tokenUsageTotals,
                deferredDamageEvents: deferredDamageEvents ?? state.pendingDamage.deferredDamageEvents,
            };
        }
    }

    if (
        !state.pendingDamage
        && appliesToCurrentAttack
        && effectType === 'damageBoost'
        && damageModifier
        && pendingAttack?.attackerId === playerId
    ) {
        pendingAttack = {
            ...pendingAttack,
            bonusDamage: (pendingAttack.bonusDamage ?? 0) + damageModifier,
            bonusDamageSources: appendAttackBonusDamageSource(pendingAttack.bonusDamageSources, {
                amount: damageModifier,
                sourceId: tokenId,
                sourceName: `tokens.${tokenId}.name`,
                expiresWithAttack: true,
            }),
        };
    }

    let taijiGainedThisTurn = state.taijiGainedThisTurn;
    if (tokenId === TOKEN_IDS.TAIJI && taijiGainedThisTurn?.[playerId] !== undefined && effectType !== 'damageBoost') {
        taijiGainedThisTurn = { ...taijiGainedThisTurn, [playerId]: Math.max(0, taijiGainedThisTurn[playerId] - amount) };
    }
    const nextState = { ...state, players, pendingDamage, pendingAttack, treantSpiritSpentThisTurn, taijiGainedThisTurn };
    if (effectType === 'evasionAttempt' && evasionRoll && state.pendingDamage) {
        const tokenDef = state.tokenDefinitions?.find(def => def.id === tokenId);
        const successRange = tokenDef?.activeUse?.effect?.rollSuccess?.range ?? [1, 2] as [number, number];
        const evasionCharacterId = state.players[playerId]?.characterId;
        if (!evasionCharacterId || evasionCharacterId === 'unselected') {
            throw new Error(`闪避骰缺少角色骰子定义：playerId=${playerId}`);
        }
        return replaceCurrentRollContext(
            nextState,
            createEvasionRollContext({
                ownerPlayerId: playerId,
                diceDefinitionId: `${evasionCharacterId}-dice`,
                targetPlayerId: state.pendingDamage.targetPlayerId,
                sourceTokenId: tokenId,
                value: evasionRoll.value,
                successRange,
                damageBeforeEvasion: state.pendingDamage.currentDamage,
                pendingDamageId: state.pendingDamage.id,
            }),
        );
    }
    return nextState;
};

/**
 * 处理 Token 响应窗口关闭事件
 */
export const handleTokenResponseClosed: EventHandler<Extract<DiceThroneEvent, { type: 'TOKEN_RESPONSE_CLOSED' }>> = (
    state,
    event
) => {
    const pendingDamage = state.pendingDamage;
    const currentAttack = state.pendingAttack;
    const closesMainAttack = Boolean(
        pendingDamage
        && currentAttack
        && pendingDamage.sourcePlayerId === currentAttack.attackerId
        && pendingDamage.targetPlayerId === currentAttack.defenderId
        && (
            pendingDamage.damageScope === 'attack'
            // 有些攻击技能把命中伤害标为 direct；来源技能仍可证明它属于当前攻击，
            // 关闭响应后必须从已结算的攻击阶段继续，避免再次执行同一伤害。
            || (
                pendingDamage.sourceAbilityId !== undefined
                && pendingDamage.sourceAbilityId === currentAttack.sourceAbilityId
            )
        )
    );
    const currentPendingAttack = state.pendingAttack ?? null;
    const pendingAttack = currentPendingAttack
        ? closesMainAttack
            ? updatePendingAttackSettlementStage(
            {
                ...currentPendingAttack,
                damageResolved: true,
                tokenResponseFullyEvaded: event.payload.fullyEvaded === true,
                tokenResponseProtectUses: pendingDamage?.tokenUsageTotals?.[TOKEN_IDS.PROTECT] ?? 0,
                tokenResponseDazzleHalfDamage: pendingDamage?.modifiers?.some(modifier => (
                    modifier.sourceId === STATUS_IDS.DAZZLE
                    && modifier.value === -50
                )) === true,
                ...(pendingDamage?.shieldsConsumed && pendingDamage.shieldsConsumed.length > 0
                    ? {
                        mainAttackShieldPreventions: pendingDamage.shieldsConsumed.map(({
                            reductionPercent,
                            absorbed,
                        }) => ({ reductionPercent, absorbed })),
                    }
                    : {}),
                ...(event.payload.fullyEvaded !== true
                    && pendingDamage?.currentDamage === 0
                    && typeof pendingDamage.attackDamageBeforePercent === 'number'
                    ? { attackDamageBeforePercent: pendingDamage.attackDamageBeforePercent }
                    : {}),
            },
            'postDamagePending',
        ) ?? null
            : currentPendingAttack
        : null;
    const suppressNextBonusDiceReplaySourceAbilityId = event.payload.fullyEvaded === true
        && event.payload.sourceAbilityId
        ? event.payload.sourceAbilityId
        : state.suppressNextBonusDiceReplaySourceAbilityId;

    const nextState = {
        ...state,
        pendingDamage: undefined,
        pendingAttack,
        suppressNextBonusDiceReplaySourceAbilityId,
    };
    return nextState.currentRollContext?.kind === 'evasion'
        ? clearCurrentRollContext(
            { ...nextState, pendingAttack: nextState.pendingAttack ?? null },
            nextState.currentRollContext.id,
        )
        : nextState;
};
