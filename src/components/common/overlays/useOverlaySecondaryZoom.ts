import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import {
    clampSecondaryZoomOffset,
    clampSecondaryZoomScale,
    computeWheelNextScale,
    DEFAULT_DOUBLE_TAP_ZOOM,
    DEFAULT_MAX_SECONDARY_ZOOM,
    DEFAULT_MIN_SECONDARY_ZOOM,
    INITIAL_SECONDARY_ZOOM_STATE,
    isSecondaryZoomed,
    zoomAroundAnchor,
    type SecondaryZoomBoundsContext,
    type SecondaryZoomPoint,
    type SecondaryZoomState,
} from './overlaySecondaryZoomModel';

const DRAG_THRESHOLD_PX = 5;
const DOUBLE_TAP_WINDOW_MS = 300;
const DOUBLE_TAP_DISTANCE_PX = 36;
const SUPPRESS_CLICK_RESET_MS = 220;

export interface UseOverlaySecondaryZoomOptions {
    enabled: boolean;
    isOpen: boolean;
    overlayRef: RefObject<HTMLElement | null>;
    contentRef: RefObject<HTMLElement | null>;
    minScale?: number;
    maxScale?: number;
    doubleTapScale?: number;
}

export interface UseOverlaySecondaryZoomResult {
    zoomState: SecondaryZoomState;
    isZoomed: boolean;
    isDragging: boolean;
    resetZoom: () => void;
    zoomByStep: (direction: 'in' | 'out') => void;
    consumeRecentGesture: () => boolean;
    contentHandlers: {
        onMouseDown: (event: React.MouseEvent) => void;
        onDoubleClick: (event: React.MouseEvent) => void;
        onClickCapture: (event: React.MouseEvent) => void;
    };
}

function getTouchDistance(a: Touch, b: Touch): number {
    return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
}

function getTouchMidpoint(a: Touch, b: Touch): SecondaryZoomPoint {
    return {
        x: (a.clientX + b.clientX) / 2,
        y: (a.clientY + b.clientY) / 2,
    };
}

function isInteractiveElement(target: EventTarget | null): boolean {
    if (!(target instanceof Element)) return false;
    return Boolean(target.closest('button, a, input, select, textarea, [role="button"], [data-secondary-zoom-ignore="true"]'));
}

/**
 * 检查滚轮事件是否落在内部可纵向滚动容器内（例如剧本阅读器长文本）。
 * 仅在未缩放且未按 Ctrl/Meta 时放行原生文本滚动；提示板等纯图片容器不在此列。
 */
function hasScrollableTextContainer(target: EventTarget | null, boundary: HTMLElement | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    let node: HTMLElement | null = target;
    while (node && node !== boundary) {
        if (node.dataset.secondaryZoomScrollable === 'true') {
            return true;
        }
        const style = window.getComputedStyle(node);
        const overflowY = style.overflowY;
        const canScrollY = (overflowY === 'auto' || overflowY === 'scroll')
            && node.scrollHeight > node.clientHeight + 2;
        if (canScrollY && !node.classList.contains('dt-tip-board-preview')) {
            return true;
        }
        node = node.parentElement;
    }
    return false;
}

