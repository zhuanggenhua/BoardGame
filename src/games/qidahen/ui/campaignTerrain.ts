import { buildings, passSite } from './campaignAtlas';
import { QIDAHEN_FORTIFICATION_GEOMETRY } from './fortificationGeometry';

// 地图空间沿用规则蒙版像素，北为 -Y。每个采样点既是地形顶点也是拾取依据。
export const STEP = 2.5,
    PAD = 375,
    COLS = 807,
    ROWS = 659;
type Path = readonly number[];
// 渤海沿岸沿原版图 region-mask.png 的辽西、蓟镇、东江和登莱外缘取折点。
// 只有朝鲜三点以外的半岛及图外地貌需要另行补全。
const coast = [
    -800, -800, 2100, -800, 2100, 112, 1450, 188, 1310, 280, 1200, 338, 1140, 382, 1097, 415, 1107, 481, 1131, 512,
    1147, 570, 1194, 648, 1192, 695, 1150, 731, 1112, 758, 1077, 736, 1061, 689, 1040, 635, 994, 588, 1011, 550, 985,
    508, 995, 429, 973, 444, 964, 462, 929, 491, 925, 504, 896, 516, 874, 521, 885, 546, 864, 551, 844, 547, 831, 557,
    824, 579, 834, 597, 824, 604, 788, 599, 755, 614, 751, 597, 781, 571, 747, 550, 773, 514, 814, 472, 797, 451, 780,
    465, 749, 460, 730, 471, 735, 502, 710, 511, 726, 534, 709, 546, 690, 533, 667, 552, 654, 563, 645, 592, 629, 599,
    619, 618, 589, 611, 560, 630, 576, 652, 585, 662, 609, 671, 650, 665, 653, 698, 682, 729, 718, 693, 767, 667, 792,
    682, 817, 687, 871, 687, 857, 734, 819, 750, 788, 762, 769, 795, 729, 825, 788, 883, 848, 963, 924, 1050, 1104,
    1190, 1552, 1620, -800, 1620, -800, -800,
];
const rivers: Path[] = [
    [
        927, -450, 887, -40, 835, 32, 830, 90, 846, 148, 819, 212, 842, 264, 822, 309, 813, 360, 823, 385, 800, 424,
        790, 470,
    ],
    [440, -390, 489, -49, 572, 28, 618, 99, 691, 145, 732, 165, 764, 196, 811, 211, 840, 268],
    [1430, -10, 1121, 94, 1069, 194, 1047, 215, 969, 236, 942, 254, 862, 283, 838, 258],
    [1296, 235, 1167, 306, 1115, 354, 1054, 361, 1018, 419, 976, 479],
    [1070, 282, 994, 318, 909, 362, 823, 385],
    [148, 1004, 138, 834, 188, 631, 182, 565, 92, 542, 10, 516, -450, 498],
    [198, 567, 218, 519, 251, 465, 337, 402, 360, 331],
    [391, 955, 471, 869, 538, 787, 621, 742, 654, 702],
    [485, 514, 497, 592, 554, 631, 621, 659],
    [585, 321, 641, 376, 679, 455, 730, 508],
    [978, 507, 1043, 523, 1068, 552, 1051, 571, 992, 590],
];
const ranges: [number, number, Path][] = [
    [126, 91, [707, -420, 585, -40, 572, 115, 512, 275, 456, 402, 368, 486, 274, 547, 191, 615, -80, 702]],
    [74, 54, [431, 466, 487, 456, 562, 476, 626, 448, 690, 414, 769, 300]],
    [73, 66, [411, 546, 384, 650, 365, 703, 328, 814, 280, 1200]],
    [82, 57, [87, 470, 172, 453, 217, 447, 314, 417, 449, 343]],
    [104, 86, [1357, -300, 1133, 44, 1089, 172, 1072, 293, 1033, 347, 931, 448]],
    [82, 71, [1534, 41, 1280, 210, 1199, 285, 1109, 392, 1101, 480, 1142, 615, 1132, 734]],
    [37, 34, [934, 338, 886, 442, 860, 505, 763, 599]],
    [65, 43, [640, 856, 731, 772, 886, 694]],
    [98, 56, [41, -106, 86, 101, 175, 184, 238, 279, 343, 309]],
    [86, 70, [-134, 744, 12, 820, 214, 896, 319, 946, 415, 1056]],
    [75, 66, [702, -200, 863, -7, 985, 38, 1080, 133]],
];
function hash(x: number, y: number) {
    let n = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0;
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
export function noise(x: number, y: number) {
    const ix = Math.floor(x),
        iy = Math.floor(y);
    let u = x - ix,
        v = y - iy;
    u *= u * (3 - 2 * u);
    v *= v * (3 - 2 * v);
    return (
        (hash(ix, iy) * (1 - u) + hash(ix + 1, iy) * u) * (1 - v) +
        (hash(ix, iy + 1) * (1 - u) + hash(ix + 1, iy + 1) * u) * v
    );
}
export function smooth(a: number, b: number, x: number) {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
}
// 只在折线附近栅格化距离。河、岸和山脊共用相同的噪声扰动以避免规则直线。
function distanceField(paths: Path[], radius: number) {
    const field = new Float32Array(COLS * ROWS).fill(radius * radius);
    for (const line of paths)
        for (let k = 2; k < line.length; k += 2) {
            const ax = line[k - 2],
                ay = line[k - 1],
                bx = line[k],
                by = line[k + 1],
                dx = bx - ax,
                dy = by - ay,
                inv = 1 / (dx * dx + dy * dy);
            const left = Math.max(0, Math.floor((Math.min(ax, bx) - radius + PAD) / STEP)),
                right = Math.min(COLS - 1, (Math.max(ax, bx) + radius + PAD) / STEP);
            for (
                let j = Math.max(0, Math.floor((Math.min(ay, by) - radius + PAD) / STEP));
                j <= Math.min(ROWS - 1, (Math.max(ay, by) + radius + PAD) / STEP);
                j++
            ) {
                for (let i = left; i <= right; i++) {
                    const x = i * STEP - PAD - ax,
                        y = j * STEP - PAD - ay,
                        t = Math.max(0, Math.min(1, (dx * x + dy * y) * inv)),
                        id = j * COLS + i;
                    field[id] = Math.min(field[id], (x - dx * t) ** 2 + (y - dy * t) ** 2);
                }
            }
        }
    return field;
}
// 关内平原、口外草场和辽西驿路在远景就能分开。道路只用于地貌，不代表行动路线。
const postRoads = [
    [
        277, 592, 337, 570, 394, 555, 431, 583, 462, 609, 504, 621, 532, 599, 558, 561, 585, 551, 608, 537, 621, 515,
        656, 507, 683, 497, 700, 510, 717, 488, 748, 449, 775, 433, 808, 406, 850, 405, 897, 422, 936, 394, 949, 356,
        993, 305,
    ],
    [451, 748, 465, 692, 492, 669, 504, 621, 548, 629, 579, 651],
    [897, 422, 917, 391, 901, 349, 894, 297, 869, 229, 892, 187, 947, 178, 1001, 178, 1038, 153, 1010, 70],
    [993, 305, 1030, 263, 1014, 201, 1001, 178],
    [451, 748, 505, 773, 542, 784, 581, 807, 612, 818, 694, 778, 745, 741],
];
function buildTerrain() {
    const walls = distanceField(
        Object.values(QIDAHEN_FORTIFICATION_GEOMETRY).map((w) => w.points.flat()),
        80,
    );
    const roads = distanceField(postRoads, 15);
    const rampart = new Float32Array(walls.length);
    const road = new Float32Array(walls.length);
    const land = distanceField([coast], 90),
        river = distanceField(rivers, 54),
        ridge = new Float32Array(land.length);
    for (const [radius, height, line] of ranges) {
        const d = distanceField([line], radius);
        for (let i = 0; i < d.length; i++)
            if (d[i] < radius * radius) ridge[i] = Math.max(ridge[i], height * smooth(radius, 0, Math.sqrt(d[i])));
    }
    const z = new Float32Array(land.length),
        water = new Float32Array(land.length),
        wood = new Float32Array(land.length);
    for (let j = 0; j < ROWS; j++) {
        const y = j * STEP - PAD;
        const crossings: number[] = [];
        for (let k = 2; k < coast.length; k += 2)
            if (coast[k - 1] > y !== coast[k + 1] > y)
                crossings.push(
                    coast[k - 2] + ((y - coast[k - 1]) * (coast[k] - coast[k - 2])) / (coast[k + 1] - coast[k - 1]),
                );
        crossings.sort((a, b) => a - b);
        let c = 0;
        for (let i = 0; i < COLS; i++) {
            const x = i * STEP - PAD,
                id = j * COLS + i;
            while (c < crossings.length && crossings[c] < x) c++;
            const n = noise(x / 87, y / 87),
                b = noise(x / 39, y / 39),
                m = noise(x / 15, y / 15),
                f = noise(x / 5, y / 5);
            const shore =
                Math.max((c % 2 ? 1 : -1) * Math.sqrt(land[id]), 11 - Math.hypot((x - 863) * 0.76, y - 523)) +
                (m - 0.5) * 5 +
                (f - 0.5) * 3;
            const r = Math.sqrt(river[id]) + (m - 0.5) * 6 + (f - 0.5) * 2 - (x < 255 ? 3.5 : 2.35);
            const d = Math.min(r, shore);
            water[id] = Math.min(shore, r * 3);
            const h =
                ridge[
                    Math.max(
                        0,
                        Math.min(ridge.length - 1, id + Math.round((b - 0.5) * 14) + Math.round((m - 0.5) * 9) * COLS),
                    )
                ];
            const folds =
                0.48 * (1 - Math.abs(b * 2 - 1)) +
                0.31 * (1 - Math.abs(m * 2 - 1)) +
                0.15 * (1 - Math.abs(f * 2 - 1)) +
                0.06 * hash(i, j);
            const level =
                5 + 10 * n + 3 * b + n ** 3 * (6 * m + 6 * b) + h * (0.09 + folds ** 2 * 0.92) * (0.72 + n * 0.55);
            // 河岸的最大坡度只约束近水区域。距离场有有限半径，不能把截断距离当成全局海拔上限。
            const valley = level * (0.2 + 0.8 * smooth(0, 30, d));
            const bank = d * 2.15 + level * smooth(15, 28, d);
            z[id] = d < 0 ? Math.max(-7, d) : Math.min(valley, bank);
            wood[id] = 0.43 * noise((x + 345) / 62, y / 59) + 0.32 * m + 0.25 * f + smooth(170, 1010, x) * 0.19;
        }
    }
    // 消除狭窄高频山刺，保留流域分界。近景的山坡与远处投影都用这份高程。
    const erosion = z.slice();
    for (let j = 1; j < ROWS - 1; j++)
        for (let i = 1; i < COLS - 1; i++) {
            const k = i + j * COLS;
            if (water[k] < 4 || z[k] < 18) continue;
            const adjacent = (erosion[k - 1] + erosion[k + 1] + erosion[k - COLS] + erosion[k + COLS]) / 4;
            z[k] = erosion[k] * 0.39 + adjacent * 0.61;
        }
    // 城墙内外留出阶地，不让山脊穿过屋檐，河岸以下仍保留水道。
    for (const { x: cx, y: cy, scale: s } of buildings) {
        const ix = Math.round((cx + PAD) / STEP),
            iy = Math.round((cy + PAD) / STEP);
        const level = Math.max(6, Math.min(23, z[iy * COLS + ix]));
        for (let y = -24; y <= 24; y++)
            for (let x = -24; x <= 24; x++) {
                const id = (iy + y) * COLS + ix + x;
                const blend = 1 - smooth(13, 32, (Math.hypot(x, y * 1.18) * STEP) / s);
                if (water[id] > 1) z[id] += (level - z[id]) * blend * smooth(1, 6, water[id]);
                wood[id] *= 1 - blend;
            }
    }
    // 地貌分为远处山系、长城脊线、河谷和城下开阔地。低频起伏承接墙道，坡上保留树带。
    for (let k = 0; k < z.length; k++) {
        const x = (k % COLS) * STEP - PAD,
            y = Math.floor(k / COLS) * STEP - PAD;
        const pass = Math.hypot(x - passSite.x, y - passSite.y);
        const d = Math.min(Math.sqrt(walls[k]), Math.max(0, pass - 8));
        rampart[k] = d;
        const way = Math.sqrt(roads[k]) + (noise(x / 18, y / 18) - 0.5) * 3 + (noise(x / 6, y / 6) - 0.5) * 0.65;
        road[k] = way;
        const ridgeHeight = 17 + 11 * noise(x / 57, y / 64) + 4 * Math.sin(x / 23 + y / 31) + 6 * noise(x / 33, y / 30);
        const crest = 12 + (ridgeHeight - 12) * smooth(14, 53, pass);
        const shoulder = (crest + 2.5) * (1 - smooth(4, 43, d)) + 8 * smooth(6, 37, d);
        const influence = 1 - smooth(6, 43, d);
        const hinterland = smooth(410, 548, y) * smooth(775, 590, x);
        const upland = 1 - smooth(355, 540, y);
        const countryside = 1 - 0.47 * smooth(18, 40, z[k]) + 0.16 * upland;
        const slope = z[k] * Math.min(1, countryside);
        // 燕山主峰高于近侧防线，保留前坡对谷地的遮挡。
        const farPeak = 1 - smooth(14, 64, Math.hypot(x - 448, y - 426));
        const natural = Math.max(slope, z[k] * farPeak);
        // 宽河谷在防线下方收窄并保持水面，河岸两侧自然过渡到墙脚。
        const bankDistance = Math.min(Math.sqrt(river[k]), Math.sqrt(land[k]) * 1.5);
        const valleyFloor = 3 + Math.max(0, bankDistance - 3) * 0.57;
        const bank = Math.min(shoulder, valleyFloor);
        z[k] = natural * (1 - influence) + bank * influence;
        if (d < 6 && bankDistance < 5) z[k] = Math.min(z[k], Math.max(0, water[k] * 0.67));
        wood[k] =
            (wood[k] * 0.81 + 0.19 * noise(x / 42, y / 39) - 0.05 * hinterland + 0.115 * (1 - smooth(18, 47, d))) *
            smooth(6, 17, d) *
            smooth(0.75, 6, way);
    }
    // 海面顶点与 GPU 采用同一截断顺序，海岸拾取不会穿进三角形下方。
    for (let k = 0; k < z.length; k++) z[k] = Math.max(0, z[k]);
    function altitude(x: number, y: number) {
        const a = Math.max(0, Math.min(COLS - 1.001, (x + PAD) / STEP)),
            b = Math.max(0, Math.min(ROWS - 1.001, (y + PAD) / STEP)),
            ix = Math.floor(a),
            iy = Math.floor(b),
            u = a - ix,
            v = b - iy,
            id = ix + iy * COLS;
        return Math.max(
            0,
            u + v < 1
                ? z[id] * (1 - u - v) + z[id + 1] * u + z[id + COLS] * v
                : z[id + 1 + COLS] * (u + v - 1) + z[id + 1] * (1 - v) + z[id + COLS] * (1 - u),
        );
    }
    return { z, water, wood, altitude, rampart, road };
}
let grid: ReturnType<typeof buildTerrain> | undefined;
export const campaignTerrain = () => (grid ??= buildTerrain());

export type GroundPoint = { x: number; y: number };
export type Orbit = { yaw: number; tilt: number };
export const initialOrbit: Orbit = { yaw: 0, tilt: 0.85 };
export type CampaignLens = GroundPoint & Orbit & { width: number; height: number };
// 拖动量、惯性速度和滚轮锚点在屏幕上定义，世界边界则在未旋转的地图空间裁定。
export function cameraPan(position: GroundPoint, center: GroundPoint, orbit: Orbit, inverse: boolean) {
    const dx = position.x - center.x,
        dy = position.y - center.y;
    const c = Math.cos(orbit.yaw),
        s = Math.sin(orbit.yaw),
        t = Math.cos(orbit.tilt);
    return inverse
        ? { x: center.x + c * dx + (s * dy) / t, y: center.y - s * dx + (c * dy) / t }
        : { x: center.x + c * dx - s * dy, y: center.y + (s * dx + c * dy) * t };
}

export function projectGround(lens: CampaignLens, p: GroundPoint, lift = 0) {
    const dx = p.x - lens.x,
        dy = p.y - lens.y,
        co = Math.cos(lens.yaw),
        si = Math.sin(lens.yaw);
    return {
        x: lens.x + co * dx - si * dy,
        y:
            lens.y +
            (si * dx + co * dy) * Math.cos(lens.tilt) -
            (campaignTerrain().altitude(p.x, p.y) + lift - 10) * Math.sin(lens.tilt),
    };
}
// 自上而下求视线与三角网格的第一个交点。陡崖会遮住后面的谷地。
export function pickGround(lens: CampaignLens, p: GroundPoint) {
    const dx = p.x - lens.x,
        dy = p.y - lens.y,
        co = Math.cos(lens.yaw),
        si = Math.sin(lens.yaw),
        ct = Math.cos(lens.tilt),
        st = Math.sin(lens.tilt);
    const { altitude } = campaignTerrain();
    const ray = (h: number) => {
        const t = (dy + (h - 10) * st) / ct;
        return { x: lens.x + dx * co + t * si, y: lens.y - dx * si + t * co };
    };
    let hi = 160,
        lo = 0;
    for (let h = hi; h > 0; h -= 1) {
        const { x, y } = ray(h);
        if (altitude(x, y) >= h) {
            lo = h;
            break;
        }
        hi = h;
    }
    for (let k = 0; k < 9; k++) {
        const h = (hi + lo) / 2,
            { x, y } = ray(h);
        if (altitude(x, y) < h) hi = h;
        else lo = h;
    }
    return ray(lo);
}
