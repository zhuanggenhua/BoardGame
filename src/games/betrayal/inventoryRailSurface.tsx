import React from "react";
import { useTranslation } from "react-i18next";

import type { BetrayalAttackWeaponCardStatus } from "./attackRules";
import type {
  BetrayalExplorerSummary,
  BetrayalInventoryCard,
} from "./game";
import {
  BETRAYAL_COMPACT_INVENTORY_CARD_WIDTH,
  BetrayalInventoryCardSurface,
} from "./inventoryCardSurface";
import type {
  BetrayalTraitAssetMap,
  InventoryCardBackAssetMap,
} from "./inventoryPresentation";
import { BETRAYAL_POSSESSION_CARD_SHELL_ASPECT_RATIO } from "./possessionAtlas";
import type { BetrayalTradeCardStatus } from "./trade";

export type InventoryRailWeaponSelectionConfig = {
  statuses: readonly BetrayalAttackWeaponCardStatus[];
  selectedWeaponCardId: string | null;
  onSelectWeapon: (cardId: string | null) => void;
};

type BetrayalInventoryRailSurfaceProps = {
  explorer: BetrayalExplorerSummary;
  cards: BetrayalInventoryCard[];
  isReadOnly: boolean;
  isObservedOther: boolean;
  ownerLabel: string | null;
  selectedDisplayText: string;
  hasSelectedDisplay: boolean;
  lastUsedInventoryCardStillUsed: boolean;
  useStatusText: string;
  isDimmed: boolean;
  elevatedForRollModifier: boolean;
  usedCardIdsThisTurn: readonly string[];
  availableCardIdsThisTurn: readonly string[];
  isTradeDraftActive: boolean;
  rollModifierCardIds: ReadonlySet<string>;
  eventRollBookCardIds: ReadonlySet<string>;
  isTutorialUseBookActive: boolean;
  deckAssets: InventoryCardBackAssetMap;
  traitAssets: BetrayalTraitAssetMap;
  locale: string;
  weaponSelection?: InventoryRailWeaponSelectionConfig | null;
  partnerStrip?: React.ReactNode;
  resolveCardSelected: (cardId: string) => boolean;
  resolveTradeStatus: (cardId: string) => BetrayalTradeCardStatus | null;
  onUseBookForEventRoll: (cardId: string) => void;
  onPrimarySelect: (cardId: string) => void;
  onPreview: (cardId: string) => void;
};

