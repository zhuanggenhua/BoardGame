import React, { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useTutorial } from "../../contexts/TutorialContext";
import { playSound } from "../../lib/audio/useGameAudio";
import { AudioManager } from "../../lib/audio/AudioManager";
import { HudPortal, UI_Z_INDEX } from "../../core";
import { MOBILE_MAX_VIEWPORT_WIDTH } from "../../shared/mobileSupport";
import { useRuntimeViewport } from "../../hooks/ui/useRuntimeViewport";
import { OptimizedImage } from "../common/media/OptimizedImage";
import type { TutorialStepSnapshot } from "../../engine/types";
import { isHiddenTutorialAutomationStep } from "../../engine/tutorialStepAutomation";

const TUTORIAL_NEXT_SOUND_KEY =
  "ui.general.khron_studio_rpg_interface_essentials_inventory_dialog_ucs_system_192khz.buttons.tab_switching_button.uiclick_tab_switching_button_01_krst_none";

const clampNumber = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

const getRectIntersectionArea = (
  a: { left: number; top: number; right: number; bottom: number },
  b: { left: number; top: number; right: number; bottom: number },
) => {
  const overlapWidth = Math.max(
    0,
    Math.min(a.right, b.right) - Math.max(a.left, b.left),
  );
  const overlapHeight = Math.max(
    0,
    Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top),
  );
  return overlapWidth * overlapHeight;
};

const getPlacementAxisClearance = (
  placement: "top" | "bottom" | "left" | "right",
  candidateBounds: { left: number; top: number; right: number; bottom: number },
  targetBounds: { left: number; top: number; right: number; bottom: number },
) => {
  switch (placement) {
    case "top":
      return targetBounds.top - candidateBounds.bottom;
    case "bottom":
      return candidateBounds.top - targetBounds.bottom;
    case "left":
      return targetBounds.left - candidateBounds.right;
    case "right":
      return candidateBounds.left - targetBounds.right;
    default:
      return 0;
  }
};

type TutorialTooltipStyles = {
  style: React.CSSProperties;
  arrowClass: string;
  placement: string;
  anchorArrowPoints?: string;
};

const unscaleBounds = (rect: {left:number;right:number;top:number;bottom:number}, scale:number) => ({
  left: rect.left / scale, top: rect.top / scale, right: rect.right / scale, bottom: rect.bottom / scale,
});

const getAnchorArrowPoints = (
  tooltip: { left: number; top: number; right: number; bottom: number },
  target: { left: number; top: number; right: number; bottom: number },
): string | undefined => {
  const startX = clampNumber((target.left + target.right) / 2, tooltip.left, tooltip.right);
  const startY = clampNumber((target.top + target.bottom) / 2, tooltip.top, tooltip.bottom);
  const targetX = clampNumber(startX, target.left, target.right);
  const targetY = clampNumber(startY, target.top, target.bottom);
  const distance = Math.hypot(targetX - startX, targetY - startY);
  if (distance <= 3) return undefined;
  const directionX = (targetX - startX) / distance;
  const directionY = (targetY - startY) / distance;
  const baseX = startX - directionX * 2 - tooltip.left;
  const baseY = startY - directionY * 2 - tooltip.top;
  const length = Math.min(18, distance - 3);
  const tipX = startX + directionX * length - tooltip.left;
  const tipY = startY + directionY * length - tooltip.top;
  return `${baseX - directionY * 6},${baseY + directionX * 6} ${baseX + directionY * 6},${baseY - directionX * 6} ${tipX},${tipY}`;
};

const areStyleObjectsEqual = (
  left: React.CSSProperties,
  right: React.CSSProperties,
) => {
  const leftKeys = Object.keys(left) as Array<keyof React.CSSProperties>;
  const rightKeys = Object.keys(right) as Array<keyof React.CSSProperties>;
  if (leftKeys.length !== rightKeys.length) return false;
  return leftKeys.every((key) => left[key] === right[key]);
};

const areTooltipStylesEqual = (
  left: TutorialTooltipStyles,
  right: TutorialTooltipStyles,
) =>
  left.arrowClass === right.arrowClass &&
  left.placement === right.placement &&
  left.anchorArrowPoints === right.anchorArrowPoints &&
  areStyleObjectsEqual(left.style, right.style);

const getCompactTutorialPanelMetrics = (
  viewportWidth: number,
  viewportHeight: number,
  safeArea: { top: number; right: number; bottom: number; left: number },
) => {
  const edgeInset = 8;
  const safeWidth = Math.max(
    220,
    viewportWidth - safeArea.left - safeArea.right - edgeInset * 2,
  );
  const safeHeight = Math.max(
    160,
    viewportHeight - safeArea.top - safeArea.bottom - edgeInset * 2,
  );
  const panelScale = clampNumber(viewportHeight / 440, 0.82, 0.94);
  const visualWidth = clampNumber(Math.round(viewportWidth * 0.36), 260, 300);
  const visualMaxHeight = clampNumber(
    Math.round(viewportHeight * 0.62),
    210,
    safeHeight - 8,
  );
  const panelWidth = Math.min(
    Math.round(visualWidth / panelScale),
    Math.floor(safeWidth / panelScale),
  );
  const panelMaxHeight = Math.min(
    Math.round(visualMaxHeight / panelScale),
    Math.floor(safeHeight / panelScale),
  );

  return {
    edgeInset,
    panelScale,
    panelWidth,
    panelMaxHeight,
  };
};

/** Check if an element is inside an overflow:hidden ancestor (before the viewport root). */
function hasOverflowHiddenAncestor(el: Element): boolean {
  let parent = el.parentElement;
  while (parent && parent !== document.documentElement) {
    const overflow = getComputedStyle(parent).overflow;
    if (overflow === "hidden") return true;
    parent = parent.parentElement;
  }
  return false;
}

