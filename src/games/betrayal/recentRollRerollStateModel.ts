import {
    canDeferOrdinaryAttackDamageToDefender,
    isPendingDamageAllocationForAttackRoll,
    resolveAttackRerollOutcome,
} from './attackRules';
import {
    appendActivity,
    cloneMonster,
    cloneScenarioRuntimeStatus,
    syncCurrentExplorerProjection,
} from './coreStateModel';
import {
    applyAttackDamage,
    applyStrangeAmuletPhysicalDamageBonus,
    createPendingDamageAllocation,
    createRecentRollRerollMentalDamageAllocation,
    setExplorerTraitsToDeathsDoor,
} from './damageResolutionModel';
import {
    addFeverishMonsterForPlayer,
    buryDustDeadTraitorPossessions,
    releaseJackSpiritForDeadTraitor,
} from './deathStateReadModel';
import {
    applyEventEffect,
    revertEventEffect,
} from './eventEffectResolutionModel';
import { applyDustSicknessSwap } from './dustHauntRules';
import { resolveJackExorcismCirclePlacement } from './crimsonJackHauntStateModel';
import { resolveEventBranch } from './eventRollModel';
import { findExplorerByPlayerId, getAllExplorers } from './explorerReadModel';
import {
    cloneDustRuntimeState,
    cloneHelpingHandsRuntimeState,
    cloneMagicCameraRuntimeState,
    cloneUponReflectionRuntimeState,
    removeMagicCameraFromExplorer,
} from './hauntRuntimeSetupModel';
import { resolveHumanAcknowledgementPlayerIds } from './acknowledgementReadModel';
import { cloneMonsterTurnRuntimeState } from './monsterActionReadModel';
import { removeBloodFromStoneStoneCherubs } from './monsterReadModel';
import { isCrimsonJackHaunt, isDustHaunt, isHelpingHandsHaunt } from './hauntScenarioReadModel';
import { resolveHelpingHandsStealableCards } from './hauntAttackRewardReadModel';
import { createUponReflectionEndgameResult } from './hauntVictoryModel';
import { createMummyEndgameResult } from './mummyHauntRules';
import { applyBetrayalMonsterDamageOutcome, resolveBetrayalMonsterDamageOutcome } from './monsterReadModel';
import { cloneHauntTraitorResolution } from './hauntTraitorResolutionModel';
import { createDustSurvivorVictoryResult, resolveBloodFromStoneHeroVictoryResult, resolveDustTraitorVictoryResult, resolveMagicCameraHeroVictoryResult } from './hauntVictoryModel';
import {
    BETRAYAL_TRAIT_LABEL as TRAIT_LABEL,
    cloneUseEffect,
    eventEffectNeedsPendingEventChoice,
    formatEffectLabel,
    isWarningEventEffect,
    type UseEffectProfile,
} from './possessionEffects';
import { resolveRecommendedAction } from './recommendedActionReadModel';
import { resolveRecentRollTotal } from './recentRollPresentation';
import { applyBetrayalMysticElevatorRecentRollRerollState } from './roomEnterEffectModel';
import {
    applyGeneralDamage,
    cloneTraitTracks,
    moveExplorerTraitSteps,
    setExplorerTraitsFromValues,
} from './traitTrackModel';
import type {
    BetrayalCore,
    BetrayalDiscoverySummary,
    BetrayalEndgameResult,
    BetrayalExplorerSummary,
    BetrayalPendingDamageAllocationState,
    BetrayalRecentRollState,
} from './game';
import type { BetrayalEvent } from './events';

type RabbitFootUsedEvent = Extract<BetrayalEvent, { type: 'RABBIT_FOOT_USED' }>;

export interface BetrayalRecentRollRerollStateResolution {
    core: BetrayalCore;
    scenarioCompletedResult?: BetrayalEndgameResult;
}

function resetExplorerTraits(explorer: BetrayalExplorerSummary, traits: BetrayalExplorerSummary['traits']): void {
    setExplorerTraitsFromValues(explorer, traits);
}

function applyDeathPreventionRerollOutcome(
    core: BetrayalCore,
    explorer: BetrayalExplorerSummary,
    recentRoll: BetrayalRecentRollState,
    nextRoll: BetrayalRecentRollState,
    nextTotal: number,
): void {
    const deathPrevention = recentRoll.deathPrevention;
    if (!deathPrevention) {
        return;
    }
    core.scenarioRuntime = cloneScenarioRuntimeStatus(deathPrevention.scenarioRuntimeBeforeDefeat);
    core.monsters = deathPrevention.monstersBeforeDefeat.map(cloneMonster);
    if (deathPrevention.traitTracksBeforeDamage) {
        explorer.traitTracks = cloneTraitTracks(deathPrevention.traitTracksBeforeDamage);
        explorer.traits = { ...deathPrevention.traitsBeforeDamage };
    } else {
        resetExplorerTraits(explorer, deathPrevention.traitsBeforeDamage);
    }
    if (deathPrevention.damageTraits?.length) {
        const applied = applyGeneralDamage(explorer, deathPrevention.damageAmount, deathPrevention.damageTraits, { allowSkull: true });
        if (deathPrevention.damageKind === 'physical' && applied > 0) {
            applyStrangeAmuletPhysicalDamageBonus(explorer);
        }
    } else if (deathPrevention.damageKind === 'general') {
        throw new Error('General death-prevention damage is missing its assigned traits');
    } else {
        applyAttackDamage(explorer, deathPrevention.damageAmount, deathPrevention.damageKind);
    }
    if (nextTotal >= deathPrevention.minTotal) {
        core.scenarioRuntime.deadExplorerPlayerIds = core.scenarioRuntime.deadExplorerPlayerIds.filter((playerId) => playerId !== explorer.playerId);
        setExplorerTraitsToDeathsDoor(explorer);
        nextRoll.latestLabel = '阻止死亡';
    } else {
        core.scenarioRuntime.deadExplorerPlayerIds = Array.from(new Set([
            ...core.scenarioRuntime.deadExplorerPlayerIds,
            explorer.playerId,
        ]));
        if (isDustHaunt(core) && core.scenarioRuntime.dust?.permanentTraitorPlayerIds.includes(explorer.playerId)) {
            addFeverishMonsterForPlayer(core, explorer.playerId);
            buryDustDeadTraitorPossessions(core, explorer.playerId, { deferForRabbitFoot: false });
        } else if (isCrimsonJackHaunt(core) && core.scenarioRuntime.traitorPlayerId === explorer.playerId) {
            releaseJackSpiritForDeadTraitor(
                core,
                explorer.playerId,
                explorer.roomId,
                deathPrevention.releasedJackSpiritRoomId,
            );
        }
        nextRoll.latestLabel = '正常死亡';
    }
    nextRoll.deathPrevention = {
        ...deathPrevention,
        damageTraits: deathPrevention.damageTraits ? [...deathPrevention.damageTraits] : undefined,
        traitsBeforeDamage: { ...deathPrevention.traitsBeforeDamage },
        traitTracksBeforeDamage: deathPrevention.traitTracksBeforeDamage
            ? cloneTraitTracks(deathPrevention.traitTracksBeforeDamage) : undefined,
        scenarioRuntimeBeforeDefeat: cloneScenarioRuntimeStatus(deathPrevention.scenarioRuntimeBeforeDefeat),
        monstersBeforeDefeat: deathPrevention.monstersBeforeDefeat.map(cloneMonster),
    };
}

