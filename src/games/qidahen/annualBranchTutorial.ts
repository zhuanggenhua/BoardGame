import { getQidahenHandLimitDiscardSelectionForCore } from './domain/interactionSelectionAccessors';
import { getQidahenTurnResolutionFrame } from './domain/turnResolutionOpportunities';
import { buildQidahenTurnChoice } from './domain/turnResolutionChoices';
import type { MatchState, TutorialStepSnapshot } from '../../engine/types';
import type { QidahenCore } from './domain/types';
import { getQidahenRecruitTrainMapInput } from './ui/recruitTrainMapInput';
import { getQidahenWheelRecruitTrainChoices } from './domain/wheelRecruitTrain';

const cavalryId = 'ming-post-sarhu-1619-liaobei-cavalry-cavalry-lv1__compat__1';
const artilleryId = 'ming-post-sarhu-1619-liaobei-regular-artillery-lv1__compat__1';

/** 在实际局面中寻找先前军屯的部队；其 ID 包含真实事件时间，不能写死。 */
export function resolveAnnualBranchTutorialStep(state: MatchState<QidahenCore>, step: TutorialStepSnapshot): TutorialStepSnapshot {
    const core = state.core;
    if (step.id === 'training-practice' && core.wheelRecruitTrainProgress) {
        const progress = core.wheelRecruitTrainProgress;
        const choices = getQidahenWheelRecruitTrainChoices(core);
        if (progress.phase === 'payment') return { ...step, allowedTargets: undefined,
            allowedCommands: core.selectedPaymentCardIds.length ? ['CONFIRM_WHEEL_RECRUIT_TRAIN_PAYMENT'] : ['SELECT_PAYMENT_CARD'],
            content: 'game-qidahen:tutorial.annual.steps.training-practice-payment', highlightTarget: 'qidahen-hand-zone', tooltipAnchorTarget: undefined };
        if (progress.phase === 'choose-action') {
            const preferredId = progress.actionsCompleted < 3 ? 'action:train' : progress.actionsCompleted < 4 ? 'action:recruit' : 'finish';
            const choice = choices.find(item => item.id === preferredId) ?? choices.find(item => item.id === 'action:recruit') ?? choices[0];
            return { ...step, content: progress.actionsCompleted >= 4
                ? `game-qidahen:tutorial.annual.steps.${choices.some(item => item.id === 'extra-training') ? 'training-practice-complete' : 'training-practice-finish'}`
                : 'game-qidahen:tutorial.annual.steps.training-practice-action',
                allowedTargets: choice ? [choice.id] : undefined, highlightTarget: 'qidahen-wheel-recruit-train-selection',
                tooltipAnchorTarget: 'qidahen-wheel-recruit-train-selection' };
        }
        const input = getQidahenRecruitTrainMapInput(core);
        if (progress.phase === 'choose-recruit-kind') {
            return {...step,content:'game-qidahen:tutorial.annual.steps.training-recruit-kind',allowedTargets:choices.map(c=>c.id),
                highlightTarget:'qidahen-wheel-recruit-train-selection',tooltipAnchorTarget:'qidahen-wheel-recruit-train-selection'};
        }
        if (progress.phase === 'replace-recruit') {
            const candidate = choices.find(c => c.regionId !== progress.recruitDestination && c.pieceId?.includes('recruit')) ?? choices[0];
            return { ...step, content: 'game-qidahen:tutorial.annual.steps.training-replace',
                allowedTargets: undefined, recommendedTargets: candidate ? [candidate.id] : undefined,
                highlightTarget: 'qidahen-wheel-recruit-train-selection', tooltipAnchorTarget: 'qidahen-wheel-recruit-train-selection', tooltipMaxWidth: 240 };
        }
        if (progress.phase === 'choose-recruit-target') {
            const regionId = input.regionIds.includes('city-region-15-liaodong') ? 'city-region-15-liaodong' : input.regionIds[0];
            return { ...step, content: 'game-qidahen:tutorial.annual.steps.training-practice-recruit',
                allowedTargets: regionId ? [`recruit:${regionId}`] : undefined,
                highlightTarget: regionId ? `qidahen-map-region-focus-${regionId}` : 'qidahen-wheel-recruit-train-selection',
                tooltipAnchorTarget: 'qidahen-wheel-recruit-train-selection', tooltipMaxWidth: 230 };
        }
        const preferred = progress.actionsCompleted === 0 ? artilleryId : progress.actionsCompleted === 1
            ? core.pieces.find(piece => piece.sourceStackId.startsWith('ming-farm-') && piece.troopKind === 'infantry')?.id : cavalryId;
        const preferredToken = preferred ? core.mapTokens.find(token => token.pieceId === preferred)?.id : undefined;
        const tokenId = preferredToken && input.tokenIds.includes(preferredToken) ? preferredToken : input.tokenIds[0];
        const token = tokenId ? core.mapTokens.find(item => item.id === tokenId) : undefined;
        const choice = token?.regionId ? input.choiceFor(token.regionId, token.id) : undefined;
        return { ...step, content: 'game-qidahen:tutorial.annual.steps.training-fallback', allowedTargets: choice ? [choice.id] : undefined,
            highlightTarget: token?.regionId ? `qidahen-map-region-focus-${token.regionId}` : 'qidahen-wheel-recruit-train-selection',
            tooltipAnchorTarget: 'qidahen-wheel-recruit-train-selection', tooltipMaxWidth: 220 };
    }
    if (step.id === 'opponent-retreat' && state.sys.interaction?.current) {
        return { ...step, aiActions: [{ commandType: 'SYS_INTERACTION_RESPOND', playerId: state.sys.interaction.current.playerId,
            payload: { optionId: 'rear-guard' }, waitForBoardSyncAfter: true }] };
    }
    const farm = core.pieces.find(piece => piece.faction === 'ming' && piece.sourceStackId.startsWith('ming-farm-') && piece.troopKind === 'infantry');
    const tokenFor = (id: string) => core.mapTokens.find(token => token.pieceId === id)?.id;
    if (step.id === 'hand-limit' || step.id === 'recovery-hand-limit') {
        const limit = getQidahenHandLimitDiscardSelectionForCore(core, state.sys.interaction?.current);
        if (!limit) return step;
        const prefer = ['hand-1', 'deck-ming-5', 'deck-ming-6', 'deck-ming-7', 'deck-ming-8', 'deck-ming-9'];
        const ids = limit.candidateCardIds;
        const recommendedTargets = [...new Set([...prefer.filter(id => ids.includes(id)), ...ids])]
            .slice(0, limit.requiredDiscardCount);
        return { ...step, allowedTargets: undefined, recommendedTargets, tooltipAnchorTarget: 'qidahen-hand-interaction-tray' };
    }
    // 玩家可以弃掉原定教学牌。后续引导只指向此时仍在手中的合法牌。
    if (step.id === 'upgrade-payment') {
        const cards = core.handCards.filter(c => c.faction === 'ming' && c.status !== 'disabled' && c.id !== core.selectedHandActionCardId);
        const card = cards.find(c => c.id === 'deck-ming-10') ?? cards.find(c => c.cardKind !== 'tactic') ?? cards[0];
        if (card) return { ...step, allowedTargets: undefined, recommendedTargets: [card.id],
            highlightTarget: 'qidahen-hand-card-' + card.id, tooltipAnchorTarget: 'qidahen-hand-guide-' + card.id,
            advanceOnEvents: [{ type: 'PAYMENT_CARD_SELECTED' }] };
    }
    if (['upgrade-card', 'dispatch-payment', 'maintenance-first-card', 'maintenance-second-card'].includes(step.id)) {
        const frame = getQidahenTurnResolutionFrame(state)?.metadata.qidahenTurn;
        const choices = frame && buildQidahenTurnChoice(core, frame);
        const candidates = choices?.candidates.filter(c => !c.disabled).map(c => c.id) ?? [];
        const preferred = step.allowedTargets?.[0];
        if (frame?.step === 'maintenance-payment' && step.id.startsWith('maintenance-')) {
            const recommended = preferred && candidates.includes(preferred) ? preferred : candidates[0];
            return { ...step, allowedTargets: undefined, recommendedTargets: recommended ? [recommended] : [],
                tooltipAnchorTarget: 'qidahen-hand-interaction-tray' };
        }
        if (preferred && candidates.includes(preferred)) return step;
        const upgrade = step.id === 'upgrade-card';
        const card = core.handCards.find(c => c.faction === 'ming' && (!upgrade || c.cardKind === 'armament')
            && candidates.includes(upgrade ? 'hand-card:' + c.id : c.id));
        if (card) return { ...step, allowedTargets: [upgrade ? 'hand-card:' + card.id : card.id],
            content: upgrade ? '选择「' + card.label + '」进行研发。' : step.content,
            highlightTarget: 'qidahen-hand-card-' + card.id, tooltipAnchorTarget: 'qidahen-hand-guide-' + card.id };
    }
    if (step.id === 'training-move' && state.sys.tutorial.selectedBranch === 'recovery') return { ...step,
        content: 'game-qidahen:tutorial.annual.steps.training-move-recovery',
        highlightTarget:'qidahen-wheel-move-move-3-all-opponents',
        allowedTargets: ['move-3-all-opponents'], advanceOnEvents: [{ type: 'WHEEL_MOVE_EXECUTED', match: { moveId: 'move-3-all-opponents' } }] };
    if (step.id === 'recruit-troops' && core.explicitRegionId) {
        return { ...step, highlightTarget: `qidahen-map-region-focus-${core.explicitRegionId}` };
    }
    if (step.id === 'dispatch-troops' && farm) {
        const tokenId = tokenFor(farm.id);
        return { ...step, allowedTargets: [farm.id, cavalryId, artilleryId],
            tooltipAnchorTarget: tokenId ? `qidahen-map-token-${tokenId}` : step.tooltipAnchorTarget };
    }
    if (['training-target', 'training-second-target', 'training-third-target'].includes(step.id)) {
        const input = getQidahenRecruitTrainMapInput(core);
        const preferred = step.id === 'training-target' ? artilleryId : step.id === 'training-second-target' ? farm?.id : cavalryId;
        const tokenId = (preferred && tokenFor(preferred) && input.tokenIds.includes(tokenFor(preferred)!) ? tokenFor(preferred) : input.tokenIds[0]);
        const token = tokenId ? core.mapTokens.find(item => item.id === tokenId) : undefined;
        const choice = token?.regionId ? input.choiceFor(token.regionId, token.id) : undefined;
        if (token && choice) return { ...step, allowedTargets: [choice.id],
            advanceOnEvents: [{ type: 'WHEEL_RECRUIT_TRAIN_CHOICE_RESOLVED' }],
            highlightTarget: `qidahen-map-region-focus-${token.regionId}`, tooltipAnchorTarget: `qidahen-map-token-${token.id}`,
            ...(token.pieceId !== preferred ? { content: 'game-qidahen:tutorial.annual.steps.training-fallback' } : {}) };
    }
    if (step.id === 'training-payment') {
        const card = core.handCards.find(item => item.faction === 'ming');
        if (card) return { ...step, advanceOnEvents: [{ type: 'PAYMENT_CARD_SELECTED' }], allowedTargets: [card.id], highlightTarget: `qidahen-hand-card-${card.id}`,
            tooltipAnchorTarget: `qidahen-hand-guide-${card.id}` };
    }
    return step;
}
