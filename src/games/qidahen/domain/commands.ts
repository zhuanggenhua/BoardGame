import { openingRoster } from './setupTroopChoices';
import { shelterChoices } from './passDefense';
import { canOrder } from './sealedTactics';
import { reinforcePass, hasCityDefense } from './passDefense';
import { resolveMarriageChoice } from './marriageDecision';
import { getDefenderCavalryEvasion } from './pendingBattleCombatSupport';
import { isQidahenBattlePieceSelectionValid } from './battlePieceSelection';
import { getQidahenTurnResolutionFrame } from './turnResolutionOpportunities';
import { isQidahenTurnChoiceSelectionValid } from './turnResolutionChoices';
import { QIDAHEN_TURN_RESOLUTION_CHOICE } from './turnResolutionTypes';
import type { Command, MatchState, ValidationResult } from '../../../engine/types';
import type { InteractionDescriptor } from '../../../engine/systems/InteractionSystem';
import type { QidahenCommand, QidahenCore } from './types';
import { hasUpgradableArmament } from './armamentLowFidelity';
import { getQidahenDriveTigerConsentSelectionForCore, getQidahenEventCharacterTargetSelectionForCore, getQidahenEventOpponentHandChoiceSelectionForCore, getQidahenDiplomacySelectionForCore, getQidahenGrantPardonSelectionForCore, getQidahenHandLimitDiscardSelectionForCore, getQidahenInternalDispatchSelectionForCore, getQidahenKhanEdictSelectionForCore, getQidahenMaShiTradeSelectionForCore, getQidahenPendingTargetActionForCore, getQidahenPostBattleSelectionForCore, getQidahenRecruitSelectionForCore } from './interactionSelectionAccessors';
import {
    computeQidahenSelectedPaymentValue,
    getQidahenHandCardPaymentValue,
    getQidahenSelectedActionPaymentProgress,
    hasRemainingFactionAction,
    wouldRepeatLastFactionAction,
} from './factionActionWindow';
import {
    isQidahenWheelDispatchPaymentPending,
    QIDAHEN_WHEEL_DISPATCH_PAYMENT_REQUIRED,
} from './wheelDispatchPayment';
import {
    getQidahenWheelRecruitTrainChoices,
    isQidahenWheelRecruitTrainPaymentPending,
} from './wheelRecruitTrain';
import { getCurrentFactionId } from './factionTurnAccessors';
import { getExplicitRaidTargetAction } from './pendingTargetActionBuilder';
import { getQidahenDirectActionIdForHandCard } from './handCardIdentity';
import {
    isQidahenKoreaRuntimeRegionId,
} from './regionConfig';
import {
    countCompatTroopsByKind,
    expandSpecialTroopStacksToCompatPieces,
} from './troopCompat';
import { getPendingActionSourceForceSnapshot, getQidahenPendingBattleActingFaction } from './battleState';
import { takeCommittedSpecialTroopStacks } from './movementProfileTroopSelection';
import { isQidahenBattleCasualtyOrderValid } from './pendingTargetChoicePayload';
import {
    buildQidahenPincerAdvanceSelection,
    QIDAHEN_PINCER_ADVANCE_CARD_DEF_ID,
} from './pincerAdvanceSelection';
import {
    buildQidahenInfantryCavalryCombinedSelection,
    QIDAHEN_INFANTRY_CAVALRY_COMBINED_CARD_DEF_ID,
} from './infantryCavalryCombinedSelection';
import {
    buildQidahenInstigateDefectionSelection,
    isDefectionCard,
} from './instigateDefectionSelection';
import {
    buildQidahenWuzhenChaohaSelection,
    QIDAHEN_WUZHEN_CHAOHA_CARD_DEF_ID,
} from './wuzhenChaohaSelection';
import {
    getQidahenDefeatInDetailSelectableSourceRegionIds,
    isQidahenDefeatInDetailOrderSelectionActive,
    isQidahenDefeatInDetailPlayable,
} from './defeatInDetail';
import { QIDAHEN_RAID_AND_AMBUSH_CARD_DEF_ID } from './raidAndAmbushSelection';
import {
    isQidahenFeignedRetreatCardPlayable,
} from './feignedRetreatSelection';
import {
    pendingAttackHasCommittedTroopKind,
} from './pendingBattleCombatSupport';

export const QIDAHEN_COMMANDS = {
    CAST_SCENARIO_VOTE: 'CAST_SCENARIO_VOTE',
    SELECT_FACTION: 'SELECT_FACTION',
    SELECT_REGION: 'SELECT_REGION',
    CONFIRM_PREVIEW_ACTION: 'CONFIRM_PREVIEW_ACTION',
    CANCEL_PREVIEW_ACTION: 'CANCEL_PREVIEW_ACTION',
    SELECT_WHEEL_MOVE: 'SELECT_WHEEL_MOVE',
    EXECUTE_WHEEL_MOVE: 'EXECUTE_WHEEL_MOVE',
    SELECT_PAYMENT_CARD: 'SELECT_PAYMENT_CARD',
    CONFIRM_WHEEL_DISPATCH_PAYMENT: 'CONFIRM_WHEEL_DISPATCH_PAYMENT',
    CONFIRM_WHEEL_RECRUIT_TRAIN_PAYMENT: 'CONFIRM_WHEEL_RECRUIT_TRAIN_PAYMENT',
    RESOLVE_WHEEL_RECRUIT_TRAIN_CHOICE: 'RESOLVE_WHEEL_RECRUIT_TRAIN_CHOICE',
    SELECT_HAND_LIMIT_DISCARD_CARD: 'SELECT_HAND_LIMIT_DISCARD_CARD',
    SELECT_SUN_YUANHUA_TECH_CARD: 'SELECT_SUN_YUANHUA_TECH_CARD',
    SELECT_GAO_DI_DISPATCH_CARD: 'SELECT_GAO_DI_DISPATCH_CARD',
    RESOLVE_HAND_LIMIT_DISCARD: 'RESOLVE_HAND_LIMIT_DISCARD',
    RESOLVE_SUN_YUANHUA_TECH: 'RESOLVE_SUN_YUANHUA_TECH',
    RESOLVE_GAO_DI_DISPATCH: 'RESOLVE_GAO_DI_DISPATCH',
    RESOLVE_INTERNAL_DISPATCH: 'RESOLVE_INTERNAL_DISPATCH',
    EXECUTE_SELECTED_ACTION: 'EXECUTE_SELECTED_ACTION',
    EXECUTE_ACTION: 'EXECUTE_ACTION',
    RESOLVE_PENDING_ACTION: 'RESOLVE_PENDING_ACTION',
    PLAY_TACTIC_CARD: 'PLAY_TACTIC_CARD',
    PLAY_BATTLE_RESPONSE_EVENT_CARD: 'PLAY_BATTLE_RESPONSE_EVENT_CARD',
    TOGGLE_PINCER_ADVANCE_TROOP: 'TOGGLE_PINCER_ADVANCE_TROOP',
    RESOLVE_PINCER_ADVANCE: 'RESOLVE_PINCER_ADVANCE',
    CANCEL_PINCER_ADVANCE: 'CANCEL_PINCER_ADVANCE',
    RESOLVE_INFANTRY_CAVALRY_COMBINED: 'RESOLVE_INFANTRY_CAVALRY_COMBINED',
    RESOLVE_INSTIGATE_DEFECTION: 'RESOLVE_INSTIGATE_DEFECTION',
    CANCEL_INSTIGATE_DEFECTION: 'CANCEL_INSTIGATE_DEFECTION',
    RESOLVE_WUZHEN_CHAOHA: 'RESOLVE_WUZHEN_CHAOHA',
    CANCEL_WUZHEN_CHAOHA: 'CANCEL_WUZHEN_CHAOHA',
    RESOLVE_POST_BATTLE_DECISION: 'RESOLVE_POST_BATTLE_DECISION',
    RESOLVE_KHAN_EDICT_CHOICE: 'RESOLVE_KHAN_EDICT_CHOICE',
    RESOLVE_DIPLOMACY_CHOICE: 'RESOLVE_DIPLOMACY_CHOICE',
    RESOLVE_MA_SHI_TRADE_CHOICE: 'RESOLVE_MA_SHI_TRADE_CHOICE',
    RESOLVE_DRIVE_TIGER_CONSENT: 'RESOLVE_DRIVE_TIGER_CONSENT',
    RESOLVE_RECRUIT_CHOICE: 'RESOLVE_RECRUIT_CHOICE',
    RESOLVE_GRANT_PARDON_CHOICE: 'RESOLVE_GRANT_PARDON_CHOICE',

    RESOLVE_EVENT_CHARACTER_TARGET: 'RESOLVE_EVENT_CHARACTER_TARGET',
    RESOLVE_EVENT_OPPONENT_HAND_CHOICE: 'RESOLVE_EVENT_OPPONENT_HAND_CHOICE',
    RESOLVE_SCENARIO_CHARACTER_CHOICE: 'RESOLVE_SCENARIO_CHARACTER_CHOICE',
    RESOLVE_SCENARIO_ARMAMENT_CHOICE: 'RESOLVE_SCENARIO_ARMAMENT_CHOICE',
} as const;

