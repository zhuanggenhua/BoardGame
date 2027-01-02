import type { HauntDossierId } from "./scenarioReader";
import React from "react";
import { ChevronRight, X } from "lucide-react";
import { useTranslation } from "react-i18next";

import { OptimizedImage } from "../../components/common/media/OptimizedImage";
import { MagnifyOverlay } from "../../components/common/overlays/MagnifyOverlay";
import { UI_Z_INDEX } from "../../core";
import { BETRAYAL_POSSESSION_CARD_SHELL_ASPECT_RATIO } from "./possessionAtlas";
import type { ReferencePage } from "./referencePresentation";
import {
  type ScenarioBookTurnSnapshot,
  type ScenarioReaderPage,
  type ScenarioReaderScope,
  type ScenarioReaderSection,
} from "./scenarioReader";
import { StoryProjection } from "./scenarioStartOpeningStageSurface";
import { ScenarioFolio, useBookKeys } from "./scenarioBookTurnSurface";

const REFERENCE_CARD_FRAME_WIDTH = "492px";
const SCENARIO_REFERENCE_BOOK_FRAME_WIDTH = "1120px";
const SCENARIO_REFERENCE_BOOK_FRAME_HEIGHT = "760px";
const SCENARIO_READER_MODAL_Z_INDEX = UI_Z_INDEX.modalContent;

type BetrayalReferenceOverlaySurfaceProps = {
  referenceOpen: boolean;
  scenarioReaderOpen: boolean;
  isReferenceScenarioOpeningStage: boolean;
  currentReferencePage?: ReferencePage;
  referenceFallbackAsset?: string;
  effectiveLocale: string;
  scenarioReaderScope: ScenarioReaderScope;
  scenarioReaderScopeLabel: string;
  dossierId: HauntDossierId;
  activeHauntCaseLabel: string;
  activeHauntTitle: string;
  referenceScenarioBookSpreadCount: number;
  referenceScenarioReaderProgressLabel: string;
  referenceScenarioOpeningSection: ScenarioReaderSection | null;
  referenceScenarioTurnDirection: "back" | "forward" | null;
  referenceScenarioTurnSnapshot: ScenarioBookTurnSnapshot | null;
  pages: ScenarioReaderPage[];
  referenceScenarioLeftPage: ScenarioReaderPage | null;
  referenceScenarioRightPage: ScenarioReaderPage | null;
  canTurnReferenceScenarioBack: boolean;
  canTurnReferenceScenarioForward: boolean;
  onClose: () => void;
  onToggleReferenceSide?: () => void;
  onReferenceScenarioTurn: (direction: "back" | "forward") => void;
  onScenarioTurnComplete?: () => void;
};

