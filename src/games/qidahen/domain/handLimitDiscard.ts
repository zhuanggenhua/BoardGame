import { discardQidahenHandCards } from './handCardState';
import { updateQidahenTurnLabel } from './turnLabelState';
import type { QidahenCore } from './types';

export function plunderSelection(faction: QidahenCore['factions']['ming'], factionId: keyof QidahenCore['factions'],
    cards: QidahenCore['handCards'], pairCount: number): QidahenCore['handLimitDiscardSelection'] {
    if (pairCount <= 0) return null;
    if (cards.length < pairCount * 2) throw new Error('劫掠抽牌不足以配对');
    const [candidateCardIds, ...remainingPlunderPairs] = Array.from({ length: pairCount }, (_, i) =>
        cards.slice(i * 2, i * 2 + 2).map(c => c.id));
    return { factionId, factionName: faction.name, handLimit: faction.handLimit, handCount: faction.handCount,
        requiredDiscardCount: 1, candidateCardIds, remainingPlunderPairs, selectedCardIds: [] };
}

interface QidahenHandLimitDiscardDependencies {
    updateTurnLabel: (
        state: QidahenCore,
    ) => QidahenCore;
}

export const resolveQidahenHandLimitDiscard = (
    state: QidahenCore,
    timestamp: number,
    dependencies: QidahenHandLimitDiscardDependencies = {
        updateTurnLabel: updateQidahenTurnLabel,
    },
): QidahenCore => {
    const selection = state.handLimitDiscardSelection;
    if (!selection || selection.selectedCardIds.length < selection.requiredDiscardCount) {
        return state;
    }
    const selectedCardIds = selection.selectedCardIds.slice(0, selection.requiredDiscardCount);
    if (selection.remainingPlunderPairs) {
        const kept = selectedCardIds[0];
        if (!selection.candidateCardIds.includes(kept)) return state;
        const [next, ...rest] = selection.remainingPlunderPairs;
        const discarded = selection.candidateCardIds.filter(id => id !== kept);
        const result = discardQidahenHandCards(state, discarded);
        return dependencies.updateTurnLabel({
            ...state, ...result,
            turnPhase: next ? 'hand-limit-discard' : 'action-window',
            handLimitDiscardSelection: next ? {
                ...selection, handCount: result.factions[selection.factionId].handCount,
                candidateCardIds: next, remainingPlunderPairs: rest, selectedCardIds: [],
            } : null,
        });
    }
    return dependencies.updateTurnLabel({
        ...state,
        turnPhase: 'action-window',
        handLimitDiscardSelection: null,
        ...discardQidahenHandCards(state, selectedCardIds),
        actionLog: [
            {
                id: `log-hand-limit-resolved-${timestamp}`,
                faction: selection.factionId,
                text: `${selection.factionName} 已按手牌上限弃掉 ${selectedCardIds.length} 张牌。`,
            },
            ...state.actionLog,
        ].slice(0, 6),
    });
};

export const resolveQidahenHandLimitDiscardInteractionChoice = (
    state: QidahenCore,
    selectedCardIds: readonly string[],
    timestamp: number,
    dependencies: QidahenHandLimitDiscardDependencies = {
        updateTurnLabel: updateQidahenTurnLabel,
    },
): QidahenCore => {
    const selection = state.handLimitDiscardSelection;
    if (!selection) {
        return state;
    }
    const seen = new Set<string>();
    const nextSelectedCardIds = selectedCardIds
        .filter((cardId) => {
            if (seen.has(cardId) || !selection.candidateCardIds.includes(cardId)) {
                return false;
            }
            seen.add(cardId);
            return true;
        })
        .slice(0, selection.requiredDiscardCount);

    return resolveQidahenHandLimitDiscard({
        ...state,
        handLimitDiscardSelection: {
            ...selection,
            selectedCardIds: nextSelectedCardIds,
        },
    }, timestamp, dependencies);
};