function createNextRecentRollAfterReroll(core: BetrayalCore, event: RabbitFootUsedEvent): {
    recentRoll: BetrayalRecentRollState;
    nextRoll: BetrayalRecentRollState;
    nextTotal: number;
} | null {
    const recentRoll = core.recentRoll;
    if (!recentRoll) {
        return null;
    }
    const dice = [...recentRoll.dice];
    const dieIndices = event.payload.dieIndices ?? [event.payload.dieIndex];
    const newPips = event.payload.newPips ?? [event.payload.newPip];
    dieIndices.forEach((dieIndex, valueIndex) => {
        if (dieIndex >= 0 && dieIndex < dice.length) {
            dice[dieIndex] = newPips[valueIndex] ?? dice[dieIndex] ?? 0;
        }
    });
    const nextRoll: BetrayalRecentRollState = {
        ...recentRoll,
        dice,
        consumedRabbitFootCardIds: [...recentRoll.consumedRabbitFootCardIds, event.payload.cardId],
        lastRabbitFootRerollDieIndex: dieIndices.length === 1 ? dieIndices[0] : undefined,
        lastRabbitFootRerollPreviousDice: [...recentRoll.dice],
    };
    return {
        recentRoll,
        nextRoll,
        nextTotal: resolveRecentRollTotal(nextRoll),
    };
}

function createFinalizeRecentRollRerollCore(
    core: BetrayalCore,
    event: RabbitFootUsedEvent,
    tone: BetrayalDiscoverySummary['tone'] = 'accent',
    options: { appendLog?: boolean } = {},
): BetrayalCore {
    const appendLog = options.appendLog ?? true;
    const rerollDamageAllocation = core.pendingDamageAllocation
        ?? createRecentRollRerollMentalDamageAllocation(
            core,
            event.payload.playerId,
            event.payload.cardId,
            event.payload.mentalDamageAfterReroll,
            event.timestamp,
        );
    if (rerollDamageAllocation) {
        core.pendingDamageAllocation = rerollDamageAllocation;
        core.activePlayerId = rerollDamageAllocation.playerId;
    }
    const synced = syncCurrentExplorerProjection(core);
    if (rerollDamageAllocation) {
        return {
            ...synced,
            pendingDamageAllocation: rerollDamageAllocation,
            activePlayerId: rerollDamageAllocation.playerId,
            recommendedAction: 'endTurn',
            activityLog: appendLog
                ? appendActivity(synced, event.payload.logText, 'warning')
                : synced.activityLog,
        };
    }
    return {
        ...synced,
        recommendedAction: resolveRecommendedAction(synced),
        activityLog: appendLog
            ? appendActivity(synced, event.payload.logText, tone)
            : synced.activityLog,
    };
}

function refreshLatestEventDiscoveryAfterReroll(
    core: BetrayalCore,
    recentRoll: BetrayalRecentRollState,
    nextRoll: BetrayalRecentRollState,
    nextTotal: number,
    nextLabel: string,
    effect: NonNullable<BetrayalRecentRollState['branchThresholds']>[number]['effect'],
): void {
    if (!core.latestDiscovery || core.latestDiscovery.title !== nextRoll.sourceTitle) {
        return;
    }
    const effectLabel = formatEffectLabel(effect);
    const rerollLabel = recentRoll.rollLabel
        ?? (recentRoll.kind === 'eventTraitCheck' && recentRoll.trait
            ? `${TRAIT_LABEL[recentRoll.trait]}检定`
            : '投骰');
    core.latestDiscovery = {
        ...core.latestDiscovery,
        detail: `${rerollLabel} ${nextTotal}：${nextLabel}；${effectLabel}`,
        tone: isWarningEventEffect(effect) ? 'warning' : 'accent',
    };
}

