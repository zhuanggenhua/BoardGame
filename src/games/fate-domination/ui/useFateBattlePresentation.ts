import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { MatchState, PlayerId } from '../../../engine/types';
import { getEventStreamEntries } from '../../../engine/systems/EventStreamSystem';
import { useEventStreamCursor } from '../../../engine/hooks/useEventStreamCursor';
import { useEventStreamRollback } from '../../../engine/hooks/EventStreamRollbackContext';
import { playSound } from '../../../lib/audio/useGameAudio';
import { FATE_BATTLE_IMPACT } from '../audio.config';
import { hasFateDefeat, normalizeFateRuleState } from '../domain/mechanics';
import { projectFatePlayedCards, projectFateSkillCards } from '../domain/playerView';
import type {
    BattleResolvedEvent,
    BattleResult,
    FateBattleScoreChange,
    FateDominationCore,
    FatePublicBattleLocationSnapshot,
    LocationId,
    LocationResolvedEvent,
} from '../domain/types';

export interface FateLocationPresentationStep {
    id: string;
    eventId: number;
    kind: 'location';
    round: number;
    locationId: LocationId;
    results: BattleResult[];
    noblePlayerIds: PlayerId[];
    snapshot: FatePublicBattleLocationSnapshot;
    durationMs: number;
}

export interface FateRoundTransitionStep {
    id: string;
    eventId: number;
    kind: 'round-transition';
    fromRound: number;
    nextRound: number;
    scoreChanges: Record<PlayerId, FateBattleScoreChange>;
    gameOver: boolean;
    durationMs: number;
}

export type FateBattlePresentationStep = FateLocationPresentationStep | FateRoundTransitionStep;

interface PresentationQueueState {
    steps: FateBattlePresentationStep[];
    heldPreResetCore: FateDominationCore | null;
}

const FGO_SETTLE_DELAY_MS = 0;
const SOUND_DELAY_MS = 380;

const buildFallbackSnapshot = (
    core: FateDominationCore,
    locationId: LocationId,
    results: readonly BattleResult[],
): FatePublicBattleLocationSnapshot => {
    const location = core.battlefield[locationId];
    const resultsByPlayer = new Map(results.map((result) => [result.playerId, result]));
    const winnerPlayerIds = results
        .filter((result) => result.status === 'representative-win')
        .map((result) => result.playerId);
    const outcome: FatePublicBattleLocationSnapshot['outcome'] = winnerPlayerIds.length > 1
        ? 'tie'
        : winnerPlayerIds.length === 1
            ? 'win'
            : results.some((result) => result.status === 'recon')
                ? 'recon'
                : 'no-winner';
    const playerIds = location?.playerIds.length
        ? location.playerIds
        : results.map((result) => result.playerId);
    const eventCards = location?.eventCards.length || locationId === 'workshop' || locationId === 'recon'
        ? (location?.eventCards ?? [])
        : (core.currentEvents[locationId] ?? []);
    const copies = normalizeFateRuleState(core.ruleState).copies;
    return {
        outcome,
        winnerPlayerIds,
        eventCardIds: (locationId === 'shinto' && core.shintoEventFaceDown ? eventCards.slice(1) : eventCards).map(
            (card) => card.id,
        ),
        battlefieldAttacks: (core.battlefieldAttacks ?? []).filter((attack) => attack.locationId === locationId),
        participants: playerIds
            .filter((playerId) => core.players[playerId] && !core.players[playerId].eliminated)
            .map((playerId) => {
                const player = core.players[playerId];
                return {
                    playerId,
                    masterId: player.masterId,
                    ...(player.isRevealed ? { servantId: player.servantId } : {}),
                    deploymentSlot: player.deploymentSlot,
                    secondaryDeploymentSlot: player.secondaryDeploymentSlot,
                    defeated: hasFateDefeat(core,playerId),
                    power: resultsByPlayer.get(playerId)?.power ?? null,
                    playedCards: projectFatePlayedCards(player, null),
                    playedSkills: projectFateSkillCards(player, null, copies).flatMap((card) =>
                        card && player.activeSkills.includes(card.id) && !player.faceDownAttackIds?.includes(card.id)
                            ? [card]
                            : [],
                    ),
                };
            }),
    };
};

const locationStepDurationMs = (snapshot: FatePublicBattleLocationSnapshot): number => {
    if (snapshot.outcome === 'recon') {
        return 1000;
    }
    if (snapshot.participants.length >= 2 && (snapshot.outcome === 'win' || snapshot.outcome === 'tie')) {
        return 1950;
    }
    if (snapshot.participants.length === 1) {
        return 1150;
    }
    return 450;
};

