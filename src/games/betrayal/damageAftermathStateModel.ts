import {
    appendActivity,
    cloneMonster,
    cloneScenarioRuntimeStatus,
    syncCurrentExplorerProjection,
} from './coreStateModel';
import { applyBetrayalDamageAllocationResolvedState } from './damageResolutionModel';
import { applyPendingJackExorcismDamage } from './crimsonJackHauntStateModel';
import {
    addFeverishMonsterForPlayer,
    markDeadExplorer,
    releaseJackSpiritForDeadTraitor,
    shouldDeferDustTraitorVictoryForRabbitFoot,
} from './deathStateReadModel';
import { getAllExplorers } from './explorerReadModel';
import {
    isBloodFromStoneHaunt,
    isCrimsonJackHaunt,
    isDustHaunt,
    isHelpingHandsHaunt,
    isMagicCameraHaunt,
    isMummyHaunt,
    isUponReflectionHaunt,
} from './hauntScenarioReadModel';
import {
    createBetrayalCrimsonJackTraitorVictoryResult,
    createBetrayalCrimsonJackHeroVictoryResult,
    createDustSurvivorVictoryResult,
    createUponReflectionEndgameResult,
    resolveBloodFromStoneHauntVictoryResult,
    resolveBloodFromStoneHeroVictoryResult,
    resolveDustTraitorVictoryResult,
    resolveEventHauntDefeat,
    resolveHelpingHandsSoloVictoryResult,
    resolveMagicCameraHeroVictoryResult,
    resolveMagicCameraTraitorVictoryResult,
} from './hauntVictoryModel';
import { createMummyEndgameResult } from './mummyHauntRules';
import { resolveRecommendedAction } from './recommendedActionReadModel';
import type {
    BetrayalCore,
    BetrayalEndgameResult,
} from './game';
import type { BetrayalEvent } from './events';

type DamageAllocationResolvedEvent = Extract<BetrayalEvent, { type: 'DAMAGE_ALLOCATION_RESOLVED' }>;
type TurnEndRollAcknowledgedPayload = Extract<BetrayalEvent, { type: 'TURN_END_ROLL_ACKNOWLEDGED' }>['payload'];

export interface BetrayalDamageAftermathStateResolution {
    core: BetrayalCore;
    scenarioCompletedResult?: BetrayalEndgameResult;
    turnEndRollAcknowledgedPayload?: TurnEndRollAcknowledgedPayload;
}

function resolveAllHeroesDefeatedVictoryResult(
    core: BetrayalCore,
    targetPlayerId: string,
    sourceTitle: string,
): BetrayalEndgameResult | null {
    if (!isCrimsonJackHaunt(core) && !isMummyHaunt(core) && sourceTitle !== '攻击' && sourceTitle !== '木乃伊攻击') {
        return null;
    }
    if (targetPlayerId === core.scenarioRuntime.traitorPlayerId) {
        return null;
    }
    const livingHeroes = getAllExplorers(core).filter((explorer) => (
        explorer.playerId !== core.scenarioRuntime.traitorPlayerId
        && !core.scenarioRuntime.deadExplorerPlayerIds.includes(explorer.playerId)
    ));
    if (livingHeroes.length > 0) {
        return null;
    }
    return isMummyHaunt(core)
        ? createMummyEndgameResult(core, 'traitor')
        : createBetrayalCrimsonJackTraitorVictoryResult(core);
}

function resolveDefeatVictoryResult(
    core: BetrayalCore,
    targetPlayerId: string,
    sourceTitle: string,
): BetrayalEndgameResult | null {
    if (isUponReflectionHaunt(core) && core.scenarioRuntime.uponReflection) {
        const revealerId = core.scenarioRuntime.uponReflection.revealerPlayerId;
        const livingHeroes = getAllExplorers(core).filter((explorer) => (
            explorer.playerId !== revealerId
            && !core.scenarioRuntime.deadExplorerPlayerIds.includes(explorer.playerId)
        ));
        return livingHeroes.length === 0 ? createUponReflectionEndgameResult(core, 'haunt') : null;
    }
    const bloodFromStoneResult = resolveBloodFromStoneHauntVictoryResult(core);
    if (bloodFromStoneResult) {
        return bloodFromStoneResult;
    }
    if (isDustHaunt(core)) {
        const dustResult = shouldDeferDustTraitorVictoryForRabbitFoot(core, targetPlayerId)
            ? null
            : resolveDustTraitorVictoryResult(core);
        if (dustResult) {
            return dustResult;
        }
    }
    const allHeroesDefeatedResult = resolveAllHeroesDefeatedVictoryResult(core, targetPlayerId, sourceTitle);
    if (allHeroesDefeatedResult) {
        return allHeroesDefeatedResult;
    }
    return isHelpingHandsHaunt(core)
        ? resolveHelpingHandsSoloVictoryResult(core)
        : null;
}

