import { fateAbilityUsageKey } from './abilitySource';
import { hasFateDefeat } from './mechanics';
import type { BattleResult, FateDominationCore } from './types';

/** Players who activated Angra's action ability this round. */
export function fateAngraRecipients(core: FateDominationCore): string[] {
    return core.turnOrder.filter(id => core.players[id].activeSkills.some(skillId =>
        skillId.split(':')[0] === 'sc_angra_1'
        && core.players[id].usedAbilityIds.includes(fateAbilityUsageKey(skillId, 'action'))));
}

/** Winners at the loser's battlefield are the only eligible theft targets. */
export function fateAngraWinners(core: FateDominationCore, results: readonly BattleResult[], playerId: string): string[] {
    const player = core.players[playerId];
    const lost = results.some(result => result.playerId === playerId && result.status === 'deferred') || hasFateDefeat(core, playerId);
    if (!lost) return [];
    return results.filter(result => result.locationId === player.locationId && result.status === 'representative-win' && result.playerId !== playerId)
        .map(result => result.playerId);
}

export function fateAngraDiscardCount(core: FateDominationCore, playerId: string): number {
    return Math.min(4, core.players[playerId].hand.length);
}