const buildFallbackScoreChanges = (
    core: FateDominationCore,
    results: readonly BattleResult[],
): Record<PlayerId, FateBattleScoreChange> =>
    Object.fromEntries(
        core.playerIds.map((playerId) => {
            const total = core.players[playerId]?.victoryPoints ?? 0;
            const delta = results
                .filter((result) => result.playerId === playerId && (result.status === 'representative-win' || result.status === 'recon'))
                .reduce((sum, result) => sum + result.totalVictoryPoints, 0);
            return [
                playerId,
                {
                    previousTotal: Math.max(0, total - delta),
                    locationDelta: delta,
                    adjustmentDelta: 0,
                    delta,
                    total,
                },
            ];
        }),
    );

const advancePresentation = (
    current: PresentationQueueState,
    completedStepId: string,
): PresentationQueueState => {
    if (current.steps[0]?.id !== completedStepId) {
        return current;
    }
    const remaining = current.steps.slice(1);
    return {
        steps: remaining,
        heldPreResetCore: remaining.length > 0 ? current.heldPreResetCore : null,
    };
};

export interface FateBattlePresentationController {
    activeStep: FateBattlePresentationStep | null;
    resolvingLocationId: LocationId | null;
    locationActive: boolean;
    active: boolean;
    displayCore: FateDominationCore;
    skip: () => void;
}

