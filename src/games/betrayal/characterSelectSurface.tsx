import "./manor/flow.css";
import React from "react";
import { ChevronRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import { HudPortal, UI_Z_INDEX } from "../../core";
import { ManorImage } from "./atlasFrameSurface";
import type { MatchPlayerInfo } from "../../engine/transport/protocol";
import { playSound } from "../../lib/audio/useGameAudio";
import {
  EXPLORER_CATALOG,
  type BetrayalCore,
  type BetrayalTraitKey,
} from "./game";
import { BETRAYAL_SCENARIO_PAGE_TURN_KEY } from "./audio.config";
import { BETRAYAL_TITLE_BANNER_ASSET } from "./uiAssets";
import {
  buildScenarioReaderPages,
  formatScenarioCardSummary,
  formatScenarioCardTitle,
  resolveScenarioCardDossier,
  resolveScenarioBookSpreadPages,
  type ScenarioBookTurnSnapshot,
} from "./scenarioReader";
import {
  getBetrayalScenarioCardCandidate,
  resolveImplementedScenarioIdForCard,
  type BetrayalScenarioCardId,
} from "./scenarioConfig";
import { BetrayalReferenceOverlaySurface } from "./referenceOverlaySurface";
import { TRAIT_LABEL_LOCAL, TRAIT_TONE_CLASS } from "./traitTrackSurface";
import { BETRAYAL_TRAIT_MARKER_ASSETS } from "./traitAssets";
import { resolvePlayerName } from "./playerPresentation";

const SCENARIO_READER_MODAL_Z_INDEX = UI_Z_INDEX.modalContent;

function ExplorerPentagonCard({
  explorer,
  selected,
  ready,
  taken,
  playerLabel,
  compact = false,
  portraitHeight,
  effectiveLocale,
  onClick,
}: {
  explorer: (typeof EXPLORER_CATALOG)[number];
  selected: boolean;
  ready: boolean;
  taken: boolean;
  playerLabel?: string | null;
  compact?: boolean;
  portraitHeight?: number;
  effectiveLocale: string;
  onClick?: () => void;
}) {
  const stateLabel =
    taken && !selected
      ? `${playerLabel ?? "其他玩家"}已占用`
      : ready
        ? `${playerLabel ?? "当前玩家"}已就绪`
        : selected
          ? `${playerLabel ?? "当前玩家"}已选择`
          : "选择";
  const assetHeight = portraitHeight ?? (compact ? 232 : 280);
  const widthClass = compact
    ? "w-[224px]"
    : "w-full max-w-[348px]";
  const statusBadgeClass =
    taken && !selected
      ? "bg-[rgba(24,23,18,0.92)] text-[#e8d7a9]"
      : ready
        ? "bg-[rgba(19,43,25,0.86)] text-[#b8f0a8]"
        : selected
          ? "bg-[rgba(34,55,18,0.88)] text-[#dfff8f]"
          : "bg-[rgba(22,17,12,0.76)] text-[#e4c983]";
  const pentagonClipPath = "polygon(50% 1%, 96% 35%, 79% 99%, 21% 99%, 4% 35%)";

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={taken && !selected}
      data-testid={`betrayal-character-card-${explorer.explorerId}`}
      aria-label={`${explorer.displayName}，${stateLabel}`}
      aria-pressed={selected}
      title={stateLabel}
      className={`group relative ${widthClass} text-left transition duration-200 ${
        selected
          ? "drop-shadow-[0_0_28px_rgba(181,239,66,0.44)]"
          : taken
            ? "cursor-not-allowed"
            : "hover:-translate-y-1 hover:drop-shadow-[0_0_18px_rgba(211,179,109,0.28)]"
      }`}
    >
      <div
        className="relative flex w-full items-end justify-center"
        style={{ height: assetHeight }}
      >
        {selected ? (
          <div
            className="pointer-events-none absolute inset-x-[8%] bottom-[5%] top-[2%] bg-[rgba(181,239,66,0.18)] blur-2xl"
            style={{ clipPath: pentagonClipPath }}
          />
        ) : null}
        {selected || ready || taken ? (
          <div
            data-testid={`betrayal-character-card-${explorer.explorerId}-state-outline`}
            data-highlight-shape="pentagon"
            className={`pointer-events-none absolute inset-x-[8%] bottom-[5%] top-[2%] z-20 border-[3px] ${
              taken && !selected
                ? "border-[#5c5548]/80"
                : ready
                  ? "border-[#77bb77]/90 shadow-[0_0_18px_rgba(119,187,119,0.34)]"
                  : "border-[#b5ef42]/95 shadow-[0_0_22px_rgba(181,239,66,0.42)]"
            }`}
            style={{ clipPath: pentagonClipPath }}
          />
        ) : null}
        <ManorImage
          src={explorer.portraitAsset}
          locale={effectiveLocale}
          alt={explorer.displayName}
          className={`relative z-10 h-full w-full object-contain ${
            taken ? "opacity-55 grayscale" : ""
          }`}
        />
      </div>
      {playerLabel ? (
        <div
          data-testid={`betrayal-character-card-${explorer.explorerId}-player-label`}
          className={`pointer-events-none absolute right-2 top-2 z-30 min-w-8 border px-2 py-1 text-center text-[11px] font-black leading-none tracking-[0.08em] shadow-[0_8px_18px_rgba(0,0,0,0.32)] ${statusBadgeClass}`}
          aria-hidden="true"
        >
          {playerLabel}
        </div>
      ) : null}
    </button>
  );
}

