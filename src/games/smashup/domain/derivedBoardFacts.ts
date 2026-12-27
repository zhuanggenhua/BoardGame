import type { MatchState, RandomFn } from '../../../engine/types';
import { HAND_LIMIT, SU_EVENTS, getCurrentPlayerId, type SmashUpCore, type SmashUpEvent } from './types';
import { getEffectivePower } from './ongoingModifiers';
import { collectTriggers, hasRegisteredTrigger, isBaseAbilitySuppressed } from './ongoingEffects';
import { collectExtendedBaseAbilityTriggers } from './baseAbilityQueue';
import { createAbilityRuntimeContinuation, createEffectProgram } from './abilityRuntime';

import { grantedAbility } from './grantedAbility';

type PowerSnapshot = { uid: string; power: number }[];
function snapshotObservedPowers(core: SmashUpCore): PowerSnapshot {
    return core.bases.flatMap((base, baseIndex) => base.minions
        .filter(minion => hasRegisteredTrigger(grantedAbility(core, minion) ?? minion.defId, 'onMinionPowerChanged'))
        .map(minion => ({ uid: minion.uid, power: getEffectivePower(core, minion, baseIndex) })));
}

function collectPowerChanges(before: PowerSnapshot, state: MatchState<SmashUpCore>, random: RandomFn, now: number): SmashUpEvent[] {
    const core = state.core;
    const oldPowers = new Map(before.map(entry => [entry.uid, entry.power]));
    const events: SmashUpEvent[] = [];
    for (const [baseIndex, base] of core.bases.entries()) {
        for (const minion of base.minions) {
            if (!hasRegisteredTrigger(grantedAbility(core, minion) ?? minion.defId, 'onMinionPowerChanged')) continue;
            const oldPower = oldPowers.get(minion.uid);
            if (oldPower === undefined) continue; // Entry is not a power change.
            const power = getEffectivePower(core, minion, baseIndex);
            if (oldPower === power) continue;
            const sourceEventId = `power-change:${now}:${minion.uid}:${oldPower}:${power}:${core.triggerQueue?.length ?? 0}`;
            const queued = collectTriggers(core, 'onMinionPowerChanged', { state: core, matchState: state, playerId: minion.controller,
                baseIndex, triggerMinion: minion, triggerMinionUid: minion.uid, triggerMinionDefId: minion.defId, triggerMinionPower: power,
                sourceEventId, random, now });
            if (queued) events.push(queued);
        }
    }
    return events;
}

const observePowerBatch = createEffectProgram<{
    before: PowerSnapshot; matchState: MatchState<SmashUpCore>; random: RandomFn; now: number;
}, SmashUpCore, SmashUpEvent>(ctx => ({
    events: collectPowerChanges(ctx.before, ctx.matchState, ctx.random, ctx.now),
}), { stableId: 'smashup:observe-simultaneous-power-changes:v1' });

/** Append after all moves in the batch. Only its before-values are snapshotted;
 * the continuation always observes the committed live board, including redirects. */
export function completeSimultaneousPowerObservation(state: MatchState<SmashUpCore>, random: RandomFn, now: number): SmashUpEvent {
    return createAbilityRuntimeContinuation({ before: snapshotObservedPowers(state.core), matchState: state, random, now }, observePowerBatch).createEvent(now);
}

/** Discover board facts only after the event has committed. The old state is used solely for comparison. */
export function collectDerivedBoardFacts(previous: MatchState<SmashUpCore>, state: MatchState<SmashUpCore>, event: SmashUpEvent, random: RandomFn): SmashUpEvent[] {
    const core = state.core;
    const events: SmashUpEvent[] = [];
    if (event.type === SU_EVENTS.ONGOING_ATTACHED && event.payload.targetType === 'minion') {
        const { targetBaseIndex, targetMinionUid, cardUid, defId, ownerId, sourcePlayerId } = event.payload;
        const formerHost = previous.core.bases[targetBaseIndex]?.minions.find(m => m.uid === targetMinionUid);
        const host = core.bases[targetBaseIndex]?.minions.find(m => m.uid === targetMinionUid);
        if (host?.attachedActions.some(a => a.uid === cardUid) && !formerHost?.attachedActions.some(a => a.uid === cardUid) && !isBaseAbilitySuppressed(core, targetBaseIndex)) {
            const sourceEventId = `attachment:${cardUid}:${targetMinionUid}:${event.timestamp}`;
            const queued = collectExtendedBaseAbilityTriggers({ core, matchState: state, timing: 'onOngoingAttached', ownerPlayerId: sourcePlayerId ?? ownerId,
                baseIndex: targetBaseIndex, actionTargetBaseIndex: targetBaseIndex, actionTargetType: 'minion', actionTargetMinionUid: targetMinionUid,
                triggerCardUid: cardUid, triggerCardDefId: defId, triggerCardOwnerId: ownerId, sourceEventId, now: event.timestamp });
            if (queued) events.push(queued);
        }
    }
    if (state.sys.phase === 'playCards' && previous.sys.phase === 'playCards') {
        const playerId = getCurrentPlayerId(core);
        const before = previous.core.players[playerId]?.hand.length ?? 0;
        const after = core.players[playerId]?.hand.length ?? 0;
        if (before < HAND_LIMIT && after >= HAND_LIMIT && core.players[playerId].hand.some(card => hasRegisteredTrigger(card.defId, 'onHandLimitReached'))) {
            const queued = collectTriggers(core, 'onHandLimitReached', { state: core, matchState: state, playerId,
                sourceEventId: `hand-limit:${playerId}:${event.timestamp}:${core.triggerQueue?.length ?? 0}`, now: event.timestamp, random });
            if (queued) events.push(queued);
        }
    }
    if (event.type === SU_EVENTS.MINION_MOVED && event.payload.deferPowerObservation) return events;
    events.push(...collectPowerChanges(snapshotObservedPowers(previous.core), state, random, event.timestamp));
    return events;
}
