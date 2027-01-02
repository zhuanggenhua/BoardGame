import type { MarriageChoice } from './marriageDecision';
import type { CardPreviewRef } from '../../../core/types';
import type { Command, GameEvent, PlayerId } from '../../../engine/types';
import type { QidahenKoreaDeckCard } from './koreaCardState';
import type { QidahenChronologyState } from './chronologyCards';
import type { QidahenTurnResolutionAppliedEvent } from './turnResolutionTypes';

export type QidahenFactionId = 'ming' | 'mongol' | 'jin';
export type QidahenRetreatLossMode = 'rear-guard' | 'rout';

export type QidahenTroopKind = 'infantry' | 'cavalry' | 'artillery';
export type QidahenTroopClass = 'regular' | 'secondary' | 'auxiliary';
export type QidahenPlunderSource = 'attacker' | 'defender';
export type QidahenArmamentId =
    | 'artillery-tech'
    | 'red-coat-cannon'
    | 'fine-steel-saber'
    | 'infantry-armor'
    | 'cavalry-armor'
    | 'western-bastion'
    | 'long-barreled-musket'
    | 'cavalry-firearm'
    | 'manzhou-banners'
    | 'horse-breeding'
    | 'mongol-banners'
    | 'han-banners';

export interface QidahenArmamentState {
    id: QidahenArmamentId;
    name: string;
    level: number;
    sourceCardDefIds?: string[];
}

export type QidahenScenarioId = 'post-sarhu-1619' | 'shanhaiguan-1622' | 'dingmao-rebellion-1627';

export interface QidahenScenarioCharacterChoiceGroup {
    count: number;
    characterIds: string[];
}

export interface QidahenScenarioArmamentChoiceGroup {
    count: number;
    armamentIds: QidahenArmamentId[];
}

interface QidahenScenarioFactionPreset {
    factionId: QidahenFactionId;
    handCount: number;
    fixedCharacterIds: string[];
    characterChoiceGroups: QidahenScenarioCharacterChoiceGroup[];
    guaranteedArmamentLevels: Partial<Record<QidahenArmamentId, number>>;
    armamentChoiceGroups: QidahenScenarioArmamentChoiceGroup[];
    removedCharacterIds: string[];
}

export interface QidahenScenarioPreset {
    id: QidahenScenarioId;
    label: string;
    yearIndex: number;
    ruleSource: 'confirmed' | 'inferred';
    factionOrder: QidahenFactionId[];
    factions: Record<QidahenFactionId, QidahenScenarioFactionPreset>;
}

export interface QidahenScenarioChoiceSelections {
    characterChoiceSelections?: Partial<Record<string, string[]>>;
    armamentChoiceSelections?: Partial<Record<string, QidahenArmamentId[]>>;
}

export interface QidahenScenarioVoteOption {
    scenarioId: QidahenScenarioId;
    label: string;
    supportedPlayerCounts: number[];
    intro: string;
    overview: string;
}

export interface QidahenScenarioVoteState {
    playerCount: number;
    hostPlayerId: PlayerId;
    options: QidahenScenarioVoteOption[];
    votes: Record<PlayerId, QidahenScenarioId | null>;
}

export interface QidahenFactionSelectionState {
    availableFactionIds: QidahenFactionId[];
    selections: Partial<Record<PlayerId, QidahenFactionId>>;
    deployments?: Partial<Record<PlayerId, Record<string, QidahenTroopKind>>>;
}

export interface QidahenFactionState {
    id: QidahenFactionId;
    playerId: PlayerId;
    name: string;
    colorClass: string;
    vp: number;
    troops: number;
    grain: number;
    landTax: number;
    handLimit: number;
    handCount: number;
    drawPileCount: number;
    discardPileCount: number;
    drawPile: QidahenHandCard[];
    discardPile: QidahenHandCard[];
    developedCards: QidahenHandCard[];
    actionDiamonds: number;
    defeatMarkers: number;
    armaments: QidahenArmamentState[];
    characters: QidahenCharacterState[];
}

export interface QidahenCharacterState {
    id: string;
    name: string;
    faction: QidahenFactionId;
    number: number | 'X';
    inPlay: boolean;
    removedFromGame: boolean;
    canHoldDefeatMarker: boolean;
    defeatMarkers: number;
}

interface QidahenSiegeState {
    attackerFactionId: QidahenFactionId;
    attackerTroops: number;
    attackerSpecialTroops: QidahenSpecialTroopStack[];
    sourceRegionId: string;
}

interface QidahenCityState {
    troops: number;
    population: number;
    specialTroops: QidahenSpecialTroopStack[];
}

export type QidahenRegionEventMarkerKind = 'drought' | 'jala';

export interface QidahenRegionEventMarker {
    id: string;
    kind: QidahenRegionEventMarkerKind;
    label: string;
    sourceCardDefId: string;
    imageSrc?: string;
    mapLabel?: string;
}

interface QidahenRegionSummary {
    id: string;
    name: string;
    isLogicalRegion: boolean;
    primaryRuntimeRegionId: string;
    runtimeRegionIds: string[];
    controller: QidahenFactionId | 'neutral';
    diplomacyMarkerFaction: QidahenFactionId | null;
    diplomacyMarkerSide: 'friendly' | 'vassal' | null;
    x: number;
    y: number;
    troops: number;
    population: number;
    controlLabel: string;
    note: string;
    siegeState: QidahenSiegeState | null;
    cityState: QidahenCityState | null;
    eventMarkers: QidahenRegionEventMarker[];
    specialTroops: QidahenSpecialTroopStack[];
    adjacentRegionIds: string[];
    travelCostByRegionId: Record<string, number>;
    movementCostByRegionId: Record<string, number>;
    boundaryTypeByRegionId: Record<string, string>;
}

export interface QidahenSpecialTroopStack {
    id: string;
    label: string;
    faction: QidahenFactionId;
    originalFaction?: QidahenFactionId;
    troopClass?: QidahenTroopClass;
    troopKind: QidahenTroopKind;
    count: number;
    level: number;
    pieceIds?: string[];
}

type QidahenPieceLocation = 'field' | 'city' | 'siege-attacker';

export interface QidahenPiece {
    id: string;
    sourceStackId: string;
    label: string;
    faction: QidahenFactionId;
    originalFaction?: QidahenFactionId;
    troopClass?: QidahenTroopClass;
    troopKind: QidahenTroopKind;
    level: number;
    regionId: string;
    location: QidahenPieceLocation;
    rotationDeg: number;
}

export type QidahenCasualtyPriority = 'highest-level' | 'lowest-level';
export type QidahenBattleCasualtyPriority = QidahenCasualtyPriority | 'artillery-first';

export type QidahenBattleRollPhase = 'artillery' | 'cavalry' | 'infantry' | 'melee';

export interface QidahenBattleRoll {
    /** 一枚棋子可能投多颗骰。无实体的临时兵和旧战报没有此字段。 */
    pieceId?: string;
    troopKind: QidahenTroopKind;
    level: number;
    dieSides: number;
    /** 骰档修正前的棋子等级与本次实际加点来源，旧战报可缺。 */
    baseLevel?: number;
    modifiers?: { armament: number; character: number; tactic: number; melee: number; divisor: number };
    raw: number;
    value: number;
}

interface QidahenBattleRollStage {
    /** 按受击顺序公开每次消耗的防御值，旧战报没有该字段。 */
    blockedBy?: { attacker?: number; defender?: number };
    defensesPaid?: { attacker: number[]; defender: number[] };
    priorityNote?: string | null;
    /** 当段实际降级的公开棋子，零表示本段溃散。 */
    losses?: Record<string, number>;
    phase: QidahenBattleRollPhase;
    attackerRolls: QidahenBattleRoll[];
    defenderRolls: QidahenBattleRoll[];
    attackerTotal: number;
    defenderTotal: number;
    attackerDamage: number;
    defenderDamage: number;
}

export interface QidahenBattleMoraleResult {
    remainingLevels: Record<string, number>;
    destroyedTroops: number;
    survivingCombatTroops: number;
}

export interface QidahenDamageChoice {
    factionId: QidahenFactionId;
    phase: QidahenBattleRollPhase;
    remaining: number;
    candidates: { pieceId: string; troopKind: QidahenTroopKind; level: number; defense: number }[];
    choices: Record<string, string>;
    key: string;
    dice: number[];
}

