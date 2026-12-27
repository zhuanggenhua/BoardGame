import React from "react";
import { Handshake } from "lucide-react";

import type {
  BetrayalDeckKind,
  BetrayalInventoryCard,
  BetrayalTraitKey,
} from "./game";
import {
  BetrayalConfirmButton,
  BetrayalSecondaryButton,
} from "./confirmButtonSurface";
import { BetrayalInventoryCardSurface } from "./inventoryCardSurface";
import type { BetrayalTradeCardStatus } from "./trade";

type BetrayalTradeCardSelectorSurfaceProps = {
  testId: string;
  currentFlowChoice: string;
  label: string;
  cards: readonly BetrayalInventoryCard[];
  selectedCardIds: readonly string[];
  cardTestIdPrefix: string;
  isTradeDraftActive: boolean;
  rollModifierCardIds: ReadonlySet<string>;
  eventRollBookCardIds: ReadonlySet<string>;
  isTutorialUseBookActive: boolean;
  deckAssets: Record<BetrayalDeckKind, string>;
  traitAssets: Record<BetrayalTraitKey, string>;
  locale: string;
  resolveTradeStatus: (card: BetrayalInventoryCard) => BetrayalTradeCardStatus;
  onToggleCard: (cardId: string) => void;
  onUseBookForEventRoll: (cardId: string) => void;
  onPrimarySelect: (cardId: string) => void;
  onPreview: (cardId: string) => void;
};

export function BetrayalTradeCardSelectorSurface({
  testId,
  currentFlowChoice,
  label,
  cards,
  selectedCardIds,
  cardTestIdPrefix,
  isTradeDraftActive,
  rollModifierCardIds,
  eventRollBookCardIds,
  isTutorialUseBookActive,
  deckAssets,
  traitAssets,
  locale,
  resolveTradeStatus,
  onToggleCard,
  onUseBookForEventRoll,
  onPrimarySelect,
  onPreview,
}: BetrayalTradeCardSelectorSurfaceProps) {
  return (
    <div
      data-testid={testId}
      data-current-flow-choice={currentFlowChoice}
      className={`pointer-events-auto flex max-w-[560px] flex-col justify-end border-l border-[rgba(201,163,94,0.34)] pl-3.5${
        currentFlowChoice === "trade-return"
          ? " min-[1280px]:max-h-[220px] min-[1280px]:overflow-y-auto"
          : ""
      }`}
    >
      <div className="mb-1 flex h-[18px] items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-[#d9c68f]">
        <Handshake size={11} strokeWidth={2.2} aria-hidden="true" />
        <span>{label}</span>
        <span aria-live="polite">{selectedCardIds.length} / {cards.length}</span>
      </div>
      <div className="house-trade-cards flex items-end gap-2 pb-2 pt-1">
        {cards.map((card, index) => (
          <BetrayalInventoryCardSurface
            key={`${cardTestIdPrefix}-${card.id}-${index}`}
            item={card}
            layout="compact"
            testId={`${cardTestIdPrefix}-${card.id}`}
            compactDenseNoFront={false}
            selected={selectedCardIds.includes(card.id)}
            showTurnStatus={false}
            tradeStatus={resolveTradeStatus(card)}
            tradeCompact={isTradeDraftActive}
            canModifyRecentRoll={
              rollModifierCardIds.has(card.id) || eventRollBookCardIds.has(card.id)
            }
            canUseBookForEventRoll={eventRollBookCardIds.has(card.id)}
            tutorialTarget={isTutorialUseBookActive && card.id === "omen-book"}
            deckAssets={deckAssets}
            traitAssets={traitAssets}
            locale={locale}
            onSelect={() => onToggleCard(card.id)}
            onUseBookForEventRoll={onUseBookForEventRoll}
            onPrimarySelect={onPrimarySelect}
            onPreview={onPreview}
          />
        ))}
      </div>
    </div>
  );
}

type BetrayalSicknessExchangeBannerSurfaceProps = {
  isPendingForViewer: boolean;
  isPendingFromViewer: boolean;
  instructionText: string;
  targetStepText: string;
  acceptLabel: string;
  declineLabel: string;
  waitingLabel: string;
  onAccept: () => void;
  onDecline: () => void;
};

