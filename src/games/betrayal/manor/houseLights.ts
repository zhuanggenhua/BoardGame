import * as T from 'three';

export function houseLights(scene: T.Scene, renderer: T.WebGLRenderer) {
    const sun = new T.DirectionalLight(0x97c6e1, 0.71);
    const ambient = new T.HemisphereLight(0xbdcfe1, 0xb68a6d, 1.02);
    const sky = new T.DirectionalLight(0xa9d8ed, 0.73);
    sky.position.set(3, 6, 10);
    scene.add(ambient, sky, sun, sun.target);
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.16;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -430, right: 430, bottom: -360, top: 360, near: 5, far: 1550 });
    sun.shadow.normalBias = 0.55;
    sun.shadow.bias = -0.0003;
    return { sun, sky, ambient };
}