export interface QidahenBattleRolls {
    damageChoice?: QidahenDamageChoice;
    cityBattle: boolean;
    stages: QidahenBattleRollStage[];
    attackerDamage: number;
    defenderDamage: number;
    attackerMorale: QidahenBattleMoraleResult;
    defenderMorale: QidahenBattleMoraleResult;
    summary: string;
}

/** 战斗公开后的战报，不包含未公开手牌或交互快照。 */
export interface QidahenPublicBattleReport {
    battleId: string;
    sourceRegionId: string | null;
    sourceRegionName: string | null;
    targetRegionId: string;
    targetRuntimeRegionId: string;
    targetRegionName: string;
    attackerFactionId: QidahenFactionId;
    defenderFactionId: QidahenFactionId | 'neutral';
    defenderLabel: string;
    selectedPieceIds: string[];
    /** 战斗公开后，供断线恢复画面的参战兵牌；不包含手牌。 */
    battlefield?: { pieces: QidahenPiece[]; mapTokens: QidahenMapToken[] };
    rolls: QidahenBattleRolls;
}

export interface QidahenActionChoice {
    id: string;
    label: string;
    cost: number;
    detail: string;
}

export type QidahenBattleMode = 'field' | 'city';

export interface QidahenBattleForceCommitment {
    id: string;
    sourceRegionId: string;
    sourceRegionName: string;
    sourceAvailableTroops: number;
    committedTroops: number;
    movementProfileId?: string | null;
    battleWidth: number;
    boundaryUnitCap: number | null;
    attackBoundaryType: string;
    selectedSpecialPieceIds?: string[];
    selectedGenericTroops?: number;
}

export interface QidahenBattleForceOutcome extends QidahenBattleForceCommitment {
    attackerLosses: number;
    survivingTroops: number;
    survivingSpecialTroops: QidahenSpecialTroopStack[];
}

export interface QidahenDefeatInDetailState {
    cardId: string;
    sourceCommitments: QidahenBattleForceCommitment[];
    phase: 'select-order' | 'resolving';
    orderedSourceRegionIds: string[];
    remainingSourceRegionIds: string[];
    currentSourceIndex: number | null;
    currentSourceRegionId: string | null;
}

export interface QidahenPincerAdvanceTroopChoice {
    id: string;
    tokenId: string;
    sourceRegionId: string;
    sourceRegionName: string;
    troopIndex: number;
    troopKind: QidahenTroopKind;
    pieceId: string | null;
    movementProfileId: 'infantry' | 'cavalry';
    pathRegionIds: string[];
    totalTravelCost: number;
    label: string;
}

export interface QidahenPincerAdvanceSelection {
    cardId: string;
    cardDefId: 'qidahen-atlas05-1632-pincer-advance';
    factionId: QidahenFactionId;
    targetRuntimeRegionId: string;
    targetRegionName: string;
    maxTroops: 2;
    choices: QidahenPincerAdvanceTroopChoice[];
    selectedChoiceIds: string[];
}

export type QidahenInfantryCavalryCombinedMode = 'withdraw-cavalry' | 'joint-attack';

export interface QidahenInfantryCavalryCombinedSelection {
    cardId: string;
    cardDefId: 'qidahen-atlas05-1628-infantry-cavalry-combined';
    factionId: QidahenFactionId;
    targetRegionName: string;
    infantryCount: number;
    cavalryCount: number;
}

export interface QidahenRaidAndAmbushSelection {
    cardId: string;
    cardDefId: 'qidahen-atlas05-1622-raid-and-ambush';
    factionId: QidahenFactionId;
    attackerFactionId: QidahenFactionId;
    targetRuntimeRegionId: string;
    targetRegionName: string;
    phase: 'offer' | 'select-troop-kind' | 'follow-up';
    eligibleTroopKinds: QidahenTroopKind[];
    selectedTroopKind: QidahenTroopKind | null;
}

export interface QidahenFeignedRetreatSelection {
    cardId: string;
    cardDefId: 'qidahen-atlas05-1660-feigned-retreat-lure-enemy';
    factionId: QidahenFactionId;
    attackerFactionId: QidahenFactionId;
    targetRuntimeRegionId: string;
    targetRegionName: string;
    pendingTargetAction: QidahenPendingTargetAction;
    cavalryPlunderPayload: PendingActionResolvedEvent['payload'];
}

export interface QidahenInstigateDefectionChoice {
    id: string;
    tokenId: string;
    pieceId: string;
    troopKind: QidahenTroopKind;
    label: string;
}

export interface QidahenInstigateDefectionSelection {
    following?: QidahenInstigateDefectionSelection;
    cardId: string;
    cardDefId: string;
    factionId: QidahenFactionId;
    targetRuntimeRegionId: string;
    targetRegionName: string;
    choices: QidahenInstigateDefectionChoice[];
}

export interface QidahenWuzhenChaohaChoice {
    id: string;
    tokenId: string;
    sourceRegionId: string;
    sourceRegionName: string;
    troopIndex: number;
    pieceId: string | null;
    label: string;
}

export interface QidahenWuzhenChaohaSelection {
    cardId: string;
    cardDefId: 'qidahen-atlas05-1650-wuzhen-chaoha-special';
    factionId: QidahenFactionId;
    targetRuntimeRegionId: string;
    targetRegionName: string;
    choices: QidahenWuzhenChaohaChoice[];
    artilleryTechBonus: number;
}

export interface QidahenWheelMoveChoice {
    id: string;
    label: string;
    steps: number;
    drawText: string;
    singleStepDraw?: number;
}

export interface QidahenWheelRecruitTrainProgress {
    source: 'wheel' | 'khan-edict';
    recruitDestination?: string;
    recruitKind?: QidahenTroopKind;
    phase: 'payment' | 'choose-action' | 'replace-recruit' | 'choose-recruit-kind' | 'choose-recruit-target' | 'choose-training-target' | 'extra-training-target';
    paymentPurpose: 'initial' | 'extra' | null;
    actionsCompleted: number;
    extraTrainingsCompleted: number;
    trainingOnly: boolean;
    summaryLines: string[];
}

export interface QidahenWheelRecruitTrainChoice {
    label?: string;
    id: string;
    kind: 'action' | 'finish' | 'extra-training' | 'recruit-target' | 'recruit-kind' | 'training-target' | 'replace-recruit';
    regionId?: string;
    regionName?: string;
    pieceId?: string;
    sourceStackId?: string;
    level?: number;
    targetLevel?: number;
    troopKind?: QidahenTroopKind;
    troopClass?: QidahenTroopClass;
    location?: 'field' | 'city' | 'generic-field' | 'generic-city';
}

export interface QidahenPendingTargetAction {
    plunderSource?: QidahenPlunderSource;
    battleReport?: QidahenPublicBattleReport;
    damageChoice?: QidahenDamageChoice;
    eidu?: QidahenTroopKind;
    waterRaid?: boolean;
    tacticWindow?: { phase: 'commit' | 'reveal' | 'done'; actor: QidahenFactionId };
    battleStep?: 'defender-declaration' | 'tactics' | 'retreat';
    resolvedBattleRolls?: QidahenBattleRolls;
    retreatFactionId?: QidahenFactionId;
    defenderDeclaration?: {
        defenderSortieBattle?: boolean;
        defenderHoldCity?: boolean;
        defenderCavalryEvasion?: boolean;
        defenderCavalryEvasionRegionId?: string;
    };
    actionId: 'raid' | 'marriage-subjugation' | 'wheel-dispatch' | 'drive-tiger';
    battleMode?: QidahenBattleMode;
    targetKind?: 'region' | 'siege-attacker' | 'siege-reinforce';
    title: string;
    attackerFactionId: QidahenFactionId;
    sourceRegionId: string | null;
    sourceRegionName: string | null;
    attackerPositionRegionId?: string | null;
    targetRegionId: string;
    targetRegionName: string;
    targetRuntimeRegionId: string;
    defenderFactionId: QidahenFactionId | 'neutral';
    defenderLabel: string;
    restriction: string;
    battleWidth: number;
    boundaryUnitCap: number | null;
    sourceAvailableTroops: number;
    committedTroops: number;
    movementProfileId?: string | null;
    attackPressure: number;
    attackBoundaryType: string;
    resolutionHint: string;
    defenderPayCost: number | null;
    marriageChoice?: MarriageChoice;
    forceCommitments?: QidahenBattleForceCommitment[];
    tacticModifiers?: QidahenBattleTacticModifier[];
    defeatInDetail?: QidahenDefeatInDetailState;
}

