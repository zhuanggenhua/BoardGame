import type {
  BetrayalCore,
  BetrayalDiscoveryResolutionStep,
  BetrayalDiscoverySummary,
  BetrayalInventoryCard,
  BetrayalPendingCardResolutionProcessCard,
  BetrayalPendingCardResolutionState,
  BetrayalRecentRollState,
} from "./game";
import {
  buildRecentRollDisplayKey,
  type EventRollConfirmationPresentation,
} from "./recentRollPresentation";
import {
  isPendingCardResolutionFullyAcknowledged,
  isRecentRollFullyAcknowledged,
} from "./acknowledgementReadModel";
import {
  BETRAYAL_TRAIT_LABEL,
  effectIsTraitOnly,
} from "./possessionEffects";

export type LatestDiscoveryDisplayEntry = {
  key: string;
  sourceKey: string;
  discovery: BetrayalDiscoverySummary;
  ownerPlayerId: string | null;
  recentRoll: BetrayalRecentRollState | null;
};

type LatestDiscoveryTranslation = (
  key: string,
  params?: Record<string, string | number>,
) => string;

export type LatestDiscoverySelectionPresentation = {
  queuedEntry: LatestDiscoveryDisplayEntry | null;
  visibleCurrentEntry: LatestDiscoveryDisplayEntry | null;
  entry: LatestDiscoveryDisplayEntry | null;
  discovery: BetrayalDiscoverySummary | null;
  recentRoll: BetrayalRecentRollState | null;
  ownerPlayerId: string | null;
  key: string | null;
  coreRecentRollDisplayKey: string | null;
  recentRollDisplayKey: string | null;
};

export type BetrayalLatestDiscoveryContinueButtonState = {
  label: string;
  disabled: boolean;
  eventRollReadable?: boolean;
  roomEffectText?: string;
  pendingCardResolutionId?: string;
  pendingCardResolutionStep?: string;
  cardResolutionConfirmedCount?: number;
  cardResolutionRequiredCount?: number;
  eventRollConfirmedCount?: number;
  eventRollRequiredCount?: number;
};

export type BetrayalLatestDiscoveryPanelPresentation = {
  hasDisplayEntry: boolean;
  shouldDisplayEventRolledDamageAsIndependentRoll: boolean;
  shouldKeepTableChromeOpenForEventResult: boolean;
  shouldHideTableChromeForBlockingOverlay: boolean;
  shouldShowRecentRollReview: boolean;
  isRecentRollDismissed: boolean;
  hasActionableRollModifier: boolean;
  shouldAutoReturnAfterLatestDiscovery: boolean;
  shouldShow: boolean;
  shouldShowRoll: boolean;
  canCurrentPlayerModifyRoll: boolean;
  pendingEventRollStart: BetrayalCore["pendingEventRollStart"] | null;
  canCurrentViewerStartEventRoll: boolean;
  pendingEventRollRequiresNoAcknowledgement: boolean;
  eventChoiceDiscoveryForVisual: BetrayalDiscoverySummary | null;
  displayKindLabel: string;
  displaySummary: string;
  shouldShowCardFace: boolean;
  pendingCardResolution: BetrayalPendingCardResolutionState | null;
  cardResolutionRequiredPlayerIds: string[];
  cardResolutionAcknowledgedPlayerIds: string[];
  cardResolutionConfirmedCount: number;
  cardResolutionTotalCount: number;
  viewerHasAcknowledgedCardResolution: boolean;
  canCurrentViewerAcknowledgeCardResolution: boolean;
  isStandaloneItemGain: boolean;
  searchSequence: readonly BetrayalPendingCardResolutionProcessCard[];
  hasSearchSequence: boolean;
  isSearchOperator: boolean;
  searchVisibleIndex: number;
  visibleProcessCard: BetrayalPendingCardResolutionProcessCard | null;
  resolutionSteps: readonly BetrayalDiscoveryResolutionStep[];
  searchStepNumber: number;
  searchFinalEffectText: string;
  canAdvanceSearch: boolean;
  isSearchFinalAcknowledgement: boolean;
  pendingPossessionCard: BetrayalInventoryCard | null;
  displayedKindLabel: string;
  displayedTitle: string;
  continueButton: BetrayalLatestDiscoveryContinueButtonState;
};

export function buildLatestDiscoveryKey(core: BetrayalCore): string | null {
  return core.latestDiscovery
    ? [
        core.latestDiscoveryOwnerPlayerId ?? "",
        core.latestDiscovery.kind,
        core.latestDiscovery.title,
        core.latestDiscovery.summary,
        core.latestDiscovery.detail,
      ].join("::")
    : null;
}

function hasPendingLatestDiscoveryResolution(core: BetrayalCore): boolean {
  return Boolean(
    core.pendingEventChoice ||
      core.pendingEventRollStart ||
      core.pendingEventRollResolution ||
      (core.pendingCardResolutionQueue?.length ?? 0) > 0,
  );
}

export function isHauntScenarioOpeningDiscoverySummary(
  discovery: BetrayalDiscoverySummary | null,
): boolean {
  if (!discovery) {
    return false;
  }
  const discoveryText = [
    discovery.title,
    discovery.summary,
    discovery.detail,
  ].join(" ");
  return (
    discoveryText.includes("剧本") ||
    discoveryText.includes("作祟开始") ||
    discoveryText.includes("自动触发作祟") ||
    discoveryText.includes("预兆牌堆耗尽，自动触发作祟") ||
    discoveryText.includes("最后一张预兆触发作祟") ||
    (discoveryText.includes("作祟检定") && discoveryText.includes("已触发"))
  );
}

export function isHauntScenarioBookRevealDiscoverySummary(
  discovery: BetrayalDiscoverySummary | null,
): boolean {
  if (!discovery) {
    return false;
  }
  return [discovery.title, discovery.summary, discovery.detail]
    .join(" ")
    .includes("剧本");
}

export function isHauntScenarioOpeningDiscovery(core: BetrayalCore): boolean {
  if (
    core.phase !== "haunt" ||
    !core.scenarioRuntime.hauntTriggered ||
    !core.latestDiscovery
  ) {
    return false;
  }
  return isHauntScenarioOpeningDiscoverySummary(core.latestDiscovery);
}

