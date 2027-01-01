import { QIDAHEN_RUNTIME_REGION_BY_ID, QIDAHEN_RUNTIME_REGION_DEFINITIONS } from './mapGraph';

/** 只有规则明确列出的城池才独立点选。山海关跨越边界，归属以版图定义为准。 */
export function resolveMapTarget(id: string, candidateIds: readonly string[]): string {
    const region = QIDAHEN_RUNTIME_REGION_BY_ID.get(id);
    return region?.mapRole === 'city' && region.parentRegionId && !candidateIds.includes(id)
        ? region.parentRegionId : id;
}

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
        return resolveMapTarget(region.id, candidateIds);
    }
    return ownership[y * width + x] ?? null;
}