export function useFateBattlePresentation(
    state: MatchState<FateDominationCore>,
    options: {
        fgoAnimationPlaying: boolean;
        fgoActiveLocationId?: LocationId | 'noble' | null;
        enabled?: boolean;
    },
): FateBattlePresentationController {
    const { fgoAnimationPlaying, fgoActiveLocationId, enabled = true } = options;
    const rollback = useEventStreamRollback();
    const { consumeNew } = useEventStreamCursor({
        entries: getEventStreamEntries(state),
        consumeOnReconcile: true,
    });
    const prevCoreRef = useRef<FateDominationCore>(state.core);
    const [queue, setQueue] = useState<PresentationQueueState>({
        steps: [],
        heldPreResetCore: null,
    });
    const stepTrackRef = useRef<{ id: string | null; startedAt: number; waitedForFgo: boolean }>({
        id: null,
        startedAt: 0,
        waitedForFgo: false,
    });
    const playedImpactIdsRef = useRef<Set<number>>(new Set());

    useLayoutEffect(() => {
        const previousCore = prevCoreRef.current;
        prevCoreRef.current = state.core;
        const { entries, didReset, didOptimisticRollback } = consumeNew();
        const needsRollback = didReset || didOptimisticRollback;

        if (!enabled) {
            if (needsRollback || entries.length > 0) {
                setQueue((current) =>
                    current.steps.length === 0 && !current.heldPreResetCore
                        ? current
                        : { steps: [], heldPreResetCore: null },
                );
            }
            return;
        }

        const relevantEntries = entries.filter(
            (entry) => entry.event.type === 'LOCATION_RESOLVED' || entry.event.type === 'BATTLE_RESOLVED',
        );
        if (!needsRollback && relevantEntries.length === 0) {
            return;
        }

        setQueue((current) => {
            let nextSteps = current.steps;
            let nextHeldCore = current.heldPreResetCore;
            if (needsRollback) {
                if (rollback.watermark === null) {
                    nextSteps = [];
                    nextHeldCore = null;
                } else {
                    const watermark = rollback.watermark;
                    nextSteps = nextSteps.filter((step) => step.eventId <= watermark);
                    if (nextSteps.length === 0) {
                        nextHeldCore = null;
                    }
                }
            }

            if (relevantEntries.length === 0) {
                return nextSteps === current.steps && nextHeldCore === current.heldPreResetCore
                    ? current
                    : { steps: nextSteps, heldPreResetCore: nextHeldCore };
            }

            const existingIds = new Set(nextSteps.map((step) => step.eventId));
            const batchHasBattleResolved = relevantEntries.some((entry) => entry.event.type === 'BATTLE_RESOLVED');
            const snapshotSourceCore =
                nextHeldCore ??
                (batchHasBattleResolved || state.core.phase !== 'battle' ? previousCore : state.core);
            const appended: FateBattlePresentationStep[] = [];

            for (const entry of relevantEntries) {
                if (existingIds.has(entry.id)) {
                    continue;
                }
                existingIds.add(entry.id);
                if (entry.event.type === 'LOCATION_RESOLVED') {
                    const event = entry.event as LocationResolvedEvent;
                    const snapshot =
                        event.payload.snapshot ??
                        buildFallbackSnapshot(snapshotSourceCore, event.payload.locationId, event.payload.results);
                    const hasActors = snapshot.participants.length > 0 || (event.payload.noblePlayerIds?.length ?? 0) > 0;
                    if (!hasActors) {
                        continue;
                    }
                    appended.push({
                        id: `location:${entry.id}:${event.payload.locationId}`,
                        eventId: entry.id,
                        kind: 'location',
                        round: event.payload.round ?? snapshotSourceCore.round,
                        locationId: event.payload.locationId,
                        results: event.payload.results,
                        noblePlayerIds: event.payload.noblePlayerIds ?? [],
                        snapshot,
                        durationMs: locationStepDurationMs(snapshot),
                    });
                } else if (entry.event.type === 'BATTLE_RESOLVED') {
                    const event = entry.event as BattleResolvedEvent;
                    const fromRound = event.payload.round ?? snapshotSourceCore.round;
                    const nextRound = Math.min(event.payload.nextRound ?? fromRound + 1, 11);
                    const scoreChanges =
                        event.payload.scoreChanges ??
                        buildFallbackScoreChanges(state.core, event.payload.results ?? []);
                    appended.push({
                        id: `round-transition:${entry.id}:${fromRound}->${nextRound}`,
                        eventId: entry.id,
                        kind: 'round-transition',
                        fromRound,
                        nextRound,
                        scoreChanges,
                        gameOver: Boolean(event.payload.gameResult),
                        durationMs: 1450,
                    });
                }
            }

            if (appended.length === 0 && !needsRollback) {
                return current;
            }
            const combined = [...nextSteps, ...appended];
            const needsHeldCore = combined.length > 0;
            return {
                steps: combined,
                heldPreResetCore: needsHeldCore ? snapshotSourceCore : null,
            };
        });
    }, [consumeNew, enabled, rollback.watermark, state]);

    const activeStep = enabled ? (queue.steps[0] ?? null) : null;

    useEffect(() => {
        if (!enabled || !activeStep) {
            stepTrackRef.current = { id: null, startedAt: 0, waitedForFgo: false };
            return;
        }
        const waitingForStepFgo =
            activeStep.kind === 'location' &&
            fgoAnimationPlaying &&
            (fgoActiveLocationId === undefined || fgoActiveLocationId === 'noble' || fgoActiveLocationId === activeStep.locationId);
        if (stepTrackRef.current.id !== activeStep.id) {
            stepTrackRef.current = {
                id: activeStep.id,
                startedAt: Date.now(),
                waitedForFgo: waitingForStepFgo,
            };
        } else if (waitingForStepFgo) {
            stepTrackRef.current.waitedForFgo = true;
        }

        if (waitingForStepFgo) {
            return;
        }

        const elapsed = Date.now() - stepTrackRef.current.startedAt;
        const remaining =
            activeStep.kind === 'location' && stepTrackRef.current.waitedForFgo
                ? FGO_SETTLE_DELAY_MS
                : Math.max(0, activeStep.durationMs - elapsed);

        const timer = window.setTimeout(() => {
            setQueue((current) => advancePresentation(current, activeStep.id));
        }, remaining);
        return () => window.clearTimeout(timer);
    }, [activeStep, enabled, fgoAnimationPlaying, fgoActiveLocationId]);

    useEffect(() => {
        if (!enabled || activeStep?.kind !== 'location') {
            return;
        }
        const waitingForStepFgo =
            fgoAnimationPlaying &&
            (fgoActiveLocationId === undefined || fgoActiveLocationId === 'noble' || fgoActiveLocationId === activeStep.locationId);
        if (activeStep.snapshot.participants.length < 2 || waitingForStepFgo) {
            return;
        }
        if (playedImpactIdsRef.current.has(activeStep.eventId)) {
            return;
        }
        const timer = window.setTimeout(() => {
            playedImpactIdsRef.current.add(activeStep.eventId);
            playSound(FATE_BATTLE_IMPACT);
        }, SOUND_DELAY_MS);
        return () => window.clearTimeout(timer);
    }, [activeStep, enabled, fgoAnimationPlaying, fgoActiveLocationId]);

    const skip = useCallback(() => {
        setQueue({ steps: [], heldPreResetCore: null });
    }, []);

    const locationActive = activeStep?.kind === 'location';
    const displayCore = useMemo(() => {
        if (!enabled || !activeStep || !queue.heldPreResetCore) {
            return state.core;
        }
        if (activeStep.kind === 'location') {
            return queue.heldPreResetCore;
        }
        // 战果轨滑行（round-transition）仍属本回合末结算：保留棋子与场况，下一回合真正开始再撤除。
        const updatedPlayers = Object.fromEntries(
            Object.entries(queue.heldPreResetCore.players).map(([pid, player]) => {
                const live = state.core.players[pid];
                return [
                    pid,
                    live ? { ...player, victoryPoints: live.victoryPoints } : player,
                ];
            }),
        );
        return {
            ...queue.heldPreResetCore,
            players: updatedPlayers,
        };
    }, [activeStep, enabled, queue.heldPreResetCore, state.core]);

    return {
        activeStep,
        resolvingLocationId: activeStep?.kind === 'location' ? activeStep.locationId : null,
        locationActive,
        active: Boolean(activeStep),
        displayCore,
        skip,
    };
}
