import { QIDAHEN_RUNTIME_REGION_DEFINITIONS } from './mapGraph';
import { QIDAHEN_MAP_WIDTH as W, QIDAHEN_MAP_HEIGHT as H } from './mapRegions';
import type { QidahenMapToken, QidahenFactionId } from '../domain/types';
import type { PopulationPlacement, PopulationSite } from './populationLayout';
import {
    type CampaignLens,
    projectGround,
    campaignTerrain,
    type GroundPoint,
    PAD,
    STEP,
    COLS,
} from './campaignTerrain';
import { QIDAHEN_FORTIFICATION_GEOMETRY } from './fortificationGeometry';
import type { CampaignView } from './CampaignMap';

import { citySites, printedSeats } from './campaignAtlas';

const towns = [...printedSeats, ...citySites].map(({ x, y, scale }) => [x, y, scale]);

import { provinceArea } from './printedProvinces';

// 以原版图的实际地块面积分级。城镇从属于地区，不占据地块名称的层级。
function rank(region: (typeof QIDAHEN_RUNTIME_REGION_DEFINITIONS)[number]) {
    if (region.mapRole === 'city') return 3;
    if (region.mapRole === 'point') return 2;
    const area = provinceArea(region.id);
    return area >= 26000 ? 0 : area >= 13500 ? 1 : 2;
}

const gazetteer = [...QIDAHEN_RUNTIME_REGION_DEFINITIONS].sort(
    (a, b) => rank(a) - rank(b) || provinceArea(a.id) - provinceArea(b.id),
);

// 正交相机平移时所有投影的位移一致，不需要重做碰撞排布。
export function panCampaignLayout(layout: ReturnType<typeof campaignLayout>, lens: CampaignLens) {
    const dx = lens.x - W / 2,
        dy = lens.y - H / 2;
    if (dx === 0 && dy === 0) return layout;
    const c = Math.cos(lens.yaw),
        s = Math.sin(lens.yaw);
    const x = dx - (dx * c - dy * s),
        y = dy - (dx * s + dy * c) * Math.cos(lens.tilt);
    const shift = (p: GroundPoint) => ({ x: p.x + x, y: p.y + y });
    return {
        ...layout,
        labels: layout.labels.map((l) => ({ ...l, ...shift(l), left: l.left + x })),
        tokens: layout.tokens.map((t) => ({ ...t, x: t.x + x / W, y: t.y + y / H })),
        populations: layout.populations.map((p) => ({ ...p, point: shift(p.point), anchor: shift(p.anchor) })),
    };
}

// 沿用正式地区内部的候选点，避免用平面印刷地图的空位把兵摆在城楼、水面和墙顶。
// 地图、棋子、命中、战报共用这里给出的落脚点。狭区仍保留原有外置引线。
export function deployCampaignModels(
    source: readonly QidahenMapToken[],
    sites: ReadonlyMap<string, PopulationSite>,
    fixed: ReadonlySet<string>,
    callouts: readonly { tokenId: string; anchor: GroundPoint }[],
    ownership: readonly (string | null)[] | null,
) {
    const { rampart, water, z } = campaignTerrain();
    const armies = source
        .filter((t) => t.type === 'army')
        .map((t) => ({ id: t.id, x: t.x * W, y: t.y * H, r: (t.size ?? 30) * 0.54 }));
    const area = ({ x, y }: GroundPoint) => Math.round((x + PAD) / STEP) + COLS * Math.round((y + PAD) / STEP);
    const anchors = new Map(callouts.map((c) => [c.tokenId, c.anchor]));
    const placed = new Set<string>();
    const tokens = source.map((t) => {
        if (t.type !== 'army' || !t.regionId || (t.location === 'city' && !anchors.has(t.id)) || fixed.has(t.id))
            return t;
        const site = sites.get(t.regionId);
        const unit = armies.find((a) => a.id === t.id)!;
        const anchor = anchors.get(t.id);
        if (!site && !anchor) return t;
        const home = anchor ?? unit;
        // 只需基地中心落在本区。被纸面地名挤出的部队可回到狭长地块内。
        const points = anchor ? (site?.candidates.slice() ?? []) : (site?.candidates ?? []);
        if (anchor && ownership) {
            for (let y = Math.floor(home.y) - 48; y <= home.y + 48; y += 3)
                for (let x = Math.floor(home.x) - 48; x <= home.x + 48; x += 3)
                    if (x >= 0 && x < W && y >= 0 && y < H && ownership[y * W + x] === t.regionId)
                        points.push({ x, y });
        }
        function cost(p: GroundPoint) {
            const k = area(p);
            let penalty =
                Math.max(0, z[k] - 23) * 2 + Math.max(0, 9 - water[k]) * 7 + Math.max(0, unit.r + 4 - rampart[k]) * 8;
            for (const [cx, cy, s] of towns)
                penalty += Math.max(0, unit.r + 16 * s + 2 - Math.hypot(p.x - cx, (p.y - cy) * 1.1)) * 6;
            return penalty + Math.hypot(p.x - home.x, p.y - home.y) * 0.83;
        }
        let point: GroundPoint = unit,
            best = anchor ? Infinity : cost(unit);
        if (best < 3) return t;
        for (const p of points) {
            if (Math.abs(p.x - home.x) > 80 || Math.abs(p.y - home.y) > 80 || water[area(p)] < 1.2) continue;
            const score = cost(p);
            if (
                score >= best ||
                armies.some((a) => a !== unit && Math.hypot(p.x - a.x, (p.y - a.y) * 0.74) < unit.r + a.r + 3)
            )
                continue;
            point = p;
            best = score;
        }
        if (point === unit) return t;
        unit.x = point.x;
        unit.y = point.y;
        if (anchor) placed.add(t.id);
        return { ...t, x: point.x / W, y: point.y / H };
    });
    return { tokens, placed };
}

