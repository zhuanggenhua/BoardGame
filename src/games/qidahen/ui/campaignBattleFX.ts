import * as T from 'three';

// 每个发射点使用一张动态顶点表。粒子按战斗时钟直接采样，掉帧不累积位移。
export function createBattleFX(scene: T.Group) {
    const capacity = 620;
    const position = new T.BufferAttribute(new Float32Array(capacity * 3), 3);
    const tint = new T.BufferAttribute(new Float32Array(capacity * 4), 4);
    const size = new T.BufferAttribute(new Float32Array(capacity), 1);
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', position);
    geometry.setAttribute('tint', tint);
    geometry.setAttribute('radius', size);
    const material = new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { density: { value: 1 } },
        vertexShader: `
            attribute vec4 tint;attribute float radius;
            uniform float density;varying vec4 shade;
            void main(){
                shade=tint;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
                gl_PointSize=clamp(radius*density,1.,200.);
            }`,
        fragmentShader: `
            varying vec4 shade;
            void main(){
                vec2 p=gl_PointCoord*2.-1.;
                float edge=1.-smoothstep(.12,1.,dot(p,p));
                gl_FragColor=vec4(shade.rgb,shade.a*edge);
            }`,
    });
    const points = new T.Points(geometry, material);
    points.frustumCulled = false;
    points.renderOrder = 5;
    scene.add(points);
    let n = 0;
    function dot(x: number, y: number, z: number, r: number, color: number, a: number) {
        if (n === capacity || a <= 0 || r <= 0) return;
        position.setXYZ(n, x, y, z);
        size.setX(n, r);
        tint.setXYZW(n, (color >> 16) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255, a);
        n++;
    }
    function burst(p: T.Vector3, t: number, gain: number, fire: boolean, dx = 0, dy = 0) {
        if (t < 0 || t > 1) return;
        const spread = Math.sqrt(t) * gain;
        if (fire) {
            dot(p.x, p.y, p.z, 3.35 * gain * (1 - t), 0xff7121, 0.86 - 2 * t);
            dot(p.x, p.y, p.z, 1.8 * gain * (1 - t), 0xffef94, 1.7 - 5 * t);
            dot(p.x, p.y, p.z, 1.15 * gain * (1 - t), 0xfff8e1, 2 - 8 * t);
        }
        for (let i = 0; i < (fire ? 16 : 5); i++) {
            const angle = i * 2.4,
                s = spread * (0.4 + (i % 5) * 0.23);
            const x = p.x + Math.sin(angle) * s + dx * spread + t * gain * 0.55;
            const y = p.y + Math.cos(angle) * s + dy * spread;
            dot(
                x,
                y,
                p.z + (0.4 + (i % 4) * 0.26) * spread,
                (0.4 + t * 1.58) * gain,
                fire ? (i % 2 ? 0xf4e7cf : 0x645953) : 0xbfa17b,
                0.61 * (1 - t),
            );
        }
        if (t < 0.56)
            for (let i = 0; i < 19; i++) {
                const a = i * 2.4,
                    s = t * (1 + (i % 5)) * gain;
                dot(
                    p.x + s * Math.cos(a),
                    p.y + s * Math.sin(a),
                    p.z + s * 0.66 - gain * t * t,
                    0.065 * gain + 0.24,
                    i % 2 ? 0xffdd77 : 0xfffcdf,
                    1.2 - 2 * t,
                );
            }
    }
    function shot(a: T.Vector3, b: T.Vector3, t: number, r: number) {
        if (t < 0 || t > 1) return;
        for (let j = 8; j >= 0; j--) {
            const s = Math.max(0, t - j * 0.016);
            dot(
                a.x + (b.x - a.x) * s,
                a.y + (b.y - a.y) * s,
                a.z + (b.z - a.z) * s + 4 * s * (1 - s) * r * 1.6,
                r * (j ? 0.23 : 0.44),
                j ? 0xffbd58 : 0xfff7b0,
                1 - j * 0.1,
            );
        }
    }
    return {
        begin() {
            n = 0;
        },
        dot,
        shot,
        burst,
        flush(density: number) {
            material.uniforms.density.value = density;
            geometry.setDrawRange(0, n);
            if (n) position.needsUpdate = tint.needsUpdate = size.needsUpdate = true;
        },
        dispose() {
            geometry.dispose();
            material.dispose();
        },
    };
}