function applyEventRecentRollRerollState(
    core: BetrayalCore,
    event: RabbitFootUsedEvent,
    recentRoll: BetrayalRecentRollState,
    nextRoll: BetrayalRecentRollState,
    nextTotal: number,
): BetrayalCore {
    if (recentRoll.kind === 'eventTraitCheck' && !recentRoll.trait) {
        return core;
    }
    if (!recentRoll.branchThresholds) {
        core.recentRoll = nextRoll;
        if (core.pendingEventRollResolution?.rollId === recentRoll.id) {
            core.pendingEventRollResolution = null;
        }
        core.usedCardIdsThisTurn = [...core.usedCardIdsThisTurn, event.payload.cardId];
        return createFinalizeRecentRollRerollCore(core, event);
    }
    const nextBranch = resolveEventBranch(recentRoll.branchThresholds, nextTotal);
    const nextEffect = event.payload.eventRerollEffect ?? nextBranch.effect;
    if (core.pendingEventRollResolution?.rollId === recentRoll.id) {
        const pendingEventRoll = core.pendingEventRollResolution;
        const continuingChoice = pendingEventRoll.nextPendingEventChoice;
        const allTraitSourceEffect = continuingChoice?.effect.mode === 'allTraitChecks'
            ? continuingChoice.effect
            : continuingChoice?.allTraitCheckProgress?.sourceEffect?.mode === 'allTraitChecks'
                ? continuingChoice.allTraitCheckProgress.sourceEffect
                : pendingEventRoll.effect.mode === 'allTraitChecks'
                    ? pendingEventRoll.effect
                    : null;
        const existingAllTraitResults = continuingChoice?.allTraitCheckProgress?.results
            ?? (pendingEventRoll.effect.mode === 'allTraitChecks' ? pendingEventRoll.effect.results : undefined);
        if (allTraitSourceEffect && existingAllTraitResults?.length) {
            const results = existingAllTraitResults.map((result) => result.trait === recentRoll.trait
                ? { ...result, total: nextTotal, dice: [...nextRoll.dice], passed: nextTotal >= allTraitSourceEffect.passMin }
                : result);
            const rerolledResult = results.find((result) => result.trait === recentRoll.trait);
            nextRoll.latestLabel = nextBranch.label;
            core.recentRoll = nextRoll;
            if (core.recentAllTraitCheck?.sourceTitle === recentRoll.sourceTitle) {
                core.recentAllTraitCheck = { ...core.recentAllTraitCheck, results };
            }
            if (continuingChoice?.effect.mode === 'allTraitChecks') {
                core.pendingEventRollResolution = {
                    ...pendingEventRoll,
                    acknowledgedPlayerIds: [],
                    nextPendingEventChoice: {
                        ...continuingChoice,
                        allTraitCheckProgress: {
                            results,
                            sourceEffect: cloneUseEffect(allTraitSourceEffect) as Extract<UseEffectProfile, { mode: 'allTraitChecks' }>,
                        },
                    },
                    requiresPlayerAdvance: true,
                    requiresAcknowledgement: false,
                };
                refreshLatestEventDiscoveryAfterReroll(core, recentRoll, nextRoll, nextTotal, nextBranch.label, nextEffect);
            } else {
                const allPassed = results.every((result) => result.passed);
                const finalEffect = {
                    ...cloneUseEffect(allTraitSourceEffect),
                    results,
                } as Extract<UseEffectProfile, { mode: 'allTraitChecks' }>;
                const nextPendingEventChoice = allPassed && eventEffectNeedsPendingEventChoice(finalEffect.allPassEffect)
                    ? {
                        id: `${pendingEventRoll.rollId}-reward-${event.timestamp}`,
                        playerId: pendingEventRoll.playerId,
                        sourceTitle: pendingEventRoll.sourceTitle,
                        eventDescription: recentRoll.eventDescription,
                        effect: cloneUseEffect(finalEffect.allPassEffect),
                        allTraitCheckProgress: {
                            results,
                            sourceEffect: cloneUseEffect(allTraitSourceEffect) as Extract<UseEffectProfile, { mode: 'allTraitChecks' }>,
                        },
                    }
                    : undefined;
                core.pendingEventRollResolution = {
                    ...pendingEventRoll,
                    requiredPlayerIds: resolveHumanAcknowledgementPlayerIds(core, pendingEventRoll.playerId),
                    acknowledgedPlayerIds: [],
                    effect: nextPendingEventChoice ? cloneUseEffect(nextPendingEventChoice.effect) : finalEffect,
                    nextPendingEventChoice,
                    deathPrevention: undefined,
                    requiresPlayerAdvance: Boolean(nextPendingEventChoice),
                    requiresAcknowledgement: false,
                };
                if (nextPendingEventChoice) {
                    core.pendingCardResolutionQueue = [];
                }
                if (core.latestDiscovery && core.latestDiscovery.title === nextRoll.sourceTitle && rerolledResult) {
                    const effectLabel = rerolledResult.passed ? '通过' : `失败（属性 -${finalEffect.failAmount}）`;
                    const rerollTraitLabel = recentRoll.trait ? `${TRAIT_LABEL[recentRoll.trait]}检定` : '投骰';
                    core.latestDiscovery = {
                        ...core.latestDiscovery,
                        summary: allPassed ? '四项属性检定完成，选择奖励属性' : '四项属性检定完成',
                        detail: `${rerollTraitLabel} ${nextTotal}：${effectLabel}`,
                        tone: rerolledResult.passed ? 'accent' : 'warning',
                        resolutionSteps: nextPendingEventChoice
                            ? undefined
                            : [{
                                id: `event-effect-${nextRoll.sourceTitle}`,
                                kind: 'event-effect',
                                text: `事件效果：${rerollTraitLabel} ${nextTotal}：${effectLabel}`,
                                deckKind: 'event',
                            }],
                    };
                }
            }
            core.usedCardIdsThisTurn = [...core.usedCardIdsThisTurn, event.payload.cardId];
            return createFinalizeRecentRollRerollCore(core, event);
        }
        const nextPendingEventChoice = eventEffectNeedsPendingEventChoice(nextEffect)
            ? {
                id: `${pendingEventRoll.rollId}-reroll-${event.timestamp}`,
                playerId: pendingEventRoll.playerId,
                sourceTitle: pendingEventRoll.sourceTitle,
                effect: cloneUseEffect(nextEffect),
            }
            : undefined;
        nextRoll.latestLabel = nextBranch.label;
        core.recentRoll = nextRoll;
        core.pendingEventRollResolution = {
            ...pendingEventRoll,
            requiredPlayerIds: resolveHumanAcknowledgementPlayerIds(core, pendingEventRoll.playerId),
            acknowledgedPlayerIds: [],
            effect: cloneUseEffect(nextEffect),
            nextPendingEventChoice,
            requiresAcknowledgement: Boolean(
                nextPendingEventChoice
                || event.payload.eventRerollHaunt?.hauntRevealResolution
                || event.payload.eventRerollHaunt?.hauntTraitorResolution
                || event.payload.eventRerollHaunt?.dustSetup
                || event.payload.eventRerollHaunt?.magicCameraSetup
                || event.payload.eventRerollHaunt?.helpingHandsSetup
                || event.payload.eventRerollHaunt?.uponReflectionSetup
            ),
            deathPrevention: event.payload.eventRerollDeathPrevention
                ? {
                    ...event.payload.eventRerollDeathPrevention,
                    dice: [...event.payload.eventRerollDeathPrevention.dice],
                    damageTraits: [...event.payload.eventRerollDeathPrevention.damageTraits],
                    traitsBeforeDamage: { ...event.payload.eventRerollDeathPrevention.traitsBeforeDamage },
                }
                : undefined,
            ...(event.payload.eventRerollHaunt
                ? {
                    hauntTriggered: event.payload.eventRerollHaunt.hauntTriggered,
                    hauntCardNumber: event.payload.eventRerollHaunt.hauntCardNumber,
                    hauntTriggerLabel: event.payload.eventRerollHaunt.hauntTriggerLabel,
                    hauntTraitorPlayerId: event.payload.eventRerollHaunt.hauntTraitorPlayerId,
                    hauntRevealResolution: event.payload.eventRerollHaunt.hauntRevealResolution
                        ? { ...event.payload.eventRerollHaunt.hauntRevealResolution }
                        : undefined,
                    hauntTraitorResolution: event.payload.eventRerollHaunt.hauntTraitorResolution
                        ? cloneHauntTraitorResolution(event.payload.eventRerollHaunt.hauntTraitorResolution) ?? undefined
                        : undefined,
                    dustSetup: event.payload.eventRerollHaunt.dustSetup
                        ? cloneDustRuntimeState(event.payload.eventRerollHaunt.dustSetup)
                        : undefined,
                    magicCameraSetup: event.payload.eventRerollHaunt.magicCameraSetup
                        ? cloneMagicCameraRuntimeState(event.payload.eventRerollHaunt.magicCameraSetup)
                        : undefined,
                    helpingHandsSetup: event.payload.eventRerollHaunt.helpingHandsSetup
                        ? cloneHelpingHandsRuntimeState(event.payload.eventRerollHaunt.helpingHandsSetup)
                        : undefined,
                    uponReflectionSetup: event.payload.eventRerollHaunt.uponReflectionSetup
                        ? cloneUponReflectionRuntimeState(event.payload.eventRerollHaunt.uponReflectionSetup)
                        : undefined,
                }
                : {}),
        };
        core.usedCardIdsThisTurn = [...core.usedCardIdsThisTurn, event.payload.cardId];
        refreshLatestEventDiscoveryAfterReroll(core, recentRoll, nextRoll, nextTotal, nextBranch.label, nextEffect);
        return createFinalizeRecentRollRerollCore(core, event);
    }
    if (core.pendingEventChoice?.sourceTitle === recentRoll.sourceTitle && !recentRoll.eventEffectSnapshot) {
        nextRoll.latestLabel = nextBranch.label;
        nextRoll.eventEffectSnapshot = undefined;
        core.recentRoll = nextRoll;
        core.pendingEventChoice = {
            ...core.pendingEventChoice,
            effect: cloneUseEffect(nextEffect),
        };
        core.usedCardIdsThisTurn = [...core.usedCardIdsThisTurn, event.payload.cardId];
        refreshLatestEventDiscoveryAfterReroll(core, recentRoll, nextRoll, nextTotal, nextBranch.label, nextEffect);
        return createFinalizeRecentRollRerollCore(core, event);
    }
    const previousEffect = recentRoll.branchThresholds.find((branch) => branch.label === recentRoll.latestLabel)?.effect;
    if (previousEffect) {
        revertEventEffect(core, previousEffect, recentRoll.eventEffectSnapshot);
    }
    const nextSnapshot = applyEventEffect(core, nextEffect);
    nextRoll.latestLabel = nextBranch.label;
    nextRoll.eventEffectSnapshot = nextSnapshot;
    core.recentRoll = nextRoll;
    core.usedCardIdsThisTurn = [...core.usedCardIdsThisTurn, event.payload.cardId];
    refreshLatestEventDiscoveryAfterReroll(core, recentRoll, nextRoll, nextTotal, nextBranch.label, nextBranch.effect);
    return createFinalizeRecentRollRerollCore(core, event);
}