const MOUNTED_INFANTRY_CARD_DEF_ID = 'qidahen-atlas05-1620-mounted-infantry';

const hasPendingScenarioChoices = (state: MatchState<QidahenCore>): boolean => (
    state.core.scenarioVote != null
    || state.core.factionSelection != null
    || state.core.pendingScenarioCharacterChoices.length > 0
    || state.core.pendingScenarioArmamentChoices.length > 0
);

const hasPendingScenarioVote = (state: MatchState<QidahenCore>): boolean => (
    state.core.scenarioVote != null
);

const hasBlockingSelection = (state: MatchState<QidahenCore>): boolean => (
    state.sys.interaction?.current != null
    || state.sys.interaction?.isBlocked === true
    || state.core.grantPardonSelection != null
    || state.core.sunYuanhuaTechSelection != null
    || state.core.gaoDiDispatchSelection != null
    || state.core.pincerAdvanceSelection != null
    || state.core.infantryCavalryCombinedSelection != null
    || state.core.instigateDefectionSelection != null
    || state.core.wuzhenChaohaSelection != null
    || state.core.wheelRecruitTrainProgress != null
);

const isCurrentSeatCommand = (state: MatchState<QidahenCore>, command: QidahenCommand): boolean => (
    command.playerId === state.core.currentPlayer
);

const isCurrentInteractionSeatCommand = (state: MatchState<QidahenCore>, command: QidahenCommand): boolean => {
    const currentInteractionPlayerId = state.sys.interaction?.current?.playerId;
    return currentInteractionPlayerId != null && command.playerId === currentInteractionPlayerId;
};

const getCurrentInteractionSourceId = (currentInteraction: InteractionDescriptor | undefined): string | null => {
    const sourceId = (currentInteraction?.data as { sourceId?: unknown } | undefined)?.sourceId;
    return typeof sourceId === 'string' ? sourceId : null;
};

const getPendingTargetActionCommandSeat = (state: MatchState<QidahenCore>, currentInteraction: InteractionDescriptor | undefined): string | null => {
    const pendingTargetAction = getQidahenPendingTargetActionForCore(state.core, currentInteraction);
    if (!pendingTargetAction) {
        return null;
    }
    return state.core.factions[getQidahenPendingBattleActingFaction(pendingTargetAction)]?.playerId ?? null;
};

const getPostBattleDecisionCommandSeat = (state: MatchState<QidahenCore>, currentInteraction: InteractionDescriptor | undefined): string | null => {
    const selection = getQidahenPostBattleSelectionForCore(state.core, currentInteraction);
    if (!selection) {
        return null;
    }
    return state.core.factions[selection.attackerFactionId]?.playerId ?? null;
};

const isPendingTargetActionSeatCommand = (
    state: MatchState<QidahenCore>,
    command: QidahenCommand,
    currentInteraction: InteractionDescriptor | undefined,
): boolean => getPendingTargetActionCommandSeat(state, currentInteraction) === command.playerId;

const isPostBattleDecisionSeatCommand = (
    state: MatchState<QidahenCore>,
    command: QidahenCommand,
    currentInteraction: InteractionDescriptor | undefined,
): boolean => getPostBattleDecisionCommandSeat(state, currentInteraction) === command.playerId;

const isScenarioChoiceSeatCommand = (
    state: MatchState<QidahenCore>,
    command: QidahenCommand,
    factionId: string,
): boolean => {
    const faction = state.core.factions[factionId as keyof QidahenCore['factions']];
    return faction?.playerId === command.playerId;
};

const isValidQidahenDirectHandActionSource = (
    core: QidahenCore,
    actionId: string,
    sourceHandCardId: string | null | undefined,
): boolean => {
    if (!sourceHandCardId) {
        return true;
    }
    const currentFactionId = getCurrentFactionId(core);
    const sourceCard = core.handCards.find((card) => card.id === sourceHandCardId);
    return !!sourceCard
        && sourceCard.faction === currentFactionId
        && sourceCard.status !== 'disabled'
        && getQidahenDirectActionIdForHandCard(sourceCard) === actionId;
};

const requiresQidahenDirectHandActionSource = (actionId: string): boolean => (
    actionId === 'upgrade-armament'
    || actionId === 'play-event-card'
);

const isQidahenPendingActionEligibleForCavalryPlunder = (
    core: QidahenCore,
    pendingTargetAction: NonNullable<QidahenCore['pendingTargetAction']>,
): boolean => {
    if (
        pendingTargetAction.actionId !== 'raid'
        && pendingTargetAction.actionId !== 'wheel-dispatch'
        && pendingTargetAction.actionId !== 'drive-tiger'
    ) {
        return false;
    }
    if (
        !pendingTargetAction.sourceRegionId
        || hasCityDefense(core, pendingTargetAction.targetRuntimeRegionId)
        || isQidahenKoreaRuntimeRegionId(pendingTargetAction.targetRuntimeRegionId)
    ) {
        return false;
    }
    if (pendingTargetAction.movementProfileId === 'infantry' || pendingTargetAction.movementProfileId === 'dispatch-infantry') {
        return false;
    }
    const targetRegion = core.regions.find((region) => !region.isLogicalRegion && region.id === pendingTargetAction.targetRuntimeRegionId);
    if (!targetRegion || targetRegion.population <= 0) {
        return false;
    }
    const sourceRegion = core.regions.find((region) => !region.isLogicalRegion && region.id === pendingTargetAction.sourceRegionId);
    if (!sourceRegion) {
        return false;
    }
    const cavalryCount = countCompatTroopsByKind(sourceRegion.specialTroops, 'cavalry');
    return Math.min(cavalryCount, pendingTargetAction.committedTroops) > 0;
};

const pendingAttackIncludesCommittedAuxiliaryTroop = (
    core: QidahenCore,
    pendingTargetAction: NonNullable<QidahenCore['pendingTargetAction']>,
): boolean => {
    const sourceRegion = getPendingActionSourceForceSnapshot(core, pendingTargetAction);
    if (!sourceRegion) {
        return false;
    }
    const committedSpecialTroops = takeCommittedSpecialTroopStacks(
        sourceRegion,
        pendingTargetAction.committedTroops,
        pendingTargetAction.movementProfileId,
    );
    return expandSpecialTroopStacksToCompatPieces(committedSpecialTroops)
        .some((piece) => piece.troopClass === 'auxiliary');
};

