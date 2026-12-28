import type { ValidationResult } from '../../../engine/types';
import type { ActionCardDef, FusionCardDef, PlayConstraint, SmashUpCore } from './types';
import { getCardDef, getFusionDef, getMinionDef, getMinionLikePower } from '../data/cards';
import { getMinionTargetBlockInfo } from './effectSemantics';
import { hasPlayerTurnRestriction, isOperationRestricted } from './ongoingEffects';
import { getActionControllerId, getEffectivePower, getPlayerEffectivePowerOnBase } from './ongoingModifiers';
import {
    actionLikeExcludedPlayTargetMinionDefIds,
    actionLikeNeedsPlayBase,
    actionLikeNeedsPlayMinion,
    actionLikePlayTargetMinionController,
    canUseBaseLimitedMinionQuota,
    canUseSameNameMinionQuota,
    getActionLikeResponseWindowTiming,
    getMaxRemainingBaseLimitedPowerQuota,
    getMaxRemainingGlobalPowerLimitedQuota,
    getRemainingGlobalPowerLimitedMinionQuotas,
    getRemainingUnrestrictedGlobalMinionQuota,
    isCardMinionLike,
    mustUseBaseLimitedMinionQuota,
    mustUseGlobalPowerLimitedMinionQuota,
    matchesDefId,
} from './utils';

export interface PlayLegalityValidationContext {
    currentTurnPlayerId?: string;
}

function isCurrentTurnPlayer(
    core: SmashUpCore,
    playerId: string,
    context?: PlayLegalityValidationContext,
): boolean {
    return (context?.currentTurnPlayerId ?? core.turnOrder[core.currentPlayerIndex]) === playerId;
}

export function getMinionPlayRestrictionError(
    core: SmashUpCore,
    playerId: string,
    context?: PlayLegalityValidationContext,
): string | null {
    if (
        hasPlayerTurnRestriction(core, playerId, 'play_minion')
        || (isCurrentTurnPlayer(core, playerId, context) && core.sleepMarkedPlayers?.includes(playerId))
    ) {
        return '当前效果禁止你打出随从';
    }
    return null;
}

export function getActionPlayRestrictionError(
    core: SmashUpCore,
    playerId: string,
    defId?: string,
    context?: PlayLegalityValidationContext,
): string | null {
    if (
        hasPlayerTurnRestriction(core, playerId, 'play_action')
        || (isCurrentTurnPlayer(core, playerId, context) && core.sleepMarkedPlayers?.includes(playerId))
    ) {
        return '当前效果禁止你打出战术';
    }
    if (defId && core.blockedActionDefIdsThisTurn?.[playerId]?.includes(defId)) {
        const name = getCardDef(defId)?.name ?? defId;
        return `本回合不能再打出${name}`;
    }
    return null;
}

function validateMegaAttackTarget(
    core: SmashUpCore,
    playerId: string,
    targetBaseIndex: number,
    targetMinionUid: string,
): ValidationResult {
    const base = core.bases[targetBaseIndex];
    const target = base?.minions.find(minion => minion.uid === targetMinionUid);
    if (!base || !target) return { valid: false, error: '基地上没有该随从' };

    const ownPowerAtBase = base.minions
        .filter(minion => minion.controller === playerId)
        .reduce((total, minion) => total + getEffectivePower(core, minion, targetBaseIndex), 0);
    const targetPower = getEffectivePower(core, target, targetBaseIndex);
    if (targetPower >= ownPowerAtBase) {
        return { valid: false, error: '暴力攻击只能选择力量低于你在该基地随从总力量的随从' };
    }

    return { valid: true };
}

// 只有入侵两版共用先选后过滤的移动流程。审计直接使用同一判定。
export function getActionMinionTargetRule(defId: string) {
    if (matchesDefId(defId, 'alien_invasion')) return 'alien_invasion';
    if (defId === 'extramorphs_head_grabber' || defId === 'mega_troopers_mega_attack') return defId;
    return undefined;
}

