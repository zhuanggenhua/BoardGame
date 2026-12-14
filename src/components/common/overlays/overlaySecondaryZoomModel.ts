/**
 * 通用放大预览层的二级缩放与平移纯计算模型。
 * 无 DOM 依赖，统一服务于 MagnifyOverlay、ImageLightbox 等查看器组件。
 */

export interface SecondaryZoomState {
    scale: number;
    x: number;
    y: number;
}

export interface SecondaryZoomPoint {
    x: number;
    y: number;
}

export interface SecondaryZoomSize {
    width: number;
    height: number;
}

export interface SecondaryZoomBoundsContext {
    contentSize: SecondaryZoomSize;
    viewportSize: SecondaryZoomSize;
    edgeMargin?: number;
}

export const DEFAULT_MIN_SECONDARY_ZOOM = 1;
export const DEFAULT_MAX_SECONDARY_ZOOM = 4;
export const DEFAULT_DOUBLE_TAP_ZOOM = 2.25;
export const SECONDARY_ZOOM_EPSILON = 0.01;
const DEFAULT_PAN_EDGE_MARGIN = 24;

export const INITIAL_SECONDARY_ZOOM_STATE: SecondaryZoomState = {
    scale: 1,
    x: 0,
    y: 0,
};

export function clampSecondaryZoomScale(
    scale: number,
    minScale = DEFAULT_MIN_SECONDARY_ZOOM,
    maxScale = DEFAULT_MAX_SECONDARY_ZOOM,
): number {
    if (!Number.isFinite(scale)) return minScale;
    const clamped = Math.max(minScale, Math.min(maxScale, scale));
    if (Math.abs(clamped - minScale) <= SECONDARY_ZOOM_EPSILON) {
        return minScale;
    }
    return clamped;
}

export function isSecondaryZoomed(
    scale: number,
    minScale = DEFAULT_MIN_SECONDARY_ZOOM,
): boolean {
    return scale > minScale + SECONDARY_ZOOM_EPSILON;
}

/**
 * 将平移偏移钳制在当前缩放倍率与视口尺寸允许的范围内。
 * 当缩放后的内容仍小于视口时，该轴保持居中（偏移为 0），避免被拖离中心。
 */
export function clampSecondaryZoomOffset(
    x: number,
    y: number,
    scale: number,
    bounds: SecondaryZoomBoundsContext,
): SecondaryZoomPoint {
    if (!isSecondaryZoomed(scale)) {
        return { x: 0, y: 0 };
    }

    const { contentSize, viewportSize, edgeMargin = DEFAULT_PAN_EDGE_MARGIN } = bounds;
    if (
        contentSize.width <= 0
        || contentSize.height <= 0
        || viewportSize.width <= 0
        || viewportSize.height <= 0
    ) {
        return { x, y };
    }

    const scaledWidth = contentSize.width * scale;
    const scaledHeight = contentSize.height * scale;

    const maxOffsetX = scaledWidth > viewportSize.width
        ? (scaledWidth - viewportSize.width) / 2 + edgeMargin
        : 0;
    const maxOffsetY = scaledHeight > viewportSize.height
        ? (scaledHeight - viewportSize.height) / 2 + edgeMargin
        : 0;

    return {
        x: Math.max(-maxOffsetX, Math.min(maxOffsetX, x)) || 0,
        y: Math.max(-maxOffsetY, Math.min(maxOffsetY, y)) || 0,
    };
}

/**
 * 围绕屏幕上的某个锚点（光标位置或双指中点）缩放，保持锚点对应的内容位置不漂移。
 */
export function zoomAroundAnchor(args: {
    current: SecondaryZoomState;
    nextScale: number;
    anchor: SecondaryZoomPoint;
    baseCenter: SecondaryZoomPoint;
    bounds: SecondaryZoomBoundsContext;
    minScale?: number;
    maxScale?: number;
}): SecondaryZoomState {
    const {
        current,
        anchor,
        baseCenter,
        bounds,
        minScale = DEFAULT_MIN_SECONDARY_ZOOM,
        maxScale = DEFAULT_MAX_SECONDARY_ZOOM,
    } = args;

    const clampedScale = clampSecondaryZoomScale(args.nextScale, minScale, maxScale);
    if (!isSecondaryZoomed(clampedScale, minScale)) {
        return { scale: minScale, x: 0, y: 0 };
    }

    const ratio = clampedScale / current.scale;
    const dx = anchor.x - (baseCenter.x + current.x);
    const dy = anchor.y - (baseCenter.y + current.y);

    const rawX = current.x - dx * (ratio - 1);
    const rawY = current.y - dy * (ratio - 1);
    const clampedOffset = clampSecondaryZoomOffset(rawX, rawY, clampedScale, bounds);

    return {
        scale: clampedScale,
        x: clampedOffset.x,
        y: clampedOffset.y,
    };
}

/**
 * 将浏览器 WheelEvent 的 deltaY 归一化为像素并换算成目标缩放倍率。
 */
export function computeWheelNextScale(args: {
    currentScale: number;
    deltaY: number;
    deltaMode?: number;
    ctrlKey?: boolean;
    minScale?: number;
    maxScale?: number;
}): number {
    const {
        currentScale,
        deltaY,
        deltaMode = 0,
        ctrlKey = false,
        minScale = DEFAULT_MIN_SECONDARY_ZOOM,
        maxScale = DEFAULT_MAX_SECONDARY_ZOOM,
    } = args;

    if (!Number.isFinite(deltaY) || deltaY === 0) {
        return currentScale;
    }

    const normalizedDelta = deltaMode === 1
        ? deltaY * 16
        : deltaMode === 2
            ? deltaY * 300
            : deltaY;
    const clampedDelta = Math.max(-300, Math.min(300, normalizedDelta));
    const sensitivity = ctrlKey ? 0.006 : 0.0022;
    const factor = Math.exp(-clampedDelta * sensitivity);

    return clampSecondaryZoomScale(currentScale * factor, minScale, maxScale);
}