export function BetrayalInventoryRailSurface({
  explorer,
  cards,
  isReadOnly,
  isObservedOther,
  ownerLabel,
  selectedDisplayText,
  hasSelectedDisplay,
  lastUsedInventoryCardStillUsed,
  useStatusText,
  isDimmed,
  elevatedForRollModifier,
  usedCardIdsThisTurn,
  availableCardIdsThisTurn,
  isTradeDraftActive,
  rollModifierCardIds,
  eventRollBookCardIds,
  isTutorialUseBookActive,
  deckAssets,
  traitAssets,
  locale,
  weaponSelection = null,
  partnerStrip = null,
  resolveCardSelected,
  resolveTradeStatus,
  onUseBookForEventRoll,
  onPrimarySelect,
  onPreview,
}: BetrayalInventoryRailSurfaceProps) {
  const { t } = useTranslation("game-betrayal");
  const itemCards = cards.filter((item) => item.kind === "item");
  const omenCards = cards.filter((item) => item.kind === "omen");
  const weaponStatusByCardId = new Map(
    (weaponSelection?.statuses ?? []).map((status) => [status.card.id, status]),
  );
  const showWeaponSelector =
    Boolean(weaponSelection && weaponSelection.statuses.length > 0 && !isReadOnly);
  const compactRailMaxWidth = `calc(${BETRAYAL_COMPACT_INVENTORY_CARD_WIDTH}px * 5.35 + 0.5rem * 4)`;
  const compactSectionWidth = `calc(${BETRAYAL_COMPACT_INVENTORY_CARD_WIDTH}px * 5.35 + 0.5rem * 4 + 0.75rem)`;
  const occupiedRowMinHeightPx = Math.round(
    BETRAYAL_COMPACT_INVENTORY_CARD_WIDTH /
      BETRAYAL_POSSESSION_CARD_SHELL_ASPECT_RATIO,
  );
  const rowClassName = (count: number) =>
    `${count === 0 ? "pointer-events-none flex" : "flex"} items-end gap-2 overflow-x-auto overflow-y-hidden px-1 min-w-0 smashup-h-scrollbar ${
      count === 0 ? "min-h-0 py-0" : "pb-2 pt-1"
    }`;
  const renderCards = (
    groupCards: BetrayalInventoryCard[],
    kind: "item" | "omen",
  ) =>
    groupCards.map((item, index) => {
      const weaponStatus = showWeaponSelector
        ? (weaponStatusByCardId.get(item.id) ?? null)
        : null;
      const isSelectedWeapon =
        Boolean(weaponStatus && weaponSelection?.selectedWeaponCardId === item.id);
      const cardNode = (
        <BetrayalInventoryCardSurface
          key={`inventory-${kind}-${item.id}-${index}`}
          item={item}
          layout="compact"
          testId={`betrayal-inventory-${item.id}`}
          compactDenseNoFront={kind === "omen"}
          readOnly={isReadOnly}
          selected={resolveCardSelected(item.id) || isSelectedWeapon}
          usedThisTurn={usedCardIdsThisTurn.includes(item.id)}
          availableThisTurn={availableCardIdsThisTurn.includes(item.id)}
          tradeStatus={resolveTradeStatus(item.id)}
          tradeCompact={isTradeDraftActive}
          canModifyRecentRoll={
            rollModifierCardIds.has(item.id) || eventRollBookCardIds.has(item.id)
          }
          canUseBookForEventRoll={eventRollBookCardIds.has(item.id)}
          tutorialTarget={isTutorialUseBookActive && item.id === "omen-book"}
          deckAssets={deckAssets}
          traitAssets={traitAssets}
          locale={locale}
          onUseBookForEventRoll={onUseBookForEventRoll}
          onPrimarySelect={onPrimarySelect}
          onPreview={onPreview}
        />
      );
      if (!weaponStatus) {
        return cardNode;
      }
      return (
        <div
          key={`inventory-weapon-${kind}-${item.id}-${index}`}
          data-testid={`betrayal-attack-weapon-option-${item.id}`}
          data-attack-weapon-can-use={weaponStatus.canUse ? "true" : "false"}
          data-action-disabled-reason={weaponStatus.reason ?? undefined}
          className="relative shrink-0"
        >
          {cardNode}
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              weaponSelection!.onSelectWeapon(item.id);
            }}
            disabled={!weaponStatus.canUse}
            data-testid={`betrayal-attack-weapon-${item.id}`}
            aria-pressed={isSelectedWeapon}
            title={weaponStatus.reason ?? item.name}
            className={`pointer-events-auto absolute left-1.5 top-1.5 z-30 rounded-[4px] border px-1.5 py-0.5 text-[10px] font-bold leading-none transition disabled:cursor-not-allowed ${
              isSelectedWeapon
                ? "border-[#fff1b8] bg-[rgba(214,181,109,0.92)] text-[#1a1408] shadow-[0_0_10px_rgba(238,204,126,0.65)]"
                : weaponStatus.canUse
                  ? "border-[rgba(238,204,126,0.72)] bg-[rgba(38,30,14,0.90)] text-[#fff1b8] hover:border-[#fff1b8] hover:bg-[rgba(68,52,22,0.95)]"
                  : "border-[rgba(148,140,122,0.45)] bg-[rgba(18,20,18,0.88)] text-[#9e947d]"
            }`}
          >
            {t("board.inventory.weaponBadge")}
          </button>
          {weaponStatus.reason ? (
            <span
              data-testid={`betrayal-attack-weapon-${item.id}-disabled-reason`}
              className="sr-only"
            >
              {weaponStatus.reason.replace(/。$/, "")}
            </span>
          ) : null}
        </div>
      );
    });

  const hasItemRowContent = itemCards.length > 0 || showWeaponSelector;
  const hasOmenRowContent = omenCards.length > 0;
  return (
    <div
      className={`pointer-events-none absolute bottom-2 left-1 flex items-end gap-3.5 ${
        elevatedForRollModifier ? "z-[150]" : "z-40"
      } ${isDimmed ? "opacity-[0.72]" : ""}`}
    >
      <div
        id="betrayal-inventory-section"
        data-testid="betrayal-inventory-section"
        data-tutorial-id="betrayal-inventory-zone"
        data-player-id={explorer.playerId}
        data-observed-player={isObservedOther ? "true" : "false"}
        className="pointer-events-none relative mt-0 px-0"
        style={{
          width: "fit-content",
          maxWidth: compactSectionWidth,
        }}
      >
        <div className="mb-1 flex h-[18px] items-center justify-between gap-3 px-1 pr-2">
          <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.2em] text-[#a89d84]">
            <span className="h-px w-3 bg-[rgba(214,191,129,0.22)]" />
            {t("board.sections.inventory")}
            {ownerLabel ? (
              <span
                data-testid="betrayal-inventory-owner-label"
                className="max-w-[130px] truncate text-[#d8bf81]"
              >
                {ownerLabel}
              </span>
            ) : null}
            <span className="h-px w-8 bg-[rgba(214,191,129,0.12)]" />
          </div>
          <div className="sr-only">
            {hasSelectedDisplay
              ? t("board.status.selectedCard", { card: selectedDisplayText })
              : t("board.status.noSelectedCard")}
          </div>
          <div className="sr-only" data-testid="betrayal-use-status">
            {useStatusText}
          </div>
        </div>
        <div
          data-testid={showWeaponSelector ? "betrayal-attack-weapon-selector" : undefined}
          className={`grid px-1 pr-1 ${
            hasItemRowContent && hasOmenRowContent ? "gap-2" : "gap-0"
          }`}
        >
          <section data-testid="betrayal-inventory-group-item">
            <div
              className={rowClassName(itemCards.length + (showWeaponSelector ? 1 : 0))}
              data-testid="betrayal-inventory-row-item"
              style={{
                maxWidth: compactRailMaxWidth,
                minHeight:
                  itemCards.length === 0 && !showWeaponSelector
                    ? 0
                    : occupiedRowMinHeightPx,
              }}
            >
              {showWeaponSelector ? (
                <button
                  type="button"
                  onClick={() => weaponSelection!.onSelectWeapon(null)}
                  data-testid="betrayal-attack-weapon-none"
                  aria-pressed={weaponSelection!.selectedWeaponCardId === null}
                  data-selected={
                    weaponSelection!.selectedWeaponCardId === null ? "true" : "false"
                  }
                  className={`pointer-events-auto flex shrink-0 flex-col items-center justify-center rounded-[6px] border px-2 text-center text-[11px] font-bold tracking-[0.06em] transition ${
                    weaponSelection!.selectedWeaponCardId === null
                      ? "border-[#eecc7e] bg-[rgba(48,38,18,0.88)] text-[#fff1b8] shadow-[0_0_16px_rgba(238,204,126,0.34)]"
                      : "border-[rgba(214,181,109,0.34)] bg-[rgba(14,16,13,0.72)] text-[#d6c498] hover:border-[#eecc7e] hover:text-[#fff1b8]"
                  }`}
                  style={{
                    width: "48px",
                    height: `${occupiedRowMinHeightPx}px`,
                  }}
                >
                  {t("board.inventory.unarmed")}
                </button>
              ) : null}
              {renderCards(itemCards, "item")}
            </div>
          </section>
          <section data-testid="betrayal-inventory-group-omen">
            <div
              className={rowClassName(omenCards.length)}
              data-testid="betrayal-inventory-row-omen"
              style={{
                maxWidth: compactRailMaxWidth,
                minHeight:
                  omenCards.length === 0 ? 0 : occupiedRowMinHeightPx,
              }}
            >
              {renderCards(omenCards, "omen")}
            </div>
          </section>
        </div>
        {!isReadOnly && (!lastUsedInventoryCardStillUsed || hasSelectedDisplay) ? (
          <div
            className="sr-only"
            data-testid="betrayal-selected-inventory-card-name"
          >
            {hasSelectedDisplay
              ? selectedDisplayText
              : t("board.status.noSelectedCard")}
          </div>
        ) : null}
      </div>
      {partnerStrip}
    </div>
  );
}