const escapeTutorialTargetSelector = (value: string): string => {
  if (typeof CSS !== "undefined" && typeof CSS.escape === "function") {
    return CSS.escape(value);
  }
  return value.replace(/["\\]/g, "\\$&");
};

function getTutorialElementRect(element: Element): DOMRect {
  const bounds = element.getAttribute('data-tutorial-screen-bounds');
  if (bounds) {
    const [left, top, right, bottom] = bounds.split(',').map(Number);
    if ([left, top, right, bottom].every(Number.isFinite) && right > left && bottom > top) {
      return new DOMRect(left, top, right - left, bottom - top);
    }
  }
  return element.getBoundingClientRect();
}

const hasPreviousVisibleTutorialStep = (
  steps: TutorialStepSnapshot[],
  currentIndex: number,
) => {
  for (let index = currentIndex - 1; index >= 0; index -= 1) {
    const step = steps[index];
    if (step && !isHiddenTutorialAutomationStep(step)) {
      return true;
    }
  }
  return false;
};

export const TutorialOverlay: React.FC = () => {
  const { isActive, currentStep, nextStep, previousStep, isLastStep, tutorial } = useTutorial();
  const stepNamespaces = [
    currentStep?.content,
    currentStep?.visual?.alt,
    currentStep?.visual?.caption,
  ]
    .filter((value): value is string => Boolean(value?.includes(":")))
    .map((value) => value.split(":")[0]);
  const namespaces = Array.from(new Set(["tutorial", ...stepNamespaces]));
  const { t } = useTranslation(namespaces);
  const [targetRect, setTargetRect] = useState<DOMRect | null>(null);
  const [visualStatus, setVisualStatus] = useState<{ src: string; status: 'loaded' | 'error' } | null>(null);
  const lastStepIdRef = useRef<string | null>(null);
  const hasAutoScrolledRef = useRef(false);
  const [positionedStepId, setPositionedStepId] = useState<string | null>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const viewport = useRuntimeViewport();

  const [tooltipStyles, setTooltipStyles] = useState<TutorialTooltipStyles>({
    style: {},
    arrowClass: "",
    placement: "hidden",
  });
  // 浮层通过 portal 渲染，地图需要在位置提交后重新排布地名。
  useEffect(() => {
    const notify = () => window.dispatchEvent(new Event('tutorial-overlay-layout'));
    notify();
    return () => { notify(); };
  }, [tooltipStyles, positionedStepId, currentStep?.id, isActive]);
  const isMobileViewport =
    viewport.width > 0 && viewport.width <= MOBILE_MAX_VIEWPORT_WIDTH;
  const isCompactTutorialLayout =
    isMobileViewport && viewport.width > viewport.height;
  const visibleTargetRect =
    positionedStepId === currentStep?.id ? targetRect : null;
  const isBottomConfirmStep =
    currentStep?.position === "center" &&
    currentStep.infoStep &&
    Boolean(currentStep.highlightTarget);
  const hasStepVisual = Boolean(currentStep?.visual);
  const rootViewportWidth =
    viewport.width > 0
      ? viewport.width
      : typeof document !== "undefined"
        ? document.documentElement.clientWidth
        : 0;
  const rootViewportHeight =
    viewport.height > 0
      ? viewport.height
      : typeof document !== "undefined"
        ? document.documentElement.clientHeight
        : 0;

  useEffect(() => {
    if (!isActive) return;
    AudioManager.preloadKeys([TUTORIAL_NEXT_SOUND_KEY]);
  }, [isActive]);

  // 统一布局 effect：找元素 + 算位置在同一个回调里完成，不会有过期数据
  useEffect(() => {
    if (!isActive || !currentStep) return;

    const stepId = currentStep.id;
    const highlightTarget = currentStep.highlightTarget;
    const position = currentStep.position;
    const viewportWidth = rootViewportWidth;
    const viewportHeight = rootViewportHeight;
    const safeArea = viewport.safeArea;

    if (lastStepIdRef.current !== stepId) {
      lastStepIdRef.current = stepId;
      hasAutoScrolledRef.current = false;
      // 新步骤先解除旧步骤留下的高度上限，再按当前正文重新测量。
      // 否则长说明会继承上一张气泡的 max-height，测量结果也会被永久截短。
      if (tooltipRef.current) {
        tooltipRef.current.style.maxHeight = "none";
      }
    }

    let targetResizeObserver: ResizeObserver | null = null;
    let tooltipResizeObserver: ResizeObserver | null = null;
    let rafId: number | null = null;
    const canObserveResize = typeof ResizeObserver !== "undefined";

    const commitTooltipLayout = (nextStyles: TutorialTooltipStyles) => {
      setTooltipStyles((prev) =>
        areTooltipStylesEqual(prev, nextStyles) ? prev : nextStyles,
      );
      setPositionedStepId((prev) => (prev === stepId ? prev : stepId));
    };

    // 轮询仍读取真实几何；输入未变时复用同一 effect 的定位结果。
    // 步骤/视口等闭包依赖变化会重建此缓存，不能跨步骤复用。
    let previousLayoutGeometry: string | undefined;

    /** 从 DOMRect 直接算出提示框位置，和 targetRect 一起原子更新 */
    const applyLayout = (highlightRect: DOMRect | null, rect: DOMRect | null = highlightRect) => {
      const protectedGap = 8;
      const measured = tooltipRef.current?.getBoundingClientRect();
      const measuredContent = tooltipRef.current?.querySelector<HTMLElement>('[data-testid="tutorial-overlay-content"]');
      const hiddenContentHeight = measuredContent ? Math.max(0, measuredContent.scrollHeight - measuredContent.clientHeight) : 0;
      const protectedRegionRects = [
        ...(currentStep.avoidOverlapSelectors ?? []),
        ...(isCompactTutorialLayout
          ? currentStep.compactAvoidOverlapSelectors ?? []
          : []),
      ].flatMap((selector) =>
        Array.from(document.querySelectorAll(selector), getTutorialElementRect),
      );
      const geometry = JSON.stringify({
        highlight: highlightRect && [highlightRect.left, highlightRect.top, highlightRect.right, highlightRect.bottom, highlightRect.width, highlightRect.height],
        target: rect && [rect.left, rect.top, rect.right, rect.bottom, rect.width, rect.height],
        tooltip: measured && [measured.width, measured.height],
        hiddenContentHeight,
        protected: protectedRegionRects.map(bounds => [bounds.left, bounds.top, bounds.right, bounds.bottom]),
      });
      if (geometry === previousLayoutGeometry) return;
      previousLayoutGeometry = geometry;
      const getProtectedOverlapArea = (bounds: {
        left: number;
        top: number;
        right: number;
        bottom: number;
      }) =>
        protectedRegionRects.reduce(
          (area, protectedBounds) =>
            area +
            getRectIntersectionArea(bounds, {
              left: protectedBounds.left - protectedGap,
              top: protectedBounds.top - protectedGap,
              right: protectedBounds.right + protectedGap,
              bottom: protectedBounds.bottom + protectedGap,
            }),
          0,
        );

      // 1. 高亮/场景焦点与说明的实际阅读锚点分别承担职责。
      setTargetRect((prev) => {
        const rect = highlightRect;
        if (!rect) return null;
        if (
          prev &&
          Math.abs(prev.top - rect.top) < 0.5 &&
          Math.abs(prev.left - rect.left) < 0.5 &&
          Math.abs(prev.width - rect.width) < 0.5 &&
          Math.abs(prev.height - rect.height) < 0.5
        ) {
          return prev;
        }
        return rect;
      });

      // 2. 计算提示框位置
      const isCenterPosition = position === "center";
      const bottomConfirmInset = safeArea.bottom + 60;
      if (isCompactTutorialLayout) {
        const compactPanel = getCompactTutorialPanelMetrics(
          viewportWidth,
          viewportHeight,
          safeArea,
        );
        // 显式宽度限制在触屏布局同样生效，才能把提示放进真实候选之间的空位。
        if (currentStep.compactTooltipWidth) {
          compactPanel.panelWidth = Math.min(
            currentStep.compactTooltipWidth,
            Math.floor((viewportWidth - safeArea.left - safeArea.right - compactPanel.edgeInset * 2) / compactPanel.panelScale),
          );
        } else if (currentStep.tooltipMaxWidth) {
          compactPanel.panelWidth = Math.min(compactPanel.panelWidth, currentStep.tooltipMaxWidth);
        }
        const scaledWidth = compactPanel.panelWidth * compactPanel.panelScale;
        const estimatedHeight = measured && measured.height > 1
          ? Math.min(compactPanel.panelMaxHeight * compactPanel.panelScale, measured.height + hiddenContentHeight * compactPanel.panelScale)
          : compactPanel.panelMaxHeight * compactPanel.panelScale;
        const lateralTop = rect
          ? rect.bottom >= viewportHeight * 0.68
            ? safeArea.top + compactPanel.edgeInset
            : rect.top <= viewportHeight * 0.32
              ? viewportHeight -
                safeArea.bottom -
                compactPanel.edgeInset -
                estimatedHeight
              : clampNumber(
                  rect.top + rect.height / 2 - estimatedHeight / 2,
                  safeArea.top + compactPanel.edgeInset,
                  viewportHeight -
                    safeArea.bottom -
                    compactPanel.edgeInset -
                    estimatedHeight,
                )
          : (viewportHeight - estimatedHeight) / 2;
        const preferredPlacement =
          position === "left" ||
          position === "right" ||
          position === "top" ||
          position === "bottom"
            ? position
            : null;
        const compactCandidates = [
          {
            placement: "bottom",
            style: {
              position: "fixed",
              left: "50%",
              bottom: safeArea.bottom + compactPanel.edgeInset,
              transform: `translateX(-50%) scale(${compactPanel.panelScale})`,
              transformOrigin: "bottom center",
              width: compactPanel.panelWidth,
              maxWidth: compactPanel.panelWidth,
              zIndex: UI_Z_INDEX.tutorial,
              maxHeight: compactPanel.panelMaxHeight,
            } satisfies React.CSSProperties,
            bounds: {
              left: (viewportWidth - scaledWidth) / 2,
              top:
                viewportHeight -
                safeArea.bottom -
                compactPanel.edgeInset -
                estimatedHeight,
              right: (viewportWidth + scaledWidth) / 2,
              bottom: viewportHeight - safeArea.bottom - compactPanel.edgeInset,
            },
          },
          {
            placement: "top",
            style: {
              position: "fixed",
              left: "50%",
              top: safeArea.top + compactPanel.edgeInset,
              transform: `translateX(-50%) scale(${compactPanel.panelScale})`,
              transformOrigin: "top center",
              width: compactPanel.panelWidth,
              maxWidth: compactPanel.panelWidth,
              zIndex: UI_Z_INDEX.tutorial,
              maxHeight: compactPanel.panelMaxHeight,
            } satisfies React.CSSProperties,
            bounds: {
              left: (viewportWidth - scaledWidth) / 2,
              top: safeArea.top + compactPanel.edgeInset,
              right: (viewportWidth + scaledWidth) / 2,
              bottom: safeArea.top + compactPanel.edgeInset + estimatedHeight,
            },
          },
          {
            placement: "left",
            style: {
              position: "fixed",
              left: safeArea.left + compactPanel.edgeInset,
              top: lateralTop,
              transform: `scale(${compactPanel.panelScale})`,
              transformOrigin: "left top",
              width: compactPanel.panelWidth,
              maxWidth: compactPanel.panelWidth,
              zIndex: UI_Z_INDEX.tutorial,
              maxHeight: compactPanel.panelMaxHeight,
            } satisfies React.CSSProperties,
            bounds: {
              left: safeArea.left + compactPanel.edgeInset,
              top: lateralTop,
              right: safeArea.left + compactPanel.edgeInset + scaledWidth,
              bottom: lateralTop + estimatedHeight,
            },
          },
          {
            placement: "right",
            style: {
              position: "fixed",
              right: safeArea.right + compactPanel.edgeInset,
              top: lateralTop,
              transform: `scale(${compactPanel.panelScale})`,
              transformOrigin: "right top",
              width: compactPanel.panelWidth,
              maxWidth: compactPanel.panelWidth,
              zIndex: UI_Z_INDEX.tutorial,
              maxHeight: compactPanel.panelMaxHeight,
            } satisfies React.CSSProperties,
            bounds: {
              left:
                viewportWidth -
                safeArea.right -
                compactPanel.edgeInset -
                scaledWidth,
              top: lateralTop,
              right: viewportWidth - safeArea.right - compactPanel.edgeInset,
              bottom: lateralTop + estimatedHeight,
            },
          },
        ];

        const compactTargetBounds = rect
          ? {
              left: rect.left,
              top: rect.top,
              right: rect.right,
              bottom: rect.bottom,
            }
          : null;
        const prefersLateralPlacement = compactTargetBounds
          ? (() => {
              const targetWidth =
                compactTargetBounds.right - compactTargetBounds.left;
              const targetHeight =
                compactTargetBounds.bottom - compactTargetBounds.top;
              const targetCenterX =
                (compactTargetBounds.left + compactTargetBounds.right) / 2;
              const isTopOrBottomBand =
                compactTargetBounds.bottom >= viewportHeight * 0.68 ||
                compactTargetBounds.top <= viewportHeight * 0.32;
              const overlapsViewportCenterLane =
                compactTargetBounds.left <= viewportWidth * 0.58 &&
                compactTargetBounds.right >= viewportWidth * 0.42;
              const isStripLikeTarget =
                targetWidth >= viewportWidth * 0.18 ||
                Math.abs(targetCenterX - viewportWidth / 2) <=
                  viewportWidth * 0.18;

              return (
                isTopOrBottomBand &&
                targetHeight <= viewportHeight * 0.36 &&
                isStripLikeTarget &&
                overlapsViewportCenterLane
              );
            })()
          : false;
        const isAnchoredCompactStep = Boolean((currentStep.tooltipAnchorTarget || currentStep.tooltipArrow === 'anchor') && compactTargetBounds);
        const adjustedCompactCandidates: Array<{
          placement: string;
          style: React.CSSProperties;
          bounds: { left: number; top: number; right: number; bottom: number };
        }> = compactCandidates.flatMap(candidate => {
          const horizontal = candidate.placement === 'top' || candidate.placement === 'bottom';
          const positions = protectedRegionRects.flatMap(bounds => horizontal
            ? [bounds.left - scaledWidth - protectedGap, bounds.right + protectedGap]
            : [bounds.top - estimatedHeight - protectedGap, bounds.bottom + protectedGap]);
          return [candidate, ...positions.map(position => {
            const left = horizontal ? clampNumber(position, safeArea.left + compactPanel.edgeInset, viewportWidth - safeArea.right - compactPanel.edgeInset - scaledWidth) : candidate.bounds.left;
            const top = horizontal ? candidate.bounds.top : clampNumber(position, safeArea.top + compactPanel.edgeInset, viewportHeight - safeArea.bottom - compactPanel.edgeInset - estimatedHeight);
            return { ...candidate,
              style: { ...candidate.style, left, right: undefined, top, bottom: undefined, transform: `scale(${compactPanel.panelScale})`, transformOrigin: 'left top' },
              bounds: { left, top, right: left + scaledWidth, bottom: top + estimatedHeight },
            };
          })];
        });
        if (isAnchoredCompactStep && compactTargetBounds) {
          const anchorGap = 12;
          const anchoredAlignX = clampNumber(
            (compactTargetBounds.left + compactTargetBounds.right - scaledWidth) / 2,
            safeArea.left + compactPanel.edgeInset,
            viewportWidth - safeArea.right - compactPanel.edgeInset - scaledWidth,
          );
          const anchoredAlignY = clampNumber(
            (compactTargetBounds.top + compactTargetBounds.bottom - estimatedHeight) / 2,
            safeArea.top + compactPanel.edgeInset,
            viewportHeight - safeArea.bottom - compactPanel.edgeInset - estimatedHeight,
          );
          const anchoredSpecs: Array<{ placement: 'left' | 'right' | 'top' | 'bottom'; left: number; top: number }> = [
            { placement: 'right', left: compactTargetBounds.right + anchorGap, top: anchoredAlignY },
            { placement: 'left', left: compactTargetBounds.left - scaledWidth - anchorGap, top: anchoredAlignY },
            { placement: 'top', left: anchoredAlignX, top: compactTargetBounds.top - estimatedHeight - anchorGap },
            { placement: 'bottom', left: anchoredAlignX, top: compactTargetBounds.bottom + anchorGap },
          ];
          for (const spec of anchoredSpecs.slice()) {
            if (spec.placement !== 'right' && spec.placement !== 'left') continue;
            for (const obstacle of protectedRegionRects) {
              for (const top of [obstacle.bottom + protectedGap, obstacle.top - estimatedHeight - protectedGap]) {
                if (top < compactTargetBounds.bottom && top + estimatedHeight > compactTargetBounds.top)
                  anchoredSpecs.push({ ...spec, top });
              }
            }
          }
          for (const spec of anchoredSpecs) {
            const left = clampNumber(spec.left, safeArea.left + compactPanel.edgeInset, viewportWidth - safeArea.right - compactPanel.edgeInset - scaledWidth);
            const top = clampNumber(spec.top, safeArea.top + compactPanel.edgeInset, viewportHeight - safeArea.bottom - compactPanel.edgeInset - estimatedHeight);
            adjustedCompactCandidates.push({
              placement: spec.placement,
              style: {
                position: 'fixed',
                left,
                top,
                transform: `scale(${compactPanel.panelScale})`,
                transformOrigin: 'left top',
                width: compactPanel.panelWidth,
                maxWidth: compactPanel.panelWidth,
                zIndex: UI_Z_INDEX.tutorial,
                maxHeight: compactPanel.panelMaxHeight,
              },
              bounds: { left, top, right: left + scaledWidth, bottom: top + estimatedHeight },
            });
          }
        }
        const compactLefts = [...new Set(protectedRegionRects.flatMap(bounds => [bounds.left - scaledWidth - protectedGap, bounds.right + protectedGap]))];
        const compactTops = [...new Set(protectedRegionRects.flatMap(bounds => [bounds.top - estimatedHeight - protectedGap, bounds.bottom + protectedGap]))];
        for (const rawLeft of compactLefts) for (const rawTop of compactTops) {
          const left = clampNumber(rawLeft, safeArea.left + compactPanel.edgeInset, viewportWidth - safeArea.right - compactPanel.edgeInset - scaledWidth);
          const top = clampNumber(rawTop, safeArea.top + compactPanel.edgeInset, viewportHeight - safeArea.bottom - compactPanel.edgeInset - estimatedHeight);
          adjustedCompactCandidates.push({ ...compactCandidates[1],
            style: { ...compactCandidates[1].style, left, top, right: undefined, bottom: undefined, transform: `scale(${compactPanel.panelScale})`, transformOrigin: 'left top' },
            bounds: { left, top, right: left + scaledWidth, bottom: top + estimatedHeight },
          });
        }
        const rankedCompactCandidates = adjustedCompactCandidates
          .map((candidate, index) => {
            const overlap = compactTargetBounds
              ? getRectIntersectionArea(candidate.bounds, compactTargetBounds)
              : 0;
            const lateralPenalty =
              prefersLateralPlacement &&
              (candidate.placement === "top" ||
                candidate.placement === "bottom")
                ? 1
                : 0;
            const axisClearance = compactTargetBounds
              ? getPlacementAxisClearance(
                  candidate.placement as "top" | "bottom" | "left" | "right",
                  candidate.bounds,
                  compactTargetBounds,
                )
              : 0;
            const edgeDistance = compactTargetBounds
              ? Math.hypot(
                  Math.max(0, candidate.bounds.left - compactTargetBounds.right, compactTargetBounds.left - candidate.bounds.right),
                  Math.max(0, candidate.bounds.top - compactTargetBounds.bottom, compactTargetBounds.top - candidate.bounds.bottom),
                )
              : 0;
            const preferencePenalty =
              preferredPlacement && candidate.placement !== preferredPlacement
                ? 1
                : 0;
            const centerDistancePenalty = rect
              ? Math.abs(
                  (candidate.bounds.left + candidate.bounds.right) / 2 -
                    (rect.left + rect.right) / 2,
                )
              : 0;
            const protectedOverlap = getProtectedOverlapArea(candidate.bounds);
            return {
              candidate,
              overlap,
              protectedOverlap,
              lateralPenalty,
              axisClearance,
              edgeDistance,
              preferencePenalty,
              centerDistancePenalty,
              index,
            };
          })
          .sort((a, b) => {
            if (a.protectedOverlap !== b.protectedOverlap)
              return a.protectedOverlap - b.protectedOverlap;
            if (a.overlap !== b.overlap) return a.overlap - b.overlap;
            if (isAnchoredCompactStep) {
              // 同在短箭头范围内时优先遵循设计方向，避免贴障碍的 8px 候选抢走 12px 正常锚点。
              const distance = Math.max(18, a.edgeDistance) - Math.max(18, b.edgeDistance);
              if (distance) return distance;
              if (a.preferencePenalty !== b.preferencePenalty)
                return a.preferencePenalty - b.preferencePenalty;
              if (a.edgeDistance !== b.edgeDistance) return a.edgeDistance - b.edgeDistance;
              if (a.centerDistancePenalty !== b.centerDistancePenalty)
                return a.centerDistancePenalty - b.centerDistancePenalty;
              return a.index - b.index;
            }
            if (a.lateralPenalty !== b.lateralPenalty)
              return a.lateralPenalty - b.lateralPenalty;
            if (a.axisClearance !== b.axisClearance)
              return b.axisClearance - a.axisClearance;
            if (a.preferencePenalty !== b.preferencePenalty)
              return a.preferencePenalty - b.preferencePenalty;
            if (a.centerDistancePenalty !== b.centerDistancePenalty)
              return b.centerDistancePenalty - a.centerDistancePenalty;
            return a.index - b.index;
          });
        const explicitVerticalCandidate =
          !isAnchoredCompactStep && protectedRegionRects.length === 0 &&
          (preferredPlacement === "top" || preferredPlacement === "bottom")
            ? compactCandidates.find(
                (candidate) => candidate.placement === preferredPlacement,
              )
            : undefined;
        const chosenCompactCandidate =
          explicitVerticalCandidate ??
          rankedCompactCandidates[0]?.candidate ??
          compactCandidates[0];
        const compactOffsetY = currentStep.tooltipOffsetY ?? 0;
        const chosenCompactStyle = chosenCompactCandidate.style;
        const offsetCompactStyle = compactOffsetY === 0
          ? chosenCompactStyle
          : typeof chosenCompactStyle.top === 'number'
            ? {
                ...chosenCompactStyle,
                top: clampNumber(
                  chosenCompactStyle.top + compactOffsetY,
                  safeArea.top + compactPanel.edgeInset,
                  viewportHeight - safeArea.bottom - compactPanel.edgeInset - estimatedHeight,
                ),
              }
            : typeof chosenCompactStyle.bottom === 'number'
              ? { ...chosenCompactStyle, bottom: Math.max(0, chosenCompactStyle.bottom - compactOffsetY) }
              : chosenCompactStyle;

        commitTooltipLayout({
          style: offsetCompactStyle,
          arrowClass: "hidden",
          placement: chosenCompactCandidate.placement,
          // 候选框在屏幕坐标中，箭头在缩放前的面板内绘制。
          // 被迫远离锚点时，短箭头会指向中间无关的地图对象。
          anchorArrowPoints: currentStep.tooltipArrow === 'anchor' && compactTargetBounds && rankedCompactCandidates[0]?.edgeDistance <= 26
            ? getAnchorArrowPoints(
                unscaleBounds(chosenCompactCandidate.bounds, compactPanel.panelScale),
                unscaleBounds(compactTargetBounds, compactPanel.panelScale),
              )
            : undefined,
        });
        return;
      }

      if (!rect || isCenterPosition) {
        const targetlessMaxWidth = Math.max(
          240,
          viewportWidth - safeArea.left - safeArea.right - 24,
        );
        const baseTargetlessStyle: React.CSSProperties = {
          position: "fixed",
          zIndex: UI_Z_INDEX.tutorial,
          maxWidth: targetlessMaxWidth,
        };
        const targetlessStyle: React.CSSProperties =
          !rect && currentStep.targetlessPlacement === "center"
            ? {
                ...baseTargetlessStyle,
                top: "50%",
                left: "50%",
                transform: "translate(-50%, -50%)",
              }
            : !rect && position === "top"
            ? {
                ...baseTargetlessStyle,
                top: safeArea.top + 24,
                left: "50%",
                transform: "translateX(-50%)",
              }
            : !rect && position === "left"
              ? {
                  ...baseTargetlessStyle,
                  left: safeArea.left + 24,
                  top: "50%",
                  transform: "translateY(-50%)",
                }
              : !rect && position === "right"
                ? {
                    ...baseTargetlessStyle,
                    right: safeArea.right + 24,
                    top: "50%",
                    transform: "translateY(-50%)",
                  }
                : {
                    ...baseTargetlessStyle,
                    bottom: isBottomConfirmStep
                      ? bottomConfirmInset
                      : safeArea.bottom + 24,
                    left: "50%",
                    transform: "translateX(-50%)",
                  };
        commitTooltipLayout({
          style: targetlessStyle,
          arrowClass: "hidden",
          placement: isCenterPosition ? "center" : (position ?? "floating"),
        });
        return;
      }

      const padding = currentStep.requireAction ? 20 : 12;
      const safeMargin = 8;
      const defaultTooltipWidth = hasStepVisual ? 520 : 384;
      const tooltipWidth = Math.min(
        currentStep.tooltipMaxWidth ?? defaultTooltipWidth,
        viewportWidth - safeArea.left - safeArea.right - safeMargin * 2,
      );
      // 用实际 DOM 尺寸；首次渲染前使用偏保守的高度，避免提示卡短暂压住玩家要点的目标。
      const hasMeasuredTooltip = Boolean(
        measured && measured.width > 1 && measured.height > 1,
      );
      const tooltipHeight = hasMeasuredTooltip
        ? measured!.height + hiddenContentHeight
        : hasStepVisual
          ? 480
          : 220;
      const actualTooltipWidth = currentStep.tooltipMaxWidth
        ? tooltipWidth
        : hasMeasuredTooltip
          ? measured!.width
          : tooltipWidth;

      const spaceRight = viewportWidth - rect.right;
      const spaceLeft = rect.left;
      const spaceBottom = viewportHeight - rect.bottom;

      type TooltipPlacement = "right" | "left" | "bottom" | "top";

      let pos: TooltipPlacement;
      if (position) {
        pos = position;
      } else if (spaceRight > tooltipWidth + 20) {
        pos = "right";
      } else if (spaceLeft > tooltipWidth + 20) {
        pos = "left";
      } else if (spaceBottom > tooltipHeight + 20) {
        pos = "bottom";
      } else {
        pos = "top";
      }

      const arrowBase =
        "bg-white w-4 h-4 absolute rotate-45 border-gray-100 z-0";
      const minTop = safeArea.top + safeMargin;
      const maxTop =
        viewportHeight - tooltipHeight - safeArea.bottom - safeMargin;
      const minLeft = safeArea.left + safeMargin;
      const maxLeft =
        viewportWidth - actualTooltipWidth - safeArea.right - safeMargin;
      const targetBounds = {
        left: rect.left,
        top: rect.top,
        right: rect.right,
        bottom: rect.bottom,
      };
      const buildPlacement = (placement: TooltipPlacement, offset: { left?: number; top?: number } = {}) => {
        const styles: React.CSSProperties = {
          position: "fixed",
          zIndex: UI_Z_INDEX.tutorial,
        };
        if (currentStep.tooltipMaxWidth) {
          styles.width = actualTooltipWidth;
        }
        let arrow = "";
        switch (placement) {
          case "right":
            styles.left = rect.right + padding;
            styles.top = rect.top + rect.height / 2 - tooltipHeight / 2;
            arrow = "-left-[6px] top-[40px] border-b border-l";
            break;
          case "left":
            styles.left = rect.left - actualTooltipWidth - padding;
            styles.top = rect.top + rect.height / 2 - tooltipHeight / 2;
            arrow = "-right-[6px] top-[40px] border-t border-r";
            break;
          case "bottom":
            styles.top = rect.bottom + padding;
            styles.left = rect.left + rect.width / 2 - actualTooltipWidth / 2;
            arrow = "-top-[6px] left-1/2 -translate-x-1/2 border-t border-l";
            break;
          case "top":
            styles.top = rect.top - tooltipHeight - padding;
            styles.left = rect.left + rect.width / 2 - actualTooltipWidth / 2;
            arrow = "-bottom-[6px] left-1/2 -translate-x-1/2 border-b border-r";
            break;
        }
        if (offset.left !== undefined) styles.left = offset.left;
        if (offset.top !== undefined) styles.top = offset.top;
        if (offset.left !== undefined || offset.top !== undefined) arrow = 'hidden';
        // 视口边界约束后再计算真实重叠，避免“先不遮挡、夹紧后遮挡”。
        if (typeof styles.top === "number") {
          styles.top = Math.max(minTop, Math.min(styles.top as number, maxTop));
          if (currentStep.tooltipOffsetY) {
            styles.top = Math.max(
              minTop,
              Math.min(styles.top + currentStep.tooltipOffsetY, maxTop),
            );
          }
        }
        if (typeof styles.left === "number") {
          styles.left = Math.max(
            minLeft,
            Math.min(styles.left as number, maxLeft),
          );
        }
        if (typeof styles.left !== "number" || typeof styles.top !== "number")
          return null;
        if (currentStep.tooltipAnchorTarget && arrow !== "hidden") {
          if (placement === "right" || placement === "left") {
            const top = clampNumber(rect.top + rect.height / 2 - styles.top - 8, 12, tooltipHeight - 28);
            arrow = arrow.replace("top-[40px]", "top-[var(--tutorial-arrow-top)]");
            (styles as Record<string, unknown>)["--tutorial-arrow-top"] = `${top}px`;
          } else {
            const left = clampNumber(rect.left + rect.width / 2 - styles.left, 20, actualTooltipWidth - 20);
            arrow = arrow.replace("left-1/2", "left-[var(--tutorial-arrow-left)]");
            (styles as Record<string, unknown>)["--tutorial-arrow-left"] = `${left}px`;
          }
        }
        const bounds = {
          left: styles.left,
          top: styles.top,
          right: styles.left + actualTooltipWidth,
          bottom: styles.top + tooltipHeight,
        };
        const horizontalGap = Math.max(0, bounds.left - targetBounds.right, targetBounds.left - bounds.right);
        const verticalGap = Math.max(0, bounds.top - targetBounds.bottom, targetBounds.top - bounds.bottom);
        return {
          styles,
          arrow,
          placement,
          bounds,
          overlapArea: getRectIntersectionArea(bounds, targetBounds),
          protectedOverlapArea: getProtectedOverlapArea(bounds),
          // 侧向滑移出了正常贴附间距后，不能只因枚举顺序优先而胜过近处空位。
          detachmentDistance: Math.max(0, Math.hypot(horizontalGap, verticalGap) - padding - protectedGap),
        };
      };

      const placementOrder = [
        pos,
        "right",
        "left",
        "bottom",
        "top",
      ].filter(
        (placement, index, placements) =>
          placements.indexOf(placement) === index,
      ) as TooltipPlacement[];
      const placementCandidates = placementOrder
        .flatMap((placement, index) => {
          // 沿目标同一侧滑动避让散布的保护区，不能把所有保护区合成一堵横跨牌桌的墙。
          const offsets = protectedRegionRects.flatMap<{ left?: number; top?: number }>(bounds =>
            placement === 'top' || placement === 'bottom'
              ? [{ left: bounds.left - actualTooltipWidth - protectedGap }, { left: bounds.right + protectedGap }]
              : [{ top: bounds.top - tooltipHeight - protectedGap }, { top: bounds.bottom + protectedGap }]);
          return [{ candidate: buildPlacement(placement), index },
            ...offsets.map(offset => ({ candidate: buildPlacement(placement, offset), index }))];
        });
      const freeLefts = [...new Set(protectedRegionRects.flatMap(bounds => [bounds.left - actualTooltipWidth - protectedGap, bounds.right + protectedGap]))];
      const freeTops = [...new Set(protectedRegionRects.flatMap(bounds => [bounds.top - tooltipHeight - protectedGap, bounds.bottom + protectedGap]))];
      // 完全避开目标和保护区的相邻候选已是最优；更低优先级的自由组合不可能胜出。
      const hasPerfectAdjacentPlacement = placementCandidates.some(({ candidate }) => candidate?.protectedOverlapArea === 0 && candidate.overlapArea === 0 && candidate.detachmentDistance === 0);
      if (!hasPerfectAdjacentPlacement) {
        for (const left of freeLefts) for (const top of freeTops) placementCandidates.push({ candidate: buildPlacement('top', { left, top }), index: placementOrder.length });
      }
      const selectedPlacement = placementCandidates
        .filter(
          (
            entry,
          ): entry is {
            candidate: NonNullable<ReturnType<typeof buildPlacement>>;
            index: number;
          } => Boolean(entry.candidate),
        )
        .sort(
          (left, right) =>
            left.candidate.protectedOverlapArea -
              right.candidate.protectedOverlapArea ||
            left.candidate.overlapArea - right.candidate.overlapArea ||
            left.candidate.detachmentDistance - right.candidate.detachmentDistance ||
            left.index - right.index,
        )[0]?.candidate;
      const styles = selectedPlacement?.styles ?? {
        position: "fixed",
        zIndex: UI_Z_INDEX.tutorial,
      };
      const isLateralPlacement =
        selectedPlacement?.placement === "left" ||
        selectedPlacement?.placement === "right";
      const minimumLateralHeight = Math.min(
        tooltipHeight,
        viewportHeight - safeArea.top - safeArea.bottom - safeMargin * 2,
      );
      const topValue =
        typeof styles.top === "number"
          ? isLateralPlacement
            ? Math.max(
                minTop,
                Math.min(
                  styles.top,
                  viewportHeight -
                    Math.max(tooltipHeight, minimumLateralHeight) -
                    safeArea.bottom -
                    safeMargin,
                ),
              )
            : styles.top
          : minTop;
      if (isLateralPlacement && typeof styles.top === "number") {
        styles.top = topValue;
      }
      styles.maxHeight =
        viewportHeight - topValue - safeArea.bottom - safeMargin;

      commitTooltipLayout({
        style: styles,
        arrowClass: `${arrowBase} ${selectedPlacement?.arrow ?? ""}`,
        placement: selectedPlacement?.placement ?? pos,
        anchorArrowPoints: currentStep.tooltipArrow === 'anchor' && typeof styles.left === 'number' && typeof styles.top === 'number'
          ? getAnchorArrowPoints({ left: styles.left, top: styles.top, right: styles.left + actualTooltipWidth, bottom: styles.top + tooltipHeight }, targetBounds)
          : undefined,
      });
    };

    const updateLayout = () => {
      if (highlightTarget) {
        const escapedHighlightTarget =
          escapeTutorialTargetSelector(highlightTarget);
        const el =
          document.querySelector(
            `[data-tutorial-id="${escapedHighlightTarget}"]`,
          ) ||
          document.getElementById(highlightTarget) ||
          document.querySelector(`[data-testid="${escapedHighlightTarget}"]`);
        if (el) {
          const rect = getTutorialElementRect(el);
          const anchorId = currentStep.tooltipAnchorTarget;
          const anchor = anchorId ? document.querySelector(`[data-tutorial-id="${escapeTutorialTargetSelector(anchorId)}"], [data-testid="${escapeTutorialTargetSelector(anchorId)}"]`) || document.getElementById(anchorId) : null;
          applyLayout(rect, anchor ? getTutorialElementRect(anchor) : rect);
          if (!hasAutoScrolledRef.current) {
            const tolerance = 50;
            const inView =
              rect.top >= -tolerance &&
              rect.left >= -tolerance &&
              rect.bottom <= viewportHeight + tolerance &&
              rect.right <= viewportWidth + tolerance;
            // Only scrollIntoView if the element is NOT inside an overflow:hidden
            // ancestor. Those containers (e.g. transform-based map panning) manage
            // their own visibility; scrollIntoView would produce an unwanted
            // scrollTop offset that conflicts with CSS transform positioning.
            if (!inView && !hasOverflowHiddenAncestor(el)) {
              el.scrollIntoView({ behavior: "smooth", block: "center" });
            }
            hasAutoScrolledRef.current = true;
          }
          if (canObserveResize && !targetResizeObserver) {
            targetResizeObserver = new ResizeObserver(() => updateLayout());
            targetResizeObserver.observe(el);
          }
        } else {
          applyLayout(null);
        }
      } else {
        applyLayout(null);
      }
    };

    // rAF 轮询（~10fps）：追踪元素位置变化（transform 动画等）
    let lastPollTime = 0;
    const POLL_INTERVAL = 100;
    const poll = () => {
      const now = performance.now();
      if (now - lastPollTime >= POLL_INTERVAL) {
        lastPollTime = now;
        updateLayout();
      }
      rafId = requestAnimationFrame(poll);
    };
    rafId = requestAnimationFrame(poll);
    if (canObserveResize && tooltipRef.current) {
      tooltipResizeObserver = new ResizeObserver(() => updateLayout());
      tooltipResizeObserver.observe(tooltipRef.current);
    }

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      targetResizeObserver?.disconnect();
      tooltipResizeObserver?.disconnect();
    };
  }, [
    currentStep,
    hasStepVisual,
    isActive,
    isBottomConfirmStep,
    isCompactTutorialLayout,
    rootViewportHeight,
    rootViewportWidth,
    viewport.height,
    viewport.safeArea,
    viewport.width,
  ]);

  if (!isActive || !currentStep) {
    return null;
  }

  if (currentStep.hideOverlay) {
    return null;
  }

  const isPureAiStep = isHiddenTutorialAutomationStep(currentStep);

  // 纯自动步骤不显示遮罩层；若当前玩家仍需操作/阅读，浮层必须继续出现。
  if (isPureAiStep) {
    return null;
  }

  const isHighlightTargetMissing = Boolean(
    currentStep.highlightTarget && !visibleTargetRect,
  );

  // 矢量路径用于带孔洞的遮罩
  const viewportWidth = rootViewportWidth;
  const viewportHeight = rootViewportHeight;
  let maskPath = `M0 0 h${viewportWidth} v${viewportHeight} h-${viewportWidth} z`;
  if (visibleTargetRect) {
    // 逆时针矩形用于创建挖空效果（偶奇填充规则）
    const { left, top, right, bottom } = visibleTargetRect;
    const p = 8;
    maskPath += ` M${left - p} ${top - p} v${bottom - top + p * 2} h${right - left + p * 2} v-${bottom - top + p * 2} z`;
  }

  const maskOpacity = currentStep.showMask && visibleTargetRect ? 0.6 : 0;
  const highlightStyle = visibleTargetRect
    ? ({
        top: visibleTargetRect.top,
        left: visibleTargetRect.left,
        width: visibleTargetRect.width,
        height: visibleTargetRect.height,
        boxSizing: "border-box",
        borderRadius: "8px",
        boxShadow:
          "inset 0 0 0 2px rgba(96, 165, 250, 0.95), 0 0 0 1px rgba(255, 255, 255, 0.55), 0 0 12px rgba(59, 130, 246, 0.35)",
      } satisfies React.CSSProperties)
    : undefined;
  const showHighlightFrame = currentStep.highlightFrame !== "none";
  const currentVisual = currentStep.visual;
  const isCompactActionStrip = isCompactTutorialLayout && currentStep.requireAction && currentStep.hideActionHint && Boolean(currentStep.compactTooltipWidth) && !currentVisual;
  const visualAlt = currentVisual ? t(currentVisual.alt) : undefined;
  const visualCaption = currentVisual?.caption
    ? t(currentVisual.caption)
    : undefined;
  const canGoPrevious =
    tutorial.active &&
    hasPreviousVisibleTutorialStep(tutorial.steps ?? [], tutorial.stepIndex);
  const hasPendingAiActions = Boolean(
    currentStep.aiActions?.length || tutorial.aiActions?.length,
  );
  const navigationButtonSizeClass =
    isBottomConfirmStep
      ? "min-h-[56px] min-w-[176px] rounded-lg px-6 py-3 text-[16px] tracking-[0.08em]"
      : isCompactTutorialLayout
        ? "min-h-[48px] min-w-[176px] rounded-lg px-5 py-2 text-[15px] tracking-[0.06em]"
      : "py-2 text-sm tracking-widest";
  const navigationDisabledClass = hasPendingAiActions
    ? "cursor-not-allowed opacity-55"
    : "cursor-pointer";
  const navigationButtonBaseClass = `touch-target-min font-bold uppercase transition-all flex items-center justify-center text-center relative z-10 pointer-events-auto ${navigationButtonSizeClass} ${navigationDisabledClass}`;
  const previousButtonClass = `${navigationButtonBaseClass} shrink-0 border border-[#c9b995] bg-[#fcfbf9] px-3 text-[#5f4a2f] ${hasPendingAiActions ? "" : "hover:bg-[#f3f0e6]"}`;
  const nextButtonClass = `${navigationButtonBaseClass} ${canGoPrevious ? "flex-1" : "w-full"} bg-[#433422] ${hasPendingAiActions ? "" : "hover:bg-[#2b2114]"} text-[#fcfbf9] ${
    isBottomConfirmStep ? "border border-[#f3e8cc]/70 shadow-[0_6px_18px_rgba(0,0,0,0.34)]" : ""
  }`;
  const handlePreviousStep = () => {
    if (hasPendingAiActions) return;
    playSound(TUTORIAL_NEXT_SOUND_KEY);
    previousStep();
  };

  const translatedContent = t(currentStep.content);
  const isLongDesktopCopy = !isBottomConfirmStep && !isCompactTutorialLayout && !hasStepVisual && translatedContent.length > 70;
  const overlay = (
    <div
      className="fixed inset-0 pointer-events-none"
      style={{ zIndex: UI_Z_INDEX.tutorial }}
      data-tutorial-step={currentStep.id ?? "unknown"}
      data-tutorial-highlight-missing={
        isHighlightTargetMissing ? "true" : undefined
      }
    >
      {/* 遮罩层 - 仅在遮罩开关为真且目标存在时阻止点击 */}
      <svg className="absolute inset-0 w-full h-full pointer-events-none transition-opacity duration-300">
        <path
          d={maskPath}
          fill={`rgba(0, 0, 0, ${maskOpacity})`}
          // 当遮罩透明时，允许所有点击穿透
          // 当遮罩可见时，仍需要允许在“孔洞”区域点击
          style={{
            pointerEvents:
              currentStep.showMask && visibleTargetRect ? "auto" : "none",
          }}
          fillRule="evenodd"
        />
      </svg>

      {/* 目标高亮环（苹果风格蓝色光晕）- 目标存在时始终可见 */}
      {visibleTargetRect && showHighlightFrame && (
        <div
          data-testid="tutorial-highlight-ring"
          data-tutorial-highlight-target={currentStep.highlightTarget}
          data-tutorial-highlight-step={currentStep.id ?? "unknown"}
          data-tutorial-highlight-shape="rect"
          className="absolute pointer-events-none"
          style={highlightStyle}
        />
      )}

      {/* 提示框弹窗 - requireAction 时不拦截点击，让用户与游戏 UI 交互 */}
      <div
        ref={tooltipRef}
        data-tutorial-layout=""
        className={`${currentStep.requireAction || isBottomConfirmStep ? "pointer-events-none" : "pointer-events-auto"} flex flex-col items-center absolute transition-opacity duration-150`}
        style={{
          ...tooltipStyles.style,
          opacity: positionedStepId === currentStep.id ? 1 : 0,
        }}
      >
        {/* 样式三角箭头 */}
        {currentStep.tooltipArrow === 'anchor' && tooltipStyles.anchorArrowPoints && (
          <svg
            data-testid="tutorial-anchor-arrow" aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
          >
            <polygon data-tutorial-overlay-arrow points={tooltipStyles.anchorArrowPoints} fill="#fcfbf9" stroke="#c9b995" strokeWidth={1.5} />
          </svg>
        )}
        {currentStep.tooltipArrow !== 'anchor' && (
          <div data-tutorial-overlay-arrow className={`absolute w-0 h-0 border-solid ${tooltipStyles.arrowClass}`} />
        )}

        {/* 内容卡片 */}
        <div
          data-testid="tutorial-overlay-card"
          data-tutorial-placement={tooltipStyles.placement}
          data-tutorial-anchor={currentStep.tooltipAnchorTarget ?? currentStep.highlightTarget}
          data-tutorial-target={currentStep.highlightTarget}
          data-tutorial-highlight-frame={showHighlightFrame ? "ring" : "none"}
          className={`animate-in fade-in zoom-in-95 duration-200 relative font-serif flex ${isCompactActionStrip ? "flex-row items-center gap-3" : "flex-col"} ${currentStep.requireAction || isBottomConfirmStep ? "pointer-events-none" : "pointer-events-auto"} ${
            isBottomConfirmStep
              ? "w-[min(320px,calc(100vw-2rem))]"
              : isCompactTutorialLayout
                ? "w-full max-w-full rounded-xl px-2 py-1 bg-[#fcfbf9] shadow-[0_8px_30px_rgba(67,52,34,0.12)] border border-[#e5e0d0]"
                : hasStepVisual
                  ? "w-[min(520px,calc(100vw-2rem))] max-w-[520px] rounded-sm p-4 bg-[#fcfbf9] shadow-[0_8px_30px_rgba(67,52,34,0.12)] border border-[#e5e0d0]"
                  : "max-w-sm w-72 rounded-sm p-5 bg-[#fcfbf9] shadow-[0_8px_30px_rgba(67,52,34,0.12)] border border-[#e5e0d0]"
          }`}
          style={{
            maxHeight: isBottomConfirmStep ? undefined : "inherit",
            width:
              isBottomConfirmStep || (hasStepVisual && !isCompactTutorialLayout)
                ? undefined
                : "100%",
          }}
        >
          {/* 装饰性边角（右上）*/}
          {!isBottomConfirmStep ? (
            <div className="absolute top-1.5 right-1.5 w-2 h-2 border-t border-r border-[#c0a080] opacity-40" />
          ) : null}

          <div
            data-testid="tutorial-overlay-content"
            className={`text-[#433422] font-bold overflow-y-auto flex-1 min-h-0 whitespace-pre-line ${
              isBottomConfirmStep
                ? "mb-2 max-h-[92px] rounded-sm border border-[#f3e8cc]/20 bg-[rgba(252,251,249,0.92)] px-3 py-2 text-left font-serif text-[12px] leading-[1.45] shadow-[0_6px_18px_rgba(0,0,0,0.22)]"
                : isCompactTutorialLayout
                  ? `${isCompactActionStrip ? "mb-0" : "mb-1"} text-left text-[15px] leading-[1.55]`
                  : hasStepVisual
                    ? "mb-3 text-left text-sm leading-relaxed"
                    : isLongDesktopCopy
                      ? "mb-3 text-left text-[15px] leading-[1.6]"
                      : "mb-4 text-left text-lg leading-relaxed"
            }`}
          >
            {translatedContent}
          </div>

          {currentVisual ? (
            <figure
              data-testid="tutorial-overlay-visual"
              className={`shrink-0 overflow-hidden rounded-sm border border-[#d6c9ad] bg-[#ede7d8] ${
                isCompactTutorialLayout ? "mb-2" : "mb-4"
              }`}
            >
              <OptimizedImage
                key={currentVisual.src}
                src={currentVisual.src}
                alt={visualAlt}
                className={`block w-full object-contain ${
                  isCompactTutorialLayout ? "max-h-[34vh]" : "max-h-[300px]"
                }`}
                placeholder={false}
                onLoad={() => setVisualStatus({ src: currentVisual.src, status: 'loaded' })}
                onReady={() => setVisualStatus({ src: currentVisual.src, status: 'loaded' })}
                onError={() => setVisualStatus({ src: currentVisual.src, status: 'error' })}
              />
              {visualStatus?.src !== currentVisual.src || visualStatus.status !== 'loaded' ? (
                <div role="status" className="grid min-h-28 place-items-center px-3 py-4 text-center text-sm text-[#765f3d]">
                  {visualStatus?.src === currentVisual.src && visualStatus.status === 'error' ? t('overlay.visualError') : t('overlay.visualLoading')}
                </div>
              ) : null}
              {visualCaption ? (
                <figcaption
                  data-testid="tutorial-overlay-visual-caption"
                  className="border-t border-[#d6c9ad] bg-[#f8f2e4] px-3 py-2 text-left text-xs font-bold leading-relaxed text-[#765f3d]"
                >
                  {visualCaption}
                </figcaption>
              ) : null}
            </figure>
          ) : null}

          {!currentStep.requireAction && (
            <div className="flex w-full items-stretch gap-2">
              {canGoPrevious ? (
                <button
                  data-testid="tutorial-previous-button"
                  disabled={hasPendingAiActions}
                  onClick={handlePreviousStep}
                  className={previousButtonClass}
                >
                  {t("overlay.previous")}
                </button>
              ) : null}
              <button
                data-testid="tutorial-next-button"
                disabled={hasPendingAiActions}
                onClick={() => {
                  if (hasPendingAiActions) return;
                  playSound(TUTORIAL_NEXT_SOUND_KEY);
                  nextStep("manual");
                }}
                className={nextButtonClass}
              >
                {isBottomConfirmStep
                  ? t("overlay.next")
                  : isLastStep
                    ? t("overlay.finish")
                    : t("overlay.next")}
              </button>
            </div>
          )}

          {currentStep.requireAction && (canGoPrevious || !currentStep.hideActionHint) && (
            <div className={`flex ${isCompactActionStrip ? "w-auto shrink-0" : "w-full"} items-stretch gap-2`}>
              {canGoPrevious ? (
                <button
                  data-testid="tutorial-previous-button"
                  disabled={hasPendingAiActions}
                  onClick={handlePreviousStep}
                  className={previousButtonClass}
                >
                  {t("overlay.previous")}
                </button>
              ) : null}
              {!currentStep.hideActionHint && <div
                data-testid="tutorial-action-hint"
                className={`flex items-center gap-2 font-bold text-[#8c7b64] bg-[#f3f0e6]/50 border border-[#e5e0d0]/50 justify-center italic ${canGoPrevious ? "flex-1" : "w-full"} ${isCompactTutorialLayout ? "text-[11px] rounded-lg p-2" : "text-sm p-2"}`}
              >
                <span className="animate-pulse w-2 h-2 rounded-full bg-[#c0a080]"></span>
                {t("overlay.clickToContinue")}
              </div>}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return <HudPortal>{overlay}</HudPortal>;
};