export interface QidahenBattleTacticModifier {
    id: string;
    sourceCardDefId: string | null;
    playedAt?: number;
    label: string;
    side: 'attacker' | 'defender';
    troopKind: QidahenTroopKind;
    levelBonus: number;
    levelOverride?: number;
    diceCountBonus?: number;
    rollValueBonus?: number;
    defenseBonus?: number;
    rollValueDivisor?: number;
    priorityRoll?: boolean;
    rollAsPhase?: Extract<QidahenBattleRollPhase, 'artillery' | 'cavalry' | 'infantry'>;
    rollUnitCount?: number;
    cancelEnemyTacticSourceCardDefIds?: string[];
    cancelEnemyPrioritySourceCardDefIds?: string[];
    cancelEnemyRollAsPhaseSourceCardDefIds?: string[];
    cavalryPlunderCounterDamageDisabled?: boolean;
    casualtyPriority?: QidahenBattleCasualtyPriority;
    convertEnemyTroopCount?: number;
    targetTroopClass?: QidahenTroopClass;
    targetTroopKind?: QidahenTroopKind;
    targetPieceId?: string;
    targetTokenId?: string;
    treatAsTroopKind?: QidahenTroopKind;
}

export interface QidahenWheelDispatchCandidate {
    battleMode?: QidahenBattleMode;
    targetKind?: 'region' | 'siege-attacker' | 'siege-reinforce';
    targetRegionId: string;
    targetRegionName: string;
    targetRuntimeRegionId: string;
    attackerPositionRegionId?: string | null;
    defenderFactionId: QidahenFactionId | 'neutral';
    defenderLabel: string;
    totalTravelCost: number;
    battleWidth: number;
    boundaryUnitCap: number | null;
    sourceAvailableTroops: number;
    committedTroops: number;
    attackPressure: number;
    attackBoundaryType: string;
    priorityTroops: number;
    resolutionHint: string;
    pathRegionIds: string[];
    pathLabel: string;
}

export interface QidahenWheelDispatchSelection {
    attackerFactionId: QidahenFactionId;
    sourceActionId?: 'wheel-dispatch' | 'drive-tiger' | 'khan-edict';
    preferredSourceRegionId: string | null;
    sourceRegionId: string;
    sourceRegionName: string;
    displayAnchorRegionId: string | null;
    displayAnchorRegionName: string | null;
    movementProfileId: string;
    movementProfileLabel: string;
    restriction: string;
    candidates: QidahenWheelDispatchCandidate[];
}
interface QidahenInternalDispatchCandidate {
    id: string;
    targetRegionId: string;
    targetRegionName: string;
    totalTravelCost: number;
    committedTroops: number;
    movedGenericTroops: number;
    movedSpecialTroops: QidahenSpecialTroopStack[];
    resolutionHint: string;
    pathRegionIds: string[];
    pathLabel: string;
}

interface QidahenGaoDiDispatchCandidate {
    id: string;
    mode: 'troops' | 'population';
    targetRegionId: string;
    targetRegionName: string;
    totalTravelCost: number;
    committedTroops: number;
    committedPopulation: number;
    movedGenericTroops: number;
    movedSpecialTroops: QidahenSpecialTroopStack[];
    resolutionHint: string;
    pathRegionIds: string[];
    pathLabel: string;
}

export interface QidahenGaoDiDispatchSelection {
    source: 'gao-di';
    title: string;
    summary: string;
    sourceRegionId: string;
    sourceRegionName: string;
    displayAnchorRegionId: string | null;
    displayAnchorRegionName: string | null;
    maxTroops: number;
    maxPopulation: number;
    candidateCardIds: string[];
    selectedCardId: string | null;
    candidates: QidahenGaoDiDispatchCandidate[];
}

export interface QidahenSunYuanhuaTechSelection {
    source: 'sun-yuanhua';
    title: string;
    summary: string;
    requiredCardCount: number;
    candidateCardIds: string[];
    selectedCardIds: string[];
    armamentId?: QidahenArmamentId | null;
}

export interface QidahenInternalDispatchSelection {
    source: 'wang-huazhen';
    title: string;
    summary: string;
    sourceRegionId: string;
    sourceRegionName: string;
    displayAnchorRegionId: string | null;
    displayAnchorRegionName: string | null;
    maxTroops: number;
    candidates: QidahenInternalDispatchCandidate[];
}

export interface QidahenKhanEdictChoice {
    id: 'recruit-train' | 'hire-dispatch';
    label: string;
    detail: string;
}

export interface QidahenDiplomacyChoice {
    id: 'hire-only' | 'place-friendly' | 'flip-vassal' | 'remove-marker';
    label: string;
    detail: string;
}

export interface QidahenDiplomacyResolvedStep {
    index: number;
    targetRegionId: string;
    targetRegionName: string;
    choiceId: Exclude<QidahenDiplomacyChoice['id'], 'hire-only'>;
    summary: string;
}

export interface QidahenRecruitChoice {
    id: 'level-2-troops' | 'level-4-chuanbing' | 'level-1-artillery' | `return:${string}`;
    label: string;
    detail: string;
    troopDelta: number;
}

export interface QidahenMaShiTradeChoice {
    returnPieceId?: string;
    troopCount: 1 | 2 | 3;
    label: string;
    detail: string;
}

export interface QidahenMaShiTradeSelection {
    replacement?: { returned: string[]; required: number };
    targetRegionId: string | null;
    targetRegionName: string | null;
    displayAnchorRegionId: string | null;
    displayAnchorRegionName: string | null;
    choices: QidahenMaShiTradeChoice[];
}

export interface QidahenGrantPardonChoice {
    id: string;
    sourceFactionId: QidahenFactionId;
    sourceFactionName: string;
    sourceTokenId?: string;
    sourcePieceId?: string;
    sourceTroopIndex?: number;
    sourceLocation?: 'field' | 'city';
    sourceRegionId: string;
    sourceRegionName: string;
    targetRegionId: string;
    targetRegionName: string;
    label: string;
    detail: string;
}

export interface QidahenGrantPardonSelection {
    title: string;
    summary: string;
    executionSource?: 'tribute-edict';
    executorFactionId?: QidahenFactionId;
    preferredSourceRegionId: string | null;
    targetRegionId: string | null;
    opponentFactionId: QidahenFactionId | null;
    sourceRegionId: string | null;
    sourceTokenId?: string | null;
    sourceLocation?: 'field' | 'city' | null;
    sourceRegionName: string | null;
    displayAnchorRegionId: string | null;
    displayAnchorRegionName: string | null;
    selectedChoiceId: string | null;
    choices: QidahenGrantPardonChoice[];
}

export interface QidahenDriveTigerConsentChoice {
    id: 'accept' | 'decline';
    label: string;
    detail: string;
}





export interface QidahenDriveTigerConsentSelection {
    commanderFactionId: QidahenFactionId;
    targetFactionId: QidahenFactionId;
    targetFactionName: string;
    dispatchSelection: QidahenWheelDispatchSelection;
    choices: QidahenDriveTigerConsentChoice[];
}

export interface QidahenRecruitSelection {
    replacement?: { choice: QidahenRecruitChoice; returned: string[]; required: number };
    targetRegionId: string | null;
    targetRegionName: string | null;
    displayAnchorRegionId: string | null;
    displayAnchorRegionName: string | null;
    choices: QidahenRecruitChoice[];
}

export interface QidahenKhanEdictSelection {
    preferredSourceRegionId: string | null;
    sourceRegionId: string | null;
    sourceRegionName: string | null;
    displayAnchorRegionId: string | null;
    displayAnchorRegionName: string | null;
    recruitTargetRegionId: string | null;
    recruitTargetRegionName: string | null;
    hireTargetRegionId: string | null;
    hireTargetRegionName: string | null;
    dispatchSourceRegionId: string | null;
    dispatchSourceRegionName: string | null;
    choices: QidahenKhanEdictChoice[];
}

export interface QidahenDiplomacySelection {
    source: 'wheel-hire' | 'khan-edict';
    title: string;
    preferredSourceRegionId: string | null;
    sourceRegionId: string | null;
    sourceRegionName: string | null;
    displayAnchorRegionId: string | null;
    displayAnchorRegionName: string | null;
    hireRegionId: string | null;
    hireRegionName: string | null;
    targetRegionId: string | null;
    targetRegionName: string | null;
    candidateTargetRegionIds: string[];
    targetHint: string;
    choices: QidahenDiplomacyChoice[];
    maxTargetCount: number;
    remainingTargetCount: number;
    resolvedSteps: QidahenDiplomacyResolvedStep[];
}

