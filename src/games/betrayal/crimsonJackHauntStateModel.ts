import {
    appendActivity,
    syncCurrentExplorerProjection,
} from './coreStateModel';
import {
    createPendingDamageAllocation,
} from './damageResolutionModel';
import { getAllExplorers } from './explorerReadModel';
import {
    createBetrayalCrimsonJackHeroVictoryResult,
} from './hauntVictoryModel';
import { canUseRecentRollRerollItemForRecentRoll, clearNextNonCombatTraitRollReplacementsForPlayer } from './possessionActionReadModel';
import { resolveRoomBlessingExtraDice } from './traitRollModel';
import type {
    BetrayalCore,
    BetrayalEndgameResult,
} from './game';
import type { BetrayalEvent } from './events';

type JackLearnedEvent = Extract<BetrayalEvent, { type: 'JACK_LEARNED' }>;
type ExorcismStudiedEvent = Extract<BetrayalEvent, { type: 'EXORCISM_STUDIED' }>;
type JackExorcisedEvent = Extract<BetrayalEvent, { type: 'JACK_EXORCISED' }>;

export interface BetrayalCrimsonJackHauntStateResolution {
    core: BetrayalCore;
    scenarioCompletedResult?: BetrayalEndgameResult;
}

export function resolveJackExorcismCirclePlacement(roomIds: string[], roomId: string, circleFromIndex?: number): string[] {
    const fromIndex = circleFromIndex ?? (roomIds.length >= 2 ? 0 : undefined);
    return [...roomIds.filter((_, index) => index !== fromIndex), roomId];
}

export function applyPendingJackExorcismDamage(core: BetrayalCore, timestamp: number): BetrayalCore {
    const allocations = getAllExplorers(core)
        .filter((explorer) => explorer.playerId !== core.scenarioRuntime.traitorPlayerId)
        .filter((explorer) => !core.scenarioRuntime.deadExplorerPlayerIds.includes(explorer.playerId))
        .map((explorer) => createPendingDamageAllocation({
            id: `jack-exorcism-${explorer.playerId}-${timestamp}`, explorer,
            sourceTitle: '驱魔', damageKind: 'physical', amount: 1, allowSkull: true,
        }))
        .filter((allocation) => allocation !== null);
    const [first, ...remaining] = allocations;
    if (first) first.nextDamageAllocations = remaining;
    core.pendingDamageAllocation = first ?? null;
    core.activePlayerId = first?.playerId ?? null;
    return syncCurrentExplorerProjection(core);
}

export function applyBetrayalJackLearnedState(
    core: BetrayalCore,
    event: JackLearnedEvent,
): BetrayalCore {
    const actor = getAllExplorers(core).find((explorer) => explorer.playerId === event.payload.playerId);
    const totalWasReplaced = core.nextNonCombatTraitRollTotalReplacement?.playerId === event.payload.playerId;
    const roomBlessingExtraDice = actor && !totalWasReplaced ? resolveRoomBlessingExtraDice(core, actor) : 0;
    const jackKnowledgeBefore = {
        playerIds: [...core.scenarioRuntime.knowledgeOfJackPlayerIds],
        eligiblePlayerId: event.payload.eligiblePlayerId,
    };
    if (event.payload.success && event.payload.grantedToPlayerId) {
        core.scenarioRuntime.knowledgeOfJackPlayerIds = Array.from(new Set([
            ...core.scenarioRuntime.knowledgeOfJackPlayerIds,
            event.payload.grantedToPlayerId,
        ]));
    }
    core.usedCardIdsThisTurn = [...core.usedCardIdsThisTurn, 'learn-about-jack'];
    clearNextNonCombatTraitRollReplacementsForPlayer(core, event.payload.playerId);
    core.recentRoll = {
        id: `${event.payload.playerId}-learn-jack-${event.timestamp}`,
        kind: 'hauntActionTraitCheck', playerId: event.payload.playerId,
        sourceTitle: '了解杰克', trait: 'knowledge', rollLabel: '知识检定',
        dice: [...event.payload.dice], passiveBonus: event.payload.passiveBonus,
        totalWasReplaced, roomBlessingExtraDice, jackKnowledgeBefore,
        latestLabel: event.payload.success ? '获得杰克知识' : '未取得杰克知识',
        consumedRabbitFootCardIds: [],
    };
    const syncedCore = syncCurrentExplorerProjection(core);
    return {
        ...syncedCore,
        recommendedAction: 'endTurn',
        activityLog: appendActivity(syncedCore, event.payload.logText, event.payload.success ? 'accent' : 'warning'),
    };
}

