import type { BattleResult, FateBattleScoreAdjustedEvent, FateDominationCore, FateGameResult, FatePublicBattleLocationSnapshot, LocationId, PlayerState } from './types';
import { calculateFatePower, calculateFatePowerBreakdown } from './power';
import { hasFateDefeat, normalizeFateRuleState } from './mechanics';
import { fateAbilityUsageKey } from './abilitySource';
import { resolveFatePlayerAbility } from './abilityRegistry';
import { projectFatePlayedCards, projectFateSkillCards } from './playerView';

export function fateBattleOpponents(core: FateDominationCore, playerId: string): string[] {
    const location = core.players[playerId]?.locationId;
    if (location !== 'miyama' && location !== 'shinto') return [];
    return core.battlefield[location].playerIds.filter(id => id !== playerId && !core.players[id].eliminated);
}

export function fatePostBattleScoreEvents(core: FateDominationCore, results: readonly Pick<BattleResult, 'playerId' | 'status' | 'totalVictoryPoints'>[], meta: {
    timestamp: number;
    sourceCommandType?: string;
}): FateBattleScoreAdjustedEvent[] {
    return core.turnOrder.flatMap(playerId => {
        const player = core.players[playerId];
        if (player.eliminated) return [];
        const opponents = fateBattleOpponents(core, playerId);
        const lost = results.some(result => result.playerId === playerId && result.status === 'deferred')
            || (opponents.length > 0 && hasFateDefeat(core, playerId));
        const penalties = lost ? player.activeSkills.flatMap(sourceId => sourceId.split(':')[0] === 'sc_gil_1'
            && player.usedAbilityIds.includes(fateAbilityUsageKey(sourceId, 'action'))
            ? [{ type: 'FATE_BATTLE_SCORE_ADJUSTED' as const, payload: { sourceId, changes: [{ playerId, amount: -5 }] }, ...meta }] : []) : [];
        if (!opponents.length) return penalties;
        const won = results.some(result => result.playerId === playerId && result.status === 'representative-win');
        const phantomHeartBonuses = won && !player.isRevealed
            ? player.activeSkills.flatMap(sourceId => {
                if (sourceId.split(':')[0] !== 'sc_hassan_np' || player.faceDownAttackIds.includes(sourceId)) return [];
                const gained = results.filter(result => result.playerId === playerId && result.status === 'representative-win')
                    .reduce((sum, result) => sum + (result.totalVictoryPoints ?? 0), 0);
                return gained > 0 ? [{
                    type: 'FATE_BATTLE_SCORE_ADJUSTED' as const,
                    payload: { sourceId, changes: [{ playerId, amount: gained }] },
                    ...meta,
                }] : [];
            }) : [];
        return [...penalties, ...player.activeSkills.flatMap(sourceId => {
            const used = player.usedAbilityIds.includes(fateAbilityUsageKey(sourceId, 'battle'));
            if (!used || !resolveFatePlayerAbility(core, playerId, sourceId)?.effects.some(effect => effect.type === 'post-battle-score-per-opponent')) return [];
            const opponentDeductions = won
                ? opponents.flatMap(id => {
                    const loss = Math.min(Math.max(0, core.players[id].victoryPoints), opponents.length);
                    return loss > 0 ? [{ playerId: id, amount: -loss }] : [];
                })
                : [];
            return [{
                type: 'FATE_BATTLE_SCORE_ADJUSTED' as const,
                payload: {
                    sourceId,
                    changes: [{ playerId, amount: opponents.length }, ...opponentDeductions],
                },
                ...meta,
            }];
        }), ...phantomHeartBonuses];
    });
}

export function applyFateBattleScoreAdjustment(core: FateDominationCore, event: FateBattleScoreAdjustedEvent): FateDominationCore {
    const players = { ...core.players };
    for (const { playerId, amount } of event.payload.changes) {
        const player = players[playerId];
        players[playerId] = { ...player, victoryPoints: Math.max(0, player.victoryPoints + amount) };
    }
    return { ...core, players };
}