function validateActionMinionTargetProtection(
    core: SmashUpCore,
    playerId: string,
    defId: string,
    baseIndex: number,
    targetMinion: SmashUpCore['bases'][number]['minions'][number],
): ValidationResult {
    // 入侵的直点只用于进入交互；具体随从由后续选项过滤并验证。
    if (getActionMinionTargetRule(defId) === 'alien_invasion') {
        return { valid: true };
    }
    const blockInfo = getMinionTargetBlockInfo(core, targetMinion, baseIndex, {
        sourcePlayerId: playerId,
        actionProtectionSourcePlayerId: playerId,
        sourceDefId: defId,
        sourceKind: 'action',
        effectType: getActionMinionTargetRule(defId) === 'mega_troopers_mega_attack' ? 'destroy' : 'affect',
        respectActionProtection: true,
        mode: 'preview',
    });
    return blockInfo.blocked
        ? { valid: false, error: '该随从受到保护，不能成为此行动卡的目标' }
        : { valid: true };
}

export function validateConsumableMinionQuota(
    core: SmashUpCore,
    playerId: string,
    baseIndex: number,
    cardDefId: string,
    basePower: number,
): ValidationResult {
    const player = core.players[playerId];
    if (!player) return { valid: false, error: '玩家不存在' };

    const globalQuotaRemaining = player.minionLimit - player.minionsPlayed;
    if (globalQuotaRemaining > 0) {
        if (mustUseGlobalPowerLimitedMinionQuota(core, player, baseIndex, cardDefId, basePower)) {
            const maxAllowedPower = getMaxRemainingGlobalPowerLimitedQuota(player);
            if (maxAllowedPower !== undefined && basePower > maxAllowedPower) {
                return { valid: false, error: `额外出牌只能打出力量≤${maxAllowedPower}的随从` };
            }
        }
        return { valid: true };
    }

    if (canUseSameNameMinionQuota(player, cardDefId)) {
        return { valid: true };
    }

    if (mustUseBaseLimitedMinionQuota(core, player, baseIndex, cardDefId, basePower)) {
        if (!canUseBaseLimitedMinionQuota(core, player, baseIndex, cardDefId, basePower)) {
            const maxAllowedPower = getMaxRemainingBaseLimitedPowerQuota(player, baseIndex);
            if (maxAllowedPower !== undefined && basePower > maxAllowedPower) {
                return { valid: false, error: `额外出牌只能打出力量≤${maxAllowedPower}的随从` };
            }
            return { valid: false, error: '该基地禁止打出该随从' };
        }
        return { valid: true };
    }

    return { valid: false, error: '本回合随从额度已用完' };
}

export function validateDiscardMinionPlaySemantics(
    core: SmashUpCore,
    playerId: string,
    params: {
        cardUid: string;
        baseIndex: number;
        consumesNormalLimit: boolean;
    },
): ValidationResult {
    const player = core.players[playerId];
    if (!player) return { valid: false, error: '玩家不存在' };

    const { cardUid, baseIndex, consumesNormalLimit } = params;
    if (baseIndex < 0 || baseIndex >= core.bases.length) {
        return { valid: false, error: '无效的基地索引' };
    }

    const discardCard = player.discard.find(card => card.uid === cardUid);
    if (!discardCard || !isCardMinionLike(discardCard)) {
        return { valid: false, error: '弃牌堆中没有该随从' };
    }

    const basePower = getMinionLikePower(discardCard.defId) ?? 0;
    if (consumesNormalLimit) {
        const quotaValidation = validateConsumableMinionQuota(
            core,
            playerId,
            baseIndex,
            discardCard.defId,
            basePower,
        );
        if (!quotaValidation.valid) return quotaValidation;

        const remainingRestrictedGlobalCaps = getRemainingGlobalPowerLimitedMinionQuotas(player);
        const unrestrictedGlobalQuotaRemaining = getRemainingUnrestrictedGlobalMinionQuota(player);
        const maxRestrictedGlobalPower = getMaxRemainingGlobalPowerLimitedQuota(player);
        if (
            remainingRestrictedGlobalCaps.length > 0
            && unrestrictedGlobalQuotaRemaining > 0
            && maxRestrictedGlobalPower !== undefined
            && basePower > maxRestrictedGlobalPower
        ) {
            return { valid: false, error: `额外出牌只能打出力量≤${maxRestrictedGlobalPower}的随从` };
        }
    }

    const usesBaseLimitedMinionQuota = consumesNormalLimit
        && mustUseBaseLimitedMinionQuota(core, player, baseIndex, discardCard.defId, basePower);

    if (isOperationRestricted(core, baseIndex, playerId, 'play_minion', {
        minionDefId: discardCard.defId,
        basePower,
        usesBaseLimitedMinionQuota,
    })) {
        return { valid: false, error: '该基地禁止打出该随从' };
    }

    return { valid: true };
}

