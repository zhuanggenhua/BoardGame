import React from "react";
import { useTranslation } from "react-i18next";

import { UI_Z_INDEX } from "../../core";
import { DiscoveryAtlasFrame } from "./atlasFrameSurface";
import {
  BetrayalConfirmButton,
  BetrayalSecondaryButton,
} from "./confirmButtonSurface";
import { BetrayalDecisionActionDock } from "./decisionActionDockSurface";
import type { BetrayalInventoryCard } from "./game";
import { resolvePossessionAtlasVisual } from "./possessionAtlas";

export type BetrayalExploreDeclarationSurfaceProps = {
  targetFloorLabel: string;
  isMobileViewport: boolean;
  locale: string;
  primaryCard: BetrayalInventoryCard | null;
  canDeclareHolySymbolExplore: boolean;
  useHolySymbolForExplore: boolean;
  canDeclareIdolExplore: boolean;
  useIdolForExplore: boolean;
  canDeclareTraitorEventSkip: boolean;
  ignoreEventSymbolWithTraitorPower: boolean;
  onToggleHolySymbolExplore: () => void;
  onToggleIdolExplore: () => void;
  onToggleTraitorEventSkip: () => void;
  onSelectNormalExplore: () => void;
  onCancel: () => void;
  onConfirm: () => void;
};

