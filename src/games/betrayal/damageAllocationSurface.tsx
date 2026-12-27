import React from "react";
import { useTranslation } from "react-i18next";

import { UI_Z_INDEX } from "../../core";
import type {
  BetrayalPendingDamageAllocationState, BetrayalExplorerSummary, BetrayalTraitKey, BetrayalCore,
} from "./game";
import { BetrayalConfirmButton } from "./confirmButtonSurface";

import {
  clampTraitTrackPosition, resolveExplorerTraitTrack, resolveTraitDamageFloorPosition, resolveTraitTrackValueAtPosition,
} from "./traitPresentation";

type BetrayalDamageKind = BetrayalPendingDamageAllocationState["damageKind"];

export interface BetrayalDamageAllocationSurfaceProps {
  allocation: BetrayalPendingDamageAllocationState;
  explorerName: string;
  selectedTraitsCount: number;
  resolvedDamageKind: BetrayalDamageKind;
  reductionAmount: number;
  reductionSourceLabel: string;
  sourceHasVisibleOwner: boolean;
  canUseBrooch: boolean;
  usesBrooch: boolean;
  canAct: boolean;
  ready: boolean;
  onToggleBrooch: () => void;
  adjustment?: {
    explorer: BetrayalExplorerSummary | null;
    phase: BetrayalCore["phase"];
    allowed: readonly BetrayalTraitKey[];
    chosen: readonly BetrayalTraitKey[];
    adjust: (trait: BetrayalTraitKey, delta: -1 | 1) => void;
    canAdd: (trait: BetrayalTraitKey) => boolean;
  };
  onUndo?: () => void;
  onResolve: () => void;
}

function resolveDamageKindLabel(
  kind: BetrayalDamageKind,
  t: ReturnType<typeof useTranslation>["t"],
): string {
  if (kind === "mental") {
    return t("board.status.damageKindMental");
  }
  if (kind === "general") {
    return t("board.status.damageKindGeneral");
  }
  return t("board.status.damageKindPhysical");
}

