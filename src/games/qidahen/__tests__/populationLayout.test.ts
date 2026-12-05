import { resolve } from 'node:path';
import sharp from 'sharp';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildQidahenRuntimeRegionIdByPixel } from '../ui/runtimeRegionOwnership';
import { buildQidahenPopulationSites, layoutQidahenPopulation, QIDAHEN_POPULATION_SIZE } from '../ui/populationLayout';
import { QIDAHEN_RUNTIME_REGION_DEFINITIONS } from '../ui/mapGraph';
import { createInitialCore } from '../domain/initialCoreSetup';

const width = 1265, height = 893;
let owners: (string | null)[];
// 城市使用独立字牌命中，不伪造为拥有土地像素的地区。
const regions = QIDAHEN_RUNTIME_REGION_DEFINITIONS.filter(region => region.mapRole !== 'city').map(region => ({
    id: region.id, x: region.center!.x / width, y: region.center!.y / height,
    population: 2, isLogicalRegion: false,
}));
let sites: ReturnType<typeof buildQidahenPopulationSites>;
beforeAll(async () => {
    const data = await sharp(resolve('src/games/qidahen/data/region-mask.png')).ensureAlpha().raw().toBuffer();
    owners = buildQidahenRuntimeRegionIdByPixel(new Uint8ClampedArray(data), width, height);
    sites = buildQidahenPopulationSites(owners, width, height, regions);
});

describe('七大恨人口标记的区域归属与占位', () => {
    it('土地地区中心与内部锚点归属正确，窄区引线指回本区', () => {
        const placements = layoutQidahenPopulation(sites, regions, [], width, height);
        expect(placements.map(placement => placement.regionId).sort()).toEqual(regions.map(region => region.id).sort());
        for (const region of regions) {
            expect(owners[Math.round(region.y * height) * width + Math.round(region.x * width)], region.id).toBe(region.id);
        }
        for (const placement of placements) {
            const { point, anchor, regionId, callout } = placement;
            expect(owners[anchor.y * width + anchor.x], regionId).toBe(regionId);
            if (callout) {
                expect(Math.hypot(point.x - anchor.x, point.y - anchor.y)).toBeGreaterThan(QIDAHEN_POPULATION_SIZE / 2);
            } else {
                for (let dy = -13; dy <= 13; dy++) for (let dx = -13; dx <= 13; dx++) {
                    expect(owners[(point.y + dy) * width + point.x + dx], regionId).toBe(regionId);
                }
            }
        }
    });

    it('人口清零时移除所属地区的标记并保持邻区位置', () => {
        const tokens = createInitialCore(['0', '1', '2']).mapTokens;
        const placements = layoutQidahenPopulation(sites, regions, tokens, width, height);
        const withoutLiaoxi = layoutQidahenPopulation(sites, regions.map(region => region.id === 'city-region-19-liaoxi' ? { ...region, population: 0 } : region), tokens, width, height);
        expect(withoutLiaoxi).toEqual(placements.filter(p => p.regionId !== 'city-region-19-liaoxi'));
    });
});
