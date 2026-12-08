import {
    appendActivity,
    syncCurrentExplorerProjection,
} from './coreStateModel';
import { createPendingDamageAllocation } from './damageResolutionModel';
import {
    findExplorerByPlayerId,
    getAllExplorers,
} from './explorerReadModel';
import { removeMagicCameraFromExplorer } from './hauntRuntimeSetupModel';
import {
    resolveMagicCameraHeroVictoryResult,
} from './hauntVictoryModel';
import { applyBetrayalMonsterDamageOutcome, resolveBetrayalMonsterDamageOutcome } from './monsterReadModel';
import { clearNextNonCombatTraitRollReplacementsForPlayer } from './possessionActionReadModel';
import { resolveInventoryEffectId } from './possessionEffects';
import { cloneTraitTracks, moveExplorerTraitSteps } from './traitTrackModel';
import { resolveRoomBlessingExtraDice } from './traitRollModel';
import type {
    BetrayalCore,
    BetrayalEndgameResult,
} from './game';
import type { BetrayalEvent } from './events';

type PhotoTakenEvent = Extract<BetrayalEvent, { type: 'PHOTO_TAKEN' }>;
type MagicCameraSmashedEvent = Extract<BetrayalEvent, { type: 'MAGIC_CAMERA_SMASHED' }>;
type PhantomPhotographerAttackResolvedEvent = Extract<BetrayalEvent, { type: 'PHANTOM_PHOTOGRAPHER_ATTACK_RESOLVED' }>;

export interface BetrayalMagicCameraHauntStateResolution {
    core: BetrayalCore;
    scenarioCompletedResult?: BetrayalEndgameResult;
}

export function applyBetrayalPhotoTakenState(
    core: BetrayalCore,
    event: PhotoTakenEvent,
): BetrayalCore {
    const magicCamera = core.scenarioRuntime.magicCamera;
    const actor = findExplorerByPlayerId(core, event.payload.playerId);
    if (!magicCamera || !actor) {
        return core;
    }
    const photoBefore = {
        targetPlayerId: event.payload.targetPlayerId,
        rewardTrait: event.payload.trait,
        heroEssencePlayerIds: [...magicCamera.heroEssencePlayerIds],
        capturedEssencePlayerIds: [...magicCamera.capturedEssencePlayerIds],
        traitValue: actor.traits[event.payload.trait],
        traitTrack: cloneTraitTracks(actor.traitTracks)[event.payload.trait],
    };
    const roomBlessingExtraDice = core.nextNonCombatTraitRollTotalReplacement?.playerId !== actor.playerId
        ? resolveRoomBlessingExtraDice(core, actor) : 0;
    const totalWasReplaced = core.nextNonCombatTraitRollTotalReplacement?.playerId === actor.playerId;
    core.usedCardIdsThisTurn = [...core.usedCardIdsThisTurn, 'take-photo'];
    clearNextNonCombatTraitRollReplacementsForPlayer(core, event.payload.playerId);
    core.recentRoll = {
        id: `${event.payload.playerId}-take-photo-${event.timestamp}`,
        kind: 'hauntActionTraitCheck',
        playerId: event.payload.playerId,
        sourceTitle: '拍照',
        magicCameraPhotoBefore: photoBefore,
        roomBlessingExtraDice,
        totalWasReplaced,
        trait: 'speed',
        rollLabel: '速度检定',
        dice: [...event.payload.dice],
        passiveBonus: event.payload.passiveBonus,
        latestLabel: event.payload.success ? '夺取本质' : '拍照失败',
        consumedRabbitFootCardIds: [],
    };
    if (event.payload.success) {
        magicCamera.heroEssencePlayerIds = magicCamera.heroEssencePlayerIds
            .filter((playerId) => playerId !== event.payload.targetPlayerId);
        magicCamera.capturedEssencePlayerIds = Array.from(new Set([
            ...magicCamera.capturedEssencePlayerIds,
            event.payload.targetPlayerId,
        ]));
        moveExplorerTraitSteps(actor, event.payload.trait, 1);
    }
    const synced = syncCurrentExplorerProjection(core);
    return {
        ...synced,
        recommendedAction: 'endTurn',
        activityLog: appendActivity(synced, event.payload.logText, event.payload.success ? 'accent' : 'warning'),
    };
}