function cloneRecentRollForDiscoveryDisplay(
  recentRoll: BetrayalRecentRollState | null,
): BetrayalRecentRollState | null {
  return recentRoll
    ? {
        ...recentRoll,
        dice: [...recentRoll.dice],
        requiredPlayerIds: recentRoll.requiredPlayerIds
          ? [...recentRoll.requiredPlayerIds]
          : undefined,
        acknowledgedPlayerIds: recentRoll.acknowledgedPlayerIds
          ? [...recentRoll.acknowledgedPlayerIds]
          : undefined,
        consumedRabbitFootCardIds: [
          ...recentRoll.consumedRabbitFootCardIds,
        ],
        branchThresholds: recentRoll.branchThresholds?.map((branch) => ({
          ...branch,
          effect: { ...branch.effect },
        })),
        eventRolledDamageResults: recentRoll.eventRolledDamageResults?.map((damage) => ({
          ...damage,
          rolls: [...damage.rolls],
        })),
        sourceEventRoll: recentRoll.sourceEventRoll
          ? {
              ...recentRoll.sourceEventRoll,
              dice: [...recentRoll.sourceEventRoll.dice],
            }
          : undefined,
      }
    : null;
}

function resolvePendingCardResolutionDiscoveryKind(
  pendingResolution: BetrayalPendingCardResolutionState,
): BetrayalDiscoverySummary["kind"] {
  return pendingResolution.deckKind === "event" ||
    pendingResolution.deckKind === "item" ||
    pendingResolution.deckKind === "omen"
    ? pendingResolution.deckKind
    : "none";
}

function buildPendingCardResolutionSourceKey(
  core: BetrayalCore,
  pendingResolution: BetrayalPendingCardResolutionState,
): string {
  const matchingLatestDiscovery =
    core.latestDiscoveryOwnerPlayerId === pendingResolution.playerId &&
    core.latestDiscovery?.title === pendingResolution.discoveryTitle
      ? core.latestDiscovery
      : null;
  if (matchingLatestDiscovery) {
    return buildLatestDiscoverySourceKey(
      pendingResolution.playerId,
      matchingLatestDiscovery,
    );
  }
  return [
    pendingResolution.playerId,
    resolvePendingCardResolutionDiscoveryKind(pendingResolution),
    pendingResolution.discoveryTitle,
  ].join("::");
}

function cloneResolutionStepFromPendingCardResolution(
  pendingResolution: BetrayalPendingCardResolutionState,
): BetrayalDiscoveryResolutionStep {
  return {
    id: `pending-card-resolution-${pendingResolution.id}`,
    kind: pendingResolution.stepKind,
    text: pendingResolution.text,
    deckKind: pendingResolution.deckKind,
    cardId: pendingResolution.cardId,
  };
}

function buildPendingCardResolutionDiscoverySummary(
  core: BetrayalCore,
  pendingResolution: BetrayalPendingCardResolutionState,
): BetrayalDiscoverySummary {
  const matchingLatestDiscovery =
    core.latestDiscoveryOwnerPlayerId === pendingResolution.playerId &&
    core.latestDiscovery?.title === pendingResolution.discoveryTitle
      ? core.latestDiscovery
      : null;
  const kind = matchingLatestDiscovery?.kind ?? resolvePendingCardResolutionDiscoveryKind(pendingResolution);
  const resolutionSteps = matchingLatestDiscovery?.resolutionSteps?.length
    ? matchingLatestDiscovery.resolutionSteps.map((step) => ({ ...step }))
    : [cloneResolutionStepFromPendingCardResolution(pendingResolution)];
  const summary =
    matchingLatestDiscovery?.summary?.trim() ||
    (kind === "none" ? pendingResolution.text : "等待确认");
  const detail =
    matchingLatestDiscovery?.detail?.trim() || pendingResolution.text;

  return {
    kind,
    title: pendingResolution.discoveryTitle,
    summary,
    detail,
    tone: matchingLatestDiscovery?.tone ?? "accent",
    resolutionSteps,
  };
}

function buildPendingCardResolutionDisplayEntry(
  core: BetrayalCore,
): LatestDiscoveryDisplayEntry | null {
  const pendingResolution = core.pendingCardResolutionQueue?.[0] ?? null;
  if (!pendingResolution) {
    return null;
  }
  const discovery = buildPendingCardResolutionDiscoverySummary(
    core,
    pendingResolution,
  );
  if (
    isHauntScenarioOpeningDiscovery(core) &&
    isHauntScenarioBookRevealDiscoverySummary(discovery)
  ) {
    return null;
  }
  const recentRollMatchesPendingResolution =
    core.recentRoll?.sourceTitle === pendingResolution.discoveryTitle &&
    core.recentRoll.playerId === pendingResolution.playerId;
  const relatedRecentRoll =
    recentRollMatchesPendingResolution &&
    core.recentRoll &&
    core.recentRoll.kind !== "eventTraitCheck" &&
    core.recentRoll.kind !== "eventDiceRoll"
      ? core.recentRoll
      : recentRollMatchesPendingResolution &&
          core.pendingEventRollResolution?.sourceTitle === pendingResolution.discoveryTitle &&
          core.pendingEventRollResolution.playerId === pendingResolution.playerId
        ? core.recentRoll
        : null;
  const sourceKey = buildPendingCardResolutionSourceKey(
    core,
    pendingResolution,
  );
  const recentRollId = relatedRecentRoll?.id ?? "";
  const activityId = core.activityLog[0]?.id ?? "";

  return {
    key: [sourceKey, pendingResolution.id, recentRollId, activityId].join("::"),
    sourceKey,
    discovery,
    ownerPlayerId: pendingResolution.playerId,
    recentRoll: cloneRecentRollForDiscoveryDisplay(relatedRecentRoll),
  };
}

export function buildLatestDiscoveryDisplayEntry(
  core: BetrayalCore,
): LatestDiscoveryDisplayEntry | null {
  const pendingCardResolutionEntry =
    buildPendingCardResolutionDisplayEntry(core);
  if (pendingCardResolutionEntry) {
    return pendingCardResolutionEntry;
  }
  if (
    isHauntScenarioOpeningDiscovery(core) &&
    isHauntScenarioBookRevealDiscoverySummary(core.latestDiscovery)
  ) {
    return null;
  }
  if (
    isHauntScenarioOpeningDiscovery(core) &&
    (core.pendingCardResolutionQueue?.length ?? 0) === 0
  ) {
    return null;
  }
  const baseKey = buildLatestDiscoveryKey(core);
  if (!core.latestDiscovery || !baseKey) {
    return null;
  }
  if (isEventSymbolNoCardDiscovery(core.latestDiscovery)) {
    return null;
  }
  if (isNoEffectRoomDiscovery(core.latestDiscovery)) {
    return null;
  }
  const isHauntRollForOwner = Boolean(
    core.latestDiscovery.kind === "omen" &&
      core.recentRoll?.kind === "hauntRoll" &&
      core.latestDiscoveryOwnerPlayerId === core.recentRoll.playerId &&
      core.recentRoll.sourceTitle === core.latestDiscovery.title,
  );
  if (core.latestDiscoveryOwnerPlayerId === null && !isHauntRollForOwner) {
    return null;
  }
  const relatedRecentRoll =
    core.recentRoll?.sourceTitle === core.latestDiscovery.title
      ? core.recentRoll
      : null;
  const recentRollId = relatedRecentRoll?.id ?? "";
  const activityId = core.activityLog[0]?.id ?? "";
  const sourceKey = buildLatestDiscoverySourceKey(
    core.latestDiscoveryOwnerPlayerId,
    core.latestDiscovery,
  );
  return {
    key: [baseKey, recentRollId, activityId].join("::"),
    sourceKey,
    discovery: {
      ...core.latestDiscovery,
      resolutionSteps: core.latestDiscovery.resolutionSteps?.map((step) => ({
        ...step,
      })),
    },
    ownerPlayerId: core.latestDiscoveryOwnerPlayerId,
    recentRoll: cloneRecentRollForDiscoveryDisplay(relatedRecentRoll),
  };
}