export interface QidahenDiplomacyProgress {
    source: 'wheel-hire' | 'khan-edict';
    preferredSourceRegionId: string | null;
    sourceRegionId: string | null;
    displayAnchorRegionId: string | null;
    displayAnchorRegionName: string | null;
    hireRegionId: string | null;
    hireRegionName: string | null;
    remainingTargetCount: number;
    resolvedSteps: QidahenDiplomacyResolvedStep[];
}

export interface QidahenPostBattleChoice {
    id: string;
    mode: 'occupy' | 'besiege' | 'withdraw';
    regionId: string | null;
    plunderPopulation: number;
    plunderSource: QidahenPlunderSource | null;
    label: string;
    detail: string;
}

export interface QidahenPostBattleSelection {
    battleReport?: QidahenPublicBattleReport;
    actionId: 'raid' | 'wheel-dispatch' | 'drive-tiger';
    battleMode?: QidahenBattleMode;
    targetKind?: 'region' | 'siege-attacker' | 'siege-reinforce';
    attackerFactionId: QidahenFactionId;
    sourceRegionId: string;
    sourceRegionName: string;
    attackerPositionRegionId?: string | null;
    targetRegionId: string;
    targetRegionName: string;
    targetRuntimeRegionId: string;
    committedTroops: number;
    survivingTroops: number;
    attackerLosses: number;
    movementProfileId?: string | null;
    attackerCasualtyPriority?: QidahenCasualtyPriority;
    attackerBattleCasualtyPriority?: QidahenBattleCasualtyPriority;
    originalController: QidahenFactionId | 'neutral';
    originalControlLabel: string;
    title: string;
    summary: string;
    battleRollSummary?: string | null;
    battleRolls?: QidahenBattleRolls | null;
    forceCommitments?: QidahenBattleForceCommitment[];
    forceOutcomes?: QidahenBattleForceOutcome[];
    choices: QidahenPostBattleChoice[];
}

export interface QidahenVictoryStatus {
    winnerFactionId: QidahenFactionId;
    winnerName: string;
    condition: 'hegemony' | 'prestige' | 'military';
    detail: string;
}

interface QidahenYearCardSlot {
    id: string;
    label: string;
    previewRef: CardPreviewRef;
}

export interface QidahenPaymentState {
    required: number;
    selected: number;
    prompt: string;
}

export interface QidahenFortificationState {
    id: string;
    label: string;
    maintenanceCost: number;
    ruined: boolean;
    dependencyRegionId: string | null;
    dependencyLabel: string | null;
    ruleNote: string;
}

export interface QidahenSeasonSummary {
    privateArmyDetailsFor?: QidahenFactionId;
    id: string;
    title: string;
    lines: string[];
    battleReport?: QidahenPublicBattleReport;
    mapResult?: {
        regionId: string;
        troopDelta: number;
        beforeTroops: number;
        afterTroops: number;
    };
    mapResults?: Array<{
        regionId: string;
        troopDelta: number;
        beforeTroops: number;
        afterTroops: number;
    }>;
}

export interface QidahenActiveEventCard {
    sourceCard?: QidahenHandCard;
    id: string;
    cardDefId: string;
    label: string;
    ownerFactionId: QidahenFactionId;
    rulesSummary: string | null;
}

export interface QidahenEventCharacterTargetChoice {
    id: string;
    characterId: string;
    characterName: string;
    factionId: QidahenFactionId;
    factionName: string;
    detail: string;
}

export interface QidahenEventCharacterTargetSelection {
    source: 'counter-spy-plot';
    title: string;
    summary: string;
    eventCardId: string;
    eventCardDefId: 'qidahen-atlas05-1600-counter-spy-plot';
    eventCardLabel: string;
    ownerFactionId: QidahenFactionId;
    ownerFactionName: string;
    paymentCardIds: string[];
    choices: QidahenEventCharacterTargetChoice[];
}

export interface QidahenEventOpponentHandChoice {
    id: string;
    cardId: string;
    cardLabel: string;
    cardDefId: string | null;
    detail: string;
}

export interface QidahenEventOpponentHandChoiceSelection {
    source:
        | 'ginseng-and-sable-opponent'
        | 'ginseng-and-sable-card'
        | 'tribute-edict-opponent'
        | 'tribute-edict-action'
        | 'mongol-nobles-congress-effect'
        | 'mongol-nobles-congress-play-character'
        | 'mongol-nobles-congress-return-character';
    title: string;
    summary: string;
    eventCardId: string;
    eventCardDefId:
        | 'qidahen-atlas05-1630-ginseng-and-sable'
        | 'qidahen-atlas05-1633-tribute-edict'
        | 'qidahen-atlas05-1623-mongol-nobles-congress';
    eventCardLabel: string;
    ownerFactionId: QidahenFactionId;
    ownerFactionName: string;
    targetFactionId?: QidahenFactionId;
    targetFactionName?: string;
    paymentCardIds: string[];
    choices: QidahenEventOpponentHandChoice[];
}

export type QidahenOpenGateSurrenderEffectChoice = 'jin-effect' | 'ming-effect' | 'both';

export interface QidahenOpenGateSurrenderSelection {
    phase: 'choose-effects' | 'jin-characters' | 'jin-troops' | 'ming-faction';
    eventCardId: string;
    eventCardDefId: 'qidahen-atlas05-1621-power-struggle-coup';
    eventCardLabel: string;
    ownerFactionId: QidahenFactionId;
    ownerFactionName: string;
    paymentCardIds: string[];
    effectChoice: QidahenOpenGateSurrenderEffectChoice | null;
    executeJinEffect: boolean;
    executeMingEffect: boolean;
    discardedJinCharacterIds: string[];
    requiredJinTroopLoss: number;
    rawRequiredJinTroopLoss: number;
    summaryLines: string[];
}

export interface QidahenHandCard {
    id: string;
    originDeck?: 'korea';
    label: string;
    faction: QidahenFactionId;
    previewRef: CardPreviewRef;
    accent: QidahenFactionId | 'neutral';
    status: 'idle' | 'selected' | 'payable' | 'disabled';
    cardKind?: 'unknown' | 'event' | 'armament' | 'tactic' | 'silver' | 'character' | 'scenario' | 'chronology' | 'card-back';
    armamentId?: QidahenArmamentId | null;
    cardDefId?: string | null;
    rulesSummary?: string | null;
    previewKind?: 'unknown' | 'character' | 'scenario' | 'chronology' | 'card-back';
    previewIdentityId?: string | null;
}

export interface QidahenHandLimitDiscardSelection {
    /** Present during plunder. Select the card to keep from the current pair. */
    remainingPlunderPairs?: string[][];
    factionId: QidahenFactionId;
    factionName: string;
    handLimit: number;
    handCount: number;
    requiredDiscardCount: number;
    candidateCardIds: string[];
    selectedCardIds: string[];
}

export interface QidahenMapToken {
    id: string;
    x: number;
    y: number;
    type: 'army' | 'control' | 'marker';
    faction: QidahenFactionId | 'neutral';
    regionId?: string;
    location?: 'field' | 'city' | 'siege-attacker';
    troopIndex?: number;
    troopKind?: QidahenTroopKind;
    pieceId?: string;
    imageSrc?: string;
    size?: number;
    value?: number | string;
    rotationDeg?: number;
}

interface QidahenRouteLine {
    id: string;
    tone: 'red' | 'blue';
    points: Array<{
        x: number;
        y: number;
    }>;
}

interface QidahenLogEntry {
    /** 已执行的公开动作。暗棋不传兵号、兵种或等级。 */
    march?: { from: string; to: string; reason?: 'evasion' };
    recruitedAt?: string;
    trainedRegions?: string[];
    publicText?: string;
    id: string;
    faction?: QidahenFactionId;
    text: string;
    timestamp?: number;
}

interface QidahenPendingScenarioCharacterChoice {
    id: string;
    factionId: QidahenFactionId;
    factionName: string;
    count: number;
    characterIds: string[];
    characterNames: string[];
}

interface QidahenPendingScenarioArmamentChoice {
    id: string;
    factionId: QidahenFactionId;
    factionName: string;
    count: number;
    armamentIds: QidahenArmamentId[];
    armamentNames: string[];
}

