import { syncQidahenCorePieceCollections } from '../../domain/coreDerivedState';
import { getQidahenPendingBattleActingFaction } from '../../domain/battleState';
import { buildQidahenActionWindowEntryState } from '../../domain/actionWindowEntryState';
import { createQidahenTurnData } from '../../domain/turnResolutionOpportunities';
import { QIDAHEN_TURN_RESOLUTION_FRAME } from '../../domain/turnResolutionTypes';
import { upsertActiveResolutionFrame } from '../../../../engine/systems/resolutionStack';
import { expect } from 'vitest';
import { getQidahenDiplomacySelectionForCore, getQidahenDriveTigerConsentSelectionForCore, getQidahenDriveTigerConsentSelectionFromInteraction, getQidahenKhanEdictSelectionForCore, getQidahenMaShiTradeSelectionForCore, getQidahenRecruitSelectionForCore, QidahenDomain } from '../../domain';

import { QIDAHEN_COMMANDS } from '../../domain/commands';
import { getQidahenCurrentWheelDispatchSelectionForCore, getQidahenInternalDispatchSelectionForCore } from '../../domain/dispatchSelectionBuilders';
import { getCurrentFactionId } from '../../domain/factionTurnAccessors';
import { isQidahenWheelDispatchPaymentPending } from '../../domain/wheelDispatchPayment';
import { getQidahenGrantPardonSelectionForCore } from '../../domain/selectionBuilders';
import { syncQidahenRuntimeInteractionState } from '../../domain/runtimeInteractions';
import type { QidahenCommand, QidahenCore, QidahenEvent, QidahenFactionId } from '../../domain/types';

import type { MatchState, RandomFn } from '../../../../engine/types';
import { executePipeline } from '../../../../engine/pipeline';
import { createRespondToPromptCommand, getCurrentInteractionSummary } from '../../../../engine/testing/interactionTestFacade';

import { engineConfig } from '../../game';

// 只承载七大恨领域测试的合法状态构造、命令执行和提示响应夹具。
export const random: RandomFn = {
    random: () => 0.5,
    d: () => 4,
    range: min => min,
    shuffle: items => [...items],
};

export type QidahenDiplomacySelectionSnapshot = ReturnType<typeof getQidahenDiplomacySelectionForCore>;

export const testRandom: RandomFn = {
    random: () => 0.5,
    d: () => 4,
    range: (min) => min,
    shuffle: <T>(array: T[]) => [...array],
};

export const diceSequence = (...rolls: number[]): RandomFn => {
    let cursor = 0;
    return {
        random: () => 0.5,
        d: () => rolls[cursor++] ?? 4,
        range: (min) => min,
        shuffle: <T>(array: T[]) => [...array],
    };
};

export const dieSidesRandom: RandomFn = {
    random: () => 0.5,
    d: (sides) => sides,
    range: (min) => min,
    shuffle: <T>(array: T[]) => [...array],
};

export const lindanInfluenceRegionIds = new Set([
    'city-region-1',
    'city-region-2',
    'city-region-3',
    'city-region-6',
    'city-region-8',
    'city-region-10',
    'city-region-14',
    'city-region-16',
    'city-region-17',
    'city-region-19',
    'city-region-20',
    'city-region-26',
]);

/** 交互、战斗、卡牌单元用例指定明方行动窗口。剧本先手另由正式开局测试覆盖。 */
export function mingTurn(randomFn: RandomFn = random): QidahenCore {
    const core = QidahenDomain.setup(['0', '1', '2'], randomFn);
    return { ...core, ...buildQidahenActionWindowEntryState('ming', { selectedRegionId: 'song-jin' }),
        currentPlayer: core.factions.ming.playerId };
}

/** 仅供测试独立手牌效果。正式轮盘到手牌的顺序由 turnResolution.test.ts 通过管线执行。 */
export function handWindow(state: MatchState<QidahenCore>): MatchState<QidahenCore> {
    const data = createQidahenTurnData(state.core);
    return upsertActiveResolutionFrame(state, {
        id: 'test-hand-action', kind: QIDAHEN_TURN_RESOLUTION_FRAME, ordering: 'stack', status: 'running',
        metadata: { qidahenTurn: { ...data, step: 'await-hand', handReturnStep: 'menu' } },
    });
}

