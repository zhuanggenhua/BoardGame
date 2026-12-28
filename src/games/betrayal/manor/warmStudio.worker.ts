import * as T from 'three';
import { houseLights } from './houseLights';
import { createProbe, studio } from './studio';

// Perform the fixed RoomEnvironment convolution once, away from video playback.
// Transfer half-floats without quantisation. No scene state is copied into the worker.
const canvas = new OffscreenCanvas(32, 32);
const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
try {
    if (renderer.extensions.has('EXT_color_buffer_float')) {
        const scene = new T.Scene();
        const camera = new T.OrthographicCamera(-1, 1, 1, -1, .1, 10);
        camera.position.z = 2;
        const { sun } = houseLights(scene, renderer);
        sun.shadow.mapSize.set(32, 32);
        const probe = createProbe(renderer);
        const { width, height } = probe;
        const pixels = new Uint16Array(width * height * 4);
        renderer.readRenderTargetPixels(probe, 0, 0, width, height, pixels);
        if (pixels.some(Boolean)) self.postMessage({ width, height, pixels }, { transfer: [pixels.buffer] });

        // Populate the driver's program cache using the real compositor and light rig.
        const map = new T.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
        map.needsUpdate = true;
        const geo = new T.BoxGeometry();
        // Shader keys include visible point-light count (the six foyer lights
        // in nocturne plus the impact light), face mode and texture channels.
        for (let i = 0; i < 7; i++) scene.add(new T.PointLight());
        const materials: T.Material[] = [
            new T.MeshStandardMaterial(),
            new T.MeshStandardMaterial({ map }),
            new T.MeshStandardMaterial({ map, bumpMap: map }),
            new T.MeshStandardMaterial({ side: T.DoubleSide }),
            new T.MeshStandardMaterial({ map, bumpMap: map, side: T.DoubleSide }),
            new T.MeshStandardMaterial({ map, aoMap: map, normalMap: map, roughnessMap: map, metalnessMap: map }),
            new T.MeshStandardMaterial({ map, aoMap: map, normalMap: map, emissiveMap: map }),
            new T.MeshBasicMaterial(),
            new T.MeshBasicMaterial({ map }),
            new T.MeshBasicMaterial({ map, transparent: true }),
        ];
        const sprite = new T.SpriteMaterial({ map, transparent: true });
        scene.add(new T.Sprite(sprite));
        for (const material of materials) {
            const mesh = new T.Mesh(geo, material);
            mesh.castShadow = mesh.receiveShadow = true;
            scene.add(mesh);
        }
        const passes = studio(scene, camera, renderer, probe);
        passes.render();
        passes.dispose();
        sprite.dispose();
        geo.dispose();
        materials.forEach(m => m.dispose());
        map.dispose();
    }
} finally {
    renderer.dispose();
    renderer.forceContextLoss();
    self.close();
}