export function CharacterSelectScreen({
  core,
  matchData,
  effectiveLocale,
  viewerPlayerId,
  selectedExplorerId,
  onSelectExplorer,
  onConfirmExplorer,
  onProposeScenarioCard,
  onConfirmScenarioCard,
  onStartScenario,
  quickStart = false,
}: {
  quickStart?: boolean;
  core: BetrayalCore;
  matchData?: MatchPlayerInfo[];
  effectiveLocale: string;
  viewerPlayerId: string;
  selectedExplorerId: string;
  onSelectExplorer: (explorerId: string) => void;
  onConfirmExplorer: () => void;
  onProposeScenarioCard: (candidateId: BetrayalScenarioCardId) => void;
  onConfirmScenarioCard: () => void;
  onStartScenario: () => void;
}) {
  const { t } = useTranslation("game-betrayal");
  const selectedExplorer =
    EXPLORER_CATALOG.find((item) => item.explorerId === selectedExplorerId) ??
    EXPLORER_CATALOG[0]!;
  const readySet = new Set(core.readyPlayerIds);
  const isReady = readySet.has(viewerPlayerId);
  const selectedByExplorerId = new Map(
    Object.entries(core.selectedExplorerByPlayerId).map(
      ([playerId, explorerId]) => [explorerId, playerId],
    ),
  );
  const ownerId = selectedByExplorerId.get(selectedExplorerId);
  const selectionTaken = ownerId !== undefined && ownerId !== viewerPlayerId;
  const alternatives = EXPLORER_CATALOG.filter(({ explorerId }) => {
    const owner = selectedByExplorerId.get(explorerId);
    return explorerId !== selectedExplorerId && (!owner || owner === viewerPlayerId);
  });
  const scenarioCardCandidates = React.useMemo(
    () =>
      core.scenarioCandidateIds.map((candidateId) =>
        getBetrayalScenarioCardCandidate(candidateId),
      ),
    [core.scenarioCandidateIds],
  );
  const proposedScenarioCard = getBetrayalScenarioCardCandidate(
    core.proposedScenarioCardId,
  );
  const proposedScenarioCardTitle = formatScenarioCardTitle(
    proposedScenarioCard,
    effectiveLocale,
  );
  const proposedScenarioIsPlayable = Boolean(
    resolveImplementedScenarioIdForCard(core.proposedScenarioCardId),
  );
  const scenarioCardConfirmed =
    core.scenarioCardConfirmations[viewerPlayerId] ===
    core.proposedScenarioCardId;
  const scenarioParticipantPlayerIds = Object.keys(
    core.selectedExplorerByPlayerId,
  );
  const scenarioConfirmedCount = scenarioParticipantPlayerIds.filter(
    (playerId) =>
      core.scenarioCardConfirmations[playerId] === core.proposedScenarioCardId,
  ).length;
  const scenarioParticipantCount = scenarioParticipantPlayerIds.length;
  const scenarioAllParticipantsConfirmed =
    scenarioParticipantCount > 0 &&
    scenarioConfirmedCount === scenarioParticipantCount;
  const allPlayersSelected =
    core.playerIds.length > 0 &&
    core.playerIds.every((playerId) => Boolean(core.selectedExplorerByPlayerId[playerId]));
  const allPlayersReady =
    core.playerIds.length > 0 &&
    core.playerIds.every((playerId) => readySet.has(playerId));
  const allPlayersConfirmedScenario =
    allPlayersSelected &&
    core.playerIds.every(
      (playerId) => core.scenarioCardConfirmations[playerId] === core.proposedScenarioCardId,
    );
  const scenarioReadyForStart =
    allPlayersSelected &&
    allPlayersReady &&
    allPlayersConfirmedScenario &&
    scenarioAllParticipantsConfirmed;
  const scenarioConfirmationStatusLabel =
    scenarioParticipantCount > 0
      ? t("board.characterSelect.scenarioConfirmationCount", {
          confirmed: scenarioConfirmedCount,
          total: scenarioParticipantCount,
        })
      : t("board.characterSelect.scenarioNoParticipants");
  const [
    scenarioCardConfirmationSettling,
    setScenarioCardConfirmationSettling,
  ] = React.useState(false);
  const scenarioCardConfirmationSettlingRef = React.useRef(false);
  const scenarioCardConfirmationSettlingTimerRef = React.useRef<number | null>(
    null,
  );
  const [entry, setEntry] = React.useState<{ explorer: string; scenario: BetrayalScenarioCardId } | null>(null);
  const primaryActionDisabled =
    isReady &&
    (!proposedScenarioIsPlayable ||
      (scenarioCardConfirmed &&
        (!scenarioReadyForStart || scenarioCardConfirmationSettling)));
  const primaryActionLabel = !isReady
    ? t("board.characterSelect.confirm")
    : !scenarioCardConfirmed
      ? t("board.characterSelect.confirmScenarioCard")
      : !scenarioReadyForStart
        ? t("board.characterSelect.scenarioConfirmed")
        : proposedScenarioIsPlayable
          ? t("board.characterSelect.startScenario")
          : t("board.characterSelect.cannotStartPendingScenario");
  const [availableOnly, setAvailableOnly] = React.useState(quickStart);
  const [scenarioSelectionOpen, setScenarioSelectionOpen] =
    React.useState(false);
  const [scenarioDetailsOpen, setScenarioDetailsOpen] = React.useState(false);
  const [
    scenarioReaderBookSpreadIndex,
    setScenarioReaderBookSpreadIndex,
  ] = React.useState(0);
  const [scenarioReaderTurnDirection, setScenarioReaderTurnDirection] =
    React.useState<"back" | "forward" | null>(null);
  const [scenarioReaderTurnSnapshot, setScenarioReaderTurnSnapshot] =
    React.useState<ScenarioBookTurnSnapshot | null>(null);

  React.useEffect(() => {
    if (!isReady) {
      setScenarioSelectionOpen(false);
      setScenarioDetailsOpen(false);
      setScenarioReaderBookSpreadIndex(0);
      setScenarioReaderTurnDirection(null);
      setScenarioReaderTurnSnapshot(null);
    }
  }, [isReady]);
  React.useEffect(
    () => () => {
      if (scenarioCardConfirmationSettlingTimerRef.current) {
        window.clearTimeout(scenarioCardConfirmationSettlingTimerRef.current);
      }
    },
    [],
  );

  // Only expedite the local human seat. Each next command requires the previous
  // authoritative snapshot and the exact choice the player agreed to.
  const submitted = React.useRef<"explorer" | "scenario" | "start" | null>(null);
  const enter = () => {
    if (!quickStart || selectionTaken || !proposedScenarioIsPlayable || entry) return;
    submitted.current = null;
    setEntry({ explorer: selectedExplorerId, scenario: core.proposedScenarioCardId });
  };
  React.useEffect(() => {
    if (!entry) return;
    if (!quickStart || selectionTaken || !proposedScenarioIsPlayable || entry.explorer !== selectedExplorerId ||
        entry.scenario !== core.proposedScenarioCardId) {
      setEntry(null);
      return;
    }
    if (!isReady) {
      if (submitted.current !== "explorer") {
        submitted.current = "explorer";
        onConfirmExplorer();
      }
    } else if (!scenarioCardConfirmed) {
      if (submitted.current !== "scenario") {
        submitted.current = "scenario";
        onConfirmScenarioCard();
      }
    } else if (scenarioReadyForStart && submitted.current !== "start") {
      submitted.current = "start";
      onStartScenario();
    }
  }, [entry, quickStart, selectionTaken, proposedScenarioIsPlayable, selectedExplorerId, core.proposedScenarioCardId,
    isReady, scenarioCardConfirmed, scenarioReadyForStart, onConfirmExplorer, onConfirmScenarioCard, onStartScenario]);

  const handlePrimaryAction = React.useCallback(() => {
    if (!isReady) {
      onConfirmExplorer();
      return;
    }
    if (!scenarioCardConfirmed) {
      scenarioCardConfirmationSettlingRef.current = true;
      setScenarioCardConfirmationSettling(true);
      if (scenarioCardConfirmationSettlingTimerRef.current) {
        window.clearTimeout(scenarioCardConfirmationSettlingTimerRef.current);
      }
      onConfirmScenarioCard();
      scenarioCardConfirmationSettlingTimerRef.current = window.setTimeout(
        () => {
          scenarioCardConfirmationSettlingRef.current = false;
          setScenarioCardConfirmationSettling(false);
          scenarioCardConfirmationSettlingTimerRef.current = null;
        },
        350,
      );
      return;
    }
    if (scenarioCardConfirmationSettlingRef.current) {
      return;
    }
    onStartScenario();
  }, [
    isReady,
    onConfirmExplorer,
    onConfirmScenarioCard,
    onStartScenario,
    scenarioCardConfirmed,
  ]);

  const handleScenarioCardPropose = React.useCallback(
    (candidateId: BetrayalScenarioCardId) => {
      onProposeScenarioCard(candidateId);
      setScenarioDetailsOpen(false);
      setScenarioReaderBookSpreadIndex(0);
      setScenarioReaderTurnDirection(null);
      setScenarioReaderTurnSnapshot(null);
    },
    [onProposeScenarioCard],
  );

  const handleScenarioDialogClose = React.useCallback(
    (event?: React.SyntheticEvent) => {
      event?.stopPropagation();
      window.setTimeout(() => {
        setScenarioSelectionOpen(false);
        setScenarioDetailsOpen(false);
        setScenarioReaderBookSpreadIndex(0);
      setScenarioReaderTurnDirection(null);
        setScenarioReaderTurnSnapshot(null);
      }, 0);
    },
    [
      setScenarioDetailsOpen,
      setScenarioReaderBookSpreadIndex,
      setScenarioSelectionOpen,
    ],
  );
  const handleScenarioReaderClose = React.useCallback(
    (event?: React.SyntheticEvent) => {
      event?.stopPropagation();
      setScenarioDetailsOpen(false);
      setScenarioReaderBookSpreadIndex(0);
      setScenarioReaderTurnDirection(null);
      setScenarioReaderTurnSnapshot(null);
    },
    [],
  );
  React.useEffect(() => {
    if (!scenarioSelectionOpen) return;
    const dismiss = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.key !== "Escape" || event.repeat) return;
      event.preventDefault();
      if (scenarioDetailsOpen) handleScenarioReaderClose();
      else handleScenarioDialogClose();
    };
    document.addEventListener("keydown", dismiss);
    return () => document.removeEventListener("keydown", dismiss);
  }, [scenarioSelectionOpen, scenarioDetailsOpen, handleScenarioReaderClose, handleScenarioDialogClose]);

  const handleScenarioDetailsOpen = React.useCallback(
    (event: React.SyntheticEvent) => {
      event.stopPropagation();
      setScenarioDetailsOpen(true);
    },
    [],
  );
  const scenarioReaderDossier =
    resolveScenarioCardDossier(proposedScenarioCard);
  const scenarioReaderTitle = t(scenarioReaderDossier.titleKey);
  // 角色选择阶段只是阅读剧本预览，不属于进入游戏后的开局剧情幕。
  // 开局黑幕只由 preHaunt 的真实开始流程负责展示。
  const scenarioReaderOpeningSection = null;
  const scenarioReaderPages = buildScenarioReaderPages(
    scenarioReaderDossier,
    "all",
  );
  const scenarioReaderBookSpreadCount = Math.max(
    1,
    Math.ceil(scenarioReaderPages.length / 2),
  );
  const scenarioReaderLeftPage =
    scenarioReaderPages[scenarioReaderBookSpreadIndex * 2] ?? null;
  const scenarioReaderRightPage =
    scenarioReaderPages[scenarioReaderBookSpreadIndex * 2 + 1] ?? null;
  const canTurnScenarioReaderBack = scenarioReaderBookSpreadIndex > 0;
  const canTurnScenarioReaderForward =
    scenarioReaderBookSpreadIndex < scenarioReaderBookSpreadCount - 1;
  const handleScenarioReaderTurn = (direction: "back" | "forward") => {
    if (scenarioReaderTurnDirection) return;
    const nextBookSpreadIndex =
      direction === "back"
        ? Math.max(0, scenarioReaderBookSpreadIndex - 1)
        : Math.min(
            scenarioReaderBookSpreadCount - 1,
            scenarioReaderBookSpreadIndex + 1,
          );
    const didTurn =
      nextBookSpreadIndex !== scenarioReaderBookSpreadIndex;
    if (!didTurn) return;
    setScenarioReaderTurnSnapshot({
      fromPages: resolveScenarioBookSpreadPages(
        scenarioReaderPages,
        scenarioReaderBookSpreadIndex,
      ),
      toPages: resolveScenarioBookSpreadPages(
        scenarioReaderPages,
        nextBookSpreadIndex,
      ),
    });
    playSound(BETRAYAL_SCENARIO_PAGE_TURN_KEY);
    setScenarioReaderTurnDirection(direction);
    setScenarioReaderBookSpreadIndex(nextBookSpreadIndex);
  };
  const completeReaderTurn = React.useCallback(() => {
    setScenarioReaderTurnDirection(null);
    setScenarioReaderTurnSnapshot(null);
  }, []);

  return (
    <div
      data-testid="betrayal-character-select-screen"
      data-local-entry={quickStart || undefined}
      data-tutorial-id="betrayal-character-select-screen"
      className="relative flex h-full min-h-full flex-col overflow-hidden bg-[#09110f] text-[#f1e8d4]"
      style={{
        backgroundImage: [
          "radial-gradient(circle at 18% 22%, rgba(118,178,82,0.16), transparent 19%)",
          "radial-gradient(circle at 72% 14%, rgba(196,167,98,0.08), transparent 24%)",
          "repeating-linear-gradient(90deg, rgba(38,52,44,0.03) 0 2px, rgba(0,0,0,0) 2px 28px)",
          "linear-gradient(180deg, #10201a 0%, #07100e 100%)",
        ].join(","),
      }}
    >
      <div className="mx-auto flex h-full w-full max-w-none p-3">
        <div className="relative flex h-full w-full flex-col overflow-hidden rounded-[18px] bg-[rgba(8,15,13,0.94)] shadow-[0_24px_60px_rgba(0,0,0,0.42)] ring-1 ring-[rgba(216,191,129,0.16)]">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_18%,rgba(132,170,82,0.06),transparent_28%)]" />

          <header
            className="grid min-h-[104px] bg-[linear-gradient(180deg,rgba(10,16,14,0.98),rgba(9,15,13,0.94))]"
            style={{
              gridTemplateColumns:
                "360px minmax(0, 1fr) 240px",
            }}
          >
            <div className="relative flex items-center overflow-hidden px-6 py-3">
              <div className="pointer-events-none absolute inset-x-4 top-0 h-px bg-[linear-gradient(90deg,transparent,rgba(214,191,129,0.26),transparent)]" />
              <div className="pointer-events-none absolute inset-x-4 bottom-0 h-px bg-[linear-gradient(90deg,transparent,rgba(214,191,129,0.14),transparent)]" />
              <div className="relative flex h-[72px] w-full items-center overflow-hidden bg-[linear-gradient(180deg,rgba(8,12,11,0.74),rgba(5,8,7,0.92))] px-3">
                <ManorImage
                  src={BETRAYAL_TITLE_BANNER_ASSET}
                  locale={effectiveLocale}
                  alt={t("title")}
                  className="relative h-[56px] w-full object-contain object-left"
                />
              </div>
            </div>
            <div className="relative flex items-center justify-center px-6 py-4 text-center">
              <div className="pointer-events-none absolute left-[16%] top-1/2 flex items-center gap-2">
                <span className="h-px w-16 bg-[linear-gradient(90deg,transparent,#9f854d)]" />
                <span className="h-1.5 w-1.5 rotate-45 border border-[rgba(209,177,111,0.72)] bg-[rgba(209,177,111,0.14)]" />
              </div>
              <div className="pointer-events-none absolute right-[16%] top-1/2 flex items-center gap-2">
                <span className="h-1.5 w-1.5 rotate-45 border border-[rgba(209,177,111,0.72)] bg-[rgba(209,177,111,0.14)]" />
                <span className="h-px w-16 bg-[linear-gradient(90deg,#9f854d,transparent)]" />
              </div>
              <div className="text-[24px] font-semibold uppercase tracking-[0.28em] text-[#e7c783]">
                {scenarioCardConfirmed && isReady ? proposedScenarioCardTitle : t("board.characterSelect.title")}
              </div>
            </div>
            <div>
              <div className="flex h-full flex-col items-center justify-center py-3 pl-4 pr-24 text-center">
                <div className="text-xs uppercase tracking-[0.2em] text-[#d8bf81]">
                  {t("board.characterSelect.playersLabel")}
                </div>
                <div className="mt-1 text-[22px] font-semibold text-[#a8e850]">
                  {core.readyPlayerIds.length}/{core.playerIds.length}
                </div>
                <div className="mt-1 text-[10px] uppercase tracking-[0.16em] text-[#9e8c69]">
                  {t("board.characterSelect.readyCountLabel")}
                </div>
              </div>
            </div>
          </header>

          <main
            className="grid min-h-0 flex-1 gap-0 px-5 pb-3 pt-4"
            style={{
              gridTemplateColumns:
                "472px minmax(0, 1fr)",
            }}
          >
            <aside className="relative flex min-h-0 flex-col pr-6">
              <section
                data-testid="betrayal-character-detail-scroll"
                className="custom-scrollbar relative flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden overscroll-contain px-5 pb-4 pt-4"
              >
                <div
                  data-testid="betrayal-character-detail-content"
                  className="flex min-h-full w-full flex-col"
                >
                  <div className="flex justify-center px-2 pt-1">
                    <ExplorerPentagonCard
                      explorer={selectedExplorer}
                      portraitHeight={232}
                      selected
                      ready={isReady}
                      taken={false}
                      effectiveLocale={effectiveLocale}
                    />
                  </div>
                  <section className="relative mt-2 flex-1 overflow-visible px-1 pb-2 pt-2">
                  <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-[linear-gradient(90deg,transparent,rgba(214,191,129,0.34),transparent)]" />
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-[linear-gradient(90deg,transparent,rgba(214,191,129,0.14),transparent)]" />
                  <div className="grid gap-2">
                    <h2 className="truncate text-[24px] font-semibold uppercase tracking-[0.14em] text-[#f3dfae]">
                      {selectedExplorer.displayName}
                    </h2>

                  </div>
                  <div className="relative mt-2 px-0.5 py-0.5">
                    <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-[linear-gradient(90deg,transparent,rgba(214,191,129,0.18),transparent)]" />
                    <div className="mb-2 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-[#d8bf81]">
                      <span className="h-px flex-1 bg-[linear-gradient(90deg,transparent,rgba(214,191,129,0.28))]" />
                      <span>{t("board.characterSelect.traitsTitle")}</span>
                      <span className="h-px flex-1 bg-[linear-gradient(90deg,rgba(214,191,129,0.28),transparent)]" />
                    </div>
                    <div className="grid gap-2">
                      {(
                        [
                          "might",
                          "speed",
                          "knowledge",
                          "sanity",
                        ] as BetrayalTraitKey[]
                      ).map((trait) => (
                        <div
                          key={trait}
                          className="grid grid-cols-[92px_minmax(0,1fr)_28px] items-center gap-3 text-sm"
                        >
                          <span
                            className={`inline-flex items-center gap-1 font-semibold ${TRAIT_TONE_CLASS[trait].text}`}
                          >
                            <ManorImage
                              src={BETRAYAL_TRAIT_MARKER_ASSETS[trait]}
                              locale={effectiveLocale}
                              alt=""
                              className="h-4 w-4 object-contain opacity-86"
                            />
                            {TRAIT_LABEL_LOCAL[trait]}
                          </span>
                          <div className="grid grid-cols-6 gap-1.5">
                            {Array.from({ length: 6 }).map((_, index) => (
                              <span
                                key={index}
                                className={`h-3.5 rounded-[2px] border ${
                                  index < selectedExplorer.traits[trait]
                                    ? TRAIT_TONE_CLASS[trait].active
                                    : TRAIT_TONE_CLASS[trait].inactive
                                }`}
                              />
                            ))}
                          </div>
                          <span className="text-right text-base font-semibold text-[#f1e8d4]">
                            {selectedExplorer.traits[trait]}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="mt-2 border-t border-[rgba(78,65,45,0.54)] pt-2">
                    <div className="relative px-0.5 py-0.5">
                      <div
                        data-testid="betrayal-character-ability-summary"
                        className="relative flex min-h-[52px] w-full min-w-0 items-start gap-2 overflow-hidden rounded-[6px] bg-[rgba(23,33,19,0.62)] px-2.5 py-2 text-left text-[16px] font-medium leading-[1.45] tracking-[0.02em] text-[#e4f3d4]"
                      >
                        <span className="mt-[0.45em] h-2 w-2 shrink-0 rounded-[2px] bg-[#b5ef42]" />
                        <div className="min-w-0 flex-1">
                          <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
                            <span className="font-semibold text-[#d8bf81]">
                              {t("board.characterSelect.abilityTitle")}：
                            </span>
                            <span className="font-semibold text-[#b5ef42]">
                              {selectedExplorer.abilityName}：
                            </span>
                          </div>
                          <div className="mt-1 min-w-0 break-words text-[#e4f3d4]">
                            {selectedExplorer.abilityText}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                  </section>
                </div>
              </section>
            </aside>

            <section className="relative flex min-h-0 items-stretch justify-center px-5">
              <div
                onKeyDown={(event) => {
                    const step = ({ ArrowRight: 1, ArrowLeft: -1, ArrowUp: -3, ArrowDown: 3 } as Record<string, number>)[event.key];
                    if (!step || event.altKey || event.ctrlKey || event.metaKey) return;
                    const cards = Array.from(event.currentTarget.querySelectorAll("button"));
                    const from = cards.indexOf(event.target as HTMLButtonElement);
                    if (from < 0) return;
                    event.preventDefault();
                    for (let i = from + step; cards[i]; i += step) {
                      if (cards[i].disabled) continue;
                      cards[i].focus();
                      break;
                    }
                  }}
                  className="no-scrollbar grid h-full min-h-0 w-full max-w-[1200px] grid-cols-3 content-start justify-items-center gap-x-6 gap-y-8 overflow-x-hidden overflow-y-auto overscroll-contain py-4"
                data-testid="betrayal-character-selection-grid"
                data-tutorial-id="betrayal-character-selection-grid"
              >
                {EXPLORER_CATALOG.map((explorer) => {
                  const selectedByPlayer =
                    selectedByExplorerId.get(explorer.explorerId) ?? null;
                  const selected = explorer.explorerId === selectedExplorerId;
                  const taken = Boolean(
                    selectedByPlayer && selectedByPlayer !== viewerPlayerId,
                  );
                  const visualOwnerPlayerId =
                    selectedByPlayer ?? (selected ? viewerPlayerId : null);
                  return (
                    <ExplorerPentagonCard
                      key={explorer.explorerId}
                      explorer={explorer}
                      compact={false}
                      selected={selected}
                      ready={
                        selectedByPlayer
                          ? readySet.has(selectedByPlayer)
                          : false
                      }
                      taken={taken}
                      playerLabel={
                        visualOwnerPlayerId
                          ? `P${core.playerIds.indexOf(visualOwnerPlayerId) + 1}`
                          : null
                      }
                      effectiveLocale={effectiveLocale}
                      onClick={() => onSelectExplorer(explorer.explorerId)}
                    />
                  );
                })}
              </div>
            </section>
          </main>

          <footer
            data-testid="betrayal-character-player-footer"
            className="grid shrink-0 border-t border-[#6a5637] bg-[linear-gradient(180deg,rgba(10,16,14,0.98),rgba(9,15,13,0.94))]"
            style={{
              gridTemplateColumns:
                "minmax(0, 1fr) 520px",
            }}
          >
            <div
              className="grid overflow-hidden"
              style={{
                gridTemplateColumns:
                  "124px repeat(6, minmax(92px, 1fr))",
              }}
            >
              <div className="flex flex-col justify-center px-3 py-3 text-center">
                <div className="text-[11px] uppercase tracking-[0.2em] text-[#d8bf81]">
                  {t("board.characterSelect.playersLabel")}
                </div>
                <div className="mt-1 text-[16px] font-semibold text-[#a8e850]">
                  {core.readyPlayerIds.length}/{core.playerIds.length}
                </div>
              </div>
              {Array.from({ length: 6 }).map((_, seatIndex) => {
                const playerId = core.playerIds[seatIndex] ?? null;
                const selectedId = playerId
                  ? (core.selectedExplorerByPlayerId[playerId] ??
                    (playerId === viewerPlayerId ? selectedExplorerId : null))
                  : null;
                const playerName = playerId
                  ? resolvePlayerName(
                      playerId,
                      `玩家${seatIndex + 1}`,
                      matchData,
                    )
                  : "—";
                const ready = playerId ? readySet.has(playerId) : false;
                const seatExplorer = selectedId
                  ? (EXPLORER_CATALOG.find(
                      (explorer) => explorer.explorerId === selectedId,
                    ) ?? null)
                  : null;
                return (
                  <div
                    key={playerId ?? `empty-seat-${seatIndex}`}
                    className={`flex min-w-0 flex-col items-center justify-center px-2 py-2 text-center ${
                      selectedId
                        ? "bg-[rgba(75,116,59,0.08)] text-[#d9f0b8]"
                        : "bg-[rgba(9,13,12,0.22)] text-[#8d8678]"
                    }`}
                  >
                    <div
                      className={`grid h-[66px] w-[66px] place-items-center overflow-hidden ${
                        selectedId
                          ? "bg-[rgba(13,19,16,0.78)]"
                          : "bg-[rgba(13,17,15,0.56)]"
                      }`}
                    >
                      {seatExplorer ? (
                        <ManorImage
                          src={seatExplorer.portraitAsset}
                          locale={effectiveLocale}
                          alt={seatExplorer.displayName}
                          className="h-full w-full object-contain drop-shadow-[0_8px_18px_rgba(0,0,0,0.34)]"
                        />
                      ) : (
                        <span className="text-[24px] text-[#3f473f]">—</span>
                      )}
                    </div>
                    <div className="mt-1 text-[11px] font-semibold tracking-[0.12em] text-[#d7bf85]">
                      P{seatIndex + 1}
                    </div>
                    <div className="mt-0.5 max-w-[82px] truncate text-[11px]">
                      {playerName}
                    </div>
                    <div
                      className={`mt-1 inline-flex items-center gap-1 rounded-[4px] px-2 py-0.5 text-[10px] ${
                        ready
                          ? "bg-[rgba(39,57,28,0.42)] text-[#b5ef42]"
                          : selectedId
                            ? "bg-[rgba(39,31,18,0.28)] text-[#d8bf81]"
                            : "bg-transparent text-[#676253]"
                      }`}
                    >
                      {ready
                        ? t("board.characterSelect.ready")
                        : selectedId
                          ? t("board.characterSelect.pending")
                          : t("board.characterSelect.emptySeat")}
                    </div>
                  </div>
                );
              })}
            </div>
            <div
              className="grid"
              style={{
                gridTemplateColumns:
                  "120px minmax(170px, 0.75fr) minmax(0, 1fr)",
              }}
            >
              <button
                type="button"
                disabled={!alternatives.length}
                onClick={() => {
                  const pick = alternatives[Math.floor(Math.random() * alternatives.length)];
                  if (pick) onSelectExplorer(pick.explorerId);
                }}
                className="relative inline-flex min-h-[126px] items-center justify-center gap-3 px-1 text-[16px] font-semibold uppercase tracking-[0.18em] text-[#d8bf81] transition hover:bg-[rgba(214,191,129,0.06)]"
              >
                {t("board.characterSelect.random")}
              </button>
              <button
                type="button"
                onClick={() => setScenarioSelectionOpen(true)}
                data-testid="betrayal-character-scenario-button"
                aria-haspopup="dialog"
                aria-expanded={scenarioSelectionOpen}
                className="relative inline-flex min-h-[126px] min-w-0 flex-col items-center justify-center gap-0.5 px-3 text-center transition hover:bg-[rgba(214,191,129,0.06)]"
              >
                <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#c9a35e]">
                  {t("board.characterSelect.scenarioSelected")}
                </span>
                <span className="max-w-full truncate text-[17px] font-bold tracking-[0.04em] text-[#fff0b8]">
                  {proposedScenarioCardTitle}
                </span>
                <span className="mt-0.5 max-w-full truncate text-[10px] font-semibold uppercase tracking-[0.08em] text-[#9fb98b]">
                  {scenarioCardConfirmed
                    ? t("board.characterSelect.scenarioConfirmed")
                    : t("board.characterSelect.scenarioNeedsConfirmation")}
                </span>
                <span
                  data-testid="betrayal-scenario-confirmation-count"
                  className="mt-0.5 max-w-full truncate text-[10px] font-semibold uppercase tracking-[0.08em] text-[#d6b56d]"
                >
                  {scenarioConfirmationStatusLabel}
                </span>
              </button>
              <button
                type="button"
                onClick={entry ? () => setEntry(null) : quickStart ? enter : handlePrimaryAction}
                disabled={quickStart ? selectionTaken || !proposedScenarioIsPlayable : primaryActionDisabled}
                data-testid="betrayal-character-confirm"
                data-tutorial-id="betrayal-character-confirm"
                className={`relative inline-flex min-h-[126px] items-center justify-center gap-2 px-2 text-[26px] font-semibold uppercase tracking-[0.18em] transition ${
                  primaryActionDisabled
                    ? "cursor-not-allowed bg-[linear-gradient(180deg,rgba(78,72,58,0.22),rgba(31,30,25,0.72))] text-[#9b9178]"
                    : "bg-[linear-gradient(180deg,rgba(95,135,44,0.24),rgba(54,81,22,0.76))] text-[#dfff8f] hover:bg-[linear-gradient(180deg,rgba(108,149,51,0.3),rgba(61,91,25,0.82))]"
                }`}
              >
                {entry ? t("study.stopEntry") : quickStart ? t("study.enter") : primaryActionLabel}
              </button>
            </div>
          </footer>
        </div>
      </div>
      {scenarioSelectionOpen ? (
        <HudPortal>
          <div
            role="dialog"
            aria-modal="true"
            data-testid="betrayal-scenario-select-dialog"
            className="pointer-events-auto fixed inset-0 grid place-items-center bg-[rgba(2,6,5,0.72)] px-3 py-3"
            style={{ zIndex: SCENARIO_READER_MODAL_Z_INDEX }}
            onClick={handleScenarioDialogClose}
          >
            <div
              className="pointer-events-auto relative flex h-[calc(100vh-24px)] max-h-[calc(100vh-24px)] w-[min(640px,calc(100vw-24px))] max-w-none min-h-0 flex-col overflow-hidden border border-[#7b633d] bg-[linear-gradient(135deg,rgba(48,37,22,0.98),rgba(20,17,12,0.98)_46%,rgba(7,10,8,0.98))] p-5 text-[#f3e0b4] shadow-[0_26px_70px_rgba(0,0,0,0.58)]"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="pointer-events-none absolute inset-2 border border-[rgba(214,191,129,0.16)]" />
              <div className="pointer-events-none absolute left-0 top-0 h-full w-2 bg-[linear-gradient(180deg,rgba(198,152,71,0.5),rgba(58,31,18,0.34))]" />
              <div className="relative flex min-h-0 flex-1 flex-col">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-[12px] font-bold uppercase tracking-[0.26em] text-[#c9a35e]">
                      {t("board.characterSelect.scenarioDossier")}
                    </div>
                  </div>
                </div>
                <div className="mt-3 flex items-center justify-between border-t border-[rgba(214,191,129,0.16)] pt-3">
                  <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#c9a35e]">
                    {t("board.characterSelect.scenarioCardsTitle")}
                  </div>
                  <div
                    data-testid="betrayal-scenario-candidate-count"
                    className="border border-[rgba(214,191,129,0.24)] bg-[rgba(10,12,9,0.38)] px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#d6b56d]"
                  >
                    {t("board.characterSelect.scenarioCardsCount")}
                  </div>
                  <div
                    data-testid="betrayal-scenario-dialog-confirmation-count"
                    className="border border-[rgba(214,191,129,0.24)] bg-[rgba(10,12,9,0.38)] px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#d6b56d]"
                  >
                    {scenarioConfirmationStatusLabel}
                  </div>
                </div>
                <button type="button" className="house-filter" aria-pressed={availableOnly}
                  onClick={() => setAvailableOnly(value => !value)}>
                  {availableOnly ? t("study.showAll") : t("study.playable")}
                </button>
                <div
                  data-testid="betrayal-scenario-candidate-list"
                  className="mt-3 min-h-0 flex-none max-h-[min(420px,calc(100vh-212px))] overflow-y-auto pr-1 grid grid-cols-2 content-start gap-2"
                >
                  {scenarioCardCandidates.filter((candidate) => !availableOnly || candidate.implementedScenarioId).map((candidate) => {
                    const isProposed =
                      candidate.id === core.proposedScenarioCardId;
                    const isConfirmed =
                      core.scenarioCardConfirmations[viewerPlayerId] ===
                      candidate.id;
                    const isPlayable = Boolean(candidate.implementedScenarioId);
                    const isEventOnly = candidate.implementationStatus === "runtime-supported" && !isPlayable;
                    const candidateTitle = formatScenarioCardTitle(
                      candidate,
                      effectiveLocale,
                    );
                    return (
                      <button
                        key={candidate.id}
                        type="button"
                        data-testid={`betrayal-scenario-option-${candidate.id}`}
                        data-scenario-card-status={
                          candidate.implementationStatus
                        }
                        aria-pressed={isProposed}
                        disabled={!isPlayable}
                        title={!isPlayable ? t(isEventOnly ? "board.characterSelect.scenarioEventOnly" : "board.characterSelect.scenarioContractPending") : undefined}
                        onClick={() => handleScenarioCardPropose(candidate.id)}
                        className={`group relative w-full border p-3 text-left shadow-[inset_0_0_0_1px_rgba(255,240,184,0.08)] transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e2c57e] ${
                          isProposed
                            ? "border-[#b5ef42] bg-[linear-gradient(180deg,rgba(54,63,25,0.94),rgba(21,27,16,0.96))]"
                            : "border-[#8b7044] bg-[linear-gradient(180deg,rgba(54,43,25,0.92),rgba(21,23,16,0.94))] hover:border-[#d6bf81]"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="truncate text-[18px] font-bold tracking-[0.04em] text-[#fff0b8]">
                              {candidateTitle}
                            </div>
                            <div className="mt-1 truncate text-[11px] uppercase tracking-[0.08em] text-[#9fb98b]">
                              {t("board.characterSelect.scenarioCardMeta", {
                                card: candidate.scenarioCardLabel,
                                omen: candidate.triggerOmenLabel,
                              })}
                            </div>
                          </div>
                          <div className="flex shrink-0 flex-col items-end gap-1">
                            <span className="border border-[rgba(214,191,129,0.28)] bg-[rgba(10,12,9,0.44)] px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-[0.08em] text-[#d6b56d]">
                              {t("board.characterSelect.scenarioHauntNumber", {
                                number: candidate.hauntNumber,
                              })}
                            </span>
                            <span
                                className={`border px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-[0.08em] ${
                                isPlayable
                                  ? "border-[rgba(181,239,66,0.36)] bg-[rgba(34,48,20,0.54)] text-[#dfff8f]"
                                  : "border-[rgba(214,191,129,0.28)] bg-[rgba(54,43,25,0.42)] text-[#cbb889]"
                              }`}
                            >
                              {isPlayable
                                ? t("board.characterSelect.scenarioImplemented")
                                : t(isEventOnly ? "board.characterSelect.scenarioEventOnly" : "board.characterSelect.scenarioContractPending")}
                            </span>
                          </div>
                        </div>
                        <div className="mt-2 line-clamp-2 text-[12px] leading-4 text-[#e8dfc8]">
                          {formatScenarioCardSummary(
                            candidate,
                            effectiveLocale,
                          )}
                        </div>
                        {isProposed || isConfirmed ? (
                          <div className="mt-2 flex flex-wrap gap-2">
                            {isProposed ? (
                              <span className="border border-[rgba(181,239,66,0.32)] bg-[rgba(39,57,28,0.42)] px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-[0.08em] text-[#dfff8f]">
                                {t("board.characterSelect.scenarioProposed")}
                              </span>
                            ) : null}
                            {isConfirmed ? (
                              <span className="border border-[rgba(132,171,82,0.42)] bg-[rgba(39,57,28,0.42)] px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-[0.08em] text-[#b5ef42]">
                                {t("board.characterSelect.scenarioConfirmed")}
                              </span>
                            ) : null}
                          </div>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
                <div
                  data-testid="betrayal-scenario-select-actions"
                  className="mt-3 shrink-0 grid grid-cols-3 items-stretch gap-2 border-t border-[rgba(214,191,129,0.16)] pt-3"
                >
                  <button
                    type="button"
                    data-testid="betrayal-scenario-detail-toggle"
                    aria-haspopup="dialog"
                    aria-expanded={scenarioDetailsOpen}
                    disabled={!proposedScenarioIsPlayable}
                    onPointerDown={(event) => event.stopPropagation()}
                    onClick={handleScenarioDetailsOpen}
                    className={`inline-flex min-h-[44px] w-full items-center justify-center whitespace-nowrap border px-3 py-2 text-[16px] font-semibold leading-tight tracking-[0.04em] transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e2c57e] ${
                      proposedScenarioIsPlayable
                        ? "cursor-pointer border-[rgba(214,191,129,0.42)] bg-[rgba(18,23,18,0.78)] text-[#e2c57e] hover:border-[#e2c57e]"
                        : "cursor-not-allowed border-[rgba(114,101,78,0.28)] bg-[rgba(18,18,16,0.58)] text-[#8f8065]"
                    }`}
                  >
                    {t("board.characterSelect.viewScenarioDetails")}
                  </button>
                  <button
                    type="button"
                    data-testid="betrayal-scenario-select-current"
                    disabled={(quickStart && selectionTaken) || (!quickStart && !isReady) || !proposedScenarioIsPlayable || Boolean(entry)}
                    onClick={(event) => {
                      event.stopPropagation();
                      if (quickStart) enter();
                      else onConfirmScenarioCard();
                      handleScenarioDialogClose(event);
                    }}
                    className={`inline-flex min-h-[44px] w-full items-center justify-center whitespace-nowrap border px-3 py-2 text-[16px] font-semibold leading-tight tracking-[0.04em] transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b5ef42] ${
                      isReady && proposedScenarioIsPlayable
                        ? "cursor-pointer border-[rgba(181,239,66,0.44)] bg-[rgba(32,52,18,0.68)] text-[#dfff8f] hover:border-[#b5ef42]"
                        : "cursor-not-allowed border-[rgba(114,101,78,0.28)] bg-[rgba(18,18,16,0.58)] text-[#8f8065]"
                    }`}
                  >
                    {quickStart ? t("study.enter") : scenarioCardConfirmed
                      ? t("board.characterSelect.scenarioConfirmed")
                      : t("board.characterSelect.confirmScenarioCard")}
                  </button>
                  <button
                    type="button"
                    data-testid="betrayal-scenario-dialog-close"
                    onPointerDown={(event) => event.stopPropagation()}
                    onClick={handleScenarioDialogClose}
                    className="inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center whitespace-nowrap border border-[rgba(214,191,129,0.34)] bg-[rgba(18,23,18,0.72)] px-3 py-2 text-[16px] font-semibold leading-tight tracking-[0.04em] text-[#e2c57e] transition hover:border-[#e2c57e]"
                  >
                    {t("board.characterSelect.closeScenarioDialog")}
                  </button>
                </div>
              </div>
            </div>
            {scenarioDetailsOpen ? (
              <BetrayalReferenceOverlaySurface
                referenceOpen={false}
                scenarioReaderOpen
                isReferenceScenarioOpeningStage={false}
                effectiveLocale={effectiveLocale}
                scenarioReaderScope="all"
                scenarioReaderScopeLabel={t(
                  "board.scenario.readerStatusPublicBook",
                )}
                activeHauntCaseLabel={t(
                  "board.characterSelect.scenarioCaseNo",
                )}
                activeHauntTitle={scenarioReaderTitle}
                referenceScenarioReaderProgressLabel={`${scenarioReaderBookSpreadIndex + 1}/${scenarioReaderBookSpreadCount}`}
                referenceScenarioBookSpreadCount={scenarioReaderBookSpreadCount}
                referenceScenarioOpeningSection={scenarioReaderOpeningSection}
                referenceScenarioTurnDirection={scenarioReaderTurnDirection}
                referenceScenarioTurnSnapshot={scenarioReaderTurnSnapshot}
                pages={scenarioReaderPages}
                onScenarioTurnComplete={completeReaderTurn}
                referenceScenarioLeftPage={scenarioReaderLeftPage}
                referenceScenarioRightPage={scenarioReaderRightPage}
                canTurnReferenceScenarioBack={canTurnScenarioReaderBack}
                canTurnReferenceScenarioForward={canTurnScenarioReaderForward}
                onClose={handleScenarioReaderClose}
                onReferenceScenarioTurn={handleScenarioReaderTurn}
              />
            ) : null}
          </div>
        </HudPortal>
      ) : null}
    </div>
  );
}