// 地表槽位和字牌投影不能混用。保留每枚人口的版图坐标，旋转、平移和排字都不搬动棋子。
export type CampaignPopulation = PopulationPlacement & {
    feet: GroundPoint[];
    radius: number;
};

function settlePopulation(
    placement: PopulationPlacement,
    ownership: readonly (string | null)[] | null,
    armies: readonly QidahenMapToken[],
) {
    const { water, rampart } = campaignTerrain();
    const home = placement.callout ? placement.anchor : placement.point;
    const count = placement.count ?? 1;
    const radius = count > 3 ? 7.1 : 8.6;
    const reach = 4.8 * Math.sqrt(95) + (count - 1) * radius * .73 + radius;
    const nearbyArmies = armies.filter(t =>
        Math.hypot(home.x - t.x * W, home.y - t.y * H) <= reach + (t.size ?? 30) * .57);
    const nearbyTowns = towns.filter(([x, y, s]) => Math.hypot(home.x - x, home.y - y) <= reach + 15 * s);
    let best = Infinity;
    let feet: GroundPoint[] = [];
    // 同一组共用地表方向。优先横排，狭长地区允许换向，避开调位后的部队、关城和水面。
    for (let k = 0; k < 96; k++) {
        const distance = 4.8 * Math.sqrt(k);
        if (distance >= best) break;
        const cx = home.x + Math.cos(k * 2.39996) * distance;
        const cy = home.y + Math.sin(k * 2.39996) * distance;
        for (const angle of count > 1 ? [0, .68, -.68, Math.PI / 2] : [0]) {
            let cost = distance + Math.abs(angle) * 5;
            const slots: GroundPoint[] = [];
            for (let i = 0; i < count && cost < best; i++) {
                const offset = (i - (count - 1) / 2) * radius * 1.46;
                const x = cx + Math.cos(angle) * offset;
                const y = cy + Math.sin(angle) * offset;
                const index = Math.round((x + PAD) / STEP) + COLS * Math.round((y + PAD) / STEP);
                if (ownership && ownership[Math.floor(y) * W + Math.floor(x)] !== placement.regionId) cost += 800;
                cost += Math.max(0, 6 - water[index]) * 10 + Math.max(0, 10 - rampart[index]) * 10;
                for (const t of nearbyArmies)
                    cost += Math.max(0, (t.size ?? 30) * .57 + radius - Math.hypot(x - t.x * W, y - t.y * H)) * 6;
                for (const [tx, ty, s] of nearbyTowns)
                    cost += Math.max(0, 15 * s + radius - Math.hypot(x - tx, y - ty)) * 5;
                slots.push({ x, y });
            }
            if (cost < best) {
                best = cost;
                feet = slots;
            }
        }
    }
    return { feet, radius };
}

