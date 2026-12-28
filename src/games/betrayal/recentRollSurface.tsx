import React from "react";
import { useTranslation } from "react-i18next";
import { HudPortal, UI_Z_INDEX } from "../../core";
import type { DiceBoxStyleProfile } from "../../lib/dice-box-threejs/engine";
import type { BetrayalRecentRollState } from "./game";
import { BetrayalConfirmButton } from "./confirmButtonSurface";
import { BetrayalDecisionActionDock } from "./decisionActionDockSurface";
import {
  BETRAYAL_HOUSE_DICE_STYLE_PROFILE,
} from "./houseDicePresentation";

const BETRAYAL_HOUSE_DICE_MOBILE_STYLE_PROFILE = {
  ...BETRAYAL_HOUSE_DICE_STYLE_PROFILE,
  baseScale: 104,
  projectedLayoutMargin: 14,
  projectedLayoutMinGap: 10,
};
import {
  BetrayalHouseDice3DGroup,
  type RecentRollRerollSelection,
} from "./houseDiceSurface";
import { resolveRecentRollTotal, buildRollThresholdRanges, buildRecentRollDisplayKey } from "./recentRollPresentation";

export function RecentRollPanel({
  roll,
  className = "",
  diceClassName,
  animateInitialRoll = true,
  animateRerollMotion = true,
  rerollSelection = null,
  effectiveLocale = "zh-CN",
  showSource = true,
  showOutcome = true,
  showRollLabel = true,
  showBreakdown = true,
  showThresholds = true,
  openTable = false,
  compactResult = false,
  denseResult = false,
  denseResultPlacement = "stacked",
  deferEventDamageStage = false,
  diceStyleProfile = BETRAYAL_HOUSE_DICE_STYLE_PROFILE,
  diceVisualScale = 1,
  floatingResultClassName = "",
  openTableResultDocked = false,
  resultStageClassName = "",
  compactRowsClassName = "",
  actorLabel = null,
  modifierEffectLabel = null,
  modifierEffectSources = null,
  mobileSideBySide = false,
  resultReadable = true,
  actionSlot = null,
  onDiceSettledChange,
}: {
  roll: BetrayalRecentRollState;
  className?: string;
  diceClassName?: string;
  animateInitialRoll?: boolean;
  animateRerollMotion?: boolean;
  rerollSelection?: RecentRollRerollSelection | null;
  effectiveLocale?: string;
  showSource?: boolean;
  showOutcome?: boolean;
  showRollLabel?: boolean;
  showBreakdown?: boolean;
  showThresholds?: boolean;
  openTable?: boolean;
  compactResult?: boolean;
  denseResult?: boolean;
  denseResultPlacement?: "stacked" | "floatingSide";
  deferEventDamageStage?: boolean;
  diceStyleProfile?: DiceBoxStyleProfile;
  diceVisualScale?: number;
  floatingResultClassName?: string;
  openTableResultDocked?: boolean;
  resultStageClassName?: string;
  compactRowsClassName?: string;
  actorLabel?: string | null;
  modifierEffectLabel?: string | null;
  modifierEffectSources?: string | null;
  mobileSideBySide?: boolean;
  resultReadable?: boolean;
  actionSlot?: React.ReactNode;
  onDiceSettledChange?: (rollId: string, settled: boolean) => void;
}) {
  const { t } = useTranslation("game-betrayal");
  const diceSubtotal = roll.dice.reduce((sum, value) => sum + value, 0);
  const baseRollTotal = resolveRecentRollTotal(roll);
  const attackComparisonText = roll.attack
    ? t(
        (roll.attack.defenderDefenseExtraDice ?? 0) > 0
          ? "board.roll.attackComparisonWithExtraDice"
          : "board.roll.attackComparison",
        {
          attacker: baseRollTotal,
          defender: roll.attack.defenderRoll,
          extraDice: roll.attack.defenderDefenseExtraDice ?? 0,
        },
      )
    : roll.opponentRollTotal !== undefined
      ? t("board.roll.opponentComparison", { current: baseRollTotal, opponent: roll.opponentRollTotal })
      : null;
  const eventDamageResults =
    roll.kind === "eventRolledDamage"
      ? roll.eventRolledDamageResults ?? []
      : roll.eventEffectSnapshot?.rolledDamageResults ?? [];
  const eventDamageDiceForStage = eventDamageResults.flatMap(
    (damage) => damage.rolls,
  );
  const eventDamageDiceSubtotal = eventDamageDiceForStage.reduce(
    (sum, value) => sum + value,
    0,
  );
  const eventDamageDiceSignature = eventDamageDiceForStage.join(",");
  const showEventDamageDiceStage =
    !deferEventDamageStage && eventDamageDiceForStage.length > 0 && !rerollSelection;
  const eventDamageSummaries = eventDamageResults.map((damage) => {
    const damageKindLabel =
      damage.damageKind === "physical"
        ? t("board.status.damageKindPhysical")
        : t("board.status.damageKindMental");
    const rollsLabel = damage.rolls.join(" / ");
    const effectItemLabel = t("board.roll.eventDamageEffectItem", {
      applied: damage.appliedAmount,
      kind: damageKindLabel,
    });
    const resultLabel = t("board.roll.eventDamageResult", {
      diceCount: damage.rolls.length,
      rolls: rollsLabel,
      total: damage.total,
      applied: damage.appliedAmount,
      kind: damageKindLabel,
    });
    return {
      ...damage,
      rollsLabel,
      effectItemLabel,
      visibleLabel: resultLabel,
      srLabel: resultLabel,
    };
  });
  const visibleDiceSubtotal = showEventDamageDiceStage
    ? eventDamageDiceSubtotal
    : diceSubtotal;
  const visiblePassiveBonus = showEventDamageDiceStage ? 0 : roll.passiveBonus;
  const visibleBonusLabel =
    visiblePassiveBonus > 0
      ? `+${visiblePassiveBonus}`
      : String(visiblePassiveBonus);
  const visibleRollTotal = showEventDamageDiceStage
    ? eventDamageDiceSubtotal
    : baseRollTotal;
  const rollDetailText = t(roll.totalWasReplaced && !showEventDamageDiceStage
    ? "board.roll.replacementDetail" : "board.roll.detail", {
    subtotal: visibleDiceSubtotal,
    bonus: visibleBonusLabel,
    total: visibleRollTotal,
  });
  const passiveBonusLabel = t("board.roll.passiveBonus", {
    value: visibleBonusLabel,
  });
  const bonusText =
    visiblePassiveBonus !== 0
      ? t("board.roll.bonus", { value: visibleBonusLabel })
      : t("board.roll.noBonus");
  const eventDamageDescriptionLabel = showEventDamageDiceStage
    ? roll.sourceEventRoll?.eventDescription ??
      roll.sourceEventRoll?.latestLabel ??
      roll.latestLabel
    : "";
  const eventDamageSubtitleLabel =
    showEventDamageDiceStage && roll.sourceEventRoll?.eventDescription
      ? roll.sourceEventRoll.latestLabel
      : "";
  const eventDamageEffectLabel =
    showEventDamageDiceStage && eventDamageSummaries.length > 0
      ? t("board.roll.eventDamageEffect", {
          effect: eventDamageSummaries
            .map((damage) => damage.effectItemLabel)
            .join("；"),
        })
      : "";
  const primaryOutcomeLabel = roll.latestLabel;
  const hauntThreshold =
    roll.kind === "hauntRoll" && roll.branchThresholds?.length
      ? Math.max(...roll.branchThresholds.map((branch) => branch.min))
      : null;
  const eventThresholdsLabel = roll.branchThresholds?.length
    ? buildRollThresholdRanges(roll.branchThresholds)
      .map((branch) => {
        if (hauntThreshold !== null) {
          return t(
            branch.min === hauntThreshold
              ? "board.roll.hauntSuccessThreshold"
              : "board.roll.hauntFailureThreshold",
            {
              threshold: hauntThreshold,
              label: branch.label,
            },
          );
        }
        return t(branch.max === null ? "board.roll.threshold" : "board.roll.thresholdRange", {
          value: branch.min,
          min: branch.min,
          max: branch.max,
          label: branch.label,
        });
      })
      .join(" · ")
    : "";
  const eventThresholdsDescriptionLabel =
    eventThresholdsLabel
      && !showEventDamageDiceStage
      && (showOutcome || roll.kind === "hauntRoll")
      ? t("board.roll.thresholds", { value: eventThresholdsLabel })
      : "";
  const diceStageRoll: BetrayalRecentRollState = showEventDamageDiceStage
    ? roll.kind === "eventRolledDamage"
      ? roll
      : {
        ...roll,
        id: `${roll.id}-event-rolled-damage-${eventDamageDiceSignature}`,
        rollLabel: t("board.roll.eventDamageDiceLabel"),
        dice: eventDamageDiceForStage,
        passiveBonus: 0,
      }
    : roll;
  const totalLabel = t(
    showEventDamageDiceStage
      ? "board.roll.eventDamageDiceTotal"
      : "board.roll.total",
    {
      value: visibleRollTotal,
    },
  );
  const diceSubtotalLabel = t(
    showEventDamageDiceStage
      ? "board.roll.eventDamageDiceSubtotal"
      : roll.totalWasReplaced
        ? "board.roll.replacementSubtotal"
      : "board.roll.diceSubtotal",
    {
      value: visibleDiceSubtotal,
    },
  );
  const safeRollId =
    diceStageRoll.id
      .replace(/[^a-zA-Z0-9_-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80) || "roll";
  const canvasTestId = `betrayal-house-dice-box-canvas-${safeRollId}`;

  const showsReplacement = Boolean(roll.totalWasReplaced && !showEventDamageDiceStage);
  const replacementRollKey = buildRecentRollDisplayKey(diceStageRoll) ?? diceStageRoll.id;
  React.useEffect(() => {
    if (showsReplacement) onDiceSettledChange?.(replacementRollKey, true);
  }, [showsReplacement, replacementRollKey, onDiceSettledChange]);

  const diceStage = showsReplacement ? (
    <div data-testid="betrayal-replaced-roll-notice" className="flex h-full w-full items-center justify-center text-center text-[#f3e0a6]">
      {t("board.roll.replacementNotice", { value: diceSubtotal })}
    </div>
  ) : (
    <BetrayalHouseDice3DGroup
      roll={diceStageRoll}
      locale={effectiveLocale}
      canvasTestId={canvasTestId}
      animateInitialRoll={animateInitialRoll}
      animateRerollMotion={animateRerollMotion}
      rerollSelection={rerollSelection}
      styleProfile={diceStyleProfile}
      visualScale={diceVisualScale}
      onDiceSettledChange={onDiceSettledChange}
      className={`h-full w-full min-w-0 ${diceClassName ?? ""}`}
    />
  );
  const isRollStillRolling = !resultReadable;
  const diceStagePromptLabel = rerollSelection?.promptLabel ?? "";
  const shouldShowDiceStagePrompt = Boolean(diceStagePromptLabel);
  const diceStageWithPrompt = mobileSideBySide ? (
    <div className="relative h-full min-h-[212px] min-w-0 overflow-visible">
      <div className="pointer-events-none absolute inset-x-0 top-1 z-20 flex flex-col items-center gap-0.5">
        <div
          aria-hidden={isRollStillRolling ? undefined : "true"}
          className={`pointer-events-none px-2 py-0.5 ${
            isRollStillRolling
              ? "drop-shadow-[0_2px_7px_rgba(0,0,0,0.72)]"
              : "hidden"
          }`}
        >
          <div
            data-testid={isRollStillRolling ? "betrayal-recent-roll-rolling-label" : undefined}
            data-result-role={isRollStillRolling ? "rolling-label" : undefined}
            className="text-[11px] font-semibold tracking-[0.08em] text-[#d8c38b]"
          >
            {roll.rollLabel ?? t("board.roll.fallbackLabel")}
          </div>
        </div>
        <div
          data-testid="betrayal-reroll-prompt-outside-dice"
          aria-hidden={shouldShowDiceStagePrompt ? undefined : "true"}
          className={
            shouldShowDiceStagePrompt
              ? "pointer-events-none px-2 py-0.5 text-[11px] font-semibold tracking-[0.14em] text-[#f7e6ab] drop-shadow-[0_2px_7px_rgba(0,0,0,0.72)]"
              : "pointer-events-none h-0 overflow-hidden p-0 text-[0px] leading-none opacity-0"
          }
        >
          {diceStagePromptLabel}
        </div>
      </div>
      {diceStage}
    </div>
  ) : (
    <div className="grid h-full min-h-0 grid-rows-[auto_auto_minmax(0,1fr)] overflow-visible">
      <div
        aria-hidden={isRollStillRolling ? undefined : "true"}
        className={`pointer-events-none mb-1 grid min-h-[20px] justify-items-center gap-0.5 px-2 py-0.5 ${
          isRollStillRolling
            ? "drop-shadow-[0_2px_7px_rgba(0,0,0,0.72)]"
            : "invisible opacity-0"
        }`}
      >
        <div
          data-testid={isRollStillRolling ? "betrayal-recent-roll-rolling-label" : undefined}
          data-result-role={isRollStillRolling ? "rolling-label" : undefined}
          className="text-[11px] font-semibold tracking-[0.08em] text-[#d8c38b]"
        >
          {roll.rollLabel ?? t("board.roll.fallbackLabel")}
        </div>
      </div>
      <div
        data-testid="betrayal-reroll-prompt-outside-dice"
        aria-hidden={shouldShowDiceStagePrompt ? undefined : "true"}
        className={
          shouldShowDiceStagePrompt
            ? "pointer-events-none mb-1 justify-self-center px-2 py-0.5 text-[11px] font-semibold tracking-[0.14em] text-[#f7e6ab] drop-shadow-[0_2px_7px_rgba(0,0,0,0.72)]"
            : "pointer-events-none h-0 overflow-hidden p-0 text-[0px] leading-none opacity-0"
        }
      >
        {diceStagePromptLabel}
      </div>
      {diceStage}
    </div>
  );
  const shouldShowVisibleSource = showEventDamageDiceStage ? false : showSource;
  const shouldShowVisibleRollLabel = showRollLabel && !showEventDamageDiceStage;
  const shouldShowEventDamageDescription =
    showOutcome && showEventDamageDiceStage && Boolean(eventDamageDescriptionLabel);
  const shouldShowEventDamageSubtitle =
    showOutcome && showEventDamageDiceStage && Boolean(eventDamageSubtitleLabel);
  const shouldShowEventDamageEffect =
    showOutcome && showEventDamageDiceStage && Boolean(eventDamageEffectLabel);
  const shouldShowPrimaryOutcome = showOutcome && !showEventDamageDiceStage;
  const shouldShowEventDamageVisibleSummary =
    showOutcome && eventDamageSummaries.length > 0 && !showEventDamageDiceStage;
  const showResultCopy = Boolean(
    actorLabel ||
      shouldShowVisibleSource ||
      shouldShowVisibleRollLabel ||
      shouldShowEventDamageDescription ||
      shouldShowEventDamageSubtitle ||
      shouldShowEventDamageEffect ||
      shouldShowPrimaryOutcome ||
      (showThresholds && Boolean(eventThresholdsDescriptionLabel)) ||
      shouldShowEventDamageVisibleSummary ||
      (showBreakdown && attackComparisonText),
  );
  const actionSlotBelowResult = Boolean(actionSlot && openTable && !denseResult);
  const resultGridColumns = actionSlotBelowResult
    ? showResultCopy
      ? "grid-cols-[minmax(0,1fr)_auto]"
      : "grid-cols-[auto]"
    : showResultCopy
      ? actionSlot
        ? "grid-cols-[minmax(0,1fr)_auto_auto]"
        : "grid-cols-[minmax(0,1fr)_auto]"
      : actionSlot
        ? "grid-cols-[auto_auto]"
        : "grid-cols-[auto]";
  const shouldShowVisibleBreakdown =
    showBreakdown && visiblePassiveBonus !== 0;
  const breakdownStage = shouldShowVisibleBreakdown ? (
    <div
      data-testid="betrayal-recent-roll-breakdown"
      data-result-role="total-breakdown"
      className={`inline-flex max-w-full items-center gap-1.5 truncate rounded-[7px] border border-[rgba(211,179,109,0.18)] bg-[rgba(211,179,109,0.06)] px-2 py-0.5 font-semibold text-[#d6c498] ${
        denseResult ? "text-[10px] leading-[14px]" : "text-[12px] leading-[16px]"
      }`}
    >
      <span
        data-testid="betrayal-recent-roll-subtotal"
        className="text-[#e2cc91]"
      >
        {diceSubtotalLabel}
      </span>
      <span className="text-[rgba(214,191,129,0.42)]">/</span>
      <span
        data-testid="betrayal-recent-roll-passive-bonus"
        className="text-[#cdb783]"
      >
        {passiveBonusLabel}
      </span>
    </div>
  ) : null;
  const resultStage = (
    <div
      data-testid={isRollStillRolling ? undefined : "betrayal-recent-roll-result-stage"}
      data-result-layout="split-primary-total"
      data-result-surface={
        openTable
          ? compactResult
            ? "open-info-band"
            : "open-transparent"
          : "boxed"
      }
      aria-hidden={isRollStillRolling ? "true" : undefined}
      className={`relative z-20 grid ${
        isRollStillRolling ? "invisible pointer-events-none select-none" : ""
      } ${
        denseResult
          ? openTableResultDocked
            ? "h-[92px] max-h-[92px] w-[220px] max-w-full justify-self-end gap-1.5 px-2 py-1 text-right"
            : openTable
              ? "min-h-[72px] gap-2 px-2.5 py-1.5"
              : "min-h-[72px] gap-2 rounded-[10px] border border-[rgba(211,179,109,0.24)] bg-[rgba(5,9,8,0.86)] px-2.5 py-1.5 shadow-[0_10px_24px_rgba(0,0,0,0.36)]"
          : compactResult
            ? "min-h-[92px] gap-4 px-3 py-2"
            : "min-h-[112px] gap-4 px-4 py-3"
      } ${resultGridColumns} ${
        showResultCopy ? "" : "justify-end"
      } items-center ${denseResult ? (actionSlot ? "overflow-visible" : "overflow-hidden") : "overflow-visible"} text-left ${resultStageClassName} ${
        denseResult
          ? openTable
            ? "bg-transparent shadow-none"
            : ""
        : openTable
          ? compactResult
            ? "rounded-[12px] border-0 bg-[rgba(5,9,7,0.72)] shadow-none"
            : "bg-transparent shadow-none"
          : "rounded-[12px] border border-[rgba(211,179,109,0.24)] bg-[rgba(9,10,8,0.72)] shadow-[0_8px_22px_rgba(0,0,0,0.28)]"
      }`}
    >
      {roll.attack && !showEventDamageDiceStage && !denseResult && !mobileSideBySide ? (
        <div className="manor-score" aria-live="polite">
          <div data-winner={!isRollStillRolling && visibleRollTotal>roll.attack.defenderRoll}><span>{t("study.attack")}</span><b>{isRollStillRolling ? "–" : visibleRollTotal}</b></div>
          <em>{!isRollStillRolling && visibleRollTotal === roll.attack.defenderRoll ? t("study.tie") :
            <>{t("study.gap")} <strong>{isRollStillRolling ? "–" : Math.abs(visibleRollTotal-roll.attack.defenderRoll)}</strong></>}</em>
          <div data-winner={!isRollStillRolling && visibleRollTotal<roll.attack.defenderRoll}><span>{t("study.defense")}</span><b>{isRollStillRolling ? "–" : roll.attack.defenderRoll}</b></div>
        </div>
      ) : null}
      {showResultCopy ? (
        <div className="min-w-0">
        {actorLabel ? (
          <div
            data-testid="betrayal-recent-roll-actor"
            className="mb-1 inline-flex max-w-full items-center rounded-[999px] border border-[rgba(214,181,109,0.30)] bg-[rgba(214,181,109,0.10)] px-2 py-0.5 text-[10px] font-bold tracking-[0.12em] text-[#f4dda0]"
          >
            <span className="truncate">{actorLabel}</span>
          </div>
        ) : null}
        {shouldShowVisibleSource ? (
          <div
            data-testid="betrayal-recent-roll-source-title"
            data-result-role="source-title"
            className="truncate text-[10px] font-semibold uppercase tracking-[0.16em] text-[#c9a35e]"
          >
            {roll.sourceTitle}
          </div>
        ) : null}
        {shouldShowVisibleRollLabel ? (
          <div
            data-testid="betrayal-recent-roll-label"
            data-result-role="roll-label"
            className="mt-0.5 truncate text-[12px] font-semibold text-[#d8c38b]"
          >
            {roll.rollLabel ?? t("board.roll.fallbackLabel")}
          </div>
        ) : null}
        {showThresholds && eventThresholdsDescriptionLabel ? (
          <div
            data-testid="betrayal-recent-roll-thresholds"
            data-result-role="thresholds"
            className={`mt-1 max-w-full font-semibold tracking-[0.02em] text-[#d8c38b] ${
              denseResult
                ? "whitespace-normal break-words text-[11px] leading-[15px]"
                : "whitespace-normal break-words text-[12px] leading-[16px]"
            }`}
          >
            {eventThresholdsDescriptionLabel}
          </div>
        ) : null}
        {shouldShowEventDamageDescription ? (
          <div
            data-testid="betrayal-recent-roll-event-description"
            data-result-role="event-damage-description"
            className={`max-w-full font-bold tracking-[0.03em] text-[#fff7c8] drop-shadow-[0_2px_8px_rgba(0,0,0,0.62)] ${
              denseResult
                ? openTableResultDocked
                  ? "max-h-[34px] overflow-hidden whitespace-normal break-words text-[12px] leading-[17px]"
                  : "whitespace-normal break-words text-[13px] leading-[18px]"
                : "truncate text-[18px]"
            }`}
          >
            {eventDamageDescriptionLabel}
          </div>
        ) : null}
        {shouldShowEventDamageSubtitle ? (
          <div
            data-testid="betrayal-recent-roll-event-subtitle"
            data-result-role="event-damage-subtitle"
            className={`max-w-full font-semibold tracking-[0.03em] text-[#e8d59b] drop-shadow-[0_2px_8px_rgba(0,0,0,0.62)] ${
              denseResult
                ? "mt-0.5 whitespace-normal break-words text-[11px] leading-[15px]"
                : "mt-1 truncate text-[12px] leading-[16px]"
            }`}
          >
            {eventDamageSubtitleLabel}
          </div>
        ) : null}
        {shouldShowEventDamageEffect ? (
          <div
            data-testid="betrayal-recent-roll-event-effect"
            data-result-role="event-damage-effect"
            className={`max-w-full font-semibold tracking-[0.03em] text-[#d8c38b] drop-shadow-[0_2px_8px_rgba(0,0,0,0.62)] ${
              denseResult
                ? "mt-0.5 whitespace-normal break-words text-[11px] leading-[15px]"
                : "mt-1 truncate text-[12px] leading-[16px]"
            }`}
          >
            {eventDamageEffectLabel}
          </div>
        ) : null}
        {shouldShowPrimaryOutcome ? (
          <div
            data-testid={isRollStillRolling ? undefined : "betrayal-recent-roll-outcome"}
            data-result-role="outcome-primary"
            className={`max-w-full font-bold tracking-[0.03em] text-[#fff7c8] drop-shadow-[0_2px_8px_rgba(0,0,0,0.62)] ${
              denseResult
                ? openTableResultDocked
                  ? "mt-0.5 max-h-[34px] overflow-hidden whitespace-normal break-words text-[12px] leading-[17px]"
                  : "mt-1 whitespace-normal break-words text-[13px] leading-[18px]"
                : "mt-2 whitespace-normal break-words text-[18px] leading-[1.5]"
            }`}
          >
            {primaryOutcomeLabel}
          </div>
        ) : null}
        {modifierEffectLabel ? (
      <div
        data-testid="betrayal-recent-roll-modifier-effect"
        data-result-role="modifier-effect"
        title={modifierEffectSources ?? modifierEffectLabel ?? undefined}
        className="mt-1 max-w-full whitespace-normal break-words text-[12px] font-semibold tracking-[0.03em] text-[#8fe7c3]"
      >
            {modifierEffectLabel}
          </div>
        ) : null}
        {showBreakdown && attackComparisonText ? (
          <div
            data-extra-defense={(roll.attack?.defenderDefenseExtraDice ?? 0) > 0 || undefined} data-testid="betrayal-recent-roll-attack-comparison"
            className="mt-1 truncate text-[11px] font-semibold text-[#cdb783]"
          >
            {attackComparisonText}
          </div>
        ) : null}
        {shouldShowEventDamageVisibleSummary ? (
          <div
            data-testid="betrayal-recent-roll-effect-damage"
            className={`mt-1 grid max-w-full gap-0.5 font-semibold text-[#f0d99a] ${
              denseResult
                ? "text-[11px] leading-[15px]"
                : "text-[12px] leading-[16px]"
            }`}
          >
            {eventDamageSummaries.map((damage, index) => (
              <span
                key={`${damage.damageKind}-${index}-${damage.rollsLabel}`}
                data-testid="betrayal-recent-roll-damage-dice"
                data-damage-kind={damage.damageKind}
                data-damage-rolls={damage.rollsLabel}
                data-damage-total={damage.total}
                data-applied-damage={damage.appliedAmount}
                className="whitespace-normal break-words"
              >
                {damage.visibleLabel}
              </span>
            ))}
          </div>
        ) : null}
      </div>
      ) : null}
      <div
        data-testid={isRollStillRolling ? undefined : "betrayal-recent-roll-total"}
        data-result-emphasis="primary-total"
        className={`flex min-w-0 flex-col items-end gap-1 whitespace-nowrap text-right font-black tracking-[0.02em] text-[#fff0a3] drop-shadow-[0_3px_10px_rgba(0,0,0,0.72)] ${
          showResultCopy ? "border-l border-[rgba(211,179,109,0.20)]" : ""
        } ${
          denseResult
            ? openTableResultDocked
              ? "pl-1.5 text-[16px]"
              : "pl-2 text-[16px]"
          : "pl-4 text-[28px]"
        }`}
      >
        <span className="leading-none">{totalLabel}</span>
        {breakdownStage}
      </div>
      {actionSlot ? (
        <div
          className={`${isRollStillRolling ? "pointer-events-none" : "pointer-events-auto"} flex ${
            actionSlotBelowResult
              ? "col-span-full justify-center border-t border-[rgba(211,179,109,0.16)] pt-2"
              : "justify-end pl-1"
          }`}
        >
          {isRollStillRolling ? (
            <div aria-hidden="true" className="min-h-[42px] min-w-[168px]" />
          ) : (
            actionSlot
          )}
        </div>
      ) : null}
    </div>
  );
  const srSummary = isRollStillRolling ? (
    <div className="sr-only">{t("board.roll.rolling")}</div>
  ) : (
    <div className="sr-only" data-testid="betrayal-recent-roll-a11y-summary">
      {actorLabel ? <span>{actorLabel}</span> : null}
      {showSource ? <span>{roll.sourceTitle}</span> : null}
      {showRollLabel ? (
        <span>{roll.rollLabel ?? t("board.roll.fallbackLabel")}</span>
      ) : roll.rollLabel && !showEventDamageDiceStage ? (
        <span>{roll.rollLabel}</span>
      ) : null}
      <span data-testid="betrayal-recent-roll-bonus">{bonusText}</span>
      {attackComparisonText ? <span>{attackComparisonText}</span> : null}
      {eventDamageSummaries.map((damage, index) => (
        <span key={`${damage.damageKind}-${index}-${damage.rollsLabel}`}>
          {damage.srLabel}
        </span>
      ))}
      <span data-testid="betrayal-recent-roll-detail">{rollDetailText}</span>
      <span>{totalLabel}</span>
      {shouldShowEventDamageDescription ? <span>{eventDamageDescriptionLabel}</span> : null}
      {shouldShowEventDamageSubtitle ? <span>{eventDamageSubtitleLabel}</span> : null}
      {shouldShowEventDamageEffect ? <span>{eventDamageEffectLabel}</span> : null}
      {eventThresholdsDescriptionLabel ? (
        <span>{eventThresholdsDescriptionLabel}</span>
      ) : null}
      {shouldShowPrimaryOutcome ? <span>{primaryOutcomeLabel}</span> : null}
    </div>
  );

  return (
    <div
      data-testid="betrayal-recent-roll-panel"
      data-tutorial-id="betrayal-recent-roll-panel"
      data-vignette={roll.attack ? "attack" : roll.roomEndTurn ? "check" : undefined}
      data-roll-panel-style={openTable ? "open-table-transparent" : "boxed"}
      data-visible-dice-source={
        showEventDamageDiceStage ? "event-rolled-damage" : "recent-roll"
      }
      className={`pointer-events-none relative ${
        openTable ? "overflow-visible rounded-none" : "overflow-hidden rounded-[20px]"
      } ${mobileSideBySide ? "min-h-[212px]" : denseResult ? "min-h-[236px]" : "min-h-[260px]"} text-[#f3e0a6] ${
        openTable
          ? "bg-transparent p-0 shadow-none"
          : "border border-[rgba(211,179,109,0.42)] bg-[linear-gradient(180deg,rgba(22,18,12,0.96),rgba(9,12,10,0.94))] p-3 shadow-[0_14px_34px_rgba(0,0,0,0.38)]"
      } ${className}`}
    >
      {mobileSideBySide ? (
        <div className="relative z-10 grid h-full min-h-[212px] grid-cols-[292px_minmax(220px,248px)] items-center gap-0">
          {diceStageWithPrompt}
          {resultStage}
        </div>
      ) : denseResult ? (
        openTable && denseResultPlacement === "floatingSide" ? (
          <div className="relative z-10 h-full min-h-[236px] overflow-visible">
            <div
              className="relative h-[214px] min-h-[214px] min-w-[240px] max-w-[300px] -translate-y-16 overflow-visible"
              style={{ width: "calc(100% - 224px)" }}
            >
              {diceStageWithPrompt}
            </div>
            <div
              className={`pointer-events-none absolute right-0 z-10 w-[220px] ${floatingResultClassName || "top-0"}`}
            >
              {resultStage}
            </div>
          </div>
        ) : openTable ? (
          <div
            className={`relative z-10 grid h-full min-h-[236px] grid-rows-[minmax(156px,1fr)_auto] gap-1 ${
              openTableResultDocked ? "overflow-hidden" : "overflow-visible"
            }`}
          >
            <div
              className={`relative min-h-[156px] min-w-0 ${
                openTableResultDocked ? "overflow-hidden" : "overflow-visible"
              }`}
              >
                {diceStageWithPrompt}
              </div>
            <div
              className={`pointer-events-none relative z-10 ${
                openTableResultDocked
                  ? "max-h-[88px] min-w-0 overflow-hidden"
                  : ""
              }`}
            >
              {resultStage}
            </div>
          </div>
        ) : (
          <div className="relative z-10 h-full min-h-[236px] overflow-hidden">
            {diceStageWithPrompt}
            <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10">
              {resultStage}
            </div>
          </div>
        )
      ) : (
        <div
          className={`relative z-10 grid h-full min-h-[260px] ${
            compactResult
              ? compactRowsClassName || "grid-rows-[minmax(174px,1fr)_auto]"
              : "grid-rows-[minmax(154px,1fr)_auto]"
          } gap-2`}
        >
          {diceStageWithPrompt}
          {resultStage}
        </div>
      )}
      {srSummary}
    </div>
  );
}

export function StandardRecentRollOverlay({
  roll,
  canDismissByBackdrop,
  onDismiss,
  effectiveLocale,
  rerollSelection,
  actionSlot = null,
  actorLabel = null,
  onDiceSettledChange,
  resultReadable = true,
  isMobileViewport = false,
  backdropTestId = "betrayal-roll-result-backdrop",
  contentTestId = "betrayal-roll-result-dock",
  contentTutorialId,
  zIndexClass = "z-40",
}: {
  roll: BetrayalRecentRollState;
  canDismissByBackdrop: boolean;
  onDismiss: () => void;
  effectiveLocale: string;
  rerollSelection?: RecentRollRerollSelection | null;
  actionSlot?: React.ReactNode;
  actorLabel?: string | null;
  onDiceSettledChange?: (rollId: string, settled: boolean) => void;
  resultReadable?: boolean;
  isMobileViewport?: boolean;
  backdropTestId?: string;
  contentTestId?: string;
  contentTutorialId?: string;
  zIndexClass?: string;
}) {
  const { t } = useTranslation("game-betrayal");
  const continueButton = (
    <BetrayalConfirmButton
      type="button"
      data-testid="betrayal-roll-continue"
      className={`pointer-events-auto ${isMobileViewport ? "w-full min-w-0" : "min-w-[168px]"} max-w-full shrink-0 shadow-[0_10px_22px_rgba(0,0,0,0.34)]`}
      onClick={onDismiss}
    >
      {t("board.roll.backToBoard")}
    </BetrayalConfirmButton>
  );
  const dockedActionSlot = actionSlot ?? continueButton;
  if (isMobileViewport) {
    return (
      <HudPortal>
        <div
          data-testid={backdropTestId}
          data-backdrop-dismiss={canDismissByBackdrop ? "enabled" : "disabled"}
          data-render-layer="viewport-portal"
          className={"pointer-events-auto fixed inset-0 flex items-center px-3 py-2 " + (roll.attack || roll.roomEndTurn
            ? "justify-start bg-[linear-gradient(90deg,rgba(3,7,6,.94),rgba(3,7,6,.05))]"
            : "justify-center bg-[rgba(3,7,6,0.74)]")}
          style={{ zIndex: UI_Z_INDEX.overlayRaised + 160 }}
          onClick={canDismissByBackdrop ? onDismiss : undefined}
        >
          <div
            data-testid={contentTestId}
            data-tutorial-id={contentTutorialId}
            className="pointer-events-auto flex items-center justify-center"
            onClick={(event) => event.stopPropagation()}
          >
            <RecentRollPanel
              roll={roll}
              mobileSideBySide
              className="h-[218px] min-h-0 w-fit max-w-[90vw] shrink-0"
              diceClassName="min-h-[212px]"
              resultStageClassName="min-h-0 w-full gap-1.5 px-2.5 py-2"
              rerollSelection={rerollSelection}
              openTable
              compactResult={false}
              denseResult={false}
              denseResultPlacement="stacked"
              diceStyleProfile={BETRAYAL_HOUSE_DICE_MOBILE_STYLE_PROFILE}
              effectiveLocale={effectiveLocale}
              actorLabel={actorLabel}
              modifierEffectLabel={roll.roomBlessingExtraDice
                ? t("board.roll.modifierAppliedBlessing", { count: roll.roomBlessingExtraDice })
                : null}
              resultReadable={resultReadable}
              actionSlot={resultReadable ? dockedActionSlot : null}
              onDiceSettledChange={onDiceSettledChange}
            />
          </div>
        </div>
      </HudPortal>
    );
  }
  const overlay = (
    <div
      data-testid={backdropTestId}
      data-manor-roll={roll.attack ? "attack" : roll.roomEndTurn ? "check" : undefined}
      data-backdrop-dismiss={canDismissByBackdrop ? "enabled" : "disabled"}
      data-render-layer="board-stage"
      className={`pointer-events-auto absolute inset-0 ${zIndexClass} flex items-center px-4 py-12 ${roll.attack || roll.roomEndTurn
        ? "justify-start pl-[3%] bg-[linear-gradient(90deg,rgba(3,7,6,.94)_0%,rgba(3,7,6,.87)_30%,rgba(3,7,6,.08)_52%)]"
        : "justify-center bg-[rgba(3,7,6,0.74)]"}`}
      onClick={canDismissByBackdrop ? onDismiss : undefined}
    >
      <div
        data-testid={contentTestId}
        data-tutorial-id={contentTutorialId}
        className="pointer-events-auto flex w-[min(680px,calc(100%-32px))] flex-col items-center gap-3"
        onClick={(event) => event.stopPropagation()}
      >
        {(roll.attack || roll.roomEndTurn) && <header className="manor-roll-heading">
          <span>{actorLabel || roll.sourceTitle}</span>
          <h2>{roll.attack ? t(resultReadable ? 'study.duel' : 'study.rollHint') : roll.roomEndTurn?.kind === 'speedCheckFallToBasement' ? t('study.speedGate') : roll.rollLabel ?? roll.sourceTitle}</h2>
        </header>}
        <RecentRollPanel
          roll={roll}
          className="h-[380px] min-h-[332px] w-[min(640px,100%)] shrink-0"
          diceClassName="min-h-[244px]"
          rerollSelection={rerollSelection}
          openTable
          compactResult={false}
          denseResult={false}
          denseResultPlacement="stacked"
          diceStyleProfile={BETRAYAL_HOUSE_DICE_STYLE_PROFILE}
          effectiveLocale={effectiveLocale}
          actorLabel={actorLabel}
          modifierEffectLabel={roll.roomBlessingExtraDice
            ? t("board.roll.modifierAppliedBlessing", { count: roll.roomBlessingExtraDice })
            : null}
          resultReadable={resultReadable}
          onDiceSettledChange={onDiceSettledChange}
        />
        {resultReadable ? (
          <BetrayalDecisionActionDock
            testId="betrayal-roll-continue-dock"
            className="pointer-events-auto mt-1 min-h-0 w-[min(640px,100%)] border-t-0 bg-transparent pt-0"
          >
            {dockedActionSlot}
          </BetrayalDecisionActionDock>
        ) : null}
      </div>
    </div>
  );

  return overlay;
}
