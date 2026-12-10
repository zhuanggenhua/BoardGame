import type { BattlefieldState, LocationId, PlayerState } from './types';

/** 死之艺术是御主持有的可反复激活牌，关闭后仍保留在技能区。 */
export function fateArtOfDeathId(player: PlayerState): string | undefined {
    if (player.masterId !== 'm_ryuunosuke') return undefined;
    return player.skills.find(skill => skill.isMasterSkill && skill.id.split(':')[0] === 's2')?.id;
}

export function activateFateArtOfDeath(player: PlayerState): PlayerState {
    const id = fateArtOfDeathId(player);
    if (!id || player.activeSkills.includes(id) || player.eliminated) return player;
    return { ...player, activeSkills: [...player.activeSkills, id] };
}

export function fateHeavenDressId(player: PlayerState): string | undefined {
    if (player.masterId !== 'm_iliya') return undefined;
    return player.skills.find(skill => skill.isMasterSkill && skill.id.split(':')[0] === 's4')?.id;
}

export function recordHeavenDressPresence(players: Record<string, PlayerState>, battlefield: Record<LocationId, BattlefieldState>): Record<string, PlayerState> {
    const next = { ...players };
    for (const player of Object.values(players)) {
        if (player.masterId !== 'm_iliya' || player.eliminated || (player.locationId !== 'miyama' && player.locationId !== 'shinto')) continue;
        const others = battlefield[player.locationId].playerIds.filter(id => id !== player.id && !players[id]?.eliminated);
        next[player.id] = { ...player, heavenDressMetPlayerIds: [...new Set([...(player.heavenDressMetPlayerIds ?? []), ...others])] };
    }
    return next;
}
