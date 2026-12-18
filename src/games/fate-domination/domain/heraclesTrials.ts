import { hasFateDefeat } from './mechanics';
import type { BattleResult, FateDominationCore, FateDominationEvent } from './types';

type TrialEvent = Extract<FateDominationEvent, { type: 'FATE_HERACLES_TRIAL' }>;

export function fateHeraclesTrialEvents(core: FateDominationCore, results: readonly BattleResult[], meta: { timestamp: number; sourceCommandType?: string }): TrialEvent[] {
    return core.turnOrder.flatMap(playerId => {
        const player = core.players[playerId];
        const locationId = player.locationId;
        if (player.eliminated || (locationId !== 'miyama' && locationId !== 'shinto')) return [];
        const won = results.some(result => result.playerId === playerId && result.locationId === locationId && result.status === 'representative-win');
        const lost = hasFateDefeat(core, playerId) || results.some(result => result.playerId === playerId && result.locationId === locationId && result.status === 'deferred');
        if (won || !lost) return [];
        const winners = results.filter(result => result.locationId === locationId && result.status === 'representative-win').map(result => result.playerId);
        return player.activeSkills.filter(id => /^sc_herc_[123]$/.test(id.split(':')[0])).map(sourceId => ({
            type: 'FATE_HERACLES_TRIAL' as const, payload: { playerId, sourceId, winnerPlayerIds: winners }, ...meta,
        }));
    });
}

export function applyFateHeraclesTrial(core: FateDominationCore, event: TrialEvent): FateDominationCore {
    const { playerId, sourceId, winnerPlayerIds } = event.payload;
    const player = core.players[playerId];
    if (!player?.activeSkills.includes(sourceId)) return core;
    const players = { ...core.players, [playerId]: { ...player, victoryPoints: player.victoryPoints + 3,
        skills: player.skills.filter(skill => skill.id !== sourceId).map(skill => /^sc_herc_[123]$/.test(skill.id.split(':')[0]) ? { ...skill, power: (skill.power ?? 0) + 3 } : skill),
        activeSkills: player.activeSkills.filter(id => id !== sourceId), revealedSkillIds: player.revealedSkillIds.filter(id => id !== sourceId),
    } };
    let results = core.resolvedResults;
    for (const winnerId of winnerPlayerIds) {
        const winner = players[winnerId];
        const bankLoss = Math.min(3, winner.victoryPoints);
        players[winnerId] = { ...winner, victoryPoints: winner.victoryPoints - bankLoss };
        let remaining = 3 - bankLoss;
        results = results.map(result => {
            if (!remaining || result.playerId !== winnerId || result.locationId !== player.locationId || result.status !== 'representative-win') return result;
            const loss = Math.min(remaining, result.totalVictoryPoints);
            remaining -= loss;
            return { ...result, totalVictoryPoints: result.totalVictoryPoints - loss };
        });
    }
    return { ...core, players, resolvedResults: results };
}
