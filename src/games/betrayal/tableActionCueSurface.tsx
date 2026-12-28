import { useTranslation } from "react-i18next";

import type {
  BetrayalCore,
  BetrayalExplorerSummary,
  BetrayalInventoryCard,
  BetrayalRoomNode,
  BetrayalTraitKey,
} from "./game";
import {
  TRAIT_CHOICE_TONE_CLASS,
  TRAIT_LABEL_LOCAL,
} from "./traitTrackSurface";

type DustHauntTraitSelectorState = {
  actionId: string;
  choices: readonly BetrayalTraitKey[];
  selectedTrait: BetrayalTraitKey | null;
  testIdPrefix: string;
};

type MaskTargetToken = {
  id: string;
  name: string;
};

export function BetrayalTableActionCueSurface({
  hidden,
  forceVisible,
  phase,
  roomFocusLabel,
  tradeStatusCueLabel,
  dustHauntTraitSelector,
  jackKnowledgeTargets,
  selectedJackKnowledgeTargetPlayerId,
  jackCircleSources,
  selectedJackCircleSource,
  inventoryTargetRooms,
  selectedInventoryTargetRoomId,
  rollTotalReplacementOptions,
  selectedInventoryReplacementRollTotal,
  selectedCorpseLootTarget,
  selectedCorpseLootCardId,
  maskTargetTokens,
  maskTargetRooms,
  activeMaskTargetTokenId,
  selectedMaskTargetRoomIdsByTokenId,
  onSelectDustHauntTrait,
  onSelectJackKnowledgeTarget,
  onSelectJackCircleSource,
  onSelectInventoryReplacementRollTotal,
  onSelectCorpseLootCard,
}: {
  hidden: boolean;
  forceVisible: boolean;
  phase: BetrayalCore["phase"];
  roomFocusLabel: string | null;
  tradeStatusCueLabel: string | null;
  dustHauntTraitSelector: DustHauntTraitSelectorState | null;
  jackKnowledgeTargets: Array<{ playerId: string; displayName: string }>;
  selectedJackKnowledgeTargetPlayerId: string | null;
  jackCircleSources: Array<{ value: string; label: string }>;
  selectedJackCircleSource: string | null;
  inventoryTargetRooms: BetrayalRoomNode[];
  selectedInventoryTargetRoomId: string | null;
  rollTotalReplacementOptions: number[];
  selectedInventoryReplacementRollTotal: number | null;
  selectedCorpseLootTarget: BetrayalExplorerSummary | null;
  selectedCorpseLootCardId: string | null;
  maskTargetTokens: MaskTargetToken[];
  maskTargetRooms: BetrayalRoomNode[];
  activeMaskTargetTokenId: string | null;
  selectedMaskTargetRoomIdsByTokenId: Record<string, string>;
  onSelectDustHauntTrait: (
    actionId: string,
    trait: BetrayalTraitKey,
  ) => void;
  onSelectJackKnowledgeTarget: (playerId: string) => void;
  onSelectJackCircleSource: (value: string) => void;
  onSelectInventoryReplacementRollTotal: (total: number) => void;
  onSelectCorpseLootCard: (cardId: string) => void;
}) {
  const { t } = useTranslation("game-betrayal");
  const shouldShowMaskTargetSelector =
    maskTargetTokens.length > 0 && maskTargetRooms.length > 0;
  const hasVisibleCue =
    forceVisible ||
    Boolean(roomFocusLabel) ||
    Boolean(tradeStatusCueLabel) ||
    Boolean(dustHauntTraitSelector) ||
    jackKnowledgeTargets.length > 1 ||
    jackCircleSources.length > 1 ||
    inventoryTargetRooms.length > 0 ||
    rollTotalReplacementOptions.length > 0 ||
    Boolean(selectedCorpseLootTarget) ||
    shouldShowMaskTargetSelector;

  if (hidden || !hasVisibleCue) {
    return null;
  }

  return (
    <div
      className={`pointer-events-none absolute inset-x-0 mx-auto z-50 flex w-[880px] flex-wrap items-center justify-center gap-1.5 px-2 pb-1 pt-1 ${
        phase === "haunt" ? "top-[204px]" : "top-[86px]"
      }`}
    >
      {roomFocusLabel ? (
        <span
          data-testid="betrayal-room-focus-target"
          data-role="status"
          className="rounded-none border-0 bg-transparent px-0 py-0 text-[12px] font-semibold text-[#eef4a8] underline decoration-[#c9a35e] decoration-2 underline-offset-4 shadow-none transition hover:text-[#f6ffc4]"
        >
          {roomFocusLabel}
        </span>
      ) : null}
      {tradeStatusCueLabel ? (
        <span
          data-testid="betrayal-room-trade-status-cue"
          data-role="status"
          className="rounded-none border-0 bg-transparent px-0 py-0 text-[12px] font-semibold text-[#d4ead0] underline decoration-[#9fe1a7] decoration-2 underline-offset-4 shadow-none transition hover:text-[#e8f7e4]"
        >
          {tradeStatusCueLabel}
        </span>
      ) : null}
      {dustHauntTraitSelector ? (
        <div
          data-manor-options=""
          data-testid="betrayal-dust-trait-selector"
          data-action-id={dustHauntTraitSelector.actionId}
          className="pointer-events-auto inline-flex flex-wrap items-center gap-1.5 rounded-none border-0 bg-transparent px-0 py-0 shadow-none"
        >
          <span className="px-0 text-[12px] font-semibold text-[#d9c68f]">
            {t("board.sections.traits")}
          </span>
          {dustHauntTraitSelector.choices.map((trait) => {
            const isSelected = dustHauntTraitSelector.selectedTrait === trait;
            return (
              <button
                key={trait}
                type="button"
                onClick={() =>
                  onSelectDustHauntTrait(dustHauntTraitSelector.actionId, trait)
                }
                data-testid={`${dustHauntTraitSelector.testIdPrefix}-${trait}`}
                aria-pressed={isSelected}
                data-selected={isSelected ? "true" : "false"}
                className={`min-h-[28px] rounded-none border px-2 text-[12px] font-semibold shadow-none transition ${
                  isSelected
                    ? TRAIT_CHOICE_TONE_CLASS[trait].selected
                    : TRAIT_CHOICE_TONE_CLASS[trait].idle
                }`}
              >
                {TRAIT_LABEL_LOCAL[trait]}
              </button>
            );
          })}
        </div>
      ) : null}
      {jackKnowledgeTargets.length > 1 ? (
        <label className="pointer-events-auto flex items-center gap-2 text-[12px] font-semibold text-[#eef4a8]">
          {t("board.status.jackKnowledgeTarget")}
          <select data-testid="betrayal-jack-knowledge-target"
            className="rounded border border-[#bda66e] bg-[#171912] px-2 py-1 text-[#f3e0a6]"
            value={selectedJackKnowledgeTargetPlayerId ?? ""}
            onChange={(event) => onSelectJackKnowledgeTarget(event.target.value)}>
            {jackKnowledgeTargets.map((target) => <option key={target.playerId} value={target.playerId}>{target.displayName}</option>)}
          </select>
        </label>
      ) : null}
      {jackCircleSources.length > 1 ? (
        <label className="pointer-events-auto flex items-center gap-2 text-[12px] font-semibold text-[#eef4a8]">
          {t("board.status.jackCircleSource")}
          <select data-testid="betrayal-jack-circle-source"
            className="rounded border border-[#bda66e] bg-[#171912] px-2 py-1 text-[#f3e0a6]"
            value={selectedJackCircleSource ?? ""}
            onChange={(event) => onSelectJackCircleSource(event.target.value)}>
            {jackCircleSources.map((source) => <option key={source.value} value={source.value}>{source.label}</option>)}
          </select>
        </label>
      ) : null}
      {inventoryTargetRooms.length > 0 ? (
        <div
          data-manor-options=""
          data-testid="betrayal-inventory-target-room-selector"
          className="inline-flex max-w-[720px] flex-wrap items-center gap-1.5 rounded-none border-0 bg-transparent px-0 py-0 shadow-none"
        >
          <span className="px-0 text-[12px] font-semibold text-[#d9c68f]">
            {t("board.inventory.map")}
          </span>
          {inventoryTargetRooms.map((room) => {
            const isSelectedRoom = selectedInventoryTargetRoomId === room.id;
            return (
              <span
                key={room.id}
                aria-pressed={isSelectedRoom}
                data-testid={`betrayal-inventory-target-room-${room.id}`}
                className={`inline-flex min-h-[28px] items-center px-1.5 text-[12px] font-semibold ${
                  isSelectedRoom ? "text-[#eef4a8]" : "text-[#d6c498]"
                }`}
              >
                {room.name}
              </span>
            );
          })}
        </div>
      ) : null}
      {rollTotalReplacementOptions.length > 0 ? (
        <div
          data-manor-options=""
          data-testid="betrayal-inventory-roll-total-selector"
          className="pointer-events-auto inline-grid max-w-[390px] grid-cols-[auto_repeat(9,1.75rem)] items-center justify-center gap-1 rounded-none border-0 bg-transparent px-0 py-0 shadow-none"
        >
          <span className="whitespace-nowrap px-0 pr-1 text-[12px] font-semibold text-[#d9c68f]">
            {t("board.inventory.rollTotalReplacement")}
          </span>
          {rollTotalReplacementOptions.map((total) => {
            const isSelected = selectedInventoryReplacementRollTotal === total;
            return (
              <button
                key={total}
                type="button"
                onClick={() => onSelectInventoryReplacementRollTotal(total)}
                data-testid={`betrayal-inventory-roll-total-${total}`}
                aria-pressed={isSelected}
                data-selected={isSelected ? "true" : "false"}
                className={`flex h-7 w-7 items-center justify-center rounded-none border p-0 text-[12px] font-semibold shadow-none transition ${
                  isSelected
                    ? "border-[#e4d36f] bg-[rgba(228,211,111,0.18)] text-[#fff7b8]"
                    : "border-[rgba(214,196,152,0.32)] bg-transparent text-[#d6c498] hover:text-[#f0dfad]"
                }`}
              >
                {total}
              </button>
            );
          })}
        </div>
      ) : null}
      {selectedCorpseLootTarget ? (
        <div
          data-manor-options=""
          data-testid="betrayal-corpse-loot-card-selector"
          className="pointer-events-auto inline-flex flex-wrap items-center gap-1 rounded-none border-0 bg-transparent px-0 py-0 shadow-none"
        >
          <span className="px-0 text-[11px] font-semibold text-[#d9c68f]">
            {t("board.players.corpse")}
          </span>
          {selectedCorpseLootTarget.inventory.map((card: BetrayalInventoryCard) => {
            const isSelectedLootCard = selectedCorpseLootCardId === card.id;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => onSelectCorpseLootCard(card.id)}
                aria-pressed={isSelectedLootCard}
                data-testid={`betrayal-corpse-loot-card-${card.id}`}
                className={`min-h-[26px] rounded-none border-0 bg-transparent px-1 text-[11px] font-semibold shadow-none transition ${
                  isSelectedLootCard
                    ? "text-[#eef4a8] underline decoration-[#c9a35e] underline-offset-4"
                    : "text-[#d6c498] hover:text-[#f0dfad]"
                }`}
              >
                {card.name}
              </button>
            );
          })}
        </div>
      ) : null}
      {shouldShowMaskTargetSelector ? (
        <div
          data-manor-options=""
          data-testid="betrayal-mask-target-selector"
          className="inline-flex max-w-[720px] flex-wrap items-center gap-2 rounded-none border-0 bg-transparent px-0 py-0 shadow-none"
        >
          <span className="px-1 text-[11px] font-semibold text-[#d9c68f]">
            {t("board.inventory.mask")}
          </span>
          {maskTargetTokens.map((token) => (
            <div
              key={token.id}
              data-testid={`betrayal-mask-target-row-${token.id}`}
              className="inline-flex items-center gap-1"
            >
              <span className="max-w-[84px] truncate text-[11px] text-[#ead7a5]">
                {token.name}
              </span>
              <span
                data-active={activeMaskTargetTokenId === token.id}
                data-testid={`betrayal-mask-active-target-${token.id}`}
                className={`inline-flex min-h-[26px] items-center px-1 text-[11px] font-semibold ${
                  activeMaskTargetTokenId === token.id
                    ? "text-[#eef4a8]"
                    : "text-[#d6c498]"
                }`}
              >
                {selectedMaskTargetRoomIdsByTokenId[token.id]
                  ? maskTargetRooms.find(
                      (room) =>
                        room.id === selectedMaskTargetRoomIdsByTokenId[token.id],
                    )?.name
                  : t("board.status.tradeStepPending")}
              </span>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
