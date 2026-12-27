import * as T from 'three';
const modules = [
    'SolidBay',
    'WestWindow',
    'DoorBay',
    'LeafLeft',
    'LeafRight',
    'GrandFlight',
    'Passage',
    'Chair',
    'Escritoire',
    'Phonograph',
] as const;
type Part = (typeof modules)[number];

export function readTriptych(source: T.Object3D) {
    const parts = new Map<Part, T.Object3D>();
    for (const name of modules) {
        const part = source.getObjectByName(name);
        if (!part) throw new Error('Missing manor module ' + name);
        part.traverse((o) => {
            if (!(o instanceof T.Mesh)) return;
            o.castShadow = true;
            o.receiveShadow = true;
        });
        parts.set(name, part);
    }
    return (name: Part, parent: T.Object3D, x = 0, z = 0, angle = 0) => {
        const child = parts.get(name)!.clone();
        child.position.set(x, 0, z);
        child.rotation.y = angle;
        parent.add(child);
        return child;
    };
}
export type Triptych = ReturnType<typeof readTriptych>;

// Provide a view-dependent edge light for painted miniatures, independent of room light.
export function lightMiniature(material: T.Material) {
    if (!(material instanceof T.MeshStandardMaterial)) return;
    material.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace(
            '#include <opaque_fragment>',
            `
 float edge = pow(1.0 - clamp(abs(normal.z), 0.0, 1.0), 2.8);
 outgoingLight += diffuseColor.rgb * (0.23 + 0.12 * max(0.0, normal.y))
                + vec3(0.045,0.077,0.103) * edge;
 #include <opaque_fragment>
 `,
        );
    };
    material.customProgramCacheKey = () => 'betrayal-painted-figure-v1';
    material.needsUpdate = true;
}
