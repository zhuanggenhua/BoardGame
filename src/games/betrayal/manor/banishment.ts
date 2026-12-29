import * as T from 'three';

// Use the miniature's own vertices so the sand starts inside its silhouette.
export function createBanishment(scene: T.Scene) {
    const count = 880;
    const position = new T.BufferAttribute(new Float32Array(count * 3), 3);
    const colors = new T.BufferAttribute(new Float32Array(count * 3), 3);
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', position);
    geometry.setAttribute('color', colors);
    const grains = new T.Points(geometry, new T.PointsMaterial({
        size: 2.8, sizeAttenuation: false, vertexColors: true, transparent: true,
        depthWrite: false, blending: T.AdditiveBlending,
    }));
    grains.frustumCulled = false;
    const seal = new T.Mesh(new T.RingGeometry(.94, 1, 72),
        new T.MeshBasicMaterial({ color: 0xffcd74, transparent: true, depthWrite: false }));
    seal.rotation.x = -Math.PI / 2;
    const effect = new T.Group();
    effect.add(grains, seal);
    effect.visible = false;
    scene.add(effect);
    const samples: T.Vector3[] = [];
    const tint = new T.Color();
    let key: string | undefined;
    let start = 0;
    return {
        begin(id?: string) {
            effect.visible = false;
            if (key !== id) {
                key = id;
                samples.length = 0;
            }
        },
        draw(root: T.Group, now: number, width: number, reduced: boolean) {
            if (reduced) return 1;
            if (!samples.length) {
                start = now;
                root.updateWorldMatrix(true, true);
                const vertices: T.Mesh[] = [];
                root.traverseVisible(obj => {
                    if (obj instanceof T.Mesh && obj.geometry.attributes.position?.count) vertices.push(obj);
                });
                if (!vertices.length) return 0;
                const origin = root.getWorldPosition(new T.Vector3());
                for (let i = 0; i < count; i++) {
                    const mesh = vertices[i % vertices.length];
                    const attr = mesh.geometry.attributes.position;
                    const v = new T.Vector3().fromBufferAttribute(attr, (i * 7919) % attr.count);
                    samples.push(v.applyMatrix4(mesh.matrixWorld).sub(origin));
                    tint.setHex(i % 5 === 0 ? 0x87e2da : i % 3 ? 0xffbb54 : 0xffebac);
                    colors.setXYZ(i, tint.r, tint.g, tint.b);
                }
                colors.needsUpdate = true;
            }
            const t = Math.max(0, (now - start) / 1650);
            if (t >= 1) return 1;
            effect.visible = true;
            root.getWorldPosition(effect.position);
            seal.position.y = 2;
            seal.scale.setScalar(width * (.32 + .55 * Math.sqrt(t)));
            seal.material.opacity = Math.sin(Math.PI * Math.min(1, t * 1.45)) * .88;
            grains.material.opacity = T.MathUtils.smoothstep(t, 0, .17) * (1 - T.MathUtils.smoothstep(t, .56, 1));
            samples.forEach((v, i) => {
                const u = Math.max(0, t - (i % 43) * .006);
                const a = i * 2.4 + u * 3;
                position.setXYZ(i, v.x + width * u * (.45 * Math.cos(a) + u * .83),
                    Math.max(2, v.y + width * u * (1.1 + .5 * Math.sin(i) - 1.6 * u)),
                    v.z + width * u * (.44 * Math.sin(a) - .52 * u));
            });
            position.needsUpdate = true;
            return t;
        },
        dispose() {
            effect.removeFromParent();
            geometry.dispose();
            grains.material.dispose();
            seal.geometry.dispose();
            seal.material.dispose();
        },
    };
}
