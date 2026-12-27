import * as T from 'three';
import { makeJoinery } from './joinery';
import { H, stepPoint, steps } from './layout';
export function makeArchitecture(unit: number) {
    const j = makeJoinery(unit);
    const { pick, rand, rock, wood, std, tau, wallpaper, carpet, art, cloud, paint } = j;
    const {
        box,
        mesh,
        group,
        orb,
        pipe,
        rod,
        ring,
        turn,
        brass,
        oak,
        dark,
        rim,
        iron,
        red,
        gold,
        bulb,
        frame,
        shade,
        bloom,
    } = j;
    const boards = [0x99604a, 0x9f6347, 0xa56745, 0x89543b, 0xb67950, 0x895036].map(wood);
    const stones = [0x998e81, 0x77787b, 0x737978, 0x727577, 0x948d7f, 0x64635f].map(rock);
    const plaster = rock(0xab9b84),
        mortar = std(0x322f32),
        velvet = std(0x662127, 0.91),
        leaf = std(0x345438);
    const stairRug = std(0x1c5b59, 0.93);
    const sides = [-1, 1];
    function floor(p: T.Object3D, x1: number, x2: number, z1: number, z2: number, basement = false) {
        const w = x2 - x1,
            d = z2 - z1,
            x = (x1 + x2) / 2,
            z = (z1 + z2) / 2;
        box(p, basement ? mortar : rim, x, -0.167, z, w, 0.28, d);
        const rows = Math.ceil(d / (basement ? 0.59 : 0.235)),
            depth = d / rows;
        for (let j = 0; j < rows; j++) {
            let left = x1;
            while (left < x2 - 0.001) {
                const length = Math.min(
                    x2 - left,
                    (basement ? 1.02 : 1.75) * (left === x1 ? ((j % 3) + 1) / 3 : 0.89 + rand() * 0.22),
                );
                box(
                    p,
                    pick(basement ? stones : boards),
                    left + length / 2,
                    -0.019,
                    z1 + depth * (j + 0.5),
                    length - 0.009,
                    0.038,
                    depth - 0.009,
                    0,
                );
                left += length;
            }
        }
        for (const face of sides) {
            box(p, basement ? stones[2] : dark, x, -0.117, z + (face * d) / 2, w, 0.19, 0.028);
            box(p, basement ? iron : brass, x, -0.055, z + (face * d) / 2, w, 0.019, 0.033);
        }
    }
    function carpetRun(p: T.Object3D, x: number, z: number, len: number, width: number, angle = 0) {
        const q = group(p, x, 0.014, z, angle);
        const mat = carpet.clone();
        mat.map = carpet.map!.clone();
        mat.map.repeat.x = len / (width * 1.7);
        mat.bumpMap = mat.map;
        mesh(q, new T.PlaneGeometry(len, width), mat).rotation.x = -Math.PI / 2;
        for (const s of sides) box(q, dark, 0, -0.008, width * 0.5 * s, len, 0.013, 0.012);
    }
    function panel(p: T.Object3D, x: number, y: number, z: number, w: number, h: number) {
        box(p, dark, x, y, z, w, h, 0.064);
        frame(p, oak, x, y, z + 0.042, w - 0.07, h - 0.08, 0.052, 0.065);
        frame(p, brass, x, y, z + 0.062, w - 0.2, h - 0.21, 0.012, 0.016);
    }
    function wall(p: T.Object3D, a: number, b: number, cellar = false, height = H) {
        const w = b - a,
            x = (a + b) / 2;
        box(p, cellar ? mortar : wallpaper, x, height / 2, -0.11, w, height, 0.22);
        if (cellar) {
            for (let j = 0; j < 10; j++) {
                let left = a;
                while (left < b - 0.01) {
                    const l = Math.min(b - left, left === a && j % 2 ? 0.45 : 0.95);
                    box(p, pick(stones), left + l / 2, j * 0.42 + 0.207, 0.024, l - 0.012, 0.405, 0.09 + rand() * 0.042);
                    left += l;
                }
            }
            return;
        }
        const n = Math.max(1, Math.round(w / 0.66));
        for (let i = 0; i < n; i++) panel(p, a + ((i + 0.5) * w) / n, 0.55, 0.025, w / n, 1.04);
        for (const [y, h, d, m] of [
            [0.095, 0.19, 0.16, rim],
            [0.204, 0.031, 0.18, oak],
            [1.07, 0.07, 0.16, oak],
            [1.13, 0.053, 0.18, dark],
            [1.17, 0.016, 0.185, brass],
            [height - 0.32, 0.12, 0.13, dark],
            [height - 0.245, 0.025, 0.175, brass],
            [height - 0.16, 0.135, 0.21, oak],
            [height - 0.05, 0.095, 0.26, rim],
        ] as const) {
            box(p, m, x, y, d / 2, w, h, d);
        }
    }
    function door(p: T.Object3D, wide = false, cellar = false, open = false) {
        const width = wide ? 2.4 : 1.56,
            top = wide ? 3 : 2.67;
        box(p, cellar ? stones[2] : wallpaper, 0, (top + H) / 2, -0.105, width, H - top, 0.21);
        for (const side of sides) {
            if (!open) {
                const q = group(p, (side * width) / 4, 0, 0);
                box(q, cellar ? dark : red, 0, top / 2, -0.045, width / 2 - 0.016, top, 0.106);
                for (const [y, h] of [
                    [0.58, 0.77],
                    [top / 2 + 0.51, top - 1.41],
                ] as const) {
                    frame(q, cellar ? iron : oak, 0, y, 0.045, width / 2 - 0.18, h, 0.048, 0.065);
                    frame(q, brass, 0, y, 0.082, width / 2 - 0.265, h - 0.09, 0.012, 0.015);
                }
                const x = -side * (width / 4 - 0.115);
                orb(q, brass, x, 1.16, 0.053, 0.054, 0.15, 0.017);
                orb(q, gold, x, 1.16, 0.119, 0.055);
            }
            for (const [off, w, d, m] of [
                [0.08, 0.185, 0.22, cellar ? stones[0] : rim],
                [0.018, 0.055, 0.26, brass],
                [0.165, 0.059, 0.24, oak],
            ] as const) {
                box(p, m, side * (width / 2 + off), top / 2, d / 2, w, top, d);
            }
            box(p, oak, side * (width / 2 + 0.08), 0.17, 0.108, 0.27, 0.34, 0.3, 0.015);
        }
        box(p, dark, 0, top + 0.105, 0.1, width + 0.47, 0.23, 0.27);
        box(p, brass, 0, top + 0.21, 0.13, width + 0.56, 0.045, 0.32);
        box(p, oak, 0, top + 0.28, 0.133, width + 0.61, 0.1, 0.35, 0.02);
        orb(p, brass, 0, top + 0.1, 0.251, 0.123, 0.156, 0.049);
        box(p, brass, 0, 0.025, 0.055, width, 0.045, 0.29);
    }
    // Pattern of the leaded windows projected onto floorboards and into the dusty air.
    const moon = paint(384, 640, (c, w, h) => {
        c.filter = 'blur(5px)';
        c.fillStyle = '#c7ecff';
        for (let i = 0; i < 8; i++) for (let j = 0; j < 4; j++) c.fillRect(16 + 44 * i, 22 + j * 108, 38, 100);
        for (let i = 0; i < 12; i++) {
            c.beginPath();
            c.moveTo(192, 455);
            c.arc(192, 455, 174, (i * Math.PI) / 12 + 0.018, ((i + 1) * Math.PI) / 12 - 0.018);
            c.fill();
        }
        c.globalCompositeOperation = 'destination-in';
        const g = c.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, '#fffa');
        g.addColorStop(0.45, '#fffc');
        g.addColorStop(1, '#fff2');
        c.fillStyle = g;
        c.fillRect(0, 0, w, h);
    });
    function moonlight(q: T.Object3D, r: number, y: number, h: number) {
        const light = new T.MeshBasicMaterial({
            map: moon,
            blending: T.AdditiveBlending,
            transparent: true,
            depthWrite: false,
            opacity: 0.225,
            color: 0x75bee7,
            side: T.DoubleSide,
        });
        const streak = new T.PlaneGeometry(2 * r, 3.16),
            v = streak.attributes.position;
        for (let i = 0; i < v.count; i++) {
            const t = 0.5 - v.getY(i) / 3.16;
            v.setXYZ(i, v.getX(i) - t * 1.31, -y + 0.033, 1.36 + t * 3.16);
        }
        mesh(q, streak, light);
        const scatter = light.clone();
        scatter.opacity = 0.05;
        for (let j = 0; j < 4; j++) {
            const g = new T.PlaneGeometry(2 * r, 4.55),
                a = g.attributes.position;
            const k = (j + 0.5) / 4;
            for (let i = 0; i < a.count; i++) {
                const dist = (0.5 - a.getY(i) / 4.55) * (y + k * (h + r));
                a.setXYZ(i, a.getX(i) - dist * 0.47, k * (h + r) - dist, 0.14 + dist * 1.19);
            }
            mesh(q, g, scatter);
        }
    }
    function windowBay(p: T.Object3D, x: number, y: number, r: number, h: number) {
        const q = group(p, x, y, 0.066),
            profile = new T.Shape();
        profile.moveTo(-r, 0);
        profile.lineTo(r, 0);
        profile.lineTo(r, h);
        profile.absarc(0, h, r, 0, Math.PI, false);
        profile.closePath();
        const g = new T.ShapeGeometry(profile, 38),
            uv = g.attributes.uv;
        for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5 + uv.getX(i) / (2 * r), uv.getY(i) / (h + r));
        mesh(q, g, cloud);
        for (const [t, m, rad] of [
            [0.105, dark, 0.114],
            [0.01, brass, 0.035],
            [-0.087, iron, 0.023],
        ] as const) {
            mesh(q, new T.TorusGeometry(r + t, rad, 8, 48, Math.PI), m, 0, h, 0.07);
            for (const s of sides) box(q, m, (r + t) * s, h / 2, 0.07, rad * 2, h, rad * 2);
        }
        for (let i = -3; i <= 3; i++) box(q, iron, (r * i) / 4, h / 2, 0.083, i % 2 ? 0.023 : 0.05, h, 0.055);
        for (let j = 0; j <= 4; j++) box(q, iron, 0, (h * j) / 4, 0.09, 2 * r, 0.04, 0.05);
        for (let i = 1; i < 12; i++)
            rod(
                q,
                iron,
                [0, h, 0.08],
                [r * Math.cos((i * Math.PI) / 12), h + r * Math.sin((i * Math.PI) / 12), 0.08],
                0.015,
            );
        for (const f of [0.32, 0.68]) mesh(q, new T.TorusGeometry(r * f, 0.024, 6, 36, Math.PI), brass, 0, h, 0.1);
        box(q, oak, 0, -0.06, 0.072, 2 * r + 0.48, 0.14, 0.33, 0.022);
        for (const s of sides) {
            const curtain = new T.PlaneGeometry(1, 1, 16, 16),
                v = curtain.attributes.position;
            for (let i = 0; i < v.count; i++) {
                const u = v.getX(i) + 0.5,
                    t = v.getY(i) + 0.5,
                    k = 1 - Math.exp(-((t - 0.28) ** 2) / 0.023);
                v.setXYZ(
                    i,
                    s * (r + 0.17 + (0.14 + 0.47 * k) * (u - 0.68) - 0.1 * t),
                    t * (h + r + 0.24) - 0.2 + 0.045 * Math.sin(u * 21),
                    0.26 + 0.075 * Math.cos(u * 29) * (0.4 + k),
                );
            }
            curtain.computeVertexNormals();
            velvet.side = T.DoubleSide;
            mesh(q, curtain, velvet);
            rod(q, gold, [s * (r + 0.03), (h + r) * 0.28 - 0.15, 0.35], [s * (r + 0.29), (h + r) * 0.28 - 0.1, 0.32], 0.025);
        }
        moonlight(q, r, y, h);
        bloom(q, 0, h, 0.25, r * 3.4, 0x83cfff, 0.31);
    }
    function crest(p: T.Object3D, x: number, y: number) {
        const q = group(p, x, y, 0.09);
        orb(q, dark, 0, 0, 0, 0.43, 0.6, 0.099);
        ring(q, brass, 0, 0, 0.089, 0.43, 0.022).scale.y = 1.37;
        orb(q, oak, 0, 0.04, 0.23, 0.194, 0.26, 0.25);
        orb(q, oak, 0, -0.093, 0.43, 0.124, 0.141, 0.181);
        orb(q, iron, 0, -0.098, 0.591, 0.096, 0.056, 0.047);
        for (const s of sides) {
            orb(q, gold, s * 0.136, 0.082, 0.408, 0.029);
            orb(q, oak, s * 0.22, 0.14, 0.24, 0.173, 0.083, 0.064).rotation.z = s * 0.4;
            pipe(
                q,
                brass,
                [
                    [s * 0.08, 0.15, 0.24],
                    [s * 0.31, 0.32, 0.25],
                    [s * 0.56, 0.47, 0.31],
                    [s * 0.69, 0.81, 0.39],
                ],
                0.026,
            );
            for (let j = 0; j < 3; j++) {
                const u = 0.23 + j * 0.147;
                rod(q, brass, [s * u, 0.249 + j * 0.092, 0.272], [s * (u - 0.058), 0.475 + j * 0.156, 0.326], 0.022, 0.004);
            }
        }
    }
    function picture(p: T.Object3D, x: number, y: number, w: number, h: number) {
        mesh(p, new T.PlaneGeometry(w, h), art, x, y, 0.062);
        frame(p, rim, x, y, 0.05, w + 0.2, h + 0.2, 0.12, 0.1);
        frame(p, brass, x, y, 0.111, w + 0.13, h + 0.13, 0.065, 0.067);
        frame(p, gold, x, y, 0.134, w - 0.025, h - 0.025, 0.016, 0.026);
    }
    function pillar(p: T.Object3D, x: number, z: number, height = H) {
        const q = group(p, x, 0, z);
        box(q, dark, 0, height / 2, 0, 0.31, height, 0.31, 0.024);
        for (const sx of sides)
            for (const sz of sides) rod(q, oak, [sx * 0.15, 0.36, sz * 0.15], [sx * 0.15, height - 0.34, sz * 0.15], 0.062);
        for (const [y, w, h, m] of [
            [0.09, 0.58, 0.18, rim],
            [0.32, 0.45, 0.32, oak],
            [0.5, 0.5, 0.07, brass],
            [height - 0.47, 0.44, 0.12, brass],
            [height - 0.31, 0.52, 0.22, oak],
            [height - 0.105, 0.65, 0.19, rim],
        ] as const) {
            box(q, m, 0, y, 0, w, h, w, 0.018);
        }
    }
    function portal(p: T.Object3D, x: number) {
        for (const s of sides) {
            pillar(p, x, s * 2.28);
            const q = group(p, x, 0, s * 2.28, s > 0 ? 0 : Math.PI);
            pipe(
                q,
                oak,
                [
                    [0, 2.48, 0],
                    [0, 3.27, -0.28],
                    [0, 3.76, -0.94],
                    [0, 3.94, -1.63],
                ],
                0.119,
            );
            pipe(
                q,
                brass,
                [
                    [0, 2.33, 0],
                    [0, 3.18, -0.39],
                    [0, 3.64, -0.99],
                    [0, 3.85, -1.69],
                ],
                0.029,
            );
            ring(q, brass, 0, 3.61, -0.36, 0.183, 0.026).rotation.y = Math.PI / 2;
        }
        box(p, dark, x, H - 0.105, 0, 0.35, 0.21, 7.2);
        box(p, brass, x, H - 0.21, 0, 0.37, 0.038, 7.2);
    }
    function newel(q: T.Object3D, x: number, y: number, z: number) {
        box(q, dark, x, y + 0.38, z, 0.17, 0.76, 0.17, 0.014);
        for (const h of [0.07, 0.75, 0.85]) box(q, h === 0.75 ? brass : oak, x, y + h, z, 0.228, 0.09, 0.228, 0.012);
        orb(q, gold, x, y + 1.01, z, 0.113);
    }
    function rail(p: T.Object3D, a: number[], b: number[]) {
        const [x, y, z] = a,
            [X, Y, Z] = b,
            n = Math.ceil(Math.hypot(x - X, z - Z) / 0.228);
        for (let j = 1; j < n; j++) {
            const t = j / n;
            turn(p, oak, x + (X - x) * t, y + (Y - y) * t, z + (Z - z) * t, 0.8, 0.053);
        }
        for (const [h, r, m] of [
            [0.04, 0.073, dark],
            [0.815, 0.078, dark],
            [0.867, 0.032, brass],
        ] as const)
            rod(p, m, [x, y + h, z], [X, Y + h, Z], r);
    }

    function stairs(p: T.Object3D, up: boolean, first = 0, end = steps) {
        const width = up ? 1.62 : 1.48,
            direction = up ? -1 : 1,
            run = (up ? 4.85 : 4.72) / steps,
            rise = H / steps;
        for (let i = first; i < end; i++) {
            const [x, y, z] = stepPoint(up, (i + 0.5) / steps),
                top = y + rise * 0.5;
            box(p, up ? dark : stones[2], x, y - 0.075, z, run + 0.004, rise + 0.141, width);
            box(p, up ? boards[i % 6] : stones[i % 6], x, top - 0.033, z, run + 0.052, 0.066, width + 0.058, 0.013);
            if (up) {
                box(p, brass, x - direction * (run / 2 + 0.026), top - 0.042, z, 0.014, 0.016, width + 0.04);
                box(p, stairRug, x, top + 0.005, z, run + 0.017, 0.01, 1.28);
                box(p, stairRug, x + run * 0.5 + 0.012, top - 0.085, z, 0.027, 0.186, 1.28);
                for (const a of sides) box(p, oak, x, top + 0.011, z + a * 0.49, run + 0.016, 0.01, 0.047);
                for (const s of sides) box(p, brass, x, top + 0.013, z + s * 0.6, run + 0.025, 0.012, 0.023);
            }
        }
        for (const s of sides) {
            const a = stepPoint(up, first / steps),
                b = stepPoint(up, end / steps);
            a[2] = b[2] = a[2] + (s * width) / 2;
            rail(p, a, b);
            newel(p, a[0], a[1], a[2]);
            if (end === steps) newel(p, b[0], b[1], b[2]);
            rod(p, dark, [a[0], a[1] - 0.11, a[2]], [b[0], b[1] - 0.11, b[2]], 0.147, 0.147, 8);
        }
    }
    function gramophone(parent: T.Object3D, x: number, z: number) {
        const q = group(parent, x, 0, z, -0.38);
        for (const a of sides) for (const b of sides) turn(q, oak, a * 0.36, 0, b * 0.34, 0.36, 0.08);
        box(q, dark, 0, 0.62, 0, 0.9, 0.69, 0.84, 0.032);
        for (const h of [0.3, 0.91]) box(q, oak, 0, h, 0, 0.98, 0.085, 0.91, 0.021);
        frame(q, brass, 0, 0.61, 0.431, 0.7, 0.412, 0.028, 0.032);
        rod(q, iron, [0, 0.95, 0], [0, 1.01, 0], 0.306, 0.306, 36);
        rod(q, red, [0, 1.01, 0], [0, 1.018, 0], 0.104, 0.104, 24);
        rod(q, gold, [-0.34, 0.955, -0.25], [-0.15, 1.05, 0.11], 0.017);
        pipe(
            q,
            brass,
            [
                [0.28, 0.93, -0.3],
                [0.28, 1.42, -0.3],
                [0.18, 1.61, -0.22],
                [-0.07, 1.64, -0.11],
            ],
            0.056,
        );
        const bell = group(q, -0.07, 1.64, -0.11, -0.79);
        bell.rotation.order = 'YXZ';
        bell.rotation.x = -0.49;
        const shape = [
            [0, 0.056],
            [0.12, 0.079],
            [0.28, 0.14],
            [0.38, 0.208],
            [0.49, 0.355],
            [0.53, 0.433],
        ];
        for (let i = 1; i < shape.length; i++) {
            const [z0, r0] = shape[i - 1],
                [z1, r1] = shape[i];
            mesh(bell, new T.CylinderGeometry(r1, r0, z1 - z0, 14, 1, true), brass, 0, 0, (z1 + z0) / 2).rotation.x =
                Math.PI / 2;
            mesh(
                bell,
                new T.CylinderGeometry(r1 * 0.989, r0 * 0.989, z1 - z0, 14, 1, true),
                horn,
                0,
                0,
                (z0 + z1) / 2,
            ).rotation.x = Math.PI / 2;
        }
        ring(bell, gold, 0, 0, 0.534, 0.436, 0.018);
        shade(q, 0, 0.012, 0, 2.7, 2.4);
    }
    const horn = std(0x9a5c23, 0.42, 0.47);
    horn.side = T.BackSide;
    function consoleTable(p: T.Object3D, x: number, z: number) {
        const q = group(p, x, 0, z);
        for (const a of sides) for (const b of sides) turn(q, dark, a * 0.68, 0, b * 0.21, 0.78, 0.082);
        box(q, oak, 0, 0.78, 0, 1.57, 0.21, 0.56, 0.025);
        box(q, rim, 0, 0.92, 0, 1.69, 0.098, 0.64, 0.022);
        for (const a of sides) {
            frame(q, brass, a * 0.374, 0.785, 0.284, 0.7, 0.16, 0.012, 0.022);
            orb(q, gold, a * 0.375, 0.79, 0.332, 0.038);
        }
        for (let i = 0; i < 4; i++)
            box(q, i % 2 ? red : dark, 0.38, 0.998 + 0.065 * i, 0, 0.42, 0.063, 0.28).rotation.y = i * 0.32;
        turn(q, brass, -0.49, 0.97, 0.016, 0.34, 0.085);
        rod(q, bulb, [-0.49, 1.3, 0], [-0.49, 1.55, 0], 0.196, 0.104, 12);
        bloom(q, -0.49, 1.4, 0.1, 1.28);
        shade(q, 0, 0.011, 0, 3.4, 1.23);
    }
    function fern(p: T.Object3D, x: number, z: number) {
        const q = group(p, x, 0, z);
        rod(q, red, [0, 0, 0], [0, 0.48, 0], 0.19, 0.29, 18);
        rod(q, brass, [0, 0.415, 0], [0, 0.46, 0], 0.304);
        for (let i = 0; i < 23; i++) {
            const a = group(q, 0, 0.46, 0, i * 2.4);
            const h = 0.43 + rand() * 0.61,
                b = rand() * 0.43;
            pipe(
                a,
                leaf,
                [
                    [0, 0, 0],
                    [b * 0.34, h * 0.69, 0],
                    [b, h, 0],
                ],
                0.012,
                7,
            );
            orb(a, leaf, b * 0.86, h * 0.83, 0, 0.09, 0.25, 0.032).rotation.z = -0.25 - b;
        }
        shade(q, 0, 0.012, 0, 1.7, 1.7);
    }
    function clock(p: T.Object3D, x: number) {
        const q = group(p, x, 0, 0.42);
        shade(q, 0, 0.012, 0.12, 2.72, 1.7);
        box(q, dark, 0, 1.29, 0, 0.65, 2.58, 0.36, 0.032);
        for (const y of [0.13, 0.51, 1.96, 2.61]) box(q, oak, 0, y, 0, 0.81, 0.14, 0.51, 0.02);
        frame(q, brass, 0, 1.2, 0.195, 0.5, 1.33, 0.032, 0.03);
        rod(q, brass, [0, 0.94, 0.26], [0, 1.86, 0.26], 0.022);
        orb(q, gold, 0, 0.93, 0.25, 0.156, 0.156, 0.032);
        ring(q, brass, 0, 2.29, 0.23, 0.262, 0.04);
        orb(q, plaster, 0, 2.29, 0.21, 0.25, 0.25, 0.018);
        for (let i = 0; i < 12; i++) {
            const a = group(q, 0, 2.29, 0.24);
            a.rotation.z = (i * tau) / 12;
            box(a, iron, 0, 0.205, 0, 0.014, 0.05, 0.021);
        }
        rod(q, iron, [0, 2.29, 0.259], [-0.12, 2.38, 0.259], 0.018);
        rod(q, iron, [0, 2.29, 0.253], [0.04, 2.47, 0.253], 0.012);
        orb(q, brass, 0, 2.78, 0, 0.115);
    }
    function barrel(p: T.Object3D, x: number, z: number) {
        const q = group(p, x, 0, z);
        for (let i = 0; i < 16; i++) {
            const a = group(q, 0, 0, 0, (tau * i) / 16);
            box(a, pick(boards), 0.36, 0.49, 0, 0.056, 0.98, 0.138, 0.01);
        }
        rod(q, dark, [0, 0.02, 0], [0, 0.94, 0], 0.35, 0.35, 16);
        for (const y of [0.12, 0.29, 0.74, 0.88]) ring(q, iron, 0, y, 0, 0.389, 0.028).rotation.x = Math.PI / 2;
        shade(q, 0, 0.014, 0, 1.9, 1.9);
    }
    return {
        ...j,
        boards,
        stones,
        velvet,
        plaster,
        leaf,
        floor,
        carpetRun,
        wall,
        door,
        moonlight,
        windowBay,
        crest,
        picture,
        pillar,
        portal,
        newel,
        rail,
        stairs,
        gramophone,
        consoleTable,
        fern,
        clock,
        barrel,
    };
}
