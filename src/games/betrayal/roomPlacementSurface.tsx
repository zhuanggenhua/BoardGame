import { roomEffectLines } from "./roomPresentation";
import React from "react";
import { RotateCcw, RotateCw, Search } from "lucide-react";
import { useTranslation } from "react-i18next";

import type {
  BetrayalRoomEdge,
  BetrayalRoomPlacementPreview,
  BetrayalRoomTileAdjustmentOption,
} from "./game";
import { BetrayalConfirmButton } from "./confirmButtonSurface";
import {
  ROOM_ORIENTATION_DEGREES,
  resolveOppositeRoomEdge,
  roomTileAdjustmentSelectionsMatch,
  type RoomOrientationTurns,
} from "./roomMapModel";

type RoomPlacementOrientationOption =
  BetrayalRoomPlacementPreview["orientationOptions"][number];

export function BetrayalRoomPlacementFailureBanner({
  text,
}: {
  text: string;
}) {
  return (
    <div
      data-testid="betrayal-room-placement-failure"
      className="pointer-events-auto absolute inset-x-0 top-4 z-[70] mx-auto flex min-h-[48px] w-fit max-w-[min(520px,calc(100%-32px))] items-center gap-2 rounded-[10px] border border-[rgba(238,204,126,0.42)] bg-[rgba(10,12,10,0.90)] px-3.5 py-2 text-[#ead7a5] shadow-[0_14px_34px_rgba(0,0,0,0.44),0_0_20px_rgba(238,204,126,0.16)] backdrop-blur-md"
      aria-live="polite"
    >
      <Search size={15} className="shrink-0 text-[#f5d98d]" />
      <div className="min-w-0 text-[13px] font-bold leading-snug text-[#f2dfaa]">
        {text}
      </div>
    </div>
  );
}

export interface BetrayalRoomPlacementSurfaceProps {
  preview: BetrayalRoomPlacementPreview;
  selectedOrientationOption: RoomPlacementOrientationOption;
  selectedOrientationTurns: RoomOrientationTurns;
  adjustmentText: string | null;
  tileAdjustmentOptions: readonly BetrayalRoomTileAdjustmentOption[];
  selectedTileAdjustmentOption: BetrayalRoomTileAdjustmentOption | null;
  locale: string;
  onRotate: (direction: 1 | -1) => void;
  onCancel: () => void;
  onConfirm: () => void;
  onSelectTileAdjustment: (option: BetrayalRoomTileAdjustmentOption) => void;
}

function resolveRoomEdgeLabel(
  edge: BetrayalRoomEdge,
  t: ReturnType<typeof useTranslation>["t"],
): string {
  return t(`board.rooms.edges.${edge}`);
}

