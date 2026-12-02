import React from "react";
import { useTranslation } from "react-i18next";

import type {
  BetrayalInventoryCard,
} from "./game";
import type { BetrayalHelpingHandsTrollHandAttackOption } from "./hauntAttackRewardReadModel";
import { BetrayalInventoryCardSurface } from "./inventoryCardSurface";
import type {
  BetrayalTraitAssetMap,
  InventoryCardBackAssetMap,
} from "./inventoryPresentation";

export interface BetrayalAttackRewardCardSummary {
  id: string;
  name: string;
}

export interface BetrayalRewardActionSurfaceProps {
  damage: number;
  stealableCards: readonly BetrayalAttackRewardCardSummary[];
  defenderName?: string | null;
  onResolveDamage: () => void;
  onStealCard: (cardId: string) => void;
}

export interface BetrayalAttackRewardStealStripSurfaceProps {
  cards: readonly BetrayalInventoryCard[];
  defenderName: string;
  stealTestIdPrefix: string;
  deckAssets: InventoryCardBackAssetMap;
  traitAssets: BetrayalTraitAssetMap;
  locale: string;
  onStealCard: (cardId: string) => void;
  onPreview: (cardId: string) => void;
}

export interface BetrayalHelpingHandsTrollAttackActionsSurfaceProps {
  attackOptions: readonly BetrayalHelpingHandsTrollHandAttackOption[];
  attackTargetsByOptionId: ReadonlyMap<string, { playerId: string }>;
  trollHandIds: readonly string[];
  onAttack: (
    option: BetrayalHelpingHandsTrollHandAttackOption,
    targetPlayerId: string,
  ) => void;
}

function stopEventPropagation(event: React.MouseEvent<HTMLButtonElement>) {
  event.stopPropagation();
}

function resolveDamageButtonClassName() {
  return "min-h-[46px] rounded-[7px] border border-[rgba(229,115,104,0.72)] bg-[rgba(128,36,30,0.82)] px-5 py-2 text-[14px] font-black text-[#fff1ed] shadow-[0_0_20px_rgba(201,74,61,0.34)] transition hover:border-[#ffb4a8] hover:bg-[rgba(154,44,36,0.92)]";
}

export function BetrayalAttackRewardStealStripSurface({
  cards,
  defenderName,
  stealTestIdPrefix,
  deckAssets,
  traitAssets,
  locale,
  onStealCard,
  onPreview,
}: BetrayalAttackRewardStealStripSurfaceProps) {
  const { t } = useTranslation("game-betrayal");
  if (cards.length === 0) {
    return null;
  }

  return (
    <div
      data-testid="betrayal-mummy-reward-defender-holdings"
      className="pointer-events-auto flex max-w-[540px] flex-col justify-end border-l border-[rgba(201,163,94,0.34)] pl-3.5"
    >
      <div className="mb-1 flex h-[18px] items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-[#bbf7cb]">
        <span>
          {t("board.status.defenderHoldingsLabel", {
            player: defenderName,
          })}
        </span>
      </div>
      <div className="flex flex-wrap items-end gap-2 pb-2 pt-1">
        {cards.map((card, index) => (
          <BetrayalInventoryCardSurface
            key={`${stealTestIdPrefix}-${card.id}-${index}`}
            item={card}
            layout="compact"
            testId={`${stealTestIdPrefix}-${card.id}`}
            compactDenseNoFront={card.kind === "omen"}
            showTurnStatus={false}
            interactiveHighlight="green"
            srOnlyLabel={t("board.status.mummyRewardSteal", {
              card: card.name,
            })}
            deckAssets={deckAssets}
            traitAssets={traitAssets}
            locale={locale}
            onSelect={() => onStealCard(card.id)}
            onPreview={onPreview}
          />
        ))}
      </div>
    </div>
  );
}

