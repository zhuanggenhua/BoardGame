import { QIDAHEN_RUNTIME_REGION_DEFINITIONS } from './mapGraph';

/** 土地由正式mask命中；城镇只在原图城名本体范围命中，不再占据一片土地。 */
export function resolveQidahenMapRegionAtPoint(
    ownership: readonly (string | null)[], width: number, height: number,
    point: { x: number; y: number }, candidateIds: readonly string[] = [],
): string | null {
    const x = Math.floor(point.x);
    const y = Math.floor(point.y);
    if (x < 0 || y < 0 || x >= width || y >= height) return null;
    for (const region of QIDAHEN_RUNTIME_REGION_DEFINITIONS) {
        const bounds = region.markerBounds;
        if (region.mapRole!=='city'||!bounds) continue;
        if (x<bounds.left||y<bounds.top||x>=bounds.left+bounds.width||y>=bounds.top+bounds.height)continue;
        if(!candidateIds.length||candidateIds.includes(region.id))return region.id;
        // 锦州字牌覆盖邻地像素，山海关跨边界。选地命令以正式父地域为准。
        if(region.parentRegionId&&candidateIds.includes(region.parentRegionId))return region.parentRegionId;
    }
    return ownership[y * width + x] ?? null;
}

export function renderQidahenCitySelectionFeedback(
    canvas: HTMLCanvasElement, candidateIds: readonly string[], selectedId: string | null | readonly string[], recommendedId: string | null = null,
): void {
    const context = canvas.getContext('2d');
    if (!context) return;
    for (const region of QIDAHEN_RUNTIME_REGION_DEFINITIONS) {
        if (region.mapRole !== 'city' || !region.markerBounds) continue;
        const { left, top, width, height } = region.markerBounds;
        // 原图城名位于土地之上；地域填色/描线不穿过城名本体。
        context.clearRect(left, top, width, height);
        const selected = Array.isArray(selectedId) ? selectedId.includes(region.id) : selectedId === region.id;
        if (!candidateIds.includes(region.id) && !selected && recommendedId !== region.id) continue;
        context.lineWidth = selected || recommendedId === region.id ? 2 : 1;
        context.strokeStyle = selected ? '#f5ffff' : recommendedId === region.id ? '#fff5cf' : '#6dd78b';
        context.strokeRect(left - 1, top - 1, width + 2, height + 2);
    }
}