export function stateOf(core: QidahenCore): MatchState<QidahenCore> {
    const normalizedCore: QidahenCore = core.turnPhase === 'action-window'
        ? (
            core.postBattleSelection ? { ...core, turnPhase: 'post-battle-decision' }
                : core.pendingTargetAction ? { ...core, turnPhase: 'resolve-pending' }
                    : core.wheelDispatchProgress ? { ...core, turnPhase: 'dispatch-targeting' }
                        : getDiplomacySelection(core) ? { ...core, turnPhase: 'diplomacy-choice' }
                            : core.recruitSelection ? { ...core, turnPhase: 'recruit-choice' }
                                : core.maShiTradeSelection ? { ...core, turnPhase: 'ma-shi-trade-choice' }
                                    : core.khanEdictSelection ? { ...core, turnPhase: 'khan-edict-choice' }
                                        : getQidahenDriveTigerConsentSelectionForCore(core) ? { ...core, turnPhase: 'drive-tiger-consent' }
                                            : core
        )
        : core;
    return syncQidahenRuntimeInteractionState({
        core: normalizedCore,
        sys: {} as MatchState<QidahenCore>['sys'],
    });
}

export function applyUnchecked(core: QidahenCore, command: QidahenCommand, randomFn: RandomFn = testRandom): QidahenCore {
    const state = command.type === 'EXECUTE_SELECTED_ACTION' || command.type === 'EXECUTE_ACTION'
        ? handWindow(stateOf(core)) : stateOf(core);
    const validation = QidahenDomain.validate(state, command);
    expect(validation.valid, `${command.type}: ${validation.error ?? 'invalid'}`).toBe(true);
    return QidahenDomain.execute(state, command, randomFn).reduce(
        (next, event) => QidahenDomain.reduce(next, event as QidahenEvent),
        core,
    );
}

export function payWheelDispatchDiscard(
    core: QidahenCore,
    playerId = core.currentPlayer,
    randomFn: RandomFn = testRandom,
): QidahenCore {
    if (!isQidahenWheelDispatchPaymentPending(core)) {
        return core;
    }
    const currentFactionId = getCurrentFactionId(core);
    const paymentCard = factionHandCards(core, currentFactionId).find((card) => (
        card.status !== 'disabled'
        && !core.selectedPaymentCardIds.includes(card.id)
    ));
    expect(paymentCard).toBeTruthy();
    const selected = core.selectedPaymentCardIds.length >= 1
        ? core
        : applyUnchecked(core, {
            type: QIDAHEN_COMMANDS.SELECT_PAYMENT_CARD,
            playerId,
            payload: { cardId: paymentCard!.id },
        }, randomFn);
    return applyUnchecked(selected, {
        type: QIDAHEN_COMMANDS.CONFIRM_WHEEL_DISPATCH_PAYMENT,
        playerId,
        payload: {},
    }, randomFn);
}

export function apply(core: QidahenCore, command: QidahenCommand, randomFn: RandomFn = testRandom): QidahenCore {
    const paidCore = command.type === QIDAHEN_COMMANDS.SELECT_REGION && isQidahenWheelDispatchPaymentPending(core)
        ? payWheelDispatchDiscard(core, command.playerId, randomFn)
        : core;
    return applyUnchecked(paidCore, command, randomFn);
}

export function getDriveTigerConsentSelection(core: QidahenCore) {
    return getQidahenDriveTigerConsentSelectionFromInteraction(stateOf(core).sys.interaction?.current);
}

export function getRecruitSelection(core: QidahenCore) {
    return getQidahenRecruitSelectionForCore(core);
}

export function getGrantPardonSelection(core: QidahenCore) {
    return getQidahenGrantPardonSelectionForCore(core);
}

export function getMaShiTradeSelection(core: QidahenCore) {
    return getQidahenMaShiTradeSelectionForCore(core);
}

