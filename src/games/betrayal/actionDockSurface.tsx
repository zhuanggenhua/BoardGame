import React from "react";
import {
  BookOpen,
  Compass,
  Footprints,
  Handshake,
  House,
  Hourglass,
  RotateCcw,
  Search,
  Skull,
  Swords,
  X,
  type LucideIcon,
} from "lucide-react";

import type { ActionBarAction } from "../../core/ui/types";
import { BetrayalConfirmButton } from "./confirmButtonSurface";
import type { BetrayalCore } from "./game";
import type { PreviewState } from "./previewStateModel";

const ACTION_ICON_BY_ID: Partial<Record<ActionBarAction["id"], LucideIcon>> = {
  move: Footprints,
  monsterMove: Footprints,
  monsterAttack: Swords,
  attackTraitor: Swords,
  bloodFromStoneSetupPlacement: House,
  bloodFromStoneConfirmSetupPlacement: House,
  monsterMovementRoll: RotateCcw,
  monsterTurnStart: Skull,
  bloodFromStoneMonsterTurnEnd: Hourglass,
  explore: Search,
  trade: Handshake,
  use: BookOpen,
  roomEffect: RotateCcw,
  endTurn: Hourglass,
  cancelTarget: X,
};

type BetrayalActionDockSurfaceProps = {
  actions: ActionBarAction[];
  phase: BetrayalCore["phase"];
  recommendedAction: ActionBarAction["id"] | null | undefined;
  interactionMode: PreviewState["interactionMode"];
  hauntActionKind: string | null | undefined;
  hauntTargetingActionKind: string | null | undefined;
  hasActiveHauntTargetGuide: boolean;
  hasSelectedInventoryCard: boolean;
  hasRoomEndTurnEffect: boolean;
  isBloodFromStoneSetupPlacementMode: boolean;
  isDustSicknessExchangeMode: boolean;
  isHauntTargetingMode: boolean;
  hideTradeAction: boolean;
  actionCueText: string;
  actionHandlers: Partial<Record<ActionBarAction["id"], () => void>>;
};

function resolveBetrayalActionButtonState({
  action,
  phase,
  recommendedAction,
  interactionMode,
  hauntActionKind,
  hauntTargetingActionKind,
  hasActiveHauntTargetGuide,
  hasSelectedInventoryCard,
  hasRoomEndTurnEffect,
  isBloodFromStoneSetupPlacementMode,
  isDustSicknessExchangeMode,
}: Pick<
  BetrayalActionDockSurfaceProps,
  | "phase"
  | "recommendedAction"
  | "interactionMode"
  | "hauntActionKind"
  | "hauntTargetingActionKind"
  | "hasActiveHauntTargetGuide"
  | "hasSelectedInventoryCard"
  | "hasRoomEndTurnEffect"
  | "isBloodFromStoneSetupPlacementMode"
  | "isDustSicknessExchangeMode"
> & {
  action: ActionBarAction;
}) {
  const isRoomEndTurnEffectAction =
    action.id === "endTurn" && hasRoomEndTurnEffect;
  const isHauntPrimaryButton =
    phase === "haunt" && action.id === "use" && !hasSelectedInventoryCard;
  const isHauntTargetCancelButton = action.id === "cancelTarget";
  const hauntPrimaryActionMode = isHauntTargetCancelButton
    ? "targeting"
    : isHauntPrimaryButton
      ? hasActiveHauntTargetGuide
        ? "targeting"
        : hauntActionKind === "use"
          ? "execute"
          : hauntActionKind
            ? "choose-target"
            : "unavailable"
      : undefined;
  const hauntPrimaryActionKind = isHauntTargetCancelButton
    ? (hauntTargetingActionKind ?? "none")
    : isHauntPrimaryButton
      ? (hauntActionKind ?? "none")
      : undefined;
  const isBloodFromStoneSetupPlacementButton =
    action.id === "bloodFromStoneSetupPlacement";
  const isBloodFromStoneSetupConfirmButton =
    action.id === "bloodFromStoneConfirmSetupPlacement";
  const isInventoryUseConfirmation =
    action.id === "use" && hasSelectedInventoryCard && !isHauntPrimaryButton;
  const isRecommended =
    action.id === recommendedAction ||
    (interactionMode === "move" && action.id === "move") ||
    (interactionMode === "monsterMove" && action.id === "monsterMove") ||
    (interactionMode === "monsterAttack" && action.id === "monsterAttack") ||
    (isBloodFromStoneSetupPlacementMode &&
      isBloodFromStoneSetupPlacementButton) ||
    (isBloodFromStoneSetupConfirmButton && !action.disabled) ||
    (isDustSicknessExchangeMode && action.id === "trade") ||
    action.id === "monsterTurnStart" ||
    action.id === "monsterMovementRoll" ||
    isRoomEndTurnEffectAction ||
    isHauntPrimaryButton ||
    isHauntTargetCancelButton;

  return {
    hauntPrimaryActionKind,
    hauntPrimaryActionMode,
    isHauntPrimaryButton,
    isHauntTargetCancelButton,
    isInventoryUseConfirmation,
    isRecommended,
    isRoomEndTurnEffectAction,
  };
}