export function validateImmediateHandExtraMinionPlaySemantics(
    core: SmashUpCore,
    playerId: string,
    params: {
        cardUid: string;
        baseIndex: number;
        fromHandOfPlayerId?: string;
    },
): ValidationResult {
    const restrictionError = getMinionPlayRestrictionError(core, playerId);
    if (restrictionError) {
        return { valid: false, error: restrictionError };
    }

    const player = core.players[playerId];
    if (!player) return { valid: false, error: '玩家不存在' };

    const { cardUid, baseIndex } = params;
    if (baseIndex < 0 || baseIndex >= core.bases.length) {
        return { valid: false, error: '无效的基地索引' };
    }

    const handCard = core.players[params.fromHandOfPlayerId ?? playerId]?.hand.find(card => card.uid === cardUid);
    if (!handCard || !isCardMinionLike(handCard)) {
        return { valid: false, error: '手牌中没有该随从' };
    }

    const basePower = getMinionLikePower(handCard.defId) ?? 0;
    if (isOperationRestricted(core, baseIndex, playerId, 'play_minion', {
        minionDefId: handCard.defId,
        basePower,
        usesBaseLimitedMinionQuota: false,
        cardUid: handCard.uid,
        fromDiscard: false,
    })) {
        return { valid: false, error: '该基地禁止打出该随从' };
    }

    return { valid: true };
}

export function validateDeckTopRegularMinionPlaySemantics(
    core: SmashUpCore,
    playerId: string,
    params: {
        baseIndex: number;
        cardUid?: string;
        defId: string;
    },
): ValidationResult {
    const restrictionError = getMinionPlayRestrictionError(core, playerId);
    if (restrictionError) {
        return { valid: false, error: restrictionError };
    }

    const player = core.players[playerId];
    if (!player) return { valid: false, error: '玩家不存在' };

    const { baseIndex, cardUid, defId } = params;
    if (baseIndex < 0 || baseIndex >= core.bases.length) {
        return { valid: false, error: '无效的基地索引' };
    }

    if (player.minionsPlayed >= player.minionLimit) {
        return { valid: false, error: '本回合随从额度已用完' };
    }

    const deckTopCard = player.deck[0];
    if (!deckTopCard || !isCardMinionLike(deckTopCard)) {
        return { valid: false, error: '牌库顶没有可打出的随从' };
    }
    if (cardUid && deckTopCard.uid !== cardUid) {
        return { valid: false, error: '指定卡牌不在牌库顶' };
    }
    if (deckTopCard.defId !== defId) {
        return { valid: false, error: '牌库顶卡牌与能力要求不一致' };
    }

    const minionDef = getMinionDef(deckTopCard.defId);
    const fusionDef = getFusionDef(deckTopCard.defId);
    const basePower = getMinionLikePower(deckTopCard.defId) ?? 0;

    if (isOperationRestricted(core, baseIndex, playerId, 'play_minion', {
        minionDefId: deckTopCard.defId,
        basePower,
        usesBaseLimitedMinionQuota: false,
        cardUid: deckTopCard.uid,
        fromDiscard: false,
    })) {
        return { valid: false, error: '该基地禁止打出该随从' };
    }

    const constraint = minionDef?.playConstraint ?? fusionDef?.minionPlayConstraint;
    if (constraint) {
        const constraintError = checkPlayConstraint(constraint, core, baseIndex, playerId);
        if (constraintError) return { valid: false, error: constraintError };
    }

    return { valid: true };
}

