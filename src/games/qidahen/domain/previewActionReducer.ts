import { eventRegionRule, isCrossMountains, isAttackPreview } from './eventRegionTarget';
import {
    buildPaymentState,
    computeQidahenSelectedPaymentValue,
    getActionChoiceById,
    getQidahenSelectedActionCost,
    getQidahenSelectedActionPaymentProgress,
} from './factionActionWindow';
import { getCurrentFactionId } from './factionTurnAccessors';
import { getQidahenDirectActionIdForHandCard } from './handCardIdentity';
import { updateQidahenTurnLabel } from './turnLabelState';
import type {
    QidahenCore,
    QidahenEvent,
} from './types';

type QidahenPreviewActionConfirmedEvent = Extract<
    QidahenEvent,
    { type: 'PREVIEW_ACTION_CONFIRMED' }
>;

type QidahenPreviewActionCancelledEvent = Extract<
    QidahenEvent,
    { type: 'PREVIEW_ACTION_CANCELLED' }
>;

interface QidahenPreviewActionConfirmedDependencies {
    updateTurnLabel: (
        state: QidahenCore,
    ) => QidahenCore;
}

export const applyQidahenPreviewAction = (
    state: QidahenCore,
    actionId: string,
    sourceHandCardId: string | null | undefined,
    _timestamp: number,
    dependencies: QidahenPreviewActionConfirmedDependencies = { updateTurnLabel: updateQidahenTurnLabel },
): QidahenCore => {
    const sourceCard = sourceHandCardId
        ? state.handCards.find((card) => (
            card.id === sourceHandCardId
            && card.faction === getCurrentFactionId(state)
            && card.status !== 'disabled'
            && getQidahenDirectActionIdForHandCard(card) === actionId
        ))
        : null;
    const selectedPaymentCardIds = sourceCard ? [sourceCard.id] : [];
    const attack = actionId === 'raid' || isCrossMountains(sourceCard?.cardDefId);
    const nextState: QidahenCore = {
        ...state,
        selectedActionId: actionId,
        confirmedActionId: actionId,
        explicitRegionId: attack || eventRegionRule(sourceCard?.cardDefId) ? null : state.explicitRegionId,
        regionFocusState: attack ? { ...state.regionFocusState, lockedSourceRegionId: null, currentTargetRegionId: null } : state.regionFocusState,
        selectedPaymentCardIds,
        selectedHandActionCardId: sourceCard?.id ?? null,
        grantPardonSelection: null,
        turnPhase: state.turnPhase,
        payment: state.payment,
    };
    return dependencies.updateTurnLabel({
        ...nextState,
        payment: buildPaymentState(
            actionId,
            computeQidahenSelectedPaymentValue(state.handCards, selectedPaymentCardIds),
            getQidahenSelectedActionCost(nextState, actionId),
            getQidahenSelectedActionPaymentProgress(nextState, actionId),
        ),
    });
};

const reduceQidahenPreviewActionCancelled = (
    state: QidahenCore,
    dependencies: QidahenPreviewActionConfirmedDependencies,
): QidahenCore => dependencies.updateTurnLabel({
    ...state,
    regionFocusState: isAttackPreview(state) ? { ...state.regionFocusState, lockedSourceRegionId: null, currentTargetRegionId: null } : state.regionFocusState,
    confirmedActionId: null,
    explicitRegionId: isAttackPreview(state) ? null : state.explicitRegionId,
    selectedPaymentCardIds: [],
    selectedHandActionCardId: null,
    payment: buildPaymentState(state.selectedActionId, 0),
});

export const resolveQidahenPreviewActionConfirmedEvent = (
    state: QidahenCore,
    event: QidahenPreviewActionConfirmedEvent,
    dependencies: QidahenPreviewActionConfirmedDependencies = {
        updateTurnLabel: updateQidahenTurnLabel,
    },
): QidahenCore => getActionChoiceById(event.payload.actionId)
    ? applyQidahenPreviewAction(
        state,
        event.payload.actionId,
        event.payload.sourceHandCardId,
        event.timestamp,
        dependencies,
    )
    : {
        ...state,
        actionWheelPosition: event.payload.actionId,
    };

export const resolveQidahenPreviewActionCancelledEvent = (
    state: QidahenCore,
    _event: QidahenPreviewActionCancelledEvent,
    dependencies: QidahenPreviewActionConfirmedDependencies = {
        updateTurnLabel: updateQidahenTurnLabel,
    },
): QidahenCore => reduceQidahenPreviewActionCancelled(
    state,
    dependencies,
);