export function chooseGrantPardonDestinationAndTroop(
    core: QidahenCore,
    targetRegionId: string,
    preferredSourceRegionId?: string,
): QidahenCore {
    const executorPlayerId = core.currentPlayer;
    const choosingDestination = core;
    expect(choosingDestination.turnPhase).toBe('grant-pardon-choice');
    expect(getGrantPardonSelection(choosingDestination)?.choices.some((choice) => (
        choice.targetRegionId === targetRegionId
    ))).toBe(true);
    const destinationSelected = apply(choosingDestination, {
        type: QIDAHEN_COMMANDS.SELECT_REGION,
        playerId: executorPlayerId,
        payload: { regionId: targetRegionId },
    });
    expect(getGrantPardonSelection(destinationSelected)?.targetRegionId).toBe(targetRegionId);

    let troopSelection = getGrantPardonSelection(destinationSelected);
    if (troopSelection?.opponentFactionId == null) {
        const intendedChoice = troopSelection?.choices.find((choice) => (
            preferredSourceRegionId == null || choice.sourceRegionId === preferredSourceRegionId
        ));
        expect(intendedChoice).toBeDefined();
        const opponentFactionId = intendedChoice!.sourceFactionId;
        const opponentSelected = apply(destinationSelected, {
            type: QIDAHEN_COMMANDS.RESOLVE_GRANT_PARDON_CHOICE,
            playerId: executorPlayerId,
            payload: { choiceId: `opponent:${opponentFactionId}` },
        });
        troopSelection = getGrantPardonSelection(opponentSelected);
        expect(troopSelection?.opponentFactionId).toBe(opponentFactionId);
        return selectGrantPardonTroop(opponentSelected, troopSelection, preferredSourceRegionId);
    }

    return selectGrantPardonTroop(destinationSelected, troopSelection, preferredSourceRegionId);
}

const selectGrantPardonTroop = (
    core: QidahenCore,
    selection: ReturnType<typeof getGrantPardonSelection>,
    preferredSourceRegionId?: string,
): QidahenCore => {
    expect(selection?.opponentFactionId).toBeDefined();
    const choice = selection!.choices.find((candidate) => (
        candidate.targetRegionId === selection!.targetRegionId
        && (preferredSourceRegionId == null || candidate.sourceRegionId === preferredSourceRegionId)
    ));
    expect(choice).toBeDefined();
    expect(choice!.sourceTokenId).toBeDefined();
    const sourcePlayerId = core.factions[choice!.sourceFactionId].playerId;
    return apply(core, {
        type: QIDAHEN_COMMANDS.SELECT_REGION,
        playerId: sourcePlayerId,
        payload: {
            regionId: choice!.sourceRegionId,
            tokenId: choice!.sourceTokenId,
        },
    });
};

export function payGrantPardonAndResolveTroop(
    core: QidahenCore,
    targetRegionId: string,
    preferredSourceRegionId?: string,
): QidahenCore {
    expect(core.turnPhase).toBe('action-window');
    expect(core.grantPardonSelection).toBeNull();
    expect(core.payment).toMatchObject({
        required: 3,
        selected: 0,
    });
    const first = apply(core, {
        type: QIDAHEN_COMMANDS.SELECT_PAYMENT_CARD,
        playerId: '0',
        payload: { cardId: 'hand-1' },
    });
    const second = apply(first, {
        type: QIDAHEN_COMMANDS.SELECT_PAYMENT_CARD,
        playerId: '0',
        payload: { cardId: 'hand-2' },
    });
    const third = apply(second, {
        type: QIDAHEN_COMMANDS.SELECT_PAYMENT_CARD,
        playerId: '0',
        payload: { cardId: 'hand-3' },
    });
    const choosingTarget = apply(third, {
        type: QIDAHEN_COMMANDS.EXECUTE_SELECTED_ACTION,
        playerId: '0',
        payload: {},
    });
    expect(choosingTarget.turnPhase).toBe('grant-pardon-choice');
    return chooseGrantPardonDestinationAndTroop(choosingTarget, targetRegionId, preferredSourceRegionId);
}

export function getKhanEdictSelection(core: QidahenCore) {
    return getQidahenKhanEdictSelectionForCore(core);
}

export function getDiplomacySelection(core: QidahenCore) {
    return getQidahenDiplomacySelectionForCore(core);
}

export function getInternalDispatchSelection(core: QidahenCore) {
    return getQidahenInternalDispatchSelectionForCore(core);
}

export function getWheelDispatchSelection(core: QidahenCore) {
    return getQidahenCurrentWheelDispatchSelectionForCore(core);
}

