import { QIDAHEN_RUNTIME_REGION_DEFINITIONS as districts } from './mapGraph';
import { QIDAHEN_MAP_WIDTH as W, QIDAHEN_MAP_HEIGHT as H } from './mapRegions';
import occlusions from '../data/printed-map-occlusions.json' with { type: 'json' };

// 原版图上的三处红边地名只是地标。胜负、首都归属和场景变化由规则层负责。
const seats = [
    { name: '北京', x: 514, y: 641, scale: 0.98 },
    { name: '白城', x: 546, y: 398, scale: 0.8 },
    { name: '赫图阿拉', x: 989, y: 337, scale: 0.88 },
] as const;
export const printedSeats = seats;
export const citySites = districts.flatMap((region) => {
    if (region.mapRole !== 'city' || !region.markerBounds) return [];
    const b = region.markerBounds;
    return [
        {
            id: region.id,
            name: region.name,
            x: b.left + b.width / 2,
            y: b.top + b.height / 2,
            scale: region.id === 'city-region-25' ? 1.04 : region.id === 'song-jin' ? 0.49 : 0.65,
        },
    ];
});
export const passSite = citySites.find((site) => site.id === 'city-region-25')!;
export const buildings = [
    ...seats.map((site) => ({ ...site, kind: 'seat' as const })),
    // 山海关本身由长城网格的终端关楼表示。
    ...citySites.filter((city) => city.id !== 'city-region-25').map((site) => ({ ...site, kind: 'fort' as const })),
];

const numbers = new Map(districts.map((r, i) => [r.id, i + 1]));
export const districtNumber = (id?: string | null) => (id ? (numbers.get(id) ?? 0) : 0);

// R 是正式地区索引，G 是到区界的距离，B 是朝鲜点间道路，A 是可单独检视的城镇。
// 这张表只在原始 mask 改变时生成。所有权、悬停、命令均不重建它。
export function districtField(ownership: readonly (string | null)[]) {
    const data = new Uint8Array(W * H * 4);
    const balin = districtNumber(occlusions.regionId);
    for (let p = 0; p < ownership.length; p++) {
        const id = districtNumber(ownership[p]);
        data[p * 4] = id;
        data[p * 4 + 1] = 255;
    }
    // 印刷年表、轮盘及计分栏的空洞不属于行政边界。保留原图不可点击范围。
    const print = new Uint8Array(W * H);
    for (const rect of occlusions.rectangles)
        for (let y = rect.top; y <= rect.bottom; y++) print.fill(1, y * W + rect.left - 2, y * W + rect.right + 3);
    for (let y = 72; y <= 357; y++)
        for (let x = 100; x <= 385; x++) {
            if ((x - 242.5) ** 2 + (y - 214.5) ** 2 < 142 ** 2) print[y * W + x] = 1;
        }
    for (let y = 1; y < H - 1; y++)
        for (let x = 1; x < W - 1; x++) {
            const p = y * W + x,
                k = p * 4,
                id = data[k];
            if (!id) continue;
            if (x < 12 || x > W - 13 || y < 12 || y > H - 13) continue;
            if (data[k - 4] === id && data[k + 4] === id && data[k - 4 * W] === id && data[k + 4 * W] === id) continue;
            if (id === balin && (print[p] || print[p - 1] || print[p + 1] || print[p - W] || print[p + W])) continue;
            if (y > 826 && x > 172 && x < 444 && (!data[k + 4 * W] || !data[k - 4 * W] || !data[k + 4] || !data[k - 4]))
                continue;
            if (y > 839 && x < 450) continue;
            if (x > 551 && x < 748 && y > 818 && (!data[k + 4 * W] || !data[k - 4 * W] || !data[k + 4] || !data[k - 4]))
                continue;
            data[k + 1] = 0;
        }
    // 两次扫描求倒角距离，沿原始像素边缘向内晕染。
    for (const dir of [1, -1]) {
        const stride = dir * 4,
            row = stride * W;
        for (let t = W + 1; t < W * H - W - 1; t++) {
            const k = (dir === 1 ? t : W * H - t - 1) * 4 + 1;
            if (!data[k - 1]) continue;
            data[k] = Math.min(
                data[k],
                data[k - stride] + 16,
                data[k - row] + 16,
                data[k - row - stride] + 23,
                data[k - row + stride] + 23,
            );
        }
    }
    for (const r of districts) {
        if (r.mapRole === 'city' && r.markerBounds) {
            const b = r.markerBounds;
            for (let y = b.top; y < b.top + b.height; y++)
                for (let x = b.left; x < b.left + b.width; x++) data[(y * W + x) * 4 + 3] = districtNumber(r.id);
        }
        if (r.mapRole !== 'point' || !r.seed) continue;
        const { x, y } = r.seed;
        for (const other of districts) {
            if (other.mapRole !== 'point' || other.id >= r.id || !r.adjacentRegionIds.includes(other.id) || !other.seed)
                continue;
            const dx = other.seed.x - x,
                dy = other.seed.y - y,
                length = Math.hypot(dx, dy);
            for (let j = Math.min(0, dy) - 2; j <= Math.max(0, dy) + 2; j++)
                for (let i = Math.min(0, dx) - 2; i <= Math.max(0, dx) + 2; i++) {
                    const q = (dx * i + dy * j) / length;
                    const distance = Math.abs(dx * j - dy * i) / length;
                    if (q > 18 && q < length - 18 && q % 9 < 6 && distance < 2.3)
                        data[((y + j) * W + x + i) * 4 + 2] = Math.round(255 * (1 - distance / 2.3));
                }
        }
    }
    return data;
}