export function useOverlaySecondaryZoom({
    enabled,
    isOpen,
    overlayRef,
    contentRef,
    minScale = DEFAULT_MIN_SECONDARY_ZOOM,
    maxScale = DEFAULT_MAX_SECONDARY_ZOOM,
    doubleTapScale = DEFAULT_DOUBLE_TAP_ZOOM,
}: UseOverlaySecondaryZoomOptions): UseOverlaySecondaryZoomResult {
    const [zoomState, setZoomState] = useState<SecondaryZoomState>(INITIAL_SECONDARY_ZOOM_STATE);
    const [isDragging, setIsDragging] = useState(false);
    const active = isOpen && enabled;
    const [previousActive, setPreviousActive] = useState(active);

    if (previousActive !== active) {
        setPreviousActive(active);
        if (!active) {
            setZoomState({ scale: minScale, x: 0, y: 0 });
            setIsDragging(false);
        }
    }

    const stateRef = useRef<SecondaryZoomState>(INITIAL_SECONDARY_ZOOM_STATE);
    const dragRef = useRef<{
        active: boolean;
        moved: boolean;
        startClientX: number;
        startClientY: number;
        startOffsetX: number;
        startOffsetY: number;
    }>({
        active: false,
        moved: false,
        startClientX: 0,
        startClientY: 0,
        startOffsetX: 0,
        startOffsetY: 0,
    });
    const pinchRef = useRef<{
        active: boolean;
        startDistance: number;
        startMidpoint: SecondaryZoomPoint;
        startState: SecondaryZoomState;
    }>({
        active: false,
        startDistance: 0,
        startMidpoint: { x: 0, y: 0 },
        startState: INITIAL_SECONDARY_ZOOM_STATE,
    });
    const lastTapRef = useRef<{ timestamp: number; x: number; y: number } | null>(null);
    const suppressClickRef = useRef(false);
    const suppressClickTimerRef = useRef<number | null>(null);

    const commitState = useCallback((next: SecondaryZoomState) => {
        stateRef.current = next;
        setZoomState(next);
    }, []);

    const clearSuppressClickTimer = useCallback(() => {
        if (suppressClickTimerRef.current !== null) {
            window.clearTimeout(suppressClickTimerRef.current);
            suppressClickTimerRef.current = null;
        }
    }, []);

    const markRecentGesture = useCallback(() => {
        suppressClickRef.current = true;
        clearSuppressClickTimer();
        suppressClickTimerRef.current = window.setTimeout(() => {
            suppressClickRef.current = false;
            suppressClickTimerRef.current = null;
        }, SUPPRESS_CLICK_RESET_MS);
    }, [clearSuppressClickTimer]);

    const consumeRecentGesture = useCallback(() => {
        if (!suppressClickRef.current) return false;
        suppressClickRef.current = false;
        clearSuppressClickTimer();
        return true;
    }, [clearSuppressClickTimer]);

    const resetZoom = useCallback(() => {
        dragRef.current.active = false;
        dragRef.current.moved = false;
        pinchRef.current.active = false;
        setIsDragging(false);
        commitState({ scale: minScale, x: 0, y: 0 });
    }, [commitState, minScale]);

    // 关闭或禁用时重置缩放状态
    useEffect(() => {
        if (!isOpen || !enabled) {
            stateRef.current = { scale: minScale, x: 0, y: 0 };
            dragRef.current.active = false;
            dragRef.current.moved = false;
            pinchRef.current.active = false;
            suppressClickRef.current = false;
            clearSuppressClickTimer();
            lastTapRef.current = null;
        }
    }, [clearSuppressClickTimer, enabled, isOpen, minScale]);

    useEffect(() => () => {
        clearSuppressClickTimer();
    }, [clearSuppressClickTimer]);

    /**
     * 测量内容未缩放时的局部尺寸、屏幕中心与父容器缩放比（兼容 renderInPlace 缩放树）。
     */
    const measureGeometry = useCallback(() => {
        const overlay = overlayRef.current;
        const content = contentRef.current;
        const current = stateRef.current;

        const overlayRect = overlay?.getBoundingClientRect();
        const contentRect = content?.getBoundingClientRect();

        // 计算局部坐标系到屏幕像素的比例（若无外层缩放则为 1）
        const localWidth = content?.offsetWidth || content?.clientWidth || (contentRect ? contentRect.width / current.scale : 0);
        const localHeight = content?.offsetHeight || content?.clientHeight || (contentRect ? contentRect.height / current.scale : 0);
        const viewportLocalWidth = overlay?.clientWidth || overlayRect?.width || window.innerWidth;
        const viewportLocalHeight = overlay?.clientHeight || overlayRect?.height || window.innerHeight;

        const screenToLocalX = contentRect && localWidth > 0 && current.scale > 0
            ? (localWidth * current.scale) / contentRect.width
            : 1;
        const screenToLocalY = contentRect && localHeight > 0 && current.scale > 0
            ? (localHeight * current.scale) / contentRect.height
            : 1;

        const currentCenterX = contentRect
            ? contentRect.left + contentRect.width / 2
            : window.innerWidth / 2;
        const currentCenterY = contentRect
            ? contentRect.top + contentRect.height / 2
            : window.innerHeight / 2;

        // 换算到未应用当前 (x, y) 平移时的基础中心点（屏幕坐标系内）
        const baseCenter: SecondaryZoomPoint = {
            x: currentCenterX - current.x / screenToLocalX,
            y: currentCenterY - current.y / screenToLocalY,
        };

        const bounds: SecondaryZoomBoundsContext = {
            contentSize: { width: localWidth, height: localHeight },
            viewportSize: { width: viewportLocalWidth, height: viewportLocalHeight },
        };

        return {
            bounds,
            baseCenter,
            screenToLocalX,
            screenToLocalY,
        };
    }, [contentRef, overlayRef]);

    const applyZoomAroundScreenPoint = useCallback((nextScale: number, screenPoint: SecondaryZoomPoint) => {
        const { bounds, baseCenter, screenToLocalX, screenToLocalY } = measureGeometry();
        const current = stateRef.current;

        // 将锚点相对 baseCenter 的屏幕偏移换算到局部坐标
        const localAnchor: SecondaryZoomPoint = {
            x: (screenPoint.x - baseCenter.x) * screenToLocalX,
            y: (screenPoint.y - baseCenter.y) * screenToLocalY,
        };

        const next = zoomAroundAnchor({
            current,
            nextScale,
            anchor: localAnchor,
            baseCenter: { x: 0, y: 0 },
            bounds,
            minScale,
            maxScale,
        });
        commitState(next);
    }, [commitState, maxScale, measureGeometry, minScale]);

    const toggleZoomAtPoint = useCallback((screenPoint: SecondaryZoomPoint) => {
        if (isSecondaryZoomed(stateRef.current.scale, minScale)) {
            resetZoom();
            return;
        }
        applyZoomAroundScreenPoint(Math.min(maxScale, doubleTapScale), screenPoint);
    }, [applyZoomAroundScreenPoint, doubleTapScale, maxScale, minScale, resetZoom]);

    const zoomByStep = useCallback((direction: 'in' | 'out') => {
        const current = stateRef.current;
        const factor = direction === 'in' ? 1.35 : 1 / 1.35;
        const nextScale = clampSecondaryZoomScale(current.scale * factor, minScale, maxScale);
        if (!isSecondaryZoomed(nextScale, minScale)) {
            resetZoom();
            return;
        }
        const { bounds } = measureGeometry();
        const nextOffset = clampSecondaryZoomOffset(current.x, current.y, nextScale, bounds);
        commitState({ scale: nextScale, x: nextOffset.x, y: nextOffset.y });
    }, [commitState, maxScale, measureGeometry, minScale, resetZoom]);

    // PC 滚轮缩放 + 移动端双指捏合 & 单指平移（需要 passive: false）
    useEffect(() => {
        if (!enabled || !isOpen) return;
        const overlay = overlayRef.current;
        if (!overlay) return;

        const handleWheel = (event: WheelEvent) => {
            if (!isSecondaryZoomed(stateRef.current.scale, minScale) && !event.ctrlKey && !event.metaKey) {
                if (hasScrollableTextContainer(event.target, overlay)) {
                    return;
                }
            }

            const nextScale = computeWheelNextScale({
                currentScale: stateRef.current.scale,
                deltaY: event.deltaY,
                deltaMode: event.deltaMode,
                ctrlKey: event.ctrlKey || event.metaKey,
                minScale,
                maxScale,
            });

            event.preventDefault();
            event.stopPropagation();

            if (Math.abs(nextScale - stateRef.current.scale) < 0.0001) {
                return;
            }
            applyZoomAroundScreenPoint(nextScale, { x: event.clientX, y: event.clientY });
        };

        const handleTouchStart = (event: TouchEvent) => {
            if (event.touches.length === 2) {
                event.preventDefault();
                dragRef.current.active = false;
                dragRef.current.moved = false;
                setIsDragging(false);

                const dist = getTouchDistance(event.touches[0], event.touches[1]);
                const midpoint = getTouchMidpoint(event.touches[0], event.touches[1]);
                pinchRef.current = {
                    active: true,
                    startDistance: Math.max(1, dist),
                    startMidpoint: midpoint,
                    startState: { ...stateRef.current },
                };
                lastTapRef.current = null;
                return;
            }

            if (event.touches.length === 1) {
                pinchRef.current.active = false;
                const touch = event.touches[0];

                if (isSecondaryZoomed(stateRef.current.scale, minScale)) {
                    dragRef.current = {
                        active: true,
                        moved: false,
                        startClientX: touch.clientX,
                        startClientY: touch.clientY,
                        startOffsetX: stateRef.current.x,
                        startOffsetY: stateRef.current.y,
                    };
                }
            }
        };

        const handleTouchMove = (event: TouchEvent) => {
            if (pinchRef.current.active && event.touches.length === 2) {
                event.preventDefault();
                const dist = getTouchDistance(event.touches[0], event.touches[1]);
                const midpoint = getTouchMidpoint(event.touches[0], event.touches[1]);
                const { startDistance, startMidpoint, startState } = pinchRef.current;

                const nextScale = clampSecondaryZoomScale(
                    startState.scale * (dist / startDistance),
                    minScale,
                    maxScale,
                );
                const { bounds, baseCenter, screenToLocalX, screenToLocalY } = measureGeometry();

                // 先以起始状态围绕初始中点缩放，再叠加上两指中点的位移
                const localStartAnchor: SecondaryZoomPoint = {
                    x: (startMidpoint.x - baseCenter.x) * screenToLocalX,
                    y: (startMidpoint.y - baseCenter.y) * screenToLocalY,
                };
                const zoomed = zoomAroundAnchor({
                    current: startState,
                    nextScale,
                    anchor: localStartAnchor,
                    baseCenter: { x: 0, y: 0 },
                    bounds,
                    minScale,
                    maxScale,
                });

                if (!isSecondaryZoomed(zoomed.scale, minScale)) {
                    commitState({ scale: minScale, x: 0, y: 0 });
                } else {
                    const panDx = (midpoint.x - startMidpoint.x) * screenToLocalX;
                    const panDy = (midpoint.y - startMidpoint.y) * screenToLocalY;
                    const clamped = clampSecondaryZoomOffset(
                        zoomed.x + panDx,
                        zoomed.y + panDy,
                        zoomed.scale,
                        bounds,
                    );
                    commitState({ scale: zoomed.scale, x: clamped.x, y: clamped.y });
                }

                markRecentGesture();
                return;
            }

            if (dragRef.current.active && event.touches.length === 1 && isSecondaryZoomed(stateRef.current.scale, minScale)) {
                const touch = event.touches[0];
                const dx = touch.clientX - dragRef.current.startClientX;
                const dy = touch.clientY - dragRef.current.startClientY;

                if (!dragRef.current.moved && Math.hypot(dx, dy) <= DRAG_THRESHOLD_PX) {
                    return;
                }

                event.preventDefault();
                dragRef.current.moved = true;
                setIsDragging(true);

                const { bounds, screenToLocalX, screenToLocalY } = measureGeometry();
                const clamped = clampSecondaryZoomOffset(
                    dragRef.current.startOffsetX + dx * screenToLocalX,
                    dragRef.current.startOffsetY + dy * screenToLocalY,
                    stateRef.current.scale,
                    bounds,
                );
                commitState({
                    scale: stateRef.current.scale,
                    x: clamped.x,
                    y: clamped.y,
                });
                markRecentGesture();
            }
        };

        const handleTouchEnd = (event: TouchEvent) => {
            if (pinchRef.current.active && event.touches.length < 2) {
                pinchRef.current.active = false;
                markRecentGesture();
                // 两指松开剩一指时，无缝衔接单指拖拽，避免跳变
                if (event.touches.length === 1 && isSecondaryZoomed(stateRef.current.scale, minScale)) {
                    const remaining = event.touches[0];
                    dragRef.current = {
                        active: true,
                        moved: false,
                        startClientX: remaining.clientX,
                        startClientY: remaining.clientY,
                        startOffsetX: stateRef.current.x,
                        startOffsetY: stateRef.current.y,
                    };
                }
                return;
            }

            const wasMoved = dragRef.current.moved;
            if (event.touches.length === 0) {
                dragRef.current.active = false;
                dragRef.current.moved = false;
                setIsDragging(false);

                // 检测双击缩放（仅在非拖拽且点在内容区域而非交互按钮上时）
                if (
                    !wasMoved
                    && event.changedTouches.length === 1
                    && contentRef.current?.contains(event.target as Node)
                    && !isInteractiveElement(event.target)
                ) {
                    const touch = event.changedTouches[0];
                    const now = Date.now();
                    const prev = lastTapRef.current;
                    if (
                        prev
                        && now - prev.timestamp <= DOUBLE_TAP_WINDOW_MS
                        && Math.hypot(touch.clientX - prev.x, touch.clientY - prev.y) <= DOUBLE_TAP_DISTANCE_PX
                    ) {
                        lastTapRef.current = null;
                        event.preventDefault();
                        toggleZoomAtPoint({ x: touch.clientX, y: touch.clientY });
                        markRecentGesture();
                    } else {
                        lastTapRef.current = { timestamp: now, x: touch.clientX, y: touch.clientY };
                    }
                }
            }
        };

        const handleTouchCancel = () => {
            pinchRef.current.active = false;
            dragRef.current.active = false;
            dragRef.current.moved = false;
            setIsDragging(false);
        };

        overlay.addEventListener('wheel', handleWheel, { passive: false });
        overlay.addEventListener('touchstart', handleTouchStart, { passive: false });
        overlay.addEventListener('touchmove', handleTouchMove, { passive: false });
        overlay.addEventListener('touchend', handleTouchEnd, { passive: false });
        overlay.addEventListener('touchcancel', handleTouchCancel);

        return () => {
            overlay.removeEventListener('wheel', handleWheel);
            overlay.removeEventListener('touchstart', handleTouchStart);
            overlay.removeEventListener('touchmove', handleTouchMove);
            overlay.removeEventListener('touchend', handleTouchEnd);
            overlay.removeEventListener('touchcancel', handleTouchCancel);
        };
    }, [
        applyZoomAroundScreenPoint,
        commitState,
        contentRef,
        enabled,
        isOpen,
        markRecentGesture,
        maxScale,
        measureGeometry,
        minScale,
        overlayRef,
        toggleZoomAtPoint,
    ]);

    // PC 鼠标拖拽平移（绑定到 window 保证拖出内容边界也不中断）
    useEffect(() => {
        if (!enabled || !isOpen) return;

        const handleMouseMove = (event: MouseEvent) => {
            if (!dragRef.current.active || !isSecondaryZoomed(stateRef.current.scale, minScale)) {
                return;
            }
            const dx = event.clientX - dragRef.current.startClientX;
            const dy = event.clientY - dragRef.current.startClientY;

            if (!dragRef.current.moved && Math.hypot(dx, dy) <= DRAG_THRESHOLD_PX) {
                return;
            }

            event.preventDefault();
            dragRef.current.moved = true;
            setIsDragging(true);

            const { bounds, screenToLocalX, screenToLocalY } = measureGeometry();
            const clamped = clampSecondaryZoomOffset(
                dragRef.current.startOffsetX + dx * screenToLocalX,
                dragRef.current.startOffsetY + dy * screenToLocalY,
                stateRef.current.scale,
                bounds,
            );
            commitState({
                scale: stateRef.current.scale,
                x: clamped.x,
                y: clamped.y,
            });
            markRecentGesture();
        };

        const handleMouseUp = () => {
            if (!dragRef.current.active) return;
            dragRef.current.active = false;
            dragRef.current.moved = false;
            setIsDragging(false);
        };

        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === '0' && isSecondaryZoomed(stateRef.current.scale, minScale)) {
                resetZoom();
            }
        };

        window.addEventListener('mousemove', handleMouseMove);
        window.addEventListener('mouseup', handleMouseUp);
        window.addEventListener('keydown', handleKeyDown);
        return () => {
            window.removeEventListener('mousemove', handleMouseMove);
            window.removeEventListener('mouseup', handleMouseUp);
            window.removeEventListener('keydown', handleKeyDown);
        };
    }, [commitState, enabled, isOpen, markRecentGesture, measureGeometry, minScale, resetZoom]);

    const onMouseDown = useCallback((event: React.MouseEvent) => {
        if (!enabled || event.button !== 0 || !isSecondaryZoomed(stateRef.current.scale, minScale)) {
            return;
        }
        dragRef.current = {
            active: true,
            moved: false,
            startClientX: event.clientX,
            startClientY: event.clientY,
            startOffsetX: stateRef.current.x,
            startOffsetY: stateRef.current.y,
        };
    }, [enabled, minScale]);

    const onDoubleClick = useCallback((event: React.MouseEvent) => {
        if (!enabled || isInteractiveElement(event.target)) return;
        event.stopPropagation();
        toggleZoomAtPoint({ x: event.clientX, y: event.clientY });
    }, [enabled, toggleZoomAtPoint]);

    const onClickCapture = useCallback((event: React.MouseEvent) => {
        if (!suppressClickRef.current) return;
        event.stopPropagation();
        event.preventDefault();
        suppressClickRef.current = false;
        clearSuppressClickTimer();
    }, [clearSuppressClickTimer]);

    return {
        zoomState,
        isZoomed: isSecondaryZoomed(zoomState.scale, minScale),
        isDragging,
        resetZoom,
        zoomByStep,
        consumeRecentGesture,
        contentHandlers: {
            onMouseDown,
            onDoubleClick,
            onClickCapture,
        },
    };
}