export function validateActionPlaySemantics(
    core: SmashUpCore,
    playerId: string,
    params: {
        defId: string;
        targetBaseIndex?: number;
        targetMinionUid?: string;
        effectiveHandSize?: number;
    },
    context?: PlayLegalityValidationContext,
): ValidationResult {
    const restrictionError = getActionPlayRestrictionError(core, playerId, params.defId, context);
    if (restrictionError) {
        return { valid: false, error: restrictionError };
    }

    const def = getCardDef(params.defId) as ActionCardDef | FusionCardDef | undefined;
    if (!def) return { valid: false, error: '卡牌定义不存在' };

    const subtype = (def as any).type === 'fusion'
        ? (def as FusionCardDef).actionSubtype
        : (def as ActionCardDef).subtype;
    const hasRegularOnPlayEffect = def.type === 'fusion'
        ? (def.actionAbilityTags ?? []).includes('onPlay')
        : (def.abilityTags ?? []).includes('onPlay');
    if (subtype === 'special' && !hasRegularOnPlayEffect) {
        const cardTiming = getActionLikeResponseWindowTiming(def);
        if (cardTiming === 'beforeScoring') {
            return { valid: false, error: '该特殊行动卡只能在基地计分前的响应窗口中打出' };
        }
        if (cardTiming === 'afterScoring') {
            return { valid: false, error: '该特殊行动卡只能在基地计分后的响应窗口中打出' };
        }
        return { valid: false, error: '该特殊行动卡不能作为普通行动主动打出' };
    }

    const targetBaseIndex = params.targetBaseIndex;
    if (actionLikeNeedsPlayMinion(def)) {
        if (!params.targetMinionUid) {
            return { valid: false, error: '该行动卡需要选择目标随从' };
        }
        if (typeof targetBaseIndex !== 'number' || !Number.isInteger(targetBaseIndex)) {
            return { valid: false, error: '该行动卡需要选择目标基地' };
        }
        const targetMinion = core.bases[targetBaseIndex]?.minions.find(minion => minion.uid === params.targetMinionUid);
        if (!targetMinion) {
            return { valid: false, error: '基地上没有该随从' };
        }
        const controllerConstraint = actionLikePlayTargetMinionController(def);
        if (controllerConstraint === 'self' && targetMinion.controller !== playerId) {
            return { valid: false, error: '该行动卡需要选择你的随从' };
        }
        if (controllerConstraint === 'opponent' && targetMinion.controller === playerId) {
            return { valid: false, error: '该行动卡需要选择其他玩家的随从' };
        }
        if (actionLikeExcludedPlayTargetMinionDefIds(def).some(defId => matchesDefId(targetMinion.defId, defId))) {
            return { valid: false, error: '该行动卡不能选择此随从' };
        }
        if (def.type === 'action' && def.playTargetMinionRequiresOwnAction
            && !targetMinion.attachedActions.some(action => getActionControllerId(action) === playerId)) {
            return { valid: false, error: '目标随从上必须有你控制的行动' };
        }
        const targetProtection = validateActionMinionTargetProtection(
            core,
            playerId,
            params.defId,
            targetBaseIndex,
            targetMinion,
        );
        if (!targetProtection.valid) return targetProtection;
        if (getActionMinionTargetRule(params.defId) === 'extramorphs_head_grabber' && getEffectivePower(core, targetMinion, targetBaseIndex) > 3) {
            return { valid: false, error: '抱头虫只能打到当前力量≤3的佣兵' };
        }
        if (getActionMinionTargetRule(params.defId) === 'mega_troopers_mega_attack') {
            const targetValidation = validateMegaAttackTarget(core, playerId, targetBaseIndex, params.targetMinionUid);
            if (!targetValidation.valid) return targetValidation;
        }
    }

    if (actionLikeNeedsPlayBase(def)) {
        if (typeof targetBaseIndex !== 'number' || !Number.isInteger(targetBaseIndex)) {
            return { valid: false, error: '该行动卡需要选择目标基地' };
        }
        if (targetBaseIndex < 0 || targetBaseIndex >= core.bases.length) {
            return { valid: false, error: '无效的基地索引' };
        }
    }

    if (subtype === 'ongoing') {
        if (typeof targetBaseIndex !== 'number' || !Number.isInteger(targetBaseIndex)) {
            return { valid: false, error: '持续行动卡需要选择目标基地' };
        }
        if (targetBaseIndex < 0 || targetBaseIndex >= core.bases.length) {
            return { valid: false, error: '无效的基地索引' };
        }

        const ongoingTarget = (def as any).type === 'fusion'
            ? ((def as FusionCardDef).actionOngoingTarget ?? 'base')
            : (((def as ActionCardDef).ongoingTarget ?? 'base'));
        if (ongoingTarget === 'minion') {
            if (!params.targetMinionUid) {
                return { valid: false, error: '该持续行动卡需要选择目标随从' };
            }
            const targetMinion = core.bases[targetBaseIndex].minions.find(
                minion => minion.uid === params.targetMinionUid,
            );
            if (!targetMinion) {
                return { valid: false, error: '基地上没有该随从' };
            }
            const controllerConstraint = actionLikePlayTargetMinionController(def);
            if (controllerConstraint === 'self' && targetMinion.controller !== playerId) {
                return { valid: false, error: '该行动卡需要选择你的随从' };
            }
            if (controllerConstraint === 'opponent' && targetMinion.controller === playerId) {
                return { valid: false, error: '该行动卡需要选择其他玩家的随从' };
            }
            if (actionLikeExcludedPlayTargetMinionDefIds(def).some(defId => matchesDefId(targetMinion.defId, defId))) {
                return { valid: false, error: '该行动卡不能选择此随从' };
            }
            const targetProtection = validateActionMinionTargetProtection(
                core,
                playerId,
                params.defId,
                targetBaseIndex,
                targetMinion,
            );
            if (!targetProtection.valid) return targetProtection;
            if (getActionMinionTargetRule(params.defId) === 'extramorphs_head_grabber' && getEffectivePower(core, targetMinion, targetBaseIndex) > 3) {
                return { valid: false, error: '抱头虫只能打到当前力量≤3的佣兵' };
            }
        } else if (params.targetMinionUid !== undefined) {
            return { valid: false, error: '该持续行动卡不需要选择随从目标' };
        }

        const playConstraint = (def as any).type === 'fusion'
            ? (def as FusionCardDef).actionPlayConstraint
            : (def as ActionCardDef).playConstraint;
        if (playConstraint) {
            const constraintError = checkPlayConstraint(
                playConstraint,
                core,
                targetBaseIndex,
                playerId,
                params.effectiveHandSize,
            );
            if (constraintError) {
                return { valid: false, error: constraintError };
            }
        }
    }

    if (typeof targetBaseIndex === 'number') {
        const ongoingTarget = 'ongoingTarget' in def ? def.ongoingTarget ?? 'base' : 'base';
        if (ongoingTarget === 'base' && isOperationRestricted(core, targetBaseIndex, playerId, 'play_action')) {
            return { valid: false, error: '该基地禁止打出行动卡' };
        }
    }

    return { valid: true };
}