export function BetrayalExploreDeclarationSurface({
  targetFloorLabel,
  isMobileViewport,
  locale,
  primaryCard,
  canDeclareHolySymbolExplore,
  useHolySymbolForExplore,
  canDeclareIdolExplore,
  useIdolForExplore,
  canDeclareTraitorEventSkip,
  ignoreEventSymbolWithTraitorPower,
  onToggleHolySymbolExplore,
  onToggleIdolExplore,
  onToggleTraitorEventSkip,
  onSelectNormalExplore,
  onCancel,
  onConfirm,
}: BetrayalExploreDeclarationSurfaceProps) {
  const { t } = useTranslation("game-betrayal");
  const cardVisual = primaryCard
    ? resolvePossessionAtlasVisual(primaryCard)
    : null;
  const isNormalSelected =
    !useHolySymbolForExplore &&
    !useIdolForExplore &&
    !ignoreEventSymbolWithTraitorPower;

  return (
    <div
      data-testid="betrayal-explore-declaration-backdrop"
      className="pointer-events-auto fixed inset-0 bg-[rgba(3,7,6,0.88)]"
      style={{ zIndex: UI_Z_INDEX.overlayRaised + 160 }}
    >
      <div
        data-testid="betrayal-explore-options"
        data-surface="open-table"
        className="pointer-events-auto absolute flex min-h-0 flex-col justify-center gap-5 overflow-hidden text-[#f3e0a6]"
        style={{
          top: isMobileViewport ? 96 : 120,
          bottom: isMobileViewport ? 16 : 96,
          left: isMobileViewport ? 16 : 320,
          right: isMobileViewport ? 16 : 240,
        }}
      >
        <div
          className={`grid min-h-0 items-center gap-7 ${
            cardVisual && !isMobileViewport
              ? "grid-cols-[248px_minmax(0,1fr)]"
              : "grid-cols-1"
          }`}
        >
          {cardVisual ? (
            <div className="pointer-events-none w-full max-w-[248px] justify-self-center drop-shadow-[0_26px_54px_rgba(0,0,0,0.58)]">
              <DiscoveryAtlasFrame
                visual={cardVisual}
                locale={locale}
                alt={primaryCard?.name ?? t("board.inventory.exploreDeclarationTitle")}
                testId="betrayal-explore-declaration-card-atlas"
                className="w-full"
              />
            </div>
          ) : null}

          <div className="flex min-w-0 max-w-[540px] flex-col gap-3.5">
            <div className="grid gap-1 border-b border-[rgba(214,191,129,0.22)] pb-3">
              <span className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#d9c68f]">
                {targetFloorLabel}
              </span>
              <h2 className="text-[22px] font-black leading-tight text-[#fff4c7]">
                {t("board.inventory.exploreDeclarationTitle")}
              </h2>
              <p className="text-[13px] font-medium text-[#d6c498]">
                {t("board.inventory.exploreDeclarationSubtitle")}
              </p>
            </div>

            <div className="flex flex-col gap-2.5">
              {canDeclareHolySymbolExplore ? (
                <button
                  type="button"
                  onClick={onToggleHolySymbolExplore}
                  data-testid="betrayal-explore-option-holy-symbol"
                  aria-pressed={useHolySymbolForExplore}
                  className={`flex min-h-[54px] items-center justify-between gap-3 rounded-[8px] border px-4 py-2.5 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#efd17c] ${
                    useHolySymbolForExplore
                      ? "border-[#eecc7e] bg-[rgba(214,181,109,0.20)] text-[#fff4c7] shadow-[0_0_20px_rgba(238,204,126,0.20)]"
                      : "border-[rgba(214,191,129,0.28)] bg-[rgba(12,15,13,0.48)] text-[#e3d2a1] hover:border-[rgba(214,191,129,0.60)] hover:bg-[rgba(214,181,109,0.10)]"
                  }`}
                >
                  <div className="grid gap-0.5">
                    <span className="text-[15px] font-bold">
                      {t("board.inventory.holySymbol")}
                    </span>
                    <span className="text-[12px] text-[#cbb98a]">
                      {t("board.inventory.holySymbolOptionEffect")}
                    </span>
                  </div>
                </button>
              ) : null}

              {canDeclareIdolExplore ? (
                <button
                  type="button"
                  onClick={onToggleIdolExplore}
                  data-testid="betrayal-explore-option-idol"
                  aria-pressed={useIdolForExplore}
                  className={`flex min-h-[54px] items-center justify-between gap-3 rounded-[8px] border px-4 py-2.5 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#efd17c] ${
                    useIdolForExplore
                      ? "border-[#eecc7e] bg-[rgba(214,181,109,0.20)] text-[#fff4c7] shadow-[0_0_20px_rgba(238,204,126,0.20)]"
                      : "border-[rgba(214,191,129,0.28)] bg-[rgba(12,15,13,0.48)] text-[#e3d2a1] hover:border-[rgba(214,191,129,0.60)] hover:bg-[rgba(214,181,109,0.10)]"
                  }`}
                >
                  <div className="grid gap-0.5">
                    <span className="text-[15px] font-bold">
                      {t("board.inventory.idol")}
                    </span>
                    <span className="text-[12px] text-[#cbb98a]">
                      {t("board.inventory.idolOptionEffect")}
                    </span>
                  </div>
                </button>
              ) : null}

              {canDeclareTraitorEventSkip ? (
                <button
                  type="button"
                  onClick={onToggleTraitorEventSkip}
                  data-testid="betrayal-explore-option-traitor-event-skip"
                  aria-pressed={ignoreEventSymbolWithTraitorPower}
                  className={`flex min-h-[54px] items-center justify-between gap-3 rounded-[8px] border px-4 py-2.5 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#efd17c] ${
                    ignoreEventSymbolWithTraitorPower
                      ? "border-[#eecc7e] bg-[rgba(214,181,109,0.20)] text-[#fff4c7] shadow-[0_0_20px_rgba(238,204,126,0.20)]"
                      : "border-[rgba(214,191,129,0.28)] bg-[rgba(12,15,13,0.48)] text-[#e3d2a1] hover:border-[rgba(214,191,129,0.60)] hover:bg-[rgba(214,181,109,0.10)]"
                  }`}
                >
                  <div className="grid gap-0.5">
                    <span className="text-[15px] font-bold">
                      {t("board.inventory.traitorEventSkip")}
                    </span>
                    <span
                      data-testid="betrayal-explore-option-traitor-event-skip-description"
                      className="text-[12px] text-[#cbb98a]"
                    >
                      {t("board.inventory.traitorEventSkipDescription")}
                    </span>
                  </div>
                </button>
              ) : null}

              <button
                type="button"
                onClick={onSelectNormalExplore}
                data-testid="betrayal-explore-declaration-normal"
                aria-pressed={isNormalSelected}
                className={`flex min-h-[48px] items-center rounded-[8px] border px-4 py-2 text-left text-[14px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#efd17c] ${
                  isNormalSelected
                    ? "border-[#eecc7e] bg-[rgba(214,181,109,0.16)] text-[#fff4c7]"
                    : "border-[rgba(214,191,129,0.22)] bg-[rgba(12,15,13,0.36)] text-[#d6c498] hover:border-[rgba(214,191,129,0.52)] hover:text-[#fff4c7]"
                }`}
              >
                {t("board.inventory.normalExploreOption")}
              </button>
            </div>

            <BetrayalDecisionActionDock
              layout="inline"
              className="!items-center !justify-start !gap-3 !px-0 !pt-2 !pb-0"
            >
              <BetrayalSecondaryButton
                type="button"
                data-testid="betrayal-explore-declaration-cancel"
                onClick={onCancel}
                className="min-w-[116px] px-5 text-[14px]"
              >
                {t("board.inventory.exploreDeclarationCancel")}
              </BetrayalSecondaryButton>
              <BetrayalConfirmButton
                type="button"
                data-testid="betrayal-explore-declaration-confirm"
                onClick={onConfirm}
                className="min-w-[136px] px-5 text-[14px] shadow-[0_10px_22px_rgba(0,0,0,0.34)]"
              >
                {t("board.inventory.exploreDeclarationConfirm")}
              </BetrayalConfirmButton>
            </BetrayalDecisionActionDock>
          </div>
        </div>
      </div>
    </div>
  );
}
