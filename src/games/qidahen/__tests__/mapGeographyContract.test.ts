import { beforeAll, describe, expect, it } from 'vitest';
import {
    QIDAHEN_PRINTED_REGION_DEFINITIONS,
    QIDAHEN_RUNTIME_REGION_BY_ID,
    QIDAHEN_RUNTIME_REGION_DEFINITIONS,
    getQidahenRuntimeRegionIdsForPrintedRegionId,
} from '../ui/mapGraph';
import { QIDAHEN_MAP_HEIGHT as height, QIDAHEN_MAP_WIDTH as width } from '../ui/mapRegions';
import { citySites, districtField, districtNumber } from '../ui/campaignAtlas';
import { provinceOwnership } from '../ui/printedProvinces';
import { resolveQidahenPrimaryRuntimeRegionId } from '../domain/regionConfig';
import { countQidahenControlledRuntimeRegions } from '../domain/victoryResolution';
import { QidahenDomain } from '../domain';
import { resolveMapTarget, resolveQidahenMapRegionAtPoint } from '../ui/mapRegionHitTesting';
import type { RandomFn } from '../../../engine/types';
import { expandSpecialTroopStacksToCompatPieces, sortCompatPiecesForSelection } from '../domain/troopCompat';

const random: RandomFn = { random: () => 0, d: () => 1, range: min => min, shuffle: items => [...items] };

describe('七大恨原版共边分区、地区着色与点选', () => {
    let ownership: ReturnType<typeof provinceOwnership>;
    let field: Uint8Array;
    const pixel = (x: number, y: number) => Math.floor(y) * width + Math.floor(x);
    const rgba = (x: number, y: number) => {
        const offset = pixel(x, y) * 4;
        return Array.from(field.subarray(offset, offset + 4));
    };
    const pick = (x: number, y: number, candidates?: string[]) =>
        resolveQidahenMapRegionAtPoint(ownership, width, height, { x, y }, candidates);

    beforeAll(async () => {
        ownership = provinceOwnership();
        field = districtField(ownership);
        expect(field.length).toBe(width * height * 4);
    });

    it('32 个面区和 3 个朝鲜点位在原版种子处可直接命中，红通道不混入城镇编号', () => {
        const regions = QIDAHEN_RUNTIME_REGION_DEFINITIONS;
        expect(regions.filter(r => r.mapRole === 'land')).toHaveLength(32);
        expect(regions.filter(r => r.mapRole === 'point').map(r => r.id).sort())
            .toEqual(['city-region-18', 'city-region-29', 'xian-xing']);
        expect(regions.filter(r => r.mapRole === 'city')).toHaveLength(4);
        const districtIds = new Set(regions.map(r => districtNumber(r.id)));
        expect(districtIds.size).toBe(39);
        expect(districtIds.has(0)).toBe(false);
        expect(districtNumber(null)).toBe(0);
        for (const region of QIDAHEN_PRINTED_REGION_DEFINITIONS) {
            const { x, y } = region.seed!;
            expect(ownership[pixel(x, y)], region.name).toBe(region.id);
            expect(pick(x, y), region.name).toBe(region.id);
            const [id, , road, city] = rgba(x, y);
            expect(id, region.name).toBeGreaterThan(0);
            expect([id, road, city], region.name).toEqual([districtNumber(region.id), 0, 0]);
        }
    });

    it('从各区印刷定位点能抵达该区每一个着色像素，斜边允许对角相连', () => {
        const visited = new Uint8Array(ownership.length);
        const stack: number[] = [];
        for (const r of QIDAHEN_RUNTIME_REGION_DEFINITIONS) {
            if (r.mapRole === 'city') continue;
            const start = pixel(r.seed!.x, r.seed!.y);
            expect(ownership[start], r.name).toBe(r.id);
            stack.push(start);
            visited[start] = 1;
            while (stack.length) {
                const k = stack.pop()!;
                const x = k % width;
                for (let row = k - width; row <= k + width; row += width) {
                    for (let j = row - Number(x > 0); j <= row + Number(x + 1 < width); j++) {
                        if (visited[j] || ownership[j] !== r.id) continue;
                        visited[j] = 1;
                        stack.push(j);
                    }
                }
            }
        }
        expect(ownership.findIndex((owner, i) => owner != null && !visited[i])).toBe(-1);
    });

    // 山海关的字牌中心压在邻区上。选择父地域不能直接取红通道的底层像素。
    it.each([
        ['jinzhou', '锦州', 'city-region-19-liaoxi', 'city-region-19-liaoxi'],
        ['song-jin', '皮岛', 'city-region-22', 'city-region-22'],
        ['city-region-24', '宁远', 'city-region-19-liaoxi', 'city-region-19-liaoxi'],
        ['city-region-25', '山海关', 'city-region-28-jizhen', 'city-region-19-liaoxi'],
    ])('%s %s 城名和地标默认指向父区，只有明确指定城池时单独命中', (id, name, parent, underlying) => {
        const city = QIDAHEN_RUNTIME_REGION_BY_ID.get(id)!;
        expect(city).toMatchObject({ name, mapRole: 'city', parentRegionId: parent });
        const { left, top, width: w, height: h } = city.markerBounds!;
        const x = left + w / 2, y = top + h / 2;
        expect(citySites.find(site => site.id === id)).toMatchObject({ x, y });
        expect(ownership[pixel(x, y)]).toBe(underlying);
        expect(rgba(x, y)[0]).toBe(districtNumber(underlying));
        expect(resolveMapTarget(id, [])).toBe(parent);
        expect(resolveMapTarget(id, [id])).toBe(id);
        expect(pick(x, y, [parent])).toBe(parent);
        expect(pick(x, y, [parent, id])).toBe(id);
        for (const [u, v] of [[x, y], [left, top], [left + w - 0.1, top + h - 0.1]]) {
            expect(pick(u, v)).toBe(parent);
            expect(pick(u, v, [id])).toBe(id);
            expect(rgba(u, v)[3]).toBe(0);
        }
        for (const [u, v] of [[left - 0.1, y], [left + w, y], [x, top - 0.1], [x, top + h]]) {
            expect(pick(u, v)).toBe(ownership[pixel(u, v)]);
            expect(rgba(u, v)[3]).toBe(0);
        }
    });

    it('辽东和辽北的真实接边向内渐变，印刷轮盘、表格和海面不制造地界', () => {
        expect(pick(856, 385)).toBe('city-region-15-liaodong');
        expect(pick(857, 385)).toBe('city-region-15');
        expect(rgba(856, 385)[1]).toBe(5);
        expect(rgba(857, 385)[1]).toBe(1);
        expect(rgba(853, 385)[1]).toBe(26);
        expect(rgba(860, 385)[1]).toBe(22);
        for (const [x, y] of [[942, 813], [840, 590]]) {
            expect(pick(x, y)).toBeNull();
            expect(rgba(x, y)).toEqual([0, 255, 0, 0]);
        }
        for(const [x,y] of [[242,214],[90,130],[91,130]]) expect(pick(x,y)).toBe('city-region-8');
        expect(rgba(91, 130)[1]).toBeGreaterThan(0);
    });

    it('朝鲜三条虚线在蓝通道可见，路段本身不能充当可点选土地', () => {
        // 各路段中点附近取样，容许虚线的间隙落在正中。
        for (const [x, y] of [[1048, 504], [1102, 529], [1085, 602]]) {
            let blue = 0;
            for (let v = y - 4; v <= y + 4; v++) {
                for (let u = x - 4; u <= x + 4; u++) {
                    const [id, , road, city] = rgba(u, v);
                    if (!road) continue;
                    expect([id, city, pick(u, v)]).toEqual([0, 0, null]);
                    blue = Math.max(blue, road);
                }
            }
            expect(blue, `路段中点 (${x},${y})`).toBeGreaterThan(0);
        }
    });
});