export function campaignLayout(
    lens: CampaignLens,
    source: readonly QidahenMapToken[],
    population: readonly PopulationPlacement[],
    ownership: readonly (string | null)[] | null,
    view: CampaignView,
    priority: ReadonlySet<string>,
    selected?: string | null,
    allies: ReadonlyMap<string,QidahenFactionId> = new Map(),
) {
    const zoom = W / lens.width;
    const political = view === 'control';
    const full = zoom >= (political ? 1.4 : 1.68);
    const detail = (id: string) => zoom >= 2.25 || priority.has(id) || selected === id;
    // 多目标下令保留候选人口。远景用色块标归属，只给已选目标展开印章。
    const showSeal = (id: string) => id === selected || (!political && (zoom >= 2.8 || priority.has(id)));
    const tokens = source
        .filter((t) => t.type !== 'control' || !t.regionId || (!allies.has(t.regionId) && showSeal(t.regionId)))
        .map((t) => {
            const p = projectGround(lens, { x: t.x * W, y: t.y * H }, t.type === 'army' ? (t.size ?? 30) * 0.55 : 0);
            return { ...t, x: p.x / W, y: p.y / H };
        });
    const labels = [];
    const obstacles = tokens
        .filter((t) => t.type === 'army' || !t.regionId)
        .map((t) => ({ x: t.x * W, y: t.y * H, w: (t.size ?? 30) * 1.19, h: (t.size ?? 30) * 1.63 }));
    const scale = Math.min(1.12, Math.max(0.31, Math.pow(1 / zoom, 0.84)));
    const structures = towns.map(([x, y, s]) => ({ ...projectGround(lens, { x, y }, s * 5), w: s * 34, h: s * 33 }));
    // 斜看时墙身、敌台比地表向屏幕上方投出一段，优先让文字避开实体轮廓。
    for (const line of Object.values(QIDAHEN_FORTIFICATION_GEOMETRY)) {
        for (const [x, y] of line.points) structures.push({ ...projectGround(lens, { x, y }, 8), w: 18, h: 19 });
    }
    const armies = source.filter(t => t.type === 'army');
    const populations: CampaignPopulation[] = population
        .filter((p) => zoom >= 1.32 || detail(p.regionId))
        .map((p) => {
            const { feet, radius } = settlePopulation(p, ownership, armies);
            const point = { x: 0, y: 0 };
            for (const foot of feet) {
                const center = projectGround(lens, foot, radius);
                obstacles.push({ ...center, w: radius * 1.4, h: radius * 2.1 });
                point.x += center.x / feet.length;
                point.y += center.y / feet.length;
            }
            return { ...p, feet, radius, point, size: radius * 2, callout: false, anchor: projectGround(lens, p.anchor) };
        });
    const pinned = new Set(tokens.filter((t) => t.type === 'marker').map((t) => t.regionId));
    const { rampart } = campaignTerrain();
    // 人口落定后优先给关城和岛屿排字，其余地名再避让。
    const order = [...gazetteer].sort(
        (a, b) =>
            Number(b.mapRole === 'city') - Number(a.mapRole === 'city') ||
            Number(priority.has(b.id)) - Number(priority.has(a.id)),
    );
    const overlap = (x: number, y: number, w: number, h: number, rects: typeof obstacles) =>
        rects.reduce(
            (total, b) =>
                total +
                Math.max(0, (b.w + w) / 2 + 2 - Math.abs(x - b.x)) * Math.max(0, (b.h + h) / 2 + 2 - Math.abs(y - b.y)),
            0,
        );
    for (const region of order) {
        const center = region.center ?? region.seed;
        if (!center) continue;
        const tier = rank(region);
        const active = priority.has(region.id);
        if (!full && !detail(region.id) && !pinned.has(region.id) && !allies.has(region.id) && tier > (zoom >= 1.32 ? 2 : 1)) continue;
        const origin = projectGround(lens, center);
        const badges = tokens.filter((t) => t.type !== 'army' && t.regionId === region.id);
        const font = (active ? (region.mapRole === 'city' ? 13 : 16) : [18, 15.5, 13.5, 11.8][tier]) * scale;
        const name = region.id === 'city-region-28-jizhen' && (zoom >= 1.3 || active) ? '蓟镇·遵化' : region.name;
        const nameW = name.length * font * 1.13 + 4 * scale;
        const hasSeal=badges.some(t=>t.type==='control');
        const ally=allies.get(region.id);
        const flagWidth=ally?font*2.35:political&&!hasSeal?font*1.2:0;
        const w = nameW + flagWidth + badges.length * 16 * scale,
            h = Math.max(font * 1.33, 16 * scale);
        let best = { ...origin, score: Infinity };
        for (let k = 0; k < 135; k++) {
            const a = k * 2.39996,
                r = Math.sqrt(k) * 6.7;
            if (best.score <= r) break;
            // 候选点先在原版图上判定归属，再直接投影。逆投影只用于真实鼠标命中。
            const p = { x: center.x + Math.cos(a) * r, y: center.y + Math.sin(a) * r };
            const inside = ownership?.[Math.floor(p.y) * W + Math.floor(p.x)] === region.id;
            const { x, y } = projectGround(lens, p);
            const score = r + overlap(x, y, w, h, obstacles) * 3 + overlap(x, y, w, h, structures) * 0.31;
            if (score >= best.score) continue;
            const wallDistance = rampart[Math.round((p.y + PAD) / STEP) * COLS + Math.round((p.x + PAD) / STEP)];
            const cost =
                score +
                (region.mapRole === 'city' ? Math.max(0, origin.y - y) * 2 + Math.abs(origin.x - x) * 0.6 : 0) +
                (inside || !ownership || region.mapRole !== 'land' ? 0 : 90) +
                Math.max(0, 14 - wallDistance) * 1.9;
            if (cost < best.score) best = { x, y, score: cost };
        }
        obstacles.push({ ...best, w, h });
        const left = best.x - w / 2;
        badges.forEach((t, i) => {
            t.x = (left + (i * 16 + 8) * scale) / W;
            t.y = best.y / H;
            t.size = 14.5 * scale;
        });
        labels.push({
            id: region.id,
            name,
            role: region.mapRole,
            parentId: region.parentRegionId,
            tier,
            active,
            hasSeal, ally,
            x: left + badges.length * 16 * scale + flagWidth + nameW / 2,
            y: best.y,
            font,
            left,
            w,
            h,
        });
    }
    return { labels, tokens, populations, showRank: (id: string) => zoom >= 2.8 || detail(id) };
}
