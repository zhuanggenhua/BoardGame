import { patina } from './patina';
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeSurfaces } from './surfaces';
export function makeJoinery(unit: number) {
    const surfaces = makeSurfaces();
    const { std, wood, glow, tau, halo } = surfaces;
    const brass = std(0xe6a755, 0.31, 0.64),
        gold = std(0xffce79, 0.28, 0.48),
        oak = wood(0x965939),
        dark = wood(0x512e26),
        rim = wood(0x3d2522),
        iron = std(0x29272b, 0.42, 0.47),
        red = wood(0xac4331),
        bulb = glow(new T.Color(5, 2.55, 0.86));
    const oxide = surfaces.paint(
        256,
        256,
        (ctx, w, h) => {
            ctx.fillStyle = '#efd69f';
            ctx.fillRect(0, 0, w, h);
            for (let i = 0; i < 460; i++) {
                const x = surfaces.rand() * w,
                    y = surfaces.rand() * h;
                const gradient = ctx.createRadialGradient(x, y, 0, x, y, 1 + surfaces.rand() ** 4 * 38);
                gradient.addColorStop(0, '#264941b0');
                gradient.addColorStop(1, '#56421300');
                ctx.fillStyle = gradient;
                ctx.fillRect(x - 40, y - 40, 80, 80);
            }
        },
        0.19,
    );
    brass.setValues({ map: oxide, ...patina(oxide, 1.05, 0.47, 0.69, 0.82) });
    function put<O extends T.Object3D>(parent: T.Object3D, obj: O, x = 0, y = 0, z = 0, angle = 0) {
        obj.position.set(x, y, z);
        obj.rotation.y = angle;
        parent.add(obj);
        return obj;
    }
    const group = (p: T.Object3D, ...pos: number[]) => put(p, new T.Group(), ...pos);
    function mesh(p: T.Object3D, geo: T.BufferGeometry, mat: T.Material, ...pos: number[]) {
        const o = put(p, new T.Mesh(geo, mat), ...pos);
        o.castShadow = !(mat instanceof T.MeshBasicMaterial) && !mat.transparent;
        o.receiveShadow = true;
        return o;
    }
    const cube = new T.BoxGeometry(),
        sphere = new T.SphereGeometry(1, 9, 6);
    function box(
        p: T.Object3D,
        m: T.Material,
        x: number,
        y: number,
        z: number,
        w: number,
        h: number,
        d: number,
        r = 0,
    ) {
        const obj = mesh(p, r ? new RoundedBoxGeometry(w, h, d, 1, r) : cube, m, x, y, z);
        if (!r) obj.scale.set(w, h, d);
        return obj;
    }
    function orb(p: T.Object3D, m: T.Material, x: number, y: number, z: number, w: number, h = w, d = w) {
        const o = mesh(p, sphere, m, x, y, z);
        o.scale.set(w, h, d);
        return o;
    }
    function rod(p: T.Object3D, m: T.Material, a: number[], b: number[], r: number, s = r, n = 8) {
        const start = new T.Vector3(...a),
            end = new T.Vector3(...b),
            v = end.clone().sub(start);
        const o = mesh(p, new T.CylinderGeometry(s, r, v.length(), n), m, ...start.lerp(end, 0.5).toArray());
        o.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), v.normalize());
        return o;
    }
    function pipe(p: T.Object3D, m: T.Material, path: number[][], r: number, n = 12) {
        return mesh(
            p,
            new T.TubeGeometry(new T.CatmullRomCurve3(path.map((v) => new T.Vector3(...v))), n, r, 5, false),
            m,
        );
    }
    function ring(p: T.Object3D, m: T.Material, x: number, y: number, z: number, R: number, r: number) {
        return mesh(p, new T.TorusGeometry(R, r, 5, 24), m, x, y, z);
    }
    function turn(p: T.Object3D, m: T.Material, x: number, y: number, z: number, h: number, r: number) {
        const profile = [
            [0.9, 0],
            [0.9, 0.06],
            [0.55, 0.1],
            [0.44, 0.28],
            [0.95, 0.37],
            [1, 0.44],
            [0.67, 0.53],
            [0.4, 0.58],
            [0.36, 0.78],
            [0.7, 0.86],
            [0.56, 0.91],
            [0.8, 0.96],
            [0.8, 1],
        ];
        mesh(
            p,
            new T.LatheGeometry(
                profile.map(([a, b]) => new T.Vector2(a * r, b * h)),
                7,
            ),
            m,
            x,
            y,
            z,
        );
    }
    function frame(
        p: T.Object3D,
        m: T.Material,
        x: number,
        y: number,
        z: number,
        w: number,
        h: number,
        t: number,
        d: number,
    ) {
        for (const side of [-1, 1]) {
            box(p, m, x + (side * (w - t)) / 2, y, z, t, h, d);
            box(p, m, x, y + (side * (h - t)) / 2, z, w - t * 2, t, d);
        }
    }
    function point(p: T.Object3D, x: number, y: number, z: number, power: number, reach: number, color = 0xffa052) {
        return put(p, new T.PointLight(color, power * unit ** 1.65, reach * unit, 1.65), x, y, z);
    }
    function bloom(p: T.Object3D, x: number, y: number, z: number, size: number, color = 0xff892e, opacity = 0.6) {
        const mat = new T.SpriteMaterial({
            map: halo,
            color,
            blending: T.AdditiveBlending,
            transparent: true,
            opacity,
            depthWrite: false,
        });
        const o = put(p, new T.Sprite(mat), x, y, z);
        o.scale.set(size, size, 1);
        return o;
    }
    function shade(p: T.Object3D, x: number, y: number, z: number, w: number, d: number) {
        const mat = new T.MeshBasicMaterial({
            map: halo,
            transparent: true,
            opacity: 0.96,
            depthWrite: false,
            color: 0,
        });
        mesh(p, new T.PlaneGeometry(w, d), mat, x, y, z).rotation.x = -Math.PI / 2;
    }
    function sconce(parent: T.Object3D, x: number, y: number, z: number, lit = true) {
        const p = group(parent, x, y, z);
        orb(p, brass, 0, 0, 0, 0.125, 0.21, 0.054);
        pipe(
            p,
            brass,
            [
                [0, 0, 0],
                [0, -0.09, 0.14],
                [0, -0.055, 0.23],
                [0, 0.11, 0.25],
            ],
            0.025,
        );
        rod(p, brass, [0, 0.08, 0.25], [0, 0.17, 0.25], 0.03, 0.115);
        orb(p, bulb, 0, 0.285, 0.25, 0.093, 0.155, 0.093);
        rod(p, gold, [0, 0.415, 0.25], [0, 0.46, 0.25], 0.075, 0.031);
        bloom(p, 0, 0.3, 0.31, 1.7);
        if (lit) point(p, 0, 0.31, 0.46, 3.6, 3.9);
    }
    function chandelier(parent: T.Object3D, x: number, y: number, z: number, r: number) {
        const p = group(parent, x, y, z);
        rod(p, iron, [0, 0.09, 0], [0, 1.32, 0], 0.025);
        turn(p, brass, 0, -0.28, 0, 0.98, 0.14);
        for (let i = 0; i < 8; i++) {
            const q = group(p, 0, 0, 0, (i * tau) / 8);
            pipe(
                q,
                brass,
                [
                    [0, 0.08, 0],
                    [r * 0.38, -0.055, 0],
                    [r * 0.89, -0.08, 0],
                    [r, 0.14, 0],
                ],
                0.026,
            );
            pipe(
                q,
                gold,
                [
                    [0, 0.55, 0],
                    [r * 0.65, 0.05, 0],
                    [r * 0.79, 0.18, 0],
                    [r * 0.66, 0.19, 0],
                ],
                0.013,
            );
            rod(q, gold, [r, 0.12, 0], [r, 0.17, 0], 0.035, 0.108);
            rod(q, bulb, [r, 0.17, 0], [r, 0.32, 0], 0.031);
            orb(q, bulb, r, 0.36, 0, 0.033, 0.074, 0.033);
            bloom(q, r, 0.37, 0, 0.75);
            orb(q, gold, r * 0.72, -0.17, 0, 0.036, 0.091, 0.036);
        }
        ring(p, brass, 0, -0.044, 0, r * 0.84, 0.028).rotation.x = Math.PI / 2;
        point(p, 0, 0.06, 0, 13, 5.8);
        bloom(p, 0, 0.15, 0, 3.3, 0xff993e, 0.28);
    }
    // Merge static surfaces per material and cutaway section. Moving gates and lights stay independent.
    function batch(root: T.Object3D) {
        root.updateWorldMatrix(true, true);
        const inverse = root.matrixWorld.clone().invert(),
            sets = new Map<T.Material, T.Mesh[]>();
        root.traverse((o) => {
            if (!(o instanceof T.Mesh) || o.material.transparent) return;
            const list = sets.get(o.material) ?? [];
            list.push(o);
            sets.set(o.material, list);
        });
        for (const [m, objects] of sets) {
            if (objects.length < 2) continue;
            const parts = objects.map((o) => {
                const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
                g.applyMatrix4(new T.Matrix4().multiplyMatrices(inverse, o.matrixWorld));
                o.removeFromParent();
                return g;
            });
            mesh(root, mergeGeometries(parts)!, m);
            parts.forEach((g) => g.dispose());
        }
    }

    return {
        ...surfaces,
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
        batch,
        sconce,
        chandelier,
        point,
        bloom,
    };
}