function payWheelDispatchDiscardPipeline(
    state: MatchState<QidahenCore>,
    playerId: string,
    playerIds: string[],
): MatchState<QidahenCore> {
    if (!isQidahenWheelDispatchPaymentPending(state.core)) {
        return state;
    }
    const currentFactionId = getCurrentFactionId(state.core);
    const paymentCard = factionHandCards(state.core, currentFactionId).find((card) => (
        card.status !== 'disabled'
        && !state.core.selectedPaymentCardIds.includes(card.id)
    ));
    expect(paymentCard).toBeTruthy();
    const selected = state.core.selectedPaymentCardIds.length >= 1
        ? state
        : executePipeline<QidahenCore, QidahenCommand, QidahenEvent>(
            { domain: QidahenDomain, systems: engineConfig.systems as any },
            state,
            {
                type: QIDAHEN_COMMANDS.SELECT_PAYMENT_CARD,
                playerId,
                payload: { cardId: paymentCard!.id },
            } as any,
            testRandom,
            playerIds,
        ).state;
    return executePipeline<QidahenCore, QidahenCommand, QidahenEvent>(
        { domain: QidahenDomain, systems: engineConfig.systems as any },
        selected,
        {
            type: QIDAHEN_COMMANDS.CONFIRM_WHEEL_DISPATCH_PAYMENT,
            playerId,
            payload: {},
        } as any,
        testRandom,
        playerIds,
    ).state;
}

export function applyPipeline(
    state: MatchState<QidahenCore>,
    command: { type: string; playerId: string; payload: Record<string, unknown> },
    playerIds: string[] = ['0', '1', '2'],
) {
    const paidState = command.type !== QIDAHEN_COMMANDS.SELECT_PAYMENT_CARD
        && command.type !== QIDAHEN_COMMANDS.CONFIRM_WHEEL_DISPATCH_PAYMENT
        && isQidahenWheelDispatchPaymentPending(state.core)
        ? payWheelDispatchDiscardPipeline(state, command.playerId, playerIds)
        : state;
    const result = executePipeline<QidahenCore, QidahenCommand, QidahenEvent>(
        { domain: QidahenDomain, systems: engineConfig.systems as any },
        command.type === QIDAHEN_COMMANDS.EXECUTE_ACTION || command.type === QIDAHEN_COMMANDS.EXECUTE_SELECTED_ACTION
            ? handWindow(paidState) : paidState,
        command as any,
        testRandom,
        playerIds,
    );
    if (command.type === QIDAHEN_COMMANDS.EXECUTE_WHEEL_MOVE && isQidahenWheelDispatchPaymentPending(result.state.core)) {
        return {
            ...result,
            state: payWheelDispatchDiscardPipeline(result.state, command.playerId, playerIds),
        };
    }
    return result;
}

export function getPromptSummary(state: MatchState<QidahenCore>) {
    return getCurrentInteractionSummary(state);
}

export function getPromptData<T extends Record<string, unknown>>(state: MatchState<QidahenCore>): T {
    return (state.sys.interaction?.current?.data ?? {}) as T;
}

export function getPromptSourceId(state: MatchState<QidahenCore>) {
    return getPromptSummary(state).sourceId;
}

export function respondToPrompt(
    state: MatchState<QidahenCore>,
    playerId: string,
    args: { optionId?: string; optionIds?: string[]; mergedValue?: unknown },
): MatchState<QidahenCore> {
    return applyPipeline(state, createRespondToPromptCommand(state, { playerId, ...args })).state;
}

export function expectNoPrompt(state: MatchState<QidahenCore>) {
    expect(getPromptSummary(state).id).toBeUndefined();
}

export function setFactionCharactersInPlay(
    core: QidahenCore,
    factionId: QidahenFactionId,
    characterIds: string[],
): QidahenCore {
    core.factions = {
        ...core.factions,
        [factionId]: {
            ...core.factions[factionId],
            characters: core.factions[factionId].characters.map((character) => ({
                ...character,
                inPlay: characterIds.includes(character.id),
            })),
        },
    };
    return core;
}

export function factionHandCards(core: QidahenCore, factionId: QidahenFactionId) {
    return core.handCards.filter((card) => card.faction === factionId);
}

