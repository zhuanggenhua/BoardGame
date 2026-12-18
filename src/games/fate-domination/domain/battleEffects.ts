import type { RandomFn } from '../../../engine/types';
import type { BattleResult, FateDominationCore, FateDominationEvent, LocationId } from './types';
import { hasFateDefeat } from './mechanics';

/** Effects that inspect the settled power ranking before the location winner is fixed. */
export function fatePostPowerDefeatEvents(
    core: FateDominationCore,
    locationId: LocationId,
    results: readonly BattleResult[],
    meta: { timestamp: number; sourceCommandType?: string },
): FateDominationEvent[] {
    if (locationId !== 'miyama' && locationId !== 'shinto') return [];
    const participants = core.battlefield[locationId].playerIds.filter(playerId => !core.players[playerId]?.eliminated);
    if (participants.length < 3) return [];
    const powerByPlayerId = new Map(results.map(result => [result.playerId, result.power]));
    return participants.flatMap(playerId => {
        const player = core.players[playerId];
        const sourceIds = player.activeSkills.filter(sourceId => sourceId.split(':')[0] === 'sc_hassan_1'
            && !player.faceDownAttackIds.includes(sourceId));
        const ownPower = powerByPlayerId.get(playerId);
        if (ownPower === undefined || !sourceIds.length) return [];
        const opponents = participants.filter(id => id !== playerId).map(id => ({ playerId: id, power: powerByPlayerId.get(id) }));
        if (opponents.some(opponent => opponent.power === undefined)) return [];
        const highestPower = Math.max(...opponents.map(opponent => opponent.power!));
        if (ownPower >= highestPower || opponents.some(opponent => opponent.power! > ownPower && opponent.power !== highestPower)) return [];
        const defeatedPlayerIds = opponents.filter(opponent => opponent.power === highestPower).map(opponent => opponent.playerId);
        return sourceIds.flatMap(sourceId => defeatedPlayerIds.map(targetPlayerId => ({
            type: 'FATE_DEFEAT_DECLARED' as const,
            payload: {
                playerId: targetPlayerId,
                sourceId,
                direct: false,
                markerId: `${core.round}:${sourceId}:assassinate:${targetPlayerId}`,
            },
            ...meta,
        })));
    });
}

/** Yellow Rose chooses its victim skill while the battle result is still the authoritative fact. */
export function fateYellowRoseRemovalEvents(
    core: FateDominationCore,
    results: readonly BattleResult[],
    random: RandomFn,
    meta: { timestamp: number; sourceCommandType?: string },
): FateDominationEvent[] {
    return core.turnOrder.flatMap(playerId => {
        const player = core.players[playerId];
        const locationId = player.locationId;
        if ((locationId !== 'miyama' && locationId !== 'shinto') || player.eliminated) return [];
        const yellowIds = player.activeSkills.filter(sourceId => sourceId.split(':')[0] === 'sc_diarmuid_1'
            && !player.faceDownAttackIds.includes(sourceId));
        const won = results.some(result => result.playerId === playerId && result.locationId === locationId && result.status === 'representative-win');
        if (!won || !yellowIds.length) return [];
        const defeated = core.battlefield[locationId].playerIds.filter(id => id !== playerId && !core.players[id].eliminated
            && (hasFateDefeat(core, id) || results.some(result => result.locationId === locationId && result.playerId === id && result.status === 'deferred')));
        return defeated.flatMap(targetId => {
            const target = core.players[targetId];
            const candidates = target.skills.filter(skill => !target.activeSkills.includes(skill.id));
            const removed = random.shuffle(candidates)[0];
            if (!removed) return [];
            return [{
                type: 'FATE_YELLOW_ROSE_SKILL_REMOVED' as const,
                payload: { playerId, targetPlayerId: target.id, skillId: removed.id },
                ...meta,
            }];
        });
    });
}

/** Medea retrieves her own removed Rule Breaker only after losing the battle. */
export function fateMedeaRuleBreakerRecoveryEvents(
    core: FateDominationCore,
    results: readonly BattleResult[],
    meta: { timestamp: number; sourceCommandType?: string },
): FateDominationEvent[] {
    return core.turnOrder.flatMap(playerId => {
        const player = core.players[playerId];
        const locationId = player.locationId;
        if ((locationId !== 'miyama' && locationId !== 'shinto') || player.eliminated) return [];
        const activeSource = player.activeSkills.some(sourceId => sourceId.split(':')[0] === 'sc_medea_1'
            && !player.faceDownAttackIds.includes(sourceId));
        const lost = results.some(result => result.playerId === playerId && result.locationId === locationId && result.status === 'deferred');
        const ruleBreaker = player.removedSkills?.find(skill => skill.id.split(':')[0] === 'sc_medea_np');
        return activeSource && lost && ruleBreaker ? [{
            type: 'FATE_MEDEA_RULE_BREAKER_RECOVERED' as const,
            payload: { playerId, skillId: ruleBreaker.id },
            ...meta,
        }] : [];
    });
}
