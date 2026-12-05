import type { QidahenRuntimeRegionBounds } from './runtimeRegionOwnership';

type Rect = QidahenRuntimeRegionBounds;
export type QidahenMapViewport = { zoom: number; panX: number; panY: number };
export const QIDAHEN_MAP_MIN_ZOOM = 0.3;
export const QIDAHEN_MAP_MAX_ZOOM = 5;

/** 两种地图渲染共用自由平移；缩放仍受正式范围限制。 */
export const clampQidahenMapViewport = (viewport: QidahenMapViewport): QidahenMapViewport => ({
    ...viewport,
    zoom: Math.max(QIDAHEN_MAP_MIN_ZOOM, Math.min(QIDAHEN_MAP_MAX_ZOOM, viewport.zoom)),
});

/** 手动平移以原图边缘为界；地图小于视口时居中，不裁剪原图。 */
export function clampQidahenManualViewport(viewport: QidahenMapViewport, options: {
    origin: { x: number; y: number }; mapScale: number;
    mapSize: { width: number; height: number }; stage: { width: number; height: number };
}): QidahenMapViewport {
    const next = clampQidahenMapViewport(viewport);
    const clampAxis = (pan: number, origin: number, mapLength: number, stageLength: number) => {
        const size = mapLength * options.mapScale * next.zoom;
        if (size <= stageLength) return (stageLength - size) / 2 - origin;
        return Math.max(stageLength - origin - size, Math.min(-origin, pan));
    };
    return { ...next,
        panX: clampAxis(next.panX, options.origin.x, options.mapSize.width, options.stage.width),
        panY: clampAxis(next.panY, options.origin.y, options.mapSize.height, options.stage.height) };
}

/** 按画面中心缩放，保持中心处的地图内容不动。 */
export function zoomQidahenMapAtPoint(viewport: QidahenMapViewport, zoom: number,
    origin: { x: number; y: number }, point: { x: number; y: number }): QidahenMapViewport {
    const nextZoom = Math.max(QIDAHEN_MAP_MIN_ZOOM, Math.min(QIDAHEN_MAP_MAX_ZOOM, zoom));
    const ratio = nextZoom / viewport.zoom;
    return { zoom: nextZoom, panX: point.x - origin.x - (point.x - origin.x - viewport.panX) * ratio,
        panY: point.y - origin.y - (point.y - origin.y - viewport.panY) * ratio };
}

// 壳层缩放后的相接边可能相差约1e-13，不能因此把有实际留白的空位判成相交。
const contains = (a: Rect, b: Rect) => a.left <= b.left + 1e-6 && a.top <= b.top + 1e-6
    && a.left + a.width + 1e-6 >= b.left + b.width && a.top + a.height + 1e-6 >= b.top + b.height;

/** 地图取景与临时结算共用同一空位计算，不挤占当前军队和常驻HUD。 */
export const focusQidahenMapRegion = (options: {
    region: Rect;
    visibleRect: Rect;
    mapOrigin: { x: number; y: number };
    mapScale: number;
    padding: number;
    reservedLabelHeight?: number;
    preferredZoom: number;
    mapSize?: { width: number; height: number };
}): QidahenMapViewport | null => {
    const { visibleRect, padding, region, mapScale, mapOrigin } = options;
    const labelHeight = options.reservedLabelHeight ?? 0;
    const frame = { left: visibleRect.left + padding, top: visibleRect.top + padding,
        width: visibleRect.width - padding * 2, height: visibleRect.height - padding * 2 };
    const zoom = Math.min(QIDAHEN_MAP_MAX_ZOOM, options.preferredZoom, frame.width / (region.width * mapScale), (frame.height - labelHeight) / (region.height * mapScale));
    if (zoom < QIDAHEN_MAP_MIN_ZOOM) return null;
    const viewport = clampQidahenMapViewport({ zoom,
        panX: frame.left + frame.width / 2 - mapOrigin.x - (region.left + region.width / 2) * mapScale * zoom,
        panY: frame.top + labelHeight + (frame.height - labelHeight) / 2 - mapOrigin.y - (region.top + region.height / 2) * mapScale * zoom });
    if (options.mapSize) {
        // 同时满足对象留在可见空位及地图覆盖视口，不能先居中再简单夹取。
        const width = options.mapSize.width * mapScale * viewport.zoom;
        const height = options.mapSize.height * mapScale * viewport.zoom;
        if (width < visibleRect.width || height < visibleRect.height) return null;
        const left = Math.max(visibleRect.left + visibleRect.width - mapOrigin.x - width,
            frame.left - mapOrigin.x - region.left * mapScale * zoom);
        const right = Math.min(visibleRect.left - mapOrigin.x,
            frame.left + frame.width - mapOrigin.x - (region.left + region.width) * mapScale * zoom);
        const top = Math.max(visibleRect.top + visibleRect.height - mapOrigin.y - height,
            frame.top + labelHeight - mapOrigin.y - region.top * mapScale * zoom);
        const bottom = Math.min(visibleRect.top - mapOrigin.y,
            frame.top + frame.height - mapOrigin.y - (region.top + region.height) * mapScale * zoom);
        if (left > right + 1e-6 || top > bottom + 1e-6) return null;
        viewport.panX = Math.max(left, Math.min(right, viewport.panX));
        viewport.panY = Math.max(top, Math.min(bottom, viewport.panY));
    }
    const projected = { left: mapOrigin.x + viewport.panX + region.left * mapScale * viewport.zoom,
        top: mapOrigin.y + viewport.panY + region.top * mapScale * viewport.zoom,
        width: region.width * mapScale * viewport.zoom, height: region.height * mapScale * viewport.zoom };
    const occupied = { ...projected, top: projected.top - labelHeight, height: projected.height + labelHeight };
    return contains(frame, occupied) ? viewport : null;
};

export function focusQidahenMapPolyline(options: {
    points: readonly (readonly [number, number])[];
    visibleRect: Rect;
    mapOrigin: { x: number; y: number };
    mapScale: number;
    mapSize: { width: number; height: number };
    preferredZoom: number;
    padding: number;
    mapPadding?: { x: number; y: number };
}): QidahenMapViewport | null {
    const { points } = options;
    if (points.length < 2) return null;
    const { x: padX, y: padY } = options.mapPadding ?? { x: 0, y: 0 };
    const xs = points.map(point => point[0]);
    const ys = points.map(point => point[1]);
    const left = Math.min(...xs) - padX;
    const top = Math.min(...ys) - padY;
    const region = {
        left, top,
        width: Math.max(...xs) + padX - left,
        height: Math.max(...ys) + padY - top,
    };
    return focusQidahenMapRegion({ ...options, region });
}