function RewardActionButtons({
  damage,
  defenderName,
  onResolveDamage,
  rewardKind,
  damageTestId,
}: Pick<
  BetrayalRewardActionSurfaceProps,
  "damage" | "defenderName" | "onResolveDamage"
> & {
  rewardKind: "mummy" | "helpingHands";
  damageTestId: string;
}) {
  const { t } = useTranslation("game-betrayal");
  const damageLabel =
    rewardKind === "mummy"
      ? t("board.status.mummyRewardDamagePrimary", { damage })
      : t("board.status.helpingHandsRewardDamagePrimary", { damage });

  return (
    <>
      {rewardKind === "mummy" && defenderName ? (
        <span className="sr-only">
          {t("board.status.mummyRewardDefenderHoldings", { player: defenderName })}
        </span>
      ) : null}
      <button
        type="button"
        onClick={(event) => {
          stopEventPropagation(event);
          onResolveDamage();
        }}
        data-testid={damageTestId}
        className={resolveDamageButtonClassName()}
      >
        {damageLabel}
      </button>
    </>
  );
}

export function BetrayalMummyRewardActionsSurface({
  damage,
  defenderName,
  onResolveDamage,
}: BetrayalRewardActionSurfaceProps) {
  return (
    <div
      data-testid="betrayal-mummy-reward-actions"
      data-prompt-actions-for="betrayal-mummy-reward-banner"
      className="pointer-events-auto flex flex-wrap items-center justify-center gap-2"
    >
      <RewardActionButtons
        damage={damage}
        defenderName={defenderName}
        onResolveDamage={onResolveDamage}
        rewardKind="mummy"
        damageTestId="betrayal-mummy-reward-damage"
      />
    </div>
  );
}

export function BetrayalHelpingHandsRewardActionsSurface({
  damage,
  onResolveDamage,
}: BetrayalRewardActionSurfaceProps) {
  return (
    <div
      data-testid="betrayal-helping-hands-reward-actions"
      data-prompt-actions-for="betrayal-helping-hands-reward-banner"
      className="pointer-events-auto flex flex-wrap items-center justify-center gap-2"
    >
      <RewardActionButtons
        damage={damage}
        onResolveDamage={onResolveDamage}
        rewardKind="helpingHands"
        damageTestId="betrayal-helping-hands-reward-damage"
      />
    </div>
  );
}

export function BetrayalHelpingHandsTrollAttackActionsSurface({
  attackOptions,
  attackTargetsByOptionId,
  trollHandIds,
  onAttack,
}: BetrayalHelpingHandsTrollAttackActionsSurfaceProps) {
  const { t } = useTranslation("game-betrayal");

  return (
    <div
      data-testid={
        "betrayal-helping-hands-troll-attack-actions"
      }
      data-prompt-actions-for="betrayal-helping-hands-troll-attack-banner"
      className="pointer-events-auto flex max-w-[560px] flex-wrap items-center justify-center gap-2 rounded-[8px] border border-[rgba(159,225,167,0.34)] bg-[rgba(10,18,14,0.62)] px-3 py-2 shadow-[0_12px_26px_rgba(0,0,0,0.24),0_0_18px_rgba(159,225,167,0.12)]"
    >
      {attackOptions.map((option) => {
        const target = attackTargetsByOptionId.get(option.id);
        if (!target) {
          return null;
        }
        const singleAttackIndex = option.combined
          ? 0
          : trollHandIds.indexOf(option.trollHandIds[0] ?? "") + 1;
        const buttonTestId = option.combined
          ? "betrayal-helping-hands-troll-combined"
          : `betrayal-helping-hands-troll-single-${option.trollHandIds[0] ?? "unknown"}`;

        return (
          <button
            key={option.id}
            type="button"
            onClick={(event) => {
              stopEventPropagation(event);
              onAttack(option, target.playerId);
            }}
            data-testid={buttonTestId}
            className="min-h-[46px] rounded-[7px] border border-[rgba(159,225,167,0.60)] bg-[rgba(40,78,58,0.40)] px-5 py-2 text-[15px] font-black text-[#e5ffd8] shadow-[0_0_18px_rgba(159,225,167,0.18)] transition hover:bg-[rgba(48,88,66,0.52)]"
          >
            {option.combined
              ? t("board.status.helpingHandsTrollCombinedAttack")
              : singleAttackIndex > 0
                ? t("board.status.helpingHandsTrollSingleAttackWithIndex", {
                    index: singleAttackIndex,
                  })
                : t("board.status.helpingHandsTrollSingleAttack")}
          </button>
        );
      })}
    </div>
  );
}