function applyAttackRecentRollRerollState(
    core: BetrayalCore,
    event: RabbitFootUsedEvent,
    recentRoll: BetrayalRecentRollState,
    nextRoll: BetrayalRecentRollState,
    nextTotal: number,
): BetrayalCore {
    const attack = recentRoll.attack;
    if (!attack) {
        return core;
    }
    if (core.pendingDamageAllocation && !isPendingDamageAllocationForAttackRoll(core)) {
        return core;
    }
    const attacker = findExplorerByPlayerId(core, recentRoll.playerId);
    const defender = attack.defenderPlayerId
        ? findExplorerByPlayerId(core, attack.defenderPlayerId)
        : null;
    if (!attacker) {
        return core;
    }
    const helpingHandsHeroAttack = isHelpingHandsHaunt(core) && attack.target === 'hero';
    // 旧奖励窗口已保证伤害尚未落下；其余旧对局缺少结算方式标记。
    const oldHelpingHandsReward = core.scenarioRuntime.helpingHands?.pendingAttackReward;
    const helpingHandsDamageDeferred = helpingHandsHeroAttack && (
        attack.damageDeferred === true || Boolean(oldHelpingHandsReward
            && oldHelpingHandsReward.attackerPlayerId === recentRoll.playerId
            && oldHelpingHandsReward.defenderPlayerId === attack.defenderPlayerId)
    );
    if (!helpingHandsDamageDeferred) {
        resetExplorerTraits(attacker, attack.attackerTraitsBeforeDamage);
    }
    if (!helpingHandsDamageDeferred && defender && attack.defenderTraitsBeforeDamage) {
        resetExplorerTraits(defender, attack.defenderTraitsBeforeDamage);
    }
    const rerollOutcome = resolveAttackRerollOutcome(nextTotal, attack);
    const helpingHandsReward = core.scenarioRuntime.helpingHands?.pendingAttackReward;
    const rerollsHelpingHandsReward = Boolean(helpingHandsHeroAttack && defender
        && (attack.weaponAttackTrait ?? 'might') === 'might'
        && resolveHelpingHandsStealableCards(core, defender.playerId).length > 0);
    if (rerollsHelpingHandsReward && defender && core.scenarioRuntime.helpingHands) {
        core.scenarioRuntime.helpingHands.pendingAttackReward = rerollOutcome.damageToDefender
            ? {
                id: helpingHandsReward?.id ?? `${attacker.playerId}-${defender.playerId}-helping-hands-reward-${event.timestamp}`,
                attackerPlayerId: attacker.playerId,
                defenderPlayerId: defender.playerId,
                damageToDefender: rerollOutcome.damageToDefender,
                damageKind: attack.damageKind,
                attackerRoll: nextTotal,
                defenderRoll: attack.defenderRoll,
                defenderTraitsBeforeDamage: { ...attack.defenderTraitsBeforeDamage! },
            }
            : undefined;
    }
    let pendingAttackDamageAllocation: BetrayalPendingDamageAllocationState | null = null;
    if (rerollOutcome.damageToAttacker) {
        if (helpingHandsHeroAttack) {
            pendingAttackDamageAllocation = createPendingDamageAllocation({
                id: `haunt-attack-reroll-damage-${attacker.playerId}-${event.timestamp}`,
                explorer: attacker,
                sourceTitle: '攻击',
                damageKind: attack.damageKind,
                amount: rerollOutcome.damageToAttacker,
                allowSkull: true,
            });
        } else {
            applyAttackDamage(attacker, rerollOutcome.damageToAttacker, attack.damageKind);
        }
    }
    if (defender && rerollOutcome.damageToDefender && !rerollsHelpingHandsReward) {
        if (canDeferOrdinaryAttackDamageToDefender(core, attack.target)) {
            pendingAttackDamageAllocation = createPendingDamageAllocation({
                id: `haunt-attack-reroll-damage-${defender.playerId}-${event.timestamp}`,
                explorer: defender,
                sourceTitle: '攻击',
                damageKind: attack.damageKind,
                amount: rerollOutcome.damageToDefender,
                allowSkull: true,
            });
        }
        if (!pendingAttackDamageAllocation) {
            applyAttackDamage(defender, rerollOutcome.damageToDefender, attack.damageKind);
        }
    }
    nextRoll.latestLabel = rerollOutcome.latestLabel;
    if (rerollsHelpingHandsReward && rerollOutcome.damageToDefender) {
        nextRoll.latestLabel = `可偷牌或造成 ${rerollOutcome.damageToDefender} 点伤害`;
    }
    nextRoll.attack = {
        ...attack,
        previousDamageToAttacker: rerollOutcome.damageToAttacker ?? 0,
        previousDamageToDefender: rerollOutcome.damageToDefender ?? 0,
        attackerTraitsBeforeDamage: { ...attack.attackerTraitsBeforeDamage },
        defenderTraitsBeforeDamage: attack.defenderTraitsBeforeDamage
            ? { ...attack.defenderTraitsBeforeDamage }
            : undefined,
    };
    core.recentRoll = nextRoll;
    core.usedCardIdsThisTurn = [...core.usedCardIdsThisTurn, event.payload.cardId];
    core.pendingDamageAllocation = pendingAttackDamageAllocation;
    core.activePlayerId = pendingAttackDamageAllocation?.playerId ?? null;
    if (pendingAttackDamageAllocation) {
        const synced = syncCurrentExplorerProjection(core);
        return {
            ...synced,
            pendingDamageAllocation: pendingAttackDamageAllocation,
            activePlayerId: pendingAttackDamageAllocation.playerId,
            recommendedAction: 'endTurn',
            activityLog: appendActivity(synced, event.payload.logText, 'accent'),
        };
    }
    return createFinalizeRecentRollRerollCore(core, event);
}

