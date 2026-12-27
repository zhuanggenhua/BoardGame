import { patina } from './patina';
import * as T from 'three';
export function makeSurfaces() {
    let seed = 1258;
    const rand = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
    const pick = <A>(a: readonly A[]) => a[Math.floor(rand() * a.length)];
    const tau = Math.PI * 2;
    function paint(w: number, h: number, draw: (c: CanvasRenderingContext2D, w: number, h: number) => void, grain = 0) {
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const c = canvas.getContext('2d', { willReadFrequently: true })!;
        draw(c, w, h);
        if (grain) {
            const data = c.getImageData(0, 0, w, h);
            for (let i = 0; i < data.data.length; i += 4) {
                const k = 1 + (rand() - 0.5) * grain;
                for (let j = i; j < i + 3; j++) data.data[j] *= k;
            }
            c.putImageData(data, 0, 0);
        }
        const t = new T.CanvasTexture(canvas);
        t.colorSpace = T.SRGBColorSpace;
        t.anisotropy = 8;
        t.wrapS = t.wrapT = T.RepeatWrapping;
        return t;
    }
    const std = (color: T.ColorRepresentation, roughness = 0.65, metalness = 0, map: T.Texture | null = null) =>
        new T.MeshStandardMaterial({ color, roughness, metalness, map });
    const glow = (color: T.ColorRepresentation) => new T.MeshBasicMaterial({ color });
    const grain = paint(
        1024,
        256,
        (c, w, h) => {
            c.fillStyle = '#dcb998';
            c.fillRect(0, 0, w, h);
            for (let i = 0; i < 3300; i++) {
                const x = rand() * w,
                    y = rand() * h,
                    l = rand() * w;
                c.beginPath();
                c.moveTo(x - l / 2, y);
                for (let u = x - l / 2; u < x + l / 2; u += 4)
                    c.lineTo(u, y + 4 * Math.sin(u * 0.014 + y * 0.023) + Math.sin(u * 0.035));
                c.strokeStyle = rand() < 0.55 ? '#48200b26' : '#fff3cb1c';
                c.lineWidth = 0.2 + rand() * 1.2;
                c.stroke();
            }
        },
        0.16,
    );
    const timber = patina(grain, 1.32, 0.435, 0.87);
    function wood(color: number) {
        const m = std(color, 0.67, 0.012, grain);
        m.setValues(timber);
        return m;
    }
    const stone = paint(
        512,
        512,
        (c, w, h) => {
            c.fillStyle = '#b7afa2';
            c.fillRect(0, 0, w, h);
            for (let i = 0; i < 7000; i++) {
                const r = rand() ** 6 * 60 + 1,
                    x = rand() * w,
                    y = rand() * h,
                    g = c.createRadialGradient(x, y, 0, x, y, r);
                g.addColorStop(0, pick(['#2924254a', '#ffffff57', '#5a462d39']));
                g.addColorStop(1, '#9990');
                c.fillStyle = g;
                c.fillRect(x - r, y - r, r * 2, r * 2);
            }
        },
        0.34,
    );
    function rock(color: number) {
        const m = std(color, 0.88, 0, stone);
        m.bumpMap = stone;
        m.bumpScale = 0.012;
        return m;
    }
    function flower(
        c: CanvasRenderingContext2D,
        x: number,
        y: number,
        r: number,
        n: number,
        color: string,
        core: string,
    ) {
        c.save();
        c.translate(x, y);
        for (let i = 0; i < n; i++) {
            c.rotate(tau / n);
            c.fillStyle = color;
            c.beginPath();
            c.moveTo(0, 0);
            c.bezierCurveTo(0.36 * r, -0.5 * r, 0.17 * r, -0.6 * r, 0, -r);
            c.bezierCurveTo(-0.17 * r, -0.6 * r, -0.36 * r, -0.5 * r, 0, 0);
            c.fill();
        }
        c.fillStyle = core;
        c.beginPath();
        c.arc(0, 0, r * 0.22, 0, tau);
        c.fill();
        c.restore();
    }
    const runner = paint(
        1024,
        512,
        (c, w, h) => {
            c.fillStyle = '#185156';
            c.fillRect(0, 0, w, h);
            for (let i = 0; i < 16; i++)
                for (let j = 0; j < 8; j++) flower(c, i * 64 + 32, j * 64 + 32, 28, 6, '#32605b', '#be814e');
            for (let i = 0; i <= 4; i++) {
                const x = 256 * i;
                c.save();
                c.translate(x, 256);
                c.scale(0.75, 1);
                c.rotate(tau / 8);
                for (const [r, col] of [
                    [110, '#142d34'],
                    [105, '#cca063'],
                    [102, '#104148'],
                    [90, '#b78c50'],
                    [86, '#112e35'],
                ] as const) {
                    c.fillStyle = col;
                    c.fillRect(-r, -r, 2 * r, 2 * r);
                }
                c.restore();
                flower(c, x, 256, 101, 12, '#bf9859', '#552624');
                flower(c, x, 256, 66, 9, '#913e2d', '#e0c879');
                flower(c, x + 128, 256, 45, 8, '#b1a175', '#331c15');
                for (const y of [126, 386]) flower(c, x + 128, y, 60, 8, '#092e32', '#b37240');
            }
            for (let i = 0; i < 2; i++) {
                for (const [y, k, col] of [
                    [0, 80, '#bc8e52'],
                    [4, 72, '#391f1c'],
                    [10, 60, '#cfac73'],
                    [15, 50, '#162e33'],
                ] as const) {
                    c.fillStyle = col;
                    c.fillRect(0, y, w, k);
                }
                for (let x = 0; x < w; x += 64) {
                    flower(c, x + 16, 40, 25, 8, '#d0a566', '#963d26');
                    flower(c, x + 48, 40, 13, 5, '#b46843', '#daaf65');
                }
                c.translate(0, 512);
                c.scale(1, -1);
            }
            for (let x = 0; x < w; x += 3) {
                c.fillStyle = '#100a0933';
                c.fillRect(x, 0, 1, h);
            }
        },
        0.53,
    );
    const carpet = std(0xffffff, 0.97, 0, runner);
    carpet.bumpMap = runner;
    carpet.bumpScale = 0.003;
    const damask = paint(
        256,
        512,
        (c) => {
            c.fillStyle = '#506054';
            c.fillRect(0, 0, 256, 512);
            for (const [x, y] of [
                [128, 256],
                [0, 0],
                [0, 512],
                [256, 0],
                [256, 512],
            ]) {
                c.save();
                c.translate(x, y);
                c.scale(1, 1.65);
                flower(c, 0, 0, 108, 8, '#839078', '#394139');
                flower(c, 0, 0, 74, 8, '#3f5043', '#ac945c');
                for (let i = 0; i < 4; i++) {
                    c.rotate(Math.PI / 2);
                    c.strokeStyle = '#b7ac7f';
                    c.lineWidth = 2;
                    c.beginPath();
                    c.moveTo(0, 120);
                    c.bezierCurveTo(17, 59, 92, 87, 120, 0);
                    c.stroke();
                }
                c.restore();
            }
        },
        0.28,
    );
    damask.repeat.set(5, 3);
    const wallpaper = std(0xe9d5bf, 0.94, 0, damask);
    wallpaper.setValues(patina(damask, 0.69, 0.83, 0.16));
    const night = paint(
        512,
        768,
        (c, w, h) => {
            const g = c.createLinearGradient(0, 0, 0, h);
            g.addColorStop(0, '#25415c');
            g.addColorStop(0.56, '#acd7eb');
            g.addColorStop(1, '#526e77');
            c.fillStyle = g;
            c.fillRect(0, 0, w, h);
            c.fillStyle = '#fff7cd';
            c.beginPath();
            c.arc(320, 185, 51, 0, tau);
            c.fill();
            for (let j = 0; j < 4; j++) {
                c.fillStyle = ['#7893a2', '#496779', '#324852', '#1e2e32'][j];
                c.beginPath();
                c.moveTo(0, h);
                for (let i = 0; i <= w; i += 2)
                    c.lineTo(
                        i,
                        390 + j * 95 + Math.sin(i * 0.012 + j * 5) * 46 + Math.cos(i * 0.032) * 12 + rand() * 18,
                    );
                c.lineTo(w, h);
                c.fill();
            }
            function branch(x: number, y: number, l: number, a: number, r: number) {
                const X = x + Math.sin(a) * l,
                    Y = y - Math.cos(a) * l;
                c.strokeStyle = '#162834';
                c.lineWidth = r;
                c.beginPath();
                c.moveTo(x, y);
                c.lineTo(X, Y);
                c.stroke();
                if (r > 0.75) {
                    branch(X, Y, l * 0.78, a + rand() * 0.66, r * 0.66);
                    branch(X, Y, l * 0.76, a - rand() * 0.68, r * 0.72);
                }
            }
            branch(33, 800, 191, 0.12, 22);
            branch(501, 755, 148, -0.26, 17);
        },
        0.13,
    );
    const cloud = new T.MeshBasicMaterial({ map: night, color: new T.Color(1.55, 1.95, 2.4) });
    const art = std(0xecac78, 0.8, 0, night);
    const halo = paint(128, 128, (c) => {
        const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
        for (const [f, a] of [
            [0, 1],
            [0.08, 0.62],
            [0.24, 0.23],
            [0.5, 0.07],
            [1, 0],
        ])
            g.addColorStop(f, 'rgba(255,255,255,' + a + ')');
        c.fillStyle = g;
        c.fillRect(0, 0, 128, 128);
    });

    return { pick, rand, rock, wood, std, glow, tau, wallpaper, carpet, art, cloud, paint, halo };
}