/** CHM: event and competition VP are shared, personal win rewards are not. */
export function fateLocationResults(core: FateDominationCore, locationId: LocationId,
    powerFor = (id: string) => calculateFatePower(core, id, core.players[id].activeAttackIds)): BattleResult[] {
    if (locationId === 'workshop') return [];
    const location = core.battlefield[locationId];
    const participants = location.playerIds.filter(id => !core.players[id].eliminated);
    const eligible = participants.filter(id => locationId === 'recon' || !hasFateDefeat(core,id));
    const powers = eligible.map(id => ({ id, power: powerFor(id) }));
    const highest = Math.max(...powers.map(item => item.power));
    const winnerCount = powers.filter(item => item.power === highest).length;
    const events = location.eventCards.length ? location.eventCards : locationId === 'recon' ? [] : core.currentEvents[locationId];
    const eventVP = events.reduce((sum, event) => sum + event.victoryPoints, 0);
    const competitionVP = participants.length > 1 ? location.competitionVictoryPoints : 0;
    return powers.map(({ id, power }) => {
        const won = locationId !== 'recon' && power === highest;
        const nemesis = core.players[id].masterId === 'm_kariya' && core.players[id].nemesisPlayerId;
        const nemesisDefeated = nemesis && participants.includes(nemesis) && !powers.some(item => item.id === nemesis && item.power === highest);
        const personalVP = won ? normalizeFateRuleState(core.ruleState).modifiers.reduce((sum, modifier) => sum + (modifier.kind === 'battle-win-reward' && modifier.playerId === id ? modifier.victoryPoints : 0), 0) : 0;
        const nemesisVP = won && nemesisDefeated ? 3 : 0;
        return {
            playerId: id, locationId, power,
            eventVictoryPoints: won ? eventVP : 0,
            competitionVictoryPoints: won ? competitionVP : 0,
            commandSpellVictoryPoints: personalVP,
            nemesisVictoryPoints: nemesisVP,
            totalVictoryPoints: locationId === 'recon' ? 2 : won ? Math.ceil((eventVP + competitionVP) / winnerCount) + personalVP + nemesisVP : 0,
            status: locationId === 'recon' ? 'recon' : won ? 'representative-win' : 'deferred',
        };
    });
}

export function buildFatePublicLocationSnapshot(
    core: FateDominationCore,
    locationId: LocationId,
    results: readonly BattleResult[],
): FatePublicBattleLocationSnapshot {
    const location = core.battlefield[locationId];
    const resultsByPlayer = new Map(results.map(result => [result.playerId, result]));
    const winnerPlayerIds = results.filter(result => result.status === 'representative-win').map(result => result.playerId);
    const outcome = winnerPlayerIds.length > 1 ? 'tie' : winnerPlayerIds.length === 1 ? 'win'
        : results.some(result => result.status === 'recon') ? 'recon' : 'no-winner';
    const copies = normalizeFateRuleState(core.ruleState).copies;
    const eventCards = location.eventCards.length || locationId === 'workshop' || locationId === 'recon'
        ? location.eventCards : core.currentEvents[locationId];
    return {
        outcome,
        winnerPlayerIds,
        eventCardIds: (locationId === 'shinto' && core.shintoEventFaceDown ? eventCards.slice(1) : eventCards).map(card => card.id),
        battlefieldAttacks: (core.battlefieldAttacks ?? []).filter(attack => attack.locationId === locationId),
        participants: location.playerIds.filter(id => !core.players[id].eliminated).map(playerId => {
            const player = core.players[playerId];
            return {
                playerId,
                masterId: player.masterId,
                ...(player.isRevealed ? { servantId: player.servantId } : {}),
                deploymentSlot: player.deploymentSlot,
                secondaryDeploymentSlot: player.secondaryDeploymentSlot,
                defeated: hasFateDefeat(core,player.id),
                power: resultsByPlayer.get(playerId)?.power ?? null,
                ...(resultsByPlayer.has(playerId) ? { powerBreakdown: calculateFatePowerBreakdown(core, playerId, player.activeAttackIds) } : {}),
                playedCards: projectFatePlayedCards(player, null),
                playedSkills: projectFateSkillCards(player, null, copies).flatMap(card => card
                    && player.activeSkills.includes(card.id) && !player.faceDownAttackIds?.includes(card.id) ? [card] : []),
            };
        }),
    };
}

export function fateFinalResult(core: FateDominationCore, results: BattleResult[]): FateGameResult {
    const scores = Object.fromEntries(core.playerIds.map(id => [id, core.players[id].victoryPoints + results.filter(result => result.playerId === id).reduce((sum, result) => sum + result.totalVictoryPoints, 0)]));
    const eligible = core.playerIds.filter(id => !core.players[id].eliminated);
    const excaliburWinner = core.round === 11 && results.find(result => {
        const player = core.players[result.playerId];
        return result.status === 'representative-win' && !player.eliminated && fateExcaliburWasInvoked(player);
    });
    if (excaliburWinner) return { winner: excaliburWinner.playerId, scores, victoryCondition: 'excalibur' };
    const highest = Math.max(...eligible.map(id => scores[id]));
    const tied = eligible.filter(id => scores[id] === highest);
    if (tied.length === 1) return { winner: tied[0], scores };
    const miyamaWinners = tied.filter(id => results.some(result => result.playerId === id && result.locationId === 'miyama' && result.status === 'representative-win'));
    return miyamaWinners.length === 1
        ? { winner: miyamaWinners[0], scores, victoryCondition: 'miyama-tiebreak' }
        : { winners: [], draw: false, scores };
}

export function fateExcaliburWasInvoked(player: PlayerState): boolean {
    return player.servantId === 'servant-saber' && player.activeSkills.some(id =>
        id.split(':')[0] === 'sc_saber_np' && player.usedAbilityIds.includes(fateAbilityUsageKey(id, 'battle')));
}

/** Empty battle still needs a cleanup carrier, never an invented victory. */
export const emptyFateBattleResult = (playerId: string): BattleResult => ({ playerId, locationId: 'workshop', power: 0, eventVictoryPoints: 0, competitionVictoryPoints: 0, totalVictoryPoints: 0, status: 'deferred' });
