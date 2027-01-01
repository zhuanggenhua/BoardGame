import { PublicTraitor, SideMark } from "./publicSide";
import { publicTraitorId } from "./scenarioReader";
import { AudioManager } from "../../lib/audio/AudioManager";
import "./manor/hud.css";
import { FirstRuleHint } from "./manor/FirstRuleHint";
import "./manor/decisions.css";
import "./manor/table.css";
import "./manor/dialogs.css";
import { prepareTable } from "./manor/prepareTable";
import { PreparedStage, usePreparedStage } from "./manor/preparedStage";
import { DecisionSlip } from "./decisionSlip";
import { useSceneCombatMotion } from "./useSceneCombatMotion";
import { BetrayalMirrorHauntSurface } from "./mirrorHauntSurface";
import { useReducedMotionPreference } from "../../hooks/ui/useReducedMotionPreference";
import { useBetrayalAmbience } from './useBetrayalAmbience';
import React from "react";
import {
  resolveMapObjectInteraction,
  resolveMapObjectMonsterSelectionEligibility,
} from "./mapObjectInteractionModel";
import { useManorFeedback } from "./useManorFeedback";
import { getEventStreamEntries } from "../../engine/systems/EventStreamSystem";
import { Hourglass } from "lucide-react";
import { BetrayalTurnIntroSurface, useBetrayalTurnIntro } from "./turnIntroSurface";
import { useTranslation } from "react-i18next";
import {
  useTutorial,
  useTutorialBridge,
} from "../../contexts/TutorialContext";
import { UndoProvider } from "../../contexts/UndoContext";
import type { ActionBarAction } from "../../core/ui/types";
import { HudPortal } from "../../core";
import {
  playSound,
  useGameAudio,
} from "../../lib/audio/useGameAudio";
import { TutorialSelectionGate, useVisualSequenceGate } from "../../components/game/framework";
import { useGameMode } from "../../contexts/GameModeContext";
import { useMatchRoomExit } from "../../contexts/MatchRoomExitContext";
import { useEndgame } from "../../hooks/game/useEndgame";
import { SPECTATOR_PLAYER_ID } from "../../engine/playerView";
import { useRuntimeViewport } from "../../hooks/ui/useRuntimeViewport";
import { MOBILE_MAX_VIEWPORT_WIDTH } from "../../shared/mobileSupport";
import type { GameBoardProps } from "../../engine/transport/protocol";
import type {
  BetrayalCore,
  BetrayalDeckKind,
  BetrayalExplorerSummary,
  BetrayalInventoryCard,
  BetrayalRecentRollState,
  BetrayalRoomNode,
  BetrayalRoomPlacementPreview,
  BetrayalRoomTileAdjustmentOption,
  BetrayalTraitKey,
} from "./game";
import type { BetrayalCommandMap } from "./commandTypes";
import {
  BetrayalDomain,
  DEFAULT_BETRAYAL_RANDOM,
  EXPLORER_CATALOG,
  createBetrayalCharacterSelectCore,
} from "./game";
import { BETRAYAL_COMMANDS } from "./commands";
import {
  resolveBetrayalMapMoveCommandPayload,
  resolveBetrayalMapMovementReadModel,
} from "./movementReadModel";
import {
  resolveBetrayalExploreRoomCommandPayload,
  resolveExplorableRoomSlots,
  resolveNextRoomDiscoveryDeckKind,
  resolveRoomPlacementPreview,
  resolveRoomTileAdjustmentOptions,
} from "./roomDiscoveryModel";
import {
  resolveHelpingHandsTrollHandAttackCommandPayload,
  resolveHelpingHandsPendingAttackReward,
  resolveHelpingHandsStealableCards,
  resolveMummyPendingAttackReward,
  resolveMummyStealableCards,
  type BetrayalHelpingHandsTrollHandAttackOption,
} from "./hauntAttackRewardReadModel";
import { resolveBloodFromStoneSetupPlacementPlan } from "./bloodFromStoneSetupReadModel";
import { BETRAYAL_GUN_KEY } from "./audio.config";
import { resolveCorpseLootTargets } from "./deathStateReadModel";
import { resolveBetrayalMonsterRelationToExplorer } from "./entityRelationModel";
import { resolveBetrayalHauntRevealProtocol } from "./hauntSetupModel";
import {
  hasPendingControlledMonsterTurnStart,
  resolveBloodFromStoneMonsterTurnStatus,
  resolveHelpingHandsMonsterTurnStatus,
  type BetrayalMonsterActionSlot,
} from "./monsterActionReadModel";
import { isBetrayalPlayerControllingMonster } from "./hauntScenarioReadModel";
import { resolveBetrayalMonsterActionSelectionReadModel } from "./monsterActionSelectionReadModel";
import { resolveBetrayalMonsterStatuses } from "./monsterReadModel";
import { resolveBetrayalHauntSpecialActionTargetSelectionReadModel } from "./hauntSpecialActionReadModel";
import { resolveBetrayalHauntTokenInstances } from "./hauntTokenModel";
import {
  canUseBookForPendingEventRoll,
  canUseHolySymbolForDiscovery,
  canUseIdolToSkipEvent,
  canUseRecentRollRerollItemForRecentRoll,
  resolveBetrayalPossessionSpecialActionStatus,
  resolveRecentRollRerollSelectableDieIndices,
} from "./possessionActionReadModel";
import {
  resolveInventoryEffectId,
  resolveUseEffect,
} from "./possessionEffects";
import {
  resolveBetrayalHauntRisk,
  resolveBetrayalNumberTracks,
} from "./hauntProgress";
import {
  resolveBetrayalRoomEffectActionPresentation,
  resolveBetrayalRoomSpecialActionStatus,
} from "./roomActionReadModel";
import {
  resolveBetrayalTradeCardStatus,
  resolveBetrayalTradeDraftReadModel,
  resolveBetrayalTradeSelectionReadModel,
  type BetrayalTradeCardStatus,
} from "./trade";
import {
  resolvePossessionAtlasVisual,
  type BetrayalPossessionAtlasVisual,
} from "./possessionAtlas";
import { type BetrayalScenarioCardId } from "./scenarioConfig";
import {
  SCENARIO_BOOK_TURN_DURATION_MS,
  resolveScenarioReaderOpenPlan,
  resolveScenarioBookSpreadPages,
  type ScenarioBookTurnSnapshot,
} from "./scenarioReader";
import { resolveBetrayalScenarioReaderPresentation } from "./scenarioReaderPresentation";
import { BetrayalHauntRevealCue } from "./hauntRevealCueSurface";
import {
  ROOM_CANVAS_MIN_HEIGHT,
  ROOM_CANVAS_MIN_WIDTH,
  buildRoomMonsters,
  buildRoomOccupants,
  resolveBetrayalBoardRoomMapFloorState,
  resolveExplorerFloor,
  resolveExplorerFloorByPlayer,
  resolveFloorLabel,
  resolveOccupiedRoomMapFloors,
  resolveRoomCanvasLayout,
  roomTileAdjustmentSelectionsMatch,
  toRoomTileAdjustmentSelection,
} from "./roomMapModel";
import { resolveRoomEndTurnEffectHint } from "./roomPresentation";
import {
  buildDeckItems,
  buildDiscardItems,
} from "./deckPresentation";
import { BetrayalDeckStatusRailSurface } from "./deckStatusRailSurface";
import {
  resolveReferencePages,
  type ReferencePageId,
} from "./referencePresentation";
import {
  resolveBetrayalInventoryDisplayReadModel,
  resolveBetrayalInventoryRoomTargetReadModel,
  resolveBetrayalSelectedInventoryUseState,
  resolveBetrayalUsePossessionCommandPayload,
} from "./inventoryPresentation";
import {
  resolveBetrayalEventChoiceCommandPayload,
  resolveBetrayalPendingEventChoiceReadModel,
  type BetrayalEventChoiceSelection,
} from "./eventChoicePreview";
import { isBetrayalCore } from "./coreSnapshotGuard";
import {
  resolveBetrayalActivityPresentation,
  resolveBetrayalTraitDeltas,
  shouldPresentExplorerTraitChangeFeedback,
  type BetrayalTraitDelta,
} from "./activityPresentation";
import {
  buildLatestDiscoveryDisplayEntry,
  buildLatestDiscoveryKey,
  isHauntScenarioOpeningDiscovery,
  isHauntScenarioOpeningDiscoverySummary,
  removeBetrayalLatestDiscoveryQueueEntry,
  resolveBetrayalLatestDiscoveryQueueAfterCurrentEntry,
  resolveBetrayalLatestDiscoveryQueueAfterHauntRevealDismiss,
  resolveBetrayalLatestDiscoveryPanelPresentation,
  resolveBetrayalLatestDiscoverySelectionPresentation,
  shouldRestoreBetrayalDiscoveryAfterHauntRevealDismiss,
  type LatestDiscoveryDisplayEntry,
} from "./latestDiscoveryPresentation";
import {
  buildRecentRollDisplayKey,
  resolveEventRollConfirmationPresentation,
  resolveRecentRollAcknowledgementPresentation,
  resolveRecentRollActorLabel as resolveRecentRollActorLabelPresentation,
} from "./recentRollPresentation";
import { resolvePlayerName } from "./playerPresentation";
import { resolveBetrayalAttackLineOfSightSegments } from "./attackLineOfSightPresentation";
import {
  isDynamiteCardId,
  resolveBetrayalAttackDeclarationReadModel,
  resolveBetrayalAttackTargetingReadModel,
  resolveAttackWeaponCardStatuses,
  resolveAttackWeaponEffect,
  resolvePendingAttackRollConfirmationPlayerId,
} from "./attackRules";
import {
  adjustSelectedDamageTrait,
  countSelectedDamageTrait,
  pruneSelectedDamageTraits,
  resolveTraitDamageAssignableSteps,
} from "./traitPresentation";
import { BETRAYAL_TRAIT_MARKER_ASSETS } from "./traitAssets";
import {
  BETRAYAL_COVER_ASSET,
  BETRAYAL_OMEN_DECK_ASSET,
  BETRAYAL_TITLE_BANNER_ASSET,
} from "./uiAssets";
import { resolveDiscoveryAtlasVisual } from "./discoveryAtlas";
import { BetrayalInventoryRailSurface } from "./inventoryRailSurface";
import { BetrayalDamageAllocationSurface } from "./damageAllocationSurface";
import {
  canIncrementBetrayalDamageAllocationTrait,
  resolveBetrayalDamageAllocationBroochToggle,
  resolveBetrayalDamageAllocationCommandPayload,
  resolveBetrayalDamageAllocationReadModel,
  resolveBetrayalDamageAllocationTraitAdjustment,
} from "./damageAllocationReadModel";
import {
  resolveBetrayalRoomNodeTileVisual,
} from "./roomAtlas";
import { BetrayalTopPromptStackSurface } from "./topPromptStackSurface";
import {
  BetrayalAttackRewardStealStripSurface,
  BetrayalHelpingHandsRewardActionsSurface,
  BetrayalHelpingHandsTrollAttackActionsSurface,
  BetrayalMummyRewardActionsSurface,
} from "./attackRewardActionSurface";
import { BetrayalExploreDeclarationSurface } from "./exploreDeclarationSurface";
import { BetrayalEventChoiceSurface } from "./eventChoiceSurface";
import { resolveContinuousTraitRollChoice } from "./continuousTraitCheckPresentation";
import { useContinuousTraitSelection } from "./useContinuousTraitSelection";
import { BetrayalTableActionCueSurface } from "./tableActionCueSurface";
import { BetrayalActionDockSurface } from "./actionDockSurface";
import { resolveBetrayalBoardActionItems } from "./actionBarReadModel";
import { resolveBetrayalActionCueReadModel } from "./actionCueReadModel";
import {
  BetrayalSicknessExchangeBannerSurface,
  BetrayalTradeActionPanelSurface,
  BetrayalTradeCardSelectorSurface,
} from "./tradeCardSelectorSurface";
import {
  resolveBetrayalTradeActionCommand,
  resolveBetrayalTradeFlowReadModel,
} from "./tradeFlowReadModel";
import {
  resolveBetrayalBoardVisibleHauntTokensByRoomId,
  resolveBetrayalDustPresentation,
} from "./dustHauntPresentation";
import {
  resolveActiveBetrayalHauntTargetGuide,
  resolveBetrayalHauntTargetGuide,
} from "./hauntTargetGuideReadModel";
import {
  resolveBetrayalExplorerTargetSelectionAction,
  resolveBetrayalPreviewStateAfterExplorerTargetSelection,
} from "./explorerTargetSelectionReadModel";
import {
  resolveBetrayalDustHauntTraitSelector,
  resolveBetrayalHauntActionContext,
  resolveBetrayalHauntUseVisualPlan,
} from "./hauntActionContextReadModel";
import {
  MANOR_SFX,
  BETRAYAL_AUDIO_CONFIG,
  BETRAYAL_SCENARIO_PAGE_TURN_KEY,
} from "./audio.config";
import { BETRAYAL_MANIFEST } from "./manifest";
import {
  BetrayalConfirmButton,
  BETRAYAL_CONFIRM_BUTTON_CLASS,
} from "./confirmButtonSurface";
import { BetrayalDebugPanel } from "./debugPanelSurface";
import { useAiPlayback, useOnlineAiFrames } from "./useAiPlayback";
import { useOptionalGameClient } from "../../engine/transport/reactContext";
import { EndgameScreen } from "./endgameScreen";
import { CharacterSelectScreen } from "./characterSelectSurface";
import {
  ExplorerDetailsDialog,
  MonsterDetailsDialog,
} from "./entityDetailsSurface";
import { BetrayalRoomMapSurface } from "./roomMapSurface";
import { BetrayalRecentRollReviewSurface } from "./recentRollReviewSurface";
import {
  BetrayalVisualTransitionLayer,
  centerBetrayalRect,
  findBetrayalTestElement,
  readBetrayalViewportRect,
  type BetrayalVisualTransition,
} from "./visualTransitionSurface";
import {
} from "./visualTiming";
import { logMobileRuntimeCritical } from "../../lib/mobile/mobileRuntimeDebug";
import { BetrayalReferenceOverlaySurface } from "./referenceOverlaySurface";
import { BetrayalReferenceQuickActionsSurface } from "./referenceQuickActionsSurface";
import { BetrayalPreviewOverlaySurface } from "./previewOverlaySurface";
import { BetrayalScenarioStartOpeningStageSurface } from "./scenarioStartOpeningStageSurface";
import {
  BetrayalObservedExplorerPanelSurface,
  BetrayalTeammateListSurface,
} from "./playerStatusRailSurface";
import {
  createInitialPreviewState,
  resolveRoomPlacementCancellationState,
  resolveNextPreviewStateAfterCoreChange,
  type PreviewState,
} from "./previewStateModel";
import { BetrayalLatestDiscoverySurface } from "./latestDiscoverySurface";
import { buildBetrayalTutorialRuntimeSyncKey } from "./tutorialRuntimeSyncKey";

type Props = GameBoardProps<BetrayalCore, BetrayalCommandMap>;

const ASSETS = {
  titleBanner: BETRAYAL_TITLE_BANNER_ASSET,
  cover: BETRAYAL_COVER_ASSET,
  playerReference: {
    front: "betrayal/cards/player-reference-zh-front",
    back: "betrayal/cards/player-reference-zh-back",
    traitor: "betrayal/cards/traitor-reference-zh",
    monster: "betrayal/cards/monster-reference-zh",
  },
  traitorBack: "betrayal/cards/back-traitor",
  deck: {
    omen: BETRAYAL_OMEN_DECK_ASSET,
    item: "betrayal/cards/back-item",
    event: "betrayal/cards/back-event",
  } satisfies Record<BetrayalDeckKind, string>,
  trait: {
    ...BETRAYAL_TRAIT_MARKER_ASSETS,
  } satisfies Record<BetrayalTraitKey, string>,
  marker: {
    numberBlank: "betrayal/markers/number-blank",
  } as const,
  ui: {
    hauntRiskTrack: "betrayal/ui/trait-track-0-9",
  } as const,
} as const;

const BETRAYAL_PHONE_HUD_BASE_SCALE = 0.6;

function BetrayalHudRegion({
  portal,
  scale = 1,
  viewportHeight = 0,
  children,
}: {
  portal: boolean;
  scale?: number;
  viewportHeight?: number;
  children: React.ReactNode;
}) {
  if (!portal) {
    return <>{children}</>;
  }

  return (
    <HudPortal>
      <div
        className="betrayal-hud-portal-region"
        style={
          {
            "--betrayal-hud-scale": String(scale),
            "--betrayal-hud-inverse-scale": String(
              1 / Math.max(scale, 0.01),
            ),
            "--betrayal-hud-expanded-rail-height": `${Math.max(
              0,
              viewportHeight - 24,
            ) / Math.max(scale, 0.01)}px`,
          } as React.CSSProperties
        }
      >
        {children}
      </div>
    </HudPortal>
  );
}

export default function BetrayalBoard({
  G: liveState,
  dispatch,
  playerID,
  matchData,
  isMultiplayer,
  seatControllers,
  locale,
  reset,
}: Props) {
  const { t } = useTranslation(["game-betrayal", "common"]);
  const gameMode = useGameMode();
  const { frame: G, hold: holdOnlineFrame } = useOnlineAiFrames(
    liveState, isMultiplayer && !gameMode?.isSpectator ? playerID : null,
  );
  const runtimeViewport = useRuntimeViewport();
  const useViewportAnchoredHud =
    G?.core?.phase !== "endgame" &&
    BETRAYAL_MANIFEST.mobileHudPlacement === "portal" &&
    runtimeViewport.width > 0 &&
    runtimeViewport.height > 0 &&
    runtimeViewport.width <= MOBILE_MAX_VIEWPORT_WIDTH &&
    runtimeViewport.width > runtimeViewport.height;
  const statusRailRef = React.useRef<HTMLElement | null>(null);
  const [measuredPhoneHudScale, setMeasuredPhoneHudScale] = React.useState<
    number | null
  >(null);
  React.useEffect(() => {
    if (!useViewportAnchoredHud) {
      setMeasuredPhoneHudScale(null);
      return;
    }
    const availableHeight = Math.max(0, runtimeViewport.height - 24);
    const measure = () => {
      const rail =
        statusRailRef.current ??
        document.querySelector<HTMLElement>(
          '[data-testid="betrayal-status-rail"]',
        );
      if (!rail) return;
      const contentHeight = rail.scrollHeight;
      if (contentHeight <= 0) return;
      const nextScale = Math.min(
        BETRAYAL_PHONE_HUD_BASE_SCALE,
        availableHeight / contentHeight,
      );
      setMeasuredPhoneHudScale((previous) =>
        previous !== null && Math.abs(previous - nextScale) < 0.002
          ? previous
          : nextScale,
      );
    };

    const portalRoot =
      document.getElementById("hud-root") ?? document.body;
    let railObserver: MutationObserver | null = null;
    const attachRailObserver = () => {
      measure();
      if (railObserver) return;
      const rail =
        statusRailRef.current ??
        document.querySelector<HTMLElement>(
          '[data-testid="betrayal-status-rail"]',
        );
      if (!rail) return;
      railObserver = new MutationObserver(() => {
        requestAnimationFrame(measure);
      });
      railObserver.observe(rail, {
        childList: true,
        subtree: true,
        characterData: true,
      });
    };
    const portalObserver = new MutationObserver(attachRailObserver);
    portalObserver.observe(portalRoot, { childList: true, subtree: true });
    const frame = requestAnimationFrame(attachRailObserver);
    return () => {
      cancelAnimationFrame(frame);
      portalObserver.disconnect();
      railObserver?.disconnect();
    };
  }, [runtimeViewport.height, useViewportAnchoredHud]);
  const viewportHudScale = useViewportAnchoredHud
    ? measuredPhoneHudScale ?? BETRAYAL_PHONE_HUD_BASE_SCALE
    : Math.min(
        1,
        Math.max(BETRAYAL_PHONE_HUD_BASE_SCALE, runtimeViewport.width / 1920),
      );
  const {
    isActive: isTutorialActive,
    setAiPlaybackPaused,
    currentStep: tutorialStep,
    isPendingAnimation: isTutorialPendingAnimation,
    nextStep,
    animationComplete,
  } = useTutorial();
  const isTutorialMode = gameMode?.mode === "tutorial";
  const localClient = useOptionalGameClient();
  const runtimeDispatch = dispatch as unknown as (
    type: string,
    payload?: unknown,
  ) => void;
  const effectiveLocale = locale || "zh-CN";
  const {
    beginSequence: beginVisualSequence,
    endSequence: endVisualSequence,
    reset: resetVisualSequence,
    isVisualBusy,
  } = useVisualSequenceGate();
  const [isRoomRevealActive, setRoomRevealActive] = React.useState(false);
  const [visualTransition, setVisualTransition] =
    React.useState<BetrayalVisualTransition | null>(null);
  const visualTransitionIdRef = React.useRef(0);
  const activeVisualTransitionIdRef = React.useRef<string | null>(null);
  const baseCore = React.useMemo(
    () =>
      isBetrayalCore(G?.core) ? G.core : createBetrayalCharacterSelectCore(),
    [G],
  );
  const rollbackRevision = G?.sys?.undo?.rollbackRevision ?? 0;
  const [previousRollbackRevision, setPreviousRollbackRevision] =
    React.useState(rollbackRevision);
  const authoritativeHistoryRewound =
    rollbackRevision > previousRollbackRevision;
  const viewerPlayerId = String(
    playerID ?? baseCore.currentPlayer ?? baseCore.playerIds[0] ?? "0",
  );
  const viewerSeatController =
    seatControllers?.[viewerPlayerId] ?? baseCore.seatControllers?.[viewerPlayerId];
  const actorController = seatControllers?.[baseCore.currentPlayer] ?? baseCore.seatControllers?.[baseCore.currentPlayer];
  const watchingAi = baseCore.currentPlayer !== viewerPlayerId && !gameMode?.isSpectator &&
    (!isMultiplayer || playerID != null) && (actorController?.type === "local-ai" ||
      actorController?.type === "remote-ai" || (isTutorialMode && isTutorialActive && !!tutorialStep?.aiActions?.length));
  const { turnIntroKey, dismissTurnIntro } = useBetrayalTurnIntro({
    announceOpponent: false,
    phase: baseCore.phase,
    currentPlayer: baseCore.currentPlayer,
    viewerPlayerId,
    canAnnounceTurn:
      !gameMode?.isSpectator &&
      (!isMultiplayer || playerID != null) &&
      (!viewerSeatController || viewerSeatController.type === "human"),
    entries: getEventStreamEntries(G),
    rollbackRevision,
  });
  const tutorialRuntimeSyncKey = React.useMemo(
    () =>
      buildBetrayalTutorialRuntimeSyncKey({
        core: baseCore,
        sys: G?.sys,
      }),
    [G?.sys, baseCore],
  );
  useTutorialBridge(G?.sys?.tutorial, runtimeDispatch, tutorialRuntimeSyncKey);
  const beginBetrayalVisualTransition = React.useCallback(
    (transition: Omit<BetrayalVisualTransition, "id">) => {
      if (isVisualBusy || activeVisualTransitionIdRef.current) {
        return false;
      }
      const id = `transition-${visualTransitionIdRef.current + 1}`;
      visualTransitionIdRef.current += 1;
      activeVisualTransitionIdRef.current = id;
      beginVisualSequence();
      setVisualTransition({ ...transition, id });
      return true;
    },
    [beginVisualSequence, isVisualBusy],
  );
  const finishBetrayalVisualTransition = React.useCallback(
    (transitionId: string) => {
      const currentTransition = visualTransition;
      if (
        activeVisualTransitionIdRef.current !== transitionId ||
        !currentTransition
      ) {
        return;
      }
      // 先提交原始动作，再释放活动标记，避免 core 变化被 AI/远端观察器误判为第二次动画。
      currentTransition.onComplete?.();
      activeVisualTransitionIdRef.current = null;
      setVisualTransition(null);
      endVisualSequence();
    },
    [endVisualSequence, visualTransition],
  );
  const displayBaseCore = React.useMemo<BetrayalCore>(() => {
    if (playerID === null) {
      const spectatorViewCore = BetrayalDomain.playerView?.(
        baseCore,
        SPECTATOR_PLAYER_ID,
      ) as Partial<BetrayalCore> | undefined;
      if (!spectatorViewCore) {
        return baseCore;
      }
      return isBetrayalCore(spectatorViewCore)
        ? spectatorViewCore
        : { ...baseCore, ...spectatorViewCore };
    }
    const playerViewCore = BetrayalDomain.playerView?.(
      baseCore,
      viewerPlayerId,
    ) as Partial<BetrayalCore> | undefined;
    if (!playerViewCore) {
      return baseCore;
    }
    return isBetrayalCore(playerViewCore)
      ? playerViewCore
      : { ...baseCore, ...playerViewCore };
  }, [baseCore, playerID, viewerPlayerId]);
  const isGameOver = Boolean(G?.sys?.gameover) || baseCore.phase === "endgame";
  // 终局页沿用游戏自研的 EndgameScreen，这里接通重赛投票/重置与返回大厅。
  const matchRoomExit = useMatchRoomExit();
  const isEndgameSpectator =
    gameMode?.isSpectator === true || (isMultiplayer === true && playerID == null);
  const { rematchState: endgameRematchState, vote: endgameVote } = useEndgame({
    result: G?.sys?.gameover ?? undefined,
    playerID,
    reset,
    matchData,
    isMultiplayer,
  });
  const endgameMyVote =
    playerID != null ? endgameRematchState.votes[playerID] ?? false : false;
  const handleEndgameRematch = React.useCallback(() => {
    if (isMultiplayer) {
      endgameVote();
      return;
    }
    reset?.();
  }, [endgameVote, isMultiplayer, reset]);
  const handleEndgameBackToLobby = React.useCallback(() => {
    if (matchRoomExit?.exitToLobby) {
      void matchRoomExit.exitToLobby();
      return;
    }
    window.location.assign("/");
  }, [matchRoomExit]);
  const endgameRematchAction = React.useMemo(() => {
    if (isEndgameSpectator) return null;
    if (!isMultiplayer) {
      return { label: t("board.endgame.rematch"), onClick: handleEndgameRematch };
    }
    return {
      label: endgameRematchState.ready
        ? t("common:rematch.restarting")
        : endgameMyVote
          ? t("common:rematch.cancelVote")
          : t("common:rematch.votePlayAgain"),
      onClick: handleEndgameRematch,
      disabled: endgameRematchState.ready,
      hint:
        !endgameRematchState.ready && endgameMyVote
          ? t("common:rematch.waitingForOpponent")
          : undefined,
    };
  }, [
    endgameMyVote,
    endgameRematchState.ready,
    handleEndgameRematch,
    isEndgameSpectator,
    isMultiplayer,
    t,
  ]);
  const undoProviderValue = React.useMemo(
    () => ({
      G,
      dispatch: runtimeDispatch,
      playerID,
      isGameOver,
      isLocalMode: !isMultiplayer,
    }),
    [G, isGameOver, isMultiplayer, playerID, runtimeDispatch],
  );
  const reducedCombatMotion = useReducedMotionPreference();

  const [selectedExplorerId, setSelectedExplorerId] = React.useState(
    () =>
      baseCore.selectedExplorerByPlayerId[viewerPlayerId] ??
      EXPLORER_CATALOG[0]!.explorerId,
  );
  const pendingExplorerConfirmationRef = React.useRef<string | null>(null);
  const [previewState, setPreviewState] = React.useState<PreviewState>(() =>
    createInitialPreviewState(baseCore),
  );
  const [referenceOpen, setReferenceOpen] = React.useState(false);
  const [scenarioReaderOpen, setScenarioReaderOpen] = React.useState(false);
  React.useEffect(() => {
    if (isGameOver) {
      setScenarioReaderOpen(false);
      setReferenceOpen(false);
    }
  }, [isGameOver]);
  const [referenceSide, setReferenceSide] =
    React.useState<ReferencePageId>("front");
  const [
    referenceScenarioBookSpreadIndex,
    setReferenceScenarioBookSpreadIndex,
  ] = React.useState(0);
  const [
    referenceScenarioOpeningStageActive,
    setReferenceScenarioOpeningStageActive,
  ] = React.useState(false);
  const [
    referenceScenarioOpeningStageIncluded,
    setReferenceScenarioOpeningStageIncluded,
  ] = React.useState(false);
  const [referenceScenarioTurnDirection, setReferenceScenarioTurnDirection] =
    React.useState<"back" | "forward" | null>(null);
  const [referenceScenarioTurnSnapshot, setReferenceScenarioTurnSnapshot] =
    React.useState<ScenarioBookTurnSnapshot | null>(null);
  const pendingScenarioTurnTutorialAdvanceRef = React.useRef(false);
  const pendingScenarioTurnTutorialAdvanceTimerRef = React.useRef<number | null>(
    null,
  );
  const [
    scenarioStartOpeningCinematicKey,
    setScenarioStartOpeningCinematicKey,
  ] = React.useState<string | null>(null);
  const [
    dismissedScenarioStartOpeningCinematicKey,
    setDismissedScenarioStartOpeningCinematicKey,
  ] = React.useState<string | null>(null);
  const [roomPreviewId, setRoomPreviewId] = React.useState<string | null>(null);
  const [inventoryPreviewCardId, setInventoryPreviewCardId] = React.useState<
    string | null
  >(null);
  const [
    latestDiscoverySearchRevealIndex,
    setLatestDiscoverySearchRevealIndex,
  ] = React.useState(0);
  const [confirmedExorciseRollId, setConfirmedExorciseRollId] = React.useState<
    string | null
  >(null);
  const [settledRecentRollId, setSettledRecentRollId] = React.useState<
    string | null
  >(() => {
    const displayKey = buildRecentRollDisplayKey(baseCore.recentRoll);
    const pendingEventRollId = baseCore.pendingEventRollResolution?.rollId ?? null;
    if (!displayKey || baseCore.recentRoll?.id === pendingEventRollId) {
      return null;
    }
    return displayKey;
  });
  const completedTutorialUseBookRollKeyRef = React.useRef<string | null>(null);
  const completedTutorialUseRabbitFootRollKeyRef = React.useRef<string | null>(
    null,
  );
  const [flatRooms, setFlatRooms] = React.useState(() => {
    try { return localStorage.getItem("betrayal.flatRooms") === "true"; }
    catch { return false; }
  });
  const toggleRoomView = () => {
    setFlatRooms(!flatRooms);
    try { localStorage.setItem("betrayal.flatRooms", String(!flatRooms)); }
    catch { /* Storage can be disabled independently of the table. */ }
  };
  const [selectedRoomMapFloor, setSelectedRoomMapFloor] = React.useState<
    BetrayalRoomNode["floor"]
  >(() => resolveExplorerFloor(baseCore));
  const [roomMapManualCameraOwned, setRoomMapManualCameraOwned] = React.useState(false);
  const claimRoomMapManualCameraOwnership = React.useCallback(
    () => setRoomMapManualCameraOwned(true),
    [],
  );
  const [roomFocusPanTarget, setRoomFocusPanTarget] = React.useState<
    string | null
  >(null);
  const [roomFocusPanInstructionKey, setRoomFocusPanInstructionKey] =
    React.useState(0);
  const [roomFocusPanMode, setRoomFocusPanMode] = React.useState<
    "automatic" | "explicit"
  >("automatic");
  const roomGridRef = React.useRef<HTMLDivElement | null>(null);
  React.useLayoutEffect(() => {
    const pendingTransition = visualTransition;
    if (!pendingTransition || pendingTransition.targetRect || pendingTransition.worldMarkerTargetId) {
      return undefined;
    }

    let attempts = 0;
    let frameId: number | null = null;
    const resolveTarget = () => {
      const targetRect = readBetrayalViewportRect(
        findBetrayalTestElement(pendingTransition.targetTestId),
      );
      const fallbackRoomRect = pendingTransition.fallbackRoomTestId
        ? readBetrayalViewportRect(
            findBetrayalTestElement(pendingTransition.fallbackRoomTestId),
          )
        : null;
      const resolvedRect =
        targetRect ??
        (fallbackRoomRect
          ? centerBetrayalRect(
              fallbackRoomRect,
              pendingTransition.sourceRect.width,
              pendingTransition.sourceRect.height,
            )
          : null);
      if (resolvedRect) {
        setVisualTransition((currentTransition) =>
          currentTransition?.id === pendingTransition.id
            ? { ...currentTransition, targetRect: resolvedRect }
            : currentTransition,
        );
        return;
      }

      attempts += 1;
      if (attempts >= 12) {
        finishBetrayalVisualTransition(pendingTransition.id);
        return;
      }
      frameId = window.requestAnimationFrame(resolveTarget);
    };

    frameId = window.requestAnimationFrame(resolveTarget);
    return () => {
      if (frameId !== null) {
        window.cancelAnimationFrame(frameId);
      }
    };
  }, [
    baseCore,
    finishBetrayalVisualTransition,
    selectedRoomMapFloor,
    visualTransition,
  ]);
  const isExorciseRollReview =
    displayBaseCore.recentRoll?.kind === "hauntActionTraitCheck" &&
    (((displayBaseCore.recentRoll.sourceTitle === "驱魔" ||
      displayBaseCore.recentRoll.sourceTitle === "驱逐木乃伊") &&
      displayBaseCore.recentRoll.trait === "sanity") ||
      (displayBaseCore.phase === "endgame" && displayBaseCore.recentRoll.sourceTitle === "破咒")) &&
    confirmedExorciseRollId !== displayBaseCore.recentRoll.id;
  const isEndgameExorciseRollReview =
    displayBaseCore.phase === "endgame" && isExorciseRollReview;
  const core = React.useMemo<BetrayalCore>(
    () =>
      isEndgameExorciseRollReview
        ? {
            ...displayBaseCore,
            phase: "haunt",
            recommendedAction: "endTurn",
            endgameResult: null,
          }
        : displayBaseCore,
    [displayBaseCore, isEndgameExorciseRollReview],
  );
  const turnStartSpeedForHud = Number.isFinite(core.turnStartSpeed)
    ? core.turnStartSpeed
    : core.currentExplorer.traits.speed;
  const [latestDiscoveryQueue, setLatestDiscoveryQueue] = React.useState<
    LatestDiscoveryDisplayEntry[]
  >([]);
  const [latestDiscoveryPanelMountedId, setLatestDiscoveryPanelMountedId] =
    React.useState<string | null>(null);
  const [optimisticCardResolutionAcknowledgement, setOptimisticCardResolutionAcknowledgement] =
    React.useState<{ resolutionId: string; playerId: string } | null>(null);
  const [
    dismissedHauntRevealDiscoveryKey,
    setDismissedHauntRevealDiscoveryKey,
  ] = React.useState<string | null>(null);
  const [dismissedLatestDiscoveryKeys, setDismissedLatestDiscoveryKeys] =
    React.useState<ReadonlySet<string>>(() => new Set());
  React.useEffect(() => {
    const optimisticAcknowledgement = optimisticCardResolutionAcknowledgement;
    if (!optimisticAcknowledgement) {
      return;
    }
    const pendingResolution = baseCore.pendingCardResolutionQueue?.find(
      (resolution) => resolution.id === optimisticAcknowledgement.resolutionId,
    );
    if (
      !pendingResolution ||
      pendingResolution.acknowledgedPlayerIds?.includes(
        optimisticAcknowledgement.playerId,
      )
    ) {
      setOptimisticCardResolutionAcknowledgement(null);
    }
  }, [baseCore.pendingCardResolutionQueue, optimisticCardResolutionAcknowledgement]);
  const autoOpenedHauntScenarioReaderKeysRef = React.useRef<Set<string>>(
    new Set(),
  );
  const hasObservedHauntRevealAutoOpenStateRef = React.useRef(false);
  const previousHauntRevealAutoOpenKeyRef = React.useRef<string | null>(null);
  const [inspectedExplorerPlayerId, setInspectedExplorerPlayerId] =
    React.useState<string | null>(null);
  const [inspectedMonsterId, setInspectedMonsterId] = React.useState<
    string | null
  >(null);
  const allExplorers = React.useMemo(
    () => [core.currentExplorer, ...core.otherExplorers],
    [core.currentExplorer, core.otherExplorers],
  );
  const previousExplorerTraitsRef = React.useRef<
    Map<string, Record<BetrayalTraitKey, number>> | null
  >(null);
  const traitChangeSequenceRef = React.useRef(0);
  const traitChangeTimersRef = React.useRef<Map<string, number>>(new Map());
  const [traitChangeFeedbackByPlayerId, setTraitChangeFeedbackByPlayerId] =
    React.useState<
      Map<
        string,
        { presentationKey: string; deltas: readonly BetrayalTraitDelta[] }
      >
    >(() => new Map());
  React.useEffect(() => {
    const timers = traitChangeTimersRef.current;
    return () => {
      for (const timer of timers.values()) {
        window.clearTimeout(timer);
      }
      timers.clear();
    };
  }, []);
  React.useEffect(() => {
    const nextTraits = new Map(
      allExplorers.map((explorer) => [explorer.playerId, { ...explorer.traits }]),
    );
    const previousTraits = previousExplorerTraitsRef.current;
    previousExplorerTraitsRef.current = nextTraits;
    if (!previousTraits) {
      return undefined;
    }

    const changes = new Map<
      string,
      { presentationKey: string; deltas: readonly BetrayalTraitDelta[] }
    >();
    for (const explorer of allExplorers) {
      const deltas = resolveBetrayalTraitDeltas(
        previousTraits.get(explorer.playerId),
        explorer.traits,
      );
      if (deltas.length === 0) {
        continue;
      }
      traitChangeSequenceRef.current += 1;
      changes.set(explorer.playerId, {
        presentationKey: `trait-change-${traitChangeSequenceRef.current}-${explorer.playerId}`,
        deltas,
      });
    }
    if (
      !shouldPresentExplorerTraitChangeFeedback({
        explorerCount: allExplorers.length,
        changedCount: changes.size,
      })
    ) {
      return undefined;
    }

    if (changes.size && !authoritativeHistoryRewound) {
      const loss = [...changes.values()].some(({ deltas }) => deltas.some(delta => delta.amount < 0));
      playSound(loss ? MANOR_SFX.loss : MANOR_SFX.gain);
    }
    setTraitChangeFeedbackByPlayerId((current) => {
      const next = new Map(current);
      for (const [playerId, change] of changes) {
        next.set(playerId, change);
      }
      return next;
    });
    for (const [playerId, change] of changes) {
      const existingTimer = traitChangeTimersRef.current.get(playerId);
      if (existingTimer !== undefined) {
        window.clearTimeout(existingTimer);
      }
      const timer = window.setTimeout(() => {
        if (traitChangeTimersRef.current.get(playerId) === timer) {
          traitChangeTimersRef.current.delete(playerId);
        }
        setTraitChangeFeedbackByPlayerId((current) => {
          if (current.get(playerId)?.presentationKey !== change.presentationKey) {
            return current;
          }
          const next = new Map(current);
          next.delete(playerId);
          return next;
        });
      }, 2400);
      traitChangeTimersRef.current.set(playerId, timer);
    }
    return undefined;
  }, [allExplorers, authoritativeHistoryRewound]);
  const viewerExplorer =
    allExplorers.find((explorer) => explorer.playerId === viewerPlayerId) ??
    core.currentExplorer;
  const resolveRecentRollActorLabel = React.useCallback(
    (roll: BetrayalRecentRollState | null | undefined) =>
      resolveRecentRollActorLabelPresentation({
        roll,
        viewerPlayerId,
        explorers: allExplorers,
        matchData,
      }),
    [allExplorers, matchData, viewerPlayerId],
  );
  const [observedExplorerPlayerId, setObservedExplorerPlayerId] =
    React.useState<string | null>(null);
  const observationReturnPlayerIdRef = React.useRef<string | null>(null);
  const observedExplorer =
    (observedExplorerPlayerId
      ? allExplorers.find(
          (explorer) => explorer.playerId === observedExplorerPlayerId,
        )
      : null) ?? viewerExplorer;
  const isObservingOtherExplorer =
    observedExplorer.playerId !== viewerExplorer.playerId;
  const inspectedExplorer =
    allExplorers.find(
      (explorer) => explorer.playerId === inspectedExplorerPlayerId,
    ) ?? null;
  const inspectedExplorerTemplate = inspectedExplorer
    ? EXPLORER_CATALOG.find(
        (explorer) => explorer.explorerId === inspectedExplorer.explorerId,
      )
    : null;
  const inspectedExplorerRoomName = inspectedExplorer
    ? (core.rooms.find((room) => room.id === inspectedExplorer.roomId)?.name ??
      t("board.rooms.unknown"))
    : "";
  const inspectedMonster =
    core.monsters.find((monster) => monster.id === inspectedMonsterId) ?? null;
  const inspectedMonsterRoomName = inspectedMonster
    ? (core.rooms.find((room) => room.id === inspectedMonster.roomId)?.name ??
      t("board.rooms.unknown"))
    : "";
  const openExplorerDetails = React.useCallback((playerId: string) => {
    setInspectedExplorerPlayerId(playerId);
  }, []);
  const closeExplorerDetails = React.useCallback(() => {
    setInspectedExplorerPlayerId(null);
  }, []);
  const openMonsterDetails = React.useCallback((monsterId: string) => {
    setInspectedMonsterId(monsterId);
  }, []);
  const closeMonsterDetails = React.useCallback(() => {
    setInspectedMonsterId(null);
  }, []);
  React.useEffect(() => {
    if (
      inspectedMonsterId &&
      !core.monsters.some((monster) => monster.id === inspectedMonsterId)
    ) {
      setInspectedMonsterId(null);
    }
  }, [core.monsters, inspectedMonsterId]);
  const focusRoomOnMap = React.useCallback(
    (
      roomId: string,
      options: {
        pan?: boolean;
        panTarget?: string;
        mode?: "automatic" | "explicit";
      } = {},
    ) => {
      const targetRoom = core.rooms.find((room) => room.id === roomId);
      if (!targetRoom) {
        return;
      }
      const focusMode = options.mode ?? "explicit";
      if (options.pan !== false && focusMode === "explicit") {
        setRoomMapManualCameraOwned(false);
      }
      setSelectedRoomMapFloor(targetRoom.floor);
      const nextTarget =
        options.panTarget ?? `betrayal-room-${targetRoom.id}`;
      logMobileRuntimeCritical("BetrayalFocus", "focus-room-requested", {
        roomId,
        roomFloor: targetRoom.floor,
        nextTarget,
        pan: options.pan !== false,
        currentInstructionKey: roomFocusPanInstructionKey,
        viewerPlayerId,
        viewerRoomId: viewerExplorer.roomId,
        currentExplorerRoomId: core.currentExplorer.roomId,
        currentPlayer: core.currentPlayer,
      });
      setRoomFocusPanTarget(null);
      if (options.pan === false) {
        return;
      }
      setRoomFocusPanMode(focusMode);
      setRoomFocusPanInstructionKey((current) => current + 1);
      window.requestAnimationFrame(() => {
        setRoomFocusPanTarget(nextTarget);
      });
    },
    [core.currentExplorer.roomId, core.currentPlayer, core.rooms, roomFocusPanInstructionKey, viewerExplorer.roomId, viewerPlayerId],
  );
  const focusExplorerRoom = React.useCallback(
    (playerId: string | null) => {
      const targetExplorer =
        (playerId
          ? allExplorers.find((explorer) => explorer.playerId === playerId)
          : null) ?? viewerExplorer;
      const targetRoom = core.rooms.find(
        (room) => room.id === targetExplorer.roomId,
      );
      if (!targetRoom) {
        return;
      }
      focusRoomOnMap(targetRoom.id, {
        panTarget: `betrayal-explorer-figure-token-${targetExplorer.playerId}`,
      });
    },
    [allExplorers, core.rooms, focusRoomOnMap, viewerExplorer],
  );
  const focusMonsterRoom = React.useCallback(
    (monsterId: string | null) => {
      const monster = monsterId
        ? core.monsters.find((candidate) => candidate.id === monsterId)
        : null;
      if (monster) {
        focusRoomOnMap(monster.roomId);
      }
    },
    [core.monsters, focusRoomOnMap],
  );
  const clearSelectedInventoryInteraction = React.useCallback(() => {
    setPreviewState((previousState) => ({
      ...previousState,
      selectedInventoryCardId: null,
      selectedInventoryTargetPlayerId: null,
      selectedInventoryTargetRoomId: null,
      selectedInventoryReplacementRollTotal: null,
      selectedMaskTargetRoomIdsByTokenId: {},
      activeMaskTargetTokenId: null,
    }));
  }, []);
  const handleObserveExplorer = React.useCallback(
    (playerId: string) => {
      setInspectedExplorerPlayerId(null);
      clearSelectedInventoryInteraction();
      if (playerId === viewerExplorer.playerId) {
        observationReturnPlayerIdRef.current = null;
        setObservedExplorerPlayerId(null);
        focusExplorerRoom(null);
        return;
      }
      if (observedExplorerPlayerId === playerId) {
        const returnPlayerId = observationReturnPlayerIdRef.current;
        observationReturnPlayerIdRef.current = null;
        setObservedExplorerPlayerId(returnPlayerId);
        focusExplorerRoom(returnPlayerId);
        return;
      }
      observationReturnPlayerIdRef.current = observedExplorerPlayerId;
      setObservedExplorerPlayerId(playerId);
      focusExplorerRoom(playerId);
    },
    [
      clearSelectedInventoryInteraction,
      viewerExplorer.playerId,
      focusExplorerRoom,
      observedExplorerPlayerId,
    ],
  );
  const handleFocusSelfRoom = React.useCallback(() => {
    observationReturnPlayerIdRef.current = null;
    setObservedExplorerPlayerId(null);
    focusExplorerRoom(null);
    if (watchingAi) setRoomMapManualCameraOwned(true);
  }, [focusExplorerRoom, watchingAi]);

  const referencePages = React.useMemo(
    () => resolveReferencePages(core, ASSETS.playerReference),
    [core],
  );
  const currentReferencePage =
    referencePages.find((page) => page.id === referenceSide) ??
    referencePages[0]!;
  const scenarioReaderPresentation = React.useMemo(
    () =>
      resolveBetrayalScenarioReaderPresentation({
        core,
        viewerPlayerId,
        referenceScenarioOpeningStageActive,
        referenceScenarioOpeningStageIncluded,
        referenceScenarioBookSpreadIndex,
        scenarioStartOpeningCinematicKey,
        dismissedScenarioStartOpeningCinematicKey,
        text: t,
      }),
    [
      core,
      dismissedScenarioStartOpeningCinematicKey,
      referenceScenarioOpeningStageActive,
      referenceScenarioOpeningStageIncluded,
      referenceScenarioBookSpreadIndex,
      scenarioStartOpeningCinematicKey,
      t,
      viewerPlayerId,
    ],
  );
  const {
    activeHauntDossier,
    activeHauntTitle,
    activeHauntCaseLabel,
    scenarioReaderScope,
    scenarioReaderScopeLabel,
    scenarioReferenceButtonLabel,
    scenarioReferenceAccessibleLabel,
    referenceScenarioOpeningSection,
    scenarioStartOpeningSection,
    scenarioStartOpeningKey,
    shouldShowScenarioStartOpening,
    referenceScenarioPages,
    referenceScenarioBookSpreadCount,
    isReferenceScenarioOpeningStage,
    referenceScenarioReaderProgressLabel,
    referenceScenarioLeftPage,
    referenceScenarioRightPage,
    canTurnReferenceScenarioBack,
    canTurnReferenceScenarioForward,
  } = scenarioReaderPresentation;
  const canEnterReferenceScenarioBook = !(
    referenceScenarioOpeningStageActive && isTutorialActive && tutorialStep?.id === "haunt-hero-reader"
  );

  React.useEffect(() => {
    if (typeof document === "undefined") {
      return undefined;
    }
    if (
      !(
        shouldShowScenarioStartOpening ||
        (scenarioReaderOpen && isReferenceScenarioOpeningStage)
      )
    ) {
      return undefined;
    }
    const root = document.documentElement;
    const attrName = "data-betrayal-cinematic-stage";
    root.setAttribute(attrName, "true");
    return () => {
      root.removeAttribute(attrName);
    };
  }, [
    isReferenceScenarioOpeningStage,
    scenarioReaderOpen,
    shouldShowScenarioStartOpening,
  ]);

  React.useEffect(() => {
    if (authoritativeHistoryRewound) {
      return;
    }
    setPreviewState((previousState) =>
      resolveNextPreviewStateAfterCoreChange(baseCore, previousState),
    );
    setInventoryPreviewCardId(null);
  }, [authoritativeHistoryRewound, baseCore]);
  React.useEffect(() => {
    if (!referencePages.some((page) => page.id === referenceSide)) {
      setReferenceSide(referencePages[0]?.id ?? "front");
    }
  }, [referencePages, referenceSide]);
  React.useEffect(() => {
    setReferenceScenarioBookSpreadIndex(0);
    setReferenceScenarioOpeningStageActive(false);
    setReferenceScenarioOpeningStageIncluded(false);
  }, [activeHauntDossier.id]);
  React.useEffect(() => {
    if (
      inspectedExplorerPlayerId &&
      !allExplorers.some(
        (explorer) => explorer.playerId === inspectedExplorerPlayerId,
      )
    ) {
      setInspectedExplorerPlayerId(null);
    }
  }, [allExplorers, inspectedExplorerPlayerId]);
  React.useEffect(() => {
    if (
      observedExplorerPlayerId &&
      !allExplorers.some(
        (explorer) => explorer.playerId === observedExplorerPlayerId,
      )
    ) {
      observationReturnPlayerIdRef.current = null;
      setObservedExplorerPlayerId(null);
    }
  }, [allExplorers, observedExplorerPlayerId]);

  const clearPendingScenarioTurnTutorialAdvance = React.useCallback(() => {
    pendingScenarioTurnTutorialAdvanceRef.current = false;
    if (pendingScenarioTurnTutorialAdvanceTimerRef.current !== null) {
      window.clearTimeout(pendingScenarioTurnTutorialAdvanceTimerRef.current);
      pendingScenarioTurnTutorialAdvanceTimerRef.current = null;
    }
  }, []);

  const scheduleScenarioTurnTutorialAdvance = React.useCallback(() => {
    if (pendingScenarioTurnTutorialAdvanceTimerRef.current !== null) {
      window.clearTimeout(pendingScenarioTurnTutorialAdvanceTimerRef.current);
    }
    pendingScenarioTurnTutorialAdvanceRef.current = true;
    pendingScenarioTurnTutorialAdvanceTimerRef.current = window.setTimeout(() => {
      pendingScenarioTurnTutorialAdvanceTimerRef.current = null;
      if (!pendingScenarioTurnTutorialAdvanceRef.current) {
        return;
      }
      pendingScenarioTurnTutorialAdvanceRef.current = false;
      nextStep("auto");
    }, SCENARIO_BOOK_TURN_DURATION_MS + 160);
  }, [nextStep]);

  React.useEffect(() => clearPendingScenarioTurnTutorialAdvance, [
    clearPendingScenarioTurnTutorialAdvance,
  ]);

  const openScenarioReference = React.useCallback(() => {
    const tutorialScenarioStepId = tutorialStep?.id;
    const shouldAdvanceScenarioReferenceTutorial =
      isTutorialActive &&
      (tutorialScenarioStepId === "hero-attack-objective" ||
        tutorialScenarioStepId === "jack-spirit-objective" ||
        tutorialScenarioStepId === "traitor-objective");
    const isReadingTraitorObjective = isTutorialActive && tutorialScenarioStepId === "traitor-close-objective";
    const openPlan = resolveScenarioReaderOpenPlan(core, viewerPlayerId, {
      mode: shouldAdvanceScenarioReferenceTutorial || isReadingTraitorObjective
        ? "tutorialObjective"
        : "manualReview",
      hasOpeningSection: Boolean(referenceScenarioOpeningSection),
      bookSpreadCount: referenceScenarioBookSpreadCount,
    });
    const initialScenarioBookSpreadIndex =
      tutorialScenarioStepId === "jack-spirit-objective" ||
      tutorialScenarioStepId === "traitor-objective" || isReadingTraitorObjective
        ? Math.min(1, openPlan.bookSpreadCount - 1)
        : openPlan.initialBookSpreadIndex;
    const hauntRevealKey = openPlan.isPublicHauntRevealReader
      ? buildLatestDiscoveryKey(core)
      : null;
    clearPendingScenarioTurnTutorialAdvance();
    if (hauntRevealKey) {
      setDismissedLatestDiscoveryKeys((previousKeys) => {
        if (previousKeys.has(hauntRevealKey)) {
          return previousKeys;
        }
        const nextKeys = new Set(previousKeys);
        nextKeys.add(hauntRevealKey);
        return nextKeys;
      });
      setDismissedHauntRevealDiscoveryKey(hauntRevealKey);
      setLatestDiscoveryQueue((previousQueue) =>
        previousQueue.filter((entry) => entry.key !== hauntRevealKey),
      );
      if (
        core.recentRoll?.sourceTitle === core.latestDiscovery?.title &&
        buildRecentRollDisplayKey(core.recentRoll)
      ) {
        setPreviewState((previousState) => ({
          ...previousState,
          dismissedRecentRollId: buildRecentRollDisplayKey(core.recentRoll),
        }));
      }
    }
    setReferenceScenarioBookSpreadIndex(initialScenarioBookSpreadIndex);
    setReferenceScenarioOpeningStageIncluded(openPlan.includeOpeningStage);
    setReferenceScenarioOpeningStageActive(openPlan.includeOpeningStage);
    setReferenceScenarioTurnDirection(null);
    setReferenceScenarioTurnSnapshot(null);
    setScenarioReaderOpen(true);
    if (shouldAdvanceScenarioReferenceTutorial) {
      nextStep("auto");
    }
  }, [
    clearPendingScenarioTurnTutorialAdvance,
    core,
    isTutorialActive,
    nextStep,
    referenceScenarioBookSpreadCount,
    referenceScenarioOpeningSection,
    tutorialStep?.id,
    viewerPlayerId,
  ]);

  React.useEffect(() => {
    if (!isHauntScenarioOpeningDiscovery(core)) {
      return;
    }
    setLatestDiscoveryQueue([]);
  }, [core]);

  const enteredTraitorReadingStep = React.useRef(false);
  React.useEffect(() => {
    if (!isTutorialActive || tutorialStep?.id !== "traitor-close-objective") {
      enteredTraitorReadingStep.current = false;
      return;
    }
    if (enteredTraitorReadingStep.current) return;
    enteredTraitorReadingStep.current = true;
    if (!scenarioReaderOpen) openScenarioReference();
  }, [isTutorialActive, openScenarioReference, scenarioReaderOpen, tutorialStep?.id]);

  const closeReferenceOverlay = React.useCallback(() => {
    const shouldAdvanceScenarioReaderCloseTutorial =
      isTutorialActive &&
      scenarioReaderOpen &&
      (tutorialStep?.id === "haunt-hero-reader-close" || tutorialStep?.id === "traitor-close-objective");
    setReferenceOpen(false);
    setScenarioReaderOpen(false);
    setReferenceScenarioOpeningStageActive(false);
    setReferenceScenarioOpeningStageIncluded(false);
    clearPendingScenarioTurnTutorialAdvance();
    if (shouldAdvanceScenarioReaderCloseTutorial) {
      nextStep("auto");
    }
  }, [
    clearPendingScenarioTurnTutorialAdvance,
    isTutorialActive,
    nextStep,
    scenarioReaderOpen,
    tutorialStep?.id,
  ]);

  const openReferenceCards = React.useCallback(() => {
    setReferenceSide("front");
    setReferenceOpen(true);
  }, []);

  React.useEffect(() => {
    const occupied = new Set(Object.values(baseCore.selectedExplorerByPlayerId));
    setSelectedExplorerId(baseCore.selectedExplorerByPlayerId[viewerPlayerId] ??
      EXPLORER_CATALOG.find(({ explorerId }) => !occupied.has(explorerId))?.explorerId ??
      EXPLORER_CATALOG[0]!.explorerId);
  }, [baseCore, playerID, viewerPlayerId]);

  const dispatchCommand = React.useCallback(
    <Type extends keyof BetrayalCommandMap>(
      type: Type,
      payload: BetrayalCommandMap[Type],
      options: { allowDuringVisualBusy?: boolean } = {},
    ) => {
      if (isVisualBusy && !options.allowDuringVisualBusy) {
        return;
      }
      dispatch(type, payload);
    },
    [dispatch, isVisualBusy],
  );
  React.useEffect(() => {
    const pendingExplorerId = pendingExplorerConfirmationRef.current;
    if (
      !pendingExplorerId ||
      baseCore.phase !== "characterSelect" ||
      baseCore.selectedExplorerByPlayerId[viewerPlayerId] !== pendingExplorerId ||
      baseCore.readyPlayerIds.includes(viewerPlayerId)
    ) {
      return;
    }

    pendingExplorerConfirmationRef.current = null;
    dispatchCommand(BETRAYAL_COMMANDS.CONFIRM_EXPLORER, {});
  }, [baseCore, dispatchCommand, viewerPlayerId]);
  const startGirlTransferVisual = React.useCallback(
    ({
      sourceRoomId,
      targetTestId,
      targetFigureId,
      attachedTo,
      onComplete,
    }: {
      sourceRoomId: string;
      targetTestId: string;
      targetFigureId: string;
      attachedTo: "room" | "explorer" | "mummy";
      onComplete?: () => void;
    }) => {
      const girlToken = resolveBetrayalHauntTokenInstances(core).find(
        (token) => token.id === "mummy-girl-token",
      );
      const sourceRect = readBetrayalViewportRect(
        findBetrayalTestElement(
          `betrayal-room-haunt-token-${sourceRoomId}-mummy-girl-token`,
        ),
      );
      if (!girlToken || !sourceRect) {
        return false;
      }
      const grid = roomGridRef.current;
      const worldMarkerTargetId = grid?.dataset.mapRenderer === "three" ? targetFigureId : undefined;
      if (worldMarkerTargetId && !grid?.querySelector('[data-scene-marker-visual="marker:mummy-girl"][data-three-marker-ready]')) {
        return false;
      }
      return beginBetrayalVisualTransition({
        kind: "girl-transfer",
        sourceRect,
        targetRect: null,
        targetTestId,
        worldMarkerTargetId,
        girlToken,
        locale: effectiveLocale,
        missingTokenLabel: t("board.hauntTokens.officialTokenMissing"),
        attachedTo,
        onComplete,
      });
    },
    [beginBetrayalVisualTransition, core, effectiveLocale, t],
  );
  const applyOptimisticPreviewAfterCommand = React.useCallback(
    <Type extends keyof BetrayalCommandMap>(
      type: Type,
      payload: BetrayalCommandMap[Type],
      options: {
        keepSelectedInventoryCardId?: string | null;
        lastUsedInventoryCardId?: string | null;
      } = {},
    ) => {
      const command = {
        type,
        payload,
        playerId: viewerPlayerId,
        timestamp: Date.now(),
      } as Parameters<typeof BetrayalDomain.execute>[1];
      const validation = BetrayalDomain.validate(
        { core: baseCore, sys: {} as never },
        command,
      );
      if (!validation.valid) {
        return;
      }
      const nextCore = BetrayalDomain.execute(
        { core: baseCore, sys: {} as never },
        command,
        DEFAULT_BETRAYAL_RANDOM,
      ).reduce(
        (currentCore, event) => BetrayalDomain.reduce(currentCore, event),
        baseCore,
      );
      const nextPreviewState = createInitialPreviewState(nextCore);
      setPreviewState((previousState) => ({
        ...nextPreviewState,
        selectedInventoryCardId:
          options.keepSelectedInventoryCardId ??
          nextPreviewState.selectedInventoryCardId,
        lastUsedInventoryCardId:
          options.lastUsedInventoryCardId ??
          nextPreviewState.lastUsedInventoryCardId,
        dismissedLatestDiscoveryKey:
          buildLatestDiscoveryKey(nextCore) ===
          previousState.dismissedLatestDiscoveryKey
            ? previousState.dismissedLatestDiscoveryKey
            : nextPreviewState.dismissedLatestDiscoveryKey,
        dismissedRecentRollId:
          buildRecentRollDisplayKey(nextCore.recentRoll) ===
          previousState.dismissedRecentRollId
            ? previousState.dismissedRecentRollId
            : nextPreviewState.dismissedRecentRollId,
      }));
    },
    [baseCore, viewerPlayerId],
  );

  const handleSelectExplorer = React.useCallback(
    (explorerId: string) => {
      pendingExplorerConfirmationRef.current = null;
      setSelectedExplorerId(explorerId);
      dispatchCommand(BETRAYAL_COMMANDS.SELECT_EXPLORER, { explorerId });
    },
    [dispatchCommand],
  );

  const handleConfirmExplorer = React.useCallback(() => {
    if (
      baseCore.selectedExplorerByPlayerId[viewerPlayerId] !== selectedExplorerId
    ) {
      pendingExplorerConfirmationRef.current = selectedExplorerId;
      dispatchCommand(BETRAYAL_COMMANDS.SELECT_EXPLORER, {
        explorerId: selectedExplorerId,
      });
      return;
    }
    pendingExplorerConfirmationRef.current = null;
    dispatchCommand(BETRAYAL_COMMANDS.CONFIRM_EXPLORER, {});
  }, [
    baseCore.selectedExplorerByPlayerId,
    dispatchCommand,
    selectedExplorerId,
    viewerPlayerId,
  ]);

  const handleProposeScenarioCard = React.useCallback(
    (candidateId: BetrayalScenarioCardId) => {
      setScenarioStartOpeningCinematicKey(null);
      dispatchCommand(BETRAYAL_COMMANDS.PROPOSE_SCENARIO_CARD, {
        candidateId,
      });
    },
    [dispatchCommand],
  );

  const handleConfirmScenarioCard = React.useCallback(() => {
    setDismissedScenarioStartOpeningCinematicKey(null);
    setScenarioStartOpeningCinematicKey(scenarioStartOpeningKey);
    dispatchCommand(BETRAYAL_COMMANDS.CONFIRM_SCENARIO_CARD, {});
  }, [dispatchCommand, scenarioStartOpeningKey]);

  const handleStartScenario = React.useCallback(() => {
    setDismissedScenarioStartOpeningCinematicKey(null);
    setScenarioStartOpeningCinematicKey(scenarioStartOpeningKey);
    dispatchCommand(BETRAYAL_COMMANDS.START_SCENARIO, {});
  }, [dispatchCommand, scenarioStartOpeningKey]);
  const stage = usePreparedStage(baseCore.phase === "characterSelect", baseCore.rooms);
  React.useEffect(() => {
    if (!shouldShowScenarioStartOpening) return;
    return prepareTable(allExplorers, effectiveLocale);
  }, [allExplorers, effectiveLocale, shouldShowScenarioStartOpening]);

  // Warm the actual viewport once playback is stable. Stagger seats on shared devices.
  const [endingCoversTable, setEndingCoversTable] = React.useState(false);
  const [preparedOpening, setPreparedOpening] = React.useState<string | null>(null);
  const prepareDuringPlayback = (seconds: number) => {
    if (scenarioStartOpeningKey && preparedOpening !== scenarioStartOpeningKey &&
        seconds >= 4 + Math.max(0, baseCore.playerIds.indexOf(viewerPlayerId)) * 3) {
      React.startTransition(() => setPreparedOpening(scenarioStartOpeningKey));
    }
  };
  const dismissScenarioStartOpening = React.useCallback(() => {
    if (scenarioStartOpeningKey) {
      setDismissedScenarioStartOpeningCinematicKey(scenarioStartOpeningKey);
    }
    setScenarioStartOpeningCinematicKey(null);
  }, [scenarioStartOpeningKey]);
  // Hold the pawn at the check until rerolls are final. Rules and roll controls use the live core.
  const mapCore = React.useMemo(() => {
    const roll = core.recentRoll;
    const effect = roll?.roomEndTurn;
    if (effect?.kind !== "speedCheckFallToBasement" || !effect.nextPlayerId ||
        !effect.previousDestinationRoomId || core.currentExplorer.playerId !== roll?.playerId ||
        core.currentExplorer.roomId !== effect.previousDestinationRoomId) return core;
    return { ...core, activeRoomId: effect.originalRoomId,
      currentExplorer: { ...core.currentExplorer, roomId: effect.originalRoomId } };
  }, [core]);
  const roomOccupants = React.useMemo(() => buildRoomOccupants(mapCore), [mapCore]);
  const roomMonsters = React.useMemo(() => buildRoomMonsters(core), [core]);
  const movingExplorerPlayerId =
    visualTransition?.kind === "explorer-move"
      ? (visualTransition.explorer?.playerId ?? null)
      : null;
  const movingMonsterId =
    visualTransition?.kind === "monster-move"
      ? (visualTransition.monster?.id ?? null)
      : null;
  const movingGirlTokenId =
    visualTransition?.kind === "girl-transfer" && !visualTransition.worldMarkerTargetId
      ? (visualTransition.girlToken?.id ?? null)
      : null;
  const monsterStatuses = React.useMemo(
    () => resolveBetrayalMonsterStatuses(core),
    [core],
  );
  const monsterStatusById = React.useMemo(
    () =>
      new Map(
        monsterStatuses.map((status) => [status.monsterId, status.status]),
      ),
    [monsterStatuses],
  );
  const inspectedMonsterStatus = React.useMemo(
    () =>
      inspectedMonster
        ? (monsterStatuses.find(
            (status) => status.monsterId === inspectedMonster.id,
          ) ?? null)
        : null,
    [inspectedMonster, monsterStatuses],
  );
  const currentExplorerFloor = React.useMemo(
    () => resolveExplorerFloor(mapCore),
    [mapCore],
  );
  const viewerExplorerFloor = React.useMemo(
    () => resolveExplorerFloorByPlayer(core, viewerPlayerId),
    [core, viewerPlayerId],
  );
  const shouldFollowCurrentExplorerFloor =
    playerID != null && (core.currentPlayer === viewerPlayerId || (watchingAi && !roomMapManualCameraOwned));
  const previousFloorFollowTargetRef = React.useRef({
    currentPlayer: core.currentPlayer,
    currentExplorerFloor,
  });
  const previousTurnCameraPlayerRef = React.useRef<string>(core.currentPlayer);
  const isViewerActiveRoomTurn =
    !gameMode?.isSpectator &&
    (!isMultiplayer || playerID != null) &&
    core.currentPlayer === viewerPlayerId &&
    !resolveHelpingHandsMonsterTurnStatus(core).active &&
    !resolveBloodFromStoneMonsterTurnStatus(core).active;
  const currentRoom = React.useMemo(
    () =>
      isViewerActiveRoomTurn
        ? core.rooms.find((room) => room.id === viewerExplorer.roomId) ?? null
        : null,
    [core.rooms, isViewerActiveRoomTurn, viewerExplorer.roomId],
  );
  const roomEndTurnEffectHint = React.useMemo(
    () => resolveRoomEndTurnEffectHint(currentRoom, t),
    [currentRoom, t],
  );
  const occupiedRoomMapFloors = React.useMemo(
    () => resolveOccupiedRoomMapFloors(mapCore),
    [mapCore],
  );
  React.useEffect(() => {
    const previousPlayer = previousTurnCameraPlayerRef.current;
    previousTurnCameraPlayerRef.current = core.currentPlayer;
    if (
      core.phase === "characterSelect" ||
      previousPlayer === core.currentPlayer ||
      core.currentPlayer !== viewerPlayerId ||
      gameMode?.isSpectator ||
      (isMultiplayer && playerID == null)
    ) {
      return;
    }
    observationReturnPlayerIdRef.current = null;
    setObservedExplorerPlayerId(null);
    focusRoomOnMap(viewerExplorer.roomId, {
      mode: "explicit",
      panTarget: `betrayal-explorer-figure-token-${viewerPlayerId}`,
    });
  }, [
    core.currentPlayer,
    core.phase,
    focusRoomOnMap,
    gameMode?.isSpectator,
    isMultiplayer,
    playerID,
    viewerExplorer.roomId,
    viewerPlayerId,
  ]);
  React.useEffect(() => {
    const previousTarget = previousFloorFollowTargetRef.current;
    if (
      shouldFollowCurrentExplorerFloor &&
      (previousTarget.currentPlayer === core.currentPlayer || watchingAi) &&
      (previousTarget.currentExplorerFloor !== currentExplorerFloor || previousTarget.currentPlayer !== core.currentPlayer)
    ) {
      setSelectedRoomMapFloor(currentExplorerFloor);
    }
    previousFloorFollowTargetRef.current = {
      currentPlayer: core.currentPlayer,
      currentExplorerFloor,
    };
  }, [
    core.currentPlayer,
    currentExplorerFloor,
    shouldFollowCurrentExplorerFloor, watchingAi,
  ]);
  const visibleMapRooms = React.useMemo(
    () => core.rooms.filter((room) => room.floor === selectedRoomMapFloor),
    [core.rooms, selectedRoomMapFloor],
  );
  const roomCanvasLayout = React.useMemo(
    () => resolveRoomCanvasLayout(visibleMapRooms, null),
    [visibleMapRooms],
  );
  const roomCanvasStyle = roomCanvasLayout.style;
  const roomCanvasWidth =
    typeof roomCanvasStyle.width === "number"
      ? roomCanvasStyle.width
      : ROOM_CANVAS_MIN_WIDTH;
  const roomCanvasHeight =
    typeof roomCanvasStyle.height === "number"
      ? roomCanvasStyle.height
      : ROOM_CANVAS_MIN_HEIGHT;
  const previewRoom = React.useMemo(
    () => core.rooms.find((room) => room.id === roomPreviewId) ?? null,
    [core.rooms, roomPreviewId],
  );
  const previewRoomVisual = previewRoom
    ? resolveBetrayalRoomNodeTileVisual(
        previewRoom,
        previewRoom.state === "discovered",
      )
    : null;
  const roomCanvasTransformStyle = React.useMemo(
    () => ({
      ...roomCanvasStyle,
      transformOrigin: "center center",
    }),
    [roomCanvasStyle],
  );
  const roomMapFitInsets = React.useMemo(
    // Keep focus aligned to the map area left after the HUD rails. The
    // viewport converts these design-unit insets through its shell scale,
    // so the same contract works for in-shell and portal HUD placement.
    () => ({ left: 328, right: 232, top: 74, bottom: 100 }),
    [],
  );

  const phaseItems = React.useMemo(
    () => [
      { id: "preHaunt", label: t("board.phase.preHaunt") },
      { id: "haunt", label: t("board.phase.haunt") },
      { id: "endgame", label: t("board.phase.endgame") },
    ],
    [t],
  );
  const phaseLabel = React.useMemo(
    () =>
      phaseItems.find((item) => item.id === core.phase)?.label ??
      t("board.phase.preHaunt"),
    [core.phase, phaseItems, t],
  );
  const deckItems = React.useMemo(
    () => buildDeckItems(core, t, ASSETS.deck),
    [core, t],
  );
  const discardItems = React.useMemo(
    () => buildDiscardItems(core, t, ASSETS.deck),
    [core, t],
  );
  const hauntRisk = React.useMemo(() => resolveBetrayalHauntRisk(core), [core]);
  const numberTracks = React.useMemo(
    () => resolveBetrayalNumberTracks(core),
    [core],
  );
  const hauntRiskTrack =
    numberTracks.find((track) => track.id === "haunt-risk") ?? null;
  const inventoryDisplayReadModel = React.useMemo(
    () =>
      resolveBetrayalInventoryDisplayReadModel({
        core,
        allExplorers,
        observedExplorer,
        viewerPlayerId,
        selectedInventoryCardId: previewState.selectedInventoryCardId,
        selectedInventoryTargetPlayerId:
          previewState.selectedInventoryTargetPlayerId,
        selectedInventoryReplacementRollTotal:
          previewState.selectedInventoryReplacementRollTotal,
        inventoryPreviewCardId,
      }),
    [
      allExplorers,
      core,
      inventoryPreviewCardId,
      observedExplorer,
      previewState.selectedInventoryCardId,
      previewState.selectedInventoryTargetPlayerId,
      previewState.selectedInventoryReplacementRollTotal,
      viewerPlayerId,
    ],
  );
  const {
    inventoryActionPlayerId,
    actionInventoryCards,
    inventoryDisplayExplorer,
    isInventoryDisplayReadOnly,
    visibleInventoryCards,
    selectedInventoryCard,
    selectedInventoryUseEffectMode,
    selectedInventoryHealTarget,
    selectedInventoryRollTotalReplacementEffect,
    selectedInventoryReplacementRollTotal,
    selectedInventoryReplacementRollTotalOptions,
    healTargetExplorers,
    selectedInventoryTargetPlayerId,
    selectedInventoryHealPreviewExplorer,
    selectedInventoryHealPreviewTraits,
    selectedInventoryHealOnlyCriticalTraits,
    previewInventoryCard,
  } = inventoryDisplayReadModel;
  const visibleInventoryCardsDuringTransition = React.useMemo(() => {
    const possessionTransition =
      visualTransition?.kind === "possession-gain" &&
      visualTransition.possessionCard &&
      visualTransition.possessionOwnerPlayerId
        ? visualTransition
        : null;
    if (
      !possessionTransition ||
      inventoryDisplayExplorer.playerId !== possessionTransition.possessionOwnerPlayerId
    ) {
      return visibleInventoryCards;
    }
    return visibleInventoryCards.filter(
      (card) => card.id !== possessionTransition.possessionCard?.id,
    );
  }, [
    inventoryDisplayExplorer.playerId,
    visibleInventoryCards,
    visualTransition,
  ]);
  const {
    latestLogEntry,
    visibleBoardResultFeedback,
    earlierLogEntries,
  } = React.useMemo(
    () => resolveBetrayalActivityPresentation({ core, text: t }),
    [core, t],
  );
  const mapMovementReadModel = React.useMemo(
    () => resolveBetrayalMapMovementReadModel(core),
    [core],
  );
  const {
    skeletonKeyMoveTargetRoomIds,
    moveTargetRooms,
    moveTargetRoomIds,
    moveCostByRoomId,
    moveKindByRoomId,
  } = mapMovementReadModel;
  const inventoryRoomTargetReadModel = React.useMemo(
    () =>
      resolveBetrayalInventoryRoomTargetReadModel({
        core,
        selectedInventoryUseEffectMode,
        selectedInventoryTargetRoomId:
          previewState.selectedInventoryTargetRoomId,
        selectedMaskTargetRoomIdsByTokenId:
          previewState.selectedMaskTargetRoomIdsByTokenId,
        activeMaskTargetTokenId: previewState.activeMaskTargetTokenId,
        resolvePlayerName: (playerId, displayName) =>
          resolvePlayerName(playerId, displayName, matchData),
      }),
    [
      core,
      matchData,
      previewState.activeMaskTargetTokenId,
      previewState.selectedInventoryTargetRoomId,
      previewState.selectedMaskTargetRoomIdsByTokenId,
      selectedInventoryUseEffectMode,
    ],
  );
  const {
    maskTargetRooms,
    inventoryTargetRooms,
    maskTargetTokens,
    selectedMaskTargetRoomIdsByTokenId,
    activeMaskTargetTokenId,
    selectedInventoryTargetRoomId,
  } = inventoryRoomTargetReadModel;
  const attackWeaponCardStatuses = React.useMemo(
    () => resolveAttackWeaponCardStatuses(core),
    [core],
  );
  const pendingEventChoiceReadModel = React.useMemo(
    () =>
      resolveBetrayalPendingEventChoiceReadModel({
        core,
        attackWeaponCardStatuses,
        selectedEventTrait: previewState.selectedEventTrait,
        selectedEventTargetRoomId: previewState.selectedEventTargetRoomId,
        selectedEventDamageTraits: previewState.selectedEventDamageTraits,
        selectedEventCardId: previewState.selectedEventCardId,
      }),
    [
      attackWeaponCardStatuses,
      core,
      previewState.selectedEventCardId,
      previewState.selectedEventDamageTraits,
      previewState.selectedEventTargetRoomId,
      previewState.selectedEventTrait,
    ],
  );
  const {
    pendingEventChoice,
    pendingEventChoiceIsEventSymbolSkip,
    pendingEventTraitChoices,
    selectedEventTrait,
    pendingEventPreviewEffect,
    pendingEventTargetRooms,
    selectedEventTargetRoomId,
    pendingEventDamageChoice,
    shouldShowPendingEventDamageChoice,
    selectedEventDamageTraits,
    pendingEventItemChoice,
    pendingEventItemChoiceCards,
    selectedEventCardId,
    pendingEventChoiceRoll,
    pendingEventChoiceAllTraitCheck,
    pendingEventChoiceHasResultPanel,
    pendingEventReady,
    shouldShowPendingEventAcceptButton,
    pendingEventAwaitsMapTargetClick,
    pendingEventFocusesMapTarget,
    pendingEventCanDecline,
  } = pendingEventChoiceReadModel;
  const pendingDamageAllocationReadModel = React.useMemo(
    () =>
      resolveBetrayalDamageAllocationReadModel({
        core,
        allExplorers,
        viewerPlayerId,
        selectedDamageAllocationTraits:
          previewState.selectedDamageAllocationTraits,
        useBroochForDamageAllocation:
          previewState.useBroochForDamageAllocation,
        resolvePlayerName: (playerId, displayName) =>
          resolvePlayerName(playerId, displayName, matchData),
        text: t,
      }),
    [
      allExplorers,
      core,
      matchData,
      previewState.selectedDamageAllocationTraits,
      previewState.useBroochForDamageAllocation,
      t,
      viewerPlayerId,
    ],
  );
  const {
    allocation: pendingDamageAllocation,
    explorer: pendingDamageExplorer,
    explorerName: pendingDamageExplorerName,
    phase: pendingDamageAllocationPhase,
    canUseBrooch: canUseBroochForPendingDamageAllocation,
    usesBrooch: pendingDamageUsesBrooch,
    allowedTraits: pendingDamageAllocationAllowedTraits,
    selectedTraits: selectedDamageAllocationTraits,
    reductionAmount: pendingDamageReductionAmount,
    reductionSourceLabel: pendingDamageReductionSourceLabel,
    ready: pendingDamageAllocationReady,
    isForViewer: isPendingDamageAllocationForViewer,
  } = pendingDamageAllocationReadModel;
  const explorableRoomSlots = React.useMemo(
    () => resolveExplorableRoomSlots(core),
    [core],
  );
  const explorableRoomSlotIds = React.useMemo(
    () => new Set(explorableRoomSlots.map((room) => room.id)),
    [explorableRoomSlots],
  );
  const crossFloorMoveTargetRooms = React.useMemo(
    () => moveTargetRooms.filter((room) => room.floor !== currentExplorerFloor),
    [currentExplorerFloor, moveTargetRooms],
  );
  const hasCrossFloorMoveTargets = crossFloorMoveTargetRooms.length > 0;
  const bloodFromStoneSetupPlacementPlan = React.useMemo(
    () => resolveBloodFromStoneSetupPlacementPlan(core),
    [core],
  );
  const bloodFromStoneSetupCandidateRoomIds = React.useMemo(
    () =>
      new Set(bloodFromStoneSetupPlacementPlan.playerChoiceCandidateRoomIds),
    [bloodFromStoneSetupPlacementPlan.playerChoiceCandidateRoomIds],
  );
  const bloodFromStoneSetupCandidateRooms = React.useMemo(
    () =>
      bloodFromStoneSetupPlacementPlan.playerChoiceCandidateRoomIds
        .map((roomId) => core.rooms.find((room) => room.id === roomId) ?? null)
        .filter((room): room is BetrayalRoomNode => Boolean(room)),
    [bloodFromStoneSetupPlacementPlan.playerChoiceCandidateRoomIds, core.rooms],
  );
  const selectedBloodFromStoneStoneCherubRoomIds = React.useMemo(
    () =>
      previewState.selectedBloodFromStoneStoneCherubRoomIds
        .filter((roomId) => bloodFromStoneSetupCandidateRoomIds.has(roomId))
        .slice(0, bloodFromStoneSetupPlacementPlan.pendingPlayerChoiceCount),
    [
      bloodFromStoneSetupCandidateRoomIds,
      bloodFromStoneSetupPlacementPlan.pendingPlayerChoiceCount,
      previewState.selectedBloodFromStoneStoneCherubRoomIds,
    ],
  );
  const selectedBloodFromStoneStoneCherubRoomCountByRoomId =
    React.useMemo(() => {
      const counts = new Map<string, number>();
      selectedBloodFromStoneStoneCherubRoomIds.forEach((roomId) => {
        counts.set(roomId, (counts.get(roomId) ?? 0) + 1);
      });
      return counts;
    }, [selectedBloodFromStoneStoneCherubRoomIds]);
  const remainingBloodFromStoneSetupPlacementCount = Math.max(
    0,
    bloodFromStoneSetupPlacementPlan.pendingPlayerChoiceCount -
      selectedBloodFromStoneStoneCherubRoomIds.length,
  );
  const isBloodFromStoneSetupPlacementMode =
    previewState.interactionMode === "bloodFromStoneSetupPlacement" &&
    bloodFromStoneSetupPlacementPlan.pendingPlayerChoiceCount > 0;
  React.useEffect(() => {
    const needsExit =
      bloodFromStoneSetupPlacementPlan.pendingPlayerChoiceCount <= 0 &&
      (previewState.interactionMode === "bloodFromStoneSetupPlacement" ||
        previewState.selectedBloodFromStoneStoneCherubRoomIds.length > 0);
    const needsPrune =
      selectedBloodFromStoneStoneCherubRoomIds.length !==
        previewState.selectedBloodFromStoneStoneCherubRoomIds.length ||
      selectedBloodFromStoneStoneCherubRoomIds.some(
        (roomId, index) =>
          roomId !==
          previewState.selectedBloodFromStoneStoneCherubRoomIds[index],
      );
    if (!needsExit && !needsPrune) {
      return;
    }
    setPreviewState((previousState) => ({
      ...previousState,
      interactionMode:
        previousState.interactionMode === "bloodFromStoneSetupPlacement" &&
        bloodFromStoneSetupPlacementPlan.pendingPlayerChoiceCount <= 0
          ? "default"
          : previousState.interactionMode,
      selectedBloodFromStoneStoneCherubRoomIds:
        bloodFromStoneSetupPlacementPlan.pendingPlayerChoiceCount <= 0
          ? []
          : selectedBloodFromStoneStoneCherubRoomIds,
    }));
  }, [
    bloodFromStoneSetupPlacementPlan.pendingPlayerChoiceCount,
    previewState.interactionMode,
    previewState.selectedBloodFromStoneStoneCherubRoomIds,
    selectedBloodFromStoneStoneCherubRoomIds,
  ]);
  const handleSelectRoomMapFloor = React.useCallback(
    (floor: BetrayalRoomNode["floor"]) => {
      if (floor !== selectedRoomMapFloor) {
        setRoomMapManualCameraOwned(true);
      }
      setSelectedRoomMapFloor(floor);
      if (
        isTutorialActive &&
        tutorialStep?.id === "switch-to-upper-floor" &&
        floor === "upper"
      ) {
        nextStep("auto");
      }
    },
    [isTutorialActive, nextStep, selectedRoomMapFloor, tutorialStep?.id],
  );
  const canDeclareHolySymbolExplore = canUseHolySymbolForDiscovery(core);
  const useHolySymbolForExplore =
    previewState.useHolySymbolForExplore && canDeclareHolySymbolExplore;
  const interactionHelpingHandsStatus =
    resolveHelpingHandsMonsterTurnStatus(core);
  const interactionBloodFromStoneStatus =
    resolveBloodFromStoneMonsterTurnStatus(core);
  const isExclusiveMonsterTurnForCurrentPlayer = Boolean(
    (interactionHelpingHandsStatus.active &&
      interactionHelpingHandsStatus.controllerPlayerId === core.currentPlayer) ||
    (interactionBloodFromStoneStatus.active &&
      interactionBloodFromStoneStatus.controllerPlayerId === core.currentPlayer)
  );
  const canStartExploreSelection = Boolean(
    (core.phase === "preHaunt" || core.phase === "haunt") &&
    !core.turnEndedByDiscovery &&
    !(isTutorialActive && tutorialStep?.id === "end-turn-from-upper-landing") &&
    core.currentPlayer === viewerPlayerId &&
    !isExclusiveMonsterTurnForCurrentPlayer &&
    !isBetrayalPlayerControllingMonster(core, core.currentPlayer) &&
    explorableRoomSlots.length > 0,
  );
  const nextExploreDeckKind = resolveNextRoomDiscoveryDeckKind(core, {
    useHolySymbol: useHolySymbolForExplore,
  });
  const canDeclareIdolExplore =
    canStartExploreSelection &&
    nextExploreDeckKind === "event" &&
    canUseIdolToSkipEvent(core);
  const canDeclareTraitorEventSkip = false;
  const hasExploreDeclarationOptions = Boolean(
    canStartExploreSelection &&
    (canDeclareHolySymbolExplore ||
      canDeclareIdolExplore ||
      canDeclareTraitorEventSkip),
  );
  const useIdolForExplore =
    previewState.useIdolForExplore && canDeclareIdolExplore;
  const ignoreEventSymbolWithTraitorPower =
    previewState.ignoreEventSymbolWithTraitorPower &&
    canDeclareTraitorEventSkip;
  const pendingRoomPlacementPreview =
    React.useMemo<BetrayalRoomPlacementPreview | null>(
      () =>
        previewState.pendingRoomPlacementSlotId
          ? resolveRoomPlacementPreview(core, {
              roomId: previewState.pendingRoomPlacementSlotId,
              useHolySymbol: useHolySymbolForExplore,
            })
          : null,
      [core, previewState.pendingRoomPlacementSlotId, useHolySymbolForExplore],
    );
  const pendingRoomOrientationOptions = React.useMemo(
    () => pendingRoomPlacementPreview?.orientationOptions ?? [],
    [pendingRoomPlacementPreview],
  );
  const selectedRoomOrientationOption = React.useMemo(() => {
    if (!pendingRoomPlacementPreview) {
      return null;
    }
    return (
      pendingRoomOrientationOptions.find(
        (option) =>
          option.orientationTurns === previewState.pendingRoomOrientationTurns,
      ) ??
      pendingRoomOrientationOptions.find(
        (option) =>
          option.orientationTurns ===
          pendingRoomPlacementPreview.defaultOrientationTurns,
      ) ??
      pendingRoomOrientationOptions[0] ??
      null
    );
  }, [
    pendingRoomOrientationOptions,
    pendingRoomPlacementPreview,
    previewState.pendingRoomOrientationTurns,
  ]);
  const selectedRoomOrientationTurns: 0 | 1 | 2 | 3 =
    selectedRoomOrientationOption?.orientationTurns ??
    pendingRoomPlacementPreview?.defaultOrientationTurns ??
    0;
  const pendingRoomTileAdjustmentOptions = React.useMemo(
    () =>
      pendingRoomPlacementPreview?.requiresTileAdjustment
        ? resolveRoomTileAdjustmentOptions(core, {
            roomId: pendingRoomPlacementPreview.slotId,
            orientationTurns: selectedRoomOrientationTurns,
            useHolySymbol: useHolySymbolForExplore,
          })
        : [],
    [
      core,
      pendingRoomPlacementPreview,
      selectedRoomOrientationTurns,
      useHolySymbolForExplore,
    ],
  );
  const selectedRoomTileAdjustmentOption = React.useMemo(() => {
    if (!previewState.pendingRoomTileAdjustment) {
      return null;
    }
    return (
      pendingRoomTileAdjustmentOptions.find((option) =>
        roomTileAdjustmentSelectionsMatch(
          option,
          previewState.pendingRoomTileAdjustment!,
        ),
      ) ?? null
    );
  }, [
    pendingRoomTileAdjustmentOptions,
    previewState.pendingRoomTileAdjustment,
  ]);
  const pendingRoomPlacementFailureText =
    previewState.pendingRoomPlacementFailure
      ? t("board.rooms.floorExhausted", {
          floor: resolveFloorLabel(
            previewState.pendingRoomPlacementFailure.floor,
          ),
        })
      : null;
  const pendingRoomPlacementAdjustmentText =
    pendingRoomPlacementPreview?.requiresTileAdjustment
      ? t("board.rooms.adjustTilesRequired")
      : null;
  const tradeSelectionReadModel = React.useMemo(
    () =>
      resolveBetrayalTradeSelectionReadModel({
        core,
        selectedTradeTargetPlayerId: previewState.selectedTradeTargetPlayerId,
        selectedTradeReturnCardIds: previewState.selectedTradeReturnCardIds,
        selectedTradeGiveCardIds: previewState.selectedTradeGiveCardIds,
        selectedDogTradeCardIds: previewState.selectedDogTradeCardIds,
      }),
    [
      core,
      previewState.selectedDogTradeCardIds,
      previewState.selectedTradeGiveCardIds,
      previewState.selectedTradeReturnCardIds,
      previewState.selectedTradeTargetPlayerId,
    ],
  );
  const {
    canUseDogTrade,
    dogTradeTargets,
    activeTradeTargets,
    selectedTradeTargetPlayerId,
    selectedTradeTarget,
    selectedTradeReturnCardIds,
    selectedTradeGiveCardIds,
    selectedDogTradeCardIds,
    selectedDogTradeCardNames,
    selectedTradeGiveText,
    selectedTradeReturnText,
    dogTradeFlowActive,
    useDogTrade,
    tradeSelectionReady,
  } = tradeSelectionReadModel;
  const corpseLootTargets = React.useMemo(
    () => resolveCorpseLootTargets(core),
    [core],
  );
  const hasCorpseLootTargets = corpseLootTargets.length > 0;
  const tradeReturnSelectorLabel = t("board.status.tradeReturnLabel");
  const attackDeclarationReadModel = React.useMemo(
    () =>
      resolveBetrayalAttackDeclarationReadModel({
        core,
        attackWeaponCardStatuses,
        selectedAttackWeaponCardId: previewState.selectedAttackWeaponCardId,
      }),
    [attackWeaponCardStatuses, core, previewState.selectedAttackWeaponCardId],
  );
  const {
    dynamiteAttackWeaponCard,
    selectedAttackWeaponCardId,
    selectedAttackWeaponEffectId,
    selectedAttackTargetPlayerIds,
    attackDeclarationTargetPlayerIds,
    heroAttackTargets,
  } = attackDeclarationReadModel;
  const selectedAttackWeaponCardIdRef = React.useRef<string | null>(null);
  React.useLayoutEffect(() => {
    selectedAttackWeaponCardIdRef.current = selectedAttackWeaponCardId;
  }, [selectedAttackWeaponCardId]);
  React.useEffect(() => {
    if (inventoryPreviewCardId && !previewInventoryCard) {
      setInventoryPreviewCardId(null);
    }
  }, [inventoryPreviewCardId, previewInventoryCard]);
  const selectedCorpseLootTargetPlayerId = corpseLootTargets.some(
    (explorer) =>
      explorer.playerId === previewState.selectedTradeTargetPlayerId,
  )
    ? previewState.selectedTradeTargetPlayerId
    : null;
  const selectedCorpseLootTarget = React.useMemo(
    () =>
      corpseLootTargets.find(
        (explorer) => explorer.playerId === selectedCorpseLootTargetPlayerId,
      ) ?? null,
    [corpseLootTargets, selectedCorpseLootTargetPlayerId],
  );
  const selectedCorpseLootCardId = selectedCorpseLootTarget?.inventory.some(
    (card) => card.id === previewState.selectedCorpseLootCardId,
  )
    ? previewState.selectedCorpseLootCardId
    : null;
  const selectedCorpseLootTargetName = selectedCorpseLootTarget
    ? resolvePlayerName(
        selectedCorpseLootTarget.playerId,
        selectedCorpseLootTarget.displayName,
        matchData,
      )
    : null;
  const selectedTradeTargetName = selectedTradeTarget
    ? resolvePlayerName(
        selectedTradeTarget.playerId,
        selectedTradeTarget.displayName,
        matchData,
      )
    : null;
  const dustRuntime = core.scenarioRuntime.dust ?? null;
  const visibleHauntTokensByRoomId = React.useMemo(
    () =>
      resolveBetrayalBoardVisibleHauntTokensByRoomId(
        resolveBetrayalHauntTokenInstances(core),
      ),
    [core],
  );
  const dustPresentation = React.useMemo(
    () =>
      resolveBetrayalDustPresentation({
        t,
        phase: core.phase,
        hauntCardNumber: core.scenarioRuntime.hauntCardNumber,
        dust: dustRuntime,
        currentExplorer: core.currentExplorer,
        otherExplorers: core.otherExplorers,
        deadExplorerPlayerIds: core.scenarioRuntime.deadExplorerPlayerIds,
        usedCardIdsThisTurn: core.usedCardIdsThisTurn,
        viewerPlayerId,
        interactionMode: previewState.interactionMode,
        selectedTargetPlayerId: previewState.selectedTradeTargetPlayerId,
        resolvePlayerName: (playerId, explorerName) =>
          resolvePlayerName(playerId, explorerName, matchData),
      }),
    [
      core.currentExplorer,
      core.otherExplorers,
      core.phase,
      core.scenarioRuntime.deadExplorerPlayerIds,
      core.scenarioRuntime.hauntCardNumber,
      core.usedCardIdsThisTurn,
      dustRuntime,
      matchData,
      previewState.interactionMode,
      previewState.selectedTradeTargetPlayerId,
      t,
      viewerPlayerId,
    ],
  );
  const dustSameRoomLivingTargets = dustPresentation.sameRoomLivingTargets;
  const dustTargetPlayerIds = dustPresentation.targetPlayerIds;
  const isDustSicknessExchangeAvailable =
    dustPresentation.isSicknessExchangeAvailable;
  const isDustSicknessExchangeMode = dustPresentation.isSicknessExchangeMode;
  const selectedDustTargetPlayerId = dustPresentation.selectedTargetPlayerId;
  const selectedDustTargetName = dustPresentation.selectedTargetName;
  const dustProgressItems = dustPresentation.progressItems;
  const pendingTradeAgreement = core.pendingTradeAgreement;
  const pendingSicknessExchange = dustRuntime?.pendingSicknessExchange ?? null;
  const pendingTradeRequester = pendingTradeAgreement
    ? (allExplorers.find(
        (explorer) => explorer.playerId === pendingTradeAgreement.playerId,
      ) ?? null)
    : null;
  const pendingTradeTarget = pendingTradeAgreement
    ? (allExplorers.find(
        (explorer) =>
          explorer.playerId === pendingTradeAgreement.targetPlayerId,
      ) ?? null)
    : null;
  const pendingTradeRequesterName = pendingTradeRequester
    ? resolvePlayerName(
        pendingTradeRequester.playerId,
        pendingTradeRequester.displayName,
        matchData,
      )
    : "";
  const pendingTradeTargetName = pendingTradeTarget
    ? resolvePlayerName(
        pendingTradeTarget.playerId,
        pendingTradeTarget.displayName,
        matchData,
      )
    : "";
  const pendingTradeCardNames = pendingTradeAgreement
    ? pendingTradeAgreement.cardIds
        .map(
          (cardId) =>
            pendingTradeRequester?.inventory.find((card) => card.id === cardId)
              ?.name,
        )
        .filter((name): name is string => Boolean(name))
        .join("、")
    : "";
  const pendingTradeReturnCardNames = pendingTradeAgreement
    ? pendingTradeAgreement.targetCardIds
        .map(
          (cardId) =>
            pendingTradeTarget?.inventory.find((card) => card.id === cardId)
              ?.name,
        )
        .filter((name): name is string => Boolean(name))
        .join("、")
    : "";
  const pendingTradeGiveText = pendingTradeAgreement
    ? pendingTradeAgreement.cardIds.length > 0
      ? pendingTradeCardNames || t("board.status.tradeAgreementUnknownCards")
      : ""
    : "";
  const pendingTradeReturnText = pendingTradeAgreement
    ? pendingTradeAgreement.targetCardIds.length > 0
      ? pendingTradeReturnCardNames ||
        t("board.status.tradeAgreementUnknownCards")
      : ""
    : "";
  const isPendingTradeForViewer =
    pendingTradeAgreement?.targetPlayerId === viewerPlayerId;
  const isPendingTradeFromViewer =
    pendingTradeAgreement?.playerId === viewerPlayerId;
  const pendingSicknessRequester = pendingSicknessExchange
    ? (allExplorers.find(
        (explorer) =>
          explorer.playerId === pendingSicknessExchange.requesterPlayerId,
      ) ?? null)
    : null;
  const pendingSicknessTarget = pendingSicknessExchange
    ? (allExplorers.find(
        (explorer) =>
          explorer.playerId === pendingSicknessExchange.targetPlayerId,
      ) ?? null)
    : null;
  const pendingSicknessRequesterName = pendingSicknessRequester
    ? resolvePlayerName(
        pendingSicknessRequester.playerId,
        pendingSicknessRequester.displayName,
        matchData,
      )
    : "";
  const pendingSicknessTargetName = pendingSicknessTarget
    ? resolvePlayerName(
        pendingSicknessTarget.playerId,
        pendingSicknessTarget.displayName,
        matchData,
      )
    : "";
  const isPendingSicknessForViewer =
    pendingSicknessExchange?.targetPlayerId === viewerPlayerId;
  const isPendingSicknessFromViewer =
    pendingSicknessExchange?.requesterPlayerId === viewerPlayerId;
  const helpingHandsPendingReward =
    resolveHelpingHandsPendingAttackReward(core);
  const helpingHandsRewardAttacker = helpingHandsPendingReward
    ? (allExplorers.find(
        (explorer) =>
          explorer.playerId === helpingHandsPendingReward.attackerPlayerId,
      ) ?? null)
    : null;
  const helpingHandsRewardDefender = helpingHandsPendingReward
    ? (allExplorers.find(
        (explorer) =>
          explorer.playerId === helpingHandsPendingReward.defenderPlayerId,
      ) ?? null)
    : null;
  const helpingHandsRewardAttackerName = helpingHandsRewardAttacker
    ? resolvePlayerName(
        helpingHandsRewardAttacker.playerId,
        helpingHandsRewardAttacker.displayName,
        matchData,
      )
    : "";
  const helpingHandsRewardDefenderName = helpingHandsRewardDefender
    ? resolvePlayerName(
        helpingHandsRewardDefender.playerId,
        helpingHandsRewardDefender.displayName,
        matchData,
      )
    : "";
  const helpingHandsStealableCards = helpingHandsPendingReward
    ? resolveHelpingHandsStealableCards(
        core,
        helpingHandsPendingReward.defenderPlayerId,
      )
    : [];
  const isHelpingHandsRewardChooser =
    helpingHandsPendingReward?.attackerPlayerId ===
    core.currentExplorer.playerId;
  const mummyPendingReward = resolveMummyPendingAttackReward(core);
  const mummyRewardController = mummyPendingReward
    ? (allExplorers.find(
        (explorer) =>
          explorer.playerId === mummyPendingReward.controllerPlayerId,
      ) ?? null)
    : null;
  const mummyRewardDefender = mummyPendingReward
    ? (allExplorers.find(
        (explorer) => explorer.playerId === mummyPendingReward.defenderPlayerId,
      ) ?? null)
    : null;
  const mummyRewardControllerName = mummyRewardController
    ? resolvePlayerName(
        mummyRewardController.playerId,
        mummyRewardController.displayName,
        matchData,
      )
    : "";
  const mummyRewardDefenderName = mummyRewardDefender
    ? resolvePlayerName(
        mummyRewardDefender.playerId,
        mummyRewardDefender.displayName,
        matchData,
      )
    : "";
  const mummyStealableCards = mummyPendingReward
    ? resolveMummyStealableCards(core, mummyPendingReward.defenderPlayerId)
    : [];
  const mummyStealableCardIdSet = new Set(
    mummyStealableCards.map((card) => card.id),
  );
  const mummyUnavailableStealTargetCount = mummyPendingReward
    ? mummyPendingReward.stealableCardIds.filter(
        (cardId) => !mummyStealableCardIdSet.has(cardId),
      ).length
    : 0;
  const isMummyRewardChooser =
    mummyPendingReward?.controllerPlayerId === viewerPlayerId;
  const hasPendingPlayerAgreement = Boolean(
    pendingTradeAgreement ||
    pendingSicknessExchange ||
    mummyPendingReward ||
    helpingHandsPendingReward ||
    pendingDamageAllocation,
  );
  const tradeDraftReadModel = React.useMemo(
    () =>
      resolveBetrayalTradeDraftReadModel({
        core,
        selectedTradeTarget,
        selectedTradeGiveCardIds,
        selectedDogTradeCardIds,
        selectedTradeReturnCardIds,
        activeTradeTargets,
        tradeSelectionTouched: previewState.tradeSelectionTouched,
        hasPendingTradeAgreement: Boolean(pendingTradeAgreement),
        hasPendingSicknessExchange: Boolean(pendingSicknessExchange),
        hasPendingMummyReward: Boolean(mummyPendingReward),
        hasPendingHelpingHandsReward: Boolean(helpingHandsPendingReward),
        isDustSicknessExchangeMode,
        isDustSicknessExchangeAvailable,
        hasSelectedCorpseLootTarget: Boolean(selectedCorpseLootTarget),
      }),
    [
      activeTradeTargets,
      core,
      helpingHandsPendingReward,
      isDustSicknessExchangeAvailable,
      isDustSicknessExchangeMode,
      mummyPendingReward,
      pendingSicknessExchange,
      pendingTradeAgreement,
      previewState.tradeSelectionTouched,
      selectedCorpseLootTarget,
      selectedDogTradeCardIds,
      selectedTradeGiveCardIds,
      selectedTradeReturnCardIds,
      selectedTradeTarget,
    ],
  );
  const {
    hasUsedTradeThisTurn,
    hasTradeDraftSelection,
    isTradeDraftActive,
    isTradeOrLootTargetSelectionActive,
    shouldStartDustSicknessExchange,
    hasAnyTradeSelectableCards,
  } = tradeDraftReadModel;
  const selectedCardUsedThisTurn = selectedInventoryCard
    ? core.usedCardIdsThisTurn.includes(selectedInventoryCard.id)
    : false;
  const modifierRecentRollDisplayKey = core.recentRoll
    ? buildRecentRollDisplayKey(core.recentRoll)
    : null;
  const isModifierRecentRollReadable = Boolean(
    modifierRecentRollDisplayKey &&
      settledRecentRollId === modifierRecentRollDisplayKey,
  );
  const lastUsedInventoryCardStillUsed =
    previewState.lastUsedInventoryCardId !== null &&
    core.usedCardIdsThisTurn.includes(previewState.lastUsedInventoryCardId);
  const selectedCardCanUseRecentRollRerollItem = selectedInventoryCard
    ? canUseRecentRollRerollItemForRecentRoll(
        core,
        inventoryActionPlayerId,
        selectedInventoryCard.id,
      ) && isModifierRecentRollReadable
    : false;
  const selectedCardSpecialActionStatus = selectedInventoryCard
    ? resolveBetrayalPossessionSpecialActionStatus(
        core,
        selectedInventoryCard.id,
        inventoryActionPlayerId,
      )
    : null;
  const selectedCardRecentRollRerollDieIndices =
    selectedInventoryCard && core.recentRoll
      ? resolveRecentRollRerollSelectableDieIndices(
          core.recentRoll,
          selectedInventoryCard.id,
        )
      : [];
  const recentRollRerollSelection =
    selectedCardCanUseRecentRollRerollItem && core.recentRoll
      ? {
          promptLabel: t("board.inventory.rollRerollItem"),
          allowedDieIndices: selectedCardRecentRollRerollDieIndices,
          selectedDieIndex: previewState.selectedRollModifierDieIndex,
          getDieActionLabel: (dieIndex: number) =>
            t("board.inventory.rerollDie", { index: dieIndex + 1 }),
          onSelectDie: (dieIndex: number) => {
            setPreviewState((previousState) => ({
              ...previousState,
              selectedRollModifierDieIndex: dieIndex,
            }));
          },
        }
      : null;
  const selectedRollModifierCard =
    selectedCardCanUseRecentRollRerollItem && selectedInventoryCard
      ? selectedInventoryCard
      : null;
  const selectedRollModifierCardId = selectedRollModifierCard?.id ?? null;
  const selectedRollModifierDieIndex =
    previewState.selectedRollModifierDieIndex;
  const selectedRollModifierCanConfirm = Boolean(
    selectedRollModifierCard &&
    selectedRollModifierDieIndex !== null &&
    selectedCardRecentRollRerollDieIndices.includes(
      selectedRollModifierDieIndex,
    ),
  );
  const confirmSelectedRollModifier = React.useCallback(() => {
    if (
      selectedRollModifierCardId === null ||
      selectedRollModifierDieIndex === null ||
      !isModifierRecentRollReadable
    ) {
      return;
    }
    dispatchCommand(BETRAYAL_COMMANDS.USE_ROLL_REROLL_ITEM, {
      cardId: selectedRollModifierCardId,
      dieIndex: selectedRollModifierDieIndex,
    });
    setInventoryPreviewCardId(null);
    setPreviewState((previousState) => ({
      ...previousState,
      selectedInventoryCardId: null,
      selectedRollModifierDieIndex: null,
    }));
  }, [
    dispatchCommand,
    isModifierRecentRollReadable,
    selectedRollModifierCardId,
    selectedRollModifierDieIndex,
  ]);
  const rollModifierCardIds = new Set(
    actionInventoryCards
      .filter((card) =>
        isModifierRecentRollReadable &&
        canUseRecentRollRerollItemForRecentRoll(
          core,
          inventoryActionPlayerId,
          card.id,
        ),
      )
      .map((card) => card.id),
  );
  const eventRollBookCardIds = new Set(
    actionInventoryCards
      .filter((card) =>
        isModifierRecentRollReadable &&
        canUseBookForPendingEventRoll(core, inventoryActionPlayerId, card.id),
      )
      .map((card) => card.id),
  );
  const hasRecentRollModifier =
    rollModifierCardIds.size > 0 || eventRollBookCardIds.size > 0;
  const {
    needsTargetRoom: selectedCardNeedsTargetRoom,
    disabled: selectedCardUseDisabled,
    disabledReason: selectedCardUseDisabledReason,
    statusText: useStatusText,
  } = resolveBetrayalSelectedInventoryUseState({
    t,
    selectedInventoryCard,
    selectedInventoryUseEffectMode,
    selectedInventoryHealTarget,
    healTargetExplorerCount: healTargetExplorers.length,
    selectedInventoryTargetRoomId,
    selectedInventoryTargetPlayerId,
    selectedInventoryReplacementRollTotal,
    maskTargetTokenIds: maskTargetTokens.map((token) => token.id),
    selectedMaskTargetRoomIdsByTokenId,
    selectedCardCanUseRecentRollRerollItem,
    selectedCardSpecialActionStatus,
    lastUsedInventoryCardStillUsed,
  });
  const selectedInventoryDisplayText =
    isTradeDraftActive && selectedTradeGiveText
      ? selectedTradeGiveText
      : (selectedInventoryCard?.name ?? t("board.status.noSelectedCard"));
  const hasSelectedInventoryDisplay =
    Boolean(selectedInventoryCard) ||
    (isTradeDraftActive && selectedTradeGiveText.length > 0);
  const hauntSpecialActionTargetSelectionReadModel = React.useMemo(
    () =>
      resolveBetrayalHauntSpecialActionTargetSelectionReadModel({
        core,
        selectedMagicCameraTargetPlayerId:
          previewState.selectedTradeTargetPlayerId,
        selectedPeekabooSameRoomMonsterId:
          previewState.selectedPeekabooSameRoomMonsterId,
        hauntTargetingActionKind: previewState.hauntTargetingActionKind,
      }),
    [
      core,
      previewState.hauntTargetingActionKind,
      previewState.selectedPeekabooSameRoomMonsterId,
      previewState.selectedTradeTargetPlayerId,
    ],
  );
  const {
    magicCameraPhotoTargetPlayerIds,
    magicCameraPhotoTarget,
    magicCameraPhotoTrait,
    bloodFromStonePeekabooOptions,
    bloodFromStonePeekabooSameRoomMonsterIds,
    bloodFromStonePeekabooLineOfSightMonsterIds,
    isBloodFromStonePeekabooMode,
  } = hauntSpecialActionTargetSelectionReadModel;
  const monsterActionSelectionReadModel = React.useMemo(
    () =>
      resolveBetrayalMonsterActionSelectionReadModel({
        core,
        allExplorers,
        viewerPlayerId,
        interactionMode: previewState.interactionMode,
        selectedHelpingHandsTrollHandMoveMonsterId:
          previewState.selectedHelpingHandsTrollHandMoveMonsterId,
        selectedMonsterMoveMonsterId:
          previewState.selectedMonsterMoveMonsterId,
        selectedMonsterAttackMonsterId:
          previewState.selectedMonsterAttackMonsterId,
        selectedHelpingHandsTrollHandTargetPlayerId:
          previewState.selectedTradeTargetPlayerId,
      }),
    [
      allExplorers,
      core,
      previewState.interactionMode,
      previewState.selectedHelpingHandsTrollHandMoveMonsterId,
      previewState.selectedMonsterAttackMonsterId,
      previewState.selectedMonsterMoveMonsterId,
      previewState.selectedTradeTargetPlayerId,
      viewerPlayerId,
    ],
  );
  const {
    helpingHandsMonsterTurnStatus,
    isHelpingHandsMonsterTurnController,
    helpingHandsTrollHandMoveEntries,
    selectedHelpingHandsTrollHandMoveEntry,
    selectedHelpingHandsTrollHandMoveMonsterId,
    isHelpingHandsTrollHandMoveMode,
    helpingHandsMovableTrollHandIds,
    isDeadTraitorJackSpiritControlTurn,
    controlledMoveMonsterId,
    monsterTurnStartActionSlot,
    monsterMovementRollActionSlot,
    bloodFromStoneMonsterTurnEndActionSlot,
    monsterMoveSlots,
    selectedMonsterMoveEntry,
    selectedMonsterMoveMonsterId,
    isMonsterMoveMode,
    monsterMovableIds,
    monsterAttackSlots,
    selectedMonsterAttackEntry,
    selectedMonsterAttackSourceId,
    isMonsterAttackMode,
    monsterAttackableIds,
    phantomPhotographerTargetPlayerIds,
    selectedMonsterAttackTargetPlayerIds,
    helpingHandsTrollHandAttackTargetsByOptionId,
    helpingHandsVisibleTrollHandAttackOptions,
    helpingHandsTrollHandAttackTargetPlayerIds,
    helpingHandsTrollHandAttackOption,
    helpingHandsTrollHandAttackTarget,
  } = monsterActionSelectionReadModel;
  const monsterMoveTargetRooms = isMonsterMoveMode
    ? selectedMonsterMoveEntry?.targetRooms
    : isHelpingHandsTrollHandMoveMode
      ? selectedHelpingHandsTrollHandMoveEntry?.targetRooms
      : undefined;
  const roomMapFloorState = React.useMemo(
    () =>
      resolveBetrayalBoardRoomMapFloorState({
        occupiedRoomMapFloors,
        currentExplorerFloor,
        selectedRoomMapFloor,
        moveTargetRooms,
        monsterMoveTargetRooms,
        interactionMode: previewState.interactionMode,
        selectedInventoryUseEffectMode,
        inventoryTargetRooms,
        maskTargetRooms,
        explorableRoomSlots,
        bloodFromStoneSetupPendingPlayerChoiceCount:
          bloodFromStoneSetupPlacementPlan.pendingPlayerChoiceCount,
        bloodFromStoneSetupCandidateRooms,
        pendingEventTargetRooms,
        isBloodFromStoneSetupPlacementMode,
      }),
    [
      bloodFromStoneSetupCandidateRooms,
      bloodFromStoneSetupPlacementPlan.pendingPlayerChoiceCount,
      currentExplorerFloor,
      explorableRoomSlots,
      inventoryTargetRooms,
      isBloodFromStoneSetupPlacementMode,
      maskTargetRooms,
      monsterMoveTargetRooms,
      moveTargetRooms,
      occupiedRoomMapFloors,
      pendingEventTargetRooms,
      previewState.interactionMode,
      selectedInventoryUseEffectMode,
      selectedRoomMapFloor,
    ],
  );
  const roomMapFloors = roomMapFloorState.floors;
  React.useEffect(() => {
    if (!roomMapFloors.includes(selectedRoomMapFloor)) {
      setSelectedRoomMapFloor(
        shouldFollowCurrentExplorerFloor
          ? currentExplorerFloor
          : viewerExplorerFloor,
      );
    }
  }, [
    currentExplorerFloor,
    roomMapFloors,
    selectedRoomMapFloor,
    shouldFollowCurrentExplorerFloor,
    viewerExplorerFloor,
  ]);
  const upperRoomMapFloor = roomMapFloorState.upperFloor;
  const lowerRoomMapFloor = roomMapFloorState.lowerFloor;
  const upperRoomMapFloorHasSelectionTarget =
    roomMapFloorState.upperFloorHasSelectionTarget;
  const lowerRoomMapFloorHasSelectionTarget =
    roomMapFloorState.lowerFloorHasSelectionTarget;
  const hasCrossFloorRoomSelectionTargets =
    roomMapFloorState.hasCrossFloorSelectionTargets;
  React.useEffect(() => {
    if (isBloodFromStonePeekabooMode) {
      return;
    }
    if (
      previewState.hauntTargetingActionKind !== "play-peekaboo" &&
      !previewState.selectedPeekabooSameRoomMonsterId &&
      !previewState.selectedPeekabooLineOfSightMonsterId
    ) {
      return;
    }
    setPreviewState((previousState) => ({
      ...previousState,
      hauntTargetingActionKind:
        previousState.hauntTargetingActionKind === "play-peekaboo"
          ? null
          : previousState.hauntTargetingActionKind,
      selectedPeekabooSameRoomMonsterId: null,
      selectedPeekabooLineOfSightMonsterId: null,
    }));
  }, [
    isBloodFromStonePeekabooMode,
    previewState.hauntTargetingActionKind,
    previewState.selectedPeekabooLineOfSightMonsterId,
    previewState.selectedPeekabooSameRoomMonsterId,
  ]);
  const resolveMonsterActionSlotName = React.useCallback(
    (slot: BetrayalMonsterActionSlot | null): string => {
      if (!slot) {
        return "";
      }
      if (slot.monsterId) {
        return (
          core.monsters.find((monster) => monster.id === slot.monsterId)
            ?.name ?? slot.label
        );
      }
      return slot.label.replace(/移动骰$/, "");
    },
    [core.monsters],
  );
  const helpingHandsMonsterControllerName =
    helpingHandsMonsterTurnStatus.controllerPlayerId
      ? resolvePlayerName(
          helpingHandsMonsterTurnStatus.controllerPlayerId,
          allExplorers.find(
            (explorer) =>
              explorer.playerId ===
              helpingHandsMonsterTurnStatus.controllerPlayerId,
          )?.displayName ?? "",
          matchData,
        )
      : "";
  const shouldShowHelpingHandsMonsterTurnStatus =
    core.phase === "haunt" &&
    Boolean(helpingHandsMonsterTurnStatus.monsterTurnAfterPlayerId) &&
    (helpingHandsMonsterTurnStatus.active ||
      !helpingHandsMonsterTurnStatus.controllerPlayerId) &&
    !mummyPendingReward &&
    !helpingHandsPendingReward &&
    !pendingTradeAgreement &&
    !pendingSicknessExchange &&
    !isDustSicknessExchangeMode;
  const helpingHandsTrollHandAttackTargetName =
    helpingHandsTrollHandAttackTarget
      ? resolvePlayerName(
          helpingHandsTrollHandAttackTarget.playerId,
          helpingHandsTrollHandAttackTarget.displayName,
          matchData,
        )
      : "";
  const hauntRevealProtocol = resolveBetrayalHauntRevealProtocol(core);
  const currentHauntOpeningDiscovery = isHauntScenarioOpeningDiscovery(core)
    ? core.latestDiscovery
    : null;
  const queuedHauntOpeningDiscoveryEntryForActionPause =
    !currentHauntOpeningDiscovery &&
    latestDiscoveryQueue[0] &&
    isHauntScenarioOpeningDiscoverySummary(latestDiscoveryQueue[0].discovery)
      ? latestDiscoveryQueue[0]
      : null;
  const hauntOpeningDiscoveryForActionPause =
    currentHauntOpeningDiscovery ??
    queuedHauntOpeningDiscoveryEntryForActionPause?.discovery ??
    null;
  const hauntRevealDiscoveryKeyForActionPause = currentHauntOpeningDiscovery
    ? buildLatestDiscoveryKey(core)
    : (queuedHauntOpeningDiscoveryEntryForActionPause?.key ?? null);
  const shouldPauseHauntBoardActions = Boolean(
    core.phase === "haunt" &&
    core.scenarioRuntime.hauntTriggered &&
    hauntRevealProtocol.active &&
    hauntOpeningDiscoveryForActionPause &&
    hauntRevealDiscoveryKeyForActionPause !== dismissedHauntRevealDiscoveryKey,
  );
  const hauntActionContext = React.useMemo(
    () =>
      resolveBetrayalHauntActionContext({
        t,
        core,
        viewerPlayerId,
        shouldPauseHauntBoardActions,
        selectedDustSearchTrait: previewState.selectedDustSearchTrait,
        selectedDustCureTrait: previewState.selectedDustCureTrait,
        selectedAttackWeaponEffectId,
        preferTraitorAttack: previewState.hauntTargetingActionKind === "attack-traitor",
        traitorAttackTargetPlayerId:
          attackDeclarationTargetPlayerIds.traitorPlayerId,
        heroAttackTargets,
        hasDynamiteAttackWeaponCard: Boolean(dynamiteAttackWeaponCard),
        dustSameRoomLivingTargetCount: dustSameRoomLivingTargets.length,
        isDustSicknessExchangeMode,
        helpingHandsTrollHandAttackOption,
        helpingHandsTrollHandAttackTarget,
        helpingHandsTrollHandAttackTargetName,
        magicCameraPhotoTarget,
        magicCameraPhotoTrait,
        resolvePlayerName: (playerId, explorerName) =>
          resolvePlayerName(playerId, explorerName, matchData),
      }),
    [
      attackDeclarationTargetPlayerIds.traitorPlayerId,
      core,
      dustSameRoomLivingTargets.length,
      dynamiteAttackWeaponCard,
      helpingHandsTrollHandAttackOption,
      helpingHandsTrollHandAttackTarget,
      helpingHandsTrollHandAttackTargetName,
      heroAttackTargets,
      isDustSicknessExchangeMode,
      magicCameraPhotoTarget,
      magicCameraPhotoTrait,
      matchData,
      previewState.selectedDustCureTrait,
      previewState.selectedDustSearchTrait,
      previewState.hauntTargetingActionKind,
      selectedAttackWeaponEffectId,
      shouldPauseHauntBoardActions,
      t,
      viewerPlayerId,
    ],
  );
  const hauntActionDisabledReason =
    hauntActionContext && "disabledReason" in hauntActionContext
      ? (hauntActionContext.disabledReason ?? null)
      : null;
  const [selectedJackKnowledgeTarget, setSelectedJackKnowledgeTarget] = React.useState<string | null>(null);
  const jackKnowledgeTargets = hauntActionContext?.actionKind === "use"
    && hauntActionContext.commandType === BETRAYAL_COMMANDS.LEARN_ABOUT_JACK
    ? allExplorers.filter((explorer) => explorer.playerId !== core.scenarioRuntime.traitorPlayerId
      && !core.scenarioRuntime.deadExplorerPlayerIds.includes(explorer.playerId)
      && !core.scenarioRuntime.knowledgeOfJackPlayerIds.includes(explorer.playerId))
    : [];
  const effectiveJackKnowledgeTarget = jackKnowledgeTargets.find((explorer) => explorer.playerId === selectedJackKnowledgeTarget)
    ?? jackKnowledgeTargets[0] ?? null;
  const [selectedJackCircleSource, setSelectedJackCircleSource] = React.useState<string | null>(null);
  const jackCircleSources = hauntActionContext?.actionKind === "use"
    && hauntActionContext.commandType === BETRAYAL_COMMANDS.STUDY_EXORCISM
    ? [
      ...(core.scenarioRuntime.exorcismCircleRoomIds.length < 2 ? [{ value: "new", label: t("board.status.jackCircleNew") }] : []),
      ...core.scenarioRuntime.exorcismCircleRoomIds.map((roomId, index) => ({
        value: String(index), label: t("board.status.jackCircleMove", { room: core.rooms.find((room) => room.id === roomId)?.name ?? roomId }),
      })),
    ] : [];
  const effectiveJackCircleSource = jackCircleSources.find((source) => source.value === selectedJackCircleSource)
    ?? jackCircleSources[0] ?? null;
  const dustHauntTraitSelector = React.useMemo(
    () => resolveBetrayalDustHauntTraitSelector(hauntActionContext),
    [hauntActionContext],
  );
  const hauntTargetGuide = React.useMemo(
    () =>
      resolveBetrayalHauntTargetGuide({
        t,
        phase: core.phase,
        shouldPauseHauntBoardActions,
        interactionMode: previewState.interactionMode,
        hauntActionKind: hauntActionContext?.actionKind,
        selectedAttackWeaponEffectId,
        allExplorers,
        dustSameRoomLivingTargets,
        selectedTradeTargetPlayerId,
        selectedAttackTargetPlayerIds,
        heroAttackTargets,
        bloodFromStonePeekabooOptions,
        selectedPeekabooSameRoomMonsterId:
          previewState.selectedPeekabooSameRoomMonsterId,
        resolvePlayerName: (playerId, explorerName) =>
          resolvePlayerName(playerId, explorerName, matchData),
      }),
    [
      allExplorers,
      bloodFromStonePeekabooOptions,
      core.phase,
      dustSameRoomLivingTargets,
      hauntActionContext?.actionKind,
      heroAttackTargets,
      matchData,
      previewState.interactionMode,
      previewState.selectedPeekabooSameRoomMonsterId,
      selectedAttackTargetPlayerIds,
      selectedAttackWeaponEffectId,
      selectedTradeTargetPlayerId,
      shouldPauseHauntBoardActions,
      t,
    ],
  );
  const activeHauntTargetGuide = resolveActiveBetrayalHauntTargetGuide({
    hauntTargetGuide,
    hauntTargetingActionKind: previewState.hauntTargetingActionKind,
    hauntActionKind: hauntActionContext?.actionKind,
    interactionMode: previewState.interactionMode,
  });
  const {
    statusText: tradeStatusText,
    instructionText: tradeInstructionText,
    shouldShowInlineConfirm: shouldShowInlineTradeConfirm,
    shouldShowTopPrompt: shouldShowTradeFlowPrompt,
    agreementState: tradeAgreementState,
    targetStepText: tradeFlowTargetStepText,
    bannerStatusText: tradeBannerStatusText,
    shouldShowActionPanel: shouldShowTradeActionPanel,
    sicknessExchangeTargetStepText,
  } = resolveBetrayalTradeFlowReadModel({
    t,
    shouldPauseHauntBoardActions,
    hasActiveHauntTargetGuide: Boolean(activeHauntTargetGuide),
    mummyReward: mummyPendingReward
      ? {
          isChooser: isMummyRewardChooser,
          chooserTargetName: mummyRewardDefenderName,
          waitingPlayerName: mummyRewardControllerName,
          damage: mummyPendingReward.damageToHero,
        }
      : null,
    helpingHandsReward: helpingHandsPendingReward
      ? {
          isChooser: isHelpingHandsRewardChooser,
          chooserTargetName: helpingHandsRewardDefenderName,
          waitingPlayerName: helpingHandsRewardAttackerName,
          damage: helpingHandsPendingReward.damageToDefender,
        }
      : null,
    hasPendingSicknessExchange: Boolean(pendingSicknessExchange),
    isPendingSicknessForViewer,
    pendingSicknessRequesterName,
    pendingSicknessTargetName,
    isDustSicknessExchangeMode,
    selectedDustTargetName,
    shouldStartDustSicknessExchange,
    dustSameRoomLivingTargetCount: dustSameRoomLivingTargets.length,
    pendingTradeAgreement: pendingTradeAgreement
      ? {
          hasOfferCards: pendingTradeAgreement.cardIds.length > 0,
          hasReturnCards: pendingTradeAgreement.targetCardIds.length > 0,
        }
      : null,
    isPendingTradeForViewer,
    isPendingTradeFromViewer,
    pendingTradeRequesterName,
    pendingTradeTargetName,
    pendingTradeGiveText,
    pendingTradeReturnText,
    hasUsedTradeThisTurn,
    selectedTradeTargetName,
    selectedCorpseLootTargetName,
    hasCorpseLootTargets,
    corpseLootTargetCount: corpseLootTargets.length,
    activeTradeTargetCount: activeTradeTargets.length,
    dogTradeFlowActive,
    selectedDogTradeCardCount: selectedDogTradeCardIds.length,
    selectedDogTradeCardNames,
    selectedTradeGiveCardCount: selectedTradeGiveCardIds.length,
    selectedTradeReturnCardCount: selectedTradeReturnCardIds.length,
    selectedTradeGiveText,
    selectedTradeReturnText,
    isTradeDraftActive,
    tradeSelectionReady,
  });
  const {
    heroAttackTargetPlayerIds,
    isHeroAttackTargetingMode,
    isDustAttackTargetingMode,
    isDynamiteRoomTargetingMode,
    isHauntTargetingMode,
    dynamiteTargetRoomIds,
  } = resolveBetrayalAttackTargetingReadModel({
    core,
    selectedAttackWeaponEffectId,
    hauntTargetingActionKind: previewState.hauntTargetingActionKind,
    hauntActionKind: hauntActionContext?.actionKind,
    selectedAttackTargetPlayerIds,
    hasActiveHauntTargetGuide: Boolean(activeHauntTargetGuide),
  });
  const attackLineOfSightSegments = React.useMemo(
    () =>
      resolveBetrayalAttackLineOfSightSegments({
        core,
        visibleRooms: visibleMapRooms,
        roomCanvasLayout,
        allExplorers,
        selectedAttackWeaponCardId,
        selectedAttackWeaponEffectId,
        hauntTargetingActionKind: previewState.hauntTargetingActionKind,
        selectedAttackTargetPlayerIds,
        isMonsterAttackMode,
        selectedMonsterAttackSourceId,
        selectedMonsterAttackEntry,
      }),
    [
      allExplorers,
      core,
      isMonsterAttackMode,
      previewState.hauntTargetingActionKind,
      roomCanvasLayout,
      selectedAttackTargetPlayerIds,
      selectedAttackWeaponCardId,
      selectedAttackWeaponEffectId,
      selectedMonsterAttackEntry,
      selectedMonsterAttackSourceId,
      visibleMapRooms,
    ],
  );

  const currentLatestDiscoveryEntry = React.useMemo(
    () => buildLatestDiscoveryDisplayEntry(core),
    [core],
  );
  const effectiveDismissedLatestDiscoveryKey = authoritativeHistoryRewound
    ? null
    : previewState.dismissedLatestDiscoveryKey;
  const effectiveDismissedLatestDiscoveryKeys = React.useMemo(
    () =>
      authoritativeHistoryRewound
        ? new Set<string>()
        : dismissedLatestDiscoveryKeys,
    [authoritativeHistoryRewound, dismissedLatestDiscoveryKeys],
  );
  const effectiveLatestDiscoveryQueue = React.useMemo(
    () => (authoritativeHistoryRewound ? [] : latestDiscoveryQueue),
    [authoritativeHistoryRewound, latestDiscoveryQueue],
  );
  React.useEffect(() => {
    setLatestDiscoveryQueue((previousQueue) =>
      resolveBetrayalLatestDiscoveryQueueAfterCurrentEntry({
        core,
        currentEntry: currentLatestDiscoveryEntry,
        queue: previousQueue,
        dismissedLatestDiscoveryKey: effectiveDismissedLatestDiscoveryKey,
        dismissedLatestDiscoveryKeys: effectiveDismissedLatestDiscoveryKeys,
      }),
    );
  }, [
    core,
    currentLatestDiscoveryEntry,
    effectiveDismissedLatestDiscoveryKey,
    effectiveDismissedLatestDiscoveryKeys,
  ]);
  const latestDiscoverySelection = React.useMemo(
    () =>
      resolveBetrayalLatestDiscoverySelectionPresentation({
        core,
        currentEntry: currentLatestDiscoveryEntry,
        queue: effectiveLatestDiscoveryQueue,
        dismissedLatestDiscoveryKey: effectiveDismissedLatestDiscoveryKey,
        dismissedLatestDiscoveryKeys: effectiveDismissedLatestDiscoveryKeys,
      }),
    [
      core,
      currentLatestDiscoveryEntry,
      effectiveDismissedLatestDiscoveryKey,
      effectiveDismissedLatestDiscoveryKeys,
      effectiveLatestDiscoveryQueue,
    ],
  );
  const latestDiscoveryEntry = latestDiscoverySelection.entry;
  const latestDiscovery = latestDiscoverySelection.discovery;
  const latestDiscoveryRecentRoll = latestDiscoverySelection.recentRoll;
  const latestDiscoveryModifierEffectLabel = React.useMemo(() => {
    const roll = latestDiscoveryRecentRoll;
    if (
      !roll ||
      (roll.kind !== "eventTraitCheck" && roll.kind !== "eventDiceRoll")
    ) {
      return null;
    }
    const actor = [core.currentExplorer, ...core.otherExplorers].find(
      (explorer) => explorer.playerId === roll.playerId,
    );
    const effectIds = new Set(
      (actor?.inventory ?? []).map((card) => resolveInventoryEffectId(card.id)),
    );
    const labels: string[] = [];
    if (roll.roomBlessingExtraDice) {
      labels.push(t("board.roll.modifierAppliedBlessing", { count: roll.roomBlessingExtraDice }));
    }
    if (roll.passiveBonus > 0) {
      labels.push(`加值 +${roll.passiveBonus}`);
      return labels.join("；");
    }
    const usedCardIds = new Set(core.usedCardIdsThisTurn);
    if (effectIds.has("flashlight")) {
      labels.push(t("board.roll.modifierAppliedFlashlight"));
      return labels.join("；");
    }
    if (effectIds.has("lantern")) {
      labels.push(t("board.roll.modifierAppliedLantern"));
      return labels.join("；");
    }
    if (effectIds.has("camera") && roll.trait === "knowledge") {
      labels.push(t("board.roll.modifierAppliedCamera"));
      return labels.join("；");
    }
    if (
      usedCardIds.has("omen-book") &&
      (roll.trait === "knowledge" || roll.trait === "sanity")
    ) {
      labels.push(t("board.roll.modifierAppliedBook"));
      return labels.join("；");
    }
    return labels.length ? labels.join("；") : null;
  }, [core.currentExplorer, core.otherExplorers, core.usedCardIdsThisTurn, latestDiscoveryRecentRoll, t]);
  const latestDiscoveryModifierEffectSources = React.useMemo(() => {
    const roll = latestDiscoveryRecentRoll;
    if (!roll) return null;
    const actor = [core.currentExplorer, ...core.otherExplorers].find(
      (explorer) => explorer.playerId === roll.playerId,
    );
    const effectIds = new Set(
      (actor?.inventory ?? []).map((card) => resolveInventoryEffectId(card.id)),
    );
    const sources: string[] = [];
    if (roll.roomBlessingExtraDice) sources.push("祝福");
    if (effectIds.has("flashlight")) sources.push("手电筒");
    if (effectIds.has("lantern")) sources.push("灯笼");
    if (effectIds.has("camera") && roll.trait === "knowledge") sources.push("魔法相机");
    if (
      core.usedCardIdsThisTurn.includes("omen-book") &&
      (roll.trait === "knowledge" || roll.trait === "sanity")
    ) {
      sources.push("书本");
    }
    return sources.length ? `来源：${sources.join("、")}` : null;
  }, [core.currentExplorer, core.otherExplorers, core.usedCardIdsThisTurn, latestDiscoveryRecentRoll]);
  const latestDiscoveryOwnerPlayerId = latestDiscoverySelection.ownerPlayerId;
  const latestDiscoveryKey = latestDiscoverySelection.key;
  const coreRecentRollDisplayKey =
    latestDiscoverySelection.coreRecentRollDisplayKey;
  const latestDiscoveryRecentRollDisplayKey =
    latestDiscoverySelection.recentRollDisplayKey;
  const isCoreRecentRollReadable = Boolean(
    coreRecentRollDisplayKey &&
      settledRecentRollId === coreRecentRollDisplayKey,
  );
  const currentHauntOpeningDisplayEntry = currentHauntOpeningDiscovery
    ? currentLatestDiscoveryEntry
    : null;
  const isConfirmedExorciseRoll =
    core.recentRoll?.kind === "hauntActionTraitCheck" &&
    (core.recentRoll.sourceTitle === "驱魔" ||
      core.recentRoll.sourceTitle === "驱逐木乃伊") &&
    core.recentRoll.trait === "sanity" &&
    confirmedExorciseRollId === core.recentRoll.id;
  const isRecentRollDismissed = Boolean(
    coreRecentRollDisplayKey &&
    (authoritativeHistoryRewound
      ? false
      : previewState.dismissedRecentRollId === coreRecentRollDisplayKey),
  );
  React.useEffect(() => {
    setSettledRecentRollId((previousRollId) =>
      previousRollId === coreRecentRollDisplayKey ? previousRollId : null,
    );
  }, [coreRecentRollDisplayKey]);
  React.useEffect(() => {
    if (!(isTutorialActive && tutorialStep?.id === "use-book")) {
      completedTutorialUseBookRollKeyRef.current = null;
    }
    if (!(isTutorialActive && tutorialStep?.id === "use-rabbit-foot")) {
      completedTutorialUseRabbitFootRollKeyRef.current = null;
    }
  }, [isTutorialActive, tutorialStep?.id]);
  React.useEffect(() => {
    const recentRoll = core.recentRoll;
    const pendingEventRoll = core.pendingEventRollResolution;
    const tutorialActorPlayerId = tutorialStep?.viewAs ?? viewerPlayerId;
    const canFinishUseBookAnimation = Boolean(
      isTutorialActive &&
        isTutorialPendingAnimation &&
        tutorialStep?.id === "use-book" &&
        coreRecentRollDisplayKey &&
        settledRecentRollId === coreRecentRollDisplayKey &&
        pendingEventRoll &&
        recentRoll &&
        pendingEventRoll.rollId === recentRoll.id &&
        recentRoll.kind === "eventTraitCheck" &&
        recentRoll.trait === "knowledge" &&
        recentRoll.playerId === tutorialActorPlayerId &&
        core.usedCardIdsThisTurn.includes("omen-book"),
    );
    if (!canFinishUseBookAnimation || !coreRecentRollDisplayKey) {
      return;
    }
    if (completedTutorialUseBookRollKeyRef.current === coreRecentRollDisplayKey) {
      return;
    }
    completedTutorialUseBookRollKeyRef.current = coreRecentRollDisplayKey;
    animationComplete();
  }, [
    animationComplete,
    core.pendingEventRollResolution,
    core.recentRoll,
    core.usedCardIdsThisTurn,
    coreRecentRollDisplayKey,
    isTutorialActive,
    isTutorialPendingAnimation,
    settledRecentRollId,
    tutorialStep?.id,
    tutorialStep?.viewAs,
    viewerPlayerId,
  ]);
  React.useEffect(() => {
    const recentRoll = core.recentRoll;
    const pendingEventRoll = core.pendingEventRollResolution;
    const tutorialActorPlayerId = tutorialStep?.viewAs ?? viewerPlayerId;
    const rabbitFootWasUsed = Boolean(
      recentRoll?.consumedRabbitFootCardIds.includes("rope") ||
        core.usedCardIdsThisTurn.includes("rope"),
    );
    const canFinishUseRabbitFootAnimation = Boolean(
      isTutorialActive &&
        isTutorialPendingAnimation &&
        tutorialStep?.id === "use-rabbit-foot" &&
        coreRecentRollDisplayKey &&
        settledRecentRollId === coreRecentRollDisplayKey &&
        pendingEventRoll &&
        recentRoll &&
        pendingEventRoll.rollId === recentRoll.id &&
        recentRoll.playerId === tutorialActorPlayerId &&
        rabbitFootWasUsed,
    );
    if (!canFinishUseRabbitFootAnimation || !coreRecentRollDisplayKey) {
      return;
    }
    if (
      completedTutorialUseRabbitFootRollKeyRef.current ===
      coreRecentRollDisplayKey
    ) {
      return;
    }
    completedTutorialUseRabbitFootRollKeyRef.current = coreRecentRollDisplayKey;
    animationComplete();
  }, [
    animationComplete,
    core.pendingEventRollResolution,
    core.recentRoll,
    core.usedCardIdsThisTurn,
    coreRecentRollDisplayKey,
    isTutorialActive,
    isTutorialPendingAnimation,
    settledRecentRollId,
    tutorialStep?.id,
    tutorialStep?.viewAs,
    viewerPlayerId,
  ]);
  React.useEffect(() => {
    const recentRoll = core.recentRoll;
    const pendingEventRoll = core.pendingEventRollResolution;
    if (
      !(
        isTutorialActive &&
        tutorialStep?.id === "rabbit-foot-result" &&
        coreRecentRollDisplayKey &&
        pendingEventRoll &&
        recentRoll &&
        pendingEventRoll.rollId === recentRoll.id &&
        recentRoll.consumedRabbitFootCardIds.includes("rope")
      )
    ) {
      return;
    }
    setSettledRecentRollId((previousRollId) =>
      previousRollId === coreRecentRollDisplayKey
        ? previousRollId
        : coreRecentRollDisplayKey,
    );
  }, [
    core.pendingEventRollResolution,
    core.recentRoll,
    coreRecentRollDisplayKey,
    isTutorialActive,
    tutorialStep?.id,
  ]);
  const handleRecentRollDiceSettledChange = React.useCallback(
    (rollId: string, settled: boolean) => {
      setSettledRecentRollId((previousRollId) => {
        if (settled) {
          return rollId;
        }
        return previousRollId === rollId ? null : previousRollId;
      });
    },
    [],
  );
  const [isRoomViewportReady, setIsRoomViewportReady] = React.useState(false);
  React.useEffect(() => AudioManager.scopeBgmMix(key =>
    BETRAYAL_AUDIO_CONFIG.bgm?.find(track => track.key === key)?.volume ?? 1
  ), []);
  useBetrayalAmbience(!shouldShowScenarioStartOpening && (core.phase === 'preHaunt' || core.phase === 'haunt'));
  React.useEffect(() => {
    // Warm the lazy physics dependency while the board is idle, before the first throw.
    if (core.phase !== "preHaunt" && core.phase !== "haunt") return;
    void import("@3d-dice/dice-box-threejs").catch(error =>
      console.warn("[Betrayal] Dice preload failed", error),
    );
  }, [core.phase]);
  const playManorEffect = useManorFeedback(
    core, coreRecentRollDisplayKey,
    isCoreRecentRollReadable || isRecentRollDismissed, rollbackRevision,
  );
  useGameAudio({
    config: BETRAYAL_AUDIO_CONFIG,
    playEffect: playManorEffect,
    gameId: BETRAYAL_MANIFEST.id,
    G: baseCore,
    ctx: {
      phase: baseCore.phase,
      isGameOver,
      isWinner: baseCore.endgameResult
        ? baseCore.endgameResult.winners.includes(viewerPlayerId)
        : undefined,
    },
    eventEntries: G?.sys?.eventStream?.entries,
    meta: {
      playerID: playerID ?? null,
    },
  });
  const isAttackImpactReady =
    isRecentRollDismissed ||
    (core.recentRoll?.kind === "attackRoll" &&
      settledRecentRollId === coreRecentRollDisplayKey);
  const combatMotion = useSceneCombatMotion(
    getEventStreamEntries(G), reducedCombatMotion, rollbackRevision,
    isRoomViewportReady && (core.recentRoll?.kind !== "attackRoll" || isAttackImpactReady),
    () => playSound(BETRAYAL_GUN_KEY),
  );
  const attackImpactPresentationKey =
    core.recentRoll?.kind === "attackRoll" && isAttackImpactReady
      ? `${coreRecentRollDisplayKey ?? core.recentRoll.id}:impact`
      : null;
  const queuedHauntOpeningDiscoveryEntry =
    !currentHauntOpeningDiscovery &&
    latestDiscoveryEntry &&
    isHauntScenarioOpeningDiscoverySummary(latestDiscoveryEntry.discovery)
      ? latestDiscoveryEntry
      : null;
  const hauntOpeningDiscovery =
    currentHauntOpeningDiscovery ??
    queuedHauntOpeningDiscoveryEntry?.discovery ??
    null;
  const hauntRevealDiscoveryKey = currentHauntOpeningDiscovery
    ? buildLatestDiscoveryKey(core)
    : (queuedHauntOpeningDiscoveryEntry?.key ?? null);
  const shouldDeferHauntRevealCueUntilDiscoveryRead = Boolean(
    (currentHauntOpeningDisplayEntry &&
      currentHauntOpeningDisplayEntry.key !==
        previewState.dismissedLatestDiscoveryKey) ||
    (queuedHauntOpeningDiscoveryEntry &&
      queuedHauntOpeningDiscoveryEntry.key !==
        previewState.dismissedLatestDiscoveryKey),
  );
  const shouldShowHauntRevealCue = Boolean(
    core.phase === "haunt" &&
    core.scenarioRuntime.hauntTriggered &&
    hauntRevealProtocol.active &&
    hauntOpeningDiscovery &&
    hauntRevealDiscoveryKey !== dismissedHauntRevealDiscoveryKey &&
    !shouldDeferHauntRevealCueUntilDiscoveryRead,
  );
  const hauntRevealAutoOpenKey = shouldShowHauntRevealCue
    ? [
        activeHauntDossier.id,
        core.scenarioRuntime.hauntCardNumber ?? "unknown-haunt",
        core.scenarioRuntime.triggeringOmenId ?? "unknown-omen",
        scenarioReaderScope,
        viewerPlayerId,
        hauntRevealDiscoveryKey ?? "current-reveal",
      ].join(":")
    : null;
  const isTutorialHauntReaderEntry =
    isTutorialActive && tutorialStep?.id === "haunt-hero-reader";
  React.useEffect(() => {
    const previousAutoOpenKey = previousHauntRevealAutoOpenKeyRef.current;
    const hasObservedAutoOpenState =
      hasObservedHauntRevealAutoOpenStateRef.current;
    hasObservedHauntRevealAutoOpenStateRef.current = true;
    previousHauntRevealAutoOpenKeyRef.current = hauntRevealAutoOpenKey;

    if (
      !shouldShowHauntRevealCue ||
      !core.scenarioRuntime.hauntTriggered ||
      !hauntRevealAutoOpenKey
    ) {
      return;
    }
    const didEnterNewHauntReveal =
      hasObservedAutoOpenState &&
      previousAutoOpenKey !== hauntRevealAutoOpenKey;
    if (!didEnterNewHauntReveal && !isTutorialHauntReaderEntry) {
      return;
    }
    if (scenarioReaderOpen) {
      autoOpenedHauntScenarioReaderKeysRef.current.add(hauntRevealAutoOpenKey);
      return;
    }
    if (
      autoOpenedHauntScenarioReaderKeysRef.current.has(hauntRevealAutoOpenKey)
    ) {
      return;
    }
    if (referenceOpen) {
      return;
    }
    autoOpenedHauntScenarioReaderKeysRef.current.add(hauntRevealAutoOpenKey);
    if (
      core.recentRoll?.sourceTitle === core.latestDiscovery?.title &&
      coreRecentRollDisplayKey
    ) {
      setPreviewState((previousState) => ({
        ...previousState,
        dismissedRecentRollId:
          coreRecentRollDisplayKey ?? previousState.dismissedRecentRollId,
      }));
    }
    const openPlan = resolveScenarioReaderOpenPlan(core, viewerPlayerId, {
      mode: "hauntReveal",
      hasOpeningSection: Boolean(referenceScenarioOpeningSection),
      bookSpreadCount: referenceScenarioBookSpreadCount,
    });
    setDismissedHauntRevealDiscoveryKey(hauntRevealDiscoveryKey);
    setReferenceScenarioBookSpreadIndex(openPlan.initialBookSpreadIndex);
    setReferenceScenarioOpeningStageIncluded(openPlan.includeOpeningStage);
    setReferenceScenarioOpeningStageActive(openPlan.includeOpeningStage);
    setReferenceScenarioTurnDirection(null);
    setReferenceScenarioTurnSnapshot(null);
    setScenarioReaderOpen(true);
  }, [
    core.scenarioRuntime.hauntCardNumber,
    core.scenarioRuntime.hauntTriggered,
    core.scenarioRuntime.triggeringOmenId,
    core.recentRoll?.sourceTitle,
    core.latestDiscovery?.title,
    coreRecentRollDisplayKey,
    hauntRevealAutoOpenKey,
    hauntRevealDiscoveryKey,
    isTutorialHauntReaderEntry,
    referenceOpen,
    referenceScenarioBookSpreadCount,
    referenceScenarioOpeningSection,
    scenarioReaderOpen,
    shouldShowHauntRevealCue,
    viewerPlayerId,
  ]);
  const visibleDustProgressItems = shouldShowHauntRevealCue
    ? []
    : dustProgressItems;
  const shouldShowDustProgressPrompt = Boolean(
    visibleDustProgressItems.length > 0 &&
    !pendingSicknessExchange &&
    !mummyPendingReward &&
    !helpingHandsPendingReward &&
    !isDustSicknessExchangeMode,
  );
  const shouldShowHelpingHandsTrollAttackBanner = Boolean(
    !helpingHandsPendingReward &&
    !mummyPendingReward &&
    !pendingTradeAgreement &&
    !pendingSicknessExchange &&
    !isDustSicknessExchangeMode &&
    !activeHauntTargetGuide &&
    helpingHandsTrollHandAttackOption &&
    helpingHandsTrollHandAttackTarget,
  );
  const mummyStealResult =
    latestLogEntry?.kind === "mummy-steal" &&
    (!isTutorialActive || tutorialStep?.id === "mummy-steal-result")
      ? latestLogEntry.text
      : null;
  const shouldShowTopPromptStack = Boolean(
    visibleDustProgressItems.length > 0 ||
    shouldShowTradeFlowPrompt ||
    mummyPendingReward ||
    mummyStealResult ||
    helpingHandsPendingReward ||
    shouldShowHelpingHandsMonsterTurnStatus ||
    shouldShowHelpingHandsTrollAttackBanner,
  );
  const eventRollConfirmation = React.useMemo(
    () => resolveEventRollConfirmationPresentation(core, viewerPlayerId),
    [core, viewerPlayerId],
  );
  const isLatestDiscoveryRecentRollReadable = Boolean(
    latestDiscoverySelection.recentRollDisplayKey &&
      settledRecentRollId === latestDiscoverySelection.recentRollDisplayKey,
  );
  const shouldAnimateLatestDiscoveryRerollMotion = !(
    isTutorialActive &&
    tutorialStep?.id === "rabbit-foot-result" &&
    latestDiscoveryRecentRoll?.consumedRabbitFootCardIds.includes("rope")
  );
  const latestDiscoveryPresentation = React.useMemo(
    () =>
      resolveBetrayalLatestDiscoveryPanelPresentation({
        core,
        selection: latestDiscoverySelection,
        dismissedLatestDiscoveryKey: effectiveDismissedLatestDiscoveryKey,
        dismissedRecentRollId: authoritativeHistoryRewound
          ? null
          : previewState.dismissedRecentRollId,
        viewerPlayerId,
        inventoryActionPlayerId,
        hasRecentRollModifier,
        isConfirmedExorciseRoll,
        pendingEventChoice,
        shouldShowHauntRevealCue,
        shouldPauseHauntBoardActions,
        scenarioReaderOpen,
        shouldShowScenarioStartOpening,
        latestDiscoverySearchRevealIndex,
        eventRollConfirmation,
        isRecentRollReadable: isLatestDiscoveryRecentRollReadable,
        optimisticCardResolutionAcknowledgement,
        t,
      }),
    [
      core,
      authoritativeHistoryRewound,
      effectiveDismissedLatestDiscoveryKey,
      eventRollConfirmation,
      hasRecentRollModifier,
      isConfirmedExorciseRoll,
      inventoryActionPlayerId,
      latestDiscoverySearchRevealIndex,
      latestDiscoverySelection,
      optimisticCardResolutionAcknowledgement,
      pendingEventChoice,
      previewState.dismissedRecentRollId,
      scenarioReaderOpen,
      shouldPauseHauntBoardActions,
      shouldShowScenarioStartOpening,
      shouldShowHauntRevealCue,
      isLatestDiscoveryRecentRollReadable,
      t,
      viewerPlayerId,
    ],
  );
  const {
    shouldAutoReturnAfterLatestDiscovery,
    shouldHideTableChromeForBlockingOverlay,
    shouldShowRecentRollReview,
    shouldShow: shouldShowLatestDiscovery,
    shouldShowRoll: shouldShowLatestDiscoveryRoll,
    canCurrentPlayerModifyRoll: canCurrentPlayerModifyLatestDiscoveryRoll,
    pendingEventRollStart: pendingLatestDiscoveryEventRollStart,
    canCurrentViewerStartEventRoll:
      canCurrentViewerStartLatestDiscoveryEventRoll,
    eventChoiceDiscoveryForVisual,
    displaySummary: latestDiscoveryDisplaySummary,
    shouldShowCardFace: shouldShowLatestDiscoveryCardFace,
    pendingCardResolution: latestDiscoveryPendingCardResolution,
    searchSequence: latestDiscoverySearchSequence,
    visibleProcessCard: latestDiscoveryVisibleProcessCard,
    resolutionSteps: latestDiscoveryResolutionSteps,
    searchStepNumber: latestDiscoverySearchStepNumber,
    searchFinalEffectText: latestDiscoverySearchFinalEffectText,
    canAdvanceSearch: canAdvanceLatestDiscoverySearch,
    canCurrentViewerAcknowledgeCardResolution,
    isStandaloneItemGain: latestDiscoveryIsStandaloneItemGain,
    pendingPossessionCard: latestDiscoveryPendingPossessionCard,
    displayedKindLabel: latestDiscoveryDisplayedKindLabel,
    displayedTitle: latestDiscoveryDisplayedTitle,
    continueButton: latestDiscoveryBaseContinueButton,
  } = latestDiscoveryPresentation;
  const tutorialBlocksEventRollConfirmation = Boolean(
    core.pendingEventRollResolution && isTutorialActive && tutorialStep?.allowedCommands &&
      !tutorialStep.allowedCommands.includes(BETRAYAL_COMMANDS.FINALIZE_EVENT_ROLL),
  );
  const latestDiscoveryContinueButton = isVisualBusy || tutorialBlocksEventRollConfirmation
    ? { ...latestDiscoveryBaseContinueButton, disabled: true }
    : latestDiscoveryBaseContinueButton;
  const shouldShowLatestDiscoverySurface = Boolean(
    shouldShowLatestDiscovery &&
      !shouldAutoReturnAfterLatestDiscovery &&
      !isRoomRevealActive &&
      !pendingEventChoice,
  );
  const latestDiscoverySurfacePresentationId =
    latestDiscoveryPendingCardResolution?.id ?? latestDiscoveryKey ?? null;
  const latestDiscoverySurfaceCanBeAcknowledged =
    shouldShowLatestDiscoverySurface &&
    !isVisualBusy &&
    latestDiscoveryPanelMountedId === latestDiscoveryPendingCardResolution?.id;
  const blockingOtherEventFocus = React.useMemo<{
    focusKey: string;
    playerId: string;
  } | null>(() => {
    if (
      core.phase === "characterSelect" ||
      gameMode?.isSpectator ||
      (isMultiplayer && playerID == null)
    ) {
      return null;
    }
    if (pendingEventChoice && pendingEventChoice.playerId !== viewerPlayerId) {
      return {
        focusKey: `event-choice:${pendingEventChoice.id}`,
        playerId: pendingEventChoice.playerId,
      };
    }
    if (
      pendingLatestDiscoveryEventRollStart &&
      pendingLatestDiscoveryEventRollStart.playerId !== viewerPlayerId
    ) {
      return {
        focusKey: `event-roll-start:${pendingLatestDiscoveryEventRollStart.playerId}:${pendingLatestDiscoveryEventRollStart.roomId}:${pendingLatestDiscoveryEventRollStart.sourceTitle}`,
        playerId: pendingLatestDiscoveryEventRollStart.playerId,
      };
    }
    if (
      core.pendingEventRollResolution &&
      core.pendingEventRollResolution.playerId !== viewerPlayerId &&
      shouldShowLatestDiscoverySurface
    ) {
      return {
        focusKey: `event-roll-resolution:${core.pendingEventRollResolution.rollId}`,
        playerId: core.pendingEventRollResolution.playerId,
      };
    }
    if (
      latestDiscoveryPendingCardResolution &&
      latestDiscoveryPendingCardResolution.deckKind === "event" &&
      latestDiscoveryPendingCardResolution.playerId !== viewerPlayerId &&
      shouldShowLatestDiscoverySurface
    ) {
      return {
        focusKey: `event-card-resolution:${latestDiscoveryPendingCardResolution.id}`,
        playerId: latestDiscoveryPendingCardResolution.playerId,
      };
    }
    return null;
  }, [
    core.pendingEventRollResolution,
    core.phase,
    gameMode?.isSpectator,
    isMultiplayer,
    latestDiscoveryPendingCardResolution,
    pendingEventChoice,
    pendingLatestDiscoveryEventRollStart,
    playerID,
    shouldShowLatestDiscoverySurface,
    viewerPlayerId,
  ]);
  const lastFocusedOtherEventKeyRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (!blockingOtherEventFocus) {
      lastFocusedOtherEventKeyRef.current = null;
      return;
    }
    if (lastFocusedOtherEventKeyRef.current === blockingOtherEventFocus.focusKey) {
      return;
    }
    const ownerExplorer = allExplorers.find(
      (explorer) => explorer.playerId === blockingOtherEventFocus.playerId,
    );
    if (!ownerExplorer) {
      return;
    }
    lastFocusedOtherEventKeyRef.current = blockingOtherEventFocus.focusKey;
    focusRoomOnMap(ownerExplorer.roomId, {
      mode: "explicit",
      panTarget: `betrayal-explorer-figure-token-${ownerExplorer.playerId}`,
    });
  }, [allExplorers, blockingOtherEventFocus, focusRoomOnMap]);
  const latestDiscoveryRerollSelection =
    canCurrentPlayerModifyLatestDiscoveryRoll
      ? recentRollRerollSelection
      : null;
  const betrayalConfirmButtonClass = BETRAYAL_CONFIRM_BUTTON_CLASS;
  const rollModifierActionSlot = selectedRollModifierCanConfirm ? (
    <div className="pointer-events-auto flex items-center gap-2">
      <button
        type="button"
        data-testid="betrayal-roll-modifier-cancel"
        className="min-h-[42px] border border-[rgba(214,181,109,0.42)] bg-[rgba(18,17,13,0.72)] px-4 py-2 text-[12px] font-bold tracking-[0.10em] text-[#f3e0a6]"
        onClick={() =>
          setPreviewState((previousState) => ({
            ...previousState,
            selectedRollModifierDieIndex: null,
          }))
        }
      >
        {t("board.roll.cancelModifier")}
      </button>
      <BetrayalConfirmButton
        type="button"
        data-testid="betrayal-roll-modifier-confirm"
        onClick={confirmSelectedRollModifier}
      >
        {t("board.roll.confirmModifier", {
          card: selectedRollModifierCard?.name ?? "",
        })}
      </BetrayalConfirmButton>
    </div>
  ) : null;
  const recentRollAcknowledgement = React.useMemo(
    () => resolveRecentRollAcknowledgementPresentation(core, viewerPlayerId),
    [core, viewerPlayerId],
  );
  const {
    hasAcknowledgement: hasRecentRollAcknowledgement,
    confirmedCount: recentRollConfirmedCount,
    totalCount: recentRollTotalCount,
    fullyAcknowledged: recentRollFullyAcknowledged,
    hasAcknowledgeableRecentRoll,
    canViewerAcknowledge: canCurrentViewerAcknowledgeRecentRoll,
  } = recentRollAcknowledgement;
  const canDismissLatestDiscoveryByBackdrop =
    latestDiscoveryIsStandaloneItemGain &&
    !pendingDamageAllocation &&
    latestDiscoverySurfaceCanBeAcknowledged &&
    !isVisualBusy;
  const canDismissRecentRollByBackdrop = false;
  const shouldGateDamageAllocationBehindRecentRoll = Boolean(
    pendingDamageAllocation &&
    (core.recentRoll?.kind === "eventRolledDamage" || resolvePendingAttackRollConfirmationPlayerId(core)) &&
    hasRecentRollAcknowledgement &&
    !recentRollFullyAcknowledged &&
    !isRecentRollDismissed,
  );
  const shouldShowEventDamageAllocationToViewer =
    core.recentRoll?.kind !== "eventRolledDamage" ||
    isPendingDamageAllocationForViewer;
  // Betrayal uses one PC-isomorphic board-shell composition on landscape mobile.
  // The removed native mobile map/action chrome must stay unreachable.
  // 事件选择、事件结算和事件伤害骰都必须保持 PC 同构牌桌可见。
  const latestDiscoveryTitle = latestDiscovery?.title;
  const latestDiscoveryOwnerInventory = React.useMemo(() => {
    if (!latestDiscoveryOwnerPlayerId) {
      return core.currentExplorerInventory;
    }
    const owner = [core.currentExplorer, ...core.otherExplorers].find(
      (explorer) => explorer.playerId === latestDiscoveryOwnerPlayerId,
    );
    return owner?.inventory ?? core.currentExplorerInventory;
  }, [
    core.currentExplorer,
    core.currentExplorerInventory,
    core.otherExplorers,
    latestDiscoveryOwnerPlayerId,
  ]);
  const latestDiscoveryVisual = React.useMemo(
    () =>
      resolveDiscoveryAtlasVisual(
        latestDiscovery ?? eventChoiceDiscoveryForVisual,
        latestDiscoveryOwnerInventory,
      ),
    [
      eventChoiceDiscoveryForVisual,
      latestDiscovery,
      latestDiscoveryOwnerInventory,
    ],
  );
  React.useEffect(() => {
    setLatestDiscoverySearchRevealIndex(0);
  }, [
    latestDiscoveryPendingCardResolution?.id,
    latestDiscoveryPendingCardResolution?.processCards?.length,
    viewerPlayerId,
  ]);
  const pendingDiscoveryGainVisualRef = React.useRef<{
    resolutionId: string;
    ownerPlayerId: string;
    card: BetrayalInventoryCard;
    visual: BetrayalPossessionAtlasVisual;
    sourceRect: BetrayalVisualTransition["sourceRect"];
  } | null>(null);
  const lastAnimatedPendingDiscoveryResolutionIdRef = React.useRef<string | null>(
    null,
  );
  const latestDiscoveryPendingResolutionSeenRef = React.useRef<{
    sourceKey: string;
    resolutionId: string;
  } | null>(null);
  const latestDiscoveryPendingEventRollSeenRef = React.useRef<{
    sourceKey: string;
    rollId: string;
  } | null>(null);
  const resetBetrayalPresentationAfterUndo = React.useCallback(() => {
    setPreviewState((previousState) =>
      resolveNextPreviewStateAfterCoreChange(baseCore, previousState, {
        authoritativeHistoryRewound: true,
      }),
    );
    setReferenceOpen(false);
    setScenarioReaderOpen(false);
    setReferenceSide("front");
    setReferenceScenarioBookSpreadIndex(0);
    setReferenceScenarioOpeningStageActive(false);
    setReferenceScenarioOpeningStageIncluded(false);
    setReferenceScenarioTurnDirection(null);
    setReferenceScenarioTurnSnapshot(null);
    setScenarioStartOpeningCinematicKey(null);
    setDismissedScenarioStartOpeningCinematicKey(null);
    setRoomPreviewId(null);
    setInventoryPreviewCardId(null);
    setLatestDiscoverySearchRevealIndex(0);
    setConfirmedExorciseRollId(null);
    setSettledRecentRollId(null);
    setLatestDiscoveryQueue([]);
    setDismissedLatestDiscoveryKeys(new Set());
    setDismissedHauntRevealDiscoveryKey(null);
    setInspectedExplorerPlayerId(null);
    setInspectedMonsterId(null);
    setObservedExplorerPlayerId(null);
    observationReturnPlayerIdRef.current = null;
    setSelectedRoomMapFloor(resolveExplorerFloor(baseCore));
    setRoomFocusPanTarget(null);
    pendingScenarioTurnTutorialAdvanceRef.current = false;
    if (pendingScenarioTurnTutorialAdvanceTimerRef.current !== null) {
      window.clearTimeout(pendingScenarioTurnTutorialAdvanceTimerRef.current);
      pendingScenarioTurnTutorialAdvanceTimerRef.current = null;
    }
    setVisualTransition(null);
    activeVisualTransitionIdRef.current = null;
    resetVisualSequence();
    autoOpenedHauntScenarioReaderKeysRef.current.clear();
    hasObservedHauntRevealAutoOpenStateRef.current = false;
    previousHauntRevealAutoOpenKeyRef.current = null;
    completedTutorialUseBookRollKeyRef.current = null;
    completedTutorialUseRabbitFootRollKeyRef.current = null;
    pendingDiscoveryGainVisualRef.current = null;
    lastAnimatedPendingDiscoveryResolutionIdRef.current = null;
    latestDiscoveryPendingResolutionSeenRef.current = null;
    latestDiscoveryPendingEventRollSeenRef.current = null;
    selectedAttackWeaponCardIdRef.current = null;
    previousFloorFollowTargetRef.current = {
      currentPlayer: baseCore.currentPlayer,
      currentExplorerFloor: resolveExplorerFloor(baseCore),
    };
  }, [baseCore, resetVisualSequence]);
  React.useEffect(() => {
    if (!authoritativeHistoryRewound) {
      return;
    }
    resetBetrayalPresentationAfterUndo();
    setPreviousRollbackRevision(rollbackRevision);
  }, [
    authoritativeHistoryRewound,
    resetBetrayalPresentationAfterUndo,
    rollbackRevision,
  ]);
  const startPendingDiscoveryGainVisual = React.useCallback(
    (
      pendingGain: {
        resolutionId: string;
        ownerPlayerId: string;
        card: BetrayalInventoryCard;
        visual: BetrayalPossessionAtlasVisual;
        sourceRect: BetrayalVisualTransition["sourceRect"];
      },
      onComplete?: () => void,
    ) => {
      const ownerExplorer = allExplorers.find(
        (explorer) => explorer.playerId === pendingGain.ownerPlayerId,
      );
      const ownerRoom = ownerExplorer
        ? core.rooms.find((room) => room.id === ownerExplorer.roomId)
        : null;
      if (pendingGain.ownerPlayerId === viewerPlayerId && ownerRoom) {
        setSelectedRoomMapFloor(ownerRoom.floor);
      } else if (ownerRoom && ownerRoom.floor !== selectedRoomMapFloor) {
        return false;
      }
      return beginBetrayalVisualTransition({
        kind: "possession-gain",
        sourceRect: pendingGain.sourceRect,
        targetRect: null,
        targetTestId: `betrayal-explorer-figure-token-${pendingGain.ownerPlayerId}`,
        fallbackRoomTestId: `betrayal-room-${ownerExplorer?.roomId ?? "unknown"}`,
        possessionCard: pendingGain.card,
        possessionVisual: pendingGain.visual,
        possessionOwnerPlayerId: pendingGain.ownerPlayerId,
        locale: effectiveLocale,
        missingTokenLabel: t("board.hauntTokens.officialTokenMissing"),
        onComplete,
      });
    },
    [
      allExplorers,
      beginBetrayalVisualTransition,
      core.rooms,
      effectiveLocale,
      selectedRoomMapFloor,
      t,
      viewerPlayerId,
    ],
  );
  const handleDismissLatestDiscovery = React.useCallback(() => {
    if (!latestDiscoveryKey) {
      return;
    }
    setDismissedLatestDiscoveryKeys((previousKeys) => {
      const latestDiscoverySourceKey = latestDiscoveryEntry?.sourceKey ?? null;
      if (
        previousKeys.has(latestDiscoveryKey) &&
        (!latestDiscoverySourceKey ||
          previousKeys.has(latestDiscoverySourceKey))
      ) {
        return previousKeys;
      }
      const nextKeys = new Set(previousKeys);
      nextKeys.add(latestDiscoveryKey);
      if (latestDiscoverySourceKey) {
        nextKeys.add(latestDiscoverySourceKey);
      }
      return nextKeys;
    });
    setLatestDiscoveryQueue((previousQueue) =>
      removeBetrayalLatestDiscoveryQueueEntry(
        previousQueue,
        latestDiscoveryEntry?.sourceKey ?? latestDiscoveryKey,
      ),
    );
    setPreviewState((previousState) => ({
      ...previousState,
      dismissedLatestDiscoveryKey: latestDiscoveryKey,
      dismissedRecentRollId:
        latestDiscoveryRecentRoll &&
        latestDiscoveryRecentRoll.sourceTitle === latestDiscoveryTitle &&
        latestDiscoveryRecentRoll.kind !== "eventRolledDamage"
          ? latestDiscoveryRecentRollDisplayKey
          : previousState.dismissedRecentRollId,
    }));
  }, [
    latestDiscoveryKey,
    latestDiscoveryRecentRoll?.kind,
    latestDiscoveryRecentRoll?.sourceTitle,
    latestDiscoveryRecentRollDisplayKey,
    latestDiscoveryEntry?.sourceKey,
    latestDiscoveryTitle,
  ]);
  const handleRollLatestDiscoveryEvent = React.useCallback(() => {
    if (!canCurrentViewerStartLatestDiscoveryEventRoll || isVisualBusy) {
      return;
    }
    dispatchCommand(BETRAYAL_COMMANDS.ROLL_EVENT, {
      sourceTitle: pendingLatestDiscoveryEventRollStart?.sourceTitle,
    });
  }, [
    canCurrentViewerStartLatestDiscoveryEventRoll,
    dispatchCommand,
    isVisualBusy,
    pendingLatestDiscoveryEventRollStart?.sourceTitle,
  ]);
  const handleContinueLatestDiscovery = React.useCallback(() => {
    if (isVisualBusy) {
      return;
    }
    if (core.pendingEventRollResolution) {
      if (
        latestDiscoveryContinueButton.disabled ||
        (core.pendingEventRollResolution.requiresAcknowledgement !== false &&
          !eventRollConfirmation.canViewerAcknowledge)
      ) {
        return;
      }
      dispatchCommand(BETRAYAL_COMMANDS.FINALIZE_EVENT_ROLL, {
        rollId: core.pendingEventRollResolution.rollId,
      });
      return;
    }
    if (latestDiscoveryPendingCardResolution) {
      if (pendingDamageAllocation) {
        return;
      }
      if (canAdvanceLatestDiscoverySearch) {
        setLatestDiscoverySearchRevealIndex((previousIndex) =>
          Math.min(previousIndex + 1, latestDiscoverySearchSequence.length - 1),
        );
        return;
      }
      if (!canCurrentViewerAcknowledgeCardResolution) {
        return;
      }
      const acknowledge = () =>
        dispatchCommand(BETRAYAL_COMMANDS.ACKNOWLEDGE_CARD_RESOLUTION, {
          resolutionId: latestDiscoveryPendingCardResolution.id,
        });
      if (!latestDiscoveryIsStandaloneItemGain) {
        setOptimisticCardResolutionAcknowledgement({
          resolutionId: latestDiscoveryPendingCardResolution.id,
          playerId: viewerPlayerId,
        });
      }
      acknowledge();
      return;
    }
    handleDismissLatestDiscovery();
  }, [
    dispatch,
    core.pendingEventRollResolution,
    dispatchCommand,
    eventRollConfirmation.canViewerAcknowledge,
    latestDiscoveryContinueButton.disabled,
    handleDismissLatestDiscovery,
    isVisualBusy,
    canAdvanceLatestDiscoverySearch,
    canCurrentViewerAcknowledgeCardResolution,
    latestDiscoveryIsStandaloneItemGain,
    latestDiscoveryPendingCardResolution,
    latestDiscoverySearchSequence.length,
    pendingDamageAllocation,
    viewerPlayerId,
  ]);
  React.useEffect(() => {
    const pendingResolution = latestDiscoveryPendingCardResolution;
    if (pendingResolution && latestDiscoveryEntry?.sourceKey) {
      latestDiscoveryPendingResolutionSeenRef.current = {
        sourceKey: latestDiscoveryEntry.sourceKey,
        resolutionId: pendingResolution.id,
      };
      return;
    }
    const seenResolution = latestDiscoveryPendingResolutionSeenRef.current;
    if (
      !seenResolution ||
      seenResolution.sourceKey !== latestDiscoveryEntry?.sourceKey
    ) {
      return;
    }
    latestDiscoveryPendingResolutionSeenRef.current = null;
    handleDismissLatestDiscovery();
  }, [
    handleDismissLatestDiscovery,
    latestDiscoveryEntry?.sourceKey,
    latestDiscoveryPendingCardResolution,
  ]);
  React.useEffect(() => {
    const pendingResolution = core.pendingEventRollResolution;
    const recentRollIsDeferredDamage = core.recentRoll?.kind === "eventRolledDamage";
    if (!pendingResolution && recentRollIsDeferredDamage) {
      latestDiscoveryPendingEventRollSeenRef.current = null;
      return;
    }
    if (pendingResolution && latestDiscoveryEntry?.sourceKey) {
      latestDiscoveryPendingEventRollSeenRef.current = {
        sourceKey: latestDiscoveryEntry.sourceKey,
        rollId: pendingResolution.rollId,
      };
      return;
    }
    const seenResolution = latestDiscoveryPendingEventRollSeenRef.current;
    if (
      !seenResolution ||
      seenResolution.sourceKey !== latestDiscoveryEntry?.sourceKey
    ) {
      return;
    }
    // 分配伤害时保留事件来源，分配结束后再关闭同一次发现。
    if (latestDiscoveryPendingCardResolution || pendingDamageAllocation) {
      return;
    }
    latestDiscoveryPendingEventRollSeenRef.current = null;
    handleDismissLatestDiscovery();
  }, [
    core.pendingEventRollResolution,
    core.recentRoll?.kind,
    handleDismissLatestDiscovery,
    latestDiscoveryEntry?.sourceKey,
    latestDiscoveryPendingCardResolution,
    pendingDamageAllocation,
  ]);
  const handleDismissHauntRevealCue = () => {
    if (!hauntRevealDiscoveryKey) {
      return;
    }
    const nextDiscoveryEntry = buildLatestDiscoveryDisplayEntry(core);
    const shouldRestoreDiscoveryAfterRevealDismiss =
      shouldRestoreBetrayalDiscoveryAfterHauntRevealDismiss({
        nextEntry: nextDiscoveryEntry,
        viewerPlayerId,
        dismissedLatestDiscoveryKey: previewState.dismissedLatestDiscoveryKey,
        dismissedLatestDiscoveryKeys,
      });
    setDismissedHauntRevealDiscoveryKey(hauntRevealDiscoveryKey);
    if (
      !shouldRestoreDiscoveryAfterRevealDismiss &&
      core.recentRoll?.sourceTitle === core.latestDiscovery?.title
    ) {
      setPreviewState((previousState) => ({
        ...previousState,
        dismissedRecentRollId:
          coreRecentRollDisplayKey ?? previousState.dismissedRecentRollId,
      }));
    }
    setLatestDiscoveryQueue((previousQueue) =>
      resolveBetrayalLatestDiscoveryQueueAfterHauntRevealDismiss({
        queue: previousQueue,
        hauntRevealDiscoveryKey,
        nextEntry: nextDiscoveryEntry,
        shouldRestoreDiscovery: shouldRestoreDiscoveryAfterRevealDismiss,
      }),
    );
  };
  const handleDismissRecentRoll = React.useCallback(() => {
    if (!coreRecentRollDisplayKey || !core.recentRoll) {
      return;
    }
    if (
      core.recentRoll.roomEndTurn?.nextPlayerId ||
      core.recentRoll.deathPrevention?.nextPlayerId
    ) {
      dispatchCommand(BETRAYAL_COMMANDS.ACKNOWLEDGE_TURN_END_ROLL, {});
    } else if (hasAcknowledgeableRecentRoll) {
      if (canCurrentViewerAcknowledgeRecentRoll) {
        dispatchCommand(BETRAYAL_COMMANDS.ACKNOWLEDGE_RECENT_ROLL, {});
      }
      return;
    }
    setPreviewState((previousState) => ({
      ...previousState,
      dismissedRecentRollId:
        coreRecentRollDisplayKey ?? previousState.dismissedRecentRollId,
    }));
  }, [
    canCurrentViewerAcknowledgeRecentRoll,
    core.recentRoll,
    coreRecentRollDisplayKey,
    dispatchCommand,
    hasAcknowledgeableRecentRoll,
  ]);
  const handleConfirmExorciseRollReview = React.useCallback(() => {
    setConfirmedExorciseRollId(core.recentRoll?.id ?? null);
  }, [core.recentRoll?.id]);
  const collapseCheck = core.recentRoll?.roomEndTurn?.kind === "speedCheckFallToBasement";
  const fallsThroughFloor = collapseCheck && !!core.recentRoll?.roomEndTurn?.previousDestinationRoomId;
  // Turn-end checks use ACKNOWLEDGE_TURN_END_ROLL, outside the shared roll queue.
  const canAdvanceRoll = collapseCheck
    ? core.recentRoll?.playerId === viewerPlayerId && !!core.recentRoll.roomEndTurn?.nextPlayerId
    : canCurrentViewerAcknowledgeRecentRoll;
  const recentRollAcknowledgeLabel = !canAdvanceRoll
    ? t("study.watching")
    : hasRecentRollModifier ? t("study.keepRoll") : fallsThroughFloor && isCoreRecentRollReadable ? t("study.collapse") : t("board.roll.backToBoard");
  const recentRollAcknowledgeActionSlot = hasAcknowledgeableRecentRoll || collapseCheck ? (
    <BetrayalConfirmButton
      type="button"
      data-testid="betrayal-roll-continue"
      data-recent-roll-confirmed-count={String(recentRollConfirmedCount)}
      data-recent-roll-required-count={String(recentRollTotalCount)}
      className={`pointer-events-auto min-w-[168px] shrink-0 px-5 shadow-[0_10px_22px_rgba(0,0,0,0.34)] ${betrayalConfirmButtonClass}`}
      disabled={!canAdvanceRoll}
      onClick={handleDismissRecentRoll}
    >
      {recentRollAcknowledgeLabel}
    </BetrayalConfirmButton>
  ) : null;
  React.useEffect(() => {
    if (
      !coreRecentRollDisplayKey ||
      latestDiscoveryEntry ||
      !hasRecentRollAcknowledgement ||
      !recentRollFullyAcknowledged
    ) {
      return;
    }
    setPreviewState((previousState) => (
      previousState.dismissedRecentRollId === coreRecentRollDisplayKey
        ? previousState
        : { ...previousState, dismissedRecentRollId: coreRecentRollDisplayKey }
    ));
  }, [
    coreRecentRollDisplayKey,
    hasRecentRollAcknowledgement,
    latestDiscoveryEntry,
    recentRollFullyAcknowledged,
  ]);
  const {
    turnHintText,
    roomFocusState,
    canPickUpMummyGirlRoomId,
    shouldShowRoomFocusTargetLabel,
    tradeStatusCueState,
    actionCueText,
  } = resolveBetrayalActionCueReadModel({
    t,
    recommendedAction: core.recommendedAction,
    activeRoomId: core.activeRoomId,
    currentExplorerRoomId: core.currentExplorer.roomId,
    currentExplorerInventoryCount: core.currentExplorerInventory.length,
    interactionMode: previewState.interactionMode,
    activeHauntTargetGuideCue: activeHauntTargetGuide?.cue ?? null,
    selectedHelpingHandsTrollHandMoveEntry,
    selectedMonsterMoveEntry,
    selectedMonsterAttackEntry,
    isMonsterAttackMode,
    selectedMonsterAttackSourceId,
    isBloodFromStoneSetupPlacementMode,
    remainingBloodFromStoneSetupPlacementCount,
    selectedBloodFromStoneStoneCherubRoomCount:
      selectedBloodFromStoneStoneCherubRoomIds.length,
    pendingBloodFromStoneSetupPlacementCount:
      bloodFromStoneSetupPlacementPlan.pendingPlayerChoiceCount,
    pendingRoomPlacementPreview,
    turnEndedByDiscovery: core.turnEndedByDiscovery,
    moveTargetRooms,
    canStartExploreSelection,
    explorableRoomSlots,
    selectedInventoryCardName: selectedInventoryCard?.name ?? null,
    selectedCardUseDisabled,
    selectedCardUsedThisTurn,
    hauntActionContext,
    hauntActionDisabledReason,
    isTradeDraftActive,
    hasUsedTradeThisTurn,
    tradeSelectionReady,
    selectedTradeGiveCardCount: selectedTradeGiveCardIds.length,
    selectedDogTradeCardCount: selectedDogTradeCardIds.length,
    selectedTradeTarget,
    activeTradeTargetCount: activeTradeTargets.length,
    hasRoomEndTurnEffect: Boolean(roomEndTurnEffectHint),
    allExplorers,
    resolvePlayerName: (playerId, explorerName) =>
      resolvePlayerName(playerId, explorerName, matchData),
  });
  const shouldShowBoardActionStatus = !shouldShowHauntRevealCue;
  const toggleReferenceSide = React.useCallback(() => {
    setReferenceSide((previousSide) => {
      const currentIndex = referencePages.findIndex(
        (page) => page.id === previousSide,
      );
      const nextPage =
        referencePages[(currentIndex + 1) % referencePages.length] ??
        referencePages[0];
      return nextPage?.id ?? "front";
    });
  }, [referencePages]);
  const handleReferenceScenarioTurn = (direction: "back" | "forward") => {
    if (referenceScenarioTurnDirection || (direction === "forward" && !canEnterReferenceScenarioBook)) return;
    const shouldAdvanceScenarioTurnTutorial =
      isTutorialActive &&
      direction === "forward" &&
      tutorialStep?.id === "haunt-hero-reader-turn-page";
    const isEnteringScenarioBook =
      referenceScenarioOpeningStageActive && direction === "forward";
    setReferenceScenarioBookSpreadIndex((previousIndex) => {
      const nextIndex =
        isEnteringScenarioBook
          ? previousIndex
          : direction === "back"
            ? Math.max(0, previousIndex - 1)
            : Math.min(
                referenceScenarioBookSpreadCount - 1,
                previousIndex + 1,
              );
      if (isEnteringScenarioBook || nextIndex !== previousIndex) {
        setReferenceScenarioTurnSnapshot({
          fromPages: isEnteringScenarioBook
            ? [null, null]
            : resolveScenarioBookSpreadPages(
                referenceScenarioPages,
                previousIndex,
              ),
          toPages: resolveScenarioBookSpreadPages(
            referenceScenarioPages,
            nextIndex,
          ),
        });
        if (isEnteringScenarioBook) {
          setReferenceScenarioOpeningStageActive(false);
        }
        playSound(BETRAYAL_SCENARIO_PAGE_TURN_KEY);
        setReferenceScenarioTurnDirection(direction);
        if (shouldAdvanceScenarioTurnTutorial) {
          scheduleScenarioTurnTutorialAdvance();
        }
      }
      return nextIndex;
    });
  };

  const handleReferenceScenarioTurnComplete = React.useCallback(() => {
    setReferenceScenarioTurnDirection(null);
    setReferenceScenarioTurnSnapshot(null);
    if (pendingScenarioTurnTutorialAdvanceTimerRef.current !== null) {
      window.clearTimeout(pendingScenarioTurnTutorialAdvanceTimerRef.current);
      pendingScenarioTurnTutorialAdvanceTimerRef.current = null;
    }
    if (pendingScenarioTurnTutorialAdvanceRef.current) {
      pendingScenarioTurnTutorialAdvanceRef.current = false;
      nextStep("auto");
    }
  }, [nextStep]);
  const latestDiscoveryPendingPossessionVisual = React.useMemo(
    () =>
      latestDiscoveryPendingPossessionCard
        ? resolvePossessionAtlasVisual(latestDiscoveryPendingPossessionCard)
        : null,
    [latestDiscoveryPendingPossessionCard],
  );
  React.useEffect(() => {
    const currentResolution = latestDiscoveryPendingCardResolution;
    const previousGain = pendingDiscoveryGainVisualRef.current;
    const currentResolutionId = currentResolution?.id ?? null;
    if (
      previousGain &&
      previousGain.resolutionId !== currentResolutionId &&
      previousGain.resolutionId !==
        lastAnimatedPendingDiscoveryResolutionIdRef.current
    ) {
      const started = startPendingDiscoveryGainVisual(previousGain);
      if (started) {
        lastAnimatedPendingDiscoveryResolutionIdRef.current =
          previousGain.resolutionId;
      }
    }

    pendingDiscoveryGainVisualRef.current =
      currentResolution &&
      (!latestDiscoveryVisibleProcessCard || latestDiscoveryVisibleProcessCard.outcome === "gained") &&
      latestDiscoveryPendingPossessionCard &&
      latestDiscoveryPendingPossessionVisual
        ? (() => {
            const sourceRect = readBetrayalViewportRect(
              findBetrayalTestElement("betrayal-discovery-card-bounds"),
            );
            return sourceRect
              ? {
                  resolutionId: currentResolution.id,
                  ownerPlayerId: latestDiscoveryOwnerPlayerId ?? currentResolution.playerId,
                  card: latestDiscoveryPendingPossessionCard,
                  visual: latestDiscoveryPendingPossessionVisual,
                  sourceRect,
                }
              : null;
          })()
        : null;
  }, [
    latestDiscoveryOwnerPlayerId,
    latestDiscoveryPendingCardResolution,
    latestDiscoveryPendingPossessionCard,
    latestDiscoveryPendingPossessionVisual,
    latestDiscoveryVisibleProcessCard,
    startPendingDiscoveryGainVisual,
  ]);
  const latestDiscoveryPanelVisual =
    latestDiscoveryPendingPossessionVisual ?? latestDiscoveryVisual;
  const damageAllocationSourceHasVisibleOwner = Boolean(
    pendingDamageAllocation?.sourceTitle &&
    shouldShowLatestDiscovery &&
    latestDiscoveryDisplayedTitle === pendingDamageAllocation.sourceTitle,
  );

  React.useEffect(() => {
    if (
      !latestDiscoveryTitle ||
      typeof window === "undefined" ||
      window.innerWidth >= 768
    ) {
      return;
    }
    document.getElementById("betrayal-room-panel")?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  }, [latestDiscoveryTitle]);

  const handleMoveToRoom = React.useCallback(
    (roomId: string) => {
      const payload = resolveBetrayalMapMoveCommandPayload(
        mapMovementReadModel,
        roomId,
      );
      if (isVisualBusy || !payload) {
        return;
      }
      const movingExplorer = core.currentExplorer;
      const sceneOwnsMovement = roomGridRef.current?.dataset.mapRenderer === "three";
      const sourceRect = sceneOwnsMovement
        ? null
        : readBetrayalViewportRect(
            findBetrayalTestElement(
              `betrayal-room-occupant-${movingExplorer.roomId}-${movingExplorer.playerId}`,
            ),
          );
      setRoomMapManualCameraOwned(false);
      dispatch(BETRAYAL_COMMANDS.MOVE_TO_ROOM, payload);
      if (sourceRect && movingExplorer.playerId === viewerPlayerId) {
        beginBetrayalVisualTransition({
          kind: "explorer-move",
          sourceRect,
          targetRect: null,
          targetTestId: `betrayal-room-occupant-${roomId}-${movingExplorer.playerId}`,
          fallbackRoomTestId: `betrayal-room-${roomId}`,
          explorer: movingExplorer,
          locale: effectiveLocale,
          tokenLabel: movingExplorer.displayName,
          tone: "self",
          missingTokenLabel: t("board.hauntTokens.officialTokenMissing"),
        });
      }
      setPreviewState((previousState) => ({
        ...previousState,
        interactionMode: payload.useSkeletonKey ? "default" : "move",
      }));
    },
    [
      beginBetrayalVisualTransition,
      core.currentExplorer,
      dispatch,
      effectiveLocale,
      isVisualBusy,
      mapMovementReadModel,
      t,
      viewerPlayerId,
    ],
  );

  const handleMoveAction = React.useCallback(() => {
    const shouldAdvanceOpenMoveTutorial =
      isTutorialActive &&
      (tutorialStep?.id === "open-move-targets" || tutorialStep?.id === "return-move" ||
        (tutorialStep?.id === "open-library-move-after-goal" &&
          tutorialStep?.requireAction === true &&
          tutorialStep?.allowedCommands?.length === 0)) &&
      previewState.interactionMode !== "move" &&
      core.movesRemaining > 0 &&
      moveTargetRooms.length > 0;
    setPreviewState((previousState) => {
      if (previousState.interactionMode === "move") {
        return {
          ...previousState,
          interactionMode: "default",
          selectedMonsterMoveMonsterId: null,
          selectedMonsterAttackMonsterId: null,
        };
      }
      if (core.movesRemaining <= 0 || moveTargetRooms.length === 0) {
        return previousState;
      }
      return {
        ...previousState,
        interactionMode: "move",
        selectedMonsterMoveMonsterId: null,
        selectedMonsterAttackMonsterId: null,
      };
    });
    if (shouldAdvanceOpenMoveTutorial) {
      nextStep("auto");
    }
  }, [
    core.movesRemaining,
    isTutorialActive,
    moveTargetRooms.length,
    nextStep,
    previewState.interactionMode,
    tutorialStep?.allowedCommands?.length,
    tutorialStep?.id,
    tutorialStep?.requireAction,
  ]);

  React.useEffect(() => {
    if (previewState.interactionMode !== "move") {
      return;
    }
    if (core.movesRemaining > 0 && moveTargetRooms.length > 0) {
      return;
    }
    setPreviewState((previousState) =>
      previousState.interactionMode === "move"
        ? {
            ...previousState,
            interactionMode: "default",
            selectedMonsterAttackMonsterId: null,
          }
        : previousState,
    );
  }, [
    core.movesRemaining,
    moveTargetRooms.length,
    previewState.interactionMode,
  ]);

  React.useEffect(() => {
    if (previewState.interactionMode !== "explore") {
      return;
    }
    if (canStartExploreSelection) {
      return;
    }
    setPreviewState((previousState) =>
      previousState.interactionMode === "explore"
        ? {
            ...previousState,
            pendingRoomPlacementSlotId: null,
            pendingRoomPlacementFailure: null,
            pendingRoomOrientationTurns: 0,
            pendingRoomTileAdjustment: null,
            interactionMode: "default",
            selectedMonsterAttackMonsterId: null,
          }
        : previousState,
    );
  }, [canStartExploreSelection, previewState.interactionMode]);

  const handleExploreAction = React.useCallback(() => {
    setPreviewState((previousState) => {
      if (previousState.interactionMode === "explore") {
        if (
          core.recommendedAction === "explore" &&
          !previousState.pendingRoomPlacementSlotId
        ) {
          return previousState;
        }
        return {
          ...previousState,
          pendingRoomPlacementSlotId: null,
          pendingRoomPlacementFailure: null,
          pendingRoomOrientationTurns: 0,
          pendingRoomTileAdjustment: null,
          interactionMode: "default",
          selectedMonsterAttackMonsterId: null,
        };
      }
      if (!canStartExploreSelection) {
        return previousState;
      }
      return {
        ...previousState,
        pendingRoomPlacementSlotId: null,
        pendingRoomPlacementFailure: null,
        pendingRoomOrientationTurns: 0,
        pendingRoomTileAdjustment: null,
        interactionMode: "explore",
        selectedMonsterAttackMonsterId: null,
      };
    });
  }, [canStartExploreSelection, core.recommendedAction]);

  const openExplorePlacementForSlot = React.useCallback(
    (roomId: string) => {
      const placementPreview = resolveRoomPlacementPreview(core, {
        roomId,
        useHolySymbol: useHolySymbolForExplore,
      });
      if (!placementPreview) {
        const exhaustedSlot =
          explorableRoomSlots.find((room) => room.id === roomId) ?? null;
        setPreviewState((previousState) => ({
          ...previousState,
          pendingExploreDeclarationSlotId: null,
          pendingRoomPlacementSlotId: null,
          pendingRoomPlacementFailure: exhaustedSlot
            ? { roomId, floor: exhaustedSlot.floor }
            : null,
          pendingRoomOrientationTurns: 0,
          pendingRoomTileAdjustment: null,
          interactionMode: "explore",
        }));
        return;
      }
      setPreviewState((previousState) => ({
        ...previousState,
        pendingExploreDeclarationSlotId: null,
        pendingRoomPlacementSlotId: roomId,
        pendingRoomPlacementFailure: null,
        pendingRoomOrientationTurns: placementPreview.defaultOrientationTurns,
        pendingRoomTileAdjustment: null,
        interactionMode: "explore",
      }));
      if (
        isTutorialActive &&
        (tutorialStep?.id === "explore-upper" || tutorialStep?.id === "open-omen-room") &&
        tutorialStep?.requireAction === true &&
        tutorialStep?.allowedCommands?.length === 0
      ) {
        nextStep("auto");
      }
    },
    [
      core,
      explorableRoomSlots,
      isTutorialActive,
      nextStep,
      tutorialStep?.allowedCommands?.length,
      tutorialStep?.id,
      tutorialStep?.requireAction,
      useHolySymbolForExplore,
    ],
  );

  const handlePrepareExploreRoom = React.useCallback(
    (roomId: string) => {
      if (
        hasExploreDeclarationOptions &&
        !mummyPendingReward &&
        !mummyStealResult
      ) {
        setPreviewState((previousState) => ({
          ...previousState,
          pendingExploreDeclarationSlotId: roomId,
          pendingRoomPlacementSlotId: null,
          pendingRoomPlacementFailure: null,
          pendingRoomOrientationTurns: 0,
          pendingRoomTileAdjustment: null,
          interactionMode: "explore",
        }));
        return;
      }
      openExplorePlacementForSlot(roomId);
    },
    [
      hasExploreDeclarationOptions,
      mummyPendingReward,
      mummyStealResult,
      openExplorePlacementForSlot,
    ],
  );

  const handleRotateRoomPlacement = React.useCallback(
    (direction: 1 | -1) => {
      if (
        !pendingRoomPlacementPreview ||
        pendingRoomOrientationOptions.length === 0
      ) {
        return;
      }
      const currentIndex = pendingRoomOrientationOptions.findIndex(
        (option) => option.orientationTurns === selectedRoomOrientationTurns,
      );
      const safeCurrentIndex = currentIndex >= 0 ? currentIndex : 0;
      const nextIndex =
        (safeCurrentIndex + direction + pendingRoomOrientationOptions.length) %
        pendingRoomOrientationOptions.length;
      const nextOrientation =
        pendingRoomOrientationOptions[nextIndex]?.orientationTurns ??
        pendingRoomPlacementPreview.defaultOrientationTurns;
      if (nextOrientation !== selectedRoomOrientationTurns) playSound(MANOR_SFX.rotate);
      setPreviewState((previousState) => ({
        ...previousState,
        pendingRoomOrientationTurns: nextOrientation,
        pendingRoomTileAdjustment: null,
      }));
      if (
        isTutorialActive &&
        tutorialStep?.requireAction === true &&
        tutorialStep?.highlightTarget ===
          "betrayal-room-placement-rotate-right" &&
        tutorialStep?.allowedCommands?.length === 0
      ) {
        nextStep("auto");
      }
    },
    [
      isTutorialActive,
      nextStep,
      pendingRoomOrientationOptions,
      pendingRoomPlacementPreview,
      selectedRoomOrientationTurns,
      tutorialStep?.allowedCommands?.length,
      tutorialStep?.highlightTarget,
      tutorialStep?.id,
      tutorialStep?.requireAction,
    ],
  );

  const handleCancelRoomPlacement = React.useCallback(() => {
    setPreviewState(resolveRoomPlacementCancellationState);
  }, []);

  const handleSelectRoomTileAdjustment = React.useCallback(
    (option: BetrayalRoomTileAdjustmentOption) => {
      setPreviewState((previousState) => ({
        ...previousState,
        pendingRoomTileAdjustment: toRoomTileAdjustmentSelection(option),
      }));
    },
    [],
  );

  const handleConfirmRoomPlacement = React.useCallback(() => {
    const roomTileAdjustment = selectedRoomTileAdjustmentOption
      ? toRoomTileAdjustmentSelection(selectedRoomTileAdjustmentOption)
      : null;
    const payload = resolveBetrayalExploreRoomCommandPayload({
      placementPreview: pendingRoomPlacementPreview,
      selectedOrientation: selectedRoomOrientationOption,
      roomTileAdjustment,
      useHolySymbol: useHolySymbolForExplore,
      useIdol: useIdolForExplore,
      ignoreEventSymbolWithTraitorPower,
    });
    if (!payload) {
      return;
    }
    dispatchCommand(BETRAYAL_COMMANDS.EXPLORE_ROOM, payload);
    setPreviewState((previousState) => ({
      ...previousState,
      useHolySymbolForExplore: false,
      useIdolForExplore: false,
      ignoreEventSymbolWithTraitorPower: false,
      pendingRoomPlacementSlotId: null,
      pendingRoomPlacementFailure: null,
      pendingRoomOrientationTurns: 0,
      pendingRoomTileAdjustment: null,
      interactionMode: "default",
      selectedMonsterAttackMonsterId: null,
    }));
  }, [
    dispatchCommand,
    pendingRoomPlacementPreview,
    selectedRoomOrientationOption,
    selectedRoomTileAdjustmentOption,
    useHolySymbolForExplore,
    useIdolForExplore,
    ignoreEventSymbolWithTraitorPower,
  ]);

  const handleToggleHolySymbolExplore = React.useCallback(() => {
    if (!canDeclareHolySymbolExplore) {
      return;
    }
    setPreviewState((previousState) => ({
      ...previousState,
      pendingRoomPlacementSlotId: null,
      pendingRoomPlacementFailure: null,
      pendingRoomOrientationTurns: 0,
      pendingRoomTileAdjustment: null,
      useHolySymbolForExplore: !previousState.useHolySymbolForExplore,
    }));
  }, [canDeclareHolySymbolExplore]);

  const handleToggleIdolExplore = React.useCallback(() => {
    if (!canDeclareIdolExplore) {
      return;
    }
    setPreviewState((previousState) => ({
      ...previousState,
      pendingRoomPlacementSlotId: null,
      pendingRoomPlacementFailure: null,
      pendingRoomOrientationTurns: 0,
      pendingRoomTileAdjustment: null,
      useIdolForExplore: !previousState.useIdolForExplore,
      ignoreEventSymbolWithTraitorPower: false,
    }));
  }, [canDeclareIdolExplore]);

  const handleToggleTraitorEventSkip = React.useCallback(() => {
    if (!canDeclareTraitorEventSkip) {
      return;
    }
    setPreviewState((previousState) => ({
      ...previousState,
      pendingRoomPlacementSlotId: null,
      pendingRoomPlacementFailure: null,
      pendingRoomOrientationTurns: 0,
      pendingRoomTileAdjustment: null,
      useIdolForExplore: false,
      ignoreEventSymbolWithTraitorPower:
        !previousState.ignoreEventSymbolWithTraitorPower,
    }));
  }, [canDeclareTraitorEventSkip]);

  const handleSelectNormalExploreDeclaration = React.useCallback(() => {
    setPreviewState((previousState) => ({
      ...previousState,
      useHolySymbolForExplore: false,
      useIdolForExplore: false,
      ignoreEventSymbolWithTraitorPower: false,
    }));
  }, []);

  const handleCancelExploreDeclaration = React.useCallback(() => {
    setPreviewState((previousState) => ({
      ...previousState,
      pendingExploreDeclarationSlotId: null,
      useHolySymbolForExplore: false,
      useIdolForExplore: false,
      ignoreEventSymbolWithTraitorPower: false,
      interactionMode: "default",
    }));
  }, []);

  const handleConfirmExploreDeclaration = React.useCallback(() => {
    const slotId = previewState.pendingExploreDeclarationSlotId;
    if (!slotId) {
      return;
    }
    openExplorePlacementForSlot(slotId);
  }, [
    openExplorePlacementForSlot,
    previewState.pendingExploreDeclarationSlotId,
  ]);

  function handleSelectMaskTargetRoom(tokenId: string, roomId: string) {
    setPreviewState((previousState) => {
      const selectedMaskTargetRoomIdsByTokenId = {
        ...previousState.selectedMaskTargetRoomIdsByTokenId,
        [tokenId]: roomId,
      };
      const nextActiveMaskTargetTokenId =
        maskTargetTokens.find(
          (token) =>
            token.id !== tokenId &&
            !selectedMaskTargetRoomIdsByTokenId[token.id],
        )?.id ?? tokenId;
      return {
        ...previousState,
        activeMaskTargetTokenId: nextActiveMaskTargetTokenId,
        selectedMaskTargetRoomIdsByTokenId,
      };
    });
  }

  const handleSelectInventoryTargetRoom = React.useCallback(
    (roomId: string) => {
      setPreviewState((previousState) => ({
        ...previousState,
        selectedInventoryTargetRoomId: roomId,
      }));
    },
    [],
  );

  const handleSelectInventoryReplacementRollTotal = React.useCallback(
    (selectedTotal: number) => {
      setPreviewState((previousState) => ({
        ...previousState,
        selectedInventoryReplacementRollTotal: selectedTotal,
      }));
    },
    [],
  );

  const handleSelectActiveMaskTargetToken = React.useCallback(
    (tokenId: string) => {
      setPreviewState((previousState) => ({
        ...previousState,
        activeMaskTargetTokenId: tokenId,
      }));
    },
    [],
  );

  function handleSelectMonsterTarget(monsterId: string) {
    if (isBloodFromStonePeekabooMode) {
      const selectedSameRoomMonsterId =
        previewState.selectedPeekabooSameRoomMonsterId;
      if (selectedSameRoomMonsterId) {
        const option = bloodFromStonePeekabooOptions.find(
          (candidate) =>
            candidate.sameRoomMonsterId === selectedSameRoomMonsterId &&
            candidate.lineOfSightMonsterId === monsterId,
        );
        if (option) {
          dispatchCommand(BETRAYAL_COMMANDS.PLAY_PEEKABOO, {
            sameRoomMonsterId: option.sameRoomMonsterId,
            lineOfSightMonsterId: option.lineOfSightMonsterId,
          });
          setInventoryPreviewCardId(null);
          setPreviewState((previousState) => ({
            ...previousState,
            selectedPeekabooSameRoomMonsterId: null,
            selectedPeekabooLineOfSightMonsterId: null,
            hauntTargetingActionKind: null,
            interactionMode: "default",
          }));
          return;
        }
      }
      const sameRoomOption = bloodFromStonePeekabooOptions.find(
        (candidate) => candidate.sameRoomMonsterId === monsterId,
      );
      if (sameRoomOption) {
        const lineOfSightRoom = core.rooms.find(
          (room) => room.id === sameRoomOption.lineOfSightRoomId,
        );
        if (lineOfSightRoom) {
          setSelectedRoomMapFloor(lineOfSightRoom.floor);
        }
        setPreviewState((previousState) => ({
          ...previousState,
          selectedPeekabooSameRoomMonsterId: sameRoomOption.sameRoomMonsterId,
          selectedPeekabooLineOfSightMonsterId: null,
          hauntTargetingActionKind: "play-peekaboo",
          interactionMode: "default",
        }));
      }
      return;
    }
    if (
      selectedInventoryUseEffectMode === "moveOthersInRoom" &&
      maskTargetTokens.some(
        (token) => token.kind === "monster" && token.id === monsterId,
      )
    ) {
      handleSelectActiveMaskTargetToken(monsterId);
    }
  }
  const resetEventChoicePreview = React.useCallback(() => {
    setPreviewState((previousState) => ({
      ...previousState,
      selectedEventTrait: null,
      selectedEventCardId: null,
      selectedEventTargetRoomId: null,
      selectedEventDamageTraits: [],
      interactionMode: "default",
      selectedMonsterAttackMonsterId: null,
    }));
  }, []);

  function dispatchResolveEventChoice(
    accept: boolean,
    selection?: BetrayalEventChoiceSelection,
  ) {
    const payload = resolveBetrayalEventChoiceCommandPayload({
      core,
      readModel: pendingEventChoiceReadModel,
      accept,
      currentSelection: {
        trait: selectedEventTrait,
        cardId: selectedEventCardId,
        targetRoomId: selectedEventTargetRoomId,
        damageTraits: selectedEventDamageTraits,
      },
      selection,
    });
    if (!payload) {
      return false;
    }
    dispatchCommand(BETRAYAL_COMMANDS.RESOLVE_EVENT_CHOICE, payload, {
      allowDuringVisualBusy: true,
    });
    resetEventChoicePreview();
    return true;
  }

  function handleSelectEventTrait(trait: BetrayalTraitKey) {
    const isUnresolvedAllTraitCheck =
      pendingEventChoice?.effect.mode === "allTraitChecks" &&
      (!pendingEventChoice.effect.results ||
        pendingEventChoice.effect.results.length <
          pendingEventChoice.effect.traits.length);
    if (isUnresolvedAllTraitCheck) {
      dispatchResolveEventChoice(true, {
        trait,
        cardId: selectedEventCardId,
        targetRoomId: null,
        damageTraits: [],
      });
      return;
    }
    setPreviewState((previousState) => ({
      ...previousState,
      selectedEventTrait: trait,
      selectedEventTargetRoomId: null,
      selectedEventDamageTraits: [],
    }));
  }

  const continuousTraitRoll = resolveContinuousTraitRollChoice(core, viewerPlayerId);
  const renderedEventChoice = pendingEventChoice ?? continuousTraitRoll?.choiceView ?? null;
  const canAdvanceContinuousTraitRoll = Boolean(
    continuousTraitRoll && isCoreRecentRollReadable && !isVisualBusy &&
    !latestDiscoveryContinueButton.disabled &&
    (core.pendingEventRollResolution?.requiresAcknowledgement === false || eventRollConfirmation.canViewerAcknowledge),
  );
  const handleContinuousTraitSelection = useContinuousTraitSelection({
    currentChoiceId: pendingEventChoice?.id ?? null,
    nextChoiceId: continuousTraitRoll?.nextChoiceId ?? null,
    canAdvance: canAdvanceContinuousTraitRoll,
    onAdvance: handleContinueLatestDiscovery,
    onSelect: handleSelectEventTrait,
  });

  function handleSelectEventCard(cardId: string) {
    const nextSelectedCardId = selectedEventCardId === cardId ? null : cardId;
    setPreviewState((previousState) => ({
      ...previousState,
      selectedEventCardId: nextSelectedCardId,
    }));
  }

  function handleSelectEventTargetRoom(roomId: string) {
    if (pendingEventAwaitsMapTargetClick && !pendingEventItemChoice && !pendingEventDamageChoice) {
      dispatchResolveEventChoice(true, { targetRoomId: roomId });
      return;
    }
    setPreviewState((previousState) => ({
      ...previousState,
      selectedEventTargetRoomId: roomId,
    }));
  }

  function applyEventDamageTraitSelection(
    nextSelectedDamageTraits: BetrayalTraitKey[],
  ) {
    setPreviewState((previousState) => ({
      ...previousState,
      selectedEventDamageTraits: nextSelectedDamageTraits,
    }));
  }

  function handleAdjustEventDamageTrait(
    trait: BetrayalTraitKey,
    delta: -1 | 1,
  ) {
    if (!pendingEventDamageChoice) {
      return;
    }
    const nextSelectedDamageTraits = adjustSelectedDamageTrait({
      selectedTraits: selectedEventDamageTraits,
      trait,
      delta,
      allowedTraits: pendingEventDamageChoice.allowedTraits,
      amount: pendingEventDamageChoice.amount,
      explorer: core.currentExplorer,
      phase: core.phase,
    });
    applyEventDamageTraitSelection(nextSelectedDamageTraits);
  }

  function canIncrementEventDamageTrait(trait: BetrayalTraitKey): boolean {
    if (!pendingEventDamageChoice) {
      return false;
    }
    const selected = pruneSelectedDamageTraits(
      selectedEventDamageTraits,
      pendingEventDamageChoice.allowedTraits,
      pendingEventDamageChoice.amount,
      core.currentExplorer,
      core.phase,
    );
    const currentCount = countSelectedDamageTrait(selected, trait);
    const maxTraitCount = Math.min(
      pendingEventDamageChoice.amount,
      resolveTraitDamageAssignableSteps(
        core.currentExplorer,
        trait,
        core.phase,
      ),
    );
    return (
      pendingEventDamageChoice.allowedTraits.includes(trait) &&
      currentCount < maxTraitCount &&
      selected.length < pendingEventDamageChoice.amount
    );
  }

  function handleToggleDamageAllocationBrooch() {
    const nextDamageAllocationSelection =
      resolveBetrayalDamageAllocationBroochToggle(
        pendingDamageAllocationReadModel,
        selectedDamageAllocationTraits,
      );
    if (!nextDamageAllocationSelection) {
      return;
    }
    setPreviewState((previousState) => ({
      ...previousState,
      ...nextDamageAllocationSelection,
    }));
  }

  function handleAdjustDamageAllocationTrait(
    trait: BetrayalTraitKey,
    delta: -1 | 1,
  ) {
    const nextSelectedDamageTraits =
      resolveBetrayalDamageAllocationTraitAdjustment({
        readModel: pendingDamageAllocationReadModel,
        selectedDamageAllocationTraits,
        trait,
        delta,
      });
    if (!nextSelectedDamageTraits) {
      return;
    }
    setPreviewState((previousState) => ({
      ...previousState,
      selectedDamageAllocationTraits: nextSelectedDamageTraits,
    }));
  }

  function canIncrementDamageAllocationTrait(trait: BetrayalTraitKey): boolean {
    return canIncrementBetrayalDamageAllocationTrait({
      readModel: pendingDamageAllocationReadModel,
      selectedDamageAllocationTraits,
      trait,
    });
  }

  function handleResolveDamageAllocation() {
    if (isVisualBusy || !isPendingDamageAllocationForViewer) return;
    const payload = resolveBetrayalDamageAllocationCommandPayload(
      pendingDamageAllocationReadModel,
    );
    if (!payload) {
      return;
    }
    dispatchCommand(BETRAYAL_COMMANDS.RESOLVE_DAMAGE_ALLOCATION, payload);
    setPreviewState((previousState) => ({
      ...previousState,
      selectedDamageAllocationTraits: [],
      useBroochForDamageAllocation: false,
      interactionMode: "default",
      selectedMonsterAttackMonsterId: null,
    }));
  }

  const handleResolveEventChoice = (accept: boolean) => {
    dispatchResolveEventChoice(accept);
  };

  const handleSelectAttackWeapon = React.useCallback(
    (cardId: string | null) => {
      setPreviewState((previousState) => {
        const nextSelectedAttackWeaponCardId =
          previousState.selectedAttackWeaponCardId === cardId ? null : cardId;
        selectedAttackWeaponCardIdRef.current = nextSelectedAttackWeaponCardId;
        return {
          ...previousState,
          selectedAttackWeaponCardId: nextSelectedAttackWeaponCardId,
        };
      });
    },
    [],
  );

  const handleSelectDustHauntTrait = React.useCallback(
    (
      actionId: string,
      trait: BetrayalTraitKey,
    ) => {
      if (actionId !== "search-for-cure" && actionId !== "cure-the-dust") {
        return;
      }
      setPreviewState((previousState) => ({
        ...previousState,
        selectedDustSearchTrait:
          actionId === "search-for-cure"
            ? trait
            : previousState.selectedDustSearchTrait,
        selectedDustCureTrait:
          actionId === "cure-the-dust"
            ? trait
            : previousState.selectedDustCureTrait,
      }));
    },
    [],
  );

  const handleUseAction = () => {
    if (isVisualBusy) {
      return;
    }
    const cardId = selectedInventoryCard?.id;
    if (
      !cardId &&
      core.phase === "haunt" &&
      hauntActionContext?.actionKind === "use"
    ) {
      const dispatchHauntAction = () =>
        dispatch(
          hauntActionContext.commandType,
          hauntActionContext.commandType === BETRAYAL_COMMANDS.LEARN_ABOUT_JACK && effectiveJackKnowledgeTarget
            ? { ...hauntActionContext.payload, targetPlayerId: effectiveJackKnowledgeTarget.playerId }
            : hauntActionContext.commandType === BETRAYAL_COMMANDS.STUDY_EXORCISM && effectiveJackCircleSource
              ? { ...hauntActionContext.payload, circleFromIndex: effectiveJackCircleSource.value === "new" ? undefined : Number(effectiveJackCircleSource.value) }
              : (hauntActionContext.payload ?? {}),
        );
      const visualPlan = resolveBetrayalHauntUseVisualPlan(
        core,
        hauntActionContext,
      );
      const visualStarted = visualPlan
        ? startGirlTransferVisual({
            ...visualPlan,
            onComplete: dispatchHauntAction,
          })
        : false;
      if (!visualStarted) {
        dispatchHauntAction();
      }
      setInventoryPreviewCardId(null);
      setPreviewState((previousState) => ({
        ...previousState,
        interactionMode: "default",
        selectedMonsterAttackMonsterId: null,
        selectedDustSearchTrait: null,
        selectedDustCureTrait: null,
      }));
      return;
    }
    if (!cardId) {
      return;
    }
    if (cardId && selectedCardCanUseRecentRollRerollItem) {
      setInventoryPreviewCardId(null);
      return;
    }
    const payload = resolveBetrayalUsePossessionCommandPayload({
      cardId,
      selectedInventoryTargetPlayerId,
      selectedInventoryTargetRoomId,
      selectedInventoryUseEffectMode,
      selectedMaskTargetRoomIdsByTokenId,
      selectedInventoryReplacementRollTotal,
    });
    applyOptimisticPreviewAfterCommand(
      BETRAYAL_COMMANDS.USE_POSSESSION,
      payload,
      {
        lastUsedInventoryCardId: cardId,
      },
    );
    dispatchCommand(BETRAYAL_COMMANDS.USE_POSSESSION, payload);
    setInventoryPreviewCardId(null);
  };

  const handleTradeAction = () => {
    if (hasPendingPlayerAgreement) {
      return;
    }
    if (shouldStartDustSicknessExchange) {
      setPreviewState((previousState) => ({
        ...previousState,
        selectedTradeTargetPlayerId: null,
        selectedTradeGiveCardIds: [],
        tradeSelectionTouched: false,
        interactionMode:
          previousState.interactionMode === "sicknessExchange"
            ? "default"
            : "sicknessExchange",
        hauntTargetingActionKind:
          previousState.interactionMode === "sicknessExchange"
            ? null
            : "sickness-exchange",
      }));
      return;
    }
    const tradeActionCommand = resolveBetrayalTradeActionCommand({
      selectedCorpseLootTargetPlayerId:
        selectedCorpseLootTarget?.playerId ?? null,
      selectedCorpseLootCardId,
      tradeSelectionReady,
      useDogTrade,
      selectedDogTradeCardIds,
      selectedTradeGiveCardIds,
      selectedTradeReturnCardIds,
      selectedTradeTargetPlayerId,
    });
    if (!tradeActionCommand && !selectedTradeTarget && !selectedCorpseLootTarget && corpseLootTargets.length) {
      setPreviewState(previous => ({
        ...previous, interactionMode: "default", tradeSelectionTouched: true,
        selectedTradeTargetPlayerId: corpseLootTargets[0].playerId,
        selectedCorpseLootCardId: null,
        selectedTradeGiveCardIds: [], selectedTradeReturnCardIds: [], selectedDogTradeCardIds: [],
      }));
      return;
    }
    if (selectedCorpseLootTarget && !tradeActionCommand) {
      setPreviewState((previousState) => ({
        ...previousState,
        tradeSelectionTouched: true,
      }));
      return;
    }
    if (!tradeActionCommand) {
      setPreviewState((previousState) => ({
        ...previousState,
        interactionMode: "default",
        tradeSelectionTouched: true,
      }));
      return;
    }
    if (tradeActionCommand.kind === "lootCorpse") {
      dispatchCommand(
        tradeActionCommand.commandType,
        tradeActionCommand.payload,
      );
      setInventoryPreviewCardId(null);
      setPreviewState((previousState) => ({
        ...previousState,
        selectedCorpseLootCardId: null,
        selectedTradeTargetPlayerId: null,
        selectedTradeGiveCardIds: [],
        selectedTradeReturnCardIds: [],
        interactionMode: "default",
      }));
      return;
    }
    dispatchCommand(tradeActionCommand.commandType, tradeActionCommand.payload);
    setInventoryPreviewCardId(null);
    setPreviewState((previousState) => ({
      ...previousState,
      selectedInventoryCardId: null,
      selectedTradeTargetPlayerId: null,
      selectedTradeGiveCardIds: [],
      selectedDogTradeCardIds: [],
      selectedTradeReturnCardIds: [],
      tradeSelectionTouched: false,
      interactionMode: "default",
    }));
  };

  const handleResolveTradeAgreement = React.useCallback(
    (accept: boolean) => {
      dispatchCommand(BETRAYAL_COMMANDS.RESOLVE_TRADE_AGREEMENT, { accept });
      setInventoryPreviewCardId(null);
      setPreviewState((previousState) => ({
        ...previousState,
        selectedInventoryCardId: null,
        selectedTradeTargetPlayerId: null,
        selectedTradeGiveCardIds: [],
        selectedDogTradeCardIds: [],
        selectedTradeReturnCardIds: [],
        tradeSelectionTouched: false,
        interactionMode: "default",
        hauntTargetingActionKind: null,
      }));
    },
    [dispatchCommand],
  );

  const handleResolveSicknessExchange = React.useCallback(
    (accept: boolean) => {
      dispatchCommand(BETRAYAL_COMMANDS.RESOLVE_SICKNESS_EXCHANGE, { accept });
      setInventoryPreviewCardId(null);
      setPreviewState((previousState) => ({
        ...previousState,
        selectedTradeTargetPlayerId: null,
        selectedTradeGiveCardIds: [],
        tradeSelectionTouched: false,
        interactionMode: "default",
        hauntTargetingActionKind: null,
      }));
    },
    [dispatchCommand],
  );

  const handleResolveHelpingHandsAttackReward = React.useCallback(
    (choice: "damage" | "steal", cardId?: string) => {
      dispatchCommand(BETRAYAL_COMMANDS.RESOLVE_HELPING_HANDS_ATTACK_REWARD, {
        choice,
        ...(cardId ? { cardId } : {}),
      });
      setInventoryPreviewCardId(null);
      setPreviewState((previousState) => ({
        ...previousState,
        selectedTradeTargetPlayerId: null,
        selectedTradeGiveCardIds: [],
        tradeSelectionTouched: false,
        interactionMode: "default",
        hauntTargetingActionKind: null,
      }));
    },
    [dispatchCommand],
  );

  const handleResolveMummyAttackReward = React.useCallback(
    (choice: "damage" | "steal", cardId?: string) => {
      dispatchCommand(BETRAYAL_COMMANDS.RESOLVE_MUMMY_ATTACK_REWARD, {
        choice,
        ...(cardId ? { cardId } : {}),
      });
      setInventoryPreviewCardId(null);
      setPreviewState((previousState) => ({
        ...previousState,
        selectedTradeTargetPlayerId: null,
        selectedTradeGiveCardIds: [],
        tradeSelectionTouched: false,
        interactionMode: "default",
        hauntTargetingActionKind: null,
      }));
    },
    [dispatchCommand],
  );

  const handleHelpingHandsTrollHandAttack = React.useCallback(
    (
      option: BetrayalHelpingHandsTrollHandAttackOption,
      targetPlayerId: string,
    ) => {
      dispatchCommand(
        BETRAYAL_COMMANDS.HELPING_HANDS_TROLL_HAND_ATTACK,
        resolveHelpingHandsTrollHandAttackCommandPayload(option, targetPlayerId),
      );
      setPreviewState((previousState) => ({
        ...previousState,
        selectedTradeTargetPlayerId: null,
        tradeSelectionTouched: false,
        interactionMode: "default",
        selectedMonsterAttackMonsterId: null,
        hauntTargetingActionKind: null,
      }));
    },
    [dispatchCommand],
  );

  const hasPendingMapDecision = Boolean(
    core.pendingEventChoice ||
      pendingDamageAllocation ||
      hasPendingPlayerAgreement ||
      shouldShowLatestDiscovery ||
      shouldShowHauntRevealCue,
  );
  const mapMonsterSelectionEligibility =
    resolveMapObjectMonsterSelectionEligibility({
      interactionMode: previewState.interactionMode,
      isViewerTurn: core.currentPlayer === viewerPlayerId,
      visualBusy: isVisualBusy,
      hasPendingDecision: hasPendingMapDecision,
      isHelpingHandsMonsterTurnController,
    });

  const handleHelpingHandsTrollHandMoveAction = React.useCallback(() => {
    setInventoryPreviewCardId(null);
    setPreviewState((previousState) => {
      if (previousState.interactionMode === "helpingHandsTrollMove") {
        return {
          ...previousState,
          interactionMode: "default",
          selectedHelpingHandsTrollHandMoveMonsterId: null,
          selectedMonsterAttackMonsterId: null,
        };
      }
      const selectedMonsterId = helpingHandsTrollHandMoveEntries.some(
        (entry) =>
          entry.monster.id ===
          previousState.selectedHelpingHandsTrollHandMoveMonsterId,
      )
        ? previousState.selectedHelpingHandsTrollHandMoveMonsterId
        : (helpingHandsTrollHandMoveEntries[0]?.monster.id ?? null);
      if (!selectedMonsterId) {
        return previousState;
      }
      return {
        ...previousState,
        interactionMode: "helpingHandsTrollMove",
        selectedHelpingHandsTrollHandMoveMonsterId: selectedMonsterId,
        selectedMonsterAttackMonsterId: null,
        hauntTargetingActionKind: null,
      };
    });
  }, [helpingHandsTrollHandMoveEntries]);

  const handleSelectHelpingHandsTrollHandMoveMonster = React.useCallback(
    (monsterId: string) => {
      if (
        !mapMonsterSelectionEligibility.canSelectHelpingHandsMonsterMoveMonster ||
        !helpingHandsMovableTrollHandIds.has(monsterId)
      ) {
        return;
      }
      setInventoryPreviewCardId(null);
      setPreviewState((previousState) => {
        if (
          previousState.interactionMode === "helpingHandsTrollMove" &&
          previousState.selectedHelpingHandsTrollHandMoveMonsterId === monsterId
        ) {
          return {
            ...previousState,
            interactionMode: "default",
            selectedHelpingHandsTrollHandMoveMonsterId: null,
            selectedMonsterAttackMonsterId: null,
          };
        }
        return {
          ...previousState,
          interactionMode: "helpingHandsTrollMove",
          selectedHelpingHandsTrollHandMoveMonsterId: monsterId,
          selectedMonsterAttackMonsterId: null,
          hauntTargetingActionKind: null,
        };
      });
    },
    [
      helpingHandsMovableTrollHandIds,
      mapMonsterSelectionEligibility.canSelectHelpingHandsMonsterMoveMonster,
    ],
  );

  function handleHelpingHandsTrollHandMoveToRoom(roomId: string) {
    if (!selectedHelpingHandsTrollHandMoveMonsterId || isVisualBusy) {
      return;
    }
    const monsterId = selectedHelpingHandsTrollHandMoveMonsterId;
    const move = () =>
      dispatch(BETRAYAL_COMMANDS.MOVE_HELPING_HANDS_TROLL_HAND, {
        monsterId,
        roomId,
      });
    move();
    setInventoryPreviewCardId(null);
    setPreviewState((previousState) => ({
      ...previousState,
      interactionMode: "default",
      selectedHelpingHandsTrollHandMoveMonsterId: null,
      selectedMonsterAttackMonsterId: null,
      selectedTradeTargetPlayerId: null,
      selectedTradeGiveCardIds: [],
      tradeSelectionTouched: false,
      hauntTargetingActionKind: null,
    }));
  }

  const handleResolveMonsterTurnStart = React.useCallback(() => {
    if (!monsterTurnStartActionSlot?.monsterId) {
      return;
    }
    dispatchCommand(BETRAYAL_COMMANDS.RESOLVE_MONSTER_TURN_START, {
      monsterId: monsterTurnStartActionSlot.monsterId,
    });
    setInventoryPreviewCardId(null);
    setPreviewState((previousState) => ({
      ...previousState,
      interactionMode:
        previousState.interactionMode === "monsterMove"
          ? "default"
          : previousState.interactionMode,
      selectedMonsterMoveMonsterId: null,
      selectedMonsterAttackMonsterId: null,
      hauntTargetingActionKind: null,
    }));
  }, [dispatchCommand, monsterTurnStartActionSlot?.monsterId]);

  const handleRollMonsterMovementGroup = React.useCallback(() => {
    if (!monsterMovementRollActionSlot?.groupId) {
      return;
    }
    dispatchCommand(BETRAYAL_COMMANDS.ROLL_MONSTER_MOVEMENT_GROUP, {
      groupId: monsterMovementRollActionSlot.groupId,
    });
    setInventoryPreviewCardId(null);
    setPreviewState((previousState) => ({
      ...previousState,
      interactionMode:
        previousState.interactionMode === "monsterMove"
          ? "default"
          : previousState.interactionMode,
      selectedMonsterMoveMonsterId: null,
      selectedMonsterAttackMonsterId: null,
      hauntTargetingActionKind: null,
    }));
  }, [dispatchCommand, monsterMovementRollActionSlot?.groupId]);

  const handleMonsterMoveAction = React.useCallback(() => {
    setInventoryPreviewCardId(null);
    const selectedMonsterId = monsterMoveSlots.some(
      (slot) => slot.monsterId === previewState.selectedMonsterMoveMonsterId,
    )
      ? previewState.selectedMonsterMoveMonsterId
      : (monsterMoveSlots[0]?.monsterId ?? null);
    setPreviewState((previousState) => {
      if (previousState.interactionMode === "monsterMove") {
        return {
          ...previousState,
          interactionMode: "default",
          selectedMonsterMoveMonsterId: null,
          selectedMonsterAttackMonsterId: null,
        };
      }
      const selectedMonsterId = monsterMoveSlots.some(
        (slot) => slot.monsterId === previousState.selectedMonsterMoveMonsterId,
      )
        ? previousState.selectedMonsterMoveMonsterId
        : (monsterMoveSlots[0]?.monsterId ?? null);
      if (!selectedMonsterId) {
        return previousState;
      }
      return {
        ...previousState,
        interactionMode: "monsterMove",
        selectedMonsterMoveMonsterId: selectedMonsterId,
        selectedMonsterAttackMonsterId: null,
        hauntTargetingActionKind: null,
      };
    });
    if (previewState.interactionMode !== "monsterMove" && selectedMonsterId) {
      focusMonsterRoom(selectedMonsterId);
    }
  }, [
    focusMonsterRoom,
    monsterMoveSlots,
    previewState.interactionMode,
    previewState.selectedMonsterMoveMonsterId,
  ]);

  const handleSelectMonsterMoveMonster = React.useCallback(
    (monsterId: string) => {
      if (
        !mapMonsterSelectionEligibility.canSelectMonsterMoveMonster ||
        !monsterMovableIds.has(monsterId)
      ) {
        return;
      }
      const isCancellingCurrentSelection =
        previewState.interactionMode === "monsterMove" &&
        previewState.selectedMonsterMoveMonsterId === monsterId;
      setInventoryPreviewCardId(null);
      setPreviewState((previousState) => {
        if (
          previousState.interactionMode === "monsterMove" &&
          previousState.selectedMonsterMoveMonsterId === monsterId
        ) {
          return {
            ...previousState,
            interactionMode: "default",
            selectedMonsterMoveMonsterId: null,
            selectedMonsterAttackMonsterId: null,
          };
        }
        return {
          ...previousState,
          interactionMode: "monsterMove",
          selectedMonsterMoveMonsterId: monsterId,
          selectedMonsterAttackMonsterId: null,
          hauntTargetingActionKind: null,
        };
      });
      if (!isCancellingCurrentSelection) {
        focusMonsterRoom(monsterId);
      }
    },
    [
      focusMonsterRoom,
      mapMonsterSelectionEligibility.canSelectMonsterMoveMonster,
      monsterMovableIds,
      previewState.interactionMode,
      previewState.selectedMonsterMoveMonsterId,
    ],
  );

  function handleMoveMonsterToRoom(roomId: string) {
    if (!selectedMonsterMoveMonsterId || isVisualBusy) {
      return;
    }
    const monsterId = selectedMonsterMoveMonsterId;
    const move = () =>
      dispatch(BETRAYAL_COMMANDS.MOVE_MONSTER_TO_ROOM, {
        monsterId,
        roomId,
      });
    move();
    setInventoryPreviewCardId(null);
    setPreviewState((previousState) => ({
      ...previousState,
      interactionMode: "monsterMove",
      selectedMonsterMoveMonsterId,
      selectedMonsterAttackMonsterId: null,
      selectedTradeTargetPlayerId: null,
      selectedTradeGiveCardIds: [],
      tradeSelectionTouched: false,
      hauntTargetingActionKind: null,
    }));
  }

  const handleMonsterAttackAction = React.useCallback(() => {
    setInventoryPreviewCardId(null);
    setPreviewState((previousState) => {
      if (previousState.interactionMode === "monsterAttack") {
        return {
          ...previousState,
          interactionMode: "default",
          selectedMonsterAttackMonsterId: null,
          selectedTradeTargetPlayerId: null,
          tradeSelectionTouched: false,
          hauntTargetingActionKind: null,
        };
      }
      if (monsterAttackSlots.length === 0) {
        return previousState;
      }
      return {
        ...previousState,
        interactionMode: "monsterAttack",
        selectedMonsterAttackMonsterId: null,
        selectedTradeTargetPlayerId: null,
        tradeSelectionTouched: false,
        hauntTargetingActionKind: null,
      };
    });
  }, [monsterAttackSlots]);

  const handleSelectMonsterAttackMonster = React.useCallback(
    (monsterId: string) => {
      setInventoryPreviewCardId(null);
      setPreviewState((previousState) => ({
        ...previousState,
        interactionMode: "monsterAttack",
        selectedMonsterAttackMonsterId: monsterId,
        selectedTradeTargetPlayerId: null,
        tradeSelectionTouched: false,
        hauntTargetingActionKind: null,
      }));
    },
    [],
  );

  const handleEndHelpingHandsMonsterTurn = React.useCallback(() => {
    dispatchCommand(BETRAYAL_COMMANDS.END_HELPING_HANDS_MONSTER_TURN, {});
    setInventoryPreviewCardId(null);
    setPreviewState((previousState) => ({
      ...previousState,
      selectedTradeTargetPlayerId: null,
      selectedTradeGiveCardIds: [],
      selectedTradeReturnCardIds: [],
      tradeSelectionTouched: false,
      interactionMode: "default",
      selectedHelpingHandsTrollHandMoveMonsterId: null,
      selectedMonsterMoveMonsterId: null,
      selectedMonsterAttackMonsterId: null,
      hauntTargetingActionKind: null,
    }));
  }, [dispatchCommand]);

  const handleEndBloodFromStoneMonsterTurn = React.useCallback(() => {
    dispatchCommand(BETRAYAL_COMMANDS.END_BLOOD_FROM_STONE_MONSTER_TURN, {});
    setInventoryPreviewCardId(null);
    setPreviewState((previousState) => ({
      ...previousState,
      selectedTradeTargetPlayerId: null,
      selectedTradeGiveCardIds: [],
      selectedTradeReturnCardIds: [],
      tradeSelectionTouched: false,
      interactionMode: "default",
      selectedHelpingHandsTrollHandMoveMonsterId: null,
      selectedMonsterMoveMonsterId: null,
      selectedMonsterAttackMonsterId: null,
      hauntTargetingActionKind: null,
      selectedBloodFromStoneStoneCherubRoomIds: [],
    }));
  }, [dispatchCommand]);
  const handleBloodFromStoneSetupPlacementAction = React.useCallback(() => {
    setInventoryPreviewCardId(null);
    const firstCandidateRoom = bloodFromStoneSetupCandidateRooms[0] ?? null;
    if (firstCandidateRoom) {
      setSelectedRoomMapFloor(firstCandidateRoom.floor);
    }
    setPreviewState((previousState) => {
      if (previousState.interactionMode === "bloodFromStoneSetupPlacement") {
        return {
          ...previousState,
          interactionMode: "default",
          selectedBloodFromStoneStoneCherubRoomIds: [],
        };
      }
      if (bloodFromStoneSetupPlacementPlan.pendingPlayerChoiceCount <= 0) {
        return previousState;
      }
      return {
        ...previousState,
        interactionMode: "bloodFromStoneSetupPlacement",
        selectedBloodFromStoneStoneCherubRoomIds: [],
        selectedHelpingHandsTrollHandMoveMonsterId: null,
        selectedMonsterMoveMonsterId: null,
        selectedMonsterAttackMonsterId: null,
        selectedTradeTargetPlayerId: null,
        tradeSelectionTouched: false,
        hauntTargetingActionKind: null,
      };
    });
  }, [
    bloodFromStoneSetupCandidateRooms,
    bloodFromStoneSetupPlacementPlan.pendingPlayerChoiceCount,
  ]);

  const handleSelectBloodFromStoneSetupPlacementRoom = React.useCallback(
    (roomId: string) => {
      if (
        bloodFromStoneSetupPlacementPlan.pendingPlayerChoiceCount <= 0 ||
        !bloodFromStoneSetupCandidateRoomIds.has(roomId)
      ) {
        return;
      }
      setInventoryPreviewCardId(null);
      setPreviewState((previousState) => {
        const selectedRoomIds =
          previousState.selectedBloodFromStoneStoneCherubRoomIds
            .filter((candidateRoomId) =>
              bloodFromStoneSetupCandidateRoomIds.has(candidateRoomId),
            )
            .slice(
              0,
              bloodFromStoneSetupPlacementPlan.pendingPlayerChoiceCount,
            );
        if (
          selectedRoomIds.length >=
          bloodFromStoneSetupPlacementPlan.pendingPlayerChoiceCount
        ) {
          return {
            ...previousState,
            interactionMode: "bloodFromStoneSetupPlacement",
            selectedBloodFromStoneStoneCherubRoomIds: selectedRoomIds,
          };
        }
        return {
          ...previousState,
          interactionMode: "bloodFromStoneSetupPlacement",
          selectedBloodFromStoneStoneCherubRoomIds: [
            ...selectedRoomIds,
            roomId,
          ],
          selectedHelpingHandsTrollHandMoveMonsterId: null,
          selectedMonsterMoveMonsterId: null,
          selectedMonsterAttackMonsterId: null,
          hauntTargetingActionKind: null,
        };
      });
    },
    [
      bloodFromStoneSetupCandidateRoomIds,
      bloodFromStoneSetupPlacementPlan.pendingPlayerChoiceCount,
    ],
  );

  const handleConfirmBloodFromStoneSetupPlacement = React.useCallback(() => {
    if (
      selectedBloodFromStoneStoneCherubRoomIds.length !==
        bloodFromStoneSetupPlacementPlan.pendingPlayerChoiceCount ||
      bloodFromStoneSetupPlacementPlan.pendingPlayerChoiceCount <= 0
    ) {
      return;
    }
    dispatchCommand(
      BETRAYAL_COMMANDS.PLACE_BLOOD_FROM_STONE_EXTRA_STONE_CHERUBS,
      {
        roomIds: selectedBloodFromStoneStoneCherubRoomIds,
      },
    );
    setInventoryPreviewCardId(null);
    setPreviewState((previousState) => ({
      ...previousState,
      interactionMode: "default",
      selectedBloodFromStoneStoneCherubRoomIds: [],
      selectedHelpingHandsTrollHandMoveMonsterId: null,
      selectedMonsterMoveMonsterId: null,
      selectedMonsterAttackMonsterId: null,
      hauntTargetingActionKind: null,
    }));
  }, [
    bloodFromStoneSetupPlacementPlan.pendingPlayerChoiceCount,
    dispatchCommand,
    selectedBloodFromStoneStoneCherubRoomIds,
  ]);

  const clearCardChoice = React.useCallback(() => {
    setInventoryPreviewCardId(null);
    selectedAttackWeaponCardIdRef.current = null;
    setPreviewState(previous => ({
      ...previous, selectedInventoryCardId: null, selectedAttackWeaponCardId: null,
      selectedInventoryTargetPlayerId: null, selectedInventoryTargetRoomId: null,
      selectedInventoryReplacementRollTotal: null, selectedMaskTargetRoomIdsByTokenId: {},
      activeMaskTargetTokenId: null, selectedTradeTargetPlayerId: null, selectedTradeGiveCardIds: [],
      selectedTradeReturnCardIds: [], selectedDogTradeCardIds: [], tradeSelectionTouched: false,
      selectedCorpseLootTargetPlayerId: null, interactionMode: "default",
    }));
  }, []);

  const handleCancelHauntTargeting = React.useCallback(() => {
    selectedAttackWeaponCardIdRef.current = null;
    setInventoryPreviewCardId(null);
    setPreviewState((previousState) => ({
      ...previousState,
      selectedAttackWeaponCardId: null,
      selectedTradeTargetPlayerId: null,
      selectedTradeGiveCardIds: [],
      tradeSelectionTouched: false,
      interactionMode:
        previousState.interactionMode === "sicknessExchange" ||
        previousState.interactionMode === "monsterAttack" ||
        previousState.interactionMode === "bloodFromStoneSetupPlacement"
          ? "default"
          : previousState.interactionMode,
      selectedMonsterAttackMonsterId: null,
      selectedBloodFromStoneStoneCherubRoomIds: [],
      hauntTargetingActionKind: null,
    }));
  }, []);

  const handleToggleDogTradeCard = React.useCallback((cardId: string) => {
    setPreviewState((previousState) => {
      const selected = new Set(previousState.selectedDogTradeCardIds);
      if (selected.has(cardId)) {
        selected.delete(cardId);
      } else {
        selected.add(cardId);
      }
      return {
        ...previousState,
        interactionMode: "default",
        selectedDogTradeCardIds: Array.from(selected),
        tradeSelectionTouched: true,
      };
    });
  }, []);

  const handleToggleTradeGiveCard = React.useCallback((cardId: string) => {
    setPreviewState((previousState) => {
      const selected = new Set(previousState.selectedTradeGiveCardIds);
      if (selected.has(cardId)) {
        selected.delete(cardId);
      } else {
        selected.add(cardId);
      }
      const selectedTradeGiveCardIds = Array.from(selected);
      return {
        ...previousState,
        interactionMode: "default",
        selectedInventoryCardId: null,
        selectedTradeGiveCardIds,
        selectedInventoryTargetPlayerId: null,
        selectedInventoryTargetRoomId: null,
        selectedInventoryReplacementRollTotal: null,
        selectedMaskTargetRoomIdsByTokenId: {},
        activeMaskTargetTokenId: null,
        tradeSelectionTouched: true,
      };
    });
  }, []);

  const handleToggleTradeReturnCard = React.useCallback((cardId: string) => {
    setPreviewState((previousState) => {
      const selected = new Set(previousState.selectedTradeReturnCardIds);
      if (selected.has(cardId)) {
        selected.delete(cardId);
      } else {
        selected.add(cardId);
      }
      return {
        ...previousState,
        interactionMode: "default",
        selectedTradeReturnCardIds: Array.from(selected),
        tradeSelectionTouched: true,
      };
    });
  }, []);

  const resolveInventoryCardSurfaceTradeStatus = React.useCallback(
    (cardId: string): BetrayalTradeCardStatus | null => {
      if (
        isInventoryDisplayReadOnly ||
        isDustSicknessExchangeMode ||
        !isTradeDraftActive ||
        pendingTradeAgreement
      ) {
        return null;
      }
      return resolveBetrayalTradeCardStatus(core, cardId, {
        ownerPlayerId: core.currentExplorer.playerId,
        ownerRole: "requester",
      });
    },
    [
      core,
      isDustSicknessExchangeMode,
      isInventoryDisplayReadOnly,
      isTradeDraftActive,
      pendingTradeAgreement,
    ],
  );

  const resolveInventoryCardSurfaceSelected = React.useCallback(
    (cardId: string): boolean => {
      if (isInventoryDisplayReadOnly) {
        return false;
      }
      if (
        isTradeDraftActive &&
        !isDustSicknessExchangeMode &&
        selectedTradeGiveCardIds.includes(cardId)
      ) {
        return true;
      }
      return cardId === selectedInventoryCard?.id;
    },
    [
      isDustSicknessExchangeMode,
      isInventoryDisplayReadOnly,
      isTradeDraftActive,
      selectedInventoryCard?.id,
      selectedTradeGiveCardIds,
    ],
  );

  const handleInventoryCardSurfacePrimarySelect = React.useCallback(
    (cardId: string) => {
      if (isTradeDraftActive && !isDustSicknessExchangeMode) {
        handleToggleTradeGiveCard(cardId);
        return;
      }
      const clickedCard =
        actionInventoryCards.find((card) => card.id === cardId) ?? null;
      const matchedWeapon =
        hauntActionContext?.actionKind?.startsWith("attack-")
          ? attackWeaponCardStatuses.find((status) => status.card.id === cardId)
          : null;
      if (
        matchedWeapon &&
        matchedWeapon.canUse &&
        clickedCard &&
        !resolveUseEffect(clickedCard)
      ) {
        handleSelectAttackWeapon(cardId);
        return;
      }
      setPreviewState((previousState) => ({
        ...previousState,
        selectedInventoryCardId:
          previousState.selectedInventoryCardId === cardId ? null : cardId,
        selectedInventoryTargetPlayerId: null,
        selectedInventoryTargetRoomId: null,
        selectedInventoryReplacementRollTotal: null,
        selectedMaskTargetRoomIdsByTokenId: {},
        activeMaskTargetTokenId: null,
        selectedTradeGiveCardIds: [],
        selectedDogTradeCardIds: [],
        selectedTradeReturnCardIds: [],
        tradeSelectionTouched: false,
      }));
    },
    [
      actionInventoryCards,
      attackWeaponCardStatuses,
      handleSelectAttackWeapon,
      handleToggleTradeGiveCard,
      hauntActionContext?.actionKind,
      isDustSicknessExchangeMode,
      isTradeDraftActive,
    ],
  );

  const handleInventoryCardSurfaceEventRollBookUse = React.useCallback(
    (cardId: string) => {
      dispatchCommand(BETRAYAL_COMMANDS.USE_POSSESSION, {
        cardId,
      });
      setInventoryPreviewCardId(null);
      setPreviewState((previousState) => ({
        ...previousState,
        selectedInventoryCardId: null,
        selectedRollModifierDieIndex: null,
      }));
    },
    [dispatchCommand],
  );

  const handleAttackAction = React.useCallback(
    (
      target: "traitor" | "hero" | "jack-spirit",
      targetPlayerId?: string | null,
      targetMonsterId?: string | null,
    ) => {
      const attackWeaponCardId = selectedAttackWeaponCardIdRef.current;
      dispatchCommand(BETRAYAL_COMMANDS.HAUNT_ATTACK, {
        target,
        ...(targetPlayerId ? { targetPlayerId } : {}),
        ...(targetMonsterId ? { targetMonsterId } : {}),
        ...(attackWeaponCardId ? { weaponCardId: attackWeaponCardId } : {}),
      });
      selectedAttackWeaponCardIdRef.current = null;
      setInventoryPreviewCardId(null);
      setPreviewState((previousState) => ({
        ...previousState,
        selectedAttackWeaponCardId: null,
        interactionMode: "default",
        hauntTargetingActionKind: null,
      }));
    },
    [dispatchCommand],
  );

  const handleDynamiteRoomAttack = React.useCallback(
    (targetRoomId: string) => {
      const attackWeaponCardId = selectedAttackWeaponCardIdRef.current;
      if (!attackWeaponCardId) {
        return;
      }
      dispatchCommand(BETRAYAL_COMMANDS.HAUNT_ATTACK, {
        target: "dynamite-room",
        weaponCardId: attackWeaponCardId,
        targetRoomId,
      });
      selectedAttackWeaponCardIdRef.current = null;
      setInventoryPreviewCardId(null);
      setPreviewState((previousState) => ({
        ...previousState,
        selectedAttackWeaponCardId: null,
        interactionMode: "default",
        hauntTargetingActionKind: null,
      }));
    },
    [dispatchCommand],
  );

  const handleHauntPrimaryAction = () => {
    if (!hauntActionContext || hasPendingPlayerAgreement) {
      return;
    }
    if (hauntActionDisabledReason) {
      return;
    }

    const focusRoom = (roomId: string | null | undefined) => {
      const room = core.rooms.find((item) => item.id === roomId);
      if (room) {
        setSelectedRoomMapFloor(room.floor);
      }
    };
    const focusExplorer = (playerId: string | null | undefined) => {
      const explorer = allExplorers.find((item) => item.playerId === playerId);
      focusRoom(explorer?.roomId);
    };

    const isDynamiteRoomAttackAction =
      hauntActionContext.actionKind === "attack-room" ||
      (hauntActionContext.actionKind.startsWith("attack-") &&
        selectedAttackWeaponEffectId === "dynamite");
    if (isDynamiteRoomAttackAction) {
      if (
        selectedAttackWeaponEffectId !== "dynamite" &&
        dynamiteAttackWeaponCard
      ) {
        selectedAttackWeaponCardIdRef.current = dynamiteAttackWeaponCard.id;
      }
      focusRoom(core.currentExplorer.roomId);
    } else
      switch (hauntActionContext.actionKind) {
        case "use":
          handleUseAction();
          return;
        case "sickness-exchange":
          handleTradeAction();
          focusExplorer(dustSameRoomLivingTargets[0]?.playerId);
          return;
        case "attack-dust":
          focusExplorer(dustSameRoomLivingTargets[0]?.playerId);
          break;
        case "attack-traitor":
          focusExplorer(core.scenarioRuntime.traitorPlayerId);
          break;
        case "attack-hero":
          focusExplorer(heroAttackTargets[0]?.playerId);
          break;
        case "play-peekaboo":
          focusRoom(bloodFromStonePeekabooOptions[0]?.sameRoomId);
          break;
        default:
          break;
      }

    setPreviewState((previousState) => ({
      ...previousState,
      selectedAttackWeaponCardId:
        isDynamiteRoomAttackAction && dynamiteAttackWeaponCard
          ? dynamiteAttackWeaponCard.id
          : previousState.selectedAttackWeaponCardId,
      interactionMode: "default",
      hauntTargetingActionKind: hauntActionContext.actionKind,
      selectedPeekabooSameRoomMonsterId: null,
      selectedPeekabooLineOfSightMonsterId: null,
    }));
  };

  function handleSelectExplorerTarget(explorer: BetrayalExplorerSummary) {
    const action = resolveBetrayalExplorerTargetSelectionAction({
      explorer,
      traitorPlayerId: core.scenarioRuntime.traitorPlayerId,
      isMonsterAttackMode,
      selectedMonsterAttackEntry,
      selectedMonsterAttackTargetPlayerIds,
      activeHauntTargetGuide,
      hauntActionKind: hauntActionContext?.actionKind,
      magicCameraPhotoTargetPlayerIds,
      helpingHandsTrollHandAttackTargetPlayerIds,
      isHeroAttackTargetingMode,
      heroAttackTargetPlayerIds,
      isDustSicknessExchangeMode,
      dustTargetPlayerIds,
      isDustAttackTargetingMode,
      isTradeOrLootTargetSelectionActive,
      activeTradeTargets,
      corpseLootTargets,
      selectedInventoryUseEffectMode,
      healTargetExplorers,
      maskTargetTokens,
    });

    switch (action.kind) {
      case "phantomPhotographerAttack":
        dispatchCommand(
          BETRAYAL_COMMANDS.PHANTOM_PHOTOGRAPHER_ATTACK,
          action.payload,
        );
        setPreviewState((previousState) =>
          resolveBetrayalPreviewStateAfterExplorerTargetSelection(
            previousState,
            action,
          ),
        );
        return;
      case "monsterAttackHero":
        dispatchCommand(BETRAYAL_COMMANDS.MONSTER_ATTACK_HERO, action.payload);
        setPreviewState((previousState) =>
          resolveBetrayalPreviewStateAfterExplorerTargetSelection(
            previousState,
            action,
          ),
        );
        return;
      case "hauntAttackHero":
        dispatchCommand(BETRAYAL_COMMANDS.HAUNT_ATTACK, action.payload);
        setPreviewState((previousState) =>
          resolveBetrayalPreviewStateAfterExplorerTargetSelection(
            previousState,
            action,
          ),
        );
        return;
      case "hauntAttackTraitor":
        handleAttackAction("traitor");
        return;
      case "attackHero":
        handleAttackAction("hero", action.targetPlayerId);
        return;
      case "requestSicknessExchange":
        dispatchCommand(
          BETRAYAL_COMMANDS.REQUEST_SICKNESS_EXCHANGE,
          action.payload,
        );
        setPreviewState((previousState) =>
          resolveBetrayalPreviewStateAfterExplorerTargetSelection(
            previousState,
            action,
          ),
        );
        return;
      case "selectHauntUseTarget":
      case "selectTradeOrLootTarget":
      case "selectInventoryTargetPlayer":
      case "selectMaskTargetToken":
        setPreviewState((previousState) =>
          resolveBetrayalPreviewStateAfterExplorerTargetSelection(
            previousState,
            action,
          ),
        );
        return;
      case "none":
        return;
    }
  }

  const handleEndTurnAction = React.useCallback(() => {
    dispatchCommand(BETRAYAL_COMMANDS.END_TURN, {});
    setInventoryPreviewCardId(null);
    setPreviewState((previousState) => ({
      ...previousState,
      selectedTradeTargetPlayerId: null,
      selectedTradeGiveCardIds: [],
      selectedTradeReturnCardIds: [],
      tradeSelectionTouched: false,
      interactionMode: "default",
      selectedMonsterMoveMonsterId: null,
      selectedMonsterAttackMonsterId: null,
    }));
  }, [dispatchCommand]);

  const handleRoomEffectAction = React.useCallback(() => {
    dispatchCommand(BETRAYAL_COMMANDS.USE_ROOM_EFFECT, {});
    setInventoryPreviewCardId(null);
    setPreviewState((previousState) => ({
      ...previousState,
      selectedTradeTargetPlayerId: null,
      selectedTradeGiveCardIds: [],
      selectedTradeReturnCardIds: [],
      tradeSelectionTouched: false,
      interactionMode: "default",
      selectedMonsterMoveMonsterId: null,
      selectedMonsterAttackMonsterId: null,
    }));
  }, [dispatchCommand]);

  const roomSpecialActionStatus = resolveBetrayalRoomSpecialActionStatus(core);
  const {
    canUse: canUseRoomEffect,
    shouldShowAction: shouldShowRoomEffectAction,
    disabledReason: roomEffectDisabledReason,
  } = resolveBetrayalRoomEffectActionPresentation(
    roomSpecialActionStatus,
    t,
  );
  const { visibleActionDisabledReason, formalActionItems, visibleActionItems } =
    resolveBetrayalBoardActionItems({
      t,
      phase: core.phase,
      movesRemaining: core.movesRemaining,
      hasLegalMoveTargets: moveTargetRooms.length > 0,
      currentExplorerInventoryCount: core.currentExplorerInventory.length,
      interactionMode: previewState.interactionMode,
      turnEndedByDiscovery: core.turnEndedByDiscovery,
      hasPendingPlayerAgreement,
      canStartExploreSelection,
      hasCorpseLootTargets: hasCorpseLootTargets && !selectedTradeTarget && !shouldStartDustSicknessExchange,
      lootSelection: selectedCorpseLootTarget ? selectedCorpseLootCardId ? "ready" : "select" : undefined,
      tradeSelectionReady,
      shouldStartDustSicknessExchange,
      isDustSicknessExchangeMode,
      hasUsedTradeThisTurn,
      hasAnyTradeSelectableCards,
      activeTradeTargetCount: activeTradeTargets.length,
      hasSelectedInventoryCard: Boolean(selectedInventoryCard),
      selectedCardUseDisabled,
      selectedCardUseDisabledReason,
      additionalTraitorAttack: core.phase === "haunt"
        && hauntActionContext?.actionKind === "use"
        && Boolean(attackDeclarationTargetPlayerIds.traitorPlayerId)
        && core.scenarioRuntime.traitorPlayerId !== core.currentExplorer.playerId
        && !core.scenarioRuntime.deadExplorerPlayerIds.includes(core.currentExplorer.playerId)
        && !selectedInventoryCard,
      hauntAction: hauntActionContext
        ? {
            label: hauntActionContext.label,
            disabledReason: hauntActionDisabledReason,
          }
        : null,
      shouldShowRoomEffectAction,
      canUseRoomEffect,
      roomEffectDisabledReason,
      hasRoomEndTurnEffect: Boolean(roomEndTurnEffectHint),
      shouldShowHauntRevealCue,
      hasActiveHauntTargetGuide: Boolean(activeHauntTargetGuide),
      activeHauntTargetGuideCue: activeHauntTargetGuide?.cue ?? null,
      isHelpingHandsMonsterTurnController,
      helpingHandsMonsterTurnActive: helpingHandsMonsterTurnStatus.active,
      helpingHandsTrollHandMoveEntryCount:
        helpingHandsTrollHandMoveEntries.length,
      isDeadTraitorJackSpiritControlTurn,
      hasControlledMoveMonster: Boolean(controlledMoveMonsterId),
      controlledMonsterStartRequired: hasPendingControlledMonsterTurnStart(core),
      isViewerTurn: core.currentPlayer === viewerPlayerId,
      canControlBloodFromStoneMonsterTurn: interactionBloodFromStoneStatus.controllerPlayerId === viewerPlayerId,
      canControlMonsterActions: interactionBloodFromStoneStatus.active
        ? interactionBloodFromStoneStatus.controllerPlayerId === viewerPlayerId
        : core.currentPlayer === viewerPlayerId,
      pendingBloodFromStoneSetupPlacementCount:
        bloodFromStoneSetupPlacementPlan.pendingPlayerChoiceCount,
      selectedBloodFromStoneStoneCherubRoomCount:
        selectedBloodFromStoneStoneCherubRoomIds.length,
      isBloodFromStoneSetupPlacementMode,
      monsterTurnStartAction: monsterTurnStartActionSlot?.monsterId
        ? {
            name: resolveMonsterActionSlotName(monsterTurnStartActionSlot),
            reason: monsterTurnStartActionSlot.reason,
          }
        : null,
      monsterMovementRollAction: monsterMovementRollActionSlot?.groupId
        ? {
            name: resolveMonsterActionSlotName(monsterMovementRollActionSlot),
            reason: monsterMovementRollActionSlot.reason,
          }
        : null,
      selectedMonsterMoveAction: selectedMonsterMoveEntry
        ? {
            name: selectedMonsterMoveEntry.monster.name,
            reason: selectedMonsterMoveEntry.slot.reason,
          }
        : null,
      selectedMonsterAttackAction: selectedMonsterAttackEntry
        ? {
            name: selectedMonsterAttackEntry.monster.name,
            reason: selectedMonsterAttackEntry.slot.reason,
          }
        : null,
      bloodFromStoneMonsterTurnEndAction: bloodFromStoneMonsterTurnEndActionSlot
        ? { name: "", reason: bloodFromStoneMonsterTurnEndActionSlot.reason }
      : null,
    });
  const mapObjectInteraction = resolveMapObjectInteraction({
    formalActionItems,
    visibleActionItems,
    interactionMode: previewState.interactionMode,
    isViewerTurn: core.currentPlayer === viewerPlayerId,
    visualBusy: isVisualBusy,
    hasPendingDecision: hasPendingMapDecision || shouldShowInlineTradeConfirm ||
      Boolean(previewState.hauntTargetingActionKind?.startsWith("attack-")),
    isExclusiveMonsterTurn: isExclusiveMonsterTurnForCurrentPlayer,
    isDeadControlledMonster: Boolean(controlledMoveMonsterId),
    hasLegalMoveTargets: moveTargetRooms.length > 0,
    hasInventorySelection: Boolean(selectedInventoryCard),
    hasHauntAction: Boolean(hauntActionContext),
    hasTradeSelection: Boolean(selectedTradeTarget || selectedCorpseLootTarget) || hasTradeDraftSelection,
    hasSicknessExchangeAction: shouldStartDustSicknessExchange || isDustSicknessExchangeMode,
  });
  const tutorialMapTargetRoomId = React.useMemo(() => {
    const target = tutorialStep?.highlightTarget;
    if (!isTutorialActive || !target) {
      return null;
    }
    if (
      target.startsWith("betrayal-room-") &&
      !target.startsWith("betrayal-room-preview-") &&
      !target.startsWith("betrayal-room-shell-")
    ) {
      return target.replace("betrayal-room-", "");
    }
    return null;
  }, [isTutorialActive, tutorialStep?.highlightTarget]);

  const handleSceneMovementPresented = React.useCallback((roomId: string, entityId: string) => {
    if (!roomMapManualCameraOwned && (entityId === `player:${viewerPlayerId}` || entityId === `monster:${controlledMoveMonsterId}`)) {
      focusRoomOnMap(roomId, { mode: "automatic" });
    }
  }, [controlledMoveMonsterId, focusRoomOnMap, roomMapManualCameraOwned, viewerPlayerId]);

  const actionHandlerMap: Record<ActionBarAction["id"], () => void> = {
    move: isHelpingHandsMonsterTurnController
      ? handleHelpingHandsTrollHandMoveAction
      : handleMoveAction,
    explore: handleExploreAction,
    trade: handleTradeAction,
    use:
      core.phase === "haunt" && hauntActionContext && !selectedInventoryCard
        ? handleHauntPrimaryAction
        : handleUseAction,
    attackTraitor: () => {
      const traitor = allExplorers.find(explorer => explorer.playerId === attackDeclarationTargetPlayerIds.traitorPlayerId);
      if (traitor) {
        focusRoomOnMap(traitor.roomId, { mode: "explicit" });
      }
      setPreviewState(previousState => ({
        ...previousState,
        interactionMode: "default",
        hauntTargetingActionKind: "attack-traitor",
      }));
    },
    roomEffect: handleRoomEffectAction,
    monsterTurnStart: handleResolveMonsterTurnStart,
    monsterMovementRoll: handleRollMonsterMovementGroup,
    monsterMove: handleMonsterMoveAction,
    monsterAttack: handleMonsterAttackAction,
    bloodFromStoneSetupPlacement: handleBloodFromStoneSetupPlacementAction,
    bloodFromStoneConfirmSetupPlacement:
      handleConfirmBloodFromStoneSetupPlacement,
    bloodFromStoneMonsterTurnEnd: handleEndBloodFromStoneMonsterTurn,
    endTurn: isHelpingHandsMonsterTurnController
      ? handleEndHelpingHandsMonsterTurn
      : handleEndTurnAction,
    cancelTarget: handleCancelHauntTargeting,
  };
  const pauseOpponent = isEndgameSpectator || !watchingAi || core.currentPlayer === viewerPlayerId
    ? undefined
    : isMultiplayer ? holdOnlineFrame
    : isTutorialMode && isTutorialActive
      ? setAiPlaybackPaused
      : actorController?.type === "local-ai" && viewerSeatController?.type !== "local-ai"
        ? localClient?.setLocalAutomationPaused : undefined;
  // A viewer can release playback, never submit the actor's acknowledgement.
  const watchedResult = shouldShowLatestDiscoverySurface && latestDiscovery && !renderedEventChoice &&
    !pendingLatestDiscoveryEventRollStart && !rollModifierActionSlot && !pendingDamageAllocation &&
    !canCurrentViewerAcknowledgeCardResolution && !eventRollConfirmation.canViewerAcknowledge &&
    (core.pendingEventRollResolution?.playerId ?? latestDiscoveryPendingCardResolution?.playerId) === core.currentPlayer
      ? core.pendingEventRollResolution?.rollId ?? latestDiscoverySurfacePresentationId : null;
  const showTurnIntro = !!turnIntroKey && !shouldShowScenarioStartOpening && !watchingAi && !isVisualBusy;
  const watchedRoll = !watchedResult && shouldShowRecentRollReview && !continuousTraitRoll &&
    !canAdvanceRoll && !rollModifierActionSlot && core.recentRoll?.playerId === core.currentPlayer
      ? core.recentRoll?.id : null;
  const advancePlayback = useAiPlayback(getEventStreamEntries(G), pauseOpponent, watchedResult ?? watchedRoll,
    false, !isVisualBusy && (watchedRoll ? isCoreRecentRollReadable :
      latestDiscoveryContinueButton.eventRollReadable !== false),
    watchedResult ? latestDiscoveryContinueButton.roomEffectText : undefined);

  if (baseCore.phase === "characterSelect") {
    return (
      <UndoProvider value={undoProviderValue}>
        <TutorialSelectionGate
          isTutorialMode={isTutorialMode}
          isTutorialActive={isTutorialActive}
          containerClassName="bg-[#0c1512] text-[#f1e8d4]"
          textClassName="text-lg font-semibold"
        >
          <CharacterSelectScreen
            quickStart={!isMultiplayer && !isTutorialMode && !gameMode?.isSpectator && baseCore.playerIds.every((id) =>
              id === viewerPlayerId || (seatControllers?.[id] ?? baseCore.seatControllers?.[id])?.type === "local-ai")}
            core={baseCore}
            matchData={matchData}
            effectiveLocale={effectiveLocale}
            viewerPlayerId={viewerPlayerId}
            selectedExplorerId={selectedExplorerId}
            onSelectExplorer={handleSelectExplorer}
            onConfirmExplorer={handleConfirmExplorer}
            onProposeScenarioCard={handleProposeScenarioCard}
            onConfirmScenarioCard={handleConfirmScenarioCard}
            onStartScenario={handleStartScenario}
          />
          <BetrayalDebugPanel G={G} dispatch={dispatch} playerID={playerID} />
        </TutorialSelectionGate>
      </UndoProvider>
    );
  }

  const opening = shouldShowScenarioStartOpening && scenarioStartOpeningSection ? (
    <BetrayalScenarioStartOpeningStageSurface
      label={t(scenarioStartOpeningSection.labelKey)}
      text={t(scenarioStartOpeningSection.bodyKey)}
      continueLabel={t("board.scenario.readerContinue")}
      dossierId={activeHauntDossier.id}
      onPlaybackProgress={prepareDuringPlayback}
      onContinue={dismissScenarioStartOpening}
    />
  ) : null;
  if (opening && (!preparedOpening || preparedOpening !== scenarioStartOpeningKey)) {
    return <UndoProvider value={undoProviderValue}>
      {opening}
      <div data-testid="betrayal-board" className="h-full w-full bg-black" />
    </UndoProvider>;
  }

  const observedExplorerTemplate = EXPLORER_CATALOG.find(
    (explorer) => explorer.explorerId === observedExplorer.explorerId,
  );
  const observedExplorerAbilityName = observedExplorerTemplate?.abilityName || "";
  const observedExplorerAbilityText = observedExplorerTemplate?.abilityText || "";
  const isInlineDamageAllocationActive = Boolean(
    pendingDamageAllocation &&
      pendingDamageExplorer &&
      shouldShowEventDamageAllocationToViewer &&
      !shouldGateDamageAllocationBehindRecentRoll,
  );
  const isLeftRailHealPreviewActive =
    !isInlineDamageAllocationActive &&
    Boolean(selectedInventoryHealPreviewExplorer);
  const leftRailExplorer = isInlineDamageAllocationActive
    ? pendingDamageExplorer!
    : isLeftRailHealPreviewActive
      ? selectedInventoryHealPreviewExplorer!
      : observedExplorer;
  const leftRailRoomName =
    core.rooms.find((room) => room.id === leftRailExplorer.roomId)?.name ??
    t("board.rooms.unknown");
  const leftRailTemplate = EXPLORER_CATALOG.find(
    (explorer) => explorer.explorerId === leftRailExplorer.explorerId,
  );
  const leftRailAbilityName =
    leftRailTemplate?.abilityName || observedExplorerAbilityName;
  const leftRailAbilityText =
    leftRailTemplate?.abilityText || observedExplorerAbilityText;
  const healTargetPlayerIdSet = new Set(
    healTargetExplorers.map((explorer) => explorer.playerId),
  );
  const isAttackWeaponSelectionActive = Boolean(
    hauntActionContext?.actionKind?.startsWith("attack-") &&
      attackWeaponCardStatuses.length > 0,
  );
  const isMummyRewardChooserVisible = Boolean(
    mummyPendingReward &&
      isMummyRewardChooser &&
      !resolvePendingAttackRollConfirmationPlayerId(core),
  );
  const isHelpingHandsRewardChooserVisible = Boolean(
    helpingHandsPendingReward &&
      isHelpingHandsRewardChooser &&
      !resolvePendingAttackRollConfirmationPlayerId(core),
  );
  const exploreDeclarationSlotFloor =
    (previewState.pendingExploreDeclarationSlotId
      ? explorableRoomSlots.find(
          (room) => room.id === previewState.pendingExploreDeclarationSlotId,
        )?.floor
      : null) ?? currentExplorerFloor;
  const shouldShowExploreDeclarationModal = Boolean(
    previewState.pendingExploreDeclarationSlotId &&
      hasExploreDeclarationOptions &&
      !mummyPendingReward &&
      !mummyStealResult &&
      !pendingRoomPlacementPreview &&
      !shouldHideTableChromeForBlockingOverlay &&
      !renderedEventChoice,
  );
  const exploreDeclarationPrimaryCard =
    (useIdolForExplore
      ? core.currentExplorerInventory.find((card) => card.id === "idol")
      : null) ??
    (canDeclareHolySymbolExplore
      ? core.currentExplorerInventory.find((card) => card.id === "holy-symbol")
      : null) ??
    (canDeclareIdolExplore
      ? core.currentExplorerInventory.find((card) => card.id === "idol")
      : null) ??
    null;
  const inventoryPartnerStrip =
    isMummyRewardChooserVisible && mummyStealableCards.length > 0 ? (
      <BetrayalAttackRewardStealStripSurface
        cards={mummyStealableCards}
        defenderName={mummyRewardDefenderName}
        stealTestIdPrefix="betrayal-mummy-reward-steal"
        deckAssets={ASSETS.deck}
        traitAssets={ASSETS.trait}
        locale={effectiveLocale}
        onStealCard={(cardId) => handleResolveMummyAttackReward("steal", cardId)}
        onPreview={setInventoryPreviewCardId}
      />
    ) : isHelpingHandsRewardChooserVisible &&
      helpingHandsStealableCards.length > 0 ? (
      <BetrayalAttackRewardStealStripSurface
        cards={helpingHandsStealableCards}
        defenderName={helpingHandsRewardDefenderName}
        stealTestIdPrefix="betrayal-helping-hands-reward-steal"
        deckAssets={ASSETS.deck}
        traitAssets={ASSETS.trait}
        locale={effectiveLocale}
        onStealCard={(cardId) =>
          handleResolveHelpingHandsAttackReward("steal", cardId)
        }
        onPreview={setInventoryPreviewCardId}
      />
    ) : !pendingTradeAgreement &&
      !pendingSicknessExchange &&
      !mummyPendingReward &&
      !helpingHandsPendingReward &&
      !isDustSicknessExchangeMode &&
      !activeHauntTargetGuide &&
      isTradeDraftActive &&
      canUseDogTrade &&
      dogTradeTargets.length > 0 ? (
      <BetrayalTradeCardSelectorSurface
        testId="betrayal-dog-trade-selector"
        currentFlowChoice="dog-trade-give"
        label={t("board.inventory.dog")}
        cards={core.currentExplorerInventory.filter((card) => card.id !== "dog")}
        selectedCardIds={selectedDogTradeCardIds}
        cardTestIdPrefix="betrayal-dog-trade-card"
        isTradeDraftActive={isTradeDraftActive}
        rollModifierCardIds={rollModifierCardIds}
        eventRollBookCardIds={eventRollBookCardIds}
        isTutorialUseBookActive={isTutorialActive && tutorialStep?.id === "use-book"}
        deckAssets={ASSETS.deck}
        traitAssets={ASSETS.trait}
        locale={effectiveLocale}
        resolveTradeStatus={(card) =>
          resolveBetrayalTradeCardStatus(core, card.id, {
            ownerPlayerId: core.currentExplorer.playerId,
            ownerRole: "requester",
            useDogTrade: true,
          })
        }
        onToggleCard={handleToggleDogTradeCard}
        onUseBookForEventRoll={handleInventoryCardSurfaceEventRollBookUse}
        onPrimarySelect={handleInventoryCardSurfacePrimarySelect}
        onPreview={setInventoryPreviewCardId}
      />
    ) : !pendingTradeAgreement &&
      !pendingSicknessExchange &&
      !mummyPendingReward &&
      !helpingHandsPendingReward &&
      !isDustSicknessExchangeMode &&
      !activeHauntTargetGuide &&
      isTradeDraftActive &&
      selectedTradeTarget &&
      !selectedCorpseLootTarget &&
      selectedTradeTarget.inventory.length > 0 ? (
      <BetrayalTradeCardSelectorSurface
        testId="betrayal-trade-return-selector"
        currentFlowChoice="trade-return"
        label={tradeReturnSelectorLabel}
        cards={selectedTradeTarget.inventory}
        selectedCardIds={selectedTradeReturnCardIds}
        cardTestIdPrefix="betrayal-trade-return-card"
        isTradeDraftActive={isTradeDraftActive}
        rollModifierCardIds={rollModifierCardIds}
        eventRollBookCardIds={eventRollBookCardIds}
        isTutorialUseBookActive={isTutorialActive && tutorialStep?.id === "use-book"}
        deckAssets={ASSETS.deck}
        traitAssets={ASSETS.trait}
        locale={effectiveLocale}
        resolveTradeStatus={(card) =>
          resolveBetrayalTradeCardStatus(core, card.id, {
            ownerPlayerId: selectedTradeTarget.playerId,
            ownerRole: "target",
          })
        }
        onToggleCard={handleToggleTradeReturnCard}
        onUseBookForEventRoll={handleInventoryCardSurfaceEventRollBookUse}
        onPrimarySelect={handleInventoryCardSurfacePrimarySelect}
        onPreview={setInventoryPreviewCardId}
      />
    ) : null;

  return (
    <UndoProvider value={undoProviderValue}>
      {opening}
      <PublicTraitor.Provider value={publicTraitorId(core)}>
      <PreparedStage.Provider value={stage}>
      <div
        ref={node => { if (node) node.inert = !!opening; }}
        aria-hidden={opening ? true : undefined}
        data-film-cover={endingCoversTable || undefined}
        data-preparing-table={opening ? "true" : undefined}
        data-testid="betrayal-board"
        data-manor-lesson={isTutorialActive && G.sys?.tutorial?.manifestId === "basic-setup-and-turn" ? tutorialStep?.id : undefined}
        data-betrayal-visual-busy={isVisualBusy ? "true" : "false"}
        className="relative h-full min-h-full overflow-hidden bg-[#0c1512] text-[#f1e8d4]"
        style={{
          backgroundImage: [
            "radial-gradient(circle at top, rgba(146, 116, 58, 0.18), transparent 30%)",
            "linear-gradient(180deg, rgba(11, 22, 18, 0.98) 0%, rgba(8, 15, 13, 1) 100%)",
          ].join(","),
        }}
      >
        {!isTutorialMode && !isTutorialActive && !opening && !turnIntroKey && !isVisualBusy &&
          !scenarioReaderOpen && !core.endgameResult && viewerPlayerId === core.currentPlayer &&
          <FirstRuleHint topic={
            previewState.tradeSelectionTouched && isTradeDraftActive && !shouldShowInlineTradeConfirm ? "trade" :
            previewState.hauntTargetingActionKind?.startsWith("attack-") || isAttackWeaponSelectionActive ? "attack" :
            monsterMovementRollActionSlot?.groupId || monsterTurnStartActionSlot?.monsterId || isExclusiveMonsterTurnForCurrentPlayer ? "monster" : null
          } />}
        {showTurnIntro ? (
          <BetrayalTurnIntroSurface
            key={turnIntroKey}
            title={t("board.turnIntro.title")}
            skipLabel={t("board.turnIntro.skip")}
            portraitAsset={core.currentExplorer.tokenAsset}
            actorLabel={core.currentExplorer.displayName}
            subtitle={t("board.status.movesRemaining", { count: core.movesRemaining })}
            locale={effectiveLocale}
            onComplete={dismissTurnIntro}
          />
        ) : null}
        {!isHauntTargetingMode ? (
          <BetrayalDebugPanel G={G} dispatch={dispatch} playerID={playerID} />
        ) : null}
        {inspectedExplorer ? (
          <ExplorerDetailsDialog
            dossierId={core.phase === "haunt" ? activeHauntDossier.id : undefined}
            explorer={inspectedExplorer}
            locale={effectiveLocale}
            playerName={resolvePlayerName(
              inspectedExplorer.playerId,
              inspectedExplorer.displayName,
              matchData,
            )}
            roomName={inspectedExplorerRoomName}
            abilityName={
              inspectedExplorerTemplate?.abilityName ??
              inspectedExplorer.displayName
            }
            abilityText={inspectedExplorerTemplate?.abilityText ?? ""}
            onClose={closeExplorerDetails}
          />
        ) : null}
        {inspectedMonster ? (
          <MonsterDetailsDialog
            monster={inspectedMonster}
            status={inspectedMonsterStatus}
            locale={effectiveLocale}
            roomName={inspectedMonsterRoomName}
            onClose={closeMonsterDetails}
          />
        ) : null}
        <div
          className="relative h-full min-h-full w-full overflow-hidden px-4 py-4"
          data-testid="betrayal-desktop-layout"
          data-layout-mode="desktop-board"
        >
          <BetrayalHudRegion
            portal={useViewportAnchoredHud}
            scale={viewportHudScale}
            viewportHeight={runtimeViewport.height}
          >
            <header className="pointer-events-none absolute inset-x-4 top-3 z-30 block">
              <div
                className="relative min-h-[58px]"
                data-testid="betrayal-runtime-header-grid"
              >
                <span className="sr-only">{phaseLabel}</span>
                {!shouldHideTableChromeForBlockingOverlay ? (
                  <div
                    data-testid="betrayal-phase-chip"
                    className="absolute inset-x-0 top-0 mx-auto flex w-fit min-w-[210px] flex-col items-center justify-center rounded-[8px] border border-[rgba(114,91,52,0.36)] bg-[rgba(8,13,11,0.68)] px-5 py-2 text-center shadow-[0_14px_30px_rgba(0,0,0,0.2)] backdrop-blur-md"
                  >
                    <span className="text-[11px] uppercase tracking-[0.28em] text-[#b99b5f]">
                      {t("board.hud.phaseLabel")}
                    </span>
                    <span className="mt-0.5 text-[21px] font-semibold uppercase tracking-[0.2em] text-[#f0d29a]">
                      {phaseLabel}
                    </span>
                  </div>
                ) : null}
                <div
                  className="absolute right-[244px] top-0 flex items-center justify-end gap-3 rounded-[8px] border border-[rgba(114,91,52,0.28)] bg-[rgba(8,13,11,0.58)] px-3 py-1.5 shadow-[0_14px_30px_rgba(0,0,0,0.18)] backdrop-blur-md"
                  data-testid="betrayal-status-chip"
                >
                <div className="text-right">
                  <div className="text-[11px] uppercase tracking-[0.24em] text-[#b99b5f]">
                    <SideMark playerId={core.currentPlayer} traitorOnly />
                    {watchingAi ? resolvePlayerName(core.currentPlayer, core.currentExplorer.displayName, matchData) : t("board.hud.turnLabel")}
                  </div>
                  <div className="mt-0.5 text-[16px] font-semibold uppercase tracking-[0.12em] text-[#f0d29a]">
                    {watchingAi ? core.currentExplorer.displayName : resolvePlayerName(
                      core.currentPlayer,
                      core.currentExplorer.displayName,
                      matchData,
                    )}
                  </div>
                </div>
                <div
                  className="grid h-[54px] min-w-[58px] place-items-center rounded-[8px] border border-[#756244] bg-[radial-gradient(circle_at_35%_30%,rgba(190,233,97,0.22),rgba(20,28,18,0.94)_72%)] px-1 text-center shadow-[0_0_18px_rgba(130,177,76,0.18)]"
                  data-tutorial-id="betrayal-moves-remaining"
                  data-testid="betrayal-movement-snapshot"
                  style={{ "--stride": `${Math.min(100, Math.max(0, core.movesRemaining * 100 / Math.max(1, turnStartSpeedForHud)))}%` } as React.CSSProperties}
                  data-moves-remaining={core.movesRemaining}
                  data-turn-start-speed={turnStartSpeedForHud}
                >
                  <div>
                    <div className="text-[8px] font-semibold uppercase tracking-[0.12em] text-[#b5ef42]">
                      {t("board.hud.moveLabel")}
                    </div>
                    <div className="text-[18px] font-bold leading-none text-[#c8f05e]">
                      {t("board.status.moveSnapshot", {
                        remaining: core.movesRemaining,
                        total: turnStartSpeedForHud,
                      })}
                    </div>
                    <div className="mt-0.5 text-[7px] font-semibold uppercase tracking-[0.08em] text-[#d4f58f]">
                      {t("board.status.turnStartSpeed", {
                        count: turnStartSpeedForHud,
                      })}
                    </div>
                    <span className="sr-only">
                      {t("board.status.movesRemaining", {
                        count: core.movesRemaining,
                      })}{" "}
                      {t("board.status.turnStartSpeed", {
                        count: turnStartSpeedForHud,
                      })}
                    </span>
                  </div>
                </div>
                </div>
              </div>
            </header>
          </BetrayalHudRegion>

          <main className="absolute inset-0 overflow-hidden">
            {shouldShowHauntRevealCue && !scenarioReaderOpen ? (
              <BetrayalHauntRevealCue
                revealProtocol={hauntRevealProtocol}
                scenarioRuntime={core.scenarioRuntime}
                readerScope={scenarioReaderScope}
                onDismiss={handleDismissHauntRevealCue}
              />
            ) : null}

            <BetrayalHudRegion
              portal={useViewportAnchoredHud}
              scale={viewportHudScale}
              viewportHeight={runtimeViewport.height}
            >
              <section
                data-testid="betrayal-left-status-rail"
                className={`pointer-events-none absolute left-3 top-3 grid max-h-[calc(1080px-1.5rem)] w-[320px] min-h-0 content-start gap-2 overflow-visible ${
                  isInlineDamageAllocationActive ? "z-[140]" : "z-40"
                } ${
                  activeHauntTargetGuide ? "opacity-[0.72]" : ""
                }`}
              >
              <BetrayalObservedExplorerPanelSurface
                tutorialTracks={isTutorialActive && tutorialStep?.highlightTarget === "betrayal-current-traits"}
                explorer={leftRailExplorer}
                roomName={mapCore !== core && leftRailExplorer.playerId === core.currentExplorer.playerId ? mapCore.rooms.find(r => r.id === mapCore.currentExplorer.roomId)?.name ?? leftRailRoomName : leftRailRoomName}
                abilityName={leftRailAbilityName}
                abilityText={leftRailAbilityText}
                locale={effectiveLocale}
                matchData={matchData}
                isObservingOtherExplorer={leftRailExplorer.playerId !== viewerExplorer.playerId}
                isMobileViewport={useViewportAnchoredHud}
                mode={
                  isInlineDamageAllocationActive
                    ? "damage"
                    : isLeftRailHealPreviewActive
                      ? "heal"
                      : null
                }
                healPreviewTraits={
                  isLeftRailHealPreviewActive
                    ? selectedInventoryHealPreviewTraits
                    : undefined
                }
                healPreviewOnlyCriticalTraits={
                  isLeftRailHealPreviewActive &&
                  selectedInventoryHealOnlyCriticalTraits
                }
                damageAllocation={
                  isInlineDamageAllocationActive
                    ? {
                        active: true,
                        phase: pendingDamageAllocationPhase,
                        allowedTraits: pendingDamageAllocationAllowedTraits,
                        selectedTraits: selectedDamageAllocationTraits,
                        canAct: isPendingDamageAllocationForViewer,
                        onAdjustTrait: handleAdjustDamageAllocationTrait,
                        canIncrementTrait: canIncrementDamageAllocationTrait,
                      }
                    : null
                }
                isSelectableHealSelf={
                  selectedInventoryUseEffectMode === "healTraits" &&
                  healTargetPlayerIdSet.has(core.currentExplorer.playerId) &&
                  leftRailExplorer.playerId === core.currentExplorer.playerId &&
                  selectedInventoryTargetPlayerId !== core.currentExplorer.playerId
                }
                onSelectPanelAsHealTarget={() =>
                  handleSelectExplorerTarget(core.currentExplorer)
                }
                onResetToSelf={
                  isLeftRailHealPreviewActive
                    ? () => {
                        setPreviewState((previousState) => ({
                          ...previousState,
                          selectedInventoryTargetPlayerId: null,
                        }));
                        handleFocusSelfRoom();
                      }
                    : isObservingOtherExplorer
                      ? handleFocusSelfRoom
                      : undefined
                }
              />

              <article className="hidden px-1 py-1">
                <div className="mb-2.5 text-[11px] uppercase tracking-[0.2em] text-[#a89d84]">
                  {t("board.sections.players")}
                </div>
                <div className="grid gap-1.5">
                  <BetrayalTeammateListSurface
                    variant="compact"
                    explorers={allExplorers.filter(explorer => explorer.playerId !== viewerExplorer.playerId)}
                    rooms={core.rooms}
                    currentExplorerRoomId={viewerExplorer.roomId}
                    observedExplorerPlayerId={observedExplorer.playerId}
                    activeTradeTargets={activeTradeTargets}
                    corpseLootTargets={corpseLootTargets}
                    isTradeOrLootTargetSelectionActive={viewerPlayerId === core.currentPlayer && isTradeOrLootTargetSelectionActive}
                    dogTradeTargets={dogTradeTargets}
                    healTargetPlayerIds={healTargetPlayerIdSet}
                    selectedHealTargetPlayerId={selectedInventoryTargetPlayerId}
                    dustTargetPlayerIds={dustTargetPlayerIds}
                    magicCameraPhotoTargetPlayerIds={
                      magicCameraPhotoTargetPlayerIds
                    }
                    phantomPhotographerTargetPlayerIds={
                      phantomPhotographerTargetPlayerIds
                    }
                    selectedMonsterAttackTargetPlayerIds={
                      selectedMonsterAttackTargetPlayerIds
                    }
                    helpingHandsTrollHandAttackTargetPlayerIds={
                      helpingHandsTrollHandAttackTargetPlayerIds
                    }
                    heroAttackTargetPlayerIds={heroAttackTargetPlayerIds}
                    knowledgeOfJackPlayerIds={
                      core.scenarioRuntime.knowledgeOfJackPlayerIds
                    }
                    isDustSicknessExchangeMode={isDustSicknessExchangeMode}
                    isHeroAttackTargetingMode={isHeroAttackTargetingMode}
                    isDustAttackTargetingMode={isDustAttackTargetingMode}
                    hauntActionKind={hauntActionContext?.actionKind}
                    hauntActionTargetPlayerId={
                      activeHauntTargetGuide?.playerId ?? null
                    }
                    selectedTradeTargetPlayerId={selectedTradeTargetPlayerId}
                    selectedCorpseLootTargetPlayerId={
                      selectedCorpseLootTargetPlayerId
                    }
                    selectedPreviewTradeTargetPlayerId={
                      previewState.selectedTradeTargetPlayerId
                    }
                    selectedDustTargetPlayerId={selectedDustTargetPlayerId}
                    locale={effectiveLocale}
                    matchData={matchData}
                    onSelectTarget={handleSelectExplorerTarget}
                    onObserveExplorer={handleObserveExplorer}
                  />
                </div>
              </article>
              </section>
            </BetrayalHudRegion>
            <BetrayalHudRegion
              portal={useViewportAnchoredHud}
              scale={viewportHudScale}
              viewportHeight={runtimeViewport.height}
            >
              <BetrayalInventoryRailSurface
                explorer={inventoryDisplayExplorer}
                cards={visibleInventoryCardsDuringTransition}
                isReadOnly={isInventoryDisplayReadOnly}
                isObservedOther={
                  inventoryDisplayExplorer.playerId !== viewerPlayerId
                }
                ownerLabel={
                  isInventoryDisplayReadOnly &&
                  inventoryDisplayExplorer.playerId !== viewerPlayerId
                    ? resolvePlayerName(
                        inventoryDisplayExplorer.playerId,
                        inventoryDisplayExplorer.displayName,
                        matchData,
                      )
                    : null
                }
                selectedDisplayText={selectedInventoryDisplayText}
                hasSelectedDisplay={hasSelectedInventoryDisplay}
                lastUsedInventoryCardStillUsed={lastUsedInventoryCardStillUsed}
                useStatusText={useStatusText}
                isDimmed={Boolean(activeHauntTargetGuide)}
                elevatedForRollModifier={
                  shouldShowLatestDiscovery &&
                  !shouldAutoReturnAfterLatestDiscovery &&
                  !pendingEventChoice &&
                  canCurrentPlayerModifyLatestDiscoveryRoll
                }
                usedCardIdsThisTurn={core.usedCardIdsThisTurn}
                availableCardIdsThisTurn={inventoryDisplayExplorer.inventory
                  .filter((card) => {
                    const receivedIds =
                      core.receivedCardIdsThisTurnByPlayerId[
                        inventoryDisplayExplorer.playerId
                      ] ?? [];
                    if (receivedIds.includes(card.id)) {
                      return false;
                    }
                    if (
                      inventoryDisplayExplorer.playerId === core.currentPlayer &&
                      (resolveAttackWeaponEffect(
                        inventoryDisplayExplorer,
                        card.id,
                      ) ||
                        isDynamiteCardId(card.id)) &&
                      !core.turnStartInventoryCardIds.includes(card.id)
                    ) {
                      return false;
                    }
                    return true;
                  })
                  .map((card) => card.id)}
                isTradeDraftActive={isTradeDraftActive}
                rollModifierCardIds={rollModifierCardIds}
                eventRollBookCardIds={eventRollBookCardIds}
                isTutorialUseBookActive={
                  isTutorialActive && tutorialStep?.id === "use-book"
                }
                deckAssets={ASSETS.deck}
                traitAssets={ASSETS.trait}
                locale={effectiveLocale}
                weaponSelection={
                  isAttackWeaponSelectionActive
                    ? {
                        statuses: attackWeaponCardStatuses,
                        selectedWeaponCardId: selectedAttackWeaponCardId,
                        onSelectWeapon: handleSelectAttackWeapon,
                      }
                    : null
                }
                partnerStrip={inventoryPartnerStrip}
                resolveCardSelected={resolveInventoryCardSurfaceSelected}
                resolveTradeStatus={resolveInventoryCardSurfaceTradeStatus}
                onUseBookForEventRoll={handleInventoryCardSurfaceEventRollBookUse}
                onPrimarySelect={handleInventoryCardSurfacePrimarySelect}
                onPreview={setInventoryPreviewCardId}
              />
            </BetrayalHudRegion>

            <section
              className={`absolute inset-0 grid min-h-0 ${
                (shouldShowLatestDiscovery &&
                  !shouldAutoReturnAfterLatestDiscovery &&
                  !pendingEventChoice) ||
                Boolean(pendingEventChoice)
                  ? "z-[130] pointer-events-none"
                  : "z-10 pointer-events-auto"
              }`}
            >
              <div className="sr-only">
                {shouldShowBoardActionStatus ? (
                  <>
                    <span data-testid="betrayal-action-cue">
                      {actionCueText}
                    </span>
                    <span data-testid="betrayal-trade-status">
                      {tradeStatusText}
                    </span>
                    <span data-testid="betrayal-turn-hint">{turnHintText}</span>
                  </>
                ) : null}
                {roomEndTurnEffectHint ? (
                  <span data-testid="betrayal-room-end-turn-effect-status">
                    {roomEndTurnEffectHint.title} {roomEndTurnEffectHint.detail}
                  </span>
                ) : null}
                {visibleDustProgressItems.length > 0 ? (
                  <span data-testid="betrayal-dust-progress-status">
                    {activeHauntCaseLabel} {activeHauntTitle}{" "}
                    {visibleDustProgressItems
                      .map((item) => `${item.label} ${item.value}`)
                      .join(" ")}
                  </span>
                ) : null}
              </div>

              <article
                id="betrayal-room-panel"
                data-testid="betrayal-room-panel"
                data-tutorial-id="betrayal-room-board"
                  className="flex min-h-0 flex-col bg-transparent p-0"
              >
                <div className="sr-only">
                  <span data-testid="betrayal-room-latest-feedback">
                    {latestLogEntry?.text || t("board.feedback.idle")}
                  </span>
                  {shouldShowLatestDiscovery &&
                  !shouldAutoReturnAfterLatestDiscovery ? (
                    <span>
                      {t("board.discovery.label")} {latestDiscovery!.title}{" "}
                      {latestDiscoveryDisplaySummary}
                    </span>
                  ) : null}
                  {shouldShowRoomFocusTargetLabel ? (
                    <span>{roomFocusState?.label}</span>
                  ) : null}
                  {tradeStatusCueState ? (
                    <span>{tradeStatusCueState.label}</span>
                  ) : null}
                </div>

                <BetrayalLatestDiscoverySurface
                  visible={shouldShowLatestDiscoverySurface && !renderedEventChoice}
                  presentationId={latestDiscoverySurfacePresentationId}
                  discovery={latestDiscovery}
                  displayedKindLabel={latestDiscoveryDisplayedKindLabel}
                  displayedTitle={latestDiscoveryDisplayedTitle}
                  displaySummary={latestDiscoveryDisplaySummary}
                  panelVisual={latestDiscoveryPanelVisual}
                  resolutionSteps={latestDiscoveryResolutionSteps}
                  isSearchOwner={latestDiscoveryPendingCardResolution?.playerId === viewerPlayerId}
                  visibleProcessCard={latestDiscoveryVisibleProcessCard}
                  searchStepNumber={latestDiscoverySearchStepNumber}
                  onSeekSearch={canAdvanceLatestDiscoverySearch && !pendingDamageAllocation && !isVisualBusy
                    ? setLatestDiscoverySearchRevealIndex : undefined}
                  searchSequenceLength={latestDiscoverySearchSequence.length}
                  searchFinalEffectText={latestDiscoverySearchFinalEffectText}
                  shouldShowCardFace={shouldShowLatestDiscoveryCardFace}
                  shouldShowRoll={shouldShowLatestDiscoveryRoll}
                  recentRoll={latestDiscoveryRecentRoll}
                  animateRerollMotion={shouldAnimateLatestDiscoveryRerollMotion}
                  rerollSelection={latestDiscoveryRerollSelection}
                  canModifyRoll={canCurrentPlayerModifyLatestDiscoveryRoll}
                  rollActorLabel={
                    latestDiscoveryRecentRoll
                      ? resolveRecentRollActorLabel(latestDiscoveryRecentRoll) ?? ""
                      : ""
                  }
                  rollModifierActionSlot={rollModifierActionSlot}
                  modifierEffectLabel={latestDiscoveryModifierEffectLabel}
                  modifierEffectSources={latestDiscoveryModifierEffectSources}
                  hasPendingEventRollStart={Boolean(
                    pendingLatestDiscoveryEventRollStart,
                  )}
                  canStartPendingEventRoll={
                    canCurrentViewerStartLatestDiscoveryEventRoll
                  }
                  suppressExternalActionDock={Boolean(
                    pendingDamageAllocation &&
                      shouldShowEventDamageAllocationToViewer,
                  )}
                  continueButton={watchedResult && advancePlayback ? {
                    ...latestDiscoveryContinueButton,
                    label: t("study.nextResult"),
                    disabled: latestDiscoveryContinueButton.eventRollReadable === false || isVisualBusy,
                  } : latestDiscoveryContinueButton}
                  effectiveLocale={effectiveLocale}
                  canDismissByBackdrop={canDismissLatestDiscoveryByBackdrop}
                  isPossessionGainTransitionActive={
                    visualTransition?.kind === "possession-gain"
                  }
                  onDismiss={
                    canDismissLatestDiscoveryByBackdrop &&
                    latestDiscoveryPendingCardResolution
                      ? handleContinueLatestDiscovery
                      : handleDismissLatestDiscovery
                  }
                  onRollLatestDiscoveryEvent={handleRollLatestDiscoveryEvent}
                  onContinue={watchedResult && advancePlayback ? advancePlayback : handleContinueLatestDiscovery}
                  onPanelMountedChange={setLatestDiscoveryPanelMountedId}
                  onDiceSettledChange={handleRecentRollDiceSettledChange}
                />

                <BetrayalRecentRollReviewSurface
                  roll={core.recentRoll}
                  visible={shouldShowRecentRollReview && !continuousTraitRoll}
                  isMobileViewport={useViewportAnchoredHud}
                  isExorciseRollReview={isExorciseRollReview}
                  isEndgameExorciseRollReview={isEndgameExorciseRollReview}
                  canDismissByBackdrop={canDismissRecentRollByBackdrop}
                  effectiveLocale={effectiveLocale}
                  rerollSelection={recentRollRerollSelection}
                  actionSlot={
                    watchedRoll && advancePlayback
                      ? <BetrayalConfirmButton type="button" data-testid="betrayal-roll-continue"
                          onClick={advancePlayback}>{t("study.nextResult")}</BetrayalConfirmButton>
                      : rollModifierActionSlot ?? recentRollAcknowledgeActionSlot
                  }
                  actorLabel={
                    core.recentRoll
                      ? resolveRecentRollActorLabel(core.recentRoll) ?? ""
                      : ""
                  }
                  onDismiss={handleDismissRecentRoll}
                  onConfirmExorciseRollReview={handleConfirmExorciseRollReview}
                  onDiceSettledChange={handleRecentRollDiceSettledChange}
                  resultReadable={isCoreRecentRollReadable}
                />

                {isInlineDamageAllocationActive && pendingDamageAllocation ? (
                  <BetrayalDamageAllocationSurface
                    allocation={pendingDamageAllocation}
                    explorerName={pendingDamageExplorerName}
                    selectedTraitsCount={selectedDamageAllocationTraits.length}
                    onUndo={() => {
                      const last = selectedDamageAllocationTraits[selectedDamageAllocationTraits.length - 1];
                      if (last) handleAdjustDamageAllocationTrait(last, -1);
                    }}
                    resolvedDamageKind={
                      pendingDamageUsesBrooch
                        ? "general"
                        : pendingDamageAllocation.damageKind
                    }
                    reductionAmount={pendingDamageReductionAmount}
                    reductionSourceLabel={pendingDamageReductionSourceLabel}
                    sourceHasVisibleOwner={
                      damageAllocationSourceHasVisibleOwner
                    }
                    canUseBrooch={canUseBroochForPendingDamageAllocation}
                    usesBrooch={pendingDamageUsesBrooch}
                    canAct={isPendingDamageAllocationForViewer && !isVisualBusy}
                    ready={pendingDamageAllocationReady}
                    onToggleBrooch={handleToggleDamageAllocationBrooch}
                    onResolve={handleResolveDamageAllocation}
                  />
                ) : null}

                {shouldShowExploreDeclarationModal ? (
                  <BetrayalExploreDeclarationSurface
                    targetFloorLabel={resolveFloorLabel(
                      exploreDeclarationSlotFloor,
                    )}
                    isMobileViewport={useViewportAnchoredHud}
                    locale={effectiveLocale}
                    primaryCard={exploreDeclarationPrimaryCard}
                    canDeclareHolySymbolExplore={canDeclareHolySymbolExplore}
                    useHolySymbolForExplore={useHolySymbolForExplore}
                    canDeclareIdolExplore={canDeclareIdolExplore}
                    useIdolForExplore={useIdolForExplore}
                    canDeclareTraitorEventSkip={canDeclareTraitorEventSkip}
                    ignoreEventSymbolWithTraitorPower={
                      ignoreEventSymbolWithTraitorPower
                    }
                    onToggleHolySymbolExplore={handleToggleHolySymbolExplore}
                    onToggleIdolExplore={handleToggleIdolExplore}
                    onToggleTraitorEventSkip={handleToggleTraitorEventSkip}
                    onSelectNormalExplore={handleSelectNormalExploreDeclaration}
                    onCancel={handleCancelExploreDeclaration}
                    onConfirm={handleConfirmExploreDeclaration}
                  />
                ) : null}

                {renderedEventChoice && !isRoomRevealActive ? (
                  <BetrayalEventChoiceSurface
                    choice={continuousTraitRoll?.terminal
                      ? { ...renderedEventChoice, acceptLabel: t("board.roll.backToBoard") }
                      : renderedEventChoice}
                    isMobileViewport={useViewportAnchoredHud}
                    isResolvingTraitRoll={Boolean(continuousTraitRoll)}
                    disableTraitChoices={Boolean(continuousTraitRoll) && !canAdvanceContinuousTraitRoll}
                    rollActionSlot={rollModifierActionSlot}
                    isEventSymbolSkip={pendingEventChoiceIsEventSymbolSkip}
                    awaitsMapTargetClick={pendingEventAwaitsMapTargetClick}
                    targetInstructionEffect={pendingEventPreviewEffect}
                    hasMapTargetRooms={pendingEventTargetRooms.length > 0}
                    targetRoomSelected={Boolean(selectedEventTargetRoomId)}
                    hasResultPanel={pendingEventChoiceHasResultPanel}
                    latestDiscoveryVisual={latestDiscoveryVisual}
                    roll={continuousTraitRoll ? core.recentRoll : pendingEventChoiceRoll}
                    resultReadable={isCoreRecentRollReadable}
                    onDiceSettledChange={handleRecentRollDiceSettledChange}
                    rollActorLabel={
                      pendingEventChoiceRoll
                        ? resolveRecentRollActorLabel(pendingEventChoiceRoll)
                        : null
                    }
                    allTraitCheck={continuousTraitRoll ? core.recentAllTraitCheck : pendingEventChoiceAllTraitCheck}
                    traitChoices={continuousTraitRoll?.traitChoices ?? pendingEventTraitChoices}
                    selectedTrait={selectedEventTrait}
                    hasItemChoice={Boolean(pendingEventItemChoice)}
                    itemChoiceCards={pendingEventItemChoiceCards}
                    selectedCardId={selectedEventCardId}
                    showDamageChoice={shouldShowPendingEventDamageChoice}
                    damageChoice={pendingEventDamageChoice}
                    selectedDamageTraits={selectedEventDamageTraits}
                    explorer={core.currentExplorer}
                    phase={core.phase}
                    locale={effectiveLocale}
                    ready={continuousTraitRoll ? canAdvanceContinuousTraitRoll : pendingEventReady}
                    canDecline={pendingEventCanDecline}
                    showAcceptButton={continuousTraitRoll ? continuousTraitRoll.terminal : shouldShowPendingEventAcceptButton}
                    onSelectTrait={handleContinuousTraitSelection}
                    onSelectCard={handleSelectEventCard}
                    onAdjustDamageTrait={handleAdjustEventDamageTrait}
                    canIncrementDamageTrait={canIncrementEventDamageTrait}
                    onResolve={continuousTraitRoll?.terminal ? handleContinueLatestDiscovery : handleResolveEventChoice}
                  />
                ) : null}

                <BetrayalTableActionCueSurface
                  hidden={shouldHideTableChromeForBlockingOverlay}
                  forceVisible={useDogTrade}
                  phase={core.phase}
                  roomFocusLabel={
                    shouldShowRoomFocusTargetLabel && (!dustHauntTraitSelector || viewerPlayerId === core.currentPlayer)
                      ? (roomFocusState?.label ?? null)
                      : null
                  }
                  tradeStatusCueLabel={
                    tradeStatusCueState && !isTradeDraftActive && !selectedCorpseLootTarget
                      ? tradeStatusCueState.label
                      : null
                  }
                  dustHauntTraitSelector={playerID != null && viewerPlayerId === core.currentPlayer ? dustHauntTraitSelector : null}
                  jackKnowledgeTargets={jackKnowledgeTargets}
                  selectedJackKnowledgeTargetPlayerId={effectiveJackKnowledgeTarget?.playerId ?? null}
                  jackCircleSources={jackCircleSources}
                  selectedJackCircleSource={effectiveJackCircleSource?.value ?? null}
                  inventoryTargetRooms={
                    selectedInventoryUseEffectMode === "placeExplorer"
                      ? inventoryTargetRooms
                      : []
                  }
                  selectedInventoryTargetRoomId={selectedInventoryTargetRoomId}
                  rollTotalReplacementOptions={
                    selectedInventoryRollTotalReplacementEffect
                      ? selectedInventoryReplacementRollTotalOptions
                      : []
                  }
                  selectedInventoryReplacementRollTotal={
                    selectedInventoryReplacementRollTotal
                  }
                  selectedCorpseLootTarget={selectedCorpseLootTarget}
                  selectedCorpseLootCardId={selectedCorpseLootCardId}
                  maskTargetTokens={
                    selectedCardNeedsTargetRoom ? maskTargetTokens : []
                  }
                  maskTargetRooms={
                    selectedCardNeedsTargetRoom ? maskTargetRooms : []
                  }
                  activeMaskTargetTokenId={activeMaskTargetTokenId}
                  selectedMaskTargetRoomIdsByTokenId={
                    selectedMaskTargetRoomIdsByTokenId
                  }
                  onSelectDustHauntTrait={handleSelectDustHauntTrait}
                  onSelectJackKnowledgeTarget={setSelectedJackKnowledgeTarget}
                  onSelectJackCircleSource={setSelectedJackCircleSource}
                  onSelectInventoryReplacementRollTotal={
                    handleSelectInventoryReplacementRollTotal
                  }
                  onSelectCorpseLootCard={(cardId) =>
                    setPreviewState((previousState) => ({
                      ...previousState,
                      selectedCorpseLootCardId: cardId,
                      tradeSelectionTouched: true,
                    }))
                  }
                />

                <BetrayalRoomMapSurface
                  flatRooms={flatRooms}
                  discoveryShot={shouldShowLatestDiscoverySurface && !renderedEventChoice && shouldShowLatestDiscoveryCardFace}
                  rollShot={shouldShowRecentRollReview && !continuousTraitRoll}
                  sceneTutorialCommands={isTutorialActive
                    ? tutorialStep?.allowedCommands ?? (tutorialStep?.infoStep ? [] : undefined)
                    : undefined}
                  sceneTutorialTargets={isTutorialActive ? tutorialStep?.allowedTargets : undefined}
                  selectedSceneMonsterMoveId={previewState.selectedMonsterMoveMonsterId}
                  eventEntries={getEventStreamEntries(G)}
                  banishedRoll={baseCore.endgameResult?.hauntId === "mummy-rampage"
                    && baseCore.endgameResult.outcome === "survivors"
                    && (isCoreRecentRollReadable || confirmedExorciseRollId === core.recentRoll?.id)
                    ? core.recentRoll?.id : undefined}
                  combatMotion={combatMotion}
                  rollbackRevision={rollbackRevision}
                  onSceneMovementStart={beginVisualSequence}
                  onSceneMovementEnd={endVisualSequence}
                  onRoomRevealActivity={setRoomRevealActive}
                  onSceneMovementPresented={handleSceneMovementPresented}
                  onPresentationReadyChange={setIsRoomViewportReady}
                  core={core}
                  locale={effectiveLocale}
                  matchData={matchData}
                  roomGridRef={roomGridRef}
                  selectedFloor={selectedRoomMapFloor}
                  watchedPlayer={watchingAi && !isExclusiveMonsterTurnForCurrentPlayer ? core.currentPlayer : undefined}
                  manualCameraOwned={roomMapManualCameraOwned}
                  onManualCameraInteraction={claimRoomMapManualCameraOwnership}
                  upperFloor={upperRoomMapFloor ?? null}
                  lowerFloor={lowerRoomMapFloor ?? null}
                  upperFloorHasSelectionTarget={
                    upperRoomMapFloorHasSelectionTarget
                  }
                  lowerFloorHasSelectionTarget={
                    lowerRoomMapFloorHasSelectionTarget
                  }
                  hasCrossFloorMoveTargets={hasCrossFloorMoveTargets}
                  hasCrossFloorRoomSelectionTargets={
                    hasCrossFloorRoomSelectionTargets
                  }
                  preparing={!!opening || endingCoversTable}
                  hiddenTableChrome={!!opening || shouldHideTableChromeForBlockingOverlay}
                  visibleRooms={visibleMapRooms}
                  roomCanvasLayout={roomCanvasLayout}
                  roomCanvasTransformStyle={roomCanvasTransformStyle}
                  roomCanvasWidth={roomCanvasWidth}
                  roomCanvasHeight={roomCanvasHeight}
                  roomMapFitInsets={roomMapFitInsets}
                  isHauntTargetingMode={isHauntTargetingMode}
                  roomFocusPanTarget={roomFocusPanTarget}
                  roomFocusPanInstructionKey={roomFocusPanInstructionKey}
                  roomFocusPanMode={roomFocusPanMode}
                  attackLineOfSightSegments={attackLineOfSightSegments}
                  roomOccupants={roomOccupants}
                  roomMonsters={roomMonsters}
                  visibleHauntTokensByRoomId={visibleHauntTokensByRoomId}
                  movingGirlTokenId={movingGirlTokenId}
                  girlTransferId={visualTransition?.worldMarkerTargetId ? visualTransition.id : undefined}
                  girlTransferTarget={visualTransition?.worldMarkerTargetId}
                  onGirlTransferComplete={finishBetrayalVisualTransition}
                  movingExplorerPlayerId={movingExplorerPlayerId}
                  movingMonsterId={movingMonsterId}
                  activeHauntTargetGuide={activeHauntTargetGuide}
                  hauntActionKind={hauntActionContext?.actionKind}
                  canPickUpMummyGirlRoomId={
                    mummyPendingReward || core.pendingDamageAllocation ? null : canPickUpMummyGirlRoomId
                  }
                  moveTargetRoomIds={moveTargetRoomIds}
                  skeletonKeyMoveTargetRoomIds={skeletonKeyMoveTargetRoomIds}
                  moveCostByRoomId={moveCostByRoomId}
                  moveKindByRoomId={moveKindByRoomId}
                  explorableRoomSlotIds={explorableRoomSlotIds}
                  interactionMode={previewState.interactionMode}
                  selectedInventoryUseEffectMode={
                    selectedInventoryUseEffectMode
                  }
                  inventoryTargetRooms={inventoryTargetRooms}
                  selectedInventoryTargetRoomId={selectedInventoryTargetRoomId}
                  pendingEventTargetRooms={pendingEventTargetRooms}
                  selectedEventTargetRoomId={selectedEventTargetRoomId}
                  maskTargetRooms={maskTargetRooms}
                  maskTargetTokens={maskTargetTokens}
                  activeMaskTargetTokenId={activeMaskTargetTokenId}
                  selectedMaskTargetRoomIdsByTokenId={
                    selectedMaskTargetRoomIdsByTokenId
                  }
                  isDynamiteRoomTargetingMode={isDynamiteRoomTargetingMode}
                  dynamiteTargetRoomIds={dynamiteTargetRoomIds}
                  isHelpingHandsTrollHandMoveMode={
                    isHelpingHandsTrollHandMoveMode
                  }
                  helpingHandsTrollMoveTargetRoomIds={
                    selectedHelpingHandsTrollHandMoveEntry?.targetRoomIds ??
                    null
                  }
                  helpingHandsTrollMoveMonsterName={
                    selectedHelpingHandsTrollHandMoveEntry?.monster.name ?? null
                  }
                  isMonsterMoveMode={isMonsterMoveMode}
                  monsterMoveTargetRoomIds={
                    selectedMonsterMoveEntry?.targetRoomIds ?? null
                  }
                  monsterMoveMonsterName={
                    selectedMonsterMoveEntry?.monster.name ?? null
                  }
                  isBloodFromStoneSetupPlacementMode={
                    isBloodFromStoneSetupPlacementMode
                  }
                  bloodFromStoneSetupCandidateRoomIds={
                    bloodFromStoneSetupCandidateRoomIds
                  }
                  selectedBloodFromStoneStoneCherubRoomIds={
                    selectedBloodFromStoneStoneCherubRoomIds
                  }
                  bloodFromStoneSetupPlacementCountByRoomId={
                    selectedBloodFromStoneStoneCherubRoomCountByRoomId
                  }
                  bloodFromStoneSetupPendingPlayerChoiceCount={
                    bloodFromStoneSetupPlacementPlan.pendingPlayerChoiceCount
                  }
                  pendingRoomPlacementPreview={pendingRoomPlacementPreview}
                  pendingEventFocusesMapTarget={pendingEventFocusesMapTarget}
                  tutorialMapTargetRoomId={tutorialMapTargetRoomId}
                  tutorialHighlightTarget={
                    tutorialStep?.highlightTarget ?? null
                  }
                  roomFocusState={roomFocusState}
                  isTradeOrLootTargetSelectionActive={
                    isTradeOrLootTargetSelectionActive
                  }
                  activeTradeTargets={activeTradeTargets}
                  corpseLootTargets={corpseLootTargets}
                  healTargetExplorers={healTargetExplorers}
                  dustTargetPlayerIds={dustTargetPlayerIds}
                  magicCameraPhotoTargetPlayerIds={
                    magicCameraPhotoTargetPlayerIds
                  }
                  helpingHandsTrollHandAttackTargetPlayerIds={
                    helpingHandsTrollHandAttackTargetPlayerIds
                  }
                  selectedMonsterAttackTargetPlayerIds={
                    selectedMonsterAttackTargetPlayerIds
                  }
                  heroAttackTargetPlayerIds={heroAttackTargetPlayerIds}
                  isDustAttackTargetingMode={isDustAttackTargetingMode}
                  isDustSicknessExchangeMode={isDustSicknessExchangeMode}
                  isHeroAttackTargetingMode={isHeroAttackTargetingMode}
                  selectedTradeTargetPlayerId={selectedTradeTargetPlayerId}
                  selectedCorpseLootTargetPlayerId={
                    selectedCorpseLootTargetPlayerId
                  }
                  selectedInventoryTargetPlayerId={
                    selectedInventoryTargetPlayerId
                  }
                  selectedPreviewTradeTargetPlayerId={
                    previewState.selectedTradeTargetPlayerId
                  }
                  selectedDustTargetPlayerId={selectedDustTargetPlayerId}
                  visibleFeedback={
                    visibleBoardResultFeedback?.kind === "heal"
                      ? {
                          kind: "heal",
                          targetName: visibleBoardResultFeedback.targetName,
                          traitSummary: visibleBoardResultFeedback.traitSummary,
                          traitCount: visibleBoardResultFeedback.traitCount,
                        }
                      : null
                  }
                  traitChangeFeedbackByPlayerId={traitChangeFeedbackByPlayerId}
                  helpingHandsMovableTrollHandIds={
                    mapMonsterSelectionEligibility.canSelectHelpingHandsMonsterMoveMonster
                      ? helpingHandsMovableTrollHandIds
                      : new Set<string>()
                  }
                  monsterMovableIds={
                    mapMonsterSelectionEligibility.canSelectMonsterMoveMonster
                      ? monsterMovableIds
                      : new Set<string>()
                  }
                  isMonsterAttackMode={isMonsterAttackMode}
                  monsterAttackableIds={monsterAttackableIds}
                  isBloodFromStonePeekabooMode={isBloodFromStonePeekabooMode}
                  bloodFromStonePeekabooSameRoomMonsterIds={
                    bloodFromStonePeekabooSameRoomMonsterIds
                  }
                  bloodFromStonePeekabooLineOfSightMonsterIds={
                    bloodFromStonePeekabooLineOfSightMonsterIds
                  }
                  selectedMonsterAttackSourceId={selectedMonsterAttackSourceId}
                  selectedPeekabooSameRoomMonsterId={
                    previewState.selectedPeekabooSameRoomMonsterId
                  }
                  monsterStatusById={monsterStatusById}
                  resolveMonsterRelationToExplorer={(
                    monsterId,
                    explorerPlayerId,
                  ) =>
                    resolveBetrayalMonsterRelationToExplorer(
                      core,
                      monsterId,
                      explorerPlayerId,
                    )
                  }
                  attackImpactPresentationKey={attackImpactPresentationKey}
                  pendingRoomPlacementFailureText={
                    pendingRoomPlacementFailureText
                  }
                  selectedRoomOrientationOption={selectedRoomOrientationOption}
                  selectedRoomOrientationTurns={selectedRoomOrientationTurns}
                  pendingRoomPlacementAdjustmentText={
                    pendingRoomPlacementAdjustmentText
                  }
                  pendingRoomTileAdjustmentOptions={
                    pendingRoomTileAdjustmentOptions
                  }
                  selectedRoomTileAdjustmentOption={
                    selectedRoomTileAdjustmentOption
                  }
                  onSelectEventTargetRoom={handleSelectEventTargetRoom}
                  onSelectBloodFromStoneSetupPlacementRoom={
                    handleSelectBloodFromStoneSetupPlacementRoom
                  }
                  onSelectInventoryTargetRoom={handleSelectInventoryTargetRoom}
                  onSelectMaskTargetRoom={handleSelectMaskTargetRoom}
                  onDynamiteRoomAttack={handleDynamiteRoomAttack}
                  onMoveHelpingHandsTrollHandToRoom={
                    handleHelpingHandsTrollHandMoveToRoom
                  }
                  onMoveMonsterToRoom={handleMoveMonsterToRoom}
                  onSelectRoomFocusAction={handleUseAction}
                  onPrepareExploreRoom={handlePrepareExploreRoom}
                  onMoveToRoom={handleMoveToRoom}
                  onOpenRoomPreview={setRoomPreviewId}
                  onSelectExplorerTarget={handleSelectExplorerTarget}
                  onOpenExplorerDetails={openExplorerDetails}
                  movableExplorerPlayerId={mapObjectInteraction.canSelectExplorer ? core.currentExplorer.playerId : null}
                  attackPreview={!isTutorialMode && !isGameOver && !shouldHideTableChromeForBlockingOverlay &&
                    !hasPendingMapDecision && !isVisualBusy && !hasTradeDraftSelection &&
                    previewState.interactionMode === "default" && !previewState.hauntTargetingActionKind &&
                    !selectedInventoryCard && attackDeclarationTargetPlayerIds.traitorPlayerId &&
                    mapObjectInteraction.dockActions.some(item => item.id === "attackTraitor" && !item.disabled)
                    ? { playerId: attackDeclarationTargetPlayerIds.traitorPlayerId, select: actionHandlerMap.attackTraitor }
                    : undefined}
                  onToggleExplorerMove={handleMoveAction}
                  canDirectMove={mapObjectInteraction.canMoveToRoom}
                  canShowPassiveMoveTargets={mapObjectInteraction.canSelectExplorer}
                  canDirectExplore={mapObjectInteraction.canExplore}
                  onSelectMonsterTarget={handleSelectMonsterTarget}
                  onSelectHelpingHandsTrollHandMoveMonster={
                    handleSelectHelpingHandsTrollHandMoveMonster
                  }
                  onSelectMonsterMoveMonster={handleSelectMonsterMoveMonster}
                  onSelectMonsterAttackMonster={
                    handleSelectMonsterAttackMonster
                  }
                  onOpenMonsterDetails={openMonsterDetails}
                  onPickUpMummyGirl={handleHauntPrimaryAction}
                  onRotateRoomPlacement={handleRotateRoomPlacement}
                  onCancelRoomPlacement={handleCancelRoomPlacement}
                  onConfirmRoomPlacement={handleConfirmRoomPlacement}
                  onSelectRoomTileAdjustment={handleSelectRoomTileAdjustment}
                  onSelectFloor={handleSelectRoomMapFloor}
                />
                <BetrayalTopPromptStackSurface
                  enabled={
                    !isEndgameExorciseRollReview &&
                    !shouldHideTableChromeForBlockingOverlay &&
                    shouldShowTopPromptStack
                  }
                  dustProgressItems={visibleDustProgressItems}
                  showDustProgress={shouldShowDustProgressPrompt}
                  dustProgressDimmed={Boolean(activeHauntTargetGuide)}
                  activeHauntCaseLabel={activeHauntCaseLabel}
                  activeHauntTitle={activeHauntTitle}
                  showTradeFlowPrompt={shouldShowTradeFlowPrompt}
                  tradeAgreementState={tradeAgreementState}
                  tradeBannerStatusText={tradeBannerStatusText}
                  mummyStealResult={mummyStealResult}
                  mummyReward={
                    mummyPendingReward
                      ? {
                          isChooser: isMummyRewardChooser,
                          chooserTargetName: mummyRewardDefenderName,
                          waitingPlayerName: mummyRewardControllerName,
                          damage: mummyPendingReward.damageToHero,
                          unavailableStealTargetCount:
                            mummyUnavailableStealTargetCount,
                        }
                      : null
                  }
                  helpingHandsReward={
                    helpingHandsPendingReward
                      ? {
                          isChooser: isHelpingHandsRewardChooser,
                          chooserTargetName: helpingHandsRewardDefenderName,
                          waitingPlayerName: helpingHandsRewardAttackerName,
                          damage: helpingHandsPendingReward.damageToDefender,
                        }
                      : null
                  }
                  helpingHandsMonsterTurnStatus={
                    shouldShowHelpingHandsMonsterTurnStatus
                      ? {
                          active: helpingHandsMonsterTurnStatus.active,
                          controllerName: helpingHandsMonsterControllerName,
                        }
                      : null
                  }
                  showHelpingHandsTrollAttack={
                    shouldShowHelpingHandsTrollAttackBanner
                  }
                  helpingHandsTrollAttackTargetName={
                    helpingHandsTrollHandAttackTargetName
                  }
                />

                {core.phase !== "endgame" &&
                (visibleActionItems.length > 0 || Boolean(viewerPlayerId && core.scenarioRuntime.uponReflection?.hintedEvents.some((hint) => hint.targetPlayerId === viewerPlayerId))) &&
                !isEndgameExorciseRollReview &&
                !renderedEventChoice &&
                !pendingRoomPlacementPreview &&
                !isInlineDamageAllocationActive &&
                !shouldHideTableChromeForBlockingOverlay ? (
                  <BetrayalHudRegion
                    portal={useViewportAnchoredHud}
                    scale={viewportHudScale}
                    viewportHeight={runtimeViewport.height}
                  >
                    <div
                      data-testid="betrayal-action-rail"
                      className="pointer-events-none absolute inset-x-0 bottom-1 z-50 flex flex-col items-center justify-end gap-0.5"
                    >
                    <BetrayalMirrorHauntSurface
                      core={core}
                      viewerPlayerId={isEndgameSpectator ? null : viewerPlayerId}
                      explorers={allExplorers}
                      canAct={!isVisualBusy && !hasPendingMapDecision && !shouldPauseHauntBoardActions}
                      onHint={(eventName, targetPlayerId) => dispatchCommand(BETRAYAL_COMMANDS.GIVE_MIRROR_HINT, { eventName, targetPlayerId })}
                      onBreakCurse={(trait, omenId) => dispatchCommand(BETRAYAL_COMMANDS.BREAK_MIRROR_CURSE, { trait, omenId })}
                    />
                    {isMummyRewardChooserVisible ? (
                      <BetrayalMummyRewardActionsSurface
                        damage={mummyPendingReward!.damageToHero}
                        stealableCards={mummyStealableCards}
                        defenderName={mummyRewardDefenderName}
                        onResolveDamage={() =>
                          handleResolveMummyAttackReward("damage")
                        }
                        onStealCard={(cardId) =>
                          handleResolveMummyAttackReward("steal", cardId)
                        }
                      />
                    ) : null}
                    {isHelpingHandsRewardChooserVisible ? (
                      <BetrayalHelpingHandsRewardActionsSurface
                        damage={helpingHandsPendingReward!.damageToDefender}
                        stealableCards={helpingHandsStealableCards}
                        onResolveDamage={() =>
                          handleResolveHelpingHandsAttackReward("damage")
                        }
                        onStealCard={(cardId) =>
                          handleResolveHelpingHandsAttackReward("steal", cardId)
                        }
                      />
                    ) : null}
                    {!mummyPendingReward &&
                    !helpingHandsPendingReward &&
                    !pendingTradeAgreement &&
                    !pendingSicknessExchange &&
                    !isDustSicknessExchangeMode &&
                    !activeHauntTargetGuide &&
                    helpingHandsVisibleTrollHandAttackOptions.length > 0 ? (
                      <BetrayalHelpingHandsTrollAttackActionsSurface
                        attackOptions={
                          helpingHandsVisibleTrollHandAttackOptions
                        }
                        attackTargetsByOptionId={
                          helpingHandsTrollHandAttackTargetsByOptionId
                        }
                        trollHandIds={
                          helpingHandsMonsterTurnStatus.trollHandIds
                        }
                        onAttack={handleHelpingHandsTrollHandAttack}
                      />
                    ) : null}
                    {pendingSicknessExchange ? (
                      <BetrayalSicknessExchangeBannerSurface
                        isPendingForViewer={isPendingSicknessForViewer}
                        isPendingFromViewer={isPendingSicknessFromViewer}
                        instructionText={tradeInstructionText}
                        targetStepText={sicknessExchangeTargetStepText}
                        acceptLabel={t("board.status.sicknessExchangeAccept")}
                        declineLabel={t("board.status.sicknessExchangeDecline")}
                        waitingLabel={t("board.status.tradeStepAgree")}
                        onAccept={() => handleResolveSicknessExchange(true)}
                        onDecline={() => handleResolveSicknessExchange(false)}
                      />
                    ) : null}
                    {!isDustSicknessExchangeMode && !isHauntTargetingMode &&
                      !isMummyRewardChooserVisible && !isHelpingHandsRewardChooserVisible && (
                      <DecisionSlip
                        exchange={pendingTradeAgreement && (isPendingTradeFromViewer || isPendingTradeForViewer) ? {
                          partner: (isPendingTradeForViewer ? pendingTradeRequester : pendingTradeTarget)?.displayName,
                          give: isPendingTradeForViewer ? pendingTradeReturnText : pendingTradeGiveText,
                          receive: isPendingTradeForViewer ? pendingTradeGiveText : pendingTradeReturnText,
                          committed: true,
                        } : isTradeDraftActive && (selectedTradeTarget || hasTradeDraftSelection) ? {
                          partner: selectedTradeTargetName ?? undefined,
                          give: selectedTradeGiveText, receive: selectedTradeReturnText, committed: false,
                        } : null}
                        item={isTradeDraftActive
                          ? actionInventoryCards.find(card => selectedTradeGiveCardIds.length === 1 && card.id === selectedTradeGiveCardIds[0])
                          : selectedInventoryCard ?? actionInventoryCards.find(card => card.id === selectedAttackWeaponCardId)}
                        onInspect={setInventoryPreviewCardId} onCancel={clearCardChoice}
                      />
                    )}
                    {shouldShowTradeActionPanel ? (
                      <BetrayalTradeActionPanelSurface
                        instructionText={tradeInstructionText}
                        targetStepText={tradeFlowTargetStepText}
                        showInlineTradeConfirm={shouldShowInlineTradeConfirm}
                        showTradeAgreementActions={Boolean(
                          pendingTradeAgreement && isPendingTradeForViewer,
                        )}
                        requestLabel={t("board.status.tradeFlowRequest")}
                        acceptLabel={t("board.status.tradeAgreementAccept")}
                        declineLabel={t("board.status.tradeAgreementDecline")}
                        onRequest={handleTradeAction}
                        onAccept={() => handleResolveTradeAgreement(true)}
                        onDecline={() => handleResolveTradeAgreement(false)}
                      />
                    ) : null}
                    {visibleActionDisabledReason ? (
                      <div
                        data-testid="betrayal-action-disabled-reason-visible"
                        className="pointer-events-none flex max-w-[520px] items-center gap-2 rounded-[6px] border border-[rgba(240,193,162,0.44)] bg-[rgba(57,30,22,0.78)] px-3 py-1 text-[12px] font-semibold tracking-[0.04em] text-[#f0c1a2] shadow-[0_10px_22px_rgba(0,0,0,0.22)]"
                      >
                        <span>{visibleActionDisabledReason}</span>
                      </div>
                    ) : null}
                    {roomEndTurnEffectHint ? (
                      <div
                        data-testid="betrayal-room-end-turn-effect-hint"
                        className="pointer-events-none flex max-w-[520px] items-center gap-2 rounded-[6px] border border-[#b66b36] bg-[rgba(55,24,15,0.78)] px-3 py-1 text-[12px] font-semibold tracking-[0.04em] text-[#ffd59a] shadow-[0_10px_22px_rgba(0,0,0,0.22)]"
                      >
                        <Hourglass size={15} strokeWidth={2.4} />
                        <span className="text-[#ffe0aa]">
                          {roomEndTurnEffectHint.title}
                        </span>
                        <span className="text-[#eebd82]">
                          {roomEndTurnEffectHint.detail}
                        </span>
                      </div>
                    ) : null}
                    {!isMummyRewardChooserVisible &&
                    !isHelpingHandsRewardChooserVisible ? (
                      <div className="pointer-events-auto relative flex min-h-[48px] w-full items-end justify-center gap-3"
                        data-resolving={Boolean(shouldShowTradeActionPanel || shouldShowLatestDiscoverySurface || shouldShowRecentRollReview || renderedEventChoice || pendingDamageAllocation)}>
                        <BetrayalActionDockSurface
                          actions={shouldShowInlineTradeConfirm
                            ? mapObjectInteraction.dockActions.filter(action => action.id !== "endTurn")
                            : mapObjectInteraction.dockActions}
                          phase={core.phase}
                          recommendedAction={core.recommendedAction}
                          interactionMode={previewState.interactionMode}
                          hauntActionKind={hauntActionContext?.actionKind}
                          hauntTargetingActionKind={
                            previewState.hauntTargetingActionKind
                          }
                          hasActiveHauntTargetGuide={Boolean(
                            activeHauntTargetGuide,
                          )}
                          hasSelectedInventoryCard={Boolean(
                            selectedInventoryCard,
                          )}
                          hasRoomEndTurnEffect={Boolean(roomEndTurnEffectHint)}
                          isBloodFromStoneSetupPlacementMode={
                            isBloodFromStoneSetupPlacementMode
                          }
                          isDustSicknessExchangeMode={isDustSicknessExchangeMode}
                          isHauntTargetingMode={isHauntTargetingMode}
                          hideTradeAction={shouldShowInlineTradeConfirm}
                          actionCueText={actionCueText}
                          actionHandlers={actionHandlerMap}
                        />
                      </div>
                    ) : null}
                    </div>
                  </BetrayalHudRegion>
                ) : null}
              </article>
            </section>

            <BetrayalHudRegion
              portal={useViewportAnchoredHud}
              scale={viewportHudScale}
              viewportHeight={runtimeViewport.height}
            >
              <section
                ref={statusRailRef}
                data-testid="betrayal-status-rail"
                className={`no-scrollbar pointer-events-auto absolute max-h-[calc(100%-84px)] right-3 top-3 z-40 flex w-[216px] min-h-0 flex-col gap-2 overflow-y-auto px-1 py-1 ${
                  shouldHideTableChromeForBlockingOverlay
                    ? "hidden"
                    : activeHauntTargetGuide
                      ? "opacity-[0.72]"
                      : ""
                }`}
              >
              <BetrayalDeckStatusRailSurface
                deckItems={deckItems}
                discardItems={discardItems}
                hauntRisk={hauntRisk}
                hauntRiskTrack={hauntRiskTrack}
                highlightedDeckKind={core.highlightedDeckKind}
                hauntRiskTrackAsset={ASSETS.ui.hauntRiskTrack}
                locale={effectiveLocale}
              />

              <article className="bg-transparent pt-1">
                <BetrayalReferenceQuickActionsSurface
                  showScenarioReferenceButton={
                    !shouldHideTableChromeForBlockingOverlay
                  }
                  dimScenarioReferenceButton={Boolean(activeHauntTargetGuide)}
                  scenarioReferenceAccessibleLabel={
                    scenarioReferenceAccessibleLabel
                  }
                  scenarioReferenceButtonLabel={scenarioReferenceButtonLabel}
                  currentExplorerRoomId={core.currentExplorer.roomId}
                  onOpenScenarioReference={openScenarioReference}
                  onOpenReferenceCards={openReferenceCards}
                  flatRooms={flatRooms}
                  onToggleRoomView={toggleRoomView}
                  onFocusSelfRoom={handleFocusSelfRoom}
                />
                <details className="mt-3" open={!monsterMoveTargetRooms?.length}>
                  <summary className="cursor-pointer text-right text-xs tracking-widest text-[#d8bc86]">
                    {t("board.hud.teammatesLabel")}
                  </summary>
                  <div className="mt-2 grid gap-1.5">
                    <BetrayalTeammateListSurface
                      variant="sidebar"
                      explorers={allExplorers.filter(explorer => explorer.playerId !== viewerExplorer.playerId)}
                      rooms={core.rooms}
                      currentExplorerRoomId={viewerExplorer.roomId}
                      observedExplorerPlayerId={observedExplorer.playerId}
                      activeTradeTargets={activeTradeTargets}
                      corpseLootTargets={corpseLootTargets}
                      isTradeOrLootTargetSelectionActive={viewerPlayerId === core.currentPlayer && isTradeOrLootTargetSelectionActive}
                      dogTradeTargets={dogTradeTargets}
                      healTargetPlayerIds={healTargetPlayerIdSet}
                      selectedHealTargetPlayerId={selectedInventoryTargetPlayerId}
                      dustTargetPlayerIds={dustTargetPlayerIds}
                      magicCameraPhotoTargetPlayerIds={
                        magicCameraPhotoTargetPlayerIds
                      }
                      phantomPhotographerTargetPlayerIds={
                        phantomPhotographerTargetPlayerIds
                      }
                      selectedMonsterAttackTargetPlayerIds={
                        selectedMonsterAttackTargetPlayerIds
                      }
                      helpingHandsTrollHandAttackTargetPlayerIds={
                        helpingHandsTrollHandAttackTargetPlayerIds
                      }
                      heroAttackTargetPlayerIds={heroAttackTargetPlayerIds}
                      knowledgeOfJackPlayerIds={
                        core.scenarioRuntime.knowledgeOfJackPlayerIds
                      }
                      isDustSicknessExchangeMode={isDustSicknessExchangeMode}
                      isHeroAttackTargetingMode={isHeroAttackTargetingMode}
                      isDustAttackTargetingMode={isDustAttackTargetingMode}
                      hauntActionKind={hauntActionContext?.actionKind}
                      hauntActionTargetPlayerId={
                        activeHauntTargetGuide?.playerId ?? null
                      }
                      selectedTradeTargetPlayerId={selectedTradeTargetPlayerId}
                      selectedCorpseLootTargetPlayerId={
                        selectedCorpseLootTargetPlayerId
                      }
                      selectedPreviewTradeTargetPlayerId={
                        previewState.selectedTradeTargetPlayerId
                      }
                      selectedDustTargetPlayerId={selectedDustTargetPlayerId}
                      locale={effectiveLocale}
                      matchData={matchData}
                      onSelectTarget={handleSelectExplorerTarget}
                      onObserveExplorer={handleObserveExplorer}
                    />{" "}
                  </div>
                </details>
                <div className="sr-only" data-testid="betrayal-activity-list">
                  {earlierLogEntries.length > 0 ? (
                    earlierLogEntries.map((entry) => (
                      <span key={entry.id}>{entry.text}</span>
                    ))
                  ) : (
                    <span>{t("board.activity.earlierEmpty")}</span>
                  )}
                </div>
              </article>
              </section>
            </BetrayalHudRegion>
          </main>

          <BetrayalReferenceOverlaySurface
            referenceOpen={referenceOpen}
            scenarioReaderOpen={scenarioReaderOpen}
            isReferenceScenarioOpeningStage={isReferenceScenarioOpeningStage}
            currentReferencePage={currentReferencePage}
            referenceFallbackAsset={ASSETS.playerReference.front}
            effectiveLocale={effectiveLocale}
            scenarioReaderScope={scenarioReaderScope}
            scenarioReaderScopeLabel={scenarioReaderScopeLabel}
            activeHauntCaseLabel={activeHauntCaseLabel}
            activeHauntTitle={activeHauntTitle}
            referenceScenarioBookSpreadCount={referenceScenarioBookSpreadCount}
            referenceScenarioReaderProgressLabel={
              referenceScenarioReaderProgressLabel
            }
            dossierId={activeHauntDossier.id}
            referenceScenarioOpeningSection={referenceScenarioOpeningSection}
            referenceScenarioTurnDirection={referenceScenarioTurnDirection}
            referenceScenarioTurnSnapshot={referenceScenarioTurnSnapshot}
            pages={referenceScenarioPages}
            referenceScenarioLeftPage={referenceScenarioLeftPage}
            referenceScenarioRightPage={referenceScenarioRightPage}
            canTurnReferenceScenarioBack={canTurnReferenceScenarioBack}
            canTurnReferenceScenarioForward={canTurnReferenceScenarioForward && canEnterReferenceScenarioBook}
            onClose={closeReferenceOverlay}
            onToggleReferenceSide={toggleReferenceSide}
            onReferenceScenarioTurn={handleReferenceScenarioTurn}
            onScenarioTurnComplete={handleReferenceScenarioTurnComplete}
          />
          <BetrayalPreviewOverlaySurface
            previewRoom={previewRoom}
            previewRoomVisual={previewRoomVisual}
            previewInventoryCard={previewInventoryCard}
            deckAssets={ASSETS.deck}
            traitAssets={ASSETS.trait}
            locale={effectiveLocale}
            onCloseRoomPreview={() => setRoomPreviewId(null)}
            onCloseInventoryPreview={() => setInventoryPreviewCardId(null)}
          />

        </div>
        {visualTransition ? (
          <BetrayalVisualTransitionLayer
            transition={visualTransition}
            onComplete={finishBetrayalVisualTransition}
          />
        ) : null}
        {core.phase === "endgame" ? (
          <EndgameScreen
            onFilmCoverChange={setEndingCoversTable}
            core={core}
            viewerPlayerId={isEndgameSpectator ? null : viewerPlayerId}
            matchData={matchData}
            effectiveLocale={effectiveLocale}
            rematch={endgameRematchAction}
            onBackToLobby={handleEndgameBackToLobby}
          />
        ) : null}
      </div>
      </PreparedStage.Provider>
      </PublicTraitor.Provider>
    </UndoProvider>
  );
}
