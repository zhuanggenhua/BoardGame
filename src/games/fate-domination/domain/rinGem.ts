import type { RandomFn } from '../../../engine/types';
import { FATE_ATTACK_BY_ID } from '../data';
import { drawFateCards } from './cardDraw';
import { canUseFateAbility } from './mechanics';
import { canPlayAttack } from './movement';
import { changeFateMana } from './mana';
import type { FateDominationCore, FateDominationEvent, UseRinGemCommand } from './types';

export function validateFateRinGem(core: FateDominationCore, command: UseRinGemCommand): string | undefined {
    const player = core.players[command.playerId], payload = command.payload;
    if (!player || player.masterId !== 'm_rin' || !payload || !['mana', 'gandr', 'redraw'].includes(payload.option)) return 'invalidRinGem';
    if (core.phase !== 'action' || core.currentPlayerId !== player.id || player.hasPassedAction) return 'wrongPhase';
    if (!canUseFateAbility(core, player.id, 'action').valid) return 'abilitySuppressed';
    if ((player.rinGems ?? 10) <= 0) return 'invalidRinGem';
    const limit = core.round >= 8 || core.situation.climax ? 3 : 1;
    if ((player.rinGemUses?.[payload.option] ?? 0) >= limit) return 'abilityAlreadyUsed';
    if (payload.option === 'gandr') {
        if (player.hand.some(card => card.definitionId === 'Card_YinQi')) return 'invalidRinGem';
        const attack = canPlayAttack(core, player.id, FATE_ATTACK_BY_ID.Card_YinQi);
        if (!attack.valid) return attack.error;
    }
    if (payload.option === 'redraw') {
        const ids = payload.cardIds;
        if (!Array.isArray(ids) || ids.length < 1 || ids.length > 3 || new Set(ids).size !== ids.length || ids.some(id => !player.hand.some(card => card.id === id) || player.activeAttackIds.includes(id) || player.selectedAttackIds.includes(id))) return 'cardTargetRequired';
    } else if (payload.cardIds !== undefined) return 'invalidRinGem';
    return undefined;
}

export function executeFateRinGem(core: FateDominationCore, command: UseRinGemCommand, random: RandomFn, meta: { timestamp: number; sourceCommandType: string }): FateDominationEvent[] {
    const player = core.players[command.playerId], { option, cardIds } = command.payload;
    const event: FateDominationEvent = { type: 'FATE_RIN_GEM_USED', payload: { playerId: player.id, option,
        ...(option === 'mana' ? { manaGained: changeFateMana(player, 1).mana - player.mana } : {}),
        ...(option === 'gandr' ? { shotId: `${player.id}:rin-gandr:${core.round}:${10 - (player.rinGems ?? 10)}` } : {}),
        ...(option === 'redraw' ? { cardIds } : {}) }, ...meta };
    if (option !== 'redraw') return [event];
    const discarded = player.hand.filter(card => cardIds!.includes(card.id));
    const draw = drawFateCards(player.deck, [...player.discard, ...discarded], discarded.length, random);
    return [event, { type: 'FATE_CARDS_DRAWN', payload: { playerId: player.id, ...draw, allowDuringUnlimitedBladeWorks: true }, ...meta }];
}

export function reduceFateRinGem(core: FateDominationCore, event: Extract<FateDominationEvent, { type: 'FATE_RIN_GEM_USED' }>): FateDominationCore {
    const { playerId, option, cardIds, shotId } = event.payload, player = core.players[playerId];
    const next = { ...player, rinGems: (player.rinGems ?? 10) - 1, rinGemUses: { ...player.rinGemUses, [option]: (player.rinGemUses?.[option] ?? 0) + 1 } };
    if (option === 'mana') Object.assign(next, changeFateMana(player, 1));
    if (option === 'redraw') {
        const discarded = player.hand.filter(card => cardIds?.includes(card.id));
        next.hand = player.hand.filter(card => !cardIds?.includes(card.id));
        next.discard = [...player.discard, ...discarded];
    }
    if (option === 'gandr' && shotId) {
        next.hand = [...player.hand, { id: shotId, definitionId: 'Card_YinQi' }];
        next.activeAttackIds = [...player.activeAttackIds, shotId];
        next.temporaryAttackIds = [...(player.temporaryAttackIds ?? []), shotId];
        next.playedFaceUpAttackThisRound = true;
    }
    return { ...core, players: { ...core.players, [playerId]: next } };
}