function resolveDesktopActionButtonClassName({
  action,
  isHauntTargetCancelButton,
  isHauntTargetingMode,
  isInventoryUseConfirmation,
  isRecommended,
  isRoomEndTurnEffectAction,
}: {
  action: ActionBarAction;
  isHauntTargetCancelButton: boolean;
  isHauntTargetingMode: boolean;
  isInventoryUseConfirmation: boolean;
  isRecommended: boolean;
  isRoomEndTurnEffectAction: boolean;
}) {
  if (isInventoryUseConfirmation) {
    return "min-w-[132px] gap-2 px-5 text-[14px] shadow-[0_10px_22px_rgba(0,0,0,0.34)]";
  }

  return `inline-flex min-h-[42px] min-w-[92px] items-center justify-center gap-1.5 rounded-[7px] border px-4 py-2 text-[13px] font-semibold tracking-[0.04em] transition ${
    isHauntTargetCancelButton && isHauntTargetingMode
      ? "border-[rgba(211,179,109,0.42)] bg-[rgba(14,18,16,0.90)] text-[#ead8a8] hover:border-[#eecc7e] hover:text-[#fff6d2]"
      : action.disabled
        ? "cursor-not-allowed border-[rgba(123,106,74,0.20)] bg-[rgba(12,15,13,0.58)] text-[#6a6255] opacity-65"
        : isRoomEndTurnEffectAction
          ? "border-[rgba(245,158,11,0.62)] bg-[rgba(48,26,12,0.90)] text-[#ffd59a] shadow-[0_8px_18px_rgba(0,0,0,0.32)] hover:border-[#fbbf24] hover:text-[#ffe6b8]"
          : isRecommended
            ? "border-[rgba(214,181,109,0.68)] bg-[rgba(36,30,18,0.92)] text-[#fff1b8] shadow-[0_10px_22px_rgba(0,0,0,0.36)] hover:border-[#f0d28a] hover:bg-[rgba(48,40,22,0.95)]"
            : "border-[rgba(214,191,129,0.28)] bg-[rgba(12,16,14,0.88)] text-[#ead8a8] shadow-[0_8px_18px_rgba(0,0,0,0.30)] hover:border-[rgba(238,204,126,0.58)] hover:bg-[rgba(20,24,18,0.94)] hover:text-[#fff1bd]"
  }`;
}

function resolveBetrayalActionButtonStyle({
  isInventoryUseConfirmation,
}: {
  action: ActionBarAction;
  isHauntTargetCancelButton: boolean;
  isHauntTargetingMode: boolean;
  isInventoryUseConfirmation: boolean;
  isRecommended: boolean;
  isRoomEndTurnEffectAction: boolean;
}): React.CSSProperties | undefined {
  if (isInventoryUseConfirmation) {
    return undefined;
  }

  return undefined;
}