export function resolveBetrayalLatestDiscoverySelectionPresentation(options: {
  core: BetrayalCore;
  currentEntry: LatestDiscoveryDisplayEntry | null;
  queue: readonly LatestDiscoveryDisplayEntry[];
  dismissedLatestDiscoveryKey: string | null;
  dismissedLatestDiscoveryKeys: ReadonlySet<string>;
}): LatestDiscoverySelectionPresentation {
  const {
    core,
    currentEntry,
    queue,
    dismissedLatestDiscoveryKey,
    dismissedLatestDiscoveryKeys,
  } = options;
  const activePendingCardResolution =
    core.pendingCardResolutionQueue?.[0] ?? null;
  const pendingCardResolutionSourceKey = activePendingCardResolution
    ? buildPendingCardResolutionSourceKey(core, activePendingCardResolution)
    : null;
  const activePendingEventRollResolution =
    core.pendingEventRollResolution ?? null;
  const pendingEventRollResolutionSourceKey =
    activePendingEventRollResolution &&
    core.latestDiscoveryOwnerPlayerId === activePendingEventRollResolution.playerId &&
    core.latestDiscovery?.title === activePendingEventRollResolution.sourceTitle
      ? buildLatestDiscoverySourceKey(
          core.latestDiscoveryOwnerPlayerId,
          core.latestDiscovery,
        )
      : null;
  const activePendingResolutionSourceKey =
    pendingCardResolutionSourceKey ?? pendingEventRollResolutionSourceKey;
  const stateRelevantQueue = queue.filter((entry) => {
    const entryTargetsActivePendingResolution = Boolean(
      activePendingResolutionSourceKey &&
        entry.sourceKey === activePendingResolutionSourceKey,
    );
    if (
      activePendingResolutionSourceKey &&
      entry.sourceKey !== activePendingResolutionSourceKey
    ) {
      return false;
    }
    if (
      entry.key === dismissedLatestDiscoveryKey ||
      dismissedLatestDiscoveryKeys.has(entry.key)
    ) {
      return false;
    }
    if (
      !entryTargetsActivePendingResolution &&
      (entry.sourceKey === dismissedLatestDiscoveryKey ||
        dismissedLatestDiscoveryKeys.has(entry.sourceKey))
    ) {
      return false;
    }
    if (
      !hasPendingLatestDiscoveryResolution(core) &&
      core.turnEndedByDiscovery &&
      entry.discovery.kind === "event"
    ) {
      return false;
    }
    return true;
  });
  const queuedEntry = stateRelevantQueue[0] ?? null;
  const currentEntryTargetsActivePendingResolution = Boolean(
    currentEntry &&
      activePendingResolutionSourceKey &&
      currentEntry.sourceKey === activePendingResolutionSourceKey,
  );
  const visibleCurrentEntry =
    currentEntry &&
    (currentEntryTargetsActivePendingResolution ||
      (currentEntry.key !== dismissedLatestDiscoveryKey &&
        !dismissedLatestDiscoveryKeys.has(currentEntry.key) &&
        currentEntry.sourceKey !== dismissedLatestDiscoveryKey &&
        !dismissedLatestDiscoveryKeys.has(currentEntry.sourceKey)))
      ? currentEntry
      : null;
  const shouldPreferCurrentPendingResolution = Boolean(
    visibleCurrentEntry &&
      (activePendingCardResolution || activePendingEventRollResolution) &&
      visibleCurrentEntry.sourceKey === activePendingResolutionSourceKey,
  );
  const entry =
    shouldPreferCurrentPendingResolution
      ? visibleCurrentEntry
      : visibleCurrentEntry &&
    (!queuedEntry || queuedEntry.sourceKey === visibleCurrentEntry.sourceKey)
      ? visibleCurrentEntry
      : queuedEntry;
  const discovery = entry?.discovery ?? null;
  const recentRoll = entry?.recentRoll ?? null;
  const ownerPlayerId = entry?.ownerPlayerId ?? null;
  const key = entry?.key ?? null;
  const coreRecentRollDisplayKey = buildRecentRollDisplayKey(core.recentRoll);
  const recentRollDisplayKey = buildRecentRollDisplayKey(recentRoll);

  return {
    queuedEntry,
    visibleCurrentEntry,
    entry,
    discovery,
    recentRoll,
    ownerPlayerId,
    key,
    coreRecentRollDisplayKey,
    recentRollDisplayKey,
  };
}