export interface QidahenRegionFocusState {
    defaultFocusRegionId: string;
    lockedSourceRegionId: string | null;
    currentTargetRegionId: string | null;
    displayAnchorRegionId: string | null;
}

export type TacticDecision = 'pass' | 'reveal' | 'conceal';
export type BattleOrders = Partial<Record<QidahenFactionId, { cardId: string | null; reveal?: boolean }>>;
export interface QidahenCore {
    battleOrders?: BattleOrders;
    fieldOrder?: import('./fieldOrders').FieldOrder;
    navy?: QidahenFactionId;
    supplyQueue?: { homeland?: 'base' | 'bonus'; chooseBanner?: boolean; regionId: string; stack: QidahenSpecialTroopStack; originalIds: string[] }[];
    /** 已过滤的接收端视图，不能从剩余的明兵反推暗兵。 */
    isPlayerView?: true;
    playerIds: PlayerId[];
    specialCardsEnabled: boolean;
    scenarioVote: QidahenScenarioVoteState | null;
    factionSelection: QidahenFactionSelectionState | null;
    scenarioId: QidahenScenarioId;
    scenarioLabel: string;
    pendingScenarioCharacterChoices: QidahenPendingScenarioCharacterChoice[];
    pendingScenarioArmamentChoices: QidahenPendingScenarioArmamentChoice[];
    currentFactionOrder: QidahenFactionId[];
    currentPlayer: PlayerId;
    roundNumber: number;
    currentYearIndex: number;
    currentYear: string;
    turnLabel: string;
    turnPhase:
        | 'action-window'
        | 'hand-limit-discard'
        | 'sun-yuanhua-tech-choice'
        | 'gao-di-dispatch-choice'
        | 'internal-dispatch-choice'
        | 'recruit-choice'
        | 'ma-shi-trade-choice'
        | 'grant-pardon-choice'
        | 'khan-edict-choice'
        | 'diplomacy-choice'
        | 'drive-tiger-consent'
        | 'event-character-target'
        | 'event-opponent-hand-choice'
        | 'open-gate-surrender'
        | 'dispatch-targeting'
        | 'resolve-pending'
        | 'post-battle-decision';
    wheelActionUsed: boolean;
    factionActionUsed: boolean;
    bonusFactionActionAvailable: boolean;
    bonusFactionActionUsed: boolean;
    lastFactionActionId: string | null;
    actionWheelPosition: string;
    selectedWheelMoveId: string;
    wheelMoveChoices: QidahenWheelMoveChoice[];
    wheelMoveSummary: string;
    selectedRegionId: string;
    explicitRegionId?: string | null;
    regionFocusState: QidahenRegionFocusState;
    selectedActionId: string;
    confirmedActionId?: string | null;
    selectedPaymentCardIds: string[];
    selectedHandActionCardId: string | null;
    trainedTroopPieceIdsThisTurn: string[];
    wheelRecruitTrainProgress: QidahenWheelRecruitTrainProgress | null;
    recruitSelection: QidahenRecruitSelection | null;
    maShiTradeSelection: QidahenMaShiTradeSelection | null;
    grantPardonSelection: QidahenGrantPardonSelection | null;
    khanEdictSelection: QidahenKhanEdictSelection | null;
    diplomacyProgress: QidahenDiplomacyProgress | null;
    handLimitDiscardSelection: QidahenHandLimitDiscardSelection | null;
    sunYuanhuaTechSelection: QidahenSunYuanhuaTechSelection | null;
    gaoDiDispatchSelection: QidahenGaoDiDispatchSelection | null;
    wheelDispatchProgress: QidahenWheelDispatchSelection | null;
    eventCharacterTargetSelection: QidahenEventCharacterTargetSelection | null;
    eventOpponentHandChoiceSelection: QidahenEventOpponentHandChoiceSelection | null;
    openGateSurrenderSelection: QidahenOpenGateSurrenderSelection | null;
    pendingTargetAction: QidahenPendingTargetAction | null;
    pincerAdvanceSelection: QidahenPincerAdvanceSelection | null;
    infantryCavalryCombinedSelection: QidahenInfantryCavalryCombinedSelection | null;
    raidAndAmbushSelection: QidahenRaidAndAmbushSelection | null;
    feignedRetreatSelection: QidahenFeignedRetreatSelection | null;
    instigateDefectionSelection: QidahenInstigateDefectionSelection | null;
    wuzhenChaohaSelection: QidahenWuzhenChaohaSelection | null;
    postBattleSelection: QidahenPostBattleSelection | null;
    lastCharacterActionWindowTriggerKey: string | null;
    lastSeasonSummary: QidahenSeasonSummary | null;
    activeEventCards: QidahenActiveEventCard[];
    hanseongPrestigeUnlocked: boolean;
    guihuaPrestigeMarkerController: QidahenFactionId | 'neutral' | null;
    victoryStatus: QidahenVictoryStatus | null;
    factions: Record<QidahenFactionId, QidahenFactionState>;
    regions: QidahenRegionSummary[];
    fortifications: QidahenFortificationState[];
    actionChoices: QidahenActionChoice[];
    yearCards: QidahenYearCardSlot[];
    chronology: QidahenChronologyState;
    payment: QidahenPaymentState;
    koreaDeckCount: number;
    koreaDrawPile: QidahenKoreaDeckCard[];
    koreaDiscardPile: QidahenKoreaDeckCard[];
    koreaDiscardCount: number;
    drawPileCount: number;
    discardPileCount: number;
    handCards: QidahenHandCard[];
    nextPieceSerial: number;
    pieces: QidahenPiece[];
    mapTokens: QidahenMapToken[];
    routeLines: QidahenRouteLine[];
    actionLog: QidahenLogEntry[];
}

export interface SelectRegionCommand extends Command<'SELECT_REGION'> {
    payload: {
        regionId: string;
        tokenId?: string;
    };
}

export interface ConfirmPreviewActionCommand extends Command<'CONFIRM_PREVIEW_ACTION'> {
    payload: {
        actionId: string;
        sourceHandCardId?: string;
    };
}

export interface CancelPreviewActionCommand extends Command<'CANCEL_PREVIEW_ACTION'> {
    payload: Record<string, never>;
}

export interface SelectWheelMoveCommand extends Command<'SELECT_WHEEL_MOVE'> {
    payload: {
        moveId: string;
    };
}

export interface ExecuteWheelMoveCommand extends Command<'EXECUTE_WHEEL_MOVE'> {
    payload: {
        moveId: string;
        opponentFactionId?: QidahenFactionId;
    };
}

export interface SelectPaymentCardCommand extends Command<'SELECT_PAYMENT_CARD'> {
    payload: {
        cardId: string;
    };
}

export interface ConfirmWheelDispatchPaymentCommand extends Command<'CONFIRM_WHEEL_DISPATCH_PAYMENT'> {
    payload: Record<string, never>;
}

export interface ConfirmWheelRecruitTrainPaymentCommand extends Command<'CONFIRM_WHEEL_RECRUIT_TRAIN_PAYMENT'> {
    payload: Record<string, never>;
}

export interface ResolveWheelRecruitTrainChoiceCommand extends Command<'RESOLVE_WHEEL_RECRUIT_TRAIN_CHOICE'> {
    payload: {
        choiceId: string;
    };
}

export interface SelectHandLimitDiscardCardCommand extends Command<'SELECT_HAND_LIMIT_DISCARD_CARD'> {
    payload: {
        cardId: string;
    };
}

export interface SelectGaoDiDispatchCardCommand extends Command<'SELECT_GAO_DI_DISPATCH_CARD'> {
    payload: {
        cardId: string;
    };
}

export interface SelectSunYuanhuaTechCardCommand extends Command<'SELECT_SUN_YUANHUA_TECH_CARD'> {
    payload: {
        cardId: string;
    };
}

export interface ResolveHandLimitDiscardCommand extends Command<'RESOLVE_HAND_LIMIT_DISCARD'> {
    payload: Record<string, never>;
}

export interface ResolveSunYuanhuaTechCommand extends Command<'RESOLVE_SUN_YUANHUA_TECH'> {
    payload: {
        choiceId: 'confirm' | 'skip';
    };
}

export interface ResolveGaoDiDispatchCommand extends Command<'RESOLVE_GAO_DI_DISPATCH'> {
    payload: {
        choiceId: string;
    };
}