describe('七大恨原图地理对象合同', () => {
    it('土地逐区录入，城名不再切割父地域；宣府不再借用宁远编号', () => {
        expect(QIDAHEN_PRINTED_REGION_DEFINITIONS).toHaveLength(35);
        for (const region of QIDAHEN_PRINTED_REGION_DEFINITIONS) {
            expect(getQidahenRuntimeRegionIdsForPrintedRegionId(region.id)).toEqual([region.id]);
        }
        expect(resolveQidahenPrimaryRuntimeRegionId('xuan-fu')).toBe('xuan-fu');
        expect(QIDAHEN_RUNTIME_REGION_BY_ID.get('city-region-24')).toMatchObject({ name: '宁远', mapRole: 'city', parentRegionId: 'city-region-19-liaoxi' });
        expect(QIDAHEN_RUNTIME_REGION_BY_ID.get('city-region-25')).toMatchObject({ mapRole: 'city', parentRegionId: 'city-region-28-jizhen' });
    });

    it('占领同一土地及两座城只计一片土地，朝鲜点位不混入霸权区域', () => {
        const core = QidahenDomain.setup(['0', '1', '2'], random);
        const selected = new Set(['city-region-19-liaoxi', 'jinzhou', 'city-region-24', 'city-region-18']);
        const regions = core.regions.map(region => ({ ...region, controller: selected.has(region.id) ? 'ming' as const : 'neutral' as const }));
        expect(countQidahenControlledRuntimeRegions(regions, 'ming')).toBe(1);
    });

    it('地图出兵数的前缀与正式部队选择顺序相同，不把另一兵种标成参战', () => {
        const core = QidahenDomain.setup(['0', '1', '2'], random);
        const region = core.regions.find(region => region.id === 'city-region-15')!;
        const expected = sortCompatPiecesForSelection(expandSpecialTroopStacksToCompatPieces(region.specialTroops)).map(piece => piece.id);
        const visible = core.mapTokens.filter(token => token.type === 'army' && token.regionId === region.id && token.location === 'field');
        expect(visible.map(token => token.pieceId)).toEqual(expected);
        expect(visible.map(token => token.troopIndex)).toEqual([1, 2, 3]);
    });
});