export function resolveBetrayalLatestDiscoveryQueueAfterCurrentEntry(options: {
  core: BetrayalCore;
  currentEntry: LatestDiscoveryDisplayEntry | null;
  queue: readonly LatestDiscoveryDisplayEntry[];
  dismissedLatestDiscoveryKey: string | null;
  dismissedLatestDiscoveryKeys: ReadonlySet<string>;
}): LatestDiscoveryDisplayEntry[] {
  const {
    core,
    currentEntry,
    queue,
    dismissedLatestDiscoveryKey,
    dismissedLatestDiscoveryKeys,
  } = options;

  if (isEventSymbolNoCardDiscovery(core.latestDiscovery)) {
    const skippedEventSymbolSourceKey = buildEventSymbolSkipSourceKey(
      core.latestDiscoveryOwnerPlayerId,
    );
    return queue.filter(
      (entry) =>
        entry.sourceKey !== skippedEventSymbolSourceKey &&
        !isEventSymbolNoCardDiscovery(entry.discovery),
    );
  }

  if (!currentEntry) {
    return queue.filter((entry) => {
      if (
        !hasPendingLatestDiscoveryResolution(core) &&
        core.turnEndedByDiscovery &&
        entry.discovery.kind === "event"
      ) {
        return false;
      }
      return true;
    });
  }
  const pendingCardResolutionSourceKey = core.pendingCardResolutionQueue?.[0]
    ? buildPendingCardResolutionSourceKey(
        core,
        core.pendingCardResolutionQueue[0],
      )
    : null;
  const queueForCurrentState = queue.filter((entry) => {
    const entryTargetsActivePendingResolution = Boolean(
      pendingCardResolutionSourceKey &&
        entry.sourceKey === pendingCardResolutionSourceKey,
    );
    if (
      pendingCardResolutionSourceKey &&
      entry.sourceKey !== pendingCardResolutionSourceKey &&
      entry.sourceKey !== currentEntry.sourceKey
    ) {
      return false;
    }
    if (
      entry.key === dismissedLatestDiscoveryKey ||
      dismissedLatestDiscoveryKeys.has(entry.key)
    ) {
      return false;
    }
    if (
      !entryTargetsActivePendingResolution &&
      (entry.sourceKey === dismissedLatestDiscoveryKey ||
        dismissedLatestDiscoveryKeys.has(entry.sourceKey))
    ) {
      return false;
    }
    if (
      !hasPendingLatestDiscoveryResolution(core) &&
      core.turnEndedByDiscovery &&
      entry.discovery.kind === "event"
    ) {
      return false;
    }
    return true;
  });
  const currentEntryTargetsActivePendingResolution = Boolean(
    pendingCardResolutionSourceKey &&
      currentEntry.sourceKey === pendingCardResolutionSourceKey,
  );
  if (
    !hasPendingLatestDiscoveryResolution(core) &&
    core.turnEndedByDiscovery &&
    currentEntry.discovery.kind === "event"
  ) {
    return queueForCurrentState.filter(
      (entry) => entry.sourceKey !== currentEntry.sourceKey,
    );
  }
  if (
    currentEntry.key === dismissedLatestDiscoveryKey ||
    dismissedLatestDiscoveryKeys.has(currentEntry.key) ||
    (!currentEntryTargetsActivePendingResolution &&
      (currentEntry.sourceKey === dismissedLatestDiscoveryKey ||
        dismissedLatestDiscoveryKeys.has(currentEntry.sourceKey)))
  ) {
    return queueForCurrentState.filter(
      (entry) => entry.sourceKey !== currentEntry.sourceKey,
    );
  }

  const existingIndex = queueForCurrentState.findIndex(
    (entry) => entry.key === currentEntry.key,
  );
  if (existingIndex >= 0) {
    return queueForCurrentState.map((entry, index) =>
      index === existingIndex ? currentEntry : entry,
    );
  }

  const existingSourceIndex = queueForCurrentState.findIndex(
    (entry) => entry.sourceKey === currentEntry.sourceKey,
  );
  if (existingSourceIndex >= 0) {
    return queueForCurrentState
      .map((entry, index) =>
        index === existingSourceIndex ? currentEntry : entry,
      )
      .filter(
        (entry, index) =>
          index === existingSourceIndex ||
          entry.sourceKey !== currentEntry.sourceKey,
      );
  }

  return [...queueForCurrentState, currentEntry];
}

export function removeBetrayalLatestDiscoveryQueueEntry(
  queue: readonly LatestDiscoveryDisplayEntry[],
  key: string,
): LatestDiscoveryDisplayEntry[] {
  if (queue[0]?.key === key || queue[0]?.sourceKey === key) {
    return queue.slice(1);
  }
  return queue.filter((entry) => entry.key !== key && entry.sourceKey !== key);
}

export function shouldRestoreBetrayalDiscoveryAfterHauntRevealDismiss(options: {
  nextEntry: LatestDiscoveryDisplayEntry | null;
  viewerPlayerId: string;
  dismissedLatestDiscoveryKey: string | null;
  dismissedLatestDiscoveryKeys: ReadonlySet<string>;
}): boolean {
  const {
    nextEntry,
    viewerPlayerId,
    dismissedLatestDiscoveryKey,
    dismissedLatestDiscoveryKeys,
  } = options;
  return Boolean(
    nextEntry &&
      nextEntry.ownerPlayerId === viewerPlayerId &&
      nextEntry.key !== dismissedLatestDiscoveryKey &&
      nextEntry.sourceKey !== dismissedLatestDiscoveryKey &&
      !dismissedLatestDiscoveryKeys.has(nextEntry.key) &&
      !dismissedLatestDiscoveryKeys.has(nextEntry.sourceKey),
  );
}

export function resolveBetrayalLatestDiscoveryQueueAfterHauntRevealDismiss(options: {
  queue: readonly LatestDiscoveryDisplayEntry[];
  hauntRevealDiscoveryKey: string;
  nextEntry: LatestDiscoveryDisplayEntry | null;
  shouldRestoreDiscovery: boolean;
}): LatestDiscoveryDisplayEntry[] {
  const {
    queue,
    hauntRevealDiscoveryKey,
    nextEntry,
    shouldRestoreDiscovery,
  } = options;
  const queueAfterRevealDismiss = queue.filter(
    (entry) => entry.key !== hauntRevealDiscoveryKey,
  );
  if (!shouldRestoreDiscovery || !nextEntry) {
    return queueAfterRevealDismiss;
  }
  const existingIndex = queueAfterRevealDismiss.findIndex(
    (entry) => entry.key === nextEntry.key,
  );
  if (existingIndex >= 0) {
    return queueAfterRevealDismiss.map((entry, index) =>
      index === existingIndex ? nextEntry : entry,
    );
  }
  return [nextEntry, ...queueAfterRevealDismiss];
}

function resolveLatestDiscoveryKindLabel(
  discovery: BetrayalDiscoverySummary | null,
  t: LatestDiscoveryTranslation,
): string {
  if (!discovery) {
    return "";
  }
  return {
    event: t("board.discovery.eventCard"),
    item: t("board.discovery.itemCard"),
    omen: t("board.discovery.omenCard"),
    none: t("board.discovery.noCard"),
  }[discovery.kind];
}

function resolveLatestDiscoveryDisplaySummary(
  discovery: BetrayalDiscoverySummary | null,
): string {
  const summary = discovery?.summary?.trim() ?? "";
  if (discovery?.kind !== "none") {
    return summary;
  }
  return summary
    .replace(/[；;]\s*没有事件、物品或预兆发现牌[。.]?\s*$/, "")
    .trim();
}

function isNoEffectRoomDiscovery(
  discovery: BetrayalDiscoverySummary | null,
): boolean {
  return Boolean(
    discovery?.kind === "none" &&
      (discovery.resolutionSteps?.length ?? 0) === 0 &&
      discovery.detail.trim() === "没有事件、物品或预兆发现牌",
  );
}