export function BetrayalSicknessExchangeBannerSurface({
  isPendingForViewer,
  isPendingFromViewer,
  instructionText,
  targetStepText,
  acceptLabel,
  declineLabel,
  waitingLabel,
  onAccept,
  onDecline,
}: BetrayalSicknessExchangeBannerSurfaceProps) {
  const exchangeState = isPendingForViewer
    ? "incoming"
    : isPendingFromViewer
      ? "waiting"
      : "observing";

  return (
    <div
      data-testid="betrayal-sickness-exchange-banner"
      data-sickness-exchange-state={exchangeState}
      className="pointer-events-auto flex max-w-[760px] flex-wrap items-center justify-center gap-2 rounded-[8px] border border-[rgba(238,204,126,0.38)] bg-[rgba(18,17,13,0.78)] px-3 py-2 text-[12px] font-semibold tracking-[0.05em] text-[#f3e0a6] shadow-[0_12px_28px_rgba(0,0,0,0.30),0_0_22px_rgba(238,204,126,0.16)]"
      style={{
        border: "1px solid rgba(238,204,126,0.38)",
        boxShadow:
          "0 12px 28px rgba(0,0,0,0.30), 0 0 22px rgba(238,204,126,0.16)",
        textShadow:
          "0 1px 2px rgba(0,0,0,0.85), 0 0 12px rgba(238,204,126,0.36)",
      }}
    >
      <Handshake size={15} strokeWidth={2.4} />
      <span data-testid="betrayal-sickness-exchange-step">
        {instructionText}
      </span>
      <span
        data-testid="betrayal-sickness-exchange-target-step"
        className="text-[#fff1b8]"
      >
        {targetStepText}
      </span>
      {isPendingForViewer ? (
        <div
          data-testid="betrayal-sickness-exchange-panel"
          className="ml-1 flex items-center gap-2"
        >
          <BetrayalConfirmButton
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onAccept();
            }}
            data-testid="betrayal-sickness-exchange-accept"
            className="min-h-[34px] px-3 py-1 text-[12px] tracking-[0.05em] shadow-[0_0_16px_rgba(215,193,111,0.22)]"
          >
            {acceptLabel}
          </BetrayalConfirmButton>
          <BetrayalSecondaryButton
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onDecline();
            }}
            data-testid="betrayal-sickness-exchange-decline"
            className="min-h-[34px] px-3 py-1 text-[12px] tracking-[0.05em]"
          >
            {declineLabel}
          </BetrayalSecondaryButton>
        </div>
      ) : (
        <span
          data-testid="betrayal-sickness-exchange-waiting"
          className="text-[11px] uppercase tracking-[0.14em] text-[#bba979]"
        >
          {waitingLabel}
        </span>
      )}
    </div>
  );
}

type BetrayalTradeActionPanelSurfaceProps = {
  instructionText?: string;
  targetStepText?: string;
  showInlineTradeConfirm: boolean;
  showTradeAgreementActions: boolean;
  requestLabel: string;
  acceptLabel: string;
  declineLabel: string;
  onRequest: () => void;
  onAccept: () => void;
  onDecline: () => void;
};

export function BetrayalTradeActionPanelSurface({
  showInlineTradeConfirm,
  showTradeAgreementActions,
  requestLabel,
  acceptLabel,
  declineLabel,
  onRequest,
  onAccept,
  onDecline,
}: BetrayalTradeActionPanelSurfaceProps) {
  if (!showInlineTradeConfirm && !showTradeAgreementActions) {
    return null;
  }

  return (
    <div
      data-testid="betrayal-trade-action-panel"
      data-prompt-actions-for="betrayal-trade-flow-banner"
      className="pointer-events-auto flex flex-wrap items-center justify-center gap-2.5"
    >
      {showInlineTradeConfirm ? (
        <BetrayalConfirmButton
          type="button"
          onPointerDown={(event) => {
            event.stopPropagation();
          }}
          onPointerUp={(event) => {
            event.stopPropagation();
          }}
          onClick={(event) => {
            event.stopPropagation();
            onRequest();
          }}
          data-testid="betrayal-action-trade"
          data-trade-confirm-placement="bottom-action-panel"
          data-trade-confirm-role="proposal-submit"
          className="min-w-[132px] px-5 text-[15px] tracking-[0.08em] shadow-[0_0_18px_rgba(215,193,111,0.24)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#fff1b8]"
        >
          <Handshake size={17} strokeWidth={2.4} />
          <span>{requestLabel}</span>
        </BetrayalConfirmButton>
      ) : null}
      {showTradeAgreementActions ? (
        <div
          data-testid="betrayal-trade-agreement-panel"
          className="flex items-center gap-2.5"
        >
          <BetrayalConfirmButton
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onAccept();
            }}
            data-testid="betrayal-trade-agreement-accept"
            className="min-w-[116px] px-5 text-[15px] shadow-[0_0_16px_rgba(215,193,111,0.22)]"
          >
            {acceptLabel}
          </BetrayalConfirmButton>
          <BetrayalSecondaryButton
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onDecline();
            }}
            data-testid="betrayal-trade-agreement-decline"
            className="min-w-[112px] px-5 text-[15px]"
          >
            {declineLabel}
          </BetrayalSecondaryButton>
        </div>
      ) : null}
    </div>
  );
}