export type ActionPlayTargetMode = 'none' | 'base' | 'minion';

export interface LegalActionPlayTargets {
    mode: ActionPlayTargetMode;
    baseIndices: number[];
    minionUids: string[];
    firstError: string | null;
}

export function getActionPlayTargetMode(def: ActionCardDef | FusionCardDef): ActionPlayTargetMode {
    const subtype = (def as any).type === 'fusion'
        ? (def as FusionCardDef).actionSubtype
        : (def as ActionCardDef).subtype;

    if (subtype === 'ongoing') {
        const ongoingTarget = (def as any).type === 'fusion'
            ? ((def as FusionCardDef).actionOngoingTarget ?? 'base')
            : ((def as ActionCardDef).ongoingTarget ?? 'base');
        return ongoingTarget === 'minion' ? 'minion' : 'base';
    }

    if (actionLikeNeedsPlayMinion(def)) return 'minion';
    if (actionLikeNeedsPlayBase(def)) return 'base';
    return 'none';
}

export function collectLegalActionPlayTargets(
    core: SmashUpCore,
    playerId: string,
    params: {
        defId: string;
        effectiveHandSize?: number;
    },
): LegalActionPlayTargets {
    const def = getCardDef(params.defId) as ActionCardDef | FusionCardDef | undefined;
    if (!def) {
        return { mode: 'none', baseIndices: [], minionUids: [], firstError: '卡牌定义不存在' };
    }

    const mode = getActionPlayTargetMode(def);
    const baseIndices: number[] = [];
    const minionUids: string[] = [];
    let firstError: string | null = null;

    if (mode === 'none') {
        const validation = validateActionPlaySemantics(core, playerId, params);
        return {
            mode,
            baseIndices,
            minionUids,
            firstError: validation.valid ? null : validation.error ?? null,
        };
    }

    if (mode === 'base') {
        for (let baseIndex = 0; baseIndex < core.bases.length; baseIndex += 1) {
            const validation = validateActionPlaySemantics(core, playerId, {
                ...params,
                targetBaseIndex: baseIndex,
            });
            if (validation.valid) {
                baseIndices.push(baseIndex);
            } else if (!firstError && validation.error) {
                firstError = validation.error;
            }
        }
        return { mode, baseIndices, minionUids, firstError };
    }

    for (let baseIndex = 0; baseIndex < core.bases.length; baseIndex += 1) {
        let hasLegalMinionOnBase = false;
        for (const minion of core.bases[baseIndex].minions) {
            const validation = validateActionPlaySemantics(core, playerId, {
                ...params,
                targetBaseIndex: baseIndex,
                targetMinionUid: minion.uid,
            });
            if (validation.valid) {
                hasLegalMinionOnBase = true;
                minionUids.push(minion.uid);
            } else if (!firstError && validation.error) {
                firstError = validation.error;
            }
        }
        if (hasLegalMinionOnBase) {
            baseIndices.push(baseIndex);
        }
    }

    return { mode, baseIndices, minionUids, firstError };
}