function resolveLatestDiscoveryPendingCardResolution(options: {
  pendingResolution: BetrayalPendingCardResolutionState | null | undefined;
  discovery: BetrayalDiscoverySummary | null;
  ownerPlayerId: string | null;
}): BetrayalPendingCardResolutionState | null {
  const { pendingResolution, discovery, ownerPlayerId } = options;
  if (!pendingResolution || !discovery) {
    return null;
  }
  if (pendingResolution.playerId !== ownerPlayerId) {
    return null;
  }
  if (pendingResolution.discoveryTitle !== discovery.title) {
    return null;
  }
  return pendingResolution;
}

function resolveLatestDiscoveryResolutionSteps(
  discovery: BetrayalDiscoverySummary | null,
): readonly BetrayalDiscoveryResolutionStep[] {
  if (discovery?.resolutionSteps?.length) {
    return discovery.resolutionSteps;
  }
  if (
    discovery &&
    discovery.detail.trim() &&
    !isEventSymbolNoCardDiscovery(discovery)
  ) {
    return [
      {
        id: `event-effect-${discovery.title}`,
        kind: "event-effect",
        text: `事件效果：${discovery.detail.trim()}`,
        deckKind: "event",
      },
    ];
  }
  return [];
}

function resolveLatestDiscoveryPendingPossessionCard(options: {
  visibleProcessCard: BetrayalPendingCardResolutionProcessCard | null;
  pendingCardResolution: BetrayalPendingCardResolutionState | null;
}): BetrayalInventoryCard | null {
  const { visibleProcessCard, pendingCardResolution } = options;
  if (
    visibleProcessCard &&
    (visibleProcessCard.deckKind === "item" ||
      visibleProcessCard.deckKind === "omen")
  ) {
    return {
      id: visibleProcessCard.cardId ?? visibleProcessCard.cardName,
      name: visibleProcessCard.cardName,
      kind: visibleProcessCard.deckKind,
    };
  }
  if (
    !pendingCardResolution?.cardId ||
    (pendingCardResolution.deckKind !== "item" &&
      pendingCardResolution.deckKind !== "omen")
  ) {
    return null;
  }
  return {
    id: pendingCardResolution.cardId,
    name: pendingCardResolution.cardName,
    kind: pendingCardResolution.deckKind,
  };
}