export function BetrayalDamageAllocationSurface({
  allocation,
  explorerName,
  selectedTraitsCount,
  resolvedDamageKind,
  reductionAmount,
  reductionSourceLabel,
  sourceHasVisibleOwner,
  canUseBrooch,
  usesBrooch,
  canAct,
  ready,
  onToggleBrooch,
  onUndo,
  adjustment,
  onResolve,
}: BetrayalDamageAllocationSurfaceProps) {
  const { t } = useTranslation("game-betrayal");
  const damageKindLabel = resolveDamageKindLabel(resolvedDamageKind, t);
  const originalDamageKindLabel = resolveDamageKindLabel(
    allocation.damageKind,
    t,
  );

  return (
    <div
      data-testid="betrayal-damage-allocation-backdrop"
      className="pointer-events-none absolute inset-0 flex flex-col items-center justify-between pb-3 pt-[78px]"
      style={{ zIndex: UI_Z_INDEX.overlayRaised + 170 }}
    >
      <div
        data-testid="betrayal-damage-allocation-panel"
        data-player-id={allocation.playerId}
        className="pointer-events-auto flex max-w-[780px] flex-col items-center gap-1.5 rounded-[8px] border border-[rgba(229,115,104,0.48)] bg-[rgba(22,12,12,0.88)] px-4 py-2 text-[#f3e0a6] shadow-[0_14px_32px_rgba(0,0,0,0.48)] backdrop-blur-sm"
      >
        <div className="flex flex-wrap items-center justify-center gap-2 text-[13px] font-semibold">
          <span className="font-bold text-[#ffb4a8]">
            {t("board.status.damageAllocationTitle")}
          </span>
          {allocation.sourceTitle ? (
            <>
              <span className="text-[#8f6c66]" aria-hidden="true">·</span>
              <span
                data-testid="betrayal-damage-allocation-source"
                data-visible-source-owner={
                  sourceHasVisibleOwner ? "discovery-card" : "panel"
                }
                className="font-semibold text-[#ffd8d1]"
              >
                {allocation.sourceTitle}
              </span>
            </>
          ) : null}
          <span className="text-[#8f6c66]" aria-hidden="true">·</span>
          <span
            data-testid="betrayal-damage-allocation-amount"
            className="text-[#ffd8d1]"
          >
            {t(adjustment?.explorer ? "study.assign" : "board.status.damageAllocationRailGuide", {
              amount: allocation.amount,
              kind: damageKindLabel,
            })}
          </span>
          <span className="text-[#8f6c66]" aria-hidden="true">·</span>
          <span aria-hidden="true" className="manor-wounds">
            {Array.from({length: allocation.amount}, (_, i) => (
              <i key={i} data-assigned={i < selectedTraitsCount} />
            ))}
          </span>
          <span
            role="status"
            data-testid="betrayal-damage-allocation-progress"
            className="rounded-[4px] border border-[rgba(229,115,104,0.42)] bg-[rgba(120,34,30,0.42)] px-2 py-0.5 text-[12px] font-bold tabular-nums text-[#fff1ed]"
          >
            {t("board.status.damageAllocationAssignedProgress", {
              assigned: selectedTraitsCount,
              total: allocation.amount,
            })}
          </span>
          <span
            data-testid="betrayal-damage-allocation-player"
            className="order-first text-[#f0c891]"
          >
            {explorerName}
          </span>
        </div>

        {reductionAmount > 0 ? (
          <div
            data-testid="betrayal-damage-allocation-reduction"
            className="rounded-[5px] border border-[rgba(122,188,132,0.32)] bg-[rgba(42,82,48,0.28)] px-3 py-1 text-[11px] font-semibold leading-snug text-[#bce8b9]"
          >
            {t("board.status.damageAllocationReduction", {
              originalAmount: allocation.originalAmount,
              reducedAmount: allocation.amount,
              reductionAmount,
              kind: originalDamageKindLabel,
              source: reductionSourceLabel,
            })}
          </div>
        ) : null}

        {canUseBrooch && allocation.damageReplacement ? (
          <div
            data-testid="betrayal-damage-allocation-brooch"
            data-brooch-active={usesBrooch ? "true" : "false"}
            className="flex flex-wrap items-center justify-center gap-2 rounded-[6px] border border-[rgba(169,230,242,0.32)] bg-[rgba(33,67,73,0.34)] px-3 py-1.5"
          >
            <button
              type="button"
              data-testid="betrayal-damage-allocation-brooch-toggle"
              data-brooch-active={usesBrooch ? "true" : "false"}
              disabled={!canAct}
              onClick={onToggleBrooch}
              className={`inline-flex min-h-[30px] items-center justify-center rounded-[5px] border px-3 py-1 text-[12px] font-bold tracking-[0.04em] transition ${
                usesBrooch
                  ? "border-[#a9e6f2] bg-[#a9e6f2] text-[#10272d] shadow-[0_0_16px_rgba(116,202,224,0.36)]"
                  : "border-[rgba(169,230,242,0.48)] bg-[rgba(12,14,12,0.45)] text-[#c6f3fb] hover:bg-[rgba(169,230,242,0.14)]"
              } disabled:cursor-not-allowed disabled:opacity-45`}
            >
              {t(
                usesBrooch
                  ? "board.status.damageAllocationBroochActive"
                  : "board.status.damageAllocationBroochInactive",
                {
                  cardName: allocation.damageReplacement.cardName,
                },
              )}
            </button>
            <span
              data-testid="betrayal-damage-allocation-brooch-note"
              className="text-[11px] font-semibold text-[#a9e6f2]"
            >
              {t("board.status.damageAllocationBroochNote")}
            </span>
          </div>
        ) : null}
        {canAct && adjustment?.explorer && (
          <div className="house-wounds">
            {adjustment.allowed.map((trait) => {
              const explorer = adjustment.explorer!;
              const track = resolveExplorerTraitTrack(explorer, trait);
              const taken = adjustment.chosen.filter(value => value === trait).length;
              const after = Math.max(resolveTraitDamageFloorPosition(track, adjustment.phase), clampTraitTrackPosition(track) - taken);
              const value = resolveTraitTrackValueAtPosition(track, after);
              const name = t(`board.traits.${trait}`);
              return <div key={trait} data-lethal={after === track.skullPosition}>
                <button type="button" disabled={!taken} aria-label={t("study.restore",{name})}
                  onClick={() => adjustment.adjust(trait, -1)}>−</button>
                <button type="button" disabled={!adjustment.canAdd(trait)} data-testid={"betrayal-assign-" + trait}
                  onClick={() => adjustment.adjust(trait, 1)}>
                  <span>{name}<span className="ms-[1em]">{taken ? "−" + taken : "+"}</span></span>
                  <strong aria-live="polite">{explorer.traits[trait]} → {after === track.skullPosition ? t("study.dead") : value}</strong>
                </button>
              </div>;
            })}
          </div>
        )}
        <div data-ui-role="shared-action-dock" className="flex items-center gap-4">
          {canAct && onUndo && (
            <button type="button" className="manor-rewind"
              aria-label={t("board.status.undoDamage")}
              title={t("board.status.undoDamage")}
              disabled={!selectedTraitsCount} onClick={onUndo}>↶</button>
          )}
          <BetrayalConfirmButton
            type="button"
            data-testid="betrayal-damage-allocation-confirm"
            disabled={!ready || !canAct}
            className="min-w-[144px] px-5 text-[14px] shadow-[0_10px_22px_rgba(0,0,0,0.44)]"
            onClick={onResolve}
          >
            {t(
              canAct
                ? "board.status.damageAllocationConfirm"
                : "board.status.damageAllocationWaiting",
            )}
          </BetrayalConfirmButton>
        </div>
      </div>
    </div>
  );
}
