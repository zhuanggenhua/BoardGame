import type { QidahenCore } from './types';
import { getQidahenBoundaryTypeMeta } from '../ui/mapGraph';

export const gate = 'city-region-25';
export const zunhua = 'city-region-28-jizhen';
export const liaoxi = 'city-region-19-liaoxi';
type Region = QidahenCore['regions'][number];

// 蓟镇的陆上据点是遵化。驻军所属与整个地区的控制权不能混用。
export function districtController(regions: Region[], ruined: boolean) {
    const town = regions.find(r => r.id === zunhua)?.controller ?? 'neutral';
    return ruined || regions.find(r => r.id === gate)?.controller === town ? town : 'neutral';
}

// 每次由基础路网重新生成，修缮后不会残留破败的捷径。
export function configurePass(regions: Region[], ruined: boolean) {
    const east = [liaoxi, 'city-region-24', 'jinzhou'];
    return regions.map(region => {
        if (![gate, zunhua, ...east].includes(region.id)) return region;
        const r = { ...region, adjacentRegionIds: [...region.adjacentRegionIds],
            boundaryTypeByRegionId: { ...region.boundaryTypeByRegionId },
            movementCostByRegionId: { ...region.movementCostByRegionId },
            travelCostByRegionId: { ...region.travelCostByRegionId } };
        function link(id: string, type: 'plain' | 'city' | null) {
            if (!type) {
                r.adjacentRegionIds = r.adjacentRegionIds.filter(key => key !== id);
                delete r.boundaryTypeByRegionId[id];
                delete r.travelCostByRegionId[id];
                delete r.movementCostByRegionId[id];
                return;
            }
            if (!r.adjacentRegionIds.includes(id)) r.adjacentRegionIds.push(id);
            const meta = getQidahenBoundaryTypeMeta(type);
            r.boundaryTypeByRegionId[id] = type;
            r.movementCostByRegionId[id] = meta.battleWidth;
            r.travelCostByRegionId[id] = meta.travelCost;
        }
        if (r.id === gate) {
            link(zunhua, 'plain');
            east.forEach(id => link(id, ruined || id === 'city-region-24' ? 'plain' : 'city'));
        } else if (r.id === zunhua) {
            link(gate, ruined ? 'plain' : 'city');
            east.forEach(id => link(id, ruined ? 'plain' : null));
        } else {
            link(gate, ruined || r.id === 'city-region-24' ? 'plain' : 'city');
            link(zunhua, ruined ? 'plain' : null);
        }
        return r;
    });
}