export function applyBetrayalExorcismStudiedState(
    core: BetrayalCore,
    event: ExorcismStudiedEvent,
): BetrayalCore {
    const actor = getAllExplorers(core).find((explorer) => explorer.playerId === event.payload.playerId);
    if (!actor) return core;
    const totalWasReplaced = core.nextNonCombatTraitRollTotalReplacement?.playerId === event.payload.playerId;
    const roomBlessingExtraDice = !totalWasReplaced ? resolveRoomBlessingExtraDice(core, actor) : 0;
    const jackStudyBefore = { roomIds: [...core.scenarioRuntime.exorcismCircleRoomIds], roomId: event.payload.roomId,
        circleFromIndex: event.payload.circleFromIndex };
    if (event.payload.success) {
        core.scenarioRuntime.exorcismCircleRoomIds = resolveJackExorcismCirclePlacement(
            jackStudyBefore.roomIds, jackStudyBefore.roomId, jackStudyBefore.circleFromIndex,
        );
    }
    core.usedCardIdsThisTurn = [...core.usedCardIdsThisTurn, 'study-exorcism'];
    clearNextNonCombatTraitRollReplacementsForPlayer(core, event.payload.playerId);
    core.recentRoll = {
        id: `${event.payload.playerId}-study-exorcism-${event.timestamp}`,
        kind: 'hauntActionTraitCheck', playerId: event.payload.playerId,
        sourceTitle: '研究驱魔', trait: 'knowledge', rollLabel: '知识检定',
        dice: [...event.payload.dice], passiveBonus: event.payload.passiveBonus,
        totalWasReplaced, roomBlessingExtraDice, jackStudyBefore,
        latestLabel: event.payload.success ? '放置驱魔法阵' : '研究失败', consumedRabbitFootCardIds: [],
    };
    const pending = event.payload.success ? null : createPendingDamageAllocation({
        id: `study-exorcism-${actor.playerId}-${event.timestamp}`, explorer: actor,
        sourceTitle: '研究驱魔', damageKind: 'mental', amount: 2, allowSkull: true,
    });
    core.recentRoll.jackStudyBefore!.damageAmount = pending?.amount ?? 0;
    core.pendingDamageAllocation = pending;
    if (pending) core.activePlayerId = actor.playerId;
    const syncedCore = syncCurrentExplorerProjection(core);
    return {
        ...syncedCore,
        recommendedAction: core.scenarioRuntime.jackSpiritReleased ? 'move' : 'endTurn',
        activityLog: appendActivity(syncedCore, event.payload.logText, event.payload.success ? 'accent' : 'warning'),
    };
}

export function applyBetrayalJackExorcisedState(
    core: BetrayalCore,
    event: JackExorcisedEvent,
): BetrayalCrimsonJackHauntStateResolution {
    const actor = getAllExplorers(core).find((explorer) => explorer.playerId === event.payload.playerId);
    const totalWasReplaced = core.nextNonCombatTraitRollTotalReplacement?.playerId === event.payload.playerId;
    const roomBlessingExtraDice = actor && !totalWasReplaced ? resolveRoomBlessingExtraDice(core, actor) : 0;
    core.usedCardIdsThisTurn = [...core.usedCardIdsThisTurn, 'exorcise-jack'];
    clearNextNonCombatTraitRollReplacementsForPlayer(core, event.payload.playerId);
    core.recentRoll = {
        id: `${event.payload.playerId}-exorcise-jack-${event.timestamp}`,
        kind: 'hauntActionTraitCheck',
        playerId: event.payload.playerId,
        sourceTitle: '驱魔',
        totalWasReplaced,
        roomBlessingExtraDice,
        trait: 'sanity',
        rollLabel: '神志检定',
        dice: [...event.payload.dice],
        passiveBonus: event.payload.passiveBonus + event.payload.regionBonus,
        latestLabel: event.payload.success ? '驱魔成功' : '驱魔失败',
        consumedRabbitFootCardIds: [],
    };
    if (!event.payload.success) {
        core.scenarioRuntime.pendingJackExorcism = { outcome: 'failure', playerId: event.payload.playerId };
        core.recentRoll.resultMustBeAcknowledged = true;
        const failedCore = syncCurrentExplorerProjection(core);
        return {
            core: {
                ...failedCore,
                recommendedAction: 'endTurn',
                activityLog: appendActivity(failedCore, event.payload.logText, 'warning'),
            },
        };
    }
    if (actor?.inventory.some((card) => canUseRecentRollRerollItemForRecentRoll(core, actor.playerId, card.id))) {
        core.scenarioRuntime.pendingJackExorcism = { outcome: 'success', playerId: event.payload.playerId };
        core.recentRoll.resultMustBeAcknowledged = true;
        return { core };
    }
    return {
        core,
        scenarioCompletedResult: createBetrayalCrimsonJackHeroVictoryResult(core),
    };
}