export interface ResolveInternalDispatchCommand extends Command<'RESOLVE_INTERNAL_DISPATCH'> {
    payload: {
        choiceId: string;
    };
}

interface ExecuteSelectedActionCommand extends Command<'EXECUTE_SELECTED_ACTION'> {
    payload: Record<string, never>;
}

interface ExecuteActionCommand extends Command<'EXECUTE_ACTION'> {
    payload: {
        actionId: string;
    };
}

export interface ResolvePendingActionCommand extends Command<'RESOLVE_PENDING_ACTION'> {
    payload: MarriageChoice & {
        casualtyPieceId?: string;
        passShelter?: string;
        passDefenseIndex?: number;
        committedTroops?: number;
        selectedPieceIds?: string[];
        retreatLossMode?: QidahenRetreatLossMode;
        defenderSortieBattle?: boolean;
        defenderHoldCity?: boolean;
        defenderCavalryEvasion?: boolean;
        defenderCavalryEvasionRegionId?: string;
        attackerCavalryPlunder?: boolean;
        attackerCavalryPlunderSource?: QidahenPlunderSource;
        attackerCasualtyPriority?: QidahenCasualtyPriority;
        defenderCasualtyPriority?: QidahenCasualtyPriority;
    };
}

export interface PlayTacticCardCommand extends Command<'PLAY_TACTIC_CARD'> {
    payload: {
        decision?: TacticDecision;
        cardId: string;
    };
}

export interface PlayBattleResponseEventCardCommand extends Command<'PLAY_BATTLE_RESPONSE_EVENT_CARD'> {
    payload: {
        cardId: string;
    };
}

export interface TogglePincerAdvanceTroopCommand extends Command<'TOGGLE_PINCER_ADVANCE_TROOP'> {
    payload: {
        choiceId: string;
    };
}

export interface ResolvePincerAdvanceCommand extends Command<'RESOLVE_PINCER_ADVANCE'> {
    payload: Record<string, never>;
}

export interface CancelPincerAdvanceCommand extends Command<'CANCEL_PINCER_ADVANCE'> {
    payload: Record<string, never>;
}

export interface ResolveInfantryCavalryCombinedCommand extends Command<'RESOLVE_INFANTRY_CAVALRY_COMBINED'> {
    payload: {
        mode: QidahenInfantryCavalryCombinedMode;
    };
}

export interface ResolveInstigateDefectionCommand extends Command<'RESOLVE_INSTIGATE_DEFECTION'> {
    payload: {
        choiceId: string;
    };
}

export interface CancelInstigateDefectionCommand extends Command<'CANCEL_INSTIGATE_DEFECTION'> {
    payload: Record<string, never>;
}

export interface ResolveWuzhenChaohaCommand extends Command<'RESOLVE_WUZHEN_CHAOHA'> {
    payload: {
        choiceId: string;
    };
}

export interface CancelWuzhenChaohaCommand extends Command<'CANCEL_WUZHEN_CHAOHA'> {
    payload: Record<string, never>;
}

export interface ResolvePostBattleDecisionCommand extends Command<'RESOLVE_POST_BATTLE_DECISION'> {
    payload: {
        choiceId: string;
    };
}

export interface ResolveKhanEdictChoiceCommand extends Command<'RESOLVE_KHAN_EDICT_CHOICE'> {
    payload: {
        choiceId: QidahenKhanEdictChoice['id'];
    };
}

export interface ResolveDiplomacyChoiceCommand extends Command<'RESOLVE_DIPLOMACY_CHOICE'> {
    payload: {
        choiceId: QidahenDiplomacyChoice['id'];
    };
}

export interface ResolveMaShiTradeChoiceCommand extends Command<'RESOLVE_MA_SHI_TRADE_CHOICE'> {
    payload: {
        troopCount: QidahenMaShiTradeChoice['troopCount'];
    };
}

export interface ResolveDriveTigerConsentCommand extends Command<'RESOLVE_DRIVE_TIGER_CONSENT'> {
    payload: {
        choiceId: QidahenDriveTigerConsentChoice['id'];
    };
}

export interface ResolveRecruitChoiceCommand extends Command<'RESOLVE_RECRUIT_CHOICE'> {
    payload: {
        choiceId: QidahenRecruitChoice['id'];
    };
}

export interface ResolveGrantPardonChoiceCommand extends Command<'RESOLVE_GRANT_PARDON_CHOICE'> {
    payload: {
        choiceId: QidahenGrantPardonChoice['id'];
    };
}



export interface ResolveEventCharacterTargetCommand extends Command<'RESOLVE_EVENT_CHARACTER_TARGET'> {
    payload: {
        choiceId: string;
    };
}

export interface ResolveEventOpponentHandChoiceCommand extends Command<'RESOLVE_EVENT_OPPONENT_HAND_CHOICE'> {
    payload: {
        choiceId: string;
    };
}

interface ResolveScenarioCharacterChoiceCommand extends Command<'RESOLVE_SCENARIO_CHARACTER_CHOICE'> {
    payload: {
        groupId: string;
        characterIds: string[];
    };
}

interface ResolveScenarioArmamentChoiceCommand extends Command<'RESOLVE_SCENARIO_ARMAMENT_CHOICE'> {
    payload: {
        groupId: string;
        armamentIds: QidahenArmamentId[];
    };
}

interface CastScenarioVoteCommand extends Command<'CAST_SCENARIO_VOTE'> {
    payload: {
        scenarioId: QidahenScenarioId | null;
    };
}

interface SelectFactionCommand extends Command<'SELECT_FACTION'> {
    payload: {
        deployment?: Record<string, QidahenTroopKind>;
        factionId: QidahenFactionId;
    };
}

export type QidahenCommand =
    | CastScenarioVoteCommand
    | SelectFactionCommand
    | SelectRegionCommand
    | ConfirmPreviewActionCommand
    | CancelPreviewActionCommand
    | SelectWheelMoveCommand
    | ExecuteWheelMoveCommand
    | SelectPaymentCardCommand
    | ConfirmWheelDispatchPaymentCommand
    | ConfirmWheelRecruitTrainPaymentCommand
    | ResolveWheelRecruitTrainChoiceCommand
    | SelectHandLimitDiscardCardCommand
    | SelectSunYuanhuaTechCardCommand
    | SelectGaoDiDispatchCardCommand
    | ResolveHandLimitDiscardCommand
    | ResolveSunYuanhuaTechCommand
    | ResolveGaoDiDispatchCommand
    | ResolveInternalDispatchCommand
    | ExecuteSelectedActionCommand
    | ExecuteActionCommand
    | ResolvePendingActionCommand
    | PlayTacticCardCommand
    | PlayBattleResponseEventCardCommand
    | TogglePincerAdvanceTroopCommand
    | ResolvePincerAdvanceCommand
    | CancelPincerAdvanceCommand
    | ResolveInfantryCavalryCombinedCommand
    | ResolveInstigateDefectionCommand
    | CancelInstigateDefectionCommand
    | ResolveWuzhenChaohaCommand
    | CancelWuzhenChaohaCommand
    | ResolvePostBattleDecisionCommand
    | ResolveKhanEdictChoiceCommand
    | ResolveDiplomacyChoiceCommand
    | ResolveMaShiTradeChoiceCommand
    | ResolveDriveTigerConsentCommand
    | ResolveRecruitChoiceCommand
    | ResolveGrantPardonChoiceCommand

    | ResolveEventCharacterTargetCommand
    | ResolveEventOpponentHandChoiceCommand
    | ResolveScenarioCharacterChoiceCommand
    | ResolveScenarioArmamentChoiceCommand;

export interface RegionSelectedEvent extends GameEvent<'REGION_SELECTED'> {
    payload: {
        regionId: string;
        tokenId?: string;
        playerId: PlayerId;
        qidahenDiplomacySelection?: QidahenDiplomacySelection | null;
        qidahenInternalDispatchSelection?: QidahenInternalDispatchSelection | null;
        qidahenWheelDispatchSelection?: QidahenWheelDispatchSelection | null;
    };
}

export interface PreviewActionConfirmedEvent extends GameEvent<'PREVIEW_ACTION_CONFIRMED'> {
    payload: {
        actionId: string;
        playerId: PlayerId;
        sourceHandCardId?: string | null;
    };
}

export interface PreviewActionCancelledEvent extends GameEvent<'PREVIEW_ACTION_CANCELLED'> {
    payload: {
        playerId: PlayerId;
    };
}

