import type { RandomFn } from '../../../engine/types';
import type { Opportunity, TimingPoint } from '../../../engine/TimingOpportunity';
import { fateAttackManaCost, resolveFateAttack } from './attackSelection';
import { drawFateCards } from './cardDraw';
import { canPlayAttack } from './movement';
import { canPayFateMana } from './mana';
import type { AttacksConfirmedEvent, FateDominationCore, FateDominationEvent } from './types';

export function fateWaterSelectionCost(core: FateDominationCore, playerId: string, cards: unknown): number | undefined {
    if (!Array.isArray(cards) || cards.length > 3) return undefined;
    const player = core.players[playerId];
    if (!player) return undefined;
    const seen = new Set<string>();
    let cost = 0;
    for (const item of cards) {
        if (!item || typeof item !== 'object' || typeof item.cardId !== 'string'
            || !['力量', '迅捷'].includes(item.type) || seen.has(item.cardId)) return undefined;
        seen.add(item.cardId);
        const attack = resolveFateAttack(player, item.cardId);
        if (!attack || attack.kind !== 'hand' || player.activeAttackIds.includes(item.cardId)
            || !['魔法', '魔术'].includes(attack.definition.type ?? '')
            || !canPlayAttack(core, playerId, { ...attack.definition, type: item.type }).valid) return undefined;
        cost += fateAttackManaCost(player, item.cardId) ?? Infinity;
    }
    return canPayFateMana(player, cost) ? cost : undefined;
}

/** 水魔仅在同一次打出中有另一张明置魔术攻击时抽牌。 */
export function fateGillesWaterDrawOpportunities(event: AttacksConfirmedEvent, timing: TimingPoint, core: FateDominationCore, random: RandomFn | undefined): Opportunity[] {
    const { playerId, cardIds, faceDownIds = [] } = event.payload;
    const player = core.players[playerId];
    const skillId = cardIds.find(id => id.split(':')[0] === 'sc_gilles_1' && player.activeSkills.includes(id));
    if (!skillId || !cardIds.some(id => {
        if (id === skillId || faceDownIds.includes(id)) return false;
        const type = resolveFateAttack(player, id)?.definition.type?.split('/') ?? [];
        return type.includes('魔法') || type.includes('魔术');
    })) return [];
    if (!random) throw new Error('Fate Gilles water draw requires the authoritative random source');
    const drawEvent: FateDominationEvent = {
        type: 'FATE_CARDS_DRAWN', payload: { playerId, ...drawFateCards(player.deck, player.discard, 1, random) },
        sourceCommandType: 'CONFIRM_ATTACK', timestamp: event.timestamp,
    };
    return [{
        id: `fate:gilles-water-draw:${core.round}:${playerId}:${skillId}`, timing,
        sourceRef: { kind: 'ability', id: skillId, ownerId: playerId, controllerId: playerId },
        controllerId: playerId, class: 'mandatory', condition: true,
        resolution: { type: 'events', events: [drawEvent] }, visibility: { scope: 'public' },
    }];
}