export function checkPlayConstraint(
    constraint: PlayConstraint,
    core: SmashUpCore,
    baseIndex: number,
    playerId: string,
    effectiveHandSize?: number,
): string | null {
    if (constraint === 'requireOwnMinion') {
        const hasOwnMinion = core.bases[baseIndex].minions.some(minion => minion.controller === playerId);
        if (!hasOwnMinion) return '目标基地上必须有你的随从';
        return null;
    }

    if (constraint === 'requireNoCharacters') {
        const hasCharacters = core.bases[baseIndex].minions.length > 0;
        if (hasCharacters) return '目标基地上不能有任何角色';
        return null;
    }

    if (constraint === 'onlyCardInHand') {
        const handSize = effectiveHandSize ?? (core.players[playerId]?.hand.length ?? 0);
        if (handSize !== 1) return '只能在本卡是你的唯一手牌时打出';
        return null;
    }

    if (constraint === 'requireNoOwnActionsOnBase') {
        const hasOwnAction = core.bases[baseIndex].ongoingActions.some(action => action.ownerId === playerId);
        if (hasOwnAction) return '只能打到你没有行动牌的基地';
        return null;
    }

    if (typeof constraint === 'object' && constraint.type === 'requireOwnPower') {
        const base = core.bases[baseIndex];
        const myPower = getPlayerEffectivePowerOnBase(core, base, baseIndex, playerId);
        if (myPower < constraint.minPower) {
            return `只能打到你至少拥有 ${constraint.minPower} 点力量的基地`;
        }
        return null;
    }

    return null;
}