export const isQidahenTacticCardPlayableForPendingBattle = (
    core: QidahenCore,
    card: Pick<QidahenCore['handCards'][number], 'id' | 'cardDefId' | 'rulesSummary'>,
    pendingTargetAction: NonNullable<QidahenCore['pendingTargetAction']>,
    side: 'attacker' | 'defender',
): boolean => {
    const rulesSummary = card.rulesSummary ?? '';
    if (pendingTargetAction.damageChoice || pendingTargetAction.actionId === 'marriage-subjugation' || pendingTargetAction.battleStep === 'defender-declaration' || pendingTargetAction.battleStep === 'retreat') return false;
    if (isDefectionCard(card.cardDefId)) return buildQidahenInstigateDefectionSelection(core,card.id) != null;
    if (card.cardDefId === 'qidahen-atlas05-1636-cheval-de-frise') return pendingTargetAction.battleMode === 'field';
    if (side === 'defender') {
        return (
            pendingTargetAction.battleMode === 'city'
            && card.cardDefId === 'qidahen-atlas05-1635-steadfast-defense'
        )
            || card.cardDefId === 'qidahen-atlas05-1602-bayara'
            || (
                pendingTargetAction.battleMode === 'field'
                && pendingTargetAction.defenderFactionId === 'ming'
                && card.cardDefId === 'qidahen-atlas05-1640-jirinai-infantry'
            )
            || (
                pendingTargetAction.battleMode === 'field'
                && (card.cardDefId === 'qidahen-atlas05-1615-arrows-like-rain' || card.cardDefId === 'qidahen-atlas05-1618-cavalry-charge')
            );
    }
    if (card.cardDefId === QIDAHEN_PINCER_ADVANCE_CARD_DEF_ID) {
        return pendingTargetAction.battleMode === 'field'
            && buildQidahenPincerAdvanceSelection(core, card.id) != null;
    }
    if (card.cardDefId === QIDAHEN_INFANTRY_CAVALRY_COMBINED_CARD_DEF_ID) {
        return buildQidahenInfantryCavalryCombinedSelection(core, card.id) != null;
    }
    if (card.cardDefId === QIDAHEN_WUZHEN_CHAOHA_CARD_DEF_ID) {
        return buildQidahenWuzhenChaohaSelection(core, card.id) != null;
    }
    if (card.cardDefId === 'qidahen-atlas05-1612-raid-grain') {
        return isQidahenPendingActionEligibleForCavalryPlunder(core, pendingTargetAction);
    }
    if (card.cardDefId === 'qidahen-atlas05-1615-arrows-like-rain') {
        return pendingTargetAction.battleMode === 'field'
            && pendingAttackHasCommittedTroopKind(core, pendingTargetAction, 'cavalry');
    }
    if (card.cardDefId === MOUNTED_INFANTRY_CARD_DEF_ID) {
        return pendingAttackIncludesCommittedAuxiliaryTroop(core, pendingTargetAction);
    }
    if (card.cardDefId === 'qidahen-atlas05-1640-jirinai-infantry') {
        return pendingTargetAction.battleMode === 'field'
            && pendingTargetAction.defenderFactionId === 'ming';
    }
    if (
        rulesSummary.includes('敌人增援时')
        || rulesSummary.includes('取消对手宣告的骑兵劫掠')
        || rulesSummary.includes('扎营过程中')
        || rulesSummary.includes('野战骑兵阶段使用')
        || rulesSummary.includes('附兵部队视为步兵部队')
        || rulesSummary.includes('再移动最多 2 个没有参战的部队进入战斗')
        || rulesSummary.includes('敌方次级部队参战时使用')
    ) {
        return false;
    }
    if (
        rulesSummary.includes('提前在炮兵阶段')
        && !(
            pendingTargetAction.battleMode === 'field'
            && card.cardDefId === 'qidahen-atlas05-1650-wuzhen-chaoha-special'
        )
    ) {
        return false;
    }
    if (rulesSummary.includes('只能于守城时使用')) {
        return false;
    }
    if (
        pendingTargetAction.battleMode === 'city'
        && (
            rulesSummary.includes('不能在攻城、守城时使用')
            || rulesSummary.includes('只能于野战时使用')
            || rulesSummary.includes('野战时才能使用')
            || rulesSummary.includes('野战步兵阶段使用')
            || rulesSummary.includes('野战骑兵阶段')
        )
    ) {
        return false;
    }
    return true;
};

