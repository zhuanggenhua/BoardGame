import { Color } from 'three';
import { passSite } from './campaignAtlas';
import { campaignTerrain, noise } from './campaignTerrain';
import { QIDAHEN_FORTIFICATION_GEOMETRY } from './fortificationGeometry';

type Position = [number, number, number];
type Frame = (x: number, y: number, z: number) => Position;
type WallLine = readonly (readonly [number, number])[];
type MeshData = { vertices: number[]; colors: number[]; indices: number[] };

// 局部坐标为沿城道、朝左、向上，正面在 -Y。关楼、垛口和砖面共用一个网格。
function localFrame(frame: Frame, x: number, y: number, z: number, angle = 0): Frame {
    const u = Math.cos(angle),
        v = Math.sin(angle);
    return (a, b, h) => frame(x + a * u - b * v, y + a * v + b * u, z + h);
}

export function buildGreatWall(ruins: Set<string>): MeshData {
    const vertices: number[] = [],
        colors: number[] = [],
        indices: number[] = [];
    const palette = new Map<number, Color>();
    function quad(a: Position, b: Position, c: Position, d: Position, tint: number, light = 1, upper = light) {
        const n = vertices.length / 3;
        vertices.push(...a, ...b, ...c, ...d);
        indices.push(n, n + 1, n + 2, n, n + 2, n + 3);
        let rgb = palette.get(tint);
        if (!rgb) {
            rgb = new Color(tint);
            palette.set(tint, rgb);
        }
        for (const value of [light, light, upper, upper]) colors.push(rgb.r * value, rgb.g * value, rgb.b * value);
    }

    // 用同一块四边形的双线性坐标砌错缝石砖，砖面自然跟随两端坡度。
    function ashlar(a: Position, b: Position, c: Position, d: Position, count: number, shade = 1) {
        const mix = (p: Position, q: Position, t: number): Position => [
            p[0] + (q[0] - p[0]) * t,
            p[1] + (q[1] - p[1]) * t,
            p[2] + (q[2] - p[2]) * t,
        ];
        const rows = 6;
        const rowAt = (t: number) => {
            const l = mix(a, d, t),
                r = mix(b, c, t);
            return (u: number) => mix(l, r, u);
        };
        for (let i = 0; i < rows; i++) {
            const bottom = rowAt(i / rows),
                top = rowAt((i + 1) / rows);
            for (let j = i % 2 ? -0.5 : 0; j < count; j++) {
                const start = Math.max(0, j / count),
                    end = Math.min(1, (j + 1) / count);
                const p = bottom(start);
                const age = noise(p[0] * 1.73 + i * 0.43, p[1] * 1.7 + i * 2.35);
                const light = shade * (0.78 + age * 0.41) * (i === 0 ? 0.61 : i === 1 ? 0.84 : 1);
                quad(p, bottom(end), top(end), top(start), i === 0 ? 0x8b8778 : 0xada99d, light * 0.83, light);
            }
        }
    }

    // 石台底部收分，四面有独立的阴阳面，底面埋入地形。
    function block(
        f: Frame,
        w: number,
        d: number,
        z: number,
        top: number,
        tint: number,
        flare = 0,
        cap = tint,
        stone = false,
    ) {
        const a = w / 2,
            b = d / 2;
        const ring = (x: number, y: number, h: number) => [f(-x, -y, h), f(x, -y, h), f(x, y, h), f(-x, y, h)];
        const foot = ring(a + flare, b + flare, z),
            rim = ring(a, b, top);
        for (let i = 0; i < 4; i++) {
            const j = (i + 1) % 4;
            if (stone)
                ashlar(
                    foot[i],
                    foot[j],
                    rim[j],
                    rim[i],
                    Math.round((i % 2 ? d : w) / 2.59),
                    (i % 2 ? 0.88 : 1) * (z < 0 ? 0.53 : 1),
                );
            else quad(foot[i], foot[j], rim[j], rim[i], tint, i % 2 ? 0.85 : 1);
        }
        quad(rim[0], rim[1], rim[2], rim[3], cap);
    }

    // 拱券的内侧留暗边，洞口用后退的深色面和石质弧形窗楣表现。
    function arch(face: Frame, r: number, spring: number, gate = false) {
        const arc = (a: number, width: number, y: number) =>
            face(-Math.cos(a) * width, y, spring + Math.sin(a) * width);
        const stone = gate ? 0xc4b594 : 0x8b897a;
        const inset = gate ? 0.52 : 0.15,
            thick = r * (gate ? 0.24 : 0.31);
        function course(a: Position, b: Position, c: Position, d: Position, index: number) {
            quad(a, b, c, d, stone, index % 2 ? 0.85 : 1);
        }
        for (const side of [-1, 1]) {
            const x = side * r,
                outside = side * (r + thick);
            const lo = Math.min(x, outside),
                hi = Math.max(x, outside);
            course(face(lo, -inset, 0), face(hi, -inset, 0), face(hi, -inset, spring), face(lo, -inset, spring), 0);
            const front = side > 0 ? -inset : 0,
                back = side > 0 ? 0 : -inset;
            quad(face(x, back, 0), face(x, front, 0), face(x, front, spring), face(x, back, spring), 0x3a3931);
        }
        quad(face(-r, 0, 0), face(r, 0, 0), face(r, 0, spring), face(-r, 0, spring), 0x191b1b);
        const divisions = gate ? 10 : 4;
        for (let j = 0; j < divisions; j++) {
            const a = (j * Math.PI) / divisions,
                b = ((j + 1) * Math.PI) / divisions;
            const l = arc(a, r, -inset),
                h = arc(b, r, -inset);
            course(l, h, arc(b, r + thick, -inset), arc(a, r + thick, -inset), j);
            quad(arc(a, r, 0), arc(b, r, 0), h, l, 0x45443a);
            quad(
                face(-r * Math.cos(a), 0, spring - 0.01),
                face(-r * Math.cos(b), 0, spring - 0.01),
                arc(b, r, 0),
                arc(a, r, 0),
                0x191b1b,
            );
        }
        if (gate) {
            block(localFrame(face, 0, -0.08, 0), r * 1.48, 0.12, 0, spring + 0.4, 0x76321e);
            for (const side of [-1, 1]) {
                block(localFrame(face, side * r * 0.33, -0.19, 0), r * 0.43, 0.06, 0.48, spring, 0xffa739);
                block(localFrame(face, side * r * 0.33, -0.24, 0), 0.12, 0.08, 0.48, spring, 0x4c241a);
                for (const z of [1.05, 3.7])
                    block(localFrame(face, side * r * 0.33, -0.25, 0), r * 0.48, 0.06, z, z + 0.16, 0x692819);
            }
        }
    }

    // 四坡屋顶采用三道折坡，脊角比檐心抬高。窄端也有独立的瓦面。
    function roof(f: Frame, w: number, d: number, h: number, grand: boolean) {
        const ridge = (w - d * 0.75) / 2;
        const tile = grand ? 0x2e5155 : 0x414d4c,
            edge = grand ? 0x82998c : 0x75817b;
        for (let i = 0; i < 4; i++) {
            const side = localFrame(f, 0, 0, 0, (i * Math.PI) / 2);
            const a = i % 2 ? d / 2 : w / 2,
                b = i % 2 ? w / 2 : d / 2;
            const x = i % 2 ? 0.1 : ridge,
                y = i % 2 ? ridge : 0.1;
            function slope(t: number, k: number, lift: number) {
                const rise = Math.pow(Math.abs(t), 5) * 0.43 * (1 - k);
                return side(t * (a + (x - a) * k), -b + (b - y) * k, h * (lift + rise));
            }
            const div = (i % 2 ? 4 : 8) * (grand ? 3 : 1);
            for (let j = 0; j < div; j++) {
                const l = (2 * j) / div - 1,
                    r = (2 * (j + 1)) / div - 1;
                const band = (s: number, z: number, e: number, u: number, tint: number, shade = 1) =>
                    quad(slope(l, s, z), slope(r, s, z), slope(r, e, u), slope(l, e, u), tint, shade);
                band(0, -0.16, 0, -0.035, grand ? 0x8d4228 : 0x4c3628);
                band(0, -0.035, 0, 0.05, edge);
                const bar = j === 0 || j === div - 1;
                band(0, 0.05, 0.5, 0.36, bar ? edge : tile, j % 2 ? 1 : 0.72);
                band(0.5, 0.36, 1, 1, bar ? edge : tile, j % 2 ? 0.88 : 0.64);
            }
        }
        block(f, 2 * ridge + 0.9, 0.46, h - 0.15, h + 0.24, edge);
        if (grand)
            for (const side of [-1, 1])
                block(localFrame(f, side * (ridge + 0.3), 0, 0), 0.38, 0.5, h + 0.2, h + 0.86, 0xba9351, 0.12);
    }

    function pavilion(f: Frame, w: number, d: number, h: number, grand: boolean) {
        block(f, w, d, 0, h, 0x422921);
        for (let i = 0; i < 4; i++) {
            const face = localFrame(f, 0, 0, 0, (i * Math.PI) / 2);
            const a = i % 2 ? d : w,
                b = (i % 2 ? w : d) / 2;
            const bays = grand ? (i % 2 ? 3 : 5) : 3;
            for (let j = 0; j < bays; j++) {
                const x = ((j + 0.5) / bays - 0.5) * a;
                block(
                    localFrame(face, x, -b, 0),
                    (a / bays) * 0.62,
                    0.12,
                    h * 0.18,
                    h * 0.8,
                    grand ? (j % 2 ? 0xda8838 : 0xffcd74) : 0x211d19,
                );
                if (grand) {
                    block(localFrame(face, x, -b - 0.1, 0), 0.12, 0.1, h * 0.18, h * 0.8, 0x572620);
                    block(localFrame(face, x, -b - 0.1, 0), (a / bays) * 0.62, 0.1, h * 0.59, h * 0.63, 0x572620);
                }
            }
            if (grand)
                for (let j = 0; j <= bays; j++) {
                    block(localFrame(face, (j / bays - 0.5) * a, -b - 0.2, 0), 0.4, 0.4, 0, h, 0xc34023);
                }
        }
        block(f, w + 1, d + 1, h - 0.42, h, grand ? 0xb66c34 : 0x7b5b3e);
        roof(localFrame(f, 0, 0, h), w * 1.38, d * 1.48, d * 0.34, grand);
    }

    function banner(f: Frame, height: number) {
        block(f, 0.25, 0.25, 0, height, 0x482817);
        block(f, 0.32, 0.32, height, height + 0.7, 0xe5ac42, 0.14);
        const cloth = (j: number, z: number) => {
            const notch = j === 8 && z === -1.62 ? 1.25 : 0;
            return f(
                j * 0.83 - notch,
                Math.sin(j * 0.91 + z * j * 0.035) * 0.72,
                height - 0.38 + 0.36 * Math.sin(j * 0.88) - j * 0.05 + z,
            );
        };
        const folds = [-3.25, -3.04, -1.62, -0.21, 0];
        for (let i = 0; i < 8; i++) {
            for (let j = 0; j < folds.length - 1; j++) {
                const a = cloth(i, folds[j]),
                    b = cloth(i + 1, folds[j]),
                    c = cloth(i + 1, folds[j + 1]),
                    d = cloth(i, folds[j + 1]);
                const color = j === 0 || j === 3 ? 0xe5a234 : 0xdb3019;
                quad(a, b, c, d, color);
                quad(b, a, d, c, color);
            }
        }
    }

    // 马面与敌楼用同一基座。普通敌楼三拱窗，远处分散设置铺房；东侧主关单独抬高。
    function tower(frame: Frame, size: number, pass: boolean, hut: boolean, flag: boolean, ruined: boolean) {
        const f: Frame = (x, y, z) => frame(x * size, y * size, z * size);
        const w = pass ? 22 : 11,
            d = pass ? 15 : 10;
        const bed = (-1 - frame(0, 0, 0)[2]) / size;
        if (ruined) {
            block(f, w, d, bed, 2.8, 0x6c6558, 0.9, 0x4d473e);
            for (const side of [-1, 1]) {
                block(
                    localFrame(f, -side * w * 0.31, side * d * 0.25, 0),
                    w * 0.28,
                    d * 0.42,
                    2.75,
                    side > 0 ? 4.5 : 6.1,
                    0x4d4841,
                    0.45,
                    0x7b7060,
                );
            }
            return;
        }
        block(f, w + 0.5, d + 0.5, bed, 1.3, 0x706a5c, 0.65, 0x756e62, true);
        block(f, w, d, 1.3, 8.65, 0x9e9786, 0.25, 0xaca393, true);
        block(f, w + 0.6, d + 0.6, 8.65, 9.25, 0x706c5f, 0, 0xb3a991);
        if (pass) {
            for (const orientation of [0, Math.PI]) {
                const gate = localFrame(f, 0, 0, 0, orientation);
                arch(localFrame(gate, 0, -d / 2 - 0.33, 0.12), 2.68, 4.37, true);
                const flank = localFrame(gate, w / 2, 0, 0, Math.PI / 2);
                for (const side of [-1, 1]) {
                    block(localFrame(gate, side * 7.3, -d / 2, 0), 3.28, 1.75, -5, 9.23, 0x928c7c, 0.61);
                    block(localFrame(gate, side * 7.3, -d / 2, 0), 3.6, 2.3, 9.23, 9.59, 0xc0b59d);
                    arch(localFrame(gate, side * 7.3, -d / 2 - 1.21, 4.97), 0.51, 1.83);
                    arch(localFrame(flank, side * 4.22, -0.24, 5.04), 0.51, 1.53);
                    block(localFrame(gate, side * 4.23, -d / 2 - 0.45, 0), 0.56, 0.5, 5.53, 6.75, 0xffae39);
                    block(localFrame(gate, side * 4.23, -d / 2 - 0.45, 0), 0.66, 0.64, 6.75, 6.97, 0x693a24, 0.12);
                }
            }
        }
        const crown = pass ? 10.2 : 14.4;
        if (!pass) {
            block(f, w - 0.25, d - 0.25, 9.25, 13.7, 0xbdb49e);
            for (let i = 0; i < 4; i++) {
                const face = localFrame(f, 0, 0, 0, (i * Math.PI) / 2);
                const y = -(i % 2 ? w : d) / 2 + 0.085;
                if (i % 2) arch(localFrame(face, 0, y, 9.26), 0.91, 2.22);
                for (const x of i % 2 ? [-3.14, 3.14] : [-3.25, 0, 3.25]) arch(localFrame(face, x, y, 10), 0.73, 1.85);
            }
            block(f, w, d, 13.7, 14.01, 0x6b675e);
        }
        block(f, w + 0.6, d + 0.6, pass ? 9.25 : 14.01, crown, 0xc6bda7, 0, 0x6a655a);
        for (let i = 0; i < 4; i++) {
            const face = localFrame(f, 0, 0, 0, (i * Math.PI) / 2);
            const span = (i % 2 ? d : w) - 0.38,
                y = -(i % 2 ? w : d) / 2 + 0.19;
            const n = Math.round(span / 2.62);
            block(localFrame(face, 0, y, 0), span + 0.91, 0.91, crown, crown + 0.56, 0xb6ad98);
            for (let j = 0; j < n; j++) {
                block(
                    localFrame(face, -span / 2 + 0.3 + (j * span) / n, y, 0),
                    1.58,
                    0.94,
                    crown + 0.56,
                    crown + 1.6,
                    0xb2aa96,
                    0,
                    0xd7cdb6,
                );
            }
        }
        if (pass) {
            block(f, 15.5, 9.6, crown, 11.75, 0x867766, 0.38, 0xa49a87);
            pavilion(localFrame(f, 0, 0, 11.74), 14.5, 8.6, 3.54, true);
            pavilion(localFrame(f, 0, 0, 16.18), 10.85, 6.6, 4.09, true);
            for (const side of [-1, 1]) banner(localFrame(f, side * 9, -5.5, crown, 0.32), side < 0 ? 15.2 : 18.35);
        } else {
            if (hut) pavilion(localFrame(f, 0, 0, crown), 5.6, 3.75, 2.18, false);
            if (flag) banner(localFrame(f, 3.45, -2.74, crown, 0.12), 8.8);
        }
    }

    const { altitude } = campaignTerrain();
    function buildLine(points: WallLine, outer: boolean, ruined: boolean) {
        const scale = outer ? 1 : 0.84;
        const path: Position[] = [];
        // 每段按垛距细分；首尾共用同一个断面，避免山脊转向时把两段城墙劈开。
        const stations = outer
            ? [0, 3, 6, 8, 11, 13, 17, 21, 24, 27, 30, 32, eastJunction, 39, 43, 47, points.length - 1]
            : [3, 6, 9, 12, 14, 16, 19];
        const posts: number[] = [];
        points.forEach(([x, y], i) => {
            if (stations.includes(i)) posts.push(path.length);
            const [x1, y1] = points[i + 1] ?? [x, y];
            const n = i === points.length - 1 ? 1 : Math.round(Math.hypot(x1 - x, y1 - y) / (3.14 * scale));
            for (let j = 0; j < n; j++) {
                const px = x + ((x1 - x) * j) / n,
                    py = y + ((y1 - y) * j) / n;
                path.push([px, -py, altitude(px, py)]);
            }
        });

        function angle(i: number) {
            const a = path[i],
                b = path[i + 1];
            return Math.atan2(b[1] - a[1], b[0] - a[0]);
        }

        // 转弯处按角平分线求两侧砖面的交点；墙脚埋入山体，墙头只跟随脊线的大起伏。
        const profile = path.map(([, , ground], i) => {
            // 山谷中沿墙道前后各采样四垛，避免垛口单独突降。断面两脚伸入海平面以下。
            let sum = ground * 5;
            for (let j = 1; j <= 4; j++)
                sum += (5 - j) * (path[Math.max(i - j, 0)][2] + path[Math.min(i + j, path.length - 1)][2]);
            return sum / 25;
        });
        // 敌楼内的城道必须水平，沿两端坡道过渡，避免楼窗被墙面截断。
        for (const index of posts) {
            const pad = profile[index];
            for (let i = Math.max(0, index - 4); i <= Math.min(index + 4, profile.length - 1); i++) {
                const weight = Math.min(1, (5 - Math.abs(i - index)) / 3);
                profile[i] += (pad - profile[i]) * weight;
            }
        }
        const sections = path.map(([x, y], i) => {
            const before = angle(Math.max(i - 1, 0)),
                after = angle(Math.min(i, path.length - 2));
            const yaw = (before + after) / 2,
                miter = scale / Math.cos((after - before) / 2);
            const foot = profile[i];
            const height = ruined ? 0.44 + noise(x / 6, y / 6) * 3.5 : 7.95;
            const sample = (v: number, z: number): Position => [
                x - v * Math.sin(yaw) * miter,
                y + v * Math.cos(yaw) * miter,
                foot + (height + z) * scale,
            ];
            const frame: Frame = (a, b, z) => [
                x + a * Math.cos(yaw) - b * Math.sin(yaw),
                y + a * Math.sin(yaw) + b * Math.cos(yaw),
                foot + z,
            ];
            const bed = (v: number): Position => [x - v * Math.sin(yaw) * miter, y + v * Math.cos(yaw) * miter, -1];
            return { sample, frame, bed };
        });

        for (let i = 1; i < sections.length; i++) {
            const a = sections[i - 1].sample,
                b = sections[i].sample;
            const [x, y] = path[i],
                tone = noise(x / 3.5, y / 3.5);
            function band(v: number, h: number, u: number, k: number, tint: number, light = 1) {
                quad(a(v, h), b(v, h), b(u, k), a(u, k), tint, light);
            }
            if (ruined) {
                quad(sections[i - 1].bed(-4.15), sections[i].bed(-4.15), b(-2.05, 0), a(-2.05, 0), 0x6c6154);
                band(-2.05, 0, 2.05, 0, 0x514b42, 0.6 + tone);
                quad(a(2.05, 0), b(2.05, 0), sections[i].bed(4.15), sections[i - 1].bed(4.15), 0x706550);
                if (tone > 0.43) {
                    block(
                        localFrame(sections[i].frame, 0, (tone - 0.6) * 6, 0, tone),
                        2.6,
                        2.1,
                        -1,
                        tone * 4.7 * scale,
                        0x64594d,
                        0.52,
                        0x998a70,
                    );
                }
                continue;
            }
            band(-2.4, 0, 2.4, 0, 0x736d61, 0.9 + tone * 0.22);
            for (const side of [-1, 1]) {
                function course(v: number, h: number, u: number, k: number, tint: number, light = 1) {
                    if (side < 0) band(-v, h, -u, k, tint, light);
                    else band(u, k, v, h, tint, light);
                }
                const baseA = sections[side < 0 ? i - 1 : i].bed(side * 4.37),
                    baseB = sections[side < 0 ? i : i - 1].bed(side * 4.37);
                const left = side < 0 ? a : b,
                    right = side < 0 ? b : a;
                const toeA = left(side * 3.94, -7.24),
                    toeB = right(side * 3.94, -7.24);
                if (Math.max(toeA[2] - altitude(toeA[0], -toeA[1]), toeB[2] - altitude(toeB[0], -toeB[1])) > 2)
                    ashlar(baseA, baseB, toeB, toeA, 1, 0.41);
                else quad(baseA, baseB, toeB, toeA, 0x655f56);
                ashlar(toeA, toeB, right(side * 3.28, -0.53), left(side * 3.28, -0.53), 1, 0.89 + 0.21 * tone);
                course(3.28, -0.53, 3.36, -0.28, 0x635f56);
                course(3.36, -0.28, 3.25, 0.79, 0xc4bba8);
                course(3.25, 0.79, 2.4, 0.79, 0xdcd3be);
                course(2.4, 0.79, 2.4, 0, 0x776e60);
                // 垛口的两端从同一坡面插值，急转弯内侧不会交叠。
                const merlon: Frame = (u, v, h) => {
                    const p = a(side * 2.84 + v, h),
                        q = b(side * 2.84 + v, h);
                    return [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u, p[2] + (q[2] - p[2]) * u];
                };
                block(localFrame(merlon, 0.5, 0, 0), 0.61, 0.94, 0.77, 1.92, 0xb7b09f, 0, 0xd7d0bf);
            }
        }
        if (!outer && !ruined && ruins.has('outer-wall')) {
            // 外墙损毁时内墙仍有自己的收口，不能借用已坍塌的外墙敌台。
            for (const edge of [sections[0], sections[sections.length - 1]])
                tower(edge.frame, scale, false, false, false, false);
        }
        posts.forEach((i, k) => {
            const pass = outer && i === path.length - 1;
            const special = outer && [8, 27, eastJunction].includes(stations[k]);
            tower(sections[i].frame, scale, pass, special || k % 4 === 0, special, ruined);
        });
    }
    const eastJunction = 35;
    const outer = QIDAHEN_FORTIFICATION_GEOMETRY['outer-wall'].points;
    const inner = QIDAHEN_FORTIFICATION_GEOMETRY['inner-wall'].points;
    // 规则墙线只到关城西侧。沿末段切线弯入印刷城标中心，仅延伸渲染网格。
    const gate = passSite;
    const [x, y] = outer[outer.length - 1];
    const [px, py] = outer[outer.length - 2];
    const dx = gate.x - x, dy = gate.y - y;
    const approach = [0.25, 0.5, 0.75, 1].map((t): [number, number] => {
        const bend = t * (1 - t) ** 2;
        return [x + dx * t + (x - px - dx) * bend, y + dy * t + (y - py - dy) * bend];
    });
    buildLine([...outer, ...approach], true, ruins.has('outer-wall'));
    // 印刷图内墙末点止于外墙脚下。收至共用敌台，避免立体化后露出断头。
    buildLine(ruins.has('outer-wall') ? inner : [...inner, outer[eastJunction]], false, ruins.has('inner-wall'));
    return { vertices, colors, indices };
}
