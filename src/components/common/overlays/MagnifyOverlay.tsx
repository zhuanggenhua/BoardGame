import { PlatformIconButton } from '../ui';
import './platform-media-viewer.css';
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Minus, Plus, RotateCcw, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { UI_Z_INDEX } from "../../../core";
import { DEFAULT_MAX_SECONDARY_ZOOM } from "./overlaySecondaryZoomModel";
import { useOverlaySecondaryZoom } from "./useOverlaySecondaryZoom";
import "./magnify-overlay.css";

export const MagnifyOverlay = ({
  isOpen,
  onClose,
  children,
  containerClassName = "",
  overlayClassName = "",
  closeLabel,
  closeButtonClassName = "",
  revealCloseAfterPointerMove = true,
  overlayTestId,
  interactive = true,
  closeOnBackdrop = true,
  zIndex = UI_Z_INDEX.magnify,
  renderInPlace = false,
  enableSecondaryZoom = true,
  maxZoomScale = DEFAULT_MAX_SECONDARY_ZOOM,
}: {
  isOpen: boolean;
  onClose: () => void;
  children: ReactNode;
  containerClassName?: string;
  overlayClassName?: string;
  closeLabel?: string;
  closeButtonClassName?: string;
  revealCloseAfterPointerMove?: boolean;
  overlayTestId?: string;
  interactive?: boolean;
  closeOnBackdrop?: boolean;
  zIndex?: number;
  renderInPlace?: boolean;
  enableSecondaryZoom?: boolean;
  maxZoomScale?: number;
}) => {
  const { t } = useTranslation("common");
  const [pointerMoved, setPointerMoved] = useState(false);
  const backdropPressedRef = useRef(false);
  const overlayRef = useRef<HTMLDivElement>(null);
  const zoomContentRef = useRef<HTMLDivElement>(null);
  const secondaryZoomEnabled = enableSecondaryZoom && interactive;

  const {
    zoomState,
    isZoomed,
    isDragging,
    resetZoom,
    zoomByStep,
    consumeRecentGesture,
    contentHandlers,
  } = useOverlaySecondaryZoom({
    enabled: secondaryZoomEnabled,
    isOpen,
    overlayRef,
    contentRef: zoomContentRef,
    maxScale: maxZoomScale,
  });

  useEffect(() => {
    setPointerMoved(false);
    backdropPressedRef.current = false;
  }, [isOpen]);
  const portalRoot = useMemo(() => {
    if (typeof document === "undefined") return null;
    return document.getElementById("modal-root") ?? document.body;
  }, []);

  const zoomPercent = Math.round(zoomState.scale * 100);

  // 性能优化：始终渲染，只控制可见性（pointer-events 和 opacity）
  // 避免重复挂载/卸载的开销
  // 移除 backdrop-blur 以减少渲染开销
  const overlay = (
    <div
      ref={overlayRef}
      className={`platform-media-overlay fixed inset-0 bg-black/30 flex items-center justify-center p-8 overflow-hidden transition-opacity duration-75 ${overlayClassName}`}
      style={{
        zIndex,
        opacity: isOpen ? 1 : 0,
        pointerEvents: isOpen && interactive ? "auto" : "none",
        visibility: isOpen ? "visible" : "hidden",
        touchAction: isOpen && secondaryZoomEnabled && isZoomed ? "none" : undefined,
      }}
      aria-hidden={!isOpen}
      onPointerDown={(event) => {
        backdropPressedRef.current = event.target === event.currentTarget;
      }}
      onPointerCancel={() => { backdropPressedRef.current = false; }}
      onClick={(event) => {
        if (consumeRecentGesture()) {
          backdropPressedRef.current = false;
          return;
        }
        // 长按打开预览时，手指松开可能把点击派发给刚出现的遮罩。
        const shouldDismiss = event.detail === 0 || backdropPressedRef.current;
        backdropPressedRef.current = false;
        if (closeOnBackdrop && shouldDismiss) onClose();
      }}
      data-interaction-allow
      data-backdrop-dismiss={closeOnBackdrop ? "enabled" : "disabled"}
      data-secondary-zoom-enabled={secondaryZoomEnabled ? "true" : "false"}
      data-secondary-zoom-scale={zoomState.scale.toFixed(2)}
      data-testid={overlayTestId}
    >
      <div className="relative inline-flex max-h-full max-w-full" onClick={(e) => e.stopPropagation()}>
        <div
          className={`relative rounded-[1vw] ${isZoomed ? "overflow-visible" : "overflow-hidden"} group/modal ${containerClassName}`}
          data-close-pointer-ready={!revealCloseAfterPointerMove || pointerMoved ? "true" : "false"}
          data-secondary-zoomed={isZoomed ? "true" : "false"}
          onPointerMove={(event) => {
            if (revealCloseAfterPointerMove && ((event.movementX || 0) !== 0 || (event.movementY || 0) !== 0)) setPointerMoved(true);
          }}
        >
          <div
            ref={zoomContentRef}
            className={`magnify-overlay-zoom-stage ${isZoomed ? (isDragging ? "cursor-grabbing select-none" : "cursor-grab select-none") : ""}`}
            data-testid={overlayTestId ? `${overlayTestId}-zoom-stage` : undefined}
            data-secondary-zoom-scale={zoomState.scale.toFixed(2)}
            style={
              isZoomed
                ? {
                    transform: `translate3d(${zoomState.x}px, ${zoomState.y}px, 0) scale(${zoomState.scale})`,
                    transformOrigin: "center center",
                    willChange: "transform",
                    touchAction: "none",
                  }
                : undefined
            }
            onDragStart={(event) => {
              if (secondaryZoomEnabled && isZoomed) event.preventDefault();
            }}
            {...(secondaryZoomEnabled ? contentHandlers : {})}
          >
            {children}
          </div>
          {isOpen && (
            <PlatformIconButton
              type="button"
              data-magnify-interactive={interactive ? "true" : "false"}
              data-secondary-zoom-ignore="true"
              data-testid={overlayTestId ? `${overlayTestId}-close` : undefined}
              className={`magnify-overlay-close absolute right-3 top-3 z-10 grid h-11 w-11 place-items-center rounded-full border border-white/70 bg-black/55 text-white/90 shadow-lg backdrop-blur-sm transition-colors hover:bg-black/80 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${closeButtonClassName}`}
              onClick={onClose}
              aria-label={closeLabel ?? t("close")}
              title={closeLabel ?? t("close")}
            >
              <X aria-hidden="true" className="h-5 w-5" strokeWidth={2.5} />
            </PlatformIconButton>
          )}
        </div>
      </div>
      {isOpen && secondaryZoomEnabled && isZoomed && (
        <div
          className="magnify-overlay-zoom-controls fixed bottom-4 left-1/2 z-30 flex -translate-x-1/2 items-center gap-1 rounded-full border border-white/25 bg-black/75 px-2 py-1 text-xs font-medium text-white shadow-xl backdrop-blur-sm"
          data-secondary-zoom-ignore="true"
          data-testid={overlayTestId ? `${overlayTestId}-zoom-controls` : undefined}
          onClick={(event) => event.stopPropagation()}
        >
          <button
            type="button"
            className="grid h-8 w-8 place-items-center rounded-full text-white/90 transition-colors hover:bg-white/15 hover:text-white"
            onClick={() => zoomByStep("out")}
            aria-label={t("zoomOut", { defaultValue: "缩小" })}
            title={t("zoomOut", { defaultValue: "缩小" })}
          >
            <Minus aria-hidden="true" className="h-4 w-4" />
          </button>
          <button
            type="button"
            className="flex h-8 items-center gap-1.5 rounded-full px-2.5 text-white/95 transition-colors hover:bg-white/15 hover:text-white"
            onClick={resetZoom}
            data-testid={overlayTestId ? `${overlayTestId}-zoom-reset` : undefined}
            aria-label={t("resetZoom", { defaultValue: "重置缩放" })}
            title={t("resetZoom", { defaultValue: "重置缩放" })}
          >
            <span className="tabular-nums">{zoomPercent}%</span>
            <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            className="grid h-8 w-8 place-items-center rounded-full text-white/90 transition-colors hover:bg-white/15 hover:text-white"
            onClick={() => zoomByStep("in")}
            aria-label={t("zoomIn", { defaultValue: "放大" })}
            title={t("zoomIn", { defaultValue: "放大" })}
          >
            <Plus aria-hidden="true" className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );

  // 游戏画布内的阅读/放大层必须留在当前 transform 树中，才能与 PC 构图同步缩放。
  if (renderInPlace || !portalRoot) {
    return overlay;
  }
  return createPortal(overlay, portalRoot);
};