export function resolveBetrayalLatestDiscoveryPanelPresentation(options: {
  core: BetrayalCore;
  selection: LatestDiscoverySelectionPresentation;
  dismissedLatestDiscoveryKey: string | null;
  dismissedRecentRollId: string | null;
  viewerPlayerId: string;
  inventoryActionPlayerId: string;
  hasRecentRollModifier: boolean;
  isConfirmedExorciseRoll: boolean;
  pendingEventChoice: BetrayalCore["pendingEventChoice"];
  shouldShowHauntRevealCue: boolean;
  shouldPauseHauntBoardActions: boolean;
  scenarioReaderOpen: boolean;
  shouldShowScenarioStartOpening: boolean;
  latestDiscoverySearchRevealIndex: number;
  eventRollConfirmation: EventRollConfirmationPresentation;
  isRecentRollReadable: boolean;
  optimisticCardResolutionAcknowledgement?: {
    resolutionId: string;
    playerId: string;
  } | null;
  t: LatestDiscoveryTranslation;
}): BetrayalLatestDiscoveryPanelPresentation {
  const {
    core,
    selection,
    dismissedLatestDiscoveryKey,
    dismissedRecentRollId,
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
    isRecentRollReadable,
    optimisticCardResolutionAcknowledgement,
    t,
  } = options;
  const { entry, visibleCurrentEntry, discovery, recentRoll, ownerPlayerId, key } =
    selection;
  const eventDiscovery =
    core.latestDiscovery?.kind === "event"
      ? core.latestDiscovery
      : discovery?.kind === "event"
        ? discovery
        : null;
  const activePendingCardResolution =
    core.pendingCardResolutionQueue?.[0] ?? null;
  const activePendingEventRollResolution =
    core.pendingEventRollResolution ?? null;
  const isActivePendingEventRollEntry = Boolean(
    entry &&
      activePendingEventRollResolution &&
      core.latestDiscoveryOwnerPlayerId ===
        activePendingEventRollResolution.playerId &&
      core.latestDiscovery?.title === activePendingEventRollResolution.sourceTitle &&
      entry.sourceKey ===
        buildLatestDiscoverySourceKey(
          core.latestDiscoveryOwnerPlayerId,
          core.latestDiscovery,
        ),
  );
  const hasDisplayEntry = Boolean(
    discovery && (key !== dismissedLatestDiscoveryKey || isActivePendingEventRollEntry),
  );
  const recentRollDismissalKey =
    selection.recentRollDisplayKey ?? selection.coreRecentRollDisplayKey;
  const isRecentRollDismissed = Boolean(
    recentRollDismissalKey && dismissedRecentRollId === recentRollDismissalKey,
  );
  const hasEventResultContext = Boolean(
    eventDiscovery &&
      core.recentRoll &&
      (core.recentRoll.kind === "eventTraitCheck" ||
        core.recentRoll.kind === "eventDiceRoll" ||
        core.recentRoll.kind === "eventRolledDamage") &&
      core.recentRoll.sourceTitle === eventDiscovery.title &&
      !isRecentRollDismissed &&
      !shouldShowHauntRevealCue &&
      !isConfirmedExorciseRoll,
  );
  const hasEventDamageResultContext = Boolean(
    hasEventResultContext && core.recentRoll?.kind === "eventRolledDamage",
  );
  // The card can leave the discovery queue before the separate damage roll is acknowledged.
  const shouldDisplayEventRolledDamageAsIndependentRoll = Boolean(
    core.recentRoll?.kind === "eventRolledDamage" &&
      !isRecentRollFullyAcknowledged(core, core.recentRoll) &&
      (!entry || (hasEventDamageResultContext &&
        selection.coreRecentRollDisplayKey === selection.recentRollDisplayKey)),
  );
  const hasActionableRollModifier = Boolean(
    discovery &&
      recentRoll &&
      isRecentRollReadable &&
      hasRecentRollModifier &&
      selection.coreRecentRollDisplayKey === selection.recentRollDisplayKey &&
      recentRoll.playerId === inventoryActionPlayerId,
  );
  const shouldHideResolvedEventDiscovery = Boolean(
    entry &&
      visibleCurrentEntry &&
      entry.sourceKey === visibleCurrentEntry.sourceKey &&
      discovery?.kind === "event" &&
      core.latestDiscovery?.kind === "event" &&
      core.turnEndedByDiscovery &&
      !hasPendingLatestDiscoveryResolution(core) &&
      !hasEventResultContext,
  );
  const shouldAutoReturnAfterLatestDiscovery = Boolean(
    !pendingEventChoice &&
      !core.pendingEventRollStart &&
      !core.pendingEventRollResolution &&
      (core.pendingCardResolutionQueue?.length ?? 0) === 0 &&
      core.turnEndedByDiscovery &&
      ((core.latestDiscovery?.placementOnlyRoomId && core.latestDiscovery.placementOnlyRoomId === core.currentExplorer.roomId) ||
        isSpiderAdjacentRoomResolutionDiscovery(core.latestDiscovery) ||
        Boolean(
          core.latestDiscovery?.kind === "event" &&
          core.recentAllTraitCheck?.sourceTitle === core.latestDiscovery.title &&
          core.recentAllTraitCheck.results.length === 4,
        )) &&
      !hasActionableRollModifier,
  );
  const shouldKeepTableChromeOpenForEventResult = Boolean(
    hasEventResultContext &&
      !shouldAutoReturnAfterLatestDiscovery,
  );
  const shouldHideAcknowledgedSearchResolutionForViewer = Boolean(
    activePendingCardResolution &&
      activePendingCardResolution.playerId === ownerPlayerId &&
      activePendingCardResolution.discoveryTitle === discovery?.title &&
      (activePendingCardResolution.processCards?.length ?? 0) > 0 &&
      isPendingCardResolutionFullyAcknowledged(
        core,
        activePendingCardResolution,
      ),
  );
  const shouldShow = Boolean(
    hasDisplayEntry &&
      !shouldAutoReturnAfterLatestDiscovery &&
      !shouldHideResolvedEventDiscovery &&
      !shouldHideAcknowledgedSearchResolutionForViewer &&
      !shouldShowHauntRevealCue &&
      !shouldDisplayEventRolledDamageAsIndependentRoll,
  );
  // Event trait/dice rolls are owned by the visible discovery panel. During
  // the state transition into pending acknowledgement, the generic review
  // surface can otherwise mount for one render and settle the same roll first,
  // making the discovery panel reveal its result while its own dice are still
  // moving.
  const isEventRollOwnedByDiscoveryPanel = Boolean(
    eventDiscovery &&
      core.recentRoll &&
      (core.recentRoll.kind === "eventTraitCheck" ||
        core.recentRoll.kind === "eventDiceRoll") &&
      core.recentRoll.sourceTitle === eventDiscovery.title &&
      !isRecentRollDismissed,
  );
  const shouldShowRecentRollReview = Boolean(
    core.recentRoll &&
      core.phase !== "endgame" &&
      !isRecentRollDismissed &&
      !isConfirmedExorciseRoll &&
      !pendingEventChoice &&
      !shouldAutoReturnAfterLatestDiscovery &&
      !shouldShowHauntRevealCue &&
      !shouldPauseHauntBoardActions &&
      !scenarioReaderOpen &&
      !shouldShowScenarioStartOpening &&
      (core.recentRoll.kind === "eventRolledDamage"
        ? shouldDisplayEventRolledDamageAsIndependentRoll
        : (core.recentRoll.kind !== "hauntRoll" &&
        core.recentRoll.kind !== "eventTraitCheck" &&
        core.recentRoll.kind !== "eventDiceRoll") ||
        Boolean(selection.recentRollDisplayKey)) &&
      !isEventRollOwnedByDiscoveryPanel &&
      !shouldShow,
  );
  const shouldShowBlockingRecentRollOverlay = shouldShowRecentRollReview;
  const hasOpenEventTableContext = Boolean(
    ((discovery?.kind === "event" &&
      !shouldAutoReturnAfterLatestDiscovery &&
      !shouldShowHauntRevealCue &&
      shouldShow) ||
      shouldKeepTableChromeOpenForEventResult),
  );
  const shouldHideTableChromeForBlockingOverlay = Boolean(
    !hasOpenEventTableContext &&
      ((shouldShow &&
        !shouldAutoReturnAfterLatestDiscovery &&
        !pendingEventChoice) ||
        shouldShowBlockingRecentRollOverlay),
  );
  const shouldShowRoll = Boolean(
    shouldShow &&
      !shouldAutoReturnAfterLatestDiscovery &&
      !isRecentRollDismissed &&
      recentRoll &&
      ((discovery?.kind === "event" &&
        (recentRoll.kind === "eventTraitCheck" ||
          recentRoll.kind === "eventDiceRoll")) ||
        (discovery?.kind === "omen" && recentRoll.kind === "hauntRoll")) &&
      recentRoll.sourceTitle === discovery?.title,
  );
  const canCurrentPlayerModifyRoll = Boolean(
    shouldShowRoll &&
      isRecentRollReadable &&
      hasRecentRollModifier &&
      recentRoll &&
      selection.coreRecentRollDisplayKey === selection.recentRollDisplayKey &&
      recentRoll.playerId === inventoryActionPlayerId,
  );
  const pendingEventRollStart =
    core.pendingEventRollStart &&
    core.pendingEventRollStart.playerId === core.latestDiscoveryOwnerPlayerId &&
    core.pendingEventRollStart.sourceTitle === core.latestDiscovery?.title
      ? core.pendingEventRollStart
      : null;
  const canCurrentViewerStartEventRoll = Boolean(
    pendingEventRollStart && pendingEventRollStart.playerId === viewerPlayerId,
  );
  const eventChoiceDiscoveryForVisual =
    pendingEventChoice && pendingEventChoice.sourceKind !== "event-symbol-skip"
      ? {
          kind: pendingEventChoice.sourceKind ?? "event" as const,
          title: pendingEventChoice.sourceTitle,
          summary: "",
          detail: "",
          tone: "accent" as const,
        }
      : null;
  const displayKindLabel = resolveLatestDiscoveryKindLabel(discovery, t);
  const displaySummary = resolveLatestDiscoveryDisplaySummary(discovery);
  const latestDiscoveryIsEventSymbolNoCard =
    isEventSymbolNoCardDiscovery(discovery);
  const presentedEventEffect =
    core.pendingEventRollResolution?.effect ??
    recentRoll?.branchThresholds?.find(
      (branch) => branch.label === recentRoll.latestLabel,
    )?.effect;
  const shouldSuppressTraitOnlyEventCard = Boolean(
    discovery?.kind === "event" &&
      !pendingEventChoice &&
      !core.pendingEventRollResolution?.nextPendingEventChoice &&
      effectIsTraitOnly(presentedEventEffect) &&
      !hasRecentRollModifier,
  );
  const shouldShowCardFace = Boolean(
    discovery &&
      ((discovery.kind !== "none" && !latestDiscoveryIsEventSymbolNoCard) ||
        (activePendingCardResolution?.cardId &&
          (activePendingCardResolution.deckKind === "item" ||
            activePendingCardResolution.deckKind === "omen"))) &&
      !shouldSuppressTraitOnlyEventCard,
  );
  const pendingCardResolution = resolveLatestDiscoveryPendingCardResolution({
    pendingResolution: activePendingCardResolution,
    discovery,
    ownerPlayerId,
  });
  const cardResolutionRequiredPlayerIds =
    pendingCardResolution?.requiredPlayerIds?.length
      ? pendingCardResolution.requiredPlayerIds
      : pendingCardResolution
        ? [pendingCardResolution.playerId]
        : [];
  const authoritativeCardResolutionAcknowledgedPlayerIds =
    pendingCardResolution?.acknowledgedPlayerIds ?? [];
  const shouldApplyOptimisticCardResolutionAcknowledgement = Boolean(
    pendingCardResolution &&
      optimisticCardResolutionAcknowledgement?.resolutionId ===
        pendingCardResolution.id &&
      optimisticCardResolutionAcknowledgement.playerId &&
      cardResolutionRequiredPlayerIds.includes(
        optimisticCardResolutionAcknowledgement.playerId,
      ) &&
      !authoritativeCardResolutionAcknowledgedPlayerIds.includes(
        optimisticCardResolutionAcknowledgement.playerId,
      ),
  );
  const cardResolutionAcknowledgedPlayerIds =
    shouldApplyOptimisticCardResolutionAcknowledgement
      ? [
          ...authoritativeCardResolutionAcknowledgedPlayerIds,
          optimisticCardResolutionAcknowledgement!.playerId,
        ]
      : authoritativeCardResolutionAcknowledgedPlayerIds;
  const cardResolutionConfirmedCount =
    cardResolutionRequiredPlayerIds.filter((playerId) =>
      cardResolutionAcknowledgedPlayerIds.includes(playerId),
    ).length;
  const cardResolutionTotalCount = cardResolutionRequiredPlayerIds.length;
  const viewerHasAcknowledgedCardResolution =
    cardResolutionAcknowledgedPlayerIds.includes(viewerPlayerId);
  const searchSequence = pendingCardResolution?.processCards ?? [];
  const hasSearchSequence = searchSequence.length > 0;
  const isSearchOperator = Boolean(
    pendingCardResolution &&
      hasSearchSequence &&
      pendingCardResolution.playerId === viewerPlayerId,
  );
  const searchVisibleIndex = hasSearchSequence
    ? isSearchOperator
      ? Math.min(
          Math.max(0, latestDiscoverySearchRevealIndex),
          searchSequence.length - 1,
        )
      : searchSequence.length - 1
    : -1;
  const visibleProcessCard =
    searchVisibleIndex >= 0 ? (searchSequence[searchVisibleIndex] ?? null) : null;
  const resolutionSteps = resolveLatestDiscoveryResolutionSteps(discovery);
  const searchStepNumber =
    visibleProcessCard && searchVisibleIndex >= 0
      ? searchVisibleIndex + 1
      : 0;
  const searchFinalEffectText =
    hasSearchSequence && searchVisibleIndex === searchSequence.length - 1
      ? (pendingCardResolution?.text ?? "")
      : "";
  const canAdvanceSearch = Boolean(
    isSearchOperator &&
      !viewerHasAcknowledgedCardResolution &&
      searchVisibleIndex >= 0 &&
      searchVisibleIndex < searchSequence.length - 1,
  );
  const isSearchFinalAcknowledgement = Boolean(
    pendingCardResolution &&
      hasSearchSequence &&
      searchVisibleIndex === searchSequence.length - 1 &&
      !canAdvanceSearch,
  );
  const canCurrentViewerAcknowledgeCardResolution = Boolean(
    pendingCardResolution &&
      cardResolutionRequiredPlayerIds.includes(viewerPlayerId) &&
      !viewerHasAcknowledgedCardResolution &&
      !canAdvanceSearch,
  );
  const pendingPossessionCard = resolveLatestDiscoveryPendingPossessionCard({
    visibleProcessCard,
    pendingCardResolution,
  });
  const isStandaloneItemGain = Boolean(
    pendingCardResolution &&
      discovery?.kind === "item" &&
      pendingPossessionCard?.kind === "item" &&
      pendingCardResolution.deckKind === "item" &&
      pendingCardResolution.stepKind === "drawn-card" &&
      pendingCardResolution.total === 1 &&
      pendingCardResolution.requiredPlayerIds?.length === 1 &&
      pendingCardResolution.playerId === viewerPlayerId &&
      !core.pendingEventChoice &&
      !core.pendingEventRollResolution,
  );
  const eventRollAdvanceLabel = (() => {
    const nextEventChoice = core.pendingEventRollResolution?.nextPendingEventChoice;
    const nextEffect = nextEventChoice?.effect;
    if (nextEffect?.mode === "allTraitChecks" && nextEffect.traits[0]) {
      return t("board.discovery.nextTraitCheck", {
        trait: BETRAYAL_TRAIT_LABEL[nextEffect.traits[0]],
      });
    }
    if (nextEffect?.mode === "chosenTrait") {
      return t("board.discovery.chooseRewardTrait");
    }
    if (nextEventChoice) {
      return t("board.discovery.resolveNextStep");
    }
    return t("board.discovery.reviewResult");
  })();
  const continueLabel = (() => {
    if (core.pendingEventRollResolution) {
      if (core.pendingEventRollResolution.requiresPlayerAdvance) {
        return eventRollAdvanceLabel;
      }
      if (core.pendingEventRollResolution.requiresAcknowledgement === false) {
        return t("board.roll.backToBoard");
      }
      if (eventRollConfirmation.totalCount <= 1) {
        return eventRollConfirmation.canViewerAcknowledge ? eventRollAdvanceLabel : t("study.watching");
      }
      return t(eventRollConfirmation.viewerHasAcknowledged
        ? "board.discovery.confirmedWithProgress" : "board.discovery.confirmWithProgress", {
          confirmed: eventRollConfirmation.confirmedCount, total: eventRollConfirmation.totalCount,
      });
    }
    if (!pendingCardResolution) {
      return t("board.roll.backToBoard");
    }
    if (cardResolutionTotalCount === 1 && !canAdvanceSearch) {
      if (!canCurrentViewerAcknowledgeCardResolution) return t("study.watching");
      if (pendingCardResolution.index < pendingCardResolution.total && !visibleProcessCard && !pendingPossessionCard) {
        return t("board.discovery.nextStep");
      }
      if (visibleProcessCard) return visibleProcessCard.outcome === "gained"
        ? t("study.collect", { name: visibleProcessCard.cardName })
        : t("board.roll.backToBoard");
      if (isStandaloneItemGain && pendingPossessionCard) return t("study.collect", { name: pendingPossessionCard.name });
      return t(pendingPossessionCard ? "study.accept" : "board.roll.backToBoard");
    }
    if (
      !viewerHasAcknowledgedCardResolution &&
      !canAdvanceSearch &&
      !canCurrentViewerAcknowledgeCardResolution
    ) {
      return t("board.discovery.waitingForCardConfirmation", {
        confirmed: cardResolutionConfirmedCount,
        total: cardResolutionTotalCount,
      });
    }
    if (viewerHasAcknowledgedCardResolution) {
      return t("board.discovery.confirmedWithProgress", {
        confirmed: cardResolutionConfirmedCount,
        total: cardResolutionTotalCount,
      });
    }
    if (canAdvanceSearch) {
      return t("board.discovery.nextSearchCard");
    }
    if (isSearchFinalAcknowledgement) {
      return t("board.discovery.confirmWithProgress", {
        confirmed: cardResolutionConfirmedCount,
        total: cardResolutionTotalCount,
      });
    }
    return t("board.discovery.confirmWithProgress", {
      confirmed: cardResolutionConfirmedCount,
      total: cardResolutionTotalCount,
    });
  })();
  const eventRollRequiresAcknowledgement = Boolean(
    core.pendingEventRollResolution &&
      core.pendingEventRollResolution.requiresAcknowledgement !== false,
  );
  // A queued room reward can coexist with a roll that still needs a decision.
  const roomEffectText = pendingCardResolution?.stepKind === "room-effect" &&
    !shouldShowRoll && !pendingEventRollStart && !core.pendingEventRollResolution
    ? pendingCardResolution.text : undefined;
  const displayedKindLabel = roomEffectText ? t("board.discovery.roomEffect") : pendingPossessionCard
    ? pendingPossessionCard.kind === "item"
      ? t("board.discovery.itemCard")
      : t("board.discovery.omenCard")
    : discovery?.kind === "none" && pendingCardResolution
      ? t("board.discovery.roomEffect")
      : displayKindLabel;
  const displayedTitle = roomEffectText
    ? roomEffectText.replace(/^房间效果：/, "").replace("，", " · ")
    : pendingPossessionCard?.name ?? discovery?.title ?? "";

  return {
    hasDisplayEntry,
    shouldDisplayEventRolledDamageAsIndependentRoll,
    shouldKeepTableChromeOpenForEventResult,
    shouldHideTableChromeForBlockingOverlay,
    shouldShowRecentRollReview,
    isRecentRollDismissed,
    hasActionableRollModifier,
    shouldAutoReturnAfterLatestDiscovery,
    shouldShow,
    shouldShowRoll,
    canCurrentPlayerModifyRoll,
    pendingEventRollStart,
    canCurrentViewerStartEventRoll,
    pendingEventRollRequiresNoAcknowledgement: Boolean(
      core.pendingEventRollResolution?.requiresAcknowledgement === false,
    ),
    eventChoiceDiscoveryForVisual,
    displayKindLabel,
    displaySummary: roomEffectText ? "" : displaySummary,
    shouldShowCardFace: !roomEffectText && shouldShowCardFace,
    pendingCardResolution,
    cardResolutionRequiredPlayerIds: [...cardResolutionRequiredPlayerIds],
    cardResolutionAcknowledgedPlayerIds: [
      ...cardResolutionAcknowledgedPlayerIds,
    ],
    cardResolutionConfirmedCount,
    cardResolutionTotalCount,
    viewerHasAcknowledgedCardResolution,
    canCurrentViewerAcknowledgeCardResolution,
    isStandaloneItemGain,
    searchSequence,
    hasSearchSequence,
    isSearchOperator,
    searchVisibleIndex,
    visibleProcessCard,
    resolutionSteps,
    searchStepNumber,
    searchFinalEffectText,
    canAdvanceSearch,
    isSearchFinalAcknowledgement,
    pendingPossessionCard,
    displayedKindLabel,
    displayedTitle,
    continueButton: {
      label: continueLabel,
      disabled: Boolean(
        (shouldShowRoll && !isRecentRollReadable) ||
          (core.pendingEventRollResolution &&
            ((eventRollRequiresAcknowledgement &&
              !eventRollConfirmation.canViewerAcknowledge) ||
              !isRecentRollReadable)) ||
          (pendingCardResolution &&
            !canAdvanceSearch &&
            !canCurrentViewerAcknowledgeCardResolution),
      ),
      // 后续房间结算没有骰盘，不能等待上一条事件的骰子动画。
      eventRollReadable: shouldShowRoll || core.pendingEventRollResolution ? isRecentRollReadable : undefined,
      roomEffectText,
      pendingCardResolutionId: pendingCardResolution?.id ?? undefined,
      pendingCardResolutionStep:
        pendingCardResolution && !isSearchFinalAcknowledgement
          ? `${pendingCardResolution.index}/${pendingCardResolution.total}`
          : undefined,
      cardResolutionConfirmedCount: pendingCardResolution
        ? cardResolutionConfirmedCount
        : undefined,
      cardResolutionRequiredCount: pendingCardResolution
        ? cardResolutionTotalCount
        : undefined,
      eventRollConfirmedCount: core.pendingEventRollResolution
        ? eventRollConfirmation.confirmedCount
        : isSearchFinalAcknowledgement
          ? cardResolutionConfirmedCount
          : undefined,
      eventRollRequiredCount: core.pendingEventRollResolution
        ? eventRollConfirmation.totalCount
        : isSearchFinalAcknowledgement
          ? cardResolutionTotalCount
          : undefined,
    },
  };
}

export function isSpiderAdjacentRoomResolutionDiscovery(
  discovery: BetrayalDiscoverySummary | null,
): boolean {
  return Boolean(
    discovery?.kind === "event" &&
      discovery.title === "蜘蛛！" &&
      discovery.detail.includes("放置到") &&
      (discovery.detail.includes("神志 +1") ||
        discovery.detail.includes("速度 +1")),
  );
}

export function buildLatestDiscoverySourceKey(
  ownerPlayerId: string | null,
  discovery: BetrayalDiscoverySummary,
): string {
  return [ownerPlayerId ?? "", discovery.kind, discovery.title].join("::");
}

export function buildEventSymbolSkipSourceKey(
  ownerPlayerId: string | null,
): string {
  return [ownerPlayerId ?? "", "event", "事件符号"].join("::");
}

export function isEventSymbolNoCardDiscovery(
  discovery: BetrayalDiscoverySummary | null,
): boolean {
  if (discovery?.kind !== "event") {
    return false;
  }
  const text = [discovery.summary, discovery.detail].join(" ");
  return (
    text.includes("没有抽取或结算事件卡") ||
    text.includes("不抽取或结算事件卡")
  );
}
