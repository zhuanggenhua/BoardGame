import type { BetrayalCore } from "./game";
import {
  buildScenarioReaderPages,
  findScenarioOpeningNarrationSection,
  resolveActiveHauntDossier,
  resolveScenarioReaderScope,
  type HauntDossier,
  type ScenarioReaderPage,
  type ScenarioReaderScope,
  type ScenarioReaderSection,
} from "./scenarioReader";

type ScenarioReaderText = (
  key: string,
  options?: Record<string, unknown>,
) => string;

export type BetrayalScenarioReaderPresentation = {
  activeHauntDossier: HauntDossier;
  activeHauntTitle: string;
  activeHauntCaseLabel: string;
  scenarioReaderScope: ScenarioReaderScope;
  scenarioReaderScopeLabel: string;
  scenarioReferenceButtonLabel: string;
  scenarioReferenceAccessibleLabel: string;
  referenceScenarioOpeningSection: ScenarioReaderSection | null;
  referenceScenarioPages: ScenarioReaderPage[];
  referenceScenarioBookSpreadCount: number;
  isReferenceScenarioOpeningStage: boolean;
  referenceScenarioBookSpreadIndex: number;
  referenceScenarioReaderProgressLabel: string;
  referenceScenarioLeftPage: ScenarioReaderPage | null;
  referenceScenarioRightPage: ScenarioReaderPage | null;
  canTurnReferenceScenarioBack: boolean;
  canTurnReferenceScenarioForward: boolean;
};

export function resolveBetrayalScenarioReaderPresentation({
  core,
  viewerPlayerId,
  referenceScenarioOpeningStageActive,
  referenceScenarioOpeningStageIncluded,
  referenceScenarioBookSpreadIndex,
  text,
}: {
  core: BetrayalCore;
  viewerPlayerId: string;
  referenceScenarioOpeningStageActive: boolean;
  referenceScenarioOpeningStageIncluded: boolean;
  referenceScenarioBookSpreadIndex: number;
  text: ScenarioReaderText;
}): BetrayalScenarioReaderPresentation {
  const activeHauntDossier = resolveActiveHauntDossier(core);
  const activeHauntTitle = text(activeHauntDossier.titleKey);
  const activeHauntCaseLabel = text("board.haunts.goalCard.caseNo", {
    number: activeHauntDossier.cardNumber,
  });
  const scenarioReaderScope = resolveScenarioReaderScope(core, viewerPlayerId);
  const scenarioReaderScopeLabel =
    scenarioReaderScope === "traitor"
      ? text("board.scenario.readerStatusTraitorBook")
      : scenarioReaderScope === "heroes"
        ? text("board.scenario.readerStatusHeroBook")
        : text("board.scenario.readerStatusPublicBook");
  const scenarioReferenceButtonLabel = text("board.scenario.button");
  const scenarioReferenceAccessibleLabel = `${activeHauntCaseLabel} / ${activeHauntTitle}`;
  const referenceScenarioOpeningSection = core.phase !== "haunt" ? null : findScenarioOpeningNarrationSection(
    activeHauntDossier,
    scenarioReaderScope,
  );
  const referenceScenarioPages = core.phase !== "haunt" ? [] : buildScenarioReaderPages(
    activeHauntDossier,
    scenarioReaderScope,
  );
  const referenceScenarioBookSpreadCount = Math.max(
    1,
    Math.ceil(referenceScenarioPages.length / 2),
  );
  const isReferenceScenarioOpeningStage =
    referenceScenarioOpeningStageActive &&
    referenceScenarioOpeningStageIncluded &&
    Boolean(referenceScenarioOpeningSection);
  const referenceScenarioHasOpeningStage =
    referenceScenarioOpeningStageIncluded &&
    Boolean(referenceScenarioOpeningSection);
  const referenceScenarioSequenceCount =
    referenceScenarioBookSpreadCount +
    (referenceScenarioHasOpeningStage ? 1 : 0);
  const referenceScenarioSequenceIndex = isReferenceScenarioOpeningStage
    ? 0
    : referenceScenarioBookSpreadIndex +
      (referenceScenarioHasOpeningStage ? 1 : 0);
  const referenceScenarioReaderProgressLabel = `${referenceScenarioSequenceIndex + 1}/${referenceScenarioSequenceCount}`;
  const referenceScenarioLeftPage =
    referenceScenarioPages[referenceScenarioBookSpreadIndex * 2] ?? null;
  const referenceScenarioRightPage =
    referenceScenarioPages[referenceScenarioBookSpreadIndex * 2 + 1] ?? null;

  return {
    activeHauntDossier,
    activeHauntTitle,
    activeHauntCaseLabel,
    scenarioReaderScope,
    scenarioReaderScopeLabel,
    scenarioReferenceButtonLabel,
    scenarioReferenceAccessibleLabel,
    referenceScenarioOpeningSection,
    referenceScenarioPages,
    referenceScenarioBookSpreadCount,
    isReferenceScenarioOpeningStage,
    referenceScenarioBookSpreadIndex,
    referenceScenarioReaderProgressLabel,
    referenceScenarioLeftPage,
    referenceScenarioRightPage,
    canTurnReferenceScenarioBack:
      !isReferenceScenarioOpeningStage &&
      referenceScenarioBookSpreadIndex > 0,
    canTurnReferenceScenarioForward:
      isReferenceScenarioOpeningStage ||
      referenceScenarioBookSpreadIndex < referenceScenarioBookSpreadCount - 1,
  };
}
