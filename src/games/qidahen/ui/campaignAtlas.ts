import { QIDAHEN_RUNTIME_REGION_DEFINITIONS as districts } from './mapGraph';
import { QIDAHEN_MAP_WIDTH as W, QIDAHEN_MAP_HEIGHT as H } from './mapRegions';

import { provinceBorders } from './printedProvinces';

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
    { id: 'city-region-28-jizhen', name: '遵化', x: 546, y: 580, scale: 0.65, kind: 'fort' as const },
    ...seats.map((site) => ({ ...site, kind: 'seat' as const })),
    // 山海关本身由长城网格的终端关楼表示。
    ...citySites.filter((city) => city.id !== 'city-region-25').map((site) => ({ ...site, kind: 'fort' as const })),
];

const numbers = new Map(districts.map((r, i) => [r.id, i + 1]));
export const districtSlots = numbers.size + 1;
export const districtNumber = (id?: string | null) => (id ? (numbers.get(id) ?? 0) : 0);

// R 是正式地区索引，G 是到区界的距离，B 是朝鲜点间道路，A 是可单独检视的城镇。
// 按原版共边折线计算连续距离。所有权、悬停、命令均不重建它。
export function districtField(ownership: readonly (string | null)[]) {
    const data = new Uint8Array(W * H * 4);
    for (let p = 0; p < ownership.length; p++) {
        const id = districtNumber(ownership[p]);
        data[p * 4] = id;
        data[p * 4 + 1] = 255;
    }
    // 在共边附近按像素中心到线段的距离取样。着色器插值距离，业务命中仍精确到独立地区。
    for (const line of provinceBorders) {
        for (let i=2; i<line.length; i+=2) {
            const x0=line[i-2], y0=line[i-1], x1=line[i], y1=line[i+1];
            const dx=x1-x0, dy=y1-y0, length2=dx*dx+dy*dy;
            if (!length2) continue;
            const endX=Math.min(W,Math.max(x0,x1)+16);
            const endY=Math.min(H,Math.max(y0,y1)+16);
            for (let y=Math.max(0,Math.min(y0,y1)-16);y<endY;y++) {
                for (let x=Math.max(0,Math.min(x0,x1)-16);x<endX;x++) {
                    const k=(y*W+x)*4;
                    if (!data[k]) continue;
                    const u=x+.5-x0, v=y+.5-y0;
                    const t=Math.max(0,Math.min(1,(dx*u+dy*v)/length2));
                    const a=u-t*dx,b=v-t*dy;
                    data[k+1]=Math.min(data[k+1],Math.round(16*Math.sqrt(a*a+b*b)));
                }
            }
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