export function validate(
    state: MatchState<QidahenCore>,
    command: QidahenCommand,
): ValidationResult {
    if (command.type.startsWith('SYS_')) {
        const systemCommand: Command = command;
        const current = state.sys.interaction?.current;
        if (systemCommand.type === 'SYS_INTERACTION_RESPOND' && (current?.data as { sourceId?: string } | undefined)?.sourceId === QIDAHEN_TURN_RESOLUTION_CHOICE) {
            const frame = getQidahenTurnResolutionFrame(state);
            const payload = systemCommand.payload as { optionIds?: string[]; optionId?: string };
            const ids = payload.optionIds ?? (payload.optionId ? [payload.optionId] : []);
            return frame && isQidahenTurnChoiceSelectionValid(state.core, frame.metadata.qidahenTurn, systemCommand.playerId, ids) ? { valid: true } : { valid: false, error: 'invalidTurnResolutionChoice' };
        }
        return { valid: true };
    }
    const turnFrame = getQidahenTurnResolutionFrame(state);
    if ((command.type === QIDAHEN_COMMANDS.EXECUTE_WHEEL_MOVE || command.type === QIDAHEN_COMMANDS.SELECT_WHEEL_MOVE) && turnFrame) return { valid: false, error: 'wheelAlreadyMoved' };
    if (command.type === QIDAHEN_COMMANDS.EXECUTE_SELECTED_ACTION || command.type === QIDAHEN_COMMANDS.EXECUTE_ACTION) {
        if (hasPendingScenarioChoices(state)) return { valid: false, error: 'pendingScenarioChoices' };
        if (command.playerId !== state.core.currentPlayer) return { valid: false, error: 'notCurrentPlayer' };
        if (!turnFrame && !state.core.wheelActionUsed) return { valid: false, error: 'moveWheelBeforeHandAction' };
        if (turnFrame && turnFrame.metadata.qidahenTurn.step !== 'await-hand') return { valid: false, error: 'pendingWheelChoice' };
    }
    if (state.core.fieldOrder || state.core.supplyQueue?.length) return {valid:false,error:'paymentIncomplete'};
    if (state.core.factionSelection && command.type !== QIDAHEN_COMMANDS.SELECT_FACTION) {
        return { valid: false, error: 'pendingScenarioChoices' };
    }
    const currentInteraction = state.sys.interaction?.current;
    switch (command.type) {
        case QIDAHEN_COMMANDS.CAST_SCENARIO_VOTE: {
            const scenarioVote = state.core.scenarioVote;
            if (!scenarioVote) {
                return { valid: false, error: 'unknownAction' };
            }
            if (command.playerId !== scenarioVote.hostPlayerId) {
                return { valid: false, error: 'unknownAction' };
            }
            if (command.payload.scenarioId == null) {
                return { valid: true };
            }
            return scenarioVote.options.some((option) => option.scenarioId === command.payload.scenarioId)
                ? { valid: true }
                : { valid: false, error: 'unknownAction' };
        }
        case QIDAHEN_COMMANDS.SELECT_FACTION: {
            const selectionState = state.core.factionSelection;
            if (!selectionState || !state.core.playerIds.includes(command.playerId)) {
                return { valid: false, error: 'unknownAction' };
            }
            if (!selectionState.availableFactionIds.includes(command.payload.factionId)) {
                return { valid: false, error: 'unknownAction' };
            }
            const draft = command.payload.deployment;
            if (draft !== undefined && (!draft || Array.isArray(draft) || typeof draft !== 'object'
                || openingRoster(state.core, command.payload.factionId, draft).error)) {
                return {valid:false,error:'unknownAction'};
            }
            const takenByAnotherPlayer = Object.entries(selectionState.selections).some(
                ([playerId, factionId]) => playerId !== command.playerId && factionId === command.payload.factionId,
            );
            return takenByAnotherPlayer
                ? { valid: false, error: 'unknownAction' }
                : { valid: true };
        }
        case QIDAHEN_COMMANDS.SELECT_REGION: {
            if (hasPendingScenarioVote(state)) {
                return { valid: false, error: 'pendingScenarioChoices' };
            }
            if (isQidahenWheelDispatchPaymentPending(state.core)) {
                return { valid: false, error: 'paymentIncomplete' };
            }
            {
                const pendingTargetAction = getQidahenPendingTargetActionForCore(
                    state.core,
                    state.sys.interaction?.current,
                );
                const selectableSourceRegionIds = getQidahenDefeatInDetailSelectableSourceRegionIds(
                    pendingTargetAction,
                );
                if (selectableSourceRegionIds.length > 0) {
                    const defenderPlayerId = pendingTargetAction?.defenderFactionId !== 'neutral'
                        ? state.core.factions[pendingTargetAction!.defenderFactionId]?.playerId
                        : null;
                    if (defenderPlayerId !== command.playerId) {
                        return { valid: false, error: 'notCurrentPlayer' };
                    }
                    return selectableSourceRegionIds.includes(command.payload.regionId)
                        ? { valid: true }
                        : { valid: false, error: 'unknownRegion' };
                }
            }
            if (state.core.turnPhase === 'ma-shi-trade-choice') {
                if (command.playerId !== state.core.factions.ming.playerId) return { valid: false, error: 'notCurrentPlayer' };
                if (getQidahenMaShiTradeSelectionForCore(state.core, currentInteraction)?.replacement) {
                    return { valid: false, error: 'unknownRegion' };
                }
            }
            const grantPardonSelection = getQidahenGrantPardonSelectionForCore(
                state.core,
                state.sys.interaction?.current,
            );
            if (grantPardonSelection) {
                const requiredPlayerId = grantPardonSelection.targetRegionId != null
                    && grantPardonSelection.opponentFactionId != null
                    ? state.core.factions[grantPardonSelection.opponentFactionId]?.playerId
                    : state.core.currentPlayer;
                if (command.playerId !== requiredPlayerId) {
                    return { valid: false, error: 'notCurrentPlayer' };
                }
                if (grantPardonSelection.targetRegionId == null) {
                    return grantPardonSelection.choices.some((choice) => (
                        choice.targetRegionId === command.payload.regionId
                    ))
                        ? { valid: true }
                        : { valid: false, error: 'unknownRegion' };
                }
                if (grantPardonSelection.opponentFactionId == null || command.payload.tokenId == null) {
                    return { valid: false, error: 'unknownRegion' };
                }
                const selectedToken = state.core.mapTokens.find((token) => (
                    token.id === command.payload.tokenId
                    && token.type === 'army'
                    && token.regionId === command.payload.regionId
                ));
                return selectedToken != null && grantPardonSelection.choices.some((choice) => (
                    choice.sourceRegionId === command.payload.regionId
                    && choice.sourceTokenId === selectedToken.id
                    && choice.sourcePieceId === selectedToken.pieceId
                    && choice.sourceFactionId === grantPardonSelection.opponentFactionId
                    && choice.targetRegionId === grantPardonSelection.targetRegionId
                ))
                    ? { valid: true }
                    : { valid: false, error: 'unknownRegion' };
            }
            if (!isCurrentSeatCommand(state, command) && !isCurrentInteractionSeatCommand(state, command)) {
                return { valid: false, error: 'notCurrentPlayer' };
            }
            return state.core.regions.some((region) => region.id === command.payload.regionId)
                ? { valid: true }
                : { valid: false, error: 'unknownRegion' };
        }
        case QIDAHEN_COMMANDS.CONFIRM_PREVIEW_ACTION:
            if (hasPendingScenarioVote(state)) {
                return { valid: false, error: 'pendingScenarioChoices' };
            }
            if (!isCurrentSeatCommand(state, command)) {
                return { valid: false, error: 'notCurrentPlayer' };
            }
            if (hasBlockingSelection(state) || !hasRemainingFactionAction(state.core)) {
                return { valid: false, error: 'actionAlreadyUsed' };
            }
            if (wouldRepeatLastFactionAction(state.core, command.payload.actionId)) {
                return { valid: false, error: 'sameActionConsecutivelyNotAllowed' };
            }
            if (requiresQidahenDirectHandActionSource(command.payload.actionId) && !command.payload.sourceHandCardId) {
                return { valid: false, error: 'unknownPaymentCard' };
            }
            if (!isValidQidahenDirectHandActionSource(
                state.core,
                command.payload.actionId,
                command.payload.sourceHandCardId,
            )) {
                return { valid: false, error: 'unknownPaymentCard' };
            }
            return command.payload.actionId.length > 0
                ? { valid: true }
                : { valid: false, error: 'unknownAction' };
        case QIDAHEN_COMMANDS.CANCEL_PREVIEW_ACTION:
            if (hasPendingScenarioVote(state)) {
                return { valid: false, error: 'pendingScenarioChoices' };
            }
            if (!isCurrentSeatCommand(state, command)) {
                return { valid: false, error: 'notCurrentPlayer' };
            }
            if (hasBlockingSelection(state) || !hasRemainingFactionAction(state.core)) {
                return { valid: false, error: 'actionAlreadyUsed' };
            }
            return state.core.confirmedActionId != null || turnFrame?.metadata.qidahenTurn.step === 'await-hand'
                ? { valid: true }
                : { valid: false, error: 'unknownAction' };
        case QIDAHEN_COMMANDS.SELECT_WHEEL_MOVE:
            if (hasPendingScenarioChoices(state)) {
                return { valid: false, error: 'pendingScenarioChoices' };
            }
            if (!isCurrentSeatCommand(state, command)) {
                return { valid: false, error: 'notCurrentPlayer' };
            }
            if (hasBlockingSelection(state) || state.core.wheelActionUsed) {
                return { valid: false, error: 'wheelAlreadyUsed' };
            }
            return state.core.wheelMoveChoices.some((choice) => choice.id === command.payload.moveId)
                ? { valid: true }
                : { valid: false, error: 'unknownWheelMove' };
        case QIDAHEN_COMMANDS.EXECUTE_WHEEL_MOVE:
            if (hasPendingScenarioChoices(state)) {
                return { valid: false, error: 'pendingScenarioChoices' };
            }
            if (!isCurrentSeatCommand(state, command)) {
                return { valid: false, error: 'notCurrentPlayer' };
            }
            if (hasBlockingSelection(state) || state.core.wheelActionUsed) {
                return { valid: false, error: 'wheelAlreadyUsed' };
            }
            {
                const move = state.core.wheelMoveChoices.find((choice) => choice.id === command.payload.moveId);
                if (!move) {
                    return { valid: false, error: 'unknownWheelMove' };
                }
                if (move.id === 'move-2-one-opponent') {
                    const opponentFactionId = command.payload.opponentFactionId;
                    const opponent = opponentFactionId ? state.core.factions[opponentFactionId] : null;
                    if (
                        !opponent
                        || opponentFactionId === getCurrentFactionId(state.core)
                        || opponent.playerId.startsWith('qidahen-neutral-')
                    ) {
                        return { valid: false, error: 'invalidWheelMoveOpponent' };
                    }
                }
                return { valid: true };
            }
        case QIDAHEN_COMMANDS.SELECT_PAYMENT_CARD:
            if (hasPendingScenarioChoices(state)) {
                return { valid: false, error: 'pendingScenarioChoices' };
            }
            if (!isCurrentSeatCommand(state, command)) {
                return { valid: false, error: 'notCurrentPlayer' };
            }
            if (isQidahenWheelDispatchPaymentPending(state.core)) {
                return state.core.handCards.some((card) => (
                    card.id === command.payload.cardId
                    && card.faction === getCurrentFactionId(state.core)
                    && card.status !== 'disabled'
                ))
                    ? { valid: true }
                    : { valid: false, error: 'unknownPaymentCard' };
            }
            if (isQidahenWheelRecruitTrainPaymentPending(state.core)) {
                return state.core.handCards.some((card) => (
                    card.id === command.payload.cardId
                    && card.faction === getCurrentFactionId(state.core)
                    && card.status !== 'disabled'
                ))
                    ? { valid: true }
                    : { valid: false, error: 'unknownPaymentCard' };
            }
            if (hasBlockingSelection(state) || !hasRemainingFactionAction(state.core)) {
                return { valid: false, error: 'actionAlreadyUsed' };
            }
            return state.core.handCards.some((card) => (
                card.id === command.payload.cardId
                && card.faction === getCurrentFactionId(state.core)
                && card.status !== 'disabled'
            ))
                ? { valid: true }
                : { valid: false, error: 'unknownPaymentCard' };
        case QIDAHEN_COMMANDS.CONFIRM_WHEEL_DISPATCH_PAYMENT:
            if (hasPendingScenarioChoices(state)) {
                return { valid: false, error: 'pendingScenarioChoices' };
            }
            if (!isCurrentSeatCommand(state, command)) {
                return { valid: false, error: 'notCurrentPlayer' };
            }
            if (!isQidahenWheelDispatchPaymentPending(state.core)) {
                return { valid: false, error: 'unknownAction' };
            }
            return state.core.selectedPaymentCardIds.length >= QIDAHEN_WHEEL_DISPATCH_PAYMENT_REQUIRED
                ? { valid: true }
                : { valid: false, error: 'paymentIncomplete' };
        case QIDAHEN_COMMANDS.CONFIRM_WHEEL_RECRUIT_TRAIN_PAYMENT:
            if (hasPendingScenarioChoices(state)) {
                return { valid: false, error: 'pendingScenarioChoices' };
            }
            if (!isCurrentSeatCommand(state, command)) {
                return { valid: false, error: 'notCurrentPlayer' };
            }
            if (!isQidahenWheelRecruitTrainPaymentPending(state.core)) {
                return { valid: false, error: 'unknownAction' };
            }
            return state.core.selectedPaymentCardIds.length === 1
                ? { valid: true }
                : { valid: false, error: 'paymentIncomplete' };
        case QIDAHEN_COMMANDS.RESOLVE_WHEEL_RECRUIT_TRAIN_CHOICE:
            if (hasPendingScenarioChoices(state)) {
                return { valid: false, error: 'pendingScenarioChoices' };
            }
            if (!isCurrentSeatCommand(state, command)) {
                return { valid: false, error: 'notCurrentPlayer' };
            }
            return getQidahenWheelRecruitTrainChoices(state.core).some((choice) => (
                choice.id === command.payload.choiceId
            ))
                ? { valid: true }
                : { valid: false, error: 'unknownWheelRecruitTrainChoice' };
        case QIDAHEN_COMMANDS.SELECT_HAND_LIMIT_DISCARD_CARD:
            if (hasPendingScenarioVote(state)) {
                return { valid: false, error: 'pendingScenarioChoices' };
            }
            if (!isCurrentInteractionSeatCommand(state, command)) {
                return { valid: false, error: 'notCurrentPlayer' };
            }
            return getQidahenHandLimitDiscardSelectionForCore(state.core, currentInteraction)
                ?.candidateCardIds.includes(command.payload.cardId)
                ? { valid: true }
                : { valid: false, error: 'unknownPaymentCard' };
        case QIDAHEN_COMMANDS.SELECT_SUN_YUANHUA_TECH_CARD:
            if (hasPendingScenarioVote(state)) {
                return { valid: false, error: 'pendingScenarioChoices' };
            }
            if (!isCurrentSeatCommand(state, command)) {
                return { valid: false, error: 'notCurrentPlayer' };
            }
            return state.core.sunYuanhuaTechSelection?.candidateCardIds.includes(command.payload.cardId)
                ? { valid: true }
                : { valid: false, error: 'unknownPaymentCard' };
        case QIDAHEN_COMMANDS.SELECT_GAO_DI_DISPATCH_CARD:
            if (hasPendingScenarioVote(state)) {
                return { valid: false, error: 'pendingScenarioChoices' };
            }
            if (!isCurrentSeatCommand(state, command)) {
                return { valid: false, error: 'notCurrentPlayer' };
            }
            return state.core.gaoDiDispatchSelection?.candidateCardIds.includes(command.payload.cardId)
                ? { valid: true }
                : { valid: false, error: 'unknownPaymentCard' };
        case QIDAHEN_COMMANDS.RESOLVE_HAND_LIMIT_DISCARD:
            if (hasPendingScenarioVote(state)) {
                return { valid: false, error: 'pendingScenarioChoices' };
            }
            if (!isCurrentInteractionSeatCommand(state, command)) {
                return { valid: false, error: 'notCurrentPlayer' };
            }
            {
                const selection = getQidahenHandLimitDiscardSelectionForCore(state.core, currentInteraction);
                return !!selection
                    && selection.selectedCardIds.length >= selection.requiredDiscardCount
                ? { valid: true }
                : { valid: false, error: 'paymentIncomplete' };
            }
        case QIDAHEN_COMMANDS.RESOLVE_SUN_YUANHUA_TECH:
            if (hasPendingScenarioVote(state)) {
                return { valid: false, error: 'pendingScenarioChoices' };
            }
            if (!isCurrentSeatCommand(state, command)) {
                return { valid: false, error: 'notCurrentPlayer' };
            }
            if (!state.core.sunYuanhuaTechSelection) {
                return { valid: false, error: 'unknownAction' };
            }
            if (command.payload.choiceId === 'skip') {
                return { valid: true };
            }
            return state.core.sunYuanhuaTechSelection.selectedCardIds.length >= state.core.sunYuanhuaTechSelection.requiredCardCount
                ? { valid: true }
                : { valid: false, error: 'paymentIncomplete' };
        case QIDAHEN_COMMANDS.RESOLVE_GAO_DI_DISPATCH:
            if (hasPendingScenarioVote(state)) {
                return { valid: false, error: 'pendingScenarioChoices' };
            }
            if (!isCurrentSeatCommand(state, command)) {
                return { valid: false, error: 'notCurrentPlayer' };
            }
            if (!state.core.gaoDiDispatchSelection) {
                return { valid: false, error: 'unknownAction' };
            }
            if (command.payload.choiceId === 'skip') {
                return { valid: true };
            }
            return state.core.gaoDiDispatchSelection.selectedCardId != null
                && state.core.gaoDiDispatchSelection.candidates.some((candidate) => candidate.id === command.payload.choiceId)
                ? { valid: true }
                : { valid: false, error: 'paymentIncomplete' };
        case QIDAHEN_COMMANDS.RESOLVE_INTERNAL_DISPATCH:
            if (hasPendingScenarioVote(state)) {
                return { valid: false, error: 'pendingScenarioChoices' };
            }
            if (!isCurrentInteractionSeatCommand(state, command)) {
                return { valid: false, error: 'notCurrentPlayer' };
            }
            return getQidahenInternalDispatchSelectionForCore(state.core, currentInteraction)
                ?.candidates.some((candidate) => candidate.id === command.payload.choiceId)
                ? { valid: true }
                : { valid: false, error: 'unknownAction' };
        case QIDAHEN_COMMANDS.EXECUTE_SELECTED_ACTION:
            if (hasPendingScenarioChoices(state)) {
                return { valid: false, error: 'pendingScenarioChoices' };
            }
            if (!isCurrentSeatCommand(state, command)) {
                return { valid: false, error: 'notCurrentPlayer' };
            }
            if (hasBlockingSelection(state) || !hasRemainingFactionAction(state.core)) {
                return { valid: false, error: 'actionAlreadyUsed' };
            }
            if (state.core.confirmedActionId == null) {
                return { valid: false, error: 'unknownAction' };
            }
            if (state.core.confirmedActionId === 'raid' && !getExplicitRaidTargetAction(state.core, getCurrentFactionId(state.core))) {
                return { valid: false, error: 'unknownRegion' };
            }
            if (wouldRepeatLastFactionAction(state.core, state.core.confirmedActionId)) {
                return { valid: false, error: 'sameActionConsecutivelyNotAllowed' };
            }
            if (state.core.confirmedActionId === 'upgrade-armament') {
                const source = state.core.handCards.find(card => card.id === state.core.selectedHandActionCardId
                    && card.faction === getCurrentFactionId(state.core) && card.cardKind === 'armament' && card.armamentId);
                if (!source || !state.core.selectedPaymentCardIds.includes(source.id)
                    || !state.core.selectedPaymentCardIds.some(id => id !== source.id)) {
                    return { valid: false, error: 'paymentIncomplete' };
                }
            }
            return (getQidahenSelectedActionPaymentProgress(state.core, state.core.confirmedActionId)
                ?? computeQidahenSelectedPaymentValue(state.core.handCards, state.core.selectedPaymentCardIds)) >= state.core.payment.required
                && state.core.payment.required > 0
                ? { valid: true }
                : { valid: false, error: 'paymentIncomplete' };
        case QIDAHEN_COMMANDS.EXECUTE_ACTION: {
            if (hasPendingScenarioChoices(state)) {
                return { valid: false, error: 'pendingScenarioChoices' };
            }
            if (!isCurrentSeatCommand(state, command)) {
                return { valid: false, error: 'notCurrentPlayer' };
            }
            if (hasBlockingSelection(state) || !hasRemainingFactionAction(state.core)) {
                return { valid: false, error: 'actionAlreadyUsed' };
            }
            const action = state.core.actionChoices.find((choice) => choice.id === command.payload.actionId);
            if (!action) {
                return { valid: false, error: 'unknownAction' };
            }
            if (action.id === 'raid' && state.core.confirmedActionId === 'raid'
                && !getExplicitRaidTargetAction(state.core, getCurrentFactionId(state.core))) {
                return { valid: false, error: 'unknownRegion' };
            }
            if (wouldRepeatLastFactionAction(state.core, command.payload.actionId)) {
                return { valid: false, error: 'sameActionConsecutivelyNotAllowed' };
            }
            const currentFactionId = getCurrentFactionId(state.core);
            if (action.id === 'upgrade-armament' && !hasUpgradableArmament(state.core, currentFactionId)) {
                return { valid: false, error: 'noUpgradableArmament' };
            }
            const payableCards = state.core.handCards.filter((card) => card.faction === currentFactionId && card.status !== 'disabled');
            return payableCards.reduce((total, card) => total + getQidahenHandCardPaymentValue(card), 0) >= action.cost
                ? { valid: true }
                : { valid: false, error: 'paymentIncomplete' };
        }
        case QIDAHEN_COMMANDS.RESOLVE_PENDING_ACTION:
            if (state.core.pendingTargetAction?.tacticWindow && state.core.pendingTargetAction.tacticWindow.phase !== 'done') {
                return { valid: false, error: 'unknownAction' };
            }
            if (!isQidahenBattleCasualtyOrderValid(command.payload)) {
                return { valid: false, error: 'invalidCasualtyPriority' };
            }
            if (hasPendingScenarioVote(state)) {
                return { valid: false, error: 'pendingScenarioChoices' };
            }
            if (!isPendingTargetActionSeatCommand(state, command, currentInteraction)) {
                return { valid: false, error: 'notCurrentPlayer' };
            }
            if (
                state.core.pincerAdvanceSelection
                || state.core.infantryCavalryCombinedSelection
                || state.core.raidAndAmbushSelection
                || state.core.feignedRetreatSelection
                || state.core.instigateDefectionSelection
                || state.core.wuzhenChaohaSelection
            ) {
                return { valid: false, error: 'unknownAction' };
            }
            {
                const pendingTargetAction = getQidahenPendingTargetActionForCore(state.core, currentInteraction);
                if (isQidahenDefeatInDetailOrderSelectionActive(pendingTargetAction)) {
                    return { valid: false, error: 'unknownAction' };
                }
                if (pendingTargetAction?.damageChoice) {
                    return pendingTargetAction.damageChoice.candidates.some(c => c.pieceId === command.payload.casualtyPieceId)
                        && Object.keys(command.payload).every(key => key === 'casualtyPieceId')
                        ? { valid: true } : { valid: false, error: 'unknownAction' };
                }
                if (command.payload.passShelter != null) {
                    return pendingTargetAction && Object.keys(command.payload).length === 1
                        && shelterChoices(state.core, pendingTargetAction).some(o => o.key === command.payload.passShelter)
                        ? { valid: true } : { valid: false, error: 'unknownAction' };
                }
                if (command.payload.passDefenseIndex != null && (!pendingTargetAction
                    || command.payload.defenderHoldCity || command.payload.defenderSortieBattle || command.payload.defenderCavalryEvasion
                    || !reinforcePass(state.core, pendingTargetAction, command.payload.passDefenseIndex))) {
                    return { valid: false, error: 'unknownAction' };
                }
                if (pendingTargetAction?.actionId === 'marriage-subjugation') {
                    return resolveMarriageChoice(state.core, pendingTargetAction, command.payload)
                        ? { valid: true } : { valid: false, error: 'paymentIncomplete' };
                }
                if (pendingTargetAction && command.payload.defenderCavalryEvasion) {
                    const target = state.core.regions.find(region => region.id === pendingTargetAction.targetRuntimeRegionId);
                    if ((pendingTargetAction.battleStep && pendingTargetAction.battleStep !== 'defender-declaration')
                        || !target || !getDefenderCavalryEvasion(state.core, target, pendingTargetAction, command.payload.defenderCavalryEvasionRegionId)) {
                        return { valid: false, error: 'unknownRegion' };
                    }
                }
                if (pendingTargetAction && command.payload.selectedPieceIds && !pendingTargetAction.resolvedBattleRolls
                    && !isQidahenBattlePieceSelectionValid(state.core, pendingTargetAction, command.payload.selectedPieceIds)) {
                    return { valid: false, error: 'unknownAction' };
                }
                return pendingTargetAction
                    ? { valid: true }
                    : { valid: false, error: 'noPendingAction' };
            }
        case QIDAHEN_COMMANDS.PLAY_TACTIC_CARD: {
            const window = state.core.pendingTargetAction?.tacticWindow;
            if (window && !state.core.feignedRetreatSelection && !state.core.raidAndAmbushSelection) {
                const seat = (['ming','jin','mongol'] as const).find(f => state.core.factions[f].playerId === command.playerId);
                if (!seat || !canOrder(state.core, seat, command.payload.decision)) return { valid:false, error:'unknownAction' };
                if (command.payload.decision) return command.payload.cardId === '' ? { valid:true } : { valid:false, error:'unknownAction' };
            } else if (command.payload.decision) return { valid:false, error:'unknownAction' };
            if (hasPendingScenarioVote(state)) {
                return { valid: false, error: 'pendingScenarioChoices' };
            }
            const pendingTargetAction = getQidahenPendingTargetActionForCore(state.core, currentInteraction);
            if (
                !pendingTargetAction
                || state.core.pincerAdvanceSelection
                || state.core.infantryCavalryCombinedSelection
                || state.core.instigateDefectionSelection
                || state.core.wuzhenChaohaSelection
            ) {
                return { valid: false, error: 'noPendingAction' };
            }
            const feignedRetreatSelection = state.core.feignedRetreatSelection;
            if (feignedRetreatSelection) {
                const defenderPlayerId = state.core.factions[feignedRetreatSelection.factionId]?.playerId;
                if (defenderPlayerId !== command.playerId) {
                    return { valid: false, error: 'notCurrentPlayer' };
                }
                const card = state.core.handCards.find((candidate) => candidate.id === command.payload.cardId);
                return card && isQidahenFeignedRetreatCardPlayable(state.core, card)
                    ? { valid: true }
                    : { valid: false, error: 'unknownPaymentCard' };
            }
            const raidAndAmbushSelection = state.core.raidAndAmbushSelection;
            if (raidAndAmbushSelection) {
                const defenderPlayerId = state.core.factions[raidAndAmbushSelection.factionId]?.playerId;
                if (defenderPlayerId !== command.playerId) {
                    return { valid: false, error: 'notCurrentPlayer' };
                }
                const card = state.core.handCards.find((candidate) => (
                    candidate.id === command.payload.cardId
                    && candidate.faction === raidAndAmbushSelection.factionId
                    && candidate.cardKind === 'tactic'
                    && candidate.status !== 'disabled'
                ));
                if (!card || raidAndAmbushSelection.phase === 'select-troop-kind') {
                    return { valid: false, error: 'unknownPaymentCard' };
                }
                if (raidAndAmbushSelection.phase === 'offer') {
                    return card.id === raidAndAmbushSelection.cardId
                        && card.cardDefId === QIDAHEN_RAID_AND_AMBUSH_CARD_DEF_ID
                        ? { valid: true }
                        : { valid: false, error: 'unknownPaymentCard' };
                }
                return isQidahenTacticCardPlayableForPendingBattle(
                    state.core,
                    card,
                    pendingTargetAction,
                    'defender',
                )
                    ? { valid: true }
                    : { valid: false, error: 'unknownPaymentCard' };
            }
            const attackerPlayerId = state.core.factions[pendingTargetAction.attackerFactionId]?.playerId;
            if (attackerPlayerId !== command.playerId) {
                const defenderPlayerId = pendingTargetAction.defenderFactionId !== 'neutral'
                    ? state.core.factions[pendingTargetAction.defenderFactionId]?.playerId
                    : null;
                if (defenderPlayerId !== command.playerId) {
                    return { valid: false, error: 'notCurrentPlayer' };
                }
                return state.core.handCards.some((card) => (
                    card.id === command.payload.cardId
                    && card.faction === pendingTargetAction.defenderFactionId
                    && card.cardKind === 'tactic'
                    && card.status !== 'disabled'
                    && isQidahenTacticCardPlayableForPendingBattle(state.core, card, pendingTargetAction, 'defender')
                ))
                    ? { valid: true }
                    : { valid: false, error: 'unknownPaymentCard' };
            }
            return state.core.handCards.some((card) => (
                card.id === command.payload.cardId
                && card.faction === pendingTargetAction.attackerFactionId
                && card.cardKind === 'tactic'
                && card.status !== 'disabled'
                && isQidahenTacticCardPlayableForPendingBattle(state.core, card, pendingTargetAction, 'attacker')
            ))
                ? { valid: true }
                : { valid: false, error: 'unknownPaymentCard' };
        }
        case QIDAHEN_COMMANDS.PLAY_BATTLE_RESPONSE_EVENT_CARD: {
            if (hasPendingScenarioVote(state)) {
                return { valid: false, error: 'pendingScenarioChoices' };
            }
            const pendingTargetAction = getQidahenPendingTargetActionForCore(state.core, currentInteraction);
            if (
                !pendingTargetAction
                || state.core.pincerAdvanceSelection
                || state.core.infantryCavalryCombinedSelection
                || state.core.raidAndAmbushSelection
                || state.core.feignedRetreatSelection
                || state.core.instigateDefectionSelection
                || state.core.wuzhenChaohaSelection
            ) {
                return { valid: false, error: 'noPendingAction' };
            }
            const defenderPlayerId = pendingTargetAction.defenderFactionId !== 'neutral'
                ? state.core.factions[pendingTargetAction.defenderFactionId]?.playerId
                : null;
            if (defenderPlayerId !== command.playerId) {
                return { valid: false, error: 'notCurrentPlayer' };
            }
            const card = state.core.handCards.find((candidate) => candidate.id === command.payload.cardId);
            return card && isQidahenDefeatInDetailPlayable(state.core, card, pendingTargetAction)
                ? { valid: true }
                : { valid: false, error: 'unknownPaymentCard' };
        }
        case QIDAHEN_COMMANDS.TOGGLE_PINCER_ADVANCE_TROOP: {
            const selection = state.core.pincerAdvanceSelection;
            if (!selection || state.core.factions[selection.factionId]?.playerId !== command.playerId) {
                return { valid: false, error: 'notCurrentPlayer' };
            }
            if (!selection.choices.some((choice) => choice.id === command.payload.choiceId)) {
                return { valid: false, error: 'unknownAction' };
            }
            return selection.selectedChoiceIds.includes(command.payload.choiceId)
                || selection.selectedChoiceIds.length < selection.maxTroops
                ? { valid: true }
                : { valid: false, error: 'unknownAction' };
        }
        case QIDAHEN_COMMANDS.RESOLVE_PINCER_ADVANCE: {
            const selection = state.core.pincerAdvanceSelection;
            if (!selection || state.core.factions[selection.factionId]?.playerId !== command.playerId) {
                return { valid: false, error: 'notCurrentPlayer' };
            }
            return selection.selectedChoiceIds.length > 0
                && selection.selectedChoiceIds.length <= selection.maxTroops
                ? { valid: true }
                : { valid: false, error: 'unknownAction' };
        }
        case QIDAHEN_COMMANDS.CANCEL_PINCER_ADVANCE: {
            const selection = state.core.pincerAdvanceSelection;
            return selection && state.core.factions[selection.factionId]?.playerId === command.playerId
                ? { valid: true }
                : { valid: false, error: 'notCurrentPlayer' };
        }
        case QIDAHEN_COMMANDS.RESOLVE_INFANTRY_CAVALRY_COMBINED: {
            const selection = state.core.infantryCavalryCombinedSelection;
            return selection
                && state.core.factions[selection.factionId]?.playerId === command.playerId
                && (
                    command.payload.mode === 'withdraw-cavalry'
                    || command.payload.mode === 'joint-attack'
                )
                ? { valid: true }
                : { valid: false, error: 'notCurrentPlayer' };
        }
        case QIDAHEN_COMMANDS.RESOLVE_INSTIGATE_DEFECTION: {
            const selection = state.core.instigateDefectionSelection;
            if (!selection || state.core.factions[selection.factionId]?.playerId !== command.playerId) {
                return { valid: false, error: 'notCurrentPlayer' };
            }
            return selection.choices.some((choice) => choice.id === command.payload.choiceId)
                ? { valid: true }
                : { valid: false, error: 'unknownAction' };
        }
        case QIDAHEN_COMMANDS.CANCEL_INSTIGATE_DEFECTION: {
            if (state.core.pendingTargetAction?.tacticWindow?.phase==='done') return {valid:false,error:'unknownAction'};
            const selection = state.core.instigateDefectionSelection;
            return selection && state.core.factions[selection.factionId]?.playerId === command.playerId
                ? { valid: true }
                : { valid: false, error: 'notCurrentPlayer' };
        }
        case QIDAHEN_COMMANDS.RESOLVE_WUZHEN_CHAOHA: {
            const selection = state.core.wuzhenChaohaSelection;
            if (!selection || state.core.factions[selection.factionId]?.playerId !== command.playerId) {
                return { valid: false, error: 'notCurrentPlayer' };
            }
            return selection.choices.some((choice) => choice.id === command.payload.choiceId)
                ? { valid: true }
                : { valid: false, error: 'unknownAction' };
        }
        case QIDAHEN_COMMANDS.CANCEL_WUZHEN_CHAOHA: {
            const selection = state.core.wuzhenChaohaSelection;
            return selection && state.core.factions[selection.factionId]?.playerId === command.playerId
                ? { valid: true }
                : { valid: false, error: 'notCurrentPlayer' };
        }
        case QIDAHEN_COMMANDS.RESOLVE_POST_BATTLE_DECISION:
            if (hasPendingScenarioVote(state)) {
                return { valid: false, error: 'pendingScenarioChoices' };
            }
            if (!isPostBattleDecisionSeatCommand(state, command, currentInteraction)) {
                return { valid: false, error: 'notCurrentPlayer' };
            }
            return getQidahenPostBattleSelectionForCore(state.core, currentInteraction)
                ?.choices.some((choice) => choice.id === command.payload.choiceId)
                ? { valid: true }
                : { valid: false, error: 'unknownPostBattleChoice' };
        case QIDAHEN_COMMANDS.RESOLVE_KHAN_EDICT_CHOICE:
            if (hasPendingScenarioVote(state)) {
                return { valid: false, error: 'pendingScenarioChoices' };
            }
            if (!isCurrentInteractionSeatCommand(state, command)) {
                return { valid: false, error: 'notCurrentPlayer' };
            }
            return getQidahenKhanEdictSelectionForCore(state.core, currentInteraction)
                ?.choices.some((choice) => choice.id === command.payload.choiceId)
                ? { valid: true }
                : { valid: false, error: 'unknownAction' };
        case QIDAHEN_COMMANDS.RESOLVE_DIPLOMACY_CHOICE:
            if (hasPendingScenarioVote(state)) {
                return { valid: false, error: 'pendingScenarioChoices' };
            }
            if (!isCurrentInteractionSeatCommand(state, command)) {
                return { valid: false, error: 'notCurrentPlayer' };
            }
            return getQidahenDiplomacySelectionForCore(state.core, currentInteraction)
                ?.choices.some((choice) => choice.id === command.payload.choiceId)
                ? { valid: true }
                : { valid: false, error: 'unknownAction' };
        case QIDAHEN_COMMANDS.RESOLVE_MA_SHI_TRADE_CHOICE:
            if (hasPendingScenarioVote(state)) {
                return { valid: false, error: 'pendingScenarioChoices' };
            }
            if (!isCurrentInteractionSeatCommand(state, command)) {
                return { valid: false, error: 'notCurrentPlayer' };
            }
            return getQidahenMaShiTradeSelectionForCore(state.core, currentInteraction)
                ?.choices.some((choice) => !choice.returnPieceId && choice.troopCount === command.payload.troopCount)
                ? { valid: true }
                : { valid: false, error: 'unknownAction' };
        case QIDAHEN_COMMANDS.RESOLVE_DRIVE_TIGER_CONSENT:
            if (hasPendingScenarioVote(state)) {
                return { valid: false, error: 'pendingScenarioChoices' };
            }
            if (!isCurrentInteractionSeatCommand(state, command)) {
                return { valid: false, error: 'notCurrentPlayer' };
            }
            return getQidahenDriveTigerConsentSelectionForCore(state.core, currentInteraction)
                ?.choices.some((choice) => choice.id === command.payload.choiceId)
                ? { valid: true }
                : { valid: false, error: 'unknownAction' };
        case QIDAHEN_COMMANDS.RESOLVE_RECRUIT_CHOICE:
            if (hasPendingScenarioVote(state)) {
                return { valid: false, error: 'pendingScenarioChoices' };
            }
            if (!isCurrentInteractionSeatCommand(state, command)) {
                return { valid: false, error: 'notCurrentPlayer' };
            }
            return getQidahenRecruitSelectionForCore(state.core, currentInteraction)
                ?.choices.some((choice) => choice.id === command.payload.choiceId)
                ? { valid: true }
                : { valid: false, error: 'unknownAction' };
        case QIDAHEN_COMMANDS.RESOLVE_GRANT_PARDON_CHOICE:
            if (hasPendingScenarioVote(state)) {
                return { valid: false, error: 'pendingScenarioChoices' };
            }
            if (!isCurrentInteractionSeatCommand(state, command)) {
                return { valid: false, error: 'notCurrentPlayer' };
            }
            {
                const selection = getQidahenGrantPardonSelectionForCore(state.core, currentInteraction);
                if (!selection) {
                    return { valid: false, error: 'unknownAction' };
                }
                if (selection.targetRegionId == null) {
                    const targetRegionId = command.payload.choiceId.startsWith('region:')
                        ? command.payload.choiceId.slice('region:'.length)
                        : null;
                    return targetRegionId != null && selection.choices.some((choice) => choice.targetRegionId === targetRegionId)
                        ? { valid: true }
                        : { valid: false, error: 'unknownAction' };
                }
                if (selection.opponentFactionId == null) {
                    const factionId = command.payload.choiceId.startsWith('opponent:')
                        ? command.payload.choiceId.slice('opponent:'.length)
                        : null;
                    return factionId != null && selection.choices.some((choice) => choice.sourceFactionId === factionId)
                        ? { valid: true }
                        : { valid: false, error: 'unknownAction' };
                }
                return selection.choices.some((choice) => choice.id === command.payload.choiceId)
                    ? { valid: true }
                    : { valid: false, error: 'unknownAction' };
            }

        case QIDAHEN_COMMANDS.RESOLVE_EVENT_CHARACTER_TARGET:
            if (hasPendingScenarioVote(state)) {
                return { valid: false, error: 'pendingScenarioChoices' };
            }
            if (!isCurrentInteractionSeatCommand(state, command)) {
                return { valid: false, error: 'notCurrentPlayer' };
            }
            return getQidahenEventCharacterTargetSelectionForCore(
                state.core,
                getCurrentInteractionSourceId(currentInteraction) != null
                    && currentInteraction?.data != null
                    ? currentInteraction
                    : null,
            )
                ?.choices.some((choice) => choice.id === command.payload.choiceId)
                ? { valid: true }
                : { valid: false, error: 'unknownAction' };
        case QIDAHEN_COMMANDS.RESOLVE_EVENT_OPPONENT_HAND_CHOICE:
            if (hasPendingScenarioVote(state)) {
                return { valid: false, error: 'pendingScenarioChoices' };
            }
            if (!isCurrentInteractionSeatCommand(state, command)) {
                return { valid: false, error: 'notCurrentPlayer' };
            }
            return getQidahenEventOpponentHandChoiceSelectionForCore(
                state.core,
                getCurrentInteractionSourceId(currentInteraction) != null
                    && currentInteraction?.data != null
                    ? currentInteraction
                    : null,
            )
                ?.choices.some((choice) => choice.id === command.payload.choiceId)
                ? { valid: true }
                : { valid: false, error: 'unknownAction' };
        case QIDAHEN_COMMANDS.RESOLVE_SCENARIO_CHARACTER_CHOICE: {
            if (hasPendingScenarioVote(state)) {
                return { valid: false, error: 'pendingScenarioChoices' };
            }
            const group = state.core.pendingScenarioCharacterChoices.find((choice) => choice.id === command.payload.groupId);
            if (!group) {
                return { valid: false, error: 'unknownAction' };
            }
            if (!isScenarioChoiceSeatCommand(state, command, group.factionId)) {
                return { valid: false, error: 'notCurrentPlayer' };
            }
            const selectedIds = Array.from(new Set(command.payload.characterIds));
            if (selectedIds.length !== group.count) {
                return { valid: false, error: 'paymentIncomplete' };
            }
            return selectedIds.every((characterId) => group.characterIds.includes(characterId))
                ? { valid: true }
                : { valid: false, error: 'unknownAction' };
        }
        case QIDAHEN_COMMANDS.RESOLVE_SCENARIO_ARMAMENT_CHOICE: {
            if (hasPendingScenarioVote(state)) {
                return { valid: false, error: 'pendingScenarioChoices' };
            }
            const group = state.core.pendingScenarioArmamentChoices.find((choice) => choice.id === command.payload.groupId);
            if (!group) {
                return { valid: false, error: 'unknownAction' };
            }
            if (!isScenarioChoiceSeatCommand(state, command, group.factionId)) {
                return { valid: false, error: 'notCurrentPlayer' };
            }
            const selectedIds = Array.from(new Set(command.payload.armamentIds));
            if (selectedIds.length !== group.count) {
                return { valid: false, error: 'paymentIncomplete' };
            }
            return selectedIds.every((armamentId) => group.armamentIds.includes(armamentId))
                ? { valid: true }
                : { valid: false, error: 'unknownAction' };
        }
        default:
            return { valid: false, error: 'unknownCommand' };
    }
}
