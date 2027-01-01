import { eventRegionTarget, isAttackPreview } from '../domain/eventRegionTarget';
import type { QidahenActionChoice, QidahenCore, QidahenHandLimitDiscardSelection } from '../domain/types';
import {
    buildPaymentState, computeQidahenSelectedPaymentValue, getActionChoiceById,
    getQidahenSelectedActionCost, getQidahenSelectedActionPaymentProgress,
} from '../domain/factionActionWindow';
import { getCurrentFactionId } from '../domain/factionTurnAccessors';
import { getExplicitRaidTargetAction } from '../domain/pendingTargetActionBuilder';
import { isQidahenWheelDispatchPaymentPending, QIDAHEN_WHEEL_DISPATCH_PAYMENT_REQUIRED } from '../domain/wheelDispatchPayment';
import { isQidahenWheelRecruitTrainPaymentPending } from '../domain/wheelRecruitTrain';
import type { useQidahenTurnInput } from './useQidahenTurnInput';

type PaymentCards = {
    selectedCardLabels: string[];
    selectedCount: number;
    canConfirm: boolean;
};

export type QidahenHandInteractionView =
    | (PaymentCards & { kind: 'turn-resolution'; discard?: boolean; title: string; selectedUnits: Array<{ label: string; level: number; regionName: string }> })
    | (PaymentCards & { kind: 'wheel-dispatch' })
    | (PaymentCards & { kind: 'wheel-recruit-train'; extraTraining: boolean })
    | (PaymentCards & {
        kind: 'action';
        action: Pick<QidahenActionChoice, 'id' | 'label' | 'cost'>;
        playedCard?: string;
        regionHint?: string;
        raidSourceSelected: boolean;
        raidTarget: { targetRegionName: string; resolutionHint: string } | null;
    })
    | {
        kind: 'hand-limit';
        selection: Pick<QidahenHandLimitDiscardSelection, 'factionName' | 'handCount' | 'handLimit' | 'requiredDiscardCount'> & { pairsLeft?: number };
        selectedCount: number;
        canConfirm: boolean;
    }
    | {
        kind: 'sun-yuanhua';
        title: string;
        requiredCardCount: number;
        selectedCount: number;
        canConfirm: boolean;
    };

/** 只投影当前手牌决策，不保存副本，也不支付或推进游戏状态。 */
export const resolveQidahenHandInteraction = (
    core: QidahenCore,
    actionPaymentPreviewVisible: boolean,
    handLimitDiscardSelection: QidahenHandLimitDiscardSelection | null,
    selectedHandLimitCardIds: readonly string[],
    turnInput?: Pick<ReturnType<typeof useQidahenTurnInput>, 'active' | 'cardIds' | 'selectedCardIds' | 'selectedPieceIds' | 'canConfirm' | 'title'> & { step?: string },
): QidahenHandInteractionView | null => {
    if (turnInput?.active && turnInput.cardIds.length > 0) return {
        kind: 'turn-resolution', discard: turnInput.step === 'maintenance-payment' || turnInput.step === 'chronology-payment', title: turnInput.title, canConfirm: turnInput.canConfirm,
        selectedCount: turnInput.selectedCardIds.length,
        selectedCardLabels: turnInput.selectedCardIds.map(id => core.handCards.find(card => card.id === id)!.label),
        selectedUnits: turnInput.selectedPieceIds.map(id => {
            const piece = core.pieces.find(piece => piece.id === id)!;
            return { label: piece.label, level: piece.level, regionName: core.regions.find(region => region.id === piece.regionId)!.name };
        }),
    };
    const selectedCount = core.selectedPaymentCardIds.length;
    const selectedCardLabels = core.selectedPaymentCardIds.map((cardId) => (
        core.handCards.find((card) => card.id === cardId)?.label ?? cardId
    ));

    if (isQidahenWheelDispatchPaymentPending(core)) {
        return {
            kind: 'wheel-dispatch', selectedCardLabels, selectedCount,
            canConfirm: selectedCount >= QIDAHEN_WHEEL_DISPATCH_PAYMENT_REQUIRED,
        };
    }
    if (isQidahenWheelRecruitTrainPaymentPending(core)) {
        return {
            kind: 'wheel-recruit-train', selectedCardLabels, selectedCount,
            extraTraining: core.wheelRecruitTrainProgress?.paymentPurpose === 'extra',
            canConfirm: selectedCount === 1,
        };
    }

    const action = actionPaymentPreviewVisible && core.selectedActionId
        ? [getActionChoiceById(core.selectedActionId), ...core.actionChoices]
            .find((choice) => choice?.id === core.selectedActionId && choice.cost > 0)
        : null;
    if (action) {
        const payment = buildPaymentState(action.id,
            computeQidahenSelectedPaymentValue(core.handCards, core.selectedPaymentCardIds),
            getQidahenSelectedActionCost(core, action.id),
            getQidahenSelectedActionPaymentProgress(core, action.id));
        const eventTarget=eventRegionTarget(core);
        const attack = action.id==='raid'||isAttackPreview(core);
        const raidTarget = attack
            ? getExplicitRaidTargetAction(core, getCurrentFactionId(core))
            : null;
        return {
            kind: 'action', action: { id: action.id, label: action.label, cost: payment.required },
            selectedCardLabels, selectedCount: payment.selected,
            regionHint:eventTarget?.hint ?? (attack && action.id !== 'raid' ? raidTarget?.targetRegionName ?? (core.regionFocusState.lockedSourceRegionId?'选择进攻目标':'选择出兵地区') : undefined),
            playedCard: core.handCards.find(card=>card.id===core.selectedHandActionCardId)?.label,
            raidSourceSelected: core.regionFocusState.lockedSourceRegionId != null,
            raidTarget: raidTarget ? { targetRegionName: raidTarget.targetRegionName, resolutionHint: raidTarget.resolutionHint } : null,
            canConfirm: (!eventTarget || !!eventTarget.target) && payment.selected >= payment.required && (!attack || raidTarget != null),
        };
    }
    if (handLimitDiscardSelection) {
        return {
            kind: 'hand-limit',
            selection: {
                ...(handLimitDiscardSelection.remainingPlunderPairs ? { pairsLeft: handLimitDiscardSelection.remainingPlunderPairs.length + 1 } : {}),
                factionName: handLimitDiscardSelection.factionName,
                handCount: handLimitDiscardSelection.handCount,
                handLimit: handLimitDiscardSelection.handLimit,
                requiredDiscardCount: handLimitDiscardSelection.requiredDiscardCount,
            },
            selectedCount: selectedHandLimitCardIds.length,
            canConfirm: selectedHandLimitCardIds.length >= handLimitDiscardSelection.requiredDiscardCount,
        };
    }
    const tech = core.sunYuanhuaTechSelection;
    if (tech) {
        return {
            kind: 'sun-yuanhua', title: tech.title, requiredCardCount: tech.requiredCardCount,
            selectedCount: tech.selectedCardIds.length,
            canConfirm: tech.selectedCardIds.length >= tech.requiredCardCount,
        };
    }
    return null;
};