export function applyBetrayalDamageAllocationAftermathState(
    core: BetrayalCore,
    event: DamageAllocationResolvedEvent,
): BetrayalDamageAftermathStateResolution {
    const isCameraHeroDamage = isMagicCameraHaunt(core)
        && Boolean(core.pendingDamageAllocation)
        && core.pendingDamageAllocation?.playerId !== core.scenarioRuntime.traitorPlayerId
        && !core.scenarioRuntime.magicCamera?.pendingSmashVictory;
    if (isCameraHeroDamage && core.scenarioRuntime.magicCamera) {
        core.scenarioRuntime.magicCamera.pendingCameraDefeat = true;
    }
    const damageAllocationResolution = applyBetrayalDamageAllocationResolvedState(
        core,
        event.payload,
        event.timestamp,
        {
            scenarioRuntimeBeforeDefeat: cloneScenarioRuntimeStatus(core.scenarioRuntime),
            monstersBeforeDefeat: core.monsters.map(cloneMonster),
        },
    );
    if (!damageAllocationResolution) {
        return { core };
    }
    const {
        pending,
        target,
        targetDefeated,
        nextQueuedDamageAllocation,
    } = damageAllocationResolution;
    const pendingCameraDefeat = isCameraHeroDamage
        && core.recentRoll?.kind === 'deathPrevention'
        && core.recentRoll.playerId === target.playerId
        && Boolean(core.scenarioRuntime.magicCamera);
    if (isCrimsonJackHaunt(core) && target.playerId !== core.scenarioRuntime.traitorPlayerId
        && core.recentRoll?.kind === 'deathPrevention' && core.recentRoll.playerId === target.playerId) {
        core.scenarioRuntime.pendingJackDefeat = true;
    }
    if (isMummyHaunt(core) && target.playerId !== core.scenarioRuntime.traitorPlayerId
        && core.recentRoll?.kind === 'deathPrevention' && core.recentRoll.playerId === target.playerId) {
        core.scenarioRuntime.pendingMummyDefeat = true;
    }
    if (isUponReflectionHaunt(core) && target.playerId !== core.scenarioRuntime.uponReflection?.revealerPlayerId
        && core.recentRoll?.kind === 'deathPrevention' && core.recentRoll.playerId === target.playerId) {
        core.scenarioRuntime.pendingMirrorDefeat = true;
    }
    if (isBloodFromStoneHaunt(core) && core.recentRoll?.kind === 'deathPrevention'
        && core.recentRoll.playerId === target.playerId) {
        core.scenarioRuntime.pendingStoneDefeat = true;
    }
    if (isHelpingHandsHaunt(core) && core.recentRoll?.kind === 'deathPrevention'
        && core.recentRoll.playerId === target.playerId) {
        core.scenarioRuntime.pendingHelpingHandsDefeat = true;
    }
    if (nextQueuedDamageAllocation && (targetDefeated
        || (core.recentRoll?.kind === 'deathPrevention' && core.recentRoll.playerId === target.playerId))) {
        core.scenarioRuntime.pendingQueuedDamageOutcome = true;
    }
    if (pendingCameraDefeat && core.scenarioRuntime.magicCamera) {
        core.scenarioRuntime.magicCamera.pendingCameraDefeat = true;
    } else if (isCameraHeroDamage && core.scenarioRuntime.magicCamera) {
        core.scenarioRuntime.magicCamera.pendingCameraDefeat = false;
    }
    if (targetDefeated) {
        markDeadExplorer(core, target.playerId);
        if (isDustHaunt(core) && core.scenarioRuntime.dust?.permanentTraitorPlayerIds.includes(target.playerId)) {
            addFeverishMonsterForPlayer(core, target.playerId);
        }
        if (isCrimsonJackHaunt(core) && target.playerId === core.scenarioRuntime.traitorPlayerId) {
            releaseJackSpiritForDeadTraitor(core, target.playerId, target.roomId);
        }
        const waitingForMirrorDeathPrevention = Boolean(
            (core.scenarioRuntime.uponReflection?.pendingCurseVictory || core.scenarioRuntime.magicCamera?.pendingSmashVictory
                || core.scenarioRuntime.dust?.pendingRerollVictory || core.scenarioRuntime.pendingPeekabooVictory
                || core.scenarioRuntime.pendingJackDefeat || core.scenarioRuntime.pendingMummyDefeat
                || core.scenarioRuntime.pendingMirrorDefeat || core.scenarioRuntime.pendingStoneDefeat
                || core.scenarioRuntime.pendingHelpingHandsDefeat)
            && core.recentRoll?.kind === 'deathPrevention'
            && core.recentRoll.playerId === target.playerId,
        );
        const scenarioCompletedResult = waitingForMirrorDeathPrevention || pendingCameraDefeat
            || Boolean(nextQueuedDamageAllocation)
            ? null
            : isCameraHeroDamage
                ? resolveMagicCameraTraitorVictoryResult(core)
                : resolveDefeatVictoryResult(core, target.playerId, pending.sourceTitle);
        if (scenarioCompletedResult) {
            return { core, scenarioCompletedResult };
        }
    }
    const synced = syncCurrentExplorerProjection(core);
    if (nextQueuedDamageAllocation) {
        if (synced.recentRoll?.kind === 'deathPrevention' && synced.recentRoll.deathPrevention
            && synced.recentRoll.playerId === target.playerId) {
            synced.recentRoll.deathPrevention.queuedDamageAllocation = nextQueuedDamageAllocation;
            return {
                core: {
                    ...synced,
                    activePlayerId: target.playerId,
                    recommendedAction: 'endTurn',
                    activityLog: appendActivity(synced, event.payload.logText, 'warning'),
                },
            };
        }
        return {
            core: {
                ...synced,
                pendingDamageAllocation: nextQueuedDamageAllocation,
                activePlayerId: nextQueuedDamageAllocation.playerId,
                recommendedAction: 'endTurn',
                activityLog: appendActivity(synced, event.payload.logText, 'warning'),
            },
        };
    }
    if (synced.scenarioRuntime.pendingQueuedDamageOutcome && synced.recentRoll?.kind !== 'deathPrevention') {
        synced.scenarioRuntime.pendingQueuedDamageOutcome = false;
        const scenarioCompletedResult = resolveEventHauntDefeat(synced);
        if (scenarioCompletedResult) return { core: synced, scenarioCompletedResult };
    }
    if (synced.scenarioRuntime.pendingHelpingHandsDefeat && synced.recentRoll?.kind !== 'deathPrevention') {
        synced.scenarioRuntime.pendingHelpingHandsDefeat = false;
        const scenarioCompletedResult = resolveHelpingHandsSoloVictoryResult(synced);
        if (scenarioCompletedResult) return { core: synced, scenarioCompletedResult };
    }
    const pendingJackExorcism = synced.scenarioRuntime.pendingJackExorcism;
    if (targetDefeated && pendingJackExorcism?.playerId === target.playerId
        && synced.recentRoll?.kind !== 'deathPrevention') {
        synced.scenarioRuntime.pendingJackExorcism = undefined;
        synced.recentRoll = null;
        if (pendingJackExorcism.outcome === 'success') {
            return { core: synced, scenarioCompletedResult: createBetrayalCrimsonJackHeroVictoryResult(synced) };
        }
        return { core: applyPendingJackExorcismDamage(synced, event.timestamp) };
    }
    if (synced.scenarioRuntime.dust?.pendingRerollVictory && synced.recentRoll?.kind !== 'deathPrevention') {
        const pendingVictory = synced.scenarioRuntime.dust.pendingRerollVictory;
        synced.scenarioRuntime.dust.pendingRerollVictory = undefined;
        const scenarioCompletedResult = resolveDustTraitorVictoryResult(synced)
            ?? (pendingVictory === 'survivors' ? createDustSurvivorVictoryResult(synced) : null);
        if (scenarioCompletedResult) return { core: synced, scenarioCompletedResult };
    }
    if (synced.scenarioRuntime.pendingPeekabooVictory && synced.recentRoll?.kind !== 'deathPrevention') {
        synced.scenarioRuntime.pendingPeekabooVictory = false;
        const scenarioCompletedResult = resolveBloodFromStoneHauntVictoryResult(synced)
            ?? resolveBloodFromStoneHeroVictoryResult(synced);
        if (scenarioCompletedResult) return { core: synced, scenarioCompletedResult };
    }
    if (synced.recentRoll?.kind === 'deathPrevention' && !synced.recentRoll.deathPrevention?.nextPlayerId
        && synced.recentRoll.playerId === target.playerId) {
        return {
            core: {
                ...synced,
                activePlayerId: target.playerId,
                recommendedAction: 'endTurn',
                activityLog: appendActivity(synced, event.payload.logText, 'warning'),
            },
        };
    }
    const mirrorAttempt = core.scenarioRuntime.uponReflection?.breakAttempts.at(-1);
    if (pending.id.startsWith(`recent-reroll-mental-damage-${target.playerId}-lucky-coin-`)
        && core.recentRoll?.kind === 'hauntActionTraitCheck'
        && core.recentRoll.sourceTitle === '砸毁魔法相机'
        && synced.scenarioRuntime.magicCamera?.pendingSmashVictory) {
        synced.scenarioRuntime.magicCamera.pendingSmashVictory = false;
        const resolvedCore = { ...synced, activityLog: appendActivity(synced, event.payload.logText, 'warning') };
        const scenarioCompletedResult = resolveMagicCameraTraitorVictoryResult(resolvedCore)
            ?? resolveMagicCameraHeroVictoryResult(resolvedCore);
        if (scenarioCompletedResult) return { core: resolvedCore, scenarioCompletedResult };
    }
    if (pending.id.startsWith(`recent-reroll-mental-damage-${target.playerId}-lucky-coin-`)
        && core.recentRoll?.kind === 'hauntActionTraitCheck'
        && core.recentRoll.sourceTitle === '破咒'
        && mirrorAttempt?.playerId === target.playerId
        && mirrorAttempt.combinationCorrect) {
        if (synced.scenarioRuntime.uponReflection) synced.scenarioRuntime.uponReflection.pendingCurseVictory = false;
        const resolvedCore = { ...synced, activityLog: appendActivity(synced, event.payload.logText, 'warning') };
        return { core: resolvedCore, scenarioCompletedResult: createUponReflectionEndgameResult(resolvedCore, 'survivors') };
    }
    if (event.payload.nextPlayerId && event.payload.deathPrevention?.dice.length) {
        return {
            core: {
                ...synced,
                recommendedAction: 'endTurn',
                activePlayerId: null,
                activityLog: appendActivity(synced, event.payload.logText, 'warning'),
            },
        };
    }
    if (event.payload.nextPlayerId) {
        return {
            core: synced,
            turnEndRollAcknowledgedPayload: {
                previousPlayerId: event.payload.playerId,
                nextPlayerId: event.payload.nextPlayerId,
                monsterMovementRoll: event.payload.monsterMovementRoll ?? null,
                helpingHandsMonsterTurnControllerPlayerId: event.payload.helpingHandsMonsterTurnControllerPlayerId,
                skipBloodFromStoneMonsterTurnStart: event.payload.skipBloodFromStoneMonsterTurnStart,
                logText: [event.payload.logText, event.payload.turnLogText].filter(Boolean).join('；'),
            },
        };
    }
    return {
        core: {
            ...synced,
            recommendedAction: pending.sourceTitle === '巨魔手攻击'
                && core.scenarioRuntime.helpingHands?.activeMonsterTurn
                ? 'endTurn'
                : resolveRecommendedAction(synced),
            activePlayerId: pending.sourceTitle === '幻影摄影师攻击'
                && synced.recentRoll?.sourceTitle === '幻影摄影师攻击'
                ? target.playerId : null,
            activityLog: appendActivity(synced, event.payload.logText, 'warning'),
        },
    };
}