function applyRoomEndTurnRecentRollRerollState(
    core: BetrayalCore,
    event: RabbitFootUsedEvent,
    recentRoll: BetrayalRecentRollState,
    nextRoll: BetrayalRecentRollState,
    nextTotal: number,
): BetrayalCore {
    const roomEndTurn = recentRoll.roomEndTurn;
    const explorer = findExplorerByPlayerId(core, recentRoll.playerId);
    if (!roomEndTurn || !explorer) {
        return core;
    }
    explorer.roomId = roomEndTurn.originalRoomId;
    resetExplorerTraits(explorer, roomEndTurn.traitsBeforeEffect);
    if (nextTotal >= 5) {
        nextRoll.latestLabel = '没有坠落';
        nextRoll.roomEndTurn = {
            ...roomEndTurn,
            previousPhysicalDamage: 0,
            previousDestinationRoomId: undefined,
            traitsBeforeEffect: { ...roomEndTurn.traitsBeforeEffect },
        };
    } else {
        explorer.roomId = 'basement-landing';
        nextRoll.latestLabel = '坠落到地下室起始点';
        nextRoll.roomEndTurn = {
            ...roomEndTurn,
            previousPhysicalDamage: roomEndTurn.previousPhysicalDamage,
            previousDestinationRoomId: 'basement-landing',
            traitsBeforeEffect: { ...roomEndTurn.traitsBeforeEffect },
        };
    }
    core.recentRoll = nextRoll;
    core.usedCardIdsThisTurn = [...core.usedCardIdsThisTurn, event.payload.cardId];
    return createFinalizeRecentRollRerollCore(core, event);
}

