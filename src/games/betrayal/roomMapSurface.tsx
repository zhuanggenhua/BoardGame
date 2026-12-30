import React from "react";
import { AnimatePresence } from "framer-motion";
import { BetrayalFloorScene } from "./floorSceneSurface";
import { useReducedMotionPreference } from "../../hooks/ui/useReducedMotionPreference";
import type { EventStreamEntry } from "../../engine/types";
import { FallSection } from "./manor/FallSection";
import { useSceneMovement } from "./useSceneMovement";
import { Search } from "lucide-react";
import { useTranslation } from "react-i18next";

import { lowerStoreys } from "./manor/layout";
import { BetrayalRoomViewport } from "./threeRoomViewportSurface";
import { resolveCarriedGirlMarker, type GirlMarkerTransfer, type SceneCombatMotion, type SceneFigureAsset, type SceneMarker, type ScenePath } from "./threeRoomScene";
import { BETRAYAL_VISUAL_TRANSITION_DURATION_MS } from "./visualTiming";
import { BETRAYAL_COMMANDS } from "./commands";
import { GIRL_ROOM_SLOT, resolveRoomEntitySlots } from "./roomEntitySceneModel";
import mummyGirlGlyph from "./mummyGirlGlyph.svg";
import { resolveBetrayalRoomSceneSprites, resolveBetrayalEntitySceneSprites } from "./roomSceneModel";
import type { ZoomPanViewportFitInsets } from "../../components/game/framework/ZoomPanViewport";
import type { EntityRelation } from "../../engine/primitives";
import type { MatchPlayerInfo } from "../../engine/transport/protocol";
import type {
  BetrayalCore,
  BetrayalExplorerSummary,
  BetrayalMonsterStatusKind,
  BetrayalMonsterSummary,
  BetrayalRoomEdge,
  BetrayalRoomNode,
  BetrayalRoomPlacementPreview,
  BetrayalRoomTileAdjustmentOption,
} from "./game";
import type { RoomOrientationTurns } from "./roomMapModel";
import type { BetrayalAttackLineOfSightSegment } from "./attackLineOfSightPresentation";
import { BetrayalAttackLineOfSightOverlay } from "./attackLineOfSightSurface";
import {
  resolveAttackImpactByPlayerId,
  type BetrayalAttackImpactState,
} from "./attackImpactPresentation";
import type { BetrayalTraitDelta } from "./activityPresentation";
import { getAllExplorers } from "./explorerReadModel";
import { inferMonsterDefinitionId } from "./monsterReadModel";
import type { BetrayalHauntTokenInstanceSummary } from "./hauntTokenModel";
import {
  FLOOR_TONE,
  resolveOppositeRoomEdge,
  resolveRoomTileStyle,
  resolveRoomCenterPoint,
  type RoomCanvasLayout,
} from "./roomMapModel";
import type { BetrayalMapMoveKind } from "./movementReadModel";
import { resolveBetrayalMapMoveReachSegments } from "./movementMapPresentation";
import {
  resolveRoomEdgeMarkerClass,
  resolveRoomIdentityPresentation,
} from "./roomPresentation";
import { BetrayalRoomMarkerLayerSurface } from "./roomMarkerSurface";
import { BetrayalRoomEntityLayerSurface } from "./roomEntityLayerSurface";
import {
  BetrayalRoomPlacementFailureBanner,
  BetrayalRoomPlacementSurface,
} from "./roomPlacementSurface";
import { BetrayalRoomFloorSwitcherSurface } from "./roomFloorSwitcherSurface";

export type BetrayalRoomMapHauntTargetGuide = {
  kind: "room" | "explorer" | "monster";
  roomId: string | null;
  playerId?: string;
  monsterId?: string;
  targetName: string;
  cue: string;
};

export type BetrayalRoomMapMaskTarget = {
  id: string;
  kind: "explorer" | "monster";
  name?: string;
};

type BetrayalRoomMapFocusState = {
  actionKind: string;
  roomId?: string | null;
  label?: string | null;
  commandType?: string | null;
};

type BetrayalRoomMapHealFeedback = {
  kind: "heal";
  targetName: string | null;
  traitSummary: string;
  traitCount: number;
};

type RoomPlacementOrientationOption =
  BetrayalRoomPlacementPreview["orientationOptions"][number];

export interface BetrayalRoomMapSurfaceProps {
  discoveryShot?: boolean;
  rollShot?: boolean;
  sceneTutorialCommands?: readonly string[];
  sceneTutorialTargets?: readonly string[];
  selectedSceneMonsterMoveId?: string | null;
  eventEntries: EventStreamEntry[];
  banishedRoll?: string;
  combatMotion?: SceneCombatMotion;
  rollbackRevision: number;
  onSceneMovementStart: () => void;
  onSceneMovementEnd: () => void;
  onRoomRevealActivity?: (active: boolean) => void;
  onSceneMovementPresented: (roomId: string, entityId: string) => void;
  onPresentationReadyChange?: (ready: boolean) => void;
  core: BetrayalCore;
  locale: string;
  matchData?: MatchPlayerInfo[];
  roomGridRef: React.Ref<HTMLDivElement>;
  selectedFloor: BetrayalRoomNode["floor"];
  watchedPlayer?: string;
  manualCameraOwned: boolean;
  onManualCameraInteraction: () => void;
  upperFloor: BetrayalRoomNode["floor"] | null;
  lowerFloor: BetrayalRoomNode["floor"] | null;
  upperFloorHasSelectionTarget: boolean;
  lowerFloorHasSelectionTarget: boolean;
  hasCrossFloorMoveTargets: boolean;
  hasCrossFloorRoomSelectionTargets: boolean;
  preparing?: boolean;
  hiddenTableChrome: boolean;
  visibleRooms: readonly BetrayalRoomNode[];
  roomCanvasLayout: RoomCanvasLayout;
  roomCanvasTransformStyle: React.CSSProperties;
  roomCanvasWidth: number;
  roomCanvasHeight: number;
  roomMapFitInsets?: ZoomPanViewportFitInsets;
  isHauntTargetingMode: boolean;
  roomFocusPanTarget: string | null;
  roomFocusPanInstructionKey?: number;
  roomFocusPanMode?: 'automatic' | 'explicit';
  attackLineOfSightSegments: readonly BetrayalAttackLineOfSightSegment[];
  roomOccupants: Readonly<Record<string, readonly BetrayalExplorerSummary[]>>;
  roomMonsters: Readonly<Record<string, readonly BetrayalMonsterSummary[]>>;
  visibleHauntTokensByRoomId: ReadonlyMap<
    string,
    readonly BetrayalHauntTokenInstanceSummary[]
  >;
  movingGirlTokenId: string | null;
  girlTransferId?: string;
  girlTransferTarget?: string;
  onGirlTransferComplete: (id: string) => void;
  movingExplorerPlayerId: string | null;
  movingMonsterId: string | null;
  activeHauntTargetGuide: BetrayalRoomMapHauntTargetGuide | null;
  hauntActionKind: string | null | undefined;
  canPickUpMummyGirlRoomId: string | null;
  moveTargetRoomIds: ReadonlySet<string>;
  skeletonKeyMoveTargetRoomIds: ReadonlySet<string>;
  moveCostByRoomId: ReadonlyMap<string, number>;
  moveKindByRoomId: ReadonlyMap<string, BetrayalMapMoveKind>;
  explorableRoomSlotIds: ReadonlySet<string>;
  interactionMode: string;
  selectedInventoryUseEffectMode: string | null;
  inventoryTargetRooms: readonly BetrayalRoomNode[];
  selectedInventoryTargetRoomId: string | null;
  pendingEventTargetRooms: readonly BetrayalRoomNode[];
  selectedEventTargetRoomId: string | null;
  maskTargetRooms: readonly BetrayalRoomNode[];
  maskTargetTokens: readonly BetrayalRoomMapMaskTarget[];
  activeMaskTargetTokenId: string | null;
  selectedMaskTargetRoomIdsByTokenId: Readonly<
    Record<string, string | null | undefined>
  >;
  isDynamiteRoomTargetingMode: boolean;
  dynamiteTargetRoomIds: ReadonlySet<string>;
  isHelpingHandsTrollHandMoveMode: boolean;
  helpingHandsTrollMoveTargetRoomIds: ReadonlySet<string> | null;
  helpingHandsTrollMoveMonsterName: string | null;
  isMonsterMoveMode: boolean;
  monsterMoveTargetRoomIds: ReadonlySet<string> | null;
  monsterMoveMonsterName: string | null;
  isBloodFromStoneSetupPlacementMode: boolean;
  bloodFromStoneSetupCandidateRoomIds: ReadonlySet<string>;
  selectedBloodFromStoneStoneCherubRoomIds: readonly string[];
  bloodFromStoneSetupPlacementCountByRoomId: ReadonlyMap<string, number>;
  bloodFromStoneSetupPendingPlayerChoiceCount: number;
  pendingRoomPlacementPreview: BetrayalRoomPlacementPreview | null;
  pendingEventFocusesMapTarget: boolean;
  tutorialMapTargetRoomId: string | null;
  tutorialHighlightTarget?: string | null;
  roomFocusState: BetrayalRoomMapFocusState | null;
  isTradeOrLootTargetSelectionActive: boolean;
  activeTradeTargets: readonly BetrayalExplorerSummary[];
  corpseLootTargets: readonly BetrayalExplorerSummary[];
  healTargetExplorers: readonly BetrayalExplorerSummary[];
  dustTargetPlayerIds: ReadonlySet<string>;
  magicCameraPhotoTargetPlayerIds: ReadonlySet<string>;
  helpingHandsTrollHandAttackTargetPlayerIds: ReadonlySet<string>;
  selectedMonsterAttackTargetPlayerIds: ReadonlySet<string>;
  heroAttackTargetPlayerIds: ReadonlySet<string>;
  isDustAttackTargetingMode: boolean;
  isDustSicknessExchangeMode: boolean;
  isHeroAttackTargetingMode: boolean;
  selectedTradeTargetPlayerId: string | null;
  selectedCorpseLootTargetPlayerId: string | null;
  selectedInventoryTargetPlayerId: string | null;
  selectedPreviewTradeTargetPlayerId: string | null;
  selectedDustTargetPlayerId: string | null;
  visibleFeedback: BetrayalRoomMapHealFeedback | null;
  traitChangeFeedbackByPlayerId: ReadonlyMap<
    string,
    { presentationKey: string; deltas: readonly BetrayalTraitDelta[] }
  >;
  helpingHandsMovableTrollHandIds: ReadonlySet<string>;
  monsterMovableIds: ReadonlySet<string>;
  isMonsterAttackMode: boolean;
  monsterAttackableIds: ReadonlySet<string>;
  isBloodFromStonePeekabooMode: boolean;
  bloodFromStonePeekabooSameRoomMonsterIds: ReadonlySet<string>;
  bloodFromStonePeekabooLineOfSightMonsterIds: ReadonlySet<string>;
  selectedMonsterAttackSourceId: string | null;
  selectedPeekabooSameRoomMonsterId: string | null;
  monsterStatusById: ReadonlyMap<string, BetrayalMonsterStatusKind>;
  resolveMonsterRelationToExplorer: (
    monsterId: string,
    playerId: string,
  ) => EntityRelation | undefined;
  attackImpactPresentationKey: string | null;
  pendingRoomPlacementFailureText: string | null;
  selectedRoomOrientationOption: RoomPlacementOrientationOption | null;
  selectedRoomOrientationTurns: RoomOrientationTurns;
  pendingRoomPlacementAdjustmentText: string | null;
  pendingRoomTileAdjustmentOptions: readonly BetrayalRoomTileAdjustmentOption[];
  selectedRoomTileAdjustmentOption: BetrayalRoomTileAdjustmentOption | null;
  onSelectEventTargetRoom: (roomId: string) => void;
  onSelectBloodFromStoneSetupPlacementRoom: (roomId: string) => void;
  onSelectInventoryTargetRoom: (roomId: string) => void;
  onSelectMaskTargetRoom: (tokenId: string, roomId: string) => void;
  onDynamiteRoomAttack: (roomId: string) => void;
  onMoveHelpingHandsTrollHandToRoom: (roomId: string) => void;
  onMoveMonsterToRoom: (roomId: string) => void;
  onSelectRoomFocusAction: () => void;
  onPrepareExploreRoom: (roomId: string) => void;
  onMoveToRoom: (roomId: string) => void;
  onOpenRoomPreview: (roomId: string) => void;
  onSelectExplorerTarget: (explorer: BetrayalExplorerSummary) => void;
  attackPreview?: { playerId: string; select: () => void };
  onOpenExplorerDetails: (playerId: string) => void;
  movableExplorerPlayerId?: string | null;
  onToggleExplorerMove?: () => void;
  canDirectMove?: boolean;
  canShowPassiveMoveTargets?: boolean;
  canDirectExplore?: boolean;
  onSelectMonsterTarget: (monsterId: string) => void;
  onSelectHelpingHandsTrollHandMoveMonster: (monsterId: string) => void;
  onSelectMonsterMoveMonster: (
    monsterId: string,
    sourceElement?: HTMLElement,
  ) => void;
  onSelectMonsterAttackMonster: (monsterId: string) => void;
  onOpenMonsterDetails: (monsterId: string) => void;
  onPickUpMummyGirl: () => void;
  onRotateRoomPlacement: (direction: 1 | -1) => void;
  onCancelRoomPlacement: () => void;
  onConfirmRoomPlacement: () => void;
  onSelectRoomTileAdjustment: (
    option: BetrayalRoomTileAdjustmentOption,
  ) => void;
  onSelectFloor: (floor: BetrayalRoomNode["floor"]) => void;
}