export interface WheelMoveSelectedEvent extends GameEvent<'WHEEL_MOVE_SELECTED'> {
    payload: {
        moveId: string;
        playerId: PlayerId;
    };
}

export interface WheelMoveExecutedEvent extends GameEvent<'WHEEL_MOVE_EXECUTED'> {
    payload: {
        moveId: string;
        opponentFactionId?: QidahenFactionId;
        playerId: PlayerId;
    };
}

export interface PaymentCardSelectedEvent extends GameEvent<'PAYMENT_CARD_SELECTED'> {
    payload: {
        cardId: string;
        playerId: PlayerId;
    };
}

export interface WheelDispatchPaymentResolvedEvent extends GameEvent<'WHEEL_DISPATCH_PAYMENT_RESOLVED'> {
    payload: {
        playerId: PlayerId;
        cardIds: string[];
    };
}

export interface WheelRecruitTrainPaymentResolvedEvent extends GameEvent<'WHEEL_RECRUIT_TRAIN_PAYMENT_RESOLVED'> {
    payload: {
        playerId: PlayerId;
        cardIds: string[];
    };
}

export interface WheelRecruitTrainChoiceResolvedEvent extends GameEvent<'WHEEL_RECRUIT_TRAIN_CHOICE_RESOLVED'> {
    payload: {
        playerId: PlayerId;
        choiceId: string;
    };
}

export interface HandLimitDiscardCardSelectedEvent extends GameEvent<'HAND_LIMIT_DISCARD_CARD_SELECTED'> {
    payload: {
        cardId: string;
        playerId: PlayerId;
    };
}

export interface GaoDiDispatchCardSelectedEvent extends GameEvent<'GAO_DI_DISPATCH_CARD_SELECTED'> {
    payload: {
        cardId: string;
        playerId: PlayerId;
    };
}

export interface SunYuanhuaTechCardSelectedEvent extends GameEvent<'SUN_YUANHUA_TECH_CARD_SELECTED'> {
    payload: {
        cardId: string;
        playerId: PlayerId;
    };
}

export interface HandLimitDiscardResolvedEvent extends GameEvent<'HAND_LIMIT_DISCARD_RESOLVED'> {
    payload: {
        playerId: PlayerId;
    };
}

export interface SunYuanhuaTechResolvedEvent extends GameEvent<'SUN_YUANHUA_TECH_RESOLVED'> {
    payload: {
        playerId: PlayerId;
        choiceId: 'confirm' | 'skip';
    };
}

export interface GaoDiDispatchResolvedEvent extends GameEvent<'GAO_DI_DISPATCH_RESOLVED'> {
    payload: {
        playerId: PlayerId;
        choiceId: string;
    };
}

export interface InternalDispatchResolvedEvent extends GameEvent<'INTERNAL_DISPATCH_RESOLVED'> {
    payload: {
        playerId: PlayerId;
        choiceId: string;
        selection?: QidahenInternalDispatchSelection | null;
    };
}

export interface SelectedActionExecutedEvent extends GameEvent<'SELECTED_ACTION_EXECUTED'> {
    payload: {
        actionId: string;
        cardIds: string[];
        playerId: PlayerId;
    };
}

export interface PendingActionResolvedEvent extends GameEvent<'PENDING_ACTION_RESOLVED'> {
    payload: MarriageChoice & {
        passShelter?: string;
        passDefenseIndex?: number;
        playerId: PlayerId;
        pendingTargetAction?: QidahenPendingTargetAction | null;
        committedTroops?: number;
        retreatLossMode?: QidahenRetreatLossMode;
        defenderSortieBattle?: boolean;
        defenderHoldCity?: boolean;
        defenderCavalryEvasion?: boolean;
        defenderCavalryEvasionRegionId?: string;
        attackerCavalryPlunder?: boolean;
        attackerCavalryPlunderSource?: QidahenPlunderSource;
        attackerCasualtyPriority?: QidahenCasualtyPriority;
        defenderCasualtyPriority?: QidahenCasualtyPriority;
        battleRolls?: QidahenBattleRolls | null;
        battleVisualReport?: QidahenPublicBattleReport;
        feignedRetreatResponseResolved?: boolean;
    };
}

export interface TacticCardPlayedEvent extends GameEvent<'TACTIC_CARD_PLAYED'> {
    payload: {
        decision?: TacticDecision;
        playerId: PlayerId;
        cardId: string;
    };
}

export interface BattleResponseEventCardPlayedEvent extends GameEvent<'BATTLE_RESPONSE_EVENT_CARD_PLAYED'> {
    payload: {
        playerId: PlayerId;
        cardId: string;
    };
}

export interface PincerAdvanceTroopToggledEvent extends GameEvent<'PINCER_ADVANCE_TROOP_TOGGLED'> {
    payload: {
        playerId: PlayerId;
        choiceId: string;
    };
}

export interface PincerAdvanceResolvedEvent extends GameEvent<'PINCER_ADVANCE_RESOLVED'> {
    payload: {
        playerId: PlayerId;
    };
}

export interface PincerAdvanceCancelledEvent extends GameEvent<'PINCER_ADVANCE_CANCELLED'> {
    payload: {
        playerId: PlayerId;
    };
}

export interface InfantryCavalryCombinedResolvedEvent extends GameEvent<'INFANTRY_CAVALRY_COMBINED_RESOLVED'> {
    payload: {
        playerId: PlayerId;
        mode: QidahenInfantryCavalryCombinedMode;
    };
}

export interface InstigateDefectionResolvedEvent extends GameEvent<'INSTIGATE_DEFECTION_RESOLVED'> {
    payload: {
        playerId: PlayerId;
        choiceId: string;
    };
}

export interface InstigateDefectionCancelledEvent extends GameEvent<'INSTIGATE_DEFECTION_CANCELLED'> {
    payload: {
        playerId: PlayerId;
    };
}

export interface WuzhenChaohaResolvedEvent extends GameEvent<'WUZHEN_CHAOHA_RESOLVED'> {
    payload: {
        playerId: PlayerId;
        choiceId: string;
    };
}

export interface WuzhenChaohaCancelledEvent extends GameEvent<'WUZHEN_CHAOHA_CANCELLED'> {
    payload: {
        playerId: PlayerId;
    };
}

export interface PostBattleDecisionResolvedEvent extends GameEvent<'POST_BATTLE_DECISION_RESOLVED'> {
    payload: {
        playerId: PlayerId;
        choiceId: string;
        selection?: QidahenPostBattleSelection | null;
    };
}

export interface KhanEdictChoiceResolvedEvent extends GameEvent<'KHAN_EDICT_CHOICE_RESOLVED'> {
    payload: {
        playerId: PlayerId;
        choiceId: QidahenKhanEdictChoice['id'];
        selection?: QidahenKhanEdictSelection | null;
    };
}

export interface DiplomacyChoiceResolvedEvent extends GameEvent<'DIPLOMACY_CHOICE_RESOLVED'> {
    payload: {
        playerId: PlayerId;
        choiceId: QidahenDiplomacyChoice['id'];
        selection?: QidahenDiplomacySelection | null;
    };
}

export interface MaShiTradeChoiceResolvedEvent extends GameEvent<'MA_SHI_TRADE_CHOICE_RESOLVED'> {
    payload: {
        playerId: PlayerId;
        troopCount: QidahenMaShiTradeChoice['troopCount'];
        selection?: QidahenMaShiTradeSelection | null;
    };
}

export interface RecruitChoiceResolvedEvent extends GameEvent<'RECRUIT_CHOICE_RESOLVED'> {
    payload: {
        playerId: PlayerId;
        choiceId: QidahenRecruitChoice['id'];
        selection?: QidahenRecruitSelection | null;
    };
}

export interface GrantPardonChoiceResolvedEvent extends GameEvent<'GRANT_PARDON_CHOICE_RESOLVED'> {
    payload: {
        playerId: PlayerId;
        choiceId: QidahenGrantPardonChoice['id'];
        selection?: QidahenGrantPardonSelection | null;
    };
}

export interface DriveTigerConsentResolvedEvent extends GameEvent<'DRIVE_TIGER_CONSENT_RESOLVED'> {
    payload: {
        playerId: PlayerId;
        choiceId: QidahenDriveTigerConsentChoice['id'];
        selection?: QidahenDriveTigerConsentSelection | null;
    };
}



