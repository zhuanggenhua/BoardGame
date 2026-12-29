import { OutcomeFade } from "./manor/OutcomeFade";
import React from "react";
import { useTranslation } from "react-i18next";

import type { BetrayalRecentRollState } from "./game";
import type { RecentRollRerollSelection } from "./houseDiceSurface";
import { BetrayalConfirmButton } from "./confirmButtonSurface";
import { StandardRecentRollOverlay } from "./recentRollSurface";

type BetrayalRecentRollReviewSurfaceProps = {
  roll: BetrayalRecentRollState | null;
  visible: boolean;
  isExorciseRollReview: boolean;
  isEndgameExorciseRollReview: boolean;
  canDismissByBackdrop: boolean;
  effectiveLocale: string;
  rerollSelection: RecentRollRerollSelection | null;
  actionSlot: React.ReactNode;
  actorLabel: string;
  onDismiss: () => void;
  onConfirmExorciseRollReview: () => void;
  onDiceSettledChange: (rollId: string, settled: boolean) => void;
  resultReadable?: boolean;
  isMobileViewport?: boolean;
};

export function BetrayalRecentRollReviewSurface({
  roll,
  visible,
  isExorciseRollReview,
  isEndgameExorciseRollReview,
  canDismissByBackdrop,
  effectiveLocale,
  rerollSelection,
  actionSlot,
  actorLabel,
  onDismiss,
  onConfirmExorciseRollReview,
  onDiceSettledChange,
  resultReadable = true,
  isMobileViewport = false,
}: BetrayalRecentRollReviewSurfaceProps) {
  const { t } = useTranslation("game-betrayal");

  const [leaving, setLeaving] = React.useState<string | null>(null);
  const advance = () => {
    if (!isEndgameExorciseRollReview) return onConfirmExorciseRollReview();
    if (resultReadable && roll) setLeaving(roll.id);
  };
  if (!visible || !roll) {
    return null;
  }

  if (!isExorciseRollReview && roll.kind !== "attackRoll") {
    return (
      <StandardRecentRollOverlay
        roll={roll}
        canDismissByBackdrop={canDismissByBackdrop}
        onDismiss={onDismiss}
        effectiveLocale={effectiveLocale}
        rerollSelection={rerollSelection}
        actionSlot={actionSlot}
        actorLabel={actorLabel}
        onDiceSettledChange={onDiceSettledChange}
        resultReadable={resultReadable}
        isMobileViewport={isMobileViewport}
      />
    );
  }

  return (
    <StandardRecentRollOverlay
      roll={roll}
      canDismissByBackdrop={canDismissByBackdrop}
      onDismiss={isExorciseRollReview ? advance : onDismiss}
      effectiveLocale={effectiveLocale}
      rerollSelection={rerollSelection}
      actorLabel={actorLabel}
      onDiceSettledChange={onDiceSettledChange}
      resultReadable={resultReadable}
      isMobileViewport={isMobileViewport}
      backdropTestId="betrayal-roll-review-backdrop"
      contentTestId={
        isExorciseRollReview
          ? "betrayal-exorcise-roll-review"
          : "betrayal-attack-roll-review"
      }
      contentTutorialId={
        isExorciseRollReview
          ? "betrayal-exorcise-roll-review"
          : "betrayal-attack-roll-review"
      }
      zIndexClass="z-50"
      actionSlot={
        isEndgameExorciseRollReview ? (
          <>
          {leaving === roll.id && <OutcomeFade onCovered={onConfirmExorciseRollReview} />}
          <BetrayalConfirmButton
            type="button"
            data-testid="betrayal-exorcise-roll-continue"
            className="pointer-events-auto min-w-[168px] shadow-[0_10px_22px_rgba(0,0,0,0.34)]"
            disabled={!resultReadable || leaving === roll.id}
            onClick={advance}
          >
            {t("board.endgame.enterEndgame")}
          </BetrayalConfirmButton>
          </>
        ) : (
          actionSlot ?? (
            <BetrayalConfirmButton
              type="button"
              data-testid="betrayal-roll-continue"
              className="pointer-events-auto min-w-[168px] shadow-[0_10px_22px_rgba(0,0,0,0.34)]"
              onClick={onDismiss}
            >
              {t("board.roll.backToBoard")}
            </BetrayalConfirmButton>
          )
        )
      }
    />
  );
}