export function applyBetrayalMagicCameraSmashedState(
    core: BetrayalCore,
    event: MagicCameraSmashedEvent,
): BetrayalMagicCameraHauntStateResolution {
    const magicCamera = core.scenarioRuntime.magicCamera;
    if (!magicCamera) {
        return { core };
    }
    const magicCameraBefore = {
        cameraDestroyed: magicCamera.cameraDestroyed,
        cameraHolderPlayerId: magicCamera.cameraHolderPlayerId,
        cards: getAllExplorers(core).flatMap((explorer) => explorer.inventory.flatMap((card, index) => (
            resolveInventoryEffectId(card.id) === 'camera'
                ? [{ playerId: explorer.playerId, index, card: { ...card } }] : []
        ))),
    };
    const actor = findExplorerByPlayerId(core, event.payload.playerId);
    const totalWasReplaced = core.nextNonCombatTraitRollTotalReplacement?.playerId === event.payload.playerId;
    const roomBlessingExtraDice = actor && !totalWasReplaced ? resolveRoomBlessingExtraDice(core, actor) : 0;
    core.usedCardIdsThisTurn = [...core.usedCardIdsThisTurn, 'smash-magic-camera'];
    clearNextNonCombatTraitRollReplacementsForPlayer(core, event.payload.playerId);
    core.recentRoll = {
        id: `${event.payload.playerId}-smash-magic-camera-${event.timestamp}`,
        kind: 'hauntActionTraitCheck',
        playerId: event.payload.playerId,
        sourceTitle: '砸毁魔法相机',
        magicCameraBefore,
        totalWasReplaced,
        roomBlessingExtraDice,
        trait: 'sanity',
        rollLabel: '神志检定',
        dice: [...event.payload.dice],
        passiveBonus: event.payload.passiveBonus,
        latestLabel: event.payload.success ? '相机摧毁' : '摧毁失败',
        consumedRabbitFootCardIds: [],
    };
    if (event.payload.success) {
        magicCamera.cameraDestroyed = true;
        magicCamera.cameraHolderPlayerId = null;
        getAllExplorers(core).forEach(removeMagicCameraFromExplorer);
    }
    const scenarioCompletedResult = resolveMagicCameraHeroVictoryResult(core);
    if (scenarioCompletedResult) {
        return { core, scenarioCompletedResult };
    }
    const synced = syncCurrentExplorerProjection(core);
    return {
        core: {
            ...synced,
            recommendedAction: 'endTurn',
            activityLog: appendActivity(synced, event.payload.logText, event.payload.success ? 'accent' : 'warning'),
        },
    };
}

export function applyBetrayalPhantomPhotographerAttackResolvedState(
    core: BetrayalCore,
    event: PhantomPhotographerAttackResolvedEvent,
): BetrayalMagicCameraHauntStateResolution {
    const magicCamera = core.scenarioRuntime.magicCamera;
    const target = findExplorerByPlayerId(core, event.payload.targetPlayerId);
    if (!magicCamera || !target) {
        return { core };
    }
    core.scenarioRuntime.monsterTurn.attackedMonsterIdsThisTurn = Array.from(new Set([
        ...core.scenarioRuntime.monsterTurn.attackedMonsterIdsThisTurn,
        event.payload.monsterId,
    ]));
    const previousStatus = core.scenarioRuntime.monsterStatusesById?.[event.payload.monsterId];
    const wasStunned = magicCamera.stunnedPhantomPhotographerIds.includes(event.payload.monsterId);
    const damageToMonster = Math.max(0, event.payload.heroRoll - event.payload.monsterRoll);
    if (damageToMonster > 0) {
        const outcome = resolveBetrayalMonsterDamageOutcome(core, event.payload.monsterId, {
            damageAmount: damageToMonster, damageTrait: 'sanity',
        });
        if (outcome) applyBetrayalMonsterDamageOutcome(core, outcome);
    }
    const pendingDamageAllocation = event.payload.damageToHero
        ? createPendingDamageAllocation({
            id: `phantom-attack-damage-${event.payload.targetPlayerId}-${event.timestamp}`,
            explorer: target,
            sourceTitle: '幻影摄影师攻击',
            damageKind: 'mental',
            amount: event.payload.damageToHero,
            allowSkull: true,
        }) : null;
    core.recentRoll = {
        id: `${event.payload.monsterId}-phantom-attack-${event.timestamp}`,
        kind: 'hauntActionTraitCheck',
        playerId: event.payload.targetPlayerId,
        sourceTitle: '幻影摄影师攻击',
        trait: 'sanity',
        rollLabel: '神志防御',
        dice: [...(event.payload.heroDice ?? [])],
        passiveBonus: 0,
        roomBlessingExtraDice: event.payload.roomBlessingExtraDice,
        opponentRollTotal: event.payload.monsterRoll,
        phantomDefense: { monsterId: event.payload.monsterId, previousStatus, wasStunned },
        latestLabel: event.payload.damageToHero ? `精神伤害 ${event.payload.damageToHero}`
            : damageToMonster > 0 ? '击晕幻影摄影师' : '未造成伤害',
        consumedRabbitFootCardIds: [],
    };
    const synced = syncCurrentExplorerProjection(core);
    return {
        core: {
            ...synced,
            pendingDamageAllocation,
            activePlayerId: event.payload.targetPlayerId,
            recommendedAction: pendingDamageAllocation ? 'endTurn' : 'move',
            activityLog: appendActivity(synced, event.payload.logText, event.payload.damageToHero ? 'warning' : 'neutral'),
        },
    };
}
