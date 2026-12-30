import { projectArmies } from './armyVisibility';
import type { PlayerId } from '../../../engine/types';
import type {
    QidahenCore,
    QidahenFactionId,
    QidahenHandLimitDiscardSelection,
} from './types';

const resolveViewingFactionId = (
    state: QidahenCore,
    viewingPlayerId: PlayerId,
): QidahenFactionId | null => {
    if (state.factionSelection) {
        return null;
    }
    return (
        (Object.entries(state.factions).find(([, faction]) => faction.playerId === viewingPlayerId)?.[0] as QidahenFactionId | undefined)
        ?? null
    );
};

const maskHandLimitDiscardSelection = (
    selection: QidahenHandLimitDiscardSelection | null,
    viewingFactionId: QidahenFactionId | null,
): QidahenHandLimitDiscardSelection | null => {
    if (!selection || !viewingFactionId || selection.factionId !== viewingFactionId) {
        return null;
    }
    return {
        ...selection,
        candidateCardIds: [...selection.candidateCardIds],
        selectedCardIds: [...selection.selectedCardIds],
    };
};

// 招安方先选接收地及势力，只有出兵方能读取具体兵号。
function projectGrantPardon(selection: QidahenCore['grantPardonSelection'], viewer: QidahenFactionId | null) {
    if (!selection || selection.opponentFactionId === viewer && viewer !== null) return selection;
    return {
        ...selection, sourceTokenId: null, selectedChoiceId: null,
        choices: selection.choices.map(({ sourceTokenId, sourcePieceId, ...choice }, index) => ({
            ...choice, id: `grant-option-${index}`,
        })),
    };
}

export function playerView(state: QidahenCore, viewingPlayerId: PlayerId): Partial<QidahenCore> {
    const viewingFactionId = resolveViewingFactionId(state, viewingPlayerId);
    const visibleHandCards = viewingFactionId
        ? state.handCards
            .filter((card) => card.faction === viewingFactionId)
            .map((card) => ({ ...card }))
        : [];
    const visibleHandCardIdSet = new Set(visibleHandCards.map((card) => card.id));

    const active = viewingFactionId != null && state.currentPlayer === viewingPlayerId;
    return {
        isPlayerView: true,
        factionSelection: state.factionSelection ? { ...state.factionSelection, deployments: undefined } : null,
        fieldOrder: state.fieldOrder?.actor === viewingFactionId ? state.fieldOrder : undefined,
        supplyQueue: viewingFactionId && state.supplyQueue?.[0]?.stack.faction === viewingFactionId ? state.supplyQueue : undefined,
        battleOrders: viewingFactionId && state.battleOrders?.[viewingFactionId]
            ? { [viewingFactionId]: state.battleOrders[viewingFactionId] } : undefined,
        grantPardonSelection: projectGrantPardon(state.grantPardonSelection, viewingFactionId),
        actionLog: state.actionLog.map(entry => entry.publicText && entry.faction !== viewingFactionId
            ? { ...entry, text: entry.publicText } : entry),
        lastSeasonSummary: state.lastSeasonSummary?.privateArmyDetailsFor
            && state.lastSeasonSummary.privateArmyDetailsFor !== viewingFactionId
            ? { ...state.lastSeasonSummary, lines: [] } : state.lastSeasonSummary,
        wheelDispatchProgress: state.wheelDispatchProgress?.attackerFactionId === viewingFactionId
            ? state.wheelDispatchProgress : null,
        gaoDiDispatchSelection: active ? state.gaoDiDispatchSelection : null,
        sunYuanhuaTechSelection: active ? state.sunYuanhuaTechSelection : null,
        recruitSelection: active ? state.recruitSelection : null,
        wheelRecruitTrainProgress: active ? state.wheelRecruitTrainProgress : null,
        pincerAdvanceSelection: state.pincerAdvanceSelection?.factionId === viewingFactionId ? state.pincerAdvanceSelection : null,
        infantryCavalryCombinedSelection: state.infantryCavalryCombinedSelection?.factionId === viewingFactionId ? state.infantryCavalryCombinedSelection : null,
        raidAndAmbushSelection: state.raidAndAmbushSelection?.factionId === viewingFactionId ? state.raidAndAmbushSelection : null,
        feignedRetreatSelection: state.feignedRetreatSelection?.factionId === viewingFactionId ? state.feignedRetreatSelection : null,
        instigateDefectionSelection: state.instigateDefectionSelection?.factionId === viewingFactionId ? {...state.instigateDefectionSelection,following:undefined} : null,
        wuzhenChaohaSelection: state.wuzhenChaohaSelection?.factionId === viewingFactionId ? state.wuzhenChaohaSelection : null,
        ...projectArmies(state, viewingFactionId),
        trainedTroopPieceIdsThisTurn: state.trainedTroopPieceIdsThisTurn.filter(id =>
            state.pieces.some(piece => piece.id === id && piece.faction === viewingFactionId)),
        eventOpponentHandChoiceSelection: state.eventOpponentHandChoiceSelection?.ownerFactionId === viewingFactionId
            ? state.eventOpponentHandChoiceSelection : null,
        factions: {
            ming: { ...state.factions.ming, drawPile: [], discardPile: [] },
            mongol: { ...state.factions.mongol, drawPile: [], discardPile: [] },
            jin: { ...state.factions.jin, drawPile: [], discardPile: [] },
        },
        koreaDrawPile: [],
        chronology: { ...state.chronology, drawPile: state.chronology.drawPile.slice(0, 1) },
        handCards: visibleHandCards,
        selectedPaymentCardIds: state.selectedPaymentCardIds.filter((cardId) => visibleHandCardIdSet.has(cardId)),
        selectedHandActionCardId: state.selectedHandActionCardId && visibleHandCardIdSet.has(state.selectedHandActionCardId)
            ? state.selectedHandActionCardId
            : null,
        handLimitDiscardSelection: maskHandLimitDiscardSelection(state.handLimitDiscardSelection, viewingFactionId),
    };
}