export function BetrayalRoomMapSurface({
  discoveryShot, rollShot,
  sceneTutorialCommands,
  sceneTutorialTargets,
  selectedSceneMonsterMoveId,
  eventEntries,
  banishedRoll,
  combatMotion,
  rollbackRevision,
  onSceneMovementStart,
  onSceneMovementEnd,
  onRoomRevealActivity,
  onSceneMovementPresented,
  onPresentationReadyChange,
  core,
  locale,
  matchData,
  roomGridRef,
  selectedFloor,
  watchedPlayer, manualCameraOwned,
  onManualCameraInteraction,
  upperFloor,
  lowerFloor,
  upperFloorHasSelectionTarget,
  lowerFloorHasSelectionTarget,
  hasCrossFloorMoveTargets,
  hasCrossFloorRoomSelectionTargets,
  preparing,
  hiddenTableChrome,
  visibleRooms,
  roomCanvasLayout,
  roomCanvasTransformStyle: _roomCanvasTransformStyle,
  roomCanvasWidth,
  roomCanvasHeight,
  roomMapFitInsets,
  isHauntTargetingMode: _isHauntTargetingMode,
  roomFocusPanTarget,
  roomFocusPanInstructionKey,
  roomFocusPanMode,
  attackLineOfSightSegments,
  roomOccupants,
  roomMonsters,
  visibleHauntTokensByRoomId,
  movingGirlTokenId,
  girlTransferId,
  girlTransferTarget,
  onGirlTransferComplete,
  movingExplorerPlayerId,
  movingMonsterId,
  activeHauntTargetGuide,
  hauntActionKind,
  canPickUpMummyGirlRoomId,
  moveTargetRoomIds,
  skeletonKeyMoveTargetRoomIds,
  moveCostByRoomId,
  moveKindByRoomId,
  explorableRoomSlotIds,
  interactionMode,
  selectedInventoryUseEffectMode,
  inventoryTargetRooms,
  selectedInventoryTargetRoomId,
  pendingEventTargetRooms,
  selectedEventTargetRoomId,
  maskTargetRooms,
  maskTargetTokens,
  activeMaskTargetTokenId,
  selectedMaskTargetRoomIdsByTokenId,
  isDynamiteRoomTargetingMode,
  dynamiteTargetRoomIds,
  isHelpingHandsTrollHandMoveMode,
  helpingHandsTrollMoveTargetRoomIds,
  helpingHandsTrollMoveMonsterName,
  isMonsterMoveMode,
  monsterMoveTargetRoomIds,
  monsterMoveMonsterName,
  isBloodFromStoneSetupPlacementMode,
  bloodFromStoneSetupCandidateRoomIds,
  selectedBloodFromStoneStoneCherubRoomIds,
  bloodFromStoneSetupPlacementCountByRoomId,
  bloodFromStoneSetupPendingPlayerChoiceCount,
  pendingRoomPlacementPreview,
  pendingEventFocusesMapTarget,
  tutorialMapTargetRoomId,
  tutorialHighlightTarget,
  roomFocusState,
  isTradeOrLootTargetSelectionActive,
  activeTradeTargets,
  corpseLootTargets,
  healTargetExplorers,
  dustTargetPlayerIds,
  magicCameraPhotoTargetPlayerIds,
  helpingHandsTrollHandAttackTargetPlayerIds,
  selectedMonsterAttackTargetPlayerIds,
  heroAttackTargetPlayerIds,
  isDustAttackTargetingMode,
  isDustSicknessExchangeMode,
  isHeroAttackTargetingMode,
  selectedTradeTargetPlayerId,
  selectedCorpseLootTargetPlayerId,
  selectedInventoryTargetPlayerId,
  selectedPreviewTradeTargetPlayerId,
  selectedDustTargetPlayerId,
  visibleFeedback,
  traitChangeFeedbackByPlayerId,
  helpingHandsMovableTrollHandIds,
  monsterMovableIds,
  isMonsterAttackMode,
  monsterAttackableIds,
  isBloodFromStonePeekabooMode,
  bloodFromStonePeekabooSameRoomMonsterIds,
  bloodFromStonePeekabooLineOfSightMonsterIds,
  selectedMonsterAttackSourceId,
  selectedPeekabooSameRoomMonsterId,
  monsterStatusById,
  resolveMonsterRelationToExplorer,
  attackImpactPresentationKey,
  pendingRoomPlacementFailureText,
  selectedRoomOrientationOption,
  selectedRoomOrientationTurns,
  pendingRoomPlacementAdjustmentText,
  pendingRoomTileAdjustmentOptions,
  selectedRoomTileAdjustmentOption,
  onSelectEventTargetRoom,
  onSelectBloodFromStoneSetupPlacementRoom,
  onSelectInventoryTargetRoom,
  onSelectMaskTargetRoom,
  onDynamiteRoomAttack,
  onMoveHelpingHandsTrollHandToRoom,
  onMoveMonsterToRoom,
  onSelectRoomFocusAction,
  onPrepareExploreRoom,
  onMoveToRoom,
  onOpenRoomPreview,
  onSelectExplorerTarget,
  attackPreview,
  onOpenExplorerDetails,
  movableExplorerPlayerId,
  onToggleExplorerMove,
  canDirectMove = false,
  canShowPassiveMoveTargets = false,
  canDirectExplore = false,
  onSelectMonsterTarget,
  onSelectHelpingHandsTrollHandMoveMonster,
  onSelectMonsterMoveMonster,
  onSelectMonsterAttackMonster,
  onOpenMonsterDetails,
  onPickUpMummyGirl,
  onRotateRoomPlacement,
  onCancelRoomPlacement,
  onConfirmRoomPlacement,
  onSelectRoomTileAdjustment,
  onSelectFloor,
}: BetrayalRoomMapSurfaceProps) {
  const { t } = useTranslation("game-betrayal");
  const attackImpactByPlayerId = React.useMemo(
    () =>
      attackImpactPresentationKey
        ? resolveAttackImpactByPlayerId(core, getAllExplorers(core))
        : new Map<string, BetrayalAttackImpactState>(),
    [attackImpactPresentationKey, core],
  );

  const girlRoomId = React.useMemo(() => {
    for (const [roomId, tokens] of visibleHauntTokensByRoomId) {
      if (tokens.some(token => token.id === "mummy-girl-token")) return roomId;
    }
    return null;
  }, [visibleHauntTokensByRoomId]);
  const sceneRooms = React.useMemo(() => pendingRoomPlacementPreview
    ? visibleRooms.map(room => room.id === pendingRoomPlacementPreview.slotId ? {
        ...room, ...pendingRoomPlacementPreview.room, state: "discovered" as const,
        orientationTurns: selectedRoomOrientationTurns,
        doorways: selectedRoomOrientationOption?.doorways ?? pendingRoomPlacementPreview.room.doorways,
      } : room)
    : visibleRooms, [visibleRooms, pendingRoomPlacementPreview, selectedRoomOrientationTurns, selectedRoomOrientationOption]);
  const sceneSprites = React.useMemo(
    () => [...resolveBetrayalRoomSceneSprites(sceneRooms, roomCanvasLayout, locale),
      ...resolveBetrayalEntitySceneSprites(visibleRooms, roomOccupants, roomMonsters, roomCanvasLayout, locale, core.currentExplorer.playerId, movingExplorerPlayerId, movingMonsterId, girlRoomId)],
    [visibleRooms, sceneRooms, roomCanvasLayout, locale, roomOccupants, roomMonsters, core.currentExplorer.playerId, movingExplorerPlayerId, movingMonsterId, girlRoomId],
  );
  const sceneMovement = useSceneMovement({ core, watchedPlayer, entries: eventEntries, rollbackRevision,
    rooms: visibleRooms, layout: roomCanvasLayout, locale, sprites: sceneSprites,
    onStart: onSceneMovementStart, onEnd: onSceneMovementEnd, onPresented: onSceneMovementPresented, onApproach: onSceneMovementPresented, onRoomRevealActivity });
  const lightingRooms = React.useMemo(() => {
    const discovered = new Set(sceneRooms.filter(room => room.state === 'discovered').map(room => room.id));
    return sceneSprites.filter(sprite => discovered.has(sprite.id));
  }, [sceneSprites, sceneRooms]);
  const reducedSceneMotion = useReducedMotionPreference();
  const manor = React.useMemo(() => {
    const rooms = [...core.rooms.filter(room => room.floor !== selectedFloor), ...sceneRooms];
    const lift = rooms.find(room => room.visualId === "mysticElevator" && room.floor === selectedFloor);
    const passengers = lift ? [
      ...(roomOccupants[lift.id] ?? []).map(explorer => `player:${explorer.playerId}`),
      ...(roomMonsters[lift.id] ?? []).map(monster => `monster:${monster.id}`),
    ] : [];
    const neighbours = new Map<string, { sprite: (typeof sceneSprites)[number]; elevation: number }>();
    for (const lower of lowerStoreys(rooms, selectedFloor)) {
      for (const sprite of resolveBetrayalEntitySceneSprites(lower.rooms, roomOccupants, roomMonsters, roomCanvasLayout, locale,
        core.currentExplorer.playerId, movingExplorerPlayerId, movingMonsterId, girlRoomId)) {
        neighbours.set(sprite.id, { sprite, elevation: lower.elevation });
      }
    }
    const target = core.scenarioRuntime.mummy?.mummyMonsterId;
    const banishment = banishedRoll && target ? { id: banishedRoll, target: 'monster:' + target } : undefined;
    return { banishment, preparing, watchedFigure: watchedPlayer ? "player:" + watchedPlayer : undefined, originId: core.currentExplorer.roomId,
      placement: pendingRoomPlacementPreview ? { id: pendingRoomPlacementPreview.slotId, entrance: resolveOppositeRoomEdge(pendingRoomPlacementPreview.entryEdge) } : undefined,
      rooms, floor: selectedFloor, layout: roomCanvasLayout, passengers, neighbours, trip: sceneMovement.trip,
      drops: sceneMovement.drops, stairs: sceneMovement.stairs, reduced: reducedSceneMotion };
  }, [watchedPlayer, banishedRoll, core.scenarioRuntime.mummy?.mummyMonsterId, preparing, core.currentExplorer.roomId, pendingRoomPlacementPreview, core.rooms, selectedFloor, sceneRooms, roomCanvasLayout, roomOccupants, roomMonsters, sceneMovement.trip, sceneMovement.stairs, sceneMovement.drops, reducedSceneMotion, locale, core.currentExplorer.playerId, movingExplorerPlayerId, movingMonsterId, girlRoomId]);
  const sceneFigures = React.useMemo(() => {
    const figures = new Map<string, SceneFigureAsset>(
      getAllExplorers(core).map(explorer => [`player:${explorer.playerId}`, { id: explorer.explorerId }]),
    );
    figures.set("marker:mummy-girl", { id: "girl-vintage" });
    // CC0, https://3dassets.dev/assets/hollowwick-halloween-gothic-sarcophagus-a4cfb950
    figures.set("marker:mummy-sarcophagus", { id: "marker-sarcophagus" });
    // 障碍标志使用 CC0 碎石模型，表达通路受阻而不绑定具体事件。
    // https://3dassets.dev/assets/sunken-city-and-underwater-ruins-rubble-pile-2bfa3df8
    for (const room of visibleRooms) {
      // CC0 化学实验台：https://3dassets.dev/assets/research-and-crafting-progression-chemistry-test-stand-7be8c6ff
      if (visibleHauntTokensByRoomId.get(room.id)?.some(token => token.id === `dust-research-token-${room.id}`)) figures.set(`marker:research:${room.id}`, { id: "marker-research" });
      for (const token of visibleHauntTokensByRoomId.get(room.id) ?? []) {
        if (!token.id.startsWith("magic-camera-essence-hero-") || !token.ownerPlayerId) continue;
        const owner = getAllExplorers(core).find(explorer => explorer.playerId === token.ownerPlayerId);
        if (owner) figures.set(`marker:essence:${token.ownerPlayerId}`, { id: owner.explorerId });
      }
      if (room.markerTokens?.includes("obstacle")) figures.set(`marker:obstacle:${room.id}`, { id: "marker-obstacle" });
      // CC0 隐藏书柜门：https://3dassets.dev/assets/undercity-sewers-and-thieves-den-hidden-door-bookcase-777cafc3
      if (room.markerTokens?.includes("secretPassage")) figures.set(`marker:passage:${room.id}`, { id: "marker-secret-passage" });
      // CC0 烛台祭坛：https://3dassets.dev/assets/medieval-mmo-starter-realm-altar-with-candles-1cd4bbf8
      if (room.markerTokens?.includes("blessing")) figures.set(`marker:blessing:${room.id}`, { id: "marker-blessing" });
    }
    for (const monster of core.monsters) {
      const definition = inferMonsterDefinitionId(monster);
      if (definition) {
        figures.set(`monster:${monster.id}`, {
          id: `monster-${definition}`,
          mirrorX: monster.tokenAsset === "betrayal/tokens/monsters/troll-left-hand",
        });
      }
    }
    return figures;
  }, [core, visibleRooms, visibleHauntTokensByRoomId]);
  // Remember zoom for renderer recovery. Keeping it in React state
  // rebuilt every room/marker subtree during each wheel frame.
  const cameraZoomRef = React.useRef<number | undefined>(undefined);
  const readCameraZoom = React.useCallback(() => cameraZoomRef.current, []);
  const rememberCameraZoom = React.useCallback((zoom: number) => {
    cameraZoomRef.current = zoom;
  }, []);
  // Migration adapter for the existing Board focus contract; coordinates come only from roomMapModel.
  const focusRoom = visibleRooms.find(room =>
    roomFocusPanTarget === `betrayal-room-${room.id}`
    || (roomOccupants[room.id] ?? []).some(explorer => roomFocusPanTarget === `betrayal-explorer-figure-token-${explorer.playerId}`)
  );
  const focusPoint = focusRoom ? resolveRoomCenterPoint(focusRoom, roomCanvasLayout) : null;
  const shouldShowMoveReach = canDirectMove;
  const moveReachSegments = React.useMemo(
    () =>
      shouldShowMoveReach
        ? resolveBetrayalMapMoveReachSegments({
            sourceRoomId: core.activeRoomId,
            visibleRooms,
            layout: roomCanvasLayout,
            moveTargetRoomIds,
            moveCostByRoomId,
            moveKindByRoomId,
          })
        : [],
    [
      shouldShowMoveReach,
      core.activeRoomId,
      visibleRooms,
      roomCanvasLayout,
      moveTargetRoomIds,
      moveCostByRoomId,
      moveKindByRoomId,
    ],
  );
  const moveReachDoorEdgesByRoomId = React.useMemo(() => {
    const result = new Map<string, BetrayalRoomEdge[]>();
    for (const segment of moveReachSegments) {
      result.set(segment.sourceRoomId, [
        ...(result.get(segment.sourceRoomId) ?? []),
        segment.sourceEdge,
      ]);
      result.set(segment.targetRoomId, [
        ...(result.get(segment.targetRoomId) ?? []),
        segment.targetEdge,
      ]);
    }
    return result;
  }, [moveReachSegments]);
  const scenePaths = React.useMemo<ScenePath[]>(() => [
    ...moveReachSegments.filter(segment =>
      !sceneTutorialTargets || sceneTutorialTargets.includes(segment.targetRoomId),
    ).map(segment => ({ ...segment, kind: "move" as const })),
    ...attackLineOfSightSegments.map(segment => ({ ...segment, kind: "attack" as const })),
  ], [moveReachSegments, attackLineOfSightSegments, sceneTutorialTargets]);
  const mummyMonsterId = core.scenarioRuntime.mummy?.mummyMonsterId;
  const girlTransfer = React.useMemo<GirlMarkerTransfer | undefined>(() => {
    if (girlTransferId && girlTransferTarget) {
      return {
        id: girlTransferId,
        targetFigureId: girlTransferTarget,
        durationMs: reducedSceneMotion ? 0 : BETRAYAL_VISUAL_TRANSITION_DURATION_MS,
        onComplete: onGirlTransferComplete,
      };
    }
    if (combatMotion?.kind === "steal" && combatMotion.itemId === "mummy-girl-token") {
      return {
        id: `steal-girl:${combatMotion.id}`,
        targetFigureId: combatMotion.targetId,
        durationMs: combatMotion.durationMs,
        onComplete: () => {},
      };
    }
    return undefined;
  }, [girlTransferId, girlTransferTarget, onGirlTransferComplete, reducedSceneMotion, combatMotion]);
  const sceneMarkers = React.useMemo<SceneMarker[]>(() => {
    const coffinRoom = visibleRooms.find(item =>
      visibleHauntTokensByRoomId.get(item.id)?.some(token => token.id === "mummy-sarcophagus"));
    const coffinRect = coffinRoom ? resolveRoomTileStyle(coffinRoom, roomCanvasLayout) : null;
    const research: SceneMarker[] = visibleRooms.flatMap(room => {
      if (!visibleHauntTokensByRoomId.get(room.id)?.some(token => token.id === `dust-research-token-${room.id}`)) return [];
      const rect = resolveRoomTileStyle(room, roomCanvasLayout);
      return [{ sprite: {
        id: `marker:research:${room.id}`, textureUrls: [mummyGirlGlyph],
        x: rect.left + rect.width - 70, y: rect.top + rect.height - 70,
        width: 56, height: 56, border: { color: 0xd8c477, width: 1 },
      }, selectable: false }];
    });
    const obstacles: SceneMarker[] = visibleRooms.flatMap(room => {
      if (!room.markerTokens?.includes("obstacle")) return [];
      const rect = resolveRoomTileStyle(room, roomCanvasLayout);
      return [{ sprite: {
        id: `marker:obstacle:${room.id}`, textureUrls: [mummyGirlGlyph],
        x: rect.left + 10, y: rect.top + rect.height - 70,
        width: 60, height: 60, border: { color: 0xb8914f, width: 1 },
      }, selectable: false }];
    });
    const passages: SceneMarker[] = visibleRooms.flatMap(room => {
      if (!room.markerTokens?.includes("secretPassage")) return [];
      const rect = resolveRoomTileStyle(room, roomCanvasLayout);
      return [{ sprite: {
        id: `marker:passage:${room.id}`, textureUrls: [mummyGirlGlyph],
        x: rect.left + rect.width - 66, y: rect.top + 8,
        width: 56, height: 56, border: { color: 0x71b7aa, width: 1 },
      }, selectable: false }];
    });
    const blessings: SceneMarker[] = visibleRooms.flatMap(room => {
      if (!room.markerTokens?.includes("blessing")) return [];
      const rect = resolveRoomTileStyle(room, roomCanvasLayout);
      return [{ sprite: {
        id: `marker:blessing:${room.id}`, textureUrls: [mummyGirlGlyph],
        x: rect.left + rect.width - 64, y: rect.top + rect.height - 66,
        width: 52, height: 52, border: { color: 0xd8cf78, width: 1 },
      }, selectable: false }];
    });
    // 每名英雄的本质沿用其角色的立体模型，紧贴持有者右后肩上方悬浮并通过光束绑定归属。
    const essences: SceneMarker[] = visibleRooms.flatMap(room =>
      (visibleHauntTokensByRoomId.get(room.id) ?? []).flatMap(token => {
        if (!token.id.startsWith("magic-camera-essence-hero-") || !token.ownerPlayerId) return [];
        const occupants = roomOccupants[room.id] ?? [];
        const owner = occupants.find(explorer => explorer.playerId === token.ownerPlayerId);
        if (!owner) return [];
        const essenceSize = 64;
        const offsetX = 22;
        const offsetZ = -10;
        return [{ sprite: {
          id: `marker:essence:${token.ownerPlayerId}`, textureUrls: [mummyGirlGlyph],
          x: offsetX - essenceSize / 2, y: offsetZ - essenceSize / 2,
          width: essenceSize, height: essenceSize, border: { color: 0x79cce5, width: 1 },
        }, ownerFigureId: `player:${token.ownerPlayerId}`, selectable: false }];
      }));
    const coffin: SceneMarker[] = coffinRect ? [{
      sprite: {
        id: "marker:mummy-sarcophagus", textureUrls: [mummyGirlGlyph],
        x: coffinRect.left + coffinRect.width - 70, y: coffinRect.top + coffinRect.height - 70,
        width: 62, height: 62, border: { color: 0xc3b293, width: 1 },
      }, selectable: false,
    }] : [];
    const room = visibleRooms.find(item => item.id === girlRoomId);
    const girl = room && visibleHauntTokensByRoomId.get(room.id)?.find(token => token.id === "mummy-girl-token");
    if (!room || !girl || girl.id === movingGirlTokenId) return [...research, ...obstacles, ...passages, ...blessings, ...essences, ...coffin];
    const ownerFigureId = girl.ownerPlayerId ? `player:${girl.ownerPlayerId}`
      : girl.status === "held-by-mummy" && mummyMonsterId ? `monster:${mummyMonsterId}` : undefined;
    const roomRect = resolveRoomTileStyle(room, roomCanvasLayout);
    const slot = resolveRoomEntitySlots([
      ...(roomOccupants[room.id] ?? []).map(explorer => `player:${explorer.playerId}`),
      ...(roomMonsters[room.id] ?? []).map(monster => `monster:${monster.id}`),
    ], true, room).get(GIRL_ROOM_SLOT);
    const attachment = ownerFigureId ? resolveCarriedGirlMarker(ownerFigureId) : null;
    const size = attachment?.size ?? 56;
    const selectable = !girlTransfer && girl.status === "placed" && canPickUpMummyGirlRoomId === room.id &&
      (!sceneTutorialCommands || sceneTutorialCommands.includes(BETRAYAL_COMMANDS.PICK_UP_MUMMY_GIRL));
    return [...research, ...obstacles, ...passages, ...blessings, ...essences, ...coffin, {
      sprite: {
        id: "marker:mummy-girl",
        textureUrls: [mummyGirlGlyph],
        x: attachment ? attachment.x - size / 2
          : roomRect.left + (slot ? slot.x + (slot.size - size) / 2 : (roomRect.width - size) / 2),
        y: attachment ? attachment.z - size / 2
          : roomRect.top + (slot ? slot.y + (slot.size - size) / 2 : roomRect.height - size - 12),
        width: size, height: size, border: { color: 0xc49c65, width: 1 },
      },
      ownerFigureId, selectable,
      highlight: selectable ? "candidate"
        : tutorialHighlightTarget === "betrayal-mummy-carried-girl" ? "selected" : undefined,
    }];
  }, [visibleRooms, girlRoomId, visibleHauntTokensByRoomId, movingGirlTokenId, girlTransfer, mummyMonsterId,
    roomCanvasLayout, roomOccupants, roomMonsters, canPickUpMummyGirlRoomId, sceneTutorialCommands, tutorialHighlightTarget, locale]);

  return (
    <div className="relative min-h-0 flex-1" data-room-reveal-active={sceneMovement.roomRevealActive}>
      {sceneMovement.fall && <FallSection {...sceneMovement.fall} finish={sceneMovement.finishFall} />}
      <AnimatePresence initial={false} mode="wait">
      <BetrayalFloorScene key="manor" reducedMotion={reducedSceneMotion}>
      <BetrayalRoomViewport
        ref={roomGridRef}
        manor={manor}
        previewSlot={pendingRoomPlacementPreview?.slotId}
        rollDuel={rollShot && core.recentRoll?.attack?.defenderPlayerId ? {
          id: core.recentRoll.id,
          sourceId: core.recentRoll.attack.attackerMonsterId
            ? `monster:${core.recentRoll.attack.attackerMonsterId}`
            : `player:${core.recentRoll.playerId}`,
          targetId: `player:${core.recentRoll.attack.defenderPlayerId}`,
        } : undefined}
        checkRoom={rollShot ? core.recentRoll?.roomEndTurn?.originalRoomId : undefined}
        discoveryShot={discoveryShot}
        rollShot={rollShot}
        sprites={sceneMovement.sprites}
        figures={sceneFigures}
        paths={scenePaths}
        markers={sceneMarkers}
        girlTransfer={girlTransfer}
        combatMotion={combatMotion}
        combatRevision={rollbackRevision}
        hauntFocusRoomId={activeHauntTargetGuide?.roomId ?? undefined}
        interactionBlocked={hiddenTableChrome}
        onPresentationReadyChange={onPresentationReadyChange}
        lightingRooms={lightingRooms}
        activeExplorerId={`player:${core.currentExplorer.playerId}`}
        onMotionComplete={sceneMovement.complete}
        onMotionPhase={sceneMovement.onMotionPhase}
        onResourceError={sceneMovement.cancel}
        width={roomCanvasWidth}
        height={roomCanvasHeight}
        initialZoom={readCameraZoom}
        fitInsets={roomMapFitInsets}
        focusPoint={focusPoint}
        focusKey={roomFocusPanInstructionKey}
        focusTarget={roomFocusPanTarget}
        focusMode={roomFocusPanMode}
        manualCameraOwned={manualCameraOwned}
        onZoomChange={rememberCameraZoom}
        onManualCameraInteraction={onManualCameraInteraction}
        ariaLabel={t("board.sections.rooms")}
      >
        <BetrayalAttackLineOfSightOverlay
          segments={attackLineOfSightSegments}
          width={roomCanvasWidth}
          height={roomCanvasHeight}
        />
        {moveReachSegments.length > 0 ? (
          <svg
            data-testid="betrayal-map-move-reach-overlay"
            aria-hidden="true"
            width={roomCanvasWidth}
            height={roomCanvasHeight}
            className="pointer-events-none absolute left-0 top-0 z-[32] overflow-visible"
          >
            {moveReachSegments.map((segment) => (
              <g
                key={`${segment.sourceRoomId}-${segment.targetRoomId}`}
                data-source-room-id={segment.sourceRoomId}
                data-target-room-id={segment.targetRoomId}
                data-move-cost={segment.cost}
                data-move-kind={segment.kind}
                className="betrayal-map-move-reach"
              >
                <line
                  x1={segment.x1}
                  y1={segment.y1}
                  x2={segment.x2}
                  y2={segment.y2}
                  className="betrayal-map-move-reach__path"
                />
                <circle
                  cx={(segment.x1 + segment.x2) / 2}
                  cy={(segment.y1 + segment.y2) / 2}
                  r="3"
                  className="betrayal-map-move-reach__pulse"
                />
              </g>
            ))}
          </svg>
        ) : null}
        {visibleRooms.map((room) => {
          const tone = FLOOR_TONE[room.floor];
          const isActive = room.id === core.activeRoomId;
          const occupants = roomOccupants[room.id] ?? [];
          const monsters = roomMonsters[room.id] ?? [];
          const visibleHauntRoomTokens = (
            visibleHauntTokensByRoomId.get(room.id) ?? []
          ).filter((token) => token.id !== movingGirlTokenId);
          const visibleGirlToken = visibleHauntRoomTokens.find(
            (token) => token.id === "mummy-girl-token",
          );
          const visibleRoomHauntTokens = visibleHauntRoomTokens.filter(
            (token) => token.id !== "mummy-girl-token",
          );
          const canPickUpMummyGirl =
            visibleGirlToken?.status === "placed" &&
            canPickUpMummyGirlRoomId === room.id;
          const isDiscovered = room.state === "discovered";
          const isReachableRoom = moveTargetRoomIds.has(room.id);
          const shouldShowPassiveMoveTarget =
            canShowPassiveMoveTargets &&
            interactionMode === "default" &&
            isReachableRoom;
          const isSkeletonKeyMoveTarget =
            skeletonKeyMoveTargetRoomIds.has(room.id);
          const moveCost = moveCostByRoomId.get(room.id);
          const moveKind = moveKindByRoomId.get(room.id);
          const isExploreTarget =
            canDirectExplore && explorableRoomSlotIds.has(room.id);
          const note = isDiscovered
            ? room.hint
            : isExploreTarget
              ? t("board.rooms.slotReady")
              : t("board.rooms.slotUndiscovered");
          const moveTargetTitle =
            moveKind === "skeletonKey"
              ? t("board.rooms.skeletonKeyMoveCostTitle", {
                  count: moveCost ?? 1,
                })
              : moveCost !== undefined
                ? t("board.rooms.moveCostTitle", { count: moveCost })
                : note;
          const isMoveTarget =
            canDirectMove &&
            moveTargetRoomIds.has(room.id);
          const isHelpingHandsTrollMoveTarget = Boolean(
            isHelpingHandsTrollHandMoveMode &&
              helpingHandsTrollMoveTargetRoomIds?.has(room.id),
          );
          const isMonsterMoveTarget = Boolean(
            isMonsterMoveMode && monsterMoveTargetRoomIds?.has(room.id),
          );
          const isInventoryTargetRoom =
            selectedInventoryUseEffectMode === "placeExplorer" &&
            inventoryTargetRooms.some((targetRoom) => targetRoom.id === room.id);
          const isSelectedInventoryTargetRoom =
            isInventoryTargetRoom && selectedInventoryTargetRoomId === room.id;
          const isEventChoiceTargetRoom = pendingEventTargetRooms.some(
            (targetRoom) => targetRoom.id === room.id,
          );
          const isSelectedEventChoiceTargetRoom =
            isEventChoiceTargetRoom && selectedEventTargetRoomId === room.id;
          const isMaskTargetRoom =
            selectedInventoryUseEffectMode === "moveOthersInRoom" &&
            maskTargetRooms.some((targetRoom) => targetRoom.id === room.id);
          const activeMaskTargetRoomId = activeMaskTargetTokenId
            ? selectedMaskTargetRoomIdsByTokenId[activeMaskTargetTokenId]
            : null;
          const isSelectedActiveMaskTargetRoom =
            isMaskTargetRoom && activeMaskTargetRoomId === room.id;
          const canSelectInventoryRoom = isInventoryTargetRoom;
          const canSelectEventRoom = isEventChoiceTargetRoom;
          const canSelectMaskRoom =
            Boolean(activeMaskTargetTokenId) && isMaskTargetRoom;
          const isDynamiteTargetRoom =
            isDynamiteRoomTargetingMode && dynamiteTargetRoomIds.has(room.id);
          const canSelectDynamiteRoom = isDynamiteTargetRoom;
          const canMoveToRoom =
            canDirectMove &&
            isDiscovered &&
            !isActive &&
            core.movesRemaining > 0 &&
            isReachableRoom;
          const canMoveHelpingHandsTrollHandToRoom =
            isDiscovered && isHelpingHandsTrollMoveTarget;
          const canMoveMonsterToRoom = isDiscovered && isMonsterMoveTarget;
          const isBloodFromStoneSetupPlacementTarget =
            isBloodFromStoneSetupPlacementMode &&
            bloodFromStoneSetupCandidateRoomIds.has(room.id);
          const bloodFromStoneSetupPlacementCountForRoom =
            bloodFromStoneSetupPlacementCountByRoomId.get(room.id) ?? 0;
          const canSelectBloodFromStoneSetupPlacementRoom =
            isBloodFromStoneSetupPlacementTarget &&
            selectedBloodFromStoneStoneCherubRoomIds.length <
              bloodFromStoneSetupPendingPlayerChoiceCount;
          const isPendingRoomPlacementSlot =
            pendingRoomPlacementPreview?.slotId === room.id;
          const canExploreRoom =
            isExploreTarget && !pendingRoomPlacementPreview;
          const canSelectRoomFocusAction =
            !isHelpingHandsTrollHandMoveMode &&
            !isMonsterMoveMode &&
            !isBloodFromStoneSetupPlacementMode &&
            roomFocusState?.actionKind === "use" &&
            roomFocusState.roomId === room.id;
          const isHauntTargetRoom = activeHauntTargetGuide?.roomId === room.id;
          const shouldDimForHauntTargetGuide = Boolean(
            activeHauntTargetGuide && !isHauntTargetRoom,
          );
          const canSelectRoom =
            canSelectEventRoom ||
            canSelectInventoryRoom ||
            canSelectMaskRoom ||
            canSelectDynamiteRoom ||
            canSelectBloodFromStoneSetupPlacementRoom ||
            canSelectRoomFocusAction ||
            canMoveHelpingHandsTrollHandToRoom ||
            canMoveMonsterToRoom ||
            canMoveToRoom ||
            canExploreRoom;
          const isRoomSelectionTarget =
            canSelectEventRoom ||
            canSelectInventoryRoom ||
            canSelectMaskRoom ||
            canSelectDynamiteRoom ||
            canMoveHelpingHandsTrollHandToRoom ||
            canMoveMonsterToRoom;
          const sceneCommand = canSelectEventRoom
            ? BETRAYAL_COMMANDS.RESOLVE_EVENT_CHOICE
            : canSelectBloodFromStoneSetupPlacementRoom
              ? BETRAYAL_COMMANDS.PLACE_BLOOD_FROM_STONE_EXTRA_STONE_CHERUBS
              : canMoveMonsterToRoom
                ? BETRAYAL_COMMANDS.MOVE_MONSTER_TO_ROOM
                : canMoveHelpingHandsTrollHandToRoom
                  ? BETRAYAL_COMMANDS.MOVE_HELPING_HANDS_TROLL_HAND
                  : canMoveToRoom || shouldShowPassiveMoveTarget
                    ? BETRAYAL_COMMANDS.MOVE_TO_ROOM
                    : isExploreTarget
                      ? BETRAYAL_COMMANDS.EXPLORE_ROOM
                      : canSelectRoomFocusAction
                        ? (roomFocusState?.commandType ?? BETRAYAL_COMMANDS.USE_POSSESSION)
                        : BETRAYAL_COMMANDS.USE_POSSESSION;
          const sceneRoomAllowed = isPendingRoomPlacementSlot || (isExploreTarget && tutorialMapTargetRoomId === room.id) ||
            (canSelectRoomFocusAction && isHauntTargetRoom) ||
            ((!sceneTutorialCommands || sceneTutorialCommands.includes(sceneCommand)) &&
              (sceneCommand !== BETRAYAL_COMMANDS.MOVE_TO_ROOM || !sceneTutorialTargets || sceneTutorialTargets.includes(room.id)));
          const identityPresentation = resolveRoomIdentityPresentation(room, {
            isDiscovered,
            isExploreTarget,
            t,
          });
          return (
            <div
              key={room.id}
              data-testid={`betrayal-room-shell-${room.id}`}
              data-scene-room-shell=""
              data-zoom-pan-target={`betrayal-room-${room.id}`}
              className="group absolute overflow-visible"
              style={{
                ...resolveRoomTileStyle(room, roomCanvasLayout),
                zIndex: isHauntTargetRoom
                  ? 36
                  : isRoomSelectionTarget ||
                      canSelectRoomFocusAction ||
                      isHelpingHandsTrollMoveTarget ||
                      isMonsterMoveTarget ||
                      isBloodFromStoneSetupPlacementTarget ||
                      isMoveTarget ||
                      isExploreTarget ||
                      isPendingRoomPlacementSlot
                    ? 30
                      : isActive
                        ? 25
                        : shouldShowPassiveMoveTarget
                          ? 20
                          : 1,
              }}
            >
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  if (canSelectRoom && !sceneRoomAllowed) return;
                  if (canSelectEventRoom) {
                    onSelectEventTargetRoom(room.id);
                    return;
                  }
                  if (canSelectBloodFromStoneSetupPlacementRoom) {
                    onSelectBloodFromStoneSetupPlacementRoom(room.id);
                    return;
                  }
                  if (canSelectInventoryRoom) {
                    onSelectInventoryTargetRoom(room.id);
                    return;
                  }
                  if (canSelectMaskRoom && activeMaskTargetTokenId) {
                    onSelectMaskTargetRoom(activeMaskTargetTokenId, room.id);
                    return;
                  }
                  if (canSelectDynamiteRoom) {
                    onDynamiteRoomAttack(room.id);
                    return;
                  }
                  if (canMoveHelpingHandsTrollHandToRoom) {
                    onMoveHelpingHandsTrollHandToRoom(room.id);
                    return;
                  }
                  if (canMoveMonsterToRoom) {
                    onMoveMonsterToRoom(room.id);
                    return;
                  }
                  if (isPendingRoomPlacementSlot) {
                    if (
                      pendingRoomPlacementPreview &&
                      pendingRoomPlacementPreview.orientationOptions.length >= 2
                    ) {
                      onRotateRoomPlacement(1);
                    }
                    return;
                  }
                  if (canSelectRoomFocusAction) {
                    onSelectRoomFocusAction();
                    return;
                  }
                  if (canExploreRoom) {
                    onPrepareExploreRoom(room.id);
                    return;
                  }
                  if (canMoveToRoom) {
                    onMoveToRoom(room.id);
                    return;
                  }
                  onOpenRoomPreview(room.id);
                }}
                tabIndex={0}
                data-testid={`betrayal-room-${room.id}`}
                data-scene-room-id={room.id}
                data-scene-hint={sceneRoomAllowed && (canMoveToRoom || canExploreRoom)
                  ? canExploreRoom ? t("board.actions.explore") : room.name + (moveCost ? "  −" + moveCost : "")
                  : undefined}
                data-scene-door={sceneRoomAllowed && (canMoveToRoom || canExploreRoom) ? "true" : undefined}
                data-scene-action-blocked={!sceneRoomAllowed && canSelectRoom ? "" : undefined}
                data-scene-highlight={
                  !sceneRoomAllowed ? undefined : isPendingRoomPlacementSlot || isSelectedInventoryTargetRoom || isSelectedEventChoiceTargetRoom ||
                  isSelectedActiveMaskTargetRoom || bloodFromStoneSetupPlacementCountForRoom > 0
                    ? "selected"
                    : canSelectRoom || isHauntTargetRoom
                      ? isDynamiteTargetRoom ? "hostile" : "candidate"
                      : shouldShowPassiveMoveTarget ? "passive" : undefined
                }
                data-room-state={room.state}
                data-room-visual-id={room.visualId}
                data-move-cost={isReachableRoom ? moveCost : undefined}
                data-move-kind={isReachableRoom ? moveKind : undefined}
                data-haunt-target-room={isHauntTargetRoom ? "true" : undefined}
                data-haunt-target-dimmed={
                  shouldDimForHauntTargetGuide ? "true" : undefined
                }
                data-direct-target={
                  canSelectRoomFocusAction ||
                  canSelectBloodFromStoneSetupPlacementRoom ||
                  canSelectDynamiteRoom ||
                  canMoveToRoom ||
                  canMoveHelpingHandsTrollHandToRoom ||
                  canMoveMonsterToRoom
                    ? "true"
                    : undefined
                }
                data-direct-action={
                  canSelectRoomFocusAction
                    ? "room-focus"
                    : canSelectBloodFromStoneSetupPlacementRoom
                      ? "blood-from-stone-setup-placement"
                      : canSelectDynamiteRoom
                        ? "dynamite-room"
                        : canMoveHelpingHandsTrollHandToRoom
                          ? "helping-hands-troll-move"
                          : canMoveMonsterToRoom
                            ? "monster-move"
                            : undefined
                }
                disabled={false}
                data-tutorial-id={
                  tutorialMapTargetRoomId === room.id
                    ? tutorialHighlightTarget
                    : undefined
                }
                title={
                  isDynamiteTargetRoom ? `炸药目标：${room.name}`
                    : isDynamiteRoomTargetingMode ? t("board.rooms.invalidDynamiteTarget")
                    : pendingEventTargetRooms.length > 0 && !isEventChoiceTargetRoom
                      ? t(room.state === "discovered" ? "board.rooms.invalidEventTarget" : "board.rooms.targetNotDiscovered")
                      : selectedInventoryUseEffectMode === "placeExplorer" && !isInventoryTargetRoom
                        ? t("board.rooms.targetNotDiscovered") : moveTargetTitle
                }
                className="pointer-events-auto relative h-full w-full overflow-visible rounded-[4px] border p-0 text-left transition duration-200 disabled:cursor-default"
                style={{
                  borderColor: isHelpingHandsTrollMoveTarget
                    ? "rgba(159, 225, 167, 0.96)"
                    : isBloodFromStoneSetupPlacementTarget
                      ? "rgba(74, 222, 128, 0.96)"
                      : isMonsterMoveTarget
                        ? "rgba(159, 225, 167, 0.96)"
                        : isDynamiteTargetRoom
                          ? "rgba(74, 222, 128, 0.96)"
                          : isMoveTarget
                            ? "rgba(118, 189, 153, 0.92)"
                            : isPendingRoomPlacementSlot
                              ? "rgba(74, 222, 128, 0.96)"
                              : isHauntTargetRoom
                                ? "rgba(74, 222, 128, 0.62)"
                                : canSelectRoomFocusAction
                                  ? "rgba(134, 239, 172, 0.96)"
                                  : isSelectedInventoryTargetRoom ||
                                      isSelectedEventChoiceTargetRoom ||
                                      isSelectedActiveMaskTargetRoom
                                    ? "rgba(34, 197, 94, 0.96)"
                                    : isRoomSelectionTarget
                                      ? "rgba(34, 197, 94, 0.68)"
                                      : shouldShowPassiveMoveTarget
                                        ? "rgba(96, 155, 125, 0.42)"
                                        : isExploreTarget
                                          ? "rgba(34, 197, 94, 0.20)"
                                          : "rgba(0, 0, 0, 0)",
                  backgroundColor: "transparent",
                  boxShadow: isActive
                    ? "0 0 16px rgba(105,174,128,0.14), 0 12px 22px rgba(0,0,0,0.22)"
                    : isHauntTargetRoom
                      ? "0 0 0 2px rgba(34,197,94,0.42), 0 0 20px rgba(34,197,94,0.28), 0 10px 18px rgba(0,0,0,0.18)"
                      : canSelectRoomFocusAction
                        ? "0 0 0 3px rgba(74,222,128,0.62), 0 0 28px rgba(34,197,94,0.48), 0 8px 16px rgba(0,0,0,0.18)"
                        : isHelpingHandsTrollMoveTarget
                          ? "0 0 0 3px rgba(159,225,167,0.58), 0 0 26px rgba(159,225,167,0.46), 0 8px 16px rgba(0,0,0,0.18)"
                          : isBloodFromStoneSetupPlacementTarget
                            ? "0 0 0 3px rgba(74,222,128,0.62), 0 0 28px rgba(34,197,94,0.48), 0 8px 16px rgba(0,0,0,0.18)"
                            : isMonsterMoveTarget
                              ? "0 0 0 3px rgba(159,225,167,0.58), 0 0 26px rgba(159,225,167,0.46), 0 8px 16px rgba(0,0,0,0.18)"
                              : isDynamiteTargetRoom
                                ? "0 0 0 3px rgba(74,222,128,0.62), 0 0 28px rgba(34,197,94,0.48), 0 8px 16px rgba(0,0,0,0.18)"
                                : isMoveTarget
                                  ? "0 0 0 3px rgba(118,189,153,0.52), 0 0 22px rgba(118,189,153,0.40), 0 8px 16px rgba(0,0,0,0.18)"
                                  : isSelectedInventoryTargetRoom ||
                                      isSelectedEventChoiceTargetRoom ||
                                      isSelectedActiveMaskTargetRoom
                                    ? "0 0 0 3px rgba(74,222,128,0.62), 0 0 28px rgba(34,197,94,0.48), 0 8px 16px rgba(0,0,0,0.18)"
                                    : isRoomSelectionTarget
                                      ? "0 0 0 2px rgba(74,222,128,0.48), 0 0 22px rgba(34,197,94,0.34), 0 8px 16px rgba(0,0,0,0.16)"
                                      : shouldShowPassiveMoveTarget
                                        ? "0 0 0 2px rgba(96,155,125,0.46), 0 0 18px rgba(96,155,125,0.24), 0 8px 16px rgba(0,0,0,0.16)"
                                        : isPendingRoomPlacementSlot
                                          ? "0 0 0 3px rgba(74,222,128,0.62), 0 0 28px rgba(34,197,94,0.48), 0 8px 16px rgba(0,0,0,0.18)"
                                          : isExploreTarget
                                            ? "0 0 0 2px rgba(74,222,128,0.48), 0 0 22px rgba(34,197,94,0.34), 0 8px 16px rgba(0,0,0,0.16)"
                                            : "0 8px 16px rgba(0,0,0,0.14)",
                  opacity: !isDiscovered
                    ? shouldDimForHauntTargetGuide
                      ? 0.58
                      : 1
                    : shouldDimForHauntTargetGuide
                      ? 0.62
                      : isActive ||
                          isHauntTargetRoom ||
                          canSelectRoomFocusAction ||
                          isBloodFromStoneSetupPlacementTarget ||
                          isHelpingHandsTrollMoveTarget ||
                          isMonsterMoveTarget ||
                          isDynamiteTargetRoom ||
                          isMoveTarget ||
                          isRoomSelectionTarget ||
                          shouldShowPassiveMoveTarget ||
                          isExploreTarget
                        ? 1
                        : 0.92,
                  filter: shouldDimForHauntTargetGuide
                    ? "saturate(0.70) brightness(0.76)"
                    : isHauntTargetRoom
                      ? "saturate(1.08) brightness(1.04)"
                      : undefined,
                }}
              >
                <div className="pointer-events-none absolute -inset-0.5 -z-10 rounded-[6px] bg-[rgba(0,0,0,0.12)] blur-[1px]" />
                <div
                  className={`pointer-events-none absolute inset-0 rounded-[3px] ${
                    isActive
                      ? "bg-[radial-gradient(circle_at_50%_42%,rgba(126,189,145,0.12),transparent_58%),linear-gradient(180deg,rgba(6,11,9,0.02),rgba(4,7,6,0.24))]"
                      : isHelpingHandsTrollMoveTarget
                        ? "bg-[radial-gradient(circle_at_50%_42%,rgba(159,225,167,0.16),transparent_58%)]"
                        : isMonsterMoveTarget
                          ? "bg-[radial-gradient(circle_at_50%_42%,rgba(159,225,167,0.16),transparent_58%)]"
                          : isDynamiteTargetRoom
                            ? "bg-[radial-gradient(circle_at_50%_42%,rgba(34,197,94,0.14),transparent_58%)]"
                            : isMoveTarget
                              ? "bg-[radial-gradient(circle_at_50%_42%,rgba(118,189,153,0.10),transparent_58%)]"
                              : shouldShowPassiveMoveTarget
                                ? "bg-[radial-gradient(circle_at_50%_42%,rgba(96,155,125,0.07),transparent_58%)]"
                                : "bg-[linear-gradient(180deg,rgba(3,6,5,0.02),rgba(3,5,5,0.16))]"
                  }`}
                  data-scene-legacy-tint=""
                />
                {isRoomSelectionTarget ? (
                  <span
                    data-testid={
                      isEventChoiceTargetRoom
                        ? `betrayal-room-event-choice-target-${room.id}`
                        : isInventoryTargetRoom
                          ? `betrayal-room-inventory-target-card-highlight-${room.id}`
                          : isDynamiteTargetRoom
                            ? `betrayal-room-dynamite-target-card-highlight-${room.id}`
                            : `betrayal-room-mask-target-card-highlight-${room.id}`
                    }
                    data-event-target-selected={
                      isEventChoiceTargetRoom
                        ? isSelectedEventChoiceTargetRoom
                          ? "true"
                          : "false"
                        : undefined
                    }
                    data-highlight-layer-count="1"
                    data-scene-legacy-highlight=""
                    data-highlight-style="solid"
                    className={`pointer-events-none absolute inset-0 z-30 rounded-[4px] border-[3px] bg-[rgba(34,197,94,0.07)] ${
                      isSelectedInventoryTargetRoom ||
                      isSelectedEventChoiceTargetRoom ||
                      isSelectedActiveMaskTargetRoom
                        ? "border-[#bbf7d0]"
                        : "border-[#4ade80]"
                    }`}
                  />
                ) : null}
                {canSelectRoomFocusAction ? (
                  <span
                    data-testid={`betrayal-room-focus-card-highlight-${room.id}`}
                    data-highlight-shape="room"
                    data-highlight-layer-count="1"
                    data-scene-legacy-highlight=""
                    data-highlight-style="solid"
                    className="pointer-events-none absolute inset-0 z-30 rounded-[4px] border-[3px] border-[#86efac] bg-[rgba(34,197,94,0.07)]"
                  />
                ) : null}
                {identityPresentation ? (
                  <div
                    data-testid={`betrayal-room-stripe-${room.id}`}
                    className={`absolute left-2 top-2 h-5 w-1.5 border border-white/10 ${identityPresentation.tone.stripe} ${
                      canExploreRoom ? "hidden" : ""
                    }`}
                  />
                ) : null}
                <div className="pointer-events-none absolute inset-0 rounded-[3px] ring-1 ring-inset ring-[rgba(222,192,133,0.05)]" />
                {(moveReachDoorEdgesByRoomId.get(room.id) ?? []).map((edge) => (
                  <span
                    key={`${room.id}-${edge}`}
                    data-testid={`betrayal-room-move-door-breath-${room.id}-${edge}`}
                    data-move-reach-doorway={edge}
                    aria-hidden="true"
                    className={`betrayal-map-move-door-breath betrayal-map-move-door-breath--${edge}`}
                  />
                ))}
                {(isReachableRoom && (moveCost ?? 1) > 1) || isSkeletonKeyMoveTarget ? (
                  <span
                    data-testid={`betrayal-room-move-cost-${room.id}`}
                    data-move-cost={moveCost ?? 1}
                    data-move-kind={moveKind ?? "normal"}
                    className="pointer-events-none absolute bottom-1 left-1 z-20 rounded border border-[rgba(184,219,194,0.5)] bg-[rgba(8,18,13,0.88)] px-1.5 py-1 text-[9px] font-bold leading-none text-[#d8f0df] shadow-[0_2px_7px_rgba(0,0,0,0.3)]"
                    title={moveTargetTitle}
                    aria-hidden="true"
                  >
                    {moveKind === "skeletonKey"
                      ? t("board.rooms.skeletonKeyMoveCostBadge", {
                          count: moveCost ?? 1,
                        })
                      : t("board.rooms.moveCostBadge", {
                          count: moveCost ?? 1,
                        })}
                  </span>
                ) : null}
                <div className="sr-only">
                  <span>{room.name}</span>
                  <span>{tone.label}</span>
                  {identityPresentation ? (
                    <span data-testid={`betrayal-room-identity-${room.id}`}>
                      {identityPresentation.label}
                    </span>
                  ) : null}
                  {isActive ? <span>{t("board.rooms.active")}</span> : null}
                </div>
                <BetrayalRoomMarkerLayerSurface
                  roomId={room.id}
                  markerTokens={room.markerTokens}
                  hauntTokens={visibleRoomHauntTokens}
                  discoveryReward={room.discoveryReward}
                  locale={locale}
                />
              </button>

              <BetrayalRoomEntityLayerSurface
                sceneArtwork
                roomId={room.id}
                occupants={occupants}
                monsters={monsters}
                visibleGirlToken={visibleGirlToken}
                sceneTutorialCommands={sceneTutorialCommands}
                tutorialHighlightTarget={tutorialHighlightTarget}
                selectedSceneMonsterMoveId={selectedSceneMonsterMoveId}
                slotRoom={room}
                hasGirlRoomSlot={room.id === girlRoomId}
                canSelectRoom={canSelectRoom}
                canPickUpMummyGirl={canPickUpMummyGirl}
                currentExplorerPlayerId={core.currentExplorer.playerId}
                interactionMode={interactionMode}
                traitorPlayerId={core.scenarioRuntime.traitorPlayerId}
                mummyMonsterId={mummyMonsterId}
                activeHauntTargetGuide={activeHauntTargetGuide}
                hauntActionKind={hauntActionKind}
                selectedInventoryUseEffectMode={selectedInventoryUseEffectMode}
                maskTargetTokens={maskTargetTokens}
                isTradeOrLootTargetSelectionActive={
                  isTradeOrLootTargetSelectionActive
                }
                activeTradeTargets={activeTradeTargets}
                corpseLootTargets={corpseLootTargets}
                healTargetExplorers={healTargetExplorers}
                dustTargetPlayerIds={dustTargetPlayerIds}
                magicCameraPhotoTargetPlayerIds={magicCameraPhotoTargetPlayerIds}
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
                selectedInventoryTargetPlayerId={selectedInventoryTargetPlayerId}
                activeMaskTargetTokenId={activeMaskTargetTokenId}
                selectedPreviewTradeTargetPlayerId={
                  selectedPreviewTradeTargetPlayerId
                }
                selectedDustTargetPlayerId={selectedDustTargetPlayerId}
                visibleFeedback={visibleFeedback}
                traitChangeFeedbackByPlayerId={traitChangeFeedbackByPlayerId}
                movingExplorerPlayerId={movingExplorerPlayerId}
                isHauntTargetRoom={isHauntTargetRoom}
                isHelpingHandsTrollHandMoveMode={
                  isHelpingHandsTrollHandMoveMode
                }
                helpingHandsMovableTrollHandIds={helpingHandsMovableTrollHandIds}
                isMonsterMoveMode={isMonsterMoveMode}
                monsterMovableIds={monsterMovableIds}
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
                  selectedPeekabooSameRoomMonsterId
                }
                monsterStatusById={monsterStatusById}
                movingMonsterId={movingMonsterId}
                locale={locale}
                matchData={matchData}
                resolveMonsterRelationToExplorer={resolveMonsterRelationToExplorer}
                attackImpactPresentationKey={attackImpactPresentationKey}
                attackImpactByPlayerId={attackImpactByPlayerId}
                onSelectExplorerTarget={onSelectExplorerTarget}
                attackPreview={attackPreview}
                onOpenExplorerDetails={onOpenExplorerDetails}
                movableExplorerPlayerId={movableExplorerPlayerId}
                explorerMoveSelected={interactionMode === "move"}
                onToggleExplorerMove={onToggleExplorerMove}
                onSelectMonsterTarget={onSelectMonsterTarget}
                onSelectHelpingHandsTrollHandMoveMonster={
                  onSelectHelpingHandsTrollHandMoveMonster
                }
                onSelectMonsterMoveMonster={onSelectMonsterMoveMonster}
                onSelectMonsterAttackMonster={onSelectMonsterAttackMonster}
                onOpenMonsterDetails={onOpenMonsterDetails}
                onPickUpMummyGirl={onPickUpMummyGirl}
              />
              {shouldShowPassiveMoveTarget ? (
                <span
                  data-testid={`betrayal-room-move-card-highlight-${room.id}`}
                  data-highlight-layer-count="1"
                  data-scene-legacy-highlight=""
                  data-highlight-style="solid"
                  className="pointer-events-none absolute inset-0 z-20 rounded-[4px] border-[3px] border-[#6aa986] bg-[rgba(106,169,134,0.06)]"
                  title={moveTargetTitle}
                />
              ) : null}
              {isHelpingHandsTrollMoveTarget ? (
                <span
                  data-testid={`betrayal-room-helping-hands-troll-move-target-${room.id}`}
                  data-highlight-layer-count="1"
                  data-scene-legacy-highlight=""
                  data-highlight-style="solid"
                  className="pointer-events-none absolute inset-0 z-30 rounded-[4px] border-[3px] border-[#9fe1a7] bg-[rgba(159,225,167,0.07)]"
                  title={t("board.status.helpingHandsTrollMoveTarget", {
                    monster: helpingHandsTrollMoveMonsterName ?? "",
                    room: room.name,
                  })}
                />
              ) : null}
              {isMonsterMoveTarget ? (
                <span
                  data-testid={`betrayal-room-monster-move-target-${room.id}`}
                  data-highlight-layer-count="1"
                  data-scene-legacy-highlight=""
                  data-highlight-style="solid"
                  className="pointer-events-none absolute inset-0 z-30 rounded-[4px] border-[3px] border-[#9fe1a7] bg-[rgba(159,225,167,0.07)]"
                  title={t("board.status.monsterMoveTarget", {
                    monster: monsterMoveMonsterName ?? "",
                    room: room.name,
                  })}
                />
              ) : null}
              {isBloodFromStoneSetupPlacementTarget ? (
                <>
                  <span
                    data-testid={`betrayal-room-blood-from-stone-setup-target-${room.id}`}
                    data-blood-from-stone-setup-selected-count={
                      bloodFromStoneSetupPlacementCountForRoom
                    }
                    data-blood-from-stone-setup-selectable={
                      canSelectBloodFromStoneSetupPlacementRoom
                        ? "true"
                        : "false"
                    }
                    data-highlight-layer-count="1"
                    data-scene-legacy-highlight=""
                    data-highlight-style="solid"
                    className={`pointer-events-none absolute inset-0 z-30 rounded-[4px] border-[3px] bg-[rgba(34,197,94,0.07)] ${
                      bloodFromStoneSetupPlacementCountForRoom > 0
                        ? "border-[#bbf7d0]"
                        : "border-[#4ade80]"
                    }`}
                    title={t("board.status.bloodFromStoneSetupPlacementTarget", {
                      room: room.name,
                    })}
                  />
                  {bloodFromStoneSetupPlacementCountForRoom > 0 ? (
                    <span
                      data-testid={`betrayal-room-blood-from-stone-setup-count-${room.id}`}
                      className="pointer-events-none absolute right-1 top-1 z-40 rounded-[4px] border border-[#bbf7d0] bg-[rgba(5,46,22,0.92)] px-1.5 py-0.5 text-[10px] font-black leading-none text-[#dcfce7] shadow-[0_3px_10px_rgba(0,0,0,0.34)]"
                      aria-hidden="true"
                    >
                      {t("board.status.bloodFromStoneSetupPlacementRoomToken", {
                        count: bloodFromStoneSetupPlacementCountForRoom,
                      })}
                    </span>
                  ) : null}
                </>
              ) : null}
              {isExploreTarget && sceneRoomAllowed ? (
                <span
                  data-testid={`betrayal-room-explore-target-${room.id}`}
                  data-room-placement-selected={
                    isPendingRoomPlacementSlot ? "true" : undefined
                  }
                  data-highlight-layer-count="1"
                  data-scene-legacy-highlight=""
                  data-highlight-style="solid"
                  className={`pointer-events-none absolute inset-0 z-30 grid place-items-center rounded-[4px] border-[3px] bg-[rgba(34,197,94,0.07)] ${
                    isPendingRoomPlacementSlot
                      ? "border-[#bbf7d0]"
                      : "border-[#4ade80]"
                  }`}
                  title={t("board.rooms.explorable")}
                >
                  {canExploreRoom ? <span className="betrayal-map-explore-mark" aria-hidden="true">?</span> : null}
                </span>
              ) : null}
              {isPendingRoomPlacementSlot &&
              pendingRoomPlacementPreview &&
              selectedRoomOrientationOption ? (
                <>
                  {selectedRoomOrientationOption.doorways.map(
                    (doorway, doorwayIndex) => {
                      const connectingEdge = resolveOppositeRoomEdge(
                        pendingRoomPlacementPreview.entryEdge,
                      );
                      const isConnectingDoor = doorway.edge === connectingEdge;
                      return (
                        <span
                          key={`${doorway.edge}-${doorwayIndex}`}
                          data-testid={`betrayal-room-placement-door-${doorway.edge}-${doorwayIndex}`}
                          data-connecting-door={
                            isConnectingDoor ? "true" : undefined
                          }
                          aria-hidden="true"
                          className={`pointer-events-none absolute z-30 grid h-4 w-4 place-items-center rounded-full border text-[9px] font-black leading-none ${
                            resolveRoomEdgeMarkerClass(doorway.edge)
                          } ${
                            isConnectingDoor
                              ? "border-[#fff1b8] bg-[#f4cf77] text-[#1e1609] shadow-[0_0_14px_rgba(244,207,119,0.92)]"
                              : "border-[rgba(238,204,126,0.74)] bg-[rgba(21,15,8,0.86)] text-[#f4cf77]"
                          }`}
                        >
                          {isConnectingDoor ? "•" : ""}
                        </span>
                      );
                    },
                  )}
                  {pendingRoomPlacementPreview.orientationOptions.length >= 2 ? (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute right-1.5 top-1.5 z-30 grid h-6 w-6 place-items-center rounded-full border border-[rgba(238,204,126,0.72)] bg-[rgba(12,14,10,0.84)] text-[13px] font-black text-[#fff1b8] shadow-[0_4px_10px_rgba(0,0,0,0.42)]"
                    >
                      ↻
                    </span>
                  ) : null}
                </>
              ) : null}
              {pendingEventFocusesMapTarget ? null : (
                <button
                  type="button"
                  onPointerDown={(event) => {
                    event.stopPropagation();
                  }}
                  onClick={(event) => {
                    event.stopPropagation();
                    onOpenRoomPreview(room.id);
                  }}
                  data-testid={`betrayal-room-preview-${room.id}`}
                  data-scene-room-inspect={room.id}
                  disabled={hiddenTableChrome}
                  className="pointer-events-auto absolute bottom-2 right-2 z-30 grid h-7 w-7 place-items-center rounded-[5px] border border-[rgba(222,192,133,0.34)] bg-[rgba(7,10,8,0.7)] text-[#f0d29a] opacity-0 shadow-[0_5px_10px_rgba(0,0,0,0.24)] transition group-hover:opacity-78 hover:bg-[rgba(36,28,19,0.88)] hover:opacity-100 focus:opacity-100"
                  title={t("board.rooms.preview")}
                >
                  <Search size={13} />
                  <span className="sr-only">{t("board.rooms.preview")}</span>
                </button>
              )}
            </div>
          );
        })}
      </BetrayalRoomViewport>
      </BetrayalFloorScene>
      </AnimatePresence>
      {pendingRoomPlacementFailureText ? (
        <BetrayalRoomPlacementFailureBanner
          text={pendingRoomPlacementFailureText}
        />
      ) : null}
      {pendingRoomPlacementPreview &&
      selectedRoomOrientationOption ? (
        <BetrayalRoomPlacementSurface
          preview={pendingRoomPlacementPreview}
          selectedOrientationOption={selectedRoomOrientationOption}
          selectedOrientationTurns={selectedRoomOrientationTurns}
          adjustmentText={pendingRoomPlacementAdjustmentText}
          tileAdjustmentOptions={pendingRoomTileAdjustmentOptions}
          selectedTileAdjustmentOption={selectedRoomTileAdjustmentOption}
          locale={locale}
          onRotate={onRotateRoomPlacement}
          onCancel={onCancelRoomPlacement}
          onConfirm={onConfirmRoomPlacement}
          onSelectTileAdjustment={onSelectRoomTileAdjustment}
        />
      ) : null}
      <BetrayalRoomFloorSwitcherSurface
        selectedFloor={selectedFloor}
        upperFloor={upperFloor}
        lowerFloor={lowerFloor}
        upperFloorHasSelectionTarget={upperFloorHasSelectionTarget}
        lowerFloorHasSelectionTarget={lowerFloorHasSelectionTarget}
        hasCrossFloorMoveTargets={hasCrossFloorMoveTargets}
        hasCrossFloorRoomSelectionTargets={hasCrossFloorRoomSelectionTargets}
        hidden={hiddenTableChrome}
        onSelectFloor={onSelectFloor}
      />
    </div>
  );
}