export function applyBetrayalRecentRollRerollState(
    core: BetrayalCore,
    event: RabbitFootUsedEvent,
): BetrayalRecentRollRerollStateResolution {
    const rerollState = createNextRecentRollAfterReroll(core, event);
    if (!rerollState) {
        return { core };
    }
    const { recentRoll, nextRoll, nextTotal } = rerollState;
    if (recentRoll.kind === 'hauntActionTraitCheck' && recentRoll.sourceTitle === '驱魔'
        && core.scenarioRuntime.pendingJackExorcism) {
        const success = nextTotal >= 7;
        core.scenarioRuntime.pendingJackExorcism = { outcome: success ? 'success' : 'failure', playerId: recentRoll.playerId };
        nextRoll.resultMustBeAcknowledged = true;
        nextRoll.latestLabel = success ? '驱魔成功' : '驱魔失败';
        core.recentRoll = nextRoll;
        core.usedCardIdsThisTurn = [...core.usedCardIdsThisTurn, event.payload.cardId];
        return { core: createFinalizeRecentRollRerollCore(core, event) };
    }
    if (recentRoll.kind === 'hauntActionTraitCheck' && recentRoll.jackStudyBefore) {
        const before = recentRoll.jackStudyBefore;
        const actor = findExplorerByPlayerId(core, recentRoll.playerId);
        if (!actor) return { core };
        const success = nextTotal >= 5;
        core.scenarioRuntime.exorcismCircleRoomIds = success
            ? resolveJackExorcismCirclePlacement(before.roomIds, before.roomId, before.circleFromIndex) : [...before.roomIds];
        const actionDamage = !success ? createPendingDamageAllocation({
            id: `study-exorcism-${actor.playerId}-${event.timestamp}`,
            explorer: actor, sourceTitle: '研究驱魔', damageKind: 'mental', amount: 2, allowSkull: true,
        }) : null;
        const coinDamage = createRecentRollRerollMentalDamageAllocation(core, event.payload.playerId,
            event.payload.cardId, event.payload.mentalDamageAfterReroll, event.timestamp);
        if (coinDamage && actionDamage) coinDamage.nextDamageAllocations = [actionDamage];
        core.pendingDamageAllocation = coinDamage ?? actionDamage;
        core.activePlayerId = core.pendingDamageAllocation?.playerId ?? null;
        nextRoll.jackStudyBefore = { ...before, damageAmount: actionDamage?.amount ?? 0 };
        nextRoll.latestLabel = success ? '放置驱魔法阵' : '研究失败';
        core.recentRoll = nextRoll;
        core.usedCardIdsThisTurn = [...core.usedCardIdsThisTurn, event.payload.cardId];
        return { core: createFinalizeRecentRollRerollCore(core, event) };
    }
    if (recentRoll.kind === 'hauntActionTraitCheck' && recentRoll.peekabooBefore) {
        const before = recentRoll.peekabooBefore;
        const actor = findExplorerByPlayerId(core, recentRoll.playerId);
        if (!actor) return { core };
        core.monsters = before.monsters.map(cloneMonster);
        core.scenarioRuntime.monsterStatusesById = { ...before.monsterStatusesById };
        core.scenarioRuntime.monsterTurn = cloneMonsterTurnRuntimeState(before.monsterTurn);
        core.scenarioRuntime.pendingPeekabooVictory = false;
        const success = nextTotal >= 4;
        const damageDice = event.payload.peekabooRerollDamageDice ?? before.damageDice;
        nextRoll.peekabooBefore = { ...before, damageDice };
        nextRoll.resultMustBeAcknowledged = false;
        nextRoll.latestLabel = success ? '移除石像小天使' : '一般伤害';
        if (success) removeBloodFromStoneStoneCherubs(core, [before.sameRoomMonsterId, before.lineOfSightMonsterId]);
        const actionDamage = !success ? createPendingDamageAllocation({
            id: `blood-from-stone-peekaboo-${actor.playerId}-${event.timestamp}`,
            explorer: actor, sourceTitle: '玩躲猫猫', damageKind: 'general',
            amount: damageDice?.reduce((sum, pip) => sum + pip, 0) ?? 0, allowSkull: true,
        }) : null;
        const coinDamage = createRecentRollRerollMentalDamageAllocation(core, event.payload.playerId,
            event.payload.cardId, event.payload.mentalDamageAfterReroll, event.timestamp);
        if (coinDamage && actionDamage) coinDamage.nextDamageAllocations = [actionDamage];
        core.pendingDamageAllocation = coinDamage ?? actionDamage;
        core.activePlayerId = core.pendingDamageAllocation?.playerId ?? null;
        core.recentRoll = nextRoll;
        core.usedCardIdsThisTurn = [...core.usedCardIdsThisTurn, event.payload.cardId];
        const finalized = createFinalizeRecentRollRerollCore(core, event);
        const scenarioCompletedResult = success ? resolveBloodFromStoneHeroVictoryResult(finalized) : null;
        if (scenarioCompletedResult && finalized.pendingDamageAllocation) {
            finalized.scenarioRuntime.pendingPeekabooVictory = true;
            return { core: finalized };
        }
        return { core: finalized, scenarioCompletedResult: scenarioCompletedResult ?? undefined };
    }
    if (recentRoll.kind === 'hauntActionTraitCheck' && recentRoll.dustActionBefore) {
        const before = recentRoll.dustActionBefore;
        const isSearch = recentRoll.sourceTitle === '寻找解药';
        const success = nextTotal >= (isSearch ? 5 : 13);
        const dust = cloneDustRuntimeState(before.dust);
        if (success && isSearch) dust.researchRoomIds = Array.from(new Set([...dust.researchRoomIds, before.roomId]));
        if (!success && event.payload.dustRerollSwap) applyDustSicknessSwap(dust, event.payload.dustRerollSwap);
        core.scenarioRuntime.dust = dust;
        nextRoll.dustActionBefore = { ...before, swap: event.payload.dustRerollSwap ?? before.swap };
        nextRoll.resultMustBeAcknowledged = false;
        nextRoll.latestLabel = isSearch ? (success ? '放置研究标记' : '交换疾病标记') : (success ? '治愈成功' : '治愈失败');
        core.recentRoll = nextRoll;
        core.usedCardIdsThisTurn = [...core.usedCardIdsThisTurn, event.payload.cardId];
        const finalized = createFinalizeRecentRollRerollCore(core, event);
        const scenarioCompletedResult = success && !isSearch
            ? createDustSurvivorVictoryResult(finalized)
            : resolveDustTraitorVictoryResult(finalized);
        if (scenarioCompletedResult && finalized.pendingDamageAllocation) {
            dust.pendingRerollVictory = scenarioCompletedResult.outcome === 'survivors' ? 'survivors' : 'traitor';
            return { core: finalized };
        }
        return { core: finalized, scenarioCompletedResult: scenarioCompletedResult ?? undefined };
    }
    if (recentRoll.kind === 'hauntActionTraitCheck' && recentRoll.sourceTitle === '了解杰克'
        && recentRoll.jackKnowledgeBefore) {
        const before = recentRoll.jackKnowledgeBefore;
        core.scenarioRuntime.knowledgeOfJackPlayerIds = nextTotal >= 5
            ? Array.from(new Set([...before.playerIds, before.eligiblePlayerId]))
            : [...before.playerIds];
        nextRoll.latestLabel = nextTotal >= 5 ? '获得杰克知识' : '未取得杰克知识';
        core.recentRoll = nextRoll;
        core.usedCardIdsThisTurn = [...core.usedCardIdsThisTurn, event.payload.cardId];
        return { core: createFinalizeRecentRollRerollCore(core, event) };
    }
    if (recentRoll.kind === 'hauntActionTraitCheck' && recentRoll.sourceTitle === '幻影摄影师攻击'
        && recentRoll.phantomDefense && recentRoll.opponentRollTotal !== undefined) {
        const target = findExplorerByPlayerId(core, recentRoll.playerId);
        const camera = core.scenarioRuntime.magicCamera;
        if (!target || !camera) return { core };
        const { monsterId, previousStatus, wasStunned } = recentRoll.phantomDefense;
        const statuses = { ...(core.scenarioRuntime.monsterStatusesById ?? {}) };
        if (previousStatus === undefined) delete statuses[monsterId];
        else statuses[monsterId] = previousStatus;
        core.scenarioRuntime.monsterStatusesById = statuses;
        camera.stunnedPhantomPhotographerIds = camera.stunnedPhantomPhotographerIds.filter((id) => id !== monsterId);
        if (wasStunned) camera.stunnedPhantomPhotographerIds.push(monsterId);
        const damageToMonster = Math.max(0, nextTotal - recentRoll.opponentRollTotal);
        if (damageToMonster > 0) {
            const outcome = resolveBetrayalMonsterDamageOutcome(core, monsterId, { damageAmount: damageToMonster, damageTrait: 'sanity' });
            if (outcome) applyBetrayalMonsterDamageOutcome(core, outcome);
        }
        const damageToHero = Math.max(0, recentRoll.opponentRollTotal - nextTotal);
        core.pendingDamageAllocation = damageToHero ? createPendingDamageAllocation({
            id: `phantom-attack-damage-${target.playerId}-${event.timestamp}`,
            explorer: target, sourceTitle: '幻影摄影师攻击', damageKind: 'mental', amount: damageToHero, allowSkull: true,
        }) : null;
        core.activePlayerId = target.playerId;
        nextRoll.latestLabel = damageToHero ? `精神伤害 ${damageToHero}` : damageToMonster > 0 ? '击晕幻影摄影师' : '未造成伤害';
        core.recentRoll = nextRoll;
        core.usedCardIdsThisTurn = [...core.usedCardIdsThisTurn, event.payload.cardId];
        return { core: createFinalizeRecentRollRerollCore(core, event) };
    }
    if (recentRoll.kind === 'hauntActionTraitCheck' && recentRoll.sourceTitle === '拍照'
        && recentRoll.magicCameraPhotoBefore && core.scenarioRuntime.magicCamera) {
        const before = recentRoll.magicCameraPhotoBefore;
        const actor = findExplorerByPlayerId(core, recentRoll.playerId);
        if (!actor) return { core };
        const camera = core.scenarioRuntime.magicCamera;
        camera.heroEssencePlayerIds = [...before.heroEssencePlayerIds];
        camera.capturedEssencePlayerIds = [...before.capturedEssencePlayerIds];
        actor.traits = { ...actor.traits, [before.rewardTrait]: before.traitValue };
        actor.traitTracks = {
            ...actor.traitTracks,
            [before.rewardTrait]: { ...before.traitTrack, values: [...before.traitTrack.values] },
        };
        const success = nextTotal >= 6;
        if (success) {
            camera.heroEssencePlayerIds = camera.heroEssencePlayerIds.filter((playerId) => playerId !== before.targetPlayerId);
            camera.capturedEssencePlayerIds = Array.from(new Set([...camera.capturedEssencePlayerIds, before.targetPlayerId]));
            moveExplorerTraitSteps(actor, before.rewardTrait, 1);
        }
        nextRoll.latestLabel = success ? '夺取本质' : '拍照失败';
        core.recentRoll = nextRoll;
        core.usedCardIdsThisTurn = [...core.usedCardIdsThisTurn, event.payload.cardId];
        return { core: createFinalizeRecentRollRerollCore(core, event) };
    }
    if (recentRoll.kind === 'hauntActionTraitCheck' && recentRoll.sourceTitle === '砸毁魔法相机'
        && recentRoll.magicCameraBefore && core.scenarioRuntime.magicCamera) {
        const before = recentRoll.magicCameraBefore;
        const camera = core.scenarioRuntime.magicCamera;
        camera.cameraDestroyed = before.cameraDestroyed;
        camera.cameraHolderPlayerId = before.cameraHolderPlayerId;
        for (const explorer of getAllExplorers(core)) {
            removeMagicCameraFromExplorer(explorer);
            for (const saved of before.cards.filter((entry) => entry.playerId === explorer.playerId)) {
                explorer.inventory.splice(saved.index, 0, { ...saved.card });
            }
        }
        const success = nextTotal >= 6;
        if (success) {
            camera.cameraDestroyed = true;
            camera.cameraHolderPlayerId = null;
            getAllExplorers(core).forEach(removeMagicCameraFromExplorer);
        }
        nextRoll.latestLabel = success ? '相机摧毁' : '摧毁失败';
        core.recentRoll = nextRoll;
        core.usedCardIdsThisTurn = [...core.usedCardIdsThisTurn, event.payload.cardId];
        const finalized = createFinalizeRecentRollRerollCore(core, event);
        const scenarioCompletedResult = resolveMagicCameraHeroVictoryResult(finalized);
        if (scenarioCompletedResult && finalized.pendingDamageAllocation) {
            camera.pendingSmashVictory = true;
            return { core: finalized };
        }
        return scenarioCompletedResult ? { core: finalized, scenarioCompletedResult } : { core: finalized };
    }
    if (recentRoll.kind === 'hauntActionTraitCheck' && recentRoll.sourceTitle === '驱逐木乃伊'
        && recentRoll.opponentRollTotal !== undefined) {
        const success = nextTotal > recentRoll.opponentRollTotal;
        nextRoll.latestLabel = `驱逐${success ? '成功' : '失败'}：英雄 ${nextTotal} / 木乃伊 ${recentRoll.opponentRollTotal}`;
        core.recentRoll = nextRoll;
        core.usedCardIdsThisTurn = [...core.usedCardIdsThisTurn, event.payload.cardId];
        const finalized = createFinalizeRecentRollRerollCore(core, event);
        return success
            ? { core: finalized, scenarioCompletedResult: createMummyEndgameResult(finalized, 'survivors') }
            : { core: finalized };
    }
    if (recentRoll.kind === 'hauntActionTraitCheck'
        && (recentRoll.sourceTitle === '寻找木乃伊真名' || recentRoll.sourceTitle === '学习驱逐法术')
        && recentRoll.mummyProgressBefore && core.scenarioRuntime.mummy) {
        const mummy = core.scenarioRuntime.mummy;
        Object.assign(mummy, recentRoll.mummyProgressBefore);
        const success = nextTotal >= 6;
        if (success && recentRoll.sourceTitle === '寻找木乃伊真名') {
            mummy.knowledgeTokenCount = Math.max(mummy.knowledgeTokenCount, 1);
            mummy.trueNameFound = true;
        } else if (success) {
            mummy.knowledgeTokenCount = Math.max(mummy.knowledgeTokenCount, 2);
            mummy.banishmentSpellLearned = true;
        }
        nextRoll.latestLabel = recentRoll.sourceTitle === '寻找木乃伊真名'
            ? success ? '取得第 1 枚知识标记' : '未取得知识标记'
            : success ? '取得第 2 枚知识标记' : '未学会驱逐法术';
        core.recentRoll = nextRoll;
        core.usedCardIdsThisTurn = [...core.usedCardIdsThisTurn, event.payload.cardId];
        return { core: createFinalizeRecentRollRerollCore(core, event) };
    }
    if (recentRoll.kind === 'hauntActionTraitCheck' && recentRoll.sourceTitle === '破咒' && event.payload.mirrorCurseReroll) {
        const runtime = core.scenarioRuntime.uponReflection;
        const attempt = runtime?.breakAttempts.at(-1);
        if (!runtime || !attempt || attempt.playerId !== event.payload.playerId) return { core };
        const { successRoll, combinationCorrect } = event.payload.mirrorCurseReroll;
        runtime.breakAttempts = [...runtime.breakAttempts.slice(0, -1), {
            ...attempt, dice: [...nextRoll.dice], rollTotal: nextTotal, successRoll, combinationCorrect,
        }];
        nextRoll.latestLabel = combinationCorrect ? '破咒成功' : successRoll ? '组合不正确' : '无反馈';
        core.recentRoll = nextRoll;
        core.usedCardIdsThisTurn = [...core.usedCardIdsThisTurn, event.payload.cardId];
        const finalized = createFinalizeRecentRollRerollCore(core, event);
        runtime.pendingCurseVictory = Boolean(combinationCorrect && finalized.pendingDamageAllocation);
        return combinationCorrect && !finalized.pendingDamageAllocation
            ? { core: finalized, scenarioCompletedResult: createUponReflectionEndgameResult(finalized, 'survivors') }
            : { core: finalized };
    }
    if (recentRoll.kind === 'eventTraitCheck' || recentRoll.kind === 'eventDiceRoll') {
        return {
            core: applyEventRecentRollRerollState(core, event, recentRoll, nextRoll, nextTotal),
        };
    }
    if (recentRoll.kind === 'mysticElevator') {
        if (!applyBetrayalMysticElevatorRecentRollRerollState(
            core,
            recentRoll,
            nextRoll,
            nextTotal,
            event.payload.cardId,
        )) {
            return { core };
        }
        return {
            core: createFinalizeRecentRollRerollCore(core, event),
        };
    }
    if (recentRoll.kind === 'attackRoll') {
        return {
            core: applyAttackRecentRollRerollState(core, event, recentRoll, nextRoll, nextTotal),
        };
    }
    if (recentRoll.kind === 'roomEndTurnTraitCheck') {
        return {
            core: applyRoomEndTurnRecentRollRerollState(core, event, recentRoll, nextRoll, nextTotal),
        };
    }
    if (recentRoll.kind === 'deathPrevention') {
        const explorer = findExplorerByPlayerId(core, recentRoll.playerId);
        if (!recentRoll.deathPrevention || !explorer) {
            return { core };
        }
        const pendingJackDefeat = core.scenarioRuntime.pendingJackDefeat;
        const pendingMummyDefeat = core.scenarioRuntime.pendingMummyDefeat;
        const pendingMirrorDefeat = core.scenarioRuntime.pendingMirrorDefeat;
        const pendingStoneDefeat = core.scenarioRuntime.pendingStoneDefeat;
        const pendingHelpingHandsDefeat = core.scenarioRuntime.pendingHelpingHandsDefeat;
        const pendingQueuedDamageOutcome = core.scenarioRuntime.pendingQueuedDamageOutcome;
        const pendingEventDeathOutcome = core.scenarioRuntime.pendingEventDeathOutcome;
        applyDeathPreventionRerollOutcome(core, explorer, recentRoll, nextRoll, nextTotal);
        if (pendingJackDefeat) core.scenarioRuntime.pendingJackDefeat = true;
        if (pendingMummyDefeat) core.scenarioRuntime.pendingMummyDefeat = true;
        if (pendingMirrorDefeat) core.scenarioRuntime.pendingMirrorDefeat = true;
        if (pendingStoneDefeat) core.scenarioRuntime.pendingStoneDefeat = true;
        if (pendingHelpingHandsDefeat) core.scenarioRuntime.pendingHelpingHandsDefeat = true;
        if (pendingQueuedDamageOutcome) core.scenarioRuntime.pendingQueuedDamageOutcome = true;
        if (pendingEventDeathOutcome) core.scenarioRuntime.pendingEventDeathOutcome = true;
        core.recentRoll = nextRoll;
        core.usedCardIdsThisTurn = [...core.usedCardIdsThisTurn, event.payload.cardId];
        const scenarioCompletedResult = (core.scenarioRuntime.dust?.pendingRerollVictory || core.scenarioRuntime.pendingEventDeathOutcome
            || core.scenarioRuntime.pendingQueuedDamageOutcome)
            ? null : resolveDustTraitorVictoryResult(core, { deferForRabbitFoot: false });
        if (scenarioCompletedResult) {
            return { core, scenarioCompletedResult };
        }
    }
    return {
        core: createFinalizeRecentRollRerollCore(core, event),
    };
}