export function BetrayalReferenceOverlaySurface({
  referenceOpen,
  scenarioReaderOpen,
  isReferenceScenarioOpeningStage,
  currentReferencePage,
  referenceFallbackAsset,
  effectiveLocale,
  scenarioReaderScope,
  scenarioReaderScopeLabel,
  dossierId,
  activeHauntCaseLabel,
  activeHauntTitle,
  referenceScenarioBookSpreadCount,
  referenceScenarioReaderProgressLabel,
  referenceScenarioOpeningSection,
  referenceScenarioTurnDirection,
  referenceScenarioTurnSnapshot,
  pages,
  referenceScenarioLeftPage,
  referenceScenarioRightPage,
  canTurnReferenceScenarioBack,
  canTurnReferenceScenarioForward,
  onClose,
  onToggleReferenceSide,
  onReferenceScenarioTurn,
  onScenarioTurnComplete,
}: BetrayalReferenceOverlaySurfaceProps) {
  const { t } = useTranslation("game-betrayal");

  useBookKeys(scenarioReaderOpen && isReferenceScenarioOpeningStage && !referenceScenarioTurnDirection, canTurnReferenceScenarioBack, canTurnReferenceScenarioForward, onReferenceScenarioTurn);

  return (
    <MagnifyOverlay
      isOpen={referenceOpen || scenarioReaderOpen}
      onClose={onClose}
      closeOnBackdrop={false}
      closeButtonClassName="hidden"
      renderInPlace={!scenarioReaderOpen}
      enableSecondaryZoom={!scenarioReaderOpen}
      overlayTestId={
        scenarioReaderOpen
          ? "betrayal-scenario-reader-dialog"
          : "betrayal-reference-overlay"
      }
      overlayClassName={
        scenarioReaderOpen && isReferenceScenarioOpeningStage
          ? "bg-[rgba(0,0,0,0.58)] !p-0 backdrop-blur-[1px]"
          : scenarioReaderOpen
            ? "bg-[rgba(3,6,5,0.82)] !p-0"
            : "bg-[rgba(3,6,5,0.82)] p-6"
      }
      containerClassName={`rounded-none overflow-visible bg-transparent${scenarioReaderOpen ? " flex" : ""}`}
      zIndex={
        scenarioReaderOpen ? SCENARIO_READER_MODAL_Z_INDEX : UI_Z_INDEX.magnify
      }
    >
      <div
        data-reference-sheet={scenarioReaderOpen ? undefined : currentReferencePage?.id ?? "front"}
        className="pointer-events-auto relative"
        style={
          scenarioReaderOpen
            ? isReferenceScenarioOpeningStage
              ? {
                  width: "min(1920px, 100vw)",
                  height: "min(1080px, 100vh)",
                }
              : {
                  width: `min(${SCENARIO_REFERENCE_BOOK_FRAME_WIDTH}, calc(100vw - 2rem))`,
                  height: `min(${SCENARIO_REFERENCE_BOOK_FRAME_HEIGHT}, calc(100vh - 2rem))`,
                }
            : {
                width: REFERENCE_CARD_FRAME_WIDTH,
                aspectRatio: `${BETRAYAL_POSSESSION_CARD_SHELL_ASPECT_RATIO} / 1`,
              }
        }
      >
        {!scenarioReaderOpen ? (
          <div className="manor-sheet-tools">
            <strong>{t(`board.reference.${currentReferencePage?.id ?? "front"}`)}</strong>
            <button
              type="button"
              onClick={onToggleReferenceSide}
              data-testid="betrayal-reference-toggle"
              className="inline-flex items-center gap-1 rounded-[5px] bg-[rgba(9,13,12,0.84)] px-3 py-1.5 text-xs font-medium text-[#f3e0b4] shadow-[0_8px_22px_rgba(0,0,0,0.32)] transition hover:bg-[rgba(22,31,27,0.92)]"
            >
              <ChevronRight size={14} />
              <span>{t("board.reference.toggle")}</span>
            </button>
          </div>
        ) : null}
        {!scenarioReaderOpen || isReferenceScenarioOpeningStage ? (
          <button
            type="button"
            onClick={onClose}
            data-testid={
              isReferenceScenarioOpeningStage
                ? "betrayal-scenario-reader-close"
                : "betrayal-reference-close"
            }
            aria-label={
              isReferenceScenarioOpeningStage
                ? t("board.characterSelect.hideScenarioDetails")
                : t("board.reference.close")
            }
            className="pointer-events-auto absolute right-3 top-3 z-50 inline-flex min-h-11 min-w-11 items-center justify-center rounded-[5px] bg-[rgba(9,13,12,0.84)] px-4 text-[12px] font-medium text-[#f3e0b4] shadow-[0_8px_22px_rgba(0,0,0,0.32)] transition hover:bg-[rgba(22,31,27,0.92)]"
          >
            {isReferenceScenarioOpeningStage
              ? t("board.characterSelect.hideScenarioDetails")
              : t("board.reference.close")}
          </button>
        ) : null}
        {scenarioReaderOpen ? (
          <div data-testid="betrayal-scenario-detail-panel" className="contents">
            <div
              data-testid="betrayal-scenario-objective-page"
              data-reference-page="scenario"
              data-scenario-reader-scope={scenarioReaderScope}
              className="relative flex h-full w-full flex-col overflow-hidden text-[#f3e0b4]"
            >
            <div
              data-testid={
                isReferenceScenarioOpeningStage
                  ? "betrayal-scenario-opening-stage"
                  : "betrayal-scenario-book"
              }
              className={`relative min-h-0 flex h-full w-full flex-1 flex-col overflow-hidden ${
                isReferenceScenarioOpeningStage
                  ? "mt-0"
                  : "border border-[#7b633d] bg-[linear-gradient(180deg,rgba(31,24,15,0.98),rgba(10,12,9,0.98))] p-2 shadow-[0_24px_56px_rgba(0,0,0,0.44)] sm:p-3"
              }`}
            >
              {isReferenceScenarioOpeningStage &&
              referenceScenarioOpeningSection ? (
                <>
                  <span
                    data-testid="betrayal-scenario-reader-case-label"
                    className="sr-only"
                  >
                    {activeHauntCaseLabel}
                  </span>
                  <span
                    data-testid="betrayal-scenario-reader-role"
                    className="sr-only"
                  >
                    {scenarioReaderScopeLabel}
                  </span>
                  <span
                    data-testid="betrayal-scenario-reader-header-progress"
                    className="sr-only"
                  >
                    {referenceScenarioReaderProgressLabel}
                  </span>
                  <StoryProjection section={referenceScenarioOpeningSection.id}
                    onComplete={canTurnReferenceScenarioForward ? () => onReferenceScenarioTurn("forward") : undefined}
                    testId="betrayal-scenario-opening-cinematic"
                    label={t(referenceScenarioOpeningSection.labelKey)}
                    text={t(referenceScenarioOpeningSection.bodyKey)}
                    dossierId={dossierId}
                    actionSlot={
                      <>
                        <span
                          data-testid="betrayal-scenario-reader-footer-progress"
                          className="sr-only"
                        >
                          {referenceScenarioReaderProgressLabel}
                        </span>
                        <button
                          type="button"
                          data-testid="betrayal-scenario-reader-next-zone"
                          onClick={() => onReferenceScenarioTurn("forward")}
                          disabled={!canTurnReferenceScenarioForward}
                          className="inline-flex min-h-[56px] min-w-[176px] items-center justify-center gap-2 border border-[rgba(242,207,130,0.42)] bg-[rgba(8,10,9,0.82)] px-6 py-3 text-[16px] font-semibold tracking-[0.04em] text-[#f5e6c7] shadow-[0_16px_38px_rgba(0,0,0,0.58)] transition hover:border-[#f2cf82] hover:bg-[rgba(18,20,16,0.92)] disabled:opacity-35"
                        >
                          {t("board.scenario.readerEnterBook")}
                          <ChevronRight size={16} aria-hidden="true" />
                        </button>
                      </>
                    }
                  />
                </>
              ) : (
                <>
                  <button
                    type="button"
                    data-testid="betrayal-scenario-reader-close"
                    onClick={onClose}
                    aria-label={t("board.characterSelect.hideScenarioDetails")}
                    title={t("board.characterSelect.hideScenarioDetails")}
                    className="pointer-events-auto absolute right-3 top-3 z-50 inline-flex min-h-11 min-w-11 items-center justify-center rounded-[5px] border border-[rgba(214,191,129,0.42)] bg-[rgba(18,23,18,0.9)] text-[#e2c57e] shadow-[0_8px_24px_rgba(0,0,0,0.38)] transition hover:border-[#e2c57e] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e2c57e]"
                  >
                    <X size={18} aria-hidden="true" />
                  </button>
                  <div className="sr-only">
                    <span data-testid="betrayal-scenario-reader-case-label">
                      {activeHauntCaseLabel}
                    </span>
                    <span data-testid="betrayal-scenario-reader-role">
                      {scenarioReaderScopeLabel}
                    </span>
                    <span>
                      {scenarioReaderScope === "traitor"
                        ? t("board.scenario.readerScopeTraitor")
                        : scenarioReaderScope === "heroes"
                          ? t("board.scenario.readerScopeHero")
                          : t("board.scenario.readerScopePublic")}
                    </span>
                  <span
                    data-testid="betrayal-scenario-reader-header-progress"
                  >
                    {referenceScenarioReaderProgressLabel}
                  </span>
                  </div>
                  <ScenarioFolio
                    pages={pages}
                    current={[referenceScenarioLeftPage, referenceScenarioRightPage]}
                    caption={scenarioReaderScopeLabel}
                    direction={referenceScenarioTurnDirection}
                    snapshot={referenceScenarioTurnSnapshot}
                    canGoBack={canTurnReferenceScenarioBack}
                    canAdvance={canTurnReferenceScenarioForward}
                    turn={onReferenceScenarioTurn}
                    complete={onScenarioTurnComplete}
                  />
                  <div
                    data-testid="betrayal-scenario-reader-footer-progress-anchor"
                    className="pointer-events-none absolute inset-x-2 bottom-2 z-40 flex justify-center"
                  >
                    <span
                      data-testid="betrayal-scenario-reader-footer-progress"
                      className="rounded-full border border-[rgba(211,179,109,0.22)] bg-[rgba(9,13,12,0.84)] px-3 py-1 text-[12px] font-semibold text-[#d5c5a2] shadow-[0_8px_18px_rgba(0,0,0,0.32)]"
                    >
                      {referenceScenarioReaderProgressLabel}
                    </span>
                  </div>
                </>
              )}
            </div>
            </div>
          </div>
        ) : (
          <OptimizedImage
            src={currentReferencePage?.asset ?? referenceFallbackAsset ?? ""}
            locale={effectiveLocale}
            alt={t(`board.reference.${currentReferencePage?.id ?? "front"}`)}
            data-testid="betrayal-reference-card-image"
            data-asset-src={currentReferencePage?.asset}
            className="h-full w-full object-contain shadow-[0_24px_56px_rgba(0,0,0,0.44)]"
            draggable={false}
          />
        )}
      </div>
    </MagnifyOverlay>
  );
}