export function BetrayalRoomPlacementSurface({
  preview,
  selectedOrientationOption,
  selectedOrientationTurns,
  adjustmentText,
  tileAdjustmentOptions,
  selectedTileAdjustmentOption,
  locale,
  onRotate,
  onCancel,
  onConfirm,
  onSelectTileAdjustment,
}: BetrayalRoomPlacementSurfaceProps) {
  const { t } = useTranslation("game-betrayal");
  const connectingEdge = resolveOppositeRoomEdge(preview.entryEdge);
  const exits = selectedOrientationOption.doorways.filter(door => door.edge !== connectingEdge);
  const orientationDegrees = ROOM_ORIENTATION_DEGREES[selectedOrientationTurns];
  const buriedRoomNames = preview.buriedRoomNames ?? [];
  const buriedRoomSeparator = locale.startsWith("zh") ? "、" : ", ";
  const requiresRoomTileAdjustment = preview.requiresTileAdjustment;
  const canRotate = preview.orientationOptions.length >= 2;

  React.useEffect(() => {
    if (!canRotate) return;
    function rotate(event: KeyboardEvent) {
      if (event.defaultPrevented || event.repeat || event.ctrlKey || event.altKey || event.metaKey ||
          !(event.target instanceof HTMLElement) || event.target.closest('input, textarea, select, [contenteditable], [role="dialog"]') ||
          document.querySelector('[aria-modal="true"]')) return;
      if (event.code !== "KeyQ" && event.code !== "KeyE") return;
      event.preventDefault();
      onRotate(event.code === "KeyQ" ? -1 : 1);
    }
    document.addEventListener("keydown", rotate);
    return () => document.removeEventListener("keydown", rotate);
  }, [canRotate, onRotate]);

  return (
    <div
      data-testid="betrayal-room-placement-panel"
      data-room-placement-slot={preview.slotId}
      data-room-orientation-turns={selectedOrientationTurns}
      data-room-entry-edge={connectingEdge}
      className="pointer-events-auto absolute inset-x-0 bottom-[92px] z-[70] mx-auto flex w-fit max-w-[min(780px,calc(100%-32px))] flex-col items-center gap-2 text-[#ead7a5]"
      onPointerDown={(event) => event.stopPropagation()}
      onPointerUp={(event) => event.stopPropagation()}
      aria-live="polite"
    >
      <div
        data-testid="betrayal-room-placement-entry-label"
        className="pointer-events-none flex flex-wrap items-center justify-center gap-2 rounded-full border border-[rgba(238,204,126,0.28)] bg-[rgba(10,12,10,0.78)] px-3.5 py-1 text-[13px] font-bold text-[#f2dfaa] shadow-[0_6px_18px_rgba(0,0,0,0.36)] backdrop-blur-sm"
      >
        <span className="text-[#fff1b8]">{preview.room.name}</span>
        {preview.deckKind && <span>· {preview.deckKind === 'event' ? t('board.discovery.eventCard') : preview.deckKind === 'item' ? t('board.discovery.itemCard') : t('board.discovery.omenCard')}</span>}
        {roomEffectLines(preview.room, t).map(line => (
          <span key={line} className="text-[#cae6bb]">{line}</span>
        ))}
        <span className="text-[#9f8d68]" aria-hidden="true">·</span>
        <span>
          {t("board.rooms.entryDoor")}: {resolveRoomEdgeLabel(connectingEdge, t)}
        </span>
        <span className="text-[#9f8d68]" aria-hidden="true">·</span>
        <span data-testid="betrayal-room-exits" className="text-[#79f6d0]">
          {t("board.rooms.exitDoors")} · {exits.map(door => resolveRoomEdgeLabel(door.edge, t)).join(buriedRoomSeparator) || "—"}
        </span>
        <span className="sr-only">
          {t("board.rooms.orientation", {
            degrees: orientationDegrees,
          })}
        </span>
      </div>
      {buriedRoomNames.length > 0 ? (
        <div
          data-testid="betrayal-room-placement-buried-rooms"
          className="rounded-[6px] border border-[rgba(177,128,76,0.42)] bg-[rgba(48,29,15,0.86)] px-3 py-1.5 text-[12px] font-bold leading-snug text-[#f2c88d] shadow-[0_8px_20px_rgba(0,0,0,0.34)]"
        >
          {t("board.rooms.buriedRooms", {
            rooms: buriedRoomNames.join(buriedRoomSeparator),
          })}
        </div>
      ) : null}
      {adjustmentText ? (
        <div
          data-testid="betrayal-room-placement-adjustment-required"
          className="rounded-[6px] border border-[rgba(238,204,126,0.42)] bg-[rgba(46,38,18,0.88)] px-3 py-1.5 text-[12px] font-bold leading-snug text-[#f2dfaa] shadow-[0_8px_20px_rgba(0,0,0,0.34)]"
        >
          {adjustmentText}
        </div>
      ) : null}
      {requiresRoomTileAdjustment ? (
        <div
          data-testid="betrayal-room-tile-adjustment-options"
          className="w-full max-w-[460px] rounded-[8px] border border-[rgba(238,204,126,0.34)] bg-[rgba(12,14,11,0.88)] p-2.5 shadow-[0_12px_28px_rgba(0,0,0,0.42)] backdrop-blur-md"
        >
          <div className="text-[12px] font-black tracking-[0.06em] text-[#cdb16f]">
            {t("board.rooms.adjustmentOptionsTitle")}
          </div>
          {tileAdjustmentOptions.length > 0 ? (
            <div className="mt-1.5 grid gap-1.5">
              {tileAdjustmentOptions.map((option) => {
                const isSelected = selectedTileAdjustmentOption
                  ? roomTileAdjustmentSelectionsMatch(
                      option,
                      selectedTileAdjustmentOption,
                    )
                  : false;
                const entryEdgeLabel = resolveRoomEdgeLabel(
                  option.entryEdge,
                  t,
                );
                return (
                  <button
                    key={`${option.roomId}-${option.x}-${option.y}-${option.entryRoomId}-${option.entryEdge}-${option.orientationTurns}`}
                    type="button"
                    data-testid="betrayal-room-tile-adjustment-option"
                    data-room-id={option.roomId}
                    data-entry-room-id={option.entryRoomId}
                    data-selected={isSelected ? "true" : "false"}
                    aria-pressed={isSelected}
                    onClick={() => onSelectTileAdjustment(option)}
                    className={`min-h-[42px] rounded-[6px] border px-2.5 py-1.5 text-left transition ${
                      isSelected
                        ? "border-[#f4cf77] bg-[rgba(244,207,119,0.24)] text-[#fff1b8] shadow-[0_0_14px_rgba(244,207,119,0.24)]"
                        : "border-[rgba(238,204,126,0.24)] bg-[rgba(255,255,255,0.045)] text-[#ead7a5] hover:border-[rgba(238,204,126,0.42)] hover:bg-[rgba(238,204,126,0.10)]"
                    }`}
                  >
                    <span className="block text-[12px] font-black leading-tight">
                      {t("board.rooms.adjustmentOption", {
                        room: option.roomName,
                        entryRoom: option.entryRoomName,
                        edge: entryEdgeLabel,
                      })}
                    </span>
                    <span className="mt-0.5 flex items-center justify-between gap-2 text-[11px] font-bold text-[#bda773]">
                      <span>
                        {t("board.rooms.adjustmentOpenDoorways", {
                          count: option.openDoorwayCount,
                        })}
                      </span>
                      {isSelected ? (
                        <span className="text-[#f4cf77]">
                          {t("board.rooms.adjustmentSelected")}
                        </span>
                      ) : null}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div
              data-testid="betrayal-room-tile-adjustment-no-options"
              className="mt-1.5 rounded-[6px] border border-[rgba(238,204,126,0.18)] bg-[rgba(0,0,0,0.18)] px-2.5 py-1.5 text-[12px] font-bold text-[#bda773]"
            >
              {t("board.rooms.adjustmentNoOptions")}
            </div>
          )}
        </div>
      ) : null}
      <div className="flex flex-wrap items-center justify-center gap-2.5">
        <button
          type="button"
          data-testid="betrayal-room-placement-rotate-left"
          onClick={() => onRotate(-1)}
          disabled={!canRotate}
          className="grid h-[46px] w-[46px] place-items-center rounded-[7px] border border-[rgba(238,204,126,0.38)] bg-[rgba(12,14,11,0.82)] text-[#f5d98d] shadow-[0_8px_18px_rgba(0,0,0,0.34)] transition hover:bg-[rgba(238,204,126,0.18)] disabled:opacity-45"
          aria-label={t("board.rooms.rotateLeft")}
          aria-keyshortcuts="Q" title={t("board.rooms.rotateLeft") + " (Q)"}
        >
          <RotateCcw size={18} aria-hidden="true" />
        </button>
        <button
          type="button"
          data-testid="betrayal-room-placement-cancel"
          onClick={onCancel}
          className="min-h-[46px] rounded-[7px] border border-[rgba(238,204,126,0.32)] bg-[rgba(12,14,11,0.82)] px-4 text-[14px] font-bold text-[#e5d29f] shadow-[0_8px_18px_rgba(0,0,0,0.34)] transition hover:bg-[rgba(255,255,255,0.10)]"
        >
          {t("board.rooms.cancelPlacement")}
        </button>
        <BetrayalConfirmButton
          type="button"
          data-testid="betrayal-room-placement-confirm"
          data-tutorial-id="betrayal-room-placement-confirm"
          onClick={onConfirm}
          disabled={requiresRoomTileAdjustment && !selectedTileAdjustmentOption}
          title={
            requiresRoomTileAdjustment && !selectedTileAdjustmentOption
              ? adjustmentText ?? undefined
              : undefined
          }
          className="px-6 shadow-[0_10px_22px_rgba(0,0,0,0.38)] disabled:shadow-none"
        >
          {t("board.rooms.confirmPlacement")}
        </BetrayalConfirmButton>
        <button
          type="button"
          data-testid="betrayal-room-placement-rotate-right"
          data-tutorial-id="betrayal-room-placement-rotate-right"
          onClick={() => onRotate(1)}
          disabled={!canRotate}
          className="grid h-[46px] w-[46px] place-items-center rounded-[7px] border border-[rgba(238,204,126,0.38)] bg-[rgba(12,14,11,0.82)] text-[#f5d98d] shadow-[0_8px_18px_rgba(0,0,0,0.34)] transition hover:bg-[rgba(238,204,126,0.18)] disabled:opacity-45"
          aria-label={t("board.rooms.rotateRight")}
          aria-keyshortcuts="E" title={t("board.rooms.rotateRight") + " (E)"}
        >
          <RotateCw size={18} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