export function BetrayalActionDockSurface({
  actions,
  phase,
  recommendedAction,
  interactionMode,
  hauntActionKind,
  hauntTargetingActionKind,
  hasActiveHauntTargetGuide,
  hasSelectedInventoryCard,
  hasRoomEndTurnEffect,
  isBloodFromStoneSetupPlacementMode,
  isDustSicknessExchangeMode,
  isHauntTargetingMode,
  hideTradeAction,
  actionCueText,
  actionHandlers,
}: BetrayalActionDockSurfaceProps) {
  return (
    <>
      {actions.map((action) => {
        if (action.id === "trade" && hideTradeAction) {
          return null;
        }

        const Icon = ACTION_ICON_BY_ID[action.id] ?? Compass;
        const {
          hauntPrimaryActionKind,
          hauntPrimaryActionMode,
          isHauntPrimaryButton,
          isHauntTargetCancelButton,
          isInventoryUseConfirmation,
          isRecommended,
          isRoomEndTurnEffectAction,
        } = resolveBetrayalActionButtonState({
          action,
          phase,
          recommendedAction,
          interactionMode,
          hauntActionKind,
          hauntTargetingActionKind,
          hasActiveHauntTargetGuide,
          hasSelectedInventoryCard,
          hasRoomEndTurnEffect,
          isBloodFromStoneSetupPlacementMode,
          isDustSicknessExchangeMode,
        });
        const className = resolveDesktopActionButtonClassName({
          action,
          isHauntTargetCancelButton,
          isHauntTargetingMode,
          isInventoryUseConfirmation,
          isRecommended,
          isRoomEndTurnEffectAction,
        });
        const style = resolveBetrayalActionButtonStyle({
          action,
          isHauntTargetCancelButton,
          isHauntTargetingMode,
          isInventoryUseConfirmation,
          isRecommended,
          isRoomEndTurnEffectAction,
        });
        const testId = isHauntTargetCancelButton
          ? "betrayal-haunt-target-cancel"
          : `betrayal-action-${action.id}`;
        const key = action.id;
        const clickHandler = actionHandlers[action.id];
        const title =
          action.disabled && action.description
            ? action.description
            : actionCueText;
        const commonButtonProps = {
          type: "button" as const,
          disabled: action.disabled,
          "data-testid": testId,
          "data-tutorial-id": `betrayal-action-${action.id}`,
          "data-haunt-primary-action-mode": hauntPrimaryActionMode,
          "data-haunt-primary-action-kind": hauntPrimaryActionKind,
          "data-haunt-targeting-status":
            isHauntTargetCancelButton ||
            (isHauntPrimaryButton && hasActiveHauntTargetGuide)
              ? "true"
              : undefined,
          "data-action-disabled-reason":
            action.disabled && action.description
              ? action.description
              : undefined,
          title,
          className,
          style,
        };
        const onClick = (event: React.MouseEvent<HTMLButtonElement>) => {
          event.stopPropagation();
          clickHandler?.();
        };
        const content = (
          <>
            <Icon size={15} strokeWidth={2.2} aria-hidden="true" />
            <span>{action.label}</span>
          </>
        );

        if (isInventoryUseConfirmation) {
          return (
            <BetrayalConfirmButton
              key={key}
              {...commonButtonProps}
              onClick={onClick}
            >
              {content}
            </BetrayalConfirmButton>
          );
        }

        return (
          <button
            key={key}
            onPointerDown={(event) => event.stopPropagation()}
            onPointerUp={(event) => event.stopPropagation()}
            {...commonButtonProps}
            onClick={onClick}
          >
            {content}
          </button>
        );
      })}
    </>
  );
}
