import type { QidahenCore, QidahenPendingTargetAction } from './types';
import { expandSpecialTroopStacksToCompatPieces } from './troopCompat';

export interface MarriageChoice {
    marriageCardIds?: string[];
    marriagePieceId?: string;
}

export function marriagePieces(core: QidahenCore, pending: QidahenPendingTargetAction) {
    const target = core.regions.find(r => r.id === pending.targetRuntimeRegionId);
    if (!target) return [];
    return expandSpecialTroopStacksToCompatPieces(target.siegeState?.attackerSpecialTroops
        ?? [...target.specialTroops, ...(target.cityState?.specialTroops ?? [])]);
}

// The defender must pay if able. Only infer the answer when there is no choice.
export function resolveMarriageChoice(core: QidahenCore, pending: QidahenPendingTargetAction, choice: MarriageChoice) {
    const defender = pending.defenderFactionId;
    if (defender === 'neutral') return null;
    const cost = pending.defenderPayCost ?? 0;
    const hand = core.handCards.filter(c => c.faction === defender).map(c => c.id);
    if (hand.length >= cost) {
        const ids = choice.marriageCardIds ?? (cost === 0 ? [] : hand);
        if (choice.marriagePieceId != null || !Array.isArray(ids) || ids.length !== cost
            || new Set(ids).size !== cost || ids.some(id => !hand.includes(id))) return null;
        return { pays: true, ids, convert: [] };
    }
    if (choice.marriageCardIds?.length) return null;
    const pieces = marriagePieces(core, pending);
    const convert = choice.marriagePieceId == null ? pieces : pieces.filter(p => p.id === choice.marriagePieceId);
    if (convert.length !== Math.min(1, pieces.length)) return null;
    return { pays: false, ids: [], convert };
}