export function keepOnlyMingHomelandFallback(core: QidahenCore, fallbackRegionId = 'song-jin'): QidahenCore {
    core.regions = core.regions.map((region) => {
        if (region.isLogicalRegion) {
            return region;
        }
        if (region.id === fallbackRegionId) {
            return {
                ...region,
                controller: 'ming',
                controlLabel: '大明',
                diplomacyMarkerFaction: null,
                diplomacyMarkerSide: null,
            };
        }
        if (region.controller === 'ming' && region.id !== fallbackRegionId) {
            return {
                ...region,
                controller: 'neutral',
                controlLabel: '中立',
                diplomacyMarkerFaction: null,
                diplomacyMarkerSide: null,
                troops: 0,
                specialTroops: [],
                cityState: region.cityState
                    ? {
                        ...region.cityState,
                        troops: 0,
                        specialTroops: [],
                    }
                    : region.cityState,
                siegeState: null,
            };
        }
        return region;
    });
    return core;
}

export function clearRuntimeBattleFixture(core: QidahenCore): QidahenCore {
    core.regions = core.regions.map((region) => {
        if (region.isLogicalRegion) {
            return region;
        }
        return {
            ...region,
            controller: 'neutral',
            controlLabel: '中立',
            diplomacyMarkerFaction: null,
            diplomacyMarkerSide: null,
            troops: 0,
            population: 0,
            specialTroops: [],
            cityState: null,
            siegeState: null,
        };
    });
    return core;
}

export function setRegionCavalry(
    core: QidahenCore,
    regionId: string,
    faction: 'ming' | 'mongol' | 'jin',
    count: number,
    level = 1,
): QidahenCore {
    const factionLabel = faction === 'ming' ? '大明' : faction === 'mongol' ? '蒙古' : '后金';
    core.regions = core.regions.map((region) => (
        region.id === regionId
            ? {
                ...region,
                controller: faction,
                controlLabel: factionLabel,
                troops: count,
                specialTroops: [
                    {
                        id: `${faction}-${regionId}-cavalry-lv${level}`,
                        label: `${factionLabel}骑兵`,
                        faction,
                        troopKind: 'cavalry',
                        count,
                        level,
                    },
                ],
            }
            : region
    ));
    return core;
}

export function setRegionInfantry(
    core: QidahenCore,
    regionId: string,
    faction: 'ming' | 'mongol' | 'jin',
    count: number,
    level = 1,
): QidahenCore {
    const factionLabel = faction === 'ming' ? '大明' : faction === 'mongol' ? '蒙古' : '后金';
    core.regions = core.regions.map((region) => (
        region.id === regionId
            ? {
                ...region,
                controller: faction,
                controlLabel: factionLabel,
                troops: count,
                specialTroops: [
                    {
                        id: `${faction}-${regionId}-infantry-lv${level}`,
                        label: `${factionLabel}步兵`,
                        faction,
                        troopKind: 'infantry',
                        count,
                        level,
                    },
                ],
            }
            : region
    ));
    return core;
}

/** 旧用例的一场完整战斗，逐步提交守方宣告、攻方结算和败方撤退。 */
export function resolveBattle(core: QidahenCore, command: Extract<QidahenCommand, { type: 'RESOLVE_PENDING_ACTION' }>, randomFn: RandomFn = testRandom): QidahenCore {
    let state = syncQidahenCorePieceCollections(core);
    for (const step of ['defender-declaration', 'tactics', 'retreat'] as const) {
        const pending = state.pendingTargetAction;
        if (!pending || (pending.battleStep ?? 'tactics') !== step) continue;
        const playerId = state.factions[getQidahenPendingBattleActingFaction(pending)].playerId;
        if (step === 'tactics') expect(playerId).toBe(command.playerId);
        state = applyUnchecked(state, { ...command, playerId }, randomFn);
    }
    return state;
}

export function grantPardonFixture(core = mingTurn(), receiver: 'ming' | 'mongol' | 'jin' = 'ming', source: 'ming' | 'jin' = 'jin'): QidahenCore {
    setRegionInfantry(core, 'jinzhou', source, 2, 2);
    setRegionInfantry(core, 'city-region-25', receiver, 2);
    setRegionInfantry(core, 'city-region-24', 'ming', 1);
    return syncQidahenCorePieceCollections(core);
}
