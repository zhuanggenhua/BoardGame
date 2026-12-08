import type { MapViewportState } from '../../../engine/mapRenderer';

export function constrainFateTableCamera(pose: MapViewportState, width: number, height: number, mapWidth: number, mapHeight: number, visibleHeight = .85): MapViewportState {
    if (!width || !height) return pose;
    const constrain = (offset: number, view: number, map: number, fraction: number) => {
        // 棋盘缩小时仍保留主体，大于视口时允许轻微越界以便检视边缘。
        const visible = Math.min(view, map) * fraction;
        return Math.max(visible - map, Math.min(offset, view - visible));
    };
    return { ...pose, panX: constrain(pose.panX, width, mapWidth * pose.zoom, .85), panY: constrain(pose.panY, height, mapHeight * pose.zoom, visibleHeight) };
}
/** 在给定的可用区域内缩放并居中棋盘。 */
export function fitFateTableCamera(width:number,height:number,mapWidth:number,mapHeight:number):MapViewportState {
    const zoom=Math.max(.25,Math.min(2.5,width/mapWidth,height/mapHeight));
    return {zoom,panX:(width-mapWidth*zoom)/2,panY:(height-mapHeight*zoom)/2};
}

export interface FateMapRect {
    x: number;
    y: number;
    w: number;
    h: number;
}

/** A resized default view refits; an intentionally moved camera keeps its owner. */
export function resizeFateTableCamera(current:MapViewportState, previousFit:MapViewportState|null, nextFit:MapViewportState):MapViewportState {
    const isDefault = !previousFit || (Math.abs(current.zoom-previousFit.zoom)<.00001 && Math.abs(current.panX-previousFit.panX)<.01 && Math.abs(current.panY-previousFit.panY)<.01);
    return isDefault ? nextFit : current;
}

/** 将目标棋盘区域平滑取景到视口核心区（兼顾底部手牌与顶部状态栏留白），并受棋盘边界约束。 */
export function focusFateTableRegion(
    region: FateMapRect,
    width: number,
    height: number,
    mapWidth: number,
    mapHeight: number,
    options?: {
        maxZoomMultiplier?: number;
        widthCoverage?: number;
        heightCoverage?: number;
        horizontalBias?: number;
        verticalBias?: number;
    },
): MapViewportState {
    const base = fitFateTableCamera(width, height, mapWidth, mapHeight);
    if (!width || !height || !region.w || !region.h) return base;
    const maxZoomMultiplier = options?.maxZoomMultiplier ?? 1.48;
    const widthCoverage = options?.widthCoverage ?? 0.84;
    const heightCoverage = options?.heightCoverage ?? 0.72;
    const horizontalBias = options?.horizontalBias ?? 0.44;
    const verticalBias = options?.verticalBias ?? 0.45;
    const targetZoom = Math.max(
        0.25,
        Math.min(
            2.5,
            base.zoom * maxZoomMultiplier,
            (width * widthCoverage) / region.w,
            (height * heightCoverage) / region.h,
        ),
    );
    const centerX = region.x + region.w / 2;
    const centerY = region.y + region.h / 2;
    const rawPose: MapViewportState = {
        zoom: targetZoom,
        panX: width * horizontalBias - centerX * targetZoom,
        panY: height * verticalBias - centerY * targetZoom,
    };
    return constrainFateTableCamera(rawPose, width, height, mapWidth, mapHeight);
}

/** 三次缓出插值两帧相机姿态，用于战场依次结算及胜利轨切换运镜。 */
export function interpolateFateTableCamera(
    from: MapViewportState,
    to: MapViewportState,
    progress: number,
): MapViewportState {
    const clamped = Math.max(0, Math.min(1, progress));
    const eased = 1 - Math.pow(1 - clamped, 3);
    return {
        zoom: from.zoom + (to.zoom - from.zoom) * eased,
        panX: from.panX + (to.panX - from.panX) * eased,
        panY: from.panY + (to.panY - from.panY) * eased,
    };
}