export interface EventCharacterTargetResolvedEvent extends GameEvent<'EVENT_CHARACTER_TARGET_RESOLVED'> {
    payload: {
        playerId: PlayerId;
        choiceId: string;
        selection?: QidahenEventCharacterTargetSelection | null;
    };
}

export interface EventOpponentHandChoiceResolvedEvent extends GameEvent<'EVENT_OPPONENT_HAND_CHOICE_RESOLVED'> {
    payload: {
        playerId: PlayerId;
        choiceId: string;
        selection?: QidahenEventOpponentHandChoiceSelection | null;
    };
}

interface ScenarioCharacterChoiceResolvedEvent extends GameEvent<'SCENARIO_CHARACTER_CHOICE_RESOLVED'> {
    payload: {
        playerId: PlayerId;
        groupId: string;
        characterIds: string[];
    };
}

interface ScenarioArmamentChoiceResolvedEvent extends GameEvent<'SCENARIO_ARMAMENT_CHOICE_RESOLVED'> {
    payload: {
        playerId: PlayerId;
        groupId: string;
        armamentIds: QidahenArmamentId[];
    };
}

interface ScenarioVoteCastEvent extends GameEvent<'SCENARIO_VOTE_CAST'> {
    payload: {
        playerId: PlayerId;
        scenarioId: QidahenScenarioId | null;
    };
}

interface FactionSelectedEvent extends GameEvent<'FACTION_SELECTED'> {
    payload: {
        deployment?: Record<string, QidahenTroopKind>;
        playerId: PlayerId;
        factionId: QidahenFactionId;
    };
}

export type QidahenEvent =
    | QidahenTurnResolutionAppliedEvent
    | ScenarioVoteCastEvent
    | FactionSelectedEvent
    | RegionSelectedEvent
    | PreviewActionConfirmedEvent
    | PreviewActionCancelledEvent
    | WheelMoveSelectedEvent
    | WheelMoveExecutedEvent
    | PaymentCardSelectedEvent
    | WheelDispatchPaymentResolvedEvent
    | WheelRecruitTrainPaymentResolvedEvent
    | WheelRecruitTrainChoiceResolvedEvent
    | HandLimitDiscardCardSelectedEvent
    | SunYuanhuaTechCardSelectedEvent
    | GaoDiDispatchCardSelectedEvent
    | HandLimitDiscardResolvedEvent
    | SunYuanhuaTechResolvedEvent
    | GaoDiDispatchResolvedEvent
    | InternalDispatchResolvedEvent
    | SelectedActionExecutedEvent
    | PendingActionResolvedEvent
    | TacticCardPlayedEvent
    | BattleResponseEventCardPlayedEvent
    | PincerAdvanceTroopToggledEvent
    | PincerAdvanceResolvedEvent
    | PincerAdvanceCancelledEvent
    | InfantryCavalryCombinedResolvedEvent
    | InstigateDefectionResolvedEvent
    | InstigateDefectionCancelledEvent
    | WuzhenChaohaResolvedEvent
    | WuzhenChaohaCancelledEvent
    | PostBattleDecisionResolvedEvent
    | KhanEdictChoiceResolvedEvent
    | DiplomacyChoiceResolvedEvent
    | MaShiTradeChoiceResolvedEvent
    | RecruitChoiceResolvedEvent
    | GrantPardonChoiceResolvedEvent
    | DriveTigerConsentResolvedEvent

    | EventCharacterTargetResolvedEvent
    | EventOpponentHandChoiceResolvedEvent
    | ScenarioCharacterChoiceResolvedEvent
    | ScenarioArmamentChoiceResolvedEvent;

export interface QidahenCommandMap extends Record<string, unknown> {
    CAST_SCENARIO_VOTE: CastScenarioVoteCommand['payload'];
    SELECT_FACTION: SelectFactionCommand['payload'];
    SELECT_REGION: SelectRegionCommand['payload'];
    CONFIRM_PREVIEW_ACTION: ConfirmPreviewActionCommand['payload'];
    CANCEL_PREVIEW_ACTION: CancelPreviewActionCommand['payload'];
    SELECT_WHEEL_MOVE: SelectWheelMoveCommand['payload'];
    EXECUTE_WHEEL_MOVE: ExecuteWheelMoveCommand['payload'];
    SELECT_PAYMENT_CARD: SelectPaymentCardCommand['payload'];
    CONFIRM_WHEEL_DISPATCH_PAYMENT: ConfirmWheelDispatchPaymentCommand['payload'];
    CONFIRM_WHEEL_RECRUIT_TRAIN_PAYMENT: ConfirmWheelRecruitTrainPaymentCommand['payload'];
    RESOLVE_WHEEL_RECRUIT_TRAIN_CHOICE: ResolveWheelRecruitTrainChoiceCommand['payload'];
    SELECT_HAND_LIMIT_DISCARD_CARD: SelectHandLimitDiscardCardCommand['payload'];
    SELECT_SUN_YUANHUA_TECH_CARD: SelectSunYuanhuaTechCardCommand['payload'];
    SELECT_GAO_DI_DISPATCH_CARD: SelectGaoDiDispatchCardCommand['payload'];
    RESOLVE_HAND_LIMIT_DISCARD: ResolveHandLimitDiscardCommand['payload'];
    RESOLVE_SUN_YUANHUA_TECH: ResolveSunYuanhuaTechCommand['payload'];
    RESOLVE_GAO_DI_DISPATCH: ResolveGaoDiDispatchCommand['payload'];
    RESOLVE_INTERNAL_DISPATCH: ResolveInternalDispatchCommand['payload'];
    EXECUTE_SELECTED_ACTION: ExecuteSelectedActionCommand['payload'];
    EXECUTE_ACTION: ExecuteActionCommand['payload'];
    RESOLVE_PENDING_ACTION: ResolvePendingActionCommand['payload'];
    PLAY_TACTIC_CARD: PlayTacticCardCommand['payload'];
    PLAY_BATTLE_RESPONSE_EVENT_CARD: PlayBattleResponseEventCardCommand['payload'];
    TOGGLE_PINCER_ADVANCE_TROOP: TogglePincerAdvanceTroopCommand['payload'];
    RESOLVE_PINCER_ADVANCE: ResolvePincerAdvanceCommand['payload'];
    CANCEL_PINCER_ADVANCE: CancelPincerAdvanceCommand['payload'];
    RESOLVE_INFANTRY_CAVALRY_COMBINED: ResolveInfantryCavalryCombinedCommand['payload'];
    RESOLVE_INSTIGATE_DEFECTION: ResolveInstigateDefectionCommand['payload'];
    CANCEL_INSTIGATE_DEFECTION: CancelInstigateDefectionCommand['payload'];
    RESOLVE_WUZHEN_CHAOHA: ResolveWuzhenChaohaCommand['payload'];
    CANCEL_WUZHEN_CHAOHA: CancelWuzhenChaohaCommand['payload'];
    RESOLVE_POST_BATTLE_DECISION: ResolvePostBattleDecisionCommand['payload'];
    RESOLVE_KHAN_EDICT_CHOICE: ResolveKhanEdictChoiceCommand['payload'];
    RESOLVE_DIPLOMACY_CHOICE: ResolveDiplomacyChoiceCommand['payload'];
    RESOLVE_MA_SHI_TRADE_CHOICE: ResolveMaShiTradeChoiceCommand['payload'];
    RESOLVE_DRIVE_TIGER_CONSENT: ResolveDriveTigerConsentCommand['payload'];
    RESOLVE_RECRUIT_CHOICE: ResolveRecruitChoiceCommand['payload'];
    RESOLVE_GRANT_PARDON_CHOICE: ResolveGrantPardonChoiceCommand['payload'];

    RESOLVE_EVENT_CHARACTER_TARGET: ResolveEventCharacterTargetCommand['payload'];
    RESOLVE_EVENT_OPPONENT_HAND_CHOICE: ResolveEventOpponentHandChoiceCommand['payload'];
    RESOLVE_SCENARIO_CHARACTER_CHOICE: ResolveScenarioCharacterChoiceCommand['payload'];
    RESOLVE_SCENARIO_ARMAMENT_CHOICE: ResolveScenarioArmamentChoiceCommand['payload'];
    SYS_INTERACTION_RESPOND: {
        interactionId?: string;
        optionId?: string;
        optionIds?: string[];
        mergedValue?: unknown;
    };
}
